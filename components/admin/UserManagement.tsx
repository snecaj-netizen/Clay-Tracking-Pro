import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import * as XLSX from 'xlsx';
import SocietySearch from '../SocietySearch';
import { useAdmin } from '../../contexts/AdminContext';
import { useUI } from '../../contexts/UIContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { handleBackdropMouseDown, handleBackdropClick } from '../../lib/modalBackdrop';
import { compressImage } from '../../lib/imageCompressor';
import { hasSectionAccess } from '../../lib/sectionAccess';
import MaskedContactReveal, { ConfirmContactRevealModal, ContactRevealField } from '../MaskedContactReveal';
import { isMaskedValue } from '../../lib/privacyMask';
import { formatCategoryDisplay, formatQualificationDisplay } from '../../ratingUtils';

interface UserManagementProps {
  currentUser: any;
  token: string;
  onUserUpdate?: (user: any) => void;
}

// User Search Input Component
const UserSearchInput = ({ value, onChange, placeholder }: { value: string, onChange: (val: string) => void, placeholder: string }) => {
  const { t } = useLanguage();
  return (
    <div className="relative flex-1">
      <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 text-xs"></i>
      <input 
        type="text" 
        placeholder={placeholder} 
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl py-2 pl-9 pr-10 text-sm text-neutral-900 dark:text-[#ffffff] focus:outline-none focus:border-orange-500/50 focus:ring-1 focus:ring-orange-500/50 transition-all placeholder:text-neutral-400 dark:placeholder:text-neutral-500 font-bold"
      />
      {value && (
        <button
          onClick={() => {
            onChange('');
          }}
          className="absolute right-3 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center text-neutral-400 dark:text-neutral-500 hover:text-orange-500 hover:bg-orange-500/10 rounded-full transition-all"
          title={t('reset_search')}
        >
          <i className="fas fa-times-circle text-sm"></i>
        </button>
      )}
    </div>
  );
};

export const getUserCategory = (u: any) => {
  if (!u) return '';
  if (u.is_cacciatore) return 'CACC';
  if (u.is_amatore) return 'AMA';
  if (u.discipline_categories) {
    const parts = u.discipline_categories.trim().split(/\s+/);
    for (const part of parts) {
      const [d, cat] = part.split(':');
      if (d && cat && d.toUpperCase() === 'PC') {
        return formatCategoryDisplay(cat, '');
      }
    }
  }
  return formatCategoryDisplay(u.category, '');
};

const isSuperAdminAccount = (u: any): boolean => {
  if (!u) return false;
  return !!u.is_super_admin || String(u.email || '').trim().toLowerCase() === 'snecaj@gmail.com';
};

// User Row Component
const UserRow = React.memo(({ 
  user: u, 
  currentUser, 
  societies, 
  onSelect, 
  onToggleStatus, 
  onEdit, 
  onDelete,
  isSelected,
  onToggleSelect,
  canApproveActivations,
  onApproveActivation,
  onRejectActivation,
  token
}: { 
  user: any, 
  currentUser: any, 
  societies: any[], 
  onSelect: (u: any) => void, 
  onToggleStatus: (id: number, status: string) => void, 
  onEdit: (u: any) => void, 
  onDelete: (id: number) => void,
  isSelected: boolean,
  onToggleSelect: (id: number) => void,
  canApproveActivations?: boolean,
  onApproveActivation?: (u: any) => void,
  onRejectActivation?: (u: any) => void,
  token?: string
}) => {
  const { t } = useLanguage();
  const isPlaceholderMail = String(u.email || '').trim().toLowerCase().endsWith('@noemail.fitav.local');
  const isCurrentSuperAdmin = isSuperAdminAccount(currentUser);
  const targetIsSuperAdmin = isSuperAdminAccount(u);
  const isTargetAdmin = u.role === 'admin' || targetIsSuperAdmin;
  const canDeleteTarget = currentUser?.role === 'admin' && !targetIsSuperAdmin && (!isTargetAdmin || isCurrentSuperAdmin);
  const canToggleStatusTarget = canDeleteTarget;
  const canEditTarget = currentUser?.role === 'society'
    ? u.role !== 'admin' && !targetIsSuperAdmin
    : (!isTargetAdmin || isCurrentSuperAdmin || String(u.id) === String(currentUser?.id));
  
  return (
    <tr key={u.id} className="border-b border-neutral-200/70 dark:border-neutral-800/50 hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors">
      <td className="py-3 px-4">
        {currentUser?.role === 'admin' && (
          <input 
            type="checkbox" 
            checked={isSelected} 
            disabled={!canDeleteTarget}
            title={!canDeleteTarget ? (targetIsSuperAdmin ? 'Impossibile selezionare il Super Admin' : 'Solo il Super Admin può eliminare altri Admin') : undefined}
            onChange={() => onToggleSelect(u.id)}
            className="w-4 h-4 rounded border-neutral-300 dark:border-neutral-700 bg-[#ffffff] dark:bg-neutral-800 text-orange-600 focus:ring-orange-500 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
          />
        )}
      </td>
      <td className="py-3 px-4 text-sm text-neutral-900 dark:text-[#ffffff] font-bold">
        <div 
          className="flex items-center gap-3 cursor-pointer hover:text-orange-500 transition-colors"
          onClick={() => onSelect(u)}
        >
          <div 
            className={`w-8 h-8 rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden flex-shrink-0 flex items-center justify-center ${
              u.is_logged_in 
                ? 'border-2 border-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]' 
                : 'border border-neutral-200 dark:border-neutral-700'
            }`}
            title={u.is_logged_in ? t('online') : undefined}
          >
            {u.avatar ? (
              <img src={u.avatar} alt="Avatar" className="w-full h-full object-cover" />
            ) : (
              <i className="fas fa-user text-neutral-400 dark:text-neutral-500 text-xs"></i>
            )}
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
            <span className="text-xs uppercase font-semibold">{u.name} {u.surname}</span>
            {u.claim_status === 'pending' && (
              <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30 px-1.5 py-0.5 rounded-md leading-none tracking-wider animate-pulse">
                Richiesta Attivazione
              </span>
            )}
            {u.status === 'pending' && u.claim_status !== 'pending' && (
              <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-500/30 px-1.5 py-0.5 rounded-md leading-none tracking-wider animate-pulse">
                Pending
              </span>
            )}
            {currentUser?.role !== 'society' && u.status === 'preloaded' && u.claim_status !== 'pending' && (
              <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase bg-neutral-200/80 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-neutral-300 dark:border-neutral-700 px-1.5 py-0.5 rounded-md leading-none tracking-wider">
                Pre-caricato
              </span>
            )}
            {u.status === 'suspended' && (
              <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/30 px-1.5 py-0.5 rounded-md leading-none tracking-wider">
                Sospeso
              </span>
            )}
          </div>
        </div>
      </td>
      <td className="py-3 px-4 text-[10px] text-neutral-500 dark:text-neutral-400 font-bold uppercase">{u.shooter_code || '-'}</td>
      {currentUser?.role !== 'society' && (
        <td className="py-3 px-4 text-[10px] text-neutral-500 dark:text-neutral-400 font-bold uppercase">
          {u.society ? (
            <>
              {u.society}
              {societies.find(s => s.name === u.society)?.code && (
                <span className="text-orange-500 ml-1">({societies.find(s => s.name === u.society)?.code})</span>
              )}
            </>
          ) : '-'}
        </td>
      )}
      <td className="py-3 px-4 text-[10px] text-neutral-500 dark:text-neutral-400 font-bold uppercase flex items-center gap-2">
        {(u.role === 'user' || u.role === 'admin') && !u.is_cacciatore && !u.is_amatore && (
            <div 
              className={`w-2 h-2 rounded-full shrink-0 ${u.discipline_categories ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.4)]' : 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.4)]'}`} 
              title={u.discipline_categories ? 'Categorie inserite' : 'Categorie mancanti'}
            />
        )}
        {getUserCategory(u) || '-'} / {formatQualificationDisplay(u.qualification, undefined, true) || '-'}
        {Array.isArray(u.scheduled_categories) && u.scheduled_categories.length > 0 && (
          <span
            className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-[9px] font-black uppercase"
            title={`Cambio categoria programmato dal ${u.scheduled_categories[0].effective_date}`}
          >
            <i className="fas fa-clock mr-1"></i>
            {String(u.scheduled_categories[0].effective_date).slice(0, 4)}
          </span>
        )}
      </td>
      <td className="py-3 px-4 text-sm text-neutral-600 dark:text-neutral-400">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-2">
            <div 
              className={`w-2 h-2 rounded-full shrink-0 ${
                u.email_verified && !isPlaceholderMail
                  ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.4)]'
                  : isPlaceholderMail
                    ? 'bg-neutral-400 dark:bg-neutral-600'
                    : 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.4)]'
              }`} 
              title={
                isPlaceholderMail
                  ? 'Nessuna email personale ancora attivata'
                  : u.email_verified
                    ? t('email_verified_label')
                    : t('email_not_verified_label')
              }
            />
            <div className="min-w-0 max-w-[230px]">
              {isPlaceholderMail ? (
                <span className="truncate italic text-neutral-400 dark:text-neutral-500 text-xs">Email da attivare</span>
              ) : (
                <MaskedContactReveal
                  value={u.email}
                  field="email"
                  targetUserId={u.id}
                  targetName={`${u.surname || ''} ${u.name || ''}`.trim()}
                  canReveal={isCurrentSuperAdmin}
                  token={token}
                  compact
                />
              )}
            </div>
          </div>
          {u.claim_status === 'pending' && u.pending_claim_email && (
            <div className="flex items-center gap-1 pl-4 min-w-0 max-w-[230px] text-[10px] font-bold text-cyan-600 dark:text-cyan-300">
              <span className="shrink-0">Richiesta:</span>
              <MaskedContactReveal
                value={u.pending_claim_email}
                field="pending_claim_email"
                targetUserId={u.id}
                targetName={`${u.surname || ''} ${u.name || ''}`.trim()}
                canReveal={isCurrentSuperAdmin}
                token={token}
                compact
              />
            </div>
          )}
        </div>
      </td>
      <td className="py-3 px-4 text-sm text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
        {u.phone ? (
          <MaskedContactReveal
            value={u.phone}
            field="phone"
            targetUserId={u.id}
            targetName={`${u.surname || ''} ${u.name || ''}`.trim()}
            canReveal={currentUser?.role === 'admin' || currentUser?.role === 'society'}
            token={token}
            compact
          />
        ) : (
          <span className="text-neutral-400 dark:text-neutral-500 text-xs">-</span>
        )}
      </td>
      {currentUser?.role !== 'society' && (
        <td className="py-3 px-4">
          {targetIsSuperAdmin ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-1 rounded-md uppercase bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/40 whitespace-nowrap">
              <i className="fas fa-crown text-[9px]"></i> Super Admin
            </span>
          ) : (
            <span className={`text-[10px] font-bold px-2 py-1 rounded-md uppercase ${u.role === 'admin' ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400' : u.role === 'society' ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'}`}>
              {u.role === 'user' ? t('shooter') : u.role === 'society' ? t('club_label') : t('admin')}
            </span>
          )}
        </td>
      )}
      <td className="py-3 px-4 flex justify-end gap-2">
        {u.claim_status === 'pending' && canApproveActivations && (
          <>
            <button
              type="button"
              onClick={() => onApproveActivation?.(u)}
              className="w-11 h-11 sm:w-8 sm:h-8 rounded-lg bg-cyan-600 text-[#ffffff] flex items-center justify-center hover:bg-cyan-500 transition-all shadow-lg shadow-cyan-600/20 cursor-pointer"
              title={`Approva attivazione (${u.pending_claim_email || ''})`}
            >
              <i className="fas fa-user-check text-sm sm:text-xs"></i>
            </button>
            <button
              type="button"
              onClick={() => onRejectActivation?.(u)}
              className="w-11 h-11 sm:w-8 sm:h-8 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/30 flex items-center justify-center hover:bg-red-600 hover:text-[#ffffff] transition-all cursor-pointer"
              title="Rifiuta richiesta attivazione"
            >
              <i className="fas fa-times text-sm sm:text-xs"></i>
            </button>
          </>
        )}
        {currentUser?.role === 'admin' && (
          u.status === 'pending' && u.claim_status !== 'pending' ? (
            <button 
              onClick={() => onToggleStatus(u.id, 'pending')} 
              className="w-11 h-11 sm:w-8 sm:h-8 rounded-lg bg-emerald-600 text-[#ffffff] flex items-center justify-center hover:bg-emerald-500 transition-all shadow-lg shadow-emerald-600/20"
              title="Approva Tiratore"
            >
              <i className="fas fa-check text-sm sm:text-xs"></i>
            </button>
          ) : (
            <button 
              onClick={() => onToggleStatus(u.id, u.status)} 
              disabled={!canToggleStatusTarget}
              className={`w-11 h-11 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center transition-all disabled:opacity-30 disabled:cursor-not-allowed ${
                u.status === 'suspended' 
                  ? 'bg-red-600/10 text-red-500 hover:bg-red-600 hover:text-[#ffffff]' 
                  : 'bg-red-500/5 text-red-500/70 hover:bg-red-600 hover:text-[#ffffff]'
              }`}
              title={
                targetIsSuperAdmin
                  ? 'Impossibile sospendere il Super Admin'
                  : (isTargetAdmin && !isCurrentSuperAdmin
                    ? 'Solo il Super Admin può sospendere altri Admin'
                    : (u.status === 'suspended' ? t('reactivate') : t('suspend')))
              }
            >
              <i className={`fas ${u.status === 'suspended' ? 'fa-user-check' : 'fa-user-slash'} text-sm sm:text-xs`}></i>
            </button>
          )
        )}
        <button 
          onClick={() => onEdit(u)} 
          disabled={!canEditTarget}
          className={`w-11 h-11 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center transition-all disabled:opacity-30 disabled:cursor-not-allowed ${
            currentUser?.role === 'society'
              ? 'bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700'
              : 'bg-orange-600 text-[#ffffff] hover:bg-orange-500 shadow-lg shadow-orange-600/20'
          }`}
          title={
            !canEditTarget
              ? (currentUser?.role === 'society' ? 'Non modificabile dalla società' : 'Solo il Super Admin può modificare altri Admin')
              : (currentUser?.role === 'society' ? 'Visualizza scheda / Aggiorna FITAV' : t('edit'))
          }
        >
          <i className={`fas ${currentUser?.role === 'society' ? 'fa-eye' : 'fa-edit'} text-sm sm:text-xs`}></i>
        </button>
        <button 
          onClick={() => onDelete(u.id)} 
          disabled={!canDeleteTarget} 
          className="w-11 h-11 sm:w-8 sm:h-8 rounded-lg bg-red-600 text-[#ffffff] flex items-center justify-center hover:bg-red-500 transition-all shadow-lg shadow-red-600/20 disabled:opacity-30 disabled:cursor-not-allowed"
          title={
            currentUser?.role === 'society'
              ? t('only_admin_can_delete')
              : targetIsSuperAdmin
                ? t('cannot_delete_main_account')
                : (!canDeleteTarget ? 'Solo il Super Admin può eliminare altri Admin' : t('delete'))
          }
        >
          <i className="fas fa-trash-alt text-sm sm:text-xs"></i>
        </button>
      </td>
    </tr>
  );
});

const UserManagement: React.FC<UserManagementProps> = ({ 
  currentUser, token, onUserUpdate
}) => {
  const { triggerConfirm, triggerToast } = useUI();
  const { t, language } = useLanguage();
  const {
    users, totalUsers, loading, backgroundLoading, error, setError, fetchUsers, fetchSocieties, societies,
    userSearchTerm, setUserSearchTerm, usersPage, setUsersPage, usersPerPage, setUsersPerPage, filterRole, setFilterRole,
    userFilterSociety, setUserFilterSociety, filterIncomplete, setFilterIncomplete,
    userFilterStatus, setUserFilterStatus, userStatusCounts, userLegacyMigration,
    showUserForm, setShowUserForm, editingUser, setEditingUser,
    name, setName, surname, setSurname, email, setEmail, password, setPassword,
    role, setRole, category, setCategory, qualification, setQualification,
    society, setSociety, shooterCode, setShooterCode, userAvatar, setUserAvatar,
    birthDate, setBirthDate, phone, setPhone,
    nationality, setNationality, internationalId, setInternationalId, originalClub, setOriginalClub, isInternational, setIsInternational, isCacciatore, setIsCacciatore, isAmatore, setIsAmatore, isEmailVerified, setIsEmailVerified,
    shotgunBrand, setShotgunBrand, shotgunModel, setShotgunModel, cartridgeBrand, setCartridgeBrand, cartridgeModel, setCartridgeModel, disciplineCategories, setDisciplineCategories
  } = useAdmin();

  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [userSortConfig, setUserSortConfig] = useState<{ key: string, direction: 'asc' | 'desc' } | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importResults, setImportResults] = useState<any | null>(null);
  const [validationRows, setValidationRows] = useState<any[] | null>(null);
  const [importFilterTab, setImportFilterTab] = useState<'all' | 'update' | 'create' | 'conflict' | 'lady'>('all');
  const [categoryModalData, setCategoryModalData] = useState<{
    sourceType: 'pdf' | 'excel';
    fileName: string;
    title: string;
    detectedDiscipline: string;
    activationMode: 'immediate' | 'scheduled';
    effectiveDate: string;
    scope: 'all' | 'specific';
    selectedDisciplines: string[];
    items: any[];
  } | null>(null);
  const [categoryFilterTab, setCategoryFilterTab] = useState<'all' | 'found' | 'missing' | 'invalid'>('all');
  const [categorySearchQuery, setCategorySearchQuery] = useState('');
  const [isCategoryParsing, setIsCategoryParsing] = useState(false);
  const [scheduledCategoriesList, setScheduledCategoriesList] = useState<any[]>([]);
  const [showScheduledModal, setShowScheduledModal] = useState(false);
  const [loadingScheduled, setLoadingScheduled] = useState(false);
  const [isFitavSearching, setIsFitavSearching] = useState(false);
  const [isFitavApplying, setIsFitavApplying] = useState(false);
  const [fitavLookupResults, setFitavLookupResults] = useState<any[] | null>(null);
  const [showFitavImportModal, setShowFitavImportModal] = useState(false);
  const [fitavDirectoryQuery, setFitavDirectoryQuery] = useState('');
  const [fitavDirectoryRegion, setFitavDirectoryRegion] = useState('');
  const [fitavDirectorySocietyInput, setFitavDirectorySocietyInput] = useState('');
  const [fitavDirectoryShowUnchanged, setFitavDirectoryShowUnchanged] = useState(false);
  const [fitavDirectoryResultTab, setFitavDirectoryResultTab] = useState<'all' | 'new' | 'update'>('all');
  const [fitavLockedSociety, setFitavLockedSociety] = useState<{ code: string; name: string } | null>(null);
  const [isSyncingSingleFitavCats, setIsSyncingSingleFitavCats] = useState(false);
  const [fitavDirectoryLoading, setFitavDirectoryLoading] = useState(false);
  const [fitavDirectoryLoadingMore, setFitavDirectoryLoadingMore] = useState(false);
  const [fitavDirectoryCreating, setFitavDirectoryCreating] = useState(false);
  const [fitavDirectoryProgress, setFitavDirectoryProgress] = useState<{ done: number; total: number } | null>(null);
  const [fitavDirectoryItems, setFitavDirectoryItems] = useState<any[]>([]);
  const [fitavDirectoryMeta, setFitavDirectoryMeta] = useState<{ totalMatches: number; totalFiltered: number; totalMissing: number; totalNew: number; totalUpdates: number; totalUnchanged: number; hasMore: boolean; truncated: boolean; totalFitavRecords: number } | null>(null);
  const [fitavDirectoryError, setFitavDirectoryError] = useState<string | null>(null);
  const [fitavSocietiesList, setFitavSocietiesList] = useState<Array<{ code: string; name: string; region: string; province: string; city: string; shooterCount: number; matchedAppSociety: string | null }>>([]);
  const [fitavRegionsList, setFitavRegionsList] = useState<Array<{ name: string; societyCount: number; shooterCount: number }>>([]);
  const [fitavSocietiesLoading, setFitavSocietiesLoading] = useState(false);
  const [showFitavRegionDropdown, setShowFitavRegionDropdown] = useState(false);
  const [showFitavSocietyDropdown, setShowFitavSocietyDropdown] = useState(false);
  const fitavRegionDropdownRef = useRef<HTMLDivElement>(null);
  const fitavSocietyDropdownRef = useRef<HTMLDivElement>(null);
  const [selectedUserIds, setSelectedUserIds] = useState<number[]>([]);
  const [successPopupDetails, setSuccessPopupDetails] = useState<any | null>(null);
  const [showFitavSyncModal, setShowFitavSyncModal] = useState(false);
  const [fitavSyncReport, setFitavSyncReport] = useState<any | null>(null);
  const [fitavSyncItems, setFitavSyncItems] = useState<any[]>([]);
  const [fitavSyncLoading, setFitavSyncLoading] = useState(false);
  const [editRevealModal, setEditRevealModal] = useState<{ field: ContactRevealField; loading: boolean; error: string | null } | null>(null);
  const [fitavSyncRunning, setFitavSyncRunning] = useState(false);
  const [fitavSyncApplying, setFitavSyncApplying] = useState(false);
  const [fitavSyncProgress, setFitavSyncProgress] = useState<{ done: number; total: number } | null>(null);
  const [fitavSyncTab, setFitavSyncTab] = useState<'all' | 'update' | 'new'>('all');
  const [fitavSyncError, setFitavSyncError] = useState<string | null>(null);
  const [fitavSyncSearch, setFitavSyncSearch] = useState('');
  const [fitavSyncVisibleLimit, setFitavSyncVisibleLimit] = useState(80);
  const [canApproveActivations, setCanApproveActivations] = useState<boolean>(currentUser?.role === 'admin');
  const [canFitavImport, setCanFitavImport] = useState<boolean>(true);

  useEffect(() => {
    if (currentUser?.role === 'admin') {
      setCanApproveActivations(true);
      setCanFitavImport(true);
      return;
    }
    if (currentUser?.role !== 'society') {
      setCanApproveActivations(false);
      setCanFitavImport(false);
      return;
    }
    let cancelled = false;
    fetch('/api/settings')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) {
          setCanApproveActivations(hasSectionAccess(data, 'society_approve_activations', currentUser));
          setCanFitavImport(hasSectionAccess(data, 'society_fitav_import', currentUser));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCanApproveActivations(false);
          setCanFitavImport(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [currentUser?.role, currentUser?.society, currentUser?.id]);

  useEffect(() => {
    setFitavSyncVisibleLimit(80);
  }, [fitavSyncTab, fitavSyncSearch, showFitavSyncModal]);

  const handleApproveActivation = async (u: any) => {
    if (!token) return;
    try {
      const res = await fetch(`/api/admin/users/${u.id}/approve-activation`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Errore durante l\'approvazione');
      if (triggerToast) {
        triggerToast(`Attivazione approvata per ${u.surname || ''} ${u.name || ''} (${data.email || u.pending_claim_email}).`, 'success');
      }
      await fetchUsers();
    } catch (err: any) {
      if (triggerToast) triggerToast(err?.message || 'Errore durante l\'approvazione', 'error');
    }
  };

  const handleRejectActivation = async (u: any) => {
    if (!token) return;
    try {
      const res = await fetch(`/api/admin/users/${u.id}/reject-activation`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Errore durante il rifiuto');
      if (triggerToast) {
        triggerToast(`Richiesta di attivazione rifiutata per ${u.surname || ''} ${u.name || ''}.`, 'info');
      }
      await fetchUsers();
    } catch (err: any) {
      if (triggerToast) triggerToast(err?.message || 'Errore durante il rifiuto', 'error');
    }
  };

  const fetchFitavSyncReport = useCallback(async () => {
    if (!token || currentUser?.role !== 'admin') return;
    setFitavSyncLoading(true);
    try {
      const res = await fetch('/api/admin/users/fitav-sync-report', {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setFitavSyncReport(data.report || null);
        setFitavSyncItems(Array.isArray(data.report?.items) ? data.report.items : []);
      }
    } catch {
      // silent background check
    } finally {
      setFitavSyncLoading(false);
    }
  }, [token, currentUser?.role]);

  useEffect(() => {
    if (currentUser?.role === 'admin' && token) {
      fetchFitavSyncReport();
    }
  }, [currentUser?.role, token, fetchFitavSyncReport]);

  const handleRunFitavSyncNow = async (sendNotifications = false) => {
    if (!token || currentUser?.role !== 'admin') return;
    setFitavSyncRunning(true);
    setFitavSyncError(null);
    try {
      const res = await fetch('/api/admin/users/fitav-sync-run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ forceRefresh: true, sendNotifications }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || 'Errore durante la verifica con la Banca Dati FITAV');
      }
      const rep = payload.report || null;
      setFitavSyncReport(rep);
      setFitavSyncItems(Array.isArray(rep?.items) ? rep.items : []);
      if (triggerToast) {
        const total = Number(rep?.total_pending || 0);
        triggerToast(
          total > 0
            ? `Verifica completata: ${rep.total_updates} da aggiornare, ${rep.total_new} nuovi tiratori.`
            : 'Verifica completata: tutti i tiratori risultano allineati alla Banca Dati FITAV.',
          total > 0 ? 'info' : 'success'
        );
      }
    } catch (err: any) {
      const msg = err?.message || 'Errore durante la verifica con FITAV';
      setFitavSyncError(msg);
      if (triggerToast) triggerToast(msg, 'error');
    } finally {
      setFitavSyncRunning(false);
    }
  };

  const FITAV_BATCH_SIZE = 100;

  const sendFitavShootersInBatches = async (
    toSync: any[],
    onProgress: (progress: { done: number; total: number }) => void
  ) => {
    const total = toSync.length;
    let processed = 0;
    let created = 0;
    let updated = 0;
    let skipped = 0;
    let protectedCategories = 0;
    const errors: string[] = [];

    onProgress({ done: 0, total });

    for (let i = 0; i < total; i += FITAV_BATCH_SIZE) {
      const chunk = toSync.slice(i, i + FITAV_BATCH_SIZE);
      try {
        const res = await fetch('/api/admin/users/fitav-create', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
          },
          body: JSON.stringify({
            shooters: chunk.map((item) => ({
              shooter_code: item.shooter_code,
              surname: item.surname,
              name: item.name,
              society: item.society,
              birth_date: item.birth_date,
              discipline_categories: item.discipline_categories,
              category: item.category,
              qualification: item.qualification,
              email: item.email,
            })),
          }),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(payload.error || 'Errore durante la sincronizzazione con la Banca Dati FITAV');
        }
        created += Number(payload.created) || 0;
        updated += Number(payload.updated) || 0;
        skipped += Number(payload.skipped) || 0;
        protectedCategories += Number(payload.protectedCategories) || 0;
        if (Array.isArray(payload.errors) && payload.errors.length > 0) {
          errors.push(...payload.errors);
        }
        processed += chunk.length;
        onProgress({ done: processed, total });
      } catch (err: any) {
        return {
          ok: false as const,
          processed,
          total,
          created,
          updated,
          skipped,
          protectedCategories,
          errors,
          errorMessage: err?.message || 'Errore durante la sincronizzazione con FITAV',
        };
      }
    }

    return {
      ok: true as const,
      processed,
      total,
      created,
      updated,
      skipped,
      protectedCategories,
      errors,
    };
  };

  const handleApplyFitavSyncItems = async () => {
    const toSync = fitavSyncItems.filter(
      (item) => item.selected && (item.status === 'new' || item.status === 'update')
    );
    if (toSync.length === 0) {
      if (triggerToast) triggerToast('Seleziona almeno un tiratore da aggiornare o importare.', 'error');
      return;
    }

    setFitavSyncApplying(true);
    setFitavSyncError(null);
    setFitavSyncProgress({ done: 0, total: toSync.length });
    try {
      const result = await sendFitavShootersInBatches(toSync, setFitavSyncProgress);

      if (result.processed > 0 || result.ok) {
        await Promise.all([fetchUsers(), fetchFitavSyncReport()]);
      }

      if (!result.ok) {
        const savedParts: string[] = [];
        if (result.updated > 0) savedParts.push(`${result.updated} aggiornati`);
        if (result.created > 0) savedParts.push(`${result.created} nuovi aggiunti`);
        const msg = result.processed > 0
          ? `Operazione interrotta dopo ${result.processed} di ${result.total} tiratori${savedParts.length > 0 ? ` (${savedParts.join(', ')} salvati)` : ''}: ${result.errorMessage}`
          : result.errorMessage;
        setFitavSyncError(msg);
        if (triggerToast) triggerToast(msg, 'error');
        return;
      }

      if (triggerToast) {
        const parts: string[] = [];
        if (result.updated > 0) parts.push(`${result.updated} aggiornati`);
        if (result.created > 0) parts.push(`${result.created} nuovi aggiunti`);
        if (result.protectedCategories > 0) parts.push(`${result.protectedCategories} protetti da cambio programmato`);
        if (result.skipped > 0) parts.push(`${result.skipped} ignorati`);
        triggerToast(
          parts.length > 0 ? `Allineamento FITAV applicato: ${parts.join(', ')}.` : 'Nessuna modifica applicata.',
          result.updated > 0 || result.created > 0 ? 'success' : 'info'
        );
      }
    } catch (err: any) {
      const msg = err?.message || 'Errore durante l\'applicazione degli aggiornamenti FITAV';
      setFitavSyncError(msg);
      if (triggerToast) triggerToast(msg, 'error');
    } finally {
      setFitavSyncApplying(false);
      setFitavSyncProgress(null);
    }
  };

  useEffect(() => {
    if (showUserForm && !editingUser && currentUser?.role === 'society') {
      setRole('user');
      setIsCacciatore(true);
      setIsAmatore(false);
      setIsInternational(false);
      setSociety(currentUser.society || '');
      setCategory('Cacciatore');
      setQualification('Cacciatori');
      setShooterCode('');
      setDisciplineCategories('');
      setPassword('');
    }
  }, [showUserForm, editingUser, currentUser?.role, currentUser?.society]);

  const formatDateIt = (isoDate: string | null | undefined) => {
    if (!isoDate) return '';
    const parts = String(isoDate).split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  };

  const formatScheduledDisciplinesText = (item: any) => {
    if (item.scope === 'all') return 'Tutte le discipline';
    try {
      const parsed = JSON.parse(item.selected_disciplines || '[]');
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((d: string) => (d === 'SK_ISSF' ? 'SK ISSF' : d)).join(', ');
      }
    } catch {
      // fallback
    }
    return item.selected_disciplines || '-';
  };

  const fetchScheduledCategories = useCallback(async () => {
    if (!token || (currentUser?.role !== 'admin' && currentUser?.role !== 'society')) return;
    setLoadingScheduled(true);
    try {
      const res = await fetch('/api/admin/users/scheduled-categories', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setScheduledCategoriesList(Array.isArray(data) ? data : []);
      }
    } catch {
      // ignore
    } finally {
      setLoadingScheduled(false);
    }
  }, [token, currentUser?.role]);

  useEffect(() => {
    fetchScheduledCategories();
  }, [fetchScheduledCategories]);

  const handleCancelScheduledCategory = async (id: number) => {
    try {
      const res = await fetch(`/api/admin/users/scheduled-categories/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Errore annullamento');
      await fetchScheduledCategories();
      fetchUsers();
      if (triggerToast) triggerToast('Aggiornamento programmato annullato.', 'success');
    } catch {
      if (triggerToast) triggerToast('Errore durante l\'annullamento.', 'error');
    }
  };

  const handleCancelAllScheduledCategories = () => {
    const doCancelAll = async () => {
      try {
        const res = await fetch('/api/admin/users/scheduled-categories', {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) throw new Error('Errore annullamento');
        await fetchScheduledCategories();
        fetchUsers();
        if (triggerToast) triggerToast('Tutti gli aggiornamenti programmati sono stati annullati.', 'success');
      } catch {
        if (triggerToast) triggerToast('Errore durante l\'annullamento.', 'error');
      }
    };
    if (triggerConfirm) {
      triggerConfirm(
        'Annulla tutti gli aggiornamenti programmati',
        'Vuoi annullare tutti i passaggi di categoria futuri in sospeso?',
        doCancelAll,
        'Annulla tutti',
        'danger'
      );
    } else {
      doCancelAll();
    }
  };

  const CATEGORY_DISCIPLINE_OPTIONS = [
    { code: 'FO', storageKey: 'FO', label: 'FO - Fossa Olimpica' },
    { code: 'FU', storageKey: 'FU', label: 'FU - Fossa Universale' },
    { code: 'TR1', storageKey: 'TR1', label: 'TR1 - Trap 1' },
    { code: 'CK', storageKey: 'CK', label: 'CK - Compak Sporting' },
    { code: 'SP', storageKey: 'SP', label: 'SP - Sporting' },
    { code: 'DT', storageKey: 'DT', label: 'DT - Double Trap' },
    { code: 'EL', storageKey: 'EL', label: 'EL - Elica' },
    { code: 'SK', storageKey: 'SK', label: 'SK - Skeet' },
    { code: 'SK ISSF', storageKey: 'SK_ISSF', label: 'SK ISSF - Skeet ISSF' },
    { code: 'TC', storageKey: 'TC', label: 'TC - Tiro Combinato' },
    { code: 'PC', storageKey: 'PC', label: 'PC - Percorso Caccia' },
    { code: 'ES', storageKey: 'ES', label: 'ES - English Sporting' },
  ];

  const formatDisciplineDisplayToken = (token: string) => {
    const [disc, cat] = token.split(':');
    if (!disc || !cat) return token;
    const displayDisc = disc.toUpperCase() === 'SK_ISSF' ? 'SK ISSF' : disc;
    return `${displayDisc}:${cat}`;
  };

  const hasActiveFilters = filterRole !== '' || userSearchTerm !== '' || userFilterSociety !== '' || filterIncomplete || userFilterStatus !== '';
  const hasBulkActionFilters = filterRole !== '' || userSearchTerm !== '' || userFilterSociety !== '' || filterIncomplete;

  const [birthDateDisplay, setBirthDateDisplay] = useState('');

  useEffect(() => {
    if (birthDate) {
      const parts = birthDate.split('-');
      if (parts.length === 3) {
        const year = parts[0];
        const month = parts[1];
        const day = parts[2];
        setBirthDateDisplay(`${day}/${month}/${year}`);
      } else {
        setBirthDateDisplay('');
      }
    } else {
      setBirthDateDisplay('');
    }
  }, [birthDate]);

  const handleBirthDateChange = (val: string) => {
    const clean = val.replace(/\D/g, '').slice(0, 8);
    let formatted = clean;
    if (clean.length > 2) {
      formatted = clean.slice(0, 2) + '/' + clean.slice(2);
    }
    if (clean.length > 4) {
      formatted = clean.slice(0, 2) + '/' + clean.slice(2, 4) + '/' + clean.slice(4);
    }
    setBirthDateDisplay(formatted);

    if (clean.length === 8) {
      const day = clean.slice(0, 2);
      const month = clean.slice(2, 4);
      const year = clean.slice(4, 8);
      const isoDate = `${year}-${month}-${day}`;
      setBirthDate(isoDate);
      updateAutoQualification(isoDate, qualification, setQualification);
    } else {
      setBirthDate('');
    }
  };

  useEffect(() => {
    if (role === 'society') {
      setSurname('');
      setIsInternational(false);
      setIsCacciatore(false);
      setIsAmatore(false);
    }
  }, [role, setSurname, setIsInternational, setIsCacciatore, setIsAmatore]);

  useEffect(() => {
    if (currentUser?.role === 'society' && showUserForm && !editingUser) {
      setSociety(currentUser.society || '');
    }
  }, [currentUser, showUserForm, editingUser]);

  const handleUserAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const compressedBase64 = await compressImage(file, 200, 200, 0.7); // User avatars can be 200x200 max
        setUserAvatar(compressedBase64);
      } catch (err) {
        console.error('Failed to compress avatar image:', err);
        if (file.size > 2 * 1024 * 1024) { // 2MB limit
          setError(t('image_too_large_error'));
          return;
        }
        const reader = new FileReader();
        reader.onloadend = () => {
          setUserAvatar(reader.result as string);
        };
        reader.readAsDataURL(file);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (currentUser?.role === 'society' && editingUser) {
      return;
    }
    setError('');

    const isNonFitav = isCacciatore || isAmatore;
    if (role === 'user' && !isNonFitav) {
      const shooterCodeRegex = /^[A-Z]{3}\d{2}[A-Z]{2}\d{2}$/;
      if (shooterCode && !shooterCodeRegex.test(shooterCode)) {
        setError(t('shooter_code_format_desc'));
        return;
      }
    }

    let effectiveCategory = category;
    if (!isNonFitav && currentUser?.role === 'admin' && disciplineCategories.trim()) {
      const tokens = disciplineCategories.trim().split(/\s+/);
      const findTokenCat = (keys: string[]) => {
        for (const t of tokens) {
          const [d, c] = t.split(':');
          if (d && c && keys.includes(d.toUpperCase())) return c.trim().toUpperCase();
        }
        return '';
      };
      const rawCat = findTokenCat(['FO']) || findTokenCat(['PC']) || (tokens[0]?.split(':')[1] || '').trim().toUpperCase();
      if (rawCat) {
        if (rawCat === 'E' || rawCat.startsWith('ECC')) effectiveCategory = 'E';
        else if (rawCat.startsWith('1')) effectiveCategory = '1*';
        else if (rawCat.startsWith('2')) effectiveCategory = '2*';
        else if (rawCat.startsWith('3')) effectiveCategory = '3*';
      }
    }

    const endpoint = editingUser ? `/api/admin/users/${editingUser.id}` : '/api/admin/users';
    const method = editingUser ? 'PUT' : 'POST';
    const body = { 
      name, surname, email, role, category: effectiveCategory, qualification, society, shooter_code: shooterCode, 
      password: currentUser?.role === 'admin' ? (password || undefined) : undefined, avatar: userAvatar || undefined, birth_date: birthDate || undefined, 
      phone: phone || undefined,
      discipline_categories: isNonFitav ? undefined : (disciplineCategories || undefined),
      nationality, international_id: internationalId, original_club: originalClub,
      is_international: isNonFitav ? false : isInternational,
      is_cacciatore: isCacciatore,
      is_amatore: !isCacciatore && isAmatore,
      email_verified: isEmailVerified,
      shotgun_brand: shotgunBrand, shotgun_model: shotgunModel, cartridge_brand: cartridgeBrand, cartridge_model: cartridgeModel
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
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error || t('save_error_msg'));
      }
      
      if (editingUser) {
        const changesList: any[] = [];
        if (name !== (editingUser.name || '')) {
          changesList.push({ label: 'Nome', old: editingUser.name || 'Nessuno', new: name || 'Nessuno' });
        }
        if (surname !== (editingUser.surname || '')) {
          changesList.push({ label: 'Cognome', old: editingUser.surname || 'Nessuno', new: surname || 'Nessuno' });
        }
        if (email !== (editingUser.email || '')) {
          changesList.push({ label: 'Email', old: editingUser.email || 'Nessuna', new: email || 'Nessuna' });
        }
        if (role !== (editingUser.role || '')) {
          changesList.push({ label: 'Ruolo', old: editingUser.role || 'Nessuno', new: role || 'Nessuno' });
        }
        if (category !== (editingUser.category || '')) {
          changesList.push({ label: 'Categoria', old: editingUser.category || 'Nessuna', new: category || 'Nessuna' });
        }
        if (qualification !== (editingUser.qualification || '')) {
          changesList.push({ label: 'Qualifica', old: editingUser.qualification || 'Nessuna', new: qualification || 'Nessuna' });
        }
        if (society !== (editingUser.society || '')) {
          changesList.push({ label: 'Società', old: editingUser.society || 'Nessuna', new: society || 'Nessuna' });
        }
        if (shooterCode !== (editingUser.shooter_code || '')) {
          changesList.push({ label: 'Codice Tiratore', old: editingUser.shooter_code || 'Nessuno', new: shooterCode || 'Nessuno' });
        }
        if (phone !== (editingUser.phone || '')) {
          changesList.push({ label: 'Telefono', old: editingUser.phone || 'Nessuno', new: phone || 'Nessuno' });
        }
        if (birthDate !== (editingUser.birth_date || '')) {
          const oldFormatted = editingUser.birth_date ? new Date(editingUser.birth_date).toLocaleDateString() : 'Nessuna';
          const newFormatted = birthDate ? new Date(birthDate).toLocaleDateString() : 'Nessuna';
          changesList.push({ label: 'Data di Nascita', old: oldFormatted, new: newFormatted });
        }
        if (isCacciatore !== !!editingUser.is_cacciatore) {
          changesList.push({ label: 'Cacciatore', old: editingUser.is_cacciatore ? 'Sì' : 'No', new: isCacciatore ? 'Sì' : 'No' });
        }
        if (isAmatore !== !!editingUser.is_amatore) {
          changesList.push({ label: 'Amatore', old: editingUser.is_amatore ? 'Sì' : 'No', new: isAmatore ? 'Sì' : 'No' });
        }

        setSuccessPopupDetails({
          userName: `${name} ${surname}`.trim() || email,
          changes: changesList
        });
      } else {
        triggerToast(t('save_success_msg') || 'Utente creato con successo', 'success');
      }
      
      setEditingUser(null);
      setShowUserForm(false);
      setName(''); setSurname(''); setEmail(''); setPassword(''); setRole('user'); setCategory(''); setQualification(''); setSociety(''); setShooterCode(''); setUserAvatar(''); setBirthDate(''); setPhone('');
      setNationality(''); setInternationalId(''); setOriginalClub(''); setIsInternational(false); setIsCacciatore(false); setIsAmatore(false); setIsEmailVerified(false);
      fetchUsers();
      if (onUserUpdate && editingUser && editingUser.id === currentUser.id) {
        onUserUpdate({
          ...currentUser,
          name, surname, email, role, category, qualification, society, shooter_code: shooterCode, avatar: userAvatar, birth_date: birthDate, phone,
          email_verified: isEmailVerified
        });
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleToggleStatus = (id: number, currentStatus: string) => {
    const isPending = currentStatus === 'pending';
    const newStatus = isPending ? 'active' : (currentStatus === 'suspended' ? 'active' : 'suspended');
    const actionText = isPending ? 'Approva' : (newStatus === 'suspended' ? t('suspend') : t('reactivate'));
    const confirmTitle = isPending ? 'Approva Utente' : (newStatus === 'suspended' ? t('suspend_user') : t('reactivate_user'));
    const confirmMessage = isPending 
      ? 'Sei sicuro di voler approvare la registrazione di questo tiratore ed abilitare il suo accesso alla piattaforma?' 
      : (newStatus === 'suspended' ? t('suspend_user_confirm') : t('reactivate_user_confirm'));

    triggerConfirm(
      confirmTitle,
      confirmMessage,
      async () => {
        try {
          const res = await fetch(`/api/admin/users/${id}/status`, {
            method: 'PATCH',
            headers: { 
              'Authorization': `Bearer ${token}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ status: newStatus })
          });
          if (!res.ok) throw new Error(t('error_occurred'));
          fetchUsers();
        } catch (err: any) {
          setError(err.message);
        }
      },
      actionText,
      isPending ? 'primary' : (newStatus === 'suspended' ? 'danger' : 'primary')
    );
  };

  const handleDelete = (id: number) => {
    triggerConfirm(
      t('delete_user_title'),
      t('delete_user_confirm'),
      async () => {
        try {
          const userToDelete = users.find(u => u.id === id);
          const res = await fetch(`/api/admin/users/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (!res.ok) {
            const errData = await res.json().catch(() => null);
            throw new Error(errData?.error || t('error_occurred'));
          }
          fetchUsers();
          if (userToDelete?.role === 'society') {
            fetchSocieties();
          }
        } catch (err: any) {
          setError(err.message);
        }
      },
      t('delete'),
      'danger'
    );
  };

  const handleToggleSelectUser = useCallback((id: number) => {
    setSelectedUserIds(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  }, []);

  const handleBulkDelete = (targetIds?: number[]) => {
    const idsToDelete = targetIds || selectedUserIds;
    if (idsToDelete.length === 0) return;

    triggerConfirm(
      t('delete') + ` ${idsToDelete.length} ` + t('users_label'),
      `Sei sicuro di voler cancellare definitivamente questi ${idsToDelete.length} utenti? Questa azione è irreversibile.`,
      async () => {
        try {
          const res = await fetch('/api/admin/users/bulk-delete', {
            method: 'POST',
            headers: { 
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}` 
            },
            body: JSON.stringify({ ids: idsToDelete })
          });

          if (!res.ok) {
            const errData = await res.json().catch(() => null);
            throw new Error(errData?.error || "Errore durante l'eliminazione di massa degli utenti");
          }
          
          if (triggerToast) {
            triggerToast("Utenti eliminati con successo", "success");
          }
          setSelectedUserIds([]);
          fetchUsers();
          fetchSocieties();
        } catch (err: any) {
          setError(err.message);
        }
      },
      t('delete'),
      'danger'
    );
  };

  const handleDeleteAllFiltered = () => {
    const isCurrentSuperAdmin = isSuperAdminAccount(currentUser);
    const filteredUsersToDelete = sortedUsers.filter(
      u => !isSuperAdminAccount(u) && (isCurrentSuperAdmin || u.role !== 'admin')
    );
    if (filteredUsersToDelete.length === 0) return;

    const idsToDelete = filteredUsersToDelete.map(u => u.id);
    
    triggerConfirm(
      "Elimina Tutti i Filtrati",
      `Sei sicuro di voler cancellare definitivamente TUTTI i ${filteredUsersToDelete.length} tiratori attualmente corrispondenti ai filtri applicati? Questa operazione è irreversibile.`,
      async () => {
        try {
          const res = await fetch('/api/admin/users/bulk-delete', {
            method: 'POST',
            headers: { 
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}` 
            },
            body: JSON.stringify({ ids: idsToDelete })
          });

          if (!res.ok) throw new Error("Errore durante l'eliminazione degli utenti filtrati");
          
          if (triggerToast) {
            triggerToast("Tutti i tiratori filtrati sono stati eliminati", "success");
          }
          setSelectedUserIds([]);
          fetchUsers();
          fetchSocieties();
        } catch (err: any) {
          setError(err.message);
        }
      },
      t('delete'),
      'danger'
    );
  };

  const editUser = (user: any) => {
    setEditingUser(user);
    setName(user.name || '');
    setSurname(user.surname || '');
    setEmail(user.email || '');
    setRole(user.role || 'user');
    setCategory(user.category || '');
    setQualification(user.qualification || '');
    setSociety(user.society || '');
    setShooterCode(user.shooter_code || '');
    setUserAvatar(user.avatar || '');
    setBirthDate(user.birth_date || '');
    setPhone(user.phone || '');
    setNationality(user.nationality || '');
    setInternationalId(user.international_id || '');
    setOriginalClub(user.original_club || '');
    setIsInternational(!!user.is_international);
    setIsCacciatore(!!user.is_cacciatore);
    setIsAmatore(!!user.is_amatore);
    setIsEmailVerified(!!user.email_verified);
    setDisciplineCategories(user.discipline_categories || '');
    setShotgunBrand(user.shotgun_brand || '');
    setShotgunModel(user.shotgun_model || '');
    setCartridgeBrand(user.cartridge_brand || '');
    setCartridgeModel(user.cartridge_model || '');
    setPassword('');
    setShowUserForm(true);
  };

  const isUserIncomplete = useCallback((u: any): boolean => {
    if (!u || u.role === 'society' || u.is_cacciatore || u.is_amatore) return false;
    const soc = String(u.society || '').trim().toLowerCase();
    if (soc === 'cacciatori' || soc === 'amatori') return false;
    const code = String(u.shooter_code || '').trim();
    const cat = String(u.category || '').trim();
    const discCats = String(u.discipline_categories || '').trim();
    return !soc || !code || (!cat && !discCats);
  }, []);

  const sortedUsers = useMemo(() => {
    let sortableUsers = filterIncomplete ? users.filter(isUserIncomplete) : [...users];
    
    sortableUsers.sort((a, b) => {
      const getPriority = (u: any) => {
        if (u.status === 'pending' || u.claim_status === 'pending') return 0;
        if (u.status === 'active') return 1;
        if (u.status === 'preloaded') return 2;
        return 3;
      };
      const pa = getPriority(a);
      const pb = getPriority(b);
      if (pa !== pb) return pa - pb;

      if (a.is_logged_in && !b.is_logged_in) return -1;
      if (!a.is_logged_in && b.is_logged_in) return 1;
      
      if (userSortConfig !== null) {
        let aValue = a[userSortConfig.key] || '';
        let bValue = b[userSortConfig.key] || '';
        
        if (userSortConfig.key === 'name') {
           aValue = `${a.name} ${a.surname}`.toLowerCase();
           bValue = `${b.name} ${b.surname}`.toLowerCase();
        } else if (userSortConfig.key === 'category') {
           aValue = String(getUserCategory(a)).toLowerCase();
           bValue = String(getUserCategory(b)).toLowerCase();
        } else {
           aValue = String(aValue).toLowerCase();
           bValue = String(bValue).toLowerCase();
        }

        if (aValue < bValue) {
          return userSortConfig.direction === 'asc' ? -1 : 1;
        }
        if (aValue > bValue) {
          return userSortConfig.direction === 'asc' ? 1 : -1;
        }
      }
      return 0;
    });
    
    return sortableUsers;
  }, [users, userSortConfig, filterIncomplete, isUserIncomplete]);

  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const customTrackRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{ startX: number; startScrollLeft: number; trackWidth: number; thumbWidth: number } | null>(null);
  const [tableScrollMetrics, setTableScrollMetrics] = useState<{
    scrollWidth: number;
    clientWidth: number;
    scrollLeft: number;
  }>({ scrollWidth: 0, clientWidth: 0, scrollLeft: 0 });
  const [isDraggingThumb, setIsDraggingThumb] = useState(false);
  const [floatingBarRect, setFloatingBarRect] = useState<{ left: number; width: number; visible: boolean }>({
    left: 0,
    width: 0,
    visible: false,
  });

  const updateTableScrollMetrics = useCallback(() => {
    const el = tableScrollRef.current;
    if (!el) return;
    const sw = el.scrollWidth;
    const cw = el.clientWidth;
    const sl = el.scrollLeft;
    const overflow = sw > cw + 1;
    const isDesktop = window.innerWidth >= 1024;

    setTableScrollMetrics(prev => {
      if (prev.scrollWidth === sw && prev.clientWidth === cw && prev.scrollLeft === sl) {
        return prev;
      }
      return { scrollWidth: sw, clientWidth: cw, scrollLeft: sl };
    });

    const rect = el.getBoundingClientRect();
    const isVisible =
      isDesktop &&
      overflow &&
      rect.width > 0 &&
      rect.top < window.innerHeight - 80 &&
      rect.bottom > window.innerHeight + 2;

    setFloatingBarRect(prev => {
      if (
        Math.abs(prev.left - rect.left) < 0.5 &&
        Math.abs(prev.width - rect.width) < 0.5 &&
        prev.visible === isVisible
      ) {
        return prev;
      }
      return { left: rect.left, width: rect.width, visible: isVisible };
    });
  }, []);

  useEffect(() => {
    updateTableScrollMetrics();
    const el = tableScrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      updateTableScrollMetrics();
    });
    ro.observe(el);
    const tableEl = el.querySelector('table');
    if (tableEl) ro.observe(tableEl);
    window.addEventListener('resize', updateTableScrollMetrics);
    window.addEventListener('scroll', updateTableScrollMetrics, true);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateTableScrollMetrics);
      window.removeEventListener('scroll', updateTableScrollMetrics, true);
    };
  }, [updateTableScrollMetrics, sortedUsers.length, currentUser?.role, showUserForm, selectedUser]);

  const anyOverlayOpen = !!(
    showUserForm ||
    selectedUser ||
    showFitavImportModal ||
    showFitavSyncModal ||
    showScheduledModal ||
    categoryModalData ||
    validationRows ||
    importResults
  );
  const hasHorizontalOverflow = tableScrollMetrics.scrollWidth > tableScrollMetrics.clientWidth + 1;
  const showFloatingScrollbar = hasHorizontalOverflow && floatingBarRect.visible && !anyOverlayOpen;

  const maxTableScroll = Math.max(0, tableScrollMetrics.scrollWidth - tableScrollMetrics.clientWidth);
  const thumbWidthPct = hasHorizontalOverflow
    ? Math.max(14, Math.min(100, (tableScrollMetrics.clientWidth / tableScrollMetrics.scrollWidth) * 100))
    : 100;
  const thumbLeftPct = maxTableScroll > 0
    ? (tableScrollMetrics.scrollLeft / maxTableScroll) * (100 - thumbWidthPct)
    : 0;
  const canScrollLeft = tableScrollMetrics.scrollLeft > 1;
  const canScrollRight = tableScrollMetrics.scrollLeft < maxTableScroll - 1;

  const handleTableScroll = useCallback(() => {
    const el = tableScrollRef.current;
    if (!el) return;
    const sl = el.scrollLeft;
    setTableScrollMetrics(prev => (prev.scrollLeft === sl ? prev : { ...prev, scrollLeft: sl }));
  }, []);

  const handleTrackPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const tableEl = tableScrollRef.current;
    const trackEl = customTrackRef.current;
    if (!tableEl || !trackEl) return;
    const rect = trackEl.getBoundingClientRect();
    const maxScroll = Math.max(0, tableEl.scrollWidth - tableEl.clientWidth);
    if (maxScroll <= 0 || rect.width <= 0) return;
    const thumbPx = (Math.max(14, Math.min(100, (tableEl.clientWidth / tableEl.scrollWidth) * 100)) / 100) * rect.width;
    const clickOffset = e.clientX - rect.left - thumbPx / 2;
    const usableWidth = Math.max(1, rect.width - thumbPx);
    const ratio = Math.max(0, Math.min(1, clickOffset / usableWidth));
    tableEl.scrollTo({ left: ratio * maxScroll, behavior: 'smooth' });
  }, []);

  const handleThumbPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const tableEl = tableScrollRef.current;
    const trackEl = customTrackRef.current;
    if (!tableEl || !trackEl) return;
    const rect = trackEl.getBoundingClientRect();
    const thumbPx = (Math.max(14, Math.min(100, (tableEl.clientWidth / tableEl.scrollWidth) * 100)) / 100) * rect.width;
    dragStateRef.current = {
      startX: e.clientX,
      startScrollLeft: tableEl.scrollLeft,
      trackWidth: rect.width,
      thumbWidth: thumbPx,
    };
    setIsDraggingThumb(true);
  }, []);

  useEffect(() => {
    if (!isDraggingThumb) return;
    const handlePointerMove = (e: PointerEvent) => {
      const state = dragStateRef.current;
      const tableEl = tableScrollRef.current;
      if (!state || !tableEl) return;
      const maxScroll = Math.max(0, tableEl.scrollWidth - tableEl.clientWidth);
      const usableWidth = Math.max(1, state.trackWidth - state.thumbWidth);
      const deltaX = e.clientX - state.startX;
      const nextScroll = state.startScrollLeft + (deltaX / usableWidth) * maxScroll;
      tableEl.scrollLeft = Math.max(0, Math.min(maxScroll, nextScroll));
    };
    const handlePointerUp = () => {
      dragStateRef.current = null;
      setIsDraggingThumb(false);
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [isDraggingThumb]);

  const scrollTableHorizontally = useCallback((delta: number) => {
    const tableEl = tableScrollRef.current;
    if (!tableEl) return;
    tableEl.scrollBy({ left: delta, behavior: 'smooth' });
  }, []);

  const requestUserSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (userSortConfig && userSortConfig.key === key && userSortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setUserSortConfig({ key, direction });
  };

  const handleRetry = () => {
    setError('');
    fetchUsers();
  };

  const handleDownloadTemplate = () => {
    const template = [
      ['Nome', 'Cognome', 'Email', 'Ruolo (user/society/admin)', 'Categoria', 'Qualifica', 'Società', 'Codice Tiratore', 'Data di Nascita (YYYY-MM-DD)', 'Telefono', 'Discipline Categories'],
      ['Mario', 'Rossi', 'mario.rossi@example.com', 'user', '1*', 'Senior', 'TAV Roma', 'ABC12DE34', '1980-05-15', '3331234567', 'FO:3 SP:2 PC:1']
    ];
    const ws = XLSX.utils.aoa_to_sheet(template);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, t('template_label'));
    XLSX.writeFile(wb, 'template_utenti.xlsx');
  };

  const handleExportUsersExcel = () => {
    const exportData = users.map(u => ({
      Nome: u.name,
      Cognome: u.surname,
      Email: u.email,
      Ruolo: u.role,
      Categoria: u.category,
      Qualifica: u.qualification,
      Società: u.society,
      'Codice Tiratore': u.shooter_code,
      'Data di Nascita': u.birth_date,
      Telefono: u.phone,
      'Discipline Categories': u.discipline_categories,
      Stato: u.status
    }));
    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, t('users'));
    XLSX.writeFile(wb, 'utenti_clay_tracker.xlsx');
  };

  const parseExcelDate = (val: any): string | null => {
    if (!val) return null;
    // If it's already a JS Date object
    if (val instanceof Date) {
      if (isNaN(val.getTime())) return null;
      const yyyy = val.getFullYear();
      const mm = String(val.getMonth() + 1).padStart(2, '0');
      const dd = String(val.getDate()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    }
    // If it's a number (Excel date serial)
    if (typeof val === 'number') {
      const utcDate = new Date(Date.UTC(1899, 11, 30 + val));
      if (!isNaN(utcDate.getTime())) {
        return utcDate.toISOString().split('T')[0];
      }
    }
    // If it's a string, try parsing it
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (!trimmed) return null;
      
      // Check if it fits common European formats: DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
      const dmyRegex = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/;
      const dmyMatch = trimmed.match(dmyRegex);
      if (dmyMatch) {
        const day = parseInt(dmyMatch[1], 10);
        const month = parseInt(dmyMatch[2], 10) - 1; // 0-indexed in JS
        const year = parseInt(dmyMatch[3], 10);
        const customDate = new Date(year, month, day);
        if (!isNaN(customDate.getTime())) {
          const mm = String(month + 1).padStart(2, '0');
          const dd = String(day).padStart(2, '0');
          return `${year}-${mm}-${dd}`;
        }
      }
      
      // Generic fallback
      const parsed = new Date(trimmed);
      if (!isNaN(parsed.getTime())) {
        const yyyy = parsed.getFullYear();
        if (yyyy > 1900) {
          const mm = String(parsed.getMonth() + 1).padStart(2, '0');
          const dd = String(parsed.getDate()).padStart(2, '0');
          return `${yyyy}-${mm}-${dd}`;
        }
      }
    }
    return null;
  };

  const getProposedChanges = (v: any) => {
    if (!v.existing) return [];
    const fields = [
      { key: 'name', label: 'Nome' },
      { key: 'surname', label: 'Cognome' },
      { key: 'category', label: 'Categoria' },
      { key: 'qualification', label: 'Qualifica' },
      { key: 'society', label: 'Società' },
      { key: 'birth_date', label: 'Data di Nascita', isDate: true },
      { key: 'phone', label: 'Telefono' },
      { key: 'email', label: 'Email', customUserVal: v.decisionEmail },
    ];

    const diffs: { label: string; oldVal: string; newVal: string }[] = [];

    fields.forEach(f => {
      let oldVal = v.existing[f.key] || '';
      let newVal = f.customUserVal !== undefined ? (f.customUserVal || '') : (v.user[f.key] || '');

      if (f.isDate) {
        if (oldVal) {
          try { oldVal = new Date(oldVal).toISOString().split('T')[0]; } catch {}
        }
        if (newVal) {
          try { newVal = new Date(newVal).toISOString().split('T')[0]; } catch {}
        }
      }

      const cleanOld = String(oldVal).trim();
      const cleanNew = String(newVal).trim();

      if (cleanNew && cleanNew !== cleanOld) {
        diffs.push({
          label: f.label,
          oldVal: cleanOld || 'Nessuno/a',
          newVal: cleanNew
        });
      }
    });

    return diffs;
  };

  const handleImportUsersExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary', cellDates: true });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws);
        
        const importedUsers = data
          .filter((row: any) => (row['Codice Tiratore'] || row.shooter_code))
          .map((row: any) => ({
            name: row.Nome || row.name,
            surname: row.Cognome || row.surname,
            email: row.Email || row.email,
            role: row.Ruolo || row.role || 'user',
            category: row.Categoria || row.category,
            qualification: row.Qualifica || row.qualification,
            society: row.Società || row.society,
            shooter_code: row['Codice Tiratore'] || row.shooter_code,
            discipline_categories: row['Discipline Categories'] || row.discipline_categories,
            birth_date: parseExcelDate(row['Data di Nascita (YYYY-MM-DD)'] || row['Data di Nascita'] || row.birth_date || row.birthDate),
            phone: row.Telefono || row.phone
          }));

        setIsImporting(true);
        try {
          const res = await fetch('/api/admin/users/import/validate', {
            method: 'POST',
            headers: { 
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ users: importedUsers })
          });
          
          if (!res.ok) throw new Error(t('import_error_msg'));
          const validationData = await res.json();
          
          const rowsWithChoices = validationData.map((v: any) => {
            let initialAction: 'create' | 'update' = 'create';
            let initialEmail = v.user.email;
            
            if (v.state === 'update') {
              initialAction = 'update';
            } else if (v.state === 'conflict_omonimia') {
              initialAction = 'create';
              if (v.user.email) {
                initialEmail = v.user.email;
              } else {
                const cleanName = (v.user.name || 'user').toLowerCase().replace(/\s+/g, '');
                const cleanSurname = (v.user.surname || 'surname').toLowerCase().replace(/\s+/g, '');
                initialEmail = `${cleanName}.${cleanSurname}@gmail.com`;
              }
            }
            
            return {
              ...v,
              decisionAction: initialAction,
              decisionEmail: initialEmail
            };
          });
          
          setValidationRows(rowsWithChoices);
        } catch (err) {
          console.error('Error validating users:', err);
          setError(t('import_error_msg'));
          if (triggerToast) {
            triggerToast(t('import_error_msg'), 'error');
          }
        } finally {
          setIsImporting(false);
        }
      } catch (err) {
        console.error('Error reading Excel file:', err);
        setError(t('excel_read_error'));
      }
    };
    reader.readAsBinaryString(file);
    e.target.value = ''; // Reset input
  };

  const readFieldCaseInsensitive = (row: any, keys: string[]) => {
    if (!row || typeof row !== 'object') return undefined;
    const rowEntries = Object.entries(row);
    for (const candidate of keys) {
      if (row[candidate] !== undefined && row[candidate] !== null && String(row[candidate]).trim() !== '') {
        return row[candidate];
      }
      const lowerCand = candidate.toLowerCase();
      const found = rowEntries.find(([k]) => k.trim().toLowerCase() === lowerCand);
      if (found && found[1] !== undefined && found[1] !== null && String(found[1]).trim() !== '') {
        return found[1];
      }
    }
    return undefined;
  };

  const handleUpdateCategoriesFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    setIsCategoryParsing(true);
    setError('');

    try {
      let parsedRows: any[] = [];
      let detectedDiscipline = '';
      let docTitle = '';
      let suggestedEffectiveDate = '';

      const detectDisciplineFromTitle = (text: string): string => {
        const up = String(text || '').toUpperCase();
        if (!up) return '';
        if (up.includes('FOSSA OLIMPICA') || /\bFO\b/.test(up)) return 'FO';
        if (up.includes('FOSSA UNIVERSALE') || /\bFU\b/.test(up)) return 'FU';
        if (up.includes('TRAP 1') || up.includes('TRAP1') || /\bTR1\b/.test(up)) return 'TR1';
        if (up.includes('COMPAK') || /\bCK\b/.test(up)) return 'CK';
        if (up.includes('DOUBLE TRAP') || /\bDT\b/.test(up)) return 'DT';
        if (up.includes('ENGLISH SPORTING') || /\bES\b/.test(up)) return 'ES';
        if (up.includes('SPORTING') || /\bSP\b/.test(up)) return 'SP';
        if (up.includes('SKEET ISSF') || up.includes('SK ISSF') || up.includes('SK_ISSF')) return 'SK ISSF';
        if (up.includes('SKEET') || /\bSK\b/.test(up)) return 'SK';
        if (up.includes('ELICA') || /\bEL\b/.test(up)) return 'EL';
        if (up.includes('TIRO COMBINATO') || /\bTC\b/.test(up)) return 'TC';
        if (up.includes('PERCORSO CACCIA') || /\bPC\b/.test(up)) return 'PC';
        return '';
      };

      const isCodeHeaderAlias = (h: string) => {
        const norm = h.trim().toLowerCase().replace(/\s+/g, ' ');
        return [
          'codice tiratore',
          'cod. tiratore',
          'codice fitav',
          'shooter_code',
          'shootercode',
          'codice',
          'tessera',
        ].includes(norm);
      };

      const isSecondaryHeaderAlias = (h: string) => {
        const norm = h.trim().toLowerCase().replace(/\s+/g, ' ');
        return [
          'categoria',
          'category',
          'nuova categoria',
          'cat',
          'cat.',
          'discipline categories',
          'discipline_categories',
          'categorie discipline',
          'tiratore',
          'nominativo',
          'cognome',
          'nome',
          'surname',
          'name',
        ].includes(norm);
      };

      if (isPdf) {
        const pdfBase64: string = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const res = String(reader.result || '');
            const commaIdx = res.indexOf(',');
            resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
          };
          reader.onerror = () => reject(new Error('Errore durante la lettura del file PDF'));
          reader.readAsDataURL(file);
        });

        const parseRes = await fetch('/api/admin/users/parse-categories-pdf', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ pdfBase64 })
        });

        if (!parseRes.ok) {
          const errJson = await parseRes.json().catch(() => ({}));
          throw new Error(errJson.error || 'Errore durante la lettura del PDF FITAV');
        }

        const pdfData = await parseRes.json();
        parsedRows = Array.isArray(pdfData.rows) ? pdfData.rows : [];
        detectedDiscipline = pdfData.detectedDiscipline || '';
        docTitle = pdfData.title || '';
        suggestedEffectiveDate = pdfData.suggestedEffectiveDate || '';
      } else {
        const arrayBuf = await file.arrayBuffer();
        const wb = XLSX.read(arrayBuf, { type: 'array' });
        const nowRomeYear = parseInt(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date()).slice(0, 4), 10);

        for (const wsname of wb.SheetNames) {
          const ws = wb.Sheets[wsname];
          if (!ws) continue;

          const aoa = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' });
          if (!Array.isArray(aoa) || aoa.length === 0) continue;

          let headerRowIndex = -1;
          const maxScanRows = Math.min(aoa.length, 30);
          for (let r = 0; r < maxScanRows; r++) {
            const rowCells = Array.isArray(aoa[r]) ? aoa[r].map((c) => String(c ?? '').trim()) : [];
            const hasCodeCol = rowCells.some((c) => isCodeHeaderAlias(c));
            const hasSecondaryCol = rowCells.some((c) => isSecondaryHeaderAlias(c));
            if (hasCodeCol && hasSecondaryCol) {
              headerRowIndex = r;
              break;
            }
          }

          let data: any[] = [];
          let bannerText = '';

          if (headerRowIndex >= 0) {
            bannerText = aoa
              .slice(0, headerRowIndex)
              .map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '').trim()).filter(Boolean).join(' ') : ''))
              .filter(Boolean)
              .join(' — ');

            const headers = (aoa[headerRowIndex] || []).map((h, idx) => {
              const label = String(h ?? '').trim();
              return label || `__COL_${idx}`;
            });

            data = aoa.slice(headerRowIndex + 1).map((rowArr) => {
              const obj: Record<string, any> = {};
              headers.forEach((h, idx) => {
                obj[h] = Array.isArray(rowArr) ? (rowArr[idx] ?? '') : '';
              });
              return obj;
            });
          } else {
            data = XLSX.utils.sheet_to_json(ws, { defval: '' });
          }

          const candidateRows = data
            .map((row: any) => {
              const code = readFieldCaseInsensitive(row, ['Codice Tiratore', 'CODICE TIRATORE', 'Cod. Tiratore', 'Codice FITAV', 'shooter_code', 'shooterCode', 'Codice', 'Tessera']);
              const cat = readFieldCaseInsensitive(row, ['Categoria', 'CATEGORIA', 'category', 'Nuova Categoria', 'Cat', 'Cat.']);
              const discCats = readFieldCaseInsensitive(row, ['Discipline Categories', 'discipline_categories', 'Categorie Discipline']);
              const tiratore = readFieldCaseInsensitive(row, ['Tiratore', 'TIRATORE', 'Nominativo']);
              const surname = readFieldCaseInsensitive(row, ['Cognome', 'COGNOME', 'surname']);
              const name = readFieldCaseInsensitive(row, ['Nome', 'NOME', 'name']);
              const email = readFieldCaseInsensitive(row, ['Email', 'E-mail', 'email']);
              const society = readFieldCaseInsensitive(row, ['Società', 'Societa', 'society']);
              const qualification = readFieldCaseInsensitive(row, ['Qualifica', 'qualification']);

              if (!code) return null;
              const codeStr = String(code).trim();
              if (!codeStr || isCodeHeaderAlias(codeStr)) return null;

              return {
                shooter_code: codeStr,
                category: cat !== undefined ? String(cat).trim() : '',
                discipline_categories: discCats !== undefined ? String(discCats).trim() : '',
                tiratore: tiratore !== undefined ? String(tiratore).trim() : '',
                surname: surname !== undefined ? String(surname).trim() : '',
                name: name !== undefined ? String(name).trim() : '',
                email: email !== undefined ? String(email).trim() : '',
                society: society !== undefined ? String(society).trim() : '',
                qualification: qualification !== undefined ? String(qualification).trim() : '',
              };
            })
            .filter(Boolean);

          if (candidateRows.length > 0) {
            parsedRows = candidateRows;
            if (!docTitle && bannerText) docTitle = bannerText;
            if (!detectedDiscipline) {
              detectedDiscipline =
                detectDisciplineFromTitle(bannerText) ||
                detectDisciplineFromTitle(wsname) ||
                detectDisciplineFromTitle(file.name);
            }
            if (!suggestedEffectiveDate) {
              const yearSource = `${bannerText} ${wsname} ${file.name}`;
              const yearMatch = yearSource.match(/\b(20\d{2})\b/);
              if (yearMatch && parseInt(yearMatch[1], 10) > nowRomeYear) {
                suggestedEffectiveDate = `${yearMatch[1]}-01-01`;
              }
            }
            break;
          }
        }
      }

      if (parsedRows.length === 0) {
        if (triggerToast) {
          triggerToast(
            isPdf ? 'Nessun tiratore valido estratto dal PDF.' : 'Nessun dato valido trovato nel file Excel.',
            'error'
          );
        }
        return;
      }

      const validateRes = await fetch('/api/admin/users/update-categories/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ rows: parsedRows })
      });

      if (!validateRes.ok) {
        const errJson = await validateRes.json().catch(() => ({}));
        throw new Error(errJson.error || 'Errore durante la verifica dei tiratori nel database');
      }

      const validationPayload = await validateRes.json();
      const validatedItems = Array.isArray(validationPayload.items) ? validationPayload.items : [];

      const hasOnlyDiscCatsInExcel =
        !isPdf &&
        parsedRows.every((r) => !r.category && Boolean(r.discipline_categories));

      const initialScope: 'all' | 'specific' = detectedDiscipline
        ? 'specific'
        : hasOnlyDiscCatsInExcel
          ? 'all'
          : 'all';

      const nowYear = new Date().getFullYear();
      const todayIso = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date());
      if (!suggestedEffectiveDate) {
        const fileYearMatch = file.name.match(/\b(20\d{2})\b/);
        if (fileYearMatch && parseInt(fileYearMatch[1], 10) > nowYear) {
          suggestedEffectiveDate = `${fileYearMatch[1]}-01-01`;
        }
      }

      const defaultFutureDate = suggestedEffectiveDate || `${nowYear + 1}-01-01`;
      const autoSchedule = Boolean(suggestedEffectiveDate && suggestedEffectiveDate > todayIso);

      setCategoryFilterTab('all');
      setCategoryModalData({
        sourceType: isPdf ? 'pdf' : 'excel',
        fileName: file.name,
        title: docTitle,
        detectedDiscipline,
        activationMode: autoSchedule ? 'scheduled' : 'immediate',
        effectiveDate: defaultFutureDate,
        scope: initialScope,
        selectedDisciplines: detectedDiscipline ? [detectedDiscipline] : [],
        items: validatedItems,
      });
    } catch (err: any) {
      console.error('Error processing categories file:', err);
      const msg = err?.message || 'Errore durante l\'elaborazione del file categorie';
      setError(msg);
      if (triggerToast) triggerToast(msg, 'error');
    } finally {
      setIsCategoryParsing(false);
    }
  };

  const handleConfirmUpdateCategories = async () => {
    if (!categoryModalData || isImporting) return;

    if (categoryModalData.scope === 'specific' && categoryModalData.selectedDisciplines.length === 0) {
      if (triggerToast) triggerToast('Seleziona almeno una disciplina da aggiornare.', 'error');
      return;
    }

    const activeItems = categoryModalData.items.filter((i) => i.action === 'update' || i.action === 'create');
    if (activeItems.length === 0) {
      if (triggerToast) triggerToast('Nessuna modifica o creazione selezionata.', 'error');
      return;
    }

    if (categoryModalData.activationMode === 'scheduled') {
      const todayIso = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date());
      if (!categoryModalData.effectiveDate || categoryModalData.effectiveDate <= todayIso) {
        if (triggerToast) triggerToast('Seleziona una data futura per la programmazione.', 'error');
        return;
      }
    }

    setIsImporting(true);
    try {
      const payloadItems = categoryModalData.items.map((item) => ({
        action: item.action,
        status: item.status,
        existingUserId: item.existing?.id,
        shooter_code: item.row.shooter_code,
        category: item.row.category,
        discipline_categories: item.row.discipline_categories,
        name: item.row.name,
        surname: item.row.surname,
        email: item.row.email,
        society: item.row.society,
        qualification: item.row.qualification,
      }));

      const res = await fetch('/api/admin/users/update-categories', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          scope: categoryModalData.scope,
          selectedDisciplines: categoryModalData.selectedDisciplines,
          effectiveDate: categoryModalData.activationMode === 'scheduled' ? categoryModalData.effectiveDate : null,
          sourceLabel: categoryModalData.title || categoryModalData.fileName,
          items: payloadItems
        })
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Errore durante l'aggiornamento delle categorie");
      }
      const results = await res.json();

      setCategoryModalData(null);
      fetchUsers();
      fetchScheduledCategories();
      if (triggerToast) {
        if (results.scheduled > 0) {
          triggerToast(
            `Programmati ${results.scheduled} aggiornamenti dal ${formatDateIt(results.effectiveDate)}${results.created ? `, ${results.created} nuovi tiratori creati` : ''}.`,
            results.errors > 0 ? 'error' : 'success'
          );
        } else {
          triggerToast(
            `Completato: ${results.updated} aggiornati, ${results.created || 0} creati, ${results.missing || 0} ignorati, ${results.errors || 0} errori.`,
            results.errors > 0 ? 'error' : 'success'
          );
        }
      }
    } catch (err: any) {
      const msg = err?.message || "Errore durante l'aggiornamento";
      setError(msg);
      if (triggerToast) triggerToast(msg, 'error');
    } finally {
      setIsImporting(false);
    }
  };

  const handleRunFitavLookup = async (params: { userIds?: number[]; shooters?: any[]; onlyIncomplete?: boolean }) => {
    if (!token || currentUser?.role !== 'admin') return;
    setIsFitavSearching(true);
    setError('');
    try {
      const res = await fetch('/api/admin/users/fitav-lookup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(params)
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Errore durante la ricerca su FITAV');
      }
      const data = await res.json();
      const items = Array.isArray(data.items) ? data.items : [];
      if (items.length === 0) {
        if (triggerToast) triggerToast('Nessun risultato trovato su FITAV.', 'info');
        return;
      }
      setFitavLookupResults(items);
    } catch (err: any) {
      const msg = err?.message || 'Errore durante la ricerca su FITAV';
      setError(msg);
      if (triggerToast) triggerToast(msg, 'error');
    } finally {
      setIsFitavSearching(false);
    }
  };

  const handleApplyFitavResults = async () => {
    if (!fitavLookupResults) return;
    const toApply = fitavLookupResults.filter((item) => item.apply);
    if (toApply.length === 0) {
      if (triggerToast) triggerToast('Nessun tiratore selezionato per il salvataggio.', 'error');
      return;
    }

    // Separate unsaved new form shooter (userId === null) vs existing DB users
    const dbUpdates = toApply.filter((item) => item.userId !== null && item.userId !== undefined);
    const formItem = toApply.find((item) => item.userId === null || item.userId === undefined);

    setIsFitavApplying(true);
    try {
      if (dbUpdates.length > 0) {
        const res = await fetch('/api/admin/users/fitav-apply', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            updates: dbUpdates.map((item) => ({
              userId: item.userId,
              shooter_code: item.proposed?.shooter_code || '',
              society: item.proposed?.society || '',
              birth_date: item.proposed?.birth_date || '',
              discipline_categories: item.proposed?.discipline_categories || '',
              category: item.proposed?.category || '',
              qualification: item.proposed?.qualification || '',
            }))
          })
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || 'Errore durante il salvataggio dei dati FITAV');
        }
        const payload = await res.json();
        await fetchUsers();

        // Sync open edit form or detail modal if applicable
        if (editingUser) {
          const matched = dbUpdates.find((x) => x.userId === editingUser.id);
          if (matched) {
            if (matched.proposed?.shooter_code && !shooterCode.trim()) setShooterCode(matched.proposed.shooter_code);
            if (matched.proposed?.society) setSociety(matched.proposed.society);
            if (matched.proposed?.birth_date) setBirthDate(matched.proposed.birth_date);
            if (matched.proposed?.discipline_categories) setDisciplineCategories(matched.proposed.discipline_categories);
            if (matched.proposed?.category) setCategory(matched.proposed.category);
            if (matched.proposed?.qualification) setQualification(matched.proposed.qualification);
          }
        }
        if (selectedUser) {
          const matched = dbUpdates.find((x) => x.userId === selectedUser.id);
          if (matched) {
            setSelectedUser((prev: any) => prev ? {
              ...prev,
              shooter_code: matched.proposed?.shooter_code || prev.shooter_code,
              society: matched.proposed?.society || prev.society,
              birth_date: matched.proposed?.birth_date || prev.birth_date,
              discipline_categories: matched.proposed?.discipline_categories || prev.discipline_categories,
              category: matched.proposed?.category || prev.category,
              qualification: matched.proposed?.qualification || prev.qualification,
            } : prev);
          }
        }

        if (triggerToast) {
          triggerToast(`Aggiornati ${payload.updated || dbUpdates.length} tiratori con i dati FITAV verificati.`, 'success');
        }
      }

      if (formItem && showUserForm) {
        const nextCode = shooterCode.trim() || formItem.proposed?.shooter_code || '';
        if (formItem.proposed?.shooter_code && !shooterCode.trim()) setShooterCode(formItem.proposed.shooter_code);
        if (formItem.proposed?.society) setSociety(formItem.proposed.society);
        if (formItem.proposed?.birth_date) setBirthDate(formItem.proposed.birth_date);
        if (formItem.proposed?.discipline_categories) setDisciplineCategories(formItem.proposed.discipline_categories);
        if (formItem.proposed?.category) setCategory(formItem.proposed.category);
        if (formItem.proposed?.qualification) setQualification(formItem.proposed.qualification);
        if (!email.trim() && (name.trim() || surname.trim())) {
          const cleanN = (name || 'tiratore').toLowerCase().replace(/[^a-z0-9]/g, '') || 'tiratore';
          const cleanS = (surname || nextCode || 'fitav').toLowerCase().replace(/[^a-z0-9]/g, '') || 'fitav';
          setEmail(`${cleanN}.${cleanS}@gmail.com`);
        }
        if (!password.trim() && nextCode && !editingUser) {
          setPassword(nextCode.toUpperCase());
        }
        if (triggerToast) triggerToast('Dati FITAV inseriti nel modulo. Premi Salva per confermare.', 'success');
      }

      setFitavLookupResults(null);
    } catch (err: any) {
      const msg = err?.message || 'Errore durante il salvataggio';
      setError(msg);
      if (triggerToast) triggerToast(msg, 'error');
    } finally {
      setIsFitavApplying(false);
    }
  };

  const normalizeFitavRegionLocal = (raw: string | null | undefined) => {
    return String(raw || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toUpperCase();
  };

  useEffect(() => {
    if (!showFitavImportModal) {
      setShowFitavRegionDropdown(false);
      setShowFitavSocietyDropdown(false);
      return;
    }
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (fitavRegionDropdownRef.current && !fitavRegionDropdownRef.current.contains(target)) {
        setShowFitavRegionDropdown(false);
      }
      if (fitavSocietyDropdownRef.current && !fitavSocietyDropdownRef.current.contains(target)) {
        setShowFitavSocietyDropdown(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowFitavRegionDropdown(false);
        setShowFitavSocietyDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showFitavImportModal]);

  const loadFitavSocieties = async (forceRefresh = false) => {
    if (!token || currentUser?.role !== 'admin') return;
    if (!forceRefresh && fitavSocietiesList.length > 0 && fitavRegionsList.length > 0) return;
    setFitavSocietiesLoading(true);
    try {
      const res = await fetch(`/api/admin/users/fitav-societies${forceRefresh ? '?refresh=1' : ''}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        const nextSocieties = Array.isArray(data.societies) ? data.societies : [];
        setFitavSocietiesList(nextSocieties);
        if (Array.isArray(data.regions) && data.regions.length > 0) {
          setFitavRegionsList(data.regions);
        } else {
          const regionAgg = new Map<string, { name: string; societyCount: number; shooterCount: number }>();
          for (const s of nextSocieties) {
            const rName = String(s.region || '').trim();
            if (!rName) continue;
            const key = normalizeFitavRegionLocal(rName);
            const cur = regionAgg.get(key);
            if (cur) {
              cur.societyCount += 1;
              cur.shooterCount += Number(s.shooterCount || 0);
            } else {
              regionAgg.set(key, { name: rName, societyCount: 1, shooterCount: Number(s.shooterCount || 0) });
            }
          }
          setFitavRegionsList(Array.from(regionAgg.values()).sort((a, b) => a.name.localeCompare(b.name, 'it')));
        }
      }
    } catch {
      // ignore background list failure; user can still search by text
    } finally {
      setFitavSocietiesLoading(false);
    }
  };

  const fitavSocietyDropdownOptions = useMemo(() => {
    const normSelectedRegion = normalizeFitavRegionLocal(fitavDirectoryRegion);
    const rawTerm = fitavDirectorySocietyInput.trim().toLowerCase();
    // If input matches exact selected format "NAME (CODE)", show full region/list when opened
    const parenMatch = fitavDirectorySocietyInput.trim().match(/^(.+?)\s*\(([A-Z0-9]{3,8})\)$/i);
    const effectiveTerm = parenMatch ? '' : rawTerm;

    const results: Array<{
      key: string;
      source: 'app' | 'fitav';
      name: string;
      code: string;
      region: string;
      city: string;
      province: string;
      shooterCount?: number;
      value: string;
    }> = [];
    const seenCodes = new Set<string>();

    const fitavByCode = new Map(fitavSocietiesList.map((s) => [s.code.toUpperCase(), s]));

    for (const s of societies as any[]) {
      const code = String(s.code || '').trim().toUpperCase();
      const matchedFitav = code ? fitavByCode.get(code) : undefined;
      const socRegion = String(s.region || matchedFitav?.region || '').trim();
      if (normSelectedRegion && normalizeFitavRegionLocal(socRegion) !== normSelectedRegion) continue;
      const haystack = `${s.name || ''} ${code} ${s.city || ''} ${socRegion}`.toLowerCase();
      if (effectiveTerm && !haystack.includes(effectiveTerm)) continue;
      if (code) seenCodes.add(code);
      results.push({
        key: `app-${s.id || s.name}`,
        source: 'app',
        name: String(s.name || '').trim(),
        code,
        region: socRegion,
        city: String(s.city || matchedFitav?.city || '').trim(),
        province: String(matchedFitav?.province || '').trim(),
        shooterCount: matchedFitav?.shooterCount,
        value: code ? `${s.name} (${code})` : s.name,
      });
    }

    for (const s of fitavSocietiesList) {
      const code = s.code.toUpperCase();
      if (seenCodes.has(code)) continue;
      if (normSelectedRegion && normalizeFitavRegionLocal(s.region) !== normSelectedRegion) continue;
      const haystack = `${s.name} ${s.code} ${s.city} ${s.province} ${s.region}`.toLowerCase();
      if (effectiveTerm && !haystack.includes(effectiveTerm)) continue;
      results.push({
        key: `fitav-${s.code}`,
        source: 'fitav',
        name: s.name,
        code: s.code,
        region: s.region,
        city: s.city,
        province: s.province,
        shooterCount: s.shooterCount,
        value: `${s.name} (${s.code})`,
      });
    }

    return {
      items: results.slice(0, 80),
      totalCount: results.length,
    };
  }, [societies, fitavSocietiesList, fitavDirectoryRegion, fitavDirectorySocietyInput]);

  const parseFitavSocietyFilter = (rawInput: string): { societyCode: string; societyName: string } => {
    const clean = String(rawInput || '').trim();
    if (!clean) return { societyCode: '', societyName: '' };
    const parenMatch = clean.match(/\(([A-Z0-9]{3,8})\)\s*(?:—.*)?$/i);
    if (parenMatch) {
      return { societyCode: parenMatch[1].toUpperCase(), societyName: '' };
    }
    const exactCode = fitavSocietiesList.find((s) => s.code.toUpperCase() === clean.toUpperCase());
    if (exactCode) {
      return { societyCode: exactCode.code, societyName: '' };
    }
    return { societyCode: '', societyName: clean };
  };

  const getSocietyDisplayLabel = (socName?: string | null) => {
    const cleanName = String(socName || '').trim();
    if (fitavLockedSociety?.name) {
      return `${fitavLockedSociety.name} (${fitavLockedSociety.code})`;
    }
    if (!cleanName) return '';
    const found = (societies as any[]).find(
      (s: any) => String(s.name || '').trim().toUpperCase() === cleanName.toUpperCase()
    );
    if (found?.code) return `${found.name || cleanName} (${String(found.code).trim().toUpperCase()})`;
    return cleanName;
  };

  const handleSyncSingleFitavCategories = async () => {
    if (!editingUser?.id || !token) return;
    setIsSyncingSingleFitavCats(true);
    try {
      const res = await fetch(`/api/admin/users/${editingUser.id}/fitav-sync-categories`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ forceRefresh: false }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || 'Errore durante l\'aggiornamento delle categorie da FITAV');
      }
      if (payload.protected) {
        if (triggerToast) triggerToast(payload.message || 'Cambio categoria programmato attivo: categorie protette.', 'info');
      } else if (payload.updated) {
        setDisciplineCategories(payload.discipline_categories || '');
        if (payload.category) setCategory(payload.category);
        setEditingUser((prev: any) =>
          prev
            ? {
                ...prev,
                discipline_categories: payload.discipline_categories || prev.discipline_categories,
                category: payload.category || prev.category,
              }
            : prev
        );
        fetchUsers();
        if (triggerToast) triggerToast(payload.message || 'Discipline Categories aggiornate dalla Banca Dati FITAV.', 'success');
      } else {
        if (triggerToast) triggerToast(payload.message || 'Le categorie sono già allineate alla Banca Dati FITAV.', 'info');
      }
    } catch (err: any) {
      if (triggerToast) triggerToast(err?.message || 'Errore durante il collegamento alla Banca Dati FITAV', 'error');
    } finally {
      setIsSyncingSingleFitavCats(false);
    }
  };

  const runFitavDirectorySearch = async (opts?: {
    query?: string;
    region?: string;
    societyInput?: string;
    showUnchanged?: boolean;
    forceRefresh?: boolean;
    append?: boolean;
    offset?: number;
  }) => {
    const isSocietyUser = currentUser?.role === 'society';
    const isAppend = Boolean(opts?.append);
    const nextOffset = isAppend ? (opts?.offset ?? fitavDirectoryItems.length) : 0;
    const nextQuery = opts?.query !== undefined ? opts.query : fitavDirectoryQuery;
    const nextRegion = isSocietyUser ? '' : (opts?.region !== undefined ? opts.region : fitavDirectoryRegion);
    const nextSocInput = isSocietyUser ? '' : (opts?.societyInput !== undefined ? opts.societyInput : fitavDirectorySocietyInput);
    const nextShowUnchanged = opts?.showUnchanged !== undefined ? opts.showUnchanged : fitavDirectoryShowUnchanged;
    const { societyCode, societyName } = isSocietyUser ? { societyCode: '', societyName: '' } : parseFitavSocietyFilter(nextSocInput);

    if (!isSocietyUser && !nextQuery.trim() && !nextRegion.trim() && !societyCode && !societyName) {
      setFitavDirectoryError('Inserisci un nome, cognome, codice tiratore oppure scegli una regione o una società.');
      return;
    }

    setShowFitavRegionDropdown(false);
    setShowFitavSocietyDropdown(false);
    if (isAppend) {
      setFitavDirectoryLoadingMore(true);
    } else {
      setFitavDirectoryLoading(true);
      setFitavDirectoryResultTab('all');
    }
    setFitavDirectoryError(null);
    try {
      const res = await fetch('/api/admin/users/fitav-search-directory', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          query: nextQuery.trim(),
          region: nextRegion.trim(),
          societyCode,
          societyName,
          showUnchanged: nextShowUnchanged,
          limit: 150,
          offset: nextOffset,
          forceRefresh: Boolean(opts?.forceRefresh),
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || 'Errore durante la consultazione della Banca Dati FITAV');
      }
      if (payload.lockedSociety) {
        setFitavLockedSociety(payload.lockedSociety);
        setFitavDirectorySocietyInput(`${payload.lockedSociety.name} (${payload.lockedSociety.code})`);
      }
      const incoming = Array.isArray(payload.items) ? payload.items : [];
      if (isAppend) {
        setFitavDirectoryItems((prev) => {
          const seen = new Set(prev.map((it) => String(it.shooter_code || '').toUpperCase()).filter(Boolean));
          const merged = [...prev];
          for (const it of incoming) {
            const code = String(it.shooter_code || '').toUpperCase();
            if (code && seen.has(code)) continue;
            if (code) seen.add(code);
            merged.push(it);
          }
          return merged;
        });
      } else {
        setFitavDirectoryItems(incoming);
      }
      const totalNew = Number(payload.totalNew ?? payload.totalMissing ?? 0);
      const totalUpdates = Number(payload.totalUpdates ?? 0);
      const totalUnchanged = Number(payload.totalUnchanged ?? 0);
      const totalFiltered = Number(payload.totalFiltered ?? (totalNew + totalUpdates + (nextShowUnchanged ? totalUnchanged : 0)));
      const hasMore = Boolean(payload.hasMore ?? payload.truncated);
      setFitavDirectoryMeta({
        totalMatches: Number(payload.totalMatches || 0),
        totalFiltered,
        totalMissing: totalNew,
        totalNew,
        totalUpdates,
        totalUnchanged,
        hasMore,
        truncated: hasMore,
        totalFitavRecords: Number(payload.totalFitavRecords || 0),
      });
    } catch (err: any) {
      setFitavDirectoryError(err?.message || 'Errore durante la ricerca nella Banca Dati FITAV');
      if (!isAppend) {
        setFitavDirectoryItems([]);
        setFitavDirectoryMeta(null);
      }
    } finally {
      if (isAppend) {
        setFitavDirectoryLoadingMore(false);
      } else {
        setFitavDirectoryLoading(false);
      }
    }
  };

  const openFitavImportModal = (prefill?: {
    query?: string;
    region?: string;
    societyInput?: string;
    showUnchanged?: boolean;
    autoSearch?: boolean;
  }) => {
    const isSocietyUser = currentUser?.role === 'society';
    if (isSocietyUser && !canFitavImport) return;
    const nextQuery = prefill?.query ?? '';
    const nextRegion = isSocietyUser ? '' : (prefill?.region ?? '');
    const nextSociety = isSocietyUser ? getSocietyDisplayLabel(currentUser?.society) : (prefill?.societyInput ?? '');
    const nextShowUnchanged = prefill?.showUnchanged ?? false;
    setFitavDirectoryQuery(nextQuery);
    setFitavDirectoryRegion(nextRegion);
    setFitavDirectorySocietyInput(nextSociety);
    setFitavDirectoryShowUnchanged(nextShowUnchanged);
    setFitavDirectoryResultTab('all');
    if (!isSocietyUser) setFitavLockedSociety(null);
    setFitavDirectoryError(null);
    setFitavDirectoryItems([]);
    setFitavDirectoryMeta(null);
    setShowFitavRegionDropdown(false);
    setShowFitavSocietyDropdown(false);
    setShowFitavImportModal(true);
    if (!isSocietyUser) {
      loadFitavSocieties(false);
    }
    if (isSocietyUser || (prefill?.autoSearch && (nextQuery.trim() || nextRegion.trim() || nextSociety.trim()))) {
      runFitavDirectorySearch({
        query: nextQuery,
        region: nextRegion,
        societyInput: nextSociety,
        showUnchanged: nextShowUnchanged,
      });
    }
  };

  const handleCreateFromFitavDirectory = async () => {
    const toSync = fitavDirectoryItems.filter(
      (item) => item.selected && (item.status === 'new' || item.status === 'update')
    );
    if (toSync.length === 0) {
      if (triggerToast) triggerToast('Seleziona almeno un tiratore nuovo o da aggiornare.', 'error');
      return;
    }

    setFitavDirectoryCreating(true);
    setFitavDirectoryError(null);
    setFitavDirectoryProgress({ done: 0, total: toSync.length });
    try {
      const result = await sendFitavShootersInBatches(toSync, setFitavDirectoryProgress);

      if (result.processed > 0 || result.ok) {
        await fetchUsers();
        if (currentUser?.role === 'admin') fetchFitavSyncReport();
      }

      if (!result.ok) {
        const savedParts: string[] = [];
        if (result.created > 0) savedParts.push(`${result.created} nuovi aggiunti`);
        if (result.updated > 0) savedParts.push(`${result.updated} aggiornati`);
        const msg = result.processed > 0
          ? `Sincronizzazione interrotta dopo ${result.processed} di ${result.total} tiratori${savedParts.length > 0 ? ` (${savedParts.join(', ')} salvati)` : ''}: ${result.errorMessage}`
          : result.errorMessage;
        setFitavDirectoryError(msg);
        if (triggerToast) triggerToast(msg, 'error');
        return;
      }

      setShowFitavImportModal(false);
      if (triggerToast) {
        const parts: string[] = [];
        if (result.created > 0) parts.push(`${result.created} nuovi aggiunti`);
        if (result.updated > 0) parts.push(`${result.updated} aggiornati`);
        if (result.protectedCategories > 0) parts.push(`${result.protectedCategories} con cambio programmato protetto`);
        if (result.skipped > 0) parts.push(`${result.skipped} ignorati`);
        const msg = parts.length > 0
          ? `Sincronizzazione FITAV completata: ${parts.join(', ')}.`
          : 'Nessuna modifica applicata.';
        triggerToast(msg, (result.created > 0 || result.updated > 0) ? 'success' : 'info');
      }
    } catch (err: any) {
      const msg = err?.message || 'Errore durante la sincronizzazione con FITAV';
      setFitavDirectoryError(msg);
      if (triggerToast) triggerToast(msg, 'error');
    } finally {
      setFitavDirectoryCreating(false);
      setFitavDirectoryProgress(null);
    }
  };

  const handleSaveImportedUsers = async () => {
    if (!validationRows) return;
    
    setIsImporting(true);
    try {
      const finalUsersPayload = validationRows.map((v: any) => ({
        action: v.decisionAction,
        existingUserId: v.decisionAction === 'update' ? v.existing?.id : undefined,
        data: {
          ...v.user,
          email: v.decisionEmail
        }
      }));

      const res = await fetch('/api/admin/users/import', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ users: finalUsersPayload })
      });
      
      if (!res.ok) throw new Error(t('import_error_msg'));
      
      const results = await res.json();
      fetchUsers();
      setValidationRows(null);
      setImportResults(results);
      if (triggerToast) {
        triggerToast(
          t('import_completed')
            .replace('{{created}}', String(results.created))
            .replace('{{updated}}', String(results.updated))
            .replace('{{errors}}', String(results.errors)), 
          results.errors > 0 ? 'error' : 'success'
        );
      }
    } catch (err) {
      console.error('Error saving imported users:', err);
      setError(t('import_error_msg'));
      if (triggerToast) {
        triggerToast(t('import_error_msg'), 'error');
      }
    } finally {
      setIsImporting(false);
    }
  };

  const updateAutoQualification = (date: string, currentQual: string, setter: (val: string) => void) => {
    if (!date) return;
    const birthYear = new Date(date).getFullYear();
    if (isNaN(birthYear)) return;
    const currentYear = new Date().getFullYear();
    const age = currentYear - birthYear;

    if (age <= 20) setter('JUN');
    else if (age >= 21 && age <= 55) setter('MAN');
    else if (age >= 56 && age <= 65) setter('SEN');
    else if (age >= 66 && age <= 72) setter('VET');
    else if (age > 72) setter('MAS');
    else if (['JUN', 'SEN', 'VET', 'MAS', 'MAN'].includes(currentQual)) setter('');
  };

  const SHOTGUN_BRANDS = [
    'Benelli', 'Beretta', 'Browning', 'Caesar Guerini', 'Fabarm', 'Franchi',
    'Krieghoff', 'Marocchi', 'Perazzi', 'Rizzini', 'Sabatti', 'Zoli', 'Altro'
  ];

  const CARTRIDGE_BRANDS = [
    'Baschieri & Pellagri', 'Bornaghi', 'Cheddite', 'Clever', 'Fiocchi',
    'Nobel Sport', 'RC', 'Trust', 'Winchester', 'Altro'
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2 sm:gap-4">
            <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-orange-500/15 text-orange-500 flex items-center justify-center text-lg shrink-0">
                <i className="fas fa-users-cog"></i>
              </div>
              <span>{currentUser?.role === 'society' ? t('shooter_management') : (currentUser?.role === 'admin' ? t('user_management_label') : t('users'))}</span>
              {(loading || backgroundLoading) && <i className="fas fa-circle-notch fa-spin text-orange-500 text-xs ml-1"></i>}
            </h2>
            <span className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest whitespace-nowrap bg-[#ffffff] dark:bg-neutral-900 px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-800">
              {totalUsers} {totalUsers === 1 ? t('user') : t('users')}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 shrink-0 min-w-0">
            {currentUser?.role !== 'society' && (
              <button 
                onClick={() => setShowFilters(!showFilters)}
                className={`w-10 h-10 sm:w-auto sm:px-3 sm:py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center sm:gap-2 border shrink-0 ${
                  showFilters || hasActiveFilters 
                    ? 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/30 shadow-[0_0_15px_rgba(249,115,22,0.1)]' 
                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                }`}
              >
                <i className={`fas fa-sliders-h ${showFilters ? 'rotate-180 text-orange-500' : ''} transition-transform`}></i>
                <span className="hidden sm:inline">{t('filters_label')}</span>
                {hasActiveFilters && !showFilters && (
                  <span className="w-1.5 h-1.5 rounded-full bg-orange-500 ml-1"></span>
                )}
              </button>
            )}

            <div className="flex items-center gap-2 shrink-0 max-w-full min-w-0">
              <select
                value={usersPerPage}
                onChange={(e) => {
                  setUsersPerPage(Number(e.target.value));
                  setUsersPage(1);
                }}
                className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg py-1.5 px-2 text-[10px] font-black text-neutral-600 dark:text-neutral-400 uppercase focus:outline-none focus:border-orange-500/50 max-w-full"
              >
                <option value={25}>{t('entries_per_page').replace('{{count}}', '25')}</option>
                <option value={50}>{t('entries_per_page').replace('{{count}}', '50')}</option>
                <option value={100}>{t('entries_per_page').replace('{{count}}', '100')}</option>
              </select>
            </div>
          </div>
        </div>

        {currentUser?.role === 'admin' && !showUserForm && (
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800/60">
            <button 
              onClick={handleDownloadTemplate}
              className="w-11 h-11 sm:w-auto sm:px-3 sm:py-2 rounded-xl text-[10px] font-black uppercase transition-all flex items-center justify-center sm:gap-2 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-[#ffffff] border border-neutral-200 dark:border-neutral-700 shrink-0"
              title={t('download_template')}
            >
              <i className="fas fa-file-download text-lg sm:text-xs"></i>
              <span className="hidden sm:inline">{t('template_label')}</span>
            </button>
            <button 
              onClick={handleExportUsersExcel}
              className="w-11 h-11 sm:w-auto sm:px-3 sm:py-2 rounded-xl text-[10px] font-black uppercase transition-all flex items-center justify-center sm:gap-2 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-[#ffffff] border border-neutral-200 dark:border-neutral-700 shrink-0"
              title={t('export_excel')}
            >
              <i className="fas fa-file-excel text-lg sm:text-xs"></i>
              <span className="hidden sm:inline">{t('export')}</span>
            </button>
            <label className="w-11 h-11 sm:w-auto sm:px-3 sm:py-2 rounded-xl text-[10px] font-black uppercase transition-all flex items-center justify-center sm:gap-2 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-[#ffffff] border border-neutral-200 dark:border-neutral-700 cursor-pointer shrink-0">
              <i className="fas fa-file-import text-lg sm:text-xs"></i>
              <span className="hidden sm:inline">{t('import')}</span>
              <input type="file" accept=".xlsx, .xls" onChange={handleImportUsersExcel} className="hidden" />
            </label>
            <label
              className={`w-11 h-11 sm:w-auto sm:px-3 sm:py-2 rounded-xl text-[10px] font-black uppercase transition-all flex items-center justify-center sm:gap-2 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-[#ffffff] border border-neutral-200 dark:border-neutral-700 cursor-pointer shrink-0 ${isCategoryParsing ? 'opacity-60 pointer-events-none' : ''}`}
              title="Carica PDF ufficiale FITAV o Excel per aggiornare le categorie"
            >
              <i className={`fas ${isCategoryParsing ? 'fa-circle-notch fa-spin text-orange-500' : 'fa-edit'} text-lg sm:text-xs`}></i>
              <span className="hidden sm:inline">Aggiorna Categorie</span>
              <input type="file" accept=".xlsx,.xls,.pdf,application/pdf" onChange={handleUpdateCategoriesFile} className="hidden" />
            </label>
            <button
              type="button"
              onClick={() =>
                openFitavImportModal({
                  query: userSearchTerm.trim(),
                  societyInput: userFilterSociety || '',
                  showUnchanged: false,
                  autoSearch: Boolean(userFilterSociety || userSearchTerm.trim()),
                })
              }
              className="w-11 h-11 sm:w-auto sm:px-3 sm:py-2 rounded-xl text-[10px] font-black uppercase transition-all flex items-center justify-center sm:gap-2 bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 hover:bg-cyan-500/20 border border-cyan-500/30 shrink-0 cursor-pointer"
              title="Cerca, importa e allinea i tiratori dalla Banca Dati ufficiale FITAV"
            >
              <i className="fas fa-cloud-download-alt text-lg sm:text-xs"></i>
              <span className="hidden sm:inline">Importa da FITAV</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowFitavSyncModal(true);
                setFitavSyncError(null);
                setFitavSyncTab('all');
                setFitavSyncSearch('');
                fetchFitavSyncReport();
              }}
              className={`w-11 h-11 sm:w-auto sm:px-3 sm:py-2 rounded-xl text-[10px] font-black uppercase transition-all flex items-center justify-center sm:gap-1.5 border shrink-0 cursor-pointer relative ${
                Number(fitavSyncReport?.total_pending || 0) > 0
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 border-amber-500/40'
                  : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700 border-neutral-200 dark:border-neutral-700'
              }`}
              title="Controllo settimanale automatico e allineamento rapido con la Banca Dati FITAV"
            >
              <i className={`fas ${fitavSyncRunning ? 'fa-circle-notch fa-spin text-cyan-500' : 'fa-clipboard-check'} text-lg sm:text-xs`}></i>
              <span className="hidden sm:inline">Allineamento FITAV</span>
              {Number(fitavSyncReport?.total_pending || 0) > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-neutral-950 text-[9px] font-black leading-none">
                  {fitavSyncReport.total_pending}
                </span>
              )}
            </button>
            {scheduledCategoriesList.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  fetchScheduledCategories();
                  setShowScheduledModal(true);
                }}
                className="w-11 h-11 sm:w-auto sm:px-3 sm:py-2 rounded-xl text-[10px] font-black uppercase transition-all flex items-center justify-center sm:gap-1.5 bg-amber-500/15 text-amber-700 dark:text-amber-400 hover:bg-amber-500/25 border border-amber-500/30 shrink-0 cursor-pointer relative"
                title="Visualizza o annulla i cambi categoria programmati"
              >
                <i className="fas fa-clock text-lg sm:text-xs"></i>
                <span className="hidden sm:inline">Programmate</span>
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-neutral-950 text-[9px] font-black leading-none">
                  {scheduledCategoriesList.length}
                </span>
              </button>
            )}
          </div>
        )}
        {currentUser?.role === 'society' && !showUserForm && canFitavImport && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800/60">
            <span className="text-[11px] text-neutral-600 dark:text-neutral-400">
              Per aggiungere o aggiornare tiratori tesserati FITAV della tua società usa la Banca Dati ufficiale.
            </span>
            <button
              type="button"
              onClick={() =>
                openFitavImportModal({
                  query: userSearchTerm.trim(),
                  showUnchanged: false,
                  autoSearch: true,
                })
              }
              className="px-3.5 py-2 rounded-xl text-[10px] font-black uppercase transition-all flex items-center justify-center gap-2 bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 hover:bg-cyan-500/20 border border-cyan-500/30 shrink-0 cursor-pointer"
              title="Importa o aggiorna i tiratori della tua società dalla Banca Dati ufficiale FITAV"
            >
              <i className="fas fa-cloud-download-alt text-xs"></i>
              <span>Importa da FITAV</span>
            </button>
          </div>
        )}
      </div>

      {/* Always-visible Status Filter Tabs & Pending Requests Indicator */}
      {!showUserForm && (
        <div className="mb-4 space-y-2.5">
          {Number(userStatusCounts?.pending_requests || 0) > 0 && userFilterStatus !== 'pending_requests' && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 text-xs">
              <div className="flex items-center gap-2.5 text-cyan-800 dark:text-cyan-200 font-bold">
                <span className="w-2.5 h-2.5 rounded-full bg-cyan-500 animate-pulse shrink-0"></span>
                <span>
                  Ci sono <strong className="text-neutral-900 dark:text-[#ffffff]">{userStatusCounts?.pending_requests}</strong>{' '}
                  {userStatusCounts?.pending_requests === 1 ? 'richiesta in attesa' : 'richieste in attesa'} (nuove registrazioni o attivazioni profilo FITAV).
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setUserFilterStatus('pending_requests');
                  setUsersPage(1);
                }}
                className="px-3.5 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-[#ffffff] text-[10px] font-black uppercase tracking-wider shrink-0 cursor-pointer self-start sm:self-center"
              >
                Mostra richieste
              </button>
            </div>
          )}

          {currentUser?.role !== 'society' && userLegacyMigration?.running && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/35 text-xs">
              <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200 font-bold">
                <i className="fas fa-sync-alt fa-spin text-amber-600 dark:text-amber-400"></i>
                <span>
                  Allineamento in corso dei vecchi account con password = codice tiratore:{' '}
                  <strong>{userLegacyMigration.scanned}</strong> su <strong>{userLegacyMigration.total}</strong> verificati
                  {userLegacyMigration.migrated > 0 ? ` (${userLegacyMigration.migrated} spostati in Pre-caricati)` : ''}.
                </span>
              </div>
              <button
                type="button"
                onClick={() => fetchUsers()}
                className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-[#ffffff] text-[10px] font-black uppercase tracking-wider shrink-0 cursor-pointer self-start sm:self-center"
              >
                Aggiorna conteggi
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {[
              {
                key: '',
                label: 'Tutti',
                count: userStatusCounts?.total,
                activeCls: 'bg-neutral-900 text-[#ffffff] border-neutral-900 dark:bg-neutral-800 dark:text-[#ffffff] dark:border-neutral-600',
                idleCls: 'bg-[#ffffff] text-neutral-700 border-neutral-200 hover:text-neutral-900 dark:bg-neutral-900/70 dark:text-neutral-300 dark:border-neutral-800 dark:hover:text-[#ffffff]',
                badgeCls: (isActive: boolean) => isActive
                  ? 'bg-neutral-700 text-[#ffffff]'
                  : 'bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200',
              },
              {
                key: 'pending_requests',
                label: 'Richieste in attesa',
                count: userStatusCounts?.pending_requests,
                activeCls: 'bg-cyan-500/15 text-cyan-800 border-cyan-500/50 dark:text-cyan-200',
                idleCls: 'bg-[#ffffff] text-neutral-700 border-neutral-200 hover:text-cyan-700 dark:bg-neutral-900/70 dark:text-neutral-300 dark:border-neutral-800 dark:hover:text-cyan-300',
                badgeCls: (isActive: boolean, count?: number) => Number(count || 0) > 0
                  ? 'bg-cyan-600 text-[#ffffff]'
                  : isActive
                    ? 'bg-cyan-700 text-[#ffffff]'
                    : 'bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-300',
              },
              {
                key: 'active',
                label: 'Attivi',
                count: userStatusCounts?.active,
                activeCls: 'bg-emerald-500/15 text-emerald-800 border-emerald-500/50 dark:text-emerald-200',
                idleCls: 'bg-[#ffffff] text-neutral-700 border-neutral-200 hover:text-emerald-700 dark:bg-neutral-900/70 dark:text-neutral-300 dark:border-neutral-800 dark:hover:text-emerald-300',
                badgeCls: (isActive: boolean) => isActive
                  ? 'bg-emerald-600 text-[#ffffff]'
                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-200',
              },
              {
                key: 'preloaded',
                label: 'Pre-caricati',
                count: userStatusCounts?.preloaded,
                activeCls: 'bg-neutral-700 text-[#ffffff] border-neutral-700',
                idleCls: 'bg-[#ffffff] text-neutral-700 border-neutral-200 hover:text-neutral-900 dark:bg-neutral-900/70 dark:text-neutral-300 dark:border-neutral-800 dark:hover:text-[#ffffff]',
                badgeCls: (isActive: boolean) => isActive
                  ? 'bg-neutral-900 text-[#ffffff]'
                  : 'bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200',
              },
              {
                key: 'suspended',
                label: 'Sospesi',
                count: userStatusCounts?.suspended,
                activeCls: 'bg-red-500/15 text-red-800 border-red-500/50 dark:text-red-200',
                idleCls: 'bg-[#ffffff] text-neutral-700 border-neutral-200 hover:text-red-700 dark:bg-neutral-900/70 dark:text-neutral-300 dark:border-neutral-800 dark:hover:text-red-300',
                badgeCls: (isActive: boolean) => isActive
                  ? 'bg-red-600 text-[#ffffff]'
                  : 'bg-red-500/15 text-red-700 dark:text-red-200',
              },
            ].filter((tab) => !(currentUser?.role === 'society' && tab.key === 'preloaded')).map((tab) => {
              const isActive = userFilterStatus === tab.key;
              return (
                <button
                  key={tab.key || 'all'}
                  type="button"
                  onClick={() => {
                    setUserFilterStatus(tab.key);
                    setUsersPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-xl border text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer ${
                    isActive ? tab.activeCls : tab.idleCls
                  }`}
                >
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && (
                    <span className={`px-1.5 py-0.5 rounded-md text-[9px] font-black leading-none tabular-nums ${tab.badgeCls(isActive, tab.count)}`}>
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {(showFilters || currentUser?.role === 'society') && !showUserForm && (
        <div className="mt-4 p-3 sm:p-5 bg-[#ffffff] dark:bg-neutral-900 rounded-xl sm:rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm animate-in slide-in-from-top-4 duration-300 mb-4 sm:mb-6">
          <div className={`grid grid-cols-1 ${currentUser?.role === 'admin' ? 'md:grid-cols-3' : 'md:grid-cols-2'} gap-6`}>
            {currentUser?.role === 'admin' && (
              <div className="space-y-2">
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest flex items-center gap-2 ml-1">
                  <i className="fas fa-user-tag text-orange-500"></i>
                  {t('filter_role')}
                </label>
                <select
                  value={filterRole}
                  onChange={(e) => {
                    setFilterRole(e.target.value);
                    setUsersPage(1);
                  }}
                  className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 text-neutral-900 dark:text-[#ffffff] text-xs rounded-xl px-4 py-3 focus:border-orange-500 transition-colors appearance-none cursor-pointer font-bold"
                >
                  <option value="">{t('all_roles')}</option>
                  <option value="user">{t('shooter_role')}</option>
                  <option value="society">{t('society_role')}</option>
                  <option value="admin">{t('admin_role')}</option>
                </select>
              </div>
            )}

              <div className="space-y-2">
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest flex items-center gap-2 ml-1">
                  <i className="fas fa-search text-orange-500"></i>
                  {t('search_user_placeholder')}
                </label>
                <UserSearchInput 
                  placeholder={t('search_shooter_input_placeholder')} 
                  value={userSearchTerm}
                  onChange={(val) => {
                    setUserSearchTerm(val);
                    setUsersPage(1);
                  }}
                />
                {(currentUser?.role === 'admin' || (currentUser?.role === 'society' && canFitavImport)) && userSearchTerm.trim().length >= 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      openFitavImportModal({
                        query: userSearchTerm.trim(),
                        showUnchanged: true,
                        autoSearch: true,
                      })
                    }
                    className="text-[10px] font-black uppercase text-cyan-600 dark:text-cyan-400 hover:text-cyan-500 flex items-center gap-1.5 cursor-pointer ml-1 pt-0.5"
                  >
                    <i className="fas fa-globe"></i>
                    <span>Non trovato o da aggiornare? Cerca &quot;{userSearchTerm.trim()}&quot; su FITAV</span>
                  </button>
                )}
              </div>

              {currentUser?.role === 'admin' && (
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest flex items-center gap-2 ml-1">
                    <i className="fas fa-building text-orange-500"></i>
                    {t('society')}
                  </label>
                  <SocietySearch 
                    value={userFilterSociety}
                    onChange={(val) => {
                      setUserFilterSociety(val);
                      setUsersPage(1);
                    }}
                    societies={societies}
                    placeholder={t('select_dot')}
                  />
                </div>
              )}

              {currentUser?.role === 'admin' && (
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest flex items-center gap-2 ml-1">
                    <i className="fas fa-exclamation-triangle text-amber-500"></i>
                    Filtro Stato Dati
                  </label>
                  <label className="flex items-center gap-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 text-neutral-900 dark:text-[#ffffff] text-xs rounded-xl px-4 py-3 cursor-pointer hover:border-amber-500/50 transition-colors">
                    <input
                      type="checkbox"
                      checked={filterIncomplete}
                      onChange={(e) => {
                        setFilterIncomplete(e.target.checked);
                        setUsersPage(1);
                      }}
                      className="w-4 h-4 rounded bg-[#ffffff] dark:bg-neutral-950 border-neutral-300 dark:border-neutral-700 text-amber-500 focus:ring-0 focus:ring-offset-0 cursor-pointer"
                    />
                    <span className="font-bold">Profili incompleti (Senza Società o Dati)</span>
                  </label>
                </div>
              )}

              <div className="flex items-end justify-end pt-2">
                <button 
                  onClick={() => {
                    setUserSearchTerm('');
                    setFilterRole('');
                    setUserFilterSociety('');
                    setFilterIncomplete(false);
                    setUserFilterStatus('');
                    setUsersPage(1);
                  }}
                  className="text-[10px] font-black text-orange-500 uppercase tracking-widest hover:text-orange-400 transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <i className="fas fa-undo-alt"></i>
                  {t('reset_filters')}
                </button>
              </div>
          </div>
        </div>
      )}

      {error && (
        <div className="bg-red-500/10 text-red-700 dark:text-red-400 p-3 rounded-xl text-sm mb-4 border border-red-500/30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <i className="fas fa-exclamation-circle"></i>
            <span>{error}</span>
          </div>
          <button 
            onClick={handleRetry}
            className="px-3 py-1 bg-red-600 text-[#ffffff] rounded-lg text-xs font-black uppercase hover:bg-red-500 transition-colors shrink-0"
          >
            Riprova
          </button>
        </div>
      )}

      {isCategoryParsing && createPortal(
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[9990] flex items-center justify-center p-4">
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-8 max-w-sm w-full text-center shadow-2xl space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center">
              <i className="fas fa-circle-notch fa-spin text-2xl text-orange-500"></i>
            </div>
            <div>
              <h4 className="text-base font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight">Analisi File Categorie</h4>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
                Estrazione dei tiratori e verifica dei codici nell&apos;archivio in corso...
              </p>
            </div>
          </div>
        </div>,
        document.body
      )}

      {categoryModalData && createPortal((() => {
        const items = categoryModalData.items || [];
        const foundItems = items.filter((i: any) => i.status === 'found');
        const missingItems = items.filter((i: any) => i.status === 'missing');
        const invalidItems = items.filter((i: any) => i.status === 'invalid' || i.status === 'unauthorized');
        const toUpdateCount = items.filter((i: any) => i.action === 'update').length;
        const toCreateCount = items.filter((i: any) => i.action === 'create').length;
        const missingIgnoredCount = missingItems.filter((i: any) => i.action !== 'create').length;

        const q = categorySearchQuery.trim().toLowerCase();
        const filteredItems = items.filter((item: any) => {
          const tabMatch =
            categoryFilterTab === 'all' ||
            (categoryFilterTab === 'found' && item.status === 'found') ||
            (categoryFilterTab === 'missing' && item.status === 'missing') ||
            (categoryFilterTab === 'invalid' && (item.status === 'invalid' || item.status === 'unauthorized'));
          if (!tabMatch) return false;
          if (!q) return true;
          const haystack = [
            item.row?.shooter_code,
            item.row?.name,
            item.row?.surname,
            item.existing?.name,
            item.existing?.surname,
            item.row?.category,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return haystack.includes(q);
        });

        const toggleDisciplineSelection = (code: string) => {
          setCategoryModalData((prev) => {
            if (!prev) return prev;
            const exists = prev.selectedDisciplines.includes(code);
            const next = exists
              ? prev.selectedDisciplines.filter((d) => d !== code)
              : [...prev.selectedDisciplines, code];
            return { ...prev, selectedDisciplines: next };
          });
        };

        const setMissingBulkAction = (action: 'create' | 'ignore') => {
          setCategoryModalData((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              items: prev.items.map((item) =>
                item.status === 'missing' ? { ...item, action } : item
              ),
            };
          });
        };

        return (
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[9980] flex items-center justify-center p-2 sm:p-4">
            <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 shadow-2xl relative">
              {/* Header */}
              <div className="bg-neutral-50 dark:bg-neutral-950/60 border-b border-neutral-200 dark:border-neutral-800 p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg sm:text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-2">
                      <i className={`fas ${categoryModalData.sourceType === 'pdf' ? 'fa-file-pdf text-red-500' : 'fa-file-excel text-emerald-500'}`}></i>
                      Verifica Aggiornamento Categorie
                    </h3>
                    {categoryModalData.detectedDiscipline && (
                      <span className="px-2.5 py-0.5 rounded-lg bg-orange-500/15 border border-orange-500/30 text-orange-600 dark:text-orange-400 text-[10px] font-black uppercase">
                        Disciplina rilevata: {categoryModalData.detectedDiscipline}
                      </span>
                    )}
                    {categoryModalData.activationMode === 'scheduled' && categoryModalData.effectiveDate && (
                      <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[10px] font-black uppercase flex items-center gap-1">
                        <i className="fas fa-clock"></i> Attiva dal {formatDateIt(categoryModalData.effectiveDate)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 truncate">
                    {categoryModalData.title || categoryModalData.fileName} — controlla i tiratori abbinati per codice, le discipline e la data di decorrenza.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-[11px] text-neutral-700 dark:text-neutral-300 font-bold px-3 py-1.5 rounded-xl">
                    {items.length} righe nel file
                  </span>
                  <button
                    type="button"
                    onClick={() => setCategoryModalData(null)}
                    className="w-9 h-9 rounded-xl bg-neutral-200 dark:bg-neutral-800 hover:bg-red-600 hover:text-[#ffffff] text-neutral-600 dark:text-neutral-400 transition-all flex items-center justify-center cursor-pointer"
                  >
                    <i className="fas fa-times"></i>
                  </button>
                </div>
              </div>

              {/* Discipline Scope & Effective Date Configurator */}
              <div className="bg-neutral-50/70 dark:bg-neutral-900/70 border-b border-neutral-200 dark:border-neutral-800 p-4 space-y-3 shrink-0 max-h-[42vh] overflow-y-auto custom-scrollbar">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-[11px] font-black text-neutral-700 dark:text-neutral-300 uppercase tracking-wider flex items-center gap-2">
                    <i className="fas fa-crosshairs text-orange-500"></i>
                    Ambito di applicazione categorie
                  </span>
                  {!categoryModalData.detectedDiscipline && (
                    <span className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
                      <i className="fas fa-info-circle mr-1"></i>
                      Disciplina non rilevata nel file: verifica la scelta sotto prima di confermare.
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setCategoryModalData((prev) => prev ? { ...prev, scope: 'all' } : prev)}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                      categoryModalData.scope === 'all'
                        ? 'border-orange-500 bg-orange-500/10 text-neutral-900 dark:text-[#ffffff]'
                        : 'border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-950/60 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'
                    }`}
                  >
                    <span className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${categoryModalData.scope === 'all' ? 'border-orange-500' : 'border-neutral-400 dark:border-neutral-600'}`}>
                      {categoryModalData.scope === 'all' && <span className="w-2 h-2 rounded-full bg-orange-500"></span>}
                    </span>
                    <div>
                      <div className="text-xs font-black uppercase tracking-wide">Tutte le discipline</div>
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                        Aggiorna tutte le discipline del tiratore e la categoria principale.
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCategoryModalData((prev) => prev ? { ...prev, scope: 'specific' } : prev)}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                      categoryModalData.scope === 'specific'
                        ? 'border-orange-500 bg-orange-500/10 text-neutral-900 dark:text-[#ffffff]'
                        : 'border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-950/60 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'
                    }`}
                  >
                    <span className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${categoryModalData.scope === 'specific' ? 'border-orange-500' : 'border-neutral-400 dark:border-neutral-600'}`}>
                      {categoryModalData.scope === 'specific' && <span className="w-2 h-2 rounded-full bg-orange-500"></span>}
                    </span>
                    <div>
                      <div className="text-xs font-black uppercase tracking-wide">Seleziona discipline specifiche</div>
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                        Aggiorna solo le discipline spuntate mantenendo invariate le altre.
                      </p>
                    </div>
                  </button>
                </div>

                {categoryModalData.scope === 'specific' && (
                  <div className="bg-[#ffffff] dark:bg-neutral-950/80 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                        Discipline selezionate ({categoryModalData.selectedDisciplines.length})
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setCategoryModalData((prev) =>
                              prev
                                ? { ...prev, selectedDisciplines: CATEGORY_DISCIPLINE_OPTIONS.map((d) => d.code) }
                                : prev
                            )
                          }
                          className="text-[10px] font-bold text-orange-600 dark:text-orange-400 hover:text-orange-500 uppercase cursor-pointer"
                        >
                          Seleziona tutte
                        </button>
                        <span className="text-neutral-300 dark:text-neutral-700">|</span>
                        <button
                          type="button"
                          onClick={() =>
                            setCategoryModalData((prev) =>
                              prev ? { ...prev, selectedDisciplines: [] } : prev
                            )
                          }
                          className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200 uppercase cursor-pointer"
                        >
                          Deseleziona
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {CATEGORY_DISCIPLINE_OPTIONS.map((d) => {
                        const isSelected = categoryModalData.selectedDisciplines.includes(d.code);
                        const isDetected = categoryModalData.detectedDiscipline === d.code;
                        return (
                          <button
                            key={d.code}
                            type="button"
                            onClick={() => toggleDisciplineSelection(d.code)}
                            title={d.label}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black uppercase border transition-all cursor-pointer flex items-center gap-1.5 ${
                              isSelected
                                ? 'bg-orange-600 text-[#ffffff] border-orange-500 shadow-sm'
                                : 'bg-neutral-50 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                            }`}
                          >
                            <i className={`fas ${isSelected ? 'fa-check-square' : 'fa-square'} text-[10px]`}></i>
                            <span>{d.code}</span>
                            {isDetected && (
                              <span className={`text-[9px] px-1.5 py-0.5 rounded font-black ${isSelected ? 'bg-black/25 text-[#ffffff]' : 'bg-orange-500/15 text-orange-600 dark:text-orange-400'}`}>PDF</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    {categoryModalData.selectedDisciplines.length === 0 && (
                      <p className="text-[11px] text-red-600 dark:text-red-400 font-semibold">
                        Seleziona almeno una disciplina per procedere con l&apos;aggiornamento.
                      </p>
                    )}
                  </div>
                )}

                {missingItems.length > 0 && (
                  <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-start sm:items-center gap-2 text-xs text-amber-800 dark:text-amber-200">
                      <i className="fas fa-exclamation-triangle text-amber-600 dark:text-amber-400 mt-0.5 sm:mt-0"></i>
                      <span>
                        <strong>{missingItems.length} tiratori</strong> del file non esistono in archivio ({toCreateCount} da creare, {missingIgnoredCount} ignorati). Scegli se crearli come nuovi utenti.
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setMissingBulkAction('ignore')}
                        className="px-2.5 py-1.5 rounded-lg bg-[#ffffff] dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-[10px] font-black text-neutral-700 dark:text-neutral-300 uppercase cursor-pointer"
                      >
                        Ignora tutti
                      </button>
                      <button
                        type="button"
                        onClick={() => setMissingBulkAction('create')}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[10px] font-black text-[#ffffff] uppercase cursor-pointer"
                      >
                        Crea tutti i mancanti
                      </button>
                    </div>
                  </div>
                )}

                {/* Effective Date / Scheduling Configurator */}
                <div className="bg-[#ffffff] dark:bg-neutral-950/75 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-neutral-700 dark:text-neutral-300 uppercase tracking-wider flex items-center gap-2">
                      <i className="fas fa-calendar-alt text-amber-500"></i>
                      Decorrenza aggiornamento categorie
                    </span>
                    <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
                      Le gare già registrate mantengono sempre la categoria dell&apos;anno della gara.
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCategoryModalData((prev) => prev ? { ...prev, activationMode: 'immediate' } : prev)}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                        categoryModalData.activationMode === 'immediate'
                          ? 'border-orange-500 bg-orange-500/10 text-neutral-900 dark:text-[#ffffff]'
                          : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/60 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'
                      }`}
                    >
                      <span className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${categoryModalData.activationMode === 'immediate' ? 'border-orange-500' : 'border-neutral-400 dark:border-neutral-600'}`}>
                        {categoryModalData.activationMode === 'immediate' && <span className="w-2 h-2 rounded-full bg-orange-500"></span>}
                      </span>
                      <div>
                        <div className="text-xs font-black uppercase tracking-wide">Applica subito</div>
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                          Aggiorna immediatamente i profili dei tiratori.
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCategoryModalData((prev) => prev ? { ...prev, activationMode: 'scheduled' } : prev)}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                        categoryModalData.activationMode === 'scheduled'
                          ? 'border-amber-500 bg-amber-500/10 text-neutral-900 dark:text-[#ffffff]'
                          : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/60 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'
                      }`}
                    >
                      <span className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${categoryModalData.activationMode === 'scheduled' ? 'border-amber-500' : 'border-neutral-400 dark:border-neutral-600'}`}>
                        {categoryModalData.activationMode === 'scheduled' && <span className="w-2 h-2 rounded-full bg-amber-500"></span>}
                      </span>
                      <div>
                        <div className="text-xs font-black uppercase tracking-wide">Programma da una data</div>
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                          Attivazione automatica dalla data scelta (es. 01/01/2027).
                        </p>
                      </div>
                    </button>
                  </div>

                  {categoryModalData.activationMode === 'scheduled' && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
                      <div className="flex items-center gap-2 shrink-0">
                        <label className="text-[10px] font-black text-amber-700 dark:text-amber-300 uppercase tracking-wider">
                          Attiva dal:
                        </label>
                        <input
                          type="date"
                          value={categoryModalData.effectiveDate}
                          onChange={(e) =>
                            setCategoryModalData((prev) => prev ? { ...prev, effectiveDate: e.target.value } : prev)
                          }
                          className="bg-neutral-50 dark:bg-neutral-900 border border-amber-500/40 rounded-lg px-2.5 py-1.5 text-xs font-bold text-neutral-900 dark:text-[#ffffff] focus:outline-none focus:border-amber-400"
                        />
                      </div>
                      <p className="text-[11px] text-amber-700 dark:text-amber-200/80 leading-snug">
                        Fino al giorno precedente restano attive le categorie attuali; eventuali nuovi tiratori creati vengono registrati subito.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Filter Tabs & Search */}
              <div className="bg-neutral-50 dark:bg-neutral-900/40 border-b border-neutral-200 dark:border-neutral-800 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                <div className="flex gap-2 overflow-x-auto pb-1 sm:pb-0">
                  <button
                    type="button"
                    onClick={() => setCategoryFilterTab('all')}
                    className={`px-3 py-1.5 rounded-xl border text-[11px] font-black uppercase transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                      categoryFilterTab === 'all'
                        ? 'border-neutral-900 dark:border-neutral-700 bg-neutral-900 dark:bg-neutral-800 text-[#ffffff]'
                        : 'border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-950/60 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                    }`}
                  >
                    <span>Tutti</span>
                    <span className="px-1.5 py-0.5 rounded bg-black/15 dark:bg-neutral-950 text-[10px]">{items.length}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCategoryFilterTab('found')}
                    className={`px-3 py-1.5 rounded-xl border text-[11px] font-black uppercase transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                      categoryFilterTab === 'found'
                        ? 'border-blue-500/50 bg-blue-500/15 text-blue-700 dark:text-blue-200'
                        : 'border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-950/60 text-neutral-600 dark:text-neutral-400 hover:text-blue-600 dark:hover:text-blue-300'
                    }`}
                  >
                    <span>Trovati</span>
                    <span className="px-1.5 py-0.5 rounded bg-black/10 dark:bg-neutral-950 text-[10px]">{foundItems.length}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCategoryFilterTab('missing')}
                    className={`px-3 py-1.5 rounded-xl border text-[11px] font-black uppercase transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                      categoryFilterTab === 'missing'
                        ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : 'border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-950/60 text-neutral-600 dark:text-neutral-400 hover:text-amber-600 dark:hover:text-amber-300'
                    }`}
                  >
                    <span>Non Trovati</span>
                    <span className="px-1.5 py-0.5 rounded bg-black/10 dark:bg-neutral-950 text-[10px]">{missingItems.length}</span>
                  </button>
                  {invalidItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCategoryFilterTab('invalid')}
                      className={`px-3 py-1.5 rounded-xl border text-[11px] font-black uppercase transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                        categoryFilterTab === 'invalid'
                          ? 'border-red-500/50 bg-red-500/15 text-red-700 dark:text-red-300'
                          : 'border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-950/60 text-neutral-600 dark:text-neutral-400 hover:text-red-600 dark:hover:text-red-300'
                      }`}
                    >
                      <span>Errori</span>
                      <span className="px-1.5 py-0.5 rounded bg-black/10 dark:bg-neutral-950 text-[10px]">{invalidItems.length}</span>
                    </button>
                  )}
                </div>

                <div className="relative sm:w-64">
                  <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 text-xs"></i>
                  <input
                    type="text"
                    value={categorySearchQuery}
                    onChange={(e) => setCategorySearchQuery(e.target.value)}
                    placeholder="Cerca codice, cognome o nome..."
                    className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl py-1.5 pl-8 pr-3 text-xs text-neutral-900 dark:text-[#ffffff] focus:outline-none focus:border-orange-500/60"
                  />
                </div>
              </div>

              {/* Scrollable List */}
              <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-3">
                {filteredItems.length === 0 ? (
                  <div className="text-center py-10 text-xs text-neutral-500 dark:text-neutral-400">
                    Nessun tiratore corrisponde ai filtri selezionati.
                  </div>
                ) : (
                  filteredItems.map((item: any) => {
                    const realIdx = items.findIndex((x: any) => x.index === item.index);
                    const isFound = item.status === 'found';
                    const isMissing = item.status === 'missing';
                    const isInvalid = item.status === 'invalid' || item.status === 'unauthorized';

                    const updateItemAt = (patch: any) => {
                      setCategoryModalData((prev) => {
                        if (!prev) return prev;
                        const nextItems = [...prev.items];
                        nextItems[realIdx] = { ...nextItems[realIdx], ...patch };
                        return { ...prev, items: nextItems };
                      });
                    };

                    const updateRowAt = (rowPatch: any) => {
                      setCategoryModalData((prev) => {
                        if (!prev) return prev;
                        const nextItems = [...prev.items];
                        nextItems[realIdx] = {
                          ...nextItems[realIdx],
                          row: { ...nextItems[realIdx].row, ...rowPatch },
                        };
                        return { ...prev, items: nextItems };
                      });
                    };

                    const previewTargetLabel =
                      categoryModalData.scope === 'all'
                        ? `Tutte le discipline ➔ ${item.row.category || item.row.discipline_categories}`
                        : categoryModalData.selectedDisciplines.length > 0
                          ? `${categoryModalData.selectedDisciplines.join(', ')} ➔ ${item.row.category || item.row.discipline_categories}`
                          : 'Seleziona almeno una disciplina';

                    return (
                      <div
                        key={item.index}
                        className={`rounded-2xl border overflow-hidden transition-all ${
                          isMissing
                            ? item.action === 'create'
                              ? 'border-emerald-500/40 bg-emerald-500/[0.04]'
                              : 'border-amber-500/40 bg-amber-500/[0.04]'
                            : isInvalid
                              ? 'border-red-500/40 bg-red-500/[0.04]'
                              : item.action === 'update'
                                ? 'border-blue-500/35 bg-blue-500/[0.03]'
                                : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/40 opacity-80'
                        }`}
                      >
                        <div className="p-3 sm:p-4 flex flex-col gap-3">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span className="font-mono text-xs font-black bg-neutral-100 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-orange-600 dark:text-orange-400 px-2 py-0.5 rounded-lg uppercase">
                                {item.row.shooter_code || 'SENZA CODICE'}
                              </span>
                              <span className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase truncate">
                                {isFound
                                  ? `${item.existing?.surname || ''} ${item.existing?.name || ''}`.trim()
                                  : `${item.row.surname || ''} ${item.row.name || ''}`.trim() || 'Nominativo non specificato'}
                              </span>
                              {isFound && item.existing?.society && (
                                <span className="text-[10px] text-neutral-500 dark:text-neutral-400 font-semibold italic">
                                  ({item.existing.society})
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {isFound && (
                                <button
                                  type="button"
                                  onClick={() => updateItemAt({ action: item.action === 'update' ? 'ignore' : 'update' })}
                                  className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase border cursor-pointer transition-all ${
                                    item.action === 'update'
                                      ? 'bg-blue-600 text-[#ffffff] border-blue-500'
                                      : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-300 dark:border-neutral-700'
                                  }`}
                                >
                                  {item.action === 'update' ? 'Aggiorna' : 'Saltato'}
                                </button>
                              )}

                              {isMissing && (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => updateItemAt({ action: 'ignore' })}
                                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border cursor-pointer transition-all ${
                                      item.action !== 'create'
                                        ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/50'
                                        : 'bg-[#ffffff] dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 border-neutral-300 dark:border-neutral-700'
                                    }`}
                                  >
                                    Ignora
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateItemAt({ action: 'create' })}
                                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border cursor-pointer transition-all ${
                                      item.action === 'create'
                                        ? 'bg-emerald-600 text-[#ffffff] border-emerald-500'
                                        : 'bg-[#ffffff] dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 border-neutral-300 dark:border-neutral-700 hover:border-emerald-500/50'
                                    }`}
                                  >
                                    <i className="fas fa-user-plus mr-1"></i> Crea Nuovo
                                  </button>
                                </div>
                              )}

                              {isInvalid && (
                                <span className="px-2.5 py-1 rounded-lg bg-red-500/15 border border-red-500/30 text-red-600 dark:text-red-400 text-[10px] font-black uppercase">
                                  {item.reason || 'Non valido'}
                                </span>
                              )}
                            </div>
                          </div>

                          {isFound && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                              <div className="bg-neutral-50 dark:bg-neutral-900/70 border border-neutral-200 dark:border-neutral-800 rounded-xl p-2.5">
                                <div className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase mb-1">Attuale in archivio</div>
                                <div className="flex flex-wrap gap-1 items-center">
                                  {item.existing?.category && (
                                    <span className="px-1.5 py-0.5 rounded bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-[10px] font-bold">
                                      Cat: {item.existing.category}
                                    </span>
                                  )}
                                  {item.existing?.discipline_categories ? (
                                    item.existing.discipline_categories
                                      .trim()
                                      .replace(/SK\s+ISSF\s*:/gi, 'SK_ISSF:')
                                      .split(/\s+/)
                                      .map((tok: string, tIdx: number) => (
                                        <span key={tIdx} className="px-1.5 py-0.5 rounded bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 text-[10px] font-semibold">
                                          {formatDisciplineDisplayToken(tok)}
                                        </span>
                                      ))
                                  ) : (
                                    <span className="text-[11px] text-neutral-500 dark:text-neutral-400 italic">Nessuna categoria disciplina</span>
                                  )}
                                </div>
                              </div>

                              <div className="bg-blue-500/10 border border-blue-500/25 rounded-xl p-2.5 flex flex-col justify-center">
                                <div className="text-[10px] font-black text-blue-600 dark:text-blue-400 uppercase mb-1">
                                  {categoryModalData.activationMode === 'scheduled' && categoryModalData.effectiveDate
                                    ? `Nuova categoria dal ${formatDateIt(categoryModalData.effectiveDate)}`
                                    : 'Nuova categoria dal file'}
                                </div>
                                <div className="text-xs font-bold text-neutral-900 dark:text-[#ffffff] flex items-center gap-2 flex-wrap">
                                  <span className="px-2 py-0.5 rounded bg-blue-500/20 border border-blue-500/40 text-blue-700 dark:text-blue-300 font-black">
                                    {item.row.category || item.row.discipline_categories}
                                  </span>
                                  <span className="text-[11px] text-neutral-700 dark:text-neutral-300">{previewTargetLabel}</span>
                                </div>
                              </div>
                            </div>
                          )}

                          {isMissing && (
                            <div className="space-y-2">
                              <div className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-2">
                                <i className="fas fa-user-times"></i>
                                <span>
                                  Tiratore non trovato tramite codice <strong>{item.row.shooter_code}</strong>. Nuova categoria dal file: <strong>{item.row.category || item.row.discipline_categories}</strong>.
                                </span>
                              </div>

                              {item.action === 'create' && (
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-neutral-50 dark:bg-neutral-900/70 border border-emerald-500/30 rounded-xl p-3">
                                  <div>
                                    <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase block mb-1">Cognome</label>
                                    <input
                                      type="text"
                                      value={item.row.surname || ''}
                                      onChange={(e) => updateRowAt({ surname: e.target.value })}
                                      className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-lg px-2.5 py-1.5 text-xs text-neutral-900 dark:text-[#ffffff] uppercase font-semibold focus:border-emerald-500 focus:outline-none"
                                    />
                                  </div>
                                  <div>
                                    <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase block mb-1">Nome</label>
                                    <input
                                      type="text"
                                      value={item.row.name || ''}
                                      onChange={(e) => updateRowAt({ name: e.target.value })}
                                      className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-lg px-2.5 py-1.5 text-xs text-neutral-900 dark:text-[#ffffff] uppercase font-semibold focus:border-emerald-500 focus:outline-none"
                                    />
                                  </div>
                                  <div>
                                    <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase block mb-1">Email di accesso</label>
                                    <input
                                      type="email"
                                      value={item.row.email || ''}
                                      onChange={(e) => updateRowAt({ email: e.target.value })}
                                      className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-lg px-2.5 py-1.5 text-xs text-neutral-900 dark:text-[#ffffff] font-semibold focus:border-emerald-500 focus:outline-none"
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Footer */}
              <div className="p-4 sm:p-5 bg-neutral-50 dark:bg-neutral-950/60 border-t border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                <div className="text-xs text-neutral-600 dark:text-neutral-400 flex flex-wrap items-center gap-3">
                  <span>
                    <strong className="text-blue-600 dark:text-blue-400">{toUpdateCount}</strong> da aggiornare
                  </span>
                  <span>
                    <strong className="text-emerald-600 dark:text-emerald-400">{toCreateCount}</strong> nuovi da creare
                  </span>
                  <span>
                    <strong className="text-neutral-800 dark:text-neutral-300">{items.length - toUpdateCount - toCreateCount}</strong> ignorati
                  </span>
                </div>
                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setCategoryModalData(null)}
                    className="px-5 py-2.5 rounded-xl bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-800 dark:text-[#ffffff] font-black text-xs uppercase tracking-wider cursor-pointer"
                  >
                    Annulla
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmUpdateCategories}
                    disabled={
                      isImporting ||
                      (toUpdateCount === 0 && toCreateCount === 0) ||
                      (categoryModalData.scope === 'specific' && categoryModalData.selectedDisciplines.length === 0) ||
                      (categoryModalData.activationMode === 'scheduled' && !categoryModalData.effectiveDate)
                    }
                    className={`px-6 py-2.5 rounded-xl disabled:opacity-40 disabled:cursor-not-allowed text-[#ffffff] font-black text-xs uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 cursor-pointer ${
                      categoryModalData.activationMode === 'scheduled'
                        ? 'bg-amber-600 hover:bg-amber-500'
                        : 'bg-orange-600 hover:bg-orange-500'
                    }`}
                  >
                    {isImporting ? (
                      <>
                        <i className="fas fa-circle-notch fa-spin"></i> Elaborazione...
                      </>
                    ) : categoryModalData.activationMode === 'scheduled' ? (
                      <>
                        <i className="fas fa-clock"></i> Programma ({toUpdateCount + toCreateCount})
                      </>
                    ) : (
                      <>
                        <i className="fas fa-check-circle"></i> Conferma ({toUpdateCount + toCreateCount})
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })(), document.body)}

      {showScheduledModal && createPortal(
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[9980] flex items-center justify-center p-2 sm:p-4" onMouseDown={handleBackdropMouseDown} onClick={(e) => handleBackdropClick(e, () => setShowScheduledModal(false))}>
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="bg-neutral-50 dark:bg-neutral-950/60 border-b border-neutral-200 dark:border-neutral-800 p-4 sm:p-6 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-lg sm:text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-2">
                  <i className="fas fa-clock text-amber-500"></i>
                  Passaggi di Categoria Programmati
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                  Questi aggiornamenti si attiveranno automaticamente alle 00:00 della data indicata. Le gare già registrate conserveranno sempre la categoria dell&apos;anno della gara.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowScheduledModal(false)}
                className="w-9 h-9 rounded-xl bg-neutral-200 dark:bg-neutral-800 hover:bg-red-600 hover:text-[#ffffff] text-neutral-600 dark:text-neutral-400 transition-all flex items-center justify-center cursor-pointer shrink-0"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 custom-scrollbar">
              {loadingScheduled ? (
                <div className="py-12 text-center text-neutral-500 dark:text-neutral-400 text-xs">
                  <i className="fas fa-circle-notch fa-spin text-amber-500 text-lg mb-2 block"></i>
                  Caricamento programmazioni...
                </div>
              ) : scheduledCategoriesList.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <i className="fas fa-calendar-check text-3xl text-neutral-400 dark:text-neutral-600"></i>
                  <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">Nessun passaggio di categoria programmato.</p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Puoi programmare un cambio futuro caricando un file da &quot;Aggiorna Categorie&quot; e scegliendo &quot;Programma da una data&quot;.
                  </p>
                </div>
              ) : (
                scheduledCategoriesList.map((sc: any) => (
                  <div key={sc.id} className="bg-neutral-50 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[10px] font-black uppercase">
                          Dal {formatDateIt(sc.effective_date)}
                        </span>
                        <span className="font-mono text-xs font-black text-orange-600 dark:text-orange-400 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 px-2 py-0.5 rounded-lg uppercase">
                          {sc.shooter_code || '-'}
                        </span>
                        <span className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase truncate">
                          {sc.surname} {sc.name}
                        </span>
                      </div>
                      <div className="text-xs text-neutral-700 dark:text-neutral-300 flex flex-wrap items-center gap-2">
                        <span className="text-neutral-500 dark:text-neutral-400">Ambito:</span>
                        <span className="font-bold text-neutral-900 dark:text-[#ffffff]">{formatScheduledDisciplinesText(sc)}</span>
                        <span className="text-neutral-400 dark:text-neutral-500">•</span>
                        <span className="text-neutral-500 dark:text-neutral-400">Attuale:</span>
                        <span className="px-1.5 py-0.5 rounded bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-[11px] font-bold">
                          {sc.current_category || '-'}
                        </span>
                        <i className="fas fa-arrow-right text-[10px] text-amber-500"></i>
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-200 text-[11px] font-black">
                          {sc.new_category || sc.new_discipline_categories || '-'}
                        </span>
                      </div>
                      {sc.source_label && (
                        <div className="text-[10px] text-neutral-500 dark:text-neutral-400 truncate">
                          Origine: {sc.source_label}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCancelScheduledCategory(sc.id)}
                      className="px-3 py-2 rounded-xl bg-red-500/10 hover:bg-red-600 text-red-600 dark:text-red-400 hover:text-[#ffffff] border border-red-500/30 text-[10px] font-black uppercase tracking-wider transition-all shrink-0 cursor-pointer self-start sm:self-center"
                    >
                      <i className="fas fa-times mr-1"></i> Annulla
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="p-4 sm:p-5 bg-neutral-50 dark:bg-neutral-950/60 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <span className="text-xs text-neutral-600 dark:text-neutral-400">
                Totale in sospeso: <strong className="text-amber-600 dark:text-amber-300">{scheduledCategoriesList.length}</strong>
              </span>
              <div className="flex items-center gap-2.5">
                {scheduledCategoriesList.length > 0 && (
                  <button
                    type="button"
                    onClick={handleCancelAllScheduledCategories}
                    className="px-4 py-2 rounded-xl bg-red-500/10 hover:bg-red-600 text-red-600 dark:text-red-400 hover:text-[#ffffff] border border-red-500/30 text-xs font-black uppercase tracking-wider transition-all cursor-pointer"
                  >
                    Annulla tutti
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowScheduledModal(false)}
                  className="px-5 py-2 rounded-xl bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-800 dark:text-[#ffffff] text-xs font-black uppercase tracking-wider cursor-pointer"
                >
                  Chiudi
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {isFitavSearching && createPortal(
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[9995] flex items-center justify-center p-4">
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-cyan-500/30 rounded-2xl p-8 max-w-sm w-full text-center shadow-2xl space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
              <i className="fas fa-globe fa-spin text-2xl text-cyan-600 dark:text-cyan-400"></i>
            </div>
            <div>
              <h4 className="text-base font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight">Banca Dati FITAV.it</h4>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
                Consultazione diretta dell&apos;archivio ufficiale FITAV (nessun consumo di token AI)...
              </p>
            </div>
          </div>
        </div>,
        document.body
      )}

      {fitavLookupResults && createPortal((() => {
        const applyCount = fitavLookupResults.filter((i) => i.apply).length;
        const foundCount = fitavLookupResults.filter((i) => i.found).length;
        return (
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[9985] flex items-center justify-center p-2 sm:p-4">
            <datalist id="fitav-societies-datalist">
              {societies.map((s: any) => (
                <option key={s.id || s.name} value={s.name} />
              ))}
            </datalist>
            <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 shadow-2xl">
              <div className="bg-neutral-50 dark:bg-neutral-950/60 border-b border-neutral-200 dark:border-neutral-800 p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-2">
                    <i className="fas fa-globe text-cyan-600 dark:text-cyan-400"></i>
                    Verifica Dati Trovati su FITAV.it
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                    Controlla Società, Data di nascita e Categorie trovate prima di salvarle sui profili ({foundCount}/{fitavLookupResults.length} trovati).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFitavLookupResults(null)}
                  className="w-9 h-9 rounded-xl bg-neutral-200 dark:bg-neutral-800 hover:bg-red-600 hover:text-[#ffffff] text-neutral-600 dark:text-neutral-400 transition-all flex items-center justify-center cursor-pointer shrink-0 self-end sm:self-center"
                >
                  <i className="fas fa-times"></i>
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-3 custom-scrollbar">
                {fitavLookupResults.map((item, idx) => {
                  const updateFitavItem = (patch: any) => {
                    setFitavLookupResults((prev) => {
                      if (!prev) return prev;
                      const next = [...prev];
                      next[idx] = { ...next[idx], ...patch };
                      return next;
                    });
                  };
                  const updateProposed = (propPatch: any) => {
                    setFitavLookupResults((prev) => {
                      if (!prev) return prev;
                      const next = [...prev];
                      next[idx] = {
                        ...next[idx],
                        proposed: { ...next[idx].proposed, ...propPatch },
                      };
                      return next;
                    });
                  };

                  return (
                    <div
                      key={`${item.userId ?? 'new'}-${idx}`}
                      className={`rounded-2xl border p-3.5 sm:p-4 space-y-3 transition-all ${
                        item.apply
                          ? 'border-cyan-500/40 bg-cyan-500/[0.04]'
                          : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/40 opacity-85'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="font-mono text-xs font-black bg-neutral-100 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-orange-600 dark:text-orange-400 px-2 py-0.5 rounded-lg uppercase">
                            {item.proposed?.shooter_code || item.current?.shooter_code || 'SENZA CODICE'}
                          </span>
                          <span className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase truncate">
                            {item.current?.surname} {item.current?.name}
                          </span>
                          {item.found ? (
                            <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-[10px] font-black uppercase">
                              Trovato su FITAV
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[10px] font-black uppercase">
                              {item.error || 'Non trovato'}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => updateFitavItem({ apply: !item.apply })}
                          className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase border cursor-pointer transition-all shrink-0 self-start sm:self-center ${
                            item.apply
                              ? 'bg-cyan-600 text-[#ffffff] border-cyan-500'
                              : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-300 dark:border-neutral-700'
                          }`}
                        >
                          {item.apply ? 'Applica' : 'Ignora'}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                        <div className="sm:col-span-2">
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase">Società</label>
                            {item.proposed?.society_raw && !item.proposed?.society_matched && (
                              <span className="text-[9px] text-amber-600 dark:text-amber-400 font-bold">
                                FITAV: {item.proposed.society_raw} (verifica corrispondenza)
                              </span>
                            )}
                            {item.proposed?.society_matched && (
                              <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-bold">
                                Abbinata a società in archivio
                              </span>
                            )}
                          </div>
                          <input
                            type="text"
                            list="fitav-societies-datalist"
                            value={item.proposed?.society || ''}
                            onChange={(e) => updateProposed({ society: e.target.value })}
                            placeholder={item.current?.society || 'Nessuna società trovata'}
                            className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-900 dark:text-[#ffffff] font-bold uppercase focus:border-cyan-500 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase block mb-1">Data di nascita</label>
                          <input
                            type="date"
                            value={item.proposed?.birth_date || ''}
                            onChange={(e) => updateProposed({ birth_date: e.target.value })}
                            className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-900 dark:text-[#ffffff] font-bold focus:border-cyan-500 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase block mb-1">Qualifica</label>
                          <input
                            type="text"
                            value={item.proposed?.qualification || ''}
                            onChange={(e) => updateProposed({ qualification: e.target.value })}
                            className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-900 dark:text-[#ffffff] font-bold uppercase focus:border-cyan-500 focus:outline-none"
                          />
                        </div>

                        <div className="sm:col-span-2 lg:col-span-4">
                          <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase block mb-1">
                            Categorie per Disciplina (FITAV)
                          </label>
                          <input
                            type="text"
                            value={item.proposed?.discipline_categories || ''}
                            onChange={(e) => updateProposed({ discipline_categories: e.target.value })}
                            placeholder="es. DT:3 EL:2 FO:2 FU:E PC:3 SK:3 SP:3 T1:2 TA:2 TC:3"
                            className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-900 dark:text-[#ffffff] font-mono focus:border-cyan-500 focus:outline-none"
                          />
                        </div>
                      </div>

                      {Array.isArray(item.scheduled_categories) && item.scheduled_categories.length > 0 && (
                        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 flex flex-wrap items-center gap-2 text-[11px] text-amber-800 dark:text-amber-200">
                          <span className="font-black text-amber-700 dark:text-amber-400 uppercase flex items-center gap-1.5">
                            <i className="fas fa-clock"></i> Programmazione attiva:
                          </span>
                          {item.scheduled_categories.map((sc: any) => (
                            <span key={sc.id} className="font-bold">
                              dal {formatDateIt(sc.effective_date)} ➔ {sc.new_category || sc.new_discipline_categories}
                            </span>
                          ))}
                          <span className="text-amber-700 dark:text-amber-300/80">(resterà attiva automaticamente)</span>
                        </div>
                      )}

                      {Array.isArray(item.sources) && item.sources.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase">Fonti:</span>
                          {item.sources.slice(0, 3).map((src: any, sIdx: number) => (
                            <a
                              key={sIdx}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-cyan-500/50 text-[10px] text-cyan-600 dark:text-cyan-400 truncate max-w-[260px]"
                            >
                              <i className="fas fa-external-link-alt text-[9px]"></i>
                              <span className="truncate">{src.title || src.url}</span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="p-4 sm:p-5 bg-neutral-50 dark:bg-neutral-950/60 border-t border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                <span className="text-xs text-neutral-600 dark:text-neutral-400">
                  Selezionati per l&apos;aggiornamento: <strong className="text-cyan-600 dark:text-cyan-400">{applyCount}</strong> di {fitavLookupResults.length}
                </span>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setFitavLookupResults(null)}
                    className="px-5 py-2.5 rounded-xl bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-800 dark:text-[#ffffff] text-xs font-black uppercase tracking-wider cursor-pointer"
                  >
                    Annulla
                  </button>
                  <button
                    type="button"
                    disabled={isFitavApplying || applyCount === 0}
                    onClick={handleApplyFitavResults}
                    className="px-6 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed text-[#ffffff] text-xs font-black uppercase tracking-wider shadow-lg flex items-center gap-2 cursor-pointer"
                  >
                    {isFitavApplying ? (
                      <>
                        <i className="fas fa-circle-notch fa-spin"></i> Salvataggio...
                      </>
                    ) : (
                      <>
                        <i className="fas fa-check-circle"></i> Applica Verificati ({applyCount})
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })(), document.body)}

      {showFitavImportModal && createPortal((() => {
        const isSocietyUser = currentUser?.role === 'society';
        const indexedItems = fitavDirectoryItems.map((item, idx) => ({ item, idx }));
        const newItems = indexedItems.filter(({ item }) => item.status === 'new');
        const updateItems = indexedItems.filter(({ item }) => item.status === 'update');
        const selectableItems = indexedItems.filter(({ item }) => item.status === 'new' || item.status === 'update');
        const selectedNewCount = newItems.filter(({ item }) => item.selected).length;
        const selectedUpdateCount = updateItems.filter(({ item }) => item.selected).length;
        const selectedCount = selectedNewCount + selectedUpdateCount;

        const visibleItems = indexedItems.filter(({ item }) => {
          if (fitavDirectoryResultTab === 'new') return item.status === 'new';
          if (fitavDirectoryResultTab === 'update') return item.status === 'update';
          return true;
        });

        const visibleSelectableIndexes = new Set(
          visibleItems
            .filter(({ item }) => item.status === 'new' || item.status === 'update')
            .map(({ idx }) => idx)
        );

        const updateDirItem = (idx: number, patch: any) => {
          setFitavDirectoryItems((prev) => {
            const next = [...prev];
            next[idx] = { ...next[idx], ...patch };
            return next;
          });
        };

        const formatDiffValue = (field: string, value: string) => {
          if (!value || value === 'Mancante') return 'Mancante';
          if (field === 'birth_date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
            return formatDateIt(value);
          }
          return value;
        };

        const lockedSocietyLabel = fitavLockedSociety
          ? `${fitavLockedSociety.name} (${fitavLockedSociety.code})`
          : getSocietyDisplayLabel(currentUser?.society);

        return (
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[9985] flex items-center justify-center p-2 sm:p-4">
            <datalist id="fitav-import-app-societies-datalist">
              {societies.map((s: any) => (
                <option key={`assign-${s.id || s.name}`} value={s.name} />
              ))}
            </datalist>

            <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 shadow-2xl">
              {/* Header */}
              <div className="bg-neutral-50 dark:bg-neutral-950/60 border-b border-neutral-200 dark:border-neutral-800 p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-2">
                    <i className="fas fa-cloud-download-alt text-cyan-600 dark:text-cyan-400"></i>
                    Carica / Aggiorna Tiratori da Banca Dati FITAV
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                    {isSocietyUser
                      ? 'Aggiungi i nuovi tiratori o aggiorna i dati mancanti/disallineati della tua società. I cambi categoria programmati restano protetti.'
                      : 'Cerca per nome, cognome, codice tiratore, regione o società per importare i nuovi tiratori o aggiornare i dati mancanti/disallineati (cambi programmati protetti).'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    disabled={fitavDirectoryLoading}
                    onClick={() => {
                      if (!isSocietyUser) loadFitavSocieties(true);
                      if (isSocietyUser || fitavDirectoryQuery.trim() || fitavDirectoryRegion.trim() || fitavDirectorySocietyInput.trim()) {
                        runFitavDirectorySearch({ forceRefresh: true });
                      }
                    }}
                    className="px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 text-[10px] font-black uppercase border border-neutral-200 dark:border-neutral-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    title="Aggiorna elenco ufficiale da FITAV.it"
                  >
                    <i className={`fas fa-sync-alt ${fitavDirectoryLoading || fitavSocietiesLoading ? 'fa-spin text-cyan-600 dark:text-cyan-400' : ''}`}></i>
                    <span className="hidden sm:inline">Aggiorna FITAV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowFitavImportModal(false)}
                    className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 text-neutral-500 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 transition-all flex items-center justify-center cursor-pointer"
                  >
                    <i className="fas fa-times"></i>
                  </button>
                </div>
              </div>

              {/* Search Controls */}
              <div className="relative z-20 bg-neutral-50/70 dark:bg-neutral-900/70 border-b border-neutral-200 dark:border-neutral-800 p-4 space-y-3 shrink-0">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className={isSocietyUser ? 'md:col-span-5' : 'md:col-span-4'}>
                    <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider block mb-1">
                      Nome, Cognome o Codice Tiratore
                    </label>
                    <div className="relative">
                      <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 text-xs"></i>
                      <input
                        type="text"
                        value={fitavDirectoryQuery}
                        onChange={(e) => setFitavDirectoryQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            runFitavDirectorySearch();
                          }
                        }}
                        placeholder="Es. ROSSI MARIO oppure BMM09TO01"
                        className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl pl-8 pr-8 py-2 text-xs text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 font-bold uppercase focus:border-cyan-500 focus:outline-none"
                      />
                      {fitavDirectoryQuery && (
                        <button
                          type="button"
                          onClick={() => setFitavDirectoryQuery('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] cursor-pointer"
                        >
                          <i className="fas fa-times-circle text-xs"></i>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Regione custom in-app dropdown (Admin only) */}
                  {!isSocietyUser && (
                    <div className="md:col-span-3 relative" ref={fitavRegionDropdownRef}>
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider block mb-1">
                        Regione (FITAV) {fitavSocietiesLoading && <i className="fas fa-circle-notch fa-spin text-cyan-600 dark:text-cyan-400 ml-1"></i>}
                      </label>
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => {
                            setShowFitavRegionDropdown((prev) => !prev);
                            setShowFitavSocietyDropdown(false);
                          }}
                          className={`w-full bg-neutral-50 dark:bg-neutral-950 border rounded-xl pl-8 pr-12 py-2 text-left text-xs font-bold uppercase transition-colors cursor-pointer flex items-center justify-between ${
                            showFitavRegionDropdown
                              ? 'border-cyan-500 text-neutral-900 dark:text-[#ffffff]'
                              : 'border-neutral-300 dark:border-neutral-800 text-neutral-900 dark:text-[#ffffff] hover:border-neutral-400 dark:hover:border-neutral-700'
                          }`}
                        >
                          <i className="fas fa-map-marker-alt absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 text-xs"></i>
                          <span className={`truncate ${fitavDirectoryRegion ? 'text-neutral-900 dark:text-[#ffffff]' : 'text-neutral-500 dark:text-neutral-400 font-semibold normal-case'}`}>
                            {fitavDirectoryRegion || 'Tutte le regioni'}
                          </span>
                        </button>
                        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                          {fitavDirectoryRegion && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setFitavDirectoryRegion('');
                              }}
                              className="text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] cursor-pointer"
                              title="Rimuovi filtro regione"
                            >
                              <i className="fas fa-times-circle text-xs"></i>
                            </button>
                          )}
                          <i className={`fas fa-chevron-down text-[10px] text-neutral-400 pointer-events-none transition-transform duration-150 ${showFitavRegionDropdown ? 'rotate-180 text-cyan-600 dark:text-cyan-400' : ''}`}></i>
                        </div>
                      </div>

                      {showFitavRegionDropdown && (
                        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-2xl max-h-60 overflow-y-auto custom-scrollbar">
                          <button
                            type="button"
                            onClick={() => {
                              setFitavDirectoryRegion('');
                              setShowFitavRegionDropdown(false);
                            }}
                            className={`w-full text-left px-3.5 py-2.5 text-xs font-bold border-b border-neutral-200 dark:border-neutral-800 transition-colors cursor-pointer flex items-center justify-between ${
                              !fitavDirectoryRegion
                                ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-400'
                                : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                            }`}
                          >
                            <span>Tutte le regioni</span>
                            {!fitavDirectoryRegion && <i className="fas fa-check text-[10px]"></i>}
                          </button>
                          {fitavRegionsList.length > 0 ? (
                            fitavRegionsList.map((r) => {
                              const isSelected = normalizeFitavRegionLocal(fitavDirectoryRegion) === normalizeFitavRegionLocal(r.name);
                              return (
                                <button
                                  key={r.name}
                                  type="button"
                                  onClick={() => {
                                    setFitavDirectoryRegion(r.name);
                                    setShowFitavRegionDropdown(false);
                                    if (fitavDirectorySocietyInput.trim()) {
                                      const parsed = parseFitavSocietyFilter(fitavDirectorySocietyInput);
                                      if (parsed.societyCode) {
                                        const socObj = fitavSocietiesList.find((s) => s.code.toUpperCase() === parsed.societyCode);
                                        if (socObj && normalizeFitavRegionLocal(socObj.region) !== normalizeFitavRegionLocal(r.name)) {
                                          setFitavDirectorySocietyInput('');
                                        }
                                      }
                                    }
                                  }}
                                  className={`w-full text-left px-3.5 py-2 text-xs font-bold border-b border-neutral-200/70 dark:border-neutral-800/70 last:border-0 transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                                    isSelected
                                      ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-400'
                                      : 'text-neutral-900 dark:text-[#ffffff] hover:bg-neutral-100 dark:hover:bg-neutral-800'
                                  }`}
                                >
                                  <span className="uppercase truncate">{r.name}</span>
                                  <span className="text-[10px] font-semibold text-neutral-500 dark:text-neutral-400 shrink-0">
                                    {r.societyCount} soc. • {r.shooterCount}
                                  </span>
                                </button>
                              );
                            })
                          ) : (
                            <div className="px-3.5 py-3 text-xs text-neutral-500 dark:text-neutral-400 italic">
                              {fitavSocietiesLoading ? 'Caricamento regioni FITAV...' : 'Nessuna regione disponibile'}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Società (locked for Society user, custom dropdown for Admin) */}
                  <div className={isSocietyUser ? 'md:col-span-5 relative' : 'md:col-span-3 relative'} ref={fitavSocietyDropdownRef}>
                    <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider block mb-1">
                      {isSocietyUser ? 'La tua Società (bloccata)' : 'Filtra per Società (App o FITAV)'}
                    </label>
                    {isSocietyUser ? (
                      <div className="relative">
                        <i className="fas fa-lock absolute left-3 top-1/2 -translate-y-1/2 text-amber-600 dark:text-amber-400 text-xs"></i>
                        <input
                          type="text"
                          value={lockedSocietyLabel}
                          readOnly
                          disabled
                          className="w-full bg-neutral-100 dark:bg-neutral-950/70 border border-neutral-300 dark:border-neutral-700 rounded-xl pl-8 pr-4 py-2 text-xs text-neutral-700 dark:text-neutral-300 font-bold uppercase opacity-80 cursor-not-allowed"
                        />
                      </div>
                    ) : (
                      <>
                        <div className="relative">
                          <i className="fas fa-building absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 text-xs"></i>
                          <input
                            type="text"
                            autoComplete="off"
                            autoCorrect="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            data-lpignore="true"
                            data-1p-ignore="true"
                            data-form-type="other"
                            value={fitavDirectorySocietyInput}
                            onFocus={() => {
                              setShowFitavSocietyDropdown(true);
                              setShowFitavRegionDropdown(false);
                            }}
                            onChange={(e) => {
                              setFitavDirectorySocietyInput(e.target.value);
                              setShowFitavSocietyDropdown(true);
                              setShowFitavRegionDropdown(false);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                setShowFitavSocietyDropdown(false);
                                runFitavDirectorySearch();
                              }
                            }}
                            placeholder={fitavDirectoryRegion ? `Società in ${fitavDirectoryRegion}...` : 'Cerca società o codice...'}
                            className={`w-full bg-neutral-50 dark:bg-neutral-950 border rounded-xl pl-8 pr-12 py-2 text-xs text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 font-bold uppercase focus:border-cyan-500 focus:outline-none ${
                              showFitavSocietyDropdown ? 'border-cyan-500' : 'border-neutral-300 dark:border-neutral-800'
                            }`}
                          />
                          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                            {fitavDirectorySocietyInput && (
                              <button
                                type="button"
                                onClick={() => {
                                  setFitavDirectorySocietyInput('');
                                  setShowFitavSocietyDropdown(true);
                                }}
                                className="text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] cursor-pointer"
                                title="Rimuovi filtro società"
                              >
                                <i className="fas fa-times-circle text-xs"></i>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setShowFitavSocietyDropdown((prev) => !prev);
                                setShowFitavRegionDropdown(false);
                              }}
                              className="text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] cursor-pointer"
                              tabIndex={-1}
                            >
                              <i className={`fas fa-chevron-down text-[10px] transition-transform duration-150 ${showFitavSocietyDropdown ? 'rotate-180 text-cyan-600 dark:text-cyan-400' : ''}`}></i>
                            </button>
                          </div>
                        </div>

                        {showFitavSocietyDropdown && (
                          <div className="absolute left-0 right-0 md:left-auto md:w-[340px] lg:w-[380px] top-full mt-1.5 z-50 bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-2xl max-h-64 overflow-y-auto custom-scrollbar">
                            {fitavSocietyDropdownOptions.items.length > 0 ? (
                              <>
                                {fitavSocietyDropdownOptions.items.map((opt) => {
                                  const isSelected = fitavDirectorySocietyInput.trim().toUpperCase() === opt.value.toUpperCase();
                                  return (
                                    <button
                                      key={opt.key}
                                      type="button"
                                      onClick={() => {
                                        setFitavDirectorySocietyInput(opt.value);
                                        setShowFitavSocietyDropdown(false);
                                      }}
                                      className={`w-full text-left px-3.5 py-2.5 border-b border-neutral-200/70 dark:border-neutral-800/70 last:border-0 transition-colors cursor-pointer ${
                                        isSelected
                                          ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-400'
                                          : 'text-neutral-900 dark:text-[#ffffff] hover:bg-neutral-100 dark:hover:bg-neutral-800'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-bold uppercase truncate">
                                          {opt.name}
                                          {opt.code && (
                                            <span className="text-orange-600 dark:text-orange-400 font-mono font-black ml-1">({opt.code})</span>
                                          )}
                                        </span>
                                        <span
                                          className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase shrink-0 ${
                                            opt.source === 'app'
                                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30'
                                              : 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 border border-cyan-500/30'
                                          }`}
                                        >
                                          {opt.source === 'app' ? 'APP' : 'FITAV'}
                                        </span>
                                      </div>
                                      {(opt.city || opt.region || opt.shooterCount != null) && (
                                        <div className="flex items-center justify-between gap-2 mt-0.5 text-[10px] text-neutral-500 dark:text-neutral-400">
                                          <span className="truncate uppercase">
                                            {[opt.city, opt.province ? `(${opt.province})` : '', opt.region].filter(Boolean).join(' ')}
                                          </span>
                                          {opt.shooterCount != null && (
                                            <span className="shrink-0 font-semibold">{opt.shooterCount} tess.</span>
                                          )}
                                        </div>
                                      )}
                                    </button>
                                  );
                                })}
                                {fitavSocietyDropdownOptions.totalCount > fitavSocietyDropdownOptions.items.length && (
                                  <div className="px-3.5 py-2 text-[10px] text-neutral-500 dark:text-neutral-400 bg-neutral-50 dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-800 text-center">
                                    Mostrate le prime {fitavSocietyDropdownOptions.items.length} di {fitavSocietyDropdownOptions.totalCount} società. Scrivi per affinare la ricerca.
                                  </div>
                                )}
                              </>
                            ) : (
                              <div className="px-3.5 py-3 text-xs text-neutral-500 dark:text-neutral-400 italic">
                                {fitavSocietiesLoading
                                  ? 'Caricamento società FITAV...'
                                  : fitavDirectoryRegion
                                    ? `Nessuna società trovata in ${fitavDirectoryRegion}.`
                                    : 'Nessuna società trovata.'}
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  <div className="md:col-span-2">
                    <button
                      type="button"
                      disabled={fitavDirectoryLoading}
                      onClick={() => runFitavDirectorySearch()}
                      className="w-full py-2 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-[#ffffff] text-xs font-black uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <i className={`fas ${fitavDirectoryLoading ? 'fa-circle-notch fa-spin' : 'fa-search'}`}></i>
                      <span>Cerca</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fitavDirectoryShowUnchanged}
                      onChange={(e) => {
                        const val = e.target.checked;
                        setFitavDirectoryShowUnchanged(val);
                        if (isSocietyUser || fitavDirectoryQuery.trim() || fitavDirectoryRegion.trim() || fitavDirectorySocietyInput.trim()) {
                          runFitavDirectorySearch({ showUnchanged: val });
                        }
                      }}
                      className="w-4 h-4 rounded bg-neutral-50 dark:bg-neutral-950 border-neutral-300 dark:border-neutral-700 text-cyan-500 focus:ring-0 cursor-pointer"
                    />
                    <span>Mostra anche tiratori già allineati</span>
                  </label>

                  {fitavDirectoryMeta && (
                    <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      Trovati <strong className="text-neutral-900 dark:text-[#ffffff]">{fitavDirectoryMeta.totalMatches}</strong> su FITAV:
                      {' '}<strong className="text-cyan-600 dark:text-cyan-400">{fitavDirectoryMeta.totalNew}</strong> nuovi,
                      {' '}<strong className="text-amber-600 dark:text-amber-300">{fitavDirectoryMeta.totalUpdates}</strong> da aggiornare,
                      {' '}<strong className="text-emerald-600 dark:text-emerald-400">{fitavDirectoryMeta.totalUnchanged}</strong> allineati
                      {fitavDirectoryMeta.totalFiltered > fitavDirectoryItems.length
                        ? ` (caricati ${fitavDirectoryItems.length} di ${fitavDirectoryMeta.totalFiltered})`
                        : ''}
                    </span>
                  )}
                </div>

                {fitavDirectoryItems.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800/80">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFitavDirectoryResultTab('all')}
                        className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase border cursor-pointer transition-all ${
                          fitavDirectoryResultTab === 'all'
                            ? 'bg-neutral-900 dark:bg-neutral-800 text-[#ffffff] border-neutral-900 dark:border-neutral-600'
                            : 'bg-[#ffffff] dark:bg-neutral-950 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-800 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                        }`}
                      >
                        Tutti ({indexedItems.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setFitavDirectoryResultTab('new')}
                        className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase border cursor-pointer transition-all ${
                          fitavDirectoryResultTab === 'new'
                            ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 border-cyan-500/40'
                            : 'bg-[#ffffff] dark:bg-neutral-950 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-800 hover:text-cyan-600 dark:hover:text-cyan-400'
                        }`}
                      >
                        Nuovi ({newItems.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setFitavDirectoryResultTab('update')}
                        className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase border cursor-pointer transition-all ${
                          fitavDirectoryResultTab === 'update'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40'
                            : 'bg-[#ffffff] dark:bg-neutral-950 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-800 hover:text-amber-600 dark:hover:text-amber-300'
                        }`}
                      >
                        Da aggiornare ({updateItems.length})
                      </button>
                    </div>

                    {selectableItems.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setFitavDirectoryItems((prev) =>
                              prev.map((it, i) => (visibleSelectableIndexes.has(i) ? { ...it, selected: true } : it))
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-[10px] font-black text-cyan-700 dark:text-cyan-400 uppercase cursor-pointer"
                        >
                          Seleziona visibili ({visibleSelectableIndexes.size})
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setFitavDirectoryItems((prev) =>
                              prev.map((it, i) => (visibleSelectableIndexes.has(i) ? { ...it, selected: false } : it))
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700 text-[10px] font-black text-neutral-700 dark:text-neutral-300 uppercase cursor-pointer"
                        >
                          Deseleziona visibili
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-3 custom-scrollbar">
                {fitavDirectoryError && (
                  <div className="bg-red-500/10 border border-red-500/40 rounded-xl p-3 text-xs text-red-600 dark:text-red-400 flex items-center gap-2">
                    <i className="fas fa-exclamation-triangle"></i>
                    <span>{fitavDirectoryError}</span>
                  </div>
                )}

                {fitavDirectoryLoading ? (
                  <div className="py-16 text-center space-y-3">
                    <i className="fas fa-globe fa-spin text-3xl text-cyan-600 dark:text-cyan-400"></i>
                    <p className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase">Consultazione Banca Dati FITAV...</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">Confronto di nuovi tesserati, date di nascita, società e categorie con l&apos;archivio dell&apos;app.</p>
                  </div>
                ) : visibleItems.length === 0 ? (
                  <div className="py-14 text-center space-y-2 max-w-md mx-auto">
                    <i className="fas fa-address-book text-3xl text-neutral-400 dark:text-neutral-600"></i>
                    <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">
                      {fitavDirectoryMeta
                        ? fitavDirectoryResultTab === 'new'
                          ? 'Nessun nuovo tiratore da aggiungere in questo elenco.'
                          : fitavDirectoryResultTab === 'update'
                            ? 'Nessun tiratore con dati da aggiornare in questo elenco.'
                            : 'Tutto allineato! Nessun tiratore nuovo o da aggiornare.'
                        : 'Cerca un tiratore o scegli una regione o una società per consultare la Banca Dati FITAV.'}
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {fitavDirectoryMeta && !fitavDirectoryShowUnchanged && fitavDirectoryMeta.totalUnchanged > 0
                        ? `${fitavDirectoryMeta.totalUnchanged} tiratori risultano già allineati ai dati ufficiali FITAV.`
                        : 'Attiva "Mostra anche tiratori già allineati" per verificare l\'intero elenco.'}
                    </p>
                  </div>
                ) : (
                  visibleItems.map(({ item, idx }) => {
                    const isNew = item.status === 'new';
                    const isUpdate = item.status === 'update';
                    const isUnchanged = item.status === 'unchanged';
                    const cardClass = isUnchanged
                      ? 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/40 opacity-85'
                      : isUpdate
                        ? item.selected
                          ? 'border-amber-500/40 bg-amber-500/5 dark:bg-amber-950/10'
                          : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/40 opacity-85'
                        : item.selected
                          ? 'border-cyan-500/40 bg-cyan-500/5 dark:bg-cyan-950/10'
                          : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/40 opacity-85';

                    return (
                      <div
                        key={`${item.shooter_code || idx}-${idx}`}
                        className={`rounded-2xl border p-3.5 sm:p-4 space-y-3 transition-all ${cardClass}`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="font-mono text-xs font-black bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-orange-600 dark:text-orange-400 px-2 py-0.5 rounded-lg uppercase">
                              {item.shooter_code || 'SENZA CODICE'}
                            </span>
                            <span className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase truncate">
                              {item.fullName || `${item.surname} ${item.name}`}
                            </span>
                            {item.region && (
                              <span className="px-2 py-0.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 text-[10px] font-bold uppercase">
                                {item.region}
                              </span>
                            )}
                            {isUnchanged ? (
                              <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-[10px] font-black uppercase">
                                Già allineato
                              </span>
                            ) : isUpdate ? (
                              <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[10px] font-black uppercase">
                                Da aggiornare
                              </span>
                            ) : item.possibleHomonym ? (
                              <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[10px] font-black uppercase">
                                Omonimo senza codice in archivio
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-700 dark:text-cyan-400 text-[10px] font-black uppercase">
                                Nuovo in app
                              </span>
                            )}
                            {item.hasPendingSchedule && (
                              <span className="px-2 py-0.5 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-[10px] font-black uppercase flex items-center gap-1">
                                <i className="fas fa-clock text-[9px]"></i>
                                Categoria programmata attiva — protetta
                              </span>
                            )}
                          </div>

                          {(isNew || isUpdate) && (
                            <button
                              type="button"
                              onClick={() => updateDirItem(idx, { selected: !item.selected })}
                              className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase border cursor-pointer transition-all shrink-0 self-start sm:self-center flex items-center gap-1.5 ${
                                item.selected
                                  ? isUpdate
                                    ? 'bg-amber-600 text-[#ffffff] border-amber-500'
                                    : 'bg-cyan-600 text-[#ffffff] border-cyan-500'
                                  : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700'
                              }`}
                            >
                              <i className={`fas ${item.selected ? 'fa-check-square' : 'fa-square'}`}></i>
                              <span>{item.selected ? (isUpdate ? 'Aggiorna' : 'Selezionato') : 'Ignora'}</span>
                            </button>
                          )}
                        </div>

                        {isUpdate && Array.isArray(item.changes) && item.changes.length > 0 && (
                          <div className="space-y-2">
                            {item.existingUser?.shooter_code && (
                              <div className="text-[11px] text-neutral-500 dark:text-neutral-400 flex flex-wrap items-center gap-2">
                                <span>Corrispondenza verificata per codice tiratore:</span>
                                <span className="font-mono font-bold text-orange-600 dark:text-orange-400">FITAV {item.shooter_code}</span>
                                <i className="fas fa-equals text-[9px] text-emerald-600 dark:text-emerald-400"></i>
                                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">App {item.existingUser.shooter_code}</span>
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase mr-1">Campi da aggiornare:</span>
                              {item.changes.map((ch: any) => (
                                <span
                                  key={`${idx}-chip-${ch.field}`}
                                  className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[10px] font-bold uppercase"
                                >
                                  {ch.label}
                                </span>
                              ))}
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                              {item.changes.map((ch: any) => (
                                <div
                                  key={`${idx}-diff-${ch.field}`}
                                  className="rounded-xl bg-[#ffffff] dark:bg-neutral-950/80 border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs space-y-1"
                                >
                                  <div className="text-[10px] font-black text-amber-700 dark:text-amber-300 uppercase tracking-wider">{ch.label}</div>
                                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                                    <span className="text-neutral-600 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-900 px-2 py-0.5 rounded border border-neutral-200 dark:border-neutral-800">
                                      App: {formatDiffValue(ch.field, ch.oldValue)}
                                    </span>
                                    <i className="fas fa-arrow-right text-amber-600 dark:text-amber-400 text-[10px]"></i>
                                    <span className="text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30 font-bold">
                                      FITAV: {formatDiffValue(ch.field, ch.newValue)}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                            <p className="text-[10px] text-neutral-500 dark:text-neutral-400">
                              Email, password, telefono, avatar e attrezzatura esistenti non verranno toccati.
                            </p>
                          </div>
                        )}

                        {isUnchanged && item.existingUser && (
                          <div className="text-xs text-neutral-700 dark:text-neutral-300 bg-[#ffffff] dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 rounded-xl p-2.5 flex flex-wrap items-center gap-3">
                            <span>
                              <strong className="text-emerald-600 dark:text-emerald-400">Archivio App:</strong> {item.existingUser.surname} {item.existingUser.name}
                              {item.existingUser.shooter_code && (
                                <span className="ml-1.5 font-mono text-[11px] font-bold text-orange-600 dark:text-orange-400">({item.existingUser.shooter_code})</span>
                              )}
                            </span>
                            {item.existingUser.society && <span className="text-neutral-500 dark:text-neutral-400">• {item.existingUser.society}</span>}
                            {item.existingUser.birth_date && <span className="text-neutral-500 dark:text-neutral-400">• {formatDateIt(item.existingUser.birth_date)}</span>}
                            {item.existingUser.discipline_categories && (
                              <span className="text-neutral-500 dark:text-neutral-400 font-mono text-[11px]">• {item.existingUser.discipline_categories}</span>
                            )}
                          </div>
                        )}

                        {isNew && item.possibleHomonym && (
                          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200 flex flex-wrap items-center gap-2">
                            <i className="fas fa-exclamation-triangle text-amber-600 dark:text-amber-400"></i>
                            <span>
                              Codice FITAV: <strong className="font-mono text-orange-600 dark:text-orange-300">{item.shooter_code}</strong>. In archivio esiste un omonimo{' '}
                              <strong>{item.possibleHomonym.surname} {item.possibleHomonym.name}</strong>{' '}
                              <strong>senza codice tiratore</strong>
                              {item.possibleHomonym.society ? ` — ${item.possibleHomonym.society}` : ''}. Verifica se si tratta della stessa persona prima di creare un nuovo profilo.
                            </span>
                          </div>
                        )}

                        {isNew && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                            <div>
                              <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase block mb-1">Cognome</label>
                              <input
                                type="text"
                                value={item.surname || ''}
                                onChange={(e) => updateDirItem(idx, { surname: e.target.value })}
                                className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-900 dark:text-[#ffffff] font-bold uppercase focus:border-cyan-500 focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase block mb-1">Nome</label>
                              <input
                                type="text"
                                value={item.name || ''}
                                onChange={(e) => updateDirItem(idx, { name: e.target.value })}
                                className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-900 dark:text-[#ffffff] font-bold uppercase focus:border-cyan-500 focus:outline-none"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <div className="flex items-center justify-between mb-1 gap-2">
                                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase">Società</label>
                                {isSocietyUser ? (
                                  <span className="text-[9px] text-amber-600 dark:text-amber-400 font-bold flex items-center gap-1">
                                    <i className="fas fa-lock"></i> Bloccata
                                  </span>
                                ) : item.society_raw && !item.society_matched ? (
                                  <span className="text-[9px] text-amber-600 dark:text-amber-400 font-bold truncate">
                                    FITAV: {item.society_raw}
                                  </span>
                                ) : item.society_matched ? (
                                  <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-bold">
                                    Abbinata in archivio
                                  </span>
                                ) : null}
                              </div>
                              <input
                                type="text"
                                list={isSocietyUser ? undefined : 'fitav-import-app-societies-datalist'}
                                value={item.society || ''}
                                readOnly={isSocietyUser}
                                disabled={isSocietyUser}
                                onChange={(e) => updateDirItem(idx, { society: e.target.value })}
                                className={`w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3 py-2 text-xs font-bold uppercase focus:border-cyan-500 focus:outline-none ${isSocietyUser ? 'text-neutral-500 dark:text-neutral-400 opacity-75 cursor-not-allowed' : 'text-neutral-900 dark:text-[#ffffff]'}`}
                              />
                            </div>

                            <div>
                              <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase block mb-1">Data di nascita</label>
                              <input
                                type="date"
                                value={item.birth_date || ''}
                                onChange={(e) => updateDirItem(idx, { birth_date: e.target.value })}
                                className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-900 dark:text-[#ffffff] font-bold focus:border-cyan-500 focus:outline-none"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase block mb-1">Qualifica</label>
                              <input
                                type="text"
                                value={item.qualification || ''}
                                onChange={(e) => updateDirItem(idx, { qualification: e.target.value })}
                                className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-900 dark:text-[#ffffff] font-bold uppercase focus:border-cyan-500 focus:outline-none"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <div className="flex items-center justify-between mb-1 gap-2">
                                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase">Email di accesso</label>
                                <span className="text-[9px] text-neutral-500 dark:text-neutral-400">Password iniziale: <strong className="font-mono">{item.shooter_code}</strong></span>
                              </div>
                              <input
                                type="email"
                                value={item.email || ''}
                                onChange={(e) => updateDirItem(idx, { email: e.target.value })}
                                className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-900 dark:text-[#ffffff] font-semibold focus:border-cyan-500 focus:outline-none"
                              />
                            </div>

                            <div className="sm:col-span-2 lg:col-span-4">
                              <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase block mb-1">
                                Categorie per Disciplina (FITAV)
                              </label>
                              <input
                                type="text"
                                value={item.discipline_categories || ''}
                                readOnly={isSocietyUser}
                                disabled={isSocietyUser}
                                onChange={(e) => updateDirItem(idx, { discipline_categories: e.target.value })}
                                className={`w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3 py-2 text-xs font-mono focus:border-cyan-500 focus:outline-none ${isSocietyUser ? 'text-neutral-500 dark:text-neutral-400 opacity-75 cursor-not-allowed' : 'text-neutral-900 dark:text-[#ffffff]'}`}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}

                {!fitavDirectoryLoading && fitavDirectoryMeta?.hasMore && (
                  <div className="pt-2 pb-1 flex flex-col items-center gap-1.5">
                    <button
                      type="button"
                      disabled={fitavDirectoryLoadingMore || fitavDirectoryCreating}
                      onClick={() => runFitavDirectorySearch({ append: true, offset: fitavDirectoryItems.length })}
                      className="px-6 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-cyan-500/40 text-cyan-700 dark:text-cyan-400 text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer disabled:opacity-50 transition-all shadow-lg"
                    >
                      <i className={`fas ${fitavDirectoryLoadingMore ? 'fa-circle-notch fa-spin' : 'fa-plus-circle'}`}></i>
                      <span>
                        {fitavDirectoryLoadingMore
                          ? 'Caricamento altri tiratori...'
                          : `Carica altri (${Math.max(fitavDirectoryMeta.totalFiltered - fitavDirectoryItems.length, 0)} rimanenti)`}
                      </span>
                    </button>
                    <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
                      Caricati {fitavDirectoryItems.length} di {fitavDirectoryMeta.totalFiltered} tiratori. Le selezioni e modifiche già fatte restano salvate.
                    </span>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="p-4 sm:p-5 bg-neutral-50 dark:bg-neutral-950/60 border-t border-neutral-200 dark:border-neutral-800 flex flex-col gap-3 shrink-0">
                {fitavDirectoryCreating && fitavDirectoryProgress && (
                  <div className="w-full space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-cyan-600 dark:text-cyan-400">
                        Invio a blocchi di {FITAV_BATCH_SIZE} — {fitavDirectoryProgress.done} di {fitavDirectoryProgress.total} elaborati
                      </span>
                      <span className="text-neutral-500 dark:text-neutral-400">
                        {fitavDirectoryProgress.total > 0 ? Math.round((fitavDirectoryProgress.done / fitavDirectoryProgress.total) * 100) : 0}%
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                      <div
                        className="h-full bg-cyan-500 transition-all duration-300"
                        style={{
                          width: `${fitavDirectoryProgress.total > 0 ? Math.min(100, Math.round((fitavDirectoryProgress.done / fitavDirectoryProgress.total) * 100)) : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">
                    Selezionati:{' '}
                    <strong className="text-cyan-600 dark:text-cyan-400">{selectedNewCount} nuovi</strong>
                    {' · '}
                    <strong className="text-amber-600 dark:text-amber-300">{selectedUpdateCount} da aggiornare</strong>
                  </span>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={fitavDirectoryCreating}
                      onClick={() => setShowFitavImportModal(false)}
                      className="px-5 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed text-neutral-700 dark:text-neutral-200 text-xs font-black uppercase tracking-wider cursor-pointer"
                    >
                      Chiudi
                    </button>
                    <button
                      type="button"
                      disabled={fitavDirectoryCreating || selectedCount === 0}
                      onClick={handleCreateFromFitavDirectory}
                      className="px-6 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed text-[#ffffff] text-xs font-black uppercase tracking-wider shadow-lg flex items-center gap-2 cursor-pointer"
                    >
                      {fitavDirectoryCreating ? (
                        <>
                          <i className="fas fa-circle-notch fa-spin"></i>{' '}
                          {fitavDirectoryProgress
                            ? `${fitavDirectoryProgress.done}/${fitavDirectoryProgress.total}...`
                            : 'Applicazione...'}
                        </>
                      ) : (
                        <>
                          <i className="fas fa-check-circle"></i> Applica Selezionati ({selectedCount})
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })(), document.body)}

      {showFitavSyncModal && currentUser?.role === 'admin' && createPortal((() => {
        const searchNorm = fitavSyncSearch.trim().toLowerCase();
        const indexed = fitavSyncItems.map((item, idx) => ({ item, idx }));
        const filteredBySearch = searchNorm
          ? indexed.filter(({ item }) =>
              `${item.fullName || ''} ${item.surname || ''} ${item.name || ''} ${item.shooter_code || ''} ${item.society || ''} ${item.region || ''}`
                .toLowerCase()
                .includes(searchNorm)
            )
          : indexed;
        const updateList = filteredBySearch.filter(({ item }) => item.status === 'update');
        const newList = filteredBySearch.filter(({ item }) => item.status === 'new');
        const visibleList = filteredBySearch.filter(({ item }) => {
          if (fitavSyncTab === 'update') return item.status === 'update';
          if (fitavSyncTab === 'new') return item.status === 'new';
          return true;
        });
        const visibleIdxSet = new Set(visibleList.map(({ idx }) => idx));
        const selectedUpdateCount = fitavSyncItems.filter((it) => it.status === 'update' && it.selected).length;
        const selectedNewCount = fitavSyncItems.filter((it) => it.status === 'new' && it.selected).length;
        const selectedTotal = selectedUpdateCount + selectedNewCount;

        const formatDiffValue = (field: string, value: string) => {
          if (!value || value === 'Mancante') return 'Mancante';
          if (field === 'birth_date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDateIt(value);
          return value;
        };

        const toggleSyncItem = (idx: number) => {
          setFitavSyncItems((prev) => {
            const next = [...prev];
            next[idx] = { ...next[idx], selected: !next[idx].selected };
            return next;
          });
        };

        const checkedDateLabel = fitavSyncReport?.checked_at
          ? new Date(fitavSyncReport.checked_at).toLocaleString('it-IT', {
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : null;

        return (
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[9988] flex items-center justify-center p-2 sm:p-4">
            <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 shadow-2xl">
              {/* Header */}
              <div className="bg-neutral-50 dark:bg-neutral-950/60 border-b border-neutral-200 dark:border-neutral-800 p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-2">
                    <i className="fas fa-clipboard-check text-amber-600 dark:text-amber-400"></i>
                    Allineamento Settimanale FITAV
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                    Verifica automatica ogni <strong className="text-neutral-800 dark:text-neutral-200">lunedì alle 08:00</strong> su tutti i tiratori e le società in app (notifica ed email a tutti gli admin).
                  </p>
                  {checkedDateLabel && (
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1 flex flex-wrap items-center gap-2">
                      <span>Ultima verifica: <strong className="text-neutral-900 dark:text-[#ffffff]">{checkedDateLabel}</strong> ({fitavSyncReport.trigger_type === 'weekly' ? 'Automatica' : 'Manuale'})</span>
                      <span>• {fitavSyncReport.total_app_shooters} tiratori e {fitavSyncReport.total_app_societies} società controllate</span>
                      {Number(fitavSyncReport.total_protected || 0) > 0 && (
                        <span className="px-2 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                          {fitavSyncReport.total_protected} protetti da cambio programmato
                        </span>
                      )}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    disabled={fitavSyncRunning || fitavSyncApplying}
                    onClick={() => handleRunFitavSyncNow(false)}
                    className="px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-700 dark:text-cyan-400 text-[10px] font-black uppercase flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <i className={`fas ${fitavSyncRunning ? 'fa-circle-notch fa-spin' : 'fa-sync-alt'}`}></i>
                    <span>{fitavSyncRunning ? 'Verifica...' : 'Esegui verifica ora'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowFitavSyncModal(false)}
                    className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 text-neutral-500 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 transition-all flex items-center justify-center cursor-pointer"
                  >
                    <i className="fas fa-times"></i>
                  </button>
                </div>
              </div>

              {/* Filter Bar */}
              {fitavSyncItems.length > 0 && (
                <div className="bg-neutral-50/70 dark:bg-neutral-900/70 border-b border-neutral-200 dark:border-neutral-800 p-3.5 sm:p-4 space-y-3 shrink-0">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFitavSyncTab('all')}
                        className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase border cursor-pointer transition-all ${
                          fitavSyncTab === 'all'
                            ? 'bg-neutral-900 dark:bg-neutral-800 text-[#ffffff] border-neutral-900 dark:border-neutral-600'
                            : 'bg-[#ffffff] dark:bg-neutral-950 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-800 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                        }`}
                      >
                        Tutti ({filteredBySearch.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setFitavSyncTab('update')}
                        className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase border cursor-pointer transition-all ${
                          fitavSyncTab === 'update'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40'
                            : 'bg-[#ffffff] dark:bg-neutral-950 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-800 hover:text-amber-600 dark:hover:text-amber-300'
                        }`}
                      >
                        Da aggiornare ({updateList.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setFitavSyncTab('new')}
                        className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase border cursor-pointer transition-all ${
                          fitavSyncTab === 'new'
                            ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 border-cyan-500/40'
                            : 'bg-[#ffffff] dark:bg-neutral-950 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-800 hover:text-cyan-600 dark:hover:text-cyan-400'
                        }`}
                      >
                        Nuovi ({newList.length})
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <i className="fas fa-search absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 text-[10px]"></i>
                        <input
                          type="text"
                          value={fitavSyncSearch}
                          onChange={(e) => setFitavSyncSearch(e.target.value)}
                          placeholder="Filtra nome, codice, società..."
                          className="bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-lg pl-7 pr-3 py-1.5 text-xs text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:border-cyan-500 focus:outline-none w-52"
                        />
                      </div>
                      {visibleIdxSet.size > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setFitavSyncItems((prev) =>
                                prev.map((it, i) => (visibleIdxSet.has(i) ? { ...it, selected: true } : it))
                              )
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-[10px] font-black text-cyan-700 dark:text-cyan-400 uppercase cursor-pointer"
                          >
                            Seleziona visibili ({visibleIdxSet.size})
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setFitavSyncItems((prev) =>
                                prev.map((it, i) => (visibleIdxSet.has(i) ? { ...it, selected: false } : it))
                              )
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700 text-[10px] font-black text-neutral-700 dark:text-neutral-300 uppercase cursor-pointer"
                          >
                            Deseleziona
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Body */}
              <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-3 custom-scrollbar">
                {fitavSyncError && (
                  <div className="bg-red-500/10 border border-red-500/40 rounded-xl p-3 text-xs text-red-600 dark:text-red-400 flex items-center gap-2">
                    <i className="fas fa-exclamation-triangle"></i>
                    <span>{fitavSyncError}</span>
                  </div>
                )}

                {fitavSyncRunning || fitavSyncLoading ? (
                  <div className="py-16 text-center space-y-3">
                    <i className="fas fa-globe fa-spin text-3xl text-cyan-600 dark:text-cyan-400"></i>
                    <p className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase">
                      {fitavSyncRunning ? 'Confronto completo con Banca Dati FITAV...' : 'Caricamento ultimo report...'}
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Controllo di tutti i tiratori registrati e delle società presenti in app.
                    </p>
                  </div>
                ) : !fitavSyncReport ? (
                  <div className="py-14 text-center space-y-3 max-w-md mx-auto">
                    <i className="fas fa-calendar-check text-3xl text-neutral-400 dark:text-neutral-600"></i>
                    <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">Nessuna verifica ancora eseguita</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Il primo controllo automatico partirà lunedì alle 08:00. Puoi anche cliccare <strong className="text-cyan-600 dark:text-cyan-400">Esegui verifica ora</strong> per controllare subito.
                    </p>
                  </div>
                ) : visibleList.length === 0 ? (
                  <div className="py-14 text-center space-y-2 max-w-md mx-auto">
                    <i className="fas fa-check-circle text-3xl text-emerald-600 dark:text-emerald-400"></i>
                    <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">
                      {fitavSyncItems.length === 0
                        ? 'Tutto allineato con la Banca Dati FITAV!'
                        : 'Nessun risultato per i filtri selezionati.'}
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {fitavSyncItems.length === 0
                        ? 'Non ci sono tiratori nuovi o dati disallineati da applicare al momento.'
                        : 'Prova a cambiare filtro o ricerca per visualizzare gli altri nominativi.'}
                    </p>
                  </div>
                ) : (
                  visibleList.slice(0, fitavSyncVisibleLimit).map(({ item, idx }) => {
                    const isUpdate = item.status === 'update';
                    return (
                      <div
                        key={`sync-${item.shooter_code}-${idx}`}
                        className={`rounded-2xl border p-3.5 sm:p-4 space-y-2.5 transition-all ${
                          isUpdate
                            ? item.selected
                              ? 'border-amber-500/40 bg-amber-500/5 dark:bg-amber-950/10'
                              : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/40 opacity-80'
                            : item.selected
                              ? 'border-cyan-500/40 bg-cyan-500/5 dark:bg-cyan-950/10'
                              : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/40 opacity-80'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="font-mono text-xs font-black bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-orange-600 dark:text-orange-400 px-2 py-0.5 rounded-lg uppercase">
                              {item.shooter_code}
                            </span>
                            <span className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase truncate">
                              {item.fullName || `${item.surname} ${item.name}`}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase border ${
                                isUpdate
                                  ? 'bg-amber-500/15 border-amber-500/30 text-amber-700 dark:text-amber-300'
                                  : item.possibleHomonym
                                    ? 'bg-amber-500/15 border-amber-500/30 text-amber-700 dark:text-amber-300'
                                    : 'bg-cyan-500/15 border-cyan-500/30 text-cyan-700 dark:text-cyan-400'
                              }`}
                            >
                              {isUpdate ? 'Da aggiornare' : item.possibleHomonym ? 'Omonimo senza codice' : 'Nuovo in app'}
                            </span>
                            {item.society && (
                              <span className="px-2 py-0.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 text-[10px] font-bold uppercase">
                                {item.society}
                              </span>
                            )}
                            {item.hasPendingSchedule && (
                              <span className="px-2 py-0.5 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-[10px] font-black uppercase flex items-center gap-1">
                                <i className="fas fa-clock text-[9px]"></i>
                                Protetto da cambio programmato
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleSyncItem(idx)}
                            className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase border cursor-pointer transition-all shrink-0 self-start sm:self-center flex items-center gap-1.5 ${
                              item.selected
                                ? isUpdate
                                  ? 'bg-amber-600 text-[#ffffff] border-amber-500'
                                  : 'bg-cyan-600 text-[#ffffff] border-cyan-500'
                                : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700'
                            }`}
                          >
                            <i className={`fas ${item.selected ? 'fa-check-square' : 'fa-square'}`}></i>
                            <span>{item.selected ? (isUpdate ? 'Aggiorna' : 'Importa') : 'Ignora'}</span>
                          </button>
                        </div>

                        {isUpdate && Array.isArray(item.changes) && item.changes.length > 0 ? (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {item.changes.map((ch: any) => (
                              <div key={`sync-ch-${idx}-${ch.field}`} className="rounded-xl bg-[#ffffff] dark:bg-neutral-950/80 border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs space-y-1">
                                <div className="text-[10px] font-black text-amber-700 dark:text-amber-300 uppercase tracking-wider">{ch.label}</div>
                                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                                  <span className="text-neutral-600 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-900 px-2 py-0.5 rounded border border-neutral-200 dark:border-neutral-800">
                                    App: {formatDiffValue(ch.field, ch.oldValue)}
                                  </span>
                                  <i className="fas fa-arrow-right text-amber-600 dark:text-amber-400 text-[10px]"></i>
                                  <span className="text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30 font-bold">
                                    FITAV: {formatDiffValue(ch.field, ch.newValue)}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-700 dark:text-neutral-300 bg-[#ffffff] dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3 py-2">
                            {item.birth_date && <span>Nascita: <strong className="text-neutral-900 dark:text-[#ffffff]">{formatDateIt(item.birth_date)}</strong></span>}
                            {item.qualification && <span>Qualifica: <strong className="text-neutral-900 dark:text-[#ffffff]">{item.qualification}</strong></span>}
                            {item.discipline_categories && <span className="font-mono text-[11px]">Cat: <strong className="text-cyan-600 dark:text-cyan-400">{item.discipline_categories}</strong></span>}
                            {item.email && <span className="text-neutral-500 dark:text-neutral-400">Email suggerita: {item.email}</span>}
                          </div>
                        )}

                        {isUpdate && item.existingUser?.shooter_code && (
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 flex flex-wrap items-center gap-2 px-1">
                            <span>Corrispondenza verificata per codice tiratore:</span>
                            <span className="font-mono font-bold text-orange-600 dark:text-orange-400">FITAV {item.shooter_code}</span>
                            <i className="fas fa-equals text-[9px] text-emerald-600 dark:text-emerald-400"></i>
                            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">App {item.existingUser.shooter_code}</span>
                          </div>
                        )}

                        {!isUpdate && item.possibleHomonym && (
                          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200 flex items-center gap-2">
                            <i className="fas fa-exclamation-triangle text-amber-600 dark:text-amber-400"></i>
                            <span>
                              Codice FITAV: <strong className="font-mono text-orange-600 dark:text-orange-300">{item.shooter_code}</strong>. In archivio esiste un omonimo{' '}
                              <strong>{item.possibleHomonym.surname} {item.possibleHomonym.name}</strong>{' '}
                              <strong>senza codice tiratore</strong>
                              {item.possibleHomonym.society ? ` — ${item.possibleHomonym.society}` : ''}.
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
                {visibleList.length > fitavSyncVisibleLimit && (
                  <div className="pt-2 pb-1 flex flex-col items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFitavSyncVisibleLimit((prev) => prev + 80)}
                      className="px-5 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700 text-cyan-700 dark:text-cyan-300 text-xs font-black uppercase tracking-wider cursor-pointer transition-all"
                    >
                      Mostra altri ({visibleList.length - fitavSyncVisibleLimit} rimanenti)
                    </button>
                    <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
                      Visualizzati {fitavSyncVisibleLimit} di {visibleList.length} (le selezioni valgono su tutti i {visibleList.length} filtrati)
                    </span>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="p-4 sm:p-5 bg-neutral-50 dark:bg-neutral-950/60 border-t border-neutral-200 dark:border-neutral-800 flex flex-col gap-3 shrink-0">
                {fitavSyncApplying && fitavSyncProgress && (
                  <div className="w-full space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-emerald-600 dark:text-emerald-400">
                        Invio a blocchi di {FITAV_BATCH_SIZE} — {fitavSyncProgress.done} di {fitavSyncProgress.total} elaborati
                      </span>
                      <span className="text-neutral-500 dark:text-neutral-400">
                        {fitavSyncProgress.total > 0 ? Math.round((fitavSyncProgress.done / fitavSyncProgress.total) * 100) : 0}%
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-300"
                        style={{
                          width: `${fitavSyncProgress.total > 0 ? Math.min(100, Math.round((fitavSyncProgress.done / fitavSyncProgress.total) * 100)) : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">
                    Pronti: <strong className="text-amber-600 dark:text-amber-300">{selectedUpdateCount} da aggiornare</strong>
                    {' · '}
                    <strong className="text-cyan-600 dark:text-cyan-400">{selectedNewCount} nuovi</strong>
                  </span>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={fitavSyncApplying}
                      onClick={() => setShowFitavSyncModal(false)}
                      className="px-5 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed text-neutral-700 dark:text-neutral-200 text-xs font-black uppercase tracking-wider cursor-pointer"
                    >
                      Chiudi
                    </button>
                    <button
                      type="button"
                      disabled={fitavSyncApplying || fitavSyncRunning || selectedTotal === 0}
                      onClick={handleApplyFitavSyncItems}
                      className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-[#ffffff] text-xs font-black uppercase tracking-wider shadow-lg flex items-center gap-2 cursor-pointer"
                    >
                      {fitavSyncApplying ? (
                        <>
                          <i className="fas fa-circle-notch fa-spin"></i>{' '}
                          {fitavSyncProgress
                            ? `${fitavSyncProgress.done}/${fitavSyncProgress.total}...`
                            : 'Applicazione...'}
                        </>
                      ) : (
                        <>
                          <i className="fas fa-check-double"></i> Applica Tutti i Selezionati ({selectedTotal})
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })(), document.body)}

      {successPopupDetails && createPortal(
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[1300] flex items-center justify-center p-4">
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-emerald-500/30 rounded-2xl p-6 sm:p-8 w-full max-w-md shadow-[0_0_50px_rgba(16,185,129,0.15)] animate-in zoom-in-95 duration-200 max-h-[85vh] flex flex-col">
            <div className="flex flex-col items-center text-center mb-5">
              <div className="w-14 h-14 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-3 shadow-[0_0_20px_rgba(16,185,129,0.1)]">
                <i className="fas fa-check-circle text-2xl"></i>
              </div>
              <h3 className="text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight">
                {language === 'it' ? 'Modifica Completata' : 'Update Successful'}
              </h3>
              <p className="text-neutral-500 dark:text-neutral-400 text-xs mt-1 uppercase tracking-wider font-bold">
                {successPopupDetails.userName}
              </p>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar my-2 space-y-3 pr-1">
              <p className="text-[10px] font-black uppercase text-neutral-500 dark:text-neutral-400 tracking-wider">
                {language === 'it' ? 'Dettaglio variazioni:' : 'Changes details:'}
              </p>
              
              {successPopupDetails.changes.length === 0 ? (
                <div className="bg-neutral-50 dark:bg-neutral-950/40 border border-neutral-200 dark:border-neutral-800 p-4 rounded-2xl text-center">
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {language === 'it' ? 'Nessun campo modificato.' : 'No fields changed.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {successPopupDetails.changes.map((ch: any, i: number) => (
                    <div key={i} className="bg-neutral-50 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-3 flex flex-col gap-1.5 hover:border-neutral-300 dark:hover:border-neutral-700 transition-colors">
                      <div className="flex justify-between items-center text-[10px] font-black text-orange-600 dark:text-orange-500 uppercase tracking-widest">
                        <span>{ch.label}</span>
                      </div>
                      <div className="grid grid-cols-11 gap-1 items-center text-xs">
                        <div className="col-span-5 text-neutral-600 dark:text-neutral-300 font-medium line-through bg-red-500/10 border border-red-500/20 px-2 py-1 rounded-lg truncate text-center" title={ch.old}>
                          {ch.old}
                        </div>
                        <div className="col-span-1 text-center text-neutral-400">
                          <i className="fas fa-arrow-right text-[10px]"></i>
                        </div>
                        <div className="col-span-5 text-emerald-700 dark:text-emerald-400 font-bold bg-emerald-500/10 border border-emerald-500/20 px-2 py-1 rounded-lg truncate text-center" title={ch.new}>
                          {ch.new}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-5 pt-3 border-t border-neutral-200 dark:border-neutral-800 shrink-0">
              <button 
                onClick={() => setSuccessPopupDetails(null)} 
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-[#ffffff] font-black py-3.5 rounded-2xl transition-all uppercase text-xs tracking-widest active:scale-[0.98] shadow-lg shadow-emerald-500/10 hover:shadow-emerald-500/20"
              >
                {language === 'it' ? 'Chiudi e continua' : 'Close and continue'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {showUserForm && (() => {
        const isSocietyReadOnly = currentUser?.role === 'society' && !!editingUser;
        const isSocietyCreating = currentUser?.role === 'society' && !editingUser;
        const isNonFitav = isCacciatore || isAmatore;
        return createPortal(
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[1200] flex items-center justify-center p-4">
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-300 flex flex-col max-h-[90vh]">
            <div className="p-6 sm:p-8 border-b border-neutral-200 dark:border-neutral-800 flex justify-between items-center bg-neutral-50 dark:bg-neutral-950/60 shrink-0">
              <h3 className="text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-2">
                <i className={`fas ${isSocietyReadOnly ? 'fa-id-card' : editingUser ? 'fa-user-edit' : 'fa-user-plus'} text-orange-500`}></i> 
                {editingUser 
                  ? (currentUser?.role === 'society' ? 'Scheda Tiratore (sola lettura)' : t('edit_user_title')) 
                  : (currentUser?.role === 'society' ? t('new_shooter_title') : t('new_user_title'))}
              </h3>
              <button onClick={() => { setShowUserForm(false); setEditingUser(null); setName(''); setSurname(''); setEmail(''); setPassword(''); setRole('user'); setCategory(''); setQualification(''); setShooterCode(''); setUserAvatar(''); setBirthDate(''); setPhone(''); setIsCacciatore(false); setIsAmatore(false); }} className="w-10 h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 flex items-center justify-center hover:bg-red-500 hover:text-[#ffffff] transition-all active:scale-95 shadow-lg border border-neutral-200 dark:border-neutral-700">
                <i className="fas fa-times"></i>
              </button>
            </div>
            
            <div className="p-6 sm:p-8 overflow-y-auto custom-scrollbar flex-1">
              <form id="admin-user-form" onSubmit={handleSubmit} className="space-y-6">

                {isSocietyCreating && (
                  <div className="rounded-2xl bg-cyan-500/10 border border-cyan-500/30 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 text-xs text-neutral-700 dark:text-neutral-300">
                      <i className="fas fa-info-circle text-cyan-600 dark:text-cyan-400 mt-0.5 shrink-0"></i>
                      <span>
                        Da questo modulo puoi inserire manualmente solo un <strong className="text-neutral-900 dark:text-[#ffffff]">Cacciatore (CA)</strong> o un <strong className="text-neutral-900 dark:text-[#ffffff]">Amatore (AMA)</strong>.
                        {canFitavImport
                          ? ' Per aggiungere un tiratore con codice FITAV, usa la ricerca ufficiale.'
                          : " Per aggiungere un tiratore con codice FITAV, contatta l'amministratore."}
                      </span>
                    </div>
                    {canFitavImport && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowUserForm(false);
                          setEditingUser(null);
                          openFitavImportModal({ showUnchanged: false, autoSearch: true });
                        }}
                        className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-[#ffffff] text-[10px] font-black uppercase tracking-wider shrink-0 flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <i className="fas fa-cloud-download-alt"></i>
                        <span>Importa da FITAV</span>
                      </button>
                    )}
                  </div>
                )}

                {isSocietyReadOnly && (
                  <div className="rounded-2xl bg-neutral-50 dark:bg-neutral-950 border border-amber-500/30 p-3.5 flex items-start gap-2.5 text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
                    <i className="fas fa-lock text-amber-500 mt-0.5 shrink-0"></i>
                    <span>
                      I dati anagrafici e di contatto del tiratore sono in <strong className="text-neutral-900 dark:text-[#ffffff]">sola lettura</strong>. Per i tiratori tesserati puoi aggiornare le sole <strong className="text-neutral-900 dark:text-[#ffffff]">Discipline Categories</strong> tramite il tasto <strong className="text-cyan-600 dark:text-cyan-400">Aggiorna da FITAV</strong>.
                    </span>
                  </div>
                )}

                <div className="flex flex-col items-center mb-6">
            <div className="relative group">
              <div className="w-24 h-24 rounded-full bg-neutral-100 dark:bg-neutral-900 border-2 border-neutral-200 dark:border-neutral-800 overflow-hidden flex items-center justify-center mb-2">
                {userAvatar ? (
                  <img src={userAvatar} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  <i className="fas fa-user text-4xl text-neutral-400 dark:text-neutral-500"></i>
                )}
              </div>
              {!isSocietyReadOnly && (
                <label className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity rounded-full cursor-pointer">
                  <i className="fas fa-camera text-[#ffffff] text-xl"></i>
                  <input type="file" accept="image/*" className="hidden" onChange={handleUserAvatarChange} />
                </label>
              )}
            </div>
            {!isSocietyReadOnly && (
              <span className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">{t('profile_photo')} (Max 2MB)</span>
            )}
          </div>

          <div className="space-y-4 mb-6">
            {/* Row 0 (Society Create): Tipologia inserimento manuale Cacciatore / Amatore */}
            {isSocietyCreating && (
              <div>
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1 block mb-1.5">Tipologia inserimento manuale *</label>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800">
                  <button
                    type="button"
                    onClick={() => {
                      setIsCacciatore(true);
                      setIsAmatore(false);
                      setIsInternational(false);
                      setCategory('Cacciatore');
                      setQualification('Cacciatori');
                      setSociety(currentUser?.society || '');
                    }}
                    className={`py-2.5 px-3 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer ${
                      isCacciatore
                        ? 'bg-orange-600 text-[#ffffff] shadow-sm'
                        : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                    }`}
                  >
                    <i className="fas fa-feather-alt"></i>
                    <span>Cacciatore (CA)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsCacciatore(false);
                      setIsAmatore(true);
                      setIsInternational(false);
                      setCategory('Amatore');
                      setQualification('Amatori');
                      setSociety(currentUser?.society || '');
                    }}
                    className={`py-2.5 px-3 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer ${
                      isAmatore
                        ? 'bg-orange-600 text-[#ffffff] shadow-sm'
                        : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                    }`}
                  >
                    <i className="fas fa-user-friends"></i>
                    <span>Amatore (AMA)</span>
                  </button>
                </div>
              </div>
            )}

            {/* Row 1: Ruolo, Società, Codice */}
            <div className={`grid grid-cols-1 ${currentUser?.role !== 'society' ? 'md:grid-cols-3' : 'md:grid-cols-2'} gap-4`}>
              {currentUser?.role !== 'society' && (() => {
                const isCurrentSuperAdmin = isSuperAdminAccount(currentUser);
                const editingIsSuperAdmin = !!editingUser && isSuperAdminAccount(editingUser);
                const canChangeRole = isCurrentSuperAdmin && !editingIsSuperAdmin;
                return (
                  <div>
                    <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('role')}</label>
                    <select 
                      value={role} 
                      onChange={e => setRole(e.target.value)} 
                      disabled={editingUser ? !canChangeRole : false}
                      className={`w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all appearance-none ${(editingUser && !canChangeRole) ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                      <option value="user">{t('shooter')}</option>
                      <option value="society">{t('club_label')}</option>
                      {(isCurrentSuperAdmin || role === 'admin') && (
                        <option value="admin">{editingIsSuperAdmin ? 'Super Admin' : t('admin')}</option>
                      )}
                    </select>
                    {editingIsSuperAdmin ? (
                      <p className="text-[10px] text-amber-600 dark:text-amber-400/90 mt-1 ml-1 flex items-center gap-1">
                        <i className="fas fa-crown text-[9px]"></i> Il ruolo Super Admin non può essere modificato.
                      </p>
                    ) : !isCurrentSuperAdmin ? (
                      <p className="text-[10px] text-neutral-500 dark:text-neutral-400 mt-1 ml-1 flex items-center gap-1">
                        <i className="fas fa-lock text-[9px]"></i> {editingUser ? 'Solo il Super Admin può modificare i ruoli.' : 'Solo il Super Admin può assegnare il ruolo Admin.'}
                      </p>
                    ) : null}
                  </div>
                );
              })()}
              <div>
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('club')}</label>
                <SocietySearch 
                  value={society}
                  onChange={setSociety}
                  societies={societies}
                  placeholder={t('select_dot')}
                  disabled={currentUser?.role === 'society' || isNonFitav}
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">
                    {role === 'society' ? `${t('club_code_required')} *` : isNonFitav ? `${t('shooter_code')}` : `${t('shooter_code')} *`}
                  </label>
                  {currentUser?.role === 'admin' && role !== 'society' && !isNonFitav && (shooterCode.trim() || (name.trim() && surname.trim())) && (
                    <button
                      type="button"
                      onClick={() =>
                        handleRunFitavLookup({
                          shooters: [
                            {
                              id: editingUser?.id ?? null,
                              name,
                              surname,
                              shooter_code: shooterCode,
                              email,
                              society,
                              birth_date: birthDate,
                              category,
                              qualification,
                              discipline_categories: disciplineCategories,
                            }
                          ]
                        })
                      }
                      className="text-[10px] font-black uppercase text-cyan-600 dark:text-cyan-400 hover:text-cyan-500 dark:hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                      title="Cerca Società, Data di nascita e Categorie su FITAV.it"
                    >
                      <i className="fas fa-globe"></i> Cerca su FITAV
                    </button>
                  )}
                </div>
                <input 
                  type="text" 
                  required={(role === 'user' || role === 'society') && !isNonFitav} 
                  value={shooterCode} 
                  onChange={e => setShooterCode(role === 'user' ? e.target.value.toUpperCase() : e.target.value)} 
                  disabled={currentUser?.role === 'society' || isNonFitav}
                  pattern={(role === 'user' && !isNonFitav) ? "[A-Z]{3}\\d{2}[A-Z]{2}\\d{2}" : undefined}
                  title={(role === 'user' && !isNonFitav) ? t('shooter_code_format_title') : undefined}
                  placeholder={role === 'user' ? (isNonFitav ? 'Generato automaticamente' : t('shooter_code_placeholder')) : ""}
                  className={`w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 text-sm focus:border-orange-600 outline-none transition-all ${currentUser?.role === 'society' || isNonFitav ? 'opacity-60 cursor-not-allowed' : ''} ${role === 'user' ? 'uppercase' : ''}`} 
                />
              </div>
            </div>

            {/* Row 2: Nome, Cognome */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className={role === 'society' ? 'md:col-span-2' : ''}>
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{role === 'society' ? t('society_name') : t('name')}</label>
                <input 
                  type="text" 
                  required 
                  value={name} 
                  onChange={e => setName(e.target.value)} 
                  disabled={isSocietyReadOnly}
                  readOnly={isSocietyReadOnly}
                  className={`w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all min-w-0 ${isSocietyReadOnly ? 'opacity-70 cursor-not-allowed' : ''}`} 
                />
              </div>
              {role !== 'society' && (
                <div>
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('surname')}</label>
                  <input 
                    type="text" 
                    required 
                    value={surname} 
                    onChange={e => setSurname(e.target.value)} 
                    disabled={isSocietyReadOnly}
                    readOnly={isSocietyReadOnly}
                    className={`w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all min-w-0 ${isSocietyReadOnly ? 'opacity-70 cursor-not-allowed' : ''}`} 
                  />
                </div>
              )}
            </div>

            {/* Equipment Row */}
            {role !== 'society' && (
              <div className="bg-neutral-50 dark:bg-neutral-950/50 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 space-y-4">
                <h4 className="text-[10px] font-black text-orange-600 dark:text-orange-500 uppercase tracking-[0.2em] flex items-center gap-2 mb-2">
                  <i className="fas fa-crosshairs"></i> {t('equipment_label')}
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('shotgun_brand')}</label>
                    <select 
                      value={shotgunBrand} 
                      disabled={isSocietyReadOnly}
                      onChange={e => setShotgunBrand(e.target.value)} 
                      className={`w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all appearance-none ${isSocietyReadOnly ? 'opacity-60 cursor-not-allowed' : ''}`}
                    >
                      <option value="">{t('select_dot')}</option>
                      {SHOTGUN_BRANDS.map(brand => (
                        <option key={brand} value={brand}>{brand}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('shotgun_model')}</label>
                    <input 
                      type="text" 
                      value={shotgunModel} 
                      disabled={isSocietyReadOnly}
                      readOnly={isSocietyReadOnly}
                      onChange={e => setShotgunModel(e.target.value)} 
                      placeholder={t('shotgun_model_placeholder')}
                      className={`w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 text-sm focus:border-orange-600 outline-none transition-all ${isSocietyReadOnly ? 'opacity-60 cursor-not-allowed' : ''}`} 
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('cartridge_brand')}</label>
                    <select 
                      value={cartridgeBrand} 
                      disabled={isSocietyReadOnly}
                      onChange={e => setCartridgeBrand(e.target.value)} 
                      className={`w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all appearance-none ${isSocietyReadOnly ? 'opacity-60 cursor-not-allowed' : ''}`}
                    >
                      <option value="">{t('select_dot')}</option>
                      {CARTRIDGE_BRANDS.map(brand => (
                        <option key={brand} value={brand}>{brand}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('cartridge_model')}</label>
                    <input 
                      type="text" 
                      value={cartridgeModel} 
                      disabled={isSocietyReadOnly}
                      readOnly={isSocietyReadOnly}
                      onChange={e => setCartridgeModel(e.target.value)} 
                      placeholder={t('cartridge_model_placeholder')}
                      className={`w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 text-sm focus:border-orange-600 outline-none transition-all ${isSocietyReadOnly ? 'opacity-60 cursor-not-allowed' : ''}`} 
                    />
                  </div>
                </div>
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('birth_date')}</label>
                <input 
                  type="text" 
                  inputMode="numeric"
                  placeholder="GG/MM/AAAA"
                  value={birthDateDisplay} 
                  onChange={e => handleBirthDateChange(e.target.value)} 
                  disabled={isSocietyReadOnly}
                  readOnly={isSocietyReadOnly}
                  className={`w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all min-w-0 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 ${isSocietyReadOnly ? 'opacity-70 cursor-not-allowed' : ''}`} 
                />
              </div>
              <div>
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1 flex items-center justify-between gap-2">
                  <span>{t('phone')}</span>
                  {editingUser && isMaskedValue(phone) && (currentUser?.role === 'admin' || currentUser?.role === 'society') && (
                    <button
                      type="button"
                      onClick={() => setEditRevealModal({ field: 'phone', loading: false, error: null })}
                      className="text-[9px] font-black uppercase tracking-wide text-orange-600 dark:text-orange-400 hover:text-orange-500 dark:hover:text-orange-300 cursor-pointer flex items-center gap-1"
                    >
                      <i className="fas fa-eye text-[9px]"></i> Mostra
                    </button>
                  )}
                </label>
                <input 
                  type="tel" 
                  value={phone} 
                  onChange={e => setPhone(e.target.value)} 
                  disabled={currentUser?.role === 'society'}
                  readOnly={currentUser?.role === 'society' || (!!editingUser && isMaskedValue(phone))}
                  className={`w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all min-w-0 ${(currentUser?.role === 'society' || (!!editingUser && isMaskedValue(phone))) ? 'opacity-70 cursor-not-allowed font-mono' : ''}`} 
                />
                {editingUser && isMaskedValue(phone) && (
                  <p className="text-[10px] text-neutral-500 dark:text-neutral-400 mt-1 ml-1">Dato protetto: verrà mantenuto invariato se non sbloccato.</p>
                )}
              </div>
            </div>

            {/* Row 4: Categoria (per Cacciatore / Amatore) e Qualifica + Discipline Categories */}
            {role !== 'society' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {isNonFitav && (
                  <div>
                    <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('category')}</label>
                    <select value={category} disabled onChange={e => setCategory(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all appearance-none disabled:opacity-60 disabled:cursor-not-allowed">
                      {isCacciatore ? (
                        <option value="Cacciatore">{language === 'it' ? 'Cacciatore (CA)' : 'Hunter (CA)'}</option>
                      ) : (
                        <option value="Amatore">{language === 'it' ? 'Amatore (AMA)' : 'Amateur (AMA)'}</option>
                      )}
                    </select>
                  </div>
                )}
                <div className={!isNonFitav ? 'md:col-span-2' : ''}>
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('qualification')}</label>
                  <select value={qualification} disabled={isNonFitav || isSocietyReadOnly} onChange={e => setQualification(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all appearance-none disabled:opacity-60 disabled:cursor-not-allowed">
                    {isCacciatore ? (
                      <option value="Cacciatori">{language === 'it' ? 'Cacciatori' : 'Hunters'}</option>
                    ) : isAmatore ? (
                      <option value="Amatori">{language === 'it' ? 'Amatori' : 'Amateurs'}</option>
                    ) : (
                      <>
                        <option value="">{t('select_dot')}</option>
                        <option value="MAN">{language === 'it' ? 'MAN (Uomini)' : 'MAN (Man)'}</option>
                        <option value="LAD">{language === 'it' ? 'LAD (Lady)' : 'LAD (Lady)'}</option>
                        <option value="JUN">{language === 'it' ? 'JUN (Junior / Settore Giovanile)' : 'JUN (Junior)'}</option>
                        <option value="SEN">{language === 'it' ? 'SEN (Senior)' : 'SEN (Senior)'}</option>
                        <option value="VET">{language === 'it' ? 'VET (Veterani)' : 'VET (Veteran)'}</option>
                        <option value="MAS">{language === 'it' ? 'MAS (Master)' : 'MAS (Master)'}</option>
                      </>
                    )}
                  </select>
                </div>

                {(currentUser?.role === 'admin' || isSocietyReadOnly) && !isNonFitav && (role === 'user' || role === 'admin') && (
                  <div className="md:col-span-2 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1 flex items-center gap-1.5">
                        {currentUser?.role === 'society' && <i className="fas fa-lock text-amber-500 dark:text-amber-400 text-[9px]"></i>}
                        Discipline Categories
                        {currentUser?.role === 'society' && (
                          <span className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 normal-case tracking-normal">(aggiornabile solo da FITAV)</span>
                        )}
                      </label>
                      {editingUser?.id && shooterCode.trim() && (
                        <button
                          type="button"
                          disabled={isSyncingSingleFitavCats}
                          onClick={handleSyncSingleFitavCategories}
                          className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 border border-cyan-500 text-[10px] font-black uppercase text-[#ffffff] flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-all shadow-sm"
                          title="Aggiorna le categorie ufficiali esclusivamente dalla Banca Dati FITAV"
                        >
                          <i className={`fas ${isSyncingSingleFitavCats ? 'fa-circle-notch fa-spin' : 'fa-sync-alt'}`}></i>
                          <span>{isSyncingSingleFitavCats ? 'Aggiornamento...' : 'Aggiorna da FITAV'}</span>
                        </button>
                      )}
                    </div>
                    <input 
                      type="text" 
                      value={disciplineCategories} 
                      readOnly={currentUser?.role === 'society'}
                      disabled={currentUser?.role === 'society'}
                      onChange={e => setDisciplineCategories(e.target.value)}
                      placeholder="es. DT:3 EL:2 FO:2 FU:E PC:3 SK:3 SP:3 T1:2 TA:2 TC:3"
                      className={`w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-sm font-mono focus:border-orange-600 outline-none transition-all ${currentUser?.role === 'society' ? 'text-neutral-600 dark:text-neutral-300 opacity-80 cursor-not-allowed' : 'text-neutral-900 dark:text-[#ffffff]'}`} 
                    />
                  </div>
                )}
              </div>
            )}

            {/* Row 4.5: Toggles & Status (Admin only) */}
            {role === 'user' && currentUser?.role === 'admin' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Cacciatore Toggle */}
                <div className="flex items-center justify-between bg-neutral-50 dark:bg-neutral-950/50 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-black text-neutral-700 dark:text-neutral-300 uppercase tracking-widest leading-none mb-1">Tiratore Cacciatore (CA)</span>
                    <span className="text-[9px] text-neutral-500 dark:text-neutral-400 font-medium leading-none">
                      Non richiede codice FITAV, categoria Cacciatore
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const newVal = !isCacciatore;
                      setIsCacciatore(newVal);
                      if (newVal) {
                        setIsAmatore(false);
                        setIsInternational(false);
                        setSociety('Cacciatori');
                        setCategory('Cacciatore');
                        setQualification('Cacciatori');
                      } else if (society === 'Cacciatori') {
                        setSociety('');
                        setCategory('');
                        setQualification('');
                      }
                    }}
                    className={`w-10 h-5 rounded-full transition-all relative cursor-pointer ${isCacciatore ? 'bg-orange-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}
                  >
                    <div className={`absolute top-1 w-3 h-3 rounded-full bg-[#ffffff] transition-all ${isCacciatore ? 'right-1' : 'left-1'}`}></div>
                  </button>
                </div>

                {/* Amatore Toggle */}
                <div className="flex items-center justify-between bg-neutral-50 dark:bg-neutral-950/50 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-black text-neutral-700 dark:text-neutral-300 uppercase tracking-widest leading-none mb-1">Tiratore Amatore (AMA)</span>
                    <span className="text-[9px] text-neutral-500 dark:text-neutral-400 font-medium leading-none">
                      Non richiede codice FITAV, categoria Amatore
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const newVal = !isAmatore;
                      setIsAmatore(newVal);
                      if (newVal) {
                        setIsCacciatore(false);
                        setIsInternational(false);
                        setSociety('Amatori');
                        setCategory('Amatore');
                        setQualification('Amatori');
                      } else if (society === 'Amatori') {
                        setSociety('');
                        setCategory('');
                        setQualification('');
                      }
                    }}
                    className={`w-10 h-5 rounded-full transition-all relative cursor-pointer ${isAmatore ? 'bg-orange-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}
                  >
                    <div className={`absolute top-1 w-3 h-3 rounded-full bg-[#ffffff] transition-all ${isAmatore ? 'right-1' : 'left-1'}`}></div>
                  </button>
                </div>

                {/* International Toggle */}
                <div className="flex items-center justify-between bg-neutral-50 dark:bg-neutral-950/50 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-black text-neutral-700 dark:text-neutral-300 uppercase tracking-widest leading-none mb-1">{t('international_shooter_label')}</span>
                    <span className="text-[9px] text-neutral-500 dark:text-neutral-400 font-medium leading-none">{t('international_shooter_desc')}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const newVal = !isInternational;
                      setIsInternational(newVal);
                      if (newVal) {
                        setIsCacciatore(false);
                        setIsAmatore(false);
                      }
                    }}
                    className={`w-10 h-5 rounded-full transition-all relative cursor-pointer ${isInternational ? 'bg-orange-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}
                  >
                    <div className={`absolute top-1 w-3 h-3 rounded-full bg-[#ffffff] transition-all ${isInternational ? 'right-1' : 'left-1'}`}></div>
                  </button>
                </div>

                {/* Email Verification Toggle */}
                <div className="flex items-center justify-between bg-neutral-50 dark:bg-neutral-950/50 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-black text-neutral-700 dark:text-neutral-300 uppercase tracking-widest leading-none mb-1">{t('verified_email_label_desc')}</span>
                    <span className="text-[9px] text-neutral-500 dark:text-neutral-400 font-medium leading-none">{t('verified_email_status_desc')}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsEmailVerified(!isEmailVerified)}
                    className={`w-10 h-5 rounded-full transition-all relative cursor-pointer ${isEmailVerified ? 'bg-emerald-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}
                  >
                    <div className={`absolute top-1 w-3 h-3 rounded-full bg-[#ffffff] transition-all ${isEmailVerified ? 'right-1' : 'left-1'}`}></div>
                  </button>
                </div>
              </div>
            )}

            {/* Row 4.6: International Fields (Conditional) */}
            {isInternational && !isNonFitav && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 animate-in fade-in slide-in-from-top-2 duration-300">
                <div>
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('nationality')}</label>
                  <input 
                    type="text" 
                    value={nationality} 
                    disabled={isSocietyReadOnly}
                    onChange={e => setNationality(e.target.value)} 
                    placeholder={t('nationality_placeholder')}
                    className={`w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 text-sm focus:border-orange-600 outline-none transition-all ${isSocietyReadOnly ? 'opacity-70 cursor-not-allowed' : ''}`} 
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('international_id_label')}</label>
                  <input 
                    type="text" 
                    value={internationalId} 
                    disabled={isSocietyReadOnly}
                    onChange={e => setInternationalId(e.target.value)} 
                    placeholder={t('international_id_placeholder')}
                    className={`w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 text-sm focus:border-orange-600 outline-none transition-all ${isSocietyReadOnly ? 'opacity-70 cursor-not-allowed' : ''}`} 
                  />
                </div>
                <div>
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('original_club_label')}</label>
                  <input 
                    type="text" 
                    value={originalClub} 
                    disabled={isSocietyReadOnly}
                    onChange={e => setOriginalClub(e.target.value)} 
                    placeholder={t('original_club_placeholder')}
                    className={`w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 text-sm focus:border-orange-600 outline-none transition-all ${isSocietyReadOnly ? 'opacity-70 cursor-not-allowed' : ''}`} 
                  />
                </div>
              </div>
            )}

            {/* Row 5: Email (sola lettura per Società), Password (nascosta per Società) */}
            <div className={`grid grid-cols-1 ${currentUser?.role === 'admin' ? 'md:grid-cols-2' : ''} gap-4`}>
              <div>
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    {isSocietyReadOnly && <i className="fas fa-lock text-amber-500 dark:text-amber-400 text-[9px]"></i>}
                    <span>{t('email')}</span>
                    {isSocietyReadOnly && (
                      <span className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 normal-case tracking-normal">(sola lettura)</span>
                    )}
                  </span>
                  {editingUser && isMaskedValue(email) && isSuperAdminAccount(currentUser) && (
                    <button
                      type="button"
                      onClick={() => setEditRevealModal({ field: 'email', loading: false, error: null })}
                      className="text-[9px] font-black uppercase tracking-wide text-orange-600 dark:text-orange-400 hover:text-orange-500 dark:hover:text-orange-300 cursor-pointer flex items-center gap-1"
                    >
                      <i className="fas fa-eye text-[9px]"></i> Mostra
                    </button>
                  )}
                </label>
                <input
                  type={editingUser && isMaskedValue(email) ? 'text' : 'email'}
                  required
                  value={email}
                  readOnly={isSocietyReadOnly || (!!editingUser && isMaskedValue(email))}
                  disabled={isSocietyReadOnly}
                  onChange={e => setEmail(e.target.value)}
                  className={`w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all min-w-0 ${(isSocietyReadOnly || (!!editingUser && isMaskedValue(email))) ? 'opacity-75 cursor-not-allowed font-mono' : ''}`}
                />
                {editingUser && isMaskedValue(email) && (
                  <p className="text-[10px] text-neutral-500 dark:text-neutral-400 mt-1 ml-1">
                    {isSuperAdminAccount(currentUser)
                      ? 'Email protetta: clicca "Mostra" per visualizzarla o modificarla.'
                      : 'Email protetta: solo il Super Admin può visualizzarla o modificarla.'}
                  </p>
                )}
              </div>
              {currentUser?.role === 'admin' && (
                <div>
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('password_label')} {editingUser ? t('password_change_notice') : `(${t('optional') || 'Opzionale'})`}</label>
                  <div className="relative">
                    <input type={showPassword ? "text" : "password"} required={false} value={password} onChange={e => setPassword(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2 pr-10 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all" />
                    <button 
                      type="button" 
                      onClick={() => setShowPassword(!showPassword)} 
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 transition-colors"
                    >
                      <i className={`fas ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </form>
      </div>

          <div className="sticky bottom-0 bg-neutral-50/95 dark:bg-neutral-950/95 backdrop-blur-sm py-4 border-t border-neutral-200 dark:border-neutral-800 mt-8 flex justify-end gap-3 shrink-0 px-6 sm:px-8">
            {isSocietyReadOnly ? (
              <button
                type="button"
                onClick={() => { setShowUserForm(false); setEditingUser(null); setName(''); setSurname(''); setEmail(''); setPassword(''); setRole('user'); setCategory(''); setQualification(''); setShooterCode(''); setUserAvatar(''); setBirthDate(''); setPhone(''); setIsCacciatore(false); setIsAmatore(false); }}
                className="px-6 py-2.5 rounded-xl text-[10px] font-black uppercase transition-all bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700"
              >
                Chiudi
              </button>
            ) : (
              <>
                <button type="button" onClick={() => { setShowUserForm(false); setEditingUser(null); setName(''); setSurname(''); setEmail(''); setPassword(''); setRole('user'); setCategory(''); setQualification(''); setShooterCode(''); setUserAvatar(''); setBirthDate(''); setPhone(''); setIsCacciatore(false); setIsAmatore(false); }} className="px-5 py-2.5 rounded-xl text-[10px] font-black uppercase transition-all bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700">
                  {t('cancel')}
                </button>
                <button type="submit" form="admin-user-form" className="px-5 py-2.5 rounded-xl text-[10px] font-black uppercase transition-all bg-orange-600 text-[#ffffff] hover:bg-orange-500 shadow-lg shadow-orange-600/20">
                  {editingUser ? t('save') : t('create_label')}
                </button>
              </>
            )}
          </div>
        </div>
      </div>,
      document.body
        );
      })()}

      {/* Bulk actions and filters context indicator bar */}
      {(currentUser?.role === 'admin' && (selectedUserIds.length > 0 || (hasBulkActionFilters && sortedUsers.length > 0))) && (
        <div className="mb-6 p-4 rounded-2xl bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800/80 flex flex-col sm:flex-row items-center justify-between gap-4 animate-in slide-in-from-top-3 duration-200">
          <div className="flex items-center gap-2.5 text-xs font-bold text-neutral-700 dark:text-neutral-300">
            <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse"></span>
            {selectedUserIds.length > 0 ? (
              <span>Selezionati <strong>{selectedUserIds.length}</strong> tiratori. Puoi cancellarli tutti insieme o deselezionarli.</span>
            ) : (
              <span>
                Filtri attivi. Trovati <strong>{totalUsers}</strong> tiratori corrispondenti
                {totalUsers > sortedUsers.length ? ` (${sortedUsers.length} in questa pagina)` : ''}.
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto shrink-0 justify-end">
            {selectedUserIds.length > 0 && (
              <button
                type="button"
                onClick={() => handleRunFitavLookup({ userIds: selectedUserIds.slice(0, 50), onlyIncomplete: filterIncomplete })}
                className="w-full sm:w-auto px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-[#ffffff] border border-cyan-500 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-cyan-600/10"
                title="Cerca Società, Data di nascita e Categorie su Banca Dati FITAV (max 50 per lotto)"
              >
                <i className="fas fa-globe"></i> Cerca su FITAV ({Math.min(selectedUserIds.length, 50)})
              </button>
            )}
            {filterIncomplete && selectedUserIds.length === 0 && !loading && sortedUsers.filter(u => isUserIncomplete(u) && (u.shooter_code || (u.name && u.surname))).length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const batchIds = sortedUsers
                    .filter(u => isUserIncomplete(u) && (u.shooter_code || (u.name && u.surname)))
                    .slice(0, 50)
                    .map(u => u.id);
                  handleRunFitavLookup({ userIds: batchIds, onlyIncomplete: true });
                }}
                className="w-full sm:w-auto px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-[#ffffff] border border-cyan-500 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-cyan-600/10"
                title="Cerca nella Banca Dati FITAV i profili incompleti (max 50 per lotto, salvaguardando quelli completi)"
              >
                <i className="fas fa-globe"></i> Cerca Incompleti su FITAV ({Math.min(sortedUsers.filter(u => isUserIncomplete(u) && (u.shooter_code || (u.name && u.surname))).length, 50)})
              </button>
            )}
            {selectedUserIds.length > 0 && (
              <button 
                onClick={() => handleBulkDelete()}
                className="w-full sm:w-auto px-4 py-2.5 bg-red-600 hover:bg-red-500 text-[#ffffff] border border-red-500 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-red-600/10"
              >
                <i className="fas fa-trash"></i> Elimina selezionati ({selectedUserIds.length})
              </button>
            )}
            {hasBulkActionFilters && sortedUsers.filter(u => !isSuperAdminAccount(u) && (isSuperAdminAccount(currentUser) || u.role !== 'admin')).length > 0 && (
              <button 
                onClick={handleDeleteAllFiltered}
                className="w-full sm:w-auto px-4 py-2.5 bg-red-600/10 hover:bg-red-600 text-red-600 dark:text-red-500 hover:text-[#ffffff] border border-red-500/20 hover:border-red-500 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                <i className="fas fa-user-minus"></i> Elimina filtrati ({sortedUsers.filter(u => !isSuperAdminAccount(u) && (isSuperAdminAccount(currentUser) || u.role !== 'admin')).length})
              </button>
            )}
            {selectedUserIds.length > 0 && (
              <button 
                onClick={() => setSelectedUserIds([])}
                className="w-full sm:w-auto px-4 py-2.5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all cursor-pointer text-center"
              >
                Annulla
              </button>
            )}
          </div>
        </div>
      )}

      <div className="relative bg-[#ffffff] dark:bg-neutral-900/50 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-sm">
        <div
          ref={tableScrollRef}
          onScroll={handleTableScroll}
          className={`overflow-x-auto scroll-shadows ${showFloatingScrollbar ? '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden' : ''}`}
        >
          <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-950/40 text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">
              <th className="py-3 px-4 w-12 text-center">
                {currentUser?.role === 'admin' && (() => {
                  const selectableUsers = sortedUsers.filter(u => !isSuperAdminAccount(u) && (isSuperAdminAccount(currentUser) || u.role !== 'admin'));
                  return (
                    <input 
                      type="checkbox" 
                      checked={selectableUsers.length > 0 && selectableUsers.every(u => selectedUserIds.includes(u.id))}
                      onChange={(e) => {
                        if (e.target.checked) {
                          const selectable = selectableUsers.map(u => u.id);
                          setSelectedUserIds(prev => Array.from(new Set([...prev, ...selectable])));
                        } else {
                          const visibleIds = sortedUsers.map(u => u.id);
                          setSelectedUserIds(prev => prev.filter(id => !visibleIds.includes(id)));
                        }
                      }}
                      className="w-4 h-4 rounded border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 text-orange-600 focus:ring-orange-500 cursor-pointer"
                    />
                  );
                })()}
              </th>
              <th className="py-3 px-4 cursor-pointer hover:text-neutral-900 dark:hover:text-neutral-200 transition-colors group" onClick={() => requestUserSort('name')}>
                {t('name')} {userSortConfig?.key === 'name' ? (userSortConfig?.direction === 'asc' ? <i className="fas fa-sort-up ml-1 text-orange-500"></i> : <i className="fas fa-sort-down ml-1 text-orange-500"></i>) : <i className="fas fa-sort ml-1 opacity-0 group-hover:opacity-50"></i>}
              </th>
              <th className="py-3 px-4 cursor-pointer hover:text-neutral-900 dark:hover:text-neutral-200 transition-colors group" onClick={() => requestUserSort('shooter_code')}>
                {t('shooter_code')} {userSortConfig?.key === 'shooter_code' ? (userSortConfig?.direction === 'asc' ? <i className="fas fa-sort-up ml-1 text-orange-500"></i> : <i className="fas fa-sort-down ml-1 text-orange-500"></i>) : <i className="fas fa-sort ml-1 opacity-0 group-hover:opacity-50"></i>}
              </th>
              {currentUser?.role !== 'society' && (
                <th className="py-3 px-4 cursor-pointer hover:text-neutral-900 dark:hover:text-neutral-200 transition-colors group" onClick={() => requestUserSort('society')}>
                  {t('society_label')} {userSortConfig?.key === 'society' ? (userSortConfig?.direction === 'asc' ? <i className="fas fa-sort-up ml-1 text-orange-500"></i> : <i className="fas fa-sort-down ml-1 text-orange-500"></i>) : <i className="fas fa-sort ml-1 opacity-0 group-hover:opacity-50"></i>}
                </th>
              )}
              <th className="py-3 px-4 cursor-pointer hover:text-neutral-900 dark:hover:text-neutral-200 transition-colors group" onClick={() => requestUserSort('category')}>
                {t('cat_qual_short')} {userSortConfig?.key === 'category' ? (userSortConfig?.direction === 'asc' ? <i className="fas fa-sort-up ml-1 text-orange-500"></i> : <i className="fas fa-sort-down ml-1 text-orange-500"></i>) : <i className="fas fa-sort ml-1 opacity-0 group-hover:opacity-50"></i>}
              </th>
              <th className="py-3 px-4 cursor-pointer hover:text-neutral-900 dark:hover:text-neutral-200 transition-colors group" onClick={() => requestUserSort('email')}>
                {t('email')} {userSortConfig?.key === 'email' ? (userSortConfig?.direction === 'asc' ? <i className="fas fa-sort-up ml-1 text-orange-500"></i> : <i className="fas fa-sort-down ml-1 text-orange-500"></i>) : <i className="fas fa-sort ml-1 opacity-0 group-hover:opacity-50"></i>}
              </th>
              <th className="py-3 px-4">
                {t('phone')}
              </th>
              {currentUser?.role !== 'society' && (
                <th className="py-3 px-4 cursor-pointer hover:text-neutral-900 dark:hover:text-neutral-200 transition-colors group" onClick={() => requestUserSort('role')}>
                  {t('role')} {userSortConfig?.key === 'role' ? (userSortConfig?.direction === 'asc' ? <i className="fas fa-sort-up ml-1 text-orange-500"></i> : <i className="fas fa-sort-down ml-1 text-orange-500"></i>) : <i className="fas fa-sort ml-1 opacity-0 group-hover:opacity-50"></i>}
                </th>
              )}
              <th className="py-3 px-4 text-right">{t('actions')}</th>
            </tr>
          </thead>
          <tbody>
            {sortedUsers.map(u => (
              <UserRow 
                key={u.id} 
                user={u} 
                currentUser={currentUser} 
                societies={societies}
                onSelect={setSelectedUser}
                onToggleStatus={handleToggleStatus}
                onEdit={editUser}
                onDelete={handleDelete}
                isSelected={selectedUserIds.includes(u.id)}
                onToggleSelect={handleToggleSelectUser}
                canApproveActivations={canApproveActivations}
                onApproveActivation={handleApproveActivation}
                onRejectActivation={handleRejectActivation}
                token={token}
              />
            ))}
            {sortedUsers.length === 0 && (
              <tr>
                <td colSpan={currentUser?.role === 'society' ? 7 : 9} className="py-8 px-4 text-center text-neutral-500 dark:text-neutral-400 text-sm">
                  <div className="flex flex-col items-center justify-center gap-3">
                    <span className="italic">{t('no_users_found')}</span>
                    {(currentUser?.role === 'admin' || (currentUser?.role === 'society' && canFitavImport)) && !loading && (userSearchTerm.trim().length >= 2 || (currentUser?.role === 'admin' && userFilterSociety.trim().length > 0)) && (
                      <button
                        type="button"
                        onClick={() =>
                          openFitavImportModal({
                            query: userSearchTerm.trim(),
                            societyInput: currentUser?.role === 'admin' ? userFilterSociety.trim() : '',
                            showUnchanged: userSearchTerm.trim().length >= 2,
                            autoSearch: true,
                          })
                        }
                        className="px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-[#ffffff] text-xs font-black uppercase tracking-wider shadow-lg flex items-center gap-2 cursor-pointer transition-all"
                      >
                        <i className="fas fa-globe"></i>
                        {userSearchTerm.trim().length >= 2
                          ? `Cerca "${userSearchTerm.trim()}" nella Banca Dati FITAV`
                          : `Carica / aggiorna tiratori di "${userFilterSociety.trim()}" da FITAV`}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            )}
          </tbody>
          </table>
        </div>
      </div>

      {showFloatingScrollbar && typeof document !== 'undefined' && createPortal(
        (() => {
          const pillWidth = Math.min(Math.max(240, floatingBarRect.width - 32), 460);
          const pillLeft = floatingBarRect.left + (floatingBarRect.width - pillWidth) / 2;
          return (
            <div
              className="hidden lg:flex fixed bottom-4 z-40 items-center gap-2.5 px-2.5 py-2 rounded-full bg-[#ffffff]/95 dark:bg-neutral-900/90 backdrop-blur-xl border border-neutral-200 dark:border-neutral-700/70 shadow-[0_10px_28px_rgba(15,23,42,0.14)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.45)] select-none"
              style={{ left: `${pillLeft}px`, width: `${pillWidth}px` }}
            >
              <button
                type="button"
                onClick={() => scrollTableHorizontally(-260)}
                disabled={!canScrollLeft}
                className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-all cursor-pointer text-neutral-600 dark:text-neutral-300 hover:bg-orange-600 hover:text-[#ffffff] disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-neutral-600 dark:disabled:hover:text-neutral-300 disabled:cursor-default"
                title="Scorri a sinistra"
                aria-label="Scorri a sinistra"
              >
                <i className="fas fa-chevron-left text-[10px]"></i>
              </button>

              <div
                ref={customTrackRef}
                onPointerDown={handleTrackPointerDown}
                role="scrollbar"
                aria-orientation="horizontal"
                aria-valuenow={Math.round(tableScrollMetrics.scrollLeft)}
                aria-valuemin={0}
                aria-valuemax={Math.round(maxTableScroll)}
                aria-label="Scorrimento orizzontale tabella utenti"
                className="relative flex-1 h-4 flex items-center cursor-pointer group"
              >
                <div className="w-full h-1.5 rounded-full bg-neutral-200 dark:bg-neutral-800/90 relative overflow-hidden">
                  <div
                    onPointerDown={handleThumbPointerDown}
                    className={`absolute top-0 bottom-0 rounded-full bg-orange-500 transition-colors cursor-grab active:cursor-grabbing ${
                      isDraggingThumb
                        ? 'bg-orange-400 shadow-[0_0_12px_rgba(249,115,22,0.6)]'
                        : 'group-hover:bg-orange-400'
                    }`}
                    style={{
                      width: `${thumbWidthPct}%`,
                      left: `${thumbLeftPct}%`,
                    }}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => scrollTableHorizontally(260)}
                disabled={!canScrollRight}
                className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-all cursor-pointer text-neutral-600 dark:text-neutral-300 hover:bg-orange-600 hover:text-[#ffffff] disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-neutral-600 dark:disabled:hover:text-neutral-300 disabled:cursor-default"
                title="Scorri a destra"
                aria-label="Scorri a destra"
              >
                <i className="fas fa-chevron-right text-[10px]"></i>
              </button>
            </div>
          );
        })(),
        document.body
      )}

      {/* User Pagination Controls */}
      {totalUsers > usersPerPage && (
        <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-4 bg-[#ffffff] dark:bg-neutral-900/50 p-3 sm:p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800/50 shadow-sm">
          <div className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">
            {t('page_indicator').replace('{{page}}', String(usersPage)).replace('{{total}}', String(Math.ceil(totalUsers / usersPerPage)))}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 max-w-full">
            <button
              onClick={() => setUsersPage(prev => Math.max(1, prev - 1))}
              disabled={usersPage === 1}
              className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 flex items-center justify-center hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-[#ffffff] transition-all disabled:opacity-30 disabled:cursor-not-allowed border border-neutral-200 dark:border-neutral-700"
            >
              <i className="fas fa-chevron-left text-xs sm:text-sm"></i>
            </button>
            
            <div className="flex flex-wrap items-center justify-center gap-1">
              {Array.from({ length: Math.min(5, Math.ceil(totalUsers / usersPerPage)) }, (_, i) => {
                const totalPages = Math.ceil(totalUsers / usersPerPage);
                let pageNum;
                if (totalPages <= 5) {
                  pageNum = i + 1;
                } else if (usersPage <= 3) {
                  pageNum = i + 1;
                } else if (usersPage >= totalPages - 2) {
                  pageNum = totalPages - 4 + i;
                } else {
                  pageNum = usersPage - 2 + i;
                }
                
                return (
                  <button
                    key={pageNum}
                    onClick={() => setUsersPage(pageNum)}
                    className={`w-8 h-8 sm:w-10 sm:h-10 rounded-xl text-xs font-black transition-all border ${
                      usersPage === pageNum 
                        ? 'bg-orange-600 text-[#ffffff] border-orange-500 shadow-lg shadow-orange-600/20' 
                        : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              })}
            </div>

            <button
              onClick={() => setUsersPage(prev => Math.min(Math.ceil(totalUsers / usersPerPage), prev + 1))}
              disabled={usersPage === Math.ceil(totalUsers / usersPerPage)}
              className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 flex items-center justify-center hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-[#ffffff] transition-all disabled:opacity-30 disabled:cursor-not-allowed border border-neutral-200 dark:border-neutral-700"
            >
              <i className="fas fa-chevron-right text-xs sm:text-sm"></i>
            </button>
          </div>
        </div>
      )}

      {selectedUser && createPortal(
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[1200] flex items-center justify-center p-4" onMouseDown={handleBackdropMouseDown} onClick={(e) => handleBackdropClick(e, () => setSelectedUser(null))}>
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200 shadow-2xl relative" onClick={e => e.stopPropagation()}>
            <div className="relative min-h-[160px] bg-neutral-50 dark:bg-neutral-950 border-b border-neutral-200 dark:border-neutral-800 flex items-end p-4 sm:p-6 overflow-hidden">
              {/* Decorative background elements */}
              <div className="absolute top-0 right-0 w-64 h-64 bg-orange-600/10 rounded-full blur-3xl -mr-32 -mt-32"></div>
              <div className="absolute bottom-0 left-0 w-32 h-32 bg-blue-600/5 rounded-full blur-3xl -ml-16 -mb-16"></div>
              
              <button 
                onClick={() => setSelectedUser(null)} 
                className="absolute top-3 right-3 sm:top-4 sm:right-4 w-12 h-12 rounded-2xl bg-[#ffffff] dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 hover:bg-red-600 hover:text-[#ffffff] transition-all flex items-center justify-center shadow-lg z-20"
              >
                <i className="fas fa-times text-lg"></i>
              </button>
              
              <div className="relative z-10 w-full pr-10 sm:pr-0">
                <div className="flex items-end gap-4 translate-y-6">
                  <div 
                    className={`w-24 h-24 rounded-2xl bg-[#ffffff] dark:bg-neutral-900 border-4 border-neutral-200 dark:border-neutral-800 flex items-center justify-center shadow-xl overflow-hidden ${
                      selectedUser.is_logged_in 
                        ? 'border-green-500 shadow-[0_0_15px_rgba(34,197,94,0.4)]' 
                        : ''
                    }`}
                  >
                    {selectedUser.avatar ? (
                      <img src={selectedUser.avatar} alt="Avatar" className="w-full h-full object-cover" />
                    ) : (
                      <i className="fas fa-user text-3xl text-neutral-400 dark:text-neutral-600"></i>
                    )}
                  </div>
                  <div className="mb-2">
                    <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] leading-tight uppercase italic tracking-tighter break-words">{selectedUser.name} {selectedUser.surname}</h2>
                    <div className="flex items-center gap-3 mt-1 flex-wrap">
                      {isSuperAdminAccount(selectedUser) ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-1 rounded-md uppercase bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-500/40">
                          <i className="fas fa-crown text-[9px]"></i> Super Admin
                        </span>
                      ) : (
                        <span className={`text-[10px] font-bold px-2 py-1 rounded-md uppercase ${selectedUser.role === 'admin' ? 'bg-orange-500/20 text-orange-600 dark:text-orange-500' : selectedUser.role === 'society' ? 'bg-blue-500/20 text-blue-600 dark:text-blue-500' : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-400'}`}>
                          {selectedUser.role === 'user' ? 'Tiratore' : selectedUser.role === 'society' ? 'Società' : 'Admin'}
                        </span>
                      )}
                      {selectedUser.is_logged_in && (
                        <span className="text-[10px] font-bold px-2 py-1 rounded-md uppercase bg-green-500/20 text-green-600 dark:text-green-500 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse"></span> Online
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
            
            <div className="p-6 pt-10 space-y-6 max-h-[70vh] overflow-y-auto custom-scrollbar">
              <div className="grid grid-cols-2 gap-4">
                {selectedUser.email && (
                  <div className="col-span-2 bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl p-4 border border-neutral-200 dark:border-neutral-800/80">
                    <p className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest mb-1">{t('email')}</p>
                    <div className="text-sm font-bold text-neutral-900 dark:text-[#ffffff] break-all">
                      <MaskedContactReveal
                        value={selectedUser.email}
                        field="email"
                        targetUserId={selectedUser.id}
                        targetName={`${selectedUser.surname || ''} ${selectedUser.name || ''}`.trim()}
                        canReveal={isSuperAdminAccount(currentUser)}
                        token={token}
                      />
                    </div>
                  </div>
                )}
                {selectedUser.claim_status === 'pending' && selectedUser.pending_claim_email && (
                  <div className="col-span-2 bg-cyan-500/10 rounded-2xl p-4 border border-cyan-500/30">
                    <p className="text-[10px] font-black text-cyan-700 dark:text-cyan-400 uppercase tracking-widest mb-1">Email richiesta attivazione</p>
                    <div className="text-sm font-bold text-neutral-900 dark:text-[#ffffff] break-all">
                      <MaskedContactReveal
                        value={selectedUser.pending_claim_email}
                        field="pending_claim_email"
                        targetUserId={selectedUser.id}
                        targetName={`${selectedUser.surname || ''} ${selectedUser.name || ''}`.trim()}
                        canReveal={isSuperAdminAccount(currentUser)}
                        token={token}
                      />
                    </div>
                  </div>
                )}
                {selectedUser.phone && (
                  <div className="bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl p-4 border border-neutral-200 dark:border-neutral-800/80">
                    <p className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest mb-1">{t('phone')}</p>
                    <div className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">
                      <MaskedContactReveal
                        value={selectedUser.phone}
                        field="phone"
                        targetUserId={selectedUser.id}
                        targetName={`${selectedUser.surname || ''} ${selectedUser.name || ''}`.trim()}
                        canReveal={currentUser?.role === 'admin' || currentUser?.role === 'society'}
                        token={token}
                      />
                    </div>
                  </div>
                )}
                {selectedUser.birth_date && (
                  <div className="bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl p-4 border border-neutral-200 dark:border-neutral-800/80">
                    <p className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest mb-1">{t('birth_date')}</p>
                    <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">
                      {new Date(selectedUser.birth_date).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-US')}
                    </p>
                  </div>
                )}
                {selectedUser.society && (
                  <div className="col-span-2 bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl p-4 border border-neutral-200 dark:border-neutral-800/80">
                    <p className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest mb-1">{t('club')}</p>
                    <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff] flex items-center gap-2">
                      <i className="fas fa-building text-orange-500"></i>
                      {selectedUser.society}
                      {societies.find(s => s.name === selectedUser.society)?.code && (
                        <span className="text-neutral-500 dark:text-neutral-400">({societies.find(s => s.name === selectedUser.society)?.code})</span>
                      )}
                    </p>
                  </div>
                )}
                {selectedUser.shooter_code && (
                  <div className="bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl p-4 border border-neutral-200 dark:border-neutral-800/80">
                    <p className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest mb-1">
                      {selectedUser.role === 'society' ? t('club_code') : t('shooter_code')}
                    </p>
                    <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff] uppercase">{selectedUser.shooter_code}</p>
                  </div>
                )}
                {getUserCategory(selectedUser) && !((currentUser?.role === 'admin' || currentUser?.role === 'society') && !selectedUser.is_cacciatore && !selectedUser.is_amatore && selectedUser.discipline_categories) && (
                  <div className="bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl p-4 border border-neutral-200 dark:border-neutral-800/80">
                    <p className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest mb-1">{t('category')}</p>
                    <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff] uppercase">{getUserCategory(selectedUser)}</p>
                  </div>
                )}
                {selectedUser.qualification && (
                  <div className={`bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl p-4 border border-neutral-200 dark:border-neutral-800/80 ${((currentUser?.role === 'admin' || currentUser?.role === 'society') && !selectedUser.is_cacciatore && !selectedUser.is_amatore && selectedUser.discipline_categories) ? 'col-span-2' : ''}`}>
                    <p className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest mb-1">{t('qualification')}</p>
                    <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">{selectedUser.qualification}</p>
                  </div>
                )}
                {(currentUser?.role === 'admin' || currentUser?.role === 'society') && !selectedUser.is_cacciatore && !selectedUser.is_amatore && (selectedUser.role === 'user' || selectedUser.role === 'admin') && (
                    <div className="col-span-2 bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl p-4 border border-neutral-200 dark:border-neutral-800/80">
                        <p className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest mb-1">Discipline Categories</p>
                        <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">{selectedUser.discipline_categories || 'Nessuna'}</p>
                    </div>
                )}
                {Array.isArray(selectedUser.scheduled_categories) && selectedUser.scheduled_categories.length > 0 && (
                  <div className="col-span-2 bg-amber-500/10 rounded-2xl p-4 border border-amber-500/30 space-y-2">
                    <p className="text-[10px] font-black text-amber-700 dark:text-amber-300 uppercase tracking-widest flex items-center gap-1.5">
                      <i className="fas fa-clock"></i> Aggiornamenti Categoria Programmati
                    </p>
                    <div className="space-y-1.5">
                      {selectedUser.scheduled_categories.map((sc: any) => (
                        <div key={sc.id} className="text-xs text-amber-800 dark:text-amber-100 flex flex-wrap items-center gap-1.5">
                          <span className="font-black text-amber-700 dark:text-amber-300">Dal {formatDateIt(sc.effective_date)}:</span>
                          <span>{formatScheduledDisciplinesText(sc)}</span>
                          <i className="fas fa-arrow-right text-[10px] text-amber-600 dark:text-amber-400"></i>
                          <span className="font-black">{sc.new_category || sc.new_discipline_categories}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="sticky bottom-0 bg-neutral-50/95 dark:bg-neutral-950/95 backdrop-blur-sm p-6 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap gap-3">
              {currentUser?.role === 'admin' && selectedUser.role !== 'society' && (selectedUser.shooter_code || (selectedUser.name && selectedUser.surname)) && (
                <button
                  type="button"
                  onClick={() => handleRunFitavLookup({ userIds: [selectedUser.id] })}
                  className="flex-1 py-4 rounded-2xl bg-cyan-600 text-[#ffffff] font-black text-xs uppercase tracking-widest hover:bg-cyan-500 transition-all flex items-center justify-center gap-2 border border-cyan-500 shadow-lg cursor-pointer"
                  title="Cerca Società, Data di nascita e Categorie su FITAV.it"
                >
                  <i className="fas fa-globe"></i> Cerca FITAV
                </button>
              )}
              {(currentUser?.role === 'admin' || currentUser?.role === 'society') && (() => {
                const selectedIsSuperAdmin = isSuperAdminAccount(selectedUser);
                const selectedIsAdmin = selectedUser.role === 'admin' || selectedIsSuperAdmin;
                const canEditSelected = currentUser?.role === 'society'
                  ? !selectedIsAdmin
                  : (!selectedIsAdmin || isSuperAdminAccount(currentUser) || String(selectedUser.id) === String(currentUser?.id));
                return (
                  <button 
                    onClick={() => {
                      setSelectedUser(null);
                      editUser(selectedUser);
                      setShowUserForm(true);
                    }} 
                    disabled={!canEditSelected}
                    className="flex-1 py-4 rounded-2xl bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-[#ffffff] font-black text-xs uppercase tracking-widest hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-all flex items-center justify-center gap-2 border border-neutral-200 dark:border-neutral-700 shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
                    title={
                      !canEditSelected
                        ? (currentUser?.role === 'society' ? 'Non modificabile dalla società' : 'Solo il Super Admin può modificare altri Admin')
                        : (currentUser?.role === 'society' ? 'Apri scheda in sola lettura e aggiorna categorie FITAV' : t('edit'))
                    }
                  >
                    <i className={`fas ${currentUser?.role === 'society' ? 'fa-eye' : 'fa-edit'}`}></i>{' '}
                    {currentUser?.role === 'society'
                      ? (!selectedUser.is_cacciatore && !selectedUser.is_amatore ? 'Scheda / Sync FITAV' : 'Visualizza scheda')
                      : t('edit')}
                  </button>
                );
              })()}
              {currentUser?.role === 'admin' && (() => {
                const selectedIsSuperAdmin = isSuperAdminAccount(selectedUser);
                const selectedIsAdmin = selectedUser.role === 'admin' || selectedIsSuperAdmin;
                const canDeleteSelected = !selectedIsSuperAdmin && (!selectedIsAdmin || isSuperAdminAccount(currentUser));
                return (
                  <button 
                    onClick={() => {
                      setSelectedUser(null);
                      handleDelete(selectedUser.id);
                    }} 
                    disabled={!canDeleteSelected}
                    className="flex-1 py-4 rounded-2xl bg-red-500/10 text-red-600 dark:text-red-500 font-black text-xs uppercase tracking-widest hover:bg-red-500/20 transition-all flex items-center justify-center gap-2 border border-red-500/30 shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
                    title={selectedIsSuperAdmin ? t('cannot_delete_main_account') : (!canDeleteSelected ? 'Solo il Super Admin può eliminare altri Admin' : t('delete'))}
                  >
                    <i className="fas fa-trash-alt"></i> {t('delete')}
                  </button>
                );
              })()}
            </div>
          </div>
        </div>
      , document.body)}

      {isImporting && createPortal(
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[9999] flex flex-col items-center justify-center p-4">
          <div className="relative flex flex-col items-center max-w-sm text-center bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-2xl">
            {/* Spinning custom circular animation */}
            <div className="w-16 h-16 rounded-full border-4 border-neutral-200 dark:border-neutral-800 border-t-orange-500 animate-spin mb-6"></div>
            <h3 className="text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase italic tracking-wider mb-2">
              Elaborazione in Corso
            </h3>
            <p className="text-neutral-500 dark:text-neutral-400 text-sm">
              Il sistema sta analizzando, creando e aggiornando i profili dei tiratori. Non chiudere questa pagina.
            </p>
          </div>
        </div>
      , document.body)}

      {importResults && createPortal(
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[9990] flex items-center justify-center p-4" onMouseDown={handleBackdropMouseDown} onClick={(e) => handleBackdropClick(e, () => setImportResults(null))}>
          <div 
            className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 shadow-2xl relative" 
            onClick={e => e.stopPropagation()}
          >
            {/* Header with decorative visuals */}
            <div className="relative bg-neutral-50 dark:bg-neutral-950/60 border-b border-neutral-200 dark:border-neutral-800 p-6 flex items-center justify-between overflow-hidden">
              <div className="absolute top-0 right-0 w-48 h-48 bg-orange-600/10 rounded-full blur-3xl -mr-24 -mt-24"></div>
              <div className="relative z-10">
                <h3 className="text-lg font-black text-neutral-900 dark:text-[#ffffff] uppercase italic tracking-wider flex items-center gap-2">
                  <i className="fas fa-file-import text-orange-500"></i> Risultato Importazione
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">Sintesi dell'elaborazione del file Excel</p>
              </div>
              <button 
                onClick={() => setImportResults(null)} 
                className="relative z-10 w-10 h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-red-600/20 hover:text-red-500 text-neutral-500 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 transition-all flex items-center justify-center shadow-md cursor-pointer"
              >
                <i className="fas fa-times text-md"></i>
              </button>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Summary KPIs */}
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl p-4 border border-neutral-200 dark:border-neutral-800 text-center">
                  <p className="text-[10px] font-black text-emerald-600 dark:text-emerald-500 uppercase tracking-widest mb-1">Nuovi Caricati</p>
                  <p className="text-2xl font-black text-neutral-900 dark:text-[#ffffff]">{importResults.created}</p>
                </div>
                <div className="bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl p-4 border border-neutral-200 dark:border-neutral-800 text-center">
                  <p className="text-[10px] font-black text-blue-600 dark:text-blue-500 uppercase tracking-widest mb-1">Aggiornati</p>
                  <p className="text-2xl font-black text-neutral-900 dark:text-[#ffffff]">{importResults.updated}</p>
                </div>
                <div className="bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl p-4 border border-neutral-200 dark:border-neutral-800 text-center">
                  <p className="text-[10px] font-black text-red-600 dark:text-red-500 uppercase tracking-widest mb-1">Errori</p>
                  <p className="text-2xl font-black text-neutral-900 dark:text-[#ffffff]">{importResults.errors}</p>
                </div>
              </div>

              {/* Updates Details Log */}
              {importResults.updatedDetails && importResults.updatedDetails.length > 0 && (
                <div className="space-y-3">
                  <h4 className="text-xs font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-wider flex items-center gap-2">
                    <i className="fas fa-exchange-alt text-blue-500"></i> Dettaglio Utenti Aggiornati
                  </h4>
                  <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl divide-y divide-neutral-200 dark:divide-neutral-800 max-h-72 overflow-y-auto bg-neutral-50/50 dark:bg-neutral-950/40 shrink-0">
                    {importResults.updatedDetails.map((userDetail: any, idx: number) => (
                      <div key={idx} className="p-4 space-y-2">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <p className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase italic tracking-tight">
                            {userDetail.name} {userDetail.surname}
                          </p>
                          <span className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                            {userDetail.email}
                          </span>
                        </div>
                        <ul className="space-y-1 pl-3 border-l-2 border-orange-500/40">
                          {userDetail.changes.map((change: string, changeIdx: number) => (
                            <li key={changeIdx} className="text-xs text-neutral-700 dark:text-neutral-200 flex items-center gap-2 leading-relaxed">
                              <span className="w-1.5 h-1.5 rounded-full bg-orange-500 shrink-0"></span>
                              <span>{change}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Action button at bottom */}
            <div className="p-6 bg-neutral-50 dark:bg-neutral-950/60 border-t border-neutral-200 dark:border-neutral-800 flex justify-end">
              <button 
                onClick={() => setImportResults(null)}
                className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-[#ffffff] font-black text-xs uppercase tracking-widest transition-all shadow-lg cursor-pointer"
              >
                Chiudi
              </button>
            </div>
          </div>
        </div>
      , document.body)}

      {validationRows && createPortal(
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[9980] flex items-center justify-center p-4">
          <div 
            className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 shadow-2xl relative"
          >
            {/* Header */}
            <div className="relative bg-neutral-50 dark:bg-neutral-950/60 border-b border-neutral-200 dark:border-neutral-800 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between overflow-hidden gap-4">
              <div className="absolute top-0 right-0 w-64 h-64 bg-orange-600/10 rounded-full blur-3xl -mr-32 -mt-32"></div>
              <div className="relative z-10">
                <h3 className="text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase italic tracking-wider flex items-center gap-2">
                  <i className="fas fa-user-check text-orange-500 animate-pulse"></i> Validazione Importazione Utenti
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">Risolvi le omonime e decidi se integrare i profili o sdoppiarli prima del salvataggio finale</p>
              </div>
              <div className="relative z-10 shrink-0 flex items-center gap-3">
                <span className="bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs text-neutral-700 dark:text-neutral-300 font-bold px-3 py-1.5 rounded-xl">
                  {validationRows.length} tiratori trovati nel file
                </span>
                <button 
                  onClick={() => setValidationRows(null)} 
                  className="w-10 h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-red-600/20 hover:text-red-500 text-neutral-500 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700 transition-all flex items-center justify-center shadow-md cursor-pointer"
                >
                  <i className="fas fa-times text-md"></i>
                </button>
              </div>
            </div>

            {/* Tabs for quick filtering */}
            <div className="bg-neutral-50/70 dark:bg-neutral-900/40 border-b border-neutral-200 dark:border-neutral-800/80 p-4 flex gap-3 overflow-x-auto shrink-0 justify-center">
              <button
                type="button"
                onClick={() => setImportFilterTab('all')}
                className={`px-4 py-2 rounded-xl border text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer ${
                  importFilterTab === 'all'
                    ? 'border-neutral-900 dark:border-neutral-700 bg-neutral-900 dark:bg-neutral-800 text-[#ffffff] shadow-lg'
                    : 'border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-950/40 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700 hover:text-neutral-900 dark:hover:text-neutral-200'
                }`}
              >
                <span>Tutti</span>
                <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                  importFilterTab === 'all' ? 'bg-orange-600 text-[#ffffff]' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'
                }`}>
                  {validationRows.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setImportFilterTab('update')}
                className={`px-4 py-2 rounded-xl border text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer ${
                  importFilterTab === 'update'
                    ? 'border-blue-500/50 bg-blue-500/15 text-blue-700 dark:text-blue-200 shadow-[0_0_15px_rgba(59,130,246,0.1)]'
                    : 'border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-950/40 text-neutral-600 dark:text-neutral-400 hover:border-blue-500/30 hover:text-blue-600 dark:hover:text-blue-400'
                }`}
              >
                <i className="fas fa-sync-alt"></i>
                <span>Da Aggiornare</span>
                <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                  importFilterTab === 'update' ? 'bg-blue-600 text-[#ffffff]' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'
                }`}>
                  {validationRows.filter((v: any) => v.decisionAction === 'update').length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setImportFilterTab('create')}
                className={`px-4 py-2 rounded-xl border text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer ${
                  importFilterTab === 'create'
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.1)]'
                    : 'border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-950/40 text-neutral-600 dark:text-neutral-400 hover:border-emerald-500/30 hover:text-emerald-600 dark:hover:text-emerald-400'
                }`}
              >
                <i className="fas fa-plus"></i>
                <span>Nuovi</span>
                <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                  importFilterTab === 'create' ? 'bg-emerald-600 text-[#ffffff]' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'
                }`}>
                  {validationRows.filter((v: any) => v.decisionAction === 'create').length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setImportFilterTab('conflict')}
                className={`px-4 py-2 rounded-xl border text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer ${
                  importFilterTab === 'conflict'
                    ? 'border-orange-500/50 bg-orange-500/15 text-orange-700 dark:text-orange-400 shadow-[0_0_15px_rgba(249,115,22,0.1)]'
                    : 'border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-950/40 text-neutral-600 dark:text-neutral-400 hover:border-orange-500/30 hover:text-orange-600 dark:hover:text-orange-400'
                }`}
              >
                <i className="fas fa-exclamation-triangle"></i>
                <span>Conflitti</span>
                <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                  importFilterTab === 'conflict' ? 'bg-orange-600 text-[#ffffff]' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'
                }`}>
                  {validationRows.filter((v: any) => v.state === 'conflict_omonimia').length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setImportFilterTab('lady')}
                className={`px-4 py-2 rounded-xl border text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer ${
                  importFilterTab === 'lady'
                    ? 'border-pink-500/50 bg-pink-500/15 text-pink-700 dark:text-pink-400 shadow-[0_0_15px_rgba(236,72,153,0.1)]'
                    : 'border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-950/40 text-neutral-600 dark:text-neutral-400 hover:border-pink-500/30 hover:text-pink-600 dark:hover:text-pink-400'
                }`}
              >
                <i className="fas fa-venus text-pink-500 dark:text-pink-400"></i>
                <span>Lady</span>
                <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                  importFilterTab === 'lady' ? 'bg-pink-600 text-[#ffffff]' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'
                }`}>
                  {validationRows.filter((v: any) => v.user?.qualification === 'LAD').length}
                </span>
              </button>
            </div>

            {/* Scrollable validation list */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {validationRows.map((v: any, index: number) => {
                const matchesFilter = 
                  importFilterTab === 'all' || 
                  (importFilterTab === 'update' && v.decisionAction === 'update') || 
                  (importFilterTab === 'create' && v.decisionAction === 'create') ||
                  (importFilterTab === 'conflict' && v.state === 'conflict_omonimia') ||
                  (importFilterTab === 'lady' && v.user?.qualification === 'LAD');

                if (!matchesFilter) return null;

                const isConflict = v.state === 'conflict_omonimia';
                const isUpdate = v.state === 'update';
                const isCreate = v.state === 'create';

                return (
                  <div 
                    key={index} 
                    className={`border rounded-2xl transition-all overflow-hidden ${
                      isConflict 
                        ? 'border-orange-500 bg-orange-500/[0.03] shadow-[0_0_20px_rgba(249,115,22,0.05)]' 
                        : isUpdate 
                          ? 'border-blue-500/40 bg-blue-500/[0.02]' 
                          : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-950'
                    }`}
                  >
                    {/* State banner */}
                    <div className={`px-4 py-2 border-b flex items-center justify-between gap-3 text-xs font-black uppercase tracking-widest ${
                      isConflict 
                        ? 'bg-orange-500/10 border-orange-500/30 text-orange-700 dark:text-orange-400' 
                        : isUpdate 
                          ? 'bg-blue-500/15 border-blue-500/40 text-blue-700 dark:text-blue-200' 
                          : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                    }`}>
                      <span className="flex items-center gap-2">
                        {isConflict && <i className="fas fa-exclamation-triangle"></i>}
                        {isUpdate && <i className="fas fa-user-edit"></i>}
                        {isCreate && <i className="fas fa-user-plus"></i>}
                        {isConflict ? 'Rilevato Conflitto (Possibile Omonimia)' : isUpdate ? 'Pianificato per Aggiornamento' : 'Nuovo Tiratore'}
                      </span>
                      <span className="opacity-90 text-[10px] lowercase italic font-normal">
                        {v.message || (isCreate ? 'Verrò creato come nuova scheda' : '')}
                      </span>
                    </div>

                    <div className="p-4 sm:p-5 space-y-4">
                      {/* Main Data Split or Info Layout */}
                      {isConflict ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {/* File data (excel) */}
                          <div className="bg-[#ffffff] dark:bg-neutral-900/60 rounded-xl p-4 border border-neutral-200 dark:border-neutral-800">
                            <h5 className="text-[10px] font-black text-orange-600 dark:text-orange-500 uppercase tracking-widest mb-3">Da file caricato (Excel)</h5>
                            <div className="space-y-2">
                              <p className="text-sm font-black text-neutral-900 dark:text-[#ffffff] italic">{v.user.name} {v.user.surname}</p>
                              <div className="grid grid-cols-2 gap-2 text-xs text-neutral-700 dark:text-neutral-300">
                                <div><span className="text-neutral-500 dark:text-neutral-400">Codice:</span> <span className="font-mono uppercase">{v.user.shooter_code || 'Non inserito'}</span></div>
                                <div><span className="text-neutral-500 dark:text-neutral-400">Email:</span> <span>{v.user.email}</span></div>
                                <div><span className="text-neutral-500 dark:text-neutral-400">Società:</span> <span className="italic">{v.user.society || 'Nessuna'}</span></div>
                                <div><span className="text-neutral-500 dark:text-neutral-400">Qualifica:</span> <span>{v.user.qualification || 'Nessuna'}</span></div>
                              </div>
                            </div>
                          </div>

                          {/* Existing data (db) */}
                          <div className="bg-[#ffffff] dark:bg-neutral-900/50 rounded-xl p-4 border border-neutral-200 dark:border-neutral-800/60">
                            <h5 className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest mb-3">Esistente nel database</h5>
                            <div className="space-y-2">
                              <p className="text-sm font-black text-neutral-800 dark:text-neutral-200 italic">{v.existing?.name} {v.existing?.surname}</p>
                              <div className="grid grid-cols-2 gap-2 text-xs text-neutral-700 dark:text-neutral-300 font-medium">
                                <div><span className="text-neutral-500 dark:text-neutral-400">Codice:</span> <span className="font-mono uppercase">{v.existing?.shooter_code || 'Non impostato'}</span></div>
                                <div><span className="text-neutral-500 dark:text-neutral-400">Email:</span> <span>{v.existing?.email}</span></div>
                                <div><span className="text-neutral-500 dark:text-neutral-400">Società:</span> <span className="italic">{v.existing?.society || 'Nessuna'}</span></div>
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div>
                            <p className="text-sm font-black text-neutral-900 dark:text-[#ffffff] italic flex items-center gap-2">
                              {v.user.name} {v.user.surname}
                              {v.user.qualification === 'LAD' && (
                                <span className="inline-flex items-center gap-1 bg-pink-500/10 text-pink-600 dark:text-pink-400 border border-pink-500/30 font-black uppercase text-[9px] tracking-wider px-2 py-0.5 rounded-md shadow-[0_0_10px_rgba(236,72,153,0.1)] animate-pulse">
                                  <i className="fas fa-venus text-[10px]"></i> Qualifica Lady
                                </span>
                              )}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-xs text-neutral-600 dark:text-neutral-300">
                              <span><i className="fas fa-envelope text-neutral-400 mr-1"></i> {v.user.email}</span>
                              {v.user.shooter_code && <span><i className="fas fa-id-card text-neutral-400 mr-1 font-mono"></i> <span className="uppercase">{v.user.shooter_code}</span></span>}
                              {v.user.society && <span><i className="fas fa-building text-neutral-400 mr-1"></i> <span className="italic">{v.user.society}</span></span>}
                            </div>
                          </div>
                          {isUpdate && v.existing && (
                            <div className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1">
                              <span>Aggiornerà il profilo:</span>
                              <span className="font-bold text-neutral-800 dark:text-neutral-200 bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 px-2 py-1 rounded-lg">
                                ID {v.existing.id} - {v.existing.name} {v.existing.surname}
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {v.decisionAction === 'update' && v.existing && (() => {
                        const diffs = getProposedChanges(v);
                        if (diffs.length === 0) {
                          return (
                            <div className="bg-neutral-100/70 dark:bg-neutral-900/30 border border-neutral-200 dark:border-neutral-800/60 rounded-xl p-3 text-xs text-neutral-600 dark:text-neutral-300 italic mt-2">
                              <i className="fas fa-info-circle text-neutral-400 mr-2"></i>
                              Tutti i dati personali nel database coincidono con il file Excel. Nessuna modifica necessaria.
                            </div>
                          );
                        }
                        return (
                          <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-4 space-y-2 animate-in fade-in duration-300 mt-2">
                            <h6 className="text-[10px] font-black text-blue-700 dark:text-blue-400 uppercase tracking-widest flex items-center gap-1.5">
                              <i className="fas fa-exchange-alt"></i> Modifiche personali che verranno salvate:
                            </h6>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                              {diffs.map((d, dIdx) => (
                                <div key={dIdx} className="bg-[#ffffff] dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 rounded-lg p-2.5 flex flex-col justify-between text-xs hover:border-blue-500/30 transition-colors">
                                  <span className="text-neutral-500 dark:text-neutral-400 font-extrabold uppercase text-[9px] tracking-wider mb-1">{d.label}</span>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-neutral-600 dark:text-neutral-300 line-through truncate max-w-[120px]" title={d.oldVal}>{d.oldVal}</span>
                                    <i className="fas fa-arrow-right text-[10px] text-blue-500"></i>
                                    <span className="text-blue-700 dark:text-blue-400 font-bold truncate max-w-[150px]" title={d.newVal}>{d.newVal}</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })()}

                      {/* Interactive Choice (Only for Conflict & optionally Customizable) */}
                      {isConflict && (
                        <div className="border-t border-neutral-200 dark:border-neutral-800/60 pt-4 space-y-4">
                          <label className="block text-xs font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">
                            Seleziona l'azione corretta da applicare:
                          </label>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {/* Option 1: Update Existing Profile */}
                            <button
                              type="button"
                              onClick={() => {
                                const copy = [...validationRows];
                                copy[index].decisionAction = 'update';
                                copy[index].decisionEmail = v.user.email; // reset to original
                                setValidationRows(copy);
                              }}
                              className={`flex items-start gap-3 p-4 rounded-xl border transition-all text-left ${
                                v.decisionAction === 'update'
                                  ? 'border-blue-500 bg-blue-500/10 shadow-[0_0_15px_rgba(59,130,246,0.15)] text-neutral-900 dark:text-[#ffffff]'
                                  : 'border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-900/30 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-900/60'
                              }`}
                            >
                              <div className="mt-1">
                                <span className={`w-4 h-4 rounded-full border flex items-center justify-center ${v.decisionAction === 'update' ? 'border-blue-500 text-blue-500' : 'border-neutral-400 dark:border-neutral-600'}`}>
                                  {v.decisionAction === 'update' && <span className="w-2 h-2 rounded-full bg-blue-500"></span>}
                                </span>
                              </div>
                              <div>
                                <h6 className="text-xs font-black uppercase tracking-wider mb-1">Unisci ed Aggiorna Profilo</h6>
                                <p className="text-[10px] leading-relaxed text-neutral-500 dark:text-neutral-400">
                                  Integrazione sicura. Aggiorna i dati del tiratore esistente ({v.existing?.name} {v.existing?.surname}) con i dati caricati.
                                </p>
                              </div>
                            </button>

                            {/* Option 2: Create Separate profile */}
                            <button
                              type="button"
                              onClick={() => {
                                const copy = [...validationRows];
                                copy[index].decisionAction = 'create';
                                // Proponi default unico d'accesso
                                if (v.user.email) {
                                  copy[index].decisionEmail = v.user.email;
                                } else {
                                  const cleanName = (v.user.name || 'user').toLowerCase().replace(/\s+/g, '');
                                  const cleanSurname = (v.user.surname || 'surname').toLowerCase().replace(/\s+/g, '');
                                  copy[index].decisionEmail = `${cleanName}.${cleanSurname}@gmail.com`;
                                }
                                setValidationRows(copy);
                              }}
                              className={`flex items-start gap-3 p-4 rounded-xl border transition-all text-left ${
                                v.decisionAction === 'create'
                                  ? 'border-orange-500 bg-orange-500/10 shadow-[0_0_15px_rgba(249,115,22,0.15)] text-neutral-900 dark:text-[#ffffff]'
                                  : 'border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-900/30 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-900/60'
                              }`}
                            >
                              <div className="mt-1">
                                <span className={`w-4 h-4 rounded-full border flex items-center justify-center ${v.decisionAction === 'create' ? 'border-orange-500 text-orange-500' : 'border-neutral-400 dark:border-neutral-600'}`}>
                                  {v.decisionAction === 'create' && <span className="w-2 h-2 rounded-full bg-orange-500"></span>}
                                </span>
                              </div>
                              <div>
                                <h6 className="text-xs font-black uppercase tracking-wider mb-1">Registra come Nuovo Tiratore</h6>
                                <p className="text-[10px] leading-relaxed text-neutral-500 dark:text-neutral-400">
                                  Gestione Omonimia. Lascia intatto il tiratore esistente e crea una nuova ed indipendente scheda personale.
                                </p>
                              </div>
                            </button>
                          </div>

                          {/* Email Customization Field if 'create' is active for this row */}
                          {v.decisionAction === 'create' && (
                            <div className="bg-[#ffffff] dark:bg-neutral-900/70 border border-neutral-200 dark:border-neutral-800 p-4 rounded-xl space-y-2 animate-in slide-in-from-top-2 duration-200">
                              <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest block">
                                <i className="fas fa-key text-orange-500 mr-1"></i> E-mail d'Accesso Unica del Nuovo Profilo (Omonimo)
                              </label>
                              <p className="text-[10px] text-neutral-500 dark:text-neutral-400">
                                Poiché l'e-mail deve essere univoca per ciascun tiratore, per consentire l'accesso separato a Pippo e Pippo2, abbiamo generato un indirizzo e-mail unico di login. Puoi modificarlo liberamente:
                              </p>
                              <input 
                                type="email"
                                required
                                value={v.decisionEmail}
                                onChange={(e) => {
                                  const copy = [...validationRows];
                                  copy[index].decisionEmail = e.target.value;
                                  setValidationRows(copy);
                                }}
                                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:border-orange-500 focus:outline-none transition-all font-semibold"
                                placeholder="Inserisci un'email unica di login"
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Actions Footer */}
            <div className="p-6 bg-neutral-50 dark:bg-neutral-950/60 border-t border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <button 
                onClick={() => setValidationRows(null)}
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 font-black text-xs uppercase tracking-widest transition-all cursor-pointer text-center"
              >
                Annulla Importazione
              </button>
              <button 
                onClick={handleSaveImportedUsers}
                className="w-full sm:w-auto px-10 py-3.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-[#ffffff] font-black text-xs uppercase tracking-widest transition-all shadow-lg flex items-center justify-center gap-2 cursor-pointer"
              >
                <i className="fas fa-check-circle"></i> Conferma ed Elabora {validationRows.length} Utenti
              </button>
            </div>
          </div>
        </div>
      , document.body)}
      {editRevealModal && editingUser && (
        <ConfirmContactRevealModal
          isOpen={true}
          field={editRevealModal.field}
          targetName={`${editingUser.surname || ''} ${editingUser.name || ''}`.trim()}
          loading={editRevealModal.loading}
          error={editRevealModal.error}
          onCancel={() => {
            if (!editRevealModal.loading) setEditRevealModal(null);
          }}
          onConfirm={async () => {
            const targetField = editRevealModal.field;
            setEditRevealModal(prev => prev ? { ...prev, loading: true, error: null } : null);
            try {
              const res = await fetch('/api/privacy/reveal-contact', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'X-Requested-With': 'fetch',
                  ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({
                  targetUserId: editingUser.id,
                  field: targetField,
                }),
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok) {
                throw new Error(data?.error || 'Impossibile visualizzare il dato.');
              }
              const revealed = String(data?.value || '').trim();
              if (targetField === 'email') setEmail(revealed);
              if (targetField === 'phone') setPhone(revealed);
              setEditRevealModal(null);
            } catch (err: any) {
              setEditRevealModal(prev => prev ? { ...prev, loading: false, error: err?.message || 'Errore durante la verifica.' } : null);
            }
          }}
        />
      )}
    </div>
  );
};

export default UserManagement;
