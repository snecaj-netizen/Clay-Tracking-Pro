import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X, Users, RefreshCw, Save, Clock, Target, ArrowRight } from 'lucide-react';
import { SocietyEvent, EventSquad } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import { shortenCategoryName, INTERNATIONAL_CODES, formatQualificationDisplay } from '../ratingUtils';

interface EventSquadManagerProps {
  event: SocietyEvent;
  onClose: () => void;
}

export const EventSquadManager: React.FC<EventSquadManagerProps> = ({
  event,
  onClose
}) => {
  const { t } = useLanguage();
  const [squads, setSquads] = useState<EventSquad[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [fieldsCount, setFieldsCount] = useState(2);
  const [startTime, setStartTime] = useState('09:00');
  const [error, setError] = useState<string | null>(null);

  const normalizeDate = (d: any) => {
    if (!d || d === 'all') return 'all';
    const s = String(d);
    const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) return isoMatch[0];
    const itMatch = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (itMatch) return `${itMatch[3]}-${itMatch[2]}-${itMatch[1]}`;
    try {
      const date = new Date(s);
      if (!isNaN(date.getTime())) return date.toISOString().split('T')[0];
    } catch {}
    return s;
  };

  const squadNumberMap = useMemo(() => {
    const map = new Map<number | string, number>();
    const grouped: Record<string, EventSquad[]> = {};
    squads.forEach(s => {
      const day = normalizeDate(s.squad_day);
      const round = s.round_number || 1;
      const key = `${day}_${round}`;
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(s);
    });
    Object.values(grouped).forEach(group => {
      group.sort((a, b) => (a.start_time || '').localeCompare(b.start_time || ''));
      group.forEach((s, index) => {
        map.set(s.id, index + 1);
      });
    });
    return map;
  }, [squads]);

  const fetchSquads = async () => {
    setIsLoading(true);
    try {
      const response = await fetch(`/api/events/${event.id}/squads`);
      if (!response.ok) throw new Error(t('error_loading_squads'));
      const data = await response.json();
      setSquads(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchSquads();
  }, [event.id]);

  const handleGenerate = async () => {
    setIsGenerating(true);
    setError(null);
    try {
      const response = await fetch(`/api/events/${event.id}/squads/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ fieldsCount, startTime })
      });
      if (!response.ok) throw new Error(t('error_generating_squads'));
      await fetchSquads();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSave = async () => {
    setIsLoading(true);
    try {
      const response = await fetch(`/api/events/${event.id}/squads/update-members`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ squads })
      });
      if (!response.ok) throw new Error(t('error_saving_squads'));
      await fetchSquads();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const moveMember = (fromSquadIndex: number, fromMemberIndex: number, toSquadIndex: number) => {
    const newSquads = JSON.parse(JSON.stringify(squads));
    const [member] = newSquads[fromSquadIndex].members.splice(fromMemberIndex, 1);
    
    if (newSquads[toSquadIndex].members.length < 6 || fromSquadIndex === toSquadIndex) {
      newSquads[toSquadIndex].members.push(member);
      // Update positions
      newSquads[fromSquadIndex].members.forEach((m: any, idx: number) => m.position = idx + 1);
      newSquads[toSquadIndex].members.forEach((m: any, idx: number) => m.position = idx + 1);
      setSquads(newSquads);
    } else {
      alert(t('squad_full_error'));
    }
  };

  const shouldShowInternational = event.type === 'Internazionale';

  const formatDisplayValue = (val: string | null | undefined, mode: 'category' | 'qualification' = 'category', isQualReg = false) => {
    if (!val) return '';
    if (mode === 'qualification') {
      return formatQualificationDisplay(val, event.type, isQualReg);
    }
    const isIntCode = INTERNATIONAL_CODES.includes(val.toUpperCase());
    if (shouldShowInternational) {
      return isIntCode ? val : '';
    } else {
      return isIntCode ? '' : shortenCategoryName(val);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[1200] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-xl w-full max-w-6xl h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-300">
        <div className="p-6 sm:p-8 border-b border-neutral-200 dark:border-neutral-800 flex justify-between items-center bg-neutral-50 dark:bg-neutral-950/60 shrink-0">
          <div>
            <h2 className="text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
              <Users className="w-6 h-6 text-orange-500" />
              {t('squad_management_title')}
            </h2>
            <p className="text-[10px] text-orange-500 font-black uppercase tracking-widest mt-1">{event.name}</p>
          </div>
          <button onClick={onClose} className="w-10 h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 hover:bg-red-600 hover:text-[#ffffff] transition-all flex items-center justify-center shadow-sm border border-neutral-200 dark:border-neutral-700">
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="flex-1 overflow-hidden flex flex-col md:flex-row">
          {/* Controls Sidebar */}
          <div className="w-full md:w-80 p-6 sm:p-8 border-b md:border-b-0 md:border-r border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-950/30 space-y-6 overflow-y-auto custom-scrollbar">
            <div className="space-y-4">
              <h3 className="text-xs font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-widest flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-orange-500" />
                {t('auto_generation')}
              </h3>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('fields_count')}</label>
                <input
                  type="number"
                  min="1"
                  max="10"
                  placeholder="1"
                  value={fieldsCount === 0 ? '' : fieldsCount}
                  onChange={e => setFieldsCount(e.target.value === '' ? 0 : parseInt(e.target.value) || 0)}
                  className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none transition-all"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('start_time')}</label>
                <input
                  type="time"
                  value={startTime}
                  onChange={e => setStartTime(e.target.value)}
                  className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none transition-all"
                />
              </div>
              <button
                onClick={handleGenerate}
                disabled={isGenerating}
                className="w-full py-4 bg-orange-600 text-[#ffffff] font-black text-xs uppercase tracking-widest rounded-xl hover:bg-orange-500 transition-all flex items-center justify-center gap-2 shadow-lg shadow-orange-600/20 disabled:opacity-50"
              >
                {isGenerating ? <RefreshCw className="w-5 h-5 animate-spin" /> : t('generate_randomly')}
              </button>
            </div>

            <div className="pt-6 border-t border-neutral-200 dark:border-neutral-800">
              <button
                onClick={handleSave}
                disabled={isLoading}
                className="w-full py-4 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 font-black text-xs uppercase tracking-widest rounded-xl hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-all flex items-center justify-center gap-2 shadow-sm border border-neutral-200 dark:border-neutral-700"
              >
                <Save className="w-5 h-5" />
                {t('save_changes')}
              </button>
            </div>

            {error && (
              <div className="p-3 bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/30 rounded-xl text-xs font-bold">
                {error}
              </div>
            )}
          </div>

          {/* Squads Grid */}
          <div className="flex-1 p-6 sm:p-8 overflow-y-auto bg-neutral-50 dark:bg-neutral-950/50 custom-scrollbar">
            {isLoading && squads.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-neutral-500 dark:text-neutral-400">
                <RefreshCw className="w-12 h-12 animate-spin mb-4" />
                <p className="text-xs font-black uppercase tracking-widest">{t('loading_squads')}</p>
              </div>
            ) : squads.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-neutral-500 dark:text-neutral-400 text-center">
                <Users className="w-16 h-16 mb-4 opacity-20" />
                <p className="text-lg font-black uppercase tracking-tight text-neutral-900 dark:text-[#ffffff]">{t('no_squads_generated')}</p>
                <p className="text-xs uppercase tracking-widest mt-2">{t('use_controls_to_start')}</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
                {squads.map((squad, sIdx) => (
                  <div key={squad.id} className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-sm hover:border-orange-500/30 transition-all group/squad">
                    <div className="p-4 bg-neutral-50 dark:bg-neutral-950/50 border-b border-neutral-200 dark:border-neutral-800 flex justify-between items-center">
                      <div>
                        <h4 className="font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight text-sm">{t('squad_label')} {squadNumberMap.get(squad.id) || squad.squad_number}</h4>
                        <div className="flex items-center gap-3 mt-1 text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">
                          <span className="flex items-center gap-1">
                            <Target className="w-3 h-3 text-orange-500" /> {t('field_label_short')} {squad.field_number}
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3 text-orange-500" /> {squad.start_time}
                          </span>
                        </div>
                      </div>
                      <div className="text-[10px] font-black bg-orange-600 text-[#ffffff] px-2 py-1 rounded-lg shadow-lg shadow-orange-600/20">
                        {squad.members.length}/6
                      </div>
                    </div>
                    <div className="p-2 space-y-1 min-h-[240px]">
                      {squad.members.map((member, mIdx) => (
                        <div key={member.registration_id} className="flex items-center gap-3 p-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-sm group/member hover:border-neutral-300 dark:hover:border-neutral-700 transition-all">
                          <div className="w-6 h-6 flex items-center justify-center bg-[#ffffff] dark:bg-neutral-900 rounded-lg text-[10px] font-black text-neutral-500 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-800">
                            {member.position}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                placeholder="-"
                                value={member.bib_number ?? ''}
                                onChange={(e) => {
                                  const newVal = e.target.value === '' ? (undefined as any) : parseInt(e.target.value) || undefined;
                                  const newSquads = [...squads];
                                  newSquads[sIdx].members[mIdx].bib_number = newVal;
                                  setSquads(newSquads);
                                }}
                                className="w-10 h-6 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-800 rounded text-[10px] font-black text-orange-500 text-center focus:border-orange-600 outline-none"
                                title="Pettorale"
                              />
                              <p className="text-xs font-black text-neutral-900 dark:text-[#ffffff] truncate uppercase tracking-tight">
                                {member.first_name} {member.last_name}
                              </p>
                            </div>
                            <p className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 truncate uppercase tracking-widest">
                              {(() => {
                                const isQual = /qualif/i.test((member as any).registration_type || '');
                                const disp = isQual
                                  ? (formatDisplayValue(member.qualification, 'qualification', true) || 'N/D')
                                  : ([formatDisplayValue(member.category, 'category'), formatDisplayValue(member.qualification, 'qualification')].filter(Boolean).join(' - ') || formatDisplayValue(member.category, 'category'));
                                return `${disp}${disp && member.society ? ' • ' : ''}${member.society || ''}`;
                              })()}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 opacity-0 group-hover/member:opacity-100 transition-opacity">
                            {sIdx > 0 && (
                              <button
                                onClick={() => moveMember(sIdx, mIdx, sIdx - 1)}
                                className="w-7 h-7 flex items-center justify-center bg-[#ffffff] dark:bg-neutral-900 hover:bg-orange-600 text-orange-500 hover:text-[#ffffff] rounded-lg transition-all border border-neutral-200 dark:border-neutral-800"
                                title={t('prev_squad_title')}
                              >
                                <ArrowRight className="w-3 h-3 rotate-180" />
                              </button>
                            )}
                            {sIdx < squads.length - 1 && (
                              <button
                                onClick={() => moveMember(sIdx, mIdx, sIdx + 1)}
                                className="w-7 h-7 flex items-center justify-center bg-[#ffffff] dark:bg-neutral-900 hover:bg-orange-600 text-orange-500 hover:text-[#ffffff] rounded-lg transition-all border border-neutral-200 dark:border-neutral-800"
                                title={t('next_squad_title')}
                              >
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                      {squad.members.length === 0 && (
                        <div className="flex items-center justify-center h-full text-neutral-400 dark:text-neutral-500 text-[10px] font-black uppercase tracking-widest italic py-10">
                          {t('empty_squad')}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
