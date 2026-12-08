import {
  AccessTier,
  ActivityLogEntry,
  AzureRegion,
  BillingCharge,
  BlobItem,
  BlobType,
  ContainerItem,
  CorsRule,
  ImmutabilityPolicy,
  LifecycleExecutionReport,
  LifecycleRule,
  MinTlsVersion,
  ObjectReplicationRule,
  PerformanceTier,
  PublicAccessLevel,
  PublicNetworkAccess,
  RedundancyType,
  SandboxState,
  SasTokenRecord,
  StorageAccount,
  StoredAccessPolicy,
} from '../types/azure';
import {
  calculateEarlyDeletionFee,
  canUseSmartTier,
  canUseTierForBlobType,
  evaluateRbacPermission,
  getBlobEffectiveGB,
  isBlobImmutable,
  MS_PER_DAY,
  MS_PER_HOUR,
  validateContainerName,
  validateStorageAccountName,
} from './azureRules';

export interface MutationResult<T = undefined> {
  ok: boolean;
  statusCode: number;
  errorCode?: string;
  message: string;
  state: SandboxState;
  data?: T;
}

export function randomId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function randomKeyString(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < 64; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out + '==';
}

export function makeEtag(): string {
  return `"0x8DC${Math.random().toString(16).slice(2, 10).toUpperCase()}"`;
}

export function makeMd5(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return btoa(`md5-${hash.toString(16).padStart(8, '0')}`).slice(0, 22) + '==';
}

export function appendLog(
  state: SandboxState,
  entry: Omit<ActivityLogEntry, 'id' | 'timestamp'>
): SandboxState {
  const log: ActivityLogEntry = {
    ...entry,
    id: randomId('log'),
    timestamp: state.simulatedTimeMs,
  };
  const nextHistory = [...state.telemetryHistory];
  if (nextHistory.length > 0) {
    const last = { ...nextHistory[nextHistory.length - 1] };
    last.transactions += 1;
    if (entry.statusCode >= 400) last.errorCount += 1;
    nextHistory[nextHistory.length - 1] = last;
  }
  return {
    ...state,
    transactionCount: state.transactionCount + 1,
    activityLogs: [log, ...state.activityLogs].slice(0, 120),
    telemetryHistory: nextHistory,
  };
}

export function appendCharge(
  state: SandboxState,
  charge: Omit<BillingCharge, 'id' | 'timestamp'>
): SandboxState {
  if (charge.amountUsd <= 0) return state;
  const item: BillingCharge = {
    ...charge,
    id: randomId('chg'),
    timestamp: state.simulatedTimeMs,
  };
  return {
    ...state,
    billingCharges: [item, ...state.billingCharges].slice(0, 100),
  };
}

export interface CreateAccountInput {
  name: string;
  resourceGroup: string;
  region: AzureRegion;
  performance: PerformanceTier;
  redundancy: RedundancyType;
  supportsHttpsTrafficOnly: boolean;
  allowBlobPublicAccess: boolean;
  hierarchicalNamespace: boolean;
  defaultAccessTier: AccessTier;
  minTlsVersion: MinTlsVersion;
  blobSoftDeleteEnabled: boolean;
  blobSoftDeleteDays: number;
  containerSoftDeleteEnabled: boolean;
  containerSoftDeleteDays: number;
  versioningEnabled: boolean;
  pointInTimeRestoreEnabled: boolean;
  publicNetworkAccess: PublicNetworkAccess;
  allowedIpRanges?: string[];
  allowedVnets?: string[];
}

export function createStorageAccount(
  state: SandboxState,
  input: CreateAccountInput
): MutationResult<StorageAccount> {
  const rbac = evaluateRbacPermission(state.actingRole, 'manage_account');
  if (!rbac.allowed) {
    const logged = appendLog(state, {
      accountName: input.name || '(new)',
      operation: 'CreateStorageAccount',
      actor: state.actingRole,
      statusCode: rbac.statusCode,
      statusText: rbac.errorCode ?? 'Forbidden',
      category: 'Management',
      detail: rbac.reason,
    });
    return { ok: false, statusCode: rbac.statusCode, errorCode: rbac.errorCode, message: rbac.reason, state: logged };
  }

  const nameCheck = validateStorageAccountName(
    input.name,
    state.accounts.map((a) => a.name)
  );
  if (!nameCheck.valid) {
    return { ok: false, statusCode: 400, errorCode: 'AccountNameInvalid', message: nameCheck.error!, state };
  }

  if (input.defaultAccessTier === 'Smart') {
    const smartCheck = canUseSmartTier(input.performance, input.redundancy);
    if (!smartCheck.allowed) {
      return {
        ok: false,
        statusCode: 400,
        errorCode: 'InvalidAccountConfiguration',
        message: smartCheck.reason!,
        state,
      };
    }
  }

  const now = state.simulatedTimeMs;
  const account: StorageAccount = {
    id: randomId('sa'),
    name: input.name,
    subscription: state.subscription,
    resourceGroup: input.resourceGroup,
    region: input.region,
    performance: input.performance,
    redundancy: input.redundancy,
    createdAt: now,
    supportsHttpsTrafficOnly: input.supportsHttpsTrafficOnly,
    allowBlobPublicAccess: input.allowBlobPublicAccess,
    hierarchicalNamespace: input.hierarchicalNamespace,
    defaultAccessTier: input.defaultAccessTier,
    minTlsVersion: input.minTlsVersion,
    blobSoftDeleteEnabled: input.blobSoftDeleteEnabled,
    blobSoftDeleteDays: Math.max(1, Math.min(365, input.blobSoftDeleteDays || 7)),
    containerSoftDeleteEnabled: input.containerSoftDeleteEnabled,
    containerSoftDeleteDays: Math.max(1, Math.min(365, input.containerSoftDeleteDays || 7)),
    versioningEnabled: input.versioningEnabled,
    changeFeedEnabled: true,
    pointInTimeRestoreEnabled: input.pointInTimeRestoreEnabled,
    pointInTimeRestoreDays: 7,
    publicNetworkAccess: input.publicNetworkAccess,
    allowedIpRanges: input.allowedIpRanges ?? ['203.0.113.0/24'],
    allowedVnets: input.allowedVnets ?? ['vnet-prod-eastus/snet-storage'],
    staticWebsiteEnabled: false,
    staticWebsiteIndexDoc: 'index.html',
    staticWebsiteErrorDoc: '404.html',
    encryptionKeySource: 'Microsoft.Storage',
    infrastructureEncryption: false,
    accessKeys: {
      key1: { value: randomKeyString(), version: 1, rotatedAt: now },
      key2: { value: randomKeyString(), version: 1, rotatedAt: now },
    },
    containers: [],
    lifecycleRules: [],
    corsRules: [],
    replicationRules: [],
  };

  const resourceGroups = state.resourceGroups.includes(input.resourceGroup)
    ? state.resourceGroups
    : [...state.resourceGroups, input.resourceGroup];

  let nextState: SandboxState = {
    ...state,
    resourceGroups,
    accounts: [...state.accounts, account],
  };

  nextState = appendLog(nextState, {
    accountName: account.name,
    operation: 'CreateStorageAccount',
    actor: state.actingRole,
    statusCode: 200,
    statusText: 'OK',
    category: 'Management',
    detail: `Created ${account.performance} (${account.redundancy}) in ${account.region}.`,
  });

  return {
    ok: true,
    statusCode: 200,
    message: `Storage account '${account.name}' deployed successfully.`,
    state: nextState,
    data: account,
  };
}

export function createContainer(
  state: SandboxState,
  accountId: string,
  name: string,
  publicAccess: PublicAccessLevel = 'Private'
): MutationResult<ContainerItem> {
  const acc = state.accounts.find((a) => a.id === accountId);
  if (!acc) {
    return { ok: false, statusCode: 404, errorCode: 'AccountNotFound', message: 'Storage account not found.', state };
  }

  const rbac = evaluateRbacPermission(state.actingRole, 'manage_container');
  if (!rbac.allowed) {
    const logged = appendLog(state, {
      accountName: acc.name,
      containerName: name,
      operation: 'CreateContainer',
      actor: state.actingRole,
      statusCode: rbac.statusCode,
      statusText: rbac.errorCode ?? 'Forbidden',
      category: 'Management',
      detail: rbac.reason,
    });
    return { ok: false, statusCode: rbac.statusCode, errorCode: rbac.errorCode, message: rbac.reason, state: logged };
  }

  const activeNames = acc.containers.filter((c) => !c.isDeleted).map((c) => c.name);
  const nameCheck = validateContainerName(name, activeNames);
  if (!nameCheck.valid) {
    return { ok: false, statusCode: 400, errorCode: 'InvalidResourceName', message: nameCheck.error!, state };
  }

  if (publicAccess !== 'Private' && !acc.allowBlobPublicAccess) {
    const msg =
      '409 PublicAccessNotPermitted: Anonymous access is disabled at the storage account level. Enable "Allow Blob anonymous access" in Configuration first.';
    const logged = appendLog(state, {
      accountName: acc.name,
      containerName: name,
      operation: 'CreateContainer',
      actor: state.actingRole,
      statusCode: 409,
      statusText: 'PublicAccessNotPermitted',
      category: 'Security',
      detail: msg,
    });
    return { ok: false, statusCode: 409, errorCode: 'PublicAccessNotPermitted', message: msg, state: logged };
  }

  const now = state.simulatedTimeMs;
  const container: ContainerItem = {
    id: randomId('cnt'),
    name,
    publicAccess,
    createdAt: now,
    lastModifiedAt: now,
    etag: makeEtag(),
    metadata: {},
    legalHoldTags: [],
    storedAccessPolicies: [],
    blobs: [],
    isDeleted: false,
  };

  let nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) =>
      a.id === acc.id ? { ...a, containers: [...a.containers, container] } : a
    ),
  };

  nextState = appendLog(nextState, {
    accountName: acc.name,
    containerName: name,
    operation: 'CreateContainer',
    actor: state.actingRole,
    statusCode: 201,
    statusText: 'Created',
    category: 'Management',
    detail: `Created container '${name}' with anonymous access '${publicAccess}'.`,
  });

  return {
    ok: true,
    statusCode: 201,
    message: `Container '${name}' created.`,
    state: nextState,
    data: container,
  };
}

export function setContainerPublicAccess(
  state: SandboxState,
  accountId: string,
  containerId: string,
  publicAccess: PublicAccessLevel
): MutationResult {
  const acc = state.accounts.find((a) => a.id === accountId);
  const cnt = acc?.containers.find((c) => c.id === containerId);
  if (!acc || !cnt) {
    return { ok: false, statusCode: 404, errorCode: 'ContainerNotFound', message: 'Container not found.', state };
  }

  const rbac = evaluateRbacPermission(state.actingRole, 'manage_container');
  if (!rbac.allowed) {
    return { ok: false, statusCode: 403, errorCode: rbac.errorCode, message: rbac.reason, state };
  }

  if (publicAccess !== 'Private' && !acc.allowBlobPublicAccess) {
    const msg =
      '409 PublicAccessNotPermitted: Cannot set container anonymous access to Blob or Container while account-level "Allow Blob anonymous access" is Disabled.';
    const logged = appendLog(state, {
      accountName: acc.name,
      containerName: cnt.name,
      operation: 'SetContainerAcl',
      actor: state.actingRole,
      statusCode: 409,
      statusText: 'PublicAccessNotPermitted',
      category: 'Security',
      detail: msg,
    });
    return { ok: false, statusCode: 409, errorCode: 'PublicAccessNotPermitted', message: msg, state: logged };
  }

  let nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) =>
      a.id === acc.id
        ? {
            ...a,
            containers: a.containers.map((c) =>
              c.id === cnt.id ? { ...c, publicAccess, lastModifiedAt: state.simulatedTimeMs } : c
            ),
          }
        : a
    ),
  };

  nextState = appendLog(nextState, {
    accountName: acc.name,
    containerName: cnt.name,
    operation: 'SetContainerAcl',
    actor: state.actingRole,
    statusCode: 200,
    statusText: 'OK',
    category: 'Security',
    detail: `Changed anonymous access level on '${cnt.name}' to '${publicAccess}'.`,
  });

  return { ok: true, statusCode: 200, message: `Public access updated to ${publicAccess}.`, state: nextState };
}

export interface UploadBlobInput {
  accountId: string;
  containerId: string;
  name: string;
  blobType: BlobType;
  contentType?: string;
  content?: string;
  sizeBytes?: number;
  virtualSizeGB?: number;
  isVirtual: boolean;
  accessTier: AccessTier;
  metadata?: Record<string, string>;
  tags?: Record<string, string>;
  leaseId?: string;
  bypassRbac?: boolean; // used when uploading via valid SAS or lab setup
}

export function uploadBlob(state: SandboxState, input: UploadBlobInput): MutationResult<BlobItem> {
  const acc = state.accounts.find((a) => a.id === input.accountId);
  const cnt = acc?.containers.find((c) => c.id === input.containerId && !c.isDeleted);
  if (!acc || !cnt) {
    return { ok: false, statusCode: 404, errorCode: 'ContainerNotFound', message: 'Container not found.', state };
  }

  if (!input.bypassRbac) {
    const rbac = evaluateRbacPermission(state.actingRole, 'write_blob');
    if (!rbac.allowed) {
      let logged = appendLog(state, {
        accountName: acc.name,
        containerName: cnt.name,
        blobName: input.name,
        operation: 'PutBlob',
        actor: state.actingRole,
        statusCode: rbac.statusCode,
        statusText: rbac.errorCode ?? 'Forbidden',
        category: 'DataPlane',
        detail: rbac.reason,
      });
      if (state.actingRole === 'Azure Contributor') {
        logged = { ...logged, observedEvents: { ...logged.observedEvents, sawContributorDataDenied: true } };
      } else if (state.actingRole === 'Storage Blob Data Reader') {
        logged = { ...logged, observedEvents: { ...logged.observedEvents, sawReaderUploadDenied: true } };
      }
      return { ok: false, statusCode: rbac.statusCode, errorCode: rbac.errorCode, message: rbac.reason, state: logged };
    }
  }

  const cleanName = input.name.trim().replace(/^\/+/, '');
  if (!cleanName) {
    return { ok: false, statusCode: 400, errorCode: 'InvalidBlobName', message: 'Blob name is required.', state };
  }

  const tierCheck = canUseTierForBlobType(input.blobType, input.accessTier, acc);
  if (!tierCheck.allowed) {
    const logged = appendLog(state, {
      accountName: acc.name,
      containerName: cnt.name,
      blobName: cleanName,
      operation: 'PutBlob',
      actor: state.actingRole,
      statusCode: 400,
      statusText: tierCheck.errorCode ?? 'InvalidBlobTier',
      category: 'DataPlane',
      detail: tierCheck.reason!,
    });
    return { ok: false, statusCode: 400, errorCode: tierCheck.errorCode, message: tierCheck.reason!, state: logged };
  }

  const existing = cnt.blobs.find((b) => b.name === cleanName && !b.isDeleted);
  const now = state.simulatedTimeMs;

  if (existing) {
    if (existing.blobType === 'AppendBlob') {
      const msg =
        '409 InvalidBlobType: Append Blobs cannot be arbitrarily overwritten. Use "Append Block" to append new log blocks.';
      const logged = appendLog(state, {
        accountName: acc.name,
        containerName: cnt.name,
        blobName: cleanName,
        operation: 'PutBlob',
        actor: state.actingRole,
        statusCode: 409,
        statusText: 'InvalidBlobType',
        category: 'DataPlane',
        detail: msg,
      });
      return { ok: false, statusCode: 409, errorCode: 'InvalidBlobType', message: msg, state: logged };
    }
    if (existing.accessTier === 'Archive') {
      const msg = '409 BlobArchived: This operation is not permitted on an archived blob.';
      let logged = appendLog(state, {
        accountName: acc.name,
        containerName: cnt.name,
        blobName: cleanName,
        operation: 'PutBlob',
        actor: state.actingRole,
        statusCode: 409,
        statusText: 'BlobArchived',
        category: 'DataPlane',
        detail: msg,
      });
      logged = { ...logged, observedEvents: { ...logged.observedEvents, sawArchive409: true } };
      return { ok: false, statusCode: 409, errorCode: 'BlobArchived', message: msg, state: logged };
    }
    if (existing.lease.state === 'leased' && input.leaseId !== existing.lease.leaseId) {
      const msg = '412 LeaseIdMissing: Blob is leased. Provide the active Lease ID to overwrite.';
      const logged = appendLog(state, {
        accountName: acc.name,
        containerName: cnt.name,
        blobName: cleanName,
        operation: 'PutBlob',
        actor: state.actingRole,
        statusCode: 412,
        statusText: 'LeaseIdMissing',
        category: 'DataPlane',
        detail: msg,
      });
      return { ok: false, statusCode: 412, errorCode: 'LeaseIdMissing', message: msg, state: logged };
    }
    const imm = isBlobImmutable(cnt, existing, now);
    if (imm.immutable) {
      const msg = `412 BlobImmutableDueToPolicy: Cannot overwrite immutable blob. ${imm.reason}`;
      let logged = appendLog(state, {
        accountName: acc.name,
        containerName: cnt.name,
        blobName: cleanName,
        operation: 'PutBlob',
        actor: state.actingRole,
        statusCode: 412,
        statusText: 'BlobImmutableDueToPolicy',
        category: 'Security',
        detail: msg,
      });
      logged = { ...logged, observedEvents: { ...logged.observedEvents, sawImmutable412: true } };
      return { ok: false, statusCode: 412, errorCode: 'BlobImmutableDueToPolicy', message: msg, state: logged };
    }
  }

  let computedSize = input.isVirtual
    ? Math.round((input.virtualSizeGB ?? 1) * 1024 * 1024 * 1024)
    : input.sizeBytes ?? new TextEncoder().encode(input.content ?? '').length;

  // Page Blobs must be 512-byte aligned
  if (input.blobType === 'PageBlob' && !input.isVirtual) {
    computedSize = Math.max(512, Math.ceil(computedSize / 512) * 512);
  }

  const versionId = new Date(now).toISOString();
  const nextVersions = existing
    ? acc.versioningEnabled
      ? [
          {
            versionId: existing.versionId,
            createdAt: existing.lastModifiedAt,
            sizeBytes: existing.sizeBytes,
            virtualSizeGB: existing.virtualSizeGB,
            etag: existing.etag,
            content: existing.content,
            contentType: existing.contentType,
            accessTier: existing.accessTier,
            metadata: { ...existing.metadata },
            immutabilityPolicy: existing.immutabilityPolicy,
            legalHoldTags: [...existing.legalHoldTags],
          },
          ...existing.versions,
        ]
      : existing.versions
    : [];

  const newBlob: BlobItem = {
    id: existing?.id ?? randomId('blb'),
    name: cleanName,
    blobType: input.blobType,
    contentType: input.contentType ?? (cleanName.endsWith('.html') ? 'text/html' : cleanName.endsWith('.json') ? 'application/json' : 'text/plain'),
    sizeBytes: computedSize,
    virtualSizeGB: input.isVirtual ? input.virtualSizeGB ?? 1 : undefined,
    isVirtual: input.isVirtual,
    content: input.isVirtual ? undefined : input.content ?? '',
    accessTier: input.accessTier,
    smartEffectiveTier: input.accessTier === 'Smart' ? 'Hot' : undefined,
    tierChangedAt: now,
    createdAt: existing?.createdAt ?? now,
    lastModifiedAt: now,
    lastAccessedAt: now,
    etag: makeEtag(),
    contentMd5: makeMd5(`${cleanName}-${now}-${computedSize}`),
    versionId,
    versions: nextVersions,
    snapshots: existing?.snapshots ?? [],
    metadata: input.metadata ?? existing?.metadata ?? {},
    tags: input.tags ?? existing?.tags ?? {},
    lease: existing?.lease ?? { state: 'available' },
    immutabilityPolicy: existing?.immutabilityPolicy,
    legalHoldTags: existing?.legalHoldTags ?? [],
    isDeleted: false,
    appendBlockCount: input.blobType === 'AppendBlob' ? 1 : undefined,
  };

  let nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) =>
      a.id === acc.id
        ? {
            ...a,
            containers: a.containers.map((c) =>
              c.id === cnt.id
                ? {
                    ...c,
                    lastModifiedAt: now,
                    blobs: existing
                      ? c.blobs.map((b) => (b.id === existing.id ? newBlob : b))
                      : [newBlob, ...c.blobs],
                  }
                : c
            ),
          }
        : a
    ),
  };

  // Track ingress telemetry
  if (nextState.telemetryHistory.length > 0) {
    const hist = [...nextState.telemetryHistory];
    const last = { ...hist[hist.length - 1] };
    last.ingressMB = Number((last.ingressMB + Math.max(0.1, getBlobEffectiveGB(newBlob) * 1024)).toFixed(1));
    hist[hist.length - 1] = last;
    nextState = { ...nextState, telemetryHistory: hist };
  }

  nextState = appendLog(nextState, {
    accountName: acc.name,
    containerName: cnt.name,
    blobName: cleanName,
    operation: existing ? 'PutBlob (Overwrite)' : 'PutBlob',
    actor: state.actingRole,
    statusCode: 201,
    statusText: 'Created',
    category: 'EventGrid',
    detail: `Microsoft.Storage.BlobCreated — ${cleanName} (${input.blobType}, ${input.accessTier} tier).`,
  });

  return {
    ok: true,
    statusCode: 201,
    message: existing
      ? `Overwrote '${cleanName}'${acc.versioningEnabled ? ' (previous version preserved)' : ''}.`
      : `Uploaded '${cleanName}' to '${cnt.name}'.`,
    state: nextState,
    data: newBlob,
  };
}

export function appendBlockToBlob(
  state: SandboxState,
  accountId: string,
  containerId: string,
  blobId: string,
  line: string
): MutationResult {
  const acc = state.accounts.find((a) => a.id === accountId);
  const cnt = acc?.containers.find((c) => c.id === containerId);
  const blob = cnt?.blobs.find((b) => b.id === blobId && !b.isDeleted);
  if (!acc || !cnt || !blob) {
    return { ok: false, statusCode: 404, errorCode: 'BlobNotFound', message: 'Blob not found.', state };
  }
  const rbac = evaluateRbacPermission(state.actingRole, 'write_blob');
  if (!rbac.allowed) {
    return { ok: false, statusCode: 403, errorCode: rbac.errorCode, message: rbac.reason, state };
  }
  if (blob.blobType !== 'AppendBlob') {
    return {
      ok: false,
      statusCode: 409,
      errorCode: 'InvalidBlobType',
      message: '409 InvalidBlobType: Append Block is only supported on Append Blobs.',
      state,
    };
  }
  const now = state.simulatedTimeMs;
  const stamp = new Date(now).toISOString();
  const appendedLine = `[${stamp}] ${line.trim() || 'HEARTBEAT ok=true'}`;
  const nextContent = blob.content ? `${blob.content}\n${appendedLine}` : appendedLine;
  const nextSize = new TextEncoder().encode(nextContent).length;

  let nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) =>
      a.id === acc.id
        ? {
            ...a,
            containers: a.containers.map((c) =>
              c.id === cnt.id
                ? {
                    ...c,
                    blobs: c.blobs.map((b) =>
                      b.id === blob.id
                        ? {
                            ...b,
                            content: nextContent,
                            sizeBytes: nextSize,
                            lastModifiedAt: now,
                            etag: makeEtag(),
                            appendBlockCount: (b.appendBlockCount ?? 1) + 1,
                          }
                        : b
                    ),
                  }
                : c
            ),
          }
        : a
    ),
  };

  nextState = appendLog(nextState, {
    accountName: acc.name,
    containerName: cnt.name,
    blobName: blob.name,
    operation: 'AppendBlock',
    actor: state.actingRole,
    statusCode: 201,
    statusText: 'Created',
    category: 'DataPlane',
    detail: `Appended block #${(blob.appendBlockCount ?? 1) + 1} to '${blob.name}'.`,
  });

  return { ok: true, statusCode: 201, message: 'Block appended to Append Blob.', state: nextState };
}

export function deleteBlob(
  state: SandboxState,
  accountId: string,
  containerId: string,
  blobId: string,
  leaseId?: string
): MutationResult {
  const acc = state.accounts.find((a) => a.id === accountId);
  const cnt = acc?.containers.find((c) => c.id === containerId);
  const blob = cnt?.blobs.find((b) => b.id === blobId && !b.isDeleted);
  if (!acc || !cnt || !blob) {
    return { ok: false, statusCode: 404, errorCode: 'BlobNotFound', message: 'Blob not found.', state };
  }

  const rbac = evaluateRbacPermission(state.actingRole, 'delete_blob');
  if (!rbac.allowed) {
    const logged = appendLog(state, {
      accountName: acc.name,
      containerName: cnt.name,
      blobName: blob.name,
      operation: 'DeleteBlob',
      actor: state.actingRole,
      statusCode: rbac.statusCode,
      statusText: rbac.errorCode ?? 'Forbidden',
      category: 'DataPlane',
      detail: rbac.reason,
    });
    return { ok: false, statusCode: rbac.statusCode, errorCode: rbac.errorCode, message: rbac.reason, state: logged };
  }

  if (blob.lease.state === 'leased' && leaseId !== blob.lease.leaseId) {
    const msg = '412 LeaseIdMissing: There is currently a lease on the blob. Provide the Lease ID or release/break the lease first.';
    const logged = appendLog(state, {
      accountName: acc.name,
      containerName: cnt.name,
      blobName: blob.name,
      operation: 'DeleteBlob',
      actor: state.actingRole,
      statusCode: 412,
      statusText: 'LeaseIdMissing',
      category: 'DataPlane',
      detail: msg,
    });
    return { ok: false, statusCode: 412, errorCode: 'LeaseIdMissing', message: msg, state: logged };
  }

  const now = state.simulatedTimeMs;
  const imm = isBlobImmutable(cnt, blob, now);
  if (imm.immutable) {
    const msg = `412 BlobImmutableDueToPolicy: Deletion blocked by WORM policy. ${imm.reason}`;
    let logged = appendLog(state, {
      accountName: acc.name,
      containerName: cnt.name,
      blobName: blob.name,
      operation: 'DeleteBlob',
      actor: state.actingRole,
      statusCode: 412,
      statusText: 'BlobImmutableDueToPolicy',
      category: 'Security',
      detail: msg,
    });
    logged = { ...logged, observedEvents: { ...logged.observedEvents, sawImmutable412: true } };
    return { ok: false, statusCode: 412, errorCode: 'BlobImmutableDueToPolicy', message: msg, state: logged };
  }

  const earlyFee = calculateEarlyDeletionFee(blob, acc.redundancy, now, 'delete');

  let nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) => {
      if (a.id !== acc.id) return a;
      return {
        ...a,
        containers: a.containers.map((c) => {
          if (c.id !== cnt.id) return c;
          if (a.blobSoftDeleteEnabled) {
            return {
              ...c,
              blobs: c.blobs.map((b) => {
                if (b.id !== blob.id) return b;
                const preservedVersions = a.versioningEnabled
                  ? [
                      {
                        versionId: b.versionId,
                        createdAt: b.lastModifiedAt,
                        sizeBytes: b.sizeBytes,
                        virtualSizeGB: b.virtualSizeGB,
                        etag: b.etag,
                        content: b.content,
                        contentType: b.contentType,
                        accessTier: b.accessTier,
                        metadata: { ...b.metadata },
                        immutabilityPolicy: b.immutabilityPolicy,
                        legalHoldTags: [...b.legalHoldTags],
                      },
                      ...b.versions,
                    ]
                  : b.versions;
                return {
                  ...b,
                  isDeleted: true,
                  deletedAt: now,
                  deletedRetentionDays: a.blobSoftDeleteDays,
                  versions: preservedVersions,
                };
              }),
            };
          }
          // Permanent delete
          return {
            ...c,
            blobs: c.blobs.filter((b) => b.id !== blob.id),
          };
        }),
      };
    }),
  };

  if (earlyFee.feeUsd > 0) {
    nextState = appendCharge(nextState, {
      accountName: acc.name,
      blobName: blob.name,
      category: 'EarlyDeletion',
      amountUsd: earlyFee.feeUsd,
      description: `${earlyFee.reason} — $${earlyFee.feeUsd.toFixed(4)}`,
    });
  }

  nextState = appendLog(nextState, {
    accountName: acc.name,
    containerName: cnt.name,
    blobName: blob.name,
    operation: acc.blobSoftDeleteEnabled ? 'DeleteBlob (Soft Delete)' : 'DeleteBlob (Permanent)',
    actor: state.actingRole,
    statusCode: 202,
    statusText: 'Accepted',
    category: 'EventGrid',
    detail: `Microsoft.Storage.BlobDeleted — ${blob.name}${earlyFee.feeUsd > 0 ? ` (Early deletion fee: $${earlyFee.feeUsd.toFixed(4)})` : ''}.`,
  });

  return {
    ok: true,
    statusCode: 202,
    message: acc.blobSoftDeleteEnabled
      ? `Soft-deleted '${blob.name}' (retained ${acc.blobSoftDeleteDays} days).${earlyFee.feeUsd > 0 ? ` Early deletion fee: $${earlyFee.feeUsd.toFixed(4)}` : ''}`
      : `Permanently deleted '${blob.name}'.`,
    state: nextState,
  };
}

export function undeleteBlob(
  state: SandboxState,
  accountId: string,
  containerId: string,
  blobId: string
): MutationResult {
  const acc = state.accounts.find((a) => a.id === accountId);
  const cnt = acc?.containers.find((c) => c.id === containerId);
  const blob = cnt?.blobs.find((b) => b.id === blobId && b.isDeleted);
  if (!acc || !cnt || !blob) {
    return { ok: false, statusCode: 404, errorCode: 'BlobNotFound', message: 'Soft-deleted blob not found.', state };
  }

  const rbac = evaluateRbacPermission(state.actingRole, 'write_blob');
  if (!rbac.allowed) {
    return { ok: false, statusCode: 403, errorCode: rbac.errorCode, message: rbac.reason, state };
  }

  let nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) =>
      a.id === acc.id
        ? {
            ...a,
            containers: a.containers.map((c) =>
              c.id === cnt.id
                ? {
                    ...c,
                    blobs: c.blobs.map((b) =>
                      b.id === blob.id
                        ? { ...b, isDeleted: false, deletedAt: undefined, deletedRetentionDays: undefined }
                        : b
                    ),
                  }
                : c
            ),
          }
        : a
    ),
  };

  nextState = appendLog(nextState, {
    accountName: acc.name,
    containerName: cnt.name,
    blobName: blob.name,
    operation: 'UndeleteBlob',
    actor: state.actingRole,
    statusCode: 200,
    statusText: 'OK',
    category: 'DataPlane',
    detail: `Restored soft-deleted blob '${blob.name}'.`,
  });

  return { ok: true, statusCode: 200, message: `Restored '${blob.name}'.`, state: nextState };
}

export function setBlobTier(
  state: SandboxState,
  accountId: string,
  containerId: string,
  blobId: string,
  targetTier: AccessTier
): MutationResult {
  const acc = state.accounts.find((a) => a.id === accountId);
  const cnt = acc?.containers.find((c) => c.id === containerId);
  const blob = cnt?.blobs.find((b) => b.id === blobId && !b.isDeleted);
  if (!acc || !cnt || !blob) {
    return { ok: false, statusCode: 404, errorCode: 'BlobNotFound', message: 'Blob not found.', state };
  }

  const rbac = evaluateRbacPermission(state.actingRole, 'write_blob');
  if (!rbac.allowed) {
    return { ok: false, statusCode: 403, errorCode: rbac.errorCode, message: rbac.reason, state };
  }

  if (blob.accessTier === 'Archive' && targetTier !== 'Archive') {
    const msg =
      '409 BlobArchived: Cannot directly change tier from Archive to online tier. Use the Rehydrate workflow (Standard or High priority).';
    const logged = appendLog(state, {
      accountName: acc.name,
      containerName: cnt.name,
      blobName: blob.name,
      operation: 'SetBlobTier',
      actor: state.actingRole,
      statusCode: 409,
      statusText: 'BlobArchived',
      category: 'DataPlane',
      detail: msg,
    });
    return { ok: false, statusCode: 409, errorCode: 'BlobArchived', message: msg, state: logged };
  }

  const tierCheck = canUseTierForBlobType(blob.blobType, targetTier, acc);
  if (!tierCheck.allowed) {
    const logged = appendLog(state, {
      accountName: acc.name,
      containerName: cnt.name,
      blobName: blob.name,
      operation: 'SetBlobTier',
      actor: state.actingRole,
      statusCode: 400,
      statusText: tierCheck.errorCode ?? 'InvalidBlobTier',
      category: 'DataPlane',
      detail: tierCheck.reason!,
    });
    return { ok: false, statusCode: 400, errorCode: tierCheck.errorCode, message: tierCheck.reason!, state: logged };
  }

  const now = state.simulatedTimeMs;
  const earlyFee = calculateEarlyDeletionFee(blob, acc.redundancy, now, targetTier);

  let nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) =>
      a.id === acc.id
        ? {
            ...a,
            containers: a.containers.map((c) =>
              c.id === cnt.id
                ? {
                    ...c,
                    blobs: c.blobs.map((b) =>
                      b.id === blob.id
                        ? {
                            ...b,
                            accessTier: targetTier,
                            smartEffectiveTier: targetTier === 'Smart' ? 'Hot' : undefined,
                            tierChangedAt: now,
                            rehydration: undefined,
                          }
                        : b
                    ),
                  }
                : c
            ),
          }
        : a
    ),
  };

  if (earlyFee.feeUsd > 0) {
    nextState = appendCharge(nextState, {
      accountName: acc.name,
      blobName: blob.name,
      category: 'EarlyDeletion',
      amountUsd: earlyFee.feeUsd,
      description: `${earlyFee.reason} (moved ${blob.accessTier} -> ${targetTier})`,
    });
  }

  nextState = appendLog(nextState, {
    accountName: acc.name,
    containerName: cnt.name,
    blobName: blob.name,
    operation: 'SetBlobTier',
    actor: state.actingRole,
    statusCode: 200,
    statusText: 'OK',
    category: 'DataPlane',
    detail: `Tier changed ${blob.accessTier} -> ${targetTier}${earlyFee.feeUsd > 0 ? ` (Early deletion fee: $${earlyFee.feeUsd.toFixed(4)})` : ''}.`,
  });

  return {
    ok: true,
    statusCode: 200,
    message: `Changed '${blob.name}' tier to ${targetTier}.${earlyFee.feeUsd > 0 ? ` Early deletion fee: $${earlyFee.feeUsd.toFixed(4)}` : ''}`,
    state: nextState,
  };
}

export function startRehydration(
  state: SandboxState,
  accountId: string,
  containerId: string,
  blobId: string,
  targetTier: 'Hot' | 'Cool' | 'Cold',
  priority: 'Standard' | 'High'
): MutationResult {
  const acc = state.accounts.find((a) => a.id === accountId);
  const cnt = acc?.containers.find((c) => c.id === containerId);
  const blob = cnt?.blobs.find((b) => b.id === blobId && !b.isDeleted);
  if (!acc || !cnt || !blob) {
    return { ok: false, statusCode: 404, errorCode: 'BlobNotFound', message: 'Blob not found.', state };
  }
  if (blob.accessTier !== 'Archive') {
    return { ok: false, statusCode: 400, errorCode: 'InvalidOperation', message: 'Blob is not in Archive tier.', state };
  }

  const now = state.simulatedTimeMs;
  const hours = priority === 'High' ? 1 : 15;
  const statusMap = {
    Hot: 'rehydrate-pending-to-hot' as const,
    Cool: 'rehydrate-pending-to-cool' as const,
    Cold: 'rehydrate-pending-to-cold' as const,
  };

  // Rehydration retrieval fee ($0.02/GB Standard, $0.10/GB High)
  const sizeGB = Math.max(getBlobEffectiveGB(blob), 0.01);
  const rehydrationCost = Number((sizeGB * (priority === 'High' ? 0.1 : 0.02)).toFixed(4));
  const earlyFee = calculateEarlyDeletionFee(blob, acc.redundancy, now, targetTier);

  let nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) =>
      a.id === acc.id
        ? {
            ...a,
            containers: a.containers.map((c) =>
              c.id === cnt.id
                ? {
                    ...c,
                    blobs: c.blobs.map((b) =>
                      b.id === blob.id
                        ? {
                            ...b,
                            rehydration: {
                              status: statusMap[targetTier],
                              targetTier,
                              priority,
                              startedAt: now,
                              estimatedCompletionAt: now + hours * MS_PER_HOUR,
                            },
                          }
                        : b
                    ),
                  }
                : c
            ),
          }
        : a
    ),
  };

  nextState = appendCharge(nextState, {
    accountName: acc.name,
    blobName: blob.name,
    category: 'Rehydration',
    amountUsd: rehydrationCost,
    description: `${priority} priority rehydration (${sizeGB.toFixed(2)} GB) -> ${targetTier}`,
  });

  if (earlyFee.feeUsd > 0) {
    nextState = appendCharge(nextState, {
      accountName: acc.name,
      blobName: blob.name,
      category: 'EarlyDeletion',
      amountUsd: earlyFee.feeUsd,
      description: `${earlyFee.reason} (rehydrate -> ${targetTier})`,
    });
  }

  nextState = appendLog(nextState, {
    accountName: acc.name,
    containerName: cnt.name,
    blobName: blob.name,
    operation: 'RehydrateBlob',
    actor: state.actingRole,
    statusCode: 202,
    statusText: 'Accepted',
    category: 'DataPlane',
    detail: `Initiated ${priority} priority rehydration to ${targetTier} (ETA < ${hours} hr).`,
  });

  return {
    ok: true,
    statusCode: 202,
    message: `Rehydration started (${priority} priority -> ${targetTier}). Click "Complete Rehydration" or advance Time-Travel to finish.`,
    state: nextState,
  };
}

export function completeRehydration(
  state: SandboxState,
  accountId: string,
  containerId: string,
  blobId: string
): MutationResult {
  const acc = state.accounts.find((a) => a.id === accountId);
  const cnt = acc?.containers.find((c) => c.id === containerId);
  const blob = cnt?.blobs.find((b) => b.id === blobId && b.rehydration);
  if (!acc || !cnt || !blob || !blob.rehydration) {
    return { ok: false, statusCode: 400, message: 'No pending rehydration on this blob.', state };
  }
  const targetTier = blob.rehydration.targetTier;
  const now = state.simulatedTimeMs;

  let nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) =>
      a.id === acc.id
        ? {
            ...a,
            containers: a.containers.map((c) =>
              c.id === cnt.id
                ? {
                    ...c,
                    blobs: c.blobs.map((b) =>
                      b.id === blob.id
                        ? {
                            ...b,
                            accessTier: targetTier,
                            tierChangedAt: now,
                            rehydration: undefined,
                          }
                        : b
                    ),
                  }
                : c
            ),
          }
        : a
    ),
  };

  nextState = appendLog(nextState, {
    accountName: acc.name,
    containerName: cnt.name,
    blobName: blob.name,
    operation: 'RehydrateComplete',
    actor: 'Azure Storage Service',
    statusCode: 200,
    statusText: 'OK',
    category: 'EventGrid',
    detail: `Blob '${blob.name}' is now online in ${targetTier} tier.`,
  });

  return { ok: true, statusCode: 200, message: `Rehydration completed — '${blob.name}' is now in ${targetTier} tier.`, state: nextState };
}

export function createSnapshot(
  state: SandboxState,
  accountId: string,
  containerId: string,
  blobId: string
): MutationResult {
  const acc = state.accounts.find((a) => a.id === accountId);
  const cnt = acc?.containers.find((c) => c.id === containerId);
  const blob = cnt?.blobs.find((b) => b.id === blobId && !b.isDeleted);
  if (!acc || !cnt || !blob) {
    return { ok: false, statusCode: 404, message: 'Blob not found.', state };
  }
  const now = state.simulatedTimeMs;
  const snapshot = {
    snapshotId: new Date(now).toISOString(),
    createdAt: now,
    sizeBytes: blob.sizeBytes,
    virtualSizeGB: blob.virtualSizeGB,
    etag: blob.etag,
    content: blob.content,
    contentType: blob.contentType,
    accessTier: blob.accessTier,
    metadata: { ...blob.metadata },
  };
  let nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) =>
      a.id === acc.id
        ? {
            ...a,
            containers: a.containers.map((c) =>
              c.id === cnt.id
                ? {
                    ...c,
                    blobs: c.blobs.map((b) =>
                      b.id === blob.id ? { ...b, snapshots: [snapshot, ...b.snapshots] } : b
                    ),
                  }
                : c
            ),
          }
        : a
    ),
  };
  nextState = appendLog(nextState, {
    accountName: acc.name,
    containerName: cnt.name,
    blobName: blob.name,
    operation: 'SnapshotBlob',
    actor: state.actingRole,
    statusCode: 201,
    statusText: 'Created',
    category: 'DataPlane',
    detail: `Created snapshot ${snapshot.snapshotId}.`,
  });
  return { ok: true, statusCode: 201, message: 'Read-only snapshot created.', state: nextState };
}

export function promoteSnapshot(
  state: SandboxState,
  accountId: string,
  containerId: string,
  blobId: string,
  snapshotId: string
): MutationResult {
  const acc = state.accounts.find((a) => a.id === accountId);
  const cnt = acc?.containers.find((c) => c.id === containerId);
  const blob = cnt?.blobs.find((b) => b.id === blobId);
  const snap = blob?.snapshots.find((s) => s.snapshotId === snapshotId);
  if (!acc || !cnt || !blob || !snap) {
    return { ok: false, statusCode: 404, message: 'Snapshot not found.', state };
  }
  const now = state.simulatedTimeMs;
  let nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) =>
      a.id === acc.id
        ? {
            ...a,
            containers: a.containers.map((c) =>
              c.id === cnt.id
                ? {
                    ...c,
                    blobs: c.blobs.map((b) =>
                      b.id === blob.id
                        ? {
                            ...b,
                            content: snap.content,
                            sizeBytes: snap.sizeBytes,
                            virtualSizeGB: snap.virtualSizeGB,
                            metadata: { ...snap.metadata },
                            lastModifiedAt: now,
                            etag: makeEtag(),
                          }
                        : b
                    ),
                  }
                : c
            ),
          }
        : a
    ),
  };
  nextState = appendLog(nextState, {
    accountName: acc.name,
    containerName: cnt.name,
    blobName: blob.name,
    operation: 'PromoteSnapshot',
    actor: state.actingRole,
    statusCode: 200,
    statusText: 'OK',
    category: 'DataPlane',
    detail: `Promoted snapshot ${snapshotId} to base blob.`,
  });
  return { ok: true, statusCode: 200, message: 'Snapshot promoted to current base blob.', state: nextState };
}

export function restoreBlobVersion(
  state: SandboxState,
  accountId: string,
  containerId: string,
  blobId: string,
  versionId: string
): MutationResult {
  const acc = state.accounts.find((a) => a.id === accountId);
  const cnt = acc?.containers.find((c) => c.id === containerId);
  const blob = cnt?.blobs.find((b) => b.id === blobId);
  const ver = blob?.versions.find((v) => v.versionId === versionId);
  if (!acc || !cnt || !blob || !ver) {
    return { ok: false, statusCode: 404, message: 'Blob version not found.', state };
  }
  const now = state.simulatedTimeMs;
  const archivedCurrent = {
    versionId: blob.versionId,
    createdAt: blob.lastModifiedAt,
    sizeBytes: blob.sizeBytes,
    virtualSizeGB: blob.virtualSizeGB,
    etag: blob.etag,
    content: blob.content,
    contentType: blob.contentType,
    accessTier: blob.accessTier,
    metadata: { ...blob.metadata },
    immutabilityPolicy: blob.immutabilityPolicy,
    legalHoldTags: [...blob.legalHoldTags],
  };

  let nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) =>
      a.id === acc.id
        ? {
            ...a,
            containers: a.containers.map((c) =>
              c.id === cnt.id
                ? {
                    ...c,
                    blobs: c.blobs.map((b) =>
                      b.id === blob.id
                        ? {
                            ...b,
                            isDeleted: false,
                            deletedAt: undefined,
                            versionId: new Date(now).toISOString(),
                            content: ver.content,
                            sizeBytes: ver.sizeBytes,
                            virtualSizeGB: ver.virtualSizeGB,
                            metadata: { ...ver.metadata },
                            lastModifiedAt: now,
                            etag: makeEtag(),
                            versions: [archivedCurrent, ...b.versions],
                          }
                        : b
                    ),
                  }
                : c
            ),
          }
        : a
    ),
  };
  nextState = appendLog(nextState, {
    accountName: acc.name,
    containerName: cnt.name,
    blobName: blob.name,
    operation: 'MakeCurrentVersion',
    actor: state.actingRole,
    statusCode: 200,
    statusText: 'OK',
    category: 'DataPlane',
    detail: `Restored version ${versionId} as the current version of '${blob.name}'.`,
  });
  return { ok: true, statusCode: 200, message: `Version ${versionId.slice(0, 19)} restored as current.`, state: nextState };
}

export function manageLease(
  state: SandboxState,
  accountId: string,
  containerId: string,
  blobId: string,
  action: 'acquire' | 'renew' | 'release' | 'break',
  durationSeconds = -1
): MutationResult<string> {
  const acc = state.accounts.find((a) => a.id === accountId);
  const cnt = acc?.containers.find((c) => c.id === containerId);
  const blob = cnt?.blobs.find((b) => b.id === blobId && !b.isDeleted);
  if (!acc || !cnt || !blob) {
    return { ok: false, statusCode: 404, message: 'Blob not found.', state };
  }

  const now = state.simulatedTimeMs;
  let nextLease = blob.lease;
  let returnedId = blob.lease.leaseId;

  if (action === 'acquire') {
    if (blob.lease.state === 'leased') {
      return { ok: false, statusCode: 409, errorCode: 'LeaseAlreadyPresent', message: '409 LeaseAlreadyPresent: Blob already has an active lease.', state };
    }
    const clamped = durationSeconds === -1 ? -1 : Math.max(15, Math.min(60, durationSeconds));
    returnedId = `lease-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 6)}`;
    nextLease = {
      state: 'leased',
      leaseId: returnedId,
      durationSeconds: clamped,
      acquiredAt: now,
      expiresAt: clamped === -1 ? undefined : now + clamped * 1000,
    };
  } else if (action === 'renew') {
    if (blob.lease.state !== 'leased') {
      return { ok: false, statusCode: 409, message: 'No active lease to renew.', state };
    }
    const dur = blob.lease.durationSeconds ?? -1;
    nextLease = {
      ...blob.lease,
      acquiredAt: now,
      expiresAt: dur === -1 ? undefined : now + dur * 1000,
    };
  } else if (action === 'release') {
    nextLease = { state: 'available' };
  } else if (action === 'break') {
    nextLease = { state: 'broken' };
  }

  let nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) =>
      a.id === acc.id
        ? {
            ...a,
            containers: a.containers.map((c) =>
              c.id === cnt.id
                ? {
                    ...c,
                    blobs: c.blobs.map((b) => (b.id === blob.id ? { ...b, lease: nextLease } : b)),
                  }
                : c
            ),
          }
        : a
    ),
  };

  nextState = appendLog(nextState, {
    accountName: acc.name,
    containerName: cnt.name,
    blobName: blob.name,
    operation: `LeaseBlob (${action})`,
    actor: state.actingRole,
    statusCode: 200,
    statusText: 'OK',
    category: 'DataPlane',
    detail: `Lease ${action} succeeded${returnedId && action === 'acquire' ? ` (Lease ID: ${returnedId})` : ''}.`,
  });

  return {
    ok: true,
    statusCode: 200,
    message: `Lease ${action} completed.`,
    state: nextState,
    data: returnedId,
  };
}

export function setImmutabilityPolicy(
  state: SandboxState,
  accountId: string,
  containerId: string,
  retentionDays: number,
  mode: 'Unlocked' | 'Locked',
  blobId?: string
): MutationResult {
  const acc = state.accounts.find((a) => a.id === accountId);
  const cnt = acc?.containers.find((c) => c.id === containerId);
  if (!acc || !cnt) {
    return { ok: false, statusCode: 404, message: 'Container not found.', state };
  }

  const targetBlob = blobId ? cnt.blobs.find((b) => b.id === blobId) : undefined;
  const existing = targetBlob ? targetBlob.immutabilityPolicy : cnt.immutabilityPolicy;

  // Enforce strict Azure WORM Locked rule!
  if (existing && existing.mode === 'Locked') {
    if (mode === 'Unlocked') {
      return {
        ok: false,
        statusCode: 400,
        errorCode: 'ImmutabilityPolicyLocked',
        message: '400 ImmutabilityPolicyLocked: A Locked time-based retention policy can never be unlocked or deleted.',
        state,
      };
    }
    if (retentionDays < existing.retentionDays) {
      return {
        ok: false,
        statusCode: 400,
        errorCode: 'ImmutabilityPolicyLocked',
        message: `400 ImmutabilityPolicyLocked: A Locked retention policy can ONLY be extended (current: ${existing.retentionDays} days, attempted: ${retentionDays} days).`,
        state,
      };
    }
  }

  const now = state.simulatedTimeMs;
  const newPolicy: ImmutabilityPolicy = {
    mode,
    retentionDays: Math.max(1, retentionDays),
    createdAt: existing?.createdAt ?? now,
    expiresAt: (existing?.createdAt ?? now) + Math.max(1, retentionDays) * MS_PER_DAY,
  };

  let nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) =>
      a.id === acc.id
        ? {
            ...a,
            containers: a.containers.map((c) => {
              if (c.id !== cnt.id) return c;
              if (targetBlob) {
                return {
                  ...c,
                  blobs: c.blobs.map((b) => (b.id === targetBlob.id ? { ...b, immutabilityPolicy: newPolicy } : b)),
                };
              }
              return { ...c, immutabilityPolicy: newPolicy };
            }),
          }
        : a
    ),
  };

  nextState = appendLog(nextState, {
    accountName: acc.name,
    containerName: cnt.name,
    blobName: targetBlob?.name,
    operation: 'SetImmutabilityPolicy',
    actor: state.actingRole,
    statusCode: 200,
    statusText: 'OK',
    category: 'Security',
    detail: `Applied ${mode} ${retentionDays}-day WORM retention policy.`,
  });

  return {
    ok: true,
    statusCode: 200,
    message: `${mode} ${retentionDays}-day Time-Based Retention policy applied.`,
    state: nextState,
  };
}

export function deleteImmutabilityPolicy(
  state: SandboxState,
  accountId: string,
  containerId: string,
  blobId?: string
): MutationResult {
  const acc = state.accounts.find((a) => a.id === accountId);
  const cnt = acc?.containers.find((c) => c.id === containerId);
  if (!acc || !cnt) {
    return { ok: false, statusCode: 404, message: 'Container not found.', state };
  }
  const targetBlob = blobId ? cnt.blobs.find((b) => b.id === blobId) : undefined;
  const existing = targetBlob ? targetBlob.immutabilityPolicy : cnt.immutabilityPolicy;

  if (existing?.mode === 'Locked') {
    return {
      ok: false,
      statusCode: 400,
      errorCode: 'ImmutabilityPolicyLocked',
      message: '400 ImmutabilityPolicyLocked: Cannot delete a Locked WORM policy.',
      state,
    };
  }

  const nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) =>
      a.id === acc.id
        ? {
            ...a,
            containers: a.containers.map((c) => {
              if (c.id !== cnt.id) return c;
              if (targetBlob) {
                return {
                  ...c,
                  blobs: c.blobs.map((b) => (b.id === targetBlob.id ? { ...b, immutabilityPolicy: undefined } : b)),
                };
              }
              return { ...c, immutabilityPolicy: undefined };
            }),
          }
        : a
    ),
  };
  return { ok: true, statusCode: 200, message: 'Unlocked retention policy removed.', state: nextState };
}

export function rotateAccessKey(
  state: SandboxState,
  accountId: string,
  keySlot: 'key1' | 'key2'
): MutationResult {
  const acc = state.accounts.find((a) => a.id === accountId);
  if (!acc) return { ok: false, statusCode: 404, message: 'Account not found.', state };

  const rbac = evaluateRbacPermission(state.actingRole, 'manage_account');
  if (!rbac.allowed) {
    return { ok: false, statusCode: 403, errorCode: rbac.errorCode, message: rbac.reason, state };
  }

  const now = state.simulatedTimeMs;
  const prevVersion = acc.accessKeys[keySlot].version;
  const invalidatedCount = state.sasTokens.filter(
    (s) => s.accountId === acc.id && s.sasType !== 'UserDelegation' && s.signingKey === keySlot && s.signingKeyVersion === prevVersion
  ).length;

  let nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) =>
      a.id === acc.id
        ? {
            ...a,
            accessKeys: {
              ...a.accessKeys,
              [keySlot]: {
                value: randomKeyString(),
                version: prevVersion + 1,
                rotatedAt: now,
              },
            },
          }
        : a
    ),
  };

  nextState = appendLog(nextState, {
    accountName: acc.name,
    operation: `RegenerateKey (${keySlot})`,
    actor: state.actingRole,
    statusCode: 200,
    statusText: 'OK',
    category: 'Security',
    detail: `Rotated ${keySlot} to v${prevVersion + 1}. ${invalidatedCount} active SAS token(s) signed with ${keySlot} v${prevVersion} are now revoked.`,
  });

  return {
    ok: true,
    statusCode: 200,
    message: `Rotated ${keySlot} (v${prevVersion + 1}). ${invalidatedCount} SAS token(s) immediately invalidated.`,
    state: nextState,
  };
}

export interface GenerateSasInput {
  accountId: string;
  sasType: 'Account' | 'Service' | 'UserDelegation';
  containerName?: string;
  blobName?: string;
  services?: string;
  resourceTypes?: string;
  permissions: string;
  startDaysOffset?: number;
  expiryDaysFromNow: number;
  allowedIp?: string;
  protocol: 'https' | 'https,http';
  signingKey?: 'key1' | 'key2';
  storedPolicyId?: string;
}

export function generateSasToken(state: SandboxState, input: GenerateSasInput): MutationResult<SasTokenRecord> {
  const acc = state.accounts.find((a) => a.id === input.accountId);
  if (!acc) return { ok: false, statusCode: 404, message: 'Account not found.', state };

  if (input.sasType === 'UserDelegation') {
    if (state.actingRole === 'Anonymous User' || state.actingRole === 'Azure Contributor') {
      return {
        ok: false,
        statusCode: 403,
        errorCode: 'AuthorizationPermissionMismatch',
        message: 'User Delegation SAS requires a Microsoft Entra ID data-plane role (Storage Blob Data Reader/Contributor/Owner).',
        state,
      };
    }
  }

  const now = state.simulatedTimeMs;
  const startAt = now + (input.startDaysOffset ?? 0) * MS_PER_DAY;
  const expiryAt = now + Math.max(0.05, input.expiryDaysFromNow) * MS_PER_DAY;
  const signingKey = input.sasType === 'UserDelegation' ? undefined : input.signingKey ?? 'key1';
  const signingKeyVersion = signingKey ? acc.accessKeys[signingKey].version : undefined;

  const params = new URLSearchParams();
  params.set('sv', '2024-11-04');
  if (input.sasType === 'Account') {
    params.set('ss', input.services || 'b');
    params.set('srt', input.resourceTypes || 'sco');
  } else {
    params.set('sr', input.blobName ? 'b' : 'c');
  }
  if (input.storedPolicyId) {
    params.set('si', input.storedPolicyId);
  } else {
    params.set('sp', input.permissions || 'r');
    params.set('st', new Date(startAt).toISOString().slice(0, 19) + 'Z');
    params.set('se', new Date(expiryAt).toISOString().slice(0, 19) + 'Z');
  }
  if (input.allowedIp?.trim()) {
    params.set('sip', input.allowedIp.trim());
  }
  params.set('spr', input.protocol);
  if (input.sasType === 'UserDelegation') {
    params.set('skoid', 'entra-user-oid-991a');
    params.set('sktid', 'tenant-contoso-01');
  }
  const sig = btoa(`${acc.name}:${signingKey ?? 'udk'}:${signingKeyVersion ?? 1}:${Date.now()}:${Math.random()}`).slice(0, 32);
  params.set('sig', sig);

  const token = `?${params.toString()}`;
  const pathSuffix = input.containerName
    ? `/${input.containerName}${input.blobName ? `/${input.blobName}` : ''}`
    : '';
  const fullUrl = `https://${acc.name}.blob.core.windows.net${pathSuffix}${token}`;

  const record: SasTokenRecord = {
    id: randomId('sas'),
    accountId: acc.id,
    accountName: acc.name,
    sasType: input.sasType,
    containerName: input.containerName,
    blobName: input.blobName,
    services: input.services,
    resourceTypes: input.resourceTypes,
    permissions: input.permissions || 'r',
    startAt,
    expiryAt,
    allowedIp: input.allowedIp?.trim() || undefined,
    protocol: input.protocol,
    signingKey,
    signingKeyVersion,
    storedPolicyId: input.storedPolicyId || undefined,
    signedByRole: input.sasType === 'UserDelegation' ? state.actingRole : undefined,
    token,
    fullUrl,
    createdAt: now,
  };

  let nextState: SandboxState = {
    ...state,
    sasTokens: [record, ...state.sasTokens].slice(0, 40),
  };

  nextState = appendLog(nextState, {
    accountName: acc.name,
    containerName: input.containerName,
    blobName: input.blobName,
    operation: `Generate${input.sasType}SAS`,
    actor: state.actingRole,
    statusCode: 200,
    statusText: 'OK',
    category: 'Security',
    detail: `Generated ${input.sasType} SAS (perms: ${record.permissions}, expires in ${input.expiryDaysFromNow}d${signingKey ? `, signed with ${signingKey} v${signingKeyVersion}` : ', Entra ID UDK'}).`,
  });

  return { ok: true, statusCode: 200, message: `${input.sasType} SAS generated.`, state: nextState, data: record };
}

export function toggleStaticWebsite(
  state: SandboxState,
  accountId: string,
  enabled: boolean,
  indexDoc = 'index.html',
  errorDoc = '404.html'
): MutationResult {
  const acc = state.accounts.find((a) => a.id === accountId);
  if (!acc) return { ok: false, statusCode: 404, message: 'Account not found.', state };

  const rbac = evaluateRbacPermission(state.actingRole, 'manage_account');
  if (!rbac.allowed) {
    return { ok: false, statusCode: 403, errorCode: rbac.errorCode, message: rbac.reason, state };
  }

  const now = state.simulatedTimeMs;
  let containers = acc.containers;
  if (enabled && !containers.some((c) => c.name === '$web' && !c.isDeleted)) {
    containers = [
      ...containers,
      {
        id: randomId('cnt'),
        name: '$web',
        publicAccess: 'Blob',
        createdAt: now,
        lastModifiedAt: now,
        etag: makeEtag(),
        metadata: { system: 'static-website' },
        legalHoldTags: [],
        storedAccessPolicies: [],
        blobs: [],
        isDeleted: false,
      },
    ];
  }

  let nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) =>
      a.id === acc.id
        ? {
            ...a,
            staticWebsiteEnabled: enabled,
            staticWebsiteIndexDoc: indexDoc.trim() || 'index.html',
            staticWebsiteErrorDoc: errorDoc.trim() || '404.html',
            containers,
          }
        : a
    ),
  };

  nextState = appendLog(nextState, {
    accountName: acc.name,
    containerName: '$web',
    operation: 'ConfigureStaticWebsite',
    actor: state.actingRole,
    statusCode: 200,
    statusText: 'OK',
    category: 'Management',
    detail: enabled
      ? `Enabled Static Website hosting ($web container ready; index: ${indexDoc}, error: ${errorDoc}).`
      : 'Disabled Static Website hosting.',
  });

  return {
    ok: true,
    statusCode: 200,
    message: enabled ? 'Static website enabled ($web container created).' : 'Static website disabled.',
    state: nextState,
  };
}

export function runLifecyclePolicies(
  state: SandboxState,
  targetAccountId?: string
): { nextState: SandboxState; report: LifecycleExecutionReport } {
  const now = state.simulatedTimeMs;
  const report: LifecycleExecutionReport = {
    timestamp: now,
    rulesEvaluated: 0,
    blobsTiered: [],
    blobsDeleted: [],
    versionsOrSnapshotsDeleted: 0,
    skippedErrors: [],
  };

  let nextAccounts = state.accounts.map((acc) => {
    if (targetAccountId && acc.id !== targetAccountId) return acc;
    const enabledRules = acc.lifecycleRules.filter((r) => r.enabled);
    report.rulesEvaluated += enabledRules.length;
    if (enabledRules.length === 0) return acc;

    const updatedContainers = acc.containers.map((cnt) => {
      if (cnt.isDeleted) return cnt;
      const updatedBlobs: BlobItem[] = [];

      for (const blob of cnt.blobs) {
        if (blob.isDeleted) {
          updatedBlobs.push(blob);
          continue;
        }
        let workingBlob = { ...blob };
        let deletedByRule: string | null = null;

        for (const rule of enabledRules) {
          // Prefix filter: matches `<container>/<blob>` or `<blob>`
          const fullPath = `${cnt.name}/${workingBlob.name}`;
          const prefixOk =
            rule.prefixMatch.length === 0 ||
            rule.prefixMatch.some((p) => {
              const cleanP = p.trim();
              if (!cleanP) return true;
              return workingBlob.name.startsWith(cleanP) || fullPath.startsWith(cleanP);
            });
          if (!prefixOk) continue;

          // Blob Index Tag filter
          const tagsOk =
            rule.blobIndexMatch.length === 0 ||
            rule.blobIndexMatch.every((m) => workingBlob.tags[m.name] === m.value);
          if (!tagsOk) continue;

          // Evaluate Base Blob actions
          if (rule.baseBlob) {
            const refTime =
              rule.baseBlob.dateTrigger === 'daysAfterCreationGreaterThan'
                ? workingBlob.createdAt
                : rule.baseBlob.dateTrigger === 'daysAfterLastAccessTimeGreaterThan'
                  ? workingBlob.lastAccessedAt
                  : workingBlob.lastModifiedAt;
            const ageDays = (now - refTime) / MS_PER_DAY;

            // Delete takes precedence if threshold reached
            if (rule.baseBlob.deleteDays !== undefined && ageDays >= rule.baseBlob.deleteDays) {
              const imm = isBlobImmutable(cnt, workingBlob, now);
              if (imm.immutable) {
                report.skippedErrors.push(
                  `Skipped delete on ${acc.name}/${cnt.name}/${workingBlob.name} (Rule: ${rule.name}): Immutable WORM lock active.`
                );
              } else {
                deletedByRule = rule.name;
                break;
              }
            }

            // Tier transitions (deepest eligible tier wins)
            const tierOrder: Record<AccessTier, number> = { Hot: 0, Smart: 0, Cool: 1, Cold: 2, Archive: 3 };
            let targetTier: AccessTier | null = null;
            if (rule.baseBlob.tierToArchiveDays !== undefined && ageDays >= rule.baseBlob.tierToArchiveDays) {
              targetTier = 'Archive';
            } else if (rule.baseBlob.tierToColdDays !== undefined && ageDays >= rule.baseBlob.tierToColdDays) {
              targetTier = 'Cold';
            } else if (rule.baseBlob.tierToCoolDays !== undefined && ageDays >= rule.baseBlob.tierToCoolDays) {
              targetTier = 'Cool';
            }

            if (targetTier && tierOrder[targetTier] > tierOrder[workingBlob.accessTier]) {
              const tierCheck = canUseTierForBlobType(workingBlob.blobType, targetTier, acc);
              if (!tierCheck.allowed) {
                report.skippedErrors.push(
                  `Skipped ${targetTier} on ${acc.name}/${cnt.name}/${workingBlob.name}: ${tierCheck.reason}`
                );
              } else {
                report.blobsTiered.push({
                  account: acc.name,
                  container: cnt.name,
                  blob: workingBlob.name,
                  from: workingBlob.accessTier,
                  to: targetTier,
                  rule: rule.name,
                });
                workingBlob = {
                  ...workingBlob,
                  accessTier: targetTier,
                  tierChangedAt: now,
                };
              }
            }
          }

          // Evaluate Version / Snapshot delete actions
          if (rule.version?.deleteDays !== undefined && workingBlob.versions.length > 0) {
            const before = workingBlob.versions.length;
            workingBlob = {
              ...workingBlob,
              versions: workingBlob.versions.filter(
                (v) => (now - v.createdAt) / MS_PER_DAY < rule.version!.deleteDays!
              ),
            };
            report.versionsOrSnapshotsDeleted += before - workingBlob.versions.length;
          }
          if (rule.snapshot?.deleteDays !== undefined && workingBlob.snapshots.length > 0) {
            const before = workingBlob.snapshots.length;
            workingBlob = {
              ...workingBlob,
              snapshots: workingBlob.snapshots.filter(
                (s) => (now - s.createdAt) / MS_PER_DAY < rule.snapshot!.deleteDays!
              ),
            };
            report.versionsOrSnapshotsDeleted += before - workingBlob.snapshots.length;
          }
        }

        if (deletedByRule) {
          report.blobsDeleted.push({
            account: acc.name,
            container: cnt.name,
            blob: workingBlob.name,
            rule: deletedByRule,
          });
          if (acc.blobSoftDeleteEnabled) {
            updatedBlobs.push({
              ...workingBlob,
              isDeleted: true,
              deletedAt: now,
              deletedRetentionDays: acc.blobSoftDeleteDays,
            });
          }
        } else {
          updatedBlobs.push(workingBlob);
        }
      }

      return { ...cnt, blobs: updatedBlobs };
    });

    return { ...acc, containers: updatedContainers };
  });

  let nextState: SandboxState = { ...state, accounts: nextAccounts };

  if (report.blobsTiered.length > 0 || report.blobsDeleted.length > 0 || report.versionsOrSnapshotsDeleted > 0) {
    nextState = appendLog(nextState, {
      accountName: targetAccountId
        ? state.accounts.find((a) => a.id === targetAccountId)?.name ?? 'All Accounts'
        : 'All Accounts',
      operation: 'LifecyclePolicyExecution',
      actor: 'Azure Lifecycle Engine',
      statusCode: 200,
      statusText: 'OK',
      category: 'Lifecycle',
      detail: `Tiered ${report.blobsTiered.length} blob(s), deleted ${report.blobsDeleted.length} blob(s), pruned ${report.versionsOrSnapshotsDeleted} version(s)/snapshot(s).`,
    });
  }

  return { nextState, report };
}

export function advanceSimulatedTime(
  state: SandboxState,
  days: number
): { nextState: SandboxState; report: LifecycleExecutionReport; purgedCount: number; rehydratedCount: number } {
  const newTime = state.simulatedTimeMs + days * MS_PER_DAY;
  let purgedCount = 0;
  let rehydratedCount = 0;

  const updatedAccounts = state.accounts.map((acc) => {
    const nextContainers = acc.containers
      .filter((cnt) => {
        if (!cnt.isDeleted || !cnt.deletedAt) return true;
        const retention = cnt.deletedRetentionDays ?? acc.containerSoftDeleteDays;
        if (newTime - cnt.deletedAt >= retention * MS_PER_DAY) {
          purgedCount += 1;
          return false;
        }
        return true;
      })
      .map((cnt) => {
        const nextBlobs: BlobItem[] = [];
        for (const blob of cnt.blobs) {
          // 1. Purge expired soft-deleted blobs
          if (blob.isDeleted && blob.deletedAt) {
            const retention = blob.deletedRetentionDays ?? acc.blobSoftDeleteDays;
            if (newTime - blob.deletedAt >= retention * MS_PER_DAY) {
              purgedCount += 1;
              continue;
            }
            nextBlobs.push(blob);
            continue;
          }

          let working = { ...blob };

          // 2. Complete pending rehydrations if past estimatedCompletionAt
          if (working.rehydration && newTime >= working.rehydration.estimatedCompletionAt) {
            working = {
              ...working,
              accessTier: working.rehydration.targetTier,
              tierChangedAt: newTime,
              rehydration: undefined,
            };
            rehydratedCount += 1;
          }

          // 3. Expire finite leases
          if (working.lease.state === 'leased' && working.lease.expiresAt && newTime >= working.lease.expiresAt) {
            working = { ...working, lease: { state: 'available' } };
          }

          // 4. Smart Tier auto-movement (Hot -> Cool after 30d inactivity, Cool -> Cold after 90d total, zero fees)
          if (working.accessTier === 'Smart') {
            const inactiveDays = (newTime - working.lastAccessedAt) / MS_PER_DAY;
            if (inactiveDays >= 90) {
              working = { ...working, smartEffectiveTier: 'Cold' };
            } else if (inactiveDays >= 30) {
              working = { ...working, smartEffectiveTier: 'Cool' };
            } else {
              working = { ...working, smartEffectiveTier: 'Hot' };
            }
          }

          nextBlobs.push(working);
        }
        return { ...cnt, blobs: nextBlobs };
      });

    return { ...acc, containers: nextContainers };
  });

  // Append telemetry day point
  const dayLabel = new Date(newTime).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const nextTelemetry = [
    ...state.telemetryHistory.slice(-11),
    {
      dayLabel,
      transactions: Math.max(12, Math.round(18 + days * 2.5)),
      ingressMB: Number((15 + days * 1.4).toFixed(1)),
      egressMB: Number((22 + days * 1.9).toFixed(1)),
      errorCount: 0,
    },
  ];

  let steppedState: SandboxState = {
    ...state,
    simulatedTimeMs: newTime,
    accounts: updatedAccounts,
    telemetryHistory: nextTelemetry,
  };

  steppedState = appendLog(steppedState, {
    accountName: 'Global Sandbox',
    operation: `TimeTravel (+${days}d)`,
    actor: 'Simulated Clock',
    statusCode: 200,
    statusText: 'OK',
    category: 'Lifecycle',
    detail: `Advanced clock by ${days} days to ${new Date(newTime).toISOString().slice(0, 10)}. Purged ${purgedCount} expired soft-deleted item(s), completed ${rehydratedCount} rehydration(s).`,
  });

  // Automatically evaluate Lifecycle Management policies on time travel!
  const { nextState, report } = runLifecyclePolicies(steppedState);
  return { nextState, report, purgedCount, rehydratedCount };
}

export function upsertStoredAccessPolicy(
  state: SandboxState,
  accountId: string,
  containerId: string,
  policy: StoredAccessPolicy
): MutationResult {
  const nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) =>
      a.id === accountId
        ? {
            ...a,
            containers: a.containers.map((c) => {
              if (c.id !== containerId) return c;
              const exists = c.storedAccessPolicies.some((p) => p.id === policy.id);
              return {
                ...c,
                storedAccessPolicies: exists
                  ? c.storedAccessPolicies.map((p) => (p.id === policy.id ? policy : p))
                  : [...c.storedAccessPolicies, policy],
              };
            }),
          }
        : a
    ),
  };
  return { ok: true, statusCode: 200, message: `Stored Access Policy '${policy.id}' saved.`, state: nextState };
}

export function deleteStoredAccessPolicy(
  state: SandboxState,
  accountId: string,
  containerId: string,
  policyId: string
): MutationResult {
  const acc = state.accounts.find((a) => a.id === accountId);
  const cnt = acc?.containers.find((c) => c.id === containerId);
  let nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) =>
      a.id === accountId
        ? {
            ...a,
            containers: a.containers.map((c) =>
              c.id === containerId
                ? { ...c, storedAccessPolicies: c.storedAccessPolicies.filter((p) => p.id !== policyId) }
                : c
            ),
          }
        : a
    ),
  };
  if (acc && cnt) {
    nextState = appendLog(nextState, {
      accountName: acc.name,
      containerName: cnt.name,
      operation: 'RevokeStoredAccessPolicy',
      actor: state.actingRole,
      statusCode: 200,
      statusText: 'OK',
      category: 'Security',
      detail: `Deleted Stored Access Policy '${policyId}' — any SAS linked to this policy is immediately revoked.`,
    });
  }
  return { ok: true, statusCode: 200, message: `Policy '${policyId}' revoked.`, state: nextState };
}

export function syncObjectReplication(
  state: SandboxState,
  sourceAccountId: string,
  ruleId: string
): MutationResult<number> {
  const srcAcc = state.accounts.find((a) => a.id === sourceAccountId);
  const rule = srcAcc?.replicationRules.find((r) => r.id === ruleId);
  if (!srcAcc || !rule) {
    return { ok: false, statusCode: 404, message: 'Replication rule not found.', state };
  }
  const srcCnt = srcAcc.containers.find((c) => c.name === rule.sourceContainer && !c.isDeleted);
  const dstAcc = state.accounts.find((a) => a.id === rule.destinationAccountId);
  const dstCnt = dstAcc?.containers.find((c) => c.name === rule.destinationContainer && !c.isDeleted);
  if (!srcCnt || !dstAcc || !dstCnt) {
    return { ok: false, statusCode: 404, message: 'Source or destination container missing.', state };
  }
  if (!srcAcc.versioningEnabled || !srcAcc.changeFeedEnabled || !dstAcc.versioningEnabled) {
    return {
      ok: false,
      statusCode: 400,
      errorCode: 'ObjectReplicationPreconditionFailed',
      message: 'Object Replication requires Blob Versioning enabled on both accounts and Change Feed enabled on the source account.',
      state,
    };
  }

  const eligible = srcCnt.blobs.filter(
    (b) =>
      !b.isDeleted &&
      (rule.prefixMatch.length === 0 || rule.prefixMatch.some((p) => b.name.startsWith(p)))
  );

  let copied = 0;
  const now = state.simulatedTimeMs;
  const nextDstBlobs = [...dstCnt.blobs];
  for (const b of eligible) {
    const existingIdx = nextDstBlobs.findIndex((db) => db.name === b.name && !db.isDeleted);
    const clone: BlobItem = {
      ...b,
      id: existingIdx >= 0 ? nextDstBlobs[existingIdx].id : randomId('blb'),
      metadata: { ...b.metadata, 'x-ms-or-status': 'replica', 'x-ms-or-source': `${srcAcc.name}/${srcCnt.name}` },
      lastModifiedAt: now,
    };
    if (existingIdx >= 0) {
      nextDstBlobs[existingIdx] = clone;
    } else {
      nextDstBlobs.unshift(clone);
    }
    copied += 1;
  }

  let nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) => {
      if (a.id === dstAcc.id) {
        return {
          ...a,
          containers: a.containers.map((c) => (c.id === dstCnt.id ? { ...c, blobs: nextDstBlobs } : c)),
        };
      }
      if (a.id === srcAcc.id) {
        return {
          ...a,
          replicationRules: a.replicationRules.map((r) =>
            r.id === rule.id ? { ...r, lastSyncedAt: now, replicatedCount: copied } : r
          ),
        };
      }
      return a;
    }),
  };

  nextState = appendLog(nextState, {
    accountName: srcAcc.name,
    containerName: srcCnt.name,
    operation: 'ObjectReplicationSync',
    actor: 'Azure Replication Engine',
    statusCode: 200,
    statusText: 'OK',
    category: 'DataPlane',
    detail: `Replicated ${copied} blob(s) from ${srcAcc.name}/${srcCnt.name} -> ${dstAcc.name}/${dstCnt.name}.`,
  });

  return { ok: true, statusCode: 200, message: `Replicated ${copied} blob(s) to ${dstAcc.name}/${dstCnt.name}.`, state: nextState, data: copied };
}

export function updateAccountConfig(
  state: SandboxState,
  accountId: string,
  patch: Partial<
    Pick<
      StorageAccount,
      | 'supportsHttpsTrafficOnly'
      | 'allowBlobPublicAccess'
      | 'defaultAccessTier'
      | 'minTlsVersion'
      | 'blobSoftDeleteEnabled'
      | 'blobSoftDeleteDays'
      | 'containerSoftDeleteEnabled'
      | 'containerSoftDeleteDays'
      | 'versioningEnabled'
      | 'changeFeedEnabled'
      | 'pointInTimeRestoreEnabled'
      | 'pointInTimeRestoreDays'
      | 'publicNetworkAccess'
      | 'allowedIpRanges'
      | 'allowedVnets'
      | 'encryptionKeySource'
      | 'keyVaultUri'
      | 'infrastructureEncryption'
      | 'lifecycleRules'
      | 'corsRules'
      | 'replicationRules'
    >
  >
): MutationResult {
  const acc = state.accounts.find((a) => a.id === accountId);
  if (!acc) return { ok: false, statusCode: 404, message: 'Account not found.', state };

  const rbac = evaluateRbacPermission(state.actingRole, 'manage_policy');
  if (!rbac.allowed) {
    return { ok: false, statusCode: 403, errorCode: rbac.errorCode, message: rbac.reason, state };
  }

  if (patch.defaultAccessTier === 'Smart') {
    const check = canUseSmartTier(acc.performance, acc.redundancy);
    if (!check.allowed) {
      return { ok: false, statusCode: 400, errorCode: 'InvalidAccountConfiguration', message: check.reason!, state };
    }
  }

  let nextState: SandboxState = {
    ...state,
    accounts: state.accounts.map((a) => (a.id === acc.id ? { ...a, ...patch } : a)),
  };

  nextState = appendLog(nextState, {
    accountName: acc.name,
    operation: 'UpdateStorageAccount',
    actor: state.actingRole,
    statusCode: 200,
    statusText: 'OK',
    category: 'Management',
    detail: `Updated settings: ${Object.keys(patch).join(', ')}.`,
  });

  return { ok: true, statusCode: 200, message: 'Storage account configuration saved.', state: nextState };
}

export function addLifecycleRule(state: SandboxState, accountId: string, rule: LifecycleRule): MutationResult {
  const acc = state.accounts.find((a) => a.id === accountId);
  if (!acc) return { ok: false, statusCode: 404, message: 'Account not found.', state };
  return updateAccountConfig(state, accountId, {
    lifecycleRules: [...acc.lifecycleRules, rule],
  });
}

export function addCorsRule(state: SandboxState, accountId: string, rule: CorsRule): MutationResult {
  const acc = state.accounts.find((a) => a.id === accountId);
  if (!acc) return { ok: false, statusCode: 404, message: 'Account not found.', state };
  return updateAccountConfig(state, accountId, {
    corsRules: [...acc.corsRules, rule],
  });
}

export function addReplicationRule(state: SandboxState, accountId: string, rule: ObjectReplicationRule): MutationResult {
  const acc = state.accounts.find((a) => a.id === accountId);
  if (!acc) return { ok: false, statusCode: 404, message: 'Account not found.', state };
  return updateAccountConfig(state, accountId, {
    replicationRules: [...acc.replicationRules, rule],
  });
}
