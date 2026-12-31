export type TvSlideFilterMode = 'all' | 'standings' | 'general_and_teams' | 'teams_only' | 'odt';

export interface TvBoardSettings {
  mode: TvSlideFilterMode;
  intervalSec: 8 | 12 | 20 | 30;
  refreshSec: 0 | 30 | 60;
  theme: 'light' | 'dark';
  isPaused: boolean;
  pinnedSlideId: string | null;
  tickerMessage: string;
  autoFullscreen: boolean;
}

export const DEFAULT_TV_SETTINGS: TvBoardSettings = {
  mode: 'all',
  intervalSec: 12,
  refreshSec: 30,
  theme: 'light',
  isPaused: false,
  pinnedSlideId: null,
  tickerMessage: '',
  autoFullscreen: false,
};

const VALID_MODES: readonly TvSlideFilterMode[] = [
  'all',
  'standings',
  'general_and_teams',
  'teams_only',
  'odt',
];
const VALID_INTERVALS: readonly number[] = [8, 12, 20, 30];
const VALID_REFRESHES: readonly number[] = [0, 30, 60];

export function normalizeTvSettings(
  raw: unknown,
  fallback: TvBoardSettings = DEFAULT_TV_SETTINGS
): TvBoardSettings {
  let obj: Record<string, unknown> = {};
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      obj = {};
    }
  } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }

  const modeCandidate = obj.mode;
  const mode: TvSlideFilterMode =
    typeof modeCandidate === 'string' && (VALID_MODES as readonly string[]).includes(modeCandidate)
      ? (modeCandidate as TvSlideFilterMode)
      : fallback.mode;

  const intervalNum = Number(obj.intervalSec);
  const intervalSec: 8 | 12 | 20 | 30 = VALID_INTERVALS.includes(intervalNum)
    ? (intervalNum as 8 | 12 | 20 | 30)
    : fallback.intervalSec;

  const refreshNum = obj.refreshSec !== undefined && obj.refreshSec !== null ? Number(obj.refreshSec) : NaN;
  const refreshSec: 0 | 30 | 60 = VALID_REFRESHES.includes(refreshNum)
    ? (refreshNum as 0 | 30 | 60)
    : fallback.refreshSec;

  const theme: 'light' | 'dark' =
    obj.theme === 'dark' || obj.theme === 'light' ? obj.theme : fallback.theme;

  const isPaused = typeof obj.isPaused === 'boolean' ? obj.isPaused : fallback.isPaused;

  let pinnedSlideId: string | null = fallback.pinnedSlideId;
  if (obj.pinnedSlideId === null || obj.pinnedSlideId === '') {
    pinnedSlideId = null;
  } else if (typeof obj.pinnedSlideId === 'string') {
    const cleaned = obj.pinnedSlideId.trim().slice(0, 80);
    pinnedSlideId = cleaned.length > 0 ? cleaned : null;
  }

  const tickerMessage =
    typeof obj.tickerMessage === 'string'
      ? obj.tickerMessage.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 140)
      : fallback.tickerMessage;

  const autoFullscreen =
    typeof obj.autoFullscreen === 'boolean' ? obj.autoFullscreen : fallback.autoFullscreen;

  return {
    mode,
    intervalSec,
    refreshSec,
    theme,
    isPaused,
    pinnedSlideId,
    tickerMessage,
    autoFullscreen,
  };
}
