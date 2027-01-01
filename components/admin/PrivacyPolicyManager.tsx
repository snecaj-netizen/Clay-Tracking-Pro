import React, { useEffect, useState } from 'react';
import {
  DEFAULT_PRIVACY_POLICY,
  PrivacyPolicyData,
  normalizePrivacyPolicy,
} from '../../lib/privacyPolicy';
import { getSectionConfig } from '../../lib/sectionAccess';
import { useUI } from '../../contexts/UIContext';
import PrivacyPolicyView from '../PrivacyPolicyView';

interface PrivacyPolicyManagerProps {
  token: string;
  appSettings?: any;
  onSettingsUpdate?: () => void;
  onOpenReleases?: () => void;
}

export const PrivacyPolicyManager: React.FC<PrivacyPolicyManagerProps> = ({
  token,
  appSettings,
  onSettingsUpdate,
  onOpenReleases,
}) => {
  const { triggerToast, triggerConfirm } = useUI();
  const [activeMode, setActiveMode] = useState<'edit' | 'preview'>('edit');
  const [previewTheme, setPreviewTheme] = useState<'light' | 'dark'>('light');
  const [draft, setDraft] = useState<PrivacyPolicyData>(() =>
    normalizePrivacyPolicy(appSettings?.privacy_policy)
  );
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const isReleaseEnabled = Boolean(
    getSectionConfig(appSettings, 'privacy_policy').globalEnabled
  );

  useEffect(() => {
    if (!hasUnsavedChanges) {
      setDraft(normalizePrivacyPolicy(appSettings?.privacy_policy));
    }
  }, [appSettings?.privacy_policy, hasUnsavedChanges]);

  const updateField = <K extends keyof PrivacyPolicyData>(
    field: K,
    value: PrivacyPolicyData[K]
  ) => {
    setDraft((prev) => ({ ...prev, [field]: value }));
    setHasUnsavedChanges(true);
  };

  const handleSave = async () => {
    if (!token) return;
    if (!draft.controllerName.trim() || !draft.controllerEmail.trim() || !draft.markdownContent.trim()) {
      triggerToast('Compila nome titolare, email e testo dell’informativa.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const payload: PrivacyPolicyData = {
        ...draft,
        title: draft.title.trim() || DEFAULT_PRIVACY_POLICY.title,
        lastUpdated: draft.lastUpdated.trim() || new Date().toLocaleDateString('it-IT'),
        controllerName: draft.controllerName.trim(),
        controllerType: draft.controllerType.trim(),
        controllerEmail: draft.controllerEmail.trim(),
        controllerAddress: draft.controllerAddress.trim(),
      };
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ key: 'privacy_policy', value: payload }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Errore durante il salvataggio');
      }
      setDraft(payload);
      setHasUnsavedChanges(false);
      onSettingsUpdate?.();
      triggerToast('Informativa Privacy salvata con successo.', 'success');
    } catch (err: any) {
      triggerToast(err.message || 'Errore durante il salvataggio', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRestoreDefaults = () => {
    triggerConfirm(
      'Ripristina testo predefinito',
      'Vuoi sostituire il contenuto attuale dell’editor con il testo standard precompilato? Potrai comunque modificarlo prima di salvare.',
      () => {
        setDraft({
          ...DEFAULT_PRIVACY_POLICY,
          lastUpdated: new Date().toLocaleDateString('it-IT'),
        });
        setHasUnsavedChanges(true);
        triggerToast('Testo predefinito caricato nell’editor. Ricorda di salvare.', 'info');
      },
      'Ripristina',
      'primary'
    );
  };

  const handleSetTodayDate = () => {
    updateField('lastUpdated', new Date().toLocaleDateString('it-IT'));
  };

  const handleCopyPrivacyLink = () => {
    const url = `${window.location.origin}/privacy`;
    navigator.clipboard
      .writeText(url)
      .then(() => {
        triggerToast('Link /privacy copiato negli appunti.', 'success');
      })
      .catch(() => {
        triggerToast('Impossibile copiare il link.', 'error');
      });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-orange-600/15 dark:bg-orange-600/20 text-orange-600 dark:text-orange-500 flex items-center justify-center text-lg shrink-0">
              <i className="fas fa-user-shield"></i>
            </div>
            <span>Informativa Privacy</span>
          </h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 font-medium mt-1">
            Modifica i dati del titolare e il testo dell&apos;informativa GDPR. Finché resta su Solo Admin in Rilascio Sezioni puoi vederla solo tu in anteprima.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasUnsavedChanges && (
            <button
              type="button"
              onClick={() => {
                setDraft(normalizePrivacyPolicy(appSettings?.privacy_policy));
                setHasUnsavedChanges(false);
              }}
              disabled={isSaving}
              className="px-3.5 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              Annulla
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || !hasUnsavedChanges}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 ${
              hasUnsavedChanges
                ? 'bg-orange-600 hover:bg-orange-500 text-[#ffffff] shadow-lg shadow-orange-600/20'
                : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-400 dark:text-neutral-500 border border-neutral-200 dark:border-neutral-700 cursor-not-allowed'
            }`}
          >
            <i className={`fas ${isSaving ? 'fa-spinner fa-spin' : 'fa-save'}`}></i>
            <span>{isSaving ? 'Salvataggio...' : hasUnsavedChanges ? 'Salva modifiche' : 'Salvato'}</span>
          </button>
        </div>
      </div>

      {/* Release Status Card */}
      <div
        className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isReleaseEnabled
            ? 'bg-emerald-500/10 border-emerald-500/30'
            : 'bg-amber-500/10 border-amber-500/30'
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              isReleaseEnabled
                ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                : 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
            }`}
          >
            <i className={`fas ${isReleaseEnabled ? 'fa-globe' : 'fa-lock'} text-sm`}></i>
          </div>
          <div className="min-w-0">
            <div className={`text-sm font-bold ${isReleaseEnabled ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
              {isReleaseEnabled
                ? 'Stato pubblico: Pubblicata'
                : 'Stato pubblico: Bozza (Solo Admin)'}
            </div>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
              {isReleaseEnabled
                ? 'La pagina /privacy e i link nel footer pubblico e nella schermata di accesso sono visibili a tutti.'
                : 'Nessun utente vede la pagina /privacy o i relativi link finché non la attivi in Rilascio Sezioni.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyPrivacyLink}
            className="px-3 py-2 rounded-xl bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-[#ffffff] text-[11px] font-bold transition-colors whitespace-nowrap flex items-center gap-1.5"
          >
            <i className="fas fa-copy text-[10px]"></i>
            <span>Copia link</span>
          </button>
          {onOpenReleases && (
            <button
              type="button"
              onClick={onOpenReleases}
              className="px-3.5 py-2 rounded-xl bg-orange-600/15 border border-orange-500/40 text-orange-600 dark:text-orange-400 hover:bg-orange-600 hover:text-[#ffffff] text-[11px] font-bold transition-all whitespace-nowrap flex items-center gap-1.5"
            >
              <i className="fas fa-sliders-h text-[10px]"></i>
              <span>Gestisci rilascio</span>
            </button>
          )}
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 gap-1">
          <button
            type="button"
            onClick={() => setActiveMode('edit')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 ${
              activeMode === 'edit'
                ? 'bg-orange-600 text-[#ffffff] shadow-sm'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
            }`}
          >
            <i className="fas fa-edit text-[11px]"></i>
            <span>Modifica testo</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveMode('preview')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 ${
              activeMode === 'preview'
                ? 'bg-orange-600 text-[#ffffff] shadow-sm'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
            }`}
          >
            <i className="fas fa-eye text-[11px]"></i>
            <span>Anteprima privata</span>
          </button>
        </div>

        {activeMode === 'preview' ? (
          <div className="inline-flex p-1 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 gap-1">
            <button
              type="button"
              onClick={() => setPreviewTheme('light')}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors flex items-center gap-1.5 ${
                previewTheme === 'light'
                  ? 'bg-neutral-800 dark:bg-neutral-700 text-[#ffffff]'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
              }`}
            >
              <i className="fas fa-sun text-[10px]"></i>
              <span>Chiara</span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewTheme('dark')}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors flex items-center gap-1.5 ${
                previewTheme === 'dark'
                  ? 'bg-neutral-800 dark:bg-neutral-700 text-[#ffffff]'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
              }`}
            >
              <i className="fas fa-moon text-[10px]"></i>
              <span>Scura</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleRestoreDefaults}
            className="px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-orange-600 dark:hover:text-orange-400 text-[11px] font-bold transition-colors flex items-center gap-1.5"
          >
            <i className="fas fa-undo text-[10px]"></i>
            <span>Ripristina testo predefinito</span>
          </button>
        )}
      </div>

      {/* Content */}
      {activeMode === 'edit' ? (
        <div className="space-y-4">
          {/* Metadata Card */}
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-6 space-y-4">
            <h3 className="text-xs font-black uppercase tracking-widest text-neutral-500 dark:text-neutral-400 flex items-center gap-2">
              <i className="fas fa-id-card text-orange-600 dark:text-orange-500"></i>
              <span>Dati Titolare e Intestazione</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                  Titolo pagina
                </label>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => updateField('title', e.target.value)}
                  className="w-full rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 focus:border-orange-500 px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] outline-none transition-colors"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                  Ultimo aggiornamento
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={draft.lastUpdated}
                    onChange={(e) => updateField('lastUpdated', e.target.value)}
                    placeholder="GG/MM/AAAA"
                    className="flex-1 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 focus:border-orange-500 px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] outline-none transition-colors tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={handleSetTodayDate}
                    className="px-3 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 text-[11px] font-bold transition-colors whitespace-nowrap"
                  >
                    Oggi
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 md:col-span-2">
                <label className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                  Sottotitolo
                </label>
                <input
                  type="text"
                  value={draft.subtitle}
                  onChange={(e) => updateField('subtitle', e.target.value)}
                  className="w-full rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 focus:border-orange-500 px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] outline-none transition-colors"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                  Nome del Titolare *
                </label>
                <input
                  type="text"
                  value={draft.controllerName}
                  onChange={(e) => updateField('controllerName', e.target.value)}
                  className="w-full rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 focus:border-orange-500 px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] outline-none transition-colors"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                  Qualifica / Tipologia
                </label>
                <input
                  type="text"
                  value={draft.controllerType}
                  onChange={(e) => updateField('controllerType', e.target.value)}
                  placeholder="Privato (persona fisica)"
                  className="w-full rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 focus:border-orange-500 px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 outline-none transition-colors"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                  Email di contatto Privacy *
                </label>
                <input
                  type="email"
                  value={draft.controllerEmail}
                  onChange={(e) => updateField('controllerEmail', e.target.value)}
                  placeholder="info@clayperformance.it"
                  className="w-full rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 focus:border-orange-500 px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 outline-none transition-colors"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                  Sede / Indirizzo (facoltativo)
                </label>
                <input
                  type="text"
                  value={draft.controllerAddress}
                  onChange={(e) => updateField('controllerAddress', e.target.value)}
                  placeholder="Es. Comune (Provincia), Italia"
                  className="w-full rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 focus:border-orange-500 px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 outline-none transition-colors"
                />
              </div>
            </div>
          </div>

          {/* Markdown Editor Card */}
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-black uppercase tracking-widest text-neutral-500 dark:text-neutral-400 flex items-center gap-2">
                <i className="fas fa-file-alt text-orange-600 dark:text-orange-500"></i>
                <span>Testo dell&apos;Informativa (Markdown)</span>
              </h3>
              <span className="text-[11px] text-neutral-500">
                Supporta titoli (<code className="font-mono">## Titolo</code>), grassetto (<code className="font-mono">**testo**</code>), elenchi (<code className="font-mono">- voce</code>) e separatori (<code className="font-mono">---</code>)
              </span>
            </div>
            <textarea
              value={draft.markdownContent}
              onChange={(e) => updateField('markdownContent', e.target.value)}
              rows={20}
              spellCheck={true}
              className="w-full rounded-2xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 focus:border-orange-500 p-4 text-sm font-mono leading-relaxed text-neutral-900 dark:text-neutral-100 outline-none transition-colors resize-y min-h-[360px]"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
              <span>
                Prima della pubblicazione definitiva, si consiglia una rapida verifica del testo con un consulente/legale di fiducia.
              </span>
              <span className="tabular-nums">{draft.markdownContent.length} caratteri</span>
            </div>
          </div>
        </div>
      ) : (
        <PrivacyPolicyView
          policy={draft}
          theme={previewTheme}
          isPreview={true}
          isReleaseEnabled={isReleaseEnabled}
          embedded={true}
        />
      )}
    </div>
  );
};

export default PrivacyPolicyManager;
