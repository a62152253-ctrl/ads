import { getFrontendCodePayload } from '../../smart/codeBridge';
import { evaluateSmartBlock } from '../../smart/coreRegistry';
import { getSmartBlockPayload } from '../../smart/types';
import { validateAndSanitizeHtmlCss, type HtmlCssValidationResult } from '../staging/ComponentAdapter';
import type { OffscreenVisualInspector } from '../staging/OffscreenInspector';
import type { InvisibleStagingCanvas } from '../staging/StagingCanvas';
import { runStage09StructuralAnalysis } from './stage09StructuralAnalysis';
import { runStage10VisualAnalysis } from './stage10VisualAnalysis';
import type {
  ConcurrentChangeReport,
  ExecutionPlan,
  GenerationBatchResult,
  IntentAnalysisResult,
  VisibleCanvasStateInput,
} from './types';

export interface FinalGateCheckResult {
  passed: boolean;
  structuralPassed: boolean;
  visualPassed: boolean;
  editabilityPassed: boolean;
  compatibilityPassed: boolean;
  preservedIntegrityPassed: boolean;
  failureReasons: string[];
}

export interface Stage16DeliveryOutput {
  success: boolean;
  gate: FinalGateCheckResult;
  concurrentCheck: ConcurrentChangeReport;
  finalElements?: ReturnType<InvisibleStagingCanvas['buildAtomicDeliveryElements']>;
  finalSelectedIds?: string[];
  finalCamera?: ReturnType<InvisibleStagingCanvas['computeDeliveryCamera']>;
  finalTheme?: ReturnType<InvisibleStagingCanvas['getTheme']>;
  finalTool?: ReturnType<InvisibleStagingCanvas['getTargetTool']>;
  error?: string;
}

/**
 * Stage 16 — Final Editing, Validation Gate, Concurrency Check, and Atomic Delivery
 * Never reports successful completion if final validation fails.
 * Performs single atomic transaction delivery, computes smooth viewport focus, and disposes staging.
 */
export function runStage16FinalDelivery(options: {
  staging: InvisibleStagingCanvas;
  inspector: OffscreenVisualInspector;
  intent: IntentAnalysisResult;
  plan: ExecutionPlan;
  generationResult: GenerationBatchResult;
  liveVisibleState: VisibleCanvasStateInput;
  autoFocusViewport: boolean;
}): Stage16DeliveryOutput {
  const {
    staging,
    inspector,
    intent,
    plan,
    generationResult,
    liveVisibleState,
    autoFocusViewport,
  } = options;

  // 1. Apply any final sanitization & binding consistency polish
  staging.repairBindings();
  const active = staging.getAllElements(false);
  const genIds = new Set(staging.getGeneratedIds());
  const failureReasons: string[] = [];

  // 2. Verify editability, HTML/CSS sanitization, Smart Block & rendering compatibility
  let editabilityPassed = true;
  let compatibilityPassed = true;

  for (const el of active) {
    if (!genIds.has(el.id)) continue;

    if (el.locked) {
      editabilityPassed = false;
      failureReasons.push(`Wygenerowany element ${el.id} jest zablokowany (locked=true).`);
    }
    if (!Number.isFinite(el.x) || !Number.isFinite(el.y) || !Number.isFinite(el.width) || !Number.isFinite(el.height)) {
      compatibilityPassed = false;
      failureReasons.push(`Element ${el.id} ma nieprawidłowe współrzędne liczbowe.`);
    }

    const smartPayload = getSmartBlockPayload(el);
    if (smartPayload && !evaluateSmartBlock(el)) {
      compatibilityPassed = false;
      failureReasons.push(`Smart Block ${smartPayload.shapeId} (${el.id}) nie przeszedł końcowego testu renderowania.`);
    }

    const htmlPayload = getFrontendCodePayload(el);
    if (htmlPayload?.enabled) {
      const htmlCheck: HtmlCssValidationResult = validateAndSanitizeHtmlCss(
        htmlPayload.html,
        htmlPayload.css,
      );
      if (!htmlCheck.valid) {
        compatibilityPassed = false;
        failureReasons.push(`Kod HTML/CSS na elemencie ${el.id} nie przeszedł końcowej walidacji.`);
      } else if (
        htmlCheck.sanitizedHtml !== htmlPayload.html ||
        htmlCheck.sanitizedCss !== htmlPayload.css
      ) {
        staging.batchUpdateElements([
          {
            id: el.id,
            frontendCode: {
              enabled: true,
              html: htmlCheck.sanitizedHtml,
              css: htmlCheck.sanitizedCss,
            },
          },
        ]);
      }
    }
  }

  // 3. Final structural + visual validation gate
  const finalStruct = runStage09StructuralAnalysis({
    staging,
    plan,
    generationResult,
    intent,
  });
  const finalVisual = runStage10VisualAnalysis(staging, inspector, plan.executionMode);
  const integrity = staging.verifyPreservedIntegrity();

  if (!finalStruct.passed) {
    failureReasons.push(
      `Końcowa walidacja strukturalna nie powiodła się (score=${finalStruct.score}).`,
    );
  }
  if (!finalVisual.passed) {
    failureReasons.push(
      `Końcowa walidacja wizualna nie powiodła się (score=${finalVisual.visualScore}).`,
    );
  }
  if (!integrity.ok) {
    failureReasons.push(
      `Wykryto naruszenie istniejących elementów użytkownika (${integrity.violatedIds.join(', ')}).`,
    );
  }

  const gate: FinalGateCheckResult = {
    passed:
      finalStruct.passed &&
      finalVisual.passed &&
      editabilityPassed &&
      compatibilityPassed &&
      integrity.ok,
    structuralPassed: finalStruct.passed,
    visualPassed: finalVisual.passed,
    editabilityPassed,
    compatibilityPassed,
    preservedIntegrityPassed: integrity.ok,
    failureReasons,
  };

  // 4. Concurrency check against visible canvas
  const concurrentCheck = staging.detectConcurrentChanges(liveVisibleState);

  if (!gate.passed) {
    return {
      success: false,
      gate,
      concurrentCheck,
      error: failureReasons.join(' ') || 'Końcowa walidacja generacji nie powiodła się.',
    };
  }

  if (concurrentCheck.hasConflict) {
    return {
      success: false,
      gate,
      concurrentCheck,
      error:
        intent.language === 'pl'
          ? `Wykryto konflikt równoczesnej edycji na widocznej tablicy (${concurrentCheck.conflictingIds.join(', ')}). Przerwano bez nadpisywania zmian użytkownika.`
          : `Concurrent modification conflict detected on visible canvas (${concurrentCheck.conflictingIds.join(', ')}). Rolled back cleanly without overwriting user edits.`,
    };
  }

  // 5. Build atomic delivery payload
  const finalElements = staging.buildAtomicDeliveryElements(liveVisibleState);
  const generatedNonFrames = staging
    .getGeneratedElements()
    .filter((e) => e.type !== 'frame')
    .map((e) => e.id);
  const generatedOnlyIllustration =
    staging.getGeneratedElements().length > 0 &&
    staging
      .getGeneratedElements()
      .every(
        (e) =>
          Boolean(
            e.customData &&
              typeof e.customData === 'object' &&
              (e.customData as { illustrationPart?: unknown }).illustrationPart,
          ),
      );
  const editableActiveIds = active
    .filter((e) => !e.locked && e.type !== 'frame')
    .map((e) => e.id);
  const targetSelected = staging.getTargetSelectedIds();
  const finalSelectedIds =
    targetSelected && targetSelected.length > 0
      ? targetSelected
      : generatedOnlyIllustration
        ? []
        : generatedNonFrames.length > 0
          ? generatedNonFrames
          : staging.getGeneratedIds().length > 0
            ? staging.getGeneratedIds()
            : editableActiveIds;
  const finalCamera =
    staging.getTargetCamera() ??
    (autoFocusViewport ? staging.computeDeliveryCamera(finalElements) : undefined);

  return {
    success: true,
    gate,
    concurrentCheck,
    finalElements,
    finalSelectedIds,
    finalCamera,
    finalTheme: staging.getTheme(),
    finalTool: staging.getTargetTool() ?? 'select',
  };
}
