import React, { useState, useEffect, useMemo } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { handleBackdropMouseDown, handleBackdropClick } from '../lib/modalBackdrop';
import heroClayRange from '../src/assets/images/hero_clay_range_1797793548420.jpg';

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
  theme?: 'light' | 'dark';
  isPrivacyEnabled?: boolean;
  onOpenPrivacy?: () => void;
  isTermsEnabled?: boolean;
  onOpenTerms?: () => void;
}

const Auth: React.FC<AuthProps> = ({
  onLogin,
  isModal,
  onClose,
  onGoToPortal,
  initialMode = 'login',
  initialRole = 'shooter',
  onRequestSocietyAccess,
  theme,
  isPrivacyEnabled = false,
  onOpenPrivacy,
  isTermsEnabled = false,
  onOpenTerms,
}) => {
  const { language, t } = useLanguage();
  const [activeRole, setActiveRole] = useState<'shooter' | 'society'>(initialRole);
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'activate' | 'recover-email'>(
    initialRole === 'society' ? 'login' : initialMode
  );
  const [docLight, setDocLight] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return document.documentElement.classList.contains('light-theme');
  });

  useEffect(() => {
    if (theme) return;
    if (typeof document === 'undefined') return;
    const sync = () => {
      setDocLight(document.documentElement.classList.contains('light-theme'));
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, [theme]);

  const isLight = theme ? theme === 'light' : docLight;

  // Showcase-aligned neutral palette (immune to global html.light-theme !important overrides)
  const s = useMemo(
    () =>
      isLight
        ? {
            backdrop: 'bg-neutral-950/45 backdrop-blur-md',
            pageBg: 'bg-neutral-50 text-neutral-900',
            card: 'bg-[#ffffff] border-neutral-200 text-neutral-900',
            divider: 'border-neutral-200',
            dividerLine: 'bg-neutral-200',
            textPrimary: 'text-neutral-900',
            textSecondary: 'text-neutral-600',
            textMuted: 'text-neutral-500',
            label: 'text-neutral-700',
            input:
              'bg-[#ffffff] border-neutral-300 text-neutral-900 placeholder:text-neutral-400 focus:border-orange-600 focus:ring-2 focus:ring-orange-600/15',
            accentText: 'text-[#c2410c]',
            accentBtn: 'bg-orange-600 hover:bg-orange-700 text-[#ffffff]',
            ghostBtn:
              'bg-[#ffffff] border-neutral-200 text-neutral-700 hover:bg-neutral-50 hover:border-neutral-300 hover:text-neutral-900',
            softAccentBtn:
              'bg-orange-50/70 border-orange-200 text-neutral-800 hover:bg-orange-50 hover:border-orange-300',
            subtleSurface: 'bg-neutral-50 border-neutral-200 text-neutral-600',
            closeBtn:
              'bg-neutral-100 border-neutral-200 text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/80',
            eyeBtn: 'text-neutral-400 hover:text-neutral-800',
            errorBox: 'bg-red-50 border-red-200 text-red-800',
            successBox: 'bg-emerald-50 border-emerald-200 text-emerald-800',
            successIcon: 'bg-emerald-50 border-emerald-200 text-emerald-700',
            toggleOff: 'bg-neutral-300',
            warningNote: 'text-[#b45309]',
            linkHover: 'hover:text-neutral-900',
          }
        : {
            backdrop: 'bg-black/75 backdrop-blur-md',
            pageBg: 'bg-neutral-950 text-neutral-100',
            card: 'bg-neutral-900 border-neutral-800 text-[#ffffff]',
            divider: 'border-neutral-800',
            dividerLine: 'bg-neutral-800',
            textPrimary: 'text-[#ffffff]',
            textSecondary: 'text-neutral-300',
            textMuted: 'text-neutral-400',
            label: 'text-neutral-300',
            input:
              'bg-neutral-950 border-neutral-700 text-[#ffffff] placeholder:text-neutral-500 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20',
            accentText: 'text-[#fb923c]',
            accentBtn: 'bg-orange-600 hover:bg-orange-500 text-[#ffffff]',
            ghostBtn:
              'bg-neutral-950/60 border-neutral-800 text-neutral-200 hover:bg-neutral-800/80 hover:border-neutral-700 hover:text-[#ffffff]',
            softAccentBtn:
              'bg-orange-950/25 border-orange-500/35 text-neutral-200 hover:bg-orange-950/40 hover:border-orange-500/50',
            subtleSurface: 'bg-neutral-950/60 border-neutral-800 text-neutral-300',
            closeBtn:
              'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-[#ffffff] hover:bg-neutral-800',
            eyeBtn: 'text-neutral-500 hover:text-neutral-200',
            errorBox: 'bg-red-950/45 border-red-800/60 text-red-200',
            successBox: 'bg-emerald-950/45 border-emerald-700/50 text-emerald-200',
            successIcon: 'bg-emerald-950/60 border-emerald-700/40 text-emerald-300',
            toggleOff: 'bg-neutral-700',
            warningNote: 'text-amber-300',
            linkHover: 'hover:text-[#ffffff]',
          },
    [isLight]
  );

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [needsActivationHint, setNeedsActivationHint] = useState(false);
  const [duplicateExistsHint, setDuplicateExistsHint] = useState(false);
  const [redirectNotice, setRedirectNotice] = useState('');
  const [showInlineSocRequest, setShowInlineSocRequest] = useState(false);
  const [socReqForm, setSocReqForm] = useState({
    society_name: '',
    society_code: '',
    contact_name: '',
    contact_email: '',
    contact_phone: '',
    notes: '',
  });
  const [socReqSubmitting, setSocReqSubmitting] = useState(false);
  const [socReqError, setSocReqError] = useState('');
  const [socReqSuccess, setSocReqSuccess] = useState(false);
  const [legalAccepted, setLegalAccepted] = useState(false);
  const [socReqLegalAccepted, setSocReqLegalAccepted] = useState(false);
  const requiresLegalConsent = Boolean((isPrivacyEnabled && onOpenPrivacy) || (isTermsEnabled && onOpenTerms));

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
  const [recoverData, setRecoverData] = useState({ shooter_code: '', birth_date: '' });
  const [recoverBirthDateDisplay, setRecoverBirthDateDisplay] = useState('');
  const [recoverResult, setRecoverResult] = useState<{
    status: 'found' | 'needs_activation' | 'activation_pending';
    masked_email?: string;
    shooter_code?: string;
    message: string;
  } | null>(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setActiveRole(initialRole);
    setAuthMode(initialRole === 'society' ? 'login' : initialMode);
  }, [initialMode, initialRole]);

  useEffect(() => {
    setError('');
    setSuccessMsg('');
    setBirthDateDisplay('');
    setNeedsActivationHint(false);
    setDuplicateExistsHint(false);
    setLegalAccepted(false);
    if (authMode !== 'activate') {
      setRedirectNotice('');
    }
    if (authMode !== 'recover-email') {
      setRecoverResult(null);
      setRecoverBirthDateDisplay('');
    }
  }, [authMode, activeRole]);

  const handleInlineSocRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSocReqError('');
    if (requiresLegalConsent && !socReqLegalAccepted) {
      setSocReqError(
        language === 'it'
          ? "Conferma di aver preso visione dell’informativa per inviare la richiesta."
          : 'Please acknowledge the privacy notice to submit your request.'
      );
      return;
    }
    setSocReqSubmitting(true);
    try {
      const res = await fetch('/api/public/society-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...socReqForm, requested_plan: 'base' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.error ||
            (language === 'it' ? 'Errore durante l’invio della richiesta.' : 'Error submitting request.')
        );
      }
      setSocReqSuccess(true);
    } catch (err: any) {
      setSocReqError(
        err?.message || (language === 'it' ? 'Impossibile inviare la richiesta.' : 'Unable to send request.')
      );
    } finally {
      setSocReqSubmitting(false);
    }
  };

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

  const handleRecoverBirthDateChange = (val: string) => {
    const clean = val.replace(/\D/g, '').slice(0, 8);
    let formatted = clean;
    if (clean.length > 2) {
      formatted = clean.slice(0, 2) + '/' + clean.slice(2);
    }
    if (clean.length > 4) {
      formatted = clean.slice(0, 2) + '/' + clean.slice(2, 4) + '/' + clean.slice(4);
    }
    setRecoverBirthDateDisplay(formatted);
    if (clean.length === 8) {
      const day = clean.slice(0, 2);
      const month = clean.slice(2, 4);
      const year = clean.slice(4, 8);
      setRecoverData((prev) => ({ ...prev, birth_date: `${year}-${month}-${day}` }));
    } else {
      setRecoverData((prev) => ({ ...prev, birth_date: '' }));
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

  const displayLang = (authMode === 'register' && regData.is_international) ? 'en' : language;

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
          if (text.length > 0 && text.length < 100) {
            throw new Error(text);
          }
          throw new Error(`Errore del server (${res.status}). Riprova più tardi.`);
        }

        if (!res.ok) {
          if (data?.code === 'ACCOUNT_PRELOADED' || data?.code === 'ACCOUNT_REQUIRES_ACTIVATION') {
            const candidate = email.trim();
            const returnedCode =
              typeof data?.shooter_code === 'string' && data.shooter_code.trim()
                ? data.shooter_code.trim().toUpperCase()
                : candidate && !candidate.includes('@')
                  ? candidate.toUpperCase()
                  : '';
            setActivateData((prev) => ({
              ...prev,
              shooter_code: returnedCode || prev.shooter_code,
            }));
            setRedirectNotice(
              data.message ||
                (displayLang === 'it'
                  ? 'Per motivi di sicurezza il tuo profilo va attivato con la tua email personale e una nuova password.'
                  : 'For security reasons, please activate your profile with your personal email and a new password.')
            );
            setAuthMode('activate');
            return;
          }
          if ((res.status === 403 || res.status === 401) && (data as any).message) {
            setError((data as any).message);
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
        if (requiresLegalConsent && !legalAccepted) {
          throw new Error(
            displayLang === 'it'
              ? "Conferma di aver preso visione dell’informativa prima di inviare la richiesta."
              : 'Please acknowledge the legal notice before submitting.'
          );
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
        setRedirectNotice('');
        setSuccessMsg(
          data.message ||
            (displayLang === 'it'
              ? 'Richiesta di attivazione inviata! Un amministratore verificherà i tuoi dati e attiverà il tuo account.'
              : 'Activation request sent! An administrator will verify your details and activate your account.')
        );
      } else if (authMode === 'register') {
        if (!regData.password || regData.password.length < 8) {
          throw new Error(displayLang === 'it' ? 'La password deve contenere almeno 8 caratteri.' : 'Password must be at least 8 characters long.');
        }
        if (regData.password !== regData.confirmPassword) {
          throw new Error(displayLang === 'it' ? 'Le password non coincidono.' : 'Passwords do not match.');
        }
        if (requiresLegalConsent && !legalAccepted) {
          throw new Error(
            displayLang === 'it'
              ? "Conferma di aver preso visione dell’informativa prima di registrarti."
              : 'Please acknowledge the legal notice before registering.'
          );
        }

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
        if (!res.ok) {
          if (data?.code === 'ACCOUNT_PRELOADED') {
            const prefillCode =
              typeof data?.shooter_code === 'string' && data.shooter_code.trim()
                ? data.shooter_code.trim().toUpperCase()
                : regData.shooter_code.trim().toUpperCase();
            setActivateData((prev) => ({
              ...prev,
              shooter_code: prefillCode || prev.shooter_code,
              birth_date: regData.birth_date || prev.birth_date,
              email: regData.email || prev.email,
            }));
            if (birthDateDisplay) {
              setActivateBirthDateDisplay(birthDateDisplay);
            }
            setRedirectNotice(
              data.error ||
                (displayLang === 'it'
                  ? 'Questo codice tiratore è già presente in archivio. Non serve registrarsi di nuovo: attiva il tuo profilo.'
                  : 'This shooter code is already in our archive. No need to register again: please activate your profile.')
            );
            setAuthMode('activate');
            return;
          }
          if (data?.code === 'SHOOTER_CODE_EXISTS') {
            setDuplicateExistsHint(true);
            setRecoverData((prev) => ({
              ...prev,
              shooter_code: regData.shooter_code.trim().toUpperCase(),
            }));
          }
          throw new Error(data.error || (displayLang === 'it' ? 'Errore durante la registrazione.' : 'Error during registration.'));
        }

        setSuccessMsg(displayLang === 'it'
          ? 'Registrazione completata! Ti abbiamo inviato un\'email di verifica. Controlla la tua casella di posta per attivare l\'account.'
          : 'Registration completed! We have sent you a verification email. Check your inbox to activate your account.'
        );
        setAuthMode('login');
        setEmail(regData.email);
      }
      if (authMode === 'recover-email') {
        const cleanCode = recoverData.shooter_code.trim().toUpperCase();
        if (!cleanCode) {
          throw new Error(displayLang === 'it' ? 'Inserisci il codice tiratore.' : 'Please enter your shooter code.');
        }
        if (!recoverData.birth_date) {
          throw new Error(displayLang === 'it' ? 'Inserisci una data di nascita valida nel formato GG/MM/AAAA.' : 'Please enter a valid birth date in DD/MM/YYYY format.');
        }
        const res = await fetch('/api/auth/recover-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shooter_code: cleanCode,
            birth_date: recoverData.birth_date,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            data.error ||
              (displayLang === 'it'
                ? 'Nessun profilo trovato con questi dati.'
                : 'No profile found with these details.')
          );
        }
        setRecoverResult(data);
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

  const inputCls = `w-full min-h-[44px] border rounded-xl px-3.5 py-2.5 text-sm outline-none transition-all ${s.input}`;
  const labelCls = `block text-xs font-semibold mb-1.5 ${s.label}`;

  const eyebrowLabel =
    activeRole === 'society'
      ? (displayLang === 'it' ? 'Area Società' : 'Club Area')
      : authMode === 'activate'
        ? (displayLang === 'it' ? 'Attivazione Profilo' : 'Profile Activation')
        : authMode === 'recover-email'
          ? (displayLang === 'it' ? 'Recupero Accesso' : 'Account Recovery')
          : authMode === 'register'
            ? (displayLang === 'it' ? 'Nuovo Profilo' : 'New Profile')
            : (displayLang === 'it' ? 'Area Tiratore' : 'Shooter Area');

  const headingText =
    activeRole === 'society'
      ? (displayLang === 'it' ? 'Accesso Società' : 'Club Sign In')
      : authMode === 'login'
        ? (displayLang === 'it' ? 'Bentornato' : 'Welcome back')
        : authMode === 'activate'
          ? (displayLang === 'it' ? 'Attiva il tuo profilo' : 'Activate your profile')
          : authMode === 'recover-email'
            ? (displayLang === 'it' ? 'Recupera la tua email' : 'Recover your email')
            : (displayLang === 'it' ? 'Crea il tuo profilo' : 'Create your profile');

  const subtitleText =
    activeRole === 'society'
      ? (displayLang === 'it'
          ? 'Accedi alla console gestionale della tua società.'
          : 'Sign in to your club management console.')
      : authMode === 'login'
        ? (displayLang === 'it'
            ? 'Accedi con la tua email e password.'
            : 'Sign in with your email and password.')
        : authMode === 'activate'
          ? (displayLang === 'it'
              ? 'Collega la tua email personale al profilo già presente in archivio.'
              : 'Link your personal email to your existing profile.')
          : authMode === 'recover-email'
            ? (displayLang === 'it'
                ? 'Inserisci codice tiratore e data di nascita per scoprire quale email è associata al tuo account.'
                : 'Enter your shooter code and birth date to check which email is linked to your account.')
            : (displayLang === 'it'
                ? 'Registrati gratuitamente per tracciare gare, serie e statistiche.'
                : 'Register for free to track competitions, series, and statistics.');

  const formInner = (
    <>
      {/* Header */}
      <div className={`${isModal ? 'mb-6 pr-10' : 'mb-7'}`}>
        <div className={`flex items-center gap-2.5 mb-4 ${isModal ? '' : 'lg:hidden'}`}>
          <img
            src="/icon.svg"
            alt="Clay Performance"
            className={`w-9 h-9 rounded-xl border ${s.divider} shrink-0`}
          />
          <span className={`text-sm font-black tracking-tight ${s.textPrimary}`}>
            Clay <span className={s.accentText}>Performance</span>
          </span>
        </div>

        <div className={`text-xs font-semibold ${s.accentText} mb-1`}>
          {eyebrowLabel}
        </div>
        <h1 className={`text-2xl sm:text-[26px] font-black tracking-tight leading-tight ${s.textPrimary}`}>
          {headingText}
        </h1>
        <p className={`text-sm mt-1.5 leading-relaxed ${s.textMuted}`}>
          {subtitleText}
        </p>
      </div>

      {/* Alerts */}
      {error && (
        <div className={`border p-3.5 rounded-xl text-xs sm:text-sm mb-5 animate-in slide-in-from-top-2 space-y-2.5 ${s.errorBox}`}>
          <div className="leading-relaxed">{error}</div>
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
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${s.accentBtn}`}
            >
              <i className="fas fa-user-check"></i>
              <span>{displayLang === 'it' ? 'Attiva il tuo profilo' : 'Activate your profile'}</span>
            </button>
          )}
          {duplicateExistsHint && (
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAuthMode('login')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${s.accentBtn}`}
              >
                {displayLang === 'it' ? 'Vai al login' : 'Go to sign in'}
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('recover-email')}
                className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${s.ghostBtn}`}
              >
                {displayLang === 'it' ? 'Recupera email' : 'Recover email'}
              </button>
            </div>
          )}
          {(error.toLowerCase().includes('verificata') || error.toLowerCase().includes('verificare')) && (
            <button
              type="button"
              onClick={handleResendVerification}
              className={`block text-xs font-bold underline underline-offset-2 ${s.accentText}`}
            >
              {displayLang === 'it' ? 'Reinvia email di verifica' : 'Resend verification email'}
            </button>
          )}
        </div>
      )}

      {successMsg && (
        <div className={`border p-3.5 rounded-xl text-xs sm:text-sm mb-5 leading-relaxed animate-in slide-in-from-top-2 ${s.successBox}`}>
          {successMsg}
        </div>
      )}

      {/* Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        {authMode === 'login' ? (
          <>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className={`text-xs font-semibold ${s.label}`}>
                  {activeRole === 'society'
                    ? (displayLang === 'it' ? 'Email società' : 'Club email')
                    : 'Email'}
                </label>
                {activeRole === 'shooter' && (
                  <button
                    type="button"
                    onClick={() => setAuthMode('recover-email')}
                    className={`text-xs font-medium transition-colors ${s.textMuted} ${s.linkHover}`}
                  >
                    {displayLang === 'it' ? 'Email dimenticata?' : 'Forgot email?'}
                  </button>
                )}
              </div>
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder={
                  activeRole === 'society'
                    ? (displayLang === 'it' ? 'segreteria@tuasocieta.it' : 'club@example.com')
                    : (displayLang === 'it' ? 'nome@dominio.it' : 'name@domain.com')
                }
                className={inputCls}
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className={`text-xs font-semibold ${s.label}`}>Password</label>
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  className={`text-xs font-medium transition-colors ${s.textMuted} ${s.linkHover}`}
                >
                  {displayLang === 'it' ? 'Password dimenticata?' : 'Forgot password?'}
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className={`${inputCls} pr-11`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Nascondi password' : 'Mostra password'}
                  className={`absolute right-3.5 top-1/2 -translate-y-1/2 transition-colors ${s.eyeBtn}`}
                >
                  <i className={`fas ${showPassword ? 'fa-eye-slash' : 'fa-eye'} text-sm`}></i>
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className={`w-full min-h-[46px] rounded-xl text-sm font-bold transition-colors active:scale-[0.99] disabled:opacity-50 mt-2 flex items-center justify-center gap-2 ${s.accentBtn}`}
            >
              {loading && <i className="fas fa-spinner fa-spin"></i>}
              <span>{displayLang === 'it' ? 'Accedi' : 'Sign in'}</span>
            </button>
          </>
        ) : authMode === 'recover-email' ? (
          <div className="space-y-4">
            {recoverResult ? (
              <div className={`border rounded-2xl p-5 text-center space-y-3.5 ${s.subtleSurface}`}>
                {recoverResult.status === 'found' ? (
                  <>
                    <div className={`w-11 h-11 rounded-2xl border flex items-center justify-center mx-auto ${s.successIcon}`}>
                      <i className="fas fa-envelope-circle-check text-base"></i>
                    </div>
                    <div className={`text-sm font-bold ${s.textPrimary}`}>
                      {displayLang === 'it' ? 'Email associata al profilo' : 'Email linked to your profile'}
                    </div>
                    <div className={`text-base font-mono font-bold tracking-tight ${s.accentText}`}>
                      {recoverResult.masked_email}
                    </div>
                    <p className={`text-xs leading-relaxed ${s.textMuted}`}>
                      {displayLang === 'it'
                        ? 'Per tutelare la tua privacy mostriamo l’indirizzo parzialmente oscurato.'
                        : 'For your privacy we show the email address partially masked.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setAuthMode('login')}
                      className={`w-full min-h-[44px] rounded-xl text-sm font-bold transition-colors ${s.accentBtn}`}
                    >
                      {displayLang === 'it' ? 'Torna al login' : 'Back to sign in'}
                    </button>
                  </>
                ) : recoverResult.status === 'needs_activation' ? (
                  <>
                    <div className={`text-sm font-bold ${s.textPrimary}`}>
                      {displayLang === 'it' ? 'Profilo da attivare' : 'Profile needs activation'}
                    </div>
                    <p className={`text-xs leading-relaxed ${s.textMuted}`}>
                      {recoverResult.message}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setActivateData((prev) => ({
                          ...prev,
                          shooter_code: recoverResult.shooter_code || recoverData.shooter_code.trim().toUpperCase(),
                          birth_date: recoverData.birth_date || prev.birth_date,
                        }));
                        if (recoverBirthDateDisplay) {
                          setActivateBirthDateDisplay(recoverBirthDateDisplay);
                        }
                        setRedirectNotice(recoverResult.message);
                        setAuthMode('activate');
                      }}
                      className={`w-full min-h-[44px] rounded-xl text-sm font-bold transition-colors ${s.accentBtn}`}
                    >
                      {displayLang === 'it' ? 'Attiva il tuo profilo' : 'Activate your profile'}
                    </button>
                  </>
                ) : (
                  <>
                    <div className={`text-sm font-bold ${s.textPrimary}`}>
                      {displayLang === 'it' ? 'Attivazione in attesa' : 'Activation pending'}
                    </div>
                    <p className={`text-xs leading-relaxed ${s.textMuted}`}>
                      {recoverResult.message}
                    </p>
                    <button
                      type="button"
                      onClick={() => setAuthMode('login')}
                      className={`w-full min-h-[44px] rounded-xl border text-xs font-semibold transition-colors ${s.ghostBtn}`}
                    >
                      {displayLang === 'it' ? 'Torna al login' : 'Back to sign in'}
                    </button>
                  </>
                )}
              </div>
            ) : (
              <>
                <div>
                  <label className={labelCls}>
                    {displayLang === 'it' ? 'Codice tiratore *' : 'Shooter code *'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="AAA12BB34"
                    value={recoverData.shooter_code}
                    onChange={(e) =>
                      setRecoverData((prev) => ({
                        ...prev,
                        shooter_code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                      }))
                    }
                    className={`${inputCls} font-mono uppercase`}
                  />
                </div>
                <div>
                  <label className={labelCls}>
                    {displayLang === 'it' ? 'Data di nascita *' : 'Birth date *'}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    placeholder="GG/MM/AAAA"
                    value={recoverBirthDateDisplay}
                    onChange={(e) => handleRecoverBirthDateChange(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className={`w-full min-h-[46px] rounded-xl text-sm font-bold transition-colors active:scale-[0.99] disabled:opacity-50 mt-2 flex items-center justify-center gap-2 ${s.accentBtn}`}
                >
                  {loading && <i className="fas fa-spinner fa-spin"></i>}
                  <span>{displayLang === 'it' ? 'Trova email associata' : 'Find linked email'}</span>
                </button>
              </>
            )}
          </div>
        ) : authMode === 'activate' ? (
          <div className="space-y-4">
            {redirectNotice && (
              <div className={`border rounded-xl p-3.5 text-xs leading-relaxed ${s.softAccentBtn}`}>
                <div className={`font-semibold mb-0.5 ${s.accentText}`}>
                  {displayLang === 'it' ? 'Attivazione necessaria' : 'Activation required'}
                </div>
                <div className={s.textSecondary}>{redirectNotice}</div>
              </div>
            )}
            <div className={`border rounded-xl p-3.5 text-xs leading-relaxed ${s.subtleSurface}`}>
              {displayLang === 'it'
                ? 'Inserisci codice tiratore e data di nascita registrati in archivio per collegare la tua email personale e scegliere una nuova password.'
                : 'Enter the shooter code and birth date stored in the archive to link your personal email and set a new password.'}
            </div>
            <div>
              <label className={labelCls}>
                {displayLang === 'it' ? 'Codice tiratore *' : 'Shooter code *'}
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
                className={`${inputCls} font-mono uppercase`}
              />
            </div>
            <div>
              <label className={labelCls}>
                {displayLang === 'it' ? 'Data di nascita *' : 'Birth date *'}
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                placeholder="GG/MM/AAAA"
                value={activateBirthDateDisplay}
                onChange={(e) => handleActivateBirthDateChange(e.target.value)}
                className={inputCls}
              />
              <p className={`text-xs mt-1.5 leading-snug ${s.warningNote}`}>
                {displayLang === 'it'
                  ? 'Deve corrispondere alla data di nascita registrata sul tuo profilo.'
                  : 'Must match the birth date registered on your shooter profile.'}
              </p>
            </div>
            <div>
              <label className={labelCls}>
                {displayLang === 'it' ? 'Email personale *' : 'Personal email *'}
              </label>
              <input
                type="email"
                required
                placeholder="nome.cognome@dominio.it"
                value={activateData.email}
                onChange={(e) => setActivateData((prev) => ({ ...prev, email: e.target.value }))}
                className={inputCls}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className={labelCls}>
                  {displayLang === 'it' ? 'Nuova password *' : 'New password *'}
                </label>
                <div className="relative">
                  <input
                    type={showRegPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={activateData.password}
                    onChange={(e) => setActivateData((prev) => ({ ...prev, password: e.target.value }))}
                    className={`${inputCls} pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPassword(!showRegPassword)}
                    className={`absolute right-3.5 top-1/2 -translate-y-1/2 transition-colors ${s.eyeBtn}`}
                  >
                    <i className={`fas ${showRegPassword ? 'fa-eye-slash' : 'fa-eye'} text-sm`}></i>
                  </button>
                </div>
              </div>
              <div>
                <label className={labelCls}>
                  {displayLang === 'it' ? 'Conferma password *' : 'Confirm password *'}
                </label>
                <div className="relative">
                  <input
                    type={showRegConfirmPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={activateData.confirmPassword}
                    onChange={(e) => setActivateData((prev) => ({ ...prev, confirmPassword: e.target.value }))}
                    className={`${inputCls} pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegConfirmPassword(!showRegConfirmPassword)}
                    className={`absolute right-3.5 top-1/2 -translate-y-1/2 transition-colors ${s.eyeBtn}`}
                  >
                    <i className={`fas ${showRegConfirmPassword ? 'fa-eye-slash' : 'fa-eye'} text-sm`}></i>
                  </button>
                </div>
              </div>
            </div>
            {requiresLegalConsent && (
              <label className={`flex items-start gap-2.5 text-xs leading-relaxed cursor-pointer select-none pt-1 ${s.textSecondary}`}>
                <input
                  type="checkbox"
                  checked={legalAccepted}
                  onChange={(e) => setLegalAccepted(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-neutral-300 text-orange-600 focus:ring-orange-500 shrink-0"
                />
                <span>
                  {displayLang === 'it' ? 'Dichiaro di aver preso visione ' : 'I acknowledge the '}
                  {isPrivacyEnabled && onOpenPrivacy && (
                    <button
                      type="button"
                      onClick={(e) => { e.preventDefault(); onOpenPrivacy(); }}
                      className={`font-semibold underline underline-offset-2 ${s.accentText}`}
                    >
                      {displayLang === 'it' ? "dell'Informativa Privacy" : 'Privacy Policy'}
                    </button>
                  )}
                  {isPrivacyEnabled && onOpenPrivacy && isTermsEnabled && onOpenTerms && (
                    <span>{displayLang === 'it' ? ' e ' : ' and '}</span>
                  )}
                  {isTermsEnabled && onOpenTerms && (
                    <button
                      type="button"
                      onClick={(e) => { e.preventDefault(); onOpenTerms(); }}
                      className={`font-semibold underline underline-offset-2 ${s.accentText}`}
                    >
                      {displayLang === 'it' ? "dei Termini d'uso" : 'Terms of Use'}
                    </button>
                  )}
                  .
                </span>
              </label>
            )}
            <button
              type="submit"
              disabled={loading || (requiresLegalConsent && !legalAccepted)}
              className={`w-full min-h-[46px] rounded-xl text-sm font-bold transition-colors active:scale-[0.99] disabled:opacity-50 mt-2 flex items-center justify-center gap-2 ${s.accentBtn}`}
            >
              {loading && <i className="fas fa-spinner fa-spin"></i>}
              <span>{displayLang === 'it' ? 'Invia richiesta di attivazione' : 'Submit activation request'}</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border ${s.subtleSurface}`}>
                <div className="min-w-0">
                  <div className={`text-xs font-bold ${s.textPrimary}`}>
                    {displayLang === 'it' ? 'Tiratore internazionale' : 'International shooter'}
                  </div>
                  <div className={`text-[11px] ${s.textMuted}`}>
                    {displayLang === 'it' ? 'Se risiedi all\'estero' : 'If you live abroad'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setRegData({
                      ...regData,
                      is_international: !regData.is_international,
                      is_cacciatore: false,
                    })
                  }
                  aria-pressed={regData.is_international}
                  className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${
                    regData.is_international ? 'bg-orange-600' : s.toggleOff
                  }`}
                >
                  <div
                    className={`absolute top-1 w-4 h-4 rounded-full bg-[#ffffff] shadow-sm transition-transform ${
                      regData.is_international ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border ${s.subtleSurface}`}>
                <div className="min-w-0">
                  <div className={`text-xs font-bold ${s.textPrimary}`}>
                    {displayLang === 'it' ? 'Cacciatore (CA)' : 'Hunter (CA)'}
                  </div>
                  <div className={`text-[11px] ${s.textMuted}`}>
                    {displayLang === 'it' ? 'Senza codice tiratore' : 'No shooter code'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setRegData({
                      ...regData,
                      is_cacciatore: !regData.is_cacciatore,
                      is_international: false,
                    })
                  }
                  aria-pressed={regData.is_cacciatore}
                  className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${
                    regData.is_cacciatore ? 'bg-orange-600' : s.toggleOff
                  }`}
                >
                  <div
                    className={`absolute top-1 w-4 h-4 rounded-full bg-[#ffffff] shadow-sm transition-transform ${
                      regData.is_cacciatore ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div>
              <label className={labelCls}>{displayLang === 'it' ? 'Nome *' : 'First name *'}</label>
              <input
                type="text"
                required
                value={regData.name}
                onChange={e => setRegData({ ...regData, name: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>{displayLang === 'it' ? 'Cognome *' : 'Last name *'}</label>
              <input
                type="text"
                required
                value={regData.surname}
                onChange={e => setRegData({ ...regData, surname: e.target.value })}
                className={inputCls}
              />
            </div>

            <div className="sm:col-span-2">
              <label className={labelCls}>Email *</label>
              <input
                type="email"
                required
                value={regData.email}
                onChange={e => setRegData({ ...regData, email: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>{displayLang === 'it' ? 'Data di nascita *' : 'Birth date *'}</label>
              <input
                type="text"
                inputMode="numeric"
                required
                placeholder="GG/MM/AAAA"
                value={birthDateDisplay}
                onChange={e => handleBirthDateChange(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>{displayLang === 'it' ? 'Telefono *' : 'Phone *'}</label>
              <input
                type="tel"
                required
                value={regData.phone}
                onChange={e => setRegData({ ...regData, phone: e.target.value })}
                className={inputCls}
              />
            </div>

            {regData.is_international ? (
              <>
                <div className="sm:col-span-2">
                  <label className={labelCls}>{displayLang === 'it' ? 'Nazionalità *' : 'Nationality *'}</label>
                  <select
                    required
                    value={regData.nationality}
                    onChange={e => setRegData({ ...regData, nationality: e.target.value })}
                    className={inputCls}
                  >
                    <option value="">{displayLang === 'it' ? 'Seleziona paese' : 'Select country'}</option>
                    {COUNTRIES.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>{displayLang === 'it' ? 'ID internazionale (ISSF) *' : 'International ID *'}</label>
                  <input
                    type="text"
                    required
                    value={regData.international_id}
                    onChange={e => setRegData({ ...regData, international_id: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>{displayLang === 'it' ? 'Club originale *' : 'Original club *'}</label>
                  <input
                    type="text"
                    required
                    value={regData.original_club}
                    onChange={e => setRegData({ ...regData, original_club: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </>
            ) : regData.is_cacciatore ? (
              <div className={`sm:col-span-2 border rounded-xl p-4 text-center ${s.subtleSurface}`}>
                <div className={`text-xs font-bold ${s.textPrimary}`}>
                  {displayLang === 'it' ? 'Registrazione come Tiratore Cacciatore (CA)' : 'Registering as Hunter (CA)'}
                </div>
                <p className={`text-xs mt-1 leading-relaxed ${s.textMuted}`}>
                  {displayLang === 'it'
                    ? 'Nessun codice tiratore o società richiesto. Sarai inserito automaticamente in categoria CA.'
                    : 'No shooter code or club required. You will be assigned automatically to category CA.'}
                </p>
              </div>
            ) : (
              <>
                <div>
                  <label className={labelCls}>{displayLang === 'it' ? 'Società *' : 'Club *'}</label>
                  <input
                    type="text"
                    required
                    value={regData.society}
                    onChange={e => setRegData({ ...regData, society: e.target.value })}
                    placeholder="Es. Tav Roma"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>{displayLang === 'it' ? 'Codice tiratore *' : 'Shooter code *'}</label>
                  <input
                    type="text"
                    required
                    maxLength={9}
                    placeholder="AAA12BB34"
                    value={regData.shooter_code}
                    onChange={e =>
                      setRegData({
                        ...regData,
                        shooter_code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                      })
                    }
                    className={`${inputCls} font-mono uppercase`}
                  />
                  <span className={`text-[11px] block mt-1 ${s.textMuted}`}>
                    {displayLang === 'it'
                      ? '9 caratteri, es. ABC12DE34'
                      : '9 characters, e.g. ABC12DE34'}
                  </span>
                </div>
              </>
            )}

            {!regData.is_international && !regData.is_cacciatore && (
              <div className="sm:col-span-2">
                <label className={labelCls}>{displayLang === 'it' ? 'Categoria *' : 'Category *'}</label>
                <select
                  required
                  value={regData.category}
                  onChange={e => setRegData({ ...regData, category: e.target.value })}
                  className={inputCls}
                >
                  <option value="">{displayLang === 'it' ? 'Seleziona categoria' : 'Select category'}</option>
                  {CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
            )}

            {!regData.is_cacciatore && (
              <div className="sm:col-span-2">
                <label className={labelCls}>
                  {displayLang === 'it' ? 'Qualifica FITASC (opzionale)' : 'FITASC qualification (optional)'}
                </label>
                <select
                  value={regData.qualification}
                  onChange={e => setRegData({ ...regData, qualification: e.target.value })}
                  className={inputCls}
                >
                  <option value="">
                    {displayLang === 'it' ? 'Seleziona qualifica' : 'Select qualification'}
                  </option>
                  {FITASC_QUALS.map(q => {
                    let localizedLabel = q.label;
                    if (displayLang === 'it') {
                      if (q.id === 'MAN') localizedLabel = 'MAN (Uomini)';
                      else if (q.id === 'LAD') localizedLabel = 'LAD (Lady)';
                      else if (q.id === 'JUN') localizedLabel = 'JUN (Junior / Settore Giovanile)';
                      else if (q.id === 'SEN') localizedLabel = 'SEN (Senior)';
                      else if (q.id === 'VET') localizedLabel = 'VET (Veterani)';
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
              <label className={labelCls}>Password *</label>
              <div className="relative">
                <input
                  type={showRegPassword ? "text" : "password"}
                  required
                  value={regData.password}
                  onChange={e => setRegData({ ...regData, password: e.target.value })}
                  className={`${inputCls} pr-11`}
                />
                <button
                  type="button"
                  onClick={() => setShowRegPassword(!showRegPassword)}
                  className={`absolute right-3.5 top-1/2 -translate-y-1/2 transition-colors ${s.eyeBtn}`}
                >
                  <i className={`fas ${showRegPassword ? 'fa-eye-slash' : 'fa-eye'} text-sm`}></i>
                </button>
              </div>
            </div>
            <div>
              <label className={labelCls}>{displayLang === 'it' ? 'Conferma password *' : 'Confirm password *'}</label>
              <div className="relative">
                <input
                  type={showRegConfirmPassword ? "text" : "password"}
                  required
                  value={regData.confirmPassword}
                  onChange={e => setRegData({ ...regData, confirmPassword: e.target.value })}
                  className={`${inputCls} pr-11`}
                />
                <button
                  type="button"
                  onClick={() => setShowRegConfirmPassword(!showRegConfirmPassword)}
                  className={`absolute right-3.5 top-1/2 -translate-y-1/2 transition-colors ${s.eyeBtn}`}
                >
                  <i className={`fas ${showRegConfirmPassword ? 'fa-eye-slash' : 'fa-eye'} text-sm`}></i>
                </button>
              </div>
            </div>

            {requiresLegalConsent && (
              <div className="sm:col-span-2 pt-1">
                <label className={`flex items-start gap-2.5 text-xs leading-relaxed cursor-pointer select-none ${s.textSecondary}`}>
                  <input
                    type="checkbox"
                    checked={legalAccepted}
                    onChange={(e) => setLegalAccepted(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-neutral-300 text-orange-600 focus:ring-orange-500 shrink-0"
                  />
                  <span>
                    {displayLang === 'it' ? 'Dichiaro di aver preso visione ' : 'I acknowledge the '}
                    {isPrivacyEnabled && onOpenPrivacy && (
                      <button
                        type="button"
                        onClick={(e) => { e.preventDefault(); onOpenPrivacy(); }}
                        className={`font-semibold underline underline-offset-2 ${s.accentText}`}
                      >
                        {displayLang === 'it' ? "dell'Informativa Privacy" : 'Privacy Policy'}
                      </button>
                    )}
                    {isPrivacyEnabled && onOpenPrivacy && isTermsEnabled && onOpenTerms && (
                      <span>{displayLang === 'it' ? ' e ' : ' and '}</span>
                    )}
                    {isTermsEnabled && onOpenTerms && (
                      <button
                        type="button"
                        onClick={(e) => { e.preventDefault(); onOpenTerms(); }}
                        className={`font-semibold underline underline-offset-2 ${s.accentText}`}
                      >
                        {displayLang === 'it' ? "dei Termini d'uso" : 'Terms of Use'}
                      </button>
                    )}
                    .
                  </span>
                </label>
              </div>
            )}

            <div className="sm:col-span-2 pt-2">
              <button
                type="submit"
                disabled={loading || (requiresLegalConsent && !legalAccepted)}
                className={`w-full min-h-[46px] rounded-xl text-sm font-bold transition-colors active:scale-[0.99] disabled:opacity-50 flex items-center justify-center gap-2 ${s.accentBtn}`}
              >
                {loading && <i className="fas fa-spinner fa-spin"></i>}
                <span>{displayLang === 'it' ? 'Registrati' : 'Register'}</span>
              </button>
            </div>
          </div>
        )}
      </form>

      {/* Secondary Actions */}
      <div className="mt-6 space-y-4">
        {authMode === 'login' ? (
          activeRole === 'society' ? (
            <div className={`pt-5 border-t ${s.divider} space-y-3`}>
              <p className={`text-xs leading-relaxed text-center ${s.textMuted}`}>
                {displayLang === 'it'
                  ? 'Gli account società vengono verificati e abilitati manualmente dall’amministratore (Piano Base gratuito).'
                  : 'Club accounts are manually verified and enabled by the administrator (free Base plan).'}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (onRequestSocietyAccess) {
                    onRequestSocietyAccess();
                  } else {
                    setSocReqError('');
                    setSocReqSuccess(false);
                    setShowInlineSocRequest(true);
                  }
                }}
                className={`w-full min-h-[44px] px-4 rounded-xl border text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-2 ${s.softAccentBtn}`}
              >
                <span className={s.accentText}>
                  {displayLang === 'it'
                    ? 'Non sei ancora abilitato? Richiedi l’attivazione gratuita'
                    : 'Not enabled yet? Request free activation'}
                </span>
              </button>
              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => setActiveRole('shooter')}
                  className={`text-xs font-semibold transition-colors ${s.textMuted} ${s.linkHover}`}
                >
                  {displayLang === 'it'
                    ? 'Sei un tiratore? Torna al login tiratori'
                    : 'Are you a shooter? Back to shooter login'}
                </button>
              </div>
            </div>
          ) : (
            <div className={`pt-5 border-t ${s.divider} space-y-2.5`}>
              <button
                type="button"
                onClick={() => setAuthMode('activate')}
                className={`w-full min-h-[44px] px-4 rounded-xl border text-xs sm:text-sm transition-colors flex items-center justify-between gap-3 ${s.ghostBtn}`}
              >
                <span className="truncate">
                  <span className={s.textSecondary}>
                    {displayLang === 'it' ? 'Sei un Tiratore? ' : 'Are you a Shooter? '}
                  </span>
                  <span className={`font-semibold underline underline-offset-2 ${s.accentText}`}>
                    {displayLang === 'it' ? 'Attiva il tuo profilo' : 'Activate your profile'}
                  </span>
                </span>
                <i className={`fas fa-chevron-right text-[11px] shrink-0 ${s.textMuted}`}></i>
              </button>

              <button
                type="button"
                onClick={() => setActiveRole('society')}
                className={`w-full min-h-[44px] px-4 rounded-xl border text-xs sm:text-sm transition-colors flex items-center justify-between gap-3 ${s.ghostBtn}`}
              >
                <span className="truncate">
                  <span className={s.textSecondary}>
                    {displayLang === 'it' ? 'Sei una Società? ' : 'Are you a Club? '}
                  </span>
                  <span className={`font-semibold underline underline-offset-2 ${s.accentText}`}>
                    {displayLang === 'it' ? 'Attiva il tuo profilo' : 'Activate your profile'}
                  </span>
                </span>
                <i className={`fas fa-chevron-right text-[11px] shrink-0 ${s.textMuted}`}></i>
              </button>

              <div className="flex items-center gap-3 py-1">
                <div className={`h-px flex-1 ${s.dividerLine}`}></div>
                <span className={`text-xs font-medium ${s.textMuted}`}>
                  {displayLang === 'it' ? 'Oppure' : 'Or'}
                </span>
                <div className={`h-px flex-1 ${s.dividerLine}`}></div>
              </div>

              <button
                type="button"
                onClick={() => setAuthMode('register')}
                className={`w-full min-h-[44px] px-4 rounded-xl border text-xs sm:text-sm transition-colors flex items-center justify-center gap-1.5 ${s.softAccentBtn}`}
              >
                <span className={s.textSecondary}>
                  {displayLang === 'it' ? 'Non hai un account? ' : "Don't have an account? "}
                </span>
                <span className={`font-bold underline underline-offset-2 ${s.accentText}`}>
                  {displayLang === 'it' ? 'Registrati ora' : 'Register now'}
                </span>
              </button>
            </div>
          )
        ) : (
          <div className={`pt-4 border-t ${s.divider} text-center`}>
            <button
              type="button"
              onClick={() => setAuthMode('login')}
              className={`text-xs sm:text-sm font-semibold transition-colors ${s.textMuted} ${s.linkHover}`}
            >
              {displayLang === 'it' ? 'Hai già un account? Torna al login' : 'Already have an account? Back to login'}
            </button>
          </div>
        )}

        {!isModal && onGoToPortal && (
          <div className={`pt-4 border-t ${s.divider}`}>
            <button
              type="button"
              onClick={onGoToPortal}
              className={`w-full min-h-[42px] px-4 rounded-xl border text-xs font-semibold transition-colors flex items-center justify-center gap-2 ${s.ghostBtn}`}
            >
              <i className={`fas fa-arrow-up-right-from-square text-[11px] ${s.accentText}`}></i>
              <span>{t('results_portal')}</span>
            </button>
          </div>
        )}

        {((isPrivacyEnabled && onOpenPrivacy) || (isTermsEnabled && onOpenTerms)) && (
          <div className="pt-2 flex items-center justify-center flex-wrap gap-x-4 gap-y-1">
            {isPrivacyEnabled && onOpenPrivacy && (
              <button
                type="button"
                onClick={onOpenPrivacy}
                className={`text-[11px] font-semibold underline underline-offset-2 transition-colors ${s.textMuted} ${s.linkHover}`}
              >
                {displayLang === 'it' ? 'Informativa Privacy' : 'Privacy Policy'}
              </button>
            )}
            {isTermsEnabled && onOpenTerms && (
              <button
                type="button"
                onClick={onOpenTerms}
                className={`text-[11px] font-semibold underline underline-offset-2 transition-colors ${s.textMuted} ${s.linkHover}`}
              >
                {displayLang === 'it' ? "Termini d'uso" : 'Terms of Use'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Inline Society Base-Plan Activation Modal (when opened outside PublicShowcase) */}
      {showInlineSocRequest && (
        <div
          className={`fixed inset-0 z-[3200] flex items-center justify-center p-4 text-left ${s.backdrop}`}
          onMouseDown={handleBackdropMouseDown}
          onClick={(e) => handleBackdropClick(e, () => setShowInlineSocRequest(false))}
        >
          <div className={`${s.card} border rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl p-6 sm:p-7 animate-in zoom-in-95 duration-200`}>
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <div className={`text-xs font-semibold ${s.accentText} mb-1`}>
                  {displayLang === 'it' ? 'Area Società · Piano Base' : 'Club Area · Base Plan'}
                </div>
                <h3 className={`text-xl font-black tracking-tight ${s.textPrimary}`}>
                  {displayLang === 'it' ? 'Richiedi Attivazione Società' : 'Request Club Activation'}
                </h3>
                <p className={`text-xs mt-1.5 leading-relaxed ${s.textMuted}`}>
                  {displayLang === 'it'
                    ? 'L’account viene attivato sul Piano Base gratuito dopo verifica e approvazione manuale dell’amministratore. Il Piano Pro potrà essere richiesto dalla console società.'
                    : 'Your account is enabled on the free Base plan after manual administrator verification. The Pro plan can be requested later from the club console.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowInlineSocRequest(false)}
                aria-label={displayLang === 'it' ? 'Chiudi' : 'Close'}
                className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${s.closeBtn}`}
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            </div>
            {socReqSuccess ? (
              <div className="space-y-4 py-4 text-center">
                <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center mx-auto ${s.successIcon}`}>
                  <i className="fas fa-check text-lg"></i>
                </div>
                <div className={`text-base font-bold ${s.textPrimary}`}>
                  {displayLang === 'it' ? 'Richiesta inviata' : 'Request submitted'}
                </div>
                <p className={`text-xs leading-relaxed ${s.textMuted}`}>
                  {displayLang === 'it'
                    ? 'Riceverai una conferma via email non appena la tua società sarà verificata e abilitata sul Piano Base.'
                    : 'You will receive an email confirmation once your club is verified and enabled on the Base plan.'}
                </p>
                <button
                  type="button"
                  onClick={() => setShowInlineSocRequest(false)}
                  className={`w-full min-h-[44px] rounded-xl text-sm font-bold transition-colors ${s.accentBtn}`}
                >
                  {displayLang === 'it' ? 'Chiudi' : 'Close'}
                </button>
              </div>
            ) : (
              <form onSubmit={handleInlineSocRequestSubmit} className="space-y-3.5">
                {socReqError && (
                  <div className={`p-3 rounded-xl border text-xs ${s.errorBox}`}>
                    {socReqError}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                  <div className="sm:col-span-3">
                    <label className={labelCls}>
                      {displayLang === 'it' ? 'Nome società *' : 'Club name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={socReqForm.society_name}
                      onChange={(e) => setSocReqForm((p) => ({ ...p, society_name: e.target.value }))}
                      placeholder={displayLang === 'it' ? 'Es. TAV Roma' : 'e.g. Rome Clay Club'}
                      className={inputCls}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={`${labelCls} whitespace-nowrap`}>
                      {displayLang === 'it' ? 'Codice Società' : 'Club code'}
                    </label>
                    <input
                      type="text"
                      value={socReqForm.society_code}
                      onChange={(e) => setSocReqForm((p) => ({ ...p, society_code: e.target.value.toUpperCase() }))}
                      placeholder="RM01"
                      className={`${inputCls} font-mono uppercase`}
                    />
                  </div>
                </div>
                <div>
                  <label className={labelCls}>
                    {displayLang === 'it' ? 'Nome e cognome referente *' : 'Contact full name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={socReqForm.contact_name}
                    onChange={(e) => setSocReqForm((p) => ({ ...p, contact_name: e.target.value }))}
                    className={inputCls}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>
                      {displayLang === 'it' ? 'Email ufficiale *' : 'Official email *'}
                    </label>
                    <input
                      type="email"
                      required
                      value={socReqForm.contact_email}
                      onChange={(e) => setSocReqForm((p) => ({ ...p, contact_email: e.target.value }))}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>
                      {displayLang === 'it' ? 'Telefono' : 'Phone'}
                    </label>
                    <input
                      type="tel"
                      value={socReqForm.contact_phone}
                      onChange={(e) => setSocReqForm((p) => ({ ...p, contact_phone: e.target.value }))}
                      className={inputCls}
                    />
                  </div>
                </div>
                <div>
                  <label className={labelCls}>
                    {displayLang === 'it' ? 'Note (opzionale)' : 'Notes (optional)'}
                  </label>
                  <textarea
                    rows={2}
                    value={socReqForm.notes}
                    onChange={(e) => setSocReqForm((p) => ({ ...p, notes: e.target.value }))}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none transition-all ${s.input}`}
                  />
                </div>
                {requiresLegalConsent && (
                  <label className={`flex items-start gap-2.5 text-xs leading-relaxed cursor-pointer select-none ${s.textSecondary}`}>
                    <input
                      type="checkbox"
                      checked={socReqLegalAccepted}
                      onChange={(e) => setSocReqLegalAccepted(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-neutral-300 text-orange-600 focus:ring-orange-500 shrink-0"
                    />
                    <span>
                      {displayLang === 'it' ? 'Dichiaro di aver preso visione ' : 'I acknowledge the '}
                      {isPrivacyEnabled && onOpenPrivacy && (
                        <button
                          type="button"
                          onClick={(e) => { e.preventDefault(); onOpenPrivacy(); }}
                          className={`font-semibold underline underline-offset-2 ${s.accentText}`}
                        >
                          {displayLang === 'it' ? "dell'Informativa Privacy" : 'Privacy Policy'}
                        </button>
                      )}
                      {isPrivacyEnabled && onOpenPrivacy && isTermsEnabled && onOpenTerms && (
                        <span>{displayLang === 'it' ? ' e ' : ' and '}</span>
                      )}
                      {isTermsEnabled && onOpenTerms && (
                        <button
                          type="button"
                          onClick={(e) => { e.preventDefault(); onOpenTerms(); }}
                          className={`font-semibold underline underline-offset-2 ${s.accentText}`}
                        >
                          {displayLang === 'it' ? "dei Termini d'uso" : 'Terms of Use'}
                        </button>
                      )}
                      .
                    </span>
                  </label>
                )}
                <button
                  type="submit"
                  disabled={socReqSubmitting || (requiresLegalConsent && !socReqLegalAccepted)}
                  className={`w-full min-h-[46px] rounded-xl text-sm font-bold disabled:opacity-50 flex items-center justify-center gap-2 transition-colors ${s.accentBtn}`}
                >
                  {socReqSubmitting && <i className="fas fa-spinner fa-spin"></i>}
                  <span>{displayLang === 'it' ? 'Invia richiesta di verifica' : 'Submit verification request'}</span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );

  if (isModal) {
    return (
      <div
        className={`fixed inset-0 z-[3000] flex items-center justify-center p-4 animate-in fade-in duration-200 ${s.backdrop}`}
        onMouseDown={handleBackdropMouseDown}
        onClick={(e) => handleBackdropClick(e, () => onClose?.())}
      >
        <div
          className={`${s.card} border rounded-2xl p-6 sm:p-8 w-full ${
            authMode === 'register' ? 'max-w-xl' : 'max-w-md'
          } shadow-2xl relative animate-in zoom-in-95 duration-200 overflow-y-auto max-h-[90vh] no-scrollbar`}
          onClick={e => e.stopPropagation()}
        >
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={displayLang === 'it' ? 'Chiudi' : 'Close'}
              className={`absolute top-5 right-5 w-9 h-9 rounded-xl border flex items-center justify-center transition-colors z-10 ${s.closeBtn}`}
            >
              <i className="fas fa-times text-xs"></i>
            </button>
          )}
          {formInner}
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen flex items-center justify-center p-4 sm:p-6 transition-colors ${s.pageBg}`}>
      <div className={`${s.card} border rounded-2xl sm:rounded-3xl w-full max-w-5xl shadow-xl overflow-hidden grid lg:grid-cols-12`}>
        {/* Left editorial showcase panel (desktop) */}
        <div className="hidden lg:flex lg:col-span-5 relative flex-col justify-between p-9 overflow-hidden bg-neutral-950">
          <img
            src={heroClayRange}
            alt="Clay Performance"
            className="absolute inset-0 w-full h-full object-cover"
            referrerPolicy="no-referrer"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(155deg, rgba(10,10,10,0.88) 0%, rgba(10,10,10,0.64) 55%, rgba(10,10,10,0.82) 100%)',
            }}
          />

          <div className="relative z-10 flex items-center gap-3">
            <img
              src="/icon.svg"
              alt="Clay Performance"
              className="w-10 h-10 rounded-xl border border-[#ffffff]/15 shrink-0"
            />
            <span className="text-base font-black tracking-tight text-[#ffffff]">
              Clay <span className="text-[#fb923c]">Performance</span>
            </span>
          </div>

          <div className="relative z-10 space-y-5">
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-[#fdba74]">
                {displayLang === 'it' ? 'Tiro a Volo · Italia' : 'Clay Shooting · Italy'}
              </div>
              <h2 className="text-3xl font-black tracking-tight leading-[1.08] text-[#ffffff]">
                {displayLang === 'it'
                  ? 'Precisione in pedana. Dati che contano.'
                  : 'Precision on the line. Data that counts.'}
              </h2>
              <p className="text-sm text-neutral-300 leading-relaxed">
                {displayLang === 'it'
                  ? 'Calendario gare, risultati ufficiali, statistiche RTE e gestione dedicata per tiratori e società.'
                  : 'Event calendar, official results, RTE analytics, and dedicated tools for shooters and clubs.'}
              </p>
            </div>

            <div className="pt-5 border-t border-[#ffffff]/15 space-y-2.5 text-xs text-neutral-200">
              <div className="flex items-center gap-2.5">
                <i className="fas fa-check text-[#fb923c] text-[11px]"></i>
                <span>
                  {displayLang === 'it'
                    ? 'Profilo tiratore sempre gratuito'
                    : 'Always-free shooter profile'}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <i className="fas fa-check text-[#fb923c] text-[11px]"></i>
                <span>
                  {displayLang === 'it'
                    ? 'Storico gare, serie e indice RTE'
                    : 'Competition history, series, and RTE index'}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <i className="fas fa-check text-[#fb923c] text-[11px]"></i>
                <span>
                  {displayLang === 'it'
                    ? 'Piano Base gratuito per tutte le società'
                    : 'Free Base plan for every club'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right clean form panel */}
        <div className="lg:col-span-7 p-6 sm:p-9 lg:p-10 flex flex-col justify-center">
          <div className="w-full max-w-md mx-auto">
            {formInner}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Auth;
