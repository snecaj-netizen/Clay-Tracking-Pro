import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import * as XLSX from 'xlsx';
import { SocietyEvent, PrizeSetting, User, Discipline, getSeriesLayout, normalizeDiscipline, getDisciplineAcronym } from '../types';
import { isMakeABreak, getMakeABreakTargetInfo, getSeriesMaxScore, calculateSeriesScore } from '../lib/makeABreak';
import { shortenCategoryName, INTERNATIONAL_CODES, INTL_TO_DOMESTIC, getCategoryForDiscipline } from '../ratingUtils';
import ShooterSearch from './ShooterSearch';
import TeamManager from './TeamManager';
import QuickAddShooterModal from './QuickAddShooterModal';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { handleNetworkError } from './ConnectionStatus';
import { motion, AnimatePresence } from 'motion/react';
import { useUI } from '../contexts/UIContext';
import { useLanguage } from '../contexts/LanguageContext';

interface EventResultsManagerProps {
  event: SocietyEvent;
  token: string;
  user?: User | null;
  onClose: () => void;
  readOnly?: boolean;
  onEventUpdate?: () => void;
  societies?: any[];
  inline?: boolean;
  themeMode?: 'light' | 'dark';
}

const FITAV_PLACEHOLDER_DOMAIN = '@noemail.fitav.local';

const isPlaceholderEmail = (email?: string | null): boolean => {
  const clean = String(email || '').trim().toLowerCase();
  return !clean || clean.endsWith(FITAV_PLACEHOLDER_DOMAIN);
};

const makeFitavPlaceholderEmail = (shooterCode: string): string => {
  const cleanCode = String(shooterCode || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'tiratore';
  return `${cleanCode}${FITAV_PLACEHOLDER_DOMAIN}`;
};

const normalizePersonToken = (val?: string | null): string => {
  return String(val || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
};

const normalizeCodeToken = (val?: string | null): string => {
  return String(val || '').toUpperCase().replace(/\s+/g, '');
};

const isNonBlockingMessage = (msg: string): boolean => {
  return (
    msg.startsWith('ATTENZIONE:') ||
    msg.startsWith('Variazione:') ||
    msg.startsWith('INFO:') ||
    msg.startsWith('OMONIMIA:')
  );
};

const findHomonymCandidates = (surname: string, name: string, allUsers: any[], excelSociety?: string): any[] => {
  const cleanSur = normalizePersonToken(surname);
  const cleanNam = normalizePersonToken(name);
  if (!cleanSur || !cleanNam) return [];
  const normExcelSoc = normalizePersonToken(excelSociety);
  const matches = allUsers.filter(u => {
    const uSur = normalizePersonToken(u.surname || u.cognome);
    const uNam = normalizePersonToken(u.name || u.nome);
    if (!uSur || !uNam) return false;
    return (uSur === cleanSur && uNam === cleanNam) || (uSur === cleanNam && uNam === cleanSur);
  });
  return matches.sort((a, b) => {
    const aHunter = a.is_cacciatore || a.is_amatore ? 1 : 0;
    const bHunter = b.is_cacciatore || b.is_amatore ? 1 : 0;
    if (aHunter !== bHunter) return bHunter - aHunter;
    if (normExcelSoc) {
      const aSoc = normalizePersonToken(a.society) === normExcelSoc ? 1 : 0;
      const bSoc = normalizePersonToken(b.society) === normExcelSoc ? 1 : 0;
      if (aSoc !== bSoc) return bSoc - aSoc;
    }
    return String(a.surname || '').localeCompare(String(b.surname || ''));
  });
};

const formatHomonymWarning = (candidates: any[], rawCode?: string): string => {
  const codeInfo = rawCode ? `codice Excel: ${rawCode}` : 'codice assente in Excel';
  if (candidates.length > 1) {
    return `OMONIMIA: Trovati ${candidates.length} tiratori con lo stesso nome e cognome (${codeInfo}). Clicca "Verifica" per associare, creare o saltare.`;
  }
  const cCode = (candidates[0]?.shooter_code || candidates[0]?.shooterCode || '').trim();
  const dbCodeInfo = cCode ? `cod. DB: ${cCode}` : 'senza codice in DB';
  return `OMONIMIA: Tiratore già presente nel DB (${dbCodeInfo}) con codice non corrispondente (${codeInfo}). Clicca "Verifica" per confermare, creare o saltare.`;
};

const normalizeCategory = (catStr: any): string => {
  if (!catStr) return '2*';
  const upper = catStr.toString().toUpperCase().trim();
  if (upper === 'CACCIATORE' || upper === 'CACC' || upper === 'CA' || upper.startsWith('CACC')) return 'Cacciatore';
  if (upper === 'AMATORE' || upper === 'AMATORI' || upper === 'AMA' || upper.startsWith('AMATOR')) return 'Amatore';
  if (upper === 'ECCELLENZA' || upper === 'E') return 'E';
  if (upper.includes('PRIMA') || upper === '1' || upper === '1^' || upper === '1*' || upper === '1ª' || upper === '1°') return '1*';
  if (upper.includes('SECONDA') || upper === '2' || upper === '2^' || upper === '2*' || upper === '2ª' || upper === '2°') return '2*';
  if (upper.includes('TERZA') || upper === '3' || upper === '3^' || upper === '3*' || upper === '3ª' || upper === '3°') return '3*';
  return '2*';
};

const normalizeQualification = (qualStr: any): string => {
  if (!qualStr) return '';
  const upper = qualStr.toString().toUpperCase().trim();
  if (upper === 'LA' || upper.includes('LAD')) return 'Lady';
  if (upper === 'SG' || upper.includes('SETT') || upper.includes('GIOV')) return 'Settore Giovanile';
  if (upper === 'JU' || upper.includes('JUN')) return 'Junior';
  if (upper === 'VE' || upper.includes('VET')) return 'Veterani';
  if (upper === 'MA' || upper.includes('MAS')) return 'Master';
  if (upper === 'PT' || upper === 'PR' || upper === 'PA' || upper.includes('PARAL') || upper.includes('PARA')) return 'Paralimpici';
  if (upper === 'SE' || upper.includes('SEN') || upper.includes('SR')) return 'Senior';
  return '';
};

const EventResultsManager: React.FC<EventResultsManagerProps> = ({ event, token, user, onClose, readOnly = false, onEventUpdate, societies = [], inline = false, themeMode }) => {
  const { triggerConfirm, triggerToast } = useUI();
  const { language, t } = useLanguage();
  const [results, setResults] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [viewMode, setViewMode] = useState<'generale' | 'categoria' | 'qualifica' | 'societa' | 'squadre'>('generale');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedQualification, setSelectedQualification] = useState<string>('');
  const [expandedResultId, setExpandedResultId] = useState<string | null>(null);
  const [editingResultId, setEditingResultId] = useState<string | null>(null);
  const [prizeSettings, setPrizeSettings] = useState<PrizeSetting[]>([]);
  const [showPrizeConfig, setShowPrizeConfig] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [rankingPreference, setRankingPreference] = useState<'categoria' | 'qualifica'>('categoria');
  const [rankingPreferenceOverride, setRankingPreferenceOverride] = useState<'categoria' | 'qualifica' | null>(null);
  const [hasSocietyRanking, setHasSocietyRanking] = useState(event.has_society_ranking || false);
  const [hasTeamRanking, setHasTeamRanking] = useState(event.has_team_ranking || false);
  const [showPDFPreview, setShowPDFPreview] = useState(false);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [parsedRows, setParsedRows] = useState<any[]>([]);
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [importErrorDetail, setImportErrorDetail] = useState<string | null>(null);
  const [availableSheets, setAvailableSheets] = useState<{ name: string; count: number }[]>([]);
  const [selectedSheetFilter, setSelectedSheetFilter] = useState<string>('all');
  const [rowStatusFilter, setRowStatusFilter] = useState<'all' | 'to_save' | 'review' | 'unregistered' | 'identical' | 'errors'>('all');
  const [homonymModalRowId, setHomonymModalRowId] = useState<string | null>(null);
  const [homonymSearchTerm, setHomonymSearchTerm] = useState('');
  const [creatingForRowId, setCreatingForRowId] = useState<string | null>(null);
  
  const layoutInfo = useMemo(() => getSeriesLayout(event.discipline as Discipline), [event.discipline]);
  const targetsPerSeries = useMemo(() => {
    const sum = layoutInfo.layout.reduce((a, b) => a + b, 0);
    return sum > 0 ? sum : 25;
  }, [layoutInfo]);
  const maxSeriesScore = useMemo(() => {
    return getSeriesMaxScore(event.discipline as Discipline, targetsPerSeries);
  }, [event.discipline, targetsPerSeries]);

  // Form state
  const [selectedUserId, setSelectedUserId] = useState('');
  const [totalTargets, setTotalTargets] = useState(event.targets || 100);
  const [series, setSeries] = useState<string[]>(() => Array(Math.ceil((event.targets || 100) / targetsPerSeries)).fill('0'));
  const [detailedScores, setDetailedScores] = useState<boolean[][]>(() => Array.from({ length: Math.ceil((event.targets || 100) / targetsPerSeries) }, () => []));
  const [expandedSeries, setExpandedSeries] = useState<number | null>(null);
  const [shootOff, setShootOff] = useState('');
  const [showQuickAddShooter, setShowQuickAddShooter] = useState(false);
  const [quickAddInitialDetails, setQuickAddInitialDetails] = useState<any>(null);
  const [autoRegistering, setAutoRegistering] = useState(false);
  const [deletingAllResults, setDeletingAllResults] = useState(false);
  const [deletingAllTeams, setDeletingAllTeams] = useState(false);
  const [parsedTeamGroups, setParsedTeamGroups] = useState<any[]>([]);

  const reEvaluateParsedRows = (updatedUsers: any[], overrideRows?: any[]) => {
    const applyEval = (prevRows: any[]) => {
      return prevRows.map(row => {
        // Keep manually skipped rows skipped until restored
        if (row.isManuallySkipped) {
          return {
            ...row,
            saveAction: 'skip' as const,
            needsHomonymReview: false,
            isIdentical: false
          };
        }

        let userId: number | undefined = undefined;
        let userFound = false;
        let foundUser: any = null;
        let homonymCandidates: any[] = [];
        let needsHomonymReview = false;
        let homonymResolution: 'pending' | 'matched' | 'created' | 'skipped' | null = row.homonymResolution || null;

        const rawCode = row.rawShooterCode !== undefined ? String(row.rawShooterCode || '').trim() : String(row.shooterCode || '').trim();
        const cleanRawCode = normalizeCodeToken(rawCode);
        const cleanRowCode = normalizeCodeToken(row.shooterCode);

        // 1. Honor explicit manual association or creation first
        if (row.manualMatchedUserId) {
          foundUser = updatedUsers.find(u => String(u.id) === String(row.manualMatchedUserId));
          if (foundUser) {
            userId = foundUser.id;
            userFound = true;
            needsHomonymReview = false;
            homonymResolution = row.homonymResolution === 'created' ? 'created' : 'matched';
          }
        }

        // 2. Exact code lookup (against real raw code first, then current row code)
        if (!foundUser && cleanRawCode && !/^CT-\d{6}$/i.test(cleanRawCode)) {
          foundUser = updatedUsers.find(u => {
            const cleanUserCode = normalizeCodeToken(u.shooter_code || u.shooterCode);
            return cleanUserCode !== '' && cleanUserCode === cleanRawCode;
          });
          if (foundUser) {
            userId = foundUser.id;
            userFound = true;
            homonymResolution = null;
          }
        }
        if (!foundUser && cleanRowCode && cleanRowCode !== cleanRawCode && !/^CT-\d{6}$/i.test(cleanRowCode)) {
          foundUser = updatedUsers.find(u => {
            const cleanUserCode = normalizeCodeToken(u.shooter_code || u.shooterCode);
            return cleanUserCode !== '' && cleanUserCode === cleanRowCode;
          });
          if (foundUser) {
            userId = foundUser.id;
            userFound = true;
            homonymResolution = null;
          }
        }

        // 3. No exact code match -> check for Name + Surname homonyms (e.g. Hunters / GestGare mismatch / missing code)
        if (!foundUser && row.surname && row.name) {
          homonymCandidates = findHomonymCandidates(row.surname, row.name, updatedUsers, row.society);
          if (homonymCandidates.length > 0 && !row.skipNameMatch) {
            needsHomonymReview = true;
            homonymResolution = 'pending';
          }
        }

        // Re-construct the errors array
        const updatedErrors = (row.errors || []).filter((e: string) =>
          !e.includes("mancante") &&
          !e.includes("non registrato") &&
          !e.includes("non trovato") &&
          !e.includes("ricerca fallita") &&
          !e.startsWith("ATTENZIONE:") &&
          !e.startsWith("Variazione:") &&
          !e.startsWith("INFO:") &&
          !e.startsWith("OMONIMIA:")
        );

        const foundUserCode = foundUser ? (foundUser.shooter_code || foundUser.shooterCode || '') : '';
        let finalShooterCode = (foundUser && (!row.shooterCode || /^CT-\d+/i.test(row.shooterCode) || row.homonymResolution === 'matched' || row.homonymResolution === 'created' || foundUser.is_cacciatore || foundUser.is_amatore))
          ? (foundUserCode || row.shooterCode || '')
          : (row.shooterCode || foundUserCode || '');
        const surname = row.surname || (foundUser ? (foundUser.surname || foundUser.cognome || '') : '');
        const name = row.name || (foundUser ? (foundUser.name || foundUser.nome || '') : '');
        let email = (foundUser && (isPlaceholderEmail(row.email) || row.manualMatchedUserId) && foundUser.email)
          ? foundUser.email
          : (row.email || (foundUser ? (foundUser.email || '') : ''));

        if (!finalShooterCode && !userFound && !needsHomonymReview) {
          const randSuffix = Math.round(100000 + Math.random() * 900000);
          finalShooterCode = `CT-${randSuffix}`;
        }

        if (!email) {
          email = finalShooterCode ? makeFitavPlaceholderEmail(finalShooterCode) : '';
        }

        const society = row.society || (foundUser ? (foundUser.society || '') : '') || '';
        const catFromDiscipline = getCategoryForDiscipline(foundUser, event.discipline as Discipline);
        const category = foundUser?.is_cacciatore
          ? 'Cacciatore'
          : foundUser?.is_amatore
            ? 'Amatore'
            : catFromDiscipline
              ? normalizeCategory(catFromDiscipline)
              : (row.category ? normalizeCategory(row.category) : 'N/D');
        const qualification = row.qualification || normalizeQualification(foundUser ? (foundUser.qualification || '') : '');

        if (!surname) updatedErrors.push("Cognome mancante");
        if (!name) updatedErrors.push("Nome mancante");

        let isIdentical = false;
        let isModified = false;
        let saveAction: 'skip' | 'update' | 'insert' | 'auto_register' | 'review' = 'insert';

        if (userFound && userId) {
          const existingResult = results.find(r => r.user_id === userId && !r.is_registered_only);
          if (existingResult) {
            const existingScores: number[] = Array.isArray(existingResult.scores) ? existingResult.scores.map((s: any) => Number(s) || 0) : [];
            const importedScores: number[] = (row.scores || []).map((s: any) => Number(s) || 0);

            const scoresMatch = existingScores.length === importedScores.length &&
              existingScores.every((val, idx) => val === importedScores[idx]);

            const existingShootOff = (existingResult.shoot_off !== null && existingResult.shoot_off !== undefined) ? Number(existingResult.shoot_off) : 0;
            const importedShootOff = (row.shootOff !== null && row.shootOff !== undefined) ? Number(row.shootOff) : 0;
            const shootOffMatch = existingShootOff === importedShootOff;

            if (scoresMatch && shootOffMatch) {
              isIdentical = true;
              saveAction = 'skip';
            } else {
              isModified = true;
              saveAction = 'update';
              updatedErrors.push(`Variazione: Punteggio esistente (${existingScores.join('/')}) diverso da Excel (${importedScores.join('/')}). Verrà aggiornato.`);
            }
          } else {
            saveAction = 'insert';
          }
        } else if (needsHomonymReview) {
          saveAction = 'review';
          updatedErrors.push(formatHomonymWarning(homonymCandidates, rawCode));
        } else {
          saveAction = 'auto_register';
          updatedErrors.push("INFO: Tiratore non ancora registrato a portale. Verrà creato automaticamente al salvataggio.");
        }

        return {
          ...row,
          rawShooterCode: rawCode,
          shooterCode: finalShooterCode ? finalShooterCode.toUpperCase() : '',
          surname,
          name,
          email,
          society,
          category,
          qualification,
          userId,
          userFound,
          homonymCandidates,
          needsHomonymReview,
          homonymResolution,
          isIdentical,
          isModified,
          saveAction,
          errors: updatedErrors,
          isValid: updatedErrors.filter((e: string) => !isNonBlockingMessage(e)).length === 0
        };
      });
    };

    if (overrideRows) {
      setParsedRows(applyEval(overrideRows));
    } else {
      setParsedRows(prevRows => applyEval(prevRows));
    }
  };

  const rowsWithErrors = useMemo(() =>
    parsedRows.filter(r => !r.isIdentical && !r.isManuallySkipped && r.errors && r.errors.some((e: string) => !isNonBlockingMessage(e))),
    [parsedRows]
  );
  const rowsNeedsReview = useMemo(() =>
    parsedRows.filter(r => !r.isManuallySkipped && r.needsHomonymReview),
    [parsedRows]
  );
  const rowsUnregistered = useMemo(() =>
    parsedRows.filter(r => !r.isManuallySkipped && !r.needsHomonymReview && (!r.userFound || r.saveAction === 'auto_register')),
    [parsedRows]
  );
  const rowsToSave = useMemo(() =>
    parsedRows.filter(r => !r.isIdentical && !r.isManuallySkipped && !r.needsHomonymReview && (!r.errors || !r.errors.some((e: string) => !isNonBlockingMessage(e)))),
    [parsedRows]
  );
  const rowsIdentical = useMemo(() =>
    parsedRows.filter(r => r.isIdentical || r.isManuallySkipped),
    [parsedRows]
  );

  const displayedParsedRows = useMemo(() => {
    return parsedRows.filter(row => {
      if (selectedSheetFilter !== 'all' && row._sheetSource && row._sheetSource !== selectedSheetFilter) {
        return false;
      }
      if (rowStatusFilter === 'to_save') {
        return !row.isIdentical && !row.isManuallySkipped && !row.needsHomonymReview && (!row.errors || !row.errors.some((e: string) => !isNonBlockingMessage(e)));
      }
      if (rowStatusFilter === 'review') {
        return !row.isManuallySkipped && !!row.needsHomonymReview;
      }
      if (rowStatusFilter === 'identical') {
        return !!row.isIdentical || !!row.isManuallySkipped;
      }
      if (rowStatusFilter === 'unregistered') {
        return !row.isManuallySkipped && !row.needsHomonymReview && (!row.userFound || row.saveAction === 'auto_register');
      }
      if (rowStatusFilter === 'errors') {
        return !row.isManuallySkipped && row.errors && row.errors.some((e: string) => !isNonBlockingMessage(e));
      }
      return true;
    });
  }, [parsedRows, selectedSheetFilter, rowStatusFilter]);

  const categories = useMemo(() => {
    const list = Array.from(new Set(results.map(r => r.category_at_time || r.category).filter(Boolean)));
    return list.sort((a, b) => {
      const getCategoryRank = (cat: string) => {
        const upper = (cat || "").toUpperCase().trim();
        if (upper === "ECCELLENZA" || upper === "E") return 1;
        if (upper === "PRIMA" || upper === "1*" || upper === "1ª" || upper === "1" || upper.includes("PRIMA") || upper.includes("1^") || upper.includes("1ª")) return 2;
        if (upper === "SECONDA" || upper === "2*" || upper === "2ª" || upper === "2" || upper.includes("SECONDA") || upper.includes("2^") || upper.includes("2ª")) return 3;
        if (upper === "TERZA" || upper === "3*" || upper === "3ª" || upper === "3" || upper.includes("TERZA") || upper.includes("3^") || upper.includes("3ª")) return 4;
        return 999;
      };
      const rankA = getCategoryRank(a);
      const rankB = getCategoryRank(b);
      if (rankA !== rankB) return rankA - rankB;
      return a.localeCompare(b);
    });
  }, [results]);
  const shouldShowInternational = event.type === 'Internazionale';

  const normalizeQualificationName = (qual: string | null | undefined): string => {
    if (!qual) return '';
    const upper = String(qual).toUpperCase().trim();
    if (['SENIOR', 'SEN', 'SNR', 'SE'].includes(upper)) return 'Senior';
    if (['VETERANI', 'VET', 'VE', 'V'].includes(upper)) return 'Veterani';
    if (['MASTER', 'MAS', 'MA', 'M'].includes(upper)) return 'Master';
    if (['JUNIOR', 'JUN', 'JUM', 'JUW', 'JU'].includes(upper)) return 'Junior';
    if (['LADY', 'LAD', 'LA', 'L'].includes(upper)) return 'Lady';
    if (['CACCIATORE', 'CA', 'CAC'].includes(upper)) return 'Cacciatore';
    if (['AMATORE', 'AMATORI', 'AMA'].includes(upper)) return 'Amatore';
    return qual.trim();
  };

  const getShooterQualification = (r: any) => {
    // Detect hunter or amateur: if categorized as Cacciatore/Amatore
    const isHunter = r?.category_at_time === 'Cacciatore' || 
                     r?.category === 'Cacciatore' ||
                     (r?.society_at_time || r?.society || '').toLowerCase() === 'cacciatori';
    if (isHunter) return 'Cacciatore';
    const isAmateur = r?.category_at_time === 'Amatore' ||
                      r?.category === 'Amatore' ||
                      (r?.society_at_time || r?.society || '').toLowerCase() === 'amatori';
    if (isAmateur) return 'Amatore';

    const qual = r?.qualification_at_time || r?.qualification;
    if (!qual) return '';
    if (!shouldShowInternational && qual.toUpperCase() === 'MAN') {
      return '';
    }
    return normalizeQualificationName(qual);
  };

  const qualifications = useMemo(() => {
    const list = results.map(r => getShooterQualification(r)).filter(Boolean);
    return Array.from(new Set(list)).sort();
  }, [results, shouldShowInternational]);

  const formatDisplayValue = (val: string | null | undefined, type: 'category' | 'qualification') => {
    if (!val || val === '-') return '';
    const upper = val.toUpperCase();
    const isIntCode = INTERNATIONAL_CODES.includes(upper);
    
    if (shouldShowInternational) {
      // Per eventi internazionali mostriamo solo i codici internazionali se disponibili
      return isIntCode ? upper : '';
    } else {
      // Per eventi normali (locali):
      if (type === 'category') {
        // ESCLUDIAMO i codici internazionali se usati come categoria (MAN, SEN, VET, etc.)
        if (isIntCode) return '';
        // Abbreviamo le categorie domestiche (Prima -> 1*, etc.)
        return shortenCategoryName(val);
      } else {
        // Per le Qualifiche: se è un codice internazionale, lo convertiamo in codice domestico short
        // se esiste una mappatura (es. SEN -> SE, VET -> VE). 
        // Se non esiste mappatura ma è un codice internazionale (es. MAN), lo nascondiamo.
        if (INTL_TO_DOMESTIC[upper]) {
          return INTL_TO_DOMESTIC[upper];
        }
        if (isIntCode) return '';
        // Abbreviamo le qualifiche domestiche
        return shortenCategoryName(val);
      }
    }
  };

  const canExportPDF = user?.role === 'admin' || user?.role === 'society';

  const shootersWithoutResults = useMemo(() => {
    // Only exclude those who have an actual competition record (not just a registration)
    const resultUserIds = new Set(results.filter(r => !r.is_registered_only).map(r => r.user_id));
    
    // If we are editing, we want to keep the current shooter in the list
    const currentEditingUserId = editingResultId ? results.find(r => r.id === editingResultId)?.user_id : null;

    return users.filter(u => {
      if (u.id === currentEditingUserId) return true;
      return !resultUserIds.has(u.id);
    });
  }, [users, results, editingResultId]);

  useEffect(() => {
    if (selectedUserId && !editingResultId) {
      const registration = results.find(r => r.user_id.toString() === selectedUserId && r.is_registered_only);
      if (registration) {
        if (registration.registration_type === 'Qualifica' || registration.registration_type === 'Per Qualifica') {
          setRankingPreference('qualifica');
        } else {
          setRankingPreference('categoria');
        }
      }
    }
  }, [selectedUserId, results, editingResultId]);

  useEffect(() => {
    if (parsedRows.length > 0 && users.length > 0) {
      reEvaluateParsedRows(users);
    }
  }, [users]);

  const handleDownloadExcelTemplate = () => {
    const numSeries = Math.ceil((event.targets || 100) / targetsPerSeries);
    const headers = [
      'Codice Tiratore *',
      'Cognome *',
      'Nome *',
      'Email *',
      'Società',
      'Categoria *',
      'Qualifica',
      'PETT'
    ];
    for (let i = 1; i <= numSeries; i++) {
      headers.push(`S${i}`);
    }
    headers.push('S.Fin');
    headers.push('Shoot-Off');
    headers.push('Preferenza Classifica');

    const exampleRow: any = {
      'Codice Tiratore *': 'RSSMRA80A01H501Y',
      'Cognome *': 'Rossi',
      'Nome *': 'Mario',
      'Email *': 'mario.rossi@example.com',
      'Società': event.location || 'Società Esempio',
      'Categoria *': '2*',
      'Qualifica': 'Lady',
      'PETT': '1'
    };
    for (let i = 1; i <= numSeries; i++) {
      exampleRow[`S${i}`] = '22';
    }
    exampleRow['S.Fin'] = '';
    exampleRow['Shoot-Off'] = '';
    exampleRow['Preferenza Classifica'] = 'Categoria';

    const worksheet = XLSX.utils.json_to_sheet([exampleRow], { header: headers });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Template Risultati");
    
    XLSX.writeFile(workbook, `Template_Risultati_${event.name.replace(/\s+/g, '_')}.xlsx`);
    triggerToast("Template scaricato con successo!", "success");
  };

  const handleDownloadTeamExcelTemplate = () => {
    const numSeries = Math.ceil((event.targets || 100) / targetsPerSeries);
    const headers = [
      'Squadra *',
      'Tipo Squadra',
      'Cognome *',
      'Nome *',
      'Codice Tiratore',
      'Società Tiratore',
      'Categoria',
      'Qualifica',
      'PETT'
    ];
    for (let i = 1; i <= numSeries; i++) {
      headers.push(`S${i}`);
    }
    headers.push('S.Fin');
    headers.push('Shoot-Off');

    const exampleRows: any[] = [
      {
        'Squadra *': 'Toscana',
        'Tipo Squadra': 'Regioni',
        'Cognome *': 'Rossi',
        'Nome *': 'Mario',
        'Codice Tiratore': 'RSSMRA80A01H501Y',
        'Società Tiratore': 'TAV Montecatini',
        'Categoria': '1*',
        'Qualifica': 'Senior',
        'PETT': '101'
      },
      {
        'Squadra *': 'Toscana',
        'Tipo Squadra': 'Regioni',
        'Cognome *': 'Bianchi',
        'Nome *': 'Luigi',
        'Codice Tiratore': 'BNCLGU75C12F205X',
        'Società Tiratore': 'TAV Pisa',
        'Categoria': '2*',
        'Qualifica': '',
        'PETT': '102'
      },
      {
        'Squadra *': 'Toscana',
        'Tipo Squadra': 'Regioni',
        'Cognome *': 'Verdi',
        'Nome *': 'Giuseppe',
        'Codice Tiratore': 'VRDGPP82E15G713Z',
        'Società Tiratore': 'TAV Firenze',
        'Categoria': 'E',
        'Qualifica': '',
        'PETT': '103'
      },
      {
        'Squadra *': 'Lombardia',
        'Tipo Squadra': 'Regioni',
        'Cognome *': 'Colombo',
        'Nome *': 'Paolo',
        'Codice Tiratore': 'CLMPLA78D20F205W',
        'Società Tiratore': 'TAV Bergamo',
        'Categoria': '1*',
        'Qualifica': '',
        'PETT': '201'
      },
      {
        'Squadra *': 'Lombardia',
        'Tipo Squadra': 'Regioni',
        'Cognome *': 'Ferrari',
        'Nome *': 'Andrea',
        'Codice Tiratore': 'FRRNDR85M10L219Y',
        'Società Tiratore': 'TAV Milano',
        'Categoria': '2*',
        'Qualifica': 'Veterani',
        'PETT': '202'
      },
      {
        'Squadra *': 'Lombardia',
        'Tipo Squadra': 'Regioni',
        'Cognome *': 'Brambilla',
        'Nome *': 'Marco',
        'Codice Tiratore': 'BRMMRC88A05F205K',
        'Società Tiratore': 'TAV Brescia',
        'Categoria': '2*',
        'Qualifica': '',
        'PETT': '203'
      }
    ];

    for (const r of exampleRows) {
      for (let i = 1; i <= numSeries; i++) {
        r[`S${i}`] = '23';
      }
      r['S.Fin'] = '';
      r['Shoot-Off'] = '';
    }

    const worksheet = XLSX.utils.json_to_sheet(exampleRows, { header: headers });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Classifica Squadre");

    XLSX.writeFile(workbook, `Template_Squadre_${event.name.replace(/\s+/g, '_')}.xlsx`);
    triggerToast("Modello Classifica Squadre scaricato con successo!", "success");
  };

  const handleExportCurrentResultsExcel = () => {
    const validResults = results.filter(r => !r.is_registered_only);
    if (!validResults || validResults.length === 0) {
      triggerToast("Nessun risultato registrato da esportare per questa gara.", "info");
      return;
    }
    const numSeries = Math.ceil((event.targets || 100) / targetsPerSeries);
    const headers = [
      'Codice Tiratore *',
      'Cognome *',
      'Nome *',
      'Email *',
      'Società',
      'Categoria *',
      'Qualifica',
      'PETT'
    ];
    for (let i = 1; i <= numSeries; i++) {
      headers.push(`S${i}`);
    }
    headers.push('S.Fin');
    headers.push('Shoot-Off');
    headers.push('Preferenza Classifica');

    const rows = validResults.map(r => {
      const u = users.find(user => user.id === r.user_id);
      const scores = Array.isArray(r.scores) ? r.scores : [];
      const rowData: any = {
        'Codice Tiratore *': r.shooter_code || u?.shooter_code || '',
        'Cognome *': r.surname || u?.surname || '',
        'Nome *': r.name || u?.name || '',
        'Email *': r.email || u?.email || '',
        'Società': r.society || u?.society || '',
        'Categoria *': r.category || u?.category || '',
        'Qualifica': r.qualification || u?.qualification || '',
        'PETT': r.bib_number || ''
      };
      for (let i = 1; i <= numSeries; i++) {
        rowData[`S${i}`] = scores[i - 1] !== undefined ? String(scores[i - 1]) : '';
      }
      rowData['S.Fin'] = scores[numSeries] !== undefined ? String(scores[numSeries]) : '';
      rowData['Shoot-Off'] = r.shoot_off !== null && r.shoot_off !== undefined ? String(r.shoot_off) : '';
      rowData['Preferenza Classifica'] = r.ranking_preference === 'qualifica' ? 'Qualifica' : 'Categoria';
      return rowData;
    });

    const worksheet = XLSX.utils.json_to_sheet(rows, { header: headers });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Risultati Gara");
    const cleanEventName = (event.name || 'Gara').replace(/[^a-zA-Z0-9_-]/g, '_');
    XLSX.writeFile(workbook, `Risultati_${cleanEventName}.xlsx`);
    triggerToast(`Esportati ${rows.length} risultati attuali in Excel con successo!`, "success");
  };

  const handleUploadPDFResults = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoading(true);
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const base64Data = (evt.target?.result as string).split(',')[1];
        const numSeries = Math.ceil((event.targets || 100) / targetsPerSeries);

        const res = await fetch('/api/admin/parse-pdf', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            pdfBase64: base64Data,
            numSeries,
            targetsPerSeries,
          })
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || "Errore durante l'analisi del PDF.");
        }

        const parsedRaw = await res.json();
        if (!Array.isArray(parsedRaw)) {
          throw new Error("Il server non ha restituito un array di tiratori.");
        }
        
        const parsed: any[] = parsedRaw
          .sort((a, b) => (a.rank || 0) - (b.rank || 0))
          .map((raw: any, index: number) => {
            const finalShooterCode = (raw.shooterCode || '').trim().toUpperCase();
            const rawSurname = (raw.surname || '').trim();
            const rawName = (raw.name || '').trim();
            const rawEmail = (raw.email || '').trim();
            const rawSociety = (raw.society || '').trim();
            const rawCategory = (raw.category || '').trim();
            const rawQualification = (raw.qualification || '').trim();
            const bibNumber = raw.bibNumber || '';
            const awarded = !!raw.awarded;
            
            const rankingPreference: 'categoria' | 'qualifica' = (raw.rankingPreference || '').toString().toLowerCase().trim() === 'qualifica' ? 'qualifica' : 'categoria';

            const scores: number[] = Array.isArray(raw.scores) ? raw.scores.map((s: any) => parseInt(s) || 0) : [];
            // only pad if scores array is empty
            if (scores.length === 0) {
              while (scores.length < numSeries) scores.push(0);
            }

            const shootOffRaw = raw.shootOff !== undefined && raw.shootOff !== null
              ? raw.shootOff
              : (raw.shoot_off !== undefined && raw.shoot_off !== null ? raw.shoot_off : null);
            const shootOff = shootOffRaw !== null ? (parseInt(shootOffRaw) || 0) : null;

            let userId: number | undefined;
            let userFound = false;
            let foundUser: any = null;
            let homonymCandidates: any[] = [];
            let needsHomonymReview = false;

            if (finalShooterCode) {
              const cleanCode = normalizeCodeToken(finalShooterCode);
              foundUser = users.find(u => normalizeCodeToken(u.shooter_code || u.shooterCode) === cleanCode);
              if (foundUser) {
                userId = foundUser.id;
                userFound = true;
              }
            }

            if (!userFound && rawSurname && rawName) {
              homonymCandidates = findHomonymCandidates(rawSurname, rawName, users, rawSociety);
              if (homonymCandidates.length > 0) {
                needsHomonymReview = true;
              }
            }

            // Resolve final values using found user or raw parsed values
            const resolvedShooterCode = finalShooterCode || (foundUser ? foundUser.shooter_code : '');
            const surname = rawSurname || (foundUser ? foundUser.surname : '');
            const name = rawName || (foundUser ? foundUser.name : '');
            const email = rawEmail || (foundUser ? foundUser.email : '');
            const society = rawSociety || (foundUser ? foundUser.society : '') || '';
            
            const catFromDiscipline = getCategoryForDiscipline(foundUser, event.discipline as Discipline);
            const category = foundUser?.is_cacciatore
              ? 'Cacciatore'
              : foundUser?.is_amatore
                ? 'Amatore'
                : catFromDiscipline
                  ? normalizeCategory(catFromDiscipline)
                  : (rawCategory ? normalizeCategory(rawCategory) : 'N/D');
            const qualification = normalizeQualification(rawQualification || (foundUser ? foundUser.qualification : ''));

            const errors: string[] = [];
            
            if (!resolvedShooterCode && !userFound && !needsHomonymReview) {
              errors.push("Codice Tiratore mancante");
            } else if (resolvedShooterCode && resolvedShooterCode.length < 5) {
              errors.push("Codice Tiratore troppo corto");
            }

            if (!surname) errors.push("Cognome mancante");
            if (!name) errors.push("Nome mancante");

            scores.forEach((s, sI) => {
              if (s < 0 || s > maxSeriesScore) {
                const sName = sI >= numSeries ? 'S.FIN' : `S${sI+1}`;
                errors.push(`Punteggio ${sName} (${s}) non valido (deve essere tra 0 e ${maxSeriesScore})`);
              }
            });

            if (needsHomonymReview) {
              errors.push(formatHomonymWarning(homonymCandidates, finalShooterCode));
            } else if (!userFound) {
              errors.push("Tiratore non registrato a portale (ricerca fallita per Codice e per Nome + Cognome)");
            }

            if (userFound) {
              const hasExisting = results.some(r => r.user_id === userId && !r.is_registered_only);
              if (hasExisting) {
                const existingResult = results.find(r => r.user_id === userId && !r.is_registered_only);
                if (existingResult) {
                  const existingScoresString = Array.isArray(existingResult.scores) ? existingResult.scores.join(',') : '';
                  const currentScoresString = scores.join(',');
                  if (existingScoresString !== currentScoresString) {
                    errors.push(`Variazione: Punteggio esistente nel database è diverso (${existingScoresString.replace(/,/g, '/')}) rispetto all'importato (${currentScoresString.replace(/,/g, '/')}). Se salvato, aggiornerà il database.`);
                  } else {
                    errors.push("ATTENZIONE: Risultato già registrato nel database per questo tiratore (verrà sovrascritto)");
                  }
                }
              }
            }

            return {
              _rowId: `pdf_row_${index}_${resolvedShooterCode || `${surname}_${name}`}`,
              index,
              rawShooterCode: finalShooterCode,
              shooterCode: resolvedShooterCode ? resolvedShooterCode.toUpperCase() : '',
              surname,
              name,
              email,
              society,
              category,
              qualification,
              bibNumber,
              scores,
              shootOff,
              rankingPreference,
              awarded,
              errors,
              userFound,
              userId,
              homonymCandidates,
              needsHomonymReview,
              homonymResolution: needsHomonymReview ? 'pending' : null,
              saveAction: needsHomonymReview ? 'review' : (userFound ? 'insert' : 'auto_register'),
              isValid: errors.filter(e => !isNonBlockingMessage(e)).length === 0
            };
          });

        setParsedRows(parsed);
        
        // Aggregate awards
        const newPrizeSettings = [...prizeSettings];
        let awardsAdded = 0;
        parsed.forEach(row => {
            if (row.awarded) {
                const type = (row.rankingPreference || '').toString().toLowerCase().trim() === 'qualifica' ? 'qualifica' : 'categoria';
                const name = type === 'qualifica' ? row.qualification : row.category;
                
                if (!name) {
                    console.warn("Skipping award due to missing name for type:", type, row);
                    return;
                }
                
                const existingSetting = newPrizeSettings.find(s => s.type === type && s.name === name);
                if (existingSetting) {
                    existingSetting.count = (existingSetting.count || 0) + 1;
                } else {
                    newPrizeSettings.push({ type: type as any, name, count: 1 });
                }
                awardsAdded++;
            }
        });
        if (awardsAdded > 0) {
            setPrizeSettings(newPrizeSettings);
            triggerToast(`File PDF analizzato: ${parsed.length} tiratori estratti e ${awardsAdded} premi assegnati. Controlla la tabella di convalida e la configurazione premi.`, "success");
        } else {
            triggerToast(`File PDF analizzato: ${parsed.length} tiratori estratti. Controlla la tabella di convalida.`, "success");
        }
      } catch (err: any) {
        setImportErrorDetail(err.message || "Errore di analisi del file PDF.");
        triggerToast(`Errore durante l'analisi del file PDF: ${err.message}`, "error");
      } finally {
        setLoading(false);
        e.target.value = '';
      }
    };
    reader.onerror = () => {
      triggerToast("Errore di caricamento del file PDF.", "error");
      setLoading(false);
    };
    reader.readAsDataURL(file);
  };

  // Helper to recalculate worksheet['!ref'] to encompass all cell keys (fixes SheetJS dropping appended rows)
  const fixWorksheetRange = (worksheet: any) => {
    if (!worksheet) return;
    let minRow = Infinity, maxRow = -1;
    let minCol = Infinity, maxCol = -1;

    // Check existing !ref
    if (worksheet['!ref']) {
      try {
        const r = XLSX.utils.decode_range(worksheet['!ref']);
        minRow = Math.min(minRow, r.s.r);
        minCol = Math.min(minCol, r.s.c);
        maxRow = Math.max(maxRow, r.e.r);
        maxCol = Math.max(maxCol, r.e.c);
      } catch {}
    }

    // Check !fullref
    if (worksheet['!fullref']) {
      try {
        const fr = XLSX.utils.decode_range(worksheet['!fullref']);
        minRow = Math.min(minRow, fr.s.r);
        minCol = Math.min(minCol, fr.s.c);
        maxRow = Math.max(maxRow, fr.e.r);
        maxCol = Math.max(maxCol, fr.e.c);
      } catch {}
    }

    // Dense array mode
    if (Array.isArray(worksheet)) {
      minRow = 0;
      maxRow = Math.max(maxRow, worksheet.length - 1);
      for (let r = 0; r < worksheet.length; r++) {
        if (Array.isArray(worksheet[r])) {
          maxCol = Math.max(maxCol, worksheet[r].length - 1);
        }
      }
    }

    // Scan all cell keys
    for (const key of Object.keys(worksheet)) {
      if (key.startsWith('!')) continue;
      const match = key.match(/^([A-Za-z]+)([0-9]+)$/);
      if (match) {
        const rowIdx = parseInt(match[2], 10) - 1;
        try {
          const cell = XLSX.utils.decode_cell(key);
          if (cell.r < minRow) minRow = cell.r;
          if (cell.r > maxRow) maxRow = cell.r;
          if (cell.c < minCol) minCol = cell.c;
          if (cell.c > maxCol) maxCol = cell.c;
        } catch {
          if (rowIdx < minRow) minRow = rowIdx;
          if (rowIdx > maxRow) maxRow = rowIdx;
        }
      }
    }

    if (maxRow >= 0 && maxCol >= 0) {
      worksheet['!ref'] = XLSX.utils.encode_range({
        s: { r: minRow === Infinity ? 0 : minRow, c: minCol === Infinity ? 0 : minCol },
        e: { r: maxRow, c: maxCol }
      });
    }
  };

  // Helper to detect which row contains the actual table headers
  const detectHeaderRowIndex = (worksheet: any): number => {
    const rawMatrix = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' }) as any[][];
    if (!rawMatrix || rawMatrix.length === 0) return 0;

    const headerKeywords = [
      'cognome', 'surname', 'lastname',
      'nome', 'name', 'firstname',
      'tiratore', 'atleta', 'nominativo',
      'codice', 'codicetiratore', 'cf', 'fiscalcode', 'tessera', 'fitav',
      'societa', 'club', 'team',
      'categoria', 'category', 'cat',
      'qualifica', 'qualification', 'qual',
      'pett', 'pettorale', 'bib',
      's1', 'serie 1', 'serie1'
    ];

    let bestIndex = 0;
    let maxMatches = 0;
    const scanLimit = Math.min(rawMatrix.length, 20);

    for (let i = 0; i < scanLimit; i++) {
      const row = rawMatrix[i];
      if (!Array.isArray(row)) continue;
      let matches = 0;
      for (const cell of row) {
        const cellStr = String(cell || '').toLowerCase().replace(/[\s*_.-]/g, '');
        if (!cellStr) continue;
        if (headerKeywords.some(kw => cellStr.includes(kw.replace(/[\s*_.-]/g, '')))) {
          matches++;
        }
      }
      if (matches > maxMatches) {
        maxMatches = matches;
        bestIndex = i;
      }
    }

    return maxMatches >= 2 ? bestIndex : 0;
  };

  const handleUploadExcelResults = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoading(true);
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target?.result as ArrayBuffer);
        let workbook: any = null;

        // Step 1: If it's a zip/PK buffer (standard .xlsx), strip <dimension .../> tags from sheet XMLs
        // This ensures SheetJS reads all rows without being artificially truncated by stale dimension bounds
        if (data[0] === 0x50 && data[1] === 0x4B) {
          try {
            const cfb = XLSX.CFB.read(data, { type: 'buffer' });
            let modified = false;
            if (cfb && cfb.FileIndex) {
              for (const f of cfb.FileIndex) {
                if (f.name && f.name.includes("sheet") && f.name.endsWith(".xml") && f.content) {
                  let xml = typeof f.content === 'string' ? f.content : new TextDecoder('utf-8').decode(f.content);
                  if (/<(?:\w+:)?dimension/i.test(xml)) {
                    xml = xml.replace(/<(?:\w+:)?dimension[^>]*\/>/gi, "");
                    const enc = new TextEncoder().encode(xml);
                    f.content = enc;
                    f.size = enc.length;
                    modified = true;
                  }
                }
              }
              if (modified) {
                workbook = (XLSX as any).parse_zip(cfb, {});
              }
            }
          } catch (cfbErr) {
            console.warn("CFB dimension strip fallback:", cfbErr);
          }
        }

        if (!workbook) {
          workbook = XLSX.read(data, { type: 'array' });
        }

        if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
          triggerToast("Il file Excel non contiene fogli.", "error");
          setLoading(false);
          return;
        }

        // Process all sheets in the workbook to ensure multi-sheet workbooks include all shooters
        const sheetSummaries: { name: string; count: number }[] = [];
        const combinedRawRows: any[] = [];

        for (const sName of workbook.SheetNames) {
          const ws = workbook.Sheets[sName];
          if (!ws) continue;
          fixWorksheetRange(ws);

          // Find absolute max row and col across all cell keys
          let maxRow = -1;
          let maxCol = -1;
          for (const key of Object.keys(ws)) {
            if (key.startsWith('!')) continue;
            try {
              const cell = XLSX.utils.decode_cell(key);
              if (cell.r > maxRow) maxRow = cell.r;
              if (cell.c > maxCol) maxCol = cell.c;
            } catch {}
          }

          if (maxRow >= 0 && maxCol >= 0) {
            ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxRow, c: maxCol } });
          }

          const hIdx = detectHeaderRowIndex(ws);

          // Primary object parsing with explicit range
          let rows = XLSX.utils.sheet_to_json(ws, { 
            range: { s: { r: hIdx, c: 0 }, e: { r: Math.max(maxRow, hIdx + 1), c: Math.max(maxCol, 20) } },
            defval: '' 
          });
          let validRows = rows.filter((r: any) => {
            if (!r || typeof r !== 'object') return false;
            return Object.values(r).some(v => v !== null && v !== undefined && String(v).trim() !== '');
          });

          // Fallback parsing via 2D array matrix with explicit range
          try {
            const rawMatrix = XLSX.utils.sheet_to_json(ws, { 
              header: 1, 
              range: { s: { r: hIdx, c: 0 }, e: { r: Math.max(maxRow, hIdx + 1), c: Math.max(maxCol, 20) } },
              defval: '' 
            }) as any[][];
            if (rawMatrix && rawMatrix.length > 1) {
              const headerRow = rawMatrix[0];
              const nonBlankRows = rawMatrix.slice(1).filter(r => 
                Array.isArray(r) && r.some(cell => cell !== null && cell !== undefined && String(cell).trim() !== '')
              );
              if (nonBlankRows.length > validRows.length) {
                validRows = nonBlankRows.map((rArr) => {
                  const obj: any = {};
                  headerRow.forEach((h: any, cIdx: number) => {
                    const hKey = h !== null && h !== undefined && String(h).trim() !== '' ? String(h).trim() : `__COL_${cIdx}`;
                    obj[hKey] = rArr[cIdx] !== undefined ? rArr[cIdx] : '';
                  });
                  return obj;
                });
              }
            }
          } catch {}

          // Direct cell scan for every row from hIdx + 1 to maxRow to guarantee 0 dropped rows
          if (maxRow > hIdx) {
            try {
              const headerMap: { [c: number]: string } = {};
              for (let c = 0; c <= Math.max(maxCol, 25); c++) {
                const cellKey = XLSX.utils.encode_cell({ r: hIdx, c });
                const cellVal = ws[cellKey] ? String(ws[cellKey].v || ws[cellKey].w || '').trim() : '';
                if (cellVal) headerMap[c] = cellVal;
              }

              const directRows: any[] = [];
              for (let r = hIdx + 1; r <= maxRow; r++) {
                let hasData = false;
                const rowObj: any = {};
                for (let c = 0; c <= Math.max(maxCol, 25); c++) {
                  const cellKey = XLSX.utils.encode_cell({ r, c });
                  const cellVal = ws[cellKey] ? (ws[cellKey].v !== undefined ? ws[cellKey].v : ws[cellKey].w) : '';
                  if (cellVal !== undefined && cellVal !== null && String(cellVal).trim() !== '') {
                    hasData = true;
                  }
                  const hName = headerMap[c] || `__COL_${c}`;
                  rowObj[hName] = cellVal !== undefined ? cellVal : '';
                }
                if (hasData) {
                  directRows.push(rowObj);
                }
              }

              if (directRows.length > validRows.length) {
                validRows = directRows;
              }
            } catch (scanErr) {
              console.warn("Direct cell scan fallback:", scanErr);
            }
          }

          if (validRows.length > 0) {
            sheetSummaries.push({ name: sName, count: validRows.length });
            for (const vr of validRows) {
              combinedRawRows.push({ ...(vr as any), _sheetSource: sName });
            }
          }
        }

        if (combinedRawRows.length === 0) {
          triggerToast("Il file Excel non contiene righe di dati valide.", "error");
          setLoading(false);
          return;
        }

        setAvailableSheets(sheetSummaries);
        setSelectedSheetFilter('all');
        setRowStatusFilter('all');

        const rawRows = combinedRawRows;
        const numSeries = Math.ceil((event.targets || 100) / targetsPerSeries);

        const finalSeriesKeys = [
          'sfin', 's.fin', 's.fin.', 's. fin', 's_fin', 's-fin', 
          'finale', 'final', 'sf', 's. finale', 'seriefinale', 'serie finale',
          `s${numSeries + 1}`, `serie${numSeries + 1}`
        ];

        const hasSFinInSheet = rawRows.some((raw: any) => {
          return Object.keys(raw).some(rk => {
            const cleanRK = rk.toLowerCase().replace(/[\s*_.-]/g, '');
            return finalSeriesKeys.some(k => k.replace(/[\s*_.-]/g, '') === cleanRK);
          });
        });

        const parsed: any[] = rawRows.map((raw: any, index: number) => {
          const getVal = (keys: string[]): string => {
            // Pass 1: exact match on normalized key name
            for (const k of keys) {
              const cleanK = k.toLowerCase().replace(/[\s*_.-]/g, '');
              const matchedKey = Object.keys(raw).find(rk => 
                rk.toLowerCase().replace(/[\s*_.-]/g, '') === cleanK
              );
              if (matchedKey && raw[matchedKey] !== undefined && raw[matchedKey] !== null) {
                const str = String(raw[matchedKey]).trim();
                if (str !== '') return str;
              }
            }
            // Pass 2: substring match on normalized key name (only for keys with > 2 chars to avoid s1 matching s10)
            for (const k of keys) {
              if (k.length <= 2) continue;
              const cleanK = k.toLowerCase().replace(/[\s*_.-]/g, '');
              const matchedKey = Object.keys(raw).find(rk => {
                const cleanRK = rk.toLowerCase().replace(/[\s*_.-]/g, '');
                return cleanRK.includes(cleanK) || cleanK.includes(cleanRK);
              });
              if (matchedKey && raw[matchedKey] !== undefined && raw[matchedKey] !== null) {
                const str = String(raw[matchedKey]).trim();
                if (str !== '') return str;
              }
            }
            return '';
          };

          const shooterCode = getVal([
            'codicetiratore', 'codice', 'cf', 'fiscalcode', 'tessera', 'fitav', 'cod',
            'codicefitav', 'tesserafitav', 'matricola', 'id', 'shootercode', 'shooter_code'
          ]);

          let rawSurname = getVal(['cognome', 'surname', 'lastname', 'cognomi']);
          let rawName = getVal(['nome', 'name', 'firstname', 'nomi']);
          const rawFullName = getVal([
            'tiratore', 'tiratori', 'atleta', 'atleti', 'nominativo', 'nominativi',
            'cognomenome', 'nomecognome', 'cognomeenome', 'nomeecognome',
            'partecipante', 'partecipanti', 'concorrente', 'concorrenti',
            'fullname', 'full_name'
          ]);

          if ((!rawSurname || !rawName) && rawFullName) {
            const parts = rawFullName.trim().split(/\s+/);
            if (parts.length >= 2) {
              if (!rawSurname) rawSurname = parts[0];
              if (!rawName) rawName = parts.slice(1).join(' ');
            } else if (parts.length === 1) {
              if (!rawSurname) rawSurname = parts[0];
            }
          }

          // Fallback: if surname and name are still empty, scan any column containing letters
          if (!rawSurname && !rawName) {
            for (const [colKey, colVal] of Object.entries(raw)) {
              if (colKey.startsWith('_') || colKey.startsWith('!')) continue;
              const strVal = String(colVal || '').trim();
              if (!strVal || /^\d+$/.test(strVal)) continue;
              if (/[a-zA-Z]{3,}/.test(strVal) && strVal.length > 2 && strVal.length < 60) {
                const parts = strVal.split(/\s+/);
                if (parts.length >= 2) {
                  rawSurname = parts[0];
                  rawName = parts.slice(1).join(' ');
                  break;
                } else if (parts.length === 1) {
                  rawSurname = parts[0];
                  rawName = 'Tiratore';
                  break;
                }
              }
            }
          }

          const rawEmail = getVal(['email', 'mail', 'indirizzoemail']);
          const rawSociety = getVal(['societa', 'club', 'team', 'tav', 'societatav', 'campo']);
          const rawCategory = getVal(['categoria', 'category', 'class', 'cat', 'classe']);
          const rawQualification = getVal(['qualifica', 'qualification', 'qual']);
          const bibNumber = getVal(['pett', 'pettorale', 'bib', 'dorsale', 'numero', 'num', 'n']);
          const rawDisciplineCategories = getVal(['disciplinecategories', 'discipline_categories', 'discipline_category', 'discipline', 'specialita']);
          
          const rawPref = getVal(['preferenza', 'preferenzaclassifica', 'rankingpreference', 'preferenza_classifica']);
          const rankingPreference: 'categoria' | 'qualifica' = (rawPref.toLowerCase().includes('qual') || rawPref.toLowerCase() === 'qualifica') ? 'qualifica' : 'categoria';

          const scores: number[] = [];
          for (let sIdx = 1; sIdx <= numSeries; sIdx++) {
            const val = getVal([
              `s${sIdx}`,
              `s.${sIdx}`,
              `s_${sIdx}`,
              `serie${sIdx}`,
              `serie_${sIdx}`,
              `serie ${sIdx}`,
              `round${sIdx}`,
              `round_${sIdx}`,
              `round ${sIdx}`,
              `manche${sIdx}`,
              `batteria${sIdx}`
            ]);
            const scoreNum = parseInt(val);
            scores.push(isNaN(scoreNum) ? 0 : scoreNum);
          }

          const finalVal = getVal(finalSeriesKeys);
          if (finalVal !== '') {
            const sFinNum = parseInt(finalVal);
            scores.push(isNaN(sFinNum) ? 0 : sFinNum);
          } else if (hasSFinInSheet) {
            scores.push(0);
          } else {
            let extraIdx = numSeries + 1;
            while (true) {
              const extraVal = getVal([
                `s${extraIdx}`,
                `s.${extraIdx}`,
                `serie${extraIdx}`,
                `serie ${extraIdx}`,
                `round${extraIdx}`
              ]);
              if (extraVal !== '') {
                const scoreNum = parseInt(extraVal);
                scores.push(isNaN(scoreNum) ? 0 : scoreNum);
                extraIdx++;
              } else {
                break;
              }
            }
          }

          // Trim trailing zeros if the corresponding Excel column was empty
          while (scores.length > 1 && scores[scores.length - 1] === 0) {
            const sIdx = scores.length;
            const val = getVal([`s${sIdx}`, `serie${sIdx}`, `serie ${sIdx}`]);
            if (val === '') {
              scores.pop();
            } else {
              break;
            }
          }

          const shootOffVal = getVal(['shootoff', 'shoot-off', 'shoot_off', 'spareggio', 'barrage', 'so', 'shoff', 's-o', 'spar']);
          const shootOff = shootOffVal !== '' ? (parseInt(shootOffVal) || 0) : null;

          let userId: number | undefined;
          let userFound = false;
          let foundUser: any = null;
          let homonymCandidates: any[] = [];
          let needsHomonymReview = false;

          if (shooterCode) {
            const cleanCode = normalizeCodeToken(shooterCode);
            foundUser = users.find(u => normalizeCodeToken(u.shooter_code || u.shooterCode) === cleanCode);
            if (foundUser) {
              userId = foundUser.id;
              userFound = true;
            }
          }

          if (!userFound && rawSurname && rawName) {
            homonymCandidates = findHomonymCandidates(rawSurname, rawName, users, rawSociety);
            if (homonymCandidates.length > 0) {
              needsHomonymReview = true;
            }
          }

          // Resolve values based on existing user or raw values from Excel
          let finalShooterCode = shooterCode || (foundUser ? (foundUser.shooter_code || foundUser.shooterCode || '') : '');
          const surname = (rawSurname || (foundUser ? (foundUser.surname || foundUser.cognome || '') : '')).toUpperCase().trim();
          const name = (rawName || (foundUser ? (foundUser.name || foundUser.nome || '') : '')).toUpperCase().trim();
          let email = rawEmail || (foundUser ? foundUser.email : '');

          if (!finalShooterCode && !userFound && !needsHomonymReview) {
            const randSuffix = Math.round(100000 + Math.random() * 900000);
            finalShooterCode = `CT-${randSuffix}`;
          }

          if (!email && finalShooterCode) {
            email = makeFitavPlaceholderEmail(finalShooterCode);
          }

          const society = (rawSociety || (foundUser ? foundUser.society : '') || '').toUpperCase().trim();
          const catFromDiscipline = getCategoryForDiscipline(foundUser, event.discipline as Discipline);
          const category = foundUser?.is_cacciatore
            ? 'Cacciatore'
            : foundUser?.is_amatore
              ? 'Amatore'
              : catFromDiscipline
                ? normalizeCategory(catFromDiscipline)
                : (rawCategory ? normalizeCategory(rawCategory) : 'N/D');
          const qualification = normalizeQualification(rawQualification || (foundUser ? foundUser.qualification : ''));

          const errors: string[] = [];

          if (!surname) errors.push("Cognome mancante");
          if (!name) errors.push("Nome mancante");

          scores.forEach((s, sI) => {
            if (s < 0 || s > maxSeriesScore) {
              const sName = sI >= numSeries ? 'S.FIN' : `S${sI+1}`;
              errors.push(`Punteggio ${sName} (${s}) non valido (deve essere tra 0 e ${maxSeriesScore})`);
            }
          });

          let isIdentical = false;
          let isModified = false;
          let saveAction: 'skip' | 'update' | 'insert' | 'auto_register' | 'review' = 'insert';

          if (userFound && userId) {
            const existingResult = results.find(r => r.user_id === userId && !r.is_registered_only);
            if (existingResult) {
              const existingScores: number[] = Array.isArray(existingResult.scores) ? existingResult.scores.map((s: any) => Number(s) || 0) : [];
              const importedScores: number[] = scores.map(s => Number(s) || 0);

              const scoresMatch = existingScores.length === importedScores.length &&
                existingScores.every((val, idx) => val === importedScores[idx]);

              const existingShootOff = (existingResult.shoot_off !== null && existingResult.shoot_off !== undefined) ? Number(existingResult.shoot_off) : 0;
              const importedShootOff = (shootOff !== null && shootOff !== undefined) ? Number(shootOff) : 0;
              const shootOffMatch = existingShootOff === importedShootOff;

              if (scoresMatch && shootOffMatch) {
                isIdentical = true;
                saveAction = 'skip';
              } else {
                isModified = true;
                saveAction = 'update';
                const existingScoresString = existingScores.join('/');
                const currentScoresString = importedScores.join('/');
                errors.push(`Variazione: Punteggio esistente (${existingScoresString}) diverso da Excel (${currentScoresString}). Verrà aggiornato.`);
              }
            } else {
              saveAction = 'insert';
            }
          } else if (needsHomonymReview) {
            saveAction = 'review';
            errors.push(formatHomonymWarning(homonymCandidates, shooterCode));
          } else {
            saveAction = 'auto_register';
            errors.push("INFO: Tiratore non ancora registrato a portale. Verrà creato automaticamente al salvataggio.");
          }

          const rowId = `row_${index}_${finalShooterCode || `${surname}_${name}`}`;

          return {
            _rowId: rowId,
            index,
            rawShooterCode: shooterCode ? shooterCode.toUpperCase().trim() : '',
            shooterCode: finalShooterCode ? finalShooterCode.toUpperCase() : '',
            surname,
            name,
            email,
            society,
            category,
            qualification,
            disciplineCategories: rawDisciplineCategories || (foundUser ? foundUser.discipline_categories : ''),
            bibNumber,
            scores,
            shootOff,
            rankingPreference,
            errors,
            userFound,
            userId,
            homonymCandidates,
            needsHomonymReview,
            homonymResolution: needsHomonymReview ? 'pending' : null,
            isIdentical,
            isModified,
            saveAction,
            _sheetSource: raw._sheetSource || '',
            isValid: errors.filter(e => !isNonBlockingMessage(e)).length === 0
          };
        });

        setParsedRows(parsed);
        const sheetMsg = sheetSummaries.length > 1
          ? ` (${sheetSummaries.length} fogli: ${sheetSummaries.map(s => `${s.name}: ${s.count}`).join(', ')})`
          : (sheetSummaries.length === 1 ? ` (foglio "${sheetSummaries[0].name}")` : '');

        const identicalCount = parsed.filter(p => p.isIdentical).length;
        const reviewCount = parsed.filter(p => p.needsHomonymReview).length;
        const unregisteredCount = parsed.filter(p => !p.needsHomonymReview && (!p.userFound || p.saveAction === 'auto_register')).length;
        const toSaveCount = parsed.filter(p => !p.isIdentical && !p.needsHomonymReview).length;

        triggerToast(
          `Excel analizzato: ${parsed.length} tiratori rilevati${sheetMsg}. ${toSaveCount} pronti (${unregisteredCount} nuovi), ${reviewCount > 0 ? `${reviewCount} omonimie da verificare, ` : ''}${identicalCount} identici (saltati).`,
          reviewCount > 0 ? "info" : "success"
        );
      } catch (err: any) {
        setImportErrorDetail(err.message || "Errore di analisi del file Excel.");
        triggerToast(`Errore durante l'analisi del file Excel: ${err.message}`, "error");
      } finally {
        setLoading(false);
        e.target.value = '';
      }
    };
    reader.onerror = () => {
      triggerToast("Errore di caricamento del file Excel.", "error");
      setLoading(false);
    };
    reader.readAsArrayBuffer(file);
  };

  const handleUploadExcelTeamResults = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoading(true);
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target?.result as ArrayBuffer);
        let workbook: any = null;

        if (data[0] === 0x50 && data[1] === 0x4B) {
          try {
            const cfb = XLSX.CFB.read(data, { type: 'buffer' });
            let modified = false;
            if (cfb && cfb.FileIndex) {
              for (const f of cfb.FileIndex) {
                if (f.name && f.name.includes("sheet") && f.name.endsWith(".xml") && f.content) {
                  let xml = typeof f.content === 'string' ? f.content : new TextDecoder('utf-8').decode(f.content);
                  if (/<(?:\w+:)?dimension/i.test(xml)) {
                    xml = xml.replace(/<(?:\w+:)?dimension[^>]*\/>/gi, "");
                    const enc = new TextEncoder().encode(xml);
                    f.content = enc;
                    f.size = enc.length;
                    modified = true;
                  }
                }
              }
              if (modified) {
                workbook = (XLSX as any).parse_zip(cfb, {});
              }
            }
          } catch (cfbErr) {
            console.warn("CFB dimension strip fallback:", cfbErr);
          }
        }

        if (!workbook) {
          workbook = XLSX.read(data, { type: 'array' });
        }

        if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
          triggerToast("Il file Excel non contiene fogli.", "error");
          setLoading(false);
          return;
        }

        const combinedRawRows: any[] = [];
        const sheetSummaries: { name: string; count: number }[] = [];

        for (const sName of workbook.SheetNames) {
          const ws = workbook.Sheets[sName];
          if (!ws) continue;
          fixWorksheetRange(ws);

          let maxRow = -1;
          let maxCol = -1;
          for (const key of Object.keys(ws)) {
            if (key.startsWith('!')) continue;
            try {
              const cell = XLSX.utils.decode_cell(key);
              if (cell.r > maxRow) maxRow = cell.r;
              if (cell.c > maxCol) maxCol = cell.c;
            } catch {}
          }

          if (maxRow >= 0 && maxCol >= 0) {
            ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxRow, c: maxCol } });
          }

          const hIdx = detectHeaderRowIndex(ws);
          let rows = XLSX.utils.sheet_to_json(ws, { 
            range: hIdx, 
            defval: '',
            blankrows: false 
          }) as any[];

          let validRows = rows.filter(r => Object.values(r).some(val => val !== '' && val !== null && val !== undefined));

          if (validRows.length > 0) {
            sheetSummaries.push({ name: sName, count: validRows.length });
            for (const vr of validRows) {
              combinedRawRows.push({ ...(vr as any), _sheetSource: sName });
            }
          }
        }

        if (combinedRawRows.length === 0) {
          triggerToast("Il file Excel non contiene righe valide per le squadre.", "error");
          setLoading(false);
          return;
        }

        const numSeries = Math.ceil((event.targets || 100) / targetsPerSeries);
        const finalSeriesKeys = [
          'sfin', 's.fin', 's.fin.', 's. fin', 's_fin', 's-fin', 
          'finale', 'final', 'sf', 's. finale', 'seriefinale', 'serie finale',
          `s${numSeries + 1}`, `serie${numSeries + 1}`
        ];

        let lastTeamName = '';
        let lastTeamType = 'Regioni';
        const teamGroupsMap = new Map<string, {
          teamName: string;
          teamType: string;
          shooters: any[];
        }>();

        combinedRawRows.forEach((raw: any, index: number) => {
          const getVal = (keys: string[]): string => {
            for (const k of keys) {
              const cleanK = k.toLowerCase().replace(/[\s*_.-]/g, '');
              const matchedKey = Object.keys(raw).find(rk => 
                rk.toLowerCase().replace(/[\s*_.-]/g, '') === cleanK
              );
              if (matchedKey && raw[matchedKey] !== undefined && raw[matchedKey] !== null) {
                const str = String(raw[matchedKey]).trim();
                if (str !== '') return str;
              }
            }
            for (const k of keys) {
              if (k.length <= 2) continue;
              const cleanK = k.toLowerCase().replace(/[\s*_.-]/g, '');
              const matchedKey = Object.keys(raw).find(rk => {
                const cleanRK = rk.toLowerCase().replace(/[\s*_.-]/g, '');
                return cleanRK.includes(cleanK) || cleanK.includes(cleanRK);
              });
              if (matchedKey && raw[matchedKey] !== undefined && raw[matchedKey] !== null) {
                const str = String(raw[matchedKey]).trim();
                if (str !== '') return str;
              }
            }
            return '';
          };

          let rawTeamName = getVal(['squadra', 'team', 'nomessquadra', 'nomesquadra', 'teamname', 'regione', 'societa_squadra']);
          let rawTeamType = getVal(['tiposquadra', 'tipo_squadra', 'categoria_squadra', 'settore', 'gruppo']);

          if (rawTeamName) {
            lastTeamName = rawTeamName;
            if (rawTeamType) lastTeamType = rawTeamType;
          } else if (lastTeamName) {
            rawTeamName = lastTeamName;
            rawTeamType = lastTeamType;
          } else {
            rawTeamName = 'Squadra Senza Nome';
          }

          const shooterCode = getVal([
            'codicetiratore', 'codice', 'cf', 'fiscalcode', 'tessera', 'fitav', 'cod',
            'codicefitav', 'tesserafitav', 'matricola', 'id', 'shootercode', 'shooter_code'
          ]);

          let rawSurname = getVal(['cognome', 'surname', 'lastname', 'cognomi']);
          let rawName = getVal(['nome', 'name', 'firstname', 'nomi']);
          const rawFullName = getVal([
            'tiratore', 'tiratori', 'atleta', 'atleti', 'nominativo', 'nominativi',
            'cognomenome', 'nomecognome', 'cognomeenome', 'nomeecognome',
            'fullname', 'full_name'
          ]);

          if ((!rawSurname || !rawName) && rawFullName) {
            const parts = rawFullName.trim().split(/\s+/);
            if (parts.length >= 2) {
              if (!rawSurname) rawSurname = parts[0];
              if (!rawName) rawName = parts.slice(1).join(' ');
            } else if (parts.length === 1) {
              if (!rawSurname) rawSurname = parts[0];
            }
          }

          if (!rawSurname && !rawName) {
            for (const [colKey, colVal] of Object.entries(raw)) {
              if (colKey.startsWith('_') || colKey.startsWith('!')) continue;
              const strVal = String(colVal || '').trim();
              if (!strVal || /^\d+$/.test(strVal)) continue;
              if (/[a-zA-Z]{3,}/.test(strVal) && strVal.length > 2 && strVal.length < 60) {
                const parts = strVal.split(/\s+/);
                if (parts.length >= 2) {
                  rawSurname = parts[0];
                  rawName = parts.slice(1).join(' ');
                  break;
                } else if (parts.length === 1) {
                  rawSurname = parts[0];
                  rawName = 'Tiratore';
                  break;
                }
              }
            }
          }

          const rawEmail = getVal(['email', 'mail', 'indirizzoemail']);
          const rawShooterSociety = getVal(['societatiratore', 'societa_tiratore', 'societa', 'club', 'tav', 'campo']);
          const rawCategory = getVal(['categoria', 'category', 'class', 'cat', 'classe']);
          const rawQualification = getVal(['qualifica', 'qualification', 'qual']);
          const bibNumber = getVal(['pett', 'pettorale', 'bib', 'dorsale', 'numero', 'num', 'n']);

          const scores: number[] = [];
          for (let sIdx = 1; sIdx <= numSeries; sIdx++) {
            const val = getVal([
              `s${sIdx}`, `s.${sIdx}`, `s_${sIdx}`, `serie${sIdx}`, `serie_${sIdx}`, `serie ${sIdx}`
            ]);
            const scoreNum = parseInt(val);
            scores.push(isNaN(scoreNum) ? 0 : scoreNum);
          }

          const finalVal = getVal(finalSeriesKeys);
          if (finalVal !== '') {
            const sFinNum = parseInt(finalVal);
            scores.push(isNaN(sFinNum) ? 0 : sFinNum);
          }

          while (scores.length > 1 && scores[scores.length - 1] === 0) {
            const sIdx = scores.length;
            const val = getVal([`s${sIdx}`, `serie${sIdx}`, `serie ${sIdx}`]);
            if (val === '') {
              scores.pop();
            } else {
              break;
            }
          }

          const shootOffVal = getVal(['shootoff', 'shoot-off', 'shoot_off', 'spareggio', 'barrage', 'so', 'shoff', 's-o', 'spar']);
          const shootOff = shootOffVal !== '' ? (parseInt(shootOffVal) || 0) : null;

          let userId: number | undefined;
          let userFound = false;
          let foundUser: any = null;
          let homonymCandidates: any[] = [];
          let needsHomonymReview = false;

          if (shooterCode) {
            const cleanCode = normalizeCodeToken(shooterCode);
            foundUser = users.find(u => normalizeCodeToken(u.shooter_code || u.shooterCode) === cleanCode);
            if (foundUser) {
              userId = foundUser.id;
              userFound = true;
            }
          }

          if (!userFound && rawSurname && rawName) {
            homonymCandidates = findHomonymCandidates(rawSurname, rawName, users, rawShooterSociety);
            if (homonymCandidates.length > 0) {
              needsHomonymReview = true;
            }
          }

          let finalShooterCode = shooterCode || (foundUser ? (foundUser.shooter_code || foundUser.shooterCode || '') : '');
          const surname = (rawSurname || (foundUser ? (foundUser.surname || foundUser.cognome || '') : '')).toUpperCase().trim();
          const name = (rawName || (foundUser ? (foundUser.name || foundUser.nome || '') : '')).toUpperCase().trim();
          let email = rawEmail || (foundUser ? foundUser.email : '');

          if (!finalShooterCode && !userFound && !needsHomonymReview) {
            const randSuffix = Math.round(100000 + Math.random() * 900000);
            finalShooterCode = `CT-${randSuffix}`;
          }

          if (!email && finalShooterCode) {
            email = makeFitavPlaceholderEmail(finalShooterCode);
          }

          const shooterSociety = (rawShooterSociety || (foundUser ? foundUser.society : '') || '').toUpperCase().trim();
          const catFromDiscipline = getCategoryForDiscipline(foundUser, event.discipline as Discipline);
          const category = foundUser?.is_cacciatore
            ? 'Cacciatore'
            : foundUser?.is_amatore
              ? 'Amatore'
              : catFromDiscipline
                ? normalizeCategory(catFromDiscipline)
                : (rawCategory ? normalizeCategory(rawCategory) : 'N/D');
          const qualification = normalizeQualification(rawQualification || (foundUser ? foundUser.qualification : ''));

          const shooterObj = {
            index,
            rawShooterCode: shooterCode ? shooterCode.toUpperCase().trim() : '',
            shooterCode: finalShooterCode,
            surname,
            name,
            email,
            society: shooterSociety,
            category,
            qualification,
            bibNumber,
            scores,
            shootOff,
            userFound,
            userId,
            homonymCandidates,
            needsHomonymReview,
            homonymResolution: needsHomonymReview ? 'pending' : null,
            teamName: rawTeamName,
            teamType: rawTeamType || 'Regioni'
          };

          const groupKey = rawTeamName.toUpperCase().trim();
          if (!teamGroupsMap.has(groupKey)) {
            teamGroupsMap.set(groupKey, {
              teamName: rawTeamName,
              teamType: rawTeamType || 'Regioni',
              shooters: []
            });
          }
          teamGroupsMap.get(groupKey)!.shooters.push(shooterObj);
        });

        const groupsArray = Array.from(teamGroupsMap.values());
        setParsedTeamGroups(groupsArray);

        // Also prepare parsedRows for results preview
        const flattenedRows: any[] = [];
        groupsArray.forEach(grp => {
          grp.shooters.forEach(s => {
            const totalScore = s.scores.reduce((a: number, b: number) => a + b, 0);
            const rowErrors = s.needsHomonymReview ? [formatHomonymWarning(s.homonymCandidates || [], s.rawShooterCode)] : [];
            flattenedRows.push({
              ...s,
              totalScore,
              rankingPreference: 'categoria',
              errors: rowErrors,
              isIdentical: false,
              isModified: false,
              saveAction: s.needsHomonymReview ? 'review' : (s.userFound ? 'insert' : 'auto_register'),
              _rowId: `team_row_${s.index}_${s.shooterCode || s.surname}`,
              isValid: true
            });
          });
        });

        setParsedRows(flattenedRows);
        setAvailableSheets(sheetSummaries);
        setSelectedSheetFilter('all');
        setRowStatusFilter('all');

        triggerToast(`Excel Squadre analizzato: ${groupsArray.length} squadre rilevate per un totale di ${flattenedRows.length} tiratori. Rivedi l'anteprima e clicca su "Salva Squadre e Risultati"!`, "success");
      } catch (err: any) {
        setImportErrorDetail(err.message || "Errore di analisi del file Excel Squadre.");
        triggerToast(`Errore durante l'analisi del file Excel Squadre: ${err.message}`, "error");
      } finally {
        setLoading(false);
        e.target.value = '';
      }
    };
    reader.onerror = () => {
      triggerToast("Errore di caricamento del file Excel.", "error");
      setLoading(false);
    };
    reader.readAsArrayBuffer(file);
  };

  const handleSaveAllExcelTeamResults = async () => {
    if (parsedTeamGroups.length === 0 && parsedRows.length === 0) {
      triggerToast("Nessun dato di squadra da salvare.", "info");
      return;
    }

    setSaving(true);
    try {
      // Step 1: Ensure team ranking is enabled on the event
      if (!hasTeamRanking) {
        setHasTeamRanking(true);
        await fetch(`/api/events/${event.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ has_team_ranking: true })
        });
      }

      const pendingReview = parsedRows.filter(r => !r.isManuallySkipped && r.needsHomonymReview);
      if (pendingReview.length > 0) {
        triggerToast(`Verifica prima le ${pendingReview.length} omonimie rilevate (associa, crea o salta).`, "info");
        setRowStatusFilter('review');
        setSaving(false);
        return;
      }

      // Step 2: Auto-register any shooters who don't have a userId yet (excluding skipped)
      const unregisteredRows = parsedRows.filter(r => !r.isManuallySkipped && (!r.userId || r.saveAction === 'auto_register'));
      if (unregisteredRows.length > 0) {
        const shootersToRegister = unregisteredRows.map(r => ({
          name: r.name,
          surname: r.surname,
          shooter_code: r.shooterCode,
          society: r.society || '',
          category: r.category || '2*',
          qualification: r.qualification || '',
          email: r.email,
          discipline_categories: r.disciplineCategories || '',
          skip_name_match: Boolean(r.skipNameMatch)
        }));

        const regRes = await fetch('/api/admin/users/auto-register-shooters', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ shooters: shootersToRegister })
        });

        if (regRes.ok) {
          const regData = await regRes.json();
          if (regData.registered && Array.isArray(regData.registered)) {
            const registeredMap = new Map<string, any>();
            regData.registered.forEach((u: any) => {
              if (u.shooter_code) registeredMap.set(u.shooter_code.toUpperCase().trim(), u);
              if (u.name && u.surname) registeredMap.set(`${u.name.toUpperCase().trim()}_${u.surname.toUpperCase().trim()}`, u);
            });

            for (const r of parsedRows) {
              if (!r.userId) {
                const codeKey = (r.shooterCode || '').toUpperCase().trim();
                const nameKey = `${(r.name || '').toUpperCase().trim()}_${(r.surname || '').toUpperCase().trim()}`;
                const matched = registeredMap.get(codeKey) || registeredMap.get(nameKey);
                if (matched && matched.id) {
                  r.userId = matched.id;
                  r.userFound = true;
                }
              }
            }

            for (const grp of parsedTeamGroups) {
              for (const s of grp.shooters) {
                if (!s.userId) {
                  const codeKey = (s.shooterCode || '').toUpperCase().trim();
                  const nameKey = `${(s.name || '').toUpperCase().trim()}_${(s.surname || '').toUpperCase().trim()}`;
                  const matched = registeredMap.get(codeKey) || registeredMap.get(nameKey);
                  if (matched && matched.id) {
                    s.userId = matched.id;
                    s.userFound = true;
                  }
                }
              }
            }
          }
        }
      }

      // Step 3: Save individual scores into competitions table
      for (const row of parsedRows) {
        if (row.isManuallySkipped || !row.userId) continue;

        const numSeries = Math.ceil((event.targets || 100) / targetsPerSeries);
        const totalScore = (row.scores || []).reduce((a: number, b: number) => a + b, 0);
        const isMB = isMakeABreak(event.discipline);
        const totalTargetsVal = isMB ? row.scores.length * 60 : (row.scores.length > 0 ? row.scores.length * targetsPerSeries : (event.targets || 100));
        const averagePerSeries = row.scores.length > 0 ? totalScore / row.scores.length : totalScore / numSeries;

        const detailed: boolean[][] = (row.scores || []).map((score: number) => {
          const numMisses = targetsPerSeries - score;
          const arr = Array(targetsPerSeries).fill(true);
          for (let m = 0; m < numMisses && m < targetsPerSeries; m++) {
            arr[m] = false;
          }
          return arr;
        });

        const payload = {
          id: `evt_${event.id}_${row.userId}`,
          userId: row.userId,
          eventId: event.id,
          name: event.name,
          date: event.start_date ? event.start_date.split('T')[0] : new Date().toISOString().split('T')[0],
          endDate: event.end_date ? event.end_date.split('T')[0] : (event.start_date ? event.start_date.split('T')[0] : new Date().toISOString().split('T')[0]),
          location: event.location,
          discipline: getDisciplineAcronym(event.discipline),
          level: event.type,
          totalScore,
          totalTargets: totalTargetsVal,
          averagePerSeries,
          category: row.category || '2*',
          qualification: row.qualification || null,
          ranking_preference: 'categoria',
          ranking_preference_override: null,
          scores: row.scores,
          detailedScores: detailed,
          shootOff: row.shootOff,
          team_name: row.teamName
        };

        await fetch('/api/competitions?from_event_management=true', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        });
      }

      // Step 4: Create or update each team in the database
      let createdTeamsCount = 0;
      for (const grp of parsedTeamGroups) {
        const memberIds = grp.shooters.map((s: any) => s.userId).filter(Boolean);
        if (memberIds.length === 0) continue;

        // Check if team with same name already exists in this event
        const existingTeam = teams.find(t => t.name.toLowerCase().trim() === grp.teamName.toLowerCase().trim());
        const teamUrl = existingTeam 
          ? `/api/events/${event.id}/teams/${existingTeam.id}`
          : `/api/events/${event.id}/teams`;
        const teamMethod = existingTeam ? 'PUT' : 'POST';

        const teamPayload = {
          name: grp.teamName,
          society: grp.teamName,
          type: grp.teamType || 'Regioni',
          team_type: grp.teamType || 'Regioni',
          memberIds
        };

        const tRes = await fetch(teamUrl, {
          method: teamMethod,
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(teamPayload)
        });

        if (tRes.ok) createdTeamsCount++;
      }

      triggerToast(`Classifica Squadre salvata con successo! ${createdTeamsCount} squadre registrate e tutti i punteggi collegati.`, "success");
      setParsedRows([]);
      setParsedTeamGroups([]);
      setViewMode('squadre');
      fetchData();
      if (onEventUpdate) onEventUpdate();
    } catch (err: any) {
      console.error("Error saving team results:", err);
      triggerToast(`Errore durante il salvataggio delle squadre: ${err.message}`, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAllTeams = () => {
    if (teams.length === 0) {
      triggerToast("Nessuna squadra da eliminare per questa gara.", "info");
      return;
    }

    const confirmDeleteTeams = async () => {
      setDeletingAllTeams(true);
      try {
        const res = await fetch(`/api/events/${event.id}/teams/all`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || "Errore durante l'eliminazione delle squadre.");
        }

        triggerToast(`Tutte le ${teams.length} squadre della gara sono state eliminate.`, "success");
        fetchData();
        if (onEventUpdate) onEventUpdate();
      } catch (err: any) {
        triggerToast(`Errore: ${err.message}`, "error");
      } finally {
        setDeletingAllTeams(false);
      }
    };

    if (triggerConfirm) {
      triggerConfirm(
        'Elimina Tutte le Squadre',
        `Sei sicuro di voler eliminare tutte le ${teams.length} squadre registrate per questa gara? I risultati individuali dei tiratori rimarranno intatti, ma le formazioni di squadra verranno rimosse.`,
        confirmDeleteTeams,
        'Elimina Tutte',
        'danger'
      );
    } else {
      confirmDeleteTeams();
    }
  };

  const handleAutoRegisterUnregisteredShootters = async () => {
    const unregistered = parsedRows.filter(r => !r.isManuallySkipped && !r.needsHomonymReview && (!r.userId || r.saveAction === 'auto_register'));
    if (unregistered.length === 0) {
      triggerToast("Nessun tiratore non registrato da creare.", "info");
      return;
    }

    setAutoRegistering(true);
    try {
      const shootersToRegister = unregistered.map(r => ({
        name: r.name,
        surname: r.surname,
        shooter_code: r.shooterCode,
        society: r.society || '',
        category: r.category || '2*',
        qualification: r.qualification || '',
        email: r.email,
        discipline_categories: r.disciplineCategories || '',
        skip_name_match: Boolean(r.skipNameMatch)
      }));

      const res = await fetch('/api/admin/users/auto-register-shooters', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ shooters: shootersToRegister })
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Errore durante la registrazione automatica.');
      }

      const data = await res.json();
      if (data.registered && Array.isArray(data.registered)) {
        const registeredMap = new Map<string, any>();
        data.registered.forEach((u: any) => {
          if (u.shooter_code) registeredMap.set(u.shooter_code.toUpperCase().trim(), u);
          if (u.name && u.surname) registeredMap.set(`${u.name.toUpperCase().trim()}_${u.surname.toUpperCase().trim()}`, u);
        });

        const newUsers: any[] = [];
        setParsedRows(prev => prev.map(r => {
          if (!r.userId && !r.isManuallySkipped && !r.needsHomonymReview) {
            const codeKey = (r.shooterCode || '').toUpperCase().trim();
            const nameKey = `${(r.name || '').toUpperCase().trim()}_${(r.surname || '').toUpperCase().trim()}`;
            const matched = registeredMap.get(codeKey) || registeredMap.get(nameKey);
            if (matched && matched.id) {
              newUsers.push(matched);
              const cleanErrors = (r.errors || []).filter((e: string) => !e.startsWith("INFO:"));
              return {
                ...r,
                userId: matched.id,
                userFound: true,
                saveAction: 'insert' as const,
                errors: cleanErrors,
                isValid: cleanErrors.filter((e: string) => !isNonBlockingMessage(e)).length === 0
              };
            }
          }
          return r;
        }));

        if (newUsers.length > 0) {
          setUsers(prev => [...prev, ...newUsers]);
          setParsedTeamGroups(prev => prev.map(grp => ({
            ...grp,
            shooters: grp.shooters.map((s: any) => {
              if (!s.userId && !s.isManuallySkipped && !s.needsHomonymReview) {
                const codeKey = (s.shooterCode || '').toUpperCase().trim();
                const nameKey = `${(s.name || '').toUpperCase().trim()}_${(s.surname || '').toUpperCase().trim()}`;
                const matched = registeredMap.get(codeKey) || registeredMap.get(nameKey);
                if (matched && matched.id) {
                  return { ...s, userId: matched.id, userFound: true };
                }
              }
              return s;
            })
          })));
        }

        triggerToast(`${data.registered.length} nuovi tiratori registrati con successo a portale!`, "success");
      }
    } catch (err: any) {
      triggerToast(`Errore: ${err.message}`, "error");
    } finally {
      setAutoRegistering(false);
    }
  };

  const handleAssociateHomonym = (rowId: string, candidate: any) => {
    const updatedRows = parsedRows.map(r => {
      if ((r._rowId || String(r.index)) !== rowId) return r;
      return {
        ...r,
        manualMatchedUserId: candidate.id,
        userId: candidate.id,
        userFound: true,
        needsHomonymReview: false,
        isManuallySkipped: false,
        homonymResolution: 'matched' as const,
        shooterCode: (candidate.shooter_code || candidate.shooterCode || r.shooterCode || '').toUpperCase(),
        email: candidate.email || r.email
      };
    });
    if (parsedTeamGroups.length > 0) {
      setParsedTeamGroups(prev => prev.map(grp => ({
        ...grp,
        shooters: grp.shooters.map((s: any) => {
          const sRowId = `team_row_${s.index}_${s.shooterCode || s.surname}`;
          if (sRowId === rowId) {
            return { ...s, userId: candidate.id, userFound: true, needsHomonymReview: false, isManuallySkipped: false, shooterCode: (candidate.shooter_code || candidate.shooterCode || s.shooterCode || '').toUpperCase() };
          }
          return s;
        })
      })));
    }
    reEvaluateParsedRows(users, updatedRows);
    setHomonymModalRowId(null);
    setHomonymSearchTerm('');
    triggerToast(`Riga associata a ${candidate.surname || ''} ${candidate.name || ''} (${candidate.shooter_code || 'senza codice'}).`, "success");
  };

  const handleSkipImportRow = (rowId: string) => {
    setParsedRows(prev => prev.map(r => {
      if ((r._rowId || String(r.index)) !== rowId) return r;
      return {
        ...r,
        isManuallySkipped: true,
        needsHomonymReview: false,
        homonymResolution: 'skipped' as const,
        saveAction: 'skip' as const
      };
    }));
    if (parsedTeamGroups.length > 0) {
      setParsedTeamGroups(prev => prev.map(grp => ({
        ...grp,
        shooters: grp.shooters.map((s: any) => {
          const sRowId = `team_row_${s.index}_${s.shooterCode || s.surname}`;
          return sRowId === rowId ? { ...s, isManuallySkipped: true, needsHomonymReview: false } : s;
        })
      })));
    }
    if (homonymModalRowId === rowId) {
      setHomonymModalRowId(null);
      setHomonymSearchTerm('');
    }
    triggerToast("Riga saltata: non verrà inclusa nel salvataggio.", "info");
  };

  const handleRestoreImportRow = (rowId: string) => {
    const updatedRows = parsedRows.map(r => {
      if ((r._rowId || String(r.index)) !== rowId) return r;
      return {
        ...r,
        isManuallySkipped: false,
        homonymResolution: null
      };
    });
    if (parsedTeamGroups.length > 0) {
      setParsedTeamGroups(prev => prev.map(grp => ({
        ...grp,
        shooters: grp.shooters.map((s: any) => {
          const sRowId = `team_row_${s.index}_${s.shooterCode || s.surname}`;
          return sRowId === rowId ? { ...s, isManuallySkipped: false } : s;
        })
      })));
    }
    reEvaluateParsedRows(users, updatedRows);
    triggerToast("Riga ripristinata nell'importazione.", "info");
  };

  const handleCreateUserInline = (target: string | number) => {
    const row = typeof target === 'string'
      ? parsedRows.find(r => (r._rowId || String(r.index)) === target)
      : parsedRows[target];
    if (!row) return;

    const rowId = row._rowId || String(row.index);
    const rowCode = row.shooterCode ? row.shooterCode.toUpperCase().trim() : '';
    const rawRowEmail = row.email ? row.email.trim() : '';
    const initialDetails = {
      name: row.name ? row.name.trim() : '',
      surname: row.surname ? row.surname.trim() : '',
      email: isPlaceholderEmail(rawRowEmail) ? (rowCode ? makeFitavPlaceholderEmail(rowCode) : '') : rawRowEmail,
      society: row.society ? row.society.trim() : '',
      shooterCode: rowCode,
      category: row.category || '',
      qualification: row.qualification || '',
      disciplineCategories: row.disciplineCategories || ''
    };

    setCreatingForRowId(rowId);
    setHomonymModalRowId(null);
    setHomonymSearchTerm('');
    setQuickAddInitialDetails(initialDetails);
    setShowQuickAddShooter(true);
  };

  const handleSaveAllExcelResults = async () => {
    const pendingHomonyms = parsedRows.filter(r => !r.isManuallySkipped && r.needsHomonymReview);
    if (pendingHomonyms.length > 0) {
      triggerToast(`Ci sono ${pendingHomonyms.length} omonimie da verificare prima di salvare. Clicca "Verifica" per associare, creare o saltare.`, "info");
      setRowStatusFilter('review');
      return;
    }

    // Check fatal errors (excluding informative badges)
    const fatalErrors = parsedRows.filter(r =>
      !r.isIdentical &&
      !r.isManuallySkipped &&
      r.errors &&
      r.errors.some((e: string) => !isNonBlockingMessage(e))
    );

    if (fatalErrors.length > 0) {
      triggerToast("Risolvi gli errori bloccanti dei tiratori prima di procedere con il salvataggio dei risultati.", "error");
      return;
    }

    // Identify rows that need saving (new results, modified scores, or unregistered shooters)
    const rowsToSave = parsedRows.filter(r =>
      !r.isIdentical &&
      !r.isManuallySkipped &&
      (!r.errors || !r.errors.some((e: string) => !isNonBlockingMessage(e)))
    );

    const skippedIdenticalCount = parsedRows.filter(r => r.isIdentical || r.isManuallySkipped).length;

    if (rowsToSave.length === 0) {
      triggerToast(`Nessun nuovo risultato da salvare (${skippedIdenticalCount} saltati/identici).`, "info");
      return;
    }

    setSaving(true);

    // STEP 1: Auto-register any shooters who don't have a userId yet
    const unregisteredRows = rowsToSave.filter(r => !r.userId || r.saveAction === 'auto_register');
    let autoRegisteredCount = 0;

    if (unregisteredRows.length > 0) {
      try {
        const shootersToRegister = unregisteredRows.map(r => ({
          name: r.name,
          surname: r.surname,
          shooter_code: r.shooterCode,
          society: r.society || '',
          category: r.category || '2*',
          qualification: r.qualification || '',
          email: r.email,
          discipline_categories: r.disciplineCategories || '',
          skip_name_match: Boolean(r.skipNameMatch)
        }));

        const regRes = await fetch('/api/admin/users/auto-register-shooters', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ shooters: shootersToRegister })
        });

        if (regRes.ok) {
          const regData = await regRes.json();
          if (regData.registered && Array.isArray(regData.registered)) {
            const registeredMap = new Map<string, any>();
            regData.registered.forEach((u: any) => {
              if (u.shooter_code) registeredMap.set(u.shooter_code.toUpperCase().trim(), u);
              if (u.name && u.surname) registeredMap.set(`${u.name.toUpperCase().trim()}_${u.surname.toUpperCase().trim()}`, u);
            });

            // Update userIds directly in rowsToSave and notify state
            const newlyCreatedUsers: any[] = [];
            for (const r of rowsToSave) {
              if (!r.userId) {
                const codeKey = (r.shooterCode || '').toUpperCase().trim();
                const nameKey = `${(r.name || '').toUpperCase().trim()}_${(r.surname || '').toUpperCase().trim()}`;
                const matched = registeredMap.get(codeKey) || registeredMap.get(nameKey);
                if (matched && matched.id) {
                  r.userId = matched.id;
                  r.userFound = true;
                  r.saveAction = 'insert';
                  autoRegisteredCount++;
                  newlyCreatedUsers.push(matched);
                }
              }
            }

            if (newlyCreatedUsers.length > 0) {
              setUsers(prev => [...prev, ...newlyCreatedUsers]);
            }
          }
        }
      } catch (regErr) {
        console.error("Auto-registration error during save:", regErr);
      }
    }

    // STEP 2: Save the competition results for all rowsToSave (only those with a valid userId)
    let successCount = 0;
    let failCount = 0;

    for (const row of rowsToSave) {
      if (!row.userId) {
        failCount++;
        continue;
      }

      const numSeries = Math.ceil((event.targets || 100) / targetsPerSeries);
      const totalScore = row.scores.reduce((a: number, b: number) => a + b, 0);
      const isMB = isMakeABreak(event.discipline);
      const totalTargetsVal = isMB ? row.scores.length * 60 : (row.scores.length > 0 ? row.scores.length * targetsPerSeries : (event.targets || 100));
      const averagePerSeries = row.scores.length > 0 ? totalScore / row.scores.length : totalScore / numSeries;

      const detailed: boolean[][] = row.scores.map((score: number) => {
        const numMisses = targetsPerSeries - score;
        const missIndices = new Set<number>();
        // Slide misses based on the row index to preserve relative rankings under countback sorting
        const rowIndex = typeof row.index === 'number' ? row.index : 0;
        for (let m = 0; m < numMisses; m++) {
          missIndices.add((m + rowIndex) % targetsPerSeries);
        }
        const arr = Array(targetsPerSeries).fill(false);
        for (let i = 0; i < targetsPerSeries; i++) {
          if (!missIndices.has(i)) {
            arr[i] = true;
          }
        }
        return arr;
      });

      const payload = {
        id: `evt_${event.id}_${row.userId}`,
        userId: row.userId,
        eventId: event.id,
        name: event.name,
        date: event.start_date ? event.start_date.split('T')[0] : new Date().toISOString().split('T')[0],
        endDate: event.end_date ? event.end_date.split('T')[0] : (event.start_date ? event.start_date.split('T')[0] : new Date().toISOString().split('T')[0]),
        location: event.location,
        discipline: getDisciplineAcronym(event.discipline),
        level: event.type,
        totalScore,
        totalTargets: totalTargetsVal,
        averagePerSeries,
        ranking_preference: row.rankingPreference || 'categoria',
        ranking_preference_override: null,
        scores: row.scores,
        detailedScores: detailed,
        shootOff: row.shootOff
      };

      try {
        const res = await fetch('/api/competitions?from_event_management=true', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        });

        if (res.ok) {
          successCount++;
        } else {
          failCount++;
        }
      } catch {
        failCount++;
      }
    }

    // Persist prize settings detected during import (e.g. from PDF "1P") if present
    if (prizeSettings.length > 0 && token) {
      try {
        await fetch(`/api/events/${event.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ prize_settings: JSON.stringify(prizeSettings) })
        });
        if (onEventUpdate) onEventUpdate();
      } catch (prizeErr) {
        console.error('Error persisting prize settings after import:', prizeErr);
      }
    }

    setSaving(false);
    if (failCount === 0) {
      triggerToast(
        `Salvataggio completato con successo! ${successCount} risultati salvati/aggiornati${autoRegisteredCount > 0 ? ` (${autoRegisteredCount} nuovi tiratori registrati automaticamente)` : ''}. ${skippedIdenticalCount} risultati identici già presenti sono stati saltati per risparmiare traffico dati!`,
        "success"
      );
      setParsedRows([]);
      fetchData();
    } else {
      triggerToast(
        `Salvataggio parziale. Salvati: ${successCount}${autoRegisteredCount > 0 ? ` (${autoRegisteredCount} auto-creati)` : ''}. Falliti: ${failCount}. Saltati (identici): ${skippedIdenticalCount}.`,
        "info"
      );
      fetchData();
    }
  };

  // Removed useEffect that was overwriting series/detailedScores on totalTargets change
  // Now handled in onChange and handleEditResult
  
  useEffect(() => {
    fetchData();
    if (event.prize_settings) {
      try {
        const parsed = typeof event.prize_settings === 'string'
          ? JSON.parse(event.prize_settings)
          : event.prize_settings;
        setPrizeSettings(Array.isArray(parsed) ? parsed : []);
      } catch {
        setPrizeSettings([]);
      }
    } else {
      setPrizeSettings([]);
    }

    // Auto-update results every 20 seconds to keep the ranking fresh
    const intervalId = setInterval(() => {
      fetchResultsAndTeams(true);
    }, 20000);

    return () => clearInterval(intervalId);
  }, [event.id, event.prize_settings]);

  const fetchResultsAndTeams = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const resultsUrl = token ? `/api/events/${event.id}/results` : `/api/public/events/${event.id}/results`;
      const teamsUrl = token ? `/api/events/${event.id}/teams` : `/api/public/events/${event.id}/teams`;
      const headers: any = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const [resResults, resTeams] = await Promise.all([
        fetch(resultsUrl, { headers }),
        fetch(teamsUrl, { headers })
      ]);

      if (resResults.ok) {
        const data = await resResults.json();
        setResults(data);
      }

      if (resTeams.ok) {
        const data = await resTeams.json();
        setTeams(data);
      }
    } catch (err) {
      if (err instanceof Error && err.message !== 'Failed to fetch') {
        console.error('Error refreshing results/teams:', err);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      // Fetch results and teams first
      await fetchResultsAndTeams(true);

      // Fetch users (shooters) only if authenticated
      if (token) {
        const usersUrl = `/api/admin/users?lite=true&excludeRole=society${user?.role === 'society' ? '&all=true' : ''}`;
        const resUsers = await fetch(usersUrl, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (resUsers.ok) {
          const data = await resUsers.json();
          const rawUsers = Array.isArray(data) ? data : (data.users || []);
          let filteredUsers = rawUsers.filter((u: any) => u.role === 'user' || u.role === 'admin');
          setUsers(filteredUsers);
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message !== 'Failed to fetch') {
        console.error('Error fetching data:', err);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleValidate = async () => {
    if (!triggerConfirm) return;
    
    triggerConfirm(
      t('validate_event_title'),
      t('validate_event_confirm'),
      async () => {
        try {
          const res = await fetch(`/api/events/${event.id}/validate`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (res.ok) {
            if (onEventUpdate) onEventUpdate();
            if (triggerToast) {
              triggerToast(t('validate_success'), 'success');
            } else {
              alert(t('validate_success'));
            }
            onClose();
          } else {
            let errorMessage = t('validate_error');
            try {
              const data = await res.json();
              errorMessage = data.error || errorMessage;
            } catch (e) {
              console.error('Failed to parse error response:', e);
              if (res.status === 403) errorMessage = t('validate_permission_error');
              else if (res.status === 404) errorMessage = t('validate_not_found_error');
            }
            if (triggerToast) {
              triggerToast(errorMessage, 'error');
            } else {
              alert(errorMessage);
            }
          }
        } catch (error) {
          console.error('Error validating event:', error);
          if (triggerToast) {
            triggerToast(t('validate_network_error'), 'error');
          } else {
            alert(t('validate_network_error'));
          }
        }
      }
    );
  };

  const toggleExpandSeries = (idx: number) => {
    if (expandedSeries === idx) {
      setExpandedSeries(null);
    } else {
      setExpandedSeries(idx);
      // Initialize with hits (green) by default if not already set
      if (!detailedScores[idx] || detailedScores[idx].length === 0) {
        const isMB = isMakeABreak(event.discipline);
        const newSeries = Array(targetsPerSeries).fill(true);
        const newDetailed = [...detailedScores];
        newDetailed[idx] = newSeries;
        setDetailedScores(newDetailed);
        
        const newScores = [...series];
        newScores[idx] = (isMB ? 60 : targetsPerSeries).toString();
        setSeries(newScores);
      }
    }
  };

  const handleDetailedScoreChange = (seriesIndex: number, targetIndex: number) => {
    setIsDirty(true);
    setDetailedScores(prev => {
      const newDetailed = [...prev];
      const newSeries = [...(newDetailed[seriesIndex] || Array(targetsPerSeries).fill(true))];
      newSeries[targetIndex] = !newSeries[targetIndex];
      newDetailed[seriesIndex] = newSeries;
      
      const newScores = [...series];
      newScores[seriesIndex] = calculateSeriesScore(event.discipline, newSeries).toString();
      setSeries(newScores);
      
      return newDetailed;
    });
  };

  const handleSeriesValueChange = (idx: number, val: string) => {
    setIsDirty(true);
    const score = parseInt(val);
    if (isNaN(score)) {
      const newScores = [...series];
      newScores[idx] = '';
      setSeries(newScores);
      return;
    }

    const clampedScore = Math.min(maxSeriesScore, Math.max(0, score));
    
    // Update series numeric value
    const newScores = [...series];
    newScores[idx] = clampedScore.toString();
    setSeries(newScores);

    // Update detailed scores
    const isMB = isMakeABreak(event.discipline);
    const newDetailed = [...detailedScores];
    const targetArr = Array(targetsPerSeries).fill(false);
    let curr = 0;
    for (let i = 0; i < targetsPerSeries; i++) {
      const pts = isMB ? getMakeABreakTargetInfo(i).points : 1;
      if (curr + pts <= clampedScore || clampedScore >= maxSeriesScore) {
        targetArr[i] = true;
        curr += pts;
      }
    }
    newDetailed[idx] = targetArr;
    setDetailedScores(newDetailed);
  };

  const calculateTotal = () => {
    return series.reduce((sum, val) => sum + (parseInt(val) || 0), 0);
  };

  const sortResults = (a: any, b: any) => {
    // Registered only always at the bottom
    if (a.is_registered_only && !b.is_registered_only) return 1;
    if (!a.is_registered_only && b.is_registered_only) return -1;
    if (a.is_registered_only && b.is_registered_only) {
      return (a.user_surname || '').localeCompare(b.user_surname || '');
    }

    // 1. Sort by total score descending
    const scoreA = typeof a.totalscore === 'number' ? a.totalscore : parseInt(String(a.totalscore || 0), 10);
    const scoreB = typeof b.totalscore === 'number' ? b.totalscore : parseInt(String(b.totalscore || 0), 10);
    const cleanScoreA = isNaN(scoreA) ? 0 : scoreA;
    const cleanScoreB = isNaN(scoreB) ? 0 : scoreB;
    if (cleanScoreB !== cleanScoreA) {
      return cleanScoreB - cleanScoreA;
    }
    
    // 2. Sort by shoot-off score descending
    const aShootOff = a.shoot_off !== null && a.shoot_off !== undefined ? (typeof a.shoot_off === 'number' ? a.shoot_off : parseInt(String(a.shoot_off), 10)) : -1;
    const bShootOff = b.shoot_off !== null && b.shoot_off !== undefined ? (typeof b.shoot_off === 'number' ? b.shoot_off : parseInt(String(b.shoot_off), 10)) : -1;
    const cleanAShootOff = isNaN(aShootOff) ? -1 : aShootOff;
    const cleanBShootOff = isNaN(bShootOff) ? -1 : bShootOff;
    if (cleanBShootOff !== cleanAShootOff) {
      return cleanBShootOff - cleanAShootOff;
    }
    
    // 3. FITAV Countback Rule (zeroes from the end)
    // Compare detailed scores from the last series and last target backwards
    if (a.detailedScores && b.detailedScores) {
      // Find the maximum number of series
      const maxSeries = Math.max(a.detailedScores.length, b.detailedScores.length);
      
      for (let sIdx = maxSeries - 1; sIdx >= 0; sIdx--) {
        const aSeries = a.detailedScores[sIdx] || [];
        const bSeries = b.detailedScores[sIdx] || [];
        
        // Countback from the last target of the series
        const targetsToCompare = Math.max(aSeries.length, bSeries.length, targetsPerSeries);
        for (let tIdx = targetsToCompare - 1; tIdx >= 0; tIdx--) {
          const aHit = aSeries[tIdx] === true;
          const bHit = bSeries[tIdx] === true;
          
          if (aHit !== bHit) {
            // The one with a hit (true) wins over the one with a miss (false)
            return aHit ? -1 : 1;
          }
        }
      }
    }
    
    // If still tied, sort by name
    return `${a.user_surname || ''} ${a.user_name || ''}`.localeCompare(`${b.user_surname || ''} ${b.user_name || ''}`);
  };

  const generatePDF = (shouldDownload = true) => {
    const doc = new jsPDF({
      orientation: 'p',
      unit: 'mm',
      format: 'a4'
    });
    const pageWidth = doc.internal.pageSize.getWidth();
    
    // Header
    doc.setFillColor(15, 23, 42); // slate-900
    doc.rect(0, 0, pageWidth, 40, 'F');
    
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(22);
    doc.setFont('helvetica', 'bold');
    doc.text('CLAY PERFORMANCE', pageWidth / 2, 15, { align: 'center' });
    
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text(event.status === 'validated' ? t('pdf_final_ranking') : t('pdf_provisional_ranking'), pageWidth / 2, 22, { align: 'center' });
    
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text(event.name.toUpperCase(), pageWidth / 2, 32, { align: 'center' });
    
    let currentY = 50;
    
    // Event Info
    doc.setTextColor(51, 65, 85); // slate-700
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text(t('pdf_club'), 20, currentY);
    doc.setFont('helvetica', 'normal');
    doc.text(event.location || 'N/D', 45, currentY);
    
    doc.setFont('helvetica', 'bold');
    doc.text(t('pdf_date'), 120, currentY);
    doc.setFont('helvetica', 'normal');
    const startDate = event.start_date ? new Date(event.start_date).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-US') : 'N/D';
    const endDate = event.end_date ? new Date(event.end_date).toLocaleDateString(language === 'it' ? 'it-IT' : 'en-US') : null;
    const dateText = endDate && endDate !== startDate ? `${startDate} - ${endDate}` : startDate;
    doc.text(dateText, 135, currentY);
    
    currentY += 7;
    doc.setFont('helvetica', 'bold');
    doc.text(t('pdf_discipline'), 20, currentY);
    doc.setFont('helvetica', 'normal');
    doc.text(getDisciplineAcronym(event.discipline) || 'N/D', 45, currentY);
    
    doc.setFont('helvetica', 'bold');
    doc.text(isMakeABreak(event.discipline) ? 'PUNTI MAX:' : t('pdf_targets'), 120, currentY);
    doc.setFont('helvetica', 'normal');
    doc.text(isMakeABreak(event.discipline) ? (eventSeriesCount * 60).toString() : (event.targets || 100).toString(), 145, currentY);
    
    currentY += 15;

    let pdfMaxSeriesCount = eventSeriesCount;
    results.forEach(r => {
      if (Array.isArray(r.scores)) {
        for (let i = r.scores.length - 1; i >= eventSeriesCount; i--) {
          if (r.scores[i] !== undefined && r.scores[i] !== null && Number(r.scores[i]) > 0) {
            if (i + 1 > pdfMaxSeriesCount) pdfMaxSeriesCount = i + 1;
          }
        }
      }
    });

    const renderTable = (title: string, data: any[]) => {
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(234, 88, 12); // orange-600
      doc.text(title.toUpperCase(), 20, currentY);
      currentY += 5;

      const seriesHeaders = Array.from({ length: pdfMaxSeriesCount }).map((_, i) => i >= eventSeriesCount ? 'S.FIN' : `S${i + 1}`);
      const headers = [[t('pdf_pos'), 'PETT', t('pdf_shooter'), t('pdf_cat_qual'), ...seriesHeaders, t('pdf_total'), t('pdf_shoot_off')]];

      autoTable(doc, {
        startY: currentY,
        head: headers,
        body: data.map((r, index) => {
          const isPrize = getPrizeStatus(r);
          const seriesData = Array.from({ length: pdfMaxSeriesCount }).map((_, i) => 
            r.scores && r.scores[i] !== undefined ? r.scores[i] : '-'
          );
          
            const rQual = getShooterQualification(r);
            let effectivePref = event.ranking_preference_override || r.ranking_preference_override || r.ranking_preference || 'categoria';
            if (effectivePref === 'qualifica' && !rQual) {
              effectivePref = 'categoria';
            }
            const catDisp = formatDisplayValue(r.category_at_time || r.category, 'category');
            const qualDisp = formatDisplayValue(rQual, 'qualification');
            const displayStr = effectivePref === 'qualifica'
              ? (qualDisp || catDisp)
              : (catDisp || qualDisp);
            
            return [
              `${index + 1}${isPrize ? ' (P)' : ''}`,
              r.bib_number || '-',
              `${r.user_surname || ''} ${r.user_name || ''}${r.shooter_code ? `\n(${r.shooter_code})` : ''}`,
              displayStr || '-',
              ...seriesData,
              r.totalscore || 0,
              r.shoot_off || '-'
            ];
        }),
        theme: 'striped',
        headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8 },
        bodyStyles: { fontSize: 7 },
        columnStyles: {
          0: { cellWidth: 15 }, // Pos
          1: { cellWidth: 10, halign: 'center' }, // PETT
          2: { cellWidth: 'auto' }, // Tiratore
        },
        margin: { left: 15, right: 15 },
        didParseCell: (cellData) => {
          if (cellData.section === 'body' && cellData.cell.text[0] === targetsPerSeries.toString()) {
            // Series columns start at index 4
            if (cellData.column.index >= 4 && cellData.column.index < 4 + pdfMaxSeriesCount) {
              cellData.cell.styles.textColor = [220, 38, 38]; // red-600
              cellData.cell.styles.fontStyle = 'bold';
            }
          }
        },
        didDrawPage: (data: any) => {
          currentY = data.cursor.y + 15;
        }
      });
      
      currentY = (doc as any).lastAutoTable.finalY + 15;
    };

    // 1. Classifica Generale
    const sortedGeneral = [...results].sort(sortResults);
    renderTable(t('pdf_general_ranking'), sortedGeneral);

    // 2. Classifiche per Categoria
    categories.forEach(cat => {
      if (currentY > 240) { doc.addPage(); currentY = 20; }
      const catResults = results.filter(r => {
        const rQual = getShooterQualification(r);
        let effectivePref = event.ranking_preference_override || r.ranking_preference_override || r.ranking_preference || 'categoria';
        if (effectivePref === 'qualifica' && !rQual) {
          effectivePref = 'categoria';
        }
        if (effectivePref === 'qualifica') return false;
        return (r.category_at_time || r.category) === cat;
      }).sort(sortResults);
      if (catResults.length > 0) {
        renderTable(`${t('pdf_category_ranking')}: ${cat}`, catResults);
      }
    });

    // 3. Classifiche per Qualifica
    qualifications.forEach(qual => {
      if (currentY > 240) { doc.addPage(); currentY = 20; }
      const qualResults = results.filter(r => {
        const rQual = getShooterQualification(r);
        let effectivePref = event.ranking_preference_override || r.ranking_preference_override || r.ranking_preference || 'categoria';
        if (effectivePref === 'qualifica' && !rQual) {
          effectivePref = 'categoria';
        }
        if (effectivePref !== 'qualifica') return false;
        return rQual === qual;
      }).sort(sortResults);
      if (qualResults.length > 0) {
        renderTable(`${t('pdf_qualification_ranking')}: ${qual}`, qualResults);
      }
    });

    // 4. Classifica Società
    if (event.has_society_ranking && societyRanking.length > 0) {
      if (currentY > 240) { doc.addPage(); currentY = 20; }
      
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(234, 88, 12); // orange-600
      doc.text(t('pdf_society_ranking'), 20, currentY);
      currentY += 5;

      const headers = [[t('pdf_pos'), t('society_label'), t('shooters_label'), t('pdf_total')]];
      
      const bodyData = societyRanking.map((soc, index) => {
        const shootersStr = soc.shooters.map(s => 
          `${s.user_surname} ${s.user_name} (${s.totalscore})`
        ).join('\n');
        
        return [
          index + 1,
          soc.societyName,
          shootersStr,
          soc.totalScore
        ];
      });

      autoTable(doc, {
        startY: currentY,
        head: headers,
        body: bodyData,
        theme: 'striped',
        headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8 },
        bodyStyles: { fontSize: 7, cellPadding: 2 },
        columnStyles: {
          0: { cellWidth: 10 }, // Pos
          1: { cellWidth: 40 }, // Società
          2: { cellWidth: 'auto' }, // Tiratori
          3: { cellWidth: 20, halign: 'right', fontStyle: 'bold' }, // Totale
        },
        margin: { left: 15, right: 15 },
        didDrawPage: (data: any) => {
          currentY = data.cursor.y + 15;
        }
      });
      
      currentY = (doc as any).lastAutoTable.finalY + 15;
    }

    // 5. Classifica Squadre
    if (event.has_team_ranking && teams.length > 0) {
      if (currentY > 240) { doc.addPage(); currentY = 20; }
      
      const teamRankings = teams.map(team => {
        const teamMembers = (team.member_ids || []).map((id: string | number) => {
          const result = results.find(r => String(r.user_id) === String(id));
          const user = users.find(u => String(u.id) === String(id));
          const shootOffVal = result?.shoot_off !== undefined && result?.shoot_off !== null ? parseInt(String(result.shoot_off), 10) : 0;
          return {
            id: id,
            user_id: id,
            user_name: result?.user_name || user?.name || t('unknown'),
            user_surname: result?.user_surname || user?.surname || '',
            society: result?.society_at_time || result?.society || user?.society || '',
            totalscore: result?.totalscore || 0,
            qualification: getShooterQualification(result || { ...user }),
            shoot_off: isNaN(shootOffVal) ? 0 : shootOffVal
          };
        });
        const totalScore = teamMembers.reduce((sum: number, m: any) => sum + (m.totalscore || 0), 0);
        const totalShootOff = teamMembers.reduce((sum: number, m: any) => sum + (m.shoot_off || 0), 0);
        return {
          ...team,
          totalScore,
          totalShootOff,
          members: teamMembers
        };
      }).sort((a, b) => {
        if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
        return b.totalShootOff - a.totalShootOff;
      });

      const isHunter = (type: string) => {
        if (!type) return false;
        const t = type.toUpperCase();
        return t === 'CACCIATORI' || t.includes('CACCIATOR');
      };

      const fitavTeams = teamRankings.filter(t => !isHunter(t.type || t.team_type));
      const hunterTeams = teamRankings.filter(t => isHunter(t.type || t.team_type));

      const drawRankTable = (title: string, list: typeof teamRankings) => {
        if (list.length === 0) return;
        if (currentY > 240) { doc.addPage(); currentY = 20; }
        
        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(234, 88, 12); // orange-600
        doc.text(title, 20, currentY);
        currentY += 5;

        const headers = [[t('pdf_pos'), t('team_label'), t('shooters_label'), t('pdf_total')]];
        const bodyData = list.map((team, index) => {
          const typeStr = team.type ? ` (${team.type})` : '';
          const nameStr = `${team.name}\n${team.society}${typeStr}`;
          const membersToRender = title.includes('Cacciatori') ? team.members.filter((m: any) => m.qualification === 'CA') : team.members;
          const shootersStr = membersToRender.map((s: any) => {
            const sShootOffStr = s.shoot_off ? ` (+${s.shoot_off} Sp.)` : '';
            const shooterSoc = s.society && s.society.toLowerCase().trim() !== (team.name || '').toLowerCase().trim() ? ` - ${s.society}` : '';
            return `${s.user_surname} ${s.user_name}${shooterSoc} (${s.totalscore}${sShootOffStr})`;
          }).join('\n');
          
          const teamTotalStr = team.totalShootOff > 0 ? `${team.totalScore}\n(+${team.totalShootOff} Sp.)` : `${team.totalScore}`;
          
          return [
            index + 1,
            nameStr,
            shootersStr,
            teamTotalStr
          ];
        });

        autoTable(doc, {
          startY: currentY,
          head: headers,
          body: bodyData,
          theme: 'striped',
          headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8 },
          bodyStyles: { fontSize: 7, cellPadding: 2 },
          columnStyles: {
            0: { cellWidth: 10 }, // Pos
            1: { cellWidth: 40 }, // Squadra
            2: { cellWidth: 'auto' }, // Tiratori
            3: { cellWidth: 20, halign: 'right', fontStyle: 'bold' }, // Totale
          },
          margin: { left: 15, right: 15 },
          didDrawPage: (data: any) => {
            currentY = data.cursor.y + 15;
          }
        });
        
        currentY = (doc as any).lastAutoTable.finalY + 15;
      };

      if (fitavTeams.length > 0) {
        // Group by custom type or fitav
        const customTypes = Array.from(new Set(fitavTeams.map(t => (t.type || t.team_type || '').trim()).filter(Boolean)));
        if (customTypes.length > 1) {
          customTypes.forEach(cType => {
            const list = fitavTeams.filter(t => (t.type || t.team_type || '').trim() === cType);
            if (list.length > 0) {
              drawRankTable(`Classifica Squadre - ${cType}`, list);
            }
          });
        } else {
          drawRankTable(t('pdf_team_ranking') || 'Classifica Squadre', fitavTeams);
        }
      }
      if (hunterTeams.length > 0) {
        drawRankTable('Classifica Squadre Cacciatori', hunterTeams);
      }
    }

    // Footer on each page
    const pageCount = (doc as any).internal.getNumberOfPages();
    console.log(`PDF generated with ${pageCount} pages`);
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(150);
      doc.text(`${t('pdf_page')} ${i} ${t('pdf_of')} ${pageCount} - ${t('pdf_generated_by')}`, pageWidth / 2, doc.internal.pageSize.getHeight() - 10, { align: 'center' });
    }

    if (shouldDownload) {
      console.log('Downloading PDF...');
      doc.save(`Risultati_${event.name.replace(/\s+/g, '_')}.pdf`);
    } else {
      const blob = doc.output('blob');
      console.log('Returning PDF Blob:', blob);
      return blob;
    }
  };

  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  const closePDFPreview = () => {
    if (pdfUrl) {
      URL.revokeObjectURL(pdfUrl);
    }
    setShowPDFPreview(false);
    setPdfUrl(null);
  };

  const handlePreviewPDF = () => {
    if (results.length === 0) {
      if (triggerToast) triggerToast('Nessun risultato da esportare', 'info');
      return;
    }
    
    setIsGeneratingPDF(true);
    
    // Small timeout to allow UI to update and not block main thread
    setTimeout(() => {
      try {
        console.log('Generating PDF for preview...');
        const blob = generatePDF(false);
        console.log('PDF Blob generated:', blob);
        if (blob instanceof Blob) {
          const url = URL.createObjectURL(blob);
          console.log('PDF Preview URL created:', url);
          setPdfUrl(url);
          setShowPDFPreview(true);
        } else {
          console.error('PDF generation did not return a Blob:', blob);
          throw new Error('La generazione del PDF non ha restituito un formato valido');
        }
      } catch (err: any) {
        console.error('Error generating PDF preview:', err);
        if (triggerToast) triggerToast('Errore nella generazione dell\'anteprima PDF: ' + err.message, 'error');
      } finally {
        setIsGeneratingPDF(false);
      }
    }, 100);
  };
  
  const filteredResults = [...results].filter(r => {
    // Search filter
    if (searchTerm) {
      const search = searchTerm.toLowerCase();
      const fullName = `${r.user_name || ''} ${r.user_surname || ''}`.toLowerCase();
      const surnameName = `${r.user_surname || ''} ${r.user_name || ''}`.toLowerCase();
      const shooterCode = (r.shooter_code || '').toLowerCase();
      if (!fullName.includes(search) && !surnameName.includes(search) && !shooterCode.includes(search)) {
        return false;
      }
    }

    const rCat = r.category_at_time || r.category;
    const rQual = getShooterQualification(r);
    
    // Priority: Event Override > Competition Override > Shooter Preference
    let effectivePref = event.ranking_preference_override || r.ranking_preference_override || r.ranking_preference || 'categoria';
    if (effectivePref === 'qualifica' && !rQual) {
      effectivePref = 'categoria';
    }

    if (viewMode === 'categoria') {
      if (!selectedCategory) return true;
      // If considering qualification, shooters with 'qualifica' effective preference don't show up in category ranking
      if (effectivePref === 'qualifica') return false;
      return rCat === selectedCategory;
    }
    if (viewMode === 'qualifica') {
      if (!selectedQualification) return true;
      // Only shooters with 'qualifica' effective preference show up in qualification ranking if considering qualification
      return rQual === selectedQualification && effectivePref === 'qualifica';
    }
    return true;
  }).sort(sortResults);

  const societyRanking = useMemo(() => {
    if (!event.has_society_ranking) return [];
    
    const societyMap = new Map<string, any[]>();
    
    results.filter(r => !r.is_registered_only).forEach(r => {
      const rawSoc = r.society_at_time || r.society;
      if (!rawSoc) return;
      const soc = rawSoc.trim();
      if (!societyMap.has(soc)) {
        societyMap.set(soc, []);
      }
      societyMap.get(soc)!.push(r);
    });

    const isRestrictedCategory = (cat: string | null | undefined) => {
      if (!cat) return false;
      const c = cat.toLowerCase().trim();
      return (
        c === 'eccellenza' ||
        c === 'e' ||
        c === '1' ||
        c === '1°' ||
        c === '1a' ||
        c === '1^' ||
        c === '1*' ||
        c.includes('eccellenza') ||
        c.includes('prima')
      );
    };

    const ranking = Array.from(societyMap.entries())
      .filter(([_, shooters]) => shooters.length >= 3)
      .map(([societyName, shooters]) => {
      // Sort shooters by score descending
      const sortedShooters = [...shooters].sort(sortResults);
      
      const top3 = [];
      let restrictedCount = 0;
      
      for (const shooter of sortedShooters) {
        if (top3.length >= 3) break;
        
        const cat = shooter.category_at_time || shooter.category;
        const isRestricted = isRestrictedCategory(cat);
        
        if (isRestricted) {
          if (restrictedCount < 1) {
            top3.push(shooter);
            restrictedCount++;
          }
        } else {
          top3.push(shooter);
        }
      }

      const totalScore = top3.reduce((sum, s) => sum + (s.totalscore || 0), 0);
      
      return {
        societyName,
        totalScore,
        shooters: top3,
        allShooters: sortedShooters
      };
    });

    // Sort societies by total score descending
    return ranking.sort((a, b) => b.totalScore - a.totalScore);
  }, [results, event.has_society_ranking]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId) {
      if (triggerToast) triggerToast('Seleziona un tiratore', 'error');
      else alert('Seleziona un tiratore');
      return;
    }
    
    // Check if shooter already has a result
    const existingResult = results.find(r => r.user_id.toString() === selectedUserId);
    
    if (existingResult && !editingResultId) {
      if (triggerConfirm) {
        triggerConfirm(
          'Tiratore già presente',
          `Il tiratore ${existingResult.user_surname} ${existingResult.user_name} ha già un risultato registrato per questa gara. Vuoi sostituirlo con i nuovi dati?`,
          () => performSave(existingResult.id),
          'Sostituisci',
          'primary'
        );
      }
      return;
    }

    await performSave(editingResultId);
  };

  const performSave = async (resultIdToUse: string | null) => {
    setSaving(true);
    try {
      const totalScore = calculateTotal();
      const completedSeriesCount = series.filter(s => (parseInt(s) || 0) > 0).length || 1;
      const averagePerSeries = totalScore / completedSeriesCount;
      
      const payload = {
        id: resultIdToUse || `evt_${event.id}_${selectedUserId}`,
        userId: parseInt(selectedUserId),
        eventId: event.id,
        name: event.name,
        date: event.start_date.split('T')[0],
        endDate: event.end_date ? event.end_date.split('T')[0] : event.start_date.split('T')[0],
        location: event.location,
        discipline: getDisciplineAcronym(event.discipline),
        level: event.type,
        totalScore,
        totalTargets,
        averagePerSeries,
        ranking_preference: rankingPreference,
        ranking_preference_override: rankingPreferenceOverride,
        scores: series.map(s => parseInt(s) || 0),
        detailedScores: detailedScores,
        shootOff: shootOff ? parseInt(shootOff) : null
      };

      const isUpdate = !!resultIdToUse;
      const res = await fetch(isUpdate ? `/api/competitions/${resultIdToUse}?from_event_management=true` : '/api/competitions?from_event_management=true', {
        method: isUpdate ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Errore durante il salvataggio');
      }

      // Reset form and refresh
      const numSeries = Math.ceil((event.targets || 100) / targetsPerSeries);
      setSelectedUserId('');
      setSeries(Array(numSeries).fill('0'));
      setDetailedScores(Array.from({ length: numSeries }, () => []));
      setShootOff('');
      setRankingPreference('categoria');
      setEditingResultId(null);
      setExpandedSeries(null);
      setIsDirty(false);
      fetchData();
    } catch (err: any) {
      handleNetworkError(err, triggerToast);
    } finally {
      setSaving(false);
    }
  };

  const handleEditResult = (r: any) => {
    setEditingResultId(r.id);
    setSelectedUserId(r.user_id.toString());
    setSeries(r.scores.map((s: any) => s.toString()));
    setDetailedScores(r.detailedScores || r.scores.map(() => []));
    setShootOff(r.shoot_off !== null ? r.shoot_off.toString() : '');
    setRankingPreference(r.ranking_preference || 'categoria');
    setRankingPreferenceOverride(r.ranking_preference_override || null);
    setTotalTargets(r.totaltargets || event.targets || 100);
    setExpandedSeries(null);
    setIsDirty(false);
    // Scroll to form
    const formElement = document.getElementById('result-form');
    if (formElement) {
      formElement.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const getDotColors = (isHit: boolean) => {
    const isElica = normalizeDiscipline(event.discipline) === Discipline.EL;
    
    if (isHit) {
      if (isElica) return 'bg-[#ffffff] border-neutral-200 text-neutral-900 shadow-[0_0_10px_rgba(255,255,255,0.3)]';
      return 'bg-[#a3e635] border-[#65a30d] text-green-900 shadow-[0_0_10px_rgba(163,230,53,0.2)]';
    } else {
      return 'bg-[#ef4444] border-[#b91c1c] text-red-900 shadow-[0_0_10px_rgba(239,68,68,0.2)]';
    }
  };

  const getSmallDotColors = (isHit: boolean) => {
    const isElica = normalizeDiscipline(event.discipline) === Discipline.EL;
    
    if (isHit) {
      if (isElica) return 'bg-[#ffffff] border-neutral-200 text-neutral-900';
      return 'bg-green-500/20 text-green-500 border-green-500/30';
    } else {
      return 'bg-red-500/20 text-red-500 border-red-500/30';
    }
  };

  const eventSeriesCount = Math.ceil((event.targets || 100) / targetsPerSeries);

  const maxSeriesCount = React.useMemo(() => {
    if (filteredResults.length === 0) return eventSeriesCount;
    let maxCount = eventSeriesCount;
    filteredResults.forEach(r => {
      if (Array.isArray(r.scores)) {
        for (let i = r.scores.length - 1; i >= eventSeriesCount; i--) {
          if (r.scores[i] !== undefined && r.scores[i] !== null && Number(r.scores[i]) > 0) {
            if (i + 1 > maxCount) maxCount = i + 1;
          }
        }
      }
    });
    return maxCount;
  }, [filteredResults, eventSeriesCount]);

  const handleSavePrizeSettings = async () => {
    try {
      const res = await fetch(`/api/events/${event.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ prize_settings: JSON.stringify(prizeSettings) })
      });
      if (res.ok) {
        setShowPrizeConfig(false);
        if (onEventUpdate) onEventUpdate();
        if (triggerToast) triggerToast('Configurazione premi salvata con successo', 'success');
        else alert('Configurazione premi salvata con successo');
      } else {
        if (triggerToast) triggerToast('Errore nel salvataggio della configurazione premi', 'error');
        else alert('Errore nel salvataggio della configurazione premi');
      }
    } catch (err) {
      console.error('Error saving prize settings:', err);
      if (triggerToast) triggerToast('Errore nel salvataggio della configurazione premi', 'error');
      else alert('Errore nel salvataggio della configurazione premi');
    }
  };

  const normalizePrizeCategoryKey = (val?: string | null): string => {
    const raw = String(val || '').trim();
    if (!raw) return '';
    return normalizeCategory(raw).toLowerCase();
  };

  const normalizePrizeQualificationKey = (val?: string | null): string => {
    const raw = String(val || '').trim();
    if (!raw) return '';
    const norm = normalizeQualificationName(raw).toLowerCase();
    if (norm === 'cacciatori' || norm === 'ca' || norm === 'cac') return 'cacciatore';
    if (norm === 'amatori' || norm === 'ama') return 'amatore';
    return norm;
  };

  const normalizeRankingPref = (val?: string | null): 'categoria' | 'qualifica' => {
    return String(val || '').toLowerCase().trim().includes('qualific') ? 'qualifica' : 'categoria';
  };

  const getPrizeStatus = (result: any) => {
    if (!prizeSettings || prizeSettings.length === 0 || !result || result.is_registered_only) return false;

    const rCatKey = normalizePrizeCategoryKey(result.category_at_time || result.category);
    const rQualKey = normalizePrizeQualificationKey(getShooterQualification(result));

    // Priority: Event Override > Competition Override > Shooter Preference
    let effectivePref = normalizeRankingPref(
      event.ranking_preference_override || result.ranking_preference_override || result.ranking_preference
    );
    if (effectivePref === 'qualifica' && !rQualKey) {
      effectivePref = 'categoria';
    }

    const activeResults = results.filter(r => !r.is_registered_only);

    // Calculate ranking in category
    if (effectivePref === 'categoria' && rCatKey) {
      const categorySetting = prizeSettings.find(
        s => s.type === 'categoria' && normalizePrizeCategoryKey(s.name) === rCatKey
      );
      if (categorySetting && Number(categorySetting.count) > 0) {
        const catResults = activeResults
          .filter(r => {
            const rQualLocalKey = normalizePrizeQualificationKey(getShooterQualification(r));
            let rPref = normalizeRankingPref(
              event.ranking_preference_override || r.ranking_preference_override || r.ranking_preference
            );
            if (rPref === 'qualifica' && !rQualLocalKey) {
              rPref = 'categoria';
            }
            return normalizePrizeCategoryKey(r.category_at_time || r.category) === rCatKey && rPref === 'categoria';
          })
          .sort(sortResults);
        const rank = catResults.findIndex(r => r.id === result.id);
        if (rank !== -1 && rank < Number(categorySetting.count)) return true;
      }
    }

    // Calculate ranking in qualification
    if (effectivePref === 'qualifica' && rQualKey) {
      const qualificationSetting = prizeSettings.find(
        s => s.type === 'qualifica' && normalizePrizeQualificationKey(s.name) === rQualKey
      );
      if (qualificationSetting && Number(qualificationSetting.count) > 0) {
        const qualResults = activeResults
          .filter(r => {
            const rQualLocalKey = normalizePrizeQualificationKey(getShooterQualification(r));
            let rPref = normalizeRankingPref(
              event.ranking_preference_override || r.ranking_preference_override || r.ranking_preference
            );
            if (rPref === 'qualifica' && !rQualLocalKey) {
              rPref = 'categoria';
            }
            return rQualLocalKey === rQualKey && rPref === 'qualifica';
          })
          .sort(sortResults);
        const rank = qualResults.findIndex(r => r.id === result.id);
        if (rank !== -1 && rank < Number(qualificationSetting.count)) return true;
      }
    }

    return false;
  };

  const handleDeleteResult = async (id: string) => {
    const confirmDelete = () => {
      fetch(`/api/competitions/${id}?from_event_management=true`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      }).then(res => {
        if (res.ok) fetchData();
      }).catch(err => console.error('Error deleting result:', err));
    };

    if (triggerConfirm) {
      triggerConfirm(
        'Elimina Risultato',
        'Sei sicuro di voler eliminare questo risultato? Questa azione non può essere annullata.',
        confirmDelete,
        'Elimina',
        'danger'
      );
    }
  };

  const handleDeleteAllResults = () => {
    const count = results.filter(r => !r.is_registered_only).length;
    if (count === 0) {
      triggerToast("Nessun risultato registrato da eliminare in questa gara.", "info");
      return;
    }

    const confirmDeleteAll = async () => {
      setDeletingAllResults(true);
      try {
        const res = await fetch(`/api/events/${event.id}/results`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || "Errore durante l'eliminazione dei risultati.");
        }

        const data = await res.json();
        triggerToast(`Tutti i ${data.deletedCount || count} risultati della gara sono stati eliminati. Ora puoi ricaricare l'Excel da zero.`, "success");
        setParsedRows([]);
        fetchData();
        if (onEventUpdate) onEventUpdate();
      } catch (err: any) {
        triggerToast(`Errore: ${err.message}`, "error");
      } finally {
        setDeletingAllResults(false);
      }
    };

    if (triggerConfirm) {
      triggerConfirm(
        'Elimina Tutti i Risultati',
        `Sei sicuro di voler eliminare tutti i ${count} risultati individuali registrati per questa gara? Questa operazione permette di ricaricare l'Excel da una lavagna completamente pulita. Eventuali squadre caricate rimarranno intatte.`,
        confirmDeleteAll,
        'Elimina Tutto',
        'danger'
      );
    } else {
      confirmDeleteAll();
    }
  };

  const handleClose = () => {
    if (isDirty) {
      if (triggerConfirm) {
        triggerConfirm(
          'Modifiche non salvate',
          'Hai delle modifiche non salvate. Vuoi uscire comunque?',
          onClose,
          'Esci',
          'danger'
        );
      }
    } else {
      onClose();
    }
  };

  const resultsUi = (
    <div className={`${inline ? `${themeMode === 'light' ? 'light-theme' : ''} w-full` : 'fixed inset-0 z-[1200] flex items-center justify-center p-0 sm:p-4 bg-neutral-950/55 dark:bg-black/80 backdrop-blur-sm transition-colors'}`}>
      <div className={`${inline ? 'bg-[#ffffff] dark:bg-neutral-900 rounded-2xl w-full flex flex-col overflow-hidden border border-neutral-200 dark:border-neutral-800 shadow-sm transition-colors' : 'bg-[#ffffff] dark:bg-neutral-900 rounded-none sm:rounded-2xl w-full h-full sm:h-auto sm:max-w-[98vw] max-h-[100dvh] sm:max-h-[98vh] flex flex-col overflow-hidden border-0 sm:border border-neutral-200 dark:border-neutral-800 shadow-2xl animate-in zoom-in-95 duration-200 transition-colors'}`}>
        <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-b border-neutral-200 dark:border-neutral-800 flex justify-between items-center gap-3 bg-[#ffffff] dark:bg-neutral-950 shrink-0 relative z-10 transition-colors">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-orange-600/10 dark:bg-orange-500/15 text-[#c2410c] dark:text-[#fb923c] flex items-center justify-center text-base sm:text-lg border border-orange-500/20 shrink-0">
              <i className="fas fa-trophy"></i>
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-xl font-black text-neutral-900 dark:text-[#ffffff] tracking-tight leading-tight truncate">
                {readOnly ? t('competition_results') : t('results_management')}
              </h2>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <p className="text-[#c2410c] dark:text-[#fb923c] font-bold tracking-wider text-[10px] sm:text-[11px] uppercase truncate">
                  {event.name}
                </p>
                {event.status === 'validated' && !readOnly && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 text-[9px] font-bold uppercase tracking-wider border border-emerald-200 dark:border-emerald-800">
                    Convalidata
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canExportPDF && (
              <button
                onClick={handlePreviewPDF}
                disabled={isGeneratingPDF}
                className="h-9 px-3 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:border-orange-500/60 hover:text-[#c2410c] dark:hover:text-[#fb923c] transition-colors text-[11px] font-bold disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {isGeneratingPDF ? (
                  <i className="fas fa-circle-notch fa-spin text-orange-600"></i>
                ) : (
                  <i className="fas fa-file-pdf text-red-600 dark:text-red-400"></i>
                )}
                <span className="hidden sm:inline">{isGeneratingPDF ? 'Generazione...' : 'Scarica PDF'}</span>
                <span className="sm:hidden">PDF</span>
              </button>
            )}
            {!readOnly && event.status !== 'validated' && results.length > 0 && (
              <button 
                onClick={handleValidate}
                className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-[#ffffff] text-[11px] font-bold transition-colors flex items-center gap-2"
              >
                <i className="fas fa-check-double"></i>
                <span className="hidden sm:inline">Convalida Gara</span>
              </button>
            )}
            <button 
              onClick={handleClose} 
              aria-label="Chiudi"
              className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-900 text-neutral-500 dark:text-neutral-400 flex items-center justify-center hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400 transition-colors border border-neutral-200 dark:border-neutral-700"
            >
              <i className="fas fa-times text-xs"></i>
            </button>
          </div>
        </div>
        
        <div className="flex flex-col md:flex-row flex-1 overflow-y-auto md:overflow-hidden">
          {/* Form Section */}
          {!readOnly && event.status !== 'validated' && parsedRows.length === 0 && (
            <div className="w-full md:w-[340px] lg:w-[360px] p-4 sm:p-5 border-b md:border-b-0 md:border-r border-neutral-200 dark:border-neutral-800 md:overflow-y-auto bg-neutral-50/70 dark:bg-neutral-950/60 shrink-0">
              {/* Excel Import/Export for Admin */}
              {user?.role === 'admin' && (
                <div className="mb-5 space-y-2">
                  <button
                    type="button"
                    onClick={() => setShowImportPanel(!showImportPanel)}
                    className={`w-full px-3.5 py-2.5 rounded-xl border flex items-center justify-between transition-colors font-bold text-xs ${
                      showImportPanel
                        ? 'bg-[#ffffff] dark:bg-neutral-900 border-emerald-500/50 text-emerald-700 dark:text-emerald-400 shadow-xs'
                        : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 hover:border-emerald-500/50'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <i className="fas fa-file-import text-xs text-emerald-600 dark:text-emerald-400"></i>
                      <span>Importazione Classifica</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-neutral-400 dark:text-neutral-500 text-[10px] font-semibold">
                      <span>{showImportPanel ? 'Nascondi' : 'Mostra'}</span>
                      <i className={`fas ${showImportPanel ? 'fa-chevron-up' : 'fa-chevron-down'} text-[9px]`}></i>
                    </div>
                  </button>

                  {showImportPanel && (
                    <div className="p-3.5 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl space-y-3 animate-in fade-in slide-in-from-top-2 duration-200">
                      {/* Individual Excel */}
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                          <i className="fas fa-file-excel text-emerald-600 dark:text-emerald-400"></i>
                          <span>Classifica Individuale</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleDownloadExcelTemplate}
                          className="w-full h-9 px-3 rounded-lg bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 hover:border-emerald-500/60 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-neutral-800 dark:text-neutral-100 text-[11px] font-semibold flex items-center justify-center gap-2 transition-colors"
                        >
                          <i className="fas fa-download text-[10px] text-emerald-600 dark:text-emerald-400"></i>
                          <span>{t('download_template_excel')}</span>
                        </button>
                        {results.some(r => !r.is_registered_only) && (
                          <button
                            type="button"
                            onClick={handleExportCurrentResultsExcel}
                            className="w-full h-9 px-3 rounded-lg bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/40 text-sky-800 dark:text-sky-300 text-[11px] font-semibold flex items-center justify-center gap-2 transition-colors"
                            title="Scarica il file Excel con tutti i risultati e tiratori attualmente registrati per questa gara"
                          >
                            <i className="fas fa-file-export text-[10px]"></i>
                            <span>Esporta Risultati Attuali</span>
                          </button>
                        )}
                        <label className="w-full h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-[#ffffff] text-[11px] font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors">
                          <i className="fas fa-upload text-[10px]"></i>
                          <span>{t('upload_results_excel')}</span>
                          <input
                            type="file"
                            accept=".xlsx, .xls"
                            onChange={handleUploadExcelResults}
                            className="hidden"
                          />
                        </label>
                      </div>

                      {/* Teams Excel */}
                      <div className="pt-2.5 border-t border-neutral-200 dark:border-neutral-800 space-y-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5">
                          <i className="fas fa-users text-blue-600 dark:text-blue-400"></i>
                          <span>Classifica a Squadre</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleDownloadTeamExcelTemplate}
                          className="w-full h-9 px-3 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/40 text-blue-700 dark:text-blue-300 text-[11px] font-semibold flex items-center justify-center gap-2 transition-colors"
                          title="Scarica il modello Excel preimpostato per la classifica a squadre (anche con tiratori di regioni o società diverse)"
                        >
                          <i className="fas fa-download text-[10px]"></i>
                          <span>Scarica Modello Squadre</span>
                        </button>
                        <label className="w-full h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-[#ffffff] text-[11px] font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors">
                          <i className="fas fa-file-excel text-[10px]"></i>
                          <span>Carica Classifica Squadre</span>
                          <input
                            type="file"
                            accept=".xlsx, .xls"
                            onChange={handleUploadExcelTeamResults}
                            className="hidden"
                          />
                        </label>
                        {teams.length > 0 && (
                          <button
                            type="button"
                            disabled={deletingAllTeams}
                            onClick={handleDeleteAllTeams}
                            className="w-full h-9 px-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-amber-800 dark:text-amber-300 text-[11px] font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            title="Elimina tutte le squadre caricate per questa gara"
                          >
                            {deletingAllTeams ? (
                              <i className="fas fa-circle-notch fa-spin text-[10px]"></i>
                            ) : (
                              <i className="fas fa-trash-alt text-[10px]"></i>
                            )}
                            <span>
                              {deletingAllTeams ? 'Eliminazione...' : `Elimina Solo Squadre (${teams.length})`}
                            </span>
                          </button>
                        )}
                      </div>

                      {/* Gestgare PDF */}
                      <div className="pt-2.5 border-t border-neutral-200 dark:border-neutral-800 space-y-1.5">
                        <label className="w-full h-9 px-3 rounded-lg bg-orange-600 hover:bg-orange-700 text-[#ffffff] text-[11px] font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors">
                          <i className="fas fa-file-pdf text-[10px]"></i>
                          <span>Carica PDF Gestgare</span>
                          <input
                            type="file"
                            accept=".pdf"
                            onChange={handleUploadPDFResults}
                            className="hidden"
                          />
                        </label>
                      </div>

                      {/* Danger Zone: Delete all individual results */}
                      {results.some(r => !r.is_registered_only) && (
                        <div className="pt-2.5 border-t border-neutral-200 dark:border-neutral-800 space-y-1.5">
                          <button
                            type="button"
                            disabled={deletingAllResults}
                            onClick={handleDeleteAllResults}
                            className="w-full h-9 px-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 hover:bg-red-600 hover:border-red-600 hover:text-[#ffffff] text-red-700 dark:text-red-300 text-[11px] font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            title="Elimina tutti i risultati individuali per ricaricare l'Excel da zero (le squadre e le impostazioni rimarranno intatte)"
                          >
                            {deletingAllResults ? (
                              <i className="fas fa-circle-notch fa-spin text-[10px]"></i>
                            ) : (
                              <i className="fas fa-trash-alt text-[10px]"></i>
                            )}
                            <span>
                              {deletingAllResults
                                ? 'Eliminazione in corso...'
                                : `Elimina Risultati (${results.filter(r => !r.is_registered_only).length})`}
                            </span>
                          </button>
                          <p className="text-[10px] text-neutral-500 dark:text-neutral-400 text-center leading-snug">
                            Consente di ricaricare da zero mantenendo intatte le squadre.
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-between items-center mb-3 pt-1 border-t border-neutral-200 dark:border-neutral-800">
                <h3 className="text-xs font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-wider pt-3">
                  {editingResultId ? t('update_label') : t('insert_result_label')}
                </h3>
                <button 
                  type="button"
                  onClick={() => setShowPrizeConfig(!showPrizeConfig)}
                  className={`mt-3 w-8 h-8 rounded-lg flex items-center justify-center transition-colors border ${showPrizeConfig ? 'bg-orange-600 text-[#ffffff] border-orange-600' : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:text-[#c2410c] hover:border-orange-500/50'}`}
                  title="Configura Premi"
                >
                  <i className="fas fa-cog text-xs"></i>
                </button>
              </div>

              {showPrizeConfig && (
                <div className="mb-4 p-3 bg-neutral-50 dark:bg-neutral-950/60 rounded-xl border border-neutral-200 dark:border-neutral-800 animate-in fade-in slide-in-from-top-2 duration-200">
                  <div className="flex justify-between items-center mb-3">
                    <h4 className="text-[10px] font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-widest">{t('prize_config_title')}</h4>
                    <button 
                      onClick={handleSavePrizeSettings}
                      className="px-3 py-1 rounded-lg bg-emerald-600 text-[#ffffff] text-[10px] font-bold hover:bg-emerald-500 transition-all shadow-sm"
                    >
                      {t('save')}
                    </button>
                  </div>
                  <div className="space-y-4 max-h-64 overflow-y-auto pr-2 custom-scrollbar">
                    {/* Categories */}
                    <div>
                      <h5 className="text-[9px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest mb-2 border-b border-neutral-200 dark:border-neutral-800 pb-1">{t('categories_label')}</h5>
                      <div className="space-y-2">
                        {categories.length === 0 ? (
                          <p className="text-[9px] text-neutral-400 dark:text-neutral-500 italic">{t('no_categories_found')}</p>
                        ) : categories.map(cat => {
                          const catKey = normalizePrizeCategoryKey(cat as string);
                          const setting = prizeSettings.find(s => s.type === 'categoria' && normalizePrizeCategoryKey(s.name) === catKey);
                          return (
                            <div key={cat as string} className="flex items-center justify-between gap-2">
                              <span className="text-[11px] text-neutral-700 dark:text-neutral-300 truncate flex-1">{cat as string}</span>
                              <input 
                                type="number" 
                                min="0" 
                                placeholder="0"
                                value={setting?.count ?? ''}
                                onChange={(e) => {
                                  const count = e.target.value === '' ? 0 : parseInt(e.target.value) || 0;
                                  setPrizeSettings(prev => {
                                    const filtered = prev.filter(s => !(s.type === 'categoria' && normalizePrizeCategoryKey(s.name) === catKey));
                                    if (count > 0) {
                                      return [...filtered, { type: 'categoria', name: cat as string, count }];
                                    }
                                    return filtered;
                                  });
                                }}
                                className="w-12 bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-lg px-2 py-1 text-center text-neutral-900 dark:text-[#ffffff] text-[11px] focus:border-orange-500 outline-none"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    {/* Qualifications */}
                    <div>
                      <h5 className="text-[9px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest mb-2 border-b border-neutral-200 dark:border-neutral-800 pb-1">{t('qualifications_label')}</h5>
                      <div className="space-y-2">
                        {qualifications.length === 0 ? (
                          <p className="text-[9px] text-neutral-400 dark:text-neutral-500 italic">{t('no_qualifications_found')}</p>
                        ) : qualifications.map(qual => {
                          const qualKey = normalizePrizeQualificationKey(qual as string);
                          const setting = prizeSettings.find(s => s.type === 'qualifica' && normalizePrizeQualificationKey(s.name) === qualKey);
                          return (
                            <div key={qual as string} className="flex items-center justify-between gap-2">
                              <span className="text-[11px] text-neutral-700 dark:text-neutral-300 truncate flex-1">{qual as string}</span>
                              <input 
                                type="number" 
                                min="0" 
                                placeholder="0"
                                value={setting?.count ?? ''}
                                onChange={(e) => {
                                  const count = e.target.value === '' ? 0 : parseInt(e.target.value) || 0;
                                  setPrizeSettings(prev => {
                                    const filtered = prev.filter(s => !(s.type === 'qualifica' && normalizePrizeQualificationKey(s.name) === qualKey));
                                    if (count > 0) {
                                      return [...filtered, { type: 'qualifica', name: qual as string, count }];
                                    }
                                    return filtered;
                                  });
                                }}
                                className="w-12 bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-lg px-2 py-1 text-center text-neutral-900 dark:text-[#ffffff] text-[11px] focus:border-orange-500 outline-none"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <form id="result-form" onSubmit={handleSave} className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('shooter')}</label>
                  <div className="flex gap-2">
                    <ShooterSearch 
                      value={selectedUserId} 
                      onChange={(val) => {
                        setSelectedUserId(val);
                        setIsDirty(true);
                      }}
                      shooters={shootersWithoutResults}
                      useId={true}
                      placeholder={t('search_shooter_ranking_placeholder')}
                      className="flex-1"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowQuickAddShooter(true)}
                      className="px-3 py-2 rounded-xl bg-[#ffffff] dark:bg-neutral-900 text-orange-500 hover:bg-orange-600 hover:text-[#ffffff] border border-neutral-300 dark:border-neutral-700 hover:border-orange-500 transition-all active:scale-95 flex items-center justify-center shadow-sm"
                      title={t('add_new_shooter_title')}
                    >
                      <i className="fas fa-user-plus"></i>
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('series_label')}</label>
                    <span className="text-[9px] text-orange-500 font-medium italic">{t('series_detail_hint')}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {series.map((s, i) => (
                      <div key={i} className="relative">
                        <input 
                          type="number" 
                          min="0" 
                          max={maxSeriesScore}
                          value={s}
                          onChange={(e) => handleSeriesValueChange(i, e.target.value)}
                          onFocus={() => {
                            if (expandedSeries !== i) setExpandedSeries(i);
                          }}
                          placeholder={i >= eventSeriesCount ? 'S.FIN' : `S${i+1}`}
                          className={`w-full bg-[#ffffff] dark:bg-neutral-950 border ${expandedSeries === i ? 'border-orange-500' : 'border-neutral-300 dark:border-neutral-800'} rounded-lg px-2 py-2 text-center text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none text-sm font-bold`}
                          required
                        />
                        <button
                          type="button"
                          onClick={() => toggleExpandSeries(i)}
                          className={`absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full flex items-center justify-center text-[9px] transition-colors ${detailedScores[i] && detailedScores[i].length > 0 ? 'bg-emerald-600 text-[#ffffff]' : 'bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-300 dark:hover:bg-neutral-600'}`}
                          title="Dettaglio Piattelli"
                        >
                          <i className="fas fa-crosshairs"></i>
                        </button>
                      </div>
                    ))}
                  </div>
                  
                  {expandedSeries !== null && (
                    <div className="mt-3 p-3 bg-[#ffffff] dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-800 animate-in fade-in slide-in-from-top-2">
                      <div className="flex justify-between items-center mb-2">
                        <h4 className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">Dettaglio Serie {expandedSeries + 1}</h4>
                        <button type="button" onClick={() => setExpandedSeries(null)} className="text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]">
                          <i className="fas fa-times"></i>
                        </button>
                      </div>
                      <div className="space-y-4">
                        {(() => {
                          const layoutInfo = getSeriesLayout(event.discipline as Discipline);
                          let absoluteIdx = 0;
                          const isDCK = normalizeDiscipline(event.discipline) === Discipline.DCK;
                          return layoutInfo.layout.map((count, groupIdx) => (
                            <div key={groupIdx} className="space-y-1.5">
                              <div className="flex items-center gap-2">
                                <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800"></div>
                                <span className="text-[8px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest px-2">{layoutInfo.label} {groupIdx + 1}</span>
                                <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800"></div>
                              </div>
                              <div className={`flex flex-wrap ${isDCK ? 'gap-1' : 'gap-1.5'} justify-center`}>
                                {Array.from({ length: count }).map(() => {
                                  const targetIdx = absoluteIdx++;
                                  const isHit = detailedScores[expandedSeries!]?.[targetIdx];
                                  const isMB = isMakeABreak(event.discipline);
                                  const mbInfo = isMB ? getMakeABreakTargetInfo(targetIdx) : null;
                                  return (
                                    <div key={targetIdx} className="flex flex-col items-center gap-1">
                                      {mbInfo && (
                                        <span className="text-[8px] text-neutral-500 font-bold">M{mbInfo.machine}</span>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => handleDetailedScoreChange(expandedSeries!, targetIdx)}
                                        className={`${isDCK ? 'w-6 h-6 sm:w-5 sm:h-5 text-[7px] sm:text-[9px] border' : 'w-9 h-9 border-2 text-[10px]'} rounded-full transition-all active:scale-90 flex items-center justify-center font-black ${getDotColors(isHit)}`}
                                        title={mbInfo ? `${mbInfo.fullLabel}: ${isHit ? 'Colpito' : 'Zero'}` : `Piattello ${targetIdx + 1}: ${isHit ? 'Colpito' : 'Zero'}`}
                                      >
                                        {mbInfo ? `${mbInfo.points}p` : targetIdx + 1}
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ));
                        })()}
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">{t('shooter_signed_up_for')}</label>
                  <div className="relative">
                    <select 
                      value={rankingPreference} 
                      onChange={(e) => {
                        setRankingPreference(e.target.value as 'categoria' | 'qualifica');
                        setIsDirty(true);
                      }}
                      className="w-full h-[40px] bg-[#ffffff] dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-xl pl-3 pr-9 text-sm font-medium text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none appearance-none"
                    >
                      <option value="categoria">{t('category')}</option>
                      <option value="qualifica">{t('qualification')}</option>
                    </select>
                    <i className="fas fa-chevron-down pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-neutral-500"></i>
                  </div>
                </div>

                {/* Competition Override */}
                <div className="p-3 bg-orange-50/70 dark:bg-orange-950/20 rounded-xl border border-orange-200 dark:border-orange-500/25 space-y-2">
                  <div className="flex items-center gap-2 text-[#c2410c] dark:text-[#fb923c]">
                    <i className="fas fa-exclamation-triangle text-[10px]"></i>
                    <h4 className="text-[10px] font-bold uppercase tracking-wider">{t('ranking_priority_override')}</h4>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => { setRankingPreferenceOverride(null); setIsDirty(true); }}
                      className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors border ${
                        rankingPreferenceOverride === null 
                          ? 'bg-orange-600 text-[#ffffff] border-orange-600' 
                          : 'bg-[#ffffff] dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700 hover:border-orange-500/60'
                      }`}
                    >
                      {t('none')}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setRankingPreferenceOverride('categoria'); setIsDirty(true); }}
                      className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors border ${
                        rankingPreferenceOverride === 'categoria' 
                          ? 'bg-orange-600 text-[#ffffff] border-orange-600' 
                          : 'bg-[#ffffff] dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700 hover:border-orange-500/60'
                      }`}
                    >
                      {t('force_category')}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setRankingPreferenceOverride('qualifica'); setIsDirty(true); }}
                      className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors border ${
                        rankingPreferenceOverride === 'qualifica' 
                          ? 'bg-orange-600 text-[#ffffff] border-orange-600' 
                          : 'bg-[#ffffff] dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700 hover:border-orange-500/60'
                      }`}
                    >
                      {t('force_qualification')}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('enable_society_ranking')}</label>
                  <div className="flex items-center justify-between bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        id="hasSocietyRankingResult"
                        checked={hasSocietyRanking}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setHasSocietyRanking(checked);
                          if (!checked && viewMode === 'societa') setViewMode('generale');
                          // Auto-save the event setting
                          fetch(`/api/events/${event.id}`, {
                            method: 'PUT',
                            headers: {
                              'Content-Type': 'application/json',
                              'Authorization': `Bearer ${token}`
                            },
                            body: JSON.stringify({ has_society_ranking: checked })
                          }).then(res => {
                            if (res.ok && onEventUpdate) onEventUpdate();
                          });
                        }}
                        className="w-4 h-4 rounded border-neutral-300 dark:border-neutral-700 text-orange-600 focus:ring-orange-500 bg-[#ffffff] dark:bg-neutral-950"
                      />
                      <label htmlFor="hasSocietyRankingResult" className="text-xs font-bold text-neutral-700 dark:text-neutral-300 cursor-pointer">
                        {t('enable_action_label')}
                      </label>
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('enable_team_ranking')}</label>
                  <div className="flex items-center justify-between bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        id="hasTeamRankingResult"
                        checked={hasTeamRanking}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setHasTeamRanking(checked);
                          if (!checked && viewMode === 'squadre') setViewMode('generale');
                          // Auto-save the event setting
                          fetch(`/api/events/${event.id}`, {
                            method: 'PUT',
                            headers: {
                              'Content-Type': 'application/json',
                              'Authorization': `Bearer ${token}`
                            },
                            body: JSON.stringify({ has_team_ranking: checked })
                          }).then(res => {
                            if (res.ok && onEventUpdate) onEventUpdate();
                          });
                        }}
                        className="w-4 h-4 rounded border-neutral-300 dark:border-neutral-700 text-orange-600 focus:ring-orange-500 bg-[#ffffff] dark:bg-neutral-950"
                      />
                      <label htmlFor="hasTeamRankingResult" className="text-xs font-bold text-neutral-700 dark:text-neutral-300 cursor-pointer">
                        {t('enable_action_label')}
                      </label>
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest ml-1">{t('shoot_off_competition_label')} ({t('optional')})</label>
                  <input 
                    type="number" 
                    min="0"
                    value={shootOff} 
                    onChange={(e) => {
                      setShootOff(e.target.value);
                      setIsDirty(true);
                    }}
                    className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none"
                    placeholder="Es. 24"
                  />
                </div>

                <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 flex justify-between items-center">
                  <div className="text-neutral-500 dark:text-neutral-400">
                    {t('total')}: <span className="text-xl font-black text-neutral-900 dark:text-[#ffffff]">{calculateTotal()}</span>
                  </div>
                  <div className="flex gap-2">
                    {editingResultId && (
                      <button 
                        type="button"
                        onClick={() => {
                          const numSeries = Math.ceil((event.targets || 100) / targetsPerSeries);
                          setEditingResultId(null);
                          setSelectedUserId('');
                          setSeries(Array(numSeries).fill('0'));
                          setDetailedScores(Array.from({ length: numSeries }, () => []));
                          setShootOff('');
                          setExpandedSeries(null);
                          setIsDirty(false);
                        }}
                        className="px-3 py-2 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 text-sm font-bold hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-all"
                      >
                        {t('cancel')}
                      </button>
                    )}
                    <button 
                      type="submit" 
                      disabled={saving}
                      className="px-4 py-2 rounded-lg bg-orange-600 text-[#ffffff] text-sm font-bold hover:bg-orange-500 transition-all disabled:opacity-50 flex items-center gap-2"
                    >
                      {saving && <i className="fas fa-circle-notch fa-spin"></i>}
                      {saving ? `${t('saving_short')}...` : (editingResultId ? t('update_label') : t('save'))}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}

          {/* Results Table Section */}
          <div className={`w-full ${(readOnly || event.status === 'validated' || parsedRows.length > 0) ? 'md:w-full' : 'md:flex-1'} min-w-0 p-4 sm:p-6 md:overflow-y-auto bg-[#ffffff] dark:bg-neutral-950 shrink-0 md:shrink transition-colors`}>
            {parsedRows.length > 0 ? (
              <div className="space-y-4 bg-[#ffffff] dark:bg-neutral-900 p-6 sm:p-8 rounded-2xl border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-[#ffffff] shadow-xl transition-all">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-4">
                  <div>
                    <div className="flex items-center gap-3">
                      <h3 className="text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight leading-none">
                        {parsedTeamGroups.length > 0 ? 'Anteprima Classifica a Squadre (Excel)' : t('excel_import_preview_title')}
                      </h3>
                      <span className="px-2.5 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 text-xs font-black">
                        {parsedTeamGroups.length > 0 ? `${parsedTeamGroups.length} squadre (${parsedRows.length} tiratori)` : `${parsedRows.length} tiratori rilevati`}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-2 font-medium">
                      {parsedTeamGroups.length > 0 
                        ? 'Rivedi le formazioni di squadra e i punteggi dei componenti. Cliccando su "Salva Squadre e Risultati" le squadre verranno create e collegate automaticamente.' 
                        : 'Rivedi i dati caricati dall\'Excel. I risultati identici già registrati vengono automaticamente rilevati e saltati per risparmiare traffico dati.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    <label className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-[#ffffff] font-bold text-xs uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 shadow-sm active:scale-95">
                      <i className="fas fa-file-excel"></i>
                      <span>{parsedTeamGroups.length > 0 ? 'Ricarica Excel Squadre' : 'Ricarica Excel'}</span>
                      <input
                        type="file"
                        accept=".xlsx, .xls"
                        onChange={parsedTeamGroups.length > 0 ? handleUploadExcelTeamResults : handleUploadExcelResults}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setParsedRows([]);
                        setParsedTeamGroups([]);
                      }}
                      className="px-4 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 font-bold text-xs uppercase tracking-wider transition-all active:scale-95"
                    >
                      {t('back_to_results')}
                    </button>
                    {rowsUnregistered.length > 0 && (
                      <button
                        type="button"
                        disabled={autoRegistering}
                        onClick={handleAutoRegisterUnregisteredShootters}
                        className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-[#ffffff] font-bold text-xs uppercase tracking-wider transition-all shadow-md active:scale-95 flex items-center gap-2"
                        title="Registra tutti i tiratori mancanti nel database con un solo clic"
                      >
                        {autoRegistering ? <i className="fas fa-circle-notch fa-spin text-xs"></i> : <i className="fas fa-user-plus text-xs"></i>}
                        <span>{autoRegistering ? 'Registrazione...' : `Auto-registra ${rowsUnregistered.length} Tiratori`}</span>
                      </button>
                    )}
                    {parsedTeamGroups.length > 0 ? (
                      <button
                        type="button"
                        disabled={saving || rowsNeedsReview.length > 0}
                        onClick={handleSaveAllExcelTeamResults}
                        className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-[#ffffff] font-black text-xs uppercase tracking-widest transition-all shadow-lg shadow-blue-600/20 flex items-center gap-2 active:scale-95"
                      >
                        {saving && <i className="fas fa-circle-notch fa-spin"></i>}
                        {saving
                          ? 'Salvataggio...'
                          : rowsNeedsReview.length > 0
                            ? `Verifica ${rowsNeedsReview.length} Omonimie`
                            : `Salva ${parsedTeamGroups.length} Squadre e Risultati (${parsedRows.filter(r => !r.isManuallySkipped).length} Tiratori)`
                        }
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={saving || rowsNeedsReview.length > 0 || rowsToSave.length === 0 || rowsWithErrors.length > 0}
                        onClick={handleSaveAllExcelResults}
                        className="px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-[#ffffff] font-black text-xs uppercase tracking-widest transition-all shadow-lg shadow-orange-600/20 flex items-center gap-2 active:scale-95"
                      >
                        {saving && <i className="fas fa-circle-notch fa-spin"></i>}
                        {saving
                          ? 'Salvataggio...'
                          : rowsNeedsReview.length > 0
                            ? `Verifica ${rowsNeedsReview.length} Omonimie`
                            : rowsToSave.length === 0
                              ? 'Tutti già salvati (0 da inviare)'
                              : `Salva ${rowsToSave.length} ${rowsToSave.length === 1 ? 'Risultato' : 'Risultati'}${rowsUnregistered.length > 0 ? ` (inclusi ${rowsUnregistered.length} nuovi)` : ''} (${rowsIdentical.length} saltati)`
                        }
                      </button>
                    )}
                  </div>
                </div>

                {/* Homonym Review Banner */}
                {rowsNeedsReview.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800/50 flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
                        <i className="fas fa-user-check text-sm"></i>
                      </div>
                      <div className="text-xs">
                        <div className="font-bold text-amber-950 dark:text-amber-200 flex items-center gap-2 flex-wrap">
                          <span>Omonimie / Codici non corrispondenti da verificare ({rowsNeedsReview.length})</span>
                          <span className="px-2 py-0.5 rounded-full bg-amber-200 dark:bg-amber-800/60 text-amber-900 dark:text-amber-200 text-[10px] font-black uppercase">
                            Verifica richiesta
                          </span>
                        </div>
                        <p className="text-amber-800 dark:text-amber-300/90 mt-0.5 leading-relaxed">
                          Trovati <strong>{rowsNeedsReview.length}</strong> tiratori con stesso nome e cognome nel database ma codice tiratore assente o diverso (es. cacciatori da GestGare). Clicca <strong>&quot;Verifica&quot;</strong> su ogni riga per associare il profilo corretto, aggiungerlo come nuovo o saltarlo.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRowStatusFilter('review')}
                      className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-[#ffffff] font-bold text-[11px] uppercase tracking-wider transition-all shadow-sm"
                    >
                      Mostra ({rowsNeedsReview.length})
                    </button>
                  </div>
                )}

                {/* Auto-registration Banner for Unregistered Shooters */}
                {rowsUnregistered.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800/50 flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-8 h-8 rounded-lg bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-300 flex items-center justify-center shrink-0 mt-0.5">
                        <i className="fas fa-user-plus text-sm"></i>
                      </div>
                      <div className="text-xs">
                        <div className="font-bold text-purple-900 dark:text-purple-200 flex items-center gap-2">
                          <span>Nuovi Tiratori Rilevati ({rowsUnregistered.length})</span>
                          <span className="px-2 py-0.5 rounded-full bg-purple-200 dark:bg-purple-800/60 text-purple-800 dark:text-purple-200 text-[10px] font-black uppercase">
                            Auto-registrazione disponibile
                          </span>
                        </div>
                        <p className="text-purple-700 dark:text-purple-300/90 mt-0.5 leading-relaxed">
                          Nel file Excel sono presenti <strong>{rowsUnregistered.length}</strong> tiratori non ancora registrati a portale. Cliccando su <strong>"Salva Risultati"</strong> verranno creati automaticamente e associati ai relativi punteggi, oppure puoi cliccare su <strong>"Auto-registra {rowsUnregistered.length} Tiratori"</strong> per registrarli subito a database.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={autoRegistering}
                      onClick={handleAutoRegisterUnregisteredShootters}
                      className="shrink-0 px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-[#ffffff] font-bold text-[11px] uppercase tracking-wider transition-all shadow-sm"
                    >
                      {autoRegistering ? 'In corso...' : 'Registra ora'}
                    </button>
                  </div>
                )}

                {/* Team Formations Overview Banner */}
                {parsedTeamGroups.length > 0 && (
                  <div className="p-4 rounded-2xl bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/50 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-blue-200/60 dark:border-blue-800/50 pb-2">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-blue-600 text-[#ffffff] flex items-center justify-center text-xs shadow-sm">
                          <i className="fas fa-users"></i>
                        </div>
                        <span className="font-black text-xs text-blue-950 dark:text-blue-200 uppercase tracking-wider">
                          Squadre Rilevate nel File ({parsedTeamGroups.length})
                        </span>
                      </div>
                      <span className="text-[11px] text-blue-800 dark:text-blue-200 font-bold bg-blue-100/70 dark:bg-blue-900/50 px-2.5 py-1 rounded-full w-fit">
                        {parsedRows.length} tiratori assegnati alle rispettive squadre
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
                      {parsedTeamGroups.map((grp: any, gIdx: number) => {
                        const teamScore = grp.shooters.reduce((sum: number, s: any) => sum + (s.scores || []).reduce((a: number, b: number) => a + b, 0), 0);
                        const unregisteredInTeam = grp.shooters.filter((s: any) => !s.userId).length;
                        return (
                          <div key={gIdx} className="p-3 rounded-xl bg-[#ffffff] dark:bg-neutral-950 border border-blue-100 dark:border-neutral-800 shadow-sm flex flex-col justify-between hover:border-blue-300 dark:hover:border-blue-700 transition-all">
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="font-black text-xs text-neutral-900 dark:text-[#ffffff] truncate" title={grp.teamName}>
                                {grp.teamName}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/50 text-blue-800 dark:text-blue-300 text-[9px] font-black shrink-0">
                                {grp.teamType || 'Regioni'}
                              </span>
                            </div>
                            <div className="mt-2 pt-2 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-[11px]">
                              <span className="text-neutral-500 dark:text-neutral-400 font-medium">{grp.shooters.length} tiratori</span>
                              <span className="font-black text-neutral-900 dark:text-[#ffffff]">Tot: {teamScore}</span>
                            </div>
                            {unregisteredInTeam > 0 && (
                              <div className="mt-1.5 text-[10px] text-purple-700 dark:text-purple-400 font-black flex items-center gap-1">
                                <i className="fas fa-user-plus text-[9px]"></i>
                                <span>{unregisteredInTeam} nuovo da auto-creare</span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Multi-sheet Tabs if multiple sheets found */}
                {availableSheets.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-neutral-200 dark:border-neutral-800">
                    <span className="text-[11px] font-black uppercase tracking-wider text-neutral-400 mr-1 shrink-0">Fogli:</span>
                    <button
                      type="button"
                      onClick={() => setSelectedSheetFilter('all')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all shrink-0 ${selectedSheetFilter === 'all' ? 'bg-neutral-900 dark:bg-neutral-100 text-[#ffffff] dark:text-neutral-900' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'}`}
                    >
                      Tutti i fogli ({parsedRows.length})
                    </button>
                    {availableSheets.map(s => (
                      <button
                        key={s.name}
                        type="button"
                        onClick={() => setSelectedSheetFilter(s.name)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all shrink-0 ${selectedSheetFilter === s.name ? 'bg-neutral-900 dark:bg-neutral-100 text-[#ffffff] dark:text-neutral-900' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'}`}
                      >
                        {s.name} ({s.count})
                      </button>
                    ))}
                  </div>
                )}

                {/* Status Filter Pills */}
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-black uppercase tracking-wider text-neutral-400 mr-1">Filtra:</span>
                    <button
                      type="button"
                      onClick={() => setRowStatusFilter('all')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${rowStatusFilter === 'all' ? 'bg-orange-600 text-[#ffffff] shadow-sm' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'}`}
                    >
                      Tutti ({parsedRows.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRowStatusFilter('to_save')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${rowStatusFilter === 'to_save' ? 'bg-blue-600 text-[#ffffff] shadow-sm' : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 border border-blue-200 dark:border-blue-800/50'}`}
                    >
                      Da Salvare ({rowsToSave.length})
                    </button>
                    {rowsNeedsReview.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setRowStatusFilter('review')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${rowStatusFilter === 'review' ? 'bg-amber-600 text-[#ffffff] shadow-sm' : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-300 dark:border-amber-800/50'}`}
                      >
                        Omonimie ({rowsNeedsReview.length})
                      </button>
                    )}
                    {rowsUnregistered.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setRowStatusFilter('unregistered')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${rowStatusFilter === 'unregistered' ? 'bg-purple-600 text-[#ffffff] shadow-sm' : 'bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 hover:bg-purple-100 dark:hover:bg-purple-900/50 border border-purple-200 dark:border-purple-800/50'}`}
                      >
                        Nuovi da Registrare ({rowsUnregistered.length})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setRowStatusFilter('identical')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${rowStatusFilter === 'identical' ? 'bg-emerald-600 text-[#ffffff] shadow-sm' : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-800/50'}`}
                    >
                      Identici / Saltati ({rowsIdentical.length})
                    </button>
                    {rowsWithErrors.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setRowStatusFilter('errors')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${rowStatusFilter === 'errors' ? 'bg-red-600 text-[#ffffff] shadow-sm' : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/50 border border-red-200 dark:border-red-800/50'}`}
                      >
                        Errori ({rowsWithErrors.length})
                      </button>
                    )}
                  </div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
                    Visualizzati <strong>{displayedParsedRows.length}</strong> di {parsedRows.length}
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-950/40 custom-scrollbar">
                  <table className="w-full text-left border-collapse min-w-[950px]">
                    <thead>
                      <tr className="border-b border-neutral-200 dark:border-neutral-800 text-[10px] uppercase tracking-widest text-neutral-600 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-900">
                        <th className="p-3 font-black text-center w-28">Stato Salvataggio</th>
                        <th className="p-3 font-black">Tiratore</th>
                        <th className="p-3 font-black text-center">Codice</th>
                        <th className="p-3 font-black text-center">Email</th>
                        <th className="p-3 font-black">Società / Categoria / Qualifica</th>
                        {Array.from({ length: Math.max(eventSeriesCount, ...parsedRows.map(r => r.scores?.length || 0)) }).map((_, i) => (
                          <th key={i} className="p-3 font-black text-center w-14">{i >= eventSeriesCount ? 'S.FIN' : `S${i + 1}`}</th>
                        ))}
                        <th className="p-3 font-black text-center w-14">Shoot-Off</th>
                        <th className="p-3 font-black text-center w-20">Preferenza</th>
                        <th className="p-3 font-black text-center w-36">Azioni</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayedParsedRows.map((row) => {
                        const rowKey = row._rowId || String(row.index);
                        const isManuallySkipped = Boolean(row.isManuallySkipped);
                        const needsReview = !isManuallySkipped && Boolean(row.needsHomonymReview);
                        const hasErrors = !isManuallySkipped && row.errors.some((e: string) => !isNonBlockingMessage(e));
                        const hasVariation = !isManuallySkipped && (row.isModified || row.errors.some((e: string) => e.startsWith("Variazione:")));
                        const isIdentical = !isManuallySkipped && row.isIdentical;
                        const isUnregistered = !isManuallySkipped && !needsReview && (!row.userFound || row.saveAction === 'auto_register');

                        return (
                          <tr key={rowKey} className={`border-b border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100/60 dark:hover:bg-neutral-800/40 transition-colors ${isManuallySkipped ? 'bg-neutral-100/70 dark:bg-neutral-900/50 opacity-65' : needsReview ? 'bg-amber-50 dark:bg-amber-950/20 border-l-4 border-l-amber-500' : hasErrors ? 'bg-red-500/5' : hasVariation ? 'bg-amber-500/5 border-l-2 border-l-amber-500' : isIdentical ? 'bg-emerald-50/30 dark:bg-emerald-950/15' : isUnregistered ? 'bg-purple-50/30 dark:bg-purple-950/15' : ''}`}>
                            <td className="p-3 text-center">
                              {isManuallySkipped ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-[10px] font-black uppercase" title="Riga saltata manualmente dall'admin. Non verrà salvata.">
                                  <i className="fas fa-ban text-xs text-neutral-500"></i>
                                  <span>Saltato</span>
                                </span>
                              ) : needsReview ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-[10px] font-black uppercase" title={row.errors.join('\n')}>
                                  <i className="fas fa-user-check text-xs text-amber-600 dark:text-amber-400"></i>
                                  <span>Omonimia ({row.homonymCandidates?.length || 1})</span>
                                </span>
                              ) : hasErrors ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-100 dark:bg-red-900/50 text-red-700 dark:text-red-300 text-[10px] font-black uppercase" title={row.errors.join('\n')}>
                                  <i className="fas fa-exclamation-circle text-xs"></i>
                                  <span>Errore</span>
                                </span>
                              ) : isIdentical ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-[10px] font-black uppercase" title="Risultato identico al database. Verrà saltato per risparmiare traffico dati.">
                                  <i className="fas fa-check-double text-xs text-emerald-600 dark:text-emerald-400"></i>
                                  <span>Saltato</span>
                                </span>
                              ) : isUnregistered ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-100 dark:bg-purple-900/50 text-purple-800 dark:text-purple-300 text-[10px] font-black uppercase" title="Tiratore non registrato: verrà creato automaticamente al salvataggio.">
                                  <i className="fas fa-user-plus text-xs text-purple-600 dark:text-purple-400"></i>
                                  <span>Da Creare</span>
                                </span>
                              ) : hasVariation ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 text-[10px] font-black uppercase" title="Punteggio modificato. Verrà aggiornato nel database.">
                                  <i className="fas fa-sync text-xs text-amber-600 dark:text-amber-400"></i>
                                  <span>Aggiorna</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-900/50 text-blue-800 dark:text-blue-300 text-[10px] font-black uppercase" title="Nuovo risultato. Verrà salvato nel database.">
                                  <i className="fas fa-plus-circle text-xs text-blue-600 dark:text-blue-400"></i>
                                  <span>Nuovo</span>
                                </span>
                              )}
                            </td>
                            <td className="p-3">
                              <div className={`font-black text-neutral-900 dark:text-[#ffffff] text-xs flex flex-wrap items-center gap-1.5 ${hasVariation ? 'underline decoration-amber-500 decoration-2 underline-offset-4' : ''}`}>
                                <span>{row.surname} {row.name}</span>
                                {row.homonymResolution === 'matched' && !isManuallySkipped && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-[9px] font-black uppercase">
                                    Verificato
                                  </span>
                                )}
                                {row.homonymResolution === 'created' && !isManuallySkipped && (
                                  <span className="px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/50 text-blue-800 dark:text-blue-300 text-[9px] font-black uppercase">
                                    Creato
                                  </span>
                                )}
                                {row.teamName && (
                                  <span className="px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/50 text-blue-800 dark:text-blue-300 text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1">
                                    <i className="fas fa-users text-[8px]"></i>
                                    {row.teamName}
                                  </span>
                                )}
                                {row._sheetSource && availableSheets.length > 1 && (
                                  <span className="px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 text-[9px] font-normal">
                                    {row._sheetSource}
                                  </span>
                                )}
                              </div>
                              {!isManuallySkipped && row.errors.length > 0 && (
                                <div className="mt-1 space-y-0.5">
                                  {row.errors.map((err: string, eIdx: number) => (
                                    <div key={eIdx} className={`text-[9.5px] font-bold leading-snug ${err.startsWith("OMONIMIA:") ? 'text-amber-700 dark:text-amber-300 font-black' : err.startsWith("ATTENZIONE:") ? 'text-amber-700 dark:text-amber-400' : err.startsWith("Variazione:") ? 'text-amber-700 dark:text-amber-300 font-black' : err.startsWith("INFO:") ? 'text-purple-700 dark:text-purple-300' : 'text-red-700 dark:text-red-400'}`}>
                                      • {err}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="p-3 text-center font-mono text-xs text-neutral-600 dark:text-neutral-300 font-bold">
                              {row.shooterCode || <span className="text-[10px] font-sans italic text-neutral-400">assente</span>}
                            </td>
                            <td className="p-3 text-center text-xs text-neutral-500 dark:text-neutral-400">{row.email}</td>
                            <td className="p-3 text-xs">
                              <div className="text-neutral-800 dark:text-neutral-200 font-bold">{row.society}</div>
                              <div className="flex gap-1 mt-1">
                                <span className="px-1.5 py-0.5 rounded bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800/40 text-[9px] font-black">{row.category}</span>
                                {row.qualification && (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/40 text-[9px] font-black">{row.qualification}</span>
                                )}
                              </div>
                            </td>
                            {row.scores.map((s: number, sIdx: number) => (
                              <td key={sIdx} className="p-3 text-center font-black text-sm text-neutral-950 dark:text-[#ffffff]" title={row.seriesFields && row.seriesFields[sIdx] ? `Serie ${sIdx + 1} - Campo ${row.seriesFields[sIdx]}` : `Serie ${sIdx + 1}`}>{s}</td>
                            ))}
                            <td className="p-3 text-center font-black text-sm text-amber-600 dark:text-amber-400">{row.shootOff !== null && row.shootOff !== undefined ? row.shootOff : 0}</td>
                            <td className="p-3 text-center text-[10px] font-black uppercase text-neutral-500 dark:text-neutral-400">
                              {row.rankingPreference === 'qualifica' ? 'Qualifica' : 'Categoria'}
                            </td>
                            <td className="p-3 text-center">
                              <div className="flex items-center justify-center gap-1.5 flex-wrap">
                                {isManuallySkipped ? (
                                  <button
                                    type="button"
                                    onClick={() => handleRestoreImportRow(rowKey)}
                                    className="px-2.5 py-1.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-[#ffffff] text-[9px] font-black uppercase tracking-wider border border-emerald-200 dark:border-emerald-800/50 transition-all flex items-center gap-1 shadow-sm"
                                    title="Ripristina questa riga nell'importazione"
                                  >
                                    <i className="fas fa-undo text-[8px]"></i>
                                    <span>Ripristina</span>
                                  </button>
                                ) : needsReview ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setHomonymSearchTerm('');
                                        setHomonymModalRowId(rowKey);
                                      }}
                                      className="px-2.5 py-1.5 rounded bg-amber-500 text-[#ffffff] hover:bg-amber-600 text-[9px] font-black uppercase tracking-wider transition-all flex items-center gap-1 shadow-sm"
                                      title="Verifica omonimie, associa a un tiratore esistente o creane uno nuovo"
                                    >
                                      <i className="fas fa-user-check text-[9px]"></i>
                                      <span>Verifica</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleSkipImportRow(rowKey)}
                                      className="px-2 py-1.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-600 hover:text-[#ffffff] text-[9px] font-black uppercase tracking-wider border border-neutral-200 dark:border-neutral-700 transition-all flex items-center gap-1 shadow-sm"
                                      title="Salta questa riga senza eliminarla"
                                    >
                                      <span>Salta</span>
                                    </button>
                                  </>
                                ) : !row.userFound && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleCreateUserInline(rowKey)}
                                      className="px-2.5 py-1.5 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-300 hover:bg-blue-600 hover:text-[#ffffff] text-[9px] font-black uppercase tracking-wider border border-blue-200 dark:border-blue-800/50 transition-all flex items-center gap-1 shadow-sm"
                                      title="Registra Tiratore a database con questi dati Excel"
                                    >
                                      <i className="fas fa-user-plus text-[9px]"></i>
                                      <span>Crea</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleSkipImportRow(rowKey)}
                                      className="px-2 py-1.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-600 hover:text-[#ffffff] text-[9px] font-black uppercase tracking-wider border border-neutral-200 dark:border-neutral-700 transition-all flex items-center gap-1 shadow-sm"
                                      title="Salta questa riga senza eliminarla"
                                    >
                                      <span>Salta</span>
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setParsedRows(prev => prev.filter(r => (r._rowId || String(r.index)) !== rowKey));
                                    triggerToast("Riga rimossa dall'importazione.", "info");
                                  }}
                                  className="px-2 py-1.5 rounded bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-[#ffffff] text-[9px] font-black uppercase tracking-wider border border-red-200 dark:border-red-800/50 transition-all flex items-center gap-1 shadow-sm"
                                  title="Escludi definitivamente questa riga dall'importazione"
                                >
                                  <i className="fas fa-trash text-[8px]"></i>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center mb-5 gap-3">
              <h3 className="text-base sm:text-lg font-black text-neutral-900 dark:text-[#ffffff] tracking-tight whitespace-nowrap">
                {event.status === 'validated' ? t('pdf_final_ranking') : (readOnly ? t('pdf_general_ranking') : t('pdf_provisional_ranking'))}
              </h3>
              
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full xl:w-auto">
                {/* Search Shooter Input */}
                <div className="relative flex-1 min-w-[200px] sm:max-w-[280px]">
                  <i className="fas fa-search pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 text-xs"></i>
                  <input 
                    type="text" 
                    placeholder={t('search_shooter_ranking_placeholder')} 
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full h-[40px] bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl pl-9 pr-9 text-sm text-neutral-900 dark:text-[#ffffff] focus:outline-none focus:border-orange-500 transition-colors placeholder:text-neutral-400 font-medium"
                  />
                  {searchTerm && (
                    <button
                      onClick={() => setSearchTerm('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center text-neutral-400 hover:text-orange-600 rounded-full transition-colors"
                    >
                      <i className="fas fa-times-circle text-sm"></i>
                    </button>
                  )}
                </div>

                <div className="flex items-center p-1 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-100/80 dark:bg-neutral-900 overflow-x-auto no-scrollbar gap-0.5 shrink-0">
                  <button
                    onClick={() => setViewMode('generale')}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors ${viewMode === 'generale' ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
                  >
                    {t('all_results_view')}
                  </button>
                  <button
                    onClick={() => {
                      setViewMode('categoria');
                      if (!selectedCategory && categories.length > 0) {
                        setSelectedCategory(categories[0] as string);
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors ${viewMode === 'categoria' ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
                  >
                    {t('category')}
                  </button>
                  <button
                    onClick={() => {
                      setViewMode('qualifica');
                      if (!selectedQualification && qualifications.length > 0) {
                        setSelectedQualification(qualifications[0] as string);
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors ${viewMode === 'qualifica' ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
                  >
                    {t('qualification')}
                  </button>
                  {hasSocietyRanking && (
                    <button
                      onClick={() => setViewMode('societa')}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors ${viewMode === 'societa' ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
                    >
                      {t('society_label')}
                    </button>
                  )}
                  {hasTeamRanking && (
                    <button
                      onClick={() => setViewMode('squadre')}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors ${viewMode === 'squadre' ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
                    >
                      {t('teams_label')}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {viewMode === 'categoria' && categories.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-5">
                {categories.map(cat => (
                  <button
                    key={cat as string}
                    onClick={() => setSelectedCategory(cat as string)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-colors border ${selectedCategory === cat ? 'bg-orange-50 dark:bg-orange-950/30 border-orange-500 text-[#c2410c] dark:text-[#fb923c]' : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:border-neutral-400 dark:hover:border-neutral-600'}`}
                  >
                    {cat as string}
                  </button>
                ))}
              </div>
            )}

            {viewMode === 'qualifica' && qualifications.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-5">
                {qualifications.map(qual => (
                  <button
                    key={qual as string}
                    onClick={() => setSelectedQualification(qual as string)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-colors border ${selectedQualification === qual ? 'bg-orange-50 dark:bg-orange-950/30 border-orange-500 text-[#c2410c] dark:text-[#fb923c]' : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:border-neutral-400 dark:hover:border-neutral-600'}`}
                  >
                    {qual as string}
                  </button>
                ))}
              </div>
            )}
            
            {loading ? (
              <div className="flex justify-center items-center h-32">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-orange-500"></div>
              </div>
            ) : viewMode === 'squadre' ? (
              <TeamManager 
                event={event} 
                results={results} 
                users={Array.from(new Map([...users, ...results.map(r => ({
                  id: r.user_id,
                  name: r.user_name,
                  surname: r.user_surname,
                  society: r.society_at_time || r.society,
                  category: r.category_at_time || r.category,
                  qualification: getShooterQualification(r)
                }))].map(u => [u.id, u])).values())}
                teams={teams} 
                token={token} 
                onTeamsUpdate={fetchData}
                readOnly={readOnly}
                currentUser={user}
                allSocieties={societies}
              />
            ) : viewMode === 'societa' ? (
              societyRanking.length === 0 ? (
                <div className="text-center py-12 text-neutral-500 dark:text-neutral-400">
                  <i className="fas fa-users text-4xl mb-3 opacity-50"></i>
                  <p>{t('no_societies_found_in_results')}</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Regolamento Classifica Società */}
                  <div className="bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 p-4 rounded-xl text-xs text-neutral-600 dark:text-neutral-400 flex items-start gap-3 shadow-sm">
                    <div className="w-8 h-8 rounded-lg bg-orange-500/10 text-orange-500 flex items-center justify-center border border-orange-500/20 shrink-0">
                      <i className="fas fa-info-circle text-sm"></i>
                    </div>
                    <div>
                      <p className="font-bold text-neutral-900 dark:text-neutral-200 uppercase tracking-widest text-[10px] mb-1">
                        {language === 'it' ? 'Regolamento Classifica Società TAV' : 'TAV Club Ranking Policy'}
                      </p>
                      <p className="leading-relaxed">
                        {language === 'it' 
                          ? 'I punteggi societari sono calcolati sommando i 3 migliori risultati dei tiratori appartenenti alla stessa società. È consentito al massimo un solo tiratore di categoria Eccellenza (E) o 1ª Categoria (1*). Le categorie inferiori (2ª, 3ª, ecc.) possono sostituire i tiratori delle categorie superiori se ottengono un punteggio migliore.'
                          : 'Club scores are calculated by summing the top 3 results of shooters from the same club. A maximum of one shooter from the "Eccellenza" (E) or "1ª Categoria" (1*) category is allowed per team. Shooters from lower categories can replace higher ones if they achieve a better score.'}
                      </p>
                    </div>
                  </div>

                  {societyRanking.map((soc, idx) => (
                    <div key={soc.societyName} className="bg-[#ffffff] dark:bg-neutral-900/60 rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden shadow-sm">
                      <div className="flex items-center justify-between p-4 bg-neutral-50 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800">
                        <div className="flex items-center gap-4">
                          <div className="w-8 h-8 rounded-full bg-orange-500/15 text-orange-600 dark:text-orange-400 flex items-center justify-center font-black text-lg border border-orange-500/30">
                            {idx + 1}
                          </div>
                          <h4 className="text-lg font-bold text-neutral-900 dark:text-[#ffffff] uppercase tracking-widest">{soc.societyName}</h4>
                        </div>
                        <div className="text-2xl font-black text-orange-500">
                          {soc.totalScore} <span className="text-xs text-neutral-500 dark:text-neutral-400 uppercase tracking-widest font-normal">pt</span>
                        </div>
                      </div>
                      <div className="p-4 bg-[#ffffff] dark:bg-neutral-950/40">
                        <h5 className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-widest mb-3">{t('top_3_results_label')}</h5>
                        <div className="space-y-2">
                          {soc.shooters.map((shooter, sIdx) => (
                            <div key={shooter.id} className="flex justify-between items-center p-2.5 rounded-lg bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
                              <div className="flex items-center gap-3">
                                <span className="text-neutral-500 dark:text-neutral-400 font-black text-xs">{sIdx + 1}.</span>
                                <span className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">{shooter.user_surname} {shooter.user_name}</span>
                                <div className="flex items-center gap-1">
                                  {formatDisplayValue(shooter.category_at_time || shooter.category, 'category') && (
                                    <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-black border ${ (event.ranking_preference_override || shooter.ranking_preference_override || shooter.ranking_preference || 'categoria') === 'categoria' ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30' : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border-neutral-300 dark:border-neutral-700'}`}>
                                      {formatDisplayValue(shooter.category_at_time || shooter.category, 'category')}
                                    </span>
                                  )}
                                  {formatDisplayValue(shooter.category_at_time || shooter.category, 'category') && formatDisplayValue(getShooterQualification(shooter), 'qualification') && (
                                    <span className="text-neutral-400 dark:text-neutral-600 text-[10px]">/</span>
                                  )}
                                  {formatDisplayValue(getShooterQualification(shooter), 'qualification') && (
                                    <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-black border ${ (event.ranking_preference_override || shooter.ranking_preference_override || shooter.ranking_preference || 'categoria') === 'qualifica' ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700'}`}>
                                      {formatDisplayValue(getShooterQualification(shooter), 'qualification')}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="font-black text-neutral-900 dark:text-[#ffffff]">
                                {shooter.totalscore}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : filteredResults.length === 0 ? (
              <div className="text-center py-12 text-neutral-500 dark:text-neutral-400">
                <i className="fas fa-clipboard-list text-4xl mb-3 opacity-50"></i>
                <p>{t('no_results')}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-neutral-800 text-[9px] sm:text-[10px] uppercase tracking-widest text-neutral-500 dark:text-neutral-400">
                      <th className="p-2 sm:p-3 font-black">{t('pos_short')}</th>
                      <th className="p-2 sm:p-3 font-black text-center">PETT</th>
                      <th className="p-2 sm:p-3 font-black">{t('shooter')}</th>
                      <th className="p-2 sm:p-3 font-black">{t('cat_qua')}</th>
                      {Array.from({ length: maxSeriesCount }).map((_, i) => (
                        <th key={i} className="p-2 sm:p-3 font-black text-center">{i >= eventSeriesCount ? 'S.FIN' : `S${i + 1}`}</th>
                      ))}
                      <th className="p-2 sm:p-3 font-black text-right">{t('total')}</th>
                      <th className="p-2 sm:p-3 font-black text-right">{t('shootoff')}</th>
                      {!readOnly && event.status !== 'validated' && <th className="p-2 sm:p-3 font-black text-center">{t('actions')}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredResults.map((r, idx) => {
                      const rCat = r.category_at_time || r.category;
                      const rQual = getShooterQualification(r);
                      
                      // Priority: Event Override > Competition Override > Shooter Preference
                      let effectivePref = event.ranking_preference_override || r.ranking_preference_override || r.ranking_preference || 'categoria';
                      if (effectivePref === 'qualifica' && !rQual) {
                        effectivePref = 'categoria';
                      }
                      const isOverridden = !!(event.ranking_preference_override || r.ranking_preference_override);
                      
                      if (r.is_registered_only) {
                        return (
                          <tr key={`reg-${r.registration_id}`} className="border-b border-neutral-200/70 dark:border-neutral-800/60 bg-neutral-50/70 dark:bg-neutral-900/30">
                            <td className="p-2 sm:p-3 text-neutral-500 dark:text-neutral-400 font-bold text-xs sm:text-sm">-</td>
                            <td className="p-2 sm:p-3 text-center text-orange-500 font-black text-xs">
                              {r.bib_number || '-'}
                            </td>
                            <td className="p-2 sm:p-3 text-neutral-700 dark:text-neutral-300 font-medium text-xs sm:text-sm">
                              <div className="flex flex-col">
                                <span>{r.user_surname} {r.user_name}</span>
                                {r.shooter_code && (
                                  <span className="text-[9px] font-bold text-orange-500 uppercase tracking-widest mt-0.5">{r.shooter_code}</span>
                                )}
                              </div>
                            </td>
                            <td className="p-2 sm:p-3 text-neutral-500 dark:text-neutral-400 text-[9px] sm:text-[10px]">
                              <div className="flex items-center gap-1">
                                {formatDisplayValue(r.category, 'category') && (
                                  <span className={`px-1.5 py-0.5 rounded ${r.registration_type !== 'Qualifica' && r.registration_type !== 'Per Qualifica' ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400 font-bold border border-orange-500/30' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400'}`}>
                                    {formatDisplayValue(r.category, 'category')}
                                  </span>
                                )}
                                {formatDisplayValue(r.category, 'category') && formatDisplayValue(getShooterQualification(r), 'qualification') && (
                                  <span className="text-neutral-300 dark:text-neutral-700">/</span>
                                )}
                                {formatDisplayValue(getShooterQualification(r), 'qualification') && (
                                  <span className={`px-1.5 py-0.5 rounded ${r.registration_type === 'Qualifica' || r.registration_type === 'Per Qualifica' ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400 font-bold border border-orange-500/30' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400'}`}>
                                    {formatDisplayValue(getShooterQualification(r), 'qualification')}
                                  </span>
                                )}
                                {!formatDisplayValue(r.category, 'category') && !formatDisplayValue(getShooterQualification(r), 'qualification') && <span>-</span>}
                              </div>
                            </td>
                            {Array.from({ length: maxSeriesCount }).map((_, i) => (
                              <td key={i} className="p-2 sm:p-3 text-center text-neutral-400 dark:text-neutral-600">-</td>
                            ))}
                            <td className="p-2 sm:p-3 text-right text-neutral-400 dark:text-neutral-600 font-bold">-</td>
                            <td className="p-2 sm:p-3 text-right text-neutral-400 dark:text-neutral-600">-</td>
                            {!readOnly && event.status !== 'validated' && (
                              <td className="p-2 sm:p-3 text-center">
                                  <button
                                    onClick={() => {
                                      if (r.user_id) {
                                        setSelectedUserId(r.user_id.toString());
                                        setEditingResultId(null);
                                        // Reset form for new result
                                        const numSeries = Math.ceil((event.targets || 100) / targetsPerSeries);
                                        setSeries(Array(numSeries).fill('0'));
                                        setDetailedScores(Array.from({ length: numSeries }, () => []));
                                        setShootOff('');
                                        setExpandedSeries(null);
                                        
                                        // Auto-fill ranking preference from registration
                                        if (r.registration_type === 'Per Qualifica') {
                                          setRankingPreference('qualifica');
                                        } else {
                                          setRankingPreference('categoria');
                                        }
                                        
                                        setIsDirty(true);
                                        // Scroll to form on mobile
                                        const form = document.getElementById('result-form');
                                        if (form) form.scrollIntoView({ behavior: 'smooth' });
                                      }
                                    }}
                                    className="p-2 text-orange-500 hover:bg-orange-500/10 rounded-lg transition-colors"
                                    title={t('insert_result_label')}
                                  >
                                  <i className="fas fa-plus-circle"></i>
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      }

                      return (
                        <React.Fragment key={r.id}>
                          <tr className="border-b border-neutral-200/70 dark:border-neutral-800/60 hover:bg-neutral-50 dark:hover:bg-neutral-900/40 transition-colors">
                            <td className="p-2 sm:p-3 text-neutral-900 dark:text-[#ffffff] font-bold text-xs sm:text-sm whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5">
                                <span>{idx + 1}</span>
                                {getPrizeStatus(r) && (
                                  <span
                                    className="inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-400/60 text-amber-600 dark:text-amber-300 text-[9px] font-black leading-none"
                                    title="A premio (P)"
                                  >
                                    P
                                  </span>
                                )}
                              </span>
                            </td>
                            <td className="p-2 sm:p-3 text-center text-orange-500 font-black text-xs sm:text-sm">
                              {r.bib_number || '-'}
                            </td>
                            <td className="p-2 sm:p-3 text-neutral-900 dark:text-[#ffffff] font-medium text-xs sm:text-sm">
                              <div className="flex flex-col">
                                <div className="flex items-center gap-2">
                                  {r.user_surname} {r.user_name}
                                  {isOverridden && (
                                    <i className="fas fa-exclamation-triangle text-[10px] text-orange-500" title={`Classifica forzata a ${effectivePref}`}></i>
                                  )}
                                </div>
                                {r.shooter_code && (
                                  <span className="text-[9px] font-bold text-orange-500 uppercase tracking-widest mt-0.5">{r.shooter_code}</span>
                                )}
                              </div>
                            </td>
                            <td className="p-2 sm:p-3 text-neutral-500 dark:text-neutral-400 text-[9px] sm:text-[10px]">
                              <div className="flex items-center gap-1">
                                {formatDisplayValue(rCat, 'category') && (
                                  <span className={`px-1.5 py-0.5 rounded ${effectivePref === 'categoria' ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400 font-bold border border-orange-500/30' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400'}`}>
                                    {formatDisplayValue(rCat, 'category')}
                                  </span>
                                )}
                                {formatDisplayValue(rCat, 'category') && formatDisplayValue(rQual, 'qualification') && (
                                  <span className="text-neutral-300 dark:text-neutral-700">/</span>
                                )}
                                {formatDisplayValue(rQual, 'qualification') && (
                                  <span className={`px-1.5 py-0.5 rounded ${effectivePref === 'qualifica' ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400 font-bold border border-orange-500/30' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400'}`}>
                                    {formatDisplayValue(rQual, 'qualification')}
                                  </span>
                                )}
                                {!formatDisplayValue(rCat, 'category') && !formatDisplayValue(rQual, 'qualification') && <span>-</span>}
                              </div>
                            </td>
                          {Array.from({ length: maxSeriesCount }).map((_, i) => (
                            <td key={i} className={`p-2 sm:p-3 font-mono text-[11px] sm:text-sm text-center ${r.scores && r.scores[i] === maxSeriesScore ? 'text-red-500 font-black' : 'text-neutral-700 dark:text-neutral-300'}`}>
                              {r.scores && r.scores[i] !== undefined ? r.scores[i] : '-'}
                            </td>
                          ))}
                          <td className="p-2 sm:p-3 text-orange-500 font-black text-right">
                            <div className="flex items-center justify-end gap-2">
                              <span className="text-sm sm:text-base">{r.totalscore}</span>
                              {r.detailedScores && r.detailedScores.some((s: any) => s && s.length > 0) && (
                                <button 
                                  onClick={() => setExpandedResultId(expandedResultId === r.id ? null : r.id)}
                                  className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700 hover:text-neutral-900 dark:hover:text-[#ffffff] flex items-center justify-center transition-colors ml-1 sm:ml-2"
                                  title={t('hits_detail')}
                                >
                                  <i className={`fas fa-chevron-${expandedResultId === r.id ? 'up' : 'down'} text-[8px] sm:text-[10px]`}></i>
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="p-2 sm:p-3 text-neutral-500 dark:text-neutral-400 font-bold text-right text-xs sm:text-sm">{r.shoot_off !== null ? r.shoot_off : '-'}</td>
                          {!readOnly && event.status !== 'validated' && (
                            <td className="p-2 sm:p-3 text-center">
                              <div className="flex items-center justify-center gap-2">
                                <button 
                                  onClick={() => handleEditResult(r)}
                                  disabled={event.status === 'validated'}
                                  className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center transition-colors ${event.status === 'validated' ? 'bg-neutral-100 dark:bg-neutral-800 text-neutral-400 dark:text-neutral-600 cursor-not-allowed' : 'bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-500 hover:bg-blue-600 hover:text-[#ffffff]'}`}
                                  title="Modifica"
                                >
                                  <i className="fas fa-edit text-xs sm:text-sm"></i>
                                </button>
                                <button 
                                  onClick={() => handleDeleteResult(r.id)}
                                  disabled={event.status === 'validated'}
                                  className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center transition-colors ${event.status === 'validated' ? 'bg-neutral-100 dark:bg-neutral-800 text-neutral-400 dark:text-neutral-600 cursor-not-allowed' : 'bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-500 hover:bg-red-600 hover:text-[#ffffff]'}`}
                                  title="Elimina"
                                >
                                  <i className="fas fa-trash-alt text-xs sm:text-sm"></i>
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                        {expandedResultId === r.id && (
                          <tr className="bg-neutral-50 dark:bg-neutral-900/40 border-b border-neutral-200 dark:border-neutral-800/60">
                            <td colSpan={(readOnly || event.status === 'validated') ? 6 + maxSeriesCount : 7 + maxSeriesCount} className="p-4">
                              <div className="space-y-3">
                                {r.scores.map((score: number, sIdx: number) => {
                                  // Use detailed scores if available, otherwise generate default dots based on score
                                  const dScore = (r.detailedScores && r.detailedScores[sIdx] && r.detailedScores[sIdx].length > 0) 
                                    ? r.detailedScores[sIdx] 
                                    : Array.from({ length: targetsPerSeries }, (_, i) => i < score);
                                  
                                  return (
                                    <div key={sIdx} className="flex flex-col gap-2 p-3 bg-[#ffffff] dark:bg-neutral-900/70 rounded-xl border border-neutral-200 dark:border-neutral-800">
                                      <div className="flex justify-between items-center px-1">
                                        <div className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">
                                          {sIdx >= eventSeriesCount ? 'S. Fin.' : `Serie ${sIdx + 1}`}{r.seriesFields && r.seriesFields[sIdx] ? ` - Campo ${r.seriesFields[sIdx]}` : ''}
                                        </div>
                                        <div className="text-sm font-black text-orange-500">{score}<span className="text-[8px] text-neutral-500 dark:text-neutral-400 ml-0.5">/{maxSeriesScore}</span></div>
                                      </div>
                                      <div className="flex flex-wrap gap-4 items-end">
                                        {(() => {
                                          const layoutInfo = getSeriesLayout(event.discipline as Discipline);
                                          let absIdx = 0;
                                          return layoutInfo.layout.map((count, gIdx) => (
                                            <div key={gIdx} className="flex flex-col gap-1">
                                              <span className="text-[7px] text-neutral-500 dark:text-neutral-400 font-black uppercase tracking-tight opacity-70 leading-none">{layoutInfo.label.charAt(0)}{gIdx + 1}</span>
                                              <div className="flex gap-0.5">
                                                {Array.from({ length: count }).map(() => {
                                                  const tIdx = absIdx++;
                                                  const hit = dScore[tIdx];
                                                  return (
                                                    <div 
                                                      key={tIdx} 
                                                      className={`w-2 h-2 rounded-full border ${getSmallDotColors(hit)} shadow-sm`}
                                                      title={`P${tIdx + 1}: ${hit ? 'Colpito' : 'Zero'}`}
                                                    >
                                                    </div>
                                                  );
                                                })}
                                              </div>
                                            </div>
                                          ));
                                        })()}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </td>
                          </tr>
                        )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>

        {/* Floating Refresh Button */}
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[1050]">
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => fetchResultsAndTeams(false)}
            disabled={loading}
            className="flex items-center gap-2 px-6 py-3 rounded-full bg-[#ffffff]/95 dark:bg-neutral-900/95 backdrop-blur-md border border-neutral-200 dark:border-neutral-800 shadow-2xl text-neutral-700 dark:text-neutral-200 hover:text-neutral-900 dark:hover:text-[#ffffff] transition-all font-bold uppercase tracking-widest text-[10px] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <i className={`fas fa-sync-alt ${loading ? 'fa-spin' : ''}`}></i>
            <span>{loading ? t('loading_short') : t('refresh')}</span>
          </motion.button>
        </div>
      </div>
      {/* PDF Preview Modal */}
      <AnimatePresence>
        {showPDFPreview && pdfUrl && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[1060] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-5xl h-[90vh] flex flex-col overflow-hidden shadow-2xl"
            >
              <div className="p-6 border-b border-neutral-200 dark:border-neutral-800 flex justify-between items-center bg-neutral-50 dark:bg-neutral-950/60">
                <div>
                  <h3 className="text-xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight">Anteprima PDF</h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 uppercase tracking-widest mt-1">Verifica il documento prima di scaricarlo</p>
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => generatePDF(true)}
                    className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-[#ffffff] font-black text-xs uppercase tracking-widest transition-all active:scale-95 shadow-sm"
                  >
                    <i className="fas fa-download"></i>
                    Scarica Ora
                  </button>
                  <button
                    onClick={closePDFPreview}
                    className="w-10 h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700 flex items-center justify-center transition-all"
                  >
                    <i className="fas fa-times"></i>
                  </button>
                </div>
              </div>
              
              <div className="flex-1 bg-neutral-100 dark:bg-neutral-950 p-2 sm:p-4 overflow-hidden relative">
                {!pdfUrl && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-neutral-500 dark:text-neutral-400 gap-3">
                    <i className="fas fa-circle-notch fa-spin text-3xl text-orange-500"></i>
                    <p className="text-xs uppercase tracking-widest font-black">Caricamento Anteprima...</p>
                  </div>
                )}
                {pdfUrl && (
                  <div className="w-full h-full">
                    <object 
                      key={pdfUrl}
                      data={`${pdfUrl}#toolbar=0&navpanes=0&scrollbar=1`} 
                      type="application/pdf"
                      className="w-full h-full rounded-xl border border-neutral-200 dark:border-neutral-800"
                    >
                      <div className="w-full h-full flex flex-col items-center justify-center bg-[#ffffff] dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 p-8 text-center">
                        <i className="fas fa-file-pdf text-5xl text-red-500 mb-4"></i>
                        <h4 className="text-neutral-900 dark:text-[#ffffff] font-bold mb-2">L'anteprima non può essere visualizzata</h4>
                        <p className="text-neutral-500 dark:text-neutral-400 text-sm mb-6 max-w-md">Il tuo browser non supporta la visualizzazione dei PDF integrata. Puoi comunque scaricare il file per visualizzarlo.</p>
                        <button
                          onClick={() => generatePDF(true)}
                          className="px-8 py-3 rounded-xl bg-orange-600 hover:bg-orange-500 text-[#ffffff] font-black text-sm uppercase tracking-widest transition-all shadow-sm"
                        >
                          Scarica il PDF
                        </button>
                      </div>
                    </object>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {showQuickAddShooter && (
        <QuickAddShooterModal
          token={token}
          currentUser={user}
          societies={societies}
          initialDetails={quickAddInitialDetails || undefined}
          onClose={() => {
            setShowQuickAddShooter(false);
            setQuickAddInitialDetails(null);
            setCreatingForRowId(null);
          }}
          onSuccess={(newUser) => {
            const updatedUsers = [...users, newUser];
            setUsers(updatedUsers);
            setSelectedUserId(newUser.id);
            setIsDirty(true);
            setShowQuickAddShooter(false);
            if (parsedRows.length > 0) {
              if (creatingForRowId) {
                const updatedRows = parsedRows.map(r => {
                  if ((r._rowId || String(r.index)) === creatingForRowId) {
                    return {
                      ...r,
                      manualMatchedUserId: newUser.id,
                      userId: newUser.id,
                      userFound: true,
                      needsHomonymReview: false,
                      isManuallySkipped: false,
                      homonymResolution: 'created' as const,
                      shooterCode: (newUser.shooter_code || r.shooterCode || '').toUpperCase(),
                      email: newUser.email || r.email
                    };
                  }
                  return r;
                });
                if (parsedTeamGroups.length > 0) {
                  setParsedTeamGroups(prev => prev.map(grp => ({
                    ...grp,
                    shooters: grp.shooters.map((s: any) => {
                      const sRowId = `team_row_${s.index}_${s.shooterCode || s.surname}`;
                      if (sRowId === creatingForRowId) {
                        return { ...s, userId: newUser.id, userFound: true, needsHomonymReview: false, shooterCode: (newUser.shooter_code || s.shooterCode || '').toUpperCase() };
                      }
                      return s;
                    })
                  })));
                }
                reEvaluateParsedRows(updatedUsers, updatedRows);
              } else {
                reEvaluateParsedRows(updatedUsers);
              }
            }
            setQuickAddInitialDetails(null);
            setCreatingForRowId(null);
          }}
        />
      )}

      {/* Homonym Verification Modal */}
      {homonymModalRowId && (() => {
        const targetRow = parsedRows.find(r => (r._rowId || String(r.index)) === homonymModalRowId);
        if (!targetRow) return null;
        const candidates: any[] = targetRow.homonymCandidates || [];
        const candidateIds = new Set(candidates.map(c => String(c.id)));
        const searchClean = normalizePersonToken(homonymSearchTerm);
        const extraMatches = searchClean.length >= 2
          ? users.filter(u => {
              if (candidateIds.has(String(u.id))) return false;
              const hay = `${u.surname || ''} ${u.name || ''} ${u.shooter_code || ''} ${u.society || ''} ${u.email || ''}`.toLowerCase();
              return hay.includes(searchClean);
            }).slice(0, 8)
          : [];
        const excelTotal = (targetRow.scores || []).reduce((a: number, b: number) => a + (Number(b) || 0), 0);
        const rowKey = targetRow._rowId || String(targetRow.index);

        const renderCandidateCard = (cand: any, isExactHomonym: boolean) => {
          const isHunter = Boolean(cand.is_cacciatore);
          const isAmateur = Boolean(cand.is_amatore);
          const candCode = (cand.shooter_code || cand.shooterCode || '').trim();
          const sameSociety = targetRow.society && cand.society && normalizePersonToken(targetRow.society) === normalizePersonToken(cand.society);
          return (
            <div
              key={cand.id}
              className="p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-900 hover:border-amber-400 dark:hover:border-amber-500/60 hover:bg-amber-50/40 dark:hover:bg-amber-950/20 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-black text-sm text-neutral-900 dark:text-[#ffffff]">
                    {cand.surname} {cand.name}
                  </span>
                  {isHunter && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-[9px] font-black uppercase">Cacciatore</span>
                  )}
                  {isAmateur && (
                    <span className="px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-900/50 text-sky-800 dark:text-sky-300 text-[9px] font-black uppercase">Amatore</span>
                  )}
                  {user?.role !== 'society' && cand.status === 'preloaded' && (
                    <span className="px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-[9px] font-black uppercase">Precaricato</span>
                  )}
                  {!candCode && (
                    <span className="px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-900/50 text-red-700 dark:text-red-300 text-[9px] font-black uppercase">Senza Codice</span>
                  )}
                  {sameSociety && (
                    <span className="px-1.5 py-0.5 rounded bg-orange-100 dark:bg-orange-900/50 text-orange-800 dark:text-orange-300 text-[9px] font-black uppercase">Stessa Società</span>
                  )}
                  {!isExactHomonym && (
                    <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/50 text-indigo-800 dark:text-indigo-300 text-[9px] font-black uppercase">Ricerca</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-neutral-600 dark:text-neutral-400">
                  <span>
                    <strong className="text-neutral-700 dark:text-neutral-300">Cod. DB:</strong>{' '}
                    <span className="font-mono font-bold text-neutral-900 dark:text-[#ffffff]">{candCode || '—'}</span>
                  </span>
                  {cand.society && (
                    <span><strong className="text-neutral-700 dark:text-neutral-300">Società:</strong> {cand.society}</span>
                  )}
                  {(cand.category || cand.qualification) && (
                    <span>
                      <strong className="text-neutral-700 dark:text-neutral-300">Cat/Qual:</strong> {[cand.category, cand.qualification].filter(Boolean).join(' · ')}
                    </span>
                  )}
                  {cand.email && (
                    <span className="text-neutral-500 dark:text-neutral-400 truncate max-w-[220px]">{cand.email}</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleAssociateHomonym(rowKey, cand)}
                className="shrink-0 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-[#ffffff] text-[11px] font-black uppercase tracking-wider transition-all shadow-sm flex items-center justify-center gap-1.5"
              >
                <i className="fas fa-link text-[10px]"></i>
                <span>Associa</span>
              </button>
            </div>
          );
        };

        return createPortal(
          <div className="fixed inset-0 z-[1080] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
            <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
              <div className="px-6 py-4 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-800/50 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500 text-[#ffffff] flex items-center justify-center shadow-sm shrink-0">
                    <i className="fas fa-user-check"></i>
                  </div>
                  <div>
                    <h3 className="text-base font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight leading-none">
                      Verifica Omonimia Tiratore
                    </h3>
                    <p className="text-xs text-amber-800 dark:text-amber-300 mt-1 font-medium">
                      Il codice tiratore non corrisponde: scegli se associare a un profilo esistente, creare un nuovo utente o saltare la riga.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setHomonymModalRowId(null);
                    setHomonymSearchTerm('');
                  }}
                  className="w-8 h-8 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/40 text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] flex items-center justify-center transition-colors"
                >
                  <i className="fas fa-times"></i>
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-5 bg-neutral-50/70 dark:bg-neutral-950/40">
                <div className="p-4 rounded-2xl bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-sm">
                  <div className="text-[10px] font-black uppercase tracking-widest text-neutral-400 mb-2">
                    Dati dal file Excel
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-black text-base text-neutral-900 dark:text-[#ffffff]">
                      {targetRow.surname} {targetRow.name}
                    </div>
                    <div className="px-2.5 py-1 rounded-lg bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800/50 text-orange-800 dark:text-orange-300 text-xs font-black">
                      Totale: {excelTotal} ({(targetRow.scores || []).join(' / ')})
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-3 text-xs text-neutral-600 dark:text-neutral-400">
                    <div>
                      <span className="text-[10px] font-black uppercase text-neutral-400 block">Codice Excel</span>
                      <span className="font-mono font-bold text-neutral-900 dark:text-[#ffffff]">
                        {targetRow.rawShooterCode || 'Assente in Excel'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-black uppercase text-neutral-400 block">Società</span>
                      <span className="font-bold text-neutral-800 dark:text-neutral-200">{targetRow.society || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-black uppercase text-neutral-400 block">Cat / Qualifica</span>
                      <span className="font-bold text-neutral-800 dark:text-neutral-200">
                        {[targetRow.category, targetRow.qualification].filter(Boolean).join(' · ') || '—'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="text-[10px] font-black uppercase tracking-widest text-neutral-500 dark:text-neutral-400">
                    Omonimie trovate nel database ({candidates.length})
                  </div>
                  {candidates.length > 0 ? (
                    <div className="space-y-2">
                      {candidates.map(cand => renderCandidateCard(cand, true))}
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-[#ffffff] dark:bg-neutral-900 border border-dashed border-neutral-300 dark:border-neutral-700 text-xs text-neutral-500 dark:text-neutral-400 text-center">
                      Nessun omonimo esatto trovato.
                    </div>
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                  <label className="text-[10px] font-black uppercase tracking-widest text-neutral-500 dark:text-neutral-400 block">
                    Oppure cerca un altro tiratore nel database
                  </label>
                  <div className="relative">
                    <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 text-xs"></i>
                    <input
                      type="text"
                      value={homonymSearchTerm}
                      onChange={e => setHomonymSearchTerm(e.target.value)}
                      placeholder="Cerca per cognome, nome, codice o società..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-900 dark:text-[#ffffff] focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  {extraMatches.length > 0 && (
                    <div className="space-y-2 pt-1">
                      {extraMatches.map(cand => renderCandidateCard(cand, false))}
                    </div>
                  )}
                </div>
              </div>

              <div className="px-6 py-4 bg-[#ffffff] dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSkipImportRow(rowKey)}
                  className="px-4 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 font-black text-[11px] uppercase tracking-wider transition-all flex items-center gap-1.5"
                >
                  <i className="fas fa-ban text-[10px]"></i>
                  <span>Salta questa riga</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setHomonymModalRowId(null);
                      setHomonymSearchTerm('');
                    }}
                    className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800 font-bold text-[11px] uppercase tracking-wider transition-all"
                  >
                    Chiudi
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCreateUserInline(rowKey)}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-[#ffffff] font-black text-[11px] uppercase tracking-wider transition-all shadow-sm flex items-center gap-1.5"
                  >
                    <i className="fas fa-user-plus text-[10px]"></i>
                    <span>Aggiungi come nuovo</span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {/* Import Error Modal */}
      <AnimatePresence>
        {importErrorDetail && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[1070] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-xl flex flex-col overflow-hidden shadow-2xl p-6 relative text-left"
            >
              <div className="flex items-center gap-4 text-red-500 mb-4">
                <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center text-xl shrink-0">
                  <i className="fas fa-exclamation-triangle"></i>
                </div>
                <div>
                  <h3 className="text-lg font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-wider">Errore Importazione</h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">L'operazione non è andata a buon fine</p>
                </div>
              </div>
              
              <div className="mb-6 border-t border-neutral-200 dark:border-neutral-800 pt-4">
                <p className="text-sm text-neutral-700 dark:text-neutral-300 mb-3">Si è verificato il seguente errore durante l'elaborazione del documento:</p>
                <div className="relative">
                  <textarea
                    readOnly
                    value={importErrorDetail}
                    className="w-full h-32 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3 text-neutral-900 dark:text-neutral-200 font-mono text-xs focus:outline-none focus:border-red-500 resize-none select-text"
                  />
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(importErrorDetail);
                      triggerToast("Errore copiato negli appunti!", "success");
                    }}
                    className="absolute bottom-2 right-2 px-3 py-1 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all"
                  >
                    <i className="fas fa-copy mr-1"></i> Copia Errore
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-3">
                <button
                  onClick={() => setImportErrorDetail(null)}
                  className="px-6 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-[#ffffff] border border-neutral-200 dark:border-neutral-700 font-black text-xs uppercase tracking-widest transition-all"
                >
                  Chiudi
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  return inline ? resultsUi : createPortal(resultsUi, document.body);
};

export default EventResultsManager;
