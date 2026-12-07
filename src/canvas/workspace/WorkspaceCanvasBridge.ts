import type { BaseElement } from '../core/types';
import { bumpElementVersion } from '../elements/BaseElement';
import { createElement } from '../elements/ElementFactory';
import { escapeHtml } from '../smart/codeBridge';
import type {
  DatabaseDocumentData,
  IdeProjectData,
  KeepDocumentData,
  NoteDocumentData,
  ProjectDocumentData,
  WorkspaceObject,
  WorkspaceObjectKind,
} from '../../core/objects/WorkspaceObjects';
import { formatCellDisplay, resolveEffectiveCellValue } from '../../modules/database/records/databaseEngine';

export interface WorkspaceLinkMetadata {
  objectId: string;
  kind: WorkspaceObjectKind;
  title: string;
  filePath?: string;
  projectId?: string | null;
  lastSyncedVersion?: number;
}

export function buildWorkspaceUri(
  kind: WorkspaceObjectKind,
  objectId: string,
  filePath?: string,
): string {
  const base = `workspace://${kind}/${encodeURIComponent(objectId)}`;
  if (filePath) {
    return `${base}?file=${encodeURIComponent(filePath)}`;
  }
  return base;
}

export function parseWorkspaceUri(
  rawHref: string | null | undefined,
): { kind: WorkspaceObjectKind; objectId: string; filePath?: string } | null {
  if (!rawHref || typeof rawHref !== 'string') return null;
  const trimmed = rawHref.trim();
  if (!trimmed.startsWith('workspace://')) return null;

  const withoutProto = trimmed.slice('workspace://'.length);
  const [pathPart, queryPart] = withoutProto.split('?');
  const [rawKind, rawId] = pathPart.split('/');
  if (!rawKind || !rawId) return null;

  const allowed: WorkspaceObjectKind[] = ['project', 'note', 'database', 'canvas', 'ide', 'keep'];
  if (!allowed.includes(rawKind as WorkspaceObjectKind)) return null;

  let filePath: string | undefined;
  if (queryPart) {
    const params = new URLSearchParams(queryPart);
    const fp = params.get('file');
    if (fp) filePath = fp;
  }

  return {
    kind: rawKind as WorkspaceObjectKind,
    objectId: decodeURIComponent(rawId),
    filePath,
  };
}

export function getElementWorkspaceLink(el: BaseElement | null | undefined): WorkspaceLinkMetadata | null {
  if (!el) return null;
  const custom = (el.customData as { workspaceLink?: WorkspaceLinkMetadata } | undefined)?.workspaceLink;
  if (custom && custom.objectId && custom.kind) {
    return custom;
  }
  const fromUri = parseWorkspaceUri(el.link);
  if (fromUri) {
    return {
      objectId: fromUri.objectId,
      kind: fromUri.kind,
      title: el.name || el.text || fromUri.objectId,
      filePath: fromUri.filePath,
    };
  }
  return null;
}

function renderObjectPreviewWidget(
  obj: WorkspaceObject,
  filePath?: string,
): { html: string; css: string; width: number; height: number; summaryText: string } {
  const safeTitle = escapeHtml(obj.title);

  if (obj.kind === 'database') {
    const db = obj.data as DatabaseDocumentData;
    const props = (db?.properties ?? []).slice(0, 4);
    const records = (db?.records ?? []).slice(0, 5);
    const headersHtml = props.map((p) => `<th>${escapeHtml(p.name)}</th>`).join('');
    const rowsHtml = records
      .map(
        (rec) =>
          `<tr>${props
            .map(
              (p) =>
                `<td>${escapeHtml(
                  formatCellDisplay(p, resolveEffectiveCellValue(p, rec, db.properties)) || '—',
                )}</td>`,
            )
            .join('')}</tr>`,
      )
      .join('');

    return {
      width: 460,
      height: 250,
      summaryText: `🗄 Database: ${obj.title} (${db?.records?.length ?? 0} rekordów)`,
      html: `<div class="ws-card ws-db">
  <div class="ws-head">
    <span class="ws-badge ws-badge-db">🗄 DATABASE</span>
    <span class="ws-meta">${db?.records?.length ?? 0} rekordów · ${db?.properties?.length ?? 0} pól</span>
  </div>
  <div class="ws-title">${safeTitle}</div>
  <table class="ws-table">
    <thead><tr>${headersHtml}</tr></thead>
    <tbody>${rowsHtml || '<tr><td colspan="4">Brak rekordów</td></tr>'}</tbody>
  </table>
</div>`,
      css: `.ws-card{width:100%;height:100%;box-sizing:border-box;padding:12px;font-family:Inter,system-ui,sans-serif;background:#0f172a;color:#f8fafc;border-radius:12px;border:1.5px solid #10b981;overflow:hidden;display:flex;flex-direction:column;gap:8px;}
.ws-head{display:flex;justify-content:space-between;align-items:center;font-size:10px;}
.ws-badge{padding:2px 7px;border-radius:999px;font-weight:700;letter-spacing:.04em;}
.ws-badge-db{background:rgba(16,185,129,.2);color:#6ee7b7;}
.ws-meta{color:#94a3b8;}
.ws-title{font-size:14px;font-weight:700;color:#fff;}
.ws-table{width:100%;border-collapse:collapse;font-size:11px;}
.ws-table th{text-align:left;color:#6ee7b7;border-bottom:1px solid rgba(255,255,255,.14);padding:4px 6px;font-weight:600;}
.ws-table td{padding:4px 6px;border-bottom:1px solid rgba(255,255,255,.06);color:#cbd5e1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:110px;}`,
    };
  }

  if (obj.kind === 'ide') {
    const ide = obj.data as IdeProjectData;
    const targetPath = filePath || ide?.activeFilePath || Object.keys(ide?.files ?? {})[0] || 'src/App.tsx';
    const file = ide?.files?.[targetPath];
    const snippet = (file?.content ?? '// Pusty plik').split('\n').slice(0, 11).join('\n');
    const lineCount = (file?.content ?? '').split('\n').length;

    return {
      width: 420,
      height: 260,
      summaryText: `💻 ${targetPath} (${obj.title})`,
      html: `<div class="ws-card ws-code">
  <div class="ws-head">
    <span class="ws-badge ws-badge-code">💻 CODE FILE</span>
    <span class="ws-meta">${escapeHtml(targetPath)} · ${lineCount} linii</span>
  </div>
  <div class="ws-title">${safeTitle}</div>
  <pre class="ws-pre">${escapeHtml(snippet)}</pre>
</div>`,
      css: `.ws-card{width:100%;height:100%;box-sizing:border-box;padding:12px;font-family:Inter,system-ui,sans-serif;background:#090b14;color:#f8fafc;border-radius:12px;border:1.5px solid #a855f7;overflow:hidden;display:flex;flex-direction:column;gap:7px;}
.ws-head{display:flex;justify-content:space-between;align-items:center;font-size:10px;}
.ws-badge-code{background:rgba(168,85,247,.22);color:#e9d5ff;padding:2px 7px;border-radius:999px;font-weight:700;}
.ws-meta{color:#c084fc;font-family:monospace;}
.ws-title{font-size:13px;font-weight:700;}
.ws-pre{margin:0;flex:1;background:#03050a;border:1px solid rgba(255,255,255,.1);border-radius:8px;padding:8px;font-family:monospace;font-size:10.5px;line-height:1.45;color:#86efac;overflow:hidden;white-space:pre;}`,
    };
  }

  if (obj.kind === 'note') {
    const note = obj.data as NoteDocumentData;
    const blocks = (note?.blocks ?? []).slice(0, 5);
    const itemsHtml = blocks
      .map((b) => `<div class="ws-line"><strong>[${escapeHtml(b.type)}]</strong> ${escapeHtml(b.content.slice(0, 80))}</div>`)
      .join('');

    return {
      width: 340,
      height: 220,
      summaryText: `📝 Notatka: ${obj.title}`,
      html: `<div class="ws-card ws-note">
  <div class="ws-head">
    <span class="ws-badge ws-badge-note">📝 NOTE</span>
    <span class="ws-meta">${note?.blocks?.length ?? 0} bloków · v${obj.version}</span>
  </div>
  <div class="ws-title">${safeTitle}</div>
  <div class="ws-body">${itemsHtml || '<div class="ws-line">Pusta notatka</div>'}</div>
</div>`,
      css: `.ws-card{width:100%;height:100%;box-sizing:border-box;padding:14px;font-family:Inter,system-ui,sans-serif;background:linear-gradient(155deg,rgba(245,158,11,.16) 0%,rgba(20,18,34,.96) 55%);color:#f8fafc;border-radius:14px;border:1.5px solid rgba(245,158,11,.7);overflow:hidden;display:flex;flex-direction:column;gap:8px;}
.ws-head{display:flex;justify-content:space-between;align-items:center;font-size:10px;}
.ws-badge-note{background:rgba(245,158,11,.24);color:#fde68a;padding:2px 8px;border-radius:999px;font-weight:700;letter-spacing:.03em;}
.ws-meta{color:#cbd5e1;font-weight:600;}
.ws-title{font-size:14px;font-weight:800;color:#fff;letter-spacing:-.01em;}
.ws-body{display:flex;flex-direction:column;gap:5px;font-size:11px;color:#e2e8f0;overflow:hidden;}
.ws-line{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:rgba(255,255,255,.04);padding:3px 6px;border-radius:6px;}`,
    };
  }

  if (obj.kind === 'keep') {
    const keep = obj.data as KeepDocumentData;
    const items = (keep?.items ?? []).filter((i) => !i.archived).slice(0, 4);
    return {
      width: 310,
      height: 200,
      summaryText: `📌 Keep: ${obj.title}`,
      html: `<div class="ws-card ws-keep">
  <div class="ws-head">
    <span class="ws-badge ws-badge-keep">📌 KEEP</span>
    <span class="ws-meta">${items.length} aktywnych</span>
  </div>
  <div class="ws-title">${safeTitle}</div>
  <div class="ws-body">${items.map((i) => `<div class="ws-line">${i.pinned ? '★ ' : '• '}${escapeHtml(i.title || i.body.slice(0, 50))}</div>`).join('')}</div>
</div>`,
      css: `.ws-card{width:100%;height:100%;box-sizing:border-box;padding:14px;font-family:Inter,system-ui,sans-serif;background:linear-gradient(155deg,rgba(244,63,94,.18) 0%,rgba(22,16,28,.96) 58%);color:#f8fafc;border-radius:14px;border:1.5px solid rgba(244,63,94,.7);overflow:hidden;display:flex;flex-direction:column;gap:8px;}
.ws-head{display:flex;justify-content:space-between;align-items:center;font-size:10px;}
.ws-badge-keep{background:rgba(244,63,94,.24);color:#fda4af;padding:2px 8px;border-radius:999px;font-weight:700;letter-spacing:.03em;}
.ws-meta{color:#cbd5e1;font-weight:600;}
.ws-title{font-size:14px;font-weight:800;color:#fff;}
.ws-body{display:flex;flex-direction:column;gap:5px;font-size:11px;color:#ffe4e6;}
.ws-line{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:rgba(255,255,255,.04);padding:3px 6px;border-radius:6px;}`,
    };
  }

  const proj = obj.data as ProjectDocumentData;
  return {
    width: 460,
    height: 320,
    summaryText: proj?.goal
      ? `🗂 Projekt: ${obj.title}\n${proj.goal.slice(0, 80)}`
      : `🗂 Projekt: ${obj.title}`,
    html: '',
    css: '',
  };
}

/**
 * Builds a linked Canvas element representing a Workspace Note, Database, Real IDE File, Keep, or Project.
 */
export function buildWorkspaceLinkElement(
  obj: WorkspaceObject,
  options: { x: number; y: number; filePath?: string; frameId?: string | null },
): BaseElement {
  const targetFilePath =
    obj.kind === 'ide'
      ? options.filePath ||
        (obj.data as IdeProjectData)?.activeFilePath ||
        Object.keys((obj.data as IdeProjectData)?.files ?? {})[0] ||
        'src/App.tsx'
      : undefined;

  const linkUri = buildWorkspaceUri(obj.kind, obj.id, targetFilePath);
  const wsMeta: WorkspaceLinkMetadata = {
    objectId: obj.id,
    kind: obj.kind,
    title: obj.title,
    filePath: targetFilePath,
    projectId: obj.projectId,
    lastSyncedVersion: obj.version,
  };

  if (obj.kind === 'project') {
    const proj = obj.data as ProjectDocumentData;
    return createElement({
      type: 'frame',
      x: options.x,
      y: options.y,
      width: 520,
      height: 360,
      name: `🗂 ${obj.title}`,
      text: `🗂 ${obj.title}${proj?.goal ? ` — ${proj.goal.slice(0, 60)}` : ''}`,
      strokeColor: '#8b5cf6',
      backgroundColor: 'rgba(139, 92, 246, 0.05)',
      link: linkUri,
      customData: {
        workspaceLink: wsMeta,
      },
    });
  }

  const rendered = renderObjectPreviewWidget(obj, targetFilePath);
  return createElement({
    type: 'rectangle',
    x: options.x,
    y: options.y,
    width: rendered.width,
    height: rendered.height,
    strokeColor: obj.kind === 'database' ? '#10b981' : obj.kind === 'ide' ? '#a855f7' : '#f59e0b',
    backgroundColor: '#0f172a',
    cornerRadius: 12,
    roundness: true,
    frameId: options.frameId ?? null,
    text: rendered.summaryText,
    link: linkUri,
    customData: {
      workspaceLink: wsMeta,
      frontendCode: {
        enabled: true,
        html: rendered.html,
        css: rendered.css,
      },
    },
  });
}

/**
 * Refreshes an existing Canvas element's live preview and metadata from a fresh WorkspaceObject.
 */
export function refreshWorkspaceElementFromObject(
  el: BaseElement,
  obj: WorkspaceObject,
): BaseElement {
  const existingLink = getElementWorkspaceLink(el);
  const filePath = existingLink?.filePath;
  const linkUri = buildWorkspaceUri(obj.kind, obj.id, filePath);
  const wsMeta: WorkspaceLinkMetadata = {
    objectId: obj.id,
    kind: obj.kind,
    title: obj.title,
    filePath,
    projectId: obj.projectId,
    lastSyncedVersion: obj.version,
  };

  if (obj.kind === 'project') {
    const proj = obj.data as ProjectDocumentData;
    return bumpElementVersion({
      ...el,
      name: `🗂 ${obj.title}`,
      text: `🗂 ${obj.title}${proj?.goal ? ` — ${proj.goal.slice(0, 60)}` : ''}`,
      link: linkUri,
      customData: {
        ...(el.customData ?? {}),
        workspaceLink: wsMeta,
      },
    });
  }

  const rendered = renderObjectPreviewWidget(obj, filePath);
  return bumpElementVersion({
    ...el,
    text: rendered.summaryText,
    link: linkUri,
    customData: {
      ...(el.customData ?? {}),
      workspaceLink: wsMeta,
      frontendCode: {
        enabled: true,
        html: rendered.html,
        css: rendered.css,
      },
    },
  });
}

/**
 * Places a new Note (either a linked Workspace Note or a sticky note) cleanly inside/under a Project element,
 * expanding the Project frame if needed.
 */
export function buildProjectChildElements(options: {
  projectElement: BaseElement;
  allElements: BaseElement[];
  kind: 'note' | 'text';
  text: string;
  linkedNoteObj?: WorkspaceObject;
}): { updatedProject?: BaseElement; createdElement: BaseElement } {
  const { projectElement, allElements, kind, text, linkedNoteObj } = options;
  const projectMeta = getElementWorkspaceLink(projectElement);

  const existingChildren = allElements.filter(
    (e) =>
      !e.isDeleted &&
      e.id !== projectElement.id &&
      (e.frameId === projectElement.id ||
        (e.customData as { parentProjectElementId?: string } | undefined)?.parentProjectElementId ===
          projectElement.id),
  );

  const col = existingChildren.length % 2;
  const row = Math.floor(existingChildren.length / 2);
  const childW = kind === 'text' ? 220 : 230;
  const childH = kind === 'text' ? 56 : 140;
  const x = projectElement.x + 20 + col * (childW + 18);
  const y = projectElement.y + 48 + row * (childH + 18);

  const childEl = linkedNoteObj
    ? buildWorkspaceLinkElement(linkedNoteObj, {
        x,
        y,
        frameId: projectElement.type === 'frame' ? projectElement.id : null,
      })
    : createElement({
        type: kind === 'text' ? 'text' : 'note',
        x,
        y,
        width: childW,
        height: childH,
        frameId: projectElement.type === 'frame' ? projectElement.id : null,
        backgroundColor: kind === 'text' ? 'transparent' : '#fef08a',
        strokeColor: kind === 'text' ? '#e2e8f0' : '#ca8a04',
        text: text.trim() || (kind === 'text' ? 'Nowy opis projektu' : '💡 POMYSŁ: Nowa notatka projektu'),
        customData: {
          parentProjectElementId: projectElement.id,
          parentProjectObjectId: projectMeta?.objectId ?? null,
        },
      });

  if (!childEl.customData) childEl.customData = {};
  (childEl.customData as Record<string, unknown>).parentProjectElementId = projectElement.id;
  if (projectMeta?.objectId) {
    (childEl.customData as Record<string, unknown>).parentProjectObjectId = projectMeta.objectId;
  }

  let updatedProject: BaseElement | undefined;
  if (projectElement.type === 'frame') {
    const neededW = Math.max(projectElement.width, x + childEl.width + 24 - projectElement.x);
    const neededH = Math.max(projectElement.height, y + childEl.height + 24 - projectElement.y);
    if (neededW > projectElement.width || neededH > projectElement.height) {
      updatedProject = bumpElementVersion({
        ...projectElement,
        width: neededW,
        height: neededH,
      });
    }
  }

  return { updatedProject, createdElement: childEl };
}
