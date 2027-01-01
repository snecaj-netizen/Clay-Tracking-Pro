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

// Result Row Component
const ResultRow = React.memo(({ 
  result, 
  onSelect 
}: { 
  result: any, 
  onSelect: (result: any) => void 
}) => {
  const { t } = useLanguage();
  return (
    <tr 
      className="group bg-slate-950/40 hover:bg-slate-900/60 transition-all border border-slate-800/50"
    >
      <td className="px-4 py-4 rounded-l-2xl">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center text-orange-500 text-xs font-black">
            {result.avatar ? (
              <img src={result.avatar} alt="" className="w-full h-full object-cover rounded-lg" />
            ) : (
              `${result.userName?.[0] || ''}${result.userSurname?.[0] || ''}`
            )}
          </div>
          <div className="flex flex-col">
            <span className="text-xs font-black text-white uppercase tracking-tight group-hover:text-orange-500 transition-colors">
              {result.userSurname} {result.userName}
            </span>
            <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest">
              {result.society || '-'}
            </span>
          </div>
        </div>
      </td>
      <td className="px-4 py-4">
        <div className="text-[10px] font-bold text-slate-400 uppercase">
          {shortenCategoryName(result.category || '-')} / {shortenCategoryName(result.qualification || '-')}
        </div>
      </td>
      <td className="px-4 py-4 text-center">
        <div className="text-xs font-bold text-white">
          {result.totalCompetitions}
        </div>
      </td>
      <td className="px-4 py-4 text-center">
        <div className="flex flex-col items-center">
          <div className={`text-sm font-black ${result.rteCount < 3 ? 'text-slate-500' : 'text-amber-500'}`}>
            {result.rte > 0 ? result.rte.toFixed(2) : '-'}
          </div>
          {result.rte > 0 && (
            <span className={`text-[8px] font-black uppercase tracking-tighter ${result.rteCount < 3 ? 'text-slate-600' : 'text-amber-500/50'}`}>
              {result.rteCount < 3 ? t('provvisional') : t('qualified')}
            </span>
          )}
        </div>
      </td>
      <td className="px-4 py-4 text-right rounded-r-2xl">
        <button 
          onClick={() => onSelect(result)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600/20 text-orange-500 hover:bg-orange-600 hover:text-white border border-orange-600/40 hover:border-orange-500 transition-all ml-auto group-hover:scale-105 shadow-sm hover:shadow-orange-600/20"
          title={t('view_results')}
        >
          <i className="fas fa-eye text-sm"></i>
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
    filterDate, setFilterDate, filterMonth, setFilterMonth, filterCategory, setFilterCategory, filterQualification, setFilterQualification,
    filterOptions, allUsers: shooters, selectedShooterResults, setSelectedShooterResults, setShareData,
    showFilters, setShowFilters
  } = useAdmin();

  const hasActiveFilters = filterShooter !== '' || filterSociety !== '' || filterDiscipline !== '' || filterLocation !== '' || filterYear !== '' || filterDate !== '' || filterMonth !== '' || filterCategory !== '' || filterQualification !== '';
  const totalPages = Math.ceil(totalResults / resultsPerPage);

  const handleFilterChange = (setter: React.Dispatch<React.SetStateAction<string>>) => (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement> | string) => {
    const value = typeof e === 'string' ? e : e.target.value;
    setter(value);
    setResultsPage(1);
  };

  const handleSelectShooter = useCallback(async (result: any) => {
    try {
      const queryParams = new URLSearchParams({
        search: filterShooter,
        society: filterSociety,
        discipline: filterDiscipline,
        location: filterLocation,
        year: filterYear,
        date: filterDate,
        month: filterMonth,
        category: filterCategory,
        qualification: filterQualification
      });
      const res = await fetch(`/api/admin/shooter-results/${result.userId}?${queryParams.toString()}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        const mappedResults = (data || []).map((r: any) => ({
          ...r,
          totalScore: r.totalscore ?? r.totalScore,
          totalTargets: r.totaltargets ?? r.totalTargets,
          averagePerSeries: r.averageperseries ?? r.averagePerSeries,
          detailedScores: typeof r.detailedscores === 'string' ? JSON.parse(r.detailedscores) : (r.detailedscores ?? r.detailedScores),
          seriesImages: typeof r.seriesimages === 'string' ? JSON.parse(r.seriesimages) : (r.seriesimages ?? r.seriesImages),
          usedCartridges: typeof r.usedcartridges === 'string' ? JSON.parse(r.usedcartridges) : (r.usedcartridges ?? r.usedCartridges),
          scores: typeof r.scores === 'string' ? JSON.parse(r.scores) : (r.scores ?? r.scores),
          weather: typeof r.weather === 'string' ? JSON.parse(r.weather) : (r.weather ?? r.weather),
          chokes: typeof r.chokes === 'string' ? JSON.parse(r.chokes) : (r.chokes ?? r.chokes),
          userId: r.user_id ?? r.userId,
          userName: r.user_name ?? r.userName,
          userSurname: r.user_surname ?? r.userSurname,
          eventId: r.event_id ?? r.eventId,
          shootOff: r.shoot_off ?? r.shootOff,
          endDate: r.enddate ?? r.endDate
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
      }
    } catch (err) {
      console.error("Error fetching shooter results:", err);
    }
  }, [token, filterShooter, filterSociety, filterDiscipline, filterLocation, filterYear, filterDate, filterMonth, filterCategory, filterQualification, setSelectedShooterResults]);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl sm:rounded-3xl p-3 sm:p-6 shadow-xl animate-in fade-in slide-in-from-bottom-4 duration-500 overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 gap-4">
        <h2 className="text-xl font-black text-white uppercase tracking-tight flex items-center gap-2">
          <i className="fas fa-list-ol text-orange-500"></i> {t('all_results_title')}
        </h2>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 justify-start sm:justify-end overflow-x-auto pb-1 sm:pb-0 scrollbar-hide scroll-shadows">
          <button 
            onClick={() => setShowFilters(!showFilters)}
            className={`flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs font-black uppercase transition-all border relative ${showFilters || hasActiveFilters ? 'bg-orange-600/10 border-orange-500/50 text-orange-500' : 'bg-slate-900 border-slate-700 text-slate-500 hover:text-orange-500 hover:border-slate-700'}`}
          >
            <i className={`fas fa-sliders-h ${showFilters ? 'rotate-180 text-orange-500' : ''} transition-transform`}></i> 
            <span>{t('filters_label')}</span>
            {hasActiveFilters && (
              <span className="w-2 h-2 rounded-full bg-orange-500"></span>
            )}
          </button>
        </div>
      </div>

      {showFilters && (
        <div className="mt-3 sm:mt-4 p-3 sm:p-5 bg-slate-950/50 rounded-xl sm:rounded-2xl border border-slate-800/80 shadow-2xl backdrop-blur-xl animate-in slide-in-from-top-4 duration-300 mb-5 sm:mb-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6">
            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-2 ml-1">
                <i className="fas fa-user text-orange-500"></i>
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
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-2 ml-1">
                  <i className="fas fa-building text-orange-500"></i>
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
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-2 ml-1">
                <i className="fas fa-crosshairs text-orange-500"></i>
                {t('discipline')}
              </label>
              <div className="relative group">
                <select 
                  value={filterDiscipline} 
                  onChange={handleFilterChange(setFilterDiscipline)} 
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 text-white text-xs font-bold focus:border-orange-500 outline-none transition-all appearance-none cursor-pointer"
                >
                  <option value="">{t('all')}</option>
                  {Array.from(new Set(filterOptions.disciplines.map(d => getDisciplineAcronym(d)))).filter(d => d && d !== Discipline.TRAINING && d !== 'Allenamento / Pratica').sort().map(d => <option key={d} value={d}>{d}</option>)}
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-500">
                  <i className="fas fa-chevron-down text-[10px]"></i>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-2 ml-1">
                <i className="fas fa-map-marker-alt text-orange-500"></i>
                {t('field_label')}
              </label>
              <div className="relative group">
                <select 
                  value={filterLocation} 
                  onChange={handleFilterChange(setFilterLocation)} 
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 text-white text-xs font-bold focus:border-orange-500 outline-none transition-all appearance-none cursor-pointer"
                >
                  <option value="">{t('all')}</option>
                  {[...new Set(filterOptions.locations)].map(l => <option key={l} value={l}>{l}</option>)}
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-500">
                  <i className="fas fa-chevron-down text-[10px]"></i>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-2 ml-1">
                <i className="fas fa-calendar-alt text-orange-500"></i>
                {t('year_label')}
              </label>
              <div className="relative group">
                <select 
                  value={filterYear} 
                  onChange={handleFilterChange(setFilterYear)} 
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 text-white text-xs font-bold focus:border-orange-500 outline-none transition-all appearance-none cursor-pointer"
                >
                  <option value="">{t('all')}</option>
                  {[...new Set(filterOptions.years)].map(y => <option key={y} value={y}>{y}</option>)}
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-500">
                  <i className="fas fa-chevron-down text-[10px]"></i>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-2 ml-1">
                <i className="fas fa-calendar-day text-orange-500"></i>
                {t('month')}
              </label>
              <div className="relative group">
                <select 
                  value={filterMonth} 
                  onChange={handleFilterChange(setFilterMonth)} 
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 text-white text-xs font-bold focus:border-orange-500 outline-none transition-all appearance-none cursor-pointer"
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
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-500">
                  <i className="fas fa-chevron-down text-[10px]"></i>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-2 ml-1">
                <i className="fas fa-tag text-orange-500"></i>
                {t('category')}
              </label>
              <div className="relative group">
                <select 
                  value={filterCategory} 
                  onChange={handleFilterChange(setFilterCategory)} 
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 text-white text-xs font-bold focus:border-orange-500 outline-none transition-all appearance-none cursor-pointer"
                >
                  <option value="">{t('all')}</option>
                  <option value="E">{language === 'it' ? 'E (Eccellenza)' : 'E (Excellence)'}</option>
                  <option value="1*">{language === 'it' ? '1* (Prima)' : '1* (1st Class)'}</option>
                  <option value="2*">{language === 'it' ? '2* (Seconda)' : '2* (2nd Class)'}</option>
                  <option value="3*">{language === 'it' ? '3* (Terza)' : '3* (3rd Class)'}</option>
                  <option value="Cacciatore">{language === 'it' ? 'Cacciatore' : 'Hunter'}</option>
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-500">
                  <i className="fas fa-chevron-down text-[10px]"></i>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-2 ml-1">
                <i className="fas fa-graduation-cap text-orange-500"></i>
                {t('qualification')}
              </label>
              <div className="relative group">
                <select 
                  value={filterQualification} 
                  onChange={handleFilterChange(setFilterQualification)} 
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 text-white text-xs font-bold focus:border-orange-500 outline-none transition-all appearance-none cursor-pointer"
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
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-500">
                  <i className="fas fa-chevron-down text-[10px]"></i>
                </div>
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-5 flex justify-end pt-2">
              <button 
                onClick={() => {
                  setFilterShooter(''); setFilterSociety(''); setFilterDiscipline(''); setFilterLocation(''); setFilterYear('');
                  setFilterDate(''); setFilterMonth(''); setFilterCategory(''); setFilterQualification('');
                  setResultsPage(1);
                }}
                className="text-[10px] font-black text-orange-500 uppercase tracking-widest hover:text-orange-400 transition-colors flex items-center gap-2"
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
            <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest italic">
              <th className="px-4 py-2 text-left">{t('shooter')}</th>
              <th className="px-4 py-2 text-left">{t('cat_qual_short')}</th>
              <th className="px-4 py-2 text-center">{t('races_plural')}</th>
              <th className="px-4 py-2 text-center relative">
                <div className="flex items-center justify-center gap-1.5">
                  {t('rating_rte_short')}
                  <div className="group relative">
                    <i className="fas fa-info-circle text-xs text-slate-600 cursor-help hover:text-orange-500 transition-colors p-1"></i>
                    <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1 w-64 p-3 bg-slate-900 border border-slate-800 rounded-xl shadow-2xl hidden group-hover:block pointer-events-none z-[100] text-[10px] font-medium text-slate-400 normal-case tracking-normal leading-relaxed">
                      <p className="mb-1 text-white font-bold">{t('technical_rating_excellence')}</p>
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
              />
            ))}
          </tbody>
        </table>
      </div>

      {allResults.length === 0 && (
        <div className="text-center py-20 bg-slate-950/30 rounded-3xl border border-dashed border-slate-800">
          <i className="fas fa-search text-4xl text-slate-800 mb-4"></i>
          <p className="text-slate-500 font-bold">{t('no_results_found_filter')}</p>
        </div>
      )}

      {totalPages > 1 && (
        <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-900/50 p-3 sm:p-4 rounded-2xl border border-slate-800/50">
          <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
            {t('page_indicator').replace('{{page}}', String(resultsPage)).replace('{{total}}', String(totalPages))}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 max-w-full">
            <button
              onClick={() => setResultsPage(prev => Math.max(1, prev - 1))}
              disabled={resultsPage === 1}
              className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-slate-800 text-slate-400 flex items-center justify-center hover:bg-slate-700 hover:text-white transition-all disabled:opacity-30 disabled:cursor-not-allowed border border-slate-700"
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
                        ? 'bg-orange-600 text-white border-orange-500 shadow-lg shadow-orange-600/20' 
                        : 'bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-700 hover:text-white'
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
              className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-slate-800 text-slate-400 flex items-center justify-center hover:bg-slate-700 hover:text-white transition-all disabled:opacity-30 disabled:cursor-not-allowed border border-slate-700"
            >
              <i className="fas fa-chevron-right text-xs sm:text-sm"></i>
            </button>
          </div>
        </div>
      )}

      {selectedShooterResults && createPortal(
        <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/90 backdrop-blur-md animate-in fade-in duration-300" onMouseDown={handleBackdropMouseDown} onClick={(e) => handleBackdropClick(e, () => setSelectedShooterResults(null))}>
          <div className="bg-slate-900 w-full h-full overflow-hidden flex flex-col shadow-2xl animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
            <div className="p-4 sm:p-6 border-b border-slate-800 flex items-center justify-between bg-slate-900/50">
              <div className="flex items-center gap-4 sm:gap-5">
                <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl bg-orange-600 flex items-center justify-center text-white text-xl sm:text-2xl font-black shadow-lg shadow-orange-600/20">
                  {(selectedShooterResults.userName?.[0] || '')}{(selectedShooterResults.userSurname?.[0] || '')}
                </div>
                <div>
                  <h2 className="text-xl sm:text-2xl font-black text-white uppercase tracking-tight">
                    {selectedShooterResults.userSurname || ''} {selectedShooterResults.userName || ''}
                  </h2>
                  {selectedShooterResults.shooter_code && (
                    <p className="text-[10px] font-bold text-orange-500 uppercase tracking-[0.2em] mt-1">
                      {selectedShooterResults.shooter_code}
                    </p>
                  )}
                  <p className="text-xs font-black text-orange-500 uppercase tracking-[0.2em] mt-1">
                    {selectedShooterResults.society ? (
                      <>
                        {selectedShooterResults.society}
                        {societies.find(soc => soc.name === selectedShooterResults.society)?.code && (
                          <span className="ml-1">({societies.find(soc => soc.name === selectedShooterResults.society)?.code})</span>
                        )}
                      </>
                    ) : t('no_society')}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-6 mr-8">
                {(() => {
                  const shooterRatings = calculateRTE(
                    (selectedShooterResults.results || []).map((r: any) => ({
                      ...r,
                      totalScore: r.totalscore,
                      totalTargets: r.totaltargets,
                      averagePerSeries: r.averageperseries,
                      scores: typeof r.scores === 'string' ? JSON.parse(r.scores) : r.scores,
                    })),
                    true // exclude Make a Break from RTE calculation for "Risultati gare" in "La mia società"
                  );
                  const bestRating = shooterRatings[0];
                  if (!bestRating) return null;
                  return (
                    <div className="flex flex-col items-end">
                      <div className="flex items-center justify-end gap-1.5 mb-1">
                        <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{t('rating_rte_short')}</div>
                        <div className="group relative">
                          <i className="fas fa-info-circle text-[10px] text-slate-600 cursor-help hover:text-orange-500 transition-colors p-1"></i>
                          <div className="absolute top-full right-0 mt-1 w-64 p-3 bg-slate-900 border border-slate-800 rounded-xl shadow-2xl hidden group-hover:block pointer-events-none z-[100] text-[10px] font-medium text-slate-400 normal-case tracking-normal leading-relaxed text-left">
                            <p className="mb-1 text-white font-bold">{t('technical_rating_excellence')}</p>
                            {t('ranking_rte_label')}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-baseline gap-1.5">
                        <span className={`text-4xl font-black ${bestRating.isProvvisorio ? 'text-slate-500' : 'text-amber-500'}`}>
                          {bestRating.rating.toFixed(2)}
                        </span>
                        <span className="text-xs font-bold text-slate-500">
                          /{normalizeDiscipline(bestRating.discipline) === Discipline.DCK ? '50' : '25'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <span className={`text-[8px] font-black px-2 py-0.5 rounded-full uppercase tracking-tighter border ${bestRating.isProvvisorio ? 'bg-slate-800 text-slate-500 border-slate-700' : 'bg-amber-500/10 text-amber-500 border-amber-500/20'}`}>
                          {bestRating.isProvvisorio ? t('provvisional') : t('qualified')}
                        </span>
                        <span className="text-[8px] font-bold text-slate-600 uppercase">{getDisciplineAcronym(bestRating.discipline)}</span>
                      </div>
                    </div>
                  );
                })()}
                <div className="h-12 w-[1px] bg-slate-800"></div>
                <button 
                  onClick={() => setSelectedShooterResults(null)}
                  className="w-12 h-12 rounded-2xl bg-slate-800 text-slate-400 hover:bg-red-600 hover:text-white transition-all flex items-center justify-center shadow-lg"
                >
                  <i className="fas fa-times text-lg"></i>
                </button>
              </div>
            </div>
            
            <div className="flex-1 overflow-y-auto p-8 custom-scrollbar">
              {Object.entries(
                (selectedShooterResults.results || [])
                  .filter((r: any) => {
                    if (r.name?.toLowerCase().includes('allenamento')) return false;
                    return true;
                  })
                  .reduce((acc: any, r: any) => {
                    const disc = getDisciplineAcronym(r.discipline) || 'Altro';
                    if (!acc[disc]) acc[disc] = [];
                    acc[disc].push(r);
                    return acc;
                  }, {})
              ).length === 0 ? (
                <div className="text-center py-20">
                  <p className="text-slate-500 font-bold">{t('no_races_found_shooter')}</p>
                </div>
              ) : (
                Object.entries(
                  (selectedShooterResults.results || [])
                    .filter((r: any) => {
                      if (r.name?.toLowerCase().includes('allenamento')) return false;
                      return true;
                    })
                    .reduce((acc: any, r: any) => {
                      const disc = getDisciplineAcronym(r.discipline) || 'Altro';
                      if (!acc[disc]) acc[disc] = [];
                      acc[disc].push(r);
                      return acc;
                    }, {})
                ).map(([discipline, results]: [string, any]) => (
                  <div key={discipline} className="mb-12 last:mb-0">
                    <div className="flex items-center gap-4 mb-6">
                      <h3 className="text-sm font-black text-white uppercase tracking-[0.3em] whitespace-nowrap">
                        {discipline}
                      </h3>
                      <div className="h-[1px] flex-1 bg-gradient-to-r from-orange-500/50 to-transparent"></div>
                    </div>
                    
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {results.map((r: any, idx: number) => {
                        const isMB = isMakeABreak(r.discipline);
                        const layoutObj = getSeriesLayout(r.discipline as Discipline);
                        const tps = isMB ? 60 : layoutObj.layout.reduce((a, b) => a + b, 0);
                        const parsedScores = typeof r.scores === 'string' ? JSON.parse(r.scores) : (r.scores || []);
                        const numSeries = parsedScores.length > 0 ? parsedScores.length : Math.ceil((r.totalTargets || 25) / 25);
                        const maxTargetsOrPoints = isMB ? numSeries * 60 : r.totalTargets;
                        const avg = r.averageperseries ?? r.averagePerSeries ?? (r.totalTargets > 0 ? (r.totalScore / (isMB ? numSeries : (r.totalTargets / tps))) : 0);
                        
                        return (
                        <div key={idx} className="bg-slate-950 border border-slate-800 rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-6 hover:border-orange-500/30 transition-all group relative overflow-hidden">
                          <div className="absolute top-0 right-0 w-16 h-16 bg-orange-600/5 rounded-full -mr-8 -mt-8 blur-xl group-hover:bg-orange-600/10 transition-all"></div>
                          <div className="flex-1 relative z-10">
                            <div className="flex items-center gap-3 mb-2">
                              <span className="px-2 py-1 rounded-lg bg-slate-900 text-[9px] font-black text-slate-400 uppercase tracking-widest border border-slate-800">
                                {r.date}
                              </span>
                              <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest flex items-center gap-1 truncate max-w-[150px]">
                                <i className="fas fa-map-marker-alt text-orange-500/50"></i>
                                {r.location || 'Campo N.D.'}
                              </span>
                            </div>
                            <h4 
                              onClick={() => {
                                if (onEditCompetition && (currentUser?.role === 'admin' || (currentUser?.role === 'society' && r.location === currentUser?.society))) {
                                  onEditCompetition(r);
                                }
                              }}
                              className="text-sm font-black text-white group-hover:text-orange-500 transition-colors uppercase tracking-tight truncate cursor-pointer"
                            >
                              {r.name}
                            </h4>
                            {r.detailedScores && r.detailedScores.length > 0 && (
                              <div className="mt-3 flex flex-wrap gap-2">
                                {r.detailedScores.map((series: boolean[], sIdx: number) => (
                                  <div key={sIdx} className="flex gap-0.5 p-1.5 bg-slate-900/50 rounded-lg border border-slate-800/50">
                                    {series.map((isHit: boolean, tIdx: number) => (
                                      <div 
                                        key={tIdx} 
                                        className={`w-1.5 h-1.5 rounded-full ${isHit ? 'bg-[#a3e635]' : 'bg-[#ef4444]'}`}
                                      />
                                    ))}
                                  </div>
                                ))}
                              </div>
                            )}
                            <div className="flex items-center gap-1 mt-1">
                              <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest">{t('society_tav_label')}:</span>
                              <span className="text-[9px] font-bold text-orange-500/80 uppercase tracking-widest truncate">{r.location || t('field_nd')}</span>
                            </div>
                          </div>
                          
                          <div className="flex items-center justify-between sm:justify-end gap-6 relative z-10">
                            <div className="text-right">
                              <div className="flex items-center justify-end gap-1 mb-0.5">
                                <p className="text-[8px] font-black text-slate-500 uppercase tracking-widest">{t('rating_rte_short')}</p>
                                <div className="group relative">
                                  <i className="fas fa-info-circle text-[8px] text-slate-600 cursor-help hover:text-orange-500 transition-colors"></i>
                                  <div className="absolute top-full right-0 mt-1 w-48 p-2 bg-slate-900 border border-slate-800 rounded-lg shadow-2xl hidden group-hover:block pointer-events-none z-[100] text-[9px] font-medium text-slate-400 normal-case tracking-normal leading-relaxed text-left">
                                    {t('rating_single_desc')}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-baseline gap-1">
                                <span className="text-xl font-black text-orange-500">
                                  {avg.toFixed(2)}
                                </span>
                                <span className="text-slate-600 font-bold text-[10px]">/ {tps}</span>
                              </div>
                            </div>
                            <div className="text-right">
                              <p className="text-[8px] font-black text-slate-500 uppercase tracking-widest mb-0.5">{t('score_label')}</p>
                              <div className="flex items-baseline gap-1">
                                <span className="text-xl font-black text-white">{r.totalScore}</span>
                                <span className="text-slate-600 font-black text-xs">/ {maxTargetsOrPoints}</span>
                              </div>
                            </div>
                            
                            { currentUser?.role === 'admin' && (
                              <div className="flex gap-2">
                                <button 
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
                                  className="w-9 h-9 rounded-xl bg-blue-600/10 text-blue-500 flex items-center justify-center hover:bg-blue-600 hover:text-white transition-all shadow-lg shadow-blue-600/5"
                                  title={t('share')}
                                >
                                  <i className="fas fa-share-alt text-xs"></i>
                                </button>
                                
                                <button 
                                  onClick={() => {
                                    if (onEditCompetition && (currentUser?.role === 'admin' || (currentUser?.role === 'society' && r.location === currentUser?.society))) {
                                      onEditCompetition(r);
                                    }
                                  }}
                                  className="w-9 h-9 rounded-xl bg-orange-600 text-white flex items-center justify-center hover:bg-orange-500 transition-all shadow-lg shadow-orange-600/20"
                                  title={t('edit')}
                                >
                                  <i className="fas fa-edit text-xs"></i>
                                </button>

                                <button 
                                  onClick={() => {
                                    triggerConfirm(
                                      t('delete_competition_title'),
                                      t('confirm_delete_competition'),
                                      async () => {
                                        if (onDeleteCompetition) {
                                          const success = await onDeleteCompetition(r.id);
                                          if (success !== false) {
                                            setAllResults(prev => prev.filter(res => res.id !== r.id));
                                            setSelectedShooterResults((prev: any) => ({
                                              ...prev,
                                              results: prev.results.filter((res: any) => res.id !== r.id)
                                            }));
                                          }
                                        }
                                      },
                                      t('delete'),
                                      'danger'
                                    );
                                  }}
                                  className="w-9 h-9 rounded-xl bg-red-600 text-white flex items-center justify-center hover:bg-red-500 transition-all shadow-lg shadow-red-600/20"
                                  title={t('delete')}
                                >
                                  <i className="fas fa-trash-alt text-xs"></i>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  </div>
                )
              ))}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default ResultsManagement;
