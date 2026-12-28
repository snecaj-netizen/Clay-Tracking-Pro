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
  inAdminConsole?: boolean;
}

type TabType = 'eventi' | 'le-tue-gare' | 'iscrizione' | 'gestione' | 'regionali';

const GarePage: React.FC<GarePageProps> = ({
  user, token, societies, events, userRegistrations = [], onParticipate, onCreateTeam, onEditRegistration,
  initialEventId, onInitialEventHandled, initialViewMode, onInitialViewModeHandled, appSettings,
  onCreateEventTrigger, onToggleFAB, onTabChange, onSocietyClick, onRefresh, inAdminConsole = false
}) => {
  const { t, language } = useLanguage();
  const [activeTab, setActiveTab] = useState<TabType>('eventi');
  const [viewMode, setViewMode] = useState<'list' | 'calendar' | 'results' | 'managed' | 'portal' | 'attivazione'>(inAdminConsole ? 'list' : 'calendar');
  const [showFilters, setShowFilters] = useState(true);
  const [exportTrigger, setExportTrigger] = useState(0);
  const [importTrigger, setImportTrigger] = useState(0);
  const [templateTrigger, setTemplateTrigger] = useState(0);
  const [fitav2027Trigger, setFitav2027Trigger] = useState(0);
  const [newEventTrigger, setNewEventTrigger] = useState(0);
  const [filterSociety, setFilterSociety] = useState('');
  const [filterDiscipline, setFilterDiscipline] = useState('');
  const [filterYear, setFilterYear] = useState<string>(new Date().getFullYear().toString());
  const [filterMonth, setFilterMonth] = useState('');
  const [filterActivation, setFilterActivation] = useState('');
  const [visibleEventsCount, setVisibleEventsCount] = useState<number>(events.length);
  const [regionalCount, setRegionalCount] = useState<number>(0);
  const hasInitializedYearRef = useRef(false);
  const tabsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (hasInitializedYearRef.current || events.length === 0) return;
    hasInitializedYearRef.current = true;
    const now = new Date();
    const currYear = String(now.getFullYear());
    const nextYear = String(now.getFullYear() + 1);
    const todayStr = now.toISOString().split('T')[0];
    if (filterYear === currYear) {
      const hasCurrentUpcoming = events.some(e => {
        const start = (e.start_date || '').toString().split('T')[0];
        const end = (e.end_date || e.start_date || '').toString().split('T')[0];
        return start.slice(0, 4) === currYear && !!end && end >= todayStr;
      });
      const hasNextYearEvents = events.some(e => (e.start_date || '').toString().split('T')[0].slice(0, 4) === nextYear);
      if (!hasCurrentUpcoming && hasNextYearEvents) {
        setFilterYear(nextYear);
      }
    }
  }, [events, filterYear]);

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

  const activeFiltersCount = useMemo(() => {
    const currentYear = new Date().getFullYear().toString();
    let count = 0;
    if (filterSociety) count++;
    if (filterDiscipline) count++;
    if (filterMonth) count++;
    if (filterActivation) count++;
    if (filterYear && filterYear !== currentYear) count++;
    return count;
  }, [filterSociety, filterDiscipline, filterYear, filterMonth, filterActivation]);

  const hasAnyFilter = activeFiltersCount > 0 || Boolean(filterYear);

  const openRegistrationEvents = useMemo(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return events.filter(e => {
      if (!e.is_management_enabled) return false;
      const rawEnd = (e.end_date || e.start_date || '').toString().split('T')[0];
      if (!rawEnd) return false;
      const end = new Date(`${rawEnd}T00:00:00`);
      if (isNaN(end.getTime())) return false;
      return now <= end;
    });
  }, [events]);

  const stats = useMemo(() => {
    const totalEvents = activeTab === 'regionali' ? regionalCount : visibleEventsCount;
    return { totalEvents, openRegistrations: openRegistrationEvents.length };
  }, [activeTab, regionalCount, visibleEventsCount, openRegistrationEvents.length]);

  const canOpenRegistrationsPage = stats.openRegistrations > 0 && availableTabs.includes('iscrizione');

  const handleOpenRegistrationsWidgetClick = () => {
    if (!canOpenRegistrationsPage) return;
    const matchesCurrentFilters = openRegistrationEvents.some(e => {
      const start = (e.start_date || '').toString().split('T')[0];
      if (filterYear && start.slice(0, 4) !== filterYear) return false;
      if (filterMonth && start.slice(0, 7) !== filterMonth) return false;
      if (filterSociety && (e.location || '').toLowerCase().trim() !== filterSociety.toLowerCase().trim()) return false;
      if (filterDiscipline && e.discipline !== filterDiscipline) return false;
      return true;
    });
    if (!matchesCurrentFilters) {
      setFilterYear('');
      setFilterMonth('');
      setFilterSociety('');
      setFilterDiscipline('');
      setFilterActivation('');
    }
    handleTabChange('iscrizione');
  };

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
      <div className={`sticky top-[var(--header-top)] z-[100] bg-[#ffffff]/95 dark:bg-neutral-950/95 backdrop-blur-md ${inAdminConsole ? '-mx-2 sm:-mx-6 lg:-mx-8 px-2 sm:px-6 lg:px-8' : '-mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8'} py-2 sm:py-2.5 space-y-2 border-b border-neutral-200 dark:border-neutral-800 transition-all duration-300`}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col">
            <h2 className="text-base sm:text-lg font-extrabold text-neutral-900 dark:text-[#ffffff] tracking-tight flex items-center gap-2">
              <i className="fas fa-calendar-alt text-[#c2410c] dark:text-[#fb923c]"></i>
              {activeTab === 'eventi' ? t('tab_events') : 
               activeTab === 'le-tue-gare' ? t('your_competitions_title') : 
               activeTab === 'iscrizione' ? t('tab_registration') : 
               activeTab === 'gestione' ? t('tab_management') : t('races_plural')}
            </h2>
            <p className="text-[10px] text-neutral-500 dark:text-neutral-400 font-semibold uppercase tracking-wider">
              {activeTab === 'eventi' ? t('events_desc') : 
               activeTab === 'le-tue-gare' ? (user?.role === 'society' ? t('society_monitoring_desc') : t('managed_races_society_desc')) : 
               activeTab === 'iscrizione' ? t('open_registrations_desc') : 
               activeTab === 'gestione' ? t('management_panel_desc') : ''}
            </p>
          </div>
          <div className="flex gap-2">
            <div className="bg-neutral-100 dark:bg-neutral-900 px-3 py-1 rounded-xl border border-neutral-200 dark:border-neutral-800 tabular-nums">
              <p className="text-[8px] text-neutral-500 dark:text-neutral-400 font-bold uppercase tracking-wider">{t('tab_events')}</p>
              <p className="text-xs font-extrabold text-neutral-900 dark:text-[#ffffff]">{stats.totalEvents}</p>
            </div>
            {canOpenRegistrationsPage ? (
              <button
                type="button"
                onClick={handleOpenRegistrationsWidgetClick}
                title={language === 'it' ? 'Vai alle iscrizioni aperte' : 'Go to open registrations'}
                className={`text-left px-3 py-1 rounded-xl border tabular-nums transition-all cursor-pointer group ${
                  activeTab === 'iscrizione'
                    ? 'bg-emerald-600/15 border-emerald-500/50 ring-1 ring-emerald-500/40'
                    : 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/35 hover:border-emerald-500/60'
                }`}
              >
                <p className="text-[8px] text-emerald-700 dark:text-emerald-300 font-bold uppercase tracking-wider flex items-center gap-1">
                  <span>{t('open_registrations_label')}</span>
                  <i className="fas fa-arrow-right text-[7px] transition-transform group-hover:translate-x-0.5"></i>
                </p>
                <p className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">{stats.openRegistrations}</p>
              </button>
            ) : (
              <div className="bg-neutral-100 dark:bg-neutral-900 px-3 py-1 rounded-xl border border-neutral-200 dark:border-neutral-800 tabular-nums cursor-default">
                <p className="text-[8px] text-neutral-500 dark:text-neutral-400 font-bold uppercase tracking-wider">{t('open_registrations_label')}</p>
                <p className="text-xs font-extrabold text-neutral-900 dark:text-[#ffffff]">{stats.openRegistrations}</p>
              </div>
            )}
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
                 tab === 'gestione' ? t('tab_management') : 
                 tab === 'regionali' ? 'Regionali' :
                 tab === 'le-tue-gare' ? t('your_competitions_title') : tab}
              </button>
            ))}
          </div>
        </div>

        {/* Action Buttons Row */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 overflow-x-auto no-scrollbar">
            <button 
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              aria-expanded={showFilters}
              className={`flex items-center gap-1.5 sm:gap-2 px-3 py-2 rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all border whitespace-nowrap ${showFilters ? 'bg-orange-600/10 border-orange-500/40 text-[#c2410c] dark:text-[#fb923c]' : 'bg-neutral-100 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-orange-600'}`}
            >
              <i className={`fas fa-sliders-h ${showFilters ? 'text-orange-600 dark:text-orange-400' : ''}`}></i>
              <span>{t('filters_label')}</span>
              {activeFiltersCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-orange-600 text-white text-[9px] font-black leading-none tabular-nums">
                  {activeFiltersCount}
                </span>
              )}
              <i className={`fas fa-chevron-down text-[8px] transition-transform duration-200 ${showFilters ? 'rotate-180' : ''}`}></i>
            </button>

            {user?.role === 'admin' && activeTab === 'eventi' && (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button 
                  type="button"
                  onClick={() => setExportTrigger(prev => prev + 1)}
                  className="flex items-center gap-2 px-2.5 sm:px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-[#ffffff] border border-neutral-200 dark:border-neutral-800 text-[10px] font-bold uppercase tracking-wider transition-all"
                  title={t('export_label')}
                >
                  <i className="fas fa-file-excel text-emerald-600 dark:text-emerald-400"></i>
                  <span className="hidden sm:inline">{t('export_label')}</span>
                </button>
                <button 
                  type="button"
                  onClick={() => setImportTrigger(prev => prev + 1)}
                  className="flex items-center gap-2 px-2.5 sm:px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-[#ffffff] border border-neutral-200 dark:border-neutral-800 text-[10px] font-bold uppercase tracking-wider transition-all"
                  title={t('import_label')}
                >
                  <i className="fas fa-file-import text-blue-600 dark:text-blue-400"></i>
                  <span className="hidden sm:inline">{t('import_label')}</span>
                </button>
                <button 
                  type="button"
                  onClick={() => setTemplateTrigger(prev => prev + 1)}
                  className="flex items-center gap-2 px-2.5 sm:px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-[#ffffff] border border-neutral-200 dark:border-neutral-800 text-[10px] font-bold uppercase tracking-wider transition-all"
                  title="Scarica il modello Excel per l'importazione delle gare"
                >
                  <i className="fas fa-file-download text-orange-600 dark:text-orange-400"></i>
                  <span className="hidden sm:inline">Modello Excel</span>
                </button>
                <button 
                  type="button"
                  onClick={() => setFitav2027Trigger(prev => prev + 1)}
                  className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-orange-600/10 hover:bg-orange-600/20 text-[#c2410c] dark:text-[#fb923c] border border-orange-500/30 text-[10px] font-bold uppercase tracking-wider transition-all whitespace-nowrap"
                  title="Scarica il file Excel FITAV 2027 (27 gare CK/DCK/SP/ES pronte per Importa)"
                >
                  <i className="fas fa-download"></i>
                  <span>FITAV 2027</span>
                </button>
              </div>
            )}
          </div>

          {activeTab === 'eventi' && (
            <div className="flex bg-neutral-100 dark:bg-neutral-900 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800 shrink-0">
              <button 
                type="button"
                onClick={() => setViewMode('calendar')} 
                className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all whitespace-nowrap ${viewMode === 'calendar' ? 'bg-orange-600 text-white shadow-sm' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
              >
                <i className="fas fa-calendar-alt"></i>
                <span className="sm:hidden">Cal</span>
                <span className="hidden sm:inline">{t('calendar_label_short')}</span>
              </button>
              <button 
                type="button"
                onClick={() => setViewMode('list')} 
                className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all whitespace-nowrap ${viewMode === 'list' ? 'bg-orange-600 text-white shadow-sm' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
              >
                <i className="fas fa-list"></i>
                <span className="sm:hidden">{t('list_label_short')}</span>
                <span className="hidden sm:inline">{t('list_label_short')}</span>
              </button>
            </div>
          )}
        </div>

      </div>

      {/* Calendar Disclaimer Notice */}
      {(activeTab === 'eventi' || activeTab === 'iscrizione' || activeTab === 'regionali') && (
        <div
          role="note"
          className="mt-3 flex items-start sm:items-center gap-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-3 py-2.5 sm:px-4 text-xs text-amber-900 dark:text-amber-200"
        >
          <i className="fas fa-info-circle text-amber-600 dark:text-amber-400 mt-0.5 sm:mt-0 shrink-0" aria-hidden="true"></i>
          <p className="font-medium leading-snug">
            {language === 'it'
              ? 'Date e sedi possono subire variazioni. Verifica sempre la conferma ufficiale prima di partecipare.'
              : 'Dates and venues are subject to change. Always check official confirmation before attending.'}
          </p>
        </div>
      )}

      {/* Filters Panel (Scrolls with page so mobile viewport stays spacious) */}
      <AnimatePresence initial={false}>
        {showFilters && (
          <motion.div 
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="relative z-30 mt-3 mb-1 rounded-2xl bg-neutral-50/90 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 px-3 py-3 sm:px-4 sm:py-3.5"
          >
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-300">
                <i className="fas fa-filter text-[#c2410c] dark:text-[#fb923c]"></i>
                <span>{language === 'it' ? 'Filtra gare' : 'Filter competitions'}</span>
                {activeFiltersCount > 0 && (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-orange-600/15 text-[#c2410c] dark:text-[#fb923c] text-[9px] font-black tabular-nums">
                    {activeFiltersCount} {activeFiltersCount === 1 ? (language === 'it' ? 'attivo' : 'active') : (language === 'it' ? 'attivi' : 'active')}
                  </span>
                )}
              </div>
              {hasAnyFilter && (
                <button 
                  type="button"
                  onClick={() => { setFilterSociety(''); setFilterDiscipline(''); setFilterYear(''); setFilterMonth(''); setFilterActivation(''); }}
                  className="flex items-center gap-1.5 text-[10px] font-bold text-[#c2410c] dark:text-[#fb923c] uppercase tracking-wider hover:underline transition-colors"
                >
                  <i className="fas fa-undo-alt text-[9px]"></i>
                  {t('reset_filters')}
                </button>
              )}
            </div>

            <div className={`grid grid-cols-2 ${user?.role === 'admin' ? 'sm:grid-cols-3 md:grid-cols-5' : 'sm:grid-cols-2 md:grid-cols-4'} gap-2.5 sm:gap-3`}>
              <div className="col-span-2 sm:col-span-1 space-y-1 relative z-30">
                <label className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">{t('society_tav_label')}</label>
                <SocietySearch 
                  value={filterSociety}
                  onChange={setFilterSociety}
                  societies={societies}
                  placeholder={t('all_societies')}
                  className="bg-white dark:bg-neutral-950 !py-2 sm:!py-1.5 !text-[12px] sm:!text-[11px] !px-3 min-h-[38px] sm:min-h-0"
                />
              </div>
              <div className="space-y-1 relative z-20">
                <label className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">{t('discipline')}</label>
                <div className="relative group">
                  <select 
                    value={filterDiscipline} 
                    onChange={e => setFilterDiscipline(e.target.value)} 
                    className="w-full min-h-[38px] sm:min-h-0 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3 pr-7 py-2 sm:py-1.5 text-neutral-900 dark:text-[#ffffff] text-[12px] sm:text-[11px] focus:border-orange-600 outline-none transition-all appearance-none"
                  >
                    <option value="">{t('all_disciplines')}</option>
                    {Object.values(Discipline).filter(d => (d as string) !== Discipline.TRAINING && (d as string) !== 'Allenamento / Pratica').map(d => <option key={d} value={d}>{t(d)}</option>)}
                  </select>
                  <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-500">
                    <i className="fas fa-chevron-down text-[9px]"></i>
                  </div>
                </div>
              </div>
              <div className="space-y-1 relative z-15">
                <label className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">{t('year_label')}</label>
                <div className="relative group">
                  <select 
                    value={filterYear} 
                    onChange={e => setFilterYear(e.target.value)} 
                    className="w-full min-h-[38px] sm:min-h-0 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3 pr-7 py-2 sm:py-1.5 text-neutral-900 dark:text-[#ffffff] text-[12px] sm:text-[11px] focus:border-orange-600 outline-none transition-all appearance-none"
                  >
                    <option value="">{language === 'it' ? 'Tutti gli anni' : 'All years'}</option>
                    {yearOptions.map(y => (
                      <option key={y} value={y.toString()}>{y}</option>
                    ))}
                  </select>
                  <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-500">
                    <i className="fas fa-chevron-down text-[9px]"></i>
                  </div>
                </div>
              </div>
              <div className={`${user?.role === 'admin' ? 'col-span-1' : 'col-span-2 sm:col-span-1'} space-y-1 relative z-10`}>
                <label className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">{t('month')}</label>
                <div className="relative group">
                  <select 
                    value={filterMonth} 
                    onChange={e => setFilterMonth(e.target.value)} 
                    className="w-full min-h-[38px] sm:min-h-0 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3 pr-7 py-2 sm:py-1.5 text-neutral-900 dark:text-[#ffffff] text-[12px] sm:text-[11px] focus:border-orange-600 outline-none transition-all appearance-none"
                  >
                    <option value="">{t('all_months')}</option>
                    {monthOptions.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                  <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-500">
                    <i className="fas fa-chevron-down text-[9px]"></i>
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
                      className="w-full min-h-[38px] sm:min-h-0 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3 pr-7 py-2 sm:py-1.5 text-neutral-900 dark:text-[#ffffff] text-[12px] sm:text-[11px] focus:border-orange-600 outline-none transition-all appearance-none"
                    >
                      <option value="">{language === 'it' ? 'Tutte' : 'All'}</option>
                      <option value="activated">{language === 'it' ? 'Attivate' : 'Activated'}</option>
                      <option value="to_activate">{language === 'it' ? 'Da attivare' : 'To activate'}</option>
                    </select>
                    <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-500">
                      <i className="fas fa-chevron-down text-[9px]"></i>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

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
                fitav2027Trigger={fitav2027Trigger}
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
                onVisibleEventsCountChange={setVisibleEventsCount}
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
                  onVisibleEventsCountChange={setVisibleEventsCount}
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
                onVisibleEventsCountChange={setVisibleEventsCount}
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
                onVisibleEventsCountChange={setVisibleEventsCount}
              />
            )}

            {activeTab === 'regionali' && (
              <RegionalChampionships 
                user={user}
                token={token}
                onVisibleCountChange={setRegionalCount}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};

export default GarePage;
