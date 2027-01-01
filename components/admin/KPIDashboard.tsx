import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { handleBackdropMouseDown, handleBackdropClick } from '../../lib/modalBackdrop';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { useAdmin } from '../../contexts/AdminContext';
import { useLanguage } from '../../contexts/LanguageContext';

interface KPIDashboardProps {}

const formatNumber = (val: number | undefined | null) =>
  Number(val || 0).toLocaleString('it-IT');

const KPIDashboard: React.FC<KPIDashboardProps> = () => {
  const {
    token,
    fetchedDashboardStats,
    dashboardStats: fallbackStats,
    dashboardStatsLoading,
    fetchDashboardStats,
    kpiFilter,
    setKpiFilter,
  } = useAdmin();
  const { language, t } = useLanguage();

  const [detailModalType, setDetailModalType] = useState<'users' | 'societies' | null>(null);
  const [detailItems, setDetailItems] = useState<any[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailSearch, setDetailSearch] = useState('');

  useEffect(() => {
    if (!detailModalType) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDetailModalType(null);
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [detailModalType]);

  const openActiveDetails = async (type: 'users' | 'societies') => {
    if (!token) return;
    setDetailModalType(type);
    setDetailSearch('');
    setDetailItems([]);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const res = await fetch(
        `/api/admin/dashboard-stats/active-details?type=${type}&filter=${encodeURIComponent(kpiFilter)}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Errore durante il caricamento dei dettagli');
      }
      setDetailItems(Array.isArray(data.items) ? data.items : []);
    } catch (err: any) {
      setDetailError(err?.message || 'Errore durante il caricamento dei dettagli');
    } finally {
      setDetailLoading(false);
    }
  };

  const filteredDetailItems = useMemo(() => {
    const q = detailSearch.trim().toLowerCase();
    if (!q) return detailItems;
    if (detailModalType === 'users') {
      return detailItems.filter((item) =>
        `${item.surname || ''} ${item.name || ''} ${item.society || ''} ${item.shooter_code || ''} ${item.email || ''}`
          .toLowerCase()
          .includes(q)
      );
    }
    return detailItems.filter((item) =>
      `${item.society || ''} ${item.city || ''} ${item.region || ''} ${item.code || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [detailItems, detailSearch, detailModalType]);

  const formatDateTimeIt = (value: string | null | undefined) => {
    if (!value) return '-';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '-';
    return d.toLocaleString('it-IT', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const stats = fetchedDashboardStats || fallbackStats;
  if (!stats) return null;

  const isLiveData = Boolean(fetchedDashboardStats);
  const periodLabel: Record<string, string> = {
    day: 'Oggi',
    week: 'Ultimi 7 giorni',
    month: 'Ultimi 30 giorni',
    year: 'Ultimi 12 mesi',
    total: 'Storico totale',
  };

  const trackedUsers = Number(stats.trackedUsersCount || 0);
  const mobileUsers = Number(stats.mobileUsersCount || 0);
  const desktopUsers = Number(stats.desktopUsersCount || 0);
  const pwaUsers = Number(stats.pwaUsersCount || 0);
  const mobilePct = trackedUsers > 0 ? Math.round((mobileUsers / (mobileUsers + desktopUsers || 1)) * 100) : 0;
  const pwaPct = trackedUsers > 0 ? Math.round((pwaUsers / trackedUsers) * 100) : 0;

  const trendData: Array<{ label: string; activeUsers: number; results: number; registrations: number }> =
    Array.isArray(stats.trend) ? stats.trend : [];
  const topSections: Array<{ section: string; label: string; views: number }> =
    Array.isArray(stats.topSections) ? stats.topSections : [];
  const maxSectionViews = topSections.reduce((max, s) => Math.max(max, s.views), 0);
  const totalSectionViews = topSections.reduce((sum, s) => sum + s.views, 0);

  const lastUpdatedText = stats.updatedAt
    ? new Date(stats.updatedAt).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-300">
      {/* Header + Period Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-orange-600/15 flex items-center justify-center shrink-0">
            <i className="fas fa-chart-line text-[#c2410c] dark:text-[#fb923c]"></i>
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight">
              KPI &amp; Analytics Reali
            </h3>
            <p className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
              {periodLabel[kpiFilter] || 'Ultimi 30 giorni'}
              {lastUpdatedText ? ` · Aggiornato alle ${lastUpdatedText}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <div className="grid grid-cols-5 sm:flex w-full sm:w-auto bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-1 gap-0.5 sm:gap-0">
            {[
              { id: 'day', label: t('day'), shortLabel: language === 'it' ? 'Oggi' : t('day') },
              { id: 'week', label: t('week'), shortLabel: language === 'it' ? '7g' : t('week') },
              { id: 'month', label: t('month'), shortLabel: language === 'it' ? '30g' : t('month') },
              { id: 'year', label: t('year'), shortLabel: language === 'it' ? '12m' : t('year') },
              { id: 'total', label: t('total'), shortLabel: language === 'it' ? 'Tot.' : t('total') },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setKpiFilter(f.id)}
                className={`px-2 sm:px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all text-center cursor-pointer ${
                  kpiFilter === f.id
                    ? 'bg-orange-600 text-[#ffffff] shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                }`}
              >
                <span className="sm:hidden">{f.shortLabel}</span>
                <span className="hidden sm:inline">{f.label}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => fetchDashboardStats(kpiFilter)}
            disabled={dashboardStatsLoading}
            title="Aggiorna statistiche"
            className="w-9 h-9 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 text-neutral-600 dark:text-neutral-300 hover:text-[#c2410c] dark:hover:text-[#fb923c] flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-50"
          >
            <i className={`fas fa-sync-alt text-xs ${dashboardStatsLoading ? 'fa-spin text-orange-500' : ''}`}></i>
          </button>
        </div>
      </div>

      {/* Row 1: Core Live & Growth KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 p-3.5 sm:p-4 rounded-xl sm:rounded-2xl">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">Online Ora</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 flex items-center justify-center">
              <i className="fas fa-user-check text-emerald-600 dark:text-emerald-400 text-xs"></i>
            </div>
          </div>
          <div className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] tabular-nums">
            {formatNumber(stats.onlineUsersCount)}
            <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 ml-1.5">tiratori</span>
          </div>
          <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mt-1">
            {formatNumber(stats.onlineSocietiesCount)} società online
          </div>
        </div>

        <button
          type="button"
          onClick={() => openActiveDetails('users')}
          className="text-left bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 hover:border-cyan-500/50 p-3.5 sm:p-4 rounded-xl sm:rounded-2xl transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
              Utenti Attivi (unici)
              <i className="fas fa-external-link-alt text-[9px] text-neutral-400 dark:text-neutral-500 group-hover:text-cyan-600 dark:group-hover:text-cyan-400 transition-colors"></i>
            </span>
            <div className="w-8 h-8 rounded-lg bg-cyan-500/15 flex items-center justify-center">
              <i className="fas fa-users text-cyan-600 dark:text-cyan-400 text-xs"></i>
            </div>
          </div>
          <div className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] tabular-nums">
            {formatNumber(isLiveData ? stats.activeUsersCount : stats.onlineUsersCount)}
          </div>
          <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mt-1 truncate">
            {isLiveData
              ? `Oggi ${formatNumber(stats.dauCount)} · 7g ${formatNumber(stats.wauCount)} · 30g ${formatNumber(stats.mauCount)}`
              : 'Caricamento dati...'}
          </div>
        </button>

        <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 p-3.5 sm:p-4 rounded-xl sm:rounded-2xl">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">Nuovi Iscritti</span>
            <div className="w-8 h-8 rounded-lg bg-blue-500/15 flex items-center justify-center">
              <i className="fas fa-user-plus text-blue-600 dark:text-blue-400 text-xs"></i>
            </div>
          </div>
          <div className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] tabular-nums">
            {formatNumber(stats.newUsersCount)}
          </div>
          <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mt-1">
            {isLiveData ? `su ${formatNumber(stats.totalUsersCount)} totali` : 'Nel periodo scelto'}
          </div>
        </div>

        <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 p-3.5 sm:p-4 rounded-xl sm:rounded-2xl">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">Gare &amp; Iscrizioni</span>
            <div className="w-8 h-8 rounded-lg bg-orange-500/15 flex items-center justify-center">
              <i className="fas fa-bullseye text-[#c2410c] dark:text-[#fb923c] text-xs"></i>
            </div>
          </div>
          <div className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] tabular-nums">
            {formatNumber(stats.resultsCount)}
            <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 ml-1.5">ris.</span>
          </div>
          <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mt-1">
            {formatNumber(stats.registrationsCount)} iscrizioni eventi
          </div>
        </div>
      </div>

      {/* Row 2: Engagement & Device/PWA Health */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 p-3.5 sm:p-4 rounded-xl sm:rounded-2xl">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">Piattelli</span>
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 flex items-center justify-center">
              <i className="fas fa-crosshairs text-amber-600 dark:text-amber-400 text-xs"></i>
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] tabular-nums">
            {formatNumber(stats.targetsTotal)}
          </div>
          <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mt-1">
            Media {formatNumber(stats.avgTargetsPerResult)} / risultato
          </div>
        </div>

        <button
          type="button"
          onClick={() => openActiveDetails('societies')}
          className="text-left bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 hover:border-purple-500/50 p-3.5 sm:p-4 rounded-xl sm:rounded-2xl transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
              Società Attive
              <i className="fas fa-external-link-alt text-[9px] text-neutral-400 dark:text-neutral-500 group-hover:text-purple-600 dark:group-hover:text-purple-400 transition-colors"></i>
            </span>
            <div className="w-8 h-8 rounded-lg bg-purple-500/15 flex items-center justify-center">
              <i className="fas fa-building text-purple-600 dark:text-purple-400 text-xs"></i>
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] tabular-nums">
            {formatNumber(stats.activeSocietiesCount)}
          </div>
          <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mt-1">
            {isLiveData ? `su ${formatNumber(stats.totalSocietiesCount)} società` : 'Con tiratori attivi'}
          </div>
        </button>

        <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 p-3.5 sm:p-4 rounded-xl sm:rounded-2xl">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">Mobile vs PC</span>
            <div className="w-8 h-8 rounded-lg bg-cyan-500/15 flex items-center justify-center">
              <i className="fas fa-mobile-alt text-cyan-600 dark:text-cyan-400 text-xs"></i>
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] tabular-nums">
            {trackedUsers > 0 ? `${mobilePct}%` : '—'}
            {trackedUsers > 0 && <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 ml-1.5">mobile</span>}
          </div>
          <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mt-1">
            {trackedUsers > 0
              ? `${formatNumber(mobileUsers)} mobile · ${formatNumber(desktopUsers)} PC`
              : 'In raccolta dai prossimi accessi'}
          </div>
        </div>

        <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 p-3.5 sm:p-4 rounded-xl sm:rounded-2xl">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">App Installata (PWA)</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 flex items-center justify-center">
              <i className="fas fa-download text-emerald-600 dark:text-emerald-400 text-xs"></i>
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] tabular-nums">
            {trackedUsers > 0 ? `${pwaPct}%` : '—'}
            {trackedUsers > 0 && <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 ml-1.5">PWA</span>}
          </div>
          <div className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mt-1">
            {trackedUsers > 0
              ? `${formatNumber(pwaUsers)} app · ${formatNumber(stats.browserUsersCount)} browser`
              : 'In raccolta dai prossimi accessi'}
          </div>
        </div>
      </div>

      {/* Row 3: Charts (Trend + Top Sections) */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-3 sm:gap-4">
        <div className="xl:col-span-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl sm:rounded-2xl p-3.5 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h4 className="text-xs font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-wider">
                Andamento Attività
              </h4>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                {kpiFilter === 'year' || kpiFilter === 'total' ? 'Ultimi 12 mesi' : kpiFilter === 'week' ? 'Ultimi 7 giorni' : 'Ultimi 30 giorni'}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[10px] font-bold text-neutral-600 dark:text-neutral-400 uppercase">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-cyan-500 inline-block"></span>
                Attivi
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-orange-500 inline-block"></span>
                Risultati
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span>
                Iscrizioni
              </span>
            </div>
          </div>

          <div className="h-56 sm:h-64 w-full">
            {trendData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
                  <defs>
                    <linearGradient id="kpiActiveGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="kpiResultsGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f97316" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#f97316" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="kpiRegsGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#737373" opacity={0.25} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#737373', fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={16}
                  />
                  <YAxis
                    tick={{ fill: '#737373', fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#171717',
                      borderColor: '#262626',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#ffffff',
                    }}
                    labelStyle={{ color: '#d4d4d4', fontWeight: 700, marginBottom: 4 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="activeUsers"
                    name="Utenti attivi"
                    stroke="#06b6d4"
                    strokeWidth={2}
                    fill="url(#kpiActiveGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="results"
                    name="Risultati"
                    stroke="#f97316"
                    strokeWidth={2}
                    fill="url(#kpiResultsGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="registrations"
                    name="Iscrizioni"
                    stroke="#10b981"
                    strokeWidth={2}
                    fill="url(#kpiRegsGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-neutral-500 dark:text-neutral-400">
                Nessun dato temporale disponibile per questo periodo.
              </div>
            )}
          </div>
        </div>

        <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl sm:rounded-2xl p-3.5 sm:p-5 flex flex-col">
          <div className="mb-3">
            <h4 className="text-xs font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-wider">
              Sezioni Più Usate
            </h4>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
              {totalSectionViews > 0 ? `${formatNumber(totalSectionViews)} aperture nel periodo` : 'Tracciamento attivo'}
            </p>
          </div>

          {topSections.length > 0 ? (
            <div className="space-y-3 flex-1">
              {topSections.map((item) => {
                const widthPct = maxSectionViews > 0 ? Math.max((item.views / maxSectionViews) * 100, 6) : 0;
                const sharePct = totalSectionViews > 0 ? Math.round((item.views / totalSectionViews) * 100) : 0;
                return (
                  <div key={item.section} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-neutral-900 dark:text-[#ffffff] truncate">{item.label}</span>
                      <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 shrink-0 tabular-nums">
                        {formatNumber(item.views)} ({sharePct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-orange-500 transition-all duration-300"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-6 px-3 gap-2">
              <i className="fas fa-compass text-2xl text-neutral-400 dark:text-neutral-500"></i>
              <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Nessuna visualizzazione ancora registrata
              </p>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                I dati appariranno automaticamente man mano che tiratori e società aprono le sezioni dell&apos;app.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Row 4: Top Performers of the Period */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h4 className="text-[11px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
            Top del periodo · {formatNumber(stats.totalLoginsCount)} accessi totali
          </h4>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3">
            <div className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
              <i className="fas fa-star text-[#c2410c] dark:text-[#fb923c]"></i>
              Più Accessi (Tiratore)
            </div>
            <div className="text-sm font-bold text-neutral-900 dark:text-[#ffffff] truncate mt-1">{stats.topUserName || '-'}</div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 font-semibold mt-0.5">
              {formatNumber(isLiveData ? stats.topUserLogins : stats.topUserTraffic)} accessi
            </div>
          </div>

          <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3">
            <div className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
              <i className="fas fa-trophy text-purple-600 dark:text-purple-400"></i>
              Più Accessi (Società)
            </div>
            <div className="text-sm font-bold text-neutral-900 dark:text-[#ffffff] truncate mt-1">{stats.topSocName || '-'}</div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 font-semibold mt-0.5">
              {formatNumber(isLiveData ? stats.topSocLogins : stats.topSocTraffic)} accessi
            </div>
          </div>

          <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3">
            <div className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
              <i className="fas fa-bullseye text-emerald-600 dark:text-emerald-400"></i>
              Top Gare (Tiratore)
            </div>
            <div className="text-sm font-bold text-neutral-900 dark:text-[#ffffff] truncate mt-1">{stats.topUserByResultsName || '-'}</div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 font-semibold mt-0.5">
              {formatNumber(stats.topUserResultsCount)} risultati
            </div>
          </div>

          <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3">
            <div className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
              <i className="fas fa-chart-line text-amber-600 dark:text-amber-400"></i>
              Top Piattelli
            </div>
            <div className="text-sm font-bold text-neutral-900 dark:text-[#ffffff] truncate mt-1">{stats.topUserByTargetsName || '-'}</div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 font-semibold mt-0.5">
              {formatNumber(stats.topUserTargetsTotal)} piattelli
            </div>
          </div>

          <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3 sm:col-span-2 lg:col-span-1">
            <div className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
              <i className="fas fa-landmark text-blue-600 dark:text-blue-400"></i>
              Top Gare (Società)
            </div>
            <div className="text-sm font-bold text-neutral-900 dark:text-[#ffffff] truncate mt-1">{stats.topSocByResultsName || '-'}</div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 font-semibold mt-0.5">
              {formatNumber(stats.topSocResultsCount)} risultati
            </div>
          </div>
        </div>
      </div>

      {/* Active Users / Active Societies Popup Modal */}
      {detailModalType &&
        createPortal(
          <div
            className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[9990] flex items-center justify-center p-3 sm:p-4"
            onMouseDown={handleBackdropMouseDown}
            onClick={(e) => handleBackdropClick(e, () => setDetailModalType(null))}
          >
            <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200">
              {/* Header */}
              <div className="bg-neutral-50 dark:bg-neutral-950 border-b border-neutral-200 dark:border-neutral-800 p-4 sm:p-5 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      detailModalType === 'users'
                        ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400'
                        : 'bg-purple-500/15 text-purple-600 dark:text-purple-400'
                    }`}
                  >
                    <i className={`fas ${detailModalType === 'users' ? 'fa-users' : 'fa-building'}`}></i>
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base sm:text-lg font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight truncate">
                      {detailModalType === 'users' ? 'Utenti Attivi Unici' : 'Società Attive'}
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 font-semibold">
                      {periodLabel[kpiFilter] || 'Ultimi 30 giorni'}
                      {!detailLoading && ` · ${formatNumber(detailItems.length)} ${detailModalType === 'users' ? 'utenti' : 'società'}`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailModalType(null)}
                  className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-red-500/15 hover:text-red-600 dark:hover:text-red-400 text-neutral-600 dark:text-neutral-300 flex items-center justify-center cursor-pointer transition-colors shrink-0"
                >
                  <i className="fas fa-times"></i>
                </button>
              </div>

              {/* Search */}
              <div className="bg-neutral-50/70 dark:bg-neutral-950/60 border-b border-neutral-200 dark:border-neutral-800 p-3.5 sm:px-5 shrink-0">
                <div className="relative">
                  <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 text-xs"></i>
                  <input
                    type="text"
                    value={detailSearch}
                    onChange={(e) => setDetailSearch(e.target.value)}
                    placeholder={
                      detailModalType === 'users'
                        ? 'Filtra per nome, cognome, società o codice...'
                        : 'Filtra per nome società, città o regione...'
                    }
                    className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl pl-8 pr-8 py-2 text-xs text-neutral-900 dark:text-[#ffffff] font-semibold focus:border-cyan-500 focus:outline-none"
                  />
                  {detailSearch && (
                    <button
                      type="button"
                      onClick={() => setDetailSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] cursor-pointer"
                    >
                      <i className="fas fa-times-circle text-xs"></i>
                    </button>
                  )}
                </div>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-2.5 custom-scrollbar">
                {detailLoading ? (
                  <div className="py-12 text-center space-y-2">
                    <i className="fas fa-circle-notch fa-spin text-2xl text-cyan-600 dark:text-cyan-400"></i>
                    <p className="text-xs font-bold text-neutral-600 dark:text-neutral-300 uppercase">Caricamento elenco...</p>
                  </div>
                ) : detailError ? (
                  <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3 text-xs text-red-600 dark:text-red-400 flex items-center gap-2">
                    <i className="fas fa-exclamation-triangle"></i>
                    <span>{detailError}</span>
                  </div>
                ) : filteredDetailItems.length === 0 ? (
                  <div className="py-12 text-center space-y-1.5">
                    <i className="fas fa-search text-2xl text-neutral-400 dark:text-neutral-500"></i>
                    <p className="text-xs font-bold text-neutral-600 dark:text-neutral-300">
                      {detailSearch.trim()
                        ? 'Nessun risultato per il filtro inserito.'
                        : detailModalType === 'users'
                          ? 'Nessun utente attivo nel periodo selezionato.'
                          : 'Nessuna società attiva nel periodo selezionato.'}
                    </p>
                  </div>
                ) : detailModalType === 'users' ? (
                  filteredDetailItems.map((u) => (
                    <div
                      key={u.id}
                      className="bg-neutral-50 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase truncate">
                            {u.surname} {u.name}
                          </span>
                          {u.isOnline && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-[9px] font-black uppercase">
                              Online
                            </span>
                          )}
                          {u.role === 'admin' && (
                            <span className="px-1.5 py-0.5 rounded bg-orange-500/15 border border-orange-500/30 text-[#c2410c] dark:text-[#fb923c] text-[9px] font-black uppercase">
                              Admin
                            </span>
                          )}
                          {u.role === 'society' && (
                            <span className="px-1.5 py-0.5 rounded bg-purple-500/15 border border-purple-500/30 text-purple-700 dark:text-purple-400 text-[9px] font-black uppercase">
                              Società
                            </span>
                          )}
                          {u.shooter_code && (
                            <span className="font-mono text-[10px] font-bold text-[#c2410c] dark:text-[#fb923c] bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 px-1.5 py-0.5 rounded uppercase">
                              {u.shooter_code}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 truncate">
                          {u.society || u.email || '-'}
                        </div>
                      </div>

                      <div className="flex flex-wrap sm:flex-col sm:items-end gap-1.5 shrink-0 text-[11px]">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-cyan-700 dark:text-cyan-400">
                            {formatNumber(u.loginCount)} {u.loginCount === 1 ? 'accesso' : 'accessi'}
                          </span>
                          {u.device && (
                            <span className="px-1.5 py-0.5 rounded bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-[9px] font-bold uppercase">
                              {u.device === 'mobile' ? 'Mobile' : 'PC'}
                            </span>
                          )}
                          {u.isPwa && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[9px] font-bold uppercase">
                              PWA
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-neutral-500 dark:text-neutral-400 font-semibold">
                          Ultima att.: {formatDateTimeIt(u.lastActivity)}
                        </span>
                      </div>
                    </div>
                  ))
                ) : (
                  filteredDetailItems.map((s) => (
                    <div
                      key={s.society}
                      className="bg-neutral-50 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase truncate">
                            {s.society}
                          </span>
                          {s.code && (
                            <span className="font-mono text-[10px] font-bold text-[#c2410c] dark:text-[#fb923c] bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 px-1.5 py-0.5 rounded uppercase">
                              {s.code}
                            </span>
                          )}
                          {s.hasSocietyAccount && (
                            <span className="px-1.5 py-0.5 rounded bg-purple-500/15 border border-purple-500/30 text-purple-700 dark:text-purple-400 text-[9px] font-black uppercase">
                              Account Società
                            </span>
                          )}
                        </div>
                        {(s.city || s.region) && (
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 truncate uppercase">
                            {[s.city, s.region].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap sm:flex-col sm:items-end gap-1 shrink-0 text-[11px]">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-purple-700 dark:text-purple-400">
                            {formatNumber(s.activeUsersCount)} {s.activeUsersCount === 1 ? 'utente attivo' : 'utenti attivi'}
                          </span>
                          <span className="text-neutral-500 dark:text-neutral-400 font-semibold">
                            · {formatNumber(s.loginCount)} {s.loginCount === 1 ? 'accesso' : 'accessi'}
                          </span>
                        </div>
                        <span className="text-[10px] text-neutral-500 dark:text-neutral-400 font-semibold">
                          Ultima att.: {formatDateTimeIt(s.lastActivity)}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Footer */}
              <div className="bg-neutral-50 dark:bg-neutral-950 border-t border-neutral-200 dark:border-neutral-800 p-3.5 sm:px-5 flex justify-end shrink-0">
                <button
                  type="button"
                  onClick={() => setDetailModalType(null)}
                  className="px-5 py-2 rounded-xl bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-800 dark:text-[#ffffff] text-xs font-black uppercase tracking-wider cursor-pointer transition-colors"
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

export default React.memo(KPIDashboard);
