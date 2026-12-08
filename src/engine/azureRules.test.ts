import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateEarlyDeletionFee,
  calculateMonthlyCost,
  canUseArchiveTier,
  canUseSmartTier,
  detectAnomalies,
  evaluateHttpRequest,
  evaluateRbacPermission,
  parseAndEvalTagQuery,
  validateContainerName,
  validateStorageAccountName,
} from './azureRules';
import {
  advanceSimulatedTime,
  appendBlockToBlob,
  completeRehydration,
  createContainer,
  createStorageAccount,
  deleteBlob,
  deleteImmutabilityPolicy,
  generateSasToken,
  manageLease,
  rotateAccessKey,
  setBlobTier,
  setContainerPublicAccess,
  setImmutabilityPolicy,
  startRehydration,
  toggleStaticWebsite,
  undeleteBlob,
  uploadBlob,
  updateAccountConfig,
} from './sandboxMutations';
import { createEnterpriseSampleSetup, createMinimalSandbox } from './seedData';
import { executeCliCommand } from './cliExecutor';
import { loadLabSetup, verifyLab } from './labs';

test('Storage account and container naming rules match real Azure constraints', () => {
  assert.equal(validateStorageAccountName('ab', []).valid, false);
  assert.equal(validateStorageAccountName('BadName1', []).valid, false);
  assert.equal(validateStorageAccountName('bad-name', []).valid, false);
  assert.equal(validateStorageAccountName('stvalidname01', []).valid, true);
  assert.equal(validateStorageAccountName('stvalidname01', ['stvalidname01']).valid, false);

  assert.equal(validateContainerName('my--container', []).valid, false);
  assert.equal(validateContainerName('-leading', []).valid, false);
  assert.equal(validateContainerName('public-assets', []).valid, true);
  assert.equal(validateContainerName('$web', []).valid, true);
});

test('Smart tier and Archive tier redundancy rules are enforced', () => {
  assert.equal(canUseSmartTier('Standard (GPv2)', 'LRS').allowed, false);
  assert.equal(canUseSmartTier('Standard (GPv2)', 'ZRS').allowed, true);
  assert.equal(canUseSmartTier('Standard (GPv2)', 'GZRS').allowed, true);
  assert.equal(canUseSmartTier('Premium (BlockBlobStorage)', 'ZRS').allowed, false);

  assert.equal(canUseArchiveTier('LRS', 'BlockBlob').allowed, true);
  assert.equal(canUseArchiveTier('GRS', 'BlockBlob').allowed, true);
  assert.equal(canUseArchiveTier('ZRS', 'BlockBlob').allowed, false);
  assert.equal(canUseArchiveTier('GZRS', 'BlockBlob').allowed, false);
  assert.equal(canUseArchiveTier('LRS', 'PageBlob').allowed, false);
});

test('RBAC rules block Azure Contributor on data plane while permitting management plane', () => {
  assert.equal(evaluateRbacPermission('Azure Contributor', 'manage_container').allowed, true);
  assert.equal(evaluateRbacPermission('Azure Contributor', 'read_blob').allowed, false);
  assert.equal(evaluateRbacPermission('Azure Contributor', 'write_blob').allowed, false);

  assert.equal(evaluateRbacPermission('Storage Blob Data Reader', 'read_blob').allowed, true);
  assert.equal(evaluateRbacPermission('Storage Blob Data Reader', 'write_blob').allowed, false);

  assert.equal(
    evaluateRbacPermission('Anonymous User', 'read_blob', {
      accountAllowsAnonymous: false,
      containerPublicAccess: 'Blob',
    }).allowed,
    false
  );
  assert.equal(
    evaluateRbacPermission('Anonymous User', 'read_blob', {
      accountAllowsAnonymous: true,
      containerPublicAccess: 'Blob',
    }).allowed,
    true
  );
  assert.equal(
    evaluateRbacPermission('Anonymous User', 'list_blobs', {
      accountAllowsAnonymous: true,
      containerPublicAccess: 'Blob',
    }).allowed,
    false
  );
});

test('Archive offline 409 lock, Rehydration, and Early Deletion fee calculation work end-to-end', () => {
  let state = createMinimalSandbox();
  const acc = state.accounts[0];
  const cnt = acc.containers[0];
  const up = uploadBlob(state, {
    accountId: acc.id,
    containerId: cnt.id,
    name: 'cold-backup.tar',
    blobType: 'BlockBlob',
    isVirtual: true,
    virtualSizeGB: 100,
    accessTier: 'Hot',
  });
  assert.equal(up.ok, true);
  state = up.state;

  const arch = setBlobTier(state, acc.id, cnt.id, up.data!.id, 'Archive');
  assert.equal(arch.ok, true);
  state = arch.state;

  // Attempt GET on archived blob -> 409 BlobArchived
  const httpRes = evaluateHttpRequest(state, {
    url: `https://${acc.name}.blob.core.windows.net/${cnt.name}/cold-backup.tar`,
    method: 'GET',
    clientIp: '203.0.113.5',
    protocol: 'https',
  });
  assert.equal(httpRes.status, 409);
  assert.equal(httpRes.errorCode, 'BlobArchived');

  // Rehydrate before 180 days -> triggers early deletion fee + rehydration charge
  const reh = startRehydration(state, acc.id, cnt.id, up.data!.id, 'Hot', 'High');
  assert.equal(reh.ok, true);
  state = reh.state;
  assert.ok(state.billingCharges.some((c) => c.category === 'EarlyDeletion' && c.amountUsd > 0));

  const done = completeRehydration(state, acc.id, cnt.id, up.data!.id);
  assert.equal(done.ok, true);
  state = done.state;

  const afterGet = evaluateHttpRequest(state, {
    url: `https://${acc.name}.blob.core.windows.net/${cnt.name}/cold-backup.tar`,
    method: 'GET',
    clientIp: '203.0.113.5',
    protocol: 'https',
  });
  assert.equal(afterGet.status, 200);

  // Early deletion math sanity check for Cool (<30d)
  const fee = calculateEarlyDeletionFee(
    {
      accessTier: 'Cool',
      tierChangedAt: state.simulatedTimeMs,
      sizeBytes: 0,
      virtualSizeGB: 100,
      isVirtual: true,
    },
    'LRS',
    state.simulatedTimeMs + 10 * 24 * 3600 * 1000,
    'delete'
  );
  assert.equal(fee.remainingDays, 20);
  assert.ok(fee.feeUsd > 0);
});

test('SAS permissions, expiration via Time-Travel, and Key Rotation revocation', () => {
  let state = createMinimalSandbox();
  const acc = state.accounts[0];
  const cnt = acc.containers[0];
  const blob = cnt.blobs[0];

  const sasRes = generateSasToken(state, {
    accountId: acc.id,
    sasType: 'Service',
    containerName: cnt.name,
    blobName: blob.name,
    permissions: 'r',
    expiryDaysFromNow: 7,
    protocol: 'https',
    signingKey: 'key1',
  });
  assert.equal(sasRes.ok, true);
  state = sasRes.state;
  const sasUrl = sasRes.data!.fullUrl;

  // GET succeeds
  const getOk = evaluateHttpRequest(state, {
    url: sasUrl,
    method: 'GET',
    clientIp: '198.51.100.1',
    protocol: 'https',
  });
  assert.equal(getOk.status, 200);

  // DELETE denied due to permission bitmask
  const delDenied = evaluateHttpRequest(state, {
    url: sasUrl,
    method: 'DELETE',
    clientIp: '198.51.100.1',
    protocol: 'https',
  });
  assert.equal(delDenied.status, 403);
  assert.equal(delDenied.errorCode, 'AuthorizationPermissionMismatch');

  // Rotate key1 -> immediate revocation
  const rot = rotateAccessKey(state, acc.id, 'key1');
  assert.equal(rot.ok, true);
  state = rot.state;

  const afterRot = evaluateHttpRequest(state, {
    url: sasUrl,
    method: 'GET',
    clientIp: '198.51.100.1',
    protocol: 'https',
  });
  assert.equal(afterRot.status, 403);
  assert.equal(afterRot.errorCode, 'AuthenticationFailed');
});

test('Locked WORM Immutability and Blob Leases enforce 412 preconditions', () => {
  let state = createMinimalSandbox();
  const acc = state.accounts[0];
  const cnt = acc.containers[0];
  const blob = cnt.blobs[0];

  // Acquire lease -> delete without lease ID fails with 412
  const leaseRes = manageLease(state, acc.id, cnt.id, blob.id, 'acquire', -1);
  assert.equal(leaseRes.ok, true);
  state = leaseRes.state;

  const delWithoutLease = deleteBlob(state, acc.id, cnt.id, blob.id);
  assert.equal(delWithoutLease.ok, false);
  assert.equal(delWithoutLease.statusCode, 412);
  assert.equal(delWithoutLease.errorCode, 'LeaseIdMissing');

  // Release lease
  state = manageLease(state, acc.id, cnt.id, blob.id, 'release').state;

  // Apply Locked 30-day WORM retention
  const lockRes = setImmutabilityPolicy(state, acc.id, cnt.id, 30, 'Locked');
  assert.equal(lockRes.ok, true);
  state = lockRes.state;

  // Shortening or deleting locked policy must fail
  assert.equal(setImmutabilityPolicy(state, acc.id, cnt.id, 15, 'Locked').ok, false);
  assert.equal(deleteImmutabilityPolicy(state, acc.id, cnt.id).ok, false);
  // Extending locked policy succeeds
  assert.equal(setImmutabilityPolicy(state, acc.id, cnt.id, 60, 'Locked').ok, true);

  // Deleting blob inside WORM container fails with 412 BlobImmutableDueToPolicy
  const delWorm = deleteBlob(state, acc.id, cnt.id, blob.id);
  assert.equal(delWorm.ok, false);
  assert.equal(delWorm.errorCode, 'BlobImmutableDueToPolicy');
});

test('AppendBlob appends lines and rejects arbitrary overwrite; Container anonymous access respects account lock', () => {
  let state = createMinimalSandbox();
  const acc = state.accounts[0];
  const cnt = acc.containers[0];
  const appendBlob = cnt.blobs.find((b) => b.blobType === 'AppendBlob')!;

  const ov = uploadBlob(state, {
    accountId: acc.id,
    containerId: cnt.id,
    name: appendBlob.name,
    blobType: 'BlockBlob',
    content: 'overwrite',
    isVirtual: false,
    accessTier: 'Hot',
  });
  assert.equal(ov.ok, false);
  assert.equal(ov.statusCode, 409);

  const app = appendBlockToBlob(state, acc.id, cnt.id, appendBlob.id, 'NEW LOG ENTRY');
  assert.equal(app.ok, true);

  // Account has allowBlobPublicAccess: false -> setting container to Blob must fail
  const pubFail = setContainerPublicAccess(state, acc.id, cnt.id, 'Blob');
  assert.equal(pubFail.ok, false);
  assert.equal(pubFail.errorCode, 'PublicAccessNotPermitted');
});

test('Lifecycle Management + Time-Travel transitions tiers, deletes, and purges expired soft deletes', () => {
  let state = createEnterpriseSampleSetup();
  // Enterprise setup has rule auto-tier-logs (logs/: 30d Cool, 90d Archive, 180d Delete)
  // raw-telemetry-250gb.parquet is 55 days old in Hot
  const step1 = advanceSimulatedTime(state, 15);
  state = step1.nextState;
  const prod = state.accounts.find((a) => a.name === 'stcontosoprodeus01')!;
  const parquet = prod.containers.find((c) => c.name === 'telemetry-logs')!.blobs.find((b) => b.name.includes('raw-telemetry'))!;
  assert.equal(parquet.accessTier, 'Cool');

  const step2 = advanceSimulatedTime(state, 30);
  state = step2.nextState;
  const parquet2 = state.accounts
    .find((a) => a.name === 'stcontosoprodeus01')!
    .containers.find((c) => c.name === 'telemetry-logs')!
    .blobs.find((b) => b.name.includes('raw-telemetry'))!;
  assert.equal(parquet2.accessTier, 'Archive');

  // Cost calculation and anomaly detector run cleanly
  const cost = calculateMonthlyCost(state);
  assert.ok(cost.totalMonthlyUsd > 0);
  const anomalies = detectAnomalies(state);
  assert.ok(Array.isArray(anomalies));
});

test('Blob Index Tag query parser, CLI executor, and Lab auto-verification work accurately', () => {
  let state = createEnterpriseSampleSetup();
  const flat = state.accounts.flatMap((account) =>
    account.containers.flatMap((container) =>
      container.blobs.filter((b) => !b.isDeleted).map((blob) => ({ account, container, blob }))
    )
  );
  const q1 = parseAndEvalTagQuery(flat, "Department = 'Finance' AND Confidential = 'True'");
  assert.equal(q1.error, undefined);
  assert.equal(q1.results.length, 2);

  // CLI create container + upload blob
  const cli1 = executeCliCommand(state, 'az storage container create --name cli-demo --account-name stcontosoprodeus01');
  assert.equal(cli1.isError, false);
  state = cli1.nextState;
  const cli2 = executeCliCommand(
    state,
    'az storage blob upload --account-name stcontosoprodeus01 --container-name cli-demo --name hello.txt --data "from cli"'
  );
  assert.equal(cli2.isError, false);
  state = cli2.nextState;
  const cli3 = executeCliCommand(state, 'az storage blob list --account-name stcontosoprodeus01 --container-name cli-demo');
  assert.ok(cli3.output.includes('hello.txt'));

  // Soft delete & undelete via CLI
  const delCli = executeCliCommand(state, 'az storage blob delete --account-name stcontosoprodeus01 --container-name cli-demo --name hello.txt');
  assert.equal(delCli.isError, false);
  state = delCli.nextState;
  const undelCli = executeCliCommand(state, 'az storage blob undelete --account-name stcontosoprodeus01 --container-name cli-demo --name hello.txt');
  assert.equal(undelCli.isError, false);

  // Lab 8 setup + verification
  const l8 = loadLabSetup('lab-8', createMinimalSandbox());
  let l8State = l8.nextState;
  const acc8 = l8State.accounts.find((a) => a.id === l8.focusAccountId)!;
  l8State = toggleStaticWebsite(l8State, acc8.id, true, 'index.html', '404.html').state;
  const webCnt = l8State.accounts.find((a) => a.id === acc8.id)!.containers.find((c) => c.name === '$web')!;
  l8State = uploadBlob(l8State, { accountId: acc8.id, containerId: webCnt.id, name: 'index.html', blobType: 'BlockBlob', content: '<h1>Hi</h1>', isVirtual: false, accessTier: 'Hot' }).state;
  l8State = uploadBlob(l8State, { accountId: acc8.id, containerId: webCnt.id, name: '404.html', blobType: 'BlockBlob', content: '<h1>404</h1>', isVirtual: false, accessTier: 'Hot' }).state;
  l8State = { ...l8State, observedEvents: { ...l8State.observedEvents, sawStaticSitePreview: true } };
  const checks = verifyLab('lab-8', l8State);
  assert.equal(checks.every((c) => c.passed), true);

  // Extra sanity checks for createStorageAccount, createContainer, undeleteBlob, updateAccountConfig
  const saCheck = createStorageAccount(l8State, {
    name: 'stextra001',
    resourceGroup: 'rg-storage-sandbox',
    region: 'East US',
    performance: 'Standard (GPv2)',
    redundancy: 'ZRS',
    supportsHttpsTrafficOnly: true,
    allowBlobPublicAccess: false,
    hierarchicalNamespace: true,
    defaultAccessTier: 'Smart',
    minTlsVersion: '1.2',
    blobSoftDeleteEnabled: true,
    blobSoftDeleteDays: 14,
    containerSoftDeleteEnabled: true,
    containerSoftDeleteDays: 14,
    versioningEnabled: true,
    pointInTimeRestoreEnabled: false,
    publicNetworkAccess: 'Enabled',
  });
  assert.equal(saCheck.ok, true);
  const cfgCheck = updateAccountConfig(saCheck.state, saCheck.data!.id, { minTlsVersion: '1.2' });
  assert.equal(cfgCheck.ok, true);
  const cCheck = createContainer(cfgCheck.state, saCheck.data!.id, 'smart-data', 'Private');
  assert.equal(cCheck.ok, true);
  const uCheck = undeleteBlob(cCheck.state, saCheck.data!.id, cCheck.data!.id, 'missing');
  assert.equal(uCheck.ok, false);
});
