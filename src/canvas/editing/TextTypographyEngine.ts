import type { BaseElement } from '../core/types';
import { bumpElementVersion } from '../elements/BaseElement';
import { updateSmartElementProps } from '../smart/coreRegistry';
import { getSmartBlockPayload } from '../smart/types';

export interface ChecklistParseResult {
  totalItems: number;
  checkedCount: number;
  lines: Array<{ index: number; text: string; checked: boolean }>;
}

/**
 * Extracts Markdown checklists (`[ ] item` / `[x] item`) from sticky notes or text elements.
 */
export function parseMarkdownChecklist(rawText: string): ChecklistParseResult {
  const lines = rawText.split(/\r?\n/);
  const items: ChecklistParseResult['lines'] = [];
  let checkedCount = 0;

  lines.forEach((line, idx) => {
    const m = line.match(/^\s*(?:[-*]\s*)?\[([ xX✓])\]\s*(.+)$/);
    if (m) {
      const checked = m[1] !== ' ';
      if (checked) checkedCount++;
      items.push({ index: idx, text: m[2].trim(), checked });
    }
  });

  return {
    totalItems: items.length,
    checkedCount,
    lines: items,
  };
}

export function toggleChecklistItemAtLine(rawText: string, lineIndex: number): string {
  const lines = rawText.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) return rawText;
  const cur = lines[lineIndex];
  if (/\[ \]/.test(cur)) {
    lines[lineIndex] = cur.replace('[ ]', '[x]');
  } else if (/\[[xX✓]\]/.test(cur)) {
    lines[lineIndex] = cur.replace(/\[[xX✓]\]/, '[ ]');
  }
  return lines.join('\n');
}

/**
 * Auto-fits font size downward if an element's text would clip inside its fixed bounding rectangle.
 */
export function fitTextFontSizeForBox(
  text: string,
  width: number,
  height: number,
  preferredFontSize = 16,
  minFontSize = 10,
): number {
  const trimmed = text.trim();
  if (!trimmed) return preferredFontSize;

  const lines = trimmed.split(/\r?\n/);
  const longestLine = Math.max(...lines.map((l) => l.length), 1);
  const availW = Math.max(36, width - 22);
  const availH = Math.max(24, height - 18);

  let size = preferredFontSize;
  while (size > minFontSize) {
    const approxCharW = size * 0.56;
    const charsPerLine = Math.max(1, Math.floor(availW / approxCharW));
    const wrappedLines = lines.reduce(
      (sum, line) => sum + Math.max(1, Math.ceil(line.length / charsPerLine)),
      0,
    );
    const totalH = wrappedLines * size * 1.32;
    const singleWordOverflow = longestLine * approxCharW > availW * 1.4 && lines.length === 1;
    if (totalH <= availH && !singleWordOverflow) break;
    size -= 1;
  }

  return Math.max(minFontSize, size);
}

export function transformCaseStyle(
  text: string,
  style: 'title' | 'upper' | 'lower' | 'snake' | 'camel',
): string {
  const trimmed = text.trim();
  if (!trimmed) return text;
  switch (style) {
    case 'upper':
      return trimmed.toUpperCase();
    case 'lower':
      return trimmed.toLowerCase();
    case 'snake':
      return trimmed
        .replace(/([a-z])([A-Z])/g, '$1_$2')
        .replace(/[\s-]+/g, '_')
        .toLowerCase();
    case 'camel': {
      const words = trimmed.replace(/[_-]+/g, ' ').split(/\s+/).filter(Boolean);
      return words
        .map((w, i) =>
          i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(),
        )
        .join('');
    }
    case 'title':
    default:
      return trimmed.replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
}

export function normalizeElementsTypographyAndWrap(elements: BaseElement[]): BaseElement[] {
  return elements.map((el) => {
    if (el.isDeleted || el.locked || el.type === 'frame' || el.type === 'arrow' || el.type === 'line') {
      return el;
    }
    const smart = getSmartBlockPayload(el);
    if (smart) {
      const title = String(smart.props.title ?? '');
      const cleanTitle = title.replace(/\s+/g, ' ').trim();
      if (cleanTitle && cleanTitle !== title) {
        return updateSmartElementProps(el, { title: cleanTitle });
      }
      return el;
    }
    if (!el.text) return el;
    const fitted = fitTextFontSizeForBox(el.text, el.width, el.height, el.fontSize, 11);
    if (fitted !== el.fontSize) {
      return bumpElementVersion({ ...el, fontSize: fitted });
    }
    return el;
  });
}
