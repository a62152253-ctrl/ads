import type { BaseElement } from '../../canvas/core/types';
import type { VisualInspectionReport } from '../../canvas/ai/pipeline/types';
import { getElementBounds } from '../../canvas/geometry/Bounds';
import type { OffscreenVisualInspector } from '../../canvas/ai/staging/OffscreenInspector';
import { isActiveAiProviderReady, runPuterAiAgentChat } from '../../canvas/ai/puterAiClient';
import { extractJsonBlock, repairAndParseJsonObject } from '../../canvas/ai/jsonRepair';

const REPAIR_ACTIONS = [
  'separate_frames',
  'reroute_edges',
  'resolve_overlaps',
  'increase_spacing',
] as const;

export type VisionSuggestedRepairAction = (typeof REPAIR_ACTIONS)[number];

export interface VisionSuggestedRepair {
  action: VisionSuggestedRepairAction;
  reason?: string;
}

export interface VisionCritiqueReport {
  usedMultimodalLlm: boolean;
  hasCapturedScreenshot: boolean;
  screenshotDataUrl?: string;
  aestheticScore: number;
  visualHierarchyScore: number;
  promptAlignmentScore: number;
  whitespaceBalanceScore: number;
  overallCriticScore: number;
  strengths: string[];
  issues: string[];
  suggestedRepairs?: VisionSuggestedRepair[];
  critiqueText: string;
}

type DeterministicReport = Omit<
  VisionCritiqueReport,
  'usedMultimodalLlm' | 'hasCapturedScreenshot' | 'screenshotDataUrl'
>;

const LLM_TIMEOUT_MS = 18_000;
const MAX_SUGGESTED_REPAIRS = 4;

const SYSTEM_PROMPT =
  'You are a Principal Design & Visual Critic. Inspect the actual whiteboard screenshot image and return ONLY compact JSON in Polish: ' +
  '{"aestheticScore":0-100,"visualHierarchyScore":0-100,"promptAlignmentScore":0-100,"strengths":["..."],"issues":["..."],"suggestedRepairs":[{"action":"' +
  REPAIR_ACTIONS.join('|') +
  '","reason":"..."}],"critiqueText":"..."}';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

/** Zwraca null, gdy model nie podał sensownej liczby (null, "", tekst itp.). */
function readScore(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? clamp(n, 0, 100) : null;
}

function readStringList(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return fallback;
  return value.filter((v): v is string => typeof v === 'string' && v.trim() !== '');
}

function readRepairs(value: unknown): VisionSuggestedRepair[] {
  if (!Array.isArray(value)) return [];
  const byAction = new Map<VisionSuggestedRepairAction, VisionSuggestedRepair>();
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const { action, reason } = item as Record<string, unknown>;
    const known = REPAIR_ACTIONS.find((a) => a === action);
    if (!known || byAction.has(known)) continue;
    byAction.set(known, { action: known, ...(typeof reason === 'string' ? { reason } : {}) });
  }
  return [...byAction.values()].slice(0, MAX_SUGGESTED_REPAIRS);
}

function computeOverallScore(scores: {
  aesthetic: number;
  hierarchy: number;
  whitespace: number;
  alignment: number;
}): number {
  return Math.round(
    scores.aesthetic * 0.35 +
    scores.hierarchy * 0.25 +
    scores.whitespace * 0.2 +
    scores.alignment * 0.2,
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Vision LLM timeout po ${ms} ms`)), ms);
    if (signal) {
      onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener('abort', onAbort);
  });
}

function evaluateDeterministicAesthetics(
  active: BaseElement[],
  visualReport: VisualInspectionReport,
  prompt: string,
): DeterministicReport {
  const nonEdges = active.filter((e) => e.type !== 'arrow' && e.type !== 'line' && e.type !== 'frame');
  const hasFrame = active.some((e) => e.type === 'frame');
  const { overlapPairCount, lowContrastCount, clippedTextCount } = visualReport.metrics;

  // Wyrównanie do siatki 4px (po X) oraz powtarzalność wierszy/kolumn w kubełkach 16px
  let alignedCount = 0;
  const cols = new Set<number>();
  const rows = new Set<number>();
  for (const el of nonEdges) {
    const b = getElementBounds(el);
    cols.add(Math.round(b.x / 16));
    rows.add(Math.round(b.y / 16));
    if (Math.abs(b.x - Math.round(b.x / 4) * 4) < 1.5) alignedCount += 1;
  }

  const alignRatio = nonEdges.length > 0 ? alignedCount / nonEdges.length : 1;
  const isOrdered =
    nonEdges.length >= 3 &&
    (rows.size <= nonEdges.length * 0.7 || cols.size <= nonEdges.length * 0.7);

  const hasHierarchy =
    hasFrame || nonEdges.some((e) => (e.fontSize ?? 16) >= 18 || e.type === 'text');

  const visualHierarchyScore = clamp(
    70 + (hasHierarchy ? 14 : 0) + (isOrdered ? 10 : 0) - clippedTextCount * 8,
    40,
    100,
  );
  const whitespaceBalanceScore = clamp(
    92 - overlapPairCount * 12 - (alignRatio < 0.5 ? 10 : 0),
    35,
    100,
  );
  const aestheticScore = clamp(
    visualReport.visualScore * 0.65 + whitespaceBalanceScore * 0.35 - lowContrastCount * 10,
    35,
    100,
  );

  const promptWords = [
    ...new Set(
      prompt
        .toLowerCase()
        .split(/[^a-z0-9ąćęłńóśźż]+/)
        .filter((w) => w.length >= 4),
    ),
  ];
  const canvasText = active
    .map((e) => `${e.text ?? ''} ${e.name ?? ''} ${(e.customData as Record<string, unknown> | undefined)?.shapeId ?? ''}`)
    .join(' ')
    .toLowerCase();
  const matched = promptWords.filter((w) => canvasText.includes(w)).length;
  const promptAlignmentScore =
    promptWords.length > 0 ? clamp(60 + (matched / promptWords.length) * 40, 55, 100) : 85;

  const overallCriticScore = computeOverallScore({
    aesthetic: aestheticScore,
    hierarchy: visualHierarchyScore,
    whitespace: whitespaceBalanceScore,
    alignment: promptAlignmentScore,
  });

  const strengths: string[] = [];
  const issues: string[] = [];

  if (overlapPairCount === 0) strengths.push('Brak nakładania się węzłów i etykiet.');
  else issues.push(`Wykryto ${overlapPairCount} nakładających się par elementów.`);

  if (lowContrastCount === 0) strengths.push('Kontrast kolorów spełnia kryteria czytelności.');
  else issues.push(`${lowContrastCount} elementów ma niski kontrast tekstu.`);

  if (clippedTextCount > 0) issues.push(`${clippedTextCount} elementów ma przycięty tekst.`);

  if (hasHierarchy) strengths.push('Wyraźna hierarchia wizualna i podział na sekcje.');
  else issues.push('Warto dodać nagłówek lub ramkę nadrzędną dla lepszej hierarchii.');

  return {
    aestheticScore,
    visualHierarchyScore,
    promptAlignmentScore,
    whitespaceBalanceScore,
    overallCriticScore,
    strengths,
    issues,
    critiqueText: `Ocena wizualna ${overallCriticScore}/100 (estetyka=${aestheticScore}, hierarchia=${visualHierarchyScore}, zgodność=${promptAlignmentScore}).`,
  };
}

async function requestLlmCritique(args: {
  screenshotDataUrl: string;
  prompt: string;
  elementCount: number;
  visualReport: VisualInspectionReport;
  base: DeterministicReport;
  modelId: string;
  signal?: AbortSignal;
}): Promise<DeterministicReport | null> {
  const { screenshotDataUrl, prompt, elementCount, visualReport, base, modelId, signal } = args;

  const response = await withTimeout(
    runPuterAiAgentChat(
      [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text:
                `Oceń wizualnie ten zrzut tablicy względem polecenia: ${JSON.stringify(prompt)}. ` +
                `Statystyki geometrii: elementy=${elementCount}, kolizje=${visualReport.metrics.overlapPairCount}, kontrast_alerty=${visualReport.metrics.lowContrastCount}. ` +
                'Zaproponuj konkretne akcje w suggestedRepairs, jeśli widzisz nachodzące ramki, splątane strzałki lub kolizje napisów.',
            },
            { type: 'image_url', image_url: { url: screenshotDataUrl } },
          ],
        },
      ],
      modelId,
      { signal, disableOllamaRescue: true },
    ),
    LLM_TIMEOUT_MS,
    signal,
  );

  const parsed = (repairAndParseJsonObject(response.text) ??
    extractJsonBlock(response.text)) as Record<string, unknown> | null;
  if (!parsed || typeof parsed !== 'object') return null;

  const aesthetic = readScore(parsed.aestheticScore);
  const hierarchy = readScore(parsed.visualHierarchyScore);
  const alignment = readScore(parsed.promptAlignmentScore);
  // Odpowiedź bez żadnej oceny nie liczy się jako krytyka z LLM
  if (aesthetic === null && hierarchy === null && alignment === null) return null;

  const scores = {
    aesthetic: aesthetic ?? base.aestheticScore,
    hierarchy: hierarchy ?? base.visualHierarchyScore,
    alignment: alignment ?? base.promptAlignmentScore,
    whitespace: base.whitespaceBalanceScore,
  };
  const suggestedRepairs = readRepairs(parsed.suggestedRepairs);
  const overallCriticScore = computeOverallScore(scores);

  return {
    aestheticScore: scores.aesthetic,
    visualHierarchyScore: scores.hierarchy,
    promptAlignmentScore: scores.alignment,
    whitespaceBalanceScore: scores.whitespace,
    overallCriticScore,
    strengths: readStringList(parsed.strengths, base.strengths),
    issues: readStringList(parsed.issues, base.issues),
    ...(suggestedRepairs.length > 0 ? { suggestedRepairs } : {}),
    critiqueText:
      typeof parsed.critiqueText === 'string' && parsed.critiqueText.trim() !== ''
        ? parsed.critiqueText
        : `Ocena wizualna ${overallCriticScore}/100.`,
  };
}

export async function runMultimodalVisionCritic(options: {
  inspector: OffscreenVisualInspector;
  elements: BaseElement[];
  visualReport: VisualInspectionReport;
  prompt: string;
  enableLlmVision?: boolean;
  modelId?: string;
  signal?: AbortSignal;
}): Promise<VisionCritiqueReport> {
  const active = options.elements.filter((e) => !e.isDeleted);
  const base = evaluateDeterministicAesthetics(active, options.visualReport, options.prompt);
  const screenshotDataUrl = options.inspector.captureDataUrl?.() ?? undefined;
  const hasCapturedScreenshot = Boolean(screenshotDataUrl?.startsWith('data:image/'));

  if (options.enableLlmVision && !options.signal?.aborted && screenshotDataUrl && hasCapturedScreenshot && isActiveAiProviderReady()) {
    try {
      const critique = await requestLlmCritique({
        screenshotDataUrl,
        prompt: options.prompt,
        elementCount: active.length,
        visualReport: options.visualReport,
        base,
        modelId: options.modelId ?? 'auto',
        signal: options.signal,
      });
      if (critique) {
        return { usedMultimodalLlm: true, hasCapturedScreenshot, screenshotDataUrl, ...critique };
      }
    } catch (error) {
      console.warn('[VisionCritic] LLM niedostępny, używam metryk deterministycznych:', error);
    }
  }

  return { usedMultimodalLlm: false, hasCapturedScreenshot, screenshotDataUrl, ...base };
}