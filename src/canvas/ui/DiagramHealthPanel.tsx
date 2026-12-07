import { useMemo, useState } from 'react';
import type { BaseElement, ThemeMode } from '../core/types';
import { computeSceneTelemetry } from '../core/SceneMetricsAnalyzer';
import { autoHealCanvasScene } from '../tools/AdvancedCanvasTools';
import { OffscreenVisualInspector } from '../ai/staging/OffscreenInspector';

interface DiagramHealthPanelProps {
  open: boolean;
  theme: ThemeMode;
  elements: BaseElement[];
  selectedIds: string[];
  onClose: () => void;
  onApplyHealedScene: (nextElements: BaseElement[], message: string) => void;
  onSelectElements: (ids: string[]) => void;
}

export function DiagramHealthPanel({
  open,
  theme,
  elements,
  selectedIds,
  onClose,
  onApplyHealedScene,
  onSelectElements,
}: DiagramHealthPanelProps) {
  const [severityFilter, setSeverityFilter] = useState<'all' | 'critical' | 'major' | 'minor'>('all');
  const [lastHealNote, setLastHealNote] = useState<string | null>(null);

  const telemetry = useMemo(() => {
    if (!open) return null;
    const bg = theme === 'dark' ? '#0f172a' : '#ffffff';
    return computeSceneTelemetry(elements, selectedIds, bg);
  }, [open, elements, selectedIds, theme]);

  const visualAudit = useMemo(() => {
    if (!open) return null;
    const active = elements.filter((e) => !e.isDeleted);
    const inspector = new OffscreenVisualInspector();
    return inspector.inspect({
      elements: active,
      files: {},
      targetGeneratedIds: active.map((e) => e.id),
      theme,
    });
  }, [open, elements, theme]);

  if (!open || !telemetry || !visualAudit) return null;

  const isDark = theme === 'dark';
  const combinedIssues = visualAudit.issues.filter(
    (iss) => severityFilter === 'all' || iss.severity === severityFilter,
  );

  const handleRunAutoHeal = () => {
    const res = autoHealCanvasScene(
      elements,
      selectedIds.length > 0 ? selectedIds : undefined,
    );
    setLastHealNote(res.reportLines.join(' '));
    onApplyHealedScene(
      res.elements,
      `Auto-Naprawa ukończona (${res.reportLines[0] ?? 'zaktualizowano'})`,
    );
  };

  return (
    <aside
      className={`fixed right-3 top-16 bottom-16 z-40 flex w-[380px] max-w-[94vw] flex-col rounded-2xl border p-4 shadow-2xl backdrop-blur-md ${
        isDark
          ? 'border-slate-700 bg-slate-900/95 text-slate-100'
          : 'border-slate-200 bg-white/95 text-slate-800'
      }`}
    >
      <div className="mb-3 flex items-center justify-between border-b border-slate-400/20 pb-2.5">
        <div>
          <h3 className="text-sm font-bold">Diagnostyka & Auto-Naprawa</h3>
          <p className="text-[11px] opacity-65">
            Inspektor offscreen · {telemetry.totalActive} elem. · {telemetry.crossingCount} przecięć
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg px-2 py-1 text-xs opacity-65 hover:bg-slate-500/15 hover:opacity-100"
        >
          ✕
        </button>
      </div>

      {/* Quality Scorecard Matrix */}
      <div className="mb-3 grid grid-cols-3 gap-2">
        <div className={`rounded-xl border p-2.5 text-center ${isDark ? 'border-slate-700 bg-slate-800/70' : 'border-slate-200 bg-slate-50'}`}>
          <div className="text-[10px] opacity-65">Jakość Ogólna</div>
          <div className={`text-lg font-extrabold ${telemetry.scorecard.overall >= 85 ? 'text-emerald-500' : telemetry.scorecard.overall >= 65 ? 'text-amber-500' : 'text-rose-500'}`}>
            {telemetry.scorecard.overall}
          </div>
        </div>
        <div className={`rounded-xl border p-2.5 text-center ${isDark ? 'border-slate-700 bg-slate-800/70' : 'border-slate-200 bg-slate-50'}`}>
          <div className="text-[10px] opacity-65">Kontrast WCAG</div>
          <div className="text-lg font-extrabold text-sky-500">
            {telemetry.scorecard.contrastScore}
          </div>
        </div>
        <div className={`rounded-xl border p-2.5 text-center ${isDark ? 'border-slate-700 bg-slate-800/70' : 'border-slate-200 bg-slate-50'}`}>
          <div className="text-[10px] opacity-65">Kolizje</div>
          <div className="text-lg font-extrabold text-indigo-500">
            {visualAudit.metrics.overlapPairCount}
          </div>
        </div>
      </div>

      {/* 1-Click Auto Heal Button */}
      <button
        type="button"
        onClick={handleRunAutoHeal}
        className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#6965db] to-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-md transition hover:opacity-95"
      >
        <span>✨ Auto-Napraw Kolizje, Kontrast & Przewody</span>
      </button>

      {lastHealNote && (
        <div className="mb-2.5 rounded-xl bg-emerald-500/15 px-3 py-2 text-[11px] text-emerald-500">
          {lastHealNote}
        </div>
      )}

      {/* Filter Pills */}
      <div className="mb-2.5 flex gap-1">
        {(
          [
            ['all', `Wszystkie (${visualAudit.issues.length})`],
            ['critical', 'Krytyczne'],
            ['major', 'Ważne'],
            ['minor', 'Drobne'],
          ] as Array<['all' | 'critical' | 'major' | 'minor', string]>
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSeverityFilter(k)}
            className={`rounded-lg px-2 py-1 text-[10px] font-semibold ${
              severityFilter === k
                ? 'bg-[#6965db] text-white'
                : 'opacity-70 hover:bg-slate-500/15'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* Issues List */}
      <div className="flex-1 space-y-2 overflow-y-auto pr-1 text-xs">
        {combinedIssues.length === 0 ? (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-center">
            <div className="text-sm font-bold text-emerald-500">✓ Brak uwag wizualnych!</div>
            <p className="mt-1 text-[11px] opacity-80">
              Scena nie zawiera nakładających się bloków, przyciętego tekstu ani niskiego kontrastu.
            </p>
          </div>
        ) : (
          combinedIssues.map((iss, idx) => (
            <div
              key={`${iss.kind}_${idx}`}
              className={`rounded-xl border p-2.5 ${
                isDark ? 'border-slate-700 bg-slate-800/60' : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                    iss.severity === 'critical'
                      ? 'bg-rose-500/15 text-rose-500'
                      : iss.severity === 'major'
                        ? 'bg-amber-500/15 text-amber-500'
                        : 'bg-sky-500/15 text-sky-500'
                  }`}
                >
                  {iss.severity}
                </span>
                <span className="font-mono text-[10px] opacity-60">{iss.kind}</span>
              </div>
              <p className="mt-1 text-[11px] font-medium">{iss.message}</p>
              {iss.elementId && (
                <button
                  type="button"
                  onClick={() => onSelectElements([iss.elementId])}
                  className="mt-1.5 text-[10px] font-semibold text-indigo-500 hover:underline"
                >
                  Zaznacz na tablicy (1) →
                </button>
              )}
            </div>
          ))
        )}
      </div>

      {/* Topology footer */}
      <div className="mt-2.5 flex items-center justify-between border-t border-slate-400/20 pt-2 text-[10px] opacity-70">
        <span>Węzły: {telemetry.topology.nodeIds.length} · Strzałki: {telemetry.topology.edgeIds.length}</span>
        <span>
          {telemetry.topology.brokenEdgeIds.length > 0
            ? `⚠ ${telemetry.topology.brokenEdgeIds.length} luźnych strzałek`
            : '✓ Połączenia spójne'}
        </span>
      </div>
    </aside>
  );
}
