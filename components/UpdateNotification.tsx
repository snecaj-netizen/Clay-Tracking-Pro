import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';

interface UpdateData {
  bootId: string;
  buildHash: string;
  hasMajorUpdate?: boolean;
  changeDescription?: string;
}

const UpdateNotification: React.FC = () => {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateData | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const runningVersion = useRef<{ bootId: string; buildHash: string } | null>(null);

  const checkForUpdates = async () => {
    try {
      const response = await fetch(`/api/app-version?t=${Date.now()}`, { 
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0'
        }
      });
      if (!response.ok) return;
      
      const data: UpdateData = await response.json();
      if (!data || !data.bootId) return;
      
      if (!runningVersion.current) {
        runningVersion.current = {
          bootId: data.bootId,
          buildHash: data.buildHash
        };
      } else {
        if (
          runningVersion.current.bootId !== data.bootId ||
          runningVersion.current.buildHash !== data.buildHash
        ) {
          setUpdateInfo(data);
          setUpdateAvailable(true);
        }
      }
    } catch (error) {
      if (error instanceof Error && error.message !== 'Failed to fetch') {
        console.error('Errore durante il controllo degli aggiornamenti:', error);
      }
    }
  };

  useEffect(() => {
    checkForUpdates();
    const interval = setInterval(checkForUpdates, 60000);
    
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdates();
      }
    };
    
    const handleOnline = () => {
      checkForUpdates();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  const handleUpdate = async () => {
    if (isUpdating) return;
    setIsUpdating(true);

    const activateWaitingWorker = async (reg: ServiceWorkerRegistration) => {
      if (reg.waiting) {
        try {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        } catch {
          // Ignore
        }
      }

      const candidate = reg.installing || reg.waiting;
      if (!candidate) return;

      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 2500);
        const onStateChange = () => {
          if (candidate.state === 'installed' && reg.waiting) {
            try {
              reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            } catch {
              // Ignore
            }
          }
          if (candidate.state === 'activated' || candidate.state === 'redundant') {
            window.clearTimeout(timer);
            candidate.removeEventListener('statechange', onStateChange);
            resolve();
          }
        };
        candidate.addEventListener('statechange', onStateChange);
      });
    };

    const cleanup = async () => {
      // 1. Delete all CacheStorage entries (Workbox / runtime caches)
      try {
        if ('caches' in window) {
          const cacheNames = await caches.keys();
          await Promise.allSettled(cacheNames.map((name) => caches.delete(name)));
        }
      } catch (error) {
        console.error('Errore pulizia cache:', error);
      }

      // 2. Update Service Worker without unregistering (preserves Push subscription!)
      try {
        if ('serviceWorker' in navigator) {
          const registrations = await navigator.serviceWorker.getRegistrations();
          await Promise.allSettled(
            registrations.map(async (r) => {
              await r.update();
              await activateWaitingWorker(r);
            })
          );
        }
      } catch (error) {
        console.error('Errore aggiornamento Service Worker:', error);
      }

      // 3. Force HTTP disk cache revalidation for HTML (equivalent to Ctrl+F5)
      try {
        const currentPath = window.location.pathname || '/';
        await Promise.allSettled([
          fetch(`${currentPath}${window.location.search || ''}`, {
            cache: 'reload',
            credentials: 'same-origin',
            headers: {
              'Cache-Control': 'no-cache, no-store, must-revalidate',
              Pragma: 'no-cache',
            },
          }),
          currentPath !== '/'
            ? fetch('/', {
                cache: 'reload',
                credentials: 'same-origin',
                headers: {
                  'Cache-Control': 'no-cache, no-store, must-revalidate',
                  Pragma: 'no-cache',
                },
              })
            : Promise.resolve(),
        ]);
      } catch {
        // Ignore network errors and still proceed with reload
      }

      try {
        sessionStorage.clear();
      } catch {
        // Ignore storage errors
      }
    };

    // Never allow a slow network / hanging SW promise to trap the user forever
    await Promise.race([
      cleanup(),
      new Promise<void>((resolve) => setTimeout(resolve, 4000)),
    ]);

    try {
      const url = new URL(window.location.href);
      url.searchParams.set('v', Date.now().toString());
      window.location.replace(url.toString());
    } catch {
      window.location.reload();
    }
  };

  return (
    <AnimatePresence>
      {updateAvailable && (
        <motion.div 
          initial={{ y: 50, scale: 0.95, opacity: 0 }}
          animate={{ y: 0, scale: 1, opacity: 1 }}
          exit={{ y: 50, scale: 0.95, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 350, damping: 25 }}
          className="fixed bottom-24 left-4 right-4 sm:left-auto sm:right-8 sm:w-96 z-[10000]"
        >
          <div className="bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-2xl relative overflow-hidden">
            <div className="flex items-start gap-4 relative">
              <div className="w-11 h-11 rounded-xl bg-orange-600/10 border border-orange-500/25 flex items-center justify-center text-[#c2410c] dark:text-[#fb923c] shrink-0">
                <svg className="w-5 h-5 animate-spin" style={{ animationDuration: '6s' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" />
                </svg>
              </div>
              
              <div className="flex-1 min-w-0">
                <h4 className="text-neutral-900 dark:text-[#ffffff] font-bold text-sm tracking-tight mb-1">
                  Nuova Versione Disponibile
                </h4>
                
                {updateInfo?.hasMajorUpdate && updateInfo.changeDescription ? (
                  <>
                    <p className="text-neutral-600 dark:text-neutral-300 text-xs leading-relaxed mb-2">
                      Nuove funzionalità e miglioramenti importanti:
                    </p>
                    <ul className="space-y-1 mb-4 text-[11px] text-neutral-600 dark:text-neutral-300">
                      <li className="flex items-start gap-1.5">
                        <span className="text-[#c2410c] dark:text-[#fb923c] font-bold">•</span>
                        <span>{updateInfo.changeDescription}</span>
                      </li>
                    </ul>
                  </>
                ) : (
                  <p className="text-neutral-600 dark:text-neutral-300 text-xs leading-relaxed mb-4">
                    Sono stati fatti dei miglioramenti generali di stabilità, velocità e prestazioni.
                  </p>
                )}
                
                <div className="flex gap-2">
                  <button 
                    type="button"
                    onClick={handleUpdate}
                    disabled={isUpdating}
                    className="flex-1 bg-orange-600 hover:bg-orange-700 text-[#ffffff] text-xs font-bold py-2.5 px-4 rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-70"
                  >
                    <span>{isUpdating ? 'Aggiornamento...' : 'Aggiorna Ora'}</span>
                    {!isUpdating && (
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                      </svg>
                    )}
                  </button>
                  <button 
                    type="button"
                    onClick={() => setUpdateAvailable(false)}
                    disabled={isUpdating}
                    className="px-3.5 bg-neutral-100 dark:bg-neutral-900 hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-800 text-xs font-semibold py-2.5 rounded-xl transition-colors disabled:opacity-50"
                  >
                    Dopo
                  </button>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default UpdateNotification;
