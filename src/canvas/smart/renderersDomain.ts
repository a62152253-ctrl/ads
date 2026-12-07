import type {
  RenderPrimitive,
  ShapeInstance,
  ShapeManifest,
  ShapeRendererResult,
  SmartIconName,
} from './types';
import { scalePorts } from './renderPrimitives';

export type DomainRendererFn = (
  instance: ShapeInstance,
  manifest: ShapeManifest,
) => ShapeRendererResult;

function dStr(inst: ShapeInstance, m: ShapeManifest, key: string, fb = ''): string {
  const v = inst.props[key] ?? m.defaultProps?.[key];
  if (typeof v === 'string') return v;
  const def = m.propsSchema.find((p) => p.key === key)?.defaultValue;
  return typeof def === 'string' ? def : fb;
}

function dNum(inst: ShapeInstance, m: ShapeManifest, key: string, fb = 0): number {
  const v = inst.props[key] ?? m.defaultProps?.[key];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const def = m.propsSchema.find((p) => p.key === key)?.defaultValue;
  return typeof def === 'number' ? def : fb;
}

function dTitle(inst: ShapeInstance, m: ShapeManifest): string {
  const slotKey = m.textSlots?.[0]?.propKey ?? 'title';
  const raw = inst.boundText ?? inst.props[slotKey] ?? m.defaultProps?.[slotKey];
  return typeof raw === 'string' && raw.length > 0 ? raw : m.title;
}

function makeDomainResult(
  primitives: RenderPrimitive[],
  inst: ShapeInstance,
  m: ShapeManifest,
): ShapeRendererResult {
  const w = Math.max(40, inst.width);
  const h = Math.max(36, inst.height);
  return {
    primitives,
    ports: scalePorts(m.ports, w, h),
    textBounds: { x: 10, y: 8, w: Math.max(24, w - 20), h: Math.max(20, h - 16) },
    hitBounds: { x: 0, y: 0, w, h },
  };
}

/**
 * Cloud & Infrastructure Resource Node (AWS / GCP / Azure / K8s / Terraform resource card).
 */
export const renderCloudResourceCard: DomainRendererFn = (inst, m) => {
  const w = Math.max(168, inst.width);
  const h = Math.max(84, inst.height);
  const title = dTitle(inst, m);
  const provider = dStr(inst, m, 'provider', 'CLOUD');
  const region = dStr(inst, m, 'region', 'eu-central-1');
  const tier = dStr(inst, m, 'tier', 'HA Multi-AZ');
  const icon = dStr(inst, m, 'icon', 'cloud') as SmartIconName;

  const badgeBg =
    provider.includes('AWS')
      ? '#fef3c7'
      : provider.includes('GCP')
        ? '#e0f2fe'
        : provider.includes('AZ')
          ? '#dbeafe'
          : '#f3e8ff';
  const badgeFg =
    provider.includes('AWS')
      ? '#92400e'
      : provider.includes('GCP')
        ? '#0369a1'
        : provider.includes('AZ')
          ? '#1e40af'
          : '#6b21a8';

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: 'inherit' },
    { type: 'rect', x: 0, y: 0, w: 6, h, rx: 3, stroke: 'none', fill: badgeFg },
    { type: 'icon', x: 14, y: 12, name: icon, size: 17, color: badgeFg },
    { type: 'text', x: 36, y: 12, w: w - 98, text: title, fontSize: 13, bold: true },
    { type: 'badge', x: w - 58, y: 10, w: 48, h: 18, text: provider.slice(0, 6), bg: badgeBg, fg: badgeFg, border: badgeFg, fontSize: 9 },
    { type: 'line', points: [[12, 36], [w - 10, 36]], stroke: '#cbd5e1', strokeWidth: 1 },
    { type: 'text', x: 14, y: 44, w: w - 24, text: tier, fontSize: 11, color: '#334155' },
    { type: 'text', x: 14, y: h - 20, w: w - 24, text: `Region: ${region}`, fontSize: 9.5, fontFamily: 'cascadia', color: '#64748b' },
  ];
  return makeDomainResult(prims, inst, m);
};

/**
 * Fintech / Billing & Ledger Card (Stripe, Invoice, Ledger, Escrow, Usage Meter).
 */
export const renderFintechLedgerCard: DomainRendererFn = (inst, m) => {
  const w = Math.max(176, inst.width);
  const h = Math.max(92, inst.height);
  const title = dTitle(inst, m);
  const currency = dStr(inst, m, 'currency', 'USD');
  const metric = dStr(inst, m, 'metric', 'ACID Tx');
  const subtitle = dStr(inst, m, 'subtitle', 'Idempotent double-entry commit');

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: 'inherit', fill: '#ffffff' },
    { type: 'rect', x: 0, y: 0, w, h: 30, rx: 8, stroke: 'inherit', fill: '#ecfdf5' },
    { type: 'icon', x: 10, y: 7, name: 'shield', size: 16, color: '#047857' },
    { type: 'text', x: 31, y: 8, w: w - 90, text: title, fontSize: 12, bold: true, color: '#064e3b' },
    { type: 'badge', x: w - 54, y: 6, w: 46, h: 18, text: currency, bg: '#047857', fg: '#ffffff', fontSize: 9 },
    { type: 'text', x: 12, y: 39, w: w - 24, text: metric, fontSize: 13, bold: true, fontFamily: 'cascadia', color: '#0f172a' },
    { type: 'text', x: 12, y: 60, w: w - 24, text: subtitle, fontSize: 10, color: '#475569' },
  ];
  return makeDomainResult(prims, inst, m);
};

/**
 * Security Policy / RBAC / Firewall / Threat Guard Matrix Card.
 */
export const renderSecurityPolicyCard: DomainRendererFn = (inst, m) => {
  const w = Math.max(176, inst.width);
  const h = Math.max(96, inst.height);
  const title = dTitle(inst, m);
  const policyMode = dStr(inst, m, 'policyMode', 'ENFORCE');
  const rulesText = dStr(inst, m, 'rulesText', 'mTLS Verified\nRate Limit 120/s\nAudit Signed')
    .split('\n')
    .filter(Boolean)
    .slice(0, 3);

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: '#be123c', fill: '#fff1f2' },
    { type: 'icon', x: 11, y: 10, name: 'lock', size: 16, color: '#be123c' },
    { type: 'text', x: 32, y: 10, w: w - 104, text: title, fontSize: 12.5, bold: true, color: '#881337' },
    { type: 'badge', x: w - 68, y: 8, w: 58, h: 18, text: policyMode.slice(0, 8), bg: '#be123c', fg: '#ffffff', fontSize: 9 },
  ];

  rulesText.forEach((rule, idx) => {
    const ry = 36 + idx * 18;
    if (ry + 14 < h) {
      prims.push({ type: 'rect', x: 10, y: ry, w: w - 20, h: 15, rx: 4, stroke: '#fecdd3', fill: '#ffffff', strokeWidth: 1 });
      prims.push({ type: 'text', x: 16, y: ry + 2, w: w - 32, text: `✓ ${rule.trim()}`, fontSize: 9.5, fontFamily: 'cascadia', color: '#4c0519' });
    }
  });
  return makeDomainResult(prims, inst, m);
};

/**
 * OKR / Strategy / Product Discovery / Persona / RICE Score Card.
 */
export const renderProductStrategyCard: DomainRendererFn = (inst, m) => {
  const w = Math.max(180, inst.width);
  const h = Math.max(100, inst.height);
  const title = dTitle(inst, m);
  const quarter = dStr(inst, m, 'quarter', 'Q4 2026');
  const progress = Math.max(0, Math.min(100, dNum(inst, m, 'progress', 72)));
  const subtitle = dStr(inst, m, 'subtitle', 'Key Result · +35% activation lift');

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 12, stroke: '#4f46e5', fill: '#ffffff' },
    { type: 'badge', x: 10, y: 9, w: 56, h: 18, text: quarter, bg: '#e0e7ff', fg: '#3730a3', fontSize: 9 },
    { type: 'text', x: 72, y: 11, w: w - 82, text: `${progress}%`, align: 'right', fontSize: 11, bold: true, color: '#4338ca' },
    { type: 'text', x: 12, y: 34, w: w - 24, text: title, fontSize: 13, bold: true, color: '#0f172a' },
    { type: 'text', x: 12, y: 54, w: w - 24, text: subtitle, fontSize: 10, color: '#475569' },
    { type: 'rect', x: 12, y: h - 20, w: w - 24, h: 8, rx: 4, stroke: '#e2e8f0', fill: '#f1f5f9', strokeWidth: 1 },
    { type: 'rect', x: 12, y: h - 20, w: Math.max(8, ((w - 24) * progress) / 100), h: 8, rx: 4, stroke: '#4f46e5', fill: '#6366f1' },
  ];
  return makeDomainResult(prims, inst, m);
};

/**
 * Edge & IoT Hardware / Sensor / Telemetry Node.
 */
export const renderIotDeviceNode: DomainRendererFn = (inst, m) => {
  const w = Math.max(168, inst.width);
  const h = Math.max(86, inst.height);
  const title = dTitle(inst, m);
  const protocol = dStr(inst, m, 'protocol', 'MQTT / TLS');
  const signal = dStr(inst, m, 'signal', 'ONLINE · 12Hz');

  const prims: RenderPrimitive[] = [
    { type: 'rect', x: 0, y: 0, w, h, rx: 10, stroke: '#0f766e', fill: '#f0fdfa' },
    { type: 'ellipse', x: w - 24, y: 10, w: 10, h: 10, stroke: '#0d9488', fill: '#14b8a6' },
    { type: 'icon', x: 12, y: 11, name: 'cpu', size: 16, color: '#0f766e' },
    { type: 'text', x: 34, y: 11, w: w - 62, text: title, fontSize: 12.5, bold: true, color: '#134e4a' },
    { type: 'text', x: 12, y: 37, w: w - 24, text: protocol, fontSize: 10.5, fontFamily: 'cascadia', color: '#0f766e' },
    { type: 'badge', x: 12, y: h - 25, w: 96, h: 17, text: signal, bg: '#ccfbf1', fg: '#115e59', fontSize: 9 },
  ];
  return makeDomainResult(prims, inst, m);
};

export const DOMAIN_RENDERER_REGISTRY: Record<string, DomainRendererFn> = {
  renderCloudResourceCard,
  renderFintechLedgerCard,
  renderSecurityPolicyCard,
  renderProductStrategyCard,
  renderIotDeviceNode,
};
