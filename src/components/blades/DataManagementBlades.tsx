import React, { useMemo, useState } from 'react';
import { Copy, ExternalLink, FileCode2, Globe, Play, Plus, Search, ShieldCheck } from 'lucide-react';
import { useSandbox } from '../../context/SandboxContext';
import { formatBytesOrVirtual, parseAndEvalTagQuery } from '../../engine/azureRules';
import {
  addReplicationRule,
  randomId,
  syncObjectReplication,
  toggleStaticWebsite,
  updateAccountConfig,
  uploadBlob,
} from '../../engine/sandboxMutations';

export function DataProtectionBlade() {
  const { state, setState, selectedAccount, notify } = useSandbox();

  const [blobSd, setBlobSd] = useState(selectedAccount?.blobSoftDeleteEnabled ?? true);
  const [blobSdDays, setBlobSdDays] = useState(selectedAccount?.blobSoftDeleteDays ?? 14);
  const [cntSd, setCntSd] = useState(selectedAccount?.containerSoftDeleteEnabled ?? true);
  const [cntSdDays, setCntSdDays] = useState(selectedAccount?.containerSoftDeleteDays ?? 7);
  const [ver, setVer] = useState(selectedAccount?.versioningEnabled ?? true);
  const [cf, setCf] = useState(selectedAccount?.changeFeedEnabled ?? true);
  const [pitr, setPitr] = useState(selectedAccount?.pointInTimeRestoreEnabled ?? false);

  if (!selectedAccount) return null;

  const changeFeedLogs = state.activityLogs
    .filter((l) => l.accountName === selectedAccount.name && (l.category === 'EventGrid' || l.category === 'DataPlane'))
    .slice(0, 10);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const res = updateAccountConfig(state, selectedAccount.id, {
      blobSoftDeleteEnabled: blobSd,
      blobSoftDeleteDays: Math.max(1, Math.min(365, blobSdDays)),
      containerSoftDeleteEnabled: cntSd,
      containerSoftDeleteDays: Math.max(1, Math.min(365, cntSdDays)),
      versioningEnabled: ver,
      changeFeedEnabled: cf,
      pointInTimeRestoreEnabled: pitr,
    });
    setState(res.state);
    notify(res.ok ? 'success' : 'error', res.ok ? 'Data protection saved' : 'Error', res.message);
  };

  return (
    <div className="p-6 max-w-5xl space-y-5 text-xs">
      <div className="pb-3 border-b border-[#E1DFDD] dark:border-[#2D323E]">
        <h1 className="text-lg font-semibold text-[#201F1E] dark:text-white">Data protection</h1>
        <p className="text-[#605E5C] dark:text-slate-400">
          Protect against accidental deletion or ransomware using Soft Delete, Blob Versioning, Change Feed, and Point-in-Time Restore.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-4">
          <label className="flex items-center gap-2 cursor-pointer font-medium">
            <input type="checkbox" checked={blobSd} onChange={(e) => setBlobSd(e.target.checked)} className="accent-[#0078D4]" />
            <span>Enable soft delete for blobs</span>
          </label>
          <div className="flex items-center gap-2">
            <label htmlFor="dp-bsd">Retention days (1–365):</label>
            <input
              id="dp-bsd"
              type="number"
              min={1}
              max={365}
              value={blobSdDays}
              onChange={(e) => setBlobSdDays(Number(e.target.value))}
              className="w-20 h-7 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <label className="flex items-center gap-2 cursor-pointer font-medium">
            <input type="checkbox" checked={cntSd} onChange={(e) => setCntSd(e.target.checked)} className="accent-[#0078D4]" />
            <span>Enable soft delete for containers</span>
          </label>
          <div className="flex items-center gap-2">
            <label htmlFor="dp-csd">Retention days (1–365):</label>
            <input
              id="dp-csd"
              type="number"
              min={1}
              max={365}
              value={cntSdDays}
              onChange={(e) => setCntSdDays(Number(e.target.value))}
              className="w-20 h-7 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 cursor-pointer font-medium">
          <input type="checkbox" checked={ver} onChange={(e) => setVer(e.target.checked)} className="accent-[#0078D4]" />
          <span>Enable versioning for blobs (preserve previous version on overwrite/delete)</span>
        </label>

        <label className="flex items-center gap-2 cursor-pointer font-medium">
          <input type="checkbox" checked={cf} onChange={(e) => setCf(e.target.checked)} className="accent-[#0078D4]" />
          <span>Enable blob change feed (transactional audit log of blob create/modify/delete)</span>
        </label>

        <label className="flex items-center gap-2 cursor-pointer font-medium">
          <input type="checkbox" checked={pitr} onChange={(e) => setPitr(e.target.checked)} className="accent-[#0078D4]" />
          <span>Enable point-in-time restore for containers</span>
        </label>

        <button type="submit" className="h-8 px-4 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold cursor-pointer">
          Save data protection settings
        </button>
      </form>

      {/* Change Feed Stream */}
      <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-4 space-y-2">
        <div className="font-semibold flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-[#0078D4] dark:text-[#58A6FF]" />
          <span>Blob Change Feed ($blobchangefeed)</span>
        </div>
        {!selectedAccount.changeFeedEnabled ? (
          <div className="text-[#605E5C] dark:text-slate-400">Change feed is currently disabled on this account.</div>
        ) : changeFeedLogs.length === 0 ? (
          <div className="text-[#605E5C] dark:text-slate-400">No blob data mutations captured yet.</div>
        ) : (
          <div className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E] font-mono text-[11px]">
            {changeFeedLogs.map((l) => (
              <div key={l.id} className="py-1.5 flex items-center justify-between gap-3">
                <span className="truncate">
                  [{new Date(l.timestamp).toISOString().slice(0, 10)}] {l.operation} · {l.containerName}/{l.blobName ?? ''} — {l.detail}
                </span>
                <span className="shrink-0 text-emerald-600 dark:text-emerald-400">{l.statusCode}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function StorageBrowserBlade() {
  const { state, selectedAccount, setSelectedContainerId, setSelectedBlobId, setActiveBlade } = useSandbox();
  const [tagQuery, setTagQuery] = useState('');
  const [scopeAllAccounts, setScopeAllAccounts] = useState(false);

  const flatBlobs = useMemo(() => {
    const accounts = scopeAllAccounts ? state.accounts : selectedAccount ? [selectedAccount] : [];
    return accounts.flatMap((account) =>
      account.containers
        .filter((c) => !c.isDeleted)
        .flatMap((container) =>
          container.blobs.filter((b) => !b.isDeleted).map((blob) => ({ account, container, blob }))
        )
    );
  }, [state.accounts, selectedAccount, scopeAllAccounts]);

  const evalResult = useMemo(() => parseAndEvalTagQuery(flatBlobs, tagQuery), [flatBlobs, tagQuery]);

  if (!selectedAccount) return null;

  return (
    <div className="p-6 max-w-6xl space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E1DFDD] dark:border-[#2D323E]">
        <div>
          <h1 className="text-lg font-semibold text-[#201F1E] dark:text-white">Storage browser & Blob Index Tag Query</h1>
          <p className="text-[#605E5C] dark:text-slate-400">
            Filter blobs across containers using real Azure Blob Index Tag query syntax (e.g., <code className="font-mono">Project = &apos;Alpha&apos; AND Tier = &apos;Hot&apos;</code>).
          </p>
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={scopeAllAccounts}
            onChange={(e) => setScopeAllAccounts(e.target.checked)}
            className="accent-[#0078D4]"
          />
          <span>Search across all accounts</span>
        </label>
      </div>

      {/* Tag Query Bar */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#605E5C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            aria-label="Blob Index Tag query"
            value={tagQuery}
            onChange={(e) => setTagQuery(e.target.value)}
            placeholder="Query syntax: Department = 'Finance' AND Confidential = 'True'  (or leave blank to list all)"
            className="w-full h-9 pl-9 pr-3 rounded font-mono text-xs border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#1B1E26]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="text-[#605E5C] dark:text-slate-400">Examples:</span>
          {[
            "Project = 'Alpha'",
            "Department = 'Finance' AND Confidential = 'True'",
            "Project = 'Web' OR Project = 'Alpha'",
          ].map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setTagQuery(ex)}
              className="px-2 py-0.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#1B1E26] font-mono hover:border-[#0078D4] cursor-pointer"
            >
              {ex}
            </button>
          ))}
          {tagQuery && (
            <button type="button" onClick={() => setTagQuery('')} className="text-[#0078D4] hover:underline cursor-pointer">
              Clear
            </button>
          )}
        </div>
        {evalResult.error && (
          <div className="p-2.5 rounded border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300">
            {evalResult.error}
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#E1DFDD] dark:border-[#2D323E] bg-[#FAF9F8] dark:bg-[#212530] text-[#605E5C] dark:text-slate-400 font-semibold">
              <th className="py-2.5 px-4">Blob Path</th>
              <th className="py-2.5 px-3">Account / Container</th>
              <th className="py-2.5 px-3">Tier</th>
              <th className="py-2.5 px-3">Index Tags</th>
              <th className="py-2.5 px-4 text-right">Size</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E]">
            {evalResult.results.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-[#605E5C] dark:text-slate-400">
                  No matching blobs found.
                </td>
              </tr>
            ) : (
              evalResult.results.map(({ account, container, blob }) => (
                <tr key={`${account.id}-${container.id}-${blob.id}`} className="hover:bg-[#F3F2F1] dark:hover:bg-[#232938]">
                  <td className="py-2 px-4">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedContainerId(container.id);
                        setSelectedBlobId(blob.id);
                        setActiveBlade('containers');
                      }}
                      className="font-mono font-medium text-[#0078D4] dark:text-[#58A6FF] hover:underline cursor-pointer"
                    >
                      {blob.name}
                    </button>
                  </td>
                  <td className="py-2 px-3 font-mono text-[11px] text-[#605E5C] dark:text-slate-400">
                    {account.name}/{container.name}
                  </td>
                  <td className="py-2 px-3">{blob.accessTier}</td>
                  <td className="py-2 px-3 font-mono text-[11px]">
                    {Object.entries(blob.tags).length === 0
                      ? '—'
                      : Object.entries(blob.tags)
                          .map(([k, v]) => `${k}=${v}`)
                          .join(' · ')}
                  </td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums">{formatBytesOrVirtual(blob)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function StaticWebsiteBlade() {
  const { state, setState, selectedAccount, openStaticSitePreview, setSelectedContainerId, setActiveBlade, notify } =
    useSandbox();

  const [enabled, setEnabled] = useState(selectedAccount?.staticWebsiteEnabled ?? false);
  const [indexDoc, setIndexDoc] = useState(selectedAccount?.staticWebsiteIndexDoc ?? 'index.html');
  const [errorDoc, setErrorDoc] = useState(selectedAccount?.staticWebsiteErrorDoc ?? '404.html');

  if (!selectedAccount) return null;

  const webContainer = selectedAccount.containers.find((c) => c.name === '$web' && !c.isDeleted);
  const primaryWebUrl = `https://${selectedAccount.name}.z13.web.core.windows.net/`;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const res = toggleStaticWebsite(state, selectedAccount.id, enabled, indexDoc, errorDoc);
    setState(res.state);
    notify(res.ok ? 'success' : 'error', res.ok ? 'Static website updated' : 'Error', res.message);
  };

  const handleDeployStarterHtml = () => {
    if (!webContainer) return;
    let working = state;
    const htmlIndex = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>${selectedAccount.name} Static Site</title>
<style>body{font-family:system-ui,sans-serif;padding:48px;background:#f8fafc;color:#0f172a} .box{max-width:600px;margin:0 auto;background:#fff;border:1px solid #cbd5e1;border-radius:8px;padding:32px} h1{color:#0078d4;margin-top:0}</style>
</head>
<body><div class="box"><h1>Hello from Azure Blob Static Website!</h1><p>Served directly from <code>${selectedAccount.name}/$web/${indexDoc}</code>.</p></div></body></html>`;
    const html404 = `<!DOCTYPE html><html><body style="font-family:system-ui;padding:48px;"><h1>404 Page Not Found</h1><p>Served from $web/${errorDoc}</p></body></html>`;

    const r1 = uploadBlob(working, {
      accountId: selectedAccount.id,
      containerId: webContainer.id,
      name: indexDoc,
      blobType: 'BlockBlob',
      contentType: 'text/html',
      content: htmlIndex,
      isVirtual: false,
      accessTier: 'Hot',
    });
    working = r1.state;
    const r2 = uploadBlob(working, {
      accountId: selectedAccount.id,
      containerId: webContainer.id,
      name: errorDoc,
      blobType: 'BlockBlob',
      contentType: 'text/html',
      content: html404,
      isVirtual: false,
      accessTier: 'Hot',
    });
    setState(r2.state);
    notify('success', `Uploaded ${indexDoc} and ${errorDoc} into $web`);
  };

  return (
    <div className="p-6 max-w-4xl space-y-5 text-xs">
      <div className="pb-3 border-b border-[#E1DFDD] dark:border-[#2D323E]">
        <h1 className="text-lg font-semibold text-[#201F1E] dark:text-white">Static website</h1>
        <p className="text-[#605E5C] dark:text-slate-400">
          Host static HTML, CSS, and JS directly from the special <code className="font-mono">$web</code> container.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-5 space-y-4"
      >
        <div className="flex items-center gap-3">
          <span className="font-semibold">Static website</span>
          <div className="flex border border-[#D2D0CE] dark:border-[#343B4D] rounded overflow-hidden">
            <button
              type="button"
              onClick={() => setEnabled(false)}
              className={`h-7 px-3 font-medium cursor-pointer ${
                !enabled ? 'bg-[#0078D4] text-white' : 'bg-white dark:bg-[#232938]'
              }`}
            >
              Disabled
            </button>
            <button
              type="button"
              onClick={() => setEnabled(true)}
              className={`h-7 px-3 font-medium cursor-pointer ${
                enabled ? 'bg-[#0078D4] text-white' : 'bg-white dark:bg-[#232938]'
              }`}
            >
              Enabled
            </button>
          </div>
        </div>

        {enabled && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="sw-index" className="block font-medium mb-1">
                Index document name
              </label>
              <input
                id="sw-index"
                value={indexDoc}
                onChange={(e) => setIndexDoc(e.target.value)}
                className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              />
            </div>
            <div>
              <label htmlFor="sw-error" className="block font-medium mb-1">
                Error document path
              </label>
              <input
                id="sw-error"
                value={errorDoc}
                onChange={(e) => setErrorDoc(e.target.value)}
                className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
              />
            </div>
          </div>
        )}

        <button type="submit" className="h-8 px-4 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold cursor-pointer">
          Save
        </button>
      </form>

      {selectedAccount.staticWebsiteEnabled && (
        <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-5 space-y-3">
          <div className="font-semibold flex items-center gap-1.5">
            <Globe className="w-4 h-4 text-[#0078D4] dark:text-[#58A6FF]" />
            <span>Primary Endpoint</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              readOnly
              value={primaryWebUrl}
              aria-label="Primary static website endpoint"
              className="flex-1 min-w-[260px] h-8 px-2.5 rounded font-mono bg-[#FAF9F8] dark:bg-[#232938] border border-[#D2D0CE] dark:border-[#343B4D]"
            />
            <button
              type="button"
              onClick={() => openStaticSitePreview(selectedAccount.id)}
              className="h-8 px-3.5 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Primary Endpoint</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            {webContainer && (
              <button
                type="button"
                onClick={() => {
                  setSelectedContainerId(webContainer.id);
                  setActiveBlade('containers');
                }}
                className="h-8 px-3 rounded border border-[#D2D0CE] dark:border-[#343B4D] hover:bg-[#F3F2F1] dark:hover:bg-[#252A36] cursor-pointer"
              >
                Open $web container ({webContainer.blobs.filter((b) => !b.isDeleted).length} files)
              </button>
            )}
            <button
              type="button"
              onClick={handleDeployStarterHtml}
              className="h-8 px-3 rounded border border-[#0078D4] text-[#0078D4] dark:text-[#58A6FF] hover:bg-[#EFF6FC] dark:hover:bg-[#0078D4]/15 font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>Upload Starter index.html & 404.html</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ObjectReplicationBlade() {
  const { state, setState, selectedAccount, notify } = useSandbox();
  const otherAccounts = state.accounts.filter((a) => a.id !== selectedAccount?.id);

  const [srcContainer, setSrcContainer] = useState(selectedAccount?.containers[0]?.name ?? '');
  const [dstAccountId, setDstAccountId] = useState(otherAccounts[0]?.id ?? '');
  const [dstContainer, setDstContainer] = useState('');
  const [prefix, setPrefix] = useState('');

  if (!selectedAccount) return null;

  const dstAccObj = otherAccounts.find((a) => a.id === dstAccountId) ?? otherAccounts[0];
  const dstContainers = dstAccObj?.containers.filter((c) => !c.isDeleted) ?? [];

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dstAccObj) return;
    const chosenDstCnt = dstContainer || dstContainers[0]?.name;
    const chosenSrcCnt = srcContainer || selectedAccount.containers[0]?.name;
    if (!chosenSrcCnt || !chosenDstCnt) {
      notify('error', 'Missing container', 'Both source and destination accounts need at least one container.');
      return;
    }
    const res = addReplicationRule(state, selectedAccount.id, {
      id: randomId('rep'),
      sourceContainer: chosenSrcCnt,
      destinationAccountId: dstAccObj.id,
      destinationAccountName: dstAccObj.name,
      destinationContainer: chosenDstCnt,
      prefixMatch: prefix.trim() ? [prefix.trim()] : [],
      replicatedCount: 0,
    });
    setState(res.state);
    notify('success', 'Object replication rule created');
  };

  return (
    <div className="p-6 max-w-5xl space-y-5 text-xs">
      <div className="pb-3 border-b border-[#E1DFDD] dark:border-[#2D323E]">
        <h1 className="text-lg font-semibold text-[#201F1E] dark:text-white">Object replication</h1>
        <p className="text-[#605E5C] dark:text-slate-400">
          Asynchronously replicate Block Blobs between source and destination storage accounts. Requires Blob Versioning on both accounts and Change Feed on source.
        </p>
      </div>

      {otherAccounts.length === 0 ? (
        <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-6 text-[#605E5C] dark:text-slate-400">
          Create a second storage account (or load Enterprise Sample Setup) to configure cross-account Object Replication.
        </div>
      ) : (
        <form
          onSubmit={handleAdd}
          className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded p-4 grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
        >
          <div>
            <label htmlFor="or-src" className="block font-medium mb-1">
              Source container
            </label>
            <select
              id="or-src"
              value={srcContainer || selectedAccount.containers[0]?.name || ''}
              onChange={(e) => setSrcContainer(e.target.value)}
              className="w-full h-8 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
            >
              {selectedAccount.containers.filter((c) => !c.isDeleted).map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="or-dst-acc" className="block font-medium mb-1">
              Destination account
            </label>
            <select
              id="or-dst-acc"
              value={dstAccObj?.id ?? ''}
              onChange={(e) => {
                setDstAccountId(e.target.value);
                setDstContainer('');
              }}
              className="w-full h-8 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
            >
              {otherAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.region})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="or-dst-cnt" className="block font-medium mb-1">
              Destination container
            </label>
            <select
              id="or-dst-cnt"
              value={dstContainer || dstContainers[0]?.name || ''}
              onChange={(e) => setDstContainer(e.target.value)}
              className="w-full h-8 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
            >
              {dstContainers.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="or-prefix" className="block font-medium mb-1">
              Prefix filter
            </label>
            <input
              id="or-prefix"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              placeholder="Optional (e.g. logs/)"
              className="w-full h-8 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
            />
          </div>
          <button type="submit" className="h-8 px-3 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold flex items-center justify-center gap-1 cursor-pointer">
            <Plus className="w-3.5 h-3.5" />
            <span>Create rule</span>
          </button>
        </form>
      )}

      <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded overflow-hidden">
        {selectedAccount.replicationRules.length === 0 ? (
          <div className="p-6 text-[#605E5C] dark:text-slate-400">No object replication rules configured.</div>
        ) : (
          <div className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E]">
            {selectedAccount.replicationRules.map((r) => (
              <div key={r.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="font-mono font-semibold flex items-center gap-2">
                    <Copy className="w-3.5 h-3.5 text-[#0078D4]" />
                    <span>
                      {selectedAccount.name}/{r.sourceContainer} → {r.destinationAccountName}/{r.destinationContainer}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#605E5C] dark:text-slate-400">
                    Prefix: {r.prefixMatch.join(', ') || 'All blobs'} · Replicated: {r.replicatedCount} blob(s)
                    {r.lastSyncedAt ? ` · Last synced ${new Date(r.lastSyncedAt).toISOString().slice(0, 10)}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const res = syncObjectReplication(state, selectedAccount.id, r.id);
                    setState(res.state);
                    notify(res.ok ? 'success' : 'error', res.ok ? 'Replication synced' : 'Sync failed', res.message);
                  }}
                  className="h-7 px-3 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                  <span>Sync Now</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
