export type PushPermissionState = NotificationPermission | 'unsupported';

export interface PushCapabilities {
  isSupported: boolean;
  isIOS: boolean;
  isStandalone: boolean;
  needsIOSHomeScreen: boolean;
  permission: PushPermissionState;
  isSecureContext: boolean;
  deviceLabel: string;
}

export interface ServerPushDevice {
  id: number;
  device_label: string | null;
  endpoint_preview: string;
  endpoint: string;
  created_at: string;
  updated_at: string;
}

export interface PushStatusSnapshot {
  capabilities: PushCapabilities;
  isSubscribedLocally: boolean;
  localEndpoint: string | null;
  serverDevices: ServerPushDevice[];
  vapidConfigured: boolean;
}

export const urlBase64ToUint8Array = (base64String: string): Uint8Array => {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
};

export const detectDeviceLabel = (): string => {
  if (typeof navigator === 'undefined') return 'Dispositivo';
  const ua = navigator.userAgent || '';
  const isIPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;

  let os = 'Desktop';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua) || isIPadOS) os = 'iPad';
  else if (/Android/i.test(ua)) os = /Mobile/i.test(ua) ? 'Android Phone' : 'Android Tablet';
  else if (/Macintosh/i.test(ua)) os = 'Mac';
  else if (/Windows/i.test(ua)) os = 'Windows PC';
  else if (/Linux/i.test(ua)) os = 'Linux PC';

  let browser = 'Browser';
  if (/Edg/i.test(ua)) browser = 'Edge';
  else if (/OPR|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome|CriOS/i.test(ua)) browser = 'Chrome';
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/Safari/i.test(ua)) browser = 'Safari';

  const standalone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches || (window.navigator as any).standalone === true);

  return `${os} • ${browser}${standalone ? ' (App)' : ''}`;
};

export const getPushCapabilities = (): PushCapabilities => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isSupported: false,
      isIOS: false,
      isStandalone: false,
      needsIOSHomeScreen: false,
      permission: 'unsupported',
      isSecureContext: false,
      deviceLabel: 'Dispositivo',
    };
  }

  const ua = navigator.userAgent || '';
  const isIPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const isIOS = /iPad|iPhone|iPod/i.test(ua) || isIPadOS;
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as any).standalone === true;

  const hasPushApi = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const needsIOSHomeScreen = isIOS && !isStandalone;
  const permission: PushPermissionState = 'Notification' in window ? Notification.permission : 'unsupported';

  return {
    isSupported: hasPushApi && !needsIOSHomeScreen,
    isIOS,
    isStandalone,
    needsIOSHomeScreen,
    permission,
    isSecureContext: Boolean(window.isSecureContext),
    deviceLabel: detectDeviceLabel(),
  };
};

export const ensurePushServiceWorker = async (): Promise<ServiceWorkerRegistration | null> => {
  if (!('serviceWorker' in navigator)) return null;
  try {
    let reg = await navigator.serviceWorker.getRegistration('/');
    if (!reg) {
      reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    }
    const readyPromise = navigator.serviceWorker.ready;
    const timeoutPromise = new Promise<ServiceWorkerRegistration | null>((resolve) =>
      setTimeout(() => resolve(reg || null), 4000)
    );
    const activeReg = await Promise.race([readyPromise, timeoutPromise]);
    return activeReg || reg;
  } catch (err) {
    console.warn('Service worker registration warning:', err);
    return null;
  }
};

export const fetchPushStatus = async (token: string): Promise<PushStatusSnapshot> => {
  const capabilities = getPushCapabilities();
  let isSubscribedLocally = false;
  let localEndpoint: string | null = null;
  let serverDevices: ServerPushDevice[] = [];
  let vapidConfigured = true;

  if (capabilities.isSupported) {
    try {
      const reg = await ensurePushServiceWorker();
      if (reg?.pushManager) {
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          isSubscribedLocally = true;
          localEndpoint = sub.endpoint;
        }
      }
    } catch {
      // Ignore local lookup issues
    }
  }

  if (token) {
    try {
      const headers: Record<string, string> = {};
      if (token !== 'session') headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch('/api/push/status', { headers });
      if (res.ok) {
        const data = await res.json();
        serverDevices = Array.isArray(data.devices) ? data.devices : [];
        vapidConfigured = data.vapidConfigured !== false;
      }
    } catch {
      // Ignore transient network errors
    }
  }

  return {
    capabilities,
    isSubscribedLocally,
    localEndpoint,
    serverDevices,
    vapidConfigured,
  };
};

export const syncExistingPushSubscription = async (token: string): Promise<boolean> => {
  const caps = getPushCapabilities();
  if (!token || !caps.isSupported || caps.permission !== 'granted') return false;
  try {
    const reg = await ensurePushServiceWorker();
    if (!reg?.pushManager) return false;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return false;

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token !== 'session') headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch('/api/subscribe', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        subscription: sub.toJSON(),
        device_label: caps.deviceLabel,
        user_agent: navigator.userAgent,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
};

export const subscribeToPush = async (
  token: string
): Promise<{ ok: boolean; error?: string; needsIOSHomeScreen?: boolean; denied?: boolean }> => {
  const caps = getPushCapabilities();

  if (caps.needsIOSHomeScreen) {
    return {
      ok: false,
      needsIOSHomeScreen: true,
      error: 'Su iPhone e iPad devi prima salvare Clay Performance nella schermata Home (Condividi → Aggiungi a Home) e poi aprirla da lì.',
    };
  }

  if (!caps.isSupported) {
    return {
      ok: false,
      error: 'Questo browser o dispositivo non supporta le notifiche Push Web.',
    };
  }

  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      return {
        ok: false,
        denied: perm === 'denied',
        error:
          perm === 'denied'
            ? 'Permesso bloccato dal browser. Abilita le notifiche per questo sito dalle impostazioni del browser/telefono.'
            : 'Permesso per le notifiche non concesso.',
      };
    }

    const vapidRes = await fetch('/api/vapidPublicKey', { cache: 'no-store' });
    if (!vapidRes.ok) {
      return { ok: false, error: 'Chiavi server notifiche non disponibili. Riprova tra poco.' };
    }
    const { publicKey } = await vapidRes.json();
    const applicationServerKey = urlBase64ToUint8Array(publicKey);

    const reg = await ensurePushServiceWorker();
    if (!reg || !reg.pushManager) {
      return { ok: false, error: 'Service Worker non attivo. Ricarica la pagina e riprova.' };
    }

    // Re-create subscription cleanly if an old/stale one exists (e.g., mismatched VAPID key)
    let subscription = await reg.pushManager.getSubscription();
    if (subscription) {
      try {
        await subscription.unsubscribe();
      } catch {
        // Ignore unsubscribe failures
      }
    }

    subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationServerKey as unknown as BufferSource,
    });

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token && token !== 'session') headers['Authorization'] = `Bearer ${token}`;

    const saveRes = await fetch('/api/subscribe', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        subscription: subscription.toJSON(),
        device_label: caps.deviceLabel,
        user_agent: navigator.userAgent,
      }),
    });

    if (!saveRes.ok) {
      return { ok: false, error: 'Impossibile salvare la registrazione push sul server.' };
    }

    return { ok: true };
  } catch (err: any) {
    console.error('Push subscription error:', err);
    return {
      ok: false,
      error: err?.message || 'Errore imprevisto durante l’attivazione delle notifiche push.',
    };
  }
};

export const unsubscribeFromPush = async (token: string): Promise<boolean> => {
  try {
    const reg = await ensurePushServiceWorker();
    const sub = await reg?.pushManager?.getSubscription();
    const endpoint = sub?.endpoint;
    if (sub) {
      await sub.unsubscribe();
    }
    if (token && endpoint) {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token !== 'session') headers['Authorization'] = `Bearer ${token}`;
      await fetch('/api/unsubscribe', {
        method: 'POST',
        headers,
        body: JSON.stringify({ endpoint }),
      });
    }
    return true;
  } catch {
    return false;
  }
};

export const sendTestPush = async (
  token: string
): Promise<{ ok: boolean; message: string }> => {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token && token !== 'session') headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch('/api/push/test', {
      method: 'POST',
      headers,
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      return { ok: true, message: data.message || 'Notifica di test inviata!' };
    }
    return { ok: false, message: data.error || data.message || 'Invio test non riuscito.' };
  } catch {
    return { ok: false, message: 'Errore di rete durante il test push.' };
  }
};
