import React, { useState, useMemo, useEffect, useRef } from 'react';
import EventsManager from './EventsManager';
import { RegionalChampionships } from './admin/RegionalChampionships';
import { motion, AnimatePresence } from 'motion/react';
import SocietySearch from './SocietySearch';
import { Discipline } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import { hasSectionAccess } from '../lib/sectionAccess';

interface GarePageProps {
  user: any;
  token: string;
  societies: any[];
  events: any[];
  userRegistrations?: any[];
  onParticipate: (event: any) => void;
  onCreateTeam: (event: any) => void;
  onEditRegistration?: (reg: any) => void;
  initialEventId?: string | null;
  onInitialEventHandled?: () => void;
  initialViewMode?: string | null;
  onInitialViewModeHandled?: () => void;
  appSettings?: any;
  onCreateEventTrigger?: number;
  onToggleFAB?: (hide: boolean) => void;
  onTabChange?: (tab: string) => void;
  onSocietyClick?: (name: string) => void;
  onRefresh?: () => void;
}

type TabType = 'eventi' | 'le-tue-gare' | 'iscrizione' | 'risultati' | 'gestione' | 'regionali';

const GarePage: React.FC<GarePageProps> = ({
  user, token, societies, events, userRegistrations = [], onParticipate, onCreateTeam, onEditRegistration,
  initialEventId, onInitialEventHandled, initialViewMode, onInitialViewModeHandled, appSettings,
  onCreateEventTrigger, onToggleFAB, onTabChange, onSocietyClick, onRefresh
}) => {
  const { t, language } = useLanguage();
  const [activeTab, setActiveTab] = useState<TabType>('eventi');
  const [viewMode, setViewMode] = useState<'list' | 'calendar' | 'results' | 'managed' | 'portal' | 'attivazione'>('calendar');
  const [showFilters, setShowFilters] = useState(false);
  const [exportTrigger, setExportTrigger] = useState(0);
  const [importTrigger, setImportTrigger] = useState(0);
  const [templateTrigger, setTemplateTrigger] = useState(0);
  const [newEventTrigger, setNewEventTrigger] = useState(0);
  const [filterSociety, setFilterSociety] = useState('');
  const [filterDiscipline, setFilterDiscipline] = useState('');
  const [filterYear, setFilterYear] = useState<string>(new Date().getFullYear().toString());
  const [filterMonth, setFilterMonth] = useState('');
  const [filterActivation, setFilterActivation] = useState('');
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

  // Define tab order based on user role & section releases
  const availableTabs = useMemo(() => {
    const tabs: TabType[] = [];
    if (hasSectionAccess(appSettings, 'gare_calendario', user)) tabs.push('eventi');
    if (user?.role === 'society' && hasSectionAccess(appSettings, 'society_gare', user)) tabs.push('le-tue-gare');
    if (hasSectionAccess(appSettings, 'gare_iscrizione', user)) tabs.push('iscrizione');
    if (hasSectionAccess(appSettings, 'gare_risultati', user)) tabs.push('risultati');
    if ((user?.role === 'admin' || user?.role === 'society') && hasSectionAccess(appSettings, 'society_gare', user)) {
      tabs.push('gestione');
    }
    if (user?.role === 'admin' || hasSectionAccess(appSettings, 'gare_regionali', user)) {
      tabs.push('regionali');
    }
    return tabs;
  }, [user, appSettings]);

  useEffect(() => {
    if (initialViewMode) {
      if (availableTabs.includes(initialViewMode as TabType)) {
        setActiveTab(initialViewMode as TabType);
      } else if (availableTabs.length > 0) {
        setActiveTab(availableTabs[0]);
      }
      if (onInitialViewModeHandled) onInitialViewModeHandled();
    }
  }, [initialViewMode, onInitialViewModeHandled, availableTabs]);

  useEffect(() => {
    if (availableTabs.length > 0 && !availableTabs.includes(activeTab)) {
      setActiveTab(availableTabs[0]);
    }
  }, [availableTabs, activeTab]);

  useEffect(() => {
    if (onTabChange) onTabChange(activeTab);
  }, [activeTab, onTabChange]);

  const lastHandledTrigger = useRef(onCreateEventTrigger || 0);

  useEffect(() => {
    if (onCreateEventTrigger && onCreateEventTrigger > lastHandledTrigger.current && (user?.role === 'admin' || user?.role === 'society')) {
      lastHandledTrigger.current = onCreateEventTrigger;
      if (user?.role === 'society' && activeTab === 'le-tue-gare') {
        setNewEventTrigger(prev => prev + 1);
      } else if (user?.role === 'admin' && activeTab === 'eventi') {
        setNewEventTrigger(prev => prev + 1);
      } else if (activeTab === 'gestione') {
        setNewEventTrigger(prev => prev + 1);
      } else {
        setActiveTab('gestione');
        setNewEventTrigger(prev => prev + 1);
      }
    }
  }, [onCreateEventTrigger, user?.role, activeTab]);

  const monthOptions = useMemo(() => {
    const options = [];
    const now = new Date();
    const currentYear = now.getFullYear();
    
    // Generate options for current year and next year
    for (let y = currentYear; y <= currentYear + 1; y++) {
      for (let m = 0; m < 12; m++) {
        const date = new Date(y, m, 1);
        const value = `${y}-${String(m + 1).padStart(2, '0')}`;
        const label = date.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
        options.push({ value, label });
      }
    }
    return options;
  }, []);

  const yearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const yearsSet = new Set<number>();
    yearsSet.add(currentYear);
    events.forEach(ev => {
      if (ev.start_date) {
        const y = parseInt(ev.start_date.slice(0, 4), 10);
        if (!isNaN(y)) yearsSet.add(y);
      }
    });
    return Array.from(yearsSet).sort((a, b) => b - a);
  }, [events]);

  const handleTabChange = (newTab: TabType) => {
    setActiveTab(newTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const stats = useMemo(() => {
    const totalEvents = events.length;
    const openRegistrations = events.filter(e => {
      if (!e.is_management_enabled) return false;
      const now = new Date();
      now.setHours(0, 0, 0, 0);
      const end = new Date(e.end_date);
      end.setHours(0, 0, 0, 0);
      return now <= end;
    }).length;
    
    return { totalEvents, openRegistrations };
  }, [events]);

  if (availableTabs.length === 0) {
    return (
      <div className="py-20 text-center text-neutral-500 dark:text-neutral-400">
        <i className="fas fa-lock text-2xl text-neutral-400 dark:text-neutral-600 mb-3 block"></i>
        <p className="text-sm font-semibold">Nessuna sezione gare abilitata per il tuo account.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      {/* Sticky Header Section */}
      <div className="sticky top-[var(--header-top)] z-[100] bg-[#ffffff]/95 dark:bg-neutral-950/95 backdrop-blur-md -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-2 sm:py-2.5 space-y-2 border-b border-neutral-200 dark:border-neutral-800 transition-all duration-300">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col">
            <h2 className="text-base sm:text-lg font-extrabold text-neutral-900 dark:text-[#ffffff] tracking-tight flex items-center gap-2">
              <i className={`fas ${activeTab === 'risultati' ? 'fa-trophy' : 'fa-calendar-alt'} text-[#c2410c] dark:text-[#fb923c]`}></i>
              {activeTab === 'eventi' ? t('tab_events') : 
               activeTab === 'le-tue-gare' ? t('your_competitions_title') : 
               activeTab === 'iscrizione' ? t('tab_registration') : 
               activeTab === 'risultati' ? t('tab_results') : 
               activeTab === 'gestione' ? t('tab_management') : t('races_plural')}
            </h2>
            <p className="text-[10px] text-neutral-500 dark:text-neutral-400 font-semibold uppercase tracking-wider">
              {activeTab === 'eventi' ? t('events_desc') : 
               activeTab === 'le-tue-gare' ? (user?.role === 'society' ? t('society_monitoring_desc') : t('managed_races_society_desc')) : 
               activeTab === 'iscrizione' ? t('open_registrations_desc') : 
               activeTab === 'risultati' ? t('results_desc') : 
               activeTab === 'gestione' ? t('management_panel_desc') : ''}
            </p>
          </div>
          <div className="flex gap-2">
            <div className="bg-neutral-100 dark:bg-neutral-900 px-3 py-1 rounded-xl border border-neutral-200 dark:border-neutral-800 tabular-nums">
              <p className="text-[8px] text-neutral-500 dark:text-neutral-400 font-bold uppercase tracking-wider">{t('tab_events')}</p>
              <p className="text-xs font-extrabold text-neutral-900 dark:text-[#ffffff]">{stats.totalEvents}</p>
            </div>
            <div className="bg-neutral-100 dark:bg-neutral-900 px-3 py-1 rounded-xl border border-neutral-200 dark:border-neutral-800 tabular-nums">
              <p className="text-[8px] text-neutral-500 dark:text-neutral-400 font-bold uppercase tracking-wider">{t('open_registrations_label')}</p>
              <p className="text-xs font-extrabold text-neutral-900 dark:text-[#ffffff]">{stats.openRegistrations}</p>
            </div>
          </div>
        </div>

        <div className="relative flex items-center group/tabs">
          <div ref={tabsRef} className="flex-1 flex bg-neutral-100 dark:bg-neutral-900 p-1 rounded-xl gap-1 border border-neutral-200 dark:border-neutral-800 overflow-x-auto no-scrollbar scroll-shadows">
            {availableTabs.map((tab) => (
              <button 
                key={tab}
                data-tab={tab}
                onClick={() => handleTabChange(tab)} 
                className={`flex-1 min-w-[100px] py-2 rounded-lg text-[10px] font-bold transition-all whitespace-nowrap uppercase tracking-wider ${activeTab === tab ? 'bg-orange-600 text-white shadow-sm' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] hover:bg-neutral-200/60 dark:hover:bg-neutral-800/60'}`}
              >
                {tab === 'eventi' ? t('tab_events') : 
                 tab === 'iscrizione' ? t('tab_registration') : 
                 tab === 'risultati' ? t('tab_results') : 
                 tab === 'gestione' ? t('tab_management') : 
                 tab === 'regionali' ? 'Regionali' :
                 tab === 'le-tue-gare' ? t('your_competitions_title') : tab}
              </button>
            ))}
          </div>
        </div>

        {/* Action Buttons Row */}
        {true && (
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-2">
              <button 
                onClick={() => setShowFilters(!showFilters)}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all border ${showFilters ? 'bg-orange-600/10 border-orange-500/40 text-[#c2410c] dark:text-[#fb923c]' : 'bg-neutral-100 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-orange-600'}`}
              >
                <i className={`fas fa-sliders-h ${showFilters ? 'rotate-180 text-orange-600 dark:text-orange-400' : ''} transition-transform`}></i>
                {t('filters_label')}
              </button>

              {user?.role === 'admin' && activeTab === 'eventi' && (
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => setExportTrigger(prev => prev + 1)}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-[#ffffff] border border-neutral-200 dark:border-neutral-800 text-[10px] font-bold uppercase tracking-wider transition-all"
                    title={t('export_label')}
                  >
                    <i className="fas fa-file-excel text-emerald-600 dark:text-emerald-400"></i>
                    <span className="hidden sm:inline">{t('export_label')}</span>
                  </button>
                  <button 
                    onClick={() => setImportTrigger(prev => prev + 1)}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-[#ffffff] border border-neutral-200 dark:border-neutral-800 text-[10px] font-bold uppercase tracking-wider transition-all"
                    title={t('import_label')}
                  >
                    <i className="fas fa-file-import text-blue-600 dark:text-blue-400"></i>
                    <span className="hidden sm:inline">{t('import_label')}</span>
                  </button>
                  <button 
                    onClick={() => setTemplateTrigger(prev => prev + 1)}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-[#ffffff] border border-neutral-200 dark:border-neutral-800 text-[10px] font-bold uppercase tracking-wider transition-all"
                    title="Scarica il modello Excel per l'importazione delle gare"
                  >
                    <i className="fas fa-file-download text-orange-600 dark:text-orange-400"></i>
                    <span className="hidden sm:inline">Modello Excel</span>
                  </button>
                </div>
              )}
            </div>

            {activeTab === 'eventi' && (
              <div className="flex bg-neutral-100 dark:bg-neutral-900 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800">
                <button 
                  onClick={() => setViewMode('calendar')} 
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${viewMode === 'calendar' ? 'bg-orange-600 text-white shadow-sm' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
                >
                  <i className="fas fa-calendar-alt"></i>
                  <span className="hidden sm:inline">{t('calendar_label_short')}</span>
                </button>
                <button 
                  onClick={() => setViewMode('list')} 
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${viewMode === 'list' ? 'bg-orange-600 text-white shadow-sm' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
                >
                  <i className="fas fa-list"></i>
                  <span className="hidden sm:inline">{t('list_label_short')}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Filters Section (Sticky) */}
        <AnimatePresence>
          {showFilters && (
            <motion.div 
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="relative z-50"
            >
              <div className={`grid grid-cols-1 ${user?.role === 'admin' ? 'sm:grid-cols-3 md:grid-cols-5' : 'sm:grid-cols-2 md:grid-cols-4'} gap-3 pt-2 pb-1`}>
                <div className="space-y-1 relative z-30">
                  <label className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">{t('society_tav_label')}</label>
                  <SocietySearch 
                    value={filterSociety}
                    onChange={setFilterSociety}
                    societies={societies}
                    placeholder={t('all_societies')}
                    className="bg-neutral-50 dark:bg-neutral-900 !py-1.5 !text-[11px] !px-3"
                  />
                </div>
                <div className="space-y-1 relative z-20">
                  <label className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">{t('discipline')}</label>
                  <div className="relative group">
                    <select 
                      value={filterDiscipline} 
                      onChange={e => setFilterDiscipline(e.target.value)} 
                      className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3 py-1.5 text-neutral-900 dark:text-[#ffffff] text-[11px] focus:border-orange-600 outline-none transition-all appearance-none"
                    >
                      <option value="">{t('all_disciplines')}</option>
                      {Object.values(Discipline).filter(d => (d as string) !== Discipline.TRAINING && (d as string) !== 'Allenamento / Pratica').map(d => <option key={d} value={d}>{t(d)}</option>)}
                    </select>
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-500">
                      <i className="fas fa-chevron-down text-[8px]"></i>
                    </div>
                  </div>
                </div>
                <div className="space-y-1 relative z-15">
                  <label className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">{t('year_label')}</label>
                  <div className="relative group">
                    <select 
                      value={filterYear} 
                      onChange={e => setFilterYear(e.target.value)} 
                      className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3 py-1.5 text-neutral-900 dark:text-[#ffffff] text-[11px] focus:border-orange-600 outline-none transition-all appearance-none"
                    >
                      <option value="">{language === 'it' ? 'Tutti gli anni' : 'All years'}</option>
                      {yearOptions.map(y => (
                        <option key={y} value={y.toString()}>{y}</option>
                      ))}
                    </select>
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-500">
                      <i className="fas fa-chevron-down text-[8px]"></i>
                    </div>
                  </div>
                </div>
                <div className="space-y-1 relative z-10">
                  <label className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">{t('month')}</label>
                  <div className="relative group">
                    <select 
                      value={filterMonth} 
                      onChange={e => setFilterMonth(e.target.value)} 
                      className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3 py-1.5 text-neutral-900 dark:text-[#ffffff] text-[11px] focus:border-orange-600 outline-none transition-all appearance-none"
                    >
                      <option value="">{t('all_months')}</option>
                      {monthOptions.map(opt => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-500">
                      <i className="fas fa-chevron-down text-[8px]"></i>
                    </div>
                  </div>
                </div>
                {user?.role === 'admin' && (
                  <div className="space-y-1 relative z-10">
                    <label className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">
                      {language === 'it' ? 'Stato Attivazione' : 'Activation Status'}
                    </label>
                    <div className="relative group">
                      <select 
                        value={filterActivation} 
                        onChange={e => setFilterActivation(e.target.value)} 
                        className="w-full bg-neutral-50 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3 py-1.5 text-neutral-900 dark:text-[#ffffff] text-[11px] focus:border-orange-600 outline-none transition-all appearance-none"
                      >
                        <option value="">{language === 'it' ? 'Tutte' : 'All'}</option>
                        <option value="activated">{language === 'it' ? 'Attivate' : 'Activated'}</option>
                        <option value="to_activate">{language === 'it' ? 'Da attivare' : 'To activate'}</option>
                      </select>
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-500">
                        <i className="fas fa-chevron-down text-[8px]"></i>
                      </div>
                    </div>
                  </div>
                )}
              </div>
              <div className="flex justify-end pb-1">
                <button 
                  onClick={() => { setFilterSociety(''); setFilterDiscipline(''); setFilterYear(''); setFilterMonth(''); setFilterActivation(''); }}
                  className="text-[10px] font-bold text-[#c2410c] dark:text-[#fb923c] uppercase tracking-wider hover:underline transition-colors"
                >
                  {t('reset_filters')}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="min-h-[60vh]">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            {activeTab === 'eventi' && (
              <EventsManager 
                user={user} 
                token={token} 
                societies={societies} 
                initialEvents={events}
                userRegistrations={userRegistrations}
                onParticipate={onParticipate}
                onCreateTeam={onCreateTeam}
                onEditRegistration={onEditRegistration}
                initialEventId={initialEventId}
                onInitialEventHandled={onInitialEventHandled}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                showFilters={showFilters}
                onShowFiltersChange={setShowFilters}
                exportTrigger={exportTrigger}
                importTrigger={importTrigger}
                templateTrigger={templateTrigger}
                filterSociety={filterSociety}
                onFilterSocietyChange={setFilterSociety}
                filterDiscipline={filterDiscipline}
                onFilterDisciplineChange={setFilterDiscipline}
                filterYear={filterYear}
                onFilterYearChange={setFilterYear}
                filterMonth={filterMonth}
                onFilterMonthChange={setFilterMonth}
                filterActivation={filterActivation}
                onFilterActivationChange={setFilterActivation}
                hideViewSwitcher={true}
                hideHeader={true}
                appSettings={appSettings}
                onToggleFAB={user?.role === 'society' ? undefined : onToggleFAB}
                newEventTrigger={newEventTrigger}
                isSubPage={true}
                onSocietyClick={onSocietyClick}
                onRefresh={onRefresh}
              />
            )}

            {activeTab === 'le-tue-gare' && user?.role === 'society' && (
              <div className="relative">
                <EventsManager 
                  user={user} 
                  token={token} 
                  societies={societies} 
                  initialEvents={events}
                  userRegistrations={userRegistrations}
                  onParticipate={onParticipate}
                  onCreateTeam={onCreateTeam}
                  onEditRegistration={onEditRegistration}
                  restrictToSociety={true}
                  initialViewMode="list"
                  hideViewSwitcher={true}
                  hideHeader={true}
                  showFilters={showFilters}
                  onShowFiltersChange={setShowFilters}
                  exportTrigger={exportTrigger}
                  importTrigger={importTrigger}
                  filterSociety={filterSociety}
                  onFilterSocietyChange={setFilterSociety}
                  filterDiscipline={filterDiscipline}
                  onFilterDisciplineChange={setFilterDiscipline}
                  filterYear={filterYear}
                  onFilterYearChange={setFilterYear}
                  filterMonth={filterMonth}
                  onFilterMonthChange={setFilterMonth}
                  filterActivation={filterActivation}
                  onFilterActivationChange={setFilterActivation}
                  appSettings={appSettings}
                  onToggleFAB={onToggleFAB}
                  newEventTrigger={newEventTrigger}
                  isSubPage={true}
                  onSocietyClick={onSocietyClick}
                  onRefresh={onRefresh}
                />
              </div>
            )}

            {activeTab === 'iscrizione' && (
              <EventsManager 
                user={user} 
                token={token} 
                societies={societies} 
                initialEvents={events}
                userRegistrations={userRegistrations}
                onParticipate={onParticipate}
                onCreateTeam={onCreateTeam}
                onEditRegistration={onEditRegistration}
                initialEventId={initialEventId}
                onInitialEventHandled={onInitialEventHandled}
                initialViewMode="list"
                hideViewSwitcher={true}
                hideHeader={true}
                showFilters={showFilters}
                onShowFiltersChange={setShowFilters}
                exportTrigger={exportTrigger}
                importTrigger={importTrigger}
                filterSociety={filterSociety}
                onFilterSocietyChange={setFilterSociety}
                filterDiscipline={filterDiscipline}
                onFilterDisciplineChange={setFilterDiscipline}
                filterYear={filterYear}
                onFilterYearChange={setFilterYear}
                filterMonth={filterMonth}
                onFilterMonthChange={setFilterMonth}
                filterActivation={filterActivation}
                onFilterActivationChange={setFilterActivation}
                filterRegistrationOpen={true}
                appSettings={appSettings}
                isSubPage={true}
                onSocietyClick={onSocietyClick}
                onRefresh={onRefresh}
              />
            )}

            {activeTab === 'risultati' && (
              <EventsManager 
                user={user} 
                token={token} 
                societies={societies} 
                initialEvents={events}
                onParticipate={onParticipate}
                onCreateTeam={onCreateTeam}
                initialViewMode="results"
                hideViewSwitcher={true}
                hideHeader={true}
                showFilters={showFilters}
                onShowFiltersChange={setShowFilters}
                exportTrigger={exportTrigger}
                importTrigger={importTrigger}
                filterSociety={filterSociety}
                onFilterSocietyChange={setFilterSociety}
                filterDiscipline={filterDiscipline}
                onFilterDisciplineChange={setFilterDiscipline}
                filterYear={filterYear}
                onFilterYearChange={setFilterYear}
                filterMonth={filterMonth}
                onFilterMonthChange={setFilterMonth}
                filterActivation={filterActivation}
                onFilterActivationChange={setFilterActivation}
                appSettings={appSettings}
                isSubPage={true}
                onSocietyClick={onSocietyClick}
                onRefresh={onRefresh}
              />
            )}

            {activeTab === 'gestione' && (user?.role === 'admin' || user?.role === 'society') && (
              <EventsManager 
                user={user} 
                token={token} 
                societies={societies} 
                initialEvents={events}
                onParticipate={onParticipate}
                onCreateTeam={onCreateTeam}
                initialViewMode="managed"
                hideViewSwitcher={true}
                hideHeader={true}
                showFilters={showFilters}
                onShowFiltersChange={setShowFilters}
                exportTrigger={exportTrigger}
                importTrigger={importTrigger}
                newEventTrigger={newEventTrigger}
                filterSociety={filterSociety}
                onFilterSocietyChange={setFilterSociety}
                filterDiscipline={filterDiscipline}
                onFilterDisciplineChange={setFilterDiscipline}
                filterYear={filterYear}
                onFilterYearChange={setFilterYear}
                filterMonth={filterMonth}
                onFilterMonthChange={setFilterMonth}
                filterActivation={filterActivation}
                onFilterActivationChange={setFilterActivation}
                appSettings={appSettings}
                isSubPage={true}
                onSocietyClick={onSocietyClick}
                onRefresh={onRefresh}
              />
            )}

            {activeTab === 'regionali' && (
              <RegionalChampionships 
                user={user}
                token={token}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};

export default GarePage;
