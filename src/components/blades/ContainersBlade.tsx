import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  FileText,
  Folder,
  FolderOpen,
  Globe,
  Lock,
  Plus,
  RotateCcw,
  Shield,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useSandbox } from '../../context/SandboxContext';
import { AccessTier, BlobType, PublicAccessLevel } from '../../types/azure';
import { evaluateRbacPermission, formatBytesOrVirtual, validateContainerName } from '../../engine/azureRules';
import {
  appendBlockToBlob,
  createContainer,
  deleteBlob,
  deleteImmutabilityPolicy,
  setContainerPublicAccess,
  setImmutabilityPolicy,
  undeleteBlob,
  uploadBlob,
} from '../../engine/sandboxMutations';
import { BlobInspectorDrawer } from './BlobInspectorDrawer';

export function ContainersBlade() {
  const {
    state,
    setState,
    selectedAccount,
    selectedContainerId,
    setSelectedContainerId,
    selectedBlobId,
    setSelectedBlobId,
    openUrlTester,
    notify,
  } = useSandbox();

  const [showCreateContainer, setShowCreateContainer] = useState(false);
  const [newContainerName, setNewContainerName] = useState('');
  const [newContainerAccess, setNewContainerAccess] = useState<PublicAccessLevel>('Private');
  const [containerErr, setContainerErr] = useState<string | null>(null);

  const [showDeletedBlobs, setShowDeletedBlobs] = useState(false);
  const [folderPrefix, setFolderPrefix] = useState('');
  const [blobFilter, setBlobFilter] = useState('');

  // Upload Blob Modal state
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadMode, setUploadMode] = useState<'file' | 'virtual'>('file');
  const [blobName, setBlobName] = useState('');
  const [blobFolderPrefix, setBlobFolderPrefix] = useState('');
  const [blobType, setBlobType] = useState<BlobType>('BlockBlob');
  const [blobTier, setBlobTier] = useState<AccessTier>('Hot');
  const [blobTextContent, setBlobTextContent] = useState('');
  const [blobContentType, setBlobContentType] = useState('text/plain');
  const [virtualSizeGB, setVirtualSizeGB] = useState<number>(10);
  const [metadataText, setMetadataText] = useState('owner=platform');
  const [tagsText, setTagsText] = useState('Project=Alpha,Confidential=False');
  const [uploadErr, setUploadErr] = useState<string | null>(null);

  // Access Level & Immutability modal for a container
  const [aclModalContainerId, setAclModalContainerId] = useState<string | null>(null);
  const [aclDraft, setAclDraft] = useState<PublicAccessLevel>('Private');
  const [immModalContainerId, setImmModalContainerId] = useState<string | null>(null);
  const [immDays, setImmDays] = useState(30);
  const [immMode, setImmMode] = useState<'Unlocked' | 'Locked'>('Unlocked');
  const [legalHoldInput, setLegalHoldInput] = useState('');

  if (!selectedAccount) return null;

  const activeContainers = selectedAccount.containers.filter((c) => !c.isDeleted);
  const selectedContainer = activeContainers.find((c) => c.id === selectedContainerId) ?? null;

  // Check list RBAC when inside a container
  const listRbac = selectedContainer
    ? evaluateRbacPermission(state.actingRole, 'list_blobs', {
        accountAllowsAnonymous: selectedAccount.allowBlobPublicAccess,
        containerPublicAccess: selectedContainer.publicAccess,
      })
    : { allowed: true, statusCode: 200, reason: '' };

  const visibleBlobs = useMemo(() => {
    if (!selectedContainer) return [];
    const list = selectedContainer.blobs.filter((b) => (showDeletedBlobs ? true : !b.isDeleted));
    const q = blobFilter.trim().toLowerCase();
    return list.filter((b) => {
      if (folderPrefix && !b.name.startsWith(folderPrefix)) return false;
      if (q && !b.name.toLowerCase().includes(q) && !b.accessTier.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [selectedContainer, showDeletedBlobs, folderPrefix, blobFilter]);

  // Extract immediate child folders under current folderPrefix
  const childFolders = useMemo(() => {
    const folders = new Set<string>();
    for (const b of visibleBlobs) {
      const rel = folderPrefix ? b.name.slice(folderPrefix.length) : b.name;
      const slash = rel.indexOf('/');
      if (slash > 0) {
        folders.add(rel.slice(0, slash + 1));
      }
    }
    return Array.from(folders).sort();
  }, [visibleBlobs, folderPrefix]);

  const directBlobs = useMemo(() => {
    if (!folderPrefix && childFolders.length === 0) return visibleBlobs;
    // Show blobs directly inside current folderPrefix (or all when searching)
    if (blobFilter.trim()) return visibleBlobs;
    return visibleBlobs.filter((b) => {
      const rel = folderPrefix ? b.name.slice(folderPrefix.length) : b.name;
      return !rel.includes('/');
    });
  }, [visibleBlobs, folderPrefix, childFolders, blobFilter]);

  const parseKeyValuePairs = (raw: string): Record<string, string> => {
    const out: Record<string, string> = {};
    raw
      .split(/[,\n]/)
      .map((p) => p.trim())
      .filter(Boolean)
      .forEach((pair) => {
        const idx = pair.indexOf('=');
        if (idx > 0) {
          const k = pair.slice(0, idx).trim();
          const v = pair.slice(idx + 1).trim();
          if (k) out[k] = v;
        }
      });
    return out;
  };

  const handleCreateContainer = (e: React.FormEvent) => {
    e.preventDefault();
    setContainerErr(null);
    const res = createContainer(state, selectedAccount.id, newContainerName.trim(), newContainerAccess);
    setState(res.state);
    if (!res.ok) {
      setContainerErr(res.message);
      notify('error', res.errorCode ?? 'Container creation failed', res.message);
      return;
    }
    setNewContainerName('');
    setNewContainerAccess('Private');
    setShowCreateContainer(false);
    notify('success', `Container '${res.data!.name}' created`);
  };

  const handleRealFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBlobName(file.name);
    setBlobContentType(file.type || 'text/plain');
    const reader = new FileReader();
    if (file.type.startsWith('image/')) {
      reader.onload = () => setBlobTextContent(String(reader.result ?? ''));
      reader.readAsDataURL(file);
    } else {
      reader.onload = () => setBlobTextContent(String(reader.result ?? ''));
      reader.readAsText(file);
    }
  };

  const handleUploadSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContainer) return;
    setUploadErr(null);
    const prefix = blobFolderPrefix.trim()
      ? blobFolderPrefix.trim().replace(/^\/+|\/+$/g, '') + '/'
      : '';
    const finalName = prefix + blobName.trim().replace(/^\/+/, '');

    const res = uploadBlob(state, {
      accountId: selectedAccount.id,
      containerId: selectedContainer.id,
      name: finalName,
      blobType,
      contentType: blobContentType,
      content: uploadMode === 'file' ? blobTextContent : undefined,
      isVirtual: uploadMode === 'virtual',
      virtualSizeGB: uploadMode === 'virtual' ? virtualSizeGB : undefined,
      accessTier: blobTier,
      metadata: parseKeyValuePairs(metadataText),
      tags: parseKeyValuePairs(tagsText),
    });

    setState(res.state);
    if (!res.ok) {
      setUploadErr(res.message);
      notify('error', `${res.statusCode} ${res.errorCode ?? 'Upload failed'}`, res.message);
      return;
    }

    setShowUploadModal(false);
    setBlobName('');
    setBlobTextContent('');
    setUploadErr(null);
    notify('success', res.message);
  };

  const handleQuickDelete = (blobId: string, name: string) => {
    if (!selectedContainer) return;
    const res = deleteBlob(state, selectedAccount.id, selectedContainer.id, blobId);
    setState(res.state);
    if (!res.ok) {
      notify('error', `${res.statusCode} ${res.errorCode ?? 'Delete blocked'}`, res.message);
      return;
    }
    if (selectedBlobId === blobId) setSelectedBlobId(null);
    notify('info', res.message, `Blob: ${name}`);
  };

  const handleUndelete = (blobId: string) => {
    if (!selectedContainer) return;
    const res = undeleteBlob(state, selectedAccount.id, selectedContainer.id, blobId);
    setState(res.state);
    if (!res.ok) {
      notify('error', 'Undelete failed', res.message);
      return;
    }
    notify('success', res.message);
  };

  const handleQuickAppend = (blobId: string) => {
    if (!selectedContainer) return;
    const res = appendBlockToBlob(
      state,
      selectedAccount.id,
      selectedContainer.id,
      blobId,
      `INFO Event appended from Portal Explorer (actor=${state.actingRole})`
    );
    setState(res.state);
    if (!res.ok) {
      notify('error', res.errorCode ?? 'Append failed', res.message);
      return;
    }
    notify('success', res.message);
  };

  const handleSaveAcl = () => {
    if (!aclModalContainerId) return;
    const res = setContainerPublicAccess(state, selectedAccount.id, aclModalContainerId, aclDraft);
    setState(res.state);
    if (!res.ok) {
      notify('error', `${res.statusCode} ${res.errorCode ?? 'Error'}`, res.message);
      return;
    }
    setAclModalContainerId(null);
    notify('success', res.message);
  };

  const handleSaveImmutability = (e: React.FormEvent) => {
    e.preventDefault();
    if (!immModalContainerId) return;
    const res = setImmutabilityPolicy(state, selectedAccount.id, immModalContainerId, immDays, immMode);
    setState(res.state);
    if (!res.ok) {
      notify('error', `${res.statusCode} ${res.errorCode ?? 'WORM Policy Error'}`, res.message);
      return;
    }
    notify('success', res.message);
  };

  const handleAddContainerLegalHold = (containerId: string) => {
    const tag = legalHoldInput.trim();
    if (!tag) return;
    setState((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) =>
        a.id === selectedAccount.id
          ? {
              ...a,
              containers: a.containers.map((c) =>
                c.id === containerId && !c.legalHoldTags.includes(tag)
                  ? { ...c, legalHoldTags: [...c.legalHoldTags, tag] }
                  : c
              ),
            }
          : a
      ),
    }));
    setLegalHoldInput('');
    notify('info', `Added Legal Hold tag '${tag}'`);
  };

  const handleRemoveContainerLegalHold = (containerId: string, tag: string) => {
    setState((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) =>
        a.id === selectedAccount.id
          ? {
              ...a,
              containers: a.containers.map((c) =>
                c.id === containerId ? { ...c, legalHoldTags: c.legalHoldTags.filter((t) => t !== tag) } : c
              ),
            }
          : a
      ),
    }));
  };

  const nameCheck = validateContainerName(
    newContainerName,
    activeContainers.map((c) => c.name)
  );

  // CONTAINER LIST VIEW
  if (!selectedContainer) {
    return (
      <div className="p-6 max-w-6xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E1DFDD] dark:border-[#2D323E]">
          <div>
            <h1 className="text-lg font-semibold text-[#201F1E] dark:text-white">
              Containers — <span className="font-mono">{selectedAccount.name}</span>
            </h1>
            <p className="text-xs text-[#605E5C] dark:text-slate-400">
              Account anonymous access:{' '}
              <strong className="text-[#201F1E] dark:text-slate-200">
                {selectedAccount.allowBlobPublicAccess ? 'Enabled' : 'Disabled'}
              </strong>
              {' · '}
              {selectedAccount.hierarchicalNamespace
                ? 'ADLS Gen2 Hierarchical Namespace active'
                : 'Flat namespace (virtual folders)'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setContainerErr(null);
              setShowCreateContainer(true);
            }}
            className="h-8 px-3.5 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add container</span>
          </button>
        </div>

        <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded overflow-hidden">
          {activeContainers.length === 0 ? (
            <div className="p-10 text-center space-y-2.5 text-xs">
              <Folder className="w-8 h-8 text-[#A19F9D] mx-auto" />
              <div className="font-medium text-[#201F1E] dark:text-slate-200">No containers yet</div>
              <p className="text-[#605E5C] dark:text-slate-400">
                Create a container to start uploading Block, Append, or Page blobs.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E1DFDD] dark:border-[#2D323E] bg-[#FAF9F8] dark:bg-[#212530] text-[#605E5C] dark:text-slate-400 font-semibold">
                    <th className="py-2.5 px-4">Name</th>
                    <th className="py-2.5 px-3">Public access level</th>
                    <th className="py-2.5 px-3">Immutability (WORM)</th>
                    <th className="py-2.5 px-3">Legal hold</th>
                    <th className="py-2.5 px-3 text-right">Blobs</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E]">
                  {activeContainers.map((cnt) => {
                    const activeCount = cnt.blobs.filter((b) => !b.isDeleted).length;
                    const delCount = cnt.blobs.filter((b) => b.isDeleted).length;
                    return (
                      <tr key={cnt.id} className="hover:bg-[#F3F2F1] dark:hover:bg-[#232938]">
                        <td className="py-2.5 px-4">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedContainerId(cnt.id);
                              setFolderPrefix('');
                              setSelectedBlobId(null);
                            }}
                            className="font-mono font-semibold text-[#0078D4] dark:text-[#58A6FF] hover:underline flex items-center gap-2 cursor-pointer"
                          >
                            <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                            <span>{cnt.name}</span>
                          </button>
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`font-medium ${
                              cnt.publicAccess === 'Private'
                                ? 'text-[#323130] dark:text-slate-300'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {cnt.publicAccess}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          {cnt.immutabilityPolicy ? (
                            <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400 font-medium">
                              <Lock className="w-3 h-3" />
                              {cnt.immutabilityPolicy.mode} · {cnt.immutabilityPolicy.retentionDays}d
                            </span>
                          ) : (
                            <span className="text-[#605E5C] dark:text-slate-400">None</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px]">
                          {cnt.legalHoldTags.length > 0 ? cnt.legalHoldTags.join(', ') : 'None'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {activeCount}
                          {delCount > 0 ? ` (+${delCount} del)` : ''}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => {
                              setAclModalContainerId(cnt.id);
                              setAclDraft(cnt.publicAccess);
                            }}
                            className="text-[#0078D4] dark:text-[#58A6FF] hover:underline font-medium cursor-pointer"
                          >
                            Access level
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setImmModalContainerId(cnt.id);
                              setImmDays(cnt.immutabilityPolicy?.retentionDays ?? 30);
                              setImmMode(cnt.immutabilityPolicy?.mode ?? 'Unlocked');
                            }}
                            className="text-[#0078D4] dark:text-[#58A6FF] hover:underline font-medium cursor-pointer"
                          >
                            Access policy (WORM)
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Create Container Modal */}
        {showCreateContainer && (
          <div role="dialog" aria-modal="true" aria-label="New container" className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
            <form
              onSubmit={handleCreateContainer}
              className="w-full max-w-md bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded shadow-xl p-5 space-y-4 text-xs"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#201F1E] dark:text-white">New container</h2>
                <button type="button" aria-label="Close" onClick={() => setShowCreateContainer(false)} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              {containerErr && (
                <div className="p-2.5 rounded border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300">
                  {containerErr}
                </div>
              )}
              <div>
                <label htmlFor="new-cnt-name" className="block font-medium mb-1">
                  Container name <span className="text-red-600">*</span>
                </label>
                <input
                  id="new-cnt-name"
                  type="text"
                  value={newContainerName}
                  onChange={(e) => setNewContainerName(e.target.value)}
                  placeholder="e.g. public-assets or compliance"
                  className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                />
                {newContainerName && !nameCheck.valid && (
                  <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">{nameCheck.error}</p>
                )}
              </div>
              <div>
                <label htmlFor="new-cnt-access" className="block font-medium mb-1">
                  Anonymous access level
                </label>
                <select
                  id="new-cnt-access"
                  value={newContainerAccess}
                  onChange={(e) => setNewContainerAccess(e.target.value as PublicAccessLevel)}
                  className="w-full h-8 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                >
                  <option value="Private">Private (no anonymous access)</option>
                  <option value="Blob">Blob (anonymous read access for blobs only)</option>
                  <option value="Container">Container (anonymous read access for containers and blobs)</option>
                </select>
                {!selectedAccount.allowBlobPublicAccess && newContainerAccess !== 'Private' && (
                  <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                    Account-level "Allow Blob anonymous access" is Disabled. Submitting will trigger real Azure 409 PublicAccessNotPermitted!
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateContainer(false)}
                  className="h-8 px-3 rounded border border-[#D2D0CE] dark:border-[#343B4D] cursor-pointer"
                >
                  Cancel
                </button>
                <button type="submit" className="h-8 px-4 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold cursor-pointer">
                  Create
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Change Anonymous Access Level Modal */}
        {aclModalContainerId && (
          <div role="dialog" aria-modal="true" aria-label="Change anonymous access level" className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded shadow-xl p-5 space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Change anonymous access level</h2>
                <button type="button" aria-label="Close" onClick={() => setAclModalContainerId(null)} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div>
                <label htmlFor="edit-cnt-acl" className="block font-medium mb-1">
                  Anonymous access level
                </label>
                <select
                  id="edit-cnt-acl"
                  value={aclDraft}
                  onChange={(e) => setAclDraft(e.target.value as PublicAccessLevel)}
                  className="w-full h-8 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                >
                  <option value="Private">Private (no anonymous access)</option>
                  <option value="Blob">Blob (anonymous read access for blobs only)</option>
                  <option value="Container">Container (anonymous read access for containers and blobs)</option>
                </select>
                {!selectedAccount.allowBlobPublicAccess && (
                  <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-400">
                    Account-level anonymous access is currently Disabled (enable in Settings → Configuration to allow Blob/Container access).
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAclModalContainerId(null)} className="h-8 px-3 rounded border border-[#D2D0CE] dark:border-[#343B4D] cursor-pointer">
                  Cancel
                </button>
                <button type="button" onClick={handleSaveAcl} className="h-8 px-4 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold cursor-pointer">
                  OK
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Container Immutability (WORM) & Legal Hold Modal */}
        {immModalContainerId && (() => {
          const targetCnt = activeContainers.find((c) => c.id === immModalContainerId);
          if (!targetCnt) return null;
          const isLocked = targetCnt.immutabilityPolicy?.mode === 'Locked';
          return (
            <div role="dialog" aria-modal="true" aria-label="Container immutability and legal hold" className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
              <div className="w-full max-w-lg bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded shadow-xl p-5 space-y-4 text-xs">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold">
                    Immutability & Legal Hold — <span className="font-mono">{targetCnt.name}</span>
                  </h2>
                  <button type="button" aria-label="Close" onClick={() => setImmModalContainerId(null)} className="cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleSaveImmutability} className="space-y-3 pb-4 border-b border-[#EDEBE9] dark:border-[#2A303E]">
                  <div className="font-semibold text-[#201F1E] dark:text-white">Time-Based Retention Policy (WORM)</div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="imm-days" className="block mb-1 text-[#605E5C] dark:text-slate-400">
                        Retention interval (days)
                      </label>
                      <input
                        id="imm-days"
                        type="number"
                        min={1}
                        max={146000}
                        value={immDays}
                        onChange={(e) => setImmDays(Number(e.target.value))}
                        className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                      />
                    </div>
                    <div>
                      <label htmlFor="imm-mode" className="block mb-1 text-[#605E5C] dark:text-slate-400">
                        Policy state
                      </label>
                      <select
                        id="imm-mode"
                        value={immMode}
                        onChange={(e) => setImmMode(e.target.value as 'Unlocked' | 'Locked')}
                        className="w-full h-8 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                      >
                        <option value="Unlocked">Unlocked (test mode)</option>
                        <option value="Locked">Locked (permanent WORM — can only extend)</option>
                      </select>
                    </div>
                  </div>
                  {isLocked && (
                    <p className="text-[11px] text-red-600 dark:text-red-400">
                      This policy is LOCKED at {targetCnt.immutabilityPolicy?.retentionDays} days. You may only extend retention; shortening or deleting will fail with 400 ImmutabilityPolicyLocked.
                    </p>
                  )}
                  <div className="flex items-center gap-2">
                    <button type="submit" className="h-8 px-3.5 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold cursor-pointer">
                      Save retention policy
                    </button>
                    {targetCnt.immutabilityPolicy && (
                      <button
                        type="button"
                        onClick={() => {
                          const r = deleteImmutabilityPolicy(state, selectedAccount.id, targetCnt.id);
                          setState(r.state);
                          notify(r.ok ? 'info' : 'error', r.ok ? 'Policy deleted' : r.errorCode ?? 'Blocked', r.message);
                        }}
                        className="h-8 px-3 rounded border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                      >
                        Delete policy
                      </button>
                    )}
                  </div>
                </form>

                <div className="space-y-2.5">
                  <div className="font-semibold text-[#201F1E] dark:text-white">Legal Hold Tags</div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={legalHoldInput}
                      onChange={(e) => setLegalHoldInput(e.target.value)}
                      placeholder="e.g. litigation2026"
                      className="flex-1 h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddContainerLegalHold(targetCnt.id)}
                      className="h-8 px-3 rounded border border-[#0078D4] text-[#0078D4] dark:text-[#58A6FF] font-medium cursor-pointer"
                    >
                      Add tag
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {targetCnt.legalHoldTags.length === 0 ? (
                      <span className="text-[#605E5C] dark:text-slate-400">No legal hold tags set.</span>
                    ) : (
                      targetCnt.legalHoldTags.map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 border border-[#D2D0CE] dark:border-[#343B4D] rounded font-mono text-[11px]"
                        >
                          {tag}
                          <button
                            type="button"
                            aria-label={`Remove legal hold ${tag}`}
                            onClick={() => handleRemoveContainerLegalHold(targetCnt.id, tag)}
                            className="text-red-600 hover:text-red-800 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    );
  }

  // INTERACTIVE BLOB EXPLORER INSIDE A SELECTED CONTAINER
  return (
    <div className="p-6 max-w-6xl space-y-4">
      {/* Breadcrumb & Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E1DFDD] dark:border-[#2D323E]">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              setSelectedContainerId(null);
              setSelectedBlobId(null);
            }}
            className="h-7 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] hover:bg-[#F3F2F1] dark:hover:bg-[#252A36] flex items-center gap-1 text-xs cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Containers</span>
          </button>
          <span className="text-[#A19F9D]">/</span>
          <h1 className="text-base font-semibold font-mono text-[#201F1E] dark:text-white truncate">
            {selectedContainer.name}
          </h1>
          <span className="text-xs text-[#605E5C] dark:text-slate-400">
            · {selectedContainer.publicAccess}
            {selectedContainer.immutabilityPolicy
              ? ` · WORM ${selectedContainer.immutabilityPolicy.mode} (${selectedContainer.immutabilityPolicy.retentionDays}d)`
              : ''}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setBlobTier(selectedAccount.defaultAccessTier);
              setBlobFolderPrefix(folderPrefix);
              setUploadErr(null);
              setShowUploadModal(true);
            }}
            className="h-8 px-3.5 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload / Create Blob</span>
          </button>

          <button
            type="button"
            onClick={() =>
              openUrlTester(`https://${selectedAccount.name}.blob.core.windows.net/${selectedContainer.name}`)
            }
            className="h-8 px-3 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white hover:bg-[#F3F2F1] dark:bg-[#1B1E26] dark:hover:bg-[#252A36] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-[#0078D4] dark:text-[#58A6FF]" />
            <span>Test Container URL</span>
          </button>
        </div>
      </div>

      {/* RBAC Data Plane Warning Banner if List is Denied */}
      {!listRbac.allowed ? (
        <div className="p-5 rounded border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 space-y-2 text-xs">
          <div className="flex items-center gap-2 font-semibold text-red-700 dark:text-red-400">
            <Shield className="w-4 h-4 shrink-0" />
            <span>
              {listRbac.statusCode} {listRbac.errorCode} — Entra ID Data Plane Authorization Failed
            </span>
          </div>
          <p className="text-red-700/90 dark:text-red-300">{listRbac.reason}</p>
          <p className="text-[#605E5C] dark:text-slate-400">
            Active identity: <strong>{state.actingRole}</strong>. Switch to a Data Plane role (Storage Blob Data Reader/Contributor/Owner) in the top bar or test direct blob URLs via SAS in the REST / URL Tester.
          </p>
          {state.actingRole === 'Azure Contributor' && !state.observedEvents.sawContributorDataDenied && (
            <button
              type="button"
              onClick={() =>
                setState((prev) => ({
                  ...prev,
                  observedEvents: { ...prev.observedEvents, sawContributorDataDenied: true },
                }))
              }
              className="mt-1 h-7 px-3 rounded bg-red-700 text-white font-medium cursor-pointer"
            >
              Acknowledge 403 for Lab 7 Verification
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Filter & Directory Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <input
                type="text"
                value={blobFilter}
                onChange={(e) => setBlobFilter(e.target.value)}
                placeholder="Filter blobs by name or tier..."
                aria-label="Filter blobs"
                className="h-7 w-60 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#1B1E26]"
              />
              {folderPrefix && (
                <div className="flex items-center gap-1 font-mono text-[11px] text-[#0078D4] dark:text-[#58A6FF]">
                  <button
                    type="button"
                    onClick={() => setFolderPrefix('')}
                    className="hover:underline cursor-pointer"
                  >
                    root
                  </button>
                  {folderPrefix
                    .split('/')
                    .filter(Boolean)
                    .map((seg, i, arr) => {
                      const pathUpTo = arr.slice(0, i + 1).join('/') + '/';
                      return (
                        <React.Fragment key={pathUpTo}>
                          <span className="text-[#A19F9D]">/</span>
                          <button
                            type="button"
                            onClick={() => setFolderPrefix(pathUpTo)}
                            className="hover:underline cursor-pointer"
                          >
                            {seg}
                          </button>
                        </React.Fragment>
                      );
                    })}
                </div>
              )}
            </div>

            <label className="flex items-center gap-2 cursor-pointer text-[#323130] dark:text-slate-300">
              <input
                type="checkbox"
                checked={showDeletedBlobs}
                onChange={(e) => setShowDeletedBlobs(e.target.checked)}
                className="accent-[#0078D4]"
              />
              <span>Show deleted blobs</span>
            </label>
          </div>

          {/* Blob Table */}
          <div className="bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E1DFDD] dark:border-[#2D323E] bg-[#FAF9F8] dark:bg-[#212530] text-[#605E5C] dark:text-slate-400 font-semibold">
                    <th className="py-2.5 px-4">Name</th>
                    <th className="py-2.5 px-3">Blob type</th>
                    <th className="py-2.5 px-3">Access tier</th>
                    <th className="py-2.5 px-3">Lease / State</th>
                    <th className="py-2.5 px-3 text-right">Size</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDEBE9] dark:divide-[#2A303E]">
                  {/* Sub-directories */}
                  {!blobFilter.trim() &&
                    childFolders.map((dir) => (
                      <tr key={dir} className="hover:bg-[#F3F2F1] dark:hover:bg-[#232938]">
                        <td className="py-2.5 px-4" colSpan={5}>
                          <button
                            type="button"
                            onClick={() => setFolderPrefix(folderPrefix + dir)}
                            className="font-mono font-medium text-[#0078D4] dark:text-[#58A6FF] hover:underline flex items-center gap-2 cursor-pointer"
                          >
                            <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            <span>{dir}</span>
                            <span className="text-[11px] font-sans text-[#605E5C] dark:text-slate-400">
                              {selectedAccount.hierarchicalNamespace ? '(ADLS Gen2 Directory)' : '(Virtual Folder)'}
                            </span>
                          </button>
                        </td>
                        <td className="py-2.5 px-4 text-right text-[#605E5C] dark:text-slate-400">—</td>
                      </tr>
                    ))}

                  {directBlobs.length === 0 && childFolders.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-[#605E5C] dark:text-slate-400">
                        No blobs found in this container. Click "Upload / Create Blob" to add real or simulated multi-GB blobs.
                      </td>
                    </tr>
                  ) : (
                    directBlobs.map((blob) => (
                      <tr
                        key={blob.id}
                        className={`hover:bg-[#F3F2F1] dark:hover:bg-[#232938] ${
                          blob.isDeleted ? 'opacity-65 bg-red-50/40 dark:bg-red-950/10' : ''
                        }`}
                      >
                        <td className="py-2.5 px-4">
                          <button
                            type="button"
                            onClick={() => setSelectedBlobId(blob.id)}
                            className="font-mono font-medium text-[#0078D4] dark:text-[#58A6FF] hover:underline flex items-center gap-2 text-left cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 shrink-0 text-[#605E5C] dark:text-slate-400" />
                            <span className={blob.isDeleted ? 'line-through' : ''}>
                              {blobFilter.trim() ? blob.name : blob.name.slice(folderPrefix.length)}
                            </span>
                          </button>
                          {Object.keys(blob.tags).length > 0 && (
                            <div className="text-[11px] text-[#605E5C] dark:text-slate-400 font-mono mt-0.5 pl-5">
                              {Object.entries(blob.tags)
                                .map(([k, v]) => `${k}=${v}`)
                                .join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[#323130] dark:text-slate-300">{blob.blobType}</td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`font-medium ${
                              blob.accessTier === 'Archive'
                                ? 'text-purple-700 dark:text-purple-400'
                                : blob.accessTier === 'Cold'
                                  ? 'text-sky-700 dark:text-sky-400'
                                  : blob.accessTier === 'Cool'
                                    ? 'text-teal-700 dark:text-teal-400'
                                    : 'text-[#201F1E] dark:text-slate-200'
                            }`}
                          >
                            {blob.accessTier}
                            {blob.accessTier === 'Smart' && blob.smartEffectiveTier
                              ? ` (${blob.smartEffectiveTier})`
                              : ''}
                          </span>
                          {blob.rehydration && (
                            <div className="text-[11px] text-amber-700 dark:text-amber-400">
                              {blob.rehydration.status} ({blob.rehydration.priority})
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[#605E5C] dark:text-slate-400">
                          {blob.isDeleted ? (
                            <span className="text-red-600 dark:text-red-400 font-medium">Deleted (Soft)</span>
                          ) : blob.lease.state === 'leased' ? (
                            <span className="text-amber-700 dark:text-amber-400 font-medium">Leased</span>
                          ) : (
                            'Active'
                          )}
                          {blob.versions.length > 0 && ` · ${blob.versions.length} prev ver`}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#201F1E] dark:text-slate-200">
                          {formatBytesOrVirtual(blob)}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {blob.isDeleted ? (
                              <button
                                type="button"
                                onClick={() => handleUndelete(blob.id)}
                                className="text-emerald-700 dark:text-emerald-400 hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Undelete</span>
                              </button>
                            ) : (
                              <>
                                {blob.blobType === 'AppendBlob' && (
                                  <button
                                    type="button"
                                    onClick={() => handleQuickAppend(blob.id)}
                                    className="text-[#0078D4] dark:text-[#58A6FF] hover:underline font-medium cursor-pointer"
                                  >
                                    Append Block
                                  </button>
                                )}
                                <button
                                  type="button"
                                  aria-label={`Inspect ${blob.name}`}
                                  onClick={() => setSelectedBlobId(blob.id)}
                                  className="text-[#0078D4] dark:text-[#58A6FF] hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Inspect</span>
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete ${blob.name}`}
                                  onClick={() => handleQuickDelete(blob.id, blob.name)}
                                  className="text-red-600 dark:text-red-400 hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Delete</span>
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Upload / Create Blob Modal */}
      {showUploadModal && (
        <div role="dialog" aria-modal="true" aria-label="Upload or create blob" className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleUploadSubmit}
            className="w-full max-w-xl bg-white dark:bg-[#1B1E26] border border-[#E1DFDD] dark:border-[#2D323E] rounded shadow-xl p-5 space-y-4 text-xs max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#201F1E] dark:text-white">
                Upload / Create Blob in <span className="font-mono">{selectedContainer.name}</span>
              </h2>
              <button type="button" aria-label="Close upload modal" onClick={() => setShowUploadModal(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {uploadErr && (
              <div className="p-2.5 rounded border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{uploadErr}</span>
              </div>
            )}

            {/* Mode Switch */}
            <div className="flex items-center gap-1 p-1 rounded bg-[#F3F2F1] dark:bg-[#232938]">
              <button
                type="button"
                onClick={() => setUploadMode('file')}
                className={`flex-1 py-1.5 rounded text-xs font-medium cursor-pointer ${
                  uploadMode === 'file'
                    ? 'bg-white dark:bg-[#1B1E26] text-[#0078D4] dark:text-[#58A6FF] shadow-xs'
                    : 'text-[#605E5C] dark:text-slate-400'
                }`}
              >
                Real File / Inline Content
              </button>
              <button
                type="button"
                onClick={() => setUploadMode('virtual')}
                className={`flex-1 py-1.5 rounded text-xs font-medium cursor-pointer ${
                  uploadMode === 'virtual'
                    ? 'bg-white dark:bg-[#1B1E26] text-[#0078D4] dark:text-[#58A6FF] shadow-xs'
                    : 'text-[#605E5C] dark:text-slate-400'
                }`}
              >
                Simulated Multi-GB Virtual Blob
              </button>
            </div>

            {uploadMode === 'file' && (
              <div>
                <label htmlFor="local-file-upload" className="block font-medium mb-1">
                  Pick local file (text, JSON, HTML, PNG/JPG) or type inline below
                </label>
                <input
                  id="local-file-upload"
                  type="file"
                  onChange={handleRealFileSelect}
                  className="block w-full text-xs text-[#605E5C] file:mr-3 file:py-1 file:px-3 file:rounded file:border-0 file:bg-[#EFF6FC] file:text-[#0078D4] file:font-medium cursor-pointer"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="up-folder" className="block font-medium mb-1">
                  Virtual folder prefix (optional)
                </label>
                <input
                  id="up-folder"
                  type="text"
                  value={blobFolderPrefix}
                  onChange={(e) => setBlobFolderPrefix(e.target.value)}
                  placeholder="e.g. logs/2026"
                  className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                />
              </div>
              <div>
                <label htmlFor="up-name" className="block font-medium mb-1">
                  Blob filename <span className="text-red-600">*</span>
                </label>
                <input
                  id="up-name"
                  type="text"
                  required
                  value={blobName}
                  onChange={(e) => setBlobName(e.target.value)}
                  placeholder={uploadMode === 'virtual' ? 'archive-dataset-250gb.parquet' : 'report.json'}
                  className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="up-type" className="block font-medium mb-1">
                  Blob type
                </label>
                <select
                  id="up-type"
                  value={blobType}
                  onChange={(e) => setBlobType(e.target.value as BlobType)}
                  className="w-full h-8 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                >
                  <option value="BlockBlob">Block Blob (files, all tiers)</option>
                  <option value="AppendBlob">Append Blob (append-only logs)</option>
                  <option value="PageBlob">Page Blob (512B aligned VHD, Hot only)</option>
                </select>
              </div>
              <div>
                <label htmlFor="up-tier" className="block font-medium mb-1">
                  Initial access tier
                </label>
                <select
                  id="up-tier"
                  value={blobTier}
                  onChange={(e) => setBlobTier(e.target.value as AccessTier)}
                  className="w-full h-8 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                >
                  <option value="Hot">Hot ($0.0184/GB)</option>
                  <option value="Cool">Cool ($0.010/GB, 30d min)</option>
                  <option value="Cold">Cold ($0.0036/GB, 90d min)</option>
                  <option value="Archive">Archive ($0.00099/GB, 180d min, offline)</option>
                  <option value="Smart">Smart (Zone-redundant GPv2 only)</option>
                </select>
              </div>
            </div>

            {uploadMode === 'virtual' ? (
              <div>
                <label htmlFor="up-virtual-gb" className="block font-medium mb-1">
                  Simulated Size (GB) — test tier pricing & early deletion math
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="up-virtual-gb"
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="50000"
                    value={virtualSizeGB}
                    onChange={(e) => setVirtualSizeGB(Number(e.target.value))}
                    className="w-32 h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                  />
                  {[0.5, 10, 100, 250, 1000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setVirtualSizeGB(preset)}
                      className="h-7 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] font-mono text-[11px] hover:bg-[#F3F2F1] dark:hover:bg-[#252A36] cursor-pointer"
                    >
                      {preset < 1 ? '500 MB' : `${preset} GB`}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div>
                <label htmlFor="up-content" className="block font-medium mb-1">
                  Content (Text / JSON / HTML)
                </label>
                <textarea
                  id="up-content"
                  rows={4}
                  value={blobTextContent}
                  onChange={(e) => setBlobTextContent(e.target.value)}
                  placeholder="Enter file contents here..."
                  className="w-full p-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="up-meta" className="block font-medium mb-1">
                  Metadata (key=value, comma separated)
                </label>
                <input
                  id="up-meta"
                  type="text"
                  value={metadataText}
                  onChange={(e) => setMetadataText(e.target.value)}
                  className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                />
              </div>
              <div>
                <label htmlFor="up-tags" className="block font-medium mb-1">
                  Blob Index Tags (key=value, comma separated)
                </label>
                <input
                  id="up-tags"
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  className="w-full h-8 px-2.5 rounded font-mono border border-[#D2D0CE] dark:border-[#343B4D] bg-white dark:bg-[#232938]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="h-8 px-3 rounded border border-[#D2D0CE] dark:border-[#343B4D] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-8 px-4 rounded bg-[#0078D4] hover:bg-[#106EBE] text-white font-semibold cursor-pointer"
              >
                Upload
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Blob Inspector Slide-Over Drawer */}
      {selectedBlobId && (
        <BlobInspectorDrawer
          key={selectedBlobId}
          accountId={selectedAccount.id}
          containerId={selectedContainer.id}
          blobId={selectedBlobId}
          onClose={() => setSelectedBlobId(null)}
        />
      )}
    </div>
  );
}
