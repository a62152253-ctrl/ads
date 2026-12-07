import type { BaseElement, ThemeMode } from '../../core/types';
import {
  escapeHtml,
  FRONTEND_HTML_WIDGETS,
  generateElementFrontendCode,
  sanitizeFrontendCss,
  sanitizeFrontendHtml,
} from '../../smart/codeBridge';
import {
  getAllSmartManifests,
  getSmartShapeManifest,
  SMART_TEMPLATES,
} from '../../smart/coreRegistry';
import type { ShapeManifest } from '../../smart/types';
import { synthesizeRichCustomComponent } from '../customComponentStudio';
import type {
  ComponentAdaptationSpec,
  ComponentSelectionCandidate,
  ExecutionPlanNode,
} from '../pipeline/types';

export interface HtmlCssValidationResult {
  valid: boolean;
  sanitizedHtml: string;
  sanitizedCss: string;
  issues: string[];
}

/**
 * Validates and strictly sanitizes generated HTML & CSS before inserting into staging or visible canvas.
 * Never executes arbitrary JavaScript or loads external stylesheets/scripts.
 */
export function validateAndSanitizeHtmlCss(
  rawHtml: string,
  rawCss: string,
): HtmlCssValidationResult {
  const issues: string[] = [];

  if (/<\s*script\b/i.test(rawHtml)) {
    issues.push('Stripped disallowed <script> tag from custom component HTML.');
  }
  if (/<\s*(iframe|object|embed|applet|base|meta|link)\b/i.test(rawHtml)) {
    issues.push('Stripped disallowed external/active tag from custom component HTML.');
  }
  if (/\son[a-z]+\s*=/i.test(rawHtml)) {
    issues.push('Stripped inline event handler attribute from custom component HTML.');
  }
  if (/(?:javascript|vbscript):/i.test(rawHtml)) {
    issues.push('Stripped unsafe script URI from custom component HTML.');
  }
  if (/@import\b/i.test(rawCss) || /expression\s*\(/i.test(rawCss) || /javascript\s*:/i.test(rawCss)) {
    issues.push('Stripped unsafe directive from custom component CSS.');
  }

  const sanitizedHtml = sanitizeFrontendHtml(rawHtml).trim();
  const sanitizedCss = sanitizeFrontendCss(rawCss).trim();

  if (!sanitizedHtml) {
    issues.push('Custom HTML body cannot be empty after sanitization.');
  }

  const openBraces = (sanitizedCss.match(/\{/g) ?? []).length;
  const closeBraces = (sanitizedCss.match(/\}/g) ?? []).length;
  if (openBraces !== closeBraces) {
    issues.push(`Unbalanced CSS braces (${openBraces} open vs ${closeBraces} close).`);
  }

  return {
    valid: Boolean(sanitizedHtml) && openBraces === closeBraces,
    sanitizedHtml,
    sanitizedCss,
    issues,
  };
}

function tokenizeText(raw: string): string[] {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length >= 2);
}

const DOMAIN_KEYWORD_SYNONYMS: Record<string, string[]> = {
  // Edge / Networking / API (+ Polish synonyms)
  gateway: ['arch.api_gateway', 'ai.llm_router', 'arch.reverse_proxy', 'arch.bff_layer'],
  bramka: ['arch.api_gateway', 'arch.reverse_proxy'],
  bramki: ['arch.api_gateway'],
  bff: ['arch.bff_layer', 'web.bff_trpc', 'arch.api_gateway'],
  api: ['arch.api_gateway', 'arch.microservice', 'c4.api_container', 'arch.openapi_spec'],
  graphql: ['arch.bff_layer', 'arch.api_gateway', 'c4.api_container'],
  grpc: ['net.grpc_load_shed', 'arch.microservice'],
  cdn: ['arch.cdn', 'cloud.cdn_media'],
  dns: ['cloud.dns_route53', 'net.dnssec_resolver'],
  lb: ['arch.load_balancer', 'net.haproxy_l4', 'ops.blue_green_lb'],
  balancer: ['arch.load_balancer', 'net.haproxy_l4'],
  proxy: ['arch.reverse_proxy', 'net.envoy_ratelimit'],
  websocket: ['arch.websocket', 'ai.voice_realtime'],
  czat: ['arch.websocket', 'ui.ai_chat'],
  chat: ['arch.websocket', 'ui.ai_chat'],
  aplikacja: ['ui.browser_frame', 'ui.mobile_frame'],
  mobilna: ['ui.mobile_frame'],
  kalendarz: ['ui.kpi_card', 'arch.microservice'],
  matching: ['ai.reranker', 'ai.bm25_hybrid', 'arch.microservice'],
  dopasowujacy: ['ai.reranker', 'arch.microservice'],
  webhook: ['arch.webhook_dispatcher', 'auto.webhook_retry_dlq', 'sec.webhook_hmac'],

  // Security / Identity / Compliance
  auth: ['sec.oauth_pkce', 'arch.idp', 'sec.zero_trust_idp', 'sec.webauthn_passkey'],
  oauth: ['sec.oauth_pkce', 'arch.idp'],
  oidc: ['sec.oauth_pkce', 'sec.zero_trust_idp'],
  passkey: ['sec.webauthn_passkey', 'sec.oauth_pkce'],
  jwt: ['sec.jwt_structure', 'sec.oauth_pkce'],
  login: ['ui.login_form', 'sec.oauth_pkce', 'arch.idp'],
  firewall: ['sec.firewall', 'sec.ddos_shield'],
  waf: ['sec.firewall', 'sec.ddos_shield'],
  ddos: ['sec.ddos_shield', 'net.bgp_anycast'],
  secret: ['arch.secrets_manager', 'sec.secrets_rotation', 'sec.kms_envelope'],
  vault: ['arch.secrets_manager', 'net.vault_dynamic_sql', 'sec.kms_envelope'],
  kms: ['arch.kms', 'sec.kms_envelope'],
  rbac: ['sec.opa_policy', 'sec.tenant_rls'],
  policy: ['sec.opa_policy', 'sec.csp_sandbox'],
  siem: ['sec.siem_correlator', 'sec.audit_trail'],
  audit: ['sec.audit_trail', 'auto.audit_exporter'],
  dlp: ['sec.dlp_redactor', 'de.pii_masking_view'],
  mtls: ['sec.mtls_mesh', 'arch.service_mesh'],
  vpn: ['sec.vpn', 'net.wireguard_mesh'],
  gdpr: ['sec.gdpr_erasure', 'de.pii_masking_view'],
  rodo: ['sec.gdpr_erasure', 'de.pii_masking_view'],

  // Storage / Databases / ERD / Data Lakehouse (+ Polish synonyms)
  db: ['arch.relational_db', 'arch.read_replica', 'cloud.aws_dynamodb'],
  baza: ['arch.relational_db', 'arch.read_replica'],
  baze: ['arch.relational_db', 'arch.read_replica'],
  bazy: ['arch.relational_db', 'arch.read_replica'],
  danych: ['arch.relational_db', 'arch.object_storage'],
  magazyn: ['arch.object_storage', 'arch.relational_db'],
  pliki: ['arch.object_storage', 'net.nfs_efs_shared'],
  kolejka: ['arch.broker', 'arch.event_bus'],
  kolejki: ['arch.broker', 'arch.event_bus'],
  postgres: ['arch.relational_db', 'arch.read_replica'],
  postgresql: ['arch.relational_db', 'arch.read_replica'],
  database: ['arch.relational_db', 'arch.read_replica', 'cloud.gcp_bigquery'],
  sql: ['arch.relational_db', 'net.vault_dynamic_sql'],
  redis: ['arch.cache', 'arch.rate_limit_redis'],
  cache: ['arch.cache', 'arch.edge_cache_kv', 'ai.context_cache'],
  search: ['arch.search_engine', 'ai.bm25_hybrid'],
  s3: ['arch.object_storage', 'net.minio_s3_onprem'],
  storage: ['arch.object_storage', 'net.nfs_efs_shared'],
  bigquery: ['cloud.gcp_bigquery', 'de.duckdb_olap'],
  clickhouse: ['data.clickhouse_olap', 'de.duckdb_olap'],
  duckdb: ['de.duckdb_olap', 'de.motherduck_cloud'],
  iceberg: ['de.iceberg_table', 'data.gold_mart'],
  airflow: ['data.airflow_dag', 'cloud.temporal_engine'],
  dbt: ['data.dbt_model', 'de.semantic_metrics'],
  spark: ['data.spark_job', 'de.apache_flink'],
  flink: ['de.apache_flink', 'data.spark_job'],
  bronze: ['data.bronze_layer', 'de.airbyte_elt'],
  silver: ['data.silver_layer', 'data.dbt_model'],
  gold: ['data.gold_mart', 'de.semantic_metrics'],
  cdc: ['data.cdc_debezium', 'auto.outbox_relayer'],
  debezium: ['data.cdc_debezium'],
  lineage: ['de.openlineage_catalog', 'data.schema_registry'],

  // Messaging / Async / Compute / Containers
  queue: ['arch.broker', 'cloud.aws_sqs', 'cloud.azure_servicebus'],
  kafka: ['arch.event_bus', 'de.redpanda_bus', 'arch.broker'],
  rabbitmq: ['arch.broker', 'cloud.gcp_pubsub'],
  event: ['arch.event_bus', 'uml.domain_event', 'auto.outbox_relayer'],
  dlq: ['arch.dead_letter_queue', 'auto.webhook_retry_dlq'],
  worker: ['arch.worker', 'arch.serverless_fn', 'web.wasm_worker'],
  microservice: ['arch.microservice', 'c4.api_container'],
  service: ['arch.microservice', 'c4.api_container'],
  k8s: ['arch.k8s_pod', 'cloud.azure_aks'],
  kubernetes: ['arch.k8s_pod', 'cloud.azure_aks'],
  docker: ['arch.container_registry', 'arch.k8s_pod'],
  terraform: ['arch.terraform', 'cloud.terraform_stack'],
  argocd: ['cloud.argocd_sync', 'flow.pipeline_cicd'],
  cicd: ['flow.pipeline_cicd', 'auto.schema_diff_ci'],
  pipeline: ['flow.pipeline_cicd', 'data.airflow_dag'],
  lambda: ['cloud.aws_lambda', 'arch.serverless_fn', 'cloud.gcp_cloudrun'],
  serverless: ['arch.serverless_fn', 'cloud.cloudflare_worker', 'cloud.aws_lambda'],
  temporal: ['cloud.temporal_engine', 'auto.saga_coordinator'],
  saga: ['auto.saga_coordinator', 'cloud.temporal_engine'],

  // AI / LLM / RAG / MCP
  vector: ['ai.bm25_hybrid', 'ai.batch_embeddings', 'ai.reranker'],
  rag: ['ai.bm25_hybrid', 'ai.reranker', 'ai.chunk_splitter'],
  llm: ['ai.orchestrator', 'ai.reflection_critic', 'ai.structured_json'],
  mcp: ['ai.mcp_resource_fs', 'ai.tool_sandbox'],
  agent: ['ai.agent_handoff', 'ai.orchestrator', 'ai.reflection_critic'],
  guardrails: ['ai.guardrails', 'ai.human_hitl_gate'],
  eval: ['ai.eval_harness', 'ai.batch_eval_ci', 'prod.ai_eval_score'],
  ocr: ['ai.ocr_parser', 'ai.multimodal_vision'],
  feature: ['ai.feature_store', 'de.feature_monitor'],

  // Observability / Ops / Resilience
  monitoring: ['arch.monitoring', 'cloud.prometheus_metrics', 'cloud.loki_logs'],
  metrics: ['cloud.prometheus_metrics', 'ui.kpi_card', 'ops.status_page'],
  prometheus: ['cloud.prometheus_metrics', 'arch.monitoring'],
  grafana: ['arch.monitoring', 'ops.status_page', 'de.superset_bi'],
  otel: ['cloud.loki_logs', 'ai.langsmith_trace', 'arch.monitoring'],
  telemetry: ['arch.monitoring', 'cloud.loki_logs'],
  alert: ['ops.error_tracker', 'ops.cost_anomaly', 'flow.error'],
  retry: ['flow.retry_backoff', 'auto.webhook_retry_dlq'],
  circuit: ['auto.circuit_breaker', 'flow.circuit_breaker'],
  runbook: ['sec.incident_runbook', 'ops.runbook_wiki'],
  canary: ['sec.canary_gate', 'ops.blue_green_lb'],

  // Fintech / Commerce / Billing
  payment: ['arch.payment_gateway', 'biz.stripe_connect', 'bank.psd2_pisp'],
  stripe: ['biz.stripe_connect', 'arch.payment_gateway'],
  billing: ['ui.billing_invoice', 'auto.pdf_invoice_worker'],
  invoice: ['ui.billing_invoice', 'auto.pdf_invoice_worker'],
  ledger: ['bank.core_cbs', 'prop.lease_ledger'],
  kyc: ['leg.kyb_beneficial', 'bank.credit_scoring'],
  bank: ['bank.core_cbs', 'bank.sepa_clearing', 'bank.swift_gpi'],
  sepa: ['bank.sepa_clearing', 'bank.iban_virtual'],

  // Bio / Quantum / Robotics / UI
  genomic: ['bio.fastq_ingest', 'bio.bwa_aligner', 'bio.variant_caller'],
  crispr: ['bio.variant_caller', 'bio.vcf_annotation', 'bio.gxp_validation'],
  clinical: ['bio.clinical_report', 'bio.lims_sample_track', 'bio.consent_irb'],
  robot: ['rob.ros2_dds', 'rob.lidar_slam', 'rob.fleet_scheduler'],
  ros2: ['rob.ros2_dds', 'rob.trajectory_planner'],
  lidar: ['rob.lidar_slam', 'rob.vision_yolo'],
  drone: ['rob.drone_mavlink', 'rob.imu_kalman', 'rob.battery_bms'],
  dashboard: ['ui.saas_layout', 'ui.kpi_card', 'ui.line_chart'],
  kpi: ['ui.kpi_card', 'strat.north_star', 'biz.qbr_executive_tile'],
  chart: ['ui.line_chart', 'de.superset_bi'],
  table: ['ui.data_table', 'erd.users'],
  kanban: ['ui.kanban'],
  pricing: ['ui.pricing_table', 'biz.contract_tier_matrix'],
  comparison: ['biz.contract_tier_matrix', 'ui.feature_comparison', 'strat.decision_adr_pro'],
  roadmap: ['strat.roadmap_q_lane', 'prod.release_milestone'],
  settings: ['ui.settings_panel'],
  mobile: ['ui.mobile_frame'],
  browser: ['ui.browser_frame', 'c4.web_app'],
  web: ['c4.web_app', 'web.nextjs_ssr', 'ui.browser_frame'],
  client: ['c4.person', 'c4.web_app'],
  user: ['c4.person', 'erd.users'],
  decision: ['flow.decision'],
  start: ['flow.start'],
  end: ['flow.end'],
  error: ['flow.error'],
  note: ['ann.sticky_note', 'ann.callout'],
  sticky: ['ann.sticky_note'],
  summary: ['ann.sticky_note', 'ann.adr_card'],
  notification: ['arch.notification', 'ui.notification_feed', 'biz.sendgrid_transactional'],
};

function synthesizeDefaultColumnsForTable(label: string): string {
  const low = label.toLowerCase();
  if (/user|account|member|profile/.test(low)) {
    return 'id UUID PK\nemail VARCHAR(255) UQ\nrole VARCHAR(32)\npassword_hash TEXT\ncreated_at TIMESTAMPTZ';
  }
  if (/order|invoice|payment|transaction|ledger/.test(low)) {
    return 'id UUID PK\norg_id UUID FK\namount_cents BIGINT\ncurrency CHAR(3)\nstatus VARCHAR(24)\ncreated_at TIMESTAMPTZ';
  }
  if (/org|tenant|team|workspace/.test(low)) {
    return 'id UUID PK\nname VARCHAR(120)\nslug VARCHAR(64) UQ\nplan_tier VARCHAR(24)\ncreated_at TIMESTAMPTZ';
  }
  if (/audit|log|event|outbox/.test(low)) {
    return 'id BIGINT PK\nactor_id UUID FK\naction VARCHAR(64)\npayload JSONB\noccurred_at TIMESTAMPTZ';
  }
  if (/subscription|billing|plan/.test(low)) {
    return 'id UUID PK\norg_id UUID FK\nstripe_sub_id VARCHAR\nstatus VARCHAR(24)\nrenews_at TIMESTAMPTZ';
  }
  return 'id UUID PK\ntenant_id UUID FK\nname VARCHAR(120)\nstatus VARCHAR(32)\nupdated_at TIMESTAMPTZ';
}

function buildDomainEnrichedProps(
  node: ExecutionPlanNode,
  manifest: ShapeManifest,
): Record<string, unknown> {
  const defaultProps: Record<string, unknown> = { ...(manifest.defaultProps ?? {}) };
  for (const f of manifest.propsSchema) {
    if (defaultProps[f.key] === undefined) {
      defaultProps[f.key] = f.defaultValue;
    }
  }

  const merged: Record<string, unknown> = {
    ...defaultProps,
    ...(node.propsHint ?? {}),
    title: node.label,
    ...(node.subtitle ? { subtitle: node.subtitle } : {}),
  };

  // Enrich ERD tables dynamically when columnsText isn't already customized
  if (manifest.category === 'erd' && !merged.columnsText) {
    merged.columnsText = synthesizeDefaultColumnsForTable(node.label);
  }

  // Enrich protocol / badge / status cleanly from role when propsSchema supports them
  const propKeys = new Set(manifest.propsSchema.map((f) => f.key));
  if (propKeys.has('protocol') && !merged.protocol) {
    const l = node.label.toLowerCase();
    merged.protocol = /grpc/.test(l)
      ? 'gRPC / HTTP2'
      : /kafka|event|queue|pubsub/.test(l)
        ? 'Event Stream'
        : /redis|cache/.test(l)
          ? 'RESP3 :6379'
          : /sql|postgres/.test(l)
            ? 'TLS / SQL :5432'
            : 'HTTPS / JSON';
  }
  if (propKeys.has('status') && !merged.status) {
    merged.status = 'healthy';
  }

  return merged;
}

export function searchSmartCatalogForNode(
  node: ExecutionPlanNode,
  catalog: ShapeManifest[] = getAllSmartManifests(),
): { manifest: ShapeManifest | null; score: number; reason: string } {
  if (node.preferredShapeId) {
    const exact = getSmartShapeManifest(node.preferredShapeId);
    if (exact) {
      return {
        manifest: exact,
        score: 1.0,
        reason: `Bezpośrednie dopasowanie Smart Block "${exact.id}".`,
      };
    }
  }

  const tokens = tokenizeText(`${node.label} ${node.role} ${node.domainKind} ${node.subtitle ?? ''}`);
  const boostedIds = new Set<string>();
  for (const t of tokens) {
    for (const [kw, ids] of Object.entries(DOMAIN_KEYWORD_SYNONYMS)) {
      if (t === kw || t.includes(kw) || (t.length >= 4 && kw.includes(t))) {
        for (const id of ids) {
          if (getSmartShapeManifest(id)) boostedIds.add(id);
        }
      }
    }
  }

  let best: ShapeManifest | null = null;
  let bestScore = 0;

  for (const m of catalog) {
    let score = 0;
    const idLow = m.id.toLowerCase();
    const titleLow = m.title.toLowerCase();
    const hay = `${idLow} ${titleLow} ${m.description} ${m.tags.join(' ')}`.toLowerCase();

    if (boostedIds.has(m.id)) score += 0.62;
    for (const t of tokens) {
      if (idLow.includes(t)) score += 0.32;
      if (m.tags.some((tag) => tag.toLowerCase().includes(t))) score += 0.26;
      if (titleLow.includes(t)) score += 0.22;
      if (hay.includes(t)) score += 0.1;
    }
    if (m.category === 'erd' && (node.domainKind === 'erd_table' || node.domainKind === 'erd')) score += 0.4;
    if (m.category === 'ui_saas' && (node.domainKind === 'ui_component' || node.domainKind === 'ui')) score += 0.35;
    if (m.category === 'flow' && (node.domainKind === 'flow_step' || node.domainKind === 'flow')) score += 0.35;
    if (m.category === 'security_devops' && (node.domainKind === 'security' || node.domainKind === 'sec')) score += 0.35;

    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }

  if (best && bestScore >= 0.25) {
    return {
      manifest: best,
      score: Math.min(0.99, Number(bestScore.toFixed(2))),
      reason: `Dopasowano z pełnego katalogu (${catalog.length} bloków -> ${best.id}, wynik=${bestScore.toFixed(2)}).`,
    };
  }

  return {
    manifest: null,
    score: 0.28,
    reason: 'Brak ścisłego odpowiednika Smart — użycie czystego kształtu wektorowego.',
  };
}

function detectCatalogSemanticMismatch(
  node: ExecutionPlanNode,
  manifest: ShapeManifest,
  matchScore: number,
): { mismatched: boolean; reason?: string; stripShapeId?: boolean; recSize?: { width: number; height: number } } {
  if (manifest.isCustomAi) {
    return { mismatched: false };
  }

  const hay = `${node.label} ${node.subtitle ?? ''} ${node.role} ${node.domainKind}`.toLowerCase();
  const isRegisterOrOtherAuth =
    /\b(register|sign[\s_-]?up|rejestracj|utworz konto|utwórz konto|zaloz konto|załóż konto|create account|reset|forgot|odzyskaj|otp|2fa|mfa|verify|weryfikac|onboarding|profile|profil|settings|ustawien|checkout|payment|platnos|płatnoś|koszyk|cart)\b/i.test(
      hay,
    );
  const isExplicitLogin = /\b(login|logowanie|sign[\s_-]?in|zaloguj)\b/i.test(hay);

  if (manifest.id === 'ui.login_form' && isRegisterOrOtherAuth && !isExplicitLogin) {
    return {
      mismatched: true,
      stripShapeId: true,
      reason:
        'Blok ui.login_form ma stały przycisk „Zaloguj się” i nie pasuje semantycznie — generuję własny komponent od 0 w Code Edit.',
      recSize: { width: 284, height: 304 },
    };
  }

  if (
    (manifest.id === 'ui.browser_frame' || manifest.id === 'ui.mobile_frame') &&
    /\b(home[\s_-]?screen|dashboard|screen|ekran|widok|overview|analytics|panel|admin|feed|inbox|chat|shop|store|pricing|settings|profile)\b/i.test(
      node.label,
    )
  ) {
    return {
      mismatched: true,
      stripShapeId: true,
      reason:
        'Ekran wymaga dedykowanej treści UI zamiast pustej ramki — generuję własny ekran w Code Edit.',
      recSize:
        manifest.id === 'ui.mobile_frame'
          ? { width: 264, height: 340 }
          : { width: 344, height: 244 },
    };
  }

  const labelLooksLikeUiScreenOrForm =
    node.domainKind === 'ui_component' ||
    node.domainKind === 'dashboard_widget' ||
    /\b(screen|ekran|widok|form|formularz|modal|drawer|wizard|checkout|cart|koszyk|settings|ustawienia|profile|profil|calendar|kalendarz|kanban|rejestracj|signup|onboarding|invoice|widget)\b/i.test(
      node.label,
    );

  if (labelLooksLikeUiScreenOrForm && manifest.category === 'ui_saas') {
    const manifestTokens = tokenizeText(`${manifest.id} ${manifest.title}`);
    const nodeTokens = tokenizeText(node.label);
    const strongLabelMatch = nodeTokens.some(
      (nt) => nt.length >= 4 && manifestTokens.some((mt) => mt === nt || (mt.length >= 5 && (mt.includes(nt) || nt.includes(mt)))),
    );
    if (!strongLabelMatch || matchScore < 0.72) {
      return {
        mismatched: true,
        stripShapeId: true,
        reason: `Statyczny blok "${manifest.title}" nie pokrywa dokładnie "${node.label}" — przejście do Code Edit od 0.`,
        recSize: { width: 296, height: 248 },
      };
    }
  }

  return { mismatched: false };
}

export function selectComponentForPlanNode(
  node: ExecutionPlanNode,
  preferHtmlWidgets: boolean,
  catalog: ShapeManifest[] = getAllSmartManifests(),
): ComponentSelectionCandidate {
  if (node.fallbackElementType === 'note' || node.domainKind === 'sticky_note') {
    return {
      nodeRef: node.ref,
      matchStrategy: 'sticky_note',
      elementType: 'note',
      compatibilityScore: 0.96,
      reason: 'Natywna karteczka samoprzylepna w pełni pokrywa wymagania notatki.',
      missingCapabilities: [],
      defaultWidth: 232,
      defaultHeight: 168,
      selectedProps: {
        title: node.label,
        subtitle: node.subtitle ?? '',
      },
    };
  }

  const catalogMatch = searchSmartCatalogForNode(node, catalog);
  const mismatch = catalogMatch.manifest
    ? detectCatalogSemanticMismatch(node, catalogMatch.manifest, catalogMatch.score)
    : { mismatched: false };

  const hay = `${node.label} ${node.subtitle ?? ''}`.toLowerCase();
  const isCustomUiWithoutMatch =
    !catalogMatch.manifest &&
    (node.domainKind === 'ui_component' ||
      node.domainKind === 'ui' ||
      node.domainKind === 'dashboard_widget' ||
      /\b(screen|ekran|form|formularz|modal|widget|panel|dashboard|card|rejestracj|signup|checkout|profile|settings)\b/i.test(
        hay,
      ));

  const needsCustomWidget = Boolean(
    node.requiresCustomHtml ||
      node.customHtml ||
      mismatch.mismatched ||
      isCustomUiWithoutMatch ||
      node.domainKind === 'chart' ||
      node.role === 'chart' ||
      (preferHtmlWidgets &&
        (node.domainKind === 'ui_component' ||
          node.domainKind === 'dashboard_widget' ||
          node.domainKind === 'ui' ||
          node.domainKind === 'api_endpoint')),
  );

  if (catalogMatch.manifest && !mismatch.stripShapeId) {
    const m = catalogMatch.manifest;
    const enrichedProps = buildDomainEnrichedProps(node, m);

    return {
      nodeRef: node.ref,
      matchStrategy: needsCustomWidget ? 'adapted_html' : 'smart_block',
      shapeId: m.id,
      elementType: 'rectangle',
      category: m.category,
      compatibilityScore: catalogMatch.score,
      reason: mismatch.reason ?? catalogMatch.reason,
      missingCapabilities: needsCustomWidget
        ? [mismatch.mismatched ? 'semantic_block_mismatch' : 'custom_html_card_layout']
        : [],
      defaultWidth: node.recommendedWidth ?? mismatch.recSize?.width ?? m.defaultSize.width,
      defaultHeight: node.recommendedHeight ?? mismatch.recSize?.height ?? m.defaultSize.height,
      selectedProps: enrichedProps,
    };
  }

  const fallbackW =
    node.recommendedWidth ??
    mismatch.recSize?.width ??
    (needsCustomWidget
      ? 288
      : node.fallbackElementType === 'diamond'
        ? 172
        : node.fallbackElementType === 'ellipse'
          ? 158
          : node.fallbackElementType === 'step'
            ? 52
            : 212);
  const fallbackH =
    node.recommendedHeight ??
    mismatch.recSize?.height ??
    (needsCustomWidget
      ? 236
      : node.fallbackElementType === 'diamond'
        ? 114
        : node.fallbackElementType === 'ellipse'
          ? 86
          : node.fallbackElementType === 'step'
            ? 52
            : 96);

  return {
    nodeRef: node.ref,
    matchStrategy: needsCustomWidget ? 'adapted_html' : 'native_shape',
    elementType: needsCustomWidget ? 'rectangle' : node.fallbackElementType,
    compatibilityScore: needsCustomWidget ? 0.92 : 0.8,
    reason: needsCustomWidget
      ? mismatch.reason ?? 'Brak dokładnego bloku w katalogu — tworzę własny komponent HTML+CSS w Code Edit od 0.'
      : `Natywny kształt "${node.fallbackElementType}" pokrywa wymagania bez zbędnego kodu własnego.`,
    missingCapabilities: needsCustomWidget
      ? ['custom_component_from_scratch', ...(mismatch.mismatched ? ['semantic_block_mismatch'] : [])]
      : [],
    defaultWidth: fallbackW,
    defaultHeight: fallbackH,
    selectedProps: {
      title: node.label,
      ...(node.subtitle ? { subtitle: node.subtitle } : {}),
      ...(node.propsHint ?? {}),
    },
  };
}

function buildRoleTailoredHtmlWidget(
  node: ExecutionPlanNode,
  selection: ComponentSelectionCandidate,
  theme: ThemeMode,
): { html: string; css: string; size?: { width: number; height: number } } | null {
  const isDark = theme === 'dark';
  const bg = isDark ? '#0f172a' : '#ffffff';
  const fg = isDark ? '#f8fafc' : '#0f172a';
  const muted = isDark ? '#94a3b8' : '#475569';
  const border = isDark ? '#334155' : '#cbd5e1';
  const title = escapeHtml(node.label);
  const subtitle = escapeHtml(node.subtitle || String(selection.selectedProps.subtitle ?? 'Production Node'));

  if (
    node.role === 'chart' ||
    node.domainKind === 'chart' ||
    selection.shapeId === 'ui.line_chart'
  ) {
    const rawSeries = `${node.label} ${node.subtitle ?? ''}`;
    const parsedPairs = [...rawSeries.matchAll(/([A-Za-z0-9ĄĆĘŁŃÓŚŹŻąćęłńóśźż._-]{1,10})\s*[:=]\s*(\d+(?:[.,]\d+)?)/g)].slice(0, 6);
    if (parsedPairs.length < 2) {
      return null;
    }
    const items = parsedPairs.map((m) => ({
      lbl: m[1],
      val: Math.max(1, Number(m[2].replace(',', '.')) || 1),
    }));
    const maxVal = Math.max(1, ...items.map((it) => it.val));
    const palette = ['#6366f1', '#3b82f6', '#0ea5e9', '#10b981', '#8b5cf6', '#f59e0b'];
    const barsHtml = items
      .map((it, idx) => {
        const pct = Math.max(18, Math.round((it.val / maxVal) * 100));
        const col = palette[idx % palette.length];
        return `<div class="col"><span class="val">${escapeHtml(String(it.val))}</span><div class="track"><div class="bar" style="height:${pct}%;background:${col}"></div></div><span class="lbl">${escapeHtml(it.lbl)}</span></div>`;
      })
      .join('');

    return {
      html: `<div class="root chart-card">
  <div class="hdr"><span class="pill">CHART</span><strong>${title}</strong></div>
  <div class="plot">${barsHtml}</div>
  <div class="sub">${subtitle}</div>
</div>`,
      css: `* { box-sizing: border-box; margin: 0; padding: 0; }
.root { width: 100%; height: 100%; padding: 12px 14px; border-radius: 12px; background: ${bg}; color: ${fg}; border: 1.5px solid #6366f1; font-family: Inter, system-ui, sans-serif; display: flex; flex-direction: column; justify-content: space-between; gap: 6px; }
.hdr { display: flex; align-items: center; gap: 8px; font-size: 12.5px; }
.pill { background: #6366f1; color: #ffffff; font-size: 8.5px; font-weight: 800; padding: 2px 6px; border-radius: 5px; letter-spacing: 0.04em; }
.plot { flex: 1; display: flex; align-items: flex-end; gap: 8px; padding: 4px 2px 2px; border-bottom: 1.5px solid ${border}; min-height: 66px; }
.col { flex: 1; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 3px; }
.track { width: 100%; height: 54px; display: flex; align-items: flex-end; justify-content: center; }
.bar { width: 72%; min-width: 14px; border-radius: 5px 5px 2px 2px; }
.val { font-size: 9px; font-weight: 700; color: ${fg}; }
.lbl { font-size: 9.5px; font-weight: 600; color: ${muted}; }
.sub { font-size: 10px; color: ${muted}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }`,
      size: { width: 296, height: 184 },
    };
  }

  if (selection.shapeId?.startsWith('sec.') || node.domainKind === 'security') {
    return {
      html: `<div class="root sec-card">
  <div class="hdr"><span class="badge">ZERO-TRUST</span><strong>${title}</strong></div>
  <div class="sub">${subtitle}</div>
  <div class="bar"><span class="ok">Policy Enforced</span><span>AES-256 / OIDC</span></div>
</div>`,
      css: `* { box-sizing: border-box; margin: 0; padding: 0; }
.root { width: 100%; height: 100%; padding: 12px 14px; border-radius: 12px; background: ${bg}; color: ${fg}; border: 1.5px solid #e11d48; font-family: Inter, system-ui, sans-serif; display: flex; flex-direction: column; justify-content: space-between; }
.hdr { display: flex; align-items: center; gap: 8px; font-size: 12.5px; }
.badge { background: #e11d48; color: #ffffff; font-size: 8.5px; font-weight: 800; padding: 2px 6px; border-radius: 4px; }
.sub { font-size: 11px; color: ${muted}; }
.bar { display: flex; justify-content: space-between; font-size: 10px; color: ${muted}; border-top: 1px solid ${border}; padding-top: 5px; }
.ok { color: #10b981; font-weight: 700; }`,
      size: { width: 256, height: 124 },
    };
  }

  const studioWidget = synthesizeRichCustomComponent({
    label: node.label,
    subtitle: node.subtitle ?? String(selection.selectedProps.subtitle ?? ''),
    domainKind:
      node.domainKind ??
      (selection.missingCapabilities.includes('custom_component_from_scratch') ? 'ui_component' : undefined),
    shapeIdHint: selection.shapeId,
    theme,
    propsHint: selection.selectedProps,
  });
  if (studioWidget) {
    return {
      html: studioWidget.html,
      css: studioWidget.css,
      size: studioWidget.size,
    };
  }

  return null;
}

export function adaptComponentSpec(
  node: ExecutionPlanNode,
  selection: ComponentSelectionCandidate,
  theme: ThemeMode,
): ComponentAdaptationSpec {
  const isCustomHtml =
    selection.matchStrategy === 'adapted_html' ||
    Boolean(node.requiresCustomHtml) ||
    selection.missingCapabilities.length > 0;

  if (!isCustomHtml) {
    return {
      nodeRef: node.ref,
      adaptationMode: 'props_only',
      shapeId: selection.shapeId,
      propsPatch: selection.selectedProps,
      sanitized: true,
      validated: true,
      validationIssues: [],
    };
  }

  if (node.customHtml && node.customHtml.trim()) {
    const inlineValidation = validateAndSanitizeHtmlCss(node.customHtml, node.customCss ?? '');
    if (inlineValidation.valid) {
      return {
        nodeRef: node.ref,
        adaptationMode: 'html_css_widget',
        shapeId: selection.shapeId,
        propsPatch: selection.selectedProps,
        customHtml: inlineValidation.sanitizedHtml,
        customCss: inlineValidation.sanitizedCss,
        recommendedSize: {
          width: node.recommendedWidth ?? selection.defaultWidth ?? 292,
          height: node.recommendedHeight ?? selection.defaultHeight ?? 240,
        },
        sanitized: true,
        validated: true,
        validationIssues: inlineValidation.issues,
      };
    }
  }

  const matchedPreset = node.customWidgetType
    ? FRONTEND_HTML_WIDGETS.find((w) => w.id === node.customWidgetType)
    : undefined;

  let rawHtml = '';
  let rawCss = '';
  let recSize: { width: number; height: number } | undefined = matchedPreset?.recommendedSize;

  if (matchedPreset && node.domainKind !== 'api_endpoint') {
    rawHtml = matchedPreset.html;
    rawCss = matchedPreset.css;
  } else {
    const roleCard = buildRoleTailoredHtmlWidget(node, selection, theme);
    if (roleCard) {
      rawHtml = roleCard.html;
      rawCss = roleCard.css;
      recSize = roleCard.size;
    } else {
      const tempEl: BaseElement = {
        id: 'temp_adapt',
        type: selection.elementType,
        x: 0,
        y: 0,
        width: selection.defaultWidth,
        height: selection.defaultHeight,
        angle: 0,
        strokeColor: theme === 'dark' ? '#818cf8' : '#4338ca',
        backgroundColor: theme === 'dark' ? '#1e293b' : '#ffffff',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 0.25,
        roundness: true,
        opacity: 100,
        seed: 1,
        version: 1,
        versionNonce: 1,
        groupIds: [],
        frameId: null,
        boundElements: [],
        locked: false,
        isDeleted: false,
        link: null,
        text: node.label,
        customData: selection.shapeId
          ? {
              smartBlock: {
                shapeId: selection.shapeId,
                version: 1,
                props: selection.selectedProps,
              },
            }
          : undefined,
      };
      const generated = generateElementFrontendCode(tempEl);
      rawHtml = generated.html;
      rawCss = generated.css;
    }
  }

  const validation = validateAndSanitizeHtmlCss(rawHtml, rawCss);
  return {
    nodeRef: node.ref,
    adaptationMode: 'html_css_widget',
    shapeId: selection.shapeId,
    propsPatch: selection.selectedProps,
    customHtml: validation.sanitizedHtml,
    customCss: validation.sanitizedCss,
    recommendedSize: recSize,
    sanitized: true,
    validated: validation.valid,
    validationIssues: validation.issues,
  };
}

export function findMatchingSmartTemplateId(prompt: string): string | undefined {
  const tokens = tokenizeText(prompt);
  let bestId: string | undefined;
  let bestScore = 0;
  for (const tpl of SMART_TEMPLATES) {
    let score = 0;
    const hay = `${tpl.id} ${tpl.title} ${tpl.description} ${tpl.tags.join(' ')}`.toLowerCase();
    for (const t of tokens) {
      if (hay.includes(t)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = tpl.id;
    }
  }
  return bestScore >= 2 ? bestId : undefined;
}
