import React from 'react';
import AdminPanel from './AdminPanel';

interface AdminPageViewProps {
  user: any;
  token: string;
  competitions: any[];
  cartridges: any[];
  cartridgeTypes: any[];
  societies: any[];
  onEditCompetition: any;
  onDeleteCompetition: any;
  handleImport: any;
  handleCloseSocietyDetail: any;
  handleUserUpdate: any;
  setShowTour: any;
  appSettings: any;
  fetchSettings: any;
  title: string;
  icon: string;
  initialTab: any;
  kpi1?: { label: string; value: string | number; color: string };
  kpi2?: { label: string; value: string | number; color: string };
  hideHeader?: boolean;
  initialEventViewMode?: 'list' | 'calendar' | 'results' | 'managed';
  onToggleFAB?: (hide: boolean) => void;
  onRefresh?: () => void;
}

const AdminPageView: React.FC<AdminPageViewProps> = ({
  user, token, competitions, cartridges, cartridgeTypes, societies,
  onEditCompetition, onDeleteCompetition,
  handleImport, handleCloseSocietyDetail, handleUserUpdate, setShowTour,
  appSettings, fetchSettings, title, icon, initialTab, kpi1, kpi2, hideHeader,
  initialEventViewMode, onToggleFAB, onRefresh
}) => {
  return (
    <div className="space-y-4">
      {/* Sticky Header Section */}
      {!hideHeader && (
        <div className="sticky top-[var(--header-top)] z-40 bg-[#ffffff]/95 dark:bg-neutral-950/95 backdrop-blur-md -mx-4 px-4 py-2 sm:py-2.5 space-y-2 border-b border-neutral-200 dark:border-neutral-800 transition-all duration-300">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg sm:text-xl font-extrabold text-neutral-900 dark:text-[#ffffff] tracking-tight flex items-center gap-2">
              <i className={`fas ${icon} text-[#c2410c] dark:text-[#fb923c]`}></i>
              {title}
            </h2>
            <div className="flex gap-2">
              {kpi1 && (
                <div className="bg-neutral-100 dark:bg-neutral-900 px-3 py-1 rounded-xl border border-neutral-200 dark:border-neutral-800 tabular-nums">
                  <p className="text-[8px] text-neutral-500 dark:text-neutral-400 font-bold uppercase tracking-wider">{kpi1.label}</p>
                  <p className="text-xs font-extrabold text-neutral-900 dark:text-[#ffffff]">{kpi1.value}</p>
                </div>
              )}
              {kpi2 && (
                <div className="bg-neutral-100 dark:bg-neutral-900 px-3 py-1 rounded-xl border border-neutral-200 dark:border-neutral-800 tabular-nums">
                  <p className="text-[8px] text-neutral-500 dark:text-neutral-400 font-bold uppercase tracking-wider">{kpi2.label}</p>
                  <p className="text-xs font-extrabold text-neutral-900 dark:text-[#ffffff]">{kpi2.value}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className={hideHeader ? "" : "pt-2"}>
        <AdminPanel 
          user={user}
          token={token}
          competitions={competitions}
          cartridges={cartridges}
          cartridgeTypes={cartridgeTypes}
          clientId=""
          onClientIdChange={() => {}}
          onImport={handleImport}
          isDriveConnected={false}
          onConnectDrive={() => {}}
          onDisconnectDrive={() => {}}
          onSaveDrive={() => {}}
          onLoadDrive={() => {}}
          syncStatus="idle"
          lastSync={null}
          onEditCompetition={onEditCompetition}
          onDeleteCompetition={onDeleteCompetition}
          initialTab={initialTab}
          onCloseSocietyDetail={handleCloseSocietyDetail}
          onUserUpdate={handleUserUpdate}
          societies={societies}
          hideTabs={true}
          onReplayTour={setShowTour}
          appSettings={appSettings}
          onSettingsUpdate={fetchSettings}
          initialEventViewMode={initialEventViewMode}
          onToggleFAB={onToggleFAB}
          onRefresh={onRefresh}
        />
      </div>
    </div>
  );
};

export default AdminPageView;
