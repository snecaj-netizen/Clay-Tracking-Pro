import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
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
} from 'lucide-react';
import reelHookImg from '../../src/assets/images/reel_hook_shooter_1797849467336.jpg';
import reelCalendarImg from '../../src/assets/images/reel_calendar_range_1797849467778.jpg';
import reelFieldsImg from '../../src/assets/images/reel_fields_map_1797849465627.jpg';
import reelStatsImg from '../../src/assets/images/reel_stats_target_1797849466144.jpg';
import reelCartridgesImg from '../../src/assets/images/reel_cartridges_stock_1797849466256.jpg';
import reelCtaImg from '../../src/assets/images/reel_cta_podium_1797849468175.jpg';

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
  layout: 'hero' | 'top-card' | 'bottom-focus' | 'center-stat' | 'cta';
  imageUrl: string;
  accentTone: 'orange' | 'amber';
  overlayStrength: number; // 0.35 - 0.85
}

interface SocialReelStudioProps {
  eventsCount?: number;
  societiesCount?: number;
  regionsCount?: number;
  disciplinesCount?: number;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const CANVAS_W = 1080;
const CANVAS_H = 1920;

const buildDefaultSlides = (
  eventsCount?: number,
  societiesCount?: number,
  regionsCount?: number
): ReelSlide[] => [
  {
    id: 'hook',
    fileName: '01_copertina_hook.png',
    shortLabel: 'Hook',
    durationSec: 2.5,
    timeRange: '00:00 – 00:02.5',
    eyebrow: 'TIRO A VOLO · APP GRATUITA',
    headline: 'Tutto il tuo mondo',
    highlightLine: 'in una sola app.',
    body: 'Calendario gare, campi, medie personali e cartucce sempre con te in pedana.',
    ctaLabel: 'Scorri e scopri →',
    layout: 'hero',
    imageUrl: reelHookImg,
    accentTone: 'orange',
    overlayStrength: 0.56,
  },
  {
    id: 'calendar',
    fileName: '02_calendario_gare.png',
    shortLabel: 'Gare',
    durationSec: 2.5,
    timeRange: '00:02.5 – 00:05.0',
    eyebrow: 'CALENDARIO SEMPRE AGGIORNATO',
    headline: 'Non perdere',
    highlightLine: 'nessuna gara.',
    body: 'Filtra per regione, disciplina e data. Salva le tue tappe e trova il campo in un tap.',
    metricValue: eventsCount && eventsCount > 0 ? `${eventsCount}+` : 'LIVE',
    metricLabel: 'gare e date in calendario',
    layout: 'bottom-focus',
    imageUrl: reelCalendarImg,
    accentTone: 'orange',
    overlayStrength: 0.58,
  },
  {
    id: 'fields',
    fileName: '03_mappa_campi.png',
    shortLabel: 'Campi',
    durationSec: 2.5,
    timeRange: '00:05.0 – 00:07.5',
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
    metricLabel: societiesCount && societiesCount > 50 ? 'società mappate in Italia' : 'campi e indicazioni stradali',
    layout: 'top-card',
    imageUrl: reelFieldsImg,
    accentTone: 'orange',
    overlayStrength: 0.55,
  },
  {
    id: 'stats',
    fileName: '04_statistiche_performance.png',
    shortLabel: 'Medie',
    durationSec: 2.5,
    timeRange: '00:07.5 – 00:10.0',
    eyebrow: 'STORICO & ANALISI',
    headline: 'Trasforma ogni',
    highlightLine: 'serie in progresso.',
    body: 'Registra gare e allenamenti, segui le medie per disciplina e individua subito dove migliorare.',
    metricValue: '24,2',
    metricLabel: 'esempio media serie / 25',
    layout: 'center-stat',
    imageUrl: reelStatsImg,
    accentTone: 'orange',
    overlayStrength: 0.48,
  },
  {
    id: 'warehouse',
    fileName: '05_magazzino_cartucce.png',
    shortLabel: 'Cartucce',
    durationSec: 2.5,
    timeRange: '00:10.0 – 00:12.5',
    eyebrow: 'MAGAZZINO PERSONALE',
    headline: 'Scorte e costi',
    highlightLine: 'sempre sotto controllo.',
    body: 'Tieni traccia di piombo, grammatura, lotti e scatole disponibili prima di ogni weekend di gara.',
    metricValue: '100%',
    metricLabel: 'tracciabilità dei tuoi lotti',
    layout: 'bottom-focus',
    imageUrl: reelCartridgesImg,
    accentTone: 'amber',
    overlayStrength: 0.52,
  },
  {
    id: 'cta',
    fileName: '06_call_to_action.png',
    shortLabel: 'CTA',
    durationSec: 2.5,
    timeRange: '00:12.5 – 00:15.0',
    eyebrow: 'FATTA PER CHI AMA LA PEDANA',
    headline: 'Entra in',
    highlightLine: 'Clay Performance.',
    body: 'Scopri il calendario, esplora i campi e porta la tua preparazione al livello successivo.',
    ctaLabel: 'Provala ora · Link in bio',
    layout: 'cta',
    imageUrl: reelCtaImg,
    accentTone: 'orange',
    overlayStrength: 0.58,
  },
];

const SLIDE_ICONS: Record<string, React.ReactNode> = {
  hook: <Sparkles className="w-3.5 h-3.5" />,
  calendar: <Calendar className="w-3.5 h-3.5" />,
  fields: <MapPin className="w-3.5 h-3.5" />,
  stats: <TrendingUp className="w-3.5 h-3.5" />,
  warehouse: <Package className="w-3.5 h-3.5" />,
  cta: <Award className="w-3.5 h-3.5" />,
};

const REEL_CAPTION = `Sei tiratore? Da oggi non ti servono più appunti, chat sparse e fogli sparsi. 🎯

Con Clay Performance hai in tasca tutto quello che ti serve per vivere la stagione al meglio:
• Calendario gare sempre aggiornato per regione e disciplina
• Mappa dei campi TAV con info e navigazione diretta
• Storico gare, allenamenti e medie personali in un colpo d'occhio
• Gestione del magazzino cartucce e delle scorte

Provala subito dal link in bio e condividila con la tua squadra!

#tiroavolo #clayshooting #fossaolimpica #trap #compaksporting #sporting #skeet #tiratori #fitav #clayperformance`;

const REEL_EDIT_GUIDE = `GUIDA RAPIDA REEL (15 secondi — formato 9:16)

1. Apri Instagram Reels, TikTok o CapCut e importa le 6 immagini PNG in ordine (da 01 a 06).
2. Imposta ogni immagine su 2,5 secondi (totale: 15 secondi esatti).
3. Aggiungi un leggero movimento "Zoom lento / Ken Burns" su ogni foto per renderla dinamica.
4. Scegli una transizione pulita e veloce (Dissolvenza 0,2s o Taglio secco sul ritmo).
5. Aggiungi una base musicale energica/epica in tendenza al 15–25% di volume.
6. Incolla la caption e gli hashtag già pronti e pubblica!`;

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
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

function drawBrandMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number
) {
  const scale = size / 512;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Orange rounded square
  drawRoundedRect(ctx, 0, 0, 512, 512, 128);
  ctx.fillStyle = '#ea580c';
  ctx.fill();

  // Outer ring
  ctx.beginPath();
  ctx.arc(256, 256, 200, 0, Math.PI * 2);
  ctx.lineWidth = 40;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  // Inner ring
  ctx.beginPath();
  ctx.arc(256, 256, 120, 0, Math.PI * 2);
  ctx.lineWidth = 40;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  // Center dot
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
      // ignore font loading failures
    }
  }

  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const accent = slide.accentTone === 'amber' ? '#f59e0b' : '#fb923c';
  const accentSolid = slide.accentTone === 'amber' ? '#d97706' : '#ea580c';

  // 1. Background image cover-fit
  ctx.fillStyle = '#0a0a0a';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  try {
    const img = await loadImage(slide.imageUrl);
    const scale = Math.max(CANVAS_W / img.width, CANVAS_H / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const offsetX = (CANVAS_W - drawW) / 2;
    const offsetY = (CANVAS_H - drawH) / 2;
    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
  } catch {
    // subtle fallback gradient
    const fb = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    fb.addColorStop(0, '#171717');
    fb.addColorStop(1, '#0a0a0a');
    ctx.fillStyle = fb;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  }

  // 2. Editorial dark gradient scrims tailored to layout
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

  // Subtle global vignette for cohesion
  const vig = ctx.createRadialGradient(
    CANVAS_W / 2,
    CANVAS_H * 0.45,
    300,
    CANVAS_W / 2,
    CANVAS_H * 0.5,
    1180
  );
  vig.addColorStop(0, 'rgba(10, 10, 10, 0)');
  vig.addColorStop(1, 'rgba(10, 10, 10, 0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // 3. Top Story/Reel Progress Segments + Header lockup (inside safe margin)
  const padX = 76;
  const barY = 128;
  const barGap = 12;
  const barTotalW = CANVAS_W - padX * 2;
  const segW = (barTotalW - barGap * (totalSlides - 1)) / totalSlides;
  for (let i = 0; i < totalSlides; i++) {
    const sx = padX + i * (segW + barGap);
    drawRoundedRect(ctx, sx, barY, segW, 6, 3);
    ctx.fillStyle = i <= slideIndex ? '#ffffff' : 'rgba(255,255,255,0.28)';
    ctx.fill();
  }

  // Brand lockup top left + slide counter top right
  drawBrandLockup(ctx, padX, barY + 34, 48, 28, accent, false);

  const counterText = `${String(slideIndex + 1).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}`;
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(counterText, CANVAS_W - padX, barY + 58);

  // 4. Layout Content Blocks
  const maxTextW = CANVAS_W - padX * 2;

  const drawEyebrow = (text: string, x: number, y: number, align: CanvasTextAlign = 'left') => {
    ctx.save();
    ctx.font = '700 23px "JetBrains Mono", monospace';
    ctx.fillStyle = accent;
    ctx.textAlign = align;
    ctx.textBaseline = 'top';
    ctx.letterSpacing = '3px';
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

    // Accent bar inside left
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

    // Lower stat card + body
    const cardY = 1245;
    if (slide.metricValue) {
      drawMetricCard(padX, cardY, maxTextW);
    }
    drawBody(slide.body, padX, cardY + 184, 33, maxTextW - 20);
  } else if (slide.layout === 'cta') {
    // Centered strong brand closing card
    const blockY = 1140;
    drawBrandLockup(ctx, CANVAS_W / 2, blockY, 72, 42, accent, true);
    drawEyebrow(slide.eyebrow, CANVAS_W / 2, blockY + 114, 'center');
    const afterH = drawHeadlineBlock(blockY + 162, 84, 'center', CANVAS_W / 2);
    const afterB = drawBody(slide.body, CANVAS_W / 2, afterH + 20, 32, maxTextW - 80, 'center');
    if (slide.ctaLabel) {
      drawCtaButton(slide.ctaLabel, CANVAS_W / 2, Math.min(afterB + 40, CANVAS_H - 245), true);
    }
  } else {
    // bottom-focus (calendar & warehouse)
    const startY = 1135;
    drawEyebrow(slide.eyebrow, padX, startY);
    const afterH = drawHeadlineBlock(startY + 46, 82);
    const afterB = drawBody(slide.body, padX, afterH + 20, 33, maxTextW - 20);
    if (slide.metricValue) {
      drawMetricCard(padX, Math.min(afterB + 32, CANVAS_H - 350), maxTextW);
    }
  }

  // Subtle bottom safe-zone footer signature on non-CTA slides
  if (slide.layout !== 'cta') {
    ctx.font = '600 22px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CLAY PERFORMANCE  ·  PER I TIRATORI', CANVAS_W / 2, CANVAS_H - 110);
  }
}

export const SocialReelStudio: React.FC<SocialReelStudioProps> = ({
  eventsCount,
  societiesCount,
  regionsCount,
  onNotify,
}) => {
  const defaultSlides = useMemo(
    () => buildDefaultSlides(eventsCount, societiesCount, regionsCount),
    [eventsCount, societiesCount, regionsCount]
  );

  const [slides, setSlides] = useState<ReelSlide[]>(defaultSlides);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [showSafeZone, setShowSafeZone] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<'caption' | 'guide' | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeSlide = slides[selectedIndex] || slides[0];
  const totalDuration = useMemo(
    () => slides.reduce((sum, s) => sum + s.durationSec, 0),
    [slides]
  );

  // Sync live metrics into defaults only when user hasn't edited that slide? Keep simple: initial render is fine, reset button refreshes live counts.
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !activeSlide) return;
    let cancelled = false;
    renderSlideToCanvas(canvas, activeSlide, selectedIndex, slides.length).catch(() => {
      if (!cancelled) onNotify?.('Errore nel rendering dell’anteprima', 'error');
    });
    return () => {
      cancelled = true;
    };
  }, [activeSlide, selectedIndex, slides.length, onNotify]);

  const updateSlideField = useCallback(
    <K extends keyof ReelSlide>(field: K, value: ReelSlide[K]) => {
      setSlides((prev) =>
        prev.map((slide, idx) => (idx === selectedIndex ? { ...slide, [field]: value } : slide))
      );
    },
    [selectedIndex]
  );

  const handleResetSlide = () => {
    const fresh = defaultSlides[selectedIndex];
    if (!fresh) return;
    setSlides((prev) => prev.map((s, idx) => (idx === selectedIndex ? { ...fresh } : s)));
    onNotify?.('Slide ripristinata ai testi originali', 'info');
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
        setExportProgress(`Download slide ${i + 1} di ${slides.length}...`);
        await downloadCanvasAsPng(slides[i], i);
        await new Promise((r) => setTimeout(r, 380));
      }
      onNotify?.('Tutte le 6 slide PNG sono state scaricate', 'success');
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
        onNotify?.(
          type === 'caption' ? 'Caption e hashtag copiati' : 'Guida montaggio copiata',
          'success'
        );
        setTimeout(() => setCopiedId((prev) => (prev === type ? null : prev)), 2000);
      })
      .catch(() => onNotify?.('Impossibile copiare negli appunti', 'error'));
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-4 sm:pb-5 border-b border-neutral-200 dark:border-neutral-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-[#c2410c] dark:text-[#fb923c] mb-1.5">
            <Film className="w-3.5 h-3.5" />
            <span>Kit Social · Reel per Tiratori · 9:16 (1080×1920)</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-neutral-900 dark:text-[#ffffff] tracking-tight">
            Generatore Slide per Reel
          </h2>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1 max-w-2xl">
            6 immagini verticali statiche ad alta risoluzione pronte da importare in Instagram Reels, TikTok, Shorts o CapCut. Personalizza i testi se vuoi e scaricale in PNG.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleDownloadCurrent}
            disabled={isExporting}
            className="px-4 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-900 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-[#ffffff] text-xs font-semibold transition-colors flex items-center gap-2 disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5 text-[#c2410c] dark:text-[#fb923c]" />
            <span>Scarica Slide {selectedIndex + 1}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadAll}
            disabled={isExporting}
            className="px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 dark:hover:bg-orange-500 text-white text-xs font-bold transition-colors flex items-center gap-2 disabled:opacity-60"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{exportProgress || 'Scarica Tutte (6 PNG)'}</span>
          </button>
        </div>
      </div>

      {/* Slide Strip */}
      <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
            Sequenza del Reel ({slides.length} slide)
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs font-mono text-neutral-500 dark:text-neutral-400 tabular-nums">
            <Clock className="w-3.5 h-3.5" />
            Totale consigliato: {totalDuration.toFixed(1).replace('.', ',')}s
          </span>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
          {slides.map((slide, idx) => {
            const active = idx === selectedIndex;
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
                <div className="relative aspect-[9/12] overflow-hidden bg-neutral-950">
                  <img
                    src={slide.imageUrl}
                    alt={slide.shortLabel}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover opacity-85 group-hover:opacity-100 transition-opacity"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
                  <span className="absolute top-1.5 left-1.5 font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-black/65 text-white tabular-nums">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center gap-1 text-white">
                    <span className="text-[#fb923c]">{SLIDE_ICONS[slide.id]}</span>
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
              <canvas
                ref={previewCanvasRef}
                className="w-full h-full block object-contain"
              />

              {/* Optional Instagram/TikTok Safe Zone Guide (preview only, never exported) */}
              {showSafeZone && (
                <div className="pointer-events-none absolute inset-0">
                  <div className="absolute top-0 left-0 right-0 h-[11%] bg-red-500/20 border-b border-dashed border-red-400 flex items-end justify-center pb-1">
                    <span className="text-[9px] font-mono font-bold uppercase text-red-100">
                      Area UI superiore
                    </span>
                  </div>
                  <div className="absolute bottom-0 left-0 right-0 h-[16%] bg-red-500/20 border-t border-dashed border-red-400 flex items-start justify-center pt-1">
                    <span className="text-[9px] font-mono font-bold uppercase text-red-100">
                      Area nome utente &amp; caption
                    </span>
                  </div>
                  <div className="absolute top-[42%] bottom-[16%] right-0 w-[13%] bg-red-500/15 border-l border-dashed border-red-400 flex items-center justify-center">
                    <span className="text-[8px] font-mono font-bold uppercase text-red-100 -rotate-90 whitespace-nowrap">
                      Icone social
                    </span>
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

        {/* Editor & Social Copy */}
        <div className="xl:col-span-7 space-y-5">
          {/* Slide Customization Form */}
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-neutral-200 dark:border-neutral-800">
              <div>
                <h3 className="text-base font-bold text-neutral-900 dark:text-[#ffffff] flex items-center gap-2">
                  <span>Slide {selectedIndex + 1}: {activeSlide.shortLabel}</span>
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 font-mono tabular-nums">
                  {activeSlide.timeRange} · file: {activeSlide.fileName}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-950 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Cambia Foto</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleUploadBg}
                />
                <button
                  type="button"
                  onClick={handleResetSlide}
                  className="px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-950 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 text-xs font-semibold flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Ripristina</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

              {(activeSlide.layout === 'hero' || activeSlide.layout === 'cta') ? (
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

          {/* Ready-to-paste Caption & Reel Assembly Guide */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">
                  Caption &amp; Hashtag
                </h4>
                <button
                  type="button"
                  onClick={() => handleCopyText('caption', REEL_CAPTION)}
                  className="px-2.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-950 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5"
                >
                  {copiedId === 'caption' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Copiato</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copia</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400 whitespace-pre-wrap font-sans bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3 max-h-56 overflow-y-auto">
                {REEL_CAPTION}
              </pre>
            </div>

            <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">
                  Come creare il Reel (15s)
                </h4>
                <button
                  type="button"
                  onClick={() => handleCopyText('guide', REEL_EDIT_GUIDE)}
                  className="px-2.5 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-950 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5"
                >
                  {copiedId === 'guide' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Copiato</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copia</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400 whitespace-pre-wrap font-sans bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3 max-h-56 overflow-y-auto">
                {REEL_EDIT_GUIDE}
              </pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SocialReelStudio;
