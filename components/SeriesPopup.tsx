import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Competition, getSeriesLayout, Discipline } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import { isMakeABreak, getMakeABreakTargetInfo, getSeriesMaxScore, calculateSeriesScore } from '../lib/makeABreak';
import { handleBackdropMouseDown, handleBackdropClick } from '../lib/modalBackdrop';

interface SeriesPopupProps {
  competition: Competition;
  seriesIndex: number;
  onClose: () => void;
  onSave: (updatedComp: Competition) => void;
}

const SeriesPopup: React.FC<SeriesPopupProps> = ({ competition, seriesIndex, onClose, onSave }) => {
  const { t } = useLanguage();
  const seriesLayoutObj = getSeriesLayout(competition.discipline);
  const targetsPerSeries = seriesLayoutObj.layout.reduce((a, b) => a + b, 0);
  const isMB = isMakeABreak(competition.discipline);
  const maxSeriesScore = getSeriesMaxScore(competition.discipline, targetsPerSeries);

  const [score, setScore] = useState<number>(() => {
    if (competition.scores[seriesIndex] !== undefined && competition.scores[seriesIndex] > 0) {
      return competition.scores[seriesIndex];
    }
    // If detailed scores exist, calculate from them
    if (competition.detailedScores && competition.detailedScores[seriesIndex] && competition.detailedScores[seriesIndex].length === targetsPerSeries) {
      return calculateSeriesScore(competition.discipline, competition.detailedScores[seriesIndex]);
    }
    return isMB ? maxSeriesScore : targetsPerSeries;
  });
  const [detailedScore, setDetailedScore] = useState<boolean[]>(() => {
    if (competition.detailedScores && competition.detailedScores[seriesIndex] && competition.detailedScores[seriesIndex].length === targetsPerSeries) {
      return [...competition.detailedScores[seriesIndex]];
    } else {
      // Default to all hits (green) if no score is present
      const initialCount = (competition.scores[seriesIndex] !== undefined && competition.scores[seriesIndex] > 0) 
        ? competition.scores[seriesIndex] 
        : (isMB ? maxSeriesScore : targetsPerSeries);
      
      const initial = Array(targetsPerSeries).fill(false);
      let curr = 0;
      for (let i = 0; i < targetsPerSeries; i++) {
        const pts = isMB ? getMakeABreakTargetInfo(i).points : 1;
        if (curr + pts <= initialCount || initialCount >= maxSeriesScore) {
          initial[i] = true;
          curr += pts;
        }
      }
      return initial;
    }
  });
  const [isSaving, setIsSaving] = useState(false);
  const [field, setField] = useState<string>(() => {
    if (competition.seriesFields && competition.seriesFields[seriesIndex]) {
      return competition.seriesFields[seriesIndex];
    }
    return '';
  });

  const handleDetailedScoreChange = (targetIdx: number) => {
    const newDetailed = [...detailedScore];
    newDetailed[targetIdx] = !newDetailed[targetIdx];
    setDetailedScore(newDetailed);
    
    // Update total score for this series
    const newTotal = calculateSeriesScore(competition.discipline, newDetailed);
    setScore(newTotal);
  };

  const handleScoreChange = (val: string) => {
    const num = parseInt(val);
    if (!isNaN(num) && num >= 0 && num <= maxSeriesScore) {
      setScore(num);
      // Update detailed scores to match
      const newDetailed = Array(targetsPerSeries).fill(false);
      let curr = 0;
      for (let i = 0; i < targetsPerSeries; i++) {
        const pts = isMB ? getMakeABreakTargetInfo(i).points : 1;
        if (curr + pts <= num || num >= maxSeriesScore) {
          newDetailed[i] = true;
          curr += pts;
        }
      }
      setDetailedScore(newDetailed);
    } else if (val === '') {
      setScore(0);
      setDetailedScore(Array(targetsPerSeries).fill(false));
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const updatedScores = [...competition.scores];
      updatedScores[seriesIndex] = score;

      const updatedDetailedScores = competition.detailedScores ? [...competition.detailedScores] : Array(competition.scores.length).fill([]);
      updatedDetailedScores[seriesIndex] = detailedScore;

      const updatedSeriesFields = competition.seriesFields ? [...competition.seriesFields] : Array(competition.scores.length).fill('');
      while (updatedSeriesFields.length < competition.scores.length) {
        updatedSeriesFields.push('');
      }
      updatedSeriesFields[seriesIndex] = field;

      const totalScore = updatedScores.reduce((a, b) => a + b, 0);
      const completedSeriesCount = updatedScores.filter(s => s > 0).length || 1;
      const averagePerSeries = totalScore / completedSeriesCount;

      const updatedComp: Competition = {
        ...competition,
        scores: updatedScores,
        detailedScores: updatedDetailedScores,
        seriesFields: updatedSeriesFields,
        totalScore,
        averagePerSeries
      };

      await onSave(updatedComp);
      onClose();
    } catch (error) {
      console.error("Error saving series:", error);
    } finally {
      setIsSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[1200] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 dark:bg-black/80 backdrop-blur-sm animate-in fade-in duration-200" onMouseDown={handleBackdropMouseDown} onClick={(e) => handleBackdropClick(e, onClose)}>
      <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-t-3xl sm:rounded-2xl p-5 sm:p-7 w-full max-w-md sm:max-w-lg md:max-w-xl shadow-2xl animate-in slide-in-from-bottom-6 sm:zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto custom-scrollbar" onClick={e => e.stopPropagation()}>
        <div className="sm:hidden flex justify-center pb-3">
          <div className="w-10 h-1 rounded-full bg-neutral-300 dark:bg-neutral-700" />
        </div>

        <div className="flex items-center justify-between mb-5">
          <div className="min-w-0 pr-3">
            <h3 className="text-xl sm:text-lg font-black text-neutral-900 dark:text-white uppercase tracking-tight">{t('series_label')} {seriesIndex + 1}</h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 font-semibold truncate">{competition.name}</p>
          </div>
          <button onClick={onClose} aria-label="Chiudi" className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200 dark:hover:bg-neutral-700 flex items-center justify-center transition-colors shrink-0">
            <i className="fas fa-times sm:text-sm"></i>
          </button>
        </div>

        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <div className="flex items-center justify-between bg-neutral-50 dark:bg-neutral-950 p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800">
              <span className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">{t('series_total_label')}</span>
              <input 
                type="number" 
                min="0" 
                max={maxSeriesScore} 
                placeholder="0"
                value={score === 0 ? '' : score} 
                onChange={(e) => handleScoreChange(e.target.value)} 
                className="w-16 sm:w-14 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl sm:rounded-lg px-2 py-2 sm:py-1.5 text-center text-2xl sm:text-xl font-black text-neutral-900 dark:text-white tabular-nums focus:border-orange-500 outline-none transition-colors" 
              />
            </div>
            <div className="flex items-center justify-between bg-neutral-50 dark:bg-neutral-950 p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800">
              <span className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">{t('field_number')}</span>
              <input 
                type="text" 
                maxLength={10}
                placeholder="Es: 1, A..."
                value={field} 
                onChange={(e) => setField(e.target.value)} 
                className="w-20 sm:w-16 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl sm:rounded-lg px-2 py-2 sm:py-1.5 text-center text-base sm:text-sm font-bold text-neutral-800 dark:text-neutral-200 placeholder:text-neutral-400 dark:placeholder:text-neutral-600 focus:text-neutral-900 dark:focus:text-white focus:border-orange-500 outline-none transition-colors" 
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <label className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-0.5">{t('targets_detail_label')}</label>
              <div className="h-[1px] flex-1 bg-neutral-200 dark:bg-neutral-800"></div>
            </div>
            
            <div className={`grid grid-cols-1 ${seriesLayoutObj.label === 'Piazzola' ? '' : 'sm:grid-cols-2'} gap-3 sm:gap-4`}>
              {seriesLayoutObj.layout.map((targetCount, pedanaIdx) => {
                const startIndex = seriesLayoutObj.layout.slice(0, pedanaIdx).reduce((a, b) => a + b, 0);
                const isDCK = competition.discipline === Discipline.DCK;
                return (
                  <div key={pedanaIdx} className="flex items-center gap-3 sm:gap-2 bg-neutral-50 dark:bg-neutral-950/60 sm:bg-transparent p-2.5 sm:p-0 rounded-xl sm:rounded-none border border-neutral-200 dark:border-neutral-800 sm:border-none">
                    <span className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 w-14 sm:w-12 uppercase tracking-wider shrink-0">{seriesLayoutObj.label} {pedanaIdx + 1}</span>
                    <div className={`flex flex-nowrap overflow-x-auto custom-scrollbar pb-1 pt-1 ${isDCK ? 'gap-1' : 'gap-2 sm:gap-1.5'} w-full`}>
                      {Array.from({ length: targetCount }).map((_, targetOffset) => {
                        const targetIdx = startIndex + targetOffset;
                        const isHit = detailedScore[targetIdx];
                        const mbInfo = isMB ? getMakeABreakTargetInfo(targetIdx) : null;
                        return (
                          <div key={targetIdx} className={`flex flex-col items-center ${isDCK ? 'gap-[1px]' : 'gap-1'} shrink-0`}>
                            <span className="text-[8px] text-neutral-500 dark:text-neutral-400 font-bold tabular-nums">
                              {mbInfo ? `M${mbInfo.machine}` : targetIdx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDetailedScoreChange(targetIdx)}
                              className={`${isDCK ? 'w-6 h-6 sm:w-5 sm:h-5 text-[8px]' : 'w-8 h-8 sm:w-7 sm:h-7 text-[10px]'} rounded-full border-2 transition-all active:scale-90 flex items-center justify-center font-black tabular-nums ${isHit ? 'bg-[#a3e635] border-[#65a30d] text-green-950' : 'bg-[#ef4444] border-[#b91c1c] text-white'}`}
                              title={mbInfo ? `${mbInfo.fullLabel}: ${isHit ? t('hit_label') : t('missed_label')}` : `${t('target_with_index').replace('{{index}}', (targetIdx + 1).toString())}: ${isHit ? t('hit_label') : t('missed_label')}`}
                            >
                              {mbInfo ? `${mbInfo.points}p` : ''}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 flex gap-3 sm:gap-2">
            <button 
              onClick={onClose}
              className="flex-1 min-h-[44px] bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-800 dark:text-white font-bold py-2.5 rounded-xl transition-colors text-xs uppercase tracking-wider"
            >
              {t('cancel_label')}
            </button>
            <button 
              onClick={handleSave}
              disabled={isSaving}
              className="flex-[2] min-h-[44px] bg-orange-600 hover:bg-orange-500 text-white font-black py-2.5 rounded-xl shadow-md shadow-orange-600/20 transition-all active:scale-95 text-xs uppercase tracking-wider disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isSaving ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-save"></i>}
              {t('save_series_label')}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default SeriesPopup;
