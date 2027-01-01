import React, { useState, useEffect } from 'react';

const NEW_DOMAIN_URL = 'https://www.clayperformance.it';
const DISMISS_KEY = 'clay_migration_banner_dismissed_v1';

const isLegacyRailwayHost = (): boolean => {
  if (typeof window === 'undefined') return false;
  const host = String(window.location.hostname || '').toLowerCase();
  return host.endsWith('.railway.app') || host.endsWith('.up.railway.app');
};

const DomainMigrationBanner: React.FC = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!isLegacyRailwayHost()) return;
    try {
      if (sessionStorage.getItem(DISMISS_KEY) === '1') return;
    } catch {
      // ignore storage errors
    }
    setVisible(true);
  }, []);

  if (!visible) return null;

  const targetUrl = (() => {
    try {
      return `${NEW_DOMAIN_URL}${window.location.pathname}${window.location.search}${window.location.hash}`;
    } catch {
      return NEW_DOMAIN_URL;
    }
  })();

  const handleDismiss = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore
    }
    setVisible(false);
  };

  return (
    <div className="fixed bottom-4 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-md z-[120] bg-[#ffffff] dark:bg-neutral-900 border border-orange-500/60 text-neutral-900 dark:text-[#ffffff] rounded-2xl shadow-2xl p-4">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-orange-600/15 text-[#c2410c] dark:text-orange-400 flex items-center justify-center shrink-0">
          <i className="fas fa-arrow-up-right-from-square"></i>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-black uppercase tracking-wider text-[#c2410c] dark:text-orange-400">
            Nuovo indirizzo ufficiale
          </p>
          <p className="text-xs text-neutral-600 dark:text-neutral-300 mt-1 leading-relaxed">
            Clay Performance ora è online su <strong>www.clayperformance.it</strong>. Apri il nuovo link e salva la nuova icona nella schermata Home.
          </p>
          <div className="flex items-center gap-2 mt-3">
            <a
              href={targetUrl}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-[11px] font-black uppercase tracking-wider transition-colors"
            >
              <i className="fas fa-globe"></i>
              Vai al nuovo sito
            </a>
            <button
              type="button"
              onClick={handleDismiss}
              className="px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 text-[11px] font-bold uppercase tracking-wider transition-colors"
            >
              Chiudi
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DomainMigrationBanner;
