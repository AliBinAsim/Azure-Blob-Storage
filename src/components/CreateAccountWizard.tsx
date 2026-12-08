import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { useSandbox } from '../context/SandboxContext';
import {
  AccessTier,
  AzureRegion,
  MinTlsVersion,
  PerformanceTier,
  PublicNetworkAccess,
  RedundancyType,
} from '../types/azure';
import { canUseSmartTier, validateStorageAccountName } from '../engine/azureRules';
import { createStorageAccount } from '../engine/sandboxMutations';

const REGIONS: AzureRegion[] = ['East US', 'East US 2', 'West Europe', 'Southeast Asia', 'Central India'];
const REDUNDANCIES: RedundancyType[] = ['LRS', 'ZRS', 'GRS', 'GZRS', 'RA-GRS', 'RA-GZRS'];

type WizardTab = 'basics' | 'advanced' | 'protection' | 'networking';

export function CreateAccountWizard() {
  const { state, setState, showCreateWizard, setShowCreateWizard, setSelectedAccountId, setActiveBlade, notify } =
    useSandbox();

  const [tab, setTab] = useState<WizardTab>('basics');
  const [name, setName] = useState('');
  const [resourceGroup, setResourceGroup] = useState(state.resourceGroups[0] || 'rg-storage-sandbox');
  const [newRg, setNewRg] = useState('');
  const [region, setRegion] = useState<AzureRegion>('East US');
  const [performance, setPerformance] = useState<PerformanceTier>('Standard (GPv2)');
  const [redundancy, setRedundancy] = useState<RedundancyType>('LRS');

  // Advanced
  const [supportsHttpsTrafficOnly, setSupportsHttpsTrafficOnly] = useState(true);
  const [allowBlobPublicAccess, setAllowBlobPublicAccess] = useState(false);
  const [hierarchicalNamespace, setHierarchicalNamespace] = useState(false);
  const [defaultAccessTier, setDefaultAccessTier] = useState<AccessTier>('Hot');
  const [minTlsVersion, setMinTlsVersion] = useState<MinTlsVersion>('1.2');

  // Data Protection
  const [blobSoftDeleteEnabled, setBlobSoftDeleteEnabled] = useState(true);
  const [blobSoftDeleteDays, setBlobSoftDeleteDays] = useState(7);
  const [containerSoftDeleteEnabled, setContainerSoftDeleteEnabled] = useState(true);
  const [containerSoftDeleteDays, setContainerSoftDeleteDays] = useState(7);
  const [versioningEnabled, setVersioningEnabled] = useState(true);
  const [pointInTimeRestoreEnabled, setPointInTimeRestoreEnabled] = useState(false);

  // Networking
  const [publicNetworkAccess, setPublicNetworkAccess] = useState<PublicNetworkAccess>('Enabled');
  const [ipRangesText, setIpRangesText] = useState('203.0.113.0/24');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!showCreateWizard) return null;

  const nameValidation = validateStorageAccountName(
    name,
    state.accounts.map((a) => a.name)
  );
  const smartCheck = canUseSmartTier(performance, redundancy);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const chosenRg = newRg.trim() || resourceGroup;
    const res = createStorageAccount(state, {
      name: name.trim(),
      resourceGroup: chosenRg,
      region,
      performance,
      redundancy,
      supportsHttpsTrafficOnly,
      allowBlobPublicAccess,
      hierarchicalNamespace,
      defaultAccessTier,
      minTlsVersion,
      blobSoftDeleteEnabled,
      blobSoftDeleteDays,
      containerSoftDeleteEnabled,
      containerSoftDeleteDays,
      versioningEnabled,
      pointInTimeRestoreEnabled,
      publicNetworkAccess,
      allowedIpRanges: ipRangesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });

    if (!res.ok) {
      setErrorMsg(res.message);
      setState(res.state);
      return;
    }

    setState(res.state);
    setSelectedAccountId(res.data!.id);
    setActiveBlade('overview');
    setShowCreateWizard(false);
    setName('');
    setNewRg('');
    setTab('basics');
    notify('success', `Storage account '${res.data!.name}' created`, `${res.data!.performance} · ${res.data!.redundancy}`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create a storage account"
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded shadow-xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#E1DFDD] dark:border-[#2D323E] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#201F1E] dark:text-white">
              Create a storage account
            </h2>
            <p className="text-xs text-[#605E5C] dark:text-slate-400">
              Enforces real Azure naming, Smart tier redundancy, HNS, and data protection rules
            </p>
          </div>
          <button
            type="button"
            aria-label="Close wizard"
            onClick={() => setShowCreateWizard(false)}
            className="h-7 w-7 rounded hover:bg-[#F3F2F1] dark:hover:bg-[#252A36] flex items-center justify-center text-[#605E5C] dark:text-slate-400 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Wizard Tabs */}
        <div className="px-5 border-b border-[#E1DFDD] dark:border-[#2D323E] flex items-center gap-5 text-xs font-medium">
          {(
            [
              ['basics', '1. Basics'],
              ['advanced', '2. Advanced'],
              ['protection', '3. Data protection'],
              ['networking', '4. Networking'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`py-2.5 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                tab === id
                  ? 'border-[#0078D4] text-[#0078D4] dark:text-[#58A6FF] font-semibold'
                  : 'border-transparent text-[#605E5C] dark:text-slate-400 hover:text-[#201F1E] dark:hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 rounded border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {tab === 'basics' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="wizard-rg" className="block font-medium text-[#323130] dark:text-slate-200 mb-1">
                    Resource group
                  </label>
                  <select
                    id="wizard-rg"
                    value={resourceGroup}
                    onChange={(e) => setResourceGroup(e.target.value)}
                    className="w-full h-8 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938] text-[#201F1E] dark:text-slate-100"
                  >
                    {state.resourceGroups.map((rg) => (
                      <option key={rg} value={rg}>
                        {rg}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="wizard-new-rg" className="block font-medium text-[#323130] dark:text-slate-200 mb-1">
                    Or create new resource group
                  </label>
                  <input
                    id="wizard-new-rg"
                    type="text"
                    value={newRg}
                    onChange={(e) => setNewRg(e.target.value)}
                    placeholder="e.g. rg-lab-01"
                    className="w-full h-8 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938] text-[#201F1E] dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="wizard-sa-name" className="block font-medium text-[#323130] dark:text-slate-200 mb-1">
                  Storage account name <span className="text-red-600">*</span>
                </label>
                <input
                  id="wizard-sa-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="3-24 lowercase letters and numbers only (e.g. stproddata01)"
                  className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938] text-[#201F1E] dark:text-slate-100 focus:outline-none focus:border-[#0078D4]"
                />
                {name.length > 0 && (
                  <div
                    className={`mt-1 flex items-center gap-1.5 text-[11px] ${
                      nameValidation.valid ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {nameValidation.valid ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Available: https://{name}.blob.core.windows.net</span>
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>{nameValidation.error}</span>
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="wizard-region" className="block font-medium text-[#323130] dark:text-slate-200 mb-1">
                    Region
                  </label>
                  <select
                    id="wizard-region"
                    value={region}
                    onChange={(e) => setRegion(e.target.value as AzureRegion)}
                    className="w-full h-8 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938] text-[#201F1E] dark:text-slate-100"
                  >
                    {REGIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="wizard-perf" className="block font-medium text-[#323130] dark:text-slate-200 mb-1">
                    Performance
                  </label>
                  <select
                    id="wizard-perf"
                    value={performance}
                    onChange={(e) => setPerformance(e.target.value as PerformanceTier)}
                    className="w-full h-8 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938] text-[#201F1E] dark:text-slate-100"
                  >
                    <option value="Standard (GPv2)">Standard (GPv2) — General-purpose v2</option>
                    <option value="Premium (BlockBlobStorage)">Premium (BlockBlobStorage) — Low latency SSD</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="wizard-redundancy" className="block font-medium text-[#323130] dark:text-slate-200 mb-1">
                  Redundancy
                </label>
                <select
                  id="wizard-redundancy"
                  value={redundancy}
                  onChange={(e) => setRedundancy(e.target.value as RedundancyType)}
                  className="w-full h-8 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938] text-[#201F1E] dark:text-slate-100"
                >
                  {REDUNDANCIES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-[#605E5C] dark:text-slate-400">
                  Archive tier requires LRS, GRS, or RA-GRS. Smart tier requires ZRS, GZRS, or RA-GZRS (Standard GPv2).
                </p>
              </div>
            </div>
          )}

          {tab === 'advanced' && (
            <div className="space-y-4">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={supportsHttpsTrafficOnly}
                  onChange={(e) => setSupportsHttpsTrafficOnly(e.target.checked)}
                  className="mt-0.5 accent-[#0078D4]"
                />
                <div>
                  <div className="font-medium text-[#201F1E] dark:text-slate-100">
                    Require secure transfer for REST API operations (HTTPS only)
                  </div>
                  <div className="text-[11px] text-[#605E5C] dark:text-slate-400">
                    Rejects plain HTTP calls with 400 AccountRequiresHttps.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowBlobPublicAccess}
                  onChange={(e) => setAllowBlobPublicAccess(e.target.checked)}
                  className="mt-0.5 accent-[#0078D4]"
                />
                <div>
                  <div className="font-medium text-[#201F1E] dark:text-slate-100">
                    Allow enabling anonymous access on individual containers
                  </div>
                  <div className="text-[11px] text-[#605E5C] dark:text-slate-400">
                    Default Disabled in Azure. Required before any container can be set to Blob or Container anonymous access.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hierarchicalNamespace}
                  onChange={(e) => setHierarchicalNamespace(e.target.checked)}
                  className="mt-0.5 accent-[#0078D4]"
                />
                <div>
                  <div className="font-medium text-[#201F1E] dark:text-slate-100">
                    Enable Hierarchical Namespace (Azure Data Lake Storage Gen2)
                  </div>
                  <div className="text-[11px] text-[#605E5C] dark:text-slate-400">
                    Enables true atomic directory semantics and POSIX ACL path hierarchy inside containers.
                  </div>
                </div>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div>
                  <label htmlFor="wizard-tier" className="block font-medium text-[#323130] dark:text-slate-200 mb-1">
                    Default Access Tier
                  </label>
                  <select
                    id="wizard-tier"
                    value={defaultAccessTier}
                    onChange={(e) => setDefaultAccessTier(e.target.value as AccessTier)}
                    className="w-full h-8 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938] text-[#201F1E] dark:text-slate-100"
                  >
                    <option value="Hot">Hot ($0.0184/GB)</option>
                    <option value="Cool">Cool ($0.010/GB, 30d min)</option>
                    <option value="Cold">Cold ($0.0036/GB, 90d min)</option>
                    <option value="Smart">Smart (Auto Hot→Cool→Cold, zero retrieval fees)</option>
                  </select>
                  {defaultAccessTier === 'Smart' && !smartCheck.allowed && (
                    <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">{smartCheck.reason}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="wizard-tls" className="block font-medium text-[#323130] dark:text-slate-200 mb-1">
                    Minimum TLS Version
                  </label>
                  <select
                    id="wizard-tls"
                    value={minTlsVersion}
                    onChange={(e) => setMinTlsVersion(e.target.value as MinTlsVersion)}
                    className="w-full h-8 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938] text-[#201F1E] dark:text-slate-100"
                  >
                    <option value="1.2">Version 1.2 (Recommended)</option>
                    <option value="1.1">Version 1.1</option>
                    <option value="1.0">Version 1.0</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {tab === 'protection' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={blobSoftDeleteEnabled}
                    onChange={(e) => setBlobSoftDeleteEnabled(e.target.checked)}
                    className="accent-[#0078D4]"
                  />
                  <span className="font-medium text-[#201F1E] dark:text-slate-100">
                    Enable soft delete for blobs
                  </span>
                </label>
                <div className="flex items-center gap-2">
                  <label htmlFor="wiz-blob-sd" className="text-[#605E5C] dark:text-slate-400">
                    Days (1–365):
                  </label>
                  <input
                    id="wiz-blob-sd"
                    type="number"
                    min={1}
                    max={365}
                    disabled={!blobSoftDeleteEnabled}
                    value={blobSoftDeleteDays}
                    onChange={(e) => setBlobSoftDeleteDays(Number(e.target.value))}
                    className="w-20 h-7 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-4">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={containerSoftDeleteEnabled}
                    onChange={(e) => setContainerSoftDeleteEnabled(e.target.checked)}
                    className="accent-[#0078D4]"
                  />
                  <span className="font-medium text-[#201F1E] dark:text-slate-100">
                    Enable soft delete for containers
                  </span>
                </label>
                <div className="flex items-center gap-2">
                  <label htmlFor="wiz-cnt-sd" className="text-[#605E5C] dark:text-slate-400">
                    Days (1–365):
                  </label>
                  <input
                    id="wiz-cnt-sd"
                    type="number"
                    min={1}
                    max={365}
                    disabled={!containerSoftDeleteEnabled}
                    value={containerSoftDeleteDays}
                    onChange={(e) => setContainerSoftDeleteDays(Number(e.target.value))}
                    className="w-20 h-7 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={versioningEnabled}
                  onChange={(e) => setVersioningEnabled(e.target.checked)}
                  className="mt-0.5 accent-[#0078D4]"
                />
                <div>
                  <div className="font-medium text-[#201F1E] dark:text-slate-100">
                    Enable versioning for blobs
                  </div>
                  <div className="text-[11px] text-[#605E5C] dark:text-slate-400">
                    Automatically preserves previous versions on every overwrite or delete.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pointInTimeRestoreEnabled}
                  onChange={(e) => setPointInTimeRestoreEnabled(e.target.checked)}
                  className="mt-0.5 accent-[#0078D4]"
                />
                <div>
                  <div className="font-medium text-[#201F1E] dark:text-slate-100">
                    Enable point-in-time restore for containers
                  </div>
                  <div className="text-[11px] text-[#605E5C] dark:text-slate-400">
                    Requires blob versioning, soft delete, and change feed.
                  </div>
                </div>
              </label>
            </div>
          )}

          {tab === 'networking' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="font-medium text-[#201F1E] dark:text-slate-100">Network access</div>
                {(
                  [
                    ['Enabled', 'Enable public access from all networks'],
                    ['SelectedNetworks', 'Enable public access from selected virtual networks and IP addresses'],
                    ['Disabled', 'Disable public access and use private access (Private Endpoint only)'],
                  ] as const
                ).map(([val, label]) => (
                  <label key={val} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="pubNet"
                      checked={publicNetworkAccess === val}
                      onChange={() => setPublicNetworkAccess(val)}
                      className="accent-[#0078D4]"
                    />
                    <span className="text-[#323130] dark:text-slate-200">{label}</span>
                  </label>
                ))}
              </div>

              {publicNetworkAccess === 'SelectedNetworks' && (
                <div>
                  <label htmlFor="wizard-ip-ranges" className="block font-medium text-[#323130] dark:text-slate-200 mb-1">
                    Allowed IPv4 addresses / CIDR ranges (comma separated)
                  </label>
                  <input
                    id="wizard-ip-ranges"
                    type="text"
                    value={ipRangesText}
                    onChange={(e) => setIpRangesText(e.target.value)}
                    placeholder="203.0.113.0/24, 198.51.100.10"
                    className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                  />
                </div>
              )}
            </div>
          )}

          {/* Footer Buttons */}
          <div className="pt-4 mt-4 border-t border-[#E1DFDD] dark:border-[#2D323E] flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowCreateWizard(false)}
              className="h-8 px-3.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] text-[#323130] dark:text-slate-200 hover:bg-[#F3F2F1] dark:hover:bg-[#252A36] cursor-pointer"
            >
              Cancel
            </button>
            <div className="flex items-center gap-2">
              {tab !== 'networking' && (
                <button
                  type="button"
                  onClick={() => {
                    const order: WizardTab[] = ['basics', 'advanced', 'protection', 'networking'];
                    setTab(order[order.indexOf(tab) + 1]);
                  }}
                  className="h-8 px-3.5 rounded border border-[#0078D4] text-[#0078D4] dark:text-[#58A6FF] hover:bg-[#EFF6FC] dark:hover:bg-[#0078D4]/15 font-medium cursor-pointer"
                >
                  Next
                </button>
              )}
              <button
                type="submit"
                className="h-8 px-4 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold cursor-pointer"
              >
                Review + create
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
