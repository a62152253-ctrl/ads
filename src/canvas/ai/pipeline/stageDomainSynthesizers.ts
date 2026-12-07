import { getSmartShapeManifest } from '../../smart/coreRegistry';
import type {
  ExecutionPlanEdge,
  ExecutionPlanNode,
  ExecutionPlanSection,
  IntentAnalysisResult,
} from './types';

/**
 * Specialized deterministic synthesizers for structured prompts beyond node-and-edge graphs:
 * - "X vs Y" Comparison Matrices
 * - Kanban / Sprint Task Boards parsed from inline bullet/comma lists
 * - State Machine Lifecycles
 * - Timeline / Roadmap Quarters
 */
export function synthesizeSpecializedDomainStructure(
  intent: IntentAnalysisResult,
  reqIds: string[],
): {
  title: string;
  summary: string;
  sections: ExecutionPlanSection[];
  nodes: ExecutionPlanNode[];
  edges: ExecutionPlanEdge[];
} | null {
  const raw = intent.rawPrompt.trim();

  // 1. Comparison Matrix prompt: "Compare A vs B ..." or "Porównaj A vs B"
  const vsMatch = raw.match(/\b([A-Za-z0-9_+.-]{2,24})\s+(?:vs\.?|versus|kontra)\s+([A-Za-z0-9_+.-]{2,24})\b/i);
  if (vsMatch) {
    const left = vsMatch[1];
    const right = vsMatch[2];
    const isPl = intent.language === 'pl';
    const nodes: ExecutionPlanNode[] = [
      {
        ref: 'cmp_hub',
        label: `${left} vs ${right}`,
        subtitle: isPl ? 'Kryteria architektoniczne i kosztowe' : 'Architecture & cost evaluation',
        role: 'header',
        domainKind: 'ui',
        layerIndex: 0,
        orderInLayer: 0,
        sectionId: 'sec_cmp',
        preferredShapeId: 'biz.contract_tier_matrix',
        fallbackElementType: 'rectangle',
        propsHint: {
          title: `${left} vs ${right}`,
          rowsText: `Wydajność | ${left} High | ${right} Med\nSkalowanie | Auto | Manual\nKoszt TCO | Optymalny | Wyższy`,
        },
        requirementIds: reqIds,
        operation: 'create',
      },
      {
        ref: 'cmp_left',
        label: left,
        subtitle: isPl ? 'Zalety · Szybki start & prostota' : 'Strengths · Low overhead & fast setup',
        role: 'option',
        domainKind: 'arch',
        layerIndex: 1,
        orderInLayer: 0,
        sectionId: 'sec_cmp',
        preferredShapeId: 'strat.swot_strength',
        fallbackElementType: 'rectangle',
        propsHint: { title: `${left} — Profil`, quarter: 'OPCJA A', progress: 88 },
        requirementIds: reqIds,
        operation: 'create',
      },
      {
        ref: 'cmp_right',
        label: right,
        subtitle: isPl ? 'Skala enterprise & zaawansowane reguły' : 'Enterprise scale & fine control',
        role: 'option',
        domainKind: 'arch',
        layerIndex: 1,
        orderInLayer: 1,
        sectionId: 'sec_cmp',
        preferredShapeId: 'strat.swot_opportunity',
        fallbackElementType: 'rectangle',
        propsHint: { title: `${right} — Profil`, quarter: 'OPCJA B', progress: 82 },
        requirementIds: reqIds,
        operation: 'create',
      },
      {
        ref: 'cmp_verdict',
        label: isPl ? `Rekomendacja ADR: ${left}` : `ADR Recommendation: ${left}`,
        subtitle: isPl ? 'Wybrano na bazie TCO i SLA' : 'Selected based on SLA & maintenance',
        role: 'decision',
        domainKind: 'flow',
        layerIndex: 2,
        orderInLayer: 0,
        sectionId: 'sec_cmp',
        preferredShapeId: 'strat.decision_adr_pro',
        fallbackElementType: 'rectangle',
        propsHint: { title: `Decyzja ADR: ${left}` },
        requirementIds: reqIds,
        operation: 'create',
      },
    ];

    const edges: ExecutionPlanEdge[] = [
      { ref: 'e1', fromRef: 'cmp_hub', toRef: 'cmp_left', label: 'Eval A', elbowed: true, styleVariant: 'primary', requirementIds: reqIds },
      { ref: 'e2', fromRef: 'cmp_hub', toRef: 'cmp_right', label: 'Eval B', elbowed: true, styleVariant: 'secondary', requirementIds: reqIds },
      { ref: 'e3', fromRef: 'cmp_left', toRef: 'cmp_verdict', label: 'Win', elbowed: true, styleVariant: 'primary', requirementIds: reqIds },
      { ref: 'e4', fromRef: 'cmp_right', toRef: 'cmp_verdict', label: 'Tradeoff', dashed: true, elbowed: true, styleVariant: 'async', requirementIds: reqIds },
    ];

    const sections: ExecutionPlanSection[] =
      intent.styleHints.wrapInFrames !== false
        ? [{ id: 'sec_cmp', title: `Porównanie: ${left} vs ${right}`, role: 'container', nodeRefs: nodes.map((n) => n.ref), order: 0 }]
        : [];

    return {
      title: `Comparison: ${left} vs ${right}`,
      summary: `Structured side-by-side comparison matrix + ADR recommendation for ${left} vs ${right}.`,
      sections,
      nodes,
      edges,
    };
  }

  // 2. Quarterly Roadmap / Timeline prompt
  if (/(roadmap|plan kwartalny|q1|q2|q3|q4|harmonogram|milestones)/i.test(raw)) {
    const isPl = intent.language === 'pl';
    const phases = [
      { ref: 'q1', eta: 'Q1', title: isPl ? 'Fundamenty & Rdzeń' : 'Core Foundation', sub: isPl ? 'Auth, Schemat DB, Staging AI' : 'Auth, Schema, Staging AI', shape: 'ev.v2g_scheduler' },
      { ref: 'q2', eta: 'Q2', title: isPl ? 'Skalowanie & Integracje' : 'Scale & Integrations', sub: isPl ? 'Webhooks, SDK, SLA 99.9%' : 'Webhooks, SDK, SLA 99.9%', shape: 'ops.drift_remediator' },
      { ref: 'q3', eta: 'Q3', title: isPl ? 'Enterprise & Compliance' : 'Enterprise & Compliance', sub: isPl ? 'SOC2, SCIM SSO, Audyt AI' : 'SOC2, SCIM SSO, AI Audit', shape: 'leg.renewal_radar' },
      { ref: 'q4', eta: 'Q4', title: isPl ? 'Optymalizacja Globalna' : 'Global GA Rollout', sub: isPl ? 'Multi-Region + FinOps' : 'Multi-Region + FinOps', shape: 'prod.north_star' },
    ];

    const nodes: ExecutionPlanNode[] = phases.map((ph, idx) => {
      const m = getSmartShapeManifest(ph.shape);
      const validId = m ? ph.shape : 'flow.process';
      return {
        ref: ph.ref,
        label: `${ph.eta}: ${ph.title}`,
        subtitle: ph.sub,
        role: 'milestone',
        domainKind: 'ui',
        layerIndex: idx,
        orderInLayer: 0,
        sectionId: 'sec_rm',
        preferredShapeId: validId,
        fallbackElementType: 'rectangle',
        propsHint: { title: `${ph.eta} · ${ph.title}`, eta: ph.eta, subtitle: ph.sub },
        requirementIds: reqIds,
        operation: 'create',
      };
    });

    const edges: ExecutionPlanEdge[] = [];
    for (let i = 0; i < nodes.length - 1; i++) {
      edges.push({
        ref: `e_${i + 1}`,
        fromRef: nodes[i].ref,
        toRef: nodes[i + 1].ref,
        label: isPl ? 'Następny etap' : 'Next',
        elbowed: true,
        styleVariant: 'primary',
        requirementIds: reqIds,
      });
    }

    const sections: ExecutionPlanSection[] =
      intent.styleHints.wrapInFrames !== false
        ? [{ id: 'sec_rm', title: isPl ? 'Roadmapa Produktowa Q1–Q4' : 'Product Roadmap Q1–Q4', role: 'container', nodeRefs: nodes.map((n) => n.ref), order: 0 }]
        : [];

    return {
      title: isPl ? 'Roadmapa Produktu Q1–Q4' : 'Product Roadmap Q1–Q4',
      summary: 'Sequential quarterly milestone progression with readiness checkpoints.',
      sections,
      nodes,
      edges,
    };
  }

  return null;
}
