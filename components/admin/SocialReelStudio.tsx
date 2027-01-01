import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { handleBackdropMouseDown, handleBackdropClick } from '../../lib/modalBackdrop';
import {
  Download,
  Copy,
  Check,
  RotateCcw,
  Upload,
  Smartphone,
  Sparkles,
  Calendar,
  MapPin,
  TrendingUp,
  Package,
  Award,
  Layers,
  Eye,
  EyeOff,
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  Save,
  Plus,
  Trash2,
  FolderOpen,
  Wand2,
  Loader2,
  ArrowLeft,
  ArrowRight,
  FilePlus2,
  ImagePlus,
  CopyPlus,
  AlertCircle,
  X,
} from 'lucide-react';
import reelHookImg from '../../src/assets/images/reel_hook_shooter_1797849467336.jpg';
import reelCalendarImg from '../../src/assets/images/reel_calendar_range_1797849467778.jpg';
import reelFieldsImg from '../../src/assets/images/reel_fields_map_1797849465627.jpg';
import reelStatsImg from '../../src/assets/images/reel_stats_target_1797849466144.jpg';
import reelCartridgesImg from '../../src/assets/images/reel_cartridges_stock_1797849466256.jpg';
import reelCtaImg from '../../src/assets/images/reel_cta_podium_1797849468175.jpg';

export type ReelAudience = 'tiratori' | 'societa' | 'evento' | 'misto';
export type ReelLayout = 'hero' | 'top-card' | 'bottom-focus' | 'center-stat' | 'cta';
export type BuiltinAssetKey = 'hook' | 'calendar' | 'fields' | 'stats' | 'warehouse' | 'cta';

const BUILTIN_ASSETS: Record<BuiltinAssetKey, string> = {
  hook: reelHookImg,
  calendar: reelCalendarImg,
  fields: reelFieldsImg,
  stats: reelStatsImg,
  warehouse: reelCartridgesImg,
  cta: reelCtaImg,
};

export interface ReelSlide {
  id: string;
  fileName: string;
  shortLabel: string;
  durationSec: number;
  timeRange: string;
  eyebrow: string;
  headline: string;
  highlightLine: string;
  body: string;
  metricValue?: string;
  metricLabel?: string;
  ctaLabel?: string;
  layout: ReelLayout;
  builtinAssetKey?: BuiltinAssetKey;
  imageUrl: string;
  imagePrompt?: string;
  accentTone: 'orange' | 'amber';
  overlayStrength: number; // 0.35 - 0.85
}

interface SavedProjectSummary {
  id: string;
  title: string;
  audience: ReelAudience;
  slideCount: number;
  previewImageUrl: string;
  previewBuiltinKey?: BuiltinAssetKey | null;
  previewHeadline: string;
  createdAt: string;
  updatedAt: string;
}

interface SocialReelStudioProps {
  token: string;
  eventsCount?: number;
  societiesCount?: number;
  regionsCount?: number;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const CANVAS_W = 1080;
const CANVAS_H = 1920;

const AUDIENCE_LABELS: Record<ReelAudience, string> = {
  tiratori: 'Tiratori',
  societa: 'Società TAV',
  evento: 'Evento / Gara',
  misto: 'Misto',
};

const LAYOUT_LABELS: Record<ReelLayout, string> = {
  hero: 'Copertina (Hero)',
  'bottom-focus': 'Testo in basso',
  'top-card': 'Testo in alto',
  'center-stat': 'Titolo + Statistica',
  cta: 'Chiusura (CTA)',
};

const DEFAULT_CAPTION = `Sei tiratore? Da oggi non ti servono più appunti, chat sparse e fogli sparsi. 🎯

Con Clay Performance hai in tasca tutto quello che ti serve per vivere la stagione al meglio:
• Calendario gare sempre aggiornato per regione e disciplina
• Mappa dei campi TAV con info e navigazione diretta
• Storico gare, allenamenti e medie personali in un colpo d'occhio
• Gestione del magazzino cartucce e delle scorte

Provala subito dal link in bio e condividila con la tua squadra!

#tiroavolo #clayshooting #fossaolimpica #trap #compaksporting #sporting #skeet #tiratori #fitav #clayperformance`;

const DEFAULT_EDIT_GUIDE = `GUIDA RAPIDA REEL (15 secondi — formato 9:16)

1. Apri Instagram Reels, TikTok o CapCut e importa le slide PNG in ordine (da 01 in poi).
2. Imposta ogni immagine su 2,5 secondi.
3. Aggiungi un leggero movimento "Zoom lento / Ken Burns" su ogni foto per renderla dinamica.
4. Scegli una transizione pulita e veloce (Dissolvenza 0,2s o Taglio secco sul ritmo).
5. Aggiungi una base musicale energica in tendenza al 15–25% di volume.
6. Incolla la caption e gli hashtag già pronti e pubblica!`;

const AI_PRESETS: { label: string; audience: ReelAudience; slideCount: number; brief: string }[] = [
  {
    label: 'Promozione Società TAV',
    audience: 'societa',
    slideCount: 5,
    brief:
      'Crea un reel per convincere le società di tiro a volo italiane ad attivare la propria pagina su Clay Performance: visibilità nazionale del campo sulla mappa, pubblicazione calendario gare e classifiche live in pochi click, risparmio di tempo per la segreteria e contatto diretto con i tiratori.',
  },
  {
    label: 'Lancio Gara / Trofeo',
    audience: 'evento',
    slideCount: 5,
    brief:
      'Crea un reel energico per promuovere una gara o trofeo di tiro a volo del weekend: atmosfera in pedana, apertura iscrizioni, percorso e discipline (Fossa Olimpica e Compak), servizi del campo e invito finale ad iscriversi prima della chiusura posti.',
  },
  {
    label: 'Nuova Funzione Campi & Mappa',
    audience: 'misto',
    slideCount: 4,
    brief:
      'Presenta la nuova scheda campo interattiva con vista mappa e navigazione GPS diretta al TAV: orari di apertura, telefono, indirizzo e tutte le gare in programma su quel campo a portata di tap.',
  },
  {
    label: 'Stagione Tiratori',
    audience: 'tiratori',
    slideCount: 6,
    brief:
      'Crea un reel motivazionale per tiratori che vogliono preparare al meglio la nuova stagione: costanza in allenamento, analisi delle medie per disciplina, controllo lotti cartucce, scoperta nuovi campi e calendario gare sempre in tasca.',
  },
];

function formatMmSs(totalSec: number): string {
  const whole = Math.floor(totalSec);
  const tenths = Math.round((totalSec - whole) * 10);
  const mm = String(Math.floor(whole / 60)).padStart(2, '0');
  const ss = String(whole % 60).padStart(2, '0');
  return tenths > 0 ? `${mm}:${ss}.${tenths}` : `${mm}:${ss}`;
}

function recomputeTimingsAndFiles(list: ReelSlide[]): ReelSlide[] {
  let cursor = 0;
  return list.map((slide, idx) => {
    const start = formatMmSs(cursor);
    cursor += slide.durationSec || 2.5;
    const end = formatMmSs(cursor);
    const slug =
      (slide.shortLabel || `slide_${idx + 1}`)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 24) || `slide_${idx + 1}`;
    return {
      ...slide,
      timeRange: `${start} – ${end}`,
      fileName: `${String(idx + 1).padStart(2, '0')}_${slug}.png`,
    };
  });
}

function resolveSlideImage(slide?: { imageUrl?: string; builtinAssetKey?: BuiltinAssetKey | null } | null): string {
  if (!slide) return '';
  if (slide.imageUrl) return slide.imageUrl;
  if (slide.builtinAssetKey && BUILTIN_ASSETS[slide.builtinAssetKey]) {
    return BUILTIN_ASSETS[slide.builtinAssetKey];
  }
  return '';
}

function serializeSlidesForDb(list: ReelSlide[]): ReelSlide[] {
  return list.map((s) => ({
    ...s,
    imageUrl: s.builtinAssetKey ? '' : s.imageUrl,
  }));
}

function hydrateSlidesFromDb(list: ReelSlide[]): ReelSlide[] {
  return recomputeTimingsAndFiles(
    (list || []).map((s, idx) => ({
      ...s,
      id: s.id || `slide_${idx + 1}`,
      durationSec: Number.isFinite(Number(s.durationSec)) ? Number(s.durationSec) : 2.5,
      accentTone: s.accentTone === 'amber' ? 'amber' : 'orange',
      overlayStrength: Number.isFinite(Number(s.overlayStrength)) ? Number(s.overlayStrength) : 0.56,
      imageUrl: s.builtinAssetKey ? BUILTIN_ASSETS[s.builtinAssetKey] || s.imageUrl || '' : s.imageUrl || '',
    }))
  );
}

const buildStarterSlides = (
  eventsCount?: number,
  societiesCount?: number,
  regionsCount?: number
): ReelSlide[] =>
  recomputeTimingsAndFiles([
    {
      id: 'starter_hook',
      fileName: '01_hook.png',
      shortLabel: 'Hook',
      durationSec: 2.5,
      timeRange: '00:00 – 00:02.5',
      eyebrow: 'TIRO A VOLO · APP GRATUITA',
      headline: 'Tutto il tuo mondo',
      highlightLine: 'in una sola app.',
      body: 'Calendario gare, campi, medie personali e cartucce sempre con te in pedana.',
      ctaLabel: 'Scorri e scopri →',
      layout: 'hero',
      builtinAssetKey: 'hook',
      imageUrl: reelHookImg,
      imagePrompt: 'Dramatic golden hour side silhouette of an Italian clay target shooter holding an over-and-under shotgun.',
      accentTone: 'orange',
      overlayStrength: 0.56,
    },
    {
      id: 'starter_calendar',
      fileName: '02_gare.png',
      shortLabel: 'Gare',
      durationSec: 2.5,
      timeRange: '00:02.5 – 00:05',
      eyebrow: 'CALENDARIO SEMPRE AGGIORNATO',
      headline: 'Non perdere',
      highlightLine: 'nessuna gara.',
      body: 'Filtra per regione, disciplina e data. Salva le tue tappe e trova il campo in un tap.',
      metricValue: eventsCount && eventsCount > 0 ? `${eventsCount}+` : 'LIVE',
      metricLabel: 'gare e date in calendario',
      layout: 'bottom-focus',
      builtinAssetKey: 'calendar',
      imageUrl: reelCalendarImg,
      imagePrompt: 'Outdoor Italian clay shooting range at crisp morning light with orange clay targets in foreground.',
      accentTone: 'orange',
      overlayStrength: 0.58,
    },
    {
      id: 'starter_fields',
      fileName: '03_campi.png',
      shortLabel: 'Campi',
      durationSec: 2.5,
      timeRange: '00:05 – 00:07.5',
      eyebrow: 'MAPPA & NAVIGAZIONE',
      headline: 'Ogni campo TAV',
      highlightLine: 'a portata di mano.',
      body: 'Schede complete, contatti, orari e navigazione diretta al campo direttamente dalla mappa.',
      metricValue:
        societiesCount && societiesCount > 50
          ? `${societiesCount}`
          : regionsCount && regionsCount > 0
            ? `${regionsCount} Reg.`
            : 'ITALIA',
      metricLabel:
        societiesCount && societiesCount > 50
          ? 'società mappate in Italia'
          : 'campi e indicazioni stradali',
      layout: 'top-card',
      builtinAssetKey: 'fields',
      imageUrl: reelFieldsImg,
      imagePrompt: 'Aerial drone view of an outdoor clay target shooting club in rolling Italian hills at late afternoon.',
      accentTone: 'orange',
      overlayStrength: 0.55,
    },
    {
      id: 'starter_stats',
      fileName: '04_medie.png',
      shortLabel: 'Medie',
      durationSec: 2.5,
      timeRange: '00:07.5 – 00:10',
      eyebrow: 'STORICO & ANALISI',
      headline: 'Trasforma ogni',
      highlightLine: 'serie in progresso.',
      body: 'Registra gare e allenamenti, segui le medie per disciplina e individua subito dove migliorare.',
      metricValue: '24,2',
      metricLabel: 'esempio media serie / 25',
      layout: 'center-stat',
      builtinAssetKey: 'stats',
      imageUrl: reelStatsImg,
      imagePrompt: 'High-speed macro photograph of an orange clay target shattering mid-air against a dark slate sky.',
      accentTone: 'orange',
      overlayStrength: 0.48,
    },
    {
      id: 'starter_warehouse',
      fileName: '05_cartucce.png',
      shortLabel: 'Cartucce',
      durationSec: 2.5,
      timeRange: '00:10 – 00:12.5',
      eyebrow: 'MAGAZZINO PERSONALE',
      headline: 'Scorte e costi',
      highlightLine: 'sempre sotto controllo.',
      body: 'Tieni traccia di piombo, grammatura, lotti e scatole disponibili prima di ogni weekend di gara.',
      metricValue: '100%',
      metricLabel: 'tracciabilità dei tuoi lotti',
      layout: 'bottom-focus',
      builtinAssetKey: 'warehouse',
      imageUrl: reelCartridgesImg,
      imagePrompt: 'Minimalist studio overhead photo of neatly aligned matte black and brass 12-gauge shotgun cartridges on dark slate.',
      accentTone: 'amber',
      overlayStrength: 0.52,
    },
    {
      id: 'starter_cta',
      fileName: '06_cta.png',
      shortLabel: 'CTA',
      durationSec: 2.5,
      timeRange: '00:12.5 – 00:15',
      eyebrow: 'FATTA PER CHI AMA LA PEDANA',
      headline: 'Entra in',
      highlightLine: 'Clay Performance.',
      body: 'Scopri il calendario, esplora i campi e porta la tua preparazione al livello successivo.',
      ctaLabel: 'Provala ora · Link in bio',
      layout: 'cta',
      builtinAssetKey: 'cta',
      imageUrl: reelCtaImg,
      imagePrompt: 'Confident clay target shooter walking off the firing line at sunset with broken-open shotgun over arm.',
      accentTone: 'orange',
      overlayStrength: 0.58,
    },
  ]);

const SLIDE_ICONS: Record<string, React.ReactNode> = {
  starter_hook: <Sparkles className="w-3.5 h-3.5" />,
  starter_calendar: <Calendar className="w-3.5 h-3.5" />,
  starter_fields: <MapPin className="w-3.5 h-3.5" />,
  starter_stats: <TrendingUp className="w-3.5 h-3.5" />,
  starter_warehouse: <Package className="w-3.5 h-3.5" />,
  starter_cta: <Award className="w-3.5 h-3.5" />,
};

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/);
  if (!words.length || !words[0]) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawBrandMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const scale = size / 512;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  drawRoundedRect(ctx, 0, 0, 512, 512, 128);
  ctx.fillStyle = '#ea580c';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(256, 256, 200, 0, Math.PI * 2);
  ctx.lineWidth = 40;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(256, 256, 120, 0, Math.PI * 2);
  ctx.lineWidth = 40;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(256, 256, 40, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
}

function drawBrandLockup(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  iconSize: number,
  fontSize: number,
  accentHex: string,
  centered = false
) {
  ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  const part1 = 'CLAY ';
  const part2 = 'PERFORMANCE';
  const w1 = ctx.measureText(part1).width;
  const w2 = ctx.measureText(part2).width;
  const gap = iconSize * 0.28;
  const totalW = iconSize + gap + w1 + w2;
  const startX = centered ? x - totalW / 2 : x;

  drawBrandMark(ctx, startX, y, iconSize);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(part1, startX + iconSize + gap, y + iconSize / 2 + 2);
  ctx.fillStyle = accentHex;
  ctx.fillText(part2, startX + iconSize + gap + w1, y + iconSize / 2 + 2);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

async function renderSlideToCanvas(
  canvas: HTMLCanvasElement,
  slide: ReelSlide,
  slideIndex: number,
  totalSlides: number
) {
  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore
    }
  }

  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const accent = slide.accentTone === 'amber' ? '#f59e0b' : '#fb923c';
  const accentSolid = slide.accentTone === 'amber' ? '#d97706' : '#ea580c';

  ctx.fillStyle = '#0a0a0a';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  const src = resolveSlideImage(slide);
  if (src) {
    try {
      const img = await loadImage(src);
      const scale = Math.max(CANVAS_W / img.width, CANVAS_H / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const offsetX = (CANVAS_W - drawW) / 2;
      const offsetY = (CANVAS_H - drawH) / 2;
      ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
    } catch {
      const fb = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
      fb.addColorStop(0, '#262626');
      fb.addColorStop(1, '#0a0a0a');
      ctx.fillStyle = fb;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    }
  } else {
    const fb = ctx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H);
    fb.addColorStop(0, '#1c1917');
    fb.addColorStop(0.5, '#0a0a0a');
    fb.addColorStop(1, '#2a1608');
    ctx.fillStyle = fb;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  }

  const s = slide.overlayStrength;
  const topGrad = ctx.createLinearGradient(0, 0, 0, 760);
  topGrad.addColorStop(0, `rgba(10, 10, 10, ${Math.min(0.92, s + 0.25)})`);
  topGrad.addColorStop(0.55, `rgba(10, 10, 10, ${slide.layout === 'top-card' ? s + 0.14 : s * 0.45})`);
  topGrad.addColorStop(1, 'rgba(10, 10, 10, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, CANVAS_W, 760);

  const botGrad = ctx.createLinearGradient(0, CANVAS_H - 1150, 0, CANVAS_H);
  botGrad.addColorStop(0, 'rgba(10, 10, 10, 0)');
  botGrad.addColorStop(0.45, `rgba(10, 10, 10, ${s * 0.85})`);
  botGrad.addColorStop(1, `rgba(10, 10, 10, ${Math.min(0.96, s + 0.34)})`);
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, CANVAS_H - 1150, CANVAS_W, 1150);

  const vig = ctx.createRadialGradient(CANVAS_W / 2, CANVAS_H * 0.45, 300, CANVAS_W / 2, CANVAS_H * 0.5, 1180);
  vig.addColorStop(0, 'rgba(10, 10, 10, 0)');
  vig.addColorStop(1, 'rgba(10, 10, 10, 0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  const padX = 76;
  const barY = 128;
  const barGap = 12;
  const barTotalW = CANVAS_W - padX * 2;
  const segW = (barTotalW - barGap * (totalSlides - 1)) / Math.max(1, totalSlides);
  for (let i = 0; i < totalSlides; i++) {
    const sx = padX + i * (segW + barGap);
    drawRoundedRect(ctx, sx, barY, segW, 6, 3);
    ctx.fillStyle = i <= slideIndex ? '#ffffff' : 'rgba(255,255,255,0.28)';
    ctx.fill();
  }

  drawBrandLockup(ctx, padX, barY + 34, 48, 28, accent, false);

  const counterText = `${String(slideIndex + 1).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}`;
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(counterText, CANVAS_W - padX, barY + 58);

  const maxTextW = CANVAS_W - padX * 2;

  const drawEyebrow = (text: string, x: number, y: number, align: CanvasTextAlign = 'left') => {
    if (!text) return;
    ctx.save();
    ctx.font = '700 23px "JetBrains Mono", monospace';
    ctx.fillStyle = accent;
    ctx.textAlign = align;
    ctx.textBaseline = 'top';
    ctx.fillText(text.toUpperCase(), x, y);
    ctx.restore();
  };

  const drawHeadlineBlock = (
    y: number,
    headlineSize: number,
    align: CanvasTextAlign = 'left',
    x: number = padX
  ): number => {
    let cursorY = y;
    ctx.textAlign = align;
    ctx.textBaseline = 'top';
    ctx.font = `800 ${headlineSize}px "Plus Jakarta Sans", system-ui, sans-serif`;

    const lines1 = wrapText(ctx, slide.headline, maxTextW);
    ctx.fillStyle = '#ffffff';
    lines1.forEach((line) => {
      ctx.fillText(line, x, cursorY);
      cursorY += headlineSize * 1.08;
    });

    const lines2 = wrapText(ctx, slide.highlightLine, maxTextW);
    ctx.fillStyle = accent;
    lines2.forEach((line) => {
      ctx.fillText(line, x, cursorY);
      cursorY += headlineSize * 1.08;
    });

    return cursorY;
  };

  const drawBody = (
    text: string,
    x: number,
    y: number,
    fontSize: number,
    maxW: number,
    align: CanvasTextAlign = 'left'
  ): number => {
    ctx.font = `500 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(245, 245, 245, 0.90)';
    ctx.textAlign = align;
    ctx.textBaseline = 'top';
    const lines = wrapText(ctx, text, maxW);
    let cursorY = y;
    lines.forEach((line) => {
      ctx.fillText(line, x, cursorY);
      cursorY += fontSize * 1.42;
    });
    return cursorY;
  };

  const drawMetricCard = (x: number, y: number, w: number) => {
    if (!slide.metricValue) return 0;
    const h = 152;
    drawRoundedRect(ctx, x, y, w, h, 28);
    ctx.fillStyle = 'rgba(23, 23, 23, 0.78)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.stroke();

    drawRoundedRect(ctx, x + 28, y + 36, 8, h - 72, 4);
    ctx.fillStyle = accentSolid;
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '800 66px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(slide.metricValue, x + 64, y + 66);

    ctx.font = '500 28px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(212, 212, 212, 0.95)';
    ctx.fillText(slide.metricLabel || '', x + 66, y + 118);

    return h;
  };

  const drawCtaButton = (text: string, x: number, y: number, centered = false) => {
    ctx.font = '800 30px "Plus Jakarta Sans", system-ui, sans-serif';
    const tw = ctx.measureText(text).width;
    const btnW = Math.min(maxTextW, tw + 84);
    const btnH = 88;
    const bx = centered ? x - btnW / 2 : x;

    drawRoundedRect(ctx, bx, y, btnW, btnH, 22);
    ctx.fillStyle = accentSolid;
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, bx + btnW / 2, y + btnH / 2 + 2);
  };

  if (slide.layout === 'hero') {
    const startY = 1230;
    drawEyebrow(slide.eyebrow, padX, startY);
    const afterH = drawHeadlineBlock(startY + 48, 86);
    const afterB = drawBody(slide.body, padX, afterH + 22, 34, maxTextW - 30);
    if (slide.ctaLabel) {
      drawCtaButton(slide.ctaLabel, padX, Math.min(afterB + 38, CANVAS_H - 250));
    }
  } else if (slide.layout === 'top-card') {
    const startY = 290;
    drawEyebrow(slide.eyebrow, padX, startY);
    const afterH = drawHeadlineBlock(startY + 46, 80);
    drawBody(slide.body, padX, afterH + 18, 32, maxTextW - 20);
    if (slide.metricValue) {
      drawMetricCard(padX, CANVAS_H - 360, maxTextW);
    }
  } else if (slide.layout === 'center-stat') {
    const topY = 300;
    drawEyebrow(slide.eyebrow, CANVAS_W / 2, topY, 'center');
    drawHeadlineBlock(topY + 48, 76, 'center', CANVAS_W / 2);

    const cardY = 1245;
    if (slide.metricValue) {
      drawMetricCard(padX, cardY, maxTextW);
    }
    drawBody(slide.body, padX, cardY + 184, 33, maxTextW - 20);
  } else if (slide.layout === 'cta') {
    const blockY = 1140;
    drawBrandLockup(ctx, CANVAS_W / 2, blockY, 72, 42, accent, true);
    drawEyebrow(slide.eyebrow, CANVAS_W / 2, blockY + 114, 'center');
    const afterH = drawHeadlineBlock(blockY + 162, 84, 'center', CANVAS_W / 2);
    const afterB = drawBody(slide.body, CANVAS_W / 2, afterH + 20, 32, maxTextW - 80, 'center');
    if (slide.ctaLabel) {
      drawCtaButton(slide.ctaLabel, CANVAS_W / 2, Math.min(afterB + 40, CANVAS_H - 245), true);
    }
  } else {
    const startY = 1135;
    drawEyebrow(slide.eyebrow, padX, startY);
    const afterH = drawHeadlineBlock(startY + 46, 82);
    const afterB = drawBody(slide.body, padX, afterH + 20, 33, maxTextW - 20);
    if (slide.metricValue) {
      drawMetricCard(padX, Math.min(afterB + 32, CANVAS_H - 350), maxTextW);
    }
  }

  if (slide.layout !== 'cta') {
    ctx.font = '600 22px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CLAY PERFORMANCE  ·  PER I TIRATORI', CANVAS_W / 2, CANVAS_H - 110);
  }
}

export const SocialReelStudio: React.FC<SocialReelStudioProps> = ({
  token,
  eventsCount,
  societiesCount,
  regionsCount,
  onNotify,
}) => {
  const starterSlides = useMemo(
    () => buildStarterSlides(eventsCount, societiesCount, regionsCount),
    [eventsCount, societiesCount, regionsCount]
  );

  // Studio view tabs
  const [studioTab, setStudioTab] = useState<'editor' | 'generate' | 'library'>('editor');

  // Active deck state
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectTitle, setProjectTitle] = useState('Lancio Tiratori — Starter');
  const [projectAudience, setProjectAudience] = useState<ReelAudience>('tiratori');
  const [caption, setCaption] = useState(DEFAULT_CAPTION);
  const [editGuide, setEditGuide] = useState(DEFAULT_EDIT_GUIDE);
  const [slides, setSlides] = useState<ReelSlide[]>(starterSlides);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isDirty, setIsDirty] = useState(false);

  // Preview / export state
  const [showSafeZone, setShowSafeZone] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<'caption' | 'guide' | null>(null);

  // Save / Library state
  const [savedProjects, setSavedProjects] = useState<SavedProjectSummary[]>([]);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingProject, setDeletingProject] = useState<SavedProjectSummary | null>(null);
  const [loadingProjectId, setLoadingProjectId] = useState<string | null>(null);

  // AI Generator state (whole deck + single slide)
  const [aiBrief, setAiBrief] = useState('');
  const [aiAudience, setAiAudience] = useState<ReelAudience>('societa');
  const [aiSlideCount, setAiSlideCount] = useState(5);
  const [aiGenerateImages, setAiGenerateImages] = useState(true);
  const [isGeneratingDeck, setIsGeneratingDeck] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const [singleImagePrompt, setSingleImagePrompt] = useState('');
  const [isGeneratingSingleImage, setIsGeneratingSingleImage] = useState(false);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeSlide = slides[selectedIndex] || slides[0];
  const totalDuration = useMemo(() => slides.reduce((sum, s) => sum + (s.durationSec || 2.5), 0), [slides]);

  // Sync single-slide prompt input when changing selected slide
  useEffect(() => {
    setSingleImagePrompt(activeSlide?.imagePrompt || '');
  }, [activeSlide?.id, activeSlide?.imagePrompt]);

  // Load saved library list on mount
  const fetchLibrary = useCallback(async () => {
    if (!token) return;
    setIsLoadingLibrary(true);
    try {
      const res = await fetch('/api/admin/social-reels', {
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Errore nel caricamento della libreria');
      const data = await res.json();
      setSavedProjects(Array.isArray(data?.projects) ? data.projects : []);
    } catch (err: any) {
      onNotify?.(err.message || 'Impossibile caricare i reel salvati', 'error');
    } finally {
      setIsLoadingLibrary(false);
    }
  }, [token, onNotify]);

  useEffect(() => {
    fetchLibrary();
  }, [fetchLibrary]);

  // Redraw canvas preview on active slide change
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !activeSlide || studioTab !== 'editor') return;
    let cancelled = false;
    renderSlideToCanvas(canvas, activeSlide, selectedIndex, slides.length).catch(() => {
      if (!cancelled) onNotify?.('Errore nel rendering dell’anteprima', 'error');
    });
    return () => {
      cancelled = true;
    };
  }, [activeSlide, selectedIndex, slides.length, studioTab, onNotify]);

  const updateSlideField = useCallback(
    <K extends keyof ReelSlide>(field: K, value: ReelSlide[K]) => {
      setSlides((prev) => {
        const next = prev.map((slide, idx) => {
          if (idx !== selectedIndex) return slide;
          const updated: ReelSlide = { ...slide, [field]: value };
          // If user replaces a built-in photo with an uploaded/AI imageUrl, drop builtinAssetKey so DB saves it properly
          if (field === 'imageUrl' && typeof value === 'string' && value.startsWith('data:image/')) {
            updated.builtinAssetKey = undefined;
          }
          return updated;
        });
        return field === 'shortLabel' || field === 'durationSec' ? recomputeTimingsAndFiles(next) : next;
      });
      setIsDirty(true);
    },
    [selectedIndex]
  );

  const handleAddSlide = () => {
    if (slides.length >= 12) {
      onNotify?.('Massimo 12 slide per progetto reel', 'info');
      return;
    }
    const newSlide: ReelSlide = {
      id: `custom_${Date.now()}`,
      fileName: 'slide.png',
      shortLabel: 'Nuova',
      durationSec: 2.5,
      timeRange: '',
      eyebrow: 'PUNTO DI FORZA',
      headline: 'Titolo breve',
      highlightLine: 'che cattura.',
      body: 'Aggiungi qui una breve descrizione chiara e diretta per i social.',
      metricValue: 'NEW',
      metricLabel: 'dettaglio o beneficio chiave',
      ctaLabel: '',
      layout: 'bottom-focus',
      builtinAssetKey: 'calendar',
      imageUrl: reelCalendarImg,
      imagePrompt: 'Outdoor Italian clay shooting range at golden hour with clean dark negative space for text overlay.',
      accentTone: 'orange',
      overlayStrength: 0.56,
    };
    const next = recomputeTimingsAndFiles([...slides, newSlide]);
    setSlides(next);
    setSelectedIndex(next.length - 1);
    setIsDirty(true);
  };

  const handleDuplicateSlide = () => {
    if (!activeSlide || slides.length >= 12) return;
    const copy: ReelSlide = {
      ...activeSlide,
      id: `copy_${Date.now()}`,
      shortLabel: `${activeSlide.shortLabel} 2`.slice(0, 20),
    };
    const nextList = [...slides];
    nextList.splice(selectedIndex + 1, 0, copy);
    setSlides(recomputeTimingsAndFiles(nextList));
    setSelectedIndex(selectedIndex + 1);
    setIsDirty(true);
  };

  const handleDeleteSlide = () => {
    if (slides.length <= 1) {
      onNotify?.('Il progetto deve avere almeno una slide', 'info');
      return;
    }
    const nextList = recomputeTimingsAndFiles(slides.filter((_, idx) => idx !== selectedIndex));
    setSlides(nextList);
    setSelectedIndex((prev) => Math.max(0, Math.min(prev, nextList.length - 1)));
    setIsDirty(true);
  };

  const handleMoveSlide = (direction: -1 | 1) => {
    const target = selectedIndex + direction;
    if (target < 0 || target >= slides.length) return;
    const nextList = [...slides];
    const [moved] = nextList.splice(selectedIndex, 1);
    nextList.splice(target, 0, moved);
    setSlides(recomputeTimingsAndFiles(nextList));
    setSelectedIndex(target);
    setIsDirty(true);
  };

  const handleResetSlideToStarter = () => {
    const starter = starterSlides[selectedIndex];
    if (!starter) return;
    setSlides((prev) => prev.map((s, idx) => (idx === selectedIndex ? { ...starter } : s)));
    setIsDirty(true);
    onNotify?.('Slide ripristinata dal modello base Tiratori', 'info');
  };

  const handleUploadBg = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateSlideField('imageUrl', reader.result);
        onNotify?.('Sfondo personalizzato applicato', 'success');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Save current project (update existing or create new)
  const handleSaveProject = async (saveAsNew = false) => {
    const cleanTitle = projectTitle.trim() || 'Nuovo Reel Clay Performance';
    setIsSaving(true);
    try {
      const payload = {
        title: saveAsNew ? `${cleanTitle} (copia)` : cleanTitle,
        audience: projectAudience,
        caption,
        editGuide,
        slides: serializeSlidesForDb(slides),
      };
      const isUpdate = Boolean(projectId) && !saveAsNew;
      const url = isUpdate ? `/api/admin/social-reels/${projectId}` : '/api/admin/social-reels';
      const res = await fetch(url, {
        method: isUpdate ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Errore nel salvataggio');

      setProjectId(data.project.id);
      setProjectTitle(data.project.title);
      setIsDirty(false);
      await fetchLibrary();
      onNotify?.(isUpdate ? 'Progetto reel aggiornato' : 'Progetto reel salvato in libreria', 'success');
    } catch (err: any) {
      onNotify?.(err.message || 'Errore durante il salvataggio', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Load saved project from DB
  const handleOpenProject = async (id: string) => {
    setLoadingProjectId(id);
    try {
      const res = await fetch(`/api/admin/social-reels/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Errore nel caricamento');
      const p = data.project;
      setProjectId(p.id);
      setProjectTitle(p.title);
      setProjectAudience(p.audience || 'tiratori');
      setCaption(p.caption || '');
      setEditGuide(p.editGuide || '');
      setSlides(hydrateSlidesFromDb(p.slides || []));
      setSelectedIndex(0);
      setIsDirty(false);
      setStudioTab('editor');
      onNotify?.(`Progetto "${p.title}" caricato`, 'success');
    } catch (err: any) {
      onNotify?.(err.message || 'Impossibile aprire il progetto', 'error');
    } finally {
      setLoadingProjectId(null);
    }
  };

  const handleLoadStarterTemplate = () => {
    setProjectId(null);
    setProjectTitle('Lancio Tiratori — Starter');
    setProjectAudience('tiratori');
    setCaption(DEFAULT_CAPTION);
    setEditGuide(DEFAULT_EDIT_GUIDE);
    setSlides(buildStarterSlides(eventsCount, societiesCount, regionsCount));
    setSelectedIndex(0);
    setIsDirty(false);
    setStudioTab('editor');
    onNotify?.('Modello base Tiratori aperto nell’editor', 'info');
  };

  const handleDuplicateSavedProject = async (item: SavedProjectSummary) => {
    setLoadingProjectId(item.id);
    try {
      const res = await fetch(`/api/admin/social-reels/${item.id}`, {
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Errore nel caricamento');
      const p = data.project;
      const createRes = await fetch('/api/admin/social-reels', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        credentials: 'include',
        body: JSON.stringify({
          title: `${p.title} (copia)`,
          audience: p.audience,
          caption: p.caption,
          editGuide: p.editGuide,
          slides: serializeSlidesForDb(p.slides || []),
        }),
      });
      const created = await createRes.json();
      if (!createRes.ok) throw new Error(created?.error || 'Errore nella duplicazione');
      await fetchLibrary();
      onNotify?.('Progetto duplicato in libreria', 'success');
    } catch (err: any) {
      onNotify?.(err.message || 'Errore durante la duplicazione', 'error');
    } finally {
      setLoadingProjectId(null);
    }
  };

  const handleConfirmDeleteProject = async () => {
    if (!deletingProject) return;
    const id = deletingProject.id;
    try {
      const res = await fetch(`/api/admin/social-reels/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Errore durante l’eliminazione');
      if (projectId === id) {
        setProjectId(null);
        setIsDirty(true);
      }
      setDeletingProject(null);
      await fetchLibrary();
      onNotify?.('Progetto eliminato dalla libreria', 'success');
    } catch (err: any) {
      onNotify?.(err.message || 'Impossibile eliminare il progetto', 'error');
    }
  };

  // Generate complete new deck via server-side Gemini API
  const handleGenerateDeck = async () => {
    const cleanBrief = aiBrief.trim();
    if (!cleanBrief) {
      setAiError('Descrivi che reel o slide vuoi creare (es. vantaggi per le società TAV).');
      return;
    }
    setAiError(null);
    setIsGeneratingDeck(true);
    try {
      const res = await fetch('/api/admin/social-reels/generate-deck', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        credentials: 'include',
        body: JSON.stringify({
          brief: cleanBrief,
          audience: aiAudience,
          slideCount: aiSlideCount,
          generateImages: aiGenerateImages,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Errore nella generazione del reel');
      }
      const p = data.project;
      setProjectId(p.id);
      setProjectTitle(p.title);
      setProjectAudience(p.audience || aiAudience);
      setCaption(p.caption || '');
      setEditGuide(p.editGuide || '');
      setSlides(hydrateSlidesFromDb(p.slides || []));
      setSelectedIndex(0);
      setIsDirty(false);
      setStudioTab('editor');
      await fetchLibrary();
      onNotify?.(`Nuovo reel "${p.title}" generato e salvato in libreria!`, 'success');
    } catch (err: any) {
      const msg = err?.message || 'Errore nella generazione AI';
      setAiError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setIsGeneratingDeck(false);
    }
  };

  // Generate/regenerate single slide photo
  const handleGenerateSingleImage = async () => {
    const promptToUse = singleImagePrompt.trim() || activeSlide?.imagePrompt?.trim() || `${activeSlide?.headline || ''} ${activeSlide?.highlightLine || ''} clay target shooting`;
    if (!promptToUse) return;
    setIsGeneratingSingleImage(true);
    try {
      const res = await fetch('/api/admin/social-reels/generate-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        credentials: 'include',
        body: JSON.stringify({ prompt: promptToUse }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Errore nella generazione immagine');
      setSlides((prev) =>
        prev.map((s, idx) =>
          idx === selectedIndex
            ? { ...s, imageUrl: data.imageUrl, builtinAssetKey: undefined, imagePrompt: promptToUse }
            : s
        )
      );
      setIsDirty(true);
      onNotify?.('Nuova foto 9:16 generata! Ricorda di salvare il progetto.', 'success');
    } catch (err: any) {
      onNotify?.(err.message || 'Errore durante la generazione immagine', 'error');
    } finally {
      setIsGeneratingSingleImage(false);
    }
  };

  const downloadCanvasAsPng = async (slide: ReelSlide, index: number) => {
    const offscreen = document.createElement('canvas');
    await renderSlideToCanvas(offscreen, slide, index, slides.length);
    return new Promise<void>((resolve, reject) => {
      offscreen.toBlob((blob) => {
        if (!blob) {
          reject(new Error('Export failed'));
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `clay_performance_${slide.fileName}`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        resolve();
      }, 'image/png');
    });
  };

  const handleDownloadCurrent = async () => {
    if (!activeSlide || isExporting) return;
    setIsExporting(true);
    setExportProgress('Esportazione PNG 1080×1920...');
    try {
      await downloadCanvasAsPng(activeSlide, selectedIndex);
      onNotify?.(`Slide "${activeSlide.shortLabel}" scaricata in PNG`, 'success');
    } catch {
      onNotify?.('Errore durante il download della slide', 'error');
    } finally {
      setIsExporting(false);
      setExportProgress(null);
    }
  };

  const handleDownloadAll = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      for (let i = 0; i < slides.length; i++) {
        setExportProgress(`Download ${i + 1}/${slides.length}...`);
        await downloadCanvasAsPng(slides[i], i);
        await new Promise((r) => setTimeout(r, 380));
      }
      onNotify?.(`Tutte le ${slides.length} slide PNG sono state scaricate`, 'success');
    } catch {
      onNotify?.('Errore durante il download completo', 'error');
    } finally {
      setIsExporting(false);
      setExportProgress(null);
    }
  };

  const handleCopyText = (type: 'caption' | 'guide', text: string) => {
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopiedId(type);
        onNotify?.(type === 'caption' ? 'Caption e hashtag copiati' : 'Guida montaggio copiata', 'success');
        setTimeout(() => setCopiedId((prev) => (prev === type ? null : prev)), 2000);
      })
      .catch(() => onNotify?.('Impossibile copiare negli appunti', 'error'));
  };

  const estimatedDeckCost = (aiSlideCount * 0.034).toFixed(2).replace('.', ',');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-4 sm:pb-5 border-b border-neutral-200 dark:border-neutral-800 flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-[#c2410c] dark:text-[#fb923c] mb-1.5">
              <Film className="w-3.5 h-3.5" />
              <span>Kit Social · 9:16 (1080×1920)</span>
              <span className="text-neutral-400 dark:text-neutral-600">·</span>
              <span className="text-neutral-600 dark:text-neutral-400">
                {projectId ? (isDirty ? 'Modifiche non salvate' : 'Salvato in libreria') : 'Bozza locale'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                value={projectTitle}
                onChange={(e) => {
                  setProjectTitle(e.target.value);
                  setIsDirty(true);
                }}
                aria-label="Titolo progetto reel"
                className="text-xl sm:text-2xl font-extrabold text-neutral-900 dark:text-[#ffffff] tracking-tight bg-transparent border-b border-transparent hover:border-neutral-300 dark:hover:border-neutral-700 focus:border-orange-600 outline-none pb-0.5 min-w-[220px] max-w-full"
              />
              <span className="text-[11px] font-mono font-semibold uppercase px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300">
                {AUDIENCE_LABELS[projectAudience]}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleSaveProject(false)}
              disabled={isSaving}
              className="px-3.5 py-2.5 rounded-xl bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-white text-[#ffffff] dark:text-neutral-900 text-xs font-bold transition-colors flex items-center gap-1.5 disabled:opacity-60"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{projectId ? 'Salva modifiche' : 'Salva in libreria'}</span>
            </button>

            {projectId && (
              <button
                type="button"
                onClick={() => handleSaveProject(true)}
                disabled={isSaving}
                className="px-3 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-900 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-neutral-800 dark:text-neutral-200 text-xs font-semibold transition-colors flex items-center gap-1.5 disabled:opacity-60"
                title="Salva come nuovo progetto separato"
              >
                <CopyPlus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Salva copia</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleDownloadCurrent}
              disabled={isExporting}
              className="px-3.5 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-900 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-[#ffffff] text-xs font-semibold transition-colors flex items-center gap-1.5 disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5 text-[#c2410c] dark:text-[#fb923c]" />
              <span>Slide {selectedIndex + 1}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadAll}
              disabled={isExporting}
              className="px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 dark:hover:bg-orange-500 text-white text-xs font-bold transition-colors flex items-center gap-1.5 disabled:opacity-60"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{exportProgress || `Scarica (${slides.length} PNG)`}</span>
            </button>
          </div>
        </div>

        {/* Segmented Navigation */}
        <div className="inline-flex p-1 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 w-fit max-w-full overflow-x-auto">
          <button
            type="button"
            onClick={() => setStudioTab('editor')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
              studioTab === 'editor'
                ? 'bg-[#ffffff] dark:bg-neutral-800 text-neutral-900 dark:text-[#ffffff] shadow-sm'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Editor &amp; Anteprima</span>
          </button>
          <button
            type="button"
            onClick={() => setStudioTab('generate')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
              studioTab === 'generate'
                ? 'bg-[#ffffff] dark:bg-neutral-800 text-[#c2410c] dark:text-[#fb923c] shadow-sm'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Genera con AI</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setStudioTab('library');
              fetchLibrary();
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
              studioTab === 'library'
                ? 'bg-[#ffffff] dark:bg-neutral-800 text-neutral-900 dark:text-[#ffffff] shadow-sm'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>Libreria Salvata</span>
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200 tabular-nums">
              {savedProjects.length}
            </span>
          </button>
        </div>
      </div>

      {/* TAB 1: EDITOR & ANTEPRIMA */}
      {studioTab === 'editor' && (
        <div className="space-y-6">
          {/* Slide Strip */}
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-3 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Sequenza ({slides.length} slide)
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-mono text-neutral-500 dark:text-neutral-400 tabular-nums">
                  <Clock className="w-3.5 h-3.5" />
                  {totalDuration.toFixed(1).replace('.', ',')}s
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleAddSlide}
                  className="px-2.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-950 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-neutral-800 dark:text-neutral-200 text-xs font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5 text-[#c2410c] dark:text-[#fb923c]" />
                  <span>Aggiungi slide</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleMoveSlide(-1)}
                  disabled={selectedIndex === 0}
                  title="Sposta a sinistra"
                  className="p-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 disabled:opacity-40"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMoveSlide(1)}
                  disabled={selectedIndex >= slides.length - 1}
                  title="Sposta a destra"
                  className="p-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 disabled:opacity-40"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleDuplicateSlide}
                  title="Duplica slide"
                  className="p-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleDeleteSlide}
                  disabled={slides.length <= 1}
                  title="Elimina slide"
                  className="p-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-950 hover:bg-red-50 dark:hover:bg-red-950/30 border border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
              {slides.map((slide, idx) => {
                const active = idx === selectedIndex;
                const thumbSrc = resolveSlideImage(slide);
                return (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => setSelectedIndex(idx)}
                    className={`group text-left rounded-xl overflow-hidden border transition-all ${
                      active
                        ? 'border-orange-600 ring-2 ring-orange-600/20 bg-orange-50/40 dark:bg-orange-950/20'
                        : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600'
                    }`}
                  >
                    <div className="relative aspect-[9/12] overflow-hidden bg-neutral-900">
                      {thumbSrc ? (
                        <img
                          src={thumbSrc}
                          alt={slide.shortLabel}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover opacity-85 group-hover:opacity-100 transition-opacity"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-neutral-500">
                          <ImagePlus className="w-5 h-5" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
                      <span className="absolute top-1.5 left-1.5 font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-black/65 text-white tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center gap-1 text-white">
                        <span className="text-[#fb923c]">
                          {SLIDE_ICONS[slide.id] || <Sparkles className="w-3 h-3" />}
                        </span>
                        <span className="text-[11px] font-bold truncate">{slide.shortLabel}</span>
                      </div>
                    </div>
                    <div className="px-2 py-1.5 text-[10px] font-mono text-neutral-500 dark:text-neutral-400 tabular-nums truncate">
                      {slide.timeRange}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Main Studio Grid */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Live 9:16 Preview */}
            <div className="xl:col-span-5 flex flex-col items-center">
              <div className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 flex flex-col items-center gap-4">
                <div className="w-full flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    <Smartphone className="w-3.5 h-3.5 text-[#c2410c] dark:text-[#fb923c]" />
                    <span>Anteprima 1080×1920</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSafeZone((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                      showSafeZone
                        ? 'bg-orange-600/10 border-orange-600/30 text-[#c2410c] dark:text-[#fb923c]'
                        : 'bg-neutral-100 dark:bg-neutral-950 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                    }`}
                  >
                    {showSafeZone ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    <span>Safe Zone</span>
                  </button>
                </div>

                <div className="relative w-full max-w-[330px] aspect-[9/16] rounded-2xl overflow-hidden bg-neutral-950 border border-neutral-300 dark:border-neutral-800 shadow-lg">
                  <canvas ref={previewCanvasRef} className="w-full h-full block object-contain" />
                  {isGeneratingSingleImage && (
                    <div className="absolute inset-0 bg-black/70 backdrop-blur-sm flex flex-col items-center justify-center gap-2 text-white p-4 text-center">
                      <Loader2 className="w-7 h-7 animate-spin text-[#fb923c]" />
                      <span className="text-xs font-bold">Generazione foto 9:16 in corso...</span>
                    </div>
                  )}

                  {showSafeZone && (
                    <div className="pointer-events-none absolute inset-0">
                      <div className="absolute top-0 left-0 right-0 h-[11%] bg-red-500/20 border-b border-dashed border-red-400 flex items-end justify-center pb-1">
                        <span className="text-[9px] font-mono font-bold uppercase text-red-100">Area UI superiore</span>
                      </div>
                      <div className="absolute bottom-0 left-0 right-0 h-[16%] bg-red-500/20 border-t border-dashed border-red-400 flex items-start justify-center pt-1">
                        <span className="text-[9px] font-mono font-bold uppercase text-red-100">Area nome utente &amp; caption</span>
                      </div>
                      <div className="absolute top-[42%] bottom-[16%] right-0 w-[13%] bg-red-500/15 border-l border-dashed border-red-400 flex items-center justify-center">
                        <span className="text-[8px] font-mono font-bold uppercase text-red-100 -rotate-90 whitespace-nowrap">Icone social</span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="w-full flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSelectedIndex((i) => (i > 0 ? i - 1 : slides.length - 1))}
                    className="px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-950 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 text-xs font-semibold flex items-center gap-1"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Precedente
                  </button>
                  <span className="text-xs font-mono text-neutral-500 dark:text-neutral-400 tabular-nums">
                    {selectedIndex + 1} / {slides.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedIndex((i) => (i < slides.length - 1 ? i + 1 : 0))}
                    className="px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-950 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 text-xs font-semibold flex items-center gap-1"
                  >
                    Successiva
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Editor & AI Photo */}
            <div className="xl:col-span-7 space-y-5">
              {/* Single Slide AI Photo Card */}
              <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ImagePlus className="w-4 h-4 text-[#c2410c] dark:text-[#fb923c]" />
                    <h4 className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">
                      Sfondo Slide {selectedIndex + 1} (AI o Foto tua)
                    </h4>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-950 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Carica foto</span>
                    </button>
                    <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleUploadBg} />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={singleImagePrompt}
                    onChange={(e) => setSingleImagePrompt(e.target.value)}
                    placeholder="Es. Segreteria di un campo di tiro a volo italiano al tramonto con tiratori sullo sfondo..."
                    className="flex-1 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleGenerateSingleImage}
                    disabled={isGeneratingSingleImage}
                    className="px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 dark:hover:bg-orange-500 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-60"
                  >
                    {isGeneratingSingleImage ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Wand2 className="w-3.5 h-3.5" />
                    )}
                    <span>Genera foto AI</span>
                  </button>
                </div>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Ogni nuova foto verticale 9:16 costa circa 0,034 $ sul tuo progetto collegato.
                </p>
              </div>

              {/* Slide Text Customization Form */}
              <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-neutral-200 dark:border-neutral-800">
                  <div>
                    <h3 className="text-base font-bold text-neutral-900 dark:text-[#ffffff]">
                      Slide {selectedIndex + 1}: {activeSlide.shortLabel}
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 font-mono tabular-nums">
                      {activeSlide.timeRange} · file: {activeSlide.fileName}
                    </p>
                  </div>
                  {!projectId && starterSlides[selectedIndex] && (
                    <button
                      type="button"
                      onClick={handleResetSlideToStarter}
                      className="px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-950 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Ripristina</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                      Etichetta breve (strip &amp; nome file)
                    </label>
                    <input
                      type="text"
                      value={activeSlide.shortLabel}
                      onChange={(e) => updateSlideField('shortLabel', e.target.value)}
                      className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                      Disposizione (Layout)
                    </label>
                    <select
                      value={activeSlide.layout}
                      onChange={(e) => updateSlideField('layout', e.target.value as ReelLayout)}
                      className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none"
                    >
                      {(Object.keys(LAYOUT_LABELS) as ReelLayout[]).map((key) => (
                        <option key={key} value={key}>
                          {LAYOUT_LABELS[key]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                      Etichetta superiore (Eyebrow)
                    </label>
                    <input
                      type="text"
                      value={activeSlide.eyebrow}
                      onChange={(e) => updateSlideField('eyebrow', e.target.value)}
                      className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                      Titolo (riga bianca)
                    </label>
                    <input
                      type="text"
                      value={activeSlide.headline}
                      onChange={(e) => updateSlideField('headline', e.target.value)}
                      className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                      Titolo evidenziato (riga arancio)
                    </label>
                    <input
                      type="text"
                      value={activeSlide.highlightLine}
                      onChange={(e) => updateSlideField('highlightLine', e.target.value)}
                      className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                      Testo descrittivo
                    </label>
                    <textarea
                      rows={2}
                      value={activeSlide.body}
                      onChange={(e) => updateSlideField('body', e.target.value)}
                      className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none resize-none"
                    />
                  </div>

                  {activeSlide.layout === 'hero' || activeSlide.layout === 'cta' ? (
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                        Testo pulsante finale (CTA)
                      </label>
                      <input
                        type="text"
                        value={activeSlide.ctaLabel || ''}
                        onChange={(e) => updateSlideField('ctaLabel', e.target.value)}
                        className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none"
                      />
                    </div>
                  ) : (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                          Numero / Valore in evidenza
                        </label>
                        <input
                          type="text"
                          value={activeSlide.metricValue || ''}
                          onChange={(e) => updateSlideField('metricValue', e.target.value)}
                          className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] font-mono focus:border-orange-600 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                          Descrizione valore
                        </label>
                        <input
                          type="text"
                          value={activeSlide.metricLabel || ''}
                          onChange={(e) => updateSlideField('metricLabel', e.target.value)}
                          className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none"
                        />
                      </div>
                    </>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                      Intensità scuro sfondo ({Math.round(activeSlide.overlayStrength * 100)}%)
                    </label>
                    <input
                      type="range"
                      min={0.35}
                      max={0.85}
                      step={0.02}
                      value={activeSlide.overlayStrength}
                      onChange={(e) => updateSlideField('overlayStrength', parseFloat(e.target.value))}
                      className="w-full accent-orange-600 mt-2"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                      Tono accento
                    </label>
                    <div className="inline-flex w-full p-1 rounded-xl bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800">
                      <button
                        type="button"
                        onClick={() => updateSlideField('accentTone', 'orange')}
                        className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                          activeSlide.accentTone === 'orange'
                            ? 'bg-[#ffffff] dark:bg-neutral-800 text-[#c2410c] dark:text-[#fb923c] shadow-sm'
                            : 'text-neutral-500 dark:text-neutral-400'
                        }`}
                      >
                        Arancio Clay
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSlideField('accentTone', 'amber')}
                        className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                          activeSlide.accentTone === 'amber'
                            ? 'bg-[#ffffff] dark:bg-neutral-800 text-amber-700 dark:text-amber-400 shadow-sm'
                            : 'text-neutral-500 dark:text-neutral-400'
                        }`}
                      >
                        Ambra Ottone
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Editable Caption & Guide */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">Caption &amp; Hashtag</h4>
                    <button
                      type="button"
                      onClick={() => handleCopyText('caption', caption)}
                      className="px-2.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-950 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5"
                    >
                      {copiedId === 'caption' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === 'caption' ? 'Copiato' : 'Copia'}</span>
                    </button>
                  </div>
                  <textarea
                    rows={7}
                    value={caption}
                    onChange={(e) => {
                      setCaption(e.target.value);
                      setIsDirty(true);
                    }}
                    className="w-full text-xs leading-relaxed text-neutral-700 dark:text-neutral-300 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3 outline-none focus:border-orange-600 resize-none"
                  />
                </div>

                <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">Guida Montaggio</h4>
                    <button
                      type="button"
                      onClick={() => handleCopyText('guide', editGuide)}
                      className="px-2.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-950 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5"
                    >
                      {copiedId === 'guide' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === 'guide' ? 'Copiato' : 'Copia'}</span>
                    </button>
                  </div>
                  <textarea
                    rows={7}
                    value={editGuide}
                    onChange={(e) => {
                      setEditGuide(e.target.value);
                      setIsDirty(true);
                    }}
                    className="w-full text-xs leading-relaxed text-neutral-700 dark:text-neutral-300 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3 outline-none focus:border-orange-600 resize-none"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: GENERA NUOVO REEL CON AI */}
      {studioTab === 'generate' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-7 space-y-5">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.12em] text-[#c2410c] dark:text-[#fb923c] mb-1">
                <Wand2 className="w-3.5 h-3.5" />
                <span>Generatore AI Integrato</span>
              </div>
              <h3 className="text-lg sm:text-xl font-extrabold text-neutral-900 dark:text-[#ffffff] tracking-tight">
                Crea un nuovo reel partendo da una richiesta
              </h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
                Scrivi in italiano cosa vuoi promuovere (ad esempio la tua offerta per le società TAV o una gara specifica): l&apos;app genera scaletta, testi, caption, fotografie 9:16 e salva automaticamente il progetto in libreria.
              </p>
            </div>

            {/* Quick Presets */}
            <div className="space-y-2">
              <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Spunti rapidi:</span>
              <div className="flex flex-wrap gap-2">
                {AI_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setAiAudience(preset.audience);
                      setAiSlideCount(preset.slideCount);
                      setAiBrief(preset.brief);
                      setAiError(null);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-950 hover:bg-orange-50 dark:hover:bg-orange-950/30 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 text-xs font-semibold text-neutral-800 dark:text-neutral-200 transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                Descrivi il reel che vuoi creare
              </label>
              <textarea
                rows={4}
                value={aiBrief}
                onChange={(e) => {
                  setAiBrief(e.target.value);
                  setAiError(null);
                }}
                placeholder="Es. Crea un reel per le società di tiro a volo per spiegare quanto è facile pubblicare le gare sul calendario, avere la scheda campo con mappa e far seguire i risultati ai tiratori..."
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Pubblico target
                </label>
                <select
                  value={aiAudience}
                  onChange={(e) => setAiAudience(e.target.value as ReelAudience)}
                  className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none"
                >
                  {(Object.keys(AUDIENCE_LABELS) as ReelAudience[]).map((k) => (
                    <option key={k} value={k}>
                      {AUDIENCE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                  Numero di slide ({aiSlideCount})
                </label>
                <div className="inline-flex w-full p-1 rounded-xl bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800">
                  {[3, 4, 5, 6].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setAiSlideCount(n)}
                      className={`flex-1 py-2 rounded-lg text-xs font-bold font-mono transition-colors ${
                        aiSlideCount === n
                          ? 'bg-[#ffffff] dark:bg-neutral-800 text-[#c2410c] dark:text-[#fb923c] shadow-sm'
                          : 'text-neutral-600 dark:text-neutral-400'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <label className="flex items-start gap-3 p-4 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 cursor-pointer">
              <input
                type="checkbox"
                checked={aiGenerateImages}
                onChange={(e) => setAiGenerateImages(e.target.checked)}
                className="mt-0.5 accent-orange-600 w-4 h-4 rounded"
              />
              <div className="text-xs">
                <div className="font-bold text-neutral-900 dark:text-[#ffffff]">
                  Genera subito anche le {aiSlideCount} foto verticali 9:16
                </div>
                <div className="text-neutral-500 dark:text-neutral-400 mt-0.5">
                  {aiGenerateImages
                    ? `Costo stimato indicativo: ~${estimatedDeckCost} $ (circa 0,034 $ per foto).`
                    : 'Crea solo testi, scaletta e caption (potrai generare o caricare le foto una alla volta nell’editor).'}
                </div>
              </div>
            </label>

            {aiError && (
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{aiError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleGenerateDeck}
              disabled={isGeneratingDeck}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-orange-600 hover:bg-orange-700 dark:hover:bg-orange-500 text-white text-sm font-bold transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {isGeneratingDeck ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    {aiGenerateImages
                      ? `Generazione testi e ${aiSlideCount} foto in corso...`
                      : 'Generazione scaletta e testi...'}
                  </span>
                </>
              ) : (
                <>
                  <Wand2 className="w-4 h-4" />
                  <span>Genera Nuovo Reel e Salva</span>
                </>
              )}
            </button>
          </div>

          <div className="lg:col-span-4 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-4">
            <h4 className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">Come funziona</h4>
            <ol className="space-y-3 text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
              <li className="flex gap-2.5">
                <span className="font-mono font-bold text-[#c2410c] dark:text-[#fb923c] shrink-0">01</span>
                <span>L&apos;AI progetta il filo narrativo italiano (copertina, punti chiave, chiusura CTA), caption e hashtag.</span>
              </li>
              <li className="flex gap-2.5">
                <span className="font-mono font-bold text-[#c2410c] dark:text-[#fb923c] shrink-0">02</span>
                <span>Se attiva l&apos;opzione foto, crea sfondi editoriali coerenti 9:16 senza scritte o watermark.</span>
              </li>
              <li className="flex gap-2.5">
                <span className="font-mono font-bold text-[#c2410c] dark:text-[#fb923c] shrink-0">03</span>
                <span>Il reel viene subito salvato nella tua <strong>Libreria Salvata</strong> e aperto nell&apos;editor per eventuali ritocchi e download PNG.</span>
              </li>
            </ol>
          </div>
        </div>
      )}

      {/* TAB 3: LIBRERIA SALVATA */}
      {studioTab === 'library' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-extrabold text-neutral-900 dark:text-[#ffffff] tracking-tight">
                I tuoi reel salvati
              </h3>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                Richiama qualsiasi progetto salvato nel database per modificarlo, duplicarlo o riscaricare le slide PNG.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStudioTab('generate')}
              className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Nuovo reel con AI</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Built-in Starter template always accessible */}
            <div className="bg-[#ffffff] dark:bg-neutral-900 border border-dashed border-neutral-300 dark:border-neutral-700 rounded-2xl overflow-hidden flex flex-col">
              <div className="relative h-40 bg-neutral-950 overflow-hidden">
                <img
                  src={reelHookImg}
                  alt="Starter Tiratori"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-80"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                <span className="absolute top-3 left-3 font-mono text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-orange-600 text-white">
                  Modello Base
                </span>
                <div className="absolute bottom-3 left-3 right-3 text-white">
                  <div className="font-bold text-sm leading-tight">Lancio Tiratori — Starter</div>
                  <div className="text-[11px] text-neutral-300 font-mono mt-0.5">6 slide · Tiratori</div>
                </div>
              </div>
              <div className="p-4 flex items-center justify-between gap-2 mt-auto">
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400">Sempre disponibile</span>
                <button
                  type="button"
                  onClick={handleLoadStarterTemplate}
                  className="px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-900 dark:text-[#ffffff] text-xs font-bold"
                >
                  Apri
                </button>
              </div>
            </div>

            {isLoadingLibrary && savedProjects.length === 0 ? (
              <div className="sm:col-span-1 lg:col-span-2 flex items-center justify-center py-12 text-neutral-500 text-sm gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Caricamento libreria...</span>
              </div>
            ) : (
              savedProjects.map((item) => {
                const thumb = resolveSlideImage({
                  imageUrl: item.previewImageUrl,
                  builtinAssetKey: item.previewBuiltinKey,
                });
                const isActive = item.id === projectId;
                return (
                  <div
                    key={item.id}
                    className={`bg-[#ffffff] dark:bg-neutral-900 border rounded-2xl overflow-hidden flex flex-col transition-colors ${
                      isActive
                        ? 'border-orange-600 ring-2 ring-orange-600/15'
                        : 'border-neutral-200 dark:border-neutral-800'
                    }`}
                  >
                    <div className="relative h-40 bg-neutral-950 overflow-hidden">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover opacity-85"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-neutral-600">
                          <Film className="w-7 h-7" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                      <span className="absolute top-3 left-3 font-mono text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-black/70 text-white border border-white/15">
                        {AUDIENCE_LABELS[item.audience] || item.audience}
                      </span>
                      <div className="absolute bottom-3 left-3 right-3 text-white">
                        <div className="font-bold text-sm leading-tight truncate">{item.title}</div>
                        <div className="text-[11px] text-neutral-300 font-mono mt-0.5 tabular-nums">
                          {item.slideCount} slide · {new Date(item.updatedAt).toLocaleDateString('it-IT')}
                        </div>
                      </div>
                    </div>

                    <div className="p-3.5 flex items-center justify-between gap-2 mt-auto">
                      <button
                        type="button"
                        onClick={() => handleOpenProject(item.id)}
                        disabled={loadingProjectId === item.id}
                        className="px-3 py-1.5 rounded-lg bg-neutral-900 dark:bg-neutral-100 hover:bg-neutral-800 dark:hover:bg-white text-[#ffffff] dark:text-neutral-900 text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                      >
                        {loadingProjectId === item.id && <Loader2 className="w-3 h-3 animate-spin" />}
                        <span>{isActive ? 'Riapri' : 'Apri'}</span>
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDuplicateSavedProject(item)}
                          disabled={loadingProjectId === item.id}
                          title="Duplica progetto"
                          className="p-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white"
                        >
                          <CopyPlus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingProject(item)}
                          title="Elimina progetto"
                          className="p-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:text-red-600 dark:hover:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Delete confirmation modal (in-app, no window.confirm) */}
      {deletingProject && (
        <div
          className="fixed inset-0 z-[1300] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onMouseDown={handleBackdropMouseDown}
          onClick={(e) => handleBackdropClick(e, () => setDeletingProject(null))}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <h4 className="text-base font-bold text-neutral-900 dark:text-[#ffffff]">
                Eliminare questo reel?
              </h4>
              <button
                type="button"
                onClick={() => setDeletingProject(null)}
                className="text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              Stai per eliminare <strong>{deletingProject.title}</strong> dalla tua libreria salvata. L&apos;azione non è reversibile.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingProject(null)}
                className="px-4 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 text-xs font-semibold"
              >
                Annulla
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteProject}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
              >
                Elimina
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SocialReelStudio;
