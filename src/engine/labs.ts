import { LabCheckResult, LabDefinition, SandboxState } from '../types/azure';
import {
  createContainer,
  createStorageAccount,
  toggleStaticWebsite,
  uploadBlob,
} from './sandboxMutations';

export const PRACTICE_LABS: LabDefinition[] = [
  {
    id: 'lab-1',
    number: 1,
    title: 'Public Read vs Private Security',
    difficulty: 'Beginner',
    summary: 'Configure account-level anonymous access, isolate public vs private containers, and verify anonymous access boundaries.',
    scenario:
      'Your marketing team needs public read access to product brochures while internal specs must remain strictly private. Configure both containers and test with the Anonymous User identity.',
    steps: [
      'Enable "Allow Blob anonymous access" on a storage account (Configuration blade).',
      'Create a container named "public-assets" with Anonymous Access Level set to "Blob" and upload at least one blob.',
      'Create a container named "private-docs" with Anonymous Access Level set to "Private" and upload at least one blob.',
      'Switch Acting Identity to "Anonymous User" and test GET requests against both blobs in the REST / URL Tester.',
    ],
    hints: [
      'Azure blocks setting container access to Blob/Container unless account-level "Allow Blob anonymous access" is Enabled.',
      'With "Blob" access, anonymous users can GET known blob URLs but receive 403 on LIST.',
    ],
  },
  {
    id: 'lab-2',
    number: 2,
    title: 'Time-Limited SAS & Key Rotation',
    difficulty: 'Intermediate',
    summary: 'Issue a read-only SAS token, verify least privilege (GET 200 / DELETE 403), then revoke it immediately via key rotation.',
    scenario:
      'An external vendor needs temporary read-only access to a report for 7 days. Verify they cannot delete it, then simulate a leaked token by rotating the signing key.',
    steps: [
      'Generate a Read-only ("r") Service or Account SAS token signed with key1 expiring in 7 days.',
      'In the REST / URL Tester, send GET with the SAS URL (verify 200 OK) and DELETE (verify 403 AuthorizationPermissionMismatch).',
      'Go to Security + networking -> Access keys and click "Rotate Key" on key1.',
      'Re-run GET in the URL Tester with the same SAS URL and observe 403 AuthenticationFailed.',
    ],
    hints: [
      'Account SAS and Service SAS are signed by key1 or key2 — rotating that key instantly revokes every SAS signed by it.',
      'User Delegation SAS uses Microsoft Entra ID instead of account keys, so key rotation does NOT break it.',
    ],
  },
  {
    id: 'lab-3',
    number: 3,
    title: 'Archive Tier & Rehydration',
    difficulty: 'Intermediate',
    summary: 'Move a blob in an LRS account to Archive, experience the 409 BlobArchived offline lock, and rehydrate it to Hot.',
    scenario:
      'Finance needs to archive cold audit backups for ultra-low storage cost ($0.00099/GB), then urgently restore one file for an inspection.',
    steps: [
      'Select an LRS/GRS/RA-GRS account (Archive is blocked on ZRS/GZRS!) and move a Block Blob to the Archive tier.',
      'Attempt to Preview/Download or GET the archived blob and observe the 409 BlobArchived error.',
      'Click "Rehydrate" on the blob, select Target Tier "Hot" with "High" priority, then complete rehydration (button or Time-Travel).',
    ],
    hints: [
      'Metadata and Blob Index Tags remain readable even while a blob is offline in Archive tier.',
      'Moving a blob out of Archive before 180 days logs a prorated Early Deletion fee in your Cost Estimator!',
    ],
  },
  {
    id: 'lab-4',
    number: 4,
    title: 'Lifecycle Cost Automation',
    difficulty: 'Intermediate',
    summary: 'Automate Cool -> Archive -> Delete transitions for logs/ prefix and verify all 3 stages with Simulated Time-Travel.',
    scenario:
      'Application logs under the "logs/" prefix grow rapidly. Build an automated Lifecycle Management rule so no manual tiering is required.',
    steps: [
      'Upload a Block Blob with prefix "logs/" (e.g., logs/service.log) in Hot tier on an LRS account.',
      'Create an enabled Lifecycle Management rule matching prefix "logs/" with: Cool at 30 days, Archive at 90 days, Delete at 180 days.',
      'Use the top Simulated Time-Travel Clock (+30 Days, +90 Days, +180 Days) to observe automatic tiering and deletion.',
    ],
    hints: [
      'Every time you advance the Simulated Time-Travel Clock, Azure Blob Studio automatically evaluates all enabled Lifecycle rules.',
    ],
  },
  {
    id: 'lab-5',
    number: 5,
    title: 'Ransomware Defense (Soft Delete + Versioning)',
    difficulty: 'Intermediate',
    summary: 'Protect critical data with Blob Versioning and 14-day Soft Delete, simulate destructive overwrite/deletion, and recover.',
    scenario:
      'A compromised script overwrites and deletes a critical configuration file. Enable data protection first, simulate the incident, and recover the original content.',
    steps: [
      'Enable Blob Versioning and Blob Soft Delete (>= 14 days) in the Data protection blade.',
      'Upload a file, then overwrite it with different content (creating a preserved version) and delete it.',
      'Toggle "Show deleted blobs", click "Undelete", then open the Versions tab and click "Make Current Version" to restore the original version.',
    ],
    hints: [
      'Soft-deleted blobs are permanently purged automatically if you Time-Travel past the retention window.',
    ],
  },
  {
    id: 'lab-6',
    number: 6,
    title: 'Compliance WORM Lock',
    difficulty: 'Advanced',
    summary: 'Apply a 30-day Locked Time-Based Retention immutability policy and verify deletion is blocked with 412 BlobImmutableDueToPolicy.',
    scenario:
      'SEC 17a-4 regulations mandate Write-Once-Read-Many (WORM) protection for financial statements so not even a Storage Owner can delete them.',
    steps: [
      'Create (or select) a container named "compliance".',
      'Apply a 30-day Time-Based Retention immutability policy and set its state to "Locked".',
      'Upload a financial record blob into "compliance", then attempt to delete it and confirm 412 BlobImmutableDueToPolicy.',
    ],
    hints: [
      'Once an immutability policy is Locked, Azure only allows extending the retention duration — shortening or deleting it is permanently blocked.',
    ],
  },
  {
    id: 'lab-7',
    number: 7,
    title: 'RBAC Principle of Least Privilege',
    difficulty: 'Beginner',
    summary: 'Experience the classic AZ-104 exam trap: Azure Contributor has zero Entra ID data-plane access, while Storage Blob Data Reader allows read-only.',
    scenario:
      'A junior administrator with the "Azure Contributor" role reports getting 403 errors when trying to browse blob contents. Diagnose and compare roles.',
    steps: [
      'Switch Acting Identity to "Azure Contributor" and try uploading or reading a blob via Entra ID — observe 403 AuthorizationPermissionMismatch.',
      'Switch Acting Identity to "Storage Blob Data Reader" — verify you can list/read blobs, but attempting to upload fails with 403.',
    ],
    hints: [
      'Azure Contributor is strictly Management Plane (ARM). Data plane access via Entra ID requires Storage Blob Data Reader, Contributor, or Owner.',
    ],
  },
  {
    id: 'lab-8',
    number: 8,
    title: 'Static Website Hosting',
    difficulty: 'Beginner',
    summary: 'Enable Static Website hosting ($web), deploy index.html and 404.html, and preview the live rendered page.',
    scenario:
      'Host a zero-server documentation landing page directly from Azure Blob Storage with custom index and 404 error documents.',
    steps: [
      'Open the "Static website" blade and enable Static Website Hosting (auto-creates the $web container).',
      'Upload an "index.html" and a "404.html" blob into the "$web" container.',
      'Click "Open Primary Endpoint" to render your HTML inside the live `.web.core.windows.net` preview modal.',
    ],
    hints: [
      'Static website endpoints use the `.web.core.windows.net` hostname and serve blobs directly from `$web`.',
    ],
  },
];

export function loadLabSetup(labId: string, currentState: SandboxState): { nextState: SandboxState; focusAccountId?: string; message: string } {
  let state: SandboxState = {
    ...currentState,
    actingRole: 'Storage Blob Data Owner',
  };

  const ensureAccount = (name: string, opts?: { allowPublic?: boolean; versioning?: boolean; softDeleteDays?: number }) => {
    const existing = state.accounts.find((a) => a.name === name);
    if (existing) {
      state = {
        ...state,
        accounts: state.accounts.map((a) =>
          a.id === existing.id
            ? {
                ...a,
                allowBlobPublicAccess: opts?.allowPublic ?? a.allowBlobPublicAccess,
                versioningEnabled: opts?.versioning ?? a.versioningEnabled,
                blobSoftDeleteEnabled: opts?.softDeleteDays ? true : a.blobSoftDeleteEnabled,
                blobSoftDeleteDays: opts?.softDeleteDays ?? a.blobSoftDeleteDays,
              }
            : a
        ),
      };
      return state.accounts.find((a) => a.id === existing.id)!;
    }
    const res = createStorageAccount(state, {
      name,
      resourceGroup: 'rg-storage-sandbox',
      region: 'East US',
      performance: 'Standard (GPv2)',
      redundancy: 'LRS',
      supportsHttpsTrafficOnly: true,
      allowBlobPublicAccess: opts?.allowPublic ?? false,
      hierarchicalNamespace: false,
      defaultAccessTier: 'Hot',
      minTlsVersion: '1.2',
      blobSoftDeleteEnabled: true,
      blobSoftDeleteDays: opts?.softDeleteDays ?? 14,
      containerSoftDeleteEnabled: true,
      containerSoftDeleteDays: 7,
      versioningEnabled: opts?.versioning ?? true,
      pointInTimeRestoreEnabled: false,
      publicNetworkAccess: 'Enabled',
    });
    state = res.state;
    return res.data!;
  };

  if (labId === 'lab-1') {
    const acc = ensureAccount('stlab1publicsec', { allowPublic: false });
    return {
      nextState: state,
      focusAccountId: acc.id,
      message: "Lab 1 workspace ready on 'stlab1publicsec'. Enable anonymous access in Configuration, then create public-assets & private-docs.",
    };
  }

  if (labId === 'lab-2') {
    const acc = ensureAccount('stlab2saskeyrot');
    const cRes = createContainer(state, acc.id, 'vendor-reports', 'Private');
    state = cRes.state;
    const cnt = state.accounts.find((a) => a.id === acc.id)!.containers.find((c) => c.name === 'vendor-reports')!;
    const bRes = uploadBlob(state, {
      accountId: acc.id,
      containerId: cnt.id,
      name: 'q4-summary.txt',
      blobType: 'BlockBlob',
      content: 'CONFIDENTIAL: Q4 Revenue Summary for Vendor Review.',
      isVirtual: false,
      accessTier: 'Hot',
    });
    state = bRes.state;
    return {
      nextState: state,
      focusAccountId: acc.id,
      message: "Lab 2 workspace ready: 'stlab2saskeyrot/vendor-reports/q4-summary.txt'. Generate a 7-day Read SAS next.",
    };
  }

  if (labId === 'lab-3') {
    const acc = ensureAccount('stlab3archivelrs');
    const cRes = createContainer(state, acc.id, 'audit-backups', 'Private');
    state = cRes.state;
    const cnt = state.accounts.find((a) => a.id === acc.id)!.containers.find((c) => c.name === 'audit-backups')!;
    const bRes = uploadBlob(state, {
      accountId: acc.id,
      containerId: cnt.id,
      name: 'fy2025-audit.json',
      blobType: 'BlockBlob',
      content: '{"auditYear": 2025, "status": "verified", "records": 14820}',
      isVirtual: false,
      accessTier: 'Hot',
    });
    state = bRes.state;
    return {
      nextState: state,
      focusAccountId: acc.id,
      message: "Lab 3 workspace ready: Move 'fy2025-audit.json' to Archive, attempt to read it, then Rehydrate to Hot.",
    };
  }

  if (labId === 'lab-4') {
    const acc = ensureAccount('stlab4lifecycle');
    const cRes = createContainer(state, acc.id, 'app-logs', 'Private');
    state = cRes.state;
    const cnt = state.accounts.find((a) => a.id === acc.id)!.containers.find((c) => c.name === 'app-logs')!;
    const bRes = uploadBlob(state, {
      accountId: acc.id,
      containerId: cnt.id,
      name: 'logs/service-2026.log',
      blobType: 'BlockBlob',
      isVirtual: true,
      virtualSizeGB: 25,
      accessTier: 'Hot',
    });
    state = bRes.state;
    return {
      nextState: state,
      focusAccountId: acc.id,
      message: "Lab 4 workspace ready: Create a Lifecycle rule for 'logs/' (30d Cool, 90d Archive, 180d Delete) and Time-Travel.",
    };
  }

  if (labId === 'lab-5') {
    const acc = ensureAccount('stlab5ransomware', { versioning: false, softDeleteDays: 7 });
    const cRes = createContainer(state, acc.id, 'critical-config', 'Private');
    state = cRes.state;
    const cnt = state.accounts.find((a) => a.id === acc.id)!.containers.find((c) => c.name === 'critical-config')!;
    const bRes = uploadBlob(state, {
      accountId: acc.id,
      containerId: cnt.id,
      name: 'production.config.json',
      blobType: 'BlockBlob',
      content: '{"dbHost": "sql-prod-01.database.windows.net", "version": "1.0-GOOD"}',
      isVirtual: false,
      accessTier: 'Hot',
    });
    state = bRes.state;
    return {
      nextState: state,
      focusAccountId: acc.id,
      message: "Lab 5 workspace ready: Enable Versioning & 14-day Soft Delete in Data Protection, then overwrite & delete 'production.config.json'.",
    };
  }

  if (labId === 'lab-6') {
    const acc = ensureAccount('stlab6wormlock');
    const cRes = createContainer(state, acc.id, 'compliance', 'Private');
    state = cRes.state;
    return {
      nextState: state,
      focusAccountId: acc.id,
      message: "Lab 6 workspace ready: Apply a 30-day Locked immutability policy to 'compliance', upload a blob, and test deletion.",
    };
  }

  if (labId === 'lab-7') {
    const acc = ensureAccount('stlab7rbacdemo');
    const cRes = createContainer(state, acc.id, 'hr-records', 'Private');
    state = cRes.state;
    const cnt = state.accounts.find((a) => a.id === acc.id)!.containers.find((c) => c.name === 'hr-records')!;
    const bRes = uploadBlob(state, {
      accountId: acc.id,
      containerId: cnt.id,
      name: 'handbook.txt',
      blobType: 'BlockBlob',
      content: 'Contoso Employee Handbook 2026 — Internal Read Only.',
      isVirtual: false,
      accessTier: 'Hot',
    });
    state = bRes.state;
    return {
      nextState: state,
      focusAccountId: acc.id,
      message: "Lab 7 workspace ready: Use the top Acting Identity Switcher to test 'Azure Contributor' vs 'Storage Blob Data Reader'.",
    };
  }

  // lab-8
  const acc = ensureAccount('stlab8staticweb');
  const swRes = toggleStaticWebsite(state, acc.id, false);
  state = swRes.state;
  return {
    nextState: state,
    focusAccountId: acc.id,
    message: "Lab 8 workspace ready on 'stlab8staticweb'. Enable Static Website Hosting, upload index.html & 404.html into $web, and open preview.",
  };
}

export function verifyLab(labId: string, state: SandboxState): LabCheckResult[] {
  const allAccounts = state.accounts;

  if (labId === 'lab-1') {
    const accWithAnon = allAccounts.find((a) => a.allowBlobPublicAccess);
    const pubCnt = allAccounts
      .flatMap((a) => a.containers)
      .find((c) => !c.isDeleted && c.name === 'public-assets' && c.publicAccess === 'Blob' && c.blobs.some((b) => !b.isDeleted));
    const privCnt = allAccounts
      .flatMap((a) => a.containers)
      .find((c) => !c.isDeleted && c.name === 'private-docs' && c.publicAccess === 'Private' && c.blobs.some((b) => !b.isDeleted));
    const verifiedAnon = Boolean(state.observedEvents.sawAnonymousPublic200);
    return [
      {
        id: 'l1-1',
        label: 'Account-level anonymous access enabled',
        passed: Boolean(accWithAnon),
        detail: accWithAnon ? `Enabled on '${accWithAnon.name}'.` : 'Enable "Allow Blob anonymous access" in Configuration.',
      },
      {
        id: 'l1-2',
        label: 'Container "public-assets" (Blob access) has uploaded blob',
        passed: Boolean(pubCnt),
        detail: pubCnt ? `Found ${pubCnt.blobs.length} blob(s) in public-assets.` : 'Create public-assets with Blob access and upload a blob.',
      },
      {
        id: 'l1-3',
        label: 'Container "private-docs" (Private access) has uploaded blob',
        passed: Boolean(privCnt),
        detail: privCnt ? `Found ${privCnt.blobs.length} blob(s) in private-docs.` : 'Create private-docs with Private access and upload a blob.',
      },
      {
        id: 'l1-4',
        label: 'Verified anonymous GET request on public blob',
        passed: verifiedAnon,
        detail: verifiedAnon ? 'Confirmed 200 OK as Anonymous User.' : 'Switch identity to Anonymous User and test GET on public-assets in URL Tester.',
      },
    ];
  }

  if (labId === 'lab-2') {
    const readSas = state.sasTokens.find((s) => s.permissions === 'r' && s.signingKey);
    const rotated = allAccounts.some((a) => a.accessKeys.key1.version > 1 || a.accessKeys.key2.version > 1);
    return [
      {
        id: 'l2-1',
        label: 'Read-only ("r") key-signed SAS token generated',
        passed: Boolean(readSas),
        detail: readSas ? `Found SAS on '${readSas.accountName}' signed with ${readSas.signingKey}.` : 'Generate a Read-only SAS signed with key1.',
      },
      {
        id: 'l2-2',
        label: 'Verified GET succeeds (200) and DELETE denied (403)',
        passed: Boolean(state.observedEvents.sawSasGet200 && state.observedEvents.sawSasDelete403),
        detail:
          state.observedEvents.sawSasGet200 && state.observedEvents.sawSasDelete403
            ? 'Observed both GET 200 OK and DELETE 403.'
            : 'Test GET and DELETE with the SAS URL inside REST / URL Tester.',
      },
      {
        id: 'l2-3',
        label: 'Signing access key rotated',
        passed: rotated,
        detail: rotated ? 'Access key rotation recorded.' : 'Rotate key1 under Security + networking -> Access keys.',
      },
      {
        id: 'l2-4',
        label: 'Confirmed SAS revoked after key rotation (403 AuthenticationFailed)',
        passed: Boolean(state.observedEvents.sawKeyRotationRevocation),
        detail: state.observedEvents.sawKeyRotationRevocation
          ? 'Confirmed rotated key revoked the SAS.'
          : 'Re-test GET with the rotated SAS URL in REST / URL Tester.',
      },
    ];
  }

  if (labId === 'lab-3') {
    const sawArchive = Boolean(state.observedEvents.sawArchive409);
    const hasRehydrateLog = state.activityLogs.some((l) => l.operation === 'RehydrateBlob' || l.operation === 'RehydrateComplete');
    const completedRehydrate = state.activityLogs.some((l) => l.operation === 'RehydrateComplete');
    return [
      {
        id: 'l3-1',
        label: 'Blob moved to Archive tier on LRS/GRS account',
        passed:
          state.activityLogs.some((l) => l.operation === 'SetBlobTier' && l.detail.includes('Archive')) ||
          allAccounts.some((a) => a.containers.some((c) => c.blobs.some((b) => b.accessTier === 'Archive'))),
        detail: 'Requires LRS, GRS, or RA-GRS redundancy.',
      },
      {
        id: 'l3-2',
        label: 'Observed 409 BlobArchived error on read/preview',
        passed: sawArchive,
        detail: sawArchive ? '409 BlobArchived confirmed.' : 'Try previewing or GET-testing an archived blob.',
      },
      {
        id: 'l3-3',
        label: 'Initiated Rehydration to Hot/Cool/Cold',
        passed: hasRehydrateLog,
        detail: hasRehydrateLog ? 'Rehydration workflow started.' : 'Click Rehydrate in the Blob Inspector.',
      },
      {
        id: 'l3-4',
        label: 'Completed Rehydration back online',
        passed: completedRehydrate,
        detail: completedRehydrate ? 'Blob returned online.' : 'Click "Complete Rehydration" or advance Time-Travel.',
      },
    ];
  }

  if (labId === 'lab-4') {
    const matchingRule = allAccounts
      .flatMap((a) => a.lifecycleRules)
      .find(
        (r) =>
          r.enabled &&
          r.prefixMatch.some((p) => p.includes('logs/')) &&
          r.baseBlob?.tierToCoolDays === 30 &&
          r.baseBlob?.tierToArchiveDays === 90 &&
          r.baseBlob?.deleteDays === 180
      );
    const ranLifecycle = state.activityLogs.some((l) => l.operation === 'LifecyclePolicyExecution');
    const timeTraveled = state.activityLogs.some((l) => l.operation.startsWith('TimeTravel'));
    return [
      {
        id: 'l4-1',
        label: 'Enabled Lifecycle rule for "logs/" (30d Cool, 90d Archive, 180d Delete)',
        passed: Boolean(matchingRule),
        detail: matchingRule ? `Rule '${matchingRule.name}' configured.` : 'Create an enabled rule with prefix "logs/" and thresholds 30 / 90 / 180 days.',
      },
      {
        id: 'l4-2',
        label: 'Advanced Simulated Time-Travel clock',
        passed: timeTraveled,
        detail: timeTraveled ? 'Time-Travel executed.' : 'Use +30d / +90d / +180d in the top command bar.',
      },
      {
        id: 'l4-3',
        label: 'Lifecycle Policy transitioned/deleted matching blobs',
        passed: ranLifecycle,
        detail: ranLifecycle ? 'Lifecycle transitions logged in Activity Log.' : 'Upload a blob under logs/ and Time-Travel or Run Lifecycle Policy.',
      },
    ];
  }

  if (labId === 'lab-5') {
    const protectedAcc = allAccounts.find((a) => a.versioningEnabled && a.blobSoftDeleteEnabled && a.blobSoftDeleteDays >= 14);
    const undeleted = state.activityLogs.some((l) => l.operation === 'UndeleteBlob');
    const restoredVersion = state.activityLogs.some((l) => l.operation === 'MakeCurrentVersion');
    return [
      {
        id: 'l5-1',
        label: 'Blob Versioning & 14+ day Soft Delete enabled',
        passed: Boolean(protectedAcc),
        detail: protectedAcc ? `Protected account '${protectedAcc.name}'.` : 'Enable Versioning and >=14d Soft Delete in Data Protection.',
      },
      {
        id: 'l5-2',
        label: 'Recovered a soft-deleted blob via Undelete',
        passed: undeleted,
        detail: undeleted ? 'Undelete recorded.' : 'Delete a blob, toggle "Show deleted blobs", and click Undelete.',
      },
      {
        id: 'l5-3',
        label: 'Restored a prior blob version ("Make Current Version")',
        passed: restoredVersion,
        detail: restoredVersion ? 'Prior version promoted to current.' : 'Overwrite a blob, open Versions tab, and click Make Current Version.',
      },
    ];
  }

  if (labId === 'lab-6') {
    const lockedCnt = allAccounts
      .flatMap((a) => a.containers)
      .find(
        (c) =>
          !c.isDeleted &&
          c.name === 'compliance' &&
          c.immutabilityPolicy?.mode === 'Locked' &&
          c.immutabilityPolicy.retentionDays >= 30
      );
    const hasBlob = Boolean(lockedCnt && lockedCnt.blobs.some((b) => !b.isDeleted));
    const saw412 = Boolean(state.observedEvents.sawImmutable412);
    return [
      {
        id: 'l6-1',
        label: 'Container "compliance" has >=30-day Locked WORM policy',
        passed: Boolean(lockedCnt),
        detail: lockedCnt
          ? `Locked ${lockedCnt.immutabilityPolicy?.retentionDays}-day policy active.`
          : 'Apply a 30-day Locked Time-Based Retention policy to container "compliance".',
      },
      {
        id: 'l6-2',
        label: 'Financial record blob uploaded to "compliance"',
        passed: hasBlob,
        detail: hasBlob ? 'Protected blob found.' : 'Upload a blob into the compliance container.',
      },
      {
        id: 'l6-3',
        label: 'Verified deletion blocked (412 BlobImmutableDueToPolicy)',
        passed: saw412,
        detail: saw412 ? '412 BlobImmutableDueToPolicy confirmed.' : 'Attempt to delete a blob inside compliance to observe 412.',
      },
    ];
  }

  if (labId === 'lab-7') {
    const sawContribDenied = Boolean(state.observedEvents.sawContributorDataDenied);
    const sawReaderDenied = Boolean(state.observedEvents.sawReaderUploadDenied);
    return [
      {
        id: 'l7-1',
        label: 'Observed Azure Contributor denied on Data Plane (403)',
        passed: sawContribDenied,
        detail: sawContribDenied
          ? 'Confirmed Azure Contributor cannot access blob data via Entra ID.'
          : 'Switch identity to Azure Contributor and attempt a blob read/upload.',
      },
      {
        id: 'l7-2',
        label: 'Observed Storage Blob Data Reader denied on Upload (403)',
        passed: sawReaderDenied,
        detail: sawReaderDenied
          ? 'Confirmed Storage Blob Data Reader is read-only.'
          : 'Switch identity to Storage Blob Data Reader and try uploading a blob.',
      },
    ];
  }

  // lab-8
  const webAcc = allAccounts.find((a) => a.staticWebsiteEnabled);
  const webCnt = webAcc?.containers.find((c) => c.name === '$web' && !c.isDeleted);
  const hasIndex = Boolean(webCnt?.blobs.some((b) => !b.isDeleted && b.name === (webAcc?.staticWebsiteIndexDoc || 'index.html')));
  const has404 = Boolean(webCnt?.blobs.some((b) => !b.isDeleted && b.name === (webAcc?.staticWebsiteErrorDoc || '404.html')));
  return [
    {
      id: 'l8-1',
      label: 'Static Website Hosting enabled ($web created)',
      passed: Boolean(webAcc && webCnt),
      detail: webAcc ? `Enabled on '${webAcc.name}'.` : 'Enable Static Website in the Static website blade.',
    },
    {
      id: 'l8-2',
      label: 'Uploaded index.html and 404.html into $web',
      passed: hasIndex && has404,
      detail: hasIndex && has404 ? 'Both documents found in $web.' : 'Upload index.html and 404.html into $web.',
    },
    {
      id: 'l8-3',
      label: 'Previewed live .web.core.windows.net endpoint',
      passed: Boolean(state.observedEvents.sawStaticSitePreview),
      detail: state.observedEvents.sawStaticSitePreview
        ? 'Static website endpoint previewed.'
        : 'Click "Open Primary Endpoint" in the Static website blade.',
    },
  ];
}
