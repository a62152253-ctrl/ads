import type { CanvasDocument } from '../../services/canvasService';
import type {
  DatabaseDocumentData,
  IdeProjectData,
  KeepDocumentData,
  NoteDocumentData,
  ProjectDocumentData,
  WorkspaceObject,
} from '../objects/WorkspaceObjects';
import { redactSensitiveTextForAi } from '../permissions/AiPrivacyGuard';
import { extractCanvasTextSummary } from '../../canvas/ai/puterAiClient';

export interface WorkspaceContextPacketItem {
  id: string;
  kind: WorkspaceObject['kind'];
  title: string;
  excerpt: string;
}

export interface WorkspaceContextPacket {
  items: WorkspaceContextPacketItem[];
  promptText: string;
  redactedSecretsCount: number;
}

function summarizeNoteData(data: NoteDocumentData): string {
  const blocks = Array.isArray(data?.blocks) ? data.blocks : [];
  const lines: string[] = [];
  for (const b of blocks.slice(0, 30)) {
    if (b.type === 'divider') continue;
    if (b.type === 'todo_list' && Array.isArray(b.data?.items)) {
      const items = (b.data.items as Array<{ text?: string; done?: boolean }>)
        .slice(0, 8)
        .map((it) => `${it.done ? '[x]' : '[ ]'} ${it.text ?? ''}`)
        .join('; ');
      lines.push(`- Checklist: ${items}`);
      continue;
    }
    if (b.type === 'decision_adr') {
      lines.push(`- ADR (${b.config?.adrStatus ?? 'proposed'}): ${b.content}`);
      continue;
    }
    if (b.type === 'metric_kpi') {
      lines.push(`- KPI ${b.content}: ${String(b.data?.value ?? '')} ${b.config?.metricUnit ?? ''}`);
      continue;
    }
    if (b.content?.trim()) {
      lines.push(`- [${b.type}] ${b.content.trim().slice(0, 260)}`);
    }
  }
  return lines.join('\n') || '(Pusta notatka)';
}

function summarizeDatabaseData(data: DatabaseDocumentData): string {
  const props = Array.isArray(data?.properties) ? data.properties : [];
  const records = Array.isArray(data?.records) ? data.records : [];
  const titleProp = props.find((p) => p.type === 'title') ?? props[0];
  const schemaLine = `Pola (${props.length}): ${props.map((p) => `${p.name}:${p.type}`).join(', ')}`;
  const rowLines = records.slice(0, 15).map((r, idx) => {
    const label = titleProp ? String(r.values[titleProp.id] ?? `Rekord #${idx + 1}`) : `Rekord #${idx + 1}`;
    const rest = props
      .filter((p) => p.id !== titleProp?.id)
      .slice(0, 5)
      .map((p) => `${p.name}=${JSON.stringify(r.values[p.id] ?? '')}`)
      .join(', ');
    return `  * ${label}${rest ? ` (${rest})` : ''}`;
  });
  return `${schemaLine}\nRekordy (${records.length}):\n${rowLines.join('\n') || '  (brak rekordów)'}`;
}

function summarizeIdeData(data: IdeProjectData): string {
  const files = Object.values(data?.files ?? {});
  const paths = files.map((f) => `${f.path} (${f.language}, ${f.content.split('\n').length} linii)`);
  const active = data?.files?.[data.activeFilePath];
  const preview = active ? active.content.slice(0, 700) : '';
  return `Pliki (${files.length}): ${paths.join(', ')}\nAktywny (${data?.activeFilePath ?? '-'}):\n${preview}`;
}

function summarizeKeepData(data: KeepDocumentData): string {
  const items = (data?.items ?? []).filter((i) => !i.archived);
  return items
    .slice(0, 12)
    .map((it) => `- ${it.pinned ? '★ ' : ''}${it.title || 'Keep'}: ${it.body.slice(0, 180)}`)
    .join('\n') || '(Brak aktywnych kart Keep)';
}

function summarizeProjectData(data: ProjectDocumentData): string {
  const done = (data?.checklist ?? []).filter((c) => c.done).length;
  const total = (data?.checklist ?? []).length;
  return `Status: ${data?.status ?? 'active'} | Cel: ${data?.goal ?? '-'} | Zadania: ${done}/${total}`;
}

/**
 * Resolves attached Workspace objects (Notes, Databases, Canvases, IDE, Keep, Projects)
 * into a concise, privacy-redacted Plan / Context packet for AI features.
 */
export function buildWorkspaceContextPacket(options: {
  sourceObjects: WorkspaceObject[];
  canvases?: CanvasDocument[];
  maxChars?: number;
}): WorkspaceContextPacket {
  const maxChars = options.maxChars ?? 9000;
  const canvasById = new Map<string, CanvasDocument>(
    (options.canvases ?? []).map((c) => [c.id, c]),
  );

  const items: WorkspaceContextPacketItem[] = [];
  let totalRedacted = 0;
  const sections: string[] = [];

  for (const obj of options.sourceObjects) {
    let rawExcerpt = '';
    if (obj.kind === 'note') {
      rawExcerpt = summarizeNoteData(obj.data as NoteDocumentData);
    } else if (obj.kind === 'database') {
      rawExcerpt = summarizeDatabaseData(obj.data as DatabaseDocumentData);
    } else if (obj.kind === 'ide') {
      rawExcerpt = summarizeIdeData(obj.data as IdeProjectData);
    } else if (obj.kind === 'keep') {
      rawExcerpt = summarizeKeepData(obj.data as KeepDocumentData);
    } else if (obj.kind === 'project') {
      rawExcerpt = summarizeProjectData(obj.data as ProjectDocumentData);
    } else if (obj.kind === 'canvas') {
      const cid = obj.legacyCanvasId || obj.linkedCanvasId || obj.id.replace(/^canvas_/, '');
      const doc = canvasById.get(cid);
      rawExcerpt = doc
        ? extractCanvasTextSummary(doc.elements, [])
        : `${obj.title} (${obj.stats?.elementCount ?? 0} elementów Canvas)`;
    }

    const red = redactSensitiveTextForAi(rawExcerpt);
    totalRedacted += red.redactedCount;
    const excerpt = red.sanitized.slice(0, 2200);
    items.push({
      id: obj.id,
      kind: obj.kind,
      title: obj.title,
      excerpt,
    });
    sections.push(`### [ŹRÓDŁO PLANU · ${obj.kind.toUpperCase()}] ${obj.title}\n${excerpt}`);
  }

  let promptText = sections.join('\n\n');
  if (promptText.length > maxChars) {
    promptText = `${promptText.slice(0, maxChars)}\n... [skrócono kontekst do limitu ${maxChars} znaków]`;
  }

  return {
    items,
    promptText,
    redactedSecretsCount: totalRedacted,
  };
}
