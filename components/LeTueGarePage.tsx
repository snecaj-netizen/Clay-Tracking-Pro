import React, { useState, useMemo, useEffect, useRef } from 'react';
// Force rebuild to resolve dynamic import issue
import { motion, AnimatePresence } from 'motion/react';
import HistoryList from './HistoryList';
import Dashboard from './Dashboard';
import AICoachPage from './AICoachPage';
import FriendlyChallenges from './FriendlyChallenges';
import { useLanguage } from '../contexts/LanguageContext';
import { isMakeABreak } from '../lib/makeABreak';
import { hasSectionAccess } from '../lib/sectionAccess';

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
      <div className="bg-slate-950/95 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-2.5 sm:py-3.5 space-y-3 border-b border-slate-900/50 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="h-6 w-40 bg-slate-800/60 rounded-lg"></div>
          <div className="flex gap-2">
            <div className="h-9 w-14 bg-slate-800/40 rounded-lg"></div>
            <div className="h-9 w-14 bg-slate-800/40 rounded-lg"></div>
          </div>
        </div>
        
        {/* Tab switcher skeleton */}
        <div className="h-10 bg-slate-900 rounded-xl border border-slate-800/60"></div>
        
        {/* Action row skeleton */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="h-8 w-24 bg-slate-800/40 rounded-xl"></div>
          <div className="h-8 w-24 bg-slate-800/40 rounded-xl"></div>
        </div>
      </div>

      {/* List of competition card skeletons */}
      <div className="space-y-4 pt-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="bg-slate-900/30 border border-slate-900 rounded-2xl p-5 flex flex-col sm:flex-row justify-between gap-4 relative overflow-hidden">
            <div className="flex-1 min-w-0 space-y-3">
              {/* Badges/Tags */}
              <div className="flex gap-2">
                <div className="h-4 w-12 bg-slate-800/50 rounded"></div>
                <div className="h-4 w-16 bg-slate-800/40 rounded"></div>
                <div className="h-4 w-10 bg-slate-800/30 rounded"></div>
              </div>
              
              {/* Competition Title */}
              <div className="h-5 w-2/3 bg-slate-800/50 rounded-lg"></div>
              
              {/* Location marker and name */}
              <div className="h-3 w-1/3 bg-slate-800/30 rounded"></div>
              
              {/* Mini Cartridge details tag */}
              <div className="flex gap-1.5 pt-1">
                <div className="h-6 w-32 bg-slate-800/20 rounded-lg border border-slate-900"></div>
              </div>
            </div>
            
            {/* Right scores/details block */}
            <div className="flex flex-col items-start sm:items-end justify-between shrink-0 gap-2">
              {/* Date */}
              <div className="h-3.5 w-24 bg-slate-800/40 rounded"></div>
              
              {/* Score indicator */}
              <div className="flex items-baseline gap-1.5 mt-auto">
                <div className="h-7 w-12 bg-slate-800/60 rounded-lg"></div>
                <div className="h-4 w-10 bg-slate-800/30 rounded"></div>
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
    const tabs: ('history' | 'report' | 'challenges' | 'coach')[] = [];
    if (user?.role !== 'society') {
      if (hasSectionAccess(appSettings, 'le_tue_gare', user)) tabs.push('history');
      if (hasSectionAccess(appSettings, 'report', user)) tabs.push('report');
      if (hasSectionAccess(appSettings, 'challenges', user)) tabs.push('challenges');
    }
    if (hasSectionAccess(appSettings, 'ai_coach', user)) tabs.push('coach');
    return tabs;
  }, [user, appSettings]);

  const [activeTab, setActiveTab] = useState<'history' | 'report' | 'challenges' | 'coach'>(
    (initialTab === 'history' || initialTab === 'report' || initialTab === 'challenges' || initialTab === 'coach') 
      ? initialTab 
      : 'history'
  );

  useEffect(() => {
    if (initialTab && (initialTab === 'history' || initialTab === 'report' || initialTab === 'challenges' || initialTab === 'coach')) {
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

  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [showFilters, setShowFilters] = useState(false);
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

  const handleTabChange = (newTab: 'history' | 'report' | 'challenges' | 'coach') => {
    setActiveTab(newTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    onTabChange?.(activeTab);
  }, [activeTab, onTabChange]);

  const stats = useMemo(() => {
    const totalGare = competitions.length;
    // Consider only competitions that have results entered (score > 0)
    const competitionsWithResults = competitions.filter(c => (c.totalScore || 0) > 0);
    
    const totalPiattelli = competitionsWithResults.reduce((acc, c) => {
      const maxScore = isMakeABreak(c.discipline) ? ((c.scores && c.scores.length > 0) ? c.scores.length * 60 : Math.ceil((c.totalTargets || 100) / 25) * 60) : (c.totalTargets || 0);
      return acc + maxScore;
    }, 0);
    const totalRotti = competitionsWithResults.reduce((acc, c) => acc + (c.totalScore || 0), 0);
    const media = totalPiattelli > 0 ? (totalRotti / totalPiattelli * 100).toFixed(1) : '0.0';
    
    return { totalGare, totalRotti, media };
  }, [competitions]);

  if (loading) {
    return <LeTueGareSkeleton />;
  }

  if (availableTabs.length === 0) {
    return (
      <div className="py-20 text-center text-slate-400">
        <i className="fas fa-lock text-2xl text-slate-600 mb-3 block"></i>
        <p className="text-sm font-semibold">Nessuna sotto-sezione abilitata per il tuo account.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Sticky Header Section */}
      <div className="sticky top-[var(--header-top)] z-40 bg-slate-950/95 backdrop-blur-xl -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-1.5 sm:py-2 space-y-1.5 sm:space-y-2 border-b border-slate-900/50 shadow-2xl transition-all duration-300">
        <div className="flex items-center justify-between">
          <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
            <i className="fas fa-list-ul text-orange-600"></i>
            {t('your_competitions_title')}
          </h2>
          <div className="flex items-center gap-2">
            <div className="flex gap-2">
              <div className="bg-slate-900/60 px-2 py-1 rounded-lg border border-slate-800 border-l-2 border-l-orange-600">
                <p className="text-[7px] text-slate-500 font-bold uppercase tracking-widest">{t('competitions_label')}</p>
                <p className="text-xs font-black text-white">{stats.totalGare}</p>
              </div>
              <div className="bg-slate-900/60 px-2 py-1 rounded-lg border border-slate-800 border-l-2 border-l-blue-600">
                <p className="text-[7px] text-slate-500 font-bold uppercase tracking-widest">{t('average_label')}</p>
                <p className="text-xs font-black text-white">{stats.media}%</p>
              </div>
            </div>
          </div>
        </div>

        <div ref={tabsRef} className="flex bg-slate-900 p-1 rounded-xl gap-1 border border-slate-800 overflow-x-auto no-scrollbar scroll-shadows">
          {availableTabs.map((tab) => (
            <button 
              key={tab}
              data-tab={tab}
              onClick={() => handleTabChange(tab)} 
              className={`flex-1 min-w-[100px] py-2 rounded-lg text-[10px] font-black transition-all whitespace-nowrap uppercase tracking-widest ${activeTab === tab ? 'bg-orange-600 text-white shadow-lg' : 'text-slate-500 hover:text-slate-300 hover:bg-slate-800/50'}`}
            >
              {tab === 'history' ? t('competitions_trainings_tab') : tab === 'report' ? t('report_tab') : tab === 'challenges' ? 'Sfide tra Amici' : t('coach_ai_tab')}
            </button>
          ))}
        </div>

        {/* Action Buttons Row - Align with GarePage */}
        {activeTab === 'history' && (
          <div className="flex items-center justify-between gap-2 pt-1">
            <button 
              onClick={() => setShowFilters(!showFilters)}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${showFilters ? 'bg-orange-600/10 border-orange-500/50 text-orange-500 shadow-[0_0_15px_rgba(249,115,22,0.1)]' : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-orange-500'}`}
            >
              <i className={`fas fa-sliders-h ${showFilters ? 'rotate-180 text-orange-500' : ''} transition-transform`}></i>
              {t('filters_label')}
            </button>

            <div className="flex bg-slate-900 p-1 rounded-xl border border-slate-800">
              <button 
                onClick={() => setViewMode('list')} 
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all ${viewMode === 'list' ? 'bg-orange-600 text-white shadow-lg' : 'text-slate-500 hover:text-orange-500'}`}
              >
                <i className="fas fa-list"></i>
                <span className="hidden sm:inline">{t('list_label_short')}</span>
              </button>
              <button 
                onClick={() => setViewMode('calendar')} 
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all ${viewMode === 'calendar' ? 'bg-orange-600 text-white shadow-lg' : 'text-slate-500 hover:text-orange-500'}`}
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
                onAddClick={() => onNavigate('new')} 
                onCoachClick={() => handleTabChange('coach')}
                onNavigate={onNavigate}
              />
            )}

            {activeTab === 'challenges' && user?.role !== 'society' && (
              <FriendlyChallenges user={user} token={token} societies={societies} />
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
