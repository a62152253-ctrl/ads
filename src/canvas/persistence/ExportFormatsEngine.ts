import type { BaseElement } from '../core/types';
import { getSmartBlockPayload } from '../smart/types';
import { exportSceneToMermaidExtended } from '../connectors/MermaidImporter';
import { exportSceneToMarkdownOutline } from '../core/SceneMetricsAnalyzer';
import { buildStandaloneWidgetDocument, hasCustomFrontendCode } from '../smart/codeBridge';

export type ExtendedExportFormat =
  | 'markdown_spec'
  | 'mermaid_auto'
  | 'html_bundle'
  | 'csv_inventory'
  | 'json_clean';

function csvEscape(raw: string): string {
  const s = raw.replace(/\r?\n/g, ' ');
  if (s.includes(',') || s.includes('"')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Exports all Smart Blocks, shapes, and connectors into structured CSV inventory for spreadsheets/audits.
 */
export function exportSceneToCsvInventory(elements: BaseElement[]): string {
  const active = elements.filter((e) => !e.isDeleted);
  const header = ['id', 'type', 'smartShapeId', 'label', 'subtitle', 'x', 'y', 'width', 'height', 'frameId', 'locked'];
  const rows = [header.join(',')];

  for (const el of active) {
    const smart = getSmartBlockPayload(el);
    const label = String(smart?.props?.title ?? el.text ?? el.name ?? '');
    const subtitle = String(smart?.props?.subtitle ?? '');
    rows.push(
      [
        csvEscape(el.id),
        csvEscape(el.type),
        csvEscape(smart?.shapeId ?? ''),
        csvEscape(label),
        csvEscape(subtitle),
        Math.round(el.x),
        Math.round(el.y),
        Math.round(el.width),
        Math.round(el.height),
        csvEscape(el.frameId ?? ''),
        el.locked ? 'true' : 'false',
      ].join(','),
    );
  }
  return rows.join('\n');
}

/**
 * Bundles every custom HTML+CSS widget on canvas into a multi-card standalone responsive HTML showcase.
 */
export function exportCanvasHtmlWidgetsBundle(
  elements: BaseElement[],
  documentTitle = 'ExcaliCanvas HTML Showcase',
): string {
  const widgets = elements.filter((e) => !e.isDeleted && hasCustomFrontendCode(e));
  if (widgets.length === 0) {
    return buildStandaloneWidgetDocument(
      documentTitle,
      '<div class="empty">Brak komponentów HTML+CSS na tej tablicy.</div>',
      '.empty { padding: 24px; border-radius: 12px; background: #fff; border: 1px dashed #cbd5e1; color: #475569; }',
    );
  }

  const cards = widgets
    .map((w, idx) => {
      const code = (w.customData?.frontendCode as { html?: string; css?: string }) ?? {};
      const title = w.name || w.text || `Widget #${idx + 1}`;
      return `<section class="card">
  <header>${title.replace(/[<>&]/g, '')} (${Math.round(w.width)}×${Math.round(w.height)})</header>
  <style scoped>${code.css ?? ''}</style>
  <div class="widget-frame" style="width:${Math.round(w.width)}px;height:${Math.round(w.height)}px">${code.html ?? ''}</div>
</section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="pl">
<head>
<meta charset="UTF-8" />
<title>${documentTitle.replace(/[<>&]/g, '')}</title>
<style>
  body { margin: 0; padding: 32px; background: #f1f5f9; font-family: Inter, system-ui, sans-serif; color: #0f172a; }
  h1 { font-size: 20px; margin-bottom: 20px; }
  .grid { display: flex; flex-wrap: wrap; gap: 24px; }
  .card { background: #fff; border: 1px solid #cbd5e1; border-radius: 14px; padding: 16px; box-shadow: 0 6px 20px rgba(15,23,42,0.06); }
  .card header { font-size: 12px; font-weight: 600; color: #475569; margin-bottom: 12px; }
</style>
</head>
<body>
  <h1>${documentTitle.replace(/[<>&]/g, '')}</h1>
  <div class="grid">${cards}</div>
</body>
</html>`;
}

export function exportSceneWithFormat(
  elements: BaseElement[],
  format: ExtendedExportFormat,
  title = 'ExcaliCanvas Export',
): { content: string; mimeType: string; extension: string } {
  switch (format) {
    case 'markdown_spec':
      return {
        content: exportSceneToMarkdownOutline(elements, title),
        mimeType: 'text/markdown;charset=utf-8',
        extension: 'md',
      };
    case 'mermaid_auto':
      return {
        content: exportSceneToMermaidExtended(elements, 'LR'),
        mimeType: 'text/plain;charset=utf-8',
        extension: 'mmd',
      };
    case 'html_bundle':
      return {
        content: exportCanvasHtmlWidgetsBundle(elements, title),
        mimeType: 'text/html;charset=utf-8',
        extension: 'html',
      };
    case 'csv_inventory':
      return {
        content: exportSceneToCsvInventory(elements),
        mimeType: 'text/csv;charset=utf-8',
        extension: 'csv',
      };
    case 'json_clean':
    default:
      return {
        content: JSON.stringify(
          {
            type: 'excalicanvas',
            version: 2,
            exportedAt: new Date().toISOString(),
            elements: elements.filter((e) => !e.isDeleted),
          },
          null,
          2,
        ),
        mimeType: 'application/json;charset=utf-8',
        extension: 'json',
      };
  }
}
