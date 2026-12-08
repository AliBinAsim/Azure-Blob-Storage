import React, { useState } from 'react';
import { Code2, Play, Plus, Trash2 } from 'lucide-react';
import { useSandbox } from '../../context/SandboxContext';
import { LifecycleExecutionReport, LifecycleRule } from '../../types/azure';
import { addLifecycleRule, randomId, updateAccountConfig } from '../../engine/sandboxMutations';

export function LifecycleBlade() {
  const { state, setState, selectedAccount, executeLifecycleNow, notify } = useSandbox();

  const [viewMode, setViewMode] = useState<'list' | 'json'>('list');
  const [showBuilder, setShowBuilder] = useState(false);
  const [ruleName, setRuleName] = useState('tier-aged-logs');
  const [prefixInput, setPrefixInput] = useState('logs/');
  const [tagKey, setTagKey] = useState('');
  const [tagVal, setTagVal] = useState('');
  const [dateTrigger, setDateTrigger] = useState<
    'daysAfterModificationGreaterThan' | 'daysAfterCreationGreaterThan' | 'daysAfterLastAccessTimeGreaterThan'
  >('daysAfterModificationGreaterThan');
  const [coolDays, setCoolDays] = useState('30');
  const [coldDays, setColdDays] = useState('');
  const [archiveDays, setArchiveDays] = useState('90');
  const [deleteDays, setDeleteDays] = useState('180');
  const [versionDeleteDays, setVersionDeleteDays] = useState('');
  const [snapshotDeleteDays, setSnapshotDeleteDays] = useState('');
  const [lastReport, setLastReport] = useState<LifecycleExecutionReport | null>(null);

  if (!selectedAccount) return null;

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim()) return;
    const rule: LifecycleRule = {
      id: randomId('lcr'),
      name: ruleName.trim(),
      enabled: true,
      prefixMatch: prefixInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      blobIndexMatch:
        tagKey.trim() && tagVal.trim() ? [{ name: tagKey.trim(), op: '==', value: tagVal.trim() }] : [],
      baseBlob: {
        dateTrigger,
        tierToCoolDays: coolDays ? Number(coolDays) : undefined,
        tierToColdDays: coldDays ? Number(coldDays) : undefined,
        tierToArchiveDays: archiveDays ? Number(archiveDays) : undefined,
        deleteDays: deleteDays ? Number(deleteDays) : undefined,
      },
      version: versionDeleteDays ? { deleteDays: Number(versionDeleteDays) } : undefined,
      snapshot: snapshotDeleteDays ? { deleteDays: Number(snapshotDeleteDays) } : undefined,
    };

    const res = addLifecycleRule(state, selectedAccount.id, rule);
    setState(res.state);
    if (!res.ok) {
      notify('error', res.errorCode ?? 'Error', res.message);
      return;
    }
    setShowBuilder(false);
    notify('success', `Lifecycle rule '${rule.name}' added`);
  };

  const toggleRule = (id: string) => {
    const nextRules = selectedAccount.lifecycleRules.map((r) =>
      r.id === id ? { ...r, enabled: !r.enabled } : r
    );
    const res = updateAccountConfig(state, selectedAccount.id, { lifecycleRules: nextRules });
    setState(res.state);
  };

  const deleteRule = (id: string) => {
    const nextRules = selectedAccount.lifecycleRules.filter((r) => r.id !== id);
    const res = updateAccountConfig(state, selectedAccount.id, { lifecycleRules: nextRules });
    setState(res.state);
    notify('info', 'Lifecycle rule deleted');
  };

  // Real Azure Lifecycle Policy JSON schema preview
  const azurePolicyJson = {
    rules: selectedAccount.lifecycleRules.map((r) => ({
      enabled: r.enabled,
      name: r.name,
      type: 'Lifecycle',
      definition: {
        actions: {
          baseBlob: r.baseBlob
            ? {
                ...(r.baseBlob.tierToCoolDays !== undefined
                  ? { tierToCool: { [r.baseBlob.dateTrigger]: r.baseBlob.tierToCoolDays } }
                  : {}),
                ...(r.baseBlob.tierToColdDays !== undefined
                  ? { tierToCold: { [r.baseBlob.dateTrigger]: r.baseBlob.tierToColdDays } }
                  : {}),
                ...(r.baseBlob.tierToArchiveDays !== undefined
                  ? { tierToArchive: { [r.baseBlob.dateTrigger]: r.baseBlob.tierToArchiveDays } }
                  : {}),
                ...(r.baseBlob.deleteDays !== undefined
                  ? { delete: { [r.baseBlob.dateTrigger]: r.baseBlob.deleteDays } }
                  : {}),
              }
            : undefined,
          ...(r.version?.deleteDays !== undefined
            ? { version: { delete: { daysAfterCreationGreaterThan: r.version.deleteDays } } }
            : {}),
          ...(r.snapshot?.deleteDays !== undefined
            ? { snapshot: { delete: { daysAfterCreationGreaterThan: r.snapshot.deleteDays } } }
            : {}),
        },
        filters: {
          blobTypes: ['blockBlob'],
          ...(r.prefixMatch.length > 0 ? { prefixMatch: r.prefixMatch } : {}),
          ...(r.blobIndexMatch.length > 0 ? { blobIndexMatch: r.blobIndexMatch } : {}),
        },
      },
    })),
  };

  return (
    <div className="p-6 max-w-6xl space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E1DFDD] dark:border-[#2D323E]">
        <div>
          <h1 className="text-lg font-semibold text-[#201F1E] dark:text-white">Lifecycle management</h1>
          <p className="text-[#605E5C] dark:text-slate-400">
            Automate Hot → Cool → Cold → Archive tier transitions and deletion. Runs automatically on Time-Travel or manually below.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex border border-[#D2D0CE] dark:border-[#343B4D] rounded overflow-hidden">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`h-8 px-3 font-medium cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-[#EFF6FC] dark:bg-[#0078D4]/25 text-[#0078D4] dark:text-[#6CB8F6]'
                  : 'bg-white dark:bg-[#1B1E26] text-[#605E5C] dark:text-slate-400'
              }`}
            >
              List View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('json')}
              className={`h-8 px-3 font-medium flex items-center gap-1 cursor-pointer ${
                viewMode === 'json'
                  ? 'bg-[#EFF6FC] dark:bg-[#0078D4]/25 text-[#0078D4] dark:text-[#6CB8F6]'
                  : 'bg-white dark:bg-[#1B1E26] text-[#605E5C] dark:text-slate-400'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Code View (JSON)</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowBuilder((v) => !v)}
            className="h-8 px-3 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add a rule</span>
          </button>

          <button
            type="button"
            onClick={() => setLastReport(executeLifecycleNow(selectedAccount.id))}
            className="h-8 px-3 rounded border border-[#0078D4] text-[#0078D4] dark:text-[#58A6FF] hover:bg-[#EFF6FC] dark:hover:bg-[#0078D4]/15 font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Run Lifecycle Policy Now</span>
          </button>
        </div>
      </div>

      {/* Visual Rule Builder */}
      {showBuilder && (
        <form
          onSubmit={handleAddRule}
          className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-4 space-y-4"
        >
          <div className="font-semibold text-sm text-[#201F1E] dark:text-white">Create Lifecycle Rule</div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label htmlFor="lc-name" className="block font-medium mb-1">
                Rule name
              </label>
              <input
                id="lc-name"
                required
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              />
            </div>
            <div>
              <label htmlFor="lc-prefix" className="block font-medium mb-1">
                Prefix match (comma separated)
              </label>
              <input
                id="lc-prefix"
                value={prefixInput}
                onChange={(e) => setPrefixInput(e.target.value)}
                placeholder="e.g. logs/, backups/"
                className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              />
            </div>
            <div>
              <label htmlFor="lc-trigger" className="block font-medium mb-1">
                Date trigger
              </label>
              <select
                id="lc-trigger"
                value={dateTrigger}
                onChange={(e) => setDateTrigger(e.target.value as typeof dateTrigger)}
                className="w-full h-8 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              >
                <option value="daysAfterModificationGreaterThan">Days after last modification</option>
                <option value="daysAfterCreationGreaterThan">Days after creation</option>
                <option value="daysAfterLastAccessTimeGreaterThan">Days after last access</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            <div>
              <label htmlFor="lc-cool" className="block font-medium mb-1">
                Move to Cool (d)
              </label>
              <input
                id="lc-cool"
                type="number"
                min={0}
                value={coolDays}
                onChange={(e) => setCoolDays(e.target.value)}
                placeholder="30"
                className="w-full h-8 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              />
            </div>
            <div>
              <label htmlFor="lc-cold" className="block font-medium mb-1">
                Move to Cold (d)
              </label>
              <input
                id="lc-cold"
                type="number"
                min={0}
                value={coldDays}
                onChange={(e) => setColdDays(e.target.value)}
                placeholder="60"
                className="w-full h-8 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              />
            </div>
            <div>
              <label htmlFor="lc-arch" className="block font-medium mb-1">
                Move to Archive (d)
              </label>
              <input
                id="lc-arch"
                type="number"
                min={0}
                value={archiveDays}
                onChange={(e) => setArchiveDays(e.target.value)}
                placeholder="90"
                className="w-full h-8 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              />
            </div>
            <div>
              <label htmlFor="lc-del" className="block font-medium mb-1">
                Delete base (d)
              </label>
              <input
                id="lc-del"
                type="number"
                min={0}
                value={deleteDays}
                onChange={(e) => setDeleteDays(e.target.value)}
                placeholder="180"
                className="w-full h-8 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              />
            </div>
            <div>
              <label htmlFor="lc-ver-del" className="block font-medium mb-1">
                Delete versions (d)
              </label>
              <input
                id="lc-ver-del"
                type="number"
                min={0}
                value={versionDeleteDays}
                onChange={(e) => setVersionDeleteDays(e.target.value)}
                placeholder="optional"
                className="w-full h-8 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              />
            </div>
            <div>
              <label htmlFor="lc-snap-del" className="block font-medium mb-1">
                Delete snapshots (d)
              </label>
              <input
                id="lc-snap-del"
                type="number"
                min={0}
                value={snapshotDeleteDays}
                onChange={(e) => setSnapshotDeleteDays(e.target.value)}
                placeholder="optional"
                className="w-full h-8 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="lc-tag-k" className="block font-medium mb-1">
                Blob Index Tag filter key (optional)
              </label>
              <input
                id="lc-tag-k"
                value={tagKey}
                onChange={(e) => setTagKey(e.target.value)}
                placeholder="e.g. Project"
                className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              />
            </div>
            <div>
              <label htmlFor="lc-tag-v" className="block font-medium mb-1">
                Blob Index Tag filter value (optional)
              </label>
              <input
                id="lc-tag-v"
                value={tagVal}
                onChange={(e) => setTagVal(e.target.value)}
                placeholder="e.g. Alpha"
                className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowBuilder(false)}
              className="h-8 px-3 rounded border border-[#D2D0CE] dark:border-[#343B4D] cursor-pointer"
            >
              Cancel
            </button>
            <button type="submit" className="h-8 px-4 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold cursor-pointer">
              Save rule
            </button>
          </div>
        </form>
      )}

      {/* List View or Code View */}
      {viewMode === 'json' ? (
        <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-4">
          <div className="text-[11px] font-semibold text-[#605E5C] dark:text-slate-400 mb-2">
            Azure Resource Manager Lifecycle Management Policy JSON
          </div>
          <pre className="p-3 rounded font-mono text-[11px] bg-[#FAF9F8] dark:bg-[#111318] border border-[#EDEBE9] dark:border-[#2A303E] overflow-x-auto">
            {JSON.stringify(azurePolicyJson, null, 2)}
          </pre>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded overflow-hidden">
          {selectedAccount.lifecycleRules.length === 0 ? (
            <div className="p-8 text-center text-[#605E5C] dark:text-slate-400">
              No lifecycle rules configured. Click "Add a rule" to automate Cool, Cold, Archive, and Delete policies.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E1DFDD] dark:border-[#2D323E] bg-[#FAF9F8] dark:bg-[#212530] text-[#605E5C] dark:text-slate-400 font-semibold">
                  <th className="py-2.5 px-4">Rule name</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Scope filters</th>
                  <th className="py-2.5 px-3">Actions</th>
                  <th className="py-2.5 px-4 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E]">
                {selectedAccount.lifecycleRules.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 px-4 font-mono font-semibold">{r.name}</td>
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => toggleRule(r.id)}
                        className={`font-medium cursor-pointer ${
                          r.enabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#605E5C] dark:text-slate-400'
                        }`}
                      >
                        {r.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-[#605E5C] dark:text-slate-400">
                      {r.prefixMatch.length > 0 ? `prefix: ${r.prefixMatch.join(', ')}` : 'All blobs'}
                      {r.blobIndexMatch.length > 0
                        ? ` · tag: ${r.blobIndexMatch.map((m) => `${m.name}==${m.value}`).join(', ')}`
                        : ''}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px]">
                      {[
                        r.baseBlob?.tierToCoolDays !== undefined ? `Cool@${r.baseBlob.tierToCoolDays}d` : null,
                        r.baseBlob?.tierToColdDays !== undefined ? `Cold@${r.baseBlob.tierToColdDays}d` : null,
                        r.baseBlob?.tierToArchiveDays !== undefined ? `Archive@${r.baseBlob.tierToArchiveDays}d` : null,
                        r.baseBlob?.deleteDays !== undefined ? `Delete@${r.baseBlob.deleteDays}d` : null,
                        r.version?.deleteDays !== undefined ? `VerDel@${r.version.deleteDays}d` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        aria-label={`Delete rule ${r.name}`}
                        onClick={() => deleteRule(r.id)}
                        className="text-red-600 dark:text-red-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Execution Summary Report */}
      {lastReport && (
        <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-4 space-y-2">
          <div className="font-semibold text-[#201F1E] dark:text-white">
            Last Lifecycle Execution Report ({new Date(lastReport.timestamp).toISOString().slice(0, 10)})
          </div>
          <div className="text-[#605E5C] dark:text-slate-400 tabular-nums">
            Rules evaluated: {lastReport.rulesEvaluated} · Blobs tiered: {lastReport.blobsTiered.length} · Blobs deleted:{' '}
            {lastReport.blobsDeleted.length} · Versions/Snapshots pruned: {lastReport.versionsOrSnapshotsDeleted}
          </div>
          {lastReport.blobsTiered.length > 0 && (
            <ul className="space-y-1 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
              {lastReport.blobsTiered.map((t, idx) => (
                <li key={idx}>
                  [{t.rule}] {t.container}/{t.blob}: {t.from} → {t.to}
                </li>
              ))}
            </ul>
          )}
          {lastReport.blobsDeleted.length > 0 && (
            <ul className="space-y-1 font-mono text-[11px] text-amber-700 dark:text-amber-400">
              {lastReport.blobsDeleted.map((d, idx) => (
                <li key={idx}>
                  [{d.rule}] Deleted {d.container}/{d.blob}
                </li>
              ))}
            </ul>
          )}
          {lastReport.skippedErrors.length > 0 && (
            <ul className="space-y-1 font-mono text-[11px] text-red-600 dark:text-red-400">
              {lastReport.skippedErrors.map((e, idx) => (
                <li key={idx}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
