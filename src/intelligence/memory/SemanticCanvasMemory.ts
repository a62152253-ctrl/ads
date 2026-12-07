import type { BaseElement } from '../../canvas/core/types';
import { getSmartBlockPayload } from '../../canvas/smart/types';

export type SemanticRole =
  | 'service'
  | 'database'
  | 'gateway'
  | 'queue'
  | 'ui_component'
  | 'actor'
  | 'note'
  | 'container'
  | 'connector'
  | 'illustration_part'
  | 'unknown';

export interface SemanticMemoryEntry {
  elementId: string;
  label: string;
  semanticRole: SemanticRole;
  domainEntity: string;
  purpose: string;
  tags: string[];
  dependsOnIds: string[];
  dependentsIds: string[];
  containerFrameId?: string;
  containerLabel?: string;
  lastIntentPrompt?: string;
  confidence: number;
  updatedAt: number;
}

export interface IntentHistoryRecord {
  timestamp: number;
  prompt: string;
  modifiedIds: string[];
  summary: string;
}

function inferRoleFromElement(el: BaseElement): {
  role: SemanticRole;
  domainEntity: string;
  purpose: string;
  tags: string[];
} {
  const smart = getSmartBlockPayload(el);
  const label = String(smart?.props?.title ?? el.text ?? el.name ?? el.id).trim();
  const hay = `${smart?.shapeId ?? ''} ${label} ${el.type}`.toLowerCase();

  if (el.type === 'frame') {
    return {
      role: 'container',
      domainEntity: label || 'Frame',
      purpose: `Sekcja lub granica kontekstowa "${label || el.id}"`,
      tags: ['frame', 'container'],
    };
  }
  if (el.type === 'arrow' || el.type === 'line') {
    return {
      role: 'connector',
      domainEntity: label || 'Relacja',
      purpose: label ? `Przepływ / zależność: ${label}` : 'Połączenie między elementami',
      tags: ['edge', 'relation'],
    };
  }
  if (el.type === 'note') {
    return {
      role: 'note',
      domainEntity: label.slice(0, 48),
      purpose: `Notatka / wymaganie: ${label.slice(0, 90)}`,
      tags: ['note', 'annotation'],
    };
  }
  if (/erd\.|db|postgres|mysql|mongo|redis|sql|table|database|baza/.test(hay)) {
    return {
      role: 'database',
      domainEntity: label || 'Database',
      purpose: `Magazyn danych / schemat tabeli (${smart?.shapeId ?? label})`,
      tags: ['database', 'storage', 'schema'],
    };
  }
  if (/gateway|ingress|lb|cdn|proxy|waf|router/.test(hay)) {
    return {
      role: 'gateway',
      domainEntity: label || 'Gateway',
      purpose: `Punkt wejścia / brama API (${label})`,
      tags: ['gateway', 'network', 'api'],
    };
  }
  if (/kafka|rabbit|sqs|queue|broker|pubsub|event/.test(hay)) {
    return {
      role: 'queue',
      domainEntity: label || 'Queue',
      purpose: `Kolejka asynchroniczna / magistrala zdarzeń (${label})`,
      tags: ['async', 'messaging'],
    };
  }
  if (/ui\.|widget|card|form|button|modal|screen|dashboard|chart|table_ui/.test(hay)) {
    return {
      role: 'ui_component',
      domainEntity: label || 'UI Component',
      purpose: `Komponent interfejsu użytkownika (${smart?.shapeId ?? label})`,
      tags: ['ui', 'frontend'],
    };
  }
  if (/actor|user|client|customer|admin|użytkownik/.test(hay)) {
    return {
      role: 'actor',
      domainEntity: label || 'Actor',
      purpose: `Aktor / rola systemowa (${label})`,
      tags: ['actor', 'persona'],
    };
  }
  if (el.customData && (el.customData as Record<string, unknown>).svgCompiled) {
    return {
      role: 'illustration_part',
      domainEntity: label || 'SVG Part',
      purpose: `Warstwa ilustracji wektorowej`,
      tags: ['illustration', 'svg'],
    };
  }
  if (/service|worker|auth|api|server|engine|lambda|node/.test(hay) || smart) {
    return {
      role: 'service',
      domainEntity: label || smart?.shapeId || 'Service',
      purpose: `Usługa lub moduł logiczny "${label || smart?.shapeId}"`,
      tags: smart?.shapeId ? [smart.shapeId.split('.')[0], 'service'] : ['service'],
    };
  }

  return {
    role: 'unknown',
    domainEntity: label || el.type,
    purpose: `Element "${label || el.type}"`,
    tags: [el.type],
  };
}

export class SemanticCanvasMemory {
  private entries = new Map<string, SemanticMemoryEntry>();
  private intentHistory: IntentHistoryRecord[] = [];
  private projectThemeContext = '';

  setProjectContext(summary: string): void {
    this.projectThemeContext = summary.trim();
  }

  getProjectContext(): string {
    return this.projectThemeContext;
  }

  syncFromScene(elements: BaseElement[], activePrompt?: string): void {
    const active = elements.filter((e) => !e.isDeleted);
    const byId = new Map<string, BaseElement>(active.map((e) => [e.id, e]));
    const activeSet = new Set<string>(byId.keys());

    // Remove deleted elements
    for (const id of Array.from(this.entries.keys())) {
      if (!activeSet.has(id)) {
        this.entries.delete(id);
      }
    }

    const outgoing = new Map<string, Set<string>>();
    const incoming = new Map<string, Set<string>>();

    for (const el of active) {
      if (el.type === 'arrow' || el.type === 'line') {
        const from = el.startBinding?.elementId;
        const to = el.endBinding?.elementId;
        if (from && to && byId.has(from) && byId.has(to)) {
          if (!outgoing.has(from)) outgoing.set(from, new Set());
          if (!incoming.has(to)) incoming.set(to, new Set());
          outgoing.get(from)!.add(to);
          incoming.get(to)!.add(from);
        }
      }
    }

    const now = Date.now();
    for (const el of active) {
      const existing = this.entries.get(el.id);
      const inferred = inferRoleFromElement(el);
      const frame = el.frameId ? byId.get(el.frameId) : undefined;
      const frameLabel = frame ? String(frame.name ?? frame.text ?? frame.id) : undefined;
      const smart = getSmartBlockPayload(el);
      const label = String(smart?.props?.title ?? el.text ?? el.name ?? el.id).trim();

      this.entries.set(el.id, {
        elementId: el.id,
        label: label || el.type,
        semanticRole:
          existing && existing.confidence >= 0.95 ? existing.semanticRole : inferred.role,
        domainEntity: existing?.domainEntity || inferred.domainEntity,
        purpose:
          existing && existing.confidence >= 0.95 ? existing.purpose : inferred.purpose,
        tags: Array.from(new Set([...(existing?.tags ?? []), ...inferred.tags])),
        dependsOnIds: Array.from(outgoing.get(el.id) ?? []),
        dependentsIds: Array.from(incoming.get(el.id) ?? []),
        containerFrameId: el.frameId ?? undefined,
        containerLabel: frameLabel,
        lastIntentPrompt: existing?.lastIntentPrompt ?? activePrompt,
        confidence: existing?.confidence ?? (inferred.role === 'unknown' ? 0.5 : 0.82),
        updatedAt: now,
      });
    }
  }

  annotateElement(
    elementId: string,
    patch: Partial<
      Pick<SemanticMemoryEntry, 'semanticRole' | 'domainEntity' | 'purpose' | 'tags'>
    >,
  ): void {
    const cur = this.entries.get(elementId);
    if (!cur) {
      this.entries.set(elementId, {
        elementId,
        label: patch.domainEntity ?? elementId,
        semanticRole: patch.semanticRole ?? 'unknown',
        domainEntity: patch.domainEntity ?? elementId,
        purpose: patch.purpose ?? '',
        tags: patch.tags ?? [],
        dependsOnIds: [],
        dependentsIds: [],
        confidence: 1,
        updatedAt: Date.now(),
      });
      return;
    }

    this.entries.set(elementId, {
      ...cur,
      ...patch,
      tags: patch.tags ? Array.from(new Set([...cur.tags, ...patch.tags])) : cur.tags,
      confidence: 1,
      updatedAt: Date.now(),
    });
  }

  recordIntentChange(prompt: string, modifiedIds: string[], summary: string): void {
    const now = Date.now();
    this.intentHistory.push({
      timestamp: now,
      prompt: prompt.trim(),
      modifiedIds: [...modifiedIds],
      summary,
    });
    if (this.intentHistory.length > 40) {
      this.intentHistory.shift();
    }
    for (const id of modifiedIds) {
      const entry = this.entries.get(id);
      if (entry) {
        entry.lastIntentPrompt = prompt.trim();
        entry.updatedAt = now;
      }
    }
  }

  getEntry(elementId: string): SemanticMemoryEntry | undefined {
    return this.entries.get(elementId);
  }

  getAllEntries(): SemanticMemoryEntry[] {
    return Array.from(this.entries.values());
  }

  getRecentIntents(limit = 5): IntentHistoryRecord[] {
    return this.intentHistory.slice(-limit);
  }

  queryRelevantMemory(prompt: string, selectedIds: string[] = []): SemanticMemoryEntry[] {
    const selectedSet = new Set(selectedIds);
    const tokens = prompt
      .toLowerCase()
      .split(/[^a-z0-9ąćęłńóśźż_]+/i)
      .filter((w) => w.length >= 3);

    const scored = Array.from(this.entries.values()).map((entry) => {
      let score = selectedSet.has(entry.elementId) ? 50 : 0;
      const hay = `${entry.label} ${entry.domainEntity} ${entry.purpose} ${entry.semanticRole} ${entry.tags.join(' ')} ${entry.containerLabel ?? ''}`.toLowerCase();
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 10;
      }
      if (entry.dependsOnIds.length > 0 || entry.dependentsIds.length > 0) {
        score += 3;
      }
      return { entry, score };
    });

    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, 24)
      .map((s) => s.entry);
  }

  buildPromptMemoryContext(prompt: string, selectedIds: string[] = []): string {
    const relevant = this.queryRelevantMemory(prompt, selectedIds);
    const lines: string[] = [];
    if (this.projectThemeContext) {
      lines.push(`Kontekst projektu: ${this.projectThemeContext}`);
    }
    if (relevant.length > 0) {
      lines.push('Pamięć semantyczna elementów (rola, cel, zależności):');
      for (const e of relevant.slice(0, 14)) {
        const deps = e.dependsOnIds.length > 0 ? ` -> [${e.dependsOnIds.join(', ')}]` : '';
        const ctx = e.containerLabel ? ` w sekcji "${e.containerLabel}"` : '';
        lines.push(`- ${e.elementId} (${e.semanticRole}): "${e.label}" — ${e.purpose}${ctx}${deps}`);
      }
    }
    const recent = this.getRecentIntents(3);
    if (recent.length > 0) {
      lines.push('Ostatnie intencje użytkownika:');
      for (const r of recent) {
        lines.push(`- "${r.prompt.slice(0, 90)}" => ${r.summary}`);
      }
    }
    return lines.join('\n');
  }
}
