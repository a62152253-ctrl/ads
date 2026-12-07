import type {
  DiagramDomainType,
  KnowledgeBlueprint,
  KnowledgeEdgeSpec,
  KnowledgeNodeSpec,
  PromptComplexity,
  TargetAudience,
} from './types';
import { ENTERPRISE_DOMAIN_PACKS } from './enterpriseDomainPacks';

export type { KnowledgeNodeSpec, KnowledgeEdgeSpec, KnowledgeBlueprint };

export interface SemanticRoleMatch {
  role: KnowledgeNodeSpec['role'];
  preferredShapeIds: string[];
  defaultProtocol?: string;
  defaultPort?: number;
  suggestedLayer: number;
}

export const ROLE_SYNONYM_MAP: Array<{
  role: KnowledgeNodeSpec['role'];
  patterns: RegExp;
  preferredShapeIds: string[];
  defaultProtocol?: string;
  defaultPort?: number;
  suggestedLayer: number;
}> = [
  {
    role: 'actor',
    patterns: /\b(user|uzytkownik|użytkownik|client|klient|browser|mobile|admin|customer|actor|aktor)\b/i,
    preferredShapeIds: ['ui.browser_frame', 'ui.mobile_frame', 'arch.cdn'],
    defaultProtocol: 'HTTPS',
    defaultPort: 443,
    suggestedLayer: 0,
  },
  {
    role: 'ingress',
    patterns: /\b(cdn|waf|gateway|bramka|ingress|load\s*balancer|proxy|envoy|nginx|edge|router)\b/i,
    preferredShapeIds: ['arch.api_gateway', 'arch.cdn', 'arch.load_balancer', 'sec.firewall'],
    defaultProtocol: 'HTTPS',
    defaultPort: 443,
    suggestedLayer: 1,
  },
  {
    role: 'security',
    patterns: /\b(auth|oauth|oidc|jwt|rbac|iam|kms|vault|secret|firewall|siem|audit|sso|mfa)\b/i,
    preferredShapeIds: ['sec.oauth_pkce', 'arch.kms', 'sec.firewall', 'erd.audit_logs'],
    defaultProtocol: 'OIDC',
    defaultPort: 443,
    suggestedLayer: 1,
  },
  {
    role: 'ai',
    patterns: /\b(llm|gpt|claude|gemini|agent|mcp|rag|embedding|vector|prompt|guardrail|eval|model|inference)\b/i,
    preferredShapeIds: ['ai.llm_router', 'ai.agent_loop', 'ai.mcp_server', 'ai.vector_db'],
    defaultProtocol: 'JSON-RPC',
    defaultPort: 8443,
    suggestedLayer: 2,
  },
  {
    role: 'compute',
    patterns: /\b(service|serwis|api|backend|server|worker|microservice|mikroserwis|lambda|function|pod|container|engine|processor)\b/i,
    preferredShapeIds: ['arch.microservice', 'arch.worker', 'arch.k8s_pod', 'arch.graphql_federation'],
    defaultProtocol: 'gRPC',
    defaultPort: 8080,
    suggestedLayer: 2,
  },
  {
    role: 'async',
    patterns: /\b(kafka|queue|kolejka|rabbit|sqs|pubsub|event|stream|bus|webhook|scheduler|cron|dlq)\b/i,
    preferredShapeIds: ['arch.kafka_topic', 'arch.event_bus', 'arch.broker'],
    defaultProtocol: 'Async',
    defaultPort: 9092,
    suggestedLayer: 3,
  },
  {
    role: 'data',
    patterns: /\b(db|database|baza|postgres|mysql|mongo|redis|cache|s3|storage|bucket|warehouse|snowflake|bigquery|table|tabela|erd)\b/i,
    preferredShapeIds: ['arch.relational_db', 'arch.cache', 'arch.s3_presigned', 'erd.users', 'ai.vector_db'],
    defaultProtocol: 'TCP',
    defaultPort: 5432,
    suggestedLayer: 4,
  },
  {
    role: 'decision',
    patterns: /\b(if|decision|decyzja|branch|condition|warunek|gate|check|validate|walidacja|switch|filter)\b/i,
    preferredShapeIds: ['flow.decision', 'flow.process'],
    suggestedLayer: 2,
  },
  {
    role: 'ui',
    patterns: /\b(screen|ekran|dashboard|chart|wykres|table|tabela|form|formularz|modal|sidebar|navbar|card|karta|kpi|chat)\b/i,
    preferredShapeIds: ['ui.saas_layout', 'ui.kpi_card', 'ui.data_table', 'ui.ai_chat', 'ui.login_form'],
    suggestedLayer: 0,
  },
];

export const EXTENDED_KNOWLEDGE_BLUEPRINTS: KnowledgeBlueprint[] = [
  {
    id: 'kb.fintech_payments',
    title: 'PCI-DSS Fintech Payment & Ledger Architecture',
    domain: 'architecture',
    audience: 'architects',
    complexity: 'enterprise',
    keywords: ['payment', 'platnosc', 'płatność', 'stripe', 'fintech', 'ledger', 'bank', 'checkout', 'pci', 'transaction'],
    summary: 'Zero-trust checkout flow with idempotent gateway, fraud scoring, ledger ACID commits, and webhook settlement.',
    recommendedThemeId: 'theme.clinical_clean',
    layoutDirection: 'LR',
    nodes: [
      { ref: 'checkout', title: 'Checkout Web App', subtitle: '3DS2 & Tokenized PAN', shapeId: 'ui.browser_frame', layer: 0, role: 'ui' },
      { ref: 'waf', title: 'Edge WAF & Rate Limit', subtitle: 'DDoS · Geo-Rules', shapeId: 'sec.firewall', layer: 1, role: 'security' },
      { ref: 'pay_api', title: 'Payment Orchestrator', subtitle: 'Idempotency Keys · ISO-8583', shapeId: 'arch.payment_gateway', layer: 2, role: 'ingress', protocol: 'HTTPS', port: 443 },
      { ref: 'fraud', title: 'ML Fraud Scorer', subtitle: 'Real-time Risk Rules <25ms', shapeId: 'ai.llm_router', layer: 3, role: 'ai' },
      { ref: 'ledger', title: 'Double-Entry Ledger', subtitle: 'ACID Postgres Cluster', shapeId: 'arch.relational_db', layer: 4, role: 'data', protocol: 'TLS', port: 5432 },
      { ref: 'kafka', title: 'Settlement Bus', subtitle: 'Outbox CDC Events', shapeId: 'arch.kafka_topic', layer: 3, role: 'async' },
      { ref: 'vault', title: 'HSM / KMS Token Vault', subtitle: 'Envelope Encryption', shapeId: 'arch.kms', layer: 2, role: 'security' },
      { ref: 'audit', title: 'Immutable Audit Trail', subtitle: 'WORM Compliance Log', shapeId: 'sec.audit_trail', layer: 4, role: 'security' },
    ],
    edges: [
      { from: 'checkout', to: 'waf', label: 'TLS 1.3' },
      { from: 'waf', to: 'pay_api', label: 'Authorize' },
      { from: 'pay_api', to: 'vault', label: 'Detokenize', dashed: true },
      { from: 'pay_api', to: 'fraud', label: 'Score Risk' },
      { from: 'pay_api', to: 'ledger', label: 'Commit Tx' },
      { from: 'pay_api', to: 'kafka', label: 'Outbox Event' },
      { from: 'ledger', to: 'audit', label: 'CDC Log', dashed: true },
    ],
  },
  {
    id: 'kb.rag_enterprise',
    title: 'Enterprise Agentic RAG & Guardrails Platform',
    domain: 'architecture',
    audience: 'engineers',
    complexity: 'enterprise',
    keywords: ['rag', 'agent', 'mcp', 'llm', 'ai', 'vector', 'qdrant', 'pgvector', 'eval', 'guardrail', 'chatbot', 'asystent'],
    summary: 'Multi-stage retrieval-augmented agent architecture with hybrid reranking, MCP tool sandbox, and semantic telemetry.',
    recommendedThemeId: 'theme.cyber_neon',
    layoutDirection: 'LR',
    nodes: [
      { ref: 'client', title: 'Workspace AI Copilot', subtitle: 'Streaming SSE UI', shapeId: 'ui.ai_chat', layer: 0, role: 'ui' },
      { ref: 'guard', title: 'PII & Prompt Guardrail', subtitle: 'Injection & DLP Filter', shapeId: 'ai.guardrails', layer: 1, role: 'security' },
      { ref: 'router', title: 'Model Router', subtitle: 'Tiering · Fallback · Cache', shapeId: 'ai.llm_router', layer: 2, role: 'ai' },
      { ref: 'planner', title: 'Agent Executor Loop', subtitle: 'Plan · Act · Verify', shapeId: 'ai.agent_loop', layer: 3, role: 'ai' },
      { ref: 'mcp', title: 'MCP Tool Registry', subtitle: 'Sandboxed SQL / Docs / Git', shapeId: 'ai.mcp_server', layer: 4, role: 'ai' },
      { ref: 'vec', title: 'Hybrid Vector Store', subtitle: 'Dense + BM25 + ACL Filter', shapeId: 'ai.vector_db', layer: 4, role: 'data' },
      { ref: 'ingest', title: 'Document Chunker Worker', subtitle: 'OCR · Embeddings · CDC', shapeId: 'arch.worker', layer: 3, role: 'compute' },
      { ref: 'otel', title: 'LLM Eval & Traces', subtitle: 'Latency · Faithfulness', shapeId: 'sec.otel_collector', layer: 3, role: 'security' },
    ],
    edges: [
      { from: 'client', to: 'guard', label: 'Query' },
      { from: 'guard', to: 'router', label: 'Sanitized' },
      { from: 'router', to: 'planner', label: 'Dispatch' },
      { from: 'planner', to: 'mcp', label: 'Tool Call' },
      { from: 'planner', to: 'vec', label: 'Hybrid Top-K' },
      { from: 'ingest', to: 'vec', label: 'Upsert Vectors' },
      { from: 'planner', to: 'otel', label: 'Span Trace', dashed: true },
    ],
  },
  {
    id: 'kb.zero_trust_iam',
    title: 'Zero-Trust Identity & RBAC Control Plane',
    domain: 'security_threat' as DiagramDomainType,
    audience: 'architects',
    complexity: 'complex',
    keywords: ['zero trust', 'iam', 'rbac', 'abac', 'oauth', 'oidc', 'saml', 'sso', 'mfa', 'security', 'bezpieczenstwo', 'logowanie'],
    summary: 'End-to-end authentication and fine-grained policy decision flow combining OIDC, MFA step-up, and OPA engine.',
    recommendedThemeId: 'theme.nord_frost',
    layoutDirection: 'LR',
    nodes: [
      { ref: 'user', title: 'Identity Client', subtitle: 'Web / Desktop / CLI PKCE', shapeId: 'ui.browser_frame', layer: 0, role: 'ui' },
      { ref: 'idp', title: 'OIDC + WebAuthn IdP', subtitle: 'SSO · Passkeys · JWT', shapeId: 'sec.oauth_pkce', layer: 1, role: 'security' },
      { ref: 'gw', title: 'Identity-Aware Proxy', subtitle: 'mTLS & JWT Verification', shapeId: 'arch.api_gateway', layer: 2, role: 'ingress' },
      { ref: 'opa', title: 'Policy Engine (RBAC/ABAC)', subtitle: 'Tenant + Scope Evaluation', shapeId: 'sec.feature_flag', layer: 3, role: 'decision' },
      { ref: 'svc', title: 'Protected Resource API', subtitle: 'Least-Privilege Claims', shapeId: 'arch.microservice', layer: 4, role: 'compute' },
      { ref: 'cache', title: 'Session & Revocation Store', subtitle: 'Redis JTI Blacklist', shapeId: 'arch.cache', layer: 3, role: 'data' },
      { ref: 'siem', title: 'Security Audit SIEM', subtitle: 'Anomaly Alerts', shapeId: 'sec.audit_trail', layer: 4, role: 'security' },
    ],
    edges: [
      { from: 'user', to: 'idp', label: 'PKCE Auth' },
      { from: 'user', to: 'gw', label: 'Bearer JWT' },
      { from: 'gw', to: 'opa', label: 'Authorize?' },
      { from: 'gw', to: 'cache', label: 'Check JTI', dashed: true },
      { from: 'opa', to: 'svc', label: 'Allow + Claims' },
      { from: 'gw', to: 'siem', label: 'Audit Event', dashed: true },
    ],
  },
  {
    id: 'kb.realtime_collab',
    title: 'Real-Time CRDT Collaboration & Sync Engine',
    domain: 'architecture',
    audience: 'engineers',
    complexity: 'enterprise',
    keywords: ['crdt', 'realtime', 'websocket', 'collaborative', 'sync', 'presence', 'wspolpraca', 'multiplayer', 'yjs', 'canvas'],
    summary: 'Low-latency stateful WebSocket collaboration pipeline with CRDT conflict resolution, Redis pub/sub fanout, and snapshot S3 archival.',
    recommendedThemeId: 'theme.cobalt_blueprint',
    layoutDirection: 'LR',
    nodes: [
      { ref: 'ed1', title: 'Client A Workspace', subtitle: 'Optimistic Local CRDT', shapeId: 'ui.browser_frame', layer: 0, role: 'ui' },
      { ref: 'ed2', title: 'Client B Workspace', subtitle: 'Cursor Presence Stream', shapeId: 'ui.browser_frame', layer: 0, role: 'ui' },
      { ref: 'ws_gw', title: 'WebSocket Edge Gateway', subtitle: 'Sticky Room Routing', shapeId: 'arch.grpc_stream', layer: 1, role: 'ingress' },
      { ref: 'crdt', title: 'CRDT Merge Sequencer', subtitle: 'Lamport Clock · Delta Apply', shapeId: 'arch.microservice', layer: 2, role: 'compute' },
      { ref: 'redis', title: 'Redis Pub/Sub & Presence', subtitle: 'Ephemeral Fanout', shapeId: 'arch.cache', layer: 3, role: 'async' },
      { ref: 'pg', title: 'Document Metadata DB', subtitle: 'ACLs & Revisions', shapeId: 'arch.relational_db', layer: 4, role: 'data' },
      { ref: 's3', title: 'Snapshot Blob Archive', subtitle: 'Encrypted Delta Frames', shapeId: 'arch.s3_presigned', layer: 4, role: 'data' },
    ],
    edges: [
      { from: 'ed1', to: 'ws_gw', label: 'Binary Delta' },
      { from: 'ed2', to: 'ws_gw', label: 'Binary Delta' },
      { from: 'ws_gw', to: 'crdt', label: 'Room Ops' },
      { from: 'crdt', to: 'redis', label: 'Broadcast' },
      { from: 'crdt', to: 'pg', label: 'Checkpoint' },
      { from: 'crdt', to: 's3', label: 'Compact Blob', dashed: true },
    ],
  },
  {
    id: 'kb.lakehouse_etl',
    title: 'Modern Data Lakehouse & CDC Analytics Pipeline',
    domain: 'data_pipeline',
    audience: 'engineers',
    complexity: 'enterprise',
    keywords: ['etl', 'elt', 'lakehouse', 'cdc', 'debezium', 'dbt', 'iceberg', 'warehouse', 'analytics', 'bigquery', 'snowflake', 'dane', 'data pipeline'],
    summary: 'Medallion Bronze/Silver/Gold streaming and batch pipeline with schema validation and BI dashboards.',
    recommendedThemeId: 'theme.nord_frost',
    layoutDirection: 'LR',
    nodes: [
      { ref: 'oltp', title: 'OLTP Source DBs', subtitle: 'Postgres WAL · SaaS APIs', shapeId: 'arch.relational_db', layer: 0, role: 'data' },
      { ref: 'cdc', title: 'CDC Connector', subtitle: 'Debezium · Schema Registry', shapeId: 'arch.kafka_topic', layer: 1, role: 'async' },
      { ref: 'bronze', title: 'Bronze Raw Landing', subtitle: 'Parquet / Iceberg Object Store', shapeId: 'arch.s3_presigned', layer: 2, role: 'data' },
      { ref: 'silver', title: 'Silver Transform Engine', subtitle: 'dbt + Quality Checks', shapeId: 'data.silver_layer', layer: 3, role: 'compute' },
      { ref: 'gold', title: 'Gold Analytics Warehouse', subtitle: 'Clustered Star Marts', shapeId: 'data.gold_mart', layer: 4, role: 'data' },
      { ref: 'bi', title: 'Executive BI Dashboards', subtitle: 'KPI · Cohorts · Alerts', shapeId: 'ui.line_chart', layer: 4, role: 'ui' },
    ],
    edges: [
      { from: 'oltp', to: 'cdc', label: 'WAL Stream' },
      { from: 'cdc', to: 'bronze', label: 'Append Raw' },
      { from: 'bronze', to: 'silver', label: 'Clean & Dedupe' },
      { from: 'silver', to: 'gold', label: 'Aggregate Mart' },
      { from: 'gold', to: 'bi', label: 'Sub-sec Query' },
    ],
  },
  {
    id: 'kb.cicd_gitops',
    title: 'GitOps CI/CD & Canary Kubernetes Rollout',
    domain: 'flowchart',
    audience: 'engineers',
    complexity: 'complex',
    keywords: ['cicd', 'ci/cd', 'gitops', 'argocd', 'kubernetes', 'k8s', 'docker', 'deploy', 'deployment', 'canary', 'pipeline', 'github actions'],
    summary: 'Automated build, SBOM vulnerability scan, staging smoke test, and progressive canary deployment on Kubernetes.',
    recommendedThemeId: 'theme.clinical_clean',
    layoutDirection: 'LR',
    nodes: [
      { ref: 'git', title: 'Git Push / PR Merge', subtitle: 'Signed Commits · Branch Rules', shapeId: 'flow.start', layer: 0, role: 'actor' },
      { ref: 'build', title: 'Container Build & Test', subtitle: 'Unit · E2E · Multi-Arch', shapeId: 'flow.process', layer: 1, role: 'compute' },
      { ref: 'sec', title: 'SBOM & Image Scan', subtitle: 'Trivy · Cosign Attest', shapeId: 'sec.sbom_scanner', layer: 2, role: 'security' },
      { ref: 'gate', title: 'Canary Metrics OK?', subtitle: 'p99 < 150ms & 0% 5xx', shapeId: 'sec.canary_gate', layer: 3, role: 'decision' },
      { ref: 'k8s', title: 'ArgoCD Prod Rollout', subtitle: '10% -> 50% -> 100%', shapeId: 'arch.k8s_pod', layer: 4, role: 'compute' },
      { ref: 'rollback', title: 'Instant Auto-Rollback', subtitle: 'Alert SRE + PagerDuty', shapeId: 'sec.alertmanager', layer: 4, role: 'security' },
    ],
    edges: [
      { from: 'git', to: 'build', label: 'CI Trigger' },
      { from: 'build', to: 'sec', label: 'OCI Artifact' },
      { from: 'sec', to: 'gate', label: 'Deploy 10%' },
      { from: 'gate', to: 'k8s', label: 'SLO Pass' },
      { from: 'gate', to: 'rollback', label: 'SLO Breach', dashed: true },
    ],
  },
  {
    id: 'kb.saas_erd_core',
    title: 'Multi-Tenant SaaS Relational Schema (ERD)',
    domain: 'erd',
    audience: 'engineers',
    complexity: 'complex',
    keywords: ['erd', 'baza danych', 'schema', 'tables', 'tabele', 'relacje', 'multi-tenant', 'saas db', 'subscription', 'billing db'],
    summary: 'Normalized multi-tenant PostgreSQL schema covering Organizations, Users, Workspaces, Projects, Billing, and Audit Logs.',
    recommendedThemeId: 'theme.cobalt_blueprint',
    layoutDirection: 'LR',
    nodes: [
      {
        ref: 'orgs',
        title: 'organizations',
        shapeId: 'erd.organizations',
        layer: 0,
        role: 'data',
        props: {
          title: 'organizations',
          columnsText: 'PK id : uuid\nslug : varchar(64) UK\nplan_tier : enum\ncreated_at : timestamptz',
        },
      },
      {
        ref: 'users',
        title: 'users',
        shapeId: 'erd.users',
        layer: 1,
        role: 'data',
        props: {
          title: 'users',
          columnsText: 'PK id : uuid\nFK org_id : uuid\nemail : varchar(255) UK\nrole : enum(owner,editor,viewer)\nmfa_enabled : boolean',
        },
      },
      {
        ref: 'boards',
        title: 'canvases',
        shapeId: 'erd.projects',
        layer: 2,
        role: 'data',
        props: {
          title: 'canvases',
          columnsText: 'PK id : uuid\nFK org_id : uuid\nFK owner_id : uuid\ntitle : text\nrevision : int\nupdated_at : timestamptz',
        },
      },
      {
        ref: 'subs',
        title: 'subscriptions',
        shapeId: 'erd.subscriptions',
        layer: 1,
        role: 'data',
        props: {
          title: 'subscriptions',
          columnsText: 'PK id : uuid\nFK org_id : uuid\nstripe_sub_id : varchar UK\nseats_limit : int\nstatus : enum',
        },
      },
      {
        ref: 'audits',
        title: 'audit_events',
        shapeId: 'erd.audit_logs',
        layer: 3,
        role: 'data',
        props: {
          title: 'audit_events',
          columnsText: 'PK id : bigint\nFK actor_id : uuid\nFK canvas_id : uuid\naction : varchar(48)\npayload_json : jsonb',
        },
      },
    ],
    edges: [
      { from: 'orgs', to: 'users', label: '1 : N' },
      { from: 'orgs', to: 'subs', label: '1 : 1' },
      { from: 'orgs', to: 'boards', label: '1 : N' },
      { from: 'users', to: 'boards', label: 'owns 1 : N' },
      { from: 'boards', to: 'audits', label: '1 : N', dashed: true },
    ],
  },
  {
    id: 'kb.onboarding_funnel',
    title: 'SaaS Product Onboarding & Activation Journey',
    domain: 'flowchart',
    audience: 'product_designers',
    complexity: 'moderate',
    keywords: ['onboarding', 'funnel', 'signup', 'rejestracja', 'user journey', 'activation', 'retention', 'product flow', 'ux'],
    summary: 'End-to-end activation flow with SSO/Email signup, workspace template setup, Aha-moment milestone, and lifecycle triggers.',
    recommendedThemeId: 'theme.earth_terracotta',
    layoutDirection: 'LR',
    nodes: [
      { ref: 'landing', title: 'Landing & Value Prop', subtitle: 'Interactive Sandbox CTA', shapeId: 'flow.start', layer: 0, role: 'ui' },
      { ref: 'signup', title: '1-Click SSO / Magic Link', subtitle: 'Zero Friction Auth', shapeId: 'ui.login_form', layer: 1, role: 'ui' },
      { ref: 'template', title: 'Role Template Picker', subtitle: 'Seed First Useful Asset', shapeId: 'flow.process', layer: 2, role: 'compute' },
      { ref: 'aha', title: 'Activated in 5 Min?', subtitle: 'Created >=1 Shared Artifact', shapeId: 'flow.decision', layer: 3, role: 'decision' },
      { ref: 'invite', title: 'Team Invite Loop', subtitle: 'Viral Collaborator Growth', shapeId: 'flow.end', layer: 4, role: 'actor' },
      { ref: 'nudge', title: 'Contextual Lifecycle Email', subtitle: 'Guided Walkthrough', shapeId: 'arch.worker', layer: 4, role: 'async' },
    ],
    edges: [
      { from: 'landing', to: 'signup', label: 'Start Free' },
      { from: 'signup', to: 'template', label: 'Verified' },
      { from: 'template', to: 'aha', label: 'First Run' },
      { from: 'aha', to: 'invite', label: 'Yes (Share)' },
      { from: 'aha', to: 'nudge', label: 'No (24h Trigger)', dashed: true },
    ],
  },
];

export function matchBestKnowledgeBlueprint(prompt: string): KnowledgeBlueprint | null {
  const lower = prompt.toLowerCase();
  let best: KnowledgeBlueprint | null = null;
  let bestScore = 0;

  for (const bp of [...EXTENDED_KNOWLEDGE_BLUEPRINTS, ...ENTERPRISE_DOMAIN_PACKS]) {
    let score = 0;
    for (const kw of bp.keywords) {
      if (lower.includes(kw.toLowerCase())) {
        score += kw.length > 5 ? 3 : 2;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = bp;
    }
  }

  return bestScore >= 2 ? best : null;
}

export function inferSemanticRole(entityName: string): SemanticRoleMatch {
  for (const entry of ROLE_SYNONYM_MAP) {
    if (entry.patterns.test(entityName)) {
      return {
        role: entry.role,
        preferredShapeIds: entry.preferredShapeIds,
        defaultProtocol: entry.defaultProtocol,
        defaultPort: entry.defaultPort,
        suggestedLayer: entry.suggestedLayer,
      };
    }
  }
  return {
    role: 'compute',
    preferredShapeIds: ['arch.microservice', 'flow.process'],
    suggestedLayer: 2,
  };
}

export function normalizeConnectorLabel(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return 'Flow';
  const replacements: Array<[RegExp, string]> = [
    [/\bhttps?\s*request\b/i, 'HTTPS'],
    [/\brest\s*api\b/i, 'REST'],
    [/\bgrpc\s*call\b/i, 'gRPC'],
    [/\bquery\s*database\b/i, 'SQL'],
    [/\bpublish\s*event\b/i, 'Event'],
    [/\bsend\s*message\b/i, 'Async'],
  ];
  let out = trimmed;
  for (const [pat, rep] of replacements) {
    out = out.replace(pat, rep);
  }
  if (out.length > 26) {
    out = `${out.slice(0, 23).trim()}...`;
  }
  return out;
}

export function repairCommonLabelTypos(text: string): string {
  const dict: Array<[RegExp, string]> = [
    [/\bGatway\b/gi, 'Gateway'],
    [/\bMicroserivce\b/gi, 'Microservice'],
    [/\bAuthetication\b/gi, 'Authentication'],
    [/\bAuthoriztion\b/gi, 'Authorization'],
    [/\bDatabse\b/gi, 'Database'],
    [/\bPostgress\b/gi, 'PostgreSQL'],
    [/\bKubernets\b/gi, 'Kubernetes'],
    [/\bArchitecure\b/gi, 'Architecture'],
    [/\bSerwerless\b/gi, 'Serverless'],
    [/\bMikroserwis[y]?\b/g, 'Mikroserwisy'],
  ];
  let out = text;
  for (const [pat, rep] of dict) {
    if (typeof rep === 'string') {
      out = out.replace(pat, rep);
    } else {
      out = out.replace(pat, rep);
    }
  }
  return out;
}

export function inferDomainComplexity(prompt: string): {
  complexity: PromptComplexity;
  estimatedNodeCount: number;
  audience: TargetAudience;
} {
  const lower = prompt.toLowerCase();
  const words = lower.split(/\s+/).filter(Boolean).length;
  const enterpriseKeywords = /enterprise|multi-region|zero.?trust|microservices|lakehouse|end-to-end|kompleksow|zaawansowan|full.?stack|platform/i;
  const executiveKeywords = /executive|roadmap|strategy|zarząd|zarzad|kpi|okr|overview|podsumowanie/i;
  const designKeywords = /ui|ux|wireframe|makieta|ekran|dashboard|onboarding|design|figma|screen/i;

  let audience: TargetAudience = 'engineers';
  if (executiveKeywords.test(lower)) audience = 'executives';
  else if (designKeywords.test(lower)) audience = 'product_designers';
  else if (/architekt|architecture|topology|cloud|system design/i.test(lower)) audience = 'architects';

  if (enterpriseKeywords.test(lower) || words > 36) {
    return { complexity: 'enterprise', estimatedNodeCount: 9, audience };
  }
  if (words > 18 || /and|oraz|with|z|,/.test(lower)) {
    return { complexity: 'complex', estimatedNodeCount: 7, audience };
  }
  if (words > 8) {
    return { complexity: 'moderate', estimatedNodeCount: 5, audience };
  }
  return { complexity: 'simple', estimatedNodeCount: 4, audience };
}
