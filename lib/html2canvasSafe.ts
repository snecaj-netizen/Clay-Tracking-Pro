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

// html2canvas internally calls window.getComputedStyle(clonedElement, null) on the *main* window.
// Temporarily wrap window.getComputedStyle while captures are in flight so html2canvas can NEVER
// receive oklch / oklab / lch / lab / color-mix / `in oklab` on any browser or element.
let activeCaptures = 0;
let originalMainGetComputedStyle: typeof window.getComputedStyle | null = null;

const acquireGetComputedStylePatch = () => {
  if (typeof window === 'undefined') return;
  if (activeCaptures === 0) {
    originalMainGetComputedStyle = window.getComputedStyle;
    const orig = originalMainGetComputedStyle;
    window.getComputedStyle = ((el: Element, pseudo?: string | null) => {
      const cs = orig.call(window, el, pseudo);
      return wrapStyleDeclaration(cs);
    }) as typeof window.getComputedStyle;
  }
  activeCaptures++;
};

const releaseGetComputedStylePatch = () => {
  if (typeof window === 'undefined') return;
  activeCaptures = Math.max(0, activeCaptures - 1);
  if (activeCaptures === 0 && originalMainGetComputedStyle) {
    window.getComputedStyle = originalMainGetComputedStyle;
    originalMainGetComputedStyle = null;
  }
};

/**
 * Wrapper around html2canvas that converts Tailwind v4 oklch/oklab/color-mix colors
 * and gradient interpolation hints to rgb()/rgba() inside both the cloned document
 * and html2canvas's getComputedStyle reads.
 */
export const captureElementToCanvas = async (
  element: HTMLElement,
  options: Partial<Options> = {}
): Promise<HTMLCanvasElement> => {
  const { default: html2canvas } = await import('html2canvas');
  const userOnClone = options.onclone;

  acquireGetComputedStylePatch();
  try {
    return await html2canvas(element, {
      ...options,
      onclone: (clonedDoc, clonedEl) => {
        sanitizeClonedDocumentColors(clonedDoc, clonedEl);
        userOnClone?.(clonedDoc, clonedEl);
      },
    });
  } finally {
    releaseGetComputedStylePatch();
  }
};
