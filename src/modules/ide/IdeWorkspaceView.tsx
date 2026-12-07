import { useEffect, useMemo, useState } from 'react';
import type { BaseElement } from '../../canvas/core/types';
import { VirtualProjectManager } from '../../code/VirtualProjectManager';
import { buildWorkspaceContextPacket } from '../../core/context/ContextEngine';
import { useSaveShortcutAndUnloadGuard, useToastState } from '../../utils/useWorkspaceModuleUX';
import type {
  IdeProjectData,
  IdeProjectFile,
  WorkspaceObject,
  WorkspaceObjectSummary,
} from '../../core/objects/WorkspaceObjects';
import { workspaceService } from '../../services/workspaceService';
import {
  analyzeIdeProjectDiagnostics,
  buildIsolatedIdeRuntimePreview,
  createDefaultIdeProjectData,
  createIdeGitCommit,
  generateIdeCodePatchWithAi,
  type IdeAiPatchProposal,
} from './ideEngine';

interface IdeWorkspaceViewProps {
  ideObject: WorkspaceObject<IdeProjectData>;
  allWorkspaceObjects: WorkspaceObjectSummary[];
  isGuest: boolean;
  userName: string;
  onBack: () => void;
  onSavedObject: (updated: WorkspaceObject<IdeProjectData>) => void;
  onOpenOnCanvas: (title: string, elements: BaseElement[], sourceIdeId: string) => void;
  onOpenWorkspaceObject: (summary: WorkspaceObjectSummary) => void;
}

export function IdeWorkspaceView({
  ideObject,
  allWorkspaceObjects,
  isGuest,
  userName,
  onBack,
  onSavedObject,
  onOpenOnCanvas,
  onOpenWorkspaceObject,
}: IdeWorkspaceViewProps) {
  const [title, setTitle] = useState(ideObject.title);
  const [data, setData] = useState<IdeProjectData>(() =>
    ideObject.data?.files && Object.keys(ideObject.data.files).length > 0
      ? ideObject.data
      : createDefaultIdeProjectData(ideObject.title),
  );
  const [openTabs, setOpenTabs] = useState<string[]>(() => {
    const initial = ideObject.data?.activeFilePath || Object.keys(ideObject.data?.files ?? {})[0];
    return initial ? [initial] : ['src/App.tsx'];
  });
  const [fileSearch, setFileSearch] = useState('');
  const [bottomTab, setBottomTab] = useState<'terminal' | 'diagnostics' | 'git'>('terminal');
  const [attachModalOpen, setAttachModalOpen] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [addingFile, setAddingFile] = useState(false);
  const [commitMsg, setCommitMsg] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [pendingProposal, setPendingProposal] = useState<IdeAiPatchProposal | null>(null);
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving'>('saved');
  const { toast, showToast } = useToastState(2500);

  useSaveShortcutAndUnloadGuard({
    isDirty: saveState === 'dirty',
    onSave: () => {
      void persist();
    },
  });

  useEffect(() => {
    setTitle(ideObject.title);
    const nextData =
      ideObject.data?.files && Object.keys(ideObject.data.files).length > 0
        ? ideObject.data
        : createDefaultIdeProjectData(ideObject.title);
    setData(nextData);
    const active = nextData.activeFilePath || Object.keys(nextData.files)[0];
    setOpenTabs(active ? [active] : []);
    setSaveState('saved');
  }, [ideObject.id]);

  const persist = async (nextData = data, nextTitle = title, saveVersion = false) => {
    setSaveState('saving');
    try {
      const updated = (await workspaceService.updateObject(
        ideObject.id,
        { title: nextTitle, data: nextData, saveVersion },
        isGuest,
      )) as WorkspaceObject<IdeProjectData>;
      setSaveState('saved');
      onSavedObject(updated);
      if (saveVersion) showToast(`Zapisano projekt IDE (v${updated.version})`);
    } catch (err) {
      setSaveState('dirty');
      showToast(err instanceof Error ? err.message : 'Błąd zapisu IDE');
    }
  };

  const activeFile = data.files[data.activeFilePath] ?? Object.values(data.files)[0];

  const selectFileTab = (path: string) => {
    setData((prev) => ({ ...prev, activeFilePath: path }));
    setOpenTabs((prev) => (prev.includes(path) ? prev : [...prev, path]));
  };

  const closeFileTab = (path: string) => {
    const nextTabs = openTabs.filter((p) => p !== path);
    setOpenTabs(nextTabs);
    if (data.activeFilePath === path && nextTabs.length > 0) {
      setData((prev) => ({ ...prev, activeFilePath: nextTabs[nextTabs.length - 1] }));
    }
  };

  const filteredFiles = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    return Object.values(data.files)
      .filter((f) => !q || f.path.toLowerCase().includes(q) || f.content.toLowerCase().includes(q))
      .sort((a, b) => a.path.localeCompare(b.path));
  }, [data.files, fileSearch]);

  const diagnostics = useMemo(() => analyzeIdeProjectDiagnostics(data.files), [data.files]);
  const preview = useMemo(() => buildIsolatedIdeRuntimePreview(data), [data]);

  const attachedPlanDocs = allWorkspaceObjects.filter((o) =>
    (data.attachedPlanIds ?? []).includes(o.id),
  );

  const handleRunProject = () => {
    const res = buildIsolatedIdeRuntimePreview(data);
    setData((prev) => ({
      ...prev,
      terminalLogs: [...res.logs, ...(prev.terminalLogs ?? [])].slice(0, 60),
    }));
    setBottomTab(res.diagnostics.some((d) => d.severity === 'error') ? 'diagnostics' : 'terminal');
    showToast(
      res.diagnostics.some((d) => d.severity === 'error')
        ? `Wykryto ${res.diagnostics.filter((d) => d.severity === 'error').length} błędów AST`
        : 'Uruchomiono izolowany podgląd Runtime ✓',
    );
  };

  const handleCreateFile = (presetPath?: string, presetContent?: string) => {
    const clean = (presetPath ?? newFileName).trim();
    if (!clean) return;
    const ext = clean.split('.').pop()?.toLowerCase();
    const lang: IdeProjectFile['language'] =
      ext === 'css'
        ? 'css'
        : ext === 'html'
          ? 'html'
          : ext === 'json'
            ? 'json'
            : ext === 'md'
              ? 'md'
              : ext === 'ts'
                ? 'ts'
                : 'tsx';
    const baseName = clean.split('/').pop()?.replace(/\.[^.]+$/, '') || 'NewComponent';
    const defaultContent =
      presetContent ??
      (lang === 'tsx'
        ? `export function ${baseName}() {\n  return (\n    <section className="card">\n      <h2>${baseName}</h2>\n    </section>\n  );\n}\n`
        : lang === 'css'
          ? `.card {\n  padding: 16px;\n  border: 1px solid #e2e8f0;\n  border-radius: 12px;\n}\n`
          : '');
    const nextFile: IdeProjectFile = {
      path: clean,
      language: lang,
      content: defaultContent,
      updatedAt: Date.now(),
    };
    setData((prev) => ({
      ...prev,
      files: { ...prev.files, [clean]: nextFile },
      activeFilePath: clean,
    }));
    setOpenTabs((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
    setNewFileName('');
    setAddingFile(false);
    setSaveState('dirty');
  };

  const handleRunAiDeveloper = async () => {
    const prompt = aiPrompt.trim() || 'Zaimplementuj funkcję zgodnie z podpiętym planem';
    setAiBusy(true);
    try {
      let planContextText = '';
      if ((data.attachedPlanIds ?? []).length > 0) {
        const loaded = await workspaceService.loadFullContextObjects(data.attachedPlanIds, isGuest);
        planContextText = buildWorkspaceContextPacket({
          sourceObjects: loaded.objects,
          canvases: loaded.canvases,
        }).promptText;
      }
      const proposal = await generateIdeCodePatchWithAi({
        prompt,
        data,
        planContextText,
        preferOnline: true,
      });
      setPendingProposal(proposal);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Nie udało się połączyć z AI.';
      setData((prev) => ({
        ...prev,
        terminalLogs: [`[AI ERROR] ${msg}`, ...(prev.terminalLogs ?? [])].slice(0, 60),
      }));
      showToast(msg);
    } finally {
      setAiBusy(false);
    }
  };

  const handleAcceptProposal = () => {
    if (!pendingProposal) return;
    const nextFiles = { ...data.files };
    let nextActive = data.activeFilePath;
    for (const upd of pendingProposal.fileUpdates) {
      nextFiles[upd.path] = {
        path: upd.path,
        language: upd.language,
        content: upd.after,
        updatedAt: Date.now(),
      };
      nextActive = upd.path;
    }
    const nextData: IdeProjectData = {
      ...data,
      files: nextFiles,
      activeFilePath: nextActive,
      terminalLogs: [
        `[AI Developer] Zastosowano zmiany w ${pendingProposal.fileUpdates.map((u) => u.path).join(', ')}`,
        ...(data.terminalLogs ?? []),
      ].slice(0, 60),
    };
    setData(nextData);
    setOpenTabs((prev) => (prev.includes(nextActive) ? prev : [...prev, nextActive]));
    setPendingProposal(null);
    setAiPrompt('');
    setSaveState('dirty');
    void persist(nextData, title, true);
  };

  const handleSyncToCanvas = () => {
    if (!activeFile || (activeFile.language !== 'tsx' && activeFile.language !== 'html')) {
      showToast('Wybierz plik .tsx lub .html aby zsynchronizować z Canvas');
      return;
    }
    const vpm = new VirtualProjectManager();
    const res = vpm.importSource({
      filePath: activeFile.path,
      source: activeFile.content,
      language: activeFile.language === 'html' ? 'html' : 'tsx',
    });
    onOpenOnCanvas(`IDE: ${activeFile.path}`, res.elements, ideObject.id);
  };

  const linesCount = (activeFile?.content ?? '').split('\n').length;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#f8fafc] text-slate-900">
      {/* Clean White Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            ← Wróć
          </button>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
            💻 Studio IDE
          </span>
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setSaveState('dirty');
            }}
            onBlur={() => void persist(data, title, false)}
            className="rounded-lg bg-transparent px-2 py-1 text-sm font-bold text-slate-900 outline-none focus:bg-slate-100"
          />
          <span
            className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
              saveState === 'dirty'
                ? 'bg-amber-50 text-amber-700'
                : saveState === 'saving'
                  ? 'bg-slate-100 text-slate-600'
                  : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            {saveState === 'saving' ? 'Zapisywanie...' : saveState === 'dirty' ? '● Niezapisane' : `✓ v${ideObject.version}`}
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={handleRunProject}
            className="rounded-xl bg-emerald-600 px-3.5 py-1.5 font-semibold text-white hover:bg-emerald-500"
          >
            ▶ Run
          </button>
          <button
            type="button"
            onClick={handleSyncToCanvas}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50"
          >
            🎨 AST → Canvas
          </button>
          <button
            type="button"
            onClick={() => void persist(data, title, true)}
            className="rounded-xl bg-slate-900 px-3.5 py-1.5 font-semibold text-white hover:bg-slate-800"
          >
            Zapisz
          </button>
        </div>
      </header>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* 3-Column White IDE Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT: FILES + SEARCH + PLAN */}
        <aside className="flex w-64 shrink-0 flex-col justify-between overflow-y-auto border-r border-slate-200 bg-[#f9fafb] p-3 text-xs">
          <div className="space-y-4">
            {/* FILES */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <span>Pliki ({Object.keys(data.files).length})</span>
                <button
                  type="button"
                  onClick={() => setAddingFile((p) => !p)}
                  className="rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-slate-800"
                >
                  + Plik
                </button>
              </div>
              <input
                type="search"
                value={fileSearch}
                onChange={(e) => setFileSearch(e.target.value)}
                placeholder="Szukaj w plikach..."
                className="mb-2 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-400"
              />
              {addingFile && (
                <div className="mb-2 space-y-1.5 rounded-xl border border-slate-200 bg-white p-2">
                  <div className="flex gap-1">
                    <input
                      type="text"
                      autoFocus
                      value={newFileName}
                      onChange={(e) => setNewFileName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCreateFile();
                      }}
                      placeholder="src/Widget.tsx"
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-900 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleCreateFile()}
                      className="rounded-lg bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-white"
                    >
                      OK
                    </button>
                  </div>
                  <div className="flex gap-1 text-[10px]">
                    <button
                      type="button"
                      onClick={() => handleCreateFile(`src/Widget${Object.keys(data.files).length + 1}.tsx`)}
                      className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-slate-600 hover:bg-slate-100"
                    >
                      + TSX
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCreateFile(`src/theme${Object.keys(data.files).length + 1}.css`)}
                      className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-slate-600 hover:bg-slate-100"
                    >
                      + CSS
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-0.5">
                {filteredFiles.map((f) => (
                  <div
                    key={f.path}
                    className={`group flex items-center justify-between rounded-lg px-2 py-1.5 ${
                      data.activeFilePath === f.path
                        ? 'bg-slate-900 font-semibold text-white'
                        : 'text-slate-700 hover:bg-slate-200/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => selectFileTab(f.path)}
                      className="min-w-0 flex-1 truncate text-left font-mono text-[11px]"
                    >
                      {f.path}
                    </button>
                    {Object.keys(data.files).length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const rest = { ...data.files };
                          delete rest[f.path];
                          const nextPath =
                            data.activeFilePath === f.path ? Object.keys(rest)[0] : data.activeFilePath;
                          setData((prev) => ({ ...prev, files: rest, activeFilePath: nextPath }));
                          setOpenTabs((prev) => prev.filter((t) => t !== f.path));
                          setSaveState('dirty');
                        }}
                        className="opacity-0 text-[10px] text-rose-500 group-hover:opacity-100"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* PLAN */}
            <div className="border-t border-slate-200 pt-3">
              <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <span>PLAN ({attachedPlanDocs.length})</span>
                <button
                  type="button"
                  onClick={() => setAttachModalOpen((p) => !p)}
                  className="text-[10.5px] font-semibold text-indigo-600 hover:underline"
                >
                  + Podepnij
                </button>
              </div>
              <div className="space-y-1">
                {attachedPlanDocs.length === 0 ? (
                  <p className="text-[11px] text-slate-400">
                    Podepnij Notatkę, Bazę lub Canvas jako plan dla AI Developera.
                  </p>
                ) : (
                  attachedPlanDocs.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenWorkspaceObject(doc)}
                        className="min-w-0 flex-1 truncate text-left font-medium text-slate-800 hover:underline"
                      >
                        {doc.icon || '📄'} {doc.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setData((prev) => ({
                            ...prev,
                            attachedPlanIds: (prev.attachedPlanIds ?? []).filter((id) => id !== doc.id),
                          }));
                          setSaveState('dirty');
                        }}
                        className="text-slate-400 hover:text-rose-600"
                      >
                        ✕
                      </button>
                    </div>
                  ))
                )}
              </div>

              {attachModalOpen && (
                <div className="mt-2 max-h-44 space-y-1 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
                  {allWorkspaceObjects
                    .filter((o) => o.id !== ideObject.id)
                    .map((o) => {
                      const active = (data.attachedPlanIds ?? []).includes(o.id);
                      return (
                        <label key={o.id} className="flex cursor-pointer items-center gap-1.5 text-[11px]">
                          <input
                            type="checkbox"
                            checked={active}
                            onChange={() => {
                              setData((prev) => {
                                const cur = prev.attachedPlanIds ?? [];
                                return {
                                  ...prev,
                                  attachedPlanIds: active
                                    ? cur.filter((x) => x !== o.id)
                                    : [...cur, o.id],
                                };
                              });
                              setSaveState('dirty');
                            }}
                            className="accent-slate-900"
                          />
                          <span className="truncate text-slate-800">{o.title}</span>
                          <span className="ml-auto text-[9px] uppercase text-slate-400">{o.kind}</span>
                        </label>
                      );
                    })}
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-slate-200 pt-2 text-[10px] text-slate-400">
            TSX AST · {diagnostics.length} diagnostyk · {(data.commits ?? []).length} commitów
          </div>
        </aside>

        {/* CENTER: TABS + EDITOR + TERMINAL */}
        <section className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white">
          {/* Open File Tabs */}
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-2 pt-1.5 text-xs">
            <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
              {openTabs.map((tabPath) => {
                const isActive = data.activeFilePath === tabPath;
                return (
                  <div
                    key={tabPath}
                    className={`flex items-center gap-1.5 rounded-t-lg border border-b-0 px-3 py-1 font-mono text-[11px] ${
                      isActive
                        ? 'border-slate-200 bg-white font-semibold text-slate-900'
                        : 'border-transparent text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <button type="button" onClick={() => selectFileTab(tabPath)} className="truncate">
                      {tabPath}
                    </button>
                    {openTabs.length > 1 && (
                      <button
                        type="button"
                        onClick={() => closeFileTab(tabPath)}
                        className="text-[10px] text-slate-400 hover:text-slate-900"
                      >
                        ×
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <span className="shrink-0 pr-2 text-[11px] text-slate-400">
              {linesCount} linii · {activeFile?.language.toUpperCase()}
            </span>
          </div>

          <div className="flex min-h-0 flex-1 bg-white">
            <div className="select-none overflow-hidden border-r border-slate-100 bg-slate-50/70 px-3 py-3 text-right font-mono text-[11px] leading-[1.6] text-slate-400">
              {Array.from({ length: Math.max(1, linesCount) }, (_, idx) => (
                <div key={idx}>{idx + 1}</div>
              ))}
            </div>
            <textarea
              spellCheck={false}
              value={activeFile?.content ?? ''}
              onChange={(e) => {
                if (!activeFile) return;
                const val = e.target.value;
                setData((prev) => ({
                  ...prev,
                  files: {
                    ...prev.files,
                    [activeFile.path]: { ...activeFile, content: val, updatedAt: Date.now() },
                  },
                }));
                setSaveState('dirty');
              }}
              className="h-full min-w-0 flex-1 resize-none bg-transparent p-3 font-mono text-[12px] leading-[1.6] text-slate-900 outline-none"
            />
          </div>

          {/* Bottom Terminal / Diagnostics / Git */}
          <div className="flex h-48 shrink-0 flex-col border-t border-slate-200 bg-[#f9fafb]">
            <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-1.5 text-[11px]">
              {(
                [
                  { id: 'terminal', label: 'Terminal' },
                  { id: 'diagnostics', label: `Diagnostyka AST (${diagnostics.length})` },
                  { id: 'git', label: `Git (${(data.commits ?? []).length})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setBottomTab(t.id)}
                  className={`rounded-md px-2.5 py-0.5 font-semibold ${
                    bottomTab === t.id ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-y-auto p-3 font-mono text-[11px]">
              {bottomTab === 'terminal' &&
                (data.terminalLogs ?? []).map((line, i) => (
                  <div key={i} className={line.includes('[ERROR]') ? 'text-rose-600' : 'text-slate-700'}>
                    {line}
                  </div>
                ))}
              {bottomTab === 'diagnostics' &&
                (diagnostics.length === 0 ? (
                  <div className="text-emerald-700">✓ Brak błędów składniowych lub niezamkniętych tagów AST.</div>
                ) : (
                  diagnostics.map((d, idx) => (
                    <div key={idx} className={d.severity === 'error' ? 'text-rose-600' : 'text-amber-700'}>
                      [{d.severity.toUpperCase()}] {d.filePath}:{d.line}:{d.column} — {d.message}
                    </div>
                  ))
                ))}
              {bottomTab === 'git' && (
                <div className="space-y-2 font-sans text-xs">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={commitMsg}
                      onChange={(e) => setCommitMsg(e.target.value)}
                      placeholder="Opis commita..."
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = createIdeGitCommit(data, commitMsg, userName);
                        setData(next);
                        setCommitMsg('');
                        void persist(next, title, true);
                      }}
                      className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white"
                    >
                      Commit
                    </button>
                  </div>
                  {(data.commits ?? []).map((c) => (
                    <div key={c.id} className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                      <div>
                        <div className="font-semibold text-slate-900">{c.message}</div>
                        <div className="text-[10px] text-slate-400">
                          {c.author} · {c.createdAt}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const restoredFiles: Record<string, IdeProjectFile> = { ...data.files };
                          for (const [path, content] of Object.entries(c.filesSnapshot)) {
                            const prev = restoredFiles[path];
                            restoredFiles[path] = {
                              path,
                              language: prev?.language ?? 'tsx',
                              content,
                              updatedAt: Date.now(),
                            };
                          }
                          setData((prev) => ({ ...prev, files: restoredFiles }));
                          setSaveState('dirty');
                          showToast(`Przywrócono pliki z commita "${c.message}"`);
                        }}
                        className="rounded border border-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Przywróć
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* RIGHT: PREVIEW + AI DEVELOPER */}
        <aside className="flex w-96 shrink-0 flex-col border-l border-slate-200 bg-[#f9fafb]">
          <div className="flex h-1/2 flex-col border-b border-slate-200">
            <div className="border-b border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-600">
              Izolowany Runtime Preview (Sandbox)
            </div>
            <iframe
              title="IDE Isolated Preview"
              sandbox=""
              referrerPolicy="no-referrer"
              srcDoc={preview.srcDoc}
              className="h-full w-full flex-1 bg-white"
            />
          </div>

          <div className="flex h-1/2 flex-col justify-between p-3.5 text-xs">
            <div className="space-y-2 overflow-y-auto">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">✨ AI Developer</span>
                <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                  {attachedPlanDocs.length} źródeł planu
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Opisz zmianę — AI wykorzysta podpięte plany i pokaże podgląd diff przed zapisem.
              </p>

              {pendingProposal && (
                <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5">
                  <div className="font-bold text-amber-900">
                    Podgląd Diff AI ({pendingProposal.fileUpdates.length} plików)
                  </div>
                  <div className="text-[11px] text-slate-700">{pendingProposal.summary}</div>
                  {pendingProposal.fileUpdates.map((u) => (
                    <div key={u.path} className="rounded-lg border border-slate-200 bg-white p-2 font-mono text-[10px]">
                      <div className="font-semibold text-emerald-700">
                        {u.isNew ? '+ NOWY' : '~ ZMIANA'}: {u.path} ({u.after.split('\n').length} linii)
                      </div>
                      <pre className="mt-1 max-h-20 overflow-hidden text-slate-600">
                        {u.after.split('\n').slice(0, 6).join('\n')}
                      </pre>
                    </div>
                  ))}
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={handleAcceptProposal}
                      className="flex-1 rounded-lg bg-slate-900 py-1.5 font-semibold text-white hover:bg-slate-800"
                    >
                      Zatwierdź zmiany
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingProposal(null)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-600"
                    >
                      Odrzuć
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-2 space-y-2">
              <textarea
                rows={3}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Zaimplementuj funkcję zgodnie z podpiętym planem..."
                className="w-full resize-none rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-400"
              />
              <button
                type="button"
                disabled={aiBusy}
                onClick={() => void handleRunAiDeveloper()}
                className="w-full rounded-xl bg-slate-900 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {aiBusy ? 'Generowanie z planem...' : '✨ Generuj kod'}
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
