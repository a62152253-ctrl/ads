import type { BaseElement } from '../canvas/core/types';
import { deepCloneElement } from '../canvas/elements/BaseElement';
import { createElement } from '../canvas/elements/ElementFactory';
import { buildSandboxedHtmlDocument } from '../canvas/smart/sanitizer';
import { parseTsxAst, type AstDiagnostic, type AstImportDecl } from './TsxAstParser';

export type CodeSyncMode = 'bidirectional' | 'readonly' | 'detached';
export type ViewportPreset = 'desktop' | 'tablet' | 'mobile' | 'custom';

export interface SourceSpan {
  start: number;
  end: number;
}

export interface ParsedJsxNode {
  astNodeId: string;
  tagName: string;
  openTagSpan: SourceSpan;
  fullSpan: SourceSpan;
  className?: string;
  classAttrSpan?: SourceSpan;
  classValueSpan?: SourceSpan;
  textContent?: string;
  textSpan?: SourceSpan;
  attributes: Record<string, string>;
  eventHandlers: Array<{ eventName: string; handlerExpr: string }>;
  depth: number;
}

export interface ParsedComponentSummary {
  componentName: string;
  language: 'tsx' | 'html';
  imports: AstImportDecl[];
  exports: string[];
  functions: string[];
  props: Array<{ name: string; rawType?: string }>;
  stateVars: Array<{ name: string; setter: string; initialValue: string }>;
  events: Array<{ eventName: string; handlerExpr: string }>;
  nodes: ParsedJsxNode[];
  diagnostics: AstDiagnostic[];
  designTokens: {
    colors: string[];
    spacingClasses: string[];
    radii: string[];
  };
}

export interface CodeBinding {
  bindingId: string;
  filePath: string;
  astNodeId: string;
  elementId: string;
  componentName: string;
  syncMode: CodeSyncMode;
  lastSyncedCodeHash: string;
  lastSyncedVisualHash: string;
}

export interface CodeConflict {
  bindingId: string;
  elementId: string;
  astNodeId: string;
  filePath: string;
  reason: 'concurrent_code_and_design_edit';
}

export function simpleHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

const TAILWIND_BG_MAP: Record<string, string> = {
  'bg-white': '#ffffff',
  'bg-slate-50': '#f8fafc',
  'bg-slate-100': '#f1f5f9',
  'bg-slate-900': '#0f172a',
  'bg-indigo-50': '#eef2ff',
  'bg-indigo-600': '#4f46e5',
  'bg-blue-50': '#eff6ff',
  'bg-blue-600': '#2563eb',
  'bg-emerald-50': '#ecfdf5',
  'bg-emerald-600': '#059669',
  'bg-rose-50': '#fff1f2',
  'bg-rose-600': '#e11d48',
  'bg-amber-50': '#fffbeb',
};

const HEX_TO_TAILWIND_BG: Record<string, string> = Object.fromEntries(
  Object.entries(TAILWIND_BG_MAP).map(([cls, hex]) => [hex.toLowerCase(), cls]),
);

function mapColorToTailwindBg(color: string): string {
  const clean = color.trim().toLowerCase();
  if (HEX_TO_TAILWIND_BG[clean]) return HEX_TO_TAILWIND_BG[clean];
  if (clean === 'transparent') return 'bg-transparent';
  return `bg-[${clean}]`;
}

function mapColorToTailwindText(color: string): string {
  const clean = color.trim().toLowerCase();
  if (clean === '#ffffff' || clean === '#f8fafc') return 'text-white';
  if (clean === '#0f172a' || clean === '#1e293b') return 'text-slate-900';
  return `text-[${clean}]`;
}

/**
 * Parses React JSX/TSX or HTML source code into span-tracked AST nodes,
 * imports, exports, props, hooks state, event bindings, diagnostics, and design tokens
 * using a stateful recursive-descent AST parser.
 */
export function parseCodeToAstSummary(
  source: string,
  language: 'tsx' | 'html' = 'tsx',
): ParsedComponentSummary {
  const ast = parseTsxAst(source, language);
  const nodes: ParsedJsxNode[] = ast.nodes.map((n) => ({
    astNodeId: n.astNodeId,
    tagName: n.tagName,
    openTagSpan: n.openTagSpan,
    fullSpan: n.fullSpan,
    className: n.className,
    classAttrSpan: n.classAttrSpan,
    classValueSpan: n.classValueSpan,
    textContent: n.textContent,
    textSpan: n.textSpan,
    attributes: n.attributes,
    eventHandlers: n.eventHandlers,
    depth: n.depth,
  }));

  const colors = Array.from(
    new Set(source.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []),
  );
  const spacingClasses = Array.from(
    new Set(source.match(/\b(?:p|px|py|m|mx|my|gap|w|h)-[a-z0-9\[\].]+\b/g) ?? []),
  );
  const radii = Array.from(
    new Set(source.match(/\brounded(?:-[a-z0-9\[\]]+)?\b/g) ?? []),
  );

  return {
    componentName: ast.componentName,
    language: ast.language,
    imports: ast.imports,
    exports: ast.exports,
    functions: ast.functions,
    props: ast.props,
    stateVars: ast.stateVars,
    events: ast.events,
    nodes,
    diagnostics: ast.diagnostics,
    designTokens: { colors, spacingClasses, radii },
  };
}

function inferBgColorFromClasses(cls: string | undefined, fallback: string): string {
  if (!cls) return fallback;
  const arb = cls.match(/\bbg-\[([^\]]+)\]/);
  if (arb) return arb[1];
  for (const tok of cls.split(/\s+/)) {
    if (TAILWIND_BG_MAP[tok]) return TAILWIND_BG_MAP[tok];
  }
  return fallback;
}

function inferCornerRadiusFromClasses(cls: string | undefined): number {
  if (!cls) return 8;
  const arb = cls.match(/\brounded-\[(\d+)px\]/);
  if (arb) return Number(arb[1]);
  if (/\brounded-full\b/.test(cls)) return 999;
  if (/\brounded-2xl\b/.test(cls)) return 16;
  if (/\brounded-xl\b/.test(cls)) return 12;
  if (/\brounded-lg\b/.test(cls)) return 8;
  if (/\brounded-md\b/.test(cls)) return 6;
  return 0;
}

export function importCodeToCanvasBindings(options: {
  source: string;
  filePath: string;
  language?: 'tsx' | 'html';
  originX?: number;
  originY?: number;
}): {
  elements: BaseElement[];
  bindings: CodeBinding[];
  ast: ParsedComponentSummary;
} {
  const ast = parseCodeToAstSummary(options.source, options.language ?? 'tsx');
  const originX = options.originX ?? 120;
  const originY = options.originY ?? 120;
  const sourceHash = simpleHash(options.source);

  const elements: BaseElement[] = [];
  const bindings: CodeBinding[] = [];

  const rootWidth = 420;
  const rootHeight = Math.max(200, 76 + ast.nodes.length * 64);

  const frameEl = createElement({
    type: 'frame',
    x: originX,
    y: originY,
    width: rootWidth,
    height: rootHeight,
    name: `${ast.componentName} (${options.filePath})`,
    strokeColor: '#6366f1',
    backgroundColor: '#f8fafc',
  });
  elements.push(frameEl);

  let cursorY = originY + 54;
  for (const node of ast.nodes) {
    // Only instantiate leaf / interactive / titled nodes cleanly
    if (node.tagName === 'div' && !node.textContent && !node.className) continue;
    const isBtn = node.tagName === 'button' || node.tagName === 'a';
    const bg = inferBgColorFromClasses(node.className, isBtn ? '#4f46e5' : '#ffffff');
    const stroke = isBtn ? '#4338ca' : '#334155';
    const radius = inferCornerRadiusFromClasses(node.className);
    const label =
      node.textContent ||
      (node.attributes.placeholder ? `[input] ${node.attributes.placeholder}` : `<${node.tagName}>`);

    const el = createElement({
      type: node.tagName === 'h1' || node.tagName === 'h2' || node.tagName === 'p' ? 'text' : 'rectangle',
      x: originX + 24 + Math.min(3, node.depth) * 16,
      y: cursorY,
      width: Math.max(180, rootWidth - 48 - Math.min(3, node.depth) * 16),
      height: isBtn ? 44 : 52,
      text: label,
      backgroundColor: bg,
      strokeColor: stroke,
      cornerRadius: radius,
      roundness: radius > 0,
      frameId: frameEl.id,
      customData: {
        codeBinding: {
          filePath: options.filePath,
          astNodeId: node.astNodeId,
          tagName: node.tagName,
          componentName: ast.componentName,
        },
      },
    });
    elements.push(el);
    bindings.push({
      bindingId: `bind_${el.id}`,
      filePath: options.filePath,
      astNodeId: node.astNodeId,
      elementId: el.id,
      componentName: ast.componentName,
      syncMode: 'bidirectional',
      lastSyncedCodeHash: sourceHash,
      lastSyncedVisualHash: simpleHash(JSON.stringify({ x: el.x, y: el.y, width: el.width, height: el.height, text: el.text, backgroundColor: el.backgroundColor, cornerRadius: el.cornerRadius })),
    });
    cursorY += 62;
  }

  return { elements, bindings, ast };
}

function replaceTailwindTokens(
  prevClass: string,
  patch: { backgroundColor?: string; strokeColor?: string; cornerRadius?: number },
): string {
  let tokens = prevClass.split(/\s+/).filter(Boolean);
  if (patch.backgroundColor) {
    tokens = tokens.filter((t) => !t.startsWith('bg-'));
    tokens.push(mapColorToTailwindBg(patch.backgroundColor));
  }
  if (patch.strokeColor) {
    tokens = tokens.filter((t) => !t.startsWith('border-') && !t.startsWith('text-'));
    tokens.push(mapColorToTailwindText(patch.strokeColor));
  }
  if (typeof patch.cornerRadius === 'number') {
    tokens = tokens.filter((t) => !t.startsWith('rounded'));
    tokens.push(
      patch.cornerRadius === 0
        ? 'rounded-none'
        : patch.cornerRadius >= 16
          ? 'rounded-2xl'
          : patch.cornerRadius >= 12
            ? 'rounded-xl'
            : patch.cornerRadius >= 8
              ? 'rounded-lg'
              : `rounded-[${Math.round(patch.cornerRadius)}px]`,
    );
  }
  return tokens.join(' ');
}

/**
 * Applies minimal surgical AST-span edits to ONLY the bound JSX/HTML node
 * without regenerating surrounding code, imports, state hooks, or handlers.
 */
export function applySurgicalVisualPatchToCode(options: {
  source: string;
  astNodeId: string;
  element: BaseElement;
  language?: 'tsx' | 'html';
}): { nextSource: string; patched: boolean; patchedFields: string[] } {
  const ast = parseCodeToAstSummary(options.source, options.language ?? 'tsx');
  const target = ast.nodes.find((n) => n.astNodeId === options.astNodeId);
  if (!target) {
    return { nextSource: options.source, patched: false, patchedFields: [] };
  }

  const replacements: Array<{ start: number; end: number; text: string }> = [];
  const patchedFields: string[] = [];

  if (
    target.textSpan &&
    options.element.text !== undefined &&
    options.element.text !== target.textContent
  ) {
    replacements.push({
      start: target.textSpan.start,
      end: target.textSpan.end,
      text: options.element.text,
    });
    patchedFields.push('text');
  }

  const nextClasses = replaceTailwindTokens(target.className ?? '', {
    backgroundColor: options.element.backgroundColor,
    strokeColor: options.element.strokeColor,
    cornerRadius: options.element.cornerRadius,
  });

  if (target.classValueSpan) {
    if (nextClasses !== (target.className ?? '')) {
      replacements.push({
        start: target.classValueSpan.start,
        end: target.classValueSpan.end,
        text: nextClasses,
      });
      patchedFields.push('className');
    }
  } else if (nextClasses) {
    // Insert className right before `>` of open tag without touching anything else
    const attrName = ast.language === 'html' ? 'class' : 'className';
    const insertPos = options.source[target.openTagSpan.end - 2] === '/'
      ? target.openTagSpan.end - 2
      : target.openTagSpan.end - 1;
    replacements.push({
      start: insertPos,
      end: insertPos,
      text: ` ${attrName}="${nextClasses}"`,
    });
    patchedFields.push('className');
  }

  if (replacements.length === 0) {
    return { nextSource: options.source, patched: false, patchedFields: [] };
  }

  // Apply replacements from end to start to keep offsets exact
  let nextSource = options.source;
  replacements.sort((a, b) => b.start - a.start);
  for (const r of replacements) {
    nextSource = nextSource.slice(0, r.start) + r.text + nextSource.slice(r.end);
  }

  return { nextSource, patched: true, patchedFields };
}

export function syncCodeEditsToCanvasElements(options: {
  source: string;
  filePath: string;
  elements: BaseElement[];
  bindings: CodeBinding[];
  language?: 'tsx' | 'html';
}): { nextElements: BaseElement[]; updatedIds: string[] } {
  const ast = parseCodeToAstSummary(options.source, options.language ?? 'tsx');
  const nodeMap = new Map<string, ParsedJsxNode>(ast.nodes.map((n) => [n.astNodeId, n]));
  const bindingByEl = new Map<string, CodeBinding>(
    options.bindings
      .filter((b) => b.filePath === options.filePath && b.syncMode === 'bidirectional')
      .map((b) => [b.elementId, b]),
  );

  const updatedIds: string[] = [];
  const nextElements = options.elements.map((el) => {
    if (el.isDeleted || el.locked) return el;
    const binding = bindingByEl.get(el.id);
    if (!binding) return el;
    const node = nodeMap.get(binding.astNodeId);
    if (!node) return el;

    const cloned = deepCloneElement(el);
    let changed = false;
    if (node.textContent && node.textContent !== cloned.text) {
      cloned.text = node.textContent;
      changed = true;
    }
    if (node.className) {
      const bg = inferBgColorFromClasses(node.className, cloned.backgroundColor);
      if (bg !== cloned.backgroundColor) {
        cloned.backgroundColor = bg;
        changed = true;
      }
      const cr = inferCornerRadiusFromClasses(node.className);
      if (cr !== (cloned.cornerRadius ?? 0)) {
        cloned.cornerRadius = cr;
        changed = true;
      }
    }
    if (changed) {
      cloned.version += 1;
      updatedIds.push(cloned.id);
      return cloned;
    }
    return el;
  });

  return { nextElements, updatedIds };
}

export function exportCanvasElementsToReactTsx(
  elements: BaseElement[],
  componentName = 'GeneratedCanvasView',
): string {
  const active = elements.filter((e) => !e.isDeleted && e.type !== 'arrow' && e.type !== 'line');
  const lines: string[] = [
    `import React from 'react';`,
    ``,
    `export function ${componentName}() {`,
    `  return (`,
    `    <div className="relative min-h-[540px] w-full rounded-2xl border border-slate-200 bg-slate-50 p-6">`,
  ];

  for (const el of active) {
    if (el.type === 'frame') continue;
    const bgCls = mapColorToTailwindBg(el.backgroundColor || '#ffffff');
    const txtCls = mapColorToTailwindText(el.strokeColor || '#0f172a');
    const label = (el.text || el.name || el.type).replace(/[<>&]/g, (c) =>
      c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&amp;',
    );
    lines.push(
      `      <div data-canvas-id="${el.id}" className="mb-3 rounded-lg border px-4 py-3 shadow-sm ${bgCls} ${txtCls}">`,
    );
    lines.push(`        ${label}`);
    lines.push(`      </div>`);
  }

  lines.push(`    </div>`);
  lines.push(`  );`);
  lines.push(`}`);
  return lines.join('\n');
}

export function exportCanvasElementsToHtmlCss(elements: BaseElement[]): {
  html: string;
  css: string;
} {
  const active = elements.filter((e) => !e.isDeleted && e.type !== 'arrow' && e.type !== 'line');
  const htmlParts: string[] = ['<div class="ec-canvas-root">'];
  const cssParts: string[] = [
    '.ec-canvas-root { font-family: Inter, system-ui, sans-serif; padding: 24px; background: #f8fafc; display: flex; flex-direction: column; gap: 12px; }',
  ];

  active.forEach((el, idx) => {
    if (el.type === 'frame') return;
    const cls = `ec-node-${idx + 1}`;
    const safeText = (el.text || el.name || el.type)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    htmlParts.push(`  <div class="${cls}" data-canvas-id="${el.id}">${safeText}</div>`);
    cssParts.push(
      `.${cls} { background: ${el.backgroundColor || '#ffffff'}; color: ${el.strokeColor || '#0f172a'}; border: 1.5px solid ${el.strokeColor || '#cbd5e1'}; border-radius: ${el.cornerRadius ?? 8}px; padding: 12px 16px; }`,
    );
  });

  htmlParts.push('</div>');
  return { html: htmlParts.join('\n'), css: cssParts.join('\n') };
}

export function buildResponsivePreviewSrcDoc(options: {
  html: string;
  css: string;
  viewportPreset: ViewportPreset;
  customWidth?: number;
}): { srcDoc: string; frameWidthPx: number } {
  const frameWidthPx =
    options.viewportPreset === 'mobile'
      ? 390
      : options.viewportPreset === 'tablet'
        ? 768
        : options.viewportPreset === 'custom'
          ? Math.max(240, options.customWidth ?? 1024)
          : 1280;

  return {
    srcDoc: buildSandboxedHtmlDocument({ html: options.html, css: options.css }),
    frameWidthPx,
  };
}
