import type { ThemeMode } from '../core/types';

export interface ContextMenuState {
  x: number;
  y: number;
  hasSelection: boolean;
  selectionCount?: number;
  canGroup: boolean;
  canUngroup: boolean;
  canPasteStyle: boolean;
  isLocked: boolean;
}

interface ContextMenuProps {
  menu: ContextMenuState | null;
  theme: ThemeMode;
  onClose: () => void;
  onAction: (actionId: string) => void;
}

export function ContextMenu({
  menu,
  theme,
  onClose,
  onAction,
}: ContextMenuProps) {
  if (!menu) return null;

  const isDark = theme === 'dark';
  const itemCls = `flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
    isDark ? 'text-slate-200 hover:bg-slate-800' : 'text-slate-700 hover:bg-slate-100'
  }`;

  const trigger = (id: string) => {
    onClose();
    onAction(id);
  };

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div
        style={{
          left: Math.min(menu.x, window.innerWidth - 230),
          top: Math.min(menu.y, window.innerHeight - 380),
        }}
        className={`fixed z-50 w-56 rounded-xl border p-1.5 shadow-2xl backdrop-blur ${
          isDark
            ? 'border-slate-700 bg-slate-900/95'
            : 'border-slate-200 bg-white/95'
        }`}
      >
        {menu.hasSelection && (
          <>
            <button type="button" onClick={() => trigger('CUT')} className={itemCls}>
              <span>Wytnij</span>
              <span className="text-[10px] opacity-55">Ctrl+X</span>
            </button>
            <button type="button" onClick={() => trigger('COPY')} className={itemCls}>
              <span>Kopiuj</span>
              <span className="text-[10px] opacity-55">Ctrl+C</span>
            </button>
          </>
        )}
        <button type="button" onClick={() => trigger('PASTE')} className={itemCls}>
          <span>Wklej</span>
          <span className="text-[10px] opacity-55">Ctrl+V</span>
        </button>
        {!menu.hasSelection && (
          <>
            <button type="button" onClick={() => trigger('SELECT_ALL')} className={itemCls}>
              <span>Zaznacz wszystko</span>
              <span className="text-[10px] opacity-55">Ctrl+A</span>
            </button>
            <button type="button" onClick={() => trigger('FIT_TO_CONTENT')} className={itemCls}>
              <span>Dopasuj do zawartości</span>
              <span className="text-[10px] opacity-55">Ctrl+1</span>
            </button>
          </>
        )}

        {menu.hasSelection && (
          <>
            <button type="button" onClick={() => trigger('DUPLICATE')} className={itemCls}>
              <span>Duplikuj</span>
              <span className="text-[10px] opacity-55">Ctrl+D</span>
            </button>
            <button type="button" onClick={() => trigger('DELETE_SELECTED')} className={itemCls}>
              <span className="text-rose-500">Usuń</span>
              <span className="text-[10px] opacity-55">Del</span>
            </button>

            <div className="my-1 h-px bg-slate-200/30" />

            <button type="button" onClick={() => trigger('COPY_STYLE')} className={itemCls}>
              <span>Kopiuj styl</span>
              <span className="text-[10px] opacity-55">Ctrl+Alt+C</span>
            </button>
            {menu.canPasteStyle && (
              <button type="button" onClick={() => trigger('PASTE_STYLE')} className={itemCls}>
                <span>Wklej styl</span>
                <span className="text-[10px] opacity-55">Ctrl+Alt+V</span>
              </button>
            )}

            <div className="my-1 h-px bg-slate-200/30" />

            {menu.canGroup && (
              <button type="button" onClick={() => trigger('GROUP')} className={itemCls}>
                <span>Grupuj zaznaczenie</span>
                <span className="text-[10px] opacity-55">Ctrl+G</span>
              </button>
            )}
            {menu.canUngroup && (
              <button type="button" onClick={() => trigger('UNGROUP')} className={itemCls}>
                <span>Rozgrupuj</span>
                <span className="text-[10px] opacity-55">Ctrl+Shift+G</span>
              </button>
            )}

            <button type="button" onClick={() => trigger('BRING_TO_FRONT')} className={itemCls}>
              <span>Przesuń na wierzch</span>
            </button>
            <button type="button" onClick={() => trigger('SEND_TO_BACK')} className={itemCls}>
              <span>Przesuń na spód</span>
            </button>
            <button type="button" onClick={() => trigger('FLIP_H')} className={itemCls}>
              <span>Odbij poziomo</span>
            </button>
            <button type="button" onClick={() => trigger('FLIP_V')} className={itemCls}>
              <span>Odbij pionowo</span>
            </button>

            <div className="my-1 h-px bg-slate-200/30" />

            <button type="button" onClick={() => trigger('TOGGLE_LOCK')} className={itemCls}>
              <span>{menu.isLocked ? 'Odblokuj' : 'Zablokuj'}</span>
            </button>
            <button type="button" onClick={() => trigger('ADD_LINK')} className={itemCls}>
              <span>Dodaj / edytuj link</span>
            </button>
            <button type="button" onClick={() => trigger('FLOWCHART_NEXT')} className={itemCls}>
              <span>Dodaj następny krok →</span>
            </button>
            <button type="button" onClick={() => trigger('FLOWCHART_DOWN')} className={itemCls}>
              <span>Dodaj kolejny krok ↓</span>
            </button>
            <button type="button" onClick={() => trigger('ADD_TO_LIBRARY')} className={itemCls}>
              <span>Dodaj do biblioteki</span>
            </button>
            <button type="button" onClick={() => trigger('OPEN_CODE_EDITOR')} className={itemCls}>
              <span>Edytuj kod HTML + CSS</span>
            </button>
            <button type="button" onClick={() => trigger('ASK_AI_SELECTION')} className={itemCls}>
              <span>✨ Zapytaj AI o zaznaczone</span>
            </button>

            <div className="my-1 h-px bg-slate-200/30" />

            {(menu.selectionCount ?? 0) === 2 && (
              <>
                <button type="button" onClick={() => trigger('BOOLEAN_UNION')} className={itemCls}>
                  <span>Połącz kształty (Union)</span>
                </button>
                <button type="button" onClick={() => trigger('BOOLEAN_SUBTRACT')} className={itemCls}>
                  <span>Odejmij kształt (Subtract)</span>
                </button>
                <button type="button" onClick={() => trigger('BOOLEAN_INTERSECT')} className={itemCls}>
                  <span>Część wspólna (Intersect)</span>
                </button>
              </>
            )}
            <button type="button" onClick={() => trigger('CONVERT_TO_BEZIER')} className={itemCls}>
              <span>Zamień na krzywą Bézier</span>
            </button>
            <button type="button" onClick={() => trigger('CREATE_COMPONENT')} className={itemCls}>
              <span>Utwórz Komponent ❖ / Instancję</span>
            </button>
            <button type="button" onClick={() => trigger('WRAP_AUTOLAYOUT')} className={itemCls}>
              <span>Otul w Auto-Layout Frame ⊞</span>
            </button>
            <button type="button" onClick={() => trigger('TOGGLE_MASK')} className={itemCls}>
              <span>Przełącz maskę warstwy ◑</span>
            </button>
            <button type="button" onClick={() => trigger('COPY_CSS')} className={itemCls}>
              <span>Dev: Kopiuj CSS elementu</span>
            </button>
            <button type="button" onClick={() => trigger('COPY_SVG')} className={itemCls}>
              <span>Dev: Kopiuj SVG elementu</span>
            </button>
            {(menu.selectionCount ?? 0) >= 2 && (
              <button type="button" onClick={() => trigger('AUTO_LAYOUT_LR')} className={itemCls}>
                <span>Auto-układ diagramu →</span>
              </button>
            )}
          </>
        )}
      </div>
    </>
  );
}
