import { buildConnectedArrow } from '../connectors/ArrowEngine';
import { validateAndRepairBindings } from '../connectors/BindingValidator';
import type { BaseElement, StyleDefaults } from '../core/types';
import { createElement } from '../elements/ElementFactory';
import { getGroupBounds } from '../geometry/Bounds';
import { createSmartElement } from '../smart/coreRegistry';

export type StencilPresetId =
  | 'stride_threat_model'
  | 'bpmn_order_swimlane'
  | 'data_mesh_domains'
  | 'saas_ui_wireframe'
  | 'incident_war_room'
  | 'kubernetes_ingress_mesh';

export interface StencilPresetMeta {
  id: StencilPresetId;
  title: string;
  description: string;
  category: string;
  estimatedElements: number;
}

export const STENCIL_PRESETS_CATALOG: StencilPresetMeta[] = [
  {
    id: 'stride_threat_model',
    title: 'STRIDE Security Threat Model',
    description: 'Trust boundary zones covering Client, WAF, OAuth IdP, OPA RBAC, KMS, and Immutable SIEM.',
    category: 'Security',
    estimatedElements: 12,
  },
  {
    id: 'bpmn_order_swimlane',
    title: 'BPMN E-Commerce Checkout Swimlanes',
    description: 'Customer, Checkout API, Payment PSP, and Warehouse Fulfillment horizontal lanes.',
    category: 'Process',
    estimatedElements: 11,
  },
  {
    id: 'data_mesh_domains',
    title: 'Domain-Oriented Data Mesh Topology',
    description: 'Order & Customer domain data products feeding Bronze/Silver/Gold lakehouse and BI.',
    category: 'Data',
    estimatedElements: 11,
  },
  {
    id: 'saas_ui_wireframe',
    title: 'SaaS App Analytics Wireframe',
    description: 'Responsive application frame with Navbar, Sidebar, KPI tiles, Chart, Data Table, and AI Copilot.',
    category: 'UI / UX',
    estimatedElements: 8,
  },
  {
    id: 'incident_war_room',
    title: 'SRE On-Call Incident Runbook',
    description: 'Prometheus Alert -> Alertmanager -> Triage Check -> Feature Flag Kill-Switch -> Rollback & Postmortem.',
    category: 'SRE',
    estimatedElements: 10,
  },
  {
    id: 'kubernetes_ingress_mesh',
    title: 'Kubernetes Ingress + Service Mesh',
    description: 'Geo-DNS -> Cloudflare Edge -> Ingress ALB -> Envoy Mesh Pods -> Read Replica & Redis.',
    category: 'Cloud',
    estimatedElements: 12,
  },
];

function wrapFrame(
  title: string,
  elements: BaseElement[],
  stroke = '#4f46e5',
  bg = 'rgba(79, 70, 229, 0.04)',
): BaseElement[] {
  const bounds = getGroupBounds(elements);
  if (!bounds) return elements;
  const frame = createElement({
    type: 'frame',
    x: Math.round(bounds.x - 28),
    y: Math.round(bounds.y - 52),
    width: Math.round(bounds.width + 56),
    height: Math.round(bounds.height + 84),
    name: title,
    strokeColor: stroke,
    backgroundColor: bg,
  });
  elements.forEach((el) => {
    el.frameId = frame.id;
  });
  return validateAndRepairBindings([frame, ...elements]);
}

export function instantiateStencilPreset(
  presetId: StencilPresetId,
  originX: number,
  originY: number,
  defaults?: Partial<StyleDefaults>,
): BaseElement[] {
  switch (presetId) {
    case 'stride_threat_model': {
      const client = createSmartElement('ui.browser_frame', originX, originY + 80, { title: 'Untrusted Browser' });
      const waf = createSmartElement('sec.rate_shield', originX + 270, originY + 80);
      const idp = createSmartElement('sec.webauthn_passkey', originX + 540, originY);
      const opa = createSmartElement('sec.opa_policy', originX + 540, originY + 150);
      const kms = createSmartElement('sec.secrets_rotation', originX + 820, originY);
      const siem = createSmartElement('sec.siem_correlator', originX + 820, originY + 150);
      const edges = [
        buildConnectedArrow(client, waf, { label: 'HTTPS TLS 1.3', defaults }),
        buildConnectedArrow(waf, idp, { label: 'FIDO2 Auth', defaults }),
        buildConnectedArrow(waf, opa, { label: 'Check ABAC', defaults }),
        buildConnectedArrow(opa, kms, { label: 'Lease Key', dashed: true, defaults }),
        buildConnectedArrow(opa, siem, { label: 'Audit Event', dashed: true, defaults }),
      ];
      return wrapFrame('STRIDE Trust Boundary Architecture', [client, waf, idp, opa, kms, siem, ...edges], '#be123c', 'rgba(190, 18, 60, 0.04)');
    }

    case 'bpmn_order_swimlane': {
      const s = createSmartElement('flow.start', originX, originY + 80, { title: 'Koszyk -> Zamów' });
      const chk = createSmartElement('fin.payment_intent', originX + 220, originY + 60, { title: 'Autoryzuj płatność' });
      const dec = createSmartElement('flow.decision', originX + 490, originY + 66, { title: 'Płatność OK?' });
      const ship = createSmartElement('flow.process', originX + 740, originY, { title: 'Wysyłka kurierem' });
      const ref = createSmartElement('fin.refund_orchestrator', originX + 740, originY + 150, { title: 'Anuluj i powiadom' });
      const edges = [
        buildConnectedArrow(s, chk, { label: 'POST /orders', defaults }),
        buildConnectedArrow(chk, dec, { label: 'PSP Result', defaults }),
        buildConnectedArrow(dec, ship, { label: 'Tak', defaults }),
        buildConnectedArrow(dec, ref, { label: 'Nie (Retry/Fail)', dashed: true, defaults }),
      ];
      return wrapFrame('BPMN Checkout & Fulfillment Process', [s, chk, dec, ship, ref, ...edges], '#047857', 'rgba(4, 120, 87, 0.04)');
    }

    case 'data_mesh_domains': {
      const src = createSmartElement('data.cdc_debezium', originX, originY + 80);
      const br = createSmartElement('data.bronze_layer', originX + 270, originY + 80);
      const sv = createSmartElement('data.silver_layer', originX + 540, originY + 80);
      const qa = createSmartElement('data.quality_gate', originX + 540, originY + 230);
      const gd = createSmartElement('data.gold_mart', originX + 810, originY + 80);
      const bq = createSmartElement('cloud.gcp_bigquery', originX + 1080, originY + 80);
      const edges = [
        buildConnectedArrow(src, br, { label: 'CDC Events', defaults }),
        buildConnectedArrow(br, sv, { label: 'Clean & Model', defaults }),
        buildConnectedArrow(sv, qa, { label: 'Contract Check', dashed: true, defaults }),
        buildConnectedArrow(sv, gd, { label: 'Star Mart', defaults }),
        buildConnectedArrow(gd, bq, { label: 'BI Sync', defaults }),
      ];
      return wrapFrame('Domain Data Mesh Medallion', [src, br, sv, qa, gd, bq, ...edges], '#0369a1', 'rgba(3, 105, 161, 0.04)');
    }

    case 'saas_ui_wireframe': {
      const nav = createSmartElement('ui.navbar', originX, originY);
      nav.width = 760;
      const side = createSmartElement('ui.sidebar', originX, originY + 68);
      side.width = 180;
      side.height = 360;
      const kpi = createSmartElement('ui.kpi_card', originX + 198, originY + 68);
      kpi.width = 270;
      const chart = createSmartElement('ui.line_chart', originX + 486, originY + 68);
      chart.width = 274;
      const tbl = createSmartElement('ui.data_table', originX + 198, originY + 210);
      tbl.width = 562;
      tbl.height = 218;
      return wrapFrame('SaaS Analytics Workspace Wireframe', [nav, side, kpi, chart, tbl], '#4f46e5', 'rgba(79, 70, 229, 0.04)');
    }

    case 'incident_war_room': {
      const prom = createSmartElement('cloud.prometheus_metrics', originX, originY + 80);
      const alrt = createSmartElement('sec.alertmanager', originX + 270, originY + 80);
      const runbook = createSmartElement('sec.incident_runbook', originX + 540, originY + 80);
      const ff = createSmartElement('sec.feature_flag', originX + 810, originY, { title: 'Kill Switch Flag' });
      const gate = createSmartElement('sec.canary_gate', originX + 810, originY + 155, { title: 'Auto-Rollback Pod' });
      const edges = [
        buildConnectedArrow(prom, alrt, { label: 'SLO Burn >2x', defaults }),
        buildConnectedArrow(alrt, runbook, { label: 'Page On-Call', defaults }),
        buildConnectedArrow(runbook, ff, { label: 'Disable Bad Flag', defaults }),
        buildConnectedArrow(runbook, gate, { label: 'Revert Release', dashed: true, defaults }),
      ];
      return wrapFrame('SRE On-Call Incident Escalation', [prom, alrt, runbook, ff, gate, ...edges], '#d97706', 'rgba(217, 119, 6, 0.04)');
    }

    case 'kubernetes_ingress_mesh':
    default: {
      const dns = createSmartElement('cloud.dns_route53', originX, originY + 80);
      const cf = createSmartElement('cloud.cloudflare_worker', originX + 260, originY + 80);
      const aks = createSmartElement('cloud.azure_aks', originX + 520, originY + 80);
      const redis = createSmartElement('arch.cache', originX + 790, originY);
      const db = createSmartElement('arch.read_replica', originX + 790, originY + 150);
      const edges = [
        buildConnectedArrow(dns, cf, { label: 'Anycast Geo', defaults }),
        buildConnectedArrow(cf, aks, { label: 'mTLS Upstream', defaults }),
        buildConnectedArrow(aks, redis, { label: 'Session/Cache', defaults }),
        buildConnectedArrow(aks, db, { label: 'Read SQL', defaults }),
      ];
      return wrapFrame('Kubernetes Edge + Service Mesh', [dns, cf, aks, redis, db, ...edges], '#1d4ed8', 'rgba(29, 78, 216, 0.04)');
    }
  }
}
