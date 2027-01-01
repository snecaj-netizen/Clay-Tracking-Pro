import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { handleBackdropMouseDown, handleBackdropClick } from '../lib/modalBackdrop';
import {
  Tv,
  X,
  ExternalLink,
  Copy,
  Check,
  Sun,
  Moon,
  Pause,
  Play,
  Save,
  RefreshCw,
  AlertCircle,
  Lock,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import {
  DEFAULT_TV_SETTINGS,
  normalizeTvSettings,
  type TvBoardSettings,
  type TvSlideFilterMode,
} from '../lib/tvSettings';
import { useLanguage } from '../contexts/LanguageContext';

interface TvConfigModalProps {
  eventId: string;
  token?: string | null;
  onClose: () => void;
}

interface PreviewResponse {
  allowed: boolean;
  reason?: string;
  canManage?: boolean;
  tvSettings?: TvBoardSettings;
  event?: {
    id: string;
    name: string;
    location?: string;
    has_society_ranking?: boolean;
    has_team_ranking?: boolean;
  };
  results?: { society?: string; totalscore?: number | string | null }[];
  teams?: { id: number | string }[];
}

export const TvConfigModal: React.FC<TvConfigModalProps> = ({
  eventId,
  token,
  onClose,
}) => {
  const { language } = useLanguage();
  const isIt = language !== 'en';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [eventInfo, setEventInfo] = useState<PreviewResponse['event'] | null>(null);
  const [hasTeamOrSociety, setHasTeamOrSociety] = useState(false);
  const [allowed, setAllowed] = useState(true);
  const [canManage, setCanManage] = useState(true);
  const [settings, setSettings] = useState<TvBoardSettings>(DEFAULT_TV_SETTINGS);

  const tvShareUrl = useMemo(() => {
    if (typeof window === 'undefined') return `/?tv=1&eventId=${encodeURIComponent(eventId)}`;
    return `${window.location.origin}/?tv=1&eventId=${encodeURIComponent(eventId)}`;
  }, [eventId]);

  const buildAuthHeaders = useCallback(
    (includeJson = false): Record<string, string> => {
      const headers: Record<string, string> = {
        'X-Requested-With': 'fetch',
      };
      if (includeJson) headers['Content-Type'] = 'application/json';
      if (token && token !== 'session' && token !== 'null' && token !== 'undefined') {
        headers.Authorization = `Bearer ${token}`;
      }
      return headers;
    },
    [token]
  );

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetch(`/api/public/events/${encodeURIComponent(eventId)}/tv-board`, {
          headers: buildAuthHeaders(false),
          credentials: 'same-origin',
          cache: 'no-store',
        });
        const json: PreviewResponse = await res.json();
        if (!active) return;

        if (!json?.allowed) {
          setAllowed(false);
          setErrorMsg(
            json?.reason === 'not_pro'
              ? isIt
                ? 'La modalità Tabellone TV è riservata alle società con piano PRO.'
                : 'TV Leaderboard is reserved for PRO societies.'
              : json?.reason === 'feature_disabled' || json?.reason === 'society_not_enabled'
                ? isIt
                  ? 'La modalità Tabellone TV non è ancora attiva per questa società.'
                  : 'TV Leaderboard is not yet enabled for this society.'
                : isIt
                  ? 'Tabellone TV non disponibile per questa gara.'
                  : 'TV Leaderboard unavailable for this event.'
          );
          return;
        }

        setAllowed(true);
        setCanManage(Boolean(json.canManage));
        setEventInfo(json.event || null);
        setSettings(normalizeTvSettings(json.tvSettings));

        const results = json.results || [];
        const socCounts = new Map<string, number>();
        for (const r of results) {
          const s = String(r.society || '').trim().toLowerCase();
          if (!s) continue;
          socCounts.set(s, (socCounts.get(s) || 0) + 1);
        }
        const hasSocRank =
          Boolean(json.event?.has_society_ranking) &&
          Array.from(socCounts.values()).some((c) => c >= 3);
        const hasTeamRank =
          json.event?.has_team_ranking !== false && (json.teams || []).length > 0;
        setHasTeamOrSociety(hasSocRank || hasTeamRank);
      } catch {
        if (!active) return;
        setErrorMsg(
          isIt
            ? 'Impossibile caricare le impostazioni del tabellone.'
            : 'Unable to load TV board settings.'
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [eventId, buildAuthHeaders, isIt]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const persistSettings = useCallback(
    async (next: TvBoardSettings) => {
      if (!canManage || !allowed) return false;
      setSaving(true);
      setErrorMsg(null);
      try {
        const res = await fetch(`/api/events/${encodeURIComponent(eventId)}/tv-settings`, {
          method: 'PUT',
          headers: buildAuthHeaders(true),
          credentials: 'same-origin',
          body: JSON.stringify(next),
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json?.error || 'save_failed');
        }
        setSettings(normalizeTvSettings(json.tvSettings));
        setSavedFeedback(true);
        window.setTimeout(() => setSavedFeedback(false), 2200);
        return true;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '';
        setErrorMsg(
          msg && msg !== 'save_failed'
            ? msg
            : isIt
              ? 'Errore durante il salvataggio delle impostazioni TV.'
              : 'Failed to save TV settings.'
        );
        return false;
      } finally {
        setSaving(false);
      }
    },
    [canManage, allowed, eventId, buildAuthHeaders, isIt]
  );

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(tvShareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const modeOptions: {
    id: TvSlideFilterMode;
    title: string;
    desc: string;
  }[] = [
    {
      id: 'all',
      title: isIt ? 'Tutto' : 'All',
      desc: isIt ? 'Generale, categorie, squadre e ODT' : 'Overall, categories, teams and shooting order',
    },
    {
      id: 'standings',
      title: isIt ? 'Solo Classifiche' : 'Standings Only',
      desc: isIt ? 'Generale, categorie, qualifiche e squadre' : 'Overall, categories, qualifications and teams',
    },
    ...(hasTeamOrSociety
      ? [
          {
            id: 'general_and_teams' as const,
            title: isIt ? 'Generale + Squadre' : 'Overall + Teams',
            desc: isIt
              ? 'Classifica Generale e Squadre/Società (senza categorie)'
              : 'Overall and Team/Club standings (no categories)',
          },
          {
            id: 'teams_only' as const,
            title: isIt ? 'Solo Squadre / Società' : 'Teams / Clubs Only',
            desc: isIt
              ? 'Solo classifiche Squadre o Società (senza Generale né categorie)'
              : 'Only Team or Club standings (no Overall or categories)',
          },
        ]
      : []),
    {
      id: 'odt',
      title: isIt ? 'Solo ODT' : 'Shooting Order Only',
      desc: isIt ? 'Solo batterie e campi di tiro' : 'Only squads and fields',
    },
  ];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9990] bg-[#0a0a0a]/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onMouseDown={handleBackdropMouseDown}
      onClick={(e) => handleBackdropClick(e, onClose)}
      role="dialog"
      aria-modal="true"
      aria-labelledby="tv-config-modal-title"
    >
      <div
        className="w-full max-w-xl max-h-[92vh] flex flex-col rounded-2xl bg-[#ffffff] border border-[#e5e5e5] shadow-2xl overflow-hidden text-[#171717]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 flex items-start justify-between gap-3 px-5 py-4 border-b border-[#e5e5e5] bg-[#fafafa]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#ea580c] text-[#ffffff] flex items-center justify-center shrink-0">
              <Tv className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="tv-config-modal-title"
                className="text-base sm:text-lg font-black tracking-tight text-[#171717] truncate"
              >
                {isIt ? 'Configura Tabellone TV' : 'Configure TV Leaderboard'}
              </h2>
              <p className="text-xs text-[#525252] truncate">
                {eventInfo?.name || (isIt ? 'Caricamento gara...' : 'Loading event...')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#525252] hover:bg-[#e5e5e5] hover:text-[#171717] transition-colors shrink-0"
            aria-label={isIt ? 'Chiudi' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-[#525252]">
              <RefreshCw className="w-7 h-7 animate-spin text-[#ea580c]" />
              <span className="text-xs font-semibold">
                {isIt ? 'Caricamento impostazioni...' : 'Loading settings...'}
              </span>
            </div>
          ) : !allowed ? (
            <div className="py-8 flex flex-col items-center text-center gap-3">
              <AlertCircle className="w-10 h-10 text-[#ea580c]" />
              <p className="text-sm font-medium text-[#404040] max-w-sm">{errorMsg}</p>
            </div>
          ) : (
            <>
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[#fff7ed] border border-[#fed7aa] text-[#9a3412] text-xs leading-relaxed">
                <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#ea580c]" />
                <span>
                  {isIt
                    ? 'Chi apre il tabellone dal QR o dalla Smart TV non vedrà i pulsanti di controllo e seguirà automaticamente queste impostazioni.'
                    : 'Viewers opening the TV board via QR or Smart TV will not see controls and will automatically follow these settings.'}
                </span>
              </div>

              {errorMsg && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-[#fef2f2] border border-[#fecaca] text-[#b91c1c] text-xs font-medium">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Mode selection */}
              <div className="space-y-2">
                <div className="text-xs font-black uppercase tracking-wider text-[#525252]">
                  {isIt ? 'Cosa visualizzare' : 'Display Mode'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {modeOptions.map((opt) => {
                    const active = settings.mode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={!canManage}
                        onClick={() =>
                          setSettings((prev) => ({
                            ...prev,
                            mode: opt.id,
                            pinnedSlideId: null,
                          }))
                        }
                        className={`text-left p-3 rounded-xl border transition-all disabled:opacity-60 ${
                          active
                            ? 'bg-[#fff7ed] border-[#ea580c] ring-1 ring-[#ea580c]'
                            : 'bg-[#fafafa] border-[#e5e5e5] hover:border-[#d4d4d4]'
                        }`}
                      >
                        <div className={`text-sm font-bold ${active ? 'text-[#c2410c]' : 'text-[#171717]'}`}>
                          {opt.title}
                        </div>
                        <div className="text-[11px] text-[#525252] mt-0.5 leading-snug">
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Theme + Playback + Timings */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="text-xs font-black uppercase tracking-wider text-[#525252]">
                    {isIt ? 'Tema schermo' : 'Screen Theme'}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#f5f5f5] border border-[#e5e5e5]">
                    {(['light', 'dark'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        disabled={!canManage}
                        onClick={() => setSettings((prev) => ({ ...prev, theme: t }))}
                        className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 ${
                          settings.theme === t
                            ? 'bg-[#ea580c] text-[#ffffff]'
                            : 'text-[#525252] hover:text-[#171717]'
                        }`}
                      >
                        {t === 'light' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                        <span>{t === 'light' ? (isIt ? 'Chiaro' : 'Light') : (isIt ? 'Scuro' : 'Dark')}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-black uppercase tracking-wider text-[#525252]">
                    {isIt ? 'Rotazione' : 'Rotation'}
                  </div>
                  <button
                    type="button"
                    disabled={!canManage}
                    onClick={() => setSettings((prev) => ({ ...prev, isPaused: !prev.isPaused }))}
                    className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-2 transition-colors disabled:opacity-60 ${
                      settings.isPaused
                        ? 'bg-[#fffbeb] border-[#f59e0b] text-[#92400e]'
                        : 'bg-[#f0fdf4] border-[#86efac] text-[#166534]'
                    }`}
                  >
                    {settings.isPaused ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    <span>
                      {settings.isPaused
                        ? isIt
                          ? 'In pausa (schermata fissa)'
                          : 'Paused (fixed slide)'
                        : isIt
                          ? 'Rotazione automatica attiva'
                          : 'Auto-rotation active'}
                    </span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-black uppercase tracking-wider text-[#525252]">
                    {isIt ? 'Velocità cambio scheda' : 'Slide Interval'}
                  </div>
                  <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#f5f5f5] border border-[#e5e5e5]">
                    {([8, 12, 20, 30] as const).map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        disabled={!canManage}
                        onClick={() => setSettings((prev) => ({ ...prev, intervalSec: sec }))}
                        className={`py-2 rounded-lg text-xs font-bold tabular-nums transition-colors disabled:opacity-60 ${
                          settings.intervalSec === sec
                            ? 'bg-[#ea580c] text-[#ffffff]'
                            : 'text-[#525252] hover:text-[#171717]'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-black uppercase tracking-wider text-[#525252]">
                    {isIt ? 'Aggiornamento dati' : 'Auto Refresh'}
                  </div>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#f5f5f5] border border-[#e5e5e5]">
                    {([
                      { value: 30 as const, label: '30s' },
                      { value: 60 as const, label: '60s' },
                      { value: 0 as const, label: isIt ? 'Off' : 'Off' },
                    ]).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={!canManage}
                        onClick={() => setSettings((prev) => ({ ...prev, refreshSec: opt.value }))}
                        className={`py-2 rounded-lg text-xs font-bold tabular-nums transition-colors disabled:opacity-60 ${
                          settings.refreshSec === opt.value
                            ? 'bg-[#ea580c] text-[#ffffff]'
                            : 'text-[#525252] hover:text-[#171717]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Start in fullscreen option */}
              <div className="space-y-1.5">
                <div className="text-xs font-black uppercase tracking-wider text-[#525252]">
                  {isIt ? 'Avvio a schermo intero' : 'Start in Fullscreen'}
                </div>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#f5f5f5] border border-[#e5e5e5]">
                  {([
                    { value: false, label: isIt ? 'Normale' : 'Normal' },
                    { value: true, label: isIt ? 'Schermo intero' : 'Fullscreen' },
                  ] as const).map((opt) => (
                    <button
                      key={String(opt.value)}
                      type="button"
                      disabled={!canManage}
                      onClick={() => setSettings((prev) => ({ ...prev, autoFullscreen: opt.value }))}
                      className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 ${
                        settings.autoFullscreen === opt.value
                          ? 'bg-[#ea580c] text-[#ffffff]'
                          : 'text-[#525252] hover:text-[#171717]'
                      }`}
                    >
                      {opt.value ? (
                        <Maximize2 className="w-3.5 h-3.5" />
                      ) : (
                        <Minimize2 className="w-3.5 h-3.5" />
                      )}
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
                {settings.autoFullscreen && (
                  <p className="text-[11px] text-[#737373] leading-snug">
                    {isIt
                      ? 'Per sicurezza i browser possono richiedere un clic nella nuova scheda per attivare lo schermo intero.'
                      : 'For security, browsers may require one click in the new tab to enter fullscreen.'}
                  </p>
                )}
              </div>

              {/* Optional secretariat announcement */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="tv-ticker-input"
                    className="text-xs font-black uppercase tracking-wider text-[#525252]"
                  >
                    {isIt ? 'Avviso segreteria (opzionale)' : 'Club Notice (optional)'}
                  </label>
                  <span className="text-[11px] text-[#737373] tabular-nums">
                    {settings.tickerMessage.length}/140
                  </span>
                </div>
                <input
                  id="tv-ticker-input"
                  type="text"
                  maxLength={140}
                  disabled={!canManage}
                  value={settings.tickerMessage}
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, tickerMessage: e.target.value }))
                  }
                  placeholder={
                    isIt
                      ? 'Es. Premiazione ore 17:30 · Spareggi campo 2'
                      : 'e.g. Awards ceremony at 17:30 · Shoot-off field 2'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#d4d4d4] bg-[#ffffff] text-sm text-[#171717] placeholder:text-[#a3a3a3] focus:outline-none focus:ring-2 focus:ring-[#ea580c]/30 focus:border-[#ea580c] disabled:opacity-60"
                />
              </div>

              {settings.pinnedSlideId && (
                <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#f5f5f5] border border-[#e5e5e5] text-xs">
                  <span className="text-[#404040] font-medium">
                    {isIt
                      ? 'Al momento è bloccata una schermata fissa sul tabellone.'
                      : 'A specific slide is currently pinned on the board.'}
                  </span>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => setSettings((prev) => ({ ...prev, pinnedSlideId: null }))}
                      className="text-[#ea580c] font-bold hover:underline shrink-0"
                    >
                      {isIt ? 'Sblocca' : 'Unpin'}
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-5 py-3.5 border-t border-[#e5e5e5] bg-[#fafafa] flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleCopyLink}
            disabled={!allowed}
            className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
              copiedLink
                ? 'bg-[#f0fdf4] border-[#86efac] text-[#15803d]'
                : 'bg-[#ffffff] border-[#d4d4d4] text-[#171717] hover:bg-[#f5f5f5]'
            }`}
          >
            {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copiedLink ? (isIt ? 'Link copiato' : 'Link copied') : (isIt ? 'Copia Link TV' : 'Copy TV Link')}</span>
          </button>

          <div className="flex items-center gap-2 ml-auto">
            {canManage && allowed && (
              <button
                type="button"
                onClick={() => persistSettings(settings)}
                disabled={saving || loading}
                className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                  savedFeedback
                    ? 'bg-[#f0fdf4] border-[#86efac] text-[#15803d]'
                    : 'bg-[#ffffff] border-[#d4d4d4] text-[#171717] hover:bg-[#f5f5f5]'
                }`}
              >
                {savedFeedback ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
                <span>
                  {saving
                    ? isIt
                      ? 'Salvataggio...'
                      : 'Saving...'
                    : savedFeedback
                      ? isIt
                        ? 'Salvato!'
                        : 'Saved!'
                      : isIt
                        ? 'Salva'
                        : 'Save'}
                </span>
              </button>
            )}

            {allowed && (
              <a
                href={settings.autoFullscreen ? `${tvShareUrl}&fs=1` : tvShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  if (canManage) {
                    void persistSettings(settings);
                  }
                  onClose();
                }}
                className="px-4 py-2 rounded-xl bg-[#ea580c] hover:bg-[#f97316] text-[#ffffff] text-xs font-bold flex items-center gap-1.5 transition-colors shadow-sm"
              >
                <ExternalLink className="w-4 h-4" />
                <span>{isIt ? 'Apri in nuova scheda' : 'Open in new tab'}</span>
              </a>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default TvConfigModal;
