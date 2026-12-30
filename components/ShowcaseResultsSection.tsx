import React, { useEffect, useMemo, useState } from 'react';
import {
  SocietyEvent,
  EventSquad,
  getDisciplineAcronym,
  normalizeDiscipline,
} from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import EventResultsManager from './EventResultsManager';
import ShootingOrderPreview from './ShootingOrderPreview';
import ProBadge, { isSafeHttpUrl } from './ProBadge';
import { canAccessTvBoard } from '../lib/sectionAccess';

export interface ShowcaseResultsSectionProps {
  events: SocietyEvent[];
  societies?: any[];
  user?: any;
  appSettings?: any;
  loading?: boolean;
  themeMode?: 'light' | 'dark';
  isMobilePreview?: boolean;
  containerClassName?: string;
  initialEvent?: SocietyEvent | null;
  onViewingEventChange?: (ev: SocietyEvent | null) => void;
  onRefresh?: () => void;
}

const normalizeRegionLabel = (value?: string | null): string => {
  const cleaned = String(value || '').trim();
  if (!cleaned) return '';
  return cleaned
    .toLowerCase()
    .split(/\s+/)
    .map((word) =>
      word === 'd' || word === 'di' || word === 'del' || word === 'della' || word === 'e'
        ? word
        : word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(' ');
};

const getEventYear = (ev: SocietyEvent): string => {
  if (!ev.start_date) return '';
  const m = String(ev.start_date).match(/^(\d{4})/);
  return m ? m[1] : '';
};

const formatDateShort = (iso: string | undefined, lang: 'it' | 'en'): string => {
  if (!iso) return lang === 'it' ? 'Da definire' : 'TBD';
  const d = new Date(iso.includes('T') ? iso : `${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(lang === 'it' ? 'it-IT' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const formatDateRange = (
  start: string | undefined,
  end: string | undefined,
  lang: 'it' | 'en'
): string => {
  if (!start) return lang === 'it' ? 'Da definire' : 'TBD';
  const s = formatDateShort(start, lang);
  if (!end || end.split('T')[0] === start.split('T')[0]) return s;
  return `${s} – ${formatDateShort(end, lang)}`;
};

export const ShowcaseResultsSection: React.FC<ShowcaseResultsSectionProps> = ({
  events,
  societies = [],
  user = null,
  appSettings = null,
  loading = false,
  themeMode = 'light',
  isMobilePreview = false,
  containerClassName,
  initialEvent = null,
  onViewingEventChange,
  onRefresh,
}) => {
  const { language } = useLanguage();
  const isIt = language !== 'en';
  const isLight = themeMode === 'light';

  const [resultsStatus, setResultsStatus] = useState<'all' | 'ongoing' | 'past'>('all');
  const [resultsQuery, setResultsQuery] = useState('');
  const [resultsRegion, setResultsRegion] = useState('ALL');
  const [resultsDiscipline, setResultsDiscipline] = useState('ALL');
  const [resultsYear, setResultsYear] = useState('ALL');
  const [selectedSocietyKey, setSelectedSocietyKey] = useState<string | null>(null);
  const [viewingResultEvent, setViewingResultEvent] = useState<SocietyEvent | null>(initialEvent);
  const [orderPreviewEvent, setOrderPreviewEvent] = useState<SocietyEvent | null>(null);
  const [orderPreviewSquads, setOrderPreviewSquads] = useState<EventSquad[]>([]);
  const [fetchingOdtId, setFetchingOdtId] = useState<string | null>(null);
  const [odtError, setOdtError] = useState('');

  useEffect(() => {
    setViewingResultEvent(initialEvent ?? null);
  }, [initialEvent]);

  const handleSelectEvent = (ev: SocietyEvent | null) => {
    setViewingResultEvent(ev);
    onViewingEventChange?.(ev);
  };

  const societyMetaByName = useMemo(() => {
    const map = new Map<string, { isPro: boolean; sponsorName: string | null; sponsorUrl: string | null; sponsorLogo: string | null }>();
    for (const s of societies || []) {
      const key = String(s?.name || '').trim().toLowerCase();
      if (!key) continue;
      map.set(key, {
        isPro: String(s?.plan || 'base').toLowerCase() === 'pro',
        sponsorName: s?.sponsor_name ? String(s.sponsor_name).trim() : null,
        sponsorUrl: s?.sponsor_url ? String(s.sponsor_url).trim() : null,
        sponsorLogo: s?.sponsor_logo ? String(s.sponsor_logo).trim() : null,
      });
    }
    return map;
  }, [societies]);

  const getSocietyMeta = (location?: string | null) => {
    if (!location) return null;
    return societyMetaByName.get(String(location).trim().toLowerCase()) || null;
  };

  const t = useMemo(
    () =>
      isLight
        ? {
            surface: 'bg-[#ffffff] border-neutral-200',
            surfaceSubtle: 'bg-neutral-50 border-neutral-200',
            rowHover: 'hover:bg-orange-50/70',
            textPrimary: 'text-neutral-900',
            textSecondary: 'text-neutral-600',
            textMuted: 'text-neutral-500',
            textHover: 'hover:text-neutral-900',
            divider: 'border-neutral-200',
            input: 'bg-[#ffffff] border-neutral-300 text-neutral-900 placeholder:text-neutral-400',
            accentText: 'text-[#c2410c]',
            accentBg: 'bg-orange-600 hover:bg-orange-700 text-[#ffffff]',
            ghostBtn: 'border-neutral-300 text-neutral-800 hover:bg-neutral-100',
            badgeMuted: 'bg-neutral-100 text-neutral-600 border-neutral-200',
          }
        : {
            surface: 'bg-neutral-900 border-neutral-800',
            surfaceSubtle: 'bg-neutral-950/70 border-neutral-800',
            rowHover: 'hover:bg-neutral-800/70',
            textPrimary: 'text-[#ffffff]',
            textSecondary: 'text-neutral-300',
            textMuted: 'text-neutral-400',
            textHover: 'hover:text-[#ffffff]',
            divider: 'border-neutral-800',
            input: 'bg-neutral-950 border-neutral-700 text-[#ffffff] placeholder:text-neutral-500',
            accentText: 'text-[#fb923c]',
            accentBg: 'bg-orange-600 hover:bg-orange-500 text-[#ffffff]',
            ghostBtn: 'border-neutral-700 text-neutral-200 hover:bg-neutral-800',
            badgeMuted: 'bg-neutral-800 text-neutral-300 border-neutral-700',
          },
    [isLight]
  );

  const todayIso = useMemo(() => new Date().toISOString().split('T')[0], []);

  const isResultOngoing = (ev: SocietyEvent) => {
    const endDate = String(ev.end_date || ev.start_date || '').split('T')[0];
    return Boolean(endDate) && endDate >= todayIso;
  };

  const resultsEvents = useMemo(() => {
    return events
      .filter((ev) => Boolean(ev.is_public))
      .sort((a, b) => {
        const dateCmp = String(b.start_date || '').localeCompare(String(a.start_date || ''));
        if (dateCmp !== 0) return dateCmp;
        const endCmp = String(b.end_date || '').localeCompare(String(a.end_date || ''));
        if (endCmp !== 0) return endCmp;
        return String(a.name || '').localeCompare(String(b.name || ''), 'it', { sensitivity: 'base' });
      });
  }, [events]);

  const ongoingResultsCount = useMemo(
    () => resultsEvents.filter((ev) => isResultOngoing(ev)).length,
    [resultsEvents, todayIso]
  );
  const pastResultsCount = resultsEvents.length - ongoingResultsCount;

  const resultRegions = useMemo(() => {
    const set = new Set<string>();
    resultsEvents.forEach((ev) => {
      const label = normalizeRegionLabel(ev.region);
      if (label) set.add(label);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'it'));
  }, [resultsEvents]);

  const resultDisciplines = useMemo(() => {
    const set = new Set<string>();
    resultsEvents.forEach((ev) => {
      if (ev.discipline) set.add(normalizeDiscipline(ev.discipline));
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'it'));
  }, [resultsEvents]);

  const resultYears = useMemo(() => {
    const set = new Set<string>();
    resultsEvents.forEach((ev) => {
      const y = getEventYear(ev);
      if (y) set.add(y);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [resultsEvents]);

  const filteredResults = useMemo(() => {
    const q = resultsQuery.trim().toLowerCase();
    return resultsEvents.filter((ev) => {
      const ongoing = isResultOngoing(ev);
      if (resultsStatus === 'ongoing' && !ongoing) return false;
      if (resultsStatus === 'past' && ongoing) return false;
      if (resultsYear !== 'ALL' && getEventYear(ev) !== resultsYear) return false;
      if (resultsRegion !== 'ALL' && normalizeRegionLabel(ev.region) !== resultsRegion) return false;
      if (resultsDiscipline !== 'ALL' && normalizeDiscipline(ev.discipline) !== resultsDiscipline) return false;
      if (!q) return true;
      return (
        String(ev.name || '').toLowerCase().includes(q) ||
        String(ev.location || '').toLowerCase().includes(q) ||
        String(ev.society_code || '').toLowerCase().includes(q) ||
        String(ev.discipline || '').toLowerCase().includes(q) ||
        String(ev.region || '').toLowerCase().includes(q)
      );
    });
  }, [resultsEvents, resultsStatus, resultsQuery, resultsYear, resultsRegion, resultsDiscipline, todayIso]);

  const hasActiveFilters =
    resultsQuery.trim() !== '' ||
    resultsRegion !== 'ALL' ||
    resultsDiscipline !== 'ALL' ||
    resultsYear !== 'ALL';

  const groupedByRegion = useMemo(() => {
    const otherLabel = isIt ? 'Altra Regione' : 'Other Region';
    const unknownClubLabel = isIt ? 'Società non specificata' : 'Unspecified Club';
    const regionMap = new Map<
      string,
      Map<
        string,
        {
          key: string;
          name: string;
          code: string;
          region: string;
          isPro: boolean;
          sponsorName: string | null;
          sponsorUrl: string | null;
          sponsorLogo: string | null;
          events: SocietyEvent[];
          liveCount: number;
        }
      >
    >();

    for (const ev of filteredResults) {
      const regionLabel = normalizeRegionLabel(ev.region) || otherLabel;
      const clubName = String(ev.location || '').trim() || unknownClubLabel;
      const clubKey = `${regionLabel.toLowerCase()}::${clubName.toLowerCase()}`;

      if (!regionMap.has(regionLabel)) {
        regionMap.set(regionLabel, new Map());
      }
      const clubsMap = regionMap.get(regionLabel)!;
      if (!clubsMap.has(clubKey)) {
        const meta = getSocietyMeta(ev.location);
        clubsMap.set(clubKey, {
          key: clubKey,
          name: clubName,
          code: ev.society_code ? String(ev.society_code).trim() : '',
          region: regionLabel,
          isPro: Boolean(meta?.isPro),
          sponsorName: meta?.sponsorName || null,
          sponsorUrl: meta?.sponsorUrl || null,
          sponsorLogo: meta?.sponsorLogo || null,
          events: [],
          liveCount: 0,
        });
      }
      const clubEntry = clubsMap.get(clubKey)!;
      if (!clubEntry.code && ev.society_code) {
        clubEntry.code = String(ev.society_code).trim();
      }
      clubEntry.events.push(ev);
      if (isResultOngoing(ev)) clubEntry.liveCount += 1;
    }

    return Array.from(regionMap.entries())
      .sort(([regA], [regB]) => {
        if (regA === otherLabel && regB !== otherLabel) return 1;
        if (regB === otherLabel && regA !== otherLabel) return -1;
        return regA.localeCompare(regB, 'it', { sensitivity: 'base' });
      })
      .map(([region, clubsMap]) => {
        const clubs = Array.from(clubsMap.values())
          .map((club) => ({
            ...club,
            events: [...club.events].sort((a, b) => {
              const dateCmp = String(b.start_date || '').localeCompare(String(a.start_date || ''));
              if (dateCmp !== 0) return dateCmp;
              const endCmp = String(b.end_date || '').localeCompare(String(a.end_date || ''));
              if (endCmp !== 0) return endCmp;
              return String(a.name || '').localeCompare(String(b.name || ''), 'it', {
                sensitivity: 'base',
              });
            }),
          }))
          .sort((a, b) => a.name.localeCompare(b.name, 'it', { sensitivity: 'base' }));

        return {
          region,
          clubs,
          eventsCount: clubs.reduce((sum, c) => sum + c.events.length, 0),
          liveCount: clubs.reduce((sum, c) => sum + c.liveCount, 0),
        };
      });
  }, [filteredResults, isIt, societyMetaByName, todayIso]);

  const selectedSocietyGroup = useMemo(() => {
    if (!selectedSocietyKey) return null;
    for (const reg of groupedByRegion) {
      const found = reg.clubs.find((c) => c.key === selectedSocietyKey);
      if (found) return found;
    }
    return null;
  }, [groupedByRegion, selectedSocietyKey]);

  const renderSponsorBadge = (
    meta: { isPro?: boolean; sponsorName?: string | null; sponsorUrl?: string | null; sponsorLogo?: string | null } | null
  ) => {
    if (!meta?.isPro || (!meta.sponsorName && !meta.sponsorLogo)) return null;
    const label = meta.sponsorName ? `Sponsor: ${meta.sponsorName}` : 'Sponsor Ufficiale';
    const content = (
      <>
        {meta.sponsorLogo ? (
          <img
            src={meta.sponsorLogo}
            alt={meta.sponsorName || 'Sponsor'}
            className="h-5 w-auto max-w-[76px] object-contain rounded bg-[#ffffff] px-1 py-0.5 border border-amber-300/40 shrink-0"
          />
        ) : (
          <i className="fas fa-handshake text-[9px]"></i>
        )}
        <span>{label}</span>
      </>
    );
    if (isSafeHttpUrl(meta.sponsorUrl)) {
      return (
        <a
          href={meta.sponsorUrl!}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/40 text-amber-700 dark:text-amber-300 text-[10px] font-bold hover:underline"
        >
          {content}
        </a>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/40 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
        {content}
      </span>
    );
  };

  const handleViewShootingOrder = async (ev: SocietyEvent) => {
    setOdtError('');
    setFetchingOdtId(ev.id);
    try {
      const res = await fetch(`/api/public/events/${ev.id}/squads`);
      if (!res.ok) {
        throw new Error(isIt ? 'Ordine di tiro non disponibile.' : 'Shooting order unavailable.');
      }
      const data = await res.json();
      setOrderPreviewSquads(Array.isArray(data) ? data : []);
      setOrderPreviewEvent(ev);
    } catch (err: any) {
      setOdtError(
        err?.message || (isIt ? 'Errore nel caricamento dell’ordine di tiro.' : 'Error loading shooting order.')
      );
    } finally {
      setFetchingOdtId(null);
    }
  };

  return (
    <section className={containerClassName || 'max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-5'}>
      {viewingResultEvent ? (
        <div className="space-y-4">
          <div className={`${t.surface} border rounded-2xl p-4 flex ${isMobilePreview ? 'flex-col items-stretch' : 'flex-col sm:flex-row sm:items-center'} justify-between gap-3`}>
            <div className="flex items-start gap-3 min-w-0">
              <button
                type="button"
                onClick={() => handleSelectEvent(null)}
                className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-bold ${t.ghostBtn} whitespace-nowrap shrink-0 flex items-center gap-2`}
              >
                <i className="fas fa-arrow-left text-[11px]"></i>
                <span>
                  {selectedSocietyGroup
                    ? isIt
                      ? `Torna a ${selectedSocietyGroup.name}`
                      : `Back to ${selectedSocietyGroup.name}`
                    : isIt
                      ? 'Torna alle classifiche'
                      : 'Back to standings'}
                </span>
              </button>
              <div className="min-w-0">
                <div className={`text-sm sm:text-base font-black truncate ${t.textPrimary}`}>
                  {viewingResultEvent.name}
                </div>
                <div className={`text-xs mt-0.5 ${t.textMuted} flex flex-wrap items-center gap-x-2 gap-y-1`}>
                  <span>{formatDateRange(viewingResultEvent.start_date, viewingResultEvent.end_date, language)}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <span>{viewingResultEvent.location}</span>
                    {getSocietyMeta(viewingResultEvent.location)?.isPro && <ProBadge size="xs" />}
                  </span>
                  <span>·</span>
                  <span>{getDisciplineAcronym(viewingResultEvent.discipline)}</span>
                  {renderSponsorBadge(getSocietyMeta(viewingResultEvent.location))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {canAccessTvBoard(appSettings, user, societies, viewingResultEvent.location) && (
                <button
                  type="button"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent('open-tv-board', { detail: { eventId: viewingResultEvent.id } })
                    )
                  }
                  className="min-h-[40px] px-4 rounded-xl bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-xs font-bold whitespace-nowrap shrink-0 flex items-center justify-center gap-2 transition-colors"
                >
                  <i className="fas fa-tv text-[11px]"></i>
                  <span>{isIt ? 'Modalità TV' : 'TV Mode'}</span>
                </button>
              )}
              {Boolean(viewingResultEvent.is_odt_public) && (
                <button
                  type="button"
                  onClick={() => handleViewShootingOrder(viewingResultEvent)}
                  disabled={fetchingOdtId === viewingResultEvent.id}
                  className={`min-h-[40px] px-4 rounded-xl border text-xs font-bold ${t.ghostBtn} whitespace-nowrap shrink-0 flex items-center justify-center gap-2 disabled:opacity-60`}
                >
                  <i className={`fas ${fetchingOdtId === viewingResultEvent.id ? 'fa-spinner fa-spin' : 'fa-list-ol'} text-[11px]`}></i>
                  <span>{isIt ? 'Ordine di Tiro (ODT)' : 'Shooting Order'}</span>
                </button>
              )}
            </div>
          </div>

          {odtError && (
            <div className="p-3 rounded-xl border border-red-500/30 bg-red-950/20 text-red-500 text-xs flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <i className="fas fa-circle-exclamation"></i>
                <span>{odtError}</span>
              </span>
              <button type="button" onClick={() => setOdtError('')} className="font-bold px-2">
                <i className="fas fa-times"></i>
              </button>
            </div>
          )}

          <EventResultsManager
            key={viewingResultEvent.id}
            event={viewingResultEvent}
            token=""
            user={null}
            readOnly={true}
            inline={true}
            themeMode={themeMode}
            societies={societies}
            onClose={() => handleSelectEvent(null)}
          />
        </div>
      ) : (
        <>
          <div className={`flex ${isMobilePreview ? 'flex-col items-stretch' : 'flex-col sm:flex-row sm:items-end'} justify-between gap-3`}>
            <div>
              <h1 className={`text-2xl sm:text-3xl font-black tracking-tight ${t.textPrimary}`}>
                {isIt ? 'Risultati & Classifiche' : 'Results & Standings'}
              </h1>
              <p className={`text-xs sm:text-sm mt-1 ${t.textMuted}`}>
                {isIt
                  ? 'Classifiche live, ordini di tiro (ODT) e risultati ufficiali per società e disciplina.'
                  : 'Live rankings, shooting orders, and official results by club and discipline.'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onRefresh && (
                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={loading}
                  className={`w-10 h-10 rounded-xl border ${t.divider} ${t.ghostBtn} flex items-center justify-center shrink-0 disabled:opacity-50`}
                  title={isIt ? 'Aggiorna risultati' : 'Refresh results'}
                >
                  <i className={`fas fa-sync-alt text-xs ${loading ? 'fa-spin' : ''}`}></i>
                </button>
              )}

              {/* Segmented Status Switch: Tutte | In corso | Concluse */}
              <div className={`grid grid-cols-3 sm:inline-flex rounded-xl border ${t.divider} p-1 flex-1 sm:flex-initial`}>
                {(
                  [
                    { id: 'all', label: isIt ? 'Tutte' : 'All', count: resultsEvents.length },
                    { id: 'ongoing', label: isIt ? 'In corso' : 'Live', count: ongoingResultsCount },
                    { id: 'past', label: isIt ? 'Concluse' : 'Past', count: pastResultsCount },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setResultsStatus(opt.id)}
                    className={`px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap flex items-center justify-center gap-1.5 transition-colors tabular-nums ${
                      resultsStatus === opt.id
                        ? 'bg-orange-600 text-[#ffffff]'
                        : `${t.textMuted} ${t.textHover}`
                    }`}
                  >
                    <span>{opt.label}</span>
                    <span className="opacity-80">({opt.count})</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {odtError && (
            <div className="p-3 rounded-xl border border-red-500/30 bg-red-950/20 text-red-500 text-xs flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <i className="fas fa-circle-exclamation"></i>
                <span>{odtError}</span>
              </span>
              <button type="button" onClick={() => setOdtError('')} className="font-bold px-2">
                <i className="fas fa-times"></i>
              </button>
            </div>
          )}

          {/* Filter Bar */}
          <div className="space-y-2">
            <div className={`grid ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'} gap-2.5`}>
              <div className="relative min-w-0">
                <i className={`fas fa-search absolute left-3.5 top-1/2 -translate-y-1/2 text-xs ${t.textMuted}`}></i>
                <input
                  type="text"
                  value={resultsQuery}
                  onChange={(e) => setResultsQuery(e.target.value)}
                  placeholder={isIt ? 'Cerca gara, campo o codice...' : 'Search event, club, or code...'}
                  className={`w-full min-h-[42px] pl-9 pr-3 rounded-xl border text-sm outline-none focus:border-orange-500 ${t.input}`}
                />
              </div>
              <select
                value={resultsRegion}
                onChange={(e) => setResultsRegion(e.target.value)}
                className={`w-full min-h-[42px] px-3 rounded-xl border text-sm outline-none focus:border-orange-500 ${t.input}`}
              >
                <option value="ALL">{isIt ? 'Tutte le regioni' : 'All regions'}</option>
                {resultRegions.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
              <select
                value={resultsDiscipline}
                onChange={(e) => setResultsDiscipline(e.target.value)}
                className={`w-full min-h-[42px] px-3 rounded-xl border text-sm outline-none focus:border-orange-500 ${t.input}`}
              >
                <option value="ALL">{isIt ? 'Tutte le discipline' : 'All disciplines'}</option>
                {resultDisciplines.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <select
                value={resultsYear}
                onChange={(e) => setResultsYear(e.target.value)}
                className={`w-full min-h-[42px] px-3 rounded-xl border text-sm outline-none focus:border-orange-500 ${t.input}`}
              >
                <option value="ALL">{isIt ? 'Tutti gli anni' : 'All years'}</option>
                {resultYears.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>

            {hasActiveFilters && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setResultsQuery('');
                    setResultsRegion('ALL');
                    setResultsDiscipline('ALL');
                    setResultsYear('ALL');
                  }}
                  className={`text-xs font-bold ${t.accentText} hover:underline flex items-center gap-1.5`}
                >
                  <i className="fas fa-rotate-left text-[11px]"></i>
                  <span>{isIt ? 'Ripristina filtri' : 'Reset filters'}</span>
                </button>
              </div>
            )}
          </div>

          {selectedSocietyGroup ? (
            <div className="space-y-4">
              <div className={`${t.surface} border rounded-2xl p-4 sm:p-5 flex ${isMobilePreview ? 'flex-col items-stretch' : 'flex-col sm:flex-row sm:items-center'} justify-between gap-3`}>
                <div className="flex items-start gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedSocietyKey(null)}
                    className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-bold ${t.ghostBtn} whitespace-nowrap shrink-0 flex items-center gap-2`}
                  >
                    <i className="fas fa-arrow-left text-[11px]"></i>
                    <span>{isIt ? 'Tutte le regioni' : 'All regions'}</span>
                  </button>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className={`text-base sm:text-lg font-black tracking-tight ${t.textPrimary}`}>
                        {selectedSocietyGroup.name}
                      </h2>
                      {selectedSocietyGroup.isPro && <ProBadge size="xs" />}
                    </div>
                    <div className={`text-xs mt-1 ${t.textMuted} flex flex-wrap items-center gap-x-2 gap-y-1`}>
                      <span className="inline-flex items-center gap-1">
                        <i className="fas fa-map-marker-alt text-[10px] text-orange-500"></i>
                        <span>{selectedSocietyGroup.region}</span>
                      </span>
                      {selectedSocietyGroup.code && (
                        <>
                          <span>·</span>
                          <span className="tabular-nums">{selectedSocietyGroup.code}</span>
                        </>
                      )}
                      <span>·</span>
                      <span className="tabular-nums font-semibold">
                        {selectedSocietyGroup.events.length}{' '}
                        {selectedSocietyGroup.events.length === 1
                          ? isIt
                            ? 'gara'
                            : 'event'
                          : isIt
                            ? 'gare'
                            : 'events'}
                      </span>
                      {renderSponsorBadge(selectedSocietyGroup)}
                    </div>
                  </div>
                </div>
              </div>

              <div className={`${t.surface} border rounded-2xl divide-y ${t.divider} overflow-hidden`}>
                {selectedSocietyGroup.events.map((ev) => {
                  const ongoing = isResultOngoing(ev);
                  const isValidated = ev.status === 'validated';
                  return (
                    <div
                      key={ev.id}
                      className={`p-4 flex ${isMobilePreview ? 'flex-col items-stretch' : 'flex-col sm:flex-row sm:items-center'} justify-between gap-3 ${t.rowHover} transition-colors`}
                    >
                      <div className="min-w-0">
                        <div className={`text-[11px] font-bold uppercase tracking-wider mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 ${ongoing ? t.accentText : t.textMuted}`}>
                          <span>
                            {ongoing
                              ? isIt
                                ? 'In corso · LIVE'
                                : 'Ongoing · LIVE'
                              : isValidated
                                ? isIt
                                  ? 'Conclusa · Validata'
                                  : 'Concluded · Validated'
                                : isIt
                                  ? 'Conclusa'
                                  : 'Concluded'}
                          </span>
                          <span className={t.textMuted}>·</span>
                          <span className={t.textSecondary}>{getDisciplineAcronym(ev.discipline)}</span>
                          <span className={t.textMuted}>·</span>
                          <span className={`tabular-nums ${t.textSecondary}`}>
                            {ev.targets} {isIt ? 'pt' : 'tgts'}
                          </span>
                        </div>

                        <div className={`text-sm font-bold ${t.textPrimary}`}>{ev.name}</div>

                        <div className={`text-xs mt-1 ${t.textMuted} flex flex-wrap items-center gap-x-2 gap-y-1`}>
                          <span>{formatDateRange(ev.start_date, ev.end_date, language)}</span>
                        </div>
                      </div>

                      <div className={`flex flex-wrap items-center gap-2 shrink-0 ${isMobilePreview ? 'justify-between pt-1' : ''}`}>
                        <span className={`text-xs font-semibold tabular-nums ${t.textSecondary} mr-1`}>
                          {Number((ev as any).result_count || 0)} {isIt ? 'ris.' : 'res.'}
                        </span>

                        {Boolean(ev.is_odt_public) && (
                          <button
                            type="button"
                            onClick={() => handleViewShootingOrder(ev)}
                            disabled={fetchingOdtId === ev.id}
                            className={`min-h-[38px] px-3 rounded-lg border text-xs font-bold ${t.ghostBtn} whitespace-nowrap flex items-center gap-1.5 disabled:opacity-60`}
                          >
                            <i className={`fas ${fetchingOdtId === ev.id ? 'fa-spinner fa-spin' : 'fa-list-ol'} text-[11px]`}></i>
                            <span>ODT</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleSelectEvent(ev)}
                          className={`min-h-[38px] px-3.5 rounded-lg text-xs font-bold ${t.accentBg} whitespace-nowrap flex items-center gap-1.5`}
                        >
                          <i className="fas fa-trophy text-[11px]"></i>
                          <span>{isIt ? 'Classifica' : 'Standings'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : groupedByRegion.length > 0 ? (
            <div className={`grid ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'} gap-4`}>
              {groupedByRegion.map((group) => (
                <div
                  key={group.region}
                  className={`${t.surface} border rounded-2xl overflow-hidden flex flex-col shadow-sm`}
                >
                  <div className={`${t.surfaceSubtle} border-b ${t.divider} px-4 py-3.5 flex items-center justify-between gap-2`}>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-orange-600/15 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
                        <i className="fas fa-map-marker-alt text-xs"></i>
                      </div>
                      <div className="min-w-0">
                        <h2 className={`text-sm font-black uppercase tracking-wide truncate ${t.textPrimary}`}>
                          {group.region}
                        </h2>
                        <p className={`text-[11px] font-medium tabular-nums ${t.textMuted}`}>
                          {group.clubs.length}{' '}
                          {isIt ? (group.clubs.length === 1 ? 'società' : 'società') : group.clubs.length === 1 ? 'club' : 'clubs'}
                          {' · '}
                          {group.eventsCount}{' '}
                          {isIt ? (group.eventsCount === 1 ? 'gara' : 'gare') : group.eventsCount === 1 ? 'event' : 'events'}
                        </p>
                      </div>
                    </div>
                    {group.liveCount > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-orange-600/15 border border-orange-500/30 text-[10px] font-black uppercase tracking-wider text-[#c2410c] dark:text-[#fb923c] shrink-0">
                        LIVE · {group.liveCount}
                      </span>
                    )}
                  </div>

                  <div className={`divide-y ${t.divider} flex-1`}>
                    {group.clubs.map((club) => (
                      <button
                        key={club.key}
                        type="button"
                        onClick={() => {
                          setSelectedSocietyKey(club.key);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 ${t.rowHover} transition-colors group`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={`text-xs sm:text-sm font-bold truncate ${t.textPrimary}`}>
                              {club.name}
                            </span>
                            {club.isPro && <ProBadge size="xs" />}
                          </div>
                          <div className={`text-[11px] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 ${t.textMuted}`}>
                            {club.code && <span className="tabular-nums font-medium">{club.code}</span>}
                            {club.liveCount > 0 && (
                              <span className={`font-bold ${t.accentText}`}>
                                {club.liveCount} live
                              </span>
                            )}
                            {club.isPro && club.sponsorLogo && (
                              <img
                                src={club.sponsorLogo}
                                alt={club.sponsorName || 'Sponsor'}
                                className="h-4 w-auto max-w-[54px] object-contain rounded bg-[#ffffff] px-0.5 border border-amber-300/40"
                              />
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold tabular-nums ${t.badgeMuted}`}>
                            {club.events.length}{' '}
                            {isIt ? (club.events.length === 1 ? 'gara' : 'gare') : club.events.length === 1 ? 'ev.' : 'ev.'}
                          </span>
                          <i className={`fas fa-chevron-right text-[10px] ${t.textMuted} group-hover:translate-x-0.5 transition-transform`}></i>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className={`${t.surface} border rounded-2xl p-8 text-center text-sm ${t.textMuted}`}>
              {loading
                ? isIt
                  ? 'Caricamento classifiche...'
                  : 'Loading standings...'
                : isIt
                  ? 'Nessuna classifica trovata per i filtri selezionati.'
                  : 'No standings found for the selected filters.'}
            </div>
          )}
        </>
      )}

      {orderPreviewEvent && (
        <ShootingOrderPreview
          event={orderPreviewEvent}
          squads={orderPreviewSquads}
          onClose={() => {
            setOrderPreviewEvent(null);
            setOrderPreviewSquads([]);
          }}
          squadNumberMap={new Map(orderPreviewSquads.map((sq) => [sq.id, sq.squad_number]))}
        />
      )}
    </section>
  );
};

export default ShowcaseResultsSection;
