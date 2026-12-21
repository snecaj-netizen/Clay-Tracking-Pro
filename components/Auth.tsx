import React, { useState, useEffect } from 'react';
import { useLanguage } from '../contexts/LanguageContext';

const COUNTRIES = [
  "Afghanistan", "Albania", "Algeria", "Andorra", "Angola", "Antigua and Barbuda", "Argentina", "Armenia", "Australia", "Austria", "Azerbaijan",
  "Bahamas", "Bahrain", "Bangladesh", "Barbados", "Belarus", "Belgium", "Belize", "Benin", "Bhutan", "Bolivia", "Bosnia and Herzegovina", "Botswana", "Brazil", "Brunei", "Bulgaria", "Burkina Faso", "Burundi",
  "Cabo Verde", "Cambodia", "Cameroon", "Canada", "Central African Republic", "Chad", "Chile", "China", "Colombia", "Comoros", "Congo", "Costa Rica", "Croatia", "Cuba", "Cyprus", "Czech Republic",
  "Denmark", "Djibouti", "Dominica", "Dominican Republic",
  "Ecuador", "Egypt", "El Salvador", "Equatorial Guinea", "Eritrea", "Estonia", "Eswatini", "Ethiopia",
  "Fiji", "Finland", "France",
  "Gabon", "Gambia", "Georgia", "Germany", "Ghana", "Greece", "Grenada", "Guatemala", "Guinea", "Guinea-Bissau", "Guyana",
  "Haïti", "Holy See", "Honduras", "Hungary",
  "Iceland", "India", "Indonesia", "Iran", "Iraq", "Ireland", "Israel", "Italy", "Ivory Coast",
  "Jamaica", "Japan", "Jordan",
  "Kazakhstan", "Kenya", "Kiribati", "Kuwait", "Kyrgyzstan",
  "Laos", "Latvia", "Lebanon", "Lesotho", "Liberia", "Libya", "Liechtenstein", "Lithuania", "Luxembourg",
  "Madagascar", "Malawi", "Malaysia", "Maldives", "Mali", "Malta", "Marshall Islands", "Mauritania", "Mauritius", "Mexico", "Micronesia", "Moldova", "Monaco", "Mongolia", "Montenegro", "Morocco", "Mozambique", "Myanmar",
  "Namibia", "Nauru", "Nepal", "Netherlands", "New Zealand", "Nicaragua", "Niger", "Nigeria", "North Korea", "North Macedonia", "Norway",
  "Oman",
  "Pakistan", "Palau", "Palestine State", "Panama", "Papua New Guinea", "Paraguay", "Peru", "Philippines", "Poland", "Portugal",
  "Qatar",
  "Romania", "Russia", "Rwanda",
  "Saint Kitts and Nevis", "Saint Lucia", "Saint Vincent and the Grenadines", "Samoa", "San Marino", "Sao Tome and Principe", "Saudi Arabia", "Senegal", "Serbia", "Seychelles", "Sierra Leone", "Singapore", "Slovakia", "Slovenia", "Solomon Islands", "Somalia", "South Africa", "South Korea", "South Sudan", "Spain", "Sri Lanka", "Sudan", "Suriname", "Sweden", "Switzerland", "Syria",
  "Taiwan", "Tajikistan", "Tanzania", "Thailand", "Timor-Leste", "Togo", "Tonga", "Trinidad and Tobago", "Tunisia", "Turkey", "Turkmenistan", "Tuvalu",
  "Uganda", "Ukraine", "United Arab Emirates", "United Kingdom", "United States of America", "Uruguay", "Uzbekistan",
  "Vanuatu", "Venezuela", "Vietnam",
  "Yemen",
  "Zambia", "Zimbabwe"
];

const FITASC_QUALS = [
  { id: 'MAN', label: 'MAN (Man)' },
  { id: 'LAD', label: 'LAD (Lady)' },
  { id: 'JUN', label: 'JUN (Junior)' },
  { id: 'SEN', label: 'SEN (Senior)' },
  { id: 'VET', label: 'VET (Veteran)' },
  { id: 'MAS', label: 'MAS (Master)' },
];

const CATEGORIES = [
  'Eccellenza',
  'Prima',
  'Seconda',
  'Terza',
  'Skeet',
  'Master',
  'Veterani',
  'Lady',
  'Settore Giovanile',
  'Nessuna / Tempo Libero'
];

interface AuthProps {
  onLogin: (token: string, user: any) => void;
  isModal?: boolean;
  onClose?: () => void;
  onGoToPortal?: () => void;
  initialMode?: 'login' | 'register' | 'activate';
  initialRole?: 'shooter' | 'society';
  onRequestSocietyAccess?: () => void;
}

const Auth: React.FC<AuthProps> = ({
  onLogin,
  isModal,
  onClose,
  onGoToPortal,
  initialMode = 'login',
  initialRole = 'shooter',
  onRequestSocietyAccess,
}) => {
  const { language, t } = useLanguage();
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'activate'>(
    initialRole === 'society' ? 'login' : initialMode
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [needsActivationHint, setNeedsActivationHint] = useState(false);
  
  // Registration fields
  const [regData, setRegData] = useState({
    name: '',
    surname: '',
    email: '',
    password: '',
    confirmPassword: '',
    birth_date: '',
    phone: '',
    is_international: false,
    is_cacciatore: false,
    nationality: '',
    international_id: '',
    original_club: '',
    society: '',
    shooter_code: '',
    qualification: '',
    category: ''
  });

  const [showPassword, setShowPassword] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false);
  const [birthDateDisplay, setBirthDateDisplay] = useState('');
  const [activateData, setActivateData] = useState({
    shooter_code: '',
    birth_date: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [activateBirthDateDisplay, setActivateBirthDateDisplay] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setAuthMode(initialRole === 'society' ? 'login' : initialMode);
  }, [initialMode, initialRole]);

  useEffect(() => {
    setError('');
    setSuccessMsg('');
    setBirthDateDisplay('');
    setNeedsActivationHint(false);
  }, [authMode]);

  const handleActivateBirthDateChange = (val: string) => {
    const clean = val.replace(/\D/g, '').slice(0, 8);
    let formatted = clean;
    if (clean.length > 2) {
      formatted = clean.slice(0, 2) + '/' + clean.slice(2);
    }
    if (clean.length > 4) {
      formatted = clean.slice(0, 2) + '/' + clean.slice(2, 4) + '/' + clean.slice(4);
    }
    setActivateBirthDateDisplay(formatted);
    if (clean.length === 8) {
      const day = clean.slice(0, 2);
      const month = clean.slice(2, 4);
      const year = clean.slice(4, 8);
      setActivateData((prev) => ({ ...prev, birth_date: `${year}-${month}-${day}` }));
    } else {
      setActivateData((prev) => ({ ...prev, birth_date: '' }));
    }
  };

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
      setRegData(prev => ({ ...prev, birth_date: `${year}-${month}-${day}` }));
    } else {
      setRegData(prev => ({ ...prev, birth_date: '' }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);

    try {
      if (authMode === 'login') {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });

        let data: any = {};
        const text = await res.text();
        try {
          data = JSON.parse(text);
        } catch {
          // If not JSON, use the raw text if short, otherwise use status
          if (text.length > 0 && text.length < 100) {
            throw new Error(text);
          }
          throw new Error(`Errore del server (${res.status}). Riprova più tardi.`);
        }

        if (!res.ok) {
          if (data?.code === 'ACCOUNT_PRELOADED' || data?.code === 'ACCOUNT_REQUIRES_ACTIVATION') {
            setNeedsActivationHint(true);
            setError(data.message || 'Attivazione profilo richiesta.');
            return;
          }
          if ((res.status === 403 || res.status === 401) && (data as any).message) {
            setError((data as any).message);
            // Allow resending verification
            return;
          }
          throw new Error((data as any).error || (data as any).message || `Errore di autenticazione (${res.status})`);
        }

        onLogin(data.token || 'session', data.user);
      } else if (authMode === 'activate') {
        const cleanCode = activateData.shooter_code.trim().toUpperCase();
        if (!cleanCode) {
          throw new Error(displayLang === 'it' ? 'Inserisci il codice tiratore.' : 'Please enter your shooter code.');
        }
        if (!activateData.birth_date) {
          throw new Error(displayLang === 'it' ? 'Inserisci una data di nascita valida nel formato GG/MM/AAAA.' : 'Please enter a valid birth date in DD/MM/YYYY format.');
        }
        if (!activateData.email || !activateData.email.includes('@')) {
          throw new Error(displayLang === 'it' ? 'Inserisci un indirizzo email personale valido.' : 'Please enter a valid personal email.');
        }
        if (!activateData.password || activateData.password.length < 8) {
          throw new Error(displayLang === 'it' ? 'La nuova password deve contenere almeno 8 caratteri.' : 'Password must be at least 8 characters long.');
        }
        if (activateData.password !== activateData.confirmPassword) {
          throw new Error(displayLang === 'it' ? 'Le password non coincidono.' : 'Passwords do not match.');
        }
        if (activateData.password.trim().toUpperCase() === cleanCode) {
          throw new Error(displayLang === 'it' ? 'La password non può essere uguale al codice tiratore.' : 'Password cannot match your shooter code.');
        }

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 20000);
        let res: Response;
        try {
          res = await fetch('/api/auth/request-activation', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              shooter_code: cleanCode,
              birth_date: activateData.birth_date,
              email: activateData.email.trim().toLowerCase(),
              password: activateData.password,
            }),
          });
        } catch (fetchErr: any) {
          if (fetchErr?.name === 'AbortError') {
            throw new Error(
              displayLang === 'it'
                ? 'Tempo scaduto durante l\'invio della richiesta. Riprova tra qualche secondo.'
                : 'Request timed out. Please try again in a few seconds.'
            );
          }
          throw fetchErr;
        } finally {
          clearTimeout(timeoutId);
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || (displayLang === 'it' ? 'Errore durante la richiesta di attivazione.' : 'Error requesting activation.'));
        }
        setAuthMode('login');
        setEmail(activateData.email.trim().toLowerCase());
        setPassword('');
        setActivateData({ shooter_code: '', birth_date: '', email: '', password: '', confirmPassword: '' });
        setActivateBirthDateDisplay('');
        setSuccessMsg(
          data.message ||
            (displayLang === 'it'
              ? 'Richiesta di attivazione inviata! Un amministratore verificherà i tuoi dati e attiverà il tuo account.'
              : 'Activation request sent! An administrator will verify your details and activate your account.')
        );
      } else {
        // Registration
        if (!regData.password || regData.password.length < 8) {
          throw new Error(displayLang === 'it' ? 'La password deve contenere almeno 8 caratteri.' : 'Password must be at least 8 characters long.');
        }
        if (regData.password !== regData.confirmPassword) {
          throw new Error(displayLang === 'it' ? 'Le password non coincidono.' : 'Passwords do not match.');
        }

        // Validate birth date
        if (!regData.birth_date) {
          throw new Error(displayLang === 'it'
            ? 'Inserisci una data di nascita valida nel formato GG/MM/AAAA (es. 14/07/1985).'
            : 'Please enter a valid birth date in DD/MM/YYYY format (e.g. 14/07/1985).'
          );
        } else {
          const parts = regData.birth_date.split('-');
          const y = parseInt(parts[0], 10);
          const m = parseInt(parts[1], 10);
          const d = parseInt(parts[2], 10);
          const currentYear = new Date().getFullYear();
          if (isNaN(y) || isNaN(m) || isNaN(d) || m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > currentYear) {
            throw new Error(displayLang === 'it'
              ? 'Data di nascita non valida.'
              : 'Invalid birth date.'
            );
          }
        }

        // Validate shooter code format: 3 letters + 2 numbers + 2 letters + 2 numbers
        if (!regData.is_international && !regData.is_cacciatore && regData.shooter_code) {
          const shooterCodeRegex = /^[A-Z]{3}\d{2}[A-Z]{2}\d{2}$/;
          const cleanCode = regData.shooter_code.toUpperCase().trim();
          if (!shooterCodeRegex.test(cleanCode)) {
            throw new Error(displayLang === 'it' 
              ? 'Formato Codice Tiratore non valido. Deve essere di 9 caratteri (es. ABC12DE34).'
              : 'Invalid Shooter Code format. Must be 9 characters (e.g. ABC12DE34).'
            );
          }
        }

        const registrationData = {
          ...regData,
          language: displayLang
        };

        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(registrationData),
        });

        let data: any;
        try {
          data = await res.json();
        } catch {
          throw new Error(displayLang === 'it' 
            ? `Errore del server (${res.status}). Riprova più tardi.` 
            : `Server error (${res.status}). Please try again later.`);
        }
        if (!res.ok) throw new Error(data.error || (displayLang === 'it' ? 'Errore durante la registrazione.' : 'Error during registration.'));

        setSuccessMsg(displayLang === 'it' 
          ? 'Registrazione completata! Ti abbiamo inviato un\'email di verifica. Controlla la tua casella di posta per attivare l\'account.' 
          : 'Registration completed! We have sent you a verification email. Check your inbox to activate your account.'
        );
        setAuthMode('login');
        setEmail(regData.email);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email || regData.email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Errore durante l\'invio.');
      setSuccessMsg(displayLang === 'it' ? 'Email di verifica reinviata!' : 'Verification email resent!');
      setError('');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = () => {
    setError(language === 'it' ? "Contatta l'amministratore del sistema" : "Contact the system administrator");
    setSuccessMsg('');
  };

  const displayLang = (authMode === 'register' && regData.is_international) ? 'en' : language;

  const content = (
    <div className={`${isModal ? 'bg-slate-900 [.light-theme_&]:bg-white border border-slate-800 [.light-theme_&]:border-slate-200 rounded-3xl p-8 w-full max-w-lg shadow-2xl relative animate-in zoom-in-95 duration-300 transition-colors' : 'bg-slate-900 [.light-theme_&]:bg-white border border-slate-800 [.light-theme_&]:border-slate-200 rounded-3xl p-8 w-full max-w-lg shadow-2xl transition-colors'} overflow-y-auto max-h-[90vh] no-scrollbar`} onClick={e => e.stopPropagation()}>
      {isModal && onClose && (
        <button 
          onClick={onClose}
          className="absolute top-6 right-6 w-10 h-10 rounded-xl bg-slate-950 [.light-theme_&]:bg-slate-50 border border-slate-800 [.light-theme_&]:border-slate-200 flex items-center justify-center text-slate-500 hover:text-white [.light-theme_&]:hover:text-slate-900 hover:border-slate-700 transition-all active:scale-95 z-10"
        >
          <i className="fas fa-times"></i>
        </button>
      )}
      
      <div className="text-center mb-8">
        <img src="/icon.svg" alt="Clay Performance" className="w-16 h-16 mx-auto mb-4 rounded-2xl shadow-lg shadow-orange-600/20" />
        <h1 className="text-2xl font-black text-white [.light-theme_&]:text-slate-900 uppercase tracking-tight">
          Clay <span className="text-orange-600">Performance</span>
        </h1>
        <p className="text-slate-500 [.light-theme_&]:text-slate-400 text-sm mt-2">
          {initialRole === 'society'
            ? (displayLang === 'it' ? 'Accesso riservato Area Società' : 'Club Area Sign In')
            : authMode === 'login'
              ? (displayLang === 'it' ? 'Accedi al tuo account' : 'Sign in to your account')
              : authMode === 'activate'
                ? (displayLang === 'it' ? 'Attiva il tuo profilo' : 'Activate your profile')
                : (displayLang === 'it' ? 'Crea il tuo profilo' : 'Create your profile')}
        </p>
      </div>

      {error && (
        <div className="bg-red-950/50 border border-red-900/50 text-red-400 p-4 rounded-xl text-sm mb-6 text-center animate-in slide-in-from-top-2 space-y-2">
          <div>{error}</div>
          {needsActivationHint && (
            <button
              type="button"
              onClick={() => {
                const candidate = email.trim();
                const prefillCode = candidate && !candidate.includes('@') ? candidate.toUpperCase() : '';
                setActivateData((prev) => ({
                  ...prev,
                  shooter_code: prefillCode || prev.shooter_code,
                }));
                setAuthMode('activate');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-black uppercase tracking-wider cursor-pointer"
            >
              <i className="fas fa-user-check"></i>
              {displayLang === 'it' ? 'Attiva profilo' : 'Activate profile'}
            </button>
          )}
          {(error.toLowerCase().includes('verificata') || error.toLowerCase().includes('verificare')) && (
            <button 
              type="button"
              onClick={handleResendVerification}
              className="block mx-auto mt-2 text-orange-500 font-bold hover:underline"
            >
              {displayLang === 'it' ? 'Reinvia email di verifica' : 'Resend verification email'}
            </button>
          )}
        </div>
      )}
      {successMsg && (
        <div className="bg-green-950/50 border border-green-900/50 text-green-500 p-4 rounded-xl text-sm mb-6 text-center animate-in slide-in-from-top-2">
          {successMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {authMode === 'login' ? (
          <>
            <div>
              <label className="text-[10px] font-black text-slate-500 [.light-theme_&]:text-slate-400 uppercase tracking-widest ml-1">
                {initialRole === 'society'
                  ? (displayLang === 'it' ? 'Email Società' : 'Club Email')
                  : (displayLang === 'it' ? 'Email o Codice Tiratore' : 'Email or Shooter Code')}
              </label>
              <input
                type={initialRole === 'society' ? 'email' : 'text'}
                autoComplete="username"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder={
                  initialRole === 'society'
                    ? (displayLang === 'it' ? 'segreteria@tuasocieta.it' : 'club@example.com')
                    : (displayLang === 'it' ? 'La tua email o codice tiratore' : 'Your email or shooter code')
                }
                className="w-full bg-slate-950 [.light-theme_&]:bg-slate-50 border border-slate-800 [.light-theme_&]:border-slate-200 rounded-xl px-4 py-3 text-white [.light-theme_&]:text-slate-900 text-sm focus:border-orange-600 outline-none transition-all"
              />
            </div>
            
            <div>
              <label className="text-[10px] font-black text-slate-500 [.light-theme_&]:text-slate-400 uppercase tracking-widest ml-1">Password</label>
              <div className="relative">
                <input 
                  type={showPassword ? "text" : "password"} 
                  required 
                  value={password} 
                  onChange={e => setPassword(e.target.value)} 
                  className="w-full bg-slate-950 [.light-theme_&]:bg-slate-50 border border-slate-800 [.light-theme_&]:border-slate-200 rounded-xl px-4 py-3 pr-12 text-white [.light-theme_&]:text-slate-900 text-sm focus:border-orange-600 outline-none transition-all" 
                />
                <button 
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 [.light-theme_&]:hover:text-slate-900 transition-colors"
                >
                  <i className={`fas ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                </button>
              </div>
            </div>

            <button type="submit" disabled={loading} className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black py-4 rounded-xl transition-all active:scale-95 disabled:opacity-50 mt-4 flex items-center justify-center gap-2">
              {loading ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-sign-in-alt"></i>}
              {displayLang === 'it' ? 'ACCEDI' : 'SIGN IN'}
            </button>
          </>
        ) : authMode === 'activate' ? (
          <div className="space-y-4">
            <div className="bg-cyan-950/40 [.light-theme_&]:bg-cyan-50 border border-cyan-500/30 [.light-theme_&]:border-cyan-200 rounded-2xl p-3.5 text-xs text-cyan-100 [.light-theme_&]:text-slate-800 leading-relaxed font-medium">
              {displayLang === 'it'
                ? 'Se il tuo profilo è già presente in archivio (oppure accedevi col codice tiratore), inserisci qui i tuoi dati per richiedere l\'attivazione con la tua email personale.'
                : 'If your profile is already in the archive, enter your details below to request activation with your personal email.'}
            </div>
            <div>
              <label className="text-[10px] font-black text-slate-500 [.light-theme_&]:text-slate-600 uppercase tracking-widest ml-1">
                {displayLang === 'it' ? 'Codice Tiratore *' : 'Shooter Code *'}
              </label>
              <input
                type="text"
                required
                placeholder="AAA12BB34"
                value={activateData.shooter_code}
                onChange={(e) =>
                  setActivateData((prev) => ({
                    ...prev,
                    shooter_code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                  }))
                }
                className="w-full bg-slate-950 [.light-theme_&]:bg-slate-50 border border-slate-800 [.light-theme_&]:border-slate-200 rounded-xl px-4 py-3 text-white [.light-theme_&]:text-slate-900 text-sm font-mono uppercase focus:border-orange-600 outline-none transition-all placeholder-slate-700 [.light-theme_&]:placeholder-slate-400"
              />
            </div>
            <div>
              <label className="text-[10px] font-black text-slate-500 [.light-theme_&]:text-slate-600 uppercase tracking-widest ml-1">
                {displayLang === 'it' ? 'Data di Nascita *' : 'Birth Date *'}
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                placeholder="GG/MM/AAAA"
                value={activateBirthDateDisplay}
                onChange={(e) => handleActivateBirthDateChange(e.target.value)}
                className="w-full bg-slate-950 [.light-theme_&]:bg-slate-50 border border-slate-800 [.light-theme_&]:border-slate-200 rounded-xl px-4 py-3 text-white [.light-theme_&]:text-slate-900 text-sm focus:border-orange-600 outline-none transition-all placeholder-slate-700 [.light-theme_&]:placeholder-slate-400"
              />
              <p className="text-[11px] text-amber-300/90 [.light-theme_&]:text-amber-700 mt-1.5 ml-1 leading-snug font-medium">
                {displayLang === 'it'
                  ? 'Nota: deve corrispondere alla data di nascita registrata sul tuo profilo.'
                  : 'Note: must match the birth date registered on your shooter profile.'}
              </p>
            </div>
            <div>
              <label className="text-[10px] font-black text-slate-500 [.light-theme_&]:text-slate-600 uppercase tracking-widest ml-1">
                {displayLang === 'it' ? 'Email Personale *' : 'Personal Email *'}
              </label>
              <input
                type="email"
                required
                placeholder="nome.cognome@dominio.it"
                value={activateData.email}
                onChange={(e) => setActivateData((prev) => ({ ...prev, email: e.target.value }))}
                className="w-full bg-slate-950 [.light-theme_&]:bg-slate-50 border border-slate-800 [.light-theme_&]:border-slate-200 rounded-xl px-4 py-3 text-white [.light-theme_&]:text-slate-900 text-sm focus:border-orange-600 outline-none transition-all placeholder-slate-700 [.light-theme_&]:placeholder-slate-400"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">
                  {displayLang === 'it' ? 'Nuova Password *' : 'New Password *'}
                </label>
                <div className="relative">
                  <input
                    type={showRegPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={activateData.password}
                    onChange={(e) => setActivateData((prev) => ({ ...prev, password: e.target.value }))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 pr-12 text-white text-sm focus:border-orange-600 outline-none transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPassword(!showRegPassword)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors"
                  >
                    <i className={`fas ${showRegPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                  </button>
                </div>
              </div>
              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">
                  {displayLang === 'it' ? 'Conferma Password *' : 'Confirm Password *'}
                </label>
                <div className="relative">
                  <input
                    type={showRegConfirmPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={activateData.confirmPassword}
                    onChange={(e) => setActivateData((prev) => ({ ...prev, confirmPassword: e.target.value }))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 pr-12 text-white text-sm focus:border-orange-600 outline-none transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegConfirmPassword(!showRegConfirmPassword)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors"
                  >
                    <i className={`fas ${showRegConfirmPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                  </button>
                </div>
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black py-4 rounded-xl transition-all active:scale-95 disabled:opacity-50 mt-2 flex items-center justify-center gap-2 uppercase text-xs tracking-wider"
            >
              {loading ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-paper-plane"></i>}
              {displayLang === 'it' ? 'INVIA RICHIESTA DI ATTIVAZIONE' : 'REQUEST ACTIVATION'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex items-center gap-4 bg-slate-950/50 p-4 rounded-2xl border border-slate-800/50">
                  <div className="flex-1">
                    <h4 className="text-xs font-black text-white uppercase">{displayLang === 'it' ? 'Tiratore Internazionale?' : 'International Shooter?'}</h4>
                    <p className="text-[10px] text-slate-500">{displayLang === 'it' ? 'Se risiedi all\'estero' : 'If you live abroad'}</p>
                  </div>
                  <button 
                    type="button"
                    onClick={() => setRegData({
                      ...regData, 
                      is_international: !regData.is_international,
                      is_cacciatore: false
                    })}
                    className={`w-12 h-6 rounded-full transition-all relative ${regData.is_international ? 'bg-orange-600' : 'bg-slate-800'}`}
                  >
                    <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${regData.is_international ? 'right-1' : 'left-1'}`} />
                  </button>
                </div>

                <div className="flex items-center gap-4 bg-slate-950/50 p-4 rounded-2xl border border-slate-800/50">
                  <div className="flex-1">
                    <h4 className="text-xs font-black text-white uppercase">{displayLang === 'it' ? 'Sei un Cacciatore?' : 'Are you a Hunter?'}</h4>
                    <p className="text-[10px] text-slate-500">{displayLang === 'it' ? 'Senza codice tiratore, categoria CA' : 'Without shooter code, category CA'}</p>
                  </div>
                  <button 
                    type="button"
                    onClick={() => setRegData({
                      ...regData, 
                      is_cacciatore: !regData.is_cacciatore,
                      is_international: false
                    })}
                    className={`w-12 h-6 rounded-full transition-all relative ${regData.is_cacciatore ? 'bg-orange-600' : 'bg-slate-800'}`}
                  >
                    <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${regData.is_cacciatore ? 'right-1' : 'left-1'}`} />
                  </button>
                </div>
              </div>
            </div>

            <div>
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">{displayLang === 'it' ? 'Nome *' : 'First Name *'}</label>
              <input type="text" required value={regData.name} onChange={e => setRegData({...regData, name: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white text-sm focus:border-orange-600 outline-none transition-all" />
            </div>
            <div>
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">{displayLang === 'it' ? 'Cognome *' : 'Last Name *'}</label>
              <input type="text" required value={regData.surname} onChange={e => setRegData({...regData, surname: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white text-sm focus:border-orange-600 outline-none transition-all" />
            </div>
            
            <div className="sm:col-span-2">
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">{displayLang === 'it' ? 'Email *' : 'Email *'}</label>
              <input type="email" required value={regData.email} onChange={e => setRegData({...regData, email: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white text-sm focus:border-orange-600 outline-none transition-all" />
            </div>

            <div>
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">{displayLang === 'it' ? 'Data di Nascita *' : 'Birth Date *'}</label>
              <input 
                type="text" 
                inputMode="numeric"
                required 
                placeholder="GG/MM/AAAA"
                value={birthDateDisplay} 
                onChange={e => handleBirthDateChange(e.target.value)} 
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white text-sm focus:border-orange-600 outline-none transition-all placeholder-slate-700" 
              />
            </div>
            <div>
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">{displayLang === 'it' ? 'Telefono *' : 'Phone *'}</label>
              <input type="tel" required value={regData.phone} onChange={e => setRegData({...regData, phone: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white text-sm focus:border-orange-600 outline-none transition-all" />
            </div>

            {regData.is_international ? (
              <>
                <div className="sm:col-span-2">
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">{displayLang === 'it' ? 'Nazionalità *' : 'Nationality *'}</label>
                  <select required value={regData.nationality} onChange={e => setRegData({...regData, nationality: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white text-sm focus:border-orange-600 outline-none transition-all no-scrollbar">
                    <option value="">{displayLang === 'it' ? 'Seleziona Paese *' : 'Select Country *'}</option>
                    {COUNTRIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">{displayLang === 'it' ? 'ID Internazionale (es. ISSF) *' : 'International ID (e.g. ISSF) *'}</label>
                  <input type="text" required value={regData.international_id} onChange={e => setRegData({...regData, international_id: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white text-sm focus:border-orange-600 outline-none transition-all" />
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">{displayLang === 'it' ? 'Club Originale *' : 'Original Club *'}</label>
                  <input type="text" required value={regData.original_club} onChange={e => setRegData({...regData, original_club: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white text-sm focus:border-orange-600 outline-none transition-all" />
                </div>
              </>
            ) : regData.is_cacciatore ? (
              <div className="sm:col-span-2 bg-slate-950/40 border border-slate-800 rounded-2xl p-4 text-center">
                <i className="fas fa-crosshairs text-orange-500 text-lg mb-1 block"></i>
                <span className="text-[11px] font-black uppercase text-slate-400 block tracking-wider">
                  {displayLang === 'it' ? 'Registrazione come Tiratore Cacciatore (CA)' : 'Registering as Hunter (CA)'}
                </span>
                <span className="text-[10px] text-slate-500 block">
                  {displayLang === 'it' 
                    ? 'Nessun codice tiratore o club richiesto. Sarai inserito automaticamente sotto "Cacciatori" con categoria CA.' 
                    : 'No shooter code or club required. You will be automatically categorized under CA.'}
                </span>
              </div>
            ) : (
              <>
                <div>
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">{displayLang === 'it' ? 'Società *' : 'Club *'}</label>
                  <input type="text" required value={regData.society} onChange={e => setRegData({...regData, society: e.target.value})} placeholder="Es: Tav Roma" className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white text-sm focus:border-orange-600 outline-none transition-all" />
                </div>
                <div>
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">{displayLang === 'it' ? 'Codice Tiratore *' : 'Shooter Code *'}</label>
                  <input 
                    type="text" 
                    required 
                    maxLength={9}
                    placeholder="AAA12BB34"
                    value={regData.shooter_code} 
                    onChange={e => setRegData({...regData, shooter_code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')})} 
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white text-sm focus:border-orange-600 outline-none transition-all uppercase placeholder-slate-700" 
                  />
                  <span className="text-[10px] text-slate-500 block mt-1 leading-normal">
                    {displayLang === 'it' 
                      ? 'Formato: 3 lettere, 2 numeri, 2 lettere, 2 numeri (es: ABC12DE34)' 
                      : 'Format: 3 letters, 2 numbers, 2 letters, 2 numbers (e.g. ABC12DE34)'}
                  </span>
                </div>
              </>
            )}

            {!regData.is_international && !regData.is_cacciatore && (
              <div className="sm:col-span-2">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">
                  {displayLang === 'it' ? 'Categoria *' : 'Category *'}
                </label>
                <select 
                  required 
                  value={regData.category} 
                  onChange={e => setRegData({...regData, category: e.target.value})} 
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white text-sm focus:border-orange-600 outline-none transition-all"
                >
                  <option value="">{displayLang === 'it' ? 'Seleziona Categoria' : 'Select Category'}</option>
                  {CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
            )}

            {!regData.is_cacciatore && (
              <div className="sm:col-span-2">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">{displayLang === 'it' ? 'Qualifica (FITASC)' : 'Qualification (FITASC)'}</label>
                <select value={regData.qualification} onChange={e => setRegData({...regData, qualification: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white text-sm focus:border-orange-600 outline-none transition-all">
                  <option value="">{displayLang === 'it' ? 'Seleziona Qualifica (Opzionale)' : 'Select Qualification (Optional)'}</option>
                  {FITASC_QUALS.map(q => {
                    let localizedLabel = q.label;
                    if (displayLang === 'it') {
                      if (q.id === 'MAN') localizedLabel = 'MAN (Uomini)';
                      else if (q.id === 'LAD') localizedLabel = 'LAD (Lady)';
                      else if (q.id === 'JUN') localizedLabel = 'JUN (Junior / Settore Giovanile)';
                      else if (q.id === 'SEN') localizedLabel = 'SEN (Senior)';
                      else if (q.id === 'VET') localizedLabel = 'VET (Veterani)';
                      else if (q.id === 'MAS') localizedLabel = 'MAS (Master)';
                    } else {
                      if (q.id === 'MAN') localizedLabel = 'MAN (Man)';
                      else if (q.id === 'LAD') localizedLabel = 'LAD (Lady)';
                      else if (q.id === 'JUN') localizedLabel = 'JUN (Junior)';
                      else if (q.id === 'SEN') localizedLabel = 'SEN (Senior)';
                      else if (q.id === 'VET') localizedLabel = 'VET (Veteran)';
                      else if (q.id === 'MAS') localizedLabel = 'MAS (Master)';
                    }
                    return (
                      <option key={q.id} value={q.id}>
                        {localizedLabel}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            <div>
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">{displayLang === 'it' ? 'Password *' : 'Password *'}</label>
              <div className="relative">
                <input 
                  type={showRegPassword ? "text" : "password"} 
                  required 
                  value={regData.password} 
                  onChange={e => setRegData({...regData, password: e.target.value})} 
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 pr-12 text-white text-sm focus:border-orange-600 outline-none transition-all" 
                />
                <button 
                  type="button"
                  onClick={() => setShowRegPassword(!showRegPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors"
                >
                  <i className={`fas ${showRegPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                </button>
              </div>
            </div>
            <div>
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">{displayLang === 'it' ? 'Conferma Password *' : 'Confirm Password *'}</label>
              <div className="relative">
                <input 
                  type={showRegConfirmPassword ? "text" : "password"} 
                  required 
                  value={regData.confirmPassword} 
                  onChange={e => setRegData({...regData, confirmPassword: e.target.value})} 
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 pr-12 text-white text-sm focus:border-orange-600 outline-none transition-all" 
                />
                <button 
                  type="button"
                  onClick={() => setShowRegConfirmPassword(!showRegConfirmPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors"
                >
                  <i className={`fas ${showRegConfirmPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                </button>
              </div>
            </div>

            <div className="sm:col-span-2 mt-4">
              <button type="submit" disabled={loading} className="w-full bg-orange-600 hover:bg-orange-500 text-white font-black py-4 rounded-xl transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2">
                {loading ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-user-plus"></i>}
                {displayLang === 'it' ? 'REGISTRATI' : 'REGISTER'}
              </button>
            </div>
          </div>
        )}
      </form>

      <div className="mt-6 text-center space-y-4">
        {authMode === 'login' ? (
          <>
            {initialRole === 'society' ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-400 [.light-theme_&]:text-slate-600 leading-relaxed">
                  {displayLang === 'it'
                    ? 'Gli account società vengono verificati e abilitati manualmente dall’amministratore.'
                    : 'Club accounts are manually verified and enabled by the administrator.'}
                </p>
                {onRequestSocietyAccess && (
                  <button
                    type="button"
                    onClick={onRequestSocietyAccess}
                    className="w-full py-3 px-4 rounded-xl bg-orange-950/40 hover:bg-orange-900/50 [.light-theme_&]:bg-orange-50 [.light-theme_&]:hover:bg-orange-100 border border-orange-500/40 [.light-theme_&]:border-orange-300 text-orange-200 [.light-theme_&]:text-orange-900 text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-2 shadow-sm"
                  >
                    <i className="fas fa-shield-halved text-orange-400 [.light-theme_&]:text-orange-600"></i>
                    <span>
                      {displayLang === 'it'
                        ? 'Non sei ancora abilitato? Richiedi l’attivazione gratuita'
                        : 'Not enabled yet? Request free activation'}
                    </span>
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => setAuthMode('activate')}
                  className="w-full py-3 px-4 rounded-xl bg-cyan-950/40 hover:bg-cyan-900/50 [.light-theme_&]:bg-cyan-50 [.light-theme_&]:hover:bg-cyan-100 border border-cyan-500/40 [.light-theme_&]:border-cyan-300 text-cyan-200 [.light-theme_&]:text-cyan-900 text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-2 shadow-sm"
                >
                  <i className="fas fa-user-check text-cyan-400 [.light-theme_&]:text-cyan-700"></i>
                  <span>
                    {displayLang === 'it' ? 'Sei già in archivio? ' : 'Already in the archive? '}
                    <span className="underline decoration-2 underline-offset-2 font-black text-cyan-300 [.light-theme_&]:text-cyan-700">
                      {displayLang === 'it' ? 'Attiva il tuo profilo' : 'Activate your profile'}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('register')}
                  className="w-full py-3 px-4 rounded-xl bg-orange-950/40 hover:bg-orange-900/50 [.light-theme_&]:bg-orange-50 [.light-theme_&]:hover:bg-orange-100 border border-orange-500/40 [.light-theme_&]:border-orange-300 text-orange-200 [.light-theme_&]:text-orange-900 text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-2 shadow-sm"
                >
                  <i className="fas fa-user-plus text-orange-400 [.light-theme_&]:text-orange-600"></i>
                  <span>
                    {displayLang === 'it' ? 'Non hai un account? ' : 'Don\'t have an account? '}
                    <span className="underline decoration-2 underline-offset-2 font-black text-orange-400 [.light-theme_&]:text-orange-600">
                      {displayLang === 'it' ? 'Registrati ora' : 'Register now'}
                    </span>
                  </span>
                </button>
              </div>
            )}
            <div>
              <button type="button" onClick={handleForgotPassword} className="text-slate-400 [.light-theme_&]:text-slate-500 hover:text-white [.light-theme_&]:hover:text-slate-900 text-xs transition-colors">
                {displayLang === 'it' ? 'Hai dimenticato la password?' : 'Forgot your password?'}
              </button>
            </div>
          </>
        ) : (
          <button type="button" onClick={() => setAuthMode('login')} className="text-slate-400 [.light-theme_&]:text-slate-600 hover:text-white [.light-theme_&]:hover:text-slate-900 text-xs font-bold transition-colors">
            {displayLang === 'it' ? 'Hai già un account? Torna al login' : 'Already have an account? Back to login'}
          </button>
        )}
        
        <div className="pt-6 border-t border-slate-800/50 [.light-theme_&]:border-slate-200">
          {!isModal && onGoToPortal && (
            <button 
              onClick={onGoToPortal}
              className="w-full mb-4 bg-slate-950 [.light-theme_&]:bg-slate-50 border border-slate-800 [.light-theme_&]:border-slate-200 hover:bg-slate-800 [.light-theme_&]:hover:bg-slate-100 text-slate-300 [.light-theme_&]:text-slate-700 font-bold py-3 rounded-xl transition-all flex items-center justify-center gap-2 text-xs uppercase tracking-widest"
            >
              <i className="fas fa-external-link-alt text-orange-500"></i>
              {t('results_portal')}
            </button>
          )}
          
          {authMode === 'login' && (
            <p className="text-slate-500 [.light-theme_&]:text-slate-500 text-[10px] italic">
              {displayLang === 'it' ? 'Tip: Puoi installare Clay Performance come un\'app sul tuo telefono per un accesso più rapido.' : 'Tip: You can install Clay Performance as an app on your phone for faster access.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );

  if (isModal) {
    return (
      <div 
        className="fixed inset-0 z-[3000] flex items-center justify-center p-4 bg-slate-950/80 [.light-theme_&]:bg-white/80 backdrop-blur-sm animate-in fade-in duration-300 transition-colors" 
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose?.();
        }}
      >
        {content}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 [.light-theme_&]:bg-slate-100 flex items-center justify-center p-4 transition-colors">
      {content}
    </div>
  );
};

export default Auth;
