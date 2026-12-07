import type {
  WorkspaceObject,
  WorkspaceObjectData,
  WorkspaceObjectKind,
  WorkspaceObjectSummary,
  WorkspaceObjectVersion,
  WorkspaceRelation,
  WorkspaceRelationType,
} from '../core/objects/WorkspaceObjects';
import { makeLocalId } from '../core/objects/WorkspaceObjects';
import { requestJson, tokenStorage } from './authService';
import { canvasService, type CanvasSummary } from './canvasService';
import { isLocalBoardId, localBoardsService } from './localBoardsService';

const LOCAL_OBJECTS_KEY = 'excalistudio_workspace_objects_v1';
const LOCAL_VERSIONS_KEY = 'excalistudio_workspace_versions_v1';
const LOCAL_RELATIONS_KEY = 'excalistudio_workspace_relations_v1';

function getAuthHeaders(): HeadersInit {
  const token = tokenStorage.getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function readLocalObjects(): WorkspaceObject[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_OBJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as WorkspaceObject[]) : [];
  } catch {
    return [];
  }
}

function writeLocalObjects(items: WorkspaceObject[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCAL_OBJECTS_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota restrictions
  }
}

function readLocalVersions(): WorkspaceObjectVersion[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_VERSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as WorkspaceObjectVersion[]) : [];
  } catch {
    return [];
  }
}

function writeLocalVersions(items: WorkspaceObjectVersion[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCAL_VERSIONS_KEY, JSON.stringify(items.slice(0, 200)));
  } catch {
    // Ignore storage quota restrictions
  }
}

function readLocalRelations(): WorkspaceRelation[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_RELATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as WorkspaceRelation[]) : [];
  } catch {
    return [];
  }
}

function writeLocalRelations(items: WorkspaceRelation[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCAL_RELATIONS_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota restrictions
  }
}

function computeStats(kind: WorkspaceObjectKind, data: Record<string, unknown>): WorkspaceObjectSummary['stats'] {
  if (kind === 'note' && Array.isArray(data.blocks)) {
    return { blockCount: data.blocks.length };
  }
  if (kind === 'database') {
    return {
      propertyCount: Array.isArray(data.properties) ? data.properties.length : 0,
      recordCount: Array.isArray(data.records) ? data.records.length : 0,
    };
  }
  if (kind === 'ide') {
    const files = data.files && typeof data.files === 'object' ? Object.keys(data.files as object).length : 0;
    const planCount = Array.isArray(data.attachedPlanIds) ? data.attachedPlanIds.length : 0;
    return { fileCount: files, planCount };
  }
  if (kind === 'keep') {
    return { itemCount: Array.isArray(data.items) ? data.items.length : 0 };
  }
  if (kind === 'canvas') {
    return { elementCount: typeof data.elementCount === 'number' ? data.elementCount : 0 };
  }
  return {};
}

export function canvasSummaryToWorkspaceSummary(c: CanvasSummary): WorkspaceObjectSummary {
  return {
    id: `canvas_${c.id}`,
    projectId: null,
    kind: 'canvas',
    title: c.title,
    description: `${c.elementCount} elementów · ${c.boardTheme === 'dark' ? 'Ciemna' : 'Jasna'} tablica`,
    icon: '🎨',
    color: c.boardTheme === 'dark' ? '#312e81' : '#4f46e5',
    tags: ['canvas'],
    linkedCanvasId: c.id,
    legacyCanvasId: c.id,
    isPinned: Boolean(c.isPinned),
    isArchived: false,
    version: 1,
    stats: { elementCount: c.elementCount },
    previewElements: c.previewElements,
    boardTheme: c.boardTheme,
    updatedAt: c.updatedAt,
    createdAt: c.createdAt,
  };
}

export interface CreateWorkspaceObjectInput {
  id?: string;
  projectId?: string | null;
  kind: WorkspaceObjectKind;
  title: string;
  description?: string;
  icon?: string;
  color?: string;
  tags?: string[];
  data: WorkspaceObjectData;
  linkedCanvasId?: string | null;
  isPinned?: boolean;
}

export interface UpdateWorkspaceObjectInput {
  projectId?: string | null;
  title?: string;
  description?: string;
  icon?: string;
  color?: string;
  tags?: string[];
  data?: WorkspaceObjectData;
  linkedCanvasId?: string | null;
  isPinned?: boolean;
  isArchived?: boolean;
  saveVersion?: boolean;
  versionSummary?: string;
}

export const workspaceService = {
  async listObjects(options: {
    isGuest: boolean;
    kind?: WorkspaceObjectKind;
    projectId?: string;
    includeData?: boolean;
    signal?: AbortSignal;
  }): Promise<WorkspaceObjectSummary[]> {
    if (options.isGuest) {
      const local = readLocalObjects().filter((o) => {
        if (o.isArchived) return false;
        if (options.kind && o.kind !== options.kind) return false;
        if (options.projectId && o.projectId !== options.projectId) return false;
        return true;
      });
      return local.sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
    }

    const params = new URLSearchParams();
    if (options.kind) params.set('kind', options.kind);
    if (options.projectId) params.set('projectId', options.projectId);
    if (options.includeData) params.set('includeData', '1');
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await requestJson<{ objects: WorkspaceObjectSummary[] }>(`/workspace/objects${qs}`, {
      method: 'GET',
      headers: getAuthHeaders(),
      signal: options.signal,
    });
    return res.objects;
  },

  async listUnifiedDocuments(options: {
    isGuest: boolean;
    canvases?: CanvasSummary[];
    signal?: AbortSignal;
  }): Promise<{ objects: WorkspaceObjectSummary[]; canvases: CanvasSummary[] }> {
    const [wsObjects, canvases] = await Promise.all([
      this.listObjects({ isGuest: options.isGuest, includeData: false, signal: options.signal }),
      options.canvases
        ? Promise.resolve(options.canvases)
        : options.isGuest
          ? Promise.resolve(localBoardsService.listBoards())
          : canvasService.listCanvases(options.signal),
    ]);
    const canvasItems = canvases.map(canvasSummaryToWorkspaceSummary);
    const merged = [...wsObjects, ...canvasItems].sort((a, b) => {
      if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
    return { objects: merged, canvases };
  },

  async getObject(id: string, isGuest: boolean): Promise<WorkspaceObject> {
    if (isGuest || id.startsWith('local_wo_')) {
      const found = readLocalObjects().find((o) => o.id === id);
      if (!found) throw new Error('Nie znaleziono lokalnego dokumentu workspace.');
      return found;
    }
    return requestJson<WorkspaceObject>(`/workspace/objects/${encodeURIComponent(id)}`, {
      method: 'GET',
      headers: getAuthHeaders(),
    });
  },

  async createObject(input: CreateWorkspaceObjectInput, isGuest: boolean): Promise<WorkspaceObject> {
    if (isGuest) {
      const now = new Date().toISOString();
      const id = input.id || `local_wo_${input.kind}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const dataObj = (input.data ?? {}) as Record<string, unknown>;
      const created: WorkspaceObject = {
        id,
        projectId: input.projectId ?? null,
        kind: input.kind,
        title: input.title.trim() || 'Bez tytułu',
        description: input.description ?? '',
        icon: input.icon ?? '',
        color: input.color ?? '',
        tags: input.tags ?? [],
        linkedCanvasId: input.linkedCanvasId ?? null,
        isPinned: Boolean(input.isPinned),
        isArchived: false,
        version: 1,
        stats: computeStats(input.kind, dataObj),
        data: input.data,
        createdAt: now,
        updatedAt: now,
      };
      const all = readLocalObjects();
      all.unshift(created);
      writeLocalObjects(all);

      const versions = readLocalVersions();
      versions.unshift({
        id: makeLocalId('wov'),
        objectId: id,
        version: 1,
        title: created.title,
        summary: 'Utworzenie dokumentu',
        data: created.data,
        createdAt: now,
      });
      writeLocalVersions(versions);
      return created;
    }

    return requestJson<WorkspaceObject>('/workspace/objects', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(input),
    });
  },

  async updateObject(
    id: string,
    patch: UpdateWorkspaceObjectInput,
    isGuest: boolean,
  ): Promise<WorkspaceObject> {
    if (isGuest || id.startsWith('local_wo_')) {
      const all = readLocalObjects();
      const idx = all.findIndex((o) => o.id === id);
      if (idx < 0) throw new Error('Nie znaleziono dokumentu do zapisania.');
      const prev = all[idx];
      const now = new Date().toISOString();
      const nextData = patch.data ?? prev.data;
      const dataChanged = patch.data !== undefined && JSON.stringify(patch.data) !== JSON.stringify(prev.data);
      const nextVersion = patch.saveVersion || dataChanged ? prev.version + 1 : prev.version;
      const next: WorkspaceObject = {
        ...prev,
        projectId: patch.projectId !== undefined ? patch.projectId : prev.projectId,
        title: patch.title !== undefined ? patch.title.trim() || prev.title : prev.title,
        description: patch.description !== undefined ? patch.description : prev.description,
        icon: patch.icon !== undefined ? patch.icon : prev.icon,
        color: patch.color !== undefined ? patch.color : prev.color,
        tags: patch.tags !== undefined ? patch.tags : prev.tags,
        data: nextData,
        linkedCanvasId: patch.linkedCanvasId !== undefined ? patch.linkedCanvasId : prev.linkedCanvasId,
        isPinned: patch.isPinned !== undefined ? patch.isPinned : prev.isPinned,
        isArchived: patch.isArchived !== undefined ? patch.isArchived : prev.isArchived,
        version: nextVersion,
        stats: computeStats(prev.kind, nextData as Record<string, unknown>),
        updatedAt: now,
      };
      all[idx] = next;
      writeLocalObjects(all);

      if (patch.saveVersion || dataChanged) {
        const versions = readLocalVersions();
        versions.unshift({
          id: makeLocalId('wov'),
          objectId: id,
          version: nextVersion,
          title: next.title,
          summary: patch.versionSummary || `Zapis wersji v${nextVersion}`,
          data: nextData,
          createdAt: now,
        });
        writeLocalVersions(versions);
      }
      return next;
    }

    return requestJson<WorkspaceObject>(`/workspace/objects/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(patch),
    });
  },

  async duplicateObject(id: string, isGuest: boolean): Promise<WorkspaceObject> {
    if (isGuest || id.startsWith('local_wo_')) {
      const src = await this.getObject(id, true);
      return this.createObject(
        {
          projectId: src.projectId,
          kind: src.kind,
          title: `${src.title} (Kopia)`.slice(0, 120),
          description: src.description,
          icon: src.icon,
          color: src.color,
          tags: [...src.tags],
          data: JSON.parse(JSON.stringify(src.data)) as WorkspaceObjectData,
        },
        true,
      );
    }

    return requestJson<WorkspaceObject>(`/workspace/objects/${encodeURIComponent(id)}/duplicate`, {
      method: 'POST',
      headers: getAuthHeaders(),
    });
  },

  async deleteObject(id: string, isGuest: boolean): Promise<void> {
    if (isGuest || id.startsWith('local_wo_')) {
      const next = readLocalObjects().filter((o) => o.id !== id);
      writeLocalObjects(next);
      writeLocalRelations(readLocalRelations().filter((r) => r.sourceId !== id && r.targetId !== id));
      return;
    }
    await requestJson<void>(`/workspace/objects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
  },

  async listVersions(objectId: string, isGuest: boolean): Promise<WorkspaceObjectVersion[]> {
    if (isGuest || objectId.startsWith('local_wo_')) {
      return readLocalVersions().filter((v) => v.objectId === objectId);
    }
    const res = await requestJson<{ versions: WorkspaceObjectVersion[] }>(
      `/workspace/objects/${encodeURIComponent(objectId)}/versions`,
      { method: 'GET', headers: getAuthHeaders() },
    );
    return res.versions;
  },

  async restoreVersion(
    objectId: string,
    versionId: string,
    isGuest: boolean,
  ): Promise<WorkspaceObject> {
    if (isGuest || objectId.startsWith('local_wo_')) {
      const ver = readLocalVersions().find((v) => v.id === versionId && v.objectId === objectId);
      if (!ver) throw new Error('Nie znaleziono wskazanej wersji.');
      return this.updateObject(
        objectId,
        {
          title: ver.title,
          data: JSON.parse(JSON.stringify(ver.data)) as WorkspaceObjectData,
          saveVersion: true,
          versionSummary: `Przywrócono wersję v${ver.version}`,
        },
        true,
      );
    }
    return requestJson<WorkspaceObject>(
      `/workspace/objects/${encodeURIComponent(objectId)}/restore/${encodeURIComponent(versionId)}`,
      { method: 'POST', headers: getAuthHeaders() },
    );
  },

  async listRelations(isGuest: boolean, objectId?: string): Promise<WorkspaceRelation[]> {
    if (isGuest) {
      const all = readLocalRelations();
      return objectId ? all.filter((r) => r.sourceId === objectId || r.targetId === objectId) : all;
    }
    const qs = objectId ? `?objectId=${encodeURIComponent(objectId)}` : '';
    const res = await requestJson<{ relations: WorkspaceRelation[] }>(`/workspace/relations${qs}`, {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    return res.relations;
  },

  async createRelation(
    input: { sourceId: string; targetId: string; relationType: WorkspaceRelationType; metadata?: Record<string, unknown> },
    isGuest: boolean,
  ): Promise<WorkspaceRelation> {
    if (isGuest) {
      const all = readLocalRelations();
      const existing = all.find(
        (r) => r.sourceId === input.sourceId && r.targetId === input.targetId && r.relationType === input.relationType,
      );
      if (existing) return existing;
      const created: WorkspaceRelation = {
        id: makeLocalId('wrel'),
        sourceId: input.sourceId,
        targetId: input.targetId,
        relationType: input.relationType,
        metadata: input.metadata,
        createdAt: new Date().toISOString(),
      };
      all.unshift(created);
      writeLocalRelations(all);
      return created;
    }
    return requestJson<WorkspaceRelation>('/workspace/relations', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(input),
    });
  },

  async deleteRelation(relationId: string, isGuest: boolean): Promise<void> {
    if (isGuest || relationId.startsWith('wrel_')) {
      writeLocalRelations(readLocalRelations().filter((r) => r.id !== relationId));
      return;
    }
    await requestJson<void>(`/workspace/relations/${encodeURIComponent(relationId)}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
  },

  async loadFullContextObjects(
    ids: string[],
    isGuest: boolean,
  ): Promise<{ objects: WorkspaceObject[]; canvases: import('./canvasService').CanvasDocument[] }> {
    const objects: WorkspaceObject[] = [];
    const canvases: import('./canvasService').CanvasDocument[] = [];
    for (const id of ids) {
      try {
        if (id.startsWith('canvas_')) {
          const cid = id.slice(7);
          const doc =
            isLocalBoardId(cid) || isGuest
              ? localBoardsService.getBoard(cid)
              : await canvasService.getCanvas(cid);
          if (doc) {
            canvases.push(doc);
            objects.push({
              id,
              projectId: null,
              kind: 'canvas',
              title: doc.title,
              description: '',
              icon: '🎨',
              color: '#4f46e5',
              tags: ['canvas'],
              linkedCanvasId: doc.id,
              legacyCanvasId: doc.id,
              isPinned: Boolean(doc.isPinned),
              isArchived: false,
              version: 1,
              stats: { elementCount: doc.elements.filter((e) => !e.isDeleted).length },
              data: { canvasId: doc.id, boardTheme: doc.boardTheme, elementCount: doc.elements.length },
              createdAt: doc.createdAt,
              updatedAt: doc.updatedAt,
            });
          }
        } else {
          objects.push(await this.getObject(id, isGuest));
        }
      } catch {
        // Ignore missing/deleted attached references cleanly
      }
    }
    return { objects, canvases };
  },
};
