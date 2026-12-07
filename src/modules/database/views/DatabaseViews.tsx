import { useState } from 'react';
import type {
  DatabaseCellValue,
  DatabasePropertySchema,
  DatabaseRecord,
  DatabaseViewConfig,
  WorkspaceObject,
  WorkspaceObjectSummary,
} from '../../../core/objects/WorkspaceObjects';
import {
  DATABASE_PRIORITY_OPTIONS,
  DATABASE_STATUS_OPTIONS,
} from '../properties/databasePropertyTypes';
import {
  computePropertySummary,
  formatCellDisplay,
  resolveEffectiveCellValue,
} from '../records/databaseEngine';

interface CellEditorProps {
  prop: DatabasePropertySchema;
  value: DatabaseCellValue;
  allObjects: WorkspaceObjectSummary[];
  onChange: (next: DatabaseCellValue) => void;
}

export function DatabaseCellInput({ prop, value, allObjects, onChange }: CellEditorProps) {
  if (prop.type === 'formula' || prop.type === 'rollup' || prop.type === 'created_time' || prop.type === 'updated_time') {
    return (
      <span className="font-mono text-[11px] font-medium text-indigo-700">
        {formatCellDisplay(prop, value) || '—'}
      </span>
    );
  }
  if (prop.type === 'checkbox') {
    return (
      <input
        type="checkbox"
        checked={Boolean(value)}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 rounded accent-slate-900"
      />
    );
  }
  if (prop.type === 'status' || prop.type === 'priority' || prop.type === 'select') {
    const opts =
      prop.options ??
      (prop.type === 'status'
        ? DATABASE_STATUS_OPTIONS
        : prop.type === 'priority'
          ? DATABASE_PRIORITY_OPTIONS
          : []);
    const activeOpt = opts.find((o) => o.id === String(value ?? ''));
    return (
      <select
        value={String(value ?? '')}
        onChange={(e) => onChange(e.target.value)}
        style={
          activeOpt
            ? {
                borderColor: `${activeOpt.color}55`,
                backgroundColor: `${activeOpt.color}14`,
                color: activeOpt.color,
              }
            : undefined
        }
        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-800 outline-none"
      >
        <option value="">-- wybierz --</option>
        {opts.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    );
  }
  if (prop.type === 'multi_select') {
    const arr = Array.isArray(value) ? value : [];
    return (
      <input
        type="text"
        value={arr.join(', ')}
        onChange={(e) =>
          onChange(
            e.target.value
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
          )
        }
        placeholder="tag1, tag2"
        className="w-full bg-transparent text-xs text-slate-800 outline-none"
      />
    );
  }
  if (prop.type === 'relation') {
    const selected = Array.isArray(value) ? value.map(String) : [];
    return (
      <select
        value={selected[0] ?? ''}
        onChange={(e) => onChange(e.target.value ? [e.target.value] : [])}
        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-800 outline-none"
      >
        <option value="">-- powiąż dokument --</option>
        {allObjects.map((o) => (
          <option key={o.id} value={o.id}>
            {o.kind}: {o.title}
          </option>
        ))}
      </select>
    );
  }
  if (prop.type === 'rating') {
    const cur = Number(value) || 0;
    return (
      <div className="flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            onClick={() => onChange(star)}
            className={`text-sm ${star <= cur ? 'text-amber-500' : 'text-slate-300'}`}
          >
            ★
          </button>
        ))}
      </div>
    );
  }
  if (prop.type === 'slider' || prop.type === 'percent') {
    const num = Math.max(0, Math.min(100, Number(value) || 0));
    return (
      <div className="flex items-center gap-2">
        <input
          type="range"
          min={0}
          max={100}
          value={num}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-20 accent-slate-900"
        />
        <span className="w-9 text-right font-mono text-[11px] text-slate-600">{num}%</span>
      </div>
    );
  }
  if (prop.type === 'number' || prop.type === 'currency' || prop.type === 'duration') {
    return (
      <input
        type="number"
        value={Number(value ?? 0)}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        className="w-full bg-transparent font-mono text-xs text-slate-900 outline-none"
      />
    );
  }
  if (prop.type === 'date') {
    return (
      <input
        type="date"
        value={String(value ?? '')}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] text-slate-800 outline-none"
      />
    );
  }
  if (prop.type === 'date_range') {
    const rng =
      value && typeof value === 'object' && !Array.isArray(value)
        ? value
        : { start: '', end: '' };
    return (
      <div className="flex items-center gap-1">
        <input
          type="date"
          value={rng.start}
          onChange={(e) => onChange({ ...rng, start: e.target.value })}
          className="w-24 rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-[10px]"
        />
        <span className="text-slate-400">→</span>
        <input
          type="date"
          value={rng.end}
          onChange={(e) => onChange({ ...rng, end: e.target.value })}
          className="w-24 rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-[10px]"
        />
      </div>
    );
  }

  return (
    <input
      type={prop.type === 'email' ? 'email' : prop.type === 'url' ? 'url' : 'text'}
      value={String(value ?? '')}
      onChange={(e) => onChange(e.target.value)}
      placeholder="..."
      className="w-full bg-transparent text-xs text-slate-900 placeholder:text-slate-300 outline-none"
    />
  );
}

interface DatabaseViewRendererProps {
  view: DatabaseViewConfig;
  properties: DatabasePropertySchema[];
  records: DatabaseRecord[];
  allObjects: WorkspaceObjectSummary[];
  fullContextObjects: WorkspaceObject[];
  onChangeCell: (recordId: string, propertyId: string, next: DatabaseCellValue) => void;
  onDeleteRecord: (recordId: string) => void;
  onDuplicateRecord?: (recordId: string) => void;
  onAddRecord: (preset?: Record<string, DatabaseCellValue>) => void;
  onToggleSort?: (propertyId: string) => void;
  onChangeGroupBy?: (propertyId: string) => void;
}

export function DatabaseViewRenderer({
  view,
  properties,
  records,
  allObjects,
  fullContextObjects,
  onChangeCell,
  onDeleteRecord,
  onDuplicateRecord,
  onAddRecord,
  onToggleSort,
  onChangeGroupBy,
}: DatabaseViewRendererProps) {
  const [inspectRecordId, setInspectRecordId] = useState<string | null>(null);
  const titleProp = properties.find((p) => p.type === 'title') ?? properties[0];
  const inspectedRecord = inspectRecordId ? records.find((r) => r.id === inspectRecordId) ?? null : null;

  const inspectDrawer = inspectedRecord ? (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/20 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Inspektor rekordu
            </div>
            <div className="mt-0.5 text-base font-bold text-slate-900">
              {titleProp ? String(inspectedRecord.values[titleProp.id] || 'Bez tytułu') : 'Rekord'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setInspectRecordId(null)}
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-50 hover:text-slate-900"
          >
            ✕ Zamknij
          </button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-5 text-xs">
          {properties.map((p) => (
            <div key={p.id} className="space-y-1 rounded-xl border border-slate-200 bg-slate-50/50 p-3">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                <span>{p.name}</span>
                <span className="font-mono text-[10px] text-slate-400">{p.type}</span>
              </div>
              <DatabaseCellInput
                prop={p}
                value={resolveEffectiveCellValue(p, inspectedRecord, properties, fullContextObjects)}
                allObjects={allObjects}
                onChange={(next) => onChangeCell(inspectedRecord.id, p.id, next)}
              />
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs">
          {onDuplicateRecord && (
            <button
              type="button"
              onClick={() => {
                onDuplicateRecord(inspectedRecord.id);
                setInspectRecordId(null);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              ❐ Duplikuj
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onDeleteRecord(inspectedRecord.id);
              setInspectRecordId(null);
            }}
            className="ml-auto rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 font-medium text-rose-700 hover:bg-rose-100"
          >
            Usuń rekord
          </button>
        </div>
      </div>
    </div>
  ) : null;

  if (view.type === 'kanban') {
    const groupableProps = properties.filter(
      (p) => p.type === 'status' || p.type === 'select' || p.type === 'priority',
    );
    const groupProp =
      properties.find((p) => p.id === view.groupByPropertyId) ?? groupableProps[0];
    const options = groupProp?.options ?? DATABASE_STATUS_OPTIONS;

    return (
      <>
        {inspectDrawer}
        {groupableProps.length > 0 && onChangeGroupBy && (
          <div className="mb-2 flex items-center gap-2 text-xs text-slate-600">
            <span className="font-medium">Grupuj kolumny po:</span>
            <select
              value={groupProp?.id ?? ''}
              onChange={(e) => onChangeGroupBy(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 outline-none"
            >
              {groupableProps.map((gp) => (
                <option key={gp.id} value={gp.id}>
                  {gp.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 lg:grid-cols-5">
          {options.map((opt) => {
            const colRecords = groupProp
              ? records.filter((r) => String(r.values[groupProp.id] ?? '') === opt.id)
              : [];
            return (
              <div key={opt.id} className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-slate-50/80 p-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="text-xs font-bold" style={{ color: opt.color }}>
                    ● {opt.label}
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-slate-600 border border-slate-200">
                    {colRecords.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {colRecords.map((rec) => (
                    <div
                      key={rec.id}
                      className="space-y-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-1">
                        <span className="font-semibold text-slate-900">
                          {titleProp ? String(rec.values[titleProp.id] ?? 'Rekord') : 'Rekord'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setInspectRecordId(rec.id)}
                          title="Otwórz szczegóły"
                          className="rounded px-1 text-[10px] text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                        >
                          ⤢
                        </button>
                      </div>
                      {properties
                        .filter((p) => p.id !== titleProp?.id && p.id !== groupProp?.id)
                        .slice(0, 3)
                        .map((p) => (
                          <div key={p.id} className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                            <span className="truncate">{p.name}:</span>
                            <span className="truncate font-medium text-slate-800">
                              {formatCellDisplay(
                                p,
                                resolveEffectiveCellValue(p, rec, properties, fullContextObjects),
                              ) || '—'}
                            </span>
                          </div>
                        ))}
                      {groupProp && (
                        <select
                          value={String(rec.values[groupProp.id] ?? '')}
                          onChange={(e) => onChangeCell(rec.id, groupProp.id, e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10.5px] text-slate-700"
                        >
                          {options.map((o) => (
                            <option key={o.id} value={o.id}>
                              Przenieś → {o.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  ))}
                </div>
                {groupProp && (
                  <button
                    type="button"
                    onClick={() => onAddRecord({ [groupProp.id]: opt.id })}
                    className="mt-auto rounded-xl border border-dashed border-slate-300 bg-white/60 py-1.5 text-[11px] font-medium text-slate-500 hover:border-slate-400 hover:text-slate-900"
                  >
                    + Dodaj kartę
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </>
    );
  }

  if (view.type === 'gallery') {
    return (
      <>
        {inspectDrawer}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {records.map((rec) => (
            <div key={rec.id} className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-xs">
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={titleProp ? String(rec.values[titleProp.id] ?? '') : ''}
                    onChange={(e) => titleProp && onChangeCell(rec.id, titleProp.id, e.target.value)}
                    className="min-w-0 flex-1 bg-transparent text-sm font-bold text-slate-900 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setInspectRecordId(rec.id)}
                    className="rounded px-1.5 py-0.5 text-[11px] text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                  >
                    ⤢
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteRecord(rec.id)}
                    className="rounded px-1.5 py-0.5 text-[11px] text-rose-600 hover:bg-rose-50"
                  >
                    ✕
                  </button>
                </div>
                <div className="space-y-2 border-t border-slate-100 pt-2">
                  {properties
                    .filter((p) => p.id !== titleProp?.id)
                    .slice(0, 6)
                    .map((p) => (
                      <div key={p.id} className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500">{p.name}</span>
                        <div className="max-w-[60%]">
                          <DatabaseCellInput
                            prop={p}
                            value={resolveEffectiveCellValue(p, rec, properties, fullContextObjects)}
                            allObjects={allObjects}
                            onChange={(next) => onChangeCell(rec.id, p.id, next)}
                          />
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </>
    );
  }

  if (view.type === 'calendar' || view.type === 'timeline') {
    const dateProp =
      properties.find((p) => p.id === view.datePropertyId) ??
      properties.find((p) => p.type === 'date' || p.type === 'date_range');
    const sorted = [...records].sort((a, b) => {
      const da = dateProp ? formatCellDisplay(dateProp, a.values[dateProp.id] ?? '') : '';
      const db = dateProp ? formatCellDisplay(dateProp, b.values[dateProp.id] ?? '') : '';
      return da.localeCompare(db);
    });

    return (
      <>
        {inspectDrawer}
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-xs">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-bold text-slate-900">
              {view.type === 'calendar' ? '📅 Kalendarz terminów' : '🗓 Oś czasu rekordów'} ({sorted.length})
            </span>
          </div>
          {sorted.map((rec) => {
            const dateVal = dateProp ? formatCellDisplay(dateProp, rec.values[dateProp.id] ?? '') : 'Brak daty';
            return (
              <div
                key={rec.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5"
              >
                <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-700">
                  {dateVal || 'Brak daty'}
                </span>
                <span className="min-w-[160px] flex-1 font-semibold text-slate-900">
                  {titleProp ? String(rec.values[titleProp.id] ?? 'Rekord') : 'Rekord'}
                </span>
                {properties
                  .filter((p) => p.type === 'status' || p.type === 'priority' || p.type === 'slider')
                  .slice(0, 2)
                  .map((p) => (
                    <span key={p.id} className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600">
                      {p.name}: {formatCellDisplay(p, resolveEffectiveCellValue(p, rec, properties, fullContextObjects))}
                    </span>
                  ))}
                <button
                  type="button"
                  onClick={() => setInspectRecordId(rec.id)}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  Otwórz
                </button>
              </div>
            );
          })}
        </div>
      </>
    );
  }

  // Default: Clean White Table view
  const visibleProps = properties.filter((p) => !(view.hiddenPropertyIds ?? []).includes(p.id));
  return (
    <>
      {inspectDrawer}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50">
              {visibleProps.map((prop) => {
                const isSorted = view.sortBy?.propertyId === prop.id;
                return (
                  <th
                    key={prop.id}
                    style={{ minWidth: prop.width ?? 150 }}
                    className="border-r border-slate-200/80 px-3 py-2.5 font-semibold text-slate-700"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => onToggleSort?.(prop.id)}
                        className="flex min-w-0 items-center gap-1 truncate text-left hover:text-slate-950"
                        title="Kliknij, aby posortować"
                      >
                        <span className="truncate">{prop.name}</span>
                        {isSorted && (
                          <span className="text-[10px] text-indigo-600">
                            {view.sortBy?.direction === 'asc' ? '↑' : '↓'}
                          </span>
                        )}
                      </button>
                      <span className="rounded bg-white border border-slate-200 px-1 py-0.5 font-mono text-[9px] text-slate-400">
                        {prop.type}
                      </span>
                    </div>
                  </th>
                );
              })}
              <th className="w-20 px-2 py-2 text-center text-slate-400">Akcje</th>
            </tr>
          </thead>
          <tbody>
            {records.map((rec) => (
              <tr key={rec.id} className="group border-b border-slate-100 hover:bg-slate-50/70">
                {visibleProps.map((prop) => (
                  <td key={prop.id} className="border-r border-slate-100 px-3 py-2">
                    <DatabaseCellInput
                      prop={prop}
                      value={resolveEffectiveCellValue(prop, rec, properties, fullContextObjects)}
                      allObjects={allObjects}
                      onChange={(next) => onChangeCell(rec.id, prop.id, next)}
                    />
                  </td>
                ))}
                <td className="px-2 py-2 text-center">
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setInspectRecordId(rec.id)}
                      title="Inspektor rekordu"
                      className="rounded px-1.5 py-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-900"
                    >
                      ⤢
                    </button>
                    {onDuplicateRecord && (
                      <button
                        type="button"
                        onClick={() => onDuplicateRecord(rec.id)}
                        title="Duplikuj rekord"
                        className="rounded px-1 py-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-900"
                      >
                        ❐
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteRecord(rec.id)}
                      title="Usuń rekord"
                      className="rounded px-1.5 py-0.5 text-rose-500 hover:bg-rose-50"
                    >
                      ✕
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50 text-[11px] font-semibold text-slate-600">
              {visibleProps.map((prop) => (
                <td key={prop.id} className="border-r border-slate-200/70 px-3 py-2">
                  {computePropertySummary(records, prop, properties)}
                </td>
              ))}
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}
