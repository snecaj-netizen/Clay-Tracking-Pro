import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';

const InstallPrompt: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);

  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    // Detect iOS
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as any).MSStream;
    setIsIOS(ios);

    // Detect if already in standalone mode
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (window.navigator as any).standalone;
    setIsStandalone(standalone);

    const handleBeforeInstallPrompt = (e: any) => {
      // Prevent the mini-infobar from appearing on mobile
      e.preventDefault();
      // Stash the event so it can be triggered later.
      setDeferredPrompt(e);
      
      // Check if user has already dismissed it in this session
      const isDismissed = sessionStorage.getItem('install_prompt_dismissed');
      if (!isDismissed && !standalone) {
        // Delay showing the prompt to make it feel more natural
        setTimeout(() => setIsVisible(true), 3000);
      }
    };

    // For iOS, we show the prompt manually since beforeinstallprompt isn't supported
    if (ios && !standalone) {
      const isDismissed = sessionStorage.getItem('install_prompt_dismissed');
      if (!isDismissed) {
        setTimeout(() => setIsVisible(true), 4000);
      }
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    // Check if the app is already installed
    window.addEventListener('appinstalled', () => {
      setDeferredPrompt(null);
      setIsVisible(false);
      console.log('PWA was installed');
    });

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallClick = async () => {
    if (isIOS) {
      // For iOS, we just show instructions (the UI already does this by showing the prompt)
      // But we can add a specific alert or just let the UI guide them
      return;
    }

    if (!deferredPrompt) return;

    // Show the install prompt
    deferredPrompt.prompt();

    // Wait for the user to respond to the prompt
    const { outcome } = await deferredPrompt.userChoice;
    console.log(`User response to the install prompt: ${outcome}`);

    // We've used the prompt, and can't use it again, throw it away
    setDeferredPrompt(null);
    setIsVisible(false);
  };

  const handleDismiss = () => {
    setIsVisible(false);
    sessionStorage.setItem('install_prompt_dismissed', 'true');
  };

  if (isStandalone) return null;

  return (
    <AnimatePresence>
      {isVisible && (deferredPrompt || isIOS) && (
        <motion.div
          initial={{ opacity: 0, y: 50, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 50, scale: 0.9 }}
          className="fixed bottom-28 left-4 right-4 md:left-auto md:right-8 md:bottom-8 md:w-96 z-[100]"
        >
          <div className="bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 shadow-2xl flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl overflow-hidden flex-shrink-0 border border-neutral-200 dark:border-neutral-800">
              <img 
                src="/icon.svg" 
                alt="Clay Performance" 
                className="w-full h-full object-cover"
              />
            </div>
            
            <div className="flex-1 min-w-0">
              <h4 className="text-sm font-extrabold text-neutral-900 dark:text-[#ffffff] tracking-tight">
                {isIOS ? 'Installa come App' : "Scarica l'App"}
              </h4>
              <div className="text-[11px] text-neutral-600 dark:text-neutral-300 font-medium leading-tight mt-1">
                {isIOS 
                  ? (
                    <div className="space-y-2">
                      <p>Per usare l&apos;app a tutto schermo e ricevere notifiche:</p>
                      {showSteps ? (
                        <div className="bg-neutral-100 dark:bg-neutral-900 p-2 rounded-xl space-y-1.5 border border-neutral-200 dark:border-neutral-800">
                          <div className="flex items-start gap-2">
                            <span className="w-4 h-4 rounded-full bg-orange-600 text-[#ffffff] flex items-center justify-center text-[8px] font-bold shrink-0 mt-0.5">1</span>
                            <span>Tocca il tasto <i className="fas fa-share-square text-[#c2410c] dark:text-[#fb923c]"></i> (Condividi) in basso.</span>
                          </div>
                          <div className="flex items-start gap-2">
                            <span className="w-4 h-4 rounded-full bg-orange-600 text-[#ffffff] flex items-center justify-center text-[8px] font-bold shrink-0 mt-0.5">2</span>
                            <span>Scorri e seleziona <span className="text-neutral-900 dark:text-[#ffffff] font-bold">&quot;Aggiungi alla schermata Home&quot;</span>.</span>
                          </div>
                          <div className="flex items-start gap-2">
                            <span className="w-4 h-4 rounded-full bg-orange-600 text-[#ffffff] flex items-center justify-center text-[8px] font-bold shrink-0 mt-0.5">3</span>
                            <span>Tocca <span className="text-neutral-900 dark:text-[#ffffff] font-bold">&quot;Aggiungi&quot;</span> in alto a destra.</span>
                          </div>
                        </div>
                      ) : (
                        <button 
                          onClick={() => setShowSteps(true)}
                          className="text-[#c2410c] dark:text-[#fb923c] font-bold underline underline-offset-2 hover:opacity-80 transition-opacity"
                        >
                          Scopri come fare (3 semplici passi)
                        </button>
                      )}
                    </div>
                  )
                  : "Aggiungi Clay Performance al tuo telefono per aprirla in un attimo, ricevere notifiche e usarla come una vera applicazione."
                }
              </div>
            </div>

            <div className="flex flex-col gap-1.5 shrink-0">
              {!isIOS && (
                <button
                  onClick={handleInstallClick}
                  className="px-3.5 py-2 bg-orange-600 hover:bg-orange-700 text-[#ffffff] text-[10px] font-bold uppercase rounded-xl transition-colors"
                >
                  Installa
                </button>
              )}
              <button
                onClick={handleDismiss}
                className="text-[10px] text-neutral-500 dark:text-neutral-400 font-bold uppercase hover:text-neutral-800 dark:hover:text-neutral-200 transition-colors text-center"
              >
                {isIOS ? 'Chiudi' : 'Dopo'}
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default InstallPrompt;
