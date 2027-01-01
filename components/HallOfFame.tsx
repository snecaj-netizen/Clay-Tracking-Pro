import React, { useState, useEffect } from 'react';
import SocietySearch from './SocietySearch';
import { createPortal } from 'react-dom';
import ExpandingFAB from './ExpandingFAB';
import { Discipline, Challenge, ChallengeMode, ChallengeRankingEntry } from '../types';
import { useUI } from '../contexts/UIContext';
import { useLanguage } from '../contexts/LanguageContext';
import { handleBackdropMouseDown, handleBackdropClick } from '../lib/modalBackdrop';

interface HallOfFameProps {
  user: any;
  token: string;
}

const HallOfFame: React.FC<HallOfFameProps> = ({ user, token }) => {
  const { triggerConfirm } = useUI();
  const { t, language } = useLanguage();
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [societies, setSocieties] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingChallenge, setEditingChallenge] = useState<Challenge | null>(null);
  const [selectedChallenge, setSelectedChallenge] = useState<Challenge | null>(null);
  const [ranking, setRanking] = useState<ChallengeRankingEntry[]>([]);
  const [rankingLoading, setRankingLoading] = useState(false);
  const [rankingCategory, setRankingCategory] = useState<string>('all');
  const [rankingQualification, setRankingQualification] = useState<string>('all');

  // Form state
  const [name, setName] = useState('');
  const [societyId, setSocietyId] = useState<number | ''>('');
  const [discipline, setDiscipline] = useState<Discipline>(Discipline.FO);
  const [mode, setMode] = useState<ChallengeMode>(ChallengeMode.BEST_SCORE);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [prize, setPrize] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetchChallenges(controller.signal);
    fetchSocieties(controller.signal);
    return () => controller.abort();
  }, []);

  const fetchChallenges = async (signal?: AbortSignal) => {
    try {
      const res = await fetch('/api/challenges', {
        headers: { 'Authorization': `Bearer ${token}` },
        signal
      });
      const data = await res.json();
      setChallenges(data);
    } catch (err: any) {
      if (err.name === 'AbortError') return;
      console.error('Error fetching challenges:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchSocieties = async (signal?: AbortSignal) => {
    try {
      const res = await fetch('/api/societies', {
        headers: { 'Authorization': `Bearer ${token}` },
        signal
      });
      const data = await res.json();
      setSocieties(data);
    } catch (err: any) {
      if (err.name === 'AbortError') return;
      console.error('Error fetching societies:', err);
    }
  };

  const fetchRanking = async (challengeId: string) => {
    setRankingLoading(true);
    try {
      const res = await fetch(`/api/challenges/${challengeId}/ranking`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      setRanking(data);
    } catch (err) {
      console.error('Error fetching ranking:', err);
    } finally {
      setRankingLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!societyId || !name || !endDate || !prize) return;

    try {
      const endpoint = editingChallenge ? `/api/admin/challenges/${editingChallenge.id}` : '/api/admin/challenges';
      const method = editingChallenge ? 'PUT' : 'POST';

      const res = await fetch(endpoint, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          societyId,
          name,
          discipline,
          mode,
          startDate,
          endDate,
          prize
        })
      });

      if (res.ok) {
        setShowForm(false);
        setEditingChallenge(null);
        resetForm();
        fetchChallenges();
      }
    } catch (err) {
      console.error('Error saving challenge:', err);
    }
  };

  const handleEdit = (c: Challenge) => {
    setEditingChallenge(c);
    setName(c.name);
    setSocietyId(c.societyId);
    setDiscipline(c.discipline);
    setMode(c.mode);
    setStartDate(c.startDate);
    setEndDate(c.endDate);
    setPrize(c.prize);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = (id: string) => {
    triggerConfirm(
      t('delete_challenge'),
      t('confirm_delete_challenge'),
      async () => {
        try {
          const res = await fetch(`/api/admin/challenges/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (res.ok) fetchChallenges();
        } catch (err) {
          console.error('Error deleting challenge:', err);
        }
      },
      t('delete'),
      'danger'
    );
  };

  const resetForm = () => {
    setName('');
    setSocietyId('');
    setDiscipline(Discipline.FO);
    setMode(ChallengeMode.BEST_SCORE);
    setStartDate('');
    setEndDate('');
    setPrize('');
    setEditingChallenge(null);
  };

  const getModeDescription = (m: ChallengeMode) => {
    switch (m) {
      case ChallengeMode.BEST_SCORE: return t('best_score_desc');
      case ChallengeMode.AVERAGE: return t('average_desc');
      case ChallengeMode.TOP_THREE_AVG: return t('top_three_avg_desc');
      case ChallengeMode.TOTAL_HITS: return t('total_hits_desc');
      case ChallengeMode.ACCURACY: return t('accuracy_desc');
      case ChallengeMode.CONSISTENCY: return t('consistency_desc');
      case ChallengeMode.BEST_SERIES: return t('best_series_desc');
      case ChallengeMode.PARTICIPATION: return t('participation_desc');
      case ChallengeMode.TOP_FIVE_AVG: return t('top_five_avg_desc');
      case ChallengeMode.CLUTCH_PERFORMANCE: return t('clutch_performance_desc');
      case ChallengeMode.PERFECT_SERIES: return t('perfect_series_desc');
      case ChallengeMode.POINTS_RANKING: return t('points_ranking_desc');
      case ChallengeMode.HANDICAP: return t('handicap_desc');
      case ChallengeMode.SUM_BEST_THREE: return t('sum_best_three_desc');
      case ChallengeMode.SUM_BEST_FIVE: return t('sum_best_five_desc');
      default: return "";
    }
  };

  const categories = ['all', ...Array.from(new Set(ranking.map(r => r.category)))].filter(c => c !== 'N/D');
  const qualifications = ['all', ...Array.from(new Set(ranking.map(r => r.qualification)))].filter(q => q !== 'N/D');
  
  const filteredRanking = ranking.filter(r => {
    const matchCat = rankingCategory === 'all' || r.category === rankingCategory;
    const matchQual = rankingQualification === 'all' || r.qualification === rankingQualification;
    return matchCat && matchQual;
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-orange-500/10 text-orange-500 flex items-center justify-center text-lg shrink-0 border border-orange-500/20">
              <i className="fas fa-trophy"></i>
            </div>
            <span>{t('hall_of_fame')}</span>
          </h2>
          <p className="text-neutral-600 dark:text-neutral-400 text-sm font-medium mt-1">{t('hall_of_fame_desc')}</p>
        </div>
        {(user?.role === 'admin' || user?.role === 'society') && (
          <div className="hidden sm:block">
            {/* Placeholder to maintain layout if needed, or just remove the button */}
          </div>
        )}
      </div>

      {showForm && (
        <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 animate-in slide-in-from-top-4 duration-300">
          <h3 className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-widest mb-6 flex items-center gap-2">
            <i className="fas fa-edit text-orange-500"></i> {editingChallenge ? t('edit_challenge') : t('new_challenge_details')}
          </h3>
          <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('hosting_society')} *</label>
              <SocietySearch 
                value={societyId}
                onChange={(val) => setSocietyId(Number(val))}
                societies={societies.filter(s => user?.role === 'admin' || s.name === user.society)}
                placeholder={t('select_society')}
                useId={true}
                disabled={user?.role === 'society'}
                required
              />
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('challenge_name')} *</label>
              <input 
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Es: Trofeo d'Estate"
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all"
              />
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('discipline')} *</label>
              <select 
                required
                value={discipline}
                onChange={(e) => setDiscipline(e.target.value as Discipline)}
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all appearance-none"
              >
                {Object.values(Discipline).filter(d => d !== Discipline.TRAINING).map(d => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('challenge_mode')} *</label>
              <select 
                required
                value={mode}
                onChange={(e) => setMode(e.target.value as ChallengeMode)}
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all appearance-none"
              >
                {Object.values(ChallengeMode).map(m => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
              <p className="text-[10px] text-neutral-500 dark:text-neutral-400 italic ml-1 mt-1">
                {getModeDescription(mode)}
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('start_date')}</label>
              <input 
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all"
              />
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('end_date')} *</label>
              <input 
                required
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all"
              />
            </div>

            <div className="md:col-span-2 space-y-2">
              <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('prize_label')} *</label>
              <input 
                required
                type="text"
                value={prize}
                onChange={(e) => setPrize(e.target.value)}
                placeholder="Es: 500 Cartucce + Trofeo"
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all"
              />
            </div>

            <div className="md:col-span-2 flex justify-end gap-3 pt-4">
              {editingChallenge && (
                <button 
                  type="button"
                  onClick={resetForm}
                  className="bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 px-8 py-4 rounded-xl font-black uppercase tracking-widest text-sm hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-all"
                >
                  {t('cancel')}
                </button>
              )}
              <button 
                type="submit"
                className="bg-orange-600 text-[#ffffff] px-10 py-4 rounded-xl font-black uppercase tracking-widest text-sm hover:bg-orange-500 transition-all active:scale-95"
              >
                {editingChallenge ? t('save_changes') : t('publish_challenge')}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {challenges.length === 0 ? (
          <div className="col-span-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 border-dashed rounded-2xl p-20 text-center">
            <i className="fas fa-ghost text-neutral-400 dark:text-neutral-600 text-4xl mb-4"></i>
            <p className="text-sm font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">{t('no_challenges')}</p>
          </div>
        ) : (
          challenges.map(c => (
            <div 
              key={c.id}
              onClick={() => {
                setSelectedChallenge(c);
                fetchRanking(c.id);
              }}
              className="group relative bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 cursor-pointer transition-all hover:border-orange-500/50 active:scale-98"
            >
              <div className="flex justify-between items-start mb-4">
                <span className="text-[10px] font-black px-3 py-1 rounded-full bg-orange-500/10 text-[#c2410c] dark:text-[#fb923c] border border-orange-500/25 uppercase tracking-widest">
                  {c.discipline}
                </span>
                {(user?.role === 'admin' || (user?.role === 'society' && c.societyName === user.society)) && (
                  <div className="flex gap-2">
                    <button 
                      onClick={(e) => { e.stopPropagation(); handleEdit(c); }}
                      className="w-8 h-8 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-[#ffffff] transition-all flex items-center justify-center border border-neutral-200 dark:border-neutral-700"
                      title={t('update_profile')}
                    >
                      <i className="fas fa-edit text-xs"></i>
                    </button>
                    <button 
                      onClick={(e) => { e.stopPropagation(); handleDelete(c.id); }}
                      className="w-8 h-8 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-[#ffffff] transition-all flex items-center justify-center border border-red-500/25"
                      title={t('delete')}
                    >
                      <i className="fas fa-trash-alt text-xs"></i>
                    </button>
                  </div>
                )}
              </div>
              
              <h4 className="text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase italic leading-tight mb-2 group-hover:text-orange-500 transition-colors">{c.name}</h4>
              <p className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-widest mb-6">
                <i className="fas fa-map-marker-alt mr-1 text-orange-500"></i> 
                {c.societyName}
                {societies.find(s => s.name === c.societyName)?.code && (
                  <span className="text-[#c2410c] dark:text-[#fb923c] ml-1">({societies.find(s => s.name === c.societyName)?.code})</span>
                )}
              </p>
              
              <div className="grid grid-cols-2 gap-4 pt-4 border-t border-neutral-200 dark:border-neutral-800">
                <div className="flex flex-col">
                  <span className="text-[9px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">{t('prize_label')}</span>
                  <span className="text-sm font-black text-emerald-600 dark:text-emerald-400 uppercase truncate">{c.prize}</span>
                </div>
                <div className="text-right">
                  <span className="text-[9px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">{t('expiration')}</span>
                  <span className="text-sm font-black text-neutral-700 dark:text-neutral-300 uppercase">
                    {new Date(c.endDate).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-US', { day: '2-digit', month: 'short' })}
                  </span>
                </div>
              </div>

              <div className="mt-4 pt-4 flex items-center justify-between">
                <div className="flex flex-col">
                  <span className="text-[9px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">{t('challenge_mode')}</span>
                  <span className="text-[10px] font-bold text-neutral-600 dark:text-neutral-400 uppercase">{c.mode}</span>
                </div>
                <div className="w-8 h-8 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-neutral-500 dark:text-neutral-400 group-hover:bg-orange-600 group-hover:text-[#ffffff] transition-all">
                  <i className="fas fa-chevron-right text-xs"></i>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Challenge Details Modal */}
      {selectedChallenge && createPortal(
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[1200] flex items-center justify-center p-4" onMouseDown={handleBackdropMouseDown} onClick={(e) => handleBackdropClick(e, () => setSelectedChallenge(null))}>
          <div className="relative w-full max-w-4xl bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[90vh]" onClick={e => e.stopPropagation()}>
            {/* Modal Header */}
            <div className="bg-neutral-50 dark:bg-neutral-900 p-6 sm:p-8 border-b border-neutral-200 dark:border-neutral-800 relative">
              <button 
                onClick={() => setSelectedChallenge(null)}
                className="absolute top-3 right-3 sm:top-4 sm:right-4 w-10 h-10 rounded-xl bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-red-600 hover:text-[#ffffff] transition-all flex items-center justify-center z-20"
              >
                <i className="fas fa-times text-base"></i>
              </button>
              
              <div className="relative z-10 pr-12">
                <div className="flex flex-wrap items-center gap-2 mb-4">
                  <span className="text-[10px] font-black px-3 py-1 rounded-full bg-orange-600 text-[#ffffff] uppercase tracking-widest">
                    {selectedChallenge.mode}
                  </span>
                  <span className="text-[10px] font-black px-3 py-1 rounded-full bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-neutral-300 dark:border-neutral-700 uppercase tracking-widest">
                    {selectedChallenge.discipline}
                  </span>
                </div>
                <h2 className="text-2xl sm:text-4xl font-black text-neutral-900 dark:text-[#ffffff] uppercase italic tracking-tighter leading-none mb-2">{selectedChallenge.name}</h2>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-neutral-600 dark:text-neutral-400 text-[11px] font-bold uppercase tracking-widest">
                  <span>
                    <i className="fas fa-map-marker-alt text-orange-500 mr-2"></i> 
                    {selectedChallenge.societyName}
                    {societies.find(s => s.name === selectedChallenge.societyName)?.code && (
                      <span className="text-[#c2410c] dark:text-[#fb923c] ml-1">({societies.find(s => s.name === selectedChallenge.societyName)?.code})</span>
                    )}
                  </span>
                  <span><i className="fas fa-calendar-alt text-orange-500 mr-2"></i> {new Date(selectedChallenge.startDate).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-US')} - {new Date(selectedChallenge.endDate).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-US')}</span>
                  <span><i className="fas fa-trophy text-emerald-500 mr-2"></i> {selectedChallenge.prize}</span>
                </div>
                <div className="mt-4 p-3 bg-orange-500/10 border border-orange-500/20 rounded-xl">
                  <p className="text-[10px] font-bold text-[#c2410c] dark:text-[#fb923c] uppercase tracking-wider">
                    <i className="fas fa-info-circle mr-2"></i>
                    {t('how_to_rank')}: {getModeDescription(selectedChallenge.mode)}
                  </p>
                </div>
              </div>
            </div>

            {/* Modal Content - Ranking */}
            <div className="flex-1 overflow-y-auto p-6 sm:p-8 no-scrollbar">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-8 gap-4">
                <h3 className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-widest flex items-center gap-2">
                  <i className="fas fa-list-ol text-orange-500"></i> {t('realtime_ranking')}
                </h3>
                
                <div className="flex flex-col gap-4">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest mr-2">{t('category')}:</span>
                    <div className="flex bg-neutral-100 dark:bg-neutral-900 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-x-auto no-scrollbar scroll-shadows">
                      {categories.map(cat => (
                        <button 
                          key={cat}
                          onClick={() => setRankingCategory(cat)}
                          className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all whitespace-nowrap ${rankingCategory === cat ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
                        >
                          {cat === 'all' ? t('all') : cat}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest mr-2">{t('qualification')}:</span>
                    <div className="flex bg-neutral-100 dark:bg-neutral-900 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-x-auto no-scrollbar scroll-shadows">
                      {qualifications.map(qual => (
                        <button 
                          key={qual}
                          onClick={() => setRankingQualification(qual)}
                          className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all whitespace-nowrap ${rankingQualification === qual ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
                        >
                          {qual === 'all' ? t('all') : qual}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {rankingLoading ? (
                <div className="flex flex-col items-center justify-center py-20">
                  <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-orange-500 mb-4"></div>
                  <p className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">{t('calculating_results')}</p>
                </div>
              ) : filteredRanking.length === 0 ? (
                <div className="text-center py-20 bg-neutral-50 dark:bg-neutral-900/50 rounded-2xl border border-dashed border-neutral-200 dark:border-neutral-800">
                  <i className="fas fa-bullseye text-neutral-400 dark:text-neutral-600 text-4xl mb-4"></i>
                  <p className="text-sm font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">{t('no_results_for_challenge')}</p>
                  <p className="text-[10px] text-neutral-500 dark:text-neutral-400 mt-2 italic">
                    {t('challenge_note').replace('{society}', selectedChallenge.societyName)}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3">
                  {filteredRanking.map((entry, index) => (
                    <div 
                      key={entry.userId}
                      className={`flex items-center gap-4 p-4 rounded-2xl border transition-all ${index === 0 ? 'bg-orange-500/10 border-orange-500/30' : 'bg-neutral-50 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800/70'}`}
                    >
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black italic text-xl ${index === 0 ? 'bg-orange-600 text-[#ffffff]' : index === 1 ? 'bg-neutral-400 text-neutral-950' : index === 2 ? 'bg-amber-700 text-[#ffffff]' : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'}`}>
                        {index + 1}
                      </div>
                      
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5">
                          <h4 className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase italic truncate">{entry.userSurname} {entry.userName}</h4>
                          <span className="text-[8px] font-black px-1.5 py-0.5 rounded bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-neutral-300 dark:border-neutral-700 uppercase">
                            {entry.category}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">
                          <span><i className="fas fa-medal mr-1 text-neutral-400 dark:text-neutral-500"></i> {entry.qualification}</span>
                          <span><i className="fas fa-calendar-check mr-1 text-neutral-400 dark:text-neutral-500"></i> {entry.competitionCount} {t('competitions_label')}</span>
                        </div>
                      </div>

                      <div className="text-right">
                        <div className={`text-2xl font-black italic leading-none ${index === 0 ? 'text-[#c2410c] dark:text-[#fb923c]' : 'text-neutral-900 dark:text-[#ffffff]'}`}>
                          {entry.value}
                        </div>
                        <div className="text-[8px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest mt-1">
                          {selectedChallenge.mode === ChallengeMode.TOTAL_HITS ? t('hits_value') : 
                           selectedChallenge.mode === ChallengeMode.ACCURACY ? '%' : 
                           selectedChallenge.mode === ChallengeMode.PARTICIPATION ? t('competitions_label') :
                           selectedChallenge.mode === ChallengeMode.PERFECT_SERIES ? t('series_value') :
                           selectedChallenge.mode === ChallengeMode.CONSISTENCY ? t('deviation_value') :
                           selectedChallenge.mode === ChallengeMode.POINTS_RANKING ? t('f1_points_value') :
                           selectedChallenge.mode === ChallengeMode.HANDICAP ? t('bonus_points_value') :
                           selectedChallenge.mode.includes('Media') ? t('average_label') : t('points_value')}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
      {/* Floating Add Button for Challenges */}
      <ExpandingFAB 
        show={user?.role === 'admin' || user?.role === 'society'}
        label={showForm ? t('close_label') : t('new_challenge')}
        isClose={showForm}
        onClick={() => {
          if (showForm) {
            resetForm();
            setShowForm(false);
          } else {
            setShowForm(true);
            if (user?.role === 'society') {
              const mySoc = societies.find(s => s.name === user.society);
              if (mySoc) setSocietyId(mySoc.id);
            }
          }
        }}
      />
    </div>
  );
};

export default HallOfFame;
