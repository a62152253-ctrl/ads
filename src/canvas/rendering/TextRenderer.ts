import type { FontFamily } from '../core/types';
import type { BaseElement } from '../core/types';
import { getElementUnrotatedBounds } from '../geometry/Bounds';

export function resolveFontCss(family?: FontFamily): string {
  if (family === 'helvetica') {
    return '"Inter", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  }
  if (family === 'cascadia') {
    return '"JetBrains Mono", "Cascadia Code", "Fira Code", Consolas, monospace';
  }
  return '"Caveat", "Virgil", "Segoe Print", cursive, sans-serif';
}

export interface TextLayoutMetrics {
  lines: string[];
  lineHeight: number;
  maxLineWidth: number;
  totalHeight: number;
  clippedHorizontally: boolean;
  clippedVertically: boolean;
  recommendedWidth: number;
  recommendedHeight: number;
}

function estimateCharAdvance(ch: string, fontSize: number, family?: FontFamily): number {
  const baseFactor = family === 'cascadia' ? 0.6 : family === 'virgil' ? 0.52 : 0.55;
  if (ch === ' ') return fontSize * 0.28;
  if ('iIl|!.,:;\'"`'.includes(ch)) return fontSize * 0.28;
  if ('mwMW@#%&QOG'.includes(ch)) return fontSize * (baseFactor + 0.19);
  if (ch >= 'A' && ch <= 'Z') return fontSize * (baseFactor + 0.08);
  return fontSize * baseFactor;
}

export function estimateTextWidth(text: string, fontSize: number, family?: FontFamily): number {
  let w = 0;
  for (let i = 0; i < text.length; i += 1) {
    w += estimateCharAdvance(text[i], fontSize, family);
  }
  return w;
}

export function wrapParagraphs(
  ctx: Pick<CanvasRenderingContext2D, 'measureText'> | null,
  text: string,
  maxWidth: number,
  fontSize = 16,
  family?: FontFamily,
): string[] {
  const measure = (str: string) =>
    ctx ? ctx.measureText(str).width : estimateTextWidth(str, fontSize, family);
  const result: string[] = [];
  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(' ');
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate) <= maxWidth || !line) {
        line = candidate;
      } else {
        result.push(line);
        line = word;
      }
    }
    result.push(line);
  }
  return result;
}

export function measureTextLayoutMetrics(options: {
  text: string;
  boxWidth: number;
  boxHeight: number;
  fontSize?: number;
  fontFamily?: FontFamily;
  paddingX?: number;
  paddingY?: number;
  lineHeightFactor?: number;
  ctx?: CanvasRenderingContext2D | null;
}): TextLayoutMetrics {
  const fontSize = options.fontSize ?? 16;
  const effectiveSize =
    options.fontFamily === 'virgil' || !options.fontFamily ? fontSize * 1.12 : fontSize;
  const padX = options.paddingX ?? 18;
  const padY = options.paddingY ?? 16;
  const lineHeight = fontSize * (options.lineHeightFactor ?? 1.25);
  const availW = Math.max(24, options.boxWidth - padX);
  const availH = Math.max(16, options.boxHeight - padY);

  if (options.ctx) {
    options.ctx.font = `600 ${effectiveSize}px ${resolveFontCss(options.fontFamily)}`;
  }

  const lines = wrapParagraphs(
    options.ctx ?? null,
    options.text || '',
    availW,
    effectiveSize,
    options.fontFamily,
  );

  let maxLineWidth = 0;
  for (const line of lines) {
    const w = options.ctx
      ? options.ctx.measureText(line).width
      : estimateTextWidth(line, effectiveSize, options.fontFamily);
    if (w > maxLineWidth) maxLineWidth = w;
  }

  const totalHeight = Math.max(lineHeight, lines.length * lineHeight);
  const clippedHorizontally = maxLineWidth > availW + 2;
  const clippedVertically = totalHeight > availH + 2;

  return {
    lines,
    lineHeight,
    maxLineWidth: Math.ceil(maxLineWidth),
    totalHeight: Math.ceil(totalHeight),
    clippedHorizontally,
    clippedVertically,
    recommendedWidth: Math.ceil(Math.max(options.boxWidth, maxLineWidth + padX + 14)),
    recommendedHeight: Math.ceil(Math.max(options.boxHeight, totalHeight + padY + 12)),
  };
}

interface ParsedSegment {
  text: string;
  bold: boolean;
  italic: boolean;
  code: boolean;
  color?: string;
}

export function parseRichTextSegments(
  line: string,
  runs?: BaseElement['richTextRuns'],
  lineOffset = 0,
): ParsedSegment[] {
  if (runs && runs.length > 0) {
    const lineEnd = lineOffset + line.length;
    const overlapping = runs.filter((r) => r.end > lineOffset && r.start < lineEnd);
    if (overlapping.length > 0) {
      const cuts = new Set<number>([0, line.length]);
      for (const r of overlapping) {
        cuts.add(Math.max(0, r.start - lineOffset));
        cuts.add(Math.min(line.length, r.end - lineOffset));
      }
      const sorted = Array.from(cuts).sort((a, b) => a - b);
      const out: ParsedSegment[] = [];
      for (let i = 0; i < sorted.length - 1; i++) {
        const a = sorted[i];
        const b = sorted[i + 1];
        if (b <= a) continue;
        const absMid = lineOffset + (a + b) / 2;
        let bold = false;
        let italic = false;
        let code = false;
        let color: string | undefined;
        for (const r of overlapping) {
          if (absMid >= r.start && absMid <= r.end) {
            if (r.bold) bold = true;
            if (r.italic) italic = true;
            if (r.code) code = true;
            if (r.color) color = r.color;
          }
        }
        out.push({ text: line.slice(a, b), bold, italic, code, color });
      }
      if (out.length > 0) return out;
    }
  }

  // Inline lightweight markdown tokens: **bold**, *italic*, `code`
  if (!/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/.test(line)) {
    return [{ text: line, bold: false, italic: false, code: false }];
  }

  const out: ParsedSegment[] = [];
  const tokenRe = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(line)) !== null) {
    if (match.index > lastIdx) {
      out.push({ text: line.slice(lastIdx, match.index), bold: false, italic: false, code: false });
    }
    const tok = match[0];
    if (tok.startsWith('**') && tok.endsWith('**')) {
      out.push({ text: tok.slice(2, -2), bold: true, italic: false, code: false });
    } else if (tok.startsWith('`') && tok.endsWith('`')) {
      out.push({ text: tok.slice(1, -1), bold: false, italic: false, code: true });
    } else {
      out.push({ text: tok.slice(1, -1), bold: false, italic: true, code: false });
    }
    lastIdx = match.index + tok.length;
  }
  if (lastIdx < line.length) {
    out.push({ text: line.slice(lastIdx), bold: false, italic: false, code: false });
  }
  return out.length > 0 ? out : [{ text: line, bold: false, italic: false, code: false }];
}

function drawStyledLine(
  ctx: CanvasRenderingContext2D,
  line: string,
  drawX: number,
  drawY: number,
  fontSize: number,
  fontFamily: BaseElement['fontFamily'],
  baseColor: string,
  align: CanvasTextAlign,
  letterSpacing = 0,
  runs?: BaseElement['richTextRuns'],
  lineOffset = 0,
): void {
  const segments = parseRichTextSegments(line, runs, lineOffset);
  const canFastPath =
    segments.length === 1 &&
    !segments[0].bold &&
    !segments[0].italic &&
    !segments[0].code &&
    !segments[0].color &&
    letterSpacing === 0;

  if (canFastPath) {
    ctx.fillStyle = baseColor;
    ctx.font = `600 ${fontSize}px ${resolveFontCss(fontFamily)}`;
    ctx.textAlign = align;
    ctx.fillText(line, drawX, drawY);
    return;
  }

  const measureSegment = (seg: ParsedSegment): number => {
    const weight = seg.bold ? '800' : '600';
    const style = seg.italic ? 'italic ' : '';
    const fam = seg.code ? resolveFontCss('cascadia') : resolveFontCss(fontFamily);
    ctx.font = `${style}${weight} ${fontSize}px ${fam}`;
    return ctx.measureText(seg.text).width + Math.max(0, seg.text.length - 1) * letterSpacing;
  };

  const totalW = segments.reduce((sum, seg) => sum + measureSegment(seg), 0);
  let cursorX =
    align === 'center'
      ? drawX - totalW / 2
      : align === 'right'
        ? drawX - totalW
        : drawX;

  ctx.textAlign = 'left';
  for (const seg of segments) {
    const weight = seg.bold ? '800' : '600';
    const style = seg.italic ? 'italic ' : '';
    const fam = seg.code ? resolveFontCss('cascadia') : resolveFontCss(fontFamily);
    ctx.font = `${style}${weight} ${fontSize}px ${fam}`;
    const segW = measureSegment(seg);

    if (seg.code) {
      ctx.save();
      ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.fillRect(cursorX - 2, drawY - 1, segW + 4, fontSize * 1.15);
      ctx.restore();
    }

    ctx.fillStyle = seg.color ?? baseColor;
    if (letterSpacing !== 0) {
      let cx = cursorX;
      for (const ch of seg.text) {
        ctx.fillText(ch, cx, drawY);
        cx += ctx.measureText(ch).width + letterSpacing;
      }
    } else {
      ctx.fillText(seg.text, cursorX, drawY);
    }
    cursorX += segW;
  }
}

export function renderTextElement(
  ctx: CanvasRenderingContext2D,
  el: BaseElement,
): void {
  if (!el.text) return;
  const fontSize = el.fontSize ?? 20;
  const effectiveSize = el.fontFamily === 'virgil' || !el.fontFamily ? fontSize * 1.15 : fontSize;
  const lineH = fontSize * (el.lineHeight ?? 1.32);
  const letterSpacing = el.letterSpacing ?? 0;
  const box = getElementUnrotatedBounds(el);
  ctx.fillStyle = el.strokeColor;
  ctx.font = `600 ${effectiveSize}px ${resolveFontCss(el.fontFamily)}`;
  ctx.textBaseline = 'top';

  const align = el.textAlign ?? 'left';
  ctx.textAlign = align;
  const drawX =
    align === 'center'
      ? box.x + box.width / 2
      : align === 'right'
        ? box.x + box.width
        : box.x;

  let offset = 0;
  el.text.split('\n').forEach((line, idx) => {
    drawStyledLine(
      ctx,
      line,
      drawX,
      box.y + idx * lineH,
      effectiveSize,
      el.fontFamily,
      el.strokeColor,
      align,
      letterSpacing,
      el.richTextRuns,
      offset,
    );
    offset += line.length + 1;
  });
}

export function renderShapeLabel(
  ctx: CanvasRenderingContext2D,
  el: BaseElement,
): void {
  if (!el.text || el.type === 'text' || el.type === 'note' || el.type === 'frame') {
    return;
  }
  const box = getElementUnrotatedBounds(el);
  const fontSize = el.fontSize ?? 18;
  const effectiveSize = el.fontFamily === 'virgil' || !el.fontFamily ? fontSize * 1.15 : fontSize;
  const letterSpacing = el.letterSpacing ?? 0;
  ctx.save();
  ctx.fillStyle = el.strokeColor;
  ctx.font = `600 ${effectiveSize}px ${resolveFontCss(el.fontFamily)}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const lines = wrapParagraphs(ctx, el.text, Math.max(40, box.width - 18));
  const lineH = fontSize * (el.lineHeight ?? 1.25);
  const startY = box.y + box.height / 2 - ((lines.length - 1) * lineH) / 2;

  lines.forEach((line, idx) => {
    drawStyledLine(
      ctx,
      line,
      box.x + box.width / 2,
      startY + idx * lineH,
      effectiveSize,
      el.fontFamily,
      el.strokeColor,
      'center',
      letterSpacing,
      el.richTextRuns,
      0,
    );
  });
  ctx.restore();
}
