import React, { useCallback } from 'react';
import { createPortal } from 'react-dom';
import ShooterSearch from '../ShooterSearch';
import SocietySearch from '../SocietySearch';
import { Competition, User, UserRole, Discipline, getSeriesLayout, getDisciplineAcronym, normalizeDiscipline } from '../../types';
import { calculateRTE, shortenCategoryName } from '../../ratingUtils';
import { isMakeABreak } from '../../lib/makeABreak';
import { handleBackdropMouseDown, handleBackdropClick } from '../../lib/modalBackdrop';
import { useAdmin } from '../../contexts/AdminContext';
import { useUI } from '../../contexts/UIContext';
import { useLanguage } from '../../contexts/LanguageContext';

interface ResultsManagementProps {
  currentUser: any;
  token: string;
  onEditCompetition?: (comp?: Competition, userId?: number) => void;
  onDeleteCompetition?: (id: string) => Promise<boolean | void> | void;
}

const safeParseArray = (val: any) => {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

// Result Row Component
const ResultRow = React.memo(({ 
  result, 
  onSelect,
  isLoading
}: { 
  result: any, 
  onSelect: (result: any) => void,
  isLoading?: boolean
}) => {
  const { t } = useLanguage();
  return (
    <tr 
      className="group bg-[#ffffff] dark:bg-neutral-900/70 hover:bg-neutral-50 dark:hover:bg-neutral-800/70 transition-all border border-neutral-200 dark:border-neutral-800"
    >
      <td className="px-4 py-4 rounded-l-2xl border-y border-l border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 flex items-center justify-center text-orange-600 dark:text-orange-500 text-xs font-black">
            {result.avatar ? (
              <img src={result.avatar} alt="" className="w-full h-full object-cover rounded-lg" />
            ) : (
              `${result.userName?.[0] || ''}${result.userSurname?.[0] || ''}`
            )}
          </div>
          <div className="flex flex-col">
            <span className="text-xs font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight group-hover:text-orange-600 dark:group-hover:text-orange-500 transition-colors">
              {result.userSurname} {result.userName}
            </span>
            <span className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">
              {result.society || '-'}
            </span>
          </div>
        </div>
      </td>
      <td className="px-4 py-4 border-y border-neutral-200 dark:border-neutral-800">
        <div className="text-[10px] font-bold text-neutral-600 dark:text-neutral-400 uppercase">
          {shortenCategoryName(result.category || '-')} / {shortenCategoryName(result.qualification || '-')}
        </div>
      </td>
      <td className="px-4 py-4 text-center border-y border-neutral-200 dark:border-neutral-800">
        <div className="text-xs font-bold text-neutral-900 dark:text-[#ffffff]">
          {result.totalCompetitions}
        </div>
      </td>
      <td className="px-4 py-4 text-center border-y border-neutral-200 dark:border-neutral-800">
        <div className="flex flex-col items-center">
          <div className={`text-sm font-black ${result.rteCount < 3 ? 'text-neutral-500' : 'text-amber-600 dark:text-amber-500'}`}>
            {result.rte > 0 ? result.rte.toFixed(2) : '-'}
          </div>
          {result.rte > 0 && (
            <span className={`text-[8px] font-black uppercase tracking-tighter ${result.rteCount < 3 ? 'text-neutral-500 dark:text-neutral-600' : 'text-amber-600/70 dark:text-amber-500/70'}`}>
              {result.rteCount < 3 ? t('provvisional') : t('qualified')}
            </span>
          )}
        </div>
      </td>
      <td className="px-4 py-4 text-right rounded-r-2xl border-y border-r border-neutral-200 dark:border-neutral-800">
        <button 
          type="button"
          disabled={isLoading}
          onClick={() => onSelect(result)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600/15 dark:bg-orange-600/20 text-orange-600 dark:text-orange-500 hover:bg-orange-600 hover:text-[#ffffff] border border-orange-600/40 hover:border-orange-500 transition-all ml-auto group-hover:scale-105 shadow-sm hover:shadow-orange-600/20 disabled:opacity-60 disabled:cursor-wait cursor-pointer"
          title={t('view_results')}
        >
          <i className={`fas ${isLoading ? 'fa-spinner fa-spin' : 'fa-eye'} text-sm`}></i>
          <span className="text-[10px] font-black uppercase tracking-widest hidden sm:inline">{t('view_results')}</span>
        </button>
      </td>
    </tr>
  );
});

const ResultsManagement: React.FC<ResultsManagementProps> = ({
  currentUser, token, onEditCompetition, onDeleteCompetition
}) => {
  const { t, language } = useLanguage();
  const { triggerConfirm } = useUI();
  const {
    societies, allResults, setAllResults, totalResults, resultsPage, setResultsPage, resultsPerPage,
    filterShooter, setFilterShooter, filterSociety, setFilterSociety, filterDiscipline, setFilterDiscipline, filterLocation, setFilterLocation, filterYear, setFilterYear,
    filterLevel, setFilterLevel, filterDate, setFilterDate, filterMonth, setFilterMonth, filterCategory, setFilterCategory, filterQualification, setFilterQualification,
    filterOptions, allUsers: shooters, selectedShooterResults, setSelectedShooterResults, setShareData,
    showFilters, setShowFilters
  } = useAdmin();

  const [expandedResultKeys, setExpandedResultKeys] = React.useState<Record<string, boolean>>({});
  const [isLoadingShooterResults, setIsLoadingShooterResults] = React.useState(false);
  const [loadingShooterId, setLoadingShooterId] = React.useState<number | string | null>(null);
  const [shooterResultsError, setShooterResultsError] = React.useState<string | null>(null);
  const [editingCompId, setEditingCompId] = React.useState<string | number | null>(null);
  const lastSelectedRef = React.useRef<any>(null);
  const abortRef = React.useRef<AbortController | null>(null);
  const reqSeqRef = React.useRef(0);

  const toggleResultDetails = (key: string) => {
    setExpandedResultKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const closeShooterModal = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    reqSeqRef.current += 1;
    setIsLoadingShooterResults(false);
    setLoadingShooterId(null);
    setShooterResultsError(null);
    setSelectedShooterResults(null);
  }, [setSelectedShooterResults]);

  React.useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const hasActiveFilters = filterShooter !== '' || filterSociety !== '' || filterDiscipline !== '' || filterLocation !== '' || filterYear !== '' || filterLevel !== '' || filterDate !== '' || filterMonth !== '' || filterCategory !== '' || filterQualification !== '';
  const totalPages = Math.ceil(totalResults / resultsPerPage);

  const handleFilterChange = (setter: React.Dispatch<React.SetStateAction<string>>) => (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement> | string) => {
    const value = typeof e === 'string' ? e : e.target.value;
    setter(value);
    setResultsPage(1);
  };

  const handleSelectShooter = useCallback(async (result: any) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++reqSeqRef.current;

    lastSelectedRef.current = result;
    setExpandedResultKeys({});
    setShooterResultsError(null);
    setIsLoadingShooterResults(true);
    setLoadingShooterId(result.userId);
    setSelectedShooterResults({
      userId: result.userId,
      userName: result.userName,
      userSurname: result.userSurname,
      society: result.society,
      category: result.category,
      qualification: result.qualification,
      shooter_code: result.shooter_code,
      avatar: result.avatar,
      results: [],
      rte: result.rte,
      rteCount: result.rteCount
    });

    try {
      const queryParams = new URLSearchParams();
      if (filterShooter) queryParams.set('search', filterShooter);
      if (filterSociety) queryParams.set('society', filterSociety);
      if (filterDiscipline) queryParams.set('discipline', filterDiscipline);
      if (filterLocation) queryParams.set('location', filterLocation);
      if (filterYear) queryParams.set('year', filterYear);
      if (filterLevel) queryParams.set('level', filterLevel);

      const qs = queryParams.toString();
      const res = await fetch(`/api/admin/shooter-results/${result.userId}${qs ? `?${qs}` : ''}`, {
        headers: { 'Authorization': `Bearer ${token}` },
        signal: controller.signal
      });
      if (seq !== reqSeqRef.current) return;
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      if (seq !== reqSeqRef.current) return;

      const mappedResults = (Array.isArray(data) ? data : []).map((r: any) => ({
        ...r,
        totalScore: Number(r.totalScore ?? r.totalscore ?? 0),
        totalTargets: Number(r.totalTargets ?? r.totaltargets ?? 0),
        averagePerSeries: Number(r.averagePerSeries ?? r.averageperseries ?? 0),
        detailedScores: Array.isArray(r.detailedScores) ? r.detailedScores : (typeof r.detailedscores === 'string' ? safeParseArray(r.detailedscores) : undefined),
        seriesFields: Array.isArray(r.seriesFields) ? r.seriesFields : (typeof r.series_fields === 'string' ? safeParseArray(r.series_fields) : undefined),
        scores: Array.isArray(r.scores) ? r.scores : safeParseArray(r.scores),
        userId: r.userId ?? r.user_id,
        userName: r.userName ?? r.user_name,
        userSurname: r.userSurname ?? r.user_surname,
        eventId: r.eventId ?? r.event_id,
        shootOff: r.shootOff ?? r.shoot_off,
        endDate: r.endDate ?? r.enddate,
        avatar: result.avatar
      }));

      setSelectedShooterResults({
        userId: result.userId,
        userName: result.userName,
        userSurname: result.userSurname,
        society: result.society,
        category: result.category,
        qualification: result.qualification,
        shooter_code: result.shooter_code,
        avatar: result.avatar,
        results: mappedResults,
        rte: result.rte,
        rteCount: result.rteCount
      });
    } catch (err: any) {
      if (err?.name === 'AbortError' || seq !== reqSeqRef.current) return;
      console.error("Error fetching shooter results:", err);
      setShooterResultsError('Impossibile caricare i risultati del tiratore.');
    } finally {
      if (seq === reqSeqRef.current) {
        setIsLoadingShooterResults(false);
        setLoadingShooterId(null);
      }
    }
  }, [token, filterShooter, filterSociety, filterDiscipline, filterLocation, filterYear, filterLevel, setSelectedShooterResults]);

  const handleEditCompetitionClick = useCallback(async (comp: any) => {
    if (!onEditCompetition) return;
    if (comp?.seriesImages) {
      onEditCompetition(comp);
      return;
    }
    setEditingCompId(comp.id);
    try {
      const res = await fetch(`/api/competitions/${encodeURIComponent(String(comp.id))}/series-images`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        onEditCompetition({ ...comp, seriesImages: data?.seriesImages });
        return;
      }
    } catch (err) {
      console.warn('Unable to load series images before edit:', err);
    } finally {
      setEditingCompId(null);
    }
    onEditCompetition(comp);
  }, [onEditCompetition, token]);

  const modalData = React.useMemo(() => {
    if (!selectedShooterResults) return null;

    const validRaces = (selectedShooterResults.results || []).filter((r: any) => {
      if (String(r.level || '') === 'Allenamento / Pratica') return false;
      if (String(r.discipline || '') === 'Allenamento' || String(r.discipline || '') === 'Allenamento / Pratica') return false;
      if (r.name?.toLowerCase().includes('allenamento')) return false;
      return true;
    });

    const totalRaces = validRaces.length;
    const nonMbRaces = validRaces.filter((r: any) => !isMakeABreak(r.discipline));
    const aggScore = nonMbRaces.reduce((s: number, r: any) => s + Number(r.totalScore ?? r.totalscore ?? 0), 0);
    const aggTargets = nonMbRaces.reduce((s: number, r: any) => s + Number(r.totalTargets ?? r.totaltargets ?? 0), 0);
    const globalPct = aggTargets > 0 ? ((aggScore / aggTargets) * 100).toFixed(1) : null;
    const totalTargetsAll = validRaces.reduce((s: number, r: any) => s + Number(r.totalTargets ?? r.totaltargets ?? 0), 0);
    const totalScoreAll = validRaces.reduce((s: number, r: any) => s + Number(r.totalScore ?? r.totalscore ?? 0), 0);

    const shooterRatings = totalRaces > 0
      ? calculateRTE(
          validRaces.map((r: any) => ({
            ...r,
            totalScore: Number(r.totalScore ?? r.totalscore ?? 0),
            totalTargets: Number(r.totalTargets ?? r.totaltargets ?? 0),
            averagePerSeries: Number(r.averagePerSeries ?? r.averageperseries ?? 0),
            scores: Array.isArray(r.scores) ? r.scores : [],
          })),
          true
        )
      : [];
    const bestRating = shooterRatings[0] || null;

    const groupedByDiscipline = Object.entries(
      validRaces.reduce((acc: Record<string, any[]>, r: any) => {
        const disc = getDisciplineAcronym(r.discipline) || 'Altro';
        if (!acc[disc]) acc[disc] = [];
        acc[disc].push(r);
        return acc;
      }, {})
    );

    const socCode = societies.find((soc) => soc.name === selectedShooterResults.society)?.code;
    const catShort = selectedShooterResults.category ? shortenCategoryName(selectedShooterResults.category) : '';
    const qualShort = selectedShooterResults.qualification ? shortenCategoryName(selectedShooterResults.qualification) : '';

    return {
      totalRaces,
      aggScore,
      aggTargets,
      globalPct,
      totalTargetsAll,
      totalScoreAll,
      bestRating,
      groupedByDiscipline,
      socCode,
      catShort,
      qualShort
    };
  }, [selectedShooterResults, societies]);

  return (
    <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-3 sm:p-6 shadow-xl animate-in fade-in slide-in-from-bottom-4 duration-500 overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 gap-4">
        <h2 className="text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-2">
          <i className="fas fa-list-ol text-orange-600 dark:text-orange-500"></i> {t('all_results_title')}
        </h2>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 justify-start sm:justify-end overflow-x-auto pb-1 sm:pb-0 scrollbar-hide scroll-shadows">
          <button 
            onClick={() => setShowFilters(!showFilters)}
            className={`flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs font-black uppercase transition-all border relative ${showFilters || hasActiveFilters ? 'bg-orange-600/10 border-orange-500/50 text-orange-600 dark:text-orange-500' : 'bg-neutral-100 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:text-orange-600 dark:hover:text-orange-500'}`}
          >
            <i className={`fas fa-sliders-h ${showFilters ? 'rotate-180 text-orange-600 dark:text-orange-500' : ''} transition-transform`}></i> 
            <span>{t('filters_label')}</span>
            {hasActiveFilters && (
              <span className="w-2 h-2 rounded-full bg-orange-500"></span>
            )}
          </button>
        </div>
      </div>

      {showFilters && (
        <div className="mt-3 sm:mt-4 p-3 sm:p-5 bg-neutral-50 dark:bg-neutral-950/60 rounded-xl sm:rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-lg backdrop-blur-xl animate-in slide-in-from-top-4 duration-300 mb-5 sm:mb-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6">
            <div className="space-y-2">
              <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest flex items-center gap-2 ml-1">
                <i className="fas fa-user text-orange-600 dark:text-orange-500"></i>
                {t('shooter')}
              </label>
              <ShooterSearch 
                value={filterShooter}
                onChange={handleFilterChange(setFilterShooter)}
                shooters={shooters}
                placeholder={t('all')}
              />
            </div>
            {currentUser?.role === 'admin' && (
              <div className="space-y-2">
                <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest flex items-center gap-2 ml-1">
                  <i className="fas fa-building text-orange-600 dark:text-orange-500"></i>
                  {t('society_label')}
                </label>
                <SocietySearch 
                  value={filterSociety}
                  onChange={handleFilterChange(setFilterSociety)}
                  societies={societies}
                  placeholder={t('all')}
                />
              </div>
            )}
            <div className="space-y-2">
              <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest flex items-center gap-2 ml-1">
                <i className="fas fa-crosshairs text-orange-600 dark:text-orange-500"></i>
                {t('discipline')}
              </label>
              <div className="relative group">
                <select 
                  value={filterDiscipline} 
                  onChange={handleFilterChange(setFilterDiscipline)} 
                  className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] text-xs font-bold focus:border-orange-500 outline-none transition-all appearance-none cursor-pointer"
                >
                  <option value="">{t('all')}</option>
                  {Array.from(new Set(filterOptions.disciplines.map(d => getDisciplineAcronym(d)))).filter(d => d && d !== Discipline.TRAINING && d !== 'Allenamento / Pratica').sort().map(d => <option key={d} value={d}>{d}</option>)}
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-500">
                  <i className="fas fa-chevron-down text-[10px]"></i>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest flex items-center gap-2 ml-1">
                <i className="fas fa-map-marker-alt text-orange-600 dark:text-orange-500"></i>
                {t('field_label')}
              </label>
              <div className="relative group">
                <select 
                  value={filterLocation} 
                  onChange={handleFilterChange(setFilterLocation)} 
                  className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] text-xs font-bold focus:border-orange-500 outline-none transition-all appearance-none cursor-pointer"
                >
                  <option value="">{t('all')}</option>
                  {[...new Set(filterOptions.locations)].map(l => <option key={l} value={l}>{l}</option>)}
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-500">
                  <i className="fas fa-chevron-down text-[10px]"></i>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest flex items-center gap-2 ml-1">
                <i className="fas fa-calendar-alt text-orange-600 dark:text-orange-500"></i>
                {t('year_label')}
              </label>
              <div className="relative group">
                <select 
                  value={filterYear} 
                  onChange={handleFilterChange(setFilterYear)} 
                  className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] text-xs font-bold focus:border-orange-500 outline-none transition-all appearance-none cursor-pointer"
                >
                  <option value="">{t('all')}</option>
                  {[...new Set(filterOptions.years)].map(y => <option key={y} value={y}>{y}</option>)}
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-500">
                  <i className="fas fa-chevron-down text-[10px]"></i>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest flex items-center gap-2 ml-1">
                <i className="fas fa-calendar-day text-orange-600 dark:text-orange-500"></i>
                {t('month')}
              </label>
              <div className="relative group">
                <select 
                  value={filterMonth} 
                  onChange={handleFilterChange(setFilterMonth)} 
                  className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] text-xs font-bold focus:border-orange-500 outline-none transition-all appearance-none cursor-pointer"
                >
                  <option value="">{t('all')}</option>
                  <option value="01">{t('january')}</option>
                  <option value="02">{t('february')}</option>
                  <option value="03">{t('march')}</option>
                  <option value="04">{t('april')}</option>
                  <option value="05">{t('may')}</option>
                  <option value="06">{t('june')}</option>
                  <option value="07">{t('july')}</option>
                  <option value="08">{t('august')}</option>
                  <option value="09">{t('september')}</option>
                  <option value="10">{t('october')}</option>
                  <option value="11">{t('november')}</option>
                  <option value="12">{t('december')}</option>
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-500">
                  <i className="fas fa-chevron-down text-[10px]"></i>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest flex items-center gap-2 ml-1">
                <i className="fas fa-tag text-orange-600 dark:text-orange-500"></i>
                {t('category')}
              </label>
              <div className="relative group">
                <select 
                  value={filterCategory} 
                  onChange={handleFilterChange(setFilterCategory)} 
                  className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] text-xs font-bold focus:border-orange-500 outline-none transition-all appearance-none cursor-pointer"
                >
                  <option value="">{t('all')}</option>
                  <option value="E">{language === 'it' ? 'E (Eccellenza)' : 'E (Excellence)'}</option>
                  <option value="1*">{language === 'it' ? '1* (Prima)' : '1* (1st Class)'}</option>
                  <option value="2*">{language === 'it' ? '2* (Seconda)' : '2* (2nd Class)'}</option>
                  <option value="3*">{language === 'it' ? '3* (Terza)' : '3* (3rd Class)'}</option>
                  <option value="Cacciatore">{language === 'it' ? 'Cacciatore' : 'Hunter'}</option>
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-500">
                  <i className="fas fa-chevron-down text-[10px]"></i>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest flex items-center gap-2 ml-1">
                <i className="fas fa-graduation-cap text-orange-600 dark:text-orange-500"></i>
                {t('qualification')}
              </label>
              <div className="relative group">
                <select 
                  value={filterQualification} 
                  onChange={handleFilterChange(setFilterQualification)} 
                  className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] text-xs font-bold focus:border-orange-500 outline-none transition-all appearance-none cursor-pointer"
                >
                  <option value="">{t('all')}</option>
                  <option value="MAN">{language === 'it' ? 'MAN (Uomini)' : 'MAN (Man)'}</option>
                  <option value="LAD">{language === 'it' ? 'LAD (Lady)' : 'LAD (Lady)'}</option>
                  <option value="JUN">{language === 'it' ? 'JUN (Junior / Settore Giovanile)' : 'JUN (Junior)'}</option>
                  <option value="SEN">{language === 'it' ? 'SEN (Senior)' : 'SEN (Senior)'}</option>
                  <option value="VET">{language === 'it' ? 'VET (Veterani)' : 'VET (Veteran)'}</option>
                  <option value="MAS">{language === 'it' ? 'MAS (Master)' : 'MAS (Master)'}</option>
                  <option value="Cacciatori">{language === 'it' ? 'Cacciatori' : 'Hunters'}</option>
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-500">
                  <i className="fas fa-chevron-down text-[10px]"></i>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black text-neutral-500 uppercase tracking-widest flex items-center gap-2 ml-1">
                <i className="fas fa-trophy text-orange-600 dark:text-orange-500"></i>
                {t('type_label')}
              </label>
              <div className="relative group">
                <select 
                  value={filterLevel} 
                  onChange={handleFilterChange(setFilterLevel)} 
                  className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] text-xs font-bold focus:border-orange-500 outline-none transition-all appearance-none cursor-pointer"
                >
                  <option value="">{t('all')}</option>
                  <option value="Provinciale">{t('provincial')}</option>
                  <option value="Regionale">{t('regional')}</option>
                  <option value="Nazionale">{t('national')}</option>
                  <option value="Internazionale">{t('international')}</option>
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-500">
                  <i className="fas fa-chevron-down text-[10px]"></i>
                </div>
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-5 flex justify-end pt-2">
              <button 
                onClick={() => {
                  setFilterShooter(''); setFilterSociety(''); setFilterDiscipline(''); setFilterLocation(''); setFilterYear('');
                  setFilterLevel(''); setFilterDate(''); setFilterMonth(''); setFilterCategory(''); setFilterQualification('');
                  setResultsPage(1);
                }}
                className="text-[10px] font-black text-orange-600 dark:text-orange-500 uppercase tracking-widest hover:text-orange-500 dark:hover:text-orange-400 transition-colors flex items-center gap-2"
              >
                <i className="fas fa-undo-alt"></i>
                {t('reset_filters')}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="overflow-x-auto -mx-3 px-3 sm:-mx-6 sm:px-6 scroll-shadows">
        <table className="w-full border-separate border-spacing-y-2">
          <thead className="relative z-20">
            <tr className="text-[10px] font-black text-neutral-500 uppercase tracking-widest italic">
              <th className="px-4 py-2 text-left">{t('shooter')}</th>
              <th className="px-4 py-2 text-left">{t('cat_qual_short')}</th>
              <th className="px-4 py-2 text-center">{t('races_plural')}</th>
              <th className="px-4 py-2 text-center relative">
                <div className="flex items-center justify-center gap-1.5">
                  {t('rating_rte_short')}
                  <div className="group relative">
                    <i className="fas fa-info-circle text-xs text-neutral-400 dark:text-neutral-600 cursor-help hover:text-orange-500 transition-colors p-1"></i>
                    <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1 w-64 p-3 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-2xl hidden group-hover:block pointer-events-none z-[100] text-[10px] font-medium text-neutral-600 dark:text-neutral-400 normal-case tracking-normal leading-relaxed">
                      <p className="mb-1 text-neutral-900 dark:text-[#ffffff] font-bold">{t('technical_rating_excellence')}</p>
                      {t('ranking_rte_label')}
                    </div>
                  </div>
                </div>
              </th>
              <th className="px-4 py-2 text-right">{t('actions')}</th>
            </tr>
          </thead>
          <tbody>
            {allResults.map((result) => (
              <ResultRow 
                key={result.userId} 
                result={result} 
                onSelect={handleSelectShooter}
                isLoading={loadingShooterId === result.userId}
              />
            ))}
          </tbody>
        </table>
      </div>

      {allResults.length === 0 && (
        <div className="text-center py-20 bg-neutral-50 dark:bg-neutral-950/30 rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-800">
          <i className="fas fa-search text-4xl text-neutral-300 dark:text-neutral-800 mb-4"></i>
          <p className="text-neutral-500 font-bold">{t('no_results_found_filter')}</p>
        </div>
      )}

      {totalPages > 1 && (
        <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-4 bg-neutral-50 dark:bg-neutral-900/50 p-3 sm:p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800">
          <div className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">
            {t('page_indicator').replace('{{page}}', String(resultsPage)).replace('{{total}}', String(totalPages))}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 max-w-full">
            <button
              onClick={() => setResultsPage(prev => Math.max(1, prev - 1))}
              disabled={resultsPage === 1}
              className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 flex items-center justify-center hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-[#ffffff] transition-all disabled:opacity-30 disabled:cursor-not-allowed border border-neutral-200 dark:border-neutral-700"
            >
              <i className="fas fa-chevron-left text-xs sm:text-sm"></i>
            </button>
            
            <div className="flex flex-wrap items-center justify-center gap-1">
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                let pageNum;
                if (totalPages <= 5) {
                  pageNum = i + 1;
                } else if (resultsPage <= 3) {
                  pageNum = i + 1;
                } else if (resultsPage >= totalPages - 2) {
                  pageNum = totalPages - 4 + i;
                } else {
                  pageNum = resultsPage - 2 + i;
                }
                
                return (
                  <button
                    key={pageNum}
                    onClick={() => setResultsPage(pageNum)}
                    className={`w-8 h-8 sm:w-10 sm:h-10 rounded-xl text-xs font-black transition-all border ${
                      resultsPage === pageNum 
                        ? 'bg-orange-600 text-[#ffffff] border-orange-500 shadow-lg shadow-orange-600/20' 
                        : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              })}
            </div>

            <button
              onClick={() => setResultsPage(prev => Math.min(totalPages, prev + 1))}
              disabled={resultsPage === totalPages}
              className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 flex items-center justify-center hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-[#ffffff] transition-all disabled:opacity-30 disabled:cursor-not-allowed border border-neutral-200 dark:border-neutral-700"
            >
              <i className="fas fa-chevron-right text-xs sm:text-sm"></i>
            </button>
          </div>
        </div>
      )}

      {selectedShooterResults && modalData && createPortal(
        <div
          className="fixed inset-0 z-[1200] flex items-center justify-center sm:p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200"
          onMouseDown={handleBackdropMouseDown}
          onClick={(e) => handleBackdropClick(e, closeShooterModal)}
        >
          <div
            className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 w-full h-[100dvh] sm:h-[90vh] sm:max-w-5xl sm:rounded-2xl overflow-hidden flex flex-col shadow-2xl animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="shrink-0 px-4 sm:px-6 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-5 pb-4 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/60 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                {selectedShooterResults.avatar ? (
                  <img
                    src={selectedShooterResults.avatar}
                    alt={`${selectedShooterResults.userName} ${selectedShooterResults.userSurname}`}
                    className="w-11 h-11 sm:w-14 sm:h-14 rounded-2xl object-cover border border-neutral-300 dark:border-neutral-700 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-2xl bg-orange-600/15 border border-orange-500/30 flex items-center justify-center text-orange-600 dark:text-orange-500 text-base sm:text-xl font-black shrink-0">
                    {(selectedShooterResults.userName?.[0] || '')}{(selectedShooterResults.userSurname?.[0] || '')}
                  </div>
                )}
                <div className="min-w-0">
                  <h2 className="text-base sm:text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight truncate leading-tight">
                    {selectedShooterResults.userSurname || ''} {selectedShooterResults.userName || ''}
                  </h2>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 text-[11px]">
                    <span className="font-semibold text-neutral-500 dark:text-neutral-400 truncate">
                      {selectedShooterResults.society
                        ? `${selectedShooterResults.society}${modalData.socCode ? ` (${modalData.socCode})` : ''}`
                        : t('no_society')}
                    </span>
                    {(modalData.catShort || modalData.qualShort) && (
                      <span className="px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 text-[10px] font-bold uppercase tracking-wider">
                        {[modalData.catShort, modalData.qualShort].filter(Boolean).join(' · ')}
                      </span>
                    )}
                    {selectedShooterResults.shooter_code && (
                      <span className="text-[10px] font-bold text-orange-600 dark:text-orange-500 tabular-nums">
                        #{selectedShooterResults.shooter_code}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={closeShooterModal}
                className="w-10 h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 text-neutral-500 dark:text-neutral-400 hover:bg-red-600 hover:border-red-600 hover:text-[#ffffff] transition-all flex items-center justify-center shrink-0 cursor-pointer"
                aria-label="Chiudi"
              >
                <i className="fas fa-times text-sm"></i>
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-6 space-y-6 custom-scrollbar">
              {isLoadingShooterResults ? (
                <div className="space-y-6 animate-pulse">
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="rounded-2xl bg-neutral-100 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 p-4 space-y-2.5">
                        <div className="h-2.5 w-20 bg-neutral-200 dark:bg-neutral-800 rounded"></div>
                        <div className="h-7 w-16 bg-neutral-200 dark:bg-neutral-800 rounded"></div>
                        <div className="h-2.5 w-24 bg-neutral-200/70 dark:bg-neutral-800/70 rounded"></div>
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="rounded-2xl bg-neutral-100 dark:bg-neutral-950/70 border border-neutral-200 dark:border-neutral-800 p-4 space-y-3">
                        <div className="flex items-center gap-2">
                          <div className="h-4 w-20 bg-neutral-200 dark:bg-neutral-800 rounded"></div>
                          <div className="h-4 w-16 bg-neutral-200 dark:bg-neutral-800 rounded"></div>
                        </div>
                        <div className="h-4 w-3/4 bg-neutral-200 dark:bg-neutral-800 rounded"></div>
                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800/80">
                          <div className="h-12 bg-neutral-200 dark:bg-neutral-900 rounded-xl"></div>
                          <div className="h-12 bg-neutral-200 dark:bg-neutral-900 rounded-xl"></div>
                          <div className="h-12 bg-neutral-200 dark:bg-neutral-900 rounded-xl"></div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : shooterResultsError ? (
                <div className="text-center py-16 rounded-2xl border border-dashed border-red-500/30 bg-red-500/5 space-y-3">
                  <i className="fas fa-exclamation-triangle text-2xl text-red-500"></i>
                  <p className="text-neutral-700 dark:text-neutral-300 text-sm font-bold">{shooterResultsError}</p>
                  {lastSelectedRef.current && (
                    <button
                      type="button"
                      onClick={() => handleSelectShooter(lastSelectedRef.current)}
                      className="px-4 py-2 rounded-xl bg-orange-600 text-[#ffffff] text-xs font-black uppercase tracking-wider hover:bg-orange-500 transition-colors cursor-pointer"
                    >
                      Riprova
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Top KPI Summary Strip */}
                  {modalData.totalRaces > 0 && (
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                      <div className="rounded-2xl bg-neutral-50 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 p-3.5 sm:p-4">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Gare disputate</p>
                        <p className="text-2xl sm:text-3xl font-black text-neutral-900 dark:text-[#ffffff] tabular-nums mt-1">{modalData.totalRaces}</p>
                        <p className="text-[10px] text-neutral-500 mt-0.5">Esclusi allenamenti</p>
                      </div>
                      <div className="rounded-2xl bg-neutral-50 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 p-3.5 sm:p-4">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Media globale</p>
                        <p className="text-2xl sm:text-3xl font-black text-orange-600 dark:text-orange-500 tabular-nums mt-1">
                          {modalData.globalPct !== null ? `${modalData.globalPct}%` : '—'}
                        </p>
                        <p className="text-[10px] text-neutral-500 mt-0.5 tabular-nums">
                          {modalData.aggTargets > 0 ? `${modalData.aggScore} / ${modalData.aggTargets} piattelli` : 'Solo prove a punti'}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-neutral-50 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 p-3.5 sm:p-4">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">Totale punti / piattelli</p>
                        <p className="text-2xl sm:text-3xl font-black text-neutral-900 dark:text-[#ffffff] tabular-nums mt-1">{modalData.totalScoreAll}</p>
                        <p className="text-[10px] text-neutral-500 mt-0.5 tabular-nums">su {modalData.totalTargetsAll} lanciati</p>
                      </div>
                      <div className="rounded-2xl bg-neutral-50 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 p-3.5 sm:p-4">
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">{t('rating_rte_short')}</p>
                          {modalData.bestRating && (
                            <span
                              className={`text-[9px] font-black px-1.5 py-0.5 rounded uppercase border ${
                                modalData.bestRating.isProvvisorio
                                  ? 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 border-neutral-200 dark:border-neutral-700'
                                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-500 border-amber-500/25'
                              }`}
                            >
                              {modalData.bestRating.isProvvisorio ? t('provvisional') : t('qualified')}
                            </span>
                          )}
                        </div>
                        {modalData.bestRating ? (
                          <>
                            <p className="text-2xl sm:text-3xl font-black tabular-nums mt-1 text-neutral-900 dark:text-[#ffffff]">
                              <span className={modalData.bestRating.isProvvisorio ? 'text-neutral-500 dark:text-neutral-400' : 'text-amber-600 dark:text-amber-500'}>
                                {modalData.bestRating.rating.toFixed(2)}
                              </span>
                              <span className="text-xs font-bold text-neutral-500 ml-1">
                                /{normalizeDiscipline(modalData.bestRating.discipline) === Discipline.DCK ? '50' : '25'}
                              </span>
                            </p>
                            <p className="text-[10px] text-neutral-500 mt-0.5 uppercase font-bold">
                              {getDisciplineAcronym(modalData.bestRating.discipline)}
                            </p>
                          </>
                        ) : (
                          <p className="text-2xl font-black text-neutral-500 mt-1">—</p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Competitions grouped by discipline */}
                  {modalData.groupedByDiscipline.length === 0 ? (
                    <div className="text-center py-16 rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/30">
                      <i className="fas fa-trophy text-2xl text-neutral-400 dark:text-neutral-600 mb-3"></i>
                      <p className="text-neutral-500 dark:text-neutral-400 text-sm font-bold">{t('no_races_found_shooter')}</p>
                    </div>
                  ) : (
                    modalData.groupedByDiscipline.map(([discipline, results]: [string, any]) => (
                      <div key={discipline} className="space-y-3">
                        <div className="flex items-center gap-3">
                          <span className="px-2.5 py-1 rounded-lg bg-orange-600/15 border border-orange-500/25 text-orange-600 dark:text-orange-500 text-[11px] font-black uppercase tracking-wider">
                            {discipline}
                          </span>
                          <span className="text-[11px] font-semibold text-neutral-500 tabular-nums">
                            {results.length} {results.length === 1 ? 'gara' : 'gare'}
                          </span>
                          <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800"></div>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                          {results.map((r: any, idx: number) => {
                            const cardKey = `${discipline}-${r.id ?? idx}`;
                            const isExpanded = Boolean(expandedResultKeys[cardKey]);
                            const isMB = isMakeABreak(r.discipline);
                            const layoutObj = getSeriesLayout(r.discipline as Discipline);
                            const tps = isMB ? 60 : layoutObj.layout.reduce((a, b) => a + b, 0);
                            const parsedScores: number[] = Array.isArray(r.scores) ? r.scores : [];
                            const parsedDetailed: boolean[][] = Array.isArray(r.detailedScores) ? r.detailedScores : [];
                            const parsedFields: string[] = Array.isArray(r.seriesFields) ? r.seriesFields : [];

                            const scoreNum = Number(r.totalScore ?? r.totalscore ?? 0);
                            const targetsNum = Number(r.totalTargets ?? r.totaltargets ?? 0);
                            const numSeries = parsedScores.length > 0 ? parsedScores.length : Math.max(1, Math.ceil((targetsNum || 25) / 25));
                            const maxTargetsOrPoints = isMB ? numSeries * 60 : targetsNum;
                            const pct = maxTargetsOrPoints > 0 ? ((scoreNum / maxTargetsOrPoints) * 100).toFixed(1) : null;
                            const avg = Number(
                              r.averagePerSeries ??
                              r.averageperseries ??
                              (targetsNum > 0 ? scoreNum / (isMB ? numSeries : targetsNum / tps) : 0)
                            );
                            const hasDetails =
                              parsedDetailed.length > 0 ||
                              parsedScores.length > 0 ||
                              Boolean(r.notes);
                            const canEdit =
                              Boolean(onEditCompetition) &&
                              (currentUser?.role === 'admin' || (currentUser?.role === 'society' && r.location === currentUser?.society));
                            const isEditingThis = editingCompId === r.id;

                            return (
                              <div
                                key={cardKey}
                                className="rounded-2xl bg-[#ffffff] dark:bg-neutral-950/70 border border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 transition-colors overflow-hidden flex flex-col"
                              >
                                {/* KPI Summary Card Header (always visible) */}
                                <div className="p-4 space-y-3">
                                  <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                                        <span className="px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-[10px] font-bold text-neutral-600 dark:text-neutral-400 tabular-nums">
                                          {r.date}
                                        </span>
                                        {r.level && (
                                          <span className="px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-[10px] font-semibold text-neutral-600 dark:text-neutral-400 truncate max-w-[140px]">
                                            {r.level}
                                          </span>
                                        )}
                                        {r.position ? (
                                          <span className="px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/25 text-[10px] font-black text-amber-600 dark:text-amber-500 tabular-nums">
                                            #{r.position}°
                                          </span>
                                        ) : null}
                                      </div>
                                      <h4
                                        onClick={() => {
                                          if (canEdit) handleEditCompetitionClick(r);
                                        }}
                                        className={`text-sm font-black text-neutral-900 dark:text-[#ffffff] leading-snug line-clamp-2 ${canEdit ? 'hover:text-orange-600 dark:hover:text-orange-500 cursor-pointer transition-colors' : ''}`}
                                      >
                                        {r.name}
                                      </h4>
                                      <p className="text-[11px] text-neutral-500 mt-1 flex items-center gap-1.5 truncate">
                                        <i className="fas fa-map-marker-alt text-orange-600/70 dark:text-orange-500/70 text-[10px]"></i>
                                        <span className="truncate">{r.location || t('field_nd')}</span>
                                      </p>
                                    </div>
                                  </div>

                                  {/* Compact KPI Row */}
                                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800/80">
                                    <div className="rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-neutral-200 dark:border-neutral-800/80 px-2.5 py-2">
                                      <p className="text-[9px] font-bold uppercase tracking-wider text-neutral-500">{t('score_label')}</p>
                                      <p className="text-base sm:text-lg font-black text-neutral-900 dark:text-[#ffffff] tabular-nums leading-tight mt-0.5">
                                        {scoreNum}
                                        <span className="text-[10px] font-bold text-neutral-500">/{maxTargetsOrPoints}</span>
                                      </p>
                                    </div>
                                    <div className="rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-neutral-200 dark:border-neutral-800/80 px-2.5 py-2">
                                      <p className="text-[9px] font-bold uppercase tracking-wider text-neutral-500">Precisione</p>
                                      <p className="text-base sm:text-lg font-black text-orange-600 dark:text-orange-500 tabular-nums leading-tight mt-0.5">
                                        {pct !== null ? `${pct}%` : '—'}
                                      </p>
                                    </div>
                                    <div className="rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-neutral-200 dark:border-neutral-800/80 px-2.5 py-2">
                                      <p className="text-[9px] font-bold uppercase tracking-wider text-neutral-500">Media serie</p>
                                      <p className="text-base sm:text-lg font-black text-neutral-900 dark:text-[#ffffff] tabular-nums leading-tight mt-0.5">
                                        {avg.toFixed(1)}
                                        <span className="text-[10px] font-bold text-neutral-500">/{tps}</span>
                                      </p>
                                    </div>
                                  </div>
                                </div>

                                {/* Footer: expand toggle + actions */}
                                <div className="px-4 py-2.5 border-t border-neutral-200 dark:border-neutral-800/80 bg-neutral-50 dark:bg-neutral-900/40 flex items-center justify-between gap-2">
                                  {hasDetails ? (
                                    <button
                                      type="button"
                                      onClick={() => toggleResultDetails(cardKey)}
                                      className="inline-flex items-center gap-1.5 text-[11px] font-bold text-neutral-600 dark:text-neutral-400 hover:text-orange-600 dark:hover:text-orange-500 transition-colors cursor-pointer"
                                    >
                                      <i className={`fas ${isExpanded ? 'fa-chevron-up' : 'fa-chevron-down'} text-[10px]`}></i>
                                      <span>{isExpanded ? 'Nascondi dettagli' : 'Dettagli serie e piattelli'}</span>
                                    </button>
                                  ) : (
                                    <span className="text-[10px] font-medium text-neutral-500 dark:text-neutral-600">Nessun dettaglio serie</span>
                                  )}

                                  {currentUser?.role === 'admin' && (
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const userForShare: User = {
                                            id: selectedShooterResults.userId,
                                            name: selectedShooterResults.userName,
                                            surname: selectedShooterResults.userSurname,
                                            email: '',
                                            role: UserRole.SHOOTER,
                                            society: selectedShooterResults.society,
                                            category: selectedShooterResults.category,
                                            qualification: selectedShooterResults.qualification,
                                            avatar: selectedShooterResults.avatar
                                          };
                                          setShareData({ comp: r, user: userForShare });
                                        }}
                                        className="w-8 h-8 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-500 dark:text-neutral-400 hover:bg-blue-600 hover:border-blue-600 hover:text-[#ffffff] flex items-center justify-center transition-colors cursor-pointer"
                                        title={t('share')}
                                      >
                                        <i className="fas fa-share-alt text-[11px]"></i>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isEditingThis}
                                        onClick={() => {
                                          if (canEdit) handleEditCompetitionClick(r);
                                        }}
                                        className="w-8 h-8 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-500 dark:text-neutral-400 hover:bg-orange-600 hover:border-orange-600 hover:text-[#ffffff] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60"
                                        title={t('edit')}
                                      >
                                        <i className={`fas ${isEditingThis ? 'fa-spinner fa-spin' : 'fa-edit'} text-[11px]`}></i>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          triggerConfirm(
                                            t('delete_competition_title'),
                                            t('confirm_delete_competition'),
                                            async () => {
                                              if (onDeleteCompetition) {
                                                const success = await onDeleteCompetition(r.id);
                                                if (success !== false) {
                                                  setAllResults(prev => prev.filter(res => res.id !== r.id));
                                                  setSelectedShooterResults((prev: any) => prev ? ({
                                                    ...prev,
                                                    results: prev.results.filter((res: any) => res.id !== r.id)
                                                  }) : prev);
                                                }
                                              }
                                            },
                                            t('delete'),
                                            'danger'
                                          );
                                        }}
                                        className="w-8 h-8 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-500 dark:text-neutral-400 hover:bg-red-600 hover:border-red-600 hover:text-[#ffffff] flex items-center justify-center transition-colors cursor-pointer"
                                        title={t('delete')}
                                      >
                                        <i className="fas fa-trash-alt text-[11px]"></i>
                                      </button>
                                    </div>
                                  )}
                                </div>

                                {/* Collapsible Series & Target Details */}
                                {isExpanded && hasDetails && (
                                  <div className="px-4 pb-4 pt-3 border-t border-neutral-200 dark:border-neutral-800/80 bg-neutral-50 dark:bg-neutral-950 space-y-2.5 animate-in fade-in duration-150">
                                    {parsedScores.length > 0 && (
                                      <div className="space-y-2">
                                        {parsedScores.map((sScore: number, sIdx: number) => {
                                          const seriesDots = Array.isArray(parsedDetailed[sIdx]) ? parsedDetailed[sIdx] : [];
                                          const fieldLabel = parsedFields[sIdx] || '';
                                          return (
                                            <div
                                              key={sIdx}
                                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#ffffff] dark:bg-neutral-900/70 border border-neutral-200 dark:border-neutral-800 px-3 py-2"
                                            >
                                              <div className="flex items-center gap-2">
                                                <span className="text-[10px] font-black uppercase tracking-wider text-neutral-500">
                                                  Serie {sIdx + 1}
                                                </span>
                                                {fieldLabel && (
                                                  <span className="px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-[9px] font-bold text-neutral-600 dark:text-neutral-400">
                                                    Campo {fieldLabel}
                                                  </span>
                                                )}
                                              </div>
                                              <div className="flex items-center gap-2.5">
                                                {seriesDots.length > 0 && (
                                                  <div className="flex flex-wrap gap-0.5">
                                                    {seriesDots.map((isHit: boolean, tIdx: number) => (
                                                      <span
                                                        key={tIdx}
                                                        className={`w-2 h-2 rounded-full ${isHit ? 'bg-[#84cc16]' : 'bg-[#ef4444]'}`}
                                                        title={`Piattello ${tIdx + 1}: ${isHit ? 'Colpito' : 'Zero'}`}
                                                      />
                                                    ))}
                                                  </div>
                                                )}
                                                <span className="text-xs font-black text-neutral-900 dark:text-[#ffffff] tabular-nums min-w-[38px] text-right">
                                                  {sScore}/{tps}
                                                </span>
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}

                                    {parsedScores.length === 0 && parsedDetailed.length > 0 && (
                                      <div className="flex flex-wrap gap-2">
                                        {parsedDetailed.map((series: boolean[], sIdx: number) => (
                                          <div
                                            key={sIdx}
                                            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#ffffff] dark:bg-neutral-900/70 border border-neutral-200 dark:border-neutral-800"
                                          >
                                            <span className="text-[9px] font-bold text-neutral-500 uppercase">S{sIdx + 1}</span>
                                            <div className="flex gap-0.5">
                                              {series.map((isHit: boolean, tIdx: number) => (
                                                <span
                                                  key={tIdx}
                                                  className={`w-2 h-2 rounded-full ${isHit ? 'bg-[#84cc16]' : 'bg-[#ef4444]'}`}
                                                />
                                              ))}
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    )}

                                    {r.notes && (
                                      <p className="text-[11px] text-neutral-600 dark:text-neutral-400 italic bg-[#ffffff] dark:bg-neutral-900/40 rounded-lg px-3 py-2 border border-neutral-200 dark:border-neutral-800/70">
                                        {r.notes}
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default ResultsManagement;
