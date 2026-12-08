import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Globe, Lock, Plus, Trash2 } from 'lucide-react';
import { useSandbox } from '../../context/SandboxContext';
import { AccessTier, MinTlsVersion } from '../../types/azure';
import { canUseSmartTier } from '../../engine/azureRules';
import { addCorsRule, randomId, updateAccountConfig } from '../../engine/sandboxMutations';

export function ConfigurationBlade() {
  const { state, setState, selectedAccount, notify } = useSandbox();

  const [httpsOnly, setHttpsOnly] = useState(selectedAccount?.supportsHttpsTrafficOnly ?? true);
  const [allowAnon, setAllowAnon] = useState(selectedAccount?.allowBlobPublicAccess ?? false);
  const [minTls, setMinTls] = useState<MinTlsVersion>(selectedAccount?.minTlsVersion ?? '1.2');
  const [defaultTier, setDefaultTier] = useState<AccessTier>(selectedAccount?.defaultAccessTier ?? 'Hot');

  if (!selectedAccount) return null;

  const smartCheck = canUseSmartTier(selectedAccount.performance, selectedAccount.redundancy);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const res = updateAccountConfig(state, selectedAccount.id, {
      supportsHttpsTrafficOnly: httpsOnly,
      allowBlobPublicAccess: allowAnon,
      minTlsVersion: minTls,
      defaultAccessTier: defaultTier,
    });
    setState(res.state);
    notify(res.ok ? 'success' : 'error', res.ok ? 'Configuration saved' : res.errorCode ?? 'Error', res.message);
  };

  return (
    <div className="p-6 max-w-4xl space-y-5 text-xs">
      <div className="pb-3 border-b border-[#E1DFDD] dark:border-[#2D323E]">
        <h1 className="text-lg font-semibold text-[#201F1E] dark:text-white">Configuration</h1>
        <p className="text-[#605E5C] dark:text-slate-400">
          Manage secure transfer, minimum TLS version, container anonymous access permission, and default access tier.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-5 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
          <div>
            <div className="font-semibold">Secure transfer required (HTTPS only)</div>
            <div className="text-[11px] text-[#605E5C] dark:text-slate-400">
              Blocks HTTP REST requests with 400 AccountRequiresHttps.
            </div>
          </div>
          <div className="flex border border-[#D2D0CE] dark:border-[#343B4D] rounded overflow-hidden w-fit">
            <button
              type="button"
              onClick={() => setHttpsOnly(false)}
              className={`h-7 px-3 cursor-pointer ${!httpsOnly ? 'bg-[#0078D4] text-white font-semibold' : ''}`}
            >
              Disabled
            </button>
            <button
              type="button"
              onClick={() => setHttpsOnly(true)}
              className={`h-7 px-3 cursor-pointer ${httpsOnly ? 'bg-[#0078D4] text-white font-semibold' : ''}`}
            >
              Enabled
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
          <div>
            <div className="font-semibold">Allow Blob anonymous access</div>
            <div className="text-[11px] text-[#605E5C] dark:text-slate-400">
              Must be Enabled before any container can allow Blob or Container anonymous read access.
            </div>
          </div>
          <div className="flex border border-[#D2D0CE] dark:border-[#343B4D] rounded overflow-hidden w-fit">
            <button
              type="button"
              onClick={() => setAllowAnon(false)}
              className={`h-7 px-3 cursor-pointer ${!allowAnon ? 'bg-[#0078D4] text-white font-semibold' : ''}`}
            >
              Disabled
            </button>
            <button
              type="button"
              onClick={() => setAllowAnon(true)}
              className={`h-7 px-3 cursor-pointer ${allowAnon ? 'bg-[#0078D4] text-white font-semibold' : ''}`}
            >
              Enabled
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cfg-tls" className="block font-semibold mb-1">
              Minimum TLS version
            </label>
            <select
              id="cfg-tls"
              value={minTls}
              onChange={(e) => setMinTls(e.target.value as MinTlsVersion)}
              className="w-full h-8 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
            >
              <option value="1.2">Version 1.2</option>
              <option value="1.1">Version 1.1</option>
              <option value="1.0">Version 1.0</option>
            </select>
          </div>

          <div>
            <label htmlFor="cfg-tier" className="block font-semibold mb-1">
              Default access tier
            </label>
            <select
              id="cfg-tier"
              value={defaultTier}
              onChange={(e) => setDefaultTier(e.target.value as AccessTier)}
              className="w-full h-8 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
            >
              <option value="Hot">Hot</option>
              <option value="Cool">Cool</option>
              <option value="Cold">Cold</option>
              <option value="Smart">Smart (Zone-redundant GPv2)</option>
            </select>
            {defaultTier === 'Smart' && !smartCheck.allowed && (
              <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">{smartCheck.reason}</p>
            )}
          </div>
        </div>

        <div className="pt-2 border-t border-[#EDEBE9] dark:border-[#2A303E] flex items-center justify-between">
          <span className="text-[#605E5C] dark:text-slate-400">
            Hierarchical Namespace (ADLS Gen2):{' '}
            <strong>{selectedAccount.hierarchicalNamespace ? 'Enabled (immutable after creation)' : 'Disabled'}</strong>
          </span>
          <button type="submit" className="h-8 px-4 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold cursor-pointer">
            Save
          </button>
        </div>
      </form>
    </div>
  );
}

export function CorsBlade() {
  const { state, setState, selectedAccount, openUrlTester, notify } = useSandbox();
  const [origins, setOrigins] = useState('https://app.contoso.com');
  const [methods, setMethods] = useState('GET, PUT, OPTIONS');
  const [allowedHeaders, setAllowedHeaders] = useState('x-ms-*, content-type');
  const [exposedHeaders, setExposedHeaders] = useState('ETag, x-ms-request-id');
  const [maxAge, setMaxAge] = useState(3600);

  if (!selectedAccount) return null;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const res = addCorsRule(state, selectedAccount.id, {
      id: randomId('cors'),
      allowedOrigins: origins.split(',').map((s) => s.trim()).filter(Boolean),
      allowedMethods: methods.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean),
      allowedHeaders: allowedHeaders.split(',').map((s) => s.trim()).filter(Boolean),
      exposedHeaders: exposedHeaders.split(',').map((s) => s.trim()).filter(Boolean),
      maxAgeInSeconds: maxAge,
    });
    setState(res.state);
    notify(res.ok ? 'success' : 'error', res.ok ? 'CORS rule added' : 'Error', res.message);
  };

  const handleDelete = (id: string) => {
    const res = updateAccountConfig(state, selectedAccount.id, {
      corsRules: selectedAccount.corsRules.filter((r) => r.id !== id),
    });
    setState(res.state);
  };

  return (
    <div className="p-6 max-w-5xl space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E1DFDD] dark:border-[#2D323E]">
        <div>
          <h1 className="text-lg font-semibold text-[#201F1E] dark:text-white">Resource sharing (CORS)</h1>
          <p className="text-[#605E5C] dark:text-slate-400">
            Configure Cross-Origin Resource Sharing rules and verify Origin headers or OPTIONS preflight in the REST / URL Tester.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openUrlTester(`https://${selectedAccount.name}.blob.core.windows.net/`)}
          className="h-8 px-3 rounded border border-[#0078D4] text-[#0078D4] dark:text-[#58A6FF] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Globe className="w-3.5 h-3.5" />
          <span>Test CORS in URL Tester</span>
        </button>
      </div>

      <form
        onSubmit={handleAdd}
        className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-4 grid grid-cols-1 md:grid-cols-6 gap-3 items-end"
      >
        <div className="md:col-span-2">
          <label htmlFor="cors-orig" className="block font-medium mb-1">
            Allowed origins
          </label>
          <input
            id="cors-orig"
            value={origins}
            onChange={(e) => setOrigins(e.target.value)}
            className="w-full h-8 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
          />
        </div>
        <div>
          <label htmlFor="cors-meth" className="block font-medium mb-1">
            Allowed methods
          </label>
          <input
            id="cors-meth"
            value={methods}
            onChange={(e) => setMethods(e.target.value)}
            className="w-full h-8 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
          />
        </div>
        <div>
          <label htmlFor="cors-hdr" className="block font-medium mb-1">
            Allowed headers
          </label>
          <input
            id="cors-hdr"
            value={allowedHeaders}
            onChange={(e) => setAllowedHeaders(e.target.value)}
            className="w-full h-8 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
          />
        </div>
        <div>
          <label htmlFor="cors-age" className="block font-medium mb-1">
            Max age (s)
          </label>
          <input
            id="cors-age"
            type="number"
            value={maxAge}
            onChange={(e) => setMaxAge(Number(e.target.value))}
            className="w-full h-8 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
          />
        </div>
        <button type="submit" className="h-8 px-3 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold flex items-center justify-center gap-1 cursor-pointer">
          <Plus className="w-3.5 h-3.5" />
          <span>Add</span>
        </button>
      </form>

      <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded overflow-hidden">
        {selectedAccount.corsRules.length === 0 ? (
          <div className="p-6 text-[#605E5C] dark:text-slate-400">No CORS rules defined.</div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E1DFDD] dark:border-[#2D323E] bg-[#FAF9F8] dark:bg-[#212530] text-[#605E5C] dark:text-slate-400 font-semibold">
                <th className="py-2 px-4">Origins</th>
                <th className="py-2 px-3">Methods</th>
                <th className="py-2 px-3">Allowed Headers</th>
                <th className="py-2 px-3">Max Age</th>
                <th className="py-2 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E] font-mono text-[11px]">
              {selectedAccount.corsRules.map((r) => (
                <tr key={r.id}>
                  <td className="py-2 px-4">{r.allowedOrigins.join(', ')}</td>
                  <td className="py-2 px-3">{r.allowedMethods.join(', ')}</td>
                  <td className="py-2 px-3">{r.allowedHeaders.join(', ')}</td>
                  <td className="py-2 px-3 tabular-nums">{r.maxAgeInSeconds}s</td>
                  <td className="py-2 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => handleDelete(r.id)}
                      className="text-red-600 dark:text-red-400 hover:underline inline-flex items-center gap-1 cursor-pointer font-sans"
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
    </div>
  );
}

export function EncryptionBlade() {
  const { state, setState, selectedAccount, notify } = useSandbox();
  const [keySource, setKeySource] = useState<'Microsoft.Storage' | 'Microsoft.Keyvault'>(
    selectedAccount?.encryptionKeySource ?? 'Microsoft.Storage'
  );
  const [kvUri, setKvUri] = useState(
    selectedAccount?.keyVaultUri ?? 'https://kv-contoso-prod.vault.azure.net/keys/storage-cmk'
  );
  const [infraEnc, setInfraEnc] = useState(selectedAccount?.infrastructureEncryption ?? false);

  if (!selectedAccount) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const res = updateAccountConfig(state, selectedAccount.id, {
      encryptionKeySource: keySource,
      keyVaultUri: keySource === 'Microsoft.Keyvault' ? kvUri : undefined,
      infrastructureEncryption: infraEnc,
    });
    setState(res.state);
    notify(res.ok ? 'success' : 'error', res.ok ? 'Encryption settings saved' : 'Error', res.message);
  };

  return (
    <div className="p-6 max-w-4xl space-y-5 text-xs">
      <div className="pb-3 border-b border-[#E1DFDD] dark:border-[#2D323E]">
        <h1 className="text-lg font-semibold text-[#201F1E] dark:text-white">Encryption</h1>
        <p className="text-[#605E5C] dark:text-slate-400">
          All data written to Azure Storage is encrypted at rest using 256-bit AES encryption (SSE).
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-5 space-y-4"
      >
        <div className="space-y-2">
          <div className="font-semibold flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-[#0078D4]" />
            <span>Encryption type</span>
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              name="encType"
              checked={keySource === 'Microsoft.Storage'}
              onChange={() => setKeySource('Microsoft.Storage')}
              className="accent-[#0078D4]"
            />
            <span>Microsoft-managed keys (MMK)</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              name="encType"
              checked={keySource === 'Microsoft.Keyvault'}
              onChange={() => setKeySource('Microsoft.Keyvault')}
              className="accent-[#0078D4]"
            />
            <span>Customer-managed keys (CMK via Azure Key Vault)</span>
          </label>
        </div>

        {keySource === 'Microsoft.Keyvault' && (
          <div>
            <label htmlFor="enc-kv" className="block font-medium mb-1">
              Key Vault Key URI
            </label>
            <input
              id="enc-kv"
              value={kvUri}
              onChange={(e) => setKvUri(e.target.value)}
              className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
            />
          </div>
        )}

        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={infraEnc}
            onChange={(e) => setInfraEnc(e.target.checked)}
            className="accent-[#0078D4]"
          />
          <span>Enable infrastructure encryption (double encryption at service + infrastructure layers)</span>
        </label>

        <button type="submit" className="h-8 px-4 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold cursor-pointer">
          Save encryption settings
        </button>
      </form>
    </div>
  );
}

export function MonitoringBlade() {
  const { state, selectedAccount, cost, darkMode } = useSandbox();
  if (!selectedAccount) return null;

  const tierChartData = (['Hot', 'Cool', 'Cold', 'Archive', 'Smart'] as AccessTier[]).map((tier) => ({
    tier,
    capacityGB: Number(cost.byTierGB[tier].toFixed(2)),
  }));

  const gridStroke = darkMode ? '#2D323E' : '#E1DFDD';
  const tickColor = darkMode ? '#9CA3AF' : '#605E5C';

  return (
    <div className="p-6 max-w-6xl space-y-5 text-xs">
      <div className="pb-3 border-b border-[#E1DFDD] dark:border-[#2D323E]">
        <h1 className="text-lg font-semibold text-[#201F1E] dark:text-white">Insights, Metrics & Event Grid Log</h1>
        <p className="text-[#605E5C] dark:text-slate-400">
          Real-time storage capacity by tier, transaction & ingress/egress telemetry, billing ledger, and activity stream.
        </p>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-4">
          <div className="font-semibold mb-3">Sandbox Capacity by Access Tier (GB)</div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={tierChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                <XAxis dataKey="tier" tick={{ fontSize: 11, fill: tickColor }} />
                <YAxis tick={{ fontSize: 11, fill: tickColor }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: darkMode ? '#1B1E26' : '#FFFFFF',
                    borderColor: gridStroke,
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="capacityGB" name="Capacity (GB)" fill="#0078D4" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-4">
          <div className="font-semibold mb-3">Transactions & Ingress / Egress (MB)</div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={state.telemetryHistory}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                <XAxis dataKey="dayLabel" tick={{ fontSize: 11, fill: tickColor }} />
                <YAxis tick={{ fontSize: 11, fill: tickColor }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: darkMode ? '#1B1E26' : '#FFFFFF',
                    borderColor: gridStroke,
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line type="monotone" dataKey="transactions" name="Transactions" stroke="#0078D4" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="ingressMB" name="Ingress (MB)" stroke="#16A34A" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="egressMB" name="Egress (MB)" stroke="#D97706" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Billing & Early Deletion Log */}
      <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="font-semibold">Billing & Early Deletion Penalty Ledger</div>
          <span className="font-mono tabular-nums text-[#605E5C] dark:text-slate-400">
            Early Deletion: ${cost.earlyDeletionUsd.toFixed(4)} · Rehydration: ${cost.rehydrationUsd.toFixed(4)}
          </span>
        </div>
        {state.billingCharges.length === 0 ? (
          <div className="text-[#605E5C] dark:text-slate-400">
            No early deletion or rehydration charges recorded yet. Move/delete a Cool (&lt;30d), Cold (&lt;90d), or Archive (&lt;180d) blob to observe prorated fees.
          </div>
        ) : (
          <div className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E] font-mono text-[11px]">
            {state.billingCharges.map((c) => (
              <div key={c.id} className="py-1.5 flex items-center justify-between gap-3">
                <span>
                  [{new Date(c.timestamp).toISOString().slice(0, 10)}] {c.category} · {c.accountName}
                  {c.blobName ? `/${c.blobName}` : ''} — {c.description}
                </span>
                <span className="font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                  +${c.amountUsd.toFixed(4)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Event Grid / Activity Log */}
      <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-4 space-y-2.5">
        <div className="font-semibold">Live Event Grid & Activity Log ({state.activityLogs.length})</div>
        <div className="max-h-72 overflow-y-auto divide-y divide-[#EDEBE9] dark:divide-[#2A303E]">
          {state.activityLogs.map((l) => (
            <div key={l.id} className="py-2 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-mono text-[11px] font-semibold">
                  [{new Date(l.timestamp).toISOString().slice(0, 10)}] {l.category} · {l.operation} · {l.accountName}
                  {l.containerName ? `/${l.containerName}` : ''}
                </div>
                <div className="text-[11px] text-[#605E5C] dark:text-slate-400">{l.detail}</div>
              </div>
              <span
                className={`font-mono text-[11px] font-semibold shrink-0 tabular-nums ${
                  l.statusCode >= 400 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {l.statusCode} {l.statusText}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
