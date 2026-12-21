
import React from 'react';
import { createPortal } from 'react-dom';
import { getDisciplineAcronym } from '../types';

interface SocietyDetailModalProps {
  society: any;
  onClose: () => void;
  currentUser?: any;
  onEdit?: (soc: any) => void;
  onDelete?: (id: number) => void;
  onCreateAccount?: (soc: any) => void;
}

const SocietyDetailModal: React.FC<SocietyDetailModalProps> = ({
  society,
  onClose,
  currentUser,
  onEdit,
  onDelete,
  onCreateAccount
}) => {
  if (!society) return null;

  return createPortal(
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[1200] flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200 shadow-xl relative" onClick={e => e.stopPropagation()}>
        <div className="relative min-h-[144px] bg-neutral-50 dark:bg-neutral-950 border-b border-neutral-200 dark:border-neutral-800 flex items-end p-4 sm:p-6">
          <button 
            onClick={onClose} 
            className="absolute top-3 right-3 sm:top-4 sm:right-4 w-9 h-9 rounded-xl bg-neutral-200/70 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-red-600 hover:text-white transition-all flex items-center justify-center z-20"
            aria-label="Chiudi scheda società"
          >
            <i className="fas fa-times text-sm"></i>
          </button>
          
          <div className="relative z-10 w-full pr-10 sm:pr-0">
            <div className="flex items-end gap-4 translate-y-6">
              {society.logo ? (
                <img src={society.logo} alt={society.name} className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border-4 border-[#ffffff] dark:border-neutral-900 bg-neutral-100 dark:bg-neutral-800 shadow-md" />
              ) : (
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-neutral-100 dark:bg-neutral-800 border-4 border-[#ffffff] dark:border-neutral-900 flex items-center justify-center shadow-md">
                  <i className="fas fa-building text-2xl sm:text-3xl text-neutral-400 dark:text-neutral-500"></i>
                </div>
              )}
              <div className="mb-2 min-w-0">
                <h2 className="text-lg sm:text-2xl font-extrabold text-neutral-900 dark:text-[#ffffff] leading-tight tracking-tight break-words">{society.name}</h2>
                <div className="flex items-center gap-3 mt-1 flex-wrap">
                  {society.city && <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 flex items-center gap-1.5"><i className="fas fa-map-marker-alt text-[#c2410c] dark:text-[#fb923c]"></i>{society.city} {society.region ? `(${society.region})` : ''}</p>}
                  {(society.google_maps_link || (society.lat && society.lng)) && (
                    <a 
                      href={society.google_maps_link || `https://www.google.com/maps/dir/?api=1&destination=${society.lat},${society.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] font-bold bg-blue-600/15 text-blue-700 dark:text-blue-400 hover:bg-blue-600 hover:text-white px-2.5 py-1 rounded-lg transition-colors flex items-center gap-1 uppercase tracking-wider"
                    >
                      <i className="fas fa-directions"></i> Naviga
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
        
        <div className="p-6 pt-10 space-y-5 max-h-[70vh] overflow-y-auto custom-scrollbar">
          <div className="grid grid-cols-2 gap-3.5">
            {society.contact_name && (
              <div className="bg-neutral-50 dark:bg-neutral-950 rounded-xl p-3.5 border border-neutral-200 dark:border-neutral-800">
                <p className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1">Referente</p>
                <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">{society.contact_name}</p>
              </div>
            )}
            {society.email && (
              <div className="bg-neutral-50 dark:bg-neutral-950 rounded-xl p-3.5 border border-neutral-200 dark:border-neutral-800">
                <p className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1">Email</p>
                <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff] break-all">{society.email}</p>
              </div>
            )}
            {society.phone && (
              <div className="bg-neutral-50 dark:bg-neutral-950 rounded-xl p-3.5 border border-neutral-200 dark:border-neutral-800">
                <p className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1">Telefono</p>
                <a href={`tel:${society.phone}`} className="text-sm font-bold text-neutral-900 dark:text-[#ffffff] hover:text-[#c2410c] dark:hover:text-[#fb923c] transition-colors">{society.phone}</a>
              </div>
            )}
            {society.mobile && (
              <div className="bg-neutral-50 dark:bg-neutral-950 rounded-xl p-3.5 border border-neutral-200 dark:border-neutral-800">
                <p className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1">Cellulare</p>
                <a href={`tel:${society.mobile}`} className="text-sm font-bold text-neutral-900 dark:text-[#ffffff] hover:text-[#c2410c] dark:hover:text-[#fb923c] transition-colors">{society.mobile}</a>
              </div>
            )}
            {society.address && (
              <div className="col-span-2 bg-neutral-50 dark:bg-neutral-950 rounded-xl p-3.5 border border-neutral-200 dark:border-neutral-800">
                <p className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1">Indirizzo Completo</p>
                <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">{society.address}, {society.zip_code} {society.city} ({society.region})</p>
              </div>
            )}
            {society.website && (
              <div className="col-span-2 bg-neutral-50 dark:bg-neutral-950 rounded-xl p-3.5 border border-neutral-200 dark:border-neutral-800">
                <p className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1">Sito Web</p>
                <a href={society.website} target="_blank" rel="noreferrer" className="text-sm font-bold text-[#c2410c] dark:text-[#fb923c] hover:underline break-all">{society.website}</a>
              </div>
            )}
            {society.google_maps_link && (
              <div className="col-span-2 bg-neutral-50 dark:bg-neutral-950 rounded-xl p-3.5 border border-neutral-200 dark:border-neutral-800">
                <p className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1">Link Google Maps</p>
                <a href={society.google_maps_link} target="_blank" rel="noreferrer" className="text-sm font-bold text-[#c2410c] dark:text-[#fb923c] hover:underline break-all flex items-center gap-2">
                  <i className="fas fa-map-marked-alt"></i> Apri Mappa
                </a>
              </div>
            )}
            {society.opening_hours && (
              <div className="col-span-2 bg-neutral-50 dark:bg-neutral-950 rounded-xl p-3.5 border border-neutral-200 dark:border-neutral-800">
                <p className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1">Giorni e Orari di Apertura</p>
                <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">{society.opening_hours}</p>
              </div>
            )}
            {society.disciplines && (
              <div className="col-span-2 bg-neutral-50 dark:bg-neutral-950 rounded-xl p-3.5 border border-neutral-200 dark:border-neutral-800">
                <p className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-2">Discipline Disponibili</p>
                <div className="flex flex-wrap gap-2">
                  {society.disciplines.split(',').map((d: string, idx: number) => (
                    <span key={`${d}-${idx}`} className="px-2.5 py-1 rounded-lg bg-orange-600/15 text-[#c2410c] dark:text-[#fb923c] text-[10px] font-bold border border-orange-500/25 uppercase tracking-wider">
                      {getDisciplineAcronym(d)}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {(onEdit || onDelete || onCreateAccount) && (
          <div className="sticky bottom-0 bg-[#ffffff]/95 dark:bg-neutral-900/95 backdrop-blur-sm p-5 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap gap-3">
            {onCreateAccount && currentUser?.role === 'admin' && !society.has_account && (
              <button 
                onClick={() => onCreateAccount(society)} 
                className="w-full py-3 rounded-xl bg-blue-600/15 text-blue-700 dark:text-blue-400 font-bold text-xs uppercase tracking-wider hover:bg-blue-600 hover:text-white transition-all flex items-center justify-center gap-2 border border-blue-600/25 mb-1"
              >
                <i className="fas fa-user-plus"></i> Crea Account Società
              </button>
            )}
            {onEdit && (currentUser?.role === 'admin' || (currentUser?.role === 'society' && currentUser?.society === society.name)) && (
              <button 
                onClick={() => onEdit(society)} 
                className="flex-1 py-3 rounded-xl bg-orange-600 text-white font-bold text-xs uppercase tracking-wider hover:bg-orange-700 dark:hover:bg-orange-500 transition-all flex items-center justify-center gap-2"
              >
                <i className="fas fa-edit"></i> Modifica
              </button>
            )}
            {onDelete && currentUser?.role === 'admin' && (
              <button 
                onClick={() => onDelete(society.id)} 
                className="flex-1 py-3 rounded-xl bg-red-600 text-white font-bold text-xs uppercase tracking-wider hover:bg-red-700 dark:hover:bg-red-500 transition-all flex items-center justify-center gap-2"
              >
                <i className="fas fa-trash-alt"></i> Elimina
              </button>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};

export default SocietyDetailModal;
