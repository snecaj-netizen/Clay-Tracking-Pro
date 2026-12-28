import React, { useEffect, useState, useCallback } from 'react';
import {
  fetchPushStatus,
  subscribeToPush,
  unsubscribeFromPush,
  sendTestPush,
  syncExistingPushSubscription,
  PushStatusSnapshot,
} from '../lib/pushNotifications';
import { useUI } from '../contexts/UIContext';

interface PushNotificationCardProps {
  token: string;
  globalEnabled?: boolean;
  compact?: boolean;
  onStatusChange?: (subscribed: boolean) => void;
}

export default function PushNotificationCard({
  token,
  globalEnabled = true,
  compact = false,
  onStatusChange,
}: PushNotificationCardProps) {
  const { triggerToast } = useUI();
  const [status, setStatus] = useState<PushStatusSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [subscribing, setSubscribing] = useState(false);
  const [testing, setTesting] = useState(false);
  const [showDevices, setShowDevices] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const snap = await fetchPushStatus(token);
      setStatus(snap);
      onStatusChange?.(snap.isSubscribedLocally);
    } finally {
      setLoading(false);
    }
  }, [token, onStatusChange]);

  useEffect(() => {
    loadStatus();
    if (token) {
      syncExistingPushSubscription(token).then((synced) => {
        if (synced) loadStatus();
      });
    }
    const handleUpdated = () => {
      loadStatus();
    };
    window.addEventListener('clay-push-status-updated', handleUpdated);
    return () => window.removeEventListener('clay-push-status-updated', handleUpdated);
  }, [loadStatus, token]);

  const handleEnablePush = async () => {
    setSubscribing(true);
    try {
      const res = await subscribeToPush(token);
      if (res.ok) {
        triggerToast('Notifiche Push attivate su questo dispositivo!', 'success');
        await loadStatus();
        window.dispatchEvent(new CustomEvent('clay-push-status-updated'));
      } else {
        if (res.needsIOSHomeScreen) {
          setShowIOSGuide(true);
        }
        triggerToast(res.error || 'Impossibile attivare le notifiche push.', res.needsIOSHomeScreen ? 'info' : 'error');
      }
    } finally {
      setSubscribing(false);
    }
  };

  const handleDisablePush = async () => {
    setSubscribing(true);
    try {
      await unsubscribeFromPush(token);
      triggerToast('Notifiche Push disattivate su questo dispositivo.', 'info');
      await loadStatus();
      window.dispatchEvent(new CustomEvent('clay-push-status-updated'));
    } finally {
      setSubscribing(false);
    }
  };

  const handleTestPush = async () => {
    setTesting(true);
    try {
      const res = await sendTestPush(token);
      triggerToast(res.message, res.ok ? 'success' : 'error');
      await loadStatus();
    } finally {
      setTesting(false);
    }
  };

  const handleDeleteDevice = async (deviceId: number) => {
    try {
      const headers: Record<string, string> = {};
      if (token && token !== 'session') headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch(`/api/push/devices/${deviceId}`, {
        method: 'DELETE',
        headers,
      });
      if (res.ok) {
        triggerToast('Dispositivo rimosso.', 'info');
        await loadStatus();
      }
    } catch {
      triggerToast('Errore durante la rimozione del dispositivo.', 'error');
    }
  };

  const caps = status?.capabilities;
  const isSubscribed = Boolean(status?.isSubscribedLocally);
  const serverDevices = status?.serverDevices || [];
  const needsIOSHomeScreen = Boolean(caps?.needsIOSHomeScreen);
  const permissionDenied = caps?.permission === 'denied';
  const unsupported = Boolean(caps && !caps.isSupported && !needsIOSHomeScreen);

  const badgeTone = needsIOSHomeScreen
    ? 'bg-sky-500/15 border-sky-500/35 text-sky-400'
    : permissionDenied
      ? 'bg-red-500/15 border-red-500/35 text-red-400'
      : isSubscribed && globalEnabled
        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
        : isSubscribed && !globalEnabled
          ? 'bg-amber-500/15 border-amber-500/35 text-amber-400'
          : 'bg-orange-500/15 border-orange-500/35 text-orange-400';

  const statusText = loading
    ? 'Verifica stato...'
    : needsIOSHomeScreen
      ? 'Richiede installazione su Home (iOS)'
      : unsupported
        ? 'Push non supportate su questo browser'
        : permissionDenied
          ? 'Bloccate dalle impostazioni browser'
          : isSubscribed && globalEnabled
            ? 'Attive su questo dispositivo'
            : isSubscribed && !globalEnabled
              ? 'Dispositivo pronto (Notifiche account disattive)'
              : caps?.permission === 'granted'
                ? 'Permesso OK — Registrazione da completare'
                : 'Da attivare su questo dispositivo';

  return (
    <div
      className={`rounded-2xl border border-slate-800 bg-slate-900 ${
        compact ? 'p-4' : 'p-4 sm:p-5'
      } space-y-3.5 transition-all`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
              isSubscribed && globalEnabled
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                : needsIOSHomeScreen
                  ? 'bg-sky-500/15 border-sky-500/30 text-sky-400'
                  : permissionDenied
                    ? 'bg-red-500/15 border-red-500/30 text-red-400'
                    : 'bg-orange-500/15 border-orange-500/30 text-orange-400'
            }`}
          >
            <i
              className={`fas ${
                needsIOSHomeScreen
                  ? 'fa-mobile-screen-button'
                  : isSubscribed
                    ? 'fa-bell'
                    : permissionDenied
                      ? 'fa-bell-slash'
                      : 'fa-paper-plane'
              } text-sm`}
            ></i>
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-black text-white tracking-tight">
                Notifiche Push Dispositivo
              </h4>
              <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border text-[10px] font-bold ${badgeTone}`}>
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isSubscribed && globalEnabled
                      ? 'bg-emerald-400'
                      : needsIOSHomeScreen
                        ? 'bg-sky-400'
                        : permissionDenied
                          ? 'bg-red-400'
                          : 'bg-orange-400 animate-pulse'
                  }`}
                ></span>
                {statusText}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
              {caps?.deviceLabel && (
                <span className="inline-flex items-center gap-1">
                  <i className="fas fa-laptop-mobile text-[10px] text-slate-500"></i>
                  <span>{caps.deviceLabel}</span>
                </span>
              )}
              {serverDevices.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowDevices((v) => !v)}
                  className="inline-flex items-center gap-1 text-orange-400 hover:text-orange-300 font-semibold transition-colors"
                >
                  <i className="fas fa-devices text-[10px]"></i>
                  <span>
                    {serverDevices.length} dispositiv{serverDevices.length === 1 ? 'o collegato' : 'i collegati'}
                  </span>
                  <i className={`fas fa-chevron-${showDevices ? 'up' : 'down'} text-[9px]`}></i>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!needsIOSHomeScreen && !unsupported && !permissionDenied && !isSubscribed && (
            <button
              type="button"
              onClick={handleEnablePush}
              disabled={subscribing || loading}
              className="px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider transition-all shadow-lg shadow-orange-600/20 flex items-center gap-2 active:scale-95"
            >
              <i className={`fas ${subscribing ? 'fa-spinner fa-spin' : 'fa-bell'}`}></i>
              <span>{caps?.permission === 'granted' ? 'Ripristina Push' : 'Attiva Push'}</span>
            </button>
          )}

          {isSubscribed && (
            <>
              <button
                type="button"
                onClick={handleTestPush}
                disabled={testing || loading}
                className="px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold transition-all flex items-center gap-1.5 disabled:opacity-50 active:scale-95"
              >
                <i className={`fas ${testing ? 'fa-spinner fa-spin' : 'fa-vial'}`}></i>
                <span>Invia Test</span>
              </button>
              <button
                type="button"
                onClick={handleDisablePush}
                disabled={subscribing || loading}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-bold transition-all disabled:opacity-50"
                title="Disattiva le notifiche push su questo browser/dispositivo"
              >
                Disattiva
              </button>
            </>
          )}

          {!isSubscribed && serverDevices.length > 0 && (
            <button
              type="button"
              onClick={handleTestPush}
              disabled={testing || loading}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition-all flex items-center gap-1.5 disabled:opacity-50"
            >
              <i className={`fas ${testing ? 'fa-spinner fa-spin' : 'fa-vial text-orange-400'}`}></i>
              <span>Test altri dispositivi</span>
            </button>
          )}

          {needsIOSHomeScreen && (
            <button
              type="button"
              onClick={() => setShowIOSGuide((v) => !v)}
              className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition-all flex items-center gap-1.5"
            >
              <i className="fas fa-circle-info"></i>
              <span>{showIOSGuide ? 'Nascondi guida' : 'Come attivare su iOS'}</span>
            </button>
          )}
        </div>
      </div>

      {/* iOS Safari Browser Guide (Push on iOS/iPadOS requires Home Screen standalone PWA) */}
      {(needsIOSHomeScreen && (showIOSGuide || !compact)) && (
        <div className="bg-sky-950/60 border border-sky-500/35 rounded-xl p-3.5 space-y-2 text-xs text-sky-100">
          <div className="font-black text-sky-200 flex items-center gap-2">
            <i className="fab fa-apple text-sm"></i>
            <span>Come ricevere notifiche Push su iPhone e iPad</span>
          </div>
          <p className="text-[11px] leading-relaxed text-sky-100/90">
            Su iPhone e iPad le notifiche Push funzionano solo quando apri Clay Performance dall&apos;icona sulla <strong>Schermata Home</strong> (non dalla scheda di Safari):
          </p>
          <ol className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] pt-0.5">
            <li className="bg-slate-900/80 border border-slate-800 rounded-lg p-2 flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-sky-600 text-white font-black text-[10px] flex items-center justify-center shrink-0">1</span>
              <span>Tocca <strong>Condividi</strong> (<i className="fas fa-share-from-square text-sky-400"></i>) in Safari</span>
            </li>
            <li className="bg-slate-900/80 border border-slate-800 rounded-lg p-2 flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-sky-600 text-white font-black text-[10px] flex items-center justify-center shrink-0">2</span>
              <span>Tocca <strong>Aggiungi alla schermata Home</strong></span>
            </li>
            <li className="bg-slate-900/80 border border-slate-800 rounded-lg p-2 flex items-center gap-2">
              <span className="w-5 h-5 rounded-full bg-sky-600 text-white font-black text-[10px] flex items-center justify-center shrink-0">3</span>
              <span>Apri dall&apos;icona Home e premi <strong>Attiva Push</strong></span>
            </li>
          </ol>
        </div>
      )}

      {/* Browser Permission Blocked Tip */}
      {permissionDenied && (
        <div className="bg-red-950/40 border border-red-500/35 rounded-xl p-3 text-[11px] text-red-200 flex items-start gap-2.5">
          <i className="fas fa-triangle-exclamation text-red-400 mt-0.5 shrink-0"></i>
          <span>
            Le notifiche per Clay Performance sono state bloccate nel browser. Apri le impostazioni del sito (icona lucchetto accanto all&apos;indirizzo) o le Impostazioni del telefono → App/Browser → Notifiche e imposta su <strong>Consenti</strong>, poi ricarica l&apos;app.
          </span>
        </div>
      )}

      {/* Connected Devices List */}
      {showDevices && serverDevices.length > 0 && (
        <div className="pt-2 border-t border-slate-800 space-y-2">
          <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">
            Dispositivi collegati al tuo account
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {serverDevices.map((dev) => {
              const isCurrent = status?.localEndpoint && dev.endpoint === status.localEndpoint;
              return (
                <div
                  key={dev.id}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${
                    isCurrent
                      ? 'bg-emerald-950/30 border-emerald-500/35'
                      : 'bg-slate-950/70 border-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate flex items-center gap-1.5">
                      <span>{dev.device_label || 'Dispositivo Registrato'}</span>
                      {isCurrent && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-black uppercase">
                          Questo
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Aggiornato: {new Date(dev.updated_at || dev.created_at).toLocaleDateString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteDevice(dev.id)}
                    className="w-7 h-7 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-950/40 flex items-center justify-center transition-colors shrink-0"
                    title="Rimuovi questo dispositivo"
                  >
                    <i className="fas fa-trash-alt text-[10px]"></i>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
