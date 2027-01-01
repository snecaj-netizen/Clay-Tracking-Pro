import React, { useState } from 'react';
import SocietySearch from './SocietySearch';
import { createPortal } from 'react-dom';
import { useUI } from '../contexts/UIContext';
import { useLanguage } from '../contexts/LanguageContext';

interface QuickAddShooterModalProps {
  token: string;
  currentUser: any;
  societies: any[];
  onClose: () => void;
  onSuccess: (newUser: any) => void;
  initialDetails?: {
    name?: string;
    surname?: string;
    email?: string;
    society?: string;
    shooterCode?: string;
    category?: string;
    qualification?: string;
    disciplineCategories?: string;
  };
}

const FITAV_PLACEHOLDER_DOMAIN = '@noemail.fitav.local';

const isPlaceholderEmail = (val?: string | null): boolean => {
  const clean = String(val || '').trim().toLowerCase();
  return !clean || clean.endsWith(FITAV_PLACEHOLDER_DOMAIN);
};

const makePlaceholderEmail = (code?: string | null): string => {
  const clean = String(code || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'tiratore';
  return `${clean}${FITAV_PLACEHOLDER_DOMAIN}`;
};

const generateNonFitavCode = (prefix: 'CAC' | 'AMA'): string => {
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}-${rand}`;
};

const QuickAddShooterModal: React.FC<QuickAddShooterModalProps> = ({ token, currentUser, societies, onClose, onSuccess, initialDetails }) => {
  const { triggerToast } = useUI();
  const { t } = useLanguage();

  const isInitiallyCacciatore = () => {
    const soc = initialDetails?.society?.toUpperCase() || '';
    const cat = initialDetails?.category?.toUpperCase() || '';
    const qual = initialDetails?.qualification?.toUpperCase() || '';
    return soc === 'CACCIATORI' || cat.includes('CACCIATOR') || qual.includes('CACCIATOR');
  };

  const isInitiallyAmatore = () => {
    const soc = initialDetails?.society?.toUpperCase() || '';
    const cat = initialDetails?.category?.toUpperCase() || '';
    const qual = initialDetails?.qualification?.toUpperCase() || '';
    return soc === 'AMATORI' || cat.includes('AMATOR') || qual.includes('AMATOR');
  };

  const isSociety = currentUser?.role === 'society';
  const initialAma = isInitiallyAmatore();
  const initialCac = isInitiallyCacciatore() || (isSociety && !initialAma);
  const rawInitialCode = (initialDetails?.shooterCode || '').toUpperCase().trim();
  const baseFitavCode = rawInitialCode && !/^(CT|CAC|AMA)-/i.test(rawInitialCode) ? rawInitialCode : '';
  const resolveInitialShooterCode = () => {
    if (initialCac) return /^CAC-/i.test(rawInitialCode) ? rawInitialCode : generateNonFitavCode('CAC');
    if (initialAma) return /^AMA-/i.test(rawInitialCode) ? rawInitialCode : generateNonFitavCode('AMA');
    return rawInitialCode;
  };
  const [initialComputedCode] = useState(resolveInitialShooterCode);
  const initialEmailValue = (() => {
    const rawMail = (initialDetails?.email || '').trim().toLowerCase();
    if (rawMail && !isPlaceholderEmail(rawMail)) return rawMail;
    return initialComputedCode ? makePlaceholderEmail(initialComputedCode) : '';
  })();

  const [name, setName] = useState(initialDetails?.name || '');
  const [surname, setSurname] = useState(initialDetails?.surname || '');
  const [email, setEmail] = useState(initialEmailValue);
  const [password, setPassword] = useState(isSociety ? '' : initialComputedCode);
  const [showPassword, setShowPassword] = useState(false);
  const [category, setCategory] = useState(
    initialCac ? 'Cacciatore' : initialAma ? 'Amatore' : (initialDetails?.category ? (initialDetails.category === 'Eccellenza' ? 'E' : initialDetails.category === 'Prima' ? '1*' : initialDetails.category === 'Seconda' ? '2*' : initialDetails.category === 'Terza' ? '3*' : initialDetails.category) : 'E')
  );
  const [qualification, setQualification] = useState(
    initialCac ? 'Cacciatori' : initialAma ? 'Amatori' : (initialDetails?.qualification || '')
  );
  const [society, setSociety] = useState(
    isSociety
      ? (currentUser.society || '')
      : initialCac
        ? 'Cacciatori'
        : initialAma
          ? 'Amatori'
          : (initialDetails?.society || '')
  );
  const [shooterCode, setShooterCode] = useState(initialComputedCode);
  const [birthDate, setBirthDate] = useState('');
  const [birthDateDisplay, setBirthDateDisplay] = useState('');
  const [phone, setPhone] = useState('');
  const [disciplineCategories, setDisciplineCategories] = useState(initialDetails?.disciplineCategories || '');
  const [loading, setLoading] = useState(false);
  const [isCacciatore, setIsCacciatore] = useState(initialCac);
  const [isAmatore, setIsAmatore] = useState(!initialCac && initialAma);
  const isNonFitav = isCacciatore || isAmatore;

  const applyShooterCode = (nextCode: string, syncEmail = true) => {
    const upper = nextCode.toUpperCase();
    setShooterCode(upper);
    if (!isSociety) setPassword(upper);
    if (syncEmail && isPlaceholderEmail(email)) {
      setEmail(upper ? makePlaceholderEmail(upper) : '');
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
      setBirthDate(`${year}-${month}-${day}`);
    } else {
      setBirthDate('');
    }
  };

  const handleShooterCodeChange = (val: string) => {
    applyShooterCode(val, true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!society) {
      if (triggerToast) triggerToast(t('society_required_error'), 'error');
      return;
    }

    // Validate FITAV card format: 3 letters + 2 numbers + 2 letters + 2 numbers
    const shooterCodeRegex = /^[A-Z]{3}\d{2}[A-Z]{2}\d{2}$/;
    if (!isNonFitav && shooterCode && !shooterCodeRegex.test(shooterCode)) {
      if (triggerToast) triggerToast(t('invalid_shooter_code_format'), 'error');
      return;
    }

    if (birthDateDisplay && !birthDate) {
      if (triggerToast) triggerToast((t('birth_date') || 'Data di Nascita') + ' non valida. Usa il formato GG/MM/AAAA', 'error');
      return;
    }

    if (birthDate) {
      const parts = birthDate.split('-');
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const d = parseInt(parts[2], 10);
      const currentYear = new Date().getFullYear();
      if (isNaN(y) || isNaN(m) || isNaN(d) || m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > currentYear) {
        if (triggerToast) triggerToast((t('birth_date') || 'Data di Nascita') + ' non valida.', 'error');
        return;
      }
    }

    setLoading(true);

    const finalCode = shooterCode.trim().toUpperCase();
    const trimmedEmail = email.trim().toLowerCase();
    const finalEmail = trimmedEmail || (finalCode ? makePlaceholderEmail(finalCode) : '');

    const body = {
      name: name.trim(),
      surname: surname.trim(),
      email: finalEmail,
      role: 'user',
      category: isCacciatore ? 'Cacciatore' : isAmatore ? 'Amatore' : category,
      qualification: isCacciatore ? 'Cacciatori' : isAmatore ? 'Amatori' : (qualification || undefined),
      society: isSociety ? currentUser.society : isCacciatore ? 'Cacciatori' : isAmatore ? 'Amatori' : society,
      shooter_code: finalCode || undefined,
      is_cacciatore: isCacciatore,
      is_amatore: !isCacciatore && isAmatore,
      password: isSociety ? undefined : (isPlaceholderEmail(finalEmail) ? undefined : (password || finalCode || undefined)),
      birth_date: birthDate || undefined,
      phone: phone || undefined,
      discipline_categories: isNonFitav ? undefined : (disciplineCategories.trim() || undefined)
    };

    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || t('save_error_msg'));
      }

      const newUser = await res.json();
      if (triggerToast) triggerToast(t('registration_success'), 'success');
      onSuccess(newUser);
    } catch (err: any) {
      if (triggerToast) triggerToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[1200] flex items-center justify-center p-4">
      <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-300 flex flex-col max-h-[90vh]">
        <div className="p-6 sm:p-8 border-b border-neutral-200 dark:border-neutral-800 flex justify-between items-center bg-neutral-50 dark:bg-neutral-950/60 shrink-0">
          <h3 className="text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
            <i className="fas fa-user-plus text-orange-500"></i> {t('new_shooter_title')}
          </h3>
          <button onClick={onClose} className="w-10 h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 flex items-center justify-center hover:bg-red-600 hover:text-[#ffffff] transition-all active:scale-95 shadow-sm border border-neutral-200 dark:border-neutral-700">
            <i className="fas fa-times"></i>
          </button>
        </div>

        <div className="p-6 sm:p-8 overflow-y-auto custom-scrollbar flex-1">
          <form id="quick-add-shooter-form" onSubmit={handleSubmit} className="space-y-6">
            
            {/* Row 0: Tipologia Cacciatore / Amatore */}
            {isSociety ? (
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">Tipologia inserimento manuale *</label>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800">
                  <button
                    type="button"
                    onClick={() => {
                      setIsCacciatore(true);
                      setIsAmatore(false);
                      setCategory('Cacciatore');
                      setQualification('Cacciatori');
                      setSociety(currentUser?.society || '');
                      if (!/^CAC-/i.test(shooterCode)) {
                        applyShooterCode(generateNonFitavCode('CAC'), true);
                      }
                    }}
                    className={`py-2.5 px-3 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer ${
                      isCacciatore ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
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
                      setCategory('Amatore');
                      setQualification('Amatori');
                      setSociety(currentUser?.society || '');
                      if (!/^AMA-/i.test(shooterCode)) {
                        applyShooterCode(generateNonFitavCode('AMA'), true);
                      }
                    }}
                    className={`py-2.5 px-3 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer ${
                      isAmatore ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                    }`}
                  >
                    <i className="fas fa-user-friends"></i>
                    <span>Amatore (AMA)</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex items-center justify-between bg-neutral-50 dark:bg-neutral-950/50 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-black text-neutral-600 dark:text-neutral-300 uppercase tracking-widest leading-none mb-1">Tiratore Cacciatore (CA)</span>
                    <span className="text-[9px] text-neutral-500 dark:text-neutral-400 font-medium leading-none">Codice generato automaticamente</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const newVal = !isCacciatore;
                      setIsCacciatore(newVal);
                      if (newVal) {
                        setIsAmatore(false);
                        setSociety('Cacciatori');
                        setCategory('Cacciatore');
                        setQualification('Cacciatori');
                        const nextCode = /^CAC-/i.test(shooterCode) ? shooterCode : generateNonFitavCode('CAC');
                        applyShooterCode(nextCode, true);
                      } else {
                        setSociety(initialDetails?.society && initialDetails.society.toUpperCase() !== 'CACCIATORI' ? initialDetails.society : '');
                        setCategory(initialDetails?.category && !initialDetails.category.toUpperCase().includes('CACCIATOR') ? initialDetails.category : 'E');
                        setQualification(initialDetails?.qualification && !initialDetails.qualification.toUpperCase().includes('CACCIATOR') ? initialDetails.qualification : '');
                        applyShooterCode(baseFitavCode || (rawInitialCode && !/^(CAC|AMA)-/i.test(rawInitialCode) ? rawInitialCode : ''), true);
                      }
                    }}
                    className={`w-10 h-5 rounded-full transition-all relative ${isCacciatore ? 'bg-orange-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}
                  >
                    <div className={`absolute top-1 w-3 h-3 rounded-full bg-[#ffffff] transition-all ${isCacciatore ? 'right-1' : 'left-1'}`}></div>
                  </button>
                </div>
                <div className="flex items-center justify-between bg-neutral-50 dark:bg-neutral-950/50 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-black text-neutral-600 dark:text-neutral-300 uppercase tracking-widest leading-none mb-1">Tiratore Amatore (AMA)</span>
                    <span className="text-[9px] text-neutral-500 dark:text-neutral-400 font-medium leading-none">Codice generato automaticamente</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const newVal = !isAmatore;
                      setIsAmatore(newVal);
                      if (newVal) {
                        setIsCacciatore(false);
                        setSociety('Amatori');
                        setCategory('Amatore');
                        setQualification('Amatori');
                        const nextCode = /^AMA-/i.test(shooterCode) ? shooterCode : generateNonFitavCode('AMA');
                        applyShooterCode(nextCode, true);
                      } else {
                        setSociety(initialDetails?.society && initialDetails.society.toUpperCase() !== 'AMATORI' ? initialDetails.society : '');
                        setCategory(initialDetails?.category && !initialDetails.category.toUpperCase().includes('AMATOR') ? initialDetails.category : 'E');
                        setQualification(initialDetails?.qualification && !initialDetails.qualification.toUpperCase().includes('AMATOR') ? initialDetails.qualification : '');
                        applyShooterCode(baseFitavCode || (rawInitialCode && !/^(CAC|AMA)-/i.test(rawInitialCode) ? rawInitialCode : ''), true);
                      }
                    }}
                    className={`w-10 h-5 rounded-full transition-all relative ${isAmatore ? 'bg-orange-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}
                  >
                    <div className={`absolute top-1 w-3 h-3 rounded-full bg-[#ffffff] transition-all ${isAmatore ? 'right-1' : 'left-1'}`}></div>
                  </button>
                </div>
              </div>
            )}

            {/* Row 1: Nome* - Cognome* */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('name_label')} *</label>
                <input type="text" required value={name} onChange={e => setName(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none transition-all" />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('surname_label')} *</label>
                <input type="text" required value={surname} onChange={e => setSurname(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none transition-all" />
              </div>
            </div>

            {/* Row 2: Società* - Codice Tiratore* */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('society_label')} *</label>
                <SocietySearch 
                  value={society}
                  onChange={setSociety}
                  societies={societies}
                  placeholder={t('select_placeholder')}
                  disabled={isSociety || isNonFitav}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">
                  {isNonFitav ? t('shooter_code_label') : `${t('shooter_code_label')} *`}
                </label>
                <input 
                  type="text" 
                  required={!isNonFitav}
                  value={shooterCode} 
                  onChange={e => handleShooterCodeChange(e.target.value)} 
                  pattern={isNonFitav ? undefined : "[A-Z]{3}\\d{2}[A-Z]{2}\\d{2}"}
                  title={isNonFitav ? undefined : t('shooter_code_format_title')}
                  placeholder={isNonFitav ? 'Generato automaticamente' : t('shooter_code_placeholder')}
                  disabled={isNonFitav}
                  className={`w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:border-orange-600 outline-none transition-all uppercase ${isNonFitav ? 'opacity-50 cursor-not-allowed' : ''}`} 
                />
              </div>
            </div>

            {/* Row 3: Categoria* - Qualifica */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('category_label')} *</label>
                <select required value={category} disabled={isNonFitav} onChange={e => setCategory(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none transition-all appearance-none disabled:opacity-50">
                  {isCacciatore ? (
                    <option value="Cacciatore">Cacciatore (CA)</option>
                  ) : isAmatore ? (
                    <option value="Amatore">Amatore (AMA)</option>
                  ) : (
                    <>
                      <option value="E">E</option>
                      <option value="1*">1*</option>
                      <option value="2*">2*</option>
                      <option value="3*">3*</option>
                    </>
                  )}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('qualification_label')}</label>
                <select value={qualification} disabled={isNonFitav} onChange={e => setQualification(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none transition-all appearance-none disabled:opacity-50">
                  {isCacciatore ? (
                    <option value="Cacciatori">Cacciatori</option>
                  ) : isAmatore ? (
                    <option value="Amatori">Amatori</option>
                  ) : (
                    <>
                      <option value="">{t('none_label')}</option>
                      <option value="Lady">Lady</option>
                      <option value="Settore Giovanile">Settore Giovanile</option>
                      <option value="Junior">Junior</option>
                      <option value="Veterani">Veterani</option>
                      <option value="Master">Master</option>
                      <option value="Paralimpici">Paralimpici</option>
                    </>
                  )}
                </select>
              </div>
            </div>

            {/* Row 4: Email* - Password (nascosta per Società) */}
            <div className={`grid grid-cols-1 ${!isSociety ? 'md:grid-cols-2' : ''} gap-6`}>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('email_label')}</label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder={shooterCode ? makePlaceholderEmail(shooterCode) : 'codice@noemail.fitav.local'}
                  className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:border-orange-600 outline-none transition-all"
                />
                {isPlaceholderEmail(email) && (
                  <p className="text-[10px] text-neutral-500 dark:text-neutral-400 font-medium mt-1 ml-1">
                    Email placeholder: l&apos;utente verrà creato come <strong>precaricato</strong> e potrà attivare il profilo con la propria email.
                  </p>
                )}
              </div>
              {!isSociety && (
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('password_label')} (Non modificabile)</label>
                  <div className="relative">
                    <input type={showPassword ? "text" : "password"} readOnly value={isPlaceholderEmail(email) ? '' : password} placeholder={isPlaceholderEmail(email) ? 'Account precaricato (attivazione utente)' : undefined} className="w-full bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-3 pr-10 text-neutral-500 dark:text-neutral-400 cursor-not-allowed outline-none transition-all" />
                    {!isPlaceholderEmail(email) && (
                      <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200 transition-colors">
                        <i className={`fas ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Row 5: Data di Nascita - Telefono */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('birth_date_label')}</label>
                <input 
                  type="text" 
                  inputMode="numeric"
                  placeholder="GG/MM/AAAA"
                  value={birthDateDisplay} 
                  onChange={e => handleBirthDateChange(e.target.value)} 
                  className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none transition-all placeholder:text-neutral-400 dark:placeholder:text-neutral-600" 
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('phone_label')}</label>
                <input type="tel" value={phone} onChange={e => setPhone(e.target.value)} className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none transition-all" />
              </div>
            </div>

            {/* Row 6: Discipline Categories */}
            {!isNonFitav && (
              <div className="space-y-1">
                <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">Discipline Categories</label>
                <input 
                  type="text" 
                  value={disciplineCategories} 
                  onChange={e => setDisciplineCategories(e.target.value)} 
                  placeholder="es. FO:E FO:1* SK:3*" 
                  className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:border-orange-600 outline-none transition-all" 
                />
                <span className="text-[9px] text-neutral-500 dark:text-neutral-400 font-medium leading-none block mt-1 ml-1">
                  Specifica le categorie per disciplina separate da spazio (es. FO:E FO:1* SK:3*) per assegnare correttamente le classifiche per questa gara.
                </span>
              </div>
            )}

            <div className="sticky bottom-0 bg-[#ffffff]/95 dark:bg-neutral-900/95 backdrop-blur-sm py-4 border-t border-neutral-200 dark:border-neutral-800 mt-8 flex justify-end gap-3 shrink-0">
              <button type="button" onClick={onClose} className="px-5 py-2.5 rounded-xl text-[10px] font-black uppercase transition-all bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700">
                {t('cancel_label')}
              </button>
              <button type="submit" form="quick-add-shooter-form" disabled={loading} className="px-5 py-2.5 rounded-xl text-[10px] font-black uppercase transition-all bg-orange-600 text-[#ffffff] hover:bg-orange-500 shadow-lg shadow-orange-600/20 disabled:opacity-50 flex items-center gap-2">
                {loading ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-save"></i>}
                {t('save_shooter_label')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default QuickAddShooterModal;
