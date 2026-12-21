import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SocietyEvent, EventSquad, getDisciplineAcronym, normalizeDiscipline } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import Auth from './Auth';
import EventResultsManager from './EventResultsManager';
import ShootingOrderPreview from './ShootingOrderPreview';
import heroClayRange from '../src/assets/images/hero_clay_range_1797793548420.jpg';
import bentoShootersField from '../src/assets/images/bento_shooters_field_1797793549919.jpg';
import bentoClayScoreboard from '../src/assets/images/bento_clay_scoreboard_1797793546871.jpg';

type ShowcaseSection = 'home' | 'results' | 'events' | 'societies' | 'clubs';
type ShowcaseTheme = 'dark' | 'light';
type ViewportMode = 'desktop' | 'mobile';
type AuthModalState =
  | { open: false }
  | { open: true; role: 'shooter'; mode: 'login' | 'activate' | 'register' }
  | { open: true; role: 'society'; mode: 'login' }
  | { open: true; role: 'society'; mode: 'claim'; prefillName?: string; prefillCode?: string; prefillPlan?: 'base' | 'pro' };

export interface PublicSocietyRecord {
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

export interface PublicShowcaseProps {
  isPreview?: boolean;
  isReleaseEnabled?: boolean;
  initialSection?: ShowcaseSection;
  events?: SocietyEvent[];
  societies?: PublicSocietyRecord[];
  totalResultsCount?: number;
  onLogin?: (token: string, user: any) => void;
  onOpenPortal?: () => void;
  onBackToApp?: () => void;
  onExitPreview?: () => void;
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
    .map((word) =>
      word === 'd' || word === 'di' || word === 'del' || word === 'della' || word === 'e'
        ? word
        : word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(' ');
};

const parseDisciplines = (raw?: string | string[]): string[] => {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((d) => String(d || '').trim()).filter(Boolean);
  const str = String(raw).trim();
  if (!str) return [];
  if (str.startsWith('[')) {
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) return parsed.map((d) => String(d || '').trim()).filter(Boolean);
    } catch {
      // fall through
    }
  }
  return str
    .split(/[,;|/]+/)
    .map((d) => d.trim())
    .filter(Boolean);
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

const formatDateRange = (start: string | undefined, end: string | undefined, lang: 'it' | 'en'): string => {
  if (!start) return lang === 'it' ? 'Da definire' : 'TBD';
  const s = formatDateShort(start, lang);
  if (!end || end.split('T')[0] === start.split('T')[0]) return s;
  return `${s} – ${formatDateShort(end, lang)}`;
};

const formatDateParts = (iso: string | undefined, lang: 'it' | 'en') => {
  if (!iso) return { day: '--', month: '---', year: '----' };
  const d = new Date(iso.includes('T') ? iso : `${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return { day: '--', month: '---', year: '----' };
  return {
    day: d.toLocaleDateString(lang === 'it' ? 'it-IT' : 'en-GB', { day: '2-digit' }),
    month: d.toLocaleDateString(lang === 'it' ? 'it-IT' : 'en-GB', { month: 'short' }).replace('.', '').toUpperCase(),
    year: String(d.getFullYear()),
  };
};

export const PublicShowcase: React.FC<PublicShowcaseProps> = ({
  isPreview = false,
  isReleaseEnabled = false,
  initialSection = 'home',
  events: propEvents,
  societies: propSocieties,
  onLogin,
  onBackToApp,
  onExitPreview,
}) => {
  const { language, setLanguage, t: tApp } = useLanguage();
  const isIt = language !== 'en';

  const [section, setSection] = useState<ShowcaseSection>(initialSection);
  const [theme, setTheme] = useState<ShowcaseTheme>('light');
  const [viewport, setViewport] = useState<ViewportMode>('desktop');
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setSection(initialSection);
    setViewingResultEvent(null);
    setOdtError('');
  }, [initialSection]);

  useEffect(() => {
    if (navRef.current) {
      const activeEl = navRef.current.querySelector(`[data-nav="${section}"]`);
      if (activeEl) {
        activeEl.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
          inline: 'center',
        });
      }
    }
  }, [section]);

  // Public data state (fetched only when not in Admin preview or when props omitted)
  const [fetchedEvents, setFetchedEvents] = useState<SocietyEvent[]>([]);
  const [fetchedSocieties, setFetchedSocieties] = useState<PublicSocietyRecord[]>([]);
  const [loadingPublic, setLoadingPublic] = useState<boolean>(!isPreview);
  const [loadError, setLoadError] = useState<string>('');

  // Filters, Inline Standings & Calendar View State
  const [resultsStatus, setResultsStatus] = useState<'all' | 'ongoing' | 'past'>('all');
  const [resultsQuery, setResultsQuery] = useState('');
  const [resultsRegion, setResultsRegion] = useState('ALL');
  const [resultsDiscipline, setResultsDiscipline] = useState('ALL');
  const [resultsYear, setResultsYear] = useState('ALL');
  const [viewingResultEvent, setViewingResultEvent] = useState<SocietyEvent | null>(null);
  const [orderPreviewEvent, setOrderPreviewEvent] = useState<SocietyEvent | null>(null);
  const [orderPreviewSquads, setOrderPreviewSquads] = useState<EventSquad[]>([]);
  const [fetchingOdtId, setFetchingOdtId] = useState<string | null>(null);
  const [odtError, setOdtError] = useState('');
  const [eventsViewMode, setEventsViewMode] = useState<'calendar' | 'list'>('calendar');
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState<string | null>(() => new Date().toISOString().split('T')[0]);
  const [eventsQuery, setEventsQuery] = useState('');
  const [eventsPeriod, setEventsPeriod] = useState<'upcoming' | 'past' | 'all'>('upcoming');
  const [eventsDiscipline, setEventsDiscipline] = useState('ALL');
  const [societiesQuery, setSocietiesQuery] = useState('');
  const [societiesRegion, setSocietiesRegion] = useState('ALL');
  const [selectedSocietyId, setSelectedSocietyId] = useState<string>('');

  // Auth / Claim modal state
  const [authModal, setAuthModal] = useState<AuthModalState>({ open: false });

  // Society Claim Form state
  const [claimForm, setClaimForm] = useState({
    society_name: '',
    society_code: '',
    contact_name: '',
    contact_email: '',
    contact_phone: '',
    requested_plan: 'base' as 'base' | 'pro',
    notes: '',
  });
  const [claimSubmitting, setClaimSubmitting] = useState(false);
  const [claimError, setClaimError] = useState('');
  const [claimSuccess, setClaimSuccess] = useState(false);

  useEffect(() => {
    if (isPreview) return;
    let active = true;
    setLoadingPublic(true);
    setLoadError('');
    Promise.all([
      fetch('/api/public/calendar').then((r) => (r.ok ? r.json() : Promise.reject(new Error('calendar')))),
      fetch('/api/public/societies').then((r) => (r.ok ? r.json() : Promise.reject(new Error('societies')))),
    ])
      .then(([calData, socData]) => {
        if (!active) return;
        setFetchedEvents(Array.isArray(calData) ? calData : []);
        setFetchedSocieties(Array.isArray(socData) ? socData : []);
      })
      .catch(() => {
        if (!active) return;
        setLoadError(
          isIt
            ? 'Impossibile caricare i dati pubblici al momento.'
            : 'Unable to load public data right now.'
        );
      })
      .finally(() => {
        if (active) setLoadingPublic(false);
      });
    return () => {
      active = false;
    };
  }, [isPreview, isIt]);

  const rawEvents = isPreview ? (propEvents || []) : fetchedEvents;
  const rawSocieties = isPreview ? (propSocieties || []) : fetchedSocieties;

  const isLight = theme === 'light';
  const isMobilePreview = isPreview && viewport === 'mobile';

  // Neutral palette immune to global html.light-theme !important overrides
  const t = useMemo(
    () =>
      isLight
        ? {
            canvas: 'bg-neutral-50 text-neutral-900',
            surface: 'bg-[#ffffff] border-neutral-200',
            surfaceAlt: 'bg-neutral-100 border-neutral-200',
            header: 'bg-[#ffffff]/95 border-neutral-200',
            textPrimary: 'text-neutral-900',
            textSecondary: 'text-neutral-600',
            textMuted: 'text-neutral-500',
            textHover: 'hover:text-neutral-900',
            divider: 'border-neutral-200',
            input: 'bg-[#ffffff] border-neutral-300 text-neutral-900 placeholder:text-neutral-400',
            accentText: 'text-[#c2410c]',
            accentBg: 'bg-orange-600 hover:bg-orange-700 text-[#ffffff]',
            ghostBtn: 'border-neutral-300 text-neutral-800 hover:bg-neutral-100',
            navTrack: 'bg-neutral-100 border-neutral-200',
            navActive: 'bg-orange-600 text-[#ffffff] shadow-sm',
            navIdle: 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70',
            footerBg: 'bg-neutral-100 border-neutral-200',
            modalBg: 'bg-[#ffffff] border-neutral-200 text-neutral-900',
          }
        : {
            canvas: 'bg-neutral-950 text-neutral-100',
            surface: 'bg-neutral-900 border-neutral-800',
            surfaceAlt: 'bg-neutral-900/60 border-neutral-800',
            header: 'bg-neutral-950/95 border-neutral-800',
            textPrimary: 'text-[#ffffff]',
            textSecondary: 'text-neutral-300',
            textMuted: 'text-neutral-400',
            textHover: 'hover:text-[#ffffff]',
            divider: 'border-neutral-800',
            input: 'bg-neutral-950 border-neutral-700 text-[#ffffff] placeholder:text-neutral-500',
            accentText: 'text-[#fb923c]',
            accentBg: 'bg-orange-600 hover:bg-orange-500 text-[#ffffff]',
            ghostBtn: 'border-neutral-700 text-neutral-200 hover:bg-neutral-800',
            navTrack: 'bg-neutral-900 border-neutral-800',
            navActive: 'bg-orange-600 text-[#ffffff] shadow-sm',
            navIdle: 'text-neutral-400 hover:text-[#ffffff] hover:bg-neutral-800/70',
            footerBg: 'bg-neutral-950 border-neutral-800',
            modalBg: 'bg-neutral-900 border-neutral-800 text-[#ffffff]',
          },
    [isLight]
  );

  // Clean public societies (zero PII)
  const cleanSocieties = useMemo(() => {
    return rawSocieties
      .filter((s) => {
        const name = String(s.name || '').trim().toUpperCase();
        return Boolean(name) && !EXCLUDED_SOCIETY_TOKENS.has(name);
      })
      .map((s) => ({
        ...s,
        name: String(s.name || '').trim(),
        regionLabel: normalizeRegionLabel(s.region),
        disciplineList: parseDisciplines(s.disciplines),
        safeWebsite: toSafeExternalUrl(s.website),
        safeMaps: toSafeExternalUrl(s.google_maps_link),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'it'));
  }, [rawSocieties]);

  const regions = useMemo(() => {
    const set = new Set<string>();
    cleanSocieties.forEach((s) => {
      if (s.regionLabel) set.add(s.regionLabel);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'it'));
  }, [cleanSocieties]);

  const publicEvents = useMemo(() => {
    return rawEvents.filter((ev) => {
      const vis = String(ev.visibility || '').trim().toLowerCase();
      return Boolean(ev.is_public) || vis === 'pubblica' || vis === 'public';
    });
  }, [rawEvents]);

  const todayIso = useMemo(() => new Date().toISOString().split('T')[0], []);
  const currentYearStr = useMemo(() => String(new Date().getFullYear()), []);
  const nextYearStr = useMemo(() => String(new Date().getFullYear() + 1), []);

  const isResultOngoing = (ev: SocietyEvent) => {
    const endDate = String(ev.end_date || ev.start_date || '').split('T')[0];
    return Boolean(endDate) && endDate >= todayIso;
  };

  const resultsEvents = useMemo(() => {
    return publicEvents
      .filter((ev) => Boolean(ev.is_public))
      .sort((a, b) => {
        const oa = isResultOngoing(a);
        const ob = isResultOngoing(b);
        if (oa !== ob) return oa ? -1 : 1;
        return oa
          ? String(a.start_date || '').localeCompare(String(b.start_date || ''))
          : String(b.start_date || '').localeCompare(String(a.start_date || ''));
      });
  }, [publicEvents, todayIso]);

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

  const disciplines = useMemo(() => {
    const set = new Set<string>();
    publicEvents.forEach((ev) => {
      if (ev.discipline) set.add(ev.discipline);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'it'));
  }, [publicEvents]);

  const upcomingEventsCount = useMemo(() => {
    return publicEvents.filter((ev) => {
      const endDate = String(ev.end_date || ev.start_date || '').split('T')[0];
      return Boolean(endDate) && endDate >= todayIso;
    }).length;
  }, [publicEvents, todayIso]);

  // Events filtered by search query & discipline (used by Calendar monthly grid)
  const calendarBaseEvents = useMemo(() => {
    const q = eventsQuery.trim().toLowerCase();
    return publicEvents.filter((ev) => {
      if (eventsDiscipline !== 'ALL' && ev.discipline !== eventsDiscipline) return false;
      if (!q) return true;
      return (
        String(ev.name || '').toLowerCase().includes(q) ||
        String(ev.location || '').toLowerCase().includes(q) ||
        String(ev.region || '').toLowerCase().includes(q)
      );
    });
  }, [publicEvents, eventsQuery, eventsDiscipline]);

  const hasCurrentYearUpcoming = useMemo(() => {
    return publicEvents.some((ev) => {
      const endDate = String(ev.end_date || ev.start_date || '').split('T')[0];
      return getEventYear(ev) === currentYearStr && Boolean(endDate) && endDate >= todayIso;
    });
  }, [publicEvents, currentYearStr, todayIso]);

  const listYearStr = useMemo(() => {
    if (eventsPeriod === 'upcoming' && !hasCurrentYearUpcoming) {
      return nextYearStr;
    }
    return currentYearStr;
  }, [eventsPeriod, hasCurrentYearUpcoming, currentYearStr, nextYearStr]);

  const nextUpcomingEvent = useMemo(() => {
    return (
      publicEvents
        .filter((ev) => {
          const endDate = String(ev.end_date || ev.start_date || '').split('T')[0];
          return Boolean(endDate) && endDate >= todayIso;
        })
        .sort((a, b) => String(a.start_date || '').localeCompare(String(b.start_date || '')))[0] || null
    );
  }, [publicEvents, todayIso]);

  const nextUpcomingEventId = nextUpcomingEvent ? nextUpcomingEvent.id : null;

  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const totalDays = new Date(year, month + 1, 0).getDate();
    const rawFirst = new Date(year, month, 1).getDay();
    const firstOffset = rawFirst === 0 ? 6 : rawFirst - 1;
    const totalSlots = Math.ceil((totalDays + firstOffset) / 7) * 7;

    const slots: { day: number | null; date: string | null; isCurrentMonth: boolean }[] = [];
    for (let i = 0; i < totalSlots; i++) {
      const dayNum = i - firstOffset + 1;
      if (dayNum > 0 && dayNum <= totalDays) {
        const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
        slots.push({ day: dayNum, date: dateStr, isCurrentMonth: true });
      } else {
        slots.push({ day: null, date: null, isCurrentMonth: false });
      }
    }
    return slots;
  }, [calendarMonth]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, SocietyEvent[]> = {};
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const totalDays = new Date(year, month + 1, 0).getDate();

    for (let d = 1; d <= totalDays; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      calendarBaseEvents.forEach((ev) => {
        const start = String(ev.start_date || '').split('T')[0];
        const end = String(ev.end_date || ev.start_date || '').split('T')[0];
        if (start && dateStr >= start && dateStr <= (end || start)) {
          if (!map[dateStr]) map[dateStr] = [];
          map[dateStr].push(ev);
        }
      });
    }
    return map;
  }, [calendarBaseEvents, calendarMonth]);

  const changeCalendarMonth = (offset: number) => {
    setCalendarMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + offset, 1));
    setSelectedDay(null);
  };

  // List view filtered events: scoped to current year (or next year if no upcoming in current year), max 20 for 'past'
  const filteredCalendar = useMemo(() => {
    const list = calendarBaseEvents.filter((ev) => {
      if (getEventYear(ev) !== listYearStr) return false;
      const endDate = String(ev.end_date || ev.start_date || '').split('T')[0];
      if (eventsPeriod === 'upcoming' && endDate && endDate < todayIso) return false;
      if (eventsPeriod === 'past' && endDate && endDate >= todayIso) return false;
      return true;
    });
    const sorted = list.sort((a, b) =>
      eventsPeriod === 'past'
        ? String(b.start_date || '').localeCompare(String(a.start_date || ''))
        : String(a.start_date || '').localeCompare(String(b.start_date || ''))
    );
    return eventsPeriod === 'past' ? sorted.slice(0, 20) : sorted;
  }, [calendarBaseEvents, listYearStr, eventsPeriod, todayIso]);

  const filteredSocieties = useMemo(() => {
    const q = societiesQuery.trim().toLowerCase();
    return cleanSocieties.filter((s) => {
      if (societiesRegion !== 'ALL' && s.regionLabel !== societiesRegion) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        String(s.city || '').toLowerCase().includes(q) ||
        String(s.code || '').toLowerCase().includes(q) ||
        s.regionLabel.toLowerCase().includes(q)
      );
    });
  }, [cleanSocieties, societiesQuery, societiesRegion]);

  const previewClub = useMemo(() => {
    if (!cleanSocieties.length) return null;
    if (selectedSocietyId) {
      const found = cleanSocieties.find((s) => String(s.id || s.name) === selectedSocietyId);
      if (found) return found;
    }
    return cleanSocieties[0];
  }, [cleanSocieties, selectedSocietyId]);

  const previewClubEvents = useMemo(() => {
    if (!previewClub) return [];
    const target = previewClub.name.toLowerCase();
    return publicEvents
      .filter((ev) => String(ev.location || '').trim().toLowerCase() === target)
      .slice(0, 4);
  }, [previewClub, publicEvents]);

  const openClaimModal = (prefill?: { name?: string; code?: string; plan?: 'base' | 'pro' }) => {
    setClaimError('');
    setClaimSuccess(false);
    setClaimForm({
      society_name: prefill?.name || '',
      society_code: prefill?.code || '',
      contact_name: '',
      contact_email: '',
      contact_phone: '',
      requested_plan: prefill?.plan || 'base',
      notes: '',
    });
    setAuthModal({
      open: true,
      role: 'society',
      mode: 'claim',
      prefillName: prefill?.name,
      prefillCode: prefill?.code,
      prefillPlan: prefill?.plan,
    });
  };

  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaimError('');
    setClaimSubmitting(true);
    try {
      const res = await fetch('/api/public/society-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(claimForm),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.error ||
            (isIt ? 'Errore durante l’invio della richiesta.' : 'Error sending request.')
        );
      }
      setClaimSuccess(true);
    } catch (err: any) {
      setClaimError(
        err?.message || (isIt ? 'Impossibile inviare la richiesta.' : 'Unable to send request.')
      );
    } finally {
      setClaimSubmitting(false);
    }
  };

  const navItems: { id: ShowcaseSection; label: string; icon: string }[] = [
    { id: 'home', label: isIt ? 'Home' : 'Home', icon: 'fa-house' },
    { id: 'results', label: isIt ? 'Risultati' : 'Results', icon: 'fa-trophy' },
    { id: 'events', label: isIt ? 'Calendario Gare' : 'Event Calendar', icon: 'fa-calendar-days' },
    { id: 'societies', label: isIt ? 'Campi' : 'Clubs', icon: 'fa-location-dot' },
    { id: 'clubs', label: isIt ? 'Per le Società' : 'For Clubs', icon: 'fa-shield-halved' },
  ];

  const handleNavigateSection = (next: ShowcaseSection) => {
    setSection(next);
    setViewingResultEvent(null);
    setOdtError('');
    if (typeof window !== 'undefined' && !isPreview) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const containerPadding = isMobilePreview ? 'px-3.5' : 'px-3.5 sm:px-6 lg:px-8';
  const maxWrap = isMobilePreview
    ? 'max-w-[390px] w-full mx-auto border-x shadow-2xl min-h-[760px] overflow-x-clip'
    : 'w-full overflow-x-clip';

  return (
    <div className={`${t.canvas} min-h-screen flex flex-col overflow-x-clip`}>
      {/* Admin Preview Toolbar (only rendered inside Admin Console) */}
      {isPreview && (
        <div className="sticky top-0 z-50 bg-neutral-900 border-b border-neutral-800 px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[#ffffff]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onExitPreview}
              className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-[#ffffff] flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <i className="fas fa-arrow-left text-[11px]"></i>
              <span>{isIt ? 'Torna alla Console' : 'Back to Console'}</span>
            </button>
            <span className="text-xs font-semibold text-neutral-300 truncate hidden sm:inline">
              {isReleaseEnabled
                ? isIt
                  ? 'Stato pubblico: Vetrina ATTIVA'
                  : 'Public status: Showcase LIVE'
                : isIt
                  ? 'Stato pubblico: SPENTA (in attesa di rilascio)'
                  : 'Public status: OFF (awaiting release)'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="inline-flex rounded-lg border border-neutral-700 overflow-hidden">
              <button
                type="button"
                onClick={() => setViewport('desktop')}
                className={`px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap ${
                  viewport === 'desktop' ? 'bg-orange-600 text-[#ffffff]' : 'bg-neutral-950 text-neutral-300'
                }`}
              >
                <i className="fas fa-desktop"></i>
                <span className="hidden sm:inline ml-1.5">Desktop</span>
              </button>
              <button
                type="button"
                onClick={() => setViewport('mobile')}
                className={`px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap ${
                  viewport === 'mobile' ? 'bg-orange-600 text-[#ffffff]' : 'bg-neutral-950 text-neutral-300'
                }`}
              >
                <i className="fas fa-mobile-screen-button"></i>
                <span className="hidden sm:inline ml-1.5">Mobile</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              className="px-2.5 py-1.5 rounded-lg bg-neutral-950 border border-neutral-700 text-xs font-semibold text-neutral-200 hover:text-[#ffffff] whitespace-nowrap shrink-0"
              title={isIt ? 'Cambia tema anteprima' : 'Toggle preview theme'}
            >
              <i className={`fas ${isLight ? 'fa-moon' : 'fa-sun'}`}></i>
            </button>
          </div>
        </div>
      )}

      {/* Main Showcase Frame */}
      <div className={`${maxWrap} ${t.canvas} ${t.divider} flex-1 flex flex-col`}>
        {/* Compact Sticky Public Header */}
        <header className={`${t.header} ${t.divider} border-b sticky ${isPreview ? 'top-[52px]' : 'top-0'} z-40 backdrop-blur-md`}>
          <div className={`max-w-7xl mx-auto ${containerPadding}`}>
            {/* Top row: Brand on top (and left on desktop), Language & Auth below logo on mobile */}
            <div
              className={`py-2.5 flex flex-col gap-2.5 ${
                isMobilePreview ? '' : 'sm:py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4'
              }`}
            >
              <div className="flex items-center justify-between gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => handleNavigateSection('home')}
                  className="flex items-center gap-2 min-w-0 text-left"
                >
                  <img src="/icon.svg" alt="Clay Performance" className="w-8 h-8 rounded-lg shrink-0" />
                  <span className={`font-black text-sm sm:text-base tracking-tight uppercase truncate ${t.textPrimary}`}>
                    Clay <span className={t.accentText}>Performance</span>
                  </span>
                </button>

                {!isPreview && (
                  <button
                    type="button"
                    onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                    className={`w-8 h-8 rounded-lg border ${t.divider} ${t.textMuted} ${t.textHover} flex items-center justify-center shrink-0 sm:hidden`}
                    aria-label={isIt ? 'Cambia tema' : 'Toggle theme'}
                  >
                    <i className={`fas ${isLight ? 'fa-moon' : 'fa-sun'} text-xs`}></i>
                  </button>
                )}
              </div>

              <div
                className={`flex items-center gap-1.5 w-full min-w-0 ${
                  isMobilePreview ? '' : 'sm:w-auto sm:gap-2'
                }`}
              >
                {/* Language Switcher IT | EN */}
                <div
                  className={`inline-flex rounded-lg border ${t.divider} overflow-hidden shrink-0`}
                  role="group"
                  aria-label={isIt ? 'Lingua' : 'Language'}
                >
                  <button
                    type="button"
                    onClick={() => setLanguage('it')}
                    className={`px-2.5 py-2 text-[11px] font-bold transition-colors whitespace-nowrap ${
                      language === 'it'
                        ? 'bg-orange-600 text-[#ffffff]'
                        : `${t.textMuted} ${t.textHover}`
                    }`}
                  >
                    IT
                  </button>
                  <button
                    type="button"
                    onClick={() => setLanguage('en')}
                    className={`px-2.5 py-2 text-[11px] font-bold transition-colors whitespace-nowrap ${
                      language === 'en'
                        ? 'bg-orange-600 text-[#ffffff]'
                        : `${t.textMuted} ${t.textHover}`
                    }`}
                  >
                    EN
                  </button>
                </div>

                {!isPreview && (
                  <button
                    type="button"
                    onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                    className={`w-9 h-9 rounded-lg border ${t.divider} ${t.textMuted} ${t.textHover} hidden sm:flex items-center justify-center shrink-0`}
                    aria-label={isIt ? 'Cambia tema' : 'Toggle theme'}
                  >
                    <i className={`fas ${isLight ? 'fa-moon' : 'fa-sun'} text-xs`}></i>
                  </button>
                )}

                {onBackToApp ? (
                  <button
                    type="button"
                    onClick={onBackToApp}
                    className={`${
                      isMobilePreview ? 'flex-1' : 'flex-1 sm:flex-initial'
                    } min-w-0 px-3 py-2 rounded-lg text-xs font-bold ${t.accentBg} whitespace-nowrap flex items-center justify-center gap-1.5`}
                  >
                    <i className="fas fa-arrow-left text-[11px] shrink-0"></i>
                    <span className="truncate">{isIt ? 'Torna all’app' : 'Back to app'}</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setAuthModal({ open: true, role: 'shooter', mode: 'login' })}
                      className={`${
                        isMobilePreview ? 'flex-1' : 'flex-1 sm:flex-initial'
                      } min-w-0 px-3 py-2 rounded-lg text-xs font-bold ${t.accentBg} whitespace-nowrap flex items-center justify-center gap-1.5`}
                    >
                      <i className="fas fa-user text-[11px] shrink-0"></i>
                      <span className="truncate">{isIt ? 'Tiratore' : 'Shooter'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setAuthModal({ open: true, role: 'society', mode: 'login' })}
                      className={`${
                        isMobilePreview ? 'flex-1' : 'flex-1 sm:flex-initial'
                      } min-w-0 px-3 py-2 rounded-lg border text-xs font-bold ${t.ghostBtn} whitespace-nowrap flex items-center justify-center gap-1.5`}
                    >
                      <i className="fas fa-shield-halved text-[11px] shrink-0"></i>
                      <span className="truncate">{isIt ? 'Società' : 'Club'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Second row: GarePage-style segmented focus nav with automatic horizontal centering */}
            <div className="pb-2.5">
              <nav
                ref={navRef}
                className={`flex items-center p-1 rounded-xl border gap-1 overflow-x-auto no-scrollbar scroll-shadows ${t.navTrack}`}
                aria-label={isIt ? 'Navigazione principale' : 'Main navigation'}
              >
                {navItems.map((item) => {
                  const active = section === item.id;
                  return (
                    <button
                      key={item.id}
                      data-nav={item.id}
                      type="button"
                      onClick={() => handleNavigateSection(item.id)}
                      className={`px-3 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 ${
                        isMobilePreview ? 'min-w-[88px]' : 'min-w-[92px] sm:flex-1'
                      } ${active ? t.navActive : t.navIdle}`}
                    >
                      <i className={`fas ${item.icon} text-[11px]`}></i>
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
          </div>
        </header>

        {/* Body Content */}
        <main className="flex-1">
          {loadError && !isPreview && (
            <div className={`max-w-7xl mx-auto ${containerPadding} pt-4`}>
              <div className="p-3 rounded-xl border border-red-500/30 bg-red-950/30 text-red-200 text-xs flex items-center gap-2">
                <i className="fas fa-circle-exclamation"></i>
                <span>{loadError}</span>
              </div>
            </div>
          )}

          {/* HOME */}
          {section === 'home' && (
            <div className="space-y-10 sm:space-y-16 pb-12 sm:pb-16">
              {/* Hero */}
              <section className="relative overflow-hidden border-b border-neutral-800">
                <img
                  src={heroClayRange}
                  alt={isIt ? 'Campo di tiro a volo al tramonto' : 'Clay target shooting range at sunset'}
                  className="absolute inset-0 w-full h-full object-cover object-center"
                  referrerPolicy="no-referrer"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(105deg, rgba(10,10,10,0.92) 0%, rgba(10,10,10,0.78) 52%, rgba(10,10,10,0.45) 100%)',
                  }}
                />
                <div className={`relative max-w-7xl mx-auto ${containerPadding} ${isMobilePreview ? 'py-10' : 'py-12 sm:py-20 lg:py-24'}`}>
                  <div className="max-w-2xl space-y-5">
                    <div className="text-xs font-bold uppercase tracking-[0.2em] text-[#fdba74]">
                      {isIt ? 'Tiro a Volo · Italia' : 'Clay Target Shooting · Italy'}
                    </div>
                    <h1 className={`${isMobilePreview ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl lg:text-5xl'} font-black tracking-tight leading-[1.1] text-[#ffffff] text-balance`}>
                      {isIt
                        ? 'Il tuo diario di tiro gratuito, il calendario gare e la casa digitale delle società.'
                        : 'Your free shooting logbook, competition calendar, and digital home for clubs.'}
                    </h1>
                    <p className="text-sm sm:text-base text-neutral-200 leading-relaxed max-w-xl">
                      {isIt
                        ? 'Registra gare e allenamenti, monitora medie, cartucce e indice RTE, e scopri le prossime competizioni sui campi italiani.'
                        : 'Track competitions and practice, monitor averages, cartridges and RTE index, and explore upcoming events across Italian clubs.'}
                    </p>

                    <div className={`flex flex-col ${isMobilePreview ? '' : 'sm:flex-row'} gap-2.5 sm:gap-3 pt-1`}>
                      <button
                        type="button"
                        onClick={() => handleNavigateSection('events')}
                        className="min-h-[46px] px-5 rounded-xl bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-sm font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <i className="fas fa-calendar-days"></i>
                        <span>{isIt ? 'Calendario Gare' : 'Event Calendar'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAuthModal({ open: true, role: 'shooter', mode: 'activate' })}
                        className="min-h-[46px] px-5 rounded-xl bg-[#ffffff]/10 hover:bg-[#ffffff]/20 border border-[#ffffff]/30 text-[#ffffff] text-sm font-bold flex items-center justify-center gap-2 backdrop-blur-sm transition-colors whitespace-nowrap"
                      >
                        <i className="fas fa-user-check"></i>
                        <span>{isIt ? 'Attiva Profilo Tiratore' : 'Activate Shooter Profile'}</span>
                      </button>
                    </div>

                    {/* Crisp 4-KPI strip */}
                    <div className={`grid ${isMobilePreview ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'} gap-4 sm:gap-6 pt-6 border-t border-[#ffffff]/15 max-w-2xl`}>
                      <div>
                        <div className="text-xl sm:text-2xl font-black text-[#ffffff] tabular-nums">
                          {upcomingEventsCount}
                        </div>
                        <div className="text-[11px] text-neutral-300 font-medium">
                          {isIt ? 'Prossime gare' : 'Upcoming events'}
                        </div>
                      </div>
                      <div>
                        <div className="text-xl sm:text-2xl font-black text-[#ffffff] tabular-nums">
                          {cleanSocieties.length}
                        </div>
                        <div className="text-[11px] text-neutral-300 font-medium">
                          {isIt ? 'Campi mappati' : 'Mapped clubs'}
                        </div>
                      </div>
                      <div>
                        <div className="text-xl sm:text-2xl font-black text-[#ffffff] tabular-nums">
                          {regions.length}
                        </div>
                        <div className="text-[11px] text-neutral-300 font-medium">
                          {isIt ? 'Regioni coperte' : 'Regions covered'}
                        </div>
                      </div>
                      <div>
                        <div className="text-xl sm:text-2xl font-black text-[#ffffff] tabular-nums">
                          {disciplines.length}
                        </div>
                        <div className="text-[11px] text-neutral-300 font-medium">
                          {isIt ? 'Discipline attive' : 'Active disciplines'}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* Access Split: Tiratore (Free) vs Società (Hybrid) */}
              <section className={`max-w-7xl mx-auto ${containerPadding}`}>
                <div className={`grid ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'} gap-4 sm:gap-6`}>
                  {/* Tiratore Card */}
                  <div className={`${t.surface} border rounded-2xl overflow-hidden flex flex-col`}>
                    <div className="relative h-40 sm:h-48 overflow-hidden">
                      <img
                        src={bentoShootersField}
                        alt={isIt ? 'Tiratori in pedana' : 'Shooters on the firing line'}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <div
                        className="absolute inset-0"
                        style={{ background: 'linear-gradient(to top, rgba(10,10,10,0.85), rgba(10,10,10,0.15))' }}
                      />
                      <div className="absolute bottom-3 left-4 right-4">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-[#fdba74]">
                          {isIt ? 'Sempre gratuito' : 'Always free'}
                        </div>
                        <h2 className="text-xl font-black text-[#ffffff]">
                          {isIt ? 'Area Tiratore' : 'Shooter Area'}
                        </h2>
                      </div>
                    </div>
                    <div className="p-4 sm:p-6 flex-1 flex flex-col justify-between gap-5">
                      <ul className={`space-y-2 text-xs sm:text-sm ${t.textSecondary}`}>
                        <li className="flex items-start gap-2.5">
                          <i className={`fas fa-check mt-0.5 ${t.accentText}`}></i>
                          <span>{isIt ? 'Storico gare, allenamenti, serie e medie.' : 'Competition history, training, and averages.'}</span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <i className={`fas fa-check mt-0.5 ${t.accentText}`}></i>
                          <span>{isIt ? 'Indice RTE e report stagionali personali.' : 'RTE index and personal season reports.'}</span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <i className={`fas fa-check mt-0.5 ${t.accentText}`}></i>
                          <span>{isIt ? 'Magazzino cartucce e sfide tra amici.' : 'Cartridge stock and friend challenges.'}</span>
                        </li>
                      </ul>

                      <div className={`grid ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-2'} gap-2`}>
                        <button
                          type="button"
                          onClick={() => setAuthModal({ open: true, role: 'shooter', mode: 'activate' })}
                          className={`min-h-[44px] px-4 rounded-xl text-xs font-bold ${t.accentBg} whitespace-nowrap`}
                        >
                          {isIt ? 'Attiva profilo' : 'Activate profile'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setAuthModal({ open: true, role: 'shooter', mode: 'register' })}
                          className={`min-h-[44px] px-4 rounded-xl border text-xs font-bold ${t.ghostBtn} whitespace-nowrap`}
                        >
                          {isIt ? 'Registrati gratis' : 'Register free'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Società Card */}
                  <div className={`${t.surface} border rounded-2xl overflow-hidden flex flex-col`}>
                    <div className="relative h-40 sm:h-48 overflow-hidden">
                      <img
                        src={bentoClayScoreboard}
                        alt={isIt ? 'Tabellone risultati di tiro' : 'Clay shooting scoreboard'}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <div
                        className="absolute inset-0"
                        style={{ background: 'linear-gradient(to top, rgba(10,10,10,0.85), rgba(10,10,10,0.15))' }}
                      />
                      <div className="absolute bottom-3 left-4 right-4">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-[#fdba74]">
                          {isIt ? 'Base gratuito · Pro annuale' : 'Free Base · Annual Pro'}
                        </div>
                        <h2 className="text-xl font-black text-[#ffffff]">
                          {isIt ? 'Area Società' : 'Club Area'}
                        </h2>
                      </div>
                    </div>
                    <div className="p-4 sm:p-6 flex-1 flex flex-col justify-between gap-5">
                      <ul className={`space-y-2 text-xs sm:text-sm ${t.textSecondary}`}>
                        <li className="flex items-start gap-2.5">
                          <i className={`fas fa-check mt-0.5 ${t.accentText}`}></i>
                          <span>{isIt ? 'Base: scheda campo, gare ed elenco propri tiratori.' : 'Base: club sheet, events, and member roster.'}</span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <i className={`fas fa-check mt-0.5 ${t.accentText}`}></i>
                          <span>{isIt ? 'Pro: risultati tiratori, RTE e dashboard.' : 'Pro: shooter results, RTE, and analytics.'}</span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <i className={`fas fa-check mt-0.5 ${t.accentText}`}></i>
                          <span>{isIt ? 'Pro: iscrizioni, batterie, pettorali e sponsor QR.' : 'Pro: entries, squads, bibs, and QR sponsors.'}</span>
                        </li>
                      </ul>

                      <div className={`grid ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-2'} gap-2`}>
                        <button
                          type="button"
                          onClick={() => handleNavigateSection('clubs')}
                          className={`min-h-[44px] px-4 rounded-xl text-xs font-bold ${t.accentBg} whitespace-nowrap`}
                        >
                          {isIt ? 'Scopri piani' : 'Explore plans'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setAuthModal({ open: true, role: 'society', mode: 'login' })}
                          className={`min-h-[44px] px-4 rounded-xl border text-xs font-bold ${t.ghostBtn} whitespace-nowrap`}
                        >
                          {isIt ? 'Login Società' : 'Club Login'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* Quick Preview: Recent Results & Upcoming Events */}
              <section className={`max-w-7xl mx-auto ${containerPadding}`}>
                <div className="flex items-end justify-between gap-4 mb-4">
                  <h2 className={`text-lg sm:text-2xl font-black tracking-tight ${t.textPrimary}`}>
                    {isIt ? 'Ultime gare pubbliche' : 'Latest public events'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => handleNavigateSection('results')}
                    className={`text-xs font-bold ${t.accentText} hover:underline whitespace-nowrap shrink-0`}
                  >
                    {isIt ? 'Vedi tutte' : 'View all'}
                  </button>
                </div>

                <div className={`grid ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-3'} gap-3 sm:gap-4`}>
                  {resultsEvents.slice(0, 3).map((ev) => {
                    const dp = formatDateParts(ev.start_date, language);
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => {
                          setSection('results');
                          setViewingResultEvent(ev);
                          if (typeof window !== 'undefined' && !isPreview) {
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }
                        }}
                        className={`${t.surface} border rounded-2xl p-4 flex items-start gap-3.5 text-left transition-colors hover:border-orange-500/50`}
                      >
                        <div className={`w-12 h-14 rounded-xl ${t.surfaceAlt} border flex flex-col items-center justify-center shrink-0 tabular-nums`}>
                          <span className={`text-base font-black leading-none ${t.textPrimary}`}>{dp.day}</span>
                          <span className={`text-[10px] font-bold mt-1 ${t.accentText}`}>{dp.month}</span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className={`text-sm font-bold truncate ${t.textPrimary}`}>{ev.name}</div>
                          <div className={`text-xs mt-1 truncate ${t.textMuted}`}>
                            {ev.location}
                          </div>
                          <div className={`text-[11px] font-semibold mt-2 flex items-center gap-2 ${t.textSecondary}`}>
                            <span>{getDisciplineAcronym(ev.discipline)}</span>
                            <span className={t.textMuted}>·</span>
                            <span className="tabular-nums">{ev.targets} {isIt ? 'pt' : 'tgts'}</span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                  {resultsEvents.length === 0 && (
                    <div className={`${t.surface} border rounded-2xl p-6 text-center text-xs ${t.textMuted} md:col-span-3`}>
                      {loadingPublic
                        ? isIt
                          ? 'Caricamento gare...'
                          : 'Loading events...'
                        : isIt
                          ? 'Nessuna gara pubblica al momento.'
                          : 'No public events right now.'}
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* RESULTS (Unified Live Standings + ODT Portal) */}
          {section === 'results' && (
            <section className={`max-w-7xl mx-auto ${containerPadding} py-6 sm:py-10 space-y-5`}>
              {viewingResultEvent ? (
                <div className="space-y-4">
                  <div className={`${t.surface} border rounded-2xl p-4 flex ${isMobilePreview ? 'flex-col items-stretch' : 'flex-col sm:flex-row sm:items-center'} justify-between gap-3`}>
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => setViewingResultEvent(null)}
                        className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-bold ${t.ghostBtn} whitespace-nowrap shrink-0 flex items-center gap-2`}
                      >
                        <i className="fas fa-arrow-left text-[11px]"></i>
                        <span>{isIt ? 'Torna alle classifiche' : 'Back to standings'}</span>
                      </button>
                      <div className="min-w-0">
                        <div className={`text-sm sm:text-base font-black truncate ${t.textPrimary}`}>
                          {viewingResultEvent.name}
                        </div>
                        <div className={`text-xs mt-0.5 ${t.textMuted} flex flex-wrap items-center gap-x-2 gap-y-0.5`}>
                          <span>{formatDateRange(viewingResultEvent.start_date, viewingResultEvent.end_date, language)}</span>
                          <span>·</span>
                          <span>{viewingResultEvent.location}</span>
                          <span>·</span>
                          <span>{getDisciplineAcronym(viewingResultEvent.discipline)}</span>
                        </div>
                      </div>
                    </div>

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
                    themeMode={theme}
                    societies={cleanSocieties}
                    onClose={() => setViewingResultEvent(null)}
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

                    {/* Segmented Status Switch: Tutte | In corso | Concluse */}
                    <div className={`grid grid-cols-3 sm:inline-flex rounded-xl border ${t.divider} p-1 shrink-0`}>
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

                  <div className={`${t.surface} border rounded-2xl divide-y ${t.divider} overflow-hidden`}>
                    {filteredResults.map((ev) => {
                      const ongoing = isResultOngoing(ev);
                      const isValidated = ev.status === 'validated';
                      return (
                        <div
                          key={ev.id}
                          className={`p-4 flex ${isMobilePreview ? 'flex-col items-stretch' : 'flex-col sm:flex-row sm:items-center'} justify-between gap-3`}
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

                            <div className={`text-xs mt-1 ${t.textMuted} flex flex-wrap items-center gap-x-2 gap-y-0.5`}>
                              <span>{formatDateRange(ev.start_date, ev.end_date, language)}</span>
                              <span>·</span>
                              <span>
                                {ev.location}
                                {ev.society_code ? ` (${ev.society_code})` : ''}
                              </span>
                              {ev.region && (
                                <>
                                  <span>·</span>
                                  <span>{normalizeRegionLabel(ev.region)}</span>
                                </>
                              )}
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
                              onClick={() => setViewingResultEvent(ev)}
                              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-bold ${t.accentBg} whitespace-nowrap flex items-center gap-1.5`}
                            >
                              <i className="fas fa-trophy text-[11px]"></i>
                              <span>{isIt ? 'Classifica' : 'Standings'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {filteredResults.length === 0 && (
                      <div className={`p-8 text-center text-sm ${t.textMuted}`}>
                        {loadingPublic
                          ? isIt
                            ? 'Caricamento classifiche...'
                            : 'Loading standings...'
                          : isIt
                            ? 'Nessuna classifica trovata per i filtri selezionati.'
                            : 'No standings found for the selected filters.'}
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          )}

          {/* CALENDAR & EVENT LIST */}
          {section === 'events' && (
            <section className={`max-w-7xl mx-auto ${containerPadding} py-6 sm:py-10 space-y-5`}>
              <div className={`flex ${isMobilePreview ? 'flex-col items-stretch' : 'flex-col sm:flex-row sm:items-end'} justify-between gap-3`}>
                <div>
                  <h1 className={`text-2xl sm:text-3xl font-black tracking-tight ${t.textPrimary}`}>
                    {isIt ? 'Calendario Gare' : 'Event Calendar'}
                  </h1>
                  <p className={`text-xs sm:text-sm mt-1 ${t.textMuted}`}>
                    {eventsViewMode === 'calendar'
                      ? isIt
                        ? 'Seleziona un giorno per vedere le gare pubbliche in programma.'
                        : 'Select a day to view scheduled public events.'
                      : isIt
                        ? `Stagione ${listYearStr} · ${
                            eventsPeriod === 'past'
                              ? 'Ultime 20 gare concluse'
                              : eventsPeriod === 'upcoming'
                                ? 'Prossime gare'
                                : 'Tutte le gare dell’anno'
                          }`
                        : `Season ${listYearStr} · ${
                            eventsPeriod === 'past'
                              ? 'Latest 20 past events'
                              : eventsPeriod === 'upcoming'
                                ? 'Upcoming events'
                                : 'All year events'
                          }`}
                  </p>
                </div>

                {/* View Mode Toggle: Calendario (default) | Elenco */}
                <div className={`grid grid-cols-2 sm:inline-flex rounded-xl border ${t.divider} p-1 shrink-0`}>
                  <button
                    type="button"
                    onClick={() => setEventsViewMode('calendar')}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap flex items-center justify-center gap-1.5 transition-colors ${
                      eventsViewMode === 'calendar'
                        ? 'bg-orange-600 text-[#ffffff]'
                        : `${t.textMuted} ${t.textHover}`
                    }`}
                  >
                    <i className="fas fa-calendar-days text-[11px]"></i>
                    <span>{isIt ? 'Calendario' : 'Calendar'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEventsViewMode('list')}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap flex items-center justify-center gap-1.5 transition-colors ${
                      eventsViewMode === 'list'
                        ? 'bg-orange-600 text-[#ffffff]'
                        : `${t.textMuted} ${t.textHover}`
                    }`}
                  >
                    <i className="fas fa-list text-[11px]"></i>
                    <span>{isIt ? 'Elenco' : 'List'}</span>
                  </button>
                </div>
              </div>

              {/* Filter Bar */}
              <div className={`flex flex-col ${isMobilePreview ? '' : 'md:flex-row'} gap-2.5`}>
                {eventsViewMode === 'list' && (
                  <div className={`grid grid-cols-3 sm:inline-flex rounded-xl border ${t.divider} p-1 shrink-0`}>
                    {(
                      [
                        { id: 'upcoming', label: isIt ? 'Prossime' : 'Upcoming' },
                        { id: 'past', label: isIt ? 'Concluse' : 'Past' },
                        { id: 'all', label: isIt ? 'Tutte' : 'All' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setEventsPeriod(opt.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                          eventsPeriod === opt.id
                            ? 'bg-orange-600 text-[#ffffff]'
                            : `${t.textMuted} ${t.textHover}`
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}

                <div className="relative flex-1 min-w-0">
                  <i className={`fas fa-search absolute left-3.5 top-1/2 -translate-y-1/2 text-xs ${t.textMuted}`}></i>
                  <input
                    type="text"
                    value={eventsQuery}
                    onChange={(e) => setEventsQuery(e.target.value)}
                    placeholder={isIt ? 'Cerca gara o campo...' : 'Search event or club...'}
                    className={`w-full min-h-[42px] pl-9 pr-3 rounded-xl border text-sm outline-none focus:border-orange-500 ${t.input}`}
                  />
                </div>

                <select
                  value={eventsDiscipline}
                  onChange={(e) => setEventsDiscipline(e.target.value)}
                  className={`w-full ${isMobilePreview ? '' : 'md:w-auto'} min-h-[42px] px-3 rounded-xl border text-sm outline-none focus:border-orange-500 ${t.input}`}
                >
                  <option value="ALL">{isIt ? 'Tutte le discipline' : 'All disciplines'}</option>
                  {disciplines.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              {eventsViewMode === 'calendar' ? (
                <div className={`grid ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'} gap-4 sm:gap-6 items-start`}>
                  {/* Monthly Grid */}
                  <div className={`${isMobilePreview ? '' : 'lg:col-span-7'} ${t.surface} border rounded-2xl p-4 sm:p-6`}>
                    <div className="flex items-center justify-between gap-2 mb-5">
                      <div>
                        <h2 className={`text-lg sm:text-xl font-black uppercase tracking-tight capitalize ${t.textPrimary}`}>
                          {calendarMonth.toLocaleDateString(isIt ? 'it-IT' : 'en-GB', { month: 'long' })}
                        </h2>
                        <div className={`text-xs font-bold tracking-widest ${t.textMuted} tabular-nums`}>
                          {calendarMonth.getFullYear()}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {nextUpcomingEvent?.start_date && (
                          <button
                            type="button"
                            onClick={() => {
                              const targetIso = String(nextUpcomingEvent.start_date).split('T')[0];
                              const d = new Date(`${targetIso}T00:00:00`);
                              if (!Number.isNaN(d.getTime())) {
                                setCalendarMonth(new Date(d.getFullYear(), d.getMonth(), 1));
                                setSelectedDay(targetIso);
                              }
                            }}
                            className={`px-2.5 h-9 rounded-lg border border-emerald-500/40 text-[11px] font-bold ${
                              isLight ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100' : 'text-emerald-300 bg-emerald-950/40 hover:bg-emerald-900/50'
                            } whitespace-nowrap`}
                          >
                            {isIt ? 'Prossima' : 'Next'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const now = new Date();
                            setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                            setSelectedDay(todayIso);
                          }}
                          className={`px-2.5 h-9 rounded-lg border text-[11px] font-bold ${t.ghostBtn} whitespace-nowrap`}
                        >
                          {isIt ? 'Oggi' : 'Today'}
                        </button>
                        <button
                          type="button"
                          onClick={() => changeCalendarMonth(-1)}
                          className={`w-9 h-9 rounded-lg border ${t.ghostBtn} flex items-center justify-center`}
                          aria-label={isIt ? 'Mese precedente' : 'Previous month'}
                        >
                          <i className="fas fa-chevron-left text-xs"></i>
                        </button>
                        <button
                          type="button"
                          onClick={() => changeCalendarMonth(1)}
                          className={`w-9 h-9 rounded-lg border ${t.ghostBtn} flex items-center justify-center`}
                          aria-label={isIt ? 'Mese successivo' : 'Next month'}
                        >
                          <i className="fas fa-chevron-right text-xs"></i>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-7 gap-1.5 mb-2">
                      {(isIt
                        ? ['L', 'M', 'M', 'G', 'V', 'S', 'D']
                        : ['M', 'T', 'W', 'T', 'F', 'S', 'S']
                      ).map((wd, i) => (
                        <div
                          key={i}
                          className={`text-center text-[11px] font-bold uppercase py-1 ${t.textMuted}`}
                        >
                          {wd}
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-7 gap-1.5">
                      {calendarDays.map((slot, idx) => {
                        if (!slot.isCurrentMonth || !slot.date) {
                          return <div key={idx} className="aspect-square" aria-hidden="true" />;
                        }
                        const dayEvents = eventsByDate[slot.date] || [];
                        const hasEvents = dayEvents.length > 0;
                        const isToday = slot.date === todayIso;
                        const isSelected = slot.date === selectedDay;
                        const hasNextUpcoming = dayEvents.some((ev) => ev.id === nextUpcomingEventId);

                        let cellStyle = isLight
                          ? 'bg-neutral-50 border-neutral-200 text-neutral-800 hover:border-neutral-400'
                          : 'bg-neutral-950/70 border-neutral-800 text-neutral-200 hover:border-neutral-600';

                        if (hasEvents) {
                          if (hasNextUpcoming) {
                            cellStyle = isLight
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                              : 'bg-emerald-950/50 border-emerald-500/70 text-emerald-200';
                          } else {
                            cellStyle = isLight
                              ? 'bg-orange-50 border-orange-300 text-orange-950'
                              : 'bg-orange-950/40 border-orange-500/50 text-orange-200';
                          }
                        }

                        if (isSelected) {
                          cellStyle = 'bg-orange-600 border-orange-600 text-[#ffffff] shadow-sm';
                        }

                        return (
                          <button
                            key={slot.date}
                            type="button"
                            onClick={() => setSelectedDay(slot.date)}
                            className={`aspect-square rounded-xl border flex flex-col items-center justify-center relative transition-colors tabular-nums ${cellStyle}`}
                          >
                            <span
                              className={`text-xs sm:text-sm font-bold leading-none ${
                                isToday && !isSelected
                                  ? 'underline decoration-2 decoration-orange-600 underline-offset-4'
                                  : ''
                              }`}
                            >
                              {slot.day}
                            </span>
                            {hasEvents && (
                              <span
                                className={`text-[9px] font-black leading-none mt-1 ${
                                  isSelected ? 'text-[#ffffff]/90' : t.accentText
                                }`}
                              >
                                {dayEvents.length}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Selected Day Details */}
                  <div className={`${isMobilePreview ? '' : 'lg:col-span-5'} ${t.surface} border rounded-2xl p-4 sm:p-6 min-w-0`}>
                    <div className={`flex items-center justify-between gap-2 pb-3 mb-4 border-b ${t.divider}`}>
                      <div className="min-w-0">
                        <div className={`text-xs font-bold uppercase tracking-wider ${t.accentText}`}>
                          {isIt ? 'Gare del giorno' : 'Day events'}
                        </div>
                        <div className={`text-sm font-bold mt-0.5 capitalize truncate ${t.textPrimary}`}>
                          {selectedDay
                            ? formatDateShort(selectedDay, language)
                            : isIt
                              ? 'Seleziona una data'
                              : 'Select a date'}
                        </div>
                      </div>
                      {selectedDay && (
                        <button
                          type="button"
                          onClick={() => setSelectedDay(null)}
                          className={`w-8 h-8 rounded-lg border ${t.divider} ${t.textMuted} ${t.textHover} flex items-center justify-center shrink-0`}
                          aria-label={isIt ? 'Deseleziona giorno' : 'Clear selected day'}
                        >
                          <i className="fas fa-times text-xs"></i>
                        </button>
                      )}
                    </div>

                    {!selectedDay ? (
                      <div className={`py-10 text-center text-xs ${t.textMuted}`}>
                        {isIt
                          ? 'Tocca una data sul calendario per consultare le gare in programma.'
                          : 'Tap a date on the calendar to inspect scheduled events.'}
                      </div>
                    ) : !eventsByDate[selectedDay] || eventsByDate[selectedDay].length === 0 ? (
                      <div className={`py-10 text-center text-xs ${t.textMuted}`}>
                        {isIt ? 'Nessuna gara pubblica in questa data.' : 'No public events on this date.'}
                      </div>
                    ) : (
                      <div className="space-y-3 max-h-[420px] overflow-y-auto no-scrollbar">
                        {eventsByDate[selectedDay].map((ev) => (
                          <div key={ev.id} className={`${t.surfaceAlt} border rounded-xl p-3.5 space-y-1 min-w-0`}>
                            <div className={`text-sm font-bold break-words ${t.textPrimary}`}>{ev.name}</div>
                            <div className={`text-xs ${t.textMuted}`}>
                              {ev.location}{ev.region ? ` · ${normalizeRegionLabel(ev.region)}` : ''}
                            </div>
                            <div className={`text-[11px] font-semibold ${t.textSecondary} flex flex-wrap items-center gap-2 pt-1`}>
                              <span>{getDisciplineAcronym(ev.discipline)}</span>
                              <span className={t.textMuted}>·</span>
                              <span className="tabular-nums">{ev.targets} {isIt ? 'piattelli' : 'targets'}</span>
                              {ev.cost && (
                                <>
                                  <span className={t.textMuted}>·</span>
                                  <span className="tabular-nums">{ev.cost}</span>
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className={`grid ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'} gap-3 sm:gap-4`}>
                  {filteredCalendar.map((ev) => {
                    const dp = formatDateParts(ev.start_date, language);
                    return (
                      <div key={ev.id} className={`${t.surface} border rounded-2xl p-4 flex items-start gap-3.5`}>
                        <div className={`w-12 h-14 rounded-xl ${t.surfaceAlt} border flex flex-col items-center justify-center shrink-0 tabular-nums`}>
                          <span className={`text-base font-black leading-none ${t.textPrimary}`}>{dp.day}</span>
                          <span className={`text-[10px] font-bold mt-1 ${t.accentText}`}>{dp.month}</span>
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className={`text-sm font-bold break-words ${t.textPrimary}`}>{ev.name}</div>
                          <div className={`text-xs ${t.textMuted}`}>
                            {ev.location}{ev.region ? ` · ${normalizeRegionLabel(ev.region)}` : ''}
                          </div>
                          <div className={`text-[11px] font-semibold ${t.textSecondary} flex flex-wrap items-center gap-2 pt-1`}>
                            <span>{getDisciplineAcronym(ev.discipline)}</span>
                            <span className={t.textMuted}>·</span>
                            <span className="tabular-nums">{ev.targets} {isIt ? 'piattelli' : 'targets'}</span>
                            {ev.cost && (
                              <>
                                <span className={t.textMuted}>·</span>
                                <span className="tabular-nums">{ev.cost}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {filteredCalendar.length === 0 && (
                    <div className={`${t.surface} border rounded-2xl p-8 text-center text-sm ${t.textMuted} md:col-span-2`}>
                      {isIt ? 'Nessuna gara trovata per questa selezione.' : 'No events match this selection.'}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* SOCIETIES / CLUBS DIRECTORY */}
          {section === 'societies' && (
            <section className={`max-w-7xl mx-auto ${containerPadding} py-6 sm:py-10 space-y-5`}>
              <div>
                <h1 className={`text-2xl sm:text-3xl font-black tracking-tight ${t.textPrimary}`}>
                  {isIt ? 'Società & Campi di Tiro' : 'Shooting Clubs & Ranges'}
                </h1>
                <p className={`text-xs sm:text-sm mt-1 ${t.textMuted}`}>
                  {isIt ? 'Schede pubbliche dei campi (senza contatti privati).' : 'Public range sheets (no private contact data).'}
                </p>
              </div>

              <div className={`flex flex-col ${isMobilePreview ? '' : 'sm:flex-row'} gap-2.5`}>
                <div className="relative flex-1 min-w-0">
                  <i className={`fas fa-search absolute left-3.5 top-1/2 -translate-y-1/2 text-xs ${t.textMuted}`}></i>
                  <input
                    type="text"
                    value={societiesQuery}
                    onChange={(e) => setSocietiesQuery(e.target.value)}
                    placeholder={isIt ? 'Cerca società, città o codice...' : 'Search club, city, or code...'}
                    className={`w-full min-h-[42px] pl-9 pr-3 rounded-xl border text-sm outline-none focus:border-orange-500 ${t.input}`}
                  />
                </div>
                <select
                  value={societiesRegion}
                  onChange={(e) => setSocietiesRegion(e.target.value)}
                  className={`w-full ${isMobilePreview ? '' : 'sm:w-auto'} min-h-[42px] px-3 rounded-xl border text-sm outline-none focus:border-orange-500 ${t.input}`}
                >
                  <option value="ALL">{isIt ? 'Tutte le regioni' : 'All regions'}</option>
                  {regions.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>

              <div className={`grid ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'} gap-3 sm:gap-4`}>
                {filteredSocieties.map((soc) => (
                  <div key={String(soc.id || soc.name)} className={`${t.surface} border rounded-2xl p-4 flex flex-col justify-between gap-4 min-w-0`}>
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <h3 className={`text-sm font-bold leading-snug break-words min-w-0 ${t.textPrimary}`}>{soc.name}</h3>
                        {soc.code && (
                          <span className={`text-[11px] font-mono shrink-0 ${t.textMuted}`}>{soc.code}</span>
                        )}
                      </div>
                      <div className={`text-xs truncate ${t.textMuted}`}>
                        {[soc.city, soc.regionLabel].filter(Boolean).join(' · ') || (isIt ? 'Italia' : 'Italy')}
                      </div>
                      {soc.disciplineList.length > 0 && (
                        <div className={`text-[11px] font-medium pt-1 ${t.textSecondary}`}>
                          {soc.disciplineList.slice(0, 4).join(' · ')}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-dashed border-neutral-300/60">
                      {soc.safeMaps && (
                        <a
                          href={soc.safeMaps}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`px-3 py-2 rounded-lg border text-xs font-semibold ${t.ghostBtn} whitespace-nowrap`}
                        >
                          <i className="fas fa-map-pin mr-1.5"></i>Maps
                        </a>
                      )}
                      {soc.safeWebsite && (
                        <a
                          href={soc.safeWebsite}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`px-3 py-2 rounded-lg border text-xs font-semibold ${t.ghostBtn} whitespace-nowrap`}
                        >
                          <i className="fas fa-globe mr-1.5"></i>{isIt ? 'Sito' : 'Site'}
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => openClaimModal({ name: soc.name, code: soc.code, plan: 'base' })}
                        className={`ml-auto text-xs font-bold ${t.accentText} hover:underline whitespace-nowrap`}
                      >
                        {isIt ? 'Attiva il tuo campo' : 'Activate your club'}
                      </button>
                    </div>
                  </div>
                ))}
                {filteredSocieties.length === 0 && (
                  <div className={`${t.surface} border rounded-2xl p-8 text-center text-sm ${t.textMuted} md:col-span-2 lg:col-span-3`}>
                    {isIt ? 'Nessuna società trovata.' : 'No clubs found.'}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* FOR CLUBS (HYBRID BASE FREE vs PRO ANNUAL) */}
          {section === 'clubs' && (
            <section className={`max-w-7xl mx-auto ${containerPadding} py-6 sm:py-10 space-y-8 sm:space-y-12`}>
              <div className={`flex ${isMobilePreview ? 'flex-col items-stretch' : 'flex-col sm:flex-row sm:items-end'} justify-between gap-4`}>
                <div className="max-w-2xl space-y-2">
                  <div className={`text-xs font-bold uppercase tracking-[0.18em] ${t.accentText}`}>
                    {isIt ? 'Per le Società' : 'For Shooting Clubs'}
                  </div>
                  <h1 className={`text-2xl sm:text-4xl font-black tracking-tight ${t.textPrimary}`}>
                    {isIt
                      ? 'Presenza gratuita. Gestione Pro quando serve.'
                      : 'Free presence. Pro management when you need it.'}
                  </h1>
                  <p className={`text-sm ${t.textMuted}`}>
                    {isIt
                      ? 'Ogni accesso società viene verificato manualmente prima dell’attivazione.'
                      : 'Every club account is manually verified before activation.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAuthModal({ open: true, role: 'society', mode: 'login' })}
                  className={`min-h-[44px] px-5 rounded-xl border text-xs font-bold ${t.ghostBtn} whitespace-nowrap shrink-0 flex items-center justify-center`}
                >
                  <i className="fas fa-right-to-bracket mr-2"></i>
                  {isIt ? 'Accedi Area Società' : 'Club Sign In'}
                </button>
              </div>

              {/* Base Free vs Pro Annual Comparison */}
              <div className={`grid ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'} gap-4 sm:gap-6`}>
                {/* BASE FREE */}
                <div className={`${t.surface} border rounded-2xl p-5 sm:p-7 flex flex-col justify-between gap-6`}>
                  <div className="space-y-4">
                    <div>
                      <div className={`text-xs font-bold uppercase tracking-wider ${t.textMuted}`}>
                        {isIt ? 'Piano Base' : 'Base Plan'}
                      </div>
                      <div className={`text-3xl font-black mt-1 ${t.textPrimary}`}>
                        {isIt ? 'Gratuito' : 'Free'}
                      </div>
                    </div>
                    <ul className={`space-y-2.5 text-sm ${t.textSecondary}`}>
                      <li className="flex items-start gap-2.5">
                        <i className={`fas fa-check mt-0.5 ${t.accentText}`}></i>
                        <span>{isIt ? 'Scheda campo pubblica con discipline, orari, Maps e sito.' : 'Public club sheet with disciplines, hours, Maps, and website.'}</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <i className={`fas fa-check mt-0.5 ${t.accentText}`}></i>
                        <span>{isIt ? 'Inserimento e pubblicazione delle gare della società in calendario.' : 'Create and publish club events on the calendar.'}</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <i className={`fas fa-check mt-0.5 ${t.accentText}`}></i>
                        <span>{isIt ? 'Elenco dei propri tiratori con dati di tesseramento.' : 'Roster of club shooters with registration details.'}</span>
                      </li>
                    </ul>
                  </div>
                  <button
                    type="button"
                    onClick={() => openClaimModal({ name: previewClub?.name, code: previewClub?.code, plan: 'base' })}
                    className={`w-full min-h-[46px] px-4 rounded-xl border text-sm font-bold ${t.ghostBtn}`}
                  >
                    {isIt ? 'Richiedi attivazione gratuita' : 'Request free activation'}
                  </button>
                </div>

                {/* PRO ANNUAL */}
                <div className={`${t.surface} border border-orange-500/60 rounded-2xl p-5 sm:p-7 flex flex-col justify-between gap-6`}>
                  <div className="space-y-4">
                    <div>
                      <div className={`text-xs font-bold uppercase tracking-wider ${t.accentText}`}>
                        {isIt ? 'Piano Pro' : 'Pro Plan'}
                      </div>
                      <div className={`text-3xl font-black mt-1 ${t.textPrimary}`}>
                        {isIt ? 'Fee annuale' : 'Annual fee'}
                      </div>
                    </div>
                    <ul className={`space-y-2.5 text-sm ${t.textSecondary}`}>
                      <li className="flex items-start gap-2.5">
                        <i className={`fas fa-check mt-0.5 ${t.accentText}`}></i>
                        <span>{isIt ? 'Tutto ciò che è incluso nel piano Base.' : 'Everything included in the Base plan.'}</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <i className={`fas fa-check mt-0.5 ${t.accentText}`}></i>
                        <span>{isIt ? 'Risultati completi dei propri tiratori, indice RTE e dashboard.' : 'Full shooter results, RTE index, and analytics dashboard.'}</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <i className={`fas fa-check mt-0.5 ${t.accentText}`}></i>
                        <span>{isIt ? 'Gestione avanzata gare: iscrizioni, batterie, pettorali e bacheca.' : 'Advanced event tools: entries, squads, bibs, and board.'}</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <i className={`fas fa-check mt-0.5 ${t.accentText}`}></i>
                        <span>{isIt ? 'Supporto selezione squadre guidata dall’RTE e report PDF.' : 'RTE-guided team selection and printable season PDF reports.'}</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <i className={`fas fa-check mt-0.5 ${t.accentText}`}></i>
                        <span>{isIt ? 'Spazio sponsor su risultati live e locandine QR.' : 'Sponsor space on live results and QR flyers.'}</span>
                      </li>
                    </ul>
                    <p className={`text-xs pt-2 border-t ${t.divider} ${t.textMuted}`}>
                      {isIt
                        ? 'Privacy: la società vede solo i dati dei propri tiratori tesserati.'
                        : 'Privacy: clubs only see data for their own registered shooters.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openClaimModal({ name: previewClub?.name, code: previewClub?.code, plan: 'pro' })}
                    className={`w-full min-h-[46px] px-4 rounded-xl text-sm font-bold ${t.accentBg}`}
                  >
                    {isIt ? 'Richiedi attivazione Pro' : 'Request Pro activation'}
                  </button>
                </div>
              </div>

              {/* Interactive Free Sheet Preview */}
              {previewClub && (
                <div className={`${t.surface} border rounded-2xl p-4 sm:p-6 space-y-5 min-w-0`}>
                  <div className={`flex ${isMobilePreview ? 'flex-col items-stretch' : 'flex-col sm:flex-row sm:items-center'} justify-between gap-3 min-w-0`}>
                    <div className="min-w-0">
                      <div className={`text-xs font-bold uppercase tracking-wider ${t.accentText}`}>
                        {isIt ? 'Esempio scheda Base gratuita' : 'Free Base sheet preview'}
                      </div>
                      <h2 className={`text-lg font-black mt-0.5 break-words ${t.textPrimary}`}>{previewClub.name}</h2>
                    </div>
                    <select
                      value={selectedSocietyId || String(previewClub.id || previewClub.name)}
                      onChange={(e) => setSelectedSocietyId(e.target.value)}
                      className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold outline-none focus:border-orange-500 ${t.input} w-full max-w-full min-w-0 ${
                        isMobilePreview ? '' : 'sm:w-64'
                      }`}
                    >
                      {cleanSocieties.slice(0, 60).map((s) => (
                        <option key={String(s.id || s.name)} value={String(s.id || s.name)}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className={`grid ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-3'} gap-3 text-xs`}>
                    <div className={`${t.surfaceAlt} border rounded-xl p-3.5 min-w-0`}>
                      <div className={t.textMuted}>{isIt ? 'Località' : 'Location'}</div>
                      <div className={`font-bold mt-1 break-words ${t.textPrimary}`}>
                        {[previewClub.city, previewClub.regionLabel].filter(Boolean).join(', ') || 'Italia'}
                      </div>
                    </div>
                    <div className={`${t.surfaceAlt} border rounded-xl p-3.5 min-w-0`}>
                      <div className={t.textMuted}>{isIt ? 'Discipline' : 'Disciplines'}</div>
                      <div className={`font-bold mt-1 break-words ${t.textPrimary}`}>
                        {previewClub.disciplineList.length > 0
                          ? previewClub.disciplineList.slice(0, 3).join(', ')
                          : isIt
                            ? 'Da completare'
                            : 'To be added'}
                      </div>
                    </div>
                    <div className={`${t.surfaceAlt} border rounded-xl p-3.5 min-w-0`}>
                      <div className={t.textMuted}>{isIt ? 'Gare in calendario' : 'Scheduled events'}</div>
                      <div className={`font-bold mt-1 tabular-nums ${t.textPrimary}`}>
                        {previewClubEvents.length}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}
        </main>

        {/* Clean Footer with Copyright & Independence Disclaimer */}
        <footer className={`${t.footerBg} ${t.divider} border-t mt-auto`}>
          <div className={`max-w-7xl mx-auto ${containerPadding} py-6 flex ${isMobilePreview ? 'flex-col items-start' : 'flex-col sm:flex-row sm:items-center'} justify-between gap-3 text-xs ${t.textMuted}`}>
            <div className="min-w-0 space-y-1">
              <div>
                <span className={`font-bold ${t.textPrimary}`}>Clay Performance</span>
                <span className="mx-2">·</span>
                <span>
                  {isIt
                    ? 'Piattaforma indipendente, non affiliata né patrocinata da federazioni sportive.'
                    : 'Independent platform, not affiliated with or endorsed by any sports federation.'}
                </span>
              </div>
              <div className="text-[11px] font-semibold">
                {tApp('copyright_notice').replace('{year}', String(new Date().getFullYear()))}
              </div>
            </div>
            <div className="flex items-center gap-4 shrink-0">
              <button
                type="button"
                onClick={() => setAuthModal({ open: true, role: 'shooter', mode: 'login' })}
                className={`font-semibold ${t.textHover}`}
              >
                {isIt ? 'Area Tiratore' : 'Shooter Area'}
              </button>
              <button
                type="button"
                onClick={() => setAuthModal({ open: true, role: 'society', mode: 'login' })}
                className={`font-semibold ${t.textHover}`}
              >
                {isIt ? 'Area Società' : 'Club Area'}
              </button>
            </div>
          </div>
        </footer>
      </div>

      {/* Real Auth Modal (Shooter login/activate/register OR Society login) */}
      {authModal.open && authModal.mode !== 'claim' && (
        <Auth
          isModal
          initialRole={authModal.role}
          initialMode={authModal.mode}
          onClose={() => setAuthModal({ open: false })}
          onLogin={(tok, usr) => {
            setAuthModal({ open: false });
            if (onLogin) {
              onLogin(tok, usr);
            }
          }}
          onGoToPortal={() => {
            setAuthModal({ open: false });
            handleNavigateSection('results');
          }}
          onRequestSocietyAccess={() => openClaimModal({ plan: 'base' })}
        />
      )}

      {/* Real Society Claim / Access Request Modal */}
      {authModal.open && authModal.mode === 'claim' && (
        <div
          className="fixed inset-0 z-[3100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAuthModal({ open: false });
          }}
        >
          <div className={`${t.modalBg} border rounded-2xl w-full max-w-md max-h-[92vh] overflow-y-auto shadow-2xl p-5 sm:p-6`}>
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className={`text-lg font-black ${t.textPrimary}`}>
                  {isIt ? 'Richiedi Attivazione Società' : 'Request Club Activation'}
                </h3>
                <p className={`text-xs mt-1 ${t.textMuted}`}>
                  {isIt
                    ? 'L’amministratore verificherà i dati prima di abilitare l’account.'
                    : 'The administrator will verify your details before enabling the account.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuthModal({ open: false })}
                className={`w-8 h-8 rounded-lg border ${t.divider} ${t.textMuted} ${t.textHover} flex items-center justify-center shrink-0`}
                aria-label={isIt ? 'Chiudi' : 'Close'}
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            </div>

            {claimSuccess ? (
              <div className="space-y-4 py-4 text-center">
                <div className="w-12 h-12 rounded-full bg-emerald-600/20 text-emerald-400 flex items-center justify-center mx-auto">
                  <i className="fas fa-check text-lg"></i>
                </div>
                <div className={`text-sm font-bold ${t.textPrimary}`}>
                  {isIt ? 'Richiesta inviata!' : 'Request submitted!'}
                </div>
                <p className={`text-xs ${t.textMuted} leading-relaxed`}>
                  {isIt
                    ? 'Riceverai una conferma via email non appena la tua società sarà verificata e abilitata.'
                    : 'You will receive an email confirmation once your club is verified and enabled.'}
                </p>
                <button
                  type="button"
                  onClick={() => setAuthModal({ open: false })}
                  className={`w-full min-h-[44px] rounded-xl text-xs font-bold ${t.accentBg}`}
                >
                  {isIt ? 'Chiudi' : 'Close'}
                </button>
              </div>
            ) : (
              <form onSubmit={handleClaimSubmit} className="space-y-3">
                {isPreview && (
                  <div className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-950/30 text-amber-200 text-[11px]">
                    {isIt
                      ? 'Anteprima Admin: l’invio salva una richiesta reale visibile in Società TAV.'
                      : 'Admin preview: submitting saves a real request visible in Clubs.'}
                  </div>
                )}

                {claimError && (
                  <div className="p-3 rounded-xl border border-red-500/40 bg-red-950/30 text-red-200 text-xs">
                    {claimError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="sm:col-span-2">
                    <label className={`block text-[11px] font-bold mb-1 ${t.textMuted}`}>
                      {isIt ? 'Nome Società *' : 'Club Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={claimForm.society_name}
                      onChange={(e) => setClaimForm((p) => ({ ...p, society_name: e.target.value }))}
                      className={`w-full min-h-[40px] px-3 rounded-xl border text-sm outline-none focus:border-orange-500 ${t.input}`}
                    />
                  </div>
                  <div>
                    <label className={`block text-[11px] font-bold mb-1 ${t.textMuted}`}>
                      {isIt ? 'Codice' : 'Code'}
                    </label>
                    <input
                      type="text"
                      value={claimForm.society_code}
                      onChange={(e) => setClaimForm((p) => ({ ...p, society_code: e.target.value.toUpperCase() }))}
                      placeholder="RM01"
                      className={`w-full min-h-[40px] px-3 rounded-xl border text-sm font-mono uppercase outline-none focus:border-orange-500 ${t.input}`}
                    />
                  </div>
                </div>

                <div>
                  <label className={`block text-[11px] font-bold mb-1 ${t.textMuted}`}>
                    {isIt ? 'Nome e Cognome Referente *' : 'Contact Full Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={claimForm.contact_name}
                    onChange={(e) => setClaimForm((p) => ({ ...p, contact_name: e.target.value }))}
                    className={`w-full min-h-[40px] px-3 rounded-xl border text-sm outline-none focus:border-orange-500 ${t.input}`}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className={`block text-[11px] font-bold mb-1 ${t.textMuted}`}>
                      {isIt ? 'Email Ufficiale *' : 'Official Email *'}
                    </label>
                    <input
                      type="email"
                      required
                      value={claimForm.contact_email}
                      onChange={(e) => setClaimForm((p) => ({ ...p, contact_email: e.target.value }))}
                      className={`w-full min-h-[40px] px-3 rounded-xl border text-sm outline-none focus:border-orange-500 ${t.input}`}
                    />
                  </div>
                  <div>
                    <label className={`block text-[11px] font-bold mb-1 ${t.textMuted}`}>
                      {isIt ? 'Telefono' : 'Phone'}
                    </label>
                    <input
                      type="tel"
                      value={claimForm.contact_phone}
                      onChange={(e) => setClaimForm((p) => ({ ...p, contact_phone: e.target.value }))}
                      className={`w-full min-h-[40px] px-3 rounded-xl border text-sm outline-none focus:border-orange-500 ${t.input}`}
                    />
                  </div>
                </div>

                <div>
                  <label className={`block text-[11px] font-bold mb-1 ${t.textMuted}`}>
                    {isIt ? 'Piano di interesse' : 'Plan of interest'}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setClaimForm((p) => ({ ...p, requested_plan: 'base' }))}
                      className={`min-h-[40px] rounded-xl border text-xs font-bold ${
                        claimForm.requested_plan === 'base'
                          ? 'bg-orange-600 border-orange-600 text-[#ffffff]'
                          : t.ghostBtn
                      }`}
                    >
                      {isIt ? 'Base (Gratuito)' : 'Base (Free)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setClaimForm((p) => ({ ...p, requested_plan: 'pro' }))}
                      className={`min-h-[40px] rounded-xl border text-xs font-bold ${
                        claimForm.requested_plan === 'pro'
                          ? 'bg-orange-600 border-orange-600 text-[#ffffff]'
                          : t.ghostBtn
                      }`}
                    >
                      {isIt ? 'Pro (Annuale)' : 'Pro (Annual)'}
                    </button>
                  </div>
                </div>

                <div>
                  <label className={`block text-[11px] font-bold mb-1 ${t.textMuted}`}>
                    {isIt ? 'Note (opzionale)' : 'Notes (optional)'}
                  </label>
                  <textarea
                    rows={2}
                    value={claimForm.notes}
                    onChange={(e) => setClaimForm((p) => ({ ...p, notes: e.target.value }))}
                    className={`w-full px-3 py-2 rounded-xl border text-sm outline-none focus:border-orange-500 ${t.input}`}
                  />
                </div>

                <button
                  type="submit"
                  disabled={claimSubmitting}
                  className={`w-full min-h-[46px] rounded-xl text-sm font-bold ${t.accentBg} disabled:opacity-50 flex items-center justify-center gap-2`}
                >
                  {claimSubmitting && <i className="fas fa-spinner fa-spin"></i>}
                  <span>{isIt ? 'Invia richiesta di verifica' : 'Submit verification request'}</span>
                </button>
              </form>
            )}
          </div>
        </div>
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
    </div>
  );
};

export default PublicShowcase;
