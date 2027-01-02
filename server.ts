import express from 'express';
import cors from 'cors';
import compression from 'compression';
import { Pool } from 'pg';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import cookieParser from 'cookie-parser';
import path from 'path';
import fs from 'fs';

import nodemailer from 'nodemailer';
import crypto from 'crypto';
import webpush from 'web-push';
import cron from 'node-cron';
import { GoogleGenAI, Type } from '@google/genai';
import { Worker } from 'node:worker_threads';
import zlib from 'node:zlib';
import { normalizeTvSettings } from './lib/tvSettings';
import {
  normalizeLeadNumber,
  compactCartridgeText,
} from './lib/cartridgeUtils';
import {
  maskEmail,
  maskPhone,
  isMaskedValue,
  isFitavPlaceholderEmail,
} from './lib/privacyMask';
import {
  initCommunityTables,
  registerCommunityRoutes,
} from './lib/communityRoutes';

let aiInstance: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  if (!aiInstance) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY environment variable is required but missing. Please configure it in your Settings.');
    }
    aiInstance = new GoogleGenAI({
      apiKey: apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return aiInstance;
}

async function callGeminiWithRetry(
  apiCall: (ai: GoogleGenAI) => Promise<any>,
  maxRetries = 5,
  initialDelay = 2000
) {
  let lastError;
  for (let i = 0; i < maxRetries; i++) {
    try {
      const ai = getGeminiClient();
      return await apiCall(ai);
    } catch (err: any) {
      lastError = err;
      const errorMessage = typeof err === 'string' ? err : (err.message || '');
      const errorCode = err.status || (err.error && err.error.code);
      
      const isRetryable = 
        errorMessage.includes('503') || 
        errorMessage.includes('429') || 
        errorMessage.includes('UNAVAILABLE') ||
        errorCode === 503 || 
        errorCode === 429;
      
      if (isRetryable && i < maxRetries - 1) {
        // Calculate exponential backoff
        let waitTime = initialDelay * Math.pow(2, i);
        
        // Try to extract recommended retry delay from error message (e.g. "retry in 7.7s")
        const retryMatch = errorMessage.match(/retry in ([\d\.]+)s/);
        if (retryMatch) {
          const seconds = parseFloat(retryMatch[1]);
          waitTime = Math.max(waitTime, Math.ceil(seconds * 1000) + 1000);
        }

        // Check for structured RetryInfo in error details
        if (err.error?.details) {
          const retryInfo = err.error.details.find((d: any) => d['@type'] === 'type.googleapis.com/google.rpc.RetryInfo');
          if (retryInfo?.retryDelay) {
            const seconds = parseFloat(retryInfo.retryDelay.replace('s', ''));
            waitTime = Math.max(waitTime, Math.ceil(seconds * 1000) + 1000);
          }
        }

        console.warn(`Gemini API error (retryable): ${errorMessage}. Waiting ${waitTime}ms before retry ${i + 2}/${maxRetries}...`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

// import { createServer as createViteServer } from 'vite'; // Removed top-level import

const app = express();
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT) || 3000;

const SERVER_BOOT_ID = crypto.randomBytes(16).toString('hex');
let cachedBuildHash = 'dev';
let cachedBuildKey = '';
const getCurrentClientBuildHash = (): string => {
  try {
    const distIndex = path.resolve(process.cwd(), 'dist/index.html');
    const rootIndex = path.resolve(process.cwd(), 'index.html');
    const targetPath = fs.existsSync(distIndex)
      ? distIndex
      : fs.existsSync(rootIndex)
        ? rootIndex
        : '';
    if (!targetPath) return cachedBuildHash;
    const stat = fs.statSync(targetPath);
    const key = `${targetPath}:${stat.mtimeMs}:${stat.size}`;
    if (key !== cachedBuildKey) {
      const contents = fs.readFileSync(targetPath, 'utf8');
      cachedBuildHash = crypto.createHash('md5').update(contents).digest('hex');
      cachedBuildKey = key;
    }
  } catch (err) {
    console.error('Error computing build hash:', err);
  }
  return cachedBuildHash;
};
getCurrentClientBuildHash();

// 1. IMMEDIATE HEALTH CHECK (Must be first)
app.get('/ping', (_req, res) => res.send('pong'));

const JWT_SECRET = process.env.JWT_SECRET || (() => {
  console.warn('⚠️ JWT_SECRET non configurata: uso di una chiave casuale temporanea in memoria.');
  return crypto.randomBytes(32).toString('hex');
})();

const escapeHtml = (str: any): string => {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

const stripPosterForList = (posterUrl: any, apiPath: string): string | null => {
  if (!posterUrl || typeof posterUrl !== 'string') return null;
  if (posterUrl.startsWith('data:application/pdf')) return `${apiPath}?type=pdf`;
  if (posterUrl.startsWith('data:')) return apiPath;
  return posterUrl;
};

const stripLogoForList = (logo: any, societyId: number | string): string | null => {
  if (!logo || typeof logo !== 'string') return null;
  if (logo.startsWith('data:')) return `/api/societies/${encodeURIComponent(String(societyId))}/logo`;
  return logo;
};

const stripSponsorLogoForList = (logo: any, societyId: number | string): string | null => {
  if (!logo || typeof logo !== 'string') return null;
  if (logo.startsWith('data:')) return `/api/societies/${encodeURIComponent(String(societyId))}/sponsor-logo`;
  return logo;
};

const stripSeriesImagesForList = (rawSeriesImages: any, compId: string): (string | null)[] | undefined => {
  if (!rawSeriesImages) return undefined;
  try {
    const arr = typeof rawSeriesImages === 'string' ? JSON.parse(rawSeriesImages) : rawSeriesImages;
    if (!Array.isArray(arr)) return undefined;
    return arr.map((img: any, idx: number) => {
      if (!img || typeof img !== 'string') return null;
      if (img.startsWith('data:')) return `/api/competitions/${encodeURIComponent(compId)}/series-image/${idx}`;
      return img;
    });
  } catch {
    return undefined;
  }
};

const sendMediaResponse = (res: any, dataOrUrl: string | null | undefined, cacheControl: string) => {
  if (!dataOrUrl || typeof dataOrUrl !== 'string') {
    return res.status(404).send('Not found');
  }
  if (!dataOrUrl.startsWith('data:')) {
    return res.redirect(dataOrUrl);
  }
  const commaIdx = dataOrUrl.indexOf(',');
  if (commaIdx === -1) {
    return res.status(404).send('Invalid media');
  }
  const header = dataOrUrl.slice(5, commaIdx);
  const base64Data = dataOrUrl.slice(commaIdx + 1);
  const mime = header.split(';')[0] || 'application/octet-stream';
  const isBase64 = header.includes(';base64');
  const buf = isBase64 ? Buffer.from(base64Data, 'base64') : Buffer.from(decodeURIComponent(base64Data), 'utf8');
  res.setHeader('Content-Type', mime);
  res.setHeader('Cache-Control', cacheControl);
  return res.send(buf);
};

const isAllowedOrigin = (origin: string): boolean => {
  if (!origin) return false;
  if (process.env.APP_URL && origin === process.env.APP_URL.replace(/\/+$/, '')) return true;
  try {
    const parsed = new URL(origin);
    const hostname = parsed.hostname.toLowerCase();
    if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
    if (hostname === 'clayperformance.it' || hostname === 'www.clayperformance.it') return true;
    if (hostname.endsWith('.railway.app') || hostname.endsWith('.up.railway.app')) return true;
    if (hostname.endsWith('.run.app') || hostname.endsWith('.aistudio.google.com') || hostname.endsWith('.usercontent.goog')) return true;
  } catch {
    return false;
  }
  return false;
};

const getSafeAppUrl = (host?: string): string => {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  if (host && /^[a-zA-Z0-9.-]+(:\d+)?$/.test(host)) {
    const proto = host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https';
    return `${proto}://${host}`;
  }
  return 'https://www.clayperformance.it';
};

const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();
const createRateLimiter = (keyPrefix: string, maxRequests: number, windowMs: number) => {
  return (req: any, res: any, next: any) => {
    const now = Date.now();
    if (rateLimitBuckets.size > 5000) {
      for (const [k, v] of rateLimitBuckets.entries()) {
        if (v.resetAt <= now) rateLimitBuckets.delete(k);
      }
    }
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${clientIp}`;
    const current = rateLimitBuckets.get(key);
    if (!current || current.resetAt <= now) {
      rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (current.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Troppi tentativi. Riprova tra qualche minuto.',
        message: 'Troppi tentativi. Riprova tra qualche minuto.'
      });
    }
    current.count++;
    next();
  };
};
const authLoginLimiter = createRateLimiter('auth_login', 15, 15 * 60 * 1000);
const authRegisterLimiter = createRateLimiter('auth_register', 8, 60 * 60 * 1000);
const authResendLimiter = createRateLimiter('auth_resend', 5, 15 * 60 * 1000);
const settingsUnlockLimiter = createRateLimiter('settings_unlock', 10, 15 * 60 * 1000);
const contactRevealLimiter = createRateLimiter('contact_reveal', 40, 10 * 60 * 1000);

const normalizeCategoryBackend = (catStr: any): string => {
  if (!catStr) return 'N/D';
  const upper = catStr.toString().toUpperCase().trim();
  if (!upper || upper === 'N/D' || upper === 'ND' || upper === '-') return 'N/D';
  if (upper === 'CACCIATORE' || upper === 'CACC' || upper === 'CA' || upper.startsWith('CACC')) return 'Cacciatore';
  if (upper === 'AMATORE' || upper === 'AM') return 'Amatore';
  if (upper === 'ECCELLENZA' || upper === 'E') return 'E';
  if (upper.includes('PRIMA') || upper === '1' || upper === '1^' || upper === '1*' || upper === '1ª' || upper === '1°') return '1*';
  if (upper.includes('SECONDA') || upper === '2' || upper === '2^' || upper === '2*' || upper === '2ª' || upper === '2°') return '2*';
  if (upper.includes('TERZA') || upper === '3' || upper === '3^' || upper === '3*' || upper === '3ª' || upper === '3°') return '3*';
  return upper;
};

const normalizeDisciplineBackend = (disc: any): string => {
  if (!disc) return '';
  const s = String(disc).trim();
  const upper = s.toUpperCase();
  const clean = upper.replace(/\s*\(.*?\)\s*/g, '').trim();

  if (
    upper === 'ALLENAMENTO' ||
    clean === 'ALLENAMENTO' ||
    upper === 'TRAINING' ||
    upper === 'ALLENAMENTO / PRATICA'
  ) {
    return 'Allenamento';
  }

  if (upper === 'DCK' || clean === 'DCK' || clean.includes('DOPPIETTO')) {
    return 'DCK';
  }

  if (upper === 'ES' || clean === 'ES' || clean.includes('ENGLISH SPORTING')) {
    return 'ES';
  }

  if (
    upper === 'CK' ||
    upper === 'CS' ||
    clean === 'CK' ||
    clean === 'CS' ||
    clean.includes('COMPAK')
  ) {
    return 'CK';
  }

  if (
    upper === 'PC' ||
    upper === 'PK' ||
    clean === 'PC' ||
    clean === 'PK' ||
    upper.includes('(PC)') ||
    clean.includes('CLUB CUP')
  ) {
    return 'PC';
  }

  if (
    upper === 'SP' ||
    upper === 'PV' ||
    clean === 'SP' ||
    clean === 'PV' ||
    clean.includes('SPORTING') ||
    clean.includes('PERCORSO')
  ) {
    return 'SP';
  }

  if (
    upper === 'SK ISSF' ||
    upper === 'SK_ISSF' ||
    clean === 'SK ISSF' ||
    clean === 'SK_ISSF' ||
    clean.includes('SKEET ISSF')
  ) {
    return 'SK ISSF';
  }

  if (upper === 'SK' || clean === 'SK' || clean.includes('SKEET')) {
    return 'SK';
  }

  if (upper === 'DT' || clean === 'DT' || clean.includes('DOUBLE TRAP')) {
    return 'DT';
  }

  if (upper === 'TR1' || upper === 'TA' || upper === 'T1' || clean === 'TR1' || clean === 'TA' || clean === 'T1' || clean.includes('TRAP 1')) {
    return 'TR1';
  }

  if (upper === 'FU' || clean === 'FU' || clean.includes('UNIVERSALE') || clean.includes('UNIVERSAL')) {
    return 'FU';
  }

  if (
    upper === 'FO' ||
    clean === 'FO' ||
    clean.includes('FOSSA OLIMPICA') ||
    clean.includes('OLYMPIC TRAP') ||
    clean === 'TRAP'
  ) {
    return 'FO';
  }

  if (upper === 'TC' || clean === 'TC' || clean.includes('COMBINATO') || clean.includes('COMBINED')) {
    return 'TC';
  }

  if (upper === 'EL' || clean === 'EL' || clean.includes('ELICA') || clean.includes('HELICE')) {
    return 'EL';
  }

  if (upper === 'MB' || clean === 'MB' || clean.includes('MAKE A BREAK')) {
    return 'MB';
  }

  return s;
};

const normalizeSocietyDisciplinesBackend = (raw: string | null | undefined): string | null => {
  if (!raw) return raw ?? null;
  const normalized = Array.from(
    new Set(
      String(raw)
        .split(',')
        .map((item) => normalizeDisciplineBackend(item))
        .filter(Boolean)
    )
  );
  return normalized.join(',');
};

const isTrapDisciplineBackend = (disc: any): boolean => {
  const norm = normalizeDisciplineBackend(disc);
  return norm === 'FO' || norm === 'FU' || norm === 'TR1' || norm === 'DT';
};

function getCategoryForDisciplineBackend(disciplineCategories: string | null | undefined, disciplineStr: string | null | undefined): string | null {
  if (!disciplineCategories || !disciplineStr) return null;
  const normDisc = normalizeDisciplineBackend(disciplineStr);
  const upperDisc = (normDisc || disciplineStr).toUpperCase();

  let acronyms: string[] = [];
  if (upperDisc === 'DCK' || upperDisc.includes('DOPPIETTO')) {
    acronyms = ['CK', 'CS', 'PC'];
  } else if (upperDisc === 'CK' || upperDisc === 'PC' || upperDisc === 'CS') {
    acronyms = ['CK', 'CS', 'PC'];
  } else if (upperDisc === 'SP' || upperDisc === 'ES' || upperDisc === 'PV') {
    acronyms = ['SP', 'PV', 'ES'];
  } else if (upperDisc === 'DT') {
    acronyms = ['DT'];
  } else if (upperDisc === 'EL') {
    acronyms = ['EL'];
  } else if (upperDisc === 'FO') {
    acronyms = ['FO'];
  } else if (upperDisc === 'FU') {
    acronyms = ['FU'];
  } else if (upperDisc === 'SK ISSF' || upperDisc === 'SK_ISSF') {
    acronyms = ['SK ISSF', 'SK_ISSF', 'SK'];
  } else if (upperDisc === 'SK') {
    acronyms = ['SK', 'SK_ISSF', 'SK ISSF'];
  } else if (upperDisc === 'TR1' || upperDisc === 'TA' || upperDisc === 'T1') {
    acronyms = ['TR1', 'TA', 'T1'];
  } else if (upperDisc === 'TC') {
    acronyms = ['TC'];
  } else {
    acronyms = [upperDisc];
  }

  const parts = String(disciplineCategories).trim().split(/[\s,]+/);
  for (const part of parts) {
    const [d, cat] = part.split(':');
    if (d && cat && cat.trim()) {
      if (acronyms.includes(d.toUpperCase())) {
        return cat.trim();
      }
    }
  }
  return null;
}

/**
 * Resolves a shooter's effective category strictly from `discipline_categories`
 * based on the competition/event discipline.
 * - Cacciatore / Amatore stay unchanged (their single applied category).
 * - Never falls back to the hidden legacy `users.category` field.
 * - Returns 'N/D' when the discipline is missing.
 */
function resolveCategoryForDisciplineBackend(
  userOrRow: any,
  disciplineStr: string | null | undefined
): string {
  if (!userOrRow) return 'N/D';
  if (userOrRow.is_cacciatore) return 'Cacciatore';
  if (userOrRow.is_amatore) return 'Amatore';
  const discCat = getCategoryForDisciplineBackend(userOrRow.discipline_categories, disciplineStr);
  return discCat ? normalizeCategoryBackend(discCat) : 'N/D';
}

const normalizeQualificationBackend = (qual: string | null | undefined): string => {
  if (!qual) return '';
  const upper = String(qual).toUpperCase().trim();
  if (['SENIOR', 'SEN', 'SNR', 'SE'].includes(upper)) return 'Senior';
  if (['VETERANI', 'VET', 'VE', 'V'].includes(upper)) return 'Veterani';
  if (['MASTER', 'MAS', 'MA', 'M'].includes(upper)) return 'Master';
  if (['JUNIOR', 'JUN', 'JUM', 'JUW', 'JU'].includes(upper)) return 'Junior';
  if (['LADY', 'LAD', 'LA', 'L'].includes(upper)) return 'Lady';
  if (['CACCIATORE', 'CA', 'CAC'].includes(upper)) return 'Cacciatore';
  if (['AMATORE', 'AMATORI', 'AMA'].includes(upper)) return 'Amatore';
  return String(qual).trim();
};

const getTargetsPerSeriesBackend = (disciplineStr: string | null | undefined): number => {
  const norm = normalizeDisciplineBackend(disciplineStr);
  if (norm === 'DCK') return 50;
  if (norm === 'DT') return 30;
  if (norm === 'TC') return 20;
  if (norm === 'EL') return 12;
  return 25;
};

const syncEventParticipantPositions = async (eventId: string | null | undefined): Promise<void> => {
  if (!eventId) return;
  try {
    const { rows: eventRows } = await pool.query(
      'SELECT id, discipline, type, ranking_preference_override FROM events WHERE id = $1',
      [eventId]
    );
    if (eventRows.length === 0) return;
    const event = eventRows[0];
    const fallbackTargetsPerSeries = getTargetsPerSeriesBackend(event.discipline);
    const isInternational = event.type === 'Internazionale';

    const { rows: comps } = await pool.query(
      `SELECT
         c.id, c.user_id, c.discipline, c.totalscore, c.scores, c.detailedscores, c.shoot_off,
         c.category_at_time, c.qualification_at_time, c.society_at_time,
         c.ranking_preference, c.ranking_preference_override, c.position,
         u.name as user_name, u.surname as user_surname,
         u.category as user_category, u.discipline_categories, u.is_cacciatore, u.is_amatore,
         u.qualification as user_qualification, u.society as user_society
       FROM competitions c
       JOIN users u ON c.user_id = u.id
       WHERE c.event_id = $1`,
      [eventId]
    );
    if (comps.length === 0) return;

    const parseJsonArray = (val: any): any[] | null => {
      if (!val) return null;
      if (Array.isArray(val)) return val;
      if (typeof val === 'string') {
        try {
          const parsed = JSON.parse(val);
          return Array.isArray(parsed) ? parsed : null;
        } catch {
          return null;
        }
      }
      return null;
    };

    const enriched = comps.map((c: any) => {
      const parsedScores = parseJsonArray(c.scores) || [];
      const parsedDetailed = parseJsonArray(c.detailedscores);
      const totalScore = typeof c.totalscore === 'number' ? c.totalscore : parseInt(String(c.totalscore || 0), 10) || 0;
      const hasShootOff = c.shoot_off !== null && c.shoot_off !== undefined && String(c.shoot_off).trim() !== '';
      const hasPositiveSeries = parsedScores.some((s: any) => Number(s) > 0);
      const hasDetailedTargets = Array.isArray(parsedDetailed) && parsedDetailed.some((s: any) => Array.isArray(s) && s.length > 0);
      const hasResult = totalScore > 0 || hasShootOff || hasPositiveSeries || hasDetailedTargets;

      const discCat = resolveCategoryForDisciplineBackend(
        {
          is_cacciatore: c.is_cacciatore,
          is_amatore: c.is_amatore,
          discipline_categories: c.discipline_categories,
        },
        c.discipline || event.discipline || ''
      );
      const rawCat = c.category_at_time && c.category_at_time !== 'N/D' ? c.category_at_time : discCat;
      const normCat = normalizeCategoryBackend(rawCat);
      const effCat = normCat && normCat !== 'N/D' ? normCat : '';

      const socLower = String(c.society_at_time || c.user_society || '').trim().toLowerCase();
      let effQual = '';
      if (effCat === 'Cacciatore' || socLower === 'cacciatori') {
        effQual = 'Cacciatore';
      } else if (effCat === 'Amatore' || socLower === 'amatori') {
        effQual = 'Amatore';
      } else {
        const rawQual = c.qualification_at_time || c.user_qualification || '';
        if (rawQual && (isInternational || String(rawQual).toUpperCase().trim() !== 'MAN')) {
          effQual = normalizeQualificationBackend(rawQual);
        }
      }

      const rawPref = event.ranking_preference_override || c.ranking_preference_override || c.ranking_preference || 'categoria';
      const effectivePref: 'categoria' | 'qualifica' =
        String(rawPref).toLowerCase().includes('qualific') && effQual ? 'qualifica' : 'categoria';

      return {
        ...c,
        _totalScore: totalScore,
        _parsedDetailed: parsedDetailed,
        _hasResult: hasResult,
        _effCat: effCat,
        _effQual: effQual,
        _effectivePref: effectivePref,
      };
    });

    const sortEventResults = (a: any, b: any) => {
      if (b._totalScore !== a._totalScore) return b._totalScore - a._totalScore;

      const aShootOffRaw = a.shoot_off !== null && a.shoot_off !== undefined && String(a.shoot_off).trim() !== ''
        ? parseInt(String(a.shoot_off), 10)
        : -1;
      const bShootOffRaw = b.shoot_off !== null && b.shoot_off !== undefined && String(b.shoot_off).trim() !== ''
        ? parseInt(String(b.shoot_off), 10)
        : -1;
      const aShootOff = isNaN(aShootOffRaw) ? -1 : aShootOffRaw;
      const bShootOff = isNaN(bShootOffRaw) ? -1 : bShootOffRaw;
      if (bShootOff !== aShootOff) return bShootOff - aShootOff;

      const aDetailed = a._parsedDetailed;
      const bDetailed = b._parsedDetailed;
      if (Array.isArray(aDetailed) && Array.isArray(bDetailed)) {
        const maxSeries = Math.max(aDetailed.length, bDetailed.length);
        for (let sIdx = maxSeries - 1; sIdx >= 0; sIdx--) {
          const aSeries = Array.isArray(aDetailed[sIdx]) ? aDetailed[sIdx] : [];
          const bSeries = Array.isArray(bDetailed[sIdx]) ? bDetailed[sIdx] : [];
          const targetsToCompare = Math.max(aSeries.length, bSeries.length, fallbackTargetsPerSeries);
          for (let tIdx = targetsToCompare - 1; tIdx >= 0; tIdx--) {
            const aHit = aSeries[tIdx] === true;
            const bHit = bSeries[tIdx] === true;
            if (aHit !== bHit) return aHit ? -1 : 1;
          }
        }
      }

      return `${a.user_surname || ''} ${a.user_name || ''}`.localeCompare(`${b.user_surname || ''} ${b.user_name || ''}`);
    };

    const scored = enriched.filter((r: any) => r._hasResult);
    const absolute = [...scored].sort(sortEventResults);
    const byCategory: Record<string, any[]> = {};
    const byQualification: Record<string, any[]> = {};

    for (const r of scored) {
      if (r._effectivePref === 'qualifica' && r._effQual) {
        if (!byQualification[r._effQual]) byQualification[r._effQual] = [];
        byQualification[r._effQual].push(r);
      } else if (r._effCat) {
        if (!byCategory[r._effCat]) byCategory[r._effCat] = [];
        byCategory[r._effCat].push(r);
      } else if (r._effQual) {
        if (!byQualification[r._effQual]) byQualification[r._effQual] = [];
        byQualification[r._effQual].push(r);
      }
    }

    Object.keys(byCategory).forEach((cat) => byCategory[cat].sort(sortEventResults));
    Object.keys(byQualification).forEach((qual) => byQualification[qual].sort(sortEventResults));

    const idsToUpdate: string[] = [];
    const positionsToUpdate: (number | null)[] = [];

    for (const r of enriched) {
      let nextPos: number | null = null;
      if (r._hasResult) {
        let computed = 0;
        if (r._effectivePref === 'categoria' && r._effCat && byCategory[r._effCat]) {
          computed = byCategory[r._effCat].findIndex((x: any) => x.id === r.id) + 1;
        } else if (r._effectivePref === 'qualifica' && r._effQual && byQualification[r._effQual]) {
          computed = byQualification[r._effQual].findIndex((x: any) => x.id === r.id) + 1;
        } else if (r._effCat && byCategory[r._effCat]) {
          computed = byCategory[r._effCat].findIndex((x: any) => x.id === r.id) + 1;
        } else {
          computed = absolute.findIndex((x: any) => x.id === r.id) + 1;
        }
        nextPos = computed > 0 ? computed : null;
      }

      const currentPos = r.position !== null && r.position !== undefined ? Number(r.position) : null;
      if (currentPos !== nextPos) {
        idsToUpdate.push(String(r.id));
        positionsToUpdate.push(nextPos);
      }
    }

    if (idsToUpdate.length > 0) {
      await pool.query(
        `UPDATE competitions AS c
         SET position = v.pos
         FROM UNNEST($1::TEXT[], $2::INTEGER[]) AS v(id, pos)
         WHERE c.id = v.id`,
        [idsToUpdate, positionsToUpdate]
      );
    }
  } catch (err) {
    console.error(`Error syncing participant positions for event ${eventId}:`, err);
  }
};


// Email configuration
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: parseInt(process.env.SMTP_PORT || '587'),
  secure: process.env.SMTP_PORT === '465',
  connectionTimeout: 10000,
  greetingTimeout: 10000,
  socketTimeout: 15000,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

const isResendConfigured = (): boolean => Boolean(String(process.env.RESEND_API_KEY || '').trim());
const isSmtpConfigured = (): boolean => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
const isEmailConfigured = (): boolean => isResendConfigured() || isSmtpConfigured();

const sendAppEmail = async (mailOptions: {
  from?: string;
  replyTo?: string;
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
}) => {
  const fromAddress = mailOptions.from || getMailFrom();
  const replyToAddress = mailOptions.replyTo || getMailReplyTo();

  if (isResendConfigured()) {
    const apiKey = String(process.env.RESEND_API_KEY || '').trim();
    const toList = (Array.isArray(mailOptions.to) ? mailOptions.to : String(mailOptions.to || '').split(','))
      .map((item) => item.trim())
      .filter(Boolean);

    if (toList.length === 0) {
      throw new Error('Nessun destinatario email valido.');
    }

    const payload: Record<string, any> = {
      from: fromAddress,
      to: toList,
      subject: mailOptions.subject,
      html: mailOptions.html,
    };
    if (replyToAddress) payload.reply_to = replyToAddress;
    if (mailOptions.text) payload.text = mailOptions.text;

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      let errMessage = `Resend HTTP ${response.status}`;
      try {
        const errData: any = await response.json();
        errMessage = String(errData?.message || errData?.error || errMessage);
      } catch {
        const txt = await response.text().catch(() => '');
        if (txt) errMessage = txt.slice(0, 200);
      }
      throw new Error(errMessage);
    }

    return await response.json().catch(() => ({ ok: true }));
  }

  return await transporter.sendMail({
    ...mailOptions,
    from: fromAddress,
    replyTo: replyToAddress,
  });
};

// Verify email provider on startup
if (isResendConfigured()) {
  console.log('✅ Email provider ready: Resend HTTPS API');
} else if (process.env.SMTP_HOST) {
  transporter.verify((error, _success) => {
    if (error) {
      console.error('❌ SMTP Connection Error:', error);
    } else {
      console.log('✅ SMTP Server is ready to take our messages');
    }
  });
} else {
  console.warn('⚠️ No email provider configured (set RESEND_API_KEY or SMTP_* variables).');
}

const DEFAULT_CONTACT_EMAIL = 'info@clayperformance.it';

const getMailFrom = () => {
  const fromEnv = process.env.SMTP_FROM;
  if (!fromEnv) return `Clay Performance <${DEFAULT_CONTACT_EMAIL}>`;
  
  // If it's something like "Name (email)", let's format it to "Name <email>"
  const parenMatch = fromEnv.match(/^([^(]+)\(([^)]+)\)$/);
  if (parenMatch) {
    const name = parenMatch[1].trim();
    const email = parenMatch[2].trim();
    return `"${name}" <${email}>`;
  }
  
  // If it doesn't have '<' or '(' but has an '@', we can use it as-is or wrap it.
  if (!fromEnv.includes('<') && fromEnv.includes('@')) {
    const emailMatch = fromEnv.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
    if (emailMatch) {
      const email = emailMatch[1];
      const name = fromEnv.replace(email, '').trim();
      if (name) {
        return `"${name}" <${email}>`;
      }
      return email;
    }
  }
  
  return fromEnv;
};

const getMailReplyTo = () => {
  const replyEnv = String(process.env.SMTP_REPLY_TO || '').trim();
  if (replyEnv && replyEnv.includes('@')) return replyEnv;
  return DEFAULT_CONTACT_EMAIL;
};

const getAdminNotificationEmails = (): string[] => {
  const raw = String(process.env.ADMIN_NOTIFICATION_EMAIL || '').trim();
  if (raw) {
    const parsed = raw
      .split(',')
      .map((item) => item.trim())
      .filter((item) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item));
    if (parsed.length > 0) return parsed;
  }
  return [DEFAULT_CONTACT_EMAIL];
};

const getFitavWeeklyNotificationEmails = (): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  const add = (addr: string) => {
    const clean = String(addr || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  };
  // Always include info@clayperformance.it for the weekly Monday FITAV alignment report
  add(DEFAULT_CONTACT_EMAIL);
  for (const addr of getAdminNotificationEmails()) {
    add(addr);
  }
  return result;
};

const getMostRecentMonday0800Rome = (now: Date = new Date()): Date => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hour12: false,
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }

  const weekdayMap: Record<string, number> = {
    Mon: 0,
    Tue: 1,
    Wed: 2,
    Thu: 3,
    Fri: 4,
    Sat: 5,
    Sun: 6,
  };
  const daysSinceMon = weekdayMap[map.weekday] ?? 0;
  const hour = Number(map.hour === '24' ? 0 : map.hour);
  const backDays = daysSinceMon === 0 && hour < 8 ? 7 : daysSinceMon;

  const romeUtcAsDate = new Date(Date.UTC(Number(map.year), Number(map.month) - 1, Number(map.day) - backDays, 8, 0, 0));
  const offsetParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(romeUtcAsDate);
  const oMap: Record<string, string> = {};
  for (const p of offsetParts) {
    if (p.type !== 'literal') oMap[p.type] = p.value;
  }
  const oHour = Number(oMap.hour === '24' ? 0 : oMap.hour);
  const asUtcMs = Date.UTC(Number(oMap.year), Number(oMap.month) - 1, Number(oMap.day), oHour, Number(oMap.minute), 0);
  const offsetMs = asUtcMs - romeUtcAsDate.getTime();
  return new Date(romeUtcAsDate.getTime() - offsetMs);
};

const FITAV_PLACEHOLDER_DOMAIN = '@noemail.fitav.local';

const isPlaceholderEmail = (email?: string | null): boolean => {
  const clean = String(email || '').trim().toLowerCase();
  return !clean || clean.endsWith(FITAV_PLACEHOLDER_DOMAIN);
};

const makeFitavPlaceholderEmail = (shooterCode: string): string => {
  const cleanCode = String(shooterCode || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'tiratore';
  return `${cleanCode}${FITAV_PLACEHOLDER_DOMAIN}`;
};

const isSafeUserEmailForSend = (email?: string | null): boolean => {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean || !clean.includes('@') || isPlaceholderEmail(clean)) return false;
  return true;
};

const isBlockedForUserEmail = async (email?: string | null): Promise<boolean> => {
  if (!isSafeUserEmailForSend(email)) return true;
  try {
    const { rows } = await pool.query(
      "SELECT status FROM users WHERE LOWER(email) = LOWER($1)",
      [String(email).trim()]
    );
    if (rows.length > 0 && rows.every((r: any) => r.status === 'preloaded')) {
      return true;
    }
  } catch {
    // Domain safety check already passed
  }
  return false;
};

const canSocietyApproveActivationsBackend = async (user: any): Promise<boolean> => {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role !== 'society') return false;
  try {
    const { rows } = await pool.query("SELECT value FROM app_settings WHERE key = 'section_releases' LIMIT 1");
    if (rows.length === 0 || !rows[0]?.value) return false;
    const releases = typeof rows[0].value === 'string' ? JSON.parse(rows[0].value) : rows[0].value;
    const cfg = releases?.society_approve_activations;
    if (!cfg || cfg.globalEnabled !== true) return false;
    const rule = cfg.societa;
    if (!rule || !rule.enabled) return false;
    if (rule.mode === 'all') return true;
    const socNorm = String(user.society || '').trim().toLowerCase();
    return Boolean(
      socNorm &&
      Array.isArray(rule.allowedSocieties) &&
      rule.allowedSocieties.some((s: string) => String(s || '').trim().toLowerCase() === socNorm)
    );
  } catch {
    return false;
  }
};

const canSocietyFitavImportBackend = async (user: any): Promise<boolean> => {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role !== 'society') return false;
  try {
    const { rows } = await pool.query("SELECT value FROM app_settings WHERE key = 'section_releases' LIMIT 1");
    if (rows.length === 0 || !rows[0]?.value) return true;
    const releases = typeof rows[0].value === 'string' ? JSON.parse(rows[0].value) : rows[0].value;
    const cfg = releases?.society_fitav_import;
    if (!cfg || typeof cfg !== 'object') return true;
    if (cfg.globalEnabled === false) return false;
    const rule = cfg.societa;
    if (!rule || !rule.enabled) return false;
    if (rule.mode === 'all') return true;
    const socNorm = String(user.society || '').trim().toLowerCase();
    return Boolean(
      socNorm &&
      Array.isArray(rule.allowedSocieties) &&
      rule.allowedSocieties.some((s: string) => String(s || '').trim().toLowerCase() === socNorm)
    );
  } catch {
    return false;
  }
};

const sendVerificationEmail = async (
  email: string,
  name: string,
  token: string,
  host?: string,
  lang: string = 'it',
  options?: { isApprovedActivation?: boolean }
) => {
  if (await isBlockedForUserEmail(email)) return;
  if (!isEmailConfigured()) {
    console.warn('⚠️ Email configuration missing. Verification email not sent.');
    return;
  }

  const isEn = lang === 'en';
  const isApprovedActivation = Boolean(options?.isApprovedActivation);
  const appUrl = getSafeAppUrl(host);
  const verificationUrl = `${appUrl}/verify-email?token=${encodeURIComponent(token)}`;
  const safeName = escapeHtml(name);

  const subject = isApprovedActivation
    ? (isEn
        ? 'Account Approved — Verify your email - Clay Performance'
        : 'Account approvato — Verifica la tua email - Clay Performance')
    : (isEn
        ? 'Verify your account - Clay Performance'
        : 'Verifica il tuo account - Clay Performance');
  const greeting = isEn ? `Hello ${safeName},` : `Ciao ${safeName},`;
  const welcomeMsg = isApprovedActivation
    ? (isEn
        ? 'Your profile activation request has been approved! To complete the activation and access the platform, confirm your email address by clicking the button below.'
        : 'La tua richiesta di attivazione profilo è stata approvata! Per completare l\'attivazione e accedere alla piattaforma, conferma il tuo indirizzo email cliccando sul tasto qui sotto.')
    : (isEn
        ? 'Welcome to Clay Performance! To activate your account and start tracking your results, confirm your email by clicking the button below.'
        : 'Benvenuto in Clay Performance! Per attivare il tuo account e iniziare a tracciare i tuoi risultati, conferma la tua email cliccando sul tasto qui sotto.');
  
  const btnText = isApprovedActivation
    ? (isEn ? 'CONFIRM EMAIL & ACCESS' : 'CONFERMA EMAIL E ACCEDI')
    : (isEn ? 'VERIFY EMAIL' : 'VERIFICA EMAIL');
  const fallbackMsg = isEn 
    ? 'If the button doesn\'t work, copy and paste this link into your browser:' 
    : 'Se il tasto non funziona, copia e incolla questo link nel tuo browser:';
  const ignoreMsg = isEn 
    ? `If you did not request this registration, you can ignore this email. For support write to ${DEFAULT_CONTACT_EMAIL}.` 
    : `Se non hai richiesto tu questa operazione, puoi ignorare questa email. Per assistenza scrivi a ${DEFAULT_CONTACT_EMAIL}.`;

  const mailOptions = {
    from: getMailFrom(),
    replyTo: getMailReplyTo(),
    to: email,
    subject: subject,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; background-color: #0f172a; color: #ffffff; padding: 40px; border-radius: 24px;">
        <h1 style="color: #ea580c; text-transform: uppercase; font-weight: 900;">Clay Performance</h1>
        <p>${greeting}</p>
        <p>${welcomeMsg}</p>
        <div style="text-align: center;">
          <a href="${verificationUrl}" style="display: inline-block; background-color: #ea580c; color: #ffffff; padding: 16px 32px; text-decoration: none; border-radius: 12px; font-weight: bold; margin: 20px 0;">${btnText}</a>
        </div>
        <p style="font-size: 12px; color: #64748b;">${fallbackMsg}<br>${verificationUrl}</p>
        <hr style="border: none; border-top: 1px solid #1e293b; margin: 20px 0;">
        <p style="font-size: 12px; color: #64748b;">${ignoreMsg}</p>
      </div>
    `,
  };

  try {
    await sendAppEmail(mailOptions);
    console.log(`✅ Verification email sent successfully to: ${email}`);
  } catch (error: any) {
    console.error('❌ CRITICAL: SMTP Error sending verification email:');
    console.error(error.message);
  }
};

const sendFitavWeeklyAlertEmail = async (
  email: string,
  name: string,
  summary: {
    totalUpdates: number;
    totalNew: number;
    totalProtected: number;
    totalAppShooters: number;
    totalAppSocieties: number;
    previewItems: Array<{ status: string; shooter_code: string; fullName: string; society: string; changes?: Array<{ label: string; oldValue: string; newValue: string }> }>;
  },
  host?: string,
  lang: string = 'it'
): Promise<boolean> => {
  if (!isEmailConfigured()) {
    console.warn('⚠️ Email configuration missing. FITAV weekly alert email not sent.');
    return false;
  }

  const appUrl = getSafeAppUrl(host);
  const actionUrl = `${appUrl}/admin`;
  const safeName = escapeHtml(name || 'Admin');
  const isEn = lang === 'en';
  const hasChanges = summary.totalUpdates > 0 || summary.totalNew > 0;

  const subject = hasChanges
    ? (isEn
        ? `FITAV Sync Check: ${summary.totalUpdates} updates, ${summary.totalNew} new shooters`
        : `Allineamento FITAV: ${summary.totalUpdates} da aggiornare, ${summary.totalNew} nuovi tiratori`)
    : (isEn
        ? `FITAV Sync Check: everything up to date (0 updates)`
        : `Allineamento FITAV: tutto allineato (0 aggiornamenti)`);

  const previewRows = summary.previewItems.slice(0, 15).map((item) => {
    const badgeColor = item.status === 'update' ? '#f59e0b' : '#22d3ee';
    const badgeText = item.status === 'update' ? (isEn ? 'UPDATE' : 'AGGIORNA') : (isEn ? 'NEW' : 'NUOVO');
    const detail = item.status === 'update' && Array.isArray(item.changes) && item.changes.length > 0
      ? item.changes.map((c) => `${escapeHtml(c.label)}: ${escapeHtml(c.oldValue || '—')} → ${escapeHtml(c.newValue || '—')}`).join('<br>')
      : escapeHtml(item.society || '—');
    return `
      <tr>
        <td style="padding: 8px 10px; border-bottom: 1px solid #1e293b; font-size: 11px; font-weight: bold; color: ${badgeColor}; white-space: nowrap;">${badgeText}</td>
        <td style="padding: 8px 10px; border-bottom: 1px solid #1e293b; font-size: 12px; color: #f8fafc;">
          <strong>${escapeHtml(item.fullName)}</strong><br>
          <span style="font-family: monospace; font-size: 11px; color: #fb923c;">${escapeHtml(item.shooter_code)}</span>
        </td>
        <td style="padding: 8px 10px; border-bottom: 1px solid #1e293b; font-size: 11px; color: #cbd5e1;">${detail}</td>
      </tr>
    `;
  }).join('');

  const extraCount = (summary.totalUpdates + summary.totalNew) - Math.min(summary.previewItems.length, 15);

  const mailOptions = {
    from: getMailFrom(),
    replyTo: getMailReplyTo(),
    to: email,
    subject,
    html: `
      <div style="font-family: sans-serif; max-width: 680px; margin: 0 auto; background-color: #0f172a; color: #ffffff; padding: 32px; border-radius: 20px; border: 1px solid #1e293b;">
        <h1 style="color: #ea580c; text-transform: uppercase; font-weight: 900; margin: 0 0 8px 0; font-size: 20px;">Clay Performance</h1>
        <h2 style="color: ${hasChanges ? '#22d3ee' : '#34d399'}; text-transform: uppercase; font-weight: 800; margin: 0 0 18px 0; font-size: 16px;">${isEn ? 'Weekly FITAV Database Check' : 'Verifica Settimanale Banca Dati FITAV'}</h2>
        <p style="font-size: 14px; color: #e2e8f0; margin: 0 0 16px 0;">${isEn ? `Hello ${safeName},` : `Ciao ${safeName},`}</p>
        <p style="font-size: 13px; color: #cbd5e1; margin: 0 0 20px 0;">
          ${hasChanges
            ? (isEn
                ? `The automatic weekly comparison against the official FITAV database found records that need review across ${summary.totalAppShooters} shooters and ${summary.totalAppSocieties} clubs in the app.`
                : `Il controllo automatico settimanale rispetto alla Banca Dati ufficiale FITAV ha rilevato differenze su <strong>${summary.totalAppShooters}</strong> tiratori registrati e <strong>${summary.totalAppSocieties}</strong> società presenti in app.`)
            : (isEn
                ? `The automatic weekly comparison against the official FITAV database completed: all ${summary.totalAppShooters} shooters and ${summary.totalAppSocieties} clubs in the app are up to date.`
                : `Il controllo automatico settimanale rispetto alla Banca Dati ufficiale FITAV è stato completato: tutti i <strong>${summary.totalAppShooters}</strong> tiratori registrati e le <strong>${summary.totalAppSocieties}</strong> società presenti in app risultano allineati.`)}
        </p>

        <table style="width: 100%; border-collapse: separate; border-spacing: 8px 0; margin: 0 -8px 20px -8px;">
          <tr>
            <td style="background-color: #1e293b; border: 1px solid rgba(245,158,11,0.35); border-radius: 12px; padding: 14px; text-align: center; width: 33%;">
              <div style="font-size: 24px; font-weight: 900; color: #fbbf24;">${summary.totalUpdates}</div>
              <div style="font-size: 10px; font-weight: 800; color: #94a3b8; text-transform: uppercase; margin-top: 4px;">${isEn ? 'To Update' : 'Da aggiornare'}</div>
            </td>
            <td style="background-color: #1e293b; border: 1px solid rgba(34,211,238,0.35); border-radius: 12px; padding: 14px; text-align: center; width: 33%;">
              <div style="font-size: 24px; font-weight: 900; color: #22d3ee;">${summary.totalNew}</div>
              <div style="font-size: 10px; font-weight: 800; color: #94a3b8; text-transform: uppercase; margin-top: 4px;">${isEn ? 'New Shooters' : 'Nuovi tiratori'}</div>
            </td>
            <td style="background-color: #1e293b; border: 1px solid rgba(129,140,248,0.35); border-radius: 12px; padding: 14px; text-align: center; width: 33%;">
              <div style="font-size: 24px; font-weight: 900; color: #a5b4fc;">${summary.totalProtected}</div>
              <div style="font-size: 10px; font-weight: 800; color: #94a3b8; text-transform: uppercase; margin-top: 4px;">${isEn ? 'Scheduled Protected' : 'Protetti da progr.'}</div>
            </td>
          </tr>
        </table>

        ${previewRows ? `
          <div style="background-color: #020617; border: 1px solid #1e293b; border-radius: 12px; overflow: hidden; margin-bottom: 18px;">
            <table style="width: 100%; border-collapse: collapse;">
              <thead>
                <tr style="background-color: #1e293b;">
                  <th style="padding: 8px 10px; text-align: left; font-size: 10px; color: #94a3b8; text-transform: uppercase;">${isEn ? 'Status' : 'Stato'}</th>
                  <th style="padding: 8px 10px; text-align: left; font-size: 10px; color: #94a3b8; text-transform: uppercase;">${isEn ? 'Shooter' : 'Tiratore'}</th>
                  <th style="padding: 8px 10px; text-align: left; font-size: 10px; color: #94a3b8; text-transform: uppercase;">${isEn ? 'Details' : 'Dettaglio'}</th>
                </tr>
              </thead>
              <tbody>${previewRows}</tbody>
            </table>
          </div>
        ` : ''}

        ${extraCount > 0 ? `<p style="font-size: 11px; color: #94a3b8; margin: 0 0 18px 0;">${isEn ? `...and ${extraCount} more records available in the Admin console.` : `...e altri ${extraCount} nominativi disponibili nella console Admin.`}</p>` : ''}

        <div style="text-align: center; margin: 24px 0 12px 0;">
          <a href="${actionUrl}" style="display: inline-block; background-color: #0891b2; color: #ffffff; padding: 14px 28px; text-decoration: none; border-radius: 12px; font-weight: 900; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em;">
            ${isEn ? 'OPEN FITAV ALIGNMENT' : 'APRI ALLINEAMENTO FITAV'}
          </a>
        </div>
        <p style="font-size: 11px; color: #64748b; text-align: center; margin: 16px 0 0 0;">
          ${isEn
            ? 'No data was modified automatically. Open User Management → FITAV Alignment to review and apply updates together.'
            : 'Nessun dato è stato modificato in automatico. Apri Gestione Utenti → Allineamento FITAV per verificare e applicare gli aggiornamenti insieme.'}
        </p>
      </div>
    `,
  };

  try {
    await sendAppEmail(mailOptions);
    console.log(`✅ FITAV weekly alert email sent to admin: ${email}`);
    return true;
  } catch (error: any) {
    console.error(`❌ SMTP Error sending FITAV weekly alert to ${email}:`, error?.message || error);
    return false;
  }
};

const sendRegistrationEmail = async (email: string, name: string, eventName: string, eventDate: string, societyName: string, phone: string, day: string, session: string, lang: string = 'it', isSocietyAction: boolean = false) => {
  if (await isBlockedForUserEmail(email)) return;
  if (!isEmailConfigured()) {
    console.warn('⚠️ Email configuration missing. Registration email not sent.');
    return;
  }

  const isEn = lang === 'en';
  
  // Translate session
  let translatedSession = session;
  if (session.toLowerCase() === 'morning') {
    translatedSession = isEn ? 'Morning' : 'Mattina';
  } else if (session.toLowerCase() === 'afternoon') {
    translatedSession = isEn ? 'Afternoon' : 'Pomeriggio';
  }

  const subject = isEn 
    ? `Registration Confirmation: ${eventName} - Clay Performance` 
    : `Conferma Iscrizione: ${eventName} - Clay Performance`;
  
  const title = isEn ? 'Registration Confirmation' : 'Conferma Iscrizione';
  const greeting = isEn ? `Hello ${name},` : `Ciao ${name},`;
  
  let successMsg = isEn 
    ? 'Your registration for the event has been successfully recorded. Here are the details:' 
    : 'La tua iscrizione alla gara è stata registrata con successo. Ecco i dettagli:';

  if (isSocietyAction) {
    successMsg = isEn
      ? 'Your Club has registered you for the event as part of a team. Here are the details:'
      : 'La tua Società ha effettuato l\'iscrizione per te come parte di una squadra. Ecco i dettagli:';
  }
  
  const labelEvent = isEn ? 'Event' : 'Gara';
  const labelLocation = isEn ? 'Shooting Range' : 'Campo di Tiro';
  const labelDates = isEn ? 'Dates' : 'Date';
  const labelDay = isEn ? 'Chosen Day' : 'Giorno Scelto';
  const labelSession = isEn ? 'Session' : 'Sessione';
  const labelContact = isEn ? 'Contact' : 'Recapito';
  const manageMsg = isEn 
    ? 'You can view and manage your registrations directly from the app in the "Registrations" section.' 
    : 'Puoi visualizzare e gestire le tue iscrizioni direttamente dall\'app nella sezione "Iscrizioni".';
  const footerMsg = isEn 
    ? `Automated communication from Clay Performance. For support, write to ${DEFAULT_CONTACT_EMAIL}.` 
    : `Comunicazione automatica di Clay Performance. Per assistenza rispondi a questa email o scrivi a ${DEFAULT_CONTACT_EMAIL}.`;

  const mailOptions = {
    from: getMailFrom(),
    replyTo: getMailReplyTo(),
    to: email,
    subject: subject,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; background-color: #0f172a; color: #ffffff; padding: 40px; border-radius: 24px;">
        <h1 style="color: #ea580c; text-transform: uppercase; font-weight: 900;">Clay Performance</h1>
        <h2 style="color: #ffffff;">${title}</h2>
        <p>${greeting}</p>
        <p>${successMsg}</p>
        
        <div style="background-color: #1e293b; padding: 20px; border-radius: 16px; margin: 20px 0; border: 1px solid #334155;">
          <p style="margin: 5px 0;"><strong style="color: #ea580c; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; display: block;">${labelEvent}</strong> <span style="font-size: 16px;">${eventName}</span></p>
          <p style="margin: 15px 0 5px 0;"><strong style="color: #ea580c; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; display: block;">${labelLocation}</strong> ${societyName}</p>
          <p style="margin: 15px 0 5px 0;"><strong style="color: #ea580c; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; display: block;">${labelDates}</strong> ${eventDate}</p>
          
          <table style="width: 100%; margin-top: 20px;" cellpadding="0" cellspacing="0">
            <tr>
              <td style="width: 50%; vertical-align: top; padding-right: 15px;">
                <strong style="color: #ea580c; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; display: block;">${labelDay}</strong>
                <div style="margin-top: 5px; font-size: 14px;">${day}</div>
              </td>
              <td style="width: 50%; vertical-align: top; padding-left: 15px;">
                <strong style="color: #ea580c; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; display: block;">${labelSession}</strong>
                <div style="margin-top: 5px; font-size: 14px;">${translatedSession}</div>
              </td>
            </tr>
          </table>
          
          <p style="margin: 15px 0 5px 0;"><strong style="color: #ea580c; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; display: block;">${labelContact}</strong> ${phone}</p>
        </div>
        
        <p style="font-size: 14px; text-align: center; color: #94a3b8; margin-top: 30px;">
          ${manageMsg}
        </p>
        
        <hr style="border: none; border-top: 1px solid #1e293b; margin: 30px 0;">
        <p style="font-size: 11px; color: #64748b; text-align: center;">${footerMsg}</p>
      </div>
    `,
  };

  try {
    await sendAppEmail(mailOptions);
    console.log(`✅ Registration confirmation email sent to: ${email}`);
  } catch (error: any) {
    console.error('❌ Error sending registration email:', error.message);
  }
};

const sendRegistrationModifiedEmail = async (email: string, name: string, eventName: string, eventDate: string, societyName: string, phone: string, day: string, session: string, lang: string = 'it', isSocietyAction: boolean = false) => {
  if (await isBlockedForUserEmail(email)) return;
  if (!isEmailConfigured()) {
    console.warn('⚠️ Email configuration missing. Modification email not sent.');
    return;
  }

  const isEn = lang === 'en';

  // Translate session
  let translatedSession = session;
  if (session.toLowerCase() === 'morning') {
    translatedSession = isEn ? 'Morning' : 'Mattina';
  } else if (session.toLowerCase() === 'afternoon') {
    translatedSession = isEn ? 'Afternoon' : 'Pomeriggio';
  }

  const subject = isEn 
    ? `Registration Modified: ${eventName} - Clay Performance` 
    : `Modifica Iscrizione: ${eventName} - Clay Performance`;
  
  const title = isEn ? 'Registration Modified' : 'Iscrizione Modificata';
  const greeting = isEn ? `Hello ${name},` : `Ciao ${name},`;
  
  let successMsg = isEn 
    ? 'Your registration for the event has been successfully modified. Here are the new details:' 
    : 'La tua iscrizione alla gara è stata modificata con successo. Ecco i nuovi dettagli:';

  if (isSocietyAction) {
    successMsg = isEn
      ? 'Your Club has modified your registration for the event. Here are the new details:'
      : 'La tua Società ha modificato la tua iscrizione alla gara. Ecco i nuovi dettagli:';
  }
  
  const labelEvent = isEn ? 'Event' : 'Gara';
  const labelLocation = isEn ? 'Shooting Range' : 'Campo di Tiro';
  const labelDates = isEn ? 'Dates' : 'Date';
  const labelDay = isEn ? 'Chosen Day' : 'Giorno Scelto';
  const labelSession = isEn ? 'Session' : 'Sessione';
  const labelContact = isEn ? 'Contact' : 'Recapito';
  const manageMsg = isEn 
    ? 'You can view and manage your registrations directly from the app in the "Registrations" section.' 
    : 'Puoi visualizzare e gestire le tue iscrizioni direttamente dall\'app nella sezione "Iscrizioni".';
  const footerMsg = isEn 
    ? `Automated communication from Clay Performance. For support, write to ${DEFAULT_CONTACT_EMAIL}.` 
    : `Comunicazione automatica di Clay Performance. Per assistenza rispondi a questa email o scrivi a ${DEFAULT_CONTACT_EMAIL}.`;

  const mailOptions = {
    from: getMailFrom(),
    replyTo: getMailReplyTo(),
    to: email,
    subject: subject,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; background-color: #0f172a; color: #ffffff; padding: 40px; border-radius: 24px;">
        <h1 style="color: #ea580c; text-transform: uppercase; font-weight: 900;">Clay Performance</h1>
        <h2 style="color: #ffffff;">${title}</h2>
        <p>${greeting}</p>
        <p>${successMsg}</p>
        
        <div style="background-color: #1e293b; padding: 20px; border-radius: 16px; margin: 20px 0; border: 1px solid #334155;">
          <p style="margin: 5px 0;"><strong style="color: #ea580c; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; display: block;">${labelEvent}</strong> <span style="font-size: 16px;">${eventName}</span></p>
          <p style="margin: 15px 0 5px 0;"><strong style="color: #ea580c; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; display: block;">${labelLocation}</strong> ${societyName}</p>
          <p style="margin: 15px 0 5px 0;"><strong style="color: #ea580c; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; display: block;">${labelDates}</strong> ${eventDate}</p>
          
          <table style="width: 100%; margin-top: 20px;" cellpadding="0" cellspacing="0">
            <tr>
              <td style="width: 50%; vertical-align: top; padding-right: 15px;">
                <strong style="color: #ea580c; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; display: block;">${labelDay}</strong>
                <div style="margin-top: 5px; font-size: 14px;">${day}</div>
              </td>
              <td style="width: 50%; vertical-align: top; padding-left: 15px;">
                <strong style="color: #ea580c; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; display: block;">${labelSession}</strong>
                <div style="margin-top: 5px; font-size: 14px;">${translatedSession}</div>
              </td>
            </tr>
          </table>
          
          <p style="margin: 15px 0 5px 0;"><strong style="color: #ea580c; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; display: block;">${labelContact}</strong> ${phone}</p>
        </div>
        
        <p style="font-size: 14px; text-align: center; color: #94a3b8; margin-top: 30px;">
          ${manageMsg}
        </p>
        
        <hr style="border: none; border-top: 1px solid #1e293b; margin: 30px 0;">
        <p style="font-size: 11px; color: #64748b; text-align: center;">${footerMsg}</p>
      </div>
    `,
  };

  try {
    await sendAppEmail(mailOptions);
    console.log(`✅ Registration modification email sent to: ${email}`);
  } catch (error: any) {
    console.error('❌ Error sending registration modification email:', error.message);
  }
};

const sendUnregistrationEmail = async (email: string, name: string, eventName: string, societyName: string, lang: string = 'it', isSocietyAction: boolean = false) => {
  if (await isBlockedForUserEmail(email)) return;
  if (!isEmailConfigured()) {
    console.warn('⚠️ Email configuration missing. Unregistration email not sent.');
    return;
  }

  const isEn = lang === 'en';
  const subject = isEn 
    ? `Registration Canceled: ${eventName} - Clay Performance` 
    : `Iscrizione Cancellata: ${eventName} - Clay Performance`;
  
  const title = isEn ? 'Registration Canceled' : 'Iscrizione Cancellata';
  const greeting = isEn ? `Hello ${name},` : `Ciao ${name},`;
  
  let confirmMsg = isEn 
    ? 'We confirm that your registration for the following event has been canceled:' 
    : 'Ti confermiamo che la tua iscrizione alla seguente gara è stata cancellata:';

  if (isSocietyAction) {
    confirmMsg = isEn
      ? 'Your Club has withdrawn your team and canceled your registration for the following event:'
      : 'La tua Società ha ritirato la tua squadra e cancellato la tua iscrizione alla seguente gara:';
  }
  
  const labelEvent = isEn ? 'Event' : 'Gara';
  const labelLocation = isEn ? 'Shooting Range' : 'Campo di Tiro';
  const errorMsg = isEn 
    ? 'If this was an error, you can register again via the app.' 
    : 'Se si è trattato di un errore, puoi iscriverti nuovamente tramite l\'app.';
  const footerMsg = isEn 
    ? `Automated communication from Clay Performance. For support, write to ${DEFAULT_CONTACT_EMAIL}.` 
    : `Comunicazione automatica di Clay Performance. Per assistenza rispondi a questa email o scrivi a ${DEFAULT_CONTACT_EMAIL}.`;

  const mailOptions = {
    from: getMailFrom(),
    replyTo: getMailReplyTo(),
    to: email,
    subject: subject,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; background-color: #0f172a; color: #ffffff; padding: 40px; border-radius: 24px;">
        <h1 style="color: #ea580c; text-transform: uppercase; font-weight: 900;">Clay Performance</h1>
        <h2 style="color: #ffffff;">${title}</h2>
        <p>${greeting}</p>
        <p>${confirmMsg}</p>
        
        <div style="background-color: #1e293b; padding: 20px; border-radius: 16px; margin: 20px 0; border: 1px solid #334155;">
          <p style="margin: 5px 0;"><strong style="color: #ea580c; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; display: block;">${labelEvent}</strong> <span style="font-size: 16px;">${eventName}</span></p>
          <p style="margin: 15px 0 5px 0;"><strong style="color: #ea580c; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; display: block;">${labelLocation}</strong> ${societyName}</p>
        </div>
        
        <p style="font-size: 14px; text-align: center; color: #94a3b8; margin-top: 30px;">
          ${errorMsg}
        </p>
        
        <hr style="border: none; border-top: 1px solid #1e293b; margin: 30px 0;">
        <p style="font-size: 11px; color: #64748b; text-align: center;">${footerMsg}</p>
      </div>
    `,
  };

  try {
    await sendAppEmail(mailOptions);
    console.log(`✅ Unregistration email sent to: ${email}`);
  } catch (error: any) {
    console.error('❌ Error sending unregistration email:', error.message);
  }
};

const getAuthCookieOptions = (_req: any) => {
  return {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
    partitioned: true,
  };
};

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (isAllowedOrigin(origin)) return callback(null, true);
    return callback(null, false);
  },
  credentials: true,
}));
app.use(compression());
app.use(express.json({ limit: '50mb' }));
app.use(cookieParser());
app.use('/api', (req: any, res: any, next: any) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (['/auth/login', '/auth/register', '/auth/resend-verification', '/auth/logout'].includes(req.path)) {
    return next();
  }
  const hasCookieToken = Boolean(req.cookies?.auth_token);
  const authHeader = req.headers['authorization'];
  const bearerVal = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1]?.trim() : null;
  const hasRealBearer = Boolean(bearerVal && bearerVal !== 'null' && bearerVal !== 'undefined' && bearerVal !== 'session');
  if (hasCookieToken && !hasRealBearer) {
    const xrw = req.headers['x-requested-with'];
    const origin = req.headers['origin'];
    const host = req.get('host');
    let sameHostOrigin = false;
    if (origin && host) {
      try {
        sameHostOrigin = new URL(origin).host === host;
      } catch {}
    }
    if ((origin && !sameHostOrigin && !isAllowedOrigin(origin)) || (xrw !== 'fetch' && !sameHostOrigin)) {
      return res.status(403).json({ error: 'Richiesta cross-site non autorizzata.' });
    }
  }
  next();
});
app.use((req, _res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.url}`);
  next();
});

// Initialize PostgreSQL Database (Supabase)
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && !process.env.DATABASE_URL.includes('localhost') ? { rejectUnauthorized: false } : undefined,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 15000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000,
});

// Automatic retry wrapper for transient network / connection timeout blips
const rawPoolQuery = pool.query.bind(pool);
(pool as any).query = async function(...args: any[]) {
  const maxRetries = 2;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await (rawPoolQuery as (...a: any[]) => Promise<any>)(...args);
    } catch (err: any) {
      const msg = err?.message || '';
      const isTransient = 
        msg.includes('connection timeout') ||
        msg.includes('terminated unexpectedly') ||
        msg.includes('Connection terminated') ||
        msg.includes('timeout') ||
        err?.code === 'ECONNRESET' ||
        err?.code === '57P01' ||
        err?.code === 'ETIMEDOUT';
      if (isTransient && attempt < maxRetries) {
        console.warn(`[DB Query Retry] Attempt ${attempt + 1}/${maxRetries} after transient connection issue: ${msg}`);
        await new Promise(r => setTimeout(r, 300 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
};

const rawPoolConnect = pool.connect.bind(pool);
(pool as any).connect = async function(...args: any[]) {
  const maxRetries = 2;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await (rawPoolConnect as any)(...args);
    } catch (err: any) {
      const msg = err?.message || '';
      const isTransient = 
        msg.includes('connection timeout') ||
        msg.includes('terminated unexpectedly') ||
        msg.includes('Connection terminated') ||
        msg.includes('timeout') ||
        err?.code === 'ECONNRESET' ||
        err?.code === '57P01' ||
        err?.code === 'ETIMEDOUT';
      if (isTransient && attempt < maxRetries) {
        console.warn(`[DB Connect Retry] Attempt ${attempt + 1}/${maxRetries} after transient connection issue: ${msg}`);
        await new Promise(r => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
};

pool.on('error', (err) => {
  console.error('Unexpected error on idle client', err);
});

pool.on('connect', (client) => {
  client.on('error', (err) => {
    console.error('Database client error', err);
  });
});

// Global process error handlers
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception thrown:', err);
  // Optional: process.exit(1) if you want it to restart, 
  // but in this env it might be better to keep it alive if possible
});

// Elite Italian female names list for automatic Lady qualification detection
const ITA_FEMALE_NAMES = new Set([
  'gloria', 'giulia', 'maria', 'fiammetta', 'francesca', 'anna', 'sara', 'laura', 'chiara', 'elena', 
  'silvia', 'silvana', 'federica', 'valentina', 'alice', 'beatrice', 'monica', 'giorgia', 'marta', 'elisa', 'alessia', 
  'sofia', 'gaia', 'aurora', 'emma', 'martina', 'camilla', 'lucrezia', 'ludovica', 'greta', 'noemi', 
  'eleonora', 'rossella', 'claudia', 'lucia', 'rita', 'teresa', 'angela', 'antonella', 'donatella', 
  'patrizia', 'stefania', 'paola', 'barbara', 'simona', 'daniela', 'roberta', 'cristina', 'sabrina', 
  'alessandra', 'valeria', 'letizia', 'caterina', 'giovanna', 'irene', 'lisa', 'michela', 'nadia', 
  'rachele', 'sonia', 'tamara', 'tatiana', 'veronica', 'viviana', 'adele', 'agnese', 'alba', 'amalia', 
  'ambra', 'anita', 'arianna', 'asia', 'carla', 'carlotta', 'carmen', 'carolina', 'cecilia', 'celeste', 
  'cinzia', 'clara', 'clelia', 'clotilde', 'costanza', 'dahlia', 'debora', 'deborah', 'dely', 'delys', 
  'diana', 'diletta', 'elisabetta', 'elvira', 'emilia', 'emily', 'enrica', 'ester', 'evelina', 'fabiana', 
  'filomena', 'flavia', 'flora', 'gabriella', 'graziella', 'gemma', 'gessica', 'gianna', 'gilda', 'ginevra', 'gioia', 
  'giuseppina', 'ilenia', 'ilaria', 'imma', 'immacolata', 'iris', 'isabella', 'jessica', 'lara', 
  'lavinia', 'leda', 'lia', 'lidia', 'liliana', 'linda', 'loredana', 'lorena', 'lorella', 'luana', 
  'luciana', 'luisa', 'maddalena', 'manuela', 'mara', 'marcella', 'margherita', 'marianna', 'marica', 
  'marina', 'marinella', 'marisa', 'marzia', 'maura', 'melania', 'melissa', 'michela', 'milena', 'olga', 'pamela', 
  'raffaella', 'rebecca', 'rosa', 'rosanna', 'rosaria', 'rosemary', 'rossana', 'sabina', 'sandra', 
  'sarah', 'selene', 'serena', 'stella', 'susanna', 'tania', 'tiziana', 'vanessa', 'viola', 'violante', 
  'virginia', 'asya', 'cloe', 'sole', 'nives', 'matilde', 'matilda', 'carola', 'loretta', 'fiorella', 'assunta', 'vanna'
]);

const isFemaleName = (name: string | null | undefined): boolean => {
  if (!name) return false;
  const parts = name.toLowerCase().split(/[\s'-]+/);
  return parts.some(part => ITA_FEMALE_NAMES.has(part));
};

// Helper to calculate qualification based on age and name
const getAutoQualification = (birthDate: string | null, currentQual: string | null, name?: string | null): string | null => {
  if (currentQual === 'LAD' || isFemaleName(name)) return 'LAD';
  if (!birthDate) return currentQual;
  const birthDateObj = new Date(birthDate);
  const birthYear = birthDateObj.getFullYear();
  if (isNaN(birthYear)) return currentQual;
  
  const currentYear = new Date().getFullYear();
  const age = currentYear - birthYear;
  
  if (age <= 20) return 'JUN';
  if (age >= 21 && age <= 55) return 'MAN';
  if (age >= 56 && age <= 65) return 'SEN';
  if (age >= 66 && age <= 72) return 'VET';
  if (age > 72) return 'MAS';
  
  return currentQual;
};

const sendAdminNotificationEmail = async (shooter: any) => {
  if (!isEmailConfigured()) {
    console.warn('⚠️ Email configuration missing. Admin registration notification not sent.');
    return;
  }

  try {
    const adminEmails = getAdminNotificationEmails();
    const subject = `Nuova registrazione tiratore: ${shooter.surname} ${shooter.name}`;
    
    const mailOptions = {
      from: getMailFrom(),
      replyTo: getMailReplyTo(),
      to: adminEmails.join(','),
      subject: subject,
      html: `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; background-color: #0f172a; color: #ffffff; padding: 40px; border-radius: 24px;">
          <h1 style="color: #ea580c; text-transform: uppercase; font-weight: 900; font-size: 20px; border-bottom: 2px solid #ea580c; padding-bottom: 10px; margin-bottom: 20px;">Notifica Nuova Registrazione</h1>
          <p>Ciao Admin,</p>
          <p>Un nuovo tiratore si è registrato in autonomia tramite l'applicazione. L'account è attualmente in stato <strong>PENDING</strong> (in attesa di approvazione).</p>
          
          <div style="background-color: #1e293b; padding: 20px; border-radius: 12px; margin: 20px 0; line-height: 1.6;">
            <h3 style="color: #ea580c; margin-top: 0; text-transform: uppercase; font-size: 14px;">Dettagli Tiratore</h3>
            <strong>Cognome e Nome:</strong> ${shooter.surname} ${shooter.name}<br>
            <strong>Email:</strong> ${shooter.email}<br>
            <strong>Codice Tiratore:</strong> ${shooter.shooter_code || 'N/D'}<br>
            <strong>Telefono:</strong> ${shooter.phone || 'N/D'}<br>
            <strong>Data di Nascita:</strong> ${shooter.birth_date || 'N/D'}<br>
            <strong>Categoria:</strong> ${shooter.category || 'N/D'}<br>
            <strong>Qualifica:</strong> ${shooter.qualification || 'N/D'}<br>
            <strong>Società:</strong> ${shooter.society || 'N/D'}<br>
            <strong>Cacciatore:</strong> ${shooter.is_cacciatore ? 'Sì' : 'No'}<br>
            <strong>Tiratore Internazionale:</strong> ${shooter.is_international ? 'Sì' : 'No'}
          </div>

          <p>Puoi gestire l'approvazione di questo utente accedendo al pannello di controllo dell'applicazione nella sezione Amministrazione -> Utenti.</p>
          
          <div style="text-align: center; margin: 30px 0;">
            <a href="${process.env.APP_URL || 'https://www.clayperformance.it'}/admin?tab=users" style="display: inline-block; background-color: #ea580c; color: #ffffff; padding: 14px 28px; text-decoration: none; border-radius: 12px; font-weight: bold;">GESTISCI UTENTI</a>
          </div>
          
          <hr style="border: none; border-top: 1px solid #1e293b; margin: 20px 0;">
          <p style="font-size: 11px; color: #64748b;">Questa è una comunicazione automatica generata da Clay Performance.</p>
        </div>
      `,
    };

    await sendAppEmail(mailOptions);
    console.log(`✅ Admin notification email sent successfully to ${adminEmails.length} admin(s)`);
  } catch (error: any) {
    console.error('❌ Error sending admin notification email:', error);
  }
};

const sendAdminSocietyRequestEmail = async (requestData: {
  society_name: string;
  society_code?: string | null;
  contact_name: string;
  contact_email: string;
  contact_phone?: string | null;
  requested_plan: 'base' | 'pro';
  notes?: string | null;
}) => {
  if (!isEmailConfigured()) {
    console.warn('⚠️ Email configuration missing. Admin society request email not sent.');
    return false;
  }

  try {
    const adminEmails = getAdminNotificationEmails();
    const planLabel = requestData.requested_plan === 'pro' ? 'PRO (Fee annuale)' : 'BASE (Gratuito)';
    const safeSocietyName = escapeHtml(requestData.society_name);
    const safeSocietyCode = escapeHtml(requestData.society_code || 'N/D');
    const safeContactName = escapeHtml(requestData.contact_name);
    const safeContactEmail = escapeHtml(requestData.contact_email);
    const safeContactPhone = escapeHtml(requestData.contact_phone || 'N/D');
    const safePlanLabel = escapeHtml(planLabel);
    const safeNotes = requestData.notes ? escapeHtml(requestData.notes).replace(/\n/g, '<br>') : 'Nessuna nota';
    const baseUrl = (process.env.APP_URL || 'https://www.clayperformance.it').replace(/\/+$/, '');

    const subject = `Richiesta Società [${requestData.requested_plan.toUpperCase()}]: ${requestData.society_name}`;

    const mailOptions = {
      from: getMailFrom(),
      replyTo: requestData.contact_email && requestData.contact_email.includes('@') ? requestData.contact_email : getMailReplyTo(),
      to: adminEmails.join(','),
      subject,
      html: `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; background-color: #0f172a; color: #ffffff; padding: 40px; border-radius: 24px;">
          <h1 style="color: #ea580c; text-transform: uppercase; font-weight: 900; font-size: 20px; border-bottom: 2px solid #ea580c; padding-bottom: 10px; margin-bottom: 20px;">Richiesta Accesso Società</h1>
          <p>Ciao Admin,</p>
          <p>Una società ha inviato una nuova richiesta dal form dedicato per il piano <strong>${safePlanLabel}</strong>.</p>

          <div style="background-color: #1e293b; padding: 20px; border-radius: 12px; margin: 20px 0; line-height: 1.7;">
            <h3 style="color: #ea580c; margin-top: 0; text-transform: uppercase; font-size: 14px;">Dettagli Richiesta</h3>
            <strong>Società:</strong> ${safeSocietyName}<br>
            <strong>Codice Società:</strong> ${safeSocietyCode}<br>
            <strong>Piano Richiesto:</strong> ${safePlanLabel}<br>
            <strong>Referente:</strong> ${safeContactName}<br>
            <strong>Email Referente:</strong> ${safeContactEmail}<br>
            <strong>Telefono:</strong> ${safeContactPhone}<br>
            <strong>Note:</strong> ${safeNotes}
          </div>

          <p>Accedi alla Console Admin nella sezione <strong>Società TAV</strong> per approvare o rifiutare la richiesta e assegnare automaticamente il piano Base o Pro.</p>

          <div style="text-align: center; margin: 30px 0;">
            <a href="${baseUrl}/admin?tab=societies" style="display: inline-block; background-color: #ea580c; color: #ffffff; padding: 14px 28px; text-decoration: none; border-radius: 12px; font-weight: bold;">GESTISCI RICHIESTE</a>
          </div>

          <hr style="border: none; border-top: 1px solid #1e293b; margin: 20px 0;">
          <p style="font-size: 11px; color: #64748b;">Questa è una comunicazione automatica generata da Clay Performance.</p>
        </div>
      `,
    };

    await sendAppEmail(mailOptions);
    console.log(`✅ Admin society request email sent to ${adminEmails.length} admin(s)`);
    return true;
  } catch (error: any) {
    console.error('❌ Error sending admin society request email:', error);
    return false;
  }
};

const normalizeSponsorFields = (
  rawName: unknown,
  rawUrl: unknown
): { sponsorName: string | null; sponsorUrl: string | null; error?: string } => {
  const sponsorName =
    typeof rawName === 'string' && rawName.trim() ? rawName.trim().slice(0, 120) : null;
  const rawUrlStr = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!rawUrlStr) {
    return { sponsorName, sponsorUrl: null };
  }
  if (rawUrlStr.length > 500) {
    return { sponsorName, sponsorUrl: null, error: 'URL sponsor troppo lungo (max 500 caratteri).' };
  }
  try {
    const parsed = new URL(rawUrlStr);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { sponsorName, sponsorUrl: null, error: 'L\'URL sponsor deve iniziare con https:// o http://.' };
    }
    return { sponsorName, sponsorUrl: parsed.toString() };
  } catch {
    return { sponsorName, sponsorUrl: null, error: 'URL sponsor non valido. Usa un link completo https://...' };
  }
};

const normalizeSponsorLogo = (
  rawLogo: unknown
): { keepExisting: boolean; sponsorLogo: string | null; error?: string } => {
  if (rawLogo === undefined) {
    return { keepExisting: true, sponsorLogo: null };
  }
  if (rawLogo === null) {
    return { keepExisting: false, sponsorLogo: null };
  }
  if (typeof rawLogo !== 'string') {
    return { keepExisting: true, sponsorLogo: null, error: 'Formato logo sponsor non valido.' };
  }
  const trimmed = rawLogo.trim();
  if (!trimmed) {
    return { keepExisting: false, sponsorLogo: null };
  }
  // Keep already-stored DB image when client passes back the API reference URL
  if (trimmed.startsWith('/api/societies/')) {
    return { keepExisting: true, sponsorLogo: null };
  }
  // Only allow safe raster data URLs (no SVG/HTML to prevent stored XSS)
  if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/.test(trimmed)) {
    return {
      keepExisting: true,
      sponsorLogo: null,
      error: 'Il logo sponsor deve essere un\'immagine PNG, JPG, WEBP o GIF valida.',
    };
  }
  if (trimmed.length > 600_000) {
    return {
      keepExisting: true,
      sponsorLogo: null,
      error: 'Logo sponsor troppo grande (max 450 KB dopo compressione).',
    };
  }
  return { keepExisting: false, sponsorLogo: trimmed };
};

const PRO_SOCIETY_SECTION_KEYS = [
  'society_results_rte',
  'society_teams',
  'society_halloffame',
  'ai_coach',
] as const;
const BASE_SOCIETY_SECTION_KEYS = ['society_gare', 'society_shooters', 'public_portal'] as const;

const syncAllSocietyPlansToReleases = async () => {
  const { rows: proRows } = await pool.query(
    "SELECT name FROM societies WHERE LOWER(COALESCE(plan, 'base')) = 'pro' ORDER BY name ASC"
  );
  const proSocietyNames = Array.from(
    new Set(proRows.map((r: any) => String(r.name || '').trim()).filter(Boolean))
  );

  const { rows: settingsRows } = await pool.query(
    "SELECT value FROM app_settings WHERE key = 'section_releases' LIMIT 1"
  );
  const currentReleases =
    settingsRows[0]?.value && typeof settingsRows[0].value === 'object'
      ? { ...settingsRows[0].value }
      : {};

  for (const key of PRO_SOCIETY_SECTION_KEYS) {
    const prev = currentReleases[key] && typeof currentReleases[key] === 'object' ? currentReleases[key] : {};
    const prevTiratori = prev.tiratori && typeof prev.tiratori === 'object'
      ? prev.tiratori
      : { enabled: false, mode: 'all', allowedSocieties: [], allowedUserIds: [] };
    const prevSocieta = prev.societa && typeof prev.societa === 'object' ? prev.societa : {};

    currentReleases[key] = {
      globalEnabled: true,
      tiratori: prevTiratori,
      societa: {
        enabled: true,
        mode: 'specific',
        allowedSocieties: proSocietyNames,
        allowedUserIds: Array.isArray(prevSocieta.allowedUserIds) ? prevSocieta.allowedUserIds : [],
      },
    };
  }

  for (const key of BASE_SOCIETY_SECTION_KEYS) {
    const prev = currentReleases[key] && typeof currentReleases[key] === 'object' ? currentReleases[key] : {};
    const prevTiratori = prev.tiratori && typeof prev.tiratori === 'object'
      ? prev.tiratori
      : { enabled: false, mode: 'all', allowedSocieties: [], allowedUserIds: [] };
    const prevSocieta = prev.societa && typeof prev.societa === 'object' ? prev.societa : {};

    currentReleases[key] = {
      globalEnabled: true,
      tiratori: prevTiratori,
      societa: {
        enabled: true,
        mode: 'all',
        allowedSocieties: Array.isArray(prevSocieta.allowedSocieties) ? prevSocieta.allowedSocieties : [],
        allowedUserIds: Array.isArray(prevSocieta.allowedUserIds) ? prevSocieta.allowedUserIds : [],
      },
    };
  }

  // Keep society_tv_board strictly restricted to PRO societies without auto-enabling it
  if (currentReleases.society_tv_board && typeof currentReleases.society_tv_board === 'object') {
    const prevTv = currentReleases.society_tv_board;
    const prevTvSoc = prevTv.societa && typeof prevTv.societa === 'object' ? prevTv.societa : null;
    if (prevTvSoc && Array.isArray(prevTvSoc.allowedSocieties)) {
      const proSet = new Set(proSocietyNames.map((n) => n.toLowerCase()));
      currentReleases.society_tv_board = {
        ...prevTv,
        societa: {
          ...prevTvSoc,
          allowedSocieties: prevTvSoc.allowedSocieties.filter((n: string) =>
            proSet.has(String(n || '').trim().toLowerCase())
          ),
        },
      };
    }
  }

  await pool.query(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES ('section_releases', $1, CURRENT_TIMESTAMP)
     ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = CURRENT_TIMESTAMP`,
    [JSON.stringify(currentReleases)]
  );

  return currentReleases;
};

const sendUserApprovedEmail = async (email: string, name: string, lang: string = 'it') => {
  if (await isBlockedForUserEmail(email)) return;
  if (!isEmailConfigured()) return;

  const isEn = lang === 'en';
  const subject = isEn ? 'Account Approved - Clay Performance' : 'Account Approvato - Clay Performance';
  const greeting = isEn ? `Hello ${name},` : `Ciao ${name},`;
  const message = isEn 
    ? 'Your registration has been approved by the administrator! You can now log in and access the full platform.' 
    : 'La tua registrazione è stata approvata dall\'amministratore! Ora puoi effettuare l\'accesso e utilizzare tutte le funzionalità della piattaforma.';
  
  const btnText = isEn ? 'ACCESS PLATFORM' : 'ACCEDI ALLA PIATTAFORMA';

  const mailOptions = {
    from: getMailFrom(),
    replyTo: getMailReplyTo(),
    to: email,
    subject: subject,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; background-color: #0f172a; color: #ffffff; padding: 40px; border-radius: 24px;">
        <h1 style="color: #ea580c; text-transform: uppercase; font-weight: 900;">Clay Performance</h1>
        <p>${greeting}</p>
        <p>${message}</p>
        <div style="text-align: center;">
          <a href="${process.env.APP_URL || 'https://www.clayperformance.it'}/" style="display: inline-block; background-color: #ea580c; color: #ffffff; padding: 16px 32px; text-decoration: none; border-radius: 12px; font-weight: bold; margin: 20px 0;">${btnText}</a>
        </div>
        <hr style="border: none; border-top: 1px solid #1e293b; margin: 20px 0;">
        <p style="font-size: 12px; color: #64748b;">Comunicazione automatica di Clay Performance. Per assistenza rispondi a questa email o scrivi a ${DEFAULT_CONTACT_EMAIL}.</p>
      </div>
    `,
  };

  try {
    await sendAppEmail(mailOptions);
    console.log(`✅ User approval email sent to: ${email}`);
  } catch (error: any) {
    console.error('❌ Error sending user approval email:', error);
  }
};

let isDatabaseReady = false;

const initDB = async () => {
  if (!process.env.DATABASE_URL) {
    console.warn('⚠️ DATABASE_URL environment variable is missing. Database will not be initialized.');
    return;
  }

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        surname TEXT NOT NULL,
        email TEXT NOT NULL,
        password TEXT NOT NULL,
        role TEXT DEFAULT 'user',
        category TEXT,
        qualification TEXT,
        society TEXT,
        shooter_code TEXT,
        avatar TEXT,
        status TEXT DEFAULT 'active',
        login_count INTEGER DEFAULT 0,
        last_login TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Ensure email unique constraint/index is dropped so duplicate email is supported
    try {
      await pool.query("ALTER TABLE users DROP CONSTRAINT IF EXISTS users_email_key").catch(() => {});
      await pool.query("DROP INDEX IF EXISTS users_email_idx").catch(() => {});
    } catch (dbErr) {
      console.log("Ignored drop constraint error:", dbErr);
    }

    // Add columns if they don't exist (for existing databases)
    try {
      await pool.query("ALTER TABLE users RENAME COLUMN fitav_card TO shooter_code").catch(() => {});
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS category TEXT");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS qualification TEXT");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS society TEXT");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS shooter_code TEXT");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar TEXT");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date TEXT");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS shotgun_brand TEXT");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS shotgun_model TEXT");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS cartridge_brand TEXT");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS cartridge_model TEXT");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active'");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS login_count INTEGER DEFAULT 0");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login TIMESTAMP");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS nationality TEXT");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS international_id TEXT");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS original_club TEXT");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS is_international BOOLEAN DEFAULT false");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS is_cacciatore BOOLEAN DEFAULT false");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS is_amatore BOOLEAN DEFAULT false");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT false");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_token TEXT");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS language TEXT DEFAULT 'it'");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS discipline_categories TEXT");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS claim_status TEXT");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS pending_claim_email TEXT");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS pending_claim_password TEXT");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS pending_claim_requested_at TIMESTAMP");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN DEFAULT false");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_users_shooter_code_lower ON users (LOWER(TRIM(shooter_code)))");
    } catch (_) {
      console.log("Columns already exist or error adding them");
    }

    try {
      await pool.query("UPDATE users SET name = UPPER(TRIM(name)), surname = UPPER(TRIM(surname)) WHERE name != UPPER(TRIM(name)) OR surname != UPPER(TRIM(surname))");
      await pool.query("UPDATE users SET society = UPPER(TRIM(society)) WHERE society IS NOT NULL AND society != UPPER(TRIM(society))");
      await pool.query(`
        UPDATE societies s
        SET name = UPPER(TRIM(s.name))
        WHERE s.name != UPPER(TRIM(s.name))
          AND NOT EXISTS (
            SELECT 1 FROM societies s2
            WHERE s2.id <> s.id AND UPPER(TRIM(s2.name)) = UPPER(TRIM(s.name))
          )
      `);
    } catch (e) {
      console.log("Error during name uppercase normalization:", e);
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS login_logs (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        login_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS analytics_daily_views (
        day DATE NOT NULL DEFAULT CURRENT_DATE,
        section TEXT NOT NULL,
        views INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (day, section)
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS analytics_daily_users (
        day DATE NOT NULL DEFAULT CURRENT_DATE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        device TEXT NOT NULL DEFAULT 'desktop',
        is_pwa BOOLEAN NOT NULL DEFAULT FALSE,
        last_seen TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (day, user_id)
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS competitions (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        date TEXT NOT NULL,
        enddate TEXT,
        location TEXT NOT NULL,
        discipline TEXT NOT NULL,
        level TEXT NOT NULL,
        totalscore INTEGER NOT NULL,
        totaltargets INTEGER NOT NULL,
        averageperseries REAL NOT NULL,
        position INTEGER,
        cost REAL DEFAULT 0,
        win REAL DEFAULT 0,
        notes TEXT,
        weather TEXT,
        scores TEXT NOT NULL,
        detailedscores TEXT,
        seriesimages TEXT,
        usedcartridges TEXT,
        chokes TEXT,
        series_fields TEXT,
        team_name TEXT,
        team_id INTEGER REFERENCES teams(id) ON DELETE SET NULL,
        event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
        shoot_off INTEGER,
        category_at_time TEXT,
        qualification_at_time TEXT,
        society_at_time TEXT,
        ranking_preference TEXT DEFAULT 'categoria'
      );
    `);

    // Check if chokes column exists, if not add it
    try {
      await pool.query("ALTER TABLE competitions ADD COLUMN IF NOT EXISTS detailedscores TEXT");
      await pool.query("ALTER TABLE competitions ADD COLUMN IF NOT EXISTS chokes TEXT");
      await pool.query("ALTER TABLE competitions ADD COLUMN IF NOT EXISTS team_name TEXT");
      await pool.query("ALTER TABLE competitions ADD COLUMN IF NOT EXISTS team_id INTEGER REFERENCES teams(id) ON DELETE SET NULL");
      await pool.query("ALTER TABLE competitions ADD COLUMN IF NOT EXISTS event_id TEXT REFERENCES events(id) ON DELETE SET NULL");
      await pool.query("ALTER TABLE competitions ADD COLUMN IF NOT EXISTS shoot_off INTEGER");
      await pool.query("ALTER TABLE competitions ADD COLUMN IF NOT EXISTS category_at_time TEXT");
      await pool.query("ALTER TABLE competitions ADD COLUMN IF NOT EXISTS qualification_at_time TEXT");
      await pool.query("ALTER TABLE competitions ADD COLUMN IF NOT EXISTS society_at_time TEXT");
      await pool.query("ALTER TABLE competitions ADD COLUMN IF NOT EXISTS ranking_preference TEXT DEFAULT 'categoria'");
      await pool.query("ALTER TABLE competitions ADD COLUMN IF NOT EXISTS ranking_preference_override TEXT");
      await pool.query("ALTER TABLE competitions ADD COLUMN IF NOT EXISTS series_fields TEXT");
    } catch (e) {
      console.log("Some columns might already exist or ALTER TABLE failed:", e);
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS cartridges (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        purchasedate TEXT NOT NULL,
        producer TEXT NOT NULL,
        model TEXT NOT NULL,
        leadnumber TEXT NOT NULL,
        grams INTEGER,
        quantity INTEGER NOT NULL,
        initialquantity INTEGER NOT NULL,
        cost REAL NOT NULL,
        armory TEXT,
        imageurl TEXT,
        type_id TEXT REFERENCES cartridge_types(id) ON DELETE SET NULL
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS cartridge_types (
        id TEXT PRIMARY KEY,
        producer TEXT NOT NULL,
        model TEXT NOT NULL,
        leadnumber TEXT NOT NULL,
        grams INTEGER,
        imageurl TEXT,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL
      );
    `);

    // Ensure columns exist
    try {
      await pool.query("ALTER TABLE cartridge_types ADD COLUMN IF NOT EXISTS created_by INTEGER REFERENCES users(id) ON DELETE SET NULL");
      await pool.query("ALTER TABLE cartridge_types ADD COLUMN IF NOT EXISTS grams INTEGER");
      await pool.query("ALTER TABLE cartridges ADD COLUMN IF NOT EXISTS grams INTEGER");
      await pool.query("ALTER TABLE cartridges ADD COLUMN IF NOT EXISTS type_id TEXT REFERENCES cartridge_types(id) ON DELETE SET NULL");
      
      // Add indexes for performance
      await pool.query("CREATE INDEX IF NOT EXISTS idx_competitions_user_id ON competitions(user_id)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_competitions_date ON competitions(date)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_competitions_discipline ON competitions(discipline)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_competitions_location ON competitions(location)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_competitions_team_id ON competitions(team_id)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_competitions_event_id ON competitions(event_id)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_cartridges_user_id ON cartridges(user_id)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_cartridge_types_created_by ON cartridge_types(created_by)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_login_logs_user_id ON login_logs(user_id)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_login_logs_login_at ON login_logs(login_at)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_analytics_daily_users_day ON analytics_daily_users(day)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_analytics_daily_views_day ON analytics_daily_views(day)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_users_society ON users(society)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_users_name_surname ON users(name, surname)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_teams_society ON teams(society)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_teams_created_by ON teams(created_by)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_team_members_user_id ON team_members(user_id)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_challenges_society_id ON challenges(society_id)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_events_start_date ON events(start_date)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_events_created_by ON events(created_by)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_societies_lower_name ON societies ((LOWER(TRIM(name))))");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_societies_lower_code ON societies ((LOWER(TRIM(code))))");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_events_lower_location ON events ((LOWER(TRIM(location))))");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_event_registrations_event_id ON event_registrations(event_id)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_event_registrations_user_id ON event_registrations(user_id)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_event_squads_event_id ON event_squads(event_id)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_event_squad_members_registration_id ON event_squad_members(registration_id)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_events_public_start_date ON events(is_public, start_date DESC)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_competitions_user_hidden ON competitions(user_id, hidden_from_user)");

      await pool.query(`
        CREATE TABLE IF NOT EXISTS scheduled_category_updates (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          effective_date TEXT NOT NULL,
          scope TEXT NOT NULL DEFAULT 'specific',
          selected_disciplines TEXT,
          new_category TEXT,
          new_discipline_categories TEXT,
          previous_category TEXT,
          previous_discipline_categories TEXT,
          source_label TEXT,
          status TEXT NOT NULL DEFAULT 'pending',
          created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          applied_at TIMESTAMP
        );
      `);
      await pool.query("CREATE INDEX IF NOT EXISTS idx_sched_cat_status_date ON scheduled_category_updates(status, effective_date)");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_sched_cat_user_id ON scheduled_category_updates(user_id)");

      await pool.query(`
        CREATE TABLE IF NOT EXISTS fitav_sync_reports (
          id SERIAL PRIMARY KEY,
          checked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          trigger_type TEXT NOT NULL DEFAULT 'weekly',
          total_app_shooters INTEGER NOT NULL DEFAULT 0,
          total_app_societies INTEGER NOT NULL DEFAULT 0,
          total_new INTEGER NOT NULL DEFAULT 0,
          total_updates INTEGER NOT NULL DEFAULT 0,
          total_protected INTEGER NOT NULL DEFAULT 0,
          items_json TEXT NOT NULL DEFAULT '[]',
          notified_at TIMESTAMP
        );
      `);
      await pool.query("CREATE INDEX IF NOT EXISTS idx_fitav_sync_reports_checked_at ON fitav_sync_reports(checked_at DESC)");
    } catch (e) {
      console.log("Error adding columns or indexes to tables:", e);
    }

    // Cleanup duplicates in cartridge_types before adding constraint
    try {
      await pool.query(`
        DELETE FROM cartridge_types a USING cartridge_types b
        WHERE a.id > b.id 
          AND LOWER(TRIM(a.producer)) = LOWER(TRIM(b.producer))
          AND LOWER(TRIM(a.model)) = LOWER(TRIM(b.model))
          AND a.leadnumber = b.leadnumber
          AND (a.grams = b.grams OR (a.grams IS NULL AND b.grams IS NULL))
      `);
      
      // Add unique constraint if it doesn't exist
      await pool.query(`
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'unique_cartridge_type') THEN
            ALTER TABLE cartridge_types ADD CONSTRAINT unique_cartridge_type UNIQUE (producer, model, leadnumber, grams);
          END IF;
        END $$;
      `);
    } catch (e) {
      console.log("Error cleaning up or adding constraint to cartridge_types:", e);
    }

    // Migrate existing cartridges to cartridge_types ONLY if table is empty
    try {
      const { rows: typeCount } = await pool.query("SELECT count(*) FROM cartridge_types");
      if (parseInt(typeCount[0].count) === 0) {
        await pool.query(`
          INSERT INTO cartridge_types (id, producer, model, leadnumber, grams, imageurl, created_by)
          SELECT DISTINCT ON (LOWER(TRIM(producer)), LOWER(TRIM(model)), leadnumber, grams)
            id, TRIM(producer), TRIM(model), leadnumber, grams, imageurl, user_id
          FROM cartridges
          ON CONFLICT (producer, model, leadnumber, grams) DO NOTHING;
        `);
      }

      // Link existing cartridges to their types (always safe to run)
      await pool.query(`
        UPDATE cartridges c
        SET type_id = t.id
        FROM cartridge_types t
        WHERE c.type_id IS NULL
          AND LOWER(TRIM(c.producer)) = LOWER(TRIM(t.producer))
          AND LOWER(TRIM(c.model)) = LOWER(TRIM(t.model))
          AND c.leadnumber = t.leadnumber
          AND (c.grams = t.grams OR (c.grams IS NULL AND t.grams IS NULL))
      `);
    } catch (e) {
      console.log("Error migrating cartridge types:", e);
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS teams (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        size INTEGER NOT NULL,
        society TEXT,
        competition_name TEXT,
        discipline TEXT,
        date TEXT,
        created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Add columns if they don't exist (for existing databases)
    try {
      await pool.query("ALTER TABLE teams ADD COLUMN IF NOT EXISTS competition_name TEXT");
      await pool.query("ALTER TABLE teams ADD COLUMN IF NOT EXISTS discipline TEXT");
      await pool.query("ALTER TABLE teams ADD COLUMN IF NOT EXISTS date TEXT");
      await pool.query("ALTER TABLE teams ADD COLUMN IF NOT EXISTS location TEXT");
      await pool.query("ALTER TABLE teams ADD COLUMN IF NOT EXISTS targets INTEGER DEFAULT 100");
      await pool.query("ALTER TABLE teams ADD COLUMN IF NOT EXISTS event_id TEXT");
      await pool.query("ALTER TABLE teams ADD COLUMN IF NOT EXISTS is_sent BOOLEAN DEFAULT FALSE");
      await pool.query("ALTER TABLE teams ADD COLUMN IF NOT EXISTS team_type TEXT");
      await pool.query("ALTER TABLE teams ADD COLUMN IF NOT EXISTS type TEXT");
      await pool.query("UPDATE teams SET type = 'A' WHERE type IS NULL AND size = 6");
      await pool.query("UPDATE teams SET type = 'B' WHERE type IS NULL AND size = 3");
      try {
        await pool.query("ALTER TABLE teams ALTER COLUMN event_id TYPE TEXT");
      } catch (e) {
        console.log("Error altering teams.event_id type:", e);
      }
      await pool.query("ALTER TABLE competitions ADD COLUMN IF NOT EXISTS team_name TEXT");
      await pool.query("ALTER TABLE competitions ADD COLUMN IF NOT EXISTS team_id INTEGER REFERENCES teams(id) ON DELETE SET NULL");
    } catch (e) {
      console.log("Columns might already exist or error adding them:", e);
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS societies (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        code TEXT UNIQUE,
        email TEXT,
        address TEXT,
        city TEXT,
        region TEXT,
        zip_code TEXT,
        phone TEXT,
        mobile TEXT,
        website TEXT,
        contact_name TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      
      -- Add code column if it doesn't exist
      DO $$ 
      BEGIN 
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='societies' AND column_name='code') THEN 
          ALTER TABLE societies ADD COLUMN code TEXT UNIQUE; 
        END IF; 
      END $$;
    `);

    // Add columns if they don't exist (for existing databases)
    try {
      await pool.query("ALTER TABLE societies ADD COLUMN IF NOT EXISTS contact_name TEXT");
      await pool.query("ALTER TABLE societies ADD COLUMN IF NOT EXISTS logo TEXT");
      await pool.query("ALTER TABLE societies ADD COLUMN IF NOT EXISTS opening_hours TEXT");
      await pool.query("ALTER TABLE societies ADD COLUMN IF NOT EXISTS disciplines TEXT");
      await pool.query("ALTER TABLE societies ADD COLUMN IF NOT EXISTS lat NUMERIC");
      await pool.query("ALTER TABLE societies ADD COLUMN IF NOT EXISTS lng NUMERIC");
      await pool.query("ALTER TABLE societies ADD COLUMN IF NOT EXISTS google_maps_link TEXT");
      await pool.query("ALTER TABLE societies ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'base'");
      await pool.query("ALTER TABLE societies ADD COLUMN IF NOT EXISTS sponsor_name TEXT");
      await pool.query("ALTER TABLE societies ADD COLUMN IF NOT EXISTS sponsor_url TEXT");
      await pool.query("ALTER TABLE societies ADD COLUMN IF NOT EXISTS sponsor_logo TEXT");

      // One-time migration: carry over any societies previously listed as Pro in section_releases
      try {
        const initCheck = await pool.query("SELECT value FROM app_settings WHERE key = 'society_plans_initialized' LIMIT 1");
        if (initCheck.rows.length === 0) {
          const srRow = await pool.query("SELECT value FROM app_settings WHERE key = 'section_releases' LIMIT 1");
          const rteCfg = srRow.rows[0]?.value?.society_results_rte?.societa;
          if (rteCfg?.enabled && rteCfg?.mode === 'specific' && Array.isArray(rteCfg.allowedSocieties) && rteCfg.allowedSocieties.length > 0) {
            for (const socName of rteCfg.allowedSocieties) {
              if (typeof socName === 'string' && socName.trim()) {
                await pool.query(
                  "UPDATE societies SET plan = 'pro' WHERE LOWER(TRIM(name)) = LOWER(TRIM($1))",
                  [socName]
                );
              }
            }
          }
          await pool.query(
            "INSERT INTO app_settings (key, value, updated_at) VALUES ('society_plans_initialized', $1, CURRENT_TIMESTAMP) ON CONFLICT (key) DO NOTHING",
            [JSON.stringify({ initialized: true, at: new Date().toISOString() })]
          );
        }
        // Keep society section releases in sync on startup (never touches tiratori rules)
        await syncAllSocietyPlansToReleases();
      } catch (migErr) {
        console.warn('Society plans one-time migration warning:', migErr);
      }
      
      // Create virtual society for international shooters
      await pool.query(`
        INSERT INTO societies (name, code, city, region) 
        VALUES ('INTERNATIONAL SHOOTERS', 'INT00', 'Virtual', 'International')
        ON CONFLICT DO NOTHING
      `);
    } catch (e) {
      console.log("Column contact_name, logo, opening_hours or disciplines might already exist or error adding it:", e);
    }

    try {
      await pool.query("ALTER TABLE societies ALTER COLUMN email DROP NOT NULL");
      await pool.query("ALTER TABLE societies ADD CONSTRAINT societies_name_key UNIQUE (name)");
    } catch (_) {
      // Ignore if constraint already exists
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        visibility TEXT NOT NULL,
        discipline TEXT NOT NULL,
        location TEXT NOT NULL,
        targets INTEGER NOT NULL,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        cost TEXT,
        notes TEXT,
        poster_url TEXT,
        registration_link TEXT,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    try {
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS registration_link TEXT`);
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS prize_settings TEXT`);
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'open'`);
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS ranking_logic TEXT DEFAULT 'individual'`);
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS ranking_preference_override TEXT`);
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS has_society_ranking BOOLEAN DEFAULT FALSE`);
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS has_team_ranking BOOLEAN DEFAULT FALSE`);
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS is_management_enabled BOOLEAN DEFAULT FALSE`);
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS is_public BOOLEAN DEFAULT FALSE`);
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS region TEXT`);
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS total_fields INTEGER DEFAULT 1`);
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS total_rounds INTEGER DEFAULT 1`);
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS use_fields_capacity BOOLEAN DEFAULT FALSE`);
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS start_time TEXT DEFAULT '08:00'`);
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS end_time TEXT DEFAULT '18:00'`);
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS show_time_slot_to_shooters BOOLEAN DEFAULT TRUE`);
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS is_odt_public BOOLEAN DEFAULT FALSE`);
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS tv_settings TEXT`);
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS society_code TEXT`);
      await pool.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS event_code TEXT`);
      await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_events_event_code ON events(event_code) WHERE event_code IS NOT NULL`);

      // One-time backfill for existing events missing a human-readable GAR-YYYY-NNNN code
      const { rows: missingCodeEvents } = await pool.query(`
        SELECT id, start_date, created_at
        FROM events
        WHERE event_code IS NULL OR TRIM(event_code) = ''
        ORDER BY start_date ASC NULLS LAST, created_at ASC NULLS LAST, id ASC
      `);
      if (missingCodeEvents.length > 0) {
        const { rows: existingCodes } = await pool.query(`
          SELECT event_code FROM events WHERE event_code ~ '^GAR-[0-9]{4}-[0-9]+$'
        `);
        const maxByYear = new Map<string, number>();
        for (const r of existingCodes) {
          const m = String(r.event_code).match(/^GAR-(\d{4})-(\d+)$/);
          if (!m) continue;
          const cur = maxByYear.get(m[1]) || 0;
          const n = parseInt(m[2], 10);
          if (n > cur) maxByYear.set(m[1], n);
        }
        const fallbackYear = new Date().getFullYear().toString();
        for (const ev of missingCodeEvents) {
          const sd = String(ev.start_date || '').trim();
          const yearMatch = sd.match(/^(\d{4})/);
          const year = yearMatch
            ? yearMatch[1]
            : ev.created_at
              ? String(new Date(ev.created_at).getFullYear())
              : fallbackYear;
          const nextNum = (maxByYear.get(year) || 0) + 1;
          maxByYear.set(year, nextNum);
          const code = `GAR-${year}-${String(nextNum).padStart(4, '0')}`;
          await pool.query(
            `UPDATE events SET event_code = $1 WHERE id = $2 AND (event_code IS NULL OR TRIM(event_code) = '')`,
            [code, ev.id]
          );
        }
      }
    } catch (e) {
      console.log("Error adding columns to events:", e);
    }

    // Add status to competitions
    try {
      await pool.query("ALTER TABLE competitions ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'open'");
      await pool.query("ALTER TABLE competitions ADD COLUMN IF NOT EXISTS hidden_from_user BOOLEAN DEFAULT FALSE");
    } catch (e) {
      console.log("Error adding columns to competitions:", e);
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value JSONB NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Initialize default settings
    await pool.query(`
      INSERT INTO app_settings (key, value)
      VALUES ('event_results_access', '{"tiratori": false, "societa": false}'::jsonb)
      ON CONFLICT (key) DO NOTHING;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS society_access_requests (
        id SERIAL PRIMARY KEY,
        society_name TEXT NOT NULL,
        society_code TEXT,
        contact_name TEXT NOT NULL,
        contact_email TEXT NOT NULL,
        contact_phone TEXT,
        requested_plan TEXT NOT NULL DEFAULT 'base',
        notes TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        admin_notes TEXT,
        reviewed_at TIMESTAMPTZ,
        reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS team_members (
        team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        PRIMARY KEY (team_id, user_id)
      );
    `);
    
    await pool.query(`
      CREATE TABLE IF NOT EXISTS event_teams (
        id SERIAL PRIMARY KEY,
        event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        society TEXT NOT NULL,
        type TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Add event_team_id to competitions
    try {
      await pool.query("ALTER TABLE competitions ADD COLUMN IF NOT EXISTS event_team_id INTEGER REFERENCES event_teams(id) ON DELETE SET NULL");
    } catch (e) {
      console.log("Failed to add event_team_id column:", e);
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS challenges (
        id TEXT PRIMARY KEY,
        society_id INTEGER NOT NULL REFERENCES societies(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        discipline TEXT NOT NULL,
        mode TEXT NOT NULL,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        prize TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS vapid_keys (
        id INTEGER PRIMARY KEY DEFAULT 1,
        public_key TEXT NOT NULL,
        private_key TEXT NOT NULL
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        subscription JSONB NOT NULL,
        device_label TEXT,
        user_agent TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, subscription)
      );
      ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS device_label TEXT;
      ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS user_agent TEXT;
      ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS notification_settings (
        id SERIAL PRIMARY KEY,
        user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        global_enabled BOOLEAN DEFAULT TRUE,
        rate_limit INTEGER DEFAULT 5,
        templates JSONB DEFAULT '{"new_competition": "Nuova gara pubblicata: {competition_name} presso {society_name}!", "score_update": "Risultati aggiornati per {competition_name}. Controlla la tua posizione!", "new_challenge": "{shooter_name} ti ha sfidato! Accetta la sfida nel tuo profilo.", "challenge_completed": "Sfida completata! {winner_name} ha vinto contro {loser_name}!", "competition_reminder": "Com''è andata oggi a {competition_name}? Inserisci il risultato per vedere come cambia la tua media!", "registrations_opened": "Le iscrizioni per la gara {competition_name} presso {society_name} sono ora aperte! Iscriviti subito!"}'::jsonb,
        muted_entities JSONB DEFAULT '[]'::jsonb,
        admin_notifications_enabled BOOLEAN DEFAULT TRUE,
        admin_compact_mode BOOLEAN DEFAULT FALSE,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS notifications (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        url TEXT,
        read BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS scheduled_broadcasts (
        id SERIAL PRIMARY KEY,
        target_type TEXT NOT NULL,
        target_id TEXT,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        scheduled_at TIMESTAMP NOT NULL,
        send_push BOOLEAN DEFAULT TRUE,
        send_email BOOLEAN DEFAULT FALSE,
        email_subject TEXT,
        email_body TEXT,
        sent BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    await pool.query(`ALTER TABLE scheduled_broadcasts ADD COLUMN IF NOT EXISTS send_push BOOLEAN DEFAULT TRUE`);
    await pool.query(`ALTER TABLE scheduled_broadcasts ADD COLUMN IF NOT EXISTS send_email BOOLEAN DEFAULT FALSE`);
    await pool.query(`ALTER TABLE scheduled_broadcasts ADD COLUMN IF NOT EXISTS email_subject TEXT`);
    await pool.query(`ALTER TABLE scheduled_broadcasts ADD COLUMN IF NOT EXISTS email_body TEXT`);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS event_registrations (
        id SERIAL PRIMARY KEY,
        event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        registration_day TEXT NOT NULL,
        registration_type TEXT NOT NULL,
        shotgun_brand TEXT NOT NULL,
        shotgun_model TEXT,
        cartridge_brand TEXT NOT NULL,
        cartridge_model TEXT,
        shooting_session TEXT NOT NULL,
        notes TEXT,
        phone TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(event_id, user_id)
      );
    `);

    // Add updated_at if it's missing (for existing tables)
    try {
      await pool.query("ALTER TABLE event_registrations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP");
    } catch (_e) {
      // column might already exist
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS event_squads (
        id SERIAL PRIMARY KEY,
        event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        squad_number INTEGER NOT NULL,
        field_number INTEGER NOT NULL,
        start_time TEXT NOT NULL,
        is_locked BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Add is_locked column if it doesn't exist
    await pool.query("ALTER TABLE event_squads ADD COLUMN IF NOT EXISTS is_locked BOOLEAN DEFAULT FALSE").catch(() => {});
    await pool.query("ALTER TABLE event_squads ADD COLUMN IF NOT EXISTS squad_day TEXT").catch(() => {});
    await pool.query("ALTER TABLE event_squads ADD COLUMN IF NOT EXISTS round_number INTEGER DEFAULT 1").catch(() => {});

    await pool.query(`
      CREATE TABLE IF NOT EXISTS event_squad_members (
        squad_id INTEGER REFERENCES event_squads(id) ON DELETE CASCADE,
        registration_id INTEGER REFERENCES event_registrations(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        bib_number INTEGER,
        PRIMARY KEY (squad_id, registration_id)
      );
    `);

    // Add bib_number column if it doesn't exist
    await pool.query("ALTER TABLE event_squad_members ADD COLUMN IF NOT EXISTS bib_number INTEGER").catch(() => {});
    
    // Add columns for original registration tracking
    await pool.query("ALTER TABLE event_registrations ADD COLUMN IF NOT EXISTS original_registration_day TEXT").catch(() => {});
    await pool.query("ALTER TABLE event_registrations ADD COLUMN IF NOT EXISTS original_shooting_session TEXT").catch(() => {});

    // Create regional championships table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS regional_championships (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        year INTEGER NOT NULL,
        season TEXT NOT NULL,
        region TEXT NOT NULL,
        discipline TEXT NOT NULL,
        trial1_name TEXT,
        trial1_event_id TEXT,
        trial2_name TEXT,
        trial2_event_id TEXT,
        trial3_name TEXT,
        trial3_event_id TEXT,
        trial4_name TEXT,
        trial4_event_id TEXT,
        is_visible BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `).catch((err) => {
      console.error("Error creating regional_championships table:", err);
    });
    await pool.query("ALTER TABLE regional_championships ADD COLUMN IF NOT EXISTS is_visible BOOLEAN DEFAULT true").catch(() => {});

    // Persistent Coach AI saved advices (synced across all devices per user)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS coach_saved_advice (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        question TEXT NOT NULL,
        answer TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_coach_saved_advice_user_id ON coach_saved_advice (user_id, created_at DESC);
    `).catch((err) => {
      console.error("Error creating coach_saved_advice table:", err);
    });

    // Lightweight gzip-compressed Snapshot Archive for Admin (max 10) and PRO Societies (max 5 each)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS data_snapshots (
        id SERIAL PRIMARY KEY,
        scope TEXT NOT NULL,
        society_id INTEGER,
        label TEXT NOT NULL,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        summary JSONB NOT NULL DEFAULT '{}'::jsonb,
        size_bytes INTEGER NOT NULL DEFAULT 0,
        compressed_data BYTEA NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_data_snapshots_scope_soc ON data_snapshots (scope, society_id, created_at DESC);
    `).catch((err) => {
      console.error("Error creating data_snapshots table:", err);
    });

    // Audit log for explicit click-to-reveal contact actions (Super Admin email, Admin/Society phone)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS contact_reveal_logs (
        id SERIAL PRIMARY KEY,
        viewer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        viewer_role TEXT NOT NULL,
        target_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        field_type TEXT NOT NULL,
        context TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_contact_reveal_logs_created_at ON contact_reveal_logs (created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_contact_reveal_logs_target_user ON contact_reveal_logs (target_user_id, created_at DESC);
    `).catch((err) => {
      console.error("Error creating contact_reveal_logs table:", err);
    });

    // Community & Gruppi tables (gated by section_releases.community, Admin-only by default)
    await initCommunityTables(pool);

    // Create friendly challenges table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS friendly_challenges (
        id TEXT PRIMARY KEY,
        creator_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        discipline TEXT NOT NULL,
        location TEXT NOT NULL,
        group_by_category BOOLEAN DEFAULT false,
        shooters TEXT NOT NULL,
        status TEXT DEFAULT 'completed',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `).catch((err) => {
      console.error("Error creating friendly_challenges table:", err);
    });

    // Create social reel projects table for Admin Kit Social & Reel Studio
    await pool.query(`
      CREATE TABLE IF NOT EXISTS social_reel_projects (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        audience TEXT NOT NULL DEFAULT 'tiratori',
        caption TEXT NOT NULL DEFAULT '',
        edit_guide TEXT NOT NULL DEFAULT '',
        slides_json TEXT NOT NULL,
        slide_count INTEGER NOT NULL DEFAULT 0,
        created_by INTEGER,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `).catch((err) => {
      console.error("Error creating social_reel_projects table:", err);
    });

    // Initialize VAPID keys
    try {
      const { rows: vapidRows } = await pool.query("SELECT * FROM vapid_keys WHERE id = 1");
      if (vapidRows.length === 0) {
        const vapidKeys = webpush.generateVAPIDKeys();
        await pool.query(
          "INSERT INTO vapid_keys (id, public_key, private_key) VALUES (1, $1, $2)",
          [vapidKeys.publicKey, vapidKeys.privateKey]
        );
        webpush.setVapidDetails(
          'mailto:snecaj@gmail.com',
          vapidKeys.publicKey,
          vapidKeys.privateKey
        );
      } else {
        webpush.setVapidDetails(
          'mailto:snecaj@gmail.com',
          vapidRows[0].public_key,
          vapidRows[0].private_key
        );
      }
    } catch (e) {
      console.log("Error initializing VAPID keys:", e);
    }

    // Create default admin user if not exists
    const { rows } = await pool.query("SELECT * FROM users WHERE email = $1", ['snecaj@gmail.com']);
    if (rows.length === 0) {
      const initialAdminPass = process.env.INITIAL_ADMIN_PASSWORD || crypto.randomBytes(12).toString('base64url');
      const salt = bcrypt.genSaltSync(10);
      const hash = bcrypt.hashSync(initialAdminPass, salt);
      await pool.query(
        "INSERT INTO users (name, surname, email, password, role, email_verified, is_super_admin) VALUES ($1, $2, $3, $4, $5, $6, $7)",
        ['Admin', 'User', 'snecaj@gmail.com', hash, 'admin', true, true]
      );
      console.log(
        process.env.INITIAL_ADMIN_PASSWORD
          ? "✅ Default admin user created for snecaj@gmail.com from INITIAL_ADMIN_PASSWORD."
          : "⚠️ Default admin user created for snecaj@gmail.com with a random initial password (set INITIAL_ADMIN_PASSWORD or update via DB)."
      );
    } else {
      // Admin exists, ensure it is verified and marked as Super Admin
      if (rows[0].email === 'snecaj@gmail.com' && (!rows[0].email_verified || !rows[0].is_super_admin || rows[0].role !== 'admin')) {
        await pool.query(
          "UPDATE users SET email_verified = true, role = 'admin', is_super_admin = true WHERE email = $1",
          ['snecaj@gmail.com']
        );
        console.log("✅ Master admin verified and promoted to Super Admin automatically.");
      }
      console.log("✅ Admin user verified in database.");
    }

    // Note: automatic society seeding from free-text fields in users/teams/events/competitions was intentionally removed
    // so regional names (e.g. from Rappresentativa Regionale) and ad-hoc locations are not created as ghost societies.

    // Migration: Update qualifications for existing users based on birth_date
    try {
      const { rows: existingUsers } = await pool.query("SELECT id, birth_date, qualification, name FROM users WHERE (birth_date IS NOT NULL AND birth_date != '') OR (name IS NOT NULL AND name != '')");
      for (const u of existingUsers) {
        const newQual = getAutoQualification(u.birth_date, u.qualification, u.name);
        if (newQual !== u.qualification) {
          await pool.query("UPDATE users SET qualification = $1 WHERE id = $2", [newQual, u.id]);
        }
      }
      console.log("✅ Qualifications migration completed.");
    } catch (err) {
      console.error("❌ Error in qualifications migration:", err);
    }

    // Backfill ONLY missing category_at_time on competitions (never overwrite already recorded historical categories)
    try {
      const { rows: competitionsToBackfill } = await pool.query(`
        SELECT c.id, c.user_id, c.discipline, c.date, c.category_at_time, u.discipline_categories, u.category, u.is_cacciatore, u.is_amatore
        FROM competitions c
        JOIN users u ON c.user_id = u.id
        WHERE (c.category_at_time IS NULL OR c.category_at_time = '')
          AND (u.is_cacciatore IS NULL OR u.is_cacciatore = FALSE)
          AND (u.is_amatore IS NULL OR u.is_amatore = FALSE)
      `);
      
      let updatedCount = 0;
      for (const comp of competitionsToBackfill) {
        const historicalCat = await resolveHistoricalUserCategory(
          Number(comp.user_id),
          null,
          comp.discipline_categories,
          comp.discipline,
          comp.date
        );
        const resolved = (historicalCat && historicalCat !== 'N/D') ? historicalCat : comp.category;
        if (resolved) {
          const expectedCat = normalizeCategoryBackend(resolved);
          await pool.query(
            "UPDATE competitions SET category_at_time = $1 WHERE id = $2",
            [expectedCat, comp.id]
          );
          updatedCount++;
        }
      }
      if (updatedCount > 0) {
        console.log(`✅ Automated missing categories backfill completed: updated ${updatedCount} competition categories (historical lookup).`);
      }
    } catch (backfillErr) {
      console.error("❌ Exception during automated categories backfill:", backfillErr);
    }

    // Apply any scheduled category updates whose effective_date has arrived
    await applyDueScheduledCategoryUpdates();

    // Normalize existing users.category to use standard E, 1*, 2*, 3*
    try {
      const { rows: usersToNormalize } = await pool.query("SELECT id, category FROM users WHERE category IS NOT NULL AND category != '' AND (is_cacciatore IS NULL OR is_cacciatore = FALSE)");
      let normalizedUsersCount = 0;
      for (const u of usersToNormalize) {
        const expected = normalizeCategoryBackend(u.category);
        if (expected !== u.category) {
          await pool.query("UPDATE users SET category = $1 WHERE id = $2", [expected, u.id]);
          normalizedUsersCount++;
        }
      }
      if (normalizedUsersCount > 0) {
        console.log(`✅ Normalized ${normalizedUsersCount} users' categories to standard E, 1*, 2*, 3*.`);
      }
    } catch (err) {
      console.error("❌ Error normalizing users' categories:", err);
    }

    // Normalize existing competitions.category_at_time to use standard E, 1*, 2*, 3*
    try {
      const { rows: compsToNormalize } = await pool.query("SELECT id, category_at_time FROM competitions WHERE category_at_time IS NOT NULL AND category_at_time != ''");
      let normalizedCompsCount = 0;
      for (const c of compsToNormalize) {
        const expected = normalizeCategoryBackend(c.category_at_time);
        if (expected !== c.category_at_time) {
          await pool.query("UPDATE competitions SET category_at_time = $1 WHERE id = $2", [expected, c.id]);
          normalizedCompsCount++;
        }
      }
      if (normalizedCompsCount > 0) {
        console.log(`✅ Normalized ${normalizedCompsCount} competitions' category_at_time to standard E, 1*, 2*, 3*.`);
      }
    } catch (err) {
      console.error("❌ Error normalizing competitions' categories:", err);
    }

    // Backfill participant category positions for all events with linked competitions
    try {
      const { rows: eventIds } = await pool.query(
        "SELECT DISTINCT event_id FROM competitions WHERE event_id IS NOT NULL"
      );
      for (const row of eventIds) {
        if (row.event_id) {
          await syncEventParticipantPositions(row.event_id);
        }
      }
      if (eventIds.length > 0) {
        console.log(`✅ Synced participant positions across ${eventIds.length} events.`);
      }
    } catch (err) {
      console.error("❌ Error syncing participant positions at startup:", err);
    }

    // Migration: Cleanup extra 0 series for competitions and sync event targets
    try {
      const { rows: targetEvents } = await pool.query(
        "SELECT id, name, targets FROM events WHERE name ILIKE '%Prova Regionale%' OR name ILIKE '%Lazio%'"
      );
      console.log("🔍 Checking events for series cleanup:", targetEvents);

      for (const evt of targetEvents) {
        const { rows: evtComps } = await pool.query(
          "SELECT id, totaltargets, totalscore, scores FROM competitions WHERE event_id = $1",
          [evt.id]
        );
        console.log(`🔍 Event ${evt.name} (${evt.id}) has ${evtComps.length} competitions. Event targets: ${evt.targets}`);
        
        let maxNonZeroSeriesInEvent = 0;
        for (const c of evtComps) {
          const scores = typeof c.scores === 'string' ? JSON.parse(c.scores) : (c.scores || []);
          const nonZeroLen = scores.reduce((acc: number, val: number, idx: number) => val > 0 ? idx + 1 : acc, 0);
          if (nonZeroLen > maxNonZeroSeriesInEvent) {
            maxNonZeroSeriesInEvent = nonZeroLen;
          }
        }
        console.log(`🔍 Event ${evt.name}: max non-zero series count = ${maxNonZeroSeriesInEvent}`);
        
        if (maxNonZeroSeriesInEvent > 0 && evt.targets > maxNonZeroSeriesInEvent * 25) {
          const correctTargets = maxNonZeroSeriesInEvent * 25;
          console.log(`🔧 Updating event ${evt.name} targets from ${evt.targets} to ${correctTargets}`);
          await pool.query("UPDATE events SET targets = $1 WHERE id = $2", [correctTargets, evt.id]);
          await pool.query("UPDATE competitions SET totaltargets = $1 WHERE event_id = $2", [correctTargets, evt.id]);
        }
      }

      const { rows: allComps } = await pool.query(
        "SELECT id, name, totaltargets, totalscore, scores, averageperseries FROM competitions WHERE scores IS NOT NULL"
      );
      let cleanedCount = 0;
      for (const c of allComps) {
        const scores: number[] = typeof c.scores === 'string' ? JSON.parse(c.scores) : (c.scores || []);
        if (!Array.isArray(scores) || scores.length <= 1) continue;
        
        let lastNonZeroIdx = -1;
        for (let i = scores.length - 1; i >= 0; i--) {
          if (scores[i] > 0) {
            lastNonZeroIdx = i;
            break;
          }
        }
        
        const actualSeriesCount = lastNonZeroIdx >= 0 ? lastNonZeroIdx + 1 : 1;
        const expectedMaxSeries = Math.max(1, Math.ceil((c.totaltargets || 25) / 25));
        
        if (scores.length > actualSeriesCount && actualSeriesCount <= expectedMaxSeries) {
          const trimmedScores = scores.slice(0, Math.max(actualSeriesCount, expectedMaxSeries));
          if (trimmedScores.length < scores.length) {
            const sumScore = trimmedScores.reduce((a, b) => a + b, 0);
            const newAvg = trimmedScores.length > 0 ? sumScore / trimmedScores.length : 0;
            
            await pool.query(
              "UPDATE competitions SET scores = $1, averageperseries = $2 WHERE id = $3",
              [JSON.stringify(trimmedScores), newAvg, c.id]
            );
            cleanedCount++;
          }
        }
      }
      if (cleanedCount > 0) {
        console.log(`✅ Cleaned up extra zero series for ${cleanedCount} competitions.`);
      }
    } catch (err) {
      console.error("❌ Error in extra series cleanup migration:", err);
    }

    console.log('Connected to PostgreSQL database and initialized tables.');

    // Ensure admin has the registrations_opened template
    try {
      const { rows: adminRows } = await pool.query("SELECT id FROM users WHERE email = 'snecaj@gmail.com'");
      if (adminRows.length > 0) {
        const adminId = adminRows[0].id;
        const { rows: settingsRows } = await pool.query("SELECT templates FROM notification_settings WHERE user_id = $1", [adminId]);
        if (settingsRows.length > 0) {
          let currentTemplates = settingsRows[0].templates || {};
          if (!currentTemplates.registrations_opened) {
            currentTemplates.registrations_opened = "Le iscrizioni per la gara {competition_name} presso {society_name} sono ora aperte! Iscriviti subito!";
            await pool.query("UPDATE notification_settings SET templates = $1 WHERE user_id = $2", [JSON.stringify(currentTemplates), adminId]);
            console.log("Added registrations_opened template to admin settings.");
          }
        }
      }
    } catch (e) {
      console.log("Error ensuring admin template:", e);
    }

    // Migration: Normalize discipline codes across all core tables
    try {
      const discTables = [
        'competitions',
        'events',
        'teams',
        'challenges',
        'regional_championships',
        'friendly_challenges'
      ];
      let totalNormRows = 0;
      for (const table of discTables) {
        const { rows: distinctDiscs } = await pool.query(
          `SELECT DISTINCT discipline FROM ${table} WHERE discipline IS NOT NULL AND discipline != ''`
        );
        for (const row of distinctDiscs) {
          const norm = normalizeDisciplineBackend(row.discipline);
          if (norm && norm !== row.discipline) {
            const upd = await pool.query(
              `UPDATE ${table} SET discipline = $1 WHERE discipline = $2`,
              [norm, row.discipline]
            );
            totalNormRows += upd.rowCount || 0;
          }
        }
      }

      const { rows: socRows } = await pool.query(
        "SELECT id, disciplines FROM societies WHERE disciplines IS NOT NULL AND disciplines != ''"
      );
      for (const soc of socRows) {
        const normSocDisc = normalizeSocietyDisciplinesBackend(soc.disciplines);
        if (normSocDisc && normSocDisc !== soc.disciplines) {
          await pool.query("UPDATE societies SET disciplines = $1 WHERE id = $2", [normSocDisc, soc.id]);
          totalNormRows++;
        }
      }

      if (totalNormRows > 0) {
        console.log(`✅ Normalized discipline codes across ${totalNormRows} database records.`);
      }
    } catch (discMigErr) {
      console.error("❌ Error normalizing discipline codes:", discMigErr);
    }
    isDatabaseReady = true;
  } catch (err) {
    isDatabaseReady = false;
    console.error('Error initializing database', err);
  }
};

  // Setup cron job for upcoming events (2 days before)
  cron.schedule('0 10 * * *', async () => {
    if (!process.env.DATABASE_URL || !isDatabaseReady) return;
    try {
      const targetDate = new Date();
      targetDate.setDate(targetDate.getDate() + 2);
      const targetDateStr = targetDate.toISOString().split('T')[0];

      const { rows: events } = await pool.query(
        "SELECT * FROM events WHERE start_date = $1",
        [targetDateStr]
      );

      for (const event of events) {
        let userIds: number[] = [];
        
        if (event.visibility === 'Pubblica') {
          const { rows: users } = await pool.query("SELECT id FROM users WHERE role != 'society'");
          userIds = users.map(u => u.id);
        } else {
          const { rows: creators } = await pool.query("SELECT society FROM users WHERE id = $1", [event.created_by]);
          if (creators.length > 0 && creators[0].society) {
            const { rows: users } = await pool.query("SELECT id FROM users WHERE role != 'society' AND society = $1", [creators[0].society]);
            userIds = users.map(u => u.id);
          }
        }

        if (userIds.length > 0) {
          await sendPushNotification(
            userIds, 
            { it: "Gara in arrivo!", en: "Upcoming Event!" }, 
            { 
              it: `La gara "${event.name}" inizierà tra 2 giorni presso ${event.location}.`,
              en: `The event "${event.name}" will start in 2 days at ${event.location}.`
            }, 
            `/events?id=${event.id}`,
            event.visibility === 'Pubblica' ? 'all' : 'society'
          );
        }
      }
    } catch (err) {
      console.error("Error in cron job for upcoming events:", err);
    }
  });

  // Setup cron job for scheduled broadcasts
  let isProcessingScheduledBroadcasts = false;
  let lastBroadcastDbErrorAt = 0;
  cron.schedule('* * * * *', async () => {
    if (!process.env.DATABASE_URL || !isDatabaseReady || isProcessingScheduledBroadcasts) return;
    isProcessingScheduledBroadcasts = true;
    try {
      const now = new Date();
      const { rows: pendingBroadcasts } = await pool.query(
        "SELECT * FROM scheduled_broadcasts WHERE sent = FALSE AND scheduled_at <= $1",
        [now]
      );

      for (const broadcast of pendingBroadcasts) {
        try {
          const shouldSendPush = broadcast.send_push !== false;
          const shouldSendEmail = broadcast.send_email === true;
          if (shouldSendPush) {
            const userIds = await getTargetUserIds(broadcast.target_type, broadcast.target_id);
            if (userIds.length > 0) {
              const recipientType = broadcast.target_type === 'all_shooters' ? 'all' : (broadcast.target_type === 'shooters_of_society' ? 'society' : undefined);
              await sendPushNotification(userIds, `Broadcast: ${broadcast.title}`, broadcast.body, '/dashboard', recipientType);
            }
          }
          if (shouldSendEmail) {
            await sendBroadcastEmails(
              broadcast.target_type,
              broadcast.target_id,
              broadcast.email_subject || broadcast.title,
              broadcast.email_body || broadcast.body
            );
          }
          await pool.query("UPDATE scheduled_broadcasts SET sent = TRUE WHERE id = $1", [broadcast.id]);
        } catch (err) {
          console.error('Error processing scheduled broadcast:', err);
        }
      }
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      const isConnTimeout =
        msg.includes('timeout') ||
        msg.includes('ECONNRESET') ||
        msg.includes('ETIMEDOUT') ||
        msg.includes('terminated');
      const nowMs = Date.now();
      if (isConnTimeout) {
        if (nowMs - lastBroadcastDbErrorAt > 5 * 60 * 1000) {
          lastBroadcastDbErrorAt = nowMs;
          console.warn(`Scheduled broadcasts check skipped due to transient DB connection issue: ${msg}`);
        }
      } else {
        console.error("Error in cron job for scheduled broadcasts:", err);
      }
    } finally {
      isProcessingScheduledBroadcasts = false;
    }
  });

  // Check hourly (at :01 past each hour) if any scheduled category updates reached their effective date in Europe/Rome
  cron.schedule('1 * * * *', async () => {
    if (!process.env.DATABASE_URL || !isDatabaseReady) return;
    try {
      await applyDueScheduledCategoryUpdates();
    } catch (err) {
      console.error("Error in cron job for scheduled category updates:", err);
    }
  });

  // Weekly FITAV directory alignment check: every Monday at 08:00 (Europe/Rome)
  cron.schedule('0 8 * * 1', async () => {
    if (!process.env.DATABASE_URL || !isDatabaseReady) return;
    try {
      await ensureWeeklyFitavSyncForCurrentWeek();
    } catch (err: any) {
      console.error("Error in weekly FITAV alignment cron job:", err);
      await sendFitavSyncFailureReminder(err?.message || 'Errore di connessione FITAV', getMostRecentMonday0800Rome(new Date()).getTime());
    }
  }, { timezone: 'Europe/Rome' });

  // Safety-net check every 30 minutes in case a restart or missed cron tick skipped Monday 08:00 Europe/Rome
  cron.schedule('*/30 * * * *', async () => {
    if (!process.env.DATABASE_URL || !isDatabaseReady) return;
    try {
      await ensureWeeklyFitavSyncForCurrentWeek();
    } catch (err) {
      console.error("Error in weekly FITAV alignment safety-net check:", err);
    }
  }, { timezone: 'Europe/Rome' });

  // Setup cron job for competition reminders (at 8 PM)
  cron.schedule('0 20 * * *', async () => {
    if (!process.env.DATABASE_URL || !isDatabaseReady) return;
    try {
      const today = new Date();
      const todayStr = today.toISOString().split('T')[0];

      // Find competitions scheduled for today that have no score (totalscore = 0)
      // We check if today is the last day of the competition (enddate if exists, otherwise date)
      // AND we ensure the competition is actually linked to the user in their history (user_id matches)
      const { rows: pendingCompetitions } = await pool.query(
        "SELECT user_id, name FROM competitions WHERE COALESCE(NULLIF(enddate, ''), date) = $1 AND totalscore = 0 AND hidden_from_user = FALSE",
        [todayStr]
      );

      if (pendingCompetitions.length === 0) return;

      // Group by user to avoid multiple notifications if they have multiple empty competitions today
      const userNotifications = new Map<number, string[]>();
      for (const comp of pendingCompetitions) {
        if (!userNotifications.has(comp.user_id)) {
          userNotifications.set(comp.user_id, []);
        }
        userNotifications.get(comp.user_id)!.push(comp.name);
      }

      for (const [userId, compNames] of userNotifications.entries()) {
        const names = compNames.join(', ');
        await sendPushNotification(
          [userId], 
          { it: "Com'è andata oggi?", en: "How did it go today?" }, 
          { 
            it: `Com'è andata oggi a ${names}? Inserisci il risultato per vedere come cambia la tua media!`,
            en: `How did it go today at ${names}? Enter your score to see how your average changes!`
          }, 
          `/history`,
          'all'
        );
      }
    } catch (err) {
      console.error("Error in cron job for competition reminders:", err);
    }
  });

  const activeUsers = new Map<number, number>();

// Authentication Middleware
const authenticateToken = (req: any, res: any, next: any) => {
  const authHeader = req.headers['authorization'];
  const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1]?.trim() : null;
  const token = (bearerToken && bearerToken !== 'null' && bearerToken !== 'undefined' && bearerToken !== 'session')
    ? bearerToken
    : req.cookies?.auth_token;

  if (!token) return res.sendStatus(401);

  jwt.verify(token, JWT_SECRET, async (err: any, decoded: any) => {
    if (err || !decoded?.id) return res.sendStatus(403);
    try {
      const { rows } = await pool.query(
        'SELECT id, name, surname, email, role, is_super_admin, society, status FROM users WHERE id = $1',
        [decoded.id]
      );
      if (rows.length === 0) return res.sendStatus(401);
      const dbUser = rows[0];
      if (dbUser.status && dbUser.status !== 'active') {
        return res.status(403).json({ error: 'Account non attivo o sospeso.' });
      }
      req.user = {
        id: dbUser.id,
        name: dbUser.name,
        surname: dbUser.surname,
        email: dbUser.email,
        role: dbUser.role,
        is_super_admin: !!dbUser.is_super_admin || String(dbUser.email || '').trim().toLowerCase() === 'snecaj@gmail.com',
        society: dbUser.society,
        status: dbUser.status
      };
      activeUsers.set(dbUser.id, Date.now());
      next();
    } catch (dbErr) {
      console.error('Auth DB verification error:', dbErr);
      return res.sendStatus(500);
    }
  });
};

const isSuperAdminUser = (u: any): boolean => {
  if (!u) return false;
  return !!u.is_super_admin || String(u.email || '').trim().toLowerCase() === 'snecaj@gmail.com';
};

/**
 * Masks sensitive contact fields (`email`, `pending_claim_email`, `phone`) for API responses.
 * Always leaves a user's own record untouched when `viewerUserId` matches `row.id`.
 */
const maskUserContactsForResponse = (row: any, viewerUserId?: number | null) => {
  if (!row) return row;
  if (viewerUserId && Number(row.id) === Number(viewerUserId)) {
    return {
      ...row,
      email_masked: false,
      phone_masked: false,
      has_real_email: !!row.email && !isFitavPlaceholderEmail(row.email),
      has_phone: !!row.phone,
    };
  }
  const rawEmail = row.email ? String(row.email).trim() : '';
  const rawPendingEmail = row.pending_claim_email ? String(row.pending_claim_email).trim() : '';
  const rawPhone = row.phone ? String(row.phone).trim() : '';
  const hasRealEmail = !!rawEmail && !isFitavPlaceholderEmail(rawEmail);
  return {
    ...row,
    ...(Object.prototype.hasOwnProperty.call(row, 'email')
      ? {
          email: rawEmail ? maskEmail(rawEmail) : row.email,
          email_masked: hasRealEmail,
          has_real_email: hasRealEmail,
        }
      : {}),
    ...(Object.prototype.hasOwnProperty.call(row, 'pending_claim_email')
      ? {
          pending_claim_email: rawPendingEmail ? maskEmail(rawPendingEmail) : row.pending_claim_email,
        }
      : {}),
    ...(Object.prototype.hasOwnProperty.call(row, 'phone')
      ? {
          phone: rawPhone ? maskPhone(rawPhone) : row.phone,
          phone_masked: !!rawPhone,
          has_phone: !!rawPhone,
        }
      : {}),
  };
};

const requireAdmin = (req: any, res: any, next: any) => {
  if (req.user.role !== 'admin') return res.sendStatus(403);
  next();
};

const requireAdminOrSociety = (req: any, res: any, next: any) => {
  if (req.user.role !== 'admin' && req.user.role !== 'society') return res.sendStatus(403);
  next();
};

// --- API ROUTES ---

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', version: '1.0.0' });
});

app.get('/api/app-version', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.json({
    bootId: SERVER_BOOT_ID,
    buildHash: getCurrentClientBuildHash(),
    hasMajorUpdate: process.env.MAJOR_UPDATE === 'true',
    changeDescription: process.env.UPDATE_DESCRIPTION || ''
  });
});

app.post('/api/coach/chat', authenticateToken, async (req: any, res) => {
  const { message, history, systemInstruction } = req.body;
  
  if (!message) {
    return res.status(400).json({ error: 'Messaggio mancante' });
  }

  try {
    const response = await callGeminiWithRetry(async (ai) => {
      const chat = ai.chats.create({
        model: "gemini-3.5-flash",
        config: {
          systemInstruction: systemInstruction,
        },
        history: history || []
      });
      return await chat.sendMessage({ message });
    });

    res.json({ text: response.text });
  } catch (err: any) {
    console.error('Coach API Error:', err);
    res.status(500).json({ error: `Errore del Coach: ${err.message}` });
  }
});

app.post('/api/ai/generate', authenticateToken, async (req: any, res) => {
  let { prompt, model = "gemini-3.5-flash" } = req.body;
  if (model === "gemini-1.5-flash" || model === "gemini-flash-latest") {
    model = "gemini-3.5-flash";
  }
  
  if (!prompt) {
    return res.status(400).json({ error: 'Prompt mancante' });
  }

  try {
    const response = await callGeminiWithRetry(async (ai) => {
      return await ai.models.generateContent({
        model: model,
        contents: prompt
      });
    });

    res.json({ text: response.text });
  } catch (err: any) {
    console.error('AI Generate Error:', err);
    res.status(500).json({ error: `Errore AI: ${err.message}` });
  }
});

// ============================================================
// Persistent Coach AI Saved Advice (per user, synced in DB)
// ============================================================
app.get('/api/coach/saved-advice', authenticateToken, async (req: any, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, question, answer, created_at
       FROM coach_saved_advice
       WHERE user_id = $1
       ORDER BY created_at DESC, id DESC
       LIMIT 200`,
      [req.user.id]
    );
    res.json(rows);
  } catch (err: any) {
    console.error('Error fetching coach saved advice:', err);
    res.status(500).json({ error: 'Errore caricamento consigli salvati.' });
  }
});

app.post('/api/coach/saved-advice', authenticateToken, async (req: any, res) => {
  try {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const answer = typeof req.body?.answer === 'string' ? req.body.answer.trim() : '';
    if (!question || !answer) {
      return res.status(400).json({ error: 'Domanda e risposta sono obbligatorie.' });
    }
    const safeQuestion = question.slice(0, 4000);
    const safeAnswer = answer.slice(0, 20000);

    const { rows: existing } = await pool.query(
      `SELECT id, question, answer, created_at
       FROM coach_saved_advice
       WHERE user_id = $1 AND question = $2 AND answer = $3
       LIMIT 1`,
      [req.user.id, safeQuestion, safeAnswer]
    );
    if (existing.length > 0) {
      return res.json(existing[0]);
    }

    const { rows } = await pool.query(
      `INSERT INTO coach_saved_advice (user_id, question, answer)
       VALUES ($1, $2, $3)
       RETURNING id, question, answer, created_at`,
      [req.user.id, safeQuestion, safeAnswer]
    );
    res.status(201).json(rows[0]);
  } catch (err: any) {
    console.error('Error saving coach advice:', err);
    res.status(500).json({ error: 'Errore salvataggio consiglio.' });
  }
});

app.delete('/api/coach/saved-advice/:id', authenticateToken, async (req: any, res) => {
  try {
    const adviceId = Number(req.params.id);
    if (!Number.isInteger(adviceId) || adviceId <= 0) {
      return res.status(400).json({ error: 'ID non valido.' });
    }
    const { rowCount } = await pool.query(
      'DELETE FROM coach_saved_advice WHERE id = $1 AND user_id = $2',
      [adviceId, req.user.id]
    );
    if (!rowCount) {
      return res.status(404).json({ error: 'Consiglio non trovato.' });
    }
    res.json({ success: true });
  } catch (err: any) {
    console.error('Error deleting coach advice:', err);
    res.status(500).json({ error: 'Errore eliminazione consiglio.' });
  }
});

// ============================================================
// Lightweight Gzip-Compressed Snapshot Archive
// Admin: max 10 snapshots | PRO Society: max 5 snapshots (own data only)
// ============================================================
const ADMIN_SNAPSHOT_RETENTION = 10;
const SOCIETY_SNAPSHOT_RETENTION = 5;
const HEAVY_IMAGE_KEYS = new Set(['avatar', 'logo', 'sponsor_logo', 'poster_url', 'seriesimages']);
const USER_SENSITIVE_COLUMNS = new Set([
  'password',
  'verification_token',
  'pending_claim_password',
  'is_super_admin',
]);

const isSnapshotAdmin = (user: any): boolean =>
  Boolean(
    user &&
      (user.role === 'admin' ||
        user.is_super_admin ||
        String(user.email || '').trim().toLowerCase() === 'snecaj@gmail.com')
  );

const stripHeavyFieldsFromRow = (row: Record<string, any>, extraSkip?: Set<string>) => {
  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(row)) {
    if (extraSkip && extraSkip.has(k)) continue;
    if (HEAVY_IMAGE_KEYS.has(k) && typeof v === 'string' && v.startsWith('data:')) {
      continue;
    }
    clean[k] = v;
  }
  return clean;
};

const compactNameForMatch = (v: unknown) =>
  String(v || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

const resolveSocietyForSnapshot = async (reqUser: any) => {
  if (!reqUser || reqUser.role !== 'society' || !reqUser.society) return null;
  const userSocNorm = String(reqUser.society).trim().toLowerCase();
  const userSocCompact = compactNameForMatch(userSocNorm);
  const { rows } = await pool.query(
    `SELECT id, name, code, COALESCE(plan, 'base') as plan
     FROM societies
     WHERE LOWER(TRIM(name)) = $1
        OR (TRIM(COALESCE(code, '')) <> '' AND LOWER(TRIM(code)) = $1)
     LIMIT 1`,
    [userSocNorm]
  );
  if (rows.length > 0) return rows[0];
  if (!userSocCompact) return null;
  const { rows: allSocs } = await pool.query(
    `SELECT id, name, code, COALESCE(plan, 'base') as plan FROM societies`
  );
  return allSocs.find((s: any) => compactNameForMatch(s.name) === userSocCompact) || null;
};

const eventMatchesSociety = (evLocation: unknown, soc: { name?: string; code?: string }): boolean => {
  const locNorm = String(evLocation || '').trim().toLowerCase();
  const socNorm = String(soc.name || '').trim().toLowerCase();
  const codeNorm = String(soc.code || '').trim().toLowerCase();
  if (!locNorm) return false;
  if (socNorm && locNorm === socNorm) return true;
  if (codeNorm && locNorm.includes(codeNorm)) return true;
  const locCompact = compactNameForMatch(locNorm);
  const socCompact = compactNameForMatch(socNorm);
  return Boolean(locCompact && socCompact && locCompact === socCompact);
};

const buildAdminSnapshotPayload = async (client: any) => {
  const [
    societiesRes,
    usersRes,
    eventsRes,
    regsRes,
    squadsRes,
    squadMembersRes,
    teamsRes,
    teamMembersRes,
    compsRes,
    schedRes,
  ] = await Promise.all([
    client.query('SELECT * FROM societies ORDER BY id'),
    client.query('SELECT * FROM users ORDER BY id'),
    client.query('SELECT * FROM events ORDER BY id'),
    client.query('SELECT * FROM event_registrations ORDER BY id'),
    client.query('SELECT * FROM event_squads ORDER BY id'),
    client.query('SELECT * FROM event_squad_members ORDER BY squad_id, registration_id'),
    client.query('SELECT * FROM teams ORDER BY id'),
    client.query('SELECT * FROM team_members ORDER BY team_id, user_id'),
    client.query('SELECT * FROM competitions ORDER BY id'),
    client.query('SELECT * FROM scheduled_category_updates ORDER BY id'),
  ]);

  const data = {
    version: 1,
    scope: 'admin' as const,
    exportedAt: new Date().toISOString(),
    tables: {
      societies: societiesRes.rows.map((r: any) => stripHeavyFieldsFromRow(r)),
      users: usersRes.rows.map((r: any) => stripHeavyFieldsFromRow(r, USER_SENSITIVE_COLUMNS)),
      events: eventsRes.rows.map((r: any) => stripHeavyFieldsFromRow(r)),
      event_registrations: regsRes.rows,
      event_squads: squadsRes.rows,
      event_squad_members: squadMembersRes.rows,
      teams: teamsRes.rows,
      team_members: teamMembersRes.rows,
      competitions: compsRes.rows.map((r: any) => stripHeavyFieldsFromRow(r)),
      scheduled_category_updates: schedRes.rows,
    },
  };
  const summary = {
    societies: data.tables.societies.length,
    users: data.tables.users.length,
    events: data.tables.events.length,
    registrations: data.tables.event_registrations.length,
    teams: data.tables.teams.length,
    competitions: data.tables.competitions.length,
  };
  return { data, summary };
};

const buildSocietySnapshotPayload = async (client: any, soc: { id: number; name: string; code?: string }) => {
  const { rows: allEvents } = await client.query('SELECT * FROM events ORDER BY id');
  const socEvents = allEvents
    .filter((ev: any) => eventMatchesSociety(ev.location, soc))
    .map((ev: any) => stripHeavyFieldsFromRow(ev));
  const eventIds = socEvents.map((ev: any) => String(ev.id));

  let regs: any[] = [];
  let squads: any[] = [];
  let squadMembers: any[] = [];
  let teams: any[] = [];
  let teamMembers: any[] = [];
  let comps: any[] = [];

  if (eventIds.length > 0) {
    const [regsRes, squadsRes, teamsRes, compsRes] = await Promise.all([
      client.query('SELECT * FROM event_registrations WHERE event_id = ANY($1::text[]) ORDER BY id', [eventIds]),
      client.query('SELECT * FROM event_squads WHERE event_id = ANY($1::text[]) ORDER BY id', [eventIds]),
      client.query('SELECT * FROM teams WHERE event_id = ANY($1::text[]) ORDER BY id', [eventIds]),
      client.query('SELECT * FROM competitions WHERE event_id = ANY($1::text[]) ORDER BY id', [eventIds]),
    ]);
    regs = regsRes.rows;
    squads = squadsRes.rows;
    teams = teamsRes.rows;
    comps = compsRes.rows.map((r: any) => stripHeavyFieldsFromRow(r));

    const squadIds = squads.map((s: any) => Number(s.id)).filter((n: number) => Number.isInteger(n));
    if (squadIds.length > 0) {
      const { rows } = await client.query(
        'SELECT * FROM event_squad_members WHERE squad_id = ANY($1::int[]) ORDER BY squad_id, registration_id',
        [squadIds]
      );
      squadMembers = rows;
    }

    const teamIds = teams.map((t: any) => Number(t.id)).filter((n: number) => Number.isInteger(n));
    if (teamIds.length > 0) {
      const { rows } = await client.query(
        'SELECT * FROM team_members WHERE team_id = ANY($1::int[]) ORDER BY team_id, user_id',
        [teamIds]
      );
      teamMembers = rows;
    }
  }

  const data = {
    version: 1,
    scope: 'society' as const,
    societyId: soc.id,
    societyName: soc.name,
    exportedAt: new Date().toISOString(),
    tables: {
      events: socEvents,
      event_registrations: regs,
      event_squads: squads,
      event_squad_members: squadMembers,
      teams,
      team_members: teamMembers,
      competitions: comps,
    },
  };
  const summary = {
    events: socEvents.length,
    registrations: regs.length,
    squads: squads.length,
    teams: teams.length,
    competitions: comps.length,
  };
  return { data, summary };
};

const saveCompressedSnapshot = async (params: {
  client: any;
  scope: 'admin' | 'society';
  societyId: number | null;
  label: string;
  createdBy: number | null;
  data: any;
  summary: Record<string, number>;
}) => {
  const { client, scope, societyId, label, createdBy, data, summary } = params;
  const jsonBuf = Buffer.from(JSON.stringify(data), 'utf8');
  const compressed = zlib.gzipSync(jsonBuf, { level: 6 });
  const sizeBytes = compressed.length;

  const { rows } = await client.query(
    `INSERT INTO data_snapshots (scope, society_id, label, created_by, summary, size_bytes, compressed_data)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
     RETURNING id, scope, society_id, label, summary, size_bytes, created_at`,
    [scope, societyId, label, createdBy, JSON.stringify(summary), sizeBytes, compressed]
  );

  const retention = scope === 'admin' ? ADMIN_SNAPSHOT_RETENTION : SOCIETY_SNAPSHOT_RETENTION;
  if (scope === 'admin') {
    await client.query(
      `DELETE FROM data_snapshots
       WHERE scope = 'admin'
         AND id NOT IN (
           SELECT id FROM data_snapshots
           WHERE scope = 'admin'
           ORDER BY created_at DESC, id DESC
           LIMIT $1
         )`,
      [retention]
    );
  } else {
    await client.query(
      `DELETE FROM data_snapshots
       WHERE scope = 'society' AND society_id = $1
         AND id NOT IN (
           SELECT id FROM data_snapshots
           WHERE scope = 'society' AND society_id = $1
           ORDER BY created_at DESC, id DESC
           LIMIT $2
         )`,
      [societyId, retention]
    );
  }

  return rows[0];
};

const ALLOWED_RESTORE_TABLES = new Set([
  'societies',
  'users',
  'events',
  'event_registrations',
  'event_squads',
  'event_squad_members',
  'teams',
  'team_members',
  'competitions',
  'scheduled_category_updates',
]);

const upsertSnapshotTableRows = async (
  client: any,
  tableName: string,
  rows: any[],
  conflictCols: string[],
  forbiddenCols: Set<string> = new Set(),
  syncSerialId = false
) => {
  if (!ALLOWED_RESTORE_TABLES.has(tableName) || !Array.isArray(rows) || rows.length === 0) {
    return 0;
  }
  const { rows: colRows } = await client.query(
    `SELECT column_name, data_type
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1`,
    [tableName]
  );
  const validCols = new Map<string, string>();
  for (const cr of colRows) {
    const col = String(cr.column_name);
    if (!forbiddenCols.has(col)) {
      validCols.set(col, String(cr.data_type));
    }
  }

  let restoredCount = 0;
  for (const rawRow of rows) {
    if (!rawRow || typeof rawRow !== 'object') continue;
    const cols: string[] = [];
    const vals: any[] = [];
    for (const [k, v] of Object.entries(rawRow)) {
      const dtype = validCols.get(k);
      if (!dtype) continue;
      cols.push(k);
      if (v !== null && typeof v === 'object' && (dtype === 'json' || dtype === 'jsonb')) {
        vals.push(JSON.stringify(v));
      } else {
        vals.push(v);
      }
    }
    if (cols.length === 0) continue;
    if (!conflictCols.every((c) => cols.includes(c))) continue;

    const colSql = cols.map((c) => `"${c}"`).join(', ');
    const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
    const updateCols = cols.filter((c) => !conflictCols.includes(c));
    const conflictSql = conflictCols.map((c) => `"${c}"`).join(', ');
    const sql =
      updateCols.length > 0
        ? `INSERT INTO "${tableName}" (${colSql}) VALUES (${placeholders})
           ON CONFLICT (${conflictSql}) DO UPDATE SET ${updateCols
             .map((c) => `"${c}" = EXCLUDED."${c}"`)
             .join(', ')}`
        : `INSERT INTO "${tableName}" (${colSql}) VALUES (${placeholders})
           ON CONFLICT (${conflictSql}) DO NOTHING`;
    await client.query(sql, vals);
    restoredCount++;
  }

  if (syncSerialId && validCols.has('id')) {
    await client
      .query(
        `SELECT setval(
           pg_get_serial_sequence($1, 'id'),
           COALESCE((SELECT MAX(id) FROM "${tableName}"), 1),
           true
         )`,
        [tableName]
      )
      .catch(() => {});
  }
  return restoredCount;
};

const authorizeSnapshotScope = async (reqUser: any) => {
  if (isSnapshotAdmin(reqUser)) {
    return {
      ok: true as const,
      scope: 'admin' as const,
      society: null as null,
      retentionLimit: ADMIN_SNAPSHOT_RETENTION,
    };
  }
  if (reqUser?.role === 'society') {
    const soc = await resolveSocietyForSnapshot(reqUser);
    if (!soc) {
      return { ok: false as const, status: 403, error: 'Società non trovata.' };
    }
    if (String(soc.plan || 'base').toLowerCase() !== 'pro') {
      return {
        ok: false as const,
        status: 403,
        error: 'L’Archivio Snapshot è riservato alle società con piano PRO.',
      };
    }
    return {
      ok: true as const,
      scope: 'society' as const,
      society: soc,
      retentionLimit: SOCIETY_SNAPSHOT_RETENTION,
    };
  }
  return { ok: false as const, status: 403, error: 'Accesso non autorizzato.' };
};

app.get('/api/snapshots', authenticateToken, async (req: any, res) => {
  try {
    const auth = await authorizeSnapshotScope(req.user);
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

    const { rows } =
      auth.scope === 'admin'
        ? await pool.query(
            `SELECT id, scope, society_id, label, summary, size_bytes, created_at
             FROM data_snapshots
             WHERE scope = 'admin'
             ORDER BY created_at DESC, id DESC`
          )
        : await pool.query(
            `SELECT id, scope, society_id, label, summary, size_bytes, created_at
             FROM data_snapshots
             WHERE scope = 'society' AND society_id = $1
             ORDER BY created_at DESC, id DESC`,
            [auth.society!.id]
          );

    res.json({
      scope: auth.scope,
      retentionLimit: auth.retentionLimit,
      snapshots: rows,
    });
  } catch (err: any) {
    console.error('Error listing snapshots:', err);
    res.status(500).json({ error: 'Errore caricamento archivio snapshot.' });
  }
});

app.post('/api/snapshots', authenticateToken, async (req: any, res) => {
  try {
    const auth = await authorizeSnapshotScope(req.user);
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

    const rawLabel = typeof req.body?.label === 'string' ? req.body.label.trim() : '';
    const dateLabel = new Date().toLocaleString('it-IT', { timeZone: 'Europe/Rome' });
    const label = (rawLabel || `Snapshot manuale (${dateLabel})`).slice(0, 120);

    const payload =
      auth.scope === 'admin'
        ? await buildAdminSnapshotPayload(pool)
        : await buildSocietySnapshotPayload(pool, auth.society!);

    const created = await saveCompressedSnapshot({
      client: pool,
      scope: auth.scope,
      societyId: auth.scope === 'society' ? auth.society!.id : null,
      label,
      createdBy: Number(req.user.id) || null,
      data: payload.data,
      summary: payload.summary,
    });

    res.status(201).json({ snapshot: created, retentionLimit: auth.retentionLimit });
  } catch (err: any) {
    console.error('Error creating snapshot:', err);
    res.status(500).json({ error: 'Errore creazione snapshot.' });
  }
});

app.get('/api/snapshots/:id/download', authenticateToken, async (req: any, res) => {
  try {
    const auth = await authorizeSnapshotScope(req.user);
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

    const snapId = Number(req.params.id);
    if (!Number.isInteger(snapId) || snapId <= 0) {
      return res.status(400).json({ error: 'ID snapshot non valido.' });
    }

    const { rows } =
      auth.scope === 'admin'
        ? await pool.query(
            `SELECT id, label, compressed_data, created_at FROM data_snapshots WHERE id = $1 AND scope = 'admin' LIMIT 1`,
            [snapId]
          )
        : await pool.query(
            `SELECT id, label, compressed_data, created_at FROM data_snapshots WHERE id = $1 AND scope = 'society' AND society_id = $2 LIMIT 1`,
            [snapId, auth.society!.id]
          );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Snapshot non trovato.' });
    }

    const jsonBuf = zlib.gunzipSync(rows[0].compressed_data);
    const safePrefix = auth.scope === 'admin' ? 'snapshot_admin' : 'snapshot_societa';
    const fileDate = new Date(rows[0].created_at).toISOString().split('T')[0];
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safePrefix}_${rows[0].id}_${fileDate}.json"`);
    res.send(jsonBuf);
  } catch (err: any) {
    console.error('Error downloading snapshot:', err);
    res.status(500).json({ error: 'Errore download snapshot.' });
  }
});

app.post('/api/snapshots/:id/restore', authenticateToken, async (req: any, res) => {
  const client = await pool.connect();
  try {
    const auth = await authorizeSnapshotScope(req.user);
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

    const snapId = Number(req.params.id);
    if (!Number.isInteger(snapId) || snapId <= 0) {
      return res.status(400).json({ error: 'ID snapshot non valido.' });
    }

    const { rows } =
      auth.scope === 'admin'
        ? await client.query(
            `SELECT id, label, compressed_data FROM data_snapshots WHERE id = $1 AND scope = 'admin' LIMIT 1`,
            [snapId]
          )
        : await client.query(
            `SELECT id, label, compressed_data FROM data_snapshots WHERE id = $1 AND scope = 'society' AND society_id = $2 LIMIT 1`,
            [snapId, auth.society!.id]
          );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Snapshot non trovato.' });
    }

    const parsed = JSON.parse(zlib.gunzipSync(rows[0].compressed_data).toString('utf8'));
    const tables = parsed?.tables;
    if (!tables || typeof tables !== 'object') {
      return res.status(400).json({ error: 'Contenuto snapshot non valido.' });
    }

    await client.query('BEGIN');

    // Automatic safety snapshot right before restoring
    const preRestoreLabel = `Pre-ripristino (${String(rows[0].label).slice(0, 60)})`;
    const prePayload =
      auth.scope === 'admin'
        ? await buildAdminSnapshotPayload(client)
        : await buildSocietySnapshotPayload(client, auth.society!);
    await saveCompressedSnapshot({
      client,
      scope: auth.scope,
      societyId: auth.scope === 'society' ? auth.society!.id : null,
      label: preRestoreLabel,
      createdBy: Number(req.user.id) || null,
      data: prePayload.data,
      summary: prePayload.summary,
    });

    const counts: Record<string, number> = {};

    if (auth.scope === 'admin') {
      counts.societies = await upsertSnapshotTableRows(client, 'societies', tables.societies || [], ['id'], new Set(), true);
      counts.users = await upsertSnapshotTableRows(client, 'users', tables.users || [], ['id'], USER_SENSITIVE_COLUMNS, true);
      counts.events = await upsertSnapshotTableRows(client, 'events', tables.events || [], ['id']);
      counts.event_registrations = await upsertSnapshotTableRows(client, 'event_registrations', tables.event_registrations || [], ['id'], new Set(), true);
      counts.event_squads = await upsertSnapshotTableRows(client, 'event_squads', tables.event_squads || [], ['id'], new Set(), true);
      counts.event_squad_members = await upsertSnapshotTableRows(client, 'event_squad_members', tables.event_squad_members || [], ['squad_id', 'registration_id']);
      counts.teams = await upsertSnapshotTableRows(client, 'teams', tables.teams || [], ['id'], new Set(), true);
      counts.team_members = await upsertSnapshotTableRows(client, 'team_members', tables.team_members || [], ['team_id', 'user_id']);
      counts.competitions = await upsertSnapshotTableRows(client, 'competitions', tables.competitions || [], ['id']);
      counts.scheduled_category_updates = await upsertSnapshotTableRows(client, 'scheduled_category_updates', tables.scheduled_category_updates || [], ['id'], new Set(), true);
    } else {
      // Strictly re-verify every event belongs to this society
      const allowedEvents = (Array.isArray(tables.events) ? tables.events : []).filter((ev: any) =>
        ev && eventMatchesSociety(ev.location, auth.society!)
      );
      const allowedEventIdSet = new Set<string>(allowedEvents.map((ev: any) => String(ev.id)));
      const filterByEvent = (arr: any[]) =>
        (Array.isArray(arr) ? arr : []).filter((r: any) => r && allowedEventIdSet.has(String(r.event_id)));

      const regs = filterByEvent(tables.event_registrations);
      const regIds = new Set<number>(regs.map((r: any) => Number(r.id)));
      const squads = filterByEvent(tables.event_squads);
      const squadIds = new Set<number>(squads.map((s: any) => Number(s.id)));
      const squadMembers = (Array.isArray(tables.event_squad_members) ? tables.event_squad_members : []).filter(
        (m: any) => m && squadIds.has(Number(m.squad_id)) && regIds.has(Number(m.registration_id))
      );
      const teams = filterByEvent(tables.teams);
      const teamIds = new Set<number>(teams.map((t: any) => Number(t.id)));
      const teamMembers = (Array.isArray(tables.team_members) ? tables.team_members : []).filter(
        (m: any) => m && teamIds.has(Number(m.team_id))
      );
      const comps = filterByEvent(tables.competitions);

      counts.events = await upsertSnapshotTableRows(client, 'events', allowedEvents, ['id']);
      counts.event_registrations = await upsertSnapshotTableRows(client, 'event_registrations', regs, ['id'], new Set(), true);
      counts.event_squads = await upsertSnapshotTableRows(client, 'event_squads', squads, ['id'], new Set(), true);
      counts.event_squad_members = await upsertSnapshotTableRows(client, 'event_squad_members', squadMembers, ['squad_id', 'registration_id']);
      counts.teams = await upsertSnapshotTableRows(client, 'teams', teams, ['id'], new Set(), true);
      counts.team_members = await upsertSnapshotTableRows(client, 'team_members', teamMembers, ['team_id', 'user_id']);
      counts.competitions = await upsertSnapshotTableRows(client, 'competitions', comps, ['id']);
    }

    await client.query('COMMIT');
    res.json({ success: true, restored: counts });
  } catch (err: any) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Error restoring snapshot:', err);
    res.status(500).json({ error: 'Errore durante il ripristino dello snapshot.' });
  } finally {
    client.release();
  }
});

app.delete('/api/snapshots/:id', authenticateToken, async (req: any, res) => {
  try {
    const auth = await authorizeSnapshotScope(req.user);
    if (!auth.ok) return res.status(auth.status).json({ error: auth.error });

    const snapId = Number(req.params.id);
    if (!Number.isInteger(snapId) || snapId <= 0) {
      return res.status(400).json({ error: 'ID snapshot non valido.' });
    }

    const { rowCount } =
      auth.scope === 'admin'
        ? await pool.query(
            `DELETE FROM data_snapshots WHERE id = $1 AND scope = 'admin'`,
            [snapId]
          )
        : await pool.query(
            `DELETE FROM data_snapshots WHERE id = $1 AND scope = 'society' AND society_id = $2`,
            [snapId, auth.society!.id]
          );

    if (!rowCount) {
      return res.status(404).json({ error: 'Snapshot non trovato.' });
    }
    res.json({ success: true });
  } catch (err: any) {
    console.error('Error deleting snapshot:', err);
    res.status(500).json({ error: 'Errore eliminazione snapshot.' });
  }
});

// Admin Kit Social & Reel Studio endpoints (CRUD + AI generation)
const ALLOWED_REEL_AUDIENCES = new Set(['tiratori', 'societa', 'evento', 'misto']);
const ALLOWED_REEL_LAYOUTS = new Set(['hero', 'top-card', 'bottom-focus', 'center-stat', 'cta']);
const ALLOWED_BUILTIN_ASSETS = new Set(['hook', 'calendar', 'fields', 'stats', 'warehouse', 'cta']);

function sanitizeReelImageUrl(raw: any): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed;
  }
  return '';
}

function sanitizeReelSlides(rawSlides: any): any[] {
  if (!Array.isArray(rawSlides)) return [];
  return rawSlides.slice(0, 12).map((s: any, idx: number) => {
    const builtinAssetKey =
      typeof s?.builtinAssetKey === 'string' && ALLOWED_BUILTIN_ASSETS.has(s.builtinAssetKey)
        ? s.builtinAssetKey
        : undefined;
    const layout =
      typeof s?.layout === 'string' && ALLOWED_REEL_LAYOUTS.has(s.layout) ? s.layout : 'bottom-focus';
    const overlayNum = Number(s?.overlayStrength);
    const durationNum = Number(s?.durationSec);
    return {
      id: typeof s?.id === 'string' && s.id.trim() ? s.id.trim().slice(0, 64) : `slide_${idx + 1}`,
      fileName:
        typeof s?.fileName === 'string' && s.fileName.trim()
          ? s.fileName.trim().replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80)
          : `${String(idx + 1).padStart(2, '0')}_slide.png`,
      shortLabel: typeof s?.shortLabel === 'string' ? s.shortLabel.trim().slice(0, 28) : `Slide ${idx + 1}`,
      durationSec: Number.isFinite(durationNum) ? Math.min(10, Math.max(1, durationNum)) : 2.5,
      timeRange: typeof s?.timeRange === 'string' ? s.timeRange.trim().slice(0, 40) : '',
      eyebrow: typeof s?.eyebrow === 'string' ? s.eyebrow.trim().slice(0, 80) : '',
      headline: typeof s?.headline === 'string' ? s.headline.trim().slice(0, 80) : '',
      highlightLine: typeof s?.highlightLine === 'string' ? s.highlightLine.trim().slice(0, 80) : '',
      body: typeof s?.body === 'string' ? s.body.trim().slice(0, 260) : '',
      metricValue: typeof s?.metricValue === 'string' ? s.metricValue.trim().slice(0, 24) : '',
      metricLabel: typeof s?.metricLabel === 'string' ? s.metricLabel.trim().slice(0, 80) : '',
      ctaLabel: typeof s?.ctaLabel === 'string' ? s.ctaLabel.trim().slice(0, 60) : '',
      layout,
      builtinAssetKey,
      imageUrl: builtinAssetKey ? '' : sanitizeReelImageUrl(s?.imageUrl),
      imagePrompt: typeof s?.imagePrompt === 'string' ? s.imagePrompt.trim().slice(0, 1200) : '',
      accentTone: s?.accentTone === 'amber' ? 'amber' : 'orange',
      overlayStrength: Number.isFinite(overlayNum) ? Math.min(0.85, Math.max(0.35, overlayNum)) : 0.56,
    };
  });
}

function formatGeminiApiError(err: any): { status: number; message: string } {
  const rawMsg = typeof err === 'string' ? err : err?.message || 'Errore nella chiamata AI';
  const code = err?.status || err?.error?.code;
  if (rawMsg.includes('GEMINI_API_KEY') || rawMsg.includes('API_KEY_INVALID') || code === 403 || rawMsg.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      message: 'Chiave API non valida o non configurata. Verifica la chiave in Settings → Secrets.',
    };
  }
  if (code === 429 || rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('quota')) {
    return {
      status: 429,
      message: 'Limite di utilizzo API raggiunto. Controlla la fatturazione o riprova tra qualche istante.',
    };
  }
  return { status: 500, message: rawMsg };
}

async function generateVerticalReelPhoto(prompt: string): Promise<string> {
  const fullPrompt = [
    'Vertical 9:16 editorial sports photography for an Italian clay target shooting (tiro a volo) social reel.',
    prompt.trim(),
    'Cohesive warm golden-hour and deep charcoal-slate color palette with subtle burnt-orange highlights.',
    'Generous clean dark negative space in the upper and lower thirds for crisp typography overlay.',
    'Photorealistic Leica magazine quality, natural cinematic film grain, shallow depth of field.',
    'Strictly NO text, NO words, NO letters, NO numbers, NO logos, NO watermarks, NO UI elements.',
  ].join(' ');

  const interaction: any = await callGeminiWithRetry(
    async (ai) => {
      return await ai.interactions.create({
        model: 'gemini-3.1-flash-lite-image',
        input: fullPrompt,
        response_format: {
          type: 'image',
          aspect_ratio: '9:16',
        },
        store: false,
      });
    },
    3,
    2500
  );

  const img = interaction?.output_image;
  if (!img?.data) {
    throw new Error('Nessuna immagine restituita dal modello AI');
  }
  const mime = img.mime_type === 'image/jpeg' || img.mime_type === 'image/webp' ? img.mime_type : 'image/png';
  return `data:${mime};base64,${img.data}`;
}

app.get('/api/admin/social-reels', authenticateToken, requireAdmin, async (_req: any, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, title, audience, slide_count, slides_json, created_at, updated_at
       FROM social_reel_projects
       ORDER BY updated_at DESC`
    );
    const items = rows.map((r: any) => {
      let firstSlide: any = null;
      try {
        const parsed = JSON.parse(r.slides_json || '[]');
        if (Array.isArray(parsed) && parsed.length > 0) firstSlide = parsed[0];
      } catch {
        firstSlide = null;
      }
      return {
        id: r.id,
        title: r.title,
        audience: r.audience,
        slideCount: r.slide_count,
        previewImageUrl: firstSlide?.imageUrl || '',
        previewBuiltinKey: firstSlide?.builtinAssetKey || null,
        previewHeadline: firstSlide?.headline || '',
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
    });
    res.json({ projects: items });
  } catch (err: any) {
    console.error('Error listing social reel projects:', err);
    res.status(500).json({ error: 'Errore nel caricamento dei reel salvati' });
  }
});

app.get('/api/admin/social-reels/:id', authenticateToken, requireAdmin, async (req: any, res) => {
  const id = String(req.params.id || '').trim();
  if (!id || id.length > 100) {
    return res.status(400).json({ error: 'ID progetto non valido' });
  }
  try {
    const { rows } = await pool.query(
      `SELECT id, title, audience, caption, edit_guide, slides_json, slide_count, created_at, updated_at
       FROM social_reel_projects
       WHERE id = $1`,
      [id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Progetto reel non trovato' });
    }
    const r = rows[0];
    let slides: any[] = [];
    try {
      slides = JSON.parse(r.slides_json || '[]');
    } catch {
      slides = [];
    }
    res.json({
      project: {
        id: r.id,
        title: r.title,
        audience: r.audience,
        caption: r.caption,
        editGuide: r.edit_guide,
        slides,
        slideCount: r.slide_count,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      },
    });
  } catch (err: any) {
    console.error('Error fetching social reel project:', err);
    res.status(500).json({ error: 'Errore nel recupero del progetto reel' });
  }
});

app.post('/api/admin/social-reels', authenticateToken, requireAdmin, async (req: any, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 160) : '';
  const audience =
    typeof req.body?.audience === 'string' && ALLOWED_REEL_AUDIENCES.has(req.body.audience)
      ? req.body.audience
      : 'tiratori';
  const caption = typeof req.body?.caption === 'string' ? req.body.caption.slice(0, 4000) : '';
  const editGuide = typeof req.body?.editGuide === 'string' ? req.body.editGuide.slice(0, 4000) : '';
  const slides = sanitizeReelSlides(req.body?.slides);

  if (!title) {
    return res.status(400).json({ error: 'Inserisci un titolo per il progetto' });
  }
  if (slides.length === 0) {
    return res.status(400).json({ error: 'Il progetto deve contenere almeno una slide' });
  }

  const id = `reel_${crypto.randomUUID()}`;
  try {
    const { rows } = await pool.query(
      `INSERT INTO social_reel_projects (id, title, audience, caption, edit_guide, slides_json, slide_count, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, title, audience, slide_count, created_at, updated_at`,
      [id, title, audience, caption, editGuide, JSON.stringify(slides), slides.length, req.user?.id || null]
    );
    res.status(201).json({
      project: {
        id: rows[0].id,
        title: rows[0].title,
        audience: rows[0].audience,
        slideCount: rows[0].slide_count,
        createdAt: rows[0].created_at,
        updatedAt: rows[0].updated_at,
        caption,
        editGuide,
        slides,
      },
    });
  } catch (err: any) {
    console.error('Error creating social reel project:', err);
    res.status(500).json({ error: 'Errore nel salvataggio del progetto reel' });
  }
});

app.put('/api/admin/social-reels/:id', authenticateToken, requireAdmin, async (req: any, res) => {
  const id = String(req.params.id || '').trim();
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 160) : '';
  const audience =
    typeof req.body?.audience === 'string' && ALLOWED_REEL_AUDIENCES.has(req.body.audience)
      ? req.body.audience
      : 'tiratori';
  const caption = typeof req.body?.caption === 'string' ? req.body.caption.slice(0, 4000) : '';
  const editGuide = typeof req.body?.editGuide === 'string' ? req.body.editGuide.slice(0, 4000) : '';
  const slides = sanitizeReelSlides(req.body?.slides);

  if (!id || id.length > 100) {
    return res.status(400).json({ error: 'ID progetto non valido' });
  }
  if (!title) {
    return res.status(400).json({ error: 'Inserisci un titolo per il progetto' });
  }
  if (slides.length === 0) {
    return res.status(400).json({ error: 'Il progetto deve contenere almeno una slide' });
  }

  try {
    const { rows } = await pool.query(
      `UPDATE social_reel_projects
       SET title = $1, audience = $2, caption = $3, edit_guide = $4, slides_json = $5, slide_count = $6, updated_at = CURRENT_TIMESTAMP
       WHERE id = $7
       RETURNING id, title, audience, slide_count, created_at, updated_at`,
      [title, audience, caption, editGuide, JSON.stringify(slides), slides.length, id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Progetto reel non trovato' });
    }
    res.json({
      project: {
        id: rows[0].id,
        title: rows[0].title,
        audience: rows[0].audience,
        slideCount: rows[0].slide_count,
        createdAt: rows[0].created_at,
        updatedAt: rows[0].updated_at,
        caption,
        editGuide,
        slides,
      },
    });
  } catch (err: any) {
    console.error('Error updating social reel project:', err);
    res.status(500).json({ error: 'Errore nell’aggiornamento del progetto reel' });
  }
});

app.delete('/api/admin/social-reels/:id', authenticateToken, requireAdmin, async (req: any, res) => {
  const id = String(req.params.id || '').trim();
  if (!id || id.length > 100) {
    return res.status(400).json({ error: 'ID progetto non valido' });
  }
  try {
    const result = await pool.query(`DELETE FROM social_reel_projects WHERE id = $1`, [id]);
    if (!result.rowCount) {
      return res.status(404).json({ error: 'Progetto reel non trovato' });
    }
    res.json({ success: true });
  } catch (err: any) {
    console.error('Error deleting social reel project:', err);
    res.status(500).json({ error: 'Errore nell’eliminazione del progetto reel' });
  }
});

app.post('/api/admin/social-reels/generate-image', authenticateToken, requireAdmin, async (req: any, res) => {
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 1500) : '';
  if (!prompt) {
    return res.status(400).json({ error: 'Inserisci una descrizione per l’immagine da generare' });
  }
  try {
    const imageUrl = await generateVerticalReelPhoto(prompt);
    res.json({ imageUrl });
  } catch (err: any) {
    console.error('Social reel single image generation error:', err);
    const formatted = formatGeminiApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/admin/social-reels/generate-deck', authenticateToken, requireAdmin, async (req: any, res) => {
  const brief = typeof req.body?.brief === 'string' ? req.body.brief.trim().slice(0, 2000) : '';
  const audience =
    typeof req.body?.audience === 'string' && ALLOWED_REEL_AUDIENCES.has(req.body.audience)
      ? req.body.audience
      : 'societa';
  const rawCount = Number(req.body?.slideCount);
  const slideCount = Number.isFinite(rawCount) ? Math.min(6, Math.max(3, Math.round(rawCount))) : 5;
  const generateImages = req.body?.generateImages !== false;

  if (!brief) {
    return res.status(400).json({ error: 'Descrivi che reel o slide vuoi creare' });
  }

  try {
    const audienceLabel =
      audience === 'societa'
        ? 'società di tiro a volo (gestione gare, calendario, classifiche, pagina campo su mappa, visibilità verso i tiratori)'
        : audience === 'evento'
          ? 'evento o gara specifica di tiro a volo (invito iscrizioni, campo, date, atmosfera sportiva)'
          : audience === 'misto'
            ? 'pubblico misto di tiratori e società di tiro a volo'
            : 'tiratori di tiro a volo (calendario gare, mappa campi, medie personali, magazzino cartucce, Coach AI)';

    const deckInteraction: any = await callGeminiWithRetry(async (ai) => {
      return await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction: [
          'Sei il direttore creativo di Clay Performance, un’app italiana moderna per il tiro a volo (trap, fossa olimpica, compak sporting, sporting, skeet).',
          'Devi progettare una sequenza per un reel Instagram/TikTok in formato 9:16 composta SOLO da immagini statiche di forte impatto visivo con testi brevi e incisivi in italiano.',
          'REGOLE TESTI: usa italiano naturale, pulito, diretto, zero inglesismi inutili e zero errori grammaticali. Ogni headline deve stare su max 2-4 parole; highlightLine max 2-4 parole; body max 18-22 parole; eyebrow tutto maiuscolo max 4 parole.',
          'LAYOUT: la prima slide DEVE avere layout "hero", l’ultima "cta"; le intermedie alternano "bottom-focus", "top-card" e "center-stat".',
          'IMAGE PROMPT: scrivi imagePrompt in INGLESE, descrivendo una fotografia editoriale autentica di tiro a volo (senza mai chiedere testi, scritte, loghi, watermark o UI nella foto) con ampi spazi scuri liberi per il testo sovrapposto.',
        ].join('\n'),
        input: `Pubblico target: ${audienceLabel}.\nNumero esatto di slide: ${slideCount}.\nRichiesta dell'utente: ${brief}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Titolo breve del progetto reel (max 6 parole)' },
              caption: { type: 'string', description: 'Caption Instagram/TikTok pronta con emoji essenziali e 6-8 hashtag rilevanti' },
              editGuide: { type: 'string', description: 'Breve guida pratica in italiano su durata slide, transizione e musica consigliata' },
              slides: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    shortLabel: { type: 'string', description: 'Etichetta breve 1 parola (es. Hook, Gare, Classifiche, CTA)' },
                    eyebrow: { type: 'string', description: 'Etichetta superiore in maiuscolo (max 4 parole)' },
                    headline: { type: 'string', description: 'Prima riga titolo bianca (max 4 parole)' },
                    highlightLine: { type: 'string', description: 'Seconda riga titolo evidenziata arancio (max 4 parole)' },
                    body: { type: 'string', description: 'Breve testo descrittivo (max 22 parole)' },
                    metricValue: { type: 'string', description: 'Valore breve opzionale es. 100%, 24/7, LIVE, 0€ (vuoto per hero/cta)' },
                    metricLabel: { type: 'string', description: 'Etichetta del valore breve (vuoto per hero/cta)' },
                    ctaLabel: { type: 'string', description: 'Testo pulsante per hero/cta (vuoto per le intermedie)' },
                    layout: { type: 'string', enum: ['hero', 'top-card', 'bottom-focus', 'center-stat', 'cta'] },
                    accentTone: { type: 'string', enum: ['orange', 'amber'] },
                    imagePrompt: { type: 'string', description: 'Detailed English photographic description with NO text/logos' },
                  },
                  required: ['shortLabel', 'eyebrow', 'headline', 'highlightLine', 'body', 'layout', 'accentTone', 'imagePrompt'],
                },
              },
            },
            required: ['title', 'caption', 'editGuide', 'slides'],
          },
        },
      });
    }, 3, 2000);

    const rawJson = deckInteraction?.output_text?.trim();
    if (!rawJson) {
      throw new Error('Risposta vuota dal modello nella creazione dei testi');
    }
    const parsed = JSON.parse(rawJson);
    const rawSlides = Array.isArray(parsed?.slides) ? parsed.slides.slice(0, slideCount) : [];
    if (rawSlides.length === 0) {
      throw new Error('Nessuna slide generata dal modello');
    }

    const builtSlides: any[] = [];
    let cursorSec = 0;
    for (let i = 0; i < rawSlides.length; i++) {
      const s = rawSlides[i];
      const durationSec = 2.5;
      const startStr = formatMmSs(cursorSec);
      cursorSec += durationSec;
      const endStr = formatMmSs(cursorSec);
      const layout =
        i === 0
          ? 'hero'
          : i === rawSlides.length - 1
            ? 'cta'
            : ALLOWED_REEL_LAYOUTS.has(s?.layout) && s.layout !== 'hero' && s.layout !== 'cta'
              ? s.layout
              : 'bottom-focus';
      const safeLabel = String(s?.shortLabel || `slide_${i + 1}`)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 24) || `slide_${i + 1}`;
      const imagePrompt = typeof s?.imagePrompt === 'string' ? s.imagePrompt.trim() : '';

      let imageUrl = '';
      if (generateImages && imagePrompt) {
        imageUrl = await generateVerticalReelPhoto(imagePrompt);
      }

      builtSlides.push({
        id: `ai_${Date.now()}_${i}`,
        fileName: `${String(i + 1).padStart(2, '0')}_${safeLabel}.png`,
        shortLabel: typeof s?.shortLabel === 'string' ? s.shortLabel.trim().slice(0, 28) : `Slide ${i + 1}`,
        durationSec,
        timeRange: `${startStr} – ${endStr}`,
        eyebrow: typeof s?.eyebrow === 'string' ? s.eyebrow.trim().toUpperCase().slice(0, 80) : '',
        headline: typeof s?.headline === 'string' ? s.headline.trim().slice(0, 80) : '',
        highlightLine: typeof s?.highlightLine === 'string' ? s.highlightLine.trim().slice(0, 80) : '',
        body: typeof s?.body === 'string' ? s.body.trim().slice(0, 260) : '',
        metricValue: typeof s?.metricValue === 'string' ? s.metricValue.trim().slice(0, 24) : '',
        metricLabel: typeof s?.metricLabel === 'string' ? s.metricLabel.trim().slice(0, 80) : '',
        ctaLabel:
          typeof s?.ctaLabel === 'string' && s.ctaLabel.trim()
            ? s.ctaLabel.trim().slice(0, 60)
            : i === 0
              ? 'Scorri e scopri →'
              : i === rawSlides.length - 1
                ? 'Provala ora · Link in bio'
                : '',
        layout,
        imageUrl,
        imagePrompt,
        accentTone: s?.accentTone === 'amber' ? 'amber' : 'orange',
        overlayStrength: layout === 'center-stat' ? 0.48 : 0.56,
      });
    }

    const title = typeof parsed?.title === 'string' && parsed.title.trim() ? parsed.title.trim().slice(0, 160) : 'Nuovo Reel Clay Performance';
    const caption = typeof parsed?.caption === 'string' ? parsed.caption.trim().slice(0, 4000) : '';
    const editGuide = typeof parsed?.editGuide === 'string' ? parsed.editGuide.trim().slice(0, 4000) : '';

    // Automatically persist newly generated project into DB so user never loses paid generations
    const id = `reel_${crypto.randomUUID()}`;
    const { rows } = await pool.query(
      `INSERT INTO social_reel_projects (id, title, audience, caption, edit_guide, slides_json, slide_count, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, title, audience, slide_count, created_at, updated_at`,
      [id, title, audience, caption, editGuide, JSON.stringify(builtSlides), builtSlides.length, req.user?.id || null]
    );

    res.status(201).json({
      project: {
        id: rows[0].id,
        title: rows[0].title,
        audience: rows[0].audience,
        caption,
        editGuide,
        slides: builtSlides,
        slideCount: rows[0].slide_count,
        createdAt: rows[0].created_at,
        updatedAt: rows[0].updated_at,
      },
    });
  } catch (err: any) {
    console.error('Social reel deck generation error:', err);
    const formatted = formatGeminiApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

function formatMmSs(totalSec: number): string {
  const whole = Math.floor(totalSec);
  const tenths = Math.round((totalSec - whole) * 10);
  const mm = String(Math.floor(whole / 60)).padStart(2, '0');
  const ss = String(whole % 60).padStart(2, '0');
  return tenths > 0 ? `${mm}:${ss}.${tenths}` : `${mm}:${ss}`;
}


// Push Notifications Routes
app.get('/api/vapidPublicKey', (_req, res) => {
  pool.query("SELECT public_key FROM vapid_keys WHERE id = 1")
    .then(({ rows }) => {
      if (rows.length > 0) {
        res.json({ publicKey: rows[0].public_key });
      } else {
        res.status(404).json({ error: 'VAPID keys not initialized' });
      }
    })
    .catch(err => res.status(500).json({ error: err.message }));
});

app.post('/api/subscribe', authenticateToken, async (req: any, res) => {
  const rawBody = req.body || {};
  const subscription = rawBody.subscription && rawBody.subscription.endpoint ? rawBody.subscription : rawBody;
  const deviceLabel = rawBody.device_label ? String(rawBody.device_label).slice(0, 120) : null;
  const userAgent = rawBody.user_agent ? String(rawBody.user_agent).slice(0, 250) : String(req.headers['user-agent'] || '').slice(0, 250) || null;

  if (!subscription || !subscription.endpoint) {
    return res.status(400).json({ error: 'Invalid push subscription payload' });
  }

  try {
    // Replace any stale subscription row for the same endpoint & user
    await pool.query(
      "DELETE FROM push_subscriptions WHERE user_id = $1 AND subscription->>'endpoint' = $2",
      [req.user.id, String(subscription.endpoint)]
    );
    await pool.query(
      `INSERT INTO push_subscriptions (user_id, subscription, device_label, user_agent, updated_at)
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id, subscription) DO UPDATE SET
         device_label = COALESCE(EXCLUDED.device_label, push_subscriptions.device_label),
         user_agent = COALESCE(EXCLUDED.user_agent, push_subscriptions.user_agent),
         updated_at = CURRENT_TIMESTAMP`,
      [req.user.id, subscription, deviceLabel, userAgent]
    );
    res.status(201).json({ message: 'Subscribed successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/unsubscribe', authenticateToken, async (req: any, res) => {
  const rawBody = req.body || {};
  const subscription = rawBody.subscription && rawBody.subscription.endpoint ? rawBody.subscription : rawBody;
  const endpoint = rawBody.endpoint || subscription?.endpoint;
  try {
    if (endpoint) {
      await pool.query(
        "DELETE FROM push_subscriptions WHERE user_id = $1 AND subscription->>'endpoint' = $2",
        [req.user.id, String(endpoint)]
      );
    } else if (subscription) {
      await pool.query(
        "DELETE FROM push_subscriptions WHERE user_id = $1 AND subscription::text = $2::text",
        [req.user.id, JSON.stringify(subscription)]
      );
    }
    res.json({ message: 'Unsubscribed successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/push/status', authenticateToken, async (req: any, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, device_label, user_agent, subscription->>'endpoint' AS endpoint, created_at, updated_at
       FROM push_subscriptions
       WHERE user_id = $1
       ORDER BY COALESCE(updated_at, created_at) DESC`,
      [req.user.id]
    );
    const { rows: vapidRows } = await pool.query("SELECT 1 FROM vapid_keys WHERE id = 1");
    res.json({
      vapidConfigured: vapidRows.length > 0,
      count: rows.length,
      devices: rows.map((r: any) => ({
        id: r.id,
        device_label: r.device_label || null,
        endpoint_preview: r.endpoint ? String(r.endpoint).slice(0, 64) : '',
        endpoint: r.endpoint || '',
        created_at: r.created_at,
        updated_at: r.updated_at || r.created_at,
      })),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/push/devices/:id', authenticateToken, async (req: any, res) => {
  try {
    await pool.query(
      "DELETE FROM push_subscriptions WHERE id = $1 AND user_id = $2",
      [req.params.id, req.user.id]
    );
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/push/test', authenticateToken, async (req: any, res) => {
  try {
    const { rows: subs } = await pool.query(
      "SELECT id, subscription FROM push_subscriptions WHERE user_id = $1",
      [req.user.id]
    );
    if (subs.length === 0) {
      return res.status(400).json({
        error: 'Nessun dispositivo registrato per le notifiche push su questo account.',
        sent: 0,
        failed: 0,
      });
    }

    let sent = 0;
    let failed = 0;
    let removedExpired = 0;
    let lastError: string | null = null;

    const payload = JSON.stringify({
      title: 'Clay Performance • Notifica di Test',
      body: 'Le notifiche Push sono attive e funzionanti su questo dispositivo!',
      url: '/notifications',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: `clay-test-${Date.now()}`,
      timestamp: Date.now(),
    });

    await Promise.all(subs.map(async (sub: any) => {
      try {
        await webpush.sendNotification(sub.subscription, payload, {
          TTL: 120,
          urgency: 'high',
          timeout: 8000,
        });
        sent++;
      } catch (err: any) {
        failed++;
        lastError = String(err?.body || err?.message || 'Errore invio Web Push').slice(0, 180);
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          removedExpired++;
          await pool.query("DELETE FROM push_subscriptions WHERE id = $1", [sub.id]).catch(() => {});
        }
      }
    }));

    res.json({
      ok: sent > 0,
      sent,
      failed,
      removedExpired,
      error: sent === 0 ? (lastError || 'Invio fallito verso i server push.') : null,
      message: sent > 0
        ? `Notifica push di test inviata a ${sent} dispositiv${sent === 1 ? 'o' : 'i'}.`
        : 'Nessun dispositivo raggiungibile. Prova a riattivare le notifiche push.',
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/notifications', authenticateToken, async (req: any, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 80",
      [req.user.id]
    );
    res.json(rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/notifications/read-all', authenticateToken, async (req: any, res) => {
  try {
    await pool.query(
      "UPDATE notifications SET read = TRUE WHERE user_id = $1 AND read = FALSE",
      [req.user.id]
    );
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/notifications/:id/read', authenticateToken, async (req: any, res) => {
  try {
    await pool.query(
      "UPDATE notifications SET read = TRUE WHERE id = $1 AND user_id = $2",
      [req.params.id, req.user.id]
    );
    res.json({ message: 'Notification marked as read' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/notifications/:id', authenticateToken, async (req: any, res) => {
  try {
    await pool.query(
      "DELETE FROM notifications WHERE id = $1 AND user_id = $2",
      [req.params.id, req.user.id]
    );
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/notifications/bulk-delete', authenticateToken, async (req: any, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'Invalid ids' });
    }
    await pool.query(
      "DELETE FROM notifications WHERE id = ANY($1) AND user_id = $2",
      [ids, req.user.id]
    );
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Helper to send push notifications
const sendPushNotification = async (
  userIds: (number | string)[], 
  title: string | { it: string, en: string }, 
  body: string | { it: string, en: string }, 
  url: string, 
  recipientType?: 'all' | 'society' | 'team',
  eventId?: string
) => {
  try {
    let resolvedEventId = eventId;
    if (!resolvedEventId && url) {
      const match = url.match(/[?&]id=([^&]+)/);
      if (match) {
        resolvedEventId = match[1];
      }
    }

    if (resolvedEventId) {
      const { rows: eventRows } = await pool.query("SELECT end_date FROM events WHERE id = $1", [resolvedEventId]);
      if (eventRows.length > 0) {
        const endDateStr = eventRows[0].end_date;
        if (endDateStr) {
          const dateMatch = endDateStr.match(/^(\d{4}-\d{2}-\d{2})/);
          if (dateMatch) {
            const endDateOnly = dateMatch[1];
            const todayStr = new Date().toISOString().split('T')[0];
            if (todayStr > endDateOnly) {
              console.log(`Skipping notification for event ${resolvedEventId} because its end date (${endDateOnly}) has passed (today: ${todayStr}).`);
              return;
            }
          }
        }
      }
    }

    // Get Admin ID and settings
    const { rows: adminRows } = await pool.query("SELECT id FROM users WHERE email = 'snecaj@gmail.com'");
    const adminId = adminRows[0]?.id;

    if (!adminId) return;

    const { rows: settingsRows } = await pool.query("SELECT * FROM notification_settings WHERE user_id = $1", [adminId]);
    const settings = settingsRows[0] || { global_enabled: true, admin_notifications_enabled: false, muted_entities: [] };

    if (!settings.global_enabled) return;

    // Ensure all IDs are numbers and deduplicated
    const numericAdminId = Number(adminId);
    let numericUserIds = [...new Set(userIds.map(id => Number(id)).filter(id => !isNaN(id)))];

    if (settings.admin_notifications_enabled) {
      if (numericUserIds.length === 0 || recipientType === 'all') {
        if (!numericUserIds.includes(numericAdminId)) {
          numericUserIds.push(numericAdminId);
        }
      }
    }

    // 1. Fetch user languages and notification settings/counts in bulk
    if (numericUserIds.length === 0) return;

    const { rows: userDatas } = await pool.query(
      `SELECT u.id, u.language, ns.rate_limit, ns.global_enabled,
        (SELECT COUNT(*) FROM notifications n WHERE n.user_id = u.id AND DATE(n.created_at) = CURRENT_DATE) as today_count
       FROM users u
       LEFT JOIN notification_settings ns ON u.id = ns.user_id
       WHERE u.id = ANY($1)`,
      [numericUserIds]
    );

    const usersToNotify = userDatas.filter(u => {
      // Respect user's individual global toggle
      if (u.global_enabled === false) return false;
      
      const limit = u.rate_limit !== null ? u.rate_limit : settings.rate_limit;
      return parseInt(u.today_count) < (limit || 100);
    });

    if (usersToNotify.length === 0) return;

    // 2. Save notifications and prepare for push
    const notificationValues: string[] = [];
    const notificationParams: any[] = [];
    
    usersToNotify.forEach((userData, i) => {
      const lang = (userData.language || 'it') as 'it' | 'en';
      const resolvedTitle = typeof title === 'string' ? title : (title[lang] || title['it']);
      const resolvedBody = typeof body === 'string' ? body : (body[lang] || body['it']);
      
      const baseIdx = i * 4;
      notificationValues.push(`($${baseIdx + 1}, $${baseIdx + 2}, $${baseIdx + 3}, $${baseIdx + 4})`);
      notificationParams.push(userData.id, resolvedTitle, resolvedBody, url);
    });

    if (notificationParams.length > 0) {
      await pool.query(
        `INSERT INTO notifications (user_id, title, body, url) VALUES ${notificationValues.join(', ')}`,
        notificationParams
      );
    }

    // Bulk fetch all subscriptions for the relevant users
    const { rows: allSubscriptions } = await pool.query(
      "SELECT * FROM push_subscriptions WHERE user_id = ANY($1)",
      [usersToNotify.map(u => u.id)]
    );

    const subscriptionsByUser: { [key: number]: any[] } = {};
    allSubscriptions.forEach(sub => {
      if (!subscriptionsByUser[sub.user_id]) subscriptionsByUser[sub.user_id] = [];
      subscriptionsByUser[sub.user_id].push(sub);
    });

    // 3. Prepare push promises
    const { rows: unreadRows } = await pool.query(
      `SELECT user_id, COUNT(*)::int AS unread_count
       FROM notifications
       WHERE user_id = ANY($1) AND read = FALSE
       GROUP BY user_id`,
      [usersToNotify.map(u => u.id)]
    );
    const unreadMap: { [key: number]: number } = {};
    unreadRows.forEach((r: any) => {
      unreadMap[Number(r.user_id)] = Number(r.unread_count || 0);
    });

    const pushPromises: Promise<any>[] = [];

    for (const userData of usersToNotify) {
      const lang = (userData.language || 'it') as 'it' | 'en';
      const resolvedTitle = typeof title === 'string' ? title : (title[lang] || title['it']);
      const resolvedBody = typeof body === 'string' ? body : (body[lang] || body['it']);
      const unreadCount = unreadMap[Number(userData.id)] || 1;

      const userSubs = subscriptionsByUser[userData.id] || [];
      for (const sub of userSubs) {
        pushPromises.push(
          (async () => {
            try {
              const payload = JSON.stringify({
                title: resolvedTitle,
                body: resolvedBody,
                url: url || '/notifications',
                icon: '/icon-192.png',
                badge: '/icon-192.png',
                tag: `clay-notif-${userData.id}-${Date.now()}`,
                timestamp: Date.now(),
                unreadCount,
              });
              if (typeof webpush !== 'undefined') {
                await webpush.sendNotification(sub.subscription, payload, {
                  TTL: 86400,
                  urgency: 'high',
                  timeout: 8000,
                });
              }
            } catch (err: any) {
              if (err.statusCode === 404 || err.statusCode === 410) {
                await pool.query("DELETE FROM push_subscriptions WHERE id = $1", [sub.id]).catch(() => {});
              } else {
                console.warn(`Web Push error for user ${userData.id} (status ${err?.statusCode || 'unknown'}):`, err?.body || err?.message);
              }
            }
          })()
        );
      }
    }
    
    // Process all push notifications in parallel
    await Promise.all(pushPromises);
  } catch (err) {
    console.error("Error in sendPushNotification:", err);
  }
};

const getTargetUsersQuery = (targetType: string, targetId: string | null) => {
  let userQuery = "";
  let queryParams: any[] = [];

  if (targetType === 'all_users') {
    userQuery = "SELECT id, name, surname, email, role, status FROM users";
  } else if (targetType === 'all_societies') {
    userQuery = "SELECT id, name, surname, email, role, status FROM users WHERE role = 'society'";
  } else if (targetType === 'specific_society') {
    userQuery = "SELECT id, name, surname, email, role, status FROM users WHERE role = 'society' AND society = $1";
    queryParams = [targetId];
  } else if (targetType === 'all_shooters') {
    userQuery = "SELECT id, name, surname, email, role, status FROM users WHERE role IN ('user', 'admin')";
  } else if (targetType === 'shooters_of_society') {
    userQuery = "SELECT id, name, surname, email, role, status FROM users WHERE (role = 'user' OR role = 'admin') AND society = $1";
    queryParams = [targetId];
  } else if (targetType === 'specific_user') {
    const numericId = Number(targetId);
    if (Number.isInteger(numericId) && numericId > 0) {
      userQuery = "SELECT id, name, surname, email, role, status FROM users WHERE id = $1";
      queryParams = [numericId];
    }
  }

  return { userQuery, queryParams };
};

const getTargetUserIds = async (targetType: string, targetId: string | null) => {
  const { userQuery, queryParams } = getTargetUsersQuery(targetType, targetId);
  if (!userQuery) return [];

  const { rows: targetUsers } = await pool.query(userQuery, queryParams);
  return targetUsers.map(u => u.id);
};

const formatBroadcastEmailHtml = (recipientName: string, subject: string, body: string) => {
  const baseUrl = (process.env.APP_URL || 'https://www.clayperformance.it').replace(/\/+$/, '');
  const safeName = escapeHtml(recipientName || 'Utente');
  const safeSubject = escapeHtml(subject);
  const safeBody = escapeHtml(body)
    .replace(/\r?\n/g, '<br>')
    .replace(/(https:\/\/(?:www\.)?clayperformance\.it[^\s<]*)/gi, (match) => {
      return `<a href="${match}" style="color: #fb923c; font-weight: bold; text-decoration: underline;">${match}</a>`;
    });

  return `
    <div style="font-family: sans-serif; max-width: 620px; margin: 0 auto; background-color: #0f172a; color: #f8fafc; padding: 36px 28px; border-radius: 24px; border: 1px solid #1e293b;">
      <div style="margin-bottom: 20px; border-bottom: 2px solid #ea580c; padding-bottom: 14px;">
        <h1 style="color: #ea580c; text-transform: uppercase; font-weight: 900; font-size: 20px; margin: 0;">Clay Performance</h1>
      </div>
      <h2 style="color: #ffffff; font-size: 18px; margin: 0 0 16px 0;">${safeSubject}</h2>
      <p style="font-size: 14px; color: #cbd5e1; margin: 0 0 14px 0;">Ciao <strong>${safeName}</strong>,</p>
      <div style="background-color: #1e293b; border: 1px solid #334155; padding: 20px; border-radius: 16px; font-size: 14px; line-height: 1.65; color: #f1f5f9;">
        ${safeBody}
      </div>
      <div style="text-align: center; margin: 28px 0 18px 0;">
        <a href="${baseUrl}/" style="display: inline-block; background-color: #ea580c; color: #ffffff; padding: 14px 28px; text-decoration: none; border-radius: 12px; font-weight: 800; font-size: 13px; text-transform: uppercase; letter-spacing: 0.04em;">
          APRI CLAY PERFORMANCE
        </a>
      </div>
      <hr style="border: none; border-top: 1px solid #1e293b; margin: 22px 0 14px 0;">
      <p style="font-size: 11px; color: #94a3b8; text-align: center; margin: 0;">
        Comunicazione ufficiale di Clay Performance • <a href="${baseUrl}/" style="color: #fb923c; text-decoration: none;">www.clayperformance.it</a><br>
        Per assistenza rispondi a questa email o scrivi a <a href="mailto:${DEFAULT_CONTACT_EMAIL}" style="color: #fb923c; text-decoration: none;">${DEFAULT_CONTACT_EMAIL}</a>.
      </p>
    </div>
  `;
};

const sendBroadcastEmails = async (
  targetType: string,
  targetId: string | null,
  subject: string,
  body: string
): Promise<{ sent: number; skipped: number; failed: number; smtpConfigured: boolean; lastError?: string }> => {
  if (!isEmailConfigured()) {
    console.warn('⚠️ Email configuration missing. Broadcast email not sent.');
    return { sent: 0, skipped: 0, failed: 0, smtpConfigured: false, lastError: 'Nessun servizio email configurato (imposta RESEND_API_KEY o SMTP_*).' };
  }

  const { userQuery, queryParams } = getTargetUsersQuery(targetType, targetId);
  if (!userQuery) {
    return { sent: 0, skipped: 0, failed: 0, smtpConfigured: true };
  }

  const { rows: targetUsers } = await pool.query(userQuery, queryParams);
  const seenEmails = new Set<string>();
  const recipients: Array<{ email: string; displayName: string }> = [];
  let skipped = 0;

  for (const u of targetUsers) {
    const status = String(u.status || '').trim().toLowerCase();
    const cleanEmail = String(u.email || '').trim().toLowerCase();
    if (status === 'suspended' || !isSafeUserEmailForSend(cleanEmail) || seenEmails.has(cleanEmail)) {
      skipped += 1;
      continue;
    }
    seenEmails.add(cleanEmail);
    const displayName = u.role === 'society'
      ? (String(u.name || '').trim() || 'Società')
      : (`${String(u.name || '').trim()} ${String(u.surname || '').trim()}`.trim() || 'Tiratore');
    recipients.push({ email: String(u.email).trim(), displayName });
  }

  let sent = 0;
  let failed = 0;
  let lastError: string | undefined;
  const fromAddress = getMailFrom();
  const replyToAddress = getMailReplyTo();

  for (let i = 0; i < recipients.length; i += 3) {
    const batch = recipients.slice(i, i + 3);
    const results = await Promise.allSettled(
      batch.map(async (r) => {
        await sendAppEmail({
          from: fromAddress,
          replyTo: replyToAddress,
          to: r.email,
          subject,
          text: `Ciao ${r.displayName},\n\n${body}\n\nApri Clay Performance: https://www.clayperformance.it/\nPer assistenza: ${DEFAULT_CONTACT_EMAIL}`,
          html: formatBroadcastEmailHtml(r.displayName, subject, body),
        });
      })
    );
    for (const resItem of results) {
      if (resItem.status === 'fulfilled') sent += 1;
      else {
        failed += 1;
        const errMsg = String(resItem.reason?.response || resItem.reason?.message || resItem.reason || 'Errore SMTP sconosciuto').slice(0, 220);
        if (!lastError) lastError = errMsg;
        console.error('❌ Error sending broadcast email:', errMsg);
      }
    }
    if (i + 3 < recipients.length) {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  console.log(`📧 Broadcast email completed: sent=${sent}, skipped=${skipped}, failed=${failed}${lastError ? ` lastError=${lastError}` : ''}`);
  return { sent, skipped, failed, smtpConfigured: true, lastError };
};

// Auth Routes
app.post('/api/auth/register', authRegisterLimiter, async (req, res) => {
  const { 
    name, surname, email, password, 
    birth_date, phone, 
    is_international, is_cacciatore, nationality, international_id, original_club,
    society, shooter_code, qualification, category,
    language
  } = req.body;

  try {
    if (!password || String(password).trim().length < 8) {
      return res.status(400).json({ error: 'La password deve contenere almeno 8 caratteri.' });
    }
    if (!email || !String(email).includes('@')) {
      return res.status(400).json({ error: 'Inserisci un indirizzo email valido.' });
    }

    let finalShooterCode = shooter_code;
    let finalSociety = society;
    let finalCategory = category;
    let finalQualification = qualification;

    if (!!is_cacciatore) {
      if (!finalShooterCode) {
        const rand = Math.round(100000 + Math.random() * 900000);
        finalShooterCode = `CAC-${rand}`;
      }
      if (!finalSociety) {
        finalSociety = 'Cacciatori';
      }
      finalCategory = 'CA';
      if (!finalQualification) {
        finalQualification = 'Cacciatori';
      }
    }

    if (!finalShooterCode) {
      return res.status(400).json({ error: 'Il codice tiratore è obbligatorio.' });
    }

    // Check shooter_code uniqueness instead of email
    const { rows: existingByShooterCode } = await pool.query(
      `SELECT id, status, email, password, shooter_code, role, claim_status
       FROM users
       WHERE LOWER(TRIM(shooter_code)) = LOWER(TRIM($1))
       ORDER BY (role = 'user') DESC, id ASC
       LIMIT 1`,
      [finalShooterCode]
    );
    if (existingByShooterCode.length > 0) {
      const existing = existingByShooterCode[0];
      const existingCode = existing.shooter_code ? String(existing.shooter_code).trim().toUpperCase() : finalShooterCode.toUpperCase();
      const hasPlaceholderMail = isPlaceholderEmail(existing.email);
      const hasBcryptHash = typeof existing.password === 'string' && existing.password.startsWith('$2');
      const usesCodePassword =
        hasBcryptHash && existing.shooter_code
          ? bcrypt.compareSync(existingCode, existing.password) ||
            bcrypt.compareSync(existingCode.toLowerCase(), existing.password)
          : false;

      if (existing.role === 'user' && (existing.status === 'preloaded' || hasPlaceholderMail || usesCodePassword)) {
        if (existing.claim_status === 'pending') {
          return res.status(409).json({
            code: 'ACTIVATION_PENDING',
            error: 'La richiesta di attivazione per questo codice tiratore è già stata inviata ed è in attesa di approvazione.',
          });
        }
        return res.status(409).json({
          code: 'ACCOUNT_PRELOADED',
          shooter_code: existingCode,
          error: 'Questo codice tiratore è già presente in archivio. Non serve creare un nuovo account: attiva il tuo profilo esistente.',
        });
      }

      return res.status(409).json({
        code: 'SHOOTER_CODE_EXISTS',
        error: 'Un account attivo con questo codice tiratore esiste già. Accedi con la tua email o recupera l’email associata.',
      });
    }

    const salt = bcrypt.genSaltSync(10);
    const hash = bcrypt.hashSync(String(password), salt);
    const verificationToken = crypto.randomBytes(32).toString('hex');
    const userLanguage = language || (!!is_international ? 'en' : 'it');
    
    if (!finalQualification && birth_date) {
        finalQualification = getAutoQualification(birth_date, null, name);
    }

    const resolvedSociety = !!is_international ? 'INTERNATIONAL SHOOTERS' : (finalSociety || null);
    const upperName = name ? name.toUpperCase().trim() : "";
    const upperSurname = surname ? surname.toUpperCase().trim() : "";
    const upperSociety = resolvedSociety ? resolvedSociety.toUpperCase().trim() : null;
    const upperOriginalClub = original_club ? original_club.toUpperCase().trim() : null;

    await pool.query(
      `INSERT INTO users (
        name, surname, email, password, role, 
        birth_date, phone, status, 
        is_international, is_cacciatore, nationality, international_id, original_club,
        society, shooter_code, qualification, category,
        verification_token, email_verified, language
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)`,
      [
        upperName, upperSurname, email, hash, 'user', 
        birth_date || null, phone || null, 'pending',
        !!is_international, !!is_cacciatore, nationality || null, international_id || null, upperOriginalClub,
        upperSociety, finalShooterCode || null, finalQualification || null, finalCategory || null,
        verificationToken, false, userLanguage
      ]
    );

    // Send email verification to shooter
    await sendVerificationEmail(email, upperName || 'Tiratore', verificationToken, req.get('host'), userLanguage);

    // Send notification email to admin
    await sendAdminNotificationEmail({
      name: upperName,
      surname: upperSurname,
      email,
      phone,
      birth_date,
      category: finalCategory,
      qualification: finalQualification,
      society: upperSociety,
      is_cacciatore,
      is_international,
      shooter_code: finalShooterCode
    });

    res.json({ success: true });
  } catch (err: any) {
    console.error('Registration error:', err);
    res.status(500).json({ error: 'Errore durante la registrazione.' });
  }
});

app.get('/verify-email', async (req, res) => {
  const { token } = req.query;
  if (!token) return res.status(400).send('Token mancante.');

  try {
    const { rows } = await pool.query("SELECT id, status FROM users WHERE verification_token = $1", [token]);
    if (rows.length === 0) return res.status(400).send('Token non valido o scaduto.');

    const user = rows[0];
    await pool.query("UPDATE users SET email_verified = true, verification_token = NULL WHERE id = $1", [user.id]);
    
    if (user.status === 'pending') {
      res.send(`
        <div style="font-family: sans-serif; text-align: center; padding: 50px; background-color: #0f172a; color: white; min-height: 100vh;">
          <h1 style="color: #ea580c; font-size: 48px; margin-bottom: 20px;">✓</h1>
          <h1 style="color: white; text-transform: uppercase;">Email Verificata!</h1>
          <p style="color: #94a3b8; margin-bottom: 30px; font-size: 16px; line-height: 1.6; max-width: 600px; margin-left: auto; margin-right: auto;">
            La tua email è stata verificata con successo!<br><br>
            Il tuo account è ora <strong>in attesa di approvazione</strong> da parte dell'amministratore.<br>
            Riceverai una notifica via email non appena l'accesso sarà abilitato.
          </p>
          <a href="/" style="display: inline-block; background-color: #ea580c; color: white; padding: 16px 32px; text-decoration: none; border-radius: 12px; font-weight: bold; letter-spacing: 1px;">TORNA ALL'APP</a>
        </div>
      `);
    } else {
      res.send(`
        <div style="font-family: sans-serif; text-align: center; padding: 50px; background-color: #0f172a; color: white; min-height: 100vh;">
          <h1 style="color: #ea580c; font-size: 48px; margin-bottom: 20px;">✓</h1>
          <h1 style="color: white; text-transform: uppercase;">Email Verificata!</h1>
          <p style="color: #94a3b8; margin-bottom: 30px;">Il tuo account è ora attivo. Puoi tornare all'app e procedere con il login.</p>
          <a href="/" style="display: inline-block; background-color: #ea580c; color: white; padding: 16px 32px; text-decoration: none; border-radius: 12px; font-weight: bold; letter-spacing: 1px;">ACCEDI ORA</a>
        </div>
      `);
    }
  } catch (_err) {
    res.status(500).send('Errore durante la verifica.');
  }
});

app.post('/api/auth/resend-verification', authResendLimiter, async (req, res) => {
  const { email } = req.body;
  try {
    if (!isSafeUserEmailForSend(email)) {
      return res.status(400).json({ error: 'Questo profilo non ha ancora una email personale confermata.' });
    }
    const { rows } = await pool.query("SELECT id, name, email_verified, status FROM users WHERE LOWER(email) = LOWER($1)", [email]);
    if (rows.length === 0) {
      // Return generic success to avoid email enumeration
      return res.json({ success: true });
    }
    if (rows[0].status === 'preloaded') {
      return res.status(400).json({ error: 'Profilo non ancora attivato. Usa la sezione Attiva profilo.' });
    }
    if (rows[0].email_verified) {
      return res.status(400).json({ error: 'Email già verificata' });
    }

    const verificationToken = crypto.randomBytes(32).toString('hex');
    await pool.query("UPDATE users SET verification_token = $1 WHERE id = $2", [verificationToken, rows[0].id]);
    await sendVerificationEmail(email, rows[0].name, verificationToken, req.get('host'));
    res.json({ success: true });
  } catch (err) {
    console.error(`Error resending verification:`, err);
    res.status(500).json({ error: 'Errore durante l\'invio.' });
  }
});

app.post('/api/auth/request-activation', authRegisterLimiter, async (req, res) => {
  try {
    const shooterCodeRaw = String(req.body?.shooter_code || '').trim().toUpperCase();
    const birthDateRaw = String(req.body?.birth_date || '').trim();
    const personalEmail = String(req.body?.email || '').trim().toLowerCase();
    const newPassword = String(req.body?.password || '');

    if (!shooterCodeRaw) {
      return res.status(400).json({ error: 'Inserisci il codice tiratore.' });
    }
    const normBirthDate = normalizeBirthDateFitavBackend(birthDateRaw);
    if (!normBirthDate) {
      return res.status(400).json({ error: 'Inserisci una data di nascita valida (GG/MM/AAAA).' });
    }
    if (!personalEmail || !personalEmail.includes('@') || isPlaceholderEmail(personalEmail)) {
      return res.status(400).json({ error: 'Inserisci un indirizzo email personale valido.' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'La nuova password deve contenere almeno 8 caratteri.' });
    }
    if (newPassword.trim().toUpperCase() === shooterCodeRaw) {
      return res.status(400).json({ error: 'Per sicurezza la nuova password non può essere uguale al codice tiratore.' });
    }

    const { rows } = await pool.query(
      `SELECT id, name, surname, email, password, role, society, shooter_code, birth_date, status, claim_status, category, qualification
       FROM users
       WHERE LOWER(TRIM(shooter_code)) = LOWER($1)
       ORDER BY (role = 'user') DESC, id ASC
       LIMIT 1`,
      [shooterCodeRaw]
    );
    if (rows.length === 0 || rows[0].role !== 'user') {
      return res.status(404).json({ error: 'Codice tiratore non trovato in archivio. Verifica il codice o contatta l\'amministratore.' });
    }
    const target = rows[0];

    const dbBirthDate = normalizeBirthDateFitavBackend(target.birth_date || '');
    if (!dbBirthDate) {
      return res.status(400).json({ error: 'La data di nascita non è presente in archivio per questo profilo. Contatta l\'amministratore.' });
    }
    if (dbBirthDate !== normBirthDate) {
      return res.status(400).json({ error: 'I dati inseriti non corrispondono al codice tiratore indicato.' });
    }

    const isPreloaded = target.status === 'preloaded';
    const hasPlaceholderMail = isPlaceholderEmail(target.email);
    const hasBcryptHash = typeof target.password === 'string' && target.password.startsWith('$2');
    const usesShooterCodePassword = hasBcryptHash && target.shooter_code
      ? await bcrypt.compare(String(target.shooter_code).trim().toUpperCase(), target.password) ||
        await bcrypt.compare(String(target.shooter_code).trim().toLowerCase(), target.password) ||
        await bcrypt.compare(String(target.shooter_code).trim(), target.password)
      : false;

    if (!isPreloaded && !hasPlaceholderMail && !usesShooterCodePassword) {
      return res.status(409).json({ error: 'Questo profilo è già stato attivato con credenziali personali. Usa il normale accesso.' });
    }

    const { rows: dupRows } = await pool.query(
      'SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id != $2 LIMIT 1',
      [personalEmail, target.id]
    );
    if (dupRows.length > 0) {
      return res.status(400).json({ error: 'Questa email è già associata a un altro profilo.' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await pool.query(
      `UPDATE users
       SET claim_status = 'pending',
           pending_claim_email = $1,
           pending_claim_password = $2,
           pending_claim_requested_at = CURRENT_TIMESTAMP
       WHERE id = $3`,
      [personalEmail, hashedPassword, target.id]
    );

    res.json({
      success: true,
      message: 'Richiesta di attivazione inviata! Un amministratore verificherà i tuoi dati e attiverà il tuo account.',
    });

    // Notify admins (and society only when Rilascio Sezioni enables it) asynchronously so external push/SMTP cannot block the response
    void (async () => {
      try {
        const { rows: adminUsers } = await pool.query("SELECT id FROM users WHERE role = 'admin'");
        const notifyIds: number[] = adminUsers.map((a: any) => Number(a.id));
        if (target.society) {
          const societyCanApprove = await canSocietyApproveActivationsBackend({ role: 'society', society: target.society });
          if (societyCanApprove) {
            const { rows: socUsers } = await pool.query(
              "SELECT id FROM users WHERE role = 'society' AND LOWER(TRIM(society)) = LOWER(TRIM($1))",
              [target.society]
            );
            for (const su of socUsers) {
              const sid = Number(su.id);
              if (!notifyIds.includes(sid)) notifyIds.push(sid);
            }
          }
        }
        if (notifyIds.length > 0) {
          await sendPushNotification(
            notifyIds,
            'Richiesta attivazione profilo',
            `${target.surname || ''} ${target.name || ''} (${shooterCodeRaw}) richiede l'attivazione con email ${personalEmail}.`,
            '/admin?tab=users'
          );
        }
        await sendAdminNotificationEmail({
          name: target.name,
          surname: target.surname,
          email: `${personalEmail} (RICHIESTA ATTIVAZIONE)`,
          shooter_code: shooterCodeRaw,
          birth_date: dbBirthDate,
          category: target.category,
          qualification: target.qualification,
          society: target.society,
          is_cacciatore: false,
          is_international: false,
        });
      } catch (notifyErr) {
        console.error('Error notifying activation request:', notifyErr);
      }
    })();
  } catch (err: any) {
    console.error('Request activation error:', err);
    res.status(500).json({ error: 'Errore durante la richiesta di attivazione.' });
  }
});

const maskEmailForRecovery = (rawEmail: string): string => {
  const clean = String(rawEmail || '').trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  if (local.length <= 2) {
    return `${local[0]}***@${domain}`;
  }
  const head = local.slice(0, local.length >= 5 ? 2 : 1);
  const tail = local.slice(-1);
  return `${head}***${tail}@${domain}`;
};

app.post('/api/auth/recover-email', authLoginLimiter, async (req, res) => {
  try {
    const shooterCodeRaw = String(req.body?.shooter_code || '').trim().toUpperCase();
    const birthDateRaw = String(req.body?.birth_date || '').trim();

    if (!shooterCodeRaw) {
      return res.status(400).json({ error: 'Inserisci il codice tiratore.' });
    }
    const normBirthDate = normalizeBirthDateFitavBackend(birthDateRaw);
    if (!normBirthDate) {
      return res.status(400).json({ error: 'Inserisci una data di nascita valida (GG/MM/AAAA).' });
    }

    const { rows } = await pool.query(
      `SELECT id, email, password, role, shooter_code, birth_date, status, claim_status
       FROM users
       WHERE LOWER(TRIM(shooter_code)) = LOWER($1)
       ORDER BY (role = 'user') DESC, id ASC
       LIMIT 1`,
      [shooterCodeRaw]
    );
    if (rows.length === 0 || rows[0].role !== 'user') {
      return res.status(404).json({
        error: 'Nessun profilo trovato con questi dati. Verifica codice tiratore e data di nascita.',
      });
    }

    const target = rows[0];
    const dbBirthDate = normalizeBirthDateFitavBackend(target.birth_date || '');
    if (!dbBirthDate || dbBirthDate !== normBirthDate) {
      return res.status(404).json({
        error: 'Nessun profilo trovato con questi dati. Verifica codice tiratore e data di nascita.',
      });
    }

    const hasPlaceholderMail = isPlaceholderEmail(target.email);
    const hasBcryptHash = typeof target.password === 'string' && target.password.startsWith('$2');
    const usesShooterCodePassword =
      hasBcryptHash && target.shooter_code
        ? (await bcrypt.compare(shooterCodeRaw, target.password)) ||
          (await bcrypt.compare(shooterCodeRaw.toLowerCase(), target.password))
        : false;

    if (target.status === 'preloaded' || hasPlaceholderMail || usesShooterCodePassword) {
      if (target.claim_status === 'pending') {
        return res.json({
          status: 'activation_pending',
          message: 'La tua richiesta di attivazione è già in attesa di approvazione da parte dell’amministratore.',
        });
      }
      return res.json({
        status: 'needs_activation',
        shooter_code: shooterCodeRaw,
        message: 'Il tuo profilo non è ancora stato attivato con un’email personale. Completa ora l’attivazione del profilo.',
      });
    }

    return res.json({
      status: 'found',
      masked_email: maskEmailForRecovery(target.email),
      message: 'Abbiamo trovato l’email associata al tuo profilo.',
    });
  } catch (err: any) {
    console.error('Recover email error:', err);
    return res.status(500).json({ error: 'Errore durante il recupero dell’email.' });
  }
});

app.post('/api/auth/login', authLoginLimiter, async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Inserisci email/codice e password.' });
  }
  try {
    const loginIdentifier = String(email).trim();
    const { rows } = await pool.query(
      `SELECT u.*, s.region as society_region 
       FROM users u 
       LEFT JOIN societies s ON LOWER(TRIM(u.society)) = LOWER(TRIM(s.name)) OR LOWER(TRIM(u.society)) = LOWER(TRIM(s.code))
       WHERE LOWER(u.email) = LOWER($1) OR LOWER(u.shooter_code) = LOWER($1)`, 
      [loginIdentifier]
    );

    let user = null;
    if (rows.length === 1) {
      user = rows[0];
    } else if (rows.length > 1) {
      for (const r of rows) {
        if (typeof r.password === 'string' && r.password.startsWith('$2') && bcrypt.compareSync(String(password), r.password)) {
          user = r;
          break;
        }
      }
      if (!user) {
        user = rows[0];
      }
    }

    if (!user) {
      return res.status(401).json({ error: 'Credenziali non valide' });
    }

    if (user.status === 'preloaded') {
      if (user.claim_status === 'pending') {
        return res.status(403).json({
          code: 'ACTIVATION_PENDING',
          error: 'Richiesta in attesa',
          message: 'La tua richiesta di attivazione è già stata inviata ed è in attesa di approvazione da parte dell\'amministratore.',
        });
      }
      const suppliedMatchesCode =
        Boolean(user.shooter_code) &&
        (String(password).trim().toUpperCase() === String(user.shooter_code).trim().toUpperCase() ||
          loginIdentifier.toUpperCase() === String(user.shooter_code).trim().toUpperCase());
      return res.status(403).json({
        code: 'ACCOUNT_PRELOADED',
        error: 'Profilo non ancora attivato',
        message: 'Il tuo profilo è presente in archivio ma non ancora attivato. Completa l’attivazione con codice tiratore, data di nascita, email personale e nuova password.',
        ...(suppliedMatchesCode ? { shooter_code: String(user.shooter_code).trim().toUpperCase() } : {}),
      });
    }

    const validPassword =
      typeof user.password === 'string' &&
      user.password.startsWith('$2') &&
      bcrypt.compareSync(String(password), user.password);

    if (!validPassword) {
      return res.status(401).json({ error: 'Credenziali non valide' });
    }

    if (user.role === 'user' && user.shooter_code && String(password).trim().toUpperCase() === String(user.shooter_code).trim().toUpperCase()) {
      if (user.claim_status === 'pending') {
        return res.status(403).json({
          code: 'ACTIVATION_PENDING',
          error: 'Richiesta in attesa',
          message: 'La tua richiesta di attivazione è già stata inviata ed è in attesa di approvazione da parte dell\'amministratore.',
        });
      }
      return res.status(403).json({
        code: 'ACCOUNT_REQUIRES_ACTIVATION',
        error: 'Attivazione profilo richiesta',
        message: 'Per motivi di sicurezza non è più possibile accedere utilizzando il codice tiratore come password. Completa l’attivazione inserendo codice tiratore, data di nascita, email personale e una nuova password.',
        shooter_code: String(user.shooter_code).trim().toUpperCase(),
      });
    }

    if (user.status === 'suspended') {
      return res.status(403).json({ 
        error: 'Account sospeso', 
        message: 'Il tuo account è stato sospeso. Contatta l\'amministratore per maggiori informazioni.' 
      });
    }

    if (user.status === 'pending') {
      return res.status(403).json({ 
        error: 'In attesa di approvazione', 
        message: 'Il tuo account è stato creato con successo, ma è in attesa di approvazione da parte di un amministratore. Riceverai una mail non appena l\'accesso sarà abilitato.' 
      });
    }

    await pool.query("UPDATE users SET login_count = login_count + 1, last_login = CURRENT_TIMESTAMP WHERE id = $1", [user.id]);
    await pool.query("INSERT INTO login_logs (user_id) VALUES ($1)", [user.id]);

    const token = jwt.sign({ id: user.id, email: user.email, role: user.role, is_super_admin: isSuperAdminUser(user), society: user.society }, JWT_SECRET, { expiresIn: '7d' });
    res.cookie('auth_token', token, getAuthCookieOptions(req));
    res.json({ 
      authenticated: true,
      token,
      user: { 
        id: user.id, 
        name: user.name, 
        surname: user.surname, 
        email: user.email, 
        role: user.role, 
        is_super_admin: isSuperAdminUser(user),
        category: user.category, 
        qualification: user.qualification, 
        society: user.society, 
        society_region: user.society_region || null,
        shooter_code: user.shooter_code, 
        avatar: user.avatar, 
        birth_date: user.birth_date, 
        phone: user.phone,
        is_international: !!user.is_international,
        is_cacciatore: !!user.is_cacciatore,
        email_verified: !!user.email_verified,
        nationality: user.nationality,
        international_id: user.international_id,
        original_club: user.original_club,
        language: user.language,
        shotgun_brand: user.shotgun_brand,
        shotgun_model: user.shotgun_model,
        cartridge_brand: user.cartridge_brand,
        cartridge_model: user.cartridge_model,
        discipline_categories: user.discipline_categories
      } 
    });
  } catch (_err: any) {
    res.status(500).json({ error: 'Errore durante l\'autenticazione.' });
  }
});

app.post('/api/auth/logout', (req: any, res: any) => {
  const { maxAge: _maxAge, ...clearOpts } = getAuthCookieOptions(req);
  res.clearCookie('auth_token', clearOpts);
  res.json({ success: true });
});
app.get('/api/user/profile', authenticateToken, async (req: any, res) => {
  try {
    const result = await pool.query(
      `SELECT u.*, s.region as society_region 
       FROM users u 
       LEFT JOIN societies s ON LOWER(TRIM(u.society)) = LOWER(TRIM(s.name)) OR LOWER(TRIM(u.society)) = LOWER(TRIM(s.code)) 
       WHERE u.id = $1`, 
      [req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Utente non trovato' });
    }
    const user = result.rows[0];
    res.json({
      id: user.id,
      name: user.name,
      surname: user.surname,
      email: user.email,
      role: user.role,
      is_super_admin: isSuperAdminUser(user),
      category: user.category,
      qualification: user.qualification,
      society: user.society,
      society_region: user.society_region || null,
      shooter_code: user.shooter_code,
      avatar: user.avatar,
      birth_date: user.birth_date,
      phone: user.phone,
      is_international: !!user.is_international,
      is_cacciatore: !!user.is_cacciatore,
      email_verified: !!user.email_verified,
      nationality: user.nationality,
      international_id: user.international_id,
      original_club: user.original_club,
      language: user.language,
      shotgun_brand: user.shotgun_brand,
      shotgun_model: user.shotgun_model,
      cartridge_brand: user.cartridge_brand,
      cartridge_model: user.cartridge_model,
      discipline_categories: user.discipline_categories
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

  app.put('/api/user/profile', authenticateToken, async (req: any, res) => {
  const { 
    name, surname, email, password, current_password, confirm_password, category, qualification, society, shooter_code, avatar, birth_date, phone,
    nationality, international_id, original_club, language,
    shotgun_brand, shotgun_model, cartridge_brand, cartridge_model
  } = req.body;
  
  const finalQualification = getAutoQualification(birth_date, qualification, name);
  const upperName = name ? name.toUpperCase().trim() : "";
  const upperSurname = surname ? surname.toUpperCase().trim() : "";
  const upperSociety = society ? society.toUpperCase().trim() : null;
  const upperOriginalClub = original_club ? original_club.toUpperCase().trim() : null;

  try {
    const existingUserRes = await pool.query("SELECT email, email_verified, password FROM users WHERE id = $1", [req.user.id]);
    const currentEmail = existingUserRes.rows[0]?.email || '';
    const currentEmailVerified = existingUserRes.rows[0]?.email_verified || false;
    const currentPasswordHash = existingUserRes.rows[0]?.password || '';
    const emailChanged = Boolean(email && String(email).trim().toLowerCase() !== String(currentEmail).trim().toLowerCase());
    const targetEmailVerified = emailChanged ? false : currentEmailVerified;

    if (shooter_code) {
      const { rows: codeCheck } = await pool.query(
        "SELECT id FROM users WHERE LOWER(shooter_code) = LOWER($1) AND id <> $2",
        [shooter_code, req.user.id]
      );
      if (codeCheck.length > 0) {
        return res.status(400).json({ error: 'Codice tiratore già in uso da un altro account.' });
      }
    }

    if (password) {
      if (typeof current_password !== 'string' || !current_password) {
        return res.status(400).json({ error: 'Inserisci la password attuale per modificare la password.' });
      }
      if (!currentPasswordHash || !bcrypt.compareSync(current_password, currentPasswordHash)) {
        return res.status(400).json({ error: 'Password attuale non corretta.' });
      }
      if (typeof password !== 'string' || password.length < 6) {
        return res.status(400).json({ error: 'La nuova password deve contenere almeno 6 caratteri.' });
      }
      if (confirm_password !== undefined && password !== confirm_password) {
        return res.status(400).json({ error: 'Le nuove password non coincidono.' });
      }
      const salt = bcrypt.genSaltSync(10);
      const hash = bcrypt.hashSync(password, salt);
      await pool.query(
        `UPDATE users SET 
          name = $1, surname = $2, email = $3, password = $4, category = $5, qualification = $6, 
          society = $7, shooter_code = $8, avatar = $9, birth_date = $10, phone = $11,
          nationality = $13, international_id = $14, original_club = $15,
          email_verified = $16, language = $17,
          shotgun_brand = $18, shotgun_model = $19, cartridge_brand = $20, cartridge_model = $21
        WHERE id = $12`,
        [
          upperName, upperSurname, email, hash, category, finalQualification, 
          upperSociety, shooter_code, avatar, birth_date || null, phone || null, 
          req.user.id,
          nationality || null, international_id || null, upperOriginalClub,
          targetEmailVerified, language || 'it',
          shotgun_brand || null, shotgun_model || null, cartridge_brand || null, cartridge_model || null
        ]
      );
    } else {
      await pool.query(
        `UPDATE users SET 
          name = $1, surname = $2, email = $3, category = $4, qualification = $5, 
          society = $6, shooter_code = $7, avatar = $8, birth_date = $9, phone = $10,
          nationality = $12, international_id = $13, original_club = $14,
          email_verified = $15, language = $16,
          shotgun_brand = $17, shotgun_model = $18, cartridge_brand = $19, cartridge_model = $20
        WHERE id = $11`,
        [
          upperName, upperSurname, email, category, finalQualification, 
          upperSociety, shooter_code, avatar, birth_date || null, phone || null, 
          req.user.id,
          nationality || null, international_id || null, upperOriginalClub,
          targetEmailVerified, language || 'it',
          shotgun_brand || null, shotgun_model || null, cartridge_brand || null, cartridge_model || null
        ]
      );
    }
    res.json({ success: true });
  } catch (_) {
    res.status(400).json({ error: 'Email already in use or other error' });
  }
});

app.put('/api/user/password', authenticateToken, async (req: any, res) => {
  const { current_password, new_password, confirm_password } = req.body || {};

  if (typeof current_password !== 'string' || !current_password) {
    return res.status(400).json({ error: 'Inserisci la password attuale.' });
  }
  if (typeof new_password !== 'string' || !new_password) {
    return res.status(400).json({ error: 'Inserisci la nuova password.' });
  }
  if (typeof confirm_password !== 'string' || !confirm_password) {
    return res.status(400).json({ error: 'Conferma la nuova password.' });
  }
  if (new_password.length < 6) {
    return res.status(400).json({ error: 'La nuova password deve contenere almeno 6 caratteri.' });
  }
  if (new_password !== confirm_password) {
    return res.status(400).json({ error: 'Le nuove password non coincidono.' });
  }
  if (new_password === current_password) {
    return res.status(400).json({ error: 'La nuova password deve essere diversa da quella attuale.' });
  }

  try {
    const { rows } = await pool.query('SELECT password FROM users WHERE id = $1', [req.user.id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Account non trovato.' });
    }
    const storedHash = rows[0]?.password || '';
    if (!storedHash || !bcrypt.compareSync(current_password, storedHash)) {
      return res.status(400).json({ error: 'Password attuale non corretta.' });
    }

    const salt = bcrypt.genSaltSync(10);
    const hash = bcrypt.hashSync(new_password, salt);
    await pool.query('UPDATE users SET password = $1 WHERE id = $2', [hash, req.user.id]);
    res.json({ success: true });
  } catch (err) {
    console.error('Error updating password:', err);
    res.status(500).json({ error: 'Errore durante l\'aggiornamento della password.' });
  }
});

app.put('/api/admin/events/:id/toggle-management', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  try {
    const { id } = req.params;
    const { enabled } = req.body;

    // Check ownership if not admin
    if (req.user.role !== 'admin') {
      const { rows: eventSearch } = await pool.query('SELECT * FROM events WHERE id = $1', [id]);
      if (eventSearch.length === 0) {
        return res.status(404).json({ error: 'Evento non trovato' });
      }
      const event = eventSearch[0];
      
      const { rows: userSearch } = await pool.query('SELECT society FROM users WHERE id = $1', [req.user.id]);
      const userSociety = userSearch[0]?.society;

      if (!userSociety || userSociety !== event.location) {
        return res.status(403).json({ error: 'Non autorizzato a gestire questa gara' });
      }
    }

    const result = await pool.query(
      'UPDATE events SET is_management_enabled = $1 WHERE id = $2 RETURNING *',
      [enabled, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Evento non trovato' });
    }

    const event = result.rows[0];

    // Send notifications if management (registrations) is enabled
    if (enabled) {
      try {
        // 1. Get all shooters (role 'user' and 'admin')
        const { rows: shooters } = await pool.query("SELECT id FROM users WHERE role IN ('user', 'admin')");
        const shooterIds = shooters.map(u => u.id);

        // 2. Get the society user for this event
        // We match by the event's location (which is the society name) or the creator if it's a society
        const { rows: societyUsers } = await pool.query(
          "SELECT id FROM users WHERE role = 'society' AND (id = $1 OR society = $2)",
          [event.created_by, event.location]
        );
        const societyIds = societyUsers.map(u => u.id);

        // Combine and deduplicate recipient IDs
        const recipientIds = [...new Set([...shooterIds, ...societyIds])];

        if (recipientIds.length > 0) {
          // Get template from admin settings if available
          const { rows: adminRows } = await pool.query("SELECT id FROM users WHERE email = 'snecaj@gmail.com'");
          const adminId = adminRows[0]?.id;
          
          let body = `Le iscrizioni per la gara "${event.name}" presso ${event.location} sono ora aperte! Iscriviti subito!`;
          
          if (adminId) {
            const { rows: settingsRows } = await pool.query("SELECT templates FROM notification_settings WHERE user_id = $1", [adminId]);
            if (settingsRows.length > 0 && settingsRows[0].templates?.registrations_opened) {
              body = settingsRows[0].templates.registrations_opened
                .replace(/{competition_name}/g, event.name)
                .replace(/{society_name}/g, event.location);
            }
          }

          // Fire and forget combined push notification
          sendPushNotification(
            recipientIds,
            { it: "Iscrizioni Aperte!", en: "Registration Open!" },
            { 
              it: body,
              en: `Registration for the competition "${event.name}" at ${event.location} is now open! Register now!`
            },
            `/gare?id=${event.id}`,
            'all',
            event.id
          ).catch(e => console.error("Error sending registration notification:", e));
        }
      } catch (notifyErr) {
        console.error("Error sending notifications for opened registrations:", notifyErr);
        // We don't fail the main request if notifications fail
      }
    }

    res.json(event);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/notification-settings', authenticateToken, async (req: any, res) => {
  try {
    const { rows } = await pool.query("SELECT global_enabled, rate_limit, templates, muted_entities FROM notification_settings WHERE user_id = $1", [req.user.id]);
    if (rows.length === 0) {
      const { rows: newRows } = await pool.query(
        "INSERT INTO notification_settings (user_id) VALUES ($1) RETURNING global_enabled, rate_limit, templates, muted_entities",
        [req.user.id]
      );
      return res.json(newRows[0]);
    }
    res.json(rows[0]);
  } catch (err) {
    console.error('Error fetching notification settings:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/notification-settings', authenticateToken, async (req: any, res) => {
  try {
    const { global_enabled, muted_entities } = req.body;
    
    await pool.query(`
      INSERT INTO notification_settings 
        (user_id, global_enabled, muted_entities, updated_at)
      VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
      ON CONFLICT (user_id) DO UPDATE SET
        global_enabled = EXCLUDED.global_enabled,
        muted_entities = EXCLUDED.muted_entities,
        updated_at = CURRENT_TIMESTAMP
    `, [req.user.id, global_enabled, JSON.stringify(muted_entities || [])]);

    res.json({ success: true });
  } catch (err) {
    console.error('Error updating notification settings:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/admin/notifications', authenticateToken, requireAdmin, async (req: any, res) => {
  try {
    // Check admin settings
    const { rows: settingsRows } = await pool.query(
      "SELECT admin_notifications_enabled FROM notification_settings WHERE user_id = $1",
      [req.user.id]
    );
    const adminNotificationsEnabled = settingsRows[0]?.admin_notifications_enabled ?? true;

    let query = `SELECT n.*, u.name as user_name, u.surname as user_surname 
                 FROM notifications n 
                 LEFT JOIN users u ON n.user_id = u.id`;
    let params: any[] = [];

    // The user wants to see only their own notifications (Stefano Necaj / Admin)
    // by default. We filter by user_id unless they explicitly want to monitor everything.
    if (!adminNotificationsEnabled) {
      query += ` WHERE n.user_id = $1`;
      params.push(req.user.id);
    } else {
      // Even if enabled, the user complained about seeing "Danilo Grassi" etc.
      // So we'll show only notifications for the admin OR notifications that were sent to "all"
      // But actually, the simplest fix for the user's request is to always filter by user_id
      // and let the "Compact" notifications (which are sent TO the admin) be the way they monitor.
      query += ` WHERE n.user_id = $1`;
      params.push(req.user.id);
    }

    query += ` ORDER BY n.created_at DESC LIMIT 200`;
    
    const { rows } = await pool.query(query, params);
    res.json(rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/admin/notifications/:id', authenticateToken, requireAdmin, async (req: any, res) => {
  try {
    await pool.query("DELETE FROM notifications WHERE id = $1", [req.params.id]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/notifications/bulk-delete', authenticateToken, requireAdmin, async (req: any, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'Invalid ids' });
    }
    await pool.query("DELETE FROM notifications WHERE id = ANY($1)", [ids]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/admin/notifications/read-all', authenticateToken, requireAdmin, async (req: any, res) => {
  try {
    await pool.query("UPDATE notifications SET read = TRUE WHERE user_id = $1 AND read = FALSE", [req.user.id]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/admin/notifications/:id/read', authenticateToken, requireAdmin, async (req: any, res) => {
  try {
    await pool.query("UPDATE notifications SET read = TRUE WHERE id = $1", [req.params.id]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/notifications/send', authenticateToken, requireAdmin, async (req: any, res) => {
  const {
    targetType,
    targetId,
    title,
    body,
    scheduledAt,
    sendPush = true,
    sendEmail = false,
    emailSubject,
    emailBody,
  } = req.body;
  
  if (!title || !body || !targetType) {
    return res.status(400).json({ error: 'Compila titolo, messaggio e destinatari.' });
  }
  if (!sendPush && !sendEmail) {
    return res.status(400).json({ error: 'Seleziona almeno un canale di invio (notifica o email).' });
  }
  if ((targetType === 'specific_society' || targetType === 'shooters_of_society' || targetType === 'specific_user') && !targetId) {
    return res.status(400).json({ error: 'Seleziona il destinatario specifico.' });
  }

  try {
    const cleanTargetId = targetId ? String(targetId).trim() : null;
    const cleanEmailSubject = String(emailSubject || title).trim();
    const cleanEmailBody = String(emailBody || body).trim();
    const sendTime = scheduledAt ? new Date(scheduledAt) : new Date();
    const now = new Date();

    if (sendTime > now) {
      await pool.query(
        "INSERT INTO scheduled_broadcasts (target_type, target_id, title, body, scheduled_at, send_push, send_email, email_subject, email_body) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
        [targetType, cleanTargetId, title, body, sendTime, Boolean(sendPush), Boolean(sendEmail), cleanEmailSubject, cleanEmailBody]
      );
      return res.json({
        message: 'Invio programmato con successo.',
        scheduled: true,
        sentPushCount: 0,
        sentEmailCount: 0,
        skippedEmailCount: 0,
        failedEmailCount: 0,
        smtpConfigured: isEmailConfigured(),
      });
    }

    let sentPushCount = 0;
    if (sendPush) {
      const userIds = await getTargetUserIds(targetType, cleanTargetId);
      if (userIds.length > 0) {
        const recipientType =
          targetType === 'all_shooters' || targetType === 'all_users'
            ? 'all'
            : targetType === 'shooters_of_society'
              ? 'society'
              : undefined;
        await sendPushNotification(userIds, `Broadcast: ${title}`, body, '/dashboard', recipientType);
        sentPushCount = userIds.length;
      }
    }

    let emailResult: { sent: number; skipped: number; failed: number; smtpConfigured: boolean; lastError?: string } = {
      sent: 0,
      skipped: 0,
      failed: 0,
      smtpConfigured: isEmailConfigured(),
    };
    if (sendEmail) {
      emailResult = await sendBroadcastEmails(targetType, cleanTargetId, cleanEmailSubject, cleanEmailBody);
    }

    const parts: string[] = [];
    if (sendPush) parts.push(`${sentPushCount} notifiche in-app/push`);
    if (sendEmail) {
      if (!emailResult.smtpConfigured) {
        parts.push('email NON inviate (servizio email non configurato sul server)');
      } else {
        parts.push(`${emailResult.sent} email inviate${emailResult.skipped ? `, ${emailResult.skipped} saltate` : ''}${emailResult.failed ? `, ${emailResult.failed} fallite` : ''}`);
      }
    }

    const hasEmailFailure = Boolean(sendEmail && (!emailResult.smtpConfigured || emailResult.failed > 0));
    res.json({
      message: hasEmailFailure && emailResult.lastError
        ? `Invio parziale: ${parts.join(' • ')}. Dettaglio: ${emailResult.lastError}`
        : `Invio completato: ${parts.join(' • ')}.`,
      scheduled: false,
      sentPushCount,
      sentEmailCount: emailResult.sent,
      skippedEmailCount: emailResult.skipped,
      failedEmailCount: emailResult.failed,
      smtpConfigured: emailResult.smtpConfigured,
      lastError: emailResult.lastError || null,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/admin/email-status', authenticateToken, requireAdmin, async (req: any, res) => {
  const usingResend = isResendConfigured();
  const usingSmtp = !usingResend && isSmtpConfigured();
  const configured = usingResend || usingSmtp;
  const provider = usingResend ? 'resend' : usingSmtp ? 'smtp' : 'none';
  const from = getMailFrom();
  const replyTo = getMailReplyTo();
  const adminTo = getAdminNotificationEmails().join(', ');

  if (!configured) {
    return res.json({
      configured: false,
      provider,
      verified: false,
      from,
      replyTo,
      adminTo,
      error: 'Nessun servizio email configurato su questo server (imposta RESEND_API_KEY).',
    });
  }

  if (String(req.query.verify || '') !== '1') {
    return res.json({ configured: true, provider, verified: null, from, replyTo, adminTo });
  }

  if (usingResend) {
    try {
      const apiKey = String(process.env.RESEND_API_KEY || '').trim();
      const response = await fetch('https://api.resend.com/domains', {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(10000),
      });
      if (response.ok) {
        return res.json({ configured: true, provider, verified: true, from, replyTo, adminTo });
      }
      const errData: any = await response.json().catch(() => ({}));
      const msg = String(errData?.message || errData?.error || `HTTP ${response.status}`);
      // Send-only API keys are valid for sending emails even though they cannot list domains
      if (response.status === 401 && /restricted to only send emails/i.test(msg)) {
        return res.json({ configured: true, provider, verified: true, from, replyTo, adminTo });
      }
      return res.json({
        configured: true,
        provider,
        verified: false,
        from,
        replyTo,
        adminTo,
        error: msg.slice(0, 220),
      });
    } catch (err: any) {
      return res.json({
        configured: true,
        provider,
        verified: false,
        from,
        replyTo,
        adminTo,
        error: String(err?.message || err || 'Errore connessione Resend').slice(0, 220),
      });
    }
  }

  try {
    await transporter.verify();
    return res.json({ configured: true, provider, verified: true, from, replyTo, adminTo });
  } catch (err: any) {
    return res.json({
      configured: true,
      provider,
      verified: false,
      from,
      replyTo,
      adminTo,
      error: String(err?.response || err?.message || err || 'Errore connessione SMTP').slice(0, 220),
    });
  }
});

app.get('/api/admin/notification-settings', authenticateToken, requireAdmin, async (req: any, res) => {
  try {
    const { rows } = await pool.query("SELECT * FROM notification_settings WHERE user_id = $1", [req.user.id]);
    if (rows.length === 0) {
      // Create default settings if not exist
      const { rows: newRows } = await pool.query(
        "INSERT INTO notification_settings (user_id) VALUES ($1) RETURNING *",
        [req.user.id]
      );
      return res.json(newRows[0]);
    }
    res.json(rows[0]);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/notification-settings', authenticateToken, requireAdmin, async (req: any, res) => {
  const { 
    global_enabled, 
    rate_limit, 
    templates, 
    muted_entities, 
    admin_notifications_enabled, 
    admin_compact_mode 
  } = req.body;

  try {
    const { rows } = await pool.query(
      `INSERT INTO notification_settings 
        (user_id, global_enabled, rate_limit, templates, muted_entities, admin_notifications_enabled, admin_compact_mode, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id) DO UPDATE SET
        global_enabled = EXCLUDED.global_enabled,
        rate_limit = EXCLUDED.rate_limit,
        templates = EXCLUDED.templates,
        muted_entities = EXCLUDED.muted_entities,
        admin_notifications_enabled = EXCLUDED.admin_notifications_enabled,
        admin_compact_mode = EXCLUDED.admin_compact_mode,
        updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [
        req.user.id, 
        global_enabled, 
        rate_limit, 
        JSON.stringify(templates), 
        JSON.stringify(muted_entities), 
        admin_notifications_enabled, 
        admin_compact_mode
      ]
    );
    res.json(rows[0]);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Society Stats API
app.get('/api/society/stats', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  try {
    const isSociety = req.user.role === 'society';
    const societyName = req.user.society;

    let userQuery = 'SELECT COUNT(*) FROM users WHERE role IN (\'user\', \'admin\')';
    let teamQuery = 'SELECT COUNT(*) FROM teams';
    const params: any[] = [];

    if (isSociety && societyName) {
      userQuery += ' AND society = $1';
      teamQuery += ' WHERE society = $1';
      params.push(societyName);
    }

    const [userCount, teamCount] = await Promise.all([
      pool.query(userQuery, params),
      pool.query(teamQuery, params)
    ]);

    res.json({
      users: parseInt(userCount.rows[0].count),
      teams: parseInt(teamCount.rows[0].count)
    });
  } catch (error) {
    console.error('Error fetching society stats:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Analytics Tracking (ultra-lightweight daily aggregates)
const ANALYTICS_ALLOWED_SECTIONS = new Set([
  'home', 'le-tue-gare', 'gare', 'la-mia-societa', 'warehouse',
  'societies', 'new', 'settings', 'profile', 'notifications',
  'ai-coach', 'dashboard', 'history', 'admin', 'event-results',
  'admin-events', 'admin-control', 'public-portal'
]);

const ANALYTICS_SECTION_LABELS: Record<string, string> = {
  'home': 'Home',
  'le-tue-gare': 'Le Tue Gare',
  'gare': 'Gare & Iscrizioni',
  'la-mia-societa': 'La Mia Società',
  'warehouse': 'Magazzino',
  'societies': 'Società',
  'new': 'Nuovo Risultato',
  'settings': 'Impostazioni',
  'profile': 'Profilo',
  'notifications': 'Notifiche',
  'ai-coach': 'Coach AI',
  'dashboard': 'Statistiche Personali',
  'history': 'Storico',
  'admin': 'Console Admin',
  'event-results': 'Risultati Evento',
  'admin-events': 'Gestione Eventi',
  'admin-control': 'Controllo Eventi',
  'public-portal': 'Portale Pubblico',
};

const analyticsAnonRateMap = new Map<string, { count: number; resetAt: number }>();

app.post('/api/analytics/track', async (req: any, res) => {
  try {
    const rawSection = String(req.body?.section || '').trim().toLowerCase();
    if (!ANALYTICS_ALLOWED_SECTIONS.has(rawSection)) {
      return res.status(204).end();
    }

    const rawDevice = String(req.body?.device || '').toLowerCase() === 'mobile' ? 'mobile' : 'desktop';
    const isPwa = Boolean(req.body?.isPwa);

    let userId: number | null = null;
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (token) {
      try {
        const decoded: any = jwt.verify(token, JWT_SECRET);
        if (decoded?.id) {
          userId = Number(decoded.id);
          activeUsers.set(userId, Date.now());
        }
      } catch {
        // invalid/expired token ignored for tracking
      }
    }

    if (!userId) {
      if (rawSection !== 'public-portal') {
        return res.status(204).end();
      }
      const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'anon').split(',')[0].trim();
      const now = Date.now();
      const bucket = analyticsAnonRateMap.get(ip);
      if (bucket && now < bucket.resetAt) {
        if (bucket.count >= 30) return res.status(204).end();
        bucket.count += 1;
      } else {
        analyticsAnonRateMap.set(ip, { count: 1, resetAt: now + 60 * 1000 });
        if (analyticsAnonRateMap.size > 5000) analyticsAnonRateMap.clear();
      }
    }

    await pool.query(
      `INSERT INTO analytics_daily_views (day, section, views)
       VALUES (CURRENT_DATE, $1, 1)
       ON CONFLICT (day, section)
       DO UPDATE SET views = analytics_daily_views.views + 1`,
      [rawSection]
    );

    if (userId) {
      await pool.query(
        `INSERT INTO analytics_daily_users (day, user_id, device, is_pwa, last_seen)
         VALUES (CURRENT_DATE, $1, $2, $3, CURRENT_TIMESTAMP)
         ON CONFLICT (day, user_id)
         DO UPDATE SET
           device = EXCLUDED.device,
           is_pwa = (analytics_daily_users.is_pwa OR EXCLUDED.is_pwa),
           last_seen = CURRENT_TIMESTAMP`,
        [userId, rawDevice, isPwa]
      );
    }

    res.status(204).end();
  } catch {
    res.status(204).end();
  }
});

// Dashboard Stats & Real Analytics API
app.get('/api/admin/dashboard-stats', authenticateToken, requireAdmin, async (req: any, res) => {
  try {
    const rawFilter = String(req.query.filter || 'month').toLowerCase();
    const filter = ['day', 'week', 'month', 'year', 'total'].includes(rawFilter) ? rawFilter : 'month';

    let loginTimeFilter = '';
    let userCreatedFilter = '';
    let analyticsDayFilter = '';
    let regTimeFilter = '';
    let compTimeFilter = '';

    const todayStr = new Date().toISOString().split('T')[0];

    if (filter === 'day') {
      loginTimeFilter = "AND l.login_at >= CURRENT_DATE";
      userCreatedFilter = "AND created_at >= CURRENT_DATE";
      analyticsDayFilter = "AND day >= CURRENT_DATE";
      regTimeFilter = "AND created_at >= CURRENT_DATE";
      compTimeFilter = `AND c.date >= '${todayStr}'`;
    } else if (filter === 'week') {
      loginTimeFilter = "AND l.login_at >= CURRENT_DATE - INTERVAL '6 days'";
      userCreatedFilter = "AND created_at >= CURRENT_DATE - INTERVAL '6 days'";
      analyticsDayFilter = "AND day >= CURRENT_DATE - INTERVAL '6 days'";
      regTimeFilter = "AND created_at >= CURRENT_DATE - INTERVAL '6 days'";
      compTimeFilter = "AND c.date >= TO_CHAR(CURRENT_DATE - INTERVAL '6 days', 'YYYY-MM-DD')";
    } else if (filter === 'month') {
      loginTimeFilter = "AND l.login_at >= CURRENT_DATE - INTERVAL '29 days'";
      userCreatedFilter = "AND created_at >= CURRENT_DATE - INTERVAL '29 days'";
      analyticsDayFilter = "AND day >= CURRENT_DATE - INTERVAL '29 days'";
      regTimeFilter = "AND created_at >= CURRENT_DATE - INTERVAL '29 days'";
      compTimeFilter = "AND c.date >= TO_CHAR(CURRENT_DATE - INTERVAL '29 days', 'YYYY-MM-DD')";
    } else if (filter === 'year') {
      loginTimeFilter = "AND l.login_at >= CURRENT_DATE - INTERVAL '364 days'";
      userCreatedFilter = "AND created_at >= CURRENT_DATE - INTERVAL '364 days'";
      analyticsDayFilter = "AND day >= CURRENT_DATE - INTERVAL '364 days'";
      regTimeFilter = "AND created_at >= CURRENT_DATE - INTERVAL '364 days'";
      compTimeFilter = "AND c.date >= TO_CHAR(CURRENT_DATE - INTERVAL '364 days', 'YYYY-MM-DD')";
    }

    const now = Date.now();
    let onlineUsersCount = 0;
    const onlineSocieties = new Set<string>();

    const usersRes = await pool.query("SELECT id, society, role FROM users");
    let totalUsersCount = 0;
    usersRes.rows.forEach((u) => {
      if (u.role !== 'society') totalUsersCount++;
      const isOnline = activeUsers.has(u.id) && (now - activeUsers.get(u.id)!) < 5 * 60 * 1000;
      if (isOnline) {
        if (u.role !== 'society') onlineUsersCount++;
        if (u.role === 'society' && u.society) onlineSocieties.add(u.society);
      }
    });

    const isMonthlyTrend = filter === 'year' || filter === 'total';
    const trendDays = filter === 'week' ? 7 : 30;
    const trendSql = isMonthlyTrend
      ? `
        WITH buckets AS (
          SELECT generate_series(
            DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '11 months',
            DATE_TRUNC('month', CURRENT_DATE),
            INTERVAL '1 month'
          )::date AS bucket
        ),
        active_src AS (
          SELECT DATE_TRUNC('month', day)::date AS bucket, user_id FROM analytics_daily_users WHERE day >= DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '11 months'
          UNION
          SELECT DATE_TRUNC('month', login_at)::date AS bucket, user_id FROM login_logs WHERE login_at >= DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '11 months'
        ),
        active_agg AS (
          SELECT bucket, COUNT(DISTINCT user_id)::int AS active_users FROM active_src GROUP BY bucket
        ),
        comp_agg AS (
          SELECT DATE_TRUNC('month', TO_DATE(NULLIF(LEFT(date, 10), ''), 'YYYY-MM-DD'))::date AS bucket, COUNT(*)::int AS results
          FROM competitions
          WHERE date ~ '^\\d{4}-\\d{2}-\\d{2}'
            AND TO_DATE(LEFT(date, 10), 'YYYY-MM-DD') >= DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '11 months'
          GROUP BY bucket
        ),
        reg_agg AS (
          SELECT DATE_TRUNC('month', created_at)::date AS bucket, COUNT(*)::int AS registrations
          FROM event_registrations
          WHERE created_at >= DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '11 months'
          GROUP BY bucket
        )
        SELECT
          TO_CHAR(b.bucket, 'MM/YY') AS label,
          COALESCE(a.active_users, 0)::int AS active_users,
          COALESCE(c.results, 0)::int AS results,
          COALESCE(r.registrations, 0)::int AS registrations
        FROM buckets b
        LEFT JOIN active_agg a ON a.bucket = b.bucket
        LEFT JOIN comp_agg c ON c.bucket = b.bucket
        LEFT JOIN reg_agg r ON r.bucket = b.bucket
        ORDER BY b.bucket ASC
      `
      : `
        WITH buckets AS (
          SELECT generate_series(
            CURRENT_DATE - INTERVAL '${trendDays - 1} days',
            CURRENT_DATE,
            INTERVAL '1 day'
          )::date AS bucket
        ),
        active_src AS (
          SELECT day::date AS bucket, user_id FROM analytics_daily_users WHERE day >= CURRENT_DATE - INTERVAL '${trendDays - 1} days'
          UNION
          SELECT login_at::date AS bucket, user_id FROM login_logs WHERE login_at >= CURRENT_DATE - INTERVAL '${trendDays - 1} days'
        ),
        active_agg AS (
          SELECT bucket, COUNT(DISTINCT user_id)::int AS active_users FROM active_src GROUP BY bucket
        ),
        comp_agg AS (
          SELECT TO_DATE(LEFT(date, 10), 'YYYY-MM-DD') AS bucket, COUNT(*)::int AS results
          FROM competitions
          WHERE date ~ '^\\d{4}-\\d{2}-\\d{2}'
            AND TO_DATE(LEFT(date, 10), 'YYYY-MM-DD') >= CURRENT_DATE - INTERVAL '${trendDays - 1} days'
          GROUP BY bucket
        ),
        reg_agg AS (
          SELECT created_at::date AS bucket, COUNT(*)::int AS registrations
          FROM event_registrations
          WHERE created_at >= CURRENT_DATE - INTERVAL '${trendDays - 1} days'
          GROUP BY bucket
        )
        SELECT
          TO_CHAR(b.bucket, 'DD/MM') AS label,
          COALESCE(a.active_users, 0)::int AS active_users,
          COALESCE(c.results, 0)::int AS results,
          COALESCE(r.registrations, 0)::int AS registrations
        FROM buckets b
        LEFT JOIN active_agg a ON a.bucket = b.bucket
        LEFT JOIN comp_agg c ON c.bucket = b.bucket
        LEFT JOIN reg_agg r ON r.bucket = b.bucket
        ORDER BY b.bucket ASC
      `;

    const [
      societiesTotalRes,
      newUsersRes,
      loginsCountRes,
      activePeriodRes,
      dauWauMauRes,
      activeSocietiesRes,
      compSummaryRes,
      registrationsCountRes,
      deviceSummaryRes,
      topSectionsRes,
      trendRes,
      topUserRes,
      topSocRes,
      topUserByResultsRes,
      topSocByResultsRes,
      topUserByTargetsRes,
    ] = await Promise.all([
      pool.query("SELECT COUNT(*)::int AS total FROM societies"),
      pool.query(`SELECT COUNT(*)::int AS total FROM users WHERE role != 'society' ${userCreatedFilter}`),
      pool.query(`SELECT COUNT(*)::int AS total FROM login_logs l WHERE 1=1 ${loginTimeFilter}`),
      pool.query(`
        SELECT COUNT(DISTINCT user_id)::int AS total FROM (
          SELECT user_id FROM analytics_daily_users WHERE 1=1 ${analyticsDayFilter}
          UNION
          SELECT l.user_id FROM login_logs l WHERE 1=1 ${loginTimeFilter}
          ${filter === 'total' ? "UNION SELECT id AS user_id FROM users WHERE last_login IS NOT NULL" : ''}
        ) active_u
      `),
      pool.query(`
        SELECT
          (SELECT COUNT(DISTINCT user_id)::int FROM (
            SELECT user_id FROM analytics_daily_users WHERE day >= CURRENT_DATE
            UNION
            SELECT user_id FROM login_logs WHERE login_at >= CURRENT_DATE
          ) d) AS dau,
          (SELECT COUNT(DISTINCT user_id)::int FROM (
            SELECT user_id FROM analytics_daily_users WHERE day >= CURRENT_DATE - INTERVAL '6 days'
            UNION
            SELECT user_id FROM login_logs WHERE login_at >= CURRENT_DATE - INTERVAL '6 days'
          ) w) AS wau,
          (SELECT COUNT(DISTINCT user_id)::int FROM (
            SELECT user_id FROM analytics_daily_users WHERE day >= CURRENT_DATE - INTERVAL '29 days'
            UNION
            SELECT user_id FROM login_logs WHERE login_at >= CURRENT_DATE - INTERVAL '29 days'
          ) m) AS mau
      `),
      pool.query(`
        SELECT COUNT(DISTINCT NULLIF(TRIM(u.society), ''))::int AS total
        FROM users u
        WHERE u.id IN (
          SELECT user_id FROM analytics_daily_users WHERE 1=1 ${analyticsDayFilter}
          UNION
          SELECT l.user_id FROM login_logs l WHERE 1=1 ${loginTimeFilter}
        )
      `),
      pool.query(`
        SELECT
          COUNT(*)::int AS results_count,
          COALESCE(SUM(c.totaltargets), 0)::int AS targets_total
        FROM competitions c
        WHERE 1=1 ${compTimeFilter}
      `),
      pool.query(`
        SELECT COUNT(*)::int AS total
        FROM event_registrations
        WHERE 1=1 ${regTimeFilter}
      `),
      pool.query(`
        SELECT
          COUNT(DISTINCT CASE WHEN device = 'mobile' THEN user_id END)::int AS mobile_users,
          COUNT(DISTINCT CASE WHEN device = 'desktop' THEN user_id END)::int AS desktop_users,
          COUNT(DISTINCT CASE WHEN is_pwa = true THEN user_id END)::int AS pwa_users,
          COUNT(DISTINCT user_id)::int AS tracked_users
        FROM analytics_daily_users
        WHERE 1=1 ${analyticsDayFilter}
      `),
      pool.query(`
        SELECT section, SUM(views)::int AS views
        FROM analytics_daily_views
        WHERE 1=1 ${analyticsDayFilter}
        GROUP BY section
        ORDER BY views DESC
        LIMIT 8
      `),
      pool.query(trendSql),
      pool.query(`
        SELECT u.name, u.surname, COUNT(l.id)::int AS login_count
        FROM users u
        JOIN login_logs l ON u.id = l.user_id
        WHERE u.role != 'society' ${loginTimeFilter}
        GROUP BY u.id, u.name, u.surname
        ORDER BY login_count DESC
        LIMIT 1
      `),
      pool.query(`
        SELECT u.society, COUNT(l.id)::int AS login_count
        FROM users u
        JOIN login_logs l ON u.id = l.user_id
        WHERE u.role = 'society' AND u.society IS NOT NULL AND TRIM(u.society) != '' ${loginTimeFilter}
        GROUP BY u.society
        ORDER BY login_count DESC
        LIMIT 1
      `),
      pool.query(`
        SELECT u.name, u.surname, COUNT(c.id)::int AS count
        FROM users u
        JOIN competitions c ON u.id = c.user_id
        WHERE u.role != 'society' ${compTimeFilter}
        GROUP BY u.id, u.name, u.surname
        ORDER BY count DESC
        LIMIT 1
      `),
      pool.query(`
        SELECT u.society, COUNT(c.id)::int AS count
        FROM users u
        JOIN competitions c ON u.id = c.user_id
        WHERE u.society IS NOT NULL AND TRIM(u.society) != '' ${compTimeFilter}
        GROUP BY u.society
        ORDER BY count DESC
        LIMIT 1
      `),
      pool.query(`
        SELECT u.name, u.surname, COALESCE(SUM(c.totaltargets), 0)::int AS total
        FROM users u
        JOIN competitions c ON u.id = c.user_id
        WHERE u.role != 'society' ${compTimeFilter}
        GROUP BY u.id, u.name, u.surname
        ORDER BY total DESC
        LIMIT 1
      `),
    ]);

    const resultsCount = compSummaryRes.rows[0]?.results_count || 0;
    const targetsTotal = compSummaryRes.rows[0]?.targets_total || 0;
    const trackedUsersCount = deviceSummaryRes.rows[0]?.tracked_users || 0;
    const mobileUsersCount = deviceSummaryRes.rows[0]?.mobile_users || 0;
    const desktopUsersCount = deviceSummaryRes.rows[0]?.desktop_users || 0;
    const pwaUsersCount = deviceSummaryRes.rows[0]?.pwa_users || 0;
    const browserUsersCount = Math.max(trackedUsersCount - pwaUsersCount, 0);

    res.json({
      filter,
      onlineUsersCount,
      onlineSocietiesCount: onlineSocieties.size,
      activeUsersCount: activePeriodRes.rows[0]?.total || 0,
      dauCount: dauWauMauRes.rows[0]?.dau || 0,
      wauCount: dauWauMauRes.rows[0]?.wau || 0,
      mauCount: dauWauMauRes.rows[0]?.mau || 0,
      totalUsersCount,
      totalSocietiesCount: societiesTotalRes.rows[0]?.total || 0,
      newUsersCount: newUsersRes.rows[0]?.total || 0,
      activeSocietiesCount: activeSocietiesRes.rows[0]?.total || 0,
      totalLoginsCount: loginsCountRes.rows[0]?.total || 0,
      resultsCount,
      registrationsCount: registrationsCountRes.rows[0]?.total || 0,
      targetsTotal,
      avgTargetsPerResult: resultsCount > 0 ? Math.round(targetsTotal / resultsCount) : 0,
      mobileUsersCount,
      desktopUsersCount,
      pwaUsersCount,
      browserUsersCount,
      trackedUsersCount,
      topSections: topSectionsRes.rows.map((r) => ({
        section: r.section,
        label: ANALYTICS_SECTION_LABELS[r.section] || r.section,
        views: r.views,
      })),
      trend: trendRes.rows.map((r) => ({
        label: r.label,
        activeUsers: r.active_users,
        results: r.results,
        registrations: r.registrations,
      })),
      topUserName: topUserRes.rows[0] ? `${topUserRes.rows[0].name} ${topUserRes.rows[0].surname}` : '-',
      topUserLogins: topUserRes.rows[0]?.login_count || 0,
      topSocName: topSocRes.rows[0] ? topSocRes.rows[0].society : '-',
      topSocLogins: topSocRes.rows[0]?.login_count || 0,
      topUserByResultsName: topUserByResultsRes.rows[0] ? `${topUserByResultsRes.rows[0].name} ${topUserByResultsRes.rows[0].surname}` : '-',
      topUserResultsCount: topUserByResultsRes.rows[0]?.count || 0,
      topSocByResultsName: topSocByResultsRes.rows[0] ? topSocByResultsRes.rows[0].society : '-',
      topSocResultsCount: topSocByResultsRes.rows[0]?.count || 0,
      topUserByTargetsName: topUserByTargetsRes.rows[0] ? `${topUserByTargetsRes.rows[0].name} ${topUserByTargetsRes.rows[0].surname}` : '-',
      topUserTargetsTotal: topUserByTargetsRes.rows[0]?.total || 0,
      updatedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error('Dashboard stats error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Drill-down details for Active Users / Active Societies cards in KPI Dashboard
app.get('/api/admin/dashboard-stats/active-details', authenticateToken, requireAdmin, async (req: any, res) => {
  try {
    const type = String(req.query.type || 'users').toLowerCase() === 'societies' ? 'societies' : 'users';
    const rawFilter = String(req.query.filter || 'month').toLowerCase();
    const filter = ['day', 'week', 'month', 'year', 'total'].includes(rawFilter) ? rawFilter : 'month';

    let loginTimeFilter = '';
    let analyticsDayFilter = '';

    if (filter === 'day') {
      loginTimeFilter = "AND l.login_at >= CURRENT_DATE";
      analyticsDayFilter = "AND day >= CURRENT_DATE";
    } else if (filter === 'week') {
      loginTimeFilter = "AND l.login_at >= CURRENT_DATE - INTERVAL '6 days'";
      analyticsDayFilter = "AND day >= CURRENT_DATE - INTERVAL '6 days'";
    } else if (filter === 'month') {
      loginTimeFilter = "AND l.login_at >= CURRENT_DATE - INTERVAL '29 days'";
      analyticsDayFilter = "AND day >= CURRENT_DATE - INTERVAL '29 days'";
    } else if (filter === 'year') {
      loginTimeFilter = "AND l.login_at >= CURRENT_DATE - INTERVAL '364 days'";
      analyticsDayFilter = "AND day >= CURRENT_DATE - INTERVAL '364 days'";
    }

    if (type === 'users') {
      const { rows } = await pool.query(`
        WITH active_ids AS (
          SELECT user_id FROM analytics_daily_users WHERE 1=1 ${analyticsDayFilter}
          UNION
          SELECT l.user_id FROM login_logs l WHERE 1=1 ${loginTimeFilter}
          ${filter === 'total' ? "UNION SELECT id AS user_id FROM users WHERE last_login IS NOT NULL" : ''}
        ),
        login_agg AS (
          SELECT l.user_id, COUNT(*)::int AS login_count, MAX(l.login_at) AS last_login_at
          FROM login_logs l
          WHERE 1=1 ${loginTimeFilter}
          GROUP BY l.user_id
        ),
        analytics_agg AS (
          SELECT
            user_id,
            MAX(last_seen) AS last_seen,
            BOOL_OR(is_pwa) AS is_pwa,
            (ARRAY_AGG(device ORDER BY last_seen DESC))[1] AS latest_device
          FROM analytics_daily_users
          WHERE 1=1 ${analyticsDayFilter}
          GROUP BY user_id
        )
        SELECT
          u.id,
          u.name,
          u.surname,
          u.role,
          u.society,
          u.shooter_code,
          u.email,
          COALESCE(la.login_count, 0)::int AS login_count,
          GREATEST(aa.last_seen, la.last_login_at, u.last_login) AS last_activity,
          aa.latest_device AS device,
          COALESCE(aa.is_pwa, FALSE) AS is_pwa
        FROM active_ids ai
        JOIN users u ON u.id = ai.user_id
        LEFT JOIN login_agg la ON la.user_id = u.id
        LEFT JOIN analytics_agg aa ON aa.user_id = u.id
        ORDER BY GREATEST(aa.last_seen, la.last_login_at, u.last_login) DESC NULLS LAST, COALESCE(la.login_count, 0) DESC, u.surname ASC, u.name ASC
      `);

      const now = Date.now();
      return res.json({
        type,
        filter,
        items: rows.map((r) => ({
          id: r.id,
          name: r.name || '',
          surname: r.surname || '',
          role: r.role || 'user',
          society: r.society || '',
          shooter_code: r.shooter_code || '',
          email: r.email || '',
          loginCount: r.login_count,
          lastActivity: r.last_activity,
          device: r.device || null,
          isPwa: Boolean(r.is_pwa),
          isOnline: activeUsers.has(r.id) && (now - activeUsers.get(r.id)!) < 5 * 60 * 1000,
        })),
      });
    }

    const { rows } = await pool.query(`
      WITH active_ids AS (
        SELECT user_id FROM analytics_daily_users WHERE 1=1 ${analyticsDayFilter}
        UNION
        SELECT l.user_id FROM login_logs l WHERE 1=1 ${loginTimeFilter}
      ),
      login_agg AS (
        SELECT l.user_id, COUNT(*)::int AS login_count, MAX(l.login_at) AS last_login_at
        FROM login_logs l
        WHERE 1=1 ${loginTimeFilter}
        GROUP BY l.user_id
      ),
      analytics_agg AS (
        SELECT user_id, MAX(last_seen) AS last_seen
        FROM analytics_daily_users
        WHERE 1=1 ${analyticsDayFilter}
        GROUP BY user_id
      ),
      soc_grouped AS (
        SELECT
          TRIM(u.society) AS society_name,
          COUNT(DISTINCT u.id)::int AS active_users_count,
          SUM(COALESCE(la.login_count, 0))::int AS login_count,
          MAX(GREATEST(aa.last_seen, la.last_login_at)) AS last_activity,
          BOOL_OR(u.role = 'society') AS has_society_account
        FROM active_ids ai
        JOIN users u ON u.id = ai.user_id
        LEFT JOIN login_agg la ON la.user_id = u.id
        LEFT JOIN analytics_agg aa ON aa.user_id = u.id
        WHERE u.society IS NOT NULL AND TRIM(u.society) != ''
        GROUP BY TRIM(u.society)
      )
      SELECT
        sg.society_name,
        sg.active_users_count,
        sg.login_count,
        sg.last_activity,
        sg.has_society_account,
        s.city,
        s.region,
        s.code
      FROM soc_grouped sg
      LEFT JOIN societies s ON LOWER(TRIM(s.name)) = LOWER(sg.society_name)
      ORDER BY sg.active_users_count DESC, sg.login_count DESC, sg.last_activity DESC NULLS LAST, sg.society_name ASC
    `);

    res.json({
      type,
      filter,
      items: rows.map((r) => ({
        society: r.society_name,
        activeUsersCount: r.active_users_count,
        loginCount: r.login_count,
        lastActivity: r.last_activity,
        hasSocietyAccount: Boolean(r.has_society_account),
        city: r.city || '',
        region: r.region || '',
        code: r.code || '',
      })),
    });
  } catch (err: any) {
    console.error('Dashboard active details error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Admin Routes (Manage Users)
app.get('/api/admin/users', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string);
    const search = req.query.search as string;
    const role = req.query.role as string;
    const excludeRole = req.query.excludeRole as string;
    const societyFilter = req.query.society as string;
    const incomplete = req.query.incomplete as string;
    const statusFilter = String(req.query.status || '').trim().toLowerCase();
    const isLite = req.query.lite === 'true';
    
    let query = isLite
      ? "SELECT id, name, surname, email, role, is_super_admin, category, qualification, society, shooter_code, birth_date, phone, status, is_international, is_cacciatore, is_amatore, nationality, international_id, original_club, shotgun_brand, shotgun_model, cartridge_brand, cartridge_model, discipline_categories FROM users"
      : "SELECT id, name, surname, email, role, is_super_admin, category, qualification, society, shooter_code, avatar, birth_date, phone, status, claim_status, pending_claim_email, pending_claim_requested_at, login_count, last_login, created_at, email_verified, is_international, is_cacciatore, is_amatore, nationality, international_id, original_club, shotgun_brand, shotgun_model, cartridge_brand, cartridge_model, discipline_categories FROM users";
    let countQuery = "SELECT COUNT(*) FROM users";
    let params: any[] = [];
    let whereClauses: string[] = [];
    
    if (req.user.role !== 'admin') {
      whereClauses.push("LOWER(TRIM(COALESCE(society, ''))) != LOWER('International Shooters')");
    }

    if (req.user.role === 'society') {
      if (req.query.all === 'true') {
        // When searching for all shooters (e.g. for event registration or results),
        // include all users and admins regardless of society
        whereClauses.push("role IN ('user', 'admin')");
      } else {
        // In standard lists (like "Gestione Tiratori"), only show users and admins 
        // that belong to the requester's society
        whereClauses.push("role IN ('user', 'admin') AND society = $" + (params.length + 1));
        params.push(req.user.society);
      }
    }

    if (role) {
      whereClauses.push("role = $" + (params.length + 1));
      params.push(role);
    }

    if (excludeRole) {
      whereClauses.push("role != $" + (params.length + 1));
      params.push(excludeRole);
    }

    if (societyFilter) {
      whereClauses.push("LOWER(society) LIKE $" + (params.length + 1));
      params.push("%" + societyFilter.toLowerCase() + "%");
    }

    if (incomplete === 'true') {
      whereClauses.push(`(
        role != 'society'
        AND COALESCE(is_cacciatore, false) = false
        AND COALESCE(is_amatore, false) = false
        AND LOWER(TRIM(COALESCE(society, ''))) NOT IN ('cacciatori', 'amatori')
        AND (
          TRIM(COALESCE(society, '')) = ''
          OR TRIM(COALESCE(shooter_code, '')) = ''
          OR (TRIM(COALESCE(category, '')) = '' AND TRIM(COALESCE(discipline_categories, '')) = '')
        )
      )`);
    }
    
    if (search && search.trim()) {
      const normalizedSearch = search.trim().replace(/\s+/g, ' ').toLowerCase();
      const searchParam = "%" + normalizedSearch + "%";
      const allowEmailSearch = isSuperAdminUser(req.user);
      whereClauses.push("(LOWER(name) LIKE $" + (params.length + 1) + 
                        " OR LOWER(surname) LIKE $" + (params.length + 1) + 
                        " OR LOWER(name || ' ' || surname) LIKE $" + (params.length + 1) + 
                        " OR LOWER(surname || ' ' || name) LIKE $" + (params.length + 1) + 
                        (allowEmailSearch ? " OR LOWER(email) LIKE $" + (params.length + 1) : "") +
                        " OR LOWER(society) LIKE $" + (params.length + 1) + 
                        " OR LOWER(shooter_code) LIKE $" + (params.length + 1) + ")");
      params.push(searchParam);
    }
    
    // Base WHERE (used for statusCounts so each tab badge always shows its accurate total)
    const baseWherePart = whereClauses.length > 0 ? " WHERE " + whereClauses.join(" AND ") : "";
    const baseParams = [...params];

    if (statusFilter === 'pending_requests') {
      whereClauses.push("(status = 'pending' OR claim_status = 'pending')");
    } else if (statusFilter === 'active') {
      whereClauses.push("(status = 'active' AND COALESCE(claim_status, '') != 'pending')");
    } else if (statusFilter === 'preloaded') {
      whereClauses.push("(status = 'preloaded' AND COALESCE(claim_status, '') != 'pending')");
    } else if (statusFilter === 'suspended') {
      whereClauses.push("status = 'suspended'");
    }

    if (whereClauses.length > 0) {
      const wherePart = " WHERE " + whereClauses.join(" AND ");
      query += wherePart;
      countQuery += wherePart;
    }
    
    if (isLite) {
      query += " ORDER BY COALESCE(surname, '') ASC, COALESCE(name, '') ASC, id ASC";
      if (limit) {
        const offset = (page - 1) * limit;
        query += ` LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
        params.push(limit, offset);
      }
      const { rows } = await pool.query(query, params);
      const maskedLiteRows = rows.map(row => maskUserContactsForResponse(row, req.user.id));
      if (limit) {
        return res.json({ users: maskedLiteRows, total: maskedLiteRows.length });
      }
      return res.json(maskedLiteRows);
    }

    // Get total count and live status counts in parallel
    const statusCountsQuery = `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'pending' OR claim_status = 'pending')::int AS pending_requests,
        COUNT(*) FILTER (WHERE status = 'active' AND COALESCE(claim_status, '') != 'pending')::int AS active,
        COUNT(*) FILTER (WHERE status = 'preloaded' AND COALESCE(claim_status, '') != 'pending')::int AS preloaded,
        COUNT(*) FILTER (WHERE status = 'suspended')::int AS suspended
      FROM users${baseWherePart}
    `;
    const [countRes, statusCountsRes] = await Promise.all([
      pool.query(countQuery, params),
      limit ? pool.query(statusCountsQuery, baseParams) : Promise.resolve({ rows: [] as any[] }),
    ]);
    const total = parseInt(countRes.rows[0].count);
    const statusCounts = statusCountsRes.rows[0] || null;
    
    const now = Date.now();
    const activeUserIds = Array.from(activeUsers.entries())
      .filter(([_, lastSeen]) => (now - lastSeen) < 5 * 60 * 1000)
      .map(([id, _]) => id);

    if (activeUserIds.length > 0) {
      query += ` ORDER BY CASE WHEN status = 'pending' OR claim_status = 'pending' THEN 0 WHEN status = 'active' THEN 1 WHEN status = 'preloaded' THEN 2 ELSE 3 END, CASE WHEN id = ANY($${params.length + 1}) THEN 0 ELSE 1 END, created_at DESC`;
      params.push(activeUserIds);
    } else {
      query += " ORDER BY CASE WHEN status = 'pending' OR claim_status = 'pending' THEN 0 WHEN status = 'active' THEN 1 WHEN status = 'preloaded' THEN 2 ELSE 3 END, created_at DESC";
    }
    
    if (limit) {
      const offset = (page - 1) * limit;
      query += ` LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
      params.push(limit, offset);
    }
    
    const { rows } = await pool.query(query, params);
    const userIds = rows.map(r => r.id);
    const scheduledByUser = new Map<number, any[]>();
    if (userIds.length > 0) {
      try {
        const { rows: schedRows } = await pool.query(
          `SELECT id, user_id, effective_date, scope, selected_disciplines, new_category, new_discipline_categories, source_label
           FROM scheduled_category_updates
           WHERE status = 'pending' AND user_id = ANY($1)
           ORDER BY effective_date ASC, id ASC`,
          [userIds]
        );
        for (const sr of schedRows) {
          if (!scheduledByUser.has(sr.user_id)) scheduledByUser.set(sr.user_id, []);
          scheduledByUser.get(sr.user_id)!.push(sr);
        }
      } catch (_e) {
        // Ignore if table not yet ready
      }
    }

    const usersWithStatus = rows.map(user => ({
      ...maskUserContactsForResponse(user, req.user.id),
      is_logged_in: activeUsers.has(user.id) && (now - activeUsers.get(user.id)!) < 5 * 60 * 1000,
      scheduled_categories: scheduledByUser.get(user.id) || []
    }));
    
    if (limit) {
      res.json({ users: usersWithStatus, total, statusCounts, legacyMigration: legacyPreloadedMigrationState });
    } else {
      res.json(usersWithStatus);
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/users', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  const { 
    name, surname, email, password, role, category, qualification, society, shooter_code, avatar, birth_date, phone,
    is_international, is_cacciatore, is_amatore, nationality, international_id, original_club, email_verified,
    shotgun_brand, shotgun_model, cartridge_brand, cartridge_model, discipline_categories
  } = req.body;
  
  const effectiveIsCacciatore = !!is_cacciatore;
  const effectiveIsAmatore = !effectiveIsCacciatore && !!is_amatore;

  let finalShooterCode = shooter_code;
  let finalSociety = society ? society.toUpperCase().trim() : null;
  let finalCategory = category;
  let finalQualification = getAutoQualification(birth_date, qualification, name);
  let finalDisciplineCategories = discipline_categories || null;

  if (effectiveIsCacciatore) {
    if (!finalShooterCode || /^CT-/i.test(String(finalShooterCode).trim()) || /^AMA-/i.test(String(finalShooterCode).trim())) {
      const rand = Math.round(100000 + Math.random() * 900000);
      finalShooterCode = `CAC-${rand}`;
    } else {
      finalShooterCode = String(finalShooterCode).toUpperCase().trim();
    }
    if (!finalSociety) {
      finalSociety = 'CACCIATORI';
    }
    if (!finalCategory) {
      finalCategory = 'Cacciatore';
    }
    if (!finalQualification) {
      finalQualification = 'Cacciatori';
    }
    finalDisciplineCategories = null;
  } else if (effectiveIsAmatore) {
    if (!finalShooterCode || /^CT-/i.test(String(finalShooterCode).trim()) || /^CAC-/i.test(String(finalShooterCode).trim())) {
      const rand = Math.round(100000 + Math.random() * 900000);
      finalShooterCode = `AMA-${rand}`;
    } else {
      finalShooterCode = String(finalShooterCode).toUpperCase().trim();
    }
    if (!finalSociety) {
      finalSociety = 'AMATORI';
    }
    if (!finalCategory) {
      finalCategory = 'Amatore';
    }
    if (!finalQualification) {
      finalQualification = 'Amatori';
    }
    finalDisciplineCategories = null;
  } else if (finalShooterCode) {
    finalShooterCode = String(finalShooterCode).toUpperCase().trim();
  }

  const finalRole = req.user.role === 'admin' ? (role || 'user') : 'user';
  if (!['user', 'society', 'admin'].includes(finalRole)) {
    return res.status(400).json({ error: 'Ruolo non valido.' });
  }
  if (finalRole === 'admin' && !isSuperAdminUser(req.user)) {
    return res.status(403).json({ error: 'Solo il Super Admin può assegnare il ruolo Admin.' });
  }
  if ((finalRole === 'user' || finalRole === 'society') && !finalShooterCode) {
    return res.status(400).json({ error: 'Il campo codice tiratore/codice società è obbligatorio.' });
  }

  if (req.user.role === 'society') {
    if (role && role !== 'user') {
      return res.status(403).json({ error: 'Le società possono creare solo tiratori' });
    }
    if (!effectiveIsCacciatore && !effectiveIsAmatore) {
      return res.status(403).json({
        error: 'Le società possono aggiungere manualmente solo utenti Cacciatori o Amatori. Per i tiratori tesserati utilizza "Importa da FITAV".',
      });
    }
    finalSociety = req.user.society;
    finalDisciplineCategories = null;
    if (effectiveIsCacciatore) {
      finalCategory = 'Cacciatore';
      finalQualification = 'Cacciatori';
    } else {
      finalCategory = 'Amatore';
      finalQualification = 'Amatori';
    }
  }

  // Enforce unique shooter_code on creation if provided
  if (finalShooterCode) {
    try {
      const { rows: existingByCode } = await pool.query(
        "SELECT id FROM users WHERE LOWER(shooter_code) = LOWER($1)",
        [finalShooterCode]
      );
      if (existingByCode.length > 0) {
        return res.status(400).json({ error: 'Un utente con questo codice tiratore/società esiste già.' });
      }
    } catch {
      // Ignore database temporary check errors
    }
  }

  const rawEmail = String(email || '').trim().toLowerCase();
  const usePlaceholderEmail = isPlaceholderEmail(rawEmail);
  let finalEmail = rawEmail;

  if (usePlaceholderEmail) {
    const basePlaceholder = makeFitavPlaceholderEmail(finalShooterCode || `${name || 'tiratore'}_${surname || 'auto'}`);
    const [localPart, domainPart] = basePlaceholder.split('@');
    finalEmail = basePlaceholder;
    let suffix = 1;
    try {
      while (true) {
        const { rows: mailCheck } = await pool.query(
          "SELECT id FROM users WHERE LOWER(email) = LOWER($1)",
          [finalEmail]
        );
        if (mailCheck.length === 0) break;
        finalEmail = `${localPart}_${suffix++}@${domainPart}`;
      }
    } catch {
      // Proceed with generated placeholder
    }
  }

  const finalStatus = finalRole === 'user' && usePlaceholderEmail ? 'preloaded' : 'active';
  const finalEmailVerified = usePlaceholderEmail ? false : (req.user.role === 'admin' ? !!email_verified : false);
  const actualPassword = (req.user.role === 'admin' && password) ? password : crypto.randomBytes(10).toString('base64url');
  const hash = (finalStatus === 'preloaded')
    ? `!PRELOADED:${crypto.randomBytes(12).toString('hex')}`
    : bcrypt.hashSync(actualPassword, bcrypt.genSaltSync(10));

  const upperName = name ? name.toUpperCase().trim() : "";
  const upperSurname = surname ? surname.toUpperCase().trim() : "";
  const upperOriginalClub = original_club ? original_club.toUpperCase().trim() : null;

  try {
    const { rows } = await pool.query(
      "INSERT INTO users (name, surname, email, password, role, category, qualification, society, shooter_code, avatar, birth_date, phone, status, is_international, is_cacciatore, is_amatore, nationality, international_id, original_club, email_verified, shotgun_brand, shotgun_model, cartridge_brand, cartridge_model, discipline_categories) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $25, $16, $17, $18, $19, $20, $21, $22, $23, $24) RETURNING id",
      [
        upperName, upperSurname, finalEmail, hash, finalRole, finalCategory, finalQualification, finalSociety, finalShooterCode, avatar || null, birth_date || null, phone || null, finalStatus,
        !!is_international && !effectiveIsCacciatore && !effectiveIsAmatore, effectiveIsCacciatore, nationality || null, international_id || null, upperOriginalClub, finalEmailVerified,
        shotgun_brand || null, shotgun_model || null, cartridge_brand || null, cartridge_model || null, finalDisciplineCategories, effectiveIsAmatore
      ]
    );
    
    // Notify Admin about new user
    const newUserId = rows[0].id;
    const creatorNameObj = req.user.role === 'society' 
      ? { it: `la società ${req.user.society}`, en: `the society ${req.user.society}` }
      : { it: "l'amministratore", en: "the administrator" };

    sendPushNotification([], 
      { it: "Nuovo Utente Registrato", en: "New User Registered" },
      { 
        it: `È stato aggiunto un nuovo tiratore: ${upperName} ${upperSurname} da parte di ${creatorNameObj.it}.`,
        en: `A new shooter has been added: ${upperName} ${upperSurname} by ${creatorNameObj.en}.`
      }, 
      `/admin?tab=users`
    );

    res.json({ 
      id: newUserId, name: upperName, surname: upperSurname, email: finalEmail, role: finalRole, category: finalCategory, qualification: finalQualification, society: finalSociety, shooter_code: finalShooterCode, avatar, birth_date, phone, status: finalStatus,
      is_cacciatore: effectiveIsCacciatore, is_amatore: effectiveIsAmatore,
      shotgun_brand, shotgun_model, cartridge_brand, cartridge_model, discipline_categories: finalDisciplineCategories
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/users/import/validate', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  const { users } = req.body;
  if (!Array.isArray(users)) return res.status(400).json({ error: 'Formato dati non valido' });

  const client = await pool.connect();
  try {
    const validatedUsers = [];
    // Cache societies for faster lookup
    const { rows: societies } = await client.query("SELECT name, code FROM societies");
    const societyMap = new Map(societies.map(s => [s.code?.toLowerCase(), s.name]));

    for (const u of users) {
      if (!u.shooter_code) {
        validatedUsers.push({
          user: u,
          state: 'error',
          reason: 'Codice Tiratore mancante'
        });
        continue;
      }

      if (!u.email) {
        // Automatically generate standard email
        const cleanName = (u.name || 'user').toLowerCase().replace(/\s+/g, '').replace(/[\s']/g, '');
        const cleanSurname = (u.surname || 'surname').toLowerCase().replace(/\s+/g, '').replace(/[\s']/g, '');
        u.email = `${cleanName}.${cleanSurname}@gmail.com`;
      }

      try {
        let societyName = u.society;
        if (societyName) {
          const checkCode = societyMap.get(societyName.toString().trim().toLowerCase());
          if (checkCode) {
            societyName = checkCode;
          }
        }
        if (u.society_code) {
          const foundName = societyMap.get(u.society_code.toString().toLowerCase());
          if (foundName) societyName = foundName;
        }

        if (req.user.role === 'society') {
          societyName = req.user.society;
        }

        const finalQual = getAutoQualification(u.birth_date, u.qualification, u.name);

        // Cerchiamo corrispondenza per email nel database dei nostri utenti
        const { rows: matchesByEmail } = await client.query("SELECT * FROM users WHERE email = $1", [u.email]);
        
        // Cerchiamo corrispondenza per codice tiratore (se presente nell'import)
        let matchesByCode: any[] = [];
        if (u.shooter_code) {
          const { rows } = await client.query("SELECT * FROM users WHERE shooter_code = $1", [u.shooter_code]);
          matchesByCode = rows;
        }

        // 1. Stesso codice tiratore -> Identità certa, è lo stesso utente.
        if (matchesByCode.length > 0) {
          const existing = matchesByCode[0];
          const needsLadyUpgrade = (finalQual === 'LAD' && existing.qualification !== 'LAD');
          const msg = needsLadyUpgrade 
            ? `Tiratore esistente (${u.shooter_code}). Profilo salvaguardato, verrà aggiornata solo la qualifica Lady.`
            : `Tiratore esistente (${u.shooter_code}). Profilo salvaguardato (nessuna modifica).`;
          validatedUsers.push({
            user: {
              ...existing,
              qualification: needsLadyUpgrade ? 'LAD' : existing.qualification
            },
            existing: { 
              id: existing.id, 
              name: existing.name, 
              surname: existing.surname, 
              email: existing.email, 
              role: existing.role,
              category: existing.category,
              qualification: existing.qualification,
              society: existing.society,
              shooter_code: existing.shooter_code, 
              birth_date: existing.birth_date, 
              phone: existing.phone 
            },
            state: 'update',
            method: 'code',
            message: msg
          });
        }
        // 2. Stessa email ma codice tiratore assente o diverso -> Conflitto di omonimia potenziale!
        else if (matchesByEmail.length > 0) {
          const existing = matchesByEmail[0];
          
          if (existing.shooter_code && u.shooter_code && existing.shooter_code !== u.shooter_code) {
            // Entrambi hanno codice tiratore ed essi DIFFERISCONO. Omonimia certa!
            validatedUsers.push({
              user: { ...u, society: societyName, qualification: finalQual },
              existing: { 
                id: existing.id, 
                name: existing.name, 
                surname: existing.surname, 
                email: existing.email, 
                role: existing.role,
                category: existing.category,
                qualification: existing.qualification,
                society: existing.society,
                shooter_code: existing.shooter_code, 
                birth_date: existing.birth_date, 
                phone: existing.phone 
              },
              state: 'conflict_omonimia',
              method: 'email',
              message: `Conflitto: l'email '${u.email}' appartiene a ${existing.name} ${existing.surname} (Codice: ${existing.shooter_code}), ma il tiratore caricato ha codice differente (${u.shooter_code}).`
            });
          } else {
            // Uno o entrambi non hanno codice tiratore. Potrebbero essere omonimi o la stessa persona.
            // Consentiamo la scelta interattiva per sicurezza.
            validatedUsers.push({
              user: { ...u, society: societyName, qualification: finalQual },
              existing: { 
                id: existing.id, 
                name: existing.name, 
                surname: existing.surname, 
                email: existing.email, 
                role: existing.role,
                category: existing.category,
                qualification: existing.qualification,
                society: existing.society,
                shooter_code: existing.shooter_code, 
                birth_date: existing.birth_date, 
                phone: existing.phone 
              },
              state: 'conflict_omonimia',
              method: 'email',
              message: `L'email '${u.email}' è già presente nel server (associata a ${existing.name} ${existing.surname}). Confermi l'aggiornamento o vuoi registrare un nuovo account diverso?`
            });
          }
        }
        // 3. Nuovo utente
        else {
          validatedUsers.push({
            user: { ...u, society: societyName, qualification: finalQual },
            state: 'create',
            message: 'Nuovo utente'
          });
        }

      } catch (err: any) {
        validatedUsers.push({
          user: u,
          state: 'error',
          reason: err.message
        });
      }
    }

    res.json(validatedUsers);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

const STANDARD_DISCIPLINE_KEYS = ['FO', 'FU', 'TR1', 'CK', 'SP', 'DT', 'EL', 'SK', 'SK_ISSF', 'TC', 'PC', 'ES'];

const toDisciplineStorageKeyBackend = (disc: any): string => {
  const norm = normalizeDisciplineBackend(disc);
  if (!norm) return '';
  if (norm === 'SK ISSF' || norm === 'SK_ISSF') return 'SK_ISSF';
  if (norm === 'Allenamento') return '';
  return norm.toUpperCase();
};

const normalizeOptionalCategoryBackend = (catStr: any): string | null => {
  if (catStr === null || catStr === undefined) return null;
  const raw = String(catStr).trim();
  if (!raw) return null;
  const upper = raw.toUpperCase().replace(/\s+/g, ' ');
  if (upper === 'CACCIATORE' || upper === 'CACC' || upper === 'CA' || upper.startsWith('CACC')) return 'Cacciatore';
  if (upper === 'ECCELLENZA' || upper === 'ECC' || upper === 'ECC.' || upper === 'E') return 'E';
  if (upper.includes('PRIMA') || /^(1|1\^|1\*|1ª|1ᵃ|1A|1°|1º|I)\.?$/i.test(upper)) return '1*';
  if (upper.includes('SECONDA') || /^(2|2\^|2\*|2ª|2ᵃ|2A|2°|2º|II)\.?$/i.test(upper)) return '2*';
  if (upper.includes('TERZA') || /^(3|3\^|3\*|3ª|3ᵃ|3A|3°|3º|III)\.?$/i.test(upper)) return '3*';
  return null;
};

const parseDisciplineCategoriesMapBackend = (raw: string | null | undefined): Map<string, string> => {
  const map = new Map<string, string>();
  if (!raw) return map;
  // Normalize "SK ISSF:" with space before splitting on whitespace
  const cleaned = String(raw).trim().replace(/SK\s+ISSF\s*:/gi, 'SK_ISSF:');
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  for (const token of tokens) {
    const colonIdx = token.indexOf(':');
    if (colonIdx === -1) continue;
    const rawDisc = token.slice(0, colonIdx).trim();
    const rawCat = token.slice(colonIdx + 1).trim();
    const key = toDisciplineStorageKeyBackend(rawDisc);
    const cat = normalizeOptionalCategoryBackend(rawCat);
    if (key && cat) {
      map.set(key, cat);
    }
  }
  return map;
};

const serializeDisciplineCategoriesMapBackend = (map: Map<string, string>): string => {
  const orderIndex = (k: string) => {
    const idx = STANDARD_DISCIPLINE_KEYS.indexOf(k);
    return idx === -1 ? 999 : idx;
  };
  return Array.from(map.entries())
    .sort((a, b) => {
      const diff = orderIndex(a[0]) - orderIndex(b[0]);
      return diff !== 0 ? diff : a[0].localeCompare(b[0]);
    })
    .map(([k, v]) => `${k}:${v}`)
    .join(' ');
};

const getRomeTodayDateStr = (): string => {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date());
};

const buildUpdatedCategoriesMapBackend = (
  existingDcStr: string | null | undefined,
  existingMainCategory: string | null | undefined,
  itemCategory: string | null | undefined,
  itemDcStr: string | null | undefined,
  effectiveScope: 'all' | 'specific',
  targetStorageKeys: string[]
): { disciplineCategories: string; mainCategory: string | null } => {
  const map = parseDisciplineCategoriesMapBackend(existingDcStr);
  const rowMap = parseDisciplineCategoriesMapBackend(itemDcStr);
  const singleCat = normalizeOptionalCategoryBackend(itemCategory);

  if (effectiveScope === 'all') {
    if (singleCat) {
      for (const key of STANDARD_DISCIPLINE_KEYS) {
        map.set(key, singleCat);
      }
      for (const existingKey of Array.from(map.keys())) {
        map.set(existingKey, singleCat);
      }
    }
    for (const [k, v] of rowMap.entries()) {
      map.set(k, v);
    }
  } else {
    for (const key of targetStorageKeys) {
      let catForKey = rowMap.get(key) || null;
      if (!catForKey && key === 'SK_ISSF') {
        catForKey = rowMap.get('SK') || null;
      }
      if (!catForKey && key === 'TR1') {
        catForKey = rowMap.get('TA') || null;
      }
      if (!catForKey) {
        catForKey = singleCat;
      }
      if (catForKey) {
        map.set(key, catForKey);
      }
    }
  }

  const serialized = serializeDisciplineCategoriesMapBackend(map);
  let mainCat = existingMainCategory || null;
  if (effectiveScope === 'all') {
    mainCat = singleCat || rowMap.get('FO') || rowMap.get('PC') || Array.from(rowMap.values())[0] || mainCat;
  } else if (!mainCat) {
    mainCat = singleCat || (targetStorageKeys[0] ? map.get(targetStorageKeys[0]) || null : null);
  }

  return { disciplineCategories: serialized, mainCategory: mainCat };
};

let isApplyingScheduledCategories = false;
const applyDueScheduledCategoryUpdates = async () => {
  if (isApplyingScheduledCategories) return;
  isApplyingScheduledCategories = true;
  const todayRome = getRomeTodayDateStr();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const { rows: dueRows } = await client.query(
      `SELECT * FROM scheduled_category_updates
       WHERE status = 'pending' AND effective_date <= $1
       ORDER BY effective_date ASC, id ASC
       FOR UPDATE`,
      [todayRome]
    );

    if (dueRows.length === 0) {
      await client.query('COMMIT');
      return;
    }

    let appliedCount = 0;
    for (const sched of dueRows) {
      const { rows: userRows } = await client.query(
        'SELECT id, category, discipline_categories FROM users WHERE id = $1 FOR UPDATE',
        [sched.user_id]
      );

      if (userRows.length === 0) {
        await client.query("UPDATE scheduled_category_updates SET status = 'cancelled' WHERE id = $1", [sched.id]);
        continue;
      }

      const u = userRows[0];
      let targetKeys: string[] = STANDARD_DISCIPLINE_KEYS;
      if (sched.scope === 'specific' && sched.selected_disciplines) {
        try {
          const parsed = JSON.parse(sched.selected_disciplines);
          if (Array.isArray(parsed)) {
            targetKeys = parsed.map((d: any) => toDisciplineStorageKeyBackend(d)).filter(Boolean);
          }
        } catch {
          targetKeys = String(sched.selected_disciplines)
            .split(',')
            .map((d) => toDisciplineStorageKeyBackend(d))
            .filter(Boolean);
        }
      }

      const { disciplineCategories, mainCategory } = buildUpdatedCategoriesMapBackend(
        u.discipline_categories,
        u.category,
        sched.new_category,
        sched.new_discipline_categories,
        sched.scope === 'specific' ? 'specific' : 'all',
        targetKeys
      );

      await client.query(
        'UPDATE users SET discipline_categories = $1, category = $2 WHERE id = $3',
        [disciplineCategories || null, mainCategory, u.id]
      );

      await client.query(
        `UPDATE scheduled_category_updates
         SET status = 'applied',
             previous_category = $1,
             previous_discipline_categories = $2,
             applied_at = NOW()
         WHERE id = $3`,
        [u.category || null, u.discipline_categories || null, sched.id]
      );
      appliedCount++;
    }

    await client.query('COMMIT');
    if (appliedCount > 0) {
      console.log(`✅ Activated ${appliedCount} scheduled category update(s) effective <= ${todayRome}`);
    }
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Error applying scheduled category updates:', err);
  } finally {
    client.release();
    isApplyingScheduledCategories = false;
  }
};

const resolveHistoricalUserCategory = async (
  userId: number,
  _currentCategory: string | null,
  currentDisciplineCategories: string | null,
  discipline: string | null | undefined,
  compDateStr: string | null | undefined
): Promise<string | null> => {
  let effectiveDiscCats = currentDisciplineCategories || null;

  const cleanDate = compDateStr ? String(compDateStr).split('T')[0].trim() : '';
  if (cleanDate && /^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    try {
      const { rows } = await pool.query(
        `SELECT previous_discipline_categories
         FROM scheduled_category_updates
         WHERE user_id = $1 AND status = 'applied' AND effective_date > $2
         ORDER BY effective_date ASC, id ASC
         LIMIT 1`,
        [userId, cleanDate]
      );
      if (rows.length > 0) {
        effectiveDiscCats = rows[0].previous_discipline_categories ?? effectiveDiscCats;
      }
    } catch {
      // ignore if lookup fails
    }
  }

  if (effectiveDiscCats) {
    const discCat = getCategoryForDisciplineBackend(effectiveDiscCats, discipline);
    if (discCat) {
      return normalizeCategoryBackend(discCat);
    }
  }
  return 'N/D';
};

app.post('/api/admin/users/parse-categories-pdf', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  const { pdfBase64 } = req.body;
  if (!pdfBase64) {
    return res.status(400).json({ error: 'Dati PDF base64 mancanti' });
  }

  try {
    const response = await callGeminiWithRetry(async (ai) => {
      const pdfPart = {
        inlineData: {
          mimeType: 'application/pdf',
          data: pdfBase64,
        },
      };

      const textPart = {
        text: `Sei un sistema esperto nell'estrazione di dati strutturati da PDF ufficiali FITAV (Federazione Italiana Tiro a Volo), come ad esempio "ELENCO PASSAGGI DI CATEGORIA".

Analizza tutte le pagine del PDF ed estrai:
1. "title": il titolo principale del documento (es. "ELENCO PASSAGGI DI CATEGORIA COMPAK SPORTING 2027").
2. "detectedDiscipline": il nome o sigla della disciplina citata nel titolo/intestazione (es. "COMPAK SPORTING", "FOSSA OLIMPICA", "FOSSA UNIVERSALE", "TRAP 1", "SPORTING", "SKEET", "SKEET ISSF", "DOUBLE TRAP", "ELICA", "TIRO COMBINATO"). Se non presente o multi-disciplina generica, restituisci stringa vuota "".
3. "shooters": l'elenco completo di TUTTI i tiratori presenti nella tabella del PDF, senza tralasciare alcuna riga o pagina.
   Per ogni riga estrai:
   - "shooter_code": il codice tiratore nella colonna CODICE TIRATORE (es. "BSM64RA01"), senza spazi extra.
   - "surname": il cognome estratto dalla colonna TIRATORE (es. da "BATTISTINI STEFANO" -> "BATTISTINI", da "DE CAROLIS EMILIANO" -> "DE CAROLIS").
   - "name": il nome estratto dalla colonna TIRATORE (es. da "BATTISTINI STEFANO" -> "STEFANO", da "ALBULESCU EMANUELA LOREDANA VIOLETA" -> "EMANUELA LOREDANA VIOLETA").
   - "category": la categoria nella colonna CATEGORIA esattamente come appare o normalizzata ("E", "1ª", "2ª", "3ª", ecc.).

Restituisci esclusivamente JSON valido conforme allo schema richiesto.`
      };

      return await ai.models.generateContent({
        model: 'gemini-3.5-flash',
        contents: [textPart, pdfPart],
        config: {
          maxOutputTokens: 65536,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              detectedDiscipline: { type: Type.STRING },
              shooters: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    shooter_code: { type: Type.STRING },
                    surname: { type: Type.STRING },
                    name: { type: Type.STRING },
                    category: { type: Type.STRING },
                  },
                  required: ['shooter_code', 'surname', 'name', 'category'],
                },
              },
            },
            required: ['title', 'detectedDiscipline', 'shooters'],
          },
        },
      });
    });

    const parsedText = response.text || '{"title":"","detectedDiscipline":"","shooters":[]}';
    const parsed = JSON.parse(parsedText);
    const normalizedDiscipline = parsed.detectedDiscipline
      ? normalizeDisciplineBackend(parsed.detectedDiscipline)
      : '';
    const validDiscipline = STANDARD_DISCIPLINE_KEYS.includes(toDisciplineStorageKeyBackend(normalizedDiscipline))
      ? (normalizedDiscipline === 'SK_ISSF' ? 'SK ISSF' : normalizedDiscipline)
      : '';

    const titleStr = String(parsed.title || '').trim();
    const currentYear = parseInt(getRomeTodayDateStr().slice(0, 4), 10);
    const yearMatch = titleStr.match(/\b(20\d{2})\b/);
    const detectedYear = yearMatch ? parseInt(yearMatch[1], 10) : null;
    const suggestedEffectiveDate =
      detectedYear && detectedYear > currentYear ? `${detectedYear}-01-01` : null;

    const seenPdfCodes = new Set<string>();
    const rows = Array.isArray(parsed.shooters)
      ? parsed.shooters
          .map((s: any) => ({
            shooter_code: String(s.shooter_code || '').trim().toUpperCase(),
            surname: String(s.surname || '').trim().toUpperCase(),
            name: String(s.name || '').trim().toUpperCase(),
            category: normalizeOptionalCategoryBackend(s.category) || String(s.category || '').trim().toUpperCase(),
          }))
          .filter((s: any) => {
            if (!s.shooter_code || seenPdfCodes.has(s.shooter_code)) return false;
            seenPdfCodes.add(s.shooter_code);
            return true;
          })
      : [];

    res.json({
      title: titleStr,
      detectedDiscipline: validDiscipline,
      suggestedEffectiveDate,
      rows,
    });
  } catch (err: any) {
    console.error('Category PDF parsing error:', err);
    res.status(500).json({ error: `Errore durante l'elaborazione del PDF con Gemini: ${err.message}` });
  }
});

app.post('/api/admin/users/update-categories/validate', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  const { rows } = req.body;
  if (!Array.isArray(rows)) {
    return res.status(400).json({ error: 'Formato dati non valido' });
  }

  const client = await pool.connect();
  try {
    const { rows: dbUsers } = await client.query(
      'SELECT id, name, surname, email, role, category, qualification, society, shooter_code, discipline_categories, is_cacciatore FROM users'
    );
    const { rows: societies } = await client.query('SELECT name, code FROM societies');
    const societyMap = new Map(societies.map((s) => [s.code?.toLowerCase(), s.name]));

    const userByCode = new Map<string, any>();
    const usedEmails = new Set<string>();
    for (const u of dbUsers) {
      if (u.shooter_code) {
        userByCode.set(String(u.shooter_code).trim().toLowerCase(), u);
      }
      if (u.email) {
        usedEmails.add(String(u.email).trim().toLowerCase());
      }
    }

    const validatedItems = rows.map((row: any, idx: number) => {
      const shooterCode = String(row.shooter_code || '').trim().toUpperCase();
      let upperName = String(row.name || '').trim().toUpperCase();
      let upperSurname = String(row.surname || '').trim().toUpperCase();

      if ((!upperName || !upperSurname) && row.tiratore) {
        const parts = String(row.tiratore).trim().toUpperCase().split(/\s+/);
        if (parts.length >= 2) {
          upperSurname = upperSurname || parts[0];
          upperName = upperName || parts.slice(1).join(' ');
        } else if (parts.length === 1) {
          upperSurname = upperSurname || parts[0];
        }
      }

      const normalizedCategory = normalizeOptionalCategoryBackend(row.category);
      const parsedMap = parseDisciplineCategoriesMapBackend(row.discipline_categories);
      const parsedDisciplineCategories = serializeDisciplineCategoriesMapBackend(parsedMap);

      let societyName = row.society ? String(row.society).trim().toUpperCase() : '';
      if (societyName) {
        const mappedSoc = societyMap.get(societyName.toLowerCase());
        if (mappedSoc) societyName = mappedSoc;
      }
      if (req.user.role === 'society') {
        societyName = req.user.society || societyName;
      }

      if (!shooterCode) {
        return {
          index: idx,
          status: 'invalid',
          reason: 'Codice Tiratore mancante',
          action: 'ignore',
          row: {
            shooter_code: '',
            name: upperName,
            surname: upperSurname,
            category: normalizedCategory || '',
            discipline_categories: parsedDisciplineCategories,
            society: societyName,
            qualification: row.qualification || '',
            email: row.email || '',
          },
        };
      }

      if (!normalizedCategory && parsedMap.size === 0) {
        return {
          index: idx,
          status: 'invalid',
          reason: `Categoria non valida o mancante (${row.category || 'vuota'})`,
          action: 'ignore',
          row: {
            shooter_code: shooterCode,
            name: upperName,
            surname: upperSurname,
            category: String(row.category || '').trim(),
            discipline_categories: '',
            society: societyName,
            qualification: row.qualification || '',
            email: row.email || '',
          },
        };
      }

      const existing = userByCode.get(shooterCode.toLowerCase());
      if (existing) {
        const unauthorized =
          req.user.role === 'society' &&
          (existing.role === 'admin' || existing.society !== req.user.society);

        return {
          index: idx,
          status: unauthorized ? 'unauthorized' : 'found',
          reason: unauthorized ? 'Tiratore appartenente ad altra società' : undefined,
          action: unauthorized ? 'ignore' : 'update',
          existing: {
            id: existing.id,
            name: existing.name,
            surname: existing.surname,
            email: existing.email,
            role: existing.role,
            category: existing.category,
            qualification: existing.qualification,
            society: existing.society,
            shooter_code: existing.shooter_code,
            discipline_categories: existing.discipline_categories,
            is_cacciatore: existing.is_cacciatore,
          },
          row: {
            shooter_code: shooterCode,
            name: upperName || existing.name,
            surname: upperSurname || existing.surname,
            category: normalizedCategory || '',
            discipline_categories: parsedDisciplineCategories,
            society: societyName || existing.society || '',
            qualification: row.qualification || existing.qualification || '',
            email: existing.email || '',
          },
        };
      }

      // Missing shooter: generate unique suggested email and auto qualification
      const cleanName = (upperName || 'tiratore').toLowerCase().replace(/[^a-z0-9]/g, '') || 'tiratore';
      const cleanSurname = (upperSurname || shooterCode.toLowerCase()).toLowerCase().replace(/[^a-z0-9]/g, '') || 'fitav';
      let suggestedEmail = row.email ? String(row.email).trim().toLowerCase() : `${cleanName}.${cleanSurname}@gmail.com`;
      if (!suggestedEmail.includes('@')) {
        suggestedEmail = `${cleanName}.${cleanSurname}@gmail.com`;
      }
      let emailAttempt = suggestedEmail;
      let suffix = 1;
      const [localPart, domainPart] = suggestedEmail.split('@');
      while (usedEmails.has(emailAttempt)) {
        emailAttempt = `${localPart}${suffix++}@${domainPart || 'gmail.com'}`;
      }
      usedEmails.add(emailAttempt);

      const autoQual = getAutoQualification(null, row.qualification || null, upperName) || '';

      return {
        index: idx,
        status: 'missing',
        action: 'ignore',
        row: {
          shooter_code: shooterCode,
          name: upperName,
          surname: upperSurname,
          category: normalizedCategory || '',
          discipline_categories: parsedDisciplineCategories,
          society: societyName,
          qualification: autoQual,
          email: emailAttempt,
        },
      };
    });

    res.json({ items: validatedItems });
  } catch (err: any) {
    console.error('Error validating category updates:', err);
    res.status(500).json({ error: 'Errore durante la validazione dei tiratori' });
  } finally {
    client.release();
  }
});

app.post('/api/admin/users/update-categories', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  const { users, items, scope, selectedDisciplines, effectiveDate, sourceLabel } = req.body;

  // Backward-compatible legacy payload fallback
  if (Array.isArray(users) && !Array.isArray(items)) {
    const results = { updated: 0, scheduled: 0, created: 0, skipped: 0, errors: 0, missing: 0 };
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const u of users) {
        const code = String(u.shooter_code || '').trim();
        if (!code) {
          results.errors++;
          continue;
        }
        const { rows } = await client.query(
          'SELECT id, role, society FROM users WHERE LOWER(TRIM(shooter_code)) = LOWER($1)',
          [code]
        );
        if (rows.length === 0) {
          results.missing++;
          continue;
        }
        if (req.user.role === 'society' && (rows[0].role === 'admin' || rows[0].society !== req.user.society)) {
          results.errors++;
          continue;
        }
        await client.query('UPDATE users SET discipline_categories = $1 WHERE id = $2', [
          u.discipline_categories || null,
          rows[0].id,
        ]);
        results.updated++;
      }
      await client.query('COMMIT');
      return res.json(results);
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('Error updating categories:', err);
      return res.status(500).json({ error: 'Failed to update categories' });
    } finally {
      client.release();
    }
  }

  if (!Array.isArray(items)) {
    return res.status(400).json({ error: 'Formato dati non valido' });
  }

  const effectiveScope: 'all' | 'specific' = scope === 'specific' ? 'specific' : 'all';
  const targetStorageKeys =
    effectiveScope === 'specific'
      ? Array.from(
          new Set(
            (Array.isArray(selectedDisciplines) ? selectedDisciplines : [])
              .map((d: any) => toDisciplineStorageKeyBackend(d))
              .filter(Boolean)
          )
        )
      : STANDARD_DISCIPLINE_KEYS;

  if (effectiveScope === 'specific' && targetStorageKeys.length === 0) {
    return res.status(400).json({ error: 'Seleziona almeno una disciplina da aggiornare' });
  }

  const cleanEffectiveDate = effectiveDate ? String(effectiveDate).trim() : '';
  const todayRome = getRomeTodayDateStr();
  const isScheduledFuture =
    Boolean(cleanEffectiveDate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(cleanEffectiveDate) &&
    cleanEffectiveDate > todayRome;

  const results = {
    updated: 0,
    scheduled: 0,
    created: 0,
    skipped: 0,
    errors: 0,
    missing: 0,
    effectiveDate: isScheduledFuture ? cleanEffectiveDate : null,
  };
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const { rows: societies } = await client.query('SELECT name, code FROM societies');
    const societyMap = new Map(societies.map((s) => [s.code?.toLowerCase(), s.name]));
    const selectedDisciplinesJson = JSON.stringify(targetStorageKeys);
    const seenScheduledKeys = new Set<string>();

    const insertScheduledIfNotExists = async (
      userId: number,
      rawCategory: any,
      rawDisciplineCategories: any
    ): Promise<boolean> => {
      const normCat = normalizeOptionalCategoryBackend(rawCategory);
      const discCats = rawDisciplineCategories || null;
      const dedupeKey = `${userId}|${cleanEffectiveDate}|${effectiveScope}|${selectedDisciplinesJson}|${normCat || ''}|${discCats || ''}`;
      if (seenScheduledKeys.has(dedupeKey)) return false;

      const { rows: existingPending } = await client.query(
        `SELECT id FROM scheduled_category_updates
         WHERE user_id = $1
           AND status = 'pending'
           AND effective_date = $2
           AND scope = $3
           AND COALESCE(selected_disciplines, '') = COALESCE($4, '')
           AND COALESCE(new_category, '') = COALESCE($5, '')
           AND COALESCE(new_discipline_categories, '') = COALESCE($6, '')
         LIMIT 1`,
        [userId, cleanEffectiveDate, effectiveScope, selectedDisciplinesJson, normCat, discCats]
      );
      if (existingPending.length > 0) {
        seenScheduledKeys.add(dedupeKey);
        return false;
      }

      await client.query(
        `INSERT INTO scheduled_category_updates
           (user_id, effective_date, scope, selected_disciplines, new_category, new_discipline_categories, source_label, status, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', $8)`,
        [
          userId,
          cleanEffectiveDate,
          effectiveScope,
          selectedDisciplinesJson,
          normCat,
          discCats,
          sourceLabel || null,
          req.user.id,
        ]
      );
      seenScheduledKeys.add(dedupeKey);
      return true;
    };

    for (const item of items) {
      const action = item?.action || 'ignore';
      const shooterCode = String(item?.shooter_code || '').trim().toUpperCase();

      if (action === 'ignore') {
        if (item?.status === 'missing') results.missing++;
        else results.skipped++;
        continue;
      }

      if (!shooterCode) {
        results.errors++;
        continue;
      }

      if (action === 'update') {
        let existingRow: any = null;
        if (item.existingUserId) {
          const { rows } = await client.query(
            'SELECT id, role, society, category, discipline_categories FROM users WHERE id = $1',
            [item.existingUserId]
          );
          if (rows.length > 0) existingRow = rows[0];
        }
        if (!existingRow) {
          const { rows } = await client.query(
            'SELECT id, role, society, category, discipline_categories FROM users WHERE LOWER(TRIM(shooter_code)) = LOWER($1)',
            [shooterCode]
          );
          if (rows.length > 0) existingRow = rows[0];
        }

        if (!existingRow) {
          results.missing++;
          continue;
        }

        if (req.user.role === 'society' && (existingRow.role === 'admin' || existingRow.society !== req.user.society)) {
          results.errors++;
          continue;
        }

        if (isScheduledFuture) {
          const inserted = await insertScheduledIfNotExists(
            existingRow.id,
            item.category,
            item.discipline_categories
          );
          if (inserted) results.scheduled++;
          else results.skipped++;
        } else {
          const { disciplineCategories, mainCategory } = buildUpdatedCategoriesMapBackend(
            existingRow.discipline_categories,
            existingRow.category,
            item.category,
            item.discipline_categories,
            effectiveScope,
            targetStorageKeys
          );

          await client.query(
            'UPDATE users SET discipline_categories = $1, category = $2 WHERE id = $3',
            [disciplineCategories || null, mainCategory, existingRow.id]
          );
          results.updated++;
        }
      } else if (action === 'create') {
        const { rows: dupCode } = await client.query(
          'SELECT id, role, society, category, discipline_categories FROM users WHERE LOWER(TRIM(shooter_code)) = LOWER($1)',
          [shooterCode]
        );
        if (dupCode.length > 0) {
          const existingRow = dupCode[0];
          if (isScheduledFuture) {
            const inserted = await insertScheduledIfNotExists(
              existingRow.id,
              item.category,
              item.discipline_categories
            );
            if (inserted) results.scheduled++;
            else results.skipped++;
          } else {
            const { disciplineCategories, mainCategory } = buildUpdatedCategoriesMapBackend(
              existingRow.discipline_categories,
              existingRow.category,
              item.category,
              item.discipline_categories,
              effectiveScope,
              targetStorageKeys
            );
            await client.query(
              'UPDATE users SET discipline_categories = $1, category = $2 WHERE id = $3',
              [disciplineCategories || null, mainCategory, existingRow.id]
            );
            results.updated++;
          }
          continue;
        }

        const upperName = String(item.name || '').trim().toUpperCase() || 'TIRATORE';
        const upperSurname = String(item.surname || '').trim().toUpperCase() || shooterCode;

        let societyName = item.society ? String(item.society).trim().toUpperCase() : '';
        if (societyName) {
          const found = societyMap.get(societyName.toLowerCase());
          if (found) societyName = found;
        }
        if (req.user.role === 'society') {
          societyName = req.user.society || societyName;
        }

        const cleanName = upperName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'tiratore';
        const cleanSurname = upperSurname.toLowerCase().replace(/[^a-z0-9]/g, '') || 'fitav';
        let email = String(item.email || '').trim().toLowerCase();
        if (!email || !email.includes('@')) {
          email = `${cleanName}.${cleanSurname}@gmail.com`;
        }
        const [localPart, domainPart] = email.split('@');
        let emailAttempt = email;
        let emailSuffix = 1;
        while (true) {
          const { rows: emailCheck } = await client.query(
            'SELECT id FROM users WHERE LOWER(email) = LOWER($1)',
            [emailAttempt]
          );
          if (emailCheck.length === 0) break;
          emailAttempt = `${localPart}${emailSuffix++}@${domainPart || 'gmail.com'}`;
        }

        const { disciplineCategories, mainCategory } = buildUpdatedCategoriesMapBackend(
          '',
          null,
          item.category,
          item.discipline_categories,
          'all',
          STANDARD_DISCIPLINE_KEYS
        );
        const finalCategory = mainCategory || normalizeOptionalCategoryBackend(item.category) || '2*';
        const finalQualification = item.qualification
          ? String(item.qualification).trim().toUpperCase()
          : getAutoQualification(null, null, upperName);

        const salt = bcrypt.genSaltSync(10);
        const hash = bcrypt.hashSync(shooterCode, salt);

        await client.query(
          "INSERT INTO users (name, surname, email, password, role, category, qualification, society, shooter_code, status, discipline_categories) VALUES ($1, $2, $3, $4, 'user', $5, $6, $7, $8, 'active', $9)",
          [
            upperName,
            upperSurname,
            emailAttempt,
            hash,
            finalCategory,
            finalQualification || null,
            societyName || null,
            shooterCode,
            disciplineCategories || null,
          ]
        );
        results.created++;
      }
    }

    await client.query('COMMIT');
    res.json(results);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error updating categories:', err);
    res.status(500).json({ error: 'Failed to update categories' });
  } finally {
    client.release();
  }
});

app.get('/api/admin/users/scheduled-categories', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  try {
    let query = `
      SELECT s.id, s.user_id, s.effective_date, s.scope, s.selected_disciplines, s.new_category,
             s.new_discipline_categories, s.source_label, s.status, s.created_at, s.applied_at,
             u.name, u.surname, u.shooter_code, u.society, u.category AS current_category, u.discipline_categories AS current_discipline_categories
      FROM scheduled_category_updates s
      JOIN users u ON s.user_id = u.id
      WHERE s.status = 'pending'
    `;
    const params: any[] = [];
    if (req.user.role === 'society') {
      params.push(req.user.society);
      query += ` AND u.society = $1`;
    }
    query += ` ORDER BY s.effective_date ASC, u.surname ASC, u.name ASC, s.id ASC`;
    const { rows } = await pool.query(query, params);
    res.json(rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/admin/users/scheduled-categories/:id', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ error: 'ID non valido' });
    const { rows } = await pool.query(
      `SELECT s.id, u.society FROM scheduled_category_updates s JOIN users u ON s.user_id = u.id WHERE s.id = $1 AND s.status = 'pending'`,
      [id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Aggiornamento programmato non trovato' });
    if (req.user.role === 'society' && rows[0].society !== req.user.society) {
      return res.status(403).json({ error: 'Non autorizzato' });
    }
    await pool.query("UPDATE scheduled_category_updates SET status = 'cancelled' WHERE id = $1", [id]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/admin/users/scheduled-categories', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  try {
    if (req.user.role === 'society') {
      await pool.query(
        `UPDATE scheduled_category_updates s
         SET status = 'cancelled'
         FROM users u
         WHERE s.user_id = u.id AND s.status = 'pending' AND u.society = $1`,
        [req.user.society]
      );
    } else {
      await pool.query("UPDATE scheduled_category_updates SET status = 'cancelled' WHERE status = 'pending'");
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

const stripSocietyPrefixesBackend = (raw: string): string => {
  return String(raw || '')
    .toUpperCase()
    .replace(/[.'’]/g, ' ')
    .replace(/\b(A\s*S\s*D|S\s*S\s*D|S\s*R\s*L|T\s*A\s*V|TIRO\s+A\s+VOLO|TIRO\s+VOLO|ASSOCIAZIONE\s+SPORTIVA\s+DILETTANTISTICA|SOCIETA)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const matchSocietyNameBackend = (
  rawSociety: string | null | undefined,
  societiesList: Array<{ name: string; code?: string | null }>
): { matchedName: string | null; rawName: string } => {
  const cleanRaw = String(rawSociety || '').trim().toUpperCase();
  if (!cleanRaw) return { matchedName: null, rawName: '' };

  for (const s of societiesList) {
    if (s.code && s.code.trim().toUpperCase() === cleanRaw) {
      return { matchedName: s.name, rawName: cleanRaw };
    }
    if (s.name && s.name.trim().toUpperCase() === cleanRaw) {
      return { matchedName: s.name, rawName: cleanRaw };
    }
  }

  const strippedInput = stripSocietyPrefixesBackend(cleanRaw);
  if (strippedInput.length >= 3) {
    for (const s of societiesList) {
      const strippedDb = stripSocietyPrefixesBackend(s.name || '');
      if (strippedDb && strippedDb === strippedInput) {
        return { matchedName: s.name, rawName: cleanRaw };
      }
    }
    const candidates = societiesList.filter((s) => {
      const strippedDb = stripSocietyPrefixesBackend(s.name || '');
      if (!strippedDb || strippedDb.length < 4) return false;
      return strippedDb.includes(strippedInput) || strippedInput.includes(strippedDb);
    });
    if (candidates.length === 1) {
      return { matchedName: candidates[0].name, rawName: cleanRaw };
    }
  }

  return { matchedName: null, rawName: cleanRaw };
};

const normalizeBirthDateFitavBackend = (raw: string | Date | null | undefined): string => {
  if (!raw) return '';
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  const isoPrefix = s.match(/^(\d{4}-\d{2}-\d{2})(?:[T\s].*)?$/);
  if (isoPrefix) return isoPrefix[1];
  const itMatch = s.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
  if (itMatch) {
    const dd = itMatch[1].padStart(2, '0');
    const mm = itMatch[2].padStart(2, '0');
    const yyyy = itMatch[3];
    return `${yyyy}-${mm}-${dd}`;
  }
  return '';
};

interface FitavShooterEntry {
  fitavId: number | null;
  societyCode: string;
  year: string;
  shooterCode: string;
  regionalCode: string;
  fullName: string;
  birthDate: string;
  disciplineCategories: string;
}

interface FitavAsdEntry {
  asdId: number | null;
  region: string;
  province: string;
  city: string;
  code: string;
  name: string;
  disciplines: string;
}

interface FitavDirectoryCacheData {
  fetchedAt: number;
  allShooters: FitavShooterEntry[];
  byCode: Map<string, FitavShooterEntry>;
  byName: Map<string, FitavShooterEntry[]>;
  bySocietyCode: Map<string, FitavShooterEntry[]>;
  asdByCode: Map<string, FitavAsdEntry>;
  totalShooters: number;
  totalSocieties: number;
}

const FITAV_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 ore
let fitavDirectoryCache: FitavDirectoryCacheData | null = null;
let fitavDirectoryInFlight: Promise<FitavDirectoryCacheData> | null = null;

const normalizeFitavPersonName = (raw: string | null | undefined): string => {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
};

const fetchFitavJson = async (url: string): Promise<any> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ClayTracker/1.0)',
        'Accept': 'application/json',
      },
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`FITAV API HTTP ${resp.status}`);
    }
    const text = await resp.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new Error('Risposta non valida dal portale FITAV.it');
    }
  } finally {
    clearTimeout(timeout);
  }
};

const getFitavDirectoryCache = async (forceRefresh = false): Promise<FitavDirectoryCacheData> => {
  if (!forceRefresh && fitavDirectoryCache && Date.now() - fitavDirectoryCache.fetchedAt < FITAV_CACHE_TTL_MS) {
    return fitavDirectoryCache;
  }
  if (!forceRefresh && fitavDirectoryInFlight) {
    return fitavDirectoryInFlight;
  }

  fitavDirectoryInFlight = (async () => {
    const [tesseratiJson, asdJson] = await Promise.all([
      fetchFitavJson('https://www.fitav.it/wp-json/fitav-banca-dati/v1/get-tesserati'),
      fetchFitavJson('https://www.fitav.it/wp-json/fitav-banca-dati/v1/get-asd'),
    ]);

    const tesseratiRows = Array.isArray(tesseratiJson?.data) ? tesseratiJson.data : [];
    const asdRows = Array.isArray(asdJson?.data) ? asdJson.data : [];

    if (tesseratiRows.length === 0) {
      throw new Error('Banca Dati FITAV momentaneamente non disponibile (nessun tesserato restituito)');
    }

    const asdByCode = new Map<string, FitavAsdEntry>();
    for (const row of asdRows) {
      if (!Array.isArray(row)) continue;
      const code = String(row[4] || '').trim().toUpperCase();
      const name = String(row[5] || '').replace(/\s+/g, ' ').trim().toUpperCase();
      if (!code) continue;
      asdByCode.set(code, {
        asdId: row[0] != null ? Number(row[0]) : null,
        region: String(row[1] || '').trim(),
        province: String(row[2] || '').trim().toUpperCase(),
        city: String(row[3] || '').trim(),
        code,
        name,
        disciplines: String(row[6] || '').trim(),
      });
    }

    const allShooters: FitavShooterEntry[] = [];
    const byCode = new Map<string, FitavShooterEntry>();
    const byName = new Map<string, FitavShooterEntry[]>();
    const bySocietyCode = new Map<string, FitavShooterEntry[]>();

    for (const row of tesseratiRows) {
      if (!Array.isArray(row)) continue;
      const shooterCode = String(row[3] || '').trim().toUpperCase();
      const fullName = String(row[5] || '').replace(/\s+/g, ' ').trim().toUpperCase();
      if (!shooterCode && !fullName) continue;

      const entry: FitavShooterEntry = {
        fitavId: row[0] != null ? Number(row[0]) : null,
        societyCode: String(row[1] || '').trim().toUpperCase(),
        year: String(row[2] || '').trim(),
        shooterCode,
        regionalCode: String(row[4] || '').trim().toUpperCase(),
        fullName,
        birthDate: String(row[6] || '').trim(),
        disciplineCategories: String(row[7] || '').trim(),
      };

      allShooters.push(entry);
      if (shooterCode) {
        byCode.set(shooterCode, entry);
      }
      if (entry.societyCode) {
        const socList = bySocietyCode.get(entry.societyCode);
        if (socList) socList.push(entry);
        else bySocietyCode.set(entry.societyCode, [entry]);
      }
      const normName = normalizeFitavPersonName(fullName);
      if (normName) {
        const list = byName.get(normName);
        if (list) {
          list.push(entry);
        } else {
          byName.set(normName, [entry]);
        }
      }
    }

    const cacheData: FitavDirectoryCacheData = {
      fetchedAt: Date.now(),
      allShooters,
      byCode,
      byName,
      bySocietyCode,
      asdByCode,
      totalShooters: byCode.size,
      totalSocieties: asdByCode.size,
    };
    fitavDirectoryCache = cacheData;
    return cacheData;
  })().finally(() => {
    fitavDirectoryInFlight = null;
  });

  return fitavDirectoryInFlight;
};

/**
 * Looks up a shooter in the cached FITAV directory and updates `users.discipline_categories`
 * when the discipline for an event/competition is missing locally.
 * Never throws: returns null if FITAV is unavailable or the shooter is not found.
 */
const syncUserDisciplineCategoriesFromFitav = async (
  userId: number,
  shooterCode: string | null | undefined,
  name: string | null | undefined,
  surname: string | null | undefined,
  birthDate: string | Date | null | undefined
): Promise<string | null> => {
  try {
    const fitavDir = await getFitavDirectoryCache(false);
    const code = String(shooterCode || '').trim().toUpperCase();
    const surnameName = normalizeFitavPersonName(`${surname || ''} ${name || ''}`);
    const nameSurname = normalizeFitavPersonName(`${name || ''} ${surname || ''}`);
    const normDob = normalizeBirthDateFitavBackend(birthDate);

    let match: FitavShooterEntry | undefined;
    if (code) {
      match = fitavDir.byCode.get(code);
    }
    if (!match && surnameName) {
      let candidates = fitavDir.byName.get(surnameName) || [];
      if (candidates.length === 0 && nameSurname && nameSurname !== surnameName) {
        candidates = fitavDir.byName.get(nameSurname) || [];
      }
      if (candidates.length === 1) {
        match = candidates[0];
      } else if (candidates.length > 1 && normDob) {
        const byDob = candidates.filter((c) => normalizeBirthDateFitavBackend(c.birthDate) === normDob);
        if (byDob.length === 1) match = byDob[0];
      }
    }

    const rawDiscCats = String(match?.disciplineCategories || '').replace(/\s+/g, ' ').trim().toUpperCase();
    if (!rawDiscCats) return null;

    await pool.query('UPDATE users SET discipline_categories = $1 WHERE id = $2', [rawDiscCats, userId]);
    return rawDiscCats;
  } catch (err) {
    console.warn('FITAV discipline_categories auto-sync skipped:', err instanceof Error ? err.message : err);
    return null;
  }
};

const ITALIAN_SURNAME_PARTICLES = new Set([
  'DE', 'DI', 'DA', 'DAL', 'DALLA', 'DALLE', 'DEI', 'DEL', 'DELLA', 'DELLE', 'DELLO', 'DEGLI',
  'LA', 'LO', 'LI', 'LE', 'SAN', 'SANTA', 'VAN', 'VON', 'MC', 'MAC'
]);

const splitFitavFullNameBackend = (
  fullName: string,
  shooterCode?: string
): { surname: string; name: string } => {
  const tokens = String(fullName || '').replace(/\s+/g, ' ').trim().toUpperCase().split(' ').filter(Boolean);
  if (tokens.length === 0) return { surname: '', name: '' };
  if (tokens.length === 1) return { surname: tokens[0], name: '' };
  if (tokens.length === 2) return { surname: tokens[0], name: tokens[1] };

  const cleanCode = String(shooterCode || '').trim().toUpperCase();
  if (/^[A-Z]{2}[MF]\d/.test(cleanCode)) {
    const sInit = cleanCode[0];
    const nInit = cleanCode[1];
    const tokenInitial = (t: string) => t.replace(/^[^A-Z]/, '')[0] || t[0];
    if (tokenInitial(tokens[0]) === sInit) {
      const preferStart = ITALIAN_SURNAME_PARTICLES.has(tokens[0]) ? 2 : 1;
      for (let i = preferStart; i < tokens.length; i++) {
        if (tokenInitial(tokens[i]) === nInit) {
          return {
            surname: tokens.slice(0, i).join(' '),
            name: tokens.slice(i).join(' '),
          };
        }
      }
      if (preferStart === 2 && tokenInitial(tokens[1]) === nInit) {
        return { surname: tokens[0], name: tokens.slice(1).join(' ') };
      }
    }
  }

  if (ITALIAN_SURNAME_PARTICLES.has(tokens[0]) && tokens.length >= 3) {
    return {
      surname: tokens.slice(0, 2).join(' '),
      name: tokens.slice(2).join(' '),
    };
  }

  return {
    surname: tokens[0],
    name: tokens.slice(1).join(' '),
  };
};

const isUserIncompleteBackend = (u: any): boolean => {
  if (!u || u.role === 'society' || u.is_cacciatore || u.is_amatore) return false;
  const soc = String(u.society || '').trim().toLowerCase();
  if (soc === 'cacciatori' || soc === 'amatori') return false;
  const code = String(u.shooter_code || '').trim();
  const cat = String(u.category || '').trim();
  const discCats = String(u.discipline_categories || '').trim();
  return !soc || !code || (!cat && !discCats);
};

const INCOMPLETE_SHOOTER_SQL_FILTER = `(
  role != 'society'
  AND COALESCE(is_cacciatore, false) = false
  AND COALESCE(is_amatore, false) = false
  AND LOWER(TRIM(COALESCE(society, ''))) NOT IN ('cacciatori', 'amatori')
  AND (
    TRIM(COALESCE(society, '')) = ''
    OR TRIM(COALESCE(shooter_code, '')) = ''
    OR (TRIM(COALESCE(category, '')) = '' AND TRIM(COALESCE(discipline_categories, '')) = '')
  )
)`;

app.post('/api/admin/users/fitav-lookup', authenticateToken, requireAdmin, async (req: any, res) => {
  const { userIds, shooters, forceRefresh, onlyIncomplete } = req.body || {};

  try {
    let targetShooters: Array<{
      id: number | null;
      name: string;
      surname: string;
      shooter_code: string;
      email: string;
      society: string;
      birth_date: string;
      category: string;
      qualification: string;
      discipline_categories: string;
      role?: string;
      is_cacciatore?: boolean;
    }> = [];

    if (Array.isArray(userIds) && userIds.length > 0) {
      const cleanIds = userIds
        .map((id: any) => parseInt(id, 10))
        .filter((id: number) => !isNaN(id) && id > 0)
        .slice(0, 50);
      if (cleanIds.length === 0) {
        return res.status(400).json({ error: 'Nessun utente valido selezionato' });
      }
      const { rows } = await pool.query(
        `SELECT id, role, is_cacciatore, name, surname, shooter_code, email, society, birth_date, category, qualification, discipline_categories
         FROM users
         WHERE id = ANY($1) ${onlyIncomplete ? `AND ${INCOMPLETE_SHOOTER_SQL_FILTER}` : ''}
         ORDER BY surname ASC, name ASC`,
        [cleanIds]
      );
      targetShooters = rows
        .filter((u) => !onlyIncomplete || isUserIncompleteBackend(u))
        .map((u) => ({
          id: u.id,
          role: u.role,
          is_cacciatore: Boolean(u.is_cacciatore),
          name: u.name || '',
          surname: u.surname || '',
          shooter_code: u.shooter_code || '',
          email: u.email || '',
          society: u.society || '',
          birth_date: u.birth_date ? String(u.birth_date).split('T')[0] : '',
          category: u.category || '',
          qualification: u.qualification || '',
          discipline_categories: u.discipline_categories || '',
        }));
      if (onlyIncomplete && targetShooters.length === 0) {
        return res.status(400).json({ error: 'I tiratori selezionati hanno già tutti i dati completi.' });
      }
    } else if (onlyIncomplete) {
      const { rows } = await pool.query(
        `SELECT id, role, is_cacciatore, name, surname, shooter_code, email, society, birth_date, category, qualification, discipline_categories
         FROM users
         WHERE ${INCOMPLETE_SHOOTER_SQL_FILTER}
           AND (TRIM(COALESCE(shooter_code, '')) != '' OR (TRIM(COALESCE(name, '')) != '' AND TRIM(COALESCE(surname, '')) != ''))
         ORDER BY created_at DESC
         LIMIT 50`
      );
      targetShooters = rows
        .filter((u) => isUserIncompleteBackend(u))
        .map((u) => ({
          id: u.id,
          role: u.role,
          is_cacciatore: Boolean(u.is_cacciatore),
          name: u.name || '',
          surname: u.surname || '',
          shooter_code: u.shooter_code || '',
          email: u.email || '',
          society: u.society || '',
          birth_date: u.birth_date ? String(u.birth_date).split('T')[0] : '',
          category: u.category || '',
          qualification: u.qualification || '',
          discipline_categories: u.discipline_categories || '',
        }));
      if (targetShooters.length === 0) {
        return res.status(400).json({ error: 'Nessun tiratore incompleto da cercare su FITAV.' });
      }
    } else if (Array.isArray(shooters) && shooters.length > 0) {
      targetShooters = shooters.slice(0, 50).map((s: any) => ({
        id: s.id ? parseInt(s.id, 10) : null,
        name: String(s.name || '').trim().toUpperCase(),
        surname: String(s.surname || '').trim().toUpperCase(),
        shooter_code: String(s.shooter_code || '').trim().toUpperCase(),
        email: String(s.email || '').trim().toLowerCase(),
        society: String(s.society || '').trim(),
        birth_date: s.birth_date ? String(s.birth_date).split('T')[0] : '',
        category: String(s.category || '').trim(),
        qualification: String(s.qualification || '').trim(),
        discipline_categories: String(s.discipline_categories || '').trim(),
      }));
    } else {
      return res.status(400).json({ error: 'Seleziona almeno un tiratore da cercare su FITAV' });
    }

    const shooterIdsWithDb = targetShooters.map((s) => s.id).filter((id): id is number => id !== null && id > 0);
    const [{ rows: societiesList }, fitavDir, scheduledRes] = await Promise.all([
      pool.query('SELECT name, code FROM societies ORDER BY name ASC'),
      getFitavDirectoryCache(Boolean(forceRefresh)),
      shooterIdsWithDb.length > 0
        ? pool.query(
            `SELECT id, user_id, effective_date, scope, selected_disciplines, new_category, new_discipline_categories, source_label
             FROM scheduled_category_updates
             WHERE user_id = ANY($1) AND status = 'pending'
             ORDER BY effective_date ASC, id ASC`,
            [shooterIdsWithDb]
          )
        : Promise.resolve({ rows: [] as any[] }),
    ]);

    const scheduledByUser = new Map<number, any[]>();
    for (const sc of scheduledRes.rows) {
      const list = scheduledByUser.get(sc.user_id) || [];
      list.push(sc);
      scheduledByUser.set(sc.user_id, list);
    }

    const results = targetShooters.map((shooter) => {
      const userScheduled = shooter.id ? scheduledByUser.get(shooter.id) || [] : [];
      const code = shooter.shooter_code.trim().toUpperCase();
      const surnameName = normalizeFitavPersonName(`${shooter.surname} ${shooter.name}`);
      const nameSurname = normalizeFitavPersonName(`${shooter.name} ${shooter.surname}`);

      if (!code && !surnameName) {
        return {
          userId: shooter.id,
          current: shooter,
          found: false,
          apply: false,
          scheduled_categories: userScheduled,
          proposed: {
            shooter_code: shooter.shooter_code,
            society: shooter.society,
            society_raw: '',
            society_matched: false,
            birth_date: shooter.birth_date,
            discipline_categories: shooter.discipline_categories,
            category: shooter.category,
            qualification: shooter.qualification,
          },
          sources: [],
          error: 'Codice tiratore e nominativo mancanti',
        };
      }

      let fitavMatch: FitavShooterEntry | undefined;
      let lookupNote = '';

      if (code) {
        fitavMatch = fitavDir.byCode.get(code);
      }

      if (!fitavMatch && surnameName) {
        let candidates = fitavDir.byName.get(surnameName) || [];
        if (candidates.length === 0 && nameSurname && nameSurname !== surnameName) {
          candidates = fitavDir.byName.get(nameSurname) || [];
        }
        if (candidates.length === 1) {
          fitavMatch = candidates[0];
        } else if (candidates.length > 1) {
          let narrowed = candidates;
          if (shooter.birth_date) {
            const byDob = narrowed.filter((c) => normalizeBirthDateFitavBackend(c.birthDate) === shooter.birth_date);
            if (byDob.length > 0) narrowed = byDob;
          }
          if (narrowed.length > 1 && shooter.society) {
            const socDbMatch = matchSocietyNameBackend(shooter.society, societiesList);
            const targetSoc = (socDbMatch.matchedName || shooter.society).toUpperCase();
            const bySoc = narrowed.filter((c) => {
              const asd = fitavDir.asdByCode.get(c.societyCode);
              const asdName = asd?.name || '';
              return (
                c.societyCode === targetSoc ||
                asdName === targetSoc ||
                (asdName && targetSoc.includes(asdName)) ||
                (asdName && asdName.includes(targetSoc))
              );
            });
            if (bySoc.length > 0) narrowed = bySoc;
          }
          if (narrowed.length === 1) {
            fitavMatch = narrowed[0];
          } else {
            lookupNote = `Trovati ${candidates.length} omonimi su FITAV: verifica codice tiratore`;
          }
        }
      }

      if (!fitavMatch) {
        return {
          userId: shooter.id,
          current: shooter,
          found: false,
          apply: false,
          scheduled_categories: userScheduled,
          proposed: {
            shooter_code: shooter.shooter_code,
            society: shooter.society,
            society_raw: '',
            society_matched: false,
            birth_date: shooter.birth_date,
            discipline_categories: shooter.discipline_categories,
            category: shooter.category,
            qualification: shooter.qualification,
          },
          sources: [],
          error: lookupNote || 'Non trovato nella Banca Dati FITAV',
        };
      }

      const asdEntry = fitavMatch.societyCode ? fitavDir.asdByCode.get(fitavMatch.societyCode) : undefined;
      const cleanAsdName = asdEntry?.name || '';
      const matchByCode = fitavMatch.societyCode ? matchSocietyNameBackend(fitavMatch.societyCode, societiesList) : { matchedName: null, rawName: '' };
      const matchByName = !matchByCode.matchedName && cleanAsdName
        ? matchSocietyNameBackend(cleanAsdName, societiesList)
        : { matchedName: null, rawName: '' };

      const matchedSocietyName = matchByCode.matchedName || matchByName.matchedName || null;
      const rawSocietyLabel = cleanAsdName
        ? (fitavMatch.societyCode ? `${cleanAsdName} (${fitavMatch.societyCode})` : cleanAsdName)
        : fitavMatch.societyCode;

      const foundBirthDate = normalizeBirthDateFitavBackend(fitavMatch.birthDate);
      const rawFitavDiscCats = String(fitavMatch.disciplineCategories || '').replace(/\s+/g, ' ').trim().toUpperCase();
      const parsedDiscMap = parseDisciplineCategoriesMapBackend(rawFitavDiscCats);

      // Derive background single category from FITAV disciplines (preferring FO, PC, or first available)
      const normalizedMainCat =
        parsedDiscMap.get('FO') ||
        parsedDiscMap.get('PC') ||
        Array.from(parsedDiscMap.values())[0] ||
        shooter.category ||
        '';

      const bestBirthDate = (onlyIncomplete && shooter.birth_date ? shooter.birth_date : '') || foundBirthDate || shooter.birth_date || '';
      const computedQual =
        shooter.qualification ||
        getAutoQualification(bestBirthDate || null, null, shooter.name) ||
        '';

      const fitavSociety = matchedSocietyName || cleanAsdName || fitavMatch.societyCode || '';
      const proposedSociety =
        (onlyIncomplete && shooter.society ? shooter.society : '') ||
        fitavSociety ||
        shooter.society ||
        '';
      const proposedShooterCode = shooter.shooter_code || fitavMatch.shooterCode || '';

      return {
        userId: shooter.id,
        current: shooter,
        found: true,
        apply: true,
        scheduled_categories: userScheduled,
        proposed: {
          shooter_code: proposedShooterCode,
          society: proposedSociety,
          society_raw: rawSocietyLabel,
          society_matched: Boolean(matchedSocietyName),
          birth_date: bestBirthDate,
          discipline_categories: rawFitavDiscCats || shooter.discipline_categories || '',
          category: normalizedMainCat,
          qualification: computedQual,
        },
        sources: [
          {
            url: 'https://www.fitav.it/attivita-sportiva/banca-dati-tesserati/',
            title: `Banca Dati FITAV ${fitavMatch.year || ''}`.trim() + (fitavMatch.societyCode ? ` • Cod. Soc. ${fitavMatch.societyCode}` : ''),
          },
        ],
      };
    });

    res.json({
      items: results,
      totalFitavRecords: fitavDir.totalShooters,
    });
  } catch (err: any) {
    console.error('FITAV lookup error:', err);
    res.status(500).json({ error: err?.message || 'Errore durante la consultazione della Banca Dati FITAV' });
  }
});

app.post('/api/admin/users/fitav-apply', authenticateToken, requireAdmin, async (req: any, res) => {
  const { updates } = req.body || {};
  if (!Array.isArray(updates) || updates.length === 0) {
    return res.status(400).json({ error: 'Nessun aggiornamento selezionato' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: societiesList } = await client.query('SELECT name, code FROM societies');
    let updatedCount = 0;

    for (const upd of updates) {
      const userId = parseInt(upd.userId, 10);
      if (!userId) continue;

      const { rows: userRows } = await client.query(
        'SELECT id, name, surname, email, password, shooter_code, society, birth_date, category, qualification, discipline_categories FROM users WHERE id = $1 FOR UPDATE',
        [userId]
      );
      if (userRows.length === 0) continue;
      const existing = userRows[0];

      const rawSociety = String(upd.society || '').trim();
      let nextSociety = existing.society || null;
      if (rawSociety) {
        const socMatch = matchSocietyNameBackend(rawSociety, societiesList);
        nextSociety = socMatch.matchedName || rawSociety.toUpperCase();
      }

      const nextShooterCode =
        existing.shooter_code ||
        (upd.shooter_code ? String(upd.shooter_code).trim().toUpperCase() : null);

      const cleanBirthDate = normalizeBirthDateFitavBackend(upd.birth_date);
      const nextBirthDate = cleanBirthDate || existing.birth_date || null;

      let nextDiscCats = existing.discipline_categories || null;
      if (upd.discipline_categories && String(upd.discipline_categories).trim()) {
        // Salva esattamente la dicitura FITAV (es. "DT:3 EL:2 FO:2 FU:E PC:3 SK:3 SP:3 T1:2 TA:2 TC:3") senza alterarla
        nextDiscCats = String(upd.discipline_categories).replace(/\s+/g, ' ').trim().toUpperCase();
      }

      let nextCategory = existing.category || null;
      const explicitCat = normalizeOptionalCategoryBackend(upd.category);
      if (explicitCat) {
        nextCategory = explicitCat;
      } else if (nextDiscCats) {
        const map = parseDisciplineCategoriesMapBackend(nextDiscCats);
        nextCategory = map.get('FO') || map.get('PC') || Array.from(map.values())[0] || nextCategory;
      }

      let nextQual = String(upd.qualification || '').trim().toUpperCase() || existing.qualification || null;
      if (!nextQual && (nextBirthDate || existing.name)) {
        nextQual = getAutoQualification(nextBirthDate, null, existing.name) || null;
      }

      let nextEmail = existing.email;
      if (!nextEmail || !String(nextEmail).trim()) {
        const cleanName = String(existing.name || 'tiratore').toLowerCase().replace(/[^a-z0-9]/g, '') || 'tiratore';
        const cleanSurname = String(existing.surname || nextShooterCode || 'fitav').toLowerCase().replace(/[^a-z0-9]/g, '') || 'fitav';
        const baseEmail = `${cleanName}.${cleanSurname}@gmail.com`;
        let attempt = baseEmail;
        let suffix = 1;
        while (true) {
          const { rows: dup } = await client.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id <> $2', [attempt, userId]);
          if (dup.length === 0) break;
          attempt = `${cleanName}.${cleanSurname}${suffix++}@gmail.com`;
        }
        nextEmail = attempt;
      }

      if ((!existing.password || !String(existing.password).trim()) && nextShooterCode) {
        const salt = bcrypt.genSaltSync(10);
        const hash = bcrypt.hashSync(String(nextShooterCode).trim().toUpperCase(), salt);
        await client.query(
          `UPDATE users
           SET shooter_code = $1, society = $2, birth_date = $3, discipline_categories = $4, category = $5, qualification = $6, email = $7, password = $8
           WHERE id = $9`,
          [nextShooterCode, nextSociety, nextBirthDate, nextDiscCats, nextCategory, nextQual, nextEmail, hash, userId]
        );
      } else {
        await client.query(
          `UPDATE users
           SET shooter_code = $1, society = $2, birth_date = $3, discipline_categories = $4, category = $5, qualification = $6, email = $7
           WHERE id = $8`,
          [nextShooterCode, nextSociety, nextBirthDate, nextDiscCats, nextCategory, nextQual, nextEmail, userId]
        );
      }

      updatedCount++;
    }

    await client.query('COMMIT');
    res.json({ success: true, updated: updatedCount });
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('FITAV apply error:', err);
    res.status(500).json({ error: err?.message || 'Errore durante il salvataggio dei dati FITAV' });
  } finally {
    client.release();
  }
});

const normalizeFitavRegionBackend = (raw: string | null | undefined): string => {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
};

app.get('/api/admin/users/fitav-societies', authenticateToken, requireAdmin, async (req: any, res) => {
  try {
    const forceRefresh = req.query.refresh === '1';
    const [{ rows: societiesList }, fitavDir] = await Promise.all([
      pool.query('SELECT name, code FROM societies ORDER BY name ASC'),
      getFitavDirectoryCache(forceRefresh),
    ]);

    const regionsMap = new Map<string, { name: string; societyCount: number; shooterCount: number }>();

    const societies = Array.from(fitavDir.asdByCode.values())
      .map((asd) => {
        const matchCode = matchSocietyNameBackend(asd.code, societiesList);
        const matchName = !matchCode.matchedName ? matchSocietyNameBackend(asd.name, societiesList) : { matchedName: null };
        const shooterCount = (fitavDir.bySocietyCode.get(asd.code) || []).length;
        return {
          code: asd.code,
          name: asd.name,
          region: asd.region,
          province: asd.province,
          city: asd.city,
          shooterCount,
          matchedAppSociety: matchCode.matchedName || matchName.matchedName || null,
        };
      })
      .filter((s) => s.shooterCount > 0)
      .sort((a, b) => a.name.localeCompare(b.name, 'it'));

    for (const s of societies) {
      const regionName = String(s.region || '').trim();
      if (!regionName) continue;
      const key = normalizeFitavRegionBackend(regionName);
      const existing = regionsMap.get(key);
      if (existing) {
        existing.societyCount += 1;
        existing.shooterCount += s.shooterCount;
      } else {
        regionsMap.set(key, {
          name: regionName,
          societyCount: 1,
          shooterCount: s.shooterCount,
        });
      }
    }

    const regions = Array.from(regionsMap.values()).sort((a, b) => a.name.localeCompare(b.name, 'it'));

    res.json({
      societies,
      regions,
      totalFitavRecords: fitavDir.totalShooters,
    });
  } catch (err: any) {
    console.error('FITAV societies error:', err);
    res.status(500).json({ error: err?.message || 'Errore durante il caricamento delle società FITAV' });
  }
});

const areDisciplineCategoriesEquivalentBackend = (a: string | null | undefined, b: string | null | undefined): boolean => {
  const mapA = parseDisciplineCategoriesMapBackend(a);
  const mapB = parseDisciplineCategoriesMapBackend(b);
  if (mapA.size === 0 && mapB.size === 0) {
    return String(a || '').replace(/\s+/g, ' ').trim().toUpperCase() === String(b || '').replace(/\s+/g, ' ').trim().toUpperCase();
  }
  if (mapA.size !== mapB.size) return false;
  for (const [disc, cat] of mapA.entries()) {
    if (mapB.get(disc) !== cat) return false;
  }
  return true;
};

const resolveRequestingSocietyFitavBackend = async (
  reqUser: any,
  societiesList: any[],
  fitavDir: FitavDirectoryCacheData
): Promise<{ appSocietyName: string; fitavSocietyCode: string } | null> => {
  const appSocietyName = String(reqUser?.society || '').trim();
  if (!appSocietyName) return null;

  const upperSoc = appSocietyName.toUpperCase();
  const appSoc = societiesList.find(
    (s: any) => String(s.name || '').trim().toUpperCase() === upperSoc
  );
  if (appSoc?.code) {
    const code = String(appSoc.code).trim().toUpperCase();
    if (code) return { appSocietyName: appSoc.name || appSocietyName, fitavSocietyCode: code };
  }

  // Fallback: society account shooter_code often holds the club's FITAV code
  const { rows: socUsers } = await pool.query(
    'SELECT shooter_code FROM users WHERE id = $1',
    [reqUser.id]
  );
  const userCode = String(socUsers[0]?.shooter_code || '').trim().toUpperCase();
  if (userCode && (fitavDir.asdByCode.has(userCode) || fitavDir.bySocietyCode.has(userCode))) {
    return { appSocietyName: appSoc?.name || appSocietyName, fitavSocietyCode: userCode };
  }

  // Fallback: match by stripped society name against FITAV directory
  const strippedTarget = stripSocietyPrefixesBackend(appSocietyName);
  if (strippedTarget.length >= 3) {
    for (const asd of fitavDir.asdByCode.values()) {
      const strippedAsd = stripSocietyPrefixesBackend(asd.name);
      if (strippedAsd && strippedAsd === strippedTarget) {
        return { appSocietyName: appSoc?.name || appSocietyName, fitavSocietyCode: asd.code };
      }
    }
  }

  return null;
};

const buildFitavDiffChangesBackend = (
  existing: any,
  fitavData: {
    birthDate: string;
    rawDiscCats: string;
    qualification: string;
    society: string;
    matchedSocietyName: string | null;
    name: string;
    surname: string;
  },
  societiesList: any[],
  hasPendingSchedule: boolean
): Array<{ field: string; label: string; oldValue: string; newValue: string }> => {
  const changes: Array<{ field: string; label: string; oldValue: string; newValue: string }> = [];
  if (!existing || existing.is_cacciatore) return changes;

  // 1. Birth date: update if missing or different from FITAV
  const existingBirth = normalizeBirthDateFitavBackend(existing.birth_date || '') || '';
  if (fitavData.birthDate && existingBirth !== fitavData.birthDate) {
    changes.push({
      field: 'birth_date',
      label: 'Data di nascita',
      oldValue: existingBirth || 'Mancante',
      newValue: fitavData.birthDate,
    });
  }

  // 2. Discipline categories: skip if pending scheduled category update exists
  if (fitavData.rawDiscCats && !hasPendingSchedule) {
    const existingDisc = String(existing.discipline_categories || '').replace(/\s+/g, ' ').trim().toUpperCase();
    if (!areDisciplineCategoriesEquivalentBackend(existingDisc, fitavData.rawDiscCats)) {
      changes.push({
        field: 'discipline_categories',
        label: 'Discipline Categories',
        oldValue: existingDisc || 'Mancante',
        newValue: fitavData.rawDiscCats,
      });
    }
  }

  // 3. Qualification: fill only if missing
  const existingQual = String(existing.qualification || '').trim().toUpperCase();
  if (!existingQual && fitavData.qualification) {
    changes.push({
      field: 'qualification',
      label: 'Qualifica',
      oldValue: 'Mancante',
      newValue: fitavData.qualification,
    });
  }

  // 4. Society: update if missing or transferred to a different club
  if (fitavData.society) {
    const existingSocRaw = String(existing.society || '').trim();
    let isSameSociety = false;
    if (existingSocRaw) {
      const existingUpper = existingSocRaw.toUpperCase();
      const targetUpper = fitavData.society.trim().toUpperCase();
      if (existingUpper === targetUpper) {
        isSameSociety = true;
      } else {
        const existingMatch = matchSocietyNameBackend(existingSocRaw, societiesList).matchedName;
        if (
          existingMatch &&
          fitavData.matchedSocietyName &&
          existingMatch.trim().toUpperCase() === fitavData.matchedSocietyName.trim().toUpperCase()
        ) {
          isSameSociety = true;
        } else {
          const s1 = stripSocietyPrefixesBackend(existingSocRaw);
          const s2 = stripSocietyPrefixesBackend(fitavData.society);
          if (s1 && s2 && s1 === s2) {
            isSameSociety = true;
          }
        }
      }
    }
    if (!isSameSociety) {
      changes.push({
        field: 'society',
        label: 'Società',
        oldValue: existingSocRaw || 'Mancante',
        newValue: fitavData.society,
      });
    }
  }

  // 5. Name / Surname: fill only if empty
  if (!String(existing.surname || '').trim() && fitavData.surname) {
    changes.push({
      field: 'surname',
      label: 'Cognome',
      oldValue: 'Mancante',
      newValue: fitavData.surname,
    });
  }
  if (!String(existing.name || '').trim() && fitavData.name) {
    changes.push({
      field: 'name',
      label: 'Nome',
      oldValue: 'Mancante',
      newValue: fitavData.name,
    });
  }

  return changes;
};

app.post('/api/admin/users/fitav-search-directory', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  if (req.user.role === 'society' && !(await canSocietyFitavImportBackend(req.user))) {
    return res.status(403).json({ error: 'Funzione "Importa da FITAV" non abilitata per la tua società.' });
  }
  const {
    query = '',
    societyCode = '',
    societyName = '',
    region = '',
    showUnchanged = false,
    limit = 150,
    offset = 0,
    forceRefresh = false,
  } = req.body || {};

  try {
    const cleanQuery = String(query || '').trim();
    let cleanSocCode = String(societyCode || '').trim().toUpperCase();
    let cleanSocName = String(societyName || '').trim();
    let cleanRegion = String(region || '').trim();
    const maxItems = Math.min(Math.max(parseInt(limit, 10) || 150, 1), 500);
    const cleanOffset = Math.max(parseInt(offset, 10) || 0, 0);

    const [{ rows: dbUsers }, { rows: societiesList }, { rows: pendingSchedRows }, fitavDir] = await Promise.all([
      pool.query(
        `SELECT id, name, surname, shooter_code, society, email, birth_date, qualification, category, discipline_categories, is_cacciatore
         FROM users
         WHERE role != 'society'`
      ),
      pool.query('SELECT name, code FROM societies ORDER BY name ASC'),
      pool.query(`SELECT DISTINCT user_id FROM scheduled_category_updates WHERE status = 'pending'`),
      getFitavDirectoryCache(Boolean(forceRefresh)),
    ]);

    const pendingScheduledUserIds = new Set<number>(pendingSchedRows.map((r: any) => Number(r.user_id)));

    let lockedSociety: { code: string; name: string } | null = null;
    if (req.user.role === 'society') {
      const resolved = await resolveRequestingSocietyFitavBackend(req.user, societiesList, fitavDir);
      if (!resolved) {
        return res.status(400).json({
          error: 'Codice FITAV della società non configurato. Contatta l\'amministratore per associare il codice società.',
        });
      }
      cleanSocCode = resolved.fitavSocietyCode;
      cleanSocName = '';
      cleanRegion = '';
      lockedSociety = { code: resolved.fitavSocietyCode, name: resolved.appSocietyName };
    }

    const normRegion = normalizeFitavRegionBackend(cleanRegion);

    if (!cleanQuery && !cleanSocCode && !cleanSocName && !cleanRegion) {
      return res.status(400).json({ error: 'Inserisci un nome, cognome, codice tiratore oppure seleziona una regione o una società.' });
    }

    const dbByCode = new Map<string, any>();
    const dbByName = new Map<string, any[]>();
    const usedEmails = new Set<string>();

    for (const u of dbUsers) {
      if (u.email) usedEmails.add(String(u.email).trim().toLowerCase());
      const code = String(u.shooter_code || '').trim().toUpperCase();
      if (code) dbByCode.set(code, u);

      const sn = normalizeFitavPersonName(`${u.surname || ''} ${u.name || ''}`);
      const ns = normalizeFitavPersonName(`${u.name || ''} ${u.surname || ''}`);
      if (sn) {
        const list = dbByName.get(sn) || [];
        list.push(u);
        dbByName.set(sn, list);
      }
      if (ns && ns !== sn) {
        const list = dbByName.get(ns) || [];
        list.push(u);
        dbByName.set(ns, list);
      }
    }

    // Resolve matching FITAV society codes if society filter was requested
    let allowedSocietyCodes: Set<string> | null = null;
    if (cleanSocCode || cleanSocName) {
      allowedSocietyCodes = new Set<string>();
      if (cleanSocCode) {
        if (fitavDir.asdByCode.has(cleanSocCode) || fitavDir.bySocietyCode.has(cleanSocCode)) {
          allowedSocietyCodes.add(cleanSocCode);
        }
      }
      if (cleanSocName && req.user.role === 'admin') {
        const upperSoc = cleanSocName.toUpperCase();
        const appSoc = societiesList.find(
          (s) => s.name.trim().toUpperCase() === upperSoc || (s.code && s.code.trim().toUpperCase() === upperSoc)
        );
        if (appSoc?.code) {
          allowedSocietyCodes.add(appSoc.code.trim().toUpperCase());
        }
        const strippedTarget = stripSocietyPrefixesBackend(appSoc?.name || cleanSocName);
        for (const asd of fitavDir.asdByCode.values()) {
          const strippedAsd = stripSocietyPrefixesBackend(asd.name);
          if (
            asd.code === upperSoc ||
            asd.name === upperSoc ||
            (strippedTarget.length >= 3 && strippedAsd && (
              strippedAsd === strippedTarget ||
              strippedAsd.includes(strippedTarget) ||
              strippedTarget.includes(strippedAsd)
            ))
          ) {
            allowedSocietyCodes.add(asd.code);
          }
        }
      }
    }

    let poolEntries: FitavShooterEntry[] = [];
    if (allowedSocietyCodes) {
      for (const sc of allowedSocietyCodes) {
        const entries = fitavDir.bySocietyCode.get(sc);
        if (entries) poolEntries.push(...entries);
      }
    } else if (normRegion) {
      for (const asd of fitavDir.asdByCode.values()) {
        if (normalizeFitavRegionBackend(asd.region) === normRegion) {
          const entries = fitavDir.bySocietyCode.get(asd.code);
          if (entries) poolEntries.push(...entries);
        }
      }
    } else {
      poolEntries = fitavDir.allShooters;
    }

    if (normRegion && allowedSocietyCodes) {
      poolEntries = poolEntries.filter((entry) => {
        const asd = entry.societyCode ? fitavDir.asdByCode.get(entry.societyCode) : undefined;
        return normalizeFitavRegionBackend(asd?.region) === normRegion;
      });
    }

    let matchedEntries: FitavShooterEntry[] = poolEntries;
    if (cleanQuery) {
      const upperQ = cleanQuery.toUpperCase().replace(/\s+/g, '');
      const normTokens = normalizeFitavPersonName(cleanQuery).split(' ').filter(Boolean);
      const exactCodeMatches: FitavShooterEntry[] = [];
      const prefixCodeMatches: FitavShooterEntry[] = [];
      const nameMatches: FitavShooterEntry[] = [];

      for (const entry of poolEntries) {
        const eCode = entry.shooterCode;
        if (eCode && eCode === upperQ) {
          exactCodeMatches.push(entry);
          continue;
        }
        if (eCode && upperQ.length >= 4 && eCode.includes(upperQ)) {
          prefixCodeMatches.push(entry);
          continue;
        }
        if (normTokens.length > 0) {
          const normFull = normalizeFitavPersonName(entry.fullName);
          if (normTokens.every((tok) => normFull.includes(tok))) {
            nameMatches.push(entry);
          }
        }
      }

      nameMatches.sort((a, b) => a.fullName.localeCompare(b.fullName, 'it'));
      matchedEntries = [...exactCodeMatches, ...prefixCodeMatches, ...nameMatches];
    } else {
      matchedEntries = [...poolEntries].sort((a, b) => a.fullName.localeCompare(b.fullName, 'it'));
    }

    const totalMatches = matchedEntries.length;
    let totalNew = 0;
    let totalUpdates = 0;
    let totalUnchanged = 0;

    const evaluated = matchedEntries.map((entry) => {
      const { surname, name } = splitFitavFullNameBackend(entry.fullName, entry.shooterCode);
      const existingByCode = entry.shooterCode ? dbByCode.get(entry.shooterCode) : null;
      const asdEntry = entry.societyCode ? fitavDir.asdByCode.get(entry.societyCode) : undefined;
      const cleanAsdName = asdEntry?.name || '';
      const matchByCode = entry.societyCode ? matchSocietyNameBackend(entry.societyCode, societiesList) : { matchedName: null };
      const matchByName = !matchByCode.matchedName && cleanAsdName
        ? matchSocietyNameBackend(cleanAsdName, societiesList)
        : { matchedName: null };
      const matchedSocietyName = matchByCode.matchedName || matchByName.matchedName || null;
      const society = lockedSociety
        ? lockedSociety.name
        : (matchedSocietyName || cleanAsdName || entry.societyCode || '');
      const societyRaw = cleanAsdName
        ? (entry.societyCode ? `${cleanAsdName} (${entry.societyCode})` : cleanAsdName)
        : entry.societyCode;

      const birthDate = normalizeBirthDateFitavBackend(entry.birthDate);
      const rawDiscCats = String(entry.disciplineCategories || '').replace(/\s+/g, ' ').trim().toUpperCase();
      const discMap = parseDisciplineCategoriesMapBackend(rawDiscCats);
      const mainCategory = discMap.get('FO') || discMap.get('PC') || Array.from(discMap.values())[0] || '';
      const qualification = getAutoQualification(birthDate || null, null, name) || '';
      const hasPendingSchedule = existingByCode ? pendingScheduledUserIds.has(Number(existingByCode.id)) : false;

      let status: 'new' | 'update' | 'unchanged' = 'new';
      let changes: Array<{ field: string; label: string; oldValue: string; newValue: string }> = [];

      if (existingByCode) {
        changes = buildFitavDiffChangesBackend(
          existingByCode,
          {
            birthDate,
            rawDiscCats,
            qualification,
            society,
            matchedSocietyName: lockedSociety ? lockedSociety.name : matchedSocietyName,
            name,
            surname,
          },
          societiesList,
          hasPendingSchedule
        );
        if (changes.length > 0) {
          status = 'update';
          totalUpdates++;
        } else {
          status = 'unchanged';
          totalUnchanged++;
        }
      } else {
        totalNew++;
      }

      return {
        entry,
        surname,
        name,
        existingByCode,
        asdEntry,
        matchedSocietyName,
        society,
        societyRaw,
        birthDate,
        rawDiscCats,
        mainCategory,
        qualification,
        hasPendingSchedule,
        status,
        changes,
      };
    });

    const filtered = evaluated.filter((ev) => {
      if (ev.status === 'unchanged') return Boolean(showUnchanged);
      return true;
    });

    // Prioritize: new first, then update, then unchanged (with stable secondary sort for pagination)
    const statusOrder: Record<string, number> = { new: 0, update: 1, unchanged: 2 };
    filtered.sort((a, b) => {
      const diff = statusOrder[a.status] - statusOrder[b.status];
      if (diff !== 0) return diff;
      const nameDiff = String(a.entry.fullName || '').localeCompare(String(b.entry.fullName || ''), 'it');
      if (nameDiff !== 0) return nameDiff;
      return String(a.entry.shooterCode || '').localeCompare(String(b.entry.shooterCode || ''));
    });

    const sliced = filtered.slice(cleanOffset, cleanOffset + maxItems);
    const items = sliced.map((ev, idx) => {
      const { entry, surname, name, existingByCode, asdEntry, matchedSocietyName, society, societyRaw, birthDate, rawDiscCats, mainCategory, qualification, hasPendingSchedule, status, changes } = ev;

      let possibleHomonym: any = null;
      if (!existingByCode) {
        const normKey1 = normalizeFitavPersonName(`${surname} ${name}`);
        const normKey2 = normalizeFitavPersonName(`${name} ${surname}`);
        const homCandidates = (dbByName.get(normKey1) || dbByName.get(normKey2) || [])
          .filter((u: any) => !String(u.shooter_code || '').trim());
        if (homCandidates.length > 0) {
          possibleHomonym = homCandidates[0];
        }
      }

      let suggestedEmail = '';
      if (!existingByCode) {
        suggestedEmail = makeFitavPlaceholderEmail(entry.shooterCode);
        usedEmails.add(suggestedEmail);
      }

      return {
        index: idx,
        fitavId: entry.fitavId,
        status,
        changes,
        hasPendingSchedule,
        shooter_code: entry.shooterCode,
        fullName: entry.fullName,
        surname,
        name,
        society,
        society_code: entry.societyCode,
        society_raw: societyRaw,
        society_matched: Boolean(matchedSocietyName || lockedSociety),
        region: asdEntry?.region || '',
        birth_date: birthDate,
        qualification,
        discipline_categories: rawDiscCats,
        category: mainCategory,
        email: existingByCode ? (existingByCode.email || '') : suggestedEmail,
        year: entry.year,
        alreadyExists: Boolean(existingByCode),
        existingUser: existingByCode
          ? {
              id: existingByCode.id,
              name: existingByCode.name,
              surname: existingByCode.surname,
              shooter_code: existingByCode.shooter_code,
              society: existingByCode.society,
              email: existingByCode.email,
              birth_date: normalizeBirthDateFitavBackend(existingByCode.birth_date || '') || '',
              qualification: existingByCode.qualification || '',
              discipline_categories: existingByCode.discipline_categories || '',
            }
          : null,
        possibleHomonym: possibleHomonym
          ? {
              id: possibleHomonym.id,
              name: possibleHomonym.name,
              surname: possibleHomonym.surname,
              shooter_code: possibleHomonym.shooter_code,
              society: possibleHomonym.society,
              email: possibleHomonym.email,
            }
          : null,
        selected: status === 'new' ? !possibleHomonym : status === 'update',
      };
    });

    const hasMore = cleanOffset + items.length < filtered.length;
    res.json({
      items,
      totalMatches,
      totalFiltered: filtered.length,
      totalMissing: totalNew,
      totalNew,
      totalUpdates,
      totalUnchanged,
      offset: cleanOffset,
      returnedCount: items.length,
      hasMore,
      truncated: hasMore,
      totalFitavRecords: fitavDir.totalShooters,
      lockedSociety,
    });
  } catch (err: any) {
    console.error('FITAV directory search error:', err);
    res.status(500).json({ error: err?.message || 'Errore durante la ricerca nella Banca Dati FITAV' });
  }
});

app.post('/api/admin/users/fitav-create', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  if (req.user.role === 'society' && !(await canSocietyFitavImportBackend(req.user))) {
    return res.status(403).json({ error: 'Funzione "Importa da FITAV" non abilitata per la tua società.' });
  }
  const { shooters } = req.body || {};
  if (!Array.isArray(shooters) || shooters.length === 0) {
    return res.status(400).json({ error: 'Nessun tiratore selezionato' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const [{ rows: societiesList }, fitavDir] = await Promise.all([
      client.query('SELECT name, code FROM societies'),
      getFitavDirectoryCache(false),
    ]);

    let lockedSociety: { code: string; name: string } | null = null;
    if (req.user.role === 'society') {
      const resolved = await resolveRequestingSocietyFitavBackend(req.user, societiesList, fitavDir);
      if (!resolved) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Codice FITAV della società non configurato.' });
      }
      lockedSociety = { code: resolved.fitavSocietyCode, name: resolved.appSocietyName };
    }

    let created = 0;
    let updated = 0;
    let skipped = 0;
    let protectedCategories = 0;
    let errors = 0;

    // Preload existing users and pending scheduled updates in bulk (single round-trip per batch)
    const batchCodes = shooters
      .map((s: any) => String(s?.shooter_code || '').trim().toUpperCase())
      .filter(Boolean);
    const uniqueBatchCodes = Array.from(new Set(batchCodes));
    const existingByCodeMap = new Map<string, any>();
    const pendingSchedSet = new Set<number>();
    const takenEmailsSet = new Set<string>();

    if (uniqueBatchCodes.length > 0) {
      const { rows: existingBatchRows } = await client.query(
        `SELECT id, name, surname, society, birth_date, qualification, category, discipline_categories, is_cacciatore, shooter_code
         FROM users
         WHERE UPPER(TRIM(shooter_code)) = ANY($1)`,
        [uniqueBatchCodes]
      );
      const existingIds: number[] = [];
      for (const r of existingBatchRows) {
        existingByCodeMap.set(String(r.shooter_code || '').trim().toUpperCase(), r);
        existingIds.push(Number(r.id));
      }
      if (existingIds.length > 0) {
        const { rows: schedBatchRows } = await client.query(
          `SELECT DISTINCT user_id FROM scheduled_category_updates WHERE status = 'pending' AND user_id = ANY($1)`,
          [existingIds]
        );
        for (const sr of schedBatchRows) {
          pendingSchedSet.add(Number(sr.user_id));
        }
      }
      const candidatePlaceholders = uniqueBatchCodes.map((c) => makeFitavPlaceholderEmail(c));
      const { rows: emailCheckRows } = await client.query(
        `SELECT LOWER(email) AS email FROM users WHERE LOWER(email) = ANY($1)`,
        [candidatePlaceholders]
      );
      for (const er of emailCheckRows) {
        if (er.email) takenEmailsSet.add(String(er.email).toLowerCase());
      }
    }

    const newRowsToInsert: any[][] = [];
    const seenNewCodesInBatch = new Set<string>();

    for (const s of shooters) {
      const shooterCode = String(s.shooter_code || '').trim().toUpperCase();
      if (!shooterCode) {
        errors++;
        continue;
      }

      const fitavEntry = fitavDir.byCode.get(shooterCode);
      if (lockedSociety) {
        if (!fitavEntry || fitavEntry.societyCode !== lockedSociety.code) {
          skipped++;
          continue;
        }
      }

      const existing = existingByCodeMap.get(shooterCode);

      // EXISTING USER -> SAFE DIFF UPDATE ONLY (never touch email/password/phone/avatar/equipment)
      if (existing) {
        if (!fitavEntry || existing.is_cacciatore) {
          skipped++;
          continue;
        }

        const hasPendingSchedule = pendingSchedSet.has(Number(existing.id));

        const { surname: fitavSurname, name: fitavName } = splitFitavFullNameBackend(fitavEntry.fullName, fitavEntry.shooterCode);
        const asdEntry = fitavEntry.societyCode ? fitavDir.asdByCode.get(fitavEntry.societyCode) : undefined;
        const cleanAsdName = asdEntry?.name || '';
        const matchByCode = fitavEntry.societyCode ? matchSocietyNameBackend(fitavEntry.societyCode, societiesList) : { matchedName: null };
        const matchByName = !matchByCode.matchedName && cleanAsdName
          ? matchSocietyNameBackend(cleanAsdName, societiesList)
          : { matchedName: null };
        const matchedSocietyName = matchByCode.matchedName || matchByName.matchedName || null;
        const finalSociety = lockedSociety
          ? lockedSociety.name
          : (matchedSocietyName || cleanAsdName || fitavEntry.societyCode || '');
        const cleanBirthDate = normalizeBirthDateFitavBackend(fitavEntry.birthDate);
        const rawDiscCats = String(fitavEntry.disciplineCategories || '').replace(/\s+/g, ' ').trim().toUpperCase();
        const discMap = parseDisciplineCategoriesMapBackend(rawDiscCats);
        const derivedCat = discMap.get('FO') || discMap.get('PC') || Array.from(discMap.values())[0] || null;
        const autoQual = getAutoQualification(cleanBirthDate || null, null, fitavName) || '';

        const changes = buildFitavDiffChangesBackend(
          existing,
          {
            birthDate: cleanBirthDate,
            rawDiscCats,
            qualification: autoQual,
            society: finalSociety,
            matchedSocietyName: lockedSociety ? lockedSociety.name : matchedSocietyName,
            name: fitavName,
            surname: fitavSurname,
          },
          societiesList,
          hasPendingSchedule
        );

        if (hasPendingSchedule && rawDiscCats && !areDisciplineCategoriesEquivalentBackend(existing.discipline_categories, rawDiscCats)) {
          protectedCategories++;
        }

        if (changes.length === 0) {
          skipped++;
          continue;
        }

        const setClauses: string[] = [];
        const params: any[] = [];
        for (const ch of changes) {
          if (ch.field === 'birth_date') {
            params.push(cleanBirthDate);
            setClauses.push(`birth_date = $${params.length}`);
          } else if (ch.field === 'discipline_categories' && !hasPendingSchedule) {
            params.push(rawDiscCats);
            setClauses.push(`discipline_categories = $${params.length}`);
            if (derivedCat) {
              params.push(derivedCat);
              setClauses.push(`category = $${params.length}`);
            }
          } else if (ch.field === 'qualification') {
            params.push(autoQual);
            setClauses.push(`qualification = $${params.length}`);
          } else if (ch.field === 'society') {
            params.push(finalSociety);
            setClauses.push(`society = $${params.length}`);
          } else if (ch.field === 'name') {
            params.push(fitavName);
            setClauses.push(`name = $${params.length}`);
          } else if (ch.field === 'surname') {
            params.push(fitavSurname);
            setClauses.push(`surname = $${params.length}`);
          }
        }

        if (setClauses.length > 0) {
          params.push(existing.id);
          await client.query(`UPDATE users SET ${setClauses.join(', ')} WHERE id = $${params.length}`, params);
          updated++;
        } else {
          skipped++;
        }
        continue;
      }

      // NEW USER -> QUEUE FOR FAST MULTI-ROW INSERT AS PRELOADED (NO BCRYPT, NO REAL EMAIL)
      if (seenNewCodesInBatch.has(shooterCode)) {
        skipped++;
        continue;
      }
      seenNewCodesInBatch.add(shooterCode);

      const upperName = String(s.name || (fitavEntry ? splitFitavFullNameBackend(fitavEntry.fullName, shooterCode).name : '')).trim().toUpperCase();
      const upperSurname = String(s.surname || (fitavEntry ? splitFitavFullNameBackend(fitavEntry.fullName, shooterCode).surname : '')).trim().toUpperCase();

      if (!upperName && !upperSurname) {
        errors++;
        continue;
      }

      let finalSociety: string | null = null;
      if (lockedSociety) {
        finalSociety = lockedSociety.name;
      } else {
        const rawSociety = String(s.society || '').trim();
        if (rawSociety) {
          const socMatch = matchSocietyNameBackend(rawSociety, societiesList);
          finalSociety = socMatch.matchedName || rawSociety.toUpperCase();
        }
      }

      const cleanBirthDate = normalizeBirthDateFitavBackend(fitavEntry?.birthDate || s.birth_date) || null;
      const rawDiscCats = String((fitavEntry?.disciplineCategories || s.discipline_categories) || '').replace(/\s+/g, ' ').trim().toUpperCase();
      const discMap = parseDisciplineCategoriesMapBackend(rawDiscCats);
      const explicitCat = normalizeOptionalCategoryBackend(s.category);
      const derivedCat = discMap.get('FO') || discMap.get('PC') || Array.from(discMap.values())[0] || explicitCat || '2*';
      const finalQual = String(s.qualification || '').trim().toUpperCase() || getAutoQualification(cleanBirthDate, null, upperName) || null;

      let emailAttempt = makeFitavPlaceholderEmail(shooterCode);
      const [localPart, domainPart] = emailAttempt.split('@');
      let suffix = 1;
      while (takenEmailsSet.has(emailAttempt)) {
        emailAttempt = `${localPart}_${suffix++}@${domainPart}`;
      }
      takenEmailsSet.add(emailAttempt);

      const unusablePassword = `!PRELOADED:${crypto.randomBytes(12).toString('hex')}`;

      newRowsToInsert.push([
        upperName || 'TIRATORE',
        upperSurname || shooterCode,
        emailAttempt,
        unusablePassword,
        derivedCat,
        finalQual,
        finalSociety,
        shooterCode,
        cleanBirthDate,
        rawDiscCats || null,
      ]);
    }

    if (newRowsToInsert.length > 0) {
      const valuePlaceholders: string[] = [];
      const flatParams: any[] = [];
      for (const row of newRowsToInsert) {
        const base = flatParams.length;
        valuePlaceholders.push(
          `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, 'user', $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, 'preloaded', false, $${base + 10})`
        );
        flatParams.push(...row);
      }
      await client.query(
        `INSERT INTO users (name, surname, email, password, role, category, qualification, society, shooter_code, birth_date, status, email_verified, discipline_categories)
         VALUES ${valuePlaceholders.join(', ')}`,
        flatParams
      );
      created += newRowsToInsert.length;
    }

    await client.query('COMMIT');
    res.json({ success: true, created, updated, skipped, protectedCategories, errors });
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('FITAV create/update error:', err);
    res.status(500).json({ error: err?.message || 'Errore durante la sincronizzazione con la Banca Dati FITAV' });
  } finally {
    client.release();
  }
});

// Approve / reject shooter profile activation requests (Admin always; Society only when Rilascio Sezioni allows it)
app.post('/api/admin/users/:id/approve-activation', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  try {
    const canApprove = await canSocietyApproveActivationsBackend(req.user);
    if (!canApprove) {
      return res.status(403).json({ error: 'Non hai i permessi per approvare le richieste di attivazione.' });
    }
    const userId = parseInt(req.params.id, 10);
    if (!userId) return res.status(400).json({ error: 'ID utente non valido.' });

    const { rows } = await pool.query(
      `SELECT id, name, surname, society, email, role, language, claim_status, pending_claim_email, pending_claim_password
       FROM users
       WHERE id = $1
       LIMIT 1`,
      [userId]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Utente non trovato.' });
    const target = rows[0];

    if (req.user.role === 'society' && String(target.society || '').trim().toLowerCase() !== String(req.user.society || '').trim().toLowerCase()) {
      return res.status(403).json({ error: 'Puoi gestire solo i tiratori della tua società.' });
    }
    if (target.claim_status !== 'pending' || !target.pending_claim_email || !target.pending_claim_password) {
      return res.status(400).json({ error: 'Nessuna richiesta di attivazione in attesa per questo profilo.' });
    }
    if (isPlaceholderEmail(target.pending_claim_email)) {
      return res.status(400).json({ error: 'L\'email richiesta non è valida.' });
    }

    const { rows: dupRows } = await pool.query(
      'SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id != $2 LIMIT 1',
      [target.pending_claim_email, userId]
    );
    if (dupRows.length > 0) {
      return res.status(400).json({ error: 'L\'email richiesta è già associata ad un altro profilo.' });
    }

    const verificationToken = crypto.randomBytes(32).toString('hex');
    const { rows: updatedRows } = await pool.query(
      `UPDATE users
       SET email = $1,
           password = $2,
           status = 'active',
           email_verified = false,
           verification_token = $3,
           claim_status = NULL,
           pending_claim_email = NULL,
           pending_claim_password = NULL,
           pending_claim_requested_at = NULL
       WHERE id = $4
         AND claim_status = 'pending'
         AND pending_claim_email IS NOT NULL
         AND pending_claim_password IS NOT NULL
       RETURNING id`,
      [target.pending_claim_email, target.pending_claim_password, verificationToken, userId]
    );
    if (updatedRows.length === 0) {
      return res.status(409).json({ error: 'Richiesta già approvata o non più in attesa.' });
    }

    const approvedEmail = target.pending_claim_email;
    const lang = target.language || 'it';
    const requestHost = req.get('host');
    res.json({ success: true, email: maskEmail(approvedEmail) });

    void (async () => {
      try {
        await sendVerificationEmail(
          approvedEmail,
          target.name || 'Tiratore',
          verificationToken,
          requestHost,
          lang,
          { isApprovedActivation: true }
        );
      } catch (mailErr) {
        console.error('Error sending activation approved email:', mailErr);
      }
    })();
  } catch (err: any) {
    console.error('Approve activation error:', err);
    res.status(500).json({ error: 'Errore durante l\'approvazione dell\'attivazione.' });
  }
});

app.post('/api/admin/users/:id/reject-activation', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  try {
    const canApprove = await canSocietyApproveActivationsBackend(req.user);
    if (!canApprove) {
      return res.status(403).json({ error: 'Non hai i permessi per rifiutare le richieste di attivazione.' });
    }
    const userId = parseInt(req.params.id, 10);
    if (!userId) return res.status(400).json({ error: 'ID utente non valido.' });

    const { rows } = await pool.query('SELECT id, society, claim_status FROM users WHERE id = $1 LIMIT 1', [userId]);
    if (rows.length === 0) return res.status(404).json({ error: 'Utente non trovato.' });
    const target = rows[0];

    if (req.user.role === 'society' && String(target.society || '').trim().toLowerCase() !== String(req.user.society || '').trim().toLowerCase()) {
      return res.status(403).json({ error: 'Puoi gestire solo i tiratori della tua società.' });
    }

    await pool.query(
      `UPDATE users
       SET claim_status = NULL,
           pending_claim_email = NULL,
           pending_claim_password = NULL,
           pending_claim_requested_at = NULL
       WHERE id = $1`,
      [userId]
    );

    res.json({ success: true });
  } catch (err: any) {
    console.error('Reject activation error:', err);
    res.status(500).json({ error: 'Errore durante il rifiuto della richiesta.' });
  }
});

// Single-user official FITAV Discipline Categories sync (used in Edit Shooter modal by Society & Admin)
app.post('/api/admin/users/:id/fitav-sync-categories', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  try {
    const userId = parseInt(req.params.id, 10);
    if (!userId) return res.status(400).json({ error: 'ID utente non valido' });

    const { rows } = await pool.query(
      'SELECT id, role, society, shooter_code, discipline_categories, category, is_cacciatore, is_amatore FROM users WHERE id = $1',
      [userId]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Utente non trovato' });
    const target = rows[0];

    if (req.user.role === 'society' && target.society !== req.user.society) {
      return res.status(403).json({ error: 'Puoi aggiornare solo i tiratori della tua società.' });
    }
    if (target.is_cacciatore) {
      return res.status(400).json({ error: 'I tiratori Cacciatori non hanno categorie FITAV.' });
    }
    if (target.is_amatore) {
      return res.status(400).json({ error: 'I tiratori Amatori non hanno categorie FITAV.' });
    }
    const shooterCode = String(target.shooter_code || '').trim().toUpperCase();
    if (!shooterCode) {
      return res.status(400).json({ error: 'Codice tiratore FITAV mancante.' });
    }

    const { rows: schedRows } = await pool.query(
      `SELECT id, effective_date FROM scheduled_category_updates WHERE user_id = $1 AND status = 'pending' LIMIT 1`,
      [userId]
    );
    if (schedRows.length > 0) {
      return res.json({
        success: true,
        updated: false,
        protected: true,
        discipline_categories: target.discipline_categories || '',
        category: target.category || '',
        message: 'Cambio categoria programmato attivo: le categorie non sono state sovrascritte.',
      });
    }

    const fitavDir = await getFitavDirectoryCache(Boolean(req.body?.forceRefresh));
    const fitavEntry = fitavDir.byCode.get(shooterCode);
    if (!fitavEntry) {
      return res.status(404).json({ error: `Codice ${shooterCode} non trovato nella Banca Dati FITAV.` });
    }

    const rawDiscCats = String(fitavEntry.disciplineCategories || '').replace(/\s+/g, ' ').trim().toUpperCase();
    if (!rawDiscCats) {
      return res.status(404).json({ error: 'Nessuna categoria presente su FITAV per questo tiratore.' });
    }

    if (areDisciplineCategoriesEquivalentBackend(target.discipline_categories, rawDiscCats)) {
      return res.json({
        success: true,
        updated: false,
        protected: false,
        discipline_categories: target.discipline_categories || rawDiscCats,
        category: target.category || '',
        message: 'Le categorie sono già allineate alla Banca Dati FITAV.',
      });
    }

    const discMap = parseDisciplineCategoriesMapBackend(rawDiscCats);
    const derivedCat = discMap.get('FO') || discMap.get('PC') || Array.from(discMap.values())[0] || target.category || '2*';

    await pool.query(
      'UPDATE users SET discipline_categories = $1, category = $2 WHERE id = $3',
      [rawDiscCats, derivedCat, userId]
    );

    res.json({
      success: true,
      updated: true,
      protected: false,
      previous_discipline_categories: target.discipline_categories || '',
      discipline_categories: rawDiscCats,
      category: derivedCat,
      message: 'Discipline Categories aggiornate dalla Banca Dati FITAV.',
    });
  } catch (err: any) {
    console.error('FITAV single sync categories error:', err);
    res.status(500).json({ error: err?.message || 'Errore durante l\'aggiornamento da FITAV' });
  }
});

let isFitavSyncCheckRunning = false;

const buildLiveFitavSyncReportResponse = async (reportRow: any) => {
  if (!reportRow) return null;
  let storedItems: any[] = [];
  try {
    storedItems = JSON.parse(reportRow.items_json || '[]');
    if (!Array.isArray(storedItems)) storedItems = [];
  } catch {
    storedItems = [];
  }

  // Reconcile stored items against live DB so already-applied or deleted shooters disappear immediately
  const [{ rows: liveUsers }, { rows: societiesList }, { rows: pendingSchedRows }] = await Promise.all([
    pool.query(
      `SELECT id, name, surname, shooter_code, society, email, birth_date, qualification, category, discipline_categories, is_cacciatore
       FROM users
       WHERE role != 'society'`
    ),
    pool.query('SELECT name, code FROM societies ORDER BY name ASC'),
    pool.query(`SELECT DISTINCT user_id FROM scheduled_category_updates WHERE status = 'pending'`),
  ]);
  const pendingScheduledUserIds = new Set<number>(pendingSchedRows.map((r: any) => Number(r.user_id)));
  const dbByCode = new Map<string, any>();
  for (const u of liveUsers) {
    const code = String(u.shooter_code || '').trim().toUpperCase();
    if (code) dbByCode.set(code, u);
  }

  const liveItems: any[] = [];
  let liveTotalNew = 0;
  let liveTotalUpdates = 0;
  let liveTotalProtected = 0;

  for (const item of storedItems) {
    const code = String(item?.shooter_code || '').trim().toUpperCase();
    if (!code) continue;
    const existing = dbByCode.get(code);

    if (item.status === 'new') {
      if (existing) continue; // Already imported!
      // Shooter code always governs identity: drop legacy homonym warnings where archive user had a different code
      const homHasCode = Boolean(String(item.possibleHomonym?.shooter_code || '').trim());
      const cleanedItem = homHasCode
        ? { ...item, possibleHomonym: null, selected: true }
        : item;
      liveTotalNew++;
      liveItems.push(cleanedItem);
      continue;
    }

    if (item.status === 'update') {
      if (!existing || existing.is_cacciatore) continue;
      const hasPendingSchedule = pendingScheduledUserIds.has(Number(existing.id));
      const matchedSocietyName = item.society_matched ? item.society : null;
      const recalculatedChanges = buildFitavDiffChangesBackend(
        existing,
        {
          birthDate: normalizeBirthDateFitavBackend(item.birth_date || '') || '',
          rawDiscCats: String(item.discipline_categories || '').replace(/\s+/g, ' ').trim().toUpperCase(),
          qualification: String(item.qualification || '').trim().toUpperCase(),
          society: String(item.society || '').trim(),
          matchedSocietyName,
          name: String(item.name || '').trim().toUpperCase(),
          surname: String(item.surname || '').trim().toUpperCase(),
        },
        societiesList,
        hasPendingSchedule
      );
      if (hasPendingSchedule && item.discipline_categories && !areDisciplineCategoriesEquivalentBackend(existing.discipline_categories, item.discipline_categories)) {
        liveTotalProtected++;
      }
      if (recalculatedChanges.length === 0) continue; // Already updated!
      liveTotalUpdates++;
      liveItems.push({
        ...item,
        hasPendingSchedule,
        changes: recalculatedChanges,
        existingUser: {
          id: existing.id,
          name: existing.name,
          surname: existing.surname,
          shooter_code: existing.shooter_code,
          society: existing.society,
          email: existing.email,
          birth_date: normalizeBirthDateFitavBackend(existing.birth_date || '') || '',
          qualification: existing.qualification || '',
          discipline_categories: existing.discipline_categories || '',
        },
      });
    }
  }

  return {
    id: reportRow.id,
    checked_at: reportRow.checked_at,
    notified_at: reportRow.notified_at,
    trigger_type: reportRow.trigger_type,
    total_app_shooters: Number(reportRow.total_app_shooters || 0),
    total_app_societies: Number(reportRow.total_app_societies || 0),
    total_new: liveTotalNew,
    total_updates: liveTotalUpdates,
    total_protected: liveTotalProtected,
    total_pending: liveTotalNew + liveTotalUpdates,
    snapshot_total_new: Number(reportRow.total_new || 0),
    snapshot_total_updates: Number(reportRow.total_updates || 0),
    snapshot_total_protected: Number(reportRow.total_protected || 0),
    items: liveItems,
  };
};

const runWeeklyFitavSyncCheck = async (opts?: {
  triggerType?: 'weekly' | 'manual';
  forceRefresh?: boolean;
  sendNotifications?: boolean;
  host?: string;
}) => {
  if (isFitavSyncCheckRunning) {
    throw new Error('Una verifica con la Banca Dati FITAV è già in corso. Riprova tra qualche secondo.');
  }
  isFitavSyncCheckRunning = true;
  const triggerType = opts?.triggerType || 'weekly';
  try {
    const [{ rows: dbUsers }, { rows: societiesList }, { rows: societyUsers }, { rows: pendingSchedRows }, fitavDir] = await Promise.all([
      pool.query(
        `SELECT id, name, surname, shooter_code, society, email, birth_date, qualification, category, discipline_categories, is_cacciatore
         FROM users
         WHERE role != 'society'`
      ),
      pool.query('SELECT name, code FROM societies ORDER BY name ASC'),
      pool.query(`SELECT name, society, shooter_code FROM users WHERE role = 'society'`),
      pool.query(`SELECT DISTINCT user_id FROM scheduled_category_updates WHERE status = 'pending'`),
      getFitavDirectoryCache(Boolean(opts?.forceRefresh ?? true)),
    ]);

    const pendingScheduledUserIds = new Set<number>(pendingSchedRows.map((r: any) => Number(r.user_id)));
    const dbByCode = new Map<string, any>();
    const dbByName = new Map<string, any[]>();
    const usedEmails = new Set<string>();

    for (const u of dbUsers) {
      if (u.email) usedEmails.add(String(u.email).trim().toLowerCase());
      const code = String(u.shooter_code || '').trim().toUpperCase();
      if (code) dbByCode.set(code, u);

      const sn = normalizeFitavPersonName(`${u.surname || ''} ${u.name || ''}`);
      const ns = normalizeFitavPersonName(`${u.name || ''} ${u.surname || ''}`);
      if (sn) {
        const list = dbByName.get(sn) || [];
        list.push(u);
        dbByName.set(sn, list);
      }
      if (ns && ns !== sn) {
        const list = dbByName.get(ns) || [];
        list.push(u);
        dbByName.set(ns, list);
      }
    }

    // Resolve all FITAV society codes belonging to societies registered in the app
    const appSocietyCodes = new Map<string, string>(); // FITAV code -> App society name
    for (const soc of societiesList) {
      const socName = String(soc.name || '').trim();
      if (!socName) continue;
      const explicitCode = String(soc.code || '').trim().toUpperCase();
      if (explicitCode && (fitavDir.asdByCode.has(explicitCode) || fitavDir.bySocietyCode.has(explicitCode))) {
        appSocietyCodes.set(explicitCode, socName);
        continue;
      }
      // Fallback: society account shooter_code
      const matchingSocUser = societyUsers.find(
        (su: any) => String(su.society || su.name || '').trim().toUpperCase() === socName.toUpperCase()
      );
      const suCode = String(matchingSocUser?.shooter_code || '').trim().toUpperCase();
      if (suCode && (fitavDir.asdByCode.has(suCode) || fitavDir.bySocietyCode.has(suCode))) {
        appSocietyCodes.set(suCode, socName);
        continue;
      }
      // Fallback: stripped name match
      const strippedTarget = stripSocietyPrefixesBackend(socName);
      if (strippedTarget.length >= 3) {
        for (const asd of fitavDir.asdByCode.values()) {
          const strippedAsd = stripSocietyPrefixesBackend(asd.name);
          if (strippedAsd && strippedAsd === strippedTarget) {
            appSocietyCodes.set(asd.code, socName);
            break;
          }
        }
      }
    }

    const items: any[] = [];
    let totalUpdates = 0;
    let totalNew = 0;
    let totalProtected = 0;
    let totalAppShootersChecked = 0;

    // Part A: Check ALL existing non-cacciatore shooters in app for diffs against FITAV
    for (const existing of dbUsers) {
      if (existing.is_cacciatore) continue;
      const code = String(existing.shooter_code || '').trim().toUpperCase();
      if (!code) continue;
      totalAppShootersChecked++;
      const entry = fitavDir.byCode.get(code);
      if (!entry) continue;

      const { surname, name } = splitFitavFullNameBackend(entry.fullName, entry.shooterCode);
      const asdEntry = entry.societyCode ? fitavDir.asdByCode.get(entry.societyCode) : undefined;
      const cleanAsdName = asdEntry?.name || '';
      const matchByCode = entry.societyCode ? matchSocietyNameBackend(entry.societyCode, societiesList) : { matchedName: null };
      const matchByName = !matchByCode.matchedName && cleanAsdName
        ? matchSocietyNameBackend(cleanAsdName, societiesList)
        : { matchedName: null };
      const matchedSocietyName = matchByCode.matchedName || matchByName.matchedName || null;
      const society = matchedSocietyName || cleanAsdName || entry.societyCode || '';
      const societyRaw = cleanAsdName
        ? (entry.societyCode ? `${cleanAsdName} (${entry.societyCode})` : cleanAsdName)
        : entry.societyCode;
      const birthDate = normalizeBirthDateFitavBackend(entry.birthDate);
      const rawDiscCats = String(entry.disciplineCategories || '').replace(/\s+/g, ' ').trim().toUpperCase();
      const discMap = parseDisciplineCategoriesMapBackend(rawDiscCats);
      const mainCategory = discMap.get('FO') || discMap.get('PC') || Array.from(discMap.values())[0] || '';
      const qualification = getAutoQualification(birthDate || null, null, name) || '';
      const hasPendingSchedule = pendingScheduledUserIds.has(Number(existing.id));

      if (hasPendingSchedule && rawDiscCats && !areDisciplineCategoriesEquivalentBackend(existing.discipline_categories, rawDiscCats)) {
        totalProtected++;
      }

      const changes = buildFitavDiffChangesBackend(
        existing,
        {
          birthDate,
          rawDiscCats,
          qualification,
          society,
          matchedSocietyName,
          name,
          surname,
        },
        societiesList,
        hasPendingSchedule
      );

      if (changes.length > 0) {
        totalUpdates++;
        items.push({
          fitavId: entry.fitavId,
          status: 'update',
          changes,
          hasPendingSchedule,
          shooter_code: entry.shooterCode,
          fullName: entry.fullName,
          surname,
          name,
          society,
          society_code: entry.societyCode,
          society_raw: societyRaw,
          society_matched: Boolean(matchedSocietyName),
          region: asdEntry?.region || '',
          birth_date: birthDate,
          qualification,
          discipline_categories: rawDiscCats,
          category: mainCategory,
          email: existing.email || '',
          alreadyExists: true,
          existingUser: {
            id: existing.id,
            name: existing.name,
            surname: existing.surname,
            shooter_code: existing.shooter_code,
            society: existing.society,
            email: existing.email,
            birth_date: normalizeBirthDateFitavBackend(existing.birth_date || '') || '',
            qualification: existing.qualification || '',
            discipline_categories: existing.discipline_categories || '',
          },
          possibleHomonym: null,
          selected: true,
        });
      }
    }

    // Part B: Find ALL new shooters registered in FITAV under any society present in the app
    const seenNewCodes = new Set<string>();
    for (const [socCode, appSocName] of appSocietyCodes.entries()) {
      const entries = fitavDir.bySocietyCode.get(socCode);
      if (!entries) continue;
      for (const entry of entries) {
        if (!entry.shooterCode || dbByCode.has(entry.shooterCode) || seenNewCodes.has(entry.shooterCode)) continue;
        seenNewCodes.add(entry.shooterCode);

        const { surname, name } = splitFitavFullNameBackend(entry.fullName, entry.shooterCode);
        const asdEntry = entry.societyCode ? fitavDir.asdByCode.get(entry.societyCode) : undefined;
        const cleanAsdName = asdEntry?.name || '';
        const societyRaw = cleanAsdName
          ? (entry.societyCode ? `${cleanAsdName} (${entry.societyCode})` : cleanAsdName)
          : entry.societyCode;
        const birthDate = normalizeBirthDateFitavBackend(entry.birthDate);
        const rawDiscCats = String(entry.disciplineCategories || '').replace(/\s+/g, ' ').trim().toUpperCase();
        const discMap = parseDisciplineCategoriesMapBackend(rawDiscCats);
        const mainCategory = discMap.get('FO') || discMap.get('PC') || Array.from(discMap.values())[0] || '';
        const qualification = getAutoQualification(birthDate || null, null, name) || '';

        let possibleHomonym: any = null;
        const normKey1 = normalizeFitavPersonName(`${surname} ${name}`);
        const normKey2 = normalizeFitavPersonName(`${name} ${surname}`);
        const homCandidates = (dbByName.get(normKey1) || dbByName.get(normKey2) || [])
          .filter((u: any) => !String(u.shooter_code || '').trim());
        if (homCandidates.length > 0) possibleHomonym = homCandidates[0];

        const suggestedEmail = makeFitavPlaceholderEmail(entry.shooterCode);
        usedEmails.add(suggestedEmail);

        totalNew++;
        items.push({
          fitavId: entry.fitavId,
          status: 'new',
          changes: [],
          hasPendingSchedule: false,
          shooter_code: entry.shooterCode,
          fullName: entry.fullName,
          surname,
          name,
          society: appSocName,
          society_code: entry.societyCode,
          society_raw: societyRaw,
          society_matched: true,
          region: asdEntry?.region || '',
          birth_date: birthDate,
          qualification,
          discipline_categories: rawDiscCats,
          category: mainCategory,
          email: suggestedEmail,
          alreadyExists: false,
          existingUser: null,
          possibleHomonym: possibleHomonym
            ? {
                id: possibleHomonym.id,
                name: possibleHomonym.name,
                surname: possibleHomonym.surname,
                shooter_code: possibleHomonym.shooter_code,
                society: possibleHomonym.society,
                email: possibleHomonym.email,
              }
            : null,
          selected: !possibleHomonym,
        });
      }
    }

    // Updates first, then new shooters alphabetically
    items.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'update' ? -1 : 1;
      return String(a.fullName || '').localeCompare(String(b.fullName || ''), 'it');
    });

    const { rows: insertedRows } = await pool.query(
      `INSERT INTO fitav_sync_reports (trigger_type, total_app_shooters, total_app_societies, total_new, total_updates, total_protected, items_json)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [triggerType, totalAppShootersChecked, appSocietyCodes.size, totalNew, totalUpdates, totalProtected, JSON.stringify(items)]
    );
    const savedReport = insertedRows[0];

    // Keep only the 15 most recent reports to keep DB lean
    await pool.query(
      `DELETE FROM fitav_sync_reports WHERE id NOT IN (SELECT id FROM fitav_sync_reports ORDER BY checked_at DESC LIMIT 15)`
    );

    let emailSent = false;
    let emailRecipients: string[] = [];

    if (opts?.sendNotifications) {
      const hasChanges = totalUpdates > 0 || totalNew > 0;
      const { rows: adminUsers } = await pool.query(
        `SELECT id, name, email, language FROM users WHERE role = 'admin'`
      );

      if (adminUsers.length > 0) {
        const adminIds = adminUsers.map((a: any) => a.id);
        const parts: string[] = [];
        if (totalUpdates > 0) parts.push(`${totalUpdates} da aggiornare`);
        if (totalNew > 0) parts.push(`${totalNew} nuovi`);
        const protectedNote = totalProtected > 0 ? ` (${totalProtected} protetti da cambio programmato)` : '';

        await sendPushNotification(
          adminIds,
          {
            it: hasChanges ? 'Allineamento FITAV disponibile' : 'Allineamento FITAV completato',
            en: hasChanges ? 'FITAV Alignment Available' : 'FITAV Alignment Complete',
          },
          {
            it: hasChanges
              ? `Trovati ${parts.join(' e ')} rispetto alla Banca Dati FITAV${protectedNote}. Apri Gestione Utenti per verificare.`
              : `Controllo settimanale completato: tutti i ${totalAppShootersChecked} tiratori e ${appSocietyCodes.size} società risultano allineati.`,
            en: hasChanges
              ? `Found ${totalUpdates} to update and ${totalNew} new shooters vs FITAV database. Open User Management to review.`
              : `Weekly check completed: all ${totalAppShootersChecked} shooters and ${appSocietyCodes.size} clubs are up to date.`,
          },
          '/admin'
        );
      }

      emailRecipients = getFitavWeeklyNotificationEmails();
      const sendResults = await Promise.all(
        emailRecipients.map((adminEmail) =>
          sendFitavWeeklyAlertEmail(
            adminEmail,
            'Admin',
            {
              totalUpdates,
              totalNew,
              totalProtected,
              totalAppShooters: totalAppShootersChecked,
              totalAppSocieties: appSocietyCodes.size,
              previewItems: items,
            },
            opts?.host,
            'it'
          )
        )
      );
      emailSent = sendResults.some(Boolean);

      if (emailSent || adminUsers.length > 0) {
        await pool.query(
          `UPDATE fitav_sync_reports SET notified_at = CURRENT_TIMESTAMP WHERE id = $1`,
          [savedReport.id]
        );
        savedReport.notified_at = new Date().toISOString();
      }
    }

    console.log(`✅ FITAV sync check (${triggerType}) completed: ${totalUpdates} updates, ${totalNew} new, ${totalProtected} protected (${totalAppShootersChecked} app shooters, ${appSocietyCodes.size} clubs)${opts?.sendNotifications ? ` | emailSent=${emailSent} to [${emailRecipients.join(', ')}]` : ''}.`);
    const reportResp = await buildLiveFitavSyncReportResponse(savedReport);
    return {
      ...reportResp,
      email_sent: emailSent,
      email_recipients: emailRecipients,
    };
  } finally {
    isFitavSyncCheckRunning = false;
  }
};

let lastFitavFailureReminderMondayMs = 0;

const sendFitavSyncFailureReminder = async (errorMessage: string, mondayMs: number) => {
  if (lastFitavFailureReminderMondayMs === mondayMs) return;
  lastFitavFailureReminderMondayMs = mondayMs;
  try {
    const { rows: adminUsers } = await pool.query(`SELECT id FROM users WHERE role = 'admin'`);
    if (adminUsers.length > 0) {
      await sendPushNotification(
        adminUsers.map((a: any) => a.id),
        {
          it: 'Verifica FITAV automatica non riuscita',
          en: 'Automatic FITAV Check Failed',
        },
        {
          it: 'Non è stato possibile completare l\'allineamento settimanale automatico con FITAV. Eseguilo manualmente da Gestione Utenti.',
          en: 'The weekly automatic FITAV alignment could not complete. Please run it manually from User Management.',
        },
        '/admin'
      );
    }
    if (isEmailConfigured()) {
      const recipients = getFitavWeeklyNotificationEmails();
      const safeErr = escapeHtml(errorMessage || 'Errore sconosciuto');
      const actionUrl = `${getSafeAppUrl()}/admin`;
      await Promise.all(
        recipients.map((to) =>
          sendAppEmail({
            from: getMailFrom(),
            replyTo: getMailReplyTo(),
            to,
            subject: 'Promemoria: verifica FITAV automatica non riuscita',
            html: `
              <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; background-color: #0f172a; color: #ffffff; padding: 28px; border-radius: 18px; border: 1px solid #1e293b;">
                <h1 style="color: #ea580c; text-transform: uppercase; font-weight: 900; margin: 0 0 8px 0; font-size: 18px;">Clay Performance</h1>
                <h2 style="color: #fbbf24; text-transform: uppercase; font-weight: 800; margin: 0 0 14px 0; font-size: 15px;">Promemoria Allineamento FITAV</h2>
                <p style="font-size: 13px; color: #cbd5e1; margin: 0 0 12px 0;">
                  Il controllo settimanale automatico del lunedì con la Banca Dati FITAV non è andato a buon fine. Esegui la verifica manualmente dalla console Admin → <strong>Gestione Utenti → Allineamento FITAV</strong>.
                </p>
                <p style="font-size: 11px; color: #94a3b8; background: #020617; border: 1px solid #1e293b; border-radius: 10px; padding: 10px 12px; margin: 0 0 20px 0;">
                  Dettaglio tecnico: ${safeErr}
                </p>
                <div style="text-align: center;">
                  <a href="${actionUrl}" style="display: inline-block; background-color: #ea580c; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 10px; font-weight: 900; font-size: 12px; text-transform: uppercase;">
                    Apri Console Admin
                  </a>
                </div>
              </div>
            `,
          }).catch((e: any) => console.error(`❌ Error sending FITAV failure reminder to ${to}:`, e?.message || e))
        )
      );
    }
  } catch (err: any) {
    console.error('Error sending FITAV failure reminder:', err?.message || err);
  }
};

const ensureWeeklyFitavSyncForCurrentWeek = async () => {
  if (isFitavSyncCheckRunning) return;
  const monday0800Rome = getMostRecentMonday0800Rome(new Date());
  // If ANY check (automatic weekly OR manual) already ran since Monday 08:00 Rome time, no reminder/run is needed
  const { rows } = await pool.query(
    `SELECT checked_at FROM fitav_sync_reports ORDER BY checked_at DESC LIMIT 1`
  );
  const lastCheckAt = rows.length > 0 && rows[0].checked_at ? new Date(rows[0].checked_at) : null;
  if (!lastCheckAt || lastCheckAt.getTime() < monday0800Rome.getTime()) {
    console.log(`ℹ️ Missing FITAV sync report since ${monday0800Rome.toISOString()} (last: ${lastCheckAt ? lastCheckAt.toISOString() : 'none'}). Running weekly check now...`);
    try {
      await runWeeklyFitavSyncCheck({ triggerType: 'weekly', forceRefresh: true, sendNotifications: true });
    } catch (err: any) {
      console.error('Automatic weekly FITAV sync failed:', err?.message || err);
      await sendFitavSyncFailureReminder(err?.message || 'Errore di connessione FITAV', monday0800Rome.getTime());
    }
  }
};

app.get('/api/admin/users/fitav-sync-report', authenticateToken, requireAdmin, async (_req: any, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT * FROM fitav_sync_reports ORDER BY checked_at DESC LIMIT 1`
    );
    if (rows.length === 0) {
      return res.json({ report: null, running: isFitavSyncCheckRunning });
    }
    const report = await buildLiveFitavSyncReportResponse(rows[0]);
    res.json({ report, running: isFitavSyncCheckRunning });
  } catch (err: any) {
    console.error('Error loading FITAV sync report:', err);
    res.status(500).json({ error: err?.message || 'Errore durante il caricamento del report di allineamento FITAV' });
  }
});

app.post('/api/admin/users/fitav-sync-run', authenticateToken, requireAdmin, async (req: any, res) => {
  try {
    const sendNotifications = Boolean(req.body?.sendNotifications);
    const report = await runWeeklyFitavSyncCheck({
      triggerType: req.body?.triggerType === 'weekly' ? 'weekly' : 'manual',
      forceRefresh: req.body?.forceRefresh !== false,
      sendNotifications,
      host: req.get('host'),
    });
    res.json({
      success: true,
      report,
      emailSent: Boolean(report?.email_sent),
      emailRecipients: report?.email_recipients || [],
    });
  } catch (err: any) {
    console.error('Error running manual FITAV sync check:', err);
    res.status(500).json({ error: err?.message || 'Errore durante la verifica con la Banca Dati FITAV' });
  }
});

app.post('/api/admin/users/import', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  const { users } = req.body;
  if (!Array.isArray(users)) return res.status(400).json({ error: 'Invalid data format' });

  const results = { created: 0, updated: 0, errors: 0 };
  const updatedDetails: any[] = [];
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    
    // Cache societies for faster lookup
    const { rows: societies } = await client.query("SELECT name, code FROM societies");
    const societyMap = new Map(societies.map(s => [s.code?.toLowerCase(), s.name]));

    for (const item of users) {
      let isRichFormat = false;
      let action: 'create' | 'update' = 'create';
      let existingUserId: number | null = null;
      let u: any = {};

      if (item && item.action && item.data) {
        isRichFormat = true;
        action = item.action;
        existingUserId = item.existingUserId || null;
        u = item.data;
      } else {
        u = item;
      }

      if (u.name) u.name = u.name.toUpperCase().trim();
      if (u.surname) u.surname = u.surname.toUpperCase().trim();
      if (u.society) u.society = u.society.toUpperCase().trim();
      if (u.original_club) u.original_club = u.original_club.toUpperCase().trim();

      if (!u.shooter_code) {
        results.errors++;
        continue;
      }

      if (!u.email) {
        const cleanName = (u.name || 'user').toLowerCase().replace(/\s+/g, '').replace(/[\s']/g, '');
        const cleanSurname = (u.surname || 'surname').toLowerCase().replace(/\s+/g, '').replace(/[\s']/g, '');
        u.email = `${cleanName}.${cleanSurname}@gmail.com`;
      }

      try {
        let societyName = u.society;
        if (societyName) {
          const checkCode = societyMap.get(societyName.toString().trim().toLowerCase());
          if (checkCode) {
            societyName = checkCode;
          }
        }
        if (u.society_code) {
          const foundName = societyMap.get(u.society_code.toString().toLowerCase());
          if (foundName) societyName = foundName;
        }

        // If society is importing, force their own society
        if (req.user.role === 'society') {
          societyName = req.user.society;
        }

        const finalQual = getAutoQualification(u.birth_date, u.qualification, u.name);

        let existingUserObj: any = null;
        let matchedByShooterCode = false;
        if (isRichFormat) {
          if (action === 'update' && existingUserId) {
            const { rows } = await client.query("SELECT * FROM users WHERE id = $1", [existingUserId]);
            if (rows.length > 0) {
              existingUserObj = rows[0];
              if (existingUserObj.shooter_code) {
                matchedByShooterCode = true;
              }
            }
          }
          // Se action === 'create', existingUserObj rimarrà null per consentire la creazione di un nuovo utente sdoppiato
        } else {
          // Se non è formato rich (import diretto), cerchiamo corrispondenze per codice o e-mail
          if (u.shooter_code) {
            const { rows } = await client.query("SELECT * FROM users WHERE LOWER(shooter_code) = LOWER($1)", [u.shooter_code]);
            if (rows.length > 0) {
              existingUserObj = rows[0];
              matchedByShooterCode = true;
            }
          }
          if (!existingUserObj && u.email) {
            const { rows } = await client.query("SELECT * FROM users WHERE LOWER(email) = LOWER($1)", [u.email]);
            if (rows.length > 0) existingUserObj = rows[0];
          }
        }

        if (existingUserObj) {
          const old = existingUserObj;

          if (req.user.role === 'society' && (old.role === 'admin' || (old.society && old.society !== req.user.society))) {
            results.errors++;
            continue;
          }

          // If the user already exists (matched by shooter_code), skip profile replacement to avoid losing
          // any custom changes, except that we allow updating qualification to 'LAD' if they match female names
          if (matchedByShooterCode) {
            const needsLadyUpgrade = (finalQual === 'LAD' && old.qualification !== 'LAD');
            if (needsLadyUpgrade) {
              await client.query("UPDATE users SET qualification = 'LAD' WHERE id = $1", [old.id]);
              results.updated++;
              updatedDetails.push({
                name: old.name,
                surname: old.surname,
                email: old.email,
                changes: [`Qualifica: '${old.qualification || "Nessuna"}' ➔ 'LAD' (Lady auto-aggiornamento)`]
              });
            } else {
              updatedDetails.push({
                name: old.name,
                surname: old.surname,
                email: old.email,
                changes: ["Profilo già esistente salvaguardato (nessuna modifica)"]
              });
            }
            continue; // Proceed to next import item
          }
          
          // Verifica se la password è stata cambiata rispetto al default iniziale impostato
          // (ovvero se la password NON coincide con il codice tiratore, 'ClayTracker123!', o 'Password123!')
          let hasChangedPassword = false;
          if (old.password) {
            const matchesCode = old.shooter_code ? bcrypt.compareSync(old.shooter_code, old.password) : false;
            const matchesDefaultSec = bcrypt.compareSync('ClayTracker123!', old.password);
            const matchesDefaultSec2 = bcrypt.compareSync('Password123!', old.password);
            if (!matchesCode && !matchesDefaultSec && !matchesDefaultSec2) {
              hasChangedPassword = true;
            }
          }

          // Verifica se l'email è stata già modificata/personalizzata dall'utente
          // (se è diversa dal formato predefinito nome.cognome@gmail.com o è già stata verificata)
          const cleanName = (old.name || 'user').toLowerCase().replace(/\s+/g, '').replace(/[\s']/g, '');
          const cleanSurname = (old.surname || 'surname').toLowerCase().replace(/\s+/g, '').replace(/[\s']/g, '');
          const defaultEmail = `${cleanName}.${cleanSurname}@gmail.com`;

          let hasChangedEmail = false;
          if (old.email && old.email.toLowerCase() !== defaultEmail.toLowerCase()) {
            hasChangedEmail = true;
          }
          if (old.email_verified) {
            hasChangedEmail = true;
          }

          // Regola: Se questi campi sono stati cambiati dal tiratore allora non toccarli. 
          // Se invece il campo password è vuoto [o non cambiato] e l'email è uguale allora procediamo con l'aggiornamento con le regole attuali.
          let targetEmail = old.email;
          let targetPassword = old.password;

          if (matchedByShooterCode) {
            // Se l'utente è stato riconosciuto tramite codice tiratore, non modifichiamo mai email e password
            // per evitare di sovrascrivere o resettare le credenziali che potrebbe aver cambiato o personalizzato.
          } else {
            if (!hasChangedEmail && u.email && u.email !== old.email) {
              targetEmail = u.email;
            }

            if (!hasChangedPassword && u.password) {
              const salt = bcrypt.genSaltSync(10);
              targetPassword = bcrypt.hashSync(u.password, salt);
            }
          }

          // Track detailed changes
          const changes: string[] = [];
          
          if (u.name && u.name !== old.name) {
            changes.push(`Nome: '${old.name || ""}' ➔ '${u.name}'`);
          }
          if (u.surname && u.surname !== old.surname) {
            changes.push(`Cognome: '${old.surname || ""}' ➔ '${u.surname}'`);
          }
          if (u.category && u.category !== old.category) {
            changes.push(`Categoria: '${old.category || "Nessuna"}' ➔ '${u.category}'`);
          }
          if (finalQual && finalQual !== old.qualification) {
            changes.push(`Qualifica: '${old.qualification || "Nessuna"}' ➔ '${finalQual}'`);
          }
          if (societyName && societyName !== old.society) {
            changes.push(`Società: '${old.society || "Nessuna"}' ➔ '${societyName}'`);
          }
          if (u.shooter_code !== undefined && u.shooter_code !== null && u.shooter_code !== old.shooter_code) {
            changes.push(`Codice Tiratore: '${old.shooter_code || "Nessuno"}' ➔ '${u.shooter_code}'`);
          }
          if (u.phone !== undefined && u.phone !== null && u.phone !== old.phone) {
            changes.push(`Telefono: '${old.phone || "Nessuno"}' ➔ '${u.phone}'`);
          }
          if (targetEmail !== old.email) {
            changes.push(`Email: '${old.email}' ➔ '${targetEmail}'`);
          }
          if (targetPassword !== old.password) {
            changes.push(`Password agganciata o aggiornata`);
          }
          if (u.discipline_categories !== undefined && u.discipline_categories !== null && u.discipline_categories !== old.discipline_categories) {
            changes.push(`Discipline Categories: '${old.discipline_categories || "Nessuna"}' ➔ '${u.discipline_categories}'`);
          }
          if (u.birth_date) {
            try {
              const oldBirth = old.birth_date ? new Date(old.birth_date).toISOString().split('T')[0] : '';
              const newBirth = new Date(u.birth_date).toISOString().split('T')[0];
              if (oldBirth !== newBirth) {
                changes.push(`Data di Nascita: '${oldBirth || "Nessuna"}' ➔ '${newBirth}'`);
              }
            } catch (_e) {
              // ignore date parsing error in comparison
            }
          }

          // Update profile, including email/password conditionally matching our target variables
          await client.query(
            "UPDATE users SET name = $1, surname = $2, category = $3, qualification = $4, society = $5, shooter_code = $6, birth_date = $7, phone = $8, is_international = $9, nationality = $10, international_id = $11, original_club = $12, email_verified = $13, email = $14, password = $15, discipline_categories = $16 WHERE id = $17",
            [
              u.name || old.name, u.surname || old.surname, u.category || old.category, finalQual || old.qualification, societyName || old.society, 
              u.shooter_code !== undefined ? u.shooter_code : old.shooter_code, 
              u.birth_date || old.birth_date, u.phone !== undefined ? u.phone : old.phone,
              u.is_international !== undefined ? !!u.is_international : !!old.is_international, 
              u.nationality !== undefined ? u.nationality : old.nationality, 
              u.international_id !== undefined ? u.international_id : old.international_id, 
              u.original_club !== undefined ? u.original_club : old.original_club, 
              u.email_verified !== undefined ? !!u.email_verified : !!old.email_verified,
              targetEmail,
              targetPassword,
              u.discipline_categories !== undefined ? u.discipline_categories : old.discipline_categories,
              old.id
            ]
          );
          results.updated++;
          updatedDetails.push({
            name: u.name || old.name,
            surname: u.surname || old.surname,
            email: targetEmail,
            changes: changes.length > 0 ? changes : ["Dati personali riallineati"]
          });
        } else {
          // Create new
          const requestedImportRole = u.role || 'user';
          const insertRole = req.user.role === 'admin'
            ? (requestedImportRole === 'admin' && !isSuperAdminUser(req.user) ? 'user' : requestedImportRole)
            : 'user';
          const rawInitialPass = u.password || crypto.randomBytes(10).toString('base64url');
          const salt = bcrypt.genSaltSync(10);
          const hash = bcrypt.hashSync(rawInitialPass, salt);
          await client.query(
            "INSERT INTO users (name, surname, email, password, role, category, qualification, society, shooter_code, birth_date, phone, status, is_international, nationality, international_id, original_club, email_verified, discipline_categories) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'active', $12, $13, $14, $15, $16, $17)",
            [
              u.name, u.surname, u.email, hash, insertRole, u.category, finalQual, societyName, u.shooter_code, u.birth_date || null, u.phone || null,
              !!u.is_international, u.nationality || null, u.international_id || null, u.original_club || null, !!u.email_verified,
              u.discipline_categories || null
            ]
          );
          results.created++;
        }
      } catch (err) {
        console.error('Error importing user:', u.email, err);
        results.errors++;
      }
    }
    
    await client.query('COMMIT');
    res.json({
      created: results.created,
      updated: results.updated,
      errors: results.errors,
      updatedDetails
    });
  } catch (err: any) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

app.post('/api/admin/users/auto-register-shooters', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  const { shooters } = req.body;
  if (!Array.isArray(shooters) || shooters.length === 0) {
    return res.status(400).json({ error: 'Nessun tiratore fornito per la registrazione.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const registered: any[] = [];

    const { rows: societies } = await client.query("SELECT name, code FROM societies");
    const societyMap = new Map(societies.map(s => [s.code?.toLowerCase(), s.name]));

    for (let i = 0; i < shooters.length; i++) {
      const s = shooters[i];
      const upperName = (s.name || '').toUpperCase().trim();
      const upperSurname = (s.surname || '').toUpperCase().trim();
      let shooterCode = (s.shooter_code || s.shooterCode || '').toUpperCase().trim();
      let societyName = (s.society || '').toUpperCase().trim();

      if (societyName) {
        const found = societyMap.get(societyName.toLowerCase());
        if (found) societyName = found;
      }

      // Check if user already exists by shooterCode
      let existingUser: any = null;
      if (shooterCode) {
        const { rows } = await client.query(
          "SELECT id, name, surname, shooter_code, society, category, qualification, email FROM users WHERE LOWER(shooter_code) = LOWER($1)",
          [shooterCode]
        );
        if (rows.length > 0) existingUser = rows[0];
      }

      // Or check by exact Name + Surname (unless caller explicitly wants to avoid matching homonyms)
      if (!existingUser && !s.skip_name_match && upperName && upperSurname) {
        const { rows } = await client.query(
          "SELECT id, name, surname, shooter_code, society, category, qualification, email FROM users WHERE UPPER(name) = $1 AND UPPER(surname) = $2",
          [upperName, upperSurname]
        );
        if (rows.length > 0) existingUser = rows[0];
      }

      if (existingUser) {
        registered.push({
          id: existingUser.id,
          name: existingUser.name,
          surname: existingUser.surname,
          shooter_code: existingUser.shooter_code,
          society: existingUser.society,
          category: existingUser.category,
          qualification: existingUser.qualification,
          email: existingUser.email,
          created: false
        });
        continue;
      }

      const rawCategoryUpper = String(s.category || '').toUpperCase().trim();
      const rawQualUpper = String(s.qualification || '').toUpperCase().trim();
      const isCacciatoreAuto = Boolean(s.is_cacciatore) || rawCategoryUpper.includes('CACCIATOR') || rawQualUpper.includes('CACCIATOR');
      const isAmatoreAuto = !isCacciatoreAuto && (Boolean(s.is_amatore) || rawCategoryUpper.includes('AMATOR') || rawQualUpper.includes('AMATOR'));

      // Auto-generate code if missing (or convert CT- for Cacciatore/Amatore)
      if (!shooterCode || (isCacciatoreAuto && /^CT-/i.test(shooterCode)) || (isAmatoreAuto && /^CT-/i.test(shooterCode))) {
        const rand = Math.round(100000 + Math.random() * 900000);
        shooterCode = isCacciatoreAuto ? `CAC-${rand}` : isAmatoreAuto ? `AMA-${rand}` : `CT-${rand}`;
      }

      // Ensure shooter_code uniqueness
      let codeAttempt = shooterCode;
      let suffix = 1;
      while (true) {
        const { rows: codeCheck } = await client.query(
          "SELECT id FROM users WHERE LOWER(shooter_code) = LOWER($1)",
          [codeAttempt]
        );
        if (codeCheck.length === 0) break;
        codeAttempt = `${shooterCode}-${suffix++}`;
      }
      shooterCode = codeAttempt;

      // Auto-generate email using the new @noemail.fitav.local placeholder rule
      const rawAutoEmail = (s.email || '').toLowerCase().trim();
      const usePlaceholder = isPlaceholderEmail(rawAutoEmail) || !rawAutoEmail.includes('@');
      let email = usePlaceholder ? makeFitavPlaceholderEmail(shooterCode) : rawAutoEmail;

      // Ensure email uniqueness
      let emailAttempt = email;
      let emailSuffix = 1;
      const [baseLocal, baseDomain] = email.split('@');
      while (true) {
        const { rows: emailCheck } = await client.query(
          "SELECT id FROM users WHERE LOWER(email) = LOWER($1)",
          [emailAttempt]
        );
        if (emailCheck.length === 0) break;
        emailAttempt = `${baseLocal}_${emailSuffix++}@${baseDomain}`;
      }
      email = emailAttempt;

      const finalCategory = isCacciatoreAuto ? 'Cacciatore' : isAmatoreAuto ? 'Amatore' : (s.category || '2*');
      const finalQualification = isCacciatoreAuto ? 'Cacciatori' : isAmatoreAuto ? 'Amatori' : (s.qualification || getAutoQualification(s.birth_date, null, upperName));
      const finalStatus = usePlaceholder ? 'preloaded' : 'active';
      const hash = usePlaceholder
        ? `!PRELOADED:${crypto.randomBytes(12).toString('hex')}`
        : bcrypt.hashSync(shooterCode, bcrypt.genSaltSync(10));

      const { rows: inserted } = await client.query(
        "INSERT INTO users (name, surname, email, password, role, category, qualification, society, shooter_code, status, email_verified, is_cacciatore, is_amatore, discipline_categories) VALUES ($1, $2, $3, $4, 'user', $5, $6, $7, $8, $9, false, $10, $11, $12) RETURNING id, name, surname, shooter_code, society, category, qualification, email, status, is_cacciatore, is_amatore",
        [upperName, upperSurname, email, hash, finalCategory, finalQualification, societyName || null, shooterCode, finalStatus, isCacciatoreAuto, isAmatoreAuto, (isCacciatoreAuto || isAmatoreAuto) ? null : (s.discipline_categories || null)]
      );

      registered.push({
        id: inserted[0].id,
        name: inserted[0].name,
        surname: inserted[0].surname,
        shooter_code: inserted[0].shooter_code,
        society: inserted[0].society,
        category: inserted[0].category,
        qualification: inserted[0].qualification,
        email: inserted[0].email,
        status: inserted[0].status,
        is_cacciatore: inserted[0].is_cacciatore,
        is_amatore: inserted[0].is_amatore,
        created: true
      });
    }

    await client.query('COMMIT');
    res.json({ success: true, registered });
  } catch (err: any) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message || 'Errore durante la registrazione automatica dei tiratori.' });
  } finally {
    client.release();
  }
});

app.put('/api/admin/users/:id', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  if (req.user.role === 'society') {
    return res.status(403).json({
      error: 'Le società non possono modificare manualmente i dati dei tiratori. Usa "Aggiorna da FITAV" per sincronizzare le categorie.',
    });
  }

  const { 
    name, surname, email, role, password, category, qualification, society, shooter_code, avatar, birth_date, phone, status,
    is_international, is_cacciatore, is_amatore, nationality, international_id, original_club, email_verified, language,
    shotgun_brand, shotgun_model, cartridge_brand, cartridge_model, discipline_categories
  } = req.body;
  
  const finalQualification = getAutoQualification(birth_date, qualification, name);

  const requestedRole = role !== undefined && role !== null && String(role).trim() !== '' ? String(role).trim() : null;
  if (requestedRole && !['user', 'society', 'admin'].includes(requestedRole)) {
    return res.status(400).json({ error: 'Ruolo non valido.' });
  }

  // Enforce unique shooter_code on update if provided
  if (shooter_code) {
    try {
      const { rows: existingWithCode } = await pool.query(
        "SELECT id FROM users WHERE LOWER(shooter_code) = LOWER($1) AND id <> $2",
        [shooter_code, req.params.id]
      );
      if (existingWithCode.length > 0) {
        return res.status(400).json({ error: 'Un utente con questo codice tiratore/società esiste già.' });
      }
    } catch {
      // Ignore database errors
    }
  }

  const upperName = name ? name.toUpperCase().trim() : "";
  const upperSurname = surname ? surname.toUpperCase().trim() : "";
  const upperSociety = society ? society.toUpperCase().trim() : null;
  const upperOriginalClub = original_club ? original_club.toUpperCase().trim() : null;

  try {
    const userCheck = await pool.query(
      "SELECT role, is_super_admin, society, email_verified, status, name, email, phone, language, shooter_code, discipline_categories, category, is_cacciatore, is_amatore FROM users WHERE id = $1",
      [req.params.id]
    );
    if (userCheck.rows.length === 0) return res.status(404).json({ error: 'User not found' });

    const targetUser = userCheck.rows[0];
    const targetIsSuperAdmin = isSuperAdminUser(targetUser);
    const requesterIsSuperAdmin = isSuperAdminUser(req.user);

    if (targetIsSuperAdmin && !requesterIsSuperAdmin) {
      return res.status(403).json({ error: 'Solo il Super Admin può modificare questo account.' });
    }
    if (targetUser.role === 'admin' && !requesterIsSuperAdmin && String(req.params.id) !== String(req.user.id)) {
      return res.status(403).json({ error: 'Solo il Super Admin può modificare altri amministratori.' });
    }

    const finalRole = requestedRole || targetUser.role || 'user';
    if (targetIsSuperAdmin && finalRole !== 'admin') {
      return res.status(403).json({ error: 'Non è possibile modificare il ruolo del Super Admin.' });
    }
    if (!requesterIsSuperAdmin && requestedRole && requestedRole !== targetUser.role) {
      return res.status(403).json({ error: 'Solo il Super Admin può assegnare o modificare i ruoli degli utenti.' });
    }
    if (targetIsSuperAdmin && status && status !== 'active') {
      return res.status(403).json({ error: 'Non è possibile sospendere il Super Admin.' });
    }
    if ((finalRole === 'user' || finalRole === 'society') && !shooter_code) {
      return res.status(400).json({ error: 'Il campo codice tiratore/codice società è obbligatorio.' });
    }
    
    const oldStatus = targetUser.status;
    const targetEmailVerified = email_verified !== undefined ? !!email_verified : targetUser.email_verified;

    const effectiveRole = requesterIsSuperAdmin ? finalRole : targetUser.role;
    const effectiveSociety = upperSociety;
    const effectiveStatus = targetIsSuperAdmin ? 'active' : (status || targetUser.status || 'active');
    const effectiveShooterCode = shooter_code;
    const effectiveCategory = category;
    const effectiveIsCacciatore = !!is_cacciatore;
    const effectiveIsAmatore = !effectiveIsCacciatore && !!is_amatore;
    const effectiveDisciplineCategories = (effectiveIsCacciatore || effectiveIsAmatore) ? null : (discipline_categories || null);

    const effectiveEmail = (!email || isMaskedValue(email)) ? targetUser.email : String(email).trim();
    const effectivePhone = isMaskedValue(phone) ? (targetUser.phone || null) : (phone || null);

    if (password) {
      const salt = bcrypt.genSaltSync(10);
      const hash = bcrypt.hashSync(password, salt);
      await pool.query(
        "UPDATE users SET name = $1, surname = $2, email = $3, role = $4, password = $5, category = $6, qualification = $7, society = $8, shooter_code = $9, avatar = $10, birth_date = $11, phone = $12, status = $13, is_international = $14, is_cacciatore = $25, is_amatore = $27, nationality = $15, international_id = $16, original_club = $17, email_verified = $18, language = $20, shotgun_brand = $21, shotgun_model = $22, cartridge_brand = $23, cartridge_model = $24, discipline_categories = $26 WHERE id = $19",
        [
          upperName, upperSurname, effectiveEmail, effectiveRole, hash, effectiveCategory, finalQualification, effectiveSociety, effectiveShooterCode, avatar || null, birth_date || null, effectivePhone, effectiveStatus,
          !!is_international && !effectiveIsCacciatore && !effectiveIsAmatore, nationality || null, international_id || null, upperOriginalClub, targetEmailVerified,
          req.params.id, language || 'it',
          shotgun_brand || null, shotgun_model || null, cartridge_brand || null, cartridge_model || null,
          effectiveIsCacciatore, effectiveDisciplineCategories, effectiveIsAmatore
        ]
      );
    } else {
      await pool.query(
        "UPDATE users SET name = $1, surname = $2, email = $3, role = $4, category = $5, qualification = $6, society = $7, shooter_code = $8, avatar = $9, birth_date = $10, phone = $11, status = $12, is_international = $13, is_cacciatore = $24, is_amatore = $26, nationality = $14, international_id = $15, original_club = $16, email_verified = $17, language = $19, shotgun_brand = $20, shotgun_model = $21, cartridge_brand = $22, cartridge_model = $23, discipline_categories = $25 WHERE id = $18",
        [
          upperName, upperSurname, effectiveEmail, effectiveRole, effectiveCategory, finalQualification, effectiveSociety, effectiveShooterCode, avatar || null, birth_date || null, effectivePhone, effectiveStatus,
          !!is_international && !effectiveIsCacciatore && !effectiveIsAmatore, nationality || null, international_id || null, upperOriginalClub, targetEmailVerified,
          req.params.id, language || 'it',
          shotgun_brand || null, shotgun_model || null, cartridge_brand || null, cartridge_model || null,
          effectiveIsCacciatore, effectiveDisciplineCategories, effectiveIsAmatore
        ]
      );
    }

    // If the user's status was changed from pending to active, send them an email
    if (oldStatus === 'pending' && status === 'active') {
      const approvedEmail = effectiveEmail || userCheck.rows[0].email;
      const approvedName = upperName || userCheck.rows[0].name;
      const approvedLang = language || userCheck.rows[0].language || 'it';
      await sendUserApprovedEmail(approvedEmail, approvedName, approvedLang);
    }

    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

  app.get('/api/admin/team-stats', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  try {
    const search = req.query.search as string;
    const society = req.query.society as string;
    const rawDiscipline = req.query.discipline as string;
    const discipline = rawDiscipline ? normalizeDisciplineBackend(rawDiscipline) : '';
    const location = req.query.location as string;
    const year = req.query.year as string;

    let whereClauses: string[] = ["c.totalscore > 0"];
    let params: any[] = [];

    if (req.user.role === 'society') {
      whereClauses.push("u.society = $" + (params.length + 1));
      params.push(req.user.society);
    }

    if (search) {
      const searchParam = "%" + search.toLowerCase() + "%";
      whereClauses.push("(LOWER(u.name) LIKE $" + (params.length + 1) + 
                        " OR LOWER(u.surname) LIKE $" + (params.length + 1) + 
                        " OR LOWER(u.name || ' ' || u.surname) LIKE $" + (params.length + 1) + 
                        " OR LOWER(u.surname || ' ' || u.name) LIKE $" + (params.length + 1) + 
                        " OR LOWER(c.name) LIKE $" + (params.length + 1) + 
                        " OR LOWER(c.location) LIKE $" + (params.length + 1) + ")");
      params.push(searchParam);
    }

    if (society) {
      whereClauses.push("u.society = $" + (params.length + 1));
      params.push(society);
    }

    if (discipline) {
      whereClauses.push("c.discipline = $" + (params.length + 1));
      params.push(discipline);
    }

    if (location) {
      whereClauses.push("c.location = $" + (params.length + 1));
      params.push(location);
    }

    if (year) {
      whereClauses.push("EXTRACT(YEAR FROM c.date::TIMESTAMP) = $" + (params.length + 1));
      params.push(parseInt(year));
    }

    const whereString = whereClauses.length > 0 ? "WHERE " + whereClauses.join(" AND ") : "";

    let query = `
      WITH RankedScores AS (
        SELECT 
          u.id as user_id, 
          u.name, 
          u.surname, 
          u.category, 
          u.qualification,
          u.society,
          u.shooter_code,
          c.discipline,
          c.averageperseries,
          ROW_NUMBER() OVER (
            PARTITION BY u.id, c.discipline 
            ORDER BY c.averageperseries DESC
          ) as rank,
          COUNT(*) OVER (
            PARTITION BY u.id, c.discipline
          ) as total_recent_competitions
        FROM users u
        JOIN competitions c ON u.id = c.user_id
        ${whereString}
        AND c.discipline NOT IN ('MB', 'Make a Break', 'Make a Break (MB)')
        AND c.discipline NOT ILIKE '%make a break%'
        AND c.date >= TO_CHAR(CURRENT_DATE - INTERVAL '12 months', 'YYYY-MM-DD')
      )
      SELECT 
        user_id, 
        name, 
        surname, 
        category, 
        qualification,
        society,
        shooter_code,
        discipline,
        MAX(total_recent_competitions) as total_competitions,
        AVG(averageperseries) as avg_score
      FROM RankedScores
      WHERE rank <= 5
      GROUP BY user_id, name, surname, category, qualification, society, shooter_code, discipline
      ORDER BY surname, name, discipline
    `;

    const { rows } = await pool.query(query, params);
    const now = Date.now();
    const rowsWithStatus = rows.map(row => ({
      ...row,
      is_logged_in: activeUsers.has(row.user_id) && (now - activeUsers.get(row.user_id)!) < 5 * 60 * 1000
    }));
    res.json(rowsWithStatus);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/admin/filter-options', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  try {
    let whereClause = "WHERE c.totalscore > 0";
    let params: any[] = [];
    if (req.user.role === 'society') {
      whereClause = "JOIN users u ON c.user_id = u.id WHERE u.society = $1 AND c.totalscore > 0";
      params.push(req.user.society);
    }

    const disciplinesQuery = `SELECT DISTINCT discipline FROM competitions c ${whereClause} ORDER BY discipline`;
    const locationsQuery = `SELECT DISTINCT location FROM competitions c ${whereClause} ORDER BY location`;
    const yearsQuery = `SELECT DISTINCT EXTRACT(YEAR FROM date::TIMESTAMP) as year FROM competitions c ${whereClause} ORDER BY year DESC`;

    const [disciplinesRes, locationsRes, yearsRes] = await Promise.all([
      pool.query(disciplinesQuery, params),
      pool.query(locationsQuery, params),
      pool.query(yearsQuery, params)
    ]);

    const normalizedDisciplines = Array.from(
      new Set(
        disciplinesRes.rows
          .map(r => normalizeDisciplineBackend(r.discipline))
          .filter(d => d && d !== 'Allenamento' && d !== 'Allenamento / Pratica')
      )
    ).sort();

    res.json({
      disciplines: normalizedDisciplines,
      locations: locationsRes.rows.map(r => r.location).filter(Boolean),
      years: yearsRes.rows.map(r => r.year.toString()).filter(Boolean)
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/admin/all-results', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const search = req.query.search as string;
    const society = req.query.society as string;
    const rawDiscipline = req.query.discipline as string;
    const discipline = rawDiscipline ? normalizeDisciplineBackend(rawDiscipline) : '';
    const location = req.query.location as string;
    const year = req.query.year as string;
    const level = req.query.level as string;
    const category = req.query.category as string;
    const qualification = req.query.qualification as string;

    let whereClauses: string[] = [
      "c.totalscore > 0",
      "COALESCE(c.level, '') != 'Allenamento / Pratica'",
      "COALESCE(c.discipline, '') NOT IN ('Allenamento', 'Allenamento / Pratica')",
      "LOWER(COALESCE(c.name, '')) NOT LIKE '%allenamento%'"
    ];
    let params: any[] = [];

    if (req.user.role === 'society') {
      whereClauses.push("u.society = $" + (params.length + 1));
      params.push(req.user.society);
    }

    if (search) {
      const searchParam = "%" + search.toLowerCase() + "%";
      whereClauses.push("(LOWER(u.name) LIKE $" + (params.length + 1) + 
                        " OR LOWER(u.surname) LIKE $" + (params.length + 1) + 
                        " OR LOWER(u.name || ' ' || u.surname) LIKE $" + (params.length + 1) + 
                        " OR LOWER(u.surname || ' ' || u.name) LIKE $" + (params.length + 1) + 
                        " OR LOWER(c.name) LIKE $" + (params.length + 1) + 
                        " OR LOWER(c.location) LIKE $" + (params.length + 1) + ")");
      params.push(searchParam);
    }

    if (society) {
      whereClauses.push("u.society = $" + (params.length + 1));
      params.push(society);
    }

    if (discipline) {
      whereClauses.push("c.discipline = $" + (params.length + 1));
      params.push(discipline);
    }

    if (location) {
      whereClauses.push("c.location = $" + (params.length + 1));
      params.push(location);
    }

    if (year) {
      whereClauses.push("EXTRACT(YEAR FROM c.date::TIMESTAMP) = $" + (params.length + 1));
      params.push(parseInt(year));
    }

    if (level) {
      whereClauses.push("c.level = $" + (params.length + 1));
      params.push(level);
    }

    if (category) {
      whereClauses.push("u.category = $" + (params.length + 1));
      params.push(category);
    }

    if (qualification) {
      whereClauses.push("u.qualification = $" + (params.length + 1));
      params.push(qualification);
    }

    const whereString = whereClauses.length > 0 ? "WHERE " + whereClauses.join(" AND ") : "";

    // Get total count of distinct shooters
    const countQuery = `
      SELECT COUNT(DISTINCT u.id) 
      FROM competitions c
      JOIN users u ON c.user_id = u.id
      ${whereString}
    `;
    const countRes = await pool.query(countQuery, params);
    const total = parseInt(countRes.rows[0].count);

    // Get paginated results grouped by shooter
    const offset = (page - 1) * limit;
    const resultsQuery = `
      WITH recent_scores AS (
        SELECT 
          user_id,
          discipline,
          CASE 
            WHEN discipline = 'DCK' OR discipline = 'Doppietto Compak (DCK)' OR discipline LIKE '%Doppietto%' OR discipline LIKE '%DCK%' 
            THEN averageperseries / 2.0 
            ELSE averageperseries 
          END as averageperseries,
          ROW_NUMBER() OVER(PARTITION BY user_id, discipline ORDER BY averageperseries DESC) as rank
        FROM competitions
        WHERE level != 'Allenamento / Pratica' AND discipline != 'Allenamento' AND discipline != 'Allenamento / Pratica' AND totalscore > 0
          AND discipline NOT LIKE '%Make a Break%' AND discipline != 'Make a Break (MB)' AND discipline != 'MB'
          AND date::TIMESTAMP >= NOW() - INTERVAL '12 months'
      ),
      rte_stats AS (
        SELECT 
          user_id,
          MAX(rte) as rte,
          (ARRAY_AGG(count ORDER BY rte DESC))[1] as count
        FROM (
          SELECT 
            user_id,
            discipline,
            AVG(averageperseries) as rte,
            COUNT(*) as count
          FROM recent_scores
          WHERE rank <= 5
          GROUP BY user_id, discipline
        ) sub
        ${discipline ? "WHERE discipline = $" + (params.indexOf(discipline) + 1) : ""}
        GROUP BY user_id
      )
      SELECT 
        u.id as user_id,
        u.name as user_name, 
        u.surname as user_surname,
        u.society,
        u.category,
        u.qualification,
        u.shooter_code,
        u.avatar,
        COUNT(c.id) as total_competitions,
        SUM(c.totalscore) as total_score,
        SUM(c.totaltargets) as total_targets,
        COALESCE(r.rte, 0) as rte,
        COALESCE(r.count, 0) as rte_count
      FROM users u
      JOIN competitions c ON c.user_id = u.id
      LEFT JOIN rte_stats r ON r.user_id = u.id
      ${whereString}
      GROUP BY u.id, u.name, u.surname, u.society, u.category, u.qualification, u.shooter_code, u.avatar, r.rte, r.count
      ORDER BY 
        (CASE WHEN COALESCE(r.count, 0) >= 3 THEN 1 ELSE 0 END) DESC,
        rte DESC NULLS LAST, 
        (SUM(c.totalscore)::float / NULLIF(SUM(c.totaltargets), 0)) DESC NULLS LAST, 
        user_surname ASC, user_name ASC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `;
    const { rows } = await pool.query(resultsQuery, [...params, limit, offset]);
    
    const comps = rows.map((row: any) => ({
      userId: row.user_id,
      userName: row.user_name,
      userSurname: row.user_surname,
      society: row.society,
      category: row.category,
      qualification: row.qualification,
      shooter_code: row.shooter_code,
      avatar: row.avatar,
      totalCompetitions: parseInt(row.total_competitions),
      totalScore: parseInt(row.total_score),
      totalTargets: parseInt(row.total_targets),
      rte: parseFloat(row.rte),
      rteCount: parseInt(row.rte_count)
    }));

    res.json({ results: comps, total });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/admin/shooter-results/:userId', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  try {
    const userId = req.params.userId;
    const search = req.query.search as string;
    const society = req.query.society as string;
    const rawDiscipline = req.query.discipline as string;
    const discipline = rawDiscipline ? normalizeDisciplineBackend(rawDiscipline) : '';
    const location = req.query.location as string;
    const year = req.query.year as string;
    const level = req.query.level as string;

    let whereClauses: string[] = [
      "c.user_id = $1",
      "c.totalscore > 0",
      "COALESCE(c.level, '') != 'Allenamento / Pratica'",
      "COALESCE(c.discipline, '') NOT IN ('Allenamento', 'Allenamento / Pratica')",
      "LOWER(COALESCE(c.name, '')) NOT LIKE '%allenamento%'"
    ];
    let params: any[] = [userId];

    if (req.user.role === 'society') {
      whereClauses.push("(u.society = $" + (params.length + 1) + " OR c.location = $" + (params.length + 1) + ")");
      params.push(req.user.society);
    }

    if (search) {
      const searchParam = "%" + search.toLowerCase() + "%";
      whereClauses.push("(LOWER(u.name) LIKE $" + (params.length + 1) + 
                        " OR LOWER(u.surname) LIKE $" + (params.length + 1) + 
                        " OR LOWER(u.name || ' ' || u.surname) LIKE $" + (params.length + 1) + 
                        " OR LOWER(u.surname || ' ' || u.name) LIKE $" + (params.length + 1) + 
                        " OR LOWER(c.name) LIKE $" + (params.length + 1) + 
                        " OR LOWER(c.location) LIKE $" + (params.length + 1) + ")");
      params.push(searchParam);
    }

    if (society) {
      whereClauses.push("u.society = $" + (params.length + 1));
      params.push(society);
    }

    if (discipline) {
      whereClauses.push("c.discipline = $" + (params.length + 1));
      params.push(discipline);
    }

    if (location) {
      whereClauses.push("c.location = $" + (params.length + 1));
      params.push(location);
    }

    if (year) {
      whereClauses.push("EXTRACT(YEAR FROM c.date::TIMESTAMP) = $" + (params.length + 1));
      params.push(parseInt(year));
    }

    if (level) {
      whereClauses.push("c.level = $" + (params.length + 1));
      params.push(level);
    }

    const whereString = "WHERE " + whereClauses.join(" AND ");

    const safeParseJson = (val: any) => {
      if (val === null || val === undefined || val === '') return undefined;
      if (typeof val !== 'string') return val;
      try { return JSON.parse(val); } catch { return undefined; }
    };

    const resultsQuery = `
      SELECT 
        c.id,
        c.user_id,
        c.name,
        c.date,
        c.enddate,
        c.location,
        c.discipline,
        c.level,
        c.totalscore,
        c.totaltargets,
        c.averageperseries,
        c.position,
        c.cost,
        c.win,
        c.notes,
        c.weather,
        c.scores,
        c.detailedscores,
        c.series_fields,
        c.usedcartridges,
        c.chokes,
        c.event_id,
        c.shoot_off,
        c.team_id,
        c.team_name,
        c.ranking_preference,
        u.name as user_name, 
        u.surname as user_surname,
        u.society,
        u.category,
        u.qualification,
        u.shooter_code
      FROM competitions c
      JOIN users u ON c.user_id = u.id
      ${whereString}
      ORDER BY c.date DESC, c.id DESC
    `;
    const { rows } = await pool.query(resultsQuery, params);
    
    const comps = rows.map((row: any) => ({
      id: row.id,
      userId: row.user_id,
      userName: row.user_name,
      userSurname: row.user_surname,
      society: row.society,
      category: row.category,
      qualification: row.qualification,
      shooter_code: row.shooter_code,
      name: row.name,
      date: row.date,
      endDate: row.enddate,
      location: row.location,
      discipline: row.discipline,
      level: row.level,
      totalScore: row.totalscore,
      totalTargets: row.totaltargets,
      averagePerSeries: row.averageperseries,
      position: row.position,
      cost: row.cost,
      win: row.win,
      notes: row.notes,
      weather: safeParseJson(row.weather),
      scores: safeParseJson(row.scores) ?? [],
      detailedScores: safeParseJson(row.detailedscores),
      seriesFields: safeParseJson(row.series_fields),
      usedCartridges: safeParseJson(row.usedcartridges),
      chokes: safeParseJson(row.chokes),
      eventId: row.event_id,
      shootOff: row.shoot_off,
      teamId: row.team_id,
      teamName: row.team_name,
      ranking_preference: row.ranking_preference
    }));

    res.json(comps);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/competitions/:id/series-images', authenticateToken, async (req: any, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT c.user_id, c.seriesimages, u.society as owner_society
       FROM competitions c
       JOIN users u ON c.user_id = u.id
       WHERE c.id = $1`,
      [req.params.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Non trovato' });
    const row = rows[0];
    const hasAccess =
      req.user.role === 'admin' ||
      row.user_id === req.user.id ||
      (req.user.role === 'society' && row.owner_society === req.user.society);
    if (!hasAccess) return res.status(403).json({ error: 'Non autorizzato' });
    const stripped = stripSeriesImagesForList(row.seriesimages, req.params.id) || [];
    res.json({ seriesImages: stripped });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/admin/users/:id', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  try {
    if (req.user.role === 'society') {
      return res.status(403).json({ error: 'Solo l\'amministratore può eliminare gli utenti' });
    }
    
    const userCheck = await pool.query("SELECT role, email, is_super_admin FROM users WHERE id = $1", [req.params.id]);
    if (userCheck.rows.length === 0) return res.status(404).json({ error: 'User not found' });

    const target = userCheck.rows[0];
    if (isSuperAdminUser(target)) {
      return res.status(403).json({ error: 'Impossibile eliminare il Super Admin.' });
    }
    if (target.role === 'admin' && !isSuperAdminUser(req.user)) {
      return res.status(403).json({ error: 'Solo il Super Admin può eliminare un altro amministratore.' });
    }

    await pool.query("DELETE FROM users WHERE id = $1", [req.params.id]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/users/bulk-delete', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  try {
    if (req.user.role === 'society') {
      return res.status(403).json({ error: 'Solo l\'amministratore può eliminare gli utenti' });
    }
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'Nessun identificativo fornito' });
    }

    const requesterIsSuperAdmin = isSuperAdminUser(req.user);
    // Proteggiamo sempre il Super Admin; se il richiedente è Admin semplice proteggiamo anche tutti gli altri Admin
    const { rows: protectedUsers } = await pool.query(
      requesterIsSuperAdmin
        ? "SELECT id FROM users WHERE (COALESCE(is_super_admin, false) = true OR LOWER(email) = 'snecaj@gmail.com') AND id = ANY($1)"
        : "SELECT id FROM users WHERE (role = 'admin' OR COALESCE(is_super_admin, false) = true OR LOWER(email) = 'snecaj@gmail.com') AND id = ANY($1)",
      [ids]
    );
    const protectedIds = new Set(protectedUsers.map((u: any) => String(u.id)));
    const targetIds = ids.filter((id: any) => !protectedIds.has(String(id)));
    
    if (targetIds.length === 0) {
      return res.json({ success: true, count: 0 });
    }
    
    await pool.query("DELETE FROM users WHERE id = ANY($1)", [targetIds]);
    res.json({ success: true, count: targetIds.length });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/admin/users/:id/status', authenticateToken, requireAdmin, async (req: any, res) => {
  const { status } = req.body;
  if (!['active', 'suspended'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }

  try {
    const userCheck = await pool.query("SELECT email, role, is_super_admin FROM users WHERE id = $1", [req.params.id]);
    if (userCheck.rows.length === 0) return res.status(404).json({ error: 'User not found' });

    const target = userCheck.rows[0];
    if (isSuperAdminUser(target)) {
      return res.status(403).json({ error: 'Impossibile sospendere il Super Admin.' });
    }
    if (target.role === 'admin' && !isSuperAdminUser(req.user)) {
      return res.status(403).json({ error: 'Solo il Super Admin può sospendere o riattivare un amministratore.' });
    }

    await pool.query("UPDATE users SET status = $1 WHERE id = $2", [status, req.params.id]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/admin/export-all', authenticateToken, requireAdmin, async (_req, res) => {
  try {
    const compsRes = await pool.query("SELECT * FROM competitions");
    const cartsRes = await pool.query("SELECT * FROM cartridges");
    
    const competitions = compsRes.rows.map((row: any) => ({
      id: row.id,
      user_id: row.user_id,
      name: row.name,
      date: row.date,
      endDate: row.enddate,
      location: row.location,
      discipline: row.discipline,
      level: row.level,
      totalScore: row.totalscore,
      totalTargets: row.totaltargets,
      averagePerSeries: row.averageperseries,
      position: row.position,
      cost: row.cost,
      win: row.win,
      notes: row.notes,
      weather: row.weather ? JSON.parse(row.weather) : undefined,
      scores: JSON.parse(row.scores),
      detailedScores: row.detailedscores ? JSON.parse(row.detailedscores) : undefined,
      seriesImages: row.seriesimages ? JSON.parse(row.seriesimages) : undefined,
      seriesFields: row.series_fields ? JSON.parse(row.series_fields) : undefined,
      usedCartridges: row.usedcartridges ? JSON.parse(row.usedcartridges) : undefined,
      teamName: row.team_name
    }));

    const cartridges = cartsRes.rows.map((row: any) => ({
      id: row.id,
      user_id: row.user_id,
      purchaseDate: row.purchasedate,
      producer: row.producer,
      model: row.model,
      leadNumber: row.leadnumber,
      quantity: row.quantity,
      initialQuantity: row.initialquantity,
      cost: row.cost,
      armory: row.armory,
      imageUrl: row.imageurl
    }));

    res.json({ competitions, cartridges });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Societies Routes
app.get('/api/societies', authenticateToken, async (req: any, res) => {
  try {
    const isAdmin = req.user.role === 'admin';
    let query = `
      SELECT s.*, 
             EXISTS(SELECT 1 FROM users u WHERE u.role = 'society' AND u.society = s.name) as has_account
      FROM societies s 
    `;
    
    if (!isAdmin) {
      query += ` WHERE UPPER(s.name) != 'INTERNATIONAL SHOOTERS' `;
    }
    
    query += ` ORDER BY s.name ASC `;
    
    const { rows } = await pool.query(query);
    res.json(rows.map((row: any) => ({
      ...row,
      logo: stripLogoForList(row.logo, row.id),
      sponsor_logo: stripSponsorLogoForList(row.sponsor_logo, row.id),
    })));
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/societies/:id/logo', async (req: any, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).send('ID non valido');
  }
  try {
    const { rows } = await pool.query("SELECT logo FROM societies WHERE id = $1", [id]);
    if (rows.length === 0 || !rows[0].logo) {
      return res.status(404).send('Logo non trovato');
    }
    return sendMediaResponse(res, rows[0].logo, 'public, max-age=3600');
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/societies/:id/sponsor-logo', async (req: any, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).send('ID non valido');
  }
  try {
    const { rows } = await pool.query("SELECT sponsor_logo FROM societies WHERE id = $1", [id]);
    if (rows.length === 0 || !rows[0].sponsor_logo) {
      return res.status(404).send('Logo sponsor non trovato');
    }
    return sendMediaResponse(res, rows[0].sponsor_logo, 'public, max-age=3600');
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/societies', authenticateToken, requireAdmin, async (req, res) => {
  const { name, code, email, address, city, region, zip_code, phone, mobile, website, contact_name, logo, opening_hours, disciplines, lat, lng, google_maps_link, plan, sponsor_name, sponsor_url, sponsor_logo } = req.body;
  
  if (!name || !code) {
    return res.status(400).json({ error: 'Nome e Codice Società sono obbligatori' });
  }

  const sponsorCheck = normalizeSponsorFields(sponsor_name, sponsor_url);
  if (sponsorCheck.error) {
    return res.status(400).json({ error: sponsorCheck.error });
  }
  const sponsorLogoCheck = normalizeSponsorLogo(sponsor_logo);
  if (sponsorLogoCheck.error) {
    return res.status(400).json({ error: sponsorLogoCheck.error });
  }

  const upperName = name ? name.toUpperCase().trim() : "";
  const normalizedPlan = String(plan || 'base').trim().toLowerCase() === 'pro' ? 'pro' : 'base';

  try {
    const { rows } = await pool.query(
      "INSERT INTO societies (name, code, email, address, city, region, zip_code, phone, mobile, website, contact_name, logo, opening_hours, disciplines, lat, lng, google_maps_link, plan, sponsor_name, sponsor_url, sponsor_logo) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21) RETURNING id, plan, sponsor_name, sponsor_url, sponsor_logo",
      [upperName, code, email || null, address, city, region, zip_code, phone, mobile, website, contact_name, logo || null, opening_hours || null, normalizeSocietyDisciplinesBackend(disciplines), lat || null, lng || null, google_maps_link || null, normalizedPlan, sponsorCheck.sponsorName, sponsorCheck.sponsorUrl, sponsorLogoCheck.keepExisting ? null : sponsorLogoCheck.sponsorLogo]
    );
    if (normalizedPlan === 'pro') {
      await syncAllSocietyPlansToReleases();
    }
    res.json({
      ...rows[0],
      sponsor_logo: stripSponsorLogoForList(rows[0].sponsor_logo, rows[0].id),
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/admin/societies/:id', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  const { name, code, email, address, city, region, zip_code, zip, phone, mobile, website, contact_name, logo, opening_hours, disciplines, lat, lng, google_maps_link, plan, sponsor_name, sponsor_url, sponsor_logo } = req.body;
  const resolvedZip = zip_code !== undefined ? zip_code : zip;
  const isAdmin = req.user.role === 'admin';
  
  if (isAdmin && (!name || !code)) {
    return res.status(400).json({ error: 'Nome e Codice Società sono obbligatori' });
  }

  const hasPlanUpdate = isAdmin && plan !== undefined && plan !== null && String(plan).trim() !== '';
  const normalizedPlan = hasPlanUpdate
    ? (String(plan).trim().toLowerCase() === 'pro' ? 'pro' : 'base')
    : null;
  const hasSponsorUpdate = sponsor_name !== undefined || sponsor_url !== undefined;
  let sponsorCheck: { sponsorName: string | null; sponsorUrl: string | null; error?: string } = { sponsorName: null, sponsorUrl: null };
  if (hasSponsorUpdate) {
    sponsorCheck = normalizeSponsorFields(sponsor_name, sponsor_url);
    if (sponsorCheck.error) {
      return res.status(400).json({ error: sponsorCheck.error });
    }
  }
  const sponsorLogoCheck = normalizeSponsorLogo(sponsor_logo);
  if (sponsorLogoCheck.error) {
    return res.status(400).json({ error: sponsorLogoCheck.error });
  }

  try {
    let effectiveName = name ? String(name).toUpperCase().trim() : '';
    let effectiveCode = code ? String(code).trim() : '';
    let allowSponsorUpdate = isAdmin && hasSponsorUpdate;
    let allowSponsorLogoUpdate = isAdmin && !sponsorLogoCheck.keepExisting;

    if (!isAdmin) {
      const { rows } = await pool.query(
        "SELECT name, code, COALESCE(plan, 'base') AS plan FROM societies WHERE id = $1",
        [req.params.id]
      );
      if (
        rows.length === 0 ||
        String(rows[0].name || '').trim().toLowerCase() !== String(req.user.society || '').trim().toLowerCase()
      ) {
        return res.status(403).json({ error: 'Access denied' });
      }
      if (String(rows[0].plan || 'base').toLowerCase() !== 'pro') {
        return res.status(403).json({
          error: 'La modifica della scheda società è riservata al Piano PRO. Contatta l\'amministratore per l\'upgrade.',
        });
      }
      // Lock official name and FITAV code for society self-edits
      effectiveName = rows[0].name;
      effectiveCode = rows[0].code;
      allowSponsorUpdate = hasSponsorUpdate;
      allowSponsorLogoUpdate = !sponsorLogoCheck.keepExisting;
    }

    const isApiLogoRef = typeof logo === 'string' && logo.startsWith('/api/societies/');
    await pool.query(
      "UPDATE societies SET name = $1, code = $2, email = $3, address = $4, city = $5, region = $6, zip_code = $7, phone = $8, mobile = $9, website = $10, contact_name = $11, logo = CASE WHEN $19 THEN logo ELSE $12 END, opening_hours = $13, disciplines = $14, lat = $15, lng = $16, google_maps_link = $17, plan = CASE WHEN $20 THEN $21 ELSE plan END, sponsor_name = CASE WHEN $22 THEN $23 ELSE sponsor_name END, sponsor_url = CASE WHEN $22 THEN $24 ELSE sponsor_url END, sponsor_logo = CASE WHEN $25 THEN $26 ELSE sponsor_logo END WHERE id = $18",
      [effectiveName, effectiveCode, email || null, address, city, region, resolvedZip, phone, mobile, website, contact_name, isApiLogoRef ? null : (logo || null), opening_hours || null, normalizeSocietyDisciplinesBackend(disciplines), lat || null, lng || null, google_maps_link || null, req.params.id, isApiLogoRef, hasPlanUpdate, normalizedPlan || 'base', allowSponsorUpdate, sponsorCheck.sponsorName, sponsorCheck.sponsorUrl, allowSponsorLogoUpdate, sponsorLogoCheck.sponsorLogo]
    );
    let updatedReleases: any = undefined;
    if (hasPlanUpdate) {
      updatedReleases = await syncAllSocietyPlansToReleases();
    }
    res.json({ success: true, ...(updatedReleases ? { section_releases: updatedReleases } : {}) });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/society/sponsor', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  const sponsorCheck = normalizeSponsorFields(req.body?.sponsor_name, req.body?.sponsor_url);
  if (sponsorCheck.error) {
    return res.status(400).json({ error: sponsorCheck.error });
  }
  const sponsorLogoCheck = normalizeSponsorLogo(req.body?.sponsor_logo);
  if (sponsorLogoCheck.error) {
    return res.status(400).json({ error: sponsorLogoCheck.error });
  }

  const isAdmin = req.user.role === 'admin';
  try {
    let targetSoc: any = null;
    if (isAdmin && req.body?.society_id) {
      const socId = Number(req.body.society_id);
      if (!Number.isInteger(socId) || socId <= 0) {
        return res.status(400).json({ error: 'ID società non valido.' });
      }
      const { rows } = await pool.query(
        "SELECT id, name, COALESCE(plan, 'base') AS plan FROM societies WHERE id = $1 LIMIT 1",
        [socId]
      );
      targetSoc = rows[0] || null;
    } else {
      const societyName = String(req.user.society || '').trim();
      if (!societyName) {
        return res.status(400).json({ error: 'Società non associata all\'account.' });
      }
      const { rows } = await pool.query(
        "SELECT id, name, COALESCE(plan, 'base') AS plan FROM societies WHERE LOWER(TRIM(name)) = LOWER(TRIM($1)) LIMIT 1",
        [societyName]
      );
      targetSoc = rows[0] || null;
    }

    if (!targetSoc) {
      return res.status(404).json({ error: 'Società non trovata.' });
    }
    if (!isAdmin && String(targetSoc.plan || 'base').toLowerCase() !== 'pro') {
      return res.status(403).json({ error: 'Lo spazio Sponsor Ufficiale è riservato alle società con Piano PRO.' });
    }

    const { rows } = await pool.query(
      "UPDATE societies SET sponsor_name = $1, sponsor_url = $2, sponsor_logo = CASE WHEN $4 THEN $5 ELSE sponsor_logo END WHERE id = $3 RETURNING id, name, COALESCE(plan, 'base') AS plan, sponsor_name, sponsor_url, sponsor_logo",
      [sponsorCheck.sponsorName, sponsorCheck.sponsorUrl, targetSoc.id, !sponsorLogoCheck.keepExisting, sponsorLogoCheck.sponsorLogo]
    );
    res.json({
      success: true,
      society: {
        ...rows[0],
        sponsor_logo: stripSponsorLogoForList(rows[0].sponsor_logo, rows[0].id),
      },
    });
  } catch (err: any) {
    console.error('SOCIETY SPONSOR UPDATE ERROR:', err.message);
    res.status(500).json({ error: 'Errore nel salvataggio dello sponsor.' });
  }
});

app.get('/api/society/analytics', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  const isSuperAdmin = isSuperAdminUser(req.user);
  if (req.user.role === 'admin' && !isSuperAdmin) {
    return res.status(403).json({ error: 'Accesso riservato al Super Admin.' });
  }
  const requestedSociety = isSuperAdmin && typeof req.query?.society === 'string'
    ? req.query.society.trim()
    : '';
  const targetName = isSuperAdmin
    ? (requestedSociety || String(req.user.society || '').trim())
    : String(req.user.society || '').trim();

  if (!targetName) {
    return res.status(400).json({ error: 'Società non associata all\'account.' });
  }

  const rawYear = typeof req.query?.year === 'string' ? req.query.year.trim() : 'ALL';
  const selectedYear = /^\d{4}$/.test(rawYear) ? rawYear : 'ALL';

  const rawDiscipline = typeof req.query?.discipline === 'string' ? req.query.discipline.trim() : 'ALL';
  const selectedDiscipline =
    !rawDiscipline || rawDiscipline.toUpperCase() === 'ALL'
      ? 'ALL'
      : normalizeDisciplineBackend(rawDiscipline);

  try {
    const { rows: socRows } = await pool.query(
      `SELECT id, name, code, COALESCE(plan, 'base') AS plan, sponsor_name
       FROM societies
       WHERE LOWER(TRIM(name)) = LOWER(TRIM($1))
       LIMIT 1`,
      [targetName]
    );
    const society = socRows[0] || null;
    if (!isSuperAdmin && String(society?.plan || 'base').toLowerCase() !== 'pro') {
      return res.status(403).json({
        error: 'I KPI & Analytics avanzati sono riservati alle società con Piano PRO.',
      });
    }
    const socCode = society?.code ? String(society.code).trim() : '';

    // 1. Club shooters (non-society/non-admin)
    const { rows: shooters } = await pool.query(
      `SELECT id, name, surname, category, qualification, discipline_categories, is_cacciatore, is_amatore
       FROM users
       WHERE LOWER(TRIM(COALESCE(society, ''))) = LOWER(TRIM($1))
         AND role <> 'society'
         AND role <> 'admin'`,
      [targetName]
    );
    const totalShooters = shooters.length;

    // 2. Teams count
    const { rows: teamCountRows } = await pool.query(
      `SELECT COUNT(*)::INT AS cnt
       FROM teams
       WHERE LOWER(TRIM(COALESCE(society, ''))) = LOWER(TRIM($1))`,
      [targetName]
    );
    const totalTeams = Number(teamCountRows[0]?.cnt || 0);

    // 3. All competitions of shooters belonging to this club
    const { rows: allComps } = await pool.query(
      `SELECT c.id, c.user_id, c.name, c.date, c.discipline, c.level, c.status,
              c.totalscore, c.totaltargets, c.averageperseries,
              c.position, c.scores, c.category_at_time,
              u.name AS shooter_name, u.surname AS shooter_surname, u.category AS shooter_category
       FROM competitions c
       JOIN users u ON c.user_id = u.id
       WHERE LOWER(TRIM(COALESCE(u.society, ''))) = LOWER(TRIM($1))
         AND u.role <> 'society'
         AND u.role <> 'admin'
         AND c.totalscore > 0
       ORDER BY c.date ASC`,
      [targetName]
    );

    const isMakeABreakDisc = (disc: any): boolean => {
      const raw = String(disc || '').trim().toUpperCase();
      const norm = normalizeDisciplineBackend(disc).toUpperCase();
      return norm === 'MB' || raw === 'MB' || raw.includes('MAKE A BREAK');
    };

    const isDCKDisc = (disc: any): boolean => {
      const raw = String(disc || '').trim().toUpperCase();
      const norm = normalizeDisciplineBackend(disc).toUpperCase();
      return norm === 'DCK' || raw === 'DCK' || raw.includes('DOPPIETTO') || raw.includes('DCK');
    };

    const isTrainingComp = (level: any, disc: any): boolean => {
      const lvl = String(level || '').trim().toLowerCase();
      const d = String(disc || '').trim().toLowerCase();
      return lvl === 'allenamento / pratica' || d === 'allenamento' || d === 'allenamento / pratica';
    };

    const parseScoresArray = (rawScores: any): number[] => {
      try {
        const parsed = typeof rawScores === 'string' ? JSON.parse(rawScores) : rawScores;
        if (!Array.isArray(parsed)) return [];
        return parsed.map((v: any) => Number(v)).filter((n: number) => Number.isFinite(n));
      } catch {
        return [];
      }
    };

    // Normalize denominator so percentages never falsely exceed 100%:
    // - Make a Break (MB): scores are points up to 60 per 25-target series (not hits / 25)
    // - DCK (Doppietto Compak): 50 targets per series
    // - Standard disciplines: 25 targets per series (covers finalists who shot an extra 5th series
    //   while totaltargets remained set to the event's qualification target count)
    const getEffectiveTargets = (disc: any, rawTargets: number, scoreNums: number[]): number => {
      if (isMakeABreakDisc(disc)) {
        const seriesCount = scoreNums.length > 0
          ? scoreNums.length
          : Math.max(1, Math.ceil((rawTargets || 100) / 25));
        return seriesCount * 60;
      }
      const perSeries = isDCKDisc(disc) ? 50 : 25;
      const impliedFromSeries = scoreNums.length > 0 ? scoreNums.length * perSeries : 0;
      return Math.max(rawTargets, impliedFromSeries);
    };

    // 4. All hosted events for this club (with registrations & distinct participants with results)
    const hostedEventsSql = socCode
      ? `SELECT e.id, e.name, e.start_date, e.end_date, e.discipline, e.targets, e.status, e.is_public,
                (SELECT COUNT(DISTINCT c.user_id)::INT
                 FROM competitions c
                 WHERE c.event_id = e.id AND c.totalscore > 0) AS participants_with_results,
                (SELECT COUNT(*)::INT
                 FROM event_registrations er
                 WHERE er.event_id = e.id) AS registrations_count
         FROM events e
         WHERE LOWER(TRIM(COALESCE(e.location, ''))) = LOWER(TRIM($1))
            OR UPPER(TRIM(COALESCE(e.society_code, ''))) = UPPER(TRIM($2))
         ORDER BY e.start_date DESC, e.name ASC`
      : `SELECT e.id, e.name, e.start_date, e.end_date, e.discipline, e.targets, e.status, e.is_public,
                (SELECT COUNT(DISTINCT c.user_id)::INT
                 FROM competitions c
                 WHERE c.event_id = e.id AND c.totalscore > 0) AS participants_with_results,
                (SELECT COUNT(*)::INT
                 FROM event_registrations er
                 WHERE er.event_id = e.id) AS registrations_count
         FROM events e
         WHERE LOWER(TRIM(COALESCE(e.location, ''))) = LOWER(TRIM($1))
         ORDER BY e.start_date DESC, e.name ASC`;
    const { rows: allHostedEvents } = await pool.query(
      hostedEventsSql,
      socCode ? [targetName, socCode] : [targetName]
    );

    // Available years & disciplines from both shooter competitions and hosted events
    const yearSet = new Set<string>();
    const disciplineCounts = new Map<string, number>();
    for (const c of allComps) {
      const m = String(c.date || '').match(/^(\d{4})/);
      if (m) yearSet.add(m[1]);
      const nd = normalizeDisciplineBackend(c.discipline);
      if (nd) disciplineCounts.set(nd, (disciplineCounts.get(nd) || 0) + 1);
    }
    for (const ev of allHostedEvents) {
      const m = String(ev.start_date || '').match(/^(\d{4})/);
      if (m) yearSet.add(m[1]);
      const nd = normalizeDisciplineBackend(ev.discipline);
      if (nd && !disciplineCounts.has(nd)) disciplineCounts.set(nd, 0);
    }
    const availableYears = Array.from(yearSet).sort((a, b) => Number(b) - Number(a));
    const availableDisciplines = Array.from(disciplineCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'it'))
      .map(([d]) => d);

    const matchYear = (dateStr: any, y: string) =>
      y === 'ALL' || String(dateStr || '').startsWith(y);
    const matchDiscipline = (discStr: any, d: string) =>
      d === 'ALL' || normalizeDisciplineBackend(discStr) === d;

    const comps = allComps.filter(
      (c: any) => matchYear(c.date, selectedYear) && matchDiscipline(c.discipline, selectedDiscipline)
    );
    const prevYearStr = selectedYear !== 'ALL' ? String(Number(selectedYear) - 1) : null;
    const prevComps = prevYearStr
      ? allComps.filter(
          (c: any) => matchYear(c.date, prevYearStr) && matchDiscipline(c.discipline, selectedDiscipline)
        )
      : [];
    const hostedEvents = allHostedEvents.filter(
      (ev: any) => matchYear(ev.start_date, selectedYear) && matchDiscipline(ev.discipline, selectedDiscipline)
    );

    // Compute core KPIs
    let totalHits = 0;
    let totalTargets = 0;
    let podiums = 0;
    let wins = 0;
    const activeShooterIds = new Set<number>();

    const monthLabels = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
    const monthBuckets = new Map<string, { hits: number; targets: number; count: number; label: string; sortKey: string }>();
    const discBuckets = new Map<string, { hits: number; targets: number; count: number; isPointBased: boolean }>();
    const shooterBuckets = new Map<number, {
      userId: number;
      name: string;
      count: number;
      hits: number;
      targets: number;
      bestPct: number;
      podiums: number;
      wins: number;
    }>();

    const recordCandidates: Array<{
      score: number;
      targets: number;
      pct: number;
      shooterName: string;
      competitionName: string;
      date: string;
      discipline: string;
    }> = [];

    for (const c of comps) {
      const score = Number(c.totalscore || 0);
      const rawTargets = Number(c.totaltargets || 0);
      const scoreNums = parseScoresArray(c.scores);
      const disc = String(c.discipline || 'Altro').trim() || 'Altro';
      const isMB = isMakeABreakDisc(disc);
      const targets = getEffectiveTargets(disc, rawTargets, scoreNums);
      const pos = Number(c.position || 0);
      const isValidRatio = targets > 0 && score <= targets;
      const pct = isValidRatio ? (score / targets) * 100 : 0;
      const shooterName = `${c.shooter_surname || ''} ${c.shooter_name || ''}`.trim() || 'Tiratore';

      activeShooterIds.add(Number(c.user_id));
      if (isValidRatio) {
        totalHits += score;
        totalTargets += targets;
      }
      if (pos >= 1 && pos <= 3) podiums++;
      if (pos === 1) wins++;

      // Monthly bucket
      const dm = String(c.date || '').match(/^(\d{4})-(\d{2})/);
      if (dm) {
        const y = dm[1];
        const mIdx = Math.max(0, Math.min(11, Number(dm[2]) - 1));
        const key = selectedYear === 'ALL' ? `${y}-${dm[2]}` : dm[2];
        const label = selectedYear === 'ALL' ? `${monthLabels[mIdx]} ${y.slice(2)}` : monthLabels[mIdx];
        const prev = monthBuckets.get(key) || { hits: 0, targets: 0, count: 0, label, sortKey: `${y}-${dm[2]}` };
        prev.count++;
        if (isValidRatio) {
          prev.hits += score;
          prev.targets += targets;
        }
        monthBuckets.set(key, prev);
      }

      // Discipline bucket
      const dPrev = discBuckets.get(disc) || { hits: 0, targets: 0, count: 0, isPointBased: isMB };
      dPrev.count++;
      if (isValidRatio) {
        dPrev.hits += score;
        dPrev.targets += targets;
      }
      discBuckets.set(disc, dPrev);

      // Shooter bucket
      const sId = Number(c.user_id);
      const sPrev = shooterBuckets.get(sId) || {
        userId: sId,
        name: shooterName,
        count: 0,
        hits: 0,
        targets: 0,
        bestPct: 0,
        podiums: 0,
        wins: 0,
      };
      sPrev.count++;
      if (isValidRatio) {
        sPrev.hits += score;
        sPrev.targets += targets;
        if (pct > sPrev.bestPct) sPrev.bestPct = pct;
      }
      if (pos >= 1 && pos <= 3) sPrev.podiums++;
      if (pos === 1) sPrev.wins++;
      shooterBuckets.set(sId, sPrev);

      // Record candidates: official competitions (no training, no MB, no draft) with >= 100 targets,
      // ranked by average per 100 targets (score / effectiveTargets * 100)
      const isOfficialRecord =
        !isTrainingComp(c.level, disc) &&
        !isMB &&
        String(c.status || '').toLowerCase() !== 'draft' &&
        isValidRatio &&
        targets >= 100;
      if (isOfficialRecord) {
        recordCandidates.push({
          score,
          targets,
          pct: Number(pct.toFixed(1)),
          shooterName,
          competitionName: c.name,
          date: c.date,
          discipline: disc,
        });
      }
    }

    // Compute official RTE per shooter (normalized onto /25 scale):
    // - Exclude training ('Allenamento / Pratica', 'Allenamento'), Make a Break ('MB'), drafts, and score <= 0
    // - Rolling last 12 months when selectedYear === 'ALL'; selected season year otherwise
    // - Normalize DCK (Doppietto Compak) by dividing averageperseries by 2.0
    // - Per (user_id, discipline): average of the best 5 scores
    // - Qualified if count >= 3 in that discipline, Provisional otherwise
    const now = new Date();
    const twelveMonthsAgo = new Date(now);
    twelveMonthsAgo.setFullYear(now.getFullYear() - 1);

    const rteWindow = selectedYear === 'ALL' ? 'LAST_12_MONTHS' : 'SEASON_YEAR';
    const rteSourceComps = selectedYear === 'ALL'
      ? allComps.filter((c: any) => {
          const dt = new Date(c.date);
          return (
            !Number.isNaN(dt.getTime()) &&
            dt >= twelveMonthsAgo &&
            matchDiscipline(c.discipline, selectedDiscipline)
          );
        })
      : comps;

    const rteByUserDisc = new Map<number, Map<string, number[]>>();
    for (const c of rteSourceComps) {
      if (isTrainingComp(c.level, c.discipline)) continue;
      if (isMakeABreakDisc(c.discipline)) continue;
      if (String(c.status || '').toLowerCase() === 'draft') continue;
      const score = Number(c.totalscore || 0);
      if (score <= 0) continue;

      const scoreNums = parseScoresArray(c.scores);
      const storedAvg = Number(c.averageperseries || 0);
      const rawAvg = storedAvg > 0
        ? storedAvg
        : (scoreNums.length > 0 ? score / scoreNums.length : 0);
      if (!Number.isFinite(rawAvg) || rawAvg <= 0) continue;

      const isDCK = isDCKDisc(c.discipline);
      const normAvg = isDCK ? rawAvg / 2.0 : rawAvg;
      if (normAvg > 25) continue;

      const uid = Number(c.user_id);
      const discKey = normalizeDisciplineBackend(c.discipline) || String(c.discipline || 'Altro').trim();
      let userMap = rteByUserDisc.get(uid);
      if (!userMap) {
        userMap = new Map<string, number[]>();
        rteByUserDisc.set(uid, userMap);
      }
      const list = userMap.get(discKey) || [];
      list.push(normAvg);
      userMap.set(discKey, list);
    }

    const bestRteByUser = new Map<number, {
      rte: number;
      rteCount: number;
      rteDiscipline: string;
      rteQualified: boolean;
    }>();

    for (const [uid, discMap] of rteByUserDisc.entries()) {
      let best: { rte: number; rteCount: number; rteDiscipline: string; rteQualified: boolean } | null = null;
      for (const [discKey, scoresList] of discMap.entries()) {
        const sorted = [...scoresList].sort((a, b) => b - a);
        const topFive = sorted.slice(0, 5);
        const rte = topFive.reduce((sum, v) => sum + v, 0) / topFive.length;
        const rteCount = sorted.length;
        const rteQualified = rteCount >= 3;
        if (
          !best ||
          rte > best.rte ||
          (rte === best.rte && rteCount > best.rteCount)
        ) {
          best = { rte, rteCount, rteDiscipline: discKey, rteQualified };
        }
      }
      if (best) bestRteByUser.set(uid, best);
    }

    const avgPercentage = totalTargets > 0 ? Number(((totalHits / totalTargets) * 100).toFixed(1)) : 0;

    let prevYearAvgPercentage: number | null = null;
    if (prevComps.length > 0) {
      let ph = 0;
      let pt = 0;
      for (const pc of prevComps) {
        const s = Number(pc.totalscore || 0);
        const scoreNums = parseScoresArray(pc.scores);
        const t = getEffectiveTargets(pc.discipline, Number(pc.totaltargets || 0), scoreNums);
        if (t > 0 && s <= t) {
          ph += s;
          pt += t;
        }
      }
      if (pt > 0) prevYearAvgPercentage = Number(((ph / pt) * 100).toFixed(1));
    }

    const monthlyTrend =
      selectedYear === 'ALL'
        ? Array.from(monthBuckets.values())
            .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
            .slice(-12)
            .map((b) => ({
              label: b.label,
              avgPct: b.targets > 0 ? Number(((b.hits / b.targets) * 100).toFixed(1)) : 0,
              competitions: b.count,
            }))
        : monthLabels.map((lbl, idx) => {
            const key = String(idx + 1).padStart(2, '0');
            const b = monthBuckets.get(key);
            return {
              label: lbl,
              avgPct: b && b.targets > 0 ? Number(((b.hits / b.targets) * 100).toFixed(1)) : null,
              competitions: b ? b.count : 0,
            };
          });

    const byDiscipline = Array.from(discBuckets.entries())
      .map(([discipline, d]) => ({
        discipline,
        count: d.count,
        hits: d.hits,
        targets: d.targets,
        avgPct: d.targets > 0 ? Number(((d.hits / d.targets) * 100).toFixed(1)) : 0,
        isPointBased: d.isPointBased,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    const CATEGORY_RANK: Record<string, number> = {
      E: 4,
      '1*': 3,
      '2*': 2,
      '3*': 1,
      Cacciatore: 0,
    };
    const CATEGORY_ORDER = ['E', '1*', '2*', '3*', 'Cacciatore', 'N/D'];

    const getBestCategoryFromDisciplineCategories = (rawDiscCats: any): string | null => {
      if (!rawDiscCats) return null;
      let best: string | null = null;
      let bestRank = -1;
      for (const token of String(rawDiscCats).split(/[\s,]+/)) {
        const [, rawCat] = token.split(':');
        if (!rawCat || !rawCat.trim()) continue;
        const normalized = normalizeCategoryBackend(rawCat);
        const rank = CATEGORY_RANK[normalized] ?? -1;
        if (rank > bestRank) {
          bestRank = rank;
          best = normalized;
        }
      }
      return best;
    };

    const resolveShooterCategory = (s: any, discFilter: string): string => {
      if (s.is_cacciatore) return 'Cacciatore';
      if (s.is_amatore) return 'Amatore';
      if (discFilter !== 'ALL') {
        const discCat = getCategoryForDisciplineBackend(s.discipline_categories, discFilter);
        return discCat ? normalizeCategoryBackend(discCat) : 'N/D';
      }
      const bestFromDiscCats = getBestCategoryFromDisciplineCategories(s.discipline_categories);
      return bestFromDiscCats || 'N/D';
    };

    const catBuckets = new Map<string, number>();
    for (const s of shooters) {
      const cat = resolveShooterCategory(s, selectedDiscipline);
      catBuckets.set(cat, (catBuckets.get(cat) || 0) + 1);
    }
    const byCategory = Array.from(catBuckets.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => {
        const ai = CATEGORY_ORDER.indexOf(a.category);
        const bi = CATEGORY_ORDER.indexOf(b.category);
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi) || b.count - a.count;
      })
      .slice(0, 8);

    const topShooters = Array.from(shooterBuckets.values())
      .map((s) => {
        const rteInfo = bestRteByUser.get(s.userId);
        return {
          name: s.name,
          competitions: s.count,
          avgPct: s.targets > 0 ? Number(((s.hits / s.targets) * 100).toFixed(1)) : 0,
          bestPct: Number(s.bestPct.toFixed(1)),
          podiums: s.podiums,
          wins: s.wins,
          rte: rteInfo ? Number(rteInfo.rte.toFixed(2)) : null,
          rteCount: rteInfo ? rteInfo.rteCount : 0,
          rteDiscipline: rteInfo ? rteInfo.rteDiscipline : null,
          rteQualified: rteInfo ? rteInfo.rteQualified : false,
        };
      })
      .sort((a, b) => {
        const qDiff = (b.rteQualified ? 1 : 0) - (a.rteQualified ? 1 : 0);
        if (qDiff !== 0) return qDiff;
        const hasDiff = (b.rte !== null ? 1 : 0) - (a.rte !== null ? 1 : 0);
        if (hasDiff !== 0) return hasDiff;
        const rteDiff = (b.rte ?? 0) - (a.rte ?? 0);
        if (rteDiff !== 0) return rteDiff;
        const avgDiff = b.avgPct - a.avgPct;
        if (avgDiff !== 0) return avgDiff;
        return b.competitions - a.competitions || a.name.localeCompare(b.name, 'it');
      })
      .slice(0, 5);

    const eventAttendance = hostedEvents.map((ev: any) => {
      const participantsWithResults = Number(ev.participants_with_results || 0);
      const registrationsCount = Number(ev.registrations_count || 0);
      return {
        id: ev.id,
        name: ev.name,
        start_date: ev.start_date,
        end_date: ev.end_date,
        discipline: ev.discipline,
        targets: Number(ev.targets || 0),
        status: ev.status,
        is_public: Boolean(ev.is_public),
        participantsWithResults,
        registrationsCount,
        hasResults: participantsWithResults > 0,
      };
    });

    const hostedEventsWithResults = eventAttendance.filter((e: any) => e.hasResults).length;
    const hostedEventsWithoutResults = eventAttendance.length - hostedEventsWithResults;
    const totalEventRegistrations = eventAttendance.reduce((sum: number, e: any) => sum + e.registrationsCount, 0);

    const topScores = recordCandidates
      .sort((a, b) => {
        if (b.pct !== a.pct) return b.pct - a.pct;
        if (b.targets !== a.targets) return b.targets - a.targets;
        return String(b.date || '').localeCompare(String(a.date || ''));
      })
      .slice(0, 3);

    res.json({
      meta: {
        societyName: society?.name || targetName,
        societyCode: socCode || null,
        societyPlan: String(society?.plan || 'base').toLowerCase(),
        selectedYear,
        availableYears,
        selectedDiscipline,
        availableDisciplines,
        rteWindow,
        generatedAt: new Date().toISOString(),
      },
      summary: {
        totalShooters,
        activeShooters: activeShooterIds.size,
        participationRate: totalShooters > 0 ? Math.round((activeShooterIds.size / totalShooters) * 100) : 0,
        totalCompetitions: comps.length,
        totalHits,
        totalTargets,
        avgPercentage,
        prevYearAvgPercentage,
        podiums,
        wins,
        totalTeams,
        hostedEventsTotal: eventAttendance.length,
        hostedEventsWithResults,
        hostedEventsWithoutResults,
        totalEventRegistrations,
      },
      monthlyTrend,
      byDiscipline,
      byCategory,
      topShooters,
      records: {
        bestScore: topScores[0] || null,
        topScores,
      },
      eventAttendance,
    });
  } catch (err: any) {
    console.error('SOCIETY ANALYTICS ERROR:', err.message);
    res.status(500).json({ error: 'Errore nel calcolo dei KPI società.' });
  }
});

app.get('/api/society/export', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  const isAdmin = req.user.role === 'admin';
  const requestedSociety = isAdmin && typeof req.query?.society === 'string'
    ? req.query.society.trim()
    : '';
  const targetName = (isAdmin ? (requestedSociety || String(req.user.society || '').trim()) : String(req.user.society || '').trim());

  if (!targetName) {
    return res.status(400).json({ error: 'Società non associata all\'account.' });
  }

  try {
    const { rows: socRows } = await pool.query(
      `SELECT id, name, code, email, address, city, region, zip_code, phone, mobile, website,
              contact_name, opening_hours, disciplines, lat, lng, google_maps_link,
              COALESCE(plan, 'base') AS plan, sponsor_name, sponsor_url
       FROM societies
       WHERE LOWER(TRIM(name)) = LOWER(TRIM($1))
       LIMIT 1`,
      [targetName]
    );
    const society = socRows[0] || null;
    const socCode = society?.code ? String(society.code).trim() : '';

    const { rows: shooters } = await pool.query(
      `SELECT id, name, surname, email, phone, shooter_code, category, qualification, birth_date,
              status, COALESCE(email_verified, false) AS email_verified, created_at
       FROM users
       WHERE LOWER(TRIM(COALESCE(society, ''))) = LOWER(TRIM($1))
         AND role <> 'society'
         AND role <> 'admin'
       ORDER BY LOWER(TRIM(surname)) ASC, LOWER(TRIM(name)) ASC`,
      [targetName]
    );

    const { rows: teams } = await pool.query(
      `SELECT t.id, t.name, t.type, t.team_type, t.size, t.society, t.competition_name,
              t.discipline, t.date, t.location, t.targets, t.is_sent, t.created_at,
              COALESCE(
                (SELECT ARRAY_AGG(TRIM(COALESCE(u.surname, '') || ' ' || COALESCE(u.name, '')) ORDER BY u.surname, u.name)
                 FROM team_members tm
                 JOIN users u ON u.id = tm.user_id
                 WHERE tm.team_id = t.id),
                ARRAY[]::TEXT[]
              ) AS members
       FROM teams t
       WHERE LOWER(TRIM(COALESCE(t.society, ''))) = LOWER(TRIM($1))
       ORDER BY t.created_at DESC, t.name ASC`,
      [targetName]
    );

    const eventsQuery = socCode
      ? `SELECT id, name, type, visibility, discipline, location, region, society_code, targets,
                start_date, end_date, start_time, end_time, cost, status, ranking_logic,
                has_society_ranking, has_team_ranking, is_management_enabled, is_public, is_odt_public, notes
         FROM events
         WHERE LOWER(TRIM(COALESCE(location, ''))) = LOWER(TRIM($1))
            OR UPPER(TRIM(COALESCE(society_code, ''))) = UPPER(TRIM($2))
         ORDER BY start_date DESC, name ASC`
      : `SELECT id, name, type, visibility, discipline, location, region, society_code, targets,
                start_date, end_date, start_time, end_time, cost, status, ranking_logic,
                has_society_ranking, has_team_ranking, is_management_enabled, is_public, is_odt_public, notes
         FROM events
         WHERE LOWER(TRIM(COALESCE(location, ''))) = LOWER(TRIM($1))
         ORDER BY start_date DESC, name ASC`;
    const eventsParams = socCode ? [targetName, socCode] : [targetName];
    const { rows: events } = await pool.query(eventsQuery, eventsParams);

    const { rows: results } = await pool.query(
      `SELECT c.id, c.name, c.date, c.enddate, c.location, c.discipline, c.level,
              c.totalscore, c.totaltargets, c.averageperseries, c.position, c.shoot_off,
              c.scores, c.team_name, c.category_at_time, c.qualification_at_time,
              c.status, c.notes,
              u.id AS shooter_id, u.name AS shooter_name, u.surname AS shooter_surname, u.shooter_code
       FROM competitions c
       JOIN users u ON c.user_id = u.id
       WHERE LOWER(TRIM(COALESCE(u.society, ''))) = LOWER(TRIM($1))
         AND u.role <> 'society'
         AND c.totalscore > 0
       ORDER BY c.date DESC, c.totalscore DESC`,
      [targetName]
    );

    res.json({
      meta: {
        exportType: 'society_only',
        societyName: society?.name || targetName,
        societyCode: socCode || null,
        exportedAt: new Date().toISOString(),
        counts: {
          shooters: shooters.length,
          teams: teams.length,
          events: events.length,
          results: results.length,
        },
      },
      society,
      shooters: shooters.map(s => maskUserContactsForResponse(s, req.user.id)),
      teams,
      events,
      results,
    });
  } catch (err: any) {
    console.error('SOCIETY EXPORT ERROR:', err.message);
    res.status(500).json({ error: 'Errore durante l\'esportazione dei dati società.' });
  }
});

app.put('/api/admin/societies/:id/plan', authenticateToken, requireAdmin, async (req: any, res) => {
  const id = Number(req.params.id);
  const rawPlan = String(req.body?.plan || '').trim().toLowerCase();

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID società non valido.' });
  }
  if (rawPlan !== 'base' && rawPlan !== 'pro') {
    return res.status(400).json({ error: 'Piano non valido. Usa "base" oppure "pro".' });
  }

  try {
    const { rows } = await pool.query(
      "UPDATE societies SET plan = $1 WHERE id = $2 RETURNING id, name, code, plan",
      [rawPlan, id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Società non trovata.' });
    }
    const sectionReleases = await syncAllSocietyPlansToReleases();
    res.json({ success: true, society: rows[0], section_releases: sectionReleases });
  } catch (err: any) {
    console.error('ADMIN SOCIETY PLAN UPDATE ERROR:', err.message);
    res.status(500).json({ error: 'Errore durante l\'aggiornamento del piano società.' });
  }
});

app.delete('/api/admin/societies/:id', authenticateToken, requireAdmin, async (req, res) => {
  try {
    await pool.query("DELETE FROM societies WHERE id = $1", [req.params.id]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/societies/import', authenticateToken, requireAdmin, async (req: any, res) => {
  const { societies } = req.body;
  if (!Array.isArray(societies)) return res.status(400).json({ error: 'Invalid data format' });

  const results = { created: 0, updated: 0, skipped: 0, errors: 0 };
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    
    for (const s of societies) {
      if (!s.name || !s.code) {
        results.errors++;
        continue;
      }

      s.name = s.name.toUpperCase().trim();

      try {
        // Find society by code
        const { rows: existing } = await client.query(
          "SELECT * FROM societies WHERE LOWER(TRIM(code)) = LOWER(TRIM($1))", 
          [s.code]
        );
        
        if (existing.length > 0) {
          const e = existing[0];
          const updateFields = [];
          const updateParams = [];
          
          const fieldsMap = [
            { key: 'name', val: s.name },
            { key: 'email', val: s.email },
            { key: 'website', val: s.website },
            { key: 'address', val: s.address },
            { key: 'city', val: s.city },
            { key: 'region', val: s.region },
            { key: 'zip_code', val: s.zip || s.zip_code },
            { key: 'phone', val: s.phone },
            { key: 'mobile', val: s.mobile },
            { key: 'disciplines', val: normalizeSocietyDisciplinesBackend(s.disciplines) },
            { key: 'lat', val: s.lat },
            { key: 'lng', val: s.lng }
          ];

          for (const field of fieldsMap) {
            const dbVal = e[field.key];
            const newVal = field.val;
            // Update only if database value is null or empty, and new value is provided
            if ((dbVal === null || String(dbVal).trim() === '') && newVal !== undefined && newVal !== null && String(newVal).trim() !== '') {
              updateFields.push(`${field.key} = $${updateParams.length + 1}`);
              updateParams.push(newVal);
            }
          }

          if (updateFields.length > 0) {
            updateParams.push(e.id);
            await client.query(
              `UPDATE societies SET ${updateFields.join(', ')} WHERE id = $${updateParams.length}`,
              updateParams
            );
            results.updated++;
          } else {
            results.skipped++;
          }
        } else {
          // Create new if not found by code
          await client.query(
            "INSERT INTO societies (name, code, email, website, address, city, region, zip_code, phone, mobile, disciplines, lat, lng) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)",
            [
              s.name, s.code, s.email || null, s.website || null, s.address || null, 
              s.city || null, s.region || null, s.zip || s.zip_code || null, s.phone || null, 
              s.mobile || null, normalizeSocietyDisciplinesBackend(s.disciplines), 
              s.lat ? parseFloat(s.lat) : null, s.lng ? parseFloat(s.lng) : null
            ]
          );
          results.created++;
        }
      } catch (err) {
        console.error('Error importing society:', s.name, err);
        results.errors++;
      }
    }
    
    await client.query('COMMIT');
    res.json(results);
  } catch (err: any) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

app.post('/api/admin/societies/update-codes', authenticateToken, requireAdmin, async (req: any, res) => {
  const { updates } = req.body;
  if (!Array.isArray(updates)) return res.status(400).json({ error: 'Invalid data format' });

  const results = { updated: 0, skipped: 0, errors: 0 };
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    
    for (const u of updates) {
      if (!u.name || !u.code) {
        results.errors++;
        continue;
      }

      try {
        const { rowCount } = await client.query(
          "UPDATE societies SET code = $1 WHERE LOWER(TRIM(name)) = LOWER(TRIM($2)) AND (code IS NULL OR code = '')",
          [u.code, u.name]
        );
        
        if ((rowCount || 0) > 0) {
          results.updated++;
        } else {
          // Check if it already has the same code or name doesn't exist or already has a different code
          results.skipped++;
        }
      } catch (err) {
        console.error('Error updating society code:', u.name, err);
        results.errors++;
      }
    }
    
    await client.query('COMMIT');
    res.json(results);
  } catch (err: any) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

const ITALIAN_REGION_NAMES = new Set([
  'ABRUZZO',
  'BASILICATA',
  'CALABRIA',
  'CAMPANIA',
  'EMILIA ROMAGNA',
  'EMILIA-ROMAGNA',
  'FRIULI VENEZIA GIULIA',
  'FRIULI-VENEZIA GIULIA',
  'LAZIO',
  'LIGURIA',
  'LOMBARDIA',
  'MARCHE',
  'MOLISE',
  'PIEMONTE',
  'PUGLIA',
  'SARDEGNA',
  'SICILIA',
  'TOSCANA',
  'TRENTINO ALTO ADIGE',
  'TRENTINO-ALTO ADIGE',
  'ALTO ADIGE',
  'TRENTINO',
  'UMBRIA',
  "VALLE D'AOSTA",
  'VALLE DAOSTA',
  'VENETO',
]);

const isItalianRegionNameBackend = (raw: string | null | undefined): boolean => {
  const clean = String(raw || '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (!clean) return false;
  if (ITALIAN_REGION_NAMES.has(clean)) return true;
  const noHyphen = clean.replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
  return ITALIAN_REGION_NAMES.has(noHyphen);
};

const computeFitavSocietiesSyncPlan = async (forceRefresh = false) => {
  const [socRes, fitavDir, usersCountRes, eventsCountRes, teamsCountRes, compsCountRes, challengesCountRes, eventTeamsCountRes, friendlyCountRes] = await Promise.all([
    pool.query(`
      SELECT s.*,
             EXISTS(
               SELECT 1 FROM users u
               WHERE u.role = 'society' AND LOWER(TRIM(u.society)) = LOWER(TRIM(s.name))
             ) AS has_account
      FROM societies s
      ORDER BY s.name ASC
    `),
    getFitavDirectoryCache(forceRefresh),
    pool.query(`
      SELECT LOWER(TRIM(society)) AS key, COUNT(*)::int AS cnt
      FROM users
      WHERE role != 'society' AND society IS NOT NULL AND TRIM(society) != ''
      GROUP BY LOWER(TRIM(society))
    `),
    pool.query(`
      SELECT LOWER(TRIM(location)) AS key, COUNT(*)::int AS cnt
      FROM events
      WHERE location IS NOT NULL AND TRIM(location) != ''
      GROUP BY LOWER(TRIM(location))
    `),
    pool.query(`
      SELECT LOWER(TRIM(society)) AS key, COUNT(*)::int AS cnt
      FROM teams
      WHERE society IS NOT NULL AND TRIM(society) != ''
      GROUP BY LOWER(TRIM(society))
    `),
    pool.query(`
      SELECT LOWER(TRIM(location)) AS key, COUNT(*)::int AS cnt
      FROM competitions
      WHERE location IS NOT NULL AND TRIM(location) != ''
      GROUP BY LOWER(TRIM(location))
    `),
    pool.query(`
      SELECT society_id, COUNT(*)::int AS cnt
      FROM challenges
      GROUP BY society_id
    `),
    pool.query(`
      SELECT LOWER(TRIM(society)) AS key, COUNT(*)::int AS cnt
      FROM event_teams
      WHERE society IS NOT NULL AND TRIM(society) != ''
      GROUP BY LOWER(TRIM(society))
    `),
    pool.query(`
      SELECT LOWER(TRIM(location)) AS key, COUNT(*)::int AS cnt
      FROM friendly_challenges
      WHERE location IS NOT NULL AND TRIM(location) != ''
      GROUP BY LOWER(TRIM(location))
    `),
  ]);

  const appSocieties = socRes.rows;
  const usersCountMap = new Map<string, number>(usersCountRes.rows.map((r: any) => [r.key, Number(r.cnt)]));
  const eventsCountMap = new Map<string, number>(eventsCountRes.rows.map((r: any) => [r.key, Number(r.cnt)]));
  const teamsCountMap = new Map<string, number>(teamsCountRes.rows.map((r: any) => [r.key, Number(r.cnt)]));
  const compsCountMap = new Map<string, number>(compsCountRes.rows.map((r: any) => [r.key, Number(r.cnt)]));
  const challengesCountMap = new Map<number, number>(challengesCountRes.rows.map((r: any) => [Number(r.society_id), Number(r.cnt)]));
  const eventTeamsCountMap = new Map<string, number>(eventTeamsCountRes.rows.map((r: any) => [r.key, Number(r.cnt)]));
  const friendlyCountMap = new Map<string, number>(friendlyCountRes.rows.map((r: any) => [r.key, Number(r.cnt)]));

  const matchedSocietyIds = new Set<number>();
  const toCreate: Array<{
    code: string;
    name: string;
    city: string;
    region: string;
    province: string;
    disciplines: string;
  }> = [];
  const toUpdate: Array<{
    id: number;
    name: string;
    code: string;
    has_account: boolean;
    fitavCode: string;
    fitavName: string;
    changes: Array<{ field: 'name' | 'code' | 'city' | 'region' | 'disciplines'; label: string; current: string; next: string }>;
    patch: { name?: string; code?: string; city?: string; region?: string; disciplines?: string };
  }> = [];

  const asdList = Array.from(fitavDir.asdByCode.values()).sort((a, b) => a.name.localeCompare(b.name, 'it'));

  for (const asd of asdList) {
    const cleanAsdCode = asd.code.trim().toUpperCase();
    const cleanAsdName = asd.name.trim().toUpperCase();

    let matched = appSocieties.find((s: any) => s.code && String(s.code).trim().toUpperCase() === cleanAsdCode);
    if (!matched) {
      matched = appSocieties.find((s: any) => !matchedSocietyIds.has(s.id) && String(s.name || '').trim().toUpperCase() === cleanAsdName);
    }
    if (!matched) {
      const m = matchSocietyNameBackend(cleanAsdName, appSocieties.filter((s: any) => !matchedSocietyIds.has(s.id)));
      if (m.matchedName) {
        matched = appSocieties.find((s: any) => s.name === m.matchedName && !matchedSocietyIds.has(s.id));
      }
    }

    const fitavCity = String(asd.city || '').trim();
    const fitavRegion = String(asd.region || '').trim();
    const fitavDisciplines = normalizeSocietyDisciplinesBackend(asd.disciplines) || '';

    if (!matched) {
      toCreate.push({
        code: cleanAsdCode,
        name: cleanAsdName,
        city: fitavCity,
        region: fitavRegion,
        province: asd.province || '',
        disciplines: fitavDisciplines,
      });
      continue;
    }

    matchedSocietyIds.add(matched.id);

    const changes: Array<{ field: 'name' | 'code' | 'city' | 'region' | 'disciplines'; label: string; current: string; next: string }> = [];
    const patch: { name?: string; code?: string; city?: string; region?: string; disciplines?: string } = {};

    const curName = String(matched.name || '').trim();
    if (cleanAsdName && curName.toUpperCase() !== cleanAsdName) {
      changes.push({ field: 'name', label: 'Nome Ufficiale FITAV', current: curName, next: cleanAsdName });
      patch.name = cleanAsdName;
    }

    const curCode = String(matched.code || '').trim();
    if (!curCode && cleanAsdCode) {
      changes.push({ field: 'code', label: 'Codice', current: '', next: cleanAsdCode });
      patch.code = cleanAsdCode;
    }

    const curCity = String(matched.city || '').trim();
    if (!curCity && fitavCity) {
      changes.push({ field: 'city', label: 'Città', current: '', next: fitavCity });
      patch.city = fitavCity;
    }

    const curRegion = String(matched.region || '').trim();
    if (!curRegion && fitavRegion) {
      changes.push({ field: 'region', label: 'Regione', current: '', next: fitavRegion });
      patch.region = fitavRegion;
    }

    const curDiscRaw = String(matched.disciplines || '').trim();
    if (!curDiscRaw && fitavDisciplines) {
      changes.push({ field: 'disciplines', label: 'Discipline', current: '', next: fitavDisciplines });
      patch.disciplines = fitavDisciplines;
    }

    if (changes.length > 0) {
      toUpdate.push({
        id: matched.id,
        name: matched.name,
        code: curCode || cleanAsdCode,
        has_account: Boolean(matched.has_account),
        fitavCode: cleanAsdCode,
        fitavName: cleanAsdName,
        changes,
        patch,
      });
    }
  }

  const anomalies = appSocieties
    .filter((s: any) => {
      if (matchedSocietyIds.has(s.id)) return false;
      if (s.has_account) return false;
      const upperName = String(s.name || '').trim().toUpperCase();
      const upperCode = String(s.code || '').trim().toUpperCase();
      if (upperName === 'INTERNATIONAL SHOOTERS' || upperCode === 'INT00' || upperName === 'CACCIATORI') return false;
      return true;
    })
    .map((s: any) => {
      const key = String(s.name || '').trim().toLowerCase();
      const usersCount = usersCountMap.get(key) || 0;
      const eventsCount = eventsCountMap.get(key) || 0;
      const teamsCount = (teamsCountMap.get(key) || 0) + (eventTeamsCountMap.get(key) || 0);
      const competitionsCount = compsCountMap.get(key) || 0;
      const challengesCount = challengesCountMap.get(Number(s.id)) || 0;
      const friendlyChallengesCount = friendlyCountMap.get(key) || 0;
      return {
        id: s.id,
        name: s.name,
        code: s.code || '',
        city: s.city || '',
        region: s.region || '',
        email: s.email || '',
        isRegionName: isItalianRegionNameBackend(s.name),
        usersCount,
        eventsCount,
        teamsCount,
        competitionsCount,
        challengesCount,
        friendlyChallengesCount,
      };
    });

  const protectedActiveCount = appSocieties.filter((s: any) => Boolean(s.has_account)).length;

  return {
    totalFitavSocieties: asdList.length,
    totalAppSocieties: appSocieties.length,
    protectedActiveCount,
    toCreate,
    toUpdate,
    anomalies,
  };
};

app.get('/api/admin/societies/fitav-preview', authenticateToken, requireAdmin, async (req: any, res) => {
  try {
    const forceRefresh = req.query.refresh === '1';
    const plan = await computeFitavSocietiesSyncPlan(forceRefresh);
    res.json(plan);
  } catch (err: any) {
    console.error('Error previewing FITAV societies sync:', err);
    res.status(500).json({ error: err.message || 'Errore nel recupero della banca dati FITAV' });
  }
});

app.post('/api/admin/societies/fitav-apply', authenticateToken, requireAdmin, async (req: any, res) => {
  const updateIds = new Set<number>(Array.isArray(req.body?.updateIds) ? req.body.updateIds.map(Number).filter(Boolean) : []);
  const createCodes = new Set<string>(Array.isArray(req.body?.createCodes) ? req.body.createCodes.map((c: any) => String(c || '').trim().toUpperCase()).filter(Boolean) : []);
  const deleteAnomalyIds = new Set<number>(Array.isArray(req.body?.deleteAnomalyIds) ? req.body.deleteAnomalyIds.map(Number).filter(Boolean) : []);

  const client = await pool.connect();
  const summary = { created: 0, updated: 0, renamed: 0, deleted: 0, skipped: 0 };

  try {
    const plan = await computeFitavSocietiesSyncPlan(false);
    await client.query('BEGIN');

    // 1. Delete selected anomalous entries first so official renames do not collide with deleted ghost rows
    const allowedAnomalyIds = new Set(plan.anomalies.filter((a) => a.challengesCount === 0).map((a) => a.id));
    const safeDeleteIds = Array.from(deleteAnomalyIds).filter((id) => allowedAnomalyIds.has(id));
    if (safeDeleteIds.length > 0) {
      const delRes = await client.query(
        `DELETE FROM societies s
         WHERE s.id = ANY($1)
           AND UPPER(TRIM(s.name)) != 'INTERNATIONAL SHOOTERS'
           AND NOT EXISTS (
             SELECT 1 FROM users u
             WHERE u.role = 'society' AND LOWER(TRIM(u.society)) = LOWER(TRIM(s.name))
           )
           AND NOT EXISTS (
             SELECT 1 FROM challenges c
             WHERE c.society_id = s.id
           )`,
        [safeDeleteIds]
      );
      summary.deleted = delRes.rowCount || 0;
    }

    // 2. Rename & fill missing fields on matched societies (safeguarding contact/address/logo/maps fields)
    for (const upd of plan.toUpdate) {
      if (!updateIds.has(upd.id)) continue;
      const setClauses: string[] = [];
      const params: any[] = [];
      let renamedFrom: string | null = null;
      let renamedTo: string | null = null;

      if (upd.patch.name) {
        const { rows: nameConflict } = await client.query(
          'SELECT id FROM societies WHERE LOWER(TRIM(name)) = LOWER(TRIM($1)) AND id != $2 LIMIT 1',
          [upd.patch.name, upd.id]
        );
        if (nameConflict.length === 0) {
          params.push(upd.patch.name);
          setClauses.push(`name = $${params.length}`);
          renamedFrom = upd.name;
          renamedTo = upd.patch.name;
        }
      }
      if (upd.patch.code) {
        const { rows: codeConflict } = await client.query(
          'SELECT id FROM societies WHERE LOWER(TRIM(code)) = LOWER(TRIM($1)) AND id != $2 LIMIT 1',
          [upd.patch.code, upd.id]
        );
        if (codeConflict.length === 0) {
          params.push(upd.patch.code);
          setClauses.push(`code = $${params.length}`);
        }
      }
      if (upd.patch.city) {
        params.push(upd.patch.city);
        setClauses.push(`city = $${params.length}`);
      }
      if (upd.patch.region) {
        params.push(upd.patch.region);
        setClauses.push(`region = $${params.length}`);
      }
      if (upd.patch.disciplines) {
        params.push(upd.patch.disciplines);
        setClauses.push(`disciplines = $${params.length}`);
      }

      if (setClauses.length > 0) {
        params.push(upd.id);
        await client.query(
          `UPDATE societies SET ${setClauses.join(', ')} WHERE id = $${params.length}`,
          params
        );
        summary.updated++;

        if (renamedFrom && renamedTo && renamedFrom.trim().toLowerCase() !== renamedTo.trim().toLowerCase()) {
          summary.renamed++;
          await client.query(
            "UPDATE users SET society = $1 WHERE LOWER(TRIM(COALESCE(society, ''))) = LOWER(TRIM($2))",
            [renamedTo, renamedFrom]
          );
          await client.query(
            "UPDATE events SET location = $1 WHERE LOWER(TRIM(COALESCE(location, ''))) = LOWER(TRIM($2))",
            [renamedTo, renamedFrom]
          );
          await client.query(
            "UPDATE competitions SET location = $1 WHERE LOWER(TRIM(COALESCE(location, ''))) = LOWER(TRIM($2))",
            [renamedTo, renamedFrom]
          );
          await client.query(
            "UPDATE competitions SET society_at_time = $1 WHERE LOWER(TRIM(COALESCE(society_at_time, ''))) = LOWER(TRIM($2))",
            [renamedTo, renamedFrom]
          );
          await client.query(
            "UPDATE teams SET society = $1 WHERE LOWER(TRIM(COALESCE(society, ''))) = LOWER(TRIM($2))",
            [renamedTo, renamedFrom]
          );
          await client.query(
            "UPDATE teams SET location = $1 WHERE LOWER(TRIM(COALESCE(location, ''))) = LOWER(TRIM($2))",
            [renamedTo, renamedFrom]
          );
          await client.query(
            "UPDATE event_teams SET society = $1 WHERE LOWER(TRIM(COALESCE(society, ''))) = LOWER(TRIM($2))",
            [renamedTo, renamedFrom]
          );
          await client.query(
            "UPDATE friendly_challenges SET location = $1 WHERE LOWER(TRIM(COALESCE(location, ''))) = LOWER(TRIM($2))",
            [renamedTo, renamedFrom]
          );
        }
      } else {
        summary.skipped++;
      }
    }

    // 3. Create missing official FITAV societies
    for (const item of plan.toCreate) {
      if (!createCodes.has(item.code)) continue;
      const { rows: existing } = await client.query(
        'SELECT id FROM societies WHERE LOWER(TRIM(name)) = LOWER(TRIM($1)) OR LOWER(TRIM(code)) = LOWER(TRIM($2)) LIMIT 1',
        [item.name, item.code]
      );
      if (existing.length > 0) {
        summary.skipped++;
        continue;
      }
      await client.query(
        `INSERT INTO societies (name, code, city, region, disciplines)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT DO NOTHING`,
        [item.name, item.code, item.city || null, item.region || null, item.disciplines || null]
      );
      summary.created++;
    }

    await client.query('COMMIT');
    res.json(summary);
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('Error applying FITAV societies sync:', err);
    res.status(500).json({ error: err.message || 'Errore durante l\'allineamento con FITAV' });
  } finally {
    client.release();
  }
});

// Challenges Routes
app.get('/api/challenges', authenticateToken, async (req: any, res) => {
  try {
    let query = `
      SELECT c.*, s.name as society_name 
      FROM challenges c 
      JOIN societies s ON c.society_id = s.id 
    `;
    let params: any[] = [];

    if (req.user.role === 'society') {
      query += ` WHERE s.name = $1 `;
      params = [req.user.society];
    } else if (req.user.role === 'user') {
      query += ` WHERE s.name = $1 `;
      params = [req.user.society];
    }
    // Admin sees all

    query += ` ORDER BY c.created_at DESC `;

    const { rows } = await pool.query(query, params);
    res.json(rows.map(r => ({
      id: r.id,
      societyId: r.society_id,
      societyName: r.society_name,
      name: r.name,
      discipline: r.discipline,
      mode: r.mode,
      startDate: r.start_date,
      endDate: r.end_date,
      prize: r.prize,
      createdAt: r.created_at
    })));
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/challenges', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  const { societyId, name, discipline, mode, startDate, endDate, prize } = req.body;
  
  if (req.user.role === 'society') {
    const { rows: socRows } = await pool.query("SELECT name FROM societies WHERE id = $1", [societyId]);
    if (socRows.length === 0 || socRows[0].name !== req.user.society) {
      return res.status(403).json({ error: 'Le società possono creare sfide solo per la propria TAV.' });
    }
  }

  const id = Math.random().toString(36).substr(2, 9);
  try {
    await pool.query(
      "INSERT INTO challenges (id, society_id, name, discipline, mode, start_date, end_date, prize) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
      [id, societyId, name, normalizeDisciplineBackend(discipline), mode, startDate, endDate, prize]
    );

    // Send push notification
    const { rows: socRows } = await pool.query("SELECT name FROM societies WHERE id = $1", [societyId]);
    const societyName = socRows[0]?.name;
    
    if (societyName) {
      const { rows: users } = await pool.query(
        "SELECT id FROM users WHERE role != 'society' AND LOWER(TRIM(society)) = LOWER(TRIM($1))", 
        [societyName]
      );
      const userIds = users.map(u => u.id);
      if (userIds.length > 0) {
        sendPushNotification(userIds, 
          { it: "Nuova Sfida!", en: "New Challenge!" },
          { 
            it: `${name} - ${prize}`,
            en: `${name} - ${prize}`
          }, 
          `/challenges`, 
          'society'
        );
      }
    }

    // Admin compact notification
    const from = req.user.role === 'admin' ? 'Admin' : req.user.society;
    await sendAdminCompactNotification('sfida', name, 'inserita', 'Gara di Società', societyName, from);

    res.json({ id });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/admin/challenges/:id', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  const { societyId, name, discipline, mode, startDate, endDate, prize } = req.body;
  try {
    const { rows: challengeRows } = await pool.query("SELECT society_id, name FROM challenges WHERE id = $1", [req.params.id]);
    if (challengeRows.length === 0) return res.status(404).json({ error: 'Sfida non trovata' });

    const notificationName = name || challengeRows[0].name;

    if (req.user.role === 'society') {
      const { rows: socRows } = await pool.query("SELECT name FROM societies WHERE id = $1", [challengeRows[0].society_id]);
      if (socRows.length === 0 || socRows[0].name !== req.user.society) {
        return res.status(403).json({ error: 'Accesso negato' });
      }
      // Ensure they don't try to move it to another society
      const { rows: newSocRows } = await pool.query("SELECT name FROM societies WHERE id = $1", [societyId]);
      if (newSocRows.length === 0 || newSocRows[0].name !== req.user.society) {
        return res.status(403).json({ error: 'Non puoi spostare la sfida a un\'altra società.' });
      }
    }

    await pool.query(
      "UPDATE challenges SET society_id = $1, name = $2, discipline = $3, mode = $4, start_date = $5, end_date = $6, prize = $7 WHERE id = $8",
      [societyId, name, normalizeDisciplineBackend(discipline), mode, startDate, endDate, prize, req.params.id]
    );

    // Admin compact notification
    const { rows: socRows } = await pool.query("SELECT name FROM societies WHERE id = $1", [societyId]);
    const societyName = socRows[0]?.name;
    const from = req.user.role === 'admin' ? 'Admin' : req.user.society;
    await sendAdminCompactNotification('sfida', notificationName, 'aggiornata', 'Gara di Società', societyName, from);

    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/admin/challenges/:id', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  try {
    const { rows: challengeRows } = await pool.query("SELECT name, society_id FROM challenges WHERE id = $1", [req.params.id]);
    if (challengeRows.length === 0) return res.status(404).json({ error: 'Sfida non trovata' });
    const challenge = challengeRows[0];

    if (req.user.role === 'society') {
      const { rows: socRows } = await pool.query("SELECT name FROM societies WHERE id = $1", [challenge.society_id]);
      if (socRows.length === 0 || socRows[0].name !== req.user.society) {
        return res.status(403).json({ error: 'Accesso negato' });
      }
    }

    await pool.query("DELETE FROM challenges WHERE id = $1", [req.params.id]);

    // Admin compact notification
    const { rows: socRows } = await pool.query("SELECT name FROM societies WHERE id = $1", [challenge.society_id]);
    const societyName = socRows[0]?.name;
    const from = req.user.role === 'admin' ? 'Admin' : req.user.society;
    await sendAdminCompactNotification('sfida', challenge.name, 'eliminata', 'Gara di Società', societyName, from);

    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Friendly Challenges ("Sfide tra Amici") Routes
app.get('/api/shooters-list', authenticateToken, async (req: any, res) => {
  try {
    if (req.user.role === 'admin' || req.user.role === 'society') {
      const { rows } = await pool.query(
        "SELECT id, name, surname, category, qualification, society, shooter_code, phone, shotgun_brand, shotgun_model, cartridge_brand, cartridge_model, discipline_categories, is_cacciatore, is_amatore FROM users WHERE role != 'society' ORDER BY surname, name"
      );
      const isAdmin = req.user.role === 'admin';
      const requesterSociety = String(req.user.society || '').trim().toLowerCase();
      const safeRows = rows.map((row: any) => {
        const sameSociety = !!requesterSociety && String(row.society || '').trim().toLowerCase() === requesterSociety;
        const canSeeMaskedPhone = isAdmin || sameSociety;
        const rawPhone = row.phone ? String(row.phone).trim() : '';
        return {
          id: row.id,
          name: row.name,
          surname: row.surname,
          category: row.category,
          qualification: row.qualification,
          society: row.society,
          shooter_code: row.shooter_code,
          // Never expose shooter emails in /api/shooters-list
          email: null,
          // Only return masked phone for admin or same-society shooters
          phone: canSeeMaskedPhone && rawPhone ? maskPhone(rawPhone) : null,
          phone_masked: canSeeMaskedPhone && !!rawPhone,
          has_phone: canSeeMaskedPhone && !!rawPhone,
          shotgun_brand: row.shotgun_brand,
          shotgun_model: row.shotgun_model,
          cartridge_brand: row.cartridge_brand,
          cartridge_model: row.cartridge_model,
          discipline_categories: row.discipline_categories,
          is_cacciatore: row.is_cacciatore,
          is_amatore: row.is_amatore,
        };
      });
      return res.json(safeRows);
    }
    const { rows } = await pool.query(
      "SELECT id, name, surname, category, qualification, society, discipline_categories, is_cacciatore, is_amatore, CASE WHEN id = $1 THEN shooter_code ELSE NULL END as shooter_code, CASE WHEN id = $1 THEN shotgun_brand ELSE NULL END as shotgun_brand, CASE WHEN id = $1 THEN shotgun_model ELSE NULL END as shotgun_model, CASE WHEN id = $1 THEN cartridge_brand ELSE NULL END as cartridge_brand, CASE WHEN id = $1 THEN cartridge_model ELSE NULL END as cartridge_model FROM users WHERE role != 'society' ORDER BY surname, name",
      [req.user.id]
    );
    res.json(rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Audited click-to-reveal contact endpoint:
// - email / pending_claim_email: strictly Super Admin ONLY
// - phone: Admin (any shooter) or Society (own member OR registered in an event managed by the society)
app.post('/api/privacy/reveal-contact', authenticateToken, contactRevealLimiter, async (req: any, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const targetUserId = parseInt(String(req.body?.targetUserId || ''), 10);
    const field = String(req.body?.field || '').trim();
    const registrationId = req.body?.registrationId ? parseInt(String(req.body.registrationId), 10) : null;
    const eventId = req.body?.eventId ? String(req.body.eventId).trim() : null;

    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      return res.status(400).json({ error: 'ID utente non valido.' });
    }
    if (!['email', 'pending_claim_email', 'phone'].includes(field)) {
      return res.status(400).json({ error: 'Campo non valido.' });
    }

    const isSuper = isSuperAdminUser(req.user);
    const isAdmin = req.user.role === 'admin';
    const isSociety = req.user.role === 'society';

    if ((field === 'email' || field === 'pending_claim_email') && !isSuper) {
      return res.status(403).json({ error: 'Solo il Super Admin può visualizzare l\'indirizzo email completo.' });
    }

    if (field === 'phone' && !isAdmin && !isSociety) {
      return res.status(403).json({ error: 'Non hai i permessi per visualizzare questo numero di telefono.' });
    }

    const { rows: targetRows } = await pool.query(
      'SELECT id, society, email, pending_claim_email, phone FROM users WHERE id = $1 LIMIT 1',
      [targetUserId]
    );
    if (targetRows.length === 0) {
      return res.status(404).json({ error: 'Utente non trovato.' });
    }
    const targetUser = targetRows[0];

    let resolvedPhone: string | null = targetUser.phone ? String(targetUser.phone).trim() : null;
    let contextLabel = 'users_list';

    if (field === 'phone' && isSociety && !isAdmin) {
      const sameSociety = !!req.user.society &&
        String(targetUser.society || '').trim().toLowerCase() === String(req.user.society || '').trim().toLowerCase();

      let registeredInManagedEvent = false;
      if (eventId) {
        const regQuery = registrationId
          ? `SELECT r.phone
             FROM event_registrations r
             JOIN events e ON e.id = r.event_id
             WHERE r.id = $1 AND r.event_id = $2 AND r.user_id = $3
               AND (LOWER(TRIM(COALESCE(e.location, ''))) = LOWER(TRIM($4)) OR e.created_by = $5)
             LIMIT 1`
          : `SELECT r.phone
             FROM event_registrations r
             JOIN events e ON e.id = r.event_id
             WHERE r.event_id = $1 AND r.user_id = $2
               AND (LOWER(TRIM(COALESCE(e.location, ''))) = LOWER(TRIM($3)) OR e.created_by = $4)
             LIMIT 1`;
        const regParams = registrationId
          ? [registrationId, eventId, targetUserId, String(req.user.society || ''), req.user.id]
          : [eventId, targetUserId, String(req.user.society || ''), req.user.id];
        const { rows: regRows } = await pool.query(regQuery, regParams);
        if (regRows.length > 0) {
          registeredInManagedEvent = true;
          if (regRows[0].phone && String(regRows[0].phone).trim()) {
            resolvedPhone = String(regRows[0].phone).trim();
          }
          contextLabel = `event:${eventId}`;
        }
      }

      if (!sameSociety && !registeredInManagedEvent) {
        return res.status(403).json({ error: 'Puoi visualizzare il telefono solo dei tuoi tesserati o degli iscritti alle tue gare.' });
      }
    } else if (field === 'phone' && registrationId && eventId) {
      const { rows: regRows } = await pool.query(
        'SELECT phone FROM event_registrations WHERE id = $1 AND event_id = $2 AND user_id = $3 LIMIT 1',
        [registrationId, eventId, targetUserId]
      );
      if (regRows.length > 0 && regRows[0].phone && String(regRows[0].phone).trim()) {
        resolvedPhone = String(regRows[0].phone).trim();
      }
      contextLabel = `event:${eventId}`;
    }

    const value = field === 'email'
      ? String(targetUser.email || '').trim()
      : field === 'pending_claim_email'
        ? String(targetUser.pending_claim_email || '').trim()
        : String(resolvedPhone || '').trim();

    // Non-blocking audit trail write
    pool.query(
      `INSERT INTO contact_reveal_logs (viewer_id, viewer_role, target_user_id, field_type, context)
       VALUES ($1, $2, $3, $4, $5)`,
      [req.user.id, isSuper ? 'super_admin' : String(req.user.role || 'unknown'), targetUserId, field, contextLabel]
    ).catch((logErr: any) => console.warn('contact_reveal_logs write failed:', logErr?.message || logErr));

    return res.json({ value, field, targetUserId });
  } catch (err: any) {
    console.error('Error in /api/privacy/reveal-contact:', err);
    return res.status(500).json({ error: 'Errore durante la verifica del contatto.' });
  }
});

app.get('/api/friendly-challenges', authenticateToken, async (req: any, res) => {
  try {
    const userFullName = `${req.user.surname || ''} ${req.user.name || ''}`.trim().toLowerCase();
    const userNameFull = `${req.user.name || ''} ${req.user.surname || ''}`.trim().toLowerCase();

    const { rows } = await pool.query("SELECT * FROM friendly_challenges ORDER BY created_at DESC");
    
    const userChallenges = rows.filter(r => {
      if (r.creator_id === req.user.id) return true;
      try {
        const shooters = JSON.parse(r.shooters || '[]');
        return shooters.some((s: any) => 
          (s.id && String(s.id) === String(req.user.id)) ||
          (s.name && (
            s.name.toLowerCase().includes(userFullName) || 
            s.name.toLowerCase().includes(userNameFull) || 
            userFullName.includes(s.name.toLowerCase()) ||
            userNameFull.includes(s.name.toLowerCase())
          ))
        );
      } catch (_err) {
        return false;
      }
    });

    res.json(userChallenges);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/friendly-challenges', authenticateToken, async (req: any, res) => {
  const { name, discipline, location, group_by_category, shooters, status } = req.body;
  
  if (!name || !discipline || !shooters) {
    return res.status(400).json({ error: 'Name, discipline, and shooters are required.' });
  }

  const id = Math.random().toString(36).substr(2, 9);
  try {
    await pool.query(
      `INSERT INTO friendly_challenges (id, creator_id, name, discipline, location, group_by_category, shooters, status) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        id, 
        req.user.id, 
        name, 
        normalizeDisciplineBackend(discipline), 
        location || 'Campo Privato', 
        group_by_category || false, 
        JSON.stringify(shooters), 
        status || 'completed'
      ]
    );
    res.json({ id, success: true });
  } catch (err: any) {
    console.error('Error creating friendly challenge:', err);
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/friendly-challenges/:id', authenticateToken, async (req: any, res) => {
  const { name, discipline, location, group_by_category, shooters, status } = req.body;
  try {
    const { rows } = await pool.query("SELECT creator_id, shooters FROM friendly_challenges WHERE id = $1", [req.params.id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Sfida non trovata' });
    }

    const challenge = rows[0];
    const isCreator = challenge.creator_id === req.user.id;
    
    // Check if participant is editing scores
    let isParticipant = false;
    try {
      const existingShooters = JSON.parse(challenge.shooters || '[]');
      isParticipant = existingShooters.some((s: any) => s.id && String(s.id) === String(req.user.id));
    } catch (_e) {}

    if (!isCreator && !isParticipant && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Non hai l\'autorizzazione per aggiornare questa sfida.' });
    }

    await pool.query(
      `UPDATE friendly_challenges 
       SET name = COALESCE($1, name), 
           discipline = COALESCE($2, discipline), 
           location = COALESCE($3, location), 
           group_by_category = COALESCE($4, group_by_category), 
           shooters = COALESCE($5, shooters), 
           status = COALESCE($6, status) 
       WHERE id = $7`,
      [
        name, 
        discipline ? normalizeDisciplineBackend(discipline) : discipline, 
        location, 
        group_by_category !== undefined ? group_by_category : null, 
        shooters ? JSON.stringify(shooters) : null, 
        status, 
        req.params.id
      ]
    );

    res.json({ success: true });
  } catch (err: any) {
    console.error('Error updating friendly challenge:', err);
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/friendly-challenges/:id', authenticateToken, async (req: any, res) => {
  try {
    const { rows } = await pool.query("SELECT creator_id FROM friendly_challenges WHERE id = $1", [req.params.id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Sfida non trovata' });
    }

    if (rows[0].creator_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Solo l\'ideatore della sfida può eliminarla.' });
    }

    await pool.query("DELETE FROM friendly_challenges WHERE id = $1", [req.params.id]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Community & Gruppi routes (gated by section_releases.community; Admin-only by default)
registerCommunityRoutes(app, {
  pool,
  authenticateToken,
  requireAdmin,
  createRateLimiter,
  sendPushNotification,
  sendAppEmail,
  isSafeUserEmailForSend,
  normalizeDisciplineBackend,
  getAppBaseUrl: getSafeAppUrl,
});

app.get('/api/challenges/:id/ranking', authenticateToken, async (req, res) => {
  try {
    const { rows: challengeRows } = await pool.query(`
      SELECT c.*, s.name as society_name 
      FROM challenges c 
      JOIN societies s ON c.society_id = s.id 
      WHERE c.id = $1
    `, [req.params.id]);
    
    if (challengeRows.length === 0) return res.status(404).json({ error: 'Challenge not found' });
    const challenge = challengeRows[0];

    const { rows: compRows } = await pool.query(`
      SELECT 
        c.id, c.user_id, c.name, c.date, c.enddate, c.location, c.discipline, c.level, 
        c.totalscore, c.totaltargets, c.averageperseries, c.position, c.cost, c.win, 
        c.notes, c.weather, c.scores, c.detailedscores, c.usedcartridges, c.chokes, 
        c.event_id, c.shoot_off, c.category_at_time,
        u.name as user_name, u.surname as user_surname, u.category, u.qualification, u.discipline_categories, u.is_cacciatore, u.is_amatore
      FROM competitions c
      JOIN users u ON c.user_id = u.id
      WHERE c.discipline = $1 
      AND (u.society = $2 OR (u.role = 'admin' AND u.society = $2))
      AND c.date >= $3
      AND c.date <= $4
    `, [normalizeDisciplineBackend(challenge.discipline), challenge.society_name, challenge.start_date, challenge.end_date]);

    const shooterStats: Record<number, any> = {};

    compRows.forEach(c => {
      if (!shooterStats[c.user_id]) {
        const resolvedCat = resolveCategoryForDisciplineBackend(c, challenge.discipline);
        shooterStats[c.user_id] = {
          userId: c.user_id,
          userName: c.user_name,
          userSurname: c.user_surname,
          category: (c.category_at_time && c.category_at_time !== 'N/D') ? c.category_at_time : resolvedCat,
          qualification: c.qualification || 'N/D',
          scores: [], // total scores per competition
          allSeriesScores: [], // individual series scores
          totalHits: 0,
          totalTargets: 0,
          competitionCount: 0,
          bestScore: 0,
          bestSeries: 0,
          lastSeriesScores: [],
          perfectSeriesCount: 0,
          positions: []
        };
      }
      
      const stats = shooterStats[c.user_id];
      stats.scores.push(c.totalscore);
      if (c.position) stats.positions.push(c.position);
      stats.totalHits += c.totalscore;
      stats.totalTargets += c.totaltargets;
      stats.competitionCount += 1;
      if (c.totalscore > stats.bestScore) stats.bestScore = c.totalscore;

      // Parse series scores
      try {
        const series = JSON.parse(c.scores);
        if (Array.isArray(series) && series.length > 0) {
          // Last series for clutch performance
          const lastVal = parseInt(series[series.length - 1]);
          if (!isNaN(lastVal)) stats.lastSeriesScores.push(lastVal);

          series.forEach(s => {
            const val = parseInt(s);
            if (!isNaN(val)) {
              stats.allSeriesScores.push(val);
              if (val > stats.bestSeries) stats.bestSeries = val;
              if (val === 25) stats.perfectSeriesCount += 1;
            }
          });
        }
      } catch (_) {}
    });

    const ranking = Object.values(shooterStats)
      .filter(stats => {
        if (challenge.mode === 'Numero Serie Perfette (25/25)') {
          return stats.perfectSeriesCount > 0;
        }
        return true;
      })
      .map(stats => {
        let value = 0;
        let sortAsc = false;

        switch (challenge.mode) {
        case 'Miglior Risultato':
          value = stats.bestScore;
          break;
        case 'Media Totale':
          value = stats.totalHits / stats.competitionCount;
          break;
        case 'Media Migliori 3':
          const sorted = [...stats.scores].sort((a, b) => b - a);
          const top3 = sorted.slice(0, 3);
          value = top3.reduce((a, b) => a + b, 0) / (top3.length || 1);
          break;
        case 'Totale Piattelli Rotti':
          value = stats.totalHits;
          break;
        case 'Precisione (%)':
          value = (stats.totalHits / (stats.totalTargets || 1)) * 100;
          break;
        case 'Miglior Serie Singola':
          value = stats.bestSeries;
          break;
        case 'Numero di Gare':
          value = stats.competitionCount;
          break;
        case 'Media Migliori 5':
          const sorted5 = [...stats.scores].sort((a, b) => b - a);
          const top5 = sorted5.slice(0, 5);
          value = top5.reduce((a, b) => a + b, 0) / (top5.length || 1);
          break;
        case 'Performance Finale (Ultima Serie)':
          value = stats.lastSeriesScores.reduce((a: number, b: number) => a + b, 0) / (stats.lastSeriesScores.length || 1);
          break;
        case 'Numero Serie Perfette (25/25)':
          value = stats.perfectSeriesCount;
          break;
        case 'Ranking a Punti (Stile F1)':
          // Calculate points based on positions in competitions
          // Points: 1:25, 2:18, 3:15, 4:12, 5:10, 6:8, 7:6, 8:4, 9:2, 10:1
          const pointMap: Record<number, number> = { 1: 25, 2: 18, 3: 15, 4: 12, 5: 10, 6: 8, 7: 6, 8: 4, 9: 2, 10: 1 };
          value = stats.positions.reduce((acc: number, pos: number) => acc + (pointMap[pos] || 0), 0);
          break;
        case 'Sfida Handicap (Bonus Categoria)':
          // Best score + bonus based on category
          // Ecc: +0, 1: +1, 2: +2, 3: +3
          const bonusMap: Record<string, number> = { 
            'E': 0, 'Eccellenza': 0, 
            '1*': 1, 'Prima': 1, 
            '2*': 2, 'Seconda': 2, 
            '3*': 3, 'Terza': 3 
          };
          const bonus = bonusMap[stats.category] || 0;
          value = stats.bestScore + bonus;
          break;
        case 'Somma Migliori 3':
          const sortedSum3 = [...stats.scores].sort((a, b) => b - a);
          value = sortedSum3.slice(0, 3).reduce((a, b) => a + b, 0);
          break;
        case 'Somma Migliori 5':
          const sortedSum5 = [...stats.scores].sort((a, b) => b - a);
          value = sortedSum5.slice(0, 5).reduce((a, b) => a + b, 0);
          break;
        case 'Costanza (Serie)':
          // Calculate standard deviation of series scores
          if (stats.allSeriesScores.length > 1) {
            const mean = stats.allSeriesScores.reduce((a: number, b: number) => a + b, 0) / stats.allSeriesScores.length;
            const variance = stats.allSeriesScores.reduce((a: number, b: number) => a + Math.pow(b - mean, 2), 0) / stats.allSeriesScores.length;
            value = Math.sqrt(variance);
            sortAsc = true; // Lower deviation is better
          } else {
            value = 999; // High value for those with only 1 series
            sortAsc = true;
          }
          break;
      }
      return {
        ...stats,
        value: parseFloat(value.toFixed(2)),
        sortAsc
      };
    }).sort((a, b) => {
      if (a.sortAsc) return a.value - b.value;
      return b.value - a.value;
    });

    res.json(ranking);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Teams Routes
app.get('/api/teams', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  try {
    let query = `
      SELECT t.*, 
             json_agg(json_build_object(
               'id', u.id, 
               'name', u.name, 
               'surname', u.surname,
               'category', u.category,
               'discipline_categories', u.discipline_categories,
               'is_cacciatore', u.is_cacciatore,
               'is_amatore', u.is_amatore,
               'category_at_time', c.category_at_time,
               'qualification', u.qualification,
               'rte_score', (
                 SELECT AVG(
                   CASE 
                     WHEN t.discipline = 'DCK' OR t.discipline = 'Doppietto Compak (DCK)' OR t.discipline LIKE '%Doppietto%' OR t.discipline LIKE '%DCK%' 
                     THEN averageperseries / 2.0 
                     ELSE averageperseries 
                   END
                 )
                 FROM (
                   SELECT averageperseries
                   FROM competitions
                   WHERE user_id = u.id AND discipline = t.discipline AND totalscore > 0
                     AND discipline NOT IN ('MB', 'Make a Break', 'Make a Break (MB)')
                     AND discipline NOT ILIKE '%make a break%'
                     AND date::TIMESTAMP >= NOW() - INTERVAL '12 months'
                   ORDER BY averageperseries DESC
                   LIMIT 5
                 ) as top_scores
               ),
               'score', c.totalscore,
               'competition_id', c.id
             )) as members
      FROM teams t
      LEFT JOIN team_members tm ON t.id = tm.team_id
      LEFT JOIN users u ON tm.user_id = u.id
      LEFT JOIN competitions c ON c.team_id = t.id AND c.user_id = u.id
    `;
    let params: any[] = [];

    if (req.user.role === 'society') {
      query += " WHERE t.society = $1 ";
      params.push(req.user.society);
    }

    query += " GROUP BY t.id ORDER BY t.created_at DESC ";

    const { rows } = await pool.query(query, params);
    const normalizedRows = rows.map((t: any) => ({
      ...t,
      members: Array.isArray(t.members)
        ? t.members
            .filter((m: any) => m && m.id != null)
            .map((m: any) => {
              const discCat = resolveCategoryForDisciplineBackend(m, t.discipline);
              return {
                ...m,
                category: (m.category_at_time && m.category_at_time !== 'N/D') ? m.category_at_time : discCat,
              };
            })
        : [],
    }));
    res.json(normalizedRows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/teams', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  const { name, size, memberIds, competition_name, event_id, discipline, society: bodySociety, date, targets, type } = req.body;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const society = req.user.role === 'society' ? req.user.society : bodySociety;
    const normDiscipline = normalizeDisciplineBackend(discipline);
    const { rows } = await client.query(
      "INSERT INTO teams (name, size, society, competition_name, event_id, discipline, date, location, targets, created_by, type) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id",
      [name, size, society, competition_name, event_id, normDiscipline, date, req.body.location, targets || 100, req.user.id, type]
    );
    const teamId = rows[0].id;

    for (const userId of memberIds) {
      await client.query(
        "INSERT INTO team_members (team_id, user_id) VALUES ($1, $2)",
        [teamId, userId]
      );
    }

    await client.query('COMMIT');

    // Send push notification to team members
    if (memberIds && memberIds.length > 0) {
      await sendPushNotification(
        memberIds,
        "Nuova Squadra!",
        `Sei stato inserito nella squadra "${name}" per la gara "${competition_name}".`,
        `/history`,
        'team'
      );
    }

    res.json({ success: true, id: teamId });
  } catch (err: any) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

app.put('/api/teams/:id', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  const { id } = req.params;
  const { name, size, memberIds, competition_name, event_id, discipline, society: bodySociety, date, targets, type } = req.body;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    // Get current team info for authorization and notification fallback
    const { rows: teamRows } = await client.query("SELECT society, name FROM teams WHERE id = $1", [id]);
    if (teamRows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: "Team not found" });
    }

    if (req.user.role === 'society') {
      const teamSociety = teamRows[0].society?.toString().trim().toLowerCase();
      const userSociety = req.user.society?.toString().trim().toLowerCase();
      if (teamSociety !== userSociety) {
        await client.query('ROLLBACK');
        return res.status(403).json({ error: "Unauthorized" });
      }
    }

    const teamId = parseInt(id);
    const finalTeamName = name || teamRows[0].name;
    const society = req.user.role === 'society' ? req.user.society : bodySociety;
    const numericMemberIds = memberIds.map((mid: any) => parseInt(mid));

    // Get old members to identify changes
    const { rows: oldMemberRows } = await client.query("SELECT user_id FROM team_members WHERE team_id = $1", [teamId]);
    const oldMemberIds = oldMemberRows.map(r => r.user_id);

    console.log(`Syncing team ${teamId}: oldMembers=${oldMemberIds}, newMembers=${numericMemberIds}`);

    const normDiscipline = normalizeDisciplineBackend(discipline);
    await client.query(
      "UPDATE teams SET name = $1, size = $2, competition_name = $3, event_id = $4, discipline = $5, society = $6, date = $7, location = $8, targets = $9, type = $11 WHERE id = $10",
      [name, size, competition_name, event_id, normDiscipline, society, date, req.body.location, targets || 100, teamId, type]
    );

    // Update members
    await client.query("DELETE FROM team_members WHERE team_id = $1", [teamId]);
    for (const userId of numericMemberIds) {
      await client.query(
        "INSERT INTO team_members (team_id, user_id) VALUES ($1, $2)",
        [teamId, userId]
      );
    }

    // Sync competitions
    const addedMemberIds = numericMemberIds.filter((mid: number) => !oldMemberIds.includes(mid));
    const removedMemberIds = oldMemberIds.filter(mid => !numericMemberIds.includes(mid));
    const keptMemberIds = numericMemberIds.filter((mid: number) => oldMemberIds.includes(mid));

    console.log(`Changes: added=${addedMemberIds}, removed=${removedMemberIds}, kept=${keptMemberIds}`);

    // Find if there is an event matching the competition_name
    const { rows: eventRows } = await client.query(
      "SELECT id FROM events WHERE name = $1 LIMIT 1",
      [competition_name]
    );
    const eventId = eventRows.length > 0 ? eventRows[0].id : null;

    // 1. Delete competitions for removed members
    if (removedMemberIds.length > 0) {
      const delResult = await client.query("DELETE FROM competitions WHERE team_id = $1 AND user_id = ANY($2)", [teamId, removedMemberIds]);
      console.log(`Deleted ${delResult.rowCount} competitions for removed members`);
    }

    // 2. Update competitions for kept members
    if (keptMemberIds.length > 0) {
      await client.query(
        `UPDATE competitions SET name = $1, date = $2, location = $3, discipline = $4, team_name = $5, event_id = $6 
         WHERE team_id = $7 AND user_id = ANY($8)`,
        [competition_name || name, date, req.body.location || society || '', normDiscipline, name, eventId, teamId, keptMemberIds]
      );
    }

    // 3. Create competitions for added members if team was already "sent"
    const { rows: sentCompRows } = await client.query("SELECT id FROM competitions WHERE team_id = $1 LIMIT 1", [teamId]);
    if (sentCompRows.length > 0 && addedMemberIds.length > 0) {
      for (const userId of addedMemberIds) {
        const compId = `team_comp_${Date.now()}_${userId}`;
        await client.query(
          `INSERT INTO competitions (id, user_id, name, date, location, discipline, level, totalscore, totaltargets, averageperseries, scores, team_name, team_id, chokes, event_id) 
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
           ON CONFLICT (id) DO UPDATE SET 
           name = EXCLUDED.name, date = EXCLUDED.date, location = EXCLUDED.location, discipline = EXCLUDED.discipline, team_name = EXCLUDED.team_name, event_id = EXCLUDED.event_id`,
          [
            compId, 
            userId, 
            competition_name || name, 
            date || new Date().toISOString().split('T')[0], 
            req.body.location || society || '', 
            normDiscipline || '', 
            'Nazionale', 
            0, 100, 0, 
            JSON.stringify([0, 0, 0, 0]), 
            name,
            teamId,
            null, // chokes
            eventId
          ]
        );
      }
    }

    await client.query('COMMIT');

    // Send push notification to all involved members (old and new)
    const allInvolvedIds = [...new Set([...oldMemberIds, ...numericMemberIds])];
    if (allInvolvedIds.length > 0) {
      sendPushNotification(
        allInvolvedIds,
        { it: "Squadra Aggiornata", en: "Squad Updated" },
        { 
          it: `La squadra "${finalTeamName}" è stata modificata. Controlla i dettagli.`,
          en: `The squad "${finalTeamName}" has been modified. Check the details.`
        },
        `/history`,
        'team'
      );
    }

    res.json({ success: true });
  } catch (err: any) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

app.delete('/api/teams/:id', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  try {
    const teamId = parseInt(req.params.id);
    // Get team info for notification
    const { rows: teamRows } = await pool.query("SELECT name, society FROM teams WHERE id = $1", [teamId]);
    if (teamRows.length === 0) return res.status(404).json({ error: 'Team not found' });
    const team = teamRows[0];

    // If society, check if team belongs to society
    if (req.user.role === 'society') {
      const teamSociety = (team.society || '').toString().trim().toLowerCase();
      const userSociety = (req.user.society || '').toString().trim().toLowerCase();
      if (teamSociety !== userSociety) {
        return res.status(403).json({ error: "Unauthorized" });
      }
    }

    // Get members for notification
    const { rows: memberRows } = await pool.query("SELECT user_id FROM team_members WHERE team_id = $1", [teamId]);
    const memberIds = memberRows.map(r => r.user_id);

    // Delete associated competitions first
    await pool.query("DELETE FROM competitions WHERE team_id = $1", [teamId]);
    await pool.query("DELETE FROM teams WHERE id = $1", [teamId]);

    // Send notification to members
    if (memberIds.length > 0) {
      sendPushNotification(
        memberIds,
        { it: "Squadra Sciolta", en: "Squad Disbanded" },
        { 
          it: `La squadra "${team.name}" è stata eliminata dall'amministratore o dalla società.`,
          en: `The squad "${team.name}" has been deleted by the administrator or the club.`
        },
        `/history`,
        'team'
      );
    }

    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/teams/:id/send-competition', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  const teamId = parseInt(req.params.id);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    // 1. Get team info
    const { rows: teamRows } = await client.query(`
      SELECT t.*, 
             json_agg(u.id) as member_ids
      FROM teams t
      LEFT JOIN team_members tm ON t.id = tm.team_id
      LEFT JOIN users u ON tm.user_id = u.id
      WHERE t.id = $1
      GROUP BY t.id
    `, [teamId]);

    if (teamRows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: "Team not found" });
    }

    const team = teamRows[0];
    if (req.user.role === 'society' && team.society !== req.user.society) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Non autorizzato per questa squadra' });
    }

    // Find if there is an event matching the competition_name
    const { rows: eventRows } = await client.query(
      "SELECT id FROM events WHERE name = $1 LIMIT 1",
      [team.competition_name]
    );
    const eventId = eventRows.length > 0 ? eventRows[0].id : null;

    // 2. Create or update competition for each member
    for (const userId of team.member_ids) {
      if (!userId) continue;

      // Check if competition already exists for this team and user
      const { rows: existingComp } = await client.query(
        "SELECT id FROM competitions WHERE team_id = $1 AND user_id = $2",
        [teamId, userId]
      );

      if (existingComp.length > 0) {
        // Update existing
        await client.query(
          `UPDATE competitions SET name = $1, date = $2, location = $3, discipline = $4, team_name = $5, event_id = $6 
           WHERE id = $7`,
          [
            team.competition_name || team.name, 
            team.date || new Date().toISOString().split('T')[0], 
            team.location || team.society || '', 
            normalizeDisciplineBackend(team.discipline) || '', 
            team.name,
            eventId,
            existingComp[0].id
          ]
        );
      } else {
        // Create new
        const compId = `team_comp_${Date.now()}_${userId}`;
        const teamTargets = team.targets || 100;
        const numSeries = Math.ceil(teamTargets / 25);
        const initialScores = Array(numSeries).fill(0);

        await client.query(
          `INSERT INTO competitions (id, user_id, name, date, location, discipline, level, totalscore, totaltargets, averageperseries, scores, team_name, team_id, chokes, event_id) 
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
           ON CONFLICT (id) DO UPDATE SET 
           name = EXCLUDED.name, date = EXCLUDED.date, location = EXCLUDED.location, discipline = EXCLUDED.discipline, team_name = EXCLUDED.team_name, event_id = EXCLUDED.event_id`,
          [
            compId, 
            userId, 
            team.competition_name || team.name, 
            team.date || new Date().toISOString().split('T')[0], 
            team.location || team.society || '', 
            normalizeDisciplineBackend(team.discipline) || '', 
            'Nazionale', // Default level
            0, // Initial score
            teamTargets, 
            0, // Initial average
            JSON.stringify(initialScores), 
            team.name,
            teamId,
            null, // chokes
            eventId
          ]
        );
      }
    }

    await client.query('COMMIT');

    // Send push notification to team members
    if (team.member_ids && team.member_ids.length > 0) {
      sendPushNotification(
        team.member_ids.filter((id: any) => id !== null),
        { it: "Gara Assegnata!", en: "Event Assigned!" },
        { 
          it: `La gara "${team.competition_name || team.name}" è stata assegnata alla tua squadra "${team.name}".`,
          en: `The event "${team.competition_name || team.name}" has been assigned to your squad "${team.name}".`
        },
        `/history`,
        'team'
      );
    }

    res.json({ success: true, message: `Gara inviata a ${team.member_ids.length} tiratori` });
  } catch (err: any) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

app.put('/api/teams/:teamId/members/:userId/score', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  const { teamId, userId } = req.params;
  const { score } = req.body;
  
  try {
    const { rows: teamCheck } = await pool.query("SELECT society FROM teams WHERE id = $1", [teamId]);
    if (teamCheck.length === 0) {
      return res.status(404).json({ error: "Squadra non trovata." });
    }
    if (req.user.role === 'society' && teamCheck[0].society !== req.user.society) {
      return res.status(403).json({ error: "Non autorizzato a modificare questa squadra." });
    }

    // 1. Check if competition exists
    const { rows: compRows } = await pool.query(
      "SELECT id FROM competitions WHERE team_id = $1 AND user_id = $2",
      [teamId, userId]
    );
    
    if (compRows.length === 0) {
      return res.status(400).json({ error: "La gara deve essere prima inviata ai tiratori per poter inserire un risultato." });
    }
    
    const compId = compRows[0].id;
    
    // 2. Update the score
    await pool.query(
      "UPDATE competitions SET totalscore = $1 WHERE id = $2",
      [score, compId]
    );
    
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Event code helpers: visible ONLY to Admin (all events) and Society (own events)
const canUserViewEventCode = (ev: any, reqUser: any): boolean => {
  if (!ev || !reqUser) return false;
  if (reqUser.role === 'admin' || reqUser.is_super_admin) return true;
  if (reqUser.role === 'society') {
    const userSoc = String(reqUser.society || '').trim().toLowerCase();
    const evLoc = String(ev.location || '').trim().toLowerCase();
    if (userSoc && evLoc && evLoc === userSoc) return true;
    if (ev.created_by != null && Number(ev.created_by) === Number(reqUser.id)) return true;
  }
  return false;
};

const stripEventCodeIfUnauthorized = (ev: any, reqUser: any) => {
  if (!ev) return ev;
  if (canUserViewEventCode(ev, reqUser)) return ev;
  const { event_code: _hidden, ...rest } = ev;
  return rest;
};

const allocateNextEventCode = async (startDate?: string | null): Promise<string> => {
  const sd = String(startDate || '').trim();
  const yearMatch = sd.match(/^(\d{4})/);
  const year = yearMatch ? yearMatch[1] : String(new Date().getFullYear());
  const { rows } = await pool.query(
    `SELECT COALESCE(MAX(CAST(SPLIT_PART(event_code, '-', 3) AS INTEGER)), 0) AS max_num
     FROM events
     WHERE event_code ~ $1`,
    [`^GAR-${year}-[0-9]+$`]
  );
  const nextNum = (Number(rows[0]?.max_num) || 0) + 1;
  return `GAR-${year}-${String(nextNum).padStart(4, '0')}`;
};

// Events Routes
app.get('/api/events', authenticateToken, async (req: any, res) => {
  try {
    if (req.query.lightweight === 'true') {
      let eventQuery = `
        SELECT e.id, e.event_code, e.name, e.location, e.created_by, e.discipline, e.start_date, e.end_date, e.status
        FROM events e
      `;
      let eventParams: any[] = [];
      if (req.user.role !== 'admin') {
        eventQuery += " WHERE e.location = $1 OR e.visibility = 'Pubblica' OR e.created_by = $2";
        eventParams.push(req.user.role === 'society' ? req.user.society : (req.user.society || ''), req.user.id);
      }
      eventQuery += " ORDER BY e.start_date DESC";
      const { rows: events } = await pool.query(eventQuery, eventParams);
      return res.json(events.map((ev: any) => stripEventCodeIfUnauthorized(ev, req.user)));
    }

    // 1. Fetch events with pre-aggregated result & registration counts
    let eventQuery = `
      SELECT DISTINCT ON (e.id) e.*,
        COALESCE(e.society_code, s.code) as society_code,
        s.region as society_region,
        COALESCE(rc.cnt, 0) as result_count,
        COALESCE(rg.cnt, 0) as registration_count,
        (ur.event_id IS NOT NULL) as is_registered
      FROM events e
      LEFT JOIN societies s ON LOWER(TRIM(e.location)) = LOWER(TRIM(s.name)) OR LOWER(TRIM(e.location)) = LOWER(TRIM(s.code)) OR LOWER(TRIM(e.society_code)) = LOWER(TRIM(s.code))
      LEFT JOIN (SELECT event_id, COUNT(*)::INTEGER as cnt FROM competitions WHERE event_id IS NOT NULL GROUP BY event_id) rc ON rc.event_id = e.id
      LEFT JOIN (SELECT event_id, COUNT(*)::INTEGER as cnt FROM event_registrations GROUP BY event_id) rg ON rg.event_id = e.id
      LEFT JOIN (SELECT DISTINCT event_id FROM event_registrations WHERE user_id = $1) ur ON ur.event_id = e.id
    `;
    let eventParams: any[] = [req.user.id];

    if (req.user.role === 'admin') {
      // Admin sees all
    } else if (req.user.role === 'society') {
      // Society sees their own, public, and those they created
      eventQuery += " WHERE e.location = $2 OR e.visibility = 'Pubblica' OR e.created_by = $3";
      eventParams.push(req.user.society, req.user.id);
    } else {
      // User sees their society's, public, and those they created
      eventQuery += " WHERE e.location = $2 OR e.visibility = 'Pubblica' OR e.created_by = $3";
      eventParams.push(req.user.society || '', req.user.id);
    }

    eventQuery += " ORDER BY e.id";

    const { rows: events } = await pool.query(eventQuery, eventParams);

    const mappedEvents = events.map((ev: any) =>
      stripEventCodeIfUnauthorized(
        {
          ...ev,
          poster_url: stripPosterForList(ev.poster_url, `/api/events/${encodeURIComponent(ev.id)}/poster`),
          region: ev.region || ev.society_region
        },
        req.user
      )
    );

    const allEvents = mappedEvents.sort((a, b) => {
      return new Date(b.start_date).getTime() - new Date(a.start_date).getTime();
    });

    res.json(allEvents);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/events/:id/poster', authenticateToken, async (req: any, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT poster_url, location, visibility, created_by, is_public FROM events WHERE id = $1",
      [req.params.id]
    );
    if (rows.length === 0) return res.status(404).send('Gara non trovata');
    const ev = rows[0];
    const hasAccess =
      req.user.role === 'admin' ||
      ev.is_public ||
      ev.visibility === 'Pubblica' ||
      ev.location === req.user.society ||
      ev.created_by === req.user.id;
    if (!hasAccess) return res.status(403).send('Non autorizzato');
    if (req.query.raw === '1') {
      return res.json({ poster_url: ev.poster_url || '' });
    }
    return sendMediaResponse(res, ev.poster_url, 'private, max-age=3600');
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/events/:id/teams', authenticateToken, async (req: any, res) => {
  try {
    const eventId = req.params.id;
    // Get event name and discipline
    const eventRes = await pool.query('SELECT name, discipline FROM events WHERE id = $1', [eventId]);
    if (eventRes.rows.length === 0) return res.status(404).json({ error: 'Event not found' });
    const eventName = eventRes.rows[0].name;
    const eventDiscipline = eventRes.rows[0].discipline;

    // Fetch teams from `teams` table where competition_name matches eventName
    const teams = await pool.query(`
      SELECT t.*, 
             COALESCE(json_agg(
               json_build_object(
                 'id', tm.user_id,
                 'first_name', u.name,
                 'last_name', u.surname,
                 'category', u.category,
                 'discipline_categories', u.discipline_categories,
                 'is_cacciatore', u.is_cacciatore,
                 'is_amatore', u.is_amatore,
                 'qualification', u.qualification
               )
             ) FILTER (WHERE tm.user_id IS NOT NULL), '[]') as members,
             COALESCE(json_agg(tm.user_id) FILTER (WHERE tm.user_id IS NOT NULL), '[]') as member_ids
      FROM teams t
      LEFT JOIN team_members tm ON t.id = tm.team_id
      LEFT JOIN users u ON tm.user_id = u.id
      WHERE t.competition_name = $1
      GROUP BY t.id
      ORDER BY t.created_at ASC
    `, [eventName]);
    const normalizedTeams = teams.rows.map((t: any) => ({
      ...t,
      members: Array.isArray(t.members)
        ? t.members.map((m: any) => ({
            ...m,
            category: resolveCategoryForDisciplineBackend(m, t.discipline || eventDiscipline)
          }))
        : []
    }));
    res.json(normalizedTeams);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Errore nel recupero delle squadre' });
  }
});

app.post('/api/events/:id/teams', authenticateToken, async (req: any, res) => {
  const client = await pool.connect();
  try {
    const eventId = req.params.id;
    const { name, society, type, team_type, memberIds } = req.body; // memberIds are user IDs
    
    // Check if event exists and user has permission
    const eventCheck = await client.query('SELECT * FROM events WHERE id = $1', [eventId]);
    if (eventCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Evento non trovato' });
    }
    
    const event = eventCheck.rows[0];
    if (!event.is_management_enabled && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'La gestione squadre per questa gara non è attiva.' });
    }
    
    if (event.status === 'validated' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Questa gara è stata convalidata e le squadre non possono più essere modificate.' });
    }
    
    if (req.user.role !== 'admin' && event.created_by !== req.user.id && event.location !== req.user.society) {
      return res.status(403).json({ error: 'Non hai i permessi per gestire le squadre di questo evento' });
    }

    await client.query('BEGIN');

    // Determine size from type (e.g., "3_shooters" -> 3)
    let size = 3;
    if (type && type.includes('6')) size = 6;
    else if (type === 'A') size = 6;
    else if (type === 'B') size = 3;

    // Create team in `teams` table
    const newTeam = await client.query(`
      INSERT INTO teams (name, size, society, competition_name, discipline, date, location, targets, team_type, type, event_id, created_by)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      RETURNING *
    `, [name, size, society, event.name, normalizeDisciplineBackend(event.discipline), event.start_date, event.location, event.targets, team_type, type, eventId, req.user.id]);

    const teamId = newTeam.rows[0].id;

    // Assign members to `team_members`
    if (memberIds && memberIds.length > 0) {
      for (const userId of memberIds) {
        await client.query(
          "INSERT INTO team_members (team_id, user_id) VALUES ($1, $2)",
          [teamId, userId]
        );
      }

      // Update existing competitions for these users in this event to have team_id and team_name
      await client.query(`
        UPDATE competitions SET team_id = $1, team_name = $2 
        WHERE (event_id = $3 OR name = $4) AND user_id = ANY($5)
      `, [teamId, name, eventId, event.name, memberIds]);
      
      // Send push notification to team members
      await sendPushNotification(
        memberIds,
        { it: "Nuova Squadra!", en: "New Squad!" },
        { 
          it: `Sei stato inserito nella squadra "${name}" per la gara "${event.name}".`,
          en: `You have been added to the squad "${name}" for the event "${event.name}".`
        },
        `/history`,
        'team'
      );
    }

    await client.query('COMMIT');
    res.json(newTeam.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Errore nella creazione della squadra' });
  } finally {
    client.release();
  }
});

app.put('/api/events/:id/teams/:teamId', authenticateToken, async (req: any, res) => {
  const client = await pool.connect();
  try {
    const { id: eventId, teamId } = req.params;
    const { name, society, type, team_type, memberIds } = req.body;
    
    const eventCheck = await client.query('SELECT * FROM events WHERE id = $1', [eventId]);
    if (eventCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Evento non trovato' });
    }
    
    const event = eventCheck.rows[0];
    if (event.status === 'validated' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Questa gara è stata convalidata e le squadre non possono più essere modificate.' });
    }
    
    if (req.user.role !== 'admin' && event.created_by !== req.user.id && event.location !== req.user.society) {
      return res.status(403).json({ error: 'Non hai i permessi per gestire le squadre di questo evento' });
    }

    await client.query('BEGIN');

    let size = 3;
    if (type && type.includes('6')) size = 6;
    else if (type === 'A') size = 6;
    else if (type === 'B') size = 3;

    const oldTeamRes = await client.query('SELECT is_sent, date, name FROM teams WHERE id = $1', [teamId]);
    const wasSent = oldTeamRes.rows[0]?.is_sent;
    const teamDate = oldTeamRes.rows[0]?.date || '-';
    const finalName = name || oldTeamRes.rows[0]?.name;

    const updatedTeam = await client.query(`
      UPDATE teams SET name = $1, society = $2, size = $3, team_type = $4, type = $7
      WHERE id = $5 AND competition_name = $6
      RETURNING *
    `, [name, society, size, team_type, teamId, event.name, type]);

    if (updatedTeam.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Squadra non trovata' });
    }

    // Update members
    if (memberIds) {
      const oldMembersRes = await client.query('SELECT user_id FROM team_members WHERE team_id = $1', [teamId]);
      const oldMemberIds = oldMembersRes.rows.map(r => Number(r.user_id));
      const numericMemberIds: number[] = memberIds.map((id: any) => Number(id));

      const removedMemberIds = oldMemberIds.filter(id => !numericMemberIds.includes(id));
      const addedMemberIds = numericMemberIds.filter((id: number) => !oldMemberIds.includes(id));
      const keptMemberIds = numericMemberIds.filter((id: number) => oldMemberIds.includes(id));

      // Remove all members from this team
      await client.query(`DELETE FROM team_members WHERE team_id = $1`, [teamId]);
      
      // Remove team_id from competitions for this event
      await client.query(`
        UPDATE competitions SET team_id = NULL, team_name = NULL 
        WHERE team_id = $1 AND event_id = $2
      `, [teamId, eventId]);

      if (wasSent) {
        // 1. Handle REMOVED members
        if (removedMemberIds.length > 0) {
          const removedUsersRes = await client.query(`
            SELECT id, name, surname, email, email_verified, language
            FROM users WHERE id = ANY($1)
          `, [removedMemberIds]);

          for (const u of removedUsersRes.rows) {
            if (u.email && u.email_verified) {
              sendUnregistrationEmail(
                u.email,
                `${u.name} ${u.surname}`,
                event.name,
                event.location,
                u.language || 'it',
                true
              ).catch(err => console.error('Error sending unregistration email on team update:', err));
            }
            await client.query(`
              DELETE FROM event_registrations 
              WHERE event_id = $1 AND user_id = $2 AND registration_day = $3 AND registration_type = 'Iscrizione da Squadra'
            `, [eventId, u.id, teamDate]);
          }
        }

        // 2. Handle ADDED members
        if (addedMemberIds.length > 0) {
          const addedUsersRes = await client.query(`
            SELECT id, name, surname, email, email_verified, language, phone,
                   shotgun_brand, shotgun_model, cartridge_brand, cartridge_model
            FROM users WHERE id = ANY($1)
          `, [addedMemberIds]);

          for (const u of addedUsersRes.rows) {
            const phone = u.phone || '';
            const shotgun_brand = u.shotgun_brand || '';
            const shotgun_model = u.shotgun_model || '';
            const cartridge_brand = u.cartridge_brand || '';
            const cartridge_model = u.cartridge_model || '';

            await client.query(`
              INSERT INTO event_registrations (
                event_id, user_id, registration_day, registration_type,
                shotgun_brand, shotgun_model, cartridge_brand, cartridge_model,
                shooting_session, notes, phone
              )
              VALUES ($1, $2, $3, 'Iscrizione da Squadra', $4, $5, $6, $7, 'morning', '', $8)
              ON CONFLICT (event_id, user_id) DO UPDATE SET
                registration_type = EXCLUDED.registration_type,
                shotgun_brand = EXCLUDED.shotgun_brand, shotgun_model = EXCLUDED.shotgun_model,
                cartridge_brand = EXCLUDED.cartridge_brand, cartridge_model = EXCLUDED.cartridge_model,
                phone = EXCLUDED.phone, updated_at = CURRENT_TIMESTAMP
            `, [eventId, u.id, teamDate, shotgun_brand, shotgun_model, cartridge_brand, cartridge_model, phone]);

            if (u.email && u.email_verified) {
              sendRegistrationEmail(
                u.email,
                `${u.name} ${u.surname}`,
                event.name,
                event.start_date,
                event.location,
                phone,
                teamDate,
                'morning',
                u.language || 'it',
                true
              ).catch(err => console.error('Error sending registration email on team update:', err));
            }
          }
        }

        // 3. Handle KEPT members (send modification email if team properties changed)
        // For simplicity, we send it if the team was sent, as the name or other things might have changed
        if (keptMemberIds.length > 0) {
          const keptUsersRes = await client.query(`
            SELECT id, name, surname, email, email_verified, language, phone
            FROM users WHERE id = ANY($1)
          `, [keptMemberIds]);

          for (const u of keptUsersRes.rows) {
            if (u.email && u.email_verified) {
              sendRegistrationModifiedEmail(
                u.email,
                `${u.name} ${u.surname}`,
                event.name,
                event.start_date,
                event.location,
                u.phone || '-',
                teamDate,
                'morning',
                u.language || 'it',
                true
              ).catch(err => console.error('Error sending modification email on team update:', err));
            }
          }
        }
      }

      if (memberIds.length > 0) {
        // Assign new members
        for (const userId of memberIds) {
          await client.query(
            "INSERT INTO team_members (team_id, user_id) VALUES ($1, $2)",
            [teamId, userId]
          );
        }
        
        // Update competitions
        await client.query(`
          UPDATE competitions SET team_id = $1, team_name = $2 
          WHERE (event_id = $3 OR name = $4) AND user_id = ANY($5)
        `, [teamId, finalName, eventId, event.name, memberIds]);
        
        // Send push notification to team members
        await sendPushNotification(
          memberIds,
          { it: "Squadra Aggiornata", en: "Squad Updated" },
          { 
            it: `La squadra "${finalName}" per la gara "${event.name}" è stata modificata.`,
            en: `The squad "${finalName}" for the event "${event.name}" has been modified.`
          },
          `/history`,
          'team'
        );
      }

      // Cleanup any empty squads for this event
      await client.query(`
        DELETE FROM event_squads 
        WHERE event_id = $1 
        AND id NOT IN (SELECT squad_id FROM event_squad_members)
      `, [eventId]);
    }

    await client.query('COMMIT');
    res.json(updatedTeam.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Errore nell\'aggiornamento della squadra' });
  } finally {
    client.release();
  }
});

app.post('/api/events/:id/teams/:teamId/send', authenticateToken, async (req: any, res) => {
  if (req.user.role !== 'admin' && req.user.role !== 'society') {
    return res.status(403).json({ error: 'Non autorizzato ad inviare squadre.' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { id: eventId, teamId } = req.params;
    
    // Fetch event and team details for ownership check and emails
    const eventRes = await client.query('SELECT name, location, created_by, start_date FROM events WHERE id = $1', [eventId]);
    if (eventRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Evento non trovato' });
    }
    const event = eventRes.rows[0];

    const teamRes = await client.query('SELECT date, society FROM teams WHERE id = $1', [teamId]);
    if (teamRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Squadra non trovata' });
    }
    if (req.user.role === 'society' && teamRes.rows[0].society !== req.user.society && event.location !== req.user.society && event.created_by !== req.user.id) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Non autorizzato a gestire questa squadra.' });
    }
    const teamDate = teamRes.rows[0]?.date || '-';

    await client.query('UPDATE teams SET is_sent = TRUE WHERE id = $1', [teamId]);

    const membersRes = await client.query(`
      SELECT tm.user_id, u.name, u.surname, u.email, u.email_verified, u.language, u.phone,
             u.shotgun_brand, u.shotgun_model, u.cartridge_brand, u.cartridge_model
      FROM team_members tm
      JOIN users u ON tm.user_id = u.id
      WHERE tm.team_id = $1
    `, [teamId]);

    for (const m of membersRes.rows) {
      if (!m.user_id) continue;
      
      const phone = m.phone || '';
      const shotgun_brand = m.shotgun_brand || '';
      const shotgun_model = m.shotgun_model || '';
      const cartridge_brand = m.cartridge_brand || '';
      const cartridge_model = m.cartridge_model || '';
      
      const regRes = await client.query('SELECT id FROM event_registrations WHERE event_id = $1 AND user_id = $2', [eventId, m.user_id]);
      const isUpdate = regRes.rows.length > 0;
      
      if (!isUpdate) {
        await client.query(`
          INSERT INTO event_registrations (
            event_id, user_id, registration_day, registration_type,
            shotgun_brand, shotgun_model, cartridge_brand, cartridge_model,
            shooting_session, notes, phone
          )
          VALUES ($1, $2, $3, 'Iscrizione da Squadra', $4, $5, $6, $7, 'morning', '', $8)
        `, [eventId, m.user_id, teamDate, shotgun_brand, shotgun_model, cartridge_brand, cartridge_model, phone]);
        
        // Send email for new registration
        if (m.email && m.email_verified) {
          sendRegistrationEmail(
            m.email,
            `${m.name} ${m.surname}`,
            event.name,
            event.start_date,
            event.location,
            phone,
            teamDate,
            'morning',
            m.language || 'it',
            true
          ).catch(err => console.error('Error sending registration email from team send:', err));
        }
      } else {
        // Update existing registration with team info
        await client.query(`
          UPDATE event_registrations 
          SET registration_type = 'Iscrizione da Squadra', 
              shotgun_brand = $1, shotgun_model = $2, 
              cartridge_brand = $3, cartridge_model = $4,
              phone = $5, updated_at = CURRENT_TIMESTAMP
          WHERE id = $6
        `, [shotgun_brand, shotgun_model, cartridge_brand, cartridge_model, phone, regRes.rows[0].id]);

        // Send email for modified registration
        if (m.email && m.email_verified) {
          sendRegistrationModifiedEmail(
            m.email,
            `${m.name} ${m.surname}`,
            event.name,
            event.start_date,
            event.location,
            phone,
            teamDate,
            'morning',
            m.language || 'it',
            true
          ).catch(err => console.error('Error sending modification email from team send:', err));
        }
      }
    }
    
    await client.query('COMMIT');
    res.json({ message: 'Squadra inviata con successo' });
  } catch (err: any) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

app.post('/api/events/:id/teams/:teamId/withdraw', authenticateToken, async (req: any, res) => {
  if (req.user.role !== 'admin' && req.user.role !== 'society') {
    return res.status(403).json({ error: 'Non autorizzato a ritirare squadre.' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { id: eventId, teamId } = req.params;

    // Fetch event and team details for ownership check and emails
    const eventRes = await client.query('SELECT name, location, created_by FROM events WHERE id = $1', [eventId]);
    if (eventRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Evento non trovato' });
    }
    const event = eventRes.rows[0];

    const teamRes = await client.query('SELECT date, society FROM teams WHERE id = $1', [teamId]);
    if (teamRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Squadra non trovata' });
    }
    if (req.user.role === 'society' && teamRes.rows[0].society !== req.user.society && event.location !== req.user.society && event.created_by !== req.user.id) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Non autorizzato a ritirare questa squadra.' });
    }
    const teamDate = teamRes.rows[0]?.date || '-';
    
    // 1. Update team status
    await client.query('UPDATE teams SET is_sent = FALSE WHERE id = $1', [teamId]);

    // 2. Fetch members to send cancellation emails
    const membersRes = await client.query(`
      SELECT tm.user_id, u.name, u.surname, u.email, u.email_verified, u.language
      FROM team_members tm
      JOIN users u ON tm.user_id = u.id
      WHERE tm.team_id = $1
    `, [teamId]);

    for (const m of membersRes.rows) {
      if (!m.user_id) continue;
      
      // Before deleting, send cancellation email
      if (m.email && m.email_verified) {
        sendUnregistrationEmail(
          m.email,
          `${m.name} ${m.surname}`,
          event?.name || 'Evento',
          event?.location || 'TAV',
          m.language || 'it',
          true
        ).catch(err => console.error('Error sending cancellation email from team withdraw:', err));
      }

      await client.query(`
        DELETE FROM event_registrations 
        WHERE event_id = $1 AND user_id = $2 AND registration_day = $3 AND registration_type = 'Iscrizione da Squadra'
      `, [eventId, m.user_id, teamDate]);
    }
    
    // Cleanup any empty squads for this event
    await client.query(`
      DELETE FROM event_squads 
      WHERE event_id = $1 
      AND id NOT IN (SELECT squad_id FROM event_squad_members)
    `, [eventId]);
    
    await client.query('COMMIT');
    res.json({ message: 'Squadra ritirata con successo' });
  } catch (err: any) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

app.delete('/api/events/:id/teams/:teamId', authenticateToken, async (req: any, res) => {
  const client = await pool.connect();
  try {
    const { id: eventId, teamId } = req.params;
    
    const eventCheck = await client.query('SELECT * FROM events WHERE id = $1', [eventId]);
    if (eventCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Evento non trovato' });
    }
    
    const event = eventCheck.rows[0];
    if (event.status === 'validated' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Questa gara è stata convalidata e le squadre non possono più essere modificate.' });
    }
    
    if (req.user.role !== 'admin' && event.created_by !== req.user.id && event.location !== req.user.society) {
      return res.status(403).json({ error: 'Non autorizzato a eliminare la squadra' });
    }

    await client.query('BEGIN');

    // Remove team_id from competitions
    await client.query(`
      UPDATE competitions SET team_id = NULL, team_name = NULL 
      WHERE team_id = $1 AND event_id = $2
    `, [teamId, eventId]);

    // Delete team (cascade will handle team_members)
    const deleted = await client.query(`DELETE FROM teams WHERE id = $1 AND competition_name = $2 RETURNING *`, [teamId, event.name]);

    if (deleted.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Squadra non trovata' });
    }

    await client.query('COMMIT');
    res.json({ success: true });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Errore nell\'eliminazione della squadra' });
  } finally {
    client.release();
  }
});

app.get('/api/events/:id/results', authenticateToken, async (req: any, res) => {
  try {
    const eventId = req.params.id;
    const evRes = await pool.query('SELECT location, created_by, discipline FROM events WHERE id = $1', [eventId]);
    const evRow = evRes.rows[0];
    const eventDiscipline = evRow?.discipline || '';
    const isManager = req.user.role === 'admin' || (req.user.role === 'society' && evRow && (evRow.location === req.user.society || evRow.created_by === req.user.id));

    // Include all registered shooters, even if they don't have a result yet
    const results = await pool.query(`
      SELECT DISTINCT ON (u.id)
        c.*, 
        u.id as user_id,
        u.name as user_name, 
        u.surname as user_surname, 
        u.category, 
        u.discipline_categories,
        u.is_cacciatore,
        u.is_amatore,
        u.qualification, 
        u.society, 
        u.shooter_code,
        r.id as registration_id,
        r.registration_day,
        r.registration_type,
        r.shotgun_brand,
        r.shotgun_model,
        r.cartridge_brand,
        r.cartridge_model,
        r.shooting_session,
        r.notes as registration_notes,
        r.phone as registration_phone,
        sm.bib_number,
        (c.id IS NULL) as is_registered_only
      FROM users u
      LEFT JOIN event_registrations r ON r.user_id = u.id AND r.event_id = $1
      LEFT JOIN competitions c ON c.user_id = u.id AND c.event_id = $1
      LEFT JOIN (
        SELECT DISTINCT ON (registration_id) registration_id, bib_number 
        FROM event_squad_members
      ) sm ON sm.registration_id = r.id
      WHERE r.id IS NOT NULL OR c.id IS NOT NULL
      ORDER BY u.id, c.id DESC NULLS LAST, c.totalscore DESC NULLS LAST, c.shoot_off DESC NULLS LAST
    `, [eventId]);
    
    // Parse JSON fields and redact sensitive PII for non-manager users
    const parsedResults = results.rows.map(r => {
      const isSelf = r.user_id === req.user.id;
      const discCat = resolveCategoryForDisciplineBackend(r, r.discipline || eventDiscipline);
      const effectiveCat = (r.category_at_time && r.category_at_time !== 'N/D') ? r.category_at_time : discCat;
      return {
        ...r,
        category: effectiveCat,
        shooter_code: (isManager || isSelf) ? r.shooter_code : null,
        registration_notes: (isManager || isSelf) ? r.registration_notes : null,
        registration_phone: (isManager || isSelf) ? r.registration_phone : null,
        scores: r.scores ? (typeof r.scores === 'string' ? JSON.parse(r.scores) : r.scores) : [],
        detailedScores: r.detailedscores ? (typeof r.detailedscores === 'string' ? JSON.parse(r.detailedscores) : r.detailedscores) : null,
        seriesFields: r.series_fields ? (typeof r.series_fields === 'string' ? JSON.parse(r.series_fields) : r.series_fields) : null,
        weather: r.weather ? (typeof r.weather === 'string' ? JSON.parse(r.weather) : r.weather) : null,
        seriesImages: r.seriesimages ? (typeof r.seriesimages === 'string' ? JSON.parse(r.seriesimages) : r.seriesimages) : null,
        usedCartridges: r.usedcartridges ? (typeof r.usedcartridges === 'string' ? JSON.parse(r.usedcartridges) : r.usedcartridges) : null,
        chokes: r.chokes ? (typeof r.chokes === 'string' ? JSON.parse(r.chokes) : r.chokes) : null,
        is_registered_only: !r.id
      };
    });

    res.json(parsedResults);
  } catch (err: any) {
    console.error('Error fetching event results:', err);
    res.status(500).json({ error: err.message });
  }
});

// Delete all results for an event (keeps teams, squads, and registrations intact)
app.delete('/api/events/:id/results', authenticateToken, async (req: any, res) => {
  try {
    const eventId = req.params.id;
    if (req.user.role !== 'admin') {
      if (req.user.role !== 'society') {
        return res.status(403).json({ error: 'Non autorizzato a eliminare i risultati di questa gara.' });
      }
      const eventRes = await pool.query('SELECT location, created_by FROM events WHERE id = $1', [eventId]);
      if (eventRes.rows.length === 0) return res.status(404).json({ error: 'Evento non trovato' });
      const ev = eventRes.rows[0];
      if (ev.location !== req.user.society && ev.created_by !== req.user.id) {
        return res.status(403).json({ error: 'Non autorizzato a eliminare i risultati di questa gara.' });
      }
    }

    const delRes = await pool.query('DELETE FROM competitions WHERE event_id = $1', [eventId]);
    console.log(`Deleted ${delRes.rowCount} results for event ${eventId}`);
    res.json({ success: true, deletedCount: delRes.rowCount });
  } catch (err: any) {
    console.error('Error deleting event results:', err);
    res.status(500).json({ error: err.message });
  }
});

// Delete all teams for an event
app.delete('/api/events/:id/teams/all', authenticateToken, async (req: any, res) => {
  const client = await pool.connect();
  try {
    const eventId = req.params.id;
    const eventRes = await client.query('SELECT name, location, created_by, status FROM events WHERE id = $1', [eventId]);
    if (eventRes.rows.length === 0) {
      return res.status(404).json({ error: 'Evento non trovato' });
    }
    const ev = eventRes.rows[0];
    if (ev.status === 'validated' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Questa gara è convalidata e le squadre non possono essere modificate.' });
    }
    if (req.user.role !== 'admin' && ev.location !== req.user.society && ev.created_by !== req.user.id) {
      return res.status(403).json({ error: 'Non autorizzato a eliminare le squadre di questa gara.' });
    }

    await client.query('BEGIN');
    // Clear team references in competitions
    await client.query(`
      UPDATE competitions SET team_id = NULL, team_name = NULL 
      WHERE event_id = $1
    `, [eventId]);

    // Delete teams (CASCADE deletes team_members)
    const delTeams = await client.query(`
      DELETE FROM teams WHERE event_id = $1 OR competition_name = $2
    `, [eventId, ev.name]);

    await client.query('COMMIT');
    res.json({ success: true, deletedCount: delTeams.rowCount });
  } catch (err: any) {
    await client.query('ROLLBACK');
    console.error('Error deleting event teams:', err);
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});


// Register for an event
app.post('/api/events/:id/register', authenticateToken, async (req: any, res) => {
  const { id } = req.params;
  const {
    user_id,
    registration_day,
    registration_type,
    shotgun_brand,
    shotgun_model,
    cartridge_brand,
    cartridge_model,
    shooting_session,
    notes,
    phone
  } = req.body;

  try {
    // Check if event exists and details for email
    const eventResult = await pool.query('SELECT name, start_date, end_date, location, is_management_enabled, discipline, targets, type FROM events WHERE id = $1', [id]);
    if (eventResult.rows.length === 0) {
      return res.status(404).json({ error: 'Evento non trovato' });
    }
    const eventObj = eventResult.rows[0];

    if (!eventObj.is_management_enabled && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Le iscrizioni per questa gara non sono ancora attive.' });
    }

    // Determine the target user ID
    let targetUserId = req.user.id;
    if (user_id && Number(user_id) !== req.user.id) {
      if (req.user.role === 'admin') {
        targetUserId = Number(user_id);
      } else if (req.user.role === 'society') {
        const targetUserCheck = await pool.query('SELECT society FROM users WHERE id = $1', [Number(user_id)]);
        if (targetUserCheck.rows.length === 0) {
          return res.status(404).json({ error: 'Tiratore non trovato.' });
        }
        if (eventObj.location !== req.user.society && targetUserCheck.rows[0].society !== req.user.society) {
          return res.status(403).json({ error: 'Non autorizzato a iscrivere tiratori di altre società a gare esterne.' });
        }
        targetUserId = Number(user_id);
      } else {
        return res.status(403).json({ error: 'Non autorizzato a iscrivere altri utenti.' });
      }
    }

    const { teammate_ids, addToSquad } = req.body;

    // Collect all user IDs to register together (main shooter + teammates)
    const rawTeammateIds = Array.isArray(teammate_ids) ? teammate_ids.map(Number).filter(id => !isNaN(id) && id > 0) : [];
    const allUserIdsToRegister = [targetUserId, ...rawTeammateIds].filter((value, index, self) => self.indexOf(value) === index);

    // Fetch user names for auto note generation
    const usersInfoRes = await pool.query('SELECT id, name, surname FROM users WHERE id = ANY($1)', [allUserIdsToRegister]);
    const usersMap = new Map(usersInfoRes.rows.map(u => [u.id, `${u.surname || ''} ${u.name || ''}`.trim()]));

    let groupNote = notes || '';
    if (allUserIdsToRegister.length > 1) {
      const trioNames = allUserIdsToRegister.map(uid => usersMap.get(uid) || `Tiratore #${uid}`).join(', ');
      const trioTag = `Trio Make a Break: ${trioNames}`;
      groupNote = groupNote ? `${groupNote} | ${trioTag}` : trioTag;
    }

    const maxSquadMembers = 6;

    const registeredRegIds: number[] = [];
    let primaryRegId: number | null = null;

    const isQualReg = /qualif/i.test(String(registration_type || ''));
    const rankingPref = isQualReg ? 'qualifica' : 'categoria';

    const missingCategoryUsers: string[] = [];

    for (const currentUid of allUserIdsToRegister) {
      // Check if user is already registered
      const existingReg = await pool.query(
        'SELECT id FROM event_registrations WHERE event_id = $1 AND user_id = $2',
        [id, currentUid]
      );

      if (existingReg.rows.length > 0) {
        if (currentUid === targetUserId) {
          return res.status(400).json({ error: 'Il tiratore principale è già iscritto a questa gara.' });
        }
        // If teammate is already registered, collect their regId
        registeredRegIds.push(existingReg.rows[0].id);
        continue;
      }

      let regPhoneToSave = phone;
      if (isMaskedValue(phone)) {
        const phoneRes = await pool.query('SELECT phone FROM users WHERE id = $1 LIMIT 1', [currentUid]);
        regPhoneToSave = phoneRes.rows[0]?.phone || null;
      }

      const result = await pool.query(
        `INSERT INTO event_registrations (
          event_id, user_id, registration_day, registration_type,
          shotgun_brand, shotgun_model, cartridge_brand, cartridge_model,
          shooting_session, notes, phone
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        RETURNING *`,
        [id, currentUid, registration_day, registration_type, shotgun_brand, shotgun_model, cartridge_brand, cartridge_model, shooting_session, groupNote, regPhoneToSave]
      );

      const regId = result.rows[0].id;
      registeredRegIds.push(regId);
      if (currentUid === targetUserId) {
        primaryRegId = regId;
      }

      // Create a competition record for the shooter (Le Tue Gare)
      try {
        const compId = `evt_${id}_${currentUid}`;
        const userDetails = await pool.query(
          'SELECT name, surname, shooter_code, birth_date, category, qualification, society, discipline_categories, is_cacciatore, is_amatore FROM users WHERE id = $1',
          [currentUid]
        );
        const uRow = userDetails.rows[0];
        const isCacciatore = uRow?.is_cacciatore || false;
        const isAmatore = uRow?.is_amatore || false;
        const qual = uRow?.qualification || null;
        const soc = uRow?.society || null;
        let discCats = uRow?.discipline_categories || null;
        let cat: string = 'N/D';

        if (isCacciatore) {
          cat = 'Cacciatore';
        } else if (isAmatore) {
          cat = 'Amatore';
        } else {
          let discCat = getCategoryForDisciplineBackend(discCats, eventObj.discipline);
          if (!discCat) {
            const syncedDiscCats = await syncUserDisciplineCategoriesFromFitav(
              currentUid,
              uRow?.shooter_code,
              uRow?.name,
              uRow?.surname,
              uRow?.birth_date
            );
            if (syncedDiscCats) {
              discCats = syncedDiscCats;
              discCat = getCategoryForDisciplineBackend(discCats, eventObj.discipline);
            }
          }
          if (discCat) {
            cat = normalizeCategoryBackend(discCat);
          } else {
            cat = 'N/D';
            if (!isQualReg) {
              missingCategoryUsers.push(`${uRow?.surname || ''} ${uRow?.name || ''}`.trim() || `#${currentUid}`);
            }
          }
        }
        
        const numSeries = Math.ceil((eventObj.targets || 100) / 25);
        const emptyScores = Array(numSeries).fill(0);

        await pool.query(
          `INSERT INTO competitions (
            id, user_id, name, date, enddate, location, discipline, level, 
            totalscore, totaltargets, averageperseries, scores, event_id,
            category_at_time, qualification_at_time, society_at_time, ranking_preference, hidden_from_user
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, FALSE)
          ON CONFLICT (id) DO UPDATE SET 
            name = EXCLUDED.name, date = EXCLUDED.date, enddate = EXCLUDED.enddate, 
            location = EXCLUDED.location, discipline = EXCLUDED.discipline, level = EXCLUDED.level,
            totaltargets = EXCLUDED.totaltargets, event_id = EXCLUDED.event_id,
            ranking_preference = EXCLUDED.ranking_preference,
            hidden_from_user = FALSE`,
          [
            compId, currentUid, eventObj.name, eventObj.start_date, eventObj.end_date || null, 
            eventObj.location, normalizeDisciplineBackend(eventObj.discipline), eventObj.type || 'Regionale',
            0, eventObj.targets || 100, 0, JSON.stringify(emptyScores), id,
            cat, qual, soc, rankingPref
          ]
        );
      } catch (compErr) {
        console.error('Error creating linked competition record:', compErr);
      }

      // Only fill target user's profile fields if currently empty (never overwrite saved equipment or teammates)
      if (currentUid === targetUserId) {
        if (phone && !isMaskedValue(phone)) {
          await pool.query("UPDATE users SET phone = $1 WHERE id = $2 AND NULLIF(TRIM(COALESCE(phone, '')), '') IS NULL", [phone, currentUid]);
        }
        if (shotgun_brand) {
          await pool.query("UPDATE users SET shotgun_brand = $1 WHERE id = $2 AND NULLIF(TRIM(COALESCE(shotgun_brand, '')), '') IS NULL", [shotgun_brand, currentUid]);
        }
        if (shotgun_model) {
          await pool.query("UPDATE users SET shotgun_model = $1 WHERE id = $2 AND NULLIF(TRIM(COALESCE(shotgun_model, '')), '') IS NULL", [shotgun_model, currentUid]);
        }
        if (cartridge_brand) {
          await pool.query("UPDATE users SET cartridge_brand = $1 WHERE id = $2 AND NULLIF(TRIM(COALESCE(cartridge_brand, '')), '') IS NULL", [cartridge_brand, currentUid]);
        }
        if (cartridge_model) {
          await pool.query("UPDATE users SET cartridge_model = $1 WHERE id = $2 AND NULLIF(TRIM(COALESCE(cartridge_model, '')), '') IS NULL", [cartridge_model, currentUid]);
        }
      }
    }

    if (!primaryRegId && registeredRegIds.length > 0) {
      primaryRegId = registeredRegIds[0];
    }

    // Handle automatic squad assignment if time is specified OR if explicitly requested
    const isTimeFormat = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/.test(shooting_session);
    
    if (isTimeFormat || (addToSquad && (req.user.role === 'admin' || req.user.role === 'society'))) {
      if (isTimeFormat) {
        // Find existing squad for this time and day (handle date format normalization)
        let altDay = registration_day;
        if (registration_day && registration_day.includes('-')) {
          const parts = registration_day.split('-');
          altDay = `${parts[2]}/${parts[1]}/${parts[0]}`;
        } else if (registration_day && registration_day.includes('/')) {
          const parts = registration_day.split('/');
          altDay = `${parts[2]}-${parts[1]}-${parts[0]}`;
        }

        let squadRes = await pool.query(
          'SELECT id FROM event_squads WHERE event_id = $1 AND (squad_day = $2 OR squad_day = $3) AND start_time = $4 AND round_number = 1 ORDER BY id ASC',
          [id, registration_day, altDay, shooting_session]
        );
        
        let squadId = null;
        for (const s of squadRes.rows) {
          const membersCount = await pool.query('SELECT COUNT(*) FROM event_squad_members WHERE squad_id = $1', [s.id]);
          const currentCount = parseInt(membersCount.rows[0].count);
          // Check if this squad has space for ALL members to register together
          if (currentCount + registeredRegIds.length <= maxSquadMembers) {
            squadId = s.id;
            break;
          }
        }

        if (!squadId) {
          // Create new squad
          const maxSquadNumRes = await pool.query('SELECT MAX(squad_number) as max_num FROM event_squads WHERE event_id = $1 AND (squad_day = $2 OR squad_day = $3)', [id, registration_day, altDay]);
          const nextSquadNum = (maxSquadNumRes.rows[0].max_num || 0) + 1;
          
          const newSquad = await pool.query(
            'INSERT INTO event_squads (event_id, squad_number, field_number, round_number, squad_day, start_time) VALUES ($1, $2, 1, 1, $3, $4) RETURNING id',
            [id, nextSquadNum, registration_day, shooting_session]
          );
          squadId = newSquad.rows[0].id;
        }

        // Add all registeredRegIds to squad
        for (const rId of registeredRegIds) {
          // Check if already in squad
          const inSquadCheck = await pool.query('SELECT 1 FROM event_squad_members WHERE squad_id = $1 AND registration_id = $2', [squadId, rId]);
          if (inSquadCheck.rows.length === 0) {
            const maxBibResult = await pool.query('SELECT MAX(bib_number) as max_bib FROM event_squad_members sm JOIN event_squads s ON sm.squad_id = s.id WHERE s.event_id = $1', [id]);
            const nextBib = (maxBibResult.rows[0].max_bib || 0) + 1;
            const nextPosRes = await pool.query('SELECT MAX(position) as max_pos FROM event_squad_members WHERE squad_id = $1', [squadId]);
            const nextPos = (nextPosRes.rows[0].max_pos || 0) + 1;

            await pool.query(
              'INSERT INTO event_squad_members (squad_id, registration_id, position, bib_number) VALUES ($1, $2, $3, $4)',
              [squadId, rId, nextPos, nextBib]
            );
          }
        }
      }
    }
    
    // Fetch the NEW record with JOINED details to ensure frontend has all fields
    const finalResult = await pool.query(
      `SELECT 
        r.id, r.event_id, r.user_id, r.registration_day, r.registration_type, 
        r.shotgun_brand, r.shotgun_model, r.cartridge_brand, r.cartridge_model, 
        r.shooting_session, r.notes, r.phone, r.created_at,
        u.name as first_name, u.surname as last_name, u.shooter_code, u.society, u.category, u.discipline_categories, u.is_cacciatore, u.is_amatore, u.qualification, u.email
       FROM event_registrations r
       JOIN users u ON r.user_id = u.id
       WHERE r.id = $1`,
      [primaryRegId]
    );

    const responseRow = finalResult.rows[0]
      ? (() => {
          const baseRow = {
            ...finalResult.rows[0],
            category: resolveCategoryForDisciplineBackend(finalResult.rows[0], eventObj.discipline),
            ...(missingCategoryUsers.length > 0
              ? {
                  category_warning: `Categoria non trovata in "Discipline Categories" per la disciplina ${eventObj.discipline} (${missingCategoryUsers.join(', ')}). Aggiorna dalla Banca Dati FITAV; nel frattempo è stato impostato N/D.`,
                  missing_category_discipline: eventObj.discipline,
                }
              : {}),
          };
          if (baseRow.user_id === req.user.id) return baseRow;
          const rawEmail = baseRow.email ? String(baseRow.email).trim() : '';
          const rawPhone = baseRow.phone ? String(baseRow.phone).trim() : '';
          return {
            ...baseRow,
            email: rawEmail ? maskEmail(rawEmail) : baseRow.email,
            phone: rawPhone ? maskPhone(rawPhone) : baseRow.phone,
            email_masked: !!rawEmail && !isFitavPlaceholderEmail(rawEmail),
            phone_masked: !!rawPhone,
            has_real_email: !!rawEmail && !isFitavPlaceholderEmail(rawEmail),
            has_phone: !!rawPhone,
          };
        })()
      : null;

    // Fetch target user for email notification
    const targetUserRes = await pool.query('SELECT name, surname, email, email_verified, language FROM users WHERE id = $1', [targetUserId]);
    const targetUser = targetUserRes.rows[0];

    // Send email if email exists and verified
    if (targetUser && targetUser.email && targetUser.email_verified) {
      const eventDateRange = eventObj.start_date === eventObj.end_date 
        ? eventObj.start_date 
        : `${eventObj.start_date} - ${eventObj.end_date}`;
      
      const isSocietyAction = (req.user.role === 'admin' || req.user.role === 'society') && req.user.id !== targetUserId;

      sendRegistrationEmail(
        targetUser.email,
        `${targetUser.name} ${targetUser.surname}`,
        eventObj.name,
        eventDateRange,
        eventObj.location,
        phone || '-',
        registration_day || '-',
        shooting_session || '-',
        targetUser.language || 'it',
        isSocietyAction
      ).catch(err => console.error('Error in sendRegistrationEmail background call:', err));
    }

    res.json(responseRow);
  } catch (error) {
    console.error('Error registering for event:', {
      eventId: id,
      userId: req.user?.id,
      error: error instanceof Error ? error.message : error,
      stack: error instanceof Error ? error.stack : undefined
    });
    res.status(500).json({ 
      error: 'Errore durante la registrazione. Riprova più tardi.',
      details: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// Get user's own registrations
app.get('/api/user/registrations', authenticateToken, async (req: any, res) => {
  try {
    const result = await pool.query(
      `SELECT 
        r.id, r.event_id, r.user_id, r.registration_day, r.registration_type, 
        r.shotgun_brand, r.shotgun_model, r.cartridge_brand, r.cartridge_model, 
        r.shooting_session, r.notes, r.phone, r.created_at,
        u.name as first_name, u.surname as last_name, u.shooter_code, u.society, u.category, u.discipline_categories, u.is_cacciatore, u.is_amatore, u.qualification,
        e.name as event_name, e.start_date, e.end_date, e.location as event_location, e.discipline as event_discipline, e.poster_url as event_poster_url
       FROM event_registrations r
       JOIN events e ON r.event_id = e.id
       JOIN users u ON r.user_id = u.id
       WHERE r.user_id = $1
       ORDER BY r.registration_day DESC`,
      [req.user.id]
    );
    res.json(result.rows.map((row: any) => ({
      ...row,
      category: resolveCategoryForDisciplineBackend(row, row.event_discipline),
      event_poster_url: stripPosterForList(row.event_poster_url, `/api/events/${encodeURIComponent(row.event_id)}/poster`)
    })));
  } catch (error: any) {
    console.error('Error fetching user registrations:', error);
    res.status(500).json({ error: 'Failed to fetch registrations: ' + error.message });
  }
});

// Get registrations for an event
app.get('/api/events/:id/registrations', authenticateToken, async (req: any, res) => {
  const { id } = req.params;
  try {
    const evRes = await pool.query('SELECT location, created_by, discipline FROM events WHERE id = $1', [id]);
    const evRow = evRes.rows[0];
    const eventDiscipline = evRow?.discipline || '';
    const isManager = req.user.role === 'admin' || (req.user.role === 'society' && evRow && (evRow.location === req.user.society || evRow.created_by === req.user.id));

    const result = await pool.query(
      `SELECT 
        r.id, r.event_id, r.user_id, r.registration_day, r.registration_type, 
        r.shotgun_brand, r.shotgun_model, r.cartridge_brand, r.cartridge_model, 
        r.shooting_session, r.notes, r.phone, r.created_at,
        u.name as first_name, u.surname as last_name, u.shooter_code, u.society, u.category, u.discipline_categories, u.is_cacciatore, u.is_amatore, u.qualification, u.email,
        r.original_registration_day, r.original_shooting_session,
        (SELECT bib_number FROM event_squad_members sm JOIN event_squads s ON sm.squad_id = s.id WHERE sm.registration_id = r.id AND s.event_id = r.event_id LIMIT 1) as bib_number
       FROM event_registrations r
       JOIN users u ON r.user_id = u.id
       WHERE r.event_id = $1`,
      [id]
    );

    const safeRows = result.rows.map(r => {
      const isSelf = r.user_id === req.user.id;
      const withCategory = {
        ...r,
        category: resolveCategoryForDisciplineBackend(r, eventDiscipline),
      };
      if (isSelf) return withCategory;
      if (isManager) {
        const rawEmail = withCategory.email ? String(withCategory.email).trim() : '';
        const rawPhone = withCategory.phone ? String(withCategory.phone).trim() : '';
        return {
          ...withCategory,
          email: rawEmail ? maskEmail(rawEmail) : withCategory.email,
          phone: rawPhone ? maskPhone(rawPhone) : withCategory.phone,
          email_masked: !!rawEmail && !isFitavPlaceholderEmail(rawEmail),
          phone_masked: !!rawPhone,
          has_real_email: !!rawEmail && !isFitavPlaceholderEmail(rawEmail),
          has_phone: !!rawPhone,
        };
      }
      return {
        ...withCategory,
        phone: null,
        email: null,
        notes: null,
        shooter_code: null
      };
    });
    res.json(safeRows);
  } catch (error) {
    console.error('Error fetching registrations:', error);
    res.status(500).json({ error: 'Failed to fetch registrations' });
  }
});

// Update a registration
app.put('/api/events/:eventId/registrations/:registrationId', authenticateToken, async (req: any, res) => {
  const { eventId, registrationId } = req.params;
  const {
    registration_day,
    registration_type,
    shotgun_brand,
    shotgun_model,
    cartridge_brand,
    cartridge_model,
    shooting_session,
    notes,
    phone
  } = req.body;

  try {
    // Check authorization: only admin, society of the event, or the user themselves
    const regCheck = await pool.query('SELECT user_id, event_id FROM event_registrations WHERE id = $1 AND event_id = $2', [registrationId, eventId]);
    if (regCheck.rows.length === 0) return res.status(404).json({ error: 'Registrazione non trovata' });

    const eventCheck = await pool.query('SELECT location, start_date, name, end_date, discipline FROM events WHERE id = $1', [eventId]);
    const eventObj = eventCheck.rows[0];
    const isOwner = regCheck.rows[0].user_id === req.user.id;
    const isAdmin = req.user.role === 'admin';
    const isSociety = req.user.role === 'society' && req.user.society === eventObj?.location;

    if (!isOwner && !isAdmin && !isSociety) {
      return res.status(403).json({ error: 'Non hai i permessi per modificare questa iscrizione' });
    }

    // Deadline check for self-service
    if (isOwner && !isAdmin && !isSociety) {
      const eventStartDate = new Date(eventObj.start_date);
      const deadline = new Date(eventStartDate);
      deadline.setDate(deadline.getDate() - 1);
      deadline.setHours(16, 0, 0, 0);

      if (new Date() > deadline) {
        return res.status(403).json({ error: 'Termine ultimo per la modifica autonoma superato (ore 16:00 del giorno precedente l\'inizio gara).' });
      }
    }

    // Check existing registration to track history and detect changes
    const oldReg = await pool.query('SELECT registration_day, shooting_session, original_registration_day, original_shooting_session FROM event_registrations WHERE id = $1', [registrationId]);
    const { registration_day: oldDay, shooting_session: oldSession, original_registration_day: oldOrigDay, original_shooting_session: oldOrigSession } = oldReg.rows[0];

    // Track original if not set yet (first modification)
    let newOrigRegDay = oldOrigDay;
    let newOrigShootingSession = oldOrigSession;
    
    if (!oldOrigDay && oldDay !== registration_day) {
        newOrigRegDay = oldDay;
    }
    if (!oldOrigSession && oldSession !== shooting_session) {
        newOrigShootingSession = oldSession;
    }

    const existingPhoneRes = isMaskedValue(phone)
      ? await pool.query('SELECT phone FROM event_registrations WHERE id = $1 AND event_id = $2 LIMIT 1', [registrationId, eventId])
      : null;
    const effectiveRegPhone = isMaskedValue(phone)
      ? (existingPhoneRes?.rows[0]?.phone || null)
      : phone;

    const updateResult = await pool.query(
      `UPDATE event_registrations SET 
        registration_day = $1, registration_type = $2, shotgun_brand = $3, 
        shotgun_model = $4, cartridge_brand = $5, cartridge_model = $6, 
        shooting_session = $7, notes = $8, phone = $9, updated_at = CURRENT_TIMESTAMP,
        original_registration_day = $12, original_shooting_session = $13
      WHERE id = $10 AND event_id = $11
      RETURNING *`,
      [registration_day, registration_type, shotgun_brand, shotgun_model, cartridge_brand, cartridge_model, shooting_session, notes, effectiveRegPhone, registrationId, eventId, newOrigRegDay, newOrigShootingSession]
    );

    if (updateResult.rows.length === 0) {
      return res.status(404).json({ error: 'Registrazione non trovata' });
    }

    // Keep linked competition ranking_preference in sync with registration_type
    try {
      const updatedRankingPref = /qualif/i.test(String(registration_type || '')) ? 'qualifica' : 'categoria';
      await pool.query(
        'UPDATE competitions SET ranking_preference = $1 WHERE event_id = $2 AND user_id = $3',
        [updatedRankingPref, eventId, regCheck.rows[0].user_id]
      );
      await syncEventParticipantPositions(eventId);
    } catch (syncPrefErr) {
      console.error('Error syncing ranking_preference on registration update:', syncPrefErr);
    }

    // Check if squad reassignment logic is needed
    const changed = oldDay !== registration_day || oldSession !== shooting_session;

    // Fetch user details for email
    const userResult = await pool.query('SELECT name, surname, email, email_verified, language FROM users WHERE id = $1', [regCheck.rows[0].user_id]);
    const targetUser = userResult.rows[0];
    
    // Fetch the UPDATED record with JOINED details to ensure frontend has all fields
    const finalResult = await pool.query(
      `SELECT 
        r.id, r.event_id, r.user_id, r.registration_day, r.registration_type, 
        r.shotgun_brand, r.shotgun_model, r.cartridge_brand, r.cartridge_model, 
        r.shooting_session, r.notes, r.phone, r.created_at,
        u.name as first_name, u.surname as last_name, u.shooter_code, u.society, u.category, u.discipline_categories, u.is_cacciatore, u.is_amatore, u.qualification, u.email
       FROM event_registrations r
       JOIN users u ON r.user_id = u.id
       WHERE r.id = $1`,
      [registrationId]
    );
    if (finalResult.rows[0]) {
      finalResult.rows[0].category = resolveCategoryForDisciplineBackend(finalResult.rows[0], eventObj?.discipline);
      if (finalResult.rows[0].user_id !== req.user.id) {
        const rawEmail = finalResult.rows[0].email ? String(finalResult.rows[0].email).trim() : '';
        const rawPhone = finalResult.rows[0].phone ? String(finalResult.rows[0].phone).trim() : '';
        finalResult.rows[0] = {
          ...finalResult.rows[0],
          email: rawEmail ? maskEmail(rawEmail) : finalResult.rows[0].email,
          phone: rawPhone ? maskPhone(rawPhone) : finalResult.rows[0].phone,
          email_masked: !!rawEmail && !isFitavPlaceholderEmail(rawEmail),
          phone_masked: !!rawPhone,
          has_real_email: !!rawEmail && !isFitavPlaceholderEmail(rawEmail),
          has_phone: !!rawPhone,
        };
      }
    }

    // Send email if email exists and verified
    if (targetUser && targetUser.email && targetUser.email_verified) {
      const eventDateRange = eventObj.start_date === eventObj.end_date 
        ? eventObj.start_date 
        : `${eventObj.start_date} - ${eventObj.end_date}`;
      
      const isSocietyAction = (req.user.role === 'admin' || req.user.role === 'society') && req.user.id !== targetUser.id;

      sendRegistrationModifiedEmail(
        targetUser.email,
        `${targetUser.name} ${targetUser.surname}`,
        eventObj.name,
        eventDateRange,
        eventObj.location,
        phone || '-',
        registration_day || '-',
        shooting_session || '-',
        targetUser.language || 'it',
        isSocietyAction
      ).catch(err => console.error('Error in sendRegistrationModifiedEmail background call:', err));
    }

    res.json(finalResult.rows[0]);

    // Handle squad assignment if day/time changed OR if explicitly requested
    const { addToSquad } = req.body;
    const isTimeFormat = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/.test(shooting_session);
    
    if (changed || (addToSquad && (isAdmin || isSociety))) {
      try {
        // Find squad and position before removal to reorder others
        const oldSquadInfo = await pool.query(
          `SELECT squad_id, position FROM event_squad_members 
           WHERE registration_id = $1 
           AND squad_id IN (SELECT id FROM event_squads WHERE event_id = $2)`,
          [registrationId, eventId]
        );

        if (oldSquadInfo.rows.length > 0) {
          const { squad_id: oldSqId, position: oldPos } = oldSquadInfo.rows[0];

          // Remove from squad
          await pool.query(
            "DELETE FROM event_squad_members WHERE registration_id = $1 AND squad_id = $2",
            [registrationId, oldSqId]
          );

          // Shift others UP to fill the gap
          await pool.query(
            "UPDATE event_squad_members SET position = position - 1 WHERE squad_id = $1 AND position > $2",
            [oldSqId, oldPos]
          );
        }

        if (isTimeFormat) {
          // Find existing squad for this time and day (handle date format normalization)
          let altDay = registration_day;
          if (registration_day && registration_day.includes('-')) {
            const parts = registration_day.split('-');
            altDay = `${parts[2]}/${parts[1]}/${parts[0]}`;
          } else if (registration_day && registration_day.includes('/')) {
            const parts = registration_day.split('/');
            altDay = `${parts[2]}-${parts[1]}-${parts[0]}`;
          }

          let squadRes = await pool.query(
            'SELECT id FROM event_squads WHERE event_id = $1 AND (squad_day = $2 OR squad_day = $3) AND start_time = $4 AND round_number = 1 ORDER BY id ASC',
            [eventId, registration_day, altDay, shooting_session]
          );
          
          let squadId = null;
          for (const s of squadRes.rows) {
            const membersCount = await pool.query('SELECT COUNT(*) FROM event_squad_members WHERE squad_id = $1', [s.id]);
            if (parseInt(membersCount.rows[0].count) < 6) {
              squadId = s.id;
              break;
            }
          }

          if (!squadId) {
            // Create new squad
            const maxSquadNumRes = await pool.query('SELECT MAX(squad_number) as max_num FROM event_squads WHERE event_id = $1 AND squad_day = $2', [eventId, registration_day]);
            const nextSquadNum = (maxSquadNumRes.rows[0].max_num || 0) + 1;
            
            const newSquad = await pool.query(
              'INSERT INTO event_squads (event_id, squad_number, field_number, round_number, squad_day, start_time) VALUES ($1, $2, 1, 1, $3, $4) RETURNING id',
              [eventId, nextSquadNum, registration_day, shooting_session]
            );
            squadId = newSquad.rows[0].id;
          }

          // Add to squad
          const maxBibResult = await pool.query('SELECT MAX(bib_number) as max_bib FROM event_squad_members sm JOIN event_squads s ON sm.squad_id = s.id WHERE s.event_id = $1', [eventId]);
          const nextBib = (maxBibResult.rows[0].max_bib || 0) + 1;
          const nextPosRes = await pool.query('SELECT MAX(position) as max_pos FROM event_squad_members WHERE squad_id = $1', [squadId]);
          const nextPos = (nextPosRes.rows[0].max_pos || 0) + 1;

          await pool.query(
            'INSERT INTO event_squad_members (squad_id, registration_id, position, bib_number) VALUES ($1, $2, $3, $4)',
            [squadId, registrationId, nextPos, nextBib]
          );

          // Cleanup any empty squads for this event (the one we might have just left)
          await pool.query(`
            DELETE FROM event_squads 
            WHERE event_id = $1 
            AND id NOT IN (SELECT squad_id FROM event_squad_members)
          `, [eventId]);
        }
      } catch (squadErr) {
        console.error('Error auto-assigning squad during update:', squadErr);
        // We don't fail the whole request if squad assignment fails during update
      }
    }
  } catch (error: any) {
    console.error('Error updating registration:', error);
    res.status(500).json({ error: 'Errore durante l\'aggiornamento dell\'iscrizione: ' + error.message });
  }
});

// Delete a registration
app.delete('/api/events/:eventId/registrations/:registrationId', authenticateToken, async (req: any, res) => {
  const { eventId, registrationId } = req.params;

  try {
    // Check authorization
    const regCheck = await pool.query('SELECT user_id FROM event_registrations WHERE id = $1 AND event_id = $2', [registrationId, eventId]);
    if (regCheck.rows.length === 0) return res.status(404).json({ error: 'Registrazione non trovata' });

    const eventCheck = await pool.query('SELECT location, start_date FROM events WHERE id = $1', [eventId]);
    const eventObj = eventCheck.rows[0];
    const isOwner = regCheck.rows[0].user_id === req.user.id;
    const isAdmin = req.user.role === 'admin';
    const isSociety = req.user.role === 'society' && req.user.society === eventObj?.location;

    if (!isOwner && !isAdmin && !isSociety) {
      return res.status(403).json({ error: 'Non hai i permessi per eliminare questa iscrizione' });
    }

    // Deadline check for self-service
    if (isOwner && !isAdmin && !isSociety) {
      const eventStartDate = new Date(eventObj.start_date);
      const deadline = new Date(eventStartDate);
      deadline.setDate(deadline.getDate() - 1);
      deadline.setHours(16, 0, 0, 0);

      if (new Date() > deadline) {
        return res.status(403).json({ error: 'Termine ultimo per la cancellazione autonoma superato (ore 16:00 del giorno precedente l\'inizio gara).' });
      }
    }

    // Check if user is in any squad and if it's locked
    const squadCheck = await pool.query(
      `SELECT sm.squad_id, s.is_locked 
       FROM event_squad_members sm 
       JOIN event_squads s ON sm.squad_id = s.id 
       WHERE sm.registration_id = $1`,
      [registrationId]
    );

    const isAnySquadLocked = squadCheck.rows.some(s => s.is_locked);

    // If shooter (owner) tries to delete but the squad is locked
    if (isOwner && isAnySquadLocked && !isAdmin && !isSociety) {
      return res.status(400).json({ error: 'squad_locked_contact_society' });
    }

    if (squadCheck.rows.length > 0 && !isOwner) {
      return res.status(400).json({ error: 'Impossibile eliminare l\'iscrizione: il tiratore è già assegnato a una batteria. Rimuovilo prima dalla batteria.' });
    }

    // Fetch details for email BEFORE deletion
    const detailsResult = await pool.query(`
      SELECT u.name, u.surname, u.email, u.email_verified, u.language, e.name as event_name, e.location
      FROM event_registrations r
      JOIN users u ON r.user_id = u.id
      JOIN events e ON r.event_id = e.id
      WHERE r.id = $1
    `, [registrationId]);
    const details = detailsResult.rows[0];

    // Find the squad and position before deletion to reorder others
    const squadInfo = await pool.query(
      'SELECT squad_id, position FROM event_squad_members WHERE registration_id = $1',
      [registrationId]
    );
    const affectedSquadId = squadInfo.rows[0]?.squad_id;
    const oldPosition = squadInfo.rows[0]?.position;

    // Remove from competition records if totalscore is 0 (hasn't started yet)
    await pool.query(
      'DELETE FROM competitions WHERE id = $1 AND totalscore = 0',
      [`evt_${eventId}_${regCheck.rows[0].user_id}`]
    );

    // If they were in a squad, manually remove and update positions to avoid gap
    if (affectedSquadId && oldPosition) {
      await pool.query(
        'DELETE FROM event_squad_members WHERE registration_id = $1 AND squad_id = $2',
        [registrationId, affectedSquadId]
      );
      await pool.query(
        'UPDATE event_squad_members SET position = position - 1 WHERE squad_id = $1 AND position > $2',
        [affectedSquadId, oldPosition]
      );
    }

    await pool.query('DELETE FROM event_registrations WHERE id = $1 AND event_id = $2', [registrationId, eventId]);

    // Cleanup any empty squads for this event
    await pool.query(`
      DELETE FROM event_squads 
      WHERE event_id = $1 
      AND id NOT IN (SELECT squad_id FROM event_squad_members)
    `, [eventId]);

    // Send unregistration email if email exists and verified
    if (details && details.email && details.email_verified) {
      sendUnregistrationEmail(
        details.email,
        `${details.name} ${details.surname}`,
        details.event_name,
        details.location,
        details.language || 'it',
        (isAdmin || isSociety) && !isOwner
      ).catch(err => console.error('Error in sendUnregistrationEmail background call:', err));
    }

    res.json({ message: 'Iscrizione eliminata con successo' });
  } catch (error) {
    console.error('Error deleting registration:', error);
    res.status(500).json({ error: 'Errore durante l\'eliminazione dell\'iscrizione' });
  }
});

// Generate squads for an event
app.post('/api/events/:id/squads/generate', authenticateToken, async (req: any, res) => {
  const { id } = req.params;
  const { fieldsCount, startTime } = req.body;

  try {
    // Check authorization
    const eventResult = await pool.query('SELECT * FROM events WHERE id = $1', [id]);
    if (eventResult.rows.length === 0) return res.status(404).json({ error: 'Event not found' });
    const event = eventResult.rows[0];

    if (!event.is_management_enabled && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'La gestione batterie per questa gara non è attiva.' });
    }
    if (event.status === 'validated' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Questa gara è convalidata e le batterie non possono essere modificate.' });
    }

    if (req.user.role !== 'admin') {
      if (req.user.role !== 'society' || (event.location !== req.user.society && event.created_by !== req.user.id)) {
        return res.status(403).json({ error: 'Unauthorized' });
      }
    }

    // Get registrations filtered by day if requested
    let regQuery = 'SELECT id, shooting_session FROM event_registrations WHERE event_id = $1';
    let regParams: any[] = [id];
    const { registrationDay } = req.body;
    
    console.log('Generating squads for event:', id, 'Registration day filter:', registrationDay);
    
    if (registrationDay && registrationDay !== 'all') {
      // Handle both YYYY-MM-DD and DD/MM/YYYY if they exist in DB
      regQuery += ' AND (registration_day = $2 OR registration_day = $3)';
      
      let altDay = registrationDay;
      if (registrationDay.includes('-')) {
        const parts = registrationDay.split('-');
        altDay = `${parts[2]}/${parts[1]}/${parts[0]}`;
      } else if (registrationDay.includes('/')) {
        const parts = registrationDay.split('/');
        altDay = `${parts[2]}-${parts[1]}-${parts[0]}`;
      }
      
      regParams.push(registrationDay, altDay);
    }
    const regResult = await pool.query(regQuery, regParams);
    console.log('Query result count:', regResult.rows.length);
    
    if (regResult.rows.length === 0) {
      return res.status(400).json({ error: 'Nessun tiratore trovato per i criteri selezionati.' });
    }

    const eventUseFields = event.use_fields_capacity === true;
    const fieldsCountValue = eventUseFields ? (fieldsCount || event.total_fields || 1) : 1;
    // Always clear squads for the selected day before regenerating them
    if (registrationDay && registrationDay !== 'all') {
      let altDay = registrationDay;
      if (registrationDay.includes('-')) {
        const parts = registrationDay.split('-');
        altDay = `${parts[2]}/${parts[1]}/${parts[0]}`;
      } else if (registrationDay.includes('/')) {
        const parts = registrationDay.split('/');
        altDay = `${parts[2]}-${parts[1]}-${parts[0]}`;
      }
      await pool.query('DELETE FROM event_squads WHERE event_id = $1 AND (squad_day = $2 OR squad_day = $3)', [id, registrationDay, altDay]);
    } else {
      await pool.query('DELETE FROM event_squads WHERE event_id = $1', [id]);
    }

    const isTimeFormat = (val: string) => /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/.test(val);

    // Filter registrations
    const specificTime = regResult.rows.filter(r => isTimeFormat(r.shooting_session));
    const morningPool = regResult.rows.filter(r => r.shooting_session === 'morning');
    const afternoonPool = regResult.rows.filter(r => r.shooting_session === 'afternoon');
    const randomPool = regResult.rows.filter(r => 
      !isTimeFormat(r.shooting_session) && 
      r.shooting_session !== 'morning' && 
      r.shooting_session !== 'afternoon'
    );

    // Shuffle pools
    const shuffle = (array: any[]) => {
      for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
      }
    };
    shuffle(morningPool);
    shuffle(afternoonPool);
    shuffle(randomPool);

    // Structure to hold squads in memory: Map<time, Array<squad>>
    const finalSquads: Map<string, Array<{ field: number, members: number[] }>> = new Map();

    const squadCapacity = 6;

    // Pass 1: Assign preferred specific HH:MM times
    for (const reg of specificTime) {
      const time = reg.shooting_session;
      if (!finalSquads.has(time)) {
        finalSquads.set(time, []);
      }

      const squadsAtTime = finalSquads.get(time)!;
      let placed = false;

      for (const squad of squadsAtTime) {
        if (squad.members.length < squadCapacity) {
          squad.members.push(reg.id);
          placed = true;
          break;
        }
      }

      if (!placed && squadsAtTime.length < fieldsCountValue) {
        const field = squadsAtTime.length + 1;
        squadsAtTime.push({ field, members: [reg.id] });
        placed = true;
      }

      if (!placed) randomPool.push(reg);
    }

    // Helper to check time constraints
    const timeToMinutes = (t: string) => {
      const [h, m] = t.split(':').map(Number);
      return h * 60 + m;
    };
    const MORNING_END = timeToMinutes('13:00');
    const AFTERNOON_START = timeToMinutes('13:20');

    // Pass 2: Fill remaining with combined pool logic
    const [startH, startM] = startTime.split(':').map(Number);
    let currentH = startH;
    let currentM = startM;

    let morningIdx = 0;
    let afternoonIdx = 0;
    let randomIdx = 0;

    const hasMore = () => morningIdx < morningPool.length || afternoonIdx < afternoonPool.length || randomIdx < randomPool.length;

    while (hasMore()) {
      const timeStr = `${currentH.toString().padStart(2, '0')}:${currentM.toString().padStart(2, '0')}`;
      const currentMinutes = timeToMinutes(timeStr);
      
      if (!finalSquads.has(timeStr)) {
        finalSquads.set(timeStr, []);
      }

      const squadsAtTime = finalSquads.get(timeStr)!;

      // Ensure fields are available at this slot
      while (squadsAtTime.length < fieldsCountValue && hasMore()) {
        squadsAtTime.push({ field: squadsAtTime.length + 1, members: [] });
      }

      // Fill existing squads at this time
      for (const squad of squadsAtTime) {
        while (squad.members.length < squadCapacity) {
          let selected = null;
          if (currentMinutes < MORNING_END && morningIdx < morningPool.length) {
            selected = morningPool[morningIdx++];
          } else if (currentMinutes >= AFTERNOON_START && afternoonIdx < afternoonPool.length) {
            selected = afternoonPool[afternoonIdx++];
          } else if (randomIdx < randomPool.length) {
            selected = randomPool[randomIdx++];
          } else {
            break;
          }
          if (selected) squad.members.push(selected.id);
        }
      }

      // Move to next 20-min slot
      currentM += 20;
      if (currentM >= 60) {
        currentH += Math.floor(currentM / 60);
        currentM = currentM % 60;
      }
      if (currentH > 22) break;
    }

    // Remove empty squads
    for (const [time, squads] of finalSquads.entries()) {
      const filtered = squads.filter(s => s.members.length > 0);
      if (filtered.length === 0) finalSquads.delete(time);
      else finalSquads.set(time, filtered);
    }

    // Insert into DB
    let squadCounter = 1;
    let bibCounter = 1;

    // Get max bib for continuing numbering if needed
    if (registrationDay && registrationDay !== 'all') {
      const maxBibRes = await pool.query(`
        SELECT MAX(sm.bib_number) as max_bib 
        FROM event_squad_members sm 
        JOIN event_squads s ON sm.squad_id = s.id 
        WHERE s.event_id = $1
      `, [id]);
      bibCounter = (maxBibRes.rows[0].max_bib || 0) + 1;
    }

    // Sort times for insertion
    const sortedTimes = Array.from(finalSquads.keys()).sort();

    for (const time of sortedTimes) {
      const squads = finalSquads.get(time)!;
      for (const squad of squads) {
        const squadInsert = await pool.query(
          'INSERT INTO event_squads (event_id, squad_number, field_number, round_number, start_time, squad_day) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
          [id, squadCounter++, squad.field, 1, time, (registrationDay && registrationDay !== 'all') ? registrationDay : null]
        );
        const squadId = squadInsert.rows[0].id;

        for (let pos = 0; pos < squad.members.length; pos++) {
          await pool.query(
            'INSERT INTO event_squad_members (squad_id, registration_id, position, bib_number) VALUES ($1, $2, $3, $4)',
            [squadId, squad.members[pos], pos + 1, bibCounter++]
          );
        }
      }
    }

    res.json({ message: `Generate ${squadCounter - 1} batterie per la Serie 1. Duplica i giri successivi quando le batterie sono definitive.` });
  } catch (error) {
    console.error('Error generating squads:', error);
    res.status(500).json({ error: 'Failed to generate squads' });
  }
});

app.post('/api/events/:id/squads/bulk-lock', authenticateToken, async (req: any, res) => {
  const { id } = req.params;
  const { roundNumber, squadDay, lock } = req.body;
  
  try {
    const eventResult = await pool.query('SELECT location FROM events WHERE id = $1', [id]);
    if (eventResult.rows.length === 0) return res.status(404).json({ error: 'Event not found' });
    const event = eventResult.rows[0];

    const isAdmin = req.user.role === 'admin';
    const isSociety = req.user.role === 'society' && req.user.society === event.location;

    if (!isAdmin && !isSociety) {
      return res.status(403).json({ error: 'Permesso negato' });
    }

    let query = 'UPDATE event_squads SET is_locked = $1 WHERE event_id = $2';
    let params: any[] = [lock, id];
    
    if (roundNumber) {
      query += ' AND round_number = $3';
      params.push(roundNumber);
    }
    
    if (squadDay && squadDay !== 'all') {
      let altDay = squadDay;
      if (squadDay.includes('-')) {
        const parts = squadDay.split('-');
        altDay = `${parts[2]}/${parts[1]}/${parts[0]}`;
      } else if (squadDay.includes('/')) {
        const parts = squadDay.split('/');
        altDay = `${parts[2]}-${parts[1]}-${parts[0]}`;
      }
      query += ` AND (squad_day = $${params.length + 1} OR squad_day = $${params.length + 2})`;
      params.push(squadDay, altDay);
    }
    
    await pool.query(query, params);
    res.json({ message: 'Batterie aggiornate con successo' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Duplicate rounds logic
app.post('/api/events/:id/squads/duplicate-rounds', authenticateToken, async (req: any, res) => {
  const { id } = req.params;
  const { registrationDay } = req.body;

  try {
    const eventResult = await pool.query('SELECT * FROM events WHERE id = $1', [id]);
    if (eventResult.rows.length === 0) return res.status(404).json({ error: 'Event not found' });
    const event = eventResult.rows[0];

    if (!event.is_management_enabled && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'La gestione batterie per questa gara non è attiva.' });
    }
    if (event.status === 'validated' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Questa gara è convalidata e le batterie non possono essere modificate.' });
    }
    if (req.user.role !== 'admin' && (req.user.role !== 'society' || (event.location !== req.user.society && event.created_by !== req.user.id))) {
      return res.status(403).json({ error: 'Non autorizzato a gestire le batterie di questo evento.' });
    }

    const totalRounds = event.total_rounds || 1;
    const totalFields = event.total_fields || 1;

    if (totalRounds <= 1) {
      return res.status(400).json({ error: 'Numero di serie (giri) deve essere maggiore di 1 per duplicare.' });
    }

    // Get all squads for round 1 of the selected day
    let round1Query = 'SELECT * FROM event_squads WHERE event_id = $1 AND round_number = 1';
    let queryParams: any[] = [id];
    if (registrationDay && registrationDay !== 'all') {
      let altDay = registrationDay;
      if (registrationDay.includes('-')) {
        const parts = registrationDay.split('-');
        altDay = `${parts[2]}/${parts[1]}/${parts[0]}`;
      } else if (registrationDay.includes('/')) {
        const parts = registrationDay.split('/');
        altDay = `${parts[2]}-${parts[1]}-${parts[0]}`;
      }
      round1Query += ' AND (squad_day = $2 OR squad_day = $3)';
      queryParams.push(registrationDay, altDay);
    }
    const round1SquadsResult = await pool.query(round1Query, queryParams);
    const round1Squads = round1SquadsResult.rows;
    
    console.log('Round 1 squads found for duplication:', round1Squads.map(s => ({ id: s.id, num: s.squad_number, locked: s.is_locked, day: s.squad_day })));

    if (round1Squads.length === 0) {
      return res.status(400).json({ error: 'Nessuna batteria trovata per il giro 1.' });
    }

    // Check if all round 1 squads are locked
    const unlockedSquads = round1Squads.filter(s => !s.is_locked);
    if (unlockedSquads.length > 0) {
      const unlockedDetails = unlockedSquads.map(s => `B${s.squad_number} (${s.squad_day || 'Senza data'})`).join(', ');
      return res.status(400).json({ 
        error: `Ci sono ancora ${unlockedSquads.length} batterie da confermare nella Serie 1: ${unlockedDetails}. Assicurati che siano tutte bloccate per questo giorno.` 
      });
    }

    // Delete rounds > 1 for the selected day
    let deleteQuery = 'DELETE FROM event_squads WHERE event_id = $1 AND round_number > 1';
    let deleteParams: any[] = [id];
    if (registrationDay && registrationDay !== 'all') {
      let altDay = registrationDay;
      if (registrationDay.includes('-')) {
        const parts = registrationDay.split('-');
        altDay = `${parts[2]}/${parts[1]}/${parts[0]}`;
      } else if (registrationDay.includes('/')) {
        const parts = registrationDay.split('/');
        altDay = `${parts[2]}-${parts[1]}-${parts[0]}`;
      }
      deleteQuery += ' AND (squad_day = $2 OR squad_day = $3)';
      deleteParams.push(registrationDay, altDay);
    }
    await pool.query(deleteQuery, deleteParams);

    // Use the earliest start time from Round 1 as base to ensure continuity
    const round1Sorted = [...round1Squads].sort((a, b) => a.start_time.localeCompare(b.start_time));
    const baseStartTime = round1Sorted[0].start_time;
    const startHour = parseInt(baseStartTime.split(':')[0]);
    const startMinute = parseInt(baseStartTime.split(':')[1]);

    // Sort squads by number to keep rotation consistent
    round1Squads.sort((a, b) => a.squad_number - b.squad_number);

    for (let r = 2; r <= totalRounds; r++) {
      for (let i = 0; i < round1Squads.length; i++) {
        const baseSquad = round1Squads[i];
        
        // Rotation logic: shift field by (r-1)
        const fieldNumber = ((i + (r - 1)) % totalFields) + 1;
        
        // Time calculation: 20 min intervals, strictly sequential across all squads and rounds
        const squadsPerRound = round1Squads.length;
        const timeSlotIndex = i + (r - 1) * squadsPerRound;
        
        const totalMinutes = startHour * 60 + startMinute + timeSlotIndex * 20;
        const squadHour = Math.floor(totalMinutes / 60);
        const squadMinute = totalMinutes % 60;
        const squadStartTime = `${squadHour.toString().padStart(2, '0')}:${squadMinute.toString().padStart(2, '0')}`;

        const squadInsert = await pool.query(
          'INSERT INTO event_squads (event_id, squad_number, field_number, round_number, start_time, squad_day, is_locked) VALUES ($1, $2, $3, $4, $5, $6, true) RETURNING id',
          [id, baseSquad.squad_number, fieldNumber, r, squadStartTime, baseSquad.squad_day]
        );
        const newSquadId = squadInsert.rows[0].id;

        // Get members of base squad to duplicate them
        const membersResult = await pool.query('SELECT * FROM event_squad_members WHERE squad_id = $1', [baseSquad.id]);
        for (const member of membersResult.rows) {
          await pool.query(
            'INSERT INTO event_squad_members (squad_id, registration_id, position, bib_number) VALUES ($1, $2, $3, $4)',
            [newSquadId, member.registration_id, member.position, member.bib_number]
          );
        }
      }
    }

    res.json({ message: `Serie duplicate con successo: Serie 1 copiata nelle Serie 2-${totalRounds}` });
  } catch (err: any) {
    console.error('Error duplicating rounds:', err);
    res.status(500).json({ error: err.message });
  }
});

// Get squads for an event
app.get('/api/events/:id/squads', authenticateToken, async (req: any, res) => {
  const { id } = req.params;
  try {
    const evRes = await pool.query('SELECT discipline FROM events WHERE id = $1', [id]);
    const eventDiscipline = evRes.rows[0]?.discipline || '';
    const squadsResult = await pool.query(
      'SELECT * FROM event_squads WHERE event_id = $1 ORDER BY squad_number',
      [id]
    );
    const squads = squadsResult.rows;

    for (const squad of squads) {
      const membersResult = await pool.query(
        `SELECT m.position, m.bib_number, r.id as registration_id, r.registration_type, u.name as first_name, u.surname as last_name, u.shooter_code, u.society, u.category, u.discipline_categories, u.is_cacciatore, u.is_amatore, u.qualification
         FROM event_squad_members m
         JOIN event_registrations r ON m.registration_id = r.id
         JOIN users u ON r.user_id = u.id
         WHERE m.squad_id = $1
         ORDER BY m.position`,
        [squad.id]
      );
      squad.members = membersResult.rows.map((m: any) => ({
        ...m,
        category: resolveCategoryForDisciplineBackend(m, eventDiscipline),
      }));
    }

    res.json(squads);
  } catch (error) {
    console.error('Error fetching squads:', error);
    res.status(500).json({ error: 'Failed to fetch squads' });
  }
});

app.put('/api/events/:id/squads/:squadId/lock', authenticateToken, async (req: any, res) => {
  try {
    const { id, squadId } = req.params;
    const { is_locked } = req.body;

    // Check if user is admin or society hosting the event
    const { rows: eventRows } = await pool.query("SELECT * FROM events WHERE id = $1", [id]);
    if (eventRows.length === 0) return res.status(404).json({ error: 'Gara non trovata' });
    const event = eventRows[0];

    if (req.user.role !== 'admin') {
      if (req.user.role !== 'society' || (event.location !== req.user.society && event.created_by !== req.user.id)) {
        return res.status(403).json({ error: 'Non autorizzato' });
      }
    }

    await pool.query("UPDATE event_squads SET is_locked = $1 WHERE id = $2 AND event_id = $3", [is_locked, squadId, id]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Update squad members
app.put('/api/events/:id/squads/update-members', authenticateToken, async (req: any, res) => {
  const { id } = req.params;

  try {
    // Check if management is enabled and verify ownership
    const eventResult = await pool.query('SELECT is_management_enabled, status, location, created_by FROM events WHERE id = $1', [id]);
    if (eventResult.rows.length === 0) return res.status(404).json({ error: 'Evento non trovato' });
    const ev = eventResult.rows[0];
    if (!ev.is_management_enabled && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'La gestione batterie per questa gara non è attiva.' });
    }
    if (ev.status === 'validated' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Questa gara è convalidata e le batterie non possono essere modificate.' });
    }

    if (req.user.role !== 'admin' && (req.user.role !== 'society' || (ev.location !== req.user.society && ev.created_by !== req.user.id))) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    await pool.query('BEGIN');

    const { squads, squad_day } = req.body;

    if (squad_day && squad_day !== 'all') {
      await pool.query('DELETE FROM event_squads WHERE event_id = $1 AND squad_day = $2', [id, squad_day]);
    } else {
      await pool.query('DELETE FROM event_squads WHERE event_id = $1', [id]);
    }

    for (const squad of squads) {
      const squadInsert = await pool.query(
        'INSERT INTO event_squads (event_id, squad_number, field_number, round_number, start_time, squad_day, is_locked) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
        [id, squad.squad_number, squad.field_number, squad.round_number || 1, squad.start_time, squad.squad_day || (squad_day !== 'all' ? squad_day : null), squad.is_locked || false]
      );
      const newSquadId = squadInsert.rows[0].id;

      for (let i = 0; i < squad.members.length; i++) {
        const member = squad.members[i];
        await pool.query(
          'INSERT INTO event_squad_members (squad_id, registration_id, position, bib_number) VALUES ($1, $2, $3, $4)',
          [newSquadId, member.registration_id, i + 1, member.bib_number]
        );

        // Sync shooting_session and day for Round 1 members to ensure occupancy limits are accurate
        if ((squad.round_number || 1) === 1 && squad.start_time) {
          await pool.query(
            'UPDATE event_registrations SET shooting_session = $1, registration_day = $2 WHERE id = $3 AND (shooting_session IS NULL OR shooting_session IN (\'morning\', \'afternoon\') OR shooting_session != $1)',
            [squad.start_time, squad.squad_day, member.registration_id]
          );
        }
      }
    }

    await pool.query('COMMIT');
    res.json({ message: 'Squads updated successfully' });
  } catch (error) {
    await pool.query('ROLLBACK');
    console.error('Error updating squads:', error);
    res.status(500).json({ error: 'Failed to update squads' });
  }
});

app.post('/api/events', authenticateToken, async (req: any, res) => {
  if (req.user.role !== 'admin' && req.user.role !== 'society') {
    return res.status(403).json({ error: 'Non autorizzato' });
  }

  const { 
    id, name, type, visibility, discipline, location, society_code, targets, start_date, end_date, 
    cost, notes, poster_url, registration_link, prize_settings, ranking_logic, 
    ranking_preference_override, has_society_ranking, has_team_ranking,
    is_public, is_odt_public, region, total_fields, total_rounds, use_fields_capacity,
    start_time, end_time, show_time_slot_to_shooters
  } = req.body;
  
  let processedRegion = region;
  let processedSocietyCode = society_code;
  if (location) {
    try {
      const { rows: societies } = await pool.query("SELECT region, code FROM societies WHERE LOWER(TRIM(name)) = LOWER(TRIM($1)) OR LOWER(TRIM(code)) = LOWER(TRIM($1))", [location]);
      if (societies.length > 0) {
        if (!processedRegion) processedRegion = societies[0].region;
        if (!processedSocietyCode) processedSocietyCode = societies[0].code;
      }
    } catch (e) {
      console.error("Error fetching region/code for society:", e);
    }
  }
  
  try {
    let existingEventCode: string | null = null;
    if (id) {
      const { rows: existingEv } = await pool.query("SELECT location, created_by, status, event_code FROM events WHERE id = $1", [id]);
      if (existingEv.length > 0) {
        if (existingEv[0].status === 'validated' && req.user.role !== 'admin') {
          return res.status(403).json({ error: 'Questa gara è convalidata e non può essere modificata.' });
        }
        if (req.user.role === 'society' && existingEv[0].location !== req.user.society && existingEv[0].created_by !== req.user.id) {
          return res.status(403).json({ error: 'Non autorizzato a sovrascrivere questo evento.' });
        }
        existingEventCode = existingEv[0].event_code || null;
      }
    }
    const generatedEventCode = existingEventCode || (await allocateNextEventCode(start_date));
    await pool.query(
      `INSERT INTO events (
        id, event_code, name, type, visibility, discipline, location, targets, start_date, end_date, 
        cost, notes, poster_url, registration_link, created_by, prize_settings, 
        ranking_logic, ranking_preference_override, has_society_ranking, has_team_ranking,
        is_public, is_odt_public, region, total_fields, total_rounds, use_fields_capacity,
        start_time, end_time, show_time_slot_to_shooters, society_code
      )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30)
       ON CONFLICT (id) DO UPDATE SET 
        event_code = COALESCE(events.event_code, EXCLUDED.event_code),
        name = EXCLUDED.name, type = EXCLUDED.type, visibility = EXCLUDED.visibility, 
        discipline = EXCLUDED.discipline, location = EXCLUDED.location, targets = EXCLUDED.targets, 
        start_date = EXCLUDED.start_date, end_date = EXCLUDED.end_date, cost = EXCLUDED.cost, 
        notes = EXCLUDED.notes,
        poster_url = CASE WHEN EXCLUDED.poster_url LIKE '/api/%' THEN events.poster_url ELSE EXCLUDED.poster_url END,
        registration_link = EXCLUDED.registration_link,
        prize_settings = EXCLUDED.prize_settings, ranking_logic = EXCLUDED.ranking_logic,
        ranking_preference_override = EXCLUDED.ranking_preference_override,
        has_society_ranking = EXCLUDED.has_society_ranking,
        has_team_ranking = EXCLUDED.has_team_ranking,
        is_public = EXCLUDED.is_public,
        is_odt_public = EXCLUDED.is_odt_public,
        region = EXCLUDED.region,
        total_fields = EXCLUDED.total_fields,
        total_rounds = EXCLUDED.total_rounds,
        use_fields_capacity = EXCLUDED.use_fields_capacity,
        start_time = EXCLUDED.start_time,
        end_time = EXCLUDED.end_time,
        show_time_slot_to_shooters = EXCLUDED.show_time_slot_to_shooters,
        society_code = EXCLUDED.society_code`,
      [
        id, generatedEventCode, name, type, visibility, normalizeDisciplineBackend(discipline), location, targets, start_date, end_date, 
        cost, notes, poster_url, registration_link, req.user.id, prize_settings, 
        ranking_logic || 'individual', ranking_preference_override, has_society_ranking || false, 
        has_team_ranking || false, is_public || false, is_odt_public || false, processedRegion, total_fields || 1, total_rounds || 1,
        use_fields_capacity || false, start_time || '08:00', end_time || '18:00',
        show_time_slot_to_shooters === undefined ? true : show_time_slot_to_shooters,
        processedSocietyCode || null
      ]
    );

    // Send push notification
    let userIds: number[] = [];
    if (visibility === 'Pubblica') {
      const { rows: users } = await pool.query("SELECT id FROM users WHERE role != 'society'");
      userIds = users.map(u => u.id);
    } else {
      // For society events, notify users of the society that created the event
      // If admin creates it, we might need to check the location
      let targetSociety = req.user.society;
      if (!targetSociety && req.user.role === 'admin') {
        targetSociety = location; // Assume location is the society name if admin creates it
      }

      if (targetSociety) {
        const { rows: users } = await pool.query(
          "SELECT id FROM users WHERE role != 'society' AND LOWER(TRIM(society)) = LOWER(TRIM($1))", 
          [targetSociety]
        );
        userIds = users.map(u => u.id);
      }
    }
    
    if (userIds.length > 0) {
      sendPushNotification(userIds, 
        { it: "Nuovo Evento!", en: "New Event!" },
        { 
          it: `${name} presso ${location}`,
          en: `${name} at ${location}`
        }, 
        `/events?id=${id}`, 
        visibility === 'Pubblica' ? 'all' : 'society'
      );
    }

    // Admin compact notification
    const from = req.user.role === 'admin' ? 'Admin' : req.user.society;
    const targetSociety = visibility === 'Pubblica' ? null : (req.user.society || location);
    await sendAdminCompactNotification('gara', name, 'inserita', visibility, targetSociety, from);

    res.status(201).json({ message: 'Evento creato', id, event_code: generatedEventCode });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/events/:id/toggle-public', authenticateToken, async (req: any, res) => {
  if (req.user.role !== 'admin' && req.user.role !== 'society') {
    return res.status(403).json({ error: 'Non autorizzato' });
  }

  const { id } = req.params;

  try {
    const { rows: events } = await pool.query("SELECT is_public, is_management_enabled, location, region, created_by FROM events WHERE id = $1", [id]);
    if (events.length === 0) return res.status(404).json({ error: 'Gara non trovata' });
    if (req.user.role === 'society' && events[0].location !== req.user.society && events[0].created_by !== req.user.id) {
      return res.status(403).json({ error: 'Non autorizzato a modificare la visibilità di questo evento.' });
    }
    if (req.user.role === 'society' && !events[0].is_public && !events[0].is_management_enabled) {
      return res.status(403).json({ error: 'Questa gara non è stata ancora attivata dall\'amministratore.' });
    }

    const currentPublic = events[0].is_public;
    const location = events[0].location;
    let currentRegion = events[0].region;

    // Sync region from society when publishing to ensure it's correct
    if (!currentPublic) {
      const { rows: societies } = await pool.query("SELECT region FROM societies WHERE LOWER(TRIM(name)) = LOWER(TRIM($1))", [location]);
      if (societies.length > 0 && societies[0].region) {
        currentRegion = societies[0].region;
      }
    }

    await pool.query(
      `UPDATE events SET is_public = $1, region = $2 WHERE id = $3`,
      [!currentPublic, currentRegion, id]
    );

    res.json({ success: true, is_public: !currentPublic, region: currentRegion });
  } catch (err) {
    console.error('Error toggling public status:', err);
    res.status(500).json({ error: 'Errore interno' });
  }
});

app.patch('/api/events/:id/toggle-odt', authenticateToken, async (req: any, res) => {
  if (req.user.role !== 'admin' && req.user.role !== 'society') {
    return res.status(403).json({ error: 'Non autorizzato' });
  }

  const { id } = req.params;

  try {
    const { rows: events } = await pool.query("SELECT is_odt_public, is_management_enabled, location, created_by FROM events WHERE id = $1", [id]);
    if (events.length === 0) return res.status(404).json({ error: 'Gara non trovata' });
    if (req.user.role === 'society' && events[0].location !== req.user.society && events[0].created_by !== req.user.id) {
      return res.status(403).json({ error: 'Non autorizzato a modificare l\'ODT di questo evento.' });
    }
    if (req.user.role === 'society' && !events[0].is_odt_public && !events[0].is_management_enabled) {
      return res.status(403).json({ error: 'Questa gara non è stata ancora attivata dall\'amministratore.' });
    }

    const currentOdtPublic = events[0].is_odt_public || false;

    await pool.query(
      `UPDATE events SET is_odt_public = $1 WHERE id = $2`,
      [!currentOdtPublic, id]
    );

    res.json({ success: true, is_odt_public: !currentOdtPublic });
  } catch (err) {
    console.error('Error toggling ODT public status:', err);
    res.status(500).json({ error: 'Errore durante la modifica ODT' });
  }
});

app.put('/api/events/:id', authenticateToken, async (req: any, res) => {
  if (req.user.role !== 'admin' && req.user.role !== 'society') {
    return res.status(403).json({ error: 'Non autorizzato' });
  }

  const { 
    name, type, visibility, discipline, location, society_code, targets, start_date, end_date, 
    cost, notes, poster_url, registration_link, prize_settings, ranking_logic, 
    ranking_preference_override, has_society_ranking, has_team_ranking,
    is_public, region, total_fields, total_rounds, use_fields_capacity,
    start_time, end_time, show_time_slot_to_shooters
  } = req.body;
  
  let processedRegion = region;
  let processedSocietyCode = society_code;
  if (location) {
    try {
      const { rows: societies } = await pool.query("SELECT region, code FROM societies WHERE LOWER(TRIM(name)) = LOWER(TRIM($1)) OR LOWER(TRIM(code)) = LOWER(TRIM($1))", [location]);
      if (societies.length > 0) {
        if (!processedRegion) processedRegion = societies[0].region;
        if (!processedSocietyCode) processedSocietyCode = societies[0].code;
      }
    } catch (e) {
      console.error("Error fetching region/code for society:", e);
    }
  }
  
  try {
    // Check if event is validated
    const { rows: currentEvent } = await pool.query("SELECT status, location, created_by, name, visibility FROM events WHERE id = $1", [req.params.id]);
    if (currentEvent.length === 0) return res.status(404).json({ error: 'Evento non trovato' });
    
    if (currentEvent[0].status === 'validated' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Questa gara è stata convalidata e non può più essere modificata.' });
    }

    // Check ownership if not admin
    if (req.user.role === 'society') {
      if (currentEvent[0].location !== req.user.society && currentEvent[0].created_by !== req.user.id) {
        return res.status(403).json({ error: 'Non autorizzato a modificare questo evento' });
      }
    }

    const isApiPosterRef = typeof poster_url === 'string' && (poster_url.startsWith('/api/events/') || poster_url.startsWith('/api/public/events/'));

    // Use COALESCE to keep existing values if not provided in body (for partial updates like prize_settings)
    await pool.query(
      `UPDATE events SET 
        name = COALESCE($1, name), 
        type = COALESCE($2, type), 
        visibility = COALESCE($3, visibility), 
        discipline = COALESCE($4, discipline), 
        location = COALESCE($5, location), 
        targets = COALESCE($6, targets), 
        start_date = COALESCE($7, start_date), 
        end_date = COALESCE($8, end_date), 
        cost = COALESCE($9, cost), 
        notes = COALESCE($10, notes), 
        poster_url = COALESCE($11, poster_url), 
        registration_link = COALESCE($12, registration_link),
        prize_settings = COALESCE($13, prize_settings),
        ranking_logic = COALESCE($14, ranking_logic),
        ranking_preference_override = COALESCE($15, ranking_preference_override),
        has_society_ranking = COALESCE($16, has_society_ranking),
        has_team_ranking = COALESCE($17, has_team_ranking),
        is_public = COALESCE($18, is_public),
        region = COALESCE($19, region),
        total_fields = COALESCE($20, total_fields),
        total_rounds = COALESCE($21, total_rounds),
        use_fields_capacity = COALESCE($22, use_fields_capacity),
        start_time = COALESCE($23, start_time),
        end_time = COALESCE($24, end_time),
        show_time_slot_to_shooters = COALESCE($26, show_time_slot_to_shooters),
        society_code = COALESCE($27, society_code)
      WHERE id = $25`,
      [
        name, type, visibility, discipline ? normalizeDisciplineBackend(discipline) : discipline, location, targets, start_date, end_date, 
        cost, notes, isApiPosterRef ? null : poster_url, registration_link, prize_settings, ranking_logic, 
        ranking_preference_override, has_society_ranking, has_team_ranking, is_public, processedRegion, 
        total_fields, total_rounds, use_fields_capacity, start_time, end_time,
        req.params.id, show_time_slot_to_shooters === undefined ? true : show_time_slot_to_shooters,
        processedSocietyCode
      ]
    );

    if (ranking_preference_override !== undefined || discipline !== undefined || type !== undefined) {
      await syncEventParticipantPositions(req.params.id);
    }

    // Use fallbacks for notification logic (for partial updates where body might be missing these fields)
    const notificationName = name || currentEvent[0].name;
    const notificationVisibility = visibility || currentEvent[0].visibility;
    const notificationLocation = location || currentEvent[0].location;

    // Send push notification for update
    let userIds: number[] = [];
    if (notificationVisibility === 'Pubblica') {
      const { rows: users } = await pool.query("SELECT id FROM users WHERE role != 'society'");
      userIds = users.map(u => u.id);
    } else {
      let targetSociety = req.user.society;
      if (!targetSociety && req.user.role === 'admin') {
        targetSociety = notificationLocation;
      }
      if (targetSociety) {
        const { rows: users } = await pool.query(
          "SELECT id FROM users WHERE role != 'society' AND LOWER(TRIM(society)) = LOWER(TRIM($1))", 
          [targetSociety]
        );
        userIds = users.map(u => u.id);
      }
    }
    if (userIds.length > 0) {
      sendPushNotification(userIds, 
        { it: "Evento Aggiornato", en: "Event Updated" },
        { 
          it: `L'evento "${notificationName}" ha subito delle modifiche.`,
          en: `The event "${notificationName}" has been modified.`
        }, 
        `/events?id=${req.params.id}`, 
        notificationVisibility === 'Pubblica' ? 'all' : 'society',
        req.params.id
      );
    }

    // Admin compact notification
    const from = req.user.role === 'admin' ? 'Admin' : req.user.society;
    const targetSociety = notificationVisibility === 'Pubblica' ? null : (req.user.society || notificationLocation);
    await sendAdminCompactNotification('gara', notificationName, 'aggiornata', notificationVisibility, targetSociety, from);

    res.json({ message: 'Evento aggiornato' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/events/:id', authenticateToken, async (req: any, res) => {
  if (req.user.role !== 'admin' && req.user.role !== 'society') {
    return res.status(403).json({ error: 'Non autorizzato' });
  }

  try {
    // Get event details for notification before deletion
    const { rows: eventRows } = await pool.query("SELECT name, visibility, location, created_by, status FROM events WHERE id = $1", [req.params.id]);
    if (eventRows.length === 0) return res.status(404).json({ error: 'Evento non trovato' });
    const event = eventRows[0];

    // Check if event is validated
    if (event.status === 'validated' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Questa gara è stata convalidata e non può più essere eliminata.' });
    }

    // Check ownership if not admin
    if (req.user.role === 'society') {
      if (event.location !== req.user.society && event.created_by !== req.user.id) {
        return res.status(403).json({ error: 'Non autorizzato a eliminare questo evento' });
      }
    }

    await pool.query("DELETE FROM events WHERE id = $1", [req.params.id]);

    // Send push notification for deletion
    let userIds: number[] = [];
    if (event.visibility === 'Pubblica') {
      const { rows: users } = await pool.query("SELECT id FROM users WHERE role != 'society'");
      userIds = users.map(u => u.id);
    } else {
      let targetSociety = event.location;
      if (targetSociety) {
        const { rows: users } = await pool.query(
          "SELECT id FROM users WHERE role != 'society' AND LOWER(TRIM(society)) = LOWER(TRIM($1))", 
          [targetSociety]
        );
        userIds = users.map(u => u.id);
      }
    }
    if (userIds.length > 0) {
      sendPushNotification(userIds, 
        { it: "Evento Annullato", en: "Event Cancelled" },
        { 
          it: `L'evento "${event.name}" è stato annullato.`,
          en: `The event "${event.name}" has been cancelled.`
        }, 
        `/events`, 
        event.visibility === 'Pubblica' ? 'all' : 'society'
      );
    }

    // Admin compact notification
    const from = req.user.role === 'admin' ? 'Admin' : req.user.society;
    const targetSociety = event.visibility === 'Pubblica' ? null : event.location;
    await sendAdminCompactNotification('gara', event.name, 'eliminata', event.visibility, targetSociety, from);

    res.json({ message: 'Evento eliminato' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/events/:id/validate', authenticateToken, async (req: any, res) => {
  const { id } = req.params;
  const { role, id: userId } = req.user;

  try {
    const { rows: events } = await pool.query('SELECT * FROM events WHERE id = $1', [id]);
    if (events.length === 0) return res.status(404).json({ error: 'Gara non trovata' });

    const event = events[0];
    if (!event.is_management_enabled && role !== 'admin') {
      return res.status(403).json({ error: 'La gestione classifiche per questa gara non è attiva.' });
    }
    if (role !== 'admin') {
      if (role === 'society' && event.location === req.user.society) {
        // Society can validate events at their location
      } else if (event.created_by !== userId) {
        return res.status(403).json({ error: 'Non hai i permessi per convalidare questa gara' });
      }
    }

    await pool.query('UPDATE events SET status = $1 WHERE id = $2', ['validated', id]);

    // Sync positions for all participants
    await syncEventParticipantPositions(id);

    // Send push notification indicating results have been published
    const notificationName = event.name;
    const notificationVisibility = event.visibility;
    const notificationLocation = event.location;

    let userIds: number[] = [];
    if (notificationVisibility === 'Pubblica') {
      const { rows: users } = await pool.query("SELECT id FROM users WHERE role != 'society'");
      userIds = users.map(u => u.id);
    } else {
      let targetSociety = req.user.society;
      if (!targetSociety && req.user.role === 'admin') {
        targetSociety = notificationLocation;
      }
      if (targetSociety) {
        const { rows: users } = await pool.query(
          "SELECT id FROM users WHERE role != 'society' AND LOWER(TRIM(society)) = LOWER(TRIM($1))", 
          [targetSociety]
        );
        userIds = users.map(u => u.id);
      }
    }

    if (userIds.length > 0) {
      await sendPushNotification(userIds, 
        { it: "Risultati Pubblicati! 🏆", en: "Results Published! 🏆" },
        { 
          it: `I risultati e la classifica per "${notificationName}" sono stati pubblicati nel portale risultati.`,
          en: `The results and ranking for "${notificationName}" have been published in the results portal.`
        }, 
        `/gare?id=${id}`, 
        notificationVisibility === 'Pubblica' ? 'all' : 'society',
        id
      );
    }

    // Admin compact notification
    const from = req.user.role === 'admin' ? 'Admin' : req.user.society;
    const targetSociety = notificationVisibility === 'Pubblica' ? null : (req.user.society || notificationLocation);
    await sendAdminCompactNotification('gara', notificationName, 'pubblicata', notificationVisibility, targetSociety, from);

    res.json({ message: 'Gara convalidata con successo e posizioni sincronizzate' });
  } catch (error) {
    console.error('Error validating event:', error);
    res.status(500).json({ error: 'Errore durante la convalida della gara' });
  }
});

app.post('/api/events/:id/reopen', authenticateToken, async (req: any, res) => {
  const { id } = req.params;
  const { role } = req.user;

  if (role !== 'admin') {
    return res.status(403).json({ error: 'Solo l\'amministratore può riaprire una gara' });
  }

  try {
    await pool.query('UPDATE events SET status = $1 WHERE id = $2', ['open', id]);

    res.json({ message: 'Gara riaperta con successo' });
  } catch (error) {
    console.error('Error reopening event:', error);
    res.status(500).json({ error: 'Errore durante la riapertura della gara' });
  }
});

// Helper for admin compact notifications
const sendAdminCompactNotification = async (entityType: 'gara' | 'sfida', name: string, action: 'inserita' | 'aggiornata' | 'eliminata' | 'pubblicata', visibility: string, targetSociety: string | null, from: string) => {
  try {
    const { rows: adminRows } = await pool.query("SELECT id FROM users WHERE email = 'snecaj@gmail.com'");
    const adminId = adminRows[0]?.id;
    if (!adminId) return;

    const { rows: settingsRows } = await pool.query("SELECT admin_notifications_enabled FROM notification_settings WHERE user_id = $1", [adminId]);
    if (settingsRows.length > 0 && !settingsRows[0].admin_notifications_enabled) return;

    const targetDesc = visibility === 'Pubblica' 
      ? { it: 'tutti i tiratori', en: 'all shooters' } 
      : { it: `i tiratori della "${targetSociety || 'Società'}"`, en: `shooters of "${targetSociety || 'Club'}"` };
    
    const body = {
      it: `La ${entityType === 'gara' ? 'gara' : 'sfida'} "${name}" è stata ${action} ed inviata a ${targetDesc.it} da ${from}.`,
      en: `The ${entityType === 'gara' ? 'event' : 'challenge'} "${name}" has been ${action === 'inserita' ? 'inserted' : action === 'aggiornata' ? 'updated' : action === 'pubblicata' ? 'published' : 'deleted'} and sent to ${targetDesc.en} by ${from}.`
    };
    
    await sendPushNotification([adminId], { it: "Notifica Admin", en: "Admin Notification" }, body, entityType === 'gara' ? '/events' : '/challenges');
  } catch (err) {
    console.error("Error in sendAdminCompactNotification:", err);
  }
};
// Public endpoints for results portal
app.get('/api/public/events', async (_req, res) => {
  try {
    const query = `
      SELECT 
        e.*, 
        s.code as society_code,
        u.name as creator_name,
        COALESCE(rc.cnt, 0) as result_count
      FROM events e 
      LEFT JOIN users u ON e.created_by = u.id
      LEFT JOIN societies s ON LOWER(TRIM(e.location)) = LOWER(TRIM(s.name))
      LEFT JOIN (SELECT event_id, COUNT(*)::INTEGER as cnt FROM competitions WHERE event_id IS NOT NULL GROUP BY event_id) rc ON rc.event_id = e.id
      WHERE COALESCE(e.is_public, FALSE) = TRUE
      ORDER BY e.start_date DESC
    `;
    const { rows: events } = await pool.query(query);
    res.json(events.map((ev: any) => {
      const { event_code: _hidden, ...publicEv } = ev;
      return {
        ...publicEv,
        poster_url: stripPosterForList(publicEv.poster_url, `/api/public/events/${encodeURIComponent(publicEv.id)}/poster`)
      };
    }));
  } catch (err: any) {
    console.error('PUBLIC FETCH ERROR:', err.message);
    res.status(500).json({ 
      error: 'Failed to fetch public events', 
      details: err.message,
      code: err.code 
    });
  }
});

app.get('/api/public/events/:id/poster', async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT poster_url FROM events WHERE id = $1 AND COALESCE(is_public, FALSE) = TRUE",
      [req.params.id]
    );
    if (rows.length === 0 || !rows[0].poster_url) {
      return res.status(404).send('Locandina non trovata');
    }
    if (req.query.raw === '1') {
      return res.json({ poster_url: rows[0].poster_url });
    }
    return sendMediaResponse(res, rows[0].poster_url, 'public, max-age=3600');
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/public/events/:id/results', async (req, res) => {
  try {
    const { rows: results } = await pool.query(
      `SELECT 
         c.id, c.user_id, c.name, c.date, c.enddate, c.location, c.discipline, c.level, 
         c.totalscore, c.totaltargets, c.averageperseries, c.position, c.cost, c.win, 
         c.notes, c.weather, c.scores, c.detailedscores, c.usedcartridges, c.chokes, 
         c.event_id, c.shoot_off, c.category_at_time, c.qualification_at_time, c.society_at_time, 
         c.ranking_preference, c.ranking_preference_override, c.hidden_from_user, c.team_id, c.team_name, c.series_fields,
         u.id as user_id, u.name as user_name, u.surname as user_surname, u.society, u.avatar,
         u.category, u.discipline_categories, u.is_cacciatore, u.is_amatore, u.qualification,
         e.discipline as event_discipline
       FROM competitions c
       JOIN users u ON c.user_id = u.id
       JOIN events e ON c.event_id = e.id
       WHERE c.event_id = $1 AND e.is_public = TRUE
       ORDER BY c.totalscore DESC`,
      [req.params.id]
    );

    const parsedResults = results.map(r => {
      const discCat = resolveCategoryForDisciplineBackend(r, r.discipline || r.event_discipline || '');
      const effectiveCat = (r.category_at_time && r.category_at_time !== 'N/D') ? r.category_at_time : discCat;
      const { discipline_categories: _dc, event_discipline: _ed, ...rest } = r;
      return {
        ...rest,
        category: effectiveCat,
        scores: r.scores ? (typeof r.scores === 'string' ? JSON.parse(r.scores) : r.scores) : [],
        detailedScores: r.detailedscores ? (typeof r.detailedscores === 'string' ? JSON.parse(r.detailedscores) : r.detailedscores) : null,
        seriesFields: r.series_fields ? (typeof r.series_fields === 'string' ? JSON.parse(r.series_fields) : r.series_fields) : null,
        is_registered_only: false
      };
    });

    res.json(parsedResults);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET public squads for an event
app.get('/api/public/events/:id/squads', async (req, res) => {
  const { id } = req.params;
  try {
    const evCheck = await pool.query('SELECT is_public, is_odt_public, discipline FROM events WHERE id = $1', [id]);
    if (evCheck.rows.length === 0 || !evCheck.rows[0].is_public || !evCheck.rows[0].is_odt_public) {
      return res.status(404).json({ error: 'Ordine di tiro non pubblico o evento non trovato.' });
    }
    const eventDiscipline = evCheck.rows[0].discipline || '';

    const squadsResult = await pool.query(
      'SELECT * FROM event_squads WHERE event_id = $1 ORDER BY squad_number',
      [id]
    );
    const squads = squadsResult.rows;

    for (const squad of squads) {
      const membersResult = await pool.query(
        `SELECT m.position, m.bib_number, r.id as registration_id, r.registration_type, u.name as first_name, u.surname as last_name, u.society, u.category, u.discipline_categories, u.is_cacciatore, u.is_amatore, u.qualification
         FROM event_squad_members m
         JOIN event_registrations r ON m.registration_id = r.id
         JOIN users u ON r.user_id = u.id
         WHERE m.squad_id = $1
         ORDER BY m.position`,
        [squad.id]
      );
      squad.members = membersResult.rows.map((m: any) => ({
        ...m,
        category: resolveCategoryForDisciplineBackend(m, eventDiscipline),
      }));
    }

    res.json(squads);
  } catch (error) {
    console.error('Error fetching public squads:', error);
    res.status(500).json({ error: 'Failed to fetch public squads' });
  }
});

app.get('/api/public/events/:id/teams', async (req, res) => {
  try {
    const eventId = req.params.id;
    // Check event is public
    const eventRes = await pool.query('SELECT is_public, discipline FROM events WHERE id = $1', [eventId]);
    if (eventRes.rows.length === 0 || !eventRes.rows[0].is_public) {
      return res.status(404).json({ error: 'Event not found or not public' });
    }
    const eventDiscipline = eventRes.rows[0].discipline || '';

    const { rows: teams } = await pool.query(
      `SELECT t.*, 
              COALESCE(
                json_agg(
                  json_build_object(
                    'id', u.id,
                    'first_name', u.name,
                    'last_name', u.surname,
                    'category', u.category,
                    'discipline_categories', u.discipline_categories,
                    'is_cacciatore', u.is_cacciatore,
                    'is_amatore', u.is_amatore,
                    'qualification', u.qualification
                  )
                ) FILTER (WHERE u.id IS NOT NULL), 
                '[]'
              ) as members,
              COALESCE(json_agg(tm.user_id) FILTER (WHERE tm.user_id IS NOT NULL), '[]') as member_ids
       FROM teams t
       JOIN events e ON e.name = t.competition_name
       LEFT JOIN team_members tm ON t.id = tm.team_id
       LEFT JOIN users u ON tm.user_id = u.id
       WHERE e.id = $1 AND e.is_public = TRUE
       GROUP BY t.id`,
      [eventId]
    );
    const normalizedTeams = teams.map((t: any) => ({
      ...t,
      members: Array.isArray(t.members)
        ? t.members.map((m: any) => ({
            ...m,
            category: resolveCategoryForDisciplineBackend(m, t.discipline || eventDiscipline)
          }))
        : []
    }));
    res.json(normalizedTeams);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Unified, non-PII endpoint for Club House TV / Kiosk live leaderboard
app.get('/api/public/events/:id/tv-board', async (req, res) => {
  const eventId = req.params.id;
  try {
    // Check optional JWT (same cookie + bearer resolution as authenticateToken) so Admin/hosting society get manager controls
    let isAdmin = false;
    let authUser: { role?: string; society?: string; is_super_admin?: boolean; email?: string } | null = null;
    const authHeader = req.headers['authorization'];
    const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1]?.trim() : null;
    const token = (bearerToken && bearerToken !== 'null' && bearerToken !== 'undefined' && bearerToken !== 'session')
      ? bearerToken
      : req.cookies?.auth_token;
    if (token) {
      try {
        const decoded: any = jwt.verify(token, JWT_SECRET);
        if (decoded?.id) {
          const { rows: uRows } = await pool.query(
            'SELECT role, is_super_admin, email, society FROM users WHERE id = $1 LIMIT 1',
            [decoded.id]
          );
          const dbUser = uRows[0];
          if (dbUser) {
            authUser = dbUser;
            isAdmin = Boolean(
              dbUser.role === 'admin' ||
              Boolean(dbUser.is_super_admin) ||
              String(dbUser.email || '').trim().toLowerCase() === 'snecaj@gmail.com'
            );
          }
        }
      } catch {
        isAdmin = false;
        authUser = null;
      }
    }

    const { rows: evRows } = await pool.query(
      `SELECT
         e.id, e.name, e.type, e.discipline, e.location, e.start_date, e.end_date,
         e.start_time, e.end_time, e.targets, e.total_fields, e.is_public, e.is_odt_public,
         e.tv_settings, e.ranking_preference_override, e.prize_settings,
         COALESCE(e.has_society_ranking, FALSE) as has_society_ranking,
         COALESCE(e.has_team_ranking, FALSE) as has_team_ranking,
         s.id as society_id, s.name as society_name, s.code as society_code,
         s.city as society_city, s.logo as society_logo,
         COALESCE(s.plan, 'base') as society_plan,
         s.sponsor_name, s.sponsor_url, s.sponsor_logo
       FROM events e
       LEFT JOIN societies s ON (
         LOWER(TRIM(e.location)) = LOWER(TRIM(s.name))
         OR (TRIM(COALESCE(s.code, '')) <> '' AND LOWER(TRIM(e.location)) LIKE '%' || LOWER(TRIM(s.code)) || '%')
       )
       WHERE e.id = $1
       ORDER BY CASE WHEN LOWER(TRIM(e.location)) = LOWER(TRIM(s.name)) THEN 0 ELSE 1 END
       LIMIT 1`,
      [eventId]
    );

    if (evRows.length === 0) {
      return res.status(404).json({ allowed: false, reason: 'event_not_found' });
    }

    const ev = evRows[0];
    const isSocietyPro = String(ev.society_plan || 'base').toLowerCase() === 'pro';

    if (!isAdmin) {
      if (!ev.is_public && !ev.is_odt_public) {
        return res.json({ allowed: false, reason: 'event_not_public' });
      }
      if (!isSocietyPro) {
        return res.json({ allowed: false, reason: 'not_pro' });
      }

      const { rows: srRows } = await pool.query(
        "SELECT value FROM app_settings WHERE key = 'section_releases' LIMIT 1"
      );
      const rawVal = srRows[0]?.value;
      const releases = rawVal
        ? (typeof rawVal === 'string' ? JSON.parse(rawVal) : rawVal)
        : {};
      const tvCfg = releases?.society_tv_board;
      if (!tvCfg || tvCfg.globalEnabled !== true || !tvCfg.societa?.enabled) {
        return res.json({ allowed: false, reason: 'feature_disabled' });
      }
      if (tvCfg.societa.mode === 'specific') {
        const compact = (v: string) => String(v || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        const locNorm = String(ev.location || '').trim().toLowerCase();
        const socNorm = String(ev.society_name || '').trim().toLowerCase();
        const locCompact = compact(locNorm);
        const socCompact = compact(socNorm);
        const socCodeNorm = String(ev.society_code || '').trim().toLowerCase();
        const allowedList = Array.isArray(tvCfg.societa.allowedSocieties)
          ? tvCfg.societa.allowedSocieties
          : [];
        const matched = allowedList.some((name: string) => {
          const n = String(name || '').trim().toLowerCase();
          const nc = compact(n);
          return Boolean(n) && (
            n === locNorm ||
            (socNorm && n === socNorm) ||
            (socCodeNorm && n === socCodeNorm) ||
            (nc && (nc === locCompact || (socCompact && nc === socCompact)))
          );
        });
        if (!matched) {
          return res.json({ allowed: false, reason: 'society_not_enabled' });
        }
      }
    }

    // Fetch non-PII results
    let results: any[] = [];
    if (isAdmin || ev.is_public) {
      const { rows: resultRows } = await pool.query(
        `SELECT
           c.id, c.user_id, c.discipline, c.totalscore, c.totaltargets, c.scores, c.detailedscores,
           c.shoot_off, c.category_at_time, c.qualification_at_time, c.society_at_time,
           c.ranking_preference, c.ranking_preference_override, c.team_id, c.team_name,
           u.name as user_name, u.surname as user_surname, u.society,
           u.category, u.discipline_categories, u.is_cacciatore, u.is_amatore, u.qualification
         FROM competitions c
         JOIN users u ON c.user_id = u.id
         WHERE c.event_id = $1
         ORDER BY c.totalscore DESC`,
        [eventId]
      );
      results = resultRows.map((r: any) => {
        const discCat = resolveCategoryForDisciplineBackend(r, r.discipline || ev.discipline || '');
        const rawCat = (r.category_at_time && r.category_at_time !== 'N/D') ? r.category_at_time : discCat;
        const effectiveCat = rawCat && rawCat !== 'N/D' ? rawCat : '';
        const socLower = String(r.society_at_time || r.society || '').trim().toLowerCase();
        let effectiveQual = r.qualification_at_time || r.qualification || '';
        const normCatUpper = String(effectiveCat || '').trim().toUpperCase();
        if (normCatUpper.startsWith('CACC') || socLower === 'cacciatori') {
          effectiveQual = 'Cacciatore';
        } else if (normCatUpper.startsWith('AMAT') || socLower === 'amatori') {
          effectiveQual = 'Amatore';
        }
        const rawPref =
          ev.ranking_preference_override ||
          r.ranking_preference_override ||
          r.ranking_preference ||
          'categoria';
        const effectivePref = String(rawPref).toLowerCase().includes('qualific') && effectiveQual
          ? 'qualifica'
          : 'categoria';
        return {
          id: r.id,
          user_id: r.user_id,
          user_name: r.user_name,
          user_surname: r.user_surname,
          society: r.society_at_time || r.society || '',
          category: effectiveCat,
          qualification: effectiveQual,
          is_cacciatore: Boolean(r.is_cacciatore),
          totalscore: r.totalscore,
          totaltargets: r.totaltargets,
          scores: r.scores ? (typeof r.scores === 'string' ? JSON.parse(r.scores) : r.scores) : [],
          detailedScores: r.detailedscores ? (typeof r.detailedscores === 'string' ? JSON.parse(r.detailedscores) : r.detailedscores) : null,
          shoot_off: r.shoot_off,
          team_id: r.team_id,
          team_name: r.team_name,
          ranking_preference: effectivePref,
        };
      });
    }

    // Fetch non-PII squads / ODT
    let squads: any[] = [];
    if (isAdmin || ev.is_odt_public) {
      const { rows: squadRows } = await pool.query(
        'SELECT id, squad_number, squad_day, field_number, start_time, round_number FROM event_squads WHERE event_id = $1 ORDER BY squad_day, start_time, field_number, squad_number',
        [eventId]
      );
      for (const squad of squadRows) {
        const { rows: members } = await pool.query(
          `SELECT m.position, m.bib_number, r.registration_type,
                  u.name as first_name, u.surname as last_name, u.society,
                  u.category, u.discipline_categories, u.is_cacciatore, u.is_amatore, u.qualification
           FROM event_squad_members m
           JOIN event_registrations r ON m.registration_id = r.id
           JOIN users u ON r.user_id = u.id
           WHERE m.squad_id = $1
           ORDER BY m.position`,
          [squad.id]
        );
        squads.push({
          ...squad,
          members: members.map((m: any) => ({
            position: m.position,
            bib_number: m.bib_number,
            registration_type: m.registration_type,
            first_name: m.first_name,
            last_name: m.last_name,
            society: m.society || '',
            category: resolveCategoryForDisciplineBackend(m, ev.discipline || ''),
            qualification: m.qualification || '',
          })),
        });
      }
    }

    // Fetch non-PII teams
    let teams: any[] = [];
    if (isAdmin || ev.is_public) {
      const { rows: teamRows } = await pool.query(
        `SELECT t.id, t.name, t.society, t.type, t.team_type, t.discipline, t.size,
                COALESCE(
                  json_agg(
                    json_build_object(
                      'id', u.id,
                      'first_name', u.name,
                      'last_name', u.surname,
                      'qualification', u.qualification,
                      'is_cacciatore', u.is_cacciatore
                    )
                  ) FILTER (WHERE u.id IS NOT NULL),
                  '[]'
                ) as members,
                COALESCE(json_agg(tm.user_id) FILTER (WHERE tm.user_id IS NOT NULL), '[]') as member_ids
         FROM teams t
         JOIN events e ON (t.event_id = e.id::text OR e.name = t.competition_name)
         LEFT JOIN team_members tm ON t.id = tm.team_id
         LEFT JOIN users u ON tm.user_id = u.id
         WHERE e.id = $1
         GROUP BY t.id`,
        [eventId]
      );
      teams = teamRows;
    }

    const compactSoc = (v: string) => String(v || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const isHostingSociety = Boolean(
      authUser &&
      authUser.role === 'society' &&
      authUser.society &&
      (() => {
        const userSocNorm = String(authUser.society || '').trim().toLowerCase();
        const userSocCompact = compactSoc(userSocNorm);
        const locNorm = String(ev.location || '').trim().toLowerCase();
        const socNorm = String(ev.society_name || '').trim().toLowerCase();
        const socCodeNorm = String(ev.society_code || '').trim().toLowerCase();
        return (
          userSocNorm === locNorm ||
          (socNorm && userSocNorm === socNorm) ||
          (socCodeNorm && userSocNorm === socCodeNorm) ||
          (userSocCompact && (userSocCompact === compactSoc(locNorm) || (socNorm && userSocCompact === compactSoc(socNorm))))
        );
      })()
    );
    const canManage = isAdmin || (isHostingSociety && isSocietyPro);

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({
      allowed: true,
      canManage,
      tvSettings: normalizeTvSettings(ev.tv_settings),
      event: {
        id: ev.id,
        name: ev.name,
        type: ev.type,
        discipline: ev.discipline,
        location: ev.location,
        start_date: ev.start_date,
        end_date: ev.end_date,
        start_time: ev.start_time,
        end_time: ev.end_time,
        targets: ev.targets,
        total_fields: ev.total_fields,
        is_public: Boolean(ev.is_public),
        is_odt_public: Boolean(ev.is_odt_public),
        has_society_ranking: Boolean(ev.has_society_ranking),
        has_team_ranking: Boolean(ev.has_team_ranking),
        prize_settings: (() => {
          if (!ev.prize_settings) return [];
          try {
            const parsed = typeof ev.prize_settings === 'string'
              ? JSON.parse(ev.prize_settings)
              : ev.prize_settings;
            if (!Array.isArray(parsed)) return [];
            return parsed
              .filter((p: any) => p && (p.type === 'categoria' || p.type === 'qualifica') && Number(p.count) > 0)
              .map((p: any) => ({
                type: p.type === 'qualifica' ? 'qualifica' : 'categoria',
                name: String(p.name || '').trim(),
                count: Math.max(0, Math.floor(Number(p.count) || 0)),
              }));
          } catch {
            return [];
          }
        })(),
      },
      society: ev.society_id
        ? {
            id: ev.society_id,
            name: ev.society_name,
            code: ev.society_code,
            city: ev.society_city,
            logo: stripLogoForList(ev.society_logo, ev.society_id),
            plan: ev.society_plan,
            sponsor_name: ev.sponsor_name || null,
            sponsor_url: ev.sponsor_url || null,
            sponsor_logo: stripSponsorLogoForList(ev.sponsor_logo, ev.society_id),
          }
        : null,
      results,
      squads,
      teams,
      updatedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error('TV BOARD ERROR:', err.message);
    res.status(500).json({ allowed: false, reason: 'server_error', error: err.message });
  }
});

// Save per-event TV leaderboard settings (Admin or hosting PRO society only)
app.put('/api/events/:id/tv-settings', authenticateToken, async (req: any, res) => {
  const eventId = req.params.id;
  try {
    const isAdmin = Boolean(
      req.user?.role === 'admin' ||
      Boolean(req.user?.is_super_admin) ||
      String(req.user?.email || '').trim().toLowerCase() === 'snecaj@gmail.com'
    );
    if (!isAdmin && req.user?.role !== 'society') {
      return res.status(403).json({ error: 'Non autorizzato' });
    }

    const { rows: evRows } = await pool.query(
      `SELECT e.id, e.location, e.tv_settings,
              s.name as society_name, s.code as society_code, COALESCE(s.plan, 'base') as society_plan
       FROM events e
       LEFT JOIN societies s ON (
         LOWER(TRIM(e.location)) = LOWER(TRIM(s.name))
         OR (TRIM(COALESCE(s.code, '')) <> '' AND LOWER(TRIM(e.location)) LIKE '%' || LOWER(TRIM(s.code)) || '%')
       )
       WHERE e.id = $1
       ORDER BY CASE WHEN LOWER(TRIM(e.location)) = LOWER(TRIM(s.name)) THEN 0 ELSE 1 END
       LIMIT 1`,
      [eventId]
    );
    if (evRows.length === 0) {
      return res.status(404).json({ error: 'Gara non trovata' });
    }

    const ev = evRows[0];
    if (!isAdmin) {
      const compact = (v: string) => String(v || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      const userSocNorm = String(req.user?.society || '').trim().toLowerCase();
      const userSocCompact = compact(userSocNorm);
      const locNorm = String(ev.location || '').trim().toLowerCase();
      const socNorm = String(ev.society_name || '').trim().toLowerCase();
      const socCodeNorm = String(ev.society_code || '').trim().toLowerCase();
      const ownsEvent = Boolean(
        userSocNorm && (
          userSocNorm === locNorm ||
          (socNorm && userSocNorm === socNorm) ||
          (socCodeNorm && userSocNorm === socCodeNorm) ||
          (userSocCompact && (userSocCompact === compact(locNorm) || (socNorm && userSocCompact === compact(socNorm))))
        )
      );
      if (!ownsEvent) {
        return res.status(403).json({ error: 'Non autorizzato a configurare questa gara' });
      }
      if (String(ev.society_plan || 'base').toLowerCase() !== 'pro') {
        return res.status(403).json({ error: 'Funzionalità riservata alle società PRO' });
      }
    }

    const currentSettings = normalizeTvSettings(ev.tv_settings);
    const merged = normalizeTvSettings(req.body, currentSettings);

    await pool.query('UPDATE events SET tv_settings = $1 WHERE id = $2', [
      JSON.stringify(merged),
      ev.id,
    ]);

    res.json({ ok: true, tvSettings: merged });
  } catch (err: any) {
    console.error('SAVE TV SETTINGS ERROR:', err.message);
    res.status(500).json({ error: 'Errore durante il salvataggio delle impostazioni TV' });
  }
});

// Public non-PII societies directory for the public showcase
app.get('/api/public/societies', async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT
         id,
         name,
         code,
         city,
         region,
         address,
         zip_code AS zip,
         disciplines,
         opening_hours,
         website,
         google_maps_link,
         lat,
         lng,
         logo,
         COALESCE(plan, 'base') AS plan,
         sponsor_name,
         sponsor_url,
         sponsor_logo
       FROM societies
       WHERE TRIM(COALESCE(name, '')) <> ''
         AND UPPER(TRIM(name)) NOT IN ('INTERNATIONAL SHOOTERS', 'CACCIATORI', 'CACCIATORE', 'NESSUNA', 'ALTRO')
       ORDER BY LOWER(TRIM(name)) ASC`
    );
    res.json(
      rows.map((row: any) => ({
        ...row,
        logo: stripLogoForList(row.logo, row.id),
        sponsor_logo: stripSponsorLogoForList(row.sponsor_logo, row.id),
      }))
    );
  } catch (err: any) {
    console.error('PUBLIC SOCIETIES ERROR:', err.message);
    res.status(500).json({ error: 'Errore nel caricamento delle società.' });
  }
});

// Public non-PII calendar feed for the public showcase
app.get('/api/public/calendar', async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT
         e.id,
         e.name,
         e.type,
         e.visibility,
         e.discipline,
         e.location,
         e.region,
         e.start_date,
         e.end_date,
         e.targets,
         e.cost,
         e.status,
         e.prize_settings,
         e.ranking_logic,
         e.ranking_preference_override,
         COALESCE(e.is_public, FALSE) AS is_public,
         COALESCE(e.is_odt_public, FALSE) AS is_odt_public,
         COALESCE(e.is_management_enabled, FALSE) AS is_management_enabled,
         COALESCE(e.has_society_ranking, FALSE) AS has_society_ranking,
         COALESCE(e.has_team_ranking, FALSE) AS has_team_ranking,
         COALESCE(NULLIF(TRIM(e.society_code), ''), s.code) AS society_code,
         COALESCE(rc.cnt, 0) AS result_count
       FROM events e
       LEFT JOIN societies s ON LOWER(TRIM(e.location)) = LOWER(TRIM(s.name))
       LEFT JOIN (
         SELECT event_id, COUNT(*)::INTEGER AS cnt
         FROM competitions
         WHERE event_id IS NOT NULL
         GROUP BY event_id
       ) rc ON rc.event_id = e.id
       WHERE COALESCE(e.is_public, FALSE) = TRUE
          OR LOWER(TRIM(COALESCE(e.visibility, ''))) IN ('pubblica', 'public')
       ORDER BY e.start_date DESC`
    );
    res.json(rows);
  } catch (err: any) {
    console.error('PUBLIC CALENDAR ERROR:', err.message);
    res.status(500).json({ error: 'Errore nel caricamento del calendario gare.' });
  }
});

// Public rate-limited society claim / activation request (never grants login automatically)
app.post('/api/public/society-requests', authRegisterLimiter, async (req, res) => {
  try {
    const societyName = String(req.body?.society_name || '').trim().slice(0, 160);
    const societyCode = String(req.body?.society_code || '').trim().toUpperCase().slice(0, 32) || null;
    const contactName = String(req.body?.contact_name || '').trim().slice(0, 120);
    const contactEmail = String(req.body?.contact_email || '').trim().toLowerCase().slice(0, 160);
    const contactPhone = String(req.body?.contact_phone || '').trim().slice(0, 40) || null;
    const rawPlan = String(req.body?.requested_plan || 'base').trim().toLowerCase();
    const requestedPlan = rawPlan === 'pro' ? 'pro' : 'base';
    const notes = String(req.body?.notes || '').trim().slice(0, 1000) || null;

    if (!societyName || !contactName || !contactEmail) {
      return res.status(400).json({ error: 'Compila nome società, referente ed email.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
      return res.status(400).json({ error: 'Inserisci un indirizzo email valido.' });
    }

    const { rows } = await pool.query(
      `INSERT INTO society_access_requests
         (society_name, society_code, contact_name, contact_email, contact_phone, requested_plan, notes, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')
       RETURNING id, society_name, requested_plan, status, created_at`,
      [societyName, societyCode, contactName, contactEmail, contactPhone, requestedPlan, notes]
    );

    // Non-blocking admin push + email notifications
    void (async () => {
      try {
        const admins = await pool.query("SELECT id FROM users WHERE role = 'admin'");
        const adminIds = admins.rows.map((r: any) => r.id);
        if (adminIds.length > 0) {
          await sendPushNotification(
            adminIds,
            { it: 'Richiesta Accesso Società', en: 'Club Access Request' },
            {
              it: `${societyName} (${requestedPlan.toUpperCase()}) · ${contactName}`,
              en: `${societyName} (${requestedPlan.toUpperCase()}) · ${contactName}`,
            },
            '/admin?tab=societies'
          );
        }
      } catch (notifyErr) {
        console.warn('Society request push notification failed:', notifyErr);
      }

      try {
        await sendAdminSocietyRequestEmail({
          society_name: societyName,
          society_code: societyCode,
          contact_name: contactName,
          contact_email: contactEmail,
          contact_phone: contactPhone,
          requested_plan: requestedPlan,
          notes,
        });
      } catch (emailErr) {
        console.warn('Society request email notification failed:', emailErr);
      }
    })();

    res.status(201).json({ success: true, request: rows[0] });
  } catch (err: any) {
    console.error('SOCIETY REQUEST ERROR:', err.message);
    res.status(500).json({ error: 'Impossibile inviare la richiesta. Riprova più tardi.' });
  }
});

// Admin endpoints to review society access/claim requests
app.get('/api/admin/society-requests', authenticateToken, requireAdmin, async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT
         r.id,
         r.society_name,
         r.society_code,
         r.contact_name,
         r.contact_email,
         r.contact_phone,
         r.requested_plan,
         r.notes,
         r.status,
         r.admin_notes,
         r.reviewed_at,
         r.reviewed_by,
         r.created_at,
         u.name AS reviewer_name,
         u.surname AS reviewer_surname
       FROM society_access_requests r
       LEFT JOIN users u ON r.reviewed_by = u.id
       ORDER BY
         CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END ASC,
         r.created_at DESC`
    );
    res.json(rows);
  } catch (err: any) {
    console.error('ADMIN SOCIETY REQUESTS GET ERROR:', err.message);
    res.status(500).json({ error: 'Errore nel caricamento delle richieste società.' });
  }
});

app.post('/api/admin/society-requests/:id/status', authenticateToken, requireAdmin, async (req: any, res) => {
  const id = Number(req.params.id);
  const nextStatus = String(req.body?.status || '').trim().toLowerCase();
  const rawOverridePlan = req.body?.plan !== undefined ? String(req.body.plan || '').trim().toLowerCase() : '';
  const applyPlan = req.body?.apply_plan !== false;
  const adminNotes =
    req.body?.admin_notes !== undefined
      ? String(req.body.admin_notes || '').trim().slice(0, 1000) || null
      : null;

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID richiesta non valido.' });
  }
  if (!['pending', 'approved', 'rejected'].includes(nextStatus)) {
    return res.status(400).json({ error: 'Stato non valido.' });
  }
  if (rawOverridePlan && rawOverridePlan !== 'base' && rawOverridePlan !== 'pro') {
    return res.status(400).json({ error: 'Piano non valido. Usa "base" oppure "pro".' });
  }

  try {
    const { rows } = await pool.query(
      `UPDATE society_access_requests
       SET status = $1,
           admin_notes = COALESCE($2, admin_notes),
           reviewed_at = CASE WHEN $1 = 'pending' THEN NULL ELSE CURRENT_TIMESTAMP END,
           reviewed_by = CASE WHEN $1 = 'pending' THEN NULL ELSE $3 END
       WHERE id = $4
       RETURNING *`,
      [nextStatus, adminNotes, req.user.id, id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Richiesta non trovata.' });
    }

    const updatedRequest = rows[0];
    let planApplied = false;
    let matchedSociety: { id: number; name: string; code: string | null; plan: string } | null = null;
    let sectionReleases: any = undefined;

    if (nextStatus === 'approved' && applyPlan) {
      const targetPlan: 'base' | 'pro' =
        rawOverridePlan === 'pro' || rawOverridePlan === 'base'
          ? (rawOverridePlan as 'base' | 'pro')
          : (String(updatedRequest.requested_plan || 'base').toLowerCase() === 'pro' ? 'pro' : 'base');

      const socCode = updatedRequest.society_code ? String(updatedRequest.society_code).trim() : '';
      const socName = String(updatedRequest.society_name || '').trim();

      let socLookup = { rows: [] as any[] };
      if (socCode) {
        socLookup = await pool.query(
          "SELECT id, name, code FROM societies WHERE UPPER(TRIM(code)) = UPPER(TRIM($1)) LIMIT 1",
          [socCode]
        );
      }
      if (socLookup.rows.length === 0 && socName) {
        socLookup = await pool.query(
          "SELECT id, name, code FROM societies WHERE LOWER(TRIM(name)) = LOWER(TRIM($1)) LIMIT 1",
          [socName]
        );
      }

      if (socLookup.rows.length > 0) {
        const { rows: updatedSocRows } = await pool.query(
          "UPDATE societies SET plan = $1 WHERE id = $2 RETURNING id, name, code, plan",
          [targetPlan, socLookup.rows[0].id]
        );
        matchedSociety = updatedSocRows[0] || null;
        sectionReleases = await syncAllSocietyPlansToReleases();
        planApplied = true;
      }
    }

    res.json({
      success: true,
      request: updatedRequest,
      planApplied,
      matchedSociety,
      ...(sectionReleases ? { section_releases: sectionReleases } : {}),
    });
  } catch (err: any) {
    console.error('ADMIN SOCIETY REQUEST STATUS ERROR:', err.message);
    res.status(500).json({ error: 'Errore durante l\'aggiornamento della richiesta.' });
  }
});

app.get('/api/competitions', authenticateToken, async (req: any, res) => {
  try {
    let query = "SELECT * FROM competitions WHERE user_id = $1 AND hidden_from_user = FALSE ORDER BY date DESC, id DESC";
    let params = [req.user.id];

    if (req.user.role === 'society') {
      // If society, get all competitions of users in the same society
      query = `
        SELECT c.*, u.name as "userName", u.surname as "userSurname"
        FROM competitions c
        JOIN users u ON c.user_id = u.id
        WHERE u.society = $1 AND c.totalscore > 0
        ORDER BY c.date DESC, c.id DESC
      `;
      params = [req.user.society];
    } else if (req.user.role === 'admin') {
      // Admin can see everything if they want, but usually they use the admin routes.
      // However, for the main dashboard, maybe they just see their own?
      // The user said: "Admin, oltre i suoi risultati... può vedere... i risultati di tutti i tiratori."
      // So let's make it so admin sees everything here too, or keep it separate.
      // Actually, the user said "Nell'area riservata può vedere... i risultati di tutti i tiratori."
      // So maybe /api/competitions should still return only their own for admin, 
      // and they use /api/admin/all-results for the rest.
    }

    const { rows } = await pool.query(query, params);
    const comps = rows.map((row: any) => ({
      id: row.id,
      name: row.name,
      date: row.date,
      endDate: row.enddate,
      location: row.location,
      discipline: row.discipline,
      level: row.level,
      totalScore: row.totalscore,
      totalTargets: row.totaltargets,
      averagePerSeries: row.averageperseries,
      position: row.position,
      cost: row.cost,
      win: row.win,
      notes: row.notes,
      weather: row.weather ? JSON.parse(row.weather) : undefined,
      scores: JSON.parse(row.scores),
      detailedScores: row.detailedscores ? JSON.parse(row.detailedscores) : undefined,
      seriesImages: stripSeriesImagesForList(row.seriesimages, row.id),
      seriesFields: row.series_fields ? JSON.parse(row.series_fields) : undefined,
      usedCartridges: row.usedcartridges ? JSON.parse(row.usedcartridges) : undefined,
      chokes: row.chokes ? JSON.parse(row.chokes) : undefined,
      userId: row.user_id,
      teamName: row.team_name,
      userName: row.userName,
      userSurname: row.userSurname,
      ranking_preference: row.ranking_preference
    }));
    res.json(comps);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/competitions/:id/series-image/:idx', authenticateToken, async (req: any, res) => {
  try {
    const idx = parseInt(req.params.idx, 10);
    if (isNaN(idx) || idx < 0) return res.status(400).send('Indice non valido');
    const { rows } = await pool.query(
      `SELECT c.user_id, c.seriesimages, u.society as owner_society
       FROM competitions c
       JOIN users u ON c.user_id = u.id
       WHERE c.id = $1`,
      [req.params.id]
    );
    if (rows.length === 0) return res.status(404).send('Non trovato');
    const row = rows[0];
    const hasAccess =
      req.user.role === 'admin' ||
      row.user_id === req.user.id ||
      (req.user.role === 'society' && row.owner_society === req.user.society);
    if (!hasAccess) return res.status(403).send('Non autorizzato');
    const arr = row.seriesimages ? (typeof row.seriesimages === 'string' ? JSON.parse(row.seriesimages) : row.seriesimages) : [];
    const img = Array.isArray(arr) ? arr[idx] : null;
    return sendMediaResponse(res, img, 'private, max-age=86400');
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/competitions', authenticateToken, async (req: any, res) => {
  const c = req.body;
  let targetUserId = req.user.id;
  
  if (c.eventId) {
    // If it's an event result, ONLY Admin or the hosting Society can insert it
    if (req.user.role === 'admin') {
      if (c.userId) targetUserId = c.userId;
    } else if (req.user.role === 'society') {
      if (!c.userId) {
        return res.status(400).json({ error: 'Devi specificare un tiratore.' });
      }
      const eventCheck = await pool.query('SELECT location, created_by, status, is_management_enabled FROM events WHERE id = $1', [c.eventId]);
      if (eventCheck.rows.length > 0) {
        const ev = eventCheck.rows[0];
        if (!ev.is_management_enabled && req.user.role !== 'admin') {
          return res.status(403).json({ error: 'La gestione classifiche per questa gara non è attiva.' });
        }
        if (ev.status === 'validated') {
          return res.status(403).json({ error: 'Questa gara è stata convalidata e non può più essere modificata.' });
        }
        if (ev.location === req.user.society || ev.created_by === req.user.id) {
          targetUserId = c.userId;
        } else {
          return res.status(403).json({ error: 'I risultati di una gara possono essere inseriti solo dalla società ospitante o da un Admin.' });
        }
      } else {
        return res.status(404).json({ error: 'Evento non trovato.' });
      }
    } else {
      // Users cannot insert event results
      return res.status(403).json({ error: 'I risultati di una gara possono essere inseriti solo dalla società ospitante o da un Admin.' });
    }
  } else {
    // Non-event competition (personal or society-added)
    if (req.user.role === 'admin' && c.userId) {
      targetUserId = c.userId;
    } else if (req.user.role === 'society') {
      if (!c.userId) {
        return res.status(400).json({ error: 'Devi specificare un tiratore.' });
      }
      const userCheck = await pool.query('SELECT society FROM users WHERE id = $1', [c.userId]);
      const isTheirShooter = userCheck.rows.length > 0 && userCheck.rows[0].society === req.user.society;
      const isTheirLocation = c.location === req.user.society;
      
      if (isTheirShooter || isTheirLocation) {
        targetUserId = c.userId;
      } else {
        return res.status(403).json({ error: 'Puoi inserire gare solo per i tuoi tiratori o per gare svolte presso la tua società.' });
      }
    }
  }

  try {
    // Fetch user details for snapshot (preserving date-historical category if an update occurred after competition date)
    const userDetails = await pool.query('SELECT name, surname, shooter_code, birth_date, category, qualification, society, discipline_categories, is_cacciatore, is_amatore FROM users WHERE id = $1', [targetUserId]);
    const uRow = userDetails.rows[0];
    const isCacciatore = uRow?.is_cacciatore || false;
    const isAmatore = uRow?.is_amatore || false;
    let cat: string = 'N/D';
    const qual = uRow?.qualification || null;
    const soc = uRow?.society || null;
    let discCats = uRow?.discipline_categories || null;

    const explicitCategoryAtTime = c.categoryAtTime || c.category_at_time;
    if (explicitCategoryAtTime) {
      cat = normalizeCategoryBackend(explicitCategoryAtTime);
    } else if (isCacciatore) {
      cat = 'Cacciatore';
    } else if (isAmatore) {
      cat = 'Amatore';
    } else {
      let resolvedHistorical = await resolveHistoricalUserCategory(
        targetUserId,
        null,
        discCats,
        c.discipline,
        c.date
      );
      if (!resolvedHistorical || resolvedHistorical === 'N/D') {
        const syncedDiscCats = await syncUserDisciplineCategoriesFromFitav(
          targetUserId,
          uRow?.shooter_code,
          uRow?.name,
          uRow?.surname,
          uRow?.birth_date
        );
        if (syncedDiscCats) {
          discCats = syncedDiscCats;
          resolvedHistorical = resolveCategoryForDisciplineBackend(
            { discipline_categories: discCats, is_cacciatore: false, is_amatore: false },
            c.discipline
          );
        }
      }
      cat = resolvedHistorical || 'N/D';
    }

    let finalId = c.id;
    let teamId = null;
    let teamName = null;

    if (c.eventId) {
      // Check if user is in a team for this event
      const teamCheck = await pool.query(`
        SELECT t.id, t.name 
        FROM teams t
        JOIN team_members tm ON t.id = tm.team_id
        WHERE tm.user_id = $1 AND t.competition_name = $2
        LIMIT 1
      `, [targetUserId, c.name]);

      if (teamCheck.rows.length > 0) {
        teamId = teamCheck.rows[0].id;
        teamName = teamCheck.rows[0].name;
      }

      // Check for existing competition row for this user and event
      const existingEvtComp = await pool.query(`
        SELECT id FROM competitions 
        WHERE user_id = $1 AND (event_id = $2 OR id = $3)
        LIMIT 1
      `, [targetUserId, c.eventId, c.id || `evt_${c.eventId}_${targetUserId}`]);

      if (existingEvtComp.rows.length > 0) {
        finalId = existingEvtComp.rows[0].id;
      } else {
        // Check if there is an existing competition with matching name/date (e.g., added manually or via team)
        const existingUserComps = await pool.query(`
          SELECT id, name, date, enddate, location, discipline, event_id 
          FROM competitions 
          WHERE user_id = $1 AND hidden_from_user = FALSE
        `, [targetUserId]);

        let matchedCompId: string | null = null;
        const normName = (s: string) => (s || '').toString().trim().toLowerCase().replace(/\s+/g, ' ');
        const inName = normName(c.name);
        const inDate = c.date ? c.date.split('T')[0] : '';
        const inEndDate = (c.endDate || c.enddate || c.date || '').split('T')[0];

        for (const row of existingUserComps.rows) {
          const rowName = normName(row.name);
          const rowDate = row.date ? row.date.split('T')[0] : '';
          const rowEndDate = (row.enddate || row.date || '').split('T')[0];

          const isSameName = inName && rowName && (inName === rowName || inName.includes(rowName) || rowName.includes(inName));
          if (!isSameName) continue;

          const isExactStart = inDate && rowDate && inDate === rowDate;
          const isExactEnd = inEndDate && rowEndDate && inEndDate === rowEndDate;
          const isOverlap = inDate && rowDate && (inDate <= rowEndDate) && (inEndDate >= rowDate);

          if (isExactStart || isExactEnd || isOverlap) {
            matchedCompId = row.id;
            break;
          }
        }

        if (matchedCompId) {
          finalId = matchedCompId;
        } else if (!finalId) {
          finalId = `evt_${c.eventId}_${targetUserId}`;
        }
      }

      // Cleanup any duplicate competition records for this user that might have been created for this event
      await pool.query(`
        DELETE FROM competitions 
        WHERE user_id = $1 AND event_id = $2 AND id != $3
      `, [targetUserId, c.eventId, finalId]);
    } else if (!finalId) {
      // Search existing non-hidden competitions for targetUserId to find matches and avoid duplicates
      const existingUserComps = await pool.query(`
        SELECT id, name, date, enddate, location, discipline, event_id 
        FROM competitions 
        WHERE user_id = $1 AND hidden_from_user = FALSE
      `, [targetUserId]);

      let matchedCompId: string | null = null;
      const normName = (s: string) => (s || '').toString().trim().toLowerCase().replace(/\s+/g, ' ');
      const normLoc = (s: string) => (s || '').toString().trim().toLowerCase();
      const normDisc = (s: string) => normalizeDisciplineBackend(s).toLowerCase();

      const inName = normName(c.name);
      const inLoc = normLoc(c.location);
      const inDisc = normDisc(c.discipline);
      const inDate = c.date ? c.date.split('T')[0] : '';
      const inEndDate = (c.endDate || c.enddate || c.date || '').split('T')[0];

      for (const row of existingUserComps.rows) {
        const rowName = normName(row.name);
        const rowLoc = normLoc(row.location);
        const rowDisc = normDisc(row.discipline);
        const rowDate = row.date ? row.date.split('T')[0] : '';
        const rowEndDate = (row.enddate || row.date || '').split('T')[0];

        const isSameName = inName && rowName && (inName === rowName || inName.includes(rowName) || rowName.includes(inName));
        if (!isSameName) continue;

        const isSameDisc = !inDisc || !rowDisc || inDisc === rowDisc;
        const isSameLoc = !inLoc || !rowLoc || inLoc === rowLoc || inLoc.includes(rowLoc) || rowLoc.includes(inLoc);
        const isExactStart = inDate && rowDate && inDate === rowDate;
        const isExactEnd = inEndDate && rowEndDate && inEndDate === rowEndDate;
        const isOverlap = inDate && rowDate && (inDate <= rowEndDate) && (inEndDate >= rowDate);

        let isProximity = false;
        if (inDate && rowDate) {
          const d1 = new Date(inDate).getTime();
          const d2 = new Date(rowDate).getTime();
          if (!isNaN(d1) && !isNaN(d2) && Math.abs((d1 - d2) / 86400000) <= 3) {
            isProximity = true;
          }
        }

        if ((isExactStart || isExactEnd || isOverlap || isProximity) && (isSameLoc || isSameDisc)) {
          matchedCompId = row.id;
          break;
        }
      }

      if (matchedCompId) {
        finalId = matchedCompId;
      } else {
        finalId = `comp_${Date.now()}_${targetUserId}`;
      }
    }

    let existingSeriesArrPost: any[] = [];
    if (finalId) {
      const { rows: existingById } = await pool.query('SELECT user_id, seriesimages FROM competitions WHERE id = $1', [finalId]);
      if (existingById.length > 0) {
        if (existingById[0].user_id !== targetUserId && req.user.role !== 'admin') {
          return res.status(403).json({ error: 'Non autorizzato a sovrascrivere questa competizione.' });
        }
        if (existingById[0].seriesimages) {
          try {
            existingSeriesArrPost = typeof existingById[0].seriesimages === 'string'
              ? JSON.parse(existingById[0].seriesimages)
              : existingById[0].seriesimages;
            if (!Array.isArray(existingSeriesArrPost)) existingSeriesArrPost = [];
          } catch {
            existingSeriesArrPost = [];
          }
        }
      }
    }

    const mergedPostSeriesImages = Array.isArray(c.seriesImages)
      ? c.seriesImages.map((slot: any, idx: number) =>
          typeof slot === 'string' && slot.startsWith('/api/competitions/')
            ? (existingSeriesArrPost[idx] ?? null)
            : slot
        )
      : c.seriesImages;

    await pool.query(
      `INSERT INTO competitions (id, user_id, name, date, enddate, location, discipline, level, totalscore, totaltargets, averageperseries, position, cost, win, notes, weather, scores, detailedscores, seriesimages, usedcartridges, chokes, event_id, shoot_off, category_at_time, qualification_at_time, society_at_time, ranking_preference, ranking_preference_override, hidden_from_user, team_id, team_name, series_fields) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, FALSE, $29, $30, $31)
       ON CONFLICT (id) DO UPDATE SET 
       user_id = EXCLUDED.user_id, name = EXCLUDED.name, date = EXCLUDED.date, enddate = EXCLUDED.enddate, location = EXCLUDED.location, 
       discipline = EXCLUDED.discipline, level = EXCLUDED.level, totalscore = EXCLUDED.totalscore, totaltargets = EXCLUDED.totaltargets, 
       averageperseries = EXCLUDED.averageperseries, position = EXCLUDED.position, 
       cost = CASE WHEN EXCLUDED.cost = 0 OR EXCLUDED.cost IS NULL THEN COALESCE(competitions.cost, 0) ELSE EXCLUDED.cost END, 
       win = CASE WHEN EXCLUDED.win = 0 OR EXCLUDED.win IS NULL THEN COALESCE(competitions.win, 0) ELSE EXCLUDED.win END, 
       notes = COALESCE(competitions.notes, EXCLUDED.notes), 
       weather = COALESCE(competitions.weather, EXCLUDED.weather), 
       scores = EXCLUDED.scores, detailedscores = EXCLUDED.detailedscores, 
       seriesimages = COALESCE(EXCLUDED.seriesimages, competitions.seriesimages), 
       usedcartridges = COALESCE(competitions.usedcartridges, EXCLUDED.usedcartridges), 
       chokes = COALESCE(competitions.chokes, EXCLUDED.chokes),
       event_id = COALESCE(EXCLUDED.event_id, competitions.event_id), 
       shoot_off = CASE WHEN EXCLUDED.shoot_off IS NOT NULL THEN EXCLUDED.shoot_off ELSE competitions.shoot_off END,
       category_at_time = CASE WHEN $32::boolean THEN EXCLUDED.category_at_time ELSE COALESCE(NULLIF(competitions.category_at_time, ''), EXCLUDED.category_at_time) END,
       qualification_at_time = COALESCE(NULLIF(competitions.qualification_at_time, ''), EXCLUDED.qualification_at_time),
       society_at_time = COALESCE(NULLIF(competitions.society_at_time, ''), EXCLUDED.society_at_time),
       ranking_preference = COALESCE(competitions.ranking_preference, EXCLUDED.ranking_preference),
       ranking_preference_override = COALESCE(competitions.ranking_preference_override, EXCLUDED.ranking_preference_override),
       hidden_from_user = FALSE, team_id = EXCLUDED.team_id, team_name = EXCLUDED.team_name,
       series_fields = EXCLUDED.series_fields`,
      [
        finalId, targetUserId, c.name, c.date, c.endDate || null, c.location, normalizeDisciplineBackend(c.discipline), c.level, 
        c.totalScore, c.totalTargets, c.averagePerSeries, c.position || null, c.cost || 0, c.win || 0, c.notes || null,
        c.weather ? JSON.stringify(c.weather) : null,
        JSON.stringify(c.scores),
        c.detailedScores ? JSON.stringify(c.detailedScores) : null,
        mergedPostSeriesImages ? JSON.stringify(mergedPostSeriesImages) : null,
        c.usedCartridges ? JSON.stringify(c.usedCartridges) : null,
        c.chokes ? JSON.stringify(c.chokes) : null,
        c.eventId || null,
        c.shootOff !== undefined ? c.shootOff : null,
        cat, qual, soc,
        c.ranking_preference || 'categoria',
        c.ranking_preference_override || null,
        teamId, teamName,
        c.seriesFields ? JSON.stringify(c.seriesFields) : null,
        Boolean(explicitCategoryAtTime)
      ]
    );

    if (c.eventId) {
      await syncEventParticipantPositions(c.eventId);
    }

    // Send push notification to user if result was entered by someone else
    if (targetUserId !== req.user.id) {
      await sendPushNotification(
        [targetUserId],
        "Nuovo Risultato!",
        `È stato inserito un nuovo risultato per te nella gara "${c.name}".`,
        `/history`,
        'all',
        c.eventId || undefined
      );
    }

    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/competitions/:id', authenticateToken, async (req: any, res) => {
  const c = req.body;
  
  try {
    // Fetch existing competition to check permissions and get targetUserId
    const existingComp = await pool.query('SELECT * FROM competitions WHERE id = $1', [req.params.id]);
    if (existingComp.rows.length === 0) return res.status(404).json({ error: 'Gara non trovata.' });
    
    const existing = existingComp.rows[0];
    const targetUserId = existing.user_id;
    const compName = existing.name;
    const compEventId = existing.event_id;

    // Check if competition is linked to a validated event
    if (compEventId) {
      const eventCheck = await pool.query('SELECT status, is_management_enabled FROM events WHERE id = $1', [compEventId]);
      if (eventCheck.rows.length > 0) {
        if (!eventCheck.rows[0].is_management_enabled && req.user.role !== 'admin') {
          return res.status(403).json({ error: 'La gestione classifiche per questa gara non è attiva.' });
        }
        if (eventCheck.rows[0].status === 'validated' && req.user.role !== 'admin') {
          return res.status(403).json({ error: 'Questa gara è stata convalidata e non può più essere modificata.' });
        }
      }
    }

    let teamId = c.teamId || null;
    let teamName = c.teamName || null;

    if (c.eventId && !teamId) {
      const teamCheck = await pool.query(`
        SELECT t.id, t.name 
        FROM teams t
        JOIN team_members tm ON t.id = tm.team_id
        WHERE tm.user_id = $1 AND t.competition_name = $2
        LIMIT 1
      `, [c.userId || req.user.id, c.name]);

      if (teamCheck.rows.length > 0) {
        teamId = teamCheck.rows[0].id;
        teamName = teamCheck.rows[0].name;
      }
    }

    // Determine roles and merge logic
    const isUser = req.user.role !== 'admin' && req.user.role !== 'society';

    // Official fields
    let name = c.name !== undefined ? c.name : existing.name;
    let date = c.date !== undefined ? c.date : existing.date;
    let endDate = c.endDate !== undefined ? (c.endDate || null) : (existing.enddate || null);
    let location = c.location !== undefined ? c.location : existing.location;
    let discipline = c.discipline !== undefined ? normalizeDisciplineBackend(c.discipline) : normalizeDisciplineBackend(existing.discipline);
    let level = c.level !== undefined ? c.level : existing.level;
    
    let scores = c.scores !== undefined ? c.scores : (existing.scores ? (typeof existing.scores === 'string' ? JSON.parse(existing.scores) : existing.scores) : []);
    let detailedScores = c.detailedScores !== undefined ? c.detailedScores : (existing.detailedscores ? (typeof existing.detailedscores === 'string' ? JSON.parse(existing.detailedscores) : existing.detailedscores) : null);
    let totalScore = c.totalScore !== undefined ? c.totalScore : (existing.totalscore !== null ? existing.totalscore : 0);
    let totalTargets = c.totalTargets !== undefined ? c.totalTargets : (existing.totaltargets !== null ? existing.totaltargets : 100);
    let averagePerSeries = c.averagePerSeries !== undefined ? c.averagePerSeries : (existing.averageperseries !== null ? existing.averageperseries : 0);
    let position = c.position !== undefined ? (c.position || null) : (existing.position || null);
    let shootOff = c.shootOff !== undefined ? c.shootOff : existing.shoot_off;
    let finalTeamId = teamId || existing.team_id;
    let finalTeamName = teamName || existing.team_name;
    let seriesFields = c.seriesFields !== undefined ? c.seriesFields : (existing.series_fields ? (typeof existing.series_fields === 'string' ? JSON.parse(existing.series_fields) : existing.series_fields) : null);

    const isEventManagement = req.query.from_event_management === 'true' && (req.user.role === 'admin' || req.user.role === 'society');

    // If updating a competition linked to an official event outside Event Management, PREVENT overwriting official event header metadata (name, date, location, discipline)
    if (compEventId && !isEventManagement) {
      name = existing.name;
      date = existing.date;
      endDate = existing.enddate || null;
      location = existing.location;
      discipline = normalizeDisciplineBackend(existing.discipline);
      // Allow scores, detailedScores, totalScore, totalTargets, averagePerSeries, and seriesFields to be updated if provided in body
      if (c.scores === undefined) {
        scores = existing.scores ? (typeof existing.scores === 'string' ? JSON.parse(existing.scores) : existing.scores) : [];
      }
      if (c.detailedScores === undefined) {
        detailedScores = existing.detailedscores ? (typeof existing.detailedscores === 'string' ? JSON.parse(existing.detailedscores) : existing.detailedscores) : null;
      }
      if (c.totalScore === undefined) {
        totalScore = existing.totalscore !== null ? existing.totalscore : 0;
      }
      if (c.totalTargets === undefined) {
        totalTargets = existing.totaltargets !== null ? existing.totaltargets : 100;
      }
      if (c.averagePerSeries === undefined) {
        averagePerSeries = existing.averageperseries !== null ? existing.averageperseries : 0;
      }
      if (isUser || c.position === undefined) {
        position = existing.position || null;
      }
      if (isUser || c.shootOff === undefined) {
        shootOff = existing.shoot_off;
      }
      if (c.seriesFields === undefined) {
        seriesFields = existing.series_fields ? (typeof existing.series_fields === 'string' ? JSON.parse(existing.series_fields) : existing.series_fields) : null;
      }
      finalTeamId = existing.team_id;
      finalTeamName = existing.team_name;
    }

    // Personal fields (protect from being overwritten with defaults/null/zeros if omitted)
    let cost = c.cost !== undefined ? c.cost : existing.cost;
    if (cost === 0 || cost === null || cost === undefined) {
      cost = existing.cost || 0;
    }
    
    let win = c.win !== undefined ? c.win : existing.win;
    if (win === 0 || win === null || win === undefined) {
      win = existing.win || 0;
    }

    let notes = c.notes !== undefined ? (c.notes || null) : (existing.notes || null);
    if (notes === null || notes === '') {
      notes = existing.notes || null;
    }

    let weather = c.weather ? JSON.stringify(c.weather) : (existing.weather ? (typeof existing.weather === 'string' ? existing.weather : JSON.stringify(existing.weather)) : null);
    let existingSeriesArr: any[] = [];
    if (existing.seriesimages) {
      try {
        existingSeriesArr = typeof existing.seriesimages === 'string' ? JSON.parse(existing.seriesimages) : existing.seriesimages;
        if (!Array.isArray(existingSeriesArr)) existingSeriesArr = [];
      } catch {
        existingSeriesArr = [];
      }
    }
    let seriesImages = c.seriesImages
      ? JSON.stringify(
          Array.isArray(c.seriesImages)
            ? c.seriesImages.map((slot: any, idx: number) =>
                typeof slot === 'string' && slot.startsWith('/api/competitions/')
                  ? (existingSeriesArr[idx] ?? null)
                  : slot
              )
            : c.seriesImages
        )
      : (existing.seriesimages ? (typeof existing.seriesimages === 'string' ? existing.seriesimages : JSON.stringify(existing.seriesimages)) : null);
    let usedCartridges = c.usedCartridges ? JSON.stringify(c.usedCartridges) : (existing.usedcartridges ? (typeof existing.usedcartridges === 'string' ? existing.usedcartridges : JSON.stringify(existing.usedcartridges)) : null);
    let chokes = c.chokes ? JSON.stringify(c.chokes) : (existing.chokes ? (typeof existing.chokes === 'string' ? existing.chokes : JSON.stringify(existing.chokes)) : null);

    let rankingPreference = c.ranking_preference || existing.ranking_preference || 'categoria';
    let rankingPreferenceOverride = c.ranking_preference_override || existing.ranking_preference_override || null;

    let result;

    if (req.user.role === 'admin') {
      const finalUserId = c.userId || targetUserId;
      result = await pool.query(
        `UPDATE competitions SET user_id=$1, name=$2, date=$3, enddate=$4, location=$5, discipline=$6, level=$7, totalscore=$8, totaltargets=$9, averageperseries=$10, position=$11, cost=$12, win=$13, notes=$14, weather=$15, scores=$16, detailedscores=$17, seriesimages=$18, usedcartridges=$19, chokes=$20, event_id=$21, shoot_off=$22, ranking_preference=$23, ranking_preference_override=$24, team_id=$25, team_name=$26, series_fields=$27 WHERE id=$28`,
        [
          finalUserId, name, date, endDate, location, discipline, level, 
          totalScore, totalTargets, averagePerSeries, position, cost, win, notes,
          weather,
          JSON.stringify(scores),
          detailedScores ? JSON.stringify(detailedScores) : null,
          seriesImages,
          usedCartridges,
          chokes,
          compEventId,
          shootOff !== undefined && shootOff !== null && shootOff !== '' ? parseInt(String(shootOff), 10) : null,
          rankingPreference,
          rankingPreferenceOverride,
          finalTeamId, finalTeamName,
          seriesFields ? JSON.stringify(seriesFields) : null,
          req.params.id
        ]
      );
    } else if (req.user.role === 'society') {
      // Società can update competitions for their own shooters OR for events they own OR results at their location
      const existingCompCheck = await pool.query('SELECT user_id, event_id, location FROM competitions WHERE id = $1', [req.params.id]);
      if (existingCompCheck.rows.length === 0) return res.status(404).json({ error: 'Gara non trovata.' });
      
      const compUserId = existingCompCheck.rows[0].user_id;
      const compEventIdVal = existingCompCheck.rows[0].event_id;
      const compLocation = existingCompCheck.rows[0].location;
      
      let canManage = false;
      
      if (compEventIdVal) {
        // If it's an event result, ONLY the hosting Society can update it
        const eventCheck = await pool.query('SELECT location, created_by FROM events WHERE id = $1', [compEventIdVal]);
        if (eventCheck.rows.length > 0) {
          const ev = eventCheck.rows[0];
          if (ev.location === req.user.society || ev.created_by === req.user.id) {
            canManage = true;
          } else {
            return res.status(403).json({ error: 'I risultati di una gara possono essere modificati solo dalla società ospitante o da un Admin.' });
          }
        } else {
          return res.status(404).json({ error: 'Evento non trovato.' });
        }
      } else {
        // Non-event competition
        const userCheck = await pool.query('SELECT society FROM users WHERE id = $1', [compUserId]);
        const isTheirShooter = userCheck.rows.length > 0 && userCheck.rows[0].society === req.user.society;
        const isTheirLocation = compLocation === req.user.society;
        
        if (isTheirShooter || isTheirLocation) {
          canManage = true;
        }
      }

      if (!canManage) {
        return res.status(403).json({ error: 'Puoi modificare gare solo per i tuoi tiratori o per gare svolte presso la tua società.' });
      }

      result = await pool.query(
        `UPDATE competitions SET name=$1, date=$2, enddate=$3, location=$4, discipline=$5, level=$6, totalscore=$7, totaltargets=$8, averageperseries=$9, position=$10, cost=$11, win=$12, notes=$13, weather=$14, scores=$15, detailedscores=$16, seriesimages=$17, usedcartridges=$18, chokes=$19, event_id=$20, shoot_off=$21, ranking_preference=$22, ranking_preference_override=$23, team_id=$24, team_name=$25, series_fields=$26 WHERE id=$27`,
        [
          name, date, endDate, location, discipline, level, 
          totalScore, totalTargets, averagePerSeries, position, cost, win, notes,
          weather,
          JSON.stringify(scores),
          detailedScores ? JSON.stringify(detailedScores) : null,
          seriesImages,
          usedCartridges,
          chokes,
          compEventIdVal,
          shootOff !== undefined && shootOff !== null && shootOff !== '' ? parseInt(String(shootOff), 10) : null,
          rankingPreference,
          rankingPreferenceOverride,
          finalTeamId, finalTeamName,
          seriesFields ? JSON.stringify(seriesFields) : null,
          req.params.id
        ]
      );
    } else {
      result = await pool.query(
        `UPDATE competitions SET name=$1, date=$2, enddate=$3, location=$4, discipline=$5, level=$6, totalscore=$7, totaltargets=$8, averageperseries=$9, position=$10, cost=$11, win=$12, notes=$13, weather=$14, scores=$15, detailedscores=$16, seriesimages=$17, usedcartridges=$18, chokes=$19, event_id=$20, shoot_off=$21, ranking_preference=$22, ranking_preference_override=$23, team_id=$24, team_name=$25, series_fields=$26 WHERE id=$27 AND user_id=$28`,
        [
          name, date, endDate, location, discipline, level, 
          totalScore, totalTargets, averagePerSeries, position, cost, win, notes,
          weather,
          JSON.stringify(scores),
          detailedScores ? JSON.stringify(detailedScores) : null,
          seriesImages,
          usedCartridges,
          chokes,
          compEventId,
          shootOff !== undefined && shootOff !== null && shootOff !== '' ? parseInt(String(shootOff), 10) : null,
          rankingPreference,
          rankingPreferenceOverride,
          finalTeamId, finalTeamName,
          seriesFields ? JSON.stringify(seriesFields) : null,
          req.params.id, req.user.id
        ]
      );
    }
    
    if (result.rowCount === 0) {
      console.log(`Competition update failed: ID ${req.params.id} not found or unauthorized for user ${req.user.id} (role: ${req.user.role})`);
      return res.status(404).json({ error: 'Gara non trovata o non autorizzato.' });
    }

    if (
      compEventId &&
      (isEventManagement ||
        c.scores !== undefined ||
        c.totalScore !== undefined ||
        c.shootOff !== undefined ||
        c.ranking_preference !== undefined ||
        c.ranking_preference_override !== undefined)
    ) {
      await syncEventParticipantPositions(compEventId);
    }

    // Send push notification to user if result was updated by someone else
    if (targetUserId !== req.user.id) {
      await sendPushNotification(
        [targetUserId],
        "Risultato Aggiornato!",
        `Il tuo risultato nella gara "${c.name || compName}" è stato aggiornato.`,
        `/history`,
        'all',
        compEventId || undefined
      );
    }
    
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/competitions/:id', authenticateToken, async (req: any, res) => {
  console.log(`DELETE competition request: id=${req.params.id}, user_id=${req.user.id}, role=${req.user.role}`);
  try {
    // Check if competition is linked to a validated event or locked squad
    const compCheck = await pool.query('SELECT event_id, user_id FROM competitions WHERE id = $1', [req.params.id]);
    if (compCheck.rows.length > 0 && compCheck.rows[0].event_id) {
      const eventId = compCheck.rows[0].event_id;
      const targetUserId = compCheck.rows[0].user_id;

      // validated event check
      const eventCheck = await pool.query('SELECT status FROM events WHERE id = $1', [eventId]);
      if (eventCheck.rows.length > 0 && eventCheck.rows[0].status === 'validated' && req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Questa gara è stata convalidata e non può più essere modificata.' });
      }

      // locked squad check for shooter
      if (req.user.role === 'user' && req.user.id === targetUserId) {
        const squadCheck = await pool.query(
          `SELECT s.is_locked 
           FROM event_squad_members sm 
           JOIN event_squads s ON sm.squad_id = s.id 
           JOIN event_registrations er ON sm.registration_id = er.id
           WHERE er.event_id = $1 AND er.user_id = $2`,
          [eventId, targetUserId]
        );
        if (squadCheck.rows.some(s => s.is_locked)) {
          return res.status(400).json({ error: 'squad_locked_contact_society' });
        }
      }
    }

    const isEventManagement = req.query.from_event_management === 'true';

    // Fetch competition info
    const existingComp = await pool.query('SELECT user_id, event_id, location FROM competitions WHERE id = $1', [req.params.id]);
    if (existingComp.rows.length === 0) {
      return res.status(404).json({ error: 'Gara non trovata.' });
    }

    const compUserId = existingComp.rows[0].user_id;
    const compEventId = existingComp.rows[0].event_id;
    const compLocation = existingComp.rows[0].location;

    let result;

    if (isEventManagement && (req.user.role === 'admin' || req.user.role === 'society')) {
      if (req.user.role === 'society') {
        if (compEventId) {
          const eventCheck = await pool.query('SELECT location, created_by FROM events WHERE id = $1', [compEventId]);
          if (eventCheck.rows.length > 0) {
            const ev = eventCheck.rows[0];
            if (ev.location !== req.user.society && ev.created_by !== req.user.id) {
              return res.status(403).json({ error: 'I risultati di una gara possono essere eliminati solo dalla società ospitante o da un Admin.' });
            }
          }
        } else {
          const ownerCheck = await pool.query('SELECT society FROM users WHERE id = $1', [compUserId]);
          const isTheirShooter = ownerCheck.rows.length > 0 && ownerCheck.rows[0].society === req.user.society;
          if (!isTheirShooter && compLocation !== req.user.society && compUserId !== req.user.id) {
            return res.status(403).json({ error: 'Non autorizzato a eliminare questo risultato.' });
          }
        }
      }
      result = await pool.query("DELETE FROM competitions WHERE id=$1", [req.params.id]);
    } else {
      // Personal history deletion (from "Le tue gare" or by standard user)
      if (compEventId) {
        // Linked to an official event -> DO NOT DELETE FROM DB! Just hide from user's personal view
        if (req.user.role === 'admin') {
          result = await pool.query("UPDATE competitions SET hidden_from_user = TRUE WHERE id=$1", [req.params.id]);
        } else {
          result = await pool.query("UPDATE competitions SET hidden_from_user = TRUE WHERE id=$1 AND user_id=$2", [req.params.id, req.user.id]);
          if (result.rowCount === 0) {
            return res.status(404).json({ error: 'Gara non trovata o non autorizzato.' });
          }
        }
      } else {
        // Unlinked personal entry -> Safe to delete from DB
        if (req.user.role === 'admin') {
          result = await pool.query("DELETE FROM competitions WHERE id=$1", [req.params.id]);
        } else if (req.user.role === 'society') {
          result = await pool.query("DELETE FROM competitions WHERE id=$1 AND (user_id=$2 OR location=$3)", [req.params.id, req.user.id, req.user.society]);
        } else {
          result = await pool.query("DELETE FROM competitions WHERE id=$1 AND user_id=$2", [req.params.id, req.user.id]);
        }
      }
    }
    if (compEventId && isEventManagement && result.rowCount && result.rowCount > 0) {
      await syncEventParticipantPositions(compEventId);
    }

    console.log(`DELETE competition result: rowCount=${result.rowCount}`);
    res.json({ success: true, rowCount: result.rowCount });
  } catch (err: any) {
    console.error('DELETE competition error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Regional Championships Routes
app.get('/api/regional-championships', authenticateToken, async (req: any, res) => {
  try {
    let query = 'SELECT * FROM regional_championships';
    if (req.user.role !== 'admin') {
      query += ' WHERE is_visible = true';
    }
    query += ' ORDER BY year DESC, name ASC';
    const { rows } = await pool.query(query);
    res.json(rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/regional-championships', authenticateToken, async (req: any, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Solo gli amministratori possono gestire i campionati regionali.' });
    }
    const { id, name, year, season, region, discipline, trial1_name, trial1_event_id, trial2_name, trial2_event_id, trial3_name, trial3_event_id, trial4_name, trial4_event_id, min_trials } = req.body;
    const rcId = id || 'rc_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    await pool.query(
      `INSERT INTO regional_championships (id, name, year, season, region, discipline, trial1_name, trial1_event_id, trial2_name, trial2_event_id, trial3_name, trial3_event_id, trial4_name, trial4_event_id, min_trials)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [rcId, name, parseInt(year) || new Date().getFullYear(), season, region, normalizeDisciplineBackend(discipline), trial1_name || null, trial1_event_id || null, trial2_name || null, trial2_event_id || null, trial3_name || null, trial3_event_id || null, trial4_name || null, trial4_event_id || null, parseInt(min_trials) || 0]
    );
    res.json({ success: true, id: rcId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/regional-championships/:id', authenticateToken, async (req: any, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Solo gli amministratori possono gestire i campionati regionali.' });
    }
    const { name, year, season, region, discipline, trial1_name, trial1_event_id, trial2_name, trial2_event_id, trial3_name, trial3_event_id, trial4_name, trial4_event_id, min_trials } = req.body;
    await pool.query(
      `UPDATE regional_championships 
       SET name=$1, year=$2, season=$3, region=$4, discipline=$5, 
           trial1_name=$6, trial1_event_id=$7, 
           trial2_name=$8, trial2_event_id=$9, 
           trial3_name=$10, trial3_event_id=$11, 
           trial4_name=$12, trial4_event_id=$13,
           min_trials=$15
       WHERE id=$14`,
      [name, parseInt(year) || new Date().getFullYear(), season, region, normalizeDisciplineBackend(discipline), trial1_name || null, trial1_event_id || null, trial2_name || null, trial2_event_id || null, trial3_name || null, trial3_event_id || null, trial4_name || null, trial4_event_id || null, req.params.id, parseInt(min_trials) || 0]
    );
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/regional-championships/:id/toggle-visibility', authenticateToken, async (req: any, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Solo gli amministratori possono gestire i campionati regionali.' });
    }
    const { is_visible } = req.body;
    await pool.query(
      `UPDATE regional_championships SET is_visible=$1 WHERE id=$2`,
      [is_visible, req.params.id]
    );
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/regional-championships/:id', authenticateToken, async (req: any, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Solo gli amministratori possono gestire i campionati regionali.' });
    }
    await pool.query('DELETE FROM regional_championships WHERE id=$1', [req.params.id]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/regional-championships/:id/ranking', authenticateToken, async (req: any, res) => {
  try {
    const champRes = await pool.query('SELECT * FROM regional_championships WHERE id = $1', [req.params.id]);
    if (champRes.rows.length === 0) return res.status(404).json({ error: 'Campionato non trovato.' });
    const rc = champRes.rows[0];

    // Fetch ALL users and join their society to check their region
    let shootersQuery = `
      SELECT u.id, u.name, u.surname, u.shooter_code, u.category, u.discipline_categories, u.is_cacciatore, u.is_amatore, u.qualification, u.society, s.region as society_region
      FROM users u
      LEFT JOIN societies s ON LOWER(TRIM(u.society)) = LOWER(TRIM(s.name)) OR LOWER(TRIM(u.society)) = LOWER(TRIM(s.code))
      WHERE u.role != 'society'
    `;
    let shootersParams: any[] = [];
    if (rc.region !== 'Tutte' && rc.region !== '') {
      shootersQuery += ` AND s.region IS NOT NULL AND LOWER(TRIM(s.region)) = LOWER(TRIM($1))`;
      shootersParams.push(rc.region);
    }
    const shootersRes = await pool.query(shootersQuery, shootersParams);
    const shooters = shootersRes.rows;

    // Fetch ALL active competitions of this discipline
    const compsRes = await pool.query(`
      SELECT c.*, u.name as "userName", u.surname as "userSurname", u.shooter_code as "shooterCode"
      FROM competitions c
      JOIN users u ON c.user_id = u.id
      WHERE c.totalscore > 0
    `);

    const targetDisciplineNorm = normalizeDisciplineBackend(rc.discipline);
    const competitions = compsRes.rows.filter((c: any) => {
      const dbDisciplineNorm = normalizeDisciplineBackend(c.discipline);
      return dbDisciplineNorm === targetDisciplineNorm ||
             (targetDisciplineNorm === 'PC' && dbDisciplineNorm === 'SP') ||
             (targetDisciplineNorm === 'SP' && dbDisciplineNorm === 'PC');
    });

    const isTrialMatch = (comp: any, trialName: string | null, trialEventId: string | null) => {
      if (trialEventId && comp.event_id === trialEventId) return true;
      if (!trialName) return false;
      const compName = (comp.name || '').toLowerCase().trim();
      const tName = trialName.toLowerCase().trim();
      const compLocation = (comp.location || '').toLowerCase().trim();
      if (compName === tName || compLocation === tName || compName.includes(tName) || tName.includes(compName)) return true;

      const normalize = (str: string) => {
        return str
          .replace(/[°ªº\.\-\,\/]/g, ' ')
          .replace(/\b(1a|1o|1°|1st|prima|1ª|1º)\b/gi, '1')
          .replace(/\b(2a|2o|2°|2nd|seconda|2ª|2º)\b/gi, '2')
          .replace(/\b(3a|3o|3°|3rd|terza|3ª|3º)\b/gi, '3')
          .replace(/\b(4a|4o|4°|4th|quarta|4ª|4º)\b/gi, '4')
          .replace(/\btav\b/gi, '')
          .replace(/\basd\b/gi, '')
          .toLowerCase()
          .split(/\s+/)
          .filter(word => word.length > 1);
      };

      const compTokens = normalize(compName);
      const trialTokens = normalize(tName);
      const locTokens = normalize(compLocation);

      if (compTokens.length === 0 || trialTokens.length === 0) return false;

      const getNumber = (tokens: string[]) => tokens.find(t => ['1', '2', '3', '4'].includes(t));
      const compNum = getNumber(compTokens);
      const trialNum = getNumber(trialTokens);

      if (compNum && trialNum && compNum !== trialNum) return false;

      const intersection = compTokens.filter(t => trialTokens.includes(t));
      const locIntersection = locTokens.filter(t => trialTokens.includes(t));
      const totalMatchCount = new Set([...intersection, ...locIntersection]).size;

      const minTokensToMatch = Math.min(compTokens.length, 3);
      if (totalMatchCount >= minTokensToMatch) {
         return true;
      }
      return false;
    };

    const shooterTrials = new Map();

    shooters.forEach((s: any) => {
      const userComps = competitions.filter((c: any) => c.user_id === s.id);
      let score1: number | null = null;
      let score2: number | null = null;
      let score3: number | null = null;
      let score4: number | null = null;
      const matchedComps: any[] = [];
      const matchedCompIds = new Set<string>();

      // A helper to match specific trial
      const checkMatch = (comp: any, trialName: string | null, trialEventId: string | null) => {
        // If event_id is specified, strictly require matching event_id
        if (trialEventId) {
          return comp.event_id === trialEventId;
        }
        // Otherwise use name fuzzy match
        return isTrialMatch(comp, trialName, trialEventId);
      };

      let comp1: any = null;
      let comp2: any = null;
      let comp3: any = null;
      let comp4: any = null;

      // Match Trial 1
      userComps.forEach((c: any) => {
        if (!matchedCompIds.has(c.id) && checkMatch(c, rc.trial1_name, rc.trial1_event_id)) {
          if (score1 === null || c.totalscore > score1) {
            score1 = c.totalscore;
            comp1 = c;
          }
          matchedCompIds.add(c.id);
          matchedComps.push(c);
        }
      });

      // Match Trial 2
      userComps.forEach((c: any) => {
        if (!matchedCompIds.has(c.id) && checkMatch(c, rc.trial2_name, rc.trial2_event_id)) {
          if (score2 === null || c.totalscore > score2) {
            score2 = c.totalscore;
            comp2 = c;
          }
          matchedCompIds.add(c.id);
          matchedComps.push(c);
        }
      });

      // Match Trial 3
      userComps.forEach((c: any) => {
        if (!matchedCompIds.has(c.id) && checkMatch(c, rc.trial3_name, rc.trial3_event_id)) {
          if (score3 === null || c.totalscore > score3) {
            score3 = c.totalscore;
            comp3 = c;
          }
          matchedCompIds.add(c.id);
          matchedComps.push(c);
        }
      });

      // Match Trial 4
      userComps.forEach((c: any) => {
        if (!matchedCompIds.has(c.id) && checkMatch(c, rc.trial4_name, rc.trial4_event_id)) {
          if (score4 === null || c.totalscore > score4) {
            score4 = c.totalscore;
            comp4 = c;
          }
          matchedCompIds.add(c.id);
          matchedComps.push(c);
        }
      });

      // Sort matchedComps chronologically (by date) to lock first choice
      matchedComps.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      const firstComp = matchedComps.length > 0 ? matchedComps[0] : null;

      shooterTrials.set(s.id, {
        trial1: score1,
        trial2: score2,
        trial3: score3,
        trial4: score4,
        comp1,
        comp2,
        comp3,
        comp4,
        firstComp
      });
    });

    const shooterClassification = new Map();
    shooters.forEach((s: any) => {
      const tr = shooterTrials.get(s.id);
      const disciplineCat = resolveCategoryForDisciplineBackend(s, rc.discipline);
      let mode: 'categoria' | 'qualifica' = 'categoria';
      let value: string = disciplineCat;

      if (tr && tr.firstComp) {
        const pref = tr.firstComp.ranking_preference || tr.firstComp.ranking_preference_override || 'categoria';
        if (pref === 'qualifica') {
          mode = 'qualifica';
          value = tr.firstComp.qualification_at_time || s.qualification || 'Senior';
        } else {
          mode = 'categoria';
          value = (tr.firstComp.category_at_time && tr.firstComp.category_at_time !== 'N/D')
            ? tr.firstComp.category_at_time
            : disciplineCat;
        }
      } else {
        mode = 'categoria';
        value = disciplineCat;
      }
      shooterClassification.set(s.id, { mode, value });
    });

    const maxScoresCategory: { [trial: string]: { [cat: string]: number } } = { t1: {}, t2: {}, t3: {}, t4: {} };
    const maxScoresQualification: { [trial: string]: { [qual: string]: number } } = { t1: {}, t2: {}, t3: {}, t4: {} };

    shooters.forEach((s: any) => {
      const tr = shooterTrials.get(s.id);
      const cls = shooterClassification.get(s.id);
      if (!tr || !cls) return;
      const { mode, value } = cls;

      const checkMax = (trialKey: 'trial1' | 'trial2' | 'trial3' | 'trial4', maxDictKey: 't1' | 't2' | 't3' | 't4') => {
        const score = tr[trialKey];
        if (score !== null) {
          if (mode === 'categoria') {
            const currentMax = maxScoresCategory[maxDictKey][value] || 0;
            if (score > currentMax) maxScoresCategory[maxDictKey][value] = score;
          } else {
            const currentMax = maxScoresQualification[maxDictKey][value] || 0;
            if (score > currentMax) maxScoresQualification[maxDictKey][value] = score;
          }
        }
      };

      checkMax('trial1', 't1');
      checkMax('trial2', 't2');
      checkMax('trial3', 't3');
      checkMax('trial4', 't4');
    });

    const shooterPenalties = shooters.map((s: any) => {
      const tr = shooterTrials.get(s.id)!;
      const cls = shooterClassification.get(s.id)!;
      const { mode, value } = cls;

      const getPenalty = (score: number | null, maxScores: { [key: string]: number }) => {
        if (score === null) return null;
        const maxScore = maxScores[value] || score;
        return Math.max(0, maxScore - score);
      };

      const p1 = getPenalty(tr.trial1, maxScoresCategory.t1);
      const p2 = getPenalty(tr.trial2, maxScoresCategory.t2);
      const p3 = getPenalty(tr.trial3, maxScoresCategory.t3);
      const p4 = getPenalty(tr.trial4, maxScoresCategory.t4);

      const p1q = getPenalty(tr.trial1, maxScoresQualification.t1);
      const p2q = getPenalty(tr.trial2, maxScoresQualification.t2);
      const p3q = getPenalty(tr.trial3, maxScoresQualification.t3);
      const p4q = getPenalty(tr.trial4, maxScoresQualification.t4);

      const actualP1 = mode === 'categoria' ? p1 : p1q;
      const actualP2 = mode === 'categoria' ? p2 : p2q;
      const actualP3 = mode === 'categoria' ? p3 : p3q;
      const actualP4 = mode === 'categoria' ? p4 : p4q;

      const penaltiesList = [actualP1, actualP2, actualP3, actualP4].filter((p): p is number => p !== null);
      const participatedCount = penaltiesList.length;
      let totalPenalties = 0;
      let discardedTrialIdx: number | null = null;
      
      const configuredTrialsCount = [rc.trial1_event_id, rc.trial2_event_id, rc.trial3_event_id, rc.trial4_event_id].filter(Boolean).length;
      let requiredTrials = rc.min_trials && rc.min_trials > 0 ? rc.min_trials : 
                           (configuredTrialsCount === 1 ? 1 : (rc.season === 'Invernale' ? 2 : 3));
      const isClassified = participatedCount >= requiredTrials;


      if (isClassified) {
        if (participatedCount > requiredTrials && requiredTrials > 0) {
          const maxP = Math.max(...penaltiesList);
          totalPenalties = penaltiesList.reduce((acc, p) => acc + p, 0) - maxP;
          if (actualP1 === maxP) discardedTrialIdx = 1;
          else if (actualP2 === maxP) discardedTrialIdx = 2;
          else if (actualP3 === maxP) discardedTrialIdx = 3;
          else if (actualP4 === maxP) discardedTrialIdx = 4;
        } else {
          totalPenalties = penaltiesList.reduce((acc, p) => acc + p, 0);
        }
      } else {
        totalPenalties = penaltiesList.reduce((acc, p) => acc + p, 0);
      }

      const totalTargetsHit = [tr.trial1, tr.trial2, tr.trial3, tr.trial4]
        .filter((t): t is number => t !== null)
        .reduce((acc, t) => acc + t, 0);

      return {
        shooterId: s.id,
        name: s.name,
        surname: s.surname,
        shooter_code: s.shooter_code,
        category: s.category,
        society: s.society,
        society_region: s.society_region,
        classificationMode: mode,
        classificationValue: value,
        trialScores: {
          trial1: tr.trial1,
          trial2: tr.trial2,
          trial3: tr.trial3,
          trial4: tr.trial4
        },
        trialComps: {
          trial1: tr.comp1,
          trial2: tr.comp2,
          trial3: tr.comp3,
          trial4: tr.comp4
        },
        trialPenalties: {
          trial1: actualP1,
          trial2: actualP2,
          trial3: actualP3,
          trial4: actualP4
        },
        participatedCount,
        totalPenalties,
        discardedTrialIdx,
        isClassified,
        totalTargetsHit
      };
    });

    const groupedRankings: { [groupKey: string]: any[] } = {};
    shooterPenalties.forEach((sp: any) => {
      // Include any shooter with at least 1 trial to be shown in intermediate rankings
      if (sp.participatedCount === 0) return;
      const key = `${sp.classificationMode}_${sp.classificationValue}`;
      if (!groupedRankings[key]) groupedRankings[key] = [];
      groupedRankings[key].push(sp);
    });

    Object.keys(groupedRankings).forEach((key) => {
      groupedRankings[key].sort((a, b) => {
        // 1. Sort by qualification status first (classified shooters with >= 3 trials at the top)
        if (a.isClassified !== b.isClassified) {
          return a.isClassified ? -1 : 1;
        }
        // 2. If neither is classified, sort by how many trials they completed (descending)
        if (!a.isClassified && !b.isClassified) {
          if (a.participatedCount !== b.participatedCount) {
            return b.participatedCount - a.participatedCount;
          }
        }
        // 3. Sort by total penalties (ascending)
        if (a.totalPenalties !== b.totalPenalties) {
          return a.totalPenalties - b.totalPenalties;
        }
        // 4. Sort by total targets hit (descending)
        if (a.totalTargetsHit !== b.totalTargetsHit) {
          return b.totalTargetsHit - a.totalTargetsHit;
        }
        // 5. Tie-breaker: trials completed (descending)
        return b.participatedCount - a.participatedCount;
      });
      groupedRankings[key].forEach((sp, idx) => {
        sp.position = idx + 1;
      });
    });

    const uniqueSocieties = [...new Set(shooters.map((s: any) => s.society).filter((soc): soc is string => !!soc))];
    const isTrap = isTrapDisciplineBackend(rc.discipline);
    const topN = isTrap ? 6 : 3;
    const maxEP = isTrap ? 2 : 1;

    const isEccellenzaOrPrima = (categoryValue: string | null) => {
      if (!categoryValue) return false;
      const cat = categoryValue.toLowerCase().trim();
      return cat === 'e' || cat === 'eccellenza' || cat === '1*' || cat === '1' || cat === '1°' || cat === '1a' || cat === '1^' || cat.includes('eccellenza') || cat.includes('prima');
    };

    const societyTrials: { [society: string]: { [trial: string]: { score: number, shooters: any[] } | null } } = {};
    uniqueSocieties.forEach((soc) => {
      societyTrials[soc] = { trial1: null, trial2: null, trial3: null, trial4: null };

      const calculateSocietyTrial = (trialKey: 'trial1' | 'trial2' | 'trial3' | 'trial4') => {
        const activeShooters = shooterPenalties.filter((sp) => sp.society === soc && sp.trialScores[trialKey] !== null);
        if (activeShooters.length === 0) return null;

        const compareShootersForTrial = (a: any, b: any) => {
          const scoreA = a.trialScores[trialKey] || 0;
          const scoreB = b.trialScores[trialKey] || 0;
          if (scoreB !== scoreA) {
            return scoreB - scoreA;
          }

          const compA = a.trialComps ? a.trialComps[trialKey] : null;
          const compB = b.trialComps ? b.trialComps[trialKey] : null;

          if (compA && compB) {
            // 1. Shoot-off
            const aShootOff = compA.shoot_off !== null && compA.shoot_off !== undefined ? (typeof compA.shoot_off === 'number' ? compA.shoot_off : parseInt(String(compA.shoot_off), 10)) : -1;
            const bShootOff = compB.shoot_off !== null && compB.shoot_off !== undefined ? (typeof compB.shoot_off === 'number' ? compB.shoot_off : parseInt(String(compB.shoot_off), 10)) : -1;
            const cleanAShootOff = isNaN(aShootOff) ? -1 : aShootOff;
            const cleanBShootOff = isNaN(bShootOff) ? -1 : bShootOff;
            if (cleanBShootOff !== cleanAShootOff) {
              return cleanBShootOff - cleanAShootOff;
            }

            // 2. Compare series (from last series to first)
            const parseSeries = (rawScores: any) => {
              if (!rawScores) return [];
              if (Array.isArray(rawScores)) return rawScores;
              if (typeof rawScores === 'string') {
                try { return JSON.parse(rawScores); } catch (_e) { return []; }
              }
              return [];
            };
            const scoresA = parseSeries(compA.scores);
            const scoresB = parseSeries(compB.scores);
            if (scoresA.length > 0 && scoresB.length > 0) {
              const maxSeries = Math.max(scoresA.length, scoresB.length);
              for (let i = maxSeries - 1; i >= 0; i--) {
                const sA = parseInt(String(scoresA[i] || 0), 10) || 0;
                const sB = parseInt(String(scoresB[i] || 0), 10) || 0;
                if (sB !== sA) return sB - sA;
              }
            }

            // 3. Compare detailed scores target by target backwards (FITAV countback rule)
            const parseDetailed = (rawDetailed: any) => {
              if (!rawDetailed) return null;
              if (Array.isArray(rawDetailed)) return rawDetailed;
              if (typeof rawDetailed === 'string') {
                try { return JSON.parse(rawDetailed); } catch (_e) { return null; }
              }
              return null;
            };
            const dA = parseDetailed(compA.detailedscores);
            const dB = parseDetailed(compB.detailedscores);
            if (Array.isArray(dA) && Array.isArray(dB) && dA.length > 0 && dB.length > 0) {
              const maxS = Math.max(dA.length, dB.length);
              for (let sIdx = maxS - 1; sIdx >= 0; sIdx--) {
                const seriesA = dA[sIdx] || [];
                const seriesB = dB[sIdx] || [];
                const maxT = Math.max(seriesA.length, seriesB.length, 25);
                for (let tIdx = maxT - 1; tIdx >= 0; tIdx--) {
                  const hitA = seriesA[tIdx] === true;
                  const hitB = seriesB[tIdx] === true;
                  if (hitA !== hitB) {
                    return hitA ? -1 : 1;
                  }
                }
              }
            }
          }

          // 4. Surname / Name alphabetical
          return `${a.surname || ''} ${a.name || ''}`.localeCompare(`${b.surname || ''} ${b.name || ''}`);
        };

        activeShooters.sort(compareShootersForTrial);
        
        const selectedShooters: any[] = [];
        let epCount = 0;

        for (const shooter of activeShooters) {
          if (selectedShooters.length >= topN) break;

          const comp = shooter.trialComps ? shooter.trialComps[trialKey] : null;
          const cat = comp?.category_at_time || comp?.category || shooter.category;
          const isEP = isEccellenzaOrPrima(cat);
          if (isEP) {
            if (epCount < maxEP) {
              selectedShooters.push(shooter);
              epCount++;
            }
          } else {
            selectedShooters.push(shooter);
          }
        }

        const sumOfScores = selectedShooters.reduce((acc, s) => acc + s.trialScores[trialKey]!, 0);

        if (selectedShooters.length < topN) return null;

        return {
          score: sumOfScores,
          shooters: selectedShooters.map(s => {
            const comp = s.trialComps ? s.trialComps[trialKey] : null;
            return {
              id: s.shooterId,
              name: s.name,
              surname: s.surname,
              score: s.trialScores[trialKey],
              category: comp?.category_at_time || comp?.category || s.classificationValue,
              qualification: comp?.qualification_at_time || comp?.qualification || s.qualification,
              mode: s.classificationMode
            };
          })
        };
      };

      societyTrials[soc].trial1 = calculateSocietyTrial('trial1');
      societyTrials[soc].trial2 = calculateSocietyTrial('trial2');
      societyTrials[soc].trial3 = calculateSocietyTrial('trial3');
      societyTrials[soc].trial4 = calculateSocietyTrial('trial4');
    });

    const maxSocietyScores = { trial1: 0, trial2: 0, trial3: 0, trial4: 0 };
    uniqueSocieties.forEach((soc) => {
      ['trial1', 'trial2', 'trial3', 'trial4'].forEach((tKey) => {
        const sTrial = societyTrials[soc][tKey];
        if (sTrial && sTrial.score > maxSocietyScores[tKey as 'trial1' | 'trial2' | 'trial3' | 'trial4']) {
          maxSocietyScores[tKey as 'trial1' | 'trial2' | 'trial3' | 'trial4'] = sTrial.score;
        }
      });
    });

    const societyPenalties = uniqueSocieties.map((soc) => {
      const st = societyTrials[soc];
      const getSocPenalty = (trialKey: 'trial1' | 'trial2' | 'trial3' | 'trial4') => {
        const run = st[trialKey];
        if (!run) return null;
        return Math.max(0, maxSocietyScores[trialKey] - run.score);
      };

      const p1 = getSocPenalty('trial1');
      const p2 = getSocPenalty('trial2');
      const p3 = getSocPenalty('trial3');
      const p4 = getSocPenalty('trial4');

      const pList = [p1, p2, p3, p4].filter((p): p is number => p !== null);
      const participatedCount = pList.length;
      
      const configuredTrialsCount = [rc.trial1_event_id, rc.trial2_event_id, rc.trial3_event_id, rc.trial4_event_id].filter(Boolean).length;
      let requiredTrials = rc.min_trials && rc.min_trials > 0 ? rc.min_trials : 
                           (configuredTrialsCount === 1 ? 1 : (rc.season === 'Invernale' ? 2 : 3));
      const isClassified = participatedCount >= requiredTrials;

      let totalPenalties = 0;
      let discardedTrialIdx: number | null = null;

      if (isClassified) {
        if (participatedCount > requiredTrials && requiredTrials > 0) {
          const maxP = Math.max(...pList);
          totalPenalties = pList.reduce((acc, p) => acc + p, 0) - maxP;
          if (p1 === maxP) discardedTrialIdx = 1;
          else if (p2 === maxP) discardedTrialIdx = 2;
          else if (p3 === maxP) discardedTrialIdx = 3;
          else if (p4 === maxP) discardedTrialIdx = 4;
        } else {
          totalPenalties = pList.reduce((acc, p) => acc + p, 0);
        }
      } else {
        totalPenalties = pList.reduce((acc, p) => acc + p, 0);
      }

      const totalScoreSum = [st.trial1, st.trial2, st.trial3, st.trial4]
        .filter((t): t is { score: number, shooters: any[] } => t !== null)
        .reduce((acc, t) => acc + t.score, 0);

      return {
        societyName: soc,
        trialScores: {
          trial1: st.trial1 ? st.trial1.score : null,
          trial2: st.trial2 ? st.trial2.score : null,
          trial3: st.trial3 ? st.trial3.score : null,
          trial4: st.trial4 ? st.trial4.score : null
        },
        trialDetails: {
          trial1: st.trial1 ? st.trial1.shooters : [],
          trial2: st.trial2 ? st.trial2.shooters : [],
          trial3: st.trial3 ? st.trial3.shooters : [],
          trial4: st.trial4 ? st.trial4.shooters : []
        },
        trialPenalties: {
          trial1: p1,
          trial2: p2,
          trial3: p3,
          trial4: p4
        },
        participatedCount,
        totalPenalties,
        discardedTrialIdx,
        isClassified,
        totalScoreSum,
        position: undefined as number | undefined
      };
    });

    const classifiedSocieties = societyPenalties.filter(sp => sp.participatedCount >= 1);
    classifiedSocieties.sort((a, b) => {
      // 1. Sort by qualification status first (classified societies with >= 3 trials at the top)
      if (a.isClassified !== b.isClassified) {
        return a.isClassified ? -1 : 1;
      }
      // 2. If neither is classified, sort by how many trials they completed (descending)
      if (!a.isClassified && !b.isClassified) {
        if (a.participatedCount !== b.participatedCount) {
          return b.participatedCount - a.participatedCount;
        }
      }
      // 3. Sort by total penalties (ascending)
      if (a.totalPenalties !== b.totalPenalties) {
        return a.totalPenalties - b.totalPenalties;
      }
      // 4. Sort by total score sum (descending)
      if (a.totalScoreSum !== b.totalScoreSum) {
        return b.totalScoreSum - a.totalScoreSum;
      }
      // 5. Tie-breaker: trials completed (descending)
      return b.participatedCount - a.participatedCount;
    });
    classifiedSocieties.forEach((sp, idx) => {
      sp.position = idx + 1;
    });

    res.json({
      championship: rc,
      scoreMaxes: {
        category: maxScoresCategory,
        qualification: maxScoresQualification,
        society: maxSocietyScores
      },
      shooters: shooterPenalties,
      groupedRankings,
      societies: societyPenalties,
      classifiedSocieties
    });
  } catch (err: any) {
    console.error('Error in RC ranking:', err);
    res.status(500).json({ error: err.message });
  }
});

// Cartridge Types Routes
app.get('/api/cartridge-types', authenticateToken, async (_req: any, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT ct.*, u.name as creator_name, u.surname as creator_surname 
      FROM cartridge_types ct
      LEFT JOIN users u ON ct.created_by = u.id
      ORDER BY ct.producer, ct.model
    `);
    const types = rows.map((row: any) => ({
      id: row.id,
      producer: row.producer,
      model: row.model,
      leadNumber: row.leadnumber,
      grams: row.grams,
      imageUrl: row.imageurl,
      createdBy: row.created_by,
      createdByName: row.creator_name,
      createdBySurname: row.creator_surname
    }));
    res.json(types);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/cartridge-types', authenticateToken, async (req: any, res) => {
  const t = req.body;
  const producerTrim = String(t?.producer || '').trim();
  const modelTrim = String(t?.model || '').trim();
  const leadNorm = normalizeLeadNumber(t?.leadNumber);
  const gramsNum = t?.grams !== undefined && t?.grams !== null && t?.grams !== '' ? Number(t.grams) : null;

  if (!producerTrim || !modelTrim || !leadNorm) {
    return res.status(400).json({ error: 'Produttore, modello e piombo sono obbligatori.' });
  }

  try {
    const prodCompact = compactCartridgeText(producerTrim);
    const modelCompact = compactCartridgeText(modelTrim);
    const gramsVal = gramsNum !== null && Number.isFinite(gramsNum) && gramsNum > 0 ? gramsNum : null;

    // Check normalized duplicate across all existing types (excluding self on update)
    const { rows: allTypes } = await pool.query(
      'SELECT id, producer, model, leadnumber, grams FROM cartridge_types'
    );
    const normalizedDup = allTypes.find((row: any) => {
      if (t.id && row.id === t.id) return false;
      const rGrams = row.grams !== null && row.grams !== undefined && Number(row.grams) > 0 ? Number(row.grams) : null;
      return (
        compactCartridgeText(row.producer) === prodCompact &&
        compactCartridgeText(row.model) === modelCompact &&
        normalizeLeadNumber(row.leadnumber) === leadNorm &&
        rGrams === gramsVal
      );
    });

    // Check if it's an update
    const { rows: existing } = await pool.query("SELECT created_by FROM cartridge_types WHERE id = $1", [t.id]);
    
    if (existing.length > 0) {
      // Update: Admin or Creator only
      if (req.user.role !== 'admin' && existing[0].created_by !== req.user.id) {
        return res.status(403).json({ error: 'Non autorizzato a modificare questo tipo di cartuccia' });
      }
      if (normalizedDup) {
        return res.status(409).json({
          error: `Esiste già una cartuccia identica: ${normalizedDup.producer} ${normalizedDup.model} (Pb ${normalizeLeadNumber(normalizedDup.leadnumber)}${normalizedDup.grams ? `, ${normalizedDup.grams}g` : ''}).`,
          duplicateId: normalizedDup.id,
        });
      }
      
      await pool.query(
        `UPDATE cartridge_types SET 
         producer = $1,
         model = $2,
         leadnumber = $3,
         grams = $4,
         imageurl = $5
         WHERE id = $6`,
        [producerTrim, modelTrim, leadNorm, gramsVal, t.imageUrl || null, t.id]
      );
    } else {
      if (normalizedDup) {
        return res.status(409).json({
          error: `Questo tipo di cartuccia esiste già: ${normalizedDup.producer} ${normalizedDup.model} (Pb ${normalizeLeadNumber(normalizedDup.leadnumber)}${normalizedDup.grams ? `, ${normalizedDup.grams}g` : ''}).`,
          duplicateId: normalizedDup.id,
        });
      }

      await pool.query(
        `INSERT INTO cartridge_types (id, producer, model, leadnumber, grams, imageurl, created_by) 
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO UPDATE SET 
         producer = EXCLUDED.producer, model = EXCLUDED.model, leadnumber = EXCLUDED.leadnumber, 
         grams = EXCLUDED.grams, imageurl = EXCLUDED.imageurl`,
        [t.id, producerTrim, modelTrim, leadNorm, gramsVal, t.imageUrl || null, req.user.id]
      );
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/cartridge-types/:id', authenticateToken, async (req: any, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Solo l\'amministratore può eliminare i tipi di cartucce' });
  }
  try {
    await pool.query("DELETE FROM cartridge_types WHERE id=$1", [req.params.id]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Cartridges Routes
app.get('/api/cartridges', authenticateToken, async (req: any, res) => {
  try {
    const { rows } = await pool.query("SELECT * FROM cartridges WHERE user_id = $1", [req.user.id]);
    const carts = rows.map((row: any) => ({
      id: row.id,
      purchaseDate: row.purchasedate,
      producer: row.producer,
      model: row.model,
      leadNumber: row.leadnumber,
      grams: row.grams,
      quantity: row.quantity,
      initialQuantity: row.initialquantity,
      cost: row.cost,
      armory: row.armory,
      imageUrl: row.imageurl,
      typeId: row.type_id
    }));
    res.json(carts);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/cartridges', authenticateToken, async (req: any, res) => {
  const c = req.body;
  try {
    await pool.query(
      `INSERT INTO cartridges (id, user_id, purchasedate, producer, model, leadnumber, grams, quantity, initialquantity, cost, armory, imageurl, type_id) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       ON CONFLICT (id) DO UPDATE SET 
       purchasedate = EXCLUDED.purchasedate, producer = EXCLUDED.producer, model = EXCLUDED.model, 
       leadnumber = EXCLUDED.leadnumber, grams = EXCLUDED.grams, quantity = EXCLUDED.quantity, 
       initialquantity = EXCLUDED.initialquantity, cost = EXCLUDED.cost, armory = EXCLUDED.armory, 
       imageurl = EXCLUDED.imageurl, type_id = EXCLUDED.type_id
       WHERE cartridges.user_id = $2`,
      [c.id, req.user.id, c.purchaseDate, c.producer, c.model, c.leadNumber, c.grams, c.quantity, c.initialQuantity, c.cost, c.armory || null, c.imageUrl || null, c.typeId || null]
    );
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/cartridges/bulk', authenticateToken, async (req: any, res) => {
  const cartridges = req.body;
  if (!Array.isArray(cartridges)) {
    return res.status(400).json({ error: 'Body must be an array of cartridges' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const c of cartridges) {
      await client.query(
        `INSERT INTO cartridges (id, user_id, purchasedate, producer, model, leadnumber, grams, quantity, initialquantity, cost, armory, imageurl, type_id) 
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT (id) DO UPDATE SET 
         purchasedate = EXCLUDED.purchasedate,
         producer = EXCLUDED.producer,
         model = EXCLUDED.model,
         leadnumber = EXCLUDED.leadnumber,
         grams = EXCLUDED.grams,
         quantity = EXCLUDED.quantity,
         initialquantity = EXCLUDED.initialquantity,
         cost = EXCLUDED.cost,
         armory = EXCLUDED.armory,
         imageurl = EXCLUDED.imageurl,
         type_id = EXCLUDED.type_id
         WHERE cartridges.user_id = $2`,
        [c.id, req.user.id, c.purchaseDate, c.producer, c.model, c.leadNumber, c.grams, c.quantity, c.initialQuantity, c.cost, c.armory || null, c.imageUrl || null, c.typeId || null]
      );
    }
    await client.query('COMMIT');
    res.json({ success: true });
  } catch (err: any) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

app.put('/api/cartridges/:id', authenticateToken, async (req: any, res) => {
  const c = req.body;
  try {
    await pool.query(
      `UPDATE cartridges SET purchasedate=$1, producer=$2, model=$3, leadnumber=$4, grams=$5, quantity=$6, initialquantity=$7, cost=$8, armory=$9, imageurl=$10, type_id=$11 WHERE id=$12 AND user_id=$13`,
      [c.purchaseDate, c.producer, c.model, c.leadNumber, c.grams, c.quantity, c.initialQuantity, c.cost, c.armory || null, c.imageUrl || null, c.typeId || null, req.params.id, req.user.id]
    );
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/cartridges/:id', authenticateToken, async (req: any, res) => {
  console.log(`DELETE cartridge request: id=${req.params.id}, user_id=${req.user.id}`);
  try {
    const result = await pool.query("DELETE FROM cartridges WHERE id=$1 AND user_id=$2", [req.params.id, req.user.id]);
    console.log(`DELETE cartridge result: rowCount=${result.rowCount}`);
    res.json({ success: true, rowCount: result.rowCount });
  } catch (err: any) {
    console.error('DELETE cartridge error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/parse-pdf', authenticateToken, requireAdminOrSociety, async (req: any, res) => {
  const { pdfBase64, numSeries } = req.body;
  if (!pdfBase64) {
    return res.status(400).json({ error: "Dati PDF base64 mancanti" });
  }

  try {
    const response = await callGeminiWithRetry(async (ai) => {
      const pdfPart = {
        inlineData: {
          mimeType: "application/pdf",
          data: pdfBase64,
        }
      };

      const textPart = {
        text: `Sei un sistema esperto deputato all'estrazione di dati strutturati da report PDF generati dal software gestionale Gestgare per gare FITAV (Federazione Italiana Tiro a Volo).
Il PDF rappresenta la classifica di una gara. Analizza attentamente tutta la classifica (comprese eventuali righe divise, testi concatenati, ecc.) ed estrai le informazioni per ciascun tiratore.

Regole fondamentali di estrazione:
1. ORDINE: Estrai i tiratori mantenendo rigorosamente l'ordine del PDF. Inserisci il campo 'rank' corrispondente alla posizione numerica nella classifica del PDF.
2. Per ciascun tiratore inserisci un record separato.
3. Identifica la stringa col nome del tiratore e codice:
   La struttura tipica è: COGNOME NOME<br>CODICETIRATORE (es. "IESCE MARIO<br>IMM80LT02" o "IESCE MARIO IMM80LT02").
   - Il Cognome (surname) deve essere ricavato in formato con prima lettera maiuscola, es. "Iesce".
   - Il Nome (name) deve essere ricavato in formato con prima lettera maiuscola, es. "Mario".
   - Il Codice Tiratore (shooterCode) è la stringa alfanumerica di 9 caratteri dopo il tag <br> o spazio, ad esempio "IMM80LT02".
4. Identifica la Categoria, Qualifica e Preferenza Classifica:
   - Formato tipico: un numero e un eventuale codice (come "1<br>" o "2<br>SE").
   - Se c'è solo un numero seguito da <br> o nulla (es. "1<br>"), significa che gareggia per Categoria "1*". Quindi imposta 'category' = '1*', 'qualification' = '', e 'rankingPreference' = 'categoria'.
   - Se c'è un numero seguito dal codice qualifica (es. "2<br>SE"), significa che la categoria è "2*", la qualifica è "SE", e gareggia per Qualifica. Quindi imposta 'category' = '2*', 'qualification' = 'Senior' (o la decodifica opportuna), e 'rankingPreference' = 'qualifica'.
   - Decodifica i codici delle qualifiche in italiano:
     - 'SE' o 'SEN' o 'SR' -> 'Senior'
     - 'MA' o 'MAS' -> 'Master'
     - 'VE' o 'VET' -> 'Veterani'
     - 'JU' o 'JUN' -> 'Junior'
     - 'LA' o 'LAD' -> 'Lady'
     - 'SG' -> 'Settore Giovanile'
     - 'PT' o 'PR' o 'PA' -> 'Paralimpici'
   - Se trovi altre diciture o codici, decodificali opportunamente (es. "Ecc" o "E" -> "E", "Cacc" -> "Cacciatore").
5. Serie e punteggi:
   - Trova i punteggi delle serie. Solitamente indicati sotto le colonne "S.1", "S.2", "S.3"... o come sequenza di numeri di serie per tiratore.
   - Restituisci sotto forma di array di interi chiamato "scores". L'array deve avere lunghezza esattamente pari a ${numSeries || 4} serie. Adatta i valori di conseguenza o riempi con 0 se mancanti.
6. Spareggio / Shoot-off:
   - Se presente il punteggio dello spareggio (shoot-off / spareggio / barrage) o indicazioni di barrage, impostalo in "shootOff" come intero, altrimenti impostalo a null.
7. Premi (awarded):
   - Nella colonna "Pos" (Posizione), se accanto al numero c'è una "P" (es.  "1P"), significa che il tiratore è andato a premio. Imposta "awarded" a true. Altrimenti false.
8. Società (society):
   - Se presente la società sportiva di appartenenza, estraila in "society" (es. "A.S.D. T.A.V. ...").
   
RISPETTA TASSATIVAMENTE lo schema JSON specificato per l'output. Non aggiungere spiegazioni o testo, fornisci solo l'array JSON valido.`
      };

      return await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: [textPart, pdfPart],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                rank: { type: Type.INTEGER, description: "The rank/position in the PDF, used to maintain order." },
                surname: { type: Type.STRING },
                name: { type: Type.STRING },
                shooterCode: { type: Type.STRING },
                society: { type: Type.STRING, description: "Name of the shooting club/society if available" },
                category: { type: Type.STRING },
                qualification: { type: Type.STRING, description: "Normalized qualification like 'Senior', 'Master', 'Lady' or empty string if none." },
                scores: {
                  type: Type.ARRAY,
                  items: { type: Type.INTEGER }
                },
                shootOff: { type: Type.INTEGER, description: "Shoot-off score if present, otherwise null." },
                awarded: { type: Type.BOOLEAN, description: "True if position has 'P' (e.g., 1P), false otherwise." },
                rankingPreference: { type: Type.STRING, description: "Must be 'categoria' or 'qualifica'" },
              },
              required: ["rank", "surname", "name", "shooterCode", "category", "rankingPreference", "scores", "awarded"]
            }
          }
        }
      });
    });

    const parsedText = response.text || "[]";
    const parsedData = JSON.parse(parsedText);
    res.json(parsedData);
  } catch (err: any) {
    console.error('PDF parsing error:', err);
    res.status(500).json({ error: `Errore durante l'elaborazione del PDF con Gemini: ${err.message}` });
  }
});

app.post('/api/import', authenticateToken, async (req: any, res) => {
  const { competitions, cartridges, cartridgeTypes } = req.body;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    if (cartridgeTypes && Array.isArray(cartridgeTypes)) {
      for (const t of cartridgeTypes) {
        const ownerId = (req.user.role === 'admin' && t.createdBy) ? t.createdBy : req.user.id;
        await client.query(
          `INSERT INTO cartridge_types (id, producer, model, leadnumber, grams, imageurl, created_by) 
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (id) DO UPDATE SET 
           producer=$2, model=$3, leadnumber=$4, grams=$5, imageurl=$6
           WHERE cartridge_types.created_by = $7`,
          [t.id, t.producer, t.model, t.leadNumber, t.grams, t.imageUrl || null, ownerId]
        );
      }
    }

    if (competitions && Array.isArray(competitions)) {
      for (const c of competitions) {
        const userId = (req.user.role === 'admin' && c.userId) ? c.userId : req.user.id;
        await client.query(
          `INSERT INTO competitions (id, user_id, name, date, enddate, location, discipline, level, totalscore, totaltargets, averageperseries, position, cost, win, notes, weather, scores, detailedscores, seriesimages, usedcartridges, chokes, team_name, team_id, series_fields) 
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24)
           ON CONFLICT (id) DO UPDATE SET 
           name=$3, date=$4, enddate=$5, location=$6, discipline=$7, level=$8, totalscore=$9, totaltargets=$10, averageperseries=$11, position=$12, cost=$13, win=$14, notes=$15, weather=$16, scores=$17, detailedscores=$18, seriesimages=$19, usedcartridges=$20, chokes=$21, team_name=$22, team_id=$23, series_fields=$24
           WHERE competitions.user_id = $2`,
          [
            c.id, userId, c.name, c.date, c.endDate || null, c.location, normalizeDisciplineBackend(c.discipline), c.level, 
            c.totalScore, c.totalTargets, c.averagePerSeries, c.position || null, c.cost || 0, c.win || 0, c.notes || null,
            c.weather ? JSON.stringify(c.weather) : null,
            JSON.stringify(c.scores),
            c.detailedScores ? JSON.stringify(c.detailedScores) : null,
            c.seriesImages ? JSON.stringify(c.seriesImages) : null,
            c.usedCartridges ? JSON.stringify(c.usedCartridges) : null,
            c.chokes ? JSON.stringify(c.chokes) : null,
            c.teamName || null,
            c.teamId || null,
            c.seriesFields ? JSON.stringify(c.seriesFields) : null
          ]
        );
      }
    }
    
    if (cartridges && Array.isArray(cartridges)) {
      for (const c of cartridges) {
        const userId = (req.user.role === 'admin' && c.userId) ? c.userId : req.user.id;
        await client.query(
          `INSERT INTO cartridges (id, user_id, purchasedate, producer, model, leadnumber, grams, quantity, initialquantity, cost, armory, imageurl, type_id) 
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
           ON CONFLICT (id) DO UPDATE SET 
           purchasedate=$3, producer=$4, model=$5, leadnumber=$6, grams=$7, quantity=$8, initialquantity=$9, cost=$10, armory=$11, imageurl=$12, type_id=$13
           WHERE cartridges.user_id = $2`,
          [c.id, userId, c.purchaseDate, c.producer, c.model, c.leadNumber, c.grams, c.quantity, c.initialQuantity, c.cost, c.armory || null, c.imageUrl || null, c.typeId || null]
        );
      }
    }
    
    await client.query('COMMIT');
    res.json({ success: true });
  } catch (err: any) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// Settings endpoints
app.get('/api/settings', async (_req, res) => {
  try {
    const { rows } = await pool.query("SELECT key, value FROM app_settings");
    const settings = rows.reduce((acc, row) => {
      acc[row.key] = row.value;
      return acc;
    }, {} as any);
    res.json(settings);
  } catch (err) {
    console.error('Error fetching settings:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/admin/settings/unlock', authenticateToken, requireAdmin, settingsUnlockLimiter, async (req: any, res: any) => {
  const { password } = req.body;
  if (!password || typeof password !== 'string') {
    return res.status(400).json({ error: 'Password richiesta.' });
  }
  try {
    const configuredPasscode = process.env.SETTINGS_PASSCODE;
    if (configuredPasscode) {
      const providedHash = crypto.createHash('sha256').update(password).digest();
      const expectedHash = crypto.createHash('sha256').update(configuredPasscode).digest();
      if (!crypto.timingSafeEqual(providedHash, expectedHash)) {
        return res.status(401).json({ error: 'Passcode errato.' });
      }
      return res.json({ unlocked: true });
    }
    const { rows } = await pool.query('SELECT password FROM users WHERE id = $1', [req.user.id]);
    if (rows.length === 0 || !bcrypt.compareSync(password, rows[0].password)) {
      return res.status(401).json({ error: 'Password amministratore errata.' });
    }
    res.json({ unlocked: true });
  } catch (err) {
    console.error('Error unlocking settings:', err);
    res.status(500).json({ error: 'Errore interno' });
  }
});

app.post('/api/admin/settings', authenticateToken, requireAdmin, async (req, res) => {
  const { key, value } = req.body;
  if (!key || typeof key !== 'string' || !/^[a-z0-9_]{1,64}$/i.test(key) || value === undefined) {
    return res.status(400).json({ error: 'Key and value are required' });
  }
  try {
    await pool.query(
      "INSERT INTO app_settings (key, value, updated_at) VALUES ($1, $2, CURRENT_TIMESTAMP) ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = CURRENT_TIMESTAMP",
      [key, JSON.stringify(value)]
    );

    if (key === 'section_releases' && value && typeof value === 'object' && value.gare_risultati) {
      const gr = value.gare_risultati;
      const toLegacy = (rule: any) => ({
        enabled: Boolean(gr.globalEnabled !== false && rule?.enabled),
        accessType: rule?.mode === 'specific' ? 'specific' : 'all',
        allowedSocieties: Array.isArray(rule?.allowedSocieties) ? rule.allowedSocieties : [],
        allowedUserIds: Array.isArray(rule?.allowedUserIds) ? rule.allowedUserIds : [],
      });
      const legacyResultsAccess = {
        tiratori: toLegacy(gr.tiratori),
        societa: toLegacy(gr.societa),
      };
      await pool.query(
        "INSERT INTO app_settings (key, value, updated_at) VALUES ('event_results_access', $1, CURRENT_TIMESTAMP) ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = CURRENT_TIMESTAMP",
        [JSON.stringify(legacyResultsAccess)]
      );
    }

    res.json({ success: true });
  } catch (err) {
    console.error('Error updating settings:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Final catch-all for API routes to ensure they always return JSON
app.all('/api/*all', (req, res) => {
  res.status(404).json({ 
    error: `API route not found: ${req.method} ${req.url}`,
    path: req.url,
    method: req.method
  });
});

async function setupVite(app: any) {
  const isProd = process.env.NODE_ENV === "production";
  const buildPath = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true, hmr: false, ws: false },
        appType: "spa",
      });
      // HMR is disabled in this environment; serve a clean no-WebSocket @vite/client shim
      // preserving style/HMR-context exports so the browser never logs failed WebSocket errors.
      app.get('/@vite/client', (_req: any, res: any) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(`import "/node_modules/vite/dist/client/env.mjs";
const sheetsMap = new Map();
let lastInsertedStyle;
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return \`\${pathname}?\${queryToInject}\${search ? '&' + search.slice(1) : ''}\${hash || ''}\`;
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
      app.use(vite.middlewares);
      console.log('Vite middleware initialized');
    } catch (e) {
      console.error('Vite initialization failed, falling back to static serving', e);
      if (fs.existsSync(buildPath)) {
        serveStatic(app);
      } else {
        app.get('*all', (_req: any, res: any) => {
          res.status(500).send('Vite failed to start and no build found. Please check server logs.');
        });
      }
    }
  } else {
    if (fs.existsSync(buildPath)) {
      console.log('Serving static files from build directory');
      serveStatic(app);
    } else {
      console.error('Production mode enabled but build directory not found');
      app.get('*all', (_req: any, res: any) => {
        res.status(500).send('Production build not found. Run npm run build.');
      });
    }
  }
}

function serveStatic(app: any) {
  const buildPath = path.resolve(process.cwd(), 'dist');
  app.use('/assets', express.static(path.join(buildPath, 'assets'), {
    maxAge: '1y',
    immutable: true
  }));
  app.use(express.static(buildPath, {
    setHeaders: (res: any, filePath: string) => {
      if (filePath.endsWith('index.html') || filePath.endsWith('sw.js') || filePath.endsWith('sw-push.js') || filePath.endsWith('registerSW.js') || filePath.endsWith('manifest.webmanifest')) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=86400');
      }
    }
  }));
  app.use((_req: any, res: any) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.resolve(buildPath, 'index.html'));
  });
}

const legacyPreloadedMigrationState = {
  running: false,
  done: false,
  scanned: 0,
  total: 0,
  migrated: 0,
};

const runBcryptWorkerChunk = (items: Array<{ id: number; shooter_code: string; password: string }>): Promise<number[]> => {
  if (items.length === 0) return Promise.resolve([]);
  const workerScript = `
    import { parentPort, workerData } from 'node:worker_threads';
    import bcrypt from 'bcryptjs';
    const matchedIds = [];
    for (const u of workerData.items) {
      const rawCode = String(u.shooter_code || '').trim();
      if (!rawCode) continue;
      const upperCode = rawCode.toUpperCase();
      const lowerCode = rawCode.toLowerCase();
      let matches = bcrypt.compareSync(upperCode, u.password);
      if (!matches && rawCode !== upperCode) {
        matches = bcrypt.compareSync(rawCode, u.password);
      }
      if (!matches && lowerCode !== upperCode && lowerCode !== rawCode) {
        matches = bcrypt.compareSync(lowerCode, u.password);
      }
      if (matches) matchedIds.push(Number(u.id));
    }
    parentPort.postMessage(matchedIds);
  `;
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerScript, {
      eval: true,
      workerData: { items },
    });
    worker.once('message', (ids: number[]) => resolve(Array.isArray(ids) ? ids : []));
    worker.once('error', (err) => reject(err));
    worker.once('exit', (code) => {
      if (code !== 0) reject(new Error(`Worker stopped with exit code ${code}`));
    });
  });
};

const startLegacyShooterCodeMigration = async () => {
  if (legacyPreloadedMigrationState.running) return;
  const markerKey = 'legacy_shooter_code_preloaded_v2';
  legacyPreloadedMigrationState.running = true;
  try {
    const { rows: markerRows } = await pool.query(
      "SELECT value FROM app_settings WHERE key = $1 LIMIT 1",
      [markerKey]
    );
    let saved: any = null;
    if (markerRows.length > 0 && markerRows[0]?.value) {
      try {
        saved = typeof markerRows[0].value === 'string' ? JSON.parse(markerRows[0].value) : markerRows[0].value;
      } catch {
        saved = null;
      }
    }
    if (saved?.done) {
      legacyPreloadedMigrationState.done = true;
      legacyPreloadedMigrationState.scanned = Number(saved.scanned || 0);
      legacyPreloadedMigrationState.total = Number(saved.total || saved.scanned || 0);
      legacyPreloadedMigrationState.migrated = Number(saved.migrated || 0);
      return;
    }

    let lastId = Number(saved?.lastId || 0);
    let scanned = Number(saved?.scanned || 0);
    let migrated = Number(saved?.migrated || 0);

    const { rows: remCountRows } = await pool.query(
      `SELECT COUNT(*)::int AS cnt
       FROM users
       WHERE role = 'user'
         AND status = 'active'
         AND shooter_code IS NOT NULL
         AND TRIM(shooter_code) != ''
         AND password LIKE '$2%'
         AND id > $1`,
      [lastId]
    );
    const total = scanned + Number(remCountRows[0]?.cnt || 0);
    legacyPreloadedMigrationState.scanned = scanned;
    legacyPreloadedMigrationState.total = total;
    legacyPreloadedMigrationState.migrated = migrated;

    const CHUNK_SIZE = 60;
    while (true) {
      const { rows: batch } = await pool.query(
        `SELECT id, shooter_code, password
         FROM users
         WHERE role = 'user'
           AND status = 'active'
           AND shooter_code IS NOT NULL
           AND TRIM(shooter_code) != ''
           AND password LIKE '$2%'
           AND id > $1
         ORDER BY id ASC
         LIMIT $2`,
        [lastId, CHUNK_SIZE]
      );
      if (batch.length === 0) break;

      const mid = Math.ceil(batch.length / 2);
      const [idsA, idsB] = await Promise.all([
        runBcryptWorkerChunk(batch.slice(0, mid)),
        runBcryptWorkerChunk(batch.slice(mid)),
      ]);
      const matchedIds = [...idsA, ...idsB];
      if (matchedIds.length > 0) {
        await pool.query(
          `UPDATE users SET status = 'preloaded' WHERE id = ANY($1) AND role = 'user' AND status = 'active'`,
          [matchedIds]
        );
        migrated += matchedIds.length;
      }

      lastId = Number(batch[batch.length - 1].id);
      scanned += batch.length;
      legacyPreloadedMigrationState.scanned = scanned;
      legacyPreloadedMigrationState.migrated = migrated;

      await pool.query(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES ($1, $2, CURRENT_TIMESTAMP)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP`,
        [
          markerKey,
          JSON.stringify({
            done: false,
            lastId,
            scanned,
            total,
            migrated,
            at: new Date().toISOString(),
          }),
        ]
      );
    }

    legacyPreloadedMigrationState.done = true;
    await pool.query(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ($1, $2, CURRENT_TIMESTAMP)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP`,
      [
        markerKey,
        JSON.stringify({
          done: true,
          lastId,
          scanned,
          total,
          migrated,
          at: new Date().toISOString(),
        }),
      ]
    );
    console.log(`✅ Legacy shooter-code password migration completed: ${migrated}/${scanned} moved to preloaded.`);
  } catch (migErr: any) {
    console.error('Legacy shooter-code migration warning:', migErr?.message || migErr);
  } finally {
    legacyPreloadedMigrationState.running = false;
  }
};

async function startApp() {
  try {
    // Bind port 3000 immediately so container ingress and health checks respond instantly
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`🚀 Server running on http://0.0.0.0:${PORT}`);
    });

    // Setup Vite middleware / static serving
    await setupVite(app);

    // Safe fallback error handler (never expose stack traces to clients)
    app.use((err: any, _req: any, res: any, _next: any) => {
      console.error('Unhandled request error:', err?.message || err);
      if (res.headersSent) return;
      const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
      res.status(status).json({ error: status === 413 ? 'Payload troppo grande' : 'Errore interno del server' });
    });

    // Initialize DB asynchronously in background so startup is non-blocking
    if (process.env.DATABASE_URL) {
      initDB().then(() => {
        if (!isDatabaseReady) return;
        console.log('✅ Database schema verified & ready');

        // Resumable non-blocking worker migration for legacy shooter-code password accounts
        setTimeout(() => {
          startLegacyShooterCodeMigration();
        }, 1500);

        // Catch-up check: ensure a weekly FITAV sync report exists for the most recent Monday 08:00 Europe/Rome
        setTimeout(async () => {
          try {
            await ensureWeeklyFitavSyncForCurrentWeek();
          } catch (err: any) {
            console.error('FITAV startup catch-up check warning:', err?.message || err);
          }
        }, 30000);
      }).catch((err) => {
        console.error('⚠️ Database init background warning:', err);
      });
    } else {
      console.warn('⚠️ DATABASE_URL is not configured; skipping database initialization and background cron jobs.');
    }

  } catch (error: any) {
    console.error('CRITICAL ERROR DURING STARTUP:', error);
  }
}

startApp();

