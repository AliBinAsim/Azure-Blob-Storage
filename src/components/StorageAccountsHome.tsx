import React from 'react';
import { Database, FolderKanban, Layers, Plus, RotateCcw, ShieldCheck } from 'lucide-react';
import { useSandbox } from '../context/SandboxContext';
import { getBlobEffectiveGB } from '../engine/azureRules';

export function StorageAccountsHome() {
  const {
    state,
    setSelectedAccountId,
    setActiveBlade,
    setShowCreateWizard,
    resetSandbox,
    loadEnterprisePreset,
    cost,
  } = useSandbox();

  const filteredAccounts =
    state.activeResourceGroup === 'ALL'
      ? state.accounts
      : state.accounts.filter((a) => a.resourceGroup === state.activeResourceGroup);

  const totalContainers = filteredAccounts.reduce(
    (s, a) => s + a.containers.filter((c) => !c.isDeleted).length,
    0
  );
  const totalBlobs = filteredAccounts.reduce(
    (s, a) => s + a.containers.reduce((cs, c) => cs + c.blobs.filter((b) => !b.isDeleted).length, 0),
    0
  );

  return (
    <div className="flex-1 overflow-y-auto p-6 bg-[#F3F2F1] dark:bg-[#111318]">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Page Header + Primary Actions */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-[#201F1E] dark:text-white tracking-tight">
              Storage accounts
            </h1>
            <p className="text-xs text-[#605E5C] dark:text-slate-400 mt-0.5">
              {state.subscription} · {filteredAccounts.length} account(s) · {totalContainers} container(s) · {totalBlobs} active blob(s) · Est. ${cost.totalMonthlyUsd.toFixed(2)}/mo
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowCreateWizard(true)}
              className="h-8 px-3.5 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create storage account</span>
            </button>
            <button
              type="button"
              onClick={loadEnterprisePreset}
              className="h-8 px-3 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white hover:bg-[#FAF9F8] dark:bg-[#1B1E26] dark:hover:bg-[#252A36] text-[#201F1E] dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-[#0078D4] dark:text-[#58A6FF]" />
              <span>Load Enterprise Sample Setup</span>
            </button>
            <button
              type="button"
              onClick={resetSandbox}
              className="h-8 px-3 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white hover:bg-[#FAF9F8] dark:bg-[#1B1E26] dark:hover:bg-[#252A36] text-[#605E5C] dark:text-slate-300 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Sandbox</span>
            </button>
          </div>
        </div>

        {/* High-Density Accounts Table */}
        <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded overflow-hidden">
          {filteredAccounts.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <Database className="w-8 h-8 text-[#A19F9D] mx-auto" />
              <div className="text-sm font-medium text-[#201F1E] dark:text-slate-200">
                No storage accounts in this resource group
              </div>
              <p className="text-xs text-[#605E5C] dark:text-slate-400">
                Create a new GPv2 or BlockBlobStorage account or load the Enterprise Sample Setup.
              </p>
              <button
                type="button"
                onClick={() => setShowCreateWizard(true)}
                className="h-8 px-4 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white text-xs font-semibold cursor-pointer"
              >
                Create storage account
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E1DFDD] dark:border-[#2D323E] bg-[#FAF9F8] dark:bg-[#212530] text-[#605E5C] dark:text-slate-400 font-semibold">
                    <th className="py-2.5 px-4">Name</th>
                    <th className="py-2.5 px-3">Resource group</th>
                    <th className="py-2.5 px-3">Location</th>
                    <th className="py-2.5 px-3">Performance / SKU</th>
                    <th className="py-2.5 px-3">Default tier</th>
                    <th className="py-2.5 px-3">Security posture</th>
                    <th className="py-2.5 px-3 text-right">Containers</th>
                    <th className="py-2.5 px-4 text-right">Capacity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E]">
                  {filteredAccounts.map((acc) => {
                    const activeContainers = acc.containers.filter((c) => !c.isDeleted).length;
                    const capGB = acc.containers.reduce(
                      (sum, c) => sum + c.blobs.reduce((bs, b) => bs + getBlobEffectiveGB(b), 0),
                      0
                    );
                    return (
                      <tr
                        key={acc.id}
                        className="hover:bg-[#F3F2F1] dark:hover:bg-[#232938] transition-colors"
                      >
                        <td className="py-2.5 px-4">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAccountId(acc.id);
                              setActiveBlade('overview');
                            }}
                            className="font-mono font-semibold text-[#0078D4] dark:text-[#58A6FF] hover:underline flex items-center gap-2 cursor-pointer"
                          >
                            <Database className="w-3.5 h-3.5 shrink-0" />
                            <span>{acc.name}</span>
                          </button>
                        </td>
                        <td className="py-2.5 px-3 text-[#323130] dark:text-slate-300 font-mono">
                          {acc.resourceGroup}
                        </td>
                        <td className="py-2.5 px-3 text-[#323130] dark:text-slate-300">{acc.region}</td>
                        <td className="py-2.5 px-3 text-[#323130] dark:text-slate-300">
                          {acc.performance.startsWith('Premium') ? 'Premium' : 'GPv2'} · {acc.redundancy}
                          {acc.hierarchicalNamespace ? ' · HNS' : ''}
                        </td>
                        <td className="py-2.5 px-3 text-[#323130] dark:text-slate-300 font-medium">
                          {acc.defaultAccessTier}
                        </td>
                        <td className="py-2.5 px-3 text-[#605E5C] dark:text-slate-400">
                          <span className="inline-flex items-center gap-1">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            TLS {acc.minTlsVersion} · {acc.allowBlobPublicAccess ? 'Anon Allowed' : 'Private Only'} · {acc.publicNetworkAccess}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-mono">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAccountId(acc.id);
                              setActiveBlade('containers');
                            }}
                            className="inline-flex items-center gap-1 text-[#0078D4] dark:text-[#58A6FF] hover:underline cursor-pointer"
                          >
                            <FolderKanban className="w-3 h-3" />
                            {activeContainers}
                          </button>
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums font-mono text-[#201F1E] dark:text-slate-200">
                          {capGB < 1 ? `${(capGB * 1024).toFixed(1)} MB` : `${capGB.toFixed(1)} GB`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
