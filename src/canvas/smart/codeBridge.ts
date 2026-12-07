import type { BaseElement } from '../core/types';
import { bumpElementVersion } from '../elements/BaseElement';
import { evaluateSmartBlock } from './coreRegistry';
import {
  buildSandboxedHtmlDocument,
  sanitizeCssStrictly,
  sanitizeHtmlWithDomPurify,
} from './sanitizer';

export interface FrontendCodePayload {
  enabled: boolean;
  html: string;
  css: string;
  updatedAt?: number;
}

export function getFrontendCodePayload(
  el: BaseElement | null | undefined,
): FrontendCodePayload | null {
  if (!el || !el.customData || typeof el.customData !== 'object') return null;
  const raw = (el.customData as { frontendCode?: unknown }).frontendCode;
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.html !== 'string' && typeof rec.css !== 'string') return null;
  return {
    enabled: Boolean(rec.enabled),
    html: typeof rec.html === 'string' ? rec.html : '',
    css: typeof rec.css === 'string' ? rec.css : '',
    updatedAt: typeof rec.updatedAt === 'number' ? rec.updatedAt : undefined,
  };
}

export function isFrontendCodeEnabled(el: BaseElement | null | undefined): boolean {
  return Boolean(getFrontendCodePayload(el)?.enabled);
}

export function hasCustomFrontendCode(el: BaseElement | null | undefined): boolean {
  return isFrontendCodeEnabled(el);
}

export function updateElementFrontendCode(
  el: BaseElement,
  patch: Partial<FrontendCodePayload>,
): BaseElement {
  const prev = getFrontendCodePayload(el);
  const nextPayload: FrontendCodePayload = {
    enabled: patch.enabled ?? prev?.enabled ?? true,
    html: patch.html ?? prev?.html ?? '',
    css: patch.css ?? prev?.css ?? '',
    updatedAt: Date.now(),
  };

  return bumpElementVersion({
    ...el,
    customData: {
      ...(el.customData ?? {}),
      frontendCode: nextPayload,
    },
  });
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeFrontendHtml(rawHtml: string): string {
  return sanitizeHtmlWithDomPurify(rawHtml);
}

export function sanitizeFrontendCss(rawCss: string): string {
  return sanitizeCssStrictly(rawCss);
}

export function buildSandboxedWidgetSrcDoc(html: string, css: string, title = 'ExcaliCanvas Widget'): string {
  return buildSandboxedHtmlDocument({ title, html, css });
}

function baseCssReset(stroke: string, bg: string): string {
  return `* { box-sizing: border-box; margin: 0; padding: 0; }
:host, .root {
  width: 100%;
  height: 100%;
  font-family: Inter, system-ui, -apple-system, sans-serif;
  color: #0f172a;
}
.root {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background: ${bg === 'transparent' ? '#ffffff' : bg};
  border: 2px solid ${stroke || '#334155'};
  border-radius: 12px;
  padding: 12px 14px;
  overflow: hidden;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.06);
}`;
}

export function generateElementFrontendCode(el: BaseElement): {
  html: string;
  css: string;
} {
  const existing = getFrontendCodePayload(el);
  if (existing && (existing.html || existing.css)) {
    return { html: existing.html, css: existing.css };
  }

  const stroke = el.strokeColor || '#334155';
  const bg = el.backgroundColor && el.backgroundColor !== 'transparent' ? el.backgroundColor : '#ffffff';
  const smart = evaluateSmartBlock(el);

  if (smart) {
    const { manifest, instance } = smart;
    const props = instance.props;
    const title = escapeHtml(String(props.title ?? el.text ?? manifest.title));
    const sub = escapeHtml(String(props.subtitle ?? ''));

    // Dedicated rich UI & ERD HTML+CSS templates
    if (manifest.id === 'ui.login_form') {
      const cta = escapeHtml(String(props.cta ?? 'Zaloguj się'));
      return {
        html: `<div class="root login-card">
  <h2>${title}</h2>
  <div class="field"><label>Email</label><input type="email" value="jan@firma.pl" readonly /></div>
  <div class="field"><label>Hasło</label><input type="password" value="••••••••" readonly /></div>
  <button class="btn-primary" type="button">${cta}</button>
  ${props.showOAuth ? '<button class="btn-oauth" type="button">Kontynuuj z Google / GitHub</button>' : ''}
</div>`,
        css: `${baseCssReset(stroke, '#ffffff')}
.login-card { gap: 8px; padding: 14px; }
h2 { font-size: 15px; font-weight: 700; text-align: center; }
.field { display: flex; flex-direction: column; gap: 3px; }
label { font-size: 10px; font-weight: 600; color: #475569; }
input { width: 100%; padding: 6px 8px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 11px; background: #f8fafc; }
.btn-primary { width: 100%; padding: 7px; border: 0; border-radius: 7px; background: #6965db; color: #fff; font-weight: 600; font-size: 12px; }
.btn-oauth { width: 100%; padding: 5px; border: 1px solid #cbd5e1; border-radius: 7px; background: #f1f5f9; font-size: 10px; font-weight: 600; }`,
      };
    }

    if (manifest.id === 'ui.kpi_card') {
      const val = escapeHtml(String(props.value ?? '42 890 zł'));
      const delta = escapeHtml(String(props.delta ?? '+18.4%'));
      const pos = Boolean(props.positive ?? true);
      return {
        html: `<article class="root kpi">
  <span class="label">${title}</span>
  <strong class="value">${val}</strong>
  <div class="foot">
    <span class="delta ${pos ? 'up' : 'down'}">${delta}</span>
    <span class="spark">▁▃▂▆█</span>
  </div>
</article>`,
        css: `${baseCssReset(stroke, '#ffffff')}
.kpi { padding: 14px; }
.label { font-size: 12px; font-weight: 600; color: #64748b; }
.value { font-size: 24px; font-weight: 800; color: #0f172a; letter-spacing: -0.02em; }
.foot { display: flex; align-items: center; justify-content: space-between; }
.delta { padding: 3px 8px; border-radius: 999px; font-size: 10px; font-weight: 700; }
.delta.up { background: #d3f9d8; color: #1b6b3a; }
.delta.down { background: #ffe3e3; color: #a61e4d; }
.spark { font-size: 14px; color: ${pos ? '#2f9e44' : '#e03131'}; letter-spacing: 2px; }`,
      };
    }

    if (manifest.id === 'ui.pricing_table') {
      const tiers = String(props.tiers ?? 'Free $0,Pro $19,Team $49').split(',').slice(0, 3);
      return {
        html: `<section class="root pricing">
  ${tiers.map((t, i) => `<div class="tier ${i === 1 ? 'featured' : ''}">
    <div class="tier-head">${escapeHtml(t.trim())}</div>
    <ul><li>✓ Pełny dostęp</li><li>✓ Eksport SVG</li></ul>
    <button class="tier-btn" type="button">Wybierz</button>
  </div>`).join('\n  ')}
</section>`,
        css: `${baseCssReset(stroke, '#f8fafc')}
.pricing { flex-direction: row; gap: 8px; padding: 10px; align-items: stretch; }
.tier { flex: 1; display: flex; flex-direction: column; justify-content: space-between; background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px; text-align: center; }
.tier.featured { border: 2px solid #6965db; background: #eef2ff; }
.tier-head { font-size: 12px; font-weight: 700; }
ul { list-style: none; font-size: 10px; color: #475569; display: flex; flex-direction: column; gap: 3px; }
.tier-btn { border: 0; border-radius: 6px; padding: 4px; font-size: 10px; font-weight: 700; background: #e2e8f0; }
.tier.featured .tier-btn { background: #6965db; color: #fff; }`,
      };
    }

    if (manifest.category === 'erd' && manifest.renderer === 'renderErdTable') {
      const schema = escapeHtml(String(props.schema ?? 'public'));
      const cols = String(props.columnsText ?? 'id: uuid PK\nname: varchar').split('\n').filter(Boolean);
      return {
        html: `<section class="root erd">
  <header class="erd-head">
    <strong>${title}</strong>
    <span class="schema">${schema}</span>
  </header>
  <ul class="erd-cols">
    ${cols.slice(0, 6).map((c) => {
      const isPk = /\bPK\b/i.test(c);
      const isFk = /\bFK\b/i.test(c);
      const cleaned = escapeHtml(c.replace(/\b(PK|FK)\b/gi, '').trim());
      return `<li>${isPk ? '<span class="k pk">PK</span>' : isFk ? '<span class="k fk">FK</span>' : '<span class="dot">•</span>'}<code>${cleaned}</code></li>`;
    }).join('\n    ')}
  </ul>
</section>`,
        css: `${baseCssReset(stroke, '#ffffff')}
.erd { padding: 0; }
.erd-head { display: flex; align-items: center; justify-content: space-between; background: ${bg}; border-bottom: 1.5px solid ${stroke}; padding: 8px 12px; font-family: "JetBrains Mono", monospace; font-size: 13px; }
.schema { background: #fff; color: #475569; padding: 2px 6px; border-radius: 6px; font-size: 9px; font-weight: 700; }
.erd-cols { list-style: none; padding: 8px 10px; display: flex; flex-direction: column; gap: 4px; flex: 1; }
.erd-cols li { display: flex; align-items: center; gap: 6px; font-family: "JetBrains Mono", monospace; font-size: 11px; }
.k { font-size: 8px; font-weight: 800; padding: 1px 4px; border-radius: 4px; }
.k.pk { background: #fff3bf; color: #b45309; }
.k.fk { background: #dbe4ff; color: #364fc7; }
.dot { color: #94a3b8; width: 14px; text-align: center; }`,
      };
    }

    if (manifest.id === 'ui.data_table') {
      const cols = String(props.columnsText ?? 'Nazwa | Status | Data').split('|').map((s) => s.trim());
      return {
        html: `<div class="root tbl-wrap">
  <table>
    <thead><tr>${cols.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>
    <tbody>
      <tr>${cols.map((_, idx) => `<td>${idx === 1 ? '<span class="pill">Aktywny</span>' : `Rekord A-${idx + 1}`}</td>`).join('')}</tr>
      <tr>${cols.map((_, idx) => `<td>${idx === 1 ? '<span class="pill wait">Szkic</span>' : `Rekord B-${idx + 1}`}</td>`).join('')}</tr>
    </tbody>
  </table>
</div>`,
        css: `${baseCssReset(stroke, '#ffffff')}
.tbl-wrap { padding: 0; }
table { width: 100%; height: 100%; border-collapse: collapse; font-size: 11px; }
th { background: #f1f5f9; text-align: left; padding: 8px 10px; border-bottom: 1.5px solid #cbd5e1; font-weight: 700; }
td { padding: 7px 10px; border-bottom: 1px solid #e2e8f0; color: #334155; }
.pill { background: #d3f9d8; color: #1b6b3a; padding: 2px 7px; border-radius: 999px; font-size: 9px; font-weight: 700; }
.pill.wait { background: #e2e8f0; color: #475569; }`,
      };
    }

    // Universal semantic card for Architecture / Flow / Security / C4 / UI / Annotations
    const badges: string[] = [];
    if (props.protocol) badges.push(`${props.protocol}${props.port ? `:${props.port}` : ''}`);
    if (props.auth) badges.push('Auth');
    if (props.routing) badges.push('Routing');
    if (props.tls) badges.push('TLS 1.3');
    if (props.policy) badges.push(String(props.policy));
    if (props.state) badges.push(String(props.state));
    if (props.algorithm) badges.push(String(props.algorithm));
    if (props.tech) badges.push(String(props.tech));
    if (props.status) badges.push(String(props.status).toUpperCase());

    return {
      html: `<div class="root smart-node">
  <header class="node-head">
    <span class="cat">${escapeHtml(manifest.category.toUpperCase())}</span>
    <span class="status-dot"></span>
  </header>
  <div class="node-body">
    <h3>${title}</h3>
    ${sub ? `<p>${sub}</p>` : `<p>${escapeHtml(manifest.description)}</p>`}
  </div>
  ${badges.length > 0 ? `<footer class="badges">${badges.slice(0, 4).map((b) => `<span class="tag">${escapeHtml(b)}</span>`).join('')}</footer>` : ''}
</div>`,
      css: `${baseCssReset(stroke, bg)}
.node-head { display: flex; align-items: center; justify-content: space-between; }
.cat { font-size: 9px; font-weight: 800; letter-spacing: 0.06em; color: ${stroke}; background: #f1f5f9; padding: 2px 6px; border-radius: 5px; }
.status-dot { width: 9px; height: 9px; border-radius: 999px; background: #2f9e44; }
.node-body h3 { font-size: 14px; font-weight: 700; margin-bottom: 2px; }
.node-body p { font-size: 11px; color: #475569; line-height: 1.3; }
.badges { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
.tag { font-size: 9px; font-weight: 700; padding: 2px 6px; border-radius: 5px; background: #eef2ff; color: #364fc7; border: 1px solid #c7d2fe; }`,
    };
  }

  // Fallback for regular primitive elements (rectangle, ellipse, diamond, note, callout, etc.)
  const label = escapeHtml(el.text || 'Komponent HTML/CSS');
  const radius =
    el.type === 'ellipse'
      ? '9999px'
      : el.roundness
        ? '12px'
        : '4px';
  const clip =
    el.type === 'diamond'
      ? 'clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%); border: none; '
      : el.type === 'triangle'
        ? 'clip-path: polygon(50% 0%, 100% 100%, 0% 100%); border: none; '
        : '';

  return {
    html: `<div class="root shape-box">
  <span class="label">${label}</span>
</div>`,
    css: `${baseCssReset(stroke, bg)}
.shape-box {
  border-radius: ${radius};
  border-style: ${el.strokeStyle || 'solid'};
  border-width: ${Math.max(1, el.strokeWidth || 2)}px;
  justify-content: center;
  align-items: center;
  text-align: center;
  ${clip}
}
.label {
  font-size: ${el.fontSize ?? 16}px;
  font-weight: 600;
  color: ${stroke};
  white-space: pre-wrap;
}`,
  };
}

export interface FrontendCssPreset {
  id: string;
  label: string;
  snippet: string;
}

export const FRONTEND_CSS_PRESETS: FrontendCssPreset[] = [
  {
    id: 'glass',
    label: 'Glass',
    snippet: `\n.root {\n  background: rgba(255, 255, 255, 0.78);\n  backdrop-filter: blur(12px);\n  border: 1.5px solid rgba(99, 102, 241, 0.45);\n  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);\n}`,
  },
  {
    id: 'dark',
    label: 'Dark UI',
    snippet: `\n.root {\n  background: #0f172a;\n  color: #f8fafc;\n  border-color: #6366f1;\n}\nh3, h2, strong, .value { color: #f8fafc; }\np, label { color: #94a3b8; }`,
  },
  {
    id: 'neon',
    label: 'Neon Gradient',
    snippet: `\n.root {\n  background: linear-gradient(135deg, #1e1b4b, #312e81);\n  color: #ffffff;\n  border: 2px solid #a855f7;\n  box-shadow: 0 0 18px rgba(168, 85, 247, 0.35);\n}`,
  },
  {
    id: 'brutal',
    label: 'Neo-Brutal',
    snippet: `\n.root {\n  border: 3px solid #0f172a;\n  border-radius: 4px;\n  box-shadow: 4px 4px 0 #0f172a;\n  background: #fef08a;\n}`,
  },
  {
    id: 'gradient-border',
    label: 'Indigo Glow',
    snippet: `\n.root {\n  background: linear-gradient(#ffffff, #ffffff) padding-box, linear-gradient(135deg, #6366f1, #ec4899) border-box;\n  border: 2px solid transparent;\n  border-radius: 14px;\n}`,
  },
];

export interface FrontendWidgetPreset {
  id: string;
  label?: string;
  name?: string;
  width?: number;
  height?: number;
  recommendedSize?: { width: number; height: number };
  html: string;
  css: string;
}

export const FRONTEND_HTML_WIDGETS: FrontendWidgetPreset[] = [
  {
    id: 'api-endpoint',
    label: 'API Endpoint Card',
    recommendedSize: { width: 290, height: 150 },
    html: `<div class="root ep">
  <div class="row"><span class="method">POST</span><code>/v1/checkout/sessions</code></div>
  <p>Tworzy sesję płatności Stripe i zwraca redirect URL.</p>
  <div class="meta"><span>Auth: Bearer JWT</span><span class="ok">201 Created</span></div>
</div>`,
    css: `* { box-sizing: border-box; margin: 0; padding: 0; }
.root { width: 100%; height: 100%; padding: 12px 14px; border-radius: 12px; background: #0f172a; color: #e2e8f0; border: 1.5px solid #334155; font-family: Inter, sans-serif; display: flex; flex-direction: column; justify-content: space-between; }
.row { display: flex; align-items: center; gap: 8px; }
.method { background: #22c55e; color: #052e16; font-size: 10px; font-weight: 800; padding: 2px 7px; border-radius: 5px; }
code { font-family: "JetBrains Mono", monospace; font-size: 11px; color: #93c5fd; }
p { font-size: 11px; color: #94a3b8; line-height: 1.35; }
.meta { display: flex; justify-content: space-between; font-size: 10px; color: #64748b; }
.ok { color: #4ade80; font-weight: 700; }`,
  },
  {
    id: 'terminal-log',
    label: 'Terminal Logs',
    recommendedSize: { width: 300, height: 168 },
    html: `<div class="root term">
  <div class="bar"><span class="d r"></span><span class="d y"></span><span class="d g"></span><small>deploy.log</small></div>
  <pre>$ npm run build
✓ Compiled 146 modules (1.2s)
$ kubectl rollout status app
deployment "api" rolled out</pre>
</div>`,
    css: `* { box-sizing: border-box; margin: 0; padding: 0; }
.root { width: 100%; height: 100%; border-radius: 12px; background: #090d16; border: 1.5px solid #1e293b; color: #cbd5e1; font-family: "JetBrains Mono", monospace; overflow: hidden; display: flex; flex-direction: column; }
.bar { display: flex; align-items: center; gap: 5px; padding: 7px 10px; background: #111827; border-bottom: 1px solid #1e293b; }
.d { width: 8px; height: 8px; border-radius: 999px; }
.r { background: #ef4444; } .y { background: #eab308; } .g { background: #22c55e; }
small { margin-left: auto; font-size: 10px; color: #64748b; }
pre { padding: 10px; font-size: 10.5px; line-height: 1.45; color: #86efac; white-space: pre-wrap; }`,
  },
  {
    id: 'status-banner',
    label: 'System Status SLO',
    recommendedSize: { width: 270, height: 124 },
    html: `<div class="root slo">
  <div class="top"><strong>API Production EU-1</strong><span class="live">99.98% SLA</span></div>
  <div class="bars">${'<span></span>'.repeat(18)}</div>
  <small>Wszystkie 6 usług działa bez zakłóceń · latency 38ms</small>
</div>`,
    css: `* { box-sizing: border-box; margin: 0; padding: 0; }
.root { width: 100%; height: 100%; padding: 12px; border-radius: 12px; background: #ffffff; border: 1.5px solid #cbd5e1; font-family: Inter, sans-serif; display: flex; flex-direction: column; justify-content: space-between; }
.top { display: flex; justify-content: space-between; align-items: center; font-size: 12px; }
.live { background: #dcfce7; color: #15803d; font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 999px; }
.bars { display: flex; gap: 3px; height: 22px; }
.bars span { flex: 1; border-radius: 3px; background: #22c55e; }
.bars span:nth-child(14) { background: #facc15; }
small { font-size: 10px; color: #64748b; }`,
  },
  {
    id: 'checklist-card',
    label: 'Checklista Sprintu',
    recommendedSize: { width: 240, height: 170 },
    html: `<div class="root chk">
  <h3>Release v2.4 Checklist</h3>
  <label class="done">☑ Migracje SQL zweryfikowane</label>
  <label class="done">☑ Testy auth PHP (17/17)</label>
  <label>☐ Włącz Canary 10% ruchu</label>
  <label>☐ Powiadom zespół na #ops</label>
</div>`,
    css: `* { box-sizing: border-box; margin: 0; padding: 0; }
.root { width: 100%; height: 100%; padding: 12px 14px; border-radius: 12px; background: #fefce8; border: 2px solid #eab308; font-family: Inter, sans-serif; display: flex; flex-direction: column; gap: 6px; }
h3 { font-size: 13px; color: #713f12; margin-bottom: 2px; }
label { font-size: 11px; color: #334155; }
label.done { color: #15803d; text-decoration: line-through; opacity: 0.78; }`,
  },
  {
    id: 'profile-badge',
    label: 'Owner / Squad Card',
    recommendedSize: { width: 245, height: 114 },
    html: `<div class="root owner">
  <div class="avatar">AK</div>
  <div class="info"><strong>Platform Squad</strong><span>Owner: @anna · On-call</span><div class="chips"><span>SLA Tier-1</span><span>P0 Alerts</span></div></div>
</div>`,
    css: `* { box-sizing: border-box; margin: 0; padding: 0; }
.root { width: 100%; height: 100%; padding: 12px; border-radius: 14px; background: #ffffff; border: 1.5px solid #6965db; font-family: Inter, sans-serif; display: flex; align-items: center; gap: 11px; }
.avatar { width: 42px; height: 42px; border-radius: 12px; background: linear-gradient(135deg, #6965db, #a855f7); color: #fff; font-weight: 800; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.info { display: flex; flex-direction: column; gap: 2px; font-size: 12px; }
.info span { font-size: 10px; color: #64748b; }
.chips { display: flex; gap: 4px; margin-top: 4px; }
.chips span { background: #eef2ff; color: #4338ca; padding: 1px 6px; border-radius: 999px; font-size: 9px; font-weight: 700; }`,
  },
  {
    id: 'metric-progress',
    label: 'Progress & Budget',
    recommendedSize: { width: 250, height: 122 },
    html: `<div class="root prog">
  <div class="h"><span>Wykorzystanie tokenów</span><strong>74%</strong></div>
  <div class="track"><div class="fill"></div></div>
  <small>740k / 1.0M · Reset za 6 dni</small>
</div>`,
    css: `* { box-sizing: border-box; margin: 0; padding: 0; }
.root { width: 100%; height: 100%; padding: 14px; border-radius: 12px; background: #ffffff; border: 1.5px solid #cbd5e1; font-family: Inter, sans-serif; display: flex; flex-direction: column; justify-content: space-between; }
.h { display: flex; justify-content: space-between; font-size: 12px; }
.track { height: 10px; border-radius: 999px; background: #e2e8f0; overflow: hidden; }
.fill { width: 74%; height: 100%; border-radius: 999px; background: linear-gradient(90deg, #6965db, #22c55e); }
small { font-size: 10px; color: #64748b; }`,
  },
  {
    id: 'pricing_tier_card',
    name: 'Pro Pricing Tier Card',
    width: 260,
    height: 220,
    html: `<div class="root">
  <div class="tier"><span>PRO WORKSPACE</span><span class="pill">POPULAR</span></div>
  <div class="price"><strong>$29</strong><span>/seat/mo</span></div>
  <ul>
    <li>Unlimited staging passes</li>
    <li>180+ smart blocks &amp; exporters</li>
    <li>Atomic SVG &amp; JSON sync</li>
  </ul>
  <div class="cta">Upgrade Workspace</div>
</div>`,
    css: `* { box-sizing: border-box; margin: 0; padding: 0; }
.root { width: 100%; height: 100%; padding: 14px; border-radius: 14px; background: linear-gradient(180deg,#ffffff,#f8fafc); border: 1.5px solid #6366f1; font-family: Inter, sans-serif; display: flex; flex-direction: column; justify-content: space-between; }
.tier { display: flex; justify-content: space-between; align-items: center; font-size: 10px; font-weight: 700; color: #4338ca; }
.pill { background: #e0e7ff; color: #3730a3; padding: 2px 7px; border-radius: 999px; }
.price strong { font-size: 26px; color: #0f172a; }
.price span { font-size: 11px; color: #64748b; margin-left: 4px; }
ul { list-style: none; font-size: 11px; color: #334155; display: flex; flex-direction: column; gap: 4px; }
.cta { text-align: center; background: #4f46e5; color: #ffffff; border-radius: 8px; padding: 7px; font-size: 11px; font-weight: 700; }`,
  },
  {
    id: 'kanban_task_card',
    name: 'Sprint Kanban Card',
    width: 250,
    height: 156,
    html: `<div class="root">
  <div class="top"><span class="tag">INFRA-412</span><span class="prio">P1 HIGH</span></div>
  <h4>Atomic Staging Commit</h4>
  <p>Render offscreen verification before mutating main scene graph.</p>
  <div class="foot"><span>AR · Backend</span><span>3 pts</span></div>
</div>`,
    css: `* { box-sizing: border-box; margin: 0; padding: 0; }
.root { width: 100%; height: 100%; padding: 12px; border-radius: 10px; background: #ffffff; border: 1.5px solid #cbd5e1; font-family: Inter, sans-serif; display: flex; flex-direction: column; justify-content: space-between; }
.top { display: flex; justify-content: space-between; font-size: 10px; font-weight: 700; }
.tag { color: #0369a1; background: #e0f2fe; padding: 2px 6px; border-radius: 6px; }
.prio { color: #b91c1c; background: #fee2e2; padding: 2px 6px; border-radius: 6px; }
h4 { font-size: 13px; color: #0f172a; }
p { font-size: 11px; color: #475569; line-height: 1.35; }
.foot { display: flex; justify-content: space-between; font-size: 10px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 6px; }`,
  },
  {
    id: 'system_health_banner',
    name: 'System SLA Health Card',
    width: 290,
    height: 142,
    html: `<div class="root">
  <div class="hdr"><span class="dot"></span><strong>99.98% Uptime · 30d</strong></div>
  <div class="grid">
    <div><small>API p95</small><strong>42 ms</strong></div>
    <div><small>Queue Lag</small><strong>0.8 s</strong></div>
    <div><small>Error Rate</small><strong>0.02%</strong></div>
  </div>
</div>`,
    css: `* { box-sizing: border-box; margin: 0; padding: 0; }
.root { width: 100%; height: 100%; padding: 14px; border-radius: 12px; background: #0f172a; color: #f8fafc; font-family: Inter, sans-serif; display: flex; flex-direction: column; justify-content: space-between; border: 1.5px solid #334155; }
.hdr { display: flex; align-items: center; gap: 8px; font-size: 12px; }
.dot { width: 9px; height: 9px; border-radius: 999px; background: #22c55e; }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.grid div { background: rgba(255,255,255,0.06); padding: 8px; border-radius: 8px; display: flex; flex-direction: column; gap: 3px; }
small { font-size: 9px; color: #94a3b8; }
.grid strong { font-size: 13px; color: #38bdf8; }`,
  },
  {
    id: 'api_endpoint_spec',
    name: 'REST Endpoint Spec Card',
    width: 300,
    height: 168,
    html: `<div class="root">
  <div class="method"><span class="post">POST</span><code>/v2/canvas/commit-atomic</code></div>
  <div class="desc">Commits validated staging graph as one undoable revision.</div>
  <div class="codes"><span class="ok">200 OK</span><span class="conflict">409 Conflict</span><span class="bad">422 Invalid</span></div>
</div>`,
    css: `* { box-sizing: border-box; margin: 0; padding: 0; }
.root { width: 100%; height: 100%; padding: 12px; border-radius: 12px; background: #ffffff; border: 1.5px solid #94a3b8; font-family: Inter, sans-serif; display: flex; flex-direction: column; justify-content: space-between; }
.method { display: flex; align-items: center; gap: 8px; }
.post { background: #16a34a; color: #ffffff; font-size: 10px; font-weight: 700; padding: 3px 7px; border-radius: 6px; }
code { font-family: monospace; font-size: 11px; color: #0f172a; font-weight: 600; }
.desc { font-size: 11px; color: #475569; }
.codes { display: flex; gap: 6px; font-size: 10px; font-weight: 600; }
.ok { background: #dcfce7; color: #166534; padding: 2px 6px; border-radius: 6px; }
.conflict { background: #fef3c7; color: #92400e; padding: 2px 6px; border-radius: 6px; }
.bad { background: #fee2e2; color: #991b1b; padding: 2px 6px; border-radius: 6px; }`,
  },
  {
    id: 'feature_changelog_card',
    name: 'Release Changelog Card',
    width: 280,
    height: 170,
    html: `<div class="root">
  <div class="ver"><strong>Release v4.2</strong><span>2026-12</span></div>
  <ul>
    <li><b>NEW</b> 16-stage invisible staging agent</li>
    <li><b>UPG</b> Brandes-Kopf layered routing</li>
    <li><b>FIX</b> Orthogonal jump intersections</li>
  </ul>
</div>`,
    css: `* { box-sizing: border-box; margin: 0; padding: 0; }
.root { width: 100%; height: 100%; padding: 14px; border-radius: 12px; background: #f8fafc; border: 1.5px solid #cbd5e1; font-family: Inter, sans-serif; display: flex; flex-direction: column; gap: 10px; }
.ver { display: flex; justify-content: space-between; font-size: 12px; color: #0f172a; }
.ver span { color: #64748b; font-size: 11px; }
ul { list-style: none; display: flex; flex-direction: column; gap: 6px; font-size: 11px; color: #334155; }
b { font-size: 9px; background: #e0e7ff; color: #3730a3; padding: 1px 5px; border-radius: 4px; margin-right: 5px; }`,
  },
  {
    id: 'webhook_payload_inspector',
    name: 'Webhook Event Inspector',
    width: 290,
    height: 165,
    html: `<div class="root">
  <div class="head"><span>invoice.payment_succeeded</span><span class="sig">HMAC Verified</span></div>
  <pre>{
  "event": "evt_94x2",
  "amount": 4900,
  "currency": "USD"
}</pre>
</div>`,
    css: `* { box-sizing: border-box; margin: 0; padding: 0; }
.root { width: 100%; height: 100%; padding: 12px; border-radius: 10px; background: #1e293b; color: #e2e8f0; font-family: Inter, sans-serif; display: flex; flex-direction: column; gap: 8px; }
.head { display: flex; justify-content: space-between; align-items: center; font-size: 10px; }
.sig { background: #065f46; color: #a7f3d0; padding: 2px 6px; border-radius: 999px; font-weight: 700; }
pre { background: #0f172a; padding: 8px; border-radius: 8px; font-family: monospace; font-size: 10px; color: #38bdf8; overflow: hidden; flex: 1; }`,
  },
  {
    id: 'kpi_spark_panel',
    name: 'KPI Sparkline Tile',
    width: 240,
    height: 140,
    html: `<div class="root">
  <span class="lbl">Conversion Lift</span>
  <div class="num"><strong>38.4%</strong><span class="up">+4.8%</span></div>
  <div class="bars"><span style="height:40%"></span><span style="height:60%"></span><span style="height:52%"></span><span style="height:82%"></span><span style="height:96%"></span></div>
</div>`,
    css: `* { box-sizing: border-box; margin: 0; padding: 0; }
.root { width: 100%; height: 100%; padding: 12px; border-radius: 12px; background: #ffffff; border: 1.5px solid #cbd5e1; font-family: Inter, sans-serif; display: flex; flex-direction: column; justify-content: space-between; }
.lbl { font-size: 11px; color: #64748b; font-weight: 600; }
.num { display: flex; align-items: baseline; justify-content: space-between; }
.num strong { font-size: 22px; color: #0f172a; }
.up { font-size: 11px; font-weight: 700; color: #15803d; background: #dcfce7; padding: 2px 6px; border-radius: 999px; }
.bars { height: 34px; display: flex; align-items: flex-end; gap: 5px; }
.bars span { flex: 1; background: #6366f1; border-radius: 3px 3px 0 0; }`,
  },
  {
    id: 'alert_incident_card',
    name: 'On-Call Incident Card',
    width: 280,
    height: 152,
    html: `<div class="root">
  <div class="sev"><span>SEV-2</span><strong>Latency Spike eu-central-1</strong></div>
  <p>DB connection pool exhausted on read-replica-02. Auto-scaling triggered.</p>
  <div class="meta"><span>Acked: SRE-Bot</span><span>MTTR target: 15m</span></div>
</div>`,
    css: `* { box-sizing: border-box; margin: 0; padding: 0; }
.root { width: 100%; height: 100%; padding: 12px; border-radius: 10px; background: #fffbeb; border: 1.5px solid #d97706; font-family: Inter, sans-serif; display: flex; flex-direction: column; justify-content: space-between; }
.sev { display: flex; align-items: center; gap: 8px; font-size: 12px; color: #78350f; }
.sev span { background: #d97706; color: #ffffff; font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 5px; }
p { font-size: 11px; color: #92400e; line-height: 1.35; }
.meta { display: flex; justify-content: space-between; font-size: 10px; color: #b45309; }`,
  },
];

export const WIDGET_CSS_PRESETS: Array<{ id: string; label: string; css: string }> = [
  {
    id: 'glass_surface',
    label: 'Frosted Glass Surface',
    css: `.root { background: rgba(255,255,255,0.88); backdrop-filter: blur(8px); border: 1px solid rgba(148,163,184,0.45); border-radius: 14px; }`,
  },
  {
    id: 'blueprint_card',
    label: 'Blueprint Technical Card',
    css: `.root { background: #eff6ff; border: 1.5px solid #1d4ed8; border-radius: 8px; color: #1e3a8a; }`,
  },
  {
    id: 'dark_terminal',
    label: 'Dark Console Card',
    css: `.root { background: #0f172a; border: 1px solid #334155; border-radius: 10px; color: #e2e8f0; font-family: monospace; }`,
  },
];

export function validateWidgetAccessibility(html: string, css: string): {
  valid: boolean;
  warnings: string[];
} {
  const warnings: string[] = [];
  if (!html.trim()) warnings.push('Empty HTML fragment.');
  if (/<img\b(?![^>]*\balt=)/i.test(html)) {
    warnings.push('Image tag missing alt attribute.');
  }
  if (/font-size\s*:\s*([1-8])px/i.test(css)) {
    warnings.push('Font size below 9px may be illegible on canvas.');
  }
  if (/on\w+\s*=/i.test(html) || /<script/i.test(html)) {
    warnings.push('Unsafe script or inline event handler detected.');
  }
  return { valid: warnings.length === 0, warnings };
}

export function formatCssSimple(css: string): string {
  return css
    .replace(/\s*\{\s*/g, ' {\n  ')
    .replace(/;\s*/g, ';\n  ')
    .replace(/\s*\}\s*/g, '\n}\n')
    .replace(/\n\s*\n/g, '\n')
    .trim();
}

export function buildStandaloneWidgetDocument(title: string, html: string, css: string): string {
  return buildSandboxedHtmlDocument({
    title: title || 'ExcaliCanvas Widget',
    html,
    css: `body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f1f5f9; font-family: Inter, sans-serif; }
.stage { width: 420px; min-height: 240px; }
${css}`,
    bodyStyle: 'margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f1f5f9; font-family: Inter, sans-serif;',
  }).replace('<body>', '<body><div class="stage">').replace('</body>', '</div></body>');
}
