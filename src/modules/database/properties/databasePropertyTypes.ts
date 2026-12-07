import type {
  DatabaseCellValue,
  DatabaseDocumentData,
  DatabasePropertySchema,
  DatabasePropertyType,
  DatabaseRecord,
  DatabaseSelectOption,
} from '../../../core/objects/WorkspaceObjects';
import { makeLocalId } from '../../../core/objects/WorkspaceObjects';

export interface DatabasePropertyTypeMeta {
  type: DatabasePropertyType;
  label: string;
  icon: string;
  category: 'basic' | 'numeric' | 'choice' | 'contact' | 'relation' | 'system';
  description: string;
  defaultValue: DatabaseCellValue;
}

export const DATABASE_STATUS_OPTIONS: DatabaseSelectOption[] = [
  { id: 'todo', label: 'Do zrobienia', color: '#64748b' },
  { id: 'in_progress', label: 'W trakcie', color: '#3b82f6' },
  { id: 'review', label: 'Przegląd', color: '#f59e0b' },
  { id: 'done', label: 'Gotowe', color: '#10b981' },
  { id: 'blocked', label: 'Zablokowane', color: '#ef4444' },
];

export const DATABASE_PRIORITY_OPTIONS: DatabaseSelectOption[] = [
  { id: 'P0', label: 'P0 Krytyczny', color: '#ef4444' },
  { id: 'P1', label: 'P1 Wysoki', color: '#f59e0b' },
  { id: 'P2', label: 'P2 Średni', color: '#3b82f6' },
  { id: 'P3', label: 'P3 Niski', color: '#64748b' },
];

export const DATABASE_PROPERTY_CATALOG: DatabasePropertyTypeMeta[] = [
  { type: 'title', label: 'Tytuł', icon: 'Aa', category: 'basic', description: 'Główna nazwa rekordu', defaultValue: 'Nowy rekord' },
  { type: 'text', label: 'Tekst', icon: '¶', category: 'basic', description: 'Opis lub notatka tekstowa', defaultValue: '' },
  { type: 'number', label: 'Liczba', icon: '#', category: 'numeric', description: 'Wartość numeryczna', defaultValue: 0 },
  { type: 'currency', label: 'Waluta', icon: 'zł', category: 'numeric', description: 'Kwota pieniężna', defaultValue: 0 },
  { type: 'percent', label: 'Procent', icon: '%', category: 'numeric', description: 'Wartość procentowa 0–100%', defaultValue: 0 },
  { type: 'select', label: 'Wybór', icon: '▾', category: 'choice', description: 'Pojedyncza etykieta z listy', defaultValue: '' },
  { type: 'multi_select', label: 'Wielokrotny wybór', icon: '🏷', category: 'choice', description: 'Zestaw kolorowych tagów', defaultValue: [] },
  { type: 'status', label: 'Status', icon: '◉', category: 'choice', description: 'Etap przepływu pracy', defaultValue: 'todo' },
  { type: 'priority', label: 'Priorytet', icon: '⚡', category: 'choice', description: 'Poziom pilności P0–P3', defaultValue: 'P2' },
  { type: 'checkbox', label: 'Checkbox', icon: '☑', category: 'choice', description: 'Pole logiczne Tak/Nie', defaultValue: false },
  { type: 'date', label: 'Data', icon: '📅', category: 'basic', description: 'Pojedyncza data kalendarzowa', defaultValue: '' },
  { type: 'date_range', label: 'Zakres dat', icon: '🗓', category: 'basic', description: 'Data początkowa i końcowa', defaultValue: { start: '', end: '' } },
  { type: 'url', label: 'URL / Link', icon: '🔗', category: 'contact', description: 'Odnośnik HTTP/HTTPS', defaultValue: '' },
  { type: 'email', label: 'E-mail', icon: '✉', category: 'contact', description: 'Adres poczty elektronicznej', defaultValue: '' },
  { type: 'phone', label: 'Telefon', icon: '📞', category: 'contact', description: 'Numer telefonu', defaultValue: '' },
  { type: 'person', label: 'Osoba / Właściciel', icon: '👤', category: 'contact', description: 'Odpowiedzialny członek zespołu', defaultValue: '' },
  { type: 'rating', label: 'Ocena (1–5)', icon: '★', category: 'numeric', description: 'Ocena gwiazdkowa od 1 do 5', defaultValue: 3 },
  { type: 'slider', label: 'Suwak postępu', icon: '🎚', category: 'numeric', description: 'Pasek postępu 0–100', defaultValue: 50 },
  { type: 'duration', label: 'Czas trwania (min)', icon: '⏱', category: 'numeric', description: 'Estymacja lub czas w minutach', defaultValue: 30 },
  { type: 'relation', label: 'Relacja Workspace', icon: '↗', category: 'relation', description: 'Powiązanie z innym dokumentem', defaultValue: [] },
  { type: 'rollup', label: 'Rollup (Agregacja)', icon: '∑', category: 'relation', description: 'Agregacja danych z relacji', defaultValue: 0 },
  { type: 'formula', label: 'Formuła', icon: 'ƒx', category: 'relation', description: 'Bezpieczne wyrażenie obliczeniowe', defaultValue: '' },
  { type: 'json', label: 'JSON / Metadane', icon: '{}', category: 'system', description: 'Strukturalny obiekt JSON', defaultValue: '{}' },
  { type: 'created_time', label: 'Utworzono', icon: '🕒', category: 'system', description: 'Znacznik czasu utworzenia', defaultValue: '' },
  { type: 'updated_time', label: 'Zmodyfikowano', icon: '↻', category: 'system', description: 'Czas ostatniej edycji', defaultValue: '' },
];

export const DATABASE_PROPERTY_CATALOG_MAP = new Map<DatabasePropertyType, DatabasePropertyTypeMeta>(
  DATABASE_PROPERTY_CATALOG.map((m) => [m.type, m]),
);

export function createDatabaseProperty(
  type: DatabasePropertyType,
  name?: string,
  overrides?: Partial<DatabasePropertySchema>,
): DatabasePropertySchema {
  const meta = DATABASE_PROPERTY_CATALOG_MAP.get(type);
  const options =
    type === 'status'
      ? DATABASE_STATUS_OPTIONS
      : type === 'priority'
        ? DATABASE_PRIORITY_OPTIONS
        : type === 'select' || type === 'multi_select'
          ? [
              { id: 'opt_1', label: 'Backend', color: '#6366f1' },
              { id: 'opt_2', label: 'Frontend', color: '#0ea5e9' },
              { id: 'opt_3', label: 'AI', color: '#10b981' },
            ]
          : undefined;

  return {
    id: overrides?.id ?? makeLocalId('prop'),
    name: name ?? meta?.label ?? type,
    type,
    visible: true,
    width: type === 'title' ? 220 : 150,
    options,
    currencyCode: type === 'currency' ? 'PLN' : undefined,
    precision: type === 'number' || type === 'currency' ? 2 : undefined,
    formulaExpression: type === 'formula' ? 'score * 2' : undefined,
    rollupAggregation: type === 'rollup' ? 'count' : undefined,
    ...overrides,
  };
}

export function createDatabaseRecord(
  properties: DatabasePropertySchema[],
  initialValues?: Record<string, DatabaseCellValue>,
): DatabaseRecord {
  const now = new Date().toISOString();
  const values: Record<string, DatabaseCellValue> = {};
  for (const prop of properties) {
    if (initialValues && prop.id in initialValues) {
      values[prop.id] = initialValues[prop.id];
    } else if (prop.type === 'created_time' || prop.type === 'updated_time') {
      values[prop.id] = now;
    } else {
      const def = DATABASE_PROPERTY_CATALOG_MAP.get(prop.type)?.defaultValue ?? '';
      values[prop.id] = Array.isArray(def) ? [...def] : typeof def === 'object' && def !== null ? { ...def } : def;
    }
  }
  return {
    id: makeLocalId('rec'),
    values,
    createdAt: now,
    updatedAt: now,
  };
}

export function createDefaultDatabaseData(): DatabaseDocumentData {
  const propTitle = createDatabaseProperty('title', 'Nazwa zadania', { id: 'p_title' });
  const propStatus = createDatabaseProperty('status', 'Status', { id: 'p_status' });
  const propPriority = createDatabaseProperty('priority', 'Priorytet', { id: 'p_priority' });
  const propOwner = createDatabaseProperty('person', 'Właściciel', { id: 'p_owner' });
  const propProgress = createDatabaseProperty('slider', 'Postęp', { id: 'p_progress' });
  const propDue = createDatabaseProperty('date', 'Termin', { id: 'p_due' });
  const propBudget = createDatabaseProperty('currency', 'Budżet', { id: 'p_budget', currencyCode: 'PLN' });
  const propDone = createDatabaseProperty('checkbox', 'Zatwierdzone', { id: 'p_done' });

  const properties = [propTitle, propStatus, propPriority, propOwner, propProgress, propDue, propBudget, propDone];
  const today = new Date().toISOString().slice(0, 10);

  const records: DatabaseRecord[] = [
    createDatabaseRecord(properties, {
      p_title: 'Wspólny model Workspace Objects',
      p_status: 'done',
      p_priority: 'P0',
      p_owner: 'Architekt',
      p_progress: 100,
      p_due: today,
      p_budget: 2400,
      p_done: true,
    }),
    createDatabaseRecord(properties, {
      p_title: 'Edytor blokowy Notes + Bridge Canvas',
      p_status: 'in_progress',
      p_priority: 'P0',
      p_owner: 'Frontend',
      p_progress: 75,
      p_due: today,
      p_budget: 3200,
      p_done: false,
    }),
    createDatabaseRecord(properties, {
      p_title: 'IDE Studio + Parser AST + Plan Context',
      p_status: 'todo',
      p_priority: 'P1',
      p_owner: 'AI Lead',
      p_progress: 30,
      p_due: today,
      p_budget: 4100,
      p_done: false,
    }),
  ];

  return {
    properties,
    records,
    views: [
      { id: 'v_table', name: 'Tabela', type: 'table', filters: [], sortBy: null },
      { id: 'v_kanban', name: 'Kanban', type: 'kanban', groupByPropertyId: 'p_status', filters: [], sortBy: null },
      { id: 'v_gallery', name: 'Galeria', type: 'gallery', filters: [], sortBy: null },
      { id: 'v_calendar', name: 'Kalendarz', type: 'calendar', datePropertyId: 'p_due', filters: [], sortBy: null },
      { id: 'v_timeline', name: 'Oś czasu', type: 'timeline', datePropertyId: 'p_due', filters: [], sortBy: null },
    ],
    activeViewId: 'v_table',
    attachedPlanIds: [],
    linkedCanvasId: null,
  };
}
