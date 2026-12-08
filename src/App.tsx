import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { SandboxProvider, useSandbox } from './context/SandboxContext';
import { TopCommandBar } from './components/TopCommandBar';
import { LeftBladeNav } from './components/LeftBladeNav';
import { StorageAccountsHome } from './components/StorageAccountsHome';
import { CreateAccountWizard } from './components/CreateAccountWizard';
import { OverviewBlade } from './components/blades/OverviewBlade';
import { ContainersBlade } from './components/blades/ContainersBlade';
import { LifecycleBlade } from './components/blades/LifecycleBlade';
import { AccessKeysBlade, IamBlade, NetworkingBlade, SasBlade } from './components/blades/SecurityBlades';
import {
  DataProtectionBlade,
  ObjectReplicationBlade,
  StaticWebsiteBlade,
  StorageBrowserBlade,
} from './components/blades/DataManagementBlades';
import {
  ConfigurationBlade,
  CorsBlade,
  EncryptionBlade,
  MonitoringBlade,
} from './components/blades/SettingsAndMonitoringBlades';
import { UrlTesterModal } from './components/modals/UrlTesterModal';
import { StaticSitePreviewModal } from './components/modals/StaticSitePreviewModal';
import { CostEstimatorModal } from './components/modals/CostEstimatorModal';
import { CliDrawer } from './components/drawers/CliDrawer';
import { LabsDrawer } from './components/drawers/LabsDrawer';
import { AiMentorDrawer } from './components/drawers/AiMentorDrawer';

function ActiveBladeView() {
  const { selectedAccount, activeBlade } = useSandbox();

  if (!selectedAccount) {
    return <StorageAccountsHome />;
  }

  return (
    <main key={selectedAccount.id} className="flex-1 overflow-y-auto bg-[#F3F2F1] dark:bg-[#111318]">
      {activeBlade === 'overview' && <OverviewBlade />}
      {activeBlade === 'containers' && <ContainersBlade />}
      {activeBlade === 'lifecycle' && <LifecycleBlade />}
      {activeBlade === 'object-replication' && <ObjectReplicationBlade />}
      {activeBlade === 'static-website' && <StaticWebsiteBlade />}
      {activeBlade === 'data-protection' && <DataProtectionBlade />}
      {activeBlade === 'storage-browser' && <StorageBrowserBlade />}
      {activeBlade === 'access-keys' && <AccessKeysBlade />}
      {activeBlade === 'sas' && <SasBlade />}
      {activeBlade === 'networking' && <NetworkingBlade />}
      {activeBlade === 'iam' && <IamBlade />}
      {activeBlade === 'configuration' && <ConfigurationBlade />}
      {activeBlade === 'cors' && <CorsBlade />}
      {activeBlade === 'encryption' && <EncryptionBlade />}
      {activeBlade === 'monitoring' && <MonitoringBlade />}
    </main>
  );
}

function ToastOverlay() {
  const { toasts, dismissToast } = useSandbox();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto p-3 rounded border shadow-lg text-xs flex items-start gap-2.5 bg-white dark:bg-[#1B1E26] ${
            t.kind === 'error'
              ? 'border-red-400 dark:border-red-700'
              : t.kind === 'warning'
                ? 'border-amber-400 dark:border-amber-700'
                : t.kind === 'success'
                  ? 'border-emerald-400 dark:border-emerald-700'
                  : 'border-[#0078D4]'
          }`}
        >
          {t.kind === 'error' ? (
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          ) : t.kind === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <Info className="w-4 h-4 text-[#0078D4] dark:text-[#58A6FF] shrink-0 mt-0.5" />
          )}
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-[#201F1E] dark:text-white">{t.title}</div>
            {t.detail && <div className="text-[11px] text-[#605E5C] dark:text-slate-400 mt-0.5">{t.detail}</div>}
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => dismissToast(t.id)}
            className="text-[#605E5C] hover:text-[#201F1E] dark:hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

function PortalShell() {
  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#F3F2F1] dark:bg-[#111318] text-[#201F1E] dark:text-[#F3F4F6]">
      <TopCommandBar />
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        <LeftBladeNav />
        <ActiveBladeView />
        <LabsDrawer />
        <AiMentorDrawer />
      </div>
      <CliDrawer />
      <CreateAccountWizard />
      <UrlTesterModal />
      <StaticSitePreviewModal />
      <CostEstimatorModal />
      <ToastOverlay />
    </div>
  );
}

export default function App() {
  return (
    <SandboxProvider>
      <PortalShell />
    </SandboxProvider>
  );
}
