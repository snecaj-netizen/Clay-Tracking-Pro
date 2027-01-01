import React, { useState } from 'react';
import EventsManager from './EventsManager';
import { useLanguage } from '../contexts/LanguageContext';
import { hasSectionAccess } from '../lib/sectionAccess';

interface UserEventsProps {
  user: any;
  token?: string;
  societies: any[];
  onParticipate: (eventId: string, isRegistered: boolean) => void;
  onCreateTeam: (eventId: string) => void;
  initialEventId: string | null;
  onInitialEventHandled: () => void;
  appSettings: any;
  onRefresh?: () => void;
}

export const UserEvents: React.FC<UserEventsProps> = ({
  user, token, societies, onParticipate, onCreateTeam, initialEventId, onInitialEventHandled, appSettings, onRefresh
}) => {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<'list' | 'registration' | 'results'>('list');
  const [viewModeProp, setViewModeProp] = useState<'list' | 'registration' | 'results' | 'calendar'>('list');

  const handleTabChange = (tab: 'list' | 'registration' | 'results') => {
    setActiveTab(tab);
    setViewModeProp(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const hasCalendarAccess = hasSectionAccess(appSettings, 'gare_calendario', user);
  const hasRegistrationAccess = hasSectionAccess(appSettings, 'gare_iscrizione', user);
  const hasResultsAccess = hasSectionAccess(appSettings, 'gare_risultati', user);

  return (
    <div className="space-y-4">
      {/* Sticky Header Section for Gare */}
      <div className="sticky top-[var(--header-top)] z-30 bg-[#ffffff]/95 dark:bg-neutral-950/95 backdrop-blur-xl -mx-4 px-4 py-2 sm:py-3 space-y-2 sm:space-y-3 border-b border-neutral-200 dark:border-neutral-800 transition-colors">
        <div className="flex items-center justify-between">
          <h2 className="text-lg sm:text-xl font-bold text-neutral-900 dark:text-[#ffffff] flex items-center gap-2">
            <i className="fas fa-calendar-alt text-[#c2410c] dark:text-[#fb923c]"></i>
            {t('events')}
          </h2>
          <div className="flex items-center gap-2">
            {activeTab === 'list' && (
              <div className="flex bg-neutral-100 dark:bg-neutral-900 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800 shrink-0">
                <button 
                  onClick={() => setViewModeProp('list')} 
                  className={`flex items-center justify-center w-9 sm:w-auto sm:px-3 h-8 sm:h-9 rounded-lg transition-colors ${viewModeProp === 'list' ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-[#c2410c] dark:hover:text-[#fb923c]'}`}
                  title={t('list_label')}
                >
                  <i className="fas fa-list text-sm"></i>
                  <span className="text-xs font-bold hidden sm:inline ml-2">{t('list_label')}</span>
                </button>
                <button 
                  onClick={() => setViewModeProp('calendar')} 
                  className={`flex items-center justify-center w-9 sm:w-auto sm:px-3 h-8 sm:h-9 rounded-lg transition-colors ${viewModeProp === 'calendar' ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-[#c2410c] dark:hover:text-[#fb923c]'}`}
                  title={t('calendar_label')}
                >
                  <i className="fas fa-calendar-alt text-sm"></i>
                  <span className="text-xs font-bold hidden sm:inline ml-2">{t('calendar_label')}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex bg-neutral-100 dark:bg-neutral-900 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-x-auto no-scrollbar scroll-shadows">
          {hasCalendarAccess && (
            <button 
              onClick={() => handleTabChange('list')} 
              className={`flex-1 min-w-[100px] py-2 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${activeTab === 'list' ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
            >
              {t('events_tab_upper')}
            </button>
          )}
          {hasRegistrationAccess && (
            <button 
              onClick={() => handleTabChange('registration')} 
              className={`flex-1 min-w-[100px] py-2 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${activeTab === 'registration' ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
            >
              {t('register_to_events_upper')}
            </button>
          )}
          {hasResultsAccess && (
            <button 
              onClick={() => handleTabChange('results')} 
              className={`flex-1 min-w-[100px] py-2 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${activeTab === 'results' ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
            >
              {t('events_results_upper')}
            </button>
          )}
        </div>
      </div>

      <div className="pt-2">
        <EventsManager 
          user={user} 
          token={token || ''} 
          societies={societies} 
          onParticipate={(event) => onParticipate(event.id, false)}
          onCreateTeam={(event) => onCreateTeam(event.id)}
          initialEventId={initialEventId}
          onInitialEventHandled={onInitialEventHandled}
          initialViewMode={viewModeProp as any}
          onInitialViewModeHandled={() => {}}
          hideViewSwitcher={true}
          appSettings={appSettings}
          filterRegistrationOpen={activeTab === 'registration'}
          onRefresh={onRefresh}
        />
      </div>
    </div>
  );
};

export default UserEvents;
