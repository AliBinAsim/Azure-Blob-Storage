import React, { useState } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Database,
  FileSearch,
  FolderKanban,
  Globe,
  KeyRound,
  LayoutDashboard,
  Lock,
  Network,
  Settings,
  Share2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useSandbox } from '../context/SandboxContext';
import { BladeId } from '../types/azure';

interface NavGroup {
  label: string;
  items: Array<{
    id: BladeId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Account',
    items: [{ id: 'overview', label: 'Overview', icon: LayoutDashboard }],
  },
  {
    label: 'Data storage',
    items: [
      { id: 'containers', label: 'Containers', icon: FolderKanban },
      { id: 'lifecycle', label: 'Lifecycle management', icon: Clock },
      { id: 'object-replication', label: 'Object replication', icon: Copy },
      { id: 'static-website', label: 'Static website', icon: Globe },
    ],
  },
  {
    label: 'Data management',
    items: [
      { id: 'data-protection', label: 'Data protection', icon: ShieldCheck },
      { id: 'storage-browser', label: 'Storage browser', icon: FileSearch },
    ],
  },
  {
    label: 'Security + networking',
    items: [
      { id: 'access-keys', label: 'Access keys', icon: KeyRound },
      { id: 'sas', label: 'Shared access signature', icon: Share2 },
      { id: 'networking', label: 'Networking', icon: Network },
      { id: 'iam', label: 'Access Control (IAM)', icon: Users },
    ],
  },
  {
    label: 'Settings',
    items: [
      { id: 'configuration', label: 'Configuration', icon: Settings },
      { id: 'cors', label: 'Resource sharing (CORS)', icon: Globe },
      { id: 'encryption', label: 'Encryption', icon: Lock },
    ],
  },
  {
    label: 'Monitoring',
    items: [{ id: 'monitoring', label: 'Insights & Metrics', icon: Activity }],
  },
];

export function LeftBladeNav() {
  const {
    state,
    selectedAccount,
    selectedAccountId,
    setSelectedAccountId,
    setSelectedContainerId,
    setSelectedBlobId,
    activeBlade,
    setActiveBlade,
  } = useSandbox();
  const [collapsed, setCollapsed] = useState(false);

  if (!selectedAccount) return null;

  return (
    <aside
      aria-label="Storage account navigation"
      className={`${
        collapsed ? 'w-14' : 'w-60'
      } shrink-0 bg-white dark:bg-[#1B1E26] border-r border-[#E1DFDD] dark:border-[#2D323E] flex flex-col transition-all duration-150 overflow-hidden`}
    >
      {/* Account switcher header */}
      <div className="p-2.5 border-b border-[#EDEBE9] dark:border-[#2A303E] flex items-center justify-between gap-1.5">
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => {
                setSelectedAccountId(null);
                setSelectedContainerId(null);
                setSelectedBlobId(null);
              }}
              className="text-[11px] text-[#0078D4] dark:text-[#58A6FF] hover:underline font-medium block cursor-pointer"
            >
              All Storage Accounts
            </button>
            <label htmlFor="account-blade-switcher" className="sr-only">
              Active storage account
            </label>
            <select
              id="account-blade-switcher"
              value={selectedAccountId ?? ''}
              onChange={(e) => {
                setSelectedAccountId(e.target.value);
                setSelectedContainerId(null);
                setSelectedBlobId(null);
              }}
              className="mt-1 w-full h-7 px-1.5 text-xs font-semibold rounded border border-[#D2D0CE] dark:border-[#343B4D] bg-[#FAF9F8] dark:bg-[#232938] text-[#201F1E] dark:text-slate-100 focus:outline-none focus:border-[#0078D4]"
            >
              {state.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="h-7 w-7 rounded hover:bg-[#F3F2F1] dark:hover:bg-[#252A36] flex items-center justify-center text-[#605E5C] dark:text-slate-400 shrink-0 cursor-pointer"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {!collapsed && (
        <div className="px-3 py-1.5 border-b border-[#EDEBE9] dark:border-[#2A303E] text-[11px] text-[#605E5C] dark:text-slate-400 flex items-center gap-1.5 truncate">
          <Database className="w-3 h-3 shrink-0 text-[#0078D4] dark:text-[#58A6FF]" />
          <span className="truncate">
            {selectedAccount.redundancy} · {selectedAccount.region}
            {selectedAccount.hierarchicalNamespace ? ' · ADLS Gen2' : ''}
          </span>
        </div>
      )}

      {/* Blade groups */}
      <nav className="flex-1 overflow-y-auto py-2 px-1.5 space-y-3">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            {!collapsed && group.label !== 'Account' && (
              <div className="px-2 pb-1 text-[11px] font-semibold text-[#605E5C] dark:text-slate-400">
                {group.label}
              </div>
            )}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeBlade === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      title={collapsed ? item.label : undefined}
                      aria-label={item.label}
                      onClick={() => {
                        setActiveBlade(item.id);
                        if (item.id !== 'containers') {
                          setSelectedBlobId(null);
                        }
                      }}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#EFF6FC] dark:bg-[#0078D4]/20 text-[#0078D4] dark:text-[#6CB8F6] font-semibold'
                          : 'text-[#323130] dark:text-slate-300 hover:bg-[#F3F2F1] dark:hover:bg-[#252A36]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      {!collapsed && <span className="truncate whitespace-nowrap">{item.label}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </aside>
  );
}
