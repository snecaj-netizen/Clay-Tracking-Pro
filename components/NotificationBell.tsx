import { useState, useEffect, useRef, useCallback } from 'react';
import { useUI } from '../contexts/UIContext';
import { useLanguage } from '../contexts/LanguageContext';
import {
  fetchPushStatus,
  subscribeToPush,
  sendTestPush,
  syncExistingPushSubscription,
  PushCapabilities,
} from '../lib/pushNotifications';

interface NotificationBellProps {
  token: string;
  onToggle?: (isOpen: boolean) => void;
  buttonClassName?: string;
  onOpenNotifications?: () => void;
}

const formatRelativeTime = (dateInput: string) => {
  const date = new Date(dateInput);
  if (isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Adesso';
  if (diffMin < 60) return `${diffMin} min fa`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} h fa`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Ieri';
  if (diffDays < 7) return `${diffDays} gg fa`;
  return date.toLocaleDateString('it-IT', { day: '2-digit', month: 'short' });
};

const getNotificationMeta = (notif: any) => {
  const text = `${notif?.title || ''} ${notif?.url || ''}`.toLowerCase();
  if (text.includes('sfid') || text.includes('challenge')) {
    return {
      icon: 'fa-swords',
      fallbackIcon: 'fa-bolt',
      bg: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
    };
  }
  if (text.includes('risultat') || text.includes('classifica') || text.includes('podio') || text.includes('hall')) {
    return {
      icon: 'fa-trophy',
      fallbackIcon: 'fa-trophy',
      bg: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
    };
  }
  if (text.includes('gara') || text.includes('iscriz') || text.includes('/events') || text.includes('/gare')) {
    return {
      icon: 'fa-calendar-check',
      fallbackIcon: 'fa-calendar-check',
      bg: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30',
    };
  }
  if (text.includes('broadcast') || text.includes('comunicaz') || text.includes('admin')) {
    return {
      icon: 'fa-bullhorn',
      fallbackIcon: 'fa-bullhorn',
      bg: 'bg-orange-500/15 text-[#c2410c] dark:text-[#fb923c] border-orange-500/30',
    };
  }
  return {
    icon: 'fa-bell',
    fallbackIcon: 'fa-bell',
    bg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
  };
};

export default function NotificationBell({ token, onToggle, buttonClassName, onOpenNotifications }: NotificationBellProps) {
  const { triggerConfirm, triggerToast } = useUI();
  const { t } = useLanguage();
  const [notifications, setNotifications] = useState<any[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [caps, setCaps] = useState<PushCapabilities | null>(null);
  const [subscribing, setSubscribing] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [globalNotificationEnabled, setGlobalNotificationEnabled] = useState(true);
  const [showIOSTip, setShowIOSTip] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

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

  const fetchNotifications = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/notifications', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setNotifications(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      if (!isTransientNetworkError(err)) {
        console.error('Error fetching notifications:', err);
      }
    }
  }, [token]);

  const fetchNotificationSettings = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/notification-settings', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setGlobalNotificationEnabled(data.global_enabled !== false);
      }
    } catch (err) {
      if (!isTransientNetworkError(err)) {
        console.error('Error fetching settings:', err);
      }
    }
  }, [token]);

  const refreshPushState = useCallback(async () => {
    const snap = await fetchPushStatus(token);
    setCaps(snap.capabilities);
    setIsSubscribed(snap.isSubscribedLocally);
  }, [token]);

  useEffect(() => {
    const handleCloseAllMenus = () => {
      setShowDropdown(false);
      onToggle?.(false);
    };

    window.addEventListener('clay-tracker-close-menus', handleCloseAllMenus);
    return () => {
      window.removeEventListener('clay-tracker-close-menus', handleCloseAllMenus);
    };
  }, [onToggle]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowDropdown((prev) => {
          if (prev) onToggle?.(false);
          return false;
        });
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [onToggle]);

  useEffect(() => {
    if (!token) return;
    fetchNotifications();
    fetchNotificationSettings();
    refreshPushState();
    syncExistingPushSubscription(token).then((synced) => {
      if (synced) refreshPushState();
    });

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchNotifications();
      }
    }, 45000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchNotifications();
        refreshPushState();
      }
    };

    const handlePushStatusUpdated = () => {
      refreshPushState();
      fetchNotifications();
      fetchNotificationSettings();
    };

    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'CLAY_PUSH_RECEIVED') {
        fetchNotifications();
      } else if (event.data?.type === 'CLAY_PUSH_SUBSCRIPTION_CHANGED') {
        syncExistingPushSubscription(token).then(() => refreshPushState());
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('clay-push-status-updated', handlePushStatusUpdated);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('clay-push-status-updated', handlePushStatusUpdated);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [token, fetchNotifications, fetchNotificationSettings, refreshPushState]);

  const toggleNotifications = async () => {
    const newStatus = !globalNotificationEnabled;
    try {
      const res = await fetch('/api/notification-settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ global_enabled: newStatus, muted_entities: [] })
      });
      if (res.ok) {
        setGlobalNotificationEnabled(newStatus);
        triggerToast(t('settings_saved_success'), 'success');
        window.dispatchEvent(new CustomEvent('clay-push-status-updated'));
      } else {
        throw new Error('Failed to update');
      }
    } catch {
      triggerToast(t('settings_save_error'), 'error');
    }
  };

  const subscribeUser = async () => {
    setSubscribing(true);
    try {
      const res = await subscribeToPush(token);
      if (res.ok) {
        setIsSubscribed(true);
        triggerToast('Notifiche Push attivate su questo dispositivo!', 'success');
        await refreshPushState();
        window.dispatchEvent(new CustomEvent('clay-push-status-updated'));
      } else {
        if (res.needsIOSHomeScreen) {
          setShowIOSTip(true);
        }
        triggerToast(res.error || 'Errore attivazione push.', res.needsIOSHomeScreen ? 'info' : 'error');
      }
    } finally {
      setSubscribing(false);
    }
  };

  const handleQuickTestPush = async () => {
    setTestingPush(true);
    try {
      const res = await sendTestPush(token);
      triggerToast(res.message, res.ok ? 'success' : 'error');
    } finally {
      setTestingPush(false);
    }
  };

  const markAsRead = async (id: number) => {
    try {
      const res = await fetch(`/api/notifications/${id}/read`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
      }
    } catch (err) {
      if (!isTransientNetworkError(err)) {
        console.error('Error marking notification as read:', err);
      }
    }
  };

  const markAllAsRead = async () => {
    if (markingAll) return;
    setMarkingAll(true);
    try {
      const res = await fetch('/api/notifications/read-all', {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        setNotifications(prev => prev.map(n => ({ ...n, read: true })));
        triggerToast('Tutte le notifiche segnate come lette', 'success');
      }
    } catch {
      triggerToast('Errore aggiornamento notifiche', 'error');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleNotificationClick = async (notif: any) => {
    if (!notif.read) {
      markAsRead(notif.id);
    }

    const targetUrl = notif.url || '/notifications';
    if (targetUrl.startsWith('/')) {
      window.history.pushState({}, '', targetUrl);
      window.dispatchEvent(new PopStateEvent('popstate'));
      setShowDropdown(false);
      onToggle?.(false);
    } else {
      window.location.href = targetUrl;
    }
  };

  const handleViewAll = () => {
    if (onOpenNotifications) {
      onOpenNotifications();
    } else {
      window.history.pushState({}, '', '/notifications');
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
    setShowDropdown(false);
    onToggle?.(false);
  };

  const unreadCount = notifications.filter(n => !n.read).length;

  useEffect(() => {
    if ('setAppBadge' in navigator) {
      if (unreadCount > 0) {
        (navigator as any).setAppBadge(unreadCount).catch(() => {});
      } else {
        (navigator as any).clearAppBadge().catch(() => {});
      }
    }
  }, [unreadCount]);

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => {
          const nextState = !showDropdown;
          if (nextState) {
            window.dispatchEvent(new CustomEvent('clay-tracker-close-menus'));
            fetchNotifications();
            refreshPushState();
          }
          setShowDropdown(nextState);
          onToggle?.(nextState);
        }}
        className={buttonClassName || `w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 flex items-center justify-center transition-colors relative ${showDropdown ? 'text-[#c2410c] dark:text-[#fb923c] border-orange-500/50' : 'text-neutral-600 dark:text-neutral-300 hover:text-[#c2410c] dark:hover:text-[#fb923c] hover:border-orange-500/50'}`}
        aria-label={t('notifications_label') || 'Notifiche'}
        title={t('notifications_label') || 'Notifiche'}
      >
        <i className="fas fa-bell"></i>
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 bg-orange-600 rounded-full text-[9px] font-black text-[#ffffff] flex items-center justify-center shadow-sm ring-2 ring-[#ffffff] dark:ring-neutral-950">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {showDropdown && (
        <div className="fixed top-[68px] left-3 right-3 sm:absolute sm:top-full sm:right-0 sm:left-auto sm:mt-2 sm:w-96 bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-xl overflow-hidden z-[1200] origin-top-right animate-in fade-in slide-in-from-top-2 duration-150">
          {/* Header */}
          <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2 bg-neutral-50 dark:bg-neutral-900/60">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-orange-600/15 border border-orange-500/30 text-[#c2410c] dark:text-[#fb923c] flex items-center justify-center shrink-0 text-xs">
                <i className="fas fa-bell"></i>
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight leading-none flex items-center gap-1.5">
                  <span>Notifiche</span>
                  {unreadCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-orange-600 text-[#ffffff] text-[9px] font-black leading-none">
                      {unreadCount}
                    </span>
                  )}
                </h3>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllAsRead}
                  disabled={markingAll}
                  className="text-[10px] font-bold text-neutral-600 dark:text-neutral-300 hover:text-[#c2410c] dark:hover:text-[#fb923c] transition-colors flex items-center gap-1"
                  title="Segna tutte come lette"
                >
                  <i className={`fas ${markingAll ? 'fa-spinner fa-spin' : 'fa-check-double'} text-[10px]`}></i>
                  <span className="hidden xs:inline">Lette tutte</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  triggerConfirm(
                    t('confirm_toggle_notifications_title'),
                    t('confirm_toggle_notifications_message'),
                    toggleNotifications,
                    t('confirm_btn'),
                    'primary'
                  );
                }}
                title={globalNotificationEnabled ? 'Notifiche account attive (clicca per disattivare)' : 'Notifiche account disattive (clicca per attivare)'}
                className={`w-9 h-5 rounded-full relative transition-all duration-300 ${globalNotificationEnabled ? 'bg-emerald-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}
              >
                <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-[#ffffff] transition-all duration-300 shadow-sm ${globalNotificationEnabled ? 'left-[18px]' : 'left-0.5'}`}></div>
              </button>
            </div>
          </div>

          {/* Device Push Status Bar */}
          <div className="px-3.5 py-2.5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-100/70 dark:bg-neutral-900/70 flex items-center justify-between gap-2 text-[11px]">
            {caps?.needsIOSHomeScreen ? (
              <div className="flex-1 flex items-center justify-between gap-2">
                <span className="text-sky-700 dark:text-sky-300 font-semibold flex items-center gap-1.5">
                  <i className="fab fa-apple text-xs"></i>
                  <span>Aggiungi a Home per Push</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowIOSTip((v) => !v)}
                  className="px-2 py-1 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-700 dark:text-sky-200 font-bold text-[10px]"
                >
                  {showIOSTip ? 'Chiudi' : 'Guida'}
                </button>
              </div>
            ) : caps?.permission === 'denied' ? (
              <span className="text-red-600 dark:text-red-400 font-semibold flex items-center gap-1.5">
                <i className="fas fa-bell-slash text-[11px]"></i>
                <span>Push bloccate nelle impostazioni del browser</span>
              </span>
            ) : isSubscribed ? (
              <div className="flex-1 flex items-center justify-between gap-2">
                <span className="text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                  <span>Push attive su questo dispositivo</span>
                </span>
                <button
                  type="button"
                  onClick={handleQuickTestPush}
                  disabled={testingPush}
                  className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-700 dark:text-emerald-200 font-bold text-[10px] transition-colors flex items-center gap-1"
                >
                  <i className={`fas ${testingPush ? 'fa-spinner fa-spin' : 'fa-paper-plane'} text-[9px]`}></i>
                  <span>Test</span>
                </button>
              </div>
            ) : caps?.isSupported ? (
              <div className="flex-1 flex items-center justify-between gap-2">
                <span className="text-amber-700 dark:text-amber-300 font-semibold flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
                  <span>{caps.permission === 'granted' ? 'Push da sincronizzare' : 'Push disattivate qui'}</span>
                </span>
                <button
                  type="button"
                  onClick={subscribeUser}
                  disabled={subscribing}
                  className="px-2.5 py-1 rounded-lg bg-orange-600 hover:bg-orange-700 text-[#ffffff] font-bold text-[10px] uppercase tracking-wider transition-colors flex items-center gap-1"
                >
                  <i className={`fas ${subscribing ? 'fa-spinner fa-spin' : 'fa-bell'} text-[9px]`}></i>
                  <span>{caps.permission === 'granted' ? 'Ripristina' : 'Attiva Push'}</span>
                </button>
              </div>
            ) : (
              <span className="text-neutral-500 dark:text-neutral-400 font-medium flex items-center gap-1.5">
                <i className="fas fa-circle-info text-[11px]"></i>
                <span>Solo notifiche in-app su questo browser</span>
              </span>
            )}
          </div>

          {showIOSTip && caps?.needsIOSHomeScreen && (
            <div className="px-3.5 py-2.5 bg-sky-50 dark:bg-sky-950/60 border-b border-sky-200 dark:border-sky-500/30 text-[11px] text-sky-900 dark:text-sky-100 leading-relaxed">
              Su iPhone/iPad tocca <strong>Condividi</strong> (<i className="fas fa-share-from-square text-sky-600 dark:text-sky-400"></i>) → <strong>Aggiungi alla schermata Home</strong>, poi apri l&apos;app dall&apos;icona e premi <strong>Attiva Push</strong>.
            </div>
          )}

          {/* Notifications List */}
          <div className="max-h-[56vh] sm:max-h-80 overflow-y-auto divide-y divide-neutral-200 dark:divide-neutral-800">
            {notifications.length === 0 ? (
              <div className="py-10 px-6 text-center space-y-2">
                <div className="w-11 h-11 rounded-2xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-neutral-400 flex items-center justify-center mx-auto">
                  <i className="fas fa-bell-slash text-base"></i>
                </div>
                <p className="text-xs font-bold text-neutral-700 dark:text-neutral-300">Nessuna notifica recente</p>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Qui vedrai gare, risultati, sfide e comunicazioni importanti.
                </p>
              </div>
            ) : (
              notifications.slice(0, 15).map((notif) => {
                const meta = getNotificationMeta(notif);
                return (
                  <div
                    key={notif.id}
                    onClick={() => handleNotificationClick(notif)}
                    className={`px-3.5 py-3 cursor-pointer transition-colors flex items-start gap-3 ${
                      notif.read
                        ? 'opacity-75 hover:bg-neutral-100 dark:hover:bg-neutral-900'
                        : 'bg-orange-600/[0.06] hover:bg-neutral-100 dark:hover:bg-neutral-900'
                    }`}
                  >
                    <div className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 text-xs ${meta.bg}`}>
                      <i className={`fas ${meta.fallbackIcon}`}></i>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className={`text-xs leading-snug ${notif.read ? 'font-semibold text-neutral-700 dark:text-neutral-200' : 'font-bold text-neutral-900 dark:text-[#ffffff]'}`}>
                          {notif.title}
                        </h4>
                        {!notif.read && (
                          <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0 mt-1.5"></span>
                        )}
                      </div>
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed line-clamp-2 mt-0.5">
                        {notif.body}
                      </p>
                      <div className="flex items-center justify-between mt-1.5 text-[10px] text-neutral-500 dark:text-neutral-400 font-semibold">
                        <span>{formatRelativeTime(notif.created_at)}</span>
                        {notif.url && (
                          <span className="text-[#c2410c] dark:text-[#fb923c] font-bold flex items-center gap-1">
                            <span>Apri</span>
                            <i className="fas fa-arrow-right text-[8px]"></i>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className="p-2.5 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/60">
            <button
              type="button"
              onClick={handleViewAll}
              className="w-full py-2 text-center text-[11px] font-bold text-[#c2410c] dark:text-[#fb923c] uppercase tracking-wider hover:bg-orange-600/10 rounded-xl transition-colors flex items-center justify-center gap-1.5"
            >
              <span>Centro Notifiche &amp; Impostazioni</span>
              <i className="fas fa-arrow-right text-[10px]"></i>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
