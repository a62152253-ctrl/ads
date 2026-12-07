import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  formatLightAiProviderDisplayLabel,
  getLightAiProviderPreference,
  setLightAiProviderPreference,
} from '../canvas/ai/aiProviderMeta';
import { ErrorBoundary } from './ErrorBoundary';
import type { AiWorkTier, PipelineAdaptiveMode, PipelineProgressEvent } from '../canvas/ai/pipeline/types';
import { parseShareLinkFromLocation } from '../canvas/collaboration/ShareLinkManager';
import type { BaseElement, ThemeMode } from '../canvas/core/types';
import { LocalSceneStorage, type RecoveryDraftSummary } from '../canvas/persistence/LocalSceneStorage';
import type {
  DatabaseDocumentData,
  IdeProjectData,
  KeepDocumentData,
  NoteDocumentData,
  ProjectDocumentData,
  WorkspaceObject,
  WorkspaceObjectKind,
  WorkspaceObjectSummary,
  WorkspaceRelation,
} from '../core/objects/WorkspaceObjects';
import { useAuth } from '../context/AuthContext';
import { HomeRightSidebar, type HomeSidebarTab } from '../modules/home/HomeRightSidebar';
import {
  HomeWorkspaceHero,
  type HomeAiTargetKind,
} from '../modules/home/HomeWorkspaceHero';
import { inferAiTargetFromPrompt } from '../core/context/inferWorkspaceTarget';
import {
  canvasService,
  type CanvasDocument,
  type CanvasSummary,
} from '../services/canvasService';
import {
  homePreferencesStorage,
  isLocalBoardId,
  localBoardsService,
} from '../services/localBoardsService';
import { workspaceService } from '../services/workspaceService';

const HomeAccountModal = lazy(() =>
  import('./HomeAccountModal').then((m) => ({ default: m.HomeAccountModal })),
);
const HomeAiSettingsModal = lazy(() =>
  import('./HomeAiSettingsModal').then((m) => ({ default: m.HomeAiSettingsModal })),
);
const HomeCommandPalette = lazy(() =>
  import('./HomeCommandPalette').then((m) => ({ default: m.HomeCommandPalette })),
);

const CanvasWorkspace = lazy(() =>
  import('../canvas/ui/CanvasWorkspace').then((m) => ({ default: m.CanvasWorkspace })),
);
const NotesEditorView = lazy(() =>
  import('../modules/notes/editor/NotesEditorView').then((m) => ({ default: m.NotesEditorView })),
);
const DatabaseWorkspaceView = lazy(() =>
  import('../modules/database/DatabaseWorkspaceView').then((m) => ({ default: m.DatabaseWorkspaceView })),
);
const IdeWorkspaceView = lazy(() =>
  import('../modules/ide/IdeWorkspaceView').then((m) => ({ default: m.IdeWorkspaceView })),
);
const KeepWorkspaceView = lazy(() =>
  import('../modules/keep/KeepWorkspaceView').then((m) => ({ default: m.KeepWorkspaceView })),
);
const ProjectsWorkspaceView = lazy(() =>
  import('../modules/projects/ProjectsWorkspaceView').then((m) => ({ default: m.ProjectsWorkspaceView })),
);

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'Dzień dobry';
  if (hour >= 12 && hour < 18) return 'Miłego tworzenia';
  return 'Dobry wieczór';
}

type ActiveModuleState =
  | { view: 'home' }
  | {
    view: 'canvas';
    doc: CanvasDocument | null;
    initialAiPrompt?: string;
    initialAiOffline?: boolean;
    initialAiTier?: PipelineAdaptiveMode;
  }
  | { view: 'note'; obj: WorkspaceObject<NoteDocumentData> }
  | { view: 'database'; obj: WorkspaceObject<DatabaseDocumentData> }
  | { view: 'ide'; obj: WorkspaceObject<IdeProjectData> }
  | { view: 'keep'; obj: WorkspaceObject<KeepDocumentData> }
  | { view: 'project'; obj: WorkspaceObject<ProjectDocumentData> };

export function HomePage() {
  const {
    user,
    accessToken,
    isAuthenticated,
    isGuest,
    logout,
    exitGuestMode,
    updateProfile,
    deleteAccount,
  } = useAuth();

  const importFileInputRef = useRef<HTMLInputElement | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const localStorageRef = useRef(new LocalSceneStorage());

  const [activeView, setActiveView] = useState<ActiveModuleState>(() =>
    parseShareLinkFromLocation() !== null ? { view: 'canvas', doc: null } : { view: 'home' },
  );

  const [preferredBoardTheme, setPreferredBoardTheme] = useState<ThemeMode>(() =>
    homePreferencesStorage.getPreferredBoardTheme(),
  );

  const [homeAiPrompt, setHomeAiPrompt] = useState('');
  const [aiTargetKind, setAiTargetKind] = useState<HomeAiTargetKind>('auto');
  const [aiWorkTier, setAiWorkTier] = useState<AiWorkTier | 'auto'>('auto');
  const [aiExecutionMode, setAiExecutionMode] = useState<'offline' | 'live'>('live');
  const [attachedContextIds, setAttachedContextIds] = useState<string[]>([]);
  const [contextPickerOpen, setContextPickerOpen] = useState(false);
  const [isLaunchingAi, setIsLaunchingAi] = useState(false);
  const [aiProgress, setAiProgress] = useState<PipelineProgressEvent | null>(null);
  const [aiProviderVersion, setAiProviderVersion] = useState(0);

  const [canvases, setCanvases] = useState<CanvasSummary[]>([]);
  const [unifiedDocs, setUnifiedDocs] = useState<WorkspaceObjectSummary[]>([]);
  const [relations, setRelations] = useState<WorkspaceRelation[]>([]);
  const [recoveryDrafts, setRecoveryDrafts] = useState<RecoveryDraftSummary[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<HomeSidebarTab>('projects');
  const [isDragOver, setIsDragOver] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [aiSettingsOpen, setAiSettingsOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  const isGuestMode = isGuest || !isAuthenticated;

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (activeView.view !== 'home') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeView.view]);

  useEffect(() => {
    const onProviderUpdate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ provider?: string }>).detail;
      if (detail?.provider) {
        setLightAiProviderPreference(detail.provider);
      }
      setAiProviderVersion((v) => v + 1);
      showToast('Połączono z silnikiem AI.');
    };
    window.addEventListener('excalicanvas:ai-provider-updated', onProviderUpdate);
    return () => window.removeEventListener('excalicanvas:ai-provider-updated', onProviderUpdate);
  }, [showToast]);

  const activeAiLabel = useMemo(() => {
    const pref = getLightAiProviderPreference();
    return formatLightAiProviderDisplayLabel(pref);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiProviderVersion]);

  const loadRecoveryDrafts = useCallback(async () => {
    try {
      const drafts = await localStorageRef.current.listRecoveryDrafts();
      setRecoveryDrafts(drafts.filter((d) => d.elementCount > 0 || d.hasUnflushedWal));
    } catch {
      setRecoveryDrafts([]);
    }
  }, []);

  const loadWorkspaceData = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoadingList(true);
      setError(null);
      try {
        const [{ objects, canvases: loadedCanvases }, rels] = await Promise.all([
          workspaceService.listUnifiedDocuments({ isGuest: isGuestMode, signal }),
          workspaceService.listRelations(isGuestMode).catch(() => [] as WorkspaceRelation[]),
        ]);
        setCanvases(loadedCanvases);
        setUnifiedDocs(objects);
        setRelations(rels);
        await loadRecoveryDrafts();
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Nie udało się pobrać dokumentów Workspace.');
      } finally {
        if (!signal?.aborted) setIsLoadingList(false);
      }
    },
    [isGuestMode, loadRecoveryDrafts],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadWorkspaceData(controller.signal);
    return () => controller.abort();
  }, [loadWorkspaceData]);

  const handleTogglePreferredTheme = (next: ThemeMode) => {
    setPreferredBoardTheme(next);
    homePreferencesStorage.setPreferredBoardTheme(next);
  };

  const openBlankBoard = useCallback(() => {
    const now = new Date().toISOString();
    setActiveView({
      view: 'canvas',
      doc: {
        id: '',
        title: 'Nowa tablica',
        elements: [],
        files: {},
        boardTheme: preferredBoardTheme,
        updatedAt: now,
        createdAt: now,
      },
    });
  }, [preferredBoardTheme]);

  const openElementsOnNewCanvas = useCallback(
    (title: string, elements: BaseElement[], _sourceId?: string) => {
      const now = new Date().toISOString();
      setActiveView({
        view: 'canvas',
        doc: {
          id: '',
          title: title.slice(0, 120),
          elements,
          files: {},
          boardTheme: preferredBoardTheme,
          updatedAt: now,
          createdAt: now,
        },
      });
    },
    [preferredBoardTheme],
  );

  const openLoadedWorkspaceObject = useCallback((obj: WorkspaceObject) => {
    if (obj.kind === 'note') {
      setActiveView({ view: 'note', obj: obj as WorkspaceObject<NoteDocumentData> });
    } else if (obj.kind === 'database') {
      setActiveView({ view: 'database', obj: obj as WorkspaceObject<DatabaseDocumentData> });
    } else if (obj.kind === 'ide') {
      setActiveView({ view: 'ide', obj: obj as WorkspaceObject<IdeProjectData> });
    } else if (obj.kind === 'keep') {
      setActiveView({ view: 'keep', obj: obj as WorkspaceObject<KeepDocumentData> });
    } else if (obj.kind === 'project') {
      setActiveView({ view: 'project', obj: obj as WorkspaceObject<ProjectDocumentData> });
    }
  }, []);

  const handleCreateModule = useCallback(
    async (kind: WorkspaceObjectKind, projectId: string | null = null) => {
      if (kind === 'canvas') {
        openBlankBoard();
        return;
      }
      setError(null);
      try {
        const title =
          kind === 'note'
            ? 'Nowa notatka'
            : kind === 'database'
              ? 'Nowa baza danych'
              : kind === 'ide'
                ? 'Nowy projekt Studio IDE'
                : kind === 'keep'
                  ? 'Moja tablica Keep'
                  : 'Nowy projekt';

        let data:
          | NoteDocumentData
          | DatabaseDocumentData
          | IdeProjectData
          | KeepDocumentData
          | ProjectDocumentData;
        if (kind === 'note') {
          const { createDefaultNoteData } = await import('../modules/notes/blocks/noteBlockTypes');
          data = createDefaultNoteData(title);
        } else if (kind === 'database') {
          const { createDefaultDatabaseData } = await import(
            '../modules/database/properties/databasePropertyTypes'
          );
          data = createDefaultDatabaseData();
        } else if (kind === 'ide') {
          const { createDefaultIdeProjectData } = await import('../modules/ide/ideEngine');
          data = createDefaultIdeProjectData(title);
        } else if (kind === 'keep') {
          const { createDefaultKeepData } = await import('../modules/keep/keepEngine');
          data = createDefaultKeepData();
        } else {
          data = {
            status: 'active',
            goal: 'Połączone dokumenty, bazy, Canvas i kod w jednym projekcie.',
            attachedPlanIds: [],
            checklist: [],
          } satisfies ProjectDocumentData;
        }

        const created = await workspaceService.createObject(
          {
            projectId,
            kind,
            title,
            data,
          },
          isGuestMode,
        );
        await loadWorkspaceData();
        openLoadedWorkspaceObject(created);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Nie udało się utworzyć dokumentu.');
      }
    },
    [isGuestMode, loadWorkspaceData, openBlankBoard, openLoadedWorkspaceObject],
  );

  const handleOpenDocument = useCallback(
    async (doc: WorkspaceObjectSummary) => {
      setError(null);
      try {
        if (doc.kind === 'canvas') {
          const cid = doc.legacyCanvasId || doc.linkedCanvasId || doc.id.replace(/^canvas_/, '');
          const canvasDoc =
            isLocalBoardId(cid) || isGuestMode
              ? localBoardsService.getBoard(cid)
              : await canvasService.getCanvas(cid);
          if (!canvasDoc) throw new Error('Nie znaleziono tablicy Canvas.');
          setActiveView({ view: 'canvas', doc: canvasDoc });
          return;
        }
        const full = await workspaceService.getObject(doc.id, isGuestMode);
        openLoadedWorkspaceObject(full);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Nie udało się otworzyć dokumentu.');
      }
    },
    [isGuestMode, openLoadedWorkspaceObject],
  );

  const handleLaunchAiFromHome = async (e?: FormEvent) => {
    e?.preventDefault();
    const rawPrompt = homeAiPrompt.trim();
    if (!rawPrompt) {
      if (aiTargetKind !== 'auto') {
        await handleCreateModule(aiTargetKind);
      } else {
        openBlankBoard();
      }
      return;
    }

    const resolvedTarget: WorkspaceObjectKind =
      aiTargetKind === 'auto' ? inferAiTargetFromPrompt(rawPrompt) : aiTargetKind;

    const controller = new AbortController();
    aiAbortRef.current = controller;
    setIsLaunchingAi(true);
    setAiProgress(null);
    setError(null);

    try {
      let contextText = '';
      if (attachedContextIds.length > 0) {
        const [{ buildWorkspaceContextPacket }, loadedCtx] = await Promise.all([
          import('../core/context/ContextEngine'),
          workspaceService.loadFullContextObjects(attachedContextIds, isGuestMode),
        ]);
        contextText = buildWorkspaceContextPacket({
          sourceObjects: loadedCtx.objects,
          canvases: loadedCtx.canvases,
        }).promptText;
      }

      if (resolvedTarget === 'note') {
        const { generateNoteDocumentWithAi } = await import('../modules/notes/ai/notesAiEngine');
        const noteRes = await generateNoteDocumentWithAi({
          prompt: rawPrompt,
          contextText,
          preferOnline: aiExecutionMode === 'live',
          signal: controller.signal,
        });
        noteRes.data.documentConfig.attachedPlanIds = [...attachedContextIds];
        const created = await workspaceService.createObject(
          { kind: 'note', title: noteRes.title, data: noteRes.data },
          isGuestMode,
        );
        setHomeAiPrompt('');
        await loadWorkspaceData();
        openLoadedWorkspaceObject(created);
        return;
      }

      if (resolvedTarget === 'database') {
        const { generateDatabaseWithAi } = await import('../modules/database/ai/databaseAiEngine');
        const dbRes = await generateDatabaseWithAi({
          prompt: rawPrompt,
          contextText,
          preferOnline: aiExecutionMode === 'live',
          signal: controller.signal,
        });
        dbRes.data.attachedPlanIds = [...attachedContextIds];
        const created = await workspaceService.createObject(
          { kind: 'database', title: dbRes.title, data: dbRes.data },
          isGuestMode,
        );
        setHomeAiPrompt('');
        await loadWorkspaceData();
        openLoadedWorkspaceObject(created);
        return;
      }

      if (resolvedTarget === 'ide') {
        const { createDefaultIdeProjectData, generateIdeCodePatchWithAi } = await import(
          '../modules/ide/ideEngine'
        );
        const baseIde = createDefaultIdeProjectData(rawPrompt.slice(0, 60));
        baseIde.attachedPlanIds = [...attachedContextIds];
        const patch = await generateIdeCodePatchWithAi({
          prompt: rawPrompt,
          data: baseIde,
          planContextText: contextText,
          preferOnline: aiExecutionMode === 'live',
          signal: controller.signal,
        });
        for (const u of patch.fileUpdates) {
          baseIde.files[u.path] = {
            path: u.path,
            language: u.language,
            content: u.after,
            updatedAt: Date.now(),
          };
          baseIde.activeFilePath = u.path;
        }
        const created = await workspaceService.createObject(
          { kind: 'ide', title: rawPrompt.slice(0, 64), data: baseIde },
          isGuestMode,
        );
        setHomeAiPrompt('');
        await loadWorkspaceData();
        openLoadedWorkspaceObject(created);
        return;
      }

      if (resolvedTarget === 'keep') {
        const { generateKeepWithAi } = await import('../modules/keep/keepEngine');
        const keepRes = await generateKeepWithAi({
          prompt: rawPrompt,
          preferOnline: aiExecutionMode === 'live',
          signal: controller.signal,
        });
        const created = await workspaceService.createObject(
          {
            kind: 'keep',
            title: keepRes.title,
            data: keepRes.data,
          },
          isGuestMode,
        );
        setHomeAiPrompt('');
        await loadWorkspaceData();
        openLoadedWorkspaceObject(created);
        return;
      }

      if (resolvedTarget === 'project') {
        let projTitle = rawPrompt.slice(0, 64);
        let projGoal = rawPrompt;
        let checklist: Array<{ id: string; text: string; done: boolean }> = [
          { id: 'p_1', text: 'Rozpisać wymagania w Note', done: false },
          { id: 'p_2', text: 'Zaprojektować diagram w Canvas', done: false },
          { id: 'p_3', text: 'Zaimplementować kod w Studio IDE', done: false },
        ];

        if (aiExecutionMode === 'live') {
          const { runRealModuleAiCompletion } = await import('../core/ai/realModuleAi');
          const aiRes = await runRealModuleAiCompletion(
            [
              {
                role: 'system',
                content:
                  'Jesteś menedżerem projektów w Excali Studio 3.0. Zwróć JSON: {"title":"...","goal":"...","milestones":["Etap 1...","Etap 2...","Etap 3...","Etap 4..."]} po polsku i dokładnie pod temat użytkownika.',
              },
              {
                role: 'user',
                content:
                  (contextText ? `Kontekst Workspace:\n${contextText}\n\n` : '') +
                  `Utwórz plan projektu dla: ${rawPrompt}`,
              },
            ],
            { signal: controller.signal },
          );
          if (!aiRes.ok) {
            throw new Error(aiRes.error || 'Nie udało się połączyć z AI.');
          }
          const parsed = aiRes.parsedJson as {
            title?: string;
            goal?: string;
            milestones?: string[];
          } | null;
          if (parsed) {
            if (parsed.title?.trim()) projTitle = parsed.title.trim().slice(0, 64);
            if (parsed.goal?.trim()) projGoal = parsed.goal.trim();
            if (Array.isArray(parsed.milestones) && parsed.milestones.length > 0) {
              checklist = parsed.milestones
                .map((m) => String(m).trim())
                .filter(Boolean)
                .slice(0, 10)
                .map((text, idx) => ({ id: `p_${Date.now()}_${idx}`, text, done: false }));
            }
          } else if (aiRes.text.trim()) {
            const lines = aiRes.text
              .replace(/<think>[\s\S]*?<\/think>/gi, '')
              .split(/\r?\n/)
              .map((l) => l.replace(/^(?:[-*•#]|\d+[.)])\s+/, '').trim())
              .filter((l) => l.length > 3)
              .slice(0, 6);
            if (lines.length > 0) {
              checklist = lines.map((text, idx) => ({
                id: `p_${Date.now()}_${idx}`,
                text: text.slice(0, 96),
                done: false,
              }));
            }
          }
        }

        const created = await workspaceService.createObject(
          {
            kind: 'project',
            title: projTitle,
            data: {
              status: 'active',
              goal: projGoal,
              attachedPlanIds: [...attachedContextIds],
              checklist,
            } satisfies ProjectDocumentData,
          },
          isGuestMode,
        );
        setHomeAiPrompt('');
        await loadWorkspaceData();
        openLoadedWorkspaceObject(created);
        return;
      }

      // If user wants Canvas -> open Canvas immediately and delegate to the real Canvas AI inside AiNotesDrawer!
      const enrichedPrompt = contextText
        ? `${rawPrompt}\n\n[Kontekst Workspace]:\n${contextText.slice(0, 1800)}`
        : rawPrompt;
      const now = new Date().toISOString();
      setHomeAiPrompt('');
      setActiveView({
        view: 'canvas',
        doc: {
          id: '',
          title: rawPrompt.slice(0, 64),
          elements: [],
          files: {},
          boardTheme: preferredBoardTheme,
          updatedAt: now,
          createdAt: now,
        },
        initialAiPrompt: enrichedPrompt,
        initialAiOffline: aiExecutionMode === 'offline',
        initialAiTier: aiWorkTier,
      });
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setError(err instanceof Error ? err.message : 'Nie udało się wygenerować zawartości AI.');
      }
    } finally {
      aiAbortRef.current = null;
      setIsLaunchingAi(false);
      setAiProgress(null);
    }
  };

  const handleTogglePinDoc = async (doc: WorkspaceObjectSummary) => {
    const nextPinned = !doc.isPinned;
    if (doc.kind === 'canvas' && doc.legacyCanvasId) {
      if (isLocalBoardId(doc.legacyCanvasId) || isGuestMode) {
        localBoardsService.updateBoard(doc.legacyCanvasId, { isPinned: nextPinned });
      } else {
        await canvasService.togglePin(doc.legacyCanvasId, nextPinned);
      }
    } else {
      await workspaceService.updateObject(doc.id, { isPinned: nextPinned }, isGuestMode);
    }
    await loadWorkspaceData();
    showToast(nextPinned ? 'Przypięto dokument.' : 'Odpięto dokument.');
  };

  const handleDeleteDoc = async (doc: WorkspaceObjectSummary) => {
    if (doc.kind === 'canvas' && doc.legacyCanvasId) {
      if (isLocalBoardId(doc.legacyCanvasId) || isGuestMode) {
        localBoardsService.deleteBoard(doc.legacyCanvasId);
      } else {
        await canvasService.deleteCanvas(doc.legacyCanvasId);
      }
    } else {
      await workspaceService.deleteObject(doc.id, isGuestMode);
    }
    await loadWorkspaceData();
    showToast('Usunięto dokument.');
  };

  const handleRenameDoc = async (doc: WorkspaceObjectSummary, newTitle: string) => {
    if (doc.kind === 'canvas' && doc.legacyCanvasId) {
      if (isLocalBoardId(doc.legacyCanvasId) || isGuestMode) {
        localBoardsService.updateBoard(doc.legacyCanvasId, { title: newTitle });
      } else {
        await canvasService.updateCanvas(doc.legacyCanvasId, { title: newTitle });
      }
    } else {
      await workspaceService.updateObject(doc.id, { title: newTitle }, isGuestMode);
    }
    await loadWorkspaceData();
  };

  const importFileObject = async (file: File) => {
    setError(null);
    try {
      const lowerName = file.name.toLowerCase();
      let parsed = null;
      if (lowerName.endsWith('.png')) {
        const [
          { extractEmbeddedSceneFromPng },
          { importFromExcalidrawJson },
          { deserializeScene },
        ] = await Promise.all([
          import('../canvas/persistence/ImageExportEngine'),
          import('../canvas/persistence/ExcalidrawAdapter'),
          import('../canvas/persistence/SceneDeserializer'),
        ]);
        const embedded = extractEmbeddedSceneFromPng(await file.arrayBuffer());
        if (embedded) parsed = importFromExcalidrawJson(embedded).scene ?? deserializeScene(embedded).scene;
      } else if (lowerName.endsWith('.svg')) {
        const [
          { extractEmbeddedSceneFromSvg },
          { importFromExcalidrawJson },
          { deserializeScene },
        ] = await Promise.all([
          import('../canvas/persistence/ImageExportEngine'),
          import('../canvas/persistence/ExcalidrawAdapter'),
          import('../canvas/persistence/SceneDeserializer'),
        ]);
        const text = await file.text();
        const embedded = extractEmbeddedSceneFromSvg(text);
        if (embedded) parsed = importFromExcalidrawJson(embedded).scene ?? deserializeScene(embedded).scene;
      } else if (lowerName.endsWith('.mmd') || lowerName.endsWith('.mermaid')) {
        const { importMermaidToElements } = await import('../canvas/connectors/MermaidImporter');
        const text = await file.text();
        const imported = importMermaidToElements(text, 140, 120);
        if (imported.elements.length > 0) {
          parsed = { elements: imported.elements, files: {}, appState: { theme: preferredBoardTheme } };
        }
      } else {
        const [{ importFromExcalidrawJson }, { deserializeScene }] = await Promise.all([
          import('../canvas/persistence/ExcalidrawAdapter'),
          import('../canvas/persistence/SceneDeserializer'),
        ]);
        const text = await file.text();
        parsed = importFromExcalidrawJson(text).scene ?? deserializeScene(text).scene;
      }

      if (!parsed) {
        setError('Wybrany plik nie zawiera prawidłowej sceny ExcaliCanvas / .excalidraw / Mermaid.');
        return;
      }

      const { sanitizeAndRepairLoadedScene } = await import('../canvas/core/SceneValidationAndRepair');
      const repaired = sanitizeAndRepairLoadedScene(parsed.elements);
      const title = file.name.replace(/\.(excalidraw|json|png|svg|mmd|mermaid)$/i, '') || 'Zaimportowana tablica';
      const now = new Date().toISOString();
      setActiveView({
        view: 'canvas',
        doc: {
          id: '',
          title,
          elements: repaired.elements,
          files: parsed.files ?? {},
          boardTheme: parsed.appState?.theme === 'dark' ? 'dark' : preferredBoardTheme,
          updatedAt: now,
          createdAt: now,
        },
      });
    } catch {
      setError('Nie udało się odczytać wybranego pliku.');
    }
  };

  const handleRestoreDraft = async (draft: RecoveryDraftSummary) => {
    try {
      const [recovered, { sanitizeAndRepairLoadedScene }] = await Promise.all([
        localStorageRef.current.recoverWithWal(draft.key),
        import('../canvas/core/SceneValidationAndRepair'),
      ]);
      if (!recovered.scene) return;
      const repaired = sanitizeAndRepairLoadedScene(recovered.scene.elements);
      const now = new Date().toISOString();
      const cloudId = draft.key.startsWith('canvas_') && draft.key !== 'canvas_unsaved_draft'
        ? draft.key.slice('canvas_'.length)
        : '';
      setActiveView({
        view: 'canvas',
        doc: {
          id: cloudId,
          title: recovered.scene.appState?.canvasTitle || 'Odzyskany szkic WAL',
          elements: repaired.elements,
          files: recovered.scene.files ?? {},
          boardTheme: recovered.scene.appState?.theme === 'dark' ? 'dark' : preferredBoardTheme,
          updatedAt: now,
          createdAt: now,
        },
      });
    } catch {
      setError('Nie udało się odzyskać szkicu z dziennika WAL.');
    }
  };

  // --- ACTIVE MODULE SUB-VIEWS ---
  if (activeView.view === 'canvas') {
    return (
      <ErrorBoundary
        title="Błąd w module ExcaliCanvas"
        resetKey={`canvas_${activeView.doc?.id ?? 'new'}`}
        onBackHome={() => setActiveView({ view: 'home' })}
      >
        <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-[#080910] text-sm text-slate-300">Uruchamianie ExcaliCanvas Studio...</div>}>
          <CanvasWorkspace
            initialCanvas={activeView.doc}
            userName={user?.name ?? 'Użytkownik'}
            isGuest={isGuestMode}
            initialAiPrompt={activeView.initialAiPrompt}
            initialAiOffline={activeView.initialAiOffline}
            initialAiTier={activeView.initialAiTier}
            onConsumeInitialAiPrompt={() =>
              setActiveView((prev) =>
                prev.view === 'canvas' ? { view: 'canvas', doc: prev.doc } : prev,
              )
            }
            onBackHome={() => {
              setActiveView({ view: 'home' });
              void loadWorkspaceData();
            }}
            onSaved={(saved) => {
              setActiveView((prev) => (prev.view === 'canvas' ? { view: 'canvas', doc: saved } : prev));
            }}
            onOpenWorkspaceLink={(link) => {
              void (async () => {
                try {
                  if (link.kind === 'canvas') {
                    const cid = link.objectId.replace(/^canvas_/, '');
                    const canvasDoc =
                      isLocalBoardId(cid) || isGuestMode
                        ? localBoardsService.getBoard(cid)
                        : await canvasService.getCanvas(cid);
                    if (!canvasDoc) {
                      setError('Nie znaleziono docelowej tablicy Canvas.');
                      return;
                    }
                    setActiveView({ view: 'canvas', doc: canvasDoc });
                    return;
                  }
                  const obj = await workspaceService.getObject(link.objectId, isGuestMode);
                  if (link.kind === 'ide' && link.filePath) {
                    const ideData = obj.data as IdeProjectData;
                    if (ideData?.files && ideData.files[link.filePath]) {
                      ideData.activeFilePath = link.filePath;
                    }
                  }
                  openLoadedWorkspaceObject(obj);
                } catch (err) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : 'Nie udało się otworzyć powiązanego dokumentu.',
                  );
                }
              })();
            }}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (activeView.view === 'note') {
    return (
      <ErrorBoundary
        title="Błąd w module Notes"
        resetKey={`note_${activeView.obj.id}`}
        onBackHome={() => setActiveView({ view: 'home' })}
      >
        <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-[#080910] text-sm text-slate-300">Ładowanie Notes Engine...</div>}>
          <NotesEditorView
            noteObject={activeView.obj}
            allWorkspaceObjects={unifiedDocs}
            isGuest={isGuestMode}
            onBack={() => {
              setActiveView({ view: 'home' });
              void loadWorkspaceData();
            }}
            onSavedObject={(updated) => setActiveView({ view: 'note', obj: updated })}
            onOpenOnCanvas={openElementsOnNewCanvas}
            onOpenWorkspaceObject={(summary) => void handleOpenDocument(summary)}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (activeView.view === 'database') {
    return (
      <ErrorBoundary
        title="Błąd w module Database"
        resetKey={`db_${activeView.obj.id}`}
        onBackHome={() => setActiveView({ view: 'home' })}
      >
        <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-[#f8fafc] text-sm text-slate-500">Ładowanie Database Engine...</div>}>
          <DatabaseWorkspaceView
            databaseObject={activeView.obj}
            allWorkspaceObjects={unifiedDocs}
            isGuest={isGuestMode}
            onBack={() => {
              setActiveView({ view: 'home' });
              void loadWorkspaceData();
            }}
            onSavedObject={(updated) => setActiveView({ view: 'database', obj: updated })}
            onOpenOnCanvas={openElementsOnNewCanvas}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (activeView.view === 'ide') {
    return (
      <ErrorBoundary
        title="Błąd w module Studio IDE"
        resetKey={`ide_${activeView.obj.id}`}
        onBackHome={() => setActiveView({ view: 'home' })}
      >
        <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-[#f8fafc] text-sm text-slate-500">Ładowanie Studio IDE...</div>}>
          <IdeWorkspaceView
            ideObject={activeView.obj}
            allWorkspaceObjects={unifiedDocs}
            isGuest={isGuestMode}
            userName={user?.name ?? 'Developer'}
            onBack={() => {
              setActiveView({ view: 'home' });
              void loadWorkspaceData();
            }}
            onSavedObject={(updated) => setActiveView({ view: 'ide', obj: updated })}
            onOpenOnCanvas={openElementsOnNewCanvas}
            onOpenWorkspaceObject={(summary) => void handleOpenDocument(summary)}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (activeView.view === 'keep') {
    return (
      <ErrorBoundary
        title="Błąd w module Keep"
        resetKey={`keep_${activeView.obj.id}`}
        onBackHome={() => setActiveView({ view: 'home' })}
      >
        <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-[#f8fafc] text-sm text-slate-500">Ładowanie Keep...</div>}>
          <KeepWorkspaceView
            keepObject={activeView.obj}
            allWorkspaceObjects={unifiedDocs}
            isGuest={isGuestMode}
            onBack={() => {
              setActiveView({ view: 'home' });
              void loadWorkspaceData();
            }}
            onSavedObject={(updated) => setActiveView({ view: 'keep', obj: updated })}
            onCreatedObjectAndOpen={(created) => {
              void loadWorkspaceData();
              openLoadedWorkspaceObject(created);
            }}
            onOpenOnCanvas={openElementsOnNewCanvas}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (activeView.view === 'project') {
    return (
      <ErrorBoundary
        title="Błąd w module Projects"
        resetKey={`proj_${activeView.obj.id}`}
        onBackHome={() => setActiveView({ view: 'home' })}
      >
        <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-[#f8fafc] text-sm text-slate-500">Ładowanie Projektu...</div>}>
          <ProjectsWorkspaceView
            projectObject={activeView.obj}
            allWorkspaceObjects={unifiedDocs}
            relations={relations}
            isGuest={isGuestMode}
            onBack={() => {
              setActiveView({ view: 'home' });
              void loadWorkspaceData();
            }}
            onSavedObject={(updated) => setActiveView({ view: 'project', obj: updated })}
            onOpenWorkspaceObject={(summary) => void handleOpenDocument(summary)}
            onCreateChildInProject={(kind, pid) => void handleCreateModule(kind, pid)}
            onOpenOnCanvas={openElementsOnNewCanvas}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  // --- HOME 2.0 WORKSPACE VIEW ---
  const totalElements = canvases.reduce((sum, c) => sum + c.elementCount, 0);

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setIsDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragOver(false);
      }}
      onDrop={(e: DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        setIsDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file) void importFileObject(file);
      }}
      className="relative flex min-h-screen flex-col overflow-x-hidden bg-white text-slate-900 lg:flex-row"
    >
      {isDragOver && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/90 p-6 backdrop-blur-md">
          <div className="flex max-w-md flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-slate-400 bg-slate-50 p-10 text-center shadow-xl">
            <span className="text-4xl">📥</span>
            <h2 className="text-lg font-bold text-slate-900">Upuść plik na płótno</h2>
            <p className="text-xs text-slate-600">
              Obsługiwane formaty: <code className="text-indigo-600">.excalidraw</code>,{' '}
              <code className="text-indigo-600">.json</code>, <code className="text-indigo-600">.png</code>,{' '}
              <code className="text-indigo-600">.svg</code>, <code className="text-indigo-600">.mmd</code>
            </p>
          </div>
        </div>
      )}

      <input
        ref={importFileInputRef}
        type="file"
        accept=".excalidraw,.json,.png,.svg,.mmd,.mermaid"
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void importFileObject(file);
        }}
        className="hidden"
      />

      {/* Left / Center Stage: Pure White & Minimalist */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col bg-white">
        <header className="flex items-center justify-between gap-3 px-6 py-4">
          <span
            className="text-3xl font-bold text-slate-900"
            style={{ fontFamily: '"Caveat", cursive' }}
          >
            Excali Studio
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600 transition hover:border-slate-300 hover:text-slate-900 sm:inline-flex"
            >
              <span>Szukaj</span>
              <kbd className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500 border border-slate-200">⌘K</kbd>
            </button>

            {!sidebarOpen && (
              <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setSidebarTab('projects');
                    setSidebarOpen(true);
                  }}
                  className="rounded-lg px-2.5 py-1 font-medium text-slate-700 hover:bg-white hover:shadow-xs"
                >
                  Projekty
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSidebarTab('ai');
                    setSidebarOpen(true);
                  }}
                  className="rounded-lg px-2.5 py-1 font-medium text-slate-700 hover:bg-white hover:shadow-xs"
                >
                  AI
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSidebarTab('settings');
                    setSidebarOpen(true);
                  }}
                  className="rounded-lg px-2.5 py-1 font-medium text-slate-700 hover:bg-white hover:shadow-xs"
                >
                  Settings
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="flex flex-1 flex-col items-center justify-center gap-4 px-5 pb-12 pt-4">
          <HomeWorkspaceHero
            greeting={getTimeGreeting()}
            userName={user?.name}
            isGuest={isGuest}
            homeAiPrompt={homeAiPrompt}
            aiTargetKind={aiTargetKind}
            isLaunchingAi={isLaunchingAi}
            aiProgress={aiProgress}
            attachedContextIds={attachedContextIds}
            allDocuments={unifiedDocs}
            contextPickerOpen={contextPickerOpen}
            onToggleContextPicker={() => setContextPickerOpen((o) => !o)}
            onToggleAttachedContext={(id) =>
              setAttachedContextIds((prev) =>
                prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
              )
            }
            onChangePrompt={setHomeAiPrompt}
            onChangeTargetKind={setAiTargetKind}
            onSubmitAi={(e) => void handleLaunchAiFromHome(e)}
            onAbortAi={() => aiAbortRef.current?.abort()}
          />
          {error && (
            <div className="w-full max-w-2xl rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">⚠ {error}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAiSettingsOpen(true)}
                    className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                  >
                    ⚙ Konfiguruj AI
                  </button>
                  {aiExecutionMode === 'live' && (
                    <button
                      type="button"
                      onClick={() => {
                        setAiExecutionMode('offline');
                        setError(null);
                      }}
                      className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
                    >
                      Tryb Lokalny
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Right Sidebar: Moje Projekty / AI / Settings */}
      <HomeRightSidebar
        open={sidebarOpen}
        activeTab={sidebarTab}
        onChangeTab={setSidebarTab}
        onToggleOpen={() => setSidebarOpen((p) => !p)}
        documents={unifiedDocs}
        isLoading={isLoadingList}
        error={error}
        recoveryDrafts={recoveryDrafts}
        onOpenDocument={(doc) => void handleOpenDocument(doc)}
        onTogglePin={(doc) => void handleTogglePinDoc(doc)}
        onRename={(doc, nextTitle) => void handleRenameDoc(doc, nextTitle)}
        onDelete={(doc) => void handleDeleteDoc(doc)}
        onCreateModule={(k) => void handleCreateModule(k)}
        onRestoreDraft={(d) => void handleRestoreDraft(d)}
        onDiscardDraft={(key) =>
          void localStorageRef.current.remove(key).then(() => loadRecoveryDrafts())
        }
        activeAiLabel={activeAiLabel}
        aiTargetKind={aiTargetKind}
        aiWorkTier={aiWorkTier}
        aiExecutionMode={aiExecutionMode}
        attachedContextIds={attachedContextIds}
        onChangeTargetKind={setAiTargetKind}
        onChangeWorkTier={setAiWorkTier}
        onChangeExecutionMode={setAiExecutionMode}
        onToggleAttachedContext={(id) =>
          setAttachedContextIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
          )
        }
        onOpenAiSettings={() => setAiSettingsOpen(true)}
        preferredBoardTheme={preferredBoardTheme}
        isGuest={isGuestMode}
        isAuthenticated={isAuthenticated}
        userName={user?.name}
        userEmail={user?.email}
        isLoggingOut={isLoggingOut}
        onTogglePreferredTheme={handleTogglePreferredTheme}
        onOpenImport={() => importFileInputRef.current?.click()}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
        onExitGuest={exitGuestMode}
        onLogout={() => {
          setIsLoggingOut(true);
          void logout().finally(() => setIsLoggingOut(false));
        }}
      />

      {toastMsg && (
        <div className="fixed left-5 bottom-5 z-50 animate-studio-pop rounded-xl border border-slate-200 bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg">
          {toastMsg}
        </div>
      )}

      {isAuthenticated && user && profileOpen && (
        <Suspense fallback={null}>
          <HomeAccountModal
            open={profileOpen}
            user={user}
            accessToken={accessToken}
            cloudBoardCount={canvases.length}
            cloudElementCount={totalElements}
            onClose={() => setProfileOpen(false)}
            onUpdateProfile={updateProfile}
            onDeleteAccount={deleteAccount}
          />
        </Suspense>
      )}

      {aiSettingsOpen && (
        <Suspense fallback={null}>
          <HomeAiSettingsModal
            open={aiSettingsOpen}
            onClose={() => setAiSettingsOpen(false)}
            onUpdated={() => setAiProviderVersion((v) => v + 1)}
          />
        </Suspense>
      )}

      {commandPaletteOpen && (
        <Suspense fallback={null}>
          <HomeCommandPalette
            open={commandPaletteOpen}
            canvases={canvases}
            workspaceDocs={unifiedDocs}
            isAuthenticated={isAuthenticated}
            onClose={() => setCommandPaletteOpen(false)}
            onCreateBlank={openBlankBoard}
            onCreateModule={(kind) => void handleCreateModule(kind)}
            onOpenCanvas={(id) => {
              const match = unifiedDocs.find((d) => d.kind === 'canvas' && d.legacyCanvasId === id);
              if (match) void handleOpenDocument(match);
            }}
            onOpenWorkspaceDoc={(doc) => void handleOpenDocument(doc)}
            onSelectTemplate={(tpl) => {
              void Promise.all([
                import('../canvas/smart/lazyCatalog'),
                import('../canvas/smart/coreRegistry'),
              ]).then(async ([{ ensureAllSmartCatalogsLoaded }, { instantiateSmartTemplate }]) => {
                await ensureAllSmartCatalogsLoaded();
                const created = instantiateSmartTemplate(tpl, 480, 300);
                openElementsOnNewCanvas(tpl.title, created);
              });
            }}
            onOpenImport={() => importFileInputRef.current?.click()}
            onOpenAiSettings={() => setAiSettingsOpen(true)}
            onOpenAccount={() => setProfileOpen(true)}
          />
        </Suspense>
      )}
    </div>
  );
}
