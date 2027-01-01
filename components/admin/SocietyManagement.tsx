import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { GestureHandling } from 'leaflet-gesture-handling';
import 'leaflet-gesture-handling/dist/leaflet-gesture-handling.css';
import * as XLSX from 'xlsx';
import SocietyDetailModal from '../SocietyDetailModal';
import { Discipline, getDisciplineAcronym } from '../../types';
import { useAdmin } from '../../contexts/AdminContext';
import { useUI } from '../../contexts/UIContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { compressImage } from '../../lib/imageCompressor';
import { buildSocietyNavigationUrl } from '../../lib/mapsUtils';
import ProBadge from '../ProBadge';

// Fix Leaflet default icon issue
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

// Register GestureHandling
L.Map.addInitHook('addHandler', 'gestureHandling', GestureHandling);

// Red icon for user's society
const redIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-red.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

// Orange icon for other societies
const orangeIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-orange.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

// Map Resizer component to fix Leaflet "half-loaded" issue
function MapResizer() {
  const map = useMap();
  useEffect(() => {
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 100);
    return () => clearTimeout(timer);
  }, [map]);
  return null;
}

// Gesture handler to require two fingers to drag the map
function GestureHandler() {
  const map = useMap();
  useEffect(() => {
    (map as any).gestureHandling.enable();
    return () => {
      (map as any).gestureHandling.disable();
    };
  }, [map]);
  return null;
}

interface SocietyManagementProps {
  currentUser: any;
  token: string;
  readOnly?: boolean;
  onSettingsUpdate?: () => void;
}

// Society Card Component
const SocietyCard = React.memo(({ 
  soc, 
  currentUser, 
  onSelect 
}: { 
  soc: any, 
  currentUser: any, 
  onSelect: (soc: any) => void 
}) => {
  const isMySoc = currentUser?.society?.trim().toLowerCase() === soc.name.trim().toLowerCase();
  const isPro = String(soc.plan || 'base').toLowerCase() === 'pro';
  const { t } = useLanguage();
  
  return (
    <div 
      onClick={() => onSelect(soc)}
      className={`${
        isMySoc
          ? 'bg-emerald-500/5 dark:bg-emerald-950/20 border-emerald-500 shadow-[0_0_15px_rgba(34,197,94,0.12)]'
          : isPro
            ? 'bg-gradient-to-br from-amber-500/10 via-[#ffffff] to-orange-500/5 dark:from-amber-500/10 dark:via-neutral-900 dark:to-orange-600/5 border-amber-400/70 shadow-sm hover:border-amber-400'
            : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800'
      } border rounded-2xl p-4 relative flex items-center gap-4 cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800/70 transition-all group shadow-sm hover:shadow-md`}
    >
      {soc.logo ? (
        <img src={soc.logo} alt={soc.name} className={`w-12 h-12 rounded-xl object-cover border ${isPro ? 'border-amber-400/60' : 'border-neutral-200 dark:border-neutral-800'} flex-shrink-0`} />
      ) : (
        <div className={`w-12 h-12 rounded-xl bg-neutral-100 dark:bg-neutral-800 border ${isPro ? 'border-amber-400/60 text-amber-500' : 'border-neutral-200 dark:border-neutral-800 text-neutral-400 dark:text-neutral-500'} flex items-center justify-center flex-shrink-0`}>
          <i className={`fas ${isPro ? 'fa-crown' : 'fa-building'} text-xl`}></i>
        </div>
      )}
      <div className="flex-1 min-w-0">
        <h3 className="text-sm font-black text-neutral-900 dark:text-[#ffffff] truncate group-hover:text-orange-500 transition-colors flex items-center gap-2">
          <span className="truncate">{soc.name} {soc.code ? <span className="text-orange-500 font-bold ml-1">({soc.code})</span> : ''}</span>
          {isPro && <ProBadge size="xs" />}
          {currentUser?.role === 'admin' && (
            <>
              <span 
                className={`w-2 h-2 rounded-full shrink-0 ${soc.google_maps_link ? 'bg-green-500 shadow-[0_0_5px_rgba(34,197,94,0.5)]' : 'bg-red-500 shadow-[0_0_5px_rgba(239,68,68,0.5)]'}`} 
                title={soc.google_maps_link ? t('maps_link_present') : t('maps_link_missing')}
              ></span>
              {!isPro && soc.has_account ? (
                <span className="px-1.5 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 text-[8px] font-black uppercase tracking-wider shrink-0">
                  BASE
                </span>
              ) : null}
            </>
          )}
        </h3>
        <div className="flex items-center gap-3 text-[10px] text-neutral-500 dark:text-neutral-400 mt-1">
          {soc.city && <span className="truncate"><i className="fas fa-map-marker-alt mr-1"></i>{soc.city} {soc.region ? `(${soc.region})` : ''}</span>}
          <span className="truncate"><i className="fas fa-envelope mr-1"></i>{soc.email}</span>
        </div>
        {soc.disciplines && (
          <div className="flex flex-wrap gap-1 mt-1">
            {soc.disciplines.split(',').slice(0, 5).map((d: string, idx: number) => (
              <span key={`${d}-${soc.id}-${idx}`} className="text-[8px] font-black text-orange-600 dark:text-orange-400 bg-orange-500/10 px-1 rounded uppercase">{getDisciplineAcronym(d)}</span>
            ))}
            {soc.disciplines.split(',').length > 5 && <span className="text-[8px] font-black text-neutral-500">...</span>}
          </div>
        )}
      </div>
      <div className="flex items-center gap-2">
        {(() => {
          const navUrl = buildSocietyNavigationUrl(soc);
          return navUrl ? (
            <a
              href={navUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="w-8 h-8 rounded-full bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 flex items-center justify-center text-blue-600 dark:text-blue-400 hover:bg-blue-600 hover:text-[#ffffff] transition-colors"
              title={t('open_in_google_maps')}
            >
              <i className="fas fa-directions"></i>
            </a>
          ) : null;
        })()}
        <div className="text-neutral-400 dark:text-neutral-500 group-hover:text-orange-500 transition-colors ml-2">
          <i className="fas fa-chevron-right"></i>
        </div>
      </div>
    </div>
  );
});

const SocietyManagement: React.FC<SocietyManagementProps> = ({
  currentUser, token, readOnly = false, onSettingsUpdate
}) => {
  const { triggerConfirm, triggerToast } = useUI();
  const { t } = useLanguage();
  const {
    societies, fetchSocieties, loading, backgroundLoading, error, setError,
    setShowUserForm, setEditingUser, setName, setSurname, setEmail, setRole, setSociety, setShooterCode, setPassword, setCategory, setQualification, setUserAvatar, setBirthDate, setActiveTab,
    showSocietyForm, setShowSocietyForm, editingSociety, setEditingSociety, societySearch, setSocietySearch, societyRegionSearch, setSocietyRegionSearch, societyViewMode, setSocietyViewMode, selectedSociety, setSelectedSociety,
    socName, setSocName, socCode, setSocCode, socEmail, setSocEmail, socWebsite, setSocWebsite, socGoogleMapsLink, setSocGoogleMapsLink, socContactName, setSocContactName, socAddress, setSocAddress, socCity, setSocCity, socRegion, setSocRegion, socZip, setSocZip, socPhone, setSocPhone, socMobile, setSocMobile, socLogo, setSocLogo, socOpeningHours, setSocOpeningHours, socDisciplines, setSocDisciplines,
    socLat, setSocLat, socLng, setSocLng
  } = useAdmin();

  const [socPlan, setSocPlan] = useState<'base' | 'pro'>('base');
  const [socSponsorName, setSocSponsorName] = useState('');
  const [socSponsorUrl, setSocSponsorUrl] = useState('');
  const [socSponsorLogo, setSocSponsorLogo] = useState('');
  const [planFilter, setPlanFilter] = useState<'all' | 'pro' | 'base' | 'account'>('all');
  const [updatingPlanId, setUpdatingPlanId] = useState<number | null>(null);
  const [showFitavSyncModal, setShowFitavSyncModal] = useState(false);
  const [fitavSyncLoading, setFitavSyncLoading] = useState(false);
  const [fitavSyncApplying, setFitavSyncApplying] = useState(false);
  const [fitavSyncTab, setFitavSyncTab] = useState<'update' | 'create' | 'anomalies'>('anomalies');
  const [fitavPlan, setFitavPlan] = useState<{
    totalFitavSocieties: number;
    totalAppSocieties: number;
    protectedActiveCount: number;
    toCreate: Array<{ code: string; name: string; city: string; region: string; province: string; disciplines: string }>;
    toUpdate: Array<{
      id: number;
      name: string;
      code: string;
      has_account: boolean;
      fitavCode: string;
      fitavName: string;
      changes: Array<{ field: string; label: string; current: string; next: string }>;
    }>;
    anomalies: Array<{
      id: number;
      name: string;
      code: string;
      city: string;
      region: string;
      email: string;
      isRegionName: boolean;
      usersCount: number;
      eventsCount: number;
      teamsCount: number;
      competitionsCount: number;
      challengesCount: number;
      friendlyChallengesCount: number;
    }>;
  } | null>(null);
  const [selectedUpdateIds, setSelectedUpdateIds] = useState<number[]>([]);
  const [selectedCreateCodes, setSelectedCreateCodes] = useState<string[]>([]);
  const [selectedDeleteIds, setSelectedDeleteIds] = useState<number[]>([]);
  const [fitavConfirmStep, setFitavConfirmStep] = useState(false);

  const loadFitavPreview = async (forceRefresh = false) => {
    setFitavConfirmStep(false);
    setFitavSyncLoading(true);
    setShowFitavSyncModal(true);
    try {
      const res = await fetch(`/api/admin/societies/fitav-preview${forceRefresh ? '?refresh=1' : ''}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Errore nel recupero dei dati FITAV');
      }
      setFitavPlan(data);
      setSelectedUpdateIds((data.toUpdate || []).map((u: any) => Number(u.id)));
      setSelectedCreateCodes((data.toCreate || []).map((c: any) => String(c.code)));
      setSelectedDeleteIds(
        (data.anomalies || [])
          .filter(
            (a: any) =>
              a.isRegionName &&
              Number(a.usersCount) === 0 &&
              Number(a.eventsCount) === 0 &&
              Number(a.teamsCount) === 0 &&
              Number(a.competitionsCount) === 0 &&
              Number(a.challengesCount || 0) === 0
          )
          .map((a: any) => Number(a.id))
      );
      if ((data.toUpdate || []).length > 0) {
        setFitavSyncTab('update');
      } else if ((data.anomalies || []).length > 0) {
        setFitavSyncTab('anomalies');
      } else {
        setFitavSyncTab('create');
      }
    } catch (err: any) {
      triggerToast?.(err.message || 'Errore nel recupero della banca dati FITAV', 'error');
      setShowFitavSyncModal(false);
    } finally {
      setFitavSyncLoading(false);
    }
  };

  const handleApplyFitavSync = async () => {
    if (!fitavPlan) return;
    if (selectedUpdateIds.length === 0 && selectedCreateCodes.length === 0 && selectedDeleteIds.length === 0) {
      triggerToast?.('Seleziona almeno una voce da applicare.', 'info');
      return;
    }
    setFitavSyncApplying(true);
    try {
      const res = await fetch('/api/admin/societies/fitav-apply', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          updateIds: selectedUpdateIds,
          createCodes: selectedCreateCodes,
          deleteAnomalyIds: selectedDeleteIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Errore durante l\'allineamento con FITAV');
      }
      await fetchSocieties();
      setShowFitavSyncModal(false);
      setFitavConfirmStep(false);
      triggerToast?.(
        `Allineamento FITAV completato: ${data.created || 0} create, ${data.updated || 0} aggiornate (${data.renamed || 0} rinominate), ${data.deleted || 0} anomale rimosse.`,
        'success'
      );
    } catch (err: any) {
      triggerToast?.(err.message || 'Errore durante l\'allineamento', 'error');
    } finally {
      setFitavSyncApplying(false);
    }
  };

  const filteredSocieties = useMemo(() => {
    const list = societies.filter(soc => {
      const term = societySearch.toLowerCase();
      const regionTerm = societyRegionSearch.toLowerCase();
      const isPro = String(soc.plan || 'base').toLowerCase() === 'pro';
      
      const matchesSearch = !term || 
        soc.name.toLowerCase().includes(term) || 
        (soc.code && soc.code.toLowerCase().includes(term));
        
      const matchesRegion = !regionTerm || 
        (soc.region && soc.region.toLowerCase().includes(regionTerm)) ||
        (soc.city && soc.city.toLowerCase().includes(regionTerm));

      const matchesPlan =
        planFilter === 'all' ||
        (planFilter === 'pro' && isPro) ||
        (planFilter === 'base' && !isPro) ||
        (planFilter === 'account' && Boolean(soc.has_account));
        
      return matchesSearch && matchesRegion && matchesPlan;
    });

    if (currentUser?.society) {
      const mySocLower = currentUser.society.trim().toLowerCase();
      list.sort((a, b) => {
        const isMySocA = a.name.trim().toLowerCase() === mySocLower || (a.code && a.code.trim().toLowerCase() === mySocLower);
        const isMySocB = b.name.trim().toLowerCase() === mySocLower || (b.code && b.code.trim().toLowerCase() === mySocLower);
        if (isMySocA && !isMySocB) return -1;
        if (!isMySocA && isMySocB) return 1;
        return 0;
      });
    }

    return list;
  }, [societies, societySearch, societyRegionSearch, planFilter, currentUser]);

  const handleSocietyLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const compressedBase64 = await compressImage(file, 300, 300, 0.8); // Logos can be 300x300 max
        setSocLogo(compressedBase64);
      } catch (err) {
        console.error('Failed to compress logo image:', err);
        if (file.size > 2 * 1024 * 1024) {
          setError(t('image_too_large_error'));
          return;
        }
        const reader = new FileReader();
        reader.onloadend = () => {
          setSocLogo(reader.result as string);
        };
        reader.readAsDataURL(file);
      }
    }
  };

  const handleSocietySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const endpoint = editingSociety ? `/api/admin/societies/${editingSociety.id}` : '/api/admin/societies';
    const method = editingSociety ? 'PUT' : 'POST';
    const body = { 
      name: socName, 
      code: socCode, 
      email: socEmail,
      website: socWebsite,
      google_maps_link: socGoogleMapsLink,
      contact_name: socContactName,
      address: socAddress,
      city: socCity,
      region: socRegion,
      zip_code: socZip,
      phone: socPhone,
      mobile: socMobile,
      opening_hours: socOpeningHours,
      logo: socLogo || undefined,
      disciplines: socDisciplines.join(','),
      lat: socLat ? parseFloat(socLat) : null,
      lng: socLng ? parseFloat(socLng) : null,
      ...(currentUser?.role === 'admin'
        ? { plan: socPlan, sponsor_name: socSponsorName.trim(), sponsor_url: socSponsorUrl.trim(), sponsor_logo: socSponsorLogo || '' }
        : socPlan === 'pro'
          ? { sponsor_name: socSponsorName.trim(), sponsor_url: socSponsorUrl.trim(), sponsor_logo: socSponsorLogo || '' }
          : {})
    };

    try {
      const res = await fetch(endpoint, {
        method,
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}` 
        },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || t('save_error_msg'));
      }
      
      setEditingSociety(null);
      setShowSocietyForm(false);
      resetSocietyForm();
      fetchSocieties();
      if (currentUser?.role === 'admin') {
        onSettingsUpdate?.();
      }
      triggerToast?.(t('society_saved_success'), 'success');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const resetSocietyForm = () => {
    setSocName('');
    setSocCode('');
    setSocEmail('');
    setSocWebsite('');
    setSocGoogleMapsLink('');
    setSocContactName('');
    setSocAddress('');
    setSocCity('');
    setSocRegion('');
    setSocZip('');
    setSocPhone('');
    setSocMobile('');
    setSocOpeningHours('');
    setSocLogo('');
    setSocDisciplines([]);
    setSocLat('');
    setSocLng('');
    setSocPlan('base');
    setSocSponsorName('');
    setSocSponsorUrl('');
    setSocSponsorLogo('');
  };

  const handleSponsorLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      triggerToast?.('Formato non supportato. Usa PNG, JPG, WEBP o GIF.', 'error');
      return;
    }
    try {
      const compressed = await compressImage(file, 360, 180, 0.85);
      if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(compressed)) {
        triggerToast?.('Impossibile elaborare l\'immagine selezionata.', 'error');
        return;
      }
      setSocSponsorLogo(compressed);
    } catch {
      triggerToast?.('Errore caricamento logo sponsor.', 'error');
    }
  };

  const handleEditSociety = (soc: any) => {
    setEditingSociety(soc);
    setSocName(soc.name || '');
    setSocCode(soc.code || '');
    setSocEmail(soc.email || '');
    setSocWebsite(soc.website || '');
    setSocGoogleMapsLink(soc.google_maps_link || '');
    setSocContactName(soc.contact_name || '');
    setSocAddress(soc.address || '');
    setSocCity(soc.city || '');
    setSocRegion(soc.region || '');
    setSocZip(soc.zip_code || soc.zip || '');
    setSocPhone(soc.phone || '');
    setSocMobile(soc.mobile || '');
    setSocOpeningHours(soc.opening_hours || '');
    setSocLogo(soc.logo || '');
    setSocDisciplines(soc.disciplines ? soc.disciplines.split(',') : []);
    setSocLat(soc.lat?.toString() || '');
    setSocLng(soc.lng?.toString() || '');
    setSocPlan(String(soc.plan || 'base').toLowerCase() === 'pro' ? 'pro' : 'base');
    setSocSponsorName(soc.sponsor_name || '');
    setSocSponsorUrl(soc.sponsor_url || '');
    setSocSponsorLogo(soc.sponsor_logo || '');
    setShowSocietyForm(true);
  };

  const handleChangeSocietyPlan = async (soc: any, nextPlan: 'base' | 'pro') => {
    if (!soc?.id) return;
    setUpdatingPlanId(soc.id);
    try {
      const res = await fetch(`/api/admin/societies/${soc.id}/plan`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ plan: nextPlan }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Errore aggiornamento piano');
      }
      setSelectedSociety((prev: any) => (prev && prev.id === soc.id ? { ...prev, plan: nextPlan } : prev));
      await fetchSocieties();
      onSettingsUpdate?.();
      triggerToast?.(
        nextPlan === 'pro'
          ? `Piano PRO attivato per ${soc.name} (Risultati Tiratori, RTE, Squadre e Hall of Fame abilitati).`
          : `Piano BASE impostato per ${soc.name} (funzioni Pro disabilitate).`,
        'success'
      );
    } catch (err: any) {
      triggerToast?.(err?.message || 'Errore aggiornamento piano società', 'error');
    } finally {
      setUpdatingPlanId(null);
    }
  };

  const handleDeleteSociety = (id: number) => {
    triggerConfirm(
      t('delete_society_title'),
      t('confirm_delete_society'),
      async () => {
        try {
          const res = await fetch(`/api/admin/societies/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (!res.ok) throw new Error(t('delete_error'));
          fetchSocieties();
          triggerToast?.(t('society_deleted_success'), 'success');
        } catch (err: any) {
          setError(err.message);
        }
      },
      t('delete'),
      'danger'
    );
  };

  const handleExportSocietiesExcel = () => {
    const exportData = societies.map(s => ({
      [t('name')]: s.name,
      [t('society_code')]: s.code,
      [t('email')]: s.email,
      [t('website_label')]: s.website,
      [t('address_label')]: s.address,
      [t('city_label')]: s.city,
      [t('region_label')]: s.region,
      [t('zip_label')]: s.zip,
      [t('landline_label')]: s.phone,
      [t('mobile_label')]: s.mobile,
      [t('available_disciplines_label')]: s.disciplines,
      [t('latitude_label')]: s.lat,
      [t('longitude_label')]: s.lng
    }));
    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, t('societies'));
    XLSX.writeFile(wb, 'societa_clay_tracker.xlsx');
  };

  const handleImportSocietiesExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws);
        
        const importedSocieties = data.map((row: any) => ({
          name: row[t('name')] || row.Nome || row.name,
          code: row[t('society_code')] || row.Codice || row.code,
          email: row[t('email')] || row.Email || row.email,
          website: row[t('website_label')] || row.Sito || row.website,
          address: row[t('address_label')] || row.Indirizzo || row.address,
          city: row[t('city_label')] || row.Città || row.city,
          region: row[t('region_label')] || row.Regione || row.region,
          zip: row[t('zip_label')] || row.CAP || row.zip,
          phone: row[t('landline_label')] || row.Telefono || row.phone,
          mobile: row[t('mobile_label')] || row.Cellulare || row.mobile,
          disciplines: row[t('available_disciplines_label')] || row.Discipline || row.disciplines,
          lat: row[t('latitude_label')] || row.Latitudine || row.lat,
          lng: row[t('longitude_label')] || row.Longitudine || row.lng
        }));

        triggerConfirm(
          t('import_societies_title'),
          t('import_societies_confirm').replace('{{count}}', String(importedSocieties.length)),
          async () => {
            try {
              const res = await fetch('/api/admin/societies/import', {
                method: 'POST',
                headers: { 
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ societies: importedSocieties })
              });
              
              if (!res.ok) throw new Error(t('import_error_msg'));
              
              const data = await res.json();
              fetchSocieties();
              
              triggerToast?.(
                t('import_completed')
                  .replace('{{created}}', String(data.created))
                  .replace('{{updated}}', String(data.updated))
                  .replace('{{errors}}', String(data.errors)),
                'success'
              );
            } catch (err) {
              console.error('Error importing societies:', err);
              setError(t('import_error_msg'));
            }
          },
          t('import'),
          'primary'
        );
      } catch (err) {
        console.error('Error reading Excel file:', err);
        setError(t('excel_read_error'));
      }
    };
    reader.readAsBinaryString(file);
    e.target.value = '';
  };

  const handleUpdateSocietiesCodesExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws);
        
        const updates = data.map((row: any) => ({
          name: row[t('name')] || row.Nome || row.name,
          code: row[t('society_code')] || row.Codice || row.code
        })).filter(u => u.name && u.code);

        triggerConfirm(
          t('update_codes'),
          t('update_society_codes_confirm').replace('{{count}}', String(updates.length)),
          async () => {
            try {
              const res = await fetch('/api/admin/societies/update-codes', {
                method: 'POST',
                headers: { 
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ updates })
              });
              
              if (!res.ok) throw new Error(t('update_error_msg'));
              
              fetchSocieties();
              triggerToast?.(t('update_completed'), 'success');
            } catch (err) {
              console.error('Error updating society codes:', err);
              setError(t('update_error_msg'));
            }
          },
          t('update'),
          'primary'
        );
      } catch (err) {
        console.error('Error reading Excel file:', err);
        setError(t('excel_read_error'));
      }
    };
    reader.readAsBinaryString(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-orange-500/15 text-orange-500 flex items-center justify-center text-lg shrink-0">
                  <i className="fas fa-shield-alt"></i>
                </div>
                <span className="truncate">{t('society_tav_title')}</span>
                {(loading || backgroundLoading) && <i className="fas fa-circle-notch fa-spin text-orange-500 text-xs ml-1"></i>}
              </h2>
              {readOnly ? (
                <p className="text-neutral-500 dark:text-neutral-400 text-sm font-medium mt-1">
                  Consulta elenco e mappa delle società TAV in sola lettura. Con il Piano PRO puoi modificare i dati della tua scheda società.
                </p>
              ) : currentUser?.role === 'society' ? (
                <p className="text-neutral-500 dark:text-neutral-400 text-sm font-medium mt-1">
                  Consulta le società TAV e clicca sul tuo circolo PRO per aggiornare referente, contatti, indirizzo, Google Maps, discipline e sponsor.
                </p>
              ) : null}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="bg-[#ffffff] dark:bg-neutral-900 px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800">
                <p className="text-[8px] text-neutral-500 dark:text-neutral-400 font-black uppercase tracking-widest leading-none">{t('societies')}</p>
                <p className="text-xs font-black text-neutral-900 dark:text-[#ffffff] mt-1 leading-none">{societies.length} <span className="text-[8px] text-neutral-500 dark:text-neutral-400 uppercase">{t('societies_count_total')}</span></p>
              </div>
              {!readOnly && currentUser?.role === 'admin' && !showSocietyForm && (
                <div className="flex gap-1.5 sm:gap-2 overflow-x-auto pb-1 sm:pb-0 scrollbar-hide scroll-shadows">
                  <button
                    onClick={() => loadFitavPreview(false)}
                    disabled={fitavSyncLoading}
                    className="px-3 sm:px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all flex items-center gap-2 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20 border border-cyan-500/30 shrink-0 cursor-pointer disabled:opacity-50"
                    title="Allinea elenco società con la banca dati ufficiale FITAV"
                  >
                    <i className={`fas ${fitavSyncLoading ? 'fa-spinner fa-spin' : 'fa-shield-alt'}`}></i>
                    <span>Allinea FITAV</span>
                  </button>
                  <button 
                    onClick={handleExportSocietiesExcel}
                    className="px-3 sm:px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all flex items-center gap-2 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-[#ffffff] border border-neutral-200 dark:border-neutral-700 shrink-0"
                    title={t('export_label')}
                  >
                    <i className="fas fa-file-excel"></i>
                    <span className="hidden sm:inline">{t('export_label')}</span>
                  </button>
                  <label className="px-3 sm:px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all flex items-center gap-2 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-[#ffffff] border border-neutral-200 dark:border-neutral-700 cursor-pointer shrink-0" title={t('update_codes_desc')}>
                    <i className="fas fa-sync-alt"></i>
                    <span className="hidden sm:inline">{t('update_codes')}</span>
                    <input type="file" accept=".xlsx, .xls" onChange={handleUpdateSocietiesCodesExcel} className="hidden" />
                  </label>
                  <label className="px-3 sm:px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all flex items-center gap-2 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-[#ffffff] border border-neutral-200 dark:border-neutral-700 cursor-pointer shrink-0" title={t('import_label')}>
                    <i className="fas fa-file-import"></i>
                    <span className="hidden sm:inline">{t('import_label')}</span>
                    <input type="file" accept=".xlsx, .xls" onChange={handleImportSocietiesExcel} className="hidden" />
                  </label>
                </div>
              )}
            </div>
          </div>

          {(readOnly || !showSocietyForm) && (
            <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
              <div className="relative flex-1">
                <i className="fas fa-search absolute left-4 top-1/2 -translate-y-1/2 text-orange-500 text-xs"></i>
                <input 
                  type="text" 
                  placeholder={t('search_society_placeholder')} 
                  value={societySearch}
                  onChange={(e) => setSocietySearch(e.target.value)}
                  className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl pl-12 pr-10 py-3 text-neutral-900 dark:text-[#ffffff] text-xs font-bold focus:border-orange-500/50 outline-none transition-all placeholder:text-neutral-400 dark:placeholder:text-neutral-500"
                />
                {societySearch && (
                  <button 
                    onClick={() => setSocietySearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center text-neutral-400 dark:text-neutral-500 hover:text-orange-500 hover:bg-orange-500/10 rounded-full transition-all"
                    title={t('clean_search')}
                  >
                    <i className="fas fa-times-circle"></i>
                  </button>
                )}
              </div>
              <div className="relative flex-1">
                <i className="fas fa-map-marker-alt absolute left-4 top-1/2 -translate-y-1/2 text-orange-500 text-xs"></i>
                <input 
                  type="text" 
                  placeholder={t('search_region_placeholder')} 
                  value={societyRegionSearch}
                  onChange={(e) => setSocietyRegionSearch(e.target.value)}
                  className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl pl-12 pr-10 py-3 text-neutral-900 dark:text-[#ffffff] text-xs font-bold focus:border-orange-500/50 outline-none transition-all placeholder:text-neutral-400 dark:placeholder:text-neutral-500"
                />
                {societyRegionSearch && (
                  <button 
                    onClick={() => setSocietyRegionSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center text-neutral-400 dark:text-neutral-500 hover:text-orange-500 hover:bg-orange-500/10 rounded-full transition-all"
                    title={t('clean_search')}
                  >
                    <i className="fas fa-times-circle"></i>
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:flex w-full sm:w-auto bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-1 shrink-0 max-w-full">
                <button
                  onClick={() => { setSocietyViewMode('list'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                  className={`flex items-center justify-center gap-2 px-3 sm:px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-tight sm:tracking-widest transition-all ${societyViewMode === 'list' ? 'bg-orange-600 text-[#ffffff] shadow-sm' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
                >
                  <i className="fas fa-list text-[10px]"></i> {t('list_view_label')}
                </button>
                <button
                  onClick={() => { setSocietyViewMode('map'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                  className={`flex items-center justify-center gap-2 px-3 sm:px-4 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-tight sm:tracking-widest transition-all ${societyViewMode === 'map' ? 'bg-orange-600 text-[#ffffff] shadow-sm' : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
                >
                  <i className="fas fa-map-marked-alt text-[10px]"></i> {t('map_view_label')}
                </button>
              </div>
            </div>
          )}
          {!readOnly && currentUser?.role === 'admin' && !showSocietyForm && (
            <div className="flex flex-wrap items-center gap-2">
              {([
                { id: 'all', label: 'Tutte', count: societies.length },
                { id: 'pro', label: 'PRO', count: societies.filter(s => String(s.plan || 'base').toLowerCase() === 'pro').length },
                { id: 'base', label: 'BASE', count: societies.filter(s => String(s.plan || 'base').toLowerCase() !== 'pro').length },
                { id: 'account', label: 'Con account', count: societies.filter(s => Boolean(s.has_account)).length },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPlanFilter(opt.id)}
                  className={`px-3 py-1.5 rounded-xl border text-[10px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 tabular-nums ${
                    planFilter === opt.id
                      ? opt.id === 'pro'
                        ? 'bg-gradient-to-r from-amber-500 to-orange-600 border-amber-400 text-[#ffffff] shadow-sm'
                        : 'bg-orange-600 border-orange-500 text-[#ffffff]'
                      : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                  }`}
                >
                  {opt.id === 'pro' && <i className="fas fa-crown text-[9px]"></i>}
                  <span>{opt.label}</span>
                  <span className="opacity-75">({opt.count})</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="bg-red-500/10 text-red-700 dark:text-red-400 p-3 rounded-xl text-sm mb-4 border border-red-500/30 flex items-center gap-2">
          <i className="fas fa-exclamation-circle"></i>
          <span>{error}</span>
          <button onClick={() => setError('')} className="ml-auto text-red-600 dark:text-red-400 hover:text-neutral-900 dark:hover:text-[#ffffff]"><i className="fas fa-times"></i></button>
        </div>
      )}

      <div>
        {!readOnly && showSocietyForm && createPortal(
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[1200] flex items-center justify-center p-4">
            <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-300 flex flex-col max-h-[90vh]">
              <div className="p-6 sm:p-8 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between bg-neutral-50 dark:bg-neutral-950/60 shrink-0">
                <h3 className="text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
                  <i className="fas fa-building text-orange-500"></i>
                  {editingSociety ? t('edit_society_title') : t('new_society_title')}
                </h3>
                <button 
                  onClick={() => { setShowSocietyForm(false); setEditingSociety(null); resetSocietyForm(); }}
                  className="w-10 h-10 rounded-xl bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-red-600 hover:text-[#ffffff] transition-all flex items-center justify-center border border-neutral-300 dark:border-neutral-700"
                >
                  <i className="fas fa-times"></i>
                </button>
              </div>

              <div className="p-6 sm:p-8 overflow-y-auto custom-scrollbar flex-1">
                <form id="society-form" onSubmit={handleSocietySubmit} className="space-y-6">
                  <div className="flex flex-col items-center mb-6">
                    <div className="relative group">
                      <div className="w-24 h-24 rounded-full bg-neutral-100 dark:bg-neutral-800 border-2 border-neutral-200 dark:border-neutral-700 overflow-hidden flex items-center justify-center mb-2">
                        {socLogo ? (
                          <img src={socLogo} alt={t('club_logo_label')} className="w-full h-full object-cover" />
                        ) : (
                          <i className="fas fa-building text-4xl text-neutral-400 dark:text-neutral-500"></i>
                        )}
                      </div>
                      <label className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity rounded-full cursor-pointer">
                        <i className="fas fa-camera text-[#ffffff] text-xl"></i>
                        <input type="file" accept="image/*" className="hidden" onChange={handleSocietyLogoChange} />
                      </label>
                    </div>
                    <span className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">{t('club_logo_hint')}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-1">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('club_name_label')}</label>
                      <input type="text" required value={socName} onChange={e => setSocName(e.target.value)} disabled={currentUser?.role === 'society'} className={`w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all ${currentUser?.role === 'society' ? 'opacity-50 cursor-not-allowed' : ''}`} />
                    </div>
                    <div className="sm:col-span-1">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('club_code_label')}</label>
                      <input type="text" required value={socCode} onChange={e => setSocCode(e.target.value)} disabled={currentUser?.role === 'society'} className={`w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all ${currentUser?.role === 'society' ? 'opacity-50 cursor-not-allowed' : ''}`} />
                    </div>
                    {currentUser?.role === 'admin' && (
                      <div className="sm:col-span-2 space-y-3">
                        <div>
                          <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1 mb-1.5 block">Piano Società</label>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setSocPlan('base')}
                              className={`p-3 rounded-xl border text-left transition-all ${socPlan === 'base' ? 'bg-neutral-200 dark:bg-neutral-800 border-neutral-400 dark:border-neutral-600 text-neutral-900 dark:text-[#ffffff]' : 'bg-neutral-50 dark:bg-neutral-950 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'}`}
                            >
                              <div className="text-xs font-black uppercase">Base · Gratuito</div>
                              <div className="text-[11px] opacity-80 mt-0.5">Scheda campo, gare, caricamento risultati, Portale Live e elenco tiratori.</div>
                            </button>
                            <button
                              type="button"
                              onClick={() => setSocPlan('pro')}
                              className={`p-3 rounded-xl border text-left transition-all ${socPlan === 'pro' ? 'bg-amber-500/15 border-amber-400 text-amber-700 dark:text-amber-300' : 'bg-neutral-50 dark:bg-neutral-950 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'}`}
                            >
                              <div className="text-xs font-black uppercase flex items-center gap-1.5"><i className="fas fa-crown text-[10px]"></i> Pro · Fee annuale</div>
                              <div className="text-[11px] opacity-80 mt-0.5">Base + Badge PRO, KPI &amp; Analytics, Risultati Tiratori &amp; RTE, Squadre, Hall of Fame, AI Coach, Locandina PDF/QR e Sponsor.</div>
                            </button>
                          </div>
                        </div>
                        {socPlan === 'pro' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30">
                            <div>
                              <label className="text-[10px] font-black text-amber-700 dark:text-amber-400 uppercase tracking-widest ml-1">Sponsor Ufficiale (opzionale)</label>
                              <input
                                type="text"
                                maxLength={120}
                                value={socSponsorName}
                                onChange={e => setSocSponsorName(e.target.value)}
                                placeholder="Es: Armeria Rossi"
                                className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-amber-500 outline-none transition-all mt-1"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] font-black text-amber-700 dark:text-amber-400 uppercase tracking-widest ml-1">Sito Web Sponsor (opzionale)</label>
                              <input
                                type="url"
                                maxLength={500}
                                value={socSponsorUrl}
                                onChange={e => setSocSponsorUrl(e.target.value)}
                                placeholder="https://..."
                                className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-amber-500 outline-none transition-all mt-1"
                              />
                            </div>
                            <div className="sm:col-span-2 flex flex-wrap items-center gap-3 pt-1">
                              {socSponsorLogo ? (
                                <div className="h-10 w-20 rounded-lg bg-[#ffffff] border border-amber-400/50 p-1 flex items-center justify-center shrink-0">
                                  <img src={socSponsorLogo} alt="Logo sponsor" className="max-h-full max-w-full object-contain" />
                                </div>
                              ) : (
                                <div className="h-10 w-20 rounded-lg bg-neutral-100 dark:bg-neutral-950 border border-dashed border-neutral-300 dark:border-neutral-700 flex items-center justify-center text-neutral-400 dark:text-neutral-500 text-xs shrink-0">
                                  <i className="fas fa-image"></i>
                                </div>
                              )}
                              <label className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-700 dark:text-amber-300 text-[11px] font-bold cursor-pointer transition-colors">
                                <i className="fas fa-upload mr-1.5"></i>
                                {socSponsorLogo ? 'Cambia logo sponsor' : 'Carica logo sponsor'}
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp,image/gif"
                                  onChange={handleSponsorLogoChange}
                                  className="hidden"
                                />
                              </label>
                              {socSponsorLogo && (
                                <button
                                  type="button"
                                  onClick={() => setSocSponsorLogo('')}
                                  className="px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-red-500/15 text-neutral-700 dark:text-neutral-300 hover:text-red-600 dark:hover:text-red-300 text-[11px] font-bold transition-colors border border-neutral-200 dark:border-neutral-700"
                                >
                                  <i className="fas fa-trash-alt mr-1"></i>
                                  Rimuovi
                                </button>
                              )}
                              <span className="text-[10px] text-neutral-500 dark:text-neutral-400">PNG, JPG, WEBP o GIF</span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                    {currentUser?.role === 'society' && socPlan === 'pro' && (
                      <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30">
                        <div>
                          <label className="text-[10px] font-black text-amber-700 dark:text-amber-400 uppercase tracking-widest ml-1">Sponsor Ufficiale (opzionale)</label>
                          <input
                            type="text"
                            maxLength={120}
                            value={socSponsorName}
                            onChange={e => setSocSponsorName(e.target.value)}
                            placeholder="Es: Armeria Rossi"
                            className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-amber-500 outline-none transition-all mt-1"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-black text-amber-700 dark:text-amber-400 uppercase tracking-widest ml-1">Sito Web Sponsor (opzionale)</label>
                          <input
                            type="url"
                            maxLength={500}
                            value={socSponsorUrl}
                            onChange={e => setSocSponsorUrl(e.target.value)}
                            placeholder="https://..."
                            className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-amber-500 outline-none transition-all mt-1"
                          />
                        </div>
                        <div className="sm:col-span-2 flex flex-wrap items-center gap-3 pt-1">
                          {socSponsorLogo ? (
                            <div className="h-10 w-20 rounded-lg bg-[#ffffff] border border-amber-400/50 p-1 flex items-center justify-center shrink-0">
                              <img src={socSponsorLogo} alt="Logo sponsor" className="max-h-full max-w-full object-contain" />
                            </div>
                          ) : (
                            <div className="h-10 w-20 rounded-lg bg-neutral-100 dark:bg-neutral-950 border border-dashed border-neutral-300 dark:border-neutral-700 flex items-center justify-center text-neutral-400 dark:text-neutral-500 text-xs shrink-0">
                              <i className="fas fa-image"></i>
                            </div>
                          )}
                          <label className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-700 dark:text-amber-300 text-[11px] font-bold cursor-pointer transition-colors">
                            <i className="fas fa-upload mr-1.5"></i>
                            {socSponsorLogo ? 'Cambia logo sponsor' : 'Carica logo sponsor'}
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif"
                              onChange={handleSponsorLogoChange}
                              className="hidden"
                            />
                          </label>
                          {socSponsorLogo && (
                            <button
                              type="button"
                              onClick={() => setSocSponsorLogo('')}
                              className="px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-red-500/15 text-neutral-700 dark:text-neutral-300 hover:text-red-600 dark:hover:text-red-300 text-[11px] font-bold transition-colors border border-neutral-200 dark:border-neutral-700"
                            >
                              <i className="fas fa-trash-alt mr-1"></i>
                              Rimuovi
                            </button>
                          )}
                          <span className="text-[10px] text-neutral-500 dark:text-neutral-400">PNG, JPG, WEBP o GIF</span>
                        </div>
                      </div>
                    )}
                    <div>
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('email')}</label>
                      <input type="email" value={socEmail} onChange={e => setSocEmail(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all" />
                    </div>
                    <div>
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('website_label')}</label>
                      <input type="url" value={socWebsite} onChange={e => setSocWebsite(e.target.value)} placeholder="https://..." className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all" />
                    </div>
                    <div>
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('maps_link_label')}</label>
                      <input type="url" value={socGoogleMapsLink} onChange={e => setSocGoogleMapsLink(e.target.value)} placeholder="https://goo.gl/maps/..." className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all" />
                    </div>
                    <div>
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('contact_name_label')}</label>
                      <input type="text" value={socContactName} onChange={e => setSocContactName(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all" />
                    </div>
                    <div>
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('address_label')}</label>
                      <input type="text" value={socAddress} onChange={e => setSocAddress(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all" />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="col-span-1">
                        <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('city_label')}</label>
                        <input type="text" value={socCity} onChange={e => setSocCity(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all" />
                      </div>
                      <div className="col-span-1">
                        <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('region_label')}</label>
                        <input type="text" value={socRegion} onChange={e => setSocRegion(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all" />
                      </div>
                      <div className="col-span-1">
                        <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('zip_label')}</label>
                        <input type="text" value={socZip} onChange={e => setSocZip(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all" />
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('landline_label')}</label>
                      <input type="tel" value={socPhone} onChange={e => setSocPhone(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all" />
                    </div>
                    <div>
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('mobile_label')}</label>
                      <input type="tel" value={socMobile} onChange={e => setSocMobile(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all" />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('opening_hours_label')}</label>
                      <input type="text" value={socOpeningHours} onChange={e => setSocOpeningHours(e.target.value)} placeholder={t('opening_hours_placeholder')} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all" />
                    </div>
                    
                    <div className="sm:col-span-2">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1 mb-2 block">{t('available_disciplines_label')}</label>
                      <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">
                        {Object.values(Discipline).filter(d => d !== Discipline.TRAINING).map(discValue => {
                          const legacyKey = discValue === Discipline.SK_ISSF ? 'SK_ISSF' : discValue;
                          const isChecked = socDisciplines.includes(discValue) || socDisciplines.includes(legacyKey);
                          return (
                          <label key={discValue} className={`flex flex-col items-center justify-center p-2 rounded-xl border cursor-pointer transition-all ${isChecked ? 'bg-orange-500/15 border-orange-500 text-orange-600 dark:text-orange-400' : 'bg-neutral-50 dark:bg-neutral-950 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'}`}>
                            <input 
                              type="checkbox" 
                              className="hidden" 
                              checked={isChecked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSocDisciplines([...socDisciplines.filter(d => d !== legacyKey && d !== discValue), discValue]);
                                } else {
                                  setSocDisciplines(socDisciplines.filter(d => d !== discValue && d !== legacyKey));
                                }
                              }}
                            />
                            <span className="text-xs font-black">{discValue}</span>
                          </label>
                          );
                        })}
                      </div>
                    </div>
                    <div className="sm:col-span-1">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('latitude_label')}</label>
                      <input type="text" value={socLat} onChange={e => setSocLat(e.target.value)} placeholder="Es: 41.9028" className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all" />
                    </div>
                    <div className="sm:col-span-1">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('longitude_label')}</label>
                      <input type="text" value={socLng} onChange={e => setSocLng(e.target.value)} placeholder="Es: 12.4964" className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all" />
                    </div>
                  </div>
                </form>
              </div>
              <div className="sticky bottom-0 bg-[#ffffff]/95 dark:bg-neutral-900/95 backdrop-blur-sm py-4 border-t border-neutral-200 dark:border-neutral-800 mt-8 flex justify-end gap-3 shrink-0 px-6 sm:px-8">
                <button type="button" onClick={() => { setShowSocietyForm(false); setEditingSociety(null); resetSocietyForm(); }} className="px-5 py-2.5 rounded-xl text-[10px] font-black uppercase transition-all bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-[#ffffff] hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700">
                  {t('cancel_label')}
                </button>
                <button type="submit" form="society-form" className="px-5 py-2.5 rounded-xl text-[10px] font-black uppercase transition-all bg-orange-600 text-[#ffffff] hover:bg-orange-500 shadow-lg shadow-orange-600/20">
                  {editingSociety ? t('save') : t('create')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {societyViewMode === 'list' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredSocieties.map(soc => (
            <SocietyCard 
              key={soc.id} 
              soc={soc} 
              currentUser={currentUser} 
              onSelect={setSelectedSociety} 
            />
          ))}
          {filteredSocieties.length === 0 && (
            <div className="col-span-full py-12 text-center text-neutral-500 dark:text-neutral-400 italic text-sm">
              {t('no_societies_found')}
            </div>
          )}
        </div>
      ) : (
        <div className="h-[600px] w-full rounded-2xl overflow-hidden border border-neutral-200 dark:border-neutral-800 relative z-0">
          <MapContainer 
            center={[41.9028, 12.4964]} // Center on Rome
            zoom={6} 
            style={{ height: '100%', width: '100%' }}
            className="z-0"
          >
            <MapResizer />
            <GestureHandler />
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {filteredSocieties.filter(s => s.lat && s.lng).map(soc => {
              const isMySoc = currentUser?.society?.trim().toLowerCase() === soc.name.trim().toLowerCase();
              return (
                <Marker 
                  key={soc.id} 
                  position={[parseFloat(soc.lat), parseFloat(soc.lng)]}
                  icon={isMySoc ? redIcon : orangeIcon}
                >
                  <Popup className="custom-popup">
                  <div className="text-center">
                    <h3 className="font-black text-neutral-900 dark:text-[#ffffff]">{soc.name} {soc.code ? <span className="text-orange-500 font-bold ml-1">({soc.code})</span> : ''}</h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">{soc.city} {soc.region ? `(${soc.region})` : ''}</p>
                    <div className="flex items-center justify-center gap-2 mt-2">
                       <button 
                        onClick={(e) => { e.stopPropagation(); setSelectedSociety(soc); }}
                        className="text-xs font-bold text-orange-500 hover:underline"
                      >
                        {t('view_details_label')}
                      </button>
                      {(() => {
                        const navUrl = buildSocietyNavigationUrl(soc);
                        return navUrl ? (
                          <a
                            href={navUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                            title={t('open_in_google_maps')}
                          >
                            <i className="fas fa-directions"></i> {t('navigate_label')}
                          </a>
                        ) : null;
                      })()}
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}
          </MapContainer>
          {filteredSocieties.filter(s => !s.lat || !s.lng).length > 0 && (
            <div className="absolute bottom-4 left-4 right-4 bg-[#ffffff]/95 dark:bg-neutral-900/95 backdrop-blur-sm border border-neutral-200 dark:border-neutral-800 rounded-xl p-3 text-xs text-neutral-600 dark:text-neutral-400 text-center z-[400]">
              <i className="fas fa-info-circle text-orange-500 mr-2"></i>
              {t('map_info_desc').replace('{{count}}', String(filteredSocieties.filter(s => !s.lat || !s.lng).length))}
            </div>
          )}
        </div>
      )}

      {selectedSociety && (
        <SocietyDetailModal
          society={selectedSociety}
          onClose={() => setSelectedSociety(null)}
          currentUser={currentUser}
          onCreateAccount={!readOnly && currentUser?.role === 'admin' && !selectedSociety.has_account ? (soc) => {
            setSelectedSociety(null);
            setActiveTab('users');
            setShowUserForm(true);
            setEditingUser(null);
            setName(soc.name);
            setSurname('TAV');
            setEmail(soc.email || '');
            setRole('society');
            setSociety(soc.name);
            setShooterCode(soc.code || '');
            setPassword('');
            setCategory('');
            setQualification('');
            setUserAvatar(soc.logo || '');
            setBirthDate('');
          } : undefined}
          onEdit={
            !readOnly &&
            (currentUser?.role === 'admin' ||
              (currentUser?.role === 'society' &&
                String(selectedSociety.plan || 'base').toLowerCase() === 'pro' &&
                String(currentUser?.society || '').trim().toLowerCase() ===
                  String(selectedSociety.name || '').trim().toLowerCase()))
              ? (soc) => {
                  setSelectedSociety(null);
                  handleEditSociety(soc);
                }
              : undefined
          }
          onDelete={!readOnly && currentUser?.role === 'admin' ? (id) => {
            setSelectedSociety(null);
            handleDeleteSociety(id);
          } : undefined}
          onChangePlan={!readOnly && currentUser?.role === 'admin' ? handleChangeSocietyPlan : undefined}
          updatingPlan={updatingPlanId === selectedSociety.id}
        />
      )}

      {!readOnly && showFitavSyncModal && createPortal(
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[1300] flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-4xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
            <div className="p-4 sm:p-6 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3 bg-neutral-50 dark:bg-neutral-950/60 shrink-0">
              <div>
                <h3 className="text-base sm:text-lg font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-2">
                  <i className="fas fa-shield-alt text-cyan-600 dark:text-cyan-400"></i>
                  Allineamento Società FITAV
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Confronta l&apos;elenco con la banca dati ufficiale FITAV salvaguardando le società attive in app.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => loadFitavPreview(true)}
                  disabled={fitavSyncLoading || fitavSyncApplying}
                  className="px-3 py-2 rounded-xl bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <i className={`fas fa-sync-alt ${fitavSyncLoading ? 'fa-spin' : ''}`}></i>
                  <span className="hidden sm:inline">Aggiorna da FITAV</span>
                </button>
                <button
                  type="button"
                  onClick={() => !fitavSyncApplying && setShowFitavSyncModal(false)}
                  className="w-9 h-9 rounded-xl bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-red-600 hover:text-[#ffffff] transition-all flex items-center justify-center cursor-pointer"
                >
                  <i className="fas fa-times"></i>
                </button>
              </div>
            </div>

            {fitavSyncLoading && !fitavPlan ? (
              <div className="p-12 text-center space-y-3">
                <i className="fas fa-circle-notch fa-spin text-3xl text-cyan-600 dark:text-cyan-400"></i>
                <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">Caricamento elenco ufficiale ASD da FITAV...</p>
              </div>
            ) : fitavPlan ? (
              fitavConfirmStep ? (
                <>
                  <div className="p-4 sm:p-6 overflow-y-auto custom-scrollbar flex-1 space-y-4">
                    <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-3">
                      <i className="fas fa-clipboard-check text-base mt-0.5 text-amber-600 dark:text-amber-400"></i>
                      <div className="space-y-1">
                        <p className="font-black uppercase tracking-wider">Pagina di Verifica e Conferma</p>
                        <p>
                          Controlla il riepilogo qui sotto prima di confermare. Le società rinominate al nome ufficiale FITAV aggiorneranno automaticamente anche i collegamenti su account società, tiratori, gare, squadre e risultati, preservando email, indirizzi, telefoni, loghi e coordinate esistenti. L&apos;eventuale rimozione di voci anomale o nomi di Regione riguarda solo la rubrica società e <strong>non cancella né modifica risultati gare, gare o nomi delle squadre</strong>.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="p-3.5 rounded-2xl bg-cyan-500/10 border border-cyan-500/30">
                        <div className="text-[10px] font-black uppercase tracking-wider text-cyan-700 dark:text-cyan-300">Rinomine / Integrazioni</div>
                        <div className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] mt-1">{selectedUpdateIds.length}</div>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-orange-500/10 border border-orange-500/30">
                        <div className="text-[10px] font-black uppercase tracking-wider text-orange-700 dark:text-orange-300">Nuove Società FITAV</div>
                        <div className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] mt-1">{selectedCreateCodes.length}</div>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30">
                        <div className="text-[10px] font-black uppercase tracking-wider text-red-700 dark:text-red-300">Voci Anomale da Rimuovere</div>
                        <div className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] mt-1">{selectedDeleteIds.length}</div>
                      </div>
                    </div>

                    {selectedUpdateIds.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="text-xs font-black uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
                          Dettaglio Rinomine e Dati Integrati ({selectedUpdateIds.length})
                        </h4>
                        <div className="space-y-1.5 max-h-52 overflow-y-auto custom-scrollbar pr-1">
                          {fitavPlan.toUpdate
                            .filter((u) => selectedUpdateIds.includes(u.id))
                            .map((u) => (
                              <div
                                key={u.id}
                                className="p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 text-xs"
                              >
                                <div className="flex flex-wrap items-center gap-2 font-bold text-neutral-900 dark:text-[#ffffff]">
                                  <span>{u.name}</span>
                                  <span className="text-[10px] font-mono text-orange-600 dark:text-orange-400">({u.fitavCode})</span>
                                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${u.has_account ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300'}`}>
                                    {u.has_account ? 'Account Attivo' : 'Inattiva'}
                                  </span>
                                </div>
                                <div className="mt-1 flex flex-wrap gap-1.5">
                                  {u.changes.map((c, idx) => (
                                    <span key={idx} className="text-[11px] text-neutral-700 dark:text-neutral-300 bg-[#ffffff] dark:bg-neutral-900 px-2 py-0.5 rounded border border-neutral-200 dark:border-neutral-700">
                                      <strong>{c.label}:</strong> {c.current ? `${c.current} → ${c.next}` : c.next}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            ))}
                        </div>
                      </div>
                    )}

                    {selectedDeleteIds.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="text-xs font-black uppercase tracking-wider text-red-700 dark:text-red-300">
                          Voci Anomale / Regioni che saranno eliminate ({selectedDeleteIds.length})
                        </h4>
                        <div className="flex flex-wrap gap-1.5">
                          {fitavPlan.anomalies
                            .filter((a) => selectedDeleteIds.includes(a.id))
                            .map((a) => (
                              <span
                                key={a.id}
                                className="px-2.5 py-1 rounded-lg bg-red-500/10 border border-red-500/30 text-xs font-bold text-red-700 dark:text-red-200"
                              >
                                {a.name}
                              </span>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="p-4 sm:p-6 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => setFitavConfirmStep(false)}
                      disabled={fitavSyncApplying}
                      className="px-4 py-2.5 rounded-xl bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <i className="fas fa-arrow-left"></i>
                      Torna a Modificare
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyFitavSync}
                      disabled={fitavSyncApplying}
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-[#ffffff] text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {fitavSyncApplying ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-check-double"></i>}
                      Conferma ed Esegui
                    </button>
                  </div>
                </>
              ) : (
              <>
                <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-neutral-200 dark:border-neutral-800 space-y-3 shrink-0">
                  <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2.5">
                    <i className="fas fa-lock mt-0.5 text-emerald-600 dark:text-emerald-400"></i>
                    <div>
                      <span className="font-bold">Dati operativi salvaguardati ({fitavPlan.protectedActiveCount} società con account):</span> email, indirizzi, telefoni, loghi e coordinate GPS esistenti non vengono mai sovrascritti. Tutte le società abbinate (attive e inattive) possono essere rinominate al nome ufficiale FITAV e integrate nei campi mancanti, aggiornando automaticamente i collegamenti in app.
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setFitavSyncTab('update')}
                      className={`px-3 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer border ${
                        fitavSyncTab === 'update'
                          ? 'bg-cyan-600 text-[#ffffff] border-cyan-500'
                          : 'bg-neutral-100 dark:bg-neutral-950 text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-800'
                      }`}
                    >
                      <span>Rinomine e Dati Mancanti</span>
                      <span className="px-1.5 py-0.5 rounded bg-black/20 text-[10px]">{fitavPlan.toUpdate.length}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFitavSyncTab('anomalies')}
                      className={`px-3 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer border ${
                        fitavSyncTab === 'anomalies'
                          ? 'bg-red-600 text-[#ffffff] border-red-500'
                          : 'bg-neutral-100 dark:bg-neutral-950 text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-800'
                      }`}
                    >
                      <span>Voci Anomale / Regioni</span>
                      <span className="px-1.5 py-0.5 rounded bg-black/20 text-[10px]">{fitavPlan.anomalies.length}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFitavSyncTab('create')}
                      className={`px-3 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer border ${
                        fitavSyncTab === 'create'
                          ? 'bg-orange-600 text-[#ffffff] border-orange-500'
                          : 'bg-neutral-100 dark:bg-neutral-950 text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-800'
                      }`}
                    >
                      <span>Nuove Società FITAV</span>
                      <span className="px-1.5 py-0.5 rounded bg-black/20 text-[10px]">{fitavPlan.toCreate.length}</span>
                    </button>
                  </div>
                </div>

                <div className="p-4 sm:p-6 overflow-y-auto custom-scrollbar flex-1 space-y-3">
                  {fitavSyncTab === 'anomalies' && (
                    <>
                      <div className="space-y-2 pb-2">
                        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-2.5 text-[11px] text-emerald-800 dark:text-emerald-200">
                          <strong>Garanzia integrità dati:</strong> risultati delle gare, gare e nomi delle squadre (incluse quelle create per la Gara delle Regioni) sono salvati in modo indipendente e non vengono mai eliminati o alterati rimuovendo queste voci dall&apos;elenco società. Eventuali voci collegate a Sfide di Società sono protette e bloccate.
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs text-neutral-600 dark:text-neutral-400">
                            Voci senza account società e non presenti in FITAV. Quelle con badge <span className="font-bold text-red-600 dark:text-red-400">Nome Regione</span> e zero utilizzi vengono preselezionate.
                          </p>
                          {fitavPlan.anomalies.length > 0 && (
                            <div className="flex gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setSelectedDeleteIds(fitavPlan.anomalies.filter((a) => (a.challengesCount || 0) === 0).map((a) => a.id))}
                                className="text-[11px] font-bold text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer"
                              >
                                Tutte idonee
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedDeleteIds([])}
                                className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 hover:underline cursor-pointer"
                              >
                                Nessuna
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                      {fitavPlan.anomalies.length === 0 ? (
                        <div className="p-8 text-center text-sm text-neutral-500 dark:text-neutral-400">
                          Nessuna voce anomala rilevata nell&apos;elenco società.
                        </div>
                      ) : (
                        fitavPlan.anomalies.map((a) => {
                          const hasChallenges = (a.challengesCount || 0) > 0;
                          const checked = !hasChallenges && selectedDeleteIds.includes(a.id);
                          const totalLinks = a.usersCount + a.eventsCount + a.teamsCount + a.competitionsCount + (a.challengesCount || 0) + (a.friendlyChallengesCount || 0);
                          return (
                            <label
                              key={a.id}
                              className={`flex items-start gap-3 p-3 rounded-xl border transition-all ${
                                hasChallenges
                                  ? 'bg-neutral-100 dark:bg-neutral-950/40 border-amber-500/40 opacity-75 cursor-not-allowed'
                                  : checked
                                  ? 'bg-red-500/10 border-red-500/40 cursor-pointer'
                                  : 'bg-neutral-50 dark:bg-neutral-950/60 border-neutral-200 dark:border-neutral-800 cursor-pointer'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={hasChallenges}
                                onChange={(e) =>
                                  !hasChallenges &&
                                  setSelectedDeleteIds((prev) =>
                                    e.target.checked ? [...prev, a.id] : prev.filter((id) => id !== a.id)
                                  )
                                }
                                className="mt-1 accent-red-600"
                              />
                              <div className="flex-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-black text-neutral-900 dark:text-[#ffffff]">{a.name}</span>
                                  {a.isRegionName && (
                                    <span className="px-2 py-0.5 rounded bg-red-500/15 text-red-700 dark:text-red-300 text-[10px] font-black uppercase">
                                      Nome Regione
                                    </span>
                                  )}
                                  {hasChallenges && (
                                    <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-black uppercase">
                                      Protetta ({a.challengesCount} sfide)
                                    </span>
                                  )}
                                  {a.code && (
                                    <span className="px-2 py-0.5 rounded bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-[10px] font-mono">
                                      {a.code}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-neutral-600 dark:text-neutral-400 mt-1 flex flex-wrap gap-3">
                                  <span>
                                    {hasChallenges
                                      ? 'Collegata a Sfide di Società: eliminazione bloccata.'
                                      : totalLinks === 0
                                      ? 'Nessun riferimento in app (sicura da rimuovere)'
                                      : `Riferimenti testuali: ${a.usersCount} tiratori, ${a.eventsCount} gare, ${a.teamsCount} squadre, ${a.competitionsCount} risultati (non verranno toccati)`}
                                  </span>
                                </div>
                              </div>
                            </label>
                          );
                        })
                      )}
                    </>
                  )}

                  {fitavSyncTab === 'update' && (
                    <>
                      <div className="flex items-center justify-between gap-2 pb-2">
                        <p className="text-xs text-neutral-600 dark:text-neutral-400">
                          Società abbinate (sia attive che inattive) da rinominare al nome ufficiale FITAV e/o integrare nei campi mancanti.
                        </p>
                        {fitavPlan.toUpdate.length > 0 && (
                          <div className="flex gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setSelectedUpdateIds(fitavPlan.toUpdate.map((u) => u.id))}
                              className="text-[11px] font-bold text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer"
                            >
                              Tutte
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedUpdateIds([])}
                              className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 hover:underline cursor-pointer"
                            >
                              Nessuna
                            </button>
                          </div>
                        )}
                      </div>
                      {fitavPlan.toUpdate.length === 0 ? (
                        <div className="p-8 text-center text-sm text-neutral-500 dark:text-neutral-400">
                          Tutte le società abbinate hanno già nome ufficiale, codice, città, regione e discipline completi.
                        </div>
                      ) : (
                        fitavPlan.toUpdate.map((u) => {
                          const checked = selectedUpdateIds.includes(u.id);
                          return (
                            <label
                              key={u.id}
                              className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                                checked
                                  ? 'bg-cyan-500/10 border-cyan-500/40'
                                  : 'bg-neutral-50 dark:bg-neutral-950/60 border-neutral-200 dark:border-neutral-800'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedUpdateIds((prev) =>
                                    e.target.checked ? [...prev, u.id] : prev.filter((id) => id !== u.id)
                                  )
                                }
                                className="mt-1 accent-cyan-600"
                              />
                              <div className="flex-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-black text-neutral-900 dark:text-[#ffffff]">{u.name}</span>
                                  <span className="text-[11px] font-mono text-orange-600 dark:text-orange-400">({u.fitavCode})</span>
                                  <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${u.has_account ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300'}`}>
                                    {u.has_account ? 'Account Attivo' : 'Inattiva'}
                                  </span>
                                </div>
                                <div className="flex flex-wrap gap-2 mt-1.5">
                                  {u.changes.map((c, idx) => (
                                    <span
                                      key={idx}
                                      className="px-2 py-0.5 rounded bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-[11px] text-neutral-800 dark:text-neutral-200"
                                    >
                                      <strong>{c.label}:</strong> {c.current ? `${c.current} → ${c.next}` : c.next}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            </label>
                          );
                        })
                      )}
                    </>
                  )}

                  {fitavSyncTab === 'create' && (
                    <>
                      <div className="flex items-center justify-between gap-2 pb-2">
                        <p className="text-xs text-neutral-600 dark:text-neutral-400">
                          Società ufficiali presenti in banca dati FITAV non ancora presenti in app.
                        </p>
                        {fitavPlan.toCreate.length > 0 && (
                          <div className="flex gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setSelectedCreateCodes(fitavPlan.toCreate.map((c) => c.code))}
                              className="text-[11px] font-bold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                            >
                              Tutte
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedCreateCodes([])}
                              className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 hover:underline cursor-pointer"
                            >
                              Nessuna
                            </button>
                          </div>
                        )}
                      </div>
                      {fitavPlan.toCreate.length === 0 ? (
                        <div className="p-8 text-center text-sm text-neutral-500 dark:text-neutral-400">
                          Tutte le società ufficiali FITAV sono già presenti in elenco.
                        </div>
                      ) : (
                        fitavPlan.toCreate.map((c) => {
                          const checked = selectedCreateCodes.includes(c.code);
                          return (
                            <label
                              key={c.code}
                              className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                                checked
                                  ? 'bg-orange-500/10 border-orange-500/40'
                                  : 'bg-neutral-50 dark:bg-neutral-950/60 border-neutral-200 dark:border-neutral-800'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedCreateCodes((prev) =>
                                    e.target.checked ? [...prev, c.code] : prev.filter((code) => code !== c.code)
                                  )
                                }
                                className="mt-1 accent-orange-600"
                              />
                              <div className="flex-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-black text-neutral-900 dark:text-[#ffffff]">{c.name}</span>
                                  <span className="text-[11px] font-mono text-orange-600 dark:text-orange-400 font-bold">({c.code})</span>
                                </div>
                                <div className="text-[11px] text-neutral-600 dark:text-neutral-400 mt-0.5 flex flex-wrap gap-3">
                                  <span>{c.city}{c.province ? ` (${c.province})` : ''} — {c.region}</span>
                                  {c.disciplines && <span className="font-bold text-orange-600 dark:text-orange-400">{c.disciplines}</span>}
                                </div>
                              </div>
                            </label>
                          );
                        })
                      )}
                    </>
                  )}
                </div>

                <div className="p-4 sm:p-6 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                  <div className="text-xs text-neutral-700 dark:text-neutral-300">
                    Selezionate: <strong>{selectedUpdateIds.length}</strong> da aggiornare/rinominare, <strong>{selectedCreateCodes.length}</strong> nuove, <strong className="text-red-600 dark:text-red-400">{selectedDeleteIds.length}</strong> anomale da rimuovere.
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowFitavSyncModal(false)}
                      disabled={fitavSyncApplying}
                      className="px-4 py-2.5 rounded-xl bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      Annulla
                    </button>
                    <button
                      type="button"
                      onClick={() => setFitavConfirmStep(true)}
                      disabled={fitavSyncApplying || (selectedUpdateIds.length === 0 && selectedCreateCodes.length === 0 && selectedDeleteIds.length === 0)}
                      className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <i className="fas fa-arrow-right"></i>
                      Verifica e Conferma
                    </button>
                  </div>
                </div>
              </>
              )
            ) : null}
          </div>
        </div>,
        document.body
      )}
      </div>
    </div>
  );
};

export default SocietyManagement;
