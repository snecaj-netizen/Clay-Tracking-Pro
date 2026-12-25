import type { Options } from 'html2canvas';

const UNSUPPORTED_COLOR_FN_RE = /\b(?:oklch|oklab|lch|lab|color-mix|color)\s*\(/i;
const GRADIENT_INTERPOLATION_RE = /\s+in\s+(?:oklab|oklch|lab|lch|srgb-linear|display-p3)\b/i;
const FN_NAME_RE = /(?:^|[^a-zA-Z0-9_-])(oklch|oklab|lch|lab|color-mix|color)\s*\(/gi;

const COLOR_STYLE_PROPS: Array<[camel: string, kebab: string]> = [
  ['color', 'color'],
  ['backgroundColor', 'background-color'],
  ['backgroundImage', 'background-image'],
  ['borderTopColor', 'border-top-color'],
  ['borderRightColor', 'border-right-color'],
  ['borderBottomColor', 'border-bottom-color'],
  ['borderLeftColor', 'border-left-color'],
  ['outlineColor', 'outline-color'],
  ['textDecorationColor', 'text-decoration-color'],
  ['boxShadow', 'box-shadow'],
  ['textShadow', 'text-shadow'],
  ['fill', 'fill'],
  ['stroke', 'stroke'],
  ['caretColor', 'caret-color'],
  ['columnRuleColor', 'column-rule-color'],
  ['webkitTextStrokeColor', '-webkit-text-stroke-color'],
];

const hasUnsupportedColorSyntax = (cssText: unknown): cssText is string =>
  typeof cssText === 'string' &&
  cssText.length > 0 &&
  (UNSUPPORTED_COLOR_FN_RE.test(cssText) || GRADIENT_INTERPOLATION_RE.test(cssText));

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

const linearToSrgbByte = (c: number): number => {
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(Math.max(0, c), 1 / 2.4) - 0.055;
  return Math.round(clamp01(v) * 255);
};

const formatRgba = (r: number, g: number, b: number, alpha = 1): string => {
  const a = clamp01(alpha);
  return a >= 0.9999 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(4))})`;
};

const parseCssNumberOrPercent = (token: string | undefined, percentScale = 1): number => {
  if (!token) return 0;
  const t = token.trim().toLowerCase();
  if (t === 'none') return 0;
  if (t.endsWith('%')) {
    const n = parseFloat(t.slice(0, -1));
    return Number.isFinite(n) ? (n / 100) * percentScale : 0;
  }
  const n = parseFloat(t);
  return Number.isFinite(n) ? n : 0;
};

const parseHueDegrees = (token: string | undefined): number => {
  if (!token) return 0;
  const t = token.trim().toLowerCase();
  if (t === 'none') return 0;
  if (t.endsWith('deg')) return parseFloat(t.slice(0, -3)) || 0;
  if (t.endsWith('rad')) return ((parseFloat(t.slice(0, -3)) || 0) * 180) / Math.PI;
  if (t.endsWith('grad')) return (parseFloat(t.slice(0, -4)) || 0) * 0.9;
  if (t.endsWith('turn')) return (parseFloat(t.slice(0, -4)) || 0) * 360;
  return parseFloat(t) || 0;
};

const oklabToRgba = (L: number, a: number, b: number, alpha = 1): string => {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const r = linearToSrgbByte(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const g = linearToSrgbByte(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const bl = linearToSrgbByte(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
  return formatRgba(r, g, bl, alpha);
};

const tryParseOklabOrOklch = (expr: string): string | null => {
  const match = expr.trim().match(/^(oklch|oklab)\(([\s\S]*)\)$/i);
  if (!match) return null;
  const fn = match[1].toLowerCase();
  const body = match[2].trim();

  // Split optional "/ alpha"
  const [channelsPart, alphaPart] = body.split('/').map((s) => s.trim());
  const parts = channelsPart.split(/\s+/).filter(Boolean);
  if (parts.length < 3) return null;

  const alpha = alphaPart ? parseCssNumberOrPercent(alphaPart, 1) : 1;
  const L = parseCssNumberOrPercent(parts[0], 1);

  if (fn === 'oklab') {
    const a = parseCssNumberOrPercent(parts[1], 0.4);
    const b = parseCssNumberOrPercent(parts[2], 0.4);
    return oklabToRgba(L, a, b, alpha);
  }

  // oklch
  const C = parseCssNumberOrPercent(parts[1], 0.4);
  const Hdeg = parseHueDegrees(parts[2]);
  const rad = (Hdeg * Math.PI) / 180;
  return oklabToRgba(L, C * Math.cos(rad), C * Math.sin(rad), alpha);
};

let probeCtx: CanvasRenderingContext2D | null = null;
const colorCache = new Map<string, string>();

const getProbeCtx = (): CanvasRenderingContext2D | null => {
  if (probeCtx) return probeCtx;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  probeCtx = canvas.getContext('2d', { willReadFrequently: true });
  return probeCtx;
};

const resolveColorExpr = (expr: string): string => {
  const key = expr.trim();
  const cached = colorCache.get(key);
  if (cached) return cached;

  // 1. Exact pure-JS conversion for oklab() and oklch() (works on every browser/WebKit version)
  const direct = tryParseOklabOrOklch(key);
  if (direct) {
    colorCache.set(key, direct);
    return direct;
  }

  // 2. Canvas pixel readback fallback for lch(), lab(), color(), color-mix()
  const ctx = getProbeCtx();
  if (ctx) {
    try {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = 'rgba(0, 0, 0, 0)';
      ctx.fillStyle = key;
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      const resolved = formatRgba(data[0], data[1], data[2], data[3] / 255);
      colorCache.set(key, resolved);
      return resolved;
    } catch {
      // fall through
    }
  }

  const fallback = 'rgba(0, 0, 0, 0)';
  colorCache.set(key, fallback);
  return fallback;
};

/**
 * Replaces nested modern CSS color functions (oklch, oklab, lch, lab, color-mix, color)
 * and Tailwind v4 gradient interpolation hints (`in oklab`) with html2canvas-safe rgb()/rgba().
 */
const replaceUnsupportedColors = (cssText: string): string => {
  if (!hasUnsupportedColorSyntax(cssText)) return cssText;

  let result = '';
  let cursor = 0;

  while (cursor < cssText.length) {
    FN_NAME_RE.lastIndex = cursor;
    const match = FN_NAME_RE.exec(cssText);
    if (!match) {
      result += cssText.slice(cursor);
      break;
    }

    const fullMatch = match[0];
    const fnName = match[1];
    const trailingAfterName = fullMatch.slice(fullMatch.toLowerCase().lastIndexOf(fnName.toLowerCase()) + fnName.length);
    const fnStart = match.index + fullMatch.length - fnName.length - trailingAfterName.length;
    const openParenIdx = cssText.indexOf('(', fnStart);
    if (openParenIdx === -1) {
      result += cssText.slice(cursor);
      break;
    }

    // Balance parentheses to handle nested color-mix(in oklab, oklch(...) 50%, transparent)
    let depth = 0;
    let endIdx = -1;
    for (let i = openParenIdx; i < cssText.length; i++) {
      if (cssText[i] === '(') depth++;
      else if (cssText[i] === ')') {
        depth--;
        if (depth === 0) {
          endIdx = i;
          break;
        }
      }
    }

    if (endIdx === -1) {
      result += cssText.slice(cursor);
      break;
    }

    const expr = cssText.slice(fnStart, endIdx + 1);
    result += cssText.slice(cursor, fnStart);
    result += resolveColorExpr(expr);
    cursor = endIdx + 1;
  }

  return result.replace(/\s+in\s+(?:oklab|oklch|lab|lch|srgb-linear|display-p3)\b/gi, '');
};

const wrapStyleDeclaration = (cs: CSSStyleDeclaration): CSSStyleDeclaration => {
  return new Proxy(cs, {
    get(target, prop, receiver) {
      if (prop === 'getPropertyValue') {
        return (property: string) => {
          const val = target.getPropertyValue(property);
          return hasUnsupportedColorSyntax(val) ? replaceUnsupportedColors(val) : val;
        };
      }
      const val = Reflect.get(target, prop, receiver === cs ? target : target);
      if (typeof val === 'function') {
        return val.bind(target);
      }
      if (typeof val === 'string' && hasUnsupportedColorSyntax(val)) {
        return replaceUnsupportedColors(val);
      }
      return val;
    },
  });
};

const sanitizeClonedDocumentColors = (clonedDoc: Document, clonedEl: HTMLElement) => {
  // 1. Rewrite inline <style> tags (covers Vite dev styles, custom properties, pseudo-elements)
  const styleTags = Array.from(clonedDoc.querySelectorAll('style'));
  for (const styleTag of styleTags) {
    const raw = styleTag.textContent || '';
    if (hasUnsupportedColorSyntax(raw)) {
      styleTag.textContent = replaceUnsupportedColors(raw);
    }
  }

  // 2. Replace same-origin <link rel="stylesheet"> tags (covers production builds)
  const linkTags = Array.from(clonedDoc.querySelectorAll('link[rel="stylesheet"]'));
  for (const link of linkTags) {
    try {
      const sheet = (link as HTMLLinkElement).sheet;
      const rules = sheet?.cssRules;
      if (!rules) continue;
      let combined = '';
      let needsRewrite = false;
      for (let i = 0; i < rules.length; i++) {
        const text = rules[i].cssText;
        if (hasUnsupportedColorSyntax(text)) needsRewrite = true;
        combined += text + '\n';
      }
      if (needsRewrite) {
        const styleEl = clonedDoc.createElement('style');
        styleEl.textContent = replaceUnsupportedColors(combined);
        link.replaceWith(styleEl);
      }
    } catch {
      // Skip cross-origin stylesheets (Google Fonts / FontAwesome CDN)
    }
  }

  // 3. Inline-normalize every element in clonedEl (plus html, body, ancestors) using !important
  //    Avoid instanceof checks so cross-iframe elements in Safari/WebKit are never skipped.
  const win = clonedDoc.defaultView || window;
  const targets: any[] = [clonedDoc.documentElement, clonedDoc.body, clonedEl];
  clonedEl.querySelectorAll('*').forEach((node) => targets.push(node));

  let parent = clonedEl.parentElement;
  while (parent && parent !== clonedDoc.body && parent !== clonedDoc.documentElement) {
    targets.push(parent);
    parent = parent.parentElement;
  }

  for (const el of targets) {
    if (!el || !el.style || typeof el.style.setProperty !== 'function') continue;

    // Sanitize inline style attribute first
    if (typeof el.style.cssText === 'string' && hasUnsupportedColorSyntax(el.style.cssText)) {
      el.style.cssText = replaceUnsupportedColors(el.style.cssText);
    }

    let computed: CSSStyleDeclaration;
    try {
      computed = win.getComputedStyle(el);
    } catch {
      continue;
    }

    for (const [camel, kebab] of COLOR_STYLE_PROPS) {
      let val: unknown;
      try {
        val = (computed as any)[camel];
      } catch {
        continue;
      }
      if (hasUnsupportedColorSyntax(val)) {
        try {
          el.style.setProperty(kebab, replaceUnsupportedColors(val), 'important');
        } catch {
          // Ignore read-only properties
        }
      }
    }
  }
};

const HTML2CANVAS_PROBE_IMG_SRC =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const parseObjectPositionAxis = (token: string | undefined, axis: 'x' | 'y'): number => {
  if (!token) return 0.5;
  const t = token.trim().toLowerCase();
  if (axis === 'x') {
    if (t === 'left') return 0;
    if (t === 'right') return 1;
    if (t === 'center') return 0.5;
  } else {
    if (t === 'top') return 0;
    if (t === 'bottom') return 1;
    if (t === 'center') return 0.5;
  }
  if (t.endsWith('%')) {
    const n = parseFloat(t.slice(0, -1));
    return Number.isFinite(n) ? clamp01(n / 100) : 0.5;
  }
  return 0.5;
};

/**
 * html2canvas does not support CSS object-fit: cover on <img> elements and stretches
 * non-matching aspect ratios to fill the box. Emulate cover cropping using an overflow-hidden
 * wrapper and explicit absolute positioning — works even for cross-origin images without
 * touching canvas.toDataURL.
 */
const emulateObjectFitCover = (
  origRoot: HTMLElement,
  clonedDoc: Document,
  clonedRoot: HTMLElement,
  realGetComputedStyle: typeof window.getComputedStyle
) => {
  const origImgs = Array.from(origRoot.querySelectorAll('img'));
  const clonedImgs = Array.from(clonedRoot.querySelectorAll('img'));
  const count = Math.min(origImgs.length, clonedImgs.length);

  for (let i = 0; i < count; i++) {
    const origImg = origImgs[i];
    const clonedImg = clonedImgs[i];
    if (!origImg.complete || origImg.naturalWidth <= 0 || origImg.naturalHeight <= 0) continue;

    let origComputed: CSSStyleDeclaration;
    try {
      origComputed = realGetComputedStyle.call(window, origImg);
    } catch {
      continue;
    }

    if (origComputed.objectFit !== 'cover') continue;

    const boxW = origImg.clientWidth || origImg.getBoundingClientRect().width;
    const boxH = origImg.clientHeight || origImg.getBoundingClientRect().height;
    if (boxW <= 0 || boxH <= 0) continue;

    const natRatio = origImg.naturalWidth / origImg.naturalHeight;
    const boxRatio = boxW / boxH;
    if (Math.abs(natRatio - boxRatio) < 0.01) continue;

    const posParts = (origComputed.objectPosition || '50% 50%').trim().split(/\s+/);
    const posX = parseObjectPositionAxis(posParts[0], 'x');
    const posY = parseObjectPositionAxis(posParts[1] ?? posParts[0], 'y');

    let drawW: number;
    let drawH: number;
    let offsetX = 0;
    let offsetY = 0;

    if (natRatio > boxRatio) {
      drawH = boxH;
      drawW = boxH * natRatio;
      offsetX = (boxW - drawW) * posX;
    } else {
      drawW = boxW;
      drawH = boxW / natRatio;
      offsetY = (boxH - drawH) * posY;
    }

    const wrapper = clonedDoc.createElement('div');
    wrapper.style.setProperty('position', 'relative', 'important');
    wrapper.style.setProperty('display', 'block', 'important');
    wrapper.style.setProperty('width', `${boxW}px`, 'important');
    wrapper.style.setProperty('height', `${boxH}px`, 'important');
    wrapper.style.setProperty('overflow', 'hidden', 'important');
    wrapper.style.setProperty('flex-shrink', '0', 'important');
    wrapper.style.setProperty('border-radius', origComputed.borderRadius || '0px', 'important');

    const parent = clonedImg.parentNode;
    if (!parent) continue;
    parent.insertBefore(wrapper, clonedImg);
    wrapper.appendChild(clonedImg);

    clonedImg.style.setProperty('position', 'absolute', 'important');
    clonedImg.style.setProperty('left', `${offsetX}px`, 'important');
    clonedImg.style.setProperty('top', `${offsetY}px`, 'important');
    clonedImg.style.setProperty('width', `${drawW}px`, 'important');
    clonedImg.style.setProperty('height', `${drawH}px`, 'important');
    clonedImg.style.setProperty('max-width', 'none', 'important');
    clonedImg.style.setProperty('max-height', 'none', 'important');
    clonedImg.style.setProperty('min-width', '0', 'important');
    clonedImg.style.setProperty('min-height', '0', 'important');
    clonedImg.style.setProperty('margin', '0', 'important');
    clonedImg.style.setProperty('padding', '0', 'important');
    clonedImg.style.setProperty('object-fit', 'fill', 'important');
    clonedImg.style.setProperty('display', 'block', 'important');
  }
};

// html2canvas internally calls window.getComputedStyle(clonedElement, null) on the *main* window,
// and instantiates `new FontMetrics(document)` on the *main* document where Tailwind Preflight's
// `img { display: block; }` breaks the hidden 1x1 baseline probe image and shifts all text downward.
// Temporarily patch both while captures are in flight.
let activeCaptures = 0;
let originalMainGetComputedStyle: typeof window.getComputedStyle | null = null;
let fontMetricsFixStyleEl: HTMLStyleElement | null = null;

const acquireCapturePatches = () => {
  if (typeof window === 'undefined') return;
  if (activeCaptures === 0) {
    originalMainGetComputedStyle = window.getComputedStyle;
    const orig = originalMainGetComputedStyle;
    window.getComputedStyle = ((el: Element, pseudo?: string | null) => {
      const cs = orig.call(window, el, pseudo);
      return wrapStyleDeclaration(cs);
    }) as typeof window.getComputedStyle;

    fontMetricsFixStyleEl = document.createElement('style');
    fontMetricsFixStyleEl.setAttribute('data-html2canvas-metrics-fix', 'true');
    fontMetricsFixStyleEl.textContent = `
      body > div > img[src="${HTML2CANVAS_PROBE_IMG_SRC}"] {
        display: inline !important;
        vertical-align: baseline !important;
      }
    `;
    document.head.appendChild(fontMetricsFixStyleEl);
  }
  activeCaptures++;
};

const releaseCapturePatches = () => {
  if (typeof window === 'undefined') return;
  activeCaptures = Math.max(0, activeCaptures - 1);
  if (activeCaptures === 0) {
    if (originalMainGetComputedStyle) {
      window.getComputedStyle = originalMainGetComputedStyle;
      originalMainGetComputedStyle = null;
    }
    if (fontMetricsFixStyleEl) {
      fontMetricsFixStyleEl.remove();
      fontMetricsFixStyleEl = null;
    }
  }
};

export const isMobileUserAgent = (): boolean => {
  if (typeof navigator === 'undefined') return false;
  return (
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ||
    (navigator.maxTouchPoints > 1 && /Macintosh/i.test(navigator.userAgent || ''))
  );
};

export const waitForTwoFrames = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    } else {
      setTimeout(resolve, 32);
    }
  });

const computeSafeScale = (element: HTMLElement, requestedScale: number): number => {
  const isMobile = isMobileUserAgent();
  const rect = element.getBoundingClientRect();
  const width = Math.max(1, element.scrollWidth || rect.width || 480);
  const height = Math.max(1, element.scrollHeight || rect.height || 640);

  // Android Chrome / WebView can silently fail canvas.toBlob() or run out of memory at scale: 4
  let scale = Math.min(requestedScale, isMobile ? 2 : 3);
  const maxDim = isMobile ? 2560 : 4096;
  const maxArea = isMobile ? 4_000_000 : 12_000_000;

  if (width * scale > maxDim) scale = maxDim / width;
  if (height * scale > maxDim) scale = maxDim / height;
  if (width * height * scale * scale > maxArea) {
    scale = Math.sqrt(maxArea / (width * height));
  }

  return Math.max(1, Math.floor(scale * 100) / 100);
};

const dataUrlToBlob = (dataUrl: string): Blob | null => {
  try {
    const [header, base64] = dataUrl.split(',');
    if (!header || !base64) return null;
    const mimeMatch = header.match(/data:([^;]+)/i);
    const mime = mimeMatch ? mimeMatch[1] : 'image/png';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
};

export const canvasToPngBlob = async (canvas: HTMLCanvasElement): Promise<Blob> => {
  const blob = await new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), 'image/png');
    } catch {
      resolve(null);
    }
  });
  if (blob) return blob;

  // Fallback for Android WebViews / older browsers where canvas.toBlob returns null
  const dataUrl = canvas.toDataURL('image/png');
  const fallbackBlob = dataUrlToBlob(dataUrl);
  if (!fallbackBlob) throw new Error('Failed to encode generated image');
  return fallbackBlob;
};

export const downloadBlob = (blob: Blob, fileName: string): void => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Android Chrome / Safari abort downloads if the object URL is revoked synchronously
  setTimeout(() => URL.revokeObjectURL(url), 1500);
};

export const shareOrDownloadImage = async (params: {
  blob: Blob;
  fileName: string;
  title: string;
  text: string;
  mode: 'share' | 'download';
}): Promise<'shared' | 'downloaded' | 'cancelled' | 'fallback_downloaded'> => {
  const { blob, fileName, title, text, mode } = params;

  if (mode === 'download') {
    downloadBlob(blob, fileName);
    return 'downloaded';
  }

  let canShareFile = false;
  let file: File | null = null;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File !== 'undefined') {
      file = new File([blob], fileName, { type: 'image/png' });
      canShareFile =
        typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : true;
    }
  } catch {
    canShareFile = false;
  }

  if (canShareFile && file) {
    try {
      await navigator.share({ files: [file], title, text });
      return 'shared';
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return 'cancelled';
      }
      // On Android, transient user activation can expire during rendering (NotAllowedError);
      // fall back cleanly to downloading the PNG instead of showing a scary error alert.
      downloadBlob(blob, fileName);
      return 'fallback_downloaded';
    }
  }

  downloadBlob(blob, fileName);
  return 'fallback_downloaded';
};

/**
 * Wrapper around html2canvas that:
 * 1. Converts Tailwind v4 oklch/oklab/color-mix colors to rgb()/rgba()
 * 2. Fixes Tailwind Preflight's img { display: block } baseline bug in html2canvas FontMetrics
 * 3. Emulates CSS object-fit: cover on <img> elements without CORS canvas tainting
 * 4. Caps canvas resolution safely on mobile (Android/iOS) to prevent OOM / blank blobs
 * 5. Freezes CSS animations inside the cloned subtree
 */
export const captureElementToCanvas = async (
  element: HTMLElement,
  options: Partial<Options> = {}
): Promise<HTMLCanvasElement> => {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => setTimeout(resolve, 600)),
    ]);
  }

  const { default: html2canvas } = await import('html2canvas');
  const userOnClone = options.onclone;
  const requestedScale = typeof options.scale === 'number' ? options.scale : 3;
  const safeScale = computeSafeScale(element, requestedScale);

  acquireCapturePatches();
  const realGetComputedStyle = originalMainGetComputedStyle || window.getComputedStyle;
  try {
    return await html2canvas(element, {
      ...options,
      scale: safeScale,
      onclone: (clonedDoc, clonedEl) => {
        const freezeStyle = clonedDoc.createElement('style');
        freezeStyle.textContent = `
          *, *::before, *::after {
            animation: none !important;
            transition: none !important;
          }
          body > div > img[src="${HTML2CANVAS_PROBE_IMG_SRC}"] {
            display: inline !important;
            vertical-align: baseline !important;
          }
        `;
        clonedDoc.head.appendChild(freezeStyle);

        sanitizeClonedDocumentColors(clonedDoc, clonedEl);
        emulateObjectFitCover(element, clonedDoc, clonedEl, realGetComputedStyle);
        userOnClone?.(clonedDoc, clonedEl);
      },
    });
  } finally {
    releaseCapturePatches();
  }
};
