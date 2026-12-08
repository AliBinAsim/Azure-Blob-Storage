import { AccessTier, PublicAccessLevel, RedundancyType, SandboxState } from '../types/azure';
import { formatBytesOrVirtual, MS_PER_DAY } from './azureRules';
import {
  createContainer,
  createStorageAccount,
  deleteBlob,
  generateSasToken,
  setBlobTier,
  undeleteBlob,
  uploadBlob,
} from './sandboxMutations';

export interface CliResult {
  output: string;
  isError: boolean;
  nextState: SandboxState;
}

function tokenizeArgs(input: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current) {
        tokens.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (current) tokens.push(current);
  return tokens;
}

function parseFlags(tokens: string[]): Record<string, string | boolean> {
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.startsWith('--')) {
      const key = tok.slice(2);
      const next = tokens[i + 1];
      if (next && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else if (tok === '-o' && tokens[i + 1]) {
      flags['output'] = tokens[i + 1];
      i++;
    } else if (tok === '-n' && tokens[i + 1]) {
      flags['name'] = tokens[i + 1];
      i++;
    }
  }
  return flags;
}

function formatTable(headers: string[], rows: string[][]): string {
  const widths = headers.map((h, idx) =>
    Math.max(h.length, ...rows.map((r) => (r[idx] ?? '').length))
  );
  const sep = widths.map((w) => '-'.repeat(w)).join('  ');
  const head = headers.map((h, i) => h.padEnd(widths[i])).join('  ');
  const body = rows.map((r) => r.map((c, i) => (c ?? '').padEnd(widths[i])).join('  ')).join('\n');
  return `${head}\n${sep}\n${body || '(no items)'}`;
}

export const CLI_HELP_TEXT = `Azure Blob Studio CLI & AzCopy Simulator
Supported commands (directly mutate live Portal state):

  az storage account list [--output table|json]
  az storage account create --name <name> [--sku Standard_LRS|Standard_ZRS|Standard_GRS|Standard_GZRS] [--location "East US"] [--resource-group <rg>]
  az storage container create --name <container> --account-name <account> [--public-access off|blob|container]
  az storage container list --account-name <account> [--output table|json]
  az storage blob upload --account-name <account> --container-name <container> --name <blob> --data "<text>" [--tier Hot|Cool|Cold|Archive] [--virtual-gb <num>]
  az storage blob list --account-name <account> --container-name <container> [--output table|json]
  az storage blob set-tier --account-name <account> --container-name <container> --name <blob> --tier Hot|Cool|Cold|Archive
  az storage blob generate-sas --account-name <account> --container-name <container> --name <blob> --permissions r|rw|rwdl [--expiry-days 7]
  az storage blob delete --account-name <account> --container-name <container> --name <blob>
  az storage blob undelete --account-name <account> --container-name <container> --name <blob>
  azcopy copy "<srcAccount>/<srcContainer>" "https://<dstAccount>.blob.core.windows.net/<dstContainer>?<sas>" --recursive
  clear | help`;

export function executeCliCommand(state: SandboxState, rawCommand: string): CliResult {
  const cmd = rawCommand.trim();
  if (!cmd) return { output: '', isError: false, nextState: state };

  const tokens = tokenizeArgs(cmd);
  const root = tokens[0]?.toLowerCase();

  if (root === 'help' || cmd === 'az --help') {
    return { output: CLI_HELP_TEXT, isError: false, nextState: state };
  }

  // AzCopy simulation
  if (root === 'azcopy') {
    if (tokens[1] === 'copy' && tokens.length >= 4) {
      const src = tokens[2];
      const dst = tokens[3];
      const flags = parseFlags(tokens.slice(4));

      // Parse source: either account/container or https://account.blob.core.windows.net/container
      const parseEndpoint = (raw: string) => {
        if (raw.startsWith('http')) {
          try {
            const u = new URL(raw);
            const accName = u.hostname.split('.')[0];
            const segs = u.pathname.replace(/^\/+/, '').split('/').filter(Boolean);
            return { accName, containerName: segs[0], hasSas: u.searchParams.has('sig'), sig: u.searchParams.get('sig') ?? '' };
          } catch {
            return null;
          }
        }
        const parts = raw.replace(/^\/+/, '').split('/');
        if (parts.length >= 2) {
          return { accName: parts[0], containerName: parts[1], hasSas: false, sig: '' };
        }
        return null;
      };

      const srcParsed = parseEndpoint(src);
      const dstParsed = parseEndpoint(dst);
      if (!srcParsed || !dstParsed) {
        return {
          output: 'ERROR: Invalid azcopy syntax. Example: azcopy copy "stsandboxdemo01/app-data" "https://stsandboxdemo01.blob.core.windows.net/backup?sv=...&sig=..." --recursive',
          isError: true,
          nextState: state,
        };
      }

      const srcAcc = state.accounts.find((a) => a.name === srcParsed.accName);
      const srcCnt = srcAcc?.containers.find((c) => c.name === srcParsed.containerName && !c.isDeleted);
      const dstAcc = state.accounts.find((a) => a.name === dstParsed.accName);
      const dstCnt = dstAcc?.containers.find((c) => c.name === dstParsed.containerName && !c.isDeleted);

      if (!srcAcc || !srcCnt) {
        return { output: `INFO: Failed to open source '${src}': ContainerNotFound`, isError: true, nextState: state };
      }
      if (!dstAcc || !dstCnt) {
        return { output: `INFO: Failed to open destination '${dst}': ContainerNotFound`, isError: true, nextState: state };
      }

      if (dstParsed.hasSas) {
        const sas = state.sasTokens.find(
          (t) => t.accountId === dstAcc.id && new URLSearchParams(t.token.replace(/^\?/, '')).get('sig') === dstParsed.sig
        );
        if (!sas) {
          return { output: 'RESPONSE Status: 403 AuthenticationFailed — SAS signature invalid.', isError: true, nextState: state };
        }
        if (sas.signingKey && dstAcc.accessKeys[sas.signingKey].version !== sas.signingKeyVersion) {
          return { output: 'RESPONSE Status: 403 AuthenticationFailed — Signing key was rotated.', isError: true, nextState: state };
        }
        if (state.simulatedTimeMs > sas.expiryAt) {
          return { output: 'RESPONSE Status: 403 AuthenticationFailed — SAS token expired.', isError: true, nextState: state };
        }
        if (!sas.permissions.includes('w') && !sas.permissions.includes('c')) {
          return { output: `RESPONSE Status: 403 AuthorizationPermissionMismatch — Destination SAS lacks 'w' or 'c' permission (has '${sas.permissions}').`, isError: true, nextState: state };
        }
      }

      const activeBlobs = srcCnt.blobs.filter((b) => !b.isDeleted && b.accessTier !== 'Archive');
      const toCopy = flags['recursive'] ? activeBlobs : activeBlobs.slice(0, 1);
      let working = state;
      let copied = 0;
      for (const b of toCopy) {
        const res = uploadBlob(working, {
          accountId: dstAcc.id,
          containerId: dstCnt.id,
          name: b.name,
          blobType: b.blobType,
          contentType: b.contentType,
          content: b.content,
          sizeBytes: b.sizeBytes,
          virtualSizeGB: b.virtualSizeGB,
          isVirtual: b.isVirtual,
          accessTier: b.accessTier,
          metadata: b.metadata,
          tags: b.tags,
          bypassRbac: dstParsed.hasSas,
        });
        if (res.ok) {
          working = res.state;
          copied++;
        }
      }

      return {
        output: `Job ${Math.random().toString(16).slice(2, 10)} has started\nNumber of File Transfers: ${toCopy.length}\nNumber of Transfers Completed: ${copied}\nFinal Job Status: Completed`,
        isError: false,
        nextState: working,
      };
    }
    return { output: 'Usage: azcopy copy "<source>" "<dest>" [--recursive]', isError: true, nextState: state };
  }

  if (root !== 'az' || tokens[1] !== 'storage') {
    return {
      output: `Unknown command '${tokens[0]}'. Type 'help' to see supported az storage and azcopy commands.`,
      isError: true,
      nextState: state,
    };
  }

  const group = tokens[2];
  const action = tokens[3];
  const flags = parseFlags(tokens.slice(4));
  const outputFmt = String(flags['output'] || 'table').toLowerCase();

  // az storage account ...
  if (group === 'account') {
    if (action === 'list') {
      if (outputFmt === 'json') {
        return {
          output: JSON.stringify(
            state.accounts.map((a) => ({
              name: a.name,
              resourceGroup: a.resourceGroup,
              location: a.region,
              sku: `${a.performance.startsWith('Premium') ? 'Premium' : 'Standard'}_${a.redundancy}`,
              allowBlobPublicAccess: a.allowBlobPublicAccess,
              isHnsEnabled: a.hierarchicalNamespace,
            })),
            null,
            2
          ),
          isError: false,
          nextState: state,
        };
      }
      const rows = state.accounts.map((a) => [
        a.name,
        a.resourceGroup,
        a.region,
        `${a.performance.startsWith('Premium') ? 'Premium' : 'Standard'}_${a.redundancy}`,
        a.defaultAccessTier,
        a.allowBlobPublicAccess ? 'Enabled' : 'Disabled',
      ]);
      return {
        output: formatTable(['Name', 'ResourceGroup', 'Location', 'Sku', 'DefaultTier', 'AnonAccess'], rows),
        isError: false,
        nextState: state,
      };
    }

    if (action === 'create') {
      const name = String(flags['name'] || '');
      const sku = String(flags['sku'] || 'Standard_LRS');
      const [, redRaw] = sku.split('_');
      const redundancy = (['LRS', 'ZRS', 'GRS', 'GZRS', 'RA-GRS', 'RA-GZRS'].includes(redRaw)
        ? redRaw
        : 'LRS') as RedundancyType;
      const performance = sku.startsWith('Premium') ? 'Premium (BlockBlobStorage)' : 'Standard (GPv2)';
      const rg = String(flags['resource-group'] || flags['g'] || state.resourceGroups[0] || 'rg-storage-sandbox');
      const allowPublic = flags['allow-blob-public-access'] === 'true' || flags['allow-blob-public-access'] === true;

      const res = createStorageAccount(state, {
        name,
        resourceGroup: rg,
        region: 'East US',
        performance,
        redundancy,
        supportsHttpsTrafficOnly: true,
        allowBlobPublicAccess: allowPublic,
        hierarchicalNamespace: flags['hns'] === 'true' || flags['hns'] === true,
        defaultAccessTier: 'Hot',
        minTlsVersion: '1.2',
        blobSoftDeleteEnabled: true,
        blobSoftDeleteDays: 7,
        containerSoftDeleteEnabled: true,
        containerSoftDeleteDays: 7,
        versioningEnabled: false,
        pointInTimeRestoreEnabled: false,
        publicNetworkAccess: 'Enabled',
      });
      return {
        output: res.ok
          ? JSON.stringify({ name: res.data?.name, resourceGroup: rg, sku, provisioningState: 'Succeeded' }, null, 2)
          : `ERROR (${res.errorCode ?? res.statusCode}): ${res.message}`,
        isError: !res.ok,
        nextState: res.state,
      };
    }
  }

  // az storage container ...
  if (group === 'container') {
    const accName = String(flags['account-name'] || '');
    const acc = state.accounts.find((a) => a.name === accName);
    if (!acc) {
      return {
        output: `ERROR: Storage account '${accName || '(missing --account-name)'}' not found.`,
        isError: true,
        nextState: state,
      };
    }

    if (action === 'list') {
      const active = acc.containers.filter((c) => !c.isDeleted);
      if (outputFmt === 'json') {
        return {
          output: JSON.stringify(
            active.map((c) => ({ name: c.name, publicAccess: c.publicAccess, blobs: c.blobs.filter((b) => !b.isDeleted).length })),
            null,
            2
          ),
          isError: false,
          nextState: state,
        };
      }
      return {
        output: formatTable(
          ['Name', 'PublicAccess', 'Blobs', 'Immutability'],
          active.map((c) => [
            c.name,
            c.publicAccess,
            String(c.blobs.filter((b) => !b.isDeleted).length),
            c.immutabilityPolicy ? `${c.immutabilityPolicy.mode} (${c.immutabilityPolicy.retentionDays}d)` : 'None',
          ])
        ),
        isError: false,
        nextState: state,
      };
    }

    if (action === 'create') {
      const name = String(flags['name'] || '');
      const pubFlag = String(flags['public-access'] || 'off').toLowerCase();
      const publicAccess: PublicAccessLevel =
        pubFlag === 'blob' ? 'Blob' : pubFlag === 'container' ? 'Container' : 'Private';
      const res = createContainer(state, acc.id, name, publicAccess);
      return {
        output: res.ok ? JSON.stringify({ created: true, container: name, publicAccess }, null, 2) : `ERROR: ${res.message}`,
        isError: !res.ok,
        nextState: res.state,
      };
    }
  }

  // az storage blob ...
  if (group === 'blob') {
    const accName = String(flags['account-name'] || '');
    const cntName = String(flags['container-name'] || '');
    const acc = state.accounts.find((a) => a.name === accName);
    const cnt = acc?.containers.find((c) => c.name === cntName && !c.isDeleted);
    if (!acc) {
      return { output: `ERROR: Storage account '${accName || '(missing --account-name)'}' not found.`, isError: true, nextState: state };
    }
    if (!cnt) {
      return { output: `ERROR: Container '${cntName || '(missing --container-name)'}' not found in '${acc.name}'.`, isError: true, nextState: state };
    }

    if (action === 'list') {
      const active = cnt.blobs.filter((b) => !b.isDeleted);
      if (outputFmt === 'json') {
        return {
          output: JSON.stringify(
            active.map((b) => ({
              name: b.name,
              blobType: b.blobType,
              tier: b.accessTier,
              size: formatBytesOrVirtual(b),
              lease: b.lease.state,
            })),
            null,
            2
          ),
          isError: false,
          nextState: state,
        };
      }
      return {
        output: formatTable(
          ['Name', 'BlobType', 'AccessTier', 'Size', 'Lease'],
          active.map((b) => [b.name, b.blobType, b.accessTier, formatBytesOrVirtual(b), b.lease.state])
        ),
        isError: false,
        nextState: state,
      };
    }

    if (action === 'upload') {
      const name = String(flags['name'] || '');
      const data = String(flags['data'] ?? 'Uploaded via Azure CLI simulator.');
      const tier = (String(flags['tier'] || acc.defaultAccessTier) as AccessTier) || 'Hot';
      const virtualGB = flags['virtual-gb'] ? Number(flags['virtual-gb']) : undefined;
      const res = uploadBlob(state, {
        accountId: acc.id,
        containerId: cnt.id,
        name,
        blobType: 'BlockBlob',
        content: virtualGB ? undefined : data,
        isVirtual: Boolean(virtualGB && virtualGB > 0),
        virtualSizeGB: virtualGB,
        accessTier: tier,
      });
      return {
        output: res.ok
          ? JSON.stringify({ etag: res.data?.etag, name: res.data?.name, tier: res.data?.accessTier }, null, 2)
          : `ERROR (${res.errorCode ?? res.statusCode}): ${res.message}`,
        isError: !res.ok,
        nextState: res.state,
      };
    }

    if (action === 'set-tier') {
      const name = String(flags['name'] || '');
      const tier = String(flags['tier'] || '') as AccessTier;
      const blob = cnt.blobs.find((b) => b.name === name && !b.isDeleted);
      if (!blob) return { output: `ERROR: Blob '${name}' not found.`, isError: true, nextState: state };
      const res = setBlobTier(state, acc.id, cnt.id, blob.id, tier);
      return {
        output: res.ok ? `Set tier of '${name}' to '${tier}'.` : `ERROR (${res.errorCode ?? res.statusCode}): ${res.message}`,
        isError: !res.ok,
        nextState: res.state,
      };
    }

    if (action === 'delete') {
      const name = String(flags['name'] || '');
      const blob = cnt.blobs.find((b) => b.name === name && !b.isDeleted);
      if (!blob) return { output: `ERROR: Blob '${name}' not found.`, isError: true, nextState: state };
      const res = deleteBlob(state, acc.id, cnt.id, blob.id, flags['lease-id'] ? String(flags['lease-id']) : undefined);
      return {
        output: res.ok ? res.message : `ERROR (${res.errorCode ?? res.statusCode}): ${res.message}`,
        isError: !res.ok,
        nextState: res.state,
      };
    }

    if (action === 'undelete') {
      const name = String(flags['name'] || '');
      const blob = cnt.blobs.find((b) => b.name === name && b.isDeleted);
      if (!blob) return { output: `ERROR: Soft-deleted blob '${name}' not found.`, isError: true, nextState: state };
      const res = undeleteBlob(state, acc.id, cnt.id, blob.id);
      return {
        output: res.ok ? res.message : `ERROR: ${res.message}`,
        isError: !res.ok,
        nextState: res.state,
      };
    }

    if (action === 'generate-sas') {
      const name = String(flags['name'] || '');
      const permissions = String(flags['permissions'] || 'r');
      let expiryDays = Number(flags['expiry-days'] || 7);
      if (flags['expiry'] && typeof flags['expiry'] === 'string') {
        const parsed = Date.parse(flags['expiry']);
        if (!Number.isNaN(parsed)) {
          expiryDays = Math.max(1, Math.round((parsed - state.simulatedTimeMs) / MS_PER_DAY));
        }
      }
      const res = generateSasToken(state, {
        accountId: acc.id,
        sasType: 'Service',
        containerName: cnt.name,
        blobName: name || undefined,
        permissions,
        expiryDaysFromNow: expiryDays,
        protocol: 'https',
        signingKey: 'key1',
      });
      return {
        output: res.ok ? `"${res.data?.token}"\n\nFull SAS URL:\n${res.data?.fullUrl}` : `ERROR: ${res.message}`,
        isError: !res.ok,
        nextState: res.state,
      };
    }
  }

  return {
    output: `Unrecognized az storage command: "${cmd}". Type 'help' for usage examples.`,
    isError: true,
    nextState: state,
  };
}
