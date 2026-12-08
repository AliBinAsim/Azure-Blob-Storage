import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  BladeId,
  CostBreakdown,
  LifecycleExecutionReport,
  RbacRole,
  SandboxState,
  StorageAccount,
} from '../types/azure';
import { calculateMonthlyCost, detectAnomalies } from '../engine/azureRules';
import { createEnterpriseSampleSetup, createMinimalSandbox } from '../engine/seedData';
import { advanceSimulatedTime, runLifecyclePolicies } from '../engine/sandboxMutations';

const STORAGE_KEY = 'azure_blob_studio_playground_v1';
const THEME_KEY = 'azure_blob_studio_theme_v1';

export interface ToastNotice {
  id: string;
  kind: 'success' | 'error' | 'info' | 'warning';
  title: string;
  detail?: string;
}

interface SandboxContextValue {
  state: SandboxState;
  setState: React.Dispatch<React.SetStateAction<SandboxState>>;
  darkMode: boolean;
  toggleDarkMode: () => void;
  selectedAccountId: string | null;
  setSelectedAccountId: (id: string | null) => void;
  selectedAccount: StorageAccount | null;
  selectedContainerId: string | null;
  setSelectedContainerId: (id: string | null) => void;
  selectedBlobId: string | null;
  setSelectedBlobId: (id: string | null) => void;
  activeBlade: BladeId;
  setActiveBlade: (blade: BladeId) => void;
  cost: CostBreakdown;
  anomalies: ReturnType<typeof detectAnomalies>;
  // Global Drawers & Modals
  showCreateWizard: boolean;
  setShowCreateWizard: (v: boolean) => void;
  showCliDrawer: boolean;
  setShowCliDrawer: (v: boolean) => void;
  showLabsDrawer: boolean;
  setShowLabsDrawer: (v: boolean) => void;
  showMentorDrawer: boolean;
  setShowMentorDrawer: (v: boolean) => void;
  showCostModal: boolean;
  setShowCostModal: (v: boolean) => void;
  urlTesterInitialUrl: string | null;
  openUrlTester: (url?: string) => void;
  closeUrlTester: () => void;
  staticSitePreviewAccountId: string | null;
  openStaticSitePreview: (accountId: string) => void;
  closeStaticSitePreview: () => void;
  // Actions
  setActingRole: (role: RbacRole) => void;
  setActiveResourceGroup: (rg: string) => void;
  fastForwardDays: (days: number) => LifecycleExecutionReport;
  executeLifecycleNow: (accountId?: string) => LifecycleExecutionReport;
  resetSandbox: () => void;
  loadEnterprisePreset: () => void;
  toasts: ToastNotice[];
  notify: (kind: ToastNotice['kind'], title: string, detail?: string) => void;
  dismissToast: (id: string) => void;
}

const SandboxContext = createContext<SandboxContextValue | null>(null);

function loadInitialState(): SandboxState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SandboxState;
      if (parsed && Array.isArray(parsed.accounts) && typeof parsed.simulatedTimeMs === 'number') {
        return {
          ...parsed,
          observedEvents: parsed.observedEvents ?? {},
          billingCharges: parsed.billingCharges ?? [],
          telemetryHistory: parsed.telemetryHistory ?? [],
        };
      }
    }
  } catch {
    // fallback to enterprise preset for rich initial state
  }
  return createEnterpriseSampleSetup();
}

export function SandboxProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<SandboxState>(loadInitialState);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
    } catch {
      // ignore
    }
    return false;
  });

  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(() => {
    const init = loadInitialState();
    return init.accounts[0]?.id ?? null;
  });
  const [selectedContainerId, setSelectedContainerId] = useState<string | null>(null);
  const [selectedBlobId, setSelectedBlobId] = useState<string | null>(null);
  const [activeBlade, setActiveBlade] = useState<BladeId>('overview');

  const [showCreateWizard, setShowCreateWizard] = useState(false);
  const [showCliDrawer, setShowCliDrawer] = useState(false);
  const [showLabsDrawer, setShowLabsDrawer] = useState(false);
  const [showMentorDrawer, setShowMentorDrawer] = useState(false);
  const [showCostModal, setShowCostModal] = useState(false);
  const [urlTesterInitialUrl, setUrlTesterInitialUrl] = useState<string | null>(null);
  const [staticSitePreviewAccountId, setStaticSitePreviewAccountId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Persist SandboxState in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // storage quota exceeded if user uploads huge files
    }
  }, [state]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((kind: ToastNotice['kind'], title: string, detail?: string) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ id, kind, title, detail }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  const selectedAccount = useMemo(() => {
    if (!selectedAccountId) return null;
    return state.accounts.find((a) => a.id === selectedAccountId) ?? null;
  }, [state.accounts, selectedAccountId]);

  const cost = useMemo(() => calculateMonthlyCost(state), [state]);
  const anomalies = useMemo(() => detectAnomalies(state), [state]);

  const toggleDarkMode = useCallback(() => setDarkMode((d) => !d), []);

  const setActingRole = useCallback(
    (role: RbacRole) => {
      setState((prev) => ({ ...prev, actingRole: role }));
      notify('info', `Acting Identity switched to ${role}`);
    },
    [notify]
  );

  const setActiveResourceGroup = useCallback((rg: string) => {
    setState((prev) => ({ ...prev, activeResourceGroup: rg }));
  }, []);

  const fastForwardDays = useCallback(
    (days: number) => {
      let reportOut: LifecycleExecutionReport = {
        timestamp: Date.now(),
        rulesEvaluated: 0,
        blobsTiered: [],
        blobsDeleted: [],
        versionsOrSnapshotsDeleted: 0,
        skippedErrors: [],
      };
      setState((prev) => {
        const res = advanceSimulatedTime(prev, days);
        reportOut = res.report;
        const summaryParts: string[] = [];
        if (res.report.blobsTiered.length > 0) summaryParts.push(`${res.report.blobsTiered.length} tiered`);
        if (res.report.blobsDeleted.length > 0) summaryParts.push(`${res.report.blobsDeleted.length} deleted by lifecycle`);
        if (res.purgedCount > 0) summaryParts.push(`${res.purgedCount} soft-delete purged`);
        if (res.rehydratedCount > 0) summaryParts.push(`${res.rehydratedCount} rehydrated`);
        notify(
          'info',
          `Clock advanced +${days} days (${new Date(res.nextState.simulatedTimeMs).toISOString().slice(0, 10)})`,
          summaryParts.length > 0 ? summaryParts.join(' · ') : 'All policies & expirations evaluated.'
        );
        return res.nextState;
      });
      return reportOut;
    },
    [notify]
  );

  const executeLifecycleNow = useCallback(
    (accountId?: string) => {
      let reportOut: LifecycleExecutionReport = {
        timestamp: Date.now(),
        rulesEvaluated: 0,
        blobsTiered: [],
        blobsDeleted: [],
        versionsOrSnapshotsDeleted: 0,
        skippedErrors: [],
      };
      setState((prev) => {
        const { nextState, report } = runLifecyclePolicies(prev, accountId);
        reportOut = report;
        notify(
          'success',
          'Lifecycle Management executed',
          `Evaluated ${report.rulesEvaluated} rule(s): ${report.blobsTiered.length} tiered, ${report.blobsDeleted.length} deleted.`
        );
        return nextState;
      });
      return reportOut;
    },
    [notify]
  );

  const resetSandbox = useCallback(() => {
    const fresh = createMinimalSandbox();
    setState(fresh);
    setSelectedAccountId(fresh.accounts[0]?.id ?? null);
    setSelectedContainerId(null);
    setSelectedBlobId(null);
    setActiveBlade('overview');
    notify('info', 'Sandbox reset to clean starter state');
  }, [notify]);

  const loadEnterprisePreset = useCallback(() => {
    const ent = createEnterpriseSampleSetup();
    setState(ent);
    setSelectedAccountId(ent.accounts[0]?.id ?? null);
    setSelectedContainerId(null);
    setSelectedBlobId(null);
    setActiveBlade('overview');
    notify('success', 'Enterprise Sample Setup loaded', 'Includes LRS GPv2, GZRS ADLS Gen2 Smart Tier, WORM compliance, Lifecycle & $web.');
  }, [notify]);

  const openUrlTester = useCallback((url?: string) => {
    setUrlTesterInitialUrl(url ?? '');
  }, []);

  const closeUrlTester = useCallback(() => {
    setUrlTesterInitialUrl(null);
  }, []);

  const openStaticSitePreview = useCallback((accountId: string) => {
    setStaticSitePreviewAccountId(accountId);
    setState((prev) => ({
      ...prev,
      observedEvents: { ...prev.observedEvents, sawStaticSitePreview: true },
    }));
  }, []);

  const closeStaticSitePreview = useCallback(() => {
    setStaticSitePreviewAccountId(null);
  }, []);

  const value: SandboxContextValue = {
    state,
    setState,
    darkMode,
    toggleDarkMode,
    selectedAccountId,
    setSelectedAccountId,
    selectedAccount,
    selectedContainerId,
    setSelectedContainerId,
    selectedBlobId,
    setSelectedBlobId,
    activeBlade,
    setActiveBlade,
    cost,
    anomalies,
    showCreateWizard,
    setShowCreateWizard,
    showCliDrawer,
    setShowCliDrawer,
    showLabsDrawer,
    setShowLabsDrawer,
    showMentorDrawer,
    setShowMentorDrawer,
    showCostModal,
    setShowCostModal,
    urlTesterInitialUrl,
    openUrlTester,
    closeUrlTester,
    staticSitePreviewAccountId,
    openStaticSitePreview,
    closeStaticSitePreview,
    setActingRole,
    setActiveResourceGroup,
    fastForwardDays,
    executeLifecycleNow,
    resetSandbox,
    loadEnterprisePreset,
    toasts,
    notify,
    dismissToast,
  };

  return <SandboxContext.Provider value={value}>{children}</SandboxContext.Provider>;
}

export function useSandbox() {
  const ctx = useContext(SandboxContext);
  if (!ctx) throw new Error('useSandbox must be used inside SandboxProvider');
  return ctx;
}
