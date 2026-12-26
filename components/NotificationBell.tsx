import { useState, useEffect, useRef } from 'react';
import { useUI } from '../contexts/UIContext';
import { useLanguage } from '../contexts/LanguageContext';

const urlBase64ToUint8Array = (base64String: string) => {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding)
    .replace(/\-/g, '+')
    .replace(/_/g, '/');

  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
};

interface NotificationBellProps {
  token: string;
  onToggle?: (isOpen: boolean) => void;
  buttonClassName?: string;
  onOpenNotifications?: () => void;
}

export default function NotificationBell({ token, onToggle, buttonClassName, onOpenNotifications }: NotificationBellProps) {
  const { triggerConfirm, triggerToast } = useUI();
  const { t } = useLanguage();
  const [notifications, setNotifications] = useState<any[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>(
    'Notification' in window ? Notification.permission : 'default'
  );
  const [globalNotificationEnabled, setGlobalNotificationEnabled] = useState(true);
  const dropdownRef = useRef<HTMLDivElement>(null);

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
        if (showDropdown) {
          setShowDropdown(false);
          onToggle?.(false);
        }
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    fetchNotifications();
    checkSubscription();
    fetchNotificationSettings();
  }, [token]);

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

  const fetchNotifications = async () => {
    try {
      const res = await fetch('/api/notifications', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setNotifications(data);
      }
    } catch (err) {
      if (!isTransientNetworkError(err)) {
        console.error('Error fetching notifications:', err);
      }
    }
  };

  const fetchNotificationSettings = async () => {
    try {
      const res = await fetch('/api/notification-settings', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setGlobalNotificationEnabled(data.global_enabled);
      }
    } catch (err) {
      if (!isTransientNetworkError(err)) {
        console.error('Error fetching settings:', err);
      }
    }
  };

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
      } else {
        throw new Error('Failed to update');
      }
    } catch {
      triggerToast(t('settings_save_error'), 'error');
    }
  };

  const checkSubscription = async () => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    try {
      const registration = await navigator.serviceWorker.register('/sw.js');
      const subscription = await registration.pushManager.getSubscription();
      setIsSubscribed(!!subscription);
    } catch (err) {
      console.error('Error checking push subscription:', err);
    }
  };

  const subscribeUser = async () => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      alert('Il tuo browser non supporta le notifiche push.');
      return;
    }

    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== 'granted') {
        alert('Permesso per le notifiche negato.');
        return;
      }

      const res = await fetch('/api/vapidPublicKey');
      if (!res.ok) throw new Error('Impossibile ottenere la VAPID key');
      const { publicKey } = await res.json();

      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey)
      });

      await fetch('/api/subscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(subscription)
      });

      setIsSubscribed(true);
      alert('Notifiche attivate con successo!');
    } catch (err) {
      console.error('Error subscribing to push:', err);
      alert('Errore durante l\'attivazione delle notifiche.');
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

  const handleNotificationClick = async (notif: any) => {
    if (!notif.read) {
      await markAsRead(notif.id);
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
        (navigator as any).setAppBadge(unreadCount).catch((err: any) => {
          console.error('Error setting app badge:', err);
        });
      } else {
        (navigator as any).clearAppBadge().catch((err: any) => {
          console.error('Error clearing app badge:', err);
        });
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
          }
          setShowDropdown(nextState);
          onToggle?.(nextState);
        }}
        className={buttonClassName || `w-10 h-10 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center transition-all relative ${showDropdown ? 'text-orange-500 border-orange-500/50' : 'text-slate-400 hover:text-orange-500 hover:border-orange-500/50'}`}
        aria-label={t('notifications_label') || 'Notifiche'}
        title={t('notifications_label') || 'Notifiche'}
      >
        <i className="fas fa-bell"></i>
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 bg-orange-600 rounded-full text-[9px] font-black text-white flex items-center justify-center">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {showDropdown && (
        <div className="fixed top-[72px] left-4 right-4 sm:absolute sm:top-full sm:right-0 sm:left-auto sm:mt-2 sm:w-80 sm:max-w-sm bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden z-[1200] origin-top-right">
          <div className="p-4 border-b border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-black text-white uppercase tracking-tight">Notifiche</h3>
            
            <div className="flex items-center gap-3">
              {!isSubscribed && permission !== 'granted' && permission !== 'denied' && (
                <button 
                  onClick={subscribeUser}
                  className="text-[10px] font-black text-orange-500 uppercase tracking-widest hover:text-orange-400"
                >
                  Attiva Push
                </button>
              )}

              <button
                onClick={() => {
                  triggerConfirm(
                    t('confirm_toggle_notifications_title'),
                    t('confirm_toggle_notifications_message'),
                    toggleNotifications,
                    t('confirm_btn'),
                    'primary'
                  )
                }}
                className={`w-10 h-5 rounded-full relative transition-all duration-300 ${globalNotificationEnabled ? 'bg-emerald-600' : 'bg-slate-700'}`}
              >
                <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all duration-300 shadow-sm ${globalNotificationEnabled ? 'left-5.5' : 'left-0.5'}`}></div>
              </button>
            </div>
          </div>
          
          <div className="max-h-[60vh] sm:max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="p-6 text-center text-slate-500 text-xs">
                Nessuna notifica
              </div>
            ) : (
              notifications.map(notif => (
                <div 
                  key={notif.id} 
                  onClick={() => handleNotificationClick(notif)}
                  className={`p-4 border-b border-slate-800/50 cursor-pointer transition-colors ${notif.read ? 'opacity-50 hover:bg-slate-800/30' : 'bg-slate-800/20 hover:bg-slate-800/50'}`}
                >
                  <div className="flex justify-between items-start mb-1">
                    <h4 className="text-xs font-bold text-white">{notif.title}</h4>
                    {!notif.read && <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0 mt-1"></span>}
                  </div>
                  <p className="text-[10px] text-slate-400 leading-relaxed">{notif.body}</p>
                  <p className="text-[8px] text-slate-500 mt-2 uppercase tracking-widest">
                    {new Date(notif.created_at).toLocaleDateString()}
                  </p>
                </div>
              ))
            )}
          </div>
          
          <div className="p-2 border-t border-slate-800 bg-slate-900/50">
            <button 
              onClick={handleViewAll}
              className="w-full py-2 text-center text-[10px] font-black text-orange-500 uppercase tracking-widest hover:text-orange-400 hover:bg-slate-800/50 rounded-lg transition-colors"
            >
              Vedi tutte le notifiche
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

