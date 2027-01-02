import React, { useState, useMemo } from 'react';
import { Competition, CompetitionLevel, Discipline, getSeriesLayout, normalizeDiscipline, getDisciplineAcronym } from '../types';
import { isMakeABreak } from '../lib/makeABreak';
import SeriesPopup from './SeriesPopup';
import ShareCard from './ShareCard';
import { useUI } from '../contexts/UIContext';
import { useLanguage } from '../contexts/LanguageContext';

interface HistoryListProps {
  competitions: Competition[];
  events?: any[];
  societies: any[];
  onDelete: (id: string) => void;
  onEdit: (comp: Competition) => void;
  onUpdate?: (comp: Competition) => void;
  onSocietyClick?: (name: string) => void;
  user?: any;
  token?: string;
  viewModeProp?: 'list' | 'calendar';
  showFiltersProp?: boolean;
  onViewModeChange?: (mode: 'list' | 'calendar') => void;
  onShowFiltersChange?: (show: boolean) => void;
  filterYearProp?: string;
  onFilterYearChange?: (val: string) => void;
  filterLevelProp?: string;
  onFilterLevelChange?: (val: string) => void;
  filterDisciplineProp?: string;
  onFilterDisciplineChange?: (val: string) => void;
  filterLocationProp?: string;
  onFilterLocationChange?: (val: string) => void;
  filterStatusProp?: 'ALL' | 'CONCLUDED' | 'UPCOMING';
  onFilterStatusChange?: (val: 'ALL' | 'CONCLUDED' | 'UPCOMING') => void;
  hideHeader?: boolean;
}

const HistoryList: React.FC<HistoryListProps> = ({ 
  competitions, 
  societies, 
  onDelete, 
  onEdit, 
  onUpdate, 
  onSocietyClick, 
  user,
  viewModeProp = 'list',
  showFiltersProp = false,
  onViewModeChange,
  onShowFiltersChange,
  filterYearProp,
  onFilterYearChange,
  filterLevelProp,
  onFilterLevelChange,
  filterDisciplineProp = 'ALL',
  onFilterDisciplineChange,
  filterLocationProp = 'ALL',
  onFilterLocationChange,
  filterStatusProp = 'ALL',
  onFilterStatusChange,
  hideHeader = false
}) => {
  const { t, language } = useLanguage();
  const { triggerConfirm } = useUI();
  const [internalViewMode, setInternalViewMode] = useState<'list' | 'calendar'>('list');
  const viewMode = viewModeProp || internalViewMode;
  const setViewMode = onViewModeChange || setInternalViewMode;

  const [internalShowFilters, setInternalShowFilters] = useState(false);
  const showFilters = showFiltersProp || internalShowFilters;
  const setShowFilters = onShowFiltersChange || setInternalShowFilters;

  const getEffectiveMaxScore = (comp: any) => {
    if (isMakeABreak(comp.discipline)) {
      const numSeries = (comp.scores && comp.scores.length > 0) ? comp.scores.length : Math.ceil((comp.totalTargets || 100) / 25);
      return numSeries * 60;
    }
    return comp.totalTargets;
  };

  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [expandedDetails, setExpandedDetails] = useState<Record<string, boolean>>({});
  const [editingSeries, setEditingSeries] = useState<{ comp: Competition, index: number } | null>(null);
  const [shareData, setShareData] = useState<{ comp: Competition, isPerfect?: boolean, index?: number } | null>(null);

  const toggleDetails = (id: string) => {
    setExpandedDetails(prev => ({ ...prev, [id]: !prev[id] }));
  };
  
  // Stati filtri
  const currentYearStr = String(new Date().getFullYear());

  const [internalFilterYear, setInternalFilterYear] = useState<string>(currentYearStr);
  const filterYear = filterYearProp !== undefined ? filterYearProp : internalFilterYear;
  const setFilterYear = onFilterYearChange || setInternalFilterYear;

  const [internalFilterLevel, setInternalFilterLevel] = useState<string>('ALL');
  const filterLevel = filterLevelProp !== undefined ? filterLevelProp : internalFilterLevel;
  const setFilterLevel = onFilterLevelChange || setInternalFilterLevel;

  const [internalFilterDiscipline, setInternalFilterDiscipline] = useState<string>('ALL');
  const filterDiscipline = filterDisciplineProp || internalFilterDiscipline;
  const setFilterDiscipline = onFilterDisciplineChange || setInternalFilterDiscipline;

  const [internalFilterLocation, setInternalFilterLocation] = useState<string>('ALL');
  const filterLocation = filterLocationProp || internalFilterLocation;
  const setFilterLocation = onFilterLocationChange || setInternalFilterLocation;

  const [internalFilterStatus, setInternalFilterStatus] = useState<'ALL' | 'CONCLUDED' | 'UPCOMING'>('ALL');
  const filterStatus = filterStatusProp || internalFilterStatus;
  const setFilterStatus = onFilterStatusChange || setInternalFilterStatus;

  const [sortOrder, setSortOrder] = useState<'DESC' | 'ASC'>('DESC');

  const getCompYear = (dateVal: any): string => {
    const m = String(dateVal || '').match(/^(\d{4})/);
    if (m) return m[1];
    const d = new Date(dateVal);
    return Number.isNaN(d.getTime()) ? '' : String(d.getFullYear());
  };

  // Estrazione opzioni filtri dai dati reali
  const availableYears = useMemo(() => {
    const set = new Set<string>([currentYearStr]);
    competitions.forEach((c) => {
      const y = getCompYear(c.date);
      if (y) set.add(y);
    });
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }, [competitions, currentYearStr]);

  const uniqueLocations = useMemo(() => {
    return Array.from(new Set(competitions.map(c => c.location).filter(Boolean))).sort();
  }, [competitions]);

  // Applicazione filtri
  const filteredCompetitions = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return competitions.filter(c => {
      const matchYear = filterYear === 'ALL' || getCompYear(c.date) === filterYear;
      const isTrain = c.discipline === Discipline.TRAINING || c.level === CompetitionLevel.TRAINING;
      const matchLevel =
        filterLevel === 'ALL'
          ? true
          : filterLevel === CompetitionLevel.TRAINING
            ? isTrain
            : !isTrain && String(c.level || '').toLowerCase() === filterLevel.toLowerCase();
      const matchDisc = filterDiscipline === 'ALL' || normalizeDiscipline(c.discipline) === normalizeDiscipline(filterDiscipline);
      const matchLoc = filterLocation === 'ALL' || c.location === filterLocation;
      
      const compDate = new Date(c.date);
      compDate.setHours(0, 0, 0, 0);
      
      let matchStatus = true;
      if (filterStatus === 'CONCLUDED') {
        matchStatus = compDate < today || (compDate.getTime() === today.getTime() && c.totalScore > 0);
      } else if (filterStatus === 'UPCOMING') {
        matchStatus = compDate > today || (compDate.getTime() === today.getTime() && c.totalScore === 0);
      }

      return matchYear && matchLevel && matchDisc && matchLoc && matchStatus;
    });
  }, [competitions, filterYear, filterLevel, filterDiscipline, filterLocation, filterStatus]);

  const nextUpcomingCompId = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const sixDaysFromNow = new Date(today);
    sixDaysFromNow.setDate(today.getDate() + 6);
    
    const futureComps = competitions.filter(c => {
      const start = new Date(c.date);
      start.setHours(0, 0, 0, 0);
      return start > today && start <= sixDaysFromNow;
    });
    
    if (futureComps.length === 0) return null;
    
    futureComps.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    return futureComps[0].id;
  }, [competitions]);

  const sortedCompetitions = useMemo(() => {
    return [...filteredCompetitions].sort((a, b) => {
      const timeA = new Date(a.date).getTime() || 0;
      const timeB = new Date(b.date).getTime() || 0;
      if (timeA !== timeB) {
        return sortOrder === 'DESC' ? timeB - timeA : timeA - timeB;
      }
      const endA = a.endDate ? new Date(a.endDate).getTime() || 0 : timeA;
      const endB = b.endDate ? new Date(b.endDate).getTime() || 0 : timeB;
      if (endA !== endB) {
        return sortOrder === 'DESC' ? endB - endA : endA - endB;
      }
      return String(a.name || '').localeCompare(String(b.name || ''), 'it', { sensitivity: 'base' });
    });
  }, [filteredCompetitions, sortOrder]);

  const isDateInRange = (checkDate: string, comp: Competition) => {
    if (!comp.endDate) return checkDate === comp.date;
    const check = new Date(checkDate).getTime();
    const start = new Date(comp.date).getTime();
    const end = new Date(comp.endDate).getTime();
    return check >= start && check <= end;
  };

  const compsByDate = useMemo(() => {
    const map: Record<string, Competition[]> = {};
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const days = new Date(year, month + 1, 0).getDate();
    
    for (let d = 1; d <= days; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      filteredCompetitions.forEach(c => {
        if (isDateInRange(dateStr, c)) {
          if (!map[dateStr]) map[dateStr] = [];
          map[dateStr].push(c);
        }
      });
    }
    return map;
  }, [filteredCompetitions, currentMonth]);

  const getLevelTextColor = (level: CompetitionLevel, discipline: Discipline) => {
    if (discipline === Discipline.TRAINING) return 'text-blue-600 dark:text-blue-400';
    switch (level) {
      case CompetitionLevel.PROVINCIAL: return 'text-emerald-600 dark:text-emerald-400';
      case CompetitionLevel.REGIONAL: return 'text-blue-600 dark:text-blue-400';
      case CompetitionLevel.NATIONAL: return 'text-purple-600 dark:text-purple-400';
      case CompetitionLevel.INTERNATIONAL: return 'text-amber-600 dark:text-amber-400';
      default: return 'text-neutral-500 dark:text-neutral-400';
    }
  };

  const getLevelLabel = (level: CompetitionLevel, discipline: Discipline) => {
    if (discipline === Discipline.TRAINING) return t('training');
    switch (level) {
      case CompetitionLevel.PROVINCIAL: return t('provincial');
      case CompetitionLevel.REGIONAL: return t('regional');
      case CompetitionLevel.NATIONAL: return t('national');
      case CompetitionLevel.INTERNATIONAL: return t('international');
      default: return level;
    }
  };

  const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
  const firstDayOfMonth = (year: number, month: number) => {
    const day = new Date(year, month, 1).getDay();
    return day === 0 ? 6 : day - 1;
  };

  const calendarDays = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const days = daysInMonth(year, month);
    const firstDay = firstDayOfMonth(year, month);
    const totalSlots = Math.ceil((days + firstDay) / 7) * 7;
    
    const calendar = [];
    for (let i = 0; i < totalSlots; i++) {
      const dayNum = i - firstDay + 1;
      if (dayNum > 0 && dayNum <= days) {
        const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
        calendar.push({ day: dayNum, date: dateStr, isCurrentMonth: true });
      } else {
        calendar.push({ day: null, date: null, isCurrentMonth: false });
      }
    }
    return calendar;
  }, [currentMonth]);

  const changeMonth = (offset: number) => {
    setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + offset, 1));
    setSelectedDay(null);
  };

  const renderListView = () => (
    <div className="space-y-3.5 pt-3">
      {sortedCompetitions.length === 0 ? (
        <div className="bg-[#ffffff] dark:bg-neutral-900/60 border border-dashed border-neutral-300 dark:border-neutral-700 rounded-2xl p-10 text-center space-y-3">
          <i className="fas fa-search text-neutral-300 dark:text-neutral-700 text-3xl"></i>
          <p className="text-neutral-500 dark:text-neutral-400 font-bold uppercase tracking-wider text-xs">{t('no_competitions_found_list')}</p>
          {(filterYear !== 'ALL' || filterLevel !== 'ALL' || filterDiscipline !== 'ALL' || filterLocation !== 'ALL' || filterStatus !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setFilterYear('ALL');
                setFilterLevel('ALL');
                setFilterDiscipline('ALL');
                setFilterLocation('ALL');
                setFilterStatus('ALL');
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700 text-[10px] font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-200 transition-colors"
            >
              <i className="fas fa-undo-alt text-[#c2410c] dark:text-[#fb923c]"></i>
              <span>{language === 'it' ? 'Mostra tutti gli anni' : 'Show all years'}</span>
            </button>
          )}
        </div>
      ) : (
        sortedCompetitions.map((comp) => {
          const compDate = new Date(comp.date);
          compDate.setHours(0, 0, 0, 0);
          const endDate = comp.endDate ? new Date(comp.endDate) : compDate;
          endDate.setHours(0, 0, 0, 0);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          
          const isOngoing = today >= compDate && today <= endDate;
          const isNextUpcoming = comp.id === nextUpcomingCompId;
          const isPlanned = compDate > today && comp.totalScore === 0;
          const isTraining = comp.discipline === Discipline.TRAINING;

          let cardAccentClass = 'border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-900 hover:border-neutral-300 dark:hover:border-neutral-700';
          if (isOngoing) {
            cardAccentClass = 'border-orange-500/70 bg-orange-50/40 dark:bg-orange-950/15 hover:border-orange-500';
          } else if (isNextUpcoming) {
            cardAccentClass = 'border-emerald-500/60 bg-emerald-50/40 dark:bg-emerald-950/15 hover:border-emerald-500';
          } else if (isPlanned) {
            cardAccentClass = 'border-emerald-500/30 bg-[#ffffff] dark:bg-neutral-900 hover:border-emerald-500/50';
          } else if (isTraining) {
            cardAccentClass = 'border-blue-200/80 dark:border-blue-900/30 bg-[#ffffff] dark:bg-neutral-900 hover:border-blue-300 dark:hover:border-blue-800/60';
          }

          return (
            <React.Fragment key={comp.id}>
              <div className={`${cardAccentClass} rounded-2xl p-4 sm:p-5 border transition-colors group relative shadow-sm`}>
                <div className="flex flex-col sm:flex-row justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    {/* Metadata Row */}
                    <div className="flex items-center gap-2 mb-1.5 flex-wrap text-[11px] font-bold">
                      {isOngoing && (
                        <span className="bg-orange-600 text-white text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-wide">
                          {t('in_progress')}
                        </span>
                      )}
                      {isNextUpcoming && !isOngoing && (
                        <span className="bg-emerald-600 text-white text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-wide">
                          {t('next_competition')}
                        </span>
                      )}
                      {isPlanned && !isNextUpcoming && !isOngoing && (
                        <span className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wide">
                          {t('planned')}
                        </span>
                      )}

                      <span className={`uppercase tracking-wide ${isTraining ? 'text-blue-600 dark:text-blue-400' : 'text-orange-600 dark:text-orange-400'}`}>
                        {isTraining ? t('practice') : getDisciplineAcronym(comp.discipline)}
                      </span>
                      <span className="text-neutral-300 dark:text-neutral-700">·</span>
                      <span className={`uppercase tracking-wide ${getLevelTextColor(comp.level, comp.discipline)}`}>
                        {getLevelLabel(comp.level, comp.discipline)}
                      </span>

                      {comp.position && (
                        <>
                          <span className="text-neutral-300 dark:text-neutral-700">·</span>
                          <span className="text-emerald-600 dark:text-emerald-400 tabular-nums uppercase">
                            {t('position_short')} {comp.position}°
                          </span>
                        </>
                      )}

                      {comp.teamName && (
                        <>
                          <span className="text-neutral-300 dark:text-neutral-700">·</span>
                          <span className="text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1">
                            <i className="fas fa-users text-[10px]"></i>
                            {comp.teamName}
                          </span>
                        </>
                      )}

                      {comp.weather && (
                        <>
                          <span className="text-neutral-300 dark:text-neutral-700">·</span>
                          <span className="text-neutral-600 dark:text-neutral-300 inline-flex items-center gap-1 tabular-nums">
                            <i className={`fas ${comp.weather.icon || 'fa-cloud'} text-orange-500`}></i>
                            {comp.weather.temp}°C
                          </span>
                        </>
                      )}

                      <span className="text-neutral-500 dark:text-neutral-400 tabular-nums ml-auto sm:ml-2 font-semibold">
                        {new Date(comp.date).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                        {comp.endDate && comp.endDate !== comp.date && (
                          <> – {new Date(comp.endDate).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'short' })}</>
                        )}
                      </span>
                    </div>

                    <h4 className="text-base sm:text-lg font-black text-neutral-900 dark:text-white leading-snug truncate">
                      {comp.name}
                    </h4>

                    {user?.role === 'society' && comp.userName && (
                      <div className="text-[11px] font-bold text-orange-600 dark:text-orange-400 uppercase tracking-wider mt-0.5">
                        {t('shooter')}: {comp.userSurname} {comp.userName}
                      </div>
                    )}

                    <div className="flex items-center gap-1.5 text-neutral-600 dark:text-neutral-400 text-xs sm:text-sm font-medium mt-1">
                      <i className={`fas fa-map-marker-alt ${isTraining ? 'text-blue-500' : 'text-orange-500'} text-xs shrink-0`}></i>
                      <button 
                        onClick={() => onSocietyClick?.(comp.location)}
                        className="hover:text-orange-600 dark:hover:text-orange-400 transition-colors text-left truncate"
                      >
                        {comp.location}
                      </button>
                      {societies.find(s => s.name === comp.location)?.code && (
                        <span className="text-orange-600 dark:text-orange-400 font-semibold shrink-0">
                          ({societies.find(s => s.name === comp.location)?.code})
                        </span>
                      )}
                    </div>
                    
                    {comp.usedCartridges && comp.usedCartridges.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2.5">
                        {comp.usedCartridges.map((uc, idx) => (
                          <div key={idx} className="flex items-center gap-1.5 bg-neutral-50 dark:bg-neutral-950 pl-1 pr-2.5 py-0.5 rounded-lg border border-neutral-200 dark:border-neutral-800">
                            <div className="w-5 h-5 rounded-md bg-neutral-100 dark:bg-neutral-800 overflow-hidden flex-shrink-0 border border-neutral-200 dark:border-neutral-700">
                              {uc.imageUrl ? <img src={uc.imageUrl} alt={uc.model} referrerPolicy="no-referrer" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-[7px] text-orange-600 font-black">{uc.leadNumber}</div>}
                            </div>
                            <span className="text-[10px] text-neutral-700 dark:text-neutral-300 font-semibold">{uc.producer} {uc.model} {uc.grams ? `· ${uc.grams}g` : ''}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2.5 text-[11px] text-neutral-500 dark:text-neutral-400 font-semibold tabular-nums">
                      <span>
                        {t('target_label')}: <strong className="text-neutral-800 dark:text-neutral-200">{getEffectiveMaxScore(comp)}</strong>
                      </span>
                      {comp.cost > 0 && (
                        <span>
                          {t('cost_label')}: <strong className="text-neutral-800 dark:text-neutral-200">€{comp.cost.toFixed(2)}</strong>
                        </span>
                      )}
                      {comp.win > 0 && (
                        <span>
                          {t('win_label')}: <strong className="text-emerald-600 dark:text-emerald-400">€{comp.win.toFixed(2)}</strong>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Score + Average + Actions */}
                  <div className="flex items-center justify-between sm:justify-end gap-5 shrink-0 border-t sm:border-t-0 sm:border-l border-neutral-200 dark:border-neutral-800 pt-3 sm:pt-0 sm:pl-5">
                    <div className="flex gap-5 tabular-nums">
                      <div className="sm:text-right">
                        <p className="text-[10px] text-neutral-500 dark:text-neutral-400 font-bold uppercase tracking-wider">{t('score_label')}</p>
                        <div className="text-2xl font-black text-neutral-900 dark:text-white leading-tight">
                          {comp.totalScore}<span className="text-neutral-400 dark:text-neutral-600 text-sm font-semibold">/{getEffectiveMaxScore(comp)}</span>
                        </div>
                      </div>
                      <div className="sm:text-right">
                        <p className="text-[10px] text-neutral-500 dark:text-neutral-400 font-bold uppercase tracking-wider">{t('average_label')}</p>
                        <div className={`text-2xl font-black leading-tight ${isTraining ? 'text-blue-600 dark:text-blue-400' : 'text-orange-600 dark:text-orange-400'}`}>
                          {(comp.scores.filter(s => s > 0).length > 0 
                            ? (comp.scores.reduce((a, b) => a + b, 0) / comp.scores.filter(s => s > 0).length) 
                            : 0).toFixed(1)}
                        </div>
                      </div>
                    </div>

                    {user?.role !== 'society' && (
                      <div className="flex sm:flex-col gap-1.5">
                        <button 
                          onClick={() => onEdit(comp)} 
                          className="flex items-center justify-center w-10 h-10 sm:w-9 sm:h-9 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-neutral-500 dark:text-neutral-400 hover:text-orange-600 dark:hover:text-orange-400 hover:border-orange-500/40 transition-colors active:scale-95" 
                          title={t('update_profile')}
                        >
                          <i className="fas fa-edit text-xs"></i>
                        </button>
                        <button 
                          onClick={() => setShareData({ comp })} 
                          className="flex items-center justify-center w-10 h-10 sm:w-9 sm:h-9 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-neutral-500 dark:text-neutral-400 hover:text-blue-600 dark:hover:text-blue-400 hover:border-blue-500/40 transition-colors active:scale-95"
                          title={t('share')}
                        >
                          <i className="fas fa-share-alt text-xs"></i>
                        </button>
                        <button 
                          onClick={() => { triggerConfirm(t('delete'), t('confirm_delete_competition'), () => onDelete(comp.id), t('delete'), 'danger'); }} 
                          className="flex items-center justify-center w-10 h-10 sm:w-9 sm:h-9 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-neutral-500 dark:text-neutral-400 hover:text-red-600 dark:hover:text-red-400 hover:border-red-500/40 transition-colors active:scale-95" 
                          title={t('delete')}
                        >
                          <i className="fas fa-trash-alt text-xs"></i>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Series Bar */}
                <div className="mt-3.5 pt-3.5 border-t border-neutral-200/80 dark:border-neutral-800 flex flex-col gap-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap gap-2">
                      {comp.scores.map((s, i) => {
                        const hasDetails = comp.detailedScores && comp.detailedScores[i] && comp.detailedScores[i].length > 0;
                        const isMB = isMakeABreak(comp.discipline);
                        const isPerfect = isMB ? s === 60 : s === 25;
                        const scoreColor = isMB
                          ? (s === 60 ? 'text-orange-600 dark:text-orange-400' : s >= 50 ? 'text-amber-600 dark:text-amber-400' : s >= 40 ? 'text-neutral-900 dark:text-neutral-100' : 'text-neutral-500 dark:text-neutral-400')
                          : (s === 25 ? 'text-orange-600 dark:text-orange-400' : s >= 24 ? 'text-amber-600 dark:text-amber-400' : s >= 22 ? 'text-neutral-900 dark:text-neutral-100' : s >= 20 ? 'text-neutral-600 dark:text-neutral-300' : 'text-neutral-400 dark:text-neutral-500');

                        return (
                          <button 
                            key={i} 
                            onClick={() => setEditingSeries({ comp, index: i })}
                            className="relative flex flex-col items-center bg-neutral-50 dark:bg-neutral-950 rounded-xl px-3 py-1.5 border border-neutral-200 dark:border-neutral-800 min-w-[46px] cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:border-orange-500/50 transition-all active:scale-95 group/series tabular-nums"
                            title={comp.seriesFields && comp.seriesFields[i] ? `Serie ${i+1} - Campo ${comp.seriesFields[i]}` : t('click_to_enter_result')}
                          >
                            <span className="text-[9px] text-neutral-500 dark:text-neutral-400 font-bold uppercase">S{i+1}{comp.seriesFields && comp.seriesFields[i] ? ` · C${comp.seriesFields[i]}` : ''}</span>
                            <span className={`text-sm font-black ${scoreColor}`}>{s}</span>
                            {hasDetails && <div className="absolute -top-1 -right-1 w-1.5 h-1.5 bg-orange-500 rounded-full"></div>}
                            {isPerfect && (
                              <div 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setShareData({ comp, isPerfect: true, index: i });
                                }}
                                className="absolute -top-2 -right-2 w-5 h-5 bg-orange-600 text-white rounded-full flex items-center justify-center shadow-md opacity-0 group-hover/series:opacity-100 transition-opacity active:scale-95 z-20"
                                title={isMB ? 'Condividi 60/60' : t('share_25')}
                              >
                                <i className="fas fa-share-alt text-[8px]"></i>
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    {comp.detailedScores && comp.detailedScores.some(s => s && s.length > 0) && (
                      <button 
                        onClick={() => toggleDetails(comp.id)}
                        className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 hover:text-orange-600 dark:hover:text-orange-400 uppercase tracking-wider flex items-center gap-1.5 transition-colors self-start sm:self-center"
                      >
                        <i className={`fas fa-chevron-${expandedDetails[comp.id] ? 'up' : 'down'}`}></i>
                        {expandedDetails[comp.id] ? t('hide_details') : t('show_details')}
                      </button>
                    )}
                  </div>
                  
                  {expandedDetails[comp.id] && comp.detailedScores && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-1 animate-in fade-in slide-in-from-top-2">
                      {comp.detailedScores.map((series, sIdx) => {
                        if (!series || series.length === 0) return null;
                        const seriesLayout = getSeriesLayout(comp.discipline);
                        return (
                          <div key={sIdx} className="bg-neutral-50 dark:bg-neutral-950/70 rounded-xl p-3.5 border border-neutral-200 dark:border-neutral-800">
                            <div className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-2.5">{t('series_label')} {sIdx + 1}</div>
                            <div className="flex flex-col gap-2">
                              {seriesLayout.layout.map((targetCount, pedanaIdx) => {
                                const startIndex = seriesLayout.layout.slice(0, pedanaIdx).reduce((a, b) => a + b, 0);
                                return (
                                  <div key={pedanaIdx} className="flex items-center gap-2">
                                    <span className="text-[9px] font-bold text-neutral-400 dark:text-neutral-500 w-4 tabular-nums">{pedanaIdx + 1}</span>
                                    <div className="flex flex-wrap gap-1.5">
                                      {Array.from({ length: targetCount }).map((_, targetOffset) => {
                                        const targetIdx = startIndex + targetOffset;
                                        const isHit = series[targetIdx];
                                        return (
                                          <div 
                                            key={targetIdx} 
                                            className={`w-3 h-3 sm:w-4 sm:h-4 rounded-full ${isHit ? 'bg-[#a3e635]' : 'bg-[#ef4444]'}`}
                                            title={`${t('target_comp')} ${targetIdx + 1}: ${isHit ? t('hit_label') : t('missed_label')}`}
                                          />
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                            {comp.seriesImages && comp.seriesImages[sIdx] && (
                              <div className="mt-3.5 pt-3 border-t border-neutral-200 dark:border-neutral-800">
                                <span className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-2 block">{t('board_photo')}</span>
                                <div className="relative rounded-lg overflow-hidden border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900 aspect-video">
                                  <img src={comp.seriesImages[sIdx]} alt={`${t('series_label')} ${sIdx + 1}`} className="w-full h-full object-contain" />
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {comp.notes && (
                    <div className="w-full bg-neutral-50 dark:bg-neutral-950/60 rounded-xl p-3 border border-neutral-200 dark:border-neutral-800">
                      <p className="text-[10px] text-neutral-500 dark:text-neutral-400 font-bold uppercase mb-1 flex items-center gap-1.5">
                        <i className="fas fa-sticky-note text-orange-500"></i> {t('notes_label')}
                      </p>
                      <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed line-clamp-2">{comp.notes}</p>
                    </div>
                  )}
                </div>
              </div>
            </React.Fragment>
          );
        })
      )}
    </div>
  );

  const renderCalendarView = () => {
    const today = new Date().toISOString().split('T')[0];
    const monthName = currentMonth.toLocaleDateString(language === 'it' ? 'it-IT' : 'en-US', { month: 'long', year: 'numeric' });
    const weekDays = [t('mon'), t('tue'), t('wed'), t('thu'), t('fri'), t('sat'), t('sun')];

    return (
      <div className="flex flex-col lg:flex-row gap-5 mt-4">
        {/* Calendar Column */}
        <div className="w-full lg:w-7/12 xl:w-1/2 bg-[#ffffff] dark:bg-neutral-900 rounded-2xl p-5 sm:p-6 border border-neutral-200 dark:border-neutral-800 shadow-sm h-fit">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-white uppercase tracking-tight capitalize">{monthName.split(' ')[0]}</h3>
              <p className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-widest tabular-nums">{monthName.split(' ')[1]}</p>
            </div>
            <div className="flex gap-1.5 bg-neutral-100 dark:bg-neutral-950 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800">
              <button 
                onClick={() => changeMonth(-1)}
                className="w-9 h-9 rounded-lg bg-[#ffffff] dark:bg-neutral-900 flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:text-white hover:bg-orange-600 transition-colors active:scale-95 border border-neutral-200 dark:border-neutral-800"
              >
                <i className="fas fa-chevron-left text-xs"></i>
              </button>
              <button 
                onClick={() => changeMonth(1)}
                className="w-9 h-9 rounded-lg bg-[#ffffff] dark:bg-neutral-900 flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:text-white hover:bg-orange-600 transition-colors active:scale-95 border border-neutral-200 dark:border-neutral-800"
              >
                <i className="fas fa-chevron-right text-xs"></i>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 sm:gap-2 mb-2">
            {weekDays.map(d => (
              <div key={d} className="text-center text-[11px] font-bold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider py-1.5">
                {d.slice(0, 1)}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {calendarDays.map((d, i) => {
              const dayEvents = d.date ? compsByDate[d.date] : null;
              const isToday = d.date === today;
              const isSelected = d.date === selectedDay;
              
              let highlightClass = 'bg-neutral-50 dark:bg-neutral-950/60 border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700';
              
              if (dayEvents && dayEvents.length > 0) {
                const hasComp = dayEvents.some(c => c.discipline !== Discipline.TRAINING);
                const hasOngoing = dayEvents.some(c => {
                  const compDate = new Date(c.date);
                  compDate.setHours(0, 0, 0, 0);
                  const endDate = c.endDate ? new Date(c.endDate) : compDate;
                  endDate.setHours(0, 0, 0, 0);
                  const todayDate = new Date();
                  todayDate.setHours(0, 0, 0, 0);
                  return todayDate >= compDate && todayDate <= endDate;
                });
                const hasNextUpcoming = dayEvents.some(c => c.id === nextUpcomingCompId);

                if (hasOngoing) {
                  highlightClass = 'bg-orange-50 dark:bg-orange-950/40 border-orange-500 text-orange-600 dark:text-orange-400 z-10';
                } else if (hasNextUpcoming) {
                  highlightClass = 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 text-emerald-600 dark:text-emerald-400 z-10';
                } else {
                  highlightClass = hasComp 
                    ? 'bg-orange-500/10 border-orange-500/30 text-orange-600 dark:text-orange-400' 
                    : 'bg-blue-500/10 border-blue-500/30 text-blue-600 dark:text-blue-400';
                }
              }

              return (
                <div 
                  key={i}
                  onClick={() => d.date && setSelectedDay(d.date)}
                  className={`
                    aspect-square rounded-xl flex flex-col items-center justify-center relative transition-all cursor-pointer border tabular-nums
                    ${!d.isCurrentMonth ? 'opacity-0 pointer-events-none' : ''}
                    ${isSelected ? 'border-orange-600 bg-orange-500/15 ring-2 ring-orange-500/30 z-10' : highlightClass}
                  `}
                >
                  <span className={`font-black ${isToday ? 'text-white bg-orange-600 w-7 h-7 sm:w-8 sm:h-8 text-xs sm:text-sm flex items-center justify-center rounded-full' : isSelected ? 'text-orange-600 dark:text-orange-400 text-sm sm:text-base' : 'text-neutral-800 dark:text-neutral-200 text-xs sm:text-sm'}`}>
                    {d.day}
                  </span>
                  {dayEvents && dayEvents.length > 0 && !isToday && (
                    <div className="absolute bottom-1 sm:bottom-1.5 flex gap-1">
                      <div className={`w-1.5 h-1.5 rounded-full ${dayEvents.some(c => c.discipline !== Discipline.TRAINING) ? 'bg-orange-500' : 'bg-blue-500'}`}></div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Details Column */}
        <div className="w-full lg:w-5/12 xl:w-1/2 flex flex-col">
          {selectedDay ? (
            <div className="bg-[#ffffff] dark:bg-neutral-900 rounded-2xl p-5 sm:p-6 border border-neutral-200 dark:border-neutral-800 shadow-sm h-full animate-in fade-in slide-in-from-right-4">
              <div className="flex items-center justify-between mb-5 pb-3.5 border-b border-neutral-200 dark:border-neutral-800">
                <div>
                  <h4 className="text-sm font-black text-neutral-900 dark:text-white uppercase tracking-wider">
                    {t('day_events_title')}
                  </h4>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium mt-0.5 capitalize">
                    {new Date(selectedDay).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-US', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}
                  </p>
                </div>
                <button 
                  onClick={() => setSelectedDay(null)} 
                  className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white flex items-center justify-center transition-colors"
                >
                  <i className="fas fa-times text-xs"></i>
                </button>
              </div>
              
              <div className="space-y-3 overflow-y-auto max-h-[500px] pr-1 custom-scrollbar">
                {!compsByDate[selectedDay] || compsByDate[selectedDay].length === 0 ? (
                  <div className="bg-neutral-50 dark:bg-neutral-950/50 p-8 rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700 text-center flex flex-col items-center justify-center h-44">
                    <i className="fas fa-calendar-times text-neutral-300 dark:text-neutral-700 text-2xl mb-2.5"></i>
                    <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">{t('no_events_recorded')}</p>
                  </div>
                ) : (
                  compsByDate[selectedDay].map(c => {
                    const todayDate = new Date();
                    todayDate.setHours(0, 0, 0, 0);
                    const start = new Date(c.date);
                    start.setHours(0, 0, 0, 0);
                    const end = new Date(c.endDate || c.date);
                    end.setHours(0, 0, 0, 0);
                    const ongoing = todayDate >= start && todayDate <= end;
                    const past = end < todayDate;
                    const isNext = c.id === nextUpcomingCompId;
                    const isTrain = c.discipline === Discipline.TRAINING;

                    return (
                      <div 
                        key={c.id} 
                        onClick={() => toggleDetails(c.id)}
                        className={`border rounded-xl p-4 relative flex flex-col gap-3 cursor-pointer transition-colors group ${
                          past
                            ? 'bg-neutral-50/70 dark:bg-neutral-950/40 border-neutral-200 dark:border-neutral-800/70 opacity-75'
                            : ongoing
                              ? 'bg-orange-50/60 dark:bg-orange-950/20 border-orange-500/40'
                              : isNext
                                ? 'bg-emerald-50/50 dark:bg-emerald-950/15 border-emerald-500/40'
                                : 'bg-neutral-50 dark:bg-neutral-950/60 border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1 flex-wrap text-[10px] font-bold uppercase">
                              {ongoing && (
                                <span className="px-2 py-0.5 rounded bg-orange-600 text-white">
                                  {t('in_progress')}
                                </span>
                              )}
                              {isNext && !ongoing && (
                                <span className="px-2 py-0.5 rounded bg-emerald-600 text-white">
                                  {t('next_competition')}
                                </span>
                              )}
                              <span className={isTrain ? 'text-blue-600 dark:text-blue-400' : 'text-orange-600 dark:text-orange-400'}>
                                {isTrain ? t('practice') : getDisciplineAcronym(c.discipline)}
                              </span>
                            </div>
                            <h3 className="text-sm font-black text-neutral-900 dark:text-white truncate group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">{c.name}</h3>
                            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 truncate">
                              <i className="fas fa-map-marker-alt text-orange-500 mr-1"></i>
                              {c.location}
                            </p>
                          </div>
                          {c.totalScore > 0 && (
                            <div className="text-right shrink-0 tabular-nums">
                              <div className="text-lg font-black text-neutral-900 dark:text-white leading-none">{c.totalScore}</div>
                              <div className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase mt-0.5">{t('score_label')}</div>
                            </div>
                          )}
                        </div>
                        
                        <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 pt-2.5 border-t border-neutral-200 dark:border-neutral-800 tabular-nums">
                          <div className="flex items-center gap-1.5">
                            <i className="fas fa-calendar-alt text-neutral-400"></i>
                            <span>
                              {new Date(c.date).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'short' })}
                              {c.endDate && c.endDate !== c.date && (
                                <> – {new Date(c.endDate).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'short' })}</>
                              )}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <i className="fas fa-bullseye text-neutral-400"></i>
                            <span>{getEffectiveMaxScore(c)} {t('targets_count_label')}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <div className="bg-[#ffffff] dark:bg-neutral-900/60 rounded-2xl p-6 border border-neutral-200 dark:border-neutral-800 h-full flex flex-col items-center justify-center text-center min-h-[280px] lg:min-h-0">
              <div className="w-14 h-14 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center mb-3.5">
                <i className="fas fa-hand-pointer text-neutral-400 dark:text-neutral-500 text-xl"></i>
              </div>
              <h4 className="text-sm font-black text-neutral-700 dark:text-neutral-300 uppercase tracking-wider mb-1.5">{t('select_date_instruction')}</h4>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-[220px]">{t('select_date_desc')}</p>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="w-full">
      {/* Header e Filtri */}
      {!hideHeader && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-2">
          <div className="flex items-center gap-2.5">
            <div className={`p-2 rounded-xl border ${viewMode === 'list' ? 'bg-orange-500/10 border-orange-500/20 text-orange-600 dark:text-orange-400' : 'bg-neutral-100 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400'}`}>
               <i className={`fas ${viewMode === 'list' ? 'fa-list-ul' : 'fa-calendar-alt'}`}></i>
            </div>
            <div>
              <h2 className="text-base font-black text-neutral-900 dark:text-white uppercase tracking-tight leading-none">{viewMode === 'list' ? t('list_view_title') : t('calendar_view_title')}</h2>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 font-semibold mt-1 tabular-nums">
                {filteredCompetitions.length} {t('events_label')}
              </p>
            </div>
          </div>
          
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex bg-neutral-100 dark:bg-neutral-900 p-0.5 rounded-xl border border-neutral-200 dark:border-neutral-800 h-9 mr-1">
              <button
                onClick={() => setViewMode('list')}
                className={`px-3 rounded-lg text-[10px] font-bold uppercase transition-colors flex items-center gap-1.5 ${viewMode === 'list' ? 'bg-orange-600 text-white' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'}`}
                title={t('list_label')}
              >
                <i className="fas fa-list-ul"></i>
                <span className="hidden xs:inline">{t('list_label')}</span>
              </button>
              <button
                onClick={() => setViewMode('calendar')}
                className={`px-3 rounded-lg text-[10px] font-bold uppercase transition-colors flex items-center gap-1.5 ${viewMode === 'calendar' ? 'bg-orange-600 text-white' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'}`}
                title={t('calendar_label')}
              >
                <i className="fas fa-calendar-alt"></i>
                <span className="hidden xs:inline">{t('calendar_label')}</span>
              </button>
            </div>
            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-all ${showFilters ? 'bg-orange-600 border-orange-600 text-white' : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'}`}
            >
              <i className="fas fa-sliders-h text-xs"></i>
            </button>
          </div>
        </div>
      )}

      {showFilters && (
        <div className="mt-3 p-4 sm:p-5 bg-[#ffffff] dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm animate-in slide-in-from-top-3 duration-200 mb-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
                <i className="fas fa-calendar-alt text-orange-500"></i>
                {t('year_label')}
              </label>
              <select
                value={filterYear}
                onChange={(e) => {
                  const nextYear = e.target.value;
                  setFilterYear(nextYear);
                  if (nextYear !== 'ALL' && /^\d{4}$/.test(nextYear)) {
                    setCurrentMonth((prev) =>
                      prev.getFullYear() === Number(nextYear) ? prev : new Date(Number(nextYear), prev.getMonth(), 1)
                    );
                    setSelectedDay(null);
                  }
                }}
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-white text-xs rounded-xl px-3.5 py-2.5 focus:border-orange-500 transition-colors appearance-none cursor-pointer font-semibold"
              >
                <option value="ALL">{language === 'it' ? 'Tutti gli anni' : 'All years'}</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
                <i className="fas fa-trophy text-orange-500"></i>
                {language === 'it' ? 'Tipo Gara' : 'Competition Type'}
              </label>
              <select
                value={filterLevel}
                onChange={(e) => setFilterLevel(e.target.value)}
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-white text-xs rounded-xl px-3.5 py-2.5 focus:border-orange-500 transition-colors appearance-none cursor-pointer font-semibold"
              >
                <option value="ALL">{language === 'it' ? 'Tutte le gare' : 'All competitions'}</option>
                <option value={CompetitionLevel.PROVINCIAL}>{t('provincial')}</option>
                <option value={CompetitionLevel.REGIONAL}>{t('regional')}</option>
                <option value={CompetitionLevel.NATIONAL}>{t('national')}</option>
                <option value={CompetitionLevel.INTERNATIONAL}>{t('international')}</option>
                <option value={CompetitionLevel.TRAINING}>{t('training')}</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
                <i className="fas fa-crosshairs text-orange-500"></i>
                {t('discipline')}
              </label>
              <select
                value={filterDiscipline}
                onChange={(e) => setFilterDiscipline(e.target.value)}
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-white text-xs rounded-xl px-3.5 py-2.5 focus:border-orange-500 transition-colors appearance-none cursor-pointer font-semibold"
              >
                <option value="ALL">{t('all_disciplines')}</option>
                {Object.values(Discipline).filter(d => (d as string) !== Discipline.TRAINING && (d as string) !== 'Allenamento / Pratica').map(d => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
                <i className="fas fa-map-marker-alt text-orange-500"></i>
                {t('location')}
              </label>
              <select
                value={filterLocation}
                onChange={(e) => setFilterLocation(e.target.value)}
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-white text-xs rounded-xl px-3.5 py-2.5 focus:border-orange-500 transition-colors appearance-none cursor-pointer font-semibold"
              >
                <option value="ALL">{t('all_societies')}</option>
                {uniqueLocations.map(loc => (
                  <option key={loc} value={loc}>{loc}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
                <i className="fas fa-tasks text-orange-500"></i>
                {t('competition_status')}
              </label>
              <div className="flex bg-neutral-100 dark:bg-neutral-950 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800 h-[42px]">
                <button
                  onClick={() => setFilterStatus('ALL')}
                  className={`flex-1 rounded-lg text-[10px] font-bold uppercase transition-colors ${filterStatus === 'ALL' ? 'bg-[#ffffff] dark:bg-neutral-800 text-neutral-900 dark:text-white shadow-sm' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200'}`}
                >
                  {t('all')}
                </button>
                <button
                  onClick={() => setFilterStatus('CONCLUDED')}
                  className={`flex-1 rounded-lg text-[10px] font-bold uppercase transition-colors ${filterStatus === 'CONCLUDED' ? 'bg-[#ffffff] dark:bg-neutral-800 text-neutral-900 dark:text-white shadow-sm' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200'}`}
                >
                  {t('concluded')}
                </button>
                <button
                  onClick={() => setFilterStatus('UPCOMING')}
                  className={`flex-1 rounded-lg text-[10px] font-bold uppercase transition-colors ${filterStatus === 'UPCOMING' ? 'bg-[#ffffff] dark:bg-neutral-800 text-neutral-900 dark:text-white shadow-sm' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200'}`}
                >
                  {t('upcoming')}
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
                <i className="fas fa-sort-amount-down text-orange-500"></i>
                {t('order')}
              </label>
              <button
                onClick={() => setSortOrder(sortOrder === 'DESC' ? 'ASC' : 'DESC')}
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-white text-xs rounded-xl px-3.5 py-2.5 flex items-center justify-between hover:border-neutral-300 dark:hover:border-neutral-700 transition-colors group h-[42px]"
              >
                <span className="font-semibold">{sortOrder === 'DESC' ? t('recent_first') : t('oldest_first')}</span>
                <i className={`fas fa-arrow-${sortOrder === 'DESC' ? 'down' : 'up'} text-orange-500`}></i>
              </button>
            </div>
          </div>

          {(filterYear !== currentYearStr || filterLevel !== 'ALL' || filterDiscipline !== 'ALL' || filterLocation !== 'ALL' || filterStatus !== 'ALL' || sortOrder !== 'DESC') && (
            <div className="mt-4 pt-3.5 border-t border-neutral-200 dark:border-neutral-800 flex justify-end">
              <button
                onClick={() => {
                  setFilterYear(currentYearStr);
                  setFilterLevel('ALL');
                  setFilterDiscipline('ALL');
                  setFilterLocation('ALL');
                  setFilterStatus('ALL');
                  setSortOrder('DESC');
                }}
                className="flex items-center gap-2 px-3.5 py-2 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 rounded-xl text-[10px] uppercase font-bold tracking-wider transition-colors cursor-pointer"
              >
                <i className="fas fa-sync-alt text-orange-500"></i>
                {t('reset_filters') || 'Resetta Filtri'}
              </button>
            </div>
          )}
        </div>
      )}

      {viewMode === 'list' ? renderListView() : renderCalendarView()}

      {editingSeries && (
        <SeriesPopup
          competition={editingSeries.comp}
          seriesIndex={editingSeries.index}
          onClose={() => setEditingSeries(null)}
          onSave={(updatedComp) => {
            onUpdate?.(updatedComp);
            setEditingSeries(null);
          }}
        />
      )}

      {shareData && (
        <ShareCard
          competition={shareData.comp}
          societies={societies}
          user={user}
          isPerfectSeries={shareData.isPerfect}
          seriesIndex={shareData.index}
          onClose={() => setShareData(null)}
        />
      )}
    </div>
  );
};

export default HistoryList;
