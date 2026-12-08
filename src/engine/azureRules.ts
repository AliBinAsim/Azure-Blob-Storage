import {
  AccessTier,
  AnomalyItem,
  BlobItem,
  BlobType,
  ContainerItem,
  CostBreakdown,
  HttpTestRequest,
  HttpTestResponse,
  PerformanceTier,
  RbacRole,
  RedundancyType,
  SandboxState,
  StorageAccount,
} from '../types/azure';

export const MS_PER_HOUR = 3600 * 1000;
export const MS_PER_DAY = 24 * MS_PER_HOUR;

export const TIER_PRICE_PER_GB: Record<AccessTier, number> = {
  Hot: 0.0184,
  Cool: 0.01,
  Cold: 0.0036,
  Archive: 0.00099,
  Smart: 0.014, // blended base when effective tier not yet cooled
};

export const TIER_MIN_DAYS: Record<AccessTier, number> = {
  Hot: 0,
  Cool: 30,
  Cold: 90,
  Archive: 180,
  Smart: 0, // Smart tier has NO early deletion penalties
};

export const REDUNDANCY_MULTIPLIER: Record<RedundancyType, number> = {
  LRS: 1.0,
  ZRS: 1.25,
  GRS: 2.0,
  'RA-GRS': 2.25,
  GZRS: 2.5,
  'RA-GZRS': 2.75,
};

export function validateStorageAccountName(
  name: string,
  existingNames: string[]
): { valid: boolean; error?: string } {
  if (!name) {
    return { valid: false, error: 'Storage account name is required.' };
  }
  if (name.length < 3 || name.length > 24) {
    return { valid: false, error: 'Name must be between 3 and 24 characters long.' };
  }
  if (!/^[a-z0-9]+$/.test(name)) {
    return {
      valid: false,
      error: 'Name can only contain lowercase letters and numbers (no hyphens, underscores, or uppercase).',
    };
  }
  if (existingNames.includes(name)) {
    return {
      valid: false,
      error: `The storage account named '${name}' is already taken in this sandbox.`,
    };
  }
  return { valid: true };
}

export function validateContainerName(
  name: string,
  existingNames: string[]
): { valid: boolean; error?: string } {
  if (!name) {
    return { valid: false, error: 'Container name is required.' };
  }
  if (name === '$web' || name === '$logs') {
    if (existingNames.includes(name)) {
      return { valid: false, error: `Container '${name}' already exists.` };
    }
    return { valid: true };
  }
  if (name.length < 3 || name.length > 63) {
    return { valid: false, error: 'Container name must be between 3 and 63 characters.' };
  }
  if (name.includes('--')) {
    return { valid: false, error: 'Container name cannot contain consecutive hyphens (--).' };
  }
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(name)) {
    return {
      valid: false,
      error: 'Must contain only lowercase letters, numbers, and hyphens, starting and ending with a letter or number.',
    };
  }
  if (existingNames.includes(name)) {
    return { valid: false, error: `Container '${name}' already exists in this account.` };
  }
  return { valid: true };
}

export function canUseSmartTier(
  performance: PerformanceTier,
  redundancy: RedundancyType
): { allowed: boolean; reason?: string } {
  if (performance !== 'Standard (GPv2)') {
    return {
      allowed: false,
      reason: 'Smart tier is only supported on Standard (GPv2) storage accounts.',
    };
  }
  const supported: RedundancyType[] = ['ZRS', 'GZRS', 'RA-GZRS'];
  if (!supported.includes(redundancy)) {
    return {
      allowed: false,
      reason: `Smart tier requires a zone-redundant GPv2 account (ZRS, GZRS, or RA-GZRS). Current redundancy: ${redundancy}.`,
    };
  }
  return { allowed: true };
}

export function canUseArchiveTier(
  redundancy: RedundancyType,
  blobType: BlobType = 'BlockBlob'
): { allowed: boolean; errorCode?: string; reason?: string } {
  if (blobType !== 'BlockBlob') {
    return {
      allowed: false,
      errorCode: 'InvalidBlobType',
      reason: `Archive tier is only supported on Block Blobs (not ${blobType}).`,
    };
  }
  const supported: RedundancyType[] = ['LRS', 'GRS', 'RA-GRS'];
  if (!supported.includes(redundancy)) {
    return {
      allowed: false,
      errorCode: 'FeatureNotSupportedForAccount',
      reason: `Archive tier is not supported on ${redundancy} accounts. Only LRS, GRS, and RA-GRS support Archive tier.`,
    };
  }
  return { allowed: true };
}

export function canUseTierForBlobType(
  blobType: BlobType,
  tier: AccessTier,
  account: Pick<StorageAccount, 'performance' | 'redundancy'>
): { allowed: boolean; errorCode?: string; reason?: string } {
  if (blobType === 'PageBlob' && tier !== 'Hot') {
    return {
      allowed: false,
      errorCode: 'InvalidBlobTier',
      reason: `Page Blobs do not support '${tier}' tier. Only Hot (or Premium) tier is allowed for Page Blobs.`,
    };
  }
  if (blobType === 'AppendBlob' && (tier === 'Archive' || tier === 'Smart')) {
    return {
      allowed: false,
      errorCode: 'InvalidBlobTier',
      reason: `Append Blobs do not support '${tier}' tier.`,
    };
  }
  if (tier === 'Archive') {
    return canUseArchiveTier(account.redundancy, blobType);
  }
  if (tier === 'Smart') {
    const res = canUseSmartTier(account.performance, account.redundancy);
    return res.allowed
      ? { allowed: true }
      : { allowed: false, errorCode: 'InvalidBlobTier', reason: res.reason };
  }
  return { allowed: true };
}

export function getBlobEffectiveGB(blob: Pick<BlobItem, 'sizeBytes' | 'virtualSizeGB' | 'isVirtual'>): number {
  if (blob.isVirtual && typeof blob.virtualSizeGB === 'number') {
    return blob.virtualSizeGB;
  }
  return blob.sizeBytes / (1024 * 1024 * 1024);
}

export function formatBytesOrVirtual(blob: Pick<BlobItem, 'sizeBytes' | 'virtualSizeGB' | 'isVirtual'>): string {
  if (blob.isVirtual && typeof blob.virtualSizeGB === 'number') {
    if (blob.virtualSizeGB < 1) {
      return `${Math.round(blob.virtualSizeGB * 1024)} MB (virtual)`;
    }
    return `${blob.virtualSizeGB.toFixed(blob.virtualSizeGB % 1 === 0 ? 0 : 2)} GB (virtual)`;
  }
  const bytes = blob.sizeBytes;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function calculateEarlyDeletionFee(
  blob: Pick<BlobItem, 'accessTier' | 'tierChangedAt' | 'sizeBytes' | 'virtualSizeGB' | 'isVirtual'>,
  redundancy: RedundancyType,
  simTimeMs: number,
  action: 'delete' | AccessTier
): { feeUsd: number; remainingDays: number; minDays: number; reason?: string } {
  const minDays = TIER_MIN_DAYS[blob.accessTier];
  if (minDays === 0) {
    return { feeUsd: 0, remainingDays: 0, minDays: 0 };
  }
  // Moving to the same tier does not trigger early deletion
  if (action === blob.accessTier) {
    return { feeUsd: 0, remainingDays: 0, minDays };
  }
  const elapsedDays = Math.max(0, (simTimeMs - blob.tierChangedAt) / MS_PER_DAY);
  if (elapsedDays >= minDays) {
    return { feeUsd: 0, remainingDays: 0, minDays };
  }
  const remainingDays = Math.ceil(minDays - elapsedDays);
  const sizeGB = Math.max(getBlobEffectiveGB(blob), 0.0001);
  const ratePerGBMonth = TIER_PRICE_PER_GB[blob.accessTier];
  const multiplier = REDUNDANCY_MULTIPLIER[redundancy];
  const feeUsd = Number(((remainingDays / 30) * sizeGB * ratePerGBMonth * multiplier).toFixed(4));
  return {
    feeUsd,
    remainingDays,
    minDays,
    reason: `Early deletion from ${blob.accessTier} tier (${remainingDays} of ${minDays} min days remaining)`,
  };
}

export function calculateMonthlyCost(state: SandboxState): CostBreakdown {
  const byTierGB: Record<AccessTier, number> = {
    Hot: 0,
    Cool: 0,
    Cold: 0,
    Archive: 0,
    Smart: 0,
  };

  let storageUsd = 0;
  const byAccount: CostBreakdown['byAccount'] = [];

  for (const acc of state.accounts) {
    const multiplier = REDUNDANCY_MULTIPLIER[acc.redundancy];
    let accCapacityGB = 0;
    let accStorageUsd = 0;

    for (const c of acc.containers) {
      for (const b of c.blobs) {
        // Soft-deleted blobs still incur storage cost in Azure!
        const gb = getBlobEffectiveGB(b);
        accCapacityGB += gb;
        byTierGB[b.accessTier] += gb;

        let tierRate = TIER_PRICE_PER_GB[b.accessTier];
        if (b.accessTier === 'Smart' && b.smartEffectiveTier) {
          tierRate = TIER_PRICE_PER_GB[b.smartEffectiveTier];
        }
        const blobMonthly = gb * tierRate * multiplier;
        accStorageUsd += blobMonthly;
      }
    }

    storageUsd += accStorageUsd;
    byAccount.push({
      accountName: acc.name,
      redundancy: acc.redundancy,
      multiplier,
      capacityGB: Number(accCapacityGB.toFixed(3)),
      monthlyStorageUsd: Number(accStorageUsd.toFixed(4)),
    });
  }

  const transactionsUsd = Number(((state.transactionCount / 10000) * 0.005).toFixed(4));
  const earlyDeletionUsd = Number(
    state.billingCharges
      .filter((c) => c.category === 'EarlyDeletion')
      .reduce((sum, c) => sum + c.amountUsd, 0)
      .toFixed(4)
  );
  const rehydrationUsd = Number(
    state.billingCharges
      .filter((c) => c.category === 'Rehydration')
      .reduce((sum, c) => sum + c.amountUsd, 0)
      .toFixed(4)
  );

  const totalMonthlyUsd = Number(
    (storageUsd + transactionsUsd + earlyDeletionUsd + rehydrationUsd).toFixed(2)
  );

  return {
    totalMonthlyUsd,
    storageUsd: Number(storageUsd.toFixed(2)),
    transactionsUsd,
    earlyDeletionUsd,
    rehydrationUsd,
    byTierGB,
    byAccount,
  };
}

export type RbacAction =
  | 'manage_account'
  | 'manage_container'
  | 'manage_policy'
  | 'read_blob'
  | 'list_blobs'
  | 'write_blob'
  | 'delete_blob'
  | 'manage_rbac';

export function evaluateRbacPermission(
  role: RbacRole,
  action: RbacAction,
  options?: {
    accountAllowsAnonymous?: boolean;
    containerPublicAccess?: 'Private' | 'Blob' | 'Container';
  }
): { allowed: boolean; statusCode: number; errorCode?: string; reason: string } {
  const isManagement =
    action === 'manage_account' ||
    action === 'manage_container' ||
    action === 'manage_policy' ||
    action === 'manage_rbac';

  if (role === 'Storage Blob Data Owner') {
    return { allowed: true, statusCode: 200, reason: 'Allowed by Storage Blob Data Owner.' };
  }

  if (role === 'Storage Blob Data Contributor') {
    if (action === 'manage_rbac') {
      return {
        allowed: false,
        statusCode: 403,
        errorCode: 'AuthorizationFailed',
        reason: 'Storage Blob Data Contributor cannot modify POSIX ACLs or RBAC assignments.',
      };
    }
    return { allowed: true, statusCode: 200, reason: 'Allowed by Storage Blob Data Contributor.' };
  }

  if (role === 'Storage Blob Data Reader') {
    if (action === 'read_blob' || action === 'list_blobs') {
      return { allowed: true, statusCode: 200, reason: 'Allowed by Storage Blob Data Reader.' };
    }
    return {
      allowed: false,
      statusCode: 403,
      errorCode: 'AuthorizationPermissionMismatch',
      reason: `Role 'Storage Blob Data Reader' is not authorized for '${action}'. Read and List operations only.`,
    };
  }

  if (role === 'Azure Contributor') {
    if (isManagement && action !== 'manage_rbac') {
      return {
        allowed: true,
        statusCode: 200,
        reason: 'Allowed on Azure Resource Manager (Management Plane) by Azure Contributor.',
      };
    }
    return {
      allowed: false,
      statusCode: 403,
      errorCode: 'AuthorizationPermissionMismatch',
      reason:
        "Azure Contributor only grants Management Plane access (ARM). It CANNOT read, list, write, or delete blob data via Microsoft Entra ID. Assign 'Storage Blob Data Reader/Contributor/Owner'.",
    };
  }

  // Anonymous User
  if (role === 'Anonymous User') {
    if (!options?.accountAllowsAnonymous) {
      return {
        allowed: false,
        statusCode: 403,
        errorCode: 'PublicAccessNotPermitted',
        reason: 'Public anonymous access is disabled at the Storage Account level.',
      };
    }
    if (action === 'read_blob') {
      if (options.containerPublicAccess === 'Blob' || options.containerPublicAccess === 'Container') {
        return {
          allowed: true,
          statusCode: 200,
          reason: `Anonymous blob read allowed by container public access level '${options.containerPublicAccess}'.`,
        };
      }
      return {
        allowed: false,
        statusCode: 404,
        errorCode: 'ResourceNotFound',
        reason: "Container is set to 'Private'. Anonymous users cannot read blobs.",
      };
    }
    if (action === 'list_blobs') {
      if (options.containerPublicAccess === 'Container') {
        return {
          allowed: true,
          statusCode: 200,
          reason: "Anonymous container listing allowed by public access level 'Container'.",
        };
      }
      return {
        allowed: false,
        statusCode: 403,
        errorCode: 'PublicAccessNotPermitted',
        reason: `Anonymous listing requires 'Container' public access level (current: '${options.containerPublicAccess ?? 'Private'}').`,
      };
    }
    return {
      allowed: false,
      statusCode: 403,
      errorCode: 'AuthorizationFailure',
      reason: 'Anonymous users cannot write, delete, or manage storage resources.',
    };
  }

  return {
    allowed: false,
    statusCode: 403,
    errorCode: 'AuthorizationFailure',
    reason: 'Access denied.',
  };
}

export function isBlobImmutable(
  container: ContainerItem,
  blob: BlobItem,
  simTimeMs: number
): { immutable: boolean; reason?: string } {
  if (container.legalHoldTags.length > 0) {
    return {
      immutable: true,
      reason: `Container '${container.name}' has active Legal Hold tags (${container.legalHoldTags.join(', ')}).`,
    };
  }
  if (blob.legalHoldTags.length > 0) {
    return {
      immutable: true,
      reason: `Blob '${blob.name}' has active Legal Hold tags (${blob.legalHoldTags.join(', ')}).`,
    };
  }
  if (container.immutabilityPolicy && container.immutabilityPolicy.expiresAt > simTimeMs) {
    const daysLeft = Math.ceil((container.immutabilityPolicy.expiresAt - simTimeMs) / MS_PER_DAY);
    return {
      immutable: true,
      reason: `Container '${container.name}' has an active ${container.immutabilityPolicy.mode} Time-Based Retention policy (${daysLeft} day(s) remaining).`,
    };
  }
  if (blob.immutabilityPolicy && blob.immutabilityPolicy.expiresAt > simTimeMs) {
    const daysLeft = Math.ceil((blob.immutabilityPolicy.expiresAt - simTimeMs) / MS_PER_DAY);
    return {
      immutable: true,
      reason: `Blob '${blob.name}' has an active ${blob.immutabilityPolicy.mode} Time-Based Retention policy (${daysLeft} day(s) remaining).`,
    };
  }
  return { immutable: false };
}

export function ipMatchesCidr(ip: string, rule: string): boolean {
  const trimmed = rule.trim();
  if (!trimmed) return false;
  if (!trimmed.includes('/')) {
    return ip.trim() === trimmed;
  }
  const [subnet, prefixStr] = trimmed.split('/');
  const prefix = Number(prefixStr);
  if (Number.isNaN(prefix) || prefix < 0 || prefix > 32) return false;

  const toInt = (addr: string) => {
    const parts = addr.trim().split('.').map(Number);
    if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) return null;
    return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
  };
  const ipInt = toInt(ip);
  const subInt = toInt(subnet);
  if (ipInt === null || subInt === null) return false;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (ipInt & mask) === (subInt & mask);
}

export function evaluateHttpRequest(state: SandboxState, req: HttpTestRequest): HttpTestResponse {
  const evaluationSteps: HttpTestResponse['evaluationSteps'] = [];
  const baseHeaders: Record<string, string> = {
    'x-ms-version': '2024-11-04',
    'x-ms-request-id': `req-${Math.random().toString(36).slice(2, 10)}`,
    Date: new Date(state.simulatedTimeMs).toUTCString(),
    Server: 'Windows-Azure-Blob/1.0 Microsoft-HTTPAPI/2.0',
  };

  let parsedUrl: URL;
  try {
    const raw = req.url.trim().startsWith('http') ? req.url.trim() : `${req.protocol}://${req.url.trim()}`;
    parsedUrl = new URL(raw);
  } catch {
    return {
      status: 400,
      statusText: 'Bad Request',
      errorCode: 'InvalidUri',
      message: 'The requested URI is malformed. Expected https://<account>.blob.core.windows.net/<container>/<blob>',
      headers: baseHeaders,
      evaluationSteps: [{ step: 'URI Parsing', passed: false, detail: 'Malformed URL syntax.' }],
    };
  }

  const hostParts = parsedUrl.hostname.split('.');
  const accountName = hostParts[0];
  const pathSegments = parsedUrl.pathname.replace(/^\/+/, '').split('/').filter(Boolean);
  const containerName = pathSegments[0] ?? '';
  const blobName = pathSegments.slice(1).join('/');
  const effectiveProtocol: 'https' | 'http' = req.protocol;

  const account = state.accounts.find((a) => a.name === accountName);
  if (!account) {
    return {
      status: 404,
      statusText: 'Not Found',
      errorCode: 'AccountNotFound',
      message: `Storage account '${accountName}' does not exist in this sandbox.`,
      headers: baseHeaders,
      evaluationSteps: [{ step: 'Account Resolution', passed: false, detail: `Account '${accountName}' not found.` }],
    };
  }
  evaluationSteps.push({ step: 'Account Resolution', passed: true, detail: `Resolved account '${account.name}' (${account.region}).` });

  // 1. Networking Firewall
  if (account.publicNetworkAccess === 'Disabled') {
    evaluationSteps.push({
      step: 'Networking Firewall',
      passed: false,
      detail: 'Public network access is Disabled (Private Endpoint only).',
    });
    return {
      status: 403,
      statusText: 'Forbidden',
      errorCode: 'AuthorizationFailure',
      message: '403 AuthorizationFailure: Public network access is disabled on this storage account (Private Endpoint required).',
      headers: baseHeaders,
      evaluationSteps,
    };
  }
  if (account.publicNetworkAccess === 'SelectedNetworks') {
    const ipAllowed = account.allowedIpRanges.some((rule) => ipMatchesCidr(req.clientIp, rule));
    if (!ipAllowed) {
      evaluationSteps.push({
        step: 'Networking Firewall',
        passed: false,
        detail: `Client IP '${req.clientIp}' is not in allowed IP/CIDR ranges (${account.allowedIpRanges.join(', ') || 'none'}).`,
      });
      return {
        status: 403,
        statusText: 'Forbidden',
        errorCode: 'AuthorizationFailure',
        message: `403 AuthorizationFailure: This request is not authorized to perform this operation from IP ${req.clientIp}.`,
        headers: baseHeaders,
        evaluationSteps,
      };
    }
  }
  evaluationSteps.push({
    step: 'Networking Firewall',
    passed: true,
    detail: `Client IP '${req.clientIp}' allowed by '${account.publicNetworkAccess}'.`,
  });

  // 2. HTTPS Requirement
  if (account.supportsHttpsTrafficOnly && effectiveProtocol === 'http') {
    evaluationSteps.push({
      step: 'Secure Transfer (HTTPS)',
      passed: false,
      detail: 'Account requires HTTPS secure transfer, but HTTP was sent.',
    });
    return {
      status: 400,
      statusText: 'Bad Request',
      errorCode: 'AccountRequiresHttps',
      message: '400 AccountRequiresHttps: The account being accessed does not support http.',
      headers: baseHeaders,
      evaluationSteps,
    };
  }
  evaluationSteps.push({
    step: 'Secure Transfer (HTTPS)',
    passed: true,
    detail: `Protocol '${effectiveProtocol.toUpperCase()}' satisfies account setting.`,
  });

  // 3. CORS Evaluation (if Origin header present)
  if (req.origin && req.origin.trim()) {
    const origin = req.origin.trim();
    const matchedCors = account.corsRules.find(
      (r) =>
        (r.allowedOrigins.includes('*') || r.allowedOrigins.includes(origin)) &&
        (req.method === 'OPTIONS' || r.allowedMethods.includes(req.method === 'LIST' ? 'GET' : req.method))
    );
    if (matchedCors) {
      baseHeaders['Access-Control-Allow-Origin'] = matchedCors.allowedOrigins.includes('*') ? '*' : origin;
      baseHeaders['Access-Control-Allow-Methods'] = matchedCors.allowedMethods.join(', ');
      baseHeaders['Access-Control-Max-Age'] = String(matchedCors.maxAgeInSeconds);
      if (matchedCors.exposedHeaders.length > 0) {
        baseHeaders['Access-Control-Expose-Headers'] = matchedCors.exposedHeaders.join(', ');
      }
      evaluationSteps.push({
        step: 'CORS Policy',
        passed: true,
        detail: `Origin '${origin}' matched CORS rule.`,
      });
      if (req.method === 'OPTIONS') {
        return {
          status: 200,
          statusText: 'OK (CORS Preflight)',
          message: `200 OK: CORS preflight approved for origin '${origin}'.`,
          headers: baseHeaders,
          evaluationSteps,
        };
      }
    } else {
      evaluationSteps.push({
        step: 'CORS Policy',
        passed: false,
        detail: `No CORS rule matches Origin '${origin}' for method ${req.method}.`,
      });
      if (req.method === 'OPTIONS') {
        return {
          status: 403,
          statusText: 'Forbidden',
          errorCode: 'CorsPreflightFailure',
          message: `403 CorsPreflightFailure: Origin '${origin}' is not allowed by account CORS rules.`,
          headers: baseHeaders,
          evaluationSteps,
        };
      }
    }
  }

  // 4. Authentication & Authorization (SAS vs RBAC / Anonymous)
  const searchParams = parsedUrl.searchParams;
  const hasSas = searchParams.has('sig');
  const container = account.containers.find((c) => c.name === containerName && !c.isDeleted);
  const blob = container?.blobs.find((b) => b.name === blobName && !b.isDeleted);

  if (hasSas) {
    const sig = searchParams.get('sig') ?? '';
    const matchedRecord = state.sasTokens.find(
      (t) => t.accountId === account.id && new URLSearchParams(t.token.replace(/^\?/, '')).get('sig') === sig
    );

    if (!matchedRecord) {
      evaluationSteps.push({
        step: 'SAS Signature Verification',
        passed: false,
        detail: 'Signature does not match any valid key or delegation in this sandbox.',
      });
      return {
        status: 403,
        statusText: 'Forbidden',
        errorCode: 'AuthenticationFailed',
        message: '403 AuthenticationFailed: Server failed to authenticate the request. Make sure the SAS signature is valid.',
        headers: baseHeaders,
        evaluationSteps,
      };
    }

    // Check Signing Key Version (Key Rotation revocation!)
    if (matchedRecord.sasType !== 'UserDelegation' && matchedRecord.signingKey) {
      const currentKeyVersion = account.accessKeys[matchedRecord.signingKey].version;
      if (matchedRecord.signingKeyVersion !== currentKeyVersion) {
        evaluationSteps.push({
          step: 'Signing Key Validity',
          passed: false,
          detail: `Signed with ${matchedRecord.signingKey} (v${matchedRecord.signingKeyVersion}), which was rotated to v${currentKeyVersion}!`,
        });
        return {
          status: 403,
          statusText: 'Forbidden',
          errorCode: 'AuthenticationFailed',
          message: `403 AuthenticationFailed: Signature did not match. Access key '${matchedRecord.signingKey}' was rotated after this SAS token was generated.`,
          headers: baseHeaders,
          evaluationSteps,
        };
      }
      evaluationSteps.push({
        step: 'Signing Key Validity',
        passed: true,
        detail: `Signed with active ${matchedRecord.signingKey} (v${currentKeyVersion}).`,
      });
    } else {
      evaluationSteps.push({
        step: 'User Delegation Key',
        passed: true,
        detail: `Signed via Microsoft Entra ID (${matchedRecord.signedByRole ?? 'Entra ID'}) — unaffected by account key rotation.`,
      });
    }

    // Check Stored Access Policy if linked
    let effectivePermissions = matchedRecord.permissions;
    let effectiveStart = matchedRecord.startAt;
    let effectiveExpiry = matchedRecord.expiryAt;

    if (matchedRecord.storedPolicyId) {
      const targetContainer = account.containers.find((c) => c.name === matchedRecord.containerName);
      const policy = targetContainer?.storedAccessPolicies.find((p) => p.id === matchedRecord.storedPolicyId);
      if (!policy) {
        evaluationSteps.push({
          step: 'Stored Access Policy',
          passed: false,
          detail: `Linked Stored Access Policy '${matchedRecord.storedPolicyId}' was revoked or deleted.`,
        });
        return {
          status: 403,
          statusText: 'Forbidden',
          errorCode: 'AuthenticationFailed',
          message: `403 AuthenticationFailed: Stored Access Policy '${matchedRecord.storedPolicyId}' no longer exists (SAS revoked).`,
          headers: baseHeaders,
          evaluationSteps,
        };
      }
      effectivePermissions = policy.permissions;
      effectiveStart = policy.startAt;
      effectiveExpiry = policy.expiryAt;
      evaluationSteps.push({
        step: 'Stored Access Policy',
        passed: true,
        detail: `Resolved policy '${policy.id}' (perms: ${policy.permissions}).`,
      });
    }

    // Check Time Window against Simulated Clock
    if (state.simulatedTimeMs < effectiveStart || state.simulatedTimeMs > effectiveExpiry) {
      evaluationSteps.push({
        step: 'SAS Time Window',
        passed: false,
        detail: `Simulated time (${new Date(state.simulatedTimeMs).toISOString().slice(0, 10)}) is outside [${new Date(effectiveStart).toISOString().slice(0, 10)} .. ${new Date(effectiveExpiry).toISOString().slice(0, 10)}].`,
      });
      return {
        status: 403,
        statusText: 'Forbidden',
        errorCode: 'AuthenticationFailed',
        message: '403 AuthenticationFailed: Signed expiry time has passed or signature is not yet valid.',
        headers: baseHeaders,
        evaluationSteps,
      };
    }
    evaluationSteps.push({
      step: 'SAS Time Window',
      passed: true,
      detail: `Valid until ${new Date(effectiveExpiry).toISOString().slice(0, 10)}.`,
    });

    // Check SAS Protocol
    if (matchedRecord.protocol === 'https' && effectiveProtocol !== 'https') {
      evaluationSteps.push({
        step: 'SAS Protocol Restriction',
        passed: false,
        detail: 'SAS requires HTTPS-only (spr=https).',
      });
      return {
        status: 403,
        statusText: 'Forbidden',
        errorCode: 'AuthorizationProtocolMismatch',
        message: '403 AuthorizationProtocolMismatch: This SAS token only permits HTTPS requests.',
        headers: baseHeaders,
        evaluationSteps,
      };
    }

    // Check SAS Allowed IP
    if (matchedRecord.allowedIp && matchedRecord.allowedIp.trim()) {
      if (!ipMatchesCidr(req.clientIp, matchedRecord.allowedIp)) {
        evaluationSteps.push({
          step: 'SAS IP Restriction',
          passed: false,
          detail: `Client IP '${req.clientIp}' does not match SAS sip='${matchedRecord.allowedIp}'.`,
        });
        return {
          status: 403,
          statusText: 'Forbidden',
          errorCode: 'AuthorizationSourceIPMismatch',
          message: `403 AuthorizationSourceIPMismatch: Client IP ${req.clientIp} is not authorized by SAS token.`,
          headers: baseHeaders,
          evaluationSteps,
        };
      }
    }

    // Check Scope (Service/UserDelegation SAS container/blob scope)
    if (matchedRecord.containerName && matchedRecord.containerName !== containerName) {
      evaluationSteps.push({
        step: 'SAS Resource Scope',
        passed: false,
        detail: `SAS is scoped to container '${matchedRecord.containerName}', requested '${containerName}'.`,
      });
      return {
        status: 403,
        statusText: 'Forbidden',
        errorCode: 'AuthorizationResourceTypeMismatch',
        message: '403 AuthorizationResourceTypeMismatch: SAS token is not valid for this container.',
        headers: baseHeaders,
        evaluationSteps,
      };
    }
    if (matchedRecord.blobName && matchedRecord.blobName !== blobName) {
      evaluationSteps.push({
        step: 'SAS Resource Scope',
        passed: false,
        detail: `SAS is scoped to blob '${matchedRecord.blobName}', requested '${blobName}'.`,
      });
      return {
        status: 403,
        statusText: 'Forbidden',
        errorCode: 'AuthorizationResourceTypeMismatch',
        message: '403 AuthorizationResourceTypeMismatch: SAS token is not valid for this blob.',
        headers: baseHeaders,
        evaluationSteps,
      };
    }

    // Check Permission Bitmask
    const requiredPerm =
      req.method === 'GET' ? 'r' : req.method === 'LIST' ? 'l' : req.method === 'PUT' ? 'w' : 'd';
    if (!effectivePermissions.includes(requiredPerm)) {
      evaluationSteps.push({
        step: 'SAS Permission Bitmask',
        passed: false,
        detail: `Method ${req.method} requires '${requiredPerm}', but SAS grants '${effectivePermissions}'.`,
      });
      return {
        status: 403,
        statusText: 'Forbidden',
        errorCode: 'AuthorizationPermissionMismatch',
        message: `403 AuthorizationPermissionMismatch: SAS token permissions '${effectivePermissions}' do not include '${requiredPerm}' for ${req.method}.`,
        headers: baseHeaders,
        evaluationSteps,
      };
    }
    evaluationSteps.push({
      step: 'SAS Permission Bitmask',
      passed: true,
      detail: `Permission '${requiredPerm}' granted in '${effectivePermissions}'.`,
    });
  } else {
    // No SAS -> Evaluate Acting Identity RBAC / Anonymous Access
    const rbacAction: RbacAction =
      req.method === 'GET'
        ? 'read_blob'
        : req.method === 'LIST'
          ? 'list_blobs'
          : req.method === 'PUT'
            ? 'write_blob'
            : 'delete_blob';

    const authResult = evaluateRbacPermission(state.actingRole, rbacAction, {
      accountAllowsAnonymous: account.allowBlobPublicAccess,
      containerPublicAccess: container?.publicAccess,
    });
    evaluationSteps.push({
      step: `Identity Auth (${state.actingRole})`,
      passed: authResult.allowed,
      detail: authResult.reason,
    });
    if (!authResult.allowed) {
      return {
        status: authResult.statusCode,
        statusText: authResult.statusCode === 404 ? 'Not Found' : 'Forbidden',
        errorCode: authResult.errorCode,
        message: `${authResult.statusCode} ${authResult.errorCode}: ${authResult.reason}`,
        headers: baseHeaders,
        evaluationSteps,
      };
    }
  }

  // 5. Resource Resolution
  if (!container) {
    evaluationSteps.push({ step: 'Resource Lookup', passed: false, detail: `Container '${containerName}' not found.` });
    return {
      status: 404,
      statusText: 'Not Found',
      errorCode: 'ContainerNotFound',
      message: `404 ContainerNotFound: The specified container '${containerName}' does not exist.`,
      headers: baseHeaders,
      evaluationSteps,
    };
  }

  if (req.method === 'LIST') {
    const activeBlobs = container.blobs.filter((b) => !b.isDeleted);
    evaluationSteps.push({
      step: 'Container Listing',
      passed: true,
      detail: `Listed ${activeBlobs.length} active blob(s) in '${container.name}'.`,
    });
    return {
      status: 200,
      statusText: 'OK',
      message: `200 OK: Listed ${activeBlobs.length} blobs in container '${container.name}'.`,
      headers: {
        ...baseHeaders,
        'Content-Type': 'application/xml',
      },
      bodyPreview: JSON.stringify(
        activeBlobs.map((b) => ({ name: b.name, tier: b.accessTier, type: b.blobType, size: formatBytesOrVirtual(b) })),
        null,
        2
      ),
      evaluationSteps,
    };
  }

  if (!blob && req.method !== 'PUT') {
    evaluationSteps.push({ step: 'Resource Lookup', passed: false, detail: `Blob '${blobName}' not found.` });
    return {
      status: 404,
      statusText: 'Not Found',
      errorCode: 'BlobNotFound',
      message: `404 BlobNotFound: The specified blob '${blobName}' does not exist.`,
      headers: baseHeaders,
      evaluationSteps,
    };
  }

  // 6. Archive Offline Check
  if (blob && blob.accessTier === 'Archive' && (req.method === 'GET' || req.method === 'PUT')) {
    evaluationSteps.push({
      step: 'Access Tier State',
      passed: false,
      detail: 'Blob is currently offline in the Archive tier.',
    });
    return {
      status: 409,
      statusText: 'Conflict',
      errorCode: 'BlobArchived',
      message: '409 BlobArchived: This operation is not permitted on an archived blob. Rehydrate the blob to Hot, Cool, or Cold first.',
      headers: {
        ...baseHeaders,
        'x-ms-access-tier': 'Archive',
        'x-ms-blob-type': blob.blobType,
        ETag: blob.etag,
      },
      evaluationSteps,
    };
  }

  // 7. Lease Check on Write/Delete
  if (blob && (req.method === 'PUT' || req.method === 'DELETE') && blob.lease.state === 'leased') {
    if (!req.leaseId || req.leaseId !== blob.lease.leaseId) {
      evaluationSteps.push({
        step: 'Blob Lease Enforcement',
        passed: false,
        detail: 'Blob has an active lease and no matching x-ms-lease-id header was supplied.',
      });
      return {
        status: 412,
        statusText: 'Precondition Failed',
        errorCode: 'LeaseIdMissing',
        message: '412 LeaseIdMissing: There is currently a lease on the blob and no lease ID was specified in the request.',
        headers: {
          ...baseHeaders,
          'x-ms-lease-state': 'leased',
        },
        evaluationSteps,
      };
    }
  }

  // 8. Immutability WORM Check on Write/Delete
  if (blob && (req.method === 'PUT' || req.method === 'DELETE')) {
    const imm = isBlobImmutable(container, blob, state.simulatedTimeMs);
    if (imm.immutable) {
      evaluationSteps.push({
        step: 'Immutability (WORM) Policy',
        passed: false,
        detail: imm.reason ?? 'Blob is immutable.',
      });
      return {
        status: 412,
        statusText: 'Precondition Failed',
        errorCode: 'BlobImmutableDueToPolicy',
        message: `412 BlobImmutableDueToPolicy: This operation is not permitted as the blob is immutable due to one or more policies. ${imm.reason}`,
        headers: baseHeaders,
        evaluationSteps,
      };
    }
  }

  // 9. Success
  const responseHeaders: Record<string, string> = {
    ...baseHeaders,
    'x-ms-blob-type': blob?.blobType ?? 'BlockBlob',
    'x-ms-access-tier': blob?.accessTier ?? account.defaultAccessTier,
    'x-ms-lease-state': blob?.lease.state ?? 'available',
    'x-ms-server-encrypted': 'true',
    ETag: blob?.etag ?? `"0x8DC${Math.random().toString(16).slice(2, 10).toUpperCase()}"`,
    'Content-MD5': blob?.contentMd5 ?? '1B2M2Y8AsgTpgAmY7PhCfg==',
    'Content-Length': String(blob?.sizeBytes ?? (req.body?.length ?? 0)),
    'Content-Type': blob?.contentType ?? 'application/octet-stream',
  };

  evaluationSteps.push({
    step: 'Operation Executed',
    passed: true,
    detail: `${req.method} succeeded on ${container.name}/${blobName || '(container)'}.`,
  });

  return {
    status: req.method === 'PUT' ? 201 : req.method === 'DELETE' ? 202 : 200,
    statusText: req.method === 'PUT' ? 'Created' : req.method === 'DELETE' ? 'Accepted' : 'OK',
    message: `${req.method === 'PUT' ? '201 Created' : req.method === 'DELETE' ? '202 Accepted' : '200 OK'}: Request succeeded.`,
    headers: responseHeaders,
    bodyPreview:
      req.method === 'GET' && blob
        ? blob.isVirtual
          ? `[Simulated ${formatBytesOrVirtual(blob)} binary payload — Tier: ${blob.accessTier}, Type: ${blob.blobType}]`
          : blob.content ?? '(empty blob)'
        : undefined,
    evaluationSteps,
  };
}

/**
 * Evaluates Azure Blob Index Tag query syntax, e.g.:
 *   Project = 'Alpha' AND Tier = 'Hot'
 *   Department = 'Finance' OR Confidential = 'True'
 */
export function parseAndEvalTagQuery(
  items: Array<{ account: StorageAccount; container: ContainerItem; blob: BlobItem }>,
  rawQuery: string
): {
  results: Array<{ account: StorageAccount; container: ContainerItem; blob: BlobItem }>;
  error?: string;
} {
  const query = rawQuery.trim();
  if (!query) return { results: items };

  // Split by OR first (lower precedence), then AND
  const orGroups = query.split(/\s+OR\s+/i);

  const parsedOr: Array<Array<{ key: string; op: string; val: string }>> = [];
  const clauseRegex = /^"?([A-Za-z0-9_.-]+)"?\s*(=|!=|>=|<=|>|<)\s*'([^']*)'$/;

  for (const group of orGroups) {
    const andClauses = group.split(/\s+AND\s+/i);
    const parsedAnd: Array<{ key: string; op: string; val: string }> = [];
    for (const rawClause of andClauses) {
      const cleaned = rawClause.trim().replace(/^\(+|\)+$/g, '').trim();
      const match = cleaned.match(clauseRegex);
      if (!match) {
        return {
          results: [],
          error: `Invalid tag query syntax near "${cleaned}". Example: Project = 'Alpha' AND Confidential = 'True'`,
        };
      }
      parsedAnd.push({ key: match[1], op: match[2], val: match[3] });
    }
    parsedOr.push(parsedAnd);
  }

  const results = items.filter(({ blob }) => {
    return parsedOr.some((andGroup) =>
      andGroup.every(({ key, op, val }) => {
        const tagVal = blob.tags[key];
        if (tagVal === undefined) {
          return op === '!=';
        }
        switch (op) {
          case '=':
            return tagVal === val;
          case '!=':
            return tagVal !== val;
          case '>':
            return tagVal > val;
          case '<':
            return tagVal < val;
          case '>=':
            return tagVal >= val;
          case '<=':
            return tagVal <= val;
          default:
            return false;
        }
      })
    );
  });

  return { results };
}

export function detectAnomalies(state: SandboxState): AnomalyItem[] {
  const anomalies: AnomalyItem[] = [];

  for (const acc of state.accounts) {
    if (!acc.supportsHttpsTrafficOnly) {
      anomalies.push({
        id: `https-${acc.id}`,
        severity: 'High',
        category: 'Security',
        resource: acc.name,
        title: 'Secure transfer (HTTPS only) is disabled',
        description: `Storage account '${acc.name}' permits unencrypted HTTP REST calls.`,
        recommendation: 'Enable "Require secure transfer for REST API operations" in Configuration.',
      });
    }

    if (acc.minTlsVersion !== '1.2') {
      anomalies.push({
        id: `tls-${acc.id}`,
        severity: 'High',
        category: 'Security',
        resource: acc.name,
        title: `Outdated Minimum TLS version (${acc.minTlsVersion})`,
        description: `TLS ${acc.minTlsVersion} is deprecated and fails enterprise compliance baselines.`,
        recommendation: 'Set Minimum TLS version to 1.2 in Configuration.',
      });
    }

    if (acc.allowBlobPublicAccess) {
      const publicContainers = acc.containers.filter((c) => !c.isDeleted && c.publicAccess !== 'Private' && c.name !== '$web');
      if (publicContainers.length > 0) {
        anomalies.push({
          id: `pub-${acc.id}`,
          severity: 'Medium',
          category: 'Security',
          resource: `${acc.name}/${publicContainers.map((c) => c.name).join(', ')}`,
          title: 'Anonymous public access active on containers',
          description: `${publicContainers.length} container(s) allow unauthenticated internet read access.`,
          recommendation: 'Restrict to Private and issue time-bound User Delegation SAS tokens or RBAC.',
        });
      }
    }

    if (!acc.blobSoftDeleteEnabled || !acc.versioningEnabled) {
      anomalies.push({
        id: `prot-${acc.id}`,
        severity: 'Medium',
        category: 'Resiliency',
        resource: acc.name,
        title: 'Incomplete ransomware / accidental deletion protection',
        description: `Blob Soft Delete (${acc.blobSoftDeleteEnabled ? 'On' : 'Off'}) and Versioning (${acc.versioningEnabled ? 'On' : 'Off'}) should both be enabled.`,
        recommendation: 'Enable Blob Versioning and 14+ day Soft Delete under Data Protection.',
      });
    }

    // Cost anomaly: large Hot blobs older than 45 days without lifecycle rules
    let staleHotGB = 0;
    for (const c of acc.containers) {
      if (c.isDeleted) continue;
      for (const b of c.blobs) {
        if (b.isDeleted) continue;
        const ageDays = (state.simulatedTimeMs - b.lastModifiedAt) / MS_PER_DAY;
        if (b.accessTier === 'Hot' && ageDays >= 45) {
          staleHotGB += getBlobEffectiveGB(b);
        }
      }
    }
    if (staleHotGB >= 50 && acc.lifecycleRules.filter((r) => r.enabled).length === 0) {
      anomalies.push({
        id: `cost-hot-${acc.id}`,
        severity: 'Medium',
        category: 'Cost',
        resource: acc.name,
        title: `${staleHotGB.toFixed(0)} GB of stale data sitting in Hot tier`,
        description: `Data older than 45 days in Hot tier without Lifecycle Management automation costs ~${((staleHotGB * (0.0184 - 0.0036))).toFixed(2)}/mo more than Cold tier.`,
        recommendation: 'Add a Lifecycle Management rule to automatically tier aged blobs to Cool/Cold/Archive.',
      });
    }
  }

  // Expiring or expired SAS tokens
  const expiredSas = state.sasTokens.filter((s) => s.expiryAt < state.simulatedTimeMs);
  if (expiredSas.length > 0) {
    anomalies.push({
      id: 'sas-expired',
      severity: 'Low',
      category: 'Operations',
      resource: `${expiredSas.length} SAS token(s)`,
      title: 'Expired SAS tokens present in registry',
      description: `${expiredSas.length} generated SAS URL(s) have passed their expiry against the simulated clock.`,
      recommendation: 'Rotate or regenerate short-lived User Delegation SAS tokens as needed.',
    });
  }

  // Error spike detection in recent activity logs
  const recentErrors = state.activityLogs.slice(0, 15).filter((l) => l.statusCode >= 400);
  if (recentErrors.length >= 3) {
    anomalies.push({
      id: 'err-spike',
      severity: 'High',
      category: 'Operations',
      resource: recentErrors[0].accountName,
      title: `Elevated HTTP 4xx error spike (${recentErrors.length} recent failures)`,
      description: `Latest error: ${recentErrors[0].statusCode} ${recentErrors[0].statusText} — ${recentErrors[0].detail}`,
      recommendation: 'Ask AI Cloud Mentor to diagnose the root cause of these recent 4xx failures.',
    });
  }

  return anomalies;
}
