import React, { useState, useEffect, useMemo } from 'react';
import { SocietyEvent } from '../types';
import { Search, Calendar, MapPin, CheckCircle2, XCircle, Loader2, Settings2 } from 'lucide-react';
import { useUI } from '../contexts/UIContext';
import { useLanguage } from '../contexts/LanguageContext';
import EventCodeBadge from './EventCodeBadge';

interface EventControlManagerProps {
  token: string;
  hideHeader?: boolean;
}

export const EventControlManager: React.FC<EventControlManagerProps> = ({ token, hideHeader = false }) => {
  const { triggerToast, triggerConfirm } = useUI();
  const { t, language } = useLanguage();
  const [events, setEvents] = useState<SocietyEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'activated' | 'to_activate'>('all');
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const fetchEvents = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/events', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setEvents(data);
      }
    } catch (err) {
      console.error('Error fetching events:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEvents();
  }, [token]);

  const handleToggleManagement = async (eventId: string, currentStatus: boolean) => {
    if (togglingId) return;

    const performToggle = async () => {
      console.log(`Starting toggle for event ${eventId}, current status: ${currentStatus}`);
      setTogglingId(eventId);
      
      const timeoutId = setTimeout(() => {
        console.warn(`Toggle operation for event ${eventId} timed out after 15s`);
        setTogglingId(prev => prev === eventId ? null : prev);
      }, 15000);

      try {
        const res = await fetch(`/api/admin/events/${eventId}/toggle-management`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ enabled: !currentStatus })
        });

        if (res.ok) {
          const updatedEvent = await res.json();
          setEvents(prev => prev.map(ev => 
            ev.id === eventId ? { ...ev, is_management_enabled: updatedEvent.is_management_enabled } : ev
          ));
          triggerToast?.(t('event_management_toggled_success').replace('{{status}}', updatedEvent.is_management_enabled ? t('activated') : t('deactivated')), 'success');
        } else {
          let errorMsg = t('operation_error');
          try {
            const err = await res.json();
            errorMsg = err.error || errorMsg;
          } catch {
            if (res.status === 403) errorMsg = t('validate_permission_error');
          }
          console.error(`Toggle error for ${eventId}:`, errorMsg);
          triggerToast?.(errorMsg, 'error');
        }
      } catch (err) {
        console.error(`Network error toggling management for ${eventId}:`, err);
        triggerToast?.(t('connection_error'), 'error');
      } finally {
        clearTimeout(timeoutId);
        setTogglingId(null);
      }
    };

    if (!currentStatus) {
      if (triggerConfirm) {
        triggerConfirm(
          t('activate_management_title'),
          t('activate_management_confirm'),
          performToggle,
          t('activate_btn'),
          'primary'
        );
      } else if (window.confirm(t('activate_management_confirm'))) {
        performToggle();
      }
    } else {
      performToggle();
    }
  };

  const filteredEvents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    let filtered = events.filter(ev =>
      !q ||
      ev.name.toLowerCase().includes(q) ||
      ev.location.toLowerCase().includes(q) ||
      String(ev.event_code || '').toLowerCase().includes(q) ||
      String(ev.id || '').toLowerCase().includes(q)
    );

    if (statusFilter === 'activated') {
      filtered = filtered.filter(ev => ev.is_management_enabled);
    } else if (statusFilter === 'to_activate') {
      filtered = filtered.filter(ev => !ev.is_management_enabled);
    }

    const now = new Date();
    now.setHours(0, 0, 0, 0);

    const futureEvents = filtered.filter(ev => new Date(ev.start_date) >= now);
    const pastEvents = filtered.filter(ev => new Date(ev.start_date) < now);

    // Future: closest to today first
    futureEvents.sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime());
    
    // Past: most recent first
    pastEvents.sort((a, b) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime());

    return [...futureEvents, ...pastEvents];
  }, [events, searchTerm, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {!hideHeader ? (
          <div>
            <h2 className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-orange-600/20 text-orange-500 flex items-center justify-center text-lg">
                <Settings2 className="w-5 h-5" />
              </div>
              {t('activation_title')}
            </h2>
            <p className="text-neutral-500 dark:text-neutral-400 text-sm font-medium mt-1">
              {t('activation_subtitle')}
            </p>
          </div>
        ) : (
          <div></div>
        )}

        <div className="flex flex-col sm:flex-row items-center gap-4 w-full md:w-auto ml-auto">
          <div className="bg-[#ffffff] dark:bg-neutral-900/60 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800 flex items-center shrink-0">
            <div className="px-3 py-1 border-r border-neutral-200 dark:border-neutral-800">
              <p className="text-[8px] text-neutral-500 dark:text-neutral-400 font-black uppercase tracking-widest leading-none">{t('total')}</p>
              <p className="text-xs font-black text-neutral-900 dark:text-[#ffffff] mt-1 leading-none">{events.length}</p>
            </div>
            <div className="px-3 py-1 border-r border-neutral-200 dark:border-neutral-800">
              <p className="text-[8px] text-orange-500 font-black uppercase tracking-widest leading-none">{t('active_monitoring_label')}</p>
              <p className="text-xs font-black text-neutral-900 dark:text-[#ffffff] mt-1 leading-none">{events.filter(e => e.is_management_enabled).length}</p>
            </div>
            <button 
              onClick={fetchEvents}
              disabled={loading}
              className="px-3 py-1 text-neutral-500 dark:text-neutral-400 hover:text-orange-500 transition-colors disabled:opacity-50"
              title={t('refresh')}
            >
              <Loader2 className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
            <div className="relative w-full md:w-52">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl py-3 px-4 text-sm focus:outline-none focus:border-orange-500/50 transition-colors text-neutral-900 dark:text-[#ffffff] appearance-none cursor-pointer pr-10"
              >
                <option value="all">{language === 'it' ? 'Tutti gli stati' : 'All statuses'}</option>
                <option value="activated">{language === 'it' ? 'Attive' : 'Activated'}</option>
                <option value="to_activate">{language === 'it' ? 'Da attivare' : 'To activate'}</option>
              </select>
              <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-500 dark:text-neutral-400">
                <i className="fas fa-chevron-down text-xs"></i>
              </div>
            </div>

            <div className="relative w-full md:w-80">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400 dark:text-neutral-500" />
              <input 
                type="text"
                placeholder={t('search_event_society_placeholder')}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl py-3 pl-12 pr-4 text-sm focus:outline-none focus:border-orange-500/50 transition-colors text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500"
              />
            </div>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-24 gap-4">
          <Loader2 className="w-10 h-10 text-orange-500 animate-spin" />
          <p className="text-neutral-500 dark:text-neutral-400 font-bold uppercase tracking-widest text-xs">{t('loading_events')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6">
          {filteredEvents.map(ev => (
            <div 
              key={ev.id} 
              className={`bg-[#ffffff] dark:bg-neutral-900/50 border rounded-2xl p-3.5 sm:p-6 transition-all duration-300 ${
                ev.is_management_enabled 
                  ? 'border-emerald-500/30 bg-emerald-500/5 shadow-lg shadow-emerald-500/5' 
                  : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700'
              }`}
            >
              <div className="flex justify-between items-start mb-4">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-[9px] font-black text-neutral-600 dark:text-neutral-300 uppercase tracking-widest border border-neutral-200 dark:border-neutral-700">
                      {t(ev.discipline)}
                    </span>
                    {ev.is_management_enabled && (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-[9px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest border border-emerald-500/20 flex items-center gap-1">
                        <CheckCircle2 className="w-2.5 h-2.5" />
                        {t('active_tag')}
                      </span>
                    )}
                    <EventCodeBadge event={ev} user={{ role: 'admin' }} />
                  </div>
                  <h3 className="text-lg font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight leading-tight mb-2">{ev.name}</h3>
                  <div className="space-y-1">
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-2 font-medium">
                      <Calendar className="w-3 h-3 text-orange-500/70" />
                      {(() => {
                        const start = new Date(ev.start_date).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-US');
                        const end = ev.end_date ? new Date(ev.end_date).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-US') : null;
                        return end && end !== start ? `${start} - ${end}` : start;
                      })()}
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-2 font-medium">
                      <MapPin className="w-3 h-3 text-orange-500/70" />
                      {ev.location}
                    </p>
                  </div>
                </div>
              </div>

              <button
                onClick={() => handleToggleManagement(ev.id, !!ev.is_management_enabled)}
                disabled={togglingId === ev.id}
                className={`w-full py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest transition-all flex items-center justify-center gap-2 ${
                  ev.is_management_enabled
                    ? 'bg-red-500/10 text-red-500 border border-red-500/20 hover:bg-red-500 hover:text-[#ffffff]'
                    : 'bg-emerald-600 text-[#ffffff] shadow-lg shadow-emerald-600/20 hover:bg-emerald-500'
                } disabled:opacity-50`}
              >
                {togglingId === ev.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : ev.is_management_enabled ? (
                  <>
                    <XCircle className="w-4 h-4" />
                    {t('deactivate_management_btn')}
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    {t('activate_management_btn')}
                  </>
                )}
              </button>
            </div>
          ))}
        </div>
      )}

      {!loading && filteredEvents.length === 0 && (
        <div className="text-center py-24 bg-neutral-50 dark:bg-neutral-900/20 rounded-2xl border-2 border-dashed border-neutral-200 dark:border-neutral-800">
          <p className="text-neutral-500 dark:text-neutral-400 font-bold uppercase tracking-widest text-sm">{t('no_events_found')}</p>
        </div>
      )}
    </div>
  );
};
