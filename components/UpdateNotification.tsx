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

    const cleanup = async () => {
      try {
        if ('serviceWorker' in navigator) {
          const registrations = await navigator.serviceWorker.getRegistrations();
          await Promise.allSettled(registrations.map((r) => r.update()));
        }
      } catch (error) {
        console.error('Errore rimozione Service Worker:', error);
      }

      try {
        if ('caches' in window) {
          const cacheNames = await caches.keys();
          await Promise.allSettled(cacheNames.map((name) => caches.delete(name)));
        }
      } catch (error) {
        console.error('Errore pulizia cache:', error);
      }

      try {
        sessionStorage.clear();
      } catch {
        // Ignore storage errors
      }
    };

    // Never allow hanging SW/CacheStorage promises to block the page reload
    await Promise.race([
      cleanup(),
      new Promise<void>((resolve) => setTimeout(resolve, 700)),
    ]);

    try {
      const url = new URL(window.location.href);
      url.searchParams.set('v', Date.now().toString());
      window.location.replace(url.toString());
    } catch {
      window.location.reload();
    }

    setTimeout(() => {
      try {
        window.location.reload();
      } catch {
        // Ignore
      }
    }, 300);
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
          <div className="bg-[#0f172a] border border-orange-500/40 rounded-2xl p-5 shadow-2xl shadow-orange-950/40 backdrop-blur-xl relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-orange-500/5 blur-3xl rounded-full -mr-16 -mt-16 pointer-events-none" />
            
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-full bg-orange-500/10 border border-orange-500/20 flex items-center justify-center text-orange-500 shrink-0 shadow-inner">
                <svg className="w-5 h-5 animate-spin" style={{ animationDuration: '6s' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" />
                </svg>
              </div>
              
              <div className="flex-1 min-w-0">
                <h4 className="text-[#ffffff] font-bold text-sm tracking-tight mb-1">Nuova Versione Disponibile</h4>
                
                {updateInfo?.hasMajorUpdate && updateInfo.changeDescription ? (
                  <>
                    <p className="text-slate-300 text-xs leading-relaxed mb-2">
                      Nuove funzionalità e miglioramenti importanti:
                    </p>
                    <ul className="space-y-1 mb-4 text-[11px] text-slate-300">
                      <li className="flex items-start gap-1.5">
                        <span className="text-orange-400 font-bold">•</span>
                        <span>{updateInfo.changeDescription}</span>
                      </li>
                    </ul>
                  </>
                ) : (
                  <p className="text-slate-300 text-xs leading-relaxed mb-4">
                    Sono stati fatti dei miglioramenti generali di stabilità, velocità e prestazioni.
                  </p>
                )}
                
                <div className="flex gap-2.5">
                  <button 
                    type="button"
                    onClick={handleUpdate}
                    disabled={isUpdating}
                    className="flex-1 bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-xs font-bold py-2.5 px-4 rounded-xl transition duration-150 transform hover:scale-[1.02] active:scale-[0.98] shadow-lg shadow-orange-600/20 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-70"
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
                    className="px-3.5 bg-slate-800 hover:bg-slate-700 text-[#cbd5e1] text-xs font-medium py-2.5 rounded-xl transition duration-150 border border-slate-700/50 hover:text-[#ffffff] disabled:opacity-50"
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
