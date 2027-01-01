import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { X, Save, Phone, Calendar, Target, Shield, Info, Users } from 'lucide-react';
import { User, SocietyEvent, EventRegistration, Discipline } from '../types';
import { isMakeABreak } from '../lib/makeABreak';
import { resolveCategoryForDiscipline, formatQualificationDisplay, formatCategoryDisplay } from '../ratingUtils';
import ShooterSearch from './ShooterSearch';
import { useUI } from '../contexts/UIContext';
import { useLanguage } from '../contexts/LanguageContext';
import { isMaskedValue } from '../lib/privacyMask';

interface EventRegistrationModalProps {
  event: SocietyEvent;
  user: User;
  onClose: () => void;
  onSuccess: () => void;
  initialData?: EventRegistration;
}

const SHOTGUN_BRANDS = [
  'Benelli', 'Beretta', 'Browning', 'Caesar Guerini', 'Fabarm', 'Franchi',
  'Krieghoff', 'Marocchi', 'Perazzi', 'Rizzini', 'Sabatti', 'Zoli', 'Altro'
];

const CARTRIDGE_BRANDS = [
  'Baschieri & Pellagri', 'Bornaghi', 'Cheddite', 'Clever', 'Fiocchi',
  'Nobel Sport', 'RC', 'Trust', 'Winchester', 'Altro'
];

const matchBrandOption = (raw: string | null | undefined, options: string[]): string => {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const match = options.find((opt) => opt.toLowerCase() === trimmed.toLowerCase());
  return match || trimmed;
};

export const EventRegistrationModal: React.FC<EventRegistrationModalProps> = ({
  event,
  user,
  onClose,
  onSuccess,
  initialData
}) => {
  const { triggerConfirm, triggerToast } = useUI();
  const { language, t } = useLanguage();
  const SESSIONS = [
    { value: 'morning', label: t('morning') },
    { value: 'afternoon', label: t('afternoon') }
  ];
  const isAdminOrSociety = user.role === 'admin' || user.role === 'society';

  // Generate time slots based on event start/end time with 20 min intervals
  const TIME_SLOTS = useMemo(() => {
    const slots = [];
    const startStr = event.start_time || '08:00';
    const endStr = event.end_time || '18:00';
    
    const [startH, startM] = startStr.split(':').map(Number);
    const [endH, endM] = endStr.split(':').map(Number);
    
    let currentMins = startH * 60 + startM;
    const endTotalMins = endH * 60 + endM;
    
    while (currentMins <= endTotalMins) {
      const h = Math.floor(currentMins / 60);
      const m = currentMins % 60;
      slots.push(`${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`);
      currentMins += 20;
    }
    return slots;
  }, [event.start_time, event.end_time]);

  const [formData, setFormData] = useState({
    user_id: initialData?.user_id || (isAdminOrSociety ? '' : user.id),
    registration_day: initialData?.registration_day || '',
    registration_type: initialData?.registration_type || t('cat_reg'),
    shotgun_brand: initialData?.shotgun_brand
      ? matchBrandOption(initialData.shotgun_brand, SHOTGUN_BRANDS)
      : (initialData ? '' : (isAdminOrSociety ? '' : matchBrandOption(user.shotgun_brand, SHOTGUN_BRANDS))),
    cartridge_brand: initialData?.cartridge_brand
      ? matchBrandOption(initialData.cartridge_brand, CARTRIDGE_BRANDS)
      : (initialData ? '' : (isAdminOrSociety ? '' : matchBrandOption(user.cartridge_brand, CARTRIDGE_BRANDS))),
    shooting_session: initialData?.shooting_session || 'morning',
    notes: initialData?.notes || '',
    phone: initialData?.phone || (isAdminOrSociety ? '' : (user.phone || ''))
  });

  const isQualificationReg = /qualif/i.test(formData.registration_type || '');

  // Keep formData in sync with initialData if it changes
  useEffect(() => {
    if (initialData) {
      setFormData({
        user_id: initialData.user_id,
        registration_day: initialData.registration_day || '',
        registration_type: initialData.registration_type || t('cat_reg'),
        shotgun_brand: matchBrandOption(initialData.shotgun_brand, SHOTGUN_BRANDS),
        cartridge_brand: matchBrandOption(initialData.cartridge_brand, CARTRIDGE_BRANDS),
        shooting_session: initialData.shooting_session || 'morning',
        notes: initialData.notes || '',
        phone: initialData.phone || user.phone || ''
      });
    }
  }, [initialData, user.phone, t]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSuccessDetail, setShowSuccessDetail] = useState(false);
  const [shooters, setShooters] = useState<any[]>([]);
  const [teammates, setTeammates] = useState<number[]>([]);
  const [eventRegistrations, setEventRegistrations] = useState<any[]>([]);
  const [eventSquads, setEventSquads] = useState<any[]>([]);

  // Fetch registrations and squads to calculate occupancy
  useEffect(() => {
    const fetchData = async () => {
      try {
        const [regRes, squadRes] = await Promise.all([
          fetch(`/api/events/${event.id}/registrations`),
          fetch(`/api/events/${event.id}/squads`)
        ]);
        
        if (regRes.ok) {
          const data = await regRes.json();
          setEventRegistrations(data);
        }
        
        if (squadRes.ok) {
          const data = await squadRes.json();
          setEventSquads(data);
        }
      } catch (err) {
        console.error("Failed to fetch event data", err);
      }
    };
    fetchData();
  }, [event.id]);

  // Calculate availability
  const availableSlotsAtTime = useMemo(() => {
    const normalizeDate = (dateStr: string) => {
      if (!dateStr) return '';
      // Support ISO strings, DD/MM/YYYY and YYYY-MM-DD
      const baseDate = dateStr.split('T')[0].trim();
      if (baseDate.includes('/')) {
        const parts = baseDate.split('/');
        if (parts.length === 3) {
          const day = parts[0].padStart(2, '0');
          const month = parts[1].padStart(2, '0');
          const year = parts[2];
          return `${year}-${month}-${day}`;
        }
      } else if (baseDate.includes('-')) {
        const parts = baseDate.split('-');
        if (parts.length === 3) {
          if (parts[0].length === 4) {
            const year = parts[0];
            const month = parts[1].padStart(2, '0');
            const day = parts[2].padStart(2, '0');
            return `${year}-${month}-${day}`;
          } else {
            const day = parts[0].padStart(2, '0');
            const month = parts[1].padStart(2, '0');
            const year = parts[2];
            return `${year}-${month}-${day}`;
          }
        }
      }
      return baseDate;
    };

    const normalizeTime = (timeStr: string) => {
      if (!timeStr) return '';
      const trimmed = timeStr.trim().toLowerCase();
      if (trimmed === 'morning' || trimmed === 'afternoon') return trimmed;
      // Normalize 10:0 to 10:00
      if (/^\d{1,2}:\d{1,2}$/.test(trimmed)) {
        const [h, m] = trimmed.split(':');
        return `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
      }
      return trimmed;
    };

    const occupancy: Record<string, Record<string, number>> = {};
    
    // 1. Count people assigned to squads (Round 1 is the primary session)
    eventSquads.forEach(squad => {
      const day = normalizeDate(squad.squad_day);
      const time = normalizeTime(squad.start_time);
      if (!day || !time || (squad.round_number || 1) !== 1) return;
      
      if (!occupancy[day]) occupancy[day] = {};
      occupancy[day][time] = (occupancy[day][time] || 0) + (squad.members?.length || 0);
    });

    // 2. Track which registrations are already in squads to avoid double counting
    const assignedRegIds = new Set();
    eventSquads.forEach(squad => {
      if ((squad.round_number || 1) === 1) {
        squad.members?.forEach((m: any) => assignedRegIds.add(m.registration_id));
      }
    });

    // 3. Add registrations NOT in squads that have a session preference
    eventRegistrations.forEach(reg => {
      if (assignedRegIds.has(reg.id)) return;
      
      const day = normalizeDate(reg.registration_day);
      const time = normalizeTime(reg.shooting_session);
      if (!day || !time) return;
      
      const normDay = day.trim();
      if (!occupancy[normDay]) occupancy[normDay] = {};
      occupancy[normDay][time] = (occupancy[normDay][time] || 0) + 1;
    });

    const fieldsCount = Number(event.total_fields) || 1;
    const isFieldsOn = event.use_fields_capacity === true;
    const maxPerSlot = isFieldsOn ? fieldsCount * 6 : 6;

    // Helper to calculate capacity for sessions
    const getSessionCapacity = (type: 'morning' | 'afternoon') => {
      const startStr = event.start_time || '08:00';
      const endStr = event.end_time || '18:00';
      const [startH, startM] = startStr.split(':').map(Number);
      const [endH, endM] = endStr.split(':').map(Number);
      const startMins = startH * 60 + startM;
      const endMins = endH * 60 + endM;

      if (type === 'morning') {
        // Morning is from start_time to 13:00 (exclusive of 13:00 start)
        const mornEndMins = 13 * 60;
        const totalMins = mornEndMins - startMins;
        if (totalMins <= 0) return 0;
        const slotsCount = Math.ceil(totalMins / 20);
        return slotsCount * maxPerSlot;
      } else {
        // Afternoon is from 13:20 to end_time
        const aftStartMins = 13 * 60 + 20;
        const totalMins = endMins - aftStartMins;
        if (totalMins < 0) return 0;
        const slotsCount = Math.floor(totalMins / 20) + 1; // +1 to include the end_time slot
        return slotsCount * maxPerSlot;
      }
    };
    
    return (day: string, time: string) => {
      if (!day) return true;
      const normalizedTargetDay = normalizeDate(day).trim();
      const normalizedTime = normalizeTime(time);
      const dayOccupancy = occupancy[normalizedTargetDay] || {};
      
      if (normalizedTime === 'morning') {
        const morningCapacity = getSessionCapacity('morning');
        const morningCount = (dayOccupancy['morning'] || 0) + 
          Object.entries(dayOccupancy).reduce((sum, [slot, count]) => {
            if (/^\d{2}:\d{2}$/.test(slot)) {
              const [h, m] = slot.split(':').map(Number);
              const mins = h * 60 + m;
              if (mins < 13 * 60) return sum + count;
            }
            return sum;
          }, 0);
        return { isAvailable: morningCount < morningCapacity, count: morningCount, max: morningCapacity };
      }
      
      if (normalizedTime === 'afternoon') {
        const afternoonCapacity = getSessionCapacity('afternoon');
        const afternoonCount = (dayOccupancy['afternoon'] || 0) + 
          Object.entries(dayOccupancy).reduce((sum, [slot, count]) => {
            if (/^\d{2}:\d{2}$/.test(slot)) {
              const [h, m] = slot.split(':').map(Number);
              const mins = h * 60 + m;
              if (mins >= 13 * 60 + 20) return sum + count;
            }
            return sum;
          }, 0);
        return { isAvailable: afternoonCount < afternoonCapacity, count: afternoonCount, max: afternoonCapacity };
      }
      
      const count = dayOccupancy[normalizedTime] || 0;
      return { isAvailable: count < maxPerSlot, count, max: maxPerSlot };
    };
  }, [eventRegistrations, eventSquads, event.total_fields, event.use_fields_capacity]);

  const [selectedShooter, setSelectedShooter] = useState<any>(() => {
    if (initialData) {
      console.log("EventRegistrationModal: Mapping initialData to selectedShooter", {
        user_id: initialData.user_id,
        first_name: initialData.first_name,
        last_name: initialData.last_name,
        shooter_code: initialData.shooter_code
      });
      return { 
        id: initialData.user_id, 
        name: initialData.first_name || (initialData.user_id === user.id ? user.name : ''), 
        surname: initialData.last_name || (initialData.user_id === user.id ? user.surname : ''),
        shooter_code: initialData.shooter_code || (initialData.user_id === user.id ? user.shooter_code : ''),
        society: initialData.society || (initialData.user_id === user.id ? user.society : ''),
        category: initialData.category || '',
        discipline_categories: (initialData as any).discipline_categories || (initialData.user_id === user.id ? user.discipline_categories : undefined),
        is_cacciatore: (initialData as any).is_cacciatore ?? (initialData.user_id === user.id ? user.is_cacciatore : false),
        is_amatore: (initialData as any).is_amatore ?? (initialData.user_id === user.id ? user.is_amatore : false),
        qualification: initialData.qualification || (initialData.user_id === user.id ? user.qualification : '')
      };
    }
    return isAdminOrSociety ? null : user;
  });

  // UseEffect to update selectedShooter details if they are missing and we load the shooters list
  useEffect(() => {
    if (initialData && shooters.length > 0) {
      const fullShooter = shooters.find(s => s.id === initialData.user_id);
      if (fullShooter) {
        setSelectedShooter((prev: any) => ({
          ...prev,
          name: fullShooter.name || prev.name,
          surname: fullShooter.surname || prev.surname,
          shooter_code: fullShooter.shooter_code || prev.shooter_code,
          society: fullShooter.society || prev.society,
          category: fullShooter.category || prev.category,
          discipline_categories: fullShooter.discipline_categories ?? prev.discipline_categories,
          is_cacciatore: fullShooter.is_cacciatore ?? prev.is_cacciatore,
          is_amatore: fullShooter.is_amatore ?? prev.is_amatore,
          qualification: fullShooter.qualification || prev.qualification
        }));
      }
    }
  }, [shooters, initialData]);

  useEffect(() => {
    const fetchShooters = async () => {
      try {
        const usersUrl = (user.role === 'admin' || user.role === 'society')
          ? `/api/admin/users?lite=true&excludeRole=society${user.role === 'society' ? '&all=true' : ''}`
          : `/api/shooters-list`;
        const res = await fetch(usersUrl);
        if (res.ok) {
          const data = await res.json();
          const shootersData = Array.isArray(data) ? data : (data.users || []);
          setShooters(shootersData);
        }
      } catch (err) {
        console.error("Failed to fetch shooters", err);
      }
    };
    fetchShooters();
  }, [user.role]);

  const getEventDays = () => {
    if (!event.start_date || !event.end_date) return [];
    
    // Parse manually to avoid timezone issues
    const [startY, startM, startD] = event.start_date.split('-').map(Number);
    const [endY, endM, endD] = event.end_date.split('-').map(Number);
    
    const start = new Date(startY, startM - 1, startD);
    const end = new Date(endY, endM - 1, endD);
    const days = [];
    let current = new Date(start);
    
    while (current <= end) {
      const y = current.getFullYear();
      const m = String(current.getMonth() + 1).padStart(2, '0');
      const d = String(current.getDate()).padStart(2, '0');
      days.push(`${y}-${m}-${d}`);
      current.setDate(current.getDate() + 1);
    }
    return days;
  };

  const eventDays = getEventDays();
  const isSingleDay = eventDays.length <= 1;

  useEffect(() => {
    if (!initialData && eventDays.length > 0) {
      if (isSingleDay) {
        setFormData(prev => ({ ...prev, registration_day: eventDays[0] }));
      } else if (!formData.registration_day) {
        setFormData(prev => ({ ...prev, registration_day: eventDays[0] }));
      }
    }
  }, [eventDays, isSingleDay, initialData, formData.registration_day]);

  const handleShooterSelect = (_val: any, id?: number) => {
    const shooter = shooters.find(s => s.id === id);
    if (shooter) {
      setSelectedShooter(shooter);
      setFormData(prev => ({
        ...prev,
        user_id: shooter.id,
        phone: shooter.phone || '',
        shotgun_brand: matchBrandOption(shooter.shotgun_brand, SHOTGUN_BRANDS),
        cartridge_brand: matchBrandOption(shooter.cartridge_brand, CARTRIDGE_BRANDS)
      }));
    }
  };

  const handleSubmit = async (e: React.FormEvent, addToSquadFlag = false) => {
    e.preventDefault();
    
    if (!formData.user_id) return;

    const addToSquad = addToSquadFlag;

    triggerConfirm(
      initialData ? (language === 'it' ? 'Conferma Modifica' : 'Confirm Edit') : t('confirm_reg'),
      language === 'it' 
        ? `Sei sicuro di voler ${initialData ? 'modificare l\'iscrizione' : 'iscrivere'} ${selectedShooter?.name} ${selectedShooter?.surname} alla gara "${event.name}"?`
        : `Are you sure you want to ${initialData ? 'edit the registration' : 'register'} ${selectedShooter?.name} ${selectedShooter?.surname} to the event "${event.name}"?`,
      async () => {
        setIsSubmitting(true);
        setError(null);

        try {
          const url = initialData 
            ? `/api/events/${event.id}/registrations/${initialData.id}`
            : `/api/events/${event.id}/register`;
          
          const method = initialData ? 'PUT' : 'POST';

          const response = await fetch(url, {
            method,
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              ...formData,
              teammate_ids: teammates,
              addToSquad: addToSquad
            })
          });

          if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || 'Errore durante l\'operazione');
          }

          const responseData = await response.json().catch(() => null);
          if (responseData?.category_warning) {
            triggerToast?.(responseData.category_warning, 'info');
          }

          if (!initialData) {
            setShowSuccessDetail(true);
          } else {
            triggerToast?.(language === 'it' ? 'Iscrizione aggiornata con successo!' : 'Registration updated successfully!', 'success');
            onSuccess();
            onClose();
          }
        } catch (err: any) {
          setError(err.message);
        } finally {
          setIsSubmitting(false);
        }
      },
      initialData ? 'Salva' : 'Iscriviti',
      'primary'
    );
  };

  if (showSuccessDetail) {
    return createPortal(
      <div className="fixed inset-0 z-[1300] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
        <motion.div 
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          className="bg-[#ffffff] dark:bg-neutral-900 rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-neutral-200 dark:border-neutral-800 p-8 text-center"
        >
          <div className="w-20 h-20 bg-emerald-500/15 rounded-full flex items-center justify-center mx-auto mb-6">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, type: "spring" }}
            >
              <Save className="w-10 h-10 text-emerald-500" />
            </motion.div>
          </div>
          
          <h3 className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight mb-2">{t('reg_confirmed')}</h3>
          <p className="text-neutral-500 dark:text-neutral-400 text-sm mb-8">{t('reg_success_msg')}</p>
          
          <div className="bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-6 mb-8 text-left space-y-4">
            <div>
              <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest block mb-1">{t('event_label') || t('gara')}</label>
              <p className="text-neutral-900 dark:text-[#ffffff] font-bold">{event.name}</p>
            </div>
            <div>
              <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest block mb-1">{t('shooter')}</label>
              <p className="text-neutral-900 dark:text-[#ffffff] font-bold">{selectedShooter?.name} {selectedShooter?.surname}</p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest block mb-1">
                  {isQualificationReg ? 'Qualifica' : 'Categoria'}
                </label>
                <p className="text-neutral-900 dark:text-[#ffffff] font-bold">
                  {isQualificationReg
                    ? (formatQualificationDisplay(selectedShooter?.qualification, event.type, true) || 'N/D')
                    : (selectedShooter ? formatCategoryDisplay(resolveCategoryForDiscipline(selectedShooter, event.discipline), 'N/D') : 'N/D')}
                </p>
              </div>
              <div>
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest block mb-1">{t('registration_type_label')}</label>
                <p className="text-neutral-900 dark:text-[#ffffff] font-bold text-xs">{formData.registration_type}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest block mb-1">{t('day_label') || 'Giorno'}</label>
                <p className="text-neutral-900 dark:text-[#ffffff] font-bold">{formData.registration_day}</p>
              </div>
              <div>
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest block mb-1">{t('session_label') || 'Sessione'}</label>
                <p className="text-neutral-900 dark:text-[#ffffff] font-bold">
                  {formData.shooting_session === 'morning' ? t('morning') : 
                   formData.shooting_session === 'afternoon' ? t('afternoon') : 
                   `alle ${formData.shooting_session}`}
                </p>
              </div>
            </div>
          </div>
          
          <button
            onClick={() => {
              onSuccess();
              onClose();
            }}
            className="w-full py-4 rounded-2xl bg-orange-600 text-[#ffffff] font-black uppercase tracking-widest hover:bg-orange-500 transition-all shadow-lg shadow-orange-600/20"
          >
            {t('close_and_continue')}
          </button>
        </motion.div>
      </div>,
      document.body
    );
  }

  return createPortal(
    <div className="fixed inset-0 z-[1200] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="bg-[#ffffff] dark:bg-neutral-900 rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden border border-neutral-200 dark:border-neutral-800 flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-300">
        <div className="p-6 sm:p-8 border-b border-neutral-200 dark:border-neutral-800 flex justify-between items-center bg-neutral-50 dark:bg-neutral-950/60 shrink-0">
          <div>
            <h3 className="text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight leading-none">{initialData ? t('edit_registration') : t('reg_title')}</h3>
            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 mt-1">
              <p className="text-[10px] text-orange-500 font-black uppercase tracking-widest">{event.name}</p>
              <span className="hidden sm:inline text-neutral-400 dark:text-neutral-600">•</span>
              <p className="text-[10px] text-neutral-500 dark:text-neutral-400 font-bold uppercase tracking-wider flex items-center gap-1">
                <Calendar className="w-2.5 h-2.5" />
                {new Date(event.start_date).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-GB')}
                {event.start_date !== event.end_date && ` - ${new Date(event.end_date).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-GB')}`}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="w-10 h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 hover:bg-red-600 hover:text-[#ffffff] transition-all flex items-center justify-center shadow-sm border border-neutral-200 dark:border-neutral-700">
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-6 sm:p-8 overflow-y-auto custom-scrollbar flex-1">
          <form id="registration-form" autoComplete="off" onSubmit={handleSubmit} className="space-y-6">
            {/* User Info */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl border border-neutral-200 dark:border-neutral-800">
              {(user.role === 'admin' || user.role === 'society') ? (
                <div className="md:col-span-2">
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest mb-1 block">{t('select_shooter_label')} *</label>
                  <ShooterSearch 
                    value={selectedShooter?.id || ''}
                    onChange={handleShooterSelect}
                    shooters={shooters}
                    useId={true}
                    discipline={event.discipline}
                    eventType={event.type}
                    displayMode={isQualificationReg ? 'qualification' : 'category'}
                    className="w-full"
                  />
                </div>
              ) : (
                <div>
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">{t('shooter')}</label>
                  <p className="font-bold text-neutral-900 dark:text-[#ffffff]">{selectedShooter?.name} {selectedShooter?.surname}</p>
                </div>
              )}
              
              <div>
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">{t('shooter_code_label')} *</label>
                <p className="font-bold text-neutral-900 dark:text-[#ffffff]">{selectedShooter?.shooter_code || '-'}</p>
              </div>
              <div>
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">{t('societies')} *</label>
                <p className="font-bold text-neutral-900 dark:text-[#ffffff]">{selectedShooter?.society || '-'}</p>
              </div>
              <div>
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">
                  {isQualificationReg ? 'Qualifica *' : 'Categoria *'}
                </label>
                {isQualificationReg ? (
                  <p className="font-bold text-neutral-900 dark:text-[#ffffff]">
                    {selectedShooter ? (formatQualificationDisplay(selectedShooter.qualification, event.type, true) || 'N/D') : '-'}
                  </p>
                ) : (
                  (() => {
                    const resolvedCat = selectedShooter ? formatCategoryDisplay(resolveCategoryForDiscipline(selectedShooter, event.discipline), 'N/D') : '-';
                    return (
                      <>
                        <p className="font-bold text-neutral-900 dark:text-[#ffffff]">{resolvedCat}</p>
                        {selectedShooter && resolvedCat === 'N/D' && (
                          <p className="text-[10px] font-bold text-amber-600 dark:text-amber-400 mt-1 leading-snug">
                            {language === 'it'
                              ? `Categoria per ${event.discipline} non presente in Discipline Categories. Aggiorna dalla Banca Dati FITAV (se non trovato resterà N/D).`
                              : `Category for ${event.discipline} missing in Discipline Categories. Update from FITAV database (otherwise N/D).`}
                          </p>
                        )}
                      </>
                    );
                  })()
                )}
              </div>
            </div>

            <div className="space-y-4">
              {/* Phone (Editable) */}
              <div className="space-y-1">
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1 flex items-center gap-2">
                  <Phone className="w-3 h-3 text-orange-500" />
                  {t('phone')} *
                </label>
                <input
                  type="tel"
                  required
                  value={formData.phone}
                  onChange={e => setFormData({ ...formData, phone: e.target.value })}
                  placeholder={t('enter_phone_placeholder')}
                  className={`w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 text-neutral-900 dark:text-[#ffffff] rounded-xl focus:border-orange-600 outline-none transition-all placeholder:text-neutral-400 dark:placeholder:text-neutral-500 ${isMaskedValue(formData.phone) ? 'font-mono text-neutral-600 dark:text-neutral-300' : ''}`}
                />
                {isMaskedValue(formData.phone) && (
                  <p className="text-[10px] text-neutral-500 dark:text-neutral-400 ml-1">
                    Numero protetto: sarà conservato invariato al salvataggio, oppure inseriscine uno nuovo per aggiornarlo.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Day Selection */}
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1 flex items-center gap-2">
                    <Calendar className="w-3 h-3 text-orange-500" />
                    {t('select_day')} *
                  </label>
                  {isSingleDay ? (
                    <div className="w-full px-4 py-3 bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400 rounded-xl flex items-center justify-between cursor-not-allowed opacity-80">
                      <span className="font-bold">
                        {(() => {
                          const date = new Date(formData.registration_day);
                          if (isNaN(date.getTime())) return formData.registration_day;
                          const dayNum = String(date.getDate()).padStart(2, '0');
                          const monthNum = String(date.getMonth() + 1).padStart(2, '0');
                          const yearNum = date.getFullYear();
                          return `${dayNum}/${monthNum}/${yearNum}`;
                        })()}
                      </span>
                      <Shield className="w-3 h-3 text-neutral-400 dark:text-neutral-600" />
                    </div>
                  ) : (
                    <select
                      value={formData.registration_day}
                      required
                      onChange={e => setFormData({ ...formData, registration_day: e.target.value })}
                      className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 text-neutral-900 dark:text-[#ffffff] rounded-xl focus:border-orange-600 outline-none transition-all appearance-none"
                    >
                      <option value="" disabled>Seleziona Giorno</option>
                      {eventDays.map(day => {
                        const date = new Date(day);
                        const dayNum = String(date.getDate()).padStart(2, '0');
                        const monthNum = String(date.getMonth() + 1).padStart(2, '0');
                        return (
                          <option key={day} value={day}>{dayNum}/{monthNum}</option>
                        );
                      })}
                    </select>
                  )}
                </div>

                {/* Registration Type */}
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1 flex items-center gap-2">
                    <Target className="w-3 h-3 text-orange-500" />
                    {t('registration_type_label')} *
                  </label>
                  <select
                    value={formData.registration_type}
                    required
                    onChange={e => setFormData({ ...formData, registration_type: e.target.value })}
                    className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 text-neutral-900 dark:text-[#ffffff] rounded-xl focus:border-orange-600 outline-none transition-all appearance-none"
                  >
                    <option value={t('cat_reg')}>{t('cat_reg')}</option>
                    <option value="Iscrizione per qualifica">Iscrizione per qualifica</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Shotgun */}
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1 flex items-center gap-2">
                    <Shield className="w-3 h-3 text-orange-500" />
                    {t('shotgun_brand')} *
                  </label>
                  <select
                    value={formData.shotgun_brand}
                    required
                    onChange={e => setFormData({ ...formData, shotgun_brand: e.target.value })}
                    className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 text-neutral-900 dark:text-[#ffffff] rounded-xl focus:border-orange-600 outline-none transition-all appearance-none"
                  >
                    <option value="">{t('select_dot')}</option>
                    {formData.shotgun_brand && !SHOTGUN_BRANDS.includes(formData.shotgun_brand) && (
                      <option value={formData.shotgun_brand}>{formData.shotgun_brand}</option>
                    )}
                    {SHOTGUN_BRANDS.map(brand => (
                      <option key={brand} value={brand}>{brand === 'Altro' ? (language === 'it' ? 'Altro' : 'Other') : brand}</option>
                    ))}
                  </select>
                </div>

                {/* Cartridge */}
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1 flex items-center gap-2">
                    <Info className="w-3 h-3 text-orange-500" />
                    {t('cartridge_brand')} *
                  </label>
                  <select
                    value={formData.cartridge_brand}
                    required
                    onChange={e => setFormData({ ...formData, cartridge_brand: e.target.value })}
                    className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 text-neutral-900 dark:text-[#ffffff] rounded-xl focus:border-orange-600 outline-none transition-all appearance-none"
                  >
                    <option value="">{t('select_dot')}</option>
                    {formData.cartridge_brand && !CARTRIDGE_BRANDS.includes(formData.cartridge_brand) && (
                      <option value={formData.cartridge_brand}>{formData.cartridge_brand}</option>
                    )}
                    {CARTRIDGE_BRANDS.map(brand => (
                      <option key={brand} value={brand}>{brand === 'Altro' ? (language === 'it' ? 'Altro' : 'Other') : brand}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-4 p-4 bg-neutral-50 dark:bg-neutral-950/40 rounded-2xl border border-neutral-200 dark:border-neutral-800">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1 flex items-center gap-2">
                    <Target className="w-3 h-3 text-orange-500" />
                    {t('session_label') || 'Sessione di Tiro'} *
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {SESSIONS.map(session => (
                      <button
                        key={session.value}
                        type="button"
                        onClick={() => setFormData({ ...formData, shooting_session: session.value })}
                        className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${
                          (formData.shooting_session === session.value)
                            ? 'bg-orange-600 text-[#ffffff] border-orange-500 shadow-lg'
                            : 'bg-[#ffffff] dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border-neutral-300 dark:border-neutral-700 hover:border-orange-500/50'
                        }`}
                      >
                        {session.label}
                      </button>
                    ))}
                  </div>
                </div>

                {(event.show_time_slot_to_shooters !== false || (user?.role === 'admin' || user?.role === 'society')) && (
                  <div className="space-y-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                    <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1 flex items-center gap-2">
                      <Target className="w-3 h-3 text-orange-500" />
                      {t('time_slot') || (language === 'it' ? 'Oppure scegli orario specifico' : 'Or choose specific time')}
                    </label>
                    <select
                      value={TIME_SLOTS.includes(formData.shooting_session) ? formData.shooting_session : ""}
                      onChange={e => setFormData({ ...formData, shooting_session: e.target.value })}
                      className="w-full px-4 py-3 bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 text-neutral-900 dark:text-[#ffffff] rounded-xl focus:border-orange-600 outline-none transition-all appearance-none"
                    >
                      <option value="">-- {t('select_time_placeholder')} --</option>
                      {TIME_SLOTS.map(time => {
                        const result = availableSlotsAtTime(formData.registration_day, time);
                        const isAvailable = typeof result === 'boolean' ? result : result.isAvailable;
                        const count = typeof result === 'object' ? result.count : 0;
                        const max = typeof result === 'object' ? result.max : 6;
                        
                        // Hide full slots unless it's the currently selected one
                        if (!isAvailable && formData.shooting_session !== time) return null;
                        
                        return (
                          <option key={time} value={time}>
                            {time} ({count}/{max}) {!isAvailable && '(Pieno)'}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}
              </div>

              {/* Make a Break Trio Selection */}
              {isMakeABreak(event.discipline as Discipline) && !initialData && (
                <div className="bg-orange-500/10 border border-orange-500/30 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-orange-600 dark:text-orange-400 font-bold text-xs sm:text-sm">
                    <Users className="w-4 h-4 text-orange-500" />
                    <span>{language === 'it' ? 'Iscrizione Trio Make a Break' : 'Make a Break Trio Registration'}</span>
                  </div>
                  <p className="text-[11px] text-neutral-600 dark:text-neutral-400 leading-relaxed">
                    {language === 'it' 
                      ? 'In questa gara puoi selezionare fino a 2 amici per iscriverli insieme a te nello stesso orario e sparare nella stessa batteria!'
                      : 'In this event you can select up to 2 friend shooters to register them together in the same time slot & squad!'
                    }
                  </p>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-neutral-600 dark:text-neutral-400 uppercase tracking-widest block">
                      {language === 'it' ? 'Compagni di Batteria (max 2 tiratori)' : 'Teammates (max 2 shooters)'}
                    </label>
                    <ShooterSearch
                      value={teammates}
                      onChange={(val: any) => {
                        if (Array.isArray(val) && val.length <= 2) {
                          setTeammates(val);
                        }
                      }}
                      shooters={shooters.filter(s => s.id !== (formData.user_id ? Number(formData.user_id) : user.id))}
                      useId={true}
                      multiple={true}
                      discipline={event.discipline}
                      eventType={event.type}
                      displayMode={isQualificationReg ? 'qualification' : 'category'}
                      placeholder={language === 'it' ? "Cerca e aggiungi un compagno..." : "Search and add a teammate..."}
                    />
                  </div>
                </div>
              )}

              {/* Notes */}
              <div className="space-y-1">
                <div className="flex justify-between items-center ml-1">
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">{language === 'it' ? 'Note' : 'Notes'}</label>
                </div>
                <textarea
                  value={formData.notes}
                  onChange={e => setFormData({ ...formData, notes: e.target.value })}
                  placeholder={language === 'it' ? "Eventuali note o richieste particolari..." : "Any extra notes or requests..."}
                  className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 text-neutral-900 dark:text-[#ffffff] rounded-xl focus:border-orange-600 outline-none min-h-[100px] resize-none placeholder:text-neutral-400 dark:placeholder:text-neutral-500"
                />
              </div>
            </div>

            {error && (
              <div className="p-3 bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/30 rounded-xl text-xs font-bold">
                {error}
              </div>
            )}

            <div className="sticky bottom-0 bg-[#ffffff]/95 dark:bg-neutral-900/95 backdrop-blur-sm py-4 border-t border-neutral-200 dark:border-neutral-800 mt-8 flex flex-wrap justify-end gap-3 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl text-[10px] font-black uppercase transition-all bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700"
              >
                {t('close')}
              </button>
              
              {isAdminOrSociety && !initialData && (
                <button
                  type="button"
                  disabled={isSubmitting || !formData.user_id || !/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/.test(formData.shooting_session)}
                  onClick={(e) => {
                    handleSubmit(e as any, true);
                  }}
                  className="px-5 py-2.5 rounded-xl text-[10px] font-black uppercase transition-all bg-blue-600 text-[#ffffff] hover:bg-blue-500 shadow-lg shadow-blue-600/20 flex items-center justify-center gap-2 disabled:opacity-50"
                  title={!/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/.test(formData.shooting_session) ? "Seleziona un orario preciso per questa funzione" : ""}
                >
                  {isSubmitting ? (
                    <div className="w-4 h-4 border-2 border-[#ffffff]/30 border-t-[#ffffff] rounded-full animate-spin" />
                  ) : (
                    <>
                      <Target className="w-4 h-4" />
                      {t('enroll_and_squad') || 'Iscrivi e Inserisci in batteria'}
                    </>
                  )}
                </button>
              )}

              <button
                type="submit"
                form="registration-form"
                disabled={isSubmitting || !formData.user_id}
                className="px-5 py-2.5 rounded-xl text-[10px] font-black uppercase transition-all bg-orange-600 text-[#ffffff] hover:bg-orange-500 shadow-lg shadow-orange-600/20 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isSubmitting ? (
                  <div className="w-4 h-4 border-2 border-[#ffffff]/30 border-t-[#ffffff] rounded-full animate-spin" />
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    {initialData ? (language === 'it' ? 'Salva Modifiche' : 'Save Changes') : t('confirm_reg')}
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>,
    document.body
  );

};
