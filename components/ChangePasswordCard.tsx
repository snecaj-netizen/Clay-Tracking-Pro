import React, { useState } from 'react';
import { useUI } from '../contexts/UIContext';

interface ChangePasswordCardProps {
  token: string;
  theme?: 'console' | 'slate';
}

const ChangePasswordCard: React.FC<ChangePasswordCardProps> = ({
  token,
  theme = 'console',
}) => {
  const { triggerToast } = useUI();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!currentPassword) {
      setErrorMsg('Inserisci la password attuale.');
      return;
    }
    if (!newPassword) {
      setErrorMsg('Inserisci la nuova password.');
      return;
    }
    if (newPassword.length < 6) {
      setErrorMsg('La nuova password deve contenere almeno 6 caratteri.');
      return;
    }
    if (!confirmPassword) {
      setErrorMsg('Conferma la nuova password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Le nuove password non coincidono.');
      return;
    }
    if (newPassword === currentPassword) {
      setErrorMsg('La nuova password deve essere diversa da quella attuale.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/user/password', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        credentials: 'include',
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
          confirm_password: confirmPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = data.error || 'Errore durante l\'aggiornamento della password.';
        setErrorMsg(message);
        triggerToast(message, 'error');
        return;
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowCurrent(false);
      setShowNew(false);
      setShowConfirm(false);
      setSuccessMsg('Password aggiornata con successo.');
      triggerToast('Password aggiornata con successo.', 'success');
    } catch {
      const message = 'Errore di connessione durante il cambio password.';
      setErrorMsg(message);
      triggerToast(message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const isSlate = theme === 'slate';

  const cardClass = isSlate
    ? 'bg-slate-950/50 border border-slate-800 rounded-2xl p-6 space-y-5'
    : 'bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4';

  const titleClass = isSlate
    ? 'text-base font-black text-[#ffffff] uppercase tracking-tight flex items-center gap-2'
    : 'text-base font-bold text-neutral-900 dark:text-[#ffffff] flex items-center gap-2';

  const descClass = isSlate
    ? 'text-xs text-slate-400 mt-1'
    : 'text-xs text-neutral-600 dark:text-neutral-400 mt-1';

  const labelClass = isSlate
    ? 'text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1 block mb-1.5'
    : 'text-xs font-medium text-neutral-600 dark:text-neutral-400 block mb-1.5';

  const inputClass = isSlate
    ? 'w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 pr-11 text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-all min-w-0'
    : 'w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 pr-10 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none transition-colors min-w-0';

  const eyeBtnClass = isSlate
    ? 'absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors'
    : 'absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] transition-colors';

  const mismatch = Boolean(confirmPassword && newPassword && confirmPassword !== newPassword);

  return (
    <form onSubmit={handleSubmit} className={cardClass} noValidate>
      <div>
        <h3 className={titleClass}>
          <i className="fas fa-key text-orange-500 text-sm"></i>
          <span>Cambio Password</span>
        </h3>
        <p className={descClass}>
          Per sicurezza, inserisci la password attuale e digita la nuova password due volte.
        </p>
      </div>

      {errorMsg && (
        <div
          className={
            isSlate
              ? 'bg-red-950/50 text-red-400 p-3 rounded-xl text-xs font-bold border border-red-900/60 flex items-center gap-2'
              : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-400 p-3 rounded-xl text-xs font-semibold border border-red-200 dark:border-red-900/50 flex items-center gap-2'
          }
        >
          <i className="fas fa-exclamation-circle shrink-0"></i>
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div
          className={
            isSlate
              ? 'bg-emerald-950/50 text-emerald-400 p-3 rounded-xl text-xs font-bold border border-emerald-900/60 flex items-center gap-2'
              : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 p-3 rounded-xl text-xs font-semibold border border-emerald-200 dark:border-emerald-900/50 flex items-center gap-2'
          }
        >
          <i className="fas fa-check-circle shrink-0"></i>
          <span>{successMsg}</span>
        </div>
      )}

      <div className={isSlate ? 'grid grid-cols-1 md:grid-cols-3 gap-4' : 'space-y-3.5'}>
        <div>
          <label className={labelClass}>Password attuale</label>
          <div className="relative">
            <input
              type={showCurrent ? 'text' : 'password'}
              value={currentPassword}
              onChange={(e) => {
                setCurrentPassword(e.target.value);
                if (errorMsg) setErrorMsg('');
                if (successMsg) setSuccessMsg('');
              }}
              autoComplete="current-password"
              placeholder="Inserisci password attuale"
              className={inputClass}
            />
            <button
              type="button"
              onClick={() => setShowCurrent((v) => !v)}
              className={eyeBtnClass}
              aria-label={showCurrent ? 'Nascondi password attuale' : 'Mostra password attuale'}
            >
              <i className={`fas ${showCurrent ? 'fa-eye-slash' : 'fa-eye'} text-xs`}></i>
            </button>
          </div>
        </div>

        <div>
          <label className={labelClass}>Nuova password</label>
          <div className="relative">
            <input
              type={showNew ? 'text' : 'password'}
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                if (errorMsg) setErrorMsg('');
                if (successMsg) setSuccessMsg('');
              }}
              autoComplete="new-password"
              placeholder="Minimo 6 caratteri"
              className={inputClass}
            />
            <button
              type="button"
              onClick={() => setShowNew((v) => !v)}
              className={eyeBtnClass}
              aria-label={showNew ? 'Nascondi nuova password' : 'Mostra nuova password'}
            >
              <i className={`fas ${showNew ? 'fa-eye-slash' : 'fa-eye'} text-xs`}></i>
            </button>
          </div>
        </div>

        <div>
          <label className={labelClass}>Conferma nuova password</label>
          <div className="relative">
            <input
              type={showConfirm ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (errorMsg) setErrorMsg('');
                if (successMsg) setSuccessMsg('');
              }}
              autoComplete="new-password"
              placeholder="Ripeti la nuova password"
              className={`${inputClass} ${mismatch ? 'border-red-500 focus:border-red-500' : ''}`}
            />
            <button
              type="button"
              onClick={() => setShowConfirm((v) => !v)}
              className={eyeBtnClass}
              aria-label={showConfirm ? 'Nascondi conferma password' : 'Mostra conferma password'}
            >
              <i className={`fas ${showConfirm ? 'fa-eye-slash' : 'fa-eye'} text-xs`}></i>
            </button>
          </div>
          {mismatch && (
            <p className="text-[11px] text-red-500 font-medium mt-1 ml-1">
              Le password non coincidono
            </p>
          )}
        </div>
      </div>

      <div className={isSlate ? 'flex justify-start pt-1' : 'pt-1'}>
        <button
          type="submit"
          disabled={submitting}
          className={
            isSlate
              ? 'bg-orange-600 hover:bg-orange-500 text-[#ffffff] font-black py-3 px-7 rounded-xl transition-all active:scale-95 text-xs uppercase shadow-lg shadow-orange-600/20 disabled:opacity-60 flex items-center gap-2'
              : 'w-full py-2.5 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 dark:hover:bg-orange-500 text-[#ffffff] text-xs font-bold transition-colors disabled:opacity-60 flex items-center justify-center gap-2'
          }
        >
          <i className={`fas ${submitting ? 'fa-spinner fa-spin' : 'fa-shield-alt'}`}></i>
          <span>{submitting ? 'Aggiornamento...' : 'Aggiorna Password'}</span>
        </button>
      </div>
    </form>
  );
};

export default ChangePasswordCard;
