import { getAllSmartManifests } from '../../smart/coreRegistry';
import { findMatchingSmartTemplateId, selectComponentForPlanNode } from '../staging/ComponentAdapter';
import type {
  ComponentSelectionCandidate,
  ComponentSelectionReport,
  ExecutionPlan,
  IntentAnalysisResult,
} from './types';

/**
 * Stage 04 — Component Selection
 * Searches the full 555+ Smart Block catalog, evaluates compatibility,
 * enriches domain-aware props, and avoids unnecessary custom HTML generation.
 */
export function runStage04ComponentSelection(
  plan: ExecutionPlan,
  intent: IntentAnalysisResult,
): ComponentSelectionReport {
  const catalog = getAllSmartManifests();
  if (plan.executionMode === 'chart' && plan.chartSpec) {
    return {
      selections: {},
      nativeSatisfiedCount: 1,
      needsAdaptationRefs: [],
      catalogSearchedCount: catalog.length,
    };
  }
  if (plan.executionMode === 'tool_plan') {
    return {
      selections: {},
      nativeSatisfiedCount: plan.toolActions?.length ?? 0,
      needsAdaptationRefs: [],
      catalogSearchedCount: catalog.length,
    };
  }
  const selections: Record<string, ComponentSelectionCandidate> = {};
  const needsAdaptationRefs: string[] = [];
  let nativeSatisfiedCount = 0;

  for (const node of plan.nodes) {
    if (node.operation === 'preserve' || node.operation === 'delete' || node.operation === 'update') {
      const wantsUpdateCodeEdit =
        node.operation === 'update' && (Boolean(node.requiresCustomHtml) || Boolean(node.customHtml));
      selections[node.ref] = {
        nodeRef: node.ref,
        matchStrategy: wantsUpdateCodeEdit ? 'adapted_html' : 'native_shape',
        shapeId: node.preferredShapeId,
        elementType: node.fallbackElementType,
        compatibilityScore: 1,
        reason:
          node.operation === 'update'
            ? wantsUpdateCodeEdit
              ? 'Istniejący element zaplanowany do konwersji na custom komponent w Code Edit.'
              : 'Istniejący element zaplanowany do ukierunkowanej aktualizacji.'
            : 'Istniejący element bazowy zachowany z kontekstu płótna.',
        missingCapabilities: wantsUpdateCodeEdit ? ['custom_component_from_scratch'] : [],
        defaultWidth: node.recommendedWidth ?? 284,
        defaultHeight: node.recommendedHeight ?? 200,
        selectedProps: { ...(node.updatePatch ?? {}), ...(node.smartPropsPatch ?? {}) },
      };
      if (wantsUpdateCodeEdit) {
        needsAdaptationRefs.push(node.ref);
      } else {
        nativeSatisfiedCount += 1;
      }
      continue;
    }

    const cand = selectComponentForPlanNode(
      node,
      Boolean(intent.styleHints.preferHtmlWidgets),
      catalog,
    );
    selections[node.ref] = cand;

    if (cand.matchStrategy === 'adapted_html' || cand.missingCapabilities.length > 0 || Boolean(node.customHtml)) {
      needsAdaptationRefs.push(node.ref);
    } else {
      nativeSatisfiedCount += 1;
    }
  }

  const templateMatchId = findMatchingSmartTemplateId(intent.rawPrompt);

  return {
    selections,
    nativeSatisfiedCount,
    needsAdaptationRefs,
    templateMatchId,
    catalogSearchedCount: catalog.length,
  };
}
