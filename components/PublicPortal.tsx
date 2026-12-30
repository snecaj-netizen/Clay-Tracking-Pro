import React, { useState, useEffect, useCallback } from 'react';
import { SocietyEvent } from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import ShowcaseResultsSection from './ShowcaseResultsSection';

interface PublicPortalProps {
  token?: string;
  user?: any;
  appSettings?: any;
  embedded?: boolean;
  onPushState?: (subState: { portalView: string; name?: string; type?: string; eventId?: string }) => void;
}

const getInitialLightTheme = (): 'light' | 'dark' => {
  if (typeof document === 'undefined') return 'light';
  if (document.documentElement.classList.contains('dark')) return 'dark';
  return 'light';
};

const PublicPortal: React.FC<PublicPortalProps> = ({ user, appSettings, embedded = false, onPushState }) => {
  const { language, t } = useLanguage();
  const [events, setEvents] = useState<SocietyEvent[]>([]);
  const [societies, setSocieties] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewingEvent, setViewingEvent] = useState<SocietyEvent | null>(null);
  const [pendingEventId, setPendingEventId] = useState<string | null>(null);
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>(getInitialLightTheme);

  // Stay synced with the App header's theme switcher
  useEffect(() => {
    const syncTheme = () => {
      const isDark = document.documentElement.classList.contains('dark') && !document.documentElement.classList.contains('light-theme');
      setThemeMode(isDark ? 'dark' : 'light');
    };
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  const fetchPublicData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [calRes, socRes] = await Promise.all([
        fetch('/api/public/calendar'),
        fetch('/api/public/societies'),
      ]);
      if (!calRes.ok) {
        const errData = await calRes.json().catch(() => ({ error: 'Unknown server error', details: '' }));
        const errorMessage = errData.details ? `${errData.error}: ${errData.details}` : (errData.error || calRes.statusText);
        throw new Error(`${t('error_fetching_public_events')}: ${errorMessage}`);
      }
      const calData = await calRes.json();
      setEvents(Array.isArray(calData) ? calData : []);
      if (socRes.ok) {
        const socData = await socRes.json();
        setSocieties(Array.isArray(socData) ? socData : []);
      }
    } catch (err: any) {
      const detail =
        err?.message === 'Failed to fetch'
          ? language === 'it'
            ? 'Errore di rete nel caricamento dei risultati.'
            : 'Network error while loading results.'
          : err?.message || (language === 'it' ? 'Errore imprevisto.' : 'Unexpected error.');
      setError(detail);
    } finally {
      setLoading(false);
    }
  }, [language, t]);

  useEffect(() => {
    fetchPublicData();
    if (embedded) return;
    if (!window.history.state || window.history.state.view !== 'public-portal' || window.history.state.portalView === undefined) {
      const idx = window.history.state?.index !== undefined ? window.history.state.index : 0;
      window.history.replaceState({ view: 'public-portal', portalView: 'home', index: idx }, '');
    }
  }, [fetchPublicData, embedded]);

  useEffect(() => {
    if (embedded) return;
    const handlePopState = (e: PopStateEvent) => {
      const state = e.state;
      if (state && state.view === 'public-portal') {
        if (state.portalView === 'home' || !state.portalView) {
          setViewingEvent(null);
          setPendingEventId(null);
        } else if (state.portalView === 'event' && state.eventId) {
          const found = events.find((ev) => String(ev.id) === String(state.eventId));
          if (found) {
            setViewingEvent(found);
            setPendingEventId(null);
          } else {
            setPendingEventId(String(state.eventId));
          }
        }
      } else if (!state || (state.view !== 'public-portal' && !state.portalView)) {
        setViewingEvent(null);
        setPendingEventId(null);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [events, embedded]);

  useEffect(() => {
    if (pendingEventId && events.length > 0) {
      const found = events.find((ev) => String(ev.id) === String(pendingEventId));
      if (found) {
        setViewingEvent(found);
        setPendingEventId(null);
      }
    }
  }, [events, pendingEventId]);

  const handleViewingEventChange = (ev: SocietyEvent | null) => {
    setViewingEvent(ev);
    if (embedded) {
      if (ev) window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (ev) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (onPushState) {
        onPushState({ portalView: 'event', eventId: ev.id });
      } else {
        window.history.pushState({ view: 'public-portal', portalView: 'event', eventId: ev.id }, '');
      }
    } else if (window.history.state?.portalView === 'event') {
      window.history.back();
    }
  };

  return (
    <div className="w-full min-h-[70vh]">
      {error ? (
        <div className="max-w-3xl mx-auto py-12 px-4">
          <div className="p-6 rounded-2xl border border-red-500/30 bg-red-950/15 text-center space-y-4">
            <div className="text-sm font-bold text-red-600 dark:text-red-400">{error}</div>
            <button
              type="button"
              onClick={fetchPublicData}
              className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-[#ffffff] text-xs font-bold transition-colors"
            >
              {t('retry')}
            </button>
          </div>
        </div>
      ) : (
        <ShowcaseResultsSection
          events={events}
          societies={societies}
          user={user}
          appSettings={appSettings}
          loading={loading}
          themeMode={themeMode}
          containerClassName="py-4 sm:py-6 space-y-5"
          initialEvent={viewingEvent}
          onViewingEventChange={handleViewingEventChange}
          onRefresh={fetchPublicData}
        />
      )}
    </div>
  );
};

export default PublicPortal;
