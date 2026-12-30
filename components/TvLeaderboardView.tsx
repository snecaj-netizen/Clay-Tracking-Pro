import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import QRCode from 'qrcode';
import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  ArrowLeft,
  Sun,
  Moon,
  Copy,
  Check,
  Tv,
  AlertCircle,
} from 'lucide-react';
import { getDisciplineAcronym } from '../types';
import { shortenCategoryName, formatQualificationDisplay } from '../ratingUtils';
import { useLanguage } from '../contexts/LanguageContext';

interface TvLeaderboardViewProps {
  eventId: string;
  token?: string | null;
  onExit: () => void;
}

interface TvEvent {
  id: string;
  name: string;
  type?: string;
  discipline?: string;
  location?: string;
  start_date?: string;
  end_date?: string;
  start_time?: string;
  end_time?: string;
  targets?: number;
  total_fields?: number;
  is_public?: boolean;
  is_odt_public?: boolean;
}

interface TvSociety {
  id: string | number;
  name: string;
  code?: string;
  city?: string;
  logo?: string | null;
  plan?: string;
  sponsor_name?: string | null;
  sponsor_url?: string | null;
  sponsor_logo?: string | null;
}

interface TvResult {
  id: string | number;
  user_name: string;
  user_surname: string;
  society?: string;
  category?: string;
  qualification?: string;
  totalscore?: number | string | null;
  totaltargets?: number | string | null;
  scores?: (number | string)[];
  detailedScores?: boolean[][] | null;
  shoot_off?: number | string | null;
  team_id?: number | string | null;
  team_name?: string | null;
  ranking_preference?: string | null;
}

interface TvSquadMember {
  position?: number;
  bib_number?: number | string | null;
  registration_type?: string;
  first_name: string;
  last_name: string;
  society?: string;
  category?: string;
  qualification?: string;
}

interface TvSquad {
  id: number | string;
  squad_number?: number;
  squad_day?: string;
  field_number?: number;
  start_time?: string;
  round_number?: number;
  members: TvSquadMember[];
}

interface TvTeam {
  id: number | string;
  name: string;
  society?: string;
  type?: string;
  discipline?: string;
  members?: { id?: number | string; first_name?: string; last_name?: string }[];
}

interface TvBoardPayload {
  allowed: boolean;
  reason?: string;
  event?: TvEvent;
  society?: TvSociety | null;
  results?: TvResult[];
  squads?: TvSquad[];
  teams?: TvTeam[];
  updatedAt?: string;
}

type SlideFilterMode = 'all' | 'standings' | 'odt';

interface TvSlide {
  id: string;
  kind: 'standings' | 'teams' | 'odt';
  shortLabel: string;
  title: string;
  subtitle?: string;
  rows?: TvResult[];
  teamRows?: {
    id: string | number;
    name: string;
    society: string;
    total: number;
    shootOff: number;
    membersCount: number;
    expectedCount: number;
  }[];
  squadSlot?: {
    day: string;
    time: string;
    squads: TvSquad[];
  };
}

const normalizeDateKey = (raw?: string): string => {
  if (!raw) return '';
  const iso = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return iso[0];
  const it = String(raw).match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (it) return `${it[3]}-${it[2]}-${it[1]}`;
  return String(raw);
};

const formatDateShort = (raw: string | undefined, isIt: boolean): string => {
  const key = normalizeDateKey(raw);
  if (!key) return '';
  const d = new Date(`${key}T00:00:00`);
  if (Number.isNaN(d.getTime())) return key;
  return d.toLocaleDateString(isIt ? 'it-IT' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const normalizeCategoryKey = (raw?: string | null): string => {
  const short = shortenCategoryName(String(raw || '').trim()).toUpperCase();
  if (!short || short === 'N/D') return '';
  if (short === 'ECC' || short === 'ECCELLENZA') return 'E';
  if (short === 'PRIMA' || short === '1' || short === '1^' || short === '1ª') return '1*';
  if (short === 'SECONDA' || short === '2' || short === '2^' || short === '2ª') return '2*';
  if (short === 'TERZA' || short === '3' || short === '3^' || short === '3ª') return '3*';
  if (short === 'CACC' || short.startsWith('CACC')) return 'CACCIATORE';
  if (short === 'AMA' || short.startsWith('AMAT')) return 'AMATORE';
  return short;
};

const getCategoryTitle = (key: string, isIt: boolean): { title: string; short: string } => {
  switch (key) {
    case 'E':
      return { title: isIt ? 'Eccellenza' : 'Excellence', short: 'E' };
    case '1*':
      return { title: isIt ? '1ª Categoria' : '1st Category', short: '1ª' };
    case '2*':
      return { title: isIt ? '2ª Categoria' : '2nd Category', short: '2ª' };
    case '3*':
      return { title: isIt ? '3ª Categoria' : '3rd Category', short: '3ª' };
    case 'CACCIATORE':
      return { title: isIt ? 'Cacciatori' : 'Hunters', short: isIt ? 'Cacc.' : 'Hunt.' };
    case 'AMATORE':
      return { title: isIt ? 'Amatori' : 'Amateurs', short: isIt ? 'Amat.' : 'Amat.' };
    default:
      return { title: key, short: key };
  }
};

const getSeriesList = (r: TvResult): (number | string | null)[] => {
  if (Array.isArray(r.scores) && r.scores.length > 0) {
    return r.scores;
  }
  if (Array.isArray(r.detailedScores) && r.detailedScores.length > 0) {
    return r.detailedScores.map((series) =>
      Array.isArray(series) ? series.filter((hit) => hit === true).length : null
    );
  }
  return [];
};

const sortResultsFitav = (a: TvResult, b: TvResult): number => {
  const scoreA = Number(a.totalscore ?? 0) || 0;
  const scoreB = Number(b.totalscore ?? 0) || 0;
  if (scoreB !== scoreA) return scoreB - scoreA;

  const parseShootOff = (val: number | string | null | undefined) => {
    if (val === null || val === undefined || val === '') return -1;
    const n = Number(val);
    return Number.isFinite(n) ? n : -1;
  };
  const soA = parseShootOff(a.shoot_off);
  const soB = parseShootOff(b.shoot_off);
  if (soB !== soA) return soB - soA;

  if (a.detailedScores && b.detailedScores) {
    const maxSeries = Math.max(a.detailedScores.length, b.detailedScores.length);
    for (let sIdx = maxSeries - 1; sIdx >= 0; sIdx--) {
      const aSeries = a.detailedScores[sIdx] || [];
      const bSeries = b.detailedScores[sIdx] || [];
      const maxTargets = Math.max(aSeries.length, bSeries.length);
      for (let tIdx = maxTargets - 1; tIdx >= 0; tIdx--) {
        const aHit = aSeries[tIdx] === true;
        const bHit = bSeries[tIdx] === true;
        if (aHit !== bHit) return aHit ? -1 : 1;
      }
    }
  }

  return `${a.user_surname || ''} ${a.user_name || ''}`.localeCompare(
    `${b.user_surname || ''} ${b.user_name || ''}`
  );
};

const normalizeToken = (val?: string | null) =>
  String(val || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

export const TvLeaderboardView: React.FC<TvLeaderboardViewProps> = ({
  eventId,
  token,
  onExit,
}) => {
  const { language } = useLanguage();
  const isIt = language !== 'en';

  const [data, setData] = useState<TvBoardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [connectionLost, setConnectionLost] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [nowClock, setNowClock] = useState<Date>(() => new Date());

  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [isPaused, setIsPaused] = useState(false);
  const [intervalSec, setIntervalSec] = useState<number>(12);
  const [refreshSec, setRefreshSec] = useState<number>(30);
  const [mode, setMode] = useState<SlideFilterMode>('all');
  const [slideIndex, setSlideIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [copiedLink, setCopiedLink] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const hideControlsTimer = useRef<number | null>(null);
  const manualScrollPauseRef = useRef<number>(0);

  const tvShareUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}/?tv=1&eventId=${encodeURIComponent(eventId)}`;
  }, [eventId]);

  useEffect(() => {
    let active = true;
    const targetUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/?tv=1&eventId=${encodeURIComponent(eventId)}`
        : '';
    if (!targetUrl) return;
    QRCode.toDataURL(targetUrl, {
      margin: 1,
      width: 144,
      color: {
        dark: '#0a0a0a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [eventId]);

  const fetchTvBoard = useCallback(
    async (silent = false) => {
      if (silent) {
        setIsRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const headers: Record<string, string> = {};
        if (token && token !== 'session' && token !== 'null' && token !== 'undefined') {
          headers.Authorization = `Bearer ${token}`;
        }
        const res = await fetch(`/api/public/events/${encodeURIComponent(eventId)}/tv-board`, {
          headers,
          credentials: 'same-origin',
          cache: 'no-store',
        });
        const json: TvBoardPayload = await res.json();
        if (!res.ok && res.status !== 404) {
          throw new Error(json?.reason || 'network_error');
        }
        setData(json);
        setConnectionLost(false);
        setLastUpdated(json.updatedAt ? new Date(json.updatedAt) : new Date());
      } catch {
        setConnectionLost(true);
      } finally {
        setLoading(false);
        setIsRefreshing(false);
      }
    },
    [eventId, token]
  );

  useEffect(() => {
    fetchTvBoard(false);
  }, [fetchTvBoard]);

  useEffect(() => {
    if (refreshSec <= 0) return;
    const id = window.setInterval(() => {
      fetchTvBoard(true);
    }, refreshSec * 1000);
    return () => window.clearInterval(id);
  }, [fetchTvBoard, refreshSec]);

  useEffect(() => {
    const id = window.setInterval(() => setNowClock(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (hideControlsTimer.current) window.clearTimeout(hideControlsTimer.current);
    hideControlsTimer.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 3500);
  }, []);

  useEffect(() => {
    revealControls();
    const events = ['mousemove', 'mousedown', 'touchstart', 'keydown'];
    events.forEach((ev) => window.addEventListener(ev, revealControls, { passive: true }));
    return () => {
      if (hideControlsTimer.current) window.clearTimeout(hideControlsTimer.current);
      events.forEach((ev) => window.removeEventListener(ev, revealControls));
    };
  }, [revealControls]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if blocked by iframe/browser policy
    }
  };

  const handleCopyTvLink = async () => {
    try {
      await navigator.clipboard.writeText(tvShareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  // Ordered slides: 1) Classifica Generale, 2) Singole Categorie (E, 1*, 2*, 3*, Cacciatori, Amatori...), 3) Qualifiche, 4) Squadre, 5) ODT
  const slides = useMemo<TvSlide[]>(() => {
    if (!data?.allowed || !data.event) return [];
    const results = (data.results || []).filter((r) => (Number(r.totalscore ?? 0) || 0) >= 0);
    const squads = data.squads || [];
    const teams = data.teams || [];
    const built: TvSlide[] = [];

    if (mode === 'all' || mode === 'standings') {
      if (results.length > 0) {
        const sortedOverall = [...results].sort(sortResultsFitav);

        // 1. Overall
        built.push({
          id: 'overall',
          kind: 'standings',
          shortLabel: isIt ? 'Generale' : 'Overall',
          title: isIt ? 'Classifica Generale' : 'Overall Standings',
          subtitle: `${sortedOverall.length} ${isIt ? 'tiratori' : 'shooters'}`,
          rows: sortedOverall,
        });

        // 2. Single Category (in official FITAV order)
        const catMap = new Map<string, TvResult[]>();
        for (const r of sortedOverall) {
          if (r.ranking_preference === 'qualification') continue;
          const catKey = normalizeCategoryKey(r.category);
          if (!catKey) continue;
          if (!catMap.has(catKey)) catMap.set(catKey, []);
          catMap.get(catKey)!.push(r);
        }

        const catOrder = ['E', '1*', '2*', '3*', 'CACCIATORE', 'AMATORE'];
        const sortedCats = Array.from(catMap.keys()).sort((a, b) => {
          const ia = catOrder.indexOf(a);
          const ib = catOrder.indexOf(b);
          if (ia !== -1 && ib !== -1) return ia - ib;
          if (ia !== -1) return -1;
          if (ib !== -1) return 1;
          return a.localeCompare(b);
        });

        for (const catKey of sortedCats) {
          const rows = catMap.get(catKey) || [];
          if (rows.length > 0) {
            const labels = getCategoryTitle(catKey, isIt);
            built.push({
              id: `cat-${catKey}`,
              kind: 'standings',
              shortLabel: labels.short,
              title: labels.title,
              subtitle: `${rows.length} ${isIt ? 'tiratori' : 'shooters'}`,
              rows,
            });
          }
        }

        // 3. Qualifications (if any non-Senior exist)
        const qualMap = new Map<string, TvResult[]>();
        for (const r of sortedOverall) {
          const qualRaw = String(r.qualification || '').trim();
          if (!qualRaw) continue;
          const formatted = formatQualificationDisplay(qualRaw, data.event.type, true) || qualRaw;
          if (
            !formatted ||
            formatted === 'N/D' ||
            /^SEN$/i.test(formatted) ||
            /^SENIOR$/i.test(formatted)
          ) {
            continue;
          }
          if (!qualMap.has(formatted)) qualMap.set(formatted, []);
          qualMap.get(formatted)!.push(r);
        }

        for (const [qual, rows] of qualMap.entries()) {
          if (rows.length > 0) {
            built.push({
              id: `qual-${qual}`,
              kind: 'standings',
              shortLabel: qual,
              title: `${isIt ? 'Qualifica' : 'Qualification'} ${qual}`,
              subtitle: `${rows.length} ${isIt ? 'tiratori' : 'shooters'}`,
              rows,
            });
          }
        }

        // 4. Teams
        if (teams.length > 0) {
          const resultByName = new Map<string, TvResult>();
          for (const r of results) {
            resultByName.set(normalizeToken(`${r.user_surname} ${r.user_name}`), r);
            resultByName.set(normalizeToken(`${r.user_name} ${r.user_surname}`), r);
          }

          const teamRows = teams
            .map((t) => {
              const members = Array.isArray(t.members) ? t.members : [];
              let total = 0;
              let shootOff = 0;
              let counted = 0;
              for (const m of members) {
                const key = normalizeToken(`${m.last_name || ''} ${m.first_name || ''}`);
                const res = resultByName.get(key);
                if (res) {
                  total += Number(res.totalscore ?? 0) || 0;
                  const so = Number(res.shoot_off ?? 0);
                  if (Number.isFinite(so)) shootOff += so;
                  counted += 1;
                }
              }
              return {
                id: t.id,
                name: t.name,
                society: t.society || '',
                total,
                shootOff,
                membersCount: counted,
                expectedCount: members.length,
              };
            })
            .filter((t) => t.membersCount > 0)
            .sort((a, b) => (b.total !== a.total ? b.total - a.total : b.shootOff - a.shootOff));

          if (teamRows.length > 0) {
            built.push({
              id: 'teams',
              kind: 'teams',
              shortLabel: isIt ? 'Squadre' : 'Teams',
              title: isIt ? 'Classifica Squadre' : 'Team Standings',
              subtitle: `${teamRows.length} ${isIt ? 'squadre' : 'teams'}`,
              teamRows,
            });
          }
        }
      }
    }

    if ((mode === 'all' || mode === 'odt') && squads.length > 0) {
      const slotMap = new Map<string, { day: string; time: string; squads: TvSquad[] }>();
      for (const s of squads) {
        if (!s.members || s.members.length === 0) continue;
        const day = normalizeDateKey(s.squad_day) || normalizeDateKey(data.event.start_date);
        const time = s.start_time || '--:--';
        const key = `${day}|${time}`;
        if (!slotMap.has(key)) {
          slotMap.set(key, { day, time, squads: [] });
        }
        slotMap.get(key)!.squads.push(s);
      }

      const slots = Array.from(slotMap.values()).sort((a, b) => {
        if (a.day !== b.day) return a.day.localeCompare(b.day);
        return a.time.localeCompare(b.time);
      });

      const todayKey = new Date().toISOString().slice(0, 10);
      const todaySlots = slots.filter((s) => s.day === todayKey);
      const activeSlots = todaySlots.length > 0 ? todaySlots : slots;

      for (const slot of activeSlots) {
        const sortedSquads = [...slot.squads].sort(
          (a, b) => (a.field_number || 0) - (b.field_number || 0)
        );
        const dateLabel = formatDateShort(slot.day, isIt);
        built.push({
          id: `odt-${slot.day}-${slot.time}`,
          kind: 'odt',
          shortLabel: `ODT ${slot.time}`,
          title: isIt ? 'Ordine di Tiro' : 'Shooting Order',
          subtitle: `${dateLabel ? `${dateLabel} · ` : ''}${isIt ? 'Ore' : 'Time'} ${slot.time}`,
          squadSlot: {
            day: slot.day,
            time: slot.time,
            squads: sortedSquads,
          },
        });
      }
    }

    return built;
  }, [data, mode, isIt]);

  useEffect(() => {
    if (slides.length > 0 && slideIndex >= slides.length) {
      setSlideIndex(0);
    }
  }, [slides.length, slideIndex]);

  // Reset scroll to top on slide switch
  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
    setProgress(0);
  }, [slideIndex, mode]);

  // Mark manual user scroll so auto-scroll pauses politely for 6s
  const handleManualScroll = useCallback(() => {
    manualScrollPauseRef.current = Date.now() + 6000;
  }, []);

  // Combined smooth vertical auto-scroll + slide advance timer
  useEffect(() => {
    if (isPaused || slides.length === 0) return;

    const topPauseMs = 2800;
    const bottomPauseMs = 2800;
    const scrollPxPerSec = 38;
    const minSlideMs = Math.max(6000, intervalSec * 1000);

    let rafId = 0;
    let lastTs = performance.now();
    let elapsedInSlide = 0;
    let phase: 'top-pause' | 'scrolling' | 'bottom-pause' = 'top-pause';
    let phaseElapsed = 0;

    const tick = (ts: number) => {
      const dt = Math.min(100, ts - lastTs);
      lastTs = ts;

      const el = scrollContainerRef.current;
      const maxScroll = el ? Math.max(0, el.scrollHeight - el.clientHeight) : 0;

      // If user recently scrolled manually, hold still and don't hijack the scrollbar
      if (Date.now() < manualScrollPauseRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      if (maxScroll <= 8) {
        // Content fits in viewport — standard countdown
        elapsedInSlide += dt;
        const pct = Math.min(100, (elapsedInSlide / minSlideMs) * 100);
        setProgress(pct);
        if (elapsedInSlide >= minSlideMs && slides.length > 1) {
          setSlideIndex((prev) => (prev + 1) % slides.length);
          return;
        }
      } else {
        // Content is taller than viewport — pause at top, scroll smoothly to bottom, pause, then advance
        const totalScrollMs = (maxScroll / scrollPxPerSec) * 1000;
        const totalCycleMs = topPauseMs + totalScrollMs + bottomPauseMs;

        if (phase === 'top-pause') {
          phaseElapsed += dt;
          elapsedInSlide += dt;
          if (phaseElapsed >= topPauseMs) {
            phase = 'scrolling';
            phaseElapsed = 0;
          }
        } else if (phase === 'scrolling' && el) {
          phaseElapsed += dt;
          elapsedInSlide += dt;
          const nextTop = Math.min(maxScroll, (phaseElapsed / 1000) * scrollPxPerSec);
          el.scrollTop = nextTop;
          if (nextTop >= maxScroll - 1) {
            phase = 'bottom-pause';
            phaseElapsed = 0;
          }
        } else if (phase === 'bottom-pause') {
          phaseElapsed += dt;
          elapsedInSlide += dt;
          if (phaseElapsed >= bottomPauseMs) {
            if (slides.length > 1) {
              setSlideIndex((prev) => (prev + 1) % slides.length);
              return;
            } else if (el) {
              // Single slide: loop back smoothly to top
              el.scrollTop = 0;
              phase = 'top-pause';
              phaseElapsed = 0;
              elapsedInSlide = 0;
            }
          }
        }

        setProgress(Math.min(100, (elapsedInSlide / Math.max(1, totalCycleMs)) * 100));
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPaused, slides.length, intervalSec, slideIndex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' && slides.length > 1) {
        setSlideIndex((prev) => (prev + 1) % slides.length);
      } else if (e.key === 'ArrowLeft' && slides.length > 1) {
        setSlideIndex((prev) => (prev - 1 + slides.length) % slides.length);
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPaused((prev) => !prev);
      } else if (e.key === 'Escape' && !document.fullscreenElement) {
        onExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [slides.length, onExit]);

  const currentSlide = slides[slideIndex] || null;
  const maxSeriesCols = useMemo(() => {
    if (currentSlide?.kind !== 'standings' || !currentSlide.rows) return 0;
    return currentSlide.rows.reduce((max, r) => Math.max(max, getSeriesList(r).length), 0);
  }, [currentSlide]);

  // Explicit hex palette so global `html.light-theme .text-white` overrides in src/index.css NEVER break TV readability
  const isDark = theme === 'dark';
  const palette = isDark
    ? {
        page: 'bg-[#0a0a0a] text-[#fafafa]',
        header: 'bg-[#141414] border-[#262626]',
        stickyHead: 'bg-[#0a0a0a] border-[#262626] text-[#a3a3a3]',
        rowDivider: 'border-[#262626]',
        rowLeader: 'bg-[#2a1d08]',
        namePrimary: 'text-[#fafafa]',
        nameSecondary: 'text-[#d4d4d4]',
        textMuted: 'text-[#a3a3a3]',
        card: 'bg-[#141414] border-[#262626]',
        controlBar: 'bg-[#141414]/95 border-[#3f3f46] text-[#fafafa]',
        controlHover: 'hover:bg-[#262626]',
        dividerV: 'bg-[#3f3f46]',
        select: 'bg-[#0a0a0a] border-[#3f3f46] text-[#fafafa]',
        tabInactive: 'text-[#d4d4d4] hover:text-[#ffffff]',
        rankSilver: 'text-[#d4d4d4]',
        progressTrack: 'bg-[#262626]',
      }
    : {
        page: 'bg-[#fafafa] text-[#171717]',
        header: 'bg-[#ffffff] border-[#e5e5e5]',
        stickyHead: 'bg-[#fafafa] border-[#e5e5e5] text-[#525252]',
        rowDivider: 'border-[#e5e5e5]',
        rowLeader: 'bg-[#fffbeb]',
        namePrimary: 'text-[#171717]',
        nameSecondary: 'text-[#404040]',
        textMuted: 'text-[#525252]',
        card: 'bg-[#ffffff] border-[#e5e5e5]',
        controlBar: 'bg-[#ffffff]/95 border-[#d4d4d4] text-[#171717]',
        controlHover: 'hover:bg-[#f5f5f5]',
        dividerV: 'bg-[#e5e5e5]',
        select: 'bg-[#fafafa] border-[#d4d4d4] text-[#171717]',
        tabInactive: 'text-[#525252] hover:text-[#171717]',
        rankSilver: 'text-[#525252]',
        progressTrack: 'bg-[#e5e5e5]',
      };

  if (loading && !data) {
    return (
      <div className={`min-h-screen flex flex-col items-center justify-center gap-4 ${palette.page}`}>
        <RefreshCw className="w-10 h-10 text-[#f97316] animate-spin" />
        <p className={`text-sm font-semibold ${palette.textMuted}`}>
          {isIt ? 'Caricamento Tabellone TV...' : 'Loading TV Leaderboard...'}
        </p>
      </div>
    );
  }

  if (!data?.allowed || !data.event) {
    const reasonText =
      data?.reason === 'not_pro'
        ? isIt
          ? 'La modalità Tabellone TV è riservata alle società con piano PRO.'
          : 'TV Leaderboard mode is available exclusively for PRO societies.'
        : data?.reason === 'feature_disabled' || data?.reason === 'society_not_enabled'
          ? isIt
            ? 'La modalità Tabellone TV non è ancora attiva per questa società.'
            : 'TV Leaderboard mode is not yet enabled for this society.'
          : data?.reason === 'event_not_found'
            ? isIt
              ? 'Gara non trovata.'
              : 'Event not found.'
            : data?.reason === 'event_not_public'
              ? isIt
                ? 'La gara non è ancora pubblicata sul portale.'
                : 'This event is not yet published on the portal.'
              : isIt
                ? 'Impossibile aprire il Tabellone TV per questa gara.'
                : 'Unable to open TV Leaderboard for this event.';

    return (
      <div className={`min-h-screen flex flex-col items-center justify-center p-6 text-center ${palette.page}`}>
        <div className={`max-w-md w-full rounded-2xl border p-8 space-y-5 ${palette.card}`}>
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#ea580c]/15 text-[#f97316] flex items-center justify-center">
            <Tv className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h1 className={`text-xl font-black tracking-tight ${palette.namePrimary}`}>
              {isIt ? 'Tabellone TV non disponibile' : 'TV Leaderboard unavailable'}
            </h1>
            <p className={`text-sm ${palette.textMuted}`}>{reasonText}</p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onExit}
              className="px-5 py-2.5 rounded-xl bg-[#ea580c] hover:bg-[#f97316] text-[#ffffff] text-sm font-bold transition-colors flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              {isIt ? 'Torna indietro' : 'Go back'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const ev = data.event;
  const soc = data.society;
  const isSocPro = String(soc?.plan || 'base').toLowerCase() === 'pro';
  const hasSponsor = isSocPro && Boolean(soc?.sponsor_name || soc?.sponsor_logo);

  const formattedTime = nowClock.toLocaleTimeString(isIt ? 'it-IT' : 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const formattedUpdated = lastUpdated
    ? lastUpdated.toLocaleTimeString(isIt ? 'it-IT' : 'en-GB', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  return (
    <div
      className={`h-screen flex flex-col overflow-hidden transition-colors duration-300 ${palette.page}`}
    >
      {/* Top Header */}
      <header className={`relative border-b px-5 lg:px-10 py-3.5 flex items-center justify-between gap-4 shrink-0 ${palette.header}`}>
        <div className="flex items-center gap-3.5 min-w-0">
          {soc?.logo ? (
            <img
              src={soc.logo}
              alt={soc.name || ev.location || 'Club'}
              className="w-11 h-11 lg:w-14 lg:h-14 object-contain rounded-xl bg-[#ffffff] p-1 border border-[#e5e5e5]/40 shrink-0"
            />
          ) : (
            <div className="w-11 h-11 lg:w-14 lg:h-14 rounded-xl bg-[#ea580c]/15 text-[#f97316] flex items-center justify-center font-black text-lg shrink-0">
              {(ev.location || 'TV').slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <h1 className={`text-lg lg:text-3xl font-black tracking-tight truncate leading-tight ${palette.namePrimary}`}>
              {ev.name}
            </h1>
            <div className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs lg:text-base font-medium mt-0.5 ${palette.textMuted}`}>
              <span className="truncate">{ev.location || soc?.name}</span>
              {ev.discipline && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{getDisciplineAcronym(ev.discipline)}</span>
                </>
              )}
              {ev.start_date && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formatDateShort(ev.start_date, isIt)}</span>
                </>
              )}
              {ev.targets ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{ev.targets} {isIt ? 'piattelli' : 'targets'}</span>
                </>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-5 shrink-0">
          {connectionLost ? (
            <div className="flex items-center gap-2 text-[#fbbf24] text-xs lg:text-sm font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">
                {isIt ? 'Offline · dati salvati' : 'Offline · cached data'}
              </span>
            </div>
          ) : (
            <div className="text-right hidden sm:block">
              <div className="flex items-center justify-end gap-2 text-xs lg:text-sm font-bold uppercase tracking-wider text-[#f97316]">
                <span className="w-2 h-2 rounded-full bg-[#f97316]" />
                <span>Live</span>
              </div>
              {formattedUpdated && (
                <div className={`text-xs mt-0.5 tabular-nums ${palette.textMuted}`}>
                  {isIt ? 'Aggiornato' : 'Updated'} {formattedUpdated}
                </div>
              )}
            </div>
          )}

          <div className={`text-2xl lg:text-4xl font-black tracking-tight tabular-nums ${palette.namePrimary}`}>
            {formattedTime}
          </div>
        </div>

        {/* Slide progress hairline */}
        {slides.length > 0 && (
          <div className={`absolute bottom-0 left-0 right-0 h-[3px] ${palette.progressTrack}`}>
            <div
              className="h-full bg-[#f97316] transition-[width] duration-100 ease-linear"
              style={{ width: `${progress}%` }}
            />
          </div>
        )}
      </header>

      {/* Slide Title & Quick Category Tabs */}
      {currentSlide && (
        <div className={`px-5 lg:px-10 py-3 border-b shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${palette.header}`}>
          <div className="flex items-baseline gap-3 min-w-0">
            <h2 className={`text-xl lg:text-3xl font-black tracking-tight truncate ${palette.namePrimary}`}>
              {currentSlide.title}
            </h2>
            {currentSlide.subtitle && (
              <span className={`text-sm lg:text-lg font-medium whitespace-nowrap ${palette.textMuted}`}>
                {currentSlide.subtitle}
              </span>
            )}
          </div>

          {slides.length > 1 && (
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full">
              {slides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSlideIndex(idx)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                    idx === slideIndex
                      ? 'bg-[#ea580c] text-[#ffffff]'
                      : palette.tabInactive
                  }`}
                >
                  {s.shortLabel}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Scrollable Display Area (supports both manual and smooth auto-scroll) */}
      <main
        ref={scrollContainerRef}
        onWheel={handleManualScroll}
        onTouchMove={handleManualScroll}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-auto px-5 lg:px-10 pb-24"
      >
        {!currentSlide ? (
          <div className="min-h-[60vh] flex flex-col items-center justify-center text-center gap-3">
            <Tv className={`w-12 h-12 ${palette.textMuted}`} />
            <h2 className={`text-2xl font-bold ${palette.namePrimary}`}>
              {isIt ? 'In attesa dei primi dati' : 'Waiting for initial data'}
            </h2>
            <p className={`text-base max-w-md ${palette.textMuted}`}>
              {isIt
                ? 'Appena la società pubblicherà l’ordine di tiro o i primi risultati, appariranno automaticamente su questo schermo.'
                : 'As soon as the club publishes the shooting order or first results, they will appear here automatically.'}
            </p>
          </div>
        ) : (
          <div key={currentSlide.id} className="animate-in fade-in duration-300">
            {/* Standings Table (sticky column header, series always visible) */}
            {currentSlide.kind === 'standings' && currentSlide.rows && (
              <div>
                <table className="w-full border-collapse min-w-[640px]">
                  <thead className="sticky top-0 z-10">
                    <tr className={`text-xs lg:text-sm font-bold uppercase tracking-wider border-b ${palette.stickyHead}`}>
                      <th className="py-3 pl-2 pr-2 text-left w-12 lg:w-16">#</th>
                      <th className="py-3 px-2.5 text-left">
                        {isIt ? 'Tiratore' : 'Shooter'}
                      </th>
                      <th className="py-3 px-2.5 text-left hidden md:table-cell">
                        {isIt ? 'Società' : 'Club'}
                      </th>
                      <th className="py-3 px-2 text-center w-20 lg:w-24">
                        {isIt ? 'Cat / Q' : 'Cat / Q'}
                      </th>
                      {Array.from({ length: maxSeriesCols }).map((_, idx) => (
                        <th key={idx} className="py-3 px-1.5 text-center w-11 lg:w-14 tabular-nums">
                          S{idx + 1}
                        </th>
                      ))}
                      <th className="py-3 px-2.5 text-right w-20 lg:w-24">
                        {isIt ? 'Tot' : 'Tot'}
                      </th>
                      <th className="py-3 pl-1.5 pr-2 text-right w-14 lg:w-16">
                        SO
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentSlide.rows.map((r, i) => {
                      const rank = i + 1;
                      const catKey = normalizeCategoryKey(r.category);
                      const catShort = catKey ? getCategoryTitle(catKey, isIt).short : '';
                      const qualShort = r.qualification
                        ? formatQualificationDisplay(r.qualification, ev.type, true)
                        : '';
                      const isPodium = rank <= 3;
                      const rankColor =
                        rank === 1
                          ? 'text-[#f59e0b]'
                          : rank === 2
                            ? palette.rankSilver
                            : rank === 3
                              ? 'text-[#fb923c]'
                              : palette.textMuted;
                      const rowSeries = getSeriesList(r);

                      return (
                        <tr
                          key={r.id ?? `${r.user_surname}-${i}`}
                          className={`border-b ${palette.rowDivider} ${
                            rank === 1 ? palette.rowLeader : ''
                          }`}
                        >
                          <td className={`py-3 lg:py-3.5 pl-2 pr-2 text-lg lg:text-2xl font-black tabular-nums ${rankColor}`}>
                            {rank}
                          </td>
                          <td className="py-3 lg:py-3.5 px-2.5 whitespace-nowrap">
                            <span className={`text-base lg:text-xl ${isPodium ? 'font-black' : 'font-bold'} ${palette.namePrimary}`}>
                              {r.user_surname}
                            </span>{' '}
                            <span className={`text-sm lg:text-lg font-normal ${palette.nameSecondary}`}>
                              {r.user_name}
                            </span>
                          </td>
                          <td className={`py-3 lg:py-3.5 px-2.5 text-sm lg:text-base hidden md:table-cell max-w-[240px] truncate ${palette.textMuted}`}>
                            {r.society || '—'}
                          </td>
                          <td className={`py-3 lg:py-3.5 px-2 text-center text-xs lg:text-sm font-semibold whitespace-nowrap ${palette.textMuted}`}>
                            {[
                              catShort,
                              qualShort && qualShort !== 'N/D' ? qualShort : '',
                            ]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </td>
                          {Array.from({ length: maxSeriesCols }).map((_, sIdx) => {
                            const val = rowSeries[sIdx];
                            return (
                              <td
                                key={sIdx}
                                className={`py-3 lg:py-3.5 px-1.5 text-center text-sm lg:text-lg font-semibold tabular-nums ${palette.nameSecondary}`}
                              >
                                {val !== undefined && val !== null && val !== '' ? val : '—'}
                              </td>
                            );
                          })}
                          <td className="py-3 lg:py-3.5 px-2.5 text-right text-xl lg:text-3xl font-black tabular-nums text-[#f97316]">
                            {r.totalscore ?? 0}
                          </td>
                          <td className={`py-3 lg:py-3.5 pl-1.5 pr-2 text-right text-sm lg:text-lg font-bold tabular-nums ${palette.textMuted}`}>
                            {r.shoot_off !== null && r.shoot_off !== undefined && r.shoot_off !== ''
                              ? r.shoot_off
                              : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Teams Table */}
            {currentSlide.kind === 'teams' && currentSlide.teamRows && (
              <div>
                <table className="w-full border-collapse">
                  <thead className="sticky top-0 z-10">
                    <tr className={`text-xs lg:text-sm font-bold uppercase tracking-wider border-b ${palette.stickyHead}`}>
                      <th className="py-3 pl-2 pr-3 text-left w-16">#</th>
                      <th className="py-3 px-3 text-left">{isIt ? 'Squadra' : 'Team'}</th>
                      <th className="py-3 px-3 text-left hidden md:table-cell">{isIt ? 'Società' : 'Club'}</th>
                      <th className="py-3 px-3 text-center w-28">{isIt ? 'Tiratori' : 'Shooters'}</th>
                      <th className="py-3 px-3 text-right w-28">{isIt ? 'Totale' : 'Total'}</th>
                      <th className="py-3 pl-2 pr-3 text-right w-20">SO</th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentSlide.teamRows.map((tr, i) => {
                      const rank = i + 1;
                      const rankColor =
                        rank === 1
                          ? 'text-[#f59e0b]'
                          : rank === 2
                            ? palette.rankSilver
                            : rank === 3
                              ? 'text-[#fb923c]'
                              : palette.textMuted;
                      return (
                        <tr key={tr.id} className={`border-b ${palette.rowDivider}`}>
                          <td className={`py-3.5 pl-2 pr-3 text-xl lg:text-2xl font-black tabular-nums ${rankColor}`}>
                            {rank}
                          </td>
                          <td className={`py-3.5 px-3 text-lg lg:text-2xl font-bold ${palette.namePrimary}`}>
                            {tr.name}
                          </td>
                          <td className={`py-3.5 px-3 text-base lg:text-lg hidden md:table-cell ${palette.textMuted}`}>
                            {tr.society || '—'}
                          </td>
                          <td className={`py-3.5 px-3 text-center text-base lg:text-lg tabular-nums ${palette.textMuted}`}>
                            {tr.membersCount}/{tr.expectedCount}
                          </td>
                          <td className="py-3.5 px-3 text-right text-2xl lg:text-3xl font-black tabular-nums text-[#f97316]">
                            {tr.total}
                          </td>
                          <td className={`py-3.5 pl-2 pr-3 text-right text-base lg:text-lg font-bold tabular-nums ${palette.textMuted}`}>
                            {tr.shootOff > 0 ? tr.shootOff : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Shooting Order / Squads Slide */}
            {currentSlide.kind === 'odt' && currentSlide.squadSlot && (
              <div className="pt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {currentSlide.squadSlot.squads.map((squad) => (
                  <div
                    key={squad.id}
                    className={`rounded-2xl border p-5 flex flex-col ${palette.card}`}
                  >
                    <div className={`flex items-baseline justify-between pb-3 mb-3 border-b ${palette.rowDivider}`}>
                      <span className="text-xl lg:text-2xl font-black text-[#f97316]">
                        {isIt ? 'Campo' : 'Field'} {squad.field_number || '—'}
                      </span>
                      <span className={`text-sm lg:text-base font-semibold tabular-nums ${palette.textMuted}`}>
                        {isIt ? 'Batt.' : 'Sq.'} {squad.squad_number || '—'}
                        {squad.round_number ? ` · S${squad.round_number}` : ''}
                      </span>
                    </div>
                    <div className="space-y-2.5 flex-1">
                      {squad.members.map((m, idx) => {
                        const catKey = normalizeCategoryKey(m.category);
                        const cat = catKey ? getCategoryTitle(catKey, isIt).short : '';
                        const qual = m.qualification
                          ? formatQualificationDisplay(m.qualification, ev.type, true)
                          : '';
                        return (
                          <div
                            key={`${squad.id}-${m.bib_number || idx}-${m.last_name}`}
                            className={`flex items-baseline justify-between gap-3 py-1.5 border-b last:border-b-0 ${palette.rowDivider}`}
                          >
                            <div className="flex items-baseline gap-3 min-w-0">
                              <span className="text-base lg:text-lg font-black tabular-nums text-[#f97316] w-9 shrink-0">
                                {m.bib_number || idx + 1}
                              </span>
                              <div className="min-w-0">
                                <div className={`text-base lg:text-xl font-bold truncate leading-tight ${palette.namePrimary}`}>
                                  {m.last_name}{' '}
                                  <span className={`font-normal ${palette.nameSecondary}`}>
                                    {m.first_name}
                                  </span>
                                </div>
                                {m.society && (
                                  <div className={`text-xs lg:text-sm truncate ${palette.textMuted}`}>
                                    {m.society}
                                  </div>
                                )}
                              </div>
                            </div>
                            <span className={`text-xs lg:text-sm font-semibold shrink-0 ${palette.textMuted}`}>
                              {[cat, qual && qual !== 'N/D' ? qual : ''].filter(Boolean).join(' · ')}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Bottom Footer: QR Code + Official Sponsor (PRO) */}
      <footer className={`border-t px-5 lg:px-10 py-3 flex items-center justify-between gap-6 shrink-0 ${palette.header}`}>
        <div className="flex items-center gap-3.5 min-w-0">
          {qrDataUrl && (
            <img
              src={qrDataUrl}
              alt="QR"
              className="w-11 h-11 lg:w-14 lg:h-14 rounded-lg bg-[#ffffff] p-0.5 shrink-0"
            />
          )}
          <div className="min-w-0">
            <div className={`text-sm lg:text-base font-bold truncate ${palette.namePrimary}`}>
              {isIt ? 'Segui la gara dal telefono' : 'Follow this event on your phone'}
            </div>
            <div className={`text-xs lg:text-sm truncate ${palette.textMuted}`}>
              {isIt ? 'Inquadra il codice QR' : 'Scan the QR code'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          {hasSponsor && soc && (
            <div className="flex items-center gap-3">
              <span className={`text-xs uppercase tracking-wider font-semibold hidden sm:inline ${palette.textMuted}`}>
                {isIt ? 'Sponsor Ufficiale' : 'Official Sponsor'}
              </span>
              {soc.sponsor_logo && (
                <img
                  src={soc.sponsor_logo}
                  alt={soc.sponsor_name || 'Sponsor'}
                  className="h-9 lg:h-11 w-auto max-w-[160px] object-contain rounded-lg bg-[#ffffff] px-2 py-1"
                />
              )}
              {soc.sponsor_name && (
                <span className={`text-sm lg:text-lg font-black tracking-tight ${palette.namePrimary}`}>
                  {soc.sponsor_name}
                </span>
              )}
            </div>
          )}
        </div>
      </footer>

      {/* Auto-hiding floating control bar */}
      <div
        className={`fixed bottom-20 left-1/2 -translate-x-1/2 z-50 transition-all duration-300 max-w-[96vw] ${
          controlsVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3 pointer-events-none'
        }`}
      >
        <div
          className={`flex flex-wrap items-center justify-center gap-1.5 px-3 py-2 rounded-2xl border shadow-2xl backdrop-blur-md ${palette.controlBar}`}
        >
          <button
            type="button"
            onClick={onExit}
            className={`h-9 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${palette.controlHover}`}
            title={isIt ? 'Esci dalla modalità TV' : 'Exit TV mode'}
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">{isIt ? 'Esci' : 'Exit'}</span>
          </button>

          <div className={`w-px h-5 ${palette.dividerV}`} />

          <button
            type="button"
            onClick={() => setSlideIndex((prev) => (prev - 1 + slides.length) % Math.max(1, slides.length))}
            disabled={slides.length <= 1}
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors disabled:opacity-40 ${palette.controlHover}`}
            aria-label={isIt ? 'Schermata precedente' : 'Previous slide'}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setIsPaused((p) => !p)}
            className="w-9 h-9 rounded-xl bg-[#ea580c] hover:bg-[#f97316] text-[#ffffff] flex items-center justify-center transition-colors"
            aria-label={isPaused ? (isIt ? 'Riprendi rotazione' : 'Resume') : (isIt ? 'Pausa rotazione' : 'Pause')}
          >
            {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setSlideIndex((prev) => (prev + 1) % Math.max(1, slides.length))}
            disabled={slides.length <= 1}
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors disabled:opacity-40 ${palette.controlHover}`}
            aria-label={isIt ? 'Schermata successiva' : 'Next slide'}
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <div className={`w-px h-5 ${palette.dividerV}`} />

          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#737373]/15">
            {([
              { id: 'all', label: isIt ? 'Tutto' : 'All' },
              { id: 'standings', label: isIt ? 'Classifiche' : 'Standings' },
              { id: 'odt', label: 'ODT' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setMode(opt.id);
                  setSlideIndex(0);
                }}
                className={`px-2.5 py-1.5 rounded-md text-xs font-bold transition-colors ${
                  mode === opt.id ? 'bg-[#ea580c] text-[#ffffff]' : palette.tabInactive
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={intervalSec}
            onChange={(e) => setIntervalSec(Number(e.target.value))}
            aria-label={isIt ? 'Intervallo rotazione' : 'Slide interval'}
            className={`h-9 px-2 rounded-xl text-xs font-bold border outline-none ${palette.select}`}
          >
            <option value={8}>8s</option>
            <option value={12}>12s</option>
            <option value={20}>20s</option>
            <option value={30}>30s</option>
          </select>

          <select
            value={refreshSec}
            onChange={(e) => setRefreshSec(Number(e.target.value))}
            aria-label={isIt ? 'Aggiornamento dati' : 'Auto refresh'}
            className={`h-9 px-2 rounded-xl text-xs font-bold border outline-none hidden sm:block ${palette.select}`}
          >
            <option value={30}>Sync 30s</option>
            <option value={60}>Sync 60s</option>
            <option value={0}>Sync Off</option>
          </select>

          <button
            type="button"
            onClick={() => fetchTvBoard(true)}
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${palette.controlHover}`}
            title={isIt ? 'Aggiorna ora' : 'Refresh now'}
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-[#f97316]' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${palette.controlHover}`}
            title={isDark ? (isIt ? 'Tema chiaro' : 'Light theme') : (isIt ? 'Tema scuro' : 'Dark theme')}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={handleCopyTvLink}
            className={`h-9 px-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
              copiedLink ? 'text-[#10b981]' : palette.controlHover
            }`}
            title={isIt ? 'Copia link per Smart TV' : 'Copy Smart TV link'}
          >
            {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span className="hidden md:inline">{copiedLink ? (isIt ? 'Copiato' : 'Copied') : 'Link TV'}</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${palette.controlHover}`}
            title={isFullscreen ? (isIt ? 'Esci da schermo intero' : 'Exit fullscreen') : (isIt ? 'Schermo intero' : 'Fullscreen')}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};

export default TvLeaderboardView;
