import React, { useMemo, useState } from 'react';
import { SocietyEvent, getDisciplineAcronym } from '../../types';
import heroClayRange from '../../src/assets/images/hero_clay_range_1797793548420.jpg';
import bentoShootersField from '../../src/assets/images/bento_shooters_field_1797793549919.jpg';
import bentoClayScoreboard from '../../src/assets/images/bento_clay_scoreboard_1797793546871.jpg';

type ShowcaseSection = 'home' | 'results' | 'events' | 'societies' | 'clubs';
type ViewportMode = 'desktop' | 'mobile';
type AuthRole = 'shooter' | 'society';
type AuthModalTab = 'login' | 'activate' | 'register' | 'claim';

interface PublicSocietyRecord {
  id?: number | string;
  name?: string;
  code?: string;
  city?: string;
  region?: string;
  address?: string;
  zip?: string;
  disciplines?: string | string[];
  opening_hours?: string;
  website?: string;
  google_maps_link?: string;
  logo?: string;
}

interface PublicShowcasePreviewProps {
  events: SocietyEvent[];
  societies: PublicSocietyRecord[];
  totalResultsCount: number;
  onExit: () => void;
  onOpenRealPortal?: () => void;
}

const EXCLUDED_SOCIETY_TOKENS = new Set([
  'INTERNATIONAL SHOOTERS',
  'CACCIATORI',
  'CACCIATORE',
  'NESSUNA',
  'ALTRO',
]);

const normalizeRegionLabel = (value?: string | null): string => {
  const cleaned = String(value || '').trim();
  if (!cleaned) return '';
  return cleaned
    .toLowerCase()
    .split(/\s+/)
    .map((word) => {
      if (word === 'd' || word === 'di' || word === 'del' || word === 'della' || word === 'e') {
        return word;
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
};

const parseDisciplines = (raw?: string | string[]): string[] => {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((d) => String(d || '').trim()).filter(Boolean);
  }
  const str = String(raw).trim();
  if (!str) return [];
  if (str.startsWith('[')) {
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) {
        return parsed.map((d) => String(d || '').trim()).filter(Boolean);
      }
    } catch {
      // fall through to delimiter split
    }
  }
  return str
    .split(/[,;|/]+/)
    .map((d) => d.trim())
    .filter(Boolean);
};

const formatDateLong = (iso?: string): string => {
  if (!iso) return 'Data da definire';
  const d = new Date(iso.includes('T') ? iso : `${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('it-IT', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const formatDateParts = (iso?: string): { day: string; month: string; year: string } => {
  if (!iso) return { day: '--', month: '---', year: '----' };
  const d = new Date(iso.includes('T') ? iso : `${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return { day: '--', month: '---', year: '----' };
  return {
    day: d.toLocaleDateString('it-IT', { day: '2-digit' }),
    month: d.toLocaleDateString('it-IT', { month: 'short' }).replace('.', '').toUpperCase(),
    year: String(d.getFullYear()),
  };
};

const formatDateRange = (start?: string, end?: string): string => {
  if (!start) return 'Data da definire';
  const startLabel = formatDateLong(start);
  if (!end || end.split('T')[0] === start.split('T')[0]) return startLabel;
  return `${startLabel} – ${formatDateLong(end)}`;
};

const toSafeExternalUrl = (raw?: string): string | null => {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) return `https://${trimmed}`;
  return null;
};

const getEventYear = (ev: SocietyEvent): string => {
  if (!ev.start_date) return '';
  return ev.start_date.slice(0, 4);
};

const getTodayKey = (): string => new Date().toISOString().slice(0, 10);

export const PublicShowcasePreview: React.FC<PublicShowcasePreviewProps> = ({
  events,
  societies,
  totalResultsCount,
  onExit,
  onOpenRealPortal,
}) => {
  const [section, setSection] = useState<ShowcaseSection>('home');
  const [viewport, setViewport] = useState<ViewportMode>('desktop');
  const [isDark, setIsDark] = useState(false);

  // Filters: Risultati Live
  const [resSearch, setResSearch] = useState('');
  const [resDiscipline, setResDiscipline] = useState('');
  const [resRegion, setResRegion] = useState('');
  const [resYear, setResYear] = useState('');

  // Filters: Calendario Gare
  const [evScope, setEvScope] = useState<'upcoming' | 'all' | 'past'>('upcoming');
  const [evSearch, setEvSearch] = useState('');
  const [evDiscipline, setEvDiscipline] = useState('');
  const [evRegion, setEvRegion] = useState('');

  // Filters: Società TAV
  const [socSearch, setSocSearch] = useState('');
  const [socRegion, setSocRegion] = useState('');
  const [previewClubKey, setPreviewClubKey] = useState('');

  // Drawers / Mock Modals
  const [selectedEvent, setSelectedEvent] = useState<SocietyEvent | null>(null);
  const [selectedSociety, setSelectedSociety] = useState<PublicSocietyRecord | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authRole, setAuthRole] = useState<AuthRole>('shooter');
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>('login');
  const [authModalContext, setAuthModalContext] = useState<string>('');
  const [authMockSubmitted, setAuthMockSubmitted] = useState(false);

  // Strict PII sanitization: only keep public-safe society fields
  const publicSocieties = useMemo(() => {
    return (societies || [])
      .filter((s) => {
        const name = String(s?.name || '').trim();
        if (!name) return false;
        if (EXCLUDED_SOCIETY_TOKENS.has(name.toUpperCase())) return false;
        return true;
      })
      .map((s) => ({
        id: s.id,
        name: String(s.name || '').trim(),
        code: String(s.code || '').trim(),
        city: String(s.city || '').trim(),
        region: normalizeRegionLabel(s.region),
        address: String(s.address || '').trim(),
        zip: String(s.zip || '').trim(),
        disciplines: parseDisciplines(s.disciplines),
        opening_hours: String(s.opening_hours || '').trim(),
        website: toSafeExternalUrl(s.website) || undefined,
        google_maps_link: toSafeExternalUrl(s.google_maps_link) || undefined,
        logo: s.logo ? String(s.logo) : undefined,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'it'));
  }, [societies]);

  const publicRegions = useMemo(() => {
    const set = new Set<string>();
    publicSocieties.forEach((s) => {
      if (s.region) set.add(s.region);
    });
    events.forEach((ev) => {
      const r = normalizeRegionLabel(ev.region);
      if (r) set.add(r);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'it'));
  }, [publicSocieties, events]);

  const eventDisciplines = useMemo(() => {
    const set = new Set<string>();
    events.forEach((ev) => {
      const d = getDisciplineAcronym(ev.discipline);
      if (d) set.add(d);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'it'));
  }, [events]);

  const eventYears = useMemo(() => {
    const set = new Set<string>();
    events.forEach((ev) => {
      const y = getEventYear(ev);
      if (y) set.add(y);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [events]);

  const todayKey = getTodayKey();

  const sortedEvents = useMemo(() => {
    return [...events].sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''));
  }, [events]);

  const hasExplicitPublicEvents = useMemo(() => events.some((ev) => ev.is_public), [events]);

  const upcomingEvents = useMemo(() => {
    const future = events
      .filter((ev) => (ev.end_date || ev.start_date || '').slice(0, 10) >= todayKey)
      .sort((a, b) => (a.start_date || '').localeCompare(b.start_date || ''));
    if (future.length > 0) return future;
    // Fallback preview if all seeded events are in the past
    return sortedEvents.slice(0, 6);
  }, [events, sortedEvents, todayKey]);

  const eventsWithResults = useMemo(() => {
    const withRes = sortedEvents.filter((ev) => Number(ev.result_count || 0) > 0);
    return withRes.length > 0 ? withRes : sortedEvents;
  }, [sortedEvents]);

  const filteredResultsEvents = useMemo(() => {
    const q = resSearch.trim().toLowerCase();
    return eventsWithResults.filter((ev) => {
      if (q) {
        const hay = `${ev.name} ${ev.location || ''} ${ev.region || ''} ${ev.discipline || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (resDiscipline && getDisciplineAcronym(ev.discipline) !== resDiscipline) return false;
      if (resRegion && normalizeRegionLabel(ev.region) !== resRegion) return false;
      if (resYear && getEventYear(ev) !== resYear) return false;
      return true;
    });
  }, [eventsWithResults, resSearch, resDiscipline, resRegion, resYear]);

  const filteredCalendarEvents = useMemo(() => {
    const q = evSearch.trim().toLowerCase();
    const base = events.filter((ev) => {
      const endKey = (ev.end_date || ev.start_date || '').slice(0, 10);
      if (evScope === 'upcoming' && endKey && endKey < todayKey) return false;
      if (evScope === 'past' && endKey && endKey >= todayKey) return false;
      if (q) {
        const hay = `${ev.name} ${ev.location || ''} ${ev.region || ''} ${ev.discipline || ''} ${ev.type || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (evDiscipline && getDisciplineAcronym(ev.discipline) !== evDiscipline) return false;
      if (evRegion && normalizeRegionLabel(ev.region) !== evRegion) return false;
      return true;
    });
    return base.sort((a, b) =>
      evScope === 'upcoming'
        ? (a.start_date || '').localeCompare(b.start_date || '')
        : (b.start_date || '').localeCompare(a.start_date || '')
    );
  }, [events, evScope, evSearch, evDiscipline, evRegion, todayKey]);

  const filteredSocieties = useMemo(() => {
    const q = socSearch.trim().toLowerCase();
    return publicSocieties.filter((s) => {
      if (socRegion && s.region !== socRegion) return false;
      if (q) {
        const hay = `${s.name} ${s.code} ${s.city} ${s.region} ${s.disciplines.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [publicSocieties, socSearch, socRegion]);

  const societyRelatedEvents = useMemo(() => {
    if (!selectedSociety) return [];
    const nameLower = String(selectedSociety.name || '').trim().toLowerCase();
    const codeLower = String(selectedSociety.code || '').trim().toLowerCase();
    return sortedEvents
      .filter((ev) => {
        const evLoc = String(ev.location || '').trim().toLowerCase();
        const evCode = String(ev.society_code || '').trim().toLowerCase();
        return (codeLower && evCode === codeLower) || (nameLower && evLoc.includes(nameLower));
      })
      .slice(0, 6);
  }, [selectedSociety, sortedEvents]);

  const totalDisplayedResults = useMemo(() => {
    if (totalResultsCount > 0) return totalResultsCount;
    return events.reduce((acc, ev) => acc + Number(ev.result_count || 0), 0);
  }, [totalResultsCount, events]);

  const openAuthMock = (
    tab: AuthModalTab = 'login',
    context = '',
    role: AuthRole = 'shooter'
  ) => {
    setAuthRole(role);
    setAuthModalTab(tab);
    setAuthModalContext(context);
    setAuthMockSubmitted(false);
    setAuthModalOpen(true);
  };

  const featuredClub = useMemo(() => {
    if (publicSocieties.length === 0) return null;
    if (previewClubKey) {
      const found = publicSocieties.find((s) => `${s.id || s.name}-${s.code}` === previewClubKey);
      if (found) return found;
    }
    return (
      publicSocieties.find((s) => s.opening_hours || s.disciplines.length > 0 || s.google_maps_link) ||
      publicSocieties[0]
    );
  }, [publicSocieties, previewClubKey]);

  const featuredClubEvents = useMemo(() => {
    if (!featuredClub) return [];
    const nameLower = featuredClub.name.toLowerCase();
    const codeLower = featuredClub.code.toLowerCase();
    return sortedEvents
      .filter((ev) => {
        const evLoc = String(ev.location || '').trim().toLowerCase();
        const evCode = String(ev.society_code || '').trim().toLowerCase();
        return (codeLower && evCode === codeLower) || (nameLower && evLoc.includes(nameLower));
      })
      .slice(0, 4);
  }, [featuredClub, sortedEvents]);

  const navigateSection = (next: ShowcaseSection) => {
    setSection(next);
    const el = document.getElementById('showcase-scroll-top');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Theme tokens immune to global html.light-theme !important slate overrides
  const theme = {
    canvas: isDark ? 'bg-neutral-950 text-neutral-100' : 'bg-stone-50 text-neutral-900',
    surface: isDark ? 'bg-neutral-900' : 'bg-[#ffffff]',
    surfaceAlt: isDark ? 'bg-neutral-900/70' : 'bg-stone-100',
    border: isDark ? 'border-neutral-800' : 'border-stone-200',
    borderStrong: isDark ? 'border-neutral-700' : 'border-stone-300',
    textPrimary: isDark ? 'text-[#ffffff]' : 'text-neutral-900',
    textSecondary: isDark ? 'text-neutral-300' : 'text-neutral-700',
    textMuted: isDark ? 'text-neutral-400' : 'text-neutral-500',
    textHover: isDark ? 'hover:text-[#ffffff]' : 'hover:text-neutral-900',
    navBg: isDark ? 'bg-neutral-950/95' : 'bg-stone-50/95',
    inputBg: isDark
      ? 'bg-neutral-900 border-neutral-800 text-[#ffffff] placeholder:text-neutral-500'
      : 'bg-[#ffffff] border-stone-300 text-neutral-900 placeholder:text-neutral-400',
    accentText: isDark ? 'text-[#fb923c]' : 'text-[#c2410c]',
    rowHover: isDark ? 'hover:bg-neutral-900/80' : 'hover:bg-stone-100/80',
  };

  const navItems: { id: ShowcaseSection; label: string }[] = [
    { id: 'home', label: 'Vetrina' },
    { id: 'results', label: 'Risultati Live' },
    { id: 'events', label: 'Gare' },
    { id: 'societies', label: 'Società' },
    { id: 'clubs', label: 'Per le Società' },
  ];

  const isMobileFrame = viewport === 'mobile';

  return (
    <div className="fixed inset-0 z-[1400] flex flex-col bg-neutral-900 overflow-hidden">
      {/* Admin-only Inspection Chrome */}
      <div className="shrink-0 h-14 px-3 sm:px-5 bg-neutral-950 border-b border-neutral-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onExit}
            className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-[#ffffff] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <i className="fas fa-arrow-left text-[11px]"></i>
            <span>Torna alla Console</span>
          </button>
          <div className="min-w-0 hidden sm:block">
            <div className="text-xs font-semibold text-[#ffffff] truncate">
              Anteprima Vetrina Pubblica
            </div>
            <div className="text-[11px] text-neutral-400 truncate">
              Solo visibile in Console Admin · Nessuna modifica attiva sul sito pubblico
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden md:flex items-center border border-neutral-800 rounded-lg p-0.5 bg-neutral-900">
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                viewport === 'desktop'
                  ? 'bg-neutral-700 text-[#ffffff]'
                  : 'text-neutral-400 hover:text-[#ffffff]'
              }`}
            >
              <i className="fas fa-desktop text-[10px]"></i>
              <span>Desktop</span>
            </button>
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                viewport === 'mobile'
                  ? 'bg-neutral-700 text-[#ffffff]'
                  : 'text-neutral-400 hover:text-[#ffffff]'
              }`}
            >
              <i className="fas fa-mobile-alt text-[10px]"></i>
              <span>Mobile</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsDark((prev) => !prev)}
            className="px-2.5 py-1.5 rounded-lg border border-neutral-800 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
            aria-label="Cambia tema anteprima"
          >
            <i className={`fas ${isDark ? 'fa-sun' : 'fa-moon'} text-[11px]`}></i>
            <span className="hidden sm:inline">{isDark ? 'Chiaro' : 'Scuro'}</span>
          </button>
        </div>
      </div>

      {/* Scrollable Preview Viewport */}
      <div
        className={`flex-1 overflow-y-auto ${
          isMobileFrame ? 'py-6 px-3 bg-neutral-800 flex justify-center' : ''
        }`}
      >
        <div
          className={`${theme.canvas} transition-colors duration-200 ${
            isMobileFrame
              ? 'w-full max-w-[390px] min-h-full rounded-[28px] border-[6px] border-neutral-950 shadow-2xl overflow-hidden self-start'
              : 'w-full min-h-full'
          }`}
        >
          <div id="showcase-scroll-top" />

          {/* Public Top Navigation (3-zone contract) */}
          <header
            className={`sticky top-0 z-30 border-b ${theme.border} ${theme.navBg} backdrop-blur-md`}
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
              {/* Zone 1: Brand Wordmark */}
              <button
                type="button"
                onClick={() => navigateSection('home')}
                className="flex items-center gap-2.5 shrink-0 whitespace-nowrap"
              >
                <span className="w-7 h-7 rounded-md bg-orange-600 flex items-center justify-center shrink-0">
                  <i className="fas fa-bullseye text-[#ffffff] text-xs"></i>
                </span>
                <span className={`text-sm font-extrabold tracking-tight ${theme.textPrimary}`}>
                  Clay <span className={theme.accentText}>Performance</span>
                </span>
              </button>

              {/* Zone 2: Single-line navigation links */}
              {!isMobileFrame && (
                <nav className="hidden md:flex items-center gap-7" aria-label="Navigazione vetrina">
                  {navItems.map((item) => {
                    const active = section === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigateSection(item.id)}
                        className={`relative py-5 text-xs font-semibold tracking-wide transition-colors whitespace-nowrap shrink-0 ${
                          active ? theme.textPrimary : `${theme.textMuted} ${theme.textHover}`
                        }`}
                      >
                        {item.label}
                        {active && (
                          <span className="absolute inset-x-0 bottom-0 h-0.5 bg-orange-600" />
                        )}
                      </button>
                    );
                  })}
                </nav>
              )}

              {/* Zone 3: Split Access Actions (Società vs Tiratore) */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    openAuthMock(
                      'login',
                      'Accesso riservato ai gestori delle Società TAV',
                      'society'
                    )
                  }
                  className={`px-3 py-2 rounded-lg border ${theme.borderStrong} ${theme.surface} ${theme.textPrimary} hover:border-orange-500 text-xs font-semibold transition-colors whitespace-nowrap shrink-0`}
                >
                  {isMobileFrame ? 'Società' : 'Area Società'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openAuthMock('login', 'Accesso all’Area Personale del Tiratore', 'shooter')
                  }
                  className="px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                >
                  {isMobileFrame ? 'Tiratore' : 'Area Tiratore'}
                </button>
              </div>
            </div>

            {/* Compact horizontal switcher on mobile or mobile frame */}
            <div
              className={`${
                isMobileFrame ? 'flex' : 'flex md:hidden'
              } items-center gap-1 px-3 pb-2 overflow-x-auto`}
            >
              {navItems.map((item) => {
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateSection(item.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? `${theme.surface} ${theme.textPrimary} border ${theme.borderStrong}`
                        : theme.textMuted
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </header>

          {/* ======================== SECTION: HOME / VETRINA ======================== */}
          {section === 'home' && (
            <div>
              {/* Full-Bleed Hero Banner */}
              <section className="relative bg-neutral-900 overflow-hidden">
                <div
                  className={`relative w-full ${
                    isMobileFrame ? 'min-h-[460px]' : 'min-h-[520px] lg:min-h-[580px]'
                  } flex items-end`}
                >
                  <img
                    src={heroClayRange}
                    alt="Campo italiano di tiro a volo al tramonto con piattello arancione in volo"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover object-center"
                  />
                  {/* Smooth multi-stop dark scrim for crisp readability */}
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(12,12,12,0.18) 0%, rgba(12,12,12,0.42) 48%, rgba(12,12,12,0.88) 100%)',
                    }}
                  />

                  <div className="relative z-10 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-28 pb-12 sm:pb-16">
                    <div className="max-w-2xl">
                      <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#fdba74] mb-3">
                        Tiro a Volo Italiano · Accesso Libero
                      </p>
                      <h1
                        className="font-extrabold tracking-tight text-[#ffffff] leading-[1.06]"
                        style={{ fontSize: isMobileFrame ? '2rem' : 'clamp(2.25rem, 4.4vw, 3.75rem)' }}
                      >
                        Tutto il tiro a volo in un unico posto.
                      </h1>
                      <p className="mt-4 text-sm sm:text-base text-neutral-200 leading-relaxed max-w-xl">
                        Classifiche live, calendario gare e schede dei campi TAV aperti a tutti.
                        Per i tiratori lo spazio personale con diario, cartucce e statistiche resta
                        sempre gratuito.
                      </p>

                      <div className="mt-7 flex flex-wrap items-center gap-3 sm:gap-5">
                        <button
                          type="button"
                          onClick={() => navigateSection('results')}
                          className="px-5 py-3 rounded-lg bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 flex items-center gap-2"
                        >
                          <span>Esplora risultati e gare</span>
                          <i className="fas fa-arrow-right text-[11px]"></i>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openAuthMock(
                              'activate',
                              'Sei già in archivio? Attiva il tuo profilo gratuito'
                            )
                          }
                          className="text-xs sm:text-sm font-semibold text-[#ffffff] underline underline-offset-4 decoration-[#fb923c] hover:text-[#fed7aa] transition-colors whitespace-nowrap shrink-0"
                        >
                          Attiva profilo gratuito
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* Quiet Architectural Live Metrics Strip */}
              <section className={`border-b ${theme.border} ${theme.surface}`}>
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                  <div
                    className={`grid ${
                      isMobileFrame ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4'
                    } divide-y lg:divide-y-0 lg:divide-x ${theme.border}`}
                  >
                    <div className="py-6 sm:py-8 pr-4">
                      <div className={`text-2xl sm:text-3xl font-extrabold tabular-nums ${theme.textPrimary}`}>
                        {publicSocieties.length.toLocaleString('it-IT')}
                      </div>
                      <div className={`text-xs mt-1 ${theme.textMuted}`}>Società TAV censite</div>
                    </div>
                    <div className={`py-6 sm:py-8 ${isMobileFrame ? 'pl-4' : 'lg:px-8'}`}>
                      <div className={`text-2xl sm:text-3xl font-extrabold tabular-nums ${theme.textPrimary}`}>
                        {events.length.toLocaleString('it-IT')}
                      </div>
                      <div className={`text-xs mt-1 ${theme.textMuted}`}>Gare in calendario</div>
                    </div>
                    <div className={`py-6 sm:py-8 pr-4 ${isMobileFrame ? '' : 'lg:px-8'}`}>
                      <div className={`text-2xl sm:text-3xl font-extrabold tabular-nums ${theme.textPrimary}`}>
                        {totalDisplayedResults.toLocaleString('it-IT')}
                      </div>
                      <div className={`text-xs mt-1 ${theme.textMuted}`}>Risultati archiviati</div>
                    </div>
                    <div className={`py-6 sm:py-8 ${isMobileFrame ? 'pl-4' : 'lg:pl-8'}`}>
                      <div className={`text-2xl sm:text-3xl font-extrabold tabular-nums ${theme.textPrimary}`}>
                        {publicRegions.length.toLocaleString('it-IT')}
                      </div>
                      <div className={`text-xs mt-1 ${theme.textMuted}`}>Regioni coperte</div>
                    </div>
                  </div>
                </div>
              </section>

              {/* Asymmetric Bento Capabilities */}
              <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
                  <div>
                    <p className={`text-[11px] font-bold uppercase tracking-[0.18em] ${theme.accentText}`}>
                      Come funziona
                    </p>
                    <h2 className={`text-2xl sm:text-3xl font-extrabold tracking-tight mt-2 ${theme.textPrimary}`}>
                      Aperto a chi guarda. Completo per chi spara.
                    </h2>
                  </div>
                  <p className={`text-sm max-w-md ${theme.textMuted}`}>
                    Consulta subito gare, campi e classifiche senza registrarti. Accedi quando vuoi
                    salvare serie, cartucce e progressi.
                  </p>
                </div>

                <div className={`grid gap-5 ${isMobileFrame ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'}`}>
                  {/* Large Feature Photo Card */}
                  <div
                    className={`relative rounded-xl overflow-hidden bg-neutral-900 min-h-[340px] ${
                      isMobileFrame ? '' : 'lg:col-span-7 lg:min-h-[420px]'
                    } flex flex-col justify-end p-6 sm:p-8`}
                  >
                    <img
                      src={bentoShootersField}
                      alt="Tiratori in pedana su un campo di tiro a volo immerso nelle colline italiane"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover object-center"
                    />
                    <div
                      className="absolute inset-0"
                      style={{
                        background:
                          'linear-gradient(180deg, rgba(12,12,12,0.08) 0%, rgba(12,12,12,0.52) 55%, rgba(12,12,12,0.92) 100%)',
                      }}
                    />
                    <div className="relative z-10 max-w-lg">
                      <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#fdba74]">
                        01 · Per i tiratori · Sempre gratuito
                      </span>
                      <h3 className="text-xl sm:text-2xl font-extrabold text-[#ffffff] mt-2 leading-tight">
                        Il tuo diario di tiro, le cartucce e le statistiche in tasca.
                      </h3>
                      <p className="text-xs sm:text-sm text-neutral-200 mt-2.5 leading-relaxed">
                        Tieni traccia di ogni serie, gestisci il magazzino munizioni, iscriviti alle
                        gare in un clic e confronta la stagione per disciplina.
                      </p>
                      <button
                        type="button"
                        onClick={() => openAuthMock('register', 'Crea il tuo profilo gratuito da tiratore')}
                        className="mt-5 px-4 py-2.5 rounded-lg bg-[#ffffff] hover:bg-stone-100 text-neutral-900 text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                      >
                        Richiedi accesso gratuito
                      </button>
                    </div>
                  </div>

                  {/* Right Stacked Editorial Column */}
                  <div className={`grid gap-5 ${isMobileFrame ? '' : 'lg:col-span-5'}`}>
                    <div className={`rounded-xl border ${theme.border} ${theme.surface} p-6 flex flex-col justify-between`}>
                      <div>
                        <span className={`text-[11px] font-bold uppercase tracking-[0.16em] ${theme.accentText}`}>
                          02 · Aperto a tutti
                        </span>
                        <h3 className={`text-lg font-bold mt-2 ${theme.textPrimary}`}>
                          Portale Risultati Live
                        </h3>
                        <p className={`text-xs sm:text-sm mt-1.5 leading-relaxed ${theme.textMuted}`}>
                          Classifiche di gara, categorie, qualifiche e podi consultabili dal campo o
                          da casa con link pubblico immediato.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigateSection('results')}
                        className={`mt-4 self-start text-xs font-bold ${theme.accentText} hover:underline underline-offset-4 flex items-center gap-1.5`}
                      >
                        <span>Apri risultati live</span>
                        <i className="fas fa-arrow-right text-[10px]"></i>
                      </button>
                    </div>

                    <div className={`rounded-xl border ${theme.border} ${theme.surface} p-6 flex flex-col justify-between`}>
                      <div>
                        <span className={`text-[11px] font-bold uppercase tracking-[0.16em] ${theme.accentText}`}>
                          03 · Aperto a tutti
                        </span>
                        <h3 className={`text-lg font-bold mt-2 ${theme.textPrimary}`}>
                          Calendario Gare &amp; Società TAV
                        </h3>
                        <p className={`text-xs sm:text-sm mt-1.5 leading-relaxed ${theme.textMuted}`}>
                          Filtra gli appuntamenti per regione e disciplina oppure cerca il campo più
                          vicino con orari, discipline e indicazioni.
                        </p>
                      </div>
                      <div className="mt-4 flex flex-wrap items-center gap-5">
                        <button
                          type="button"
                          onClick={() => navigateSection('events')}
                          className={`text-xs font-bold ${theme.accentText} hover:underline underline-offset-4`}
                        >
                          Vedi gare
                        </button>
                        <button
                          type="button"
                          onClick={() => navigateSection('societies')}
                          className={`text-xs font-bold ${theme.textSecondary} hover:underline underline-offset-4`}
                        >
                          Esplora società
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* Live Upcoming Events Ledger */}
              <section className={`border-t ${theme.border} ${theme.surface}`}>
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-8">
                    <div>
                      <p className={`text-[11px] font-bold uppercase tracking-[0.18em] ${theme.accentText}`}>
                        Dal database reale
                      </p>
                      <h2 className={`text-xl sm:text-2xl font-extrabold tracking-tight mt-1.5 ${theme.textPrimary}`}>
                        Gare in evidenza
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigateSection('events')}
                      className={`self-start sm:self-auto text-xs font-bold ${theme.accentText} hover:underline underline-offset-4 whitespace-nowrap shrink-0`}
                    >
                      Tutto il calendario ({events.length}) →
                    </button>
                  </div>

                  {upcomingEvents.length === 0 ? (
                    <div className={`py-10 text-sm ${theme.textMuted}`}>
                      Nessuna gara presente al momento nel database.
                    </div>
                  ) : (
                    <div className={`divide-y ${theme.border} border-t border-b ${theme.border}`}>
                      {upcomingEvents.slice(0, 5).map((ev) => {
                        const dateParts = formatDateParts(ev.start_date);
                        const disc = getDisciplineAcronym(ev.discipline);
                        return (
                          <div
                            key={ev.id}
                            className={`py-4 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${theme.rowHover} px-2 -mx-2 rounded-lg transition-colors`}
                          >
                            <div className="flex items-start gap-4 min-w-0">
                              <div className={`w-12 shrink-0 text-center tabular-nums`}>
                                <div className={`text-lg font-extrabold leading-none ${theme.textPrimary}`}>
                                  {dateParts.day}
                                </div>
                                <div className={`text-[11px] font-bold mt-1 ${theme.accentText}`}>
                                  {dateParts.month}
                                </div>
                              </div>
                              <div className="min-w-0">
                                <h3 className={`text-sm sm:text-base font-bold truncate ${theme.textPrimary}`}>
                                  {ev.name}
                                </h3>
                                <p className={`text-xs mt-1 ${theme.textMuted} flex flex-wrap items-center gap-x-2 gap-y-0.5`}>
                                  <span>{ev.location || 'Campo da definire'}</span>
                                  {ev.region && <span>· {normalizeRegionLabel(ev.region)}</span>}
                                  {disc && <span>· {disc}</span>}
                                  {ev.targets ? <span className="tabular-nums">· {ev.targets} piattelli</span> : null}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-3 pl-16 sm:pl-0 shrink-0">
                              <button
                                type="button"
                                onClick={() => setSelectedEvent(ev)}
                                className={`text-xs font-semibold ${theme.textSecondary} hover:underline underline-offset-4 whitespace-nowrap shrink-0`}
                              >
                                Dettagli
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  openAuthMock(
                                    'login',
                                    `Accedi o attiva il profilo per iscriverti a "${ev.name}"`
                                  )
                                }
                                className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                              >
                                Iscriviti
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>

              {/* Editorial Split: Public vs Private (Privacy Trust Anchor) */}
              <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
                <div className={`grid gap-8 items-center ${isMobileFrame ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'}`}>
                  <div className={isMobileFrame ? '' : 'lg:col-span-5'}>
                    <div className="relative rounded-xl overflow-hidden aspect-[4/3] bg-neutral-900">
                      <img
                        src={bentoClayScoreboard}
                        alt="Piattelli arancioni e cartucce verdi appoggiati sul bancone in legno di una pedana"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>

                  <div className={isMobileFrame ? '' : 'lg:col-span-7'}>
                    <p className={`text-[11px] font-bold uppercase tracking-[0.18em] ${theme.accentText}`}>
                      Trasparenza &amp; Privacy
                    </p>
                    <h2 className={`text-2xl sm:text-3xl font-extrabold tracking-tight mt-2 ${theme.textPrimary}`}>
                      Pubblico ciò che interessa a tutti. Privato ciò che è tuo.
                    </h2>
                    <p className={`text-sm mt-3 leading-relaxed ${theme.textMuted}`}>
                      La vetrina rende visibili solo i dati sportivi e informativi utili a scoprire
                      gare, risultati e campi. Nessun dato personale viene esposto ai visitatori non
                      autenticati.
                    </p>

                    <div className={`mt-7 grid gap-6 ${isMobileFrame ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'} pt-6 border-t ${theme.border}`}>
                      <div>
                        <h3 className={`text-sm font-bold ${theme.textPrimary}`}>
                          Sempre aperto a tutti
                        </h3>
                        <ul className={`mt-2.5 space-y-2 text-xs sm:text-sm ${theme.textSecondary}`}>
                          <li className="flex items-start gap-2">
                            <i className="fas fa-check text-[#c2410c] mt-0.5 text-[11px]"></i>
                            <span>Portale risultati e classifiche live</span>
                          </li>
                          <li className="flex items-start gap-2">
                            <i className="fas fa-check text-[#c2410c] mt-0.5 text-[11px]"></i>
                            <span>Calendario gare per regione e disciplina</span>
                          </li>
                          <li className="flex items-start gap-2">
                            <i className="fas fa-check text-[#c2410c] mt-0.5 text-[11px]"></i>
                            <span>Schede pubbliche e orari delle Società TAV</span>
                          </li>
                        </ul>
                      </div>

                      <div>
                        <h3 className={`text-sm font-bold ${theme.textPrimary}`}>
                          Protetto nell&apos;Area Tiratore
                        </h3>
                        <ul className={`mt-2.5 space-y-2 text-xs sm:text-sm ${theme.textSecondary}`}>
                          <li className="flex items-start gap-2">
                            <i className="fas fa-lock text-neutral-400 mt-0.5 text-[11px]"></i>
                            <span>Gare personali, serie e grafici statistici</span>
                          </li>
                          <li className="flex items-start gap-2">
                            <i className="fas fa-lock text-neutral-400 mt-0.5 text-[11px]"></i>
                            <span>Magazzino cartucce, costi e report PDF</span>
                          </li>
                          <li className="flex items-start gap-2">
                            <i className="fas fa-lock text-neutral-400 mt-0.5 text-[11px]"></i>
                            <span>Email, telefono, date di nascita e iscrizioni</span>
                          </li>
                        </ul>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* Final Shooter CTA */}
              <section className="bg-neutral-950 text-[#ffffff]">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16 flex flex-col md:flex-row md:items-center justify-between gap-6">
                  <div className="max-w-xl">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#fdba74]">
                      Sempre gratuito per i tiratori
                    </p>
                    <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-2 text-[#ffffff]">
                      Pronto a seguire la tua stagione con chiarezza?
                    </h2>
                    <p className="text-sm text-neutral-300 mt-2">
                      Se sei già presente in archivio puoi attivare il tuo profilo esistente
                      senza creare duplicati.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => openAuthMock('activate', 'Simulazione flusso attivazione profilo')}
                      className="px-5 py-3 rounded-lg bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0"
                    >
                      Attiva profilo
                    </button>
                    <button
                      type="button"
                      onClick={() => openAuthMock('register', 'Simulazione richiesta nuovo account tiratore')}
                      className="px-5 py-3 rounded-lg border border-neutral-700 hover:border-neutral-500 text-[#ffffff] text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                    >
                      Registrati ora
                    </button>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* ======================== SECTION: RISULTATI LIVE ======================== */}
          {section === 'results' && (
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
              <div className={`pb-6 border-b ${theme.border} flex flex-col sm:flex-row sm:items-end justify-between gap-4`}>
                <div>
                  <p className={`text-[11px] font-bold uppercase tracking-[0.18em] ${theme.accentText}`}>
                    Sezione pubblica · Risultati Live
                  </p>
                  <h1 className={`text-2xl sm:text-3xl font-extrabold tracking-tight mt-1.5 ${theme.textPrimary}`}>
                    Classifiche e risultati gare
                  </h1>
                  <p className={`text-sm mt-1.5 ${theme.textMuted}`}>
                    Consulta le gare disputate filtrate per disciplina, regione o anno.
                  </p>
                </div>
                {onOpenRealPortal && (
                  <button
                    type="button"
                    onClick={onOpenRealPortal}
                    className={`self-start sm:self-auto px-4 py-2 rounded-lg border ${theme.borderStrong} ${theme.surface} text-xs font-semibold ${theme.textPrimary} hover:border-orange-500 transition-colors whitespace-nowrap shrink-0 flex items-center gap-2`}
                  >
                    <i className="fas fa-external-link-alt text-[10px]"></i>
                    <span>Apri Portale Live attuale</span>
                  </button>
                )}
              </div>

              {!hasExplicitPublicEvents && (
                <div className={`text-xs ${theme.textMuted} border border-dashed ${theme.borderStrong} rounded-lg px-4 py-3`}>
                  Nota anteprima: nessun evento risulta ancora contrassegnato come pubblico; qui
                  vengono mostrati gli eventi reali in archivio per simulare l&apos;impaginazione.
                </div>
              )}

              {/* Filters */}
              <div className={`grid gap-3 ${isMobileFrame ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'}`}>
                <input
                  type="text"
                  value={resSearch}
                  onChange={(e) => setResSearch(e.target.value)}
                  placeholder="Cerca gara o campo..."
                  className={`w-full px-3.5 py-2.5 rounded-lg border text-xs sm:text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                />
                <select
                  value={resDiscipline}
                  onChange={(e) => setResDiscipline(e.target.value)}
                  className={`w-full px-3.5 py-2.5 rounded-lg border text-xs sm:text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                >
                  <option value="">Tutte le discipline</option>
                  {eventDisciplines.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  value={resRegion}
                  onChange={(e) => setResRegion(e.target.value)}
                  className={`w-full px-3.5 py-2.5 rounded-lg border text-xs sm:text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                >
                  <option value="">Tutte le regioni</option>
                  {publicRegions.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <select
                  value={resYear}
                  onChange={(e) => setResYear(e.target.value)}
                  className={`w-full px-3.5 py-2.5 rounded-lg border text-xs sm:text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                >
                  <option value="">Tutti gli anni</option>
                  {eventYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              {/* Event Results Ledger */}
              <div className={`text-xs ${theme.textMuted} tabular-nums`}>
                {filteredResultsEvents.length} {filteredResultsEvents.length === 1 ? 'gara trovata' : 'gare trovate'}
              </div>

              {filteredResultsEvents.length === 0 ? (
                <div className={`py-14 text-center border border-dashed ${theme.borderStrong} rounded-xl text-sm ${theme.textMuted}`}>
                  Nessun risultato corrisponde ai filtri selezionati.
                </div>
              ) : (
                <div className={`grid gap-4 ${isMobileFrame ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'}`}>
                  {filteredResultsEvents.slice(0, 24).map((ev) => {
                    const disc = getDisciplineAcronym(ev.discipline);
                    const count = Number(ev.result_count || 0);
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => setSelectedEvent(ev)}
                        className={`text-left rounded-xl border ${theme.border} ${theme.surface} hover:border-orange-500/70 p-5 transition-colors flex flex-col justify-between gap-4`}
                      >
                        <div>
                          <div className={`text-[11px] font-bold uppercase tracking-[0.14em] ${theme.accentText} tabular-nums`}>
                            {disc || 'GARA'} · {formatDateLong(ev.start_date)}
                          </div>
                          <h3 className={`text-base font-bold mt-2 leading-snug ${theme.textPrimary}`}>
                            {ev.name}
                          </h3>
                          <p className={`text-xs mt-1.5 ${theme.textMuted}`}>
                            {ev.location || 'Campo da definire'}
                            {ev.region ? ` · ${normalizeRegionLabel(ev.region)}` : ''}
                          </p>
                        </div>

                        <div className={`pt-3.5 border-t ${theme.border} flex items-center justify-between text-xs`}>
                          <span className={`tabular-nums ${theme.textSecondary}`}>
                            {count > 0 ? `${count} punteggi registrati` : ev.targets ? `${ev.targets} piattelli` : 'Classifica in preparazione'}
                          </span>
                          <span className={`font-bold ${theme.accentText}`}>Scheda →</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ======================== SECTION: CALENDARIO GARE ======================== */}
          {section === 'events' && (
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
              <div className={`pb-6 border-b ${theme.border}`}>
                <p className={`text-[11px] font-bold uppercase tracking-[0.18em] ${theme.accentText}`}>
                  Sezione pubblica · Calendario
                </p>
                <h1 className={`text-2xl sm:text-3xl font-extrabold tracking-tight mt-1.5 ${theme.textPrimary}`}>
                  Gare e appuntamenti in Italia
                </h1>
                <p className={`text-sm mt-1.5 ${theme.textMuted}`}>
                  Sfoglia tutte le gare liberamente. Per iscriverti ti basta accedere o attivare il
                  tuo profilo gratuito.
                </p>
              </div>

              {/* Controls */}
              <div className="space-y-3">
                <div className={`inline-flex border ${theme.borderStrong} rounded-lg p-0.5 ${theme.surface}`}>
                  {(
                    [
                      { id: 'upcoming', label: 'Prossime' },
                      { id: 'all', label: 'Tutte' },
                      { id: 'past', label: 'Concluse' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEvScope(opt.id)}
                      className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        evScope === opt.id
                          ? 'bg-orange-600 text-[#ffffff]'
                          : theme.textMuted
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className={`grid gap-3 ${isMobileFrame ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-3'}`}>
                  <input
                    type="text"
                    value={evSearch}
                    onChange={(e) => setEvSearch(e.target.value)}
                    placeholder="Cerca gara, società o città..."
                    className={`w-full px-3.5 py-2.5 rounded-lg border text-xs sm:text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                  />
                  <select
                    value={evDiscipline}
                    onChange={(e) => setEvDiscipline(e.target.value)}
                    className={`w-full px-3.5 py-2.5 rounded-lg border text-xs sm:text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                  >
                    <option value="">Tutte le discipline</option>
                    {eventDisciplines.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <select
                    value={evRegion}
                    onChange={(e) => setEvRegion(e.target.value)}
                    className={`w-full px-3.5 py-2.5 rounded-lg border text-xs sm:text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                  >
                    <option value="">Tutte le regioni</option>
                    {publicRegions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className={`text-xs ${theme.textMuted} tabular-nums`}>
                {filteredCalendarEvents.length} {filteredCalendarEvents.length === 1 ? 'gara' : 'gare'}
              </div>

              {filteredCalendarEvents.length === 0 ? (
                <div className={`py-14 text-center border border-dashed ${theme.borderStrong} rounded-xl text-sm ${theme.textMuted}`}>
                  Nessuna gara trovata con i filtri attuali. Prova a selezionare &ldquo;Tutte&rdquo;.
                </div>
              ) : (
                <div className={`divide-y ${theme.border} border-t border-b ${theme.border}`}>
                  {filteredCalendarEvents.slice(0, 30).map((ev) => {
                    const dp = formatDateParts(ev.start_date);
                    const disc = getDisciplineAcronym(ev.discipline);
                    return (
                      <div
                        key={ev.id}
                        className={`py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${theme.rowHover} px-2 -mx-2 rounded-lg transition-colors`}
                      >
                        <div className="flex items-start gap-4 min-w-0">
                          <div className="w-14 shrink-0 text-center tabular-nums">
                            <div className={`text-xl font-extrabold leading-none ${theme.textPrimary}`}>
                              {dp.day}
                            </div>
                            <div className={`text-[11px] font-bold mt-1 ${theme.accentText}`}>
                              {dp.month}
                            </div>
                            <div className={`text-[10px] ${theme.textMuted}`}>{dp.year}</div>
                          </div>

                          <div className="min-w-0">
                            <h3 className={`text-base font-bold leading-snug ${theme.textPrimary}`}>
                              {ev.name}
                            </h3>
                            <p className={`text-xs sm:text-sm mt-1 ${theme.textMuted}`}>
                              {ev.location || 'Campo da definire'}
                              {ev.region ? ` · ${normalizeRegionLabel(ev.region)}` : ''}
                            </p>
                            <p className={`text-xs mt-1 ${theme.textSecondary} tabular-nums`}>
                              {[
                                disc,
                                ev.type,
                                ev.targets ? `${ev.targets} piattelli` : '',
                                ev.cost ? `Quota ${ev.cost}` : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 pl-18 sm:pl-0 shrink-0">
                          <button
                            type="button"
                            onClick={() => setSelectedEvent(ev)}
                            className={`px-3 py-2 rounded-lg border ${theme.borderStrong} text-xs font-semibold ${theme.textPrimary} hover:border-orange-500 transition-colors whitespace-nowrap shrink-0`}
                          >
                            Dettagli
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openAuthMock(
                                'login',
                                `Per iscriverti a "${ev.name}" accedi o attiva il tuo profilo gratuito`
                              )
                            }
                            className="px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                          >
                            Iscriviti
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ======================== SECTION: SOCIETÀ TAV ======================== */}
          {section === 'societies' && (
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
              <div className={`pb-6 border-b ${theme.border}`}>
                <p className={`text-[11px] font-bold uppercase tracking-[0.18em] ${theme.accentText}`}>
                  Sezione pubblica · Campi di tiro
                </p>
                <h1 className={`text-2xl sm:text-3xl font-extrabold tracking-tight mt-1.5 ${theme.textPrimary}`}>
                  Società e campi TAV
                </h1>
                <p className={`text-sm mt-1.5 ${theme.textMuted}`}>
                  Elenco pubblico delle società con località, discipline praticate, orari e mappa.
                  I contatti interni restano riservati.
                </p>
              </div>

              {/* Filters */}
              <div className={`grid gap-3 ${isMobileFrame ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-3'}`}>
                <input
                  type="text"
                  value={socSearch}
                  onChange={(e) => setSocSearch(e.target.value)}
                  placeholder="Cerca società, codice o città..."
                  className={`sm:col-span-2 w-full px-3.5 py-2.5 rounded-lg border text-xs sm:text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                />
                <select
                  value={socRegion}
                  onChange={(e) => setSocRegion(e.target.value)}
                  className={`w-full px-3.5 py-2.5 rounded-lg border text-xs sm:text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                >
                  <option value="">Tutte le regioni</option>
                  {publicRegions.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div className={`text-xs ${theme.textMuted} tabular-nums`}>
                {filteredSocieties.length} {filteredSocieties.length === 1 ? 'società' : 'società'}
                {filteredSocieties.length > 36 ? ' · visualizzate prime 36' : ''}
              </div>

              {filteredSocieties.length === 0 ? (
                <div className={`py-14 text-center border border-dashed ${theme.borderStrong} rounded-xl text-sm ${theme.textMuted}`}>
                  Nessuna società corrisponde ai criteri di ricerca.
                </div>
              ) : (
                <div className={`grid gap-4 ${isMobileFrame ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'}`}>
                  {filteredSocieties.slice(0, 36).map((s) => (
                    <button
                      key={`${s.id || s.name}-${s.code}`}
                      type="button"
                      onClick={() => setSelectedSociety(s)}
                      className={`text-left rounded-xl border ${theme.border} ${theme.surface} hover:border-orange-500/70 p-5 transition-colors flex flex-col justify-between gap-4`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className={`text-base font-bold leading-snug ${theme.textPrimary}`}>
                              {s.name}
                            </h3>
                            <p className={`text-xs mt-1 ${theme.textMuted}`}>
                              {[s.city, s.region].filter(Boolean).join(' · ') || 'Località non indicata'}
                            </p>
                          </div>
                          {s.code && (
                            <span className={`text-[11px] font-mono font-semibold tabular-nums shrink-0 ${theme.accentText}`}>
                              {s.code}
                            </span>
                          )}
                        </div>

                        {s.disciplines.length > 0 && (
                          <p className={`text-xs mt-3 ${theme.textSecondary} line-clamp-2`}>
                            {s.disciplines.slice(0, 6).join(' · ')}
                          </p>
                        )}
                      </div>

                      <div className={`pt-3 border-t ${theme.border} flex items-center justify-between text-xs`}>
                        <span className={theme.textMuted}>
                          {s.google_maps_link
                            ? 'Mappa disponibile'
                            : s.opening_hours
                              ? 'Orari indicati'
                              : 'Scheda informativa'}
                        </span>
                        <span className={`font-bold ${theme.accentText}`}>Apri scheda →</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* ======================== SECTION: PER LE SOCIETÀ (FREE vs PRO) ======================== */}
          {section === 'clubs' && (
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-14">
              {/* Editorial Header */}
              <div className={`pb-8 border-b ${theme.border} flex flex-col lg:flex-row lg:items-end justify-between gap-6`}>
                <div className="max-w-2xl">
                  <p className={`text-[11px] font-bold uppercase tracking-[0.18em] ${theme.accentText}`}>
                    Modello Ibrido · Per Società e Campi TAV
                  </p>
                  <h1 className={`text-2xl sm:text-4xl font-extrabold tracking-tight mt-2 leading-tight ${theme.textPrimary}`}>
                    La vetrina del tuo campo è gratuita. Gli strumenti gestionali li attivi solo se ti servono.
                  </h1>
                  <p className={`text-sm sm:text-base mt-3 leading-relaxed ${theme.textMuted}`}>
                    Ogni società ha già una presenza pubblica base per farsi trovare dai tiratori.
                    Chi vuole gestire iscrizioni online, batterie, pettorali e risultati live può
                    attivare il piano annuale facoltativo.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      openAuthMock(
                        'claim',
                        'Richiedi l’abilitazione o rivendica la scheda gratuita della tua società',
                        'society'
                      )
                    }
                    className="px-5 py-3 rounded-lg bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0"
                  >
                    Rivendica scheda gratuita
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openAuthMock('login', 'Accesso Area Riservata Società TAV', 'society')
                    }
                    className={`px-4 py-3 rounded-lg border ${theme.borderStrong} ${theme.surface} ${theme.textPrimary} hover:border-orange-500 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0`}
                  >
                    Accedi come Società
                  </button>
                </div>
              </div>

              {/* Free vs Pro Comparison */}
              <div className={`grid gap-6 ${isMobileFrame ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2'}`}>
                {/* Piano Base Gratuito */}
                <div className={`rounded-2xl border ${theme.borderStrong} ${theme.surface} p-6 sm:p-8 flex flex-col justify-between gap-6`}>
                  <div>
                    <div className={`flex items-baseline justify-between gap-4 pb-5 border-b ${theme.border}`}>
                      <div>
                        <p className={`text-[11px] font-bold uppercase tracking-[0.16em] ${theme.accentText}`}>
                          Piano Base · Vetrina
                        </p>
                        <h2 className={`text-xl font-extrabold mt-1 ${theme.textPrimary}`}>
                          Attività gratuite incluse
                        </h2>
                      </div>
                      <span className={`text-lg font-extrabold tabular-nums ${theme.textPrimary}`}>
                        Gratuito
                      </span>
                    </div>

                    <ul className={`mt-6 space-y-3.5 text-sm ${theme.textSecondary}`}>
                      <li className="flex items-start gap-3">
                        <i className="fas fa-check text-[#059669] mt-1 text-xs shrink-0"></i>
                        <span>
                          <strong className={theme.textPrimary}>Elenco dei propri tiratori</strong>{' '}
                          con dati di tesseramento (codice tiratore, categoria, qualifica e stato).
                        </span>
                      </li>
                      <li className="flex items-start gap-3">
                        <i className="fas fa-check text-[#059669] mt-1 text-xs shrink-0"></i>
                        <span>
                          <strong className={theme.textPrimary}>Scheda pubblica del campo</strong> con
                          nome, codice società, località, indirizzo, discipline e orari.
                        </span>
                      </li>
                      <li className="flex items-start gap-3">
                        <i className="fas fa-check text-[#059669] mt-1 text-xs shrink-0"></i>
                        <span>
                          <strong className={theme.textPrimary}>Presenza nell&apos;elenco nazionale</strong>{' '}
                          con link diretti Google Maps e sito web per farsi trovare dai tiratori.
                        </span>
                      </li>
                      <li className="flex items-start gap-3">
                        <i className="fas fa-check text-[#059669] mt-1 text-xs shrink-0"></i>
                        <span>
                          <strong className={theme.textPrimary}>Pubblicazione gare in calendario</strong>{' '}
                          con locandina informativa, date, tipologia e numero piattelli.
                        </span>
                      </li>
                      <li className="flex items-start gap-3">
                        <i className="fas fa-check text-[#059669] mt-1 text-xs shrink-0"></i>
                        <span>
                          <strong className={theme.textPrimary}>Aggiornamento dati base</strong> (dopo
                          rapida verifica dell&apos;amministratore sul referente del club).
                        </span>
                      </li>
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      openAuthMock(
                        'claim',
                        'Richiedi la gestione gratuita della scheda della tua società',
                        'society'
                      )
                    }
                    className={`w-full py-3 rounded-lg border ${theme.borderStrong} hover:border-orange-500 text-xs font-bold ${theme.textPrimary} transition-colors`}
                  >
                    Attiva scheda gratuita (Demo)
                  </button>
                </div>

                {/* Piano Pro Annuale */}
                <div className="rounded-2xl bg-neutral-950 text-[#ffffff] p-6 sm:p-8 flex flex-col justify-between gap-6">
                  <div>
                    <div className="flex items-baseline justify-between gap-4 pb-5 border-b border-neutral-800">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#fdba74]">
                          Piano Pro · Facoltativo
                        </p>
                        <h2 className="text-xl font-extrabold mt-1 text-[#ffffff]">
                          Gestione completa gare e club
                        </h2>
                      </div>
                      <span className="text-xs font-semibold text-neutral-300 whitespace-nowrap">
                        Canone annuale
                      </span>
                    </div>

                    <ul className="mt-6 space-y-3.5 text-sm text-neutral-200">
                      <li className="flex items-start gap-3">
                        <i className="fas fa-plus text-[#fb923c] mt-1 text-xs shrink-0"></i>
                        <span>
                          <strong className="text-[#ffffff]">Risultati tiratori, RTE &amp; Dashboard</strong>{' '}
                          con andamento stagionale, medie e report scaricabili.
                        </span>
                      </li>
                      <li className="flex items-start gap-3">
                        <i className="fas fa-plus text-[#fb923c] mt-1 text-xs shrink-0"></i>
                        <span>
                          <strong className="text-[#ffffff]">Selezione squadre guidata dall&apos;RTE</strong>{' '}
                          per individuare subito i migliori convocabili per categoria e qualifica.
                        </span>
                      </li>
                      <li className="flex items-start gap-3">
                        <i className="fas fa-plus text-[#fb923c] mt-1 text-xs shrink-0"></i>
                        <span>
                          <strong className="text-[#ffffff]">Report PDF &ldquo;Stagione Societaria&rdquo;</strong>{' '}
                          pronto per assemblee, cene sociali e sponsor del campo.
                        </span>
                      </li>
                      <li className="flex items-start gap-3">
                        <i className="fas fa-plus text-[#fb923c] mt-1 text-xs shrink-0"></i>
                        <span>
                          <strong className="text-[#ffffff]">Spazio Sponsor su Live &amp; locandine QR</strong>{' '}
                          per valorizzare i partner locali del TAV.
                        </span>
                      </li>
                      <li className="flex items-start gap-3">
                        <i className="fas fa-plus text-[#fb923c] mt-1 text-xs shrink-0"></i>
                        <span>
                          <strong className="text-[#ffffff]">Gare, iscrizioni online, batterie &amp; pettorali</strong>{' '}
                          con statini stampabili, bacheca avvisi ai soci e Hall of Fame.
                        </span>
                      </li>
                    </ul>
                    <p className="mt-5 pt-4 border-t border-neutral-800 text-[11px] leading-relaxed text-neutral-400">
                      Tutela privacy: anche nel Piano Pro la società vede solo i risultati sportivi
                      e l&apos;indice RTE, mai le note private, i costi o il magazzino cartucce
                      personale dei tiratori.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      openAuthMock(
                        'claim',
                        'Richiedi informazioni e attivazione del Piano Pro per la tua società',
                        'society'
                      )
                    }
                    className="w-full py-3 rounded-lg bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-xs font-bold transition-colors"
                  >
                    Richiedi attivazione Pro (Demo)
                  </button>
                </div>
              </div>

              {/* Interactive Live Example: Free Club Public Page */}
              {featuredClub && (
                <div className={`pt-8 border-t ${theme.border} space-y-6`}>
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div>
                      <p className={`text-[11px] font-bold uppercase tracking-[0.18em] ${theme.accentText}`}>
                        Esempio dal vivo · Dati reali del tuo archivio
                      </p>
                      <h2 className={`text-xl sm:text-2xl font-extrabold tracking-tight mt-1 ${theme.textPrimary}`}>
                        Come appare la pagina gratuita di una Società
                      </h2>
                    </div>

                    <div className="w-full sm:w-72">
                      <label className={`block text-[11px] font-semibold mb-1 ${theme.textMuted}`}>
                        Prova con un&apos;altra società
                      </label>
                      <select
                        value={`${featuredClub.id || featuredClub.name}-${featuredClub.code}`}
                        onChange={(e) => setPreviewClubKey(e.target.value)}
                        className={`w-full px-3 py-2 rounded-lg border text-xs outline-none focus:border-orange-500 ${theme.inputBg}`}
                      >
                        {publicSocieties.slice(0, 60).map((s) => (
                          <option
                            key={`${s.id || s.name}-${s.code}`}
                            value={`${s.id || s.name}-${s.code}`}
                          >
                            {s.name} {s.city ? `(${s.city})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Mocked Public Club Page Card */}
                  <div className={`rounded-2xl border ${theme.borderStrong} ${theme.surface} overflow-hidden`}>
                    {/* Top Free Club Header */}
                    <div className="bg-neutral-900 px-6 sm:px-8 py-8 text-[#ffffff] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#fdba74]">
                          Scheda Società · Piano Base Gratuito
                          {featuredClub.code ? ` · Cod. ${featuredClub.code}` : ''}
                        </p>
                        <h3 className="text-2xl sm:text-3xl font-extrabold mt-1.5 text-[#ffffff]">
                          {featuredClub.name}
                        </h3>
                        <p className="text-sm text-neutral-300 mt-1">
                          {[featuredClub.city, featuredClub.region].filter(Boolean).join(' · ') ||
                            'Località in aggiornamento'}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2.5 shrink-0">
                        {featuredClub.google_maps_link && (
                          <a
                            href={featuredClub.google_maps_link}
                            target="_blank"
                            rel="noreferrer"
                            className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-xs font-bold transition-colors whitespace-nowrap flex items-center gap-2"
                          >
                            <i className="fas fa-map-marker-alt text-[11px]"></i>
                            <span>Come arrivare</span>
                          </a>
                        )}
                        {featuredClub.website && (
                          <a
                            href={featuredClub.website}
                            target="_blank"
                            rel="noreferrer"
                            className="px-4 py-2 rounded-lg border border-neutral-600 hover:border-neutral-400 text-[#ffffff] text-xs font-semibold transition-colors whitespace-nowrap flex items-center gap-2"
                          >
                            <i className="fas fa-globe text-[11px]"></i>
                            <span>Sito web</span>
                          </a>
                        )}
                      </div>
                    </div>

                    {/* Club Body: Free Public Content + Subtle Pro Modules Preview */}
                    <div className={`p-6 sm:p-8 grid gap-8 ${isMobileFrame ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'}`}>
                      {/* Left: Free info */}
                      <div className={`${isMobileFrame ? '' : 'lg:col-span-7'} space-y-6`}>
                        <dl className={`grid gap-4 sm:grid-cols-2 pb-6 border-b ${theme.border} text-sm`}>
                          <div>
                            <dt className={`text-[11px] font-bold uppercase tracking-[0.12em] ${theme.textMuted}`}>
                              Indirizzo
                            </dt>
                            <dd className={`mt-1 font-medium ${theme.textPrimary}`}>
                              {[featuredClub.address, featuredClub.zip, featuredClub.city]
                                .filter(Boolean)
                                .join(', ') || 'Da completare dal gestore'}
                            </dd>
                          </div>
                          <div>
                            <dt className={`text-[11px] font-bold uppercase tracking-[0.12em] ${theme.textMuted}`}>
                              Discipline praticate
                            </dt>
                            <dd className={`mt-1 font-medium ${theme.textPrimary}`}>
                              {featuredClub.disciplines.length > 0
                                ? featuredClub.disciplines.join(' · ')
                                : 'Da indicare nella scheda'}
                            </dd>
                          </div>
                          {featuredClub.opening_hours && (
                            <div className="sm:col-span-2">
                              <dt className={`text-[11px] font-bold uppercase tracking-[0.12em] ${theme.textMuted}`}>
                                Orari di apertura
                              </dt>
                              <dd className={`mt-1 text-xs leading-relaxed whitespace-pre-line font-medium ${theme.textPrimary}`}>
                                {featuredClub.opening_hours}
                              </dd>
                            </div>
                          )}
                        </dl>

                        <div>
                          <h4 className={`text-sm font-bold ${theme.textPrimary} mb-3`}>
                            Gare in calendario presso questo campo
                          </h4>
                          {featuredClubEvents.length > 0 ? (
                            <div className={`divide-y ${theme.border} border-t border-b ${theme.border}`}>
                              {featuredClubEvents.map((ev) => (
                                <div key={ev.id} className="py-3 flex items-center justify-between gap-4">
                                  <div className="min-w-0">
                                    <div className={`text-sm font-semibold truncate ${theme.textPrimary}`}>
                                      {ev.name}
                                    </div>
                                    <div className={`text-xs mt-0.5 tabular-nums ${theme.textMuted}`}>
                                      {formatDateLong(ev.start_date)}
                                      {ev.discipline ? ` · ${getDisciplineAcronym(ev.discipline)}` : ''}
                                      {ev.targets ? ` · ${ev.targets} piattelli` : ''}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedEvent(ev)}
                                    className={`text-xs font-bold ${theme.accentText} hover:underline whitespace-nowrap shrink-0`}
                                  >
                                    Dettagli
                                  </button>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className={`text-xs leading-relaxed ${theme.textMuted}`}>
                              Nessuna gara pubblica collegata al momento: una volta attivata la
                              scheda gratuita il gestore può segnalare gli eventi in calendario.
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Right: Locked Pro Upgrade Preview */}
                      <div className={`${isMobileFrame ? '' : 'lg:col-span-5'} rounded-xl border ${theme.border} ${theme.surfaceAlt} p-5 flex flex-col justify-between gap-5`}>
                        <div>
                          <div className={`text-[11px] font-bold uppercase tracking-[0.14em] ${theme.textMuted}`}>
                            Moduli extra opzionali · Piano Pro
                          </div>
                          <h4 className={`text-base font-bold mt-1 ${theme.textPrimary}`}>
                            Sblocca gli strumenti operativi del club
                          </h4>
                          <p className={`text-xs mt-1 leading-relaxed ${theme.textMuted}`}>
                            Questi servizi restano spenti finché la società non decide di attivarli:
                          </p>

                          <div className="mt-4 space-y-2.5 text-xs">
                            {[
                              { icon: 'fa-chart-line', label: 'Risultati tiratori, indice RTE e Dashboard' },
                              { icon: 'fa-file-pdf', label: 'Report PDF "Stagione Societaria" & convocabili' },
                              { icon: 'fa-qrcode', label: 'Portale Live & locandina QR con logo sponsor' },
                              { icon: 'fa-clipboard-list', label: 'Iscrizioni online, batterie e pettorali' },
                              { icon: 'fa-bell', label: 'Bacheca e avvisi diretti ai soci' },
                            ].map((mod) => (
                              <div
                                key={mod.label}
                                className={`flex items-center justify-between gap-3 py-2 border-b ${theme.border} last:border-b-0`}
                              >
                                <span className={`flex items-center gap-2.5 ${theme.textSecondary}`}>
                                  <i className={`fas ${mod.icon} w-4 text-center ${theme.accentText}`}></i>
                                  <span>{mod.label}</span>
                                </span>
                                <i className={`fas fa-lock text-[10px] shrink-0 ${theme.textMuted}`}></i>
                              </div>
                            ))}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            openAuthMock(
                              'claim',
                              `Gestisci "${featuredClub.name}": richiedi scheda gratuita o attiva Piano Pro`,
                              'society'
                            )
                          }
                          className="w-full py-2.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-xs font-bold transition-colors"
                        >
                          Sei il gestore? Richiedi accesso
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Note on Verification */}
              <div className={`rounded-xl border ${theme.border} ${theme.surface} p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
                <div className="max-w-2xl">
                  <h3 className={`text-sm font-bold ${theme.textPrimary}`}>
                    Verifica prima dell&apos;attivazione Società
                  </h3>
                  <p className={`text-xs sm:text-sm mt-1 leading-relaxed ${theme.textMuted}`}>
                    A differenza dei tiratori, l&apos;accesso di una Società TAV viene sempre
                    verificato manualmente dall&apos;amministratore prima del primo login, così
                    nessuno può modificare la scheda di un campo che non gestisce.
                  </p>
                </div>
                <span className={`text-xs font-bold ${theme.accentText} whitespace-nowrap shrink-0`}>
                  Attivazione sicura
                </span>
              </div>
            </section>
          )}

          {/* Quiet Footer */}
          <footer className={`border-t ${theme.border} ${theme.surface}`}>
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div>
                <div className={`text-sm font-extrabold ${theme.textPrimary}`}>
                  Clay <span className={theme.accentText}>Performance</span>
                </div>
                <p className={`text-xs mt-1 ${theme.textMuted}`}>
                  Vetrina aperta per risultati, gare e campi · Gratuita per tutti i tiratori.
                </p>
                <p className={`text-[11px] mt-1 ${theme.textMuted}`}>
                  Piattaforma indipendente, non affiliata né patrocinata da federazioni sportive.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-5 text-xs font-semibold">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateSection(item.id)}
                    className={`${theme.textMuted} ${theme.textHover} transition-colors whitespace-nowrap shrink-0`}
                  >
                    {item.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    openAuthMock('login', 'Accesso Area Riservata Società TAV', 'society')
                  }
                  className={`${theme.textSecondary} ${theme.textHover} transition-colors whitespace-nowrap shrink-0`}
                >
                  Area Società
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openAuthMock('login', 'Accesso Area Personale Tiratore', 'shooter')
                  }
                  className={`${theme.accentText} hover:underline underline-offset-4 whitespace-nowrap shrink-0`}
                >
                  Area Tiratore
                </button>
              </div>
            </div>
          </footer>
        </div>
      </div>

      {/* ======================== EVENT DETAIL DRAWER ======================== */}
      {selectedEvent && (
        <div
          className="fixed inset-0 z-[1500] flex items-center justify-end bg-black/60 backdrop-blur-[2px]"
          onClick={() => setSelectedEvent(null)}
        >
          <div
            className={`w-full max-w-md h-full ${theme.surface} border-l ${theme.border} overflow-y-auto flex flex-col shadow-2xl`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`px-6 py-4 border-b ${theme.border} flex items-center justify-between gap-3 sticky top-0 ${theme.surface}`}>
              <span className={`text-[11px] font-bold uppercase tracking-[0.16em] ${theme.accentText}`}>
                Scheda Gara Pubblica
              </span>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className={`w-8 h-8 rounded-lg flex items-center justify-center ${theme.textMuted} ${theme.textHover}`}
                aria-label="Chiudi scheda gara"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <div className="p-6 space-y-6 flex-1">
              <div>
                <h3 className={`text-xl font-extrabold leading-snug ${theme.textPrimary}`}>
                  {selectedEvent.name}
                </h3>
                <p className={`text-sm mt-1.5 ${theme.textMuted}`}>
                  {selectedEvent.location || 'Campo da definire'}
                  {selectedEvent.region ? ` · ${normalizeRegionLabel(selectedEvent.region)}` : ''}
                </p>
              </div>

              <dl className={`divide-y ${theme.border} border-t border-b ${theme.border} text-sm`}>
                <div className="py-3 flex justify-between gap-4">
                  <dt className={theme.textMuted}>Date</dt>
                  <dd className={`font-semibold text-right tabular-nums ${theme.textPrimary}`}>
                    {formatDateRange(selectedEvent.start_date, selectedEvent.end_date)}
                  </dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className={theme.textMuted}>Disciplina</dt>
                  <dd className={`font-semibold text-right ${theme.textPrimary}`}>
                    {getDisciplineAcronym(selectedEvent.discipline) || '—'}
                  </dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className={theme.textMuted}>Tipologia</dt>
                  <dd className={`font-semibold text-right ${theme.textPrimary}`}>
                    {selectedEvent.type || '—'}
                  </dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className={theme.textMuted}>Piattelli</dt>
                  <dd className={`font-semibold text-right tabular-nums ${theme.textPrimary}`}>
                    {selectedEvent.targets || '—'}
                  </dd>
                </div>
                {selectedEvent.cost && (
                  <div className="py-3 flex justify-between gap-4">
                    <dt className={theme.textMuted}>Quota</dt>
                    <dd className={`font-semibold text-right tabular-nums ${theme.textPrimary}`}>
                      {selectedEvent.cost}
                    </dd>
                  </div>
                )}
                <div className="py-3 flex justify-between gap-4">
                  <dt className={theme.textMuted}>Punteggi registrati</dt>
                  <dd className={`font-semibold text-right tabular-nums ${theme.textPrimary}`}>
                    {Number(selectedEvent.result_count || 0)}
                  </dd>
                </div>
              </dl>

              <p className={`text-xs leading-relaxed ${theme.textMuted}`}>
                Nella versione pubblica definitiva da qui si potranno consultare classifica live,
                programma e locandina. Per iscriversi o gestire la propria batteria viene richiesto
                l&apos;accesso gratuito.
              </p>
            </div>

            <div className={`p-6 border-t ${theme.border} space-y-2.5`}>
              <button
                type="button"
                onClick={() => {
                  const name = selectedEvent.name;
                  setSelectedEvent(null);
                  openAuthMock('login', `Iscrizione alla gara "${name}"`);
                }}
                className="w-full py-3 rounded-lg bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-xs font-bold transition-colors"
              >
                Iscriviti (Richiede Accesso Tiratore)
              </button>
              {onOpenRealPortal && Number(selectedEvent.result_count || 0) > 0 && (
                <button
                  type="button"
                  onClick={onOpenRealPortal}
                  className={`w-full py-2.5 rounded-lg border ${theme.borderStrong} text-xs font-semibold ${theme.textPrimary} hover:border-orange-500 transition-colors`}
                >
                  Apri classifiche nel Portale Live attuale
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ======================== SOCIETY DETAIL DRAWER ======================== */}
      {selectedSociety && (
        <div
          className="fixed inset-0 z-[1500] flex items-center justify-end bg-black/60 backdrop-blur-[2px]"
          onClick={() => setSelectedSociety(null)}
        >
          <div
            className={`w-full max-w-md h-full ${theme.surface} border-l ${theme.border} overflow-y-auto flex flex-col shadow-2xl`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`px-6 py-4 border-b ${theme.border} flex items-center justify-between gap-3 sticky top-0 ${theme.surface}`}>
              <span className={`text-[11px] font-bold uppercase tracking-[0.16em] ${theme.accentText}`}>
                Scheda Pubblica TAV
              </span>
              <button
                type="button"
                onClick={() => setSelectedSociety(null)}
                className={`w-8 h-8 rounded-lg flex items-center justify-center ${theme.textMuted} ${theme.textHover}`}
                aria-label="Chiudi scheda società"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <div className="p-6 space-y-6 flex-1">
              <div>
                {selectedSociety.code && (
                  <div className={`text-xs font-mono font-bold tabular-nums ${theme.accentText}`}>
                    Codice Società {selectedSociety.code}
                  </div>
                )}
                <h3 className={`text-xl font-extrabold leading-snug mt-1 ${theme.textPrimary}`}>
                  {selectedSociety.name}
                </h3>
                <p className={`text-sm mt-1 ${theme.textMuted}`}>
                  {[selectedSociety.city, normalizeRegionLabel(selectedSociety.region)]
                    .filter(Boolean)
                    .join(' · ') || 'Località non indicata'}
                </p>
              </div>

              <dl className={`divide-y ${theme.border} border-t border-b ${theme.border} text-sm`}>
                {selectedSociety.address && (
                  <div className="py-3 flex justify-between gap-4">
                    <dt className={theme.textMuted}>Indirizzo</dt>
                    <dd className={`font-medium text-right ${theme.textPrimary}`}>
                      {[selectedSociety.address, selectedSociety.zip].filter(Boolean).join(', ')}
                    </dd>
                  </div>
                )}
                {parseDisciplines(selectedSociety.disciplines).length > 0 && (
                  <div className="py-3">
                    <dt className={`${theme.textMuted} mb-1`}>Discipline</dt>
                    <dd className={`font-medium ${theme.textPrimary}`}>
                      {parseDisciplines(selectedSociety.disciplines).join(' · ')}
                    </dd>
                  </div>
                )}
                {selectedSociety.opening_hours && (
                  <div className="py-3">
                    <dt className={`${theme.textMuted} mb-1`}>Orari di apertura</dt>
                    <dd className={`font-medium whitespace-pre-line text-xs leading-relaxed ${theme.textPrimary}`}>
                      {selectedSociety.opening_hours}
                    </dd>
                  </div>
                )}
              </dl>

              <div className="flex flex-wrap gap-2.5">
                {toSafeExternalUrl(selectedSociety.google_maps_link) && (
                  <a
                    href={toSafeExternalUrl(selectedSociety.google_maps_link) || '#'}
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-xs font-bold transition-colors flex items-center gap-2"
                  >
                    <i className="fas fa-map-marker-alt text-[11px]"></i>
                    <span>Apri su Maps</span>
                  </a>
                )}
                {toSafeExternalUrl(selectedSociety.website) && (
                  <a
                    href={toSafeExternalUrl(selectedSociety.website) || '#'}
                    target="_blank"
                    rel="noreferrer"
                    className={`px-4 py-2 rounded-lg border ${theme.borderStrong} text-xs font-semibold ${theme.textPrimary} hover:border-orange-500 transition-colors flex items-center gap-2`}
                  >
                    <i className="fas fa-globe text-[11px]"></i>
                    <span>Sito web</span>
                  </a>
                )}
              </div>

              {societyRelatedEvents.length > 0 && (
                <div className="pt-2">
                  <h4 className={`text-xs font-bold uppercase tracking-[0.14em] ${theme.textMuted} mb-3`}>
                    Gare collegate in archivio
                  </h4>
                  <div className={`divide-y ${theme.border} border-t border-b ${theme.border}`}>
                    {societyRelatedEvents.map((ev) => (
                      <div key={ev.id} className="py-3">
                        <div className={`text-xs font-bold ${theme.textPrimary}`}>{ev.name}</div>
                        <div className={`text-[11px] mt-0.5 tabular-nums ${theme.textMuted}`}>
                          {formatDateLong(ev.start_date)}
                          {ev.discipline ? ` · ${getDisciplineAcronym(ev.discipline)}` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  const clubName = selectedSociety.name;
                  setSelectedSociety(null);
                  openAuthMock(
                    'claim',
                    `Gestisci la scheda gratuita di "${clubName}"`,
                    'society'
                  );
                }}
                className={`w-full py-2.5 rounded-lg border ${theme.borderStrong} hover:border-orange-500 text-xs font-bold ${theme.textPrimary} transition-colors`}
              >
                Sei il gestore di questo campo? Rivendica scheda
              </button>

              <p className={`text-[11px] leading-relaxed ${theme.textMuted}`}>
                Nota privacy: in questa vetrina pubblica non vengono mostrati contatti personali o
                dati riservati dei responsabili societari.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ======================== MOCK AUTH / ACTIVATION MODAL (SPLIT ROLE) ======================== */}
      {authModalOpen && (
        <div
          className="fixed inset-0 z-[1550] flex items-center justify-center p-4 bg-black/70 backdrop-blur-[2px]"
          onClick={() => setAuthModalOpen(false)}
        >
          <div
            className={`w-full max-w-md rounded-2xl border ${theme.border} ${theme.surface} shadow-2xl overflow-hidden`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`px-6 py-4 border-b ${theme.border} flex items-center justify-between gap-3`}>
              <div>
                <div className={`text-[11px] font-bold uppercase tracking-[0.16em] ${theme.accentText}`}>
                  {authRole === 'society'
                    ? 'Simulazione Accesso Società TAV'
                    : 'Simulazione Accesso Tiratore'}
                </div>
                <h3 className={`text-base font-extrabold mt-0.5 ${theme.textPrimary}`}>
                  {authRole === 'society' ? 'Area Riservata Società' : 'Area Personale Tiratore'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className={`w-8 h-8 rounded-lg flex items-center justify-center ${theme.textMuted} ${theme.textHover}`}
                aria-label="Chiudi simulazione"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Role Switcher: Tiratore vs Società */}
              <div className={`grid grid-cols-2 border ${theme.borderStrong} rounded-lg p-0.5 ${theme.surfaceAlt}`}>
                <button
                  type="button"
                  onClick={() => {
                    setAuthRole('shooter');
                    setAuthModalTab('login');
                    setAuthMockSubmitted(false);
                  }}
                  className={`py-2 rounded-md text-xs font-bold transition-colors whitespace-nowrap flex items-center justify-center gap-1.5 ${
                    authRole === 'shooter'
                      ? isDark
                        ? 'bg-neutral-700 text-[#ffffff]'
                        : 'bg-neutral-900 text-[#ffffff]'
                      : theme.textMuted
                  }`}
                >
                  <i className="fas fa-user text-[10px]"></i>
                  <span>Tiratore</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthRole('society');
                    setAuthModalTab('login');
                    setAuthMockSubmitted(false);
                  }}
                  className={`py-2 rounded-md text-xs font-bold transition-colors whitespace-nowrap flex items-center justify-center gap-1.5 ${
                    authRole === 'society'
                      ? isDark
                        ? 'bg-neutral-700 text-[#ffffff]'
                        : 'bg-neutral-900 text-[#ffffff]'
                      : theme.textMuted
                  }`}
                >
                  <i className="fas fa-shield-alt text-[10px]"></i>
                  <span>Società TAV</span>
                </button>
              </div>

              {authModalContext && (
                <p className={`text-xs leading-relaxed ${theme.textSecondary} ${theme.surfaceAlt} px-3.5 py-2.5 rounded-lg`}>
                  {authModalContext}
                </p>
              )}

              {/* Sub-tabs based on Role */}
              {authRole === 'shooter' ? (
                <div className={`grid grid-cols-3 border ${theme.borderStrong} rounded-lg p-0.5`}>
                  {(
                    [
                      { id: 'login', label: 'Accedi' },
                      { id: 'activate', label: 'Attiva profilo' },
                      { id: 'register', label: 'Registrati' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setAuthModalTab(t.id);
                        setAuthMockSubmitted(false);
                      }}
                      className={`py-2 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                        authModalTab === t.id
                          ? 'bg-orange-600 text-[#ffffff]'
                          : theme.textMuted
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className={`grid grid-cols-2 border ${theme.borderStrong} rounded-lg p-0.5`}>
                  {(
                    [
                      { id: 'login', label: 'Accedi' },
                      { id: 'claim', label: 'Rivendica / Richiedi' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setAuthModalTab(t.id);
                        setAuthMockSubmitted(false);
                      }}
                      className={`py-2 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                        authModalTab === t.id
                          ? 'bg-orange-600 text-[#ffffff]'
                          : theme.textMuted
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              )}

              {authMockSubmitted ? (
                <div className={`py-5 text-center space-y-2 border ${theme.border} rounded-xl px-4`}>
                  <i className="fas fa-check-circle text-2xl text-[#059669]"></i>
                  <div className={`text-sm font-bold ${theme.textPrimary}`}>
                    Flusso simulato correttamente
                  </div>
                  <p className={`text-xs leading-relaxed ${theme.textMuted}`}>
                    {authRole === 'society'
                      ? 'Nessun dato inviato: nella versione reale ogni richiesta società passa sempre da verifica manuale dell’amministratore prima di abilitare il login.'
                      : 'Nessun dato inviato: nel prossimo passo collegheremo questa finestra alla reale richiesta di login, attivazione profilo e registrazione gratuita.'}
                  </p>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setAuthMockSubmitted(true);
                  }}
                  className="space-y-3"
                >
                  {authRole === 'shooter' && authModalTab === 'login' && (
                    <>
                      <input
                        type="email"
                        required
                        placeholder="Email del tuo account tiratore"
                        className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                      />
                      <input
                        type="password"
                        required
                        placeholder="Password"
                        className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                      />
                      <button
                        type="submit"
                        className="w-full py-2.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-xs font-bold transition-colors"
                      >
                        Entra nell&apos;Area Tiratore (Demo)
                      </button>
                    </>
                  )}

                  {authRole === 'shooter' && authModalTab === 'activate' && (
                    <>
                      <p className={`text-xs ${theme.textMuted}`}>
                        Se sei già stato caricato tramite risultati o società, collega il tuo
                        profilo esistente inserendo codice tiratore ed email.
                      </p>
                      <input
                        type="text"
                        required
                        placeholder="Codice Tiratore"
                        className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                      />
                      <input
                        type="email"
                        required
                        placeholder="Email per ricevere l’accesso"
                        className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                      />
                      <button
                        type="submit"
                        className="w-full py-2.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-xs font-bold transition-colors"
                      >
                        Invia richiesta di attivazione (Demo)
                      </button>
                    </>
                  )}

                  {authRole === 'shooter' && authModalTab === 'register' && (
                    <>
                      <p className={`text-xs ${theme.textMuted}`}>
                        Account personale gratuito per salvare gare, statistiche, cartucce e
                        iscriverti agli eventi.
                      </p>
                      <div className="grid grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          required
                          placeholder="Nome"
                          className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                        />
                        <input
                          type="text"
                          required
                          placeholder="Cognome"
                          className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                        />
                      </div>
                      <input
                        type="email"
                        required
                        placeholder="Email"
                        className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                      />
                      <button
                        type="submit"
                        className="w-full py-2.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-xs font-bold transition-colors"
                      >
                        Richiedi account gratuito (Demo)
                      </button>
                    </>
                  )}

                  {authRole === 'society' && authModalTab === 'login' && (
                    <>
                      <input
                        type="text"
                        required
                        placeholder="Email società o account gestore"
                        className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                      />
                      <input
                        type="password"
                        required
                        placeholder="Password"
                        className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                      />
                      <button
                        type="submit"
                        className="w-full py-2.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-xs font-bold transition-colors"
                      >
                        Accedi alla Console Società (Demo)
                      </button>
                    </>
                  )}

                  {authRole === 'society' && authModalTab === 'claim' && (
                    <>
                      <p className={`text-xs leading-relaxed ${theme.textMuted}`}>
                        Indica la società e il tuo recapito referente. L&apos;amministratore
                        verificherà l&apos;identità prima di abilitare la scheda gratuita (o
                        l&apos;eventuale Piano Pro).
                      </p>
                      <input
                        type="text"
                        required
                        placeholder="Nome Società o Codice Società"
                        className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                      />
                      <input
                        type="text"
                        required
                        placeholder="Nome e cognome referente"
                        className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                      />
                      <input
                        type="email"
                        required
                        placeholder="Email referente società"
                        className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                      />
                      <select
                        defaultValue="base"
                        className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none focus:border-orange-500 ${theme.inputBg}`}
                      >
                        <option value="base">Piano Base gratuito (scheda &amp; calendario)</option>
                        <option value="pro">Interessato al Piano Pro annuale</option>
                      </select>
                      <button
                        type="submit"
                        className="w-full py-2.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-xs font-bold transition-colors"
                      >
                        Invia richiesta di verifica (Demo)
                      </button>
                    </>
                  )}
                </form>
              )}

              <p className={`text-[11px] text-center ${theme.textMuted}`}>
                {authRole === 'society'
                  ? 'Le richieste società richiedono sempre approvazione manuale prima del primo login.'
                  : "Per i tiratori l'app è e resterà sempre gratuita."}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PublicShowcasePreview;
