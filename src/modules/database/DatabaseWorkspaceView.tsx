import { useEffect, useMemo, useState } from 'react';
import type { BaseElement } from '../../canvas/core/types';
import { buildWorkspaceContextPacket } from '../../core/context/ContextEngine';
import { useSaveShortcutAndUnloadGuard, useToastState } from '../../utils/useWorkspaceModuleUX';
import type {
  DatabaseCellValue,
  DatabaseDocumentData,
  DatabasePropertyType,
  DatabaseViewType,
  WorkspaceObject,
  WorkspaceObjectSummary,
} from '../../core/objects/WorkspaceObjects';
import { makeLocalId } from '../../core/objects/WorkspaceObjects';
import { workspaceService } from '../../services/workspaceService';
import {
  DATABASE_PROPERTY_CATALOG,
  createDatabaseProperty,
  createDatabaseRecord,
  createDefaultDatabaseData,
} from './properties/databasePropertyTypes';
import {
  convertDatabaseToCanvasElements,
  exportDatabaseToCsv,
  filterAndSortRecords,
} from './records/databaseEngine';
import { editDatabaseWithAi } from './ai/databaseAiEngine';
import { DatabaseViewRenderer } from './views/DatabaseViews';

interface DatabaseWorkspaceViewProps {
  databaseObject: WorkspaceObject<DatabaseDocumentData>;
  allWorkspaceObjects: WorkspaceObjectSummary[];
  isGuest: boolean;
  onBack: () => void;
  onSavedObject: (updated: WorkspaceObject<DatabaseDocumentData>) => void;
  onOpenOnCanvas: (title: string, elements: BaseElement[], sourceDbId: string) => void;
}

export function DatabaseWorkspaceView({
  databaseObject,
  allWorkspaceObjects,
  isGuest,
  onBack,
  onSavedObject,
  onOpenOnCanvas,
}: DatabaseWorkspaceViewProps) {
  const [title, setTitle] = useState(databaseObject.title);
  const [data, setData] = useState<DatabaseDocumentData>(() =>
    databaseObject.data?.properties?.length ? databaseObject.data : createDefaultDatabaseData(),
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [addPropOpen, setAddPropOpen] = useState(false);
  const [newPropName, setNewPropName] = useState('');
  const [newPropType, setNewPropType] = useState<DatabasePropertyType>('text');
  const [newPropFormula, setNewPropFormula] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [fullContextObjects, setFullContextObjects] = useState<WorkspaceObject[]>([]);
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving'>('saved');
  const { toast, showToast } = useToastState(2500);

  useSaveShortcutAndUnloadGuard({
    isDirty: saveState === 'dirty',
    onSave: () => {
      void persist();
    },
  });

  useEffect(() => {
    setTitle(databaseObject.title);
    setData(databaseObject.data?.properties?.length ? databaseObject.data : createDefaultDatabaseData());
    setSaveState('saved');
  }, [databaseObject.id]);

  useEffect(() => {
    const dbIds = allWorkspaceObjects.filter((o) => o.kind === 'database').slice(0, 6).map((o) => o.id);
    if (dbIds.length === 0) return;
    void workspaceService.loadFullContextObjects(dbIds, isGuest).then((res) => {
      setFullContextObjects(res.objects);
    });
  }, [allWorkspaceObjects, isGuest]);

  const persist = async (nextTitle = title, nextData = data, saveVersion = false) => {
    setSaveState('saving');
    try {
      const updated = (await workspaceService.updateObject(
        databaseObject.id,
        { title: nextTitle, data: nextData, saveVersion },
        isGuest,
      )) as WorkspaceObject<DatabaseDocumentData>;
      setSaveState('saved');
      onSavedObject(updated);
      if (saveVersion) showToast(`Zapisano bazę (v${updated.version})`);
    } catch (err) {
      setSaveState('dirty');
      showToast(err instanceof Error ? err.message : 'Błąd zapisu bazy');
    }
  };

  const activeView = useMemo(
    () => data.views.find((v) => v.id === data.activeViewId) ?? data.views[0],
    [data.views, data.activeViewId],
  );

  const visibleRecords = useMemo(
    () => filterAndSortRecords(data.records, activeView, data.properties, searchQuery),
    [data.records, activeView, data.properties, searchQuery],
  );

  const handleCellChange = (recordId: string, propertyId: string, nextVal: DatabaseCellValue) => {
    const now = new Date().toISOString();
    setData((prev) => ({
      ...prev,
      records: prev.records.map((r) =>
        r.id === recordId
          ? { ...r, values: { ...r.values, [propertyId]: nextVal }, updatedAt: now }
          : r,
      ),
    }));
    setSaveState('dirty');
  };

  const handleAddRecord = (preset?: Record<string, DatabaseCellValue>) => {
    const rec = createDatabaseRecord(data.properties, preset);
    setData((prev) => ({ ...prev, records: [...prev.records, rec] }));
    setSaveState('dirty');
  };

  const handleDuplicateRecord = (recordId: string) => {
    const src = data.records.find((r) => r.id === recordId);
    if (!src) return;
    const now = new Date().toISOString();
    const copy = {
      id: makeLocalId('rec'),
      values: { ...src.values },
      createdAt: now,
      updatedAt: now,
    };
    const titleProp = data.properties.find((p) => p.type === 'title') ?? data.properties[0];
    if (titleProp && typeof copy.values[titleProp.id] === 'string') {
      copy.values[titleProp.id] = `${copy.values[titleProp.id]} (Kopia)`;
    }
    setData((prev) => ({ ...prev, records: [...prev.records, copy] }));
    setSaveState('dirty');
    showToast('Zduplikowano rekord');
  };

  const handleDeleteRecord = (recordId: string) => {
    setData((prev) => ({
      ...prev,
      records: prev.records.filter((r) => r.id !== recordId),
    }));
    setSaveState('dirty');
  };

  const handleToggleSort = (propertyId: string) => {
    if (!activeView) return;
    const cur = activeView.sortBy;
    const nextSort =
      cur && cur.propertyId === propertyId
        ? cur.direction === 'asc'
          ? { propertyId, direction: 'desc' as const }
          : null
        : { propertyId, direction: 'asc' as const };
    setData((prev) => ({
      ...prev,
      views: prev.views.map((v) => (v.id === activeView.id ? { ...v, sortBy: nextSort } : v)),
    }));
  };

  const handleChangeGroupBy = (propertyId: string) => {
    if (!activeView) return;
    setData((prev) => ({
      ...prev,
      views: prev.views.map((v) =>
        v.id === activeView.id ? { ...v, groupByPropertyId: propertyId } : v,
      ),
    }));
  };

  const handleAddProperty = () => {
    const name =
      newPropName.trim() ||
      DATABASE_PROPERTY_CATALOG.find((c) => c.type === newPropType)?.label ||
      newPropType;
    const prop = createDatabaseProperty(newPropType, name, {
      formulaExpression: newPropType === 'formula' ? newPropFormula || '100' : undefined,
    });
    setData((prev) => ({
      ...prev,
      properties: [...prev.properties, prop],
      records: prev.records.map((r) => ({
        ...r,
        values: {
          ...r.values,
          [prop.id]:
            DATABASE_PROPERTY_CATALOG.find((c) => c.type === newPropType)?.defaultValue ?? '',
        },
      })),
    }));
    setNewPropName('');
    setNewPropFormula('');
    setAddPropOpen(false);
    setSaveState('dirty');
    showToast(`Dodano kolumnę "${prop.name}" (${prop.type})`);
  };

  const handleSwitchOrCreateView = (viewType: DatabaseViewType) => {
    const existing = data.views.find((v) => v.type === viewType);
    if (existing) {
      setData((prev) => ({ ...prev, activeViewId: existing.id }));
      return;
    }
    const statusProp = data.properties.find((p) => p.type === 'status' || p.type === 'select');
    const dateProp = data.properties.find((p) => p.type === 'date' || p.type === 'date_range');
    const newView = {
      id: makeLocalId('view'),
      name: viewType,
      type: viewType,
      groupByPropertyId: statusProp?.id,
      datePropertyId: dateProp?.id,
      filters: [],
      sortBy: null,
    };
    setData((prev) => ({
      ...prev,
      views: [...prev.views, newView],
      activeViewId: newView.id,
    }));
  };

  const handleAiPopulate = async () => {
    const prompt = aiPrompt.trim();
    if (!prompt) return;
    setAiBusy(true);
    try {
      const ctxIds = data.attachedPlanIds ?? [];
      let contextText = '';
      if (ctxIds.length > 0) {
        const loaded = await workspaceService.loadFullContextObjects(ctxIds, isGuest);
        contextText = buildWorkspaceContextPacket({
          sourceObjects: loaded.objects,
          canvases: loaded.canvases,
        }).promptText;
      }
      const res = await editDatabaseWithAi({
        prompt,
        currentTitle: title,
        currentData: data,
        contextText,
        preferOnline: true,
      });
      if (res.title && res.title !== title) {
        setTitle(res.title);
      }
      setData(res.data);
      void persist(res.title || title, res.data, false);
      setAiPrompt('');
      setSaveState('dirty');
      showToast(`AI: ${res.summary}`);
    } catch (err) {
      showToast(err instanceof Error ? `AI: ${err.message}` : 'Błąd połączenia z AI');
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc] text-slate-900">
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-5 py-2.5 backdrop-blur">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            ← Wróć
          </button>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
            🗄 Baza danych
          </span>
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setSaveState('dirty');
            }}
            onBlur={() => void persist(title, data, false)}
            className="min-w-[160px] rounded-lg bg-transparent px-2 py-1 text-sm font-bold text-slate-900 outline-none focus:bg-slate-100"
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
            {saveState === 'saving' ? 'Zapisywanie...' : saveState === 'dirty' ? '● Niezapisane' : `✓ v${databaseObject.version}`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              const csv = exportDatabaseToCsv(data);
              const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/gi, '-') || 'database'}.csv`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            ⬇ CSV
          </button>
          <button
            type="button"
            onClick={() => {
              const json = JSON.stringify({ title, properties: data.properties, records: data.records }, null, 2);
              const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/gi, '-') || 'database'}.json`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            ⬇ JSON
          </button>
          <button
            type="button"
            onClick={() => {
              const els = convertDatabaseToCanvasElements(title, data);
              onOpenOnCanvas(`Baza: ${title}`, els, databaseObject.id);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50"
          >
            🎨 Wizualizuj na Canvas
          </button>
          <button
            type="button"
            onClick={() => void persist(title, data, true)}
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

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 p-5">
        {/* AI Schema + Records Bar */}
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-2xs">
          <input
            type="text"
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleAiPopulate();
            }}
            placeholder="Poproś AI o edycję rekordów, dodanie kolumny lub nową tabelę..."
            className="min-w-[220px] flex-1 bg-transparent px-2 text-xs text-slate-900 placeholder:text-slate-400 outline-none"
          />
          <button
            type="button"
            disabled={aiBusy}
            onClick={() => void handleAiPopulate()}
            className="rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {aiBusy ? 'Przetwarzanie...' : '✨ Edytuj / Generuj z AI'}
          </button>
        </div>

        {/* View Switcher & Actions Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-200/70 p-1 text-xs">
            {(
              [
                { id: 'table', label: '⊞ Tabela' },
                { id: 'kanban', label: '▤ Kanban' },
                { id: 'gallery', label: '◫ Galeria' },
                { id: 'calendar', label: '📅 Kalendarz' },
                { id: 'timeline', label: '🗓 Oś czasu' },
              ] as const
            ).map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => handleSwitchOrCreateView(v.id)}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  activeView?.type === v.id
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Szukaj rekordów..."
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-400"
            />
            <button
              type="button"
              onClick={() => setAddPropOpen((p) => !p)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              + Kolumna (25 typów)
            </button>
            <button
              type="button"
              onClick={() => handleAddRecord()}
              className="rounded-xl bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800"
            >
              + Rekord
            </button>
          </div>
        </div>

        {/* Add Property Builder */}
        {addPropOpen && (
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs shadow-sm">
            <div className="mb-2 flex items-center justify-between font-bold text-slate-900">
              <span>Dodaj kolumnę (25 obsługiwanych typów)</span>
              <button type="button" onClick={() => setAddPropOpen(false)} className="text-slate-400">
                ✕
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={newPropName}
                onChange={(e) => setNewPropName(e.target.value)}
                placeholder="Nazwa kolumny"
                className="min-w-[180px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 outline-none"
              />
              <select
                value={newPropType}
                onChange={(e) => setNewPropType(e.target.value as DatabasePropertyType)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 outline-none"
              >
                {DATABASE_PROPERTY_CATALOG.map((c) => (
                  <option key={c.type} value={c.type}>
                    {c.icon} {c.label} ({c.type})
                  </option>
                ))}
              </select>
              {newPropType === 'formula' && (
                <input
                  type="text"
                  value={newPropFormula}
                  onChange={(e) => setNewPropFormula(e.target.value)}
                  placeholder="Wyrażenie np. cena * ilosc"
                  className="min-w-[200px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-indigo-700 outline-none"
                />
              )}
              <button
                type="button"
                onClick={handleAddProperty}
                className="rounded-xl bg-slate-900 px-4 py-1.5 font-semibold text-white"
              >
                Dodaj kolumnę
              </button>
            </div>
          </div>
        )}

        {/* Active View */}
        {activeView && (
          <DatabaseViewRenderer
            view={activeView}
            properties={data.properties}
            records={visibleRecords}
            allObjects={allWorkspaceObjects}
            fullContextObjects={fullContextObjects}
            onChangeCell={handleCellChange}
            onDeleteRecord={handleDeleteRecord}
            onDuplicateRecord={handleDuplicateRecord}
            onAddRecord={handleAddRecord}
            onToggleSort={handleToggleSort}
            onChangeGroupBy={handleChangeGroupBy}
          />
        )}
      </main>
    </div>
  );
}
