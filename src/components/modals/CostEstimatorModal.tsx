import React from 'react';
import { DollarSign, X } from 'lucide-react';
import { useSandbox } from '../../context/SandboxContext';
import { TIER_MIN_DAYS, TIER_PRICE_PER_GB } from '../../engine/azureRules';
import { AccessTier } from '../../types/azure';

export function CostEstimatorModal() {
  const { showCostModal, setShowCostModal, cost, state } = useSandbox();
  if (!showCostModal) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Live Monthly Cost Estimator"
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded shadow-2xl flex flex-col max-h-[88vh] text-xs">
        <div className="px-5 py-3.5 border-b border-[#E1DFDD] dark:border-[#2D323E] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-[#0078D4] dark:text-[#58A6FF]" />
            <div>
              <h2 className="text-sm font-semibold text-[#201F1E] dark:text-white">
                Live Azure Storage Cost Estimator
              </h2>
              <p className="text-[11px] text-[#605E5C] dark:text-slate-400">
                Factors capacity by tier, redundancy multipliers (LRS 1x → RA-GZRS 2.75x), transactions, rehydration, and early deletion fees.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close cost estimator"
            onClick={() => setShowCostModal(false)}
            className="h-7 w-7 rounded hover:bg-[#F3F2F1] dark:hover:bg-[#252A36] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded border border-[#E1DFDD] dark:border-[#2D323E] bg-[#FAF9F8] dark:bg-[#212530]">
              <div className="text-[11px] text-[#605E5C] dark:text-slate-400">Est. Monthly Total</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#0078D4] dark:text-[#58A6FF] mt-0.5">
                ${cost.totalMonthlyUsd.toFixed(2)}
              </div>
            </div>
            <div className="p-3 rounded border border-[#E1DFDD] dark:border-[#2D323E]">
              <div className="text-[11px] text-[#605E5C] dark:text-slate-400">Capacity Storage</div>
              <div className="text-base font-semibold font-mono tabular-nums mt-0.5">
                ${cost.storageUsd.toFixed(2)}
              </div>
            </div>
            <div className="p-3 rounded border border-[#E1DFDD] dark:border-[#2D323E]">
              <div className="text-[11px] text-[#605E5C] dark:text-slate-400">Early Deletion Fees</div>
              <div className="text-base font-semibold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
                ${cost.earlyDeletionUsd.toFixed(4)}
              </div>
            </div>
            <div className="p-3 rounded border border-[#E1DFDD] dark:border-[#2D323E]">
              <div className="text-[11px] text-[#605E5C] dark:text-slate-400">Rehydration & Txns</div>
              <div className="text-base font-semibold font-mono tabular-nums mt-0.5">
                ${(cost.rehydrationUsd + cost.transactionsUsd).toFixed(4)}
              </div>
            </div>
          </div>

          {/* Tier Pricing Reference & Usage */}
          <div>
            <div className="font-semibold mb-2">Capacity by Access Tier</div>
            <table className="w-full text-left border-collapse border border-[#EDEBE9] dark:border-[#2A303E]">
              <thead>
                <tr className="bg-[#FAF9F8] dark:bg-[#212530] border-b border-[#EDEBE9] dark:border-[#2A303E] text-[#605E5C] dark:text-slate-400">
                  <th className="py-2 px-3">Tier</th>
                  <th className="py-2 px-3 text-right">Base Rate (LRS)</th>
                  <th className="py-2 px-3 text-right">Min Retention</th>
                  <th className="py-2 px-3 text-right">Sandbox Usage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E] font-mono tabular-nums">
                {(['Hot', 'Cool', 'Cold', 'Archive', 'Smart'] as AccessTier[]).map((tier) => (
                  <tr key={tier}>
                    <td className="py-1.5 px-3 font-sans font-medium">{tier}</td>
                    <td className="py-1.5 px-3 text-right">${TIER_PRICE_PER_GB[tier]}/GB</td>
                    <td className="py-1.5 px-3 text-right">
                      {TIER_MIN_DAYS[tier] === 0 ? 'None' : `${TIER_MIN_DAYS[tier]} days`}
                    </td>
                    <td className="py-1.5 px-3 text-right">{cost.byTierGB[tier].toFixed(2)} GB</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Account Breakdown */}
          <div>
            <div className="font-semibold mb-2">Breakdown by Storage Account</div>
            <table className="w-full text-left border-collapse border border-[#EDEBE9] dark:border-[#2A303E]">
              <thead>
                <tr className="bg-[#FAF9F8] dark:bg-[#212530] border-b border-[#EDEBE9] dark:border-[#2A303E] text-[#605E5C] dark:text-slate-400">
                  <th className="py-2 px-3">Account</th>
                  <th className="py-2 px-3">Redundancy</th>
                  <th className="py-2 px-3 text-right">Capacity</th>
                  <th className="py-2 px-3 text-right">Monthly Storage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E] font-mono tabular-nums">
                {cost.byAccount.map((row) => (
                  <tr key={row.accountName}>
                    <td className="py-1.5 px-3 font-semibold">{row.accountName}</td>
                    <td className="py-1.5 px-3">
                      {row.redundancy} ({row.multiplier}x)
                    </td>
                    <td className="py-1.5 px-3 text-right">{row.capacityGB.toFixed(2)} GB</td>
                    <td className="py-1.5 px-3 text-right">${row.monthlyStorageUsd.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="text-[11px] text-[#605E5C] dark:text-slate-400">
            Total simulated transactions: <span className="font-mono tabular-nums">{state.transactionCount}</span> (billed at $0.005 / 10k operations).
          </div>
        </div>
      </div>
    </div>
  );
}
