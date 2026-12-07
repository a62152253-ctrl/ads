import { useEffect, useMemo, useState } from 'react';
import type { CanvasEngine } from '../canvas/core/CanvasEngine';
import type { BaseElement, CommandSource, ThemeMode } from '../canvas/core/types';
import type { RecoveryDraftSummary } from '../canvas/persistence/LocalSceneStorage';
import type { AutosaveStatus } from '../canvas/persistence/AutosaveManager';
import {
  buildResponsivePreviewSrcDoc,
  type CodeConflict,
  type ViewportPreset,
} from '../code/CodeAstEngine';
import { VirtualProjectManager } from '../code/VirtualProjectManager';
import { SemanticGraphEngine } from '../semantic/SemanticGraphEngine';
import {
  SEMANTIC_RELATIONS,
  type ImpactAnalysisReport,
  type ImpactedNodeDetail,
  type SemanticRelationType,
} from '../semantic/SemanticTypes';
import {
  VersionControlEngine,
  type ThreeWayMergeResult,
} from '../versioning/VersionControlEngine';
import {
  COPILOT_MODES,
  CopilotEngine,
  type CopilotMode,
  type CopilotSuggestion,
} from '../intelligence/copilot/CopilotEngine';
import {
  AiBenchmarkSuite,
  type BenchmarkSuiteReport,
} from '../intelligence/benchmark/AiBenchmarkSuite';
import { SemanticCanvasMemory } from '../intelligence/memory/SemanticCanvasMemory';
import { applyPartialDiffSelection, type AiDiffSummary } from '../intelligence/diff/AiDiffPreview';
import { AiDiffPreviewModal } from '../canvas/ui/AiDiffPreviewModal';
import { isActiveAiProviderReady } from '../canvas/ai/puterAiClient';
import {
  SIMULATION_MODES,
  SimulationEngine,
  type SimulationMode,
} from '../simulation/SimulationEngine';
import {
  BUILTIN_WORKFLOW_TEMPLATES,
  WorkflowEngine,
  type WorkflowExecution,
} from '../workflows/WorkflowEngine';
import {
  PluginSandboxRuntime,
  type MarketplacePluginEntry,
} from '../plugins/PluginSdkRuntime';
import type { StudioModeId } from './StudioTypes';

export interface StudioWorkspaceProps {
  mode: StudioModeId;
  engine: CanvasEngine;
  elements: BaseElement[];
  selectedIds: string[];
  theme: ThemeMode;
  userName: string;
  autosaveStatus: AutosaveStatus;
  recoveryDrafts: RecoveryDraftSummary[];
  onRestoreRecoveryDraft: (key: string) => void;
  onDismissRecoveryModal: () => void;
  recoveryModalOpen: boolean;
  inlineCopilotOpen: boolean;
  onCloseInlineCopilot: () => void;
  onToast: (msg: string) => void;
  onCloseStudioPanel: () => void;
  vcsEngine: VersionControlEngine;
  semanticEngine: SemanticGraphEngine;
  codeManager: VirtualProjectManager;
  copilotEngine: CopilotEngine;
  simEngine: SimulationEngine;
  workflowEngine: WorkflowEngine;
  pluginRuntime: PluginSandboxRuntime;
}

export function StudioModePanels(props: StudioWorkspaceProps) {
  const {
    mode,
    engine,
    elements,
    selectedIds,
    theme,
    userName,
    autosaveStatus,
    recoveryDrafts,
    recoveryModalOpen,
    onRestoreRecoveryDraft,
    onDismissRecoveryModal,
    inlineCopilotOpen,
    onCloseInlineCopilot,
    onToast,
    onCloseStudioPanel,
    vcsEngine,
    semanticEngine,
    codeManager,
    copilotEngine,
    simEngine,
    workflowEngine,
    pluginRuntime,
  } = props;

  const isDark = theme === 'dark';
  const cardCls = isDark
    ? 'border-slate-700/80 bg-[#181822]/95 text-slate-100'
    : 'border-slate-200 bg-white/95 text-slate-900';
  const subCardCls = isDark
    ? 'border-slate-700/60 bg-[#11121a]'
    : 'border-slate-200 bg-slate-50';

  const commitElementsViaEngine = (
    nextElements: BaseElement[],
    label: string,
    source: CommandSource,
    selectedAfter?: string[],
  ) => {
    engine.commitAtomicScene({
      elements: nextElements,
      selectedIds: selectedAfter,
      label,
      source,
      actorId: userName,
    });
  };

  // --- CODE STUDIO STATE ---
  const [codeTick, setCodeTick] = useState(0);
  const [viewportPreset, setViewportPreset] = useState<ViewportPreset>('desktop');
  const [customWidth, setCustomWidth] = useState(960);
  const [codeConflicts, setCodeConflicts] = useState<CodeConflict[]>([]);
  const activeCodeFile = codeManager.getFile();
  const astSummary = useMemo(() => codeManager.inspectActiveAst(), [codeManager, codeTick]);
  const exportedSnapshot = useMemo(
    () => codeManager.exportProjectSnapshot(elements),
    [codeManager, elements],
  );
  const previewDoc = useMemo(
    () =>
      buildResponsivePreviewSrcDoc({
        html: activeCodeFile?.language === 'html' ? activeCodeFile.content : exportedSnapshot.html,
        css: exportedSnapshot.css,
        viewportPreset,
        customWidth,
      }),
    [activeCodeFile, exportedSnapshot, viewportPreset, customWidth],
  );

  // --- SEMANTIC GRAPH STATE ---
  const [graphTick, setGraphTick] = useState(0);
  const [selectedSemNodeId, setSelectedSemNodeId] = useState<string>('');
  const [impactReport, setImpactReport] = useState<ImpactAnalysisReport | null>(null);
  const [propFieldName, setPropFieldName] = useState('avatar_url: string');
  const [newEdgeTargetId, setNewEdgeTargetId] = useState('');
  const [newEdgeRelation, setNewEdgeRelation] = useState<SemanticRelationType>('depends_on');

  useEffect(() => {
    if (mode === 'graph') {
      semanticEngine.syncFromScene(elements);
      setGraphTick((t) => t + 1);
    }
  }, [mode, elements, semanticEngine]);

  const semNodes = useMemo(() => semanticEngine.getAllNodes(), [semanticEngine, graphTick]);
  const semEdges = useMemo(() => semanticEngine.getAllEdges(), [semanticEngine, graphTick]);
  const semIssues = useMemo(
    () => semanticEngine.validateGraph(elements),
    [semanticEngine, elements, graphTick],
  );

  // --- SIMULATION STATE ---
  const [simMode, setSimMode] = useState<SimulationMode>(() => simEngine.getMode());
  const [simSnap, setSimSnap] = useState(() => simEngine.getCurrentSnapshot());
  const [simRps, setSimRps] = useState(140);

  // --- WORKFLOW STATE ---
  const [wfExec, setWfExec] = useState<WorkflowExecution | null>(null);
  const [selectedWfId, setSelectedWfId] = useState(BUILTIN_WORKFLOW_TEMPLATES[0].id);

  // --- VCS HISTORY STATE ---
  const [vcsTick, setVcsTick] = useState(0);
  const [commitMessage, setCommitMessage] = useState('');
  const [newBranchName, setNewBranchName] = useState('');
  const [mergeSourceBranch, setMergeSourceBranch] = useState('');
  const [pendingMerge, setPendingMerge] = useState<ThreeWayMergeResult | null>(null);
  const [conflictChoiceMap, setConflictChoiceMap] = useState<
    Record<string, 'ours' | 'theirs' | 'delete'>
  >({});
  const [diffFromId, setDiffFromId] = useState<string>('');
  const [diffToId, setDiffToId] = useState<string>('');

  const branches = useMemo(() => vcsEngine.listBranches(), [vcsEngine, vcsTick]);
  const commits = useMemo(() => vcsEngine.listCommits(), [vcsEngine, vcsTick]);
  const activeBranch = vcsEngine.getCurrentBranch();
  const visualDiff = useMemo(() => {
    if (!diffToId) return null;
    return vcsEngine.computeVisualDiff(diffFromId || null, diffToId);
  }, [vcsEngine, diffFromId, diffToId, vcsTick]);

  // --- COPILOT & AI BENCHMARK STATE ---
  const [copilotMode, setCopilotMode] = useState<CopilotMode>(() => copilotEngine.getMode());
  const [copilotWatchOptIn, setCopilotWatchOptIn] = useState(false);
  const [watchSuggestions, setWatchSuggestions] = useState<CopilotSuggestion[]>([]);
  const [inlinePrompt, setInlinePrompt] = useState('');
  const [inlineDiff, setInlineDiff] = useState<AiDiffSummary | null>(null);
  const [benchReport, setBenchReport] = useState<BenchmarkSuiteReport | null>(null);
  const [benchRunning, setBenchRunning] = useState(false);

  const semanticMemoryPreview = useMemo(() => {
    const mem = new SemanticCanvasMemory();
    mem.syncFromScene(elements);
    return mem.getAllEntries();
  }, [elements]);

  useEffect(() => {
    if (copilotMode === 'watch' && (mode === 'ai' || copilotWatchOptIn)) {
      copilotEngine.scheduleWatchAnalysis(
        elements,
        selectedIds,
        setWatchSuggestions,
        450,
        semanticEngine,
      );
    } else {
      setWatchSuggestions([]);
    }
  }, [elements, selectedIds, copilotMode, copilotWatchOptIn, mode, copilotEngine, semanticEngine]);

  // --- PLUGINS & MARKETPLACE STATE ---
  const [pluginTick, setPluginTick] = useState(0);
  const [consentEntry, setConsentEntry] = useState<MarketplacePluginEntry | null>(null);
  const marketplaceEntries = useMemo(
    () => pluginRuntime.listMarketplace(),
    [pluginRuntime, pluginTick],
  );

  const showSideStudioPanel =
    mode !== 'draw' && mode !== 'design' && mode !== 'simulate';

  return (
    <>
      {/* Storage Quota / WAL Unsaved Alert Banner */}
      {autosaveStatus.state === 'error' && autosaveStatus.errorMessage && (
        <div className="fixed bottom-16 left-1/2 z-[1200] flex -translate-x-1/2 items-center gap-3 rounded-xl border border-rose-500/60 bg-rose-950/95 px-4 py-2 text-xs text-rose-100 shadow-2xl">
          <span>⚠ {autosaveStatus.errorMessage}</span>
          <button
            type="button"
            onClick={() => onToast('Użyj Eksport -> .excalidraw aby zapisać kopię na dysku.')}
            className="rounded bg-rose-600 px-2 py-0.5 font-semibold text-white"
          >
            Pomoc
          </button>
        </div>
      )}

      {/* WAL Crash Recovery Modal */}
      {recoveryModalOpen && recoveryDrafts.length > 0 && (
        <div className="fixed inset-0 z-[1350] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
          <div className={`w-full max-w-lg rounded-2xl border p-4 shadow-2xl ${cardCls}`}>
            <h3 className="text-sm font-bold">🛡 Tryb Odzyskiwania (WAL Operation Journal)</h3>
            <p className="mt-1 text-xs opacity-75">
              Wykryto niezapisane operacje z poprzedniej sesji w trwałym dzienniku WAL:
            </p>
            <div className="mt-3 space-y-2">
              {recoveryDrafts.slice(0, 5).map((d) => (
                <div
                  key={d.key}
                  className={`flex items-center justify-between rounded-xl border p-2.5 text-xs ${subCardCls}`}
                >
                  <div>
                    <div className="font-semibold">{d.key}</div>
                    <div className="opacity-70">
                      {d.elementCount} obiektów · {d.walCount} wpisów WAL ·{' '}
                      {d.updatedAt ? new Date(d.updatedAt).toLocaleTimeString() : '—'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRestoreRecoveryDraft(d.key)}
                    className="rounded-lg bg-[#6965db] px-3 py-1 font-semibold text-white"
                  >
                    Przywróć
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={onDismissRecoveryModal}
                className="rounded-lg border border-current/20 px-3 py-1.5 text-xs"
              >
                Zamknij
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Copilot Opt-In Floating Bar (only in AI Studio mode or when user explicitly turned Watch on) */}
      {(mode === 'ai' || (copilotMode === 'watch' && copilotWatchOptIn && watchSuggestions.length > 0)) && (
        <div
          className={`fixed bottom-16 left-4 z-30 w-80 rounded-2xl border p-2.5 shadow-xl backdrop-blur-xl ${cardCls}`}
        >
          <div className="flex items-center justify-between gap-2 pb-1.5">
            <div className="min-w-0">
              <span className="text-xs font-bold text-[#6965db]">
                ✨ Copilot ({copilotMode})
              </span>
              <span className="ml-1.5 text-[10px] opacity-65">
                · {isActiveAiProviderReady() ? 'AI online' : 'reguły lokalne'}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <select
                aria-label="Tryb Copilot"
                value={copilotMode}
                onChange={(e) => {
                  const m = e.target.value as CopilotMode;
                  setCopilotMode(m);
                  setCopilotWatchOptIn(m === 'watch');
                  copilotEngine.setMode(m);
                }}
                className={`rounded border px-1.5 py-0.5 text-[10px] ${subCardCls}`}
              >
                {COPILOT_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
              {copilotMode === 'watch' && (
                <button
                  type="button"
                  title="Wyłącz automatyczne podpowiedzi Watch"
                  onClick={() => {
                    setCopilotMode('suggest');
                    setCopilotWatchOptIn(false);
                    copilotEngine.setMode('suggest');
                    setWatchSuggestions([]);
                  }}
                  className="rounded border border-current/20 px-1.5 py-0.5 text-[10px] opacity-75 hover:opacity-100"
                >
                  ×
                </button>
              )}
            </div>
          </div>
          {watchSuggestions.length === 0 ? (
            <p className="text-[11px] opacity-70">Brak sugestii — naciśnij Ctrl+Shift+K dla edycji AI.</p>
          ) : (
            <div className="max-h-40 space-y-1.5 overflow-y-auto">
              {watchSuggestions.slice(0, 3).map((sug) => (
                <div key={sug.id} className={`rounded-lg border p-2 text-[11px] ${subCardCls}`}>
                  <div className="font-semibold">{sug.title}</div>
                  <div className="mt-0.5 opacity-75">{sug.description}</div>
                  <div className="mt-1.5 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setInlineDiff(sug.diffSummary)}
                      className="rounded bg-[#6965db] px-2 py-0.5 text-[10px] font-semibold text-white"
                    >
                      Podgląd / Zastosuj
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        copilotEngine.dismissSuggestion(sug.id);
                        setWatchSuggestions((prev) => prev.filter((x) => x.id !== sug.id));
                      }}
                      className="rounded border border-current/20 px-2 py-0.5 text-[10px]"
                    >
                      Odrzuć
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Ctrl+K / Ctrl+Shift+K Inline AI Prompt Modal */}
      {inlineCopilotOpen && (
        <div className="fixed top-20 left-1/2 z-[1250] w-full max-w-xl -translate-x-1/2 px-4">
          <div className={`rounded-2xl border p-3.5 shadow-2xl backdrop-blur-xl ${cardCls}`}>
            <div className="mb-2 flex items-center justify-between text-xs font-bold">
              <span>⚡ Szybkie AI (Ctrl+K) · {selectedIds.length} zazn.</span>
              <button type="button" onClick={onCloseInlineCopilot} className="opacity-60 hover:opacity-100">
                ✕
              </button>
            </div>
            <div className="mb-2 flex flex-wrap gap-1">
              {[
                { label: '🎨 Custom HTML od 0', p: 'Przerób zaznaczone na dedykowany komponent HTML+CSS w Code Edit' },
                { label: '📐 Wyrównaj i w ramkę', p: 'Wyrównaj zaznaczone elementy równo i zamknij we wspólnej ramce' },
                { label: '🔧 Napraw kontrast/kolizje', p: 'Napraw kontrast tekstu i rozsuń kolidujące elementy' },
                { label: '📋 Rozbij na notatki', p: 'Zamień lub rozpisz ten element na 4 czytelne notatki z checklistą' },
              ].map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => setInlinePrompt(q.p)}
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors ${subCardCls} hover:border-[#6965db] hover:text-[#6965db]`}
                >
                  {q.label}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                autoFocus
                value={inlinePrompt}
                onChange={(e) => setInlinePrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') onCloseInlineCopilot();
                  if (e.key === 'Enter' && inlinePrompt.trim()) {
                    void copilotEngine
                      .executePrompt({
                        mode: 'edit',
                        prompt: inlinePrompt,
                        elements,
                        selectedIds,
                        camera: engine.getAppState().camera,
                        theme,
                        semanticGraph: semanticEngine,
                        usePuterIfAvailable: true,
                      })
                      .then((res) => {
                        if (res.diffSummary && res.diffSummary.items.length > 0) {
                          setInlineDiff(res.diffSummary);
                        } else {
                          onToast(res.replyText);
                        }
                        onCloseInlineCopilot();
                      });
                  }
                }}
                placeholder="Np. zmień kolor na #dbeafe, wyrównaj, duplikuj, dodaj kartę API..."
                className={`flex-1 rounded-xl border px-3 py-1.5 text-xs outline-none ${subCardCls}`}
              />
              <button
                type="button"
                onClick={() => {
                  if (!inlinePrompt.trim()) return;
                  void copilotEngine
                    .executePrompt({
                      mode: 'edit',
                      prompt: inlinePrompt,
                      elements,
                      selectedIds,
                      camera: engine.getAppState().camera,
                      theme,
                      semanticGraph: semanticEngine,
                      usePuterIfAvailable: true,
                    })
                    .then((res) => {
                      if (res.diffSummary && res.diffSummary.items.length > 0) {
                        setInlineDiff(res.diffSummary);
                      } else {
                        onToast(res.replyText);
                      }
                      onCloseInlineCopilot();
                    });
                }}
                className="rounded-xl bg-[#6965db] px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                Podgląd
              </button>
            </div>
          </div>
        </div>
      )}

      <AiDiffPreviewModal
        open={Boolean(inlineDiff)}
        title="Podgląd zmian AI Copilot"
        summary={inlineDiff}
        theme={theme}
        onCancel={() => setInlineDiff(null)}
        onAccept={(finalSummary) => {
          const next = applyPartialDiffSelection(engine.getScene().elements, finalSummary);
          commitElementsViaEngine(next, 'Copilot Partial Diff', 'copilot');
          setInlineDiff(null);
          onToast(`Zastosowano ${finalSummary.acceptedCount} zatwierdzonych zmian Copilot`);
        }}
      />

      {/* Simulation Bottom Studio Debugger */}
      {mode === 'simulate' && (
        <div
          className={`fixed right-4 bottom-4 left-4 z-40 rounded-2xl border p-3 shadow-2xl backdrop-blur-xl ${cardCls}`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[#6965db]">▶ Simulation Debugger</span>
            <select
              aria-label="Tryb symulacji"
              value={simMode}
              onChange={(e) => {
                const next = e.target.value as SimulationMode;
                setSimMode(next);
                simEngine.setMode(next);
              }}
              className={`rounded-lg border px-2 py-1 text-xs ${subCardCls}`}
            >
              {SIMULATION_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}{m.isAnalyticalModel ? ' (Model)' : ''}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1 text-[11px]">
              <span>RPS:</span>
              <input
                type="number"
                value={simRps}
                onChange={(e) => setSimRps(Number(e.target.value) || 100)}
                className={`w-16 rounded border px-1.5 py-0.5 text-xs ${subCardCls}`}
              />
            </label>
            <button
              type="button"
              onClick={() => {
                simEngine.compileFromElements(elements, { rps: simRps });
                setSimSnap(simEngine.getCurrentSnapshot());
              }}
              className="rounded-lg border border-current/20 px-2.5 py-1 text-xs font-semibold"
            >
              Kompiluj graf
            </button>
            <button
              type="button"
              onClick={() => {
                const prev = simEngine.stepBack();
                if (prev) setSimSnap(prev);
              }}
              className="rounded-lg border border-current/20 px-2.5 py-1 text-xs"
            >
              ⏮ Cofnij (Rewind)
            </button>
            <button
              type="button"
              onClick={() => {
                if (simSnap.status === 'idle' && simSnap.metrics.eventsProcessed === 0) {
                  simEngine.compileFromElements(elements, { rps: simRps });
                }
                const next = simEngine.stepForward(true);
                setSimSnap(next);
                if (next.activeNodeIds.length > 0) {
                  engine.execute({ type: 'SET_SELECTION', payload: next.activeNodeIds });
                }
              }}
              className="rounded-lg bg-[#6965db] px-3 py-1 text-xs font-semibold text-white"
            >
              ⏭ Krok
            </button>
            <button
              type="button"
              onClick={() => {
                simEngine.compileFromElements(elements, { rps: simRps });
                const fin = simEngine.runToCompletion(60);
                setSimSnap(fin);
              }}
              className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white"
            >
              ▶▶ Uruchom całość
            </button>
            <button
              type="button"
              onClick={() => {
                onToast(`Wyeksportowano CSV (${simEngine.getTimelineEvents().length} zdarzeń)`);
              }}
              className="rounded-lg border border-current/20 px-2.5 py-1 text-xs"
            >
              CSV/JSON
            </button>
            <span className="ml-auto text-[11px] opacity-75">
              t={simSnap.virtualTimeMs}ms · krok={simSnap.stepIndex} · saturacja={Math.round(simSnap.metrics.maxUtilizationRatio * 100)}%
            </span>
          </div>
          {simEngine.getModeMeta().isAnalyticalModel && (
            <div className="mt-1.5 text-[11px] text-amber-500">
              ℹ {simEngine.getModeMeta().disclaimer}
            </div>
          )}
          <div className={`mt-2 flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs ${subCardCls}`}>
            <span>{simSnap.lastMessage}</span>
            <span className="font-mono text-[10px] opacity-70">
              vars={JSON.stringify(simSnap.variables)}
            </span>
          </div>
        </div>
      )}

      {/* Side Studio Drawer for Code / Graph / Workflow / History / AI / Plugins */}
      {showSideStudioPanel && (
        <div
          className={`fixed top-16 right-3 bottom-4 z-40 flex w-[430px] max-w-[95vw] flex-col overflow-hidden rounded-2xl border p-3.5 shadow-2xl backdrop-blur-xl ${cardCls}`}
        >
          <div className="mb-3 flex items-center justify-between border-b border-current/10 pb-2">
            <h2 className="text-sm font-bold uppercase tracking-wide text-[#6965db]">
              ExcaliCanvas Studio · {mode}
            </h2>
            <button
              type="button"
              onClick={onCloseStudioPanel}
              className="rounded-lg px-2 py-0.5 text-xs opacity-70 hover:bg-slate-500/15"
            >
              ✕
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto pr-1 text-xs">
            {/* CODE STUDIO PANEL */}
            {mode === 'code' && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const sample = `import React from 'react';\n\nexport function OrderCard() {\n  return (\n    <div className="rounded-xl bg-white p-4">\n      <h2>Zamówienie #402</h2>\n      <button className="rounded-lg bg-indigo-600 text-white">Zatwierdź</button>\n    </div>\n  );\n}`;
                      const res = codeManager.importSource({
                        filePath: 'src/OrderCard.tsx',
                        source: sample,
                        language: 'tsx',
                      });
                      commitElementsViaEngine(
                        [...elements, ...res.elements],
                        'Import TSX -> Canvas',
                        'code',
                        res.elements.filter((e) => e.type !== 'frame').map((e) => e.id),
                      );
                      setCodeTick((t) => t + 1);
                      onToast(`Zaimportowano ${res.bindings.length} powiązań AST`);
                    }}
                    className="rounded-lg bg-[#6965db] px-2.5 py-1 font-semibold text-white"
                  >
                    + Importuj Przykładowy TSX
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const sel = elements.find((e) => selectedIds.includes(e.id) && !e.isDeleted);
                      if (!sel) {
                        onToast('Zaznacz powiązany element na płótnie');
                        return;
                      }
                      const res = codeManager.syncVisualElementToCode(sel);
                      setCodeConflicts(res.conflicts);
                      setCodeTick((t) => t + 1);
                      onToast(
                        res.updatedFiles.length > 0
                          ? `Zastosowano chirurgiczny patch AST w ${res.updatedFiles[0]}`
                          : 'Brak powiązania AST lub brak zmian dla zaznaczonego elementu',
                      );
                    }}
                    className="rounded-lg border border-current/20 px-2.5 py-1 font-semibold"
                  >
                    Design → Patch AST
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const sync = codeManager.syncActiveFileToElements(elements);
                      if (sync.updatedIds.length > 0) {
                        commitElementsViaEngine(sync.nextElements, 'Sync Code -> Canvas', 'code');
                        onToast(`Zaktualizowano ${sync.updatedIds.length} elementów z kodu`);
                      } else {
                        onToast('Brak różnic między kodem a płótnem');
                      }
                    }}
                    className="rounded-lg border border-current/20 px-2.5 py-1 font-semibold"
                  >
                    Code → Canvas
                  </button>
                </div>

                {codeConflicts.length > 0 && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-2 text-[11px] text-rose-500">
                    ⚠ Konflikt równoczesnej edycji kodu i designu ({codeConflicts.length}).
                  </div>
                )}

                <textarea
                  aria-label="Edytor kodu AST"
                  value={activeCodeFile?.content ?? ''}
                  onChange={(e) => {
                    if (activeCodeFile) {
                      codeManager.setFile(activeCodeFile.path, e.target.value, activeCodeFile.language);
                      setCodeTick((t) => t + 1);
                    }
                  }}
                  rows={10}
                  className={`w-full rounded-xl border p-2.5 font-mono text-[11px] outline-none ${subCardCls}`}
                />

                {astSummary && (
                  <div className={`rounded-xl border p-2.5 ${subCardCls}`}>
                    <div className="font-semibold">
                      AST Inspector: {astSummary.componentName} ({astSummary.nodes.length} węzłów)
                    </div>
                    <div className="mt-1 opacity-75">
                      Tokeny kolorów: {astSummary.designTokens.colors.join(', ') || 'brak'}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">Podgląd Sandboxed:</span>
                  <div className="flex gap-1">
                    {(['desktop', 'tablet', 'mobile', 'custom'] as ViewportPreset[]).map((vp) => (
                      <button
                        key={vp}
                        type="button"
                        onClick={() => setViewportPreset(vp)}
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                          viewportPreset === vp ? 'bg-[#6965db] text-white' : 'border border-current/20'
                        }`}
                      >
                        {vp}
                      </button>
                    ))}
                  </div>
                </div>
                {viewportPreset === 'custom' && (
                  <input
                    type="number"
                    value={customWidth}
                    onChange={(e) => setCustomWidth(Number(e.target.value) || 800)}
                    className={`w-24 rounded border px-2 py-1 text-xs ${subCardCls}`}
                  />
                )}
                <div className="overflow-hidden rounded-xl border border-current/15 bg-white">
                  <iframe
                    title="Sandboxed Code Preview"
                    sandbox=""
                    referrerPolicy="no-referrer"
                    srcDoc={previewDoc.srcDoc}
                    style={{ width: '100%', height: 170, border: 'none' }}
                  />
                </div>
              </>
            )}

            {/* SEMANTIC GRAPH PANEL */}
            {mode === 'graph' && (
              <>
                <div className={`rounded-xl border p-2.5 ${subCardCls}`}>
                  <div className="flex items-center justify-between font-semibold">
                    <span>Węzły: {semNodes.length} · Relacje: {semEdges.length}</span>
                    <button
                      type="button"
                      onClick={() => {
                        semanticEngine.syncFromScene(elements);
                        setGraphTick((t) => t + 1);
                      }}
                      className="rounded bg-[#6965db] px-2 py-0.5 text-[10px] text-white"
                    >
                      Skanuj scenę
                    </button>
                  </div>
                  {semIssues.length > 0 && (
                    <div className="mt-1.5 text-[11px] text-amber-500">
                      ⚠ {semIssues.length} uwag walidacji ({semIssues[0].message})
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="font-semibold">Węzły semantyczne (wybierz do Impact Analysis):</div>
                  <div className="max-h-40 space-y-1 overflow-y-auto">
                    {semNodes.map((n) => (
                      <div
                        key={n.id}
                        className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 ${
                          selectedSemNodeId === n.id ? 'border-[#6965db] bg-[#6965db]/10' : subCardCls
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSemNodeId(n.id);
                            setImpactReport(semanticEngine.analyzeImpact(n.id, ['columns']));
                            if (n.visualElementIds.length > 0) {
                              engine.execute({ type: 'SET_SELECTION', payload: n.visualElementIds });
                            }
                          }}
                          className="flex-1 text-left"
                        >
                          <span className="font-semibold">{n.label}</span>{' '}
                          <span className="opacity-60">[{n.category}/{n.type}]</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {selectedSemNodeId && semNodes.length >= 2 && (
                  <div className={`space-y-2 rounded-xl border p-2.5 ${subCardCls}`}>
                    <div className="font-semibold">Dodaj relację / Propaguj zmianę schematu:</div>
                    <div className="flex gap-1.5">
                      <select
                        value={newEdgeRelation}
                        onChange={(e) => setNewEdgeRelation(e.target.value as SemanticRelationType)}
                        className={`rounded border px-1.5 py-1 text-[11px] ${cardCls}`}
                      >
                        {SEMANTIC_RELATIONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                      <select
                        value={newEdgeTargetId}
                        onChange={(e) => setNewEdgeTargetId(e.target.value)}
                        className={`flex-1 rounded border px-1.5 py-1 text-[11px] ${cardCls}`}
                      >
                        <option value="">-- cel relacji --</option>
                        {semNodes
                          .filter((x) => x.id !== selectedSemNodeId)
                          .map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.label}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          if (!newEdgeTargetId) return;
                          semanticEngine.connect({
                            sourceNodeId: selectedSemNodeId,
                            targetNodeId: newEdgeTargetId,
                            relation: newEdgeRelation,
                          });
                          setImpactReport(semanticEngine.analyzeImpact(selectedSemNodeId));
                          setGraphTick((t) => t + 1);
                        }}
                        className="rounded bg-[#6965db] px-2.5 py-1 font-semibold text-white"
                      >
                        Połącz
                      </button>
                    </div>

                    <div className="flex gap-1.5 pt-1">
                      <input
                        type="text"
                        value={propFieldName}
                        onChange={(e) => setPropFieldName(e.target.value)}
                        placeholder="Nowe pole (np. phone: string)"
                        className={`flex-1 rounded border px-2 py-1 text-[11px] ${cardCls}`}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const prop = semanticEngine.propagateChangeToElements({
                            elements,
                            rootNodeId: selectedSemNodeId,
                            addedField: propFieldName.trim(),
                          });
                          if (prop.updates.length > 0) {
                            commitElementsViaEngine(
                              prop.nextElements,
                              `Propagacja semantyczna: ${propFieldName}`,
                              'semantic',
                            );
                            onToast(`Zpropagowano "${propFieldName}" do ${prop.updates.length} obiektów (1 krok Undo)`);
                          } else {
                            onToast('Brak powiązanych obiektów do aktualizacji');
                          }
                        }}
                        className="rounded bg-emerald-600 px-2.5 py-1 font-semibold text-white"
                      >
                        Propaguj (1 TX)
                      </button>
                    </div>
                  </div>
                )}

                {impactReport && (
                  <div className={`rounded-xl border p-2.5 ${subCardCls}`}>
                    <div className="font-bold text-[#6965db]">Impact Analysis: {impactReport.rootLabel}</div>
                    <div className="mt-1 opacity-80">{impactReport.summary}</div>
                    {impactReport.impactedNodes.map((imp: ImpactedNodeDetail) => (
                      <div key={imp.node.id} className="mt-1.5 border-t border-current/10 pt-1">
                        <span className="font-semibold">
                          [{imp.hopDistance} hop · {imp.viaRelation}] {imp.node.label}
                        </span>
                        <div className="opacity-70">{imp.suggestedAction}</div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* WORKFLOW STUDIO PANEL */}
            {mode === 'workflow' && (
              <>
                <select
                  aria-label="Szablon Workflow"
                  value={selectedWfId}
                  onChange={(e) => setSelectedWfId(e.target.value)}
                  className={`w-full rounded-xl border px-2.5 py-1.5 text-xs ${subCardCls}`}
                >
                  {BUILTIN_WORKFLOW_TEMPLATES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                {(() => {
                  const tpl = BUILTIN_WORKFLOW_TEMPLATES.find((x) => x.id === selectedWfId)!;
                  return (
                    <div className={`space-y-2 rounded-xl border p-2.5 ${subCardCls}`}>
                      <div className="opacity-80">{tpl.description}</div>
                      <div className="space-y-1">
                        {tpl.nodes.map((n, idx) => (
                          <div key={n.id} className="flex items-center gap-2">
                            <span className="rounded bg-[#6965db]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#6965db]">
                              {idx + 1}. {n.category}
                            </span>
                            <span className="font-medium">{n.title}</span>
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void workflowEngine
                            .executeWorkflow(tpl, elements, {
                              onCommit: (msg, els) => {
                                vcsEngine.commit({ message: msg, author: userName, elements: els });
                                setVcsTick((t) => t + 1);
                              },
                            })
                            .then((res) => {
                              setWfExec(res);
                              if (res.status === 'completed') {
                                commitElementsViaEngine(res.elements, `Workflow: ${tpl.name}`, 'workflow');
                                onToast('Workflow zakończony sukcesem');
                              }
                            });
                        }}
                        className="w-full rounded-xl bg-[#6965db] py-1.5 font-semibold text-white"
                      >
                        ▶ Uruchom Workflow
                      </button>
                    </div>
                  );
                })()}

                {wfExec?.status === 'paused_approval' && (
                  <div className="rounded-xl border border-amber-500/60 bg-amber-500/10 p-3">
                    <div className="font-bold text-amber-500">⏸ Bramka zatwierdzenia użytkownika</div>
                    <p className="mt-1 opacity-80">
                      Workflow zatrzymał się przed zapisaniem zmian na tablicy. Zatwierdzić?
                    </p>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const tpl = BUILTIN_WORKFLOW_TEMPLATES.find((x) => x.id === wfExec.workflowId)!;
                          void workflowEngine
                            .executeWorkflow(tpl, elements, {
                              resumeExecution: wfExec,
                              approvalGranted: true,
                              onCommit: (msg, els) => {
                                vcsEngine.commit({ message: msg, author: userName, elements: els });
                                setVcsTick((t) => t + 1);
                              },
                            })
                            .then((res) => {
                              setWfExec(res);
                              if (res.status === 'completed') {
                                commitElementsViaEngine(res.elements, `Workflow: ${tpl.name}`, 'workflow');
                                onToast('Zatwierdzono i dokończono Workflow');
                              }
                            });
                        }}
                        className="rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white"
                      >
                        Zatwierdź i wznów
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const tpl = BUILTIN_WORKFLOW_TEMPLATES.find((x) => x.id === wfExec.workflowId)!;
                          void workflowEngine
                            .executeWorkflow(tpl, elements, {
                              resumeExecution: wfExec,
                              approvalGranted: false,
                            })
                            .then(setWfExec);
                        }}
                        className="rounded-lg border border-current/20 px-3 py-1"
                      >
                        Anuluj
                      </button>
                    </div>
                  </div>
                )}

                {wfExec && (
                  <div className={`space-y-1 rounded-xl border p-2.5 ${subCardCls}`}>
                    <div className="font-semibold">Log wykonania ({wfExec.status}):</div>
                    {wfExec.logs.map((l) => (
                      <div key={l.nodeId} className="text-[11px] opacity-80">
                        • [{l.status}] {l.nodeTitle}: {l.message}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* HISTORY / VCS PANEL */}
            {mode === 'history' && (
              <>
                <div className={`space-y-2 rounded-xl border p-2.5 ${subCardCls}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">Aktywna gałąź: 🌿 {activeBranch}</span>
                    <select
                      aria-label="Przełącz gałąź VCS"
                      value={activeBranch}
                      onChange={(e) => {
                        const res = vcsEngine.checkout(e.target.value);
                        commitElementsViaEngine(res.elements, `Checkout ${e.target.value}`, 'system');
                        setVcsTick((t) => t + 1);
                      }}
                      className={`rounded border px-2 py-0.5 text-[11px] ${cardCls}`}
                    >
                      {branches.map((b) => (
                        <option key={b.name} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={commitMessage}
                      onChange={(e) => setCommitMessage(e.target.value)}
                      placeholder="Opis commita..."
                      className={`flex-1 rounded border px-2 py-1 text-xs ${cardCls}`}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        vcsEngine.commit({
                          message: commitMessage.trim() || `Snapshot (${elements.length} el.)`,
                          author: userName,
                          elements,
                        });
                        setCommitMessage('');
                        setVcsTick((t) => t + 1);
                        onToast('Zapisano commit VCS');
                      }}
                      className="rounded bg-[#6965db] px-2.5 py-1 font-semibold text-white"
                    >
                      Commit
                    </button>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newBranchName}
                      onChange={(e) => setNewBranchName(e.target.value)}
                      placeholder="Nowa gałąź (np. feature/auth)"
                      className={`flex-1 rounded border px-2 py-1 text-xs ${cardCls}`}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newBranchName.trim()) return;
                        try {
                          vcsEngine.createBranch(newBranchName.trim());
                          const res = vcsEngine.checkout(newBranchName.trim());
                          commitElementsViaEngine(res.elements, `Branch ${newBranchName.trim()}`, 'user');
                          setNewBranchName('');
                          setVcsTick((t) => t + 1);
                        } catch (err) {
                          onToast(err instanceof Error ? err.message : String(err));
                        }
                      }}
                      className="rounded border border-current/20 px-2.5 py-1 font-semibold"
                    >
                      + Gałąź
                    </button>
                  </div>
                </div>

                <div className={`space-y-1.5 rounded-xl border p-2.5 ${subCardCls}`}>
                  <div className="font-semibold">3-Way Merge do "{activeBranch}":</div>
                  <div className="flex gap-1.5">
                    <select
                      value={mergeSourceBranch}
                      onChange={(e) => setMergeSourceBranch(e.target.value)}
                      className={`flex-1 rounded border px-2 py-1 text-xs ${cardCls}`}
                    >
                      <option value="">-- wybierz gałąź źródłową --</option>
                      {branches
                        .filter((b) => b.name !== activeBranch)
                        .map((b) => (
                          <option key={b.name} value={b.name}>
                            {b.name}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        if (!mergeSourceBranch) return;
                        const m = vcsEngine.mergeBranch(mergeSourceBranch, activeBranch, userName);
                        if (m.merged) {
                          commitElementsViaEngine(m.mergedElements, `Merge ${mergeSourceBranch}`, 'user');
                          setPendingMerge(null);
                          setVcsTick((t) => t + 1);
                          onToast(`Scalono "${mergeSourceBranch}" bez konfliktów`);
                        } else {
                          setPendingMerge(m);
                          onToast(`Wykryto ${m.conflicts.length} konfliktów 3-way merge`);
                        }
                      }}
                      className="rounded bg-emerald-600 px-2.5 py-1 font-semibold text-white"
                    >
                      Merge
                    </button>
                  </div>
                </div>

                {pendingMerge && pendingMerge.conflicts.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-rose-500/60 bg-rose-500/10 p-2.5">
                    <div className="font-bold text-rose-500">
                      ⚔ Rozwiąż konflikty 3-Way Merge ({pendingMerge.conflicts.length}):
                    </div>
                    {pendingMerge.conflicts.map((c) => (
                      <div key={c.elementId} className={`rounded border p-2 ${subCardCls}`}>
                        <div className="font-semibold">{c.label} ({c.conflictingFields.join(', ')})</div>
                        <div className="mt-1 flex gap-1.5">
                          {(['ours', 'theirs', 'delete'] as const).map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() =>
                                setConflictChoiceMap((prev) => ({ ...prev, [c.elementId]: opt }))
                              }
                              className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                                (conflictChoiceMap[c.elementId] ?? 'ours') === opt
                                  ? 'bg-[#6965db] text-white'
                                  : 'border border-current/20'
                              }`}
                            >
                              {opt === 'ours' ? 'Nasze (Ours)' : opt === 'theirs' ? 'Przychodzące (Theirs)' : 'Usuń'}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        const res = vcsEngine.resolveConflictsAndCompleteMerge({
                          sourceBranchName: mergeSourceBranch,
                          targetBranchName: activeBranch,
                          baseMergedElements: pendingMerge.mergedElements,
                          conflicts: pendingMerge.conflicts,
                          resolutions: conflictChoiceMap,
                          author: userName,
                        });
                        commitElementsViaEngine(res.mergedElements, `Merge ${mergeSourceBranch} resolved`, 'user');
                        setPendingMerge(null);
                        setVcsTick((t) => t + 1);
                      }}
                      className="w-full rounded bg-[#6965db] py-1 font-semibold text-white"
                    >
                      Zakończ Merge
                    </button>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="font-semibold">Historia commitów ({commits.length}):</div>
                  {commits.map((c) => (
                    <div key={c.id} className={`rounded-xl border p-2 ${subCardCls}`}>
                      <div className="flex items-center justify-between font-semibold">
                        <span>{c.message}</span>
                        <span className="opacity-60">{c.branch}</span>
                      </div>
                      <div className="mt-0.5 text-[10px] opacity-70">
                        {c.author} · {c.elementCount} el. · {new Date(c.timestamp).toLocaleTimeString()}
                      </div>
                      <div className="mt-1.5 flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const restored = vcsEngine.materializeCommit(c.id);
                            commitElementsViaEngine(restored, `Time Travel: ${c.message}`, 'user');
                            onToast(`Przywrócono wersję "${c.message}"`);
                          }}
                          className="rounded border border-current/20 px-2 py-0.5 text-[10px]"
                        >
                          Time Travel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDiffFromId(c.parentCommitIds[0] ?? '');
                            setDiffToId(c.id);
                          }}
                          className="rounded border border-current/20 px-2 py-0.5 text-[10px]"
                        >
                          Visual Diff
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {visualDiff && (
                  <div className={`rounded-xl border p-2.5 ${subCardCls}`}>
                    <div className="font-semibold">
                      Visual Diff: +{visualDiff.addedCount} / ~{visualDiff.modifiedCount} / -{visualDiff.removedCount}
                    </div>
                    {visualDiff.items.slice(0, 6).map((item) => (
                      <div key={item.elementId} className="mt-1 text-[11px] opacity-80">
                        • [{item.kind}] {item.label} ({item.changedFields.join(', ')})
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* AI MEMORY & BENCHMARK PANEL */}
            {mode === 'ai' && (
              <>
                <div className={`space-y-2 rounded-xl border p-2.5 ${subCardCls}`}>
                  <div className="font-bold text-[#6965db]">🧠 Semantic Canvas Memory</div>
                  <div className="opacity-75">
                    Zaindeksowano {semanticMemoryPreview.length} obiektów z rolą i zależnościami:
                  </div>
                  <div className="max-h-40 space-y-1 overflow-y-auto">
                    {semanticMemoryPreview.slice(0, 12).map((m) => (
                      <div key={m.elementId} className="rounded border border-current/10 p-1.5 text-[11px]">
                        <span className="font-semibold">[{m.semanticRole}] {m.label}</span>
                        <div className="opacity-70">{m.purpose}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className={`space-y-2 rounded-xl border p-2.5 ${subCardCls}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-bold">📊 AI Benchmark Suite</span>
                    <button
                      type="button"
                      disabled={benchRunning}
                      onClick={() => {
                        setBenchRunning(true);
                        void new AiBenchmarkSuite().runSuite().then((rep) => {
                          setBenchReport(rep);
                          setBenchRunning(false);
                        });
                      }}
                      className="rounded-lg bg-[#6965db] px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
                    >
                      {benchRunning ? 'Testowanie...' : 'Uruchom Benchmark'}
                    </button>
                  </div>
                  {benchReport && (
                    <div className="space-y-1.5 pt-1">
                      <div className="font-semibold text-emerald-500">
                        Wynik: {benchReport.passCount}/{benchReport.totalCount} zaliczonych · śr. {benchReport.averageScore}/100 ({benchReport.totalDurationMs}ms)
                      </div>
                      {benchReport.results.map((r: BenchmarkSuiteReport['results'][number]) => (
                        <div key={r.taskId} className="rounded border border-current/10 p-1.5 text-[11px]">
                          <div className="font-semibold">{r.name} [{r.executedMode}]</div>
                          <div className="opacity-75">
                            Score: {r.overallScore}/100 · Wizualny: {r.visualScore}/100 · Etapy: {r.completedStages}/{r.completedStages + r.skippedStages} · {r.durationMs}ms
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* PLUGINS & MARKETPLACE PANEL */}
            {mode === 'plugins' && (
              <>
                <div className="text-[11px] opacity-75">
                  Wtyczki działają w izolowanym piaskownicy uprawnień (`PermissionGuard`) bez dostępu do tokenów i zablokowanych elementów.
                </div>
                {marketplaceEntries.map((entry) => (
                  <div key={entry.manifest.id} className={`space-y-1.5 rounded-xl border p-2.5 ${subCardCls}`}>
                    <div className="flex items-center justify-between">
                      <span className="font-bold">{entry.manifest.name}</span>
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-500">
                        v{entry.manifest.version} ✓ SHA
                      </span>
                    </div>
                    <div className="opacity-75">{entry.manifest.description}</div>
                    <div className="text-[10px] opacity-65">
                      Uprawnienia: {entry.manifest.permissions.join(', ')}
                    </div>
                    <div className="flex gap-2 pt-1">
                      {!entry.enabled ? (
                        <button
                          type="button"
                          onClick={() => setConsentEntry(entry)}
                          className="rounded-lg bg-[#6965db] px-3 py-1 font-semibold text-white"
                        >
                          Zainstaluj / Włącz
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            pluginRuntime.disablePlugin(entry.manifest.id);
                            setPluginTick((t) => t + 1);
                            onToast(`Wyłączono wtyczkę ${entry.manifest.name}`);
                          }}
                          className="rounded-lg border border-rose-500/40 px-3 py-1 text-rose-500"
                        >
                          Wyłącz
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                {consentEntry && (
                  <div className="fixed inset-0 z-[1360] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
                    <div className={`w-full max-w-md rounded-2xl border p-4 shadow-2xl ${cardCls}`}>
                      <h4 className="text-sm font-bold">🔐 Zgoda na uprawnienia wtyczki</h4>
                      <p className="mt-1 text-xs font-semibold">{consentEntry.manifest.name} (v{consentEntry.manifest.version})</p>
                      <p className="mt-1 text-xs opacity-75">
                        Zweryfikowany podpis: {consentEntry.manifest.signatureSha256}
                      </p>
                      <ul className="mt-2 list-disc pl-4 text-xs opacity-85">
                        {consentEntry.manifest.permissions.map((p) => (
                          <li key={p}>{p}</li>
                        ))}
                      </ul>
                      <div className="mt-4 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setConsentEntry(null)}
                          className="rounded-lg border border-current/20 px-3 py-1 text-xs"
                        >
                          Odmów
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const res = pluginRuntime.installAndEnable(consentEntry.manifest.id);
                            setConsentEntry(null);
                            setPluginTick((t) => t + 1);
                            onToast(
                              res.ok
                                ? `Włączono wtyczkę ${consentEntry.manifest.name}`
                                : res.error ?? 'Błąd instalacji',
                            );
                          }}
                          className="rounded-lg bg-[#6965db] px-3.5 py-1 text-xs font-semibold text-white"
                        >
                          Udziel zgody i włącz
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
