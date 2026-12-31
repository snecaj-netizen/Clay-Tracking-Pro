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
  X,
  Pin,
  PinOff,
  Megaphone,
} from 'lucide-react';
import { getDisciplineAcronym } from '../types';
import { shortenCategoryName, formatQualificationDisplay } from '../ratingUtils';
import { useLanguage } from '../contexts/LanguageContext';
import {
  DEFAULT_TV_SETTINGS,
  normalizeTvSettings,
  type TvBoardSettings,
  type TvSlideFilterMode,
} from '../lib/tvSettings';

interface TvLeaderboardViewProps {
  eventId: string;
  token?: string | null;
  onExit: () => void;
}

interface TvPrizeSetting {
  type: 'categoria' | 'qualifica';
  name: string;
  count: number;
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
  has_society_ranking?: boolean;
  has_team_ranking?: boolean;
  prize_settings?: TvPrizeSetting[];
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
  user_id?: number | string;
  user_name: string;
  user_surname: string;
  society?: string;
  category?: string;
  qualification?: string;
  is_cacciatore?: boolean;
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

interface TvTeamMember {
  id?: number | string;
  first_name?: string;
  last_name?: string;
  qualification?: string;
  is_cacciatore?: boolean;
}

interface TvTeam {
  id: number | string;
  name: string;
  society?: string;
  type?: string;
  team_type?: string;
  discipline?: string;
  size?: number;
  members?: TvTeamMember[];
  member_ids?: (number | string)[];
}

interface TvBoardPayload {
  allowed: boolean;
  reason?: string;
  canManage?: boolean;
  tvSettings?: TvBoardSettings;
  event?: TvEvent;
  society?: TvSociety | null;
  results?: TvResult[];
  squads?: TvSquad[];
  teams?: TvTeam[];
  updatedAt?: string;
}

interface TvTeamMemberDetail {
  name: string;
  scores: (number | string | null)[];
  score: number;
  shootOff: number;
}

interface TvTeamRow {
  id: string | number;
  name: string;
  total: number;
  shootOff: number;
  seriesTotals: (number | null)[];
  membersCount: number;
  expectedCount: number;
  memberDetails: TvTeamMemberDetail[];
}

interface TvSlide {
  id: string;
  kind: 'standings' | 'teams' | 'odt';
  shortLabel: string;
  title: string;
  subtitle?: string;
  columnHeader?: string;
  rows?: TvResult[];
  teamRows?: TvTeamRow[];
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

const normalizeQualificationKey = (raw?: string | null): string => {
  const s = String(raw || '').trim().toUpperCase();
  if (!s || s === 'N/D' || s === '-' || s === '—' || s === 'NESSUNA') return '';
  if (s === 'LA' || s === 'LAD' || s.startsWith('LADY') || s === 'W' || s === 'WOMAN' || s === 'DONNA' || s === 'DONNE') return 'LADY';
  if (s === 'SG' || s.includes('SETT') || s.includes('GIOV')) return 'SG';
  if (s === 'JU' || s === 'JUN' || s === 'JM' || s === 'JW' || s.startsWith('JUNIOR')) return 'JUNIOR';
  if (s === 'VE' || s === 'VET' || s.startsWith('VETERAN')) return 'VETERANI';
  if (s === 'MA' || s === 'MAS' || s.startsWith('MASTER')) return 'MASTER';
  if (s === 'PT' || s === 'PR' || s === 'PA' || s.includes('PARAL') || s.includes('PARA')) return 'PARALIMPICI';
  if (s === 'SE' || s === 'SEN' || s === 'SR' || s === 'SNR' || s.startsWith('SENIOR')) return 'SENIOR';
  return '';
};

const normalizeCategoryKey = (raw?: string | null): string => {
  const s = String(raw || '').trim().toUpperCase();
  if (!s || s === 'N/D' || s === '-' || s === '—' || s === 'NESSUNA') return '';
  // Never treat qualifications as categories (prevents Lady/Vet/Master/Junior duplicate tabs)
  if (normalizeQualificationKey(s)) return '';
  const compact = s.replace(/\s+/g, '').replace(/\./g, '');
  if (compact === 'E' || compact === 'ECC' || compact === 'ECCELLENZA' || compact.startsWith('ECCELL')) return 'E';
  if (compact === '1' || compact === '1*' || compact === '1^' || compact === '1ª' || compact === '1°' || compact === '1CAT' || compact.startsWith('PRIMA')) return '1*';
  if (compact === '2' || compact === '2*' || compact === '2^' || compact === '2ª' || compact === '2°' || compact === '2CAT' || compact.startsWith('SECONDA')) return '2*';
  if (compact === '3' || compact === '3*' || compact === '3^' || compact === '3ª' || compact === '3°' || compact === '3CAT' || compact.startsWith('TERZA')) return '3*';
  if (compact === 'CA' || compact === 'CACC' || compact.startsWith('CACC')) return 'CACCIATORE';
  if (compact === 'AM' || compact === 'AMA' || compact.startsWith('AMAT')) return 'AMATORE';
  const short = shortenCategoryName(s).toUpperCase();
  if (!short || short === 'N/D' || normalizeQualificationKey(short)) return '';
  if (short === 'CACC' || short.startsWith('CACC')) return 'CACCIATORE';
  if (short === 'AMA' || short.startsWith('AMAT')) return 'AMATORE';
  return short;
};

const getCategoryTitle = (key: string, isIt: boolean): { title: string; short: string } => {
  switch (key) {
    case 'E':
      return { title: isIt ? 'Eccellenza' : 'Excellence', short: isIt ? 'Ecc.' : 'Exc.' };
    case '1*':
      return { title: isIt ? '1ª Categoria' : '1st Category', short: '1ª' };
    case '2*':
      return { title: isIt ? '2ª Categoria' : '2nd Category', short: '2ª' };
    case '3*':
      return { title: isIt ? '3ª Categoria' : '3rd Category', short: '3ª' };
    case 'CACCIATORE':
      return { title: isIt ? 'Cacciatori' : 'Hunters', short: isIt ? 'Cacciatori' : 'Hunters' };
    case 'AMATORE':
      return { title: isIt ? 'Amatori' : 'Amateurs', short: isIt ? 'Amatori' : 'Amateurs' };
    default:
      return { title: key, short: key };
  }
};

const getQualificationTitle = (key: string, isIt: boolean): { title: string; short: string } => {
  switch (key) {
    case 'LADY':
      return { title: 'Lady', short: 'Lady' };
    case 'SG':
      return { title: isIt ? 'Settore Giovanile' : 'Youth Sector', short: 'SG' };
    case 'JUNIOR':
      return { title: 'Junior', short: 'Junior' };
    case 'VETERANI':
      return { title: isIt ? 'Veterani' : 'Veterans', short: isIt ? 'Vet.' : 'Vet.' };
    case 'MASTER':
      return { title: 'Master', short: 'Master' };
    case 'PARALIMPICI':
      return { title: isIt ? 'Paralimpici' : 'Para-Trap', short: 'PT' };
    default:
      return { title: key, short: key };
  }
};

const getEffectiveRankingPreference = (r: TvResult): 'categoria' | 'qualifica' => {
  const raw = String(r.ranking_preference || '').trim().toLowerCase();
  const wantsQual = raw.includes('qualific');
  const qualKey = normalizeQualificationKey(r.qualification);
  const hasDistinctQual = Boolean(qualKey && qualKey !== 'SENIOR');
  return wantsQual && hasDistinctQual ? 'qualifica' : 'categoria';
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

const isHunterTeamType = (rawType?: string | null): boolean => {
  const t = String(rawType || '').trim().toUpperCase();
  return t === 'CACCIATORI' || t.includes('CACCIATOR');
};

const isHunterMember = (member?: { qualification?: string; is_cacciatore?: boolean } | null): boolean => {
  if (!member) return false;
  if (member.is_cacciatore) return true;
  const q = String(member.qualification || '').trim().toUpperCase();
  return q === 'CA' || q.startsWith('CACC');
};

const getTeamTypeMeta = (
  rawType: string | undefined | null,
  isIt: boolean
): { key: string; title: string; short: string; isHunter: boolean; order: number } => {
  const trimmed = String(rawType || '').trim();
  const upper = trimmed.toUpperCase();
  if (!trimmed) {
    return {
      key: '__DEFAULT__',
      title: isIt ? 'Classifica Squadre' : 'Team Standings',
      short: isIt ? 'Squadre' : 'Teams',
      isHunter: false,
      order: 0,
    };
  }
  if (isHunterTeamType(trimmed)) {
    return {
      key: 'CACCIATORI',
      title: isIt ? 'Classifica Squadre Cacciatori' : 'Hunter Team Standings',
      short: isIt ? 'Sq. Cacc.' : 'Hunters',
      isHunter: true,
      order: 90,
    };
  }
  if (upper === 'SP_A') {
    return {
      key: 'SP_A',
      title: isIt ? 'Squadre · Tipologia A' : 'Teams · Type A',
      short: 'Sq. A',
      isHunter: false,
      order: 10,
    };
  }
  if (upper === 'SP_B') {
    return {
      key: 'SP_B',
      title: isIt ? 'Squadre · Tipologia B' : 'Teams · Type B',
      short: 'Sq. B',
      isHunter: false,
      order: 11,
    };
  }
  if (upper === 'PC_A') {
    return {
      key: 'PC_A',
      title: isIt ? 'Squadre · Settore A' : 'Teams · Section A',
      short: 'Sett. A',
      isHunter: false,
      order: 10,
    };
  }
  if (upper === 'PC_B') {
    return {
      key: 'PC_B',
      title: isIt ? 'Squadre · Settore B' : 'Teams · Section B',
      short: 'Sett. B',
      isHunter: false,
      order: 11,
    };
  }
  if (upper === 'TAV_FITAV') {
    return {
      key: 'TAV_FITAV',
      title: isIt ? 'Squadre · Tesserati' : 'Teams · FITAV',
      short: 'Tesserati',
      isHunter: false,
      order: 12,
    };
  }
  if (upper === 'SQUADRA_TIRATORI') {
    return {
      key: 'SQUADRA_TIRATORI',
      title: isIt ? 'Squadre · Libere' : 'Teams · Open',
      short: isIt ? 'Libere' : 'Open',
      isHunter: false,
      order: 50,
    };
  }
  const shortLabel = trimmed.length > 12 ? `${trimmed.slice(0, 11)}…` : trimmed;
  return {
    key: upper,
    title: isIt ? `Squadre · ${trimmed}` : `Teams · ${trimmed}`,
    short: shortLabel,
    isHunter: false,
    order: 30,
  };
};

const isRestrictedSocietyCategory = (cat?: string | null): boolean => {
  const key = normalizeCategoryKey(cat);
  return key === 'E' || key === '1*';
};

const parseShootOffValue = (val: number | string | null | undefined): number => {
  if (val === null || val === undefined || val === '') return 0;
  const n = parseInt(String(val), 10);
  return Number.isFinite(n) ? n : 0;
};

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

  const [theme, setTheme] = useState<'dark' | 'light'>(DEFAULT_TV_SETTINGS.theme);
  const [isPaused, setIsPaused] = useState(DEFAULT_TV_SETTINGS.isPaused);
  const [intervalSec, setIntervalSec] = useState<number>(DEFAULT_TV_SETTINGS.intervalSec);
  const [refreshSec, setRefreshSec] = useState<number>(DEFAULT_TV_SETTINGS.refreshSec);
  const [mode, setMode] = useState<TvSlideFilterMode>(DEFAULT_TV_SETTINGS.mode);
  const [pinnedSlideId, setPinnedSlideId] = useState<string | null>(DEFAULT_TV_SETTINGS.pinnedSlideId);
  const [tickerMessage, setTickerMessage] = useState<string>(DEFAULT_TV_SETTINGS.tickerMessage);
  const [autoFullscreen, setAutoFullscreen] = useState<boolean>(DEFAULT_TV_SETTINGS.autoFullscreen);
  const [recentlyUpdatedIds, setRecentlyUpdatedIds] = useState<Set<string>>(() => new Set());
  const [fsPromptDismissed, setFsPromptDismissed] = useState(false);

  const fsRequestedFromUrl = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('fs') === '1';
  }, []);

  const [slideIndex, setSlideIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [openMenu, setOpenMenu] = useState<'interval' | 'refresh' | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const controlBarRef = useRef<HTMLDivElement | null>(null);
  const hideControlsTimer = useRef<number | null>(null);
  const openMenuRef = useRef<'interval' | 'refresh' | null>(null);
  const isHoveringControlsRef = useRef<boolean>(false);
  const suppressRevealUntilRef = useRef<number>(0);
  const manualScrollPauseRef = useRef<number>(0);
  const prevScoreSignatureRef = useRef<Map<string, string> | null>(null);
  const clearHighlightTimerRef = useRef<number | null>(null);
  const triedAutoFsRef = useRef<boolean>(false);

  const canManage = Boolean(data?.canManage);
  openMenuRef.current = openMenu;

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

        // Detect newly updated shooter scores across live refreshes
        if (json.allowed && Array.isArray(json.results)) {
          const nextMap = new Map<string, string>();
          const changed = new Set<string>();
          const prevMap = prevScoreSignatureRef.current;
          for (const r of json.results) {
            const key = String(r.id ?? `${r.user_surname}-${r.user_name}`);
            const sig = `${r.totalscore ?? ''}|${JSON.stringify(r.scores ?? [])}|${r.shoot_off ?? ''}`;
            nextMap.set(key, sig);
            if (prevMap && prevMap.get(key) !== sig) {
              changed.add(key);
            }
          }
          prevScoreSignatureRef.current = nextMap;
          if (changed.size > 0) {
            setRecentlyUpdatedIds(changed);
            if (clearHighlightTimerRef.current) window.clearTimeout(clearHighlightTimerRef.current);
            clearHighlightTimerRef.current = window.setTimeout(() => {
              setRecentlyUpdatedIds(new Set());
            }, 10000);
          }
        }

        // Apply server-synced TV settings configured by Admin / hosting PRO society
        if (json.tvSettings) {
          const synced = normalizeTvSettings(json.tvSettings);
          setMode(synced.mode);
          setIntervalSec(synced.intervalSec);
          setRefreshSec(synced.refreshSec);
          setTheme(synced.theme);
          setIsPaused(synced.isPaused);
          setPinnedSlideId(synced.pinnedSlideId);
          setTickerMessage(synced.tickerMessage);
          setAutoFullscreen(synced.autoFullscreen);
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

  const persistTvSettings = useCallback(
    async (patch: Partial<TvBoardSettings>) => {
      if (patch.mode !== undefined) setMode(patch.mode);
      if (patch.intervalSec !== undefined) setIntervalSec(patch.intervalSec);
      if (patch.refreshSec !== undefined) setRefreshSec(patch.refreshSec);
      if (patch.theme !== undefined) setTheme(patch.theme);
      if (patch.isPaused !== undefined) setIsPaused(patch.isPaused);
      if (patch.pinnedSlideId !== undefined) setPinnedSlideId(patch.pinnedSlideId);
      if (patch.tickerMessage !== undefined) setTickerMessage(patch.tickerMessage);
      if (patch.autoFullscreen !== undefined) setAutoFullscreen(patch.autoFullscreen);

      if (!canManage) return;
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'X-Requested-With': 'fetch',
        };
        if (token && token !== 'session' && token !== 'null' && token !== 'undefined') {
          headers.Authorization = `Bearer ${token}`;
        }
        const res = await fetch(`/api/events/${encodeURIComponent(eventId)}/tv-settings`, {
          method: 'PUT',
          headers,
          credentials: 'same-origin',
          body: JSON.stringify(patch),
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.tvSettings) {
            const synced = normalizeTvSettings(json.tvSettings);
            setMode(synced.mode);
            setIntervalSec(synced.intervalSec);
            setRefreshSec(synced.refreshSec);
            setTheme(synced.theme);
            setIsPaused(synced.isPaused);
            setPinnedSlideId(synced.pinnedSlideId);
            setTickerMessage(synced.tickerMessage);
            setAutoFullscreen(synced.autoFullscreen);
          }
        }
      } catch {
        // Keep optimistic UI update
      }
    },
    [canManage, eventId, token]
  );

  useEffect(() => {
    return () => {
      if (clearHighlightTimerRef.current) window.clearTimeout(clearHighlightTimerRef.current);
    };
  }, []);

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
    if (Date.now() < suppressRevealUntilRef.current) return;
    setControlsVisible(true);
    if (hideControlsTimer.current) window.clearTimeout(hideControlsTimer.current);
    if (openMenuRef.current || isHoveringControlsRef.current) return;
    hideControlsTimer.current = window.setTimeout(() => {
      if (!openMenuRef.current && !isHoveringControlsRef.current) {
        setControlsVisible(false);
      }
    }, 4500);
  }, []);

  const handleDismissControls = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    suppressRevealUntilRef.current = Date.now() + 900;
    isHoveringControlsRef.current = false;
    if (hideControlsTimer.current) window.clearTimeout(hideControlsTimer.current);
    setOpenMenu(null);
    setControlsVisible(false);
  }, []);

  useEffect(() => {
    if (openMenu) {
      setControlsVisible(true);
      if (hideControlsTimer.current) window.clearTimeout(hideControlsTimer.current);
    } else if (Date.now() >= suppressRevealUntilRef.current) {
      revealControls();
    }
  }, [openMenu, revealControls]);

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (
        openMenuRef.current &&
        controlBarRef.current &&
        e.target instanceof Node &&
        !controlBarRef.current.contains(e.target)
      ) {
        setOpenMenu(null);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openMenuRef.current) {
        e.stopPropagation();
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    document.addEventListener('touchstart', onOutsideClick);
    window.addEventListener('keydown', onEsc, true);
    return () => {
      document.removeEventListener('mousedown', onOutsideClick);
      document.removeEventListener('touchstart', onOutsideClick);
      window.removeEventListener('keydown', onEsc, true);
    };
  }, []);

  useEffect(() => {
    revealControls();
    const events = ['mousemove', 'mousedown', 'touchstart', 'keydown', 'wheel'];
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

  // Attempt automatic fullscreen when launched with ?fs=1 (from TvConfigModal)
  useEffect(() => {
    if (!data?.allowed || triedAutoFsRef.current) return;
    if (!fsRequestedFromUrl) return;
    if (document.fullscreenElement) return;
    triedAutoFsRef.current = true;
    void document.documentElement.requestFullscreen?.().catch(() => {
      // Browser blocked auto-fullscreen without user gesture; the one-click prompt will appear
    });
  }, [data?.allowed, fsRequestedFromUrl]);

  const showFsPrompt =
    Boolean(data?.allowed) &&
    !isFullscreen &&
    !fsPromptDismissed &&
    (fsRequestedFromUrl || (canManage && autoFullscreen));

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

    const includeOverall =
      mode === 'all' || mode === 'standings' || mode === 'general_and_teams';
    const includeCategories = mode === 'all' || mode === 'standings';
    const includeTeams =
      mode === 'all' ||
      mode === 'standings' ||
      mode === 'general_and_teams' ||
      mode === 'teams_only';

    if (includeOverall || includeCategories || includeTeams) {
      if (results.length > 0) {
        const sortedOverall = [...results].sort(sortResultsFitav);

        // 1. Overall (hidden only in teams_only and odt modes)
        if (includeOverall) {
          built.push({
            id: 'overall',
            kind: 'standings',
            shortLabel: isIt ? 'Generale' : 'Overall',
            title: isIt ? 'Classifica Generale' : 'Overall Standings',
            subtitle: `${sortedOverall.length} ${isIt ? 'tiratori' : 'shooters'}`,
            rows: sortedOverall,
          });
        }

        // 2. Single Category (in official FITAV order) — hidden in general_and_teams & teams_only modes
        if (includeCategories) {
          const catMap = new Map<string, TvResult[]>();
          const qualMap = new Map<string, TvResult[]>();
          for (const r of sortedOverall) {
            const pref = getEffectiveRankingPreference(r);
            if (pref === 'qualifica') {
              const qualKey = normalizeQualificationKey(r.qualification);
              if (qualKey && qualKey !== 'SENIOR') {
                if (!qualMap.has(qualKey)) qualMap.set(qualKey, []);
                qualMap.get(qualKey)!.push(r);
                continue;
              }
            }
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

          // 3. Qualifications (deduplicated canonical keys, excluding Senior and any category labels)
          const qualOrder = ['LADY', 'SG', 'JUNIOR', 'VETERANI', 'MASTER', 'PARALIMPICI'];

          const sortedQuals = Array.from(qualMap.keys()).sort((a, b) => {
            const ia = qualOrder.indexOf(a);
            const ib = qualOrder.indexOf(b);
            if (ia !== -1 && ib !== -1) return ia - ib;
            if (ia !== -1) return -1;
            if (ib !== -1) return 1;
            return a.localeCompare(b);
          });

          for (const qualKey of sortedQuals) {
            const rows = qualMap.get(qualKey) || [];
            if (rows.length > 0) {
              const labels = getQualificationTitle(qualKey, isIt);
              built.push({
                id: `qual-${qualKey}`,
                kind: 'standings',
                shortLabel: labels.short,
                title: labels.title,
                subtitle: `${rows.length} ${isIt ? 'tiratori' : 'shooters'}`,
                rows,
              });
            }
          }
        }

        const computeSeriesTotals = (details: TvTeamMemberDetail[]): (number | null)[] => {
          const maxLen = details.reduce((m, d) => Math.max(m, d.scores.length), 0);
          const totals: (number | null)[] = [];
          for (let sIdx = 0; sIdx < maxLen; sIdx++) {
            let sum = 0;
            let hasAny = false;
            for (const d of details) {
              const raw = d.scores[sIdx];
              if (raw !== undefined && raw !== null && raw !== '') {
                const n = Number(raw);
                if (Number.isFinite(n)) {
                  sum += n;
                  hasAny = true;
                }
              }
            }
            totals.push(hasAny ? sum : null);
          }
          return totals;
        };

        // 4. Dedicated Society Ranking (exact portal rule: top 3 per society, max 1 E/1*)
        if (includeTeams && data.event.has_society_ranking) {
          const socMap = new Map<string, TvResult[]>();
          for (const r of sortedOverall) {
            const rawSoc = String(r.society || '').trim();
            if (!rawSoc) continue;
            const normKey = normalizeToken(rawSoc);
            if (!socMap.has(normKey)) socMap.set(normKey, []);
            socMap.get(normKey)!.push(r);
          }

          const societyRows: TvTeamRow[] = Array.from(socMap.values())
            .filter((list) => list.length >= 3)
            .map((list) => {
              const displaySocName = String(list[0].society || '').trim();
              const top3: TvResult[] = [];
              let restrictedCount = 0;
              for (const shooter of list) {
                if (top3.length >= 3) break;
                if (isRestrictedSocietyCategory(shooter.category)) {
                  if (restrictedCount < 1) {
                    top3.push(shooter);
                    restrictedCount += 1;
                  }
                } else {
                  top3.push(shooter);
                }
              }
              const total = top3.reduce((sum, s) => sum + (Number(s.totalscore ?? 0) || 0), 0);
              const shootOff = top3.reduce((sum, s) => sum + parseShootOffValue(s.shoot_off), 0);
              const memberDetails: TvTeamMemberDetail[] = top3.map((s) => ({
                name: `${s.user_surname} ${s.user_name}`.trim(),
                scores: getSeriesList(s),
                score: Number(s.totalscore ?? 0) || 0,
                shootOff: parseShootOffValue(s.shoot_off),
              }));
              return {
                id: `soc-${normalizeToken(displaySocName)}`,
                name: displaySocName,
                total,
                shootOff,
                seriesTotals: computeSeriesTotals(memberDetails),
                membersCount: top3.length,
                expectedCount: 3,
                memberDetails,
              };
            })
            .sort((a, b) => (b.total !== a.total ? b.total - a.total : b.shootOff - a.shootOff));

          if (societyRows.length > 0) {
            built.push({
              id: 'societies',
              kind: 'teams',
              shortLabel: isIt ? 'Società' : 'Clubs',
              title: isIt ? 'Classifica Società' : 'Club Standings',
              subtitle: `${societyRows.length} ${isIt ? 'società' : 'clubs'}`,
              columnHeader: isIt ? 'Società' : 'Club',
              teamRows: societyRows,
            });
          }
        }

        // 5. Teams grouped strictly by team type (NO combined total slide when multiple types exist)
        if (includeTeams && teams.length > 0 && data.event.has_team_ranking !== false) {
          const resultByUserId = new Map<string, TvResult>();
          const resultByName = new Map<string, TvResult>();
          for (const r of results) {
            if (r.user_id !== undefined && r.user_id !== null && r.user_id !== '') {
              resultByUserId.set(String(r.user_id), r);
            }
            resultByName.set(normalizeToken(`${r.user_surname} ${r.user_name}`), r);
            resultByName.set(normalizeToken(`${r.user_name} ${r.user_surname}`), r);
          }

          const groupedTeams = new Map<
            string,
            {
              meta: ReturnType<typeof getTeamTypeMeta>;
              rows: TvTeamRow[];
            }
          >();

          for (const t of teams) {
            const rawType = t.type || t.team_type || '';
            const meta = getTeamTypeMeta(rawType, isIt);
            const rawMembers: TvTeamMember[] = Array.isArray(t.members) ? t.members : [];
            const hasHunterFlagged = rawMembers.some((m) => isHunterMember(m));
            const effectiveMembers =
              meta.isHunter && hasHunterFlagged
                ? rawMembers.filter((m) => isHunterMember(m))
                : rawMembers;

            let total = 0;
            let shootOff = 0;
            let counted = 0;
            const memberDetails: TvTeamMemberDetail[] = [];

            const matchedIds = new Set<string>();
            for (const m of effectiveMembers) {
              const res =
                (m.id !== undefined && m.id !== null ? resultByUserId.get(String(m.id)) : undefined) ||
                resultByName.get(normalizeToken(`${m.last_name || ''} ${m.first_name || ''}`)) ||
                resultByName.get(normalizeToken(`${m.first_name || ''} ${m.last_name || ''}`));
              const memberKey = m.id !== undefined && m.id !== null ? `id:${m.id}` : `n:${normalizeToken(`${m.last_name} ${m.first_name}`)}`;
              if (matchedIds.has(memberKey)) continue;
              matchedIds.add(memberKey);

              if (res) {
                const scoreVal = Number(res.totalscore ?? 0) || 0;
                const soVal = parseShootOffValue(res.shoot_off);
                total += scoreVal;
                shootOff += soVal;
                counted += 1;
                memberDetails.push({
                  name: `${res.user_surname || m.last_name || ''} ${res.user_name || m.first_name || ''}`.trim(),
                  scores: getSeriesList(res),
                  score: scoreVal,
                  shootOff: soVal,
                });
              }
            }

            // Fallback if member_ids exists without populated members objects
            if (effectiveMembers.length === 0 && Array.isArray(t.member_ids)) {
              for (const mid of t.member_ids) {
                const res = resultByUserId.get(String(mid));
                if (res) {
                  const scoreVal = Number(res.totalscore ?? 0) || 0;
                  const soVal = parseShootOffValue(res.shoot_off);
                  total += scoreVal;
                  shootOff += soVal;
                  counted += 1;
                  memberDetails.push({
                    name: `${res.user_surname} ${res.user_name}`.trim(),
                    scores: getSeriesList(res),
                    score: scoreVal,
                    shootOff: soVal,
                  });
                }
              }
            }

            if (counted === 0) continue;

            memberDetails.sort((a, b) => (b.score !== a.score ? b.score - a.score : b.shootOff - a.shootOff));

            const expectedCount =
              effectiveMembers.length > 0
                ? effectiveMembers.length
                : Array.isArray(t.member_ids) && t.member_ids.length > 0
                  ? t.member_ids.length
                  : counted;

            if (!groupedTeams.has(meta.key)) {
              groupedTeams.set(meta.key, { meta, rows: [] });
            }
            groupedTeams.get(meta.key)!.rows.push({
              id: t.id,
              name: t.name,
              total,
              shootOff,
              seriesTotals: computeSeriesTotals(memberDetails),
              membersCount: counted,
              expectedCount,
              memberDetails,
            });
          }

          const sortedGroups = Array.from(groupedTeams.values()).sort((a, b) => {
            if (a.meta.order !== b.meta.order) return a.meta.order - b.meta.order;
            return a.meta.title.localeCompare(b.meta.title);
          });

          for (const group of sortedGroups) {
            const sortedTeamRows = [...group.rows].sort((a, b) =>
              b.total !== a.total ? b.total - a.total : b.shootOff - a.shootOff
            );
            if (sortedTeamRows.length === 0) continue;
            built.push({
              id: `teams-${group.meta.key}`,
              kind: 'teams',
              shortLabel: group.meta.short,
              title: group.meta.title,
              subtitle: `${sortedTeamRows.length} ${isIt ? 'squadre' : 'teams'}`,
              columnHeader: isIt ? 'Squadra' : 'Team',
              teamRows: sortedTeamRows,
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

  const activePinnedIndex = useMemo(() => {
    if (!pinnedSlideId) return -1;
    return slides.findIndex((s) => s.id === pinnedSlideId);
  }, [pinnedSlideId, slides]);

  const isEffectivelyPinned = activePinnedIndex !== -1;

  useEffect(() => {
    if (isEffectivelyPinned && slideIndex !== activePinnedIndex) {
      setSlideIndex(activePinnedIndex);
    } else if (slides.length > 0 && slideIndex >= slides.length) {
      setSlideIndex(0);
    }
  }, [isEffectivelyPinned, activePinnedIndex, slides.length, slideIndex]);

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
        if (elapsedInSlide >= minSlideMs && slides.length > 1 && !isEffectivelyPinned) {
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
            if (slides.length > 1 && !isEffectivelyPinned) {
              setSlideIndex((prev) => (prev + 1) % slides.length);
              return;
            } else if (el) {
              // Single or pinned slide: loop back smoothly to top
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
  }, [isPaused, slides.length, intervalSec, slideIndex, isEffectivelyPinned]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (canManage && e.key === 'ArrowRight' && slides.length > 1) {
        if (isEffectivelyPinned) void persistTvSettings({ pinnedSlideId: null });
        setSlideIndex((prev) => (prev + 1) % slides.length);
      } else if (canManage && e.key === 'ArrowLeft' && slides.length > 1) {
        if (isEffectivelyPinned) void persistTvSettings({ pinnedSlideId: null });
        setSlideIndex((prev) => (prev - 1 + slides.length) % slides.length);
      } else if (canManage && e.key === ' ') {
        e.preventDefault();
        void persistTvSettings({ isPaused: !isPaused });
      } else if (e.key === 'Escape' && !document.fullscreenElement) {
        onExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canManage, slides.length, onExit, isPaused, isEffectivelyPinned, persistTvSettings]);

  const hasTeamOrSocietySlides = useMemo(() => {
    if (!data?.allowed || !data.event) return false;
    const results = (data.results || []).filter((r) => (Number(r.totalscore ?? 0) || 0) >= 0);
    if (results.length === 0) return false;
    if (data.event.has_society_ranking) {
      const socCounts = new Map<string, number>();
      for (const r of results) {
        const s = normalizeToken(r.society);
        if (!s) continue;
        socCounts.set(s, (socCounts.get(s) || 0) + 1);
      }
      if (Array.from(socCounts.values()).some((c) => c >= 3)) return true;
    }
    if (data.event.has_team_ranking !== false && (data.teams || []).length > 0) {
      return true;
    }
    return false;
  }, [data]);

  useEffect(() => {
    if ((mode === 'teams_only' || mode === 'general_and_teams') && !hasTeamOrSocietySlides && data?.allowed) {
      setMode('all');
      setSlideIndex(0);
    }
  }, [mode, hasTeamOrSocietySlides, data?.allowed]);

  const currentSlide = slides[slideIndex] || null;
  const maxSeriesCols = useMemo(() => {
    if (currentSlide?.kind !== 'standings' || !currentSlide.rows) return 0;
    return currentSlide.rows.reduce((max, r) => Math.max(max, getSeriesList(r).length), 0);
  }, [currentSlide]);
  const maxTeamSeriesCols = useMemo(() => {
    if (currentSlide?.kind !== 'teams' || !currentSlide.teamRows) return 0;
    return currentSlide.teamRows.reduce(
      (max, tr) => Math.max(max, tr.seriesTotals.length),
      0
    );
  }, [currentSlide]);

  // Compute prize-winning shooter IDs ("P") matching EventResultsManager / portal settings
  const prizeWinnerIds = useMemo<Set<string>>(() => {
    const winners = new Set<string>();
    const settings = data?.event?.prize_settings;
    const allResults = data?.results;
    if (!Array.isArray(settings) || settings.length === 0 || !Array.isArray(allResults) || allResults.length === 0) {
      return winners;
    }

    const catPrizeCounts = new Map<string, number>();
    const qualPrizeCounts = new Map<string, number>();
    for (const s of settings) {
      const count = Math.floor(Number(s?.count) || 0);
      if (count <= 0) continue;
      if (s.type === 'categoria') {
        const key = normalizeCategoryKey(s.name);
        if (key) catPrizeCounts.set(key, count);
      } else if (s.type === 'qualifica') {
        const qKey = normalizeQualificationKey(s.name);
        if (qKey && qKey !== 'SENIOR') {
          qualPrizeCounts.set(qKey, count);
        } else {
          // Handle Cacciatore / Amatore saved under type === 'qualifica'
          const cKey = normalizeCategoryKey(s.name);
          if (cKey) catPrizeCounts.set(cKey, count);
        }
      }
    }

    const sorted = [...allResults].sort(sortResultsFitav);
    const catGroups = new Map<string, TvResult[]>();
    const qualGroups = new Map<string, TvResult[]>();
    for (const r of sorted) {
      const pref = getEffectiveRankingPreference(r);
      if (pref === 'qualifica') {
        const qKey = normalizeQualificationKey(r.qualification);
        if (qKey && qKey !== 'SENIOR') {
          if (!qualGroups.has(qKey)) qualGroups.set(qKey, []);
          qualGroups.get(qKey)!.push(r);
          continue;
        }
      }
      const cKey = normalizeCategoryKey(r.category);
      if (cKey) {
        if (!catGroups.has(cKey)) catGroups.set(cKey, []);
        catGroups.get(cKey)!.push(r);
      }
    }

    catGroups.forEach((group, key) => {
      const limit = catPrizeCounts.get(key) || 0;
      for (let i = 0; i < Math.min(limit, group.length); i++) {
        if (group[i].id !== undefined && group[i].id !== null) {
          winners.add(String(group[i].id));
        }
      }
    });

    qualGroups.forEach((group, key) => {
      const limit = qualPrizeCounts.get(key) || 0;
      for (let i = 0; i < Math.min(limit, group.length); i++) {
        if (group[i].id !== undefined && group[i].id !== null) {
          winners.add(String(group[i].id));
        }
      }
    });

    return winners;
  }, [data?.event?.prize_settings, data?.results]);

  // Explicit hex palette so global `html.light-theme .text-white` overrides in src/index.css NEVER break TV readability
  const isDark = theme === 'dark';
  const palette = isDark
    ? {
        page: 'bg-[#0a0a0a] text-[#fafafa]',
        header: 'bg-[#141414] border-[#262626]',
        stickyHead: 'bg-[#0a0a0a] border-[#262626] text-[#a3a3a3]',
        rowDivider: 'border-[#262626]',
        teamDivider: 'border-[#3f3f46]',
        memberRowBg: 'bg-[#111111]',
        rowLeader: 'bg-[#2a1d08]',
        rowUpdated: 'bg-[#431407]/50 border-l-4 border-l-[#f97316]',
        fullSeries: 'text-[#f87171] bg-[#450a0a]/60 font-black',
        badgeGold: 'bg-[#f59e0b] text-[#0a0a0a]',
        badgeSilver: 'bg-[#d4d4d4] text-[#0a0a0a]',
        badgeBronze: 'bg-[#c2410c] text-[#ffffff]',
        badgePrize: 'bg-[#f59e0b]/20 border border-[#f59e0b]/60 text-[#fcd34d]',
        counterPill: 'bg-[#262626] text-[#d4d4d4]',
        noticeBar: 'bg-[#431407] border-[#7c2d12] text-[#ffedd5]',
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
        teamDivider: 'border-[#d4d4d4]',
        memberRowBg: 'bg-[#f4f4f5]/60',
        rowLeader: 'bg-[#fffbeb]',
        rowUpdated: 'bg-[#fff7ed] border-l-4 border-l-[#ea580c]',
        fullSeries: 'text-[#dc2626] bg-[#fef2f2] font-black',
        badgeGold: 'bg-[#f59e0b] text-[#ffffff]',
        badgeSilver: 'bg-[#737373] text-[#ffffff]',
        badgeBronze: 'bg-[#c2410c] text-[#ffffff]',
        badgePrize: 'bg-[#fef3c7] border border-[#f59e0b]/70 text-[#b45309]',
        counterPill: 'bg-[#f5f5f5] text-[#404040] border border-[#e5e5e5]',
        noticeBar: 'bg-[#fff7ed] border-[#fed7aa] text-[#9a3412]',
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
      {/* Top Header (slim for maximum visible rows on TV) */}
      <header className={`relative border-b px-4 lg:px-8 py-2.5 flex items-center justify-between gap-4 shrink-0 ${palette.header}`}>
        <div className="flex items-center gap-3 min-w-0">
          {soc?.logo ? (
            <img
              src={soc.logo}
              alt={soc.name || ev.location || 'Club'}
              className="w-9 h-9 lg:w-12 lg:h-12 object-contain rounded-xl bg-[#ffffff] p-0.5 border border-[#e5e5e5]/40 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 lg:w-12 lg:h-12 rounded-xl bg-[#ea580c]/15 text-[#f97316] flex items-center justify-center font-black text-base shrink-0">
              {(ev.location || 'TV').slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <h1 className={`text-base lg:text-2xl font-black tracking-tight truncate leading-tight ${palette.namePrimary}`}>
              {ev.name}
            </h1>
            <div className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] lg:text-sm font-medium ${palette.textMuted}`}>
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

          <div className="text-right">
            <div className={`text-2xl lg:text-4xl font-black tracking-tight tabular-nums leading-none ${palette.namePrimary}`}>
              {formattedTime}
            </div>
            {!connectionLost && formattedUpdated && (
              <div className={`sm:hidden text-[10px] font-semibold mt-0.5 tabular-nums ${palette.textMuted}`}>
                {isIt ? 'Agg.' : 'Upd.'} {formattedUpdated}
              </div>
            )}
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

      {/* Slide Title, Position Counter & Manager-only Tabs */}
      {currentSlide && (
        <div className={`px-4 lg:px-8 py-2 border-b shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 ${palette.header}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <h2 className={`text-lg lg:text-2xl font-black tracking-tight truncate ${palette.namePrimary}`}>
              {currentSlide.title}
            </h2>
            {currentSlide.subtitle && (
              <span className={`text-xs lg:text-base font-medium whitespace-nowrap ${palette.textMuted}`}>
                {currentSlide.subtitle}
              </span>
            )}
            {slides.length > 1 && (
              <span className={`px-2 py-0.5 rounded-md text-[11px] lg:text-xs font-bold tabular-nums shrink-0 ${palette.counterPill}`}>
                {slideIndex + 1} / {slides.length}
              </span>
            )}
            {isEffectivelyPinned && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#ea580c]/15 text-[#ea580c] text-[11px] font-bold shrink-0">
                <Pin className="w-3 h-3" />
                <span className="hidden sm:inline">{isIt ? 'Fissa' : 'Pinned'}</span>
              </span>
            )}
          </div>

          {canManage && slides.length > 1 && (
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full">
              {slides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    if (isEffectivelyPinned) void persistTvSettings({ pinnedSlideId: null });
                    setSlideIndex(idx);
                  }}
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

      {/* Optional Secretariat Notice Banner */}
      {tickerMessage && (
        <div className={`px-4 lg:px-8 py-1.5 border-b shrink-0 flex items-center gap-2 text-xs lg:text-sm font-bold ${palette.noticeBar}`}>
          <Megaphone className="w-4 h-4 shrink-0 text-[#ea580c]" />
          <span className="truncate">{tickerMessage}</span>
        </div>
      )}

      {/* Main Scrollable Display Area (supports both manual and smooth auto-scroll) */}
      <main
        ref={scrollContainerRef}
        onWheel={handleManualScroll}
        onTouchMove={handleManualScroll}
        className={`flex-1 min-h-0 overflow-y-auto overflow-x-auto px-4 lg:px-8 ${canManage ? 'pb-24' : 'pb-6'}`}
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
            {/* Individual Standings Table (compact rows, podium badges, red 25 highlight, no Società column) */}
            {currentSlide.kind === 'standings' && currentSlide.rows && (
              <div>
                <table className="w-full border-collapse min-w-[500px]">
                  <thead className="sticky top-0 z-10">
                    <tr className={`text-[11px] lg:text-xs font-bold uppercase tracking-wider border-b ${palette.stickyHead}`}>
                      <th className="py-2 pl-2 pr-1.5 text-left w-16 lg:w-20">#</th>
                      <th className="py-2 px-2 text-left">
                        {isIt ? 'Tiratore' : 'Shooter'}
                      </th>
                      <th className="py-2 px-1.5 text-center w-16 lg:w-24">
                        {isIt ? 'Cat / Q' : 'Cat / Q'}
                      </th>
                      {Array.from({ length: maxSeriesCols }).map((_, idx) => (
                        <th key={idx} className="py-2 px-1 text-center w-10 lg:w-13 tabular-nums">
                          S{idx + 1}
                        </th>
                      ))}
                      <th className="py-2 px-2 text-right w-16 lg:w-20">
                        {isIt ? 'Tot' : 'Tot'}
                      </th>
                      <th className="py-2 pl-1 pr-2 text-right w-12 lg:w-14">
                        SO
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentSlide.rows.map((r, i) => {
                      const rank = i + 1;
                      const catKey = normalizeCategoryKey(r.category);
                      const catShort = catKey ? getCategoryTitle(catKey, isIt).short : '';
                      const qualKey = normalizeQualificationKey(r.qualification);
                      const qualShort =
                        qualKey && qualKey !== 'SENIOR'
                          ? getQualificationTitle(qualKey, isIt).short
                          : r.qualification
                            ? formatQualificationDisplay(r.qualification, ev.type, true)
                            : '';
                      const isPodium = rank <= 3;
                      const badgeCls =
                        rank === 1
                          ? palette.badgeGold
                          : rank === 2
                            ? palette.badgeSilver
                            : rank === 3
                              ? palette.badgeBronze
                              : '';
                      const rowSeries = getSeriesList(r);
                      const rowKey = String(r.id ?? `${r.user_surname}-${r.user_name}`);
                      const isRecentlyUpdated = recentlyUpdatedIds.has(rowKey);
                      const isInPrize = r.id !== undefined && r.id !== null && prizeWinnerIds.has(String(r.id));

                      return (
                        <tr
                          key={r.id ?? `${r.user_surname}-${i}`}
                          className={`border-b transition-colors duration-500 ${palette.rowDivider} ${
                            isRecentlyUpdated
                              ? palette.rowUpdated
                              : rank === 1
                                ? palette.rowLeader
                                : ''
                          }`}
                        >
                          <td className="py-1.5 lg:py-2 pl-2 pr-1.5 tabular-nums whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5">
                              {isPodium ? (
                                <span
                                  className={`inline-flex items-center justify-center w-6 h-6 lg:w-7 lg:h-7 rounded-full text-xs lg:text-sm font-black shrink-0 ${badgeCls}`}
                                >
                                  {rank}
                                </span>
                              ) : (
                                <span className={`inline-block w-6 text-center text-xs lg:text-sm font-bold shrink-0 ${palette.textMuted}`}>
                                  {rank}
                                </span>
                              )}
                              {isInPrize && (
                                <span
                                  className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded text-[10px] font-black leading-none shrink-0 ${palette.badgePrize}`}
                                  title={isIt ? 'A premio' : 'In prize zone'}
                                >
                                  P
                                </span>
                              )}
                            </span>
                          </td>
                          <td className="py-1.5 lg:py-2 px-2 whitespace-nowrap">
                            <span className={`text-sm lg:text-base ${isPodium ? 'font-black' : 'font-bold'} ${palette.namePrimary}`}>
                              {r.user_surname}
                            </span>{' '}
                            <span className={`text-xs lg:text-sm font-normal ${palette.nameSecondary}`}>
                              {r.user_name}
                            </span>
                          </td>
                          <td className={`py-1.5 lg:py-2 px-1.5 text-center text-[11px] lg:text-xs font-semibold whitespace-nowrap ${palette.textMuted}`}>
                            {(() => {
                              const pref = getEffectiveRankingPreference(r);
                              const cleanQual =
                                qualShort && qualShort !== 'N/D' && !/^SEN(IOR)?$/i.test(qualShort)
                                  ? qualShort
                                  : '';
                              if (pref === 'qualifica' && cleanQual) {
                                return cleanQual;
                              }
                              return catShort || cleanQual || '—';
                            })()}
                          </td>
                          {Array.from({ length: maxSeriesCols }).map((_, sIdx) => {
                            const val = rowSeries[sIdx];
                            const hasVal = val !== undefined && val !== null && val !== '';
                            const isFull25 = hasVal && Number(val) === 25;
                            return (
                              <td
                                key={sIdx}
                                className={`py-1.5 lg:py-2 px-1 text-center text-xs lg:text-sm tabular-nums ${
                                  isFull25
                                    ? palette.fullSeries
                                    : `font-semibold ${palette.nameSecondary}`
                                }`}
                              >
                                {hasVal ? val : '—'}
                              </td>
                            );
                          })}
                          <td className="py-1.5 lg:py-2 px-2 text-right text-base lg:text-xl font-black tabular-nums text-[#f97316]">
                            {r.totalscore ?? 0}
                          </td>
                          <td className={`py-1.5 lg:py-2 pl-1 pr-2 text-right text-xs lg:text-sm font-bold tabular-nums ${palette.textMuted}`}>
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

            {/* Teams / Societies Table (grouped by type, per-member per-series breakdown, no Società column) */}
            {currentSlide.kind === 'teams' && currentSlide.teamRows && (
              <div>
                <table className="w-full border-collapse min-w-[520px]">
                  <thead className="sticky top-0 z-10">
                    <tr className={`text-[11px] lg:text-xs font-bold uppercase tracking-wider border-b ${palette.stickyHead}`}>
                      <th className="py-2 pl-2 pr-2 text-left w-10 lg:w-14">#</th>
                      <th className="py-2 px-2 text-left">
                        {currentSlide.columnHeader || (isIt ? 'Squadra' : 'Team')}
                      </th>
                      {Array.from({ length: maxTeamSeriesCols }).map((_, idx) => (
                        <th key={idx} className="py-2 px-1 text-center w-11 lg:w-14 tabular-nums">
                          S{idx + 1}
                        </th>
                      ))}
                      <th className="py-2 px-2 text-right w-18 lg:w-24">{isIt ? 'Tot' : 'Tot'}</th>
                      <th className="py-2 pl-1 pr-2 text-right w-12 lg:w-16">SO</th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentSlide.teamRows.map((tr, i) => {
                      const rank = i + 1;
                      const isPodium = rank <= 3;
                      const rankColor =
                        rank === 1
                          ? 'text-[#f59e0b]'
                          : rank === 2
                            ? palette.rankSilver
                            : rank === 3
                              ? 'text-[#fb923c]'
                              : palette.textMuted;
                      return (
                        <React.Fragment key={tr.id}>
                          {/* Team / Society Header Row with Series Totals */}
                          <tr
                            className={`${i > 0 ? `border-t-2 ${palette.teamDivider}` : ''} border-b ${palette.rowDivider} ${
                              rank === 1 ? palette.rowLeader : ''
                            }`}
                          >
                            <td className={`py-2 pl-2 pr-2 text-base lg:text-lg font-black tabular-nums ${rankColor}`}>
                              {rank}
                            </td>
                            <td className="py-2 px-2">
                              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <span className={`text-base lg:text-lg leading-tight ${isPodium ? 'font-black' : 'font-bold'} ${palette.namePrimary}`}>
                                  {tr.name}
                                </span>
                                <span className={`text-[11px] lg:text-xs font-semibold tabular-nums ${palette.textMuted}`}>
                                  {tr.membersCount}/{tr.expectedCount}
                                </span>
                              </div>
                            </td>
                            {Array.from({ length: maxTeamSeriesCols }).map((_, sIdx) => {
                              const val = tr.seriesTotals[sIdx];
                              return (
                                <td
                                  key={sIdx}
                                  className={`py-2 px-1 text-center text-xs lg:text-base font-black tabular-nums ${palette.namePrimary}`}
                                >
                                  {val !== undefined && val !== null ? val : '—'}
                                </td>
                              );
                            })}
                            <td className="py-2 px-2 text-right text-lg lg:text-2xl font-black tabular-nums text-[#f97316]">
                              {tr.total}
                            </td>
                            <td className={`py-2 pl-1 pr-2 text-right text-xs lg:text-base font-bold tabular-nums ${palette.textMuted}`}>
                              {tr.shootOff > 0 ? tr.shootOff : '—'}
                            </td>
                          </tr>

                          {/* Per-component Per-series Detail Rows */}
                          {tr.memberDetails.map((md, mIdx) => (
                            <tr
                              key={`${tr.id}-md-${mIdx}`}
                              className={`border-b ${palette.rowDivider} ${palette.memberRowBg}`}
                            >
                              <td className="py-1 pl-2 pr-2" />
                              <td className={`py-1 pl-6 pr-2 text-xs lg:text-sm font-medium whitespace-nowrap ${palette.nameSecondary}`}>
                                {md.name}
                              </td>
                              {Array.from({ length: maxTeamSeriesCols }).map((_, sIdx) => {
                                const val = md.scores[sIdx];
                                const hasVal = val !== undefined && val !== null && val !== '';
                                const isFull25 = hasVal && Number(val) === 25;
                                return (
                                  <td
                                    key={sIdx}
                                    className={`py-1 px-1 text-center text-[11px] lg:text-sm tabular-nums ${
                                      isFull25
                                        ? palette.fullSeries
                                        : `font-semibold ${palette.textMuted}`
                                    }`}
                                  >
                                    {hasVal ? val : '—'}
                                  </td>
                                );
                              })}
                              <td className={`py-1 px-2 text-right text-xs lg:text-sm font-bold tabular-nums ${palette.namePrimary}`}>
                                {md.score}
                              </td>
                              <td className={`py-1 pl-1 pr-2 text-right text-[11px] lg:text-xs font-semibold tabular-nums ${palette.textMuted}`}>
                                {md.shootOff > 0 ? md.shootOff : '—'}
                              </td>
                            </tr>
                          ))}
                        </React.Fragment>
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
                        const qualKey = normalizeQualificationKey(m.qualification);
                        const qual =
                          qualKey && qualKey !== 'SENIOR'
                            ? getQualificationTitle(qualKey, isIt).short
                            : m.qualification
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
                              {Array.from(
                                new Set(
                                  [
                                    cat,
                                    qual && qual !== 'N/D' && !/^SEN(IOR)?$/i.test(qual) ? qual : '',
                                  ].filter(Boolean)
                                )
                              ).join(' · ')}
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

      {/* One-click fullscreen prompt when requested by TV config and blocked by browser policy */}
      {showFsPrompt && (
        <div className="fixed top-4 right-4 z-[60] flex items-center gap-1.5 rounded-full bg-[#ea580c] text-[#ffffff] shadow-xl border border-[#fb923c]/60 pl-3.5 pr-1.5 py-1.5 animate-in fade-in slide-in-from-top-2 duration-300">
          <button
            type="button"
            onClick={() => {
              void toggleFullscreen();
            }}
            className="flex items-center gap-2 text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>{isIt ? 'Attiva schermo intero' : 'Enter fullscreen'}</span>
          </button>
          <button
            type="button"
            onClick={() => setFsPromptDismissed(true)}
            className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-[#c2410c] transition-colors cursor-pointer"
            aria-label={isIt ? 'Chiudi avviso' : 'Dismiss prompt'}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Auto-hiding floating control bar — VISIBLE ONLY to Admin or hosting PRO Society */}
      {canManage && (
        <div
          ref={controlBarRef}
          onMouseEnter={() => {
            if (Date.now() < suppressRevealUntilRef.current) return;
            isHoveringControlsRef.current = true;
            setControlsVisible(true);
            if (hideControlsTimer.current) window.clearTimeout(hideControlsTimer.current);
          }}
          onMouseLeave={() => {
            isHoveringControlsRef.current = false;
            if (!openMenuRef.current) revealControls();
          }}
          className={`fixed bottom-20 left-1/2 -translate-x-1/2 z-50 transition-all duration-300 max-w-[96vw] ${
            controlsVisible || openMenu ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3 pointer-events-none'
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
              onClick={() => {
                if (isEffectivelyPinned) void persistTvSettings({ pinnedSlideId: null });
                setSlideIndex((prev) => (prev - 1 + slides.length) % Math.max(1, slides.length));
              }}
              disabled={slides.length <= 1}
              className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors disabled:opacity-40 ${palette.controlHover}`}
              aria-label={isIt ? 'Schermata precedente' : 'Previous slide'}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => void persistTvSettings({ isPaused: !isPaused })}
              className="w-9 h-9 rounded-xl bg-[#ea580c] hover:bg-[#f97316] text-[#ffffff] flex items-center justify-center transition-colors"
              aria-label={isPaused ? (isIt ? 'Riprendi rotazione' : 'Resume') : (isIt ? 'Pausa rotazione' : 'Pause')}
            >
              {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                if (isEffectivelyPinned) void persistTvSettings({ pinnedSlideId: null });
                setSlideIndex((prev) => (prev + 1) % Math.max(1, slides.length));
              }}
              disabled={slides.length <= 1}
              className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors disabled:opacity-40 ${palette.controlHover}`}
              aria-label={isIt ? 'Schermata successiva' : 'Next slide'}
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            {currentSlide && slides.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  void persistTvSettings({
                    pinnedSlideId:
                      pinnedSlideId === currentSlide.id ? null : currentSlide.id,
                  })
                }
                className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
                  pinnedSlideId === currentSlide.id
                    ? 'bg-[#ea580c]/20 text-[#ea580c]'
                    : palette.controlHover
                }`}
                title={
                  pinnedSlideId === currentSlide.id
                    ? isIt
                      ? 'Sblocca schermata fissa per tutti'
                      : 'Unpin slide for all viewers'
                    : isIt
                      ? 'Blocca questa schermata per tutti (TV e QR)'
                      : 'Pin this slide for all viewers (TV & QR)'
                }
              >
                {pinnedSlideId === currentSlide.id ? (
                  <PinOff className="w-4 h-4" />
                ) : (
                  <Pin className="w-4 h-4" />
                )}
              </button>
            )}

            <div className={`w-px h-5 ${palette.dividerV}`} />

            <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#737373]/15">
              {([
                { id: 'all' as const, label: isIt ? 'Tutto' : 'All' },
                { id: 'standings' as const, label: isIt ? 'Classifiche' : 'Standings' },
                ...(hasTeamOrSocietySlides
                  ? [
                      { id: 'general_and_teams' as const, label: isIt ? 'Gen+Sq' : 'All+T' },
                      { id: 'teams_only' as const, label: isIt ? 'Squadre' : 'Teams' },
                    ]
                  : []),
                { id: 'odt' as const, label: 'ODT' },
              ]).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    void persistTvSettings({ mode: opt.id, pinnedSlideId: null });
                    setSlideIndex(0);
                  }}
                  title={
                    opt.id === 'general_and_teams'
                      ? isIt
                        ? 'Mostra Generale e classifiche Squadre/Società senza categorie'
                        : 'Show Overall and Team/Club standings without categories'
                      : opt.id === 'teams_only'
                        ? isIt
                          ? 'Mostra solo le classifiche Squadre/Società'
                          : 'Show only Team/Club standings'
                        : undefined
                  }
                  className={`px-2.5 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                    mode === opt.id ? 'bg-[#ea580c] text-[#ffffff]' : palette.tabInactive
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenMenu((m) => (m === 'interval' ? null : 'interval'));
                }}
                aria-label={isIt ? 'Intervallo rotazione' : 'Slide interval'}
                aria-expanded={openMenu === 'interval'}
                className={`h-9 px-2.5 rounded-xl text-xs font-bold border flex items-center gap-1 transition-colors ${palette.select} ${palette.controlHover}`}
              >
                <span className="tabular-nums">{intervalSec}s</span>
                <span className="text-[9px] opacity-70" aria-hidden="true">▲</span>
              </button>
              {openMenu === 'interval' && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className={`absolute bottom-full mb-2 right-0 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 min-w-[96px] rounded-xl border shadow-2xl p-1 z-[70] ${palette.card}`}
                >
                  {([8, 12, 20, 30] as const).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => {
                        void persistTvSettings({ intervalSec: sec });
                        setOpenMenu(null);
                      }}
                      className={`w-full px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-between gap-2 tabular-nums transition-colors ${
                        intervalSec === sec
                          ? 'bg-[#ea580c] text-[#ffffff]'
                          : `${palette.namePrimary} ${palette.controlHover}`
                      }`}
                    >
                      <span>{sec}s</span>
                      {intervalSec === sec && <Check className="w-3.5 h-3.5" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenMenu((m) => (m === 'refresh' ? null : 'refresh'));
                }}
                aria-label={isIt ? 'Aggiornamento dati' : 'Auto refresh'}
                aria-expanded={openMenu === 'refresh'}
                className={`h-9 px-2.5 rounded-xl text-xs font-bold border flex items-center gap-1 transition-colors ${palette.select} ${palette.controlHover}`}
              >
                <span className="tabular-nums">
                  {refreshSec === 0 ? 'Sync Off' : `Sync ${refreshSec}s`}
                </span>
                <span className="text-[9px] opacity-70" aria-hidden="true">▲</span>
              </button>
              {openMenu === 'refresh' && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className={`absolute bottom-full mb-2 right-0 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 min-w-[118px] rounded-xl border shadow-2xl p-1 z-[70] ${palette.card}`}
                >
                  {([
                    { value: 30 as const, label: 'Sync 30s' },
                    { value: 60 as const, label: 'Sync 60s' },
                    { value: 0 as const, label: 'Sync Off' },
                  ]).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        void persistTvSettings({ refreshSec: opt.value });
                        setOpenMenu(null);
                      }}
                      className={`w-full px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-between gap-2 whitespace-nowrap tabular-nums transition-colors ${
                        refreshSec === opt.value
                          ? 'bg-[#ea580c] text-[#ffffff]'
                          : `${palette.namePrimary} ${palette.controlHover}`
                      }`}
                    >
                      <span>{opt.label}</span>
                      {refreshSec === opt.value && <Check className="w-3.5 h-3.5" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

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
              onClick={() => void persistTvSettings({ theme: isDark ? 'light' : 'dark' })}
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

            <div className={`w-px h-5 ${palette.dividerV}`} />

            <button
              type="button"
              onClick={handleDismissControls}
              className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${palette.controlHover}`}
              title={isIt ? 'Nascondi barra comandi' : 'Hide controls'}
              aria-label={isIt ? 'Nascondi barra comandi' : 'Hide controls'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default TvLeaderboardView;
