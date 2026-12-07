import type { ThemeMode } from '../core/types';
import { escapeHtml } from '../smart/codeBridge';

export type CustomArchetypeId =
  | 'register'
  | 'login'
  | 'otp_reset'
  | 'checkout'
  | 'pricing'
  | 'settings_profile'
  | 'mobile_screen'
  | 'dashboard_browser'
  | 'database_table'
  | 'api_contract'
  | 'ai_agent'
  | 'chat_feed'
  | 'calendar_booking'
  | 'kanban_tasks'
  | 'custom_ui_card';

export interface CustomComponentSynthesisInput {
  label: string;
  subtitle?: string;
  domainKind?: string;
  shapeIdHint?: string;
  theme: ThemeMode;
  language?: 'pl' | 'en';
  propsHint?: Record<string, unknown>;
}

export interface CustomComponentSynthesisOutput {
  archetype: CustomArchetypeId;
  html: string;
  css: string;
  size: { width: number; height: number };
}

interface ThemeTokens {
  isDark: boolean;
  bg: string;
  surface: string;
  surfaceAlt: string;
  fg: string;
  muted: string;
  border: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  successBg: string;
  successFg: string;
  warnBg: string;
  warnFg: string;
}

function getTokens(theme: ThemeMode, accentHex = '#4f46e5'): ThemeTokens {
  const isDark = theme === 'dark';
  return {
    isDark,
    bg: isDark ? '#0f172a' : '#ffffff',
    surface: isDark ? '#1e293b' : '#f8fafc',
    surfaceAlt: isDark ? '#162032' : '#f1f5f9',
    fg: isDark ? '#f8fafc' : '#0f172a',
    muted: isDark ? '#94a3b8' : '#475569',
    border: isDark ? '#334155' : '#cbd5e1',
    accent: accentHex,
    accentSoft: isDark ? 'rgba(99, 102, 241, 0.18)' : '#eef2ff',
    accentText: isDark ? '#c7d2fe' : accentHex,
    successBg: isDark ? 'rgba(16, 185, 129, 0.16)' : '#ecfdf5',
    successFg: isDark ? '#34d399' : '#059669',
    warnBg: isDark ? 'rgba(245, 158, 11, 0.16)' : '#fffbeb',
    warnFg: isDark ? '#fbbf24' : '#d97706',
  };
}

function cssBase(t: ThemeTokens, borderColor?: string): string {
  return `* { box-sizing: border-box; margin: 0; padding: 0; }
.root { width: 100%; height: 100%; background: ${t.bg}; color: ${t.fg}; border: 1.5px solid ${borderColor ?? t.accent}; border-radius: 14px; font-family: Inter, system-ui, -apple-system, sans-serif; display: flex; flex-direction: column; overflow: hidden; }`;
}

function slugifyHost(label: string): string {
  return (
    label
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 22) || 'app'
  );
}

export function detectCustomArchetype(input: CustomComponentSynthesisInput): CustomArchetypeId | null {
  const hay = `${input.label} ${input.subtitle ?? ''} ${input.domainKind ?? ''}`.toLowerCase();

  if (/\b(register|sign[\s_-]?up|signup|rejestracj|utwórz konto|utworz konto|załóż konto|zaloz konto|create account)\b/i.test(hay)) {
    return 'register';
  }
  if (/\b(reset|forgot|odzyskaj|otp|2fa|mfa|verify|weryfikac|passkey)\b/i.test(hay)) {
    return 'otp_reset';
  }
  if (/\b(login|sign[\s_-]?in|logowan|zaloguj)\b/i.test(hay)) {
    return 'login';
  }
  if (/\b(pricing|cennik|plans|plany|tiers|subskrypc)\b/i.test(hay)) {
    return 'pricing';
  }
  if (/\b(checkout|payment|platnos|płatnoś|koszyk|cart|billing|faktur|invoice|stripe|blik)\b/i.test(hay)) {
    return 'checkout';
  }
  if (/\b(settings|ustawien|profile|profil|account|preferenc)\b/i.test(hay)) {
    return 'settings_profile';
  }
  if (/\b(calendar|kalendarz|booking|rezerwac|spotkan|schedule|terminarz)\b/i.test(hay)) {
    return 'calendar_booking';
  }
  if (/\b(chat|czat|inbox|wiadomo[sś]|messenger|komunikac|comment|support)\b/i.test(hay) && input.shapeIdHint !== 'arch.websocket') {
    return 'chat_feed';
  }
  if (/\b(kanban|sprint|backlog|checklist|todo|zadania|tasks)\b/i.test(hay)) {
    return 'kanban_tasks';
  }
  if (/\b(mobile|iphone|android|smartfon|telefon|aplikacja mobiln)\b/i.test(hay)) {
    return 'mobile_screen';
  }
  if (/\b(baza danych|postgres|mysql|database|sql|tabela|table|erd|schema)\b/i.test(hay) && (input.domainKind === 'erd_table' || input.domainKind === 'ui_component')) {
    return 'database_table';
  }
  if (input.domainKind === 'api_endpoint' || /\b(api gateway|endpoint|graphql|bff|rest api|webhook)\b/i.test(hay)) {
    return 'api_contract';
  }
  if (input.shapeIdHint?.startsWith('ai.') || /\b(rag|llm|ai agent|orchestrator|matching engine|reranker|mcp)\b/i.test(hay)) {
    return 'ai_agent';
  }
  if (
    input.shapeIdHint === 'ui.browser_frame' ||
    /\b(home[\s_-]?screen|dashboard|ekran|widok|overview|analytics|panel|admin|portal|workspace|strona g[lł][oó]wna)\b/i.test(
      hay,
    )
  ) {
    return 'dashboard_browser';
  }
  if (
    input.domainKind === 'ui_component' ||
    input.domainKind === 'ui' ||
    input.domainKind === 'dashboard_widget'
  ) {
    return 'custom_ui_card';
  }
  return null;
}

export function synthesizeRichCustomComponent(
  input: CustomComponentSynthesisInput,
): CustomComponentSynthesisOutput | null {
  const archetype = detectCustomArchetype(input);
  if (!archetype) return null;

  const isPl = input.language !== 'en' || /[ąćęłńóśźż]|ekran|rejestracj|użytkown|ustawien|kalendarz|baza/i.test(`${input.label} ${input.subtitle ?? ''}`);
  const title = escapeHtml(input.label.trim() || 'Custom Component');
  const rawSub = input.subtitle?.trim() || '';
  const subtitle = escapeHtml(rawSub || (isPl ? 'Dedykowany komponent UI' : 'Custom UI Component'));

  if (archetype === 'register') {
    const t = getTokens(input.theme, '#6366f1');
    return {
      archetype,
      size: { width: 296, height: 316 },
      html: `<div class="root reg">
  <div class="hdr"><strong>${title}</strong><span class="pill">${isPl ? 'NOWE KONTO' : 'SIGN UP'}</span></div>
  <div class="field"><label>${isPl ? 'Imię i nazwisko' : 'Full Name'}</label><div class="inp">Anna Kowalska</div></div>
  <div class="field"><label>Email</label><div class="inp">anna@firma.pl</div></div>
  <div class="grid2">
    <div class="field"><label>${isPl ? 'Hasło' : 'Password'}</label><div class="inp">••••••••</div></div>
    <div class="field"><label>${isPl ? 'Powtórz hasło' : 'Confirm'}</label><div class="inp">••••••••</div></div>
  </div>
  <div class="strength"><span class="bar"></span><span class="bar"></span><span class="bar"></span><span class="bar muted"></span><em>${isPl ? 'Silne hasło' : 'Strong'}</em></div>
  <button class="cta" type="button">${isPl ? 'Utwórz konto' : 'Create Account'}</button>
  <div class="foot">${isPl ? 'Masz już konto? Zaloguj się →' : 'Already have an account? Sign in →'}</div>
</div>`,
      css: `${cssBase(t, '#6366f1')}
.reg { padding: 14px 16px; gap: 8px; justify-content: space-between; }
.hdr { display: flex; align-items: center; justify-content: space-between; font-size: 14px; }
.pill { background: ${t.accentSoft}; color: ${t.accentText}; font-size: 9px; font-weight: 800; padding: 3px 8px; border-radius: 99px; letter-spacing: 0.04em; }
.field { display: flex; flex-direction: column; gap: 3px; }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
label { font-size: 9.5px; font-weight: 600; color: ${t.muted}; }
.inp { padding: 6px 9px; border-radius: 7px; border: 1px solid ${t.border}; background: ${t.surface}; font-size: 11px; color: ${t.fg}; }
.strength { display: flex; align-items: center; gap: 4px; font-size: 9.5px; color: ${t.successFg}; font-weight: 600; }
.strength .bar { flex: 1; height: 4px; border-radius: 99px; background: #10b981; }
.strength .bar.muted { background: ${t.border}; }
.strength em { font-style: normal; margin-left: 4px; }
.cta { width: 100%; padding: 8px; border: 0; border-radius: 8px; background: #4f46e5; color: #fff; font-weight: 700; font-size: 12px; }
.foot { text-align: center; font-size: 10px; color: ${t.accentText}; font-weight: 600; }`,
    };
  }

  if (archetype === 'login') {
    const t = getTokens(input.theme, '#4f46e5');
    return {
      archetype,
      size: { width: 288, height: 276 },
      html: `<div class="root login">
  <div class="hdr"><strong>${title}</strong><span class="pill">AUTH</span></div>
  <div class="field"><label>Email</label><div class="inp">jan@firma.pl</div></div>
  <div class="field"><label>${isPl ? 'Hasło' : 'Password'}</label><div class="inp">••••••••••</div></div>
  <button class="cta" type="button">${isPl ? 'Zaloguj się' : 'Sign In'}</button>
  <div class="oauth"><span>Google</span><span>GitHub</span><span>Passkey</span></div>
  <div class="foot">${isPl ? 'Nie masz konta? Zarejestruj się' : 'New here? Create account'}</div>
</div>`,
      css: `${cssBase(t, '#4f46e5')}
.login { padding: 14px 16px; gap: 8px; justify-content: space-between; }
.hdr { display: flex; align-items: center; justify-content: space-between; font-size: 14px; }
.pill { background: ${t.accentSoft}; color: ${t.accentText}; font-size: 9px; font-weight: 800; padding: 2px 7px; border-radius: 99px; }
.field { display: flex; flex-direction: column; gap: 3px; }
label { font-size: 9.5px; font-weight: 600; color: ${t.muted}; }
.inp { padding: 6px 9px; border-radius: 7px; border: 1px solid ${t.border}; background: ${t.surface}; font-size: 11px; }
.cta { width: 100%; padding: 8px; border: 0; border-radius: 8px; background: #4f46e5; color: #fff; font-weight: 700; font-size: 12px; }
.oauth { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; text-align: center; }
.oauth span { padding: 5px 4px; border-radius: 7px; border: 1px solid ${t.border}; background: ${t.surface}; font-size: 10px; font-weight: 600; }
.foot { text-align: center; font-size: 10px; color: ${t.accentText}; font-weight: 600; }`,
    };
  }

  if (archetype === 'otp_reset') {
    const t = getTokens(input.theme, '#0284c7');
    const isOtp = /\b(otp|2fa|mfa|verify|weryfikac|kod)\b/i.test(`${input.label} ${rawSub}`);
    return {
      archetype,
      size: { width: 280, height: 212 },
      html: `<div class="root otp">
  <div class="hdr"><span class="badge">${isOtp ? '2FA / OTP' : 'RESET'}</span><strong>${title}</strong></div>
  <p class="sub">${subtitle}</p>
  ${
    isOtp
      ? '<div class="digits"><span>4</span><span>8</span><span>2</span><span>9</span><span>1</span><span>5</span></div>'
      : '<div class="inp">email@firma.pl</div>'
  }
  <button class="cta" type="button">${isOtp ? (isPl ? 'Zweryfikuj kod' : 'Verify Code') : (isPl ? 'Wyślij link resetujący' : 'Send Reset Link')}</button>
</div>`,
      css: `${cssBase(t, '#0284c7')}
.otp { padding: 14px 16px; gap: 10px; justify-content: space-between; }
.hdr { display: flex; align-items: center; gap: 8px; font-size: 13.5px; }
.badge { background: #0284c7; color: #fff; font-size: 9px; font-weight: 800; padding: 2px 7px; border-radius: 5px; }
.sub { font-size: 11px; color: ${t.muted}; line-height: 1.35; }
.digits { display: grid; grid-template-columns: repeat(6, 1fr); gap: 5px; }
.digits span { text-align: center; padding: 8px 0; border-radius: 7px; border: 1.5px solid ${t.border}; background: ${t.surface}; font-weight: 800; font-size: 14px; }
.inp { padding: 7px 9px; border-radius: 7px; border: 1px solid ${t.border}; background: ${t.surface}; font-size: 11px; }
.cta { width: 100%; padding: 8px; border: 0; border-radius: 8px; background: #0284c7; color: #fff; font-weight: 700; font-size: 12px; }`,
    };
  }

  if (archetype === 'checkout') {
    const t = getTokens(input.theme, '#059669');
    return {
      archetype,
      size: { width: 300, height: 244 },
      html: `<div class="root pay">
  <div class="hdr"><strong>${title}</strong><span class="pill">SSL · BLIK</span></div>
  <p class="sub">${subtitle}</p>
  <div class="rows">
    <div class="r"><span>${isPl ? 'Subskrypcja Pro' : 'Pro Plan'}</span><strong>79 zł</strong></div>
    <div class="r"><span>${isPl ? 'VAT 23% + Faktura' : 'Tax / Invoice'}</span><strong>18,17 zł</strong></div>
  </div>
  <div class="methods"><span class="on">BLIK</span><span>Karta</span><span>Apple Pay</span></div>
  <button class="cta" type="button">${isPl ? 'Zapłać 97,17 zł →' : 'Pay & Activate →'}</button>
</div>`,
      css: `${cssBase(t, '#059669')}
.pay { padding: 14px 16px; gap: 8px; justify-content: space-between; }
.hdr { display: flex; justify-content: space-between; align-items: center; font-size: 13.5px; }
.pill { background: ${t.successBg}; color: ${t.successFg}; font-size: 9px; font-weight: 800; padding: 2px 7px; border-radius: 99px; }
.sub { font-size: 11px; color: ${t.muted}; }
.rows { display: flex; flex-direction: column; gap: 5px; }
.r { display: flex; justify-content: space-between; padding: 6px 9px; border-radius: 7px; background: ${t.surface}; border: 1px solid ${t.border}; font-size: 11px; }
.methods { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; text-align: center; }
.methods span { padding: 4px; border-radius: 6px; border: 1px solid ${t.border}; font-size: 10px; font-weight: 600; background: ${t.surface}; }
.methods span.on { border-color: #059669; background: ${t.successBg}; color: ${t.successFg}; font-weight: 800; }
.cta { width: 100%; padding: 8px; border: 0; border-radius: 8px; background: #059669; color: #fff; font-weight: 700; font-size: 12px; }`,
    };
  }

  if (archetype === 'pricing') {
    const t = getTokens(input.theme, '#6366f1');
    return {
      archetype,
      size: { width: 344, height: 224 },
      html: `<div class="root price">
  <div class="hdr"><strong>${title}</strong><span class="sub">${subtitle}</span></div>
  <div class="tiers">
    <div class="tier"><em>Starter</em><strong>0 zł</strong><span>5 tablic</span></div>
    <div class="tier pop"><span class="tag">POPULAR</span><em>Pro</em><strong>49 zł</strong><span>AI + Code</span></div>
    <div class="tier"><em>Team</em><strong>129 zł</strong><span>SSO + Audit</span></div>
  </div>
</div>`,
      css: `${cssBase(t, '#6366f1')}
.price { padding: 12px 14px; gap: 10px; justify-content: space-between; }
.hdr { display: flex; justify-content: space-between; align-items: baseline; font-size: 13px; gap: 8px; }
.sub { font-size: 10px; color: ${t.muted}; }
.tiers { flex: 1; display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.tier { position: relative; border-radius: 10px; border: 1px solid ${t.border}; background: ${t.surface}; padding: 10px 8px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; text-align: center; }
.tier.pop { border: 2px solid #4f46e5; background: ${t.accentSoft}; }
.tag { font-size: 8px; font-weight: 800; background: #4f46e5; color: #fff; padding: 1px 6px; border-radius: 99px; }
em { font-style: normal; font-size: 11px; font-weight: 700; }
strong { font-size: 16px; }
.tier span:last-child { font-size: 10px; color: ${t.muted}; }`,
    };
  }

  if (archetype === 'settings_profile') {
    const t = getTokens(input.theme, '#4f46e5');
    return {
      archetype,
      size: { width: 300, height: 244 },
      html: `<div class="root prof">
  <div class="top">
    <div class="ava">AK</div>
    <div class="meta"><strong>${title}</strong><span>${subtitle}</span></div>
  </div>
  <div class="opts">
    <div class="opt"><span>${isPl ? 'Powiadomienia real-time' : 'Live Notifications'}</span><i class="sw on"></i></div>
    <div class="opt"><span>${isPl ? 'Weryfikacja 2FA' : 'Two-Factor Auth'}</span><i class="sw on"></i></div>
    <div class="opt"><span>${isPl ? 'Tryb prywatny AI' : 'Privacy Mode'}</span><i class="sw"></i></div>
  </div>
  <button class="cta" type="button">${isPl ? 'Zapisz zmiany' : 'Save Preferences'}</button>
</div>`,
      css: `${cssBase(t, '#6366f1')}
.prof { padding: 14px 16px; gap: 9px; justify-content: space-between; }
.top { display: flex; align-items: center; gap: 10px; }
.ava { width: 34px; height: 34px; border-radius: 99px; background: #4f46e5; color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 12px; flex-shrink: 0; }
.meta { display: flex; flex-direction: column; font-size: 13px; min-width: 0; }
.meta span { font-size: 10.5px; color: ${t.muted}; }
.opts { display: flex; flex-direction: column; gap: 6px; }
.opt { display: flex; justify-content: space-between; align-items: center; padding: 6px 9px; border-radius: 7px; background: ${t.surface}; border: 1px solid ${t.border}; font-size: 11px; }
.sw { width: 28px; height: 15px; border-radius: 99px; background: ${t.border}; display: inline-block; position: relative; }
.sw.on { background: #10b981; }
.cta { width: 100%; padding: 7px; border: 0; border-radius: 8px; background: #4f46e5; color: #fff; font-weight: 700; font-size: 11.5px; }`,
    };
  }

  if (archetype === 'calendar_booking') {
    const t = getTokens(input.theme, '#0ea5e9');
    return {
      archetype,
      size: { width: 296, height: 224 },
      html: `<div class="root cal">
  <div class="hdr"><strong>${title}</strong><span class="pill">SESJA · 45m</span></div>
  <p class="sub">${subtitle}</p>
  <div class="slots">
    <span>09:30</span><span class="on">11:00</span><span>14:15</span><span>16:30</span>
  </div>
  <button class="cta" type="button">${isPl ? 'Zarezerwuj termin →' : 'Book Time Slot →'}</button>
</div>`,
      css: `${cssBase(t, '#0ea5e9')}
.cal { padding: 14px 16px; gap: 8px; justify-content: space-between; }
.hdr { display: flex; justify-content: space-between; align-items: center; font-size: 13.5px; }
.pill { background: ${t.accentSoft}; color: ${t.accentText}; font-size: 9px; font-weight: 800; padding: 2px 7px; border-radius: 99px; }
.sub { font-size: 11px; color: ${t.muted}; }
.slots { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; }
.slots span { text-align: center; padding: 7px; border-radius: 7px; border: 1px solid ${t.border}; background: ${t.surface}; font-size: 11px; font-weight: 700; }
.slots span.on { border-color: #0284c7; background: #0284c7; color: #fff; }
.cta { width: 100%; padding: 7px; border: 0; border-radius: 8px; background: #0284c7; color: #fff; font-weight: 700; font-size: 11.5px; }`,
    };
  }

  if (archetype === 'chat_feed') {
    const t = getTokens(input.theme, '#6366f1');
    return {
      archetype,
      size: { width: 292, height: 224 },
      html: `<div class="root chat">
  <div class="hdr"><span class="dot"></span><strong>${title}</strong><span class="pill">LIVE WS</span></div>
  <div class="msgs">
    <div class="m in">${subtitle}</div>
    <div class="m out">${isPl ? 'Super, łączymy się o 15:00!' : 'Great, connecting at 15:00!'}</div>
  </div>
  <div class="composer"><span>${isPl ? 'Napisz wiadomość...' : 'Type a message...'}</span><em>↵</em></div>
</div>`,
      css: `${cssBase(t, '#6366f1')}
.chat { padding: 12px 14px; gap: 8px; justify-content: space-between; }
.hdr { display: flex; align-items: center; gap: 7px; font-size: 13px; }
.dot { width: 8px; height: 8px; border-radius: 99px; background: #22c55e; }
.pill { margin-left: auto; background: ${t.successBg}; color: ${t.successFg}; font-size: 8.5px; font-weight: 800; padding: 2px 6px; border-radius: 99px; }
.msgs { display: flex; flex-direction: column; gap: 6px; }
.m { padding: 7px 10px; border-radius: 10px; font-size: 10.5px; max-width: 88%; line-height: 1.3; }
.m.in { background: ${t.surface}; border: 1px solid ${t.border}; align-self: flex-start; }
.m.out { background: #4f46e5; color: #fff; align-self: flex-end; }
.composer { display: flex; justify-content: space-between; padding: 6px 9px; border-radius: 8px; border: 1px solid ${t.border}; background: ${t.surface}; font-size: 10.5px; color: ${t.muted}; }`,
    };
  }

  if (archetype === 'kanban_tasks') {
    const t = getTokens(input.theme, '#f59e0b');
    return {
      archetype,
      size: { width: 292, height: 214 },
      html: `<div class="root kb">
  <div class="hdr"><strong>${title}</strong><span class="pill">SPRINT</span></div>
  <p class="sub">${subtitle}</p>
  <div class="list">
    <div class="it done">✓ ${isPl ? 'Specyfikacja gotowa' : 'Spec approved'}</div>
    <div class="it">☐ ${isPl ? 'Implementacja modułu' : 'Build module'}</div>
    <div class="it">☐ ${isPl ? 'Testy końcowe' : 'Final QA tests'}</div>
  </div>
</div>`,
      css: `${cssBase(t, '#f59e0b')}
.kb { padding: 13px 15px; gap: 8px; justify-content: space-between; }
.hdr { display: flex; justify-content: space-between; align-items: center; font-size: 13.5px; }
.pill { background: ${t.warnBg}; color: ${t.warnFg}; font-size: 8.5px; font-weight: 800; padding: 2px 7px; border-radius: 99px; }
.sub { font-size: 10.5px; color: ${t.muted}; }
.list { display: flex; flex-direction: column; gap: 5px; }
.it { padding: 6px 8px; border-radius: 7px; border: 1px solid ${t.border}; background: ${t.surface}; font-size: 11px; }
.it.done { background: ${t.successBg}; color: ${t.successFg}; font-weight: 600; }`,
    };
  }

  if (archetype === 'mobile_screen') {
    const t = getTokens(input.theme, '#6366f1');
    return {
      archetype,
      size: { width: 248, height: 320 },
      html: `<div class="root mob">
  <div class="status"><span>9:41</span><i class="notch"></i><span>5G</span></div>
  <div class="body">
    <strong>${title}</strong>
    <p class="sub">${subtitle}</p>
    <div class="card"><span>${isPl ? 'Aktywny status' : 'Active View'}</span><strong>100% Ready</strong></div>
    <button class="cta" type="button">${isPl ? 'Kontynuuj' : 'Continue'}</button>
  </div>
  <div class="tabs"><span>🏠</span><span>🔍</span><span>💬</span><span>👤</span></div>
</div>`,
      css: `${cssBase(t, '#475569')}
.mob { border-radius: 22px; justify-content: space-between; }
.status { display: flex; justify-content: space-between; align-items: center; padding: 7px 14px; font-size: 10px; font-weight: 700; background: ${t.surface}; border-bottom: 1px solid ${t.border}; }
.notch { width: 48px; height: 10px; border-radius: 99px; background: #0f172a; display: inline-block; }
.body { flex: 1; padding: 14px; display: flex; flex-direction: column; justify-content: center; gap: 10px; }
.sub { font-size: 11px; color: ${t.muted}; line-height: 1.35; }
.card { padding: 10px; border-radius: 10px; background: ${t.accentSoft}; color: ${t.accentText}; display: flex; flex-direction: column; gap: 3px; font-size: 10.5px; }
.cta { padding: 8px; border: 0; border-radius: 9px; background: #4f46e5; color: #fff; font-weight: 700; font-size: 11.5px; }
.tabs { display: flex; justify-content: space-around; padding: 8px; background: ${t.surface}; border-top: 1px solid ${t.border}; font-size: 12px; }`,
    };
  }

  if (archetype === 'database_table') {
    const t = getTokens(input.theme, '#059669');
    return {
      archetype,
      size: { width: 280, height: 186 },
      html: `<div class="root db">
  <div class="hdr"><strong>${title}</strong><span class="pill">POSTGRES</span></div>
  <p class="sub">${subtitle}</p>
  <div class="cols">
    <div><span class="k pk">PK</span><code>id: uuid</code></div>
    <div><span class="k fk">FK</span><code>tenant_id: uuid</code></div>
    <div><span class="k">•</span><code>updated_at: timestamptz</code></div>
  </div>
</div>`,
      css: `${cssBase(t, '#059669')}
.db { padding: 0; }
.hdr { display: flex; justify-content: space-between; align-items: center; padding: 9px 12px; background: ${t.successBg}; border-bottom: 1px solid ${t.border}; font-size: 13px; }
.pill { background: #059669; color: #fff; font-size: 8.5px; font-weight: 800; padding: 2px 6px; border-radius: 5px; }
.sub { padding: 7px 12px 2px; font-size: 10.5px; color: ${t.muted}; }
.cols { padding: 6px 12px 10px; display: flex; flex-direction: column; gap: 4px; font-family: "JetBrains Mono", monospace; font-size: 10.5px; }
.cols > div { display: flex; align-items: center; gap: 6px; }
.k { font-size: 8px; font-weight: 800; padding: 1px 4px; border-radius: 4px; width: 22px; text-align: center; }
.k.pk { background: #fef3c7; color: #b45309; }
.k.fk { background: #dbeafe; color: #1d4ed8; }`,
    };
  }

  if (archetype === 'api_contract') {
    const t = getTokens(input.theme, '#4f46e5');
    return {
      archetype,
      size: { width: 280, height: 150 },
      html: `<div class="root ep">
  <div class="hdr"><span class="mth">API</span><strong>${title}</strong></div>
  <p class="sub">${subtitle}</p>
  <div class="foot"><span>JSON · Auth · RateLimit</span><span class="ok">99.98% SLA</span></div>
</div>`,
      css: `${cssBase(t, '#4f46e5')}
.ep { padding: 12px 14px; gap: 8px; justify-content: space-between; }
.hdr { display: flex; align-items: center; gap: 8px; font-size: 13px; }
.mth { background: #4f46e5; color: #fff; font-size: 9px; font-weight: 800; padding: 2px 7px; border-radius: 5px; }
.sub { font-size: 11px; color: ${t.muted}; line-height: 1.35; }
.foot { display: flex; justify-content: space-between; font-size: 10px; color: ${t.muted}; border-top: 1px solid ${t.border}; padding-top: 6px; }
.ok { color: ${t.successFg}; font-weight: 700; }`,
    };
  }

  if (archetype === 'ai_agent') {
    const t = getTokens(input.theme, '#7c3aed');
    return {
      archetype,
      size: { width: 280, height: 152 },
      html: `<div class="root ag">
  <div class="hdr"><span class="pill">AI ENGINE</span><span class="live">● ACTIVE</span></div>
  <div class="ttl">${title}</div>
  <p class="sub">${subtitle}</p>
  <div class="foot"><span>Guardrails: Verified</span><span>&lt; 320ms</span></div>
</div>`,
      css: `${cssBase(t, '#7c3aed')}
.ag { padding: 12px 14px; gap: 6px; justify-content: space-between; }
.hdr { display: flex; justify-content: space-between; align-items: center; }
.pill { background: #7c3aed; color: #fff; font-size: 9px; font-weight: 800; padding: 2px 8px; border-radius: 99px; }
.live { color: ${t.successFg}; font-size: 9.5px; font-weight: 800; }
.ttl { font-size: 13.5px; font-weight: 700; }
.sub { font-size: 11px; color: ${t.muted}; line-height: 1.35; }
.foot { display: flex; justify-content: space-between; font-size: 10px; background: ${t.surface}; padding: 5px 8px; border-radius: 6px; color: ${t.muted}; }`,
    };
  }

  if (archetype === 'dashboard_browser') {
    const t = getTokens(input.theme, '#475569');
    return {
      archetype,
      size: { width: 340, height: 228 },
      html: `<div class="root scr">
  <div class="top">
    <div class="dots"><i class="d r"></i><i class="d y"></i><i class="d g"></i></div>
    <span class="url">https://${slugifyHost(input.label)}.excalicanvas.pl</span>
  </div>
  <div class="body">
    <div class="trow"><strong>${title}</strong><span class="pill">APP VIEW</span></div>
    <p class="sub">${subtitle}</p>
    <div class="kpis">
      <div class="k"><span>${isPl ? 'Aktywni' : 'Active'}</span><strong>1 284</strong></div>
      <div class="k"><span>${isPl ? 'Wzrost' : 'Growth'}</span><strong class="up">+18.4%</strong></div>
    </div>
  </div>
</div>`,
      css: `${cssBase(t, '#475569')}
.top { display: flex; align-items: center; gap: 10px; padding: 8px 12px; background: ${t.surface}; border-bottom: 1px solid ${t.border}; }
.dots { display: flex; gap: 5px; }
.d { width: 8px; height: 8px; border-radius: 99px; display: inline-block; }
.r { background: #ef4444; } .y { background: #f59e0b; } .g { background: #22c55e; }
.url { flex: 1; padding: 3px 8px; border-radius: 6px; border: 1px solid ${t.border}; background: ${t.bg}; font-family: "JetBrains Mono", monospace; font-size: 10px; color: ${t.muted}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.body { flex: 1; padding: 12px 14px; display: flex; flex-direction: column; justify-content: space-between; gap: 8px; }
.trow { display: flex; justify-content: space-between; align-items: center; font-size: 14px; }
.pill { background: ${t.accentSoft}; color: ${t.accentText}; font-size: 8.5px; font-weight: 800; padding: 2px 7px; border-radius: 6px; }
.sub { font-size: 11px; color: ${t.muted}; line-height: 1.35; }
.kpis { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.k { padding: 7px 9px; border-radius: 8px; background: ${t.surface}; border: 1px solid ${t.border}; display: flex; flex-direction: column; gap: 2px; font-size: 10px; color: ${t.muted}; }
.k strong { font-size: 13.5px; color: ${t.fg}; }
.k strong.up { color: ${t.successFg}; }`,
    };
  }

  // Generic rich bespoke custom UI card
  const t = getTokens(input.theme, '#6366f1');
  return {
    archetype: 'custom_ui_card',
    size: { width: 292, height: 184 },
    html: `<div class="root ccard">
  <div class="hdr"><strong>${title}</strong><span class="pill">CUSTOM</span></div>
  <p class="sub">${subtitle}</p>
  <div class="foot"><span>Code Edit · Live UI</span><span class="ok">Ready ✓</span></div>
</div>`,
    css: `${cssBase(t, '#6366f1')}
.ccard { padding: 14px 16px; gap: 8px; justify-content: space-between; }
.hdr { display: flex; justify-content: space-between; align-items: center; font-size: 13.5px; }
.pill { background: ${t.accentSoft}; color: ${t.accentText}; font-size: 8.5px; font-weight: 800; padding: 2px 7px; border-radius: 99px; }
.sub { font-size: 11px; color: ${t.muted}; line-height: 1.4; }
.foot { display: flex; justify-content: space-between; font-size: 10px; color: ${t.muted}; border-top: 1px solid ${t.border}; padding-top: 6px; }
.ok { color: ${t.successFg}; font-weight: 700; }`,
  };
}

export function getCustomComponentArchetypesList(theme: ThemeMode = 'light'): Array<{
  id: CustomArchetypeId;
  label: string;
  spec: CustomComponentSynthesisOutput;
}> {
  const presets: Array<{ id: CustomArchetypeId; label: string; sample: CustomComponentSynthesisInput }> = [
    { id: 'register', label: 'Ekran Rejestracji', sample: { label: 'Register Screen', subtitle: 'Utwórz nowe konto', domainKind: 'ui_component', theme } },
    { id: 'otp_reset', label: '2FA / OTP Kod', sample: { label: 'Weryfikacja 2FA OTP', subtitle: 'Wpisz 6-cyfrowy kod z aplikacji', domainKind: 'ui_component', theme } },
    { id: 'checkout', label: 'Checkout / BLIK', sample: { label: 'Podsumowanie płatności', subtitle: 'Bezpieczna płatność Pro', domainKind: 'ui_component', theme } },
    { id: 'pricing', label: 'Cennik SaaS', sample: { label: 'Wybierz plan', subtitle: 'Miesięcznie lub rocznie -20%', domainKind: 'ui_component', theme } },
    { id: 'settings_profile', label: 'Profil / Ustawienia', sample: { label: 'Ustawienia konta', subtitle: 'Zarządzaj prywatnością', domainKind: 'ui_component', theme } },
    { id: 'dashboard_browser', label: 'Ekran Dashboard', sample: { label: 'Home Workspace', subtitle: 'Analityka i aktywność zespołu', domainKind: 'ui_component', theme } },
  ];

  return presets
    .map((p) => {
      const spec = synthesizeRichCustomComponent(p.sample);
      return spec ? { id: p.id, label: p.label, spec } : null;
    })
    .filter((x): x is { id: CustomArchetypeId; label: string; spec: CustomComponentSynthesisOutput } => Boolean(x));
}
