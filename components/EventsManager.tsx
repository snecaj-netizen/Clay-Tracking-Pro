import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { SocietyEvent, Discipline, normalizeDiscipline as normalizeDisciplineCode, getDisciplineAcronym } from '../types';
import { handleBackdropMouseDown, handleBackdropClick } from '../lib/modalBackdrop';

const isPdfPosterUrl = (url?: string | null) => !!url && (url.startsWith('data:application/pdf') || url.includes('type=pdf'));
import { Target, Clock } from 'lucide-react';
import SocietySearch from './SocietySearch';
import EventResultsManager from './EventResultsManager';
import { EventRegistrationModal } from './EventRegistrationModal';
import { EventSquadManager } from './EventSquadManager';
import { EventManagementDetail } from './EventManagementDetail';
import CompetitionShareCard from './CompetitionShareCard';
import { useUI } from '../contexts/UIContext';
import { useLanguage } from '../contexts/LanguageContext';
import { compressImage } from '../lib/imageCompressor';
import { EventControlManager } from './EventControlManager';
import { hasSectionAccess, canAccessTvBoard } from '../lib/sectionAccess';
import EventCodeBadge from './EventCodeBadge';

interface EventsManagerProps {
  user: any;
  token: string;
  societies: any[];
  userRegistrations?: any[];
  onParticipate?: (event: SocietyEvent) => void;
  onCreateTeam?: (event: SocietyEvent) => void;
  onEditRegistration?: (reg: any) => void;
  restrictToSociety?: boolean;
  initialEventId?: string | null;
  onInitialEventHandled?: () => void;
  initialViewMode?: 'list' | 'calendar' | 'results' | 'managed' | 'portal' | 'attivazione';
  onInitialViewModeHandled?: () => void;
  hideViewSwitcher?: boolean;
  hideManagementInSwitcher?: boolean;
  filterRegistrationOpen?: boolean;
  appSettings?: any;
  onToggleFAB?: (hide: boolean) => void;
  isSubPage?: boolean;
  fullWidthMobile?: boolean;
  hideHeader?: boolean;
  initialEvents?: SocietyEvent[];
  viewMode?: 'list' | 'calendar' | 'results' | 'managed' | 'portal' | 'attivazione';
  onViewModeChange?: (mode: 'list' | 'calendar' | 'results' | 'managed' | 'portal' | 'attivazione') => void;
  showFilters?: boolean;
  onShowFiltersChange?: (show: boolean) => void;
  onExportExcel?: () => void;
  onImportExcel?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onNewEvent?: () => void;
  exportTrigger?: number;
  importTrigger?: number;
  templateTrigger?: number;
  fitav2027Trigger?: number;
  newEventTrigger?: number;
  filterSociety?: string;
  onFilterSocietyChange?: (val: string) => void;
  filterDiscipline?: string;
  onFilterDisciplineChange?: (val: string) => void;
  filterYear?: string;
  onFilterYearChange?: (val: string) => void;
  filterMonth?: string;
  onFilterMonthChange?: (val: string) => void;
  filterActivation?: string;
  onFilterActivationChange?: (val: string) => void;
  onSocietyClick?: (name: string) => void;
  onRefresh?: () => void;
  onVisibleEventsCountChange?: (count: number) => void;
}

const EventsSkeleton = () => {
  return (
    <div className="space-y-6 animate-pulse pt-4">
      {/* Header Skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-neutral-200 dark:border-neutral-800">
        <div className="space-y-2">
          <div className="h-6 w-48 bg-neutral-200 dark:bg-neutral-800 rounded-xl"></div>
          <div className="h-3.5 w-64 bg-neutral-100 dark:bg-neutral-800/60 rounded-lg"></div>
        </div>
        <div className="flex items-center gap-2 self-end sm:self-auto">
          <div className="h-9 w-24 bg-neutral-200 dark:bg-neutral-800 rounded-xl"></div>
          <div className="h-9 w-28 bg-neutral-200 dark:bg-neutral-800 rounded-xl"></div>
        </div>
      </div>

      {/* Events Grid Skeleton */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 flex flex-col h-full min-h-[160px] relative overflow-hidden">
            {/* Badges/Tags placeholders */}
            <div className="flex gap-2 mb-3.5">
              <div className="h-4 w-14 bg-neutral-200 dark:bg-neutral-800 rounded-md"></div>
              <div className="h-4 w-12 bg-neutral-100 dark:bg-neutral-800/70 rounded-md"></div>
              <div className="h-4 w-10 bg-neutral-100 dark:bg-neutral-800/50 rounded-md"></div>
            </div>
            
            {/* Title & Location placeholders */}
            <div className="space-y-2.5 mb-4">
              <div className="h-5 w-5/6 bg-neutral-200 dark:bg-neutral-800 rounded-lg"></div>
              <div className="h-3 w-1/2 bg-neutral-100 dark:bg-neutral-800/60 rounded"></div>
            </div>

            {/* Bottom Row */}
            <div className="border-t border-neutral-200 dark:border-neutral-800 pt-3 mt-auto flex items-center justify-between">
              <div className="h-3 w-28 bg-neutral-100 dark:bg-neutral-800/60 rounded"></div>
              <div className="h-4 w-12 bg-neutral-200 dark:bg-neutral-800 rounded-md"></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

const EventCard = React.memo(({ 
  ev, 
  user, 
  societies, 
  viewMode, 
  selectedEvents, 
  setSelectedEvents, 
  onSocietyClick, 
  setSelectedEvent, 
  setRegisteringEvent,
  onEditRegistration,
  onCancelRegistration,
  registrationData,
  filterRegistrationOpen 
}: { 
  ev: SocietyEvent, 
  user: any, 
  societies: any[], 
  viewMode: string, 
  selectedEvents: string[], 
  setSelectedEvents: (ids: string[]) => void, 
  onSocietyClick?: (name: string) => void, 
  setSelectedEvent: (ev: SocietyEvent) => void, 
  setRegisteringEvent: (ev: SocietyEvent) => void, 
  onEditRegistration?: (reg: any) => void,
  onCancelRegistration?: (ev: SocietyEvent, reg: any) => void,
  registrationData?: any,
  filterRegistrationOpen: boolean 
}) => {
  const { t, language } = useLanguage();
  const ongoing = ev.is_ongoing;
  const isNext = ev.is_next;
  const past = new Date(ev.end_date) < new Date();
  const isSelected = selectedEvents.includes(ev.id);

  return (
    <div 
      onClick={() => setSelectedEvent(ev)}
      className={`group relative bg-[#ffffff] dark:bg-neutral-900 border rounded-2xl p-3.5 transition-all shadow-sm hover:shadow-md cursor-pointer flex flex-col h-full ${isSelected ? 'border-orange-500 bg-orange-50/40 dark:bg-orange-600/5' : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700'}`}
    >
      {viewMode === 'managed' && (
        <div className="absolute top-3 right-3 z-10" onClick={e => e.stopPropagation()}>
          <label className="relative flex items-center cursor-pointer">
            <input 
              type="checkbox" 
              className="sr-only peer" 
              checked={isSelected}
              onChange={(e) => {
                if (e.target.checked) {
                  setSelectedEvents([...selectedEvents, ev.id]);
                } else {
                  setSelectedEvents(selectedEvents.filter(id => id !== ev.id));
                }
              }}
            />
            <div className="w-5 h-5 rounded-lg border-2 border-neutral-300 dark:border-neutral-600 bg-[#ffffff] dark:bg-neutral-900 peer-checked:bg-orange-500 peer-checked:border-orange-500 transition-all flex items-center justify-center backdrop-blur-sm">
              <i className="fas fa-check text-[#ffffff] text-[10px] opacity-0 peer-checked:opacity-100 transition-opacity"></i>
            </div>
          </label>
        </div>
      )}

      <div className={`flex items-start justify-between gap-3 ${viewMode === 'managed' ? 'pr-6' : ''}`}>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            {ongoing && (
              <span className="text-[8px] font-black px-1.5 py-0.5 rounded uppercase tracking-tighter bg-orange-500 text-[#ffffff] animate-pulse shadow-sm">
                {t('in_progress')}
              </span>
            )}
            {isNext && !ongoing && (
              <span className="text-[8px] font-black px-1.5 py-0.5 rounded uppercase tracking-tighter bg-neutral-800 dark:bg-neutral-700 text-[#ffffff] shadow-sm">
                {t('next_competition')}
              </span>
            )}
            {past && (
              <span className="text-[8px] font-black px-1.5 py-0.5 rounded uppercase tracking-tighter bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700">
                {t('past')}
              </span>
            )}
            <span className={`text-[8px] font-black px-1.5 py-0.5 rounded uppercase tracking-tighter ${ev.discipline === Discipline.TRAINING ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-900/50' : 'bg-orange-50 dark:bg-orange-900/30 text-orange-600 dark:text-orange-500 border border-orange-200 dark:border-orange-900/50'}`}>
              {getDisciplineAcronym(ev.discipline)}
            </span>
            <span className={`text-[8px] font-black px-1.5 py-0.5 rounded uppercase tracking-tighter ${ev.visibility === 'Pubblica' ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/50' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700'}`}>
              {ev.visibility === 'Pubblica' ? t('public') : t('private')}
            </span>
            <EventCodeBadge event={ev} user={user} />
          </div>
          <h3 className="text-sm font-black text-neutral-900 dark:text-[#ffffff] truncate group-hover:text-orange-500 transition-colors uppercase italic tracking-tight">{ev.name}</h3>
          <p className="text-[9px] text-neutral-500 dark:text-neutral-400 mt-0.5 truncate">
            <i className="fas fa-map-marker-alt mr-1"></i>
            <button 
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onSocietyClick?.(ev.location);
              }}
              className="hover:text-orange-500 transition-colors text-left"
            >
              {ev.location}
            </button>
            {societies.find(s => s.name === ev.location)?.code && (
              <span className="text-orange-500 ml-1">({societies.find(s => s.name === ev.location)?.code})</span>
            )}
          </p>
        </div>
      </div>
      
      <div className="flex items-center justify-between text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-widest pt-2.5 border-t border-neutral-200 dark:border-neutral-800 mt-2">
        <div className="flex items-center gap-1.5 shrink-0">
          <i className="fas fa-calendar-alt text-neutral-400 dark:text-neutral-500"></i>
          <span className="whitespace-nowrap">
            {new Date(ev.start_date || '').toLocaleDateString(language === 'it' ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'short' })}
            {ev.end_date && ev.end_date !== ev.start_date && (
              <> - {new Date(ev.end_date).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'short' })}</>
            )}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="text-right shrink-0 flex items-center gap-1">
            <div className="text-xs font-black text-neutral-900 dark:text-[#ffffff] leading-none">{ev.targets}</div>
            <div className="text-[7px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-widest pt-0.5">{t('targets')}</div>
          </div>
        </div>
      </div>

      <div className="absolute top-0 right-0 w-16 h-16 bg-orange-600/5 rounded-full blur-2xl -mr-8 -mt-8 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"></div>
      
      {filterRegistrationOpen && (user?.role === 'user' || user?.role === 'admin') && !past && (
        <div className="mt-2 pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
          {registrationData ? (
            <div className="grid grid-cols-2 gap-2">
              <button 
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onEditRegistration?.(registrationData);
                }}
                className="w-full py-2.5 rounded-xl bg-orange-600/15 text-orange-600 dark:text-orange-400 border border-orange-500/40 flex items-center justify-center gap-2 hover:bg-orange-600/25 transition-all text-[10px] font-black uppercase tracking-widest"
              >
                <i className="fas fa-edit"></i> {t('edit_registration')}
              </button>
              <button 
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onCancelRegistration?.(ev, registrationData);
                }}
                className="w-full py-2.5 rounded-xl bg-red-600/15 text-red-600 dark:text-red-400 border border-red-500/40 flex items-center justify-center gap-2 hover:bg-red-600/25 transition-all text-[10px] font-black uppercase tracking-widest"
              >
                <i className="fas fa-user-minus"></i> {t('cancel_registration')}
              </button>
            </div>
          ) : (
            <button 
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setRegisteringEvent(ev);
              }}
              className="w-full py-2.5 rounded-xl bg-green-600 text-[#ffffff] flex items-center justify-center gap-2 hover:bg-green-500 transition-all active:scale-95 shadow-sm text-[10px] font-black uppercase tracking-widest"
            >
              <i className="fas fa-user-plus"></i> {t('register_now')}
            </button>
          )}
        </div>
      )}
    </div>
  );
});

const EventsManager: React.FC<EventsManagerProps> = ({ 
  user, token, societies, userRegistrations = [], onParticipate, onCreateTeam, onEditRegistration,
  restrictToSociety, initialEventId, onInitialEventHandled, initialViewMode, 
  onInitialViewModeHandled, hideViewSwitcher = false, hideManagementInSwitcher = false, filterRegistrationOpen = false, 
  appSettings, onToggleFAB, isSubPage = false, fullWidthMobile: _fullWidthMobile = false, hideHeader = false,
  initialEvents,
  viewMode: externalViewMode, onViewModeChange, showFilters: externalShowFilters, onShowFiltersChange,
  exportTrigger, importTrigger, templateTrigger, fitav2027Trigger, newEventTrigger,
  filterSociety: externalFilterSociety, onFilterSocietyChange,
  filterDiscipline: externalFilterDiscipline, onFilterDisciplineChange,
  filterYear: externalFilterYear, onFilterYearChange,
  filterMonth: externalFilterMonth, onFilterMonthChange,
  filterActivation: externalFilterActivation,
  onSocietyClick,
  onRefresh,
  onVisibleEventsCountChange
}) => {
  const { triggerConfirm, triggerToast, triggerAlert } = useUI();
  const { t, language } = useLanguage();
  const [events, setEvents] = useState<SocietyEvent[]>(initialEvents || []);
  const [loading, setLoading] = useState(!initialEvents || initialEvents.length === 0);
  const [showForm, setShowForm] = useState(false);
  const [editingEvent, setEditingEvent] = useState<SocietyEvent | null>(null);
  const [internalViewMode, setInternalViewMode] = useState<'list' | 'calendar' | 'results' | 'managed' | 'portal' | 'attivazione'>((initialViewMode || 'calendar') as any);
  const viewMode = externalViewMode || internalViewMode;
  const setViewMode = onViewModeChange || setInternalViewMode;
  const [listPeriod, setListPeriod] = useState<'upcoming' | 'past' | 'all'>('upcoming');

  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<SocietyEvent | null>(null);
  const [managingResultsEvent, setManagingResultsEvent] = useState<SocietyEvent | null>(null);
  const [viewingResultsEvent, setViewingResultsEvent] = useState<SocietyEvent | null>(null);
  const [registeringEvent, setRegisteringEvent] = useState<SocietyEvent | null>(null);
  const [managingSquadsEvent, setManagingSquadsEvent] = useState<SocietyEvent | null>(null);
  const [managingEventDetail, setManagingEventDetail] = useState<SocietyEvent | null>(null);
  const [viewingPosterUrl, setViewingPosterUrl] = useState<{url: string, name: string} | null>(null);
  const [showCompetitionShare, setShowCompetitionShare] = useState<SocietyEvent | null>(null);
  const [refreshDetailVersion, setRefreshDetailVersion] = useState(0);
  const [initialManagementTab, setInitialManagementTab] = useState<'registrations' | 'squads' | 'results'>('registrations');
  const [selectedEvents, setSelectedEvents] = useState<string[]>([]);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const lastHandledExportTrigger = React.useRef(exportTrigger || 0);
  const lastHandledImportTrigger = React.useRef(importTrigger || 0);
  const lastHandledTemplateTrigger = React.useRef(templateTrigger || 0);
  const lastHandledFitav2027Trigger = React.useRef(fitav2027Trigger || 0);
  const lastHandledNewEventTrigger = React.useRef(newEventTrigger || 0);
  const [isSaving, setIsSaving] = useState(false);
  const [validationRows, setValidationRows] = useState<any[] | null>(null);
  const [isSavingImport, setIsSavingImport] = useState(false);
  const [validationFilterTab, setValidationFilterTab] = useState<'all' | 'update' | 'create' | 'skip'>('all');

  const cleanDateStr = (dateVal: any): string => {
    if (!dateVal) return '';
    const str = dateVal.toString().trim();
    if (str.includes('T')) return str.split('T')[0];
    return str;
  };

  const normalizeDiscipline = (discStr: string): string => {
    if (!discStr) return '';
    return normalizeDisciplineCode(discStr);
  };

  const normalizeLocation = (locStr: string): string => {
    if (!locStr) return '';
    return locStr
      .toLowerCase()
      .replace(/a\.s\.d\.|t\.a\.v\.|c\.a\.t\.|a\.s\.d|t\.a\.v/gi, ' ')
      .replace(/\b(asd|tav|cat|tiro|volo|associazione|sportiva|dilettantistica|societa|società|polisportiva|spett|spett.le)\b/gi, ' ')
      .replace(/[\.\,\-\_\'\"\/]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  };

  const isPlaceholderLocation = (locStr: any): boolean => {
    const raw = (locStr || '')
      .toString()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[\.\,\-\_\'\"\/]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!raw) return true;
    return [
      'societa non specificata',
      'non specificata',
      'non specificato',
      'da definire',
      'sede da definire',
      'campo da definire',
      'tav da definire',
      'societa da definire',
      'tbd',
      'tba',
      'n d',
      'nd',
      'non definito',
      'non definita'
    ].includes(raw);
  };

  const normalizeName = (nameStr: string): string => {
    if (!nameStr) return '';
    return nameStr
      .toLowerCase()
      .replace(/\b(gran premio|grandi premi|g\.p\.|g\.p|gp)\b/gi, 'gp')
      .replace(/\b(trofeo)\b/gi, 'trofeo')
      .replace(/\b(campionato|camp\.)\b/gi, 'campionato')
      .replace(/\b(regionale|reg\.)\b/gi, 'regionale')
      .replace(/\b(nazionale|naz\.)\b/gi, 'nazionale')
      .replace(/[\.\,\-\_\'\"\/]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  };

  const getResolvedSocietyCode = (codeStr?: string, locationStr?: string, societiesList: any[] = []): string => {
    let code = codeStr?.toString().trim().toLowerCase() || '';
    if (code) return code;

    if (locationStr && societiesList && societiesList.length > 0) {
      const normLoc = normalizeLocation(locationStr);
      const matched = societiesList.find(s => {
        const sName = s.name?.toString().trim().toLowerCase() || '';
        const sCode = (s.code || s.society_code)?.toString().trim().toLowerCase() || '';
        const normSName = normalizeLocation(sName);
        return (
          (sCode && (sCode === locationStr.trim().toLowerCase())) ||
          (sName && sName === locationStr.trim().toLowerCase()) ||
          (normLoc.length >= 3 && normSName.length >= 3 && (normLoc === normSName || normLoc.includes(normSName) || normSName.includes(normLoc)))
        );
      });
      if (matched) {
        return (matched.code || matched.society_code)?.toString().trim().toLowerCase() || '';
      }
    }
    return '';
  };

  const findBestEventMatch = (
    rowId: string | undefined,
    rawName: string,
    startDate: string,
    endDate: string,
    finalLocation: string,
    finalCode: string,
    rawDiscipline: string,
    rawTargets: number,
    eventsList: any[],
    societiesList: any[] = []
  ) => {
    if (!eventsList || eventsList.length === 0) return null;

    if (rowId) {
      const byId = eventsList.find(ev => ev.id === rowId);
      if (byId) return { event: byId, matchReason: 'ID corrisponde esattamente' };
    }

    const rawNameNorm = normalizeName(rawName);
    const rawLocNorm = normalizeLocation(finalLocation);
    const normRawDisc = normalizeDiscipline(rawDiscipline);
    const normRawCode = getResolvedSocietyCode(finalCode, finalLocation, societiesList);

    const rawLocTokens = rawLocNorm.split(' ').filter(t => t.length >= 3);
    const rawNameTokens = rawNameNorm.split(' ').filter(t => t.length >= 2);

    let bestMatch: any = null;
    let highestScore = 0;
    let bestReason = '';

    const rawIsPlaceholder = isPlaceholderLocation(finalLocation);

    for (const ev of eventsList) {
      const evNameNorm = normalizeName(ev.name);
      const evLocNorm = normalizeLocation(ev.location);
      const evNormDisc = normalizeDiscipline(ev.discipline);
      const evNormCode = getResolvedSocietyCode(ev.society_code, ev.location, societiesList);
      const evIsPlaceholder = isPlaceholderLocation(ev.location);
      const hasBothRealLoc = !rawIsPlaceholder && !evIsPlaceholder;

      const evLocTokens = evLocNorm.split(' ').filter(t => t.length >= 3);
      const evNameTokens = evNameNorm.split(' ').filter(t => t.length >= 2);

      const isExactCode = !!(normRawCode && evNormCode && normRawCode === evNormCode);
      const isExactLoc = hasBothRealLoc && rawLocNorm && evLocNorm && rawLocNorm === evLocNorm;
      const isLocSubstring = hasBothRealLoc && (rawLocNorm.length >= 3 && evLocNorm.length >= 3) &&
        (rawLocNorm.includes(evLocNorm) || evLocNorm.includes(rawLocNorm));
      const hasLocTokenMatch = hasBothRealLoc && rawLocTokens.length > 0 && evLocTokens.length > 0 &&
        rawLocTokens.some(t => evLocTokens.includes(t));

      const isLocMatch = isExactCode || isExactLoc || isLocSubstring || hasLocTokenMatch;

      const isDiscMatch = (!normRawDisc || !evNormDisc) ? true : (normRawDisc === evNormDisc);

      const evStart = cleanDateStr(ev.start_date);
      const evEnd = cleanDateStr(ev.end_date || ev.start_date);
      const rowStart = cleanDateStr(startDate);
      const rowEnd = cleanDateStr(endDate || startDate);

      const isExactStartDate = rowStart && evStart && rowStart === evStart;
      let isDateProximity = false;
      let diffDaysFromStart: number | null = null;
      if (rowStart && evStart) {
        const d1 = new Date(rowStart).getTime();
        const d2 = new Date(evStart).getTime();
        if (!isNaN(d1) && !isNaN(d2)) {
          diffDaysFromStart = Math.abs((d1 - d2) / (1000 * 3600 * 24));
          if (diffDaysFromStart <= 4) isDateProximity = true;
        }
      }
      const isDateOverlap = rowStart && evStart && (rowStart <= evEnd) && (rowEnd >= evStart);
      const isDateMatch = isExactStartDate || isDateOverlap || isDateProximity;

      // Annual edition guard: never match an event from a different season/year (> 45 days apart), e.g. 2027 vs 2026
      if (
        rowStart &&
        evStart &&
        diffDaysFromStart !== null &&
        diffDaysFromStart > 45 &&
        rowStart.slice(0, 4) !== evStart.slice(0, 4)
      ) {
        continue;
      }

      // Guard: if NEITHER venue matches NOR date matches, do not match solely by recurring name/discipline
      if (!isLocMatch && !isDateMatch) {
        continue;
      }

      const isExactName = rawNameNorm && evNameNorm && rawNameNorm === evNameNorm;
      const isNameStartsWith = (rawNameNorm.length >= 3 && evNameNorm.length >= 3) &&
        (rawNameNorm.startsWith(evNameNorm) || evNameNorm.startsWith(rawNameNorm));
      const isNameContains = (rawNameNorm.length >= 3 && evNameNorm.length >= 3) &&
        (rawNameNorm.includes(evNameNorm) || evNameNorm.includes(rawNameNorm));

      const commonNameTokens = rawNameTokens.filter(t => evNameTokens.includes(t));
      const hasNameTokenMatch = commonNameTokens.length >= 1;
      const hasAnyNameMatch = isExactName || isNameStartsWith || isNameContains || hasNameTokenMatch;

      // Conflict guard: if both TAV/Location values are real (not placeholders) and clearly different AND dates don't match, skip candidate
      if (hasBothRealLoc && rawLocNorm && evLocNorm && !isLocMatch && !isDateMatch && !isExactName) {
        continue;
      }

      // Placeholder guard: when either venue is undefined/placeholder and no society code matches, require both matching discipline and name similarity
      if ((rawIsPlaceholder || evIsPlaceholder) && !isExactCode && (!isDiscMatch || !hasAnyNameMatch)) {
        continue;
      }

      let score = 0;
      const reasons: string[] = [];
      if (evIsPlaceholder && !rawIsPlaceholder) {
        reasons.push('Sede ancora da assegnare');
      }

      if (isExactName && isExactStartDate && isLocMatch) {
        score = 100;
        reasons.push('Identica per Nome, Data e TAV');
      } else {
        if (isExactCode) {
          score += 45;
          reasons.push(`Codice Società Univoco (${normRawCode.toUpperCase()})`);
        } else if (isLocMatch) {
          score += 35;
          reasons.push('Stesso TAV / Società');
        }

        if (isDiscMatch) {
          score += 25;
          reasons.push('Stessa Disciplina');
        }

        if (isExactStartDate) {
          score += 30;
          reasons.push('Stessa Data Inizio');
        } else if (isDateOverlap) {
          score += 25;
          reasons.push('Date Sovrapposte');
        } else if (isDateProximity) {
          score += 20;
          reasons.push('Stesso Periodo / Weekend');
        }

        if (isExactName) {
          score += 30;
          reasons.push('Nome Identico');
        } else if (isNameStartsWith) {
          score += 25;
          reasons.push('Inizio Nome Corrispondente');
        } else if (isNameContains) {
          score += 20;
          reasons.push('Nome Contenuto / Abbreviato');
        } else if (hasNameTokenMatch) {
          score += 15;
          reasons.push(`Parole in comune (${commonNameTokens.slice(0, 2).join(', ')})`);
        }

        if (rawTargets && ev.targets && Number(rawTargets) === Number(ev.targets)) {
          score += 10;
          reasons.push('Stesso n° Piattelli');
        }

        // BUMP 1: Same Unique Society Code + Date match + Discipline match -> automatic high score (85+)
        if (isExactCode && isDateMatch && isDiscMatch) {
          if (score < 85) score = 85;
        } 
        // BUMP 2: Same TAV (location token match) + Date match + Discipline match -> automatic strong match (75+)
        else if (isLocMatch && isDateMatch && isDiscMatch) {
          if (score < 75) score = 75;
        }
      }

      if (score > highestScore) {
        highestScore = score;
        bestMatch = ev;
        bestReason = reasons.join(' • ');
      }
    }

    if (highestScore >= 45 && bestMatch) {
      return { event: bestMatch, matchReason: bestReason, score: highestScore };
    }

    return null;
  };
  
  useEffect(() => {
    if (onToggleFAB) {
      onToggleFAB(!!managingEventDetail || showForm);
    }
    return () => {
      if (onToggleFAB) onToggleFAB(false);
    };
  }, [managingEventDetail, showForm, onToggleFAB]);

  const hasSocietaAccess = user?.role === 'admin' || hasSectionAccess(appSettings, 'gare_risultati', user, 'society');
  const hasTiratoriAccess = user?.role === 'admin' || hasSectionAccess(appSettings, 'gare_risultati', user, 'user');

  const [internalShowFilters, setInternalShowFilters] = useState(true);
  const hasExternalFilters = externalShowFilters !== undefined || onShowFiltersChange !== undefined;
  const showFilters = externalShowFilters !== undefined ? externalShowFilters : internalShowFilters;
  const setShowFilters = onShowFiltersChange || setInternalShowFilters;

  const [internalFilterSociety, setInternalFilterSociety] = useState('');
  const filterSociety = externalFilterSociety !== undefined ? externalFilterSociety : internalFilterSociety;
  const setFilterSociety = onFilterSocietyChange || setInternalFilterSociety;

  const [internalFilterDiscipline, setInternalFilterDiscipline] = useState('');
  const filterDiscipline = externalFilterDiscipline !== undefined ? externalFilterDiscipline : internalFilterDiscipline;
  const setFilterDiscipline = onFilterDisciplineChange || setInternalFilterDiscipline;

  const currentYearStr = new Date().getFullYear().toString();
  const [internalFilterYear, setInternalFilterYear] = useState(
    initialViewMode === 'managed' || initialViewMode === 'portal' ? '' : currentYearStr
  );
  const filterYear = externalFilterYear !== undefined ? externalFilterYear : internalFilterYear;
  const setFilterYear = onFilterYearChange || setInternalFilterYear;

  const [internalFilterMonth, setInternalFilterMonth] = useState('');
  const filterMonth = externalFilterMonth !== undefined ? externalFilterMonth : internalFilterMonth;
  const setFilterMonth = onFilterMonthChange || setInternalFilterMonth;

  const [internalFilterActivation] = useState('');
  const filterActivation = externalFilterActivation !== undefined ? externalFilterActivation : internalFilterActivation;

  const [filterSearch, setFilterSearch] = useState('');
  const matchesEventSearch = React.useCallback((ev: SocietyEvent) => {
    const q = filterSearch.trim().toLowerCase();
    if (!q) return true;
    const isAdminOrSoc = user?.role === 'admin' || user?.role === 'society';
    return (
      String(ev.name || '').toLowerCase().includes(q) ||
      String(ev.location || '').toLowerCase().includes(q) ||
      (isAdminOrSoc && (
        String(ev.event_code || '').toLowerCase().includes(q) ||
        String(ev.id || '').toLowerCase().includes(q)
      ))
    );
  }, [filterSearch, user?.role]);

  const prevFilterMonthRef = React.useRef(filterMonth);
  const prevFilterYearRef = React.useRef(filterYear);
  const hasAutoJumpedCalendarRef = React.useRef(false);

  useEffect(() => {
    const prev = prevFilterMonthRef.current;
    prevFilterMonthRef.current = filterMonth;
    if (filterMonth) {
      const [year, month] = filterMonth.split('-').map(Number);
      if (!isNaN(year) && !isNaN(month)) {
        setCurrentMonth(new Date(year, month - 1, 1));
        setSelectedDay(null);
      }
    } else if (prev) {
      // If filter was explicitly cleared, allow auto-jump to next upcoming event (or fallback to current month)
      hasAutoJumpedCalendarRef.current = false;
      setCurrentMonth(new Date());
    }
  }, [filterMonth]);

  useEffect(() => {
    const prevYear = prevFilterYearRef.current;
    prevFilterYearRef.current = filterYear;
    if (viewMode !== 'calendar' || filterMonth || filterYear === prevYear) return;
    if (!filterYear) {
      hasAutoJumpedCalendarRef.current = false;
      return;
    }
    const todayStr = new Date().toISOString().split('T')[0];
    const matchingYearEvents = events
      .filter(ev => cleanDateStr(ev.start_date).slice(0, 4) === filterYear)
      .sort((a, b) => cleanDateStr(a.start_date).localeCompare(cleanDateStr(b.start_date)));
    const firstUpcomingInYear = matchingYearEvents.find(ev => {
      const evEnd = cleanDateStr(ev.end_date || ev.start_date);
      return !!evEnd && evEnd >= todayStr;
    });
    const targetEv = firstUpcomingInYear || matchingYearEvents[matchingYearEvents.length - 1];
    if (targetEv?.start_date) {
      const targetIso = cleanDateStr(targetEv.start_date);
      const d = new Date(`${targetIso}T00:00:00`);
      if (!Number.isNaN(d.getTime())) {
        hasAutoJumpedCalendarRef.current = true;
        setCurrentMonth(new Date(d.getFullYear(), d.getMonth(), 1));
        setSelectedDay(targetIso);
      }
    } else {
      hasAutoJumpedCalendarRef.current = true;
      setCurrentMonth(new Date(Number(filterYear), 0, 1));
      setSelectedDay(null);
    }
  }, [filterYear, filterMonth, viewMode, events]);
  
  const hasActiveFilters = filterSociety !== '' || filterDiscipline !== '' || filterYear !== '' || filterMonth !== '' || filterActivation !== '' || filterSearch.trim() !== '';

  const yearOptions = React.useMemo(() => {
    const currentYear = new Date().getFullYear();
    const yearsSet = new Set<number>();
    yearsSet.add(currentYear);
    events.forEach(ev => {
      if (ev.start_date) {
        const y = parseInt(ev.start_date.slice(0, 4), 10);
        if (!isNaN(y)) yearsSet.add(y);
      }
    });
    return Array.from(yearsSet).sort((a, b) => b - a);
  }, [events]);

  const monthOptions = React.useMemo(() => {
    const options = [];
    const now = new Date();
    const currentYear = now.getFullYear();
    for (let y = currentYear; y <= currentYear + 1; y++) {
      for (let m = 0; m < 12; m++) {
        const date = new Date(y, m, 1);
        const value = `${y}-${String(m + 1).padStart(2, '0')}`;
        const label = date.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
        options.push({ value, label });
      }
    }
    return options;
  }, []);

  useEffect(() => {
    if (initialViewMode && externalViewMode === undefined) {
      setViewMode(initialViewMode);
      onInitialViewModeHandled?.();
    }
  }, [initialViewMode, externalViewMode, onInitialViewModeHandled]);

  useEffect(() => {
    if (exportTrigger && exportTrigger > lastHandledExportTrigger.current) {
      lastHandledExportTrigger.current = exportTrigger;
      handleExportExcel();
    }
  }, [exportTrigger]);

  useEffect(() => {
    if (importTrigger && importTrigger > lastHandledImportTrigger.current) {
      lastHandledImportTrigger.current = importTrigger;
      fileInputRef.current?.click();
    }
  }, [importTrigger]);

  useEffect(() => {
    if (templateTrigger && templateTrigger > lastHandledTemplateTrigger.current) {
      lastHandledTemplateTrigger.current = templateTrigger;
      handleDownloadTemplate();
    }
  }, [templateTrigger]);

  useEffect(() => {
    if (fitav2027Trigger && fitav2027Trigger > lastHandledFitav2027Trigger.current) {
      lastHandledFitav2027Trigger.current = fitav2027Trigger;
      handleDownloadFitav2027();
    }
  }, [fitav2027Trigger]);

  useEffect(() => {
    if (newEventTrigger && newEventTrigger > lastHandledNewEventTrigger.current) {
      lastHandledNewEventTrigger.current = newEventTrigger;
      resetForm();
      setShowForm(true);
    }
  }, [newEventTrigger]);

  useEffect(() => {
    if (initialEventId && events.length > 0) {
      const event = events.find(e => e.id === initialEventId);
      if (event) {
        if (filterRegistrationOpen) {
          setRegisteringEvent(event);
        } else {
          setSelectedEvent(event);
        }
        if (onInitialEventHandled) onInitialEventHandled();
      }
    }
  }, [initialEventId, events, onInitialEventHandled, filterRegistrationOpen]);

  const nextUpcomingEventId = React.useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const sixDaysFromNow = new Date(today);
    sixDaysFromNow.setDate(today.getDate() + 6);
    
    const futureEvents = events.filter(ev => {
      const start = new Date(ev.start_date);
      start.setHours(0, 0, 0, 0);
      return start > today && start <= sixDaysFromNow;
    });
    
    if (futureEvents.length === 0) return null;
    
    futureEvents.sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime());
    return futureEvents[0].id;
  }, [events]);

  const handleCancelRegistration = async (event: SocietyEvent, registration: any) => {
    triggerConfirm(
      t('cancel_registration'),
      t('confirm_cancel_reg'),
      async () => {
        try {
          const response = await fetch(`/api/events/${event.id}/registrations/${registration.id}`, {
            method: 'DELETE',
            headers: {
              'Authorization': `Bearer ${token}`
            }
          });

          if (response.ok) {
            triggerToast?.(t('cancel_reg_success'), 'success');
            onRefresh?.();
            fetchEvents();
          } else {
            const errorData = await response.json();
            throw new Error(errorData.error || 'delete_error');
          }
        } catch (err: any) {
          if (err.message === 'squad_locked_contact_society') {
            triggerAlert?.(t('attention'), t('squad_locked_contact_society').replace('{{society}}', event.location || ''), () => {}, t('ok_btn'));
          } else {
            triggerToast?.(t(err.message), 'error');
          }
        }
      },
      t('confirm_delete'),
      'danger'
    );
  };

  const todayIso = React.useMemo(() => new Date().toISOString().split('T')[0], []);
  const nextYearStr = React.useMemo(() => String(new Date().getFullYear() + 1), []);

  // Events filtered without year/month constraints so Calendar navigation works across all years (e.g. 2027)
  const calendarFilteredEvents = React.useMemo(() => {
    return events.filter(ev => {
      if (restrictToSociety && user?.role === 'society') {
        const userSociety = (user.society || '').toLowerCase().trim();
        const eventLocation = (ev.location || '').toLowerCase().trim();
        const isCreator = Number(ev.created_by) === Number(user.id);
        if (eventLocation !== userSociety && !isCreator) return false;
      }
      if (filterSociety && ev.location?.toLowerCase().trim() !== filterSociety.toLowerCase().trim()) return false;
      if (filterDiscipline && normalizeDisciplineCode(ev.discipline) !== normalizeDisciplineCode(filterDiscipline)) return false;
      if (user?.role === 'admin' && filterActivation) {
        const isActivated = !!ev.is_management_enabled;
        if (filterActivation === 'activated' && !isActivated) return false;
        if (filterActivation === 'to_activate' && isActivated) return false;
      }
      if (filterRegistrationOpen) {
        if (!ev.is_management_enabled) return false;
        const evEnd = cleanDateStr(ev.end_date || ev.start_date);
        if (evEnd && evEnd < todayIso) return false;
      }
      if (!matchesEventSearch(ev)) return false;
      return true;
    });
  }, [events, restrictToSociety, user, filterSociety, filterDiscipline, filterActivation, filterRegistrationOpen, todayIso, matchesEventSearch]);

  const nextJumpEvent = React.useMemo(() => {
    return (
      calendarFilteredEvents
        .filter(ev => {
          const evEnd = cleanDateStr(ev.end_date || ev.start_date);
          return !!evEnd && evEnd >= todayIso;
        })
        .sort((a, b) => cleanDateStr(a.start_date).localeCompare(cleanDateStr(b.start_date)))[0] || null
    );
  }, [calendarFilteredEvents, todayIso]);

  useEffect(() => {
    if (viewMode !== 'calendar') {
      hasAutoJumpedCalendarRef.current = false;
      return;
    }
    if (filterMonth || hasAutoJumpedCalendarRef.current) return;
    if (nextJumpEvent?.start_date) {
      const targetIso = cleanDateStr(nextJumpEvent.start_date);
      const d = new Date(`${targetIso}T00:00:00`);
      if (!Number.isNaN(d.getTime())) {
        setCurrentMonth(new Date(d.getFullYear(), d.getMonth(), 1));
        setSelectedDay(targetIso);
        hasAutoJumpedCalendarRef.current = true;
      }
    }
  }, [viewMode, filterMonth, nextJumpEvent]);

  const hasCurrentYearUpcoming = React.useMemo(() => {
    return calendarFilteredEvents.some(ev => {
      const startYear = cleanDateStr(ev.start_date).slice(0, 4);
      const evEnd = cleanDateStr(ev.end_date || ev.start_date);
      return startYear === currentYearStr && !!evEnd && evEnd >= todayIso;
    });
  }, [calendarFilteredEvents, currentYearStr, todayIso]);

  const effectiveListYear = React.useMemo(() => {
    if (filterMonth) return '';
    if (externalFilterYear === undefined && filterYear === currentYearStr && listPeriod === 'upcoming' && !hasCurrentYearUpcoming) {
      return nextYearStr;
    }
    return filterYear;
  }, [externalFilterYear, filterMonth, filterYear, currentYearStr, nextYearStr, listPeriod, hasCurrentYearUpcoming]);

  const filteredEvents = React.useMemo(() => {
    const filtered = events.filter(ev => {
      // For results view, only show events that have results or are validated
      if (viewMode === 'results') {
        const canViewResults = user?.role === 'admin' || (user?.role === 'society' && hasSocietaAccess) || (user?.role === 'user' && hasTiratoriAccess);
        if (!canViewResults) return false;
        if (ev.status !== 'validated' && (!ev.result_count || Number(ev.result_count) === 0)) return false;
      }
      
      // Society users can see all results, but only their own events in other views if restricted
      if (viewMode !== 'results' && restrictToSociety && user?.role === 'society') {
        const userSociety = (user.society || '').toLowerCase().trim();
        const eventLocation = (ev.location || '').toLowerCase().trim();
        const isCreator = Number(ev.created_by) === Number(user.id);
        if (eventLocation !== userSociety && !isCreator) return false;
      }
      
      if (filterSociety && ev.location?.toLowerCase().trim() !== filterSociety.toLowerCase().trim()) return false;
      if (filterDiscipline && normalizeDisciplineCode(ev.discipline) !== normalizeDisciplineCode(filterDiscipline)) return false;

      if (viewMode === 'list' && !filterRegistrationOpen) {
        if (effectiveListYear && cleanDateStr(ev.start_date).slice(0, 4) !== effectiveListYear) return false;
        if (filterMonth && cleanDateStr(ev.start_date).slice(0, 7) !== filterMonth) return false;
        const evEnd = cleanDateStr(ev.end_date || ev.start_date);
        if (listPeriod === 'upcoming' && evEnd && evEnd < todayIso) return false;
        if (listPeriod === 'past' && (!evEnd || evEnd >= todayIso)) return false;
      } else {
        if (!filterMonth && filterYear && cleanDateStr(ev.start_date).slice(0, 4) !== filterYear) return false;
        if (filterMonth) {
          // ev.start_date is YYYY-MM-DD, filterMonth is YYYY-MM
          if (cleanDateStr(ev.start_date).slice(0, 7) !== filterMonth) return false;
        }
      }

      if (user?.role === 'admin' && filterActivation) {
        const isActivated = !!ev.is_management_enabled;
        if (filterActivation === 'activated' && !isActivated) return false;
        if (filterActivation === 'to_activate' && isActivated) return false;
      }
      if (filterRegistrationOpen) {
        if (!ev.is_management_enabled) return false;
        
        // Filter out past competitions for registration list
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const eventEnd = new Date(ev.end_date);
        eventEnd.setHours(23, 59, 59, 999);
        if (eventEnd < today) return false;
      }
      if (!matchesEventSearch(ev)) return false;
      return true;
    });
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const sorted = filtered.sort((a, b) => {
      if (viewMode === 'list' && !filterRegistrationOpen && listPeriod === 'past') {
        return cleanDateStr(b.start_date).localeCompare(cleanDateStr(a.start_date));
      }

      const startA = new Date(a.start_date);
      startA.setHours(0, 0, 0, 0);
      const endA = new Date(a.end_date);
      endA.setHours(0, 0, 0, 0);
      const isOngoingA = today >= startA && today <= endA;

      const startB = new Date(b.start_date);
      startB.setHours(0, 0, 0, 0);
      const endB = new Date(b.end_date);
      endB.setHours(0, 0, 0, 0);
      const isOngoingB = today >= startB && today <= endB;

      if (isOngoingA && !isOngoingB) return -1;
      if (!isOngoingA && isOngoingB) return 1;

      const isNextA = a.id === nextUpcomingEventId;
      const isNextB = b.id === nextUpcomingEventId;

      if (isNextA && !isNextB) return -1;
      if (!isNextA && isNextB) return 1;

      const isPastA = endA.getTime() < today.getTime();
      const isPastB = endB.getTime() < today.getTime();

      if (!isPastA && isPastB) return -1;
      if (isPastA && !isPastB) return 1;

      // If both are past, sort descending (newest past event first)
      if (isPastA && isPastB) {
        return startB.getTime() - startA.getTime();
      }

      // If both are future, sort ascending (closest future event first)
      return startA.getTime() - startB.getTime();
    });

    if (viewMode === 'list' && !filterRegistrationOpen && listPeriod === 'past') {
      return sorted.slice(0, 20);
    }

    return sorted;
  }, [events, filterSociety, filterDiscipline, filterYear, effectiveListYear, filterMonth, filterActivation, restrictToSociety, user, nextUpcomingEventId, viewMode, hasSocietaAccess, hasTiratoriAccess, filterRegistrationOpen, listPeriod, todayIso, matchesEventSearch]);

  const eventsGroupedByMonth = React.useMemo(() => {
    const groupsMap = new Map<string, { key: string; label: string; shortLabel: string; year: string; events: any[] }>();
    const years = new Set<string>();

    filteredEvents.forEach((ev) => {
      const dateStr = cleanDateStr(ev.start_date);
      const match = dateStr.match(/^(\d{4})-(\d{2})/);
      const key = match ? `${match[1]}-${match[2]}` : 'tbd';
      if (match) years.add(match[1]);

      let group = groupsMap.get(key);
      if (!group) {
        if (match) {
          const yearNum = parseInt(match[1], 10);
          const monthIdx = parseInt(match[2], 10) - 1;
          const d = new Date(yearNum, monthIdx, 1);
          const rawLabel = d.toLocaleDateString(language === 'it' ? 'it-IT' : 'en-GB', { month: 'long', year: 'numeric' });
          const rawShort = d.toLocaleDateString(language === 'it' ? 'it-IT' : 'en-GB', { month: 'short' }).replace('.', '');
          group = {
            key,
            label: rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1),
            shortLabel: rawShort.charAt(0).toUpperCase() + rawShort.slice(1),
            year: match[1],
            events: [],
          };
        } else {
          group = {
            key,
            label: language === 'it' ? 'Data da definire' : 'Date TBD',
            shortLabel: language === 'it' ? 'TBD' : 'TBD',
            year: '',
            events: [],
          };
        }
        groupsMap.set(key, group);
      }
      group.events.push(ev);
    });

    const showYearInPill = years.size > 1;
    return Array.from(groupsMap.values()).map((g) => ({
      ...g,
      pillLabel: showYearInPill && g.year ? `${g.shortLabel} '${g.year.slice(-2)}` : g.shortLabel,
    }));
  }, [filteredEvents, language]);

  const managedEvents = React.useMemo(() => {
    console.log('EventsManager: Calculating managedEvents', { user, eventsCount: events.length });
    if (!user) {
      console.log('EventsManager: No user, returning empty managedEvents');
      return [];
    }

    // Societies should always be able to see their own managed events
    // even if they don't have general results access
    
    const userSociety = (user.society || '').toLowerCase().trim();
    const userId = Number(user.id);

    const filtered = events.filter(ev => {
      // Base access check
      let hasAccess = false;
      if (user.role === 'admin') {
        hasAccess = true;
      } else {
        const isCreator = Number(ev.created_by) === userId;
        const eventLocation = (ev.location || '').toLowerCase().trim();
        const isSocietyLocation = userSociety !== '' && eventLocation === userSociety;
        hasAccess = isCreator || isSocietyLocation;
      }

      if (!hasAccess) return false;

      // Apply filters
      if (filterSociety && ev.location?.toLowerCase().trim() !== filterSociety.toLowerCase().trim()) return false;
      if (filterDiscipline && normalizeDisciplineCode(ev.discipline) !== normalizeDisciplineCode(filterDiscipline)) return false;
      if (filterYear && ev.start_date && ev.start_date.slice(0, 4) !== filterYear) return false;
      if (filterMonth) {
        // ev.start_date is YYYY-MM-DD, filterMonth is YYYY-MM
        if (ev.start_date.slice(0, 7) !== filterMonth) return false;
      }
      if (user?.role === 'admin' && filterActivation) {
        const isActivated = !!ev.is_management_enabled;
        if (filterActivation === 'activated' && !isActivated) return false;
        if (filterActivation === 'to_activate' && isActivated) return false;
      }
      if (filterRegistrationOpen && !ev.is_management_enabled) return false;

      if (!matchesEventSearch(ev)) return false;
      return true;
    });

    console.log('EventsManager: managedEvents filtered count:', filtered.length);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return filtered.sort((a, b) => {
      const startA = new Date(a.start_date);
      startA.setHours(0, 0, 0, 0);
      const endA = new Date(a.end_date || a.start_date);
      endA.setHours(23, 59, 59, 999);

      const startB = new Date(b.start_date);
      startB.setHours(0, 0, 0, 0);
      const endB = new Date(b.end_date || b.start_date);
      endB.setHours(23, 59, 59, 999);

      const isPastA = endA < today;
      const isPastB = endB < today;

      // 1. Past priority (Past last)
      if (!isPastA && isPastB) return -1;
      if (isPastA && !isPastB) return 1;

      // 2. Management Enabled priority (Enabled first)
      if (a.is_management_enabled && !b.is_management_enabled) return -1;
      if (!a.is_management_enabled && b.is_management_enabled) return 1;

      // 3. If both are past, sort descending (newest past event first)
      if (isPastA && isPastB) {
        return startB.getTime() - startA.getTime();
      }

      // 4. If both are future, sort ascending (closest future event first)
      return startA.getTime() - startB.getTime();
    });
  }, [events, user, hasSocietaAccess, filterSociety, filterDiscipline, filterYear, filterMonth, filterActivation, filterRegistrationOpen, matchesEventSearch]);

  const portalEvents = React.useMemo(() => {
    return managedEvents.filter(ev => ev.is_public);
  }, [managedEvents]);

  const visibleEventsCount = React.useMemo(() => {
    if (viewMode === 'managed' || viewMode === 'results') {
      return managedEvents.length;
    }
    if (viewMode === 'portal') {
      return portalEvents.length;
    }
    return filteredEvents.length;
  }, [viewMode, managedEvents.length, portalEvents.length, filteredEvents.length]);

  useEffect(() => {
    onVisibleEventsCountChange?.(visibleEventsCount);
  }, [visibleEventsCount, onVisibleEventsCountChange]);

  const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
  const firstDayOfMonth = (year: number, month: number) => {
    const day = new Date(year, month, 1).getDay();
    return day === 0 ? 6 : day - 1;
  };

  const calendarDays = React.useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const days = daysInMonth(year, month);
    const firstDay = firstDayOfMonth(year, month);
    const totalSlots = Math.ceil((days + firstDay) / 7) * 7;
    
    const calendar = [];
    for (let i = 0; i < totalSlots; i++) {
      const dayNum = i - firstDay + 1;
      if (dayNum > 0 && dayNum <= days) {
        const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
        calendar.push({ day: dayNum, date: dateStr, isCurrentMonth: true });
      } else {
        calendar.push({ day: null, date: null, isCurrentMonth: false });
      }
    }
    return calendar;
  }, [currentMonth]);

  const changeMonth = (offset: number) => {
    setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + offset, 1));
    setSelectedDay(null);
  };

  const renderFiltersPanel = () => (
    <div className="p-4 sm:p-5 bg-[#ffffff] dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 animate-in fade-in slide-in-from-top-2 duration-200 space-y-4">
      {(user?.role === 'admin' || user?.role === 'society') && (
        <div className="relative">
          <i className="fas fa-search absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 text-xs"></i>
          <input
            type="text"
            value={filterSearch}
            onChange={(e) => setFilterSearch(e.target.value)}
            placeholder={language === 'it' ? 'Cerca per nome gara, società o codice (es. GAR-2026-0001)...' : 'Search by event name, club, or code (e.g. GAR-2026-0001)...'}
            className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl pl-9 pr-8 py-2.5 text-neutral-900 dark:text-[#ffffff] text-xs font-semibold focus:border-orange-600 outline-none transition-colors"
          />
          {filterSearch && (
            <button
              type="button"
              onClick={() => setFilterSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-orange-500 text-xs"
              aria-label={language === 'it' ? 'Pulisci ricerca' : 'Clear search'}
            >
              <i className="fas fa-times"></i>
            </button>
          )}
        </div>
      )}
      <div className={`grid grid-cols-1 ${restrictToSociety && user?.role === 'society' ? 'sm:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-4'} gap-4`}>
        {!(restrictToSociety && user?.role === 'society') && (
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 flex items-center gap-1.5">
              <i className="fas fa-building text-[#c2410c] dark:text-[#fb923c] text-[10px]"></i>
              {t('society_label')}
            </label>
            <SocietySearch
              value={filterSociety}
              onChange={setFilterSociety}
              societies={societies}
              placeholder={t('all_societies')}
            />
          </div>
        )}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 flex items-center gap-1.5">
            <i className="fas fa-crosshairs text-[#c2410c] dark:text-[#fb923c] text-[10px]"></i>
            {t('discipline')}
          </label>
          <div className="relative">
            <select
              value={filterDiscipline}
              onChange={e => setFilterDiscipline(e.target.value)}
              className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-neutral-900 dark:text-[#ffffff] text-xs font-semibold focus:border-orange-600 outline-none transition-colors appearance-none cursor-pointer"
            >
              <option value="">{t('all_disciplines')}</option>
              {Object.values(Discipline).filter(d => (d as string) !== Discipline.TRAINING && (d as string) !== 'Allenamento / Pratica').map(d => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-400">
              <i className="fas fa-chevron-down text-[10px]"></i>
            </div>
          </div>
        </div>
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 flex items-center gap-1.5">
            <i className="fas fa-calendar text-[#c2410c] dark:text-[#fb923c] text-[10px]"></i>
            {t('year_label')}
          </label>
          <div className="relative">
            <select
              value={filterYear}
              onChange={e => setFilterYear(e.target.value)}
              className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-neutral-900 dark:text-[#ffffff] text-xs font-semibold focus:border-orange-600 outline-none transition-colors appearance-none cursor-pointer"
            >
              <option value="">{language === 'it' ? 'Tutti gli anni' : 'All years'}</option>
              {yearOptions.map(y => (
                <option key={y} value={y.toString()}>{y}</option>
              ))}
            </select>
            <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-400">
              <i className="fas fa-chevron-down text-[10px]"></i>
            </div>
          </div>
        </div>
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 flex items-center gap-1.5">
            <i className="fas fa-calendar-alt text-[#c2410c] dark:text-[#fb923c] text-[10px]"></i>
            {t('month_label')}
          </label>
          <div className="relative">
            <select
              value={filterMonth}
              onChange={e => setFilterMonth(e.target.value)}
              className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-neutral-900 dark:text-[#ffffff] text-xs font-semibold focus:border-orange-600 outline-none transition-colors appearance-none cursor-pointer"
            >
              <option value="">{t('all_months')}</option>
              {monthOptions.map(opt => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-400">
              <i className="fas fa-chevron-down text-[10px]"></i>
            </div>
          </div>
        </div>
      </div>

      {hasActiveFilters && (
        <div className="flex justify-end pt-3 mt-3 border-t border-neutral-200 dark:border-neutral-800">
          <button
            type="button"
            onClick={() => { setFilterSociety(''); setFilterDiscipline(''); setFilterYear(''); setFilterMonth(''); }}
            className="text-xs font-semibold text-[#c2410c] dark:text-[#fb923c] hover:underline flex items-center gap-1.5"
          >
            <i className="fas fa-undo-alt text-[10px]"></i>
            {t('reset_filters')}
          </button>
        </div>
      )}
    </div>
  );

  const renderResultsHeader = () => {
    const isAdmin = user?.role === 'admin';
    const isSociety = user?.role === 'society';
    const showTabs = isAdmin || (isSociety && hasSocietaAccess);
    const managedLabel = isSociety ? 'Le mie gare' : (t('management_tab') || 'Gestione');
    const activeLiveCount = managedEvents.filter((ev) => ev.is_management_enabled && !isPastEvent(ev)).length;

    return (
      <div className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {showTabs ? (
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 overflow-x-auto no-scrollbar max-w-full self-start">
              <button
                type="button"
                onClick={() => setViewMode('managed')}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap shrink-0 ${
                  viewMode === 'managed' || viewMode === 'results'
                    ? 'bg-orange-600 text-[#ffffff] shadow-sm'
                    : 'text-neutral-500 dark:text-neutral-400 hover:text-orange-600 dark:hover:text-orange-500'
                }`}
              >
                <i className="fas fa-tasks text-[10px]"></i>
                <span>{managedLabel}</span>
                <span className={`font-mono text-[10px] tabular-nums ${viewMode === 'managed' || viewMode === 'results' ? 'text-[#ffffff]/80' : 'text-neutral-500 dark:text-neutral-400'}`}>
                  {managedEvents.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('portal')}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap shrink-0 ${
                  viewMode === 'portal'
                    ? 'bg-orange-600 text-[#ffffff] shadow-sm'
                    : 'text-neutral-500 dark:text-neutral-400 hover:text-orange-600 dark:hover:text-orange-500'
                }`}
              >
                <i className="fas fa-globe text-[10px]"></i>
                <span>Sul portale</span>
                <span className={`font-mono text-[10px] tabular-nums ${viewMode === 'portal' ? 'text-[#ffffff]/80' : 'text-neutral-500 dark:text-neutral-400'}`}>
                  {portalEvents.length}
                </span>
              </button>
            </div>
          ) : (
            <div />
          )}

          <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
            <div className="bg-[#ffffff] dark:bg-neutral-900 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800 flex items-center shrink-0">
              <div className="px-3 py-1 border-r border-neutral-200 dark:border-neutral-800">
                <p className="text-[8px] text-neutral-500 dark:text-neutral-400 font-black uppercase tracking-widest leading-none">
                  {isSociety ? 'Tue gare' : 'Totale'}
                </p>
                <p className="text-xs font-black text-neutral-900 dark:text-[#ffffff] mt-1 leading-none tabular-nums">
                  {viewMode === 'portal' ? portalEvents.length : managedEvents.length}
                </p>
              </div>
              <div className="px-3 py-1">
                <p className="text-[8px] text-orange-500 font-black uppercase tracking-widest leading-none">
                  {viewMode === 'portal' ? 'ODT attivi' : 'Attive'}
                </p>
                <p className="text-xs font-black text-neutral-900 dark:text-[#ffffff] mt-1 leading-none tabular-nums">
                  {viewMode === 'portal' ? portalEvents.filter((ev) => ev.is_odt_public).length : activeLiveCount}
                </p>
              </div>
            </div>

            {!hasExternalFilters && hasActiveFilters && (
              <button
                type="button"
                onClick={() => { setFilterSociety(''); setFilterDiscipline(''); setFilterYear(''); setFilterMonth(''); }}
                className="px-3 py-2 text-[10px] font-black uppercase tracking-widest text-neutral-500 dark:text-neutral-400 hover:text-orange-500 transition-colors whitespace-nowrap"
              >
                Reimposta
              </button>
            )}

            {!hasExternalFilters && (
              <button
                type="button"
                onClick={() => setShowFilters(!showFilters)}
                className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all whitespace-nowrap shrink-0 ${
                  showFilters || hasActiveFilters
                    ? 'bg-orange-600/10 border-orange-500/40 text-orange-600 dark:text-orange-500'
                    : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-orange-600 dark:hover:text-orange-500 hover:border-neutral-300 dark:hover:border-neutral-700'
                }`}
              >
                <i className="fas fa-sliders-h text-[10px]"></i>
                <span>Filtri{hasActiveFilters ? ' •' : ''}</span>
              </button>
            )}
          </div>
        </div>

        {hideHeader && !hasExternalFilters && !showForm && showFilters && renderFiltersPanel()}
      </div>
    );
  };

  const renderManagedView = () => {
    return (
      <div className="space-y-6 animate-in fade-in duration-200">
        {renderResultsHeader()}

        {managedEvents.length === 0 ? (
          <div className="text-center py-20 bg-neutral-50 dark:bg-neutral-900/40 rounded-2xl border-2 border-dashed border-neutral-200 dark:border-neutral-800 px-6">
            <div className="w-12 h-12 rounded-xl bg-orange-600/15 text-orange-500 flex items-center justify-center text-xl mx-auto mb-3">
              <i className="fas fa-calendar-times"></i>
            </div>
            <h4 className="text-base font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight mb-1">
              {hasActiveFilters ? 'Nessuna gara corrisponde ai filtri' : t('no_managed_events')}
            </h4>
            <p className="text-neutral-500 dark:text-neutral-400 text-sm font-medium max-w-md mx-auto">
              {hasActiveFilters ? 'Prova a modificare o reimpostare i filtri per vedere le altre gare.' : t('no_managed_events_desc')}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => { setFilterSociety(''); setFilterDiscipline(''); setFilterYear(''); setFilterMonth(''); }}
                className="mt-4 px-5 py-2.5 rounded-2xl bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-[10px] font-black uppercase tracking-widest transition-all"
              >
                Reimposta filtri
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6">
            {managedEvents.map((ev) => {
              const isPast = isPastEvent(ev);
              const isActivated = Boolean(ev.is_management_enabled);
              const canOpen = isActivated || user?.role === 'admin';
              const canEdit = user?.role === 'admin' || (user?.role === 'society' && ev.location === user?.society);

              return (
                <div
                  key={ev.id}
                  className={`border rounded-2xl p-4 sm:p-6 flex flex-col h-full transition-all duration-300 ${
                    isActivated && !isPast
                      ? 'bg-green-50/70 dark:bg-green-500/5 border-green-500/30 shadow-sm'
                      : isPast
                        ? 'bg-neutral-50 dark:bg-neutral-900/40 border-neutral-200 dark:border-neutral-800 opacity-85 hover:opacity-100'
                        : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 shadow-sm'
                  }`}
                >
                  <div className="flex justify-between items-start gap-2 mb-3">
                    <div className="flex items-center flex-wrap gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-[9px] font-black text-neutral-600 dark:text-neutral-400 uppercase tracking-widest border border-neutral-200 dark:border-neutral-700">
                        {getDisciplineAcronym(ev.discipline)}
                      </span>
                      {ev.status === 'validated' ? (
                        <span className="px-2 py-0.5 rounded bg-green-500/10 text-[9px] font-black text-green-600 dark:text-green-500 uppercase tracking-widest border border-green-500/20">
                          {t('finished_label')}
                        </span>
                      ) : isActivated ? (
                        <span className="px-2 py-0.5 rounded bg-green-500/10 text-[9px] font-black text-green-600 dark:text-green-500 uppercase tracking-widest border border-green-500/20 flex items-center gap-1">
                          <i className="fas fa-check-circle text-[8px]"></i>
                          {t('live_label')}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-amber-500/10 text-[9px] font-black text-amber-600 dark:text-amber-500 uppercase tracking-widest border border-amber-500/20">
                          In attesa
                        </span>
                      )}
                      {ev.is_public && (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-[9px] font-black text-emerald-600 dark:text-emerald-500 uppercase tracking-widest border border-emerald-500/20">
                          Portale
                        </span>
                      )}
                      <EventCodeBadge event={ev} user={user} />
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleEdit(ev)}
                        title={t('edit_competition')}
                        aria-label={t('edit_competition')}
                        className="w-8 h-8 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 hover:bg-orange-600 hover:text-[#ffffff] border border-neutral-200 dark:border-neutral-700 flex items-center justify-center shrink-0 transition-all"
                      >
                        <i className="fas fa-pen text-[10px]"></i>
                      </button>
                    )}
                  </div>

                  <h4 className="text-base sm:text-lg font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight leading-tight mb-3 line-clamp-2">
                    {ev.name}
                  </h4>

                  <div className="space-y-1.5 mb-5">
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-2 font-medium">
                      <i className="far fa-calendar text-orange-500/70 w-3.5 text-center"></i>
                      <span className="tabular-nums">
                        {new Date(ev.start_date || '').toLocaleDateString(language === 'it' ? 'it-IT' : 'en-US')}
                        {ev.end_date && ev.end_date !== ev.start_date && (
                          <> - {new Date(ev.end_date).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-US')}</>
                        )}
                      </span>
                    </p>
                    {ev.location && user?.role === 'admin' && (
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-2 font-medium">
                        <i className="fas fa-map-marker-alt text-orange-500/70 w-3.5 text-center"></i>
                        <span className="truncate">{ev.location}</span>
                      </p>
                    )}
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-2 font-medium">
                      <i className="fas fa-users text-orange-500/70 w-3.5 text-center"></i>
                      <span className="tabular-nums">
                        {ev.registration_count || 0} iscritti · {ev.targets} piattelli
                      </span>
                    </p>
                  </div>

                  <div className="mt-auto space-y-2">
                    {!isActivated && user?.role !== 'admin' && (
                      <p className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                        <i className="far fa-clock text-[10px]"></i>
                        <span>{t('management_pending_activation')}</span>
                      </p>
                    )}

                    {(() => {
                      const disabledBtnClass =
                        'bg-neutral-100 dark:bg-neutral-800/50 border-neutral-200 dark:border-neutral-800 text-neutral-400 dark:text-neutral-500 cursor-not-allowed shadow-none';
                      const canToggleOdt = canOpen || Boolean(ev.is_odt_public);
                      const canTogglePortal = canOpen || Boolean(ev.is_public);
                      return (
                        <>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (!canOpen) {
                                  triggerToast?.(t('competition_not_activated_desc'), 'info');
                                  return;
                                }
                                setInitialManagementTab('registrations');
                                setManagingEventDetail(ev);
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              disabled={!canOpen}
                              className={`py-2.5 px-2.5 rounded-xl text-[10px] font-bold uppercase tracking-wide transition-all border flex items-center justify-center gap-1.5 whitespace-nowrap ${
                                canOpen
                                  ? 'bg-orange-600 hover:bg-orange-500 border-orange-600 text-[#ffffff] shadow-sm'
                                  : disabledBtnClass
                              }`}
                            >
                              <i className="fas fa-users-cog text-[10px]"></i>
                              <span className="truncate">{t('manage_competition')}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                if (!canOpen) {
                                  triggerToast?.(t('competition_not_activated_desc'), 'info');
                                  return;
                                }
                                setInitialManagementTab('results');
                                setManagingEventDetail(ev);
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              disabled={!canOpen}
                              className={`py-2.5 px-2.5 rounded-xl text-[10px] font-bold uppercase tracking-wide transition-all border flex items-center justify-center gap-1.5 whitespace-nowrap ${
                                canOpen
                                  ? 'bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 border-neutral-200 dark:border-neutral-700 text-neutral-800 dark:text-[#ffffff]'
                                  : disabledBtnClass
                              }`}
                            >
                              <i className={`fas fa-trophy text-[10px] ${canOpen ? 'text-orange-500' : ''}`}></i>
                              <span className="truncate">{t('rankings')}</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={!canToggleOdt}
                              onClick={() => {
                                if (!canToggleOdt) {
                                  triggerToast?.(t('competition_not_activated_desc'), 'info');
                                  return;
                                }
                                handleToggleOdt(ev);
                              }}
                              title={!canToggleOdt ? t('competition_not_activated_desc') : (ev.is_odt_public ? t('remove_odt') : t('publish_odt'))}
                              className={`py-2 px-2 rounded-xl text-[9px] font-bold uppercase tracking-wide transition-all border flex items-center justify-center gap-1.5 whitespace-nowrap ${
                                !canToggleOdt
                                  ? disabledBtnClass
                                  : ev.is_odt_public
                                    ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/30 hover:bg-indigo-600 hover:text-[#ffffff]'
                                    : 'bg-transparent text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 hover:text-orange-500'
                              }`}
                            >
                              <i className={`fas ${ev.is_odt_public ? 'fa-eye' : 'fa-users'} text-[9px] shrink-0`}></i>
                              <span className="truncate">{ev.is_odt_public ? t('remove_odt') : t('publish_odt')}</span>
                            </button>

                            <button
                              type="button"
                              disabled={!canTogglePortal}
                              onClick={() => {
                                if (!canTogglePortal) {
                                  triggerToast?.(t('competition_not_activated_desc'), 'info');
                                  return;
                                }
                                handleTogglePublic(ev);
                              }}
                              title={!canTogglePortal ? t('competition_not_activated_desc') : (ev.is_public ? t('remove_from_portal') : t('publish_to_portal'))}
                              className={`py-2 px-2 rounded-xl text-[9px] font-bold uppercase tracking-wide transition-all border flex items-center justify-center gap-1.5 whitespace-nowrap ${
                                !canTogglePortal
                                  ? disabledBtnClass
                                  : ev.is_public
                                    ? 'bg-red-500/10 text-red-600 dark:text-red-500 border-red-500/20 hover:bg-red-500 hover:text-[#ffffff]'
                                    : 'bg-green-500/10 text-green-600 dark:text-green-500 border-green-500/20 hover:bg-green-600 hover:text-[#ffffff]'
                              }`}
                            >
                              <i className={`fas ${ev.is_public ? 'fa-eye-slash' : 'fa-share-alt'} text-[9px] shrink-0`}></i>
                              <span className="truncate">{ev.is_public ? t('remove_from_portal') : t('publish_to_portal')}</span>
                            </button>
                          </div>

                          {canAccessTvBoard(appSettings, user, societies, ev.location) && (
                            <button
                              type="button"
                              onClick={() =>
                                window.dispatchEvent(
                                  new CustomEvent('open-tv-board', { detail: { eventId: ev.id } })
                                )
                              }
                              className="w-full py-2 px-2.5 rounded-xl text-[9px] font-bold uppercase tracking-wide transition-all border bg-orange-500/10 text-orange-600 dark:text-orange-500 border-orange-500/25 hover:bg-orange-600 hover:text-[#ffffff] flex items-center justify-center gap-1.5 whitespace-nowrap"
                            >
                              <i className="fas fa-tv text-[9px] shrink-0"></i>
                              <span className="truncate">Tabellone TV</span>
                            </button>
                          )}
                        </>
                      );
                    })()}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderPortalView = () => {
    const portalUrl = typeof window !== 'undefined' ? `${window.location.origin}/portal` : '/portal';
    const odtCount = portalEvents.filter((ev) => ev.is_odt_public).length;

    return (
      <div className="space-y-6 animate-in fade-in duration-200">
        {renderResultsHeader()}

        <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
          <div className="space-y-0.5 min-w-0">
            <div className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center flex-wrap gap-x-2 gap-y-0.5">
              <span>Portale pubblico risultati</span>
              <span className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-widest tabular-nums">
                · {portalEvents.length} gare · {odtCount} ODT attivi
              </span>
            </div>
            <div className="text-xs font-mono text-neutral-500 dark:text-neutral-400 truncate">
              {portalUrl}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard
                  .writeText(portalUrl)
                  .then(() => triggerToast?.(t('portal_link_copied') || 'Link portale copiato', 'success'))
                  .catch(() => triggerToast?.('Impossibile copiare il link', 'error'));
              }}
              className="px-4 py-2.5 rounded-2xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700 text-neutral-800 dark:text-[#ffffff] text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 transition-all whitespace-nowrap"
            >
              <i className="fas fa-copy text-orange-500 text-[10px]"></i>
              <span>Copia link</span>
            </button>

            <a
              href="/portal"
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 rounded-2xl bg-green-600 hover:bg-green-500 text-[#ffffff] text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 transition-all whitespace-nowrap shadow-sm"
            >
              <i className="fas fa-external-link-alt text-[10px]"></i>
              <span>Apri Portale</span>
            </a>
          </div>
        </div>

        {portalEvents.length === 0 ? (
          <div className="text-center py-20 bg-neutral-50 dark:bg-neutral-900/40 rounded-2xl border-2 border-dashed border-neutral-200 dark:border-neutral-800 px-6">
            <div className="w-12 h-12 rounded-xl bg-green-500/10 text-green-600 dark:text-green-500 flex items-center justify-center text-xl mx-auto mb-3">
              <i className="fas fa-globe"></i>
            </div>
            <h4 className="text-base font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight mb-1">{t('no_portal_events')}</h4>
            <p className="text-neutral-500 dark:text-neutral-400 text-sm font-medium max-w-md mx-auto">
              {t('no_portal_events_desc')}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6">
            {portalEvents.map((ev) => {
              const isPast = isPastEvent(ev);
              return (
                <div
                  key={ev.id}
                  className={`border rounded-2xl p-4 sm:p-6 flex flex-col h-full transition-all duration-300 ${
                    isPast
                      ? 'bg-neutral-50 dark:bg-neutral-900/40 border-neutral-200 dark:border-neutral-800 opacity-85 hover:opacity-100'
                      : 'bg-green-50/70 dark:bg-green-500/5 border-green-500/30 shadow-sm'
                  }`}
                >
                  <div className="flex items-center flex-wrap gap-1.5 mb-3">
                    <span className="px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-[9px] font-black text-neutral-600 dark:text-neutral-400 uppercase tracking-widest border border-neutral-200 dark:border-neutral-700">
                      {getDisciplineAcronym(ev.discipline)}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-green-500/10 text-[9px] font-black text-green-600 dark:text-green-500 uppercase tracking-widest border border-green-500/20">
                      Sul portale
                    </span>
                    {ev.is_odt_public && (
                      <span className="px-2 py-0.5 rounded bg-indigo-500/10 text-[9px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest border border-indigo-500/20">
                        ODT pubblico
                      </span>
                    )}
                  </div>

                  <h4 className="text-base sm:text-lg font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight leading-tight mb-3 line-clamp-2">
                    {ev.name}
                  </h4>

                  <div className="space-y-1.5 mb-5">
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-2 font-medium">
                      <i className="far fa-calendar text-orange-500/70 w-3.5 text-center"></i>
                      <span className="tabular-nums">
                        {new Date(ev.start_date || '').toLocaleDateString(language === 'it' ? 'it-IT' : 'en-US')}
                        {ev.end_date && ev.end_date !== ev.start_date && (
                          <> - {new Date(ev.end_date).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-US')}</>
                        )}
                      </span>
                    </p>
                    {ev.location && user?.role === 'admin' && (
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-2 font-medium">
                        <i className="fas fa-map-marker-alt text-orange-500/70 w-3.5 text-center"></i>
                        <span className="truncate">{ev.location}</span>
                      </p>
                    )}
                  </div>

                  <div className="mt-auto space-y-2">
                    {(ev.is_management_enabled || user?.role === 'admin') && (
                      <button
                        type="button"
                        onClick={() => {
                          setInitialManagementTab('results');
                          setManagingEventDetail(ev);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="w-full py-2.5 px-3 rounded-2xl bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-1.5 transition-all"
                      >
                        <i className="fas fa-trophy text-[10px]"></i>
                        <span>Apri risultati e gestione</span>
                      </button>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleOdt(ev)}
                        className={`py-2 px-2.5 rounded-xl text-[9px] font-black uppercase tracking-wider transition-all border flex items-center justify-center gap-1.5 ${
                          ev.is_odt_public
                            ? 'bg-indigo-600 hover:bg-indigo-500 text-[#ffffff] border-indigo-600'
                            : 'bg-transparent text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-800 hover:border-indigo-500/40 hover:text-indigo-500'
                        }`}
                      >
                        <i className={`fas ${ev.is_odt_public ? 'fa-eye-slash' : 'fa-users'} text-[9px]`}></i>
                        <span className="truncate">{ev.is_odt_public ? t('remove_odt') : t('publish_odt')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleTogglePublic(ev)}
                        className={`py-2 px-2.5 rounded-xl text-[9px] font-black uppercase tracking-wider transition-all border flex items-center justify-center gap-1.5 ${
                          ev.is_public
                            ? 'bg-red-500/10 text-red-600 dark:text-red-500 border-red-500/20 hover:bg-red-500 hover:text-[#ffffff]'
                            : 'bg-green-600 hover:bg-green-500 text-[#ffffff] border-green-600'
                        }`}
                      >
                        <i className={`fas ${ev.is_public ? 'fa-eye-slash' : 'fa-share-alt'} text-[9px]`}></i>
                        <span className="truncate">{ev.is_public ? t('remove_from_portal') : t('publish_to_portal')}</span>
                      </button>
                    </div>

                    {canAccessTvBoard(appSettings, user, societies, ev.location) && (
                      <button
                        type="button"
                        onClick={() =>
                          window.dispatchEvent(
                            new CustomEvent('open-tv-board', { detail: { eventId: ev.id } })
                          )
                        }
                        className="w-full py-2 px-2.5 rounded-xl text-[9px] font-black uppercase tracking-wider transition-all border bg-orange-500/10 text-orange-500 border-orange-500/25 hover:bg-orange-600 hover:text-white flex items-center justify-center gap-1.5"
                      >
                        <i className="fas fa-tv text-[9px]"></i>
                        <span className="truncate">Tabellone TV</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const isDateInRange = (dateStr: string, ev: SocietyEvent) => {
    const start = cleanDateStr(ev.start_date);
    const end = cleanDateStr(ev.end_date || ev.start_date);
    return !!start && dateStr >= start && dateStr <= (end || start);
  };

  const eventsByDate = React.useMemo(() => {
    const map: Record<string, SocietyEvent[]> = {};
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const days = new Date(year, month + 1, 0).getDate();
    
    for (let d = 1; d <= days; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      calendarFilteredEvents.forEach(ev => {
        if (isDateInRange(dateStr, ev)) {
          if (!map[dateStr]) map[dateStr] = [];
          map[dateStr].push(ev);
        }
      });
    }
    return map;
  }, [calendarFilteredEvents, currentMonth]);

  const isPastEvent = (ev: SocietyEvent) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const endDate = new Date(ev.end_date);
    endDate.setHours(0, 0, 0, 0);
    return endDate.getTime() < today.getTime();
  };

  // Form states
  const [name, setName] = useState('');
  const [type, setType] = useState('Regionale');
  const [visibility, setVisibility] = useState('Gara di Società');
  const [discipline, setDiscipline] = useState<Discipline>(Discipline.CK);
  const [location, setLocation] = useState(user?.role === 'society' ? user.society : '');
  const [targets, setTargets] = useState<number>(50);
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [cost, setCost] = useState('');
  const [notes, setNotes] = useState('');
  const [posterUrl, setPosterUrl] = useState('');
  const [registrationLink, setRegistrationLink] = useState('');
  const [rankingPreferenceOverride, setRankingPreferenceOverride] = useState<'categoria' | 'qualifica' | null>(null);
  const [hasSocietyRanking, setHasSocietyRanking] = useState(false);
  const [hasTeamRanking, setHasTeamRanking] = useState(false);
  const [totalFields, setTotalFields] = useState<number>(1);
  const [useFieldsCapacity, setUseFieldsCapacity] = useState<boolean>(false);
  const [showTimeSlotToShooters, setShowTimeSlotToShooters] = useState<boolean>(true);
  const [startTime, setStartTime] = useState<string>('08:00');
  const [endTime, setEndTime] = useState<string>('18:00');
  const [isPublic, setIsPublic] = useState(false);

  useEffect(() => {
    if (initialEvents && initialEvents.length > 0 && events.length === 0) {
      setEvents(initialEvents);
      setLoading(false);
    }
  }, [initialEvents]);

  // Assist target count and field setup based on discipline
  useEffect(() => {
    if (discipline === Discipline.DCK) {
      if (targets % 50 !== 0) {
        setTargets(100);
        setTotalFields(2);
      } else {
        setTotalFields(Math.max(1, Math.ceil(targets / 50)));
      }
    } else {
      setTotalFields(Math.max(1, Math.ceil(targets / 25)));
    }
  }, [discipline]);

  const fetchEvents = async (signal?: AbortSignal) => {
    console.log('EventsManager: fetchEvents called', { hasToken: !!token });
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const res = await fetch('/api/events', {
        headers: { 'Authorization': `Bearer ${token}` },
        signal
      });
      console.log('EventsManager: fetchEvents response status:', res.status);
      if (res.ok) {
        const data = await res.json();
        console.log('EventsManager: fetchEvents data received, count:', data.length);
        setEvents(data);
      } else {
        console.error('EventsManager: fetchEvents failed with status:', res.status);
      }
    } catch (err: any) {
      if (err.name === 'AbortError') return;
      if (err instanceof Error && err.message !== 'Failed to fetch') {
        console.error('Error fetching events:', err);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchEvents(controller.signal);

    // Auto-refresh events list every 60 seconds to keep data updated
    // Only refresh if no form or modal is open to avoid unexpected UI resets
    const intervalId = setInterval(() => {
      if (!showForm && !editingEvent && !selectedEvent && !managingResultsEvent && !managingSquadsEvent && !registeringEvent && !managingEventDetail) {
        fetchEvents();
      }
    }, 60000);

    return () => {
      controller.abort();
      clearInterval(intervalId);
    };
  }, [token, showForm, editingEvent, selectedEvent, managingResultsEvent, managingSquadsEvent, registeringEvent, managingEventDetail]);

  useEffect(() => {
    if (managingResultsEvent) {
      const updated = events.find(e => e.id === managingResultsEvent.id);
      if (updated) setManagingResultsEvent(updated);
    }
    if (viewingResultsEvent) {
      const updated = events.find(e => e.id === viewingResultsEvent.id);
      if (updated) setViewingResultsEvent(updated);
    }
    if (managingEventDetail) {
      const updated = events.find(e => e.id === managingEventDetail.id);
      if (updated) setManagingEventDetail(updated);
    }
  }, [events]);

  const handleEdit = (ev: SocietyEvent) => {
    setEditingEvent(ev);
    setName(ev.name);
    setType(ev.type);
    setVisibility(ev.visibility);
    setDiscipline((normalizeDisciplineCode(ev.discipline) || Discipline.CK) as Discipline);
    setLocation(ev.location);
    setTargets(ev.targets);
    setStartDate(ev.start_date);
    setEndDate(ev.end_date);
    setCost(ev.cost || '');
    setNotes(ev.notes || '');
    setPosterUrl(ev.poster_url || '');
    setRegistrationLink(ev.registration_link || '');
    setRankingPreferenceOverride(ev.ranking_preference_override || null);
    setHasSocietyRanking(ev.has_society_ranking || false);
    setHasTeamRanking(ev.has_team_ranking || false);
    
    // Auto-calculate fields based on targets: 1 field per 25 targets
    const calculated = Math.max(1, Math.ceil((ev.targets || 0) / 25));
    setTotalFields(calculated);
    setUseFieldsCapacity(ev.use_fields_capacity || false);
    setShowTimeSlotToShooters(ev.show_time_slot_to_shooters !== false);
    setStartTime(ev.start_time || '08:00');
    setEndTime(ev.end_time || '18:00');
    
    setIsPublic(ev.is_public || false);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleReopen = async (eventId: string) => {
    triggerConfirm(
      t('reopen_competition_title'),
      t('confirm_reopen_competition'),
      async () => {
        try {
          const res = await fetch(`/api/events/${eventId}/reopen`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (res.ok) {
            fetchEvents();
          } else {
            const err = await res.json();
            if (triggerToast) {
              triggerToast(err.error || t('error_reopening_competition'), 'error');
            }
          }
        } catch (err) {
          console.error('Error reopening event:', err);
          if (triggerToast) {
            triggerToast(t('error_reopening_competition'), 'error');
          }
        }
      },
      t('reopen'),
      'primary'
    );
  };

  const resetForm = () => {
    setEditingEvent(null);
    setName('');
    setType('Regionale');
    setVisibility('Gara di Società');
    setDiscipline(Discipline.CK);
    setLocation(user?.role === 'society' ? user.society : '');
    setTargets(50);
    setStartDate(new Date().toISOString().split('T')[0]);
    setEndDate(new Date().toISOString().split('T')[0]);
    setCost('');
    setNotes('');
    setPosterUrl('');
    setRegistrationLink('');
    setRankingPreferenceOverride(null);
    setHasSocietyRanking(false);
    setHasTeamRanking(false);
    setTotalFields(1);
    setUseFieldsCapacity(false);
    setShowTimeSlotToShooters(true);
    setStartTime('08:00');
    setEndTime('18:00');
    setIsPublic(false);
    setShowForm(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    
    const eventData = {
      id: editingEvent ? editingEvent.id : (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 11) + Date.now().toString(36)),
      name,
      type,
      visibility,
      discipline,
      location,
      targets,
      start_date: startDate,
      end_date: endDate,
      cost,
      notes,
      poster_url: posterUrl,
      registration_link: registrationLink,
      ranking_preference_override: rankingPreferenceOverride,
      has_society_ranking: hasSocietyRanking,
      has_team_ranking: hasTeamRanking,
      total_fields: totalFields,
      total_rounds: totalFields,
      use_fields_capacity: useFieldsCapacity,
      show_time_slot_to_shooters: showTimeSlotToShooters,
      start_time: startTime,
      end_time: endTime,
      is_public: isPublic
    };

    try {
      const res = await fetch(editingEvent ? `/api/events/${editingEvent.id}` : '/api/events', {
        method: editingEvent ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(eventData)
      });

      if (res.ok) {
        fetchEvents();
        resetForm();
      } else {
        const errorData = await res.json();
        if (triggerToast) {
          triggerToast(`${t('error_label')}: ${errorData.error || res.statusText}`, 'error');
        } else {
          console.error(`Errore: ${errorData.error || res.statusText}`);
        }
      }
    } catch (err) {
      console.error('Error saving event:', err);
      if (triggerToast) {
        triggerToast(t('network_error_save'), 'error');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePublic = async (ev: SocietyEvent) => {
    if (user?.role !== 'admin' && !ev.is_management_enabled && !ev.is_public) {
      triggerToast?.(t('competition_not_activated_desc'), 'info');
      return;
    }
    triggerConfirm(
      t('rankings_results_title'),
      ev.is_public 
        ? t('remove_from_portal_confirm').replace('{{name}}', ev.name)
        : t('publish_to_portal_confirm').replace('{{name}}', ev.name),
      async () => {
        try {
          const res = await fetch(`/api/events/${ev.id}/toggle-public`, {
            method: 'PATCH',
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (res.ok) {
            const data = await res.json();
            setEvents(prev => prev.map(e => e.id === ev.id ? { ...e, is_public: data.is_public, region: data.region } : e));
            triggerToast?.(data.is_public ? t('competition_published_success') : t('competition_removed_success'), 'success');
          } else {
            const err = await res.json();
            triggerToast?.(err.error || t('error_during_publication'), 'error');
          }
        } catch {
          triggerToast?.(t('network_error_publication'), 'error');
        }
      }
    );
  };

  const handleToggleOdt = async (ev: SocietyEvent) => {
    if (user?.role !== 'admin' && !ev.is_management_enabled && !ev.is_odt_public) {
      triggerToast?.(t('competition_not_activated_desc'), 'info');
      return;
    }
    try {
      const res = await fetch(`/api/events/${ev.id}/toggle-odt`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setEvents(prev => prev.map(e => e.id === ev.id ? { ...e, is_odt_public: data.is_odt_public } : e));
        triggerToast?.(data.is_odt_public ? t('odt_published_success') : t('odt_removed_success'), 'success');
      } else {
        const err = await res.json();
        triggerToast?.(err.error || t('error_label'), 'error');
      }
    } catch {
      triggerToast?.(t('error_label'), 'error');
    }
  };

  const handleDelete = (id: string) => {
    triggerConfirm(
      t('delete_event_title'),
      t('confirm_delete_event'),
      async () => {
        try {
          const res = await fetch(`/api/events/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (res.ok) {
            setEvents(events.filter(e => e.id !== id));
          } else {
            const errorData = await res.json();
            if (triggerToast) {
              triggerToast(`${t('error_label')}: ${errorData.error || res.statusText}`, 'error');
            }
          }
        } catch (err) {
          console.error('Error deleting event:', err);
        }
      },
      t('delete'),
      'danger'
    );
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const compressedBase64 = await compressImage(file, 800, 800, 0.7); // Posters can be 800x800 max
        setPosterUrl(compressedBase64);
      } catch (err) {
        console.error('Failed to compress poster image:', err);
        if (file.size > 5 * 1024 * 1024) {
          if (triggerToast) {
            triggerToast(t('file_too_large_error'), 'error');
          }
          return;
        }
        const reader = new FileReader();
        reader.onloadend = () => {
          setPosterUrl(reader.result as string);
        };
        reader.readAsDataURL(file);
      }
    }
  };

  const handleExportExcel = async () => {
    if (filteredEvents.length === 0) {
      if (triggerToast) {
        triggerToast(t('no_events_to_export'), 'info');
      }
      return;
    }

    const XLSX = await import('xlsx');
    const exportData = filteredEvents.map(ev => ({
      [t('competition_name_label')]: ev.name,
      [t('competition_type')]: ev.type,
      [t('visibility')]: ev.visibility,
      [t('discipline_label')]: getDisciplineAcronym(ev.discipline),
      [t('society_label')]: ev.location,
      [t('targets')]: ev.targets,
      [t('begin_date')]: ev.start_date,
      [t('end_date')]: ev.end_date,
      [t('cost')]: ev.cost || '',
      [t('notes')]: ev.notes || '',
      [t('registration_link_label')]: ev.registration_link || ''
    }));

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, t('events_tab_name'));
    XLSX.writeFile(wb, t('event_export_filename'));
  };

  const handleDownloadTemplate = async () => {
    const XLSX = await import('xlsx');
    const templateData = [
      {
        'Nome Gara': '1° Gran Premio Compak Sporting',
        'Tipo Gara': 'Regionale',
        'Visibilità': 'Pubblica',
        'Disciplina': Discipline.CK,
        'Codice Società': '01001',
        'Nome Società': 'TAV San Miniato',
        'Piattelli': 50,
        'Data Inizio': '15/08/2026',
        'Data Fine': '16/08/2026',
        'Costo': '35.00',
        'Note': 'Note o programma di gara facoltativo',
        'Link Iscrizione': ''
      },
      {
        'Nome Gara': 'Trofeo D\'Estate Fossa Olimpica',
        'Tipo Gara': 'Nazionale',
        'Visibilità': 'Pubblica',
        'Disciplina': Discipline.FO,
        'Codice Società': '02005',
        'Nome Società': 'TAV Valle Aniene',
        'Piattelli': 100,
        'Data Inizio': '22/08/2026',
        'Data Fine': '23/08/2026',
        'Costo': '50.00',
        'Note': 'Prima serie ore 08:30',
        'Link Iscrizione': 'https://www.fitav.it'
      }
    ];

    const ws = XLSX.utils.json_to_sheet(templateData);
    ws['!cols'] = [
      { wch: 32 },
      { wch: 15 },
      { wch: 15 },
      { wch: 25 },
      { wch: 16 },
      { wch: 25 },
      { wch: 10 },
      { wch: 14 },
      { wch: 14 },
      { wch: 10 },
      { wch: 35 },
      { wch: 25 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Modello Gare');
    XLSX.writeFile(wb, 'Modello_Importazione_Gare.xlsx');
    if (triggerToast) {
      triggerToast('Modello Excel scaricato con successo!', 'success');
    }
  };

  const handleDownloadFitav2027 = async () => {
    const XLSX = await import('xlsx');
    const rows = [
      { 'Nome Gara': "CAMPIONATO D'INVERNO DOPPIETTO", 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.DCK, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 150, 'Data Inizio': '06/02/2027', 'Data Fine': '07/02/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': "CAMPIONATO D'INVERNO INDIVIDUALE E SOCIETA'", 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.SP, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '13/02/2027', 'Data Fine': '14/02/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': "CAMPIONATO D'INVERNO INDIVIDUALE E SOCIETA'", 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.CK, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '20/02/2027', 'Data Fine': '21/02/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': "CAMPIONATO D'INVERNO ENGLISH SPORTING", 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.ES, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '27/02/2027', 'Data Fine': '28/02/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': '1° G.P. ECC. - 1ª - 2ª - 3ª - LA. - S.G. - VE. - SE. - MA. 100 PIATTELLI', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.SP, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '06/03/2027', 'Data Fine': '07/03/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': '1° G.P. GOLDEN ECC. - 1ª - 2ª - 3ª - LA. - S.G. - VE. - SE.- MA. 200 PIATTELLI', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.CK, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 200, 'Data Inizio': '13/03/2027', 'Data Fine': '14/03/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': '2° G.P. ECC. - 1ª - 2ª - 3ª - LA. - S.G. - VE. - SE. - MA. 100 PIATTELLI', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.CK, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '20/03/2027', 'Data Fine': '21/03/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': '1° G.P. PICCOLI CALIBRI', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.CK, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '27/03/2027', 'Data Fine': '28/03/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': '2° G.P. ECC. - 1ª - 2ª - 3ª - LA. - S.G. - VE. - SE. - MA. 100 PIATTELLI', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.SP, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '03/04/2027', 'Data Fine': '04/04/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': '3° G.P. GOLDEN ECC. - 1ª - 2ª - 3ª - LA. - S.G. - VE. - SE. - MA. 200 PIATTELLI', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.CK, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 200, 'Data Inizio': '10/04/2027', 'Data Fine': '11/04/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': 'CAMPIONATO ITALIANO ENGLISH SPORTING', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.ES, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '17/04/2027', 'Data Fine': '18/04/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': '4° G.P. ECC. - 1ª - 2ª - 3ª - LA. - S.G. - VE. - SE. - MA. 100 PIATTELLI', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.CK, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '24/04/2027', 'Data Fine': '25/04/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': '5° G.P. GOLDEN ECC. - 1ª - 2ª - 3ª - LA. - S.G. - VE. - SE. - MA. 200 PIATTELLI', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.CK, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 200, 'Data Inizio': '08/05/2027', 'Data Fine': '09/05/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': 'COPPA CAMPIONI & COPPA ITALIA', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.CK, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '22/05/2027', 'Data Fine': '23/05/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': '3° G.P. ECC. - 1ª - 2ª - 3ª - LA. - S.G. - VE. - SE. - MA. 100 PIATTELLI', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.SP, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '29/05/2027', 'Data Fine': '30/05/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': '6° G.P. ECC. - 1ª - 2ª - 3ª - LA. - S.G. - VE. - SE. - MA. 100 PIATTELLI', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.CK, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '12/06/2027', 'Data Fine': '13/06/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': 'CAMPIONATO ITALIANO PICCOLI CALIBRI', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.CK, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '19/06/2027', 'Data Fine': '20/06/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': 'CAMPIONATO ITALIANO DOPPIETTO', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.DCK, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 150, 'Data Inizio': '19/06/2027', 'Data Fine': '20/06/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': 'CAMPIONATO ITALIANO INDIVIDUALE 200 PIATTELLI', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.SP, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 200, 'Data Inizio': '26/06/2027', 'Data Fine': '27/06/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': '7° G.P. ECC. - 1ª - 2ª - 3ª - LA. - S.G. - VE. - SE. - MA. 100 PIATTELLI', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.CK, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '10/07/2027', 'Data Fine': '11/07/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': 'CAMPIONATO ITALIANO INDIVIDUALE ECC. - 1ª - 2ª - 3ª - LA. - S.G. - VE. - SE. 200 PIATTELLI', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.CK, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 200, 'Data Inizio': '31/07/2027', 'Data Fine': '01/08/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': "CAMPIONATO ITALIANO SOCIETA'", 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.SP, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '07/08/2027', 'Data Fine': '08/08/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': "CAMPIONATO ITALIANO SOCIETA'", 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.CK, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '22/08/2027', 'Data Fine': '22/08/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': 'CAMPIONATO ITALIANO COPPIE', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.CK, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '28/08/2027', 'Data Fine': '28/08/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': 'MASTER ATP FITAV & TOP RANKING', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.CK, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '29/08/2027', 'Data Fine': '29/08/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': "ATLETA DELL'ANNO & FINALE SHOOTING DATA", 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.CK, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '12/09/2027', 'Data Fine': '12/09/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' },
      { 'Nome Gara': 'TROFEO DELLE REGIONI', 'Tipo Gara': 'Nazionale', 'Visibilità': 'Pubblica', 'Disciplina': Discipline.CK, 'Codice Società': '', 'Nome Società': 'Da definire', 'Piattelli': 100, 'Data Inizio': '03/10/2027', 'Data Fine': '03/10/2027', 'Costo': '', 'Note': '', 'Link Iscrizione': '' }
    ];

    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 78 }, { wch: 12 }, { wch: 12 }, { wch: 12 },
      { wch: 16 }, { wch: 18 }, { wch: 10 }, { wch: 14 },
      { wch: 14 }, { wch: 10 }, { wch: 18 }, { wch: 18 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Gare 2027');
    XLSX.writeFile(wb, 'Calendario_FITAV_2027_Provvisorio.xlsx');
    if (triggerToast) {
      triggerToast('Calendario FITAV 2027 (27 gare) scaricato con successo!', 'success');
    }
  };

  const handleExcelImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const XLSX = await import('xlsx');
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary', cellDates: true });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws) as any[];

        if (data.length === 0) {
          if (triggerToast) {
            triggerToast(t('excel_file_empty'), 'error');
          }
          return;
        }

        const parseExcelDate = (dateVal: any) => {
          if (!dateVal) return new Date().toISOString().split('T')[0];
          if (typeof dateVal === 'number' && XLSX?.SSF?.parse_date_code) {
            const parsedNum = XLSX.SSF.parse_date_code(dateVal);
            if (parsedNum && parsedNum.y && parsedNum.m && parsedNum.d) {
              return `${parsedNum.y}-${String(parsedNum.m).padStart(2, '0')}-${String(parsedNum.d).padStart(2, '0')}`;
            }
          }
          if (dateVal instanceof Date && !isNaN(dateVal.getTime())) {
            const y = dateVal.getFullYear();
            const m = String(dateVal.getMonth() + 1).padStart(2, '0');
            const d = String(dateVal.getDate()).padStart(2, '0');
            return `${y}-${m}-${d}`;
          }
          if (typeof dateVal === 'string') {
            const trimmed = dateVal.trim();
            if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
            const parts = trimmed.split(/[\/\-\.]/);
            if (parts.length === 3 && parts[2].length === 4) {
              return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
            }
            const parsed = new Date(trimmed);
            if (!isNaN(parsed.getTime())) {
              return parsed.toISOString().split('T')[0];
            }
          }
          return new Date().toISOString().split('T')[0];
        };

        const parsedRows = data.map((row: any, idx: number) => {
          const rawName = (
            row['Nome Gara'] ||
            row['Nome'] ||
            row['Gara'] ||
            row[t('competition_name_label')] ||
            ''
          ).toString().trim();

          const rawType = (
            row['Tipo Gara'] ||
            row['Tipo'] ||
            row[t('competition_type')] ||
            'Regionale'
          ).toString().trim();

          const rawVisibility = (
            row['Visibilità'] ||
            row['Visibilita'] ||
            row[t('visibility')] ||
            'Pubblica'
          ).toString().trim();

          const rawDiscipline = (
            row['Disciplina'] ||
            row[t('discipline_label')] ||
            Discipline.CK
          ).toString().trim();

          const rawCode = (
            row['Codice Società'] ||
            row['Codice Societa'] ||
            row['Codice TAV'] ||
            row['CodiceTAV'] ||
            row['Codice_Societa'] ||
            row['Codice'] ||
            ''
          ).toString().trim();

          const rawSocietyName = (
            row['Nome Società'] ||
            row['Nome Societa'] ||
            row['Società'] ||
            row['Societa'] ||
            row['Location'] ||
            row['Campo'] ||
            row[t('society_label')] ||
            ''
          ).toString().trim();

          let matchedSociety = null;
          if (rawCode) {
            matchedSociety = societies.find(s => 
              s.code?.toString().trim().toLowerCase() === rawCode.toLowerCase() ||
              s.society_code?.toString().trim().toLowerCase() === rawCode.toLowerCase()
            );
          }
          if (!matchedSociety && rawSocietyName) {
            matchedSociety = societies.find(s => 
              s.name?.toString().trim().toLowerCase() === rawSocietyName.toLowerCase() ||
              s.code?.toString().trim().toLowerCase() === rawSocietyName.toLowerCase()
            );
          }

          const finalLocation = matchedSociety ? matchedSociety.name : (rawSocietyName || rawCode || 'Società Non Specificata');
          const finalCode = matchedSociety ? matchedSociety.code : rawCode;

          const rawTargetsCell = row['Piattelli'] ?? row[t('targets')];
          const hasExplicitTargets = rawTargetsCell !== undefined && rawTargetsCell !== null && rawTargetsCell.toString().trim() !== '';
          const parsedTargets = parseInt(rawTargetsCell);
          const rawTargets = (!isNaN(parsedTargets) && parsedTargets > 0) ? parsedTargets : 50;

          const startDate = parseExcelDate(row['Data Inizio'] || row['Data Inizio (AAAA-MM-GG)'] || row[t('begin_date')]);
          const endDate = parseExcelDate(row['Data Fine'] || row['Data Fine (AAAA-MM-GG)'] || row[t('end_date')] || row['Data Inizio'] || row[t('begin_date')]);
          const rawCost = (row['Costo'] || row[t('cost')] || '').toString().trim();
          const rawNotes = (row['Note'] || row[t('notes')] || '').toString().trim();
          const rawRegLink = (row['Link Iscrizione'] || row['Link'] || row[t('registration_link_label')] || '').toString().trim();

          const matchResult = findBestEventMatch(
            row['id'],
            rawName,
            startDate,
            endDate,
            finalLocation,
            finalCode,
            rawDiscipline,
            rawTargets,
            events,
            societies
          );

          const existingMatch = matchResult ? matchResult.event : null;
          const matchReason = matchResult ? matchResult.matchReason : '';
          const isNameDifferent = existingMatch ? (existingMatch.name.trim().toLowerCase() !== rawName.trim().toLowerCase()) : false;

          const todayStr = new Date().toISOString().split('T')[0];
          const isPastDate = existingMatch 
            ? (existingMatch.end_date ? existingMatch.end_date < todayStr : existingMatch.start_date < todayStr)
            : (endDate ? endDate < todayStr : startDate < todayStr);
          const hasResults = existingMatch ? ((existingMatch.result_count || 0) > 0) : false;
          const isProtected = !!existingMatch && (isPastDate || hasResults);

          let protectionReason = '';
          if (isProtected) {
            if (isPastDate && hasResults) {
              protectionReason = 'Gara già svolta (data passata) e con risultati registrati';
            } else if (isPastDate) {
              protectionReason = 'Gara già svolta (data passata - dati congelati)';
            } else if (hasResults) {
              protectionReason = 'Gara con risultati già inseriti nel sistema';
            }
          }

          // Compute exact field-level diff so only real updates are sent & shown to Admin
          const rowIsPlaceholder = isPlaceholderLocation(finalLocation);
          const exIsPlaceholder = existingMatch ? isPlaceholderLocation(existingMatch.location) : false;
          const changes: Array<{ field: string; label: string; oldVal: string; newVal: string }> = [];
          const patchFields: Record<string, any> = {};

          if (existingMatch) {
            const exName = (existingMatch.name || '').toString().trim();
            if (rawName && rawName !== exName) {
              changes.push({ field: 'name', label: 'Nome Gara', oldVal: exName || '—', newVal: rawName });
              patchFields.name = rawName;
            }

            const exLoc = (existingMatch.location || '').toString().trim();
            const shouldUpdateLocation = !rowIsPlaceholder || (exIsPlaceholder && finalLocation !== exLoc && finalLocation !== 'Società Non Specificata');
            if (shouldUpdateLocation && finalLocation && finalLocation.toLowerCase() !== exLoc.toLowerCase()) {
              changes.push({ field: 'location', label: 'Sede / Campo', oldVal: exLoc || '—', newVal: finalLocation });
              patchFields.location = finalLocation;
              if (!rowIsPlaceholder) {
                patchFields.region = undefined;
              }
            }

            const exCode = (existingMatch.society_code || '').toString().trim();
            if (finalCode && (!rowIsPlaceholder || exIsPlaceholder) && finalCode.toLowerCase() !== exCode.toLowerCase()) {
              changes.push({ field: 'society_code', label: 'Codice Società', oldVal: exCode || '—', newVal: finalCode });
              patchFields.society_code = finalCode;
            }

            const exType = (existingMatch.type || '').toString().trim();
            const hasExplicitType = !!(row['Tipo Gara'] || row['Tipo'] || row[t('competition_type')]);
            if (hasExplicitType && rawType && rawType.toLowerCase() !== exType.toLowerCase()) {
              changes.push({ field: 'type', label: 'Tipo Gara', oldVal: exType || '—', newVal: rawType });
              patchFields.type = rawType;
            }

            const exVis = (existingMatch.visibility || '').toString().trim();
            const hasExplicitVis = !!(row['Visibilità'] || row['Visibilita'] || row[t('visibility')]);
            if (hasExplicitVis && rawVisibility && rawVisibility.toLowerCase() !== exVis.toLowerCase()) {
              changes.push({ field: 'visibility', label: 'Visibilità', oldVal: exVis || '—', newVal: rawVisibility });
              patchFields.visibility = rawVisibility;
            }

            const hasExplicitDisc = !!(row['Disciplina'] || row[t('discipline_label')]);
            if (hasExplicitDisc && normalizeDiscipline(rawDiscipline) !== normalizeDiscipline(existingMatch.discipline)) {
              changes.push({ field: 'discipline', label: 'Disciplina', oldVal: existingMatch.discipline || '—', newVal: rawDiscipline });
              patchFields.discipline = rawDiscipline;
            }

            if (hasExplicitTargets && Number(rawTargets) !== Number(existingMatch.targets)) {
              changes.push({ field: 'targets', label: 'Piattelli', oldVal: String(existingMatch.targets ?? '—'), newVal: String(rawTargets) });
              patchFields.targets = rawTargets;
            }

            const exStart = cleanDateStr(existingMatch.start_date);
            if (startDate && startDate !== exStart) {
              changes.push({ field: 'start_date', label: 'Data Inizio', oldVal: exStart ? exStart.split('-').reverse().join('/') : '—', newVal: startDate.split('-').reverse().join('/') });
              patchFields.start_date = startDate;
            }

            const exEnd = cleanDateStr(existingMatch.end_date || existingMatch.start_date);
            if (endDate && endDate !== exEnd) {
              changes.push({ field: 'end_date', label: 'Data Fine', oldVal: exEnd ? exEnd.split('-').reverse().join('/') : '—', newVal: endDate.split('-').reverse().join('/') });
              patchFields.end_date = endDate;
            }

            const exCost = (existingMatch.cost || '').toString().trim();
            if (rawCost !== '' && rawCost !== exCost) {
              changes.push({ field: 'cost', label: 'Costo', oldVal: exCost || '—', newVal: rawCost });
              patchFields.cost = rawCost;
            }

            const exNotes = (existingMatch.notes || '').toString().trim();
            if (rawNotes !== '' && rawNotes !== exNotes) {
              changes.push({ field: 'notes', label: 'Note', oldVal: exNotes ? (exNotes.slice(0, 60) + (exNotes.length > 60 ? '…' : '')) : '—', newVal: rawNotes.slice(0, 60) + (rawNotes.length > 60 ? '…' : '') });
              patchFields.notes = rawNotes;
            }

            const exLink = (existingMatch.registration_link || '').toString().trim();
            if (rawRegLink !== '' && rawRegLink !== exLink) {
              changes.push({ field: 'registration_link', label: 'Link Iscrizione', oldVal: exLink || '—', newVal: rawRegLink });
              patchFields.registration_link = rawRegLink;
            }
          }

          const hasNoChanges = !!existingMatch && !isProtected && changes.length === 0;
          const preservedLocation = (existingMatch && !exIsPlaceholder && rowIsPlaceholder) ? existingMatch.location : finalLocation;
          const preservedCode = (existingMatch && !exIsPlaceholder && rowIsPlaceholder) ? (existingMatch.society_code || '') : finalCode;

          return {
            tempId: `import_${idx}_${Date.now()}`,
            name: rawName,
            type: rawType,
            visibility: rawVisibility,
            discipline: rawDiscipline,
            location: preservedLocation,
            society_code: preservedCode,
            isSocietyMatched: !!matchedSociety,
            isPlaceholderLoc: rowIsPlaceholder,
            targets: rawTargets,
            start_date: startDate,
            end_date: endDate,
            cost: rawCost,
            notes: rawNotes,
            registration_link: rawRegLink,
            existingEvent: existingMatch || null,
            isNameDifferent,
            changes,
            patchFields,
            hasNoChanges,
            matchReason,
            isPastDate,
            hasResults,
            isProtected,
            protectionReason,
            decisionAction: isProtected ? 'skip' : (existingMatch ? (changes.length > 0 ? 'update' : 'skip') : 'create'),
            hasError: !rawName
          };
        });

        setValidationRows(parsedRows);
      } catch (err) {
        console.error('Error reading Excel file:', err);
        if (triggerToast) {
          triggerToast(t('excel_read_error'), 'error');
        }
      }
    };
    reader.readAsBinaryString(file);
    e.target.value = '';
  };

  const handleConfirmValidationImport = async () => {
    if (!validationRows || validationRows.length === 0) return;
    setIsSavingImport(true);

    const activeRows = validationRows.filter(r => r.decisionAction !== 'skip' && !r.hasError);
    let updatedCount = 0;
    let createdCount = 0;
    let failedCount = 0;

    try {
      for (const row of activeRows) {
        if (row.decisionAction === 'update' && row.existingEvent) {
          const ex = row.existingEvent;
          const patch = row.patchFields || {};
          // Skip rows with zero actual changes even if Admin manually toggled them on
          if (Object.keys(patch).length === 0) {
            continue;
          }

          const payload: any = {
            ...ex,
            ...patch,
            poster_url: ex.poster_url || '',
          };
          if ('targets' in patch || 'discipline' in patch) {
            const effDisc = normalizeDiscipline(payload.discipline || ex.discipline);
            const effTargets = Number(payload.targets || ex.targets || 50);
            const perSeries = effDisc === Discipline.DCK ? 50 : 25;
            const seriesCount = Math.max(1, Math.ceil(effTargets / perSeries));
            payload.total_fields = seriesCount;
            payload.total_rounds = seriesCount;
          }
          if ('location' in patch && !row.isPlaceholderLoc) {
            // Let server recalculate region/society_code from the newly assigned society
            delete payload.region;
            if (!('society_code' in patch)) {
              delete payload.society_code;
            }
          }

          const res = await fetch(`/api/events/${ex.id}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(payload)
          });
          if (!res.ok) {
            failedCount++;
            continue;
          }
          updatedCount++;
        } else {
          const effDiscipline = normalizeDiscipline(row.discipline) || Discipline.CK;
          const effTargets = Number(row.targets) || 50;
          const perSeries = effDiscipline === Discipline.DCK ? 50 : 25;
          const seriesCount = Math.max(1, Math.ceil(effTargets / perSeries));

          const payload = {
            id: (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 11) + Date.now().toString(36)),
            name: row.name,
            type: row.type || 'Regionale',
            visibility: row.visibility || 'Pubblica',
            discipline: effDiscipline,
            location: row.location || '',
            society_code: row.society_code || '',
            targets: effTargets,
            total_fields: seriesCount,
            total_rounds: seriesCount,
            start_date: row.start_date,
            end_date: row.end_date || row.start_date,
            cost: row.cost || '',
            notes: row.notes || '',
            registration_link: row.registration_link || ''
          };

          const res = await fetch('/api/events', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(payload)
          });
          if (!res.ok) {
            failedCount++;
            continue;
          }
          createdCount++;
        }
      }

      await fetchEvents();
      if (onRefresh) onRefresh();
      setValidationRows(null);

      if (triggerToast) {
        if (failedCount > 0) {
          triggerToast(`Importazione completata con avvisi: ${createdCount} create, ${updatedCount} aggiornate, ${failedCount} non riuscite.`, 'error');
        } else {
          triggerToast(`Importazione completata! ${createdCount} nuove gare create, ${updatedCount} gare aggiornate (solo i campi modificati, dati e allegati preservati).`, 'success');
        }
      }
    } catch (err: any) {
      console.error('Error during batch event import:', err);
      if (triggerToast) {
        triggerToast(`Errore durante l'importazione: ${err.message || 'Errore server'}`, 'error');
      }
    } finally {
      setIsSavingImport(false);
    }
  };

  const handleBulkDelete = () => {
    if (selectedEvents.length === 0) return;
    triggerConfirm(
      t('delete_events_title'),
      t('confirm_delete_events_count').replace('{{count}}', selectedEvents.length.toString()),
      async () => {
        setLoading(true);
        try {
          for (const id of selectedEvents) {
            await fetch(`/api/events/${id}`, {
              method: 'DELETE',
              headers: { 'Authorization': `Bearer ${token}` }
            });
          }
          fetchEvents();
          setSelectedEvents([]);
        } catch (err) {
          console.error('Error deleting events:', err);
          if (triggerToast) {
            triggerToast(t('error_bulk_delete'), 'error');
          }
        } finally {
          setLoading(false);
        }
      },
      t('delete'),
      'danger'
    );
  };

  if (loading) return <EventsSkeleton />;

  const renderCalendarView = () => {
    const today = new Date().toISOString().split('T')[0];
    const monthName = currentMonth.toLocaleDateString(language === 'it' ? 'it-IT' : 'en-GB', { month: 'long', year: 'numeric' });
    const weekDays = [t('mon'), t('tue'), t('wed'), t('thu'), t('fri'), t('sat'), t('sun')];

    return (
      <div className="flex flex-col lg:flex-row gap-6 mt-6">
        {/* Calendar Column */}
        <div className="w-full lg:w-7/12 xl:w-1/2 bg-[#ffffff] dark:bg-neutral-900 rounded-2xl p-6 border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden relative h-fit">
          <div className="absolute top-0 right-0 w-64 h-64 bg-orange-600/5 rounded-full blur-3xl -mr-32 -mt-32 pointer-events-none"></div>
          
          <div className="flex flex-wrap items-center justify-between gap-2 mb-6 sm:mb-8 relative z-10">
            <div>
              <h3 className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tighter italic">{monthName.split(' ')[0]}</h3>
              <p className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-[0.4em]">{monthName.split(' ')[1]}</p>
            </div>
            <div className="flex items-center gap-1.5 bg-neutral-100 dark:bg-neutral-950 p-1.5 rounded-2xl border border-neutral-200 dark:border-neutral-800">
              {nextJumpEvent?.start_date && (() => {
                const nextJumpIso = cleanDateStr(nextJumpEvent.start_date);
                const isNextJumpActive = selectedDay === nextJumpIso;
                return (
                  <button
                    type="button"
                    aria-pressed={isNextJumpActive}
                    onClick={() => {
                      const d = new Date(`${nextJumpIso}T00:00:00`);
                      if (!Number.isNaN(d.getTime())) {
                        setCurrentMonth(new Date(d.getFullYear(), d.getMonth(), 1));
                        setSelectedDay(nextJumpIso);
                      }
                    }}
                    className={`px-2.5 h-10 rounded-xl border text-[10px] font-black uppercase tracking-wider transition-all whitespace-nowrap ${
                      isNextJumpActive
                        ? 'bg-emerald-600 border-emerald-600 text-[#ffffff] shadow-sm'
                        : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-600 hover:border-emerald-600 hover:text-[#ffffff]'
                    }`}
                  >
                    {language === 'it' ? 'Prossima' : 'Next'}
                  </button>
                );
              })()}
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCurrentMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                  setSelectedDay(todayIso);
                }}
                className="px-2.5 h-10 rounded-xl bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-[#ffffff] hover:border-neutral-300 dark:hover:border-neutral-600 text-[10px] font-black uppercase tracking-wider transition-all whitespace-nowrap"
              >
                {language === 'it' ? 'Oggi' : 'Today'}
              </button>
              <button onClick={() => changeMonth(-1)} className="w-10 h-10 rounded-xl bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-neutral-500 dark:text-neutral-400 hover:text-[#ffffff] hover:bg-orange-600 hover:border-orange-600 transition-all active:scale-90"><i className="fas fa-chevron-left text-xs"></i></button>
              <button onClick={() => changeMonth(1)} className="w-10 h-10 rounded-xl bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-neutral-500 dark:text-neutral-400 hover:text-[#ffffff] hover:bg-orange-600 hover:border-orange-600 transition-all active:scale-90"><i className="fas fa-chevron-right text-xs"></i></button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2 mb-4 relative z-10">
            {weekDays.map(day => (
              <div key={day} className="text-center text-xs font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-[0.2em] py-2">
                {day.slice(0, 1)}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5 sm:gap-2 relative z-10">
            {calendarDays.map((slot, idx) => {
              const dayEvents = slot.date ? eventsByDate[slot.date] : null;
              const isToday = slot.date === today;
              const isSelected = slot.date === selectedDay;
              
              let highlightClass = 'bg-neutral-50 dark:bg-neutral-900/50 border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-600 hover:bg-neutral-100 dark:hover:bg-neutral-800/60';
              let glowClass = '';
              
              if (dayEvents && dayEvents.length > 0) {
                const hasComp = dayEvents.some(e => e.discipline !== Discipline.TRAINING);
                const hasOngoing = dayEvents.some(e => {
                  const compDate = new Date(e.start_date);
                  compDate.setHours(0, 0, 0, 0);
                  const endDate = e.end_date ? new Date(e.end_date) : compDate;
                  endDate.setHours(0, 0, 0, 0);
                  const todayDate = new Date();
                  todayDate.setHours(0, 0, 0, 0);
                  return todayDate >= compDate && todayDate <= endDate;
                });
                const hasNextUpcoming = dayEvents.some(e => e.id === nextUpcomingEventId);

                if (hasOngoing) {
                  highlightClass = 'bg-orange-50 dark:bg-orange-950/40 border-orange-500 shadow-[0_0_15px_rgba(249,115,22,0.3)] text-orange-600 dark:text-orange-500 z-10';
                  glowClass = 'animate-pulse';
                } else if (hasNextUpcoming) {
                  highlightClass = 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 shadow-[0_0_15px_rgba(16,185,129,0.25)] text-emerald-600 dark:text-emerald-500 z-10';
                } else {
                  highlightClass = hasComp 
                    ? 'bg-orange-50/70 dark:bg-orange-600/10 border-orange-500/30 text-orange-600 dark:text-orange-500' 
                    : 'bg-blue-50/70 dark:bg-blue-600/10 border-blue-500/30 text-blue-600 dark:text-blue-400';
                  glowClass = hasComp ? 'shadow-[0_0_15px_rgba(234,88,12,0.08)]' : 'shadow-[0_0_15px_rgba(59,130,246,0.08)]';
                }
              }

              return (
                <div 
                  key={idx} 
                  onClick={() => slot.date && setSelectedDay(slot.date)}
                  className={`aspect-square rounded-xl sm:rounded-2xl flex flex-col items-center justify-center relative cursor-pointer transition-all border ${!slot.isCurrentMonth ? 'opacity-0 pointer-events-none' : ''} ${isSelected ? 'border-orange-600 bg-orange-600/15 dark:bg-orange-600/20 scale-105 z-10' : highlightClass} ${glowClass}`}
                >
                  <span className={`font-black ${isToday ? 'text-[#ffffff] bg-orange-600 w-7 h-7 sm:w-9 sm:h-9 text-sm sm:text-base flex items-center justify-center rounded-full shadow-sm' : isSelected ? 'text-orange-600 dark:text-[#ffffff] text-base sm:text-lg' : 'text-neutral-700 dark:text-neutral-200 text-sm sm:text-base'}`}>
                    {slot.day}
                  </span>
                  {dayEvents && dayEvents.length > 0 && !isToday && (
                    <div className="absolute bottom-1.5 sm:bottom-2 flex gap-1">
                      <div className={`w-1.5 h-1.5 rounded-full ${dayEvents.some(c => c.discipline !== Discipline.TRAINING) ? 'bg-orange-500' : 'bg-blue-500'}`}></div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Details Column */}
        <div className="w-full lg:w-5/12 xl:w-1/2 flex flex-col">
          {selectedDay ? (
            <div className="bg-[#ffffff] dark:bg-neutral-900 rounded-2xl p-6 border border-neutral-200 dark:border-neutral-800 shadow-sm h-full animate-in fade-in slide-in-from-right-4">
              <div className="flex items-center justify-between mb-6 pb-4 border-b border-neutral-200 dark:border-neutral-800">
                <div>
                  <h4 className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-widest">
                    {t('day_events_title')}
                  </h4>
                  <p className="text-[10px] text-neutral-500 dark:text-neutral-400 font-bold mt-1">
                    {new Date(selectedDay).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-GB', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}
                  </p>
                </div>
                <button onClick={() => setSelectedDay(null)} className="w-8 h-8 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] hover:bg-neutral-200 dark:hover:bg-neutral-700 flex items-center justify-center transition-colors"><i className="fas fa-times text-xs"></i></button>
              </div>
              
              {!eventsByDate[selectedDay] || eventsByDate[selectedDay].length === 0 ? (
                <div className="bg-neutral-50 dark:bg-neutral-950/40 p-8 rounded-2xl border border-dashed border-neutral-200 dark:border-neutral-800 text-center flex flex-col items-center justify-center h-48">
                  <i className="fas fa-calendar-times text-neutral-400 dark:text-neutral-600 text-3xl mb-3"></i>
                  <p className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">{t('no_events_registered')}</p>
                </div>
              ) : (
                <div className="space-y-4 overflow-y-auto max-h-[500px] pr-2 custom-scrollbar">
                  {eventsByDate[selectedDay].map(ev => (
                    <EventCard 
                      key={ev.id}
                      ev={ev}
                      user={user}
                      societies={societies}
                      viewMode={viewMode}
                      selectedEvents={selectedEvents}
                      setSelectedEvents={setSelectedEvents}
                      onSocietyClick={onSocietyClick}
                      setSelectedEvent={setSelectedEvent}
                      setRegisteringEvent={setRegisteringEvent}
                      onEditRegistration={onEditRegistration}
                      onCancelRegistration={handleCancelRegistration}
                      registrationData={userRegistrations.find(r => r.event_id === ev.id)}
                      filterRegistrationOpen={filterRegistrationOpen}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="bg-neutral-50 dark:bg-neutral-900/40 rounded-2xl p-6 border border-neutral-200 dark:border-neutral-800 h-full flex flex-col items-center justify-center text-center min-h-[300px] lg:min-h-0">
              <div className="w-16 h-16 rounded-full bg-neutral-200/70 dark:bg-neutral-800/70 flex items-center justify-center mb-4">
                <i className="fas fa-hand-pointer text-neutral-400 dark:text-neutral-500 text-2xl"></i>
              </div>
              <h4 className="text-sm font-black text-neutral-700 dark:text-neutral-300 uppercase tracking-widest mb-2">{t('select_date_instruction')}</h4>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-[200px]">{t('select_date_desc')}</p>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-2">
      {managingEventDetail ? (
        <EventManagementDetail 
          event={managingEventDetail} 
          onClose={() => setManagingEventDetail(null)} 
          initialTab={initialManagementTab}
          user={user}
          token={token}
          societies={societies}
          appSettings={appSettings}
          setManagingResultsEvent={setManagingResultsEvent}
          setViewingResultsEvent={setViewingResultsEvent}
          onRegisterShooter={() => setRegisteringEvent(managingEventDetail)}
          onEventUpdate={fetchEvents}
          refreshVersion={refreshDetailVersion}
        />
      ) : (
        <>
          {!hideHeader && (
            <div className={isSubPage ? 'sticky top-[calc(var(--header-top)+52px)] sm:top-[calc(var(--header-top)+104px)] z-30 -mx-4 px-4 bg-[#ffffff]/95 dark:bg-neutral-950/95 backdrop-blur-md py-3 sm:py-4 border-b border-neutral-200 dark:border-neutral-800 transition-colors' : 'relative z-10 mb-6'}>
            <div className="flex flex-col gap-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-orange-600/15 text-orange-500 flex items-center justify-center text-lg shrink-0">
                      <i className={`fas ${viewMode === 'results' || viewMode === 'managed' || viewMode === 'portal' ? 'fa-tasks' : 'fa-calendar-alt'}`}></i>
                    </div>
                    <span>
                      {viewMode === 'results' || viewMode === 'managed' || viewMode === 'portal'
                        ? 'Gestisci Gare'
                        : (restrictToSociety ? t('your_events_management') : t('events_management_title'))}
                    </span>
                  </h2>
                  {!showForm && viewMode !== 'results' && (
                    <p className="text-neutral-500 dark:text-neutral-400 text-xs sm:text-sm font-medium mt-1 max-w-2xl">
                      {restrictToSociety 
                        ? t('society_events_desc')
                        : t('general_events_desc')}
                    </p>
                  )}
                </div>
                
                {!showForm && (
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    {user?.role === 'admin' && (
                      <div className="hidden sm:flex items-center gap-2">
                        <button 
                          onClick={handleExportExcel}
                          className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#ffffff] dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-[10px] font-black uppercase transition-all active:scale-95"
                          title={t('export_excel')}
                        >
                          <i className="fas fa-file-excel"></i> {t('export_excel')}
                        </button>
                        <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#ffffff] dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-[10px] font-black uppercase transition-all active:scale-95 cursor-pointer" title={t('import_excel')}>
                          <i className="fas fa-file-import"></i> {t('import_excel')}
                          <input type="file" ref={fileInputRef} accept=".xlsx, .xls" onChange={handleExcelImport} className="hidden" />
                        </label>
                      </div>
                    )}
                    
                    {(user?.role === 'admin' || user?.role === 'society') && viewMode !== 'results' && (
                      <button 
                        onClick={() => {
                          resetForm();
                          setShowForm(true);
                        }}
                        className="hidden items-center gap-2 px-3 py-2 rounded-xl bg-orange-600 text-[#ffffff] hover:bg-orange-500 text-[10px] sm:text-xs font-black uppercase transition-all shadow-sm active:scale-95"
                      >
                        <i className="fas fa-plus"></i> <span className="hidden sm:inline">{t('new_event_button')}</span>
                      </button>
                    )}
                    
                    <button 
                      onClick={() => setShowFilters(!showFilters)}
                      className={`flex items-center gap-2 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl text-[9px] sm:text-xs font-black uppercase tracking-widest transition-all border relative ${showFilters || hasActiveFilters ? 'bg-orange-600/10 border-orange-500/50 text-orange-600 dark:text-orange-500' : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-orange-600 dark:hover:text-orange-500 hover:border-neutral-300 dark:hover:border-neutral-700'}`}
                    >
                      <i className={`fas fa-sliders-h ${showFilters ? 'rotate-180 text-orange-500' : ''} transition-transform`}></i> 
                      <span>{t('filters_label')}</span>
                      {hasActiveFilters && (
                        <span className="w-1.5 h-1.5 rounded-full bg-orange-500"></span>
                      )}
                    </button>

                    {!hideViewSwitcher && (
                      <div className="flex bg-neutral-100 dark:bg-neutral-900 p-0.5 sm:p-1 rounded-xl border border-neutral-200 dark:border-neutral-800 shrink-0">
                        <button 
                          onClick={() => setViewMode('calendar')} 
                          className={`flex items-center justify-center w-8 sm:w-auto sm:px-3 h-7 sm:h-9 rounded-lg text-[9px] sm:text-[10px] font-black uppercase transition-all ${viewMode === 'calendar' ? 'bg-orange-600 text-[#ffffff] shadow-sm' : 'text-neutral-500 dark:text-neutral-400 hover:text-orange-600 dark:hover:text-orange-500'}`}
                          title={t('calendar_label')}
                        >
                          <i className="fas fa-calendar-alt"></i>
                          <span className="hidden sm:inline ml-2">{t('calendar_label')}</span>
                        </button>
                        <button 
                          onClick={() => setViewMode('list')} 
                          className={`flex items-center justify-center w-8 sm:w-auto sm:px-3 h-7 sm:h-9 rounded-lg text-[9px] sm:text-[10px] font-black uppercase transition-all ${viewMode === 'list' ? 'bg-orange-600 text-[#ffffff] shadow-sm' : 'text-neutral-500 dark:text-neutral-400 hover:text-orange-600 dark:hover:text-orange-500'}`}
                          title={t('list_view')}
                        >
                          <i className="fas fa-list"></i>
                          <span className="hidden sm:inline ml-2">{t('list_view')}</span>
                        </button>
                        {(user?.role === 'admin' || (user?.role === 'society' && hasSocietaAccess) || (user?.role === 'user' && hasTiratoriAccess)) && !hideManagementInSwitcher && (
                          <button
                            onClick={() => setViewMode('managed')}
                            className={`flex items-center justify-center w-8 sm:w-auto sm:px-3 h-7 sm:h-9 rounded-lg text-[9px] sm:text-[10px] font-black uppercase transition-all ${viewMode === 'results' || viewMode === 'managed' || viewMode === 'portal' ? 'bg-orange-600 text-[#ffffff] shadow-sm' : 'text-neutral-500 dark:text-neutral-400 hover:text-orange-600 dark:hover:text-orange-500'}`}
                            title={t('management_tab') || 'Gestione'}
                          >
                            <i className="fas fa-tasks"></i>
                            <span className="hidden sm:inline ml-2">{t('management_tab') || 'Gestione'}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

      <div className={hideHeader ? "pt-0" : "pt-4"}>
        {!hideHeader && !showForm && showFilters && (
          <div className="mt-4 p-5 bg-[#ffffff] dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-lg animate-in slide-in-from-top-4 duration-300 mb-8 space-y-4">
            {(user?.role === 'admin' || user?.role === 'society') && (
              <div className="relative">
                <i className="fas fa-search absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 text-xs"></i>
                <input
                  type="text"
                  value={filterSearch}
                  onChange={(e) => setFilterSearch(e.target.value)}
                  placeholder={language === 'it' ? 'Cerca per nome gara, società o codice (es. GAR-2026-0001)...' : 'Search by event name, club, or code (e.g. GAR-2026-0001)...'}
                  className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl pl-9 pr-8 py-2.5 text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 text-xs font-bold focus:border-orange-500 outline-none transition-all"
                />
                {filterSearch && (
                  <button
                    type="button"
                    onClick={() => setFilterSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-orange-500 text-xs"
                    aria-label={language === 'it' ? 'Pulisci ricerca' : 'Clear search'}
                  >
                    <i className="fas fa-times"></i>
                  </button>
                )}
              </div>
            )}
            <div className={`grid grid-cols-1 ${restrictToSociety && user?.role === 'society' ? 'sm:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-4'} gap-6`}>
              {!(restrictToSociety && user?.role === 'society') && (
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest flex items-center gap-2">
                    <i className="fas fa-building text-orange-500"></i>
                    {t('society_label')}
                  </label>
                  <SocietySearch 
                    value={filterSociety}
                    onChange={setFilterSociety}
                    societies={societies}
                    placeholder={t('all_societies')}
                  />
                </div>
              )}
              <div className="space-y-2">
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest flex items-center gap-2">
                  <i className="fas fa-crosshairs text-orange-500"></i>
                  {t('discipline')}
                </label>
                <div className="relative group">
                  <select 
                    value={filterDiscipline} 
                    onChange={e => setFilterDiscipline(e.target.value)} 
                    className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] text-xs font-bold focus:border-orange-500 outline-none transition-all appearance-none cursor-pointer"
                  >
                    <option value="">{t('all_disciplines')}</option>
                    {Object.values(Discipline).filter(d => (d as string) !== Discipline.TRAINING && (d as string) !== 'Allenamento / Pratica').map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                  <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-400 dark:text-neutral-500">
                    <i className="fas fa-chevron-down text-[10px]"></i>
                  </div>
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest flex items-center gap-2">
                  <i className="fas fa-calendar text-orange-500"></i>
                  {t('year_label')}
                </label>
                <div className="relative group">
                  <select 
                    value={filterYear} 
                    onChange={e => setFilterYear(e.target.value)} 
                    className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] text-xs font-bold focus:border-orange-500 outline-none transition-all appearance-none cursor-pointer"
                  >
                    <option value="">{language === 'it' ? 'Tutti gli anni' : 'All years'}</option>
                    {yearOptions.map(y => (
                      <option key={y} value={y.toString()}>{y}</option>
                    ))}
                  </select>
                  <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-400 dark:text-neutral-500">
                    <i className="fas fa-chevron-down text-[10px]"></i>
                  </div>
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest flex items-center gap-2">
                  <i className="fas fa-calendar-alt text-orange-500"></i>
                  {t('month_label')}
                </label>
                <div className="relative group">
                  <select 
                    value={filterMonth} 
                    onChange={e => setFilterMonth(e.target.value)} 
                    className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] text-xs font-bold focus:border-orange-500 outline-none transition-all appearance-none cursor-pointer"
                  >
                    <option value="">{t('all_months')}</option>
                    {monthOptions.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                  <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-400 dark:text-neutral-500">
                    <i className="fas fa-chevron-down text-[10px]"></i>
                  </div>
                </div>
              </div>

              <div className={`${restrictToSociety && user?.role === 'society' ? 'sm:col-span-3' : 'sm:col-span-2 lg:col-span-4'} flex justify-end pt-2`}>
                <button 
                  onClick={() => { setFilterSociety(''); setFilterDiscipline(''); setFilterYear(''); setFilterMonth(''); }}
                  className="text-[10px] font-black text-orange-600 dark:text-orange-500 uppercase tracking-widest hover:text-orange-500 transition-colors flex items-center gap-2"
                >
                  <i className="fas fa-undo-alt"></i>
                  {t('reset_filters')}
                </button>
              </div>
            </div>
          </div>
        )}
      
      {showForm && createPortal(
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[1200] flex items-center justify-center p-4">
            <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-300 flex flex-col max-h-[90vh]">
              <div className="p-6 sm:p-8 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between bg-neutral-50/70 dark:bg-neutral-950/50 shrink-0 gap-3">
                <div className="flex items-center gap-3 flex-wrap min-w-0">
                  <h3 className="text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
                    <i className="fas fa-calendar-plus text-orange-500"></i>
                    {editingEvent ? t('edit_competition') : t('new_event_title')}
                  </h3>
                  {editingEvent && <EventCodeBadge event={editingEvent} user={user} />}
                </div>
                <button 
                  onClick={resetForm}
                  className="w-10 h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 hover:bg-red-600 hover:text-[#ffffff] transition-all flex items-center justify-center shadow-sm border border-neutral-200 dark:border-neutral-700"
                >
                  <i className="fas fa-times"></i>
                </button>
              </div>

              <div className="p-6 sm:p-8 overflow-y-auto custom-scrollbar flex-1">
                <form id="event-form" autoComplete="off" onSubmit={handleSubmit} className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('competition_title_label')}</label>
                      <input type="text" required autoComplete="off" data-lpignore="true" data-1p-ignore="true" data-form-type="other" value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all" />
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('type_label')}</label>
                      <select value={type} onChange={(e) => setType(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all appearance-none">
                        <option value="Provinciale">{t('provincial')}</option>
                        <option value="Regionale">{t('regional')}</option>
                        <option value="Nazionale">{t('national')}</option>
                        <option value="Internazionale">{t('international')}</option>
                        <option value="Allenamento">{t('training_type')}</option>
                      </select>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('visibility')} *</label>
                      <select value={visibility} onChange={(e) => setVisibility(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all appearance-none">
                        <option value="Gara di Società">{t('club_competition')} ({t('only_own_shooters')})</option>
                        <option value="Pubblica">{t('public_visibility')} ({t('all')})</option>
                      </select>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('discipline_label')} *</label>
                      <select value={discipline} onChange={(e) => setDiscipline(e.target.value as Discipline)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all appearance-none">
                        {Object.values(Discipline).filter(d => d !== Discipline.TRAINING).map(d => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-2">
                       <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('field_label')} *</label>
                      {user?.role === 'admin' ? (
                        <SocietySearch 
                          value={location}
                          onChange={setLocation}
                          societies={societies}
                          placeholder={t('select_club_placeholder')}
                          required
                          className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all"
                        />
                      ) : (
                        <input type="text" value={location} disabled className="w-full bg-neutral-100 dark:bg-neutral-950/50 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-500 dark:text-neutral-400 cursor-not-allowed" />
                      )}
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('targets_count_label')} *</label>
                      <input 
                        type="number" 
                        required 
                        min={discipline === Discipline.DCK ? "50" : "25"} 
                        step={discipline === Discipline.DCK ? "50" : "25"} 
                        placeholder="25"
                        value={targets === 0 ? '' : targets} 
                        onChange={(e) => {
                          const val = e.target.value === '' ? 0 : parseInt(e.target.value) || 0;
                          setTargets(val);
                          const valPerSeries = discipline === Discipline.DCK ? 50 : 25;
                          if (val > 0) {
                            setTotalFields(Math.max(1, Math.ceil(val / valPerSeries)));
                          }
                        }} 
                        className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all" 
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('cost')} (€)</label>
                      <input type="number" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all" />
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('begin_date')} *</label>
                      <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all" />
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('end_date')} *</label>
                      <input type="date" required value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all" />
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">Orario Inizio Gara *</label>
                      <input type="time" required value={startTime} onChange={(e) => setStartTime(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all" />
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">Orario Fine Gara *</label>
                      <input type="time" required value={endTime} onChange={(e) => setEndTime(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all" />
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">Campi</label>
                      <select 
                        required 
                        value={totalFields} 
                        onChange={(e) => setTotalFields(parseInt(e.target.value))} 
                        className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:outline-none focus:border-orange-500 transition-all appearance-none"
                      >
                        {Array.from({ length: 12 }, (_, i) => i + 1).map(num => (
                          <option key={num} value={num}>{num} {num === 1 ? 'Campo' : 'Campi'}</option>
                        ))}
                      </select>
                    </div>

                    <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="bg-neutral-50 dark:bg-neutral-950/50 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 flex items-center justify-between group hover:border-orange-500/30 transition-all">
                        <div className="flex items-center gap-3">
                          <div className={`p-2 rounded-xl transition-colors ${useFieldsCapacity ? 'bg-orange-500/20 text-orange-500' : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400'}`}>
                            <Target className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="text-[10px] font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-wider">Capacità basata sui campi</p>
                            <p className="text-[9px] text-neutral-500 dark:text-neutral-400 font-medium">{useFieldsCapacity ? `Max ${totalFields * 6} iscritti per orario (${totalFields} campi x 6)` : 'Max 6 iscritti per orario (Default)'}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setUseFieldsCapacity(!useFieldsCapacity)}
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${useFieldsCapacity ? 'bg-orange-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}
                        >
                          <span className={`${useFieldsCapacity ? 'translate-x-6' : 'translate-x-1'} inline-block h-4 w-4 transform rounded-full bg-[#ffffff] transition-transform`} />
                        </button>
                      </div>

                      <div className="bg-neutral-50 dark:bg-neutral-950/50 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 flex items-center justify-between group hover:border-orange-500/30 transition-all">
                        <div className="flex items-center gap-3">
                          <div className={`p-2 rounded-xl transition-colors ${showTimeSlotToShooters ? 'bg-orange-500/20 text-orange-500' : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400'}`}>
                            <Clock className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="text-[10px] font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-wider">Mostra Orario ai tiratori</p>
                            <p className="text-[9px] text-neutral-500 dark:text-neutral-400 font-medium">Visibilità campo Orario nel form iscrizione</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowTimeSlotToShooters(!showTimeSlotToShooters)}
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${showTimeSlotToShooters ? 'bg-orange-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}
                        >
                          <span className={`${showTimeSlotToShooters ? 'translate-x-6' : 'translate-x-1'} inline-block h-4 w-4 transform rounded-full bg-[#ffffff] transition-transform`} />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('registration_link_label')}</label>
                      <input type="url" placeholder="https://..." value={registrationLink} onChange={(e) => setRegistrationLink(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 focus:border-orange-500 outline-none transition-all" />
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('poster_image')}</label>
                      <div className="flex items-center gap-4">
                        <label className="flex-1 cursor-pointer bg-neutral-50 dark:bg-neutral-950 hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-center transition-all">
                          <span className="text-sm font-bold text-neutral-800 dark:text-[#ffffff]"><i className="fas fa-upload mr-2"></i> {t('upload_file_max_5mb')}</span>
                          <input type="file" accept="image/*,application/pdf" onChange={handleFileUpload} className="hidden" />
                        </label>
                        {posterUrl && (
                          <div className="w-12 h-12 rounded-lg overflow-hidden border border-neutral-200 dark:border-neutral-800 flex items-center justify-center bg-neutral-100 dark:bg-neutral-900">
                            {isPdfPosterUrl(posterUrl) ? (
                              <i className="fas fa-file-pdf text-2xl text-red-500"></i>
                            ) : (
                              <img src={posterUrl} alt={t('poster_image')} className="w-full h-full object-cover" />
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="col-span-full space-y-2">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('notes')}</label>
                      <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all resize-none"></textarea>
                    </div>

                    {/* Ranking Preference Override */}
                    {type !== 'Allenamento' && (
                      <div className="col-span-full p-4 bg-orange-50/70 dark:bg-orange-600/10 rounded-2xl border border-orange-200 dark:border-orange-500/20 space-y-4">
                        <div className="flex items-center gap-3 text-orange-600 dark:text-orange-500">
                          <i className="fas fa-exclamation-triangle"></i>
                          <h4 className="text-xs font-black uppercase tracking-widest">{t('ranking_priority_override')}</h4>
                        </div>
                        <p className="text-[10px] text-neutral-600 dark:text-neutral-400 font-medium leading-relaxed">
                          {t('ranking_priority_override_desc')}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setRankingPreferenceOverride(null)}
                            className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${
                              rankingPreferenceOverride === null 
                                ? 'bg-orange-600 text-[#ffffff] border-orange-500 shadow-sm' 
                                : 'bg-[#ffffff] dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-800 hover:border-orange-500/50'
                            }`}
                          >
                            {t('none')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setRankingPreferenceOverride('categoria')}
                            className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${
                              rankingPreferenceOverride === 'categoria' 
                                ? 'bg-orange-600 text-[#ffffff] border-orange-500 shadow-sm' 
                                : 'bg-[#ffffff] dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-800 hover:border-orange-500/50'
                            }`}
                          >
                            {t('force_category')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setRankingPreferenceOverride('qualifica')}
                            className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${
                              rankingPreferenceOverride === 'qualifica' 
                                ? 'bg-orange-600 text-[#ffffff] border-orange-500 shadow-sm' 
                                : 'bg-[#ffffff] dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-800 hover:border-orange-500/50'
                            }`}
                          >
                            {t('force_qualification')}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Classifica Società Toggle */}
                    <div className="flex items-center gap-3 bg-neutral-50 dark:bg-neutral-950/50 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800">
                      <input
                        type="checkbox"
                        id="hasSocietyRanking"
                        checked={hasSocietyRanking}
                        onChange={(e) => setHasSocietyRanking(e.target.checked)}
                        className="w-5 h-5 rounded border-neutral-300 dark:border-neutral-700 text-orange-600 focus:ring-orange-500 bg-[#ffffff] dark:bg-neutral-950"
                      />
                      <label htmlFor="hasSocietyRanking" className="text-sm font-bold text-neutral-800 dark:text-neutral-200 cursor-pointer">
                        {t('enable_society_ranking')}
                        <p className="text-xs font-normal text-neutral-500 dark:text-neutral-400 mt-1">
                          {t('society_ranking_desc')}
                        </p>
                      </label>
                    </div>

                    {/* Classifica Squadre Toggle */}
                    <div className="flex items-center gap-3 bg-neutral-50 dark:bg-neutral-950/50 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800">
                      <input
                        type="checkbox"
                        id="hasTeamRanking"
                        checked={hasTeamRanking}
                        onChange={(e) => setHasTeamRanking(e.target.checked)}
                        className="w-5 h-5 rounded border-neutral-300 dark:border-neutral-700 text-orange-600 focus:ring-orange-500 bg-[#ffffff] dark:bg-neutral-950"
                      />
                      <label htmlFor="hasTeamRanking" className="text-sm font-bold text-neutral-800 dark:text-neutral-200 cursor-pointer">
                        {t('enable_team_ranking')}
                        <p className="text-xs font-normal text-neutral-500 dark:text-neutral-400 mt-1">
                          {t('team_ranking_desc')}
                        </p>
                      </label>
                    </div>
                  </div>

                </form>
              </div>

              <div className="sticky bottom-0 bg-[#ffffff] dark:bg-neutral-900/95 backdrop-blur-sm p-6 sm:p-8 border-t border-neutral-200 dark:border-neutral-800 flex justify-end gap-3 shrink-0">
                <button type="button" onClick={resetForm} className="px-5 py-2.5 rounded-xl text-[10px] font-black uppercase transition-all bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700">
                  {t('cancel')}
                </button>
                <button type="submit" form="event-form" disabled={isSaving} className="px-5 py-2.5 rounded-xl text-[10px] font-black uppercase transition-all bg-orange-600 text-[#ffffff] hover:bg-orange-500 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2">
                  {isSaving && <i className="fas fa-circle-notch fa-spin"></i>}
                  {editingEvent ? t('update') : t('save')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

        {viewMode === 'attivazione' ? (
          <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {renderResultsHeader()}
            <EventControlManager token={token} hideHeader={true} />
          </div>
        ) : viewMode === 'managed' || viewMode === 'results' ? (
          renderManagedView()
        ) : viewMode === 'portal' ? (
          renderPortalView()
        ) : viewMode === 'calendar' ? (
          renderCalendarView()
        ) : false ? (
        <div className="space-y-6">
          {renderResultsHeader()}

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-4 gap-3.5 sm:gap-4">
            {filteredEvents.length === 0 ? (
              <div className="col-span-full py-20 text-center bg-neutral-50 dark:bg-neutral-900/40 rounded-2xl border-2 border-dashed border-neutral-200 dark:border-neutral-800 flex flex-col items-center gap-4">
                <div className="w-16 h-16 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-neutral-400 dark:text-neutral-500 text-2xl">
                  <i className="fas fa-clipboard-list"></i>
                </div>
                <div>
                  <p className="text-neutral-700 dark:text-neutral-300 font-bold uppercase tracking-widest text-sm">{t('no_results_available')}</p>
                  <p className="text-neutral-500 dark:text-neutral-400 text-xs mt-1">{t('rankings_published_end_desc')}</p>
                </div>
              </div>
            ) : (
              filteredEvents.map(ev => {
                const isAdmin = user?.role === 'admin';
                const isSocietyOwner = user?.role === 'society' && (ev.location === user?.society || ev.created_by === user?.id);
                const canManage = isAdmin || (isSocietyOwner && Boolean(ev.is_management_enabled) && ev.status !== 'validated');
                
                return (
                  <div 
                    key={ev.id} 
                    onClick={() => {
                      const isAdmin = user?.role === 'admin';
                      const isSocietyOwner = user?.role === 'society' && (ev.location === user?.society || ev.created_by === user?.id);
                      const canManage = isAdmin || (isSocietyOwner && hasSocietaAccess && Boolean(ev.is_management_enabled) && ev.status !== 'validated');
                      const canView = isAdmin || (user?.role === 'society' && hasSocietaAccess) || (user?.role === 'user' && hasTiratoriAccess);

                      if (canManage) {
                        setManagingResultsEvent(ev);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      } else if (canView) {
                        setViewingResultsEvent(ev);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                    }}
                    className={`group relative bg-[#ffffff] dark:bg-neutral-900 border ${ev.is_management_enabled ? 'border-green-500 shadow-sm animate-in fade-in zoom-in duration-500' : 'border-neutral-200 dark:border-neutral-800'} rounded-2xl overflow-hidden hover:border-orange-500/50 transition-all duration-300 ${((user?.role === 'admin') || (user?.role === 'society' && hasSocietaAccess) || (user?.role === 'user' && hasTiratoriAccess)) ? 'cursor-pointer hover:shadow-md' : 'opacity-75 cursor-default'}`}
                  >
                    {/* Results Badge */}
                    {Number(ev.result_count) > 0 && (
                      <div className="absolute top-2.5 right-2.5 z-10">
                        <div className="bg-orange-500 text-[#ffffff] text-[8px] font-black px-1.5 py-0.5 rounded-md shadow-sm flex items-center gap-1 animate-pulse">
                          <i className="fas fa-check-circle text-[8px]"></i>
                          {t('results_uploaded')}
                        </div>
                      </div>
                    )}
                    <div className="p-3 sm:p-3.5">
                      <div className="flex justify-between items-start mb-1.5">
                        <div className="flex-1 pr-10">
                          <h3 className="font-black text-neutral-900 dark:text-[#ffffff] text-xs sm:text-sm group-hover:text-orange-500 transition-colors uppercase tracking-tight leading-snug mb-0.5 line-clamp-2">{ev.name}</h3>
                          <div className="flex flex-col gap-0.5">
                            <p className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-1">
                              <i className="fas fa-map-marker-alt text-orange-500/50 w-2.5"></i> {ev.location || t('field_nd')}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 mb-2.5">
                        <div className="bg-neutral-50 dark:bg-neutral-950/60 rounded-xl p-2 border border-neutral-200 dark:border-neutral-800">
                          <p className="text-[8px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-0.5">{t('competition_date_label')}</p>
                          <p className="text-[10px] sm:text-xs font-bold text-neutral-900 dark:text-[#ffffff] flex items-center gap-1.5">
                            <i className="far fa-calendar text-orange-500 text-[10px]"></i>
                            <span className="whitespace-nowrap">
                              {new Date(ev.start_date || '').toLocaleDateString(language === 'it' ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'short' })}
                              {ev.end_date && ev.end_date !== ev.start_date && (
                                <> - {new Date(ev.end_date).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'short' })}</>
                              )}
                            </span>
                          </p>
                        </div>
                        <div className="bg-neutral-50 dark:bg-neutral-950/60 rounded-xl p-2 border border-neutral-200 dark:border-neutral-800">
                          <p className="text-[8px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-0.5">{t('status_label')}</p>
                          <div className="flex items-center gap-1.5">
                            {ev.status === 'validated' ? (
                              <span className="text-[8px] sm:text-[9px] font-black text-green-600 dark:text-green-500 uppercase tracking-wider flex items-center gap-1">
                                <i className="fas fa-check-circle"></i> {t('validated_label')}
                              </span>
                            ) : ev.is_management_enabled ? (
                              <span className="text-[8px] sm:text-[9px] font-black text-orange-500 uppercase tracking-wider flex items-center gap-1">
                                <i className="fas fa-clock"></i> {t('live_label')}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-neutral-200 dark:border-neutral-800">
                        <span className="px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 text-[8px] font-black uppercase tracking-wider">
                          {getDisciplineAcronym(ev.discipline)}
                        </span>
                        
                        <div className="flex items-center gap-1.5">
                          {isAdmin && ev.status === 'validated' && (
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                handleReopen(ev.id);
                              }}
                              className="w-6 h-6 rounded-md bg-blue-600/10 text-blue-600 dark:text-blue-500 flex items-center justify-center hover:bg-blue-600 hover:text-[#ffffff] transition-all shadow-sm"
                              title={t('reopen_for_edit')}
                            >
                              <i className="fas fa-unlock text-[10px]"></i>
                            </button>
                          )}
                          <button className="text-orange-500 text-[9px] font-black uppercase tracking-wider flex items-center gap-1 transition-transform">
                            {canManage ? t('manage_label') : t('view_ranking')}
                          </button>
                        </div>
                      </div>
                    </div>
                    
                    {/* Decorative element */}
                    <div className="absolute top-0 right-0 w-20 h-20 bg-orange-500/5 blur-2xl rounded-full -mr-10 -mt-10 group-hover:bg-orange-500/10 transition-colors pointer-events-none"></div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {viewMode === 'list' && !filterRegistrationOpen && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2">
              <div className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400">
                {effectiveListYear
                  ? (language === 'it'
                      ? `Stagione ${effectiveListYear} · ${listPeriod === 'past' ? 'Ultime 20 gare concluse' : listPeriod === 'upcoming' ? 'Prossime gare' : 'Tutte le gare'}`
                      : `Season ${effectiveListYear} · ${listPeriod === 'past' ? 'Latest 20 past competitions' : listPeriod === 'upcoming' ? 'Upcoming competitions' : 'All competitions'}`)
                  : (language === 'it'
                      ? `${listPeriod === 'past' ? 'Ultime 20 gare concluse' : listPeriod === 'upcoming' ? 'Prossime gare' : 'Tutte le gare'}`
                      : `${listPeriod === 'past' ? 'Latest 20 past competitions' : listPeriod === 'upcoming' ? 'Upcoming competitions' : 'All competitions'}`)}
              </div>
              <div className="grid grid-cols-3 sm:inline-flex rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-900 p-1 shrink-0">
                {(
                  [
                    { id: 'upcoming', label: language === 'it' ? 'Prossime' : 'Upcoming' },
                    { id: 'past', label: language === 'it' ? 'Concluse' : 'Past' },
                    { id: 'all', label: language === 'it' ? 'Tutte' : 'All' },
                  ] as const
                ).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setListPeriod(opt.id)}
                    className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all whitespace-nowrap ${
                      listPeriod === opt.id
                        ? 'bg-orange-600 text-[#ffffff] shadow-sm'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {user?.role === 'admin' && filteredEvents.length > 0 && (
            <div className="flex items-center justify-between bg-[#ffffff] dark:bg-neutral-900 p-3 rounded-2xl border border-neutral-200 dark:border-neutral-800">
              <label className="flex items-center gap-2 cursor-pointer group px-2">
                <div className="relative flex items-center justify-center">
                  <input 
                    type="checkbox" 
                    className="peer sr-only"
                    checked={selectedEvents.length === filteredEvents.length && filteredEvents.length > 0}
                    onChange={() => {
                      if (selectedEvents.length === filteredEvents.length) {
                        setSelectedEvents([]);
                      } else {
                        setSelectedEvents(filteredEvents.map(e => e.id));
                      }
                    }}
                  />
                  <div className="w-5 h-5 rounded border-2 border-neutral-300 dark:border-neutral-600 peer-checked:bg-orange-500 peer-checked:border-orange-500 transition-all flex items-center justify-center">
                    <i className="fas fa-check text-[#ffffff] text-[10px] opacity-0 peer-checked:opacity-100 transition-opacity"></i>
                  </div>
                </div>
                <span className="text-xs font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest group-hover:text-neutral-900 dark:group-hover:text-[#ffffff] transition-colors">
                  {t('select_all')}
                </span>
              </label>

              {selectedEvents.length > 0 && (
                <button 
                  onClick={handleBulkDelete}
                  className="px-4 py-2 bg-red-500/10 text-red-600 dark:text-red-500 hover:bg-red-500 hover:text-[#ffffff] rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2"
                >
                  <i className="fas fa-trash-alt"></i>
                  {t('delete_selected')} ({selectedEvents.length})
                </button>
              )}
            </div>
          )}

          {eventsGroupedByMonth.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
              {eventsGroupedByMonth.map((group) => (
                <button
                  key={group.key}
                  type="button"
                  onClick={() => {
                    const el = document.getElementById(`events-month-${group.key}`);
                    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#ffffff] dark:bg-neutral-900 hover:bg-orange-50 dark:hover:bg-orange-600/15 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 text-neutral-700 dark:text-neutral-300 hover:text-orange-600 dark:hover:text-orange-400 text-[10px] font-black uppercase tracking-wider transition-all whitespace-nowrap"
                >
                  <span>{group.pillLabel}</span>
                  <span className="inline-flex items-center justify-center min-w-[18px] h-4 px-1 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 text-[9px] font-bold tabular-nums">
                    {group.events.length}
                  </span>
                </button>
              ))}
            </div>
          )}

          {filteredEvents.length === 0 ? (
            <div className="py-12 text-center text-neutral-500 dark:text-neutral-400 italic text-sm bg-neutral-50 dark:bg-neutral-900/40 rounded-2xl border border-dashed border-neutral-200 dark:border-neutral-800">
              {t('no_events_found')}
            </div>
          ) : (
            <div className="space-y-6 sm:space-y-7">
              {eventsGroupedByMonth.map((group) => (
                <section
                  key={group.key}
                  id={`events-month-${group.key}`}
                  className="scroll-mt-40 sm:scroll-mt-44 space-y-2.5 sm:space-y-3"
                >
                  <div className="flex items-center justify-between gap-3 pb-2 border-b border-neutral-200 dark:border-neutral-800">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-1.5 h-5 rounded-full bg-orange-500 shrink-0"></span>
                      <h3 className="text-sm sm:text-base font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight truncate">
                        {group.label}
                      </h3>
                    </div>
                    <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-[10px] font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider tabular-nums">
                      {group.events.length}{' '}
                      {group.events.length === 1
                        ? (language === 'it' ? 'gara' : 'event')
                        : (language === 'it' ? 'gare' : 'events')}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-4">
                    {group.events.map((ev) => (
                      <EventCard
                        key={ev.id}
                        ev={ev}
                        user={user}
                        societies={societies}
                        viewMode={viewMode}
                        selectedEvents={selectedEvents}
                        setSelectedEvents={setSelectedEvents}
                        onSocietyClick={onSocietyClick}
                        setSelectedEvent={setSelectedEvent}
                        setRegisteringEvent={setRegisteringEvent}
                        onEditRegistration={onEditRegistration}
                        onCancelRegistration={handleCancelRegistration}
                        registrationData={userRegistrations.find(r => r.event_id === ev.id)}
                        filterRegistrationOpen={filterRegistrationOpen}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Event Detail Modal */}
      {selectedEvent && createPortal(
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[1200] flex items-center justify-center p-4" onMouseDown={handleBackdropMouseDown} onClick={(e) => handleBackdropClick(e, () => setSelectedEvent(null))}>
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200 shadow-2xl relative" onClick={e => e.stopPropagation()}>
            <div className="relative min-h-[160px] bg-neutral-50 dark:bg-neutral-950 border-b border-neutral-200 dark:border-neutral-800 flex items-end p-4 sm:p-6 overflow-hidden">
              {/* Decorative background elements */}
              <div className="absolute top-0 right-0 w-64 h-64 bg-orange-600/10 rounded-full blur-3xl -mr-32 -mt-32"></div>
              <div className="absolute bottom-0 left-0 w-32 h-32 bg-blue-600/5 rounded-full blur-3xl -ml-16 -mb-16"></div>
              
              <button 
                onClick={() => setSelectedEvent(null)} 
                className="absolute top-3 right-3 sm:top-4 sm:right-4 w-11 h-11 rounded-2xl bg-[#ffffff] dark:bg-neutral-800 text-neutral-500 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 hover:bg-red-600 hover:text-[#ffffff] hover:border-red-600 transition-all flex items-center justify-center shadow-sm z-20"
              >
                <i className="fas fa-times text-lg"></i>
              </button>

              <button 
                type="button"
                onClick={() => setShowCompetitionShare(selectedEvent)} 
                className="absolute top-3 right-[64px] sm:top-4 sm:right-[72px] w-11 h-11 rounded-2xl bg-[#ffffff] dark:bg-neutral-800 text-neutral-500 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 hover:bg-orange-600 hover:text-[#ffffff] hover:border-orange-600 transition-all flex items-center justify-center shadow-sm z-20"
                title={t('share_label') || 'Condividi Gara'}
              >
                <i className="fas fa-share-alt text-lg"></i>
              </button>
              
              <div className="relative z-10 w-full pr-[110px] sm:pr-0">
                <div className="flex flex-wrap items-center gap-1.5 mb-2">
                  <span className={`text-[9px] font-black px-2 py-0.5 rounded-md uppercase tracking-wider ${selectedEvent.discipline === Discipline.TRAINING ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/25' : 'bg-orange-500/10 text-[#c2410c] dark:text-orange-400 border border-orange-500/25'}`}>
                    {selectedEvent.discipline === Discipline.TRAINING ? selectedEvent.discipline : getDisciplineAcronym(selectedEvent.discipline)}
                  </span>
                  <span className={`text-[9px] font-black px-2 py-0.5 rounded-md uppercase tracking-wider ${selectedEvent.visibility === 'Pubblica' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25' : 'bg-neutral-200/80 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border border-neutral-300 dark:border-neutral-700'}`}>
                    {selectedEvent.visibility}
                  </span>
                  <EventCodeBadge event={selectedEvent} user={user} />
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] leading-tight uppercase italic tracking-tighter break-words">
                  {selectedEvent.name}
                </h2>
                <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 mt-1 flex items-center gap-2">
                  <i className="fas fa-map-marker-alt text-orange-500"></i> 
                  {selectedEvent.location}
                  {societies.find(s => s.name === selectedEvent.location)?.code && (
                    <span className="text-orange-500 ml-1">({societies.find(s => s.name === selectedEvent.location)?.code})</span>
                  )}
                </p>
              </div>
            </div>
            
            <div className="p-6 space-y-6 max-h-[70vh] overflow-y-auto custom-scrollbar">
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl p-4 border border-neutral-200 dark:border-neutral-800">
                  <p className="text-[10px] font-black text-neutral-500 uppercase tracking-widest mb-1">{t('begin_date')}</p>
                  <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">{new Date(selectedEvent.start_date).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
                </div>
                <div className="bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl p-4 border border-neutral-200 dark:border-neutral-800">
                  <p className="text-[10px] font-black text-neutral-500 uppercase tracking-widest mb-1">{t('end_date')}</p>
                  <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">{new Date(selectedEvent.end_date).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
                </div>
                <div className="bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl p-4 border border-neutral-200 dark:border-neutral-800">
                  <p className="text-[10px] font-black text-neutral-500 uppercase tracking-widest mb-1">{t('competition_type')}</p>
                  <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">{selectedEvent.type}</p>
                </div>
                <div className="bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl p-4 border border-neutral-200 dark:border-neutral-800">
                  <p className="text-[10px] font-black text-neutral-500 uppercase tracking-widest mb-1">{t('targets_count_label')}</p>
                  <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">{selectedEvent.targets} {t('bersagli_label')}</p>
                </div>
                <div className="bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl p-4 border border-neutral-200 dark:border-neutral-800">
                  <p className="text-[10px] font-black text-neutral-500 uppercase tracking-widest mb-1">{t('cost')}</p>
                  <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">{selectedEvent.cost ? `€ ${parseFloat(selectedEvent.cost).toFixed(2)}` : t('unspecified')}</p>
                </div>
              </div>

              {selectedEvent.notes && (
                <div className="bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl p-4 border border-neutral-200 dark:border-neutral-800">
                  <p className="text-[10px] font-black text-neutral-500 uppercase tracking-widest mb-2">{t('notes_and_info')}</p>
                  <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed italic">{selectedEvent.notes}</p>
                </div>
              )}

              {(selectedEvent.registration_link || (selectedEvent.is_management_enabled || user?.role === 'admin')) && !isPastEvent(selectedEvent) && (
                <div className="bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl p-4 border border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-[10px] font-black text-neutral-500 uppercase tracking-widest mb-1">{t('online_registration')}</p>
                    <p className="text-sm text-neutral-700 dark:text-neutral-300">
                      {selectedEvent.is_registered ? t('online_registration_registered_desc') : t('online_registration_desc')}
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    {selectedEvent.registration_link && (
                      <a 
                        href={selectedEvent.registration_link} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="h-10 px-4 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-[#ffffff] font-black text-[10px] uppercase tracking-widest hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-all shadow-sm flex items-center justify-center gap-2 whitespace-nowrap active:scale-95 border border-neutral-200 dark:border-neutral-700"
                      >
                        <i className="fas fa-external-link-alt"></i> {t('external_site')}
                      </a>
                    )}
                    {(user?.role === 'user' || user?.role === 'admin') && (selectedEvent.is_management_enabled || user?.role === 'admin') && (() => {
                      const registrationData = userRegistrations.find(r => r.event_id === selectedEvent.id);
                      return registrationData ? (
                        <div className="flex flex-col sm:flex-row gap-2">
                          <button 
                            onClick={() => {
                              onEditRegistration?.(registrationData);
                              setSelectedEvent(null);
                            }}
                            className="h-10 px-4 rounded-xl bg-orange-600/15 text-[#c2410c] dark:text-orange-400 font-black text-[10px] uppercase tracking-widest hover:bg-orange-600/25 transition-all flex items-center justify-center gap-2 border border-orange-500/40 active:scale-95 flex-1"
                          >
                            <i className="fas fa-edit"></i> {t('edit_registration')}
                          </button>
                          <button 
                            onClick={() => {
                              handleCancelRegistration(selectedEvent, registrationData);
                              setSelectedEvent(null);
                            }}
                            className="h-10 px-4 rounded-xl bg-red-600/10 text-red-600 dark:text-red-400 font-black text-[10px] uppercase tracking-widest hover:bg-red-600/20 transition-all flex items-center justify-center gap-2 border border-red-500/30 active:scale-95 flex-1"
                          >
                            <i className="fas fa-trash-alt"></i> {t('cancel_registration')}
                          </button>
                        </div>
                      ) : selectedEvent.is_registered ? (
                        <div className="h-10 px-4 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-black text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 border border-emerald-500/30 cursor-default">
                          <i className="fas fa-check-circle"></i> {t('already_registered')}
                        </div>
                      ) : (
                        <button 
                          onClick={() => {
                            setRegisteringEvent(selectedEvent);
                            setSelectedEvent(null);
                          }}
                          className="h-10 px-4 rounded-xl bg-green-600 text-[#ffffff] font-black text-[10px] uppercase tracking-widest hover:bg-green-500 transition-all shadow-sm flex items-center justify-center gap-2 whitespace-nowrap active:scale-95"
                        >
                          <i className="fas fa-user-plus"></i> {t('register_now')}
                        </button>
                      );
                    })()}
                  </div>
                </div>
              )}

              {selectedEvent.poster_url && (
                <div className="space-y-2">
                  <p className="text-[10px] font-black text-neutral-500 uppercase tracking-widest">{t('poster_image')}</p>
                  <div 
                    onClick={() => setViewingPosterUrl({ url: selectedEvent.poster_url!, name: selectedEvent.name })}
                    className="rounded-2xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-950 aspect-video relative group cursor-pointer"
                  >
                    {isPdfPosterUrl(selectedEvent.poster_url) ? (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-3">
                        <i className="fas fa-file-pdf text-5xl text-red-500"></i>
                        <span className="text-xs font-bold text-neutral-600 dark:text-neutral-400">{t('pdf_document')}</span>
                      </div>
                    ) : (
                      <img src={selectedEvent.poster_url} alt="Locandina" className="w-full h-full object-cover" />
                    )}
                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3 text-[#ffffff] font-black uppercase text-xs tracking-widest">
                      <i className="fas fa-expand text-xl"></i> {t('view_poster')}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2 pt-6 border-t border-neutral-200 dark:border-neutral-800">
                {onParticipate && user?.role !== 'society' && (
                  <button 
                    onClick={() => {
                      onParticipate(selectedEvent);
                      setSelectedEvent(null);
                    }}
                    className="flex-1 min-w-[120px] h-9 px-3 rounded-xl bg-orange-600 text-[#ffffff] hover:bg-orange-500 transition-all shadow-sm flex items-center justify-center gap-2 active:scale-95 text-[9px] font-black uppercase tracking-widest"
                    title={user?.role === 'admin' ? t('add_shooter') : t('add_to_my_events')}
                  >
                    <i className="fas fa-calendar-plus"></i> {t('add_label')}
                  </button>
                )}

                {(user?.role === 'admin' || user?.role === 'society') && onCreateTeam && !isPastEvent(selectedEvent) && (
                  <button 
                    onClick={() => {
                      onCreateTeam(selectedEvent);
                      setSelectedEvent(null);
                    }}
                    className="flex-1 min-w-[120px] h-9 px-3 rounded-xl bg-blue-600 text-[#ffffff] hover:bg-blue-500 transition-all shadow-sm flex items-center justify-center gap-2 active:scale-95 text-[9px] font-black uppercase tracking-widest"
                    title={t('create_team')}
                  >
                    <i className="fas fa-users"></i> {t('team_label')}
                  </button>
                )}
                
                {/* Classifica Button - Hidden if access is blocked */}
                {((user?.role === 'admin') || 
                  (user?.role === 'society' && hasSocietaAccess) || 
                  (user?.role === 'user' && hasTiratoriAccess)) && (
                  <button 
                    onClick={() => {
                      setViewingResultsEvent(selectedEvent);
                      setSelectedEvent(null);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }} 
                    className="flex-1 min-w-[120px] h-9 px-3 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 flex items-center justify-center gap-2 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-all border border-neutral-200 dark:border-neutral-700 active:scale-95 text-[9px] font-black uppercase tracking-widest"
                    title={t('ranking_label')}
                  >
                    <i className="fas fa-trophy"></i> {t('ranking_label')}
                  </button>
                )}

                {/* Gestione Batterie Button for Societies/Admins */}
                {(user?.role === 'admin' || (user?.role === 'society' && hasSocietaAccess && (selectedEvent.location === user?.society || selectedEvent.created_by === user?.id))) && !isPastEvent(selectedEvent) && (
                  <button 
                    onClick={() => {
                      if (!selectedEvent.is_management_enabled && user?.role !== 'admin') {
                        triggerToast?.(t('competition_not_activated_desc'), 'info');
                        return;
                      }
                      setManagingEventDetail(selectedEvent);
                      setSelectedEvent(null);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    disabled={!selectedEvent.is_management_enabled && user?.role !== 'admin'}
                    className={`flex-1 min-w-[120px] h-9 px-3 rounded-xl flex items-center justify-center gap-2 transition-all active:scale-95 text-[9px] font-black uppercase tracking-widest ${
                      !selectedEvent.is_management_enabled && user?.role !== 'admin'
                        ? 'bg-neutral-100 dark:bg-neutral-800 text-neutral-400 dark:text-neutral-500 cursor-not-allowed border border-neutral-200 dark:border-neutral-700'
                        : 'bg-indigo-600 text-[#ffffff] hover:bg-indigo-500 shadow-sm'
                    }`}
                    title={t('manage_registrations_title')}
                  >
                    <i className="fas fa-tasks"></i> {t('manage_label')}
                  </button>
                )}

                {(() => {
                  const isAdmin = user?.role === 'admin';
                  const isSocietyOwner = user?.role === 'society' && (selectedEvent.location === user?.society || selectedEvent.created_by === user?.id);
                  if (!isAdmin && !(isSocietyOwner && hasSocietaAccess)) return null;

                  const isActivated = Boolean(selectedEvent.is_management_enabled);
                  const isValidated = selectedEvent.status === 'validated';
                  const canInsertResults = isAdmin || (isActivated && !isValidated);
                  const disabledReason = !isActivated
                    ? t('competition_not_activated_desc')
                    : isValidated
                      ? (language === 'it' ? 'Gara convalidata: risultati bloccati.' : 'Competition validated: results locked.')
                      : '';

                  return (
                    <button 
                      type="button"
                      onClick={() => {
                        if (!canInsertResults) {
                          triggerToast?.(disabledReason, 'info');
                          return;
                        }
                        setManagingResultsEvent(selectedEvent);
                        setSelectedEvent(null);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }} 
                      disabled={!canInsertResults}
                      className={`flex-1 min-w-[120px] h-9 px-3 rounded-xl flex items-center justify-center gap-2 transition-all active:scale-95 text-[9px] font-black uppercase tracking-widest ${
                        canInsertResults
                          ? 'bg-orange-600 text-[#ffffff] hover:bg-orange-500 shadow-sm'
                          : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-400 dark:text-neutral-500 cursor-not-allowed border border-neutral-200 dark:border-neutral-700'
                      }`}
                      title={canInsertResults ? t('insert_results') : disabledReason}
                    >
                      <i className="fas fa-list-ol"></i> {t('insert_results')}
                    </button>
                  );
                })()}

                {(user?.role === 'admin' || (user?.role === 'society' && selectedEvent.location === user?.society)) && (
                  <>
                    <button 
                      onClick={() => {
                        handleEdit(selectedEvent);
                        setSelectedEvent(null);
                      }} 
                      className="flex-1 min-w-[120px] h-9 px-3 rounded-xl bg-orange-600 text-[#ffffff] flex items-center justify-center gap-2 hover:bg-orange-500 transition-all active:scale-95 text-[9px] font-black uppercase tracking-widest shadow-sm"
                      title={t('edit_label')}
                    >
                      <i className="fas fa-edit"></i> {t('edit_label')}
                    </button>
                    <button 
                      onClick={() => {
                        handleDelete(selectedEvent.id);
                        setSelectedEvent(null);
                      }} 
                      className="flex-1 min-w-[120px] h-9 px-3 rounded-xl bg-red-600 text-[#ffffff] flex items-center justify-center gap-2 hover:bg-red-500 transition-all active:scale-95 text-[9px] font-black uppercase tracking-widest shadow-sm"
                      title={t('delete_label')}
                    >
                      <i className="fas fa-trash-alt"></i> {t('delete_label')}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
      </div>
    </>
  )}
      
      {managingResultsEvent && createPortal(
        <EventResultsManager
          event={managingResultsEvent}
          token={token}
          user={user}
          onClose={() => setManagingResultsEvent(null)}
          onEventUpdate={fetchEvents}
          societies={societies}
        />,
        document.body
      )}

      {viewingResultsEvent && createPortal(
        <EventResultsManager
          event={viewingResultsEvent}
          token={token}
          user={user}
          onClose={() => setViewingResultsEvent(null)}
          readOnly={true}
          societies={societies}
        />,
        document.body
      )}

      {registeringEvent && createPortal(
        <EventRegistrationModal
          event={registeringEvent}
          user={user}
          onClose={() => setRegisteringEvent(null)}
          onSuccess={() => {
            if (triggerToast) triggerToast(t('registration_success'), 'success');
            onRefresh?.();
            fetchEvents();
            setRefreshDetailVersion(v => v + 1);
          }}
        />,
        document.body
      )}

      {managingSquadsEvent && createPortal(
        <EventSquadManager
          event={managingSquadsEvent}
          onClose={() => setManagingSquadsEvent(null)}
        />,
        document.body
      )}

      {viewingPosterUrl && createPortal(
        <div 
          className="fixed inset-0 bg-black/95 backdrop-blur-md z-[2000] flex flex-col items-center justify-center p-4 animate-in fade-in duration-300"
          onMouseDown={handleBackdropMouseDown}
          onClick={(e) => handleBackdropClick(e, () => setViewingPosterUrl(null))}
        >
          <div className="absolute top-4 right-4 flex items-center gap-2" onClick={e => e.stopPropagation()}>
            <button 
              onClick={async () => {
                if (navigator.share) {
                  try {
                    const { url, name } = viewingPosterUrl;
                    if (url.startsWith('data:')) {
                      const res = await fetch(url);
                      const blob = await res.blob();
                      const ext = blob.type.split('/')[1] || 'png';
                      const file = new File([blob], `Locandina_${name.replace(/\s+/g, '_')}.${ext}`, { type: blob.type });
                      await navigator.share({
                        files: [file],
                        title: `Locandina ${name}`,
                      });
                    } else {
                      await navigator.share({
                        title: `Locandina ${viewingPosterUrl.name}`,
                        url: viewingPosterUrl.url,
                      });
                    }
                  } catch (err) {
                    if ((err as Error).name !== 'AbortError') {
                      console.error('Error sharing:', err);
                    }
                  }
                } else {
                   triggerToast?.(t('share_not_supported'), 'info');
                }
              }}
              className="w-10 h-10 rounded-full bg-neutral-800 text-[#ffffff] flex items-center justify-center hover:bg-neutral-700 transition-all shadow-xl border border-neutral-700"
              title={t('share')}
            >
              <i className="fas fa-share-alt"></i>
            </button>
            <a 
              href={viewingPosterUrl.url} 
              download={`Locandina_${viewingPosterUrl.name.replace(/\s+/g, '_')}`}
              className="w-10 h-10 rounded-full bg-orange-600 text-[#ffffff] flex items-center justify-center hover:bg-orange-500 transition-all shadow-xl active:scale-95"
              title={t('download_file')}
              onClick={e => e.stopPropagation()}
            >
              <i className="fas fa-download"></i>
            </a>
            <button 
              onClick={() => setViewingPosterUrl(null)}
              className="w-10 h-10 rounded-full bg-neutral-800 text-neutral-300 hover:text-[#ffffff] flex items-center justify-center hover:bg-red-600 transition-all shadow-xl border border-neutral-700"
            >
              <i className="fas fa-times"></i>
            </button>
          </div>

          <div className="w-full max-w-5xl h-[80vh] flex items-center justify-center" onClick={e => e.stopPropagation()}>
            {isPdfPosterUrl(viewingPosterUrl.url) ? (
              <iframe 
                src={viewingPosterUrl.url} 
                className="w-full h-full rounded-2xl bg-[#ffffff] shadow-2xl"
                title="PDF Document"
              />
            ) : (
              <img 
                src={viewingPosterUrl.url} 
                alt="Poster" 
                className="max-w-full max-h-full object-contain rounded-lg shadow-2xl animate-in zoom-in-95 duration-300" 
              />
            )}
          </div>
          
          <div className="mt-4 text-center" onClick={e => e.stopPropagation()}>
            <h3 className="text-[#ffffff] font-black uppercase tracking-tight text-lg">{viewingPosterUrl.name}</h3>
            <p className="text-neutral-400 text-xs mt-1 font-bold uppercase tracking-widest">{t('poster_image')}</p>
          </div>
        </div>,
        document.body
      )}

      {showCompetitionShare && (
        <CompetitionShareCard
          event={showCompetitionShare}
          societies={societies}
          onClose={() => setShowCompetitionShare(null)}
          triggerToast={triggerToast}
        />
      )}

      {validationRows && createPortal(
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[3000] flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200">
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden relative">
            
            {/* Modal Header */}
            <div className="relative bg-neutral-50 dark:bg-neutral-950/60 border-b border-neutral-200 dark:border-neutral-800 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 shrink-0">
              <div className="relative z-10">
                <h3 className="text-lg sm:text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-2.5">
                  <i className="fas fa-calendar-check text-orange-500"></i> Validazione Importazione Gare
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">Verifica, aggiorna o aggiungi le gare dal file Excel prima del caricamento definitivo</p>
              </div>
              <div className="relative z-10 shrink-0 flex items-center gap-3 self-end sm:self-auto">
                <span className="bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs text-neutral-700 dark:text-neutral-300 font-bold px-3 py-1.5 rounded-xl">
                  {validationRows.length} gare nel file
                </span>
                <button 
                  onClick={() => setValidationRows(null)} 
                  className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-red-500/15 hover:text-red-500 text-neutral-500 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 transition-all flex items-center justify-center cursor-pointer"
                >
                  <i className="fas fa-times text-sm"></i>
                </button>
              </div>
            </div>

            {/* Information safeguard notice */}
            <div className="bg-blue-50 dark:bg-blue-950/40 border-b border-blue-200 dark:border-blue-800/40 px-5 py-3.5 flex items-start gap-3 shrink-0">
              <i className="fas fa-shield-alt text-blue-600 dark:text-blue-400 text-lg mt-0.5 shrink-0"></i>
              <div className="text-xs text-blue-900 dark:text-blue-200/90 leading-relaxed">
                <strong className="text-blue-800 dark:text-blue-300 font-black uppercase tracking-wide">Salvaguardia Dati Esistenti:</strong> Per le gare già presenti nel sistema, l'importazione aggiornerà i dettagli base senza sovrascrivere o eliminare locandine PDF caricate, note personalizzate, iscrizioni o impostazioni avanzate inserite da admin o società.
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="bg-neutral-50 dark:bg-neutral-950/40 border-b border-neutral-200 dark:border-neutral-800 p-3 flex gap-2 overflow-x-auto shrink-0 justify-center">
              <button
                type="button"
                onClick={() => setValidationFilterTab('all')}
                className={`px-3.5 py-1.5 rounded-xl border text-[11px] font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer ${
                  validationFilterTab === 'all'
                    ? 'border-neutral-300 dark:border-neutral-700 bg-neutral-900 dark:bg-neutral-800 text-[#ffffff] shadow-sm'
                    : 'border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'
                }`}
              >
                <span>Tutti</span>
                <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                  validationFilterTab === 'all' ? 'bg-orange-600 text-[#ffffff]' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'
                }`}>
                  {validationRows.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setValidationFilterTab('update')}
                className={`px-3.5 py-1.5 rounded-xl border text-[11px] font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer ${
                  validationFilterTab === 'update'
                    ? 'border-blue-500/50 bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-200 shadow-sm'
                    : 'border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 hover:border-blue-500/40'
                }`}
              >
                <i className="fas fa-sync-alt text-blue-500 dark:text-blue-400"></i>
                <span>Da Aggiornare</span>
                <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                  validationFilterTab === 'update' ? 'bg-blue-600 text-[#ffffff]' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'
                }`}>
                  {validationRows.filter(r => r.decisionAction === 'update').length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setValidationFilterTab('create')}
                className={`px-3.5 py-1.5 rounded-xl border text-[11px] font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer ${
                  validationFilterTab === 'create'
                    ? 'border-emerald-500/50 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 shadow-sm'
                    : 'border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 hover:border-emerald-500/40'
                }`}
              >
                <i className="fas fa-plus text-emerald-600 dark:text-emerald-400"></i>
                <span>Nuove Gare</span>
                <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                  validationFilterTab === 'create' ? 'bg-emerald-600 text-[#ffffff]' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'
                }`}>
                  {validationRows.filter(r => r.decisionAction === 'create').length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setValidationFilterTab('skip')}
                className={`px-3.5 py-1.5 rounded-xl border text-[11px] font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer ${
                  validationFilterTab === 'skip'
                    ? 'border-neutral-300 dark:border-neutral-700 bg-neutral-200 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200'
                    : 'border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'
                }`}
              >
                <i className="fas fa-ban"></i>
                <span>Da Saltare</span>
                <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                  validationFilterTab === 'skip' ? 'bg-neutral-700 text-[#ffffff]' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'
                }`}>
                  {validationRows.filter(r => r.decisionAction === 'skip').length}
                </span>
              </button>
            </div>

            {/* List of rows */}
            <div className="p-4 overflow-y-auto space-y-3 flex-1 custom-scrollbar bg-neutral-50/50 dark:bg-neutral-950/30">
              {validationRows
                .filter(row => {
                  if (validationFilterTab === 'update') return row.decisionAction === 'update';
                  if (validationFilterTab === 'create') return row.decisionAction === 'create';
                  if (validationFilterTab === 'skip') return row.decisionAction === 'skip';
                  return true;
                })
                .map((row) => (
                  <div 
                    key={row.tempId}
                    className={`bg-[#ffffff] dark:bg-neutral-950/80 border p-4 rounded-2xl transition-all relative overflow-hidden ${
                      row.decisionAction === 'skip' 
                        ? 'border-neutral-200 dark:border-neutral-800/60 opacity-65' 
                        : row.decisionAction === 'update' 
                        ? 'border-blue-300 dark:border-blue-500/30 bg-blue-50/40 dark:bg-blue-950/10' 
                        : 'border-emerald-300 dark:border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/10'
                    }`}
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="space-y-1.5 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {row.isProtected ? (
                            <span className="px-2.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5">
                              <i className="fas fa-shield-alt text-amber-600 dark:text-amber-400"></i> Gara Protetta (Non Modificabile)
                            </span>
                          ) : row.hasNoChanges ? (
                            <span className="px-2.5 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 text-[10px] font-black uppercase tracking-wider flex items-center gap-1">
                              <i className="fas fa-check text-emerald-500 dark:text-emerald-400 text-[9px]"></i> Già Allineata (Nessuna Modifica)
                            </span>
                          ) : row.decisionAction === 'update' ? (
                            <span className="px-2.5 py-0.5 rounded-md bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 text-[10px] font-black uppercase tracking-wider flex items-center gap-1">
                              <i className="fas fa-sync-alt text-[9px]"></i> Aggiornamento Gara Esistente ({row.changes?.length || 0})
                            </span>
                          ) : row.decisionAction === 'create' ? (
                            <span className="px-2.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 text-[10px] font-black uppercase tracking-wider flex items-center gap-1">
                              <i className="fas fa-plus text-[9px]"></i> Nuova Gara
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 text-[10px] font-black uppercase tracking-wider">
                              Incrocio Saltato
                            </span>
                          )}

                          <span className="px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-orange-600 dark:text-orange-400 text-[10px] font-bold">
                            {getDisciplineAcronym(row.discipline)}
                          </span>

                          <span className="px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 text-[10px]">
                            {row.type} ({row.visibility})
                          </span>
                        </div>

                        <h4 className="text-base font-black text-neutral-900 dark:text-[#ffffff] tracking-tight">
                          {row.name}
                        </h4>

                        <div className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-300 flex-wrap">
                          <span className="flex items-center gap-1 text-neutral-800 dark:text-neutral-200 font-medium">
                            <i className="fas fa-map-marker-alt text-orange-500"></i> {row.location}
                          </span>

                          {row.society_code && (
                            <span className="px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-orange-600 dark:text-orange-400 text-[10px] font-mono border border-neutral-200 dark:border-neutral-700 font-bold">
                              Cod. Società: {row.society_code}
                            </span>
                          )}

                          {row.isSocietyMatched ? (
                            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                              <i className="fas fa-check-circle"></i> Società Riconosciuta
                            </span>
                          ) : row.isPlaceholderLoc ? (
                            <span className="text-[10px] text-sky-600 dark:text-sky-400 font-bold flex items-center gap-1">
                              <i className="fas fa-clock"></i> Sede da definire
                            </span>
                          ) : row.society_code ? (
                            <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold flex items-center gap-1">
                              <i className="fas fa-exclamation-triangle"></i> Società Non in Anagrafica
                            </span>
                          ) : null}

                          {row.hasResults && (
                            <span className="text-[10px] text-purple-700 dark:text-purple-400 font-bold flex items-center gap-1 bg-purple-100 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-800/50 px-2 py-0.5 rounded-md">
                              <i className="fas fa-trophy text-purple-600 dark:text-purple-400"></i> {row.existingEvent?.result_count || 0} Risultati Registrati
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-3 text-[11px] text-neutral-500 dark:text-neutral-400 flex-wrap pt-0.5">
                          <span><i className="far fa-calendar-alt text-neutral-400 dark:text-neutral-500 mr-1"></i>{row.start_date ? row.start_date.split('-').reverse().join('/') : ''} {row.end_date && row.end_date !== row.start_date ? `➜ ${row.end_date.split('-').reverse().join('/')}` : ''}</span>
                          <span><i className="fas fa-bullseye text-neutral-400 dark:text-neutral-500 mr-1"></i>{row.targets} piattelli</span>
                          {row.cost && <span><i className="fas fa-tag text-neutral-400 dark:text-neutral-500 mr-1"></i>€ {row.cost}</span>}
                          {row.isPastDate && (
                            <span className="text-amber-600 dark:text-amber-400 font-semibold text-[10px]"><i className="fas fa-history mr-1"></i>Gara Passata</span>
                          )}
                        </div>

                        {/* Protection explanation banner */}
                        {row.isProtected && (
                          <div className="mt-2 p-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 text-[11px] text-amber-900 dark:text-amber-200/90 flex items-center gap-2">
                            <i className="fas fa-lock text-amber-600 dark:text-amber-400 shrink-0"></i>
                            <span><strong>Protezione Dati Storici:</strong> {row.protectionReason}{row.existingEvent?.start_date ? ` (${cleanDateStr(row.existingEvent.start_date).split('-').reverse().join('/')})` : ''}. Questa gara non verrà modificata dall'importazione Excel per salvaguardare lo storico ed i risultati ufficiali.</span>
                          </div>
                        )}

                        {/* Match reason banner if updated */}
                        {!row.isProtected && row.decisionAction === 'update' && row.matchReason && (
                          <div className="mt-1.5 p-2 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/40 text-[11px] text-blue-900 dark:text-blue-200/90 flex items-center gap-2">
                            <i className="fas fa-link text-blue-600 dark:text-blue-400 shrink-0"></i>
                            <span><strong>Corrispondenza Rilevata:</strong> {row.matchReason}</span>
                          </div>
                        )}

                        {/* Field-by-field diff box */}
                        {!row.isProtected && row.decisionAction === 'update' && row.existingEvent && row.changes && row.changes.length > 0 && (
                          <div className="mt-2 p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-blue-200 dark:border-blue-500/30 text-xs space-y-1.5">
                            <div className="text-[10px] font-black uppercase tracking-wider text-blue-700 dark:text-blue-300 flex items-center gap-1.5">
                              <i className="fas fa-exchange-alt"></i>
                              <span>Nuovi dati che verranno aggiornati (solo questi campi):</span>
                            </div>
                            <div className="space-y-1">
                              {row.changes.map((chg: any) => (
                                <div key={chg.field} className="text-[11px] text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold text-neutral-500 dark:text-neutral-400">{chg.label}:</span>
                                  <span className="line-through text-neutral-400 dark:text-neutral-500">{chg.oldVal}</span>
                                  <i className="fas fa-arrow-right text-[9px] text-orange-500 dark:text-orange-400"></i>
                                  <strong className="text-emerald-700 dark:text-emerald-300">{chg.newVal}</strong>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Preserved details indicator for update */}
                        {!row.isProtected && row.decisionAction === 'update' && row.existingEvent && (
                          <div className="mt-2 pt-2 border-t border-neutral-200 dark:border-neutral-800 flex items-center gap-3 text-[10px] text-neutral-500 dark:text-neutral-400 flex-wrap">
                            <span className="text-blue-700 dark:text-blue-300 font-bold">Integrazione sicura:</span>
                            {row.existingEvent.poster_url && (
                              <span className="text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1">
                                <i className="fas fa-file-pdf"></i> Locandina/PDF conservata
                              </span>
                            )}
                            {row.existingEvent.notes && !row.notes && (
                              <span className="text-amber-600 dark:text-yellow-400 font-medium flex items-center gap-1">
                                <i className="fas fa-sticky-note"></i> Note esistenti conservate
                              </span>
                            )}
                            <span className="text-neutral-500 dark:text-neutral-400 italic">Iscrizioni, allegati e campi invariati non verranno toccati</span>
                          </div>
                        )}
                      </div>

                      {/* Decision buttons */}
                      <div className="flex items-center gap-1.5 shrink-0 self-start md:self-center bg-neutral-100 dark:bg-neutral-900 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800">
                        {!row.hasNoChanges && (
                          <button
                            type="button"
                            onClick={() => {
                              setValidationRows(prev => prev?.map(r => r.tempId === row.tempId ? { ...r, decisionAction: r.existingEvent ? 'update' : 'create' } : r) || null);
                            }}
                            className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all cursor-pointer ${
                              row.decisionAction !== 'skip'
                                ? row.decisionAction === 'update' ? 'bg-blue-600 text-[#ffffff]' : 'bg-emerald-600 text-[#ffffff]'
                                : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                            }`}
                          >
                            {row.existingEvent ? 'Aggiorna' : 'Crea'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setValidationRows(prev => prev?.map(r => r.tempId === row.tempId ? { ...r, decisionAction: 'skip' } : r) || null);
                          }}
                          className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all cursor-pointer ${
                            row.decisionAction === 'skip'
                              ? 'bg-neutral-700 text-[#ffffff]'
                              : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                          }`}
                        >
                          {row.hasNoChanges ? 'OK' : 'Salta'}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
            </div>

            {/* Modal Footer */}
            <div className="p-4 sm:p-5 bg-neutral-50 dark:bg-neutral-950/60 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-4 shrink-0">
              <button
                type="button"
                onClick={() => setValidationRows(null)}
                className="px-4 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 text-xs font-black uppercase tracking-wider transition-all cursor-pointer"
              >
                Annulla
              </button>

              <button
                type="button"
                disabled={isSavingImport || validationRows.filter(r => r.decisionAction !== 'skip').length === 0}
                onClick={handleConfirmValidationImport}
                className="px-6 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-[#ffffff] text-xs font-black uppercase tracking-wider transition-all shadow-sm flex items-center gap-2 cursor-pointer"
              >
                {isSavingImport ? (
                  <>
                    <i className="fas fa-spinner fa-spin"></i>
                    <span>Salvataggio in corso...</span>
                  </>
                ) : (
                  <>
                    <i className="fas fa-check-circle"></i>
                    <span>Conferma e Importa ({validationRows.filter(r => r.decisionAction !== 'skip').length} Gare)</span>
                  </>
                )}
              </button>
            </div>

          </div>
        </div>,
        document.body
      )}

      {/* Hidden file input for Excel import */}
      <input 
        type="file" 
        ref={fileInputRef} 
        onChange={handleExcelImport} 
        accept=".xlsx, .xls" 
        className="hidden" 
      />

    </div>
  );
};

export default EventsManager;
