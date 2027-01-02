import React, { useState, useMemo, useEffect, useRef } from 'react';
// Force rebuild to resolve dynamic import issue
import { motion, AnimatePresence } from 'motion/react';
import HistoryList from './HistoryList';
import Dashboard from './Dashboard';
import AICoachPage from './AICoachPage';
import FriendlyChallenges from './FriendlyChallenges';
import CommunityHub from './CommunityHub';
import { useLanguage } from '../contexts/LanguageContext';
import { isMakeABreak } from '../lib/makeABreak';
import { hasSectionAccess } from '../lib/sectionAccess';
import { normalizeDiscipline } from '../types';

interface LeTueGarePageProps {
  user: any;
  token: string;
  competitions: any[];
  events: any[];
  societies: any[];
  cartridges: any[];
  appSettings?: any;
  onDeleteCompetition: (id: string) => void;
  onEditCompetition: (comp: any) => void;
  onUpdateCompetition: (comp: any) => void;
  onSocietyClick: (name: string) => void;
  onNavigate: (view: any, tab?: string) => void;
  onTabChange?: (tab: string) => void;
  initialTab?: string;
  loading?: boolean;
}

const LeTueGareSkeleton = () => {
  return (
    <div className="space-y-4 animate-pulse pt-2">
      {/* Sticky Header Skeleton Section */}
      <div className="bg-[#ffffff]/95 dark:bg-neutral-950/95 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-2.5 sm:py-3.5 space-y-3 border-b border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center justify-between">
          <div className="h-6 w-40 bg-neutral-200 dark:bg-neutral-800 rounded-lg"></div>
          <div className="flex gap-2">
            <div className="h-9 w-14 bg-neutral-200 dark:bg-neutral-800 rounded-xl"></div>
            <div className="h-9 w-14 bg-neutral-200 dark:bg-neutral-800 rounded-xl"></div>
          </div>
        </div>
        
        {/* Tab switcher skeleton */}
        <div className="h-10 bg-neutral-100 dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800"></div>
        
        {/* Action row skeleton */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="h-8 w-24 bg-neutral-200 dark:bg-neutral-800 rounded-xl"></div>
          <div className="h-8 w-24 bg-neutral-200 dark:bg-neutral-800 rounded-xl"></div>
        </div>
      </div>

      {/* List of competition card skeletons */}
      <div className="space-y-4 pt-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 flex flex-col sm:flex-row justify-between gap-4 relative overflow-hidden">
            <div className="flex-1 min-w-0 space-y-3">
              <div className="flex gap-2">
                <div className="h-4 w-12 bg-neutral-200 dark:bg-neutral-800 rounded"></div>
                <div className="h-4 w-16 bg-neutral-200 dark:bg-neutral-800 rounded"></div>
                <div className="h-4 w-10 bg-neutral-200 dark:bg-neutral-800 rounded"></div>
              </div>
              <div className="h-5 w-2/3 bg-neutral-200 dark:bg-neutral-800 rounded-lg"></div>
              <div className="h-3 w-1/3 bg-neutral-200 dark:bg-neutral-800 rounded"></div>
              <div className="flex gap-1.5 pt-1">
                <div className="h-6 w-32 bg-neutral-100 dark:bg-neutral-800 rounded-lg border border-neutral-200 dark:border-neutral-800"></div>
              </div>
            </div>
            <div className="flex flex-col items-start sm:items-end justify-between shrink-0 gap-2">
              <div className="h-3.5 w-24 bg-neutral-200 dark:bg-neutral-800 rounded"></div>
              <div className="flex items-baseline gap-1.5 mt-auto">
                <div className="h-7 w-12 bg-neutral-200 dark:bg-neutral-800 rounded-lg"></div>
                <div className="h-4 w-10 bg-neutral-200 dark:bg-neutral-800 rounded"></div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

const LeTueGarePage: React.FC<LeTueGarePageProps> = ({
  user, token, competitions, events, societies, cartridges, appSettings,
  onDeleteCompetition, onEditCompetition, onUpdateCompetition,
  onSocietyClick, onNavigate, onTabChange, initialTab, loading = false
}) => {
  const { t } = useLanguage();

  const availableTabs = useMemo(() => {
    const tabs: ('history' | 'report' | 'challenges' | 'community' | 'coach')[] = [];
    if (user?.role !== 'society') {
      if (hasSectionAccess(appSettings, 'le_tue_gare', user)) tabs.push('history');
      if (hasSectionAccess(appSettings, 'report', user)) tabs.push('report');
      if (hasSectionAccess(appSettings, 'challenges', user)) tabs.push('challenges');
      if (hasSectionAccess(appSettings, 'community', user)) tabs.push('community');
    }
    if (hasSectionAccess(appSettings, 'ai_coach', user)) tabs.push('coach');
    return tabs;
  }, [user, appSettings]);

  const [activeTab, setActiveTab] = useState<'history' | 'report' | 'challenges' | 'community' | 'coach'>(
    (initialTab === 'history' || initialTab === 'report' || initialTab === 'challenges' || initialTab === 'community' || initialTab === 'coach') 
      ? initialTab 
      : 'history'
  );

  useEffect(() => {
    if (initialTab && (initialTab === 'history' || initialTab === 'report' || initialTab === 'challenges' || initialTab === 'community' || initialTab === 'coach')) {
      if (availableTabs.includes(initialTab)) {
        setActiveTab(initialTab);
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

  const currentYearStr = String(new Date().getFullYear());
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [showFilters, setShowFilters] = useState(false);
  const [filterYear, setFilterYear] = useState<string>(currentYearStr);
  const [filterLevel, setFilterLevel] = useState<string>('ALL');
  const [filterLocation, setFilterLocation] = useState('ALL');
  const [filterDiscipline, setFilterDiscipline] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'CONCLUDED' | 'UPCOMING'>('ALL');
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

  const handleTabChange = (newTab: 'history' | 'report' | 'challenges' | 'community' | 'coach') => {
    setActiveTab(newTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    onTabChange?.(activeTab);
  }, [activeTab, onTabChange]);

  const getCompYear = (dateVal: any): string => {
    const m = String(dateVal || '').match(/^(\d{4})/);
    if (m) return m[1];
    const d = new Date(dateVal);
    return Number.isNaN(d.getTime()) ? '' : String(d.getFullYear());
  };

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filterYear !== 'ALL') count++;
    if (filterLevel !== 'ALL') count++;
    if (filterDiscipline !== 'ALL') count++;
    if (filterLocation !== 'ALL') count++;
    if (filterStatus !== 'ALL') count++;
    return count;
  }, [filterYear, filterLevel, filterDiscipline, filterLocation, filterStatus]);

  const stats = useMemo(() => {
    const scoped = competitions.filter((c) => {
      const matchYear = filterYear === 'ALL' || getCompYear(c.date) === filterYear;
      const isTrain =
        c.discipline === 'Allenamento / Pratica' ||
        c.discipline === 'Allenamento' ||
        c.level === 'Allenamento / Pratica';
      const matchLevel =
        filterLevel === 'ALL'
          ? true
          : filterLevel === 'Allenamento / Pratica'
            ? isTrain
            : !isTrain && String(c.level || '').toLowerCase() === filterLevel.toLowerCase();
      const matchDisc =
        filterDiscipline === 'ALL' ||
        normalizeDiscipline(c.discipline) === normalizeDiscipline(filterDiscipline);
      return matchYear && matchLevel && matchDisc;
    });

    const totalGare = scoped.length;
    // Consider only competitions that have results entered (score > 0)
    const competitionsWithResults = scoped.filter(c => (c.totalScore || 0) > 0);
    
    const totalPiattelli = competitionsWithResults.reduce((acc, c) => {
      const maxScore = isMakeABreak(c.discipline) ? ((c.scores && c.scores.length > 0) ? c.scores.length * 60 : Math.ceil((c.totalTargets || 100) / 25) * 60) : (c.totalTargets || 0);
      return acc + maxScore;
    }, 0);
    const totalRotti = competitionsWithResults.reduce((acc, c) => acc + (c.totalScore || 0), 0);
    const media = totalPiattelli > 0 ? (totalRotti / totalPiattelli * 100).toFixed(1) : '0.0';
    
    return { totalGare, totalRotti, media };
  }, [competitions, filterYear, filterLevel, filterDiscipline]);

  if (loading) {
    return <LeTueGareSkeleton />;
  }

  if (availableTabs.length === 0) {
    return (
      <div className="py-20 text-center text-neutral-500 dark:text-neutral-400">
        <i className="fas fa-lock text-2xl text-neutral-400 dark:text-neutral-600 mb-3 block"></i>
        <p className="text-sm font-semibold">Nessuna sotto-sezione abilitata per il tuo account.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Sticky Header Section */}
      <div className="sticky top-[var(--header-top)] z-40 bg-[#ffffff]/95 dark:bg-neutral-950/95 backdrop-blur-md -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-2 sm:py-2.5 space-y-2 border-b border-neutral-200 dark:border-neutral-800 transition-all duration-300">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg sm:text-xl font-extrabold text-neutral-900 dark:text-[#ffffff] tracking-tight flex items-center gap-2">
            <i className="fas fa-list-ul text-[#c2410c] dark:text-[#fb923c]"></i>
            {t('your_competitions_title')}
          </h2>
          <div className="flex items-center gap-2">
            <div className="flex gap-2">
              <div className="bg-neutral-100 dark:bg-neutral-900 px-3 py-1 rounded-xl border border-neutral-200 dark:border-neutral-800 tabular-nums">
                <p className="text-[8px] text-neutral-500 dark:text-neutral-400 font-bold uppercase tracking-wider">{t('competitions_label')}</p>
                <p className="text-xs font-extrabold text-neutral-900 dark:text-[#ffffff]">{stats.totalGare}</p>
              </div>
              <div className="bg-neutral-100 dark:bg-neutral-900 px-3 py-1 rounded-xl border border-neutral-200 dark:border-neutral-800 tabular-nums">
                <p className="text-[8px] text-neutral-500 dark:text-neutral-400 font-bold uppercase tracking-wider">{t('average_label')}</p>
                <p className="text-xs font-extrabold text-neutral-900 dark:text-[#ffffff]">{stats.media}%</p>
              </div>
            </div>
          </div>
        </div>

        <div ref={tabsRef} className="flex bg-neutral-100 dark:bg-neutral-900 p-1 rounded-xl gap-1 border border-neutral-200 dark:border-neutral-800 overflow-x-auto no-scrollbar scroll-shadows">
          {availableTabs.map((tab) => (
            <button 
              key={tab}
              data-tab={tab}
              onClick={() => handleTabChange(tab)} 
              className={`flex-1 min-w-[100px] py-2 rounded-lg text-[10px] font-bold transition-all whitespace-nowrap uppercase tracking-wider ${activeTab === tab ? 'bg-orange-600 text-white shadow-sm' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] hover:bg-neutral-200/60 dark:hover:bg-neutral-800/60'}`}
            >
              {tab === 'history' ? t('competitions_trainings_tab') : tab === 'report' ? t('report_tab') : tab === 'challenges' ? 'Sfide tra Amici' : tab === 'community' ? 'Community' : t('coach_ai_tab')}
            </button>
          ))}
        </div>

        {/* Action Buttons Row - Align with GarePage */}
        {activeTab === 'history' && (
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button 
              onClick={() => setShowFilters(!showFilters)}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all border ${showFilters ? 'bg-orange-600/10 border-orange-500/40 text-[#c2410c] dark:text-[#fb923c]' : 'bg-neutral-100 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-orange-600'}`}
            >
              <i className={`fas fa-sliders-h ${showFilters ? 'rotate-180 text-orange-600 dark:text-orange-400' : ''} transition-transform`}></i>
              <span>{t('filters_label')}</span>
              {activeFilterCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-md bg-orange-600 text-white text-[9px] font-black tabular-nums leading-none">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <div className="flex bg-neutral-100 dark:bg-neutral-900 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800">
              <button 
                onClick={() => setViewMode('list')} 
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${viewMode === 'list' ? 'bg-orange-600 text-white shadow-sm' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
              >
                <i className="fas fa-list"></i>
                <span className="hidden sm:inline">{t('list_label_short')}</span>
              </button>
              <button 
                onClick={() => setViewMode('calendar')} 
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${viewMode === 'calendar' ? 'bg-orange-600 text-white shadow-sm' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
              >
                <i className="fas fa-calendar-alt"></i>
                <span className="hidden sm:inline">{t('calendar_label_short')}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="pt-2">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            {activeTab === 'history' && user?.role !== 'society' && (
              <HistoryList 
                competitions={competitions} 
                events={events}
                societies={societies}
                onDelete={onDeleteCompetition}
                onEdit={onEditCompetition}
                onUpdate={onUpdateCompetition}
                onSocietyClick={onSocietyClick}
                user={user}
                token={token}
                viewModeProp={viewMode}
                onViewModeChange={setViewMode}
                showFiltersProp={showFilters}
                onShowFiltersChange={setShowFilters}
                filterYearProp={filterYear}
                onFilterYearChange={setFilterYear}
                filterLevelProp={filterLevel}
                onFilterLevelChange={setFilterLevel}
                filterDisciplineProp={filterDiscipline}
                onFilterDisciplineChange={setFilterDiscipline}
                filterLocationProp={filterLocation}
                onFilterLocationChange={setFilterLocation}
                filterStatusProp={filterStatus}
                onFilterStatusChange={setFilterStatus}
                hideHeader={true}
              />
            )}
            
            {activeTab === 'report' && user?.role !== 'society' && (
              <Dashboard 
                competitions={competitions} 
                societies={societies}
                events={events}
                user={user} 
                filterYearProp={filterYear}
                onFilterYearChange={setFilterYear}
                filterLevelProp={filterLevel}
                onFilterLevelChange={setFilterLevel}
                filterDisciplineProp={filterDiscipline}
                onFilterDisciplineChange={setFilterDiscipline}
                onAddClick={() => onNavigate('new')} 
                onCoachClick={() => handleTabChange('coach')}
                onNavigate={onNavigate}
              />
            )}

            {activeTab === 'challenges' && user?.role !== 'society' && (
              <FriendlyChallenges user={user} token={token} societies={societies} />
            )}

            {activeTab === 'community' && user?.role !== 'society' && (
              <CommunityHub
                user={user}
                token={token}
                societies={societies}
                onOpenChallengesTab={() => handleTabChange('challenges')}
              />
            )}

            {activeTab === 'coach' && (
              <AICoachPage competitions={competitions} cartridges={cartridges} user={user} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};

export default LeTueGarePage;
