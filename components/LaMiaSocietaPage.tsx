import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import AdminPanel from './AdminPanel';
import AICoachPage from './AICoachPage';

import { useUI } from '../contexts/UIContext';
import { useLanguage } from '../contexts/LanguageContext';
import { generatePortalFlyer } from '../lib/pdfUtils';
import { hasSectionAccess } from '../lib/sectionAccess';

interface LaMiaSocietaPageProps {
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
  initialTab?: 'results' | 'users' | 'team' | 'halloffame' | 'profile' | 'settings';
  prefillTeam?: {
    competition_name: string;
    discipline: string;
    society: string;
    date: string;
    location: string;
    targets?: number;
  };
  onPrefillTeamUsed?: () => void;
  onToggleFAB?: (hide: boolean) => void;
}

const LaMiaSocietaPage: React.FC<LaMiaSocietaPageProps> = ({
  user,
  token,
  competitions,
  cartridges,
  cartridgeTypes,
  societies,
  onEditCompetition,
  onDeleteCompetition,
  handleImport,
  handleCloseSocietyDetail,
  handleUserUpdate,
  setShowTour,
  appSettings,
  fetchSettings,
  initialTab,
  prefillTeam,
  onPrefillTeamUsed,
  onToggleFAB
}) => {
  const { language, t } = useLanguage();
  const { triggerToast } = useUI();
  const [activeTab, setActiveTab] = useState<'results' | 'users' | 'team' | 'halloffame' | 'coach' | 'profile' | 'settings'>(initialTab || 'results');
  const [stats, setStats] = useState({ users: 0, teams: 0 });
  const tabsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (tabsRef.current) {
      const activeTabElement = tabsRef.current.querySelector(`[data-tab="${activeTab}"]`);
      if (activeTabElement) {
        activeTabElement.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
          inline: 'center'
        });
      }
    }
  }, [activeTab]);

  const availableTabs = useMemo(() => {
    const tabs: ('results' | 'users' | 'team' | 'halloffame' | 'coach' | 'profile' | 'settings')[] = [];
    if (hasSectionAccess(appSettings, 'society_gare', user)) tabs.push('results');
    if (hasSectionAccess(appSettings, 'society_shooters', user)) tabs.push('users');
    if (hasSectionAccess(appSettings, 'society_teams', user)) tabs.push('team');
    if (hasSectionAccess(appSettings, 'society_halloffame', user)) tabs.push('halloffame');
    if (hasSectionAccess(appSettings, 'ai_coach', user)) tabs.push('coach');
    tabs.push('profile', 'settings');
    return tabs;
  }, [appSettings, user]);

  const handleTabChange = (newTab: 'results' | 'users' | 'team' | 'halloffame' | 'coach' | 'profile' | 'settings') => {
    setActiveTab(newTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (initialTab) {
      if (availableTabs.includes(initialTab as any)) {
        setActiveTab(initialTab as any);
      } else if (availableTabs.length > 0) {
        setActiveTab(availableTabs[0]);
      }
    }
  }, [initialTab, availableTabs]);

  useEffect(() => {
    if (availableTabs.length > 0 && !availableTabs.includes(activeTab)) {
      setActiveTab(availableTabs[0]);
    }
  }, [availableTabs, activeTab]);

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const res = await fetch('/api/society/stats', {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          setStats({ users: data.users, teams: data.teams });
        }
      } catch (err) {
        if (err instanceof Error && err.message !== 'Failed to fetch') {
          console.error('Error fetching society stats:', err);
        }
      }
    };

    if (token) fetchStats();
  }, [token]);

  const handlePortalPreview = async () => {
    try {
      const portalUrl = "tinyurl.com/risultatilive";
      const societyName = user?.society || 'Società';
      const doc = await generatePortalFlyer(societyName, portalUrl, language as 'it' | 'en');
      
      // Preview in new window
      const pdfBlob = doc.output('blob');
      const pdfUrl = URL.createObjectURL(pdfBlob);
      window.open(pdfUrl, '_blank');
      
      triggerToast(t('pdf_generated_success'), 'success');
    } catch (error) {
      console.error('Error generating portal PDF:', error);
      triggerToast(t('pdf_generation_error'), 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Sticky Header Section */}
      <div className="sticky top-[var(--header-top)] z-40 bg-slate-950/95 backdrop-blur-xl -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-2 sm:py-3 space-y-2 sm:space-y-3 border-b border-slate-900/50 shadow-2xl transition-all duration-300">
        <div className="flex items-center justify-between">
          <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
            <i className="fas fa-building text-orange-600"></i>
            {t('my_society')}
          </h2>
          
          <div className="flex items-center gap-2">
            {/* Portal Buttons */}
            <div className="flex items-center gap-1 bg-slate-900/80 p-1 rounded-xl border border-slate-800">
               <button 
                  onClick={handlePortalPreview}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all bg-indigo-600/20 text-indigo-500 border border-indigo-500/30 hover:bg-indigo-600 hover:text-white"
                  title={t('results_portal_preview_label')}
                >
                  <i className="fas fa-file-pdf"></i> 
                  <span className="hidden sm:inline">{t('results_portal_preview')}</span>
                </button>
                <button 
                  onClick={() => {
                    const portalUrl = `${window.location.origin}/public-portal`;
                    navigator.clipboard.writeText(portalUrl).then(() => {
                      triggerToast(t('portal_link_copied'), 'success');
                    });
                  }}
                  className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition-all border border-transparent hover:border-slate-700"
                  title={t('copy_portal_link')}
                >
                  <i className="fas fa-copy text-xs"></i>
                </button>
            </div>

            <div className="hidden md:flex gap-2">
              <div className="bg-slate-900/60 px-2 py-1 rounded-lg border border-slate-800 border-l-2 border-l-orange-600">
                <p className="text-[7px] text-slate-500 font-bold uppercase tracking-widest">{t('shooters_stats')}</p>
                <p className="text-xs font-black text-white">{stats.users}</p>
              </div>
              <div className="bg-slate-900/60 px-2 py-1 rounded-lg border border-slate-800 border-l-2 border-l-blue-600">
                <p className="text-[7px] text-slate-500 font-bold uppercase tracking-widest">{t('teams_stats')}</p>
                <p className="text-xs font-black text-white">{stats.teams}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="relative flex items-center group/tabs">
          <div ref={tabsRef} className="flex-1 flex bg-slate-900 p-1 rounded-xl gap-1 border border-slate-800 overflow-x-auto no-scrollbar scroll-shadows">
            {availableTabs.map((tab) => (
              <button
                key={tab}
                data-tab={tab}
                onClick={() => handleTabChange(tab)}
                className={`flex-1 min-w-[120px] py-2 rounded-lg text-[10px] font-black transition-all whitespace-nowrap uppercase tracking-widest ${activeTab === tab ? 'bg-orange-600 text-white shadow-lg' : 'text-slate-500 hover:text-slate-300 hover:bg-slate-800/50'}`}
              >
                {tab === 'results' ? t('results_races_tab') : 
                 tab === 'users' ? t('shooters_tab') : 
                 tab === 'team' ? t('teams_tab') : 
                 tab === 'halloffame' ? t('hall_of_fame_tab_label') : 
                 tab === 'coach' ? t('coach_ai_tab_label') :
                 tab === 'profile' ? t('profile') :
                 t('settings')}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="pt-2">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            {activeTab === 'coach' ? (
              <AICoachPage competitions={competitions} cartridges={cartridges} user={user} />
            ) : (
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
                initialTab={activeTab as any}
                onCloseSocietyDetail={handleCloseSocietyDetail}
                onUserUpdate={handleUserUpdate}
                societies={societies}
                hideTabs={true}
                onReplayTour={setShowTour}
                appSettings={appSettings}
                onSettingsUpdate={fetchSettings}
                prefillTeam={prefillTeam}
                onPrefillTeamUsed={onPrefillTeamUsed}
                onToggleFAB={onToggleFAB}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};

export default LaMiaSocietaPage;
