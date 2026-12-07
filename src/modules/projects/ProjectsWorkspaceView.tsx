import { useEffect, useMemo, useState } from 'react';
import { runRealModuleAiCompletion } from '../../core/ai/realModuleAi';
import { useToastState } from '../../utils/useWorkspaceModuleUX';
import type { BaseElement } from '../../canvas/core/types';
import { buildWorkspaceLinkElement } from '../../canvas/workspace/WorkspaceCanvasBridge';
import { SemanticGraphEngine } from '../../semantic/SemanticGraphEngine';
import {
  WORKSPACE_KIND_META,
  makeLocalId,
  type ProjectDocumentData,
  type WorkspaceObject,
  type WorkspaceObjectKind,
  type WorkspaceObjectSummary,
  type WorkspaceRelation,
} from '../../core/objects/WorkspaceObjects';
import { workspaceService } from '../../services/workspaceService';

interface ProjectsWorkspaceViewProps {
  projectObject: WorkspaceObject<ProjectDocumentData>;
  allWorkspaceObjects: WorkspaceObjectSummary[];
  relations: WorkspaceRelation[];
  isGuest: boolean;
  onBack: () => void;
  onSavedObject: (updated: WorkspaceObject<ProjectDocumentData>) => void;
  onOpenWorkspaceObject: (summary: WorkspaceObjectSummary) => void;
  onCreateChildInProject: (kind: WorkspaceObjectKind, projectId: string) => void;
  onOpenOnCanvas?: (title: string, elements: BaseElement[], sourceId: string) => void;
}

function formatSummaryStat(obj: WorkspaceObjectSummary): string {
  if (obj.kind === 'note') return `${obj.stats?.blockCount ?? 0} bloków`;
  if (obj.kind === 'database') return `${obj.stats?.recordCount ?? 0} rekordów · ${obj.stats?.propertyCount ?? 0} pól`;
  if (obj.kind === 'ide') return `${obj.stats?.fileCount ?? 0} plików`;
  if (obj.kind === 'keep') return `${obj.stats?.itemCount ?? 0} kart Keep`;
  return WORKSPACE_KIND_META[obj.kind].label;
}

export function ProjectsWorkspaceView({
  projectObject,
  allWorkspaceObjects,
  relations,
  isGuest,
  onBack,
  onSavedObject,
  onOpenWorkspaceObject,
  onCreateChildInProject,
  onOpenOnCanvas,
}: ProjectsWorkspaceViewProps) {
  const [title, setTitle] = useState(projectObject.title);
  const [data, setData] = useState<ProjectDocumentData>(() => ({
    status: projectObject.data?.status ?? 'active',
    goal:
      projectObject.data?.goal ??
      'Jednolite środowisko pracy łączące wiedzę, bazę danych, Canvas i kod.',
    owner: projectObject.data?.owner ?? '',
    dueDate: projectObject.data?.dueDate ?? '',
    attachedPlanIds: projectObject.data?.attachedPlanIds ?? [],
    checklist: projectObject.data?.checklist ?? [
      { id: makeLocalId('pchk'), text: 'Wymagania w Notes', done: true },
      { id: makeLocalId('pchk'), text: 'Architektura na Canvas', done: false },
      { id: makeLocalId('pchk'), text: 'Implementacja w Studio IDE', done: false },
    ],
  }));
  const [newTask, setNewTask] = useState('');
  const [fullObjects, setFullObjects] = useState<WorkspaceObject[]>([]);
  const [activeTab, setActiveTab] = useState<'overview' | 'kanban' | 'graph'>('overview');
  const [attachDocId, setAttachDocId] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const { toast: saveNote, showToast: setSaveNote } = useToastState(1800);

  const handleAiEditProject = async () => {
    const prompt = aiPrompt.trim();
    if (!prompt) return;
    setAiBusy(true);
    try {
      const aiRes = await runRealModuleAiCompletion([
        {
          role: 'system',
          content:
            'MASZ PEŁNY DOSTĘP DO EDYCJI tego Projektu. Zwróć JSON: {"title":"<opcjonalny>","goal":"<opcjonalny>","status":"planning|active|review|done","owner":"<opcjonalny>","addMilestones":["..."],"toggleMilestones":[{"index":0,"done":true}],"removeIndices":[0],"renameMilestones":[{"index":0,"text":"..."}]} (lub wypunktowane kroki po polsku).',
        },
        {
          role: 'user',
          content:
            `Projekt: ${title}\nStatus: ${data.status}\nCel: ${data.goal}\nWłaściciel: ${data.owner ?? ''}\n` +
            `Kamienie milowe: ${JSON.stringify(data.checklist.map((c, index) => ({ index, text: c.text, done: c.done })))}\n\n` +
            `Polecenie: ${prompt}`,
        },
      ]);

      if (!aiRes.ok) {
        setSaveNote(`AI: ${aiRes.error ?? 'Nie udało się połączyć z AI.'}`);
        return;
      }

      const parsed = aiRes.parsedJson as {
        title?: string;
        goal?: string;
        status?: ProjectDocumentData['status'];
        owner?: string;
        addMilestones?: string[];
        toggleMilestones?: Array<{ index: number; done: boolean }>;
        removeIndices?: number[];
        renameMilestones?: Array<{ index: number; text: string }>;
      } | null;

      if (parsed) {
        let nextChecklist = [...data.checklist];
        for (const ren of parsed.renameMilestones ?? []) {
          if (nextChecklist[ren.index] && ren.text?.trim()) {
            nextChecklist[ren.index] = { ...nextChecklist[ren.index], text: ren.text.trim() };
          }
        }
        for (const tog of parsed.toggleMilestones ?? []) {
          if (nextChecklist[tog.index]) {
            nextChecklist[tog.index] = { ...nextChecklist[tog.index], done: Boolean(tog.done) };
          }
        }
        const remSet = new Set(parsed.removeIndices ?? []);
        if (remSet.size > 0) {
          nextChecklist = nextChecklist.filter((_, i) => !remSet.has(i));
        }
        for (const m of parsed.addMilestones ?? []) {
          if (m?.trim()) {
            nextChecklist.push({ id: makeLocalId('pchk'), text: m.trim(), done: false });
          }
        }
        const nextTitle = parsed.title?.trim() ? parsed.title.trim().slice(0, 72) : title;
        const nextData: ProjectDocumentData = {
          ...data,
          goal: parsed.goal?.trim() ? parsed.goal.trim() : data.goal,
          status: parsed.status ?? data.status,
          owner: typeof parsed.owner === 'string' ? parsed.owner : data.owner,
          checklist: nextChecklist,
        };
        setTitle(nextTitle);
        setData(nextData);
        await persist(nextData, nextTitle);
        setAiPrompt('');
        return;
      }

      const bullets = aiRes.text
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .split(/\r?\n/)
        .map((l) => l.replace(/^(?:[-*•]|\d+[.)])\s+/, '').trim())
        .filter((l) => l.length > 2)
        .slice(0, 8);
      const nextData: ProjectDocumentData = {
        ...data,
        checklist: [
          ...data.checklist,
          ...(bullets.length > 0
            ? bullets.map((text) => ({ id: makeLocalId('pchk'), text: text.slice(0, 96), done: false }))
            : [{ id: makeLocalId('pchk'), text: aiRes.text.trim().slice(0, 96), done: false }]),
        ],
      };
      setData(nextData);
      await persist(nextData, title);
      setAiPrompt('');
    } finally {
      setAiBusy(false);
    }
  };

  useEffect(() => {
    setTitle(projectObject.title);
    setData({
      status: projectObject.data?.status ?? 'active',
      goal: projectObject.data?.goal ?? '',
      owner: projectObject.data?.owner ?? '',
      dueDate: projectObject.data?.dueDate ?? '',
      attachedPlanIds: projectObject.data?.attachedPlanIds ?? [],
      checklist: projectObject.data?.checklist ?? [],
    });
  }, [projectObject.id]);

  const linkedObjects = useMemo(
    () =>
      allWorkspaceObjects.filter(
        (o) =>
          o.id !== projectObject.id &&
          (o.projectId === projectObject.id ||
            (data.attachedPlanIds ?? []).includes(o.id) ||
            relations.some(
              (r) =>
                (r.sourceId === projectObject.id && r.targetId === o.id) ||
                (r.targetId === projectObject.id && r.sourceId === o.id),
            )),
      ),
    [allWorkspaceObjects, projectObject.id, data.attachedPlanIds, relations],
  );

  useEffect(() => {
    const ids = linkedObjects.slice(0, 12).map((o) => o.id);
    if (ids.length === 0) {
      setFullObjects([projectObject]);
      return;
    }
    void workspaceService.loadFullContextObjects(ids, isGuest).then((res) => {
      setFullObjects([projectObject, ...res.objects]);
    });
  }, [linkedObjects, isGuest, projectObject]);

  const semanticSummary = useMemo(() => {
    const engine = new SemanticGraphEngine();
    engine.syncFromWorkspaceObjects(fullObjects, relations);
    return {
      nodes: engine.getAllNodes(),
      edges: engine.getAllEdges(),
    };
  }, [fullObjects, relations]);

  const persist = async (nextData = data, nextTitle = title) => {
    const updated = (await workspaceService.updateObject(
      projectObject.id,
      { title: nextTitle, data: nextData },
      isGuest,
    )) as WorkspaceObject<ProjectDocumentData>;
    onSavedObject(updated);
    setSaveNote('Zapisano');
  };

  const unlinkedCandidates = useMemo(
    () =>
      allWorkspaceObjects.filter(
        (o) =>
          o.id !== projectObject.id &&
          !linkedObjects.some((lo) => lo.id === o.id),
      ),
    [allWorkspaceObjects, projectObject.id, linkedObjects],
  );

  const handleAttachExisting = async () => {
    if (!attachDocId) return;
    const prevIds = data.attachedPlanIds ?? [];
    if (!prevIds.includes(attachDocId)) {
      const next: ProjectDocumentData = {
        ...data,
        attachedPlanIds: [...prevIds, attachDocId],
      };
      setData(next);
      await persist(next);
      await workspaceService.createRelation(
        { sourceId: projectObject.id, targetId: attachDocId, relationType: 'contains' },
        isGuest,
      );
    }
    setAttachDocId('');
  };

  const handleUnlinkDoc = async (docId: string) => {
    const next: ProjectDocumentData = {
      ...data,
      attachedPlanIds: (data.attachedPlanIds ?? []).filter((id) => id !== docId),
    };
    setData(next);
    await persist(next);
  };

  const handleExportProjectMap = () => {
    if (!onOpenOnCanvas) return;
    const children = fullObjects.filter((o) => o.id !== projectObject.id);
    const cols = Math.max(2, Math.min(3, children.length || 2));
    const rows = Math.max(1, Math.ceil(children.length / cols));
    const frameWidth = Math.max(620, cols * 310 + 60);
    const frameHeight = Math.max(380, rows * 210 + 100);
    const frame = {
      ...buildWorkspaceLinkElement(projectObject, { x: 80, y: 80 }),
      width: frameWidth,
      height: frameHeight,
    };
    const childElements = children.map((child, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      return buildWorkspaceLinkElement(child, {
        x: 110 + col * 305,
        y: 145 + row * 205,
        frameId: frame.id,
      });
    });
    onOpenOnCanvas(`Projekt: ${title}`, [frame, ...childElements], projectObject.id);
  };

  const doneCount = data.checklist.filter((c) => c.done).length;
  const pct = data.checklist.length > 0 ? Math.round((doneCount / data.checklist.length) * 100) : 0;

  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc] text-slate-900">
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-5 py-3 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            ← Wróć
          </button>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
            🗂 Projekt
          </span>
          {saveNote && <span className="text-[11px] font-medium text-emerald-600">✓ {saveNote}</span>}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {onOpenOnCanvas && (
            <button
              type="button"
              onClick={handleExportProjectMap}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50"
            >
              🎨 Mapa na Canvas
            </button>
          )}
          <select
            value={data.status}
            onChange={(e) => {
              const next = { ...data, status: e.target.value as ProjectDocumentData['status'] };
              setData(next);
              void persist(next);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-800 outline-none"
          >
            <option value="planning">Planowanie</option>
            <option value="active">W realizacji</option>
            <option value="review">Przegląd</option>
            <option value="done">Ukończono</option>
          </select>
          <button
            type="button"
            onClick={() => void persist(data, title)}
            className="rounded-xl bg-slate-900 px-3.5 py-1.5 font-semibold text-white hover:bg-slate-800"
          >
            Zapisz
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 p-5 sm:p-6">
        {/* Clean AI Project Editor Bar */}
        <section className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2 shadow-2xs">
          <input
            type="text"
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleAiEditProject();
            }}
            placeholder="Poproś AI o zmianę celu/statusu projektu lub edycję/dodanie kamieni milowych..."
            className="flex-1 bg-transparent text-xs text-slate-900 placeholder:text-slate-400 outline-none"
          />
          <button
            type="button"
            disabled={aiBusy}
            onClick={() => void handleAiEditProject()}
            className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {aiBusy ? 'Przetwarzanie...' : '✨ Edytuj Projekt AI'}
          </button>
        </section>

        {/* Clean White Project Overview */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 flex-1 space-y-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={() => void persist(data, title)}
                className="w-full rounded-lg bg-transparent text-2xl font-bold tracking-tight text-slate-900 outline-none focus:bg-slate-50 focus:px-2"
              />
              <textarea
                rows={2}
                value={data.goal}
                onChange={(e) => setData({ ...data, goal: e.target.value })}
                onBlur={() => void persist(data)}
                placeholder="Opisz główny cel projektu..."
                className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-700 outline-none focus:border-slate-400"
              />
            </div>

            <div className="flex shrink-0 gap-2.5 lg:w-60 lg:flex-col">
              <label className="flex flex-1 flex-col gap-1 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-[11px]">
                <span className="font-medium text-slate-500">Właściciel</span>
                <input
                  type="text"
                  value={data.owner ?? ''}
                  onChange={(e) => setData({ ...data, owner: e.target.value })}
                  onBlur={() => void persist(data)}
                  placeholder="Zespół"
                  className="bg-transparent font-semibold text-slate-900 outline-none"
                />
              </label>
              <label className="flex flex-1 flex-col gap-1 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-[11px]">
                <span className="font-medium text-slate-500">Termin</span>
                <input
                  type="date"
                  value={data.dueDate ?? ''}
                  onChange={(e) => {
                    const next = { ...data, dueDate: e.target.value };
                    setData(next);
                    void persist(next);
                  }}
                  className="bg-transparent font-semibold text-slate-900 outline-none"
                />
              </label>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-3 text-xs">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-slate-900 transition-all" style={{ width: `${pct}%` }} />
            </div>
            <span className="font-semibold text-slate-600">{pct}% ({doneCount}/{data.checklist.length})</span>
          </div>
        </section>

        {/* Clean Minimalist Sub-navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs shadow-xs">
            {[
              { id: 'overview', label: 'Dokumenty i Cele' },
              { id: 'kanban', label: 'Tablica Kanban' },
              { id: 'graph', label: `Graf Semantyczny (${semanticSummary.nodes.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as 'overview' | 'kanban' | 'graph')}
                className={`rounded-lg px-3.5 py-1.5 font-medium transition ${
                  activeTab === tab.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {unlinkedCandidates.length > 0 && (
            <div className="flex items-center gap-1.5 text-xs">
              <select
                value={attachDocId}
                onChange={(e) => setAttachDocId(e.target.value)}
                className="max-w-[230px] rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none"
              >
                <option value="">Podepnij istniejący dokument...</option>
                {unlinkedCandidates.map((cand) => (
                  <option key={cand.id} value={cand.id}>
                    {WORKSPACE_KIND_META[cand.kind].icon} {cand.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!attachDocId}
                onClick={() => void handleAttachExisting()}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40"
              >
                + Podepnij
              </button>
            </div>
          )}
        </div>

        {activeTab === 'kanban' ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <section className="rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-xs">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-bold text-slate-900">Do zrobienia</h3>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600">
                  {data.checklist.filter((c) => !c.done).length}
                </span>
              </div>
              <div className="space-y-2">
                {data.checklist
                  .filter((c) => !c.done)
                  .map((item) => (
                    <label
                      key={item.id}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={false}
                        onChange={() => {
                          const next = {
                            ...data,
                            checklist: data.checklist.map((c) =>
                              c.id === item.id ? { ...c, done: true } : c,
                            ),
                          };
                          setData(next);
                          void persist(next);
                        }}
                        className="h-4 w-4 rounded accent-slate-900"
                      />
                      <span className="font-medium text-slate-800">{item.text}</span>
                    </label>
                  ))}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-xs">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-bold text-slate-900">Powiązane zasoby</h3>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600">
                  {linkedObjects.length}
                </span>
              </div>
              <div className="space-y-2">
                {linkedObjects.map((obj) => {
                  const meta = WORKSPACE_KIND_META[obj.kind];
                  return (
                    <div
                      key={obj.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2.5 hover:border-slate-300"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenWorkspaceObject(obj)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <span className="text-base">{meta.icon}</span>
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-slate-900">{obj.title}</div>
                          <div className="text-[10.5px] text-slate-500">{meta.badge}</div>
                        </div>
                      </button>
                      {(data.attachedPlanIds ?? []).includes(obj.id) && (
                        <button
                          type="button"
                          onClick={() => void handleUnlinkDoc(obj.id)}
                          title="Odepnij"
                          className="rounded px-1.5 py-0.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-xs">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-bold text-slate-900">Ukończone</h3>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700">
                  {data.checklist.filter((c) => c.done).length}
                </span>
              </div>
              <div className="space-y-2">
                {data.checklist
                  .filter((c) => c.done)
                  .map((item) => (
                    <label
                      key={item.id}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-emerald-100 bg-emerald-50/40 p-3"
                    >
                      <input
                        type="checkbox"
                        checked
                        onChange={() => {
                          const next = {
                            ...data,
                            checklist: data.checklist.map((c) =>
                              c.id === item.id ? { ...c, done: false } : c,
                            ),
                          };
                          setData(next);
                          void persist(next);
                        }}
                        className="h-4 w-4 rounded accent-slate-900"
                      />
                      <span className="text-slate-500 line-through">{item.text}</span>
                    </label>
                  ))}
              </div>
            </section>
          </div>
        ) : activeTab === 'graph' ? (
          <section className="grid grid-cols-1 gap-5 rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-xs md:grid-cols-2">
            <div>
              <h2 className="mb-1 text-sm font-bold text-slate-900">
                Węzły wiedzy projektu ({semanticSummary.nodes.length})
              </h2>
              <p className="mb-3 text-[11px] text-slate-500">
                Automatyczna ekstrakcja relacji i encji ze wszystkich podpiętych dokumentów.
              </p>
              <div className="max-h-96 space-y-1.5 overflow-y-auto">
                {semanticSummary.nodes.map((n) => (
                  <div key={n.id} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
                    <div className="font-semibold text-slate-900">{n.label}</div>
                    <div className="text-[10.5px] text-slate-500">
                      {n.category} · {n.type}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h2 className="mb-1 text-sm font-bold text-slate-900">
                Relacje i zależności ({semanticSummary.edges.length})
              </h2>
              <p className="mb-3 text-[11px] text-slate-500">
                Powiązania strukturalne pomiędzy obiektami Workspace.
              </p>
              <div className="max-h-96 space-y-1.5 overflow-y-auto">
                {semanticSummary.edges.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-slate-500">
                    Podepnij kolejne dokumenty lub utwórz zasoby w projekcie, aby rozbudować graf.
                  </p>
                ) : (
                  semanticSummary.edges.map((e) => {
                    const fromNode = semanticSummary.nodes.find((n) => n.id === e.sourceNodeId);
                    const toNode = semanticSummary.nodes.find((n) => n.id === e.targetNodeId);
                    return (
                      <div key={e.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-[11px]">
                        <span className="truncate font-medium text-slate-800">{fromNode?.label ?? e.sourceNodeId}</span>
                        <span className="shrink-0 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                          {e.label || e.relation}
                        </span>
                        <span className="truncate font-medium text-slate-800">{toNode?.label ?? e.targetNodeId}</span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </section>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            {/* Linked Documents */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-xs">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">Dokumenty projektu ({linkedObjects.length})</h2>
                <div className="flex flex-wrap gap-1.5">
                  {(['note', 'database', 'canvas', 'ide', 'keep'] as WorkspaceObjectKind[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => onCreateChildInProject(k, projectObject.id)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                    >
                      + {WORKSPACE_KIND_META[k].badge}
                    </button>
                  ))}
                </div>
              </div>

              {linkedObjects.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-slate-500">
                  Dodaj pierwszy dokument przyciskami powyżej.
                </p>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {linkedObjects.map((obj) => {
                    const meta = WORKSPACE_KIND_META[obj.kind];
                    return (
                      <button
                        key={obj.id}
                        type="button"
                        onClick={() => onOpenWorkspaceObject(obj)}
                        className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-slate-300 hover:bg-slate-50"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-base">
                          {meta.icon}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold text-slate-900">{obj.title}</div>
                          <div className="text-[11px] text-slate-500">
                            {meta.badge} · {formatSummaryStat(obj)}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Milestones */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-xs">
              <h2 className="mb-3 text-sm font-bold text-slate-900">Kamienie milowe</h2>
              <div className="space-y-1.5">
                {data.checklist.map((item) => (
                  <div key={item.id} className="group flex items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2">
                    <input
                      type="checkbox"
                      checked={item.done}
                      onChange={() => {
                        const next = {
                          ...data,
                          checklist: data.checklist.map((c) => (c.id === item.id ? { ...c, done: !c.done } : c)),
                        };
                        setData(next);
                        void persist(next);
                      }}
                      className="h-4 w-4 rounded accent-slate-900"
                    />
                    <span className={`flex-1 ${item.done ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                      {item.text}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = {
                          ...data,
                          checklist: data.checklist.filter((c) => c.id !== item.id),
                        };
                        setData(next);
                        void persist(next);
                      }}
                      className="text-slate-400 opacity-0 group-hover:opacity-100 hover:text-rose-600"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={newTask}
                  onChange={(e) => setNewTask(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newTask.trim()) {
                      const next = {
                        ...data,
                        checklist: [...data.checklist, { id: makeLocalId('pchk'), text: newTask.trim(), done: false }],
                      };
                      setData(next);
                      setNewTask('');
                      void persist(next);
                    }
                  }}
                  placeholder="Nowy kamień milowy..."
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-slate-400"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newTask.trim()) return;
                    const next = {
                      ...data,
                      checklist: [...data.checklist, { id: makeLocalId('pchk'), text: newTask.trim(), done: false }],
                    };
                    setData(next);
                    setNewTask('');
                    void persist(next);
                  }}
                  className="rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800"
                >
                  Dodaj
                </button>
              </div>
            </section>
          </div>

          <aside className="rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-xs">
            <h2 className="text-sm font-bold text-slate-900">Graf semantyczny</h2>
            <p className="mt-1 mb-3 text-[11px] text-slate-500">
              {semanticSummary.nodes.length} węzłów · {semanticSummary.edges.length} relacji
            </p>
            <div className="max-h-96 space-y-1.5 overflow-y-auto">
              {semanticSummary.nodes.map((n) => (
                <div key={n.id} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
                  <div className="font-semibold text-slate-900">{n.label}</div>
                  <div className="text-[10.5px] text-slate-500">
                    {n.category} · {n.type}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        </div>
        )}
      </main>
    </div>
  );
}
