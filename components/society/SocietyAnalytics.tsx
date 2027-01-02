import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import { getDisciplineAcronym } from '../../types';
import ProBadge from '../ProBadge';

interface SocietyAnalyticsProps {
  token: string;
  currentUser: any;
  societyOverride?: string;
}

interface AnalyticsEventRow {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  discipline: string;
  targets: number;
  status: string;
  is_public: boolean;
  participantsWithResults: number;
  registrationsCount: number;
  hasResults: boolean;
}

interface SocietyAnalyticsData {
  meta: {
    societyName: string;
    societyCode?: string | null;
    societyPlan?: string;
    selectedYear: string;
    availableYears: string[];
    selectedDiscipline?: string;
    availableDisciplines?: string[];
    rteWindow?: 'LAST_12_MONTHS' | 'SEASON_YEAR';
    generatedAt: string;
  };
  summary: {
    totalShooters: number;
    activeShooters: number;
    participationRate: number;
    totalCompetitions: number;
    totalHits: number;
    totalTargets: number;
    avgPercentage: number;
    prevYearAvgPercentage: number | null;
    podiums: number;
    wins: number;
    totalTeams: number;
    hostedEventsTotal: number;
    hostedEventsWithResults: number;
    hostedEventsWithoutResults: number;
    totalEventRegistrations: number;
  };
  monthlyTrend: Array<{ label: string; avgPct: number | null; competitions: number }>;
  byDiscipline: Array<{ discipline: string; count: number; hits: number; targets: number; avgPct: number; isPointBased?: boolean }>;
  byCategory: Array<{ category: string; count: number }>;
  topShooters: Array<{
    name: string;
    competitions: number;
    avgPct: number;
    bestPct: number;
    podiums: number;
    wins: number;
    rte: number | null;
    rteCount: number;
    rteDiscipline: string | null;
    rteQualified: boolean;
  }>;
  records: {
    bestScore: {
      score: number;
      targets: number;
      pct: number;
      shooterName: string;
      competitionName: string;
      date: string;
      discipline: string;
    } | null;
    topScores?: Array<{
      score: number;
      targets: number;
      pct: number;
      shooterName: string;
      competitionName: string;
      date: string;
      discipline: string;
    }>;
  };
  eventAttendance: AnalyticsEventRow[];
}

const CHART_COLORS = ['#f59e0b', '#ea580c', '#0284c7', '#10b981', '#6366f1', '#ec4899', '#14b8a6', '#84cc16'];

const formatDateIt = (raw?: string | null) => {
  if (!raw) return 'Data n/d';
  const clean = String(raw).split('T')[0];
  const d = new Date(`${clean}T00:00:00`);
  if (Number.isNaN(d.getTime())) return clean;
  return d.toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' });
};

const shortEventLabel = (name: string, maxLen = 22) => {
  const trimmed = String(name || '').trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen - 1)}…`;
};

const DISCIPLINE_LABELS: Record<string, string> = {
  CK: 'CK · Compak Sporting',
  DCK: 'DCK · Doppietto Compak',
  SP: 'SP · Sporting',
  ES: 'ES · English Sporting',
  PC: 'PC · Percorso / Club Cup',
  SK: 'SK · Skeet',
  'SK ISSF': 'SK ISSF · Skeet ISSF',
  FO: 'FO · Fossa Olimpica',
  FU: 'FU · Fossa Universale',
  TR1: 'TR1 · Trap 1',
  DT: 'DT · Double Trap',
  TC: 'TC · Tiro Combinato',
  EL: 'EL · Elica',
  MB: 'MB · Make a Break',
  Allenamento: 'Allenamento',
};

interface FilterDropdownOption {
  value: string;
  label: string;
}

const FilterDropdown: React.FC<{
  value: string;
  options: FilterDropdownOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
}> = ({ value, options, onChange, ariaLabel }) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && e.target instanceof Node && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const currentLabel = options.find((o) => o.value === value)?.label || options[0]?.label || '';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`flex items-center justify-between gap-2.5 min-w-[168px] bg-[#ffffff] dark:bg-neutral-900 border rounded-xl px-3.5 py-2 text-xs font-bold text-neutral-900 dark:text-[#ffffff] transition-colors outline-none ${
          open
            ? 'border-amber-500 ring-2 ring-amber-500/20'
            : 'border-neutral-300 dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-700'
        }`}
      >
        <span className="truncate">{currentLabel}</span>
        <i
          className={`fas fa-chevron-down text-[10px] text-neutral-500 dark:text-neutral-400 transition-transform duration-150 ${
            open ? 'rotate-180 text-amber-500' : ''
          }`}
        ></i>
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 min-w-full w-max max-w-[260px] max-h-[300px] overflow-y-auto custom-scrollbar z-50 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-900 p-1.5 shadow-[0_18px_45px_-12px_rgba(15,23,42,0.28)] dark:shadow-[0_20px_50px_-12px_rgba(0,0,0,0.75)]"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-3 transition-colors ${
                  isSelected
                    ? 'bg-orange-50 dark:bg-orange-600/20 text-[#c2410c] dark:text-orange-400'
                    : 'text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && (
                  <i className="fas fa-check text-[10px] shrink-0 text-[#c2410c] dark:text-orange-400"></i>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

const SocietyAnalytics: React.FC<SocietyAnalyticsProps> = ({
  token,
  currentUser,
  societyOverride,
}) => {
  const [selectedYear, setSelectedYear] = useState<string>('ALL');
  const [selectedDiscipline, setSelectedDiscipline] = useState<string>('ALL');
  const [data, setData] = useState<SocietyAnalyticsData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const prevSocietyRef = useRef<string | undefined>(societyOverride);

  const effectiveSociety = (societyOverride ?? '').trim() || (
    currentUser?.role === 'admin' ? String(currentUser?.society || '').trim() : ''
  );

  useEffect(() => {
    if (prevSocietyRef.current !== societyOverride) {
      prevSocietyRef.current = societyOverride;
      setSelectedYear('ALL');
      setSelectedDiscipline('ALL');
    }
  }, [societyOverride]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (societyOverride !== undefined && !effectiveSociety) {
        setData(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams();
        if (selectedYear !== 'ALL') params.set('year', selectedYear);
        if (selectedDiscipline !== 'ALL') params.set('discipline', selectedDiscipline);
        if (currentUser?.role === 'admin' && effectiveSociety) {
          params.set('society', effectiveSociety);
        }
        const qs = params.toString();
        const res = await fetch(`/api/society/analytics${qs ? `?${qs}` : ''}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json.error || 'Errore nel caricamento dei KPI società.');
        }
        if (!cancelled) setData(json);
      } catch (err: any) {
        if (!cancelled) setError(err.message || 'Errore nel caricamento dei KPI società.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [token, selectedYear, selectedDiscipline, currentUser?.role, effectiveSociety, societyOverride]);

  const eventsWithResults = useMemo(() => {
    if (!data?.eventAttendance) return [];
    return data.eventAttendance
      .filter((ev) => ev.hasResults)
      .slice(0, 12)
      .map((ev) => ({
        ...ev,
        shortName: shortEventLabel(ev.name, 20),
        discAcronym: getDisciplineAcronym(ev.discipline),
      }));
  }, [data?.eventAttendance]);

  const eventsWithoutResults = useMemo(() => {
    if (!data?.eventAttendance) return [];
    return data.eventAttendance.filter((ev) => !ev.hasResults);
  }, [data?.eventAttendance]);

  const avgDelta = useMemo(() => {
    if (!data || data.summary.prevYearAvgPercentage === null) return null;
    return Number((data.summary.avgPercentage - data.summary.prevYearAvgPercentage).toFixed(1));
  }, [data]);

  const disciplineChartData = useMemo(() => {
    if (!data?.byDiscipline) return [];
    return data.byDiscipline.map((d) => ({
      ...d,
      label: getDisciplineAcronym(d.discipline),
    }));
  }, [data?.byDiscipline]);

  if (loading && !data) {
    return (
      <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-12 flex flex-col items-center justify-center gap-3 text-neutral-500 dark:text-neutral-400">
        <i className="fas fa-circle-notch fa-spin text-2xl text-amber-500"></i>
        <span className="text-xs font-bold uppercase tracking-wider">Elaborazione KPI &amp; Analytics società...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/60 rounded-2xl p-6 text-sm text-red-700 dark:text-red-300 flex items-center gap-3">
        <i className="fas fa-exclamation-triangle"></i>
        <span>{error}</span>
      </div>
    );
  }

  if (!data) return null;

  const { summary, records } = data;

  return (
    <div className="space-y-6">
      {/* Header + Year Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            {(!data.meta.societyPlan || data.meta.societyPlan === 'pro') ? (
              <ProBadge size="xs" variant="official" />
            ) : (
              <span className="px-2 py-0.5 rounded-md bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-[9px] font-black uppercase tracking-wider">
                Piano Base
              </span>
            )}
            <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Dati Reali Esclusivi del Circolo
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] tracking-tight flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-600 dark:text-amber-400 flex items-center justify-center text-lg shrink-0">
              <i className="fas fa-chart-pie"></i>
            </div>
            <span>KPI &amp; Analytics · {data.meta.societyName}</span>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
          {loading && <i className="fas fa-circle-notch fa-spin text-amber-500 text-sm"></i>}
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Disciplina:
            </span>
            <FilterDropdown
              ariaLabel="Filtra per disciplina"
              value={selectedDiscipline}
              onChange={setSelectedDiscipline}
              options={[
                { value: 'ALL', label: 'Tutte le discipline' },
                ...(data.meta.availableDisciplines || []).map((d) => ({
                  value: d,
                  label: DISCIPLINE_LABELS[d] || getDisciplineAcronym(d) || d,
                })),
              ]}
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Periodo:
            </span>
            <FilterDropdown
              ariaLabel="Filtra per periodo"
              value={selectedYear}
              onChange={setSelectedYear}
              options={[
                { value: 'ALL', label: 'Tutti gli anni' },
                ...data.meta.availableYears.map((y) => ({
                  value: y,
                  label: `Stagione ${y}`,
                })),
              ]}
            />
          </div>
          {(selectedDiscipline !== 'ALL' || selectedYear !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSelectedDiscipline('ALL');
                setSelectedYear('ALL');
              }}
              className="px-2.5 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 text-[10px] font-black uppercase tracking-wider text-neutral-700 dark:text-neutral-200 hover:border-amber-500 hover:text-amber-600 dark:hover:text-amber-400 transition-colors"
              title="Reimposta filtri"
            >
              <i className="fas fa-undo mr-1"></i>
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#ffffff] dark:bg-neutral-900 border border-amber-400/50 dark:border-amber-500/40 rounded-2xl p-4 sm:p-5 shadow-sm">
          <div className="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
            <i className="fas fa-bullseye"></i>
            <span>Media Società</span>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-neutral-900 dark:text-[#ffffff] mt-1.5 tabular-nums">
            {summary.totalTargets > 0 ? `${summary.avgPercentage.toFixed(1)}%` : '—'}
          </div>
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1 flex items-center gap-1.5">
            {avgDelta !== null ? (
              <span
                className={`font-bold ${
                  avgDelta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                }`}
              >
                {avgDelta >= 0 ? '+' : ''}
                {avgDelta}% vs {Number(selectedYear) - 1}
              </span>
            ) : (
              <span className="tabular-nums">
                {summary.totalHits.toLocaleString('it-IT')} / {summary.totalTargets.toLocaleString('it-IT')} piattelli
              </span>
            )}
          </div>
        </div>

        <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm">
          <div className="text-[10px] font-black uppercase tracking-wider text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
            <i className="fas fa-users text-sky-500"></i>
            <span>Tiratori Attivi</span>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-neutral-900 dark:text-[#ffffff] mt-1.5 tabular-nums">
            {summary.activeShooters}
            <span className="text-base font-bold text-neutral-400 dark:text-neutral-500"> / {summary.totalShooters}</span>
          </div>
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1 tabular-nums">
            Partecipazione <span className="font-bold text-sky-600 dark:text-sky-400">{summary.participationRate}%</span>
          </div>
        </div>

        <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm">
          <div className="text-[10px] font-black uppercase tracking-wider text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
            <i className="fas fa-trophy text-amber-500"></i>
            <span>Podi &amp; Vittorie</span>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-neutral-900 dark:text-[#ffffff] mt-1.5 tabular-nums">
            {summary.podiums}
          </div>
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1 tabular-nums">
            <span className="font-bold text-amber-600 dark:text-amber-400">{summary.wins} vittorie</span> · {summary.totalCompetitions} risultati
          </div>
        </div>

        <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm">
          <div className="text-[10px] font-black uppercase tracking-wider text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
            <i className="fas fa-calendar-check text-emerald-500"></i>
            <span>Gare Ospitate</span>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-neutral-900 dark:text-[#ffffff] mt-1.5 tabular-nums">
            {summary.hostedEventsTotal}
          </div>
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1 tabular-nums">
            <span className="font-bold text-emerald-600 dark:text-emerald-400">{summary.hostedEventsWithResults} con risultati</span> · {summary.totalEventRegistrations} iscrizioni
          </div>
        </div>
      </div>

      {/* Event Participants Chart (ONLY events WITH results) + Notice for events WITHOUT results */}
      <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-black text-neutral-900 dark:text-[#ffffff] tracking-tight flex items-center gap-2">
              <i className="fas fa-chart-bar text-orange-600 dark:text-orange-400"></i>
              <span>Partecipanti per Gara (con risultati inseriti)</span>
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Il grafico mostra esclusivamente le gare ospitate dalla società per cui risultano punteggi inseriti.
            </p>
          </div>
          <div className="flex items-center gap-2 text-[11px] font-bold shrink-0">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 tabular-nums">
              {summary.hostedEventsWithResults} con risultati
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 tabular-nums">
              {summary.hostedEventsWithoutResults} senza risultati
            </span>
          </div>
        </div>

        {eventsWithResults.length > 0 ? (
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={eventsWithResults} margin={{ top: 10, right: 16, left: 0, bottom: 38 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                <XAxis
                  dataKey="shortName"
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  angle={-20}
                  textAnchor="end"
                  interval={0}
                  height={56}
                />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '12px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                  formatter={(value: any, name: any) => [
                    value,
                    name === 'participantsWithResults' ? 'Partecipanti (con risultato)' : 'Iscrizioni',
                  ]}
                  labelFormatter={(_, payload) => {
                    const ev = payload?.[0]?.payload;
                    if (!ev) return '';
                    return `${ev.name} (${formatDateIt(ev.start_date)} · ${ev.discAcronym})`;
                  }}
                />
                <Bar
                  dataKey="participantsWithResults"
                  name="participantsWithResults"
                  fill="#ea580c"
                  radius={[8, 8, 0, 0]}
                  maxBarSize={48}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-700 p-8 text-center text-sm text-neutral-500 dark:text-neutral-400">
            Nessuna gara con risultati inseriti nel periodo selezionato.
          </div>
        )}

        {/* Clear listing of hosted events WITHOUT results */}
        <div className="rounded-2xl border border-amber-300/60 dark:border-amber-600/40 bg-amber-50/70 dark:bg-amber-950/20 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h4 className="text-xs font-black uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <i className="fas fa-exclamation-circle"></i>
              <span>Gare senza risultati inseriti ({eventsWithoutResults.length})</span>
            </h4>
            {eventsWithoutResults.length > 0 && (
              <span className="text-[11px] text-amber-700/90 dark:text-amber-300/80 font-medium">
                Non incluse nel grafico perché non risultano punteggi registrati
              </span>
            )}
          </div>

          {eventsWithoutResults.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[260px] overflow-y-auto custom-scrollbar pr-1">
              {eventsWithoutResults.map((ev) => (
                <div
                  key={ev.id}
                  className="bg-[#ffffff] dark:bg-neutral-900 border border-amber-200 dark:border-amber-700/40 rounded-xl p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-neutral-900 dark:text-[#ffffff] truncate">
                      {ev.name}
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 flex flex-wrap items-center gap-x-2">
                      <span>{formatDateIt(ev.start_date)}</span>
                      <span>·</span>
                      <span>{getDisciplineAcronym(ev.discipline)}</span>
                      {ev.registrationsCount > 0 && (
                        <>
                          <span>·</span>
                          <span className="font-semibold text-sky-600 dark:text-sky-400">
                            {ev.registrationsCount} iscritti
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <span className="px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-400/50 text-amber-800 dark:text-amber-300 text-[9px] font-black uppercase tracking-wider shrink-0">
                    Nessun risultato inserito
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-2">
              <i className="fas fa-check-circle"></i>
              <span>Tutte le gare del periodo selezionato hanno risultati inseriti.</span>
            </p>
          )}
        </div>
      </div>

      {/* Monthly Trend Chart */}
      <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-base font-black text-neutral-900 dark:text-[#ffffff] tracking-tight flex items-center gap-2">
            <i className="fas fa-chart-line text-amber-500"></i>
            <span>Andamento Mensile · Media % &amp; Volume Gare</span>
          </h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            Confronto tra numero di gare disputate dai tiratori del circolo e percentuale media di rottura.
          </p>
        </div>

        {data.monthlyTrend.some((m) => m.competitions > 0) ? (
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data.monthlyTrend} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis yAxisId="left" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '12px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                  formatter={(value: any, name: any) =>
                    name === 'avgPct' ? [`${value}%`, 'Media Società'] : [value, 'Risultati registrati']
                  }
                />
                <Bar
                  yAxisId="left"
                  dataKey="competitions"
                  name="competitions"
                  fill="#0284c7"
                  fillOpacity={0.75}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={36}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="avgPct"
                  name="avgPct"
                  stroke="#f59e0b"
                  strokeWidth={3}
                  dot={{ r: 4, fill: '#f59e0b' }}
                  connectNulls
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-700 p-8 text-center text-sm text-neutral-500 dark:text-neutral-400">
            Nessun risultato registrato per il periodo selezionato.
          </div>
        )}
      </div>

      {/* Discipline & Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-black text-neutral-900 dark:text-[#ffffff] tracking-tight flex items-center gap-2">
            <i className="fas fa-crosshairs text-orange-600 dark:text-orange-400"></i>
            <span>Media per Disciplina</span>
          </h3>
          {disciplineChartData.length > 0 ? (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={disciplineChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '12px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                    formatter={(value: any, _n: any, props: any) => [
                      props.payload.isPointBased
                        ? `${value}% su max punti (${props.payload.count} gare)`
                        : `${value}% (${props.payload.count} gare)`,
                      props.payload.discipline,
                    ]}
                  />
                  <Bar dataKey="avgPct" radius={[8, 8, 0, 0]} maxBarSize={44}>
                    {disciplineChartData.map((_, idx) => (
                      <Cell key={`disc-${idx}`} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="py-10 text-center text-sm text-neutral-500 dark:text-neutral-400">
              Nessun dato per disciplina.
            </div>
          )}
        </div>

        <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <div>
            <h3 className="text-base font-black text-neutral-900 dark:text-[#ffffff] tracking-tight flex items-center gap-2">
              <i className="fas fa-layer-group text-sky-500"></i>
              <span>Tiratori per Categoria</span>
            </h3>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
              {selectedDiscipline !== 'ALL'
                ? `Categoria per ${getDisciplineAcronym(selectedDiscipline)} da Discipline Categories.`
                : 'Categoria più alta posseduta da Discipline Categories.'}
            </p>
          </div>
          {data.byCategory.length > 0 ? (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.byCategory} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis type="category" dataKey="category" width={72} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '12px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                    formatter={(value: any) => [value, 'Tiratori']}
                  />
                  <Bar dataKey="count" radius={[0, 8, 8, 0]} maxBarSize={24} fill="#10b981" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="py-10 text-center text-sm text-neutral-500 dark:text-neutral-400">
              Nessun tiratore registrato.
            </div>
          )}
        </div>
      </div>

      {/* Top 5 Shooters & Club Records */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-black text-neutral-900 dark:text-[#ffffff] tracking-tight flex items-center gap-2">
                <i className="fas fa-medal text-amber-500"></i>
                <span>Top 5 Tiratori in Forma</span>
              </h3>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                Ordinati per indice RTE (migliori 5 gare {data.meta.rteWindow === 'SEASON_YEAR' ? `del ${data.meta.selectedYear}` : 'degli ultimi 12 mesi'}, min. 3 per qualifica · esclusi allenamenti e Make a Break · DCK normalizzato su 25).
              </p>
            </div>
          </div>
          {data.topShooters.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-[10px] font-black uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    <th className="py-2.5 pr-3">#</th>
                    <th className="py-2.5 pr-3">Tiratore</th>
                    <th className="py-2.5 pr-3 text-right">RTE</th>
                    <th className="py-2.5 pr-3 text-right">Gare</th>
                    <th className="py-2.5 pr-3 text-right">Media %</th>
                    <th className="py-2.5 pr-3 text-right">Best %</th>
                    <th className="py-2.5 text-right">Podi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                  {data.topShooters.map((s, idx) => (
                    <tr key={`${s.name}-${idx}`}>
                      <td className="py-3 pr-3 font-black text-amber-600 dark:text-amber-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-3 pr-3 font-bold text-neutral-900 dark:text-[#ffffff]">{s.name}</td>
                      <td className="py-3 pr-3 text-right tabular-nums">
                        {s.rte !== null ? (
                          <div className="inline-flex flex-col items-end gap-0.5">
                            <span className={`font-black ${s.rteQualified ? 'text-amber-600 dark:text-amber-400' : 'text-neutral-500 dark:text-neutral-400'}`}>
                              {s.rte.toFixed(2)}
                              <span className="text-[10px] font-semibold text-neutral-400 dark:text-neutral-500 ml-0.5">/25</span>
                            </span>
                            <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                              {s.rteDiscipline ? getDisciplineAcronym(s.rteDiscipline) : ''}{s.rteDiscipline ? ' · ' : ''}
                              <span className={s.rteQualified ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-500 dark:text-neutral-400'}>
                                {s.rteQualified ? 'Qual.' : `Provv. (${s.rteCount}/3)`}
                              </span>
                            </span>
                          </div>
                        ) : (
                          <span className="text-neutral-400 dark:text-neutral-500 font-semibold">—</span>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-right text-neutral-600 dark:text-neutral-400 tabular-nums">
                        {s.competitions}
                      </td>
                      <td className="py-3 pr-3 text-right font-bold text-neutral-900 dark:text-[#ffffff] tabular-nums">
                        {s.avgPct.toFixed(1)}%
                      </td>
                      <td className="py-3 pr-3 text-right text-emerald-600 dark:text-emerald-400 font-bold tabular-nums">
                        {s.bestPct.toFixed(1)}%
                      </td>
                      <td className="py-3 text-right text-neutral-600 dark:text-neutral-400 tabular-nums">
                        {s.podiums} {s.wins > 0 ? <span className="text-amber-600 dark:text-amber-400 font-bold">({s.wins} oro)</span> : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-neutral-500 dark:text-neutral-400">
              Nessun tiratore con risultati nel periodo selezionato.
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-amber-400/60 dark:border-amber-500/40 bg-gradient-to-br from-amber-50 to-[#ffffff] dark:from-amber-950/30 dark:to-neutral-900 p-5 sm:p-6 space-y-4">
          <div>
            <div className="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
              <i className="fas fa-crown"></i>
              <span>Record Risultato · Top 3</span>
            </div>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
              Media sui 100 piattelli (gare ufficiali da almeno 100 piattelli · esclusi allenamenti e Make a Break).
            </p>
          </div>
          {(() => {
            const topRecords = records.topScores && records.topScores.length > 0
              ? records.topScores
              : (records.bestScore ? [records.bestScore] : []);
            if (topRecords.length === 0) {
              return (
                <div className="text-xs text-neutral-500 dark:text-neutral-400 py-4 text-center">
                  Nessuna gara ufficiale da almeno 100 piattelli nel periodo selezionato.
                </div>
              );
            }
            const rankStyles = [
              'bg-amber-500 text-[#ffffff] border-amber-400',
              'bg-neutral-500 text-[#ffffff] border-neutral-400',
              'bg-orange-700 text-[#ffffff] border-orange-500',
            ];
            return (
              <div className="space-y-3">
                {topRecords.map((rec, idx) => (
                  <div
                    key={`${rec.shooterName}-${rec.date}-${rec.score}-${idx}`}
                    className="flex items-start gap-3 rounded-2xl bg-[#ffffff]/80 dark:bg-neutral-950/50 border border-amber-200/70 dark:border-neutral-800 p-3"
                  >
                    <div
                      className={`w-7 h-7 rounded-xl border flex items-center justify-center text-xs font-black shrink-0 tabular-nums ${rankStyles[idx] || rankStyles[2]}`}
                    >
                      {idx + 1}
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-black text-neutral-900 dark:text-[#ffffff] truncate">
                          {rec.shooterName}
                        </span>
                        <span className="text-sm font-black text-amber-600 dark:text-amber-400 tabular-nums shrink-0">
                          {rec.pct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300 tabular-nums">
                        {rec.score} / {rec.targets}
                        <span className="text-neutral-400 dark:text-neutral-500 font-semibold ml-1.5">
                          · {getDisciplineAcronym(rec.discipline)}
                        </span>
                      </div>
                      <div className="text-[10px] text-neutral-500 dark:text-neutral-400 truncate">
                        {rec.competitionName} · {formatDateIt(rec.date)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
};

export default SocietyAnalytics;
