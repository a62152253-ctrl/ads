import { useEffect, useMemo, useState } from 'react';
import type { BaseElement, ThemeMode } from '../core/types';
import {
  DESIGN_THEMES,
  instantiateSmartTemplate,
  SMART_TEMPLATES,
  subscribeSmartCatalog,
} from '../smart/coreRegistry';
import { ensureSmartAssetsReady } from '../smart/lazyCatalog';
import {
  instantiateStencilPreset,
  STENCIL_PRESETS_CATALOG,
} from '../tools/DiagramStencilEngine';

interface StencilGalleryDrawerProps {
  open: boolean;
  theme: ThemeMode;
  originX: number;
  originY: number;
  onClose: () => void;
  onInsertElements: (elements: BaseElement[], toast: string) => void;
  onApplyTheme: (themeId: string) => void;
}

export function StencilGalleryDrawer({
  open,
  theme,
  originX,
  originY,
  onClose,
  onInsertElements,
  onApplyTheme,
}: StencilGalleryDrawerProps) {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [catalogVersion, setCatalogVersion] = useState(0);

  useEffect(() => {
    if (!open) return;
    const unsub = subscribeSmartCatalog(() => setCatalogVersion((v) => v + 1));
    void ensureSmartAssetsReady();
    return unsub;
  }, [open]);

  const filteredTemplates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SMART_TEMPLATES.filter((t) => {
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.tags.some((tg) => tg.toLowerCase().includes(q))
      );
    });
  }, [query, categoryFilter, catalogVersion]);

  if (!open) return null;

  const isDark = theme === 'dark';

  return (
    <aside
      className={`fixed left-3 top-16 bottom-16 z-40 flex w-[410px] max-w-[94vw] flex-col rounded-2xl border p-4 shadow-2xl backdrop-blur-md ${
        isDark
          ? 'border-slate-700 bg-slate-900/95 text-slate-100'
          : 'border-slate-200 bg-white/95 text-slate-800'
      }`}
    >
      <div className="mb-3 flex items-center justify-between border-b border-slate-400/20 pb-2.5">
        <div>
          <h3 className="text-sm font-bold">Galeria Szablonów Pro ({SMART_TEMPLATES.length})</h3>
          <p className="text-[11px] opacity-65">
            1-klik gotowe architektury + 14 palet kolorystycznych + Stencile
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

      {/* Curated Theme Switcher Bar */}
      <div className="mb-3">
        <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider opacity-65">
          Palety Motywów ({DESIGN_THEMES.length})
        </div>
        <div className="flex flex-wrap gap-1">
          {DESIGN_THEMES.map((dt) => (
            <button
              key={dt.id}
              type="button"
              title={dt.description}
              onClick={() => onApplyTheme(dt.id)}
              className="rounded-md border px-2 py-0.5 text-[10px] font-bold transition hover:scale-105"
              style={{
                background: dt.fills[0],
                color: dt.stroke,
                borderColor: dt.accentStroke,
              }}
            >
              {dt.name}
            </button>
          ))}
        </div>
      </div>

      {/* Filter */}
      <div className="mb-2.5 flex gap-1.5">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Szukaj np. kafka, fintech, psd2, rag..."
          className="min-w-0 flex-1 rounded-xl border border-slate-400/35 bg-transparent px-2.5 py-1.5 text-xs outline-none focus:border-[#6965db]"
        />
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-xl border border-slate-400/35 bg-transparent px-2 py-1 text-[11px]"
        >
          <option value="all" className="text-slate-900">Wszystkie</option>
          <option value="architecture" className="text-slate-900">Architektura</option>
          <option value="erd" className="text-slate-900">ERD / Dane</option>
          <option value="security_devops" className="text-slate-900">Security / SRE</option>
          <option value="ui_saas" className="text-slate-900">UI / Product</option>
          <option value="flow" className="text-slate-900">Flow / Proces</option>
        </select>
      </div>

      {/* Presets + Templates list */}
      <div className="flex-1 space-y-2.5 overflow-y-auto pr-1 text-xs">
        <div className="text-[10px] font-bold uppercase tracking-wider opacity-65">
          Zaawansowane Stencile Systemowe
        </div>
        <div className="grid grid-cols-2 gap-1.5 pb-1">
          {STENCIL_PRESETS_CATALOG.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => {
                onInsertElements(
                  instantiateStencilPreset(st.id, originX, originY),
                  `Wstawiono stencil: ${st.title}`,
                );
                onClose();
              }}
              className={`rounded-xl border p-2 text-left transition hover:border-[#6965db] ${
                isDark ? 'border-slate-700 bg-slate-800/70' : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="truncate font-bold text-[11px]">{st.title}</div>
              <div className="mt-0.5 text-[9.5px] opacity-65">{st.category}</div>
            </button>
          ))}
        </div>

        <div className="pt-1 text-[10px] font-bold uppercase tracking-wider opacity-65">
          Szablony Scen ({filteredTemplates.length})
        </div>
        {filteredTemplates.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
              onClick={() => {
                const els = instantiateSmartTemplate(tpl, originX, originY);
                onInsertElements(els, `Wstawiono szablon: ${tpl.title}`);
                onClose();
              }}
            className={`w-full rounded-xl border p-2.5 text-left transition hover:border-[#6965db] ${
              isDark ? 'border-slate-700 bg-slate-800/60' : 'border-slate-200 bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold">{tpl.title}</span>
              <span className="shrink-0 rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-500">
                {tpl.nodes.length} bloków
              </span>
            </div>
            <p className="mt-1 text-[11px] opacity-75">{tpl.description}</p>
          </button>
        ))}
      </div>
    </aside>
  );
}
