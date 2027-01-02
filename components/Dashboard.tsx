
import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Competition, CompetitionLevel, Discipline, getDisciplineAcronym, isTrapDiscipline, normalizeDiscipline } from '../types';
import StatsCharts from './StatsCharts';
import ShareCard from './ShareCard';
import { calculateRTE } from '../ratingUtils';
import { isMakeABreak } from '../lib/makeABreak';
import { handleBackdropMouseDown, handleBackdropClick } from '../lib/modalBackdrop';
import { useLanguage } from '../contexts/LanguageContext';

const formatEventDates = (startDate: any, endDate: any, singleDate?: any) => {
  const start = startDate ? new Date(startDate) : null;
  const end = endDate ? new Date(endDate) : null;
  const fallback = singleDate ? new Date(singleDate) : null;

  const isValidDate = (d: Date | null) => d && !isNaN(d.getTime());

  if (isValidDate(start) && isValidDate(end)) {
    if (start!.toDateString() === end!.toDateString()) {
      return start!.toLocaleDateString('it-IT');
    }
    
    const startStr = start!.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' });
    const endStr = end!.toLocaleDateString('it-IT');
    
    if (start!.getFullYear() === end!.getFullYear()) {
      return `${startStr} - ${endStr}`;
    } else {
      return `${start!.toLocaleDateString('it-IT')} - ${endStr}`;
    }
  }

  if (isValidDate(start)) {
    return start!.toLocaleDateString('it-IT');
  }
  if (isValidDate(end)) {
    return end!.toLocaleDateString('it-IT');
  }
  if (isValidDate(fallback)) {
    return fallback!.toLocaleDateString('it-IT');
  }

  return startDate || endDate || singleDate || '---';
};

const isEventDisputed = (ev: any) => {
  if (!ev) return false;
  if (ev.status === 'completed' || ev.status === 'closed') return true;
  const dateStr = ev.end_date || ev.start_date || ev.date;
  if (!dateStr) return false;
  const evDate = new Date(dateStr);
  evDate.setHours(23, 59, 59, 999);
  return evDate < new Date();
};

interface DashboardProps {
  competitions: Competition[];
  userRegistrations?: any[];
  societies: any[];
  events: any[];
  onAddClick: () => void;
  onCoachClick: () => void;
  onNavigate: (view: any, tab?: string, eventId?: string) => void;
  onEditRegistration?: (reg: any) => void;
  user?: any;
  filterYearProp?: string;
  onFilterYearChange?: (val: string) => void;
  filterLevelProp?: string;
  onFilterLevelChange?: (val: string) => void;
  filterDisciplineProp?: string;
  onFilterDisciplineChange?: (val: string) => void;
}

const Dashboard: React.FC<DashboardProps> = ({ 
  competitions = [], 
  userRegistrations = [],
  societies = [], 
  events = [], 
  onAddClick, 
  onCoachClick, 
  onEditRegistration,
  user,
  filterYearProp,
  onFilterYearChange,
  filterLevelProp,
  onFilterLevelChange,
  filterDisciplineProp,
  onFilterDisciplineChange
}) => {
  const { t, language } = useLanguage();
  const [shareData, setShareData] = useState<{ comp: Competition, isPerfect?: boolean } | null>(null);
  
  // Regional Championships Dashboard standings state with Session Storage caching
  const [regionalStandings, setRegionalStandings] = useState<any[]>(() => {
    try {
      const cached = sessionStorage.getItem('clay_tracker_regional_standings');
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });
  const [isRegLoading, setIsRegLoading] = useState(false);
  const [selectedRegionalRanking, setSelectedRegionalRanking] = useState<any | null>(null);
  const [rankingFilter, setRankingFilter] = useState<string>('ALL');
  const [showModalScrollTop, setShowModalScrollTop] = useState(false);
  const [showRegulations, setShowRegulations] = useState(false);
  const currentYearStr = String(new Date().getFullYear());
  const [internalFilterYear, setInternalFilterYear] = useState<string>(currentYearStr);
  const filterYear = filterYearProp !== undefined ? filterYearProp : internalFilterYear;
  const setFilterYear = onFilterYearChange || setInternalFilterYear;

  const [internalFilterLevel, setInternalFilterLevel] = useState<string>('ALL');
  const filterLevel = filterLevelProp !== undefined ? filterLevelProp : internalFilterLevel;
  const setFilterLevel = onFilterLevelChange || setInternalFilterLevel;

  const [internalFilterDiscipline, setInternalFilterDiscipline] = useState<string>('ALL');
  const filterDiscipline = filterDisciplineProp !== undefined ? filterDisciplineProp : internalFilterDiscipline;
  const setFilterDiscipline = onFilterDisciplineChange || setInternalFilterDiscipline;
  const [showReportFilters, setShowReportFilters] = useState<boolean>(false);

  const [regionalYearFilter, setRegionalYearFilter] = useState<string>(
    filterYear === 'ALL' ? '' : filterYear
  );

  useEffect(() => {
    setRegionalYearFilter(filterYear === 'ALL' ? '' : filterYear);
  }, [filterYear]);
  const [selectedTrialDetails, setSelectedTrialDetails] = useState<{
    societyName: string;
    trialLabel: string;
    score: number;
    shooters: any[];
  } | null>(null);

  const fetchRegionalStandings = async (forceRefetch = false) => {
    if (!user) return;

    // Skip auto-fetching if cached data exists and we are not forcing a refresh
    if (!forceRefetch && regionalStandings.length > 0) {
      return;
    }

    setIsRegLoading(true);
    try {
      const res = await fetch('/api/regional-championships');
      if (res.ok) {
        const champs = await res.json();
        // Filter championships where region matches user registered region or is 'Tutte' AND is_visible is true
        const matchingChamps = champs.filter((c: any) => 
          (c.is_visible !== false) && (c.region === 'Tutte' || c.region === user?.society_region)
        );
        
        if (matchingChamps.length === 0) {
          setRegionalStandings([]);
          sessionStorage.removeItem('clay_tracker_regional_standings');
          setIsRegLoading(false);
          return;
        }

        const standingsPromises = matchingChamps.map(async (c: any) => {
          const rRes = await fetch(`/api/regional-championships/${c.id}/ranking`);
          if (rRes.ok) {
            const rData = await rRes.json();
            // Find our shooter
            const myStanding = rData.shooters?.find((s: any) => 
              (user?.shooter_code && s.shooter_code === user.shooter_code) ||
              (s.surname?.toLowerCase() === user?.surname?.toLowerCase() && s.name?.toLowerCase() === user?.name?.toLowerCase())
            );
            return {
              championship: c,
              myStanding: myStanding || null,
              allRankingData: rData
            };
          }
          return null;
        });

        const results = await Promise.all(standingsPromises);
        const filteredResults = results.filter(Boolean);
        setRegionalStandings(filteredResults);

        // Save lightweight version in sessionStorage to prevent QuotaExceededError
        try {
          const createLightweightCache = (items: any[]) => {
            return items.map((item: any) => {
              if (!item || !item.allRankingData) return item;
              const { championship, myStanding, allRankingData } = item;
              const lightweightGrouped: Record<string, any[]> = {};
              if (allRankingData.groupedRankings) {
                for (const [key, shooters] of Object.entries(allRankingData.groupedRankings as Record<string, any[]>)) {
                  lightweightGrouped[key] = (shooters || []).slice(0, 5).map((s: any) => ({
                    id: s.id,
                    shooterId: s.shooterId || s.id,
                    name: s.name,
                    surname: s.surname,
                    shooter_code: s.shooter_code,
                    category: s.category,
                    qualification: s.qualification,
                    position: s.position,
                    total: s.total,
                    totalPenalties: s.totalPenalties,
                    totalTargetsHit: s.totalTargetsHit,
                    bestScores: s.bestScores,
                    classificationMode: s.classificationMode,
                    classificationValue: s.classificationValue,
                    participatedCount: s.participatedCount,
                    isClassified: s.isClassified,
                  }));
                }
              }
              return {
                championship,
                myStanding,
                isLightweightCache: true,
                allRankingData: {
                  championship: allRankingData.championship,
                  groupedRankings: lightweightGrouped,
                  classifiedSocieties: (allRankingData.classifiedSocieties || []).slice(0, 5),
                  trials: allRankingData.trials || [],
                }
              };
            });
          };

          const lightweightData = createLightweightCache(filteredResults);
          sessionStorage.setItem('clay_tracker_regional_standings', JSON.stringify(lightweightData));
        } catch (e) {
          try {
            sessionStorage.removeItem('clay_tracker_champs_list');
            sessionStorage.removeItem('clay_tracker_champs_events');
            sessionStorage.removeItem('clay_tracker_regional_standings');
          } catch {}
          console.warn('Unable to save standings cache to sessionStorage (quota exceeded):', e);
        }
      }
    } catch (err) {
      console.error('Error fetching regional standings on dashboard:', err);
    } finally {
      setIsRegLoading(false);
    }
  };

  useEffect(() => {
    fetchRegionalStandings(false);
  }, [user]);

  // Filtriamo solo le gare REALI (punteggio > 0) per le statistiche
  const upcomingCompetitions = React.useMemo(() => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    
    const comps = competitions
      .filter(c => {
        const compDate = new Date(c.date);
        compDate.setHours(0, 0, 0, 0);
        // Upcoming if date is today or future AND totalScore is 0 (not yet completed)
        return compDate >= now && c.totalScore === 0;
      })
      .map(c => ({
        ...c,
        type: 'competition' as const
      }));

    const regs = userRegistrations
      .filter(r => {
        const regDate = new Date(r.registration_day);
        regDate.setHours(0, 0, 0, 0);
        return regDate >= now;
      })
      .map(r => ({
        id: r.id,
        name: r.event_name,
        date: r.registration_day,
        location: r.event_location,
        discipline: r.event_discipline,
        type: 'registration' as const,
        originalData: r
      }));
    
    return [...comps, ...regs].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [competitions, userRegistrations]);

  const getCompYear = (dateVal: any): string => {
    const m = String(dateVal || '').match(/^(\d{4})/);
    if (m) return m[1];
    const d = new Date(dateVal);
    return Number.isNaN(d.getTime()) ? '' : String(d.getFullYear());
  };

  const availableReportYears = React.useMemo(() => {
    const set = new Set<string>([currentYearStr]);
    competitions.forEach((c) => {
      const y = getCompYear(c.date);
      if (y) set.add(y);
    });
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }, [competitions, currentYearStr]);

  const filteredCompetitions = React.useMemo(() => {
    return competitions.filter((c) => {
      const matchYear = filterYear === 'ALL' || getCompYear(c.date) === filterYear;
      const isTrain = c.discipline === Discipline.TRAINING || c.level === CompetitionLevel.TRAINING;
      const matchLevel =
        filterLevel === 'ALL'
          ? true
          : filterLevel === CompetitionLevel.TRAINING
            ? isTrain
            : !isTrain && String(c.level || '').toLowerCase() === filterLevel.toLowerCase();
      const matchDisc =
        filterDiscipline === 'ALL' ||
        normalizeDiscipline(c.discipline) === normalizeDiscipline(filterDiscipline);
      return matchYear && matchLevel && matchDisc;
    });
  }, [competitions, filterYear, filterLevel, filterDiscipline]);

  const finishedRaces = React.useMemo(
    () => filteredCompetitions.filter(c => c.discipline !== Discipline.TRAINING && c.totalScore > 0),
    [filteredCompetitions]
  );

  const compStats = React.useMemo(() => {
    if (finishedRaces.length === 0) return null;

    const totalHits = finishedRaces.reduce((acc, c) => acc + c.totalScore, 0);
    const totalCompletedSeries = finishedRaces.reduce((acc, c) => acc + c.scores.filter(s => s > 0).length, 0);
    const avg = totalCompletedSeries > 0 ? (totalHits / totalCompletedSeries) : 0;
    
    const gareWithPosition = finishedRaces.filter(c => c.position && c.position > 0);
    let bestPlacementComp = null;
    
    if (gareWithPosition.length > 0) {
      bestPlacementComp = gareWithPosition.reduce((best, current) => {
        if (!best) return current;
        if (current.position! < best.position!) return current;
        if (current.position === best.position) {
          return current.totalScore > best.totalScore ? current : best;
        }
        return best;
      }, null as Competition | null);
    }
    
    return { count: finishedRaces.length, avg, bestPlacementComp };
  }, [finishedRaces]);

  const trainingStats = React.useMemo(() => {
    const allenamenti = filteredCompetitions.filter(c => c.discipline === Discipline.TRAINING && c.totalScore > 0);
    if (allenamenti.length === 0) return null;

    const totalHits = allenamenti.reduce((acc, c) => acc + c.totalScore, 0);
    const totalCompletedSeries = allenamenti.reduce((acc, c) => acc + c.scores.filter(s => s > 0).length, 0);
    const avg = totalCompletedSeries > 0 ? (totalHits / totalCompletedSeries) : 0;
    const totalSeries = allenamenti.reduce((acc, c) => acc + c.scores.filter(s => s > 0).length, 0);
    
    return { count: allenamenti.length, avg, totalSeries };
  }, [filteredCompetitions]);

  const financial = React.useMemo(() => {
    const totalCost = filteredCompetitions.reduce((acc, c) => acc + (c.cost || 0), 0);
    const totalWin = filteredCompetitions.reduce((acc, c) => acc + (c.win || 0), 0);
    return { totalCost, totalWin, balance: totalWin - totalCost };
  }, [filteredCompetitions]);

  const ratings = React.useMemo(() => calculateRTE(filteredCompetitions), [filteredCompetitions]);

  const hasActiveReportFilters =
    filterYear !== currentYearStr || filterLevel !== 'ALL' || filterDiscipline !== 'ALL';
  const activeReportFilterCount =
    (filterYear !== 'ALL' ? 1 : 0) +
    (filterLevel !== 'ALL' ? 1 : 0) +
    (filterDiscipline !== 'ALL' ? 1 : 0);

  const availableRegionalYears = React.useMemo(() => {
    const yearsSet = new Set<number>();
    yearsSet.add(new Date().getFullYear());
    regionalStandings.forEach((stand: any) => {
      if (stand?.championship?.year) {
        yearsSet.add(Number(stand.championship.year));
      }
    });
    return Array.from(yearsSet).sort((a, b) => b - a);
  }, [regionalStandings]);

  const filteredRegionalStandings = React.useMemo(() => {
    if (!regionalYearFilter) return regionalStandings;
    return regionalStandings.filter((stand: any) => String(stand?.championship?.year || '') === regionalYearFilter);
  }, [regionalStandings, regionalYearFilter]);

  if (competitions.length === 0) {
    return (
      <div className="bg-[#ffffff] dark:bg-neutral-900 border-2 border-dashed border-neutral-200 dark:border-neutral-800 rounded-2xl p-10 sm:p-12 text-center">
        <div className="bg-neutral-100 dark:bg-neutral-800 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-5">
          <i className="fas fa-bullseye text-2xl text-neutral-400 dark:text-neutral-500"></i>
        </div>
        <h2 className="text-xl sm:text-2xl font-bold text-neutral-900 dark:text-[#ffffff] mb-2">
          {user?.role === 'society' ? `${t('welcome_society')}, ${user.name}` : t('welcome_shooter')}
        </h2>
        <p className="text-neutral-600 dark:text-neutral-400 mb-6 max-w-sm mx-auto text-sm">
          {user?.role === 'society' 
            ? t('your_shooters_no_results') 
            : t('start_recording_results')}
        </p>
        {user?.role !== 'society' && (
          <button onClick={onAddClick} className="bg-orange-600 hover:bg-orange-700 text-[#ffffff] font-bold py-2.5 px-6 rounded-xl transition-colors text-sm">
            {t('add_result')}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* 0. Filtri Report */}
      <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-3 sm:p-4">
        <div className={`flex flex-wrap items-center justify-between gap-2 ${showReportFilters ? 'mb-3' : ''}`}>
          <button
            type="button"
            onClick={() => setShowReportFilters((prev) => !prev)}
            aria-expanded={showReportFilters}
            className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-200 hover:text-[#c2410c] dark:hover:text-[#fb923c] transition-colors"
          >
            <i className={`fas fa-sliders-h text-[#c2410c] dark:text-[#fb923c] transition-transform ${showReportFilters ? 'rotate-180' : ''}`}></i>
            <span>{language === 'it' ? 'Filtra Report' : 'Filter Report'}</span>
            {activeReportFilterCount > 0 && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-orange-600/15 text-[#c2410c] dark:text-[#fb923c] text-[9px] font-black tabular-nums">
                {activeReportFilterCount}
              </span>
            )}
            <i className={`fas fa-chevron-down text-[9px] text-neutral-400 transition-transform ${showReportFilters ? 'rotate-180' : ''}`}></i>
          </button>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-semibold text-neutral-500 dark:text-neutral-400 tabular-nums">
              {filteredCompetitions.length} / {competitions.length} {language === 'it' ? 'gare' : 'events'}
            </span>
            {(hasActiveReportFilters || filterYear !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setFilterYear(hasActiveReportFilters ? currentYearStr : 'ALL');
                  setFilterLevel('ALL');
                  setFilterDiscipline('ALL');
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-[10px] font-bold uppercase tracking-wider text-[#c2410c] dark:text-[#fb923c] transition-colors"
              >
                <i className="fas fa-undo-alt text-[9px]"></i>
                <span>{hasActiveReportFilters ? (t('reset_filters') || 'Reset') : (language === 'it' ? 'Tutti gli anni' : 'All years')}</span>
              </button>
            )}
          </div>
        </div>
        {showReportFilters && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 animate-in slide-in-from-top-2 duration-150">
          <div className="space-y-1">
            <label className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">
              {t('year_label')}
            </label>
            <div className="relative">
              <select
                value={filterYear}
                onChange={(e) => setFilterYear(e.target.value)}
                aria-label={t('year_label')}
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3 pr-7 py-2 text-xs font-semibold text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none appearance-none cursor-pointer transition-colors"
              >
                <option value="ALL">{language === 'it' ? 'Tutti gli anni' : 'All years'}</option>
                {availableReportYears.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
              <i className="fas fa-chevron-down text-[9px] text-neutral-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">
              {language === 'it' ? 'Tipo Gara' : 'Competition Type'}
            </label>
            <div className="relative">
              <select
                value={filterLevel}
                onChange={(e) => setFilterLevel(e.target.value)}
                aria-label={language === 'it' ? 'Tipo Gara' : 'Competition Type'}
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3 pr-7 py-2 text-xs font-semibold text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none appearance-none cursor-pointer transition-colors"
              >
                <option value="ALL">{language === 'it' ? 'Tutte le gare' : 'All competitions'}</option>
                <option value={CompetitionLevel.PROVINCIAL}>{t('provincial')}</option>
                <option value={CompetitionLevel.REGIONAL}>{t('regional')}</option>
                <option value={CompetitionLevel.NATIONAL}>{t('national')}</option>
                <option value={CompetitionLevel.INTERNATIONAL}>{t('international')}</option>
                <option value={CompetitionLevel.TRAINING}>{t('training')}</option>
              </select>
              <i className="fas fa-chevron-down text-[9px] text-neutral-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">
              {t('discipline')}
            </label>
            <div className="relative">
              <select
                value={filterDiscipline}
                onChange={(e) => setFilterDiscipline(e.target.value)}
                aria-label={t('discipline')}
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3 pr-7 py-2 text-xs font-semibold text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none appearance-none cursor-pointer transition-colors"
              >
                <option value="ALL">{t('all_disciplines')}</option>
                {Object.values(Discipline)
                  .filter((d) => (d as string) !== Discipline.TRAINING && (d as string) !== 'Allenamento / Pratica')
                  .map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
              </select>
              <i className="fas fa-chevron-down text-[9px] text-neutral-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
            </div>
          </div>
        </div>
        )}
      </div>

      {filteredCompetitions.length === 0 && (
        <div className="bg-[#ffffff] dark:bg-neutral-900 border border-dashed border-neutral-300 dark:border-neutral-700 rounded-2xl p-6 sm:p-8 text-center space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
            {language === 'it'
              ? `Nessun dato trovato per i filtri selezionati${filterYear !== 'ALL' ? ` (${filterYear})` : ''}`
              : `No data found for the selected filters${filterYear !== 'ALL' ? ` (${filterYear})` : ''}`}
          </p>
          <button
            type="button"
            onClick={() => {
              setFilterYear('ALL');
              setFilterLevel('ALL');
              setFilterDiscipline('ALL');
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-[10px] font-bold uppercase tracking-wider transition-colors"
          >
            <i className="fas fa-undo-alt text-[9px]"></i>
            <span>{language === 'it' ? 'Mostra tutti gli anni' : 'Show all years'}</span>
          </button>
        </div>
      )}

      {/* 1. Report Gare (Prestazioni in Gara) */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 ml-1">
          <i className="fas fa-trophy text-[#c2410c] dark:text-[#fb923c]"></i>
          <h2 className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">{t('race_performance')}</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-[#ffffff] dark:bg-neutral-900 p-5 sm:p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800">
            <p className="text-neutral-500 dark:text-neutral-400 text-xs font-bold mb-1 uppercase tracking-wider">{t('finished_races')}</p>
            <h3 className="text-3xl sm:text-4xl font-black text-neutral-900 dark:text-[#ffffff] tabular-nums">{compStats?.count || 0}</h3>
          </div>
          <div className="bg-[#ffffff] dark:bg-neutral-900 p-5 sm:p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800">
            <p className="text-neutral-500 dark:text-neutral-400 text-xs font-bold mb-1 uppercase tracking-wider">
              {t('race_average')} {
                finishedRaces.length > 0 && finishedRaces.every(c => c.discipline === Discipline.DCK)
                  ? '/50'
                  : finishedRaces.length > 0 && finishedRaces.every(c => isMakeABreak(c.discipline))
                  ? '/60'
                  : '/25'
              }
            </p>
            <h3 className="text-3xl sm:text-4xl font-black text-[#c2410c] dark:text-[#fb923c] tabular-nums">{compStats?.avg.toFixed(2) || '0.00'}</h3>
          </div>
          <div className="bg-[#ffffff] dark:bg-neutral-900 p-5 sm:p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 relative group">
            <p className="text-neutral-500 dark:text-neutral-400 text-xs font-bold mb-1 uppercase tracking-wider">{t('best_placement')}</p>
            {compStats?.bestPlacementComp ? (
              <div>
                <div className="flex items-baseline justify-between">
                  <div className="flex items-baseline gap-1">
                    <h3 className="text-3xl sm:text-4xl font-black text-neutral-900 dark:text-[#ffffff] tabular-nums">{compStats.bestPlacementComp.position}°</h3>
                    <span className="text-sm font-bold text-neutral-500 dark:text-neutral-400 uppercase">{t('position_label')}</span>
                  </div>
                  <button 
                    onClick={() => setShareData({ comp: compStats.bestPlacementComp! })}
                    className="w-8 h-8 rounded-lg bg-orange-500/10 text-[#c2410c] dark:text-[#fb923c] hover:bg-orange-600 hover:text-[#ffffff] flex items-center justify-center transition-colors opacity-0 group-hover:opacity-100"
                    title={t('share')}
                  >
                    <i className="fas fa-share-alt text-xs"></i>
                  </button>
                </div>
                <div className="mt-1">
                  <p className="text-xs font-bold text-[#c2410c] dark:text-[#fb923c] uppercase truncate" title={compStats.bestPlacementComp.name}>
                    {compStats.bestPlacementComp.name}
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    {t('average')}: <span className="text-neutral-900 dark:text-[#ffffff] font-bold">{compStats.bestPlacementComp.averagePerSeries.toFixed(2)}</span> {
                      (compStats.bestPlacementComp.discipline === Discipline.DCK)
                        ? '/50'
                        : isMakeABreak(compStats.bestPlacementComp.discipline)
                        ? '/60'
                        : '/25'
                    }
                  </p>
                </div>
              </div>
            ) : (
              <h3 className="text-4xl font-black text-neutral-300 dark:text-neutral-700">-</h3>
            )}
          </div>
        </div>
      </div>

      {/* 1.5 Rating Tecnico di Eccellenza (RTE) */}
      {ratings.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between ml-1">
            <div className="flex items-center gap-2">
              <i className="fas fa-star text-amber-500"></i>
              <h2 className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">{t('technical_rating_title')}</h2>
            </div>
            <div className="group relative">
              <i className="fas fa-info-circle text-neutral-400 dark:text-neutral-500 cursor-help"></i>
              <div className="absolute bottom-full right-0 mb-2 w-64 p-3 bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-xl opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50">
                <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                  {t('technical_rating_desc')}
                </p>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {ratings.map((r, idx) => (
              <div key={`${r.discipline}-${idx}`} className="bg-[#ffffff] dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 relative overflow-hidden group">
                <div className="flex justify-between items-start relative z-10">
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider truncate max-w-[150px]" title={getDisciplineAcronym(r.discipline)}>
                      {t(getDisciplineAcronym(r.discipline))}
                    </p>
                    <div className="flex items-baseline gap-1">
                      <h3 className={`text-4xl font-black tabular-nums ${r.isProvvisorio ? 'text-neutral-500 dark:text-neutral-400' : 'text-amber-500'}`}>
                        {r.rating.toFixed(2)}
                      </h3>
                      <span className="text-sm font-bold text-neutral-500 dark:text-neutral-400">
                        /{normalizeDiscipline(r.discipline) === Discipline.DCK ? '50' : isMakeABreak(r.discipline) ? '60' : '25'}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    {r.isProvvisorio ? (
                      <span className="text-[10px] font-bold bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 px-2.5 py-1 rounded-full uppercase border border-neutral-200 dark:border-neutral-700">
                        {t('provvisional')}
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 px-2.5 py-1 rounded-full uppercase border border-amber-500/25">
                        {t('qualified')}
                      </span>
                    )}
                    <p className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 mt-2 uppercase">
                      {r.count} {r.count === 1 ? t('race_singular') : t('races_plural')}
                    </p>
                  </div>
                </div>

                {/* Progress bar to qualification */}
                {r.isProvvisorio && (
                  <div className="mt-4 space-y-1.5">
                    <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider">
                      <span className="text-neutral-500 dark:text-neutral-400">{t('qualification_progress')}</span>
                      <span className="text-[#c2410c] dark:text-[#fb923c]">{r.count}/3</span>
                    </div>
                    <div className="h-1.5 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-orange-600 transition-all duration-1000" 
                        style={{ width: `${(r.count / 3) * 100}%` }}
                      ></div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 1.7 Classifiche Regionali FITAV */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 ml-2">
          <div className="flex items-center gap-2">
            <i className="fas fa-trophy text-orange-500 animate-pulse"></i>
            <h2 className="text-xs font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-[0.2em]">Campionati Regionali Tesserato</h2>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-2.5 py-1">
              <span className="text-[9px] font-black uppercase text-neutral-500 dark:text-neutral-400">Anno:</span>
              <select
                value={regionalYearFilter}
                onChange={(e) => setRegionalYearFilter(e.target.value)}
                className="bg-transparent text-neutral-900 dark:text-[#ffffff] text-[10px] font-bold outline-none cursor-pointer"
                aria-label="Filtra campionati regionali per anno"
              >
                <option value="" className="bg-[#ffffff] dark:bg-neutral-900 text-neutral-900 dark:text-[#ffffff]">Tutti</option>
                {availableRegionalYears.map((y) => (
                  <option key={y} value={String(y)} className="bg-[#ffffff] dark:bg-neutral-900 text-neutral-900 dark:text-[#ffffff]">{y}</option>
                ))}
              </select>
            </div>
            <button
              onClick={() => fetchRegionalStandings(true)}
              disabled={isRegLoading}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-[#ffffff] dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-[10px] font-black uppercase text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] rounded-lg transition disabled:opacity-50"
              title="Aggiorna Classifiche"
            >
              <i className={`fas fa-sync-alt ${isRegLoading ? 'fa-spin text-orange-500' : ''}`}></i>
              <span>Aggiorna</span>
            </button>
          </div>
        </div>

        {isRegLoading ? (
          <div className="flex flex-col items-center justify-center p-8 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-2">
            <i className="fas fa-spinner fa-spin text-orange-500 text-lg"></i>
            <span className="text-[10px] text-neutral-500 dark:text-neutral-400 font-black uppercase tracking-wider">Caricamento classifiche regionali...</span>
          </div>
        ) : filteredRegionalStandings.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {filteredRegionalStandings.map((stand, idx) => {
              const rc = stand.championship;
              const mine = stand.myStanding;
              const allData = stand.allRankingData;
              const keyGroup = mine ? `${mine.classificationMode}_${mine.classificationValue}` : '';
              const groupShoot = keyGroup ? (allData.groupedRankings?.[keyGroup] || []) : [];

              return (
                <div key={rc?.id || `rc_${idx}`} className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-4 rounded-2xl space-y-3 relative overflow-hidden group flex flex-col justify-between">
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 mb-1 flex-wrap">
                          <span className="text-[7.5px] font-black uppercase bg-orange-500/10 text-[#c2410c] dark:text-[#fb923c] px-1.5 py-0.5 rounded border border-orange-500/25">
                            {rc.season === 'Invernale' ? '❄️ Invernale' : '☀️ Estivo'}
                          </span>
                          <span className="text-[7.5px] font-mono text-neutral-500 dark:text-neutral-400">{rc.year}</span>
                        </div>
                        <h4 className="text-xs font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-wider truncate" title={rc.name}>{rc.name}</h4>
                        <span className="text-[8.5px] font-medium text-neutral-500 dark:text-neutral-400 block truncate">{getDisciplineAcronym(rc.discipline)}</span>
                      </div>

                      <button
                        onClick={async () => {
                          if (allData && !stand.isLightweightCache && Object.keys(allData).length > 0) {
                            setSelectedRegionalRanking(allData);
                          } else {
                            if (user && rc?.id) {
                              try {
                                const rRes = await fetch(`/api/regional-championships/${rc.id}/ranking`);
                                if (rRes.ok) {
                                  const fullData = await rRes.json();
                                  setSelectedRegionalRanking(fullData);
                                  return;
                                }
                              } catch (e) {
                                console.error('Error fetching full ranking details for modal:', e);
                              }
                            }
                            setSelectedRegionalRanking(allData);
                          }
                        }}
                        className="shrink-0 px-2.5 py-1.5 bg-orange-600 hover:bg-orange-500 text-[#ffffff] rounded-lg text-[8.5px] font-black uppercase tracking-wider transition-all flex items-center gap-1 cursor-pointer active:scale-95 relative z-10"
                        title="Vedi tutte le classifiche"
                      >
                        <i className="fas fa-trophy pointer-events-none text-[8.5px]"></i>
                        <span>Classifiche</span>
                      </button>
                    </div>

                    {mine ? (
                      <div className="space-y-2 pt-0.5">
                        {/* My standing badge display */}
                        <div className="bg-orange-50 dark:bg-orange-950/20 border border-orange-500/20 p-2.5 rounded-xl">
                          <p className="text-[8.5px] font-black text-neutral-600 dark:text-neutral-400 uppercase tracking-wide">Il Tuo Posizionamento</p>
                          <div className="flex items-baseline gap-1.5 mt-0.5">
                            <span className="text-lg font-black text-neutral-900 dark:text-[#ffffff]">
                              {mine.position ? `${mine.position}°` : '---'}
                            </span>
                            <span className="text-[9px] text-[#c2410c] dark:text-[#fb923c] uppercase font-bold">In Classifica</span>
                            <span className="text-[8.5px] font-mono text-neutral-500 dark:text-neutral-400 ml-auto">
                              ({mine.classificationMode === 'categoria' ? 'Cat.' : 'Qual.'} {mine.classificationValue})
                            </span>
                          </div>
                          <div className="flex items-center justify-between mt-1.5 pt-1.5 border-t border-orange-500/15 text-[8.5px] text-neutral-600 dark:text-neutral-400 font-mono">
                            <span>Pen: <b className="text-[#c2410c] dark:text-[#fb923c] font-bold">{mine.totalPenalties}</b></span>
                            <span>Hit: <b className="text-neutral-900 dark:text-neutral-200 font-bold">{mine.totalTargetsHit}</b></span>
                            <span>Prove: <b className="text-neutral-900 dark:text-neutral-200 font-bold">{mine.participatedCount}/{[rc.trial1_event_id, rc.trial2_event_id, rc.trial3_event_id, rc.trial4_event_id].filter(Boolean).length}</b></span>
                          </div>
                        </div>

                        {!mine.isClassified && mine.participatedCount > 0 && (
                          <div className="bg-orange-50 dark:bg-orange-950/25 border border-orange-500/20 p-2 rounded-xl">
                            <p className="text-[8px] text-[#c2410c] dark:text-[#fb923c] font-bold leading-tight uppercase flex items-center gap-1">
                              <span>⚙️</span> Classifica Provvisoria
                            </p>
                            <p className="text-[8px] text-neutral-600 dark:text-neutral-400 mt-0.5 leading-tight">
                              Disputa almeno <b>{rc.min_trials || ([rc.trial1_event_id, rc.trial2_event_id, rc.trial3_event_id, rc.trial4_event_id].filter(Boolean).length === 1 ? 1 : (rc.season === 'Invernale' ? 2 : 3))} {rc.min_trials === 1 || ([rc.trial1_event_id, rc.trial2_event_id, rc.trial3_event_id, rc.trial4_event_id].filter(Boolean).length === 1 && !rc.min_trials) ? 'prova' : 'prove'}</b> per qualificarti.
                            </p>
                          </div>
                        )}

                        {/* Display podium snippet of my group */}
                        {groupShoot.length > 0 && (
                          <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 p-2 rounded-xl">
                            <span className="text-[8px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest block mb-1">Podio {mine.classificationValue}</span>
                            <div className="space-y-1">
                              {groupShoot.slice(0, 3).map((sh: any, shIdx: number) => {
                                const isMe = (sh.shooterId || sh.id) === mine.shooterId;
                                return (
                                  <div key={sh.shooterId || sh.id || `sh_${shIdx}`} className={`flex items-center justify-between text-[8.5px] px-1.5 py-0.5 rounded ${isMe ? 'bg-orange-500/15 border border-orange-500/25 font-bold' : ''}`}>
                                    <div className="flex items-center gap-1 min-w-0 truncate">
                                      <span className="font-mono text-[8.5px]">{shIdx === 0 ? '🥇' : shIdx === 1 ? '🥈' : '🥉'}</span>
                                      <span className={`truncate ${isMe ? 'text-[#c2410c] dark:text-[#fb923c]' : 'text-neutral-700 dark:text-neutral-300'}`}>{sh.surname} {sh.name}</span>
                                      {isMe && <span className="text-[6.5px] font-black uppercase bg-orange-600 text-[#ffffff] px-1 rounded shrink-0">Tu</span>}
                                    </div>
                                    <span className="font-mono text-neutral-500 dark:text-neutral-400 text-[8px] shrink-0 ml-1">{sh.totalPenalties} pen.</span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Trials brief */}
                        <div className="grid grid-cols-4 gap-1 text-center text-[8px] font-mono">
                          {[1, 2, 3, 4].map(trialIdx => {
                            const scr = mine.trialScores[`trial${trialIdx}` as keyof typeof mine.trialScores];
                            const pen = mine.trialPenalties[`trial${trialIdx}` as keyof typeof mine.trialPenalties];
                            const disc = mine.discardedTrialIdx === trialIdx;

                            return (
                              <div key={trialIdx} className="bg-neutral-50 dark:bg-neutral-950 p-1 rounded border border-neutral-200 dark:border-neutral-800">
                                <span className="text-[7.5px] text-neutral-500 dark:text-neutral-400 block">P{trialIdx}</span>
                                {scr !== null ? (
                                  <div className={disc ? 'line-through text-neutral-400 dark:text-neutral-600' : ''}>
                                    <span className="text-neutral-900 dark:text-neutral-200 font-bold block">{scr}</span>
                                    <span className="text-[7.5px] text-neutral-500 dark:text-neutral-400">({pen}p)</span>
                                  </div>
                                ) : (
                                  <span className="text-neutral-400 dark:text-neutral-600">-</span>
                                )}
                                {disc && <span className="text-[6.5px] text-red-500 font-bold uppercase block">Scarto</span>}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="bg-neutral-50 dark:bg-neutral-950 border border-dashed border-neutral-300 dark:border-neutral-800 p-3 rounded-xl text-center space-y-1 my-auto">
                        <i className="fas fa-exclamation-triangle text-neutral-400 dark:text-neutral-600 text-xs"></i>
                        <p className="text-[9px] text-neutral-600 dark:text-neutral-400 leading-relaxed font-bold">Non qualificat{user?.gender === 'F' ? 'a' : 'o'}</p>
                        <p className="text-[8px] text-neutral-500 dark:text-neutral-400 leading-snug">
                          Devi disputare almeno {rc.min_trials || ([rc.trial1_event_id, rc.trial2_event_id, rc.trial3_event_id, rc.trial4_event_id].filter(Boolean).length === 1 ? 1 : (rc.season === 'Invernale' ? 2 : 3))} {rc.min_trials === 1 || ([rc.trial1_event_id, rc.trial2_event_id, rc.trial3_event_id, rc.trial4_event_id].filter(Boolean).length === 1 && !rc.min_trials) ? 'prova' : 'prove'} per qualificarti.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : regionalStandings.length > 0 ? (
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-8 rounded-2xl text-center space-y-3">
            <div className="bg-neutral-100 dark:bg-neutral-950 w-12 h-12 rounded-full flex items-center justify-center mx-auto text-neutral-500 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-800">
              <i className="fas fa-calendar-times text-base"></i>
            </div>
            <div>
              <p className="text-xs font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-wider">Nessun Campionato per l'Anno {regionalYearFilter}</p>
              <p className="text-[10px] text-neutral-600 dark:text-neutral-400 mt-1 max-w-sm mx-auto leading-relaxed">
                Non sono presenti campionati regionali per l'anno selezionato.
              </p>
              <button
                onClick={() => setRegionalYearFilter('')}
                className="mt-3 px-3 py-1.5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-[#c2410c] dark:text-[#fb923c] text-[10px] font-black uppercase tracking-wider rounded-lg transition"
              >
                Mostra Tutti gli Anni
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-8 rounded-2xl text-center space-y-3">
            <div className="bg-neutral-100 dark:bg-neutral-950 w-12 h-12 rounded-full flex items-center justify-center mx-auto text-neutral-500 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-800">
              <i className="fas fa-award text-base"></i>
            </div>
            <div>
              <p className="text-xs font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-wider">Nessun Campionato Attivo</p>
              <p className="text-[10px] text-neutral-600 dark:text-neutral-400 mt-1 max-w-sm mx-auto leading-relaxed">
                Non sono presenti campionati regionali configurati per la tua regione (<span className="text-[#c2410c] dark:text-[#fb923c] font-bold">{user?.society_region || 'Nessuna regione configurata'}</span>).
              </p>
              {!user?.society_region && (
                <p className="text-[9.5px] text-neutral-500 dark:text-neutral-400 mt-2">
                  💡 Configura la tua regione nella scheda <b>Profilo</b> per visualizzare i campionati del tuo comprensorio.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 2. Statistiche Allenamento */}
      <div className="space-y-4">
        <div className="flex items-center gap-2 ml-2">
          <i className="fas fa-dumbbell text-blue-500"></i>
          <h2 className="text-xs font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-[0.2em]">{t('training_stats')}</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-[#ffffff] dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800">
            <p className="text-neutral-500 dark:text-neutral-400 text-[10px] font-bold mb-1 uppercase tracking-wider">{t('practice_average')} /25</p>
            <h3 className="text-3xl font-black text-blue-600 dark:text-blue-400">{trainingStats?.avg.toFixed(2) || '0.00'}</h3>
          </div>
          <div className="bg-[#ffffff] dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800">
            <p className="text-neutral-500 dark:text-neutral-400 text-[10px] font-bold mb-1 uppercase tracking-wider">{t('finished_series')}</p>
            <h3 className="text-3xl font-black text-neutral-900 dark:text-[#ffffff]">{trainingStats?.totalSeries || 0}</h3>
          </div>
          <div className="bg-[#ffffff] dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800">
            <p className="text-neutral-500 dark:text-neutral-400 text-[10px] font-bold mb-1 uppercase tracking-wider">{t('finished_sessions')}</p>
            <h3 className="text-3xl font-black text-neutral-900 dark:text-[#ffffff]">{trainingStats?.count || 0}</h3>
          </div>
        </div>
      </div>

      {/* 3. Grafici Statistici */}
      <StatsCharts competitions={filteredCompetitions} />

      {/* 4. Bilancio Generale (Bilancio Finanziario) */}
      <div className="bg-[#ffffff] dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
        <div className="flex items-center gap-2 mb-6">
          <i className="fas fa-wallet text-neutral-500 dark:text-neutral-400"></i>
          <h3 className="text-xs font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-[0.2em]">{t('general_balance')}</h3>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:gap-6">
          <div className="bg-neutral-50 dark:bg-neutral-950 p-2 sm:p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 min-w-0 flex flex-col justify-center">
            <p className="text-[8px] sm:text-[10px] text-neutral-500 dark:text-neutral-400 font-bold uppercase mb-1 leading-tight">{t('total_costs')}</p>
            <p className="text-xs sm:text-xl font-black text-red-600 dark:text-red-500 break-words">€{financial.totalCost.toFixed(2)}</p>
          </div>
          <div className="bg-neutral-50 dark:bg-neutral-950 p-2 sm:p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 min-w-0 flex flex-col justify-center">
            <p className="text-[8px] sm:text-[10px] text-neutral-500 dark:text-neutral-400 font-bold uppercase mb-1 leading-tight">{t('race_winnings')}</p>
            <p className="text-xs sm:text-xl font-black text-emerald-600 dark:text-emerald-500 break-words">€{financial.totalWin.toFixed(2)}</p>
          </div>
          <div className="bg-neutral-50 dark:bg-neutral-950 p-2 sm:p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 min-w-0 flex flex-col justify-center">
            <p className="text-[8px] sm:text-[10px] text-neutral-500 dark:text-neutral-400 font-bold uppercase mb-1 leading-tight">{t('net_balance')}</p>
            <p className={`text-xs sm:text-xl font-black break-words ${financial.balance >= 0 ? 'text-blue-600 dark:text-blue-400' : 'text-[#c2410c] dark:text-[#fb923c]'}`}>
              {financial.balance >= 0 ? '+' : ''}€{financial.balance.toFixed(2)}
            </p>
          </div>
        </div>
      </div>

      {/* 5. Prossimi Appuntamenti (Personali) */}
      {upcomingCompetitions.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between ml-2">
            <div className="flex items-center gap-2">
              <i className="fas fa-calendar-check text-emerald-500 animate-pulse"></i>
              <h2 className="text-xs font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-[0.2em]">{t('your_upcoming_appointments')}</h2>
            </div>
            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20">
              {upcomingCompetitions.length} {upcomingCompetitions.length === 1 ? t('event') : t('events_caps')}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {upcomingCompetitions.slice(0, 4).map(item => {
              const d = new Date(item.date);
              const isToday = d.toDateString() === new Date().toDateString();
              const isReg = item.type === 'registration';

              return (
                <div key={`${item.type}-${item.id}`} className={`group relative bg-[#ffffff] dark:bg-neutral-900 p-5 rounded-2xl border ${isToday ? 'border-emerald-500/50 bg-emerald-500/5' : 'border-neutral-200 dark:border-neutral-800'} overflow-hidden transition-all hover:border-emerald-500/40`}>
                  <div className="flex justify-between items-start">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className={`text-[9px] font-black px-1.5 py-0.5 rounded uppercase ${
                          !isReg && normalizeDiscipline((item as any).discipline) === Discipline.TRAINING 
                            ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400' 
                            : 'bg-orange-500/15 text-[#c2410c] dark:text-[#fb923c]'
                        }`}>
                          {isReg 
                            ? t('registration_confirmed') 
                            : normalizeDiscipline((item as any).discipline) === Discipline.TRAINING ? t('training_training_short') : t('race_training_short')
                          }
                        </span>
                        {isToday && <span className="text-[9px] font-black bg-emerald-500 text-[#ffffff] px-1.5 py-0.5 rounded uppercase">{t('today')}</span>}
                      </div>
                      <h4 className="text-lg font-black text-neutral-900 dark:text-[#ffffff] leading-tight group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors line-clamp-1">
                        {item.name}
                      </h4>
                      {user?.role === 'society' && (item as any).userName && (
                        <p className="text-[10px] font-black text-[#c2410c] dark:text-[#fb923c] uppercase tracking-tighter">
                          {t('shooter')}: {(item as any).userSurname} {(item as any).userName}
                        </p>
                      )}
                      <p className="text-xs text-neutral-600 dark:text-neutral-400 flex items-center gap-1.5">
                        <i className={`fas ${isReg ? 'fa-building' : 'fa-location-dot'} text-neutral-500 dark:text-neutral-400`}></i>
                        {item.location}
                        {societies.find(s => s.name === item.location)?.code && (
                          <span className="text-[#c2410c] dark:text-[#fb923c] ml-1">({societies.find(s => s.name === item.location)?.code})</span>
                        )}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-2xl font-black text-neutral-900 dark:text-[#ffffff]">{d.getDate()}</p>
                      <p className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase">{d.toLocaleString(language === 'it' ? 'it-IT' : 'en-US', { month: 'short' })}</p>
                    </div>
                  </div>
                  
                  {isReg && (
                    <div className="mt-4 pt-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
                      <div className="flex flex-col">
                        <span className="text-[8px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest leading-none mb-1">{t('session')}</span>
                        <span className="text-[10px] font-bold text-[#c2410c] dark:text-[#fb923c] uppercase">
                          {item.originalData.shooting_session?.toLowerCase() === 'morning' || item.originalData.shooting_session === 'Mattina' ? t('morning') : 
                           item.originalData.shooting_session?.toLowerCase() === 'afternoon' || item.originalData.shooting_session === 'Pomeriggio' ? t('afternoon') : 
                           t('none_choice')}
                        </span>
                      </div>
                      <button 
                        onClick={() => onEditRegistration?.(item.originalData)}
                        className="px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 text-[10px] font-black uppercase tracking-widest hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-[#ffffff] transition-all flex items-center gap-2"
                      >
                        <i className="fas fa-edit text-orange-500"></i>
                        {t('edit')}
                      </button>
                    </div>
                  )}

                  {!isReg && (item as any).notes && (
                    <p className="mt-3 text-[10px] text-neutral-500 dark:text-neutral-400 italic line-clamp-1 border-t border-neutral-200 dark:border-neutral-800 pt-2">
                      "{ (item as any).notes }"
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 7. Analisi Coach AI - CTA to Full Page */}
      <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 sm:p-8 overflow-hidden relative group cursor-pointer hover:border-orange-500/50 transition-all" onClick={onCoachClick}>
        <div className="flex flex-col sm:flex-row items-center gap-6 relative z-10">
          <div className="w-16 h-16 sm:w-20 sm:h-20 bg-orange-600 rounded-2xl flex items-center justify-center text-[#ffffff] shrink-0">
            <i className="fas fa-user-tie text-2xl sm:text-3xl"></i>
          </div>
          <div className="flex-1 text-center sm:text-left">
            <h3 className="text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight mb-2">
              {user?.role === 'society' ? t('need_team_analysis') : t('want_to_improve_technique')}
            </h3>
            <p className="text-neutral-600 dark:text-neutral-400 text-sm font-medium mb-4">
              {user?.role === 'society' 
                ? t('ai_consultant_analyzed') 
                : t('ai_coach_analyzed')}
            </p>
            <button className="bg-orange-600 hover:bg-orange-500 text-[#ffffff] px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all active:scale-95">
              {t('talk_to_coach')} <i className="fas fa-arrow-right ml-2"></i>
            </button>
          </div>
        </div>
      </div>
      {shareData && (
        <ShareCard
          competition={shareData.comp}
          societies={societies}
          user={user}
          isPerfectSeries={shareData.isPerfect}
          onClose={() => setShareData(null)}
        />
      )}

      {selectedRegionalRanking && (() => {
        const rc = selectedRegionalRanking.championship;
        const groupedRankings = selectedRegionalRanking.groupedRankings || {};
        const classifiedSocieties = selectedRegionalRanking.classifiedSocieties || [];
        const unclassifiedSec = selectedRegionalRanking.shooters ? selectedRegionalRanking.shooters.filter((s: any) => !s.isClassified && (s.participatedCount || 0) > 0) : [];

        const t1Obj = events.find(e => e.id === rc.trial1_event_id);
        const t2Obj = events.find(e => e.id === rc.trial2_event_id);
        const t3Obj = events.find(e => e.id === rc.trial3_event_id);
        const t4Obj = events.find(e => e.id === rc.trial4_event_id);

        const allGroupKeys = Object.keys(groupedRankings).sort();
        const categoryKeys = allGroupKeys.filter(k => k.startsWith('categoria_'));
        const qualificaKeys = allGroupKeys.filter(k => k.startsWith('qualifica_'));

        const filteredGroupKeys = allGroupKeys.filter(groupKey => {
          if (rankingFilter === 'ALL') return true;
          if (rankingFilter === 'CATEGORIA') return groupKey.startsWith('categoria_');
          if (rankingFilter === 'QUALIFICA') return groupKey.startsWith('qualifica_');
          if (rankingFilter === 'SOCIETY') return false;
          return groupKey === rankingFilter;
        });

        const showSocieties = (rankingFilter === 'ALL' || rankingFilter === 'SOCIETY') && classifiedSocieties.length > 0;
        const showUnclassified = (rankingFilter === 'ALL') && unclassifiedSec.length > 0;

        const scrollToSection = (id: string) => {
          const el = document.getElementById(id);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        };

        return createPortal(
          <div 
            className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-[3000] overflow-y-auto cursor-pointer animate-fade-in"
            onMouseDown={handleBackdropMouseDown}
            onClick={(e) => handleBackdropClick(e, () => setSelectedRegionalRanking(null))}
          >
            <div 
              className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-5xl max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-6 relative my-8 cursor-default scroll-smooth"
              onClick={(e) => e.stopPropagation()}
              onScroll={(e) => setShowModalScrollTop(e.currentTarget.scrollTop > 150)}
            >
              {/* Header Navigation */}
              <div id="regional-modal-top" className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-4">
                <div className="flex items-center gap-3">
                  <button 
                    onClick={() => setSelectedRegionalRanking(null)}
                    className="p-2 text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition cursor-pointer"
                    title="Chiudi Classifiche"
                  >
                    <i className="fas fa-chevron-left w-5 h-5 flex items-center justify-center" />
                  </button>
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="text-[9px] font-black uppercase bg-orange-500/10 text-[#c2410c] dark:text-[#fb923c] px-2.5 py-0.5 rounded-full border border-orange-500/20">{getDisciplineAcronym(rc.discipline)}</span>
                      <span className="text-[9px] font-black uppercase bg-blue-500/10 text-blue-600 dark:text-blue-400 px-2.5 py-0.5 rounded-full border border-blue-500/20">{rc.region}</span>
                      <span className="text-[9px] font-mono text-neutral-500 dark:text-neutral-400">{rc.year}</span>
                    </div>
                    <h2 className="text-lg font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-wider">{rc.name}</h2>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => setSelectedRegionalRanking(null)}
                    className="flex items-center gap-2 px-4 py-2 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer active:scale-95"
                    style={{ cursor: 'pointer', pointerEvents: 'auto' }}
                  >
                    Chiudi
                  </button>
                </div>
              </div>

              {/* Toggle Button for Rules/Regulations */}
              <div className="flex justify-start">
                <button
                  type="button"
                  onClick={() => setShowRegulations(!showRegulations)}
                  className="flex items-center gap-2 px-4 py-2 bg-transparent hover:bg-orange-500/10 border border-orange-500/40 hover:border-orange-500 text-[#c2410c] dark:text-[#fb923c] rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer active:scale-95"
                  style={{ cursor: 'pointer', pointerEvents: 'auto' }}
                >
                  <i className={`fas ${showRegulations ? 'fa-eye-slash text-red-500' : 'fa-eye text-orange-500'}`} />
                  {showRegulations ? 'Nascondi Regolamenti' : 'Mostra Regolamenti (Classifica Individuale e Società)'}
                  <i className={`fas ${showRegulations ? 'fa-chevron-up text-neutral-500 dark:text-neutral-400' : 'fa-chevron-down text-neutral-500 dark:text-neutral-400'} ml-1`} />
                </button>
              </div>

              {/* Info Box about Rules (conditionally rendered) */}
              {showRegulations && (
                <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 p-4 rounded-xl text-xs text-neutral-600 dark:text-neutral-400 space-y-4 animate-fade-in">
                  <div>
                    <p className="font-bold text-neutral-900 dark:text-neutral-200 mb-1 flex items-center gap-1.5">
                      <i className="fas fa-user text-orange-500" /> Classifica Individuale:
                    </p>
                    <ul className="list-disc pl-5 space-y-1 text-neutral-600 dark:text-neutral-400">
                      <li>Sono previste {[rc.trial1_event_id, rc.trial2_event_id, rc.trial3_event_id, rc.trial4_event_id].filter(Boolean).length} prove regionali. Per entrare in classifica finale è necessario disputare <b>almeno {rc.min_trials || ([rc.trial1_event_id, rc.trial2_event_id, rc.trial3_event_id, rc.trial4_event_id].filter(Boolean).length === 1 ? 1 : (rc.season === 'Invernale' ? 2 : 3))} prove</b>.</li>
                      <li>Se un tiratore effettua più delle prove richieste, <b>i punteggi peggiori vengono scartati</b>.</li>
                      <li>Le penalità di ogni prova rappresentano la differenza di piattelli rispetto al premier classificato di quella specifica Categoria/Qualifica nel medesimo round.</li>
                      <li>Il tiratore mantiene per tutto il campionato il vincolo di qualifica o categoria stabilito nella sua prima gara disputata.</li>
                    </ul>
                  </div>
                  <div className="border-t border-neutral-200 dark:border-neutral-800 pt-3">
                    <p className="font-bold text-neutral-900 dark:text-neutral-200 mb-1 flex items-center gap-1.5">
                      <i className="fas fa-users text-blue-500" /> Classifica Società TAV:
                    </p>
                    <ul className="list-disc pl-5 space-y-1 text-neutral-600 dark:text-neutral-400">
                      <li>Il punteggio di squadra in ogni prova è determinato dalla somma dei migliori punteggi individuali (hits totali) dei tiratori iscritti alla medesima società.</li>
                      <li>Nelle discipline di <b>Fossa (Trap)</b> concorrono i migliori <b>6 tiratori</b> per ogni prova. Nelle altre discipline concorrono i migliori <b>3 tiratori</b>.</li>
                      <li>Come per l'individuale, le società devono disputare <b>almeno {rc.min_trials || ([rc.trial1_event_id, rc.trial2_event_id, rc.trial3_event_id, rc.trial4_event_id].filter(Boolean).length === 1 ? 1 : (rc.season === 'Invernale' ? 2 : 3))} prove</b> per qualificarsi al campionato. Qualora partecipino a più prove di quelle minime, viene applicato lo <b>scarto della peggiore prestazione</b>.</li>
                    </ul>
                  </div>
                </div>
              )}

              {/* THE TRIALS MAP */}
              <div className={`grid gap-4 ${
                rc.season === 'Estivo' 
                  ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4' 
                  : 'grid-cols-1 sm:grid-cols-3'
              }`}>
                {[1, 2, 3, 4].filter(idx => rc.season === 'Estivo' || idx <= 3).map((trialIdx) => {
                  const trialName = rc[`trial${trialIdx}_name` as keyof typeof rc];
                  const evObj = [t1Obj, t2Obj, t3Obj, t4Obj][trialIdx - 1];
                  const isDisputed = isEventDisputed(evObj);

                  return (
                    <div 
                      key={trialIdx} 
                      className={`border p-3.5 rounded-xl flex items-start gap-3.5 transition-all ${
                        isDisputed 
                          ? 'bg-emerald-500/10 border-emerald-500/30' 
                          : 'bg-neutral-50 dark:bg-neutral-950 border-neutral-200 dark:border-neutral-800'
                      }`}
                    >
                      <span className="p-2.5 rounded-lg text-xs font-mono font-black shrink-0 bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300">
                        {trialIdx}°
                      </span>
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[9px] font-black uppercase tracking-wider block text-neutral-500 dark:text-neutral-400">
                            Regionale - Prova {trialIdx}
                          </span>
                          {isDisputed && (
                            <span className="text-[7px] font-black uppercase tracking-widest bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 px-1.5 py-0.5 rounded">Disputata</span>
                          )}
                        </div>
                        <p className="text-xs font-bold leading-snug break-words text-neutral-900 dark:text-neutral-200">
                          {trialName || 'Non Configurato'}
                        </p>
                        {evObj && (
                          <span className="text-[10px] font-mono block leading-normal text-neutral-600 dark:text-neutral-400">
                            📍 {evObj.location} <br />
                            📅 {formatEventDates(evObj.start_date, evObj.end_date, evObj.date)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* INDIVIDUAL STANDINGS */}
              <div className="space-y-8">
                <div>
                  <h3 className="text-xs font-black text-neutral-600 dark:text-neutral-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                    <i className="fas fa-trophy text-orange-500" /> Classifiche Individuali per Categoria / Qualifica
                  </h3>

                  {/* NAV / FILTER BUTTONS BAR */}
                  {allGroupKeys.length > 0 && (
                    <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 p-3.5 rounded-2xl mb-6 space-y-3">
                      <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-neutral-200 dark:border-neutral-800">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-lg bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-500 text-xs">
                            <i className="fas fa-compass" />
                          </div>
                          <span className="text-xs font-black uppercase tracking-wider text-neutral-900 dark:text-neutral-200">
                            Filtri & Navigazione Rapida
                          </span>
                        </div>
                        <span className="text-[10px] text-neutral-500 dark:text-neutral-400 font-medium">
                          Clicca un pulsante per filtrare o raggiungere subito la classifica desiderata
                        </span>
                      </div>

                      {/* Filter Mode Tabs */}
                      <div className="flex flex-wrap items-center gap-1.5 bg-neutral-100 dark:bg-neutral-900 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800">
                        <button
                          onClick={() => setRankingFilter('ALL')}
                          className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                            rankingFilter === 'ALL'
                              ? 'bg-orange-600 text-[#ffffff]'
                              : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] hover:bg-neutral-200/70 dark:hover:bg-neutral-800'
                          }`}
                        >
                          Tutte le Sezioni ({allGroupKeys.length + (classifiedSocieties.length > 0 ? 1 : 0)})
                        </button>

                        {categoryKeys.length > 0 && (
                          <button
                            onClick={() => {
                              setRankingFilter('CATEGORIA');
                              setTimeout(() => scrollToSection(`group-${categoryKeys[0]}`), 50);
                            }}
                            className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                              rankingFilter === 'CATEGORIA'
                                ? 'bg-orange-600 text-[#ffffff]'
                                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] hover:bg-neutral-200/70 dark:hover:bg-neutral-800'
                            }`}
                          >
                            Solo Categorie ({categoryKeys.length})
                          </button>
                        )}

                        {qualificaKeys.length > 0 && (
                          <button
                            onClick={() => {
                              setRankingFilter('QUALIFICA');
                              setTimeout(() => scrollToSection(`group-${qualificaKeys[0]}`), 50);
                            }}
                            className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                              rankingFilter === 'QUALIFICA'
                                ? 'bg-blue-600 text-[#ffffff]'
                                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] hover:bg-neutral-200/70 dark:hover:bg-neutral-800'
                            }`}
                          >
                            Solo Qualifiche ({qualificaKeys.length})
                          </button>
                        )}

                        {classifiedSocieties.length > 0 && (
                          <button
                            onClick={() => {
                              setRankingFilter('SOCIETY');
                              setTimeout(() => scrollToSection('section-societies'), 50);
                            }}
                            className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                              rankingFilter === 'SOCIETY'
                                ? 'bg-emerald-600 text-[#ffffff]'
                                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] hover:bg-neutral-200/70 dark:hover:bg-neutral-800'
                            }`}
                          >
                            🏆 Solo Società ({classifiedSocieties.length})
                          </button>
                        )}
                      </div>

                      {/* Direct Jump Pills */}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {/* Categorie Pills */}
                        {categoryKeys.map((gKey) => {
                          const [_, val] = gKey.split('_');
                          const isSelected = rankingFilter === gKey;
                          return (
                            <button
                              key={gKey}
                              onClick={() => {
                                if (rankingFilter !== 'ALL' && rankingFilter !== 'CATEGORIA') {
                                  setRankingFilter('ALL');
                                }
                                setTimeout(() => scrollToSection(`group-${gKey}`), 50);
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase transition flex items-center gap-1.5 border cursor-pointer ${
                                isSelected
                                  ? 'bg-orange-500/15 text-[#c2410c] dark:text-[#fb923c] border-orange-500/50'
                                  : 'bg-[#ffffff] dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 hover:text-[#c2410c] dark:hover:text-[#fb923c] border-neutral-200 dark:border-neutral-800 hover:border-orange-500/30'
                              }`}
                            >
                              <span className="text-[8px] font-black px-1 rounded bg-orange-500/15 text-[#c2410c] dark:text-[#fb923c] font-mono">
                                Cat.
                              </span>
                              {val}
                            </button>
                          );
                        })}

                        {/* Qualifiche Pills */}
                        {qualificaKeys.map((gKey) => {
                          const [_, val] = gKey.split('_');
                          const isSelected = rankingFilter === gKey;
                          return (
                            <button
                              key={gKey}
                              onClick={() => {
                                if (rankingFilter !== 'ALL' && rankingFilter !== 'QUALIFICA') {
                                  setRankingFilter('ALL');
                                }
                                setTimeout(() => scrollToSection(`group-${gKey}`), 50);
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase transition flex items-center gap-1.5 border cursor-pointer ${
                                isSelected
                                  ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/50'
                                  : 'bg-[#ffffff] dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 hover:text-blue-600 dark:hover:text-blue-400 border-neutral-200 dark:border-neutral-800 hover:border-blue-500/30'
                              }`}
                            >
                              <span className="text-[8px] font-black px-1 rounded bg-blue-500/15 text-blue-600 dark:text-blue-400 font-mono">
                                Qual.
                              </span>
                              {val}
                            </button>
                          );
                        })}

                        {/* Society Pill */}
                        {classifiedSocieties.length > 0 && (
                          <button
                            onClick={() => {
                              if (rankingFilter === 'CATEGORIA' || rankingFilter === 'QUALIFICA') {
                                setRankingFilter('ALL');
                              }
                              setTimeout(() => scrollToSection('section-societies'), 50);
                            }}
                            className="px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase transition flex items-center gap-1.5 border bg-[#ffffff] dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 hover:text-emerald-600 dark:hover:text-emerald-400 border-neutral-200 dark:border-neutral-800 hover:border-emerald-500/30 cursor-pointer"
                          >
                            <span className="text-[8px] font-black px-1 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-mono">
                              🏆
                            </span>
                            Classifica Società
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {filteredGroupKeys.length === 0 && rankingFilter !== 'SOCIETY' ? (
                    <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 p-8 rounded-xl text-center text-neutral-500 dark:text-neutral-400 text-xs">
                      Nessun risultato trovato per questo filtro. <button onClick={() => setRankingFilter('ALL')} className="text-[#c2410c] dark:text-[#fb923c] underline font-bold ml-1">Mostra Tutti</button>
                    </div>
                  ) : (
                    <div className="space-y-8">
                      {filteredGroupKeys.map((groupKey) => {
                        const shootersInGroup = groupedRankings[groupKey];
                        const [mode, value] = groupKey.split('_');
                        const top1 = shootersInGroup[0];
                        const top2 = shootersInGroup[1];
                        const top3 = shootersInGroup[2];

                        return (
                          <div key={groupKey} id={`group-${groupKey}`} className="bg-[#ffffff] dark:bg-neutral-950 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden scroll-mt-6">
                            {/* Group Header */}
                            <div className="bg-neutral-50 dark:bg-neutral-950 border-b border-neutral-200 dark:border-neutral-800 px-4 py-3 flex items-center justify-between">
                              <span className="text-xs font-black uppercase text-[#c2410c] dark:text-[#fb923c] tracking-widest flex items-center gap-2">
                                <i className="fas fa-award" /> {mode === 'categoria' ? 'Categoria' : 'Qualifica'}: {value}
                              </span>
                              <span className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400">{shootersInGroup.length} tesserati classificati</span>
                            </div>

                            {/* Display Podium for Group if exists at least one */}
                            <div className="p-4 bg-neutral-50/70 dark:bg-neutral-900/50 border-b border-neutral-200 dark:border-neutral-800 flex justify-center items-end py-8 gap-3 sm:gap-6">
                              {/* 2nd Place */}
                              {top2 && (
                                <div className="flex flex-col items-center">
                                  <span className="text-[11px] font-extrabold text-neutral-900 dark:text-[#ffffff] uppercase tracking-wider text-center">{top2.surname} {top2.name.substring(0, 1)}.</span>
                                  <span className="text-[9px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1 line-clamp-1 max-w-[90px] text-center">{top2.society}</span>
                                  <span className="text-xs font-black text-neutral-900 dark:text-neutral-100 bg-neutral-200 dark:bg-neutral-800 px-2 py-0.5 rounded border border-neutral-300 dark:border-neutral-700 flex items-center gap-1 mb-1">
                                    <span className="text-orange-500">{top2.totalPenalties}</span>
                                    <span className="text-[8px] text-neutral-500 dark:text-neutral-400 font-normal uppercase font-sans">pen.</span>
                                  </span>
                                  <div className="w-14 sm:w-20 bg-neutral-200 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-t-lg h-14 flex items-center justify-center relative overflow-hidden group">
                                    <span className="text-sm font-black font-mono text-neutral-600 dark:text-neutral-300">2°</span>
                                  </div>
                                </div>
                              )}

                              {/* 1st Place */}
                              {top1 && (
                                <div className="flex flex-col items-center">
                                  <i className="fas fa-trophy text-amber-500 animate-bounce mb-1" />
                                  <span className="text-xs font-black text-amber-600 dark:text-amber-400 uppercase tracking-wider text-center">{top1.surname} {top1.name.substring(0, 1)}.</span>
                                  <span className="text-[9px] font-extrabold text-neutral-500 dark:text-neutral-400 mb-1 line-clamp-1 max-w-[110px] text-center">{top1.society}</span>
                                  <span className="text-xs font-black text-amber-700 dark:text-amber-400 bg-amber-500/15 px-2 py-0.5 rounded border border-amber-500/30 flex items-center gap-1 mb-1">
                                    <span className="text-amber-600 dark:text-amber-500">{top1.totalPenalties}</span>
                                    <span className="text-[8px] text-amber-600 dark:text-amber-500 font-normal uppercase font-sans">pen.</span>
                                  </span>
                                  <div className="w-16 sm:w-24 bg-amber-500/15 border-2 border-amber-500/40 rounded-t-lg h-20 flex items-center justify-center relative overflow-hidden group">
                                    <span className="text-lg font-black font-mono text-amber-600 dark:text-amber-500">1°</span>
                                  </div>
                                </div>
                              )}

                              {/* 3rd Place */}
                              {top3 && (
                                <div className="flex flex-col items-center">
                                  <span className="text-[11px] font-extrabold text-[#c2410c] dark:text-[#fb923c] uppercase tracking-wider text-center">{top3.surname} {top3.name.substring(0, 1)}.</span>
                                  <span className="text-[9px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1 line-clamp-1 max-w-[90px] text-center">{top3.society}</span>
                                  <span className="text-xs font-black text-[#c2410c] dark:text-[#fb923c] bg-orange-500/10 px-2 py-0.5 rounded border border-orange-500/25 flex items-center gap-1 mb-1">
                                    <span className="text-orange-500">{top3.totalPenalties}</span>
                                    <span className="text-[8px] text-neutral-500 dark:text-neutral-400 font-normal uppercase font-sans">pen.</span>
                                  </span>
                                  <div className="w-14 sm:w-20 bg-orange-500/10 border border-orange-500/30 rounded-t-lg h-10 flex items-center justify-center relative overflow-hidden group">
                                    <span className="text-sm font-black font-mono text-[#c2410c] dark:text-[#fb923c]">3°</span>
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* Detailed table for the group */}
                            <div className="overflow-x-auto">
                              <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                  <tr className="bg-neutral-50 dark:bg-neutral-900 text-[9px] font-black uppercase text-neutral-500 dark:text-neutral-400 tracking-wider border-b border-neutral-200 dark:border-neutral-800">
                                    <th className="py-2.5 px-4 text-center">Pos</th>
                                    <th className="py-2.5 px-2">Tiratore</th>
                                    <th className="py-2.5 px-2">TAV Società</th>
                                    <th className="py-2.5 px-2 text-center">Totale Penalità</th>
                                    <th className="py-2.5 px-2 text-center">1° Prova</th>
                                    <th className="py-2.5 px-2 text-center">2° Prova</th>
                                    <th className="py-2.5 px-2 text-center">3° Prova</th>
                                    <th className="py-2.5 px-2 text-center">4° Prova</th>
                                    <th className="py-2.5 px-4 text-center">Hits Totali</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 bg-[#ffffff] dark:bg-neutral-950 text-neutral-700 dark:text-neutral-300">
                                  {shootersInGroup.map((s: any, sIdx: number) => {
                                    const isMe = s.shooterId === user?.id || (user?.surname && s.surname?.toLowerCase() === user.surname?.toLowerCase() && s.name?.toLowerCase() === user.name?.toLowerCase());
                                    return (
                                      <tr key={s.shooterId || s.id || `sh_${sIdx}`} className={`hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition ${isMe ? 'bg-orange-500/10 font-bold border-l-2 border-l-orange-500' : ''}`}>
                                        <td className="py-2.5 px-4 font-mono font-black text-center text-neutral-600 dark:text-neutral-400">
                                          {s.position === 1 ? '🥇 1' : s.position === 2 ? '🥈 2' : s.position === 3 ? '🥉 3' : `${s.position}°`}
                                        </td>
                                        <td className="py-2.5 px-2 font-bold text-neutral-900 dark:text-[#ffffff]">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className={isMe ? 'text-[#c2410c] dark:text-[#fb923c]' : ''}>{s.surname} {s.name}</span>
                                            {isMe && <span className="text-[7px] font-black uppercase bg-orange-600 text-[#ffffff] px-1 rounded-sm">Tu</span>}
                                            {!s.isClassified && (
                                              <span className="text-[7.5px] font-black uppercase tracking-wider bg-orange-500/10 text-[#c2410c] dark:text-[#fb923c] border border-orange-500/20 px-1 py-0.5 rounded-sm">
                                                {s.participatedCount}/{rc.min_trials || ([rc.trial1_event_id, rc.trial2_event_id, rc.trial3_event_id, rc.trial4_event_id].filter(Boolean).length === 1 ? 1 : (rc.season === 'Invernale' ? 2 : 3))} prove
                                              </span>
                                            )}
                                          </div>
                                          <span className="text-[8px] font-mono text-neutral-500 dark:text-neutral-400 block">Code: {s.shooter_code || '---'}</span>
                                        </td>
                                        <td className="py-2.5 px-2 text-neutral-600 dark:text-neutral-400">{s.society || '---'}</td>
                                        <td className="py-2.5 px-2 text-center font-black text-[#c2410c] dark:text-[#fb923c]">{s.totalPenalties}</td>

                                        {/* Render Trial 1 */}
                                        <td className="py-2.5 px-2 text-center font-mono">
                                          {s.trialScores.trial1 !== null ? (
                                            <div className={`${s.discardedTrialIdx === 1 ? 'line-through text-neutral-400 dark:text-neutral-500' : ''}`}>
                                              <span className="font-semibold text-neutral-900 dark:text-neutral-200">{s.trialScores.trial1}</span>
                                              <span className="text-[9px] text-neutral-500 dark:text-neutral-400 ml-1">({s.trialPenalties.trial1}p)</span>
                                              {s.discardedTrialIdx === 1 && <span className="text-[8px] font-bold text-red-500 block scale-90">Scarto</span>}
                                            </div>
                                          ) : (
                                            <span className="text-neutral-400 dark:text-neutral-600">-</span>
                                          )}
                                        </td>

                                        {/* Render Trial 2 */}
                                        <td className="py-2.5 px-2 text-center font-mono">
                                          {s.trialScores.trial2 !== null ? (
                                            <div className={`${s.discardedTrialIdx === 2 ? 'line-through text-neutral-400 dark:text-neutral-500' : ''}`}>
                                              <span className="font-semibold text-neutral-900 dark:text-neutral-200">{s.trialScores.trial2}</span>
                                              <span className="text-[9px] text-neutral-500 dark:text-neutral-400 ml-1">({s.trialPenalties.trial2}p)</span>
                                              {s.discardedTrialIdx === 2 && <span className="text-[8px] font-bold text-red-500 block scale-90">Scarto</span>}
                                            </div>
                                          ) : (
                                            <span className="text-neutral-400 dark:text-neutral-600">-</span>
                                          )}
                                        </td>

                                        {/* Render Trial 3 */}
                                        <td className="py-2.5 px-2 text-center font-mono">
                                          {s.trialScores.trial3 !== null ? (
                                            <div className={`${s.discardedTrialIdx === 3 ? 'line-through text-neutral-400 dark:text-neutral-500' : ''}`}>
                                              <span className="font-semibold text-neutral-900 dark:text-neutral-200">{s.trialScores.trial3}</span>
                                              <span className="text-[9px] text-neutral-500 dark:text-neutral-400 ml-1">({s.trialPenalties.trial3}p)</span>
                                              {s.discardedTrialIdx === 3 && <span className="text-[8px] font-bold text-red-500 block scale-90">Scarto</span>}
                                            </div>
                                          ) : (
                                            <span className="text-neutral-400 dark:text-neutral-600">-</span>
                                          )}
                                        </td>

                                        {/* Render Trial 4 */}
                                        <td className="py-2.5 px-2 text-center font-mono">
                                          {s.trialScores.trial4 !== null ? (
                                            <div className={`${s.discardedTrialIdx === 4 ? 'line-through text-neutral-400 dark:text-neutral-500' : ''}`}>
                                              <span className="font-semibold text-neutral-900 dark:text-neutral-200">{s.trialScores.trial4}</span>
                                              <span className="text-[9px] text-neutral-500 dark:text-neutral-400 ml-1">({s.trialPenalties.trial4}p)</span>
                                              {s.discardedTrialIdx === 4 && <span className="text-[8px] font-bold text-red-500 block scale-90">Scarto</span>}
                                            </div>
                                          ) : (
                                            <span className="text-neutral-400 dark:text-neutral-600">-</span>
                                          )}
                                        </td>

                                        <td className="py-2.5 px-4 text-center font-mono text-neutral-700 dark:text-neutral-300 font-bold">{s.totalTargetsHit}</td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* SOCIETIES SECTION */}
                {showSocieties && (
                  <div id="section-societies" className="scroll-mt-6">
                    <h3 className="text-xs font-black text-neutral-600 dark:text-neutral-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                      <i className="fas fa-building text-orange-500" /> Classifica Campionato Società TAV
                    </h3>

                    <div className="bg-[#ffffff] dark:bg-neutral-950 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                      <div className="bg-neutral-50 dark:bg-neutral-950 border-b border-neutral-200 dark:border-neutral-800 px-4 py-3 flex items-center justify-between">
                        <span className="text-xs font-black uppercase text-blue-600 dark:text-blue-400 tracking-widest">Classifica TAV Regionale</span>
                        <span className="text-[10px] font-mono text-neutral-500 dark:text-neutral-400 font-sans">Top {isTrapDiscipline(rc.discipline) ? '6' : '3'} Tiratori per prova</span>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-neutral-50 dark:bg-neutral-900 text-[9px] font-black uppercase text-neutral-500 dark:text-neutral-400 tracking-wider border-b border-neutral-200 dark:border-neutral-800">
                              <th className="py-2.5 px-4 text-center">Pos</th>
                              <th className="py-2.5 px-2">Società</th>
                              <th className="py-2.5 px-2 text-center">Totale Penalità</th>
                              <th className="py-2.5 px-2 text-center">1° Prova</th>
                              <th className="py-2.5 px-2 text-center">2° Prova</th>
                              <th className="py-2.5 px-2 text-center">3° Prova</th>
                              <th className="py-2.5 px-2 text-center">4° Prova</th>
                              <th className="py-2.5 px-4 text-center">Punti Totali</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 bg-[#ffffff] dark:bg-neutral-950 text-neutral-700 dark:text-neutral-300">
                            {classifiedSocieties.map((soc: any) => {
                              return (
                                <tr key={soc.societyName} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition">
                                  <td className="py-2.5 px-4 font-mono font-black text-center text-neutral-600 dark:text-neutral-400">
                                    {soc.position === 1 ? '🥇 1' : soc.position === 2 ? '🥈 2' : soc.position === 3 ? '🥉 3' : `${soc.position}°`}
                                  </td>
                                  <td className="py-2.5 px-2 font-bold text-neutral-900 dark:text-[#ffffff]">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span>{soc.societyName}</span>
                                      {!soc.isClassified && (
                                        <span className="text-[7.5px] font-black uppercase tracking-wider bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 px-1 py-0.5 rounded-sm">
                                          {soc.participatedCount}/{rc.min_trials || ([rc.trial1_event_id, rc.trial2_event_id, rc.trial3_event_id, rc.trial4_event_id].filter(Boolean).length === 1 ? 1 : (rc.season === 'Invernale' ? 2 : 3))} prove
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-2 text-center font-black text-[#c2410c] dark:text-[#fb923c]">{soc.totalPenalties}</td>

                                  {/* Render Trial 1 */}
                                  <td 
                                    className={`py-2.5 px-2 text-center font-mono ${soc.trialScores.trial1 !== null ? 'cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-800/50 rounded transition-colors' : ''}`}
                                    onClick={() => {
                                      if (soc.trialScores.trial1 !== null) {
                                        setSelectedTrialDetails({
                                          societyName: soc.societyName,
                                          trialLabel: rc.trial1_name || '1° Prova',
                                          score: soc.trialScores.trial1,
                                          shooters: soc.trialDetails?.trial1 || []
                                        });
                                      }
                                    }}
                                    title={soc.trialScores.trial1 !== null ? "Clicca per visualizzare i dettagli dei tiratori" : undefined}
                                  >
                                    {soc.trialScores.trial1 !== null ? (
                                      <div className={`${soc.discardedTrialIdx === 1 ? 'line-through text-neutral-400 dark:text-neutral-500' : ''}`}>
                                        <span className="font-semibold text-[#c2410c] dark:text-[#fb923c] underline decoration-dashed decoration-orange-500/40 underline-offset-2">{soc.trialScores.trial1}</span>
                                        <span className="text-[9px] text-neutral-500 dark:text-neutral-400 ml-1">({soc.trialPenalties.trial1}p)</span>
                                      </div>
                                    ) : (
                                      <span className="text-neutral-400 dark:text-neutral-600">-</span>
                                    )}
                                  </td>

                                  {/* Render Trial 2 */}
                                  <td 
                                    className={`py-2.5 px-2 text-center font-mono ${soc.trialScores.trial2 !== null ? 'cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-800/50 rounded transition-colors' : ''}`}
                                    onClick={() => {
                                      if (soc.trialScores.trial2 !== null) {
                                        setSelectedTrialDetails({
                                          societyName: soc.societyName,
                                          trialLabel: rc.trial2_name || '2° Prova',
                                          score: soc.trialScores.trial2,
                                          shooters: soc.trialDetails?.trial2 || []
                                        });
                                      }
                                    }}
                                    title={soc.trialScores.trial2 !== null ? "Clicca per visualizzare i dettagli dei tiratori" : undefined}
                                  >
                                    {soc.trialScores.trial2 !== null ? (
                                      <div className={`${soc.discardedTrialIdx === 2 ? 'line-through text-neutral-400 dark:text-neutral-500' : ''}`}>
                                        <span className="font-semibold text-[#c2410c] dark:text-[#fb923c] underline decoration-dashed decoration-orange-500/40 underline-offset-2">{soc.trialScores.trial2}</span>
                                        <span className="text-[9px] text-neutral-500 dark:text-neutral-400 ml-1">({soc.trialPenalties.trial2}p)</span>
                                      </div>
                                    ) : (
                                      <span className="text-neutral-400 dark:text-neutral-600">-</span>
                                    )}
                                  </td>

                                  {/* Render Trial 3 */}
                                  <td 
                                    className={`py-2.5 px-2 text-center font-mono ${soc.trialScores.trial3 !== null ? 'cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-800/50 rounded transition-colors' : ''}`}
                                    onClick={() => {
                                      if (soc.trialScores.trial3 !== null) {
                                        setSelectedTrialDetails({
                                          societyName: soc.societyName,
                                          trialLabel: rc.trial3_name || '3° Prova',
                                          score: soc.trialScores.trial3,
                                          shooters: soc.trialDetails?.trial3 || []
                                        });
                                      }
                                    }}
                                    title={soc.trialScores.trial3 !== null ? "Clicca per visualizzare i dettagli dei tiratori" : undefined}
                                  >
                                    {soc.trialScores.trial3 !== null ? (
                                      <div className={`${soc.discardedTrialIdx === 3 ? 'line-through text-neutral-400 dark:text-neutral-500' : ''}`}>
                                        <span className="font-semibold text-[#c2410c] dark:text-[#fb923c] underline decoration-dashed decoration-orange-500/40 underline-offset-2">{soc.trialScores.trial3}</span>
                                        <span className="text-[9px] text-neutral-500 dark:text-neutral-400 ml-1">({soc.trialPenalties.trial3}p)</span>
                                      </div>
                                    ) : (
                                      <span className="text-neutral-400 dark:text-neutral-600">-</span>
                                    )}
                                  </td>

                                  {/* Render Trial 4 */}
                                  <td 
                                    className={`py-2.5 px-2 text-center font-mono ${soc.trialScores.trial4 !== null ? 'cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-800/50 rounded transition-colors' : ''}`}
                                    onClick={() => {
                                      if (soc.trialScores.trial4 !== null) {
                                        setSelectedTrialDetails({
                                          societyName: soc.societyName,
                                          trialLabel: rc.trial4_name || '4° Prova',
                                          score: soc.trialScores.trial4,
                                          shooters: soc.trialDetails?.trial4 || []
                                        });
                                      }
                                    }}
                                    title={soc.trialScores.trial4 !== null ? "Clicca per visualizzare i dettagli dei tiratori" : undefined}
                                  >
                                    {soc.trialScores.trial4 !== null ? (
                                      <div className={`${soc.discardedTrialIdx === 4 ? 'line-through text-neutral-400 dark:text-neutral-500' : ''}`}>
                                        <span className="font-semibold text-[#c2410c] dark:text-[#fb923c] underline decoration-dashed decoration-orange-500/40 underline-offset-2">{soc.trialScores.trial4}</span>
                                        <span className="text-[9px] text-neutral-500 dark:text-neutral-400 ml-1">({soc.trialPenalties.trial4}p)</span>
                                      </div>
                                    ) : (
                                      <span className="text-neutral-400 dark:text-neutral-600">-</span>
                                    )}
                                  </td>

                                  <td className="py-2.5 px-4 text-center font-mono text-neutral-700 dark:text-neutral-300 font-bold">{soc.totalScoreSum}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {/* UNCLASSIFIED SECTION */}
                {showUnclassified && (
                  <div id="section-unclassified" className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 p-4 rounded-xl scroll-mt-6">
                    <span className="text-xs font-black text-neutral-600 dark:text-neutral-400 uppercase tracking-widest block mb-2 font-sans">Tiratori Iscritti in Attesa di Qualificazione (meno prove di quelle richieste):</span>
                    <div className="flex flex-wrap gap-2">
                      {unclassifiedSec.map((s: any, sIdx: number) => (
                        <span key={s.shooterId || s.id || `unclass_${sIdx}`} className="px-2.5 py-1 bg-[#ffffff] dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 rounded-lg text-xs font-medium border border-neutral-200 dark:border-neutral-800 font-sans">
                          {s.surname} {s.name} ({s.participatedCount} prove)
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 flex justify-end">
                <button 
                  onClick={() => setSelectedRegionalRanking(null)}
                  className="px-5 py-2.5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer active:scale-95"
                >
                  Chiudi Classifiche
                </button>
              </div>

              {/* Floating Back-to-Top Button */}
              {showModalScrollTop && (
                <button
                  onClick={() => {
                    const el = document.getElementById('regional-modal-top');
                    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="fixed bottom-6 right-6 md:bottom-8 md:right-8 z-[3200] bg-orange-600 hover:bg-orange-500 text-[#ffffff] font-black text-xs px-4 py-2.5 rounded-full shadow-lg border border-orange-400/40 flex items-center gap-2 transition-all transform hover:scale-105 active:scale-95 cursor-pointer animate-fade-in group"
                  title="Torna in cima alla pagina"
                >
                  <i className="fas fa-arrow-up text-sm transition-transform group-hover:-translate-y-0.5" />
                  <span className="font-bold uppercase tracking-wider text-[11px]">Torna in cima</span>
                </button>
              )}
            </div>
          </div>,
          document.body
        );
      })()}

      {/* --- POPUP DETTAGLI SQUADRA SOCIETÀ PER PROVA --- */}
      {selectedTrialDetails && createPortal(
        <div 
          className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-[3100] cursor-pointer animate-fade-in"
          onMouseDown={handleBackdropMouseDown}
          onClick={(e) => handleBackdropClick(e, () => setSelectedTrialDetails(null))}
        >
          <div 
            className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-4 relative overflow-hidden cursor-default"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
              <div>
                <h4 className="text-xs font-black text-[#c2410c] dark:text-[#fb923c] uppercase tracking-widest">Dettaglio Punteggio</h4>
                <p className="text-[10px] font-bold text-neutral-900 dark:text-[#ffffff] mt-0.5">{selectedTrialDetails.societyName}</p>
              </div>
              <button 
                onClick={() => setSelectedTrialDetails(null)}
                className="text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition cursor-pointer font-bold text-lg leading-none"
              >
                ×
              </button>
            </div>

            <div className="space-y-3">
              <div className="bg-neutral-50 dark:bg-neutral-950 p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
                <div>
                  <span className="text-[9px] font-black uppercase text-neutral-500 dark:text-neutral-400 tracking-wider">Prova Selezionata</span>
                  <p className="text-xs font-bold text-neutral-900 dark:text-neutral-200 mt-0.5">{selectedTrialDetails.trialLabel}</p>
                </div>
                <div className="text-right">
                  <span className="text-[9px] font-black uppercase text-neutral-500 dark:text-neutral-400 tracking-wider">Punteggio Totale</span>
                  <p className="text-lg font-black text-[#c2410c] dark:text-[#fb923c]">{selectedTrialDetails.score}</p>
                </div>
              </div>

              <div>
                <p className="text-[10px] font-black text-neutral-600 dark:text-neutral-400 uppercase tracking-widest mb-2 flex items-center gap-1.5">
                  <i className="fas fa-users text-neutral-500 dark:text-neutral-400" /> Tiratori Contribuenti
                </p>

                {selectedTrialDetails.shooters.length === 0 ? (
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 italic p-3 text-center bg-neutral-50 dark:bg-neutral-950 rounded-lg border border-neutral-200 dark:border-neutral-800">
                    Nessun tiratore ha contribuito a questo punteggio per questa prova.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {selectedTrialDetails.shooters.map((s: any, idx: number) => (
                      <div 
                        key={s.id || idx} 
                        className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 p-2.5 rounded-lg flex items-center justify-between hover:bg-neutral-100 dark:hover:bg-neutral-800/70 transition"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="w-5 h-5 rounded-full bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 flex items-center justify-center font-mono text-[9px] font-bold">
                            {idx + 1}
                          </span>
                          <div>
                            <span className="text-xs font-bold text-neutral-900 dark:text-[#ffffff] uppercase">{s.surname} {s.name}</span>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              {s.category && (
                                <span className="text-[8px] font-bold uppercase tracking-wider bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-neutral-300 dark:border-neutral-700 px-1 py-0.2 rounded">
                                  {s.category}
                                </span>
                              )}
                              {s.mode && (
                                <span className="text-[7.5px] text-neutral-500 dark:text-neutral-400 font-mono">
                                  ({s.mode === 'categoria' ? 'Categoria' : 'Qualifica'})
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="text-xs font-black text-[#c2410c] dark:text-[#fb923c]">{s.score}</span>
                          <span className="text-[8px] text-neutral-500 dark:text-neutral-400 block font-sans">centrati</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 flex justify-end">
              <button 
                onClick={() => setSelectedTrialDetails(null)}
                className="px-4 py-2 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 text-[10px] font-black uppercase tracking-wider rounded-lg transition cursor-pointer"
              >
                Chiudi
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default Dashboard;
