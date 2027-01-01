import React, { useState, useEffect, useCallback, lazy as reactLazy, Suspense, useMemo } from 'react';
import { Discipline, Competition, CompetitionLevel, Cartridge, CartridgeType, AppData } from '../types';

const isTransientNetworkError = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; message?: string };
  if (e.name === 'AbortError') return true;
  const msg = String(e.message || '');
  return (
    msg === 'Failed to fetch' ||
    msg === 'Load failed' ||
    msg.includes('NetworkError')
  );
};

// Wrapper to handle dynamic import chunk load/fetch errors automatically
const lazy = <T extends React.ComponentType<any>>(importFunc: () => Promise<{ default: T } | { default: React.ComponentType<any> }>) => {
  return reactLazy(() =>
    importFunc().catch(async (firstError) => {
      // Retry once briefly before reloading (handles momentary dev-server restarts or blips)
      await new Promise((resolve) => setTimeout(resolve, 400));
      try {
        return await importFunc();
      } catch (error) {
        const lastReload = sessionStorage.getItem('last-chunk-reload');
        const now = Date.now();
        if (!lastReload || now - parseInt(lastReload, 10) > 10000) {
          sessionStorage.setItem('last-chunk-reload', now.toString());
          console.warn("Dynamic import failed, reloading page...", error || firstError);
          window.location.reload();
          // Keep Suspense pending while browser reloads to avoid noisy uncaught render errors
          return new Promise<never>(() => {});
        }
        throw error;
      }
    }) as Promise<{ default: T }>
  );
};
import Header from '../components/Header';
import Auth from '../components/Auth';
import ConfirmModal from '../components/ConfirmModal';
import Toast from '../components/Toast';
import InstallPrompt from '../components/InstallPrompt';
import OnboardingTour from '../components/OnboardingTour';
import BottomNavigation from '../components/BottomNavigation';
import UpdateNotification from '../components/UpdateNotification';
import DomainMigrationBanner from '../components/DomainMigrationBanner';
import ExpandingFAB from '../components/ExpandingFAB';
import { ConnectionStatus, handleNetworkError } from '../components/ConnectionStatus';
import { motion, AnimatePresence } from 'motion/react';
import HomePage from '../components/HomePage';

import { useUI } from '../contexts/UIContext';
import { useLanguage } from '../contexts/LanguageContext';

const Dashboard = lazy(() => import('../components/Dashboard'));
const CompetitionForm = lazy(() => import('../components/CompetitionForm'));
const HistoryList = lazy(() => import('../components/HistoryList'));
const Warehouse = lazy(() => import('../components/Warehouse'));
const AdminPanel = lazy(() => import('../components/AdminPanel'));
const AdminConsole = lazy(() => import('../components/admin/AdminConsole'));
const SocietyConsole = lazy(() => import('../components/society/SocietyConsole'));
const AICoachPage = lazy(() => import('../components/AICoachPage'));
const LeTueGarePage = lazy(() => import('../components/LeTueGarePage'));
const GarePage = lazy(() => import('../components/GarePage'));
const LaMiaSocietaPage = lazy(() => import('../components/LaMiaSocietaPage'));
const AdminPageView = lazy(() => import('../components/AdminPageView'));
const SocietyDetailModal = lazy(() => import('../components/SocietyDetailModal'));
const NotificationsPage = lazy(() => import('../components/NotificationsPage'));
const EventRegistrationModal = lazy(() => import('../components/EventRegistrationModal').then(m => ({ default: m.EventRegistrationModal })));
const PublicPortal = lazy(() => import('../components/PublicPortal'));
const TvLeaderboardView = lazy(() => import('../components/TvLeaderboardView'));
const TvConfigModal = lazy(() => import('../components/TvConfigModal'));
const PublicShowcase = lazy(() => import('../components/PublicShowcase'));
const PrivacyPolicyView = lazy(() => import('../components/PrivacyPolicyView'));
import { hasSectionAccess, getSectionConfig } from '../lib/sectionAccess';

const LoadingFallback = () => (
  <div className="flex items-center justify-center p-20">
    <i className="fas fa-circle-notch fa-spin text-orange-500 text-2xl"></i>
  </div>
);

const App: React.FC = () => {
  const { 
    triggerConfirm, triggerToast, triggerAlert,
    confirmConfig, setConfirmConfig, 
    toastConfig, setToastConfig,
    setIsHeaderVisible
  } = useUI();
  const { t, language, setLanguage } = useLanguage();

  // Initialize theme immediately on mount (even on HomePage before Header mounts)
  useEffect(() => {
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light-theme');
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light-theme');
    }
  }, []);

  // Scroll logic for header visibility on mobile
  useEffect(() => {
    let lastScrollY = window.scrollY;
    let ticking = false;

    const updateHeaderVisibility = () => {
      const currentScrollY = window.scrollY;
      
      if (currentScrollY > lastScrollY && currentScrollY > 100) {
        // Scrolling down - hide header
        setIsHeaderVisible(false);
      } else {
        // Scrolling up - show header
        setIsHeaderVisible(true);
      }
      
      lastScrollY = currentScrollY;
      ticking = false;
    };

    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          updateHeaderVisibility();
        });
        ticking = true;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [setIsHeaderVisible]);
  
  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem('auth_token') || localStorage.getItem('auth_user') || null;
    } catch (_) {
      return null;
    }
  });
  const [user, setUser] = useState<any>(() => {
    try {
      const saved = localStorage.getItem('auth_user');
      return saved ? JSON.parse(saved) : null;
    } catch (_) {
      return null;
    }
  });

  const lastFetchAtRef = React.useRef<number>(0);
  const profileCheckedAtRef = React.useRef<number>(0);

  useEffect(() => {
    let active = true;
    const verifySession = async () => {
      if (!navigator.onLine) return;
      try {
        profileCheckedAtRef.current = Date.now();
        const res = await fetch('/api/user/profile', { credentials: 'include' });
        if (!active) return;
        if (res.ok) {
          const freshUser = await res.json();
          setUser(freshUser);
          setToken('session');
          try {
            localStorage.setItem('auth_user', JSON.stringify(freshUser));
          } catch {}
        } else if (res.status === 401 || res.status === 403) {
          setToken(null);
          setUser(null);
          localStorage.removeItem('auth_user');
        }
      } catch {
        // Keep cached state if offline/network transient error
      }
    };
    verifySession();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    // Robust check for is_international
    const isInternational = user?.is_international === true || 
                           user?.is_international === 'true' || 
                           user?.is_international === 1 || 
                           user?.is_international === '1';

    const hasExplicitChoice = localStorage.getItem('manual_lang_selection');

    // Force language to English for international users unless they have explicitly chosen Italian 
    if (isInternational && language === 'it') {
      if (hasExplicitChoice !== 'true') {
        setLanguage('en', false);
      }
    } 
    // Conversely, ensure local users see Italian if they haven't explicitly chosen English
    else if (user && !isInternational && language === 'en') {
      if (hasExplicitChoice !== 'true') {
        setLanguage('it', false);
      }
    }
  }, [user?.is_international, user === null, language, setLanguage]);
  
  const [competitionsRaw, setCompetitionsRaw] = useState<Competition[]>([]);
  const [offlineSyncTrigger, setOfflineSyncTrigger] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);

  const mergePendingOfflineActions = useCallback((allComps: Competition[]): Competition[] => {
    try {
      const pendingStr = localStorage.getItem('pending_offline_sync');
      if (!pendingStr) return allComps;
      const pending: any[] = JSON.parse(pendingStr);
      
      let merged = [...allComps];
      
      // 1. Process deletes
      const deletedIds = new Set(
        pending
          .filter(item => item.type === 'delete_competition')
          .map(item => item.payload.id)
      );
      if (deletedIds.size > 0) {
        merged = merged.filter(c => !deletedIds.has(c.id));
      }
      
      // 2. Process saves/edits
      const saves = pending.filter(item => item.type === 'save_competition');
      for (const saveAction of saves) {
        const comp = saveAction.payload;
        // Mark it as pending sync
        const compWithPending = { ...comp, is_pending_sync: true };
        
        const existingIdx = merged.findIndex(c => c.id === comp.id);
        if (existingIdx > -1) {
          merged[existingIdx] = compWithPending;
        } else {
          merged.unshift(compWithPending);
        }
      }
      
      return merged;
    } catch (e) {
      console.error('Error merging pending offline actions:', e);
      return allComps;
    }
  }, [offlineSyncTrigger]);

  const competitions = useMemo(() => {
    return mergePendingOfflineActions(competitionsRaw);
  }, [competitionsRaw, mergePendingOfflineActions]);

  const setCompetitions = useCallback((val: Competition[] | ((prev: Competition[]) => Competition[])) => {
    setCompetitionsRaw(prev => {
      const nextVal = typeof val === 'function' ? val(prev) : val;
      return nextVal;
    });
  }, []);

  const [cartridges, setCartridges] = useState<Cartridge[]>([]);
  const [cartridgeTypes, setCartridgeTypes] = useState<CartridgeType[]>([]);
  const [societies, setSocieties] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [userRegistrations, setUserRegistrations] = useState<any[]>([]);
  
  const getInitialView = () => {
    const path = window.location.pathname.toLowerCase().replace(/\/$/, "");
    const hash = window.location.hash.toLowerCase();
    
    // Check if we are on the privacy policy page
    if (path === '/privacy' || path === '/privacy-policy' || hash === '#privacy') {
      return 'privacy';
    }

    // Check if we are on the terms of service page
    if (path === '/termini' || path === '/terms' || path === '/termini-e-condizioni' || hash === '#termini' || hash === '#terms') {
      return 'terms';
    }
    
    // Check if we are on a portal-related path or search results
    if (path === '/portal' || path === '/public-portal' || path === '/risultati' || hash === '#portal' || hash === '#risultati' || path.endsWith('/portal')) {
      return 'public-portal';
    }
    
    // If not logged in, always default to the public portal as the landing page
    if (!token) {
      return 'public-portal';
    }
    
    return 'home';
  };

  const [view, setView] = useState<'home' | 'le-tue-gare' | 'warehouse' | 'gare' | 'la-mia-societa' | 'societies' | 'new' | 'settings' | 'profile' | 'notifications' | 'ai-coach' | 'dashboard' | 'history' | 'admin' | 'event-results' | 'admin-events' | 'admin-control' | 'public-portal' | 'privacy' | 'terms'>(
    getInitialView()
  );
  const [historyStack, setHistoryStack] = useState<{view: string, tab?: string, portalState?: any}[]>([{ view: token ? 'home' : 'public-portal' }]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [previousView, setPreviousView] = useState<'home' | 'le-tue-gare' | 'gare' | 'la-mia-societa' | 'warehouse' | 'societies' | 'new' | 'settings' | 'profile' | 'notifications' | 'ai-coach' | 'dashboard' | 'history' | 'admin' | 'event-results' | 'admin-events' | 'admin-control' | 'public-portal' | 'privacy' | 'terms' | null>(null);
  const [editingCompetition, setEditingCompetition] = useState<Competition | null>(null);
  const [prefillCompetition, setPrefillCompetition] = useState<Partial<Competition> | null>(null);
  const [isCompetitionModalOpen, setIsCompetitionModalOpen] = useState(false);
  const [editingRegistration, setEditingRegistration] = useState<any | null>(null);
  const [prefillTeamData, setPrefillTeamData] = useState<{ competition_name: string, discipline: string, society: string, date: string, location: string, targets?: number } | null>(null);
  const [initialEventId, setInitialEventId] = useState<string | null>(null);
  const [tvEventId, setTvEventId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    if (params.get('tv') === '1' && params.get('eventId')) {
      return params.get('eventId');
    }
    const match = window.location.pathname.match(/^\/tv\/([^/?#]+)/i);
    return match ? decodeURIComponent(match[1]) : null;
  });
  const [tvConfigEventId, setTvConfigEventId] = useState<string | null>(null);
  const [initialAdminTab, setInitialAdminTab] = useState<string | null>(user?.role === 'society' ? 'overview' : null);
  const [initialViewMode, setInitialViewMode] = useState<string | null>(null);
  const [initialSocietyName, setInitialSocietyName] = useState<string | null>(null);
  const [globalSelectedSociety, setGlobalSelectedSociety] = useState<any | null>(null);
  const [initialEventViewMode, setInitialEventViewMode] = useState<'list' | 'calendar' | 'results' | 'managed' | null>(null);
  const [appSettings, setAppSettings] = useState<any>(() => {
    try {
      const cached = localStorage.getItem('cached_app_settings');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {}
    return {};
  });
  const [settingsLoaded, setSettingsLoaded] = useState<boolean>(() => {
    try {
      const cached = localStorage.getItem('cached_app_settings');
      if (cached) {
        const parsed = JSON.parse(cached);
        return Boolean(parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0);
      }
    } catch {}
    return false;
  });
  const [isSavingComp, setIsSavingComp] = useState(false);
  const [hideGlobalFAB, setHideGlobalFAB] = useState(false);
  const [gareActiveTab, setGareActiveTab] = useState<string>('eventi');
  const [showLoginModal, setShowLoginModal] = useState(false);
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showTour, setShowTour] = useState(false);
  const lastTrackedViewRef = React.useRef<{ view: string; at: number } | null>(null);

  useEffect(() => {
    const now = Date.now();
    const prev = lastTrackedViewRef.current;
    if (prev && prev.view === view && now - prev.at < 10000) return;
    if (!token && view !== 'public-portal') return;
    lastTrackedViewRef.current = { view, at: now };

    const isMobile =
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ||
      window.matchMedia('(max-width: 768px)').matches;
    const isPwa =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((navigator as any).standalone);

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    fetch('/api/analytics/track', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        section: view,
        device: isMobile ? 'mobile' : 'desktop',
        isPwa,
      }),
      keepalive: true,
    }).catch(() => {
      // ignore analytics errors silently
    });
  }, [view, token]);
  
  const fetchUserProfile = useCallback(async (signal?: AbortSignal) => {
    if (!token) return;
    try {
      const res = await fetch('/api/user/profile', {
        headers: { 'Authorization': `Bearer ${token}` },
        signal
      });
      if (res.ok) {
        const userData = await res.json();
        // Only update if something changed to avoid unnecessary re-renders
        const currentUserStr = JSON.stringify(user);
        const newUserStr = JSON.stringify(userData);
        if (currentUserStr !== newUserStr) {
          setUser(userData);
          localStorage.setItem('auth_user', newUserStr);
        }
      }
    } catch {
      // Ignore errors
    }
  }, [token, user]);

  const fetchSettings = useCallback(async (attempt = 0) => {
    let retrying = false;
    try {
      const res = await fetch('/api/settings');
      if (res.ok) {
        const data = await res.json();
        setAppSettings(data);
        try {
          localStorage.setItem('cached_app_settings', JSON.stringify(data));
        } catch {}
      }
    } catch (err) {
      if (isTransientNetworkError(err)) {
        if (attempt < 1) {
          retrying = true;
          setTimeout(() => {
            void fetchSettings(attempt + 1);
          }, 1000);
        }
        return;
      }
      console.error('Error fetching settings:', err);
    } finally {
      if (!retrying) {
        setSettingsLoaded(true);
      }
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  useEffect(() => {
    if (user && !localStorage.getItem(`tour_completed_${user.id}`)) {
      setShowTour(true);
    }
  }, [user]);

  const handleCloseTour = () => {
    if (user) {
      localStorage.setItem(`tour_completed_${user.id}`, 'true');
    }
    setShowTour(false);
  };

  const [leTueGareTab, setLeTueGareTab] = useState('history');

  const handleLeTueGareTabChange = useCallback((tab: string) => {
    setLeTueGareTab(tab);
    if (window.history.state && window.history.state.view === 'le-tue-gare') {
      const updatedState = {
        ...window.history.state,
        tab: tab
      };
      
      const newUrl = `/le-tue-gare?tab=${tab}`;
      window.history.replaceState(updatedState, '', newUrl);
      
      setHistoryStack(prev => {
        const index = window.history.state.index;
        if (index !== undefined && index >= 0 && index < prev.length) {
          const newStack = [...prev];
          newStack[index] = { ...newStack[index], tab };
          return newStack;
        }
        return prev;
      });
    }
  }, []);

  const [gareCreateEvent, setGareCreateEvent] = useState<number>(0);

  const shooterGareUser = useMemo(
    () => (user?.role === 'admin' ? { ...user, role: 'user' } : user),
    [user]
  );
  
  // Handle deep links from notifications and browser history
    const isFirstMount = React.useRef(true);
    useEffect(() => {
      // Initialize browser history state if it doesn't exist
      if (!window.history.state || window.history.state.index === undefined) {
        window.history.replaceState({ view, tab: null, index: 0 }, '', window.location.pathname + window.location.search);
      }
  
      const handleNavigation = (event?: PopStateEvent) => {
        // If triggered by popstate (browser back/forward), use the state object
        if (event && event.state && event.state.view) {
          let { view: newView, tab, index } = event.state;
          
          if (newView === 'ai-coach') {
            newView = 'le-tue-gare';
            tab = 'coach';
          }
          if (newView === 'le-tue-gare' && user?.role === 'society' && tab !== 'coach') {
            newView = 'gare';
          }
  
          if ((newView === 'la-mia-societa' || newView === 'admin') && tab) {
            setInitialAdminTab(tab);
          } else if (newView === 'la-mia-societa' && user?.role === 'society') {
            setInitialAdminTab('users');
          } else if (newView === 'admin' && user?.role === 'admin') {
            setInitialAdminTab('overview');
          } else if (newView === 'admin-events') {
            if (user?.role === 'admin') {
              newView = 'admin';
              setInitialAdminTab('events');
            } else {
              setInitialAdminTab('event-results');
              setInitialEventViewMode('managed');
            }
          } else if (newView === 'admin-control') {
            if (user?.role === 'admin') {
              newView = 'admin';
              setInitialAdminTab('event-control');
            } else {
              setInitialAdminTab('event-control');
            }
          } else {
            setInitialAdminTab(null);
            setInitialEventViewMode(null);
          }
  
          if (newView === 'gare' && tab) {
            setInitialViewMode(tab);
          } else {
            setInitialViewMode(null);
          }
          
          if (newView !== 'societies' && newView !== 'la-mia-societa') {
            setInitialSocietyName(null);
          }
          
          setPreviousView(null);
          if (newView === 'le-tue-gare' && tab) {
            setLeTueGareTab(tab);
          }
  
          setView(newView);
          
          // Sync internal index for desktop buttons
          if (index !== undefined) {
            setHistoryIndex(index);
          }
          return;
        }
  
        // Fallback for deep links (initial load or external links)
        // CRITICAL: only run if we are not in a transient state like 'new' 
        // and only on first mount or if it's a real navigation event (which it's not here as event is undefined)
        if (isCompetitionModalOpen || view === 'new' || view === 'profile' || view === 'settings') return;

        const path = window.location.pathname;
        const searchParams = new URLSearchParams(window.location.search);
        const tvMatch = path.match(/^\/tv\/([^/?#]+)/i);
        if ((searchParams.get('tv') === '1' && searchParams.get('eventId')) || tvMatch) {
          setTvEventId(searchParams.get('eventId') || (tvMatch ? decodeURIComponent(tvMatch[1]) : null));
          return;
        }
        
        if (path === '/le-tue-gare') {
          setView('le-tue-gare');
          const tab = searchParams.get('tab');
          if (tab) {
            setLeTueGareTab(tab);
          }
        } else if (path === '/home') {
          setView('home');
        } else if (path === '/privacy' || path === '/privacy-policy') {
          setView('privacy');
        } else if (path === '/termini' || path === '/terms' || path === '/termini-e-condizioni') {
          setView('terms');
        } else if (path === '/portal' || path === '/public-portal') {
          setView('public-portal');
        } else if (path === '/admin/events') {
          if (user?.role === 'admin') {
            setView('admin');
            setInitialAdminTab('events');
          } else {
            setView('admin-events');
          }
        } else if (path === '/admin/control') {
          if (user?.role === 'admin') {
            setView('admin');
            setInitialAdminTab('event-control');
          } else {
            setView('admin-control');
          }
        } else if (path === '/gare' || path === '/events') {
          setView('gare');
          const id = searchParams.get('id');
          if (id) {
            setInitialEventId(id);
          }
        } else if (path === '/community') {
          setView('le-tue-gare');
          setLeTueGareTab('community');
        } else if (path === '/challenges') {
          setView('le-tue-gare');
          setLeTueGareTab('challenges');
        } else if (path === '/dashboard') {
          setView('le-tue-gare');
          setLeTueGareTab('dashboard');
        } else if (path === '/la-mia-societa' || path === '/admin') {
          setView(path === '/admin' ? 'admin' : 'la-mia-societa');
          const tab = searchParams.get('tab');
          if (tab) {
            setInitialAdminTab(tab);
          } else {
            setInitialAdminTab('overview');
          }
        } else if (path === '/profile') {
          if (user?.role === 'admin') {
            setView('admin');
            setInitialAdminTab('profile');
          } else {
            setView('profile');
          }
        } else if (path === '/settings') {
          if (user?.role === 'admin') {
            setView('admin');
            setInitialAdminTab('profile');
          } else {
            setView('settings');
          }
        } else if (path === '/notifications') {
          setView('notifications');
        } else if (path.toLowerCase().includes('/portal') || path.toLowerCase().includes('/risultati')) {
          setView('public-portal');
        }
      };

      const handleSwNavigate = (event: MessageEvent) => {
        if (event.data?.type === 'CLAY_NAVIGATE' && typeof event.data.url === 'string') {
          const targetUrl = event.data.url.startsWith('/') ? event.data.url : '/notifications';
          window.history.pushState({}, '', targetUrl);
          handleNavigation();
        }
      };

      if (isFirstMount.current) {
        handleNavigation();
        isFirstMount.current = false;
      }

      window.addEventListener('popstate', handleNavigation);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('message', handleSwNavigate);
      }
      return () => {
        window.removeEventListener('popstate', handleNavigation);
        if ('serviceWorker' in navigator) {
          navigator.serviceWorker.removeEventListener('message', handleSwNavigate);
        }
      };
    }, [user, view, isCompetitionModalOpen]);

  // Fetch data from API
  const fetchData = useCallback(async (signal?: AbortSignal) => {
    if (!token) {
      setLoading(false);
      return;
    }
    
    setError(null);
    lastFetchAtRef.current = Date.now();
    try {
      // Refresh user profile only if not just verified during boot
      if (Date.now() - profileCheckedAtRef.current > 30000) {
        profileCheckedAtRef.current = Date.now();
        fetchUserProfile(signal);
      }

      // Helper to fetch an endpoint and update state immediately upon arrival
      const fetchAndSet = async (
        url: string, 
        setter: (val: any) => void, 
        fallback: any = []
      ) => {
        const cacheKey = `cached_${url.replace(/\//g, '_')}`;

        if (!navigator.onLine) {
          try {
            const cached = localStorage.getItem(cacheKey);
            if (cached) {
              setter(JSON.parse(cached));
              return true;
            }
          } catch (e) {
            console.error('Error reading cache:', e);
          }
          setter(fallback);
          return false;
        }

        try {
          const separator = url.includes('?') ? '&' : '?';
          const fetchUrl = `${url}${separator}_t=${Date.now()}`;
          const res = await fetch(fetchUrl, { 
            headers: { 
              'Authorization': `Bearer ${token}`,
              'Cache-Control': 'no-cache, no-store, must-revalidate',
              'Pragma': 'no-cache'
            }, 
            signal 
          });
          if (res.status === 401 || res.status === 403) {
            localStorage.removeItem('auth_user');
            setToken(null);
            setUser(null);
            setLoading(false);
            return false;
          }
          if (res.ok) {
            const data = await res.json();
            setter(data);
            try {
              localStorage.setItem(cacheKey, JSON.stringify(data));
            } catch (e) {
              console.warn('Could not cache data', e);
            }
          } else {
            try {
              const cached = localStorage.getItem(cacheKey);
              if (cached) {
                setter(JSON.parse(cached));
                return true;
              }
            } catch {}
            setter(fallback);
          }
          return true;
        } catch (err: any) {
          if (err.name !== 'AbortError') {
            let hasCache = false;
            try {
              const cached = localStorage.getItem(cacheKey);
              if (cached) {
                setter(JSON.parse(cached));
                hasCache = true;
              }
            } catch {}

            if (!hasCache) {
              console.warn(`Error fetching ${url} (no cache found):`, err);
            } else {
              console.warn(`Fetch to ${url} failed, successfully fell back to cached offline copy.`);
            }
          }
          if (err.name === 'AbortError') {
            setter(fallback);
          }
          return false;
        }
      };

      // If we are on home or public portal, we can stop "initial loading" state immediately
      // to let the UI respond faster, while data loads in background
      if (view === 'home' || view === 'public-portal') {
        setLoading(false);
      }

      // 1. Fetch critical data in parallel (needed for immediate views: competitions, events, and registrations)
      const criticalPromises = [
        fetchAndSet('/api/competitions', setCompetitions),
        fetchAndSet('/api/events', setEvents),
        fetchAndSet('/api/user/registrations', setUserRegistrations)
      ];

      // Wait for critical views data to finish loading and clear the main loader immediately
      await Promise.allSettled(criticalPromises);
      setLoading(false);

      // 2. Fetch secondary collections after critical data completes so they don't contend for sockets
      const backgroundPromises = [
        fetchAndSet('/api/societies', setSocieties),
      ];
      if (user?.role !== 'society') {
        backgroundPromises.push(
          fetchAndSet('/api/cartridges', setCartridges),
          fetchAndSet('/api/cartridge-types', setCartridgeTypes)
        );
      }

      await Promise.allSettled(backgroundPromises);

    } catch (err: any) {
      if (err.name === 'AbortError') return;
      handleNetworkError(err, triggerToast);
      setError(t('connection_error'));
    } finally {
      setLoading(false);
    }
  }, [token, view, t, triggerToast, fetchUserProfile]);

  const updatePendingCount = useCallback(() => {
    try {
      const pendingStr = localStorage.getItem('pending_offline_sync');
      if (pendingStr) {
        const pending = JSON.parse(pendingStr);
        setPendingCount(pending.length);
      } else {
        setPendingCount(0);
      }
    } catch {
      setPendingCount(0);
    }
  }, []);

  const triggerOfflineStateUpdate = useCallback(() => {
    setOfflineSyncTrigger(prev => prev + 1);
    updatePendingCount();
  }, [updatePendingCount]);

  const syncOfflineData = useCallback(async () => {
    if (isSyncing || !navigator.onLine || !token) return;
    
    const pendingStr = localStorage.getItem('pending_offline_sync');
    if (!pendingStr) return;
    
    let pending: any[] = [];
    try {
      pending = JSON.parse(pendingStr);
    } catch (e) {
      console.error('Error parsing pending sync queue:', e);
      return;
    }
    
    if (pending.length === 0) return;
    
    setIsSyncing(true);
    triggerToast?.(t('syncing_data'), 'info');
    
    let processedIds: string[] = [];
    let hasError = false;
    
    for (const item of pending) {
      try {
        if (item.type === 'save_competition') {
          const comp = item.payload;
          const isEdit = comp._isEdit || false;
          
          const cleanComp = { ...comp };
          delete cleanComp._isEdit;
          delete cleanComp.is_pending_sync;
          
          const method = isEdit ? 'PUT' : 'POST';
          const endpoint = isEdit ? `/api/competitions/${comp.id}` : '/api/competitions';
          
          const res = await fetch(endpoint, {
            method,
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify(cleanComp)
          });
          
          if (!res.ok) {
            console.error('Error syncing competition:', await res.text());
            hasError = true;
            break;
          }
        } else if (item.type === 'delete_competition') {
          const res = await fetch(`/api/competitions/${item.payload.id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
          });
          
          if (!res.ok) {
            console.error('Error syncing competition deletion:', await res.text());
            if (res.status !== 404) {
              hasError = true;
              break;
            }
          }
        }
        
        processedIds.push(item.queueId);
      } catch (err) {
        console.error('Network error during offline sync:', err);
        hasError = true;
        break;
      }
    }
    
    if (processedIds.length > 0) {
      const remaining = pending.filter(item => !processedIds.includes(item.queueId));
      if (remaining.length === 0) {
        localStorage.removeItem('pending_offline_sync');
      } else {
        localStorage.setItem('pending_offline_sync', JSON.stringify(remaining));
      }
    }
    
    setIsSyncing(false);
    triggerOfflineStateUpdate();
    
    if (hasError) {
      triggerToast?.(t('sync_error'), 'error');
    } else if (processedIds.length > 0) {
      triggerToast?.(t('sync_complete'), 'success');
    }

    if (navigator.onLine) {
      fetchData();
    }
  }, [isSyncing, token, triggerToast, fetchData, t, triggerOfflineStateUpdate]);

  useEffect(() => {
    updatePendingCount();
    
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'pending_offline_sync') {
        triggerOfflineStateUpdate();
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, [updatePendingCount, triggerOfflineStateUpdate]);

  useEffect(() => {
    const handleOnline = async () => {
      await syncOfflineData();
      if (navigator.onLine) {
        fetchData();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        syncOfflineData().then(() => {
          if (Date.now() - lastFetchAtRef.current > 45000) {
            fetchData();
          }
        });
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [syncOfflineData, fetchData]);

  useEffect(() => {
    const controller = new AbortController();
    if (token) {
      fetchData(controller.signal);
      
      if (navigator.onLine) {
        syncOfflineData();
      }
      
      // Auto-refresh main data every 2 minutes for general sync
      const intervalId = setInterval(() => {
        fetchData();
        if (navigator.onLine) {
          syncOfflineData();
        }
      }, 120000);

      return () => {
        controller.abort();
        clearInterval(intervalId);
      };
    } else {
      setLoading(false);
    }
  }, [token, fetchData, syncOfflineData]);

  useEffect(() => {
    if (user?.role === 'society' && view !== 'la-mia-societa') {
      const nextTab = view === 'public-portal' ? 'portal' : undefined;
      setView('la-mia-societa');
      setInitialAdminTab((prev) => nextTab || prev || 'overview');
      try {
        const targetTab = nextTab || 'overview';
        const nextUrl = targetTab === 'overview' ? '/la-mia-societa' : `/la-mia-societa?tab=${targetTab}`;
        window.history.replaceState({ view: 'la-mia-societa', tab: targetTab }, '', nextUrl);
      } catch {
        // Ignore history errors
      }
    }
  }, [view, user]);

  const handleLogin = (newToken: string, newUser: any) => {
    localStorage.setItem('auth_user', JSON.stringify(newUser));
    if (newToken && newToken !== 'session') {
      localStorage.setItem('auth_token', newToken);
      setToken(newToken);
    } else {
      setToken('session');
    }
    setUser(newUser);
    
    // Automatically set language to English for international users
    const isInternational = newUser.is_international === true || 
                           newUser.is_international === 'true' || 
                           newUser.is_international === 1 || 
                           newUser.is_international === '1';

    if (isInternational) {
      setLanguage('en', false);
      // Clear manual selection to ensure default takes place
      localStorage.removeItem('manual_lang_selection');
    } else {
      // For local users, we want to ensure it's Italian unless they already had a manual preference
      const hasExplicitChoice = localStorage.getItem('manual_lang_selection');
      if (hasExplicitChoice !== 'true') {
        setLanguage('it', false);
      }
    }

    if (newUser.role === 'society') {
      setInitialAdminTab('overview');
      setView('la-mia-societa');
      window.history.pushState({ view: 'la-mia-societa', tab: 'overview' }, '', '/la-mia-societa');
    } else {
      setView('home');
      window.history.pushState({ view: 'home' }, '', '/home');
    }
  };

  const handleLogout = () => {
    triggerConfirm(
      t('logout'),
      t('confirm_logout'),
      async () => {
        try {
          await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
        } catch {}
        localStorage.removeItem('auth_user');
        localStorage.removeItem('auth_token');
        localStorage.removeItem('manual_lang_selection');
        sessionStorage.removeItem('settings_unlocked');
        setToken(null);
        setUser(null);
        setCompetitions([]);
        setCartridges([]);
      },
      t('logout'),
      'primary'
    );
  };

  useEffect(() => {
    const handleLogoutEvent = () => {
      handleLogout();
    };
    window.addEventListener('clay-tracker-logout', handleLogoutEvent);
    return () => {
      window.removeEventListener('clay-tracker-logout', handleLogoutEvent);
    };
  }, [handleLogout]);

  const handleUserUpdate = (updatedUser: any) => {
    setUser(updatedUser);
    localStorage.setItem('auth_user', JSON.stringify(updatedUser));
  };

  const handleParticipateInEvent = (event: any) => {
    const newComp: Partial<Competition> = {
      name: event.name,
      location: event.location,
      date: event.start_date ? event.start_date.split('T')[0] : new Date().toISOString().split('T')[0],
      endDate: event.end_date ? event.end_date.split('T')[0] : undefined,
      discipline: event.discipline as Discipline,
      totalTargets: Number(event.targets) || 50,
      level: event.type === 'Provinciale' ? CompetitionLevel.PROVINCIAL :
             event.type === 'Regionale' ? CompetitionLevel.REGIONAL : 
             event.type === 'Nazionale' ? CompetitionLevel.NATIONAL : 
             event.type === 'Internazionale' ? CompetitionLevel.INTERNATIONAL : 
             CompetitionLevel.REGIONAL,
      cost: event.cost ? parseFloat(event.cost) : 0,
      notes: event.notes || ''
    };
    setEditingCompetition(null);
    setPrefillCompetition(newComp);
    setIsCompetitionModalOpen(true);
  };

  const handleCreateTeamFromEvent = (event: any) => {
    setPrefillTeamData({
      competition_name: event.name,
      discipline: event.discipline,
      society: user?.role === 'society' ? user.society : event.location,
      location: event.location,
      date: event.start_date ? event.start_date.split('T')[0] : new Date().toISOString().split('T')[0],
      targets: Number(event.targets) || 100
    });
    setView('la-mia-societa');
    setInitialAdminTab('team');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const generateUUID = () => {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  };

  const saveCompetition = async (comp: Competition) => {
    if (isSavingComp) return;
    setIsSavingComp(true);
    
    // If we have an ID, it's an update, regardless of editingCompetition state
    const isEdit = (!!editingCompetition && !!editingCompetition.id) || (!!comp.id && comp.id !== '');
    const method = isEdit ? 'PUT' : 'POST';
    const compId = (isEdit && editingCompetition?.id) ? editingCompetition.id : (comp.id || generateUUID());
    const endpoint = isEdit ? `/api/competitions/${compId}` : '/api/competitions';
    
    // Ensure the competition object has the correct ID
    const compToSave = { ...comp, id: compId };

    if (!navigator.onLine) {
      try {
        const pendingStr = localStorage.getItem('pending_offline_sync') || '[]';
        let pending: any[] = JSON.parse(pendingStr);
        
        // Save the isEdit status in the metadata
        (compToSave as any)._isEdit = isEdit;
        
        // If editing an item that is already in the queue, update its payload
        const existingIdx = pending.findIndex(item => item.type === 'save_competition' && item.payload.id === compId);
        if (existingIdx > -1) {
          pending[existingIdx].payload = compToSave;
          pending[existingIdx].timestamp = Date.now();
        } else {
          pending.push({
            queueId: generateUUID(),
            type: 'save_competition',
            payload: compToSave,
            timestamp: Date.now()
          });
        }
        localStorage.setItem('pending_offline_sync', JSON.stringify(pending));
        
        // Update local competitions state immediately
        setCompetitions(prev => !isEdit ? [compToSave, ...prev] : prev.map(c => c.id === compToSave.id ? compToSave : c));
        
        // Update local cached competitions list so a reload has it
        try {
          const cacheKey = 'cached__api_competitions';
          const cachedStr = localStorage.getItem(cacheKey);
          const cached: Competition[] = cachedStr ? JSON.parse(cachedStr) : competitionsRaw;
          const isFound = cached.some(c => c.id === compToSave.id);
          const nextCached = isFound ? cached.map(c => c.id === compToSave.id ? compToSave : c) : [compToSave, ...cached];
          localStorage.setItem(cacheKey, JSON.stringify(nextCached));
        } catch (e) {
          console.error('Error updating cache:', e);
        }
        
        // Success feedback
        triggerToast(t('offline_saved'), 'success');
        triggerOfflineStateUpdate();
        
        // Close form modal
        setIsCompetitionModalOpen(false);
        if (view === 'new') {
          setView(previousView || 'le-tue-gare');
          setPreviousView(null);
        }
        setEditingCompetition(null);
        setPrefillCompetition(null);
      } catch (err) {
        console.error('Error in offline save handler:', err);
      } finally {
        setIsSavingComp(false);
      }
      return;
    }

    try {
      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(compToSave)
      });
      if (res.ok) {
        // If the admin created/edited a competition for another user, don't add it to their own list
        if (compToSave.userId && compToSave.userId !== user?.id && user?.role !== 'admin') {
          setCompetitions(prev => prev.filter(c => c.id !== compToSave.id));
        } else {
          setCompetitions(prev => !isEdit ? [compToSave, ...prev] : prev.map(c => c.id === compToSave.id ? compToSave : c));
        }
        
        // Update local cache
        try {
          const cacheKey = 'cached__api_competitions';
          const cachedStr = localStorage.getItem(cacheKey);
          const cached: Competition[] = cachedStr ? JSON.parse(cachedStr) : competitionsRaw;
          const isFound = cached.some(c => c.id === compToSave.id);
          const nextCached = isFound ? cached.map(c => c.id === compToSave.id ? compToSave : c) : [compToSave, ...cached];
          localStorage.setItem(cacheKey, JSON.stringify(nextCached));
        } catch {}

        // Show success toast
        triggerToast(isEdit ? t('comp_updated') : t('comp_saved'), 'success');
        
        // Close form modal
        setIsCompetitionModalOpen(false);
        if (view === 'new') {
          setView(previousView || 'le-tue-gare');
          setPreviousView(null);
        }
        setEditingCompetition(null);
        setPrefillCompetition(null);
      } else {
        const errorData = await res.json();
        console.error('Save error:', errorData);
        // Using a more robust way to show error if alert is blocked
        const errorMsg = `${t('save_error')}: ${errorData.error || res.statusText}`;
        setConfirmConfig({
          isOpen: true,
          title: t('error'),
          message: errorMsg,
          onConfirm: () => setConfirmConfig(prev => ({ ...prev, isOpen: false }))
        });
      }
    } catch (err) {
      console.error('Error saving competition:', err);
      setConfirmConfig({
        isOpen: true,
        title: t('network_error'),
        message: t('save_error_desc'),
        onConfirm: () => setConfirmConfig(prev => ({ ...prev, isOpen: false }))
      });
    } finally {
      setIsSavingComp(false);
    }
  };

  const handleEditRegistration = (reg: any) => {
    setEditingRegistration(reg);
  };

  const handleRegistrationSuccess = () => {
    fetchData(); // Refresh all data including registrations
  };

  const deleteCompetition = async (id: string) => {
    console.log('Attempting to delete competition with ID:', id);
    
    if (!navigator.onLine) {
      try {
        const pendingStr = localStorage.getItem('pending_offline_sync') || '[]';
        let pending: any[] = JSON.parse(pendingStr);
        
        const saveActionIdx = pending.findIndex(item => item.type === 'save_competition' && item.payload.id === id);
        
        if (saveActionIdx > -1) {
          // If it was newly created offline and is still pending sync, we can just remove its save action and not send anything to server!
          pending.splice(saveActionIdx, 1);
        } else {
          // Otherwise, it exists on the server, so we must queue a delete action
          pending.push({
            queueId: generateUUID(),
            type: 'delete_competition',
            payload: { id },
            timestamp: Date.now()
          });
        }
        localStorage.setItem('pending_offline_sync', JSON.stringify(pending));
        
        // Update state
        setCompetitions(prev => prev.filter(c => c.id !== id));
        
        // Update local cached competitions list so reload is in sync
        try {
          const cacheKey = 'cached__api_competitions';
          const cachedStr = localStorage.getItem(cacheKey);
          const cached: Competition[] = cachedStr ? JSON.parse(cachedStr) : competitionsRaw;
          const nextCached = cached.filter(c => c.id !== id);
          localStorage.setItem(cacheKey, JSON.stringify(nextCached));
        } catch (e) {
          console.error('Error updating cache:', e);
        }
        
        triggerToast?.(t('offline_deleted'), 'success');
        triggerOfflineStateUpdate();
        return true;
      } catch (err) {
        console.error('Error in offline delete handler:', err);
        return false;
      }
    }

    try {
      const res = await fetch(`/api/competitions/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      console.log('Delete response status:', res.status);
      if (res.ok) {
        setCompetitions(prev => prev.filter(c => c.id !== id));
        
        // Update local cached competitions list
        try {
          const cacheKey = 'cached__api_competitions';
          const cachedStr = localStorage.getItem(cacheKey);
          if (cachedStr) {
            const cached: Competition[] = JSON.parse(cachedStr);
            const nextCached = cached.filter(c => c.id !== id);
            localStorage.setItem(cacheKey, JSON.stringify(nextCached));
          }
        } catch {}

        return true;
      } else {
        const errorData = await res.json();
        if (errorData.error === 'squad_locked_contact_society') {
          const comp = competitions.find(c => String(c.id) === String(id));
          const societyName = comp?.location || comp?.society || 'la società';
          triggerAlert?.(t('attention'), t('squad_locked_contact_society').replace('{{society}}', societyName), () => {}, t('ok_btn'));
        } else {
          triggerToast?.(`${t('delete_error')}: ${t(errorData.error) || res.statusText}`, 'error');
        }
        return false;
      }
    } catch (err) {
      console.error('Error deleting competition:', err);
      triggerToast?.(t('delete_network_error'), 'error');
      return false;
    }
  };

  const saveCartridge = async (cart: Cartridge) => {
    const isNew = !cartridges.find(c => c.id === cart.id);
    const method = isNew ? 'POST' : 'PUT';
    const endpoint = isNew ? '/api/cartridges' : `/api/cartridges/${cart.id}`;

    try {
      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(cart)
      });
      if (res.ok) {
        setCartridges(prev => isNew ? [cart, ...prev] : prev.map(c => c.id === cart.id ? cart : c));
      } else {
        const errorData = await res.json();
        alert(`${t('cartridge_save_error')}: ${errorData.error || res.statusText}`);
      }
    } catch (err) {
      console.error('Error saving cartridge:', err);
      alert(t('cartridge_save_network_error'));
    }
  };

  const deleteCartridge = async (id: string) => {
    console.log('Attempting to delete cartridge with ID:', id);
    try {
      const res = await fetch(`/api/cartridges/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      console.log('Delete response status:', res.status);
      if (res.ok) {
        setCartridges(prev => prev.filter(c => c.id !== id));
      } else {
        const errorData = await res.json();
        alert(`${t('delete_error')}: ${errorData.error || res.statusText}`);
      }
    } catch (err) {
      console.error('Error deleting cartridge:', err);
      alert(t('delete_network_error'));
    }
  };

  const saveCartridgeType = async (type: CartridgeType) => {
    try {
      const res = await fetch('/api/cartridge-types', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(type)
      });
      if (res.ok) {
        fetchData(); // Re-fetch to get the canonical list from server
      } else {
        const errData = await res.json().catch(() => ({}));
        triggerToast(errData.error || 'Impossibile salvare il tipo di cartuccia', 'error');
      }
    } catch (err) {
      console.error('Error saving cartridge type:', err);
      triggerToast('Errore di rete durante il salvataggio del tipo di cartuccia', 'error');
    }
  };

  const deleteCartridgeType = async (id: string) => {
    try {
      const res = await fetch(`/api/cartridge-types/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        fetchData();
        triggerToast(t('type_deleted'));
      } else {
        const data = await res.json();
        triggerToast(data.error || t('delete_error'), 'error');
      }
    } catch (err) {
      console.error('Error deleting cartridge type:', err);
      triggerToast(t('delete_network_error'), 'error');
    }
  };

  const updateAllCartridges = async (carts: Cartridge[]) => {
    const previousCarts = [...cartridges];
    setCartridges(carts); // Optimistic update
    
    try {
      const res = await fetch('/api/cartridges/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(carts)
      });
      if (!res.ok) {
        setCartridges(previousCarts); // Rollback on error
        const errorData = await res.json();
        alert(`${t('bulk_update_error')}: ${errorData.error || res.statusText}`);
      }
    } catch (err) {
      setCartridges(previousCarts); // Rollback on network error
      console.error('Error bulk updating cartridges:', err);
      alert(t('bulk_update_network_error'));
    }
  };

  const handleImport = async (data: any) => {
    triggerConfirm(
      t('import'),
      t('confirm_import'),
      async () => {
        // Normalizzazione dati se il formato è diverso
        const normalizedData: AppData = {
          competitions: Array.isArray(data.competitions) ? data.competitions : (Array.isArray(data) ? data : []),
          cartridges: Array.isArray(data.cartridges) ? data.cartridges : [],
          cartridgeTypes: Array.isArray(data.cartridgeTypes) ? data.cartridgeTypes : []
        };

        try {
          const res = await fetch('/api/import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify(normalizedData)
          });
          if (res.ok) {
            alert(t('import_success'));
            fetchData(); // Ricarica tutto dal server
          } else {
            const errorData = await res.json();
            alert(`${t('import_error')}: ${errorData.error || res.statusText}`);
          }
        } catch (err) {
          console.error('Error importing data:', err);
          alert(t('bulk_update_network_error'));
        }
      },
      t('import'),
      'danger'
    );
  };

  const handleNavigate = (newView: any, tab?: string, eventId?: string) => {
    if (newView === 'new') {
      setEditingCompetition(null);
      setPrefillCompetition(null);
      setIsCompetitionModalOpen(true);
      return;
    }
    if (newView === 'ai-coach') {
      newView = 'le-tue-gare';
      tab = 'coach';
    }
    // Society accounts work exclusively inside SocietyConsole
    if (user?.role === 'society' && newView !== 'la-mia-societa') {
      if (newView === 'public-portal') {
        tab = 'portal';
      } else if (newView === 'profile' || newView === 'settings') {
        tab = 'profile';
      } else if (newView === 'gare') {
        tab = 'events';
      } else if (newView === 'societies') {
        tab = 'societies';
      } else if (newView === 'le-tue-gare' && tab === 'coach') {
        tab = 'coach';
      } else if (!tab) {
        tab = 'overview';
      }
      newView = 'la-mia-societa';
    }

    // Redirect Admin legacy admin routes & settings into the unified AdminConsole
    if (user?.role === 'admin') {
      if (newView === 'settings' || newView === 'profile') {
        newView = 'admin';
        tab = 'profile';
      } else if (newView === 'admin-events') {
        newView = 'admin';
        tab = 'events';
      } else if (newView === 'admin-control') {
        newView = 'admin';
        tab = 'event-control';
      }
    }

    // Section Release Guards for non-admin users
    if (user && user.role !== 'admin') {
      if (newView === 'admin' || newView === 'admin-control') {
        newView = 'home';
      } else if (newView === 'warehouse' && !hasSectionAccess(appSettings, 'warehouse', user)) {
        triggerToast('Sezione Magazzino non abilitata per il tuo account', 'info');
        newView = 'home';
      } else if (newView === 'societies' && !hasSectionAccess(appSettings, 'societies', user)) {
        triggerToast('Sezione Società non abilitata per il tuo account', 'info');
        newView = 'home';
      } else if (
        newView === 'le-tue-gare' &&
        !hasSectionAccess(appSettings, 'le_tue_gare', user) &&
        !hasSectionAccess(appSettings, 'report', user) &&
        !hasSectionAccess(appSettings, 'challenges', user) &&
        !hasSectionAccess(appSettings, 'community', user) &&
        !hasSectionAccess(appSettings, 'ai_coach', user)
      ) {
        triggerToast('Sezione non abilitata per il tuo account', 'info');
        newView = 'home';
      } else if (
        newView === 'gare' &&
        !hasSectionAccess(appSettings, 'gare_calendario', user) &&
        !hasSectionAccess(appSettings, 'gare_iscrizione', user) &&
        !hasSectionAccess(appSettings, 'gare_regionali', user) &&
        !(user.role === 'society' && hasSectionAccess(appSettings, 'society_gare', user))
      ) {
        triggerToast('Sezione Gare non abilitata per il tuo account', 'info');
        newView = 'home';
      }
    }

    if ((newView === 'la-mia-societa' || newView === 'admin') && tab) {
      setInitialAdminTab(tab);
    } else if (newView === 'la-mia-societa' && user?.role === 'society') {
      setInitialAdminTab('overview');
    } else if (newView === 'admin' && user?.role === 'admin') {
      setInitialAdminTab('overview');
    } else if (newView === 'admin-events') {
      setInitialAdminTab('event-results');
      setInitialEventViewMode('managed');
    } else if (newView === 'admin-control') {
      setInitialAdminTab('event-control');
    } else {
      setInitialAdminTab(null);
      setInitialEventViewMode(null);
    }

    if (newView === 'gare' && tab) {
      setInitialViewMode(tab);
    } else {
      setInitialViewMode(null);
    }

    if (newView === 'gare') {
      setGareCreateEvent(0);
    }
    
    if (eventId) {
      setInitialEventId(eventId);
    } else if (newView !== 'gare' && newView !== 'admin-events') {
      setInitialEventId(null);
    }
    
    if (newView !== 'societies' && newView !== 'admin') {
      setInitialSocietyName(null);
    }
    
    setPreviousView(null);
    setView(newView);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (newView === 'le-tue-gare' && tab) {
      setLeTueGareTab(tab);
    }

    const newIndex = historyIndex + 1;
    
    // Update browser history
    let newUrl = '/';
    if (newView === 'home') newUrl = '/home';
    if (newView === 'le-tue-gare') newUrl = tab ? `/le-tue-gare?tab=${tab}` : '/le-tue-gare';
    if (newView === 'admin-events') newUrl = '/admin/events';
    if (newView === 'admin-control') newUrl = '/admin/control';
    if (newView === 'admin') newUrl = tab ? `/admin?tab=${tab}` : '/admin';
    if (newView === 'gare') newUrl = tab ? `/gare?tab=${tab}` : '/gare';
    if (newView === 'la-mia-societa') newUrl = tab ? `/la-mia-societa?tab=${tab}` : '/la-mia-societa';
    if (newView === 'public-portal') newUrl = '/portal';
    if (newView === 'privacy') newUrl = '/privacy';
    if (newView === 'terms') newUrl = '/termini';
    if (newView === 'profile') newUrl = '/profile';
    if (newView === 'settings') newUrl = '/settings';
    if (newView === 'notifications') newUrl = '/notifications';
    
    window.history.pushState({ view: newView, tab, index: newIndex }, '', newUrl);

    setHistoryStack(prev => {
      const newStack = prev.slice(0, newIndex);
      newStack.push({ view: newView, tab });
      return newStack;
    });
    setHistoryIndex(newIndex);
  };

  const handleGoBack = () => {
    if (historyIndex > 0) {
      window.history.back();
    }
  };

  const handleGoForward = () => {
    if (historyIndex < historyStack.length - 1) {
      window.history.forward();
    }
  };

  const handlePushPortalState = (subState: { portalView: string; name?: string; type?: string; eventId?: string }) => {
    const newIndex = historyIndex + 1;
    const stateObj = { 
      view: 'public-portal', 
      index: newIndex,
      ...subState
    };
    
    setHistoryStack(prev => {
      const newStack = prev.slice(0, newIndex);
      newStack.push({ view: 'public-portal', portalState: subState });
      return newStack;
    });
    setHistoryIndex(newIndex);
    
    window.history.pushState(stateObj, '');
  };

  const handleSocietyClick = (name: string) => {
    const soc = societies.find(s => s.name === name);
    if (soc) {
      setGlobalSelectedSociety(soc);
    } else {
      // Fallback to old behavior if society not found in list (shouldn't happen)
      setInitialSocietyName(name);
      setPreviousView(view);
      setView('societies');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleCloseSocietyDetail = () => {
    if (previousView) {
      setView(previousView);
      setPreviousView(null);
    } else {
      setView('le-tue-gare');
    }
    setInitialSocietyName(null);
  };

  // Allow seeing the public portal (and PublicShowcase when Admin enables it) without a token
  const isPublicShowcaseEnabled = Boolean(
    getSectionConfig(appSettings, 'public_showcase').globalEnabled
  );
  const isPrivacyPolicyEnabled = Boolean(
    getSectionConfig(appSettings, 'privacy_policy').globalEnabled
  );
  const isTermsOfServiceEnabled = Boolean(
    getSectionConfig(appSettings, 'terms_of_service').globalEnabled
  );
  // Listen for in-app requests to launch TV / Kiosk mode (works cleanly inside iframes)
  useEffect(() => {
    const onOpenTv = (ev: Event) => {
      const id = (ev as CustomEvent<{ eventId?: string }>).detail?.eventId;
      if (!id) return;
      setTvConfigEventId(String(id));
    };
    const onPop = () => {
      const params = new URLSearchParams(window.location.search);
      const tvMatch = window.location.pathname.match(/^\/tv\/([^/?#]+)/i);
      if (params.get('tv') === '1' && params.get('eventId')) {
        setTvEventId(params.get('eventId'));
      } else if (tvMatch) {
        setTvEventId(decodeURIComponent(tvMatch[1]));
      } else {
        setTvEventId(null);
      }
    };
    window.addEventListener('open-tv-board', onOpenTv);
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('open-tv-board', onOpenTv);
      window.removeEventListener('popstate', onPop);
    };
  }, []);

  // Standalone Club House TV / Kiosk mode (server enforces Admin or released PRO society)
  if (tvEventId) {
    return (
      <Suspense fallback={<LoadingFallback />}>
        <TvLeaderboardView
          eventId={tvEventId}
          token={token}
          onExit={() => {
            setTvEventId(null);
            if (window.history.length > 1) {
              window.history.back();
            } else {
              window.history.replaceState({}, '', '/');
            }
          }}
        />
      </Suspense>
    );
  }

  if (!token) {
    if (!settingsLoaded) {
      return (
        <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
          <i className="fas fa-circle-notch fa-spin text-orange-600 text-3xl"></i>
        </div>
      );
    }
    if (view === 'privacy' && isPrivacyPolicyEnabled) {
      return (
        <Suspense fallback={<LoadingFallback />}>
          <PrivacyPolicyView
            policy={appSettings?.privacy_policy}
            docKind="privacy"
            theme={document.documentElement.classList.contains('light-theme') ? 'light' : 'dark'}
            onBack={() => {
              window.history.pushState({}, '', '/');
              setView('public-portal');
            }}
            backLabel={language === 'it' ? 'Torna alla home' : 'Back to home'}
          />
        </Suspense>
      );
    }
    if (view === 'terms' && isTermsOfServiceEnabled) {
      return (
        <Suspense fallback={<LoadingFallback />}>
          <PrivacyPolicyView
            policy={appSettings?.terms_of_service}
            docKind="terms"
            theme={document.documentElement.classList.contains('light-theme') ? 'light' : 'dark'}
            onBack={() => {
              window.history.pushState({}, '', '/');
              setView('public-portal');
            }}
            backLabel={language === 'it' ? 'Torna alla home' : 'Back to home'}
          />
        </Suspense>
      );
    }
    if (isPublicShowcaseEnabled) {
      return (
        <Suspense fallback={<LoadingFallback />}>
          <PublicShowcase
            isPreview={false}
            isReleaseEnabled={true}
            isPrivacyEnabled={isPrivacyPolicyEnabled}
            onOpenPrivacy={() => {
              window.history.pushState({ view: 'privacy' }, '', '/privacy');
              setView('privacy');
            }}
            isTermsEnabled={isTermsOfServiceEnabled}
            onOpenTerms={() => {
              window.history.pushState({ view: 'terms' }, '', '/termini');
              setView('terms');
            }}
            initialSection={(() => {
              const p = window.location.pathname.toLowerCase().replace(/\/$/, '');
              const h = window.location.hash.toLowerCase();
              return (
                p === '/portal' ||
                p === '/public-portal' ||
                p === '/risultati' ||
                h === '#portal' ||
                h === '#risultati' ||
                p.endsWith('/portal')
              )
                ? 'results'
                : 'home';
            })()}
            onLogin={handleLogin}
          />
          <DomainMigrationBanner />
        </Suspense>
      );
    }
    if (view !== 'public-portal') {
      return (
        <>
          <Auth
            onLogin={handleLogin}
            onGoToPortal={() => setView('public-portal')}
            isPrivacyEnabled={isPrivacyPolicyEnabled}
            onOpenPrivacy={() => {
              window.history.pushState({ view: 'privacy' }, '', '/privacy');
              setView('privacy');
            }}
            isTermsEnabled={isTermsOfServiceEnabled}
            onOpenTerms={() => {
              window.history.pushState({ view: 'terms' }, '', '/termini');
              setView('terms');
            }}
          />
          <DomainMigrationBanner />
        </>
      );
    }
  }

  if (loading && view !== 'public-portal' && view !== 'home') {
    return (
      <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950 flex flex-col items-center justify-center gap-4">
        {error ? (
          <>
            <div className="text-red-500 text-sm font-bold">{error}</div>
            <button 
              onClick={() => { setLoading(true); fetchData(); }}
              className="px-4 py-2 bg-orange-600 text-white rounded-xl text-xs font-black uppercase shadow-lg shadow-orange-600/20"
            >
              {t('retry')}
            </button>
          </>
        ) : (
          <i className="fas fa-spinner fa-spin text-4xl text-orange-600"></i>
        )}
      </div>
    );
  }

  const isAdminConsoleActive = view === 'admin' && user?.role === 'admin';
  const isSocietyConsoleActive = view === 'la-mia-societa' && user?.role === 'society';
  const isConsoleActive = isAdminConsoleActive || isSocietyConsoleActive;
  const showEmailBanner = Boolean(user && !user.email_verified && view !== 'public-portal' && view !== 'home' && !isConsoleActive);

  return (
    <div className={`min-h-screen bg-neutral-50 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100 flex flex-col overflow-x-hidden ${view === 'ai-coach' || view === 'home' || isConsoleActive ? 'pb-0' : 'pb-24 sm:pb-8'}`}>
      <ConnectionStatus pendingCount={pendingCount} isSyncing={isSyncing} onSync={syncOfflineData} />
      {view !== 'home' && !isConsoleActive && (
        <Header 
          currentView={view} 
          onNavigate={handleNavigate} 
          onLogout={handleLogout}
          user={user}
          appSettings={appSettings}
          canGoBack={historyIndex > 0}
          canGoForward={historyIndex < historyStack.length - 1}
          onGoBack={handleGoBack}
          onGoForward={handleGoForward}
          onLoginClick={() => setShowLoginModal(true)}
          onRefreshUser={fetchUserProfile}
        />
      )}

      {showEmailBanner && (
        <div className="relative z-40 mt-16 px-4 py-2 bg-orange-600 shadow-md border-b border-orange-500/30 flex flex-wrap items-center justify-center gap-2 sm:gap-3">
          <i className="fas fa-exclamation-circle text-white text-sm animate-pulse shrink-0"></i>
          <span className="text-[11px] font-bold text-white uppercase tracking-wider text-center">
            {t('email_not_verified_label')}
          </span>
          <button 
            onClick={() => {
              if (user.role === 'society') {
                handleNavigate('la-mia-societa', 'profile');
              } else {
                handleNavigate('profile');
              }
              window.dispatchEvent(new CustomEvent('clay-tracker-open-profile'));
            }}
            className="px-3 py-1 bg-white text-orange-600 rounded-lg text-[10px] font-black uppercase shadow-sm hover:bg-orange-50 transition-colors shrink-0"
          >
            {t('verify_label')}
          </button>
        </div>
      )}

      {showLoginModal && (
        <Auth 
          isModal 
          onClose={() => setShowLoginModal(false)} 
          onLogin={(token, user) => {
            handleLogin(token, user);
            setShowLoginModal(false);
          }} 
          onGoToPortal={() => {
            setView('public-portal');
            setShowLoginModal(false);
          }}
        />
      )}

      {isAdminConsoleActive ? (
        <Suspense fallback={<LoadingFallback />}>
          <AdminConsole
            user={user}
            token={token || ''}
            initialTab={initialAdminTab || 'overview'}
            initialEventViewMode={initialEventViewMode}
            competitions={competitions}
            cartridges={cartridges}
            cartridgeTypes={cartridgeTypes}
            societies={societies}
            onImport={handleImport}
            onEditCompetition={(comp) => {
              setEditingCompetition(comp || null);
              setPrefillCompetition(null);
              setIsCompetitionModalOpen(true);
            }}
            onDeleteCompetition={deleteCompetition}
            onNavigate={handleNavigate}
            onLogout={handleLogout}
            onUserUpdate={handleUserUpdate}
            appSettings={appSettings}
            onSettingsUpdate={fetchSettings}
            onRefresh={fetchData}
            onTabChange={(tab) => setInitialAdminTab(tab)}
            userRegistrations={userRegistrations}
            onParticipate={handleParticipateInEvent}
            onEditRegistration={handleEditRegistration}
            onSocietyClick={handleSocietyClick}
            onReplayTour={() => setShowTour(true)}
          />
        </Suspense>
      ) : isSocietyConsoleActive ? (
        <Suspense fallback={<LoadingFallback />}>
          <SocietyConsole
            user={user}
            token={token || ''}
            initialTab={initialAdminTab || 'overview'}
            initialEventViewMode={initialEventViewMode}
            onTabChange={(tab) => setInitialAdminTab(tab)}
            competitions={competitions}
            cartridges={cartridges}
            cartridgeTypes={cartridgeTypes}
            societies={societies}
            onImport={handleImport}
            onEditCompetition={(comp) => {
              setEditingCompetition(comp || null);
              setPrefillCompetition(null);
              setIsCompetitionModalOpen(true);
            }}
            onDeleteCompetition={deleteCompetition}
            onNavigate={handleNavigate}
            onLogout={handleLogout}
            onUserUpdate={handleUserUpdate}
            appSettings={appSettings}
            onSettingsUpdate={fetchSettings}
            onRefresh={fetchData}
            prefillTeam={prefillTeamData || undefined}
            onPrefillTeamUsed={() => setPrefillTeamData(null)}
            onReplayTour={() => setShowTour(true)}
          />
        </Suspense>
      ) : (
           <main className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 ${view === 'home' ? 'pt-0 pb-0' : showEmailBanner ? 'pt-0 pb-24 sm:pb-8' : 'pt-16 pb-24 sm:pb-8'} flex-1 w-full`}>
        <Suspense fallback={<LoadingFallback />}>
          <AnimatePresence mode="wait">
            <motion.div
              key={view}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="h-full"
            >
          {view === 'home' && (
            <HomePage 
              user={user} 
              token={token || undefined}
              onNavigate={handleNavigate}
              appSettings={appSettings}
            />
          )}
          {view === 'le-tue-gare' && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
              <LeTueGarePage 
                user={user}
                token={token || ''}
                competitions={competitions}
                events={events}
                societies={societies}
                cartridges={cartridges}
                appSettings={appSettings}
                onDeleteCompetition={deleteCompetition}
                onEditCompetition={(comp) => {
                  setEditingCompetition(comp);
                  setPrefillCompetition(null);
                  setIsCompetitionModalOpen(true);
                }}
                onUpdateCompetition={saveCompetition}
                onSocietyClick={handleSocietyClick}
                onNavigate={handleNavigate}
                onTabChange={handleLeTueGareTabChange}
                initialTab={leTueGareTab}
                loading={loading}
              />
            </div>
          )}
          
          {view === 'warehouse' && user?.role !== 'society' && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
              <Warehouse 
                user={user}
                cartridges={cartridges}
                cartridgeTypes={cartridgeTypes}
                onSave={saveCartridge}
                onDelete={deleteCartridge}
                onUpdateAll={updateAllCartridges}
                onSaveType={saveCartridgeType}
                onDeleteType={deleteCartridgeType}
              />
            </div>
          )}

          {view === 'gare' && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
              <GarePage 
                user={shooterGareUser}
                token={token || ''}
                societies={societies}
                events={events}
                userRegistrations={userRegistrations}
                onParticipate={handleParticipateInEvent}
                onCreateTeam={handleCreateTeamFromEvent}
                onEditRegistration={handleEditRegistration}
                initialEventId={initialEventId}
                onInitialEventHandled={() => setInitialEventId(null)}
                initialViewMode={initialViewMode}
                onInitialViewModeHandled={() => setInitialViewMode(null)}
                appSettings={appSettings}
                onCreateEventTrigger={gareCreateEvent}
                onToggleFAB={setHideGlobalFAB}
                onTabChange={setGareActiveTab}
                onSocietyClick={handleSocietyClick}
                onRefresh={fetchData}
              />
            </div>
          )}

          {view === 'la-mia-societa' && (user?.role === 'admin' || user?.role === 'society') && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
              <LaMiaSocietaPage 
                user={user}
                token={token || ''}
                competitions={competitions}
                cartridges={cartridges}
                cartridgeTypes={cartridgeTypes}
                societies={societies}
                onEditCompetition={(comp: any) => {
                  setEditingCompetition(comp || null);
                  setPrefillCompetition(null);
                  setIsCompetitionModalOpen(true);
                }}
                onDeleteCompetition={deleteCompetition}
                handleImport={handleImport}
                handleCloseSocietyDetail={handleCloseSocietyDetail}
                handleUserUpdate={handleUserUpdate}
                setShowTour={() => setShowTour(true)}
                appSettings={appSettings}
                fetchSettings={fetchSettings}
                initialTab={initialAdminTab as any}
                prefillTeam={prefillTeamData || undefined}
                onPrefillTeamUsed={() => setPrefillTeamData(null)}
                onToggleFAB={setHideGlobalFAB}
              />
            </div>
          )}

          {view === 'societies' && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
              <AdminPanel 
                user={user} 
                token={token || ''} 
                initialTab="societies" 
                initialSocietyName={initialSocietyName || undefined}
                onCloseSocietyDetail={handleCloseSocietyDetail}
                competitions={competitions}
                cartridges={cartridges}
                cartridgeTypes={cartridgeTypes}
                societies={societies}
                clientId=""
                onClientIdChange={() => {}}
                onImport={handleImport}
                syncStatus="idle"
                lastSync={null}
                isDriveConnected={false}
                onConnectDrive={() => {}}
                onDisconnectDrive={() => {}}
                onSaveDrive={() => {}}
                onLoadDrive={() => {}}
                appSettings={appSettings}
                hideTabs={true}
              />
            </div>
          )}

          {view === 'admin-events' && (user?.role === 'admin' || user?.role === 'society') && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
              <AdminPageView 
                user={user} 
                token={token || ''} 
                competitions={competitions}
                cartridges={cartridges}
                cartridgeTypes={cartridgeTypes}
                societies={societies}
                onEditCompetition={(comp: any) => {
                  setEditingCompetition(comp || null);
                  setPrefillCompetition(null);
                  setIsCompetitionModalOpen(true);
                }}
                onDeleteCompetition={deleteCompetition}
                handleImport={handleImport}
                handleCloseSocietyDetail={handleCloseSocietyDetail}
                handleUserUpdate={handleUserUpdate}
                setShowTour={() => setShowTour(true)}
                appSettings={appSettings}
                fetchSettings={fetchSettings}
                title={user?.role === 'society' ? t('managed_view_title') : t('managed_view')}
                icon="fa-calendar-alt"
                initialTab="event-results"
                initialEventViewMode="managed"
                kpi1={{ label: t('competitions_label'), value: competitions.length, color: '' }}
                onToggleFAB={setHideGlobalFAB}
              />
            </div>
          )}

          {view === 'admin-control' && user?.role === 'admin' && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
              <AdminPageView 
                user={user} 
                token={token || ''} 
                competitions={competitions}
                cartridges={cartridges}
                cartridgeTypes={cartridgeTypes}
                societies={societies}
                onEditCompetition={(comp: any) => {
                  setEditingCompetition(comp || null);
                  setPrefillCompetition(null);
                  setIsCompetitionModalOpen(true);
                }}
                onDeleteCompetition={deleteCompetition}
                handleImport={handleImport}
                handleCloseSocietyDetail={handleCloseSocietyDetail}
                handleUserUpdate={handleUserUpdate}
                setShowTour={() => setShowTour(true)}
                appSettings={appSettings}
                fetchSettings={fetchSettings}
                title={t('race_activation')}
                icon="fa-tasks"
                initialTab="event-control"
                kpi1={{ label: t('competitions_label'), value: competitions.length, color: '' }}
              />
            </div>
          )}

          {view === 'ai-coach' && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 h-full">
              <AICoachPage 
                user={user} 
                competitions={competitions} 
                cartridges={cartridges}
              />
            </div>
          )}

          {view === 'public-portal' && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 h-full">
              <PublicPortal
                token={token || undefined}
                user={user}
                appSettings={appSettings}
                onPushState={handlePushPortalState}
              />
            </div>
          )}

          {view === 'privacy' && (isPrivacyPolicyEnabled || user?.role === 'admin') && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-4">
              <button
                type="button"
                onClick={() => (historyIndex > 0 ? handleGoBack() : handleNavigate('home'))}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-neutral-700 dark:text-neutral-300 hover:border-orange-500/50 hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
              >
                <i className="fas fa-arrow-left text-[11px]"></i>
                <span>{language === 'it' ? 'Torna indietro' : 'Go back'}</span>
              </button>
              <PrivacyPolicyView
                policy={appSettings?.privacy_policy}
                docKind="privacy"
                theme={document.documentElement.classList.contains('light-theme') ? 'light' : 'dark'}
                isPreview={user?.role === 'admin'}
                isReleaseEnabled={isPrivacyPolicyEnabled}
                embedded={true}
              />
            </div>
          )}

          {view === 'terms' && (isTermsOfServiceEnabled || user?.role === 'admin') && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-4">
              <button
                type="button"
                onClick={() => (historyIndex > 0 ? handleGoBack() : handleNavigate('home'))}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs font-bold text-neutral-700 dark:text-neutral-300 hover:border-orange-500/50 hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
              >
                <i className="fas fa-arrow-left text-[11px]"></i>
                <span>{language === 'it' ? 'Torna indietro' : 'Go back'}</span>
              </button>
              <PrivacyPolicyView
                policy={appSettings?.terms_of_service}
                docKind="terms"
                theme={document.documentElement.classList.contains('light-theme') ? 'light' : 'dark'}
                isPreview={user?.role === 'admin'}
                isReleaseEnabled={isTermsOfServiceEnabled}
                embedded={true}
              />
            </div>
          )}

          {view === 'dashboard' && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
              <Dashboard 
                competitions={competitions} 
                userRegistrations={userRegistrations}
                societies={societies}
                events={events}
                onAddClick={() => {
                  setEditingCompetition(null);
                  setPrefillCompetition(null);
                  setIsCompetitionModalOpen(true);
                }}
                onCoachClick={() => setView('ai-coach')}
                onNavigate={handleNavigate}
                onEditRegistration={handleEditRegistration}
                user={user}
              />
            </div>
          )}

          {view === 'history' && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
              <HistoryList 
                competitions={competitions} 
                societies={societies}
                onDelete={deleteCompetition}
                onEdit={(comp) => {
                  setEditingCompetition(comp);
                  setPrefillCompetition(null);
                  setIsCompetitionModalOpen(true);
                }}
              />
            </div>
          )}

          {view === 'profile' && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
              <AdminPageView 
                user={user}
                token={token || ''}
                competitions={competitions}
                cartridges={cartridges}
                cartridgeTypes={cartridgeTypes}
                societies={societies}
                onEditCompetition={(comp: any) => {
                  setEditingCompetition(comp || null);
                  setPrefillCompetition(null);
                  setIsCompetitionModalOpen(true);
                }}
                onDeleteCompetition={deleteCompetition}
                handleImport={handleImport}
                handleCloseSocietyDetail={handleCloseSocietyDetail}
                handleUserUpdate={handleUserUpdate}
                setShowTour={() => setShowTour(true)}
                appSettings={appSettings}
                fetchSettings={fetchSettings}
                title={t('your_profile')}
                icon="fa-user-circle"
                initialTab="profile"
                onRefresh={fetchData}
              />
            </div>
          )}

          {view === 'settings' && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
              <AdminPageView 
                user={user}
                token={token || ''}
                competitions={competitions}
                cartridges={cartridges}
                cartridgeTypes={cartridgeTypes}
                societies={societies}
                onEditCompetition={(comp: any) => {
                  setEditingCompetition(comp || null);
                  setPrefillCompetition(null);
                  setIsCompetitionModalOpen(true);
                }}
                onDeleteCompetition={deleteCompetition}
                handleImport={handleImport}
                handleCloseSocietyDetail={handleCloseSocietyDetail}
                handleUserUpdate={handleUserUpdate}
                setShowTour={() => setShowTour(true)}
                appSettings={appSettings}
                fetchSettings={fetchSettings}
                title={t('settings')}
                icon="fa-cog"
                initialTab="settings"
                onRefresh={fetchData}
              />
            </div>
          )}

          {view === 'notifications' && (
            <div className="h-full">
              <NotificationsPage 
                token={token || ''} 
                userRole={user?.role} 
              />
            </div>
          )}
            </motion.div>
          </AnimatePresence>
        </Suspense>
      </main>
      )}

      {(isCompetitionModalOpen || view === 'new') && user && (
        <Suspense fallback={null}>
          <CompetitionForm 
            currentUser={user}
            onSubmit={saveCompetition} 
            isSaving={isSavingComp}
            onCancel={() => {
              setIsCompetitionModalOpen(false);
              if (view === 'new') {
                setView(previousView || 'le-tue-gare');
                setPreviousView(null);
              }
              setEditingCompetition(null);
              setPrefillCompetition(null);
            }}
            initialData={editingCompetition || undefined}
            prefillData={prefillCompetition || undefined}
            availableCartridges={cartridges}
            cartridgeTypes={cartridgeTypes}
            onNavigateToWarehouse={() => {
              setIsCompetitionModalOpen(false);
              setEditingCompetition(null);
              setPrefillCompetition(null);
              handleNavigate('warehouse');
            }}
            societies={societies}
            knownLocations={Array.from(new Set(competitions.map(c => c.location).filter(Boolean)))}
          />
        </Suspense>
      )}

      {/* Floating Add Button - Only on Dashboard/History/Le tue gare and not while modal is open */}
      <ExpandingFAB 
        show={!hideGlobalFAB && !isAdminConsoleActive && !isCompetitionModalOpen && view !== 'new' && (
          view === 'dashboard' || 
          (view === 'le-tue-gare' && leTueGareTab === 'history') || 
          (view === 'gare' && gareActiveTab === 'le-tue-gare' && user?.role === 'society') ||
          (view === 'gare' && gareActiveTab === 'gestione' && user?.role === 'society')
        )}
        label={view === 'gare' && (gareActiveTab === 'gestione' || gareActiveTab === 'le-tue-gare') ? t('new_event') : t('new_competition')}
        isClose={false}
        onClick={() => { 
          if (view === 'gare') {
            if (user?.role === 'society' && (gareActiveTab === 'gestione' || gareActiveTab === 'le-tue-gare')) {
              setGareCreateEvent(prev => prev + 1);
            } else {
              setEditingCompetition(null);
              setPrefillCompetition(null);
              setIsCompetitionModalOpen(true);
            }
          } else {
            setEditingCompetition(null);
            setPrefillCompetition(null);
            setIsCompetitionModalOpen(true);
          }
        }}
      />

      {/* Footer */}
      {view !== 'ai-coach' && view !== 'home' && !isConsoleActive && (
        <footer className="w-full py-6 mt-auto border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950">
          <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left">
            <p className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
              {t('copyright_notice').replace('{year}', new Date().getFullYear().toString())}
            </p>
            {((isPrivacyPolicyEnabled || user?.role === 'admin') || (isTermsOfServiceEnabled || user?.role === 'admin')) && (
              <div className="flex items-center justify-center gap-4 text-[11px] font-semibold">
                {(isPrivacyPolicyEnabled || user?.role === 'admin') && (
                  <button
                    type="button"
                    onClick={() => handleNavigate('privacy')}
                    className={`transition-colors ${view === 'privacy' ? 'text-orange-600 dark:text-orange-400' : 'text-neutral-600 dark:text-neutral-400 hover:text-orange-600 dark:hover:text-orange-400'}`}
                  >
                    Privacy Policy
                  </button>
                )}
                {(isTermsOfServiceEnabled || user?.role === 'admin') && (
                  <button
                    type="button"
                    onClick={() => handleNavigate('terms')}
                    className={`transition-colors ${view === 'terms' ? 'text-orange-600 dark:text-orange-400' : 'text-neutral-600 dark:text-neutral-400 hover:text-orange-600 dark:hover:text-orange-400'}`}
                  >
                    {language === 'it' ? "Termini d'uso" : 'Terms of Service'}
                  </button>
                )}
              </div>
            )}
          </div>
        </footer>
      )}

      <ConfirmModal 
        isOpen={confirmConfig.isOpen}
        title={confirmConfig.title}
        message={confirmConfig.message}
        onConfirm={confirmConfig.onConfirm}
        onCancel={() => setConfirmConfig(prev => ({ ...prev, isOpen: false }))}
        confirmText={confirmConfig.confirmText}
        variant={confirmConfig.variant}
        showCancel={confirmConfig.showCancel}
      />

      <Toast 
        isOpen={toastConfig.isOpen}
        message={toastConfig.message}
        type={toastConfig.type}
        onClose={() => setToastConfig(prev => ({ ...prev, isOpen: false }))}
      />

      <InstallPrompt />
      {showTour && user && (
        <OnboardingTour role={user.role} user={user} onClose={handleCloseTour} />
      )}
      
      {/* Bottom Navigation for Mobile */}
      {user && view !== 'home' && (
        <BottomNavigation 
          currentView={view} 
          currentTab={initialAdminTab}
          onNavigate={handleNavigate} 
          user={user}
          appSettings={appSettings}
        />
      )}
      
      <UpdateNotification />
      <DomainMigrationBanner />

      <Suspense fallback={null}>
        {globalSelectedSociety && (
          <SocietyDetailModal 
            society={globalSelectedSociety}
            onClose={() => setGlobalSelectedSociety(null)}
            currentUser={user}
          />
        )}
        
        {editingRegistration && (
          <EventRegistrationModal 
            key={`edit-${editingRegistration.id}`}
            event={events.find(e => e.id === editingRegistration.event_id) || { id: editingRegistration.event_id, name: editingRegistration.event_name } as any}
            user={user}
            initialData={editingRegistration}
            onClose={() => setEditingRegistration(null)}
            onSuccess={handleRegistrationSuccess}
          />
        )}

        {tvConfigEventId && (
          <TvConfigModal
            eventId={tvConfigEventId}
            token={token}
            onClose={() => setTvConfigEventId(null)}
          />
        )}
      </Suspense>
    </div>
  );
};

export default App;
