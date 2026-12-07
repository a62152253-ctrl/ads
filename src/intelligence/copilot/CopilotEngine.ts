import type { BaseElement, CameraState, ThemeMode } from '../../canvas/core/types';
import { deepCloneElement } from '../../canvas/elements/BaseElement';
import { getElementBounds } from '../../canvas/geometry/Bounds';
import { boxesIntersect } from '../../canvas/geometry/Intersections';
import {
  createAgentExecutionContext,
  executeCanvasToolCall,
} from '../../canvas/ai/canvasTools';
import { selectRelevantCanvasTools } from '../../canvas/ai/dynamicToolSelector';
import {
  isActiveAiProviderReady,
  runPuterAiAgentChat,
} from '../../canvas/ai/puterAiClient';
import { buildAiDiffSummary, type AiDiffSummary } from '../diff/AiDiffPreview';
import { SemanticCanvasMemory } from '../memory/SemanticCanvasMemory';
import type { SemanticGraphEngine } from '../../semantic/SemanticGraphEngine';

export type CopilotMode =
  | 'ask'
  | 'edit'
  | 'suggest'
  | 'review'
  | 'generate'
  | 'fix'
  | 'explain'
  | 'agent'
  | 'watch';

export const COPILOT_MODES: Array<{ id: CopilotMode; label: string; description: string }> = [
  { id: 'suggest', label: 'Suggest', description: 'Propozycje usprawnień na żądanie' },
  { id: 'watch', label: 'Watch (na żywo)', description: 'Opcjonalny podgląd sugestii bez edycji bez zgody' },
  { id: 'edit', label: 'Edit', description: 'Precyzyjna edycja zaznaczenia (Ctrl+Shift+K)' },
  { id: 'fix', label: 'Fix', description: 'Naprawa kolizji, kontrastu i wiązań' },
  { id: 'review', label: 'Review', description: 'Audyt UX, architektury i dostępności' },
  { id: 'ask', label: 'Ask', description: 'Pytania o zaznaczony fragment i projekt' },
  { id: 'explain', label: 'Explain', description: 'Wyjaśnienie przepływu i zależności' },
  { id: 'generate', label: 'Generate', description: 'Generacja sąsiednich bloków lub wariantów' },
  { id: 'agent', label: 'Agent', description: 'Wielokrokowe wykonanie z podglądem diff' },
];

export interface CopilotSuggestion {
  id: string;
  kind:
    | 'alignment_grid'
    | 'low_contrast'
    | 'overlap_fix'
    | 'repeat_component'
    | 'broken_binding'
    | 'architecture_gap'
    | 'style_harmony';
  severity: 'info' | 'warning' | 'critical';
  title: string;
  description: string;
  targetIds: string[];
  actionLabel: string;
  proposedElements: BaseElement[];
  diffSummary: AiDiffSummary;
  dismissed?: boolean;
}

export interface CopilotActionResponse {
  mode: CopilotMode;
  replyText: string;
  suggestions: CopilotSuggestion[];
  proposedElements?: BaseElement[];
  diffSummary?: AiDiffSummary;
  usedLlm: boolean;
}

function hexToRgb(hex: string): [number, number, number] | null {
  const m = hex.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) {
    h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  }
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function relativeLuminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function computeContrastRatio(fgHex: string, bgHex: string): number | null {
  const fg = hexToRgb(fgHex);
  const bg = hexToRgb(bgHex);
  if (!fg || !bg) return null;
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

export class CopilotEngine {
  private mode: CopilotMode = 'suggest';
  private dismissedIds = new Set<string>();
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private memory = new SemanticCanvasMemory();

  setMode(mode: CopilotMode): void {
    this.mode = mode;
  }

  getMode(): CopilotMode {
    return this.mode;
  }

  dismissSuggestion(id: string): void {
    this.dismissedIds.add(id);
  }

  resetDismissed(): void {
    this.dismissedIds.clear();
  }

  /**
   * Pure read-only analyzer producing non-destructive proposals (NEVER mutates the live canvas).
   */
  analyzeScene(
    elements: BaseElement[],
    selectedIds: string[] = [],
    semanticGraph?: SemanticGraphEngine,
  ): CopilotSuggestion[] {
    const active = elements.filter((e) => !e.isDeleted);
    if (active.length === 0) return [];

    this.memory.syncFromScene(active);
    const scopeSet =
      selectedIds.length > 0 ? new Set(selectedIds) : new Set(active.map((e) => e.id));
    const scopedNodes = active.filter(
      (e) => scopeSet.has(e.id) && e.type !== 'arrow' && e.type !== 'line' && !e.locked,
    );

    const suggestions: CopilotSuggestion[] = [];

    // 1. 8px Grid / Alignment drift check
    const offGrid = scopedNodes.filter((el) => {
      const rx = Math.abs(el.x - Math.round(el.x / 8) * 8);
      const ry = Math.abs(el.y - Math.round(el.y / 8) * 8);
      return rx >= 1.5 || ry >= 1.5;
    });
    if (offGrid.length > 0) {
      const targetIds = offGrid.map((e) => e.id);
      const offSet = new Set(targetIds);
      const proposed = elements.map((el) => {
        if (!offSet.has(el.id) || el.locked) return el;
        return {
          ...deepCloneElement(el),
          x: Math.round(el.x / 8) * 8,
          y: Math.round(el.y / 8) * 8,
          width: Math.max(8, Math.round(el.width / 8) * 8),
          height: Math.max(8, Math.round(el.height / 8) * 8),
          version: el.version + 1,
        };
      });
      const id = `cop_grid_${targetIds.slice(0, 3).join('_')}`;
      if (!this.dismissedIds.has(id)) {
        suggestions.push({
          id,
          kind: 'alignment_grid',
          severity: 'info',
          title: `Wyrównaj ${offGrid.length} obiektów do siatki 8px`,
          description: `Wykryto elementy o ułamkowych/nieparzystych odstępach poza rytmem 8px.`,
          targetIds,
          actionLabel: 'Wyrównaj do siatki 8px',
          proposedElements: proposed,
          diffSummary: buildAiDiffSummary({ baseElements: elements, proposedElements: proposed }),
        });
      }
    }

    // 2. WCAG Contrast check (text/stroke vs fill when element contains visible text)
    const lowContrastTargets: BaseElement[] = [];
    for (const el of scopedNodes) {
      if (
        el.backgroundColor &&
        el.backgroundColor !== 'transparent' &&
        el.strokeColor &&
        typeof el.text === 'string' &&
        el.text.trim().length > 0
      ) {
        const ratio = computeContrastRatio(el.strokeColor, el.backgroundColor);
        if (ratio !== null && ratio < 4.5) {
          lowContrastTargets.push(el);
        }
      }
    }
    if (lowContrastTargets.length > 0) {
      const targetIds = lowContrastTargets.map((e) => e.id);
      const tSet = new Set(targetIds);
      const proposed = elements.map((el) => {
        if (!tSet.has(el.id) || el.locked) return el;
        const bgRgb = hexToRgb(el.backgroundColor);
        const lum = bgRgb ? relativeLuminance(bgRgb) : 0.9;
        const safeStroke = lum > 0.5 ? '#0f172a' : '#f8fafc';
        return {
          ...deepCloneElement(el),
          strokeColor: safeStroke,
          version: el.version + 1,
        };
      });
      const id = `cop_wcag_${targetIds.slice(0, 3).join('_')}`;
      if (!this.dismissedIds.has(id)) {
        suggestions.push({
          id,
          kind: 'low_contrast',
          severity: 'warning',
          title: `Niski kontrast WCAG w ${lowContrastTargets.length} elementach`,
          description: `Kontrast tekstu/obrysu względem tła jest poniżej progu AA (4.5:1).`,
          targetIds,
          actionLabel: 'Popraw kontrast automatycznie',
          proposedElements: proposed,
          diffSummary: buildAiDiffSummary({ baseElements: elements, proposedElements: proposed }),
        });
      }
    }

    // 3. Repeated identical structure -> suggest reusable component
    const groupBySignature = new Map<string, BaseElement[]>();
    for (const el of scopedNodes) {
      if (el.type === 'frame' || el.componentId) continue;
      const sig = `${el.type}:${Math.round(el.width / 16)}x${Math.round(el.height / 16)}:${el.backgroundColor}`;
      const list = groupBySignature.get(sig) ?? [];
      list.push(el);
      groupBySignature.set(sig, list);
    }
    for (const [sig, list] of groupBySignature) {
      if (list.length >= 3) {
        const master = list[0];
        const targetIds = list.map((e) => e.id);
        const id = `cop_comp_${sig}`;
        if (!this.dismissedIds.has(id)) {
          const proposed = elements.map((el) => {
            if (el.id === master.id) {
              return { ...deepCloneElement(el), isComponentMaster: true, version: el.version + 1 };
            }
            if (targetIds.includes(el.id)) {
              return { ...deepCloneElement(el), componentId: master.id, version: el.version + 1 };
            }
            return el;
          });
          suggestions.push({
            id,
            kind: 'repeat_component',
            severity: 'info',
            title: `${list.length} powtarzalnych kart — zamień w komponent`,
            description: `Wykryto ${list.length} identycznych wizualnie elementów. Powiązanie z komponentem ułatwi masowe aktualizacje.`,
            targetIds,
            actionLabel: 'Utwórz komponent wzorcowy',
            proposedElements: proposed,
            diffSummary: buildAiDiffSummary({ baseElements: elements, proposedElements: proposed }),
          });
        }
        break;
      }
    }

    // 4. Overlap detection
    const overlappingIds = new Set<string>();
    const nonFrameNodes = scopedNodes.filter((e) => e.type !== 'frame');
    for (let i = 0; i < nonFrameNodes.length; i++) {
      for (let j = i + 1; j < nonFrameNodes.length; j++) {
        const a = nonFrameNodes[i];
        const b = nonFrameNodes[j];
        if (a.frameId === b.id || b.frameId === a.id) continue;
        if (boxesIntersect(getElementBounds(a), getElementBounds(b))) {
          overlappingIds.add(a.id);
          overlappingIds.add(b.id);
        }
      }
    }
    if (overlappingIds.size >= 2) {
      const targetIds = Array.from(overlappingIds);
      const id = `cop_overlap_${targetIds.slice(0, 3).join('_')}`;
      if (!this.dismissedIds.has(id)) {
        const ctx = createAgentExecutionContext({
          elements: elements.map(deepCloneElement),
          selectedIds: targetIds,
          camera: { scrollX: 0, scrollY: 0, zoom: 1 },
          viewportWidth: 1280,
          viewportHeight: 720,
          theme: 'light',
        });
        executeCanvasToolCall('fix_overlaps_and_routing', { ids: targetIds, minGap: 32 }, ctx);
        suggestions.push({
          id,
          kind: 'overlap_fix',
          severity: 'warning',
          title: `Kolizja ${overlappingIds.size} nakładających się obiektów`,
          description: `Elementy zachodzą na siebie. Rozsunąć bezpiecznie z przerwą 32px?`,
          targetIds,
          actionLabel: 'Rozsuń nakładające się obiekty',
          proposedElements: ctx.state.elements,
          diffSummary: buildAiDiffSummary({
            baseElements: elements,
            proposedElements: ctx.state.elements,
          }),
        });
      }
    }

    // 5. Semantic gap warning (if graph supplied)
    if (semanticGraph) {
      const issues = semanticGraph.validateGraph(active);
      if (issues.length > 0) {
        const first = issues[0];
        const id = `cop_sem_${first.id}`;
        if (!this.dismissedIds.has(id)) {
          suggestions.push({
            id,
            kind: 'architecture_gap',
            severity: first.severity === 'error' ? 'critical' : 'warning',
            title: `Problem grafu semantycznego (${issues.length})`,
            description: first.message,
            targetIds: first.nodeId ? semanticGraph.getNode(first.nodeId)?.visualElementIds ?? [] : [],
            actionLabel: 'Pokaż w Grafie Semantycznym',
            proposedElements: elements,
            diffSummary: buildAiDiffSummary({ baseElements: elements, proposedElements: elements }),
          });
        }
      }
    }

    return suggestions;
  }

  scheduleWatchAnalysis(
    elements: BaseElement[],
    selectedIds: string[],
    onResult: (suggestions: CopilotSuggestion[]) => void,
    delayMs = 380,
    semanticGraph?: SemanticGraphEngine,
  ): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      const results = this.analyzeScene(elements, selectedIds, semanticGraph);
      onResult(results);
    }, delayMs);
  }

  /**
   * Inline AI prompt (`Ctrl+Shift+K`) & multi-mode Copilot runner.
   * Always returns non-destructive diff proposals for user approval instead of overwriting live state!
   */
  async executePrompt(options: {
    mode: CopilotMode;
    prompt: string;
    elements: BaseElement[];
    selectedIds: string[];
    camera: CameraState;
    theme: ThemeMode;
    semanticGraph?: SemanticGraphEngine;
    usePuterIfAvailable?: boolean;
  }): Promise<CopilotActionResponse> {
    const cleanPrompt = options.prompt.trim();
    const active = options.elements.filter((e) => !e.isDeleted);
    this.memory.syncFromScene(active, cleanPrompt);

    if (options.mode === 'watch' || options.mode === 'review') {
      const suggestions = this.analyzeScene(
        options.elements,
        options.selectedIds,
        options.semanticGraph,
      );
      return {
        mode: options.mode,
        replyText:
          suggestions.length > 0
            ? `Wykryto ${suggestions.length} sugestii usprawnień dla bieżącego widoku.`
            : 'Brak wykrytych problemów układu, kontrastu ani nakładania się obiektów.',
        suggestions,
        usedLlm: false,
      };
    }

    if (options.mode === 'ask' || options.mode === 'explain') {
      const memCtx = this.memory.buildPromptMemoryContext(cleanPrompt, options.selectedIds);
      const semCtx = options.semanticGraph ? `\n\n${options.semanticGraph.serializeForAi()}` : '';
      return {
        mode: options.mode,
        replyText:
          memCtx || semCtx
            ? `${memCtx}${semCtx}`.trim()
            : `Tablica zawiera ${active.length} aktywnych elementów.`,
        suggestions: [],
        usedLlm: false,
      };
    }

    // Mutating Copilot modes: edit | fix | generate | suggest | agent -> ALWAYS produce Ghost Diff Preview!
    if (options.mode === 'fix') {
      const suggestions = this.analyzeScene(
        options.elements,
        options.selectedIds,
        options.semanticGraph,
      );
      if (suggestions.length > 0) {
        return {
          mode: 'fix',
          replyText: `Przygotowano automatyczną poprawkę dla: ${suggestions[0].title}`,
          suggestions,
          proposedElements: suggestions[0].proposedElements,
          diffSummary: suggestions[0].diffSummary,
          usedLlm: false,
        };
      }
    }

    // Try Puter AI tool calling if live & requested, otherwise execute deterministic local transform
    const execCtx = createAgentExecutionContext({
      elements: options.elements.map(deepCloneElement),
      selectedIds: [...options.selectedIds],
      camera: { ...options.camera },
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: options.theme,
    });

    if (options.usePuterIfAvailable && isActiveAiProviderReady()) {
      try {
        const dynamicTools = selectRelevantCanvasTools(cleanPrompt, {
          hasSelection: options.selectedIds.length > 0,
          elementCount: active.length,
          mode: 'fast',
        });
        const memCtx = this.memory.buildPromptMemoryContext(cleanPrompt, options.selectedIds);
        const res = await runPuterAiAgentChat(
          [
            {
              role: 'system',
              content:
                `You are ExcaliCanvas Copilot (${options.mode} mode). Use tools carefully ONLY on unlocked elements (${memCtx.slice(0, 1200)}). Return concise Polish summary.`,
            },
            {
              role: 'user',
              content: cleanPrompt,
            },
          ],
          'auto',
          {
            tools: dynamicTools.tools,
            maxToolRounds: 4,
            onToolCall: (name, args) => executeCanvasToolCall(name, args, execCtx),
          },
        );
        const diffSummary = buildAiDiffSummary({
          baseElements: options.elements,
          proposedElements: execCtx.state.elements,
        });
        return {
          mode: options.mode,
          replyText: res.text || 'Przygotowano propozycję zmian Copilot AI.',
          suggestions: [],
          proposedElements: execCtx.state.elements,
          diffSummary,
          usedLlm: true,
        };
      } catch {
        // fallback cleanly to deterministic inline handler
      }
    }

    // Deterministic fast inline edits for offline / instant Ctrl+Shift+K responsiveness
    const targetIds =
      options.selectedIds.length > 0
        ? options.selectedIds
        : active.slice(-1).map((e) => e.id);
    const lower = cleanPrompt.toLowerCase();

    if (/kolor|t[lł]o|czerw|niebies|zielon|fiolet|#[0-9a-f]{3,6}/i.test(lower) && targetIds.length > 0) {
      const hexMatch = cleanPrompt.match(/#[0-9a-f]{3,6}/i);
      const color = hexMatch
        ? hexMatch[0]
        : /czerw/i.test(lower)
          ? '#fee2e2'
          : /zielon/i.test(lower)
            ? '#dcfce7'
            : /niebies/i.test(lower)
              ? '#dbeafe'
              : '#ede9fe';
      executeCanvasToolCall(
        'update_elements',
        {
          updates: targetIds.map((id) => ({ id, backgroundColor: color })),
        },
        execCtx,
      );
    } else if (/wyr[oó]wnaj|siatk|align/i.test(lower) && targetIds.length >= 2) {
      executeCanvasToolCall('auto_layout_elements', { ids: targetIds }, execCtx);
    } else if (/duplikuj|kopiuj|powiel/i.test(lower) && targetIds.length > 0) {
      executeCanvasToolCall('duplicate_elements', { ids: targetIds, dx: 48, dy: 48 }, execCtx);
    } else if (/dodaj|stw[oó]rz|nowy|karta|card|note/i.test(lower)) {
      executeCanvasToolCall(
        'create_smart_block',
        {
          shapeId: 'arch.service',
          title: cleanPrompt.replace(/^(dodaj|stw[oó]rz)\s+/i, '').slice(0, 36) || 'Copilot Block',
          placement: options.selectedIds.length > 0 ? 'right_of_selection' : 'viewport',
        },
        execCtx,
      );
    } else if (targetIds.length > 0 && cleanPrompt.length > 0) {
      executeCanvasToolCall(
        'update_elements',
        {
          updates: targetIds.map((id) => ({ id, text: cleanPrompt.slice(0, 80) })),
        },
        execCtx,
      );
    }

    const diffSummary = buildAiDiffSummary({
      baseElements: options.elements,
      proposedElements: execCtx.state.elements,
    });
    return {
      mode: options.mode,
      replyText:
        diffSummary.items.length > 0
          ? `Propozycja Copilot (${options.mode}): +${diffSummary.addedCount} / ~${diffSummary.modifiedCount} / -${diffSummary.deletedCount} zmian.`
          : 'Brak automatycznej zmiany dla tego polecenia w trybie offline — podłącz Puter AI dla dowolnych zapytań.',
      suggestions: [],
      proposedElements: execCtx.state.elements,
      diffSummary,
      usedLlm: false,
    };
  }

  dispose(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }
}
