import { z } from 'zod';
import type { BaseElement } from '../core/types';
import { getElementBounds } from '../geometry/Bounds';
import { boxesIntersect } from '../geometry/Intersections';

const NonEmptyStr = z.string().trim().min(1, 'Wymagany niepusty ciąg znaków');

export const AI_TOOL_SCHEMAS: Record<string, z.ZodTypeAny> = {
  get_canvas_state: z
    .object({
      query: z.string().optional(),
      selectedOnly: z.boolean().optional(),
      frameId: z.string().optional(),
    })
    .passthrough(),

  find_free_space: z
    .object({
      width: z.coerce.number().positive().default(200),
      height: z.coerce.number().positive().default(100),
      relation: z
        .enum([
          'viewport',
          'right_of_scene',
          'below_scene',
          'right_of_selection',
          'below_selection',
          'inside_frame',
        ])
        .optional(),
      anchorId: z.string().optional(),
      frameId: z.string().optional(),
    })
    .passthrough(),

  list_smart_blocks: z
    .object({
      query: z.string().optional(),
      category: z
        .enum([
          'flow',
          'architecture',
          'erd',
          'ui_saas',
          'uml_c4',
          'annotations',
          'security_devops',
        ])
        .optional(),
      includeTemplates: z.boolean().optional(),
    })
    .passthrough(),

  create_shape: z
    .object({
      type: z.enum([
        'rectangle',
        'diamond',
        'ellipse',
        'triangle',
        'polygon',
        'star',
        'arc',
        'callout',
        'custom',
        'text',
        'note',
        'step',
        'tape',
        'redact',
        'frame',
        'embeddable',
        'image',
      ]),
      x: z.number().optional(),
      y: z.number().optional(),
      width: z.number().positive().optional(),
      height: z.number().positive().optional(),
      text: z.string().optional(),
      name: z.string().optional(),
      opacity: z.number().min(0).max(100).optional(),
      html: z.string().optional(),
      css: z.string().optional(),
      frontendHtml: z.string().optional(),
      frontendCss: z.string().optional(),
      saveAsCustomBlock: z.union([z.string(), z.boolean()]).optional(),
    })
    .passthrough(),

  draw_freehand_or_bezier: z
    .object({
      type: z
        .enum([
          'freedraw',
          'pencil',
          'pen',
          'brush',
          'marker',
          'calligraphy',
          'spray',
          'bezier',
        ])
        .optional(),
      brushType: z
        .enum([
          'freedraw',
          'pencil',
          'pen',
          'brush',
          'marker',
          'calligraphy',
          'spray',
          'bezier',
        ])
        .optional(),
      points: z
        .array(
          z.object({
            x: z.number(),
            y: z.number(),
            pressure: z.number().optional(),
          }),
        )
        .optional(),
      closed: z.boolean().optional(),
    })
    .passthrough()
    .refine((v) => Boolean(v.type || v.brushType), {
      message: 'Wymagane jest podanie pola "type" lub "brushType".',
    }),

  create_smart_block: z
    .object({
      shapeId: NonEmptyStr,
      x: z.number().optional(),
      y: z.number().optional(),
      width: z.number().positive().optional(),
      height: z.number().positive().optional(),
      title: z.string().optional(),
      subtitle: z.string().optional(),
      props: z.record(z.string(), z.unknown()).optional(),
    })
    .passthrough(),

  insert_smart_template: z
    .object({
      templateId: NonEmptyStr,
      x: z.number().optional(),
      y: z.number().optional(),
    })
    .passthrough(),

  create_sticky_notes: z
    .object({
      boardTitle: z.string().optional(),
      notes: z
        .array(
          z
            .object({
              kind: z
                .enum(['idea', 'task', 'risk', 'summary', 'question'])
                .optional(),
              title: z.string().min(1),
              body: z.string(),
            })
            .passthrough(),
        )
        .min(1, 'Wymagana co najmniej jedna notatka'),
    })
    .passthrough(),

  connect_elements: z
    .object({
      fromId: NonEmptyStr,
      toId: NonEmptyStr,
      label: z.string().optional(),
      type: z.enum(['arrow', 'line']).optional(),
      elbowed: z.boolean().optional(),
      dashed: z.boolean().optional(),
    })
    .passthrough(),

  update_elements: z
    .object({
      updates: z
        .array(
          z
            .object({
              id: NonEmptyStr,
              x: z.number().optional(),
              y: z.number().optional(),
              dx: z.number().optional(),
              dy: z.number().optional(),
              width: z.number().positive().optional(),
              height: z.number().positive().optional(),
              text: z.string().optional(),
              name: z.string().optional(),
              backgroundColor: z.string().optional(),
              strokeColor: z.string().optional(),
              opacity: z.number().min(0).max(100).optional(),
              locked: z.boolean().optional(),
            })
            .passthrough(),
        )
        .min(1, 'Wymagana co najmniej jedna aktualizacja elementu'),
    })
    .passthrough(),

  delete_elements: z
    .object({
      ids: z.array(NonEmptyStr).min(1).optional(),
      targetId: NonEmptyStr.optional(),
      elementId: NonEmptyStr.optional(),
    })
    .passthrough()
    .refine(
      (v) => Boolean((v.ids && v.ids.length > 0) || v.targetId || v.elementId),
      { message: 'Podaj co najmniej jedno ID elementu (ids, targetId lub elementId).' },
    ),

  set_element_frontend_code: z
    .object({
      elementId: NonEmptyStr,
      html: z.string().min(1, 'Kod HTML nie może być pusty'),
      css: z.string().optional(),
      width: z.number().positive().optional(),
      height: z.number().positive().optional(),
      title: z.string().optional(),
      saveAsCustomBlock: z.union([z.string(), z.boolean()]).optional(),
      enabled: z.boolean().optional(),
    })
    .passthrough(),

  arrange_elements: z
    .object({
      ids: z.array(z.string()).optional(),
      align: z.string().optional(),
      distribute: z.string().optional(),
      zOrder: z.string().optional(),
      flip: z.string().optional(),
    })
    .passthrough(),

  import_mermaid: z
    .object({
      code: NonEmptyStr,
      x: z.number().optional(),
      y: z.number().optional(),
    })
    .passthrough(),

  import_chart: z
    .object({
      csv: NonEmptyStr,
      kind: NonEmptyStr,
      x: z.number().optional(),
      y: z.number().optional(),
    })
    .passthrough(),

  control_viewport: z
    .object({
      cameraAction: z
        .enum(['none', 'fit_all', 'fit_selection', 'pan_to', 'set_zoom'])
        .optional(),
      zoomAction: z
        .enum(['fit', 'zoom_in', 'zoom_out', 'reset', 'focus_ids'])
        .optional(),
      x: z.number().optional(),
      y: z.number().optional(),
      zoom: z.number().positive().optional(),
      selectIds: z.array(z.string()).optional(),
      theme: z.enum(['light', 'dark']).optional(),
      activeTool: z.string().optional(),
    })
    .passthrough(),

  auto_layout_elements: z
    .object({
      ids: z.array(z.string()).optional(),
      direction: z.string().optional(),
      gapX: z.number().positive().optional(),
      gapY: z.number().positive().optional(),
      resizeFrames: z.boolean().optional(),
    })
    .passthrough(),

  apply_design_theme: z
    .object({
      themeId: NonEmptyStr,
      ids: z.array(z.string()).optional(),
    })
    .passthrough(),

  duplicate_elements: z
    .object({
      ids: z.array(z.string()).optional(),
      dx: z.number().optional(),
      dy: z.number().optional(),
      rows: z.number().int().positive().max(20).optional(),
      cols: z.number().int().positive().max(20).optional(),
    })
    .passthrough(),

  morph_element: z
    .object({
      elementId: NonEmptyStr,
      targetType: NonEmptyStr,
    })
    .passthrough(),

  audit_diagram_quality: z
    .object({
      ids: z.array(z.string()).optional(),
    })
    .passthrough(),

  fix_overlaps_and_routing: z
    .object({
      minGap: z.number().min(0).optional(),
      ids: z.array(z.string()).optional(),
    })
    .passthrough(),

  batch_create_diagram: z
    .object({
      title: z.string().optional(),
      wrapInFrame: z.boolean().optional(),
      direction: z.enum(['LR', 'TD', 'RL', 'BT']).optional(),
      nodes: z
        .array(
          z
            .object({
              ref: NonEmptyStr,
              shapeId: z.string().optional(),
              title: z.string().min(1),
            })
            .passthrough(),
        )
        .min(1, 'Diagram musi zawierać co najmniej jeden węzeł'),
    })
    .passthrough(),

  align_elements_smart: z
    .object({
      ids: z.array(z.string()).optional(),
      mode: z.string().optional(),
    })
    .passthrough(),

  group_into_frame: z
    .object({
      ids: z.array(z.string()).optional(),
      title: NonEmptyStr,
      strokeColor: z.string().optional(),
      padding: z.number().min(0).optional(),
    })
    .passthrough(),

  create_smart_grid: z
    .object({
      title: NonEmptyStr,
      columns: z.number().int().positive().max(12).optional(),
      cards: z
        .array(
          z
            .object({
              title: z.string().min(1),
            })
            .passthrough(),
        )
        .min(1, 'Siatka wymaga co najmniej jednej karty'),
    })
    .passthrough(),

  connect_sequence_chain: z
    .object({
      nodeIds: z.array(NonEmptyStr).min(2, 'Wymagane co najmniej 2 elementy do połączenia'),
      labels: z.array(z.string()).optional(),
      dashed: z.boolean().optional(),
      elbowed: z.boolean().optional(),
    })
    .passthrough(),

  inspect_canvas_health: z.object({}).passthrough(),

  convert_notes_to_diagram: z
    .object({
      title: z.string().optional(),
      replaceNotes: z.boolean().optional(),
    })
    .passthrough(),

  style_bucket_and_painter: z
    .object({
      mode: z.string().optional(),
      ids: z.array(z.string()).optional(),
      sourceId: z.string().optional(),
    })
    .passthrough(),

  knife_split_element: z
    .object({
      targetId: z.string().optional(),
      ids: z.array(z.string()).optional(),
      direction: z.enum(['horizontal', 'vertical', 'diagonal']).optional(),
    })
    .passthrough(),

  eraser_tool: z
    .object({
      ids: z.array(z.string()).optional(),
      targetId: z.string().optional(),
      area: z
        .object({
          x: z.number(),
          y: z.number(),
          width: z.number().positive(),
          height: z.number().positive(),
        })
        .optional(),
    })
    .passthrough(),

  measure_distance: z
    .object({
      fromId: z.string().optional(),
      toId: z.string().optional(),
      x1: z.number().optional(),
      y1: z.number().optional(),
      x2: z.number().optional(),
      y2: z.number().optional(),
    })
    .passthrough(),

  boolean_or_transform: z
    .object({
      action: z.enum([
        'boolean_union',
        'boolean_subtract',
        'boolean_intersect',
        'rotate',
        'flip_horizontal',
        'flip_vertical',
        'set_crop_shape',
        'toggle_reveal',
      ]),
      ids: z.array(z.string()).optional(),
      angleDeg: z.number().optional(),
      cropShape: z.enum(['rect', 'rounded', 'circle', 'hex']).optional(),
    })
    .passthrough(),

  figma_design_ops: z
    .object({
      action: z.enum([
        'set_auto_layout',
        'wrap_auto_layout',
        'set_constraints',
        'resize_frame_with_constraints',
        'create_component',
        'instantiate_component',
        'sync_components',
        'set_mask',
        'apply_effects',
        'set_prototype_link',
        'inspect_dev_code',
      ]),
    })
    .passthrough(),

  draw_svg_illustration: z
    .object({
      svg: NonEmptyStr,
      x: z.number().optional(),
      y: z.number().optional(),
      width: z.number().positive().optional(),
      height: z.number().positive().optional(),
    })
    .passthrough(),

  workspace_list_objects: z
    .object({
      kind: z.enum(['all', 'ide', 'note', 'database', 'keep', 'project']).optional(),
    })
    .passthrough(),

  workspace_read_object: z
    .object({
      objectId: NonEmptyStr,
      filePath: z.string().optional(),
    })
    .passthrough(),

  workspace_create_ide_file: z
    .object({
      filePath: NonEmptyStr,
      content: z.string(),
      language: z.enum(['tsx', 'ts', 'css', 'html', 'json', 'md']).optional(),
      objectId: z.string().optional(),
      projectTitle: z.string().optional(),
      placeOnCanvas: z.boolean().optional(),
    })
    .passthrough(),

  workspace_edit_ide_file: z
    .object({
      objectId: NonEmptyStr,
      filePath: NonEmptyStr,
      content: z.string(),
    })
    .passthrough(),

  workspace_create_note: z
    .object({
      title: NonEmptyStr,
      paragraphs: z.array(z.string()).optional(),
      todoItems: z.array(z.string()).optional(),
      projectElementId: z.string().optional(),
      placeOnCanvas: z.boolean().optional(),
    })
    .passthrough(),

  workspace_create_database: z
    .object({
      title: NonEmptyStr,
      columns: z.array(z.string()).optional(),
      records: z.array(z.string()).optional(),
      placeOnCanvas: z.boolean().optional(),
    })
    .passthrough(),

  workspace_create_keep: z
    .object({
      title: NonEmptyStr,
      items: z.array(z.string()).optional(),
      placeOnCanvas: z.boolean().optional(),
    })
    .passthrough(),

  workspace_create_project: z
    .object({
      title: NonEmptyStr,
      goal: z.string().optional(),
      initialNoteText: z.string().optional(),
      initialText: z.string().optional(),
      placeOnCanvas: z.boolean().optional(),
    })
    .passthrough(),

  workspace_attach_link_to_canvas: z
    .object({
      objectId: NonEmptyStr,
      filePath: z.string().optional(),
    })
    .passthrough(),

  workspace_edit_note: z
    .object({
      objectId: NonEmptyStr,
      title: z.string().optional(),
      mode: z.enum(['patch', 'replace', 'append']).optional(),
      operations: z.array(z.record(z.string(), z.unknown())).optional(),
      blocks: z.array(z.record(z.string(), z.unknown())).optional(),
    })
    .passthrough(),

  workspace_edit_database: z
    .object({
      objectId: NonEmptyStr,
      title: z.string().optional(),
      addColumns: z.array(z.string()).optional(),
      addRecords: z.array(z.record(z.string(), z.unknown())).optional(),
      updateRecords: z.array(z.record(z.string(), z.unknown())).optional(),
      deleteRecordIds: z.array(z.string()).optional(),
    })
    .passthrough(),

  workspace_edit_keep: z
    .object({
      objectId: NonEmptyStr,
      operations: z.array(z.record(z.string(), z.unknown())),
    })
    .passthrough(),

  workspace_edit_project: z
    .object({
      objectId: NonEmptyStr,
      title: z.string().optional(),
      goal: z.string().optional(),
      status: z.enum(['planning', 'active', 'review', 'done']).optional(),
      owner: z.string().optional(),
      addMilestones: z.array(z.string()).optional(),
      toggleMilestones: z.array(z.record(z.string(), z.unknown())).optional(),
    })
    .passthrough(),
};

export const READ_ONLY_AI_TOOLS = new Set<string>([
  'get_canvas_state',
  'find_free_space',
  'list_smart_blocks',
  'audit_diagram_quality',
  'inspect_canvas_health',
  'measure_distance',
  'workspace_list_objects',
  'workspace_read_object',
]);

export interface ToolValidationResult {
  ok: boolean;
  data: Record<string, unknown>;
  error?: string;
  repairHint?: string;
}

const TOOL_REPAIR_EXAMPLES: Record<string, string> = {
  create_shape:
    'Przykład: {"type":"rectangle","text":"Nazwa","backgroundColor":"#eef2ff","strokeColor":"#4f46e5","placement":"viewport"}',
  create_smart_block:
    'Przykład: {"shapeId":"arch.relational_db","title":"Baza danych","subtitle":"PostgreSQL 16"}',
  create_sticky_notes:
    'Przykład: {"boardTitle":"Plan","layoutMode":"kanban","notes":[{"kind":"task","title":"Auth","body":"- [ ] JWT PKCE","priority":"P0"}]}',
  connect_elements:
    'Przykład: {"fromId":"n1","toId":"n2","label":"HTTPS","elbowed":true}',
  update_elements:
    'Przykład: {"updates":[{"id":"selected","backgroundColor":"#dcfce7","strokeColor":"#15803d","width":260}]}',
  set_element_frontend_code:
    'Przykład: {"elementId":"selected","title":"Custom Card","html":"<div class=\\"root\\">...</div>","css":".root{padding:12px}"}',
  figma_design_ops:
    'Dozwolone action: set_auto_layout | wrap_auto_layout | set_constraints | resize_frame_with_constraints | create_component | instantiate_component | sync_components | set_mask | apply_effects | set_prototype_link | inspect_dev_code',
  boolean_or_transform:
    'Dozwolone action: boolean_union | boolean_subtract | boolean_intersect | rotate | flip_horizontal | flip_vertical | set_crop_shape | toggle_reveal',
  draw_svg_illustration:
    'Przykład: {"svg":"<svg viewBox=\\"0 0 240 240\\">...</svg>","width":260,"height":260}',
  workspace_read_object:
    'Przykład: {"objectId":"wo_...","filePath":"src/App.tsx"} (najpierw użyj workspace_list_objects aby poznać objectId).',
  workspace_create_ide_file:
    'Przykład: {"filePath":"src/components/Card.tsx","content":"export function Card(){ return <div/>; }","language":"tsx"}',
  workspace_edit_note:
    'Przykład: {"objectId":"wo_...","mode":"patch","operations":[{"op":"append","type":"todo_list","content":"Lista"}]}',
  workspace_edit_database:
    'Przykład: {"objectId":"wo_...","addRecords":[{"Tytuł":"Nowy wpis","Status":"W trakcie"}]}',
};

export function validateToolCallArgs(
  toolName: string,
  rawArgs: unknown,
): ToolValidationResult {
  const schema = AI_TOOL_SCHEMAS[toolName];
  if (!schema) {
    return {
      ok: false,
      data: {},
      error: `Nieznane narzędzie AI: "${toolName}". Dostępnych narzędzi: ${Object.keys(AI_TOOL_SCHEMAS).length}.`,
      repairHint: 'Sprawdź nazwę narzędzia w definicji tools (np. create_shape, create_smart_block, update_elements, set_element_frontend_code).',
    };
  }
  const obj = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};
  const parsed = schema.safeParse(obj);
  if (!parsed.success) {
    const details = parsed.error.issues
      .slice(0, 4)
      .map((iss) => `${iss.path.join('.') || 'args'}: ${iss.message}`)
      .join('; ');
    const repairHint =
      TOOL_REPAIR_EXAMPLES[toolName] ??
      `Popraw wymagane pola zgodnie ze schematem narzędzia "${toolName}" i spróbuj ponownie w tej samej rozmowie.`;
    return {
      ok: false,
      data: obj as Record<string, unknown>,
      error: `Walidacja schematu narzędzia "${toolName}" nie powiodła się: ${details}`,
      repairHint,
    };
  }
  return {
    ok: true,
    data: parsed.data as Record<string, unknown>,
  };
}

export interface ToolPermissionCheck {
  allowed: boolean;
  lockedIds: string[];
  reason?: string;
}

function resolveRefOrId(
  token: string,
  elements: BaseElement[],
  refMap: Map<string, string>,
): string | null {
  const t = token.trim();
  if (!t) return null;
  if (refMap.has(t)) return refMap.get(t)!;
  if (elements.some((e) => !e.isDeleted && e.id === t)) return t;
  return null;
}

function collectTargetedElementIds(
  args: Record<string, unknown>,
  elements: BaseElement[],
  refMap: Map<string, string>,
  selectedIds: string[],
  lastCreatedIds: string[],
): string[] {
  const out = new Set<string>();
  const addToken = (tok: unknown) => {
    if (typeof tok !== 'string') return;
    if (tok === 'selected') {
      selectedIds.forEach((id) => out.add(id));
      return;
    }
    const r = resolveRefOrId(tok, elements, refMap);
    if (r) out.add(r);
  };

  addToken(args.id);
  addToken(args.targetId);
  addToken(args.elementId);
  addToken(args.frameId);
  addToken(args.targetFrameId);
  addToken(args.componentMasterId);

  if (Array.isArray(args.ids)) args.ids.forEach(addToken);
  if (Array.isArray(args.targetIds)) args.targetIds.forEach(addToken);
  if (Array.isArray(args.updates)) {
    for (const u of args.updates) {
      if (u && typeof u === 'object') {
        addToken((u as Record<string, unknown>).id);
      }
    }
  }

  // Box erase targets intersecting locked elements
  if (args.area && typeof args.area === 'object') {
    const a = args.area as { x?: number; y?: number; width?: number; height?: number };
    if (
      typeof a.x === 'number' &&
      typeof a.y === 'number' &&
      typeof a.width === 'number' &&
      typeof a.height === 'number'
    ) {
      const box = { x: a.x, y: a.y, width: a.width, height: a.height };
      for (const el of elements) {
        if (!el.isDeleted && boxesIntersect(getElementBounds(el), box)) {
          out.add(el.id);
        }
      }
    }
  }

  if (
    out.size === 0 &&
    args.ids === undefined &&
    args.targetIds === undefined &&
    args.targetId === undefined &&
    args.elementId === undefined &&
    args.id === undefined &&
    args.updates === undefined &&
    args.area === undefined &&
    args.typeFilter === undefined &&
    args.targetFrameId === undefined
  ) {
    selectedIds.forEach((id) => out.add(id));
    if (out.size === 0) lastCreatedIds.forEach((id) => out.add(id));
  }

  return Array.from(out);
}

/**
 * Central AI permission guard ensuring consistent lock respect across ALL mutating AI tools.
 */
export function checkAiToolPermission(
  toolName: string,
  args: Record<string, unknown>,
  elements: BaseElement[],
  refMap: Map<string, string>,
  selectedIds: string[],
  lastCreatedIds: string[],
  options?: { allowLocked?: boolean; allowedTools?: Set<string> },
): ToolPermissionCheck {
  if (options?.allowedTools && !options.allowedTools.has(toolName)) {
    return {
      allowed: false,
      lockedIds: [],
      reason: `Narzędzie "${toolName}" nie znajduje się w dozwolonym zakresie tej operacji AI.`,
    };
  }

  if (READ_ONLY_AI_TOOLS.has(toolName) || options?.allowLocked) {
    return { allowed: true, lockedIds: [] };
  }

  // Creation-only / viewport tools don't modify locked targets
  if (
    toolName === 'create_shape' ||
    toolName === 'draw_freehand_or_bezier' ||
    toolName === 'create_smart_block' ||
    toolName === 'insert_smart_template' ||
    toolName === 'create_sticky_notes' ||
    toolName === 'connect_elements' ||
    toolName === 'import_mermaid' ||
    toolName === 'import_chart' ||
    toolName === 'control_viewport' ||
    toolName === 'batch_create_diagram' ||
    toolName === 'create_smart_grid' ||
    toolName === 'connect_sequence_chain' ||
    toolName === 'duplicate_elements' ||
    toolName === 'draw_svg_illustration' ||
    toolName.startsWith('workspace_')
  ) {
    return { allowed: true, lockedIds: [] };
  }

  const targeted = collectTargetedElementIds(
    args,
    elements,
    refMap,
    selectedIds,
    lastCreatedIds,
  );
  const byId = new Map(elements.map((e) => [e.id, e]));
  const lockedIds = targeted.filter((id) => byId.get(id)?.locked);

  if (lockedIds.length === 0) {
    return { allowed: true, lockedIds: [] };
  }

  // Bulk layout / theme helpers naturally skip locked elements if there are unlocked targets too,
  // unless EVERY targeted element is locked!
  if (
    toolName === 'auto_layout_elements' ||
    toolName === 'apply_design_theme' ||
    toolName === 'fix_overlaps_and_routing' ||
    toolName === 'eraser_tool' ||
    toolName === 'update_elements'
  ) {
    const unlockedCount = targeted.filter((id) => {
      const el = byId.get(id);
      return el && !el.isDeleted && !el.locked;
    }).length;
    if (unlockedCount > 0) {
      return { allowed: true, lockedIds };
    }
  }

  return {
    allowed: false,
    lockedIds,
    reason: `Operacja AI "${toolName}" zablokowana: elementy są chronione (locked): ${lockedIds.join(', ')}.`,
  };
}
