export type AzureRegion =
  | 'East US'
  | 'East US 2'
  | 'West Europe'
  | 'Southeast Asia'
  | 'Central India';

export type PerformanceTier = 'Standard (GPv2)' | 'Premium (BlockBlobStorage)';

export type RedundancyType = 'LRS' | 'ZRS' | 'GRS' | 'GZRS' | 'RA-GRS' | 'RA-GZRS';

export type AccessTier = 'Hot' | 'Cool' | 'Cold' | 'Archive' | 'Smart';

export type MinTlsVersion = '1.0' | '1.1' | '1.2';

export type PublicNetworkAccess = 'Enabled' | 'SelectedNetworks' | 'Disabled';

export type PublicAccessLevel = 'Private' | 'Blob' | 'Container';

export type BlobType = 'BlockBlob' | 'AppendBlob' | 'PageBlob';

export type RbacRole =
  | 'Storage Blob Data Owner'
  | 'Storage Blob Data Contributor'
  | 'Storage Blob Data Reader'
  | 'Azure Contributor'
  | 'Anonymous User';

export type BladeId =
  | 'overview'
  | 'containers'
  | 'lifecycle'
  | 'object-replication'
  | 'static-website'
  | 'data-protection'
  | 'storage-browser'
  | 'access-keys'
  | 'sas'
  | 'networking'
  | 'iam'
  | 'configuration'
  | 'cors'
  | 'encryption'
  | 'monitoring';

export interface ImmutabilityPolicy {
  mode: 'Unlocked' | 'Locked';
  retentionDays: number;
  createdAt: number; // simulated timestamp ms
  expiresAt: number; // simulated timestamp ms
}

export interface LeaseInfo {
  state: 'available' | 'leased' | 'breaking' | 'broken';
  leaseId?: string;
  durationSeconds?: number; // -1 for infinite
  acquiredAt?: number;
  expiresAt?: number; // undefined if infinite
}

export interface BlobVersion {
  versionId: string;
  createdAt: number;
  sizeBytes: number;
  virtualSizeGB?: number;
  etag: string;
  content?: string;
  contentType: string;
  accessTier: AccessTier;
  metadata: Record<string, string>;
  immutabilityPolicy?: ImmutabilityPolicy;
  legalHoldTags: string[];
}

export interface BlobSnapshot {
  snapshotId: string;
  createdAt: number;
  sizeBytes: number;
  virtualSizeGB?: number;
  etag: string;
  content?: string;
  contentType: string;
  accessTier: AccessTier;
  metadata: Record<string, string>;
}

export interface RehydrationState {
  status: 'rehydrate-pending-to-hot' | 'rehydrate-pending-to-cool' | 'rehydrate-pending-to-cold';
  targetTier: 'Hot' | 'Cool' | 'Cold';
  priority: 'Standard' | 'High';
  startedAt: number;
  estimatedCompletionAt: number;
}

export interface BlobItem {
  id: string;
  name: string; // virtual path e.g. logs/2026/app.log
  blobType: BlobType;
  contentType: string;
  sizeBytes: number;
  virtualSizeGB?: number; // for simulated multi-GB virtual blobs
  isVirtual: boolean;
  content?: string; // text/HTML/JSON/dataURL for small real files
  accessTier: AccessTier;
  smartEffectiveTier?: 'Hot' | 'Cool' | 'Cold';
  tierChangedAt: number;
  createdAt: number;
  lastModifiedAt: number;
  lastAccessedAt: number;
  etag: string;
  contentMd5: string;
  versionId: string;
  versions: BlobVersion[];
  snapshots: BlobSnapshot[];
  metadata: Record<string, string>;
  tags: Record<string, string>; // Blob Index Tags
  lease: LeaseInfo;
  immutabilityPolicy?: ImmutabilityPolicy;
  legalHoldTags: string[];
  rehydration?: RehydrationState;
  isDeleted: boolean;
  deletedAt?: number;
  deletedRetentionDays?: number;
  appendBlockCount?: number;
}

export interface StoredAccessPolicy {
  id: string; // policy name
  permissions: string; // e.g. 'rwdl'
  startAt: number;
  expiryAt: number;
}

export interface ContainerItem {
  id: string;
  name: string;
  publicAccess: PublicAccessLevel;
  createdAt: number;
  lastModifiedAt: number;
  etag: string;
  metadata: Record<string, string>;
  immutabilityPolicy?: ImmutabilityPolicy;
  legalHoldTags: string[];
  storedAccessPolicies: StoredAccessPolicy[];
  blobs: BlobItem[];
  isDeleted: boolean;
  deletedAt?: number;
  deletedRetentionDays?: number;
}

export interface LifecycleRuleActions {
  tierToCoolDays?: number;
  tierToColdDays?: number;
  tierToArchiveDays?: number;
  deleteDays?: number;
  dateTrigger: 'daysAfterModificationGreaterThan' | 'daysAfterCreationGreaterThan' | 'daysAfterLastAccessTimeGreaterThan';
}

export interface LifecycleRule {
  id: string;
  name: string;
  enabled: boolean;
  prefixMatch: string[];
  blobIndexMatch: Array<{ name: string; op: '=='; value: string }>;
  baseBlob?: LifecycleRuleActions;
  snapshot?: Omit<LifecycleRuleActions, 'dateTrigger'> & { dateTrigger?: 'daysAfterCreationGreaterThan' };
  version?: Omit<LifecycleRuleActions, 'dateTrigger'> & { dateTrigger?: 'daysAfterCreationGreaterThan' };
}

export interface CorsRule {
  id: string;
  allowedOrigins: string[];
  allowedMethods: string[];
  allowedHeaders: string[];
  exposedHeaders: string[];
  maxAgeInSeconds: number;
}

export interface ObjectReplicationRule {
  id: string;
  sourceContainer: string;
  destinationAccountId: string;
  destinationAccountName: string;
  destinationContainer: string;
  prefixMatch: string[];
  minCreationTime?: number;
  lastSyncedAt?: number;
  replicatedCount: number;
}

export interface AccessKeyPair {
  key1: { value: string; version: number; rotatedAt: number };
  key2: { value: string; version: number; rotatedAt: number };
}

export interface SasTokenRecord {
  id: string;
  accountId: string;
  accountName: string;
  sasType: 'Account' | 'Service' | 'UserDelegation';
  containerName?: string;
  blobName?: string;
  services?: string; // b, f, q, t
  resourceTypes?: string; // s, c, o
  permissions: string; // r, a, c, w, d, l
  startAt: number;
  expiryAt: number;
  allowedIp?: string; // single IP or CIDR
  protocol: 'https' | 'https,http';
  signingKey?: 'key1' | 'key2';
  signingKeyVersion?: number;
  storedPolicyId?: string;
  signedByRole?: RbacRole;
  token: string;
  fullUrl: string;
  createdAt: number;
}

export interface StorageAccount {
  id: string;
  name: string;
  subscription: string;
  resourceGroup: string;
  region: AzureRegion;
  performance: PerformanceTier;
  redundancy: RedundancyType;
  createdAt: number;
  // Advanced & Configuration
  supportsHttpsTrafficOnly: boolean;
  allowBlobPublicAccess: boolean;
  hierarchicalNamespace: boolean; // ADLS Gen2
  defaultAccessTier: AccessTier;
  minTlsVersion: MinTlsVersion;
  // Data Protection
  blobSoftDeleteEnabled: boolean;
  blobSoftDeleteDays: number;
  containerSoftDeleteEnabled: boolean;
  containerSoftDeleteDays: number;
  versioningEnabled: boolean;
  changeFeedEnabled: boolean;
  pointInTimeRestoreEnabled: boolean;
  pointInTimeRestoreDays: number;
  // Networking
  publicNetworkAccess: PublicNetworkAccess;
  allowedIpRanges: string[]; // e.g. ['203.0.113.0/24', '10.0.0.5']
  allowedVnets: string[];
  // Static Website
  staticWebsiteEnabled: boolean;
  staticWebsiteIndexDoc: string;
  staticWebsiteErrorDoc: string;
  // Encryption
  encryptionKeySource: 'Microsoft.Storage' | 'Microsoft.Keyvault';
  keyVaultUri?: string;
  infrastructureEncryption: boolean;
  // Security & Policies
  accessKeys: AccessKeyPair;
  containers: ContainerItem[];
  lifecycleRules: LifecycleRule[];
  corsRules: CorsRule[];
  replicationRules: ObjectReplicationRule[];
}

export interface ActivityLogEntry {
  id: string;
  timestamp: number;
  accountName: string;
  containerName?: string;
  blobName?: string;
  operation: string;
  actor: string;
  statusCode: number;
  statusText: string;
  category: 'Management' | 'DataPlane' | 'Lifecycle' | 'Security' | 'Billing' | 'EventGrid';
  detail: string;
}

export interface BillingCharge {
  id: string;
  timestamp: number;
  accountName: string;
  blobName?: string;
  category: 'EarlyDeletion' | 'Rehydration' | 'Transactions' | 'Egress';
  amountUsd: number;
  description: string;
}

export interface TelemetryPoint {
  dayLabel: string;
  transactions: number;
  ingressMB: number;
  egressMB: number;
  errorCount: number;
}

export interface SandboxState {
  subscription: string;
  resourceGroups: string[];
  activeResourceGroup: string; // 'ALL' or specific RG
  actingRole: RbacRole;
  simulatedTimeMs: number;
  accounts: StorageAccount[];
  sasTokens: SasTokenRecord[];
  activityLogs: ActivityLogEntry[];
  billingCharges: BillingCharge[];
  telemetryHistory: TelemetryPoint[];
  transactionCount: number;
  // Tracking flags for interactive lab verifications
  observedEvents: {
    sawArchive409?: boolean;
    sawImmutable412?: boolean;
    sawKeyRotationRevocation?: boolean;
    sawSasGet200?: boolean;
    sawSasDelete403?: boolean;
    sawContributorDataDenied?: boolean;
    sawReaderUploadDenied?: boolean;
    sawAnonymousPublic200?: boolean;
    sawAnonymousPrivate404Or403?: boolean;
    sawStaticSitePreview?: boolean;
  };
}

export interface HttpTestRequest {
  url: string;
  method: 'GET' | 'PUT' | 'DELETE' | 'LIST' | 'OPTIONS';
  clientIp: string;
  protocol: 'https' | 'http';
  origin?: string;
  leaseId?: string;
  body?: string;
}

export interface HttpTestResponse {
  status: number;
  statusText: string;
  errorCode?: string;
  message: string;
  headers: Record<string, string>;
  bodyPreview?: string;
  evaluationSteps: Array<{
    step: string;
    passed: boolean;
    detail: string;
  }>;
}

export interface CostBreakdown {
  totalMonthlyUsd: number;
  storageUsd: number;
  transactionsUsd: number;
  earlyDeletionUsd: number;
  rehydrationUsd: number;
  byTierGB: Record<AccessTier, number>;
  byAccount: Array<{
    accountName: string;
    redundancy: RedundancyType;
    multiplier: number;
    capacityGB: number;
    monthlyStorageUsd: number;
  }>;
}

export interface LifecycleExecutionReport {
  timestamp: number;
  rulesEvaluated: number;
  blobsTiered: Array<{ account: string; container: string; blob: string; from: AccessTier; to: AccessTier; rule: string }>;
  blobsDeleted: Array<{ account: string; container: string; blob: string; rule: string }>;
  versionsOrSnapshotsDeleted: number;
  skippedErrors: string[];
}

export interface AnomalyItem {
  id: string;
  severity: 'High' | 'Medium' | 'Low';
  category: 'Security' | 'Cost' | 'Resiliency' | 'Operations';
  resource: string;
  title: string;
  description: string;
  recommendation: string;
}

export interface LabCheckResult {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface LabDefinition {
  id: string;
  number: number;
  title: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  summary: string;
  scenario: string;
  steps: string[];
  hints: string[];
}
