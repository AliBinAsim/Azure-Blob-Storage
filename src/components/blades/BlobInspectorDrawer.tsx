import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Globe,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import { useSandbox } from '../../context/SandboxContext';
import { AccessTier } from '../../types/azure';
import { formatBytesOrVirtual } from '../../engine/azureRules';
import {
  appendBlockToBlob,
  completeRehydration,
  createSnapshot,
  generateSasToken,
  manageLease,
  promoteSnapshot,
  restoreBlobVersion,
  setBlobTier,
  setImmutabilityPolicy,
  startRehydration,
  uploadBlob,
} from '../../engine/sandboxMutations';

interface Props {
  accountId: string;
  containerId: string;
  blobId: string;
  onClose: () => void;
}

type InspectorTab = 'overview' | 'versions' | 'snapshots' | 'metadata' | 'preview' | 'sas';

export function BlobInspectorDrawer({ accountId, containerId, blobId, onClose }: Props) {
  const { state, setState, openUrlTester, notify } = useSandbox();
  const [tab, setTab] = useState<InspectorTab>('overview');

  const account = state.accounts.find((a) => a.id === accountId);
  const container = account?.containers.find((c) => c.id === containerId);
  const blob = container?.blobs.find((b) => b.id === blobId);

  const [targetTier, setTargetTier] = useState<AccessTier>(blob?.accessTier ?? 'Hot');
  const [rehydrateTarget, setRehydrateTarget] = useState<'Hot' | 'Cool' | 'Cold'>('Hot');
  const [rehydratePriority, setRehydratePriority] = useState<'Standard' | 'High'>('High');
  const [leaseDuration, setLeaseDuration] = useState<number>(-1);
  const [editContent, setEditContent] = useState<string>(blob?.content ?? '');
  const [appendLine, setAppendLine] = useState<string>('');
  const [newMetaKey, setNewMetaKey] = useState('');
  const [newMetaVal, setNewMetaVal] = useState('');
  const [newTagKey, setNewTagKey] = useState('');
  const [newTagVal, setNewTagVal] = useState('');

  // Quick SAS tab state
  const [sasPerms, setSasPerms] = useState('r');
  const [sasExpiryDays, setSasExpiryDays] = useState(7);
  const [sasSigningKey, setSasSigningKey] = useState<'key1' | 'key2'>('key1');
  const [sasType, setSasType] = useState<'Service' | 'UserDelegation'>('Service');
  const [generatedSasUrl, setGeneratedSasUrl] = useState<string | null>(null);

  // Blob-level WORM retention
  const [blobWormDays, setBlobWormDays] = useState(30);
  const [blobWormMode, setBlobWormMode] = useState<'Unlocked' | 'Locked'>('Unlocked');

  if (!account || !container || !blob) return null;

  const blobUrl = `https://${account.name}.blob.core.windows.net/${container.name}/${blob.name}`;

  const copy = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    notify('info', `Copied ${label}`);
  };

  const handleChangeTier = () => {
    const res = setBlobTier(state, account.id, container.id, blob.id, targetTier);
    setState(res.state);
    notify(res.ok ? 'success' : 'error', res.ok ? 'Access tier updated' : `${res.statusCode} ${res.errorCode ?? 'Error'}`, res.message);
  };

  const handleStartRehydrate = () => {
    const res = startRehydration(state, account.id, container.id, blob.id, rehydrateTarget, rehydratePriority);
    setState(res.state);
    notify(res.ok ? 'info' : 'error', res.ok ? 'Rehydration initiated' : 'Rehydration failed', res.message);
  };

  const handleCompleteRehydrate = () => {
    const res = completeRehydration(state, account.id, container.id, blob.id);
    setState(res.state);
    notify(res.ok ? 'success' : 'error', res.ok ? 'Rehydration completed' : 'Error', res.message);
  };

  const handleLease = (action: 'acquire' | 'renew' | 'release' | 'break') => {
    const res = manageLease(state, account.id, container.id, blob.id, action, leaseDuration);
    setState(res.state);
    notify(res.ok ? 'success' : 'error', res.ok ? `Lease ${action}` : 'Lease error', res.message);
  };

  const handleSaveEdit = () => {
    const res = uploadBlob(state, {
      accountId: account.id,
      containerId: container.id,
      name: blob.name,
      blobType: blob.blobType,
      contentType: blob.contentType,
      content: editContent,
      isVirtual: false,
      accessTier: blob.accessTier,
      metadata: blob.metadata,
      tags: blob.tags,
      leaseId: blob.lease.leaseId,
    });
    setState(res.state);
    notify(res.ok ? 'success' : 'error', res.ok ? 'Blob saved' : `${res.statusCode} ${res.errorCode ?? 'Error'}`, res.message);
  };

  const handleAppend = () => {
    const res = appendBlockToBlob(state, account.id, container.id, blob.id, appendLine);
    setState(res.state);
    if (res.ok) {
      setAppendLine('');
      notify('success', 'Block appended');
    } else {
      notify('error', res.errorCode ?? 'Error', res.message);
    }
  };

  const handleAddMeta = () => {
    if (!newMetaKey.trim()) return;
    setState((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) =>
        a.id === account.id
          ? {
              ...a,
              containers: a.containers.map((c) =>
                c.id === container.id
                  ? {
                      ...c,
                      blobs: c.blobs.map((b) =>
                        b.id === blob.id ? { ...b, metadata: { ...b.metadata, [newMetaKey.trim()]: newMetaVal.trim() } } : b
                      ),
                    }
                  : c
              ),
            }
          : a
      ),
    }));
    setNewMetaKey('');
    setNewMetaVal('');
  };

  const handleAddTag = () => {
    if (!newTagKey.trim()) return;
    setState((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) =>
        a.id === account.id
          ? {
              ...a,
              containers: a.containers.map((c) =>
                c.id === container.id
                  ? {
                      ...c,
                      blobs: c.blobs.map((b) =>
                        b.id === blob.id ? { ...b, tags: { ...b.tags, [newTagKey.trim()]: newTagVal.trim() } } : b
                      ),
                    }
                  : c
              ),
            }
          : a
      ),
    }));
    setNewTagKey('');
    setNewTagVal('');
  };

  const handleGenerateSas = () => {
    const res = generateSasToken(state, {
      accountId: account.id,
      sasType,
      containerName: container.name,
      blobName: blob.name,
      permissions: sasPerms,
      expiryDaysFromNow: sasExpiryDays,
      protocol: 'https',
      signingKey: sasType === 'Service' ? sasSigningKey : undefined,
    });
    setState(res.state);
    if (!res.ok) {
      notify('error', res.errorCode ?? 'SAS Error', res.message);
      return;
    }
    setGeneratedSasUrl(res.data!.fullUrl);
    notify('success', `${sasType} SAS generated for '${blob.name}'`);
  };

  const handleArchivePreviewBlocked = () => {
    setState((prev) => ({
      ...prev,
      observedEvents: { ...prev.observedEvents, sawArchive409: true },
    }));
  };

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label={`Blob inspector for ${blob.name}`}
      className="absolute top-0 right-0 bottom-0 w-full max-w-xl bg-white dark:bg-[#1B1E26] border-l border-[#E1DFDD] dark:border-[#2D323E] shadow-2xl z-40 flex flex-col"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#E1DFDD] dark:border-[#2D323E] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] text-[#605E5C] dark:text-slate-400 font-mono truncate">
            {account.name}/{container.name}
          </div>
          <h2 className="text-sm font-semibold font-mono text-[#201F1E] dark:text-white truncate">
            {blob.name}
          </h2>
        </div>
        <button
          type="button"
          aria-label="Close blob inspector"
          onClick={onClose}
          className="h-7 w-7 rounded hover:bg-[#F3F2F1] dark:hover:bg-[#252A36] flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="px-4 border-b border-[#E1DFDD] dark:border-[#2D323E] flex items-center gap-4 text-xs font-medium overflow-x-auto shrink-0">
        {(
          [
            ['overview', 'Overview'],
            ['versions', `Versions (${blob.versions.length})`],
            ['snapshots', `Snapshots (${blob.snapshots.length})`],
            ['metadata', 'Metadata & Tags'],
            ['preview', 'Edit / Preview'],
            ['sas', 'Generate SAS'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
              if (id === 'preview' && blob.accessTier === 'Archive') {
                handleArchivePreviewBlocked();
              }
              if (id === 'preview') {
                setEditContent(blob.content ?? '');
              }
            }}
            className={`py-2.5 border-b-2 whitespace-nowrap cursor-pointer ${
              tab === id
                ? 'border-[#0078D4] text-[#0078D4] dark:text-[#58A6FF] font-semibold'
                : 'border-transparent text-[#605E5C] dark:text-slate-400 hover:text-[#201F1E] dark:hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {tab === 'overview' && (
          <>
            {/* URL + Test button */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-[#605E5C] dark:text-slate-400">Blob URL</div>
              <div className="flex items-center gap-1.5">
                <input
                  readOnly
                  value={blobUrl}
                  aria-label="Blob URL"
                  className="flex-1 h-7 px-2 rounded font-mono text-[11px] bg-[#FAF9F8] dark:bg-[#232938] border border-[#D2D0CE] dark:border-[#343B4D]"
                />
                <button
                  type="button"
                  aria-label="Copy blob URL"
                  onClick={() => copy(blobUrl, 'Blob URL')}
                  className="h-7 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] hover:bg-[#F3F2F1] dark:hover:bg-[#252A36] cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => openUrlTester(blobUrl)}
                  className="h-7 px-2.5 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Globe className="w-3 h-3" />
                  <span>Test URL</span>
                </button>
              </div>
            </div>

            {/* Properties Grid */}
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-y border-[#EDEBE9] dark:border-[#2A303E] py-3">
              <div>
                <div className="text-[11px] text-[#605E5C] dark:text-slate-400">Blob Type</div>
                <div className="font-medium mt-0.5">{blob.blobType}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#605E5C] dark:text-slate-400">Size</div>
                <div className="font-mono tabular-nums mt-0.5">{formatBytesOrVirtual(blob)}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#605E5C] dark:text-slate-400">ETag</div>
                <div className="font-mono text-[11px] mt-0.5 truncate">{blob.etag}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#605E5C] dark:text-slate-400">Content-MD5</div>
                <div className="font-mono text-[11px] mt-0.5 truncate">{blob.contentMd5}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#605E5C] dark:text-slate-400">Created</div>
                <div className="font-mono text-[11px] mt-0.5">{new Date(blob.createdAt).toISOString().slice(0, 10)}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#605E5C] dark:text-slate-400">Last Modified</div>
                <div className="font-mono text-[11px] mt-0.5">{new Date(blob.lastModifiedAt).toISOString().slice(0, 10)}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#605E5C] dark:text-slate-400">Last Accessed</div>
                <div className="font-mono text-[11px] mt-0.5">{new Date(blob.lastAccessedAt).toISOString().slice(0, 10)}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#605E5C] dark:text-slate-400">Lease State</div>
                <div className="font-medium mt-0.5">{blob.lease.state}</div>
              </div>
            </div>

            {/* Access Tier & Archive Rehydration */}
            <div className="space-y-2.5 pb-3 border-b border-[#EDEBE9] dark:border-[#2A303E]">
              <div className="font-semibold text-[#201F1E] dark:text-white">
                Access Tier & Rehydration (Current: {blob.accessTier})
              </div>
              {blob.accessTier === 'Archive' ? (
                <div className="p-3 rounded border border-purple-300 dark:border-purple-800 bg-purple-50/70 dark:bg-purple-950/30 space-y-2.5">
                  <div className="text-purple-800 dark:text-purple-300 font-medium">
                    Blob is Offline in Archive Tier (409 BlobArchived on reads)
                  </div>
                  {blob.rehydration ? (
                    <div className="space-y-2">
                      <div className="text-[11px] font-mono">
                        Status: {blob.rehydration.status} · Priority: {blob.rehydration.priority}
                      </div>
                      <button
                        type="button"
                        onClick={handleCompleteRehydrate}
                        className="h-7 px-3 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                      >
                        Complete Rehydration Now
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label="Rehydrate target tier"
                        value={rehydrateTarget}
                        onChange={(e) => setRehydrateTarget(e.target.value as 'Hot' | 'Cool' | 'Cold')}
                        className="h-7 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                      >
                        <option value="Hot">To Hot</option>
                        <option value="Cool">To Cool</option>
                        <option value="Cold">To Cold</option>
                      </select>
                      <select
                        aria-label="Rehydrate priority"
                        value={rehydratePriority}
                        onChange={(e) => setRehydratePriority(e.target.value as 'Standard' | 'High')}
                        className="h-7 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                      >
                        <option value="High">High Priority (&lt;1 hr, $0.10/GB)</option>
                        <option value="Standard">Standard Priority (up to 15 hrs, $0.02/GB)</option>
                      </select>
                      <button
                        type="button"
                        onClick={handleStartRehydrate}
                        className="h-7 px-3 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold cursor-pointer"
                      >
                        Rehydrate
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Select new access tier"
                    value={targetTier}
                    onChange={(e) => setTargetTier(e.target.value as AccessTier)}
                    className="h-7 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                  >
                    <option value="Hot">Hot ($0.0184/GB)</option>
                    <option value="Cool">Cool ($0.010/GB · 30d min)</option>
                    <option value="Cold">Cold ($0.0036/GB · 90d min)</option>
                    <option value="Archive">Archive ($0.00099/GB · 180d min)</option>
                    <option value="Smart">Smart (Zone-redundant GPv2)</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleChangeTier}
                    className="h-7 px-3 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold cursor-pointer"
                  >
                    Change tier
                  </button>
                </div>
              )}
            </div>

            {/* Blob Leases */}
            <div className="space-y-2 pb-3 border-b border-[#EDEBE9] dark:border-[#2A303E]">
              <div className="font-semibold text-[#201F1E] dark:text-white">Blob Lease Lock</div>
              {blob.lease.state === 'leased' ? (
                <div className="space-y-2">
                  <div className="font-mono text-[11px] bg-[#FAF9F8] dark:bg-[#232938] p-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] flex items-center justify-between gap-2">
                    <span className="truncate">Lease ID: {blob.lease.leaseId}</span>
                    <button
                      type="button"
                      onClick={() => copy(blob.lease.leaseId ?? '', 'Lease ID')}
                      className="text-[#0078D4] dark:text-[#58A6FF] cursor-pointer"
                    >
                      Copy
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => handleLease('renew')} className="h-7 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] cursor-pointer">
                      Renew
                    </button>
                    <button type="button" onClick={() => handleLease('release')} className="h-7 px-2.5 rounded border border-[#0078D4] text-[#0078D4] dark:text-[#58A6FF] cursor-pointer">
                      Release Lease
                    </button>
                    <button type="button" onClick={() => handleLease('break')} className="h-7 px-2.5 rounded border border-red-300 text-red-600 dark:text-red-400 cursor-pointer">
                      Break Lease
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Lease duration"
                    value={leaseDuration}
                    onChange={(e) => setLeaseDuration(Number(e.target.value))}
                    className="h-7 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                  >
                    <option value={-1}>Infinite lease</option>
                    <option value={15}>15 seconds</option>
                    <option value={30}>30 seconds</option>
                    <option value={60}>60 seconds</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleLease('acquire')}
                    className="h-7 px-3 rounded border border-[#0078D4] text-[#0078D4] dark:text-[#58A6FF] font-medium cursor-pointer"
                  >
                    Acquire lease
                  </button>
                </div>
              )}
            </div>

            {/* Version-level Immutability */}
            <div className="space-y-2">
              <div className="font-semibold text-[#201F1E] dark:text-white flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                <span>Blob-Level Immutability (WORM)</span>
              </div>
              {blob.immutabilityPolicy && (
                <div className="text-[11px] text-red-600 dark:text-red-400">
                  Active: {blob.immutabilityPolicy.mode} · {blob.immutabilityPolicy.retentionDays} days (until{' '}
                  {new Date(blob.immutabilityPolicy.expiresAt).toISOString().slice(0, 10)})
                </div>
              )}
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  aria-label="Blob retention days"
                  value={blobWormDays}
                  onChange={(e) => setBlobWormDays(Number(e.target.value))}
                  className="w-20 h-7 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                />
                <select
                  aria-label="Blob WORM mode"
                  value={blobWormMode}
                  onChange={(e) => setBlobWormMode(e.target.value as 'Unlocked' | 'Locked')}
                  className="h-7 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                >
                  <option value="Unlocked">Unlocked</option>
                  <option value="Locked">Locked</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const r = setImmutabilityPolicy(state, account.id, container.id, blobWormDays, blobWormMode, blob.id);
                    setState(r.state);
                    notify(r.ok ? 'success' : 'error', r.ok ? 'WORM policy saved' : r.errorCode ?? 'Error', r.message);
                  }}
                  className="h-7 px-3 rounded border border-[#D2D0CE] dark:border-[#343B4D] hover:bg-[#F3F2F1] dark:hover:bg-[#252A36] cursor-pointer"
                >
                  Apply to blob
                </button>
              </div>
            </div>
          </>
        )}

        {tab === 'versions' && (
          <div className="space-y-3">
            <div className="text-[#605E5C] dark:text-slate-400">
              Account Blob Versioning is <strong>{account.versioningEnabled ? 'Enabled' : 'Disabled'}</strong>. Current Version ID:{' '}
              <span className="font-mono">{blob.versionId}</span>
            </div>
            {blob.versions.length === 0 ? (
              <div className="p-6 text-center border border-[#EDEBE9] dark:border-[#2A303E] rounded text-[#605E5C] dark:text-slate-400">
                No previous versions recorded yet. Overwrite this blob while Versioning is enabled to capture prior versions.
              </div>
            ) : (
              <div className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E] border border-[#EDEBE9] dark:border-[#2A303E] rounded">
                {blob.versions.map((v) => (
                  <div key={v.versionId} className="p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-[11px] font-medium truncate">{v.versionId}</div>
                      <div className="text-[11px] text-[#605E5C] dark:text-slate-400">
                        {v.accessTier} · {v.etag} · {v.content ? `${v.content.slice(0, 48)}...` : `${v.sizeBytes} B`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const r = restoreBlobVersion(state, account.id, container.id, blob.id, v.versionId);
                        setState(r.state);
                        notify(r.ok ? 'success' : 'error', 'Version restored', r.message);
                      }}
                      className="h-7 px-2.5 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-medium shrink-0 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Make Current Version</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'snapshots' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[#605E5C] dark:text-slate-400">
                Read-only point-in-time copies of this blob.
              </span>
              <button
                type="button"
                onClick={() => {
                  const r = createSnapshot(state, account.id, container.id, blob.id);
                  setState(r.state);
                  notify(r.ok ? 'success' : 'error', 'Snapshot created', r.message);
                }}
                className="h-7 px-3 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create snapshot</span>
              </button>
            </div>
            {blob.snapshots.length === 0 ? (
              <div className="p-6 text-center border border-[#EDEBE9] dark:border-[#2A303E] rounded text-[#605E5C] dark:text-slate-400">
                No snapshots created yet.
              </div>
            ) : (
              <div className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E] border border-[#EDEBE9] dark:border-[#2A303E] rounded">
                {blob.snapshots.map((s) => (
                  <div key={s.snapshotId} className="p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-[11px] font-medium truncate">{s.snapshotId}</div>
                      <div className="text-[11px] text-[#605E5C] dark:text-slate-400">
                        ETag: {s.etag} · {s.content === blob.content ? 'Matches base blob' : 'Differs from base blob'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const r = promoteSnapshot(state, account.id, container.id, blob.id, s.snapshotId);
                        setState(r.state);
                        notify(r.ok ? 'success' : 'error', 'Snapshot promoted', r.message);
                      }}
                      className="h-7 px-2.5 rounded border border-[#0078D4] text-[#0078D4] dark:text-[#58A6FF] font-medium shrink-0 cursor-pointer"
                    >
                      Promote Snapshot
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'metadata' && (
          <div className="space-y-5">
            {blob.accessTier === 'Archive' && (
              <div className="p-2.5 rounded border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/30 text-sky-800 dark:text-sky-300 text-[11px]">
                Azure rule: Even while this blob is offline in Archive tier, its Metadata and Blob Index Tags remain fully readable!
              </div>
            )}

            <div className="space-y-2">
              <div className="font-semibold">Metadata (x-ms-meta-*)</div>
              <div className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E] border border-[#EDEBE9] dark:border-[#2A303E] rounded">
                {Object.keys(blob.metadata).length === 0 ? (
                  <div className="p-3 text-[#605E5C] dark:text-slate-400">No metadata entries.</div>
                ) : (
                  Object.entries(blob.metadata).map(([k, v]) => (
                    <div key={k} className="px-3 py-2 flex justify-between font-mono text-[11px]">
                      <span className="font-semibold">{k}</span>
                      <span>{v}</span>
                    </div>
                  ))
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Key"
                  value={newMetaKey}
                  onChange={(e) => setNewMetaKey(e.target.value)}
                  className="flex-1 h-7 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                />
                <input
                  type="text"
                  placeholder="Value"
                  value={newMetaVal}
                  onChange={(e) => setNewMetaVal(e.target.value)}
                  className="flex-1 h-7 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                />
                <button type="button" onClick={handleAddMeta} className="h-7 px-3 rounded bg-[#0078D4] text-white font-medium cursor-pointer">
                  Add
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-semibold">Blob Index Tags (Queryable via Tag Query Bar)</div>
              <div className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E] border border-[#EDEBE9] dark:border-[#2A303E] rounded">
                {Object.keys(blob.tags).length === 0 ? (
                  <div className="p-3 text-[#605E5C] dark:text-slate-400">No index tags set.</div>
                ) : (
                  Object.entries(blob.tags).map(([k, v]) => (
                    <div key={k} className="px-3 py-2 flex justify-between font-mono text-[11px]">
                      <span className="font-semibold text-[#0078D4] dark:text-[#58A6FF]">{k}</span>
                      <span>{v}</span>
                    </div>
                  ))
                )}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Tag key (e.g. Department)"
                  value={newTagKey}
                  onChange={(e) => setNewTagKey(e.target.value)}
                  className="flex-1 h-7 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                />
                <input
                  type="text"
                  placeholder="Tag value (e.g. Finance)"
                  value={newTagVal}
                  onChange={(e) => setNewTagVal(e.target.value)}
                  className="flex-1 h-7 px-2 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                />
                <button type="button" onClick={handleAddTag} className="h-7 px-3 rounded bg-[#0078D4] text-white font-medium cursor-pointer">
                  Add
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'preview' && (
          <div className="space-y-3">
            {blob.accessTier === 'Archive' ? (
              <div className="p-4 rounded border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-red-700 dark:text-red-400">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>409 BlobArchived: This operation is not permitted on an archived blob.</span>
                </div>
                <p className="text-red-700/90 dark:text-red-300">
                  Archived blobs are stored offline and cannot be read, downloaded, or overwritten until rehydrated back to Hot, Cool, or Cold tier. Switch to the Overview tab to start Rehydration.
                </p>
              </div>
            ) : blob.isVirtual ? (
              <div className="p-5 rounded border border-[#E1DFDD] dark:border-[#2D323E] bg-[#FAF9F8] dark:bg-[#232938] text-center space-y-1.5">
                <div className="font-mono font-semibold text-[#201F1E] dark:text-white">
                  Simulated Virtual Blob — {formatBytesOrVirtual(blob)}
                </div>
                <p className="text-[#605E5C] dark:text-slate-400">
                  Zero browser RAM used. Virtual blobs participate fully in Cost Estimation, Lifecycle Management, Early Deletion fees, and SAS/RBAC tests.
                </p>
              </div>
            ) : blob.content?.startsWith('data:image/') ? (
              <div className="border border-[#E1DFDD] dark:border-[#2D323E] rounded p-3 flex justify-center bg-[#FAF9F8] dark:bg-[#232938]">
                <img src={blob.content} alt={blob.name} className="max-h-72 object-contain" />
              </div>
            ) : blob.blobType === 'AppendBlob' ? (
              <div className="space-y-3">
                <div className="text-[11px] text-[#605E5C] dark:text-slate-400">
                  Append Blobs disallow arbitrary overwrite. Use Append Block below to add timestamped log lines.
                </div>
                <pre className="p-3 rounded font-mono text-[11px] bg-[#FAF9F8] dark:bg-[#111318] border border-[#E1DFDD] dark:border-[#2D323E] max-h-60 overflow-auto whitespace-pre-wrap">
                  {blob.content || '(empty log)'}
                </pre>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={appendLine}
                    onChange={(e) => setAppendLine(e.target.value)}
                    placeholder="Enter log line to append..."
                    className="flex-1 h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                  />
                  <button
                    type="button"
                    onClick={handleAppend}
                    className="h-8 px-3.5 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold cursor-pointer"
                  >
                    Append Block
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <textarea
                  rows={10}
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  className="w-full p-3 rounded font-mono text-[11px] border border-[#D2D0CE] dark:border-[#343B4D] bg-[#FAF9F8] dark:bg-[#111318]"
                />
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  className="h-8 px-3.5 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save & Overwrite Blob</span>
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 'sas' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="insp-sas-type" className="block font-medium mb-1">
                  Signing method
                </label>
                <select
                  id="insp-sas-type"
                  value={sasType}
                  onChange={(e) => setSasType(e.target.value as 'Service' | 'UserDelegation')}
                  className="w-full h-8 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                >
                  <option value="Service">Account Key (Service SAS)</option>
                  <option value="UserDelegation">User Delegation Key (Entra ID)</option>
                </select>
              </div>
              {sasType === 'Service' && (
                <div>
                  <label htmlFor="insp-sas-key" className="block font-medium mb-1">
                    Signing key
                  </label>
                  <select
                    id="insp-sas-key"
                    value={sasSigningKey}
                    onChange={(e) => setSasSigningKey(e.target.value as 'key1' | 'key2')}
                    className="w-full h-8 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                  >
                    <option value="key1">key1 (v{account.accessKeys.key1.version})</option>
                    <option value="key2">key2 (v{account.accessKeys.key2.version})</option>
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="insp-sas-perms" className="block font-medium mb-1">
                  Permissions (r, a, c, w, d)
                </label>
                <input
                  id="insp-sas-perms"
                  type="text"
                  value={sasPerms}
                  onChange={(e) => setSasPerms(e.target.value)}
                  className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                />
              </div>
              <div>
                <label htmlFor="insp-sas-exp" className="block font-medium mb-1">
                  Expires in (days)
                </label>
                <input
                  id="insp-sas-exp"
                  type="number"
                  min={1}
                  value={sasExpiryDays}
                  onChange={(e) => setSasExpiryDays(Number(e.target.value))}
                  className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleGenerateSas}
              className="h-8 px-4 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Generate Blob SAS URL</span>
            </button>

            {generatedSasUrl && (
              <div className="p-3 rounded border border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-2">
                <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                  <Check className="w-3.5 h-3.5" />
                  <span>SAS URL Ready</span>
                </div>
                <textarea
                  readOnly
                  rows={3}
                  value={generatedSasUrl}
                  className="w-full p-2 rounded font-mono text-[11px] bg-white dark:bg-[#111318] border border-[#D2D0CE] dark:border-[#343B4D]"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => copy(generatedSasUrl, 'SAS URL')}
                    className="h-7 px-3 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938] cursor-pointer"
                  >
                    Copy URL
                  </button>
                  <button
                    type="button"
                    onClick={() => openUrlTester(generatedSasUrl)}
                    className="h-7 px-3 rounded bg-[#0078D4] text-white font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Open in REST / URL Tester</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
