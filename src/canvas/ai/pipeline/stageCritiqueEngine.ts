import { evaluateDiagramQualityScorecard, analyzeGraphTopology } from './diagramEvaluators';
import type { BaseElement } from '../../core/types';
import type { ExecutionPlan, IntentAnalysisResult } from './types';

export interface DomainCompletenessFinding {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  category: 'security' | 'reliability' | 'data' | 'ux' | 'clarity';
  title: string;
  suggestion: string;
}

export interface CritiqueEvaluationSummary {
  architecturalScore: number;
  visualScore: number;
  combinedScore: number;
  findings: DomainCompletenessFinding[];
  recommendedActions: string[];
}

/**
 * Evaluates an ExecutionPlan BEFORE canvas generation (Stage 06 Plan Re-evaluation advisor)
 * and AFTER generation (Stage 11/14 Critique) to catch missing enterprise building blocks.
 */
export function evaluateDomainCompleteness(
  intent: IntentAnalysisResult,
  plan: ExecutionPlan,
): DomainCompletenessFinding[] {
  const findings: DomainCompletenessFinding[] = [];
  const lowerAll = plan.nodes
    .map((n) => `${n.label} ${n.subtitle ?? ''} ${n.preferredShapeId ?? ''} ${n.role}`.toLowerCase())
    .join(' | ');

  if (intent.diagramType === 'architecture' || intent.diagramType === 'data_pipeline') {
    const hasIngress = /gateway|cdn|waf|proxy|load balancer/.test(lowerAll);
    const hasPersistence = /db|database|postgres|sql|vector|cache|s3|warehouse|lake|ledger/.test(lowerAll);
    const hasObservability = /otel|telemetry|grafana|prometheus|audit|monitoring|log|siem/.test(lowerAll);
    const hasSecurity = /waf|auth|oauth|oidc|kms|vault|opa|rbac|dlp|security|passkey/.test(lowerAll);

    if (hasIngress && !hasSecurity && plan.nodes.length >= 4) {
      findings.push({
        id: 'crit_missing_sec',
        severity: 'warning',
        category: 'security',
        title: 'Ingress lacks explicit Security / Auth policy layer',
        suggestion: 'Ensure gateway or edge tier specifies JWT/OIDC verification, WAF rate-limiting, or RBAC checks.',
      });
    }
    if (hasPersistence && !hasObservability && plan.nodes.length >= 5) {
      findings.push({
        id: 'crit_missing_obs',
        severity: 'info',
        category: 'reliability',
        title: 'No dedicated Telemetry / Audit node visible',
        suggestion: 'Consider connecting OpenTelemetry Collector, Audit Log, or Alertmanager to critical paths.',
      });
    }
  }

  // Check disconnected edges in plan
  const refSet = new Set(plan.nodes.map((n) => n.ref));
  for (const edge of plan.edges) {
    if (!refSet.has(edge.fromRef) || !refSet.has(edge.toRef)) {
      findings.push({
        id: `crit_bad_edge_${edge.ref}`,
        severity: 'critical',
        category: 'clarity',
        title: `Dangling edge "${edge.label ?? edge.ref}" references missing node`,
        suggestion: 'Prune or rebind missing node reference in Stage 06 before canvas synthesis.',
      });
    }
  }

  // Check duplicate node labels
  const labelCounts = new Map<string, number>();
  for (const n of plan.nodes) {
    const k = n.label.trim().toLowerCase();
    labelCounts.set(k, (labelCounts.get(k) ?? 0) + 1);
  }
  for (const [lbl, cnt] of labelCounts.entries()) {
    if (cnt > 1) {
      findings.push({
        id: `crit_dup_${lbl}`,
        severity: 'warning',
        category: 'clarity',
        title: `Duplicate node label "${lbl}" (${cnt}x)`,
        suggestion: 'Disambiguate duplicate node labels with instance roles or numbers.',
      });
    }
  }

  return findings;
}

/**
 * Generates an end-to-end architectural + visual critique summary for Stage 14 / Inspector Modal.
 */
export function runHolisticCanvasCritique(
  intent: IntentAnalysisResult,
  plan: ExecutionPlan,
  elements: BaseElement[],
  canvasBg = '#ffffff',
): CritiqueEvaluationSummary {
  const domainFindings = evaluateDomainCompleteness(intent, plan);
  const scorecard = evaluateDiagramQualityScorecard(elements, canvasBg);
  const topology = analyzeGraphTopology(elements);

  let archScore = 96;
  for (const f of domainFindings) {
    archScore -= f.severity === 'critical' ? 20 : f.severity === 'warning' ? 8 : 3;
  }
  if (topology.brokenEdgeIds.length > 0) archScore -= topology.brokenEdgeIds.length * 10;

  const architecturalScore = Math.max(0, Math.min(100, archScore));
  const visualScore = scorecard.overall;
  const combinedScore = Math.round(architecturalScore * 0.45 + visualScore * 0.55);

  const recommendedActions: string[] = [];
  for (const f of domainFindings) {
    recommendedActions.push(f.suggestion);
  }
  for (const issue of scorecard.issues.slice(0, 4)) {
    recommendedActions.push(issue.autoFixHint);
  }

  return {
    architecturalScore,
    visualScore,
    combinedScore,
    findings: domainFindings,
    recommendedActions,
  };
}
