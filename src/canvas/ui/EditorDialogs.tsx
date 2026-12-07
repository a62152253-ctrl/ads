import { useEffect, useMemo, useState } from 'react';
import type { ChartKind } from '../connectors/ChartImporter';
import { exportSceneToMermaid } from '../connectors/MermaidImporter';
import type {
  BaseElement,
  BinaryFileData,
  Collaborator,
  ThemeMode,
} from '../core/types';
import {
  exportSceneToInteractiveHtml,
  exportSceneToMarkdown,
  exportSceneToSvgString,
  type ImageExportOptions,
} from '../persistence/ImageExportEngine';
import {
  computeSnapshotDiff,
  deleteSceneSnapshot,
  loadSceneSnapshots,
  parseSnapshotElements,
  saveSceneSnapshot,
  type SceneSnapshot,
} from '../persistence/VersionSnapshots';

export type ActiveDialogType =
  | null
  | 'export'
  | 'mermaid'
  | 'chart'
  | 'collab'
  | 'help'
  | 'link'
  | 'embed'
  | 'addLibrary'
  | 'snapshots'
  | 'confirmReset';

interface EditorDialogsProps {
  dialog: ActiveDialogType;
  theme: ThemeMode;
  elements: BaseElement[];
  selectedIds: string[];
  files: Record<string, BinaryFileData>;
  canvasKey?: string;
  canvasTitle?: string;
  hasSelection: boolean;
  collabActive: boolean;
  collabMode?: 'websocket' | 'broadcast';
  shareUrl: string | null;
  collaborators: Collaborator[];
  initialLinkValue?: string;
  onClose: () => void;
  onExportPng: (opts: ImageExportOptions) => void;
  onExportSvg: (opts: ImageExportOptions) => void;
  onCopyPng: (opts: ImageExportOptions) => void;
  onImportMermaid: (code: string) => Promise<string | null> | string | null;
  onImportChart: (csv: string, kind: ChartKind) => Promise<string | null> | string | null;
  onStartCollab: () => void;
  onJoinCollab: (roomLinkOrId: string) => void;
  onStopCollab: () => void;
  onSaveLink: (url: string | null) => void;
  onSubmitEmbed: (url: string) => void;
  onSubmitAddLibrary: (name: string) => void;
  onRestoreSnapshot?: (elements: BaseElement[], label: string) => void;
  onConfirmReset?: () => void;
}

const MERMAID_TEMPLATES: Record<string, string> = {
  Flowchart: `flowchart LR
  subgraph Backend
    API[API Gateway] --> Auth{Auth PHP}
    Auth -->|OK| DB[(SQLite)]
  end
  UI([Frontend TSX]) --> API`,
  Sequence: `sequenceDiagram
  participant User as Użytkownik
  participant UI as ExcaliCanvas
  participant PHP as PHP API
  User->>UI: Kliknij Zapisz
  UI->>PHP: PUT /api/canvases/1
  PHP-->>UI: 200 OK`,
  State: `stateDiagram-v2
  [*] --> Edycja
  Edycja --> Podgląd : Tryb Podglądu
  Podgląd --> Edycja : Edytuj
  Edycja --> [*]`,
  Class: `classDiagram
  class CanvasEngine {
    +createElement()
    +undo()
  }
  class Scene {
    +getElements()
  }
  CanvasEngine --> Scene : zarządza`,
  ERD: `erDiagram
  USERS ||--o{ ORDERS : sklada
  ORDERS ||--|{ ORDER_ITEMS : zawiera
  USERS {
    uuid id PK
    string email
  }
  ORDERS {
    uuid id PK
    uuid user_id FK
    Mistral->>Excali: OK`,
  Mindmap: `mindmap
  root((Produkt SaaS))
    Architektura
      API Gateway
      PostgreSQL
      Redis Cache
    Wzrost
      Onboarding
      Analityka`,
  Gantt: `gantt
  title Plan Wdrożenia AI Pipeline
  section Rdzeń
  Invisible Staging :crit, 4d
  Offscreen Audit :active, 3d
  section UI
  Progress Pill & Inspector :3d`,
  Journey: `journey
  title Doświadczenie Użytkownika
  section Generowanie AI
    Wpisanie promptu: 5: Użytkownik
    Praca na ukrytym płótnie: 5: Agent
    Atomowa dostawa 16 etapów: 5: Użytkownik`,
  Pie: `pie title Podział Czasu Pracy
  "Architektura AI" : 45
  "Narzędzia i Układ" : 35
  "Testy i Audyt" : 20`,
};

const CSV_TEMPLATES: Record<string, string> = {
  Jednoseryjny: `Miesiąc,Użytkownicy
Sty,120
Lut,190
Mar,260
Kwi,340
Maj,410`,
  Wieloseryjny: `Kwartał,Przychód,Koszty
Q1,180,110
Q2,240,130
Q3,310,165
Q4,420,190`,
  Lejek: `Etap,Konwersja
Odwiedziny,1200
Rejestracja,540
Aktywacja,310
Płatny Plan,145`,
};

export function EditorDialogs(props: EditorDialogsProps) {
  const [exportArea, setExportArea] = useState<'entire' | 'selection'>('entire');
  const [exportScale, setExportScale] = useState<1 | 2 | 3>(2);
  const [includeBg, setIncludeBg] = useState(true);
  const [embedScene, setEmbedScene] = useState(true);
  const [exportTab, setExportTab] = useState<'image' | 'html' | 'markdown' | 'mermaid'>('image');
  const [exportCopied, setExportCopied] = useState(false);

  const [snapshots, setSnapshots] = useState<SceneSnapshot[]>([]);
  const [snapLabel, setSnapLabel] = useState('');

  const [mermaidCode, setMermaidCode] = useState(MERMAID_TEMPLATES.Flowchart);
  const [mermaidError, setMermaidError] = useState<string | null>(null);

  const [csvText, setCsvText] = useState(CSV_TEMPLATES.Jednoseryjny);
  const [chartKind, setChartKind] = useState<ChartKind>('bar');
  const [chartError, setChartError] = useState<string | null>(null);

  const [joinInput, setJoinInput] = useState('');
  const [collabCopied, setCollabCopied] = useState(false);
  const [collabError, setCollabError] = useState<string | null>(null);
  const [linkInput, setLinkInput] = useState(props.initialLinkValue ?? 'https://');
  const [embedInput, setEmbedInput] = useState('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  const [libName, setLibName] = useState('Mój komponent');

  useEffect(() => {
    if (props.dialog === 'link') {
      setLinkInput(props.initialLinkValue || 'https://');
    } else if (props.dialog === 'addLibrary') {
      setLibName('Mój komponent');
    } else if (props.dialog === 'mermaid') {
      setMermaidError(null);
    } else if (props.dialog === 'chart') {
      setChartError(null);
    } else if (props.dialog === 'collab') {
      setCollabError(null);
      setCollabCopied(false);
    } else if (props.dialog === 'snapshots') {
      setSnapshots(loadSceneSnapshots(props.canvasKey ?? 'default'));
      setSnapLabel('');
    } else if (props.dialog === 'export') {
      setExportCopied(false);
    }
  }, [props.dialog, props.initialLinkValue, props.canvasKey]);

  const exportOpts: ImageExportOptions = useMemo(
    () => ({
      area: exportArea === 'selection' && props.hasSelection ? 'selection' : 'entire',
      scale: exportScale,
      includeBackground: includeBg,
      embedSceneData: embedScene,
      theme: props.theme,
    }),
    [embedScene, exportArea, exportScale, includeBg, props.hasSelection, props.theme],
  );

  const previewSvgUrl = useMemo(() => {
    if (props.dialog !== 'export') return null;
    const svg = exportSceneToSvgString(
      props.elements,
      props.selectedIds,
      props.files,
      { ...exportOpts, scale: 1 },
    );
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }, [exportOpts, props.dialog, props.elements, props.files, props.selectedIds]);

  const textExportContent = useMemo(() => {
    if (props.dialog !== 'export') return '';
    if (exportTab === 'markdown') {
      return exportSceneToMarkdown(props.elements, props.canvasTitle || 'ExcaliCanvas');
    }
    if (exportTab === 'mermaid') {
      return exportSceneToMermaid(props.elements, 'LR');
    }
    if (exportTab === 'html') {
      return exportSceneToInteractiveHtml(
        props.elements,
        props.selectedIds,
        props.files,
        exportOpts,
        props.canvasTitle || 'ExcaliCanvas',
      );
    }
    return '';
  }, [exportOpts, exportTab, props.canvasTitle, props.dialog, props.elements, props.files, props.selectedIds]);

  const downloadTextFile = (content: string, ext: string, mime: string) => {
    const slug = (props.canvasTitle || 'excalicanvas').toLowerCase().replace(/[^a-z0-9]+/gi, '-');
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug || 'board'}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!props.dialog) return null;

  const isDark = props.theme === 'dark';
  const cardCls = isDark
    ? 'border-[#363640] bg-[#232329] text-[#e2e2e8]'
    : 'border-[#ececf0] bg-white text-[#1b1b1f]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
      onClick={props.onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl ${cardCls}`}
      >
        {props.dialog === 'export' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Studio Eksportu</h2>
              <button type="button" onClick={props.onClose} className="rounded-md px-2 py-0.5 text-sm opacity-60 hover:opacity-100">✕</button>
            </div>

            <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-500/10 p-1 text-[11px] font-semibold">
              {(
                [
                  ['image', 'PNG / SVG'],
                  ['html', 'HTML Live'],
                  ['markdown', 'Markdown'],
                  ['mermaid', 'Mermaid'],
                ] as const
              ).map(([tabKey, label]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => {
                    setExportTab(tabKey);
                    setExportCopied(false);
                  }}
                  className={`rounded-lg py-1.5 transition-colors ${
                    exportTab === tabKey ? 'bg-[#6965db] text-white' : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {exportTab === 'image' && (
              <>
                {previewSvgUrl && (
                  <div
                    className="flex h-44 w-full items-center justify-center overflow-hidden rounded-xl border border-slate-300/40 p-2"
                    style={{
                      backgroundImage:
                        'linear-gradient(45deg, rgba(148,163,184,0.14) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.14) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.14) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.14) 75%)',
                      backgroundSize: '16px 16px',
                      backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0',
                    }}
                  >
                    <img
                      src={previewSvgUrl}
                      alt="Podgląd eksportu"
                      className="max-h-full max-w-full rounded object-contain shadow-sm"
                    />
                  </div>
                )}

                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span>Obszar eksportu</span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => setExportArea('entire')}
                        className={`rounded-lg px-2.5 py-1 font-medium ${exportArea === 'entire' ? 'bg-[#6965db] text-white' : 'bg-slate-500/15'}`}
                      >
                        Cały canvas
                      </button>
                      <button
                        type="button"
                        disabled={!props.hasSelection}
                        onClick={() => setExportArea('selection')}
                        className={`rounded-lg px-2.5 py-1 font-medium disabled:opacity-40 ${exportArea === 'selection' ? 'bg-[#6965db] text-white' : 'bg-slate-500/15'}`}
                      >
                        Zaznaczenie
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span>Skala</span>
                    <div className="flex gap-1">
                      {([1, 2, 3] as Array<1 | 2 | 3>).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setExportScale(s)}
                          className={`rounded-lg px-2.5 py-1 font-medium ${exportScale === s ? 'bg-[#6965db] text-white' : 'bg-slate-500/15'}`}
                        >
                          {s}×
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-center justify-between">
                    <span>Dołącz tło</span>
                    <input type="checkbox" checked={includeBg} onChange={(e) => setIncludeBg(e.target.checked)} className="accent-[#6965db]" />
                  </label>

                  <label className="flex cursor-pointer items-center justify-between">
                    <span>Osadź edytowalną scenę w PNG / SVG</span>
                    <input type="checkbox" checked={embedScene} onChange={(e) => setEmbedScene(e.target.checked)} className="accent-[#6965db]" />
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => { props.onExportPng(exportOpts); props.onClose(); }}
                    className="rounded-xl bg-[#6965db] py-2 text-xs font-semibold text-white hover:bg-[#5753d0]"
                  >
                    Pobierz PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => { props.onExportSvg(exportOpts); props.onClose(); }}
                    className="rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                  >
                    Pobierz SVG
                  </button>
                  <button
                    type="button"
                    onClick={() => { props.onCopyPng(exportOpts); props.onClose(); }}
                    className="rounded-xl border border-slate-400/50 py-2 text-xs font-semibold hover:bg-slate-500/10"
                  >
                    Do schowka
                  </button>
                </div>
              </>
            )}

            {exportTab !== 'image' && (
              <div className="space-y-3">
                <p className="text-[11px] opacity-75">
                  {exportTab === 'html'
                    ? 'Samodzielny plik HTML łączący grafikę SVG z aktywnymi blokami HTML/CSS.'
                    : exportTab === 'markdown'
                      ? 'Dokumentacja Markdown (ramki, bloki Smart, tabele ERD, notatki i połączenia).'
                      : 'Automatycznie wygenerowany diagram Mermaid z aktualnych bloków i strzałek.'}
                </p>
                <textarea
                  readOnly
                  rows={9}
                  value={textExportContent}
                  className="w-full rounded-xl border border-slate-400/40 bg-slate-950 p-2.5 font-mono text-[11px] text-slate-100 outline-none"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard?.writeText(textExportContent).catch(() => {});
                      setExportCopied(true);
                    }}
                    className="flex-1 rounded-xl border border-slate-400/40 py-2 text-xs font-semibold hover:bg-slate-500/10"
                  >
                    {exportCopied ? '✓ Skopiowano' : 'Kopiuj kod'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const ext = exportTab === 'html' ? 'html' : exportTab === 'markdown' ? 'md' : 'mmd';
                      const mime = exportTab === 'html' ? 'text/html;charset=utf-8' : 'text/plain;charset=utf-8';
                      downloadTextFile(textExportContent, ext, mime);
                    }}
                    className="flex-1 rounded-xl bg-[#6965db] py-2 text-xs font-semibold text-white hover:bg-[#5753d0]"
                  >
                    Pobierz .{exportTab === 'html' ? 'html' : exportTab === 'markdown' ? 'md' : 'mmd'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {props.dialog === 'mermaid' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Import Mermaid (deterministyczny, bez AI)</h2>
              <button type="button" onClick={props.onClose} className="text-sm opacity-60 hover:opacity-100">✕</button>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {Object.entries(MERMAID_TEMPLATES).map(([name, tpl]) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    setMermaidCode(tpl);
                    setMermaidError(null);
                  }}
                  className="rounded-lg bg-slate-500/15 px-2.5 py-1 font-medium hover:bg-[#6965db] hover:text-white"
                >
                  {name}
                </button>
              ))}
            </div>
            <textarea
              value={mermaidCode}
              onChange={(e) => setMermaidCode(e.target.value)}
              rows={8}
              className="w-full rounded-xl border border-slate-400/50 bg-transparent p-2.5 font-mono text-xs outline-none focus:border-[#6965db]"
            />
            {mermaidError && <p className="text-xs text-rose-500">{mermaidError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={props.onClose} className="rounded-xl px-3 py-1.5 text-xs hover:bg-slate-500/10">Anuluj</button>
              <button
                type="button"
                onClick={() => {
                  void Promise.resolve(props.onImportMermaid(mermaidCode)).then((err) => {
                    if (err) setMermaidError(err);
                    else {
                      setMermaidError(null);
                      props.onClose();
                    }
                  });
                }}
                className="rounded-xl bg-[#6965db] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#5753d0]"
              >
                Wstaw jako obiekty
              </button>
            </div>
          </div>
        )}

        {props.dialog === 'chart' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Wykres z danych CSV (bez AI)</h2>
              <button type="button" onClick={props.onClose} className="text-sm opacity-60 hover:opacity-100">✕</button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    ['bar', 'Słupkowy'],
                    ['stacked_bar', 'Skumulowany'],
                    ['line', 'Liniowy'],
                    ['area', 'Warstwowy'],
                    ['pie', 'Rozkład'],
                    ['donut', 'Donut'],
                    ['radar', 'Radar'],
                    ['funnel', 'Lejek'],
                  ] as Array<[ChartKind, string]>
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setChartKind(k)}
                    className={`rounded-lg px-2.5 py-1 font-medium ${chartKind === k ? 'bg-[#6965db] text-white' : 'bg-slate-500/15'}`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                {Object.entries(CSV_TEMPLATES).map(([name, tpl]) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setCsvText(tpl)}
                    className="rounded-lg bg-slate-500/10 px-2 py-1 text-[11px] hover:bg-slate-500/20"
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              rows={6}
              className="w-full rounded-xl border border-slate-400/50 bg-transparent p-2.5 font-mono text-xs outline-none focus:border-[#6965db]"
            />
            {chartError && <p className="text-xs text-rose-500">{chartError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={props.onClose} className="rounded-xl px-3 py-1.5 text-xs hover:bg-slate-500/10">Anuluj</button>
              <button
                type="button"
                onClick={() => {
                  void Promise.resolve(props.onImportChart(csvText, chartKind)).then((err) => {
                    if (err) setChartError(err);
                    else {
                      setChartError(null);
                      props.onClose();
                    }
                  });
                }}
                className="rounded-xl bg-[#6965db] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#5753d0]"
              >
                Generuj wykres
              </button>
            </div>
          </div>
        )}

        {props.dialog === 'collab' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Współpraca na żywo (AES-GCM E2EE)</h2>
              <button type="button" onClick={props.onClose} className="text-sm opacity-60 hover:opacity-100">✕</button>
            </div>
            <p className="text-xs opacity-75">
              Dane sceny, obrazy i kursory są szyfrowane end-to-end w przeglądarce (AES-128-GCM). Klucz zostaje w fragmencie `#key=...`.
            </p>

            {props.collabActive && props.shareUrl ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs">
                  <p className="font-semibold text-emerald-500">
                    Sesja aktywna ·{' '}
                    {props.collabMode === 'websocket'
                      ? 'WebSocket Relay'
                      : 'Lokalne karty przeglądarki (BroadcastChannel)'}
                  </p>
                  <p className="mt-1 break-all font-mono text-[11px]">{props.shareUrl}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(props.shareUrl || '').then(() => {
                        setCollabCopied(true);
                        window.setTimeout(() => setCollabCopied(false), 1800);
                      });
                    }}
                    className="flex-1 rounded-xl bg-[#6965db] py-2 text-xs font-semibold text-white hover:bg-[#5753d0]"
                  >
                    {collabCopied ? '✓ Skopiowano link' : 'Kopiuj link sesji'}
                  </button>
                  <button
                    type="button"
                    onClick={props.onStopCollab}
                    className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500"
                  >
                    Zakończ
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl border border-slate-400/30 bg-slate-500/10 px-3 py-2 text-[11px] opacity-85">
                  Domyślny tryb używa <span className="font-semibold">BroadcastChannel</span> (synchronizacja na żywo między kartami tej samej przeglądarki). Do pracy między urządzeniami ustaw <code className="font-mono">localStorage.excalicanvas_ws_url</code>.
                </div>
                <button
                  type="button"
                  onClick={props.onStartCollab}
                  className="w-full rounded-xl bg-[#6965db] py-2.5 text-xs font-semibold text-white hover:bg-[#5753d0]"
                >
                  Rozpocznij nową sesję współpracy
                </button>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={joinInput}
                    onChange={(e) => {
                      setJoinInput(e.target.value);
                      setCollabError(null);
                    }}
                    placeholder="Wklej link sesji (#room=...&key=...)"
                    className="flex-1 rounded-xl border border-slate-400/50 bg-transparent px-3 py-1.5 text-xs outline-none focus:border-[#6965db]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!joinInput.includes('room=') || !joinInput.includes('key=')) {
                        setCollabError('Wklej pełny link lub fragment zawierający #room=...&key=...');
                        return;
                      }
                      props.onJoinCollab(joinInput);
                    }}
                    className="rounded-xl border border-slate-400/50 px-3 py-1.5 text-xs font-semibold hover:bg-slate-500/10"
                  >
                    Dołącz
                  </button>
                </div>
                {collabError && <p className="text-xs text-rose-500">{collabError}</p>}
              </div>
            )}
          </div>
        )}

        {props.dialog === 'link' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Link elementu</h2>
              <button type="button" onClick={props.onClose} className="text-sm opacity-60 hover:opacity-100">✕</button>
            </div>
            <input
              type="url"
              value={linkInput}
              onChange={(e) => setLinkInput(e.target.value)}
              placeholder="https://example.com"
              className="w-full rounded-xl border border-slate-400/50 bg-transparent px-3 py-2 text-xs outline-none focus:border-[#6965db]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  props.onSaveLink(null);
                  props.onClose();
                }}
                className="rounded-xl px-3 py-1.5 text-xs text-rose-500 hover:bg-rose-500/10"
              >
                Usuń link
              </button>
              <button
                type="button"
                onClick={() => {
                  props.onSaveLink(linkInput.trim() || null);
                  props.onClose();
                }}
                className="rounded-xl bg-[#6965db] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#5753d0]"
              >
                Zapisz link
              </button>
            </div>
          </div>
        )}

        {props.dialog === 'embed' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Osadź stronę (YouTube / HTTPS)</h2>
              <button type="button" onClick={props.onClose} className="text-sm opacity-60 hover:opacity-100">✕</button>
            </div>
            <input
              type="url"
              value={embedInput}
              onChange={(e) => setEmbedInput(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="w-full rounded-xl border border-slate-400/50 bg-transparent px-3 py-2 text-xs outline-none focus:border-[#6965db]"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={props.onClose} className="rounded-xl px-3 py-1.5 text-xs hover:bg-slate-500/10">Anuluj</button>
              <button
                type="button"
                onClick={() => {
                  if (embedInput.trim()) {
                    props.onSubmitEmbed(embedInput.trim());
                    props.onClose();
                  }
                }}
                className="rounded-xl bg-[#6965db] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#5753d0]"
              >
                Osadź na tablicy
              </button>
            </div>
          </div>
        )}

        {props.dialog === 'addLibrary' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Dodaj do biblioteki</h2>
              <button type="button" onClick={props.onClose} className="text-sm opacity-60 hover:opacity-100">✕</button>
            </div>
            <input
              type="text"
              value={libName}
              onChange={(e) => setLibName(e.target.value)}
              placeholder="Nazwa komponentu"
              className="w-full rounded-xl border border-slate-400/50 bg-transparent px-3 py-2 text-xs outline-none focus:border-[#6965db]"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={props.onClose} className="rounded-xl px-3 py-1.5 text-xs hover:bg-slate-500/10">Anuluj</button>
              <button
                type="button"
                onClick={() => {
                  props.onSubmitAddLibrary(libName.trim() || 'Komponent');
                  props.onClose();
                }}
                className="rounded-xl bg-[#6965db] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#5753d0]"
              >
                Zapisz komponent
              </button>
            </div>
          </div>
        )}

        {props.dialog === 'help' && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Skróty klawiszowe ExcaliCanvas</h2>
              <button type="button" onClick={props.onClose} className="text-sm opacity-60 hover:opacity-100">✕</button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div><kbd className="font-mono font-bold">V / R / D / O</kbd> Select / Rect / Diamond / Ellipse</div>
              <div><kbd className="font-mono font-bold">A / L / T / N</kbd> Arrow / Line / Text / Note</div>
              <div><kbd className="font-mono font-bold">1 / 2 / 3 / 4</kbd> Pencil / Pen / Brush / Marker</div>
              <div><kbd className="font-mono font-bold">E / F / K / H</kbd> Eraser / Frame / Laser / Hand</div>
              <div><kbd className="font-mono font-bold">Ctrl + Z / Y</kbd> Cofnij / Ponów</div>
              <div><kbd className="font-mono font-bold">Ctrl + D / C / V</kbd> Duplikuj / Kopiuj / Wklej</div>
              <div><kbd className="font-mono font-bold">Ctrl + G / Shift+G</kbd> Grupuj / Rozgrupuj</div>
              <div><kbd className="font-mono font-bold">Ctrl + K / S</kbd> Szukaj / Zapisz w bazie</div>
              <div><kbd className="font-mono font-bold">[ / ]</kbd> Warstwa niżej / wyżej</div>
              <div><kbd className="font-mono font-bold">Strzałki / +Shift</kbd> Przesuń o 1px / 10px</div>
              <div><kbd className="font-mono font-bold">Ctrl + 0 / 1 / ±</kbd> Reset / Dopasuj / Zoom</div>
              <div><kbd className="font-mono font-bold">Spacja + przeciąg</kbd> Przesuwanie tablicy</div>
              <div><kbd className="font-mono font-bold">2× klik w tło</kbd> Szybki tekst</div>
              <div><kbd className="font-mono font-bold">Alt + klik w punkt</kbd> Usuń wierzchołek strzałki</div>
            </div>
          </div>
        )}

        {props.dialog === 'snapshots' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Historia wersji / Migawki</h2>
              <button type="button" onClick={props.onClose} className="text-sm opacity-60 hover:opacity-100">✕</button>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={snapLabel}
                onChange={(e) => setSnapLabel(e.target.value)}
                placeholder="Nazwa migawki np. Przed refaktorem API"
                className="flex-1 rounded-xl border border-slate-400/50 bg-transparent px-3 py-1.5 text-xs outline-none focus:border-[#6965db]"
              />
              <button
                type="button"
                onClick={() => {
                  const key = props.canvasKey ?? 'default';
                  saveSceneSnapshot(key, props.elements, snapLabel);
                  setSnapshots(loadSceneSnapshots(key));
                  setSnapLabel('');
                }}
                className="rounded-xl bg-[#6965db] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#5753d0]"
              >
                + Zapisz punkt
              </button>
            </div>

            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {snapshots.length === 0 && (
                <p className="py-6 text-center text-xs opacity-60">
                  Brak zapisanych migawek lokalnych. Utwórz pierwszą powyżej.
                </p>
              )}
              {snapshots.map((snap) => {
                const snapEls = parseSnapshotElements(snap);
                const diff = computeSnapshotDiff(snapEls, props.elements);
                return (
                  <div
                    key={snap.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-400/30 p-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{snap.label}</p>
                      <p className="text-[10px] opacity-65">
                        {new Date(snap.createdAt).toLocaleString('pl-PL')} · {snap.elementCount} el. ·{' '}
                        <span className="font-mono">
                          +{diff.added} / -{diff.removed} / ~{diff.modified}
                        </span>
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          props.onRestoreSnapshot?.(snapEls, snap.label);
                          props.onClose();
                        }}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                      >
                        Przywróć
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSnapshots(deleteSceneSnapshot(props.canvasKey ?? 'default', snap.id));
                        }}
                        className="rounded-lg px-2 py-1 text-[11px] text-rose-500 hover:bg-rose-500/15"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {props.dialog === 'confirmReset' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Wyczyścić całą tablicę?</h2>
              <button type="button" onClick={props.onClose} className="text-sm opacity-60 hover:opacity-100">✕</button>
            </div>
            <p className="text-xs opacity-80">
              Usuniesz wszystkie elementy z bieżącego widoku tablicy. W każdej chwili możesz cofnąć tę operację skrótem <kbd className="rounded bg-slate-500/15 px-1.5 py-0.5 font-mono">Ctrl+Z</kbd>.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={props.onClose}
                className="rounded-xl px-3.5 py-2 text-xs font-medium hover:bg-slate-500/10"
              >
                Anuluj
              </button>
              <button
                type="button"
                onClick={() => {
                  props.onConfirmReset?.();
                  props.onClose();
                }}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500"
              >
                Wyczyść tablicę
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
