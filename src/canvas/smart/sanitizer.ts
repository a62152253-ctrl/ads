import DOMPurify from 'dompurify';

export interface DomPurifyLike {
  sanitize(dirty: string, config?: Record<string, unknown>): string;
}

const ALLOWED_HTML_TAGS = [
  'div',
  'span',
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'strong',
  'em',
  'b',
  'i',
  'u',
  's',
  'small',
  'code',
  'pre',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'section',
  'article',
  'header',
  'footer',
  'nav',
  'main',
  'aside',
  'label',
  'input',
  'button',
  'a',
  'img',
  'br',
  'hr',
  'blockquote',
  'dl',
  'dt',
  'dd',
  'figure',
  'figcaption',
  'mark',
  'progress',
  'meter',
];

const ALLOWED_HTML_SET = new Set(ALLOWED_HTML_TAGS);

const ALLOWED_HTML_ATTRS = [
  'class',
  'id',
  'title',
  'role',
  'aria-label',
  'aria-hidden',
  'type',
  'value',
  'placeholder',
  'readonly',
  'disabled',
  'checked',
  'href',
  'target',
  'rel',
  'src',
  'alt',
  'width',
  'height',
  'colspan',
  'rowspan',
  'min',
  'max',
  'style',
];

const FORBIDDEN_TAGS = [
  'script',
  'iframe',
  'object',
  'embed',
  'applet',
  'base',
  'meta',
  'link',
  'style',
  'svg',
  'math',
  'form',
  'textarea',
  'select',
  'noscript',
  'template',
];

export const WIDGET_SANDBOX_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; form-action 'none'; base-uri 'none';";

function resolvePurifier(): DomPurifyLike | null {
  const globalHook = (globalThis as { __EXCALI_DOMPURIFY__?: DomPurifyLike }).__EXCALI_DOMPURIFY__;
  if (globalHook && typeof globalHook.sanitize === 'function') {
    return globalHook;
  }
  const direct = DOMPurify as unknown as DomPurifyLike & ((win: unknown) => DomPurifyLike);
  if (direct && typeof direct.sanitize === 'function') {
    return direct;
  }
  if (typeof window !== 'undefined' && typeof direct === 'function') {
    try {
      const created = direct(window);
      if (created && typeof created.sanitize === 'function') {
        return created;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function sanitizeSafeUrlValue(rawValue: string, attrName: string): string | null {
  const trimmed = rawValue.trim().replace(/[\u0000-\u001f\u007f]/g, '');
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:text/html') ||
    lower.startsWith('data:application/') ||
    lower.startsWith('data:image/svg+xml')
  ) {
    return null;
  }
  if (attrName === 'src') {
    if (/^data:image\/(png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=]+$/i.test(trimmed)) {
      return trimmed;
    }
    return null;
  }
  if (attrName === 'href') {
    if (
      lower.startsWith('https://') ||
      lower.startsWith('http://') ||
      lower.startsWith('mailto:') ||
      lower.startsWith('#')
    ) {
      return trimmed;
    }
    return null;
  }
  return trimmed;
}

export function sanitizeInlineStyleValue(rawStyle: string): string {
  const declarations = rawStyle
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);
  const safe: string[] = [];

  for (const decl of declarations) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (!/^[a-z-]+$/.test(prop)) continue;
    if (
      prop === 'behavior' ||
      prop === '-moz-binding' ||
      /expression\s*\(|javascript\s*:|vbscript\s*:|url\s*\(/i.test(val)
    ) {
      continue;
    }
    safe.push(`${prop}: ${val}`);
  }

  return safe.join('; ');
}

function fallbackAllowlistSanitizeHtml(rawHtml: string): string {
  let clean = (rawHtml || '').replace(/\u0000/g, '');
  for (const tag of FORBIDDEN_TAGS) {
    const blockRe = new RegExp(`<\\s*${tag}\\b[^>]*>[\\s\\S]*?<\\s*\\/\\s*${tag}\\s*>`, 'gi');
    const selfRe = new RegExp(`<\\s*${tag}\\b[^>]*\\/?>`, 'gi');
    clean = clean.replace(blockRe, '').replace(selfRe, '');
  }

  // Allowlist remaining tags & attributes deterministically
  clean = clean.replace(/<\s*(\/?)\s*([a-z0-9-]+)([^>]*)>/gi, (full, slash, rawTag, rawAttrs) => {
    const tag = String(rawTag).toLowerCase();
    if (!ALLOWED_HTML_SET.has(tag)) return '';
    if (slash) return `</${tag}>`;

    const safeAttrs: string[] = [];
    const attrRe = /([a-z0-9:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/gi;
    let m: RegExpExecArray | null;
    while ((m = attrRe.exec(String(rawAttrs || ''))) !== null) {
      const attrName = m[1].toLowerCase();
      if (attrName.startsWith('on') || !ALLOWED_HTML_ATTRS.includes(attrName)) continue;
      const val = m[2] ?? m[3] ?? m[4] ?? '';
      if (attrName === 'href' || attrName === 'src') {
        const checked = sanitizeSafeUrlValue(val, attrName);
        if (!checked) continue;
        safeAttrs.push(`${attrName}="${checked.replace(/"/g, '&quot;')}"`);
      } else if (attrName === 'style') {
        const cleanStyle = sanitizeInlineStyleValue(val);
        if (cleanStyle) safeAttrs.push(`style="${cleanStyle.replace(/"/g, '&quot;')}"`);
      } else if (m[2] === undefined && m[3] === undefined && m[4] === undefined) {
        safeAttrs.push(attrName);
      } else {
        safeAttrs.push(`${attrName}="${val.replace(/"/g, '&quot;')}"`);
      }
    }
    const selfClose = /\/\s*>$/.test(full) ? ' /' : '';
    return `<${tag}${safeAttrs.length > 0 ? ` ${safeAttrs.join(' ')}` : ''}${selfClose}>`;
  });

  return clean;
}

/**
 * Sanitizes untrusted HTML using DOMPurify (browser DOM or JSDOM in tests),
 * combined with strict URL/inline-style verification and allowlist defense-in-depth.
 */
export function sanitizeHtmlWithDomPurify(rawHtml: string): string {
  const input = rawHtml || '';
  if (!input.trim()) return '';

  const purifier = resolvePurifier();
  if (!purifier) {
    return fallbackAllowlistSanitizeHtml(input);
  }

  let clean = purifier.sanitize(input, {
    ALLOWED_TAGS: ALLOWED_HTML_TAGS,
    ALLOWED_ATTR: ALLOWED_HTML_ATTRS,
    FORBID_TAGS: FORBIDDEN_TAGS,
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'onblur', 'srcdoc', 'formaction'],
    ALLOW_DATA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false,
    FORCE_BODY: true,
  });

  // Post-pass attribute hardening for href/src/style URLs
  clean = clean
    .replace(/(href|src)\s*=\s*(["'])([\s\S]*?)\2/gi, (_m, attr, quote, val) => {
      const checked = sanitizeSafeUrlValue(String(val), String(attr).toLowerCase());
      return checked ? `${attr}=${quote}${checked}${quote}` : '';
    })
    .replace(/style\s*=\s*(["'])([\s\S]*?)\1/gi, (_m, quote, val) => {
      const cleanedStyle = sanitizeInlineStyleValue(String(val));
      return cleanedStyle ? `style=${quote}${cleanedStyle}${quote}` : '';
    });

  return clean;
}

/**
 * Strict token/rule CSS sanitizer. Strips HTML breakouts, @import/@charset/@namespace/@font-face,
 * legacy script expressions, and external url(...) requests while keeping safe local styles.
 */
export function sanitizeCssStrictly(rawCss: string): string {
  if (!rawCss) return '';
  let clean = rawCss.replace(/\u0000/g, '');

  // Block closing style tags or embedded HTML
  clean = clean.replace(/<\s*\/?\s*style[^>]*>/gi, '');
  clean = clean.replace(/<[^>]+>/g, '');

  // Strip dangerous at-rules (@import, @charset, @namespace, @font-face)
  clean = clean.replace(/@(?:import|charset|namespace)\b[^;]*(;|$)/gi, '');
  clean = clean.replace(/@font-face\s*\{[\s\S]*?\}/gi, '');

  // Strip dangerous functions, protocols, and legacy bindings
  clean = clean.replace(/expression\s*\([^)]*\)/gi, '/*blocked*/');
  clean = clean.replace(/expression\s*\(/gi, '/*blocked*/(');
  clean = clean.replace(/(?:behavior|-moz-binding)\s*:[^;]*(;|$)/gi, '');
  clean = clean.replace(/(?:javascript|vbscript)\s*:[^;)"']*/gi, '');

  // Block external or SVG data url(...) in CSS; allow only safe raster data URIs
  clean = clean.replace(/url\s*\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (_full, _q, target) => {
    const t = String(target).trim();
    if (/^data:image\/(png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=]+$/i.test(t)) {
      return `url("${t}")`;
    }
    return 'none';
  });

  // Balance braces so malformed CSS cannot break out of host stylesheet
  let depth = 0;
  let balanced = '';
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '{') {
      depth += 1;
      balanced += ch;
    } else if (ch === '}') {
      if (depth > 0) {
        depth -= 1;
        balanced += ch;
      }
    } else {
      balanced += ch;
    }
  }
  while (depth > 0) {
    balanced += '}';
    depth -= 1;
  }

  return balanced.trim();
}

export function buildSandboxedHtmlDocument(options: {
  title?: string;
  html: string;
  css: string;
  bodyStyle?: string;
}): string {
  const safeTitle = (options.title || 'ExcaliCanvas Widget')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const cleanHtml = sanitizeHtmlWithDomPurify(options.html);
  const cleanCss = sanitizeCssStrictly(options.css);
  const bodyCss =
    options.bodyStyle ??
    'margin:0;width:100%;height:100%;overflow:hidden;background:transparent;font-family:Inter,system-ui,sans-serif;';

  return `<!doctype html>
<html lang="pl">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${WIDGET_SANDBOX_CSP}" />
  <title>${safeTitle}</title>
  <style>
    html, body { ${bodyCss} }
    ${cleanCss}
  </style>
</head>
<body>${cleanHtml}</body>
</html>`;
}
