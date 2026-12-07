import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import type { LibraryItem, ThemeMode } from '../core/types';
import { getBuiltInStarterLibrary, importExcalidrawLibJson } from '../persistence/LibraryImporter';
import {
  buildDefaultSmartProps,
  createSmartElement,
  evaluateSmartBlock,
  getAllSmartManifests,
  SMART_CATEGORIES,
  SMART_TEMPLATES,
  subscribeSmartCatalog,
  type RenderPrimitive,
  type ShapeManifest,
  type SmartCategoryId,
  type SmartTemplateManifest,
} from '../smart/coreRegistry';
import { ensureSmartAssetsReady } from '../smart/lazyCatalog';
import { getIconSvgPaths } from '../smart/renderPrimitives';

interface LibraryPanelProps {
  open: boolean;
  items: LibraryItem[];
  hasSelection: boolean;
  theme: ThemeMode;
  onClose: () => void;
  onInsertItem: (item: LibraryItem) => void;
  onInsertSmartBlock: (shapeId: string) => void;
  onInsertSmartTemplate: (template: SmartTemplateManifest) => void;
  onOpenAddLibrary: () => void;
  onImportItems: (items: LibraryItem[]) => void;
  onDeleteItem: (id: string) => void;
}

type LibraryLayerTab = 'smart' | 'templates' | 'personal';
type SmartCategoryFilter = 'all' | 'mvp' | SmartCategoryId;

function PreviewSvgPrimitive({
  prim,
  stroke,
  fill,
}: {
  prim: RenderPrimitive;
  stroke: string;
  fill: string;
}) {
  if (prim.type === 'rect') {
    return (
      <rect
        x={prim.x}
        y={prim.y}
        width={Math.max(1, prim.w)}
        height={Math.max(1, prim.h)}
        rx={prim.rx ?? 4}
        fill={prim.fill === 'inherit' || prim.fill === undefined ? fill : prim.fill}
        stroke={prim.stroke === 'inherit' || !prim.stroke ? stroke : prim.stroke}
        strokeWidth={prim.strokeWidth ?? 1.75}
        strokeDasharray={prim.strokeStyle === 'dashed' ? '5 3' : undefined}
        opacity={prim.opacity ?? 1}
      />
    );
  }
  if (prim.type === 'ellipse') {
    return (
      <ellipse
        cx={prim.x + prim.w / 2}
        cy={prim.y + prim.h / 2}
        rx={Math.max(1, prim.w / 2)}
        ry={Math.max(1, prim.h / 2)}
        fill={prim.fill === 'inherit' || prim.fill === undefined ? fill : prim.fill}
        stroke={prim.stroke === 'inherit' || !prim.stroke ? stroke : prim.stroke}
        strokeWidth={prim.strokeWidth ?? 1.75}
      />
    );
  }
  if (prim.type === 'diamond') {
    const pts = `${prim.x + prim.w / 2},${prim.y} ${prim.x + prim.w},${prim.y + prim.h / 2} ${prim.x + prim.w / 2},${prim.y + prim.h} ${prim.x},${prim.y + prim.h / 2}`;
    return (
      <polygon
        points={pts}
        fill={prim.fill === 'inherit' || prim.fill === undefined ? fill : prim.fill}
        stroke={prim.stroke === 'inherit' || !prim.stroke ? stroke : prim.stroke}
        strokeWidth={prim.strokeWidth ?? 1.75}
      />
    );
  }
  if (prim.type === 'polygon') {
    const pts = prim.points.map(([px, py]) => `${px},${py}`).join(' ');
    return (
      <polygon
        points={pts}
        fill={prim.fill === 'inherit' || prim.fill === undefined ? fill : prim.fill}
        stroke={prim.stroke === 'inherit' || !prim.stroke ? stroke : prim.stroke}
        strokeWidth={prim.strokeWidth ?? 1.75}
      />
    );
  }
  if (prim.type === 'line' && prim.points.length >= 2) {
    const d = prim.points.map(([px, py], i) => `${i === 0 ? 'M' : 'L'} ${px} ${py}`).join(' ');
    return (
      <path
        d={d}
        fill="none"
        stroke={prim.stroke === 'inherit' || !prim.stroke ? stroke : prim.stroke}
        strokeWidth={prim.strokeWidth ?? 1.75}
        strokeDasharray={prim.strokeStyle === 'dashed' ? '4 3' : undefined}
        strokeLinecap="round"
      />
    );
  }
  if (prim.type === 'badge') {
    return (
      <g>
        <rect
          x={prim.x}
          y={prim.y}
          width={prim.w}
          height={prim.h}
          rx={5}
          fill={prim.bg}
          stroke={prim.border ?? prim.bg}
          strokeWidth={1}
        />
        <text
          x={prim.x + prim.w / 2}
          y={prim.y + prim.h / 2 + 3.5}
          fill={prim.fg}
          textAnchor="middle"
          fontSize={prim.fontSize ?? 10}
          fontWeight={700}
        >
          {prim.text}
        </text>
      </g>
    );
  }
  if (prim.type === 'icon') {
    const scale = prim.size / 24;
    return (
      <g transform={`translate(${prim.x} ${prim.y}) scale(${scale})`}>
        {getIconSvgPaths(prim.name).map((d, i) => (
          <path
            key={i}
            d={d}
            fill="none"
            stroke={prim.color || stroke}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </g>
    );
  }
  if (prim.type === 'text') {
    const fs = prim.fontSize ?? 12;
    const anchor = prim.align === 'center' ? 'middle' : prim.align === 'right' ? 'end' : 'start';
    const firstLine = prim.text.split('\n')[0] ?? '';
    return (
      <text
        x={prim.x}
        y={prim.y + fs}
        fill={prim.color || '#0f172a'}
        textAnchor={anchor}
        fontSize={fs}
        fontWeight={prim.bold ? 700 : 600}
      >
        {firstLine}
      </text>
    );
  }
  return null;
}

function SmartBlockThumbnail({ manifest }: { manifest: ShapeManifest }) {
  const preview = useMemo(() => {
    const sampleEl = createSmartElement(manifest.id, 0, 0, {
      props: buildDefaultSmartProps(manifest),
    });
    const ev = evaluateSmartBlock(sampleEl);
    return { sampleEl, result: ev?.result ?? null };
  }, [manifest]);

  const w = preview.sampleEl.width;
  const h = preview.sampleEl.height;
  const stroke = preview.sampleEl.strokeColor || '#1e293b';
  const fill = preview.sampleEl.backgroundColor || '#ffffff';

  if (!preview.result) {
    return <div className="h-20 w-full rounded-lg bg-slate-100" />;
  }

  return (
    <svg
      viewBox={`-10 -10 ${w + 20} ${h + 20}`}
      className="h-20 w-full rounded-lg bg-white/95 p-1"
      preserveAspectRatio="xMidYMid meet"
    >
      {preview.result.primitives.map((prim, idx) => (
        <PreviewSvgPrimitive key={idx} prim={prim} stroke={stroke} fill={fill} />
      ))}
    </svg>
  );
}

export function LibraryPanel({
  open,
  items,
  hasSelection,
  theme,
  onClose,
  onInsertItem,
  onInsertSmartBlock,
  onInsertSmartTemplate,
  onOpenAddLibrary,
  onImportItems,
  onDeleteItem,
}: LibraryPanelProps) {
  const [layer, setLayer] = useState<LibraryLayerTab>('smart');
  const [category, setCategory] = useState<SmartCategoryFilter>('all');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(40);
  const [error, setError] = useState<string | null>(null);
  const [catalogVersion, setCatalogVersion] = useState(0);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const unsub = subscribeSmartCatalog(() => setCatalogVersion((v) => v + 1));
    void ensureSmartAssetsReady();
    return unsub;
  }, [open]);

  const allManifests = useMemo(() => [...getAllSmartManifests()], [catalogVersion]);
  const starters = useMemo(() => getBuiltInStarterLibrary(), []);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: allManifests.length, mvp: 0 };
    for (const c of SMART_CATEGORIES) counts[c.id] = 0;
    for (const m of allManifests) {
      if (m.isMvp) counts.mvp += 1;
      counts[m.category] = (counts[m.category] ?? 0) + 1;
    }
    return counts;
  }, [allManifests]);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredSmartBlocks = useMemo(() => {
    return allManifests.filter((m) => {
      if (category === 'mvp' && !m.isMvp) return false;
      if (category !== 'all' && category !== 'mvp' && m.category !== category) {
        return false;
      }
      if (!normalizedQuery) return true;
      return (
        m.title.toLowerCase().includes(normalizedQuery) ||
        m.description.toLowerCase().includes(normalizedQuery) ||
        m.id.toLowerCase().includes(normalizedQuery) ||
        m.tags.some((t) => t.toLowerCase().includes(normalizedQuery))
      );
    });
  }, [allManifests, category, normalizedQuery]);

  const filteredTemplates = useMemo(() => {
    if (!normalizedQuery) return [...SMART_TEMPLATES];
    return SMART_TEMPLATES.filter(
      (t) =>
        t.title.toLowerCase().includes(normalizedQuery) ||
        t.description.toLowerCase().includes(normalizedQuery) ||
        t.tags.some((tag) => tag.toLowerCase().includes(normalizedQuery)),
    );
  }, [normalizedQuery, catalogVersion]);

  const personalItems = useMemo(() => {
    return [...items, ...starters].filter((item) =>
      item.name.toLowerCase().includes(normalizedQuery),
    );
  }, [items, starters, normalizedQuery]);

  if (!open) return null;

  const isDark = theme === 'dark';

  const handleImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const result = importExcalidrawLibJson(await file.text());
    if (result.error) {
      setError(result.error);
    } else {
      setError(null);
      onImportItems(result.items);
      setLayer('personal');
    }
  };

  const handleExportUserLib = () => {
    const payload = {
      type: 'excalidrawlib',
      version: 2,
      source: 'excalicanvas',
      libraryItems: items.map((it) => ({
        id: it.id,
        name: it.name,
        status: 'published',
        created: it.createdAt,
        elements: it.elements,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'excalicanvas-library.excalidrawlib';
    a.click();
    URL.revokeObjectURL(url);
  };

  const tabBtnCls = (active: boolean) =>
    `flex-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors ${
      active
        ? 'bg-[#6965db] text-white shadow-sm'
        : isDark
          ? 'text-slate-300 hover:bg-slate-800'
          : 'text-slate-600 hover:bg-slate-100'
    }`;

  const shownSmartBlocks = filteredSmartBlocks.slice(0, limit);

  return (
    <aside
      className={`absolute top-16 right-3 z-30 flex max-h-[calc(100vh-6.2rem)] w-[390px] max-w-[92vw] flex-col rounded-2xl border p-3.5 shadow-2xl backdrop-blur ${
        isDark
          ? 'border-[#363640] bg-[#1e1e24]/95 text-slate-100'
          : 'border-slate-200 bg-white/95 text-slate-800'
      }`}
    >
      <div className="mb-2.5 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold">Biblioteka komponentów</h2>
          <p className="text-[11px] opacity-60">
            {allManifests.length} Smart Bloków · {SMART_TEMPLATES.length} szablonów
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Zamknij bibliotekę"
          className="rounded-lg px-2 py-1 text-xs opacity-65 hover:bg-slate-500/15 hover:opacity-100"
        >
          ✕
        </button>
      </div>

      {/* 3-Layer Tabs */}
      <div
        className={`mb-2.5 grid grid-cols-3 gap-1 rounded-xl p-1 ${
          isDark ? 'bg-[#141418]' : 'bg-slate-100/90'
        }`}
      >
        <button
          type="button"
          onClick={() => setLayer('smart')}
          className={tabBtnCls(layer === 'smart')}
        >
          Bloki ({allManifests.length})
        </button>
        <button
          type="button"
          onClick={() => setLayer('templates')}
          className={tabBtnCls(layer === 'templates')}
        >
          Szablony ({SMART_TEMPLATES.length})
        </button>
        <button
          type="button"
          onClick={() => setLayer('personal')}
          className={tabBtnCls(layer === 'personal')}
        >
          Moje ({items.length})
        </button>
      </div>

      <input
        type="text"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setLimit(40);
        }}
        placeholder="Szukaj bloku lub tagu (np. api, erd, k8s, jwt, kpi)..."
        className="mb-2.5 w-full rounded-lg border border-slate-300/60 bg-transparent px-2.5 py-1.5 text-xs outline-none focus:border-[#6965db]"
      />

      {layer === 'smart' && (
        <>
          <div className="mb-2.5 flex gap-1 overflow-x-auto pb-1">
            {(
              [
                ['all', `Wszystkie (${categoryCounts.all})`],
                ['mvp', `★ MVP (${categoryCounts.mvp})`],
                ...SMART_CATEGORIES.map((c) => [
                  c.id,
                  `${c.shortLabel} (${categoryCounts[c.id] ?? 0})`,
                ]),
              ] as Array<[SmartCategoryFilter, string]>
            ).map(([catId, label]) => {
              const active = category === catId;
              return (
                <button
                  key={catId}
                  type="button"
                  onClick={() => {
                    setCategory(catId);
                    setLimit(40);
                  }}
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-[#6965db] text-white'
                      : isDark
                        ? 'bg-[#2a2a33] text-slate-300 hover:bg-[#343440]'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto pr-1">
            <div className="grid grid-cols-2 gap-2">
              {shownSmartBlocks.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  title={m.description}
                  onClick={() => onInsertSmartBlock(m.id)}
                  className={`group flex flex-col rounded-xl border p-2 text-left transition-all hover:border-[#6965db] ${
                    isDark
                      ? 'border-slate-700/70 bg-[#25252e] hover:bg-[#2b2b36]'
                      : 'border-slate-200 bg-slate-50/70 hover:bg-white hover:shadow-sm'
                  }`}
                >
                  <div className="relative mb-1.5 overflow-hidden rounded-lg border border-slate-300/40">
                    <SmartBlockThumbnail manifest={m} />
                    {m.isMvp && (
                      <span className="absolute top-1 left-1 rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800">
                        MVP
                      </span>
                    )}
                    <span className="absolute right-1 bottom-1 rounded bg-indigo-500/90 px-1 py-0.5 text-[9px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                      + Wstaw
                    </span>
                  </div>
                  <div className="truncate text-[11px] font-semibold">{m.title}</div>
                  <div className="flex items-center justify-between text-[10px] opacity-60">
                    <span>{m.propsSchema.length} opcji</span>
                    <span>{m.ports.length} porty</span>
                  </div>
                </button>
              ))}
            </div>

            {filteredSmartBlocks.length === 0 && (
              <p className="py-8 text-center text-xs opacity-60">
                Brak bloków pasujących do „{query}”.
              </p>
            )}

            {filteredSmartBlocks.length > shownSmartBlocks.length && (
              <button
                type="button"
                onClick={() => setLimit((n) => n + 40)}
                className={`mt-2.5 w-full rounded-xl border py-2 text-xs font-semibold transition-colors ${
                  isDark
                    ? 'border-slate-700 bg-[#25252e] hover:bg-[#2e2e3a]'
                    : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                }`}
              >
                Pokaż więcej ({filteredSmartBlocks.length - shownSmartBlocks.length} pozostało)
              </button>
            )}
          </div>
        </>
      )}

      {layer === 'templates' && (
        <div className="flex-1 space-y-2 overflow-y-auto pr-1">
          {filteredTemplates.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => onInsertSmartTemplate(tpl)}
              className={`w-full rounded-xl border p-3 text-left transition-all hover:border-[#6965db] ${
                isDark
                  ? 'border-slate-700/70 bg-[#25252e] hover:bg-[#2b2b36]'
                  : 'border-slate-200 bg-slate-50/70 hover:bg-white hover:shadow-sm'
              }`}
            >
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-xs font-bold">{tpl.title}</span>
                <span className="shrink-0 rounded-md bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#6965db]">
                  {tpl.nodes.length} bloków · {tpl.edges.length} łączy
                </span>
              </div>
              <p className="mb-2 text-[11px] opacity-75">{tpl.description}</p>
              <div className="flex flex-wrap gap-1">
                {tpl.tags.slice(0, 4).map((tag) => (
                  <span
                    key={tag}
                    className={`rounded px-1.5 py-0.5 text-[10px] ${
                      isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-200/70 text-slate-600'
                    }`}
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            </button>
          ))}
        </div>
      )}

      {layer === 'personal' && (
        <>
          <div className="mb-2.5 flex gap-1.5">
            <button
              type="button"
              disabled={!hasSelection}
              onClick={onOpenAddLibrary}
              className="flex-1 rounded-lg bg-[#6965db] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#5753d0] disabled:opacity-40"
            >
              + Zapisz zaznaczone
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".excalidrawlib,.json"
              onChange={(e) => void handleImport(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="rounded-lg border border-slate-300/60 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-500/10"
            >
              Import
            </button>
            {items.length > 0 && (
              <button
                type="button"
                onClick={handleExportUserLib}
                className="rounded-lg border border-slate-300/60 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-500/10"
              >
                Eksport
              </button>
            )}
          </div>

          {error && <p className="mb-2 text-xs text-rose-500">{error}</p>}

          <div className="flex-1 space-y-2 overflow-y-auto pr-1">
            {personalItems.map((item) => {
              const isStarter = item.id.startsWith('starter_');
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-xl border border-slate-300/40 p-2.5 hover:border-indigo-400"
                >
                  <button
                    type="button"
                    onClick={() => onInsertItem(item)}
                    className="flex-1 text-left"
                  >
                    <div className="text-xs font-semibold">{item.name}</div>
                    <div className="text-[11px] opacity-60">
                      {item.elements.length} elem. · Kliknij aby wstawić
                    </div>
                  </button>
                  {!isStarter && (
                    <button
                      type="button"
                      onClick={() => onDeleteItem(item.id)}
                      className="ml-2 rounded px-1.5 py-0.5 text-xs text-rose-500 hover:bg-rose-500/10"
                    >
                      ✕
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </aside>
  );
}
