import { getSmartBlockPayload } from '../../smart/types';
import type { InvisibleStagingCanvas } from '../staging/StagingCanvas';
import type {
  CorrectionAction,
  CorrectionPlan,
  StructuralValidationReport,
  VisualInspectionReport,
} from './types';

const COMMON_LABEL_FIXES: Array<[RegExp, string]> = [
  [/\bautentykacj/gi, 'uwierzytelnian'],
  [/\bpostgresl\b/gi, 'PostgreSQL'],
  [/\bpostgress\b/gi, 'PostgreSQL'],
  [/\bkuberentes\b/gi, 'Kubernetes'],
  [/\bkuberenetes\b/gi, 'Kubernetes'],
  [/\bapigateway\b/gi, 'API Gateway'],
  [/\bmicroservis/gi, 'mikroserwis'],
  [/\bmicroserivce/gi, 'Microservice'],
  [/\bauthroization\b/gi, 'Authorization'],
  [/\bauthentification\b/gi, 'Authentication'],
  [/\bdatbase\b/gi, 'Database'],
  [/\bresponce\b/gi, 'Response'],
  [/\brecieve\b/gi, 'Receive'],
  [/\bobservabilty\b/gi, 'Observability'],
  [/\bdynamdb\b/gi, 'DynamoDB'],
];

function cleanTerminology(text: string): string {
  let out = text.replace(/\s{2,}/g, ' ').trim();
  for (const [pattern, replacement] of COMMON_LABEL_FIXES) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

/**
 * Stage 11 — Correction Planning
 * Consolidates structural & visual inspection findings plus parallel connector crossings,
 * missing edges, and terminology/spelling checks into a prioritized CorrectionPlan.
 */
export function runStage11CorrectionPlanning(options: {
  passNumber: number;
  staging: InvisibleStagingCanvas;
  structuralReport: StructuralValidationReport;
  visualReport: VisualInspectionReport;
}): CorrectionPlan {
  const { passNumber, staging, structuralReport, visualReport } = options;
  const actions: CorrectionAction[] = [];
  const terminologyFixes: Array<{ elementId: string; before: string; after: string }> = [];
  const seenActionKeys = new Set<string>();

  const pushAction = (action: CorrectionAction) => {
    const key = `${action.kind}:${action.targetElementId ?? action.ref ?? ''}:${action.secondaryElementId ?? ''}`;
    if (seenActionKeys.has(key)) return;
    seenActionKeys.add(key);
    actions.push(action);
  };

  // 1. Structural issues (critical -> major -> minor)
  for (const issue of structuralReport.issues) {
    if (issue.kind === 'missing_planned_node' && issue.ref) {
      pushAction({
        id: `cor_${actions.length + 1}`,
        priority: 100,
        severity: 'critical',
        kind: 'create_missing_element',
        ref: issue.ref,
        reason: issue.message,
        params: { kind: 'node' },
      });
    } else if (issue.kind === 'missing_planned_edge' && issue.ref) {
      pushAction({
        id: `cor_${actions.length + 1}`,
        priority: 96,
        severity: 'major',
        kind: 'create_missing_edge',
        ref: issue.ref,
        reason: issue.message,
        params: { kind: 'edge' },
      });
    } else if (
      issue.kind === 'broken_binding' ||
      issue.kind === 'orphan_connector' ||
      issue.kind === 'bidirectional_binding_mismatch'
    ) {
      pushAction({
        id: `cor_${actions.length + 1}`,
        priority: issue.severity === 'critical' ? 95 : 75,
        severity: issue.severity,
        kind: 'repair_binding',
        targetElementId: issue.elementId,
        reason: issue.message,
        params: {},
      });
    } else if (issue.kind === 'duplicate_node' || issue.kind === 'duplicate_edge') {
      if (issue.elementId && staging.isGeneratedId(issue.elementId)) {
        pushAction({
          id: `cor_${actions.length + 1}`,
          priority: 40,
          severity: 'minor',
          kind: 'remove_redundant',
          targetElementId: issue.elementId,
          reason: issue.message,
          params: {},
        });
      }
    } else if (issue.kind === 'empty_label' && issue.elementId) {
      pushAction({
        id: `cor_${actions.length + 1}`,
        priority: 65,
        severity: 'major',
        kind: 'normalize_label',
        targetElementId: issue.elementId,
        reason: issue.message,
        params: { defaultLabel: 'Component' },
      });
    }
  }

  // 2. Visual issues
  for (const vIssue of visualReport.issues) {
    if (vIssue.kind === 'element_overlap') {
      pushAction({
        id: `cor_${actions.length + 1}`,
        priority: 92,
        severity: 'critical',
        kind: 'resolve_overlap',
        targetElementId: vIssue.elementId,
        secondaryElementId: vIssue.secondaryElementId,
        reason: vIssue.message,
        params: { minGap: 32 },
      });
    } else if (vIssue.kind === 'text_clipped' || vIssue.kind === 'text_overflow') {
      pushAction({
        id: `cor_${actions.length + 1}`,
        priority: 86,
        severity: vIssue.severity,
        kind: 'resize_to_fit_text',
        targetElementId: vIssue.elementId,
        reason: vIssue.message,
        params: {
          recommendedWidth: vIssue.metrics?.recommendedWidth,
          recommendedHeight: vIssue.metrics?.recommendedHeight,
        },
      });
    } else if (vIssue.kind === 'low_contrast') {
      pushAction({
        id: `cor_${actions.length + 1}`,
        priority: 82,
        severity: vIssue.severity,
        kind: 'fix_contrast',
        targetElementId: vIssue.elementId,
        reason: vIssue.message,
        params: {},
      });
    } else if (vIssue.kind === 'edge_crosses_node') {
      pushAction({
        id: `cor_${actions.length + 1}`,
        priority: 72,
        severity: 'major',
        kind: 'reroute_connector',
        targetElementId: vIssue.elementId,
        secondaryElementId: vIssue.secondaryElementId,
        reason: vIssue.message,
        params: {},
      });
    } else if (vIssue.kind === 'frame_overflow') {
      pushAction({
        id: `cor_${actions.length + 1}`,
        priority: 70,
        severity: 'major',
        kind: 'expand_frame',
        targetElementId: vIssue.secondaryElementId ?? vIssue.elementId,
        reason: vIssue.message,
        params: { padding: 34 },
      });
    } else if (vIssue.kind === 'html_css_invalid') {
      pushAction({
        id: `cor_${actions.length + 1}`,
        priority: 98,
        severity: 'critical',
        kind: 'fix_html_css',
        targetElementId: vIssue.elementId,
        reason: vIssue.message,
        params: {},
      });
    } else if (vIssue.kind === 'alignment_jitter') {
      pushAction({
        id: `cor_${actions.length + 1}`,
        priority: 30,
        severity: 'minor',
        kind: 'align_siblings',
        targetElementId: vIssue.elementId,
        reason: vIssue.message,
        params: {},
      });
    }
  }

  // Separate intersecting/overlapping multi-channel edges when visual stage detected crossings
  if ((visualReport.metrics.edgeEdgeCrossingCount ?? 0) >= 1) {
    pushAction({
      id: `cor_${actions.length + 1}`,
      priority: 62,
      severity: 'major',
      kind: 'separate_parallel_edges',
      reason: `Wykryto ${visualReport.metrics.edgeEdgeCrossingCount} przecięć ścieżek łączników.`,
      params: { laneStep: 16 },
    });
  }

  // 3. Spelling & terminology normalization pass on generated elements
  for (const el of staging.getGeneratedElements()) {
    const smart = getSmartBlockPayload(el);
    const rawLabel = smart
      ? String(smart.props.title ?? el.text ?? '')
      : (el.text ?? '');
    if (!rawLabel.trim()) continue;
    const cleaned = cleanTerminology(rawLabel);
    if (cleaned !== rawLabel) {
      terminologyFixes.push({ elementId: el.id, before: rawLabel, after: cleaned });
      pushAction({
        id: `cor_${actions.length + 1}`,
        priority: 35,
        severity: 'minor',
        kind: 'normalize_label',
        targetElementId: el.id,
        reason: `Ujednolicenie pisowni/terminologii: "${rawLabel}" -> "${cleaned}".`,
        params: { newLabel: cleaned },
      });
    }
  }

  actions.sort((a, b) => b.priority - a.priority);

  return {
    passNumber,
    actions,
    criticalCount: actions.filter((a) => a.severity === 'critical').length,
    majorCount: actions.filter((a) => a.severity === 'major').length,
    minorCount: actions.filter((a) => a.severity === 'minor').length,
    terminologyFixes,
  };
}
