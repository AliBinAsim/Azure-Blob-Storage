import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  Cloud,
  DollarSign,
  Globe,
  Moon,
  Search,
  Shield,
  Sparkles,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import { useSandbox } from '../context/SandboxContext';
import { RbacRole } from '../types/azure';

const RBAC_ROLES: RbacRole[] = [
  'Storage Blob Data Owner',
  'Storage Blob Data Contributor',
  'Storage Blob Data Reader',
  'Azure Contributor',
  'Anonymous User',
];

export function TopCommandBar() {
  const {
    state,
    darkMode,
    toggleDarkMode,
    cost,
    anomalies,
    setActingRole,
    setActiveResourceGroup,
    fastForwardDays,
    setSelectedAccountId,
    setSelectedContainerId,
    setSelectedBlobId,
    setActiveBlade,
    showCliDrawer,
    setShowCliDrawer,
    showLabsDrawer,
    setShowLabsDrawer,
    showMentorDrawer,
    setShowMentorDrawer,
    setShowCostModal,
    openUrlTester,
  } = useSandbox();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const hits: Array<{
      type: 'Account' | 'Container' | 'Blob' | 'Tag';
      label: string;
      sub: string;
      accountId: string;
      containerId?: string;
      blobId?: string;
    }> = [];

    for (const acc of state.accounts) {
      if (acc.name.toLowerCase().includes(q) || acc.region.toLowerCase().includes(q)) {
        hits.push({
          type: 'Account',
          label: acc.name,
          sub: `${acc.resourceGroup} · ${acc.region} · ${acc.redundancy}`,
          accountId: acc.id,
        });
      }
      for (const cnt of acc.containers) {
        if (cnt.isDeleted) continue;
        if (cnt.name.toLowerCase().includes(q)) {
          hits.push({
            type: 'Container',
            label: cnt.name,
            sub: `${acc.name} · ${cnt.publicAccess}`,
            accountId: acc.id,
            containerId: cnt.id,
          });
        }
        for (const blob of cnt.blobs) {
          if (blob.isDeleted) continue;
          const tagEntries = Object.entries(blob.tags);
          const matchedTag = tagEntries.find(
            ([k, v]) => k.toLowerCase().includes(q) || v.toLowerCase().includes(q)
          );
          if (blob.name.toLowerCase().includes(q)) {
            hits.push({
              type: 'Blob',
              label: blob.name,
              sub: `${acc.name}/${cnt.name} · ${blob.accessTier}`,
              accountId: acc.id,
              containerId: cnt.id,
              blobId: blob.id,
            });
          } else if (matchedTag) {
            hits.push({
              type: 'Tag',
              label: `${matchedTag[0]}=${matchedTag[1]}`,
              sub: `${acc.name}/${cnt.name}/${blob.name}`,
              accountId: acc.id,
              containerId: cnt.id,
              blobId: blob.id,
            });
          }
        }
      }
    }
    return hits.slice(0, 12);
  }, [searchQuery, state.accounts]);

  const simDateLabel = new Date(state.simulatedTimeMs).toISOString().slice(0, 10);
  const highAnomalies = anomalies.filter((a) => a.severity === 'High').length;

  return (
    <header className="shrink-0 z-30 select-none">
      {/* Row 1: Primary Azure Portal Bar */}
      <div className="h-11 bg-[#0078D4] dark:bg-[#161B26] text-white border-b border-[#006CBE] dark:border-[#2D323E] px-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              setSelectedAccountId(null);
              setSelectedContainerId(null);
              setSelectedBlobId(null);
            }}
            className="flex items-center gap-2 text-sm font-semibold tracking-tight text-white hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Cloud className="w-4 h-4 shrink-0" />
            <span>Azure Blob Studio</span>
          </button>
        </div>

        {/* Global Search */}
        <div ref={searchRef} className="relative flex-1 max-w-md">
          <label htmlFor="global-portal-search" className="sr-only">
            Search storage accounts, containers, blobs, or index tags
          </label>
          <Search className="w-3.5 h-3.5 text-white/75 dark:text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="global-portal-search"
            type="text"
            value={searchQuery}
            onFocus={() => setSearchOpen(true)}
            onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchOpen(true);
            }}
            placeholder="Search accounts, containers, blobs, or index tags..."
            className="w-full h-7 pl-8 pr-7 text-xs rounded bg-white/15 dark:bg-[#232938] text-white placeholder:text-white/75 dark:placeholder:text-slate-400 border border-white/20 dark:border-[#343B4D] focus:outline-none focus:bg-white focus:text-slate-900 focus:placeholder:text-slate-500 dark:focus:bg-[#2A3142] dark:focus:text-white transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          {searchOpen && searchQuery.trim().length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1 bg-white dark:bg-[#1B1E26] text-slate-900 dark:text-slate-100 border border-[#E1DFDD] dark:border-[#2D323E] shadow-lg rounded z-50 max-h-72 overflow-y-auto">
              {searchResults.length === 0 ? (
                <div className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
                  No matching storage accounts, containers, blobs, or tags.
                </div>
              ) : (
                searchResults.map((hit, idx) => (
                  <button
                    key={`${hit.type}-${hit.label}-${idx}`}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setSelectedAccountId(hit.accountId);
                      if (hit.containerId) {
                        setSelectedContainerId(hit.containerId);
                        setSelectedBlobId(hit.blobId ?? null);
                        setActiveBlade('containers');
                      } else {
                        setActiveBlade('overview');
                      }
                      setSearchOpen(false);
                      setSearchQuery('');
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-[#F3F2F1] dark:hover:bg-[#252A36] border-b last:border-b-0 border-[#EDEBE9] dark:border-[#2A303E] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{hit.label}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono">
                        {hit.sub}
                      </div>
                    </div>
                    <span className="text-[11px] text-[#0078D4] dark:text-[#58A6FF] shrink-0 font-medium">
                      {hit.type}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Right Portal Drawers & Theme */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowCostModal(true)}
            aria-label="Open live cost estimator"
            className="h-7 px-2.5 rounded text-xs font-medium bg-white/15 hover:bg-white/25 dark:bg-[#232938] dark:hover:bg-[#2E364A] text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
          >
            <DollarSign className="w-3.5 h-3.5" />
            <span>${cost.totalMonthlyUsd.toFixed(2)}/mo</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !showLabsDrawer;
              setShowLabsDrawer(next);
              if (next) setShowMentorDrawer(false);
            }}
            className={`h-7 px-2.5 rounded text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showLabsDrawer
                ? 'bg-white text-[#0078D4] dark:bg-[#0078D4] dark:text-white'
                : 'hover:bg-white/15 text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Practice Labs</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCliDrawer(!showCliDrawer)}
            className={`h-7 px-2.5 rounded text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showCliDrawer
                ? 'bg-white text-[#0078D4] dark:bg-[#0078D4] dark:text-white'
                : 'hover:bg-white/15 text-white'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>CLI / AzCopy</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !showMentorDrawer;
              setShowMentorDrawer(next);
              if (next) setShowLabsDrawer(false);
            }}
            className={`h-7 px-2.5 rounded text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showMentorDrawer
                ? 'bg-white text-[#0078D4] dark:bg-[#0078D4] dark:text-white'
                : 'hover:bg-white/15 text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Mentor</span>
            {highAnomalies > 0 && (
              <span className="text-[10px] font-mono font-semibold text-amber-200 dark:text-amber-400">
                ({highAnomalies})
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="h-7 w-7 rounded hover:bg-white/15 flex items-center justify-center text-white transition-colors shrink-0 cursor-pointer"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Row 2: Sandbox Context Ribbon (Subscription/RG, Acting Identity RBAC, Time-Travel Clock, URL Tester) */}
      <div className="min-h-9 bg-white dark:bg-[#1B1E26] border-b border-[#E1DFDD] dark:border-[#2D323E] px-4 py-1 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3 flex-wrap">
          {/* Subscription & Resource Group */}
          <div className="flex items-center gap-1.5">
            <span className="text-[#605E5C] dark:text-slate-400 font-medium whitespace-nowrap">
              {state.subscription}
            </span>
            <span className="text-[#C8C6C4] dark:text-slate-600">/</span>
            <label htmlFor="rg-selector" className="sr-only">
              Resource Group filter
            </label>
            <select
              id="rg-selector"
              value={state.activeResourceGroup}
              onChange={(e) => setActiveResourceGroup(e.target.value)}
              className="h-7 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-[#FAF9F8] dark:bg-[#232938] text-[#201F1E] dark:text-slate-100 text-xs font-medium focus:outline-none focus:border-[#0078D4]"
            >
              <option value="ALL">All Resource Groups</option>
              {state.resourceGroups.map((rg) => (
                <option key={rg} value={rg}>
                  {rg}
                </option>
              ))}
            </select>
          </div>

          <span className="h-4 w-px bg-[#E1DFDD] dark:bg-[#2D323E]" aria-hidden="true" />

          {/* Acting Identity Switcher (RBAC Simulator) */}
          <div className="flex items-center gap-1.5">
            <Shield
              className={`w-3.5 h-3.5 shrink-0 ${
                state.actingRole === 'Azure Contributor' || state.actingRole === 'Anonymous User'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-[#0078D4] dark:text-[#58A6FF]'
              }`}
            />
            <label
              htmlFor="rbac-identity-switcher"
              className="text-[#605E5C] dark:text-slate-400 font-medium whitespace-nowrap"
            >
              Identity:
            </label>
            <select
              id="rbac-identity-switcher"
              value={state.actingRole}
              onChange={(e) => setActingRole(e.target.value as RbacRole)}
              className="h-7 px-2 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-[#FAF9F8] dark:bg-[#232938] text-[#201F1E] dark:text-slate-100 text-xs font-medium focus:outline-none focus:border-[#0078D4]"
            >
              {RBAC_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Simulated Time-Travel Clock + URL Tester */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#0078D4] dark:text-[#58A6FF] shrink-0" />
            <span className="text-[#605E5C] dark:text-slate-400 whitespace-nowrap">Sim Date:</span>
            <span
              data-testid="sim-clock-date"
              className="font-mono font-semibold text-[#201F1E] dark:text-slate-100 tabular-nums whitespace-nowrap"
            >
              {simDateLabel}
            </span>
          </div>

          <div className="flex items-center border border-[#D2D0CE] dark:border-[#343B4D] rounded overflow-hidden divide-x divide-[#D2D0CE] dark:divide-[#343B4D]">
            {[15, 30, 90, 180].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => fastForwardDays(d)}
                className="h-6 px-2 text-[11px] font-mono font-medium bg-[#FAF9F8] hover:bg-[#EDEBE9] dark:bg-[#232938] dark:hover:bg-[#2E364A] text-[#201F1E] dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
              >
                +{d}d
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => openUrlTester('')}
            className="h-7 px-2.5 rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-white hover:bg-[#F3F2F1] dark:bg-[#232938] dark:hover:bg-[#2E364A] text-[#201F1E] dark:text-slate-100 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-[#0078D4] dark:text-[#58A6FF]" />
            <span>REST / URL Tester</span>
          </button>
        </div>
      </div>
    </header>
  );
}
