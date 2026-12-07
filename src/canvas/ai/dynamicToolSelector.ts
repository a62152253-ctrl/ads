import { PUTER_CANVAS_TOOLS, type PuterToolDefinition } from './canvasTools';
import { WORKSPACE_AI_TOOLS } from './workspaceAiTools';

export type AdaptiveToolMode =
  | 'fast'
  | 'smart'
  | 'deep'
  | 'instant'
  | 'advanced'
  | 'autonomous';

export interface DynamicToolSelectionResult {
  tools: PuterToolDefinition[];
  selectedNames: string[];
  totalAvailable: number;
  mode: AdaptiveToolMode;
  reason: string;
}

const CORE_READ_TOOLS = ['get_canvas_state', 'find_free_space'];

const CLUSTER_RULES: Array<{
  cluster: string;
  patterns: RegExp;
  tools: string[];
}> = [
  {
    cluster: 'edit_style',
    patterns:
      /\b(zmie[nń]|przesu[nń]|powi[eę]ksz|zmniejsz|kolor|t[lł]o|obramowanie|tekst|napis|zablokuj|odblokuj|ukryj|przezroczyst|kursor|przybli[zż]|oddal|zoom|viewport|kamer|color|fill|stroke|move|resize|opacity|rename|text|update|paint|bucket)\b/i,
    tools: [
      'update_elements',
      'style_bucket_and_painter',
      'apply_design_theme',
      'arrange_elements',
      'align_elements_smart',
      'control_viewport',
    ],
  },
  {
    cluster: 'delete_cleanup',
    patterns: /\b(usu[nń]|wykasuj|wyczy[sś][cć]|gumk|delete|remove|erase|clear)\b/i,
    tools: ['delete_elements', 'eraser_tool', 'get_canvas_state'],
  },
  {
    cluster: 'shapes_notes',
    patterns:
      /\b(prostok[aą]t|ko[lł]o|elips|rom[bp]|gwiazd|tr[oó]jk[aą]t|wielok[aą]t|ramk|frame|notatk|karteczk|sticky|duplikuj|klonuj|siatk|grid|rect|circle|diamond|star|note|duplicate)\b/i,
    tools: [
      'create_shape',
      'create_sticky_notes',
      'convert_notes_to_diagram',
      'duplicate_elements',
      'group_into_frame',
      'create_smart_grid',
      'align_elements_smart',
      'update_elements',
    ],
  },
  {
    cluster: 'diagram_architecture',
    patterns:
      /\b(diagram|architektur|schemat|flowchart|przep[lł]yw|erd|baza|tabel|mikroserwis|api|chmur|cloud|k8s|kubernetes|sekwenc|uml|c4|szablon|template|po[lł][aą]cz|strza[lł]k|connect|layout|uk[lł]ad|uporz[aą]dkuj)\b/i,
    tools: [
      'list_smart_blocks',
      'create_smart_block',
      'insert_smart_template',
      'batch_create_diagram',
      'connect_elements',
      'connect_sequence_chain',
      'auto_layout_elements',
      'apply_design_theme',
      'group_into_frame',
      'create_smart_grid',
    ],
  },
  {
    cluster: 'import_chart_mermaid',
    patterns: /\b(mermaid|wykres|chart|csv|dane|s[lł]upkow|ko[lł]ow|liniow|bar|pie|line|gantt)\b/i,
    tools: ['import_mermaid', 'import_chart', 'auto_layout_elements'],
  },
  {
    cluster: 'illustration_vector',
    patterns:
      /\b(narysuj|ilustracj|szkic|kot|pies|dom|drzew|logo|ikona|svg|krzyw|bezier|p[eę]dzel|o[lł][oó]wek|no[zż]|rozetnij|boolean|union|subtract|morph|przekszta[lł][cć])\b/i,
    tools: [
      'draw_svg_illustration',
      'draw_freehand_or_bezier',
      'create_shape',
      'boolean_or_transform',
      'knife_split_element',
      'morph_element',
      'arrange_elements',
    ],
  },
  {
    cluster: 'frontend_figma',
    patterns:
      /\b(html|css|kod|code|widget|komponent|react|tailwind|ui|ux|przycisk|button|formularz|form|ekran|screen|widok|view|strona|page|modal|drawer|karta|panel|rejestracj|register|signup|logowan|login|checkout|koszyk|profil|ustawieni|settings|custom|od 0|od zera|dashboard|mockup|wireframe|figma|auto-?layout|constraints|mask|blend|gradient|shadow|prototyp)\b/i,
    tools: [
      'set_element_frontend_code',
      'figma_design_ops',
      'create_smart_block',
      'create_smart_grid',
      'create_shape',
      'update_elements',
      'connect_elements',
    ],
  },
  {
    cluster: 'audit_measure',
    patterns:
      /\b(sprawd[zź]|audyt|napraw|kolizj|nachodz|jako[sś][cć]|zdrowi|dystans|odleg[lł]o[sś][cć]|zmierz|measure|audit|inspect|overlap|routing)\b/i,
    tools: [
      'audit_diagram_quality',
      'fix_overlaps_and_routing',
      'inspect_canvas_health',
      'measure_distance',
      'auto_layout_elements',
    ],
  },
  {
    cluster: 'workspace_modules',
    patterns:
      /(plik|file|\bide\b|workspace|notatk[ęaiey]?|note|baz[aąeęy]\s+danych|database|tabela|keep|projekt|project|pod[łl][aą]cz|link|tsx|html|css)/i,
    tools: [
      'workspace_list_objects',
      'workspace_read_object',
      'workspace_create_ide_file',
      'workspace_edit_ide_file',
      'workspace_create_note',
      'workspace_edit_note',
      'workspace_create_database',
      'workspace_edit_database',
      'workspace_create_keep',
      'workspace_edit_keep',
      'workspace_create_project',
      'workspace_edit_project',
      'workspace_attach_link_to_canvas',
    ],
  },
];

export function selectRelevantCanvasTools(
  prompt: string,
  options?: {
    hasSelection?: boolean;
    elementCount?: number;
    selectedTypes?: string[];
    selectedHasFrontendCode?: boolean;
    mode?: AdaptiveToolMode;
    includeAll?: boolean;
    includeWorkspaceTools?: boolean;
    maxTools?: number;
  },
): DynamicToolSelectionResult {
  const allAvailableTools = options?.includeWorkspaceTools
    ? [...PUTER_CANVAS_TOOLS, ...WORKSPACE_AI_TOOLS]
    : [...PUTER_CANVAS_TOOLS];
  const rawMode = options?.mode ?? 'smart';
  const mode: 'fast' | 'smart' | 'deep' =
    rawMode === 'instant'
      ? 'fast'
      : rawMode === 'advanced' || rawMode === 'autonomous'
        ? 'deep'
        : rawMode;
  if (options?.includeAll || mode === 'deep') {
    return {
      tools: allAvailableTools,
      selectedNames: allAvailableTools.map((t) => t.function.name),
      totalAvailable: allAvailableTools.length,
      mode,
      reason: mode === 'deep'
        ? `Tryb Deep: pełny dostęp do wszystkich ${allAvailableTools.length} narzędzi.`
        : `Pełny zestaw ${allAvailableTools.length} narzędzi.`,
    };
  }

  const byName = new Map<string, PuterToolDefinition>(
    allAvailableTools.map((t) => [t.function.name, t]),
  );

  const selected = new Set<string>();
  const matchedClusters: string[] = [];

  // 1. Prioritize tools explicitly matched by the user's prompt clusters
  for (const rule of CLUSTER_RULES) {
    if (rule.patterns.test(prompt)) {
      matchedClusters.push(rule.cluster);
      for (const name of rule.tools) {
        if (byName.has(name)) {
          selected.add(name);
        }
      }
    }
  }

  // 2. Always include core read tools
  for (const coreTool of CORE_READ_TOOLS) {
    if (byName.has(coreTool)) selected.add(coreTool);
  }

  // Ensure AI ALWAYS has element editing access whenever the canvas already has elements or a selection
  if ((options?.elementCount ?? 0) > 0 || options?.hasSelection) {
    for (const editTool of [
      'update_elements',
      'delete_elements',
      'morph_element',
      'set_element_frontend_code',
      'style_bucket_and_painter',
      'arrange_elements',
    ]) {
      if (byName.has(editTool)) selected.add(editTool);
    }
  }

  // If user has a selection, inject additional selection-aware tools automatically
  if (options?.hasSelection) {
    if (options.selectedTypes?.includes('note')) {
      selected.add('convert_notes_to_diagram');
      selected.add('create_sticky_notes');
    }
    if (options.selectedTypes?.includes('frame') || (options.selectedTypes?.length ?? 0) >= 2) {
      selected.add('figma_design_ops');
      selected.add('align_elements_smart');
    }
  }

  // If no cluster matched, include balanced default creation + edit kit (~12 tools instead of 36)
  if (matchedClusters.length === 0) {
    for (const defName of [
      'create_shape',
      'create_smart_block',
      'create_sticky_notes',
      'connect_elements',
      'update_elements',
      'delete_elements',
      'batch_create_diagram',
      'auto_layout_elements',
      'apply_design_theme',
      'control_viewport',
    ]) {
      selected.add(defName);
    }
  }

  const maxTools = options?.maxTools ?? (mode === 'fast' ? 10 : 18);
  const orderedNames = Array.from(selected).slice(0, maxTools);
  const tools = orderedNames
    .map((n) => byName.get(n))
    .filter((t): t is PuterToolDefinition => Boolean(t));

  return {
    tools,
    selectedNames: orderedNames,
    totalAvailable: allAvailableTools.length,
    mode,
    reason:
      matchedClusters.length > 0
        ? `Dynamiczny dobór ${tools.length}/${allAvailableTools.length} narzędzi (${matchedClusters.join(', ')})`
        : `Dynamiczny zestaw startowy ${tools.length}/${allAvailableTools.length} narzędzi`,
  };
}
