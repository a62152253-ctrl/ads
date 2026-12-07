import type { NoteBlock, NoteBlockConfig } from '../../../core/objects/WorkspaceObjects';
import { NOTE_BLOCK_CATALOG_MAP } from '../blocks/noteBlockTypes';

interface BlockConfigPanelProps {
  block: NoteBlock | null;
  onChangeConfig: (blockId: string, patch: Partial<NoteBlockConfig>) => void;
  onClose: () => void;
}

export function BlockConfigPanel({ block, onChangeConfig, onClose }: BlockConfigPanelProps) {
  if (!block) return null;
  const meta = NOTE_BLOCK_CATALOG_MAP.get(block.type);
  const cfg = block.config ?? {};

  return (
    <aside className="sticky top-16 flex w-72 shrink-0 flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-800 shadow-xs">
      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Konfigurator bloku
          </div>
          <div className="mt-0.5 text-sm font-bold text-slate-900">
            {meta?.icon} {meta?.label ?? block.type}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg px-2 py-1 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
        >
          ✕
        </button>
      </div>

      {/* Alignment */}
      <div>
        <label className="mb-1 block text-[11px] font-semibold text-slate-500">Wyrównanie</label>
        <div className="grid grid-cols-3 gap-1">
          {(['left', 'center', 'right'] as const).map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => onChangeConfig(block.id, { align: a })}
              className={`rounded-lg border px-2 py-1 text-[11px] font-medium ${
                (cfg.align ?? 'left') === a
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
              }`}
            >
              {a === 'left' ? 'Lewo' : a === 'center' ? 'Środek' : 'Prawo'}
            </button>
          ))}
        </div>
      </div>

      {/* Priority */}
      <div>
        <label className="mb-1 block text-[11px] font-semibold text-slate-500">Priorytet</label>
        <div className="grid grid-cols-4 gap-1">
          {([undefined, 'P0', 'P1', 'P2'] as const).map((p) => (
            <button
              key={p ?? 'none'}
              type="button"
              onClick={() => onChangeConfig(block.id, { priority: p })}
              className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                cfg.priority === p
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
              }`}
            >
              {p ?? 'Brak'}
            </button>
          ))}
        </div>
      </div>

      {/* Tone */}
      <div>
        <label className="mb-1 block text-[11px] font-semibold text-slate-500">Ton / Wariant</label>
        <select
          value={cfg.tone ?? 'neutral'}
          onChange={(e) => onChangeConfig(block.id, { tone: e.target.value as NoteBlockConfig['tone'] })}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 outline-none"
        >
          <option value="neutral">Neutralny</option>
          <option value="info">Informacyjny (Niebieski)</option>
          <option value="idea">Pomysł (Żółty)</option>
          <option value="success">Sukces (Zielony)</option>
          <option value="warning">Uwaga (Pomarańczowy)</option>
          <option value="danger">Ryzyko (Czerwony)</option>
        </select>
      </div>

      {/* Accent Color */}
      <div>
        <label className="mb-1 block text-[11px] font-semibold text-slate-500">Kolor akcentu</label>
        <div className="flex flex-wrap gap-1.5">
          {['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#0ea5e9', '#ec4899'].map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => onChangeConfig(block.id, { accentColor: hex })}
              style={{ backgroundColor: hex }}
              className={`h-6 w-6 rounded-full border-2 ${
                cfg.accentColor === hex ? 'border-slate-900 scale-110' : 'border-transparent opacity-80'
              }`}
              aria-label={`Kolor ${hex}`}
            />
          ))}
        </div>
      </div>

      {/* Type-specific options */}
      {block.type === 'code' && (
        <div className="space-y-2 border-t border-slate-100 pt-2">
          <div>
            <label className="mb-1 block text-[11px] text-slate-500">Język</label>
            <select
              value={cfg.language ?? 'typescript'}
              onChange={(e) => onChangeConfig(block.id, { language: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900"
            >
              <option value="typescript">TypeScript / TSX</option>
              <option value="javascript">JavaScript</option>
              <option value="sql">SQL</option>
              <option value="php">PHP</option>
              <option value="css">CSS</option>
              <option value="json">JSON</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-500">Nazwa pliku</label>
            <input
              type="text"
              value={cfg.filename ?? ''}
              onChange={(e) => onChangeConfig(block.id, { filename: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-[11px]">
            <input
              type="checkbox"
              checked={cfg.showLineNumbers !== false}
              onChange={(e) => onChangeConfig(block.id, { showLineNumbers: e.target.checked })}
              className="accent-slate-900"
            />
            <span>Numeracja linii</span>
          </label>
        </div>
      )}

      {block.type === 'decision_adr' && (
        <div className="border-t border-slate-100 pt-2">
          <label className="mb-1 block text-[11px] text-slate-500">Status ADR</label>
          <select
            value={cfg.adrStatus ?? 'proposed'}
            onChange={(e) =>
              onChangeConfig(block.id, { adrStatus: e.target.value as NoteBlockConfig['adrStatus'] })
            }
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900"
          >
            <option value="proposed">Proponowana</option>
            <option value="accepted">Zaakceptowana</option>
            <option value="deprecated">Wycofana</option>
            <option value="superseded">Zastąpiona</option>
          </select>
        </div>
      )}

      {block.type === 'metric_kpi' && (
        <div className="space-y-2 border-t border-slate-100 pt-2">
          <div>
            <label className="mb-1 block text-[11px] text-slate-500">Jednostka</label>
            <input
              type="text"
              value={cfg.metricUnit ?? ''}
              onChange={(e) => onChangeConfig(block.id, { metricUnit: e.target.value })}
              placeholder="np. %, ms, PLN"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-500">Trend</label>
            <select
              value={cfg.metricTrend ?? 'up'}
              onChange={(e) =>
                onChangeConfig(block.id, { metricTrend: e.target.value as NoteBlockConfig['metricTrend'] })
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900"
            >
              <option value="up">Wzrostowy ↗</option>
              <option value="flat">Stabilny →</option>
              <option value="down">Spadkowy ↘</option>
            </select>
          </div>
        </div>
      )}

      {block.type === 'todo_list' && (
        <label className="flex cursor-pointer items-center gap-2 border-t border-slate-100 pt-2 text-[11px]">
          <input
            type="checkbox"
            checked={Boolean(cfg.hideCompleted)}
            onChange={(e) => onChangeConfig(block.id, { hideCompleted: e.target.checked })}
            className="accent-slate-900"
          />
          <span>Ukryj ukończone zadania</span>
        </label>
      )}

      {block.type === 'table' && (
        <div className="space-y-1.5 border-t border-slate-100 pt-2">
          <label className="flex cursor-pointer items-center gap-2 text-[11px]">
            <input
              type="checkbox"
              checked={cfg.striped !== false}
              onChange={(e) => onChangeConfig(block.id, { striped: e.target.checked })}
              className="accent-slate-900"
            />
            <span>Paski w wierszach (striped)</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-[11px]">
            <input
              type="checkbox"
              checked={Boolean(cfg.compact)}
              onChange={(e) => onChangeConfig(block.id, { compact: e.target.checked })}
              className="accent-slate-900"
            />
            <span>Widok kompaktowy</span>
          </label>
        </div>
      )}

      {/* Tags */}
      <div className="border-t border-slate-100 pt-2">
        <label className="mb-1 block text-[11px] font-semibold text-slate-500">
          Tagi (rozdzielone przecinkiem)
        </label>
        <input
          type="text"
          value={(cfg.tags ?? []).join(', ')}
          onChange={(e) =>
            onChangeConfig(block.id, {
              tags: e.target.value
                .split(',')
                .map((t) => t.trim())
                .filter(Boolean),
            })
          }
          placeholder="#mvp, #architektura"
          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900"
        />
      </div>
    </aside>
  );
}
