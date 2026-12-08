import React from 'react';
import { Copy, ExternalLink, FolderKanban, Globe, KeyRound, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useSandbox } from '../../context/SandboxContext';
import { getBlobEffectiveGB, REDUNDANCY_MULTIPLIER } from '../../engine/azureRules';

export function OverviewBlade() {
  const { selectedAccount, state, setActiveBlade, openUrlTester, openStaticSitePreview, notify, anomalies } =
    useSandbox();

  if (!selectedAccount) return null;

  const activeContainers = selectedAccount.containers.filter((c) => !c.isDeleted);
  const allActiveBlobs = activeContainers.flatMap((c) => c.blobs.filter((b) => !b.isDeleted));
  const softDeletedBlobs = activeContainers.flatMap((c) => c.blobs.filter((b) => b.isDeleted));
  const totalGB = allActiveBlobs.reduce((s, b) => s + getBlobEffectiveGB(b), 0);

  const tierCounts = {
    Hot: allActiveBlobs.filter((b) => b.accessTier === 'Hot').length,
    Cool: allActiveBlobs.filter((b) => b.accessTier === 'Cool').length,
    Cold: allActiveBlobs.filter((b) => b.accessTier === 'Cold').length,
    Archive: allActiveBlobs.filter((b) => b.accessTier === 'Archive').length,
    Smart: allActiveBlobs.filter((b) => b.accessTier === 'Smart').length,
  };

  const primaryEndpoint = `https://${selectedAccount.name}.blob.core.windows.net/`;
  const webEndpoint = `https://${selectedAccount.name}.z13.web.core.windows.net/`;
  const accountLogs = state.activityLogs.filter((l) => l.accountName === selectedAccount.name).slice(0, 6);
  const accountAnomalies = anomalies.filter((a) => a.resource.startsWith(selectedAccount.name));

  const copyText = (txt: string, label: string) => {
    navigator.clipboard?.writeText(txt).catch(() => {});
    notify('info', `Copied ${label}`);
  };

  return (
    <div className="p-6 max-w-6xl space-y-5">
      {/* Header & Quick Commands */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#E1DFDD] dark:border-[#2D323E]">
        <div>
          <div className="text-xs text-[#605E5C] dark:text-slate-400">
            Storage account · {selectedAccount.resourceGroup}
          </div>
          <h1 className="text-xl font-semibold text-[#201F1E] dark:text-white font-mono mt-0.5">
            {selectedAccount.name}
          </h1>
          <div className="text-xs text-[#605E5C] dark:text-slate-400 mt-1 flex flex-wrap items-center gap-2">
            <span>{selectedAccount.region}</span>
            <span aria-hidden="true">·</span>
            <span>{selectedAccount.performance}</span>
            <span aria-hidden="true">·</span>
            <span>
              {selectedAccount.redundancy} ({REDUNDANCY_MULTIPLIER[selectedAccount.redundancy]}x)
            </span>
            {selectedAccount.hierarchicalNamespace && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#0078D4] dark:text-[#58A6FF] font-medium">ADLS Gen2 (HNS)</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setActiveBlade('containers')}
            className="h-8 px-3 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FolderKanban className="w-3.5 h-3.5" />
            <span>Open Containers</span>
          </button>
          <button
            type="button"
            onClick={() => openUrlTester(primaryEndpoint)}
            className="h-8 px-3 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white hover:bg-[#F3F2F1] dark:bg-[#1B1E26] dark:hover:bg-[#252A36] text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5 text-[#0078D4] dark:text-[#58A6FF]" />
            <span>Test Endpoint</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveBlade('access-keys')}
            className="h-8 px-3 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white hover:bg-[#F3F2F1] dark:bg-[#1B1E26] dark:hover:bg-[#252A36] text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <KeyRound className="w-3.5 h-3.5 text-[#605E5C] dark:text-slate-400" />
            <span>Access Keys</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-3.5">
          <div className="text-[11px] text-[#605E5C] dark:text-slate-400">Active Containers</div>
          <div className="text-xl font-semibold tabular-nums font-mono mt-1 text-[#201F1E] dark:text-white">
            {activeContainers.length}
          </div>
          <div className="text-[11px] text-[#605E5C] dark:text-slate-400 mt-1">
            {allActiveBlobs.length} active · {softDeletedBlobs.length} soft-deleted
          </div>
        </div>
        <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-3.5">
          <div className="text-[11px] text-[#605E5C] dark:text-slate-400">Stored Capacity</div>
          <div className="text-xl font-semibold tabular-nums font-mono mt-1 text-[#201F1E] dark:text-white">
            {totalGB < 1 ? `${(totalGB * 1024).toFixed(1)} MB` : `${totalGB.toFixed(1)} GB`}
          </div>
          <div className="text-[11px] text-[#605E5C] dark:text-slate-400 mt-1 tabular-nums">
            Hot {tierCounts.Hot} · Cool {tierCounts.Cool} · Cold {tierCounts.Cold} · Arch {tierCounts.Archive}
            {tierCounts.Smart > 0 ? ` · Smart ${tierCounts.Smart}` : ''}
          </div>
        </div>
        <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-3.5">
          <div className="text-[11px] text-[#605E5C] dark:text-slate-400">Security Posture</div>
          <div className="text-sm font-semibold mt-1.5 flex items-center gap-1.5 text-[#201F1E] dark:text-white">
            {selectedAccount.supportsHttpsTrafficOnly && selectedAccount.minTlsVersion === '1.2' ? (
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            )}
            <span>
              TLS {selectedAccount.minTlsVersion} · {selectedAccount.supportsHttpsTrafficOnly ? 'HTTPS Only' : 'HTTP Allowed'}
            </span>
          </div>
          <div className="text-[11px] text-[#605E5C] dark:text-slate-400 mt-1">
            Anon: {selectedAccount.allowBlobPublicAccess ? 'Allowed' : 'Disabled'} · Net: {selectedAccount.publicNetworkAccess}
          </div>
        </div>
        <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-3.5">
          <div className="text-[11px] text-[#605E5C] dark:text-slate-400">Data Protection</div>
          <div className="text-sm font-semibold mt-1.5 text-[#201F1E] dark:text-white">
            {selectedAccount.versioningEnabled ? 'Versioning On' : 'Versioning Off'}
          </div>
          <div className="text-[11px] text-[#605E5C] dark:text-slate-400 mt-1">
            Soft delete: {selectedAccount.blobSoftDeleteEnabled ? `${selectedAccount.blobSoftDeleteDays}d` : 'Off'} ·{' '}
            {selectedAccount.lifecycleRules.filter((r) => r.enabled).length} lifecycle rule(s)
          </div>
        </div>
      </div>

      {/* Essentials Grid */}
      <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-4">
        <h2 className="text-xs font-semibold text-[#201F1E] dark:text-white pb-2.5 border-b border-[#EDEBE9] dark:border-[#2A303E]">
          Essentials & Primary Endpoints
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2.5 pt-3 text-xs">
          <div className="flex justify-between items-center gap-3 py-1 border-b border-[#F3F2F1] dark:border-[#252A36]">
            <span className="text-[#605E5C] dark:text-slate-400 shrink-0">Primary Blob Endpoint</span>
            <span className="font-mono text-[11px] text-[#201F1E] dark:text-slate-100 flex items-center gap-1.5 min-w-0">
              <span className="truncate" title={primaryEndpoint}>{primaryEndpoint}</span>
              <button
                type="button"
                aria-label="Copy primary blob endpoint"
                onClick={() => copyText(primaryEndpoint, 'Blob endpoint')}
                className="text-[#0078D4] dark:text-[#58A6FF] hover:opacity-80 cursor-pointer shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </span>
          </div>

          <div className="flex justify-between items-center gap-3 py-1 border-b border-[#F3F2F1] dark:border-[#252A36]">
            <span className="text-[#605E5C] dark:text-slate-400 shrink-0">Default Access Tier</span>
            <span className="font-medium text-[#201F1E] dark:text-slate-100">{selectedAccount.defaultAccessTier}</span>
          </div>

          <div className="flex justify-between items-center gap-3 py-1 border-b border-[#F3F2F1] dark:border-[#252A36]">
            <span className="text-[#605E5C] dark:text-slate-400 shrink-0">Static Website Endpoint</span>
            <span className="font-mono text-[11px] text-[#201F1E] dark:text-slate-100 flex items-center gap-1.5 min-w-0">
              {selectedAccount.staticWebsiteEnabled ? (
                <>
                  <span className="truncate" title={webEndpoint}>{webEndpoint}</span>
                  <button
                    type="button"
                    onClick={() => openStaticSitePreview(selectedAccount.id)}
                    className="text-[#0078D4] dark:text-[#58A6FF] hover:underline flex items-center gap-0.5 shrink-0 cursor-pointer font-sans text-xs"
                  >
                    <span>Open</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveBlade('static-website')}
                  className="text-[#0078D4] dark:text-[#58A6FF] hover:underline font-sans text-xs cursor-pointer"
                >
                  Disabled (Configure)
                </button>
              )}
            </span>
          </div>

          <div className="flex justify-between gap-4 py-1 border-b border-[#F3F2F1] dark:border-[#252A36]">
            <span className="text-[#605E5C] dark:text-slate-400">Encryption</span>
            <span className="text-[#201F1E] dark:text-slate-100">
              {selectedAccount.encryptionKeySource === 'Microsoft.Keyvault'
                ? 'Customer-Managed Key (Key Vault)'
                : 'Microsoft-Managed Keys (MMK)'}
              {selectedAccount.infrastructureEncryption ? ' · Double Encryption' : ''}
            </span>
          </div>

          <div className="flex justify-between gap-4 py-1">
            <span className="text-[#605E5C] dark:text-slate-400">Hierarchical Namespace</span>
            <span className="text-[#201F1E] dark:text-slate-100">
              {selectedAccount.hierarchicalNamespace ? 'Enabled (ADLS Gen2 Atomic Directories)' : 'Disabled (Flat / Virtual Folders)'}
            </span>
          </div>

          <div className="flex justify-between gap-4 py-1">
            <span className="text-[#605E5C] dark:text-slate-400">Archive Tier Support</span>
            <span className="text-[#201F1E] dark:text-slate-100">
              {['LRS', 'GRS', 'RA-GRS'].includes(selectedAccount.redundancy)
                ? `Supported (${selectedAccount.redundancy})`
                : `Not supported on ${selectedAccount.redundancy}`}
            </span>
          </div>
        </div>
      </div>

      {/* Active Alerts & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-4">
          <div className="flex items-center justify-between pb-2.5 border-b border-[#EDEBE9] dark:border-[#2A303E]">
            <h2 className="text-xs font-semibold text-[#201F1E] dark:text-white">
              Account Recommendations ({accountAnomalies.length})
            </h2>
            <button
              type="button"
              onClick={() => setActiveBlade('configuration')}
              className="text-[11px] text-[#0078D4] dark:text-[#58A6FF] hover:underline cursor-pointer"
            >
              Configure
            </button>
          </div>
          {accountAnomalies.length === 0 ? (
            <div className="py-6 text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" />
              <span>No active security or cost anomalies detected on this account.</span>
            </div>
          ) : (
            <ul className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E] mt-1">
              {accountAnomalies.map((a) => (
                <li key={a.id} className="py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#201F1E] dark:text-slate-100">{a.title}</span>
                    <span
                      className={`text-[11px] font-semibold shrink-0 ${
                        a.severity === 'High'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {a.severity} · {a.category}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#605E5C] dark:text-slate-400 mt-0.5">{a.recommendation}</p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-4">
          <div className="flex items-center justify-between pb-2.5 border-b border-[#EDEBE9] dark:border-[#2A303E]">
            <h2 className="text-xs font-semibold text-[#201F1E] dark:text-white">Recent Activity & Event Grid</h2>
            <button
              type="button"
              onClick={() => setActiveBlade('monitoring')}
              className="text-[11px] text-[#0078D4] dark:text-[#58A6FF] hover:underline cursor-pointer"
            >
              View all logs
            </button>
          </div>
          {accountLogs.length === 0 ? (
            <div className="py-6 text-xs text-[#605E5C] dark:text-slate-400">No recent operations recorded.</div>
          ) : (
            <ul className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E] mt-1">
              {accountLogs.map((l) => (
                <li key={l.id} className="py-2 text-xs flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium text-[#201F1E] dark:text-slate-100 truncate">
                      {l.operation}{' '}
                      {l.blobName && <span className="font-mono text-[#605E5C] dark:text-slate-400">· {l.blobName}</span>}
                    </div>
                    <div className="text-[11px] text-[#605E5C] dark:text-slate-400 truncate">{l.detail}</div>
                  </div>
                  <span
                    className={`font-mono text-[11px] font-semibold shrink-0 tabular-nums ${
                      l.statusCode >= 400
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {l.statusCode}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
