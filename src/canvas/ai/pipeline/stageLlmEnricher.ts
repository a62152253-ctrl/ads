import type { ThemeMode } from '../../core/types';
import { unwrapStructuredJsonPayload } from '../jsonRepair';
import {
  extractJsonBlock,
  getAiProviderPreference,
  getModelCapabilityProfile,
  PromptResponseCache,
  repairAndParseJsonObject,
  runPuterAiChatDetailed,
  type PuterAiMessage,
} from '../puterAiClient';
import { validateAndSanitizeHtmlCss } from '../staging/ComponentAdapter';
import type {
  CanvasContextAnalysis,
  ComponentAdaptationSpec,
  ComponentSelectionCandidate,
  ExecutionPlan,
  ExecutionPlanNode,
  IntentAnalysisResult,
} from './types';

const planCache = new PromptResponseCache(32, 180_000);
const htmlCache = new PromptResponseCache(48, 180_000);

export interface LlmCritiquePatchResult {
  improvedPlanJson?: Record<string, unknown>;
  modelUsed?: string;
  cachedHit: boolean;
}

/**
 * Generates or critiques structural JSON plans via Puter LLM with caching, strict token budgets,
 * and automatic JSON syntax repair.
 */
export async function runLlmPlanGenerationWithSelfCritique(options: {
  intent: IntentAnalysisResult;
  context: CanvasContextAnalysis;
  topShapeDescriptions: string;
  historyTurns?: Array<{ role: 'user' | 'assistant'; text: string }>;
  modelId?: string;
  signal?: AbortSignal;
  disableOllamaRescue?: boolean;
  onStatus?: (detail: string) => void;
}): Promise<{
  parsedJson: Record<string, unknown> | null;
  rawText: string;
  modelUsed: string;
  critiqueApplied: boolean;
}> {
  const {
    intent,
    context,
    topShapeDescriptions,
    historyTurns = [],
    modelId = 'auto',
    signal,
    disableOllamaRescue,
    onStatus,
  } = options;

  const recentHistory = historyTurns
    .slice(-4)
    .map((t) => `${t.role === 'user' ? 'User' : 'AI'}: ${t.text.slice(0, 180)}`)
    .join('\n');

  const allowExistingMutation =
    context.activeCount > 0 && intent.editScope !== 'explain_only';
  const anchorHints = allowExistingMutation
    ? context.existingNodesSummary
        .filter((n) => n.type !== 'frame')
        .slice(0, 24)
        .map((n) => `{id:"${n.id}",type:"${n.type}",label:"${n.label}",sel:${n.selected}}`)
        .join(', ')
    : '';

  const cacheKey = planCache.makeKey(
    intent.rawPrompt,
    `${intent.diagramType}|${intent.editScope}|${context.watermark.revision}|${context.selectedIds.join(',')}`,
    modelId,
  );
  const cachedText = planCache.get(cacheKey);
  const parseLlmJson = (raw: string): Record<string, unknown> | null => {
    const extracted = extractJsonBlock(raw);
    const unwrapped = unwrapStructuredJsonPayload(extracted);
    if (unwrapped) return unwrapped;
    return unwrapStructuredJsonPayload(repairAndParseJsonObject(raw));
  };

  if (cachedText) {
    const parsedCached = parseLlmJson(cachedText);
    if (parsedCached && parsedCached.action !== 'chat') {
      return {
        parsedJson: parsedCached,
        rawText: cachedText,
        modelUsed: `${modelId} (cached)`,
        critiqueApplied: false,
      };
    }
  }

  const isIllustrationRequest =
    /\b(narysuj|rysuj|naszkicuj|zilustruj|ilustracj|kot|kota|kotka|pies|piesek|pieska|psiak|szczeniak|miś|misia|niedźwied|lisek|królik|zając|sowa|zwierz|samoch|autko|rakiet|dom|domek|zamek|drzew|kwiat|serce|twarz|postać|ludzik|avatar|logo|ikona|smok|ptak|ryba|słońce|księżyc|chmurk|tło|tlo|sceneri|krajobraz|niebo|traw|wiosk|gór|las|miasto|zachód|cień|cieni|cieniow|draw|sketch|illustrat|cat|kitty|dog|puppy|bear|fox|bunny|house|car|rocket|tree|flower|character|mascot|cartoon|background|scenery|landscape|sky|shadow|shading)\w*\b/i.test(
      intent.rawPrompt,
    ) &&
    !/\b(architektur|diagram|flowchart|erd|sequence|roadmap|wykres|chart|pipeline|kubernetes|postgres|motyw|theme|ciemny tryb)\b/i.test(
      intent.rawPrompt,
    );

  const evaluateSvgIllustrationDraft = (svgStr: string): string[] => {
    const reasons: string[] = [];
    const tags = svgStr.match(/<(?:path|ellipse|circle|rect|polygon|polyline|line)\b[^>]*>/gi) ?? [];
    if (tags.length < 12) {
      reasons.push(`too few geometric layers (${tags.length}/12 min) — include full silhouette, anatomy, shading, and highlights`);
    }
    let filledCount = 0;
    const colors = new Set<string>();
    for (const tag of tags) {
      const fillMatch = tag.match(/\bfill\s*=\s*["']([^"']+)["']/i) ?? tag.match(/fill\s*:\s*([^;}"']+)/i);
      const strokeMatch = tag.match(/\bstroke\s*=\s*["']([^"']+)["']/i) ?? tag.match(/stroke\s*:\s*([^;}"']+)/i);
      const f = fillMatch?.[1]?.trim().toLowerCase();
      const s = strokeMatch?.[1]?.trim().toLowerCase();
      if (f && f !== 'none' && f !== 'transparent') {
        filledCount += 1;
        colors.add(f);
      }
      if (s && s !== 'none' && s !== 'transparent') {
        colors.add(s);
      }
    }
    if (filledCount < 6) {
      reasons.push(
        `only ${filledCount} filled shapes (min 6 required) — ears, head, body, muzzle/belly patches, nose, paws, and eyes MUST use solid hex fills instead of hollow fill="none" outlines`,
      );
    }
    if (colors.size < 3) {
      reasons.push('use at least 3-5 harmonious hex colors (main coat, cream muzzle/belly/inner ear, dark outlines/pupils, white eye shine, nose/collar accent)');
    }
    return reasons;
  };

  const isCompactLocalModel =
    modelId.startsWith('ollama:') ||
    modelId.toLowerCase().includes('0.5b') ||
    modelId.toLowerCase().includes('0.6b') ||
    modelId.toLowerCase().includes('1b');

  const runPreferredModelChat = async (
    chatMsgs: PuterAiMessage[],
    requested: string,
  ) => {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (
      isIllustrationRequest &&
      getAiProviderPreference() === 'puter' &&
      (!requested || requested === 'auto')
    ) {
      try {
        return await runPuterAiChatDetailed(chatMsgs, 'claude-sonnet-4-6', {
          signal,
          disableOllamaRescue,
        });
      } catch (err) {
        if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) throw err;
      }
    }
    return runPuterAiChatDetailed(chatMsgs, requested, { signal, disableOllamaRescue });
  };

  const langName = intent.language === 'pl' ? 'Polish' : 'English';
  const richSceneBrief =
    context.semanticSceneSummary && context.semanticSceneSummary.trim()
      ? context.semanticSceneSummary.slice(0, isCompactLocalModel ? 1100 : 5500)
      : `Canvas nodes (${context.activeCount}): [${anchorHints || 'empty canvas'}]`;

  const fullSystemPrompt =
    `You are an autonomous AI Canvas Collaborator who actually THINKS and has FULL ACCESS to all 41 canvas tools plus deep scene understanding. Respond strictly in ${langName}.\n` +
    'Analyze the user message and canvas topology, then choose ONE action:\n' +
    '1) If greeting ("hi", "hej"), question about the canvas, unclear smalltalk, or user is NOT asking to draw/edit on the board -> return ONLY:\n' +
    `{"action":"chat","replyText":"<genuine, grounded, concise reply in ${langName}>"}\n` +
    '2) If user asks for a chart / wykres / bar/line/pie/donut/radar/funnel/area graph (e.g. "daj wykres", "wykres sprzedaży") -> return ONLY a SINGLE requested chart:\n' +
    `{"action":"chart","chartKind":"bar","title":"<chart title in ${langName}>","data":[{"label":"Kat 1","value":120},{"label":"Kat 2","value":185},{"label":"Kat 3","value":240},{"label":"Kat 4","value":310}],"replyText":"<natural confirmation in ${langName}>"}\n` +
    '3) If user asks for a technical/conceptual diagram, architecture, flowchart, ERD, sequence, mindmap, roadmap, UI wireframe, or notes -> return ONLY:\n' +
    `{"action":"diagram","title":"...","summary":"...","replyText":"<natural confirmation in ${langName}>","sections":[{"id":"s1","title":"...","nodeRefs":["n1"]}],"nodes":[{"ref":"n1","label":"...","subtitle":"...","shapeId":"...","sectionId":"s1","layerIndex":0,"requiresCustomHtml":false,"operation":"create"}],"edges":[{"fromRef":"n1","toRef":"n2","label":"...","dashed":false}]}\n` +
    '4) If user asks to draw ANY visual illustration, animal (cat/"kot", dog, bird), person, character, mascot, house, rocket, car, tree, icon, logo, OR to use specific canvas tools (draw_svg_illustration, polygon/star/arc/callout/custom heart|cloud|bolt|shield|hexagon|database|gear, pencil/pen/brush/marker/calligraphy/spray/freedraw/bezier, Kroki step, Spoiler tape, Cenzura redact, Embed URL, Pipeta/Malarz/Wiadro style_bucket_and_painter, Nożyczki knife_split_element, Gumka eraser_tool, Miarka measure_distance, boolean/rotate/flip/crop boolean_or_transform, control_viewport) -> return ONLY:\n' +
    `{"action":"tool_plan","title":"<short action title>","replyText":"<natural confirmation in ${langName}>","toolActions":[{"tool":"<tool_name>","args":{...}}]}\n` +
    'CRITICAL ILLUSTRATION RULES:\n' +
    '- NEVER turn an illustration request (like "narysuj kota" / "narysuj psa") into a diagram box, cloud shape, or a hollow wireframe face!\n' +
    '- For ANY drawing of an animal, character, scene, object, vehicle, or custom graphic, ALWAYS use `draw_svg_illustration` with a rich, layered, proportional `<svg viewBox="0 0 260 260">...</svg>` containing 12-26 overlapping filled shapes (`<ellipse>`, `<circle>`, `<polygon>`, `<path d="...">`, `<line>`) with warm colors, strokes, white eye highlights, limbs/ears/tails/shadows, and ZERO literal title words across the face!\n' +
    '- Proportions & anatomy guide inside `viewBox="0 0 260 260"` (for pets/dogs/cats/characters): draw back-to-front: (1) soft ground contact shadow `<ellipse cx="130" cy="226" rx="52" ry="11" fill="#0f172a" fill-opacity="0.18"/>` + curved tail (2) sitting oval body (`cx=130, cy=182, rx=46, ry=44`) + lighter cream belly/chest oval + cel-shaded under-chin shadow crescent (3) paws (`y=214..228`) (4) collar/bow (`y=142`) (5) TWO FILLED EARS attached directly to the upper head sides (6) head (`cx=130, cy=104, rx=50, ry=42`) (7) cream muzzle oval (8) eyes (`(110,94)` & `(150,94)`) + white sparkle dots (9) glossy dark nose (`(130,111)`) + smile + tongue.\n' +
    '- REAL SHADING & GRADIENTS (`cienowanie`) SUPPORTED NATIVELY BY RENDERER: ALWAYS define `<defs><linearGradient id="..." x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="..."/><stop offset="100%" stop-color="..."/></linearGradient><radialGradient id="..." cx="38%" cy="32%" r="68%">...</radialGradient><filter id="sh"><feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#0f172a" flood-opacity="0.22"/></filter></defs>` plus subtle translucent shadow crescents (`fill="#000000" fill-opacity="0.14"`) and warm specular highlights (`fill="#ffffff" fill-opacity="0.25"`) so characters, trees, clouds, and houses have true 3D depth instead of flat solid patches!\n' +
    '- BACKGROUND COMPOSITION (`tło` / `sceneria`): when user asks to add a background/landscape/park/village/room around existing elements on the canvas (see Canvas Scene Context), pass `"layerPlacement": "back"` and `"width": 720, "height": 460` with `viewBox="0 0 600 400"` (`draw_svg_illustration`). Place sky gradient at `y=0..255`, sun/glow + fluffy clouds + distant hills in upper 62%, lush rolling grass/ground gradient at `y=250..400`, soft shadow directly beneath foreground zone (`y≈345`), and frame buildings/trees symmetrically left (`x=30..200`) and right (`x=400..570`) so the existing foreground character stays unobstructed right in the center!\n' +
    'Available tools for tool_plan:\n' +
    '- draw_svg_illustration: {svg:"<svg viewBox=\\"0 0 260 260\\"><defs>...</defs>...</svg>", x?, y?, width?, height?, placement?, layerPlacement?:"front|back", roughness?:0}\n' +
    '- create_shape: {type:"rectangle|diamond|ellipse|triangle|polygon|star|arc|callout|custom|note|text|image|embeddable|step|tape|redact|frame", x?, y?, width?, height?, text?, customKind?:"heart|cloud|callout|bolt|shield|hexagon|database|gear", polygonSides?, starInnerRatio?, startAngle?, endAngle?, url?, redactMode?:"solid|blur|pixelate", revealed?, stepPreset?:"1|2|3|4|5|check|star|warning", targetId?, placement?:"viewport|right_of_scene|below_scene|right_of_selection|below_selection|inside_frame", rotationDeg?, strokeColor?, backgroundColor?, fillStyle?, ref?}\n' +
    '- draw_freehand_or_bezier: {type:"freedraw|pencil|pen|brush|marker|calligraphy|spray|bezier", points?:[{x,y}], annotateTargetId?, gestureKind?:"circle|underline|strike|bracket_right", strokeColor?, strokeWidth?, closed?, opacity?}\n' +
    '- style_bucket_and_painter: {mode:"fill|copy_style|sample_palette", copyStyleFromId?, ids?, targetId?, backgroundColor?, strokeColor?, fillStyle?, strokeWidth?, opacity?, fontSize?}\n' +
    '- knife_split_element: {targetId?, ids?, direction?:"horizontal|vertical|diagonal", x1?, y1?, x2?, y2?}\n' +
    '- eraser_tool: {ids?, targetId?, area?:{x,y,width,height}, typeFilter?}\n' +
    '- measure_distance: {fromId?, toId?, x1?, y1?, x2?, y2?, annotateOnCanvas?:true}\n' +
    '- boolean_or_transform: {action:"boolean_union|boolean_subtract|boolean_intersect|rotate|flip_horizontal|flip_vertical|set_crop_shape|toggle_reveal", ids?, targetId?, rotationDeg?, cropShape?, revealed?}\n' +
    '- figma_design_ops: {action:"set_auto_layout|wrap_auto_layout|set_constraints|resize_frame_with_constraints|create_component|instantiate_component|sync_components|detach_component|set_mask|set_prototype_link|apply_effects|inspect_dev_code", ids?, targetId?, frameId?, targetFrameId?, componentName?, direction?, gap?, paddingX?, paddingY?, cornerRadius?, blendMode?, gradientStartColor?, gradientEndColor?, shadowBlur?, isMask?}\n' +
    '- connect_elements, update_elements, delete_elements, morph_element, arrange_elements, auto_layout_elements, apply_design_theme, create_sticky_notes, import_mermaid, import_chart, set_element_frontend_code\n' +
    '- control_viewport: {activeTool?:"select|lasso|hand|zoom|rectangle|diamond|ellipse|triangle|polygon|star|arc|callout|custom|arrow|connector|line|bezier|pencil|pen|brush|marker|calligraphy|spray|freedraw|text|note|step|tape|redact|image|crop|frame|embeddable|eyedropper|painter|bucket|knife|eraser|measure|screenshot|laser", selectIds?, selectByFilter?:{type?,query?,frameId?,box?}, cameraAction?:"fit_all|fit_selection|pan_to|set_zoom", zoom?, x?, y?, theme?:"light|dark"}\n' +
    'Strict Rules:\n' +
    '- Create/execute ONLY what the user actually asked for. Never invent unrequested roadmaps or mock diagrams.\n' +
    '- CUSTOM CODE-EDIT RULE (IMPORTANT): Fixed Smart Blocks only cover ~50/555 presets. If a screen, form, modal, dashboard view or widget does NOT have an exact 1:1 Smart Block (for example "Register Screen" vs `ui.login_form` whose button says "Zaloguj się", or "Reset Password", "Checkout", "Settings", "Home Dashboard", custom forms), NEVER force the wrong `shapeId`! Instead set `"requiresCustomHtml": true`, `"domainKind": "ui_component"`, omit/clear `shapeId` (or supply `"customHtml"` + `"customCss"` inline) so Stage 05 enters Code Edit and builds the custom element from scratch (`od 0`) with its own exact labels, fields and buttons!\n' +
    '- When targeting existing canvas elements in tool_plan, prefer their exact element IDs (or exact labels) from the Canvas Scene Context below.\n' +
    (allowExistingMutation
      ? '- YOU HAVE FULL PERMISSION TO EDIT/STYLE/MOVE/RESIZE/REWRITE/DELETE EXISTING CANVAS ELEMENTS directly (do NOT say you lack edit permission and do NOT duplicate existing elements unless asked)! Use either `{"action":"tool_plan", "toolActions":[{"tool":"update_elements","args":{"updates":[{"id":"<EXACT_ID|selected|all>","backgroundColor":"...","strokeColor":"...","text":"...","x":...,"y":...,"width":260,"height":140,"html":"<optional Code Edit>","css":"...","smartProps":{"subtitle":"..."}}]}}]}` (or `set_element_frontend_code` / `morph_element` / `delete_elements` / `style_bucket_and_painter` / `arrange_elements`) OR in diagram mode emit `operation:"update"` with `existingElementId:"<EXACT_ID>"` + `updatePatch` (`backgroundColor`, `strokeColor`, `text`, `width`, `height`, `fontSize`, `dx`, `dy`), `smartProps`, optional `shapeId` morph, or `customHtml`+`customCss` (and untouched anchors with `operation:"preserve"`).\n'
      : '- In diagram mode for new diagrams: ALL nodes MUST have operation:"create" and OMIT existingElementId.\n') +
    `- Available Smart Block IDs (for diagrams only): ${topShapeDescriptions}`;

  const compactSystemPrompt =
    `You are a Canvas AI Collaborator. Respond in ${langName} with JSON ONLY using one action:\n` +
    `1) Chat: {"action":"chat","replyText":"..."}\n` +
    `2) Chart: {"action":"chart","chartKind":"bar|line|pie","title":"...","data":[{"label":"...","value":10}],"replyText":"..."}\n` +
    `3) Diagram: {"action":"diagram","title":"...","summary":"...","replyText":"...","sections":[{"id":"s1","title":"...","nodeRefs":["n1"]}],"nodes":[{"ref":"n1","label":"...","shapeId":"...","sectionId":"s1","layerIndex":0,"operation":"create"}],"edges":[{"fromRef":"n1","toRef":"n2","label":"..."}]}\n` +
    `4) Draw SVG/Shapes/Edit: {"action":"tool_plan","title":"...","replyText":"...","toolActions":[{"tool":"draw_svg_illustration|create_shape|update_elements|delete_elements|arrange_elements","args":{...}}]}\n` +
    (allowExistingMutation
      ? 'Edit existing elements directly via tool_plan update_elements(updates:[{id:"<EXACT_ID|all>",text,backgroundColor,strokeColor}]) or delete_elements(ids:[...]) or diagram operation:"update" with existingElementId.\n'
      : 'For new diagrams use operation:"create".\n') +
    `Shapes: ${topShapeDescriptions.slice(0, 650)}`;

  const msgs: PuterAiMessage[] = [
    {
      role: 'system',
      content: isCompactLocalModel ? compactSystemPrompt : fullSystemPrompt,
    },
    {
      role: 'user',
      content:
        `User message: ${intent.rawPrompt}\n` +
        `Detected hint: scope=${intent.editScope}, language=${langName}, direction=${intent.layoutPreference}\n` +
        (recentHistory ? `Recent conversation:\n${recentHistory}\n` : '') +
        `Canvas Deep Scene & Topology Context:\n${richSceneBrief}`,
    },
  ];

  onStatus?.(`Zapytanie do modelu (${getAiProviderPreference()} / ${modelId || 'auto'})...`);
  const firstStartedAt = Date.now();
  const firstRes = await runPreferredModelChat(msgs, modelId);
  const firstElapsedMs = Date.now() - firstStartedAt;
  if (signal?.aborted) {
    return { parsedJson: null, rawText: '', modelUsed: firstRes.modelUsed, critiqueApplied: false };
  }
  const isFreeRoutedModel =
    modelId.toLowerCase().includes(':free') ||
    modelId === 'openrouter/free' ||
    String(firstRes.modelUsed ?? '').toLowerCase().includes(':free');

  let rawOutput = firstRes.text;
  let parsed = parseLlmJson(rawOutput);
  let critiqueApplied = false;

  const isDiagramAction =
    parsed &&
    parsed.action !== 'chat' &&
    parsed.action !== 'chart' &&
    parsed.action !== 'tool_plan' &&
    Array.isArray(parsed.nodes) &&
    parsed.nodes.length >= 2;

  let illustrationCritiqueReasons: string[] = [];
  const isLazyIllustration = (() => {
    if (!isIllustrationRequest || !parsed) return false;
    if (parsed.action === 'diagram') {
      illustrationCritiqueReasons = ['Returned a diagram node/cloud instead of a multi-part SVG vector drawing.'];
      return true;
    }
    if (parsed.action === 'tool_plan') {
      const actions = Array.isArray(parsed.toolActions) ? parsed.toolActions : [];
      if (actions.length === 0) {
        illustrationCritiqueReasons = ['Empty toolActions list for illustration.'];
        return true;
      }
      const svgAction = actions.find((a) => a && typeof a === 'object' && (a as { tool?: unknown }).tool === 'draw_svg_illustration');
      if (svgAction) {
        const svgStr = String(((svgAction as { args?: { svg?: unknown } }).args?.svg) ?? '');
        illustrationCritiqueReasons = evaluateSvgIllustrationDraft(svgStr);
        return illustrationCritiqueReasons.length > 0;
      }
      if (actions.length < 8) {
        illustrationCritiqueReasons = [`Only ${actions.length} separate tool calls instead of a rich layered draw_svg_illustration.`];
        return true;
      }
      return false;
    }
    return false;
  })();

  // Upgrade lazy/cloud/potato-face illustration drafts automatically into cohesive rich SVG artwork (skip on compact local models or when first pass was already slow)
  if (isLazyIllustration && !signal?.aborted && !isCompactLocalModel && firstElapsedMs < 20_000) {
    try {
      const upgradeMsgs: PuterAiMessage[] = [
        {
          role: 'system',
          content:
            `Your previous draft failed visual illustration quality review! Fix ALL issues (${illustrationCritiqueReasons.join('; ')}) and respond ONLY with valid JSON in ${langName}:\n` +
            `{"action":"tool_plan","title":"...","replyText":"...","toolActions":[{"tool":"draw_svg_illustration","args":{"svg":"<svg viewBox=\\"0 0 260 260\\">...</svg>","width":260,"height":260,"roughness":0}}]}\n` +
            'REQUIREMENTS:\n' +
            '- At least 14 well-proportioned layered shapes (<ellipse>/<circle>/<polygon>/<path>/<line>) anchored cleanly inside 260x260.\n' +
            '- For animals/pets: include filled tail, filled sitting body + cream belly, front paws, collar, TWO FILLED ears attached onto the head, rounded head, cream muzzle oval, glossy nose, smile + tongue, eyes WITH white sparkle highlights — ZERO floating brows above head, ZERO hollow outline-only ears, ZERO text labels!',
        },
        {
          role: 'user',
          content:
            `User illustration request: ${intent.rawPrompt}\n` +
            `Visual defects found: ${illustrationCritiqueReasons.join(' | ')}\n` +
            `Draft to rebuild from scratch:\n${JSON.stringify(parsed)}`,
        },
      ];
      onStatus?.('Dopracowanie detali ilustracji SVG...');
      const upgRes = await runPreferredModelChat(upgradeMsgs, modelId === 'auto' ? 'auto' : firstRes.modelUsed || modelId);
      if (!signal?.aborted) {
        const upgParsed = parseLlmJson(upgRes.text);
        if (upgParsed && upgParsed.action === 'tool_plan' && Array.isArray(upgParsed.toolActions) && upgParsed.toolActions.length > 0) {
          parsed = upgParsed;
          rawOutput = upgRes.text;
          critiqueApplied = true;
        }
      }
    } catch {
      // keep initial parsed result if critique call fails
    }
  }

  // Second self-critique pass ONLY for complex/enterprise diagrams on reasoning-capable paid/fast models (avoid stalling on :free or slow endpoints)
  const profile = getModelCapabilityProfile(firstRes.modelUsed || modelId);
  if (
    isDiagramAction &&
    !signal?.aborted &&
    !isCompactLocalModel &&
    !isFreeRoutedModel &&
    firstElapsedMs < 12_000 &&
    (intent.complexity === 'enterprise' || intent.complexity === 'complex') &&
    profile.tier !== 'fast'
  ) {
    try {
      const critiqueMsgs: PuterAiMessage[] = [
        {
          role: 'system',
          content:
            'Review your own architecture JSON before canvas rendering. Fix disconnected nodes, vague labels, or awkward section groupings. Return ONLY improved valid JSON matching the identical schema.',
        },
        {
          role: 'user',
          content:
            `Original Request: ${intent.rawPrompt}\n` +
            `Draft JSON:\n${JSON.stringify(parsed)}`,
        },
      ];
      onStatus?.('Samokrytyka złożonego diagramu...');
      const critRes = await runPuterAiChatDetailed(critiqueMsgs, firstRes.modelUsed || modelId, {
        signal,
        disableOllamaRescue,
      });
      if (!signal?.aborted) {
        const critParsed = parseLlmJson(critRes.text);
        if (critParsed && Array.isArray(critParsed.nodes) && critParsed.nodes.length >= 2) {
          parsed = critParsed;
          rawOutput = critRes.text;
          critiqueApplied = true;
        }
      }
    } catch {
      // Keep first validated draft smoothly if critique times out
    }
  }

  if (parsed && parsed.action !== 'chat') {
    planCache.set(cacheKey, rawOutput);
  }

  return { parsedJson: parsed, rawText: rawOutput, modelUsed: firstRes.modelUsed, critiqueApplied };
}

/**
 * Online Stage 05 helper: synthesizes a bespoke, visually rich, strictly sanitized HTML+CSS micro-widget
 * via Puter LLM when the user explicitly requests HTML/CSS or interactive SaaS widgets.
 */
export async function synthesizeCustomHtmlWidgetViaLlm(options: {
  node: ExecutionPlanNode;
  selection: ComponentSelectionCandidate;
  theme: ThemeMode;
  language: 'pl' | 'en';
  modelId?: string;
  signal?: AbortSignal;
  disableOllamaRescue?: boolean;
}): Promise<ComponentAdaptationSpec | null> {
  const { node, selection, theme, language, modelId = 'auto', signal, disableOllamaRescue } = options;
  if (signal?.aborted) return null;

  const key = htmlCache.makeKey(`${node.label}|${node.subtitle ?? ''}|${node.domainKind}`, theme, modelId);
  const cached = htmlCache.get(key);

  let rawText = cached;
  if (!rawText) {
    try {
      const msgs: PuterAiMessage[] = [
        {
          role: 'system',
          content:
            'You are entering Code Edit mode to build a bespoke, high-contrast self-contained HTML+CSS component from scratch ("od 0") because preset catalog blocks do not fit this element. ' +
            'Make it look like a clean modern UI screen/widget/card matching the exact label, role, inputs, buttons, badges, or metrics requested (e.g. a Register form MUST have signup fields + "Utwórz konto"/"Register" CTA, NEVER a copied Login button). ' +
            'NO <script>, NO event handlers (onclick=), NO external URLs, NO @import. Start CSS with `* { box-sizing: border-box; margin: 0; padding: 0; }` and make `.root` fill `width: 100%; height: 100%;`. ' +
            'Pick clean responsive pixel dimensions (`width`: 240..520, `height`: 130..440). Return ONLY JSON: {"html":"<div class=\\"root\\">...</div>","css":"...","width":292,"height":300}.',
        },
        {
          role: 'user',
          content: `Component: ${node.label}\nSubtitle/Purpose: ${node.subtitle ?? 'Custom UI / interactive component'}\nDomain: ${node.domainKind}\nSuggested size: ${selection.defaultWidth}x${selection.defaultHeight}\nTheme polarity: ${theme}\nLanguage: ${language}`,
        },
      ];
      const res = await runPuterAiChatDetailed(msgs, modelId, { signal, disableOllamaRescue });
      rawText = res.text;
      if (rawText) htmlCache.set(key, rawText);
    } catch {
      return null;
    }
  }

  if (!rawText || signal?.aborted) return null;
  const parsed =
    (extractJsonBlock(rawText) as Record<string, unknown> | null) ??
    repairAndParseJsonObject(rawText);
  if (!parsed || typeof parsed.html !== 'string' || typeof parsed.css !== 'string') {
    return null;
  }

  const checked = validateAndSanitizeHtmlCss(parsed.html, parsed.css);
  if (!checked.valid) return null;

  return {
    nodeRef: node.ref,
    adaptationMode: 'html_css_widget',
    shapeId: selection.shapeId,
    propsPatch: selection.selectedProps,
    customHtml: checked.sanitizedHtml,
    customCss: checked.sanitizedCss,
    recommendedSize: {
      width: typeof parsed.width === 'number' ? Math.max(200, Math.min(640, parsed.width)) : Math.max(240, selection.defaultWidth || 284),
      height: typeof parsed.height === 'number' ? Math.max(110, Math.min(540, parsed.height)) : Math.max(140, selection.defaultHeight || 220),
    },
    sanitized: true,
    validated: true,
    validationIssues: checked.issues,
  };
}

/**
 * Computes an informative natural-language final response reflecting architectural choices,
 * offscreen visual score, Stage 12/15 repairs applied, and atomic commit guarantees.
 */
export function buildDetailedFinalReplyText(options: {
  intent: IntentAnalysisResult;
  plan: ExecutionPlan;
  nodeCount: number;
  edgeCount: number;
  visualScore: number;
  overallScore: number;
  passesCompleted: number;
  correctionNotesCount: number;
  appliedOptimizations: string[];
  themeName?: string;
}): string {
  const {
    intent,
    plan,
    nodeCount,
    edgeCount,
    visualScore,
    overallScore,
    passesCompleted,
    correctionNotesCount,
    appliedOptimizations,
    themeName,
  } = options;
  if (plan.customReplyText && plan.customReplyText.trim()) {
    return plan.customReplyText.trim();
  }
  const isPl = intent.language === 'pl';

  if (intent.editScope === 'organize_existing' || intent.editScope === 'retheme_existing') {
    return isPl
      ? `Gotowe! Zastosowano „${plan.title}” bezpośrednio na istniejących elementach bez tworzenia duplikatów (styl: ${themeName ?? 'domyślny'}, wynik ${overallScore}/100 · pojedynczy krok Cofnij).`
      : `Done! Applied "${plan.title}" cleanly on existing elements without duplicates (theme: ${themeName ?? 'default'}, score ${overallScore}/100 · single Undo step).`;
  }

  const repairsText =
    correctionNotesCount > 0 || passesCompleted > 1
      ? isPl
        ? ` · Etapy 09–15 wykonały ${Math.max(correctionNotesCount, appliedOptimizations.length)} automatycznych szlifów układu/kolizji`
        : ` · Stages 09–15 applied ${Math.max(correctionNotesCount, appliedOptimizations.length)} layout & polish passes`
      : '';

  return isPl
    ? `Gotowe! Zbudowałem kompozycję „${plan.title}” (${nodeCount} el., ${edgeCount} połączeń${themeName ? `, motyw ${themeName}` : ''}) na izolowanej tablicy roboczej.${repairsText} Dostarczono atomowo jednym krokiem Cofnij (ocena wizualna ${visualScore}/100, wynik końcowy ${overallScore}/100).`
    : `Done! Crafted "${plan.title}" (${nodeCount} nodes, ${edgeCount} connectors${themeName ? `, ${themeName} theme` : ''}) on the isolated staging canvas.${repairsText} Committed atomically as one Undo step (visual ${visualScore}/100, overall ${overallScore}/100).`;
}
