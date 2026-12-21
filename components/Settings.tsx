
import React, { useRef, useState } from 'react';
import { Competition, Cartridge, CartridgeType, AppData, User } from '../types';

interface SettingsProps {
  user: User | null;
  token: string | null;
  competitions: Competition[];
  cartridges: Cartridge[];
  cartridgeTypes: CartridgeType[];
  clientId: string;
  onClientIdChange: (id: string) => void;
  onImport: (data: AppData) => void;
  syncStatus: string;
  lastSync: string | null;
  isDriveConnected: boolean;
  onConnectDrive: () => void;
  onDisconnectDrive: () => void;
  onSaveDrive: () => void;
  onLoadDrive: () => void;
  appSettings?: any;
  onSettingsUpdate?: () => void;
  societies?: any[];
}

const Settings: React.FC<SettingsProps> = ({ 
  user, token, competitions, cartridges, cartridgeTypes, clientId, onClientIdChange, onImport, 
  syncStatus, lastSync, isDriveConnected, onConnectDrive, onDisconnectDrive, onSaveDrive, onLoadDrive,
  appSettings, onSettingsUpdate, societies
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState('');
  const [isUnlocked, setIsUnlocked] = useState(sessionStorage.getItem('settings_unlocked') === 'true');
  const [passError, setPassError] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const currentOrigin = window.location.origin;

  const handleUpdateAppSetting = async (key: string, value: any) => {
    if (!token) return;
    setIsSaving(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ key, value })
      });
      if (res.ok) {
        onSettingsUpdate?.();
      }
    } catch (err) {
      console.error('Error updating setting:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const defaultAccess = { enabled: false, accessType: 'all', allowedSocieties: [] };
  
  const normalizeAccess = (access: any) => {
    if (typeof access === 'boolean') {
      return { enabled: access, accessType: 'all', allowedSocieties: [] };
    }
    return { ...defaultAccess, ...access };
  };

  const resultsAccess = appSettings?.event_results_access || {};
  const tiratoriAccess = normalizeAccess(resultsAccess.tiratori);
  const societaAccess = normalizeAccess(resultsAccess.societa);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/admin/settings/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        setIsUnlocked(true);
        sessionStorage.setItem('settings_unlocked', 'true');
        setPassError(false);
        setPassword('');
      } else {
        setPassError(true);
        setPassword('');
        setTimeout(() => setPassError(false), 2000);
      }
    } catch {
      setPassError(true);
      setPassword('');
      setTimeout(() => setPassError(false), 2000);
    }
  };

  const handleExport = () => {
    const data: AppData = { competitions, cartridges, cartridgeTypes };
    const dataStr = JSON.stringify(data, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `clay_tracker_pro_full_backup_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportAll = async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/admin/export-all', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Errore durante l\'esportazione');
      const data = await res.json();
      const dataStr = JSON.stringify(data, null, 2);
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `clay_tracker_pro_FULL_SYSTEM_BACKUP_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (_) {
      alert("Errore durante l'esportazione");
    }
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Sezione Backup Manuale - Sempre Visibile */}
      <section className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 sm:p-8">
        <h2 className="text-lg sm:text-xl font-extrabold text-neutral-900 dark:text-[#ffffff] tracking-tight mb-6 flex items-center gap-3">
          <i className="fas fa-hdd text-blue-600 dark:text-blue-400"></i> Backup Manuale
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button onClick={handleExport} className="flex items-center justify-center gap-3 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-900 dark:text-[#ffffff] font-bold py-4 rounded-xl border border-neutral-200 dark:border-neutral-700 transition-all">
            <i className="fas fa-file-export text-[#c2410c] dark:text-[#fb923c]"></i> Esporta
          </button>
          {user?.role === 'admin' && (
            <button onClick={handleExportAll} className="flex items-center justify-center gap-3 bg-orange-600/15 hover:bg-orange-600/25 text-[#c2410c] dark:text-[#fb923c] font-bold py-4 rounded-xl border border-orange-500/30 transition-all">
              <i className="fas fa-database"></i> Esporta
            </button>
          )}
          <button onClick={() => fileInputRef.current?.click()} className="flex items-center justify-center gap-3 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-900 dark:text-[#ffffff] font-bold py-4 rounded-xl border border-neutral-200 dark:border-neutral-700 transition-all">
            <i className="fas fa-file-import text-blue-600 dark:text-blue-400"></i> Importa
          </button>
          <input type="file" ref={fileInputRef} onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (re) => {
              try {
                const json = JSON.parse(re.target?.result as string);
                if (json && typeof json === 'object') onImport(json);
              } catch (_) { alert("File non valido"); }
            };
            reader.readAsText(file);
          }} accept=".json" className="hidden" />
        </div>
        <p className="mt-4 text-[10px] text-neutral-500 dark:text-neutral-400 font-semibold uppercase tracking-wider text-center">
          Utilizza questi tasti per salvare o caricare i dati <span className="text-neutral-900 dark:text-[#ffffff]">manualmente</span> sul tuo dispositivo
        </p>
      </section>

      {user?.role === 'admin' && (
        <>
          {!isUnlocked ? (
            <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 sm:p-8 rounded-2xl text-center animate-in fade-in slide-in-from-bottom-4 duration-300">
              <div className="bg-orange-600/10 w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4 text-[#c2410c] dark:text-[#fb923c]">
                <i className="fas fa-lock text-xl"></i>
              </div>
              <h3 className="text-lg font-extrabold text-neutral-900 dark:text-[#ffffff] mb-4 tracking-tight">Cloud & Opzioni Avanzate</h3>
              <form onSubmit={handleUnlock} className="max-w-xs mx-auto space-y-3">
                <input 
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className={`w-full bg-neutral-50 dark:bg-neutral-950 border ${passError ? 'border-red-600' : 'border-neutral-300 dark:border-neutral-800'} rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] text-center text-sm focus:border-orange-600 outline-none transition-all font-mono`}
                />
                <button type="submit" className="w-full bg-orange-600 hover:bg-orange-700 dark:hover:bg-orange-500 text-white font-bold py-3 rounded-xl transition-all active:scale-95 text-xs uppercase tracking-wider">Sblocca Area Cloud</button>
              </form>
            </div>
          ) : (
            <div className="space-y-6 animate-in fade-in duration-300">
              <section className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 sm:p-8 relative overflow-hidden">
                <div className="relative z-10">
                  <div className="flex items-center justify-between mb-6">
                    <div>
                      <h2 className="text-lg sm:text-xl font-extrabold text-neutral-900 dark:text-[#ffffff] tracking-tight">Sincronizzazione Cloud</h2>
                      <div className="flex items-center gap-2 mt-1">
                        <span className={`w-2 h-2 rounded-full ${isDriveConnected ? 'bg-emerald-500' : 'bg-neutral-400 dark:bg-neutral-600'}`}></span>
                        <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                          {isDriveConnected ? 'Collegato al Cloud' : 'Disconnesso'}
                        </span>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400 font-semibold uppercase">Stato: <span className="text-[#c2410c] dark:text-[#fb923c]">{syncStatus.toUpperCase()}</span></p>
                      {lastSync && <p className="text-[10px] text-neutral-500 dark:text-neutral-400 font-semibold uppercase mt-1">Ultimo: {lastSync}</p>}
                    </div>
                  </div>

                  {!isDriveConnected ? (
                    <div className="space-y-4">
                      <button onClick={onConnectDrive} className="w-full bg-neutral-900 dark:bg-[#ffffff] hover:bg-neutral-800 dark:hover:bg-neutral-200 text-white dark:text-neutral-900 font-bold py-3.5 rounded-xl transition-all flex items-center justify-center gap-3 active:scale-95 group">
                        <i className="fab fa-google-drive text-orange-500 group-hover:scale-110 transition-transform"></i> COLLEGA DRIVE
                      </button>
                      <p className="text-center text-[10px] text-neutral-500 dark:text-neutral-400 font-semibold uppercase tracking-wider leading-relaxed">
                        Collega Drive per sincronizzare <span className="text-neutral-900 dark:text-[#ffffff]">gare, allenamenti e magazzino</span> automaticamente
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <button onClick={onSaveDrive} className="bg-orange-600 hover:bg-orange-700 dark:hover:bg-orange-500 text-white font-bold py-3.5 rounded-xl transition-all flex items-center justify-center gap-3 active:scale-95">
                          {syncStatus === 'syncing' ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-cloud-upload-alt"></i>} SALVA ORA
                        </button>
                        <button onClick={onLoadDrive} className="bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-900 dark:text-[#ffffff] font-bold py-3.5 rounded-xl transition-all border border-neutral-200 dark:border-neutral-700 flex items-center justify-center gap-3 active:scale-95">
                          <i className="fas fa-cloud-download-alt"></i> RECUPERA TUTTO
                        </button>
                      </div>
                      <div className="flex justify-center mt-2">
                        <button onClick={onDisconnectDrive} className="text-neutral-500 dark:text-neutral-400 hover:text-red-600 dark:hover:text-red-400 text-[10px] font-bold uppercase tracking-wider transition-colors">Scollega Account</button>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              <section className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 sm:p-8">
                <div className="flex items-center gap-3 mb-6">
                  <i className="fas fa-shield-alt text-[#c2410c] dark:text-[#fb923c] text-xl"></i>
                  <h2 className="text-lg sm:text-xl font-extrabold text-neutral-900 dark:text-[#ffffff] tracking-tight">Accesso Risultati Gare</h2>
                </div>
                
                <div className="space-y-4">
                  <div className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">Accesso Tiratori</p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">Permetti ai tiratori di consultare i risultati delle gare</p>
                      </div>
                      <button 
                        onClick={() => handleUpdateAppSetting('event_results_access', { ...resultsAccess, tiratori: { ...tiratoriAccess, enabled: !tiratoriAccess.enabled } })}
                        disabled={isSaving}
                        className={`w-12 h-6 rounded-full transition-all relative shrink-0 ${tiratoriAccess.enabled ? 'bg-orange-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}
                      >
                        <div className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-all ${tiratoriAccess.enabled ? 'left-7' : 'left-1'}`}></div>
                      </button>
                    </div>
                    {tiratoriAccess.enabled && (
                      <div className="mt-4 pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-4">
                        <div className="flex flex-wrap gap-4">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input 
                              type="radio" 
                              name="tiratori_access_type" 
                              checked={tiratoriAccess.accessType === 'all'}
                              onChange={() => handleUpdateAppSetting('event_results_access', {
                                ...resultsAccess,
                                tiratori: { ...tiratoriAccess, accessType: 'all' }
                              })}
                              className="accent-orange-600"
                            />
                            <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">Tutti i tiratori</span>
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input 
                              type="radio" 
                              name="tiratori_access_type" 
                              checked={tiratoriAccess.accessType === 'specific'}
                              onChange={() => handleUpdateAppSetting('event_results_access', {
                                ...resultsAccess,
                                tiratori: { ...tiratoriAccess, accessType: 'specific' }
                              })}
                              className="accent-orange-600"
                            />
                            <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">Solo alcune società</span>
                          </label>
                        </div>
                        
                        {tiratoriAccess.accessType === 'specific' && (
                          <div className="mt-3 space-y-2 max-h-48 overflow-y-auto pr-2 custom-scrollbar">
                            {societies?.map(soc => (
                              <label key={soc.id} className="flex items-center gap-3 p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg cursor-pointer transition-colors">
                                <input 
                                  type="checkbox"
                                  checked={tiratoriAccess.allowedSocieties.includes(soc.name)}
                                  onChange={(e) => {
                                    const newSocieties = e.target.checked 
                                      ? [...tiratoriAccess.allowedSocieties, soc.name]
                                      : tiratoriAccess.allowedSocieties.filter((s: string) => s !== soc.name);
                                    handleUpdateAppSetting('event_results_access', {
                                      ...resultsAccess,
                                      tiratori: { ...tiratoriAccess, allowedSocieties: newSocieties }
                                    });
                                  }}
                                  className="w-4 h-4 rounded border-neutral-300 dark:border-neutral-700 accent-orange-600"
                                />
                                <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">{soc.name}</span>
                              </label>
                            ))}
                            {(!societies || societies.length === 0) && (
                              <p className="text-xs text-neutral-500 italic">Nessuna società trovata.</p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">Accesso Società</p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">Permetti alle società di consultare i risultati delle gare</p>
                      </div>
                      <button 
                        onClick={() => handleUpdateAppSetting('event_results_access', { ...resultsAccess, societa: { ...societaAccess, enabled: !societaAccess.enabled } })}
                        disabled={isSaving}
                        className={`w-12 h-6 rounded-full transition-all relative shrink-0 ${societaAccess.enabled ? 'bg-orange-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}
                      >
                        <div className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-all ${societaAccess.enabled ? 'left-7' : 'left-1'}`}></div>
                      </button>
                    </div>
                    {societaAccess.enabled && (
                      <div className="mt-4 pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-4">
                        <div className="flex flex-wrap gap-4">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input 
                              type="radio" 
                              name="societa_access_type" 
                              checked={societaAccess.accessType === 'all'}
                              onChange={() => handleUpdateAppSetting('event_results_access', {
                                ...resultsAccess,
                                societa: { ...societaAccess, accessType: 'all' }
                              })}
                              className="accent-orange-600"
                            />
                            <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">Tutte le società</span>
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input 
                              type="radio" 
                              name="societa_access_type" 
                              checked={societaAccess.accessType === 'specific'}
                              onChange={() => handleUpdateAppSetting('event_results_access', {
                                ...resultsAccess,
                                societa: { ...societaAccess, accessType: 'specific' }
                              })}
                              className="accent-orange-600"
                            />
                            <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">Solo alcune società</span>
                          </label>
                        </div>
                        
                        {societaAccess.accessType === 'specific' && (
                          <div className="mt-3 space-y-2 max-h-48 overflow-y-auto pr-2 custom-scrollbar">
                            {societies?.map(soc => (
                              <label key={soc.id} className="flex items-center gap-3 p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg cursor-pointer transition-colors">
                                <input 
                                  type="checkbox"
                                  checked={societaAccess.allowedSocieties.includes(soc.name)}
                                  onChange={(e) => {
                                    const newSocieties = e.target.checked 
                                      ? [...societaAccess.allowedSocieties, soc.name]
                                      : societaAccess.allowedSocieties.filter((s: string) => s !== soc.name);
                                    handleUpdateAppSetting('event_results_access', {
                                      ...resultsAccess,
                                      societa: { ...societaAccess, allowedSocieties: newSocieties }
                                    });
                                  }}
                                  className="w-4 h-4 rounded border-neutral-300 dark:border-neutral-700 accent-orange-600"
                                />
                                <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">{soc.name}</span>
                              </label>
                            ))}
                            {(!societies || societies.length === 0) && (
                              <p className="text-xs text-neutral-500 italic">Nessuna società trovata.</p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                <div className="mt-6 p-4 bg-orange-600/10 border border-orange-500/20 rounded-xl">
                  <p className="text-[11px] text-[#c2410c] dark:text-[#fb923c] font-semibold text-center leading-relaxed">
                    Nota: L&apos;amministratore ha sempre accesso completo a tutti i risultati, indipendentemente da queste impostazioni.
                  </p>
                </div>
              </section>

              <div className="flex justify-center">
                <button onClick={() => setShowAdvanced(!showAdvanced)} className="text-neutral-500 dark:text-neutral-400 hover:text-[#c2410c] dark:hover:text-[#fb923c] text-[10px] font-bold uppercase tracking-wider transition-all flex items-center gap-2">
                  <i className={`fas ${showAdvanced ? 'fa-eye-slash' : 'fa-cog'}`}></i> {showAdvanced ? 'Nascondi Opzioni Avanzate' : 'Mostra Opzioni Avanzate'}
                </button>
              </div>

              {showAdvanced && (
                <div className="space-y-6 animate-in fade-in slide-in-from-top-4 duration-300">
                  <section className={`bg-[#ffffff] dark:bg-neutral-900 border ${syncStatus === 'api_disabled' ? 'border-red-500' : 'border-neutral-200 dark:border-neutral-800'} rounded-2xl p-6`}>
                    <div className="flex items-center gap-3 mb-4">
                      <i className={`fas ${syncStatus === 'api_disabled' ? 'fa-exclamation-circle text-red-500' : 'fa-tools text-neutral-500 dark:text-neutral-400'} text-lg`}></i>
                      <h2 className="text-sm font-extrabold tracking-tight text-neutral-900 dark:text-[#ffffff]">Configurazione Tecnica</h2>
                    </div>
                    <div className="space-y-4">
                      <div className="bg-neutral-50 dark:bg-neutral-950 p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800">
                        <p className="text-[10px] text-neutral-500 dark:text-neutral-400 font-bold uppercase mb-1">Origin Autorizzata:</p>
                        <code className="text-[#c2410c] dark:text-[#fb923c] font-mono text-[11px] break-all">{currentOrigin}</code>
                      </div>
                      <div className="mt-4 space-y-2">
                        <label className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">Google Client ID</label>
                        <input type="text" value={clientId} onChange={(e) => onClientIdChange(e.target.value)} placeholder="Incolla il Client ID" className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] text-xs font-mono focus:border-orange-600 outline-none" />
                      </div>
                    </div>
                  </section>
                </div>
              )}

              <div className="text-center pt-4">
                <button onClick={() => { setIsUnlocked(false); sessionStorage.removeItem('settings_unlocked'); }} className="text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] text-[10px] font-bold uppercase tracking-wider">
                  <i className="fas fa-sign-out-alt mr-2"></i> Blocca Area Riservata
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default Settings;
