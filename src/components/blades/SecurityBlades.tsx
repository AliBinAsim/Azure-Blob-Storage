import React, { useState } from 'react';
import { Copy, Eye, EyeOff, Globe, KeyRound, Plus, RefreshCw, Shield, Trash2 } from 'lucide-react';
import { useSandbox } from '../../context/SandboxContext';
import { PublicNetworkAccess, RbacRole } from '../../types/azure';
import {
  deleteStoredAccessPolicy,
  generateSasToken,
  rotateAccessKey,
  updateAccountConfig,
  upsertStoredAccessPolicy,
} from '../../engine/sandboxMutations';
import { MS_PER_DAY } from '../../engine/azureRules';

export function AccessKeysBlade() {
  const { state, setState, selectedAccount, notify } = useSandbox();
  const [showKeys, setShowKeys] = useState(false);

  if (!selectedAccount) return null;

  const copy = (txt: string, label: string) => {
    navigator.clipboard?.writeText(txt).catch(() => {});
    notify('info', `Copied ${label}`);
  };

  const handleRotate = (slot: 'key1' | 'key2') => {
    const res = rotateAccessKey(state, selectedAccount.id, slot);
    setState(res.state);
    notify(res.ok ? 'warning' : 'error', res.ok ? `Rotated ${slot}` : 'Rotation blocked', res.message);
  };

  return (
    <div className="p-6 max-w-5xl space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E1DFDD] dark:border-[#2D323E]">
        <div>
          <h1 className="text-lg font-semibold text-[#201F1E] dark:text-white">Access keys</h1>
          <p className="text-[#605E5C] dark:text-slate-400">
            Rotating key1 or key2 immediately revokes any Account SAS or Service SAS signed with that key.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowKeys((s) => !s)}
          className="h-8 px-3 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#1B1E26] font-medium flex items-center gap-1.5 cursor-pointer"
        >
          {showKeys ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          <span>{showKeys ? 'Hide keys' : 'Show keys'}</span>
        </button>
      </div>

      {(['key1', 'key2'] as const).map((slot) => {
        const keyObj = selectedAccount.accessKeys[slot];
        const connStr = `DefaultEndpointsProtocol=https;AccountName=${selectedAccount.name};AccountKey=${keyObj.value};EndpointSuffix=core.windows.net`;
        return (
          <div
            key={slot}
            className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#0078D4] dark:text-[#58A6FF]" />
                <span className="font-semibold text-sm font-mono">{slot}</span>
                <span className="text-[#605E5C] dark:text-slate-400">
                  · Version v{keyObj.version} · Last rotated {new Date(keyObj.rotatedAt).toISOString().slice(0, 10)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleRotate(slot)}
                className="h-7 px-3 rounded border border-amber-500 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Rotate {slot}</span>
              </button>
            </div>

            <div className="space-y-2">
              <div>
                <div className="text-[11px] text-[#605E5C] dark:text-slate-400 mb-1">Key</div>
                <div className="flex gap-2">
                  <input
                    readOnly
                    aria-label={`${slot} value`}
                    type={showKeys ? 'text' : 'password'}
                    value={keyObj.value}
                    className="flex-1 h-8 px-2.5 rounded font-mono text-[11px] bg-[#FAF9F8] dark:bg-[#232938] border border-[#D2D0CE] dark:border-[#343B4D]"
                  />
                  <button
                    type="button"
                    onClick={() => copy(keyObj.value, `${slot} key`)}
                    className="h-8 px-3 rounded border border-[#D2D0CE] dark:border-[#343B4D] hover:bg-[#F3F2F1] dark:hover:bg-[#252A36] flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </button>
                </div>
              </div>

              <div>
                <div className="text-[11px] text-[#605E5C] dark:text-slate-400 mb-1">Connection string</div>
                <div className="flex gap-2">
                  <input
                    readOnly
                    aria-label={`${slot} connection string`}
                    type={showKeys ? 'text' : 'password'}
                    value={connStr}
                    className="flex-1 h-8 px-2.5 rounded font-mono text-[11px] bg-[#FAF9F8] dark:bg-[#232938] border border-[#D2D0CE] dark:border-[#343B4D]"
                  />
                  <button
                    type="button"
                    onClick={() => copy(connStr, `${slot} connection string`)}
                    className="h-8 px-3 rounded border border-[#D2D0CE] dark:border-[#343B4D] hover:bg-[#F3F2F1] dark:hover:bg-[#252A36] flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function SasBlade() {
  const { state, setState, selectedAccount, openUrlTester, notify } = useSandbox();

  const activeContainers = selectedAccount?.containers.filter((c) => !c.isDeleted) ?? [];
  const [sasType, setSasType] = useState<'Account' | 'Service' | 'UserDelegation'>('Service');
  const [containerName, setContainerName] = useState(activeContainers[0]?.name ?? '');
  const [blobName, setBlobName] = useState('');
  const [perms, setPerms] = useState<string[]>(['r', 'l']);
  const [expiryDays, setExpiryDays] = useState(7);
  const [allowedIp, setAllowedIp] = useState('');
  const [protocol, setProtocol] = useState<'https' | 'https,http'>('https');
  const [signingKey, setSigningKey] = useState<'key1' | 'key2'>('key1');
  const [storedPolicyId, setStoredPolicyId] = useState('');

  // New Stored Access Policy form
  const [newPolicyContainerId, setNewPolicyContainerId] = useState(activeContainers[0]?.id ?? '');
  const [newPolicyName, setNewPolicyName] = useState('');
  const [newPolicyPerms, setNewPolicyPerms] = useState('rl');
  const [newPolicyDays, setNewPolicyDays] = useState(14);

  if (!selectedAccount) return null;

  const selectedCntObj = activeContainers.find((c) => c.name === containerName) ?? activeContainers[0];
  const accountSasRecords = state.sasTokens.filter((s) => s.accountId === selectedAccount.id);

  const togglePerm = (p: string) => {
    setPerms((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  };

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    const res = generateSasToken(state, {
      accountId: selectedAccount.id,
      sasType,
      containerName: sasType === 'Account' ? undefined : containerName || selectedCntObj?.name,
      blobName: sasType === 'Account' ? undefined : blobName.trim() || undefined,
      services: 'b',
      resourceTypes: 'sco',
      permissions: perms.join('') || 'r',
      expiryDaysFromNow: expiryDays,
      allowedIp: allowedIp.trim() || undefined,
      protocol,
      signingKey: sasType === 'UserDelegation' ? undefined : signingKey,
      storedPolicyId: sasType === 'Service' && storedPolicyId ? storedPolicyId : undefined,
    });
    setState(res.state);
    if (!res.ok) {
      notify('error', res.errorCode ?? 'SAS Generation Failed', res.message);
      return;
    }
    notify('success', `${sasType} SAS generated`, `Permissions: ${res.data!.permissions}`);
  };

  const handleCreatePolicy = (e: React.FormEvent) => {
    e.preventDefault();
    const cid = newPolicyContainerId || activeContainers[0]?.id;
    if (!cid || !newPolicyName.trim()) return;
    const res = upsertStoredAccessPolicy(state, selectedAccount.id, cid, {
      id: newPolicyName.trim(),
      permissions: newPolicyPerms || 'r',
      startAt: state.simulatedTimeMs,
      expiryAt: state.simulatedTimeMs + newPolicyDays * MS_PER_DAY,
    });
    setState(res.state);
    setNewPolicyName('');
    notify('success', res.message);
  };

  return (
    <div className="p-6 max-w-6xl space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E1DFDD] dark:border-[#2D323E]">
        <div>
          <h1 className="text-lg font-semibold text-[#201F1E] dark:text-white">Shared access signature (SAS)</h1>
          <p className="text-[#605E5C] dark:text-slate-400">
            Generate Account SAS, Service SAS, or Entra ID User Delegation SAS tokens, manage Stored Access Policies, and test requests live.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openUrlTester(accountSasRecords[0]?.fullUrl ?? `https://${selectedAccount.name}.blob.core.windows.net/`)}
          className="h-8 px-3.5 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Globe className="w-3.5 h-3.5" />
          <span>Open REST / URL Tester</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* SAS Builder */}
        <form
          onSubmit={handleGenerate}
          className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-4 space-y-3.5"
        >
          <div className="font-semibold text-sm">Generate SAS Token</div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sas-type" className="block font-medium mb-1">
                SAS Type
              </label>
              <select
                id="sas-type"
                value={sasType}
                onChange={(e) => setSasType(e.target.value as typeof sasType)}
                className="w-full h-8 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              >
                <option value="Service">Service SAS (Container/Blob + Key)</option>
                <option value="Account">Account SAS (Account-wide + Key)</option>
                <option value="UserDelegation">User Delegation SAS (Entra ID)</option>
              </select>
            </div>

            {sasType !== 'UserDelegation' ? (
              <div>
                <label htmlFor="sas-key" className="block font-medium mb-1">
                  Signing Key
                </label>
                <select
                  id="sas-key"
                  value={signingKey}
                  onChange={(e) => setSigningKey(e.target.value as 'key1' | 'key2')}
                  className="w-full h-8 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                >
                  <option value="key1">key1 (v{selectedAccount.accessKeys.key1.version})</option>
                  <option value="key2">key2 (v{selectedAccount.accessKeys.key2.version})</option>
                </select>
              </div>
            ) : (
              <div>
                <div className="font-medium mb-1">Entra ID Signer</div>
                <div className="h-8 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-[#FAF9F8] dark:bg-[#232938] flex items-center text-[#605E5C] dark:text-slate-300">
                  {state.actingRole}
                </div>
              </div>
            )}
          </div>

          {sasType !== 'Account' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="sas-cnt" className="block font-medium mb-1">
                  Target Container
                </label>
                <select
                  id="sas-cnt"
                  value={containerName || selectedCntObj?.name || ''}
                  onChange={(e) => {
                    setContainerName(e.target.value);
                    setStoredPolicyId('');
                  }}
                  className="w-full h-8 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                >
                  {activeContainers.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="sas-blob" className="block font-medium mb-1">
                  Target Blob (optional)
                </label>
                <input
                  id="sas-blob"
                  value={blobName}
                  onChange={(e) => setBlobName(e.target.value)}
                  placeholder="Leave blank for container scope"
                  className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                />
              </div>
            </div>
          )}

          {sasType === 'Service' && selectedCntObj && selectedCntObj.storedAccessPolicies.length > 0 && (
            <div>
              <label htmlFor="sas-policy" className="block font-medium mb-1">
                Link to Stored Access Policy (optional)
              </label>
              <select
                id="sas-policy"
                value={storedPolicyId}
                onChange={(e) => setStoredPolicyId(e.target.value)}
                className="w-full h-8 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              >
                <option value="">None (ad-hoc permissions & expiry)</option>
                {selectedCntObj.storedAccessPolicies.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id} (perms: {p.permissions})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <div className="font-medium mb-1.5">Allowed permissions</div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['r', 'Read (r)'],
                  ['a', 'Add (a)'],
                  ['c', 'Create (c)'],
                  ['w', 'Write (w)'],
                  ['d', 'Delete (d)'],
                  ['l', 'List (l)'],
                ] as const
              ).map(([code, label]) => (
                <label key={code} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={perms.includes(code)}
                    onChange={() => togglePerm(code)}
                    className="accent-[#0078D4]"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="sas-exp" className="block font-medium mb-1">
                Expires in (days)
              </label>
              <input
                id="sas-exp"
                type="number"
                min={1}
                value={expiryDays}
                onChange={(e) => setExpiryDays(Number(e.target.value))}
                className="w-full h-8 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              />
            </div>
            <div>
              <label htmlFor="sas-ip" className="block font-medium mb-1">
                Allowed IP/CIDR
              </label>
              <input
                id="sas-ip"
                value={allowedIp}
                onChange={(e) => setAllowedIp(e.target.value)}
                placeholder="Any IP"
                className="w-full h-8 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              />
            </div>
            <div>
              <label htmlFor="sas-proto" className="block font-medium mb-1">
                Allowed protocols
              </label>
              <select
                id="sas-proto"
                value={protocol}
                onChange={(e) => setProtocol(e.target.value as 'https' | 'https,http')}
                className="w-full h-8 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              >
                <option value="https">HTTPS only</option>
                <option value="https,http">HTTPS and HTTP</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="h-8 px-4 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold cursor-pointer"
          >
            Generate SAS and connection URL
          </button>
        </form>

        {/* Stored Access Policies */}
        <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-4 space-y-3.5">
          <div className="font-semibold text-sm">Container Stored Access Policies</div>
          <p className="text-[#605E5C] dark:text-slate-400">
            Revoking a Stored Access Policy immediately invalidates every Service SAS linked to it without rotating storage account keys.
          </p>

          <form onSubmit={handleCreatePolicy} className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <select
              aria-label="Policy container"
              value={newPolicyContainerId || activeContainers[0]?.id || ''}
              onChange={(e) => setNewPolicyContainerId(e.target.value)}
              className="h-7 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
            >
              {activeContainers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Policy ID"
              value={newPolicyName}
              onChange={(e) => setNewPolicyName(e.target.value)}
              className="h-7 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
            />
            <input
              type="text"
              placeholder="Perms (rl)"
              value={newPolicyPerms}
              onChange={(e) => setNewPolicyPerms(e.target.value)}
              className="h-7 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
            />
            <button
              type="submit"
              className="h-7 px-2.5 rounded bg-[#0078D4] text-white font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add ({newPolicyDays}d)</span>
            </button>
          </form>

          <div className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E] border border-[#EDEBE9] dark:border-[#2A303E] rounded">
            {activeContainers.flatMap((c) => c.storedAccessPolicies.map((p) => ({ c, p }))).length === 0 ? (
              <div className="p-4 text-[#605E5C] dark:text-slate-400">No stored access policies configured.</div>
            ) : (
              activeContainers.flatMap((c) =>
                c.storedAccessPolicies.map((p) => (
                  <div key={`${c.id}-${p.id}`} className="px-3 py-2 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-mono font-semibold">
                        {c.name} / {p.id}
                      </div>
                      <div className="text-[11px] text-[#605E5C] dark:text-slate-400">
                        Perms: {p.permissions} · Expires {new Date(p.expiryAt).toISOString().slice(0, 10)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const r = deleteStoredAccessPolicy(state, selectedAccount.id, c.id, p.id);
                        setState(r.state);
                        notify('warning', r.message);
                      }}
                      className="text-red-600 dark:text-red-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Revoke</span>
                    </button>
                  </div>
                ))
              )
            )}
          </div>
        </div>
      </div>

      {/* Issued SAS Registry */}
      <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-4 space-y-3">
        <div className="font-semibold text-sm">Generated SAS Tokens ({accountSasRecords.length})</div>
        {accountSasRecords.length === 0 ? (
          <div className="text-[#605E5C] dark:text-slate-400">Generate a SAS token above to test it in the REST / URL Tester.</div>
        ) : (
          <div className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E]">
            {accountSasRecords.map((s) => {
              const expired = state.simulatedTimeMs > s.expiryAt;
              const keyRotated =
                s.signingKey && selectedAccount.accessKeys[s.signingKey].version !== s.signingKeyVersion;
              return (
                <div key={s.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{s.sasType} SAS</span>
                      <span className="font-mono text-[11px] text-[#605E5C] dark:text-slate-400">
                        perms={s.permissions} · exp={new Date(s.expiryAt).toISOString().slice(0, 10)}
                        {s.signingKey ? ` · ${s.signingKey} v${s.signingKeyVersion}` : ' · Entra UDK'}
                      </span>
                      {keyRotated ? (
                        <span className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                          REVOKED (Key Rotated)
                        </span>
                      ) : expired ? (
                        <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">EXPIRED</span>
                      ) : (
                        <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">ACTIVE</span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-[#605E5C] dark:text-slate-400 truncate mt-0.5">
                      {s.fullUrl}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(s.fullUrl).catch(() => {});
                        notify('info', 'Copied SAS URL');
                      }}
                      className="h-7 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] cursor-pointer"
                    >
                      Copy URL
                    </button>
                    <button
                      type="button"
                      onClick={() => openUrlTester(s.fullUrl)}
                      className="h-7 px-2.5 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-medium cursor-pointer"
                    >
                      Test in URL Tester
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function NetworkingBlade() {
  const { state, setState, selectedAccount, notify } = useSandbox();
  const [netAccess, setNetAccess] = useState<PublicNetworkAccess>(selectedAccount?.publicNetworkAccess ?? 'Enabled');
  const [ipInput, setIpInput] = useState((selectedAccount?.allowedIpRanges ?? []).join(', '));
  const [vnetInput, setVnetInput] = useState((selectedAccount?.allowedVnets ?? []).join(', '));

  if (!selectedAccount) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const res = updateAccountConfig(state, selectedAccount.id, {
      publicNetworkAccess: netAccess,
      allowedIpRanges: ipInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      allowedVnets: vnetInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    setState(res.state);
    notify(res.ok ? 'success' : 'error', res.ok ? 'Firewall & Networking updated' : 'Error', res.message);
  };

  return (
    <div className="p-6 max-w-4xl space-y-5 text-xs">
      <div className="pb-3 border-b border-[#E1DFDD] dark:border-[#2D323E]">
        <h1 className="text-lg font-semibold text-[#201F1E] dark:text-white">Networking (Firewalls and virtual networks)</h1>
        <p className="text-[#605E5C] dark:text-slate-400">
          Firewall rules are evaluated FIRST in the REST / URL Tester before SAS or RBAC authentication.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-5 space-y-4"
      >
        <div className="space-y-2.5">
          <div className="font-semibold">Public network access</div>
          {(
            [
              ['Enabled', 'Enabled from all networks'],
              ['SelectedNetworks', 'Enabled from selected virtual networks and IP addresses'],
              ['Disabled', 'Disabled (Private Endpoint connections only — blocks all public IPs with 403)'],
            ] as const
          ).map(([val, label]) => (
            <label key={val} className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="netAccess"
                checked={netAccess === val}
                onChange={() => setNetAccess(val)}
                className="accent-[#0078D4]"
              />
              <span>{label}</span>
            </label>
          ))}
        </div>

        {netAccess === 'SelectedNetworks' && (
          <div className="space-y-3 pt-2 border-t border-[#EDEBE9] dark:border-[#2A303E]">
            <div>
              <label htmlFor="net-ips" className="block font-medium mb-1">
                Allowed IPv4 / CIDR Ranges (comma separated)
              </label>
              <input
                id="net-ips"
                value={ipInput}
                onChange={(e) => setIpInput(e.target.value)}
                placeholder="203.0.113.0/24, 198.51.100.10"
                className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              />
            </div>
            <div>
              <label htmlFor="net-vnets" className="block font-medium mb-1">
                Allowed Virtual Network Subnets
              </label>
              <input
                id="net-vnets"
                value={vnetInput}
                onChange={(e) => setVnetInput(e.target.value)}
                className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              />
            </div>
          </div>
        )}

        <button type="submit" className="h-8 px-4 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold cursor-pointer">
          Save networking rules
        </button>
      </form>
    </div>
  );
}

const ROLE_MATRIX: Array<{ role: RbacRole; mgmt: string; read: string; write: string; acl: string; notes: string }> = [
  {
    role: 'Storage Blob Data Owner',
    mgmt: 'Yes',
    read: 'Yes',
    write: 'Yes',
    acl: 'Yes',
    notes: 'Full data plane, POSIX ACL management, and User Delegation SAS.',
  },
  {
    role: 'Storage Blob Data Contributor',
    mgmt: 'Yes',
    read: 'Yes',
    write: 'Yes',
    acl: 'No',
    notes: 'Read, write, and delete blobs/containers via Microsoft Entra ID.',
  },
  {
    role: 'Storage Blob Data Reader',
    mgmt: 'No',
    read: 'Yes',
    write: 'No',
    acl: 'No',
    notes: 'Least-privilege read and list access to blob data only.',
  },
  {
    role: 'Azure Contributor',
    mgmt: 'Yes',
    read: 'NO (403)',
    write: 'NO (403)',
    acl: 'No',
    notes: 'Management plane (ARM) ONLY. Cannot read/write blob data via Entra ID!',
  },
  {
    role: 'Anonymous User',
    mgmt: 'No',
    read: 'Public Only',
    write: 'No',
    acl: 'No',
    notes: 'Requires account Allow Blob anonymous access + container Blob/Container level.',
  },
];

export function IamBlade() {
  const { state, setActingRole, selectedAccount } = useSandbox();
  if (!selectedAccount) return null;

  return (
    <div className="p-6 max-w-5xl space-y-5 text-xs">
      <div className="pb-3 border-b border-[#E1DFDD] dark:border-[#2D323E]">
        <h1 className="text-lg font-semibold text-[#201F1E] dark:text-white">Access Control (IAM)</h1>
        <p className="text-[#605E5C] dark:text-slate-400">
          Switch your active Microsoft Entra ID identity below or from the top command bar to test real Azure RBAC enforcement.
        </p>
      </div>

      <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#E1DFDD] dark:border-[#2D323E] bg-[#FAF9F8] dark:bg-[#212530] text-[#605E5C] dark:text-slate-400 font-semibold">
              <th className="py-2.5 px-4">Built-in Role</th>
              <th className="py-2.5 px-3">Management Plane</th>
              <th className="py-2.5 px-3">Data Read/List</th>
              <th className="py-2.5 px-3">Data Write/Delete</th>
              <th className="py-2.5 px-3">Notes</th>
              <th className="py-2.5 px-4 text-right">Simulate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E]">
            {ROLE_MATRIX.map((r) => {
              const active = state.actingRole === r.role;
              return (
                <tr key={r.role} className={active ? 'bg-[#EFF6FC]/60 dark:bg-[#0078D4]/15' : ''}>
                  <td className="py-2.5 px-4 font-semibold flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-[#0078D4] dark:text-[#58A6FF] shrink-0" />
                    <span>{r.role}</span>
                  </td>
                  <td className="py-2.5 px-3">{r.mgmt}</td>
                  <td className={`py-2.5 px-3 font-medium ${r.read.includes('NO') ? 'text-red-600 dark:text-red-400' : ''}`}>
                    {r.read}
                  </td>
                  <td className={`py-2.5 px-3 font-medium ${r.write.includes('NO') ? 'text-red-600 dark:text-red-400' : ''}`}>
                    {r.write}
                  </td>
                  <td className="py-2.5 px-3 text-[#605E5C] dark:text-slate-400">{r.notes}</td>
                  <td className="py-2.5 px-4 text-right">
                    {active ? (
                      <span className="font-semibold text-[#0078D4] dark:text-[#58A6FF]">Active</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActingRole(r.role)}
                        className="text-[#0078D4] dark:text-[#58A6FF] hover:underline font-medium cursor-pointer"
                      >
                        Assume role
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
