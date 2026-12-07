import { useState } from 'react';
import type { ThemeMode } from '../core/types';
import { formatPipelineRunReportMarkdown } from '../ai/pipeline/stageTelemetryAndBenchmarks';
import type { FinalDeliveryResult } from '../ai/pipeline/types';

interface AiPipelineInspectorModalProps {
  open: boolean;
  result: FinalDeliveryResult | null;
  theme: ThemeMode;
  onClose: () => void;
}

type InspectorTab = 'stages' | 'requirements' | 'quality' | 'delivery';

export function AiPipelineInspectorModal({
  open,
  result,
  theme,
  onClose,
}: AiPipelineInspectorModalProps) {
  const [tab, setTab] = useState<InspectorTab>('stages');
  const [copiedReport, setCopiedReport] = useState(false);

  if (!open || !result) return null;

  const isDark = theme === 'dark';
  const surfaceCls = isDark
    ? 'border-slate-700 bg-slate-900 text-slate-100'
    : 'border-slate-200 bg-white text-slate-800';
  const cardCls = isDark
    ? 'border-slate-700/80 bg-slate-800/70'
    : 'border-slate-200 bg-slate-50';

  const verif = result.verification;
  const opt = result.layoutOptimization;
  const planUpd = result.planUpdate;
  const adapt = result.adaptationReport;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[88vh] w-full max-w-4xl flex-col rounded-2xl border shadow-2xl ${surfaceCls}`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-400/20 px-5 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold">Inspektor 16-Etapowego Agenta AI</h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  result.success
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : result.cancelled
                      ? 'bg-amber-500/15 text-amber-500'
                      : 'bg-rose-500/15 text-rose-500'
                }`}
              >
                {result.success ? '✓ Atomowa dostawa OK' : result.cancelled ? 'Anulowano (Rollback OK)' : 'Błąd / Rollback'}
              </span>
              {result.registeredSingleUndoStep && (
                <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-400">
                  1 Krok Undo/Redo
                </span>
              )}
              {result.disposedStaging && (
                <span className="rounded-full bg-slate-500/15 px-2.5 py-0.5 text-[11px] font-semibold opacity-80">
                  Staging zwolniony
                </span>
              )}
            </div>
            <p className="mt-1 text-xs opacity-70">
              Run: <code className="font-mono">{result.runId}</code> · Model:{' '}
              <strong>{result.modelUsed}</strong> · Czas: <strong>{result.durationMs} ms</strong>
              {result.designSpec?.tokens.paletteName ? (
                <> · Motyw: <strong>{result.designSpec.tokens.paletteName}</strong></>
              ) : null}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const md = formatPipelineRunReportMarkdown(result);
                void navigator.clipboard?.writeText(md);
                setCopiedReport(true);
                setTimeout(() => setCopiedReport(false), 1800);
              }}
              className="rounded-lg border border-indigo-400/40 bg-indigo-500/10 px-2.5 py-1 text-[11px] font-semibold text-indigo-400 hover:bg-indigo-500/20"
            >
              {copiedReport ? '✓ Skopiowano MD' : '📋 Raport MD'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-2.5 py-1 text-sm opacity-70 hover:bg-slate-500/15 hover:opacity-100"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-2 gap-2.5 border-b border-slate-400/20 px-5 py-3 sm:grid-cols-4">
          <div className={`rounded-xl border p-2.5 ${cardCls}`}>
            <div className="text-[10px] uppercase tracking-wider opacity-65">Wynik Ogólny</div>
            <div className="mt-0.5 text-lg font-extrabold text-indigo-500">
              {verif ? `${verif.overallScore}/100` : '—'}
            </div>
          </div>
          <div className={`rounded-xl border p-2.5 ${cardCls}`}>
            <div className="text-[10px] uppercase tracking-wider opacity-65">Jakość Wizualna</div>
            <div className="mt-0.5 text-lg font-extrabold text-emerald-500">
              {verif ? `${verif.visualReport.visualScore}/100` : '—'}
            </div>
          </div>
          <div className={`rounded-xl border p-2.5 ${cardCls}`}>
            <div className="text-[10px] uppercase tracking-wider opacity-65">Przecięcia krawędzi</div>
            <div className="mt-0.5 text-lg font-extrabold">
              {opt ? `${opt.crossingCountBefore} → ${opt.crossingCountAfter}` : '—'}
            </div>
          </div>
          <div className={`rounded-xl border p-2.5 ${cardCls}`}>
            <div className="text-[10px] uppercase tracking-wider opacity-65">Wymagania</div>
            <div className="mt-0.5 text-lg font-extrabold text-sky-500">
              {planUpd
                ? `${planUpd.completedCount}/${planUpd.requirementStatuses.length}`
                : '—'}
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1.5 border-b border-slate-400/20 px-5 py-2.5">
          {(
            [
              ['stages', 'Timeline (16 Etapów)'],
              ['requirements', 'Pokrycie Wymagań'],
              ['quality', 'Audyt Wizualny & Geometria'],
              ['delivery', 'Bezpieczeństwo i Atomowość'],
            ] as Array<[InspectorTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === id
                  ? 'bg-[#6965db] text-white'
                  : 'opacity-70 hover:bg-slate-500/15 hover:opacity-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 text-xs">
          {tab === 'stages' && (
            <div className="space-y-2">
              {result.stages.map((st) => {
                const badgeCls =
                  st.status === 'completed'
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : st.status === 'skipped'
                      ? 'bg-sky-500/15 text-sky-400'
                      : st.status === 'failed'
                        ? 'bg-rose-500/15 text-rose-500'
                        : 'bg-slate-500/15 opacity-70';
                return (
                  <div
                    key={st.stage}
                    className={`flex items-start justify-between gap-3 rounded-xl border p-3 ${cardCls}`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] font-bold opacity-60">
                          #{String(st.stage).padStart(2, '0')}
                        </span>
                        <span className="font-bold">{st.title}</span>
                      </div>
                      {(st.summary || st.skippedReason) && (
                        <p className="mt-1 text-[11px] opacity-80">
                          {st.summary ?? st.skippedReason}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {typeof st.durationMs === 'number' && (
                        <span className="font-mono text-[10px] opacity-60">
                          {st.durationMs} ms
                        </span>
                      )}
                      <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${badgeCls}`}>
                        {st.status}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'requirements' && (
            <div className="space-y-2">
              {!planUpd || planUpd.requirementStatuses.length === 0 ? (
                <p className="opacity-70">Brak zarejestrowanych wymagań w tym przebiegu.</p>
              ) : (
                planUpd.requirementStatuses.map((req) => (
                  <div
                    key={req.requirementId}
                    className={`flex items-start justify-between gap-3 rounded-xl border p-3 ${cardCls}`}
                  >
                    <div>
                      <div className="font-semibold">{req.description}</div>
                      <div className="mt-1 text-[11px] opacity-70">
                        Spełnione przez: {req.fulfilledByElementIds.length} el.
                        {req.notes ? ` · ${req.notes}` : ''}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                        req.status === 'completed'
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : req.status === 'modified'
                            ? 'bg-indigo-500/15 text-indigo-400'
                            : 'bg-amber-500/15 text-amber-500'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'quality' && (
            <div className="space-y-3">
              {verif && (
                <div className={`rounded-xl border p-3 ${cardCls}`}>
                  <div className="font-bold">Podsumowanie weryfikacji offscreen (Etapy 10–13)</div>
                  <p className="mt-1 opacity-80">{verif.summary}</p>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
                    <div>Pętle korekty: <strong>{verif.correctionPassesCompleted}</strong></div>
                    <div>Błędy krytyczne: <strong>{verif.remainingCriticalCount}</strong></div>
                    <div>Poważne uwagi: <strong>{verif.remainingMajorCount}</strong></div>
                  </div>
                </div>
              )}

              {adapt && (
                <div className={`rounded-xl border p-3 ${cardCls}`}>
                  <div className="font-bold">Adaptacja HTML+CSS & Komponenty</div>
                  <p className="mt-1 opacity-80">
                    Pominięto etap 05: <strong>{adapt.skipped ? 'Tak (natywne bloki)' : 'Nie'}</strong> ·
                    Custom HTML widgety: <strong>{adapt.customGeneratedCount}</strong> ·
                    Sanityzacja XSS: <strong>{adapt.allValidated ? 'Przeszła ✓' : 'Uwagi'}</strong>
                  </p>
                </div>
              )}

              {opt && (
                <div className={`rounded-xl border p-3 ${cardCls}`}>
                  <div className="font-bold">Globalna Optymalizacja Układu (Etap 15)</div>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-[11px]">
                    <div>Wyrównano: <strong>{opt.alignedCount}</strong></div>
                    <div>Przeroutowano strzałek: <strong>{opt.reroutedEdgesCount}</strong></div>
                    <div>Kolizje pozostałe: <strong>{opt.overlapsRemaining}</strong></div>
                    <div>Dopasowanie do sceny: <strong>{opt.fitsDestinationNaturally ? 'Tak' : 'Skorygowano'}</strong></div>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'delivery' && (
            <div className="space-y-2.5">
              <div className={`rounded-xl border p-3 ${cardCls}`}>
                <div className="font-bold">Kontrola równoległych zmian na widocznej tablicy</div>
                <p className="mt-1 opacity-80">{result.concurrentCheck.summary}</p>
                <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                  <div>Dodane w trakcie: <strong>{result.concurrentCheck.addedByUserIds.length}</strong></div>
                  <div>Zmodyfikowane: <strong>{result.concurrentCheck.modifiedByUserIds.length}</strong></div>
                  <div>Usunięte: <strong>{result.concurrentCheck.deletedByUserIds.length}</strong></div>
                  <div>Konflikty: <strong>{result.concurrentCheck.conflictingIds.length}</strong></div>
                </div>
              </div>

              <div className={`rounded-xl border p-3 ${cardCls}`}>
                <div className="font-bold">Izolacja pamięci i historia Undo/Redo</div>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 opacity-80">
                  <li>Wszystkie etapy 01–15 wykonano na niewidzialnej instancji <code>InvisibleStagingCanvas</code>.</li>
                  <li>Wersje robocze i pętle korekcyjne nigdy nie trafiły na widoczne płótno ani do stosu Undo.</li>
                  <li>Finalny commit zarejestrowano jako pojedynczą operację atomową w <code>CanvasEngine</code>.</li>
                  <li>Zasoby tymczasowe po dostawie zostały bezpiecznie zwolnione: <strong>{result.disposedStaging ? 'TAK' : 'NIE'}</strong>.</li>
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
