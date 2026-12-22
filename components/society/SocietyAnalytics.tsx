import React, { useEffect, useMemo, useState } from 'react';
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
    selectedYear: string;
    availableYears: string[];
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
  byDiscipline: Array<{ discipline: string; count: number; hits: number; targets: number; avgPct: number }>;
  byCategory: Array<{ category: string; count: number }>;
  topShooters: Array<{
    name: string;
    competitions: number;
    avgPct: number;
    bestPct: number;
    podiums: number;
    wins: number;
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
    bestSeries: {
      value: number;
      shooterName: string;
      competitionName: string;
      date: string;
      discipline: string;
    } | null;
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

const SocietyAnalytics: React.FC<SocietyAnalyticsProps> = ({ token, currentUser }) => {
  const [selectedYear, setSelectedYear] = useState<string>('ALL');
  const [data, setData] = useState<SocietyAnalyticsData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams();
        if (selectedYear !== 'ALL') params.set('year', selectedYear);
        if (currentUser?.role === 'admin' && currentUser?.society) {
          params.set('society', currentUser.society);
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
  }, [token, selectedYear, currentUser?.role, currentUser?.society]);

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
      <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-12 flex flex-col items-center justify-center gap-3 text-neutral-500 dark:text-neutral-400">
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
            <ProBadge size="xs" variant="official" />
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

        <div className="flex items-center gap-2 shrink-0">
          {loading && <i className="fas fa-circle-notch fa-spin text-amber-500 text-sm"></i>}
          <label className="text-[10px] font-black uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
            Periodo:
          </label>
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2 text-xs font-bold text-neutral-900 dark:text-[#ffffff] focus:border-amber-500 outline-none"
          >
            <option value="ALL">Tutti gli anni</option>
            {data.meta.availableYears.map((y) => (
              <option key={y} value={y}>
                Stagione {y}
              </option>
            ))}
          </select>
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
      <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-5">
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
      <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-4">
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
        <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-4">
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
                      `${value}% (${props.payload.count} gare)`,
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

        <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-black text-neutral-900 dark:text-[#ffffff] tracking-tight flex items-center gap-2">
            <i className="fas fa-layer-group text-sky-500"></i>
            <span>Tiratori per Categoria</span>
          </h3>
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
        <div className="lg:col-span-2 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-black text-neutral-900 dark:text-[#ffffff] tracking-tight flex items-center gap-2">
            <i className="fas fa-medal text-amber-500"></i>
            <span>Top 5 Tiratori in Forma</span>
          </h3>
          {data.topShooters.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-[10px] font-black uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    <th className="py-2.5 pr-3">#</th>
                    <th className="py-2.5 pr-3">Tiratore</th>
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
                      <td className="py-3 pr-3 text-right text-neutral-600 dark:text-neutral-400 tabular-nums">
                        {s.competitions}
                      </td>
                      <td className="py-3 pr-3 text-right font-black text-neutral-900 dark:text-[#ffffff] tabular-nums">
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

        <div className="space-y-4">
          <div className="rounded-3xl border border-amber-400/60 dark:border-amber-500/40 bg-gradient-to-br from-amber-50 to-[#ffffff] dark:from-amber-950/30 dark:to-neutral-900 p-5 space-y-2">
            <div className="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
              <i className="fas fa-crown"></i>
              <span>Record Risultato</span>
            </div>
            {records.bestScore ? (
              <>
                <div className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] tabular-nums">
                  {records.bestScore.score} / {records.bestScore.targets}
                  <span className="text-sm font-bold text-amber-600 dark:text-amber-400 ml-2">
                    ({records.bestScore.pct}%)
                  </span>
                </div>
                <div className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
                  {records.bestScore.shooterName}
                </div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  {records.bestScore.competitionName} · {formatDateIt(records.bestScore.date)}
                </div>
              </>
            ) : (
              <div className="text-xs text-neutral-500 dark:text-neutral-400">Nessun record disponibile.</div>
            )}
          </div>

          <div className="rounded-3xl border border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-900 p-5 space-y-2">
            <div className="text-[10px] font-black uppercase tracking-wider text-orange-600 dark:text-orange-400 flex items-center gap-1.5">
              <i className="fas fa-fire"></i>
              <span>Miglior Serie</span>
            </div>
            {records.bestSeries ? (
              <>
                <div className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] tabular-nums">
                  {records.bestSeries.value} / 25
                </div>
                <div className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
                  {records.bestSeries.shooterName}
                </div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  {records.bestSeries.competitionName} · {formatDateIt(records.bestSeries.date)}
                </div>
              </>
            ) : (
              <div className="text-xs text-neutral-500 dark:text-neutral-400">Nessuna serie registrata.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SocietyAnalytics;
