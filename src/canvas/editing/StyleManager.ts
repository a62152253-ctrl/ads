import type { BaseElement, FillStyle, StyleDefaults } from '../core/types';
import { bumpElementVersion } from '../elements/BaseElement';
import { resolveAccessibleTextColor } from '../rendering/ThemeAndPaletteEngine';
import { getSmartBlockPayload } from '../smart/types';

export interface CuratedStylePreset {
  id: string;
  label: string;
  description: string;
  style: Partial<StyleDefaults>;
}

export const CURATED_STYLE_PRESETS: CuratedStylePreset[] = [
  {
    id: 'preset.saas_indigo',
    label: 'SaaS Indigo',
    description: 'Clean indigo accent cards with crisp borders.',
    style: { strokeColor: '#3730a3', backgroundColor: '#eef2ff', fillStyle: 'solid', strokeWidth: 2, roundness: true },
  },
  {
    id: 'preset.emerald_data',
    label: 'Emerald Data',
    description: 'Fresh emerald tone tailored for data pipelines and DB tiers.',
    style: { strokeColor: '#065f46', backgroundColor: '#ecfdf5', fillStyle: 'solid', strokeWidth: 2, roundness: true },
  },
  {
    id: 'preset.rose_security',
    label: 'Rose Security',
    description: 'High-visibility crimson style for auth, WAF, and alerts.',
    style: { strokeColor: '#9f1239', backgroundColor: '#fff1f2', fillStyle: 'solid', strokeWidth: 2, roundness: true },
  },
  {
    id: 'preset.amber_sticky',
    label: 'Warm Amber',
    description: 'Warm annotation style ideal for highlights and drafts.',
    style: { strokeColor: '#92400e', backgroundColor: '#fef3c7', fillStyle: 'solid', strokeWidth: 1.75, roundness: true },
  },
  {
    id: 'preset.cyber_dark',
    label: 'Cyber Dark',
    description: 'Sleek dark card with bright neon slate ink.',
    style: { strokeColor: '#38bdf8', backgroundColor: '#0f172a', fillStyle: 'solid', strokeWidth: 2, roundness: true },
  },
  {
    id: 'preset.slate_wireframe',
    label: 'Slate Wireframe',
    description: 'Low-fi muted wireframe styling for UX structures.',
    style: { strokeColor: '#334155', backgroundColor: '#f8fafc', fillStyle: 'solid', strokeWidth: 1.5, roundness: false },
  },
  {
    id: 'preset.minimal_monolith',
    label: 'Minimal White',
    description: 'High-contrast black-on-white architectural print style.',
    style: { strokeColor: '#0f172a', backgroundColor: '#ffffff', fillStyle: 'solid', strokeWidth: 1.75, roundness: true },
  },
  {
    id: 'preset.violet_ai',
    label: 'AI Violet',
    description: 'Distinctive violet palette for LLM agents & vector components.',
    style: { strokeColor: '#6d28d9', backgroundColor: '#f5f3ff', fillStyle: 'solid', strokeWidth: 2, roundness: true },
  },
  {
    id: 'preset.figma_elevated',
    label: 'Figma Elevated',
    description: 'Soft shadow card with 14px rounded corners.',
    style: {
      strokeColor: '#cbd5e1',
      backgroundColor: '#ffffff',
      fillStyle: 'solid',
      strokeWidth: 1.5,
      roundness: true,
      cornerRadius: 14,
      effects: { shadowColor: 'rgba(15, 23, 42, 0.14)', shadowBlur: 18, shadowOffsetX: 0, shadowOffsetY: 8 },
    },
  },
  {
    id: 'preset.figma_glass',
    label: 'Figma Glass',
    description: 'Translucent glassmorphism layer with multiply depth.',
    style: {
      strokeColor: '#94a3b8',
      backgroundColor: '#e2e8f0',
      fillStyle: 'solid',
      strokeWidth: 1.25,
      roundness: true,
      cornerRadius: 16,
      opacity: 85,
      effects: { shadowColor: 'rgba(30, 41, 59, 0.16)', shadowBlur: 14, shadowOffsetX: 0, shadowOffsetY: 6 },
    },
  },
  {
    id: 'preset.hero_gradient',
    label: 'Hero Gradient',
    description: 'Indigo-to-violet gradient surface with soft shadow.',
    style: {
      strokeColor: '#4338ca',
      backgroundColor: '#6965db',
      fillStyle: 'solid',
      strokeWidth: 1.5,
      roundness: true,
      cornerRadius: 16,
      effects: {
        gradientType: 'linear',
        gradientAngleDeg: 135,
        gradientStartColor: '#6366f1',
        gradientEndColor: '#a855f7',
        shadowColor: 'rgba(99, 102, 241, 0.28)',
        shadowBlur: 16,
        shadowOffsetX: 0,
        shadowOffsetY: 6,
      },
    },
  },
];

export function extractStyleFromElement(el: BaseElement): Partial<StyleDefaults> {
  return {
    strokeColor: el.strokeColor,
    backgroundColor: el.backgroundColor,
    fillStyle: el.fillStyle,
    strokeWidth: el.strokeWidth,
    strokeStyle: el.strokeStyle,
    roughness: el.roughness,
    roundness: el.roundness,
    ...(el.cornerRadius !== undefined ? { cornerRadius: el.cornerRadius } : {}),
    ...(el.blendMode !== undefined ? { blendMode: el.blendMode } : {}),
    ...(el.effects !== undefined ? { effects: { ...el.effects } } : {}),
    opacity: el.opacity,
    fontSize: el.fontSize,
    fontFamily: el.fontFamily,
    textAlign: el.textAlign,
    ...(el.lineHeight !== undefined ? { lineHeight: el.lineHeight } : {}),
    ...(el.letterSpacing !== undefined ? { letterSpacing: el.letterSpacing } : {}),
  };
}

export class StyleManager {
  private copiedStyle: Partial<StyleDefaults> | null = null;
  private copiedHistory: Array<Partial<StyleDefaults>> = [];

  copyStyle(element: BaseElement): void {
    const extracted = extractStyleFromElement(element);
    this.copiedStyle = extracted;
    this.copiedHistory = [extracted, ...this.copiedHistory].slice(0, 8);
  }

  hasCopiedStyle(): boolean {
    return this.copiedStyle !== null;
  }

  getCopiedStyle(): Partial<StyleDefaults> | null {
    return this.copiedStyle ? { ...this.copiedStyle } : null;
  }

  getCopiedStyleHistory(): Array<Partial<StyleDefaults>> {
    return this.copiedHistory.map((s) => ({ ...s }));
  }

  applyStyle(
    elements: BaseElement[],
    selectedIds: string[],
    patch: Partial<StyleDefaults>,
  ): BaseElement[] {
    if (selectedIds.length === 0) return elements;
    const set = new Set(selectedIds);
    return elements.map((el) =>
      set.has(el.id) && !el.locked
        ? bumpElementVersion({
            ...el,
            ...patch,
            ...(patch.effects ? { effects: { ...patch.effects } } : {}),
          })
        : el,
    );
  }

  /**
   * Applies style patches while automatically adjusting foreground ink color if contrast
   * drops below WCAG AA readability (4.5:1) against the new background fill.
   */
  applyStyleContrastSafe(
    elements: BaseElement[],
    selectedIds: string[],
    patch: Partial<StyleDefaults>,
  ): BaseElement[] {
    if (selectedIds.length === 0) return elements;
    const set = new Set(selectedIds);
    return elements.map((el) => {
      if (!set.has(el.id) || el.locked) return el;
      const mergedBg = patch.backgroundColor ?? el.backgroundColor;
      const mergedStroke = patch.strokeColor ?? el.strokeColor;
      const resolved = resolveAccessibleTextColor(mergedBg, mergedStroke);
      return bumpElementVersion({
        ...el,
        ...patch,
        strokeColor: resolved.color,
      });
    });
  }

  applyStylePreset(
    elements: BaseElement[],
    selectedIds: string[],
    presetId: string,
  ): BaseElement[] {
    const preset = CURATED_STYLE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return elements;
    return this.applyStyleContrastSafe(elements, selectedIds, preset.style);
  }

  cycleFillStyle(elements: BaseElement[], selectedIds: string[]): BaseElement[] {
    const order: FillStyle[] = ['solid', 'hachure', 'cross-hatch', 'none'];
    const set = new Set(selectedIds);
    const first = elements.find((e) => set.has(e.id) && !e.isDeleted);
    const curIdx = first ? order.indexOf(first.fillStyle) : -1;
    const nextFill = order[(curIdx + 1) % order.length];
    return this.applyStyle(elements, selectedIds, { fillStyle: nextFill });
  }

  adjustStrokeWidth(elements: BaseElement[], selectedIds: string[], delta: number): BaseElement[] {
    const set = new Set(selectedIds);
    return elements.map((el) => {
      if (!set.has(el.id) || el.locked) return el;
      const nextWidth = Math.max(0.5, Math.min(8, Number((el.strokeWidth + delta).toFixed(2))));
      return bumpElementVersion({ ...el, strokeWidth: nextWidth });
    });
  }

  harmonizePaletteBySemanticRole(elements: BaseElement[], selectedIds: string[]): BaseElement[] {
    const set = new Set(selectedIds);
    return elements.map((el) => {
      if (!set.has(el.id) || el.locked || el.type === 'frame' || el.type === 'arrow' || el.type === 'line') {
        return el;
      }
      const smartId = getSmartBlockPayload(el)?.shapeId ?? '';
      const txt = `${smartId} ${el.text ?? ''}`.toLowerCase();
      let presetId = 'preset.saas_indigo';
      if (/sec\.|waf|auth|oauth|firewall|error|alert|risk/.test(txt)) {
        presetId = 'preset.rose_security';
      } else if (/erd\.|data\.|de\.|db|postgres|sql|redis|storage|iceberg/.test(txt)) {
        presetId = 'preset.emerald_data';
      } else if (/ai\.|llm|rag|mcp|agent|vector/.test(txt)) {
        presetId = 'preset.violet_ai';
      } else if (el.type === 'note') {
        presetId = 'preset.amber_sticky';
      }
      const preset = CURATED_STYLE_PRESETS.find((p) => p.id === presetId)!;
      return bumpElementVersion({ ...el, ...preset.style });
    });
  }
}
