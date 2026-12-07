import { useMemo, useState } from 'react';
import type { BaseElement, ThemeMode } from '../core/types';
import {
  exportErdElementsToSqlDdl,
  importDockerComposeToElements,
  importSqlDdlToErdElements,
  importTypeScriptInterfacesToUml,
} from '../persistence/ImportExportProEngine';
import { buildMindmapFromOutline } from '../tools/SmartMindmapController';
import {
  createKanbanBoardScaffold,
  createPresentationSlideDeck,
} from '../tools/AdvancedCanvasTools';
import {
  instantiateStencilPreset,
  STENCIL_PRESETS_CATALOG,
  type StencilPresetId,
} from '../tools/DiagramStencilEngine';
import {
  buildC4ContainerScene,
  buildSequenceDiagramScene,
} from '../connectors/SequenceAndUmlBuilder';
import {
  importGraphQlSchemaToElements,
  importOpenApiSpecToElements,
  importPrismaSchemaToErd,
} from '../persistence/OpenApiAndGraphQlImporter';
import { exportSceneWithFormat, type ExtendedExportFormat } from '../persistence/ExportFormatsEngine';

interface QuickBuildersModalProps {
  open: boolean;
  theme: ThemeMode;
  elements: BaseElement[];
  originX: number;
  originY: number;
  onClose: () => void;
  onInsertElements: (added: BaseElement[], message: string) => void;
}

type BuilderTab =
  | 'stencils'
  | 'sql'
  | 'prisma'
  | 'graphql'
  | 'openapi'
  | 'typescript'
  | 'docker'
  | 'mindmap'
  | 'export';

const SAMPLE_SQL = `CREATE TABLE organizations (
  id UUID PRIMARY KEY,
  slug VARCHAR(64) NOT NULL,
  plan_tier VARCHAR(24)
);

CREATE TABLE users (
  id UUID PRIMARY KEY,
  org_id UUID REFERENCES organizations(id),
  email VARCHAR(255) NOT NULL,
  role VARCHAR(32)
);

CREATE TABLE canvases (
  id UUID PRIMARY KEY,
  org_id UUID REFERENCES organizations(id),
  owner_id UUID REFERENCES users(id),
  title TEXT,
  updated_at TIMESTAMPTZ
);`;

const SAMPLE_TS = `export interface WorkspaceProject {
  id: string;
  name: string;
  ownerId: string;
}

export interface CanvasBoard extends WorkspaceProject {
  revision: number;
  elementsCount: number;
  isPublic: boolean;
}`;

const SAMPLE_COMPOSE = `services:
  gateway:
    image: traefik:v3.0
    depends_on:
      - api
  api:
    image: node:22-alpine
    depends_on:
      - postgres
      - redis
  postgres:
    image: postgres:16
  redis:
    image: redis:7-alpine`;

const SAMPLE_MINDMAP = `Strategia Produktu 2026
  AI Autonomous Engine
    16-etapowy pipeline
    Niewidzialna tablica robocza
    Audyt kontrastu WCAG
  Edytor i Narzędzia
    Multi-mode Auto-Layout
    Przewody Multi-Channel
  Eksport i Integracje
    SQL DDL <-> ERD
    Mermaid & HTML Bundle`;

export function QuickBuildersModal({
  open,
  theme,
  elements,
  originX,
  originY,
  onClose,
  onInsertElements,
}: QuickBuildersModalProps) {
  const [tab, setTab] = useState<BuilderTab>('stencils');
  const [sqlInput, setSqlInput] = useState(SAMPLE_SQL);
  const [tsInput, setTsInput] = useState(SAMPLE_TS);
  const [composeInput, setComposeInput] = useState(SAMPLE_COMPOSE);
  const [mindmapInput, setMindmapInput] = useState(SAMPLE_MINDMAP);
  const [prismaInput, setPrismaInput] = useState(`model Organization {\n  id String @id\n  slug String\n  users User[]\n}\nmodel User {\n  id String @id\n  orgId String\n  org Organization\n}`);
  const [graphqlInput, setGraphqlInput] = useState(`type Query {\n  workspace(id: ID!): Workspace\n}\ntype Workspace {\n  id: ID!\n  name: String!\n  boards: [Board!]!\n}\ntype Board {\n  id: ID!\n  title: String\n}`);
  const [openapiInput, setOpenapiInput] = useState(`{\n  "info": { "title": "ExcaliCanvas API" },\n  "paths": {\n    "/v1/canvases": { "get": { "summary": "List" }, "post": { "summary": "Create" } },\n    "/v1/ai/stage": { "post": { "summary": "Run 16-stage agent" } }\n  }\n}`);
  const [exportFmt, setExportFmt] = useState<ExtendedExportFormat>('markdown_spec');
  const [error, setError] = useState<string | null>(null);
  const [copiedFlag, setCopiedFlag] = useState(false);

  const generatedSqlFromBoard = useMemo(
    () => (tab === 'sql' ? exportErdElementsToSqlDdl(elements) : ''),
    [tab, elements],
  );

  const exportPreview = useMemo(
    () => (tab === 'export' ? exportSceneWithFormat(elements, exportFmt, 'ExcaliCanvas Export') : null),
    [tab, elements, exportFmt],
  );

  if (!open) return null;

  const isDark = theme === 'dark';
  const surfaceCls = isDark
    ? 'border-slate-700 bg-slate-900 text-slate-100'
    : 'border-slate-200 bg-white text-slate-800';
  const inputCls = `w-full rounded-xl border p-3 font-mono text-xs outline-none focus:border-[#6965db] ${
    isDark
      ? 'border-slate-700 bg-slate-950 text-slate-100'
      : 'border-slate-200 bg-slate-50 text-slate-800'
  }`;

  const handleInsertStencil = (id: StencilPresetId, label: string) => {
    const els = instantiateStencilPreset(id, originX, originY);
    onInsertElements(els, `Wstawiono szablon: ${label}`);
    onClose();
  };

  const handleDownloadExport = () => {
    if (!exportPreview) return;
    const blob = new Blob([exportPreview.content], { type: exportPreview.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `excalicanvas-export.${exportPreview.extension}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyExport = async () => {
    if (!exportPreview) return;
    try {
      await navigator.clipboard.writeText(exportPreview.content);
      setCopiedFlag(true);
      setTimeout(() => setCopiedFlag(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted frames
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[88vh] w-full max-w-4xl flex-col rounded-2xl border shadow-2xl ${surfaceCls}`}
      >
        <div className="flex items-center justify-between border-b border-slate-400/20 px-5 py-4">
          <div>
            <h2 className="text-base font-bold">Studio Architekta · Konwertery & Kreatory</h2>
            <p className="text-xs opacity-65">
              Natychmiastowa konwersja SQL, TypeScript, Docker Compose, Mindmap & Szablonów Pro
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2.5 py-1 text-sm opacity-70 hover:bg-slate-500/15 hover:opacity-100"
          >
            ✕
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-400/20 px-5 py-2.5">
          {(
            [
              ['stencils', 'Kreatory Pro & Stencile'],
              ['sql', 'SQL DDL <-> ERD'],
              ['prisma', 'Prisma -> ERD'],
              ['graphql', 'GraphQL -> UML'],
              ['openapi', 'OpenAPI -> API'],
              ['typescript', 'TypeScript -> UML'],
              ['docker', 'Docker -> Arch'],
              ['mindmap', 'Outline -> Mindmap'],
              ['export', 'Eksport Specyfikacji'],
            ] as Array<[BuilderTab, string]>
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setError(null);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === id
                  ? 'bg-[#6965db] text-white'
                  : 'opacity-75 hover:bg-slate-500/15 hover:opacity-100'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5 text-xs">
          {error && (
            <div className="mb-3 rounded-xl bg-rose-500/15 px-3 py-2 text-rose-500">{error}</div>
          )}

          {tab === 'stencils' && (
            <div className="space-y-4">
              <div>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wider opacity-65">
                  Gotowe układy inżynierskie (Stencile)
                </h3>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {STENCIL_PRESETS_CATALOG.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleInsertStencil(preset.id, preset.title)}
                      className={`rounded-xl border p-3 text-left transition hover:border-[#6965db] ${
                        isDark ? 'border-slate-700 bg-slate-800/60' : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">{preset.title}</span>
                        <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-500">
                          {preset.category}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] opacity-75">{preset.description}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wider opacity-65">
                  Szybkie rusztowania (Scaffolds)
                </h3>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onInsertElements(
                        createKanbanBoardScaffold(originX, originY, 'Sprint Product Board'),
                        'Dodano tablicę Kanban',
                      );
                      onClose();
                    }}
                    className="rounded-xl bg-[#6965db] px-3.5 py-2 font-semibold text-white hover:bg-[#5753d0]"
                  >
                    + Tablica Kanban (4 kolumny)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onInsertElements(
                        createPresentationSlideDeck(originX, originY),
                        'Dodano 3 slajdy 16:9',
                      );
                      onClose();
                    }}
                    className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3.5 py-2 font-semibold text-indigo-400 hover:bg-indigo-500 hover:text-white"
                  >
                    + Slajdy Prezentacji 16:9
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onInsertElements(
                        buildC4ContainerScene(originX, originY, 'CorePlatform'),
                        'Dodano diagram C4 Container',
                      );
                      onClose();
                    }}
                    className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 font-semibold text-emerald-500 hover:bg-emerald-500 hover:text-white"
                  >
                    + Diagram C4 Container
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onInsertElements(
                        buildSequenceDiagramScene(
                          originX,
                          originY,
                          'Auth Request Sequence',
                          ['Client', 'Gateway', 'IdP / Auth', 'Postgres'],
                          [
                            { fromActor: 'Client', toActor: 'Gateway', message: 'POST /login', kind: 'sync' },
                            { fromActor: 'Gateway', toActor: 'IdP / Auth', message: 'Verify PKCE + MFA', kind: 'sync' },
                            { fromActor: 'IdP / Auth', toActor: 'Postgres', message: 'SELECT session', kind: 'sync' },
                            { fromActor: 'Postgres', toActor: 'Client', message: '200 JWT Token', kind: 'reply' },
                          ],
                        ),
                        'Dodano Sequence Diagram',
                      );
                      onClose();
                    }}
                    className="rounded-xl border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 font-semibold text-sky-500 hover:bg-sky-500 hover:text-white"
                  >
                    + UML Sequence Diagram
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'sql' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-2">
                <label className="font-bold">Import: Wklej SQL DDL (`CREATE TABLE ...`)</label>
                <textarea
                  rows={12}
                  value={sqlInput}
                  onChange={(e) => setSqlInput(e.target.value)}
                  className={inputCls}
                />
                <button
                  type="button"
                  onClick={() => {
                    const res = importSqlDdlToErdElements(sqlInput, originX, originY);
                    if (res.error) {
                      setError(res.error);
                      return;
                    }
                    onInsertElements(
                      res.elements,
                      `Zaimportowano schemat SQL (${res.tableCount} tabel, ${res.relationCount} relacji FK)`,
                    );
                    onClose();
                  }}
                  className="rounded-xl bg-[#6965db] px-4 py-2 font-bold text-white hover:bg-[#5753d0]"
                >
                  Generuj Diagram ERD na płótnie →
                </button>
              </div>
              <div className="flex flex-col gap-2">
                <label className="font-bold">Eksport zwrotny: Aktualne tabele ERD → PostgreSQL SQL</label>
                <textarea
                  readOnly
                  rows={12}
                  value={generatedSqlFromBoard}
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {tab === 'typescript' && (
            <div className="flex flex-col gap-3">
              <label className="font-bold">Wklej interfejsy TypeScript (`interface ...`)</label>
              <textarea
                rows={12}
                value={tsInput}
                onChange={(e) => setTsInput(e.target.value)}
                className={inputCls}
              />
              <button
                type="button"
                onClick={() => {
                  const res = importTypeScriptInterfacesToUml(tsInput, originX, originY);
                  if (res.error) {
                    setError(res.error);
                    return;
                  }
                  onInsertElements(
                    res.elements,
                    `Zaimportowano ${res.interfaceCount} interfejsów TS jako diagram UML`,
                  );
                  onClose();
                }}
                className="self-start rounded-xl bg-[#6965db] px-4 py-2 font-bold text-white hover:bg-[#5753d0]"
              >
                Generuj Diagram Klas UML →
              </button>
            </div>
          )}

          {tab === 'docker' && (
            <div className="flex flex-col gap-3">
              <label className="font-bold">Wklej `docker-compose.yml`</label>
              <textarea
                rows={12}
                value={composeInput}
                onChange={(e) => setComposeInput(e.target.value)}
                className={inputCls}
              />
              <button
                type="button"
                onClick={() => {
                  const res = importDockerComposeToElements(composeInput, originX, originY);
                  if (res.error) {
                    setError(res.error);
                    return;
                  }
                  onInsertElements(
                    res.elements,
                    `Zbudowano topologię Docker Compose (${res.serviceCount} serwisów)`,
                  );
                  onClose();
                }}
                className="self-start rounded-xl bg-[#6965db] px-4 py-2 font-bold text-white hover:bg-[#5753d0]"
              >
                Zbuduj Architekturę Kontenerów →
              </button>
            </div>
          )}

          {tab === 'prisma' && (
            <div className="flex flex-col gap-3">
              <label className="font-bold">Wklej schemat `schema.prisma`</label>
              <textarea
                rows={12}
                value={prismaInput}
                onChange={(e) => setPrismaInput(e.target.value)}
                className={inputCls}
              />
              <button
                type="button"
                onClick={() => {
                  const res = importPrismaSchemaToErd(prismaInput, originX, originY);
                  if (res.error) {
                    setError(res.error);
                    return;
                  }
                  onInsertElements(res.elements, `Zaimportowano ${res.modelCount} modeli Prisma jako ERD`);
                  onClose();
                }}
                className="self-start rounded-xl bg-[#6965db] px-4 py-2 font-bold text-white hover:bg-[#5753d0]"
              >
                Generuj ERD z Prisma →
              </button>
            </div>
          )}

          {tab === 'graphql' && (
            <div className="flex flex-col gap-3">
              <label className="font-bold">Wklej schemat GraphQL SDL</label>
              <textarea
                rows={12}
                value={graphqlInput}
                onChange={(e) => setGraphqlInput(e.target.value)}
                className={inputCls}
              />
              <button
                type="button"
                onClick={() => {
                  const res = importGraphQlSchemaToElements(graphqlInput, originX, originY);
                  if (res.error) {
                    setError(res.error);
                    return;
                  }
                  onInsertElements(res.elements, `Zaimportowano ${res.typeCount} typów GraphQL`);
                  onClose();
                }}
                className="self-start rounded-xl bg-[#6965db] px-4 py-2 font-bold text-white hover:bg-[#5753d0]"
              >
                Generuj Graf GraphQL →
              </button>
            </div>
          )}

          {tab === 'openapi' && (
            <div className="flex flex-col gap-3">
              <label className="font-bold">Wklej specyfikację OpenAPI 3 JSON</label>
              <textarea
                rows={12}
                value={openapiInput}
                onChange={(e) => setOpenapiInput(e.target.value)}
                className={inputCls}
              />
              <button
                type="button"
                onClick={() => {
                  const res = importOpenApiSpecToElements(openapiInput, originX, originY);
                  if (res.error) {
                    setError(res.error);
                    return;
                  }
                  onInsertElements(res.elements, `Zbudowano topologię API (${res.endpointCount} endpointów)`);
                  onClose();
                }}
                className="self-start rounded-xl bg-[#6965db] px-4 py-2 font-bold text-white hover:bg-[#5753d0]"
              >
                Generuj Architekturę API →
              </button>
            </div>
          )}

          {tab === 'mindmap' && (
            <div className="flex flex-col gap-3">
              <label className="font-bold">Wpisz konspekt z wcięciami (2 spacje = podgałąź)</label>
              <textarea
                rows={12}
                value={mindmapInput}
                onChange={(e) => setMindmapInput(e.target.value)}
                className={inputCls}
              />
              <button
                type="button"
                onClick={() => {
                  const firstLine = mindmapInput.split('\n')[0]?.trim() || 'Mapa Myśli';
                  const body = mindmapInput.split('\n').slice(1).join('\n');
                  const els = buildMindmapFromOutline(body || mindmapInput, originX, originY, firstLine);
                  onInsertElements(els, `Utworzono Mindmapę (${els.length} el.)`);
                  onClose();
                }}
                className="self-start rounded-xl bg-[#6965db] px-4 py-2 font-bold text-white hover:bg-[#5753d0]"
              >
                Generuj Drzewo Mindmapy →
              </button>
            </div>
          )}

          {tab === 'export' && exportPreview && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['markdown_spec', 'Markdown Spec (.md)'],
                    ['mermaid_auto', 'Mermaid Auto (.mmd)'],
                    ['html_bundle', 'HTML Showcase (.html)'],
                    ['csv_inventory', 'CSV Inventory (.csv)'],
                    ['json_clean', 'Clean JSON (.json)'],
                  ] as Array<[ExtendedExportFormat, string]>
                ).map(([fmt, label]) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setExportFmt(fmt)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                      exportFmt === fmt
                        ? 'bg-emerald-600 text-white'
                        : 'border border-slate-400/30 opacity-80 hover:opacity-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <textarea
                readOnly
                rows={12}
                value={exportPreview.content}
                className={inputCls}
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyExport()}
                  className="rounded-xl bg-[#6965db] px-4 py-2 font-semibold text-white hover:bg-[#5753d0]"
                >
                  {copiedFlag ? '✓ Skopiowano!' : 'Kopiuj do schowka'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadExport}
                  className="rounded-xl border border-slate-400/40 px-4 py-2 font-semibold hover:bg-slate-500/15"
                >
                  Pobierz plik .{exportPreview.extension}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
