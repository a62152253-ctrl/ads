import type {
  DiagramDomainType,
  ExecutionPlanEdge,
  ExecutionPlanNode,
  ExecutionPlanSection,
} from './types';

export interface BlueprintDraft {
  title: string;
  summary: string;
  sections: ExecutionPlanSection[];
  nodes: ExecutionPlanNode[];
  edges: ExecutionPlanEdge[];
}

interface BlueprintTemplateDef {
  id: string;
  domain: DiagramDomainType;
  keywords: string[];
  titlePl: string;
  titleEn: string;
  summaryPl: string;
  summaryEn: string;
  sections: Array<{ id: string; titlePl: string; titleEn: string; role: ExecutionPlanSection['role']; nodeRefs: string[]; accentColor: string }>;
  nodes: Array<{
    ref: string;
    labelPl: string;
    labelEn: string;
    subtitlePl?: string;
    subtitleEn?: string;
    role: string;
    domainKind: string;
    layerIndex: number;
    orderInLayer: number;
    sectionId?: string;
    preferredShapeId: string;
    propsHint?: Record<string, unknown>;
  }>;
  edges: Array<{
    fromRef: string;
    toRef: string;
    labelPl?: string;
    labelEn?: string;
    dashed?: boolean;
    styleVariant?: ExecutionPlanEdge['styleVariant'];
  }>;
}

const BLUEPRINTS: BlueprintTemplateDef[] = [
  {
    id: 'bp.rag_multi_agent',
    domain: 'architecture',
    keywords: ['rag', 'ai', 'agent', 'llm', 'mcp', 'vector', 'embeddings', 'qdrant', 'pgvector', 'chatbot'],
    titlePl: 'Architektura Agenta AI i Pipeline RAG',
    titleEn: 'AI Agent & RAG Pipeline Architecture',
    summaryPl: 'Kompletny system agentowy z bramką LLM Router, cache semantycznym, serwerem narzędzi MCP, bazą wektorową oraz monitoringiem.',
    summaryEn: 'End-to-end AI agent architecture with LLM Router, semantic cache, MCP tool server, vector database, and observability.',
    sections: [
      { id: 'sec_edge', titlePl: 'Interfejs i Routing AI', titleEn: 'Interface & AI Routing', role: 'tier', nodeRefs: ['ui', 'gw', 'router'], accentColor: '#6965db' },
      { id: 'sec_agent', titlePl: 'Orkiestracja i Narzędzia', titleEn: 'Agent Orchestration & Tools', role: 'tier', nodeRefs: ['loop', 'mcp', 'cache'], accentColor: '#4338ca' },
      { id: 'sec_data', titlePl: 'Wiedza Wektorowa i ETL', titleEn: 'Vector Knowledge & ETL', role: 'tier', nodeRefs: ['worker', 'vdb', 'otel'], accentColor: '#0f766e' },
    ],
    nodes: [
      { ref: 'ui', labelPl: 'Panel Czatu AI', labelEn: 'AI Chat Interface', subtitlePl: 'Streaming SSE + Historia', subtitleEn: 'SSE Streaming + History', role: 'client', domainKind: 'ui_component', layerIndex: 0, orderInLayer: 0, sectionId: 'sec_edge', preferredShapeId: 'ui.ai_chat' },
      { ref: 'gw', labelPl: 'API Gateway', labelEn: 'API Gateway', subtitlePl: 'Auth JWT + Rate Limit', subtitleEn: 'JWT Auth + Rate Limit', role: 'gateway', domainKind: 'gateway', layerIndex: 1, orderInLayer: 0, sectionId: 'sec_edge', preferredShapeId: 'arch.api_gateway' },
      { ref: 'router', labelPl: 'LLM Model Router', labelEn: 'LLM Model Router', subtitlePl: 'GPT / Claude / Gemini Fallback', subtitleEn: 'GPT / Claude / Gemini Fallback', role: 'router', domainKind: 'ai_router', layerIndex: 2, orderInLayer: 0, sectionId: 'sec_edge', preferredShapeId: 'ai.llm_router' },
      { ref: 'loop', labelPl: 'Agent ReAct Loop', labelEn: 'Agent ReAct Loop', subtitlePl: 'Plan -> Tool -> Verify', subtitleEn: 'Plan -> Tool -> Verify', role: 'orchestrator', domainKind: 'ai_agent', layerIndex: 2, orderInLayer: 1, sectionId: 'sec_agent', preferredShapeId: 'ai.agent_loop' },
      { ref: 'mcp', labelPl: 'MCP Tool Server', labelEn: 'MCP Tool Server', subtitlePl: 'JSON-RPC Tools & Resources', subtitleEn: 'JSON-RPC Tools & Resources', role: 'tools', domainKind: 'ai_tools', layerIndex: 3, orderInLayer: 0, sectionId: 'sec_agent', preferredShapeId: 'ai.mcp_server' },
      { ref: 'cache', labelPl: 'Semantic Cache', labelEn: 'Semantic Cache', subtitlePl: 'Redis Embedding TTL', subtitleEn: 'Redis Embedding TTL', role: 'cache', domainKind: 'cache', layerIndex: 3, orderInLayer: 1, sectionId: 'sec_agent', preferredShapeId: 'arch.cache' },
      { ref: 'vdb', labelPl: 'Baza Wektorowa', labelEn: 'Vector Database', subtitlePl: 'pgvector / Qdrant HNSW', subtitleEn: 'pgvector / Qdrant HNSW', role: 'storage', domainKind: 'database', layerIndex: 4, orderInLayer: 0, sectionId: 'sec_data', preferredShapeId: 'ai.vector_db' },
      { ref: 'worker', labelPl: 'Worker Chunking & Embed', labelEn: 'Embedding Worker', subtitlePl: 'ETL 512t + Upsert', subtitleEn: 'ETL 512t + Upsert', role: 'worker', domainKind: 'worker', layerIndex: 3, orderInLayer: 2, sectionId: 'sec_data', preferredShapeId: 'ai.embedding_worker' },
      { ref: 'otel', labelPl: 'Telemetria OTel', labelEn: 'OTel Observability', subtitlePl: 'Traces · Tokens · Latency', subtitleEn: 'Traces · Tokens · Latency', role: 'monitoring', domainKind: 'monitoring', layerIndex: 4, orderInLayer: 1, sectionId: 'sec_data', preferredShapeId: 'sec.otel_collector' },
    ],
    edges: [
      { fromRef: 'ui', toRef: 'gw', labelPl: 'Prompt HTTPS', labelEn: 'HTTPS Prompt', styleVariant: 'primary' },
      { fromRef: 'gw', toRef: 'loop', labelPl: 'Start Run', labelEn: 'Dispatch Run', styleVariant: 'primary' },
      { fromRef: 'loop', toRef: 'router', labelPl: 'Wnioskowanie', labelEn: 'Inference', styleVariant: 'primary' },
      { fromRef: 'loop', toRef: 'mcp', labelPl: 'Wywołanie Tool', labelEn: 'Tool Call', styleVariant: 'secondary' },
      { fromRef: 'router', toRef: 'cache', labelPl: 'Lookup', labelEn: 'Lookup', dashed: true, styleVariant: 'async' },
      { fromRef: 'mcp', toRef: 'vdb', labelPl: 'Top-K Cosine', labelEn: 'Top-K Cosine', styleVariant: 'data' },
      { fromRef: 'worker', toRef: 'vdb', labelPl: 'Upsert Wektorów', labelEn: 'Upsert Vectors', styleVariant: 'data' },
      { fromRef: 'router', toRef: 'otel', labelPl: 'Metryki LLM', labelEn: 'LLM Traces', dashed: true, styleVariant: 'secondary' },
    ],
  },
  {
    id: 'bp.saas_cloud_arch',
    domain: 'architecture',
    keywords: ['saas', 'cloud', 'mikroserwis', 'microservice', 'backend', 'api', 'system', 'architektura', 'architecture', 'redis', 'postgres'],
    titlePl: 'Architektura Produkcyjna SaaS Cloud',
    titleEn: 'Production SaaS Cloud Architecture',
    summaryPl: 'Wielowarstwowa architektura SaaS z CDN, WAF, API Gateway, mikroserwisami, kolejką zdarzeń, bazą PostgreSQL, Redis i monitoringiem.',
    summaryEn: 'Multi-tier SaaS architecture with CDN, WAF, API Gateway, microservices, async queue, PostgreSQL, Redis, and observability.',
    sections: [
      { id: 'sec_edge', titlePl: 'Brzeg i Bezpieczeństwo', titleEn: 'Edge & Security', role: 'tier', nodeRefs: ['cdn', 'waf', 'gw'], accentColor: '#1971c2' },
      { id: 'sec_compute', titlePl: 'Warstwa Aplikacji', titleEn: 'Application Compute', role: 'tier', nodeRefs: ['core', 'worker', 'queue'], accentColor: '#6965db' },
      { id: 'sec_persist', titlePl: 'Dane i Obserwowalność', titleEn: 'Data & Observability', role: 'tier', nodeRefs: ['db', 'cache', 'mon'], accentColor: '#0ca678' },
    ],
    nodes: [
      { ref: 'cdn', labelPl: 'CDN & Edge PoP', labelEn: 'CDN & Edge PoP', subtitlePl: 'Static Assets + TLS', subtitleEn: 'Static Assets + TLS', role: 'edge', domainKind: 'cdn', layerIndex: 0, orderInLayer: 0, sectionId: 'sec_edge', preferredShapeId: 'arch.cdn' },
      { ref: 'waf', labelPl: 'WAF / Firewall', labelEn: 'WAF / Firewall', subtitlePl: 'DDoS + Bot Protection', subtitleEn: 'DDoS + Bot Protection', role: 'security', domainKind: 'security', layerIndex: 1, orderInLayer: 0, sectionId: 'sec_edge', preferredShapeId: 'sec.firewall' },
      { ref: 'gw', labelPl: 'API Gateway', labelEn: 'API Gateway', subtitlePl: 'JWT + Rate Limiting', subtitleEn: 'JWT + Rate Limiting', role: 'gateway', domainKind: 'gateway', layerIndex: 2, orderInLayer: 0, sectionId: 'sec_edge', preferredShapeId: 'arch.api_gateway' },
      { ref: 'core', labelPl: 'Core API Service', labelEn: 'Core API Service', subtitlePl: 'REST / GraphQL · Auto-scale', subtitleEn: 'REST / GraphQL · Auto-scale', role: 'service', domainKind: 'service', layerIndex: 3, orderInLayer: 0, sectionId: 'sec_compute', preferredShapeId: 'arch.microservice' },
      { ref: 'queue', labelPl: 'Kolejka Zdarzeń', labelEn: 'Event Broker', subtitlePl: 'Kafka / RabbitMQ', subtitleEn: 'Kafka / RabbitMQ', role: 'broker', domainKind: 'queue', layerIndex: 3, orderInLayer: 1, sectionId: 'sec_compute', preferredShapeId: 'arch.kafka_topic' },
      { ref: 'worker', labelPl: 'Async Worker', labelEn: 'Async Worker', subtitlePl: 'Jobs · Webhooks · PDF', subtitleEn: 'Jobs · Webhooks · PDF', role: 'worker', domainKind: 'worker', layerIndex: 4, orderInLayer: 1, sectionId: 'sec_compute', preferredShapeId: 'arch.worker' },
      { ref: 'db', labelPl: 'PostgreSQL Primary', labelEn: 'PostgreSQL Primary', subtitlePl: 'Multi-AZ + Read Replica', subtitleEn: 'Multi-AZ + Read Replica', role: 'database', domainKind: 'database', layerIndex: 4, orderInLayer: 0, sectionId: 'sec_persist', preferredShapeId: 'arch.relational_db' },
      { ref: 'cache', labelPl: 'Redis Cluster', labelEn: 'Redis Cluster', subtitlePl: 'Session & Hot Cache', subtitleEn: 'Session & Hot Cache', role: 'cache', domainKind: 'cache', layerIndex: 4, orderInLayer: 2, sectionId: 'sec_persist', preferredShapeId: 'arch.cache' },
      { ref: 'mon', labelPl: 'Monitoring & Alerts', labelEn: 'Monitoring & Alerts', subtitlePl: 'Prometheus + Grafana', subtitleEn: 'Prometheus + Grafana', role: 'monitoring', domainKind: 'monitoring', layerIndex: 5, orderInLayer: 0, sectionId: 'sec_persist', preferredShapeId: 'arch.monitoring' },
    ],
    edges: [
      { fromRef: 'cdn', toRef: 'waf', labelPl: 'HTTPS', labelEn: 'HTTPS', styleVariant: 'primary' },
      { fromRef: 'waf', toRef: 'gw', labelPl: 'Filtered', labelEn: 'Filtered', styleVariant: 'primary' },
      { fromRef: 'gw', toRef: 'core', labelPl: 'gRPC / REST', labelEn: 'gRPC / REST', styleVariant: 'primary' },
      { fromRef: 'core', toRef: 'db', labelPl: 'SQL Pool', labelEn: 'SQL Pool', styleVariant: 'data' },
      { fromRef: 'core', toRef: 'cache', labelPl: 'TTL Cache', labelEn: 'TTL Cache', dashed: true, styleVariant: 'async' },
      { fromRef: 'core', toRef: 'queue', labelPl: 'Publish Event', labelEn: 'Publish Event', dashed: true, styleVariant: 'async' },
      { fromRef: 'queue', toRef: 'worker', labelPl: 'Consume', labelEn: 'Consume', styleVariant: 'async' },
      { fromRef: 'core', toRef: 'mon', labelPl: 'OTel Traces', labelEn: 'OTel Traces', dashed: true, styleVariant: 'secondary' },
    ],
  },
  {
    id: 'bp.ecommerce_saga',
    domain: 'architecture',
    keywords: ['ecommerce', 'e-commerce', 'sklep', 'zamówienia', 'order', 'payment', 'płatność', 'stripe', 'checkout', 'saga'],
    titlePl: 'Platforma E-Commerce & Checkout Saga',
    titleEn: 'E-Commerce Checkout & Saga Architecture',
    summaryPl: 'Przepływ zakupowy od frontu przez koszyk, płatności, magazyn i powiadomienia z wzorcem Transactional Outbox.',
    summaryEn: 'Checkout flow from storefront through order service, outbox event bus, payments, inventory, and notifications.',
    sections: [
      { id: 'sec_front', titlePl: 'Sklep i API', titleEn: 'Storefront & API', role: 'tier', nodeRefs: ['web', 'gw', 'orders'], accentColor: '#6965db' },
      { id: 'sec_saga', titlePl: 'Orkiestracja Zdarzeń', titleEn: 'Event Saga', role: 'tier', nodeRefs: ['outbox', 'bus', 'pay', 'notif'], accentColor: '#d97706' },
    ],
    nodes: [
      { ref: 'web', labelPl: 'Sklep Web / Mobile', labelEn: 'Web / Mobile Storefront', subtitlePl: 'Koszyk i Checkout', subtitleEn: 'Cart & Checkout UI', role: 'client', domainKind: 'client', layerIndex: 0, orderInLayer: 0, sectionId: 'sec_front', preferredShapeId: 'c4.web_app' },
      { ref: 'gw', labelPl: 'Checkout Gateway', labelEn: 'Checkout Gateway', subtitlePl: 'Rate Limit + Idempotency', subtitleEn: 'Rate Limit + Idempotency', role: 'gateway', domainKind: 'gateway', layerIndex: 1, orderInLayer: 0, sectionId: 'sec_front', preferredShapeId: 'arch.api_gateway' },
      { ref: 'orders', labelPl: 'Tabela Orders', labelEn: 'Orders Table', subtitlePl: 'Stan zamówienia i kwoty', subtitleEn: 'Order State & Totals', role: 'database', domainKind: 'erd_table', layerIndex: 2, orderInLayer: 0, sectionId: 'sec_front', preferredShapeId: 'erd.orders' },
      { ref: 'outbox', labelPl: 'Outbox Events', labelEn: 'Outbox Events', subtitlePl: 'Gwarancja At-Least-Once', subtitleEn: 'At-Least-Once Guarantee', role: 'outbox', domainKind: 'erd_table', layerIndex: 3, orderInLayer: 0, sectionId: 'sec_saga', preferredShapeId: 'erd.outbox_events' },
      { ref: 'bus', labelPl: 'Event Bus', labelEn: 'Event Bus', subtitlePl: 'order.created / paid', subtitleEn: 'order.created / paid', role: 'broker', domainKind: 'queue', layerIndex: 4, orderInLayer: 0, sectionId: 'sec_saga', preferredShapeId: 'arch.event_bus' },
      { ref: 'pay', labelPl: 'Payment Gateway', labelEn: 'Payment Gateway', subtitlePl: 'Stripe / BLIK / Webhook', subtitleEn: 'Stripe / Webhook', role: 'payment', domainKind: 'payment', layerIndex: 5, orderInLayer: 0, sectionId: 'sec_saga', preferredShapeId: 'arch.payment_gateway' },
      { ref: 'notif', labelPl: 'Powiadomienia', labelEn: 'Notifications', subtitlePl: 'Email + Push potwierdzenie', subtitleEn: 'Email + Push Receipt', role: 'notification', domainKind: 'notification', layerIndex: 5, orderInLayer: 1, sectionId: 'sec_saga', preferredShapeId: 'arch.notification' },
    ],
    edges: [
      { fromRef: 'web', toRef: 'gw', labelPl: 'POST /checkout', labelEn: 'POST /checkout', styleVariant: 'primary' },
      { fromRef: 'gw', toRef: 'orders', labelPl: 'Zapis TX', labelEn: 'Write TX', styleVariant: 'data' },
      { fromRef: 'orders', toRef: 'outbox', labelPl: 'Same TX', labelEn: 'Same TX', styleVariant: 'data' },
      { fromRef: 'outbox', toRef: 'bus', labelPl: 'Publish', labelEn: 'Publish', dashed: true, styleVariant: 'async' },
      { fromRef: 'bus', toRef: 'pay', labelPl: 'Charge', labelEn: 'Charge', styleVariant: 'primary' },
      { fromRef: 'bus', toRef: 'notif', labelPl: 'Receipt', labelEn: 'Receipt', dashed: true, styleVariant: 'async' },
    ],
  },
  {
    id: 'bp.security_oauth',
    domain: 'security_threat',
    keywords: ['oauth', 'auth', 'logowanie', 'login', 'jwt', 'security', 'bezpieczeństwo', 'zero-trust', 'pkce', 'sso', 'rbac'],
    titlePl: 'Bezpieczne Uwierzytelnianie OAuth2 + PKCE & Zero Trust',
    titleEn: 'OAuth2 + PKCE & Zero Trust Auth Flow',
    summaryPl: 'Bezpieczny przepływ autoryzacji z PKCE, Identity Provider, rotacją tokenów JWT, sejfem sekretów oraz walidacją na API Gateway.',
    summaryEn: 'Secure authorization flow with PKCE, Identity Provider, JWT token verification, secrets vault, and gateway enforcement.',
    sections: [
      { id: 'sec_client', titlePl: 'Klient i Tożsamość', titleEn: 'Client & Identity', role: 'tier', nodeRefs: ['spa', 'idp', 'pkce'], accentColor: '#4338ca' },
      { id: 'sec_enforce', titlePl: 'Weryfikacja i Dane', titleEn: 'Enforcement & Storage', role: 'tier', nodeRefs: ['gw', 'jwt', 'vault', 'users'], accentColor: '#e03131' },
    ],
    nodes: [
      { ref: 'spa', labelPl: 'Aplikacja Klienta', labelEn: 'Client Application', subtitlePl: 'SPA / Mobile App', subtitleEn: 'SPA / Mobile App', role: 'client', domainKind: 'client', layerIndex: 0, orderInLayer: 0, sectionId: 'sec_client', preferredShapeId: 'c4.web_app' },
      { ref: 'pkce', labelPl: 'OAuth2 + PKCE', labelEn: 'OAuth2 + PKCE', subtitlePl: 'Code Verifier S256', subtitleEn: 'Code Verifier S256', role: 'protocol', domainKind: 'security', layerIndex: 1, orderInLayer: 1, sectionId: 'sec_client', preferredShapeId: 'sec.oauth_pkce' },
      { ref: 'idp', labelPl: 'Identity Provider', labelEn: 'Identity Provider', subtitlePl: 'OIDC · MFA · SSO', subtitleEn: 'OIDC · MFA · SSO', role: 'idp', domainKind: 'security', layerIndex: 1, orderInLayer: 0, sectionId: 'sec_client', preferredShapeId: 'arch.idp' },
      { ref: 'gw', labelPl: 'Zero-Trust Gateway', labelEn: 'Zero-Trust Gateway', subtitlePl: 'WAF + JWT Verify', subtitleEn: 'WAF + JWT Verify', role: 'gateway', domainKind: 'gateway', layerIndex: 2, orderInLayer: 0, sectionId: 'sec_enforce', preferredShapeId: 'arch.api_gateway' },
      { ref: 'jwt', labelPl: 'Token JWT', labelEn: 'JWT Token Spec', subtitlePl: 'Header · Claims · RS256', subtitleEn: 'Header · Claims · RS256', role: 'token', domainKind: 'security', layerIndex: 2, orderInLayer: 1, sectionId: 'sec_enforce', preferredShapeId: 'sec.jwt_structure' },
      { ref: 'vault', labelPl: 'Secrets & KMS', labelEn: 'Secrets & KMS', subtitlePl: 'Rotacja kluczy JWKS', subtitleEn: 'JWKS Key Rotation', role: 'vault', domainKind: 'security', layerIndex: 3, orderInLayer: 1, sectionId: 'sec_enforce', preferredShapeId: 'sec.secrets_vault' },
      { ref: 'users', labelPl: 'Baza Users & Roles', labelEn: 'Users & Roles DB', subtitlePl: 'RBAC + Audit Log', subtitleEn: 'RBAC + Audit Log', role: 'database', domainKind: 'erd_table', layerIndex: 3, orderInLayer: 0, sectionId: 'sec_enforce', preferredShapeId: 'erd.users' },
    ],
    edges: [
      { fromRef: 'spa', toRef: 'pkce', labelPl: '1. Auth Challenge', labelEn: '1. Auth Challenge', styleVariant: 'primary' },
      { fromRef: 'pkce', toRef: 'idp', labelPl: '2. Code + Verifier', labelEn: '2. Code + Verifier', styleVariant: 'primary' },
      { fromRef: 'idp', toRef: 'jwt', labelPl: '3. Issue JWT', labelEn: '3. Issue JWT', dashed: true, styleVariant: 'async' },
      { fromRef: 'spa', toRef: 'gw', labelPl: '4. Bearer Token', labelEn: '4. Bearer Token', styleVariant: 'primary' },
      { fromRef: 'gw', toRef: 'vault', labelPl: 'JWKS Verify', labelEn: 'JWKS Verify', dashed: true, styleVariant: 'secondary' },
      { fromRef: 'gw', toRef: 'users', labelPl: 'Check RBAC', labelEn: 'Check RBAC', styleVariant: 'data' },
    ],
  },
  {
    id: 'bp.erd_saas',
    domain: 'erd',
    keywords: ['erd', 'baza', 'database', 'sql', 'postgres', 'schema', 'schemat', 'tabele', 'relacje', 'model danych'],
    titlePl: 'Model Danych ERD (Multi-Tenant SaaS)',
    titleEn: 'Multi-Tenant SaaS ERD Schema',
    summaryPl: 'Relacyjny schemat bazy danych obejmujący organizacje, członków, użytkowników, projekty, zadania i logi audytowe.',
    summaryEn: 'Relational database schema covering organizations, memberships, users, projects, tasks, and audit logs.',
    sections: [
      { id: 'sec_iam', titlePl: 'Konta i Organizacje', titleEn: 'Accounts & Tenancy', role: 'tier', nodeRefs: ['org', 'mem', 'usr'], accentColor: '#0ca678' },
      { id: 'sec_work', titlePl: 'Zasoby Domenowe', titleEn: 'Domain Entities', role: 'tier', nodeRefs: ['prj', 'tsk', 'aud'], accentColor: '#1971c2' },
    ],
    nodes: [
      { ref: 'org', labelPl: 'organizations', labelEn: 'organizations', role: 'table', domainKind: 'erd_table', layerIndex: 0, orderInLayer: 0, sectionId: 'sec_iam', preferredShapeId: 'erd.organizations' },
      { ref: 'mem', labelPl: 'memberships', labelEn: 'memberships', role: 'join_table', domainKind: 'erd_table', layerIndex: 1, orderInLayer: 0, sectionId: 'sec_iam', preferredShapeId: 'erd.memberships' },
      { ref: 'usr', labelPl: 'users', labelEn: 'users', role: 'table', domainKind: 'erd_table', layerIndex: 2, orderInLayer: 0, sectionId: 'sec_iam', preferredShapeId: 'erd.users' },
      { ref: 'prj', labelPl: 'projects', labelEn: 'projects', role: 'table', domainKind: 'erd_table', layerIndex: 1, orderInLayer: 1, sectionId: 'sec_work', preferredShapeId: 'erd.projects' },
      { ref: 'tsk', labelPl: 'tasks', labelEn: 'tasks', role: 'table', domainKind: 'erd_table', layerIndex: 2, orderInLayer: 1, sectionId: 'sec_work', preferredShapeId: 'erd.tasks' },
      { ref: 'aud', labelPl: 'audit_logs', labelEn: 'audit_logs', role: 'table', domainKind: 'erd_table', layerIndex: 2, orderInLayer: 2, sectionId: 'sec_work', preferredShapeId: 'erd.audit_logs' },
    ],
    edges: [
      { fromRef: 'org', toRef: 'mem', labelPl: '1 : N', labelEn: '1 : N', styleVariant: 'data' },
      { fromRef: 'usr', toRef: 'mem', labelPl: '1 : N', labelEn: '1 : N', styleVariant: 'data' },
      { fromRef: 'org', toRef: 'prj', labelPl: '1 : N', labelEn: '1 : N', styleVariant: 'data' },
      { fromRef: 'prj', toRef: 'tsk', labelPl: '1 : N', labelEn: '1 : N', styleVariant: 'data' },
      { fromRef: 'usr', toRef: 'aud', labelPl: '1 : N', labelEn: '1 : N', dashed: true, styleVariant: 'secondary' },
    ],
  },
  {
    id: 'bp.cicd_devops',
    domain: 'flowchart',
    keywords: ['cicd', 'ci/cd', 'deploy', 'kubernetes', 'k8s', 'docker', 'devops', 'release', 'terraform', 'pipeline'],
    titlePl: 'Potok Wdrożeniowy CI/CD & Kubernetes',
    titleEn: 'CI/CD Deployment & Kubernetes Pipeline',
    summaryPl: 'Zautomatyzowany proces od commitu przez testy, obraz OCI, Terraform IaC, rollout Canary w Kubernetes oraz obserwację SLO.',
    summaryEn: 'Automated pipeline from Git commit through tests, OCI registry, Terraform IaC, Kubernetes canary rollout, and SLO telemetry.',
    sections: [
      { id: 'sec_build', titlePl: 'Budowanie i Testy', titleEn: 'Build & Artifact', role: 'tier', nodeRefs: ['pipe', 'reg', 'iac'], accentColor: '#f08c00' },
      { id: 'sec_prod', titlePl: 'Klaster Produkcyjny', titleEn: 'Production Cluster', role: 'tier', nodeRefs: ['flag', 'pod', 'mon', 'alert'], accentColor: '#1971c2' },
    ],
    nodes: [
      { ref: 'pipe', labelPl: 'GitHub Actions CI/CD', labelEn: 'CI/CD Pipeline', subtitlePl: 'Lint -> Unit -> Build', subtitleEn: 'Lint -> Unit -> Build', role: 'pipeline', domainKind: 'flow_step', layerIndex: 0, orderInLayer: 0, sectionId: 'sec_build', preferredShapeId: 'flow.pipeline_cicd' },
      { ref: 'reg', labelPl: 'Container Registry', labelEn: 'Container Registry', subtitlePl: 'Signed OCI + CVE Scan', subtitleEn: 'Signed OCI + CVE Scan', role: 'registry', domainKind: 'storage', layerIndex: 1, orderInLayer: 0, sectionId: 'sec_build', preferredShapeId: 'arch.container_registry' },
      { ref: 'iac', labelPl: 'Terraform IaC', labelEn: 'Terraform IaC', subtitlePl: 'Plan & Apply Infra', subtitleEn: 'Plan & Apply Infra', role: 'iac', domainKind: 'devops', layerIndex: 1, orderInLayer: 1, sectionId: 'sec_build', preferredShapeId: 'arch.terraform' },
      { ref: 'flag', labelPl: 'Canary / Feature Flags', labelEn: 'Canary Rollout', subtitlePl: '10% -> 50% -> 100%', subtitleEn: '10% -> 50% -> 100%', role: 'rollout', domainKind: 'security', layerIndex: 2, orderInLayer: 0, sectionId: 'sec_prod', preferredShapeId: 'sec.feature_flag' },
      { ref: 'pod', labelPl: 'Kubernetes Pods', labelEn: 'Kubernetes Pods', subtitlePl: 'HPA + Envoy Sidecar', subtitleEn: 'HPA + Envoy Sidecar', role: 'runtime', domainKind: 'compute', layerIndex: 3, orderInLayer: 0, sectionId: 'sec_prod', preferredShapeId: 'arch.k8s_pod' },
      { ref: 'mon', labelPl: 'Grafana & OTel', labelEn: 'Grafana & OTel', subtitlePl: 'Latency p99 & Errors', subtitleEn: 'Latency p99 & Errors', role: 'monitoring', domainKind: 'monitoring', layerIndex: 4, orderInLayer: 0, sectionId: 'sec_prod', preferredShapeId: 'sec.grafana_panel' },
      { ref: 'alert', labelPl: 'Alertmanager', labelEn: 'Alertmanager', subtitlePl: 'Auto-Rollback przy 5xx', subtitleEn: 'Auto-Rollback on 5xx', role: 'alerting', domainKind: 'monitoring', layerIndex: 4, orderInLayer: 1, sectionId: 'sec_prod', preferredShapeId: 'sec.alertmanager' },
    ],
    edges: [
      { fromRef: 'pipe', toRef: 'reg', labelPl: 'Push OCI', labelEn: 'Push OCI', styleVariant: 'primary' },
      { fromRef: 'pipe', toRef: 'iac', labelPl: 'Apply State', labelEn: 'Apply State', dashed: true, styleVariant: 'secondary' },
      { fromRef: 'reg', toRef: 'flag', labelPl: 'Deploy v2', labelEn: 'Deploy v2', styleVariant: 'primary' },
      { fromRef: 'iac', toRef: 'pod', labelPl: 'Provision', labelEn: 'Provision', styleVariant: 'secondary' },
      { fromRef: 'flag', toRef: 'pod', labelPl: 'Route Traffic', labelEn: 'Route Traffic', styleVariant: 'primary' },
      { fromRef: 'pod', toRef: 'mon', labelPl: 'Metrics', labelEn: 'Metrics', styleVariant: 'data' },
      { fromRef: 'mon', toRef: 'alert', labelPl: 'SLO Breach', labelEn: 'SLO Breach', dashed: true, styleVariant: 'error' },
    ],
  },
  {
    id: 'bp.flowchart_resilience',
    domain: 'flowchart',
    keywords: ['flowchart', 'proces', 'process', 'workflow', 'algorytm', 'decyzja', 'decision', 'kroki', 'steps', 'flow', 'błąd', 'retry'],
    titlePl: 'Schemat Przepływu Procesu i Obsługi Błędów',
    titleEn: 'Process Flowchart & Error Handling',
    summaryPl: 'Czytelny schemat kroków procesu od wejścia, przez walidację i decyzję warunkową, aż po sukces lub ścieżkę ponawiania z backoffem.',
    summaryEn: 'Structured process flowchart from entry through validation, decision branching, success completion, and retry-with-backoff error handling.',
    sections: [
      { id: 'sec_main', titlePl: 'Główny Przepływ Procesu', titleEn: 'Primary Process Flow', role: 'tier', nodeRefs: ['start', 'input', 'proc', 'dec', 'ok'], accentColor: '#f08c00' },
      { id: 'sec_err', titlePl: 'Ścieżka Odporności', titleEn: 'Resilience & Recovery', role: 'tier', nodeRefs: ['retry', 'err'], accentColor: '#e03131' },
    ],
    nodes: [
      { ref: 'start', labelPl: 'Start Procesu', labelEn: 'Process Start', subtitlePl: 'Trigger / Request', subtitleEn: 'Trigger / Request', role: 'start', domainKind: 'flow_step', layerIndex: 0, orderInLayer: 0, sectionId: 'sec_main', preferredShapeId: 'flow.start' },
      { ref: 'input', labelPl: 'Walidacja Danych', labelEn: 'Validate Input', subtitlePl: 'Schema & Auth', subtitleEn: 'Schema & Auth', role: 'io', domainKind: 'flow_step', layerIndex: 1, orderInLayer: 0, sectionId: 'sec_main', preferredShapeId: 'flow.io' },
      { ref: 'proc', labelPl: 'Wykonanie Operacji', labelEn: 'Execute Business Step', subtitlePl: 'Przetwarzanie logiki', subtitleEn: 'Core Logic Processing', role: 'process', domainKind: 'flow_step', layerIndex: 2, orderInLayer: 0, sectionId: 'sec_main', preferredShapeId: 'flow.process' },
      { ref: 'dec', labelPl: 'Czy operacja OK?', labelEn: 'Operation Succeeded?', role: 'decision', domainKind: 'flow_step', layerIndex: 3, orderInLayer: 0, sectionId: 'sec_main', preferredShapeId: 'flow.decision' },
      { ref: 'ok', labelPl: 'Zapis & Sukces', labelEn: 'Commit & Complete', subtitlePl: '200 OK + Audit', subtitleEn: '200 OK + Audit', role: 'end', domainKind: 'flow_step', layerIndex: 4, orderInLayer: 0, sectionId: 'sec_main', preferredShapeId: 'flow.end' },
      { ref: 'retry', labelPl: 'Retry Backoff', labelEn: 'Exponential Retry', subtitlePl: 'Max 4 próby', subtitleEn: 'Max 4 Attempts', role: 'retry', domainKind: 'flow_step', layerIndex: 3, orderInLayer: 1, sectionId: 'sec_err', preferredShapeId: 'flow.retry_backoff' },
      { ref: 'err', labelPl: 'Dead-Letter / Alert', labelEn: 'Dead-Letter / Alert', subtitlePl: 'Log błędu + powiadomienie', subtitleEn: 'Log Error + Notify', role: 'error', domainKind: 'flow_step', layerIndex: 4, orderInLayer: 1, sectionId: 'sec_err', preferredShapeId: 'flow.error' },
    ],
    edges: [
      { fromRef: 'start', toRef: 'input', labelPl: 'Start', labelEn: 'Start', styleVariant: 'primary' },
      { fromRef: 'input', toRef: 'proc', labelPl: 'Valid', labelEn: 'Valid', styleVariant: 'primary' },
      { fromRef: 'proc', toRef: 'dec', labelPl: 'Result', labelEn: 'Result', styleVariant: 'primary' },
      { fromRef: 'dec', toRef: 'ok', labelPl: 'Tak', labelEn: 'Yes', styleVariant: 'primary' },
      { fromRef: 'dec', toRef: 'retry', labelPl: 'Nie', labelEn: 'No', styleVariant: 'error' },
      { fromRef: 'retry', toRef: 'proc', labelPl: 'Ponów', labelEn: 'Retry', dashed: true, styleVariant: 'async' },
      { fromRef: 'retry', toRef: 'err', labelPl: 'Limit', labelEn: 'Max Retries', dashed: true, styleVariant: 'error' },
    ],
  },
  {
    id: 'bp.analytics_chart',
    domain: 'dashboard',
    keywords: ['wykres', 'wykresu', 'wykresy', 'wykresik', 'chart', 'bar', 'line', 'pie', 'histogram', 'słupkowy', 'slupkowy', 'liniowy', 'kołowy', 'kolowy', 'q1-q4', 'przychód', 'sprzedaż', 'statystyki', 'wzrost'],
    titlePl: 'Wykres Analityczny i Metryki KPI',
    titleEn: 'Analytics Chart & KPI Visualization',
    summaryPl: 'Czytelna wizualizacja wykresów trendu i słupków wraz z kartami kluczowych wskaźników oraz tabelą danych źródłowych.',
    summaryEn: 'Clean visual trend & bar chart composition paired with executive KPI summary tiles and a source data table.',
    sections: [
      { id: 'sec_chart', titlePl: 'Wizualizacja Danych i Wykres', titleEn: 'Data Chart & Metrics', role: 'container', nodeRefs: ['main_chart', 'bar_chart', 'kpi_total', 'data_tbl'], accentColor: '#6965db' },
    ],
    nodes: [
      { ref: 'main_chart', labelPl: 'Wykres Wzrostu (Q1–Q4)', labelEn: 'Growth Trend Chart (Q1–Q4)', subtitlePl: 'Q1: 42k · Q2: 68k · Q3: 89k · Q4: 128k', subtitleEn: 'Q1: 42k · Q2: 68k · Q3: 89k · Q4: 128k', role: 'chart', domainKind: 'chart', layerIndex: 0, orderInLayer: 0, sectionId: 'sec_chart', preferredShapeId: 'ui.line_chart' },
      { ref: 'bar_chart', labelPl: 'Wykres Słupkowy Kategorii', labelEn: 'Category Bar Breakdown', subtitlePl: 'Produkt A 46% · Produkt B 32% · Inne 22%', subtitleEn: 'Product A 46% · Product B 32% · Other 22%', role: 'chart', domainKind: 'chart', layerIndex: 0, orderInLayer: 1, sectionId: 'sec_chart', preferredShapeId: 'ui.line_chart' },
      { ref: 'kpi_total', labelPl: 'Suma i Dynamika', labelEn: 'Total & Growth Rate', role: 'kpi', domainKind: 'dashboard_widget', layerIndex: 1, orderInLayer: 0, sectionId: 'sec_chart', preferredShapeId: 'ui.kpi_card', propsHint: { value: '327 000 zł', delta: '+28.4% YoY', positive: true } },
      { ref: 'data_tbl', labelPl: 'Tabela Serii Danych', labelEn: 'Series Data Table', role: 'table', domainKind: 'ui_component', layerIndex: 1, orderInLayer: 1, sectionId: 'sec_chart', preferredShapeId: 'ui.data_table' },
    ],
    edges: [],
  },
  {
    id: 'bp.saas_dashboard',
    domain: 'dashboard',
    keywords: ['dashboard', 'ui', 'wireframe', 'panel', 'makieta', 'frontend', 'ekran', 'kpi', 'analytics', 'mockup', 'ux'],
    titlePl: 'Makieta Panelu SaaS & Dashboard KPI',
    titleEn: 'SaaS Analytics Dashboard Mockup',
    summaryPl: 'Kompletna makieta aplikacji webowej zawierająca nawigację, panel boczny, karty KPI, wykres trendu oraz tabelę rekordów.',
    summaryEn: 'Complete web application wireframe including navbar, sidebar navigation, KPI cards, trend chart, and data table.',
    sections: [
      { id: 'sec_shell', titlePl: 'Szkielet Aplikacji UI', titleEn: 'Application UI Shell', role: 'container', nodeRefs: ['nav', 'side', 'kpi1', 'kpi2', 'chart', 'table'], accentColor: '#6965db' },
    ],
    nodes: [
      { ref: 'nav', labelPl: 'ExcaliSaaS Studio', labelEn: 'SaaS Control Bar', role: 'navbar', domainKind: 'ui_component', layerIndex: 0, orderInLayer: 0, sectionId: 'sec_shell', preferredShapeId: 'ui.navbar' },
      { ref: 'side', labelPl: 'Nawigacja', labelEn: 'Workspace Nav', role: 'sidebar', domainKind: 'ui_component', layerIndex: 1, orderInLayer: 0, sectionId: 'sec_shell', preferredShapeId: 'ui.sidebar' },
      { ref: 'kpi1', labelPl: 'Przychód MRR', labelEn: 'Monthly Recurring Rev', role: 'kpi', domainKind: 'dashboard_widget', layerIndex: 1, orderInLayer: 1, sectionId: 'sec_shell', preferredShapeId: 'ui.kpi_card', propsHint: { value: '128 400 zł', delta: '+24.1% MoM', positive: true } },
      { ref: 'kpi2', labelPl: 'Aktywni Użytkownicy', labelEn: 'Active Teams', role: 'kpi', domainKind: 'dashboard_widget', layerIndex: 1, orderInLayer: 2, sectionId: 'sec_shell', preferredShapeId: 'ui.kpi_card', propsHint: { value: '4 892', delta: '+12.8% MoM', positive: true } },
      { ref: 'chart', labelPl: 'Wzrost Konwersji', labelEn: 'Conversion Growth', role: 'chart', domainKind: 'ui_component', layerIndex: 2, orderInLayer: 1, sectionId: 'sec_shell', preferredShapeId: 'ui.line_chart' },
      { ref: 'table', labelPl: 'Ostatnie Wdrożenia', labelEn: 'Recent Workspaces', role: 'table', domainKind: 'ui_component', layerIndex: 2, orderInLayer: 2, sectionId: 'sec_shell', preferredShapeId: 'ui.data_table' },
    ],
    edges: [],
  },
  {
    id: 'bp.data_pipeline',
    domain: 'data_pipeline',
    keywords: ['data', 'etl', 'elt', 'lakehouse', 'bigquery', 'spark', 'analytics', 'hurtownia', 'warehouse', 'stream', 'medallion'],
    titlePl: 'Pipeline Danych & Architektura Lakehouse',
    titleEn: 'Data Pipeline & Medallion Lakehouse',
    summaryPl: 'Przepływ danych od źródeł strumieniowych i bazowych przez warstwę Bronze/Silver/Gold aż po dashboardy BI i ML.',
    summaryEn: 'Data ingestion pipeline from CDC/streams through Bronze/Silver/Gold medallion layers to BI dashboards and ML.',
    sections: [
      { id: 'sec_ingest', titlePl: 'Źródła i Ingestia', titleEn: 'Sources & Ingestion', role: 'tier', nodeRefs: ['src', 'kafka', 'bucket'], accentColor: '#0284c7' },
      { id: 'sec_transform', titlePl: 'Transformacje & Lakehouse', titleEn: 'Transform & Serve', role: 'tier', nodeRefs: ['worker', 'dwh', 'bi'], accentColor: '#0f766e' },
    ],
    nodes: [
      { ref: 'src', labelPl: 'Baza Transakcyjna CDC', labelEn: 'Transactional CDC DB', subtitlePl: 'Debezium Stream', subtitleEn: 'Debezium Stream', role: 'source', domainKind: 'database', layerIndex: 0, orderInLayer: 0, sectionId: 'sec_ingest', preferredShapeId: 'arch.relational_db' },
      { ref: 'kafka', labelPl: 'Strumień Kafka', labelEn: 'Kafka Ingestion Bus', subtitlePl: 'Raw Events · 12p', subtitleEn: 'Raw Events · 12p', role: 'stream', domainKind: 'queue', layerIndex: 1, orderInLayer: 0, sectionId: 'sec_ingest', preferredShapeId: 'arch.kafka_topic' },
      { ref: 'bucket', labelPl: 'Bronze Object Lake', labelEn: 'Bronze Object Lake', subtitlePl: 'Parquet / Iceberg', subtitleEn: 'Parquet / Iceberg', role: 'storage', domainKind: 'storage', layerIndex: 2, orderInLayer: 0, sectionId: 'sec_ingest', preferredShapeId: 'arch.object_storage' },
      { ref: 'worker', labelPl: 'dbt / Spark Transform', labelEn: 'dbt / Spark Transform', subtitlePl: 'Silver Clean & Dedupe', subtitleEn: 'Silver Clean & Dedupe', role: 'transform', domainKind: 'worker', layerIndex: 3, orderInLayer: 0, sectionId: 'sec_transform', preferredShapeId: 'arch.worker' },
      { ref: 'dwh', labelPl: 'Gold Data Warehouse', labelEn: 'Gold Data Warehouse', subtitlePl: 'BigQuery / Snowflake', subtitleEn: 'BigQuery / Snowflake', role: 'warehouse', domainKind: 'database', layerIndex: 4, orderInLayer: 0, sectionId: 'sec_transform', preferredShapeId: 'arch.relational_db' },
      { ref: 'bi', labelPl: 'Panele BI & KPI', labelEn: 'BI Analytics & KPI', subtitlePl: 'Raporty zarządcze', subtitleEn: 'Executive Dashboards', role: 'bi', domainKind: 'ui_component', layerIndex: 5, orderInLayer: 0, sectionId: 'sec_transform', preferredShapeId: 'sec.grafana_panel' },
    ],
    edges: [
      { fromRef: 'src', toRef: 'kafka', labelPl: 'CDC Stream', labelEn: 'CDC Stream', styleVariant: 'data' },
      { fromRef: 'kafka', toRef: 'bucket', labelPl: 'Land Raw', labelEn: 'Land Raw', styleVariant: 'data' },
      { fromRef: 'bucket', toRef: 'worker', labelPl: 'Batch / Micro', labelEn: 'Batch / Micro', styleVariant: 'primary' },
      { fromRef: 'worker', toRef: 'dwh', labelPl: 'Curated Marts', labelEn: 'Curated Marts', styleVariant: 'data' },
      { fromRef: 'dwh', toRef: 'bi', labelPl: 'Query', labelEn: 'Query', styleVariant: 'primary' },
    ],
  },
  {
    id: 'bp.kanban_roadmap',
    domain: 'kanban',
    keywords: ['kanban', 'roadmap', 'sprint', 'plan', 'zadania', 'tasks', 'harmonogram', 'timeline', 'q1', 'q2'],
    titlePl: 'Plan Wdrożenia Produktu & Tablica Sprintu',
    titleEn: 'Product Roadmap & Sprint Kanban Board',
    summaryPl: 'Zestawienie osi czasu wdrożenia, tablicy Kanban oraz kluczowych ryzyk i celów produktu.',
    summaryEn: 'Product launch timeline, sprint Kanban board, and key milestone risks and deliverables.',
    sections: [
      { id: 'sec_plan', titlePl: 'Plan Realizacji', titleEn: 'Delivery Plan', role: 'container', nodeRefs: ['timeline', 'kanban', 'note_goal', 'note_risk'], accentColor: '#4f46e5' },
    ],
    nodes: [
      { ref: 'timeline', labelPl: 'Q1 Alpha -> Q2 Beta -> Q3 GA', labelEn: 'Q1 Alpha -> Q2 Beta -> Q3 GA', subtitlePl: 'Discovery | MVP | Scale', subtitleEn: 'Discovery | MVP | Scale', role: 'timeline', domainKind: 'ui_component', layerIndex: 0, orderInLayer: 0, sectionId: 'sec_plan', preferredShapeId: 'ui.roadmap_timeline' },
      { ref: 'kanban', labelPl: 'Tablica Zadań Sprintu', labelEn: 'Sprint Task Board', role: 'kanban', domainKind: 'ui_component', layerIndex: 1, orderInLayer: 0, sectionId: 'sec_plan', preferredShapeId: 'ui.kanban' },
      { ref: 'note_goal', labelPl: 'Cel Produktowy MVP', labelEn: 'MVP Success Criteria', subtitlePl: 'Czas odpowiedzi < 2s\n99.9% dostępności', subtitleEn: 'Response < 2s\n99.9% uptime', role: 'note', domainKind: 'sticky_note', layerIndex: 1, orderInLayer: 1, sectionId: 'sec_plan', preferredShapeId: 'ann.sticky_note' },
      { ref: 'note_risk', labelPl: 'Ryzyka i Blokery', labelEn: 'Key Risks & Mitigations', subtitlePl: 'Migracja danych i limity API', subtitleEn: 'Data migration & API limits', role: 'note', domainKind: 'sticky_note', layerIndex: 1, orderInLayer: 2, sectionId: 'sec_plan', preferredShapeId: 'ann.sticky_note' },
    ],
    edges: [
      { fromRef: 'timeline', toRef: 'kanban', labelPl: 'Iteracje', labelEn: 'Iterations', styleVariant: 'primary' },
    ],
  },
];

function extractExplicitArrowChain(prompt: string): {
  nodes: string[];
  edges: Array<{ from: string; to: string; label?: string }>;
} {
  // Detect patterns like "A -> B -> C" or "User -> API Gateway -> Redis & Postgres"
  const lines = prompt.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const rawNodes: string[] = [];
  const rawEdges: Array<{ from: string; to: string; label?: string }> = [];

  const addNodeName = (name: string): string => {
    const cleaned = name.replace(/^[-*•\d.)\s]+/, '').replace(/["'`]/g, '').trim();
    if (!cleaned || cleaned.length < 2 || cleaned.length > 64) return '';
    if (!rawNodes.some((n) => n.toLowerCase() === cleaned.toLowerCase())) {
      rawNodes.push(cleaned);
    }
    return rawNodes.find((n) => n.toLowerCase() === cleaned.toLowerCase()) ?? cleaned;
  };

  for (const line of lines) {
    if (/->|→|=>/.test(line)) {
      const segments = line.split(/\s*(?:->|→|=>)\s*/).filter(Boolean);
      if (segments.length >= 2 && segments.length <= 10) {
        let prevNames: string[] = [];
        for (const seg of segments) {
          // Handle optional "[label]" or "(label)" at start of segment
          const labelMatch = seg.match(/^\[([^\]]+)\]\s*(.+)$/);
          const edgeLabel = labelMatch ? labelMatch[1].trim() : undefined;
          const targetPart = labelMatch ? labelMatch[2] : seg;
          const subTargets = targetPart.split(/\s*(?:\+|&|\bi\b|\band\b)\s*/i).filter((s) => s.trim().length >= 2);
          const curNames = (subTargets.length > 1 && subTargets.length <= 3 ? subTargets : [targetPart])
            .map(addNodeName)
            .filter(Boolean);

          for (const p of prevNames) {
            for (const c of curNames) {
              if (p !== c) {
                rawEdges.push({ from: p, to: c, label: edgeLabel });
              }
            }
          }
          prevNames = curNames;
        }
      }
    }
  }

  return { nodes: rawNodes, edges: rawEdges };
}

function extractBulletOrCommaEntities(prompt: string): string[] {
  const lines = prompt
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => /^[-*•\d]+[.)]?\s+/.test(l))
    .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter((l) => l.length >= 2 && l.length <= 72);

  if (lines.length >= 2) {
    return lines.slice(0, 12);
  }

  // Try extracting components after "z:" / "with:" / "zawierający:" / "including:"
  const listMatch = prompt.match(/(?:with|including|contains|zawierając[yae]|z|obejmując[yae])\s*:?\s+([^.!?]+)/i);
  if (listMatch) {
    const parts = listMatch[1]
      .split(/\s*(?:,|;|\bi\b|\boraz\b|\band\b|\+)\s*/i)
      .map((s) => s.replace(/^(?:a|an|the|kilka|bazą|kolejką)\s+/i, '').trim())
      .filter((s) => s.length >= 3 && s.length <= 44);
    if (parts.length >= 2) {
      return parts.slice(0, 10);
    }
  }
  return [];
}

function inferShapeIdFromLabel(label: string, domain: DiagramDomainType): {
  shapeId?: string;
  fallbackType: ExecutionPlanNode['fallbackElementType'];
  domainKind: string;
} {
  const lower = label.toLowerCase();
  if (/(user|klient|browser|web|frontend|spa|app|mobile)/i.test(lower)) {
    return { shapeId: /mobile|ios|android/i.test(lower) ? 'ui.mobile_frame' : 'c4.web_app', fallbackType: 'rectangle', domainKind: 'client' };
  }
  if (/(gateway|gw|router|bramk)/i.test(lower)) {
    return { shapeId: /llm|model|ai/i.test(lower) ? 'ai.llm_router' : 'arch.api_gateway', fallbackType: 'rectangle', domainKind: 'gateway' };
  }
  if (/(vector|pgvector|qdrant|pinecone|weaviate|embed)/i.test(lower)) {
    return { shapeId: /worker|chunk/i.test(lower) ? 'ai.embedding_worker' : 'ai.vector_db', fallbackType: 'rectangle', domainKind: 'database' };
  }
  if (/(postgres|mysql|mongo|sql|baza|database|db|tabela|table)/i.test(lower)) {
    return { shapeId: domain === 'erd' ? 'erd.users' : 'arch.relational_db', fallbackType: 'rectangle', domainKind: domain === 'erd' ? 'erd_table' : 'database' };
  }
  if (/(redis|cache|memcache)/i.test(lower)) {
    return { shapeId: 'arch.cache', fallbackType: 'rectangle', domainKind: 'cache' };
  }
  if (/(kafka|rabbit|sqs|queue|kolejk|event|bus|stream|pubsub)/i.test(lower)) {
    return { shapeId: /kafka|stream/i.test(lower) ? 'arch.kafka_topic' : 'arch.event_bus', fallbackType: 'rectangle', domainKind: 'queue' };
  }
  if (/(worker|job|cron|async|etl|spark|dbt)/i.test(lower)) {
    return { shapeId: 'arch.worker', fallbackType: 'rectangle', domainKind: 'worker' };
  }
  if (/(auth|oauth|idp|keycloak|clerk|jwt|login|sso|security|waf|firewall)/i.test(lower)) {
    return { shapeId: /waf|firewall/i.test(lower) ? 'sec.firewall' : /login/i.test(lower) ? 'ui.login_form' : 'arch.idp', fallbackType: 'rectangle', domainKind: 'security' };
  }
  if (/(mcp|agent|llm|ai|gpt|claude|gemini)/i.test(lower)) {
    return { shapeId: /mcp/i.test(lower) ? 'ai.mcp_server' : 'ai.agent_loop', fallbackType: 'rectangle', domainKind: 'ai_agent' };
  }
  if (/(s3|storage|bucket|blob|cdn)/i.test(lower)) {
    return { shapeId: /cdn/i.test(lower) ? 'arch.cdn' : 'arch.object_storage', fallbackType: 'rectangle', domainKind: 'storage' };
  }
  if (/(monitor|grafana|prometheus|otel|log|trace|alert|metric)/i.test(lower)) {
    return { shapeId: /alert/i.test(lower) ? 'sec.alertmanager' : /grafana/i.test(lower) ? 'sec.grafana_panel' : 'sec.otel_collector', fallbackType: 'rectangle', domainKind: 'monitoring' };
  }
  if (/(payment|stripe|blik|billing|płatnoś)/i.test(lower)) {
    return { shapeId: 'arch.payment_gateway', fallbackType: 'rectangle', domainKind: 'payment' };
  }
  if (/(notif|email|sms|push|powiadom)/i.test(lower)) {
    return { shapeId: 'arch.notification', fallbackType: 'rectangle', domainKind: 'notification' };
  }
  if (/(k8s|kubernetes|pod|docker|container)/i.test(lower)) {
    return { shapeId: /docker/i.test(lower) ? 'arch.docker_compose' : 'arch.k8s_pod', fallbackType: 'rectangle', domainKind: 'compute' };
  }
  if (/(decyzj|decision|if |czy |\?)/i.test(lower)) {
    return { shapeId: 'flow.decision', fallbackType: 'diamond', domainKind: 'flow_step' };
  }
  if (/(start|początek|begin)/i.test(lower)) {
    return { shapeId: 'flow.start', fallbackType: 'ellipse', domainKind: 'flow_step' };
  }
  if (/(end|koniec|finish|done)/i.test(lower)) {
    return { shapeId: 'flow.end', fallbackType: 'ellipse', domainKind: 'flow_step' };
  }
  if (/(notatk|note|ryzyk|risk|pomysł|idea|zadani|task|wnios)/i.test(lower) || domain === 'sticky_notes') {
    return { shapeId: 'ann.sticky_note', fallbackType: 'note', domainKind: 'sticky_note' };
  }
  if (/(kpi|metric|chart|wykres|table|tabela|kanban|form)/i.test(lower)) {
    return {
      shapeId: /kpi/i.test(lower) ? 'ui.kpi_card' : /chart|wykres/i.test(lower) ? 'ui.line_chart' : /kanban/i.test(lower) ? 'ui.kanban' : 'ui.data_table',
      fallbackType: 'rectangle',
      domainKind: 'ui_component',
    };
  }
  if (domain === 'flowchart') {
    return { shapeId: 'flow.process', fallbackType: 'rectangle', domainKind: 'flow_step' };
  }
  return { shapeId: 'arch.microservice', fallbackType: 'rectangle', domainKind: 'service' };
}

/**
 * Synthesizes a structured, domain-accurate ExecutionPlan deterministically from user prompt & intent.
 * Used as primary planner offline and as structural backbone / fallback alongside Puter LLM calls.
 */
export function buildDeterministicBlueprint(
  prompt: string,
  domain: DiagramDomainType,
  language: 'pl' | 'en',
  requirementIds: string[],
): BlueprintDraft {
  const lower = prompt.toLowerCase();

  // 1. Check explicit arrow chains first (e.g., "Client -> API Gateway -> Auth & Postgres -> Redis")
  const arrowChain = extractExplicitArrowChain(prompt);
  if (arrowChain.nodes.length >= 2) {
    const nodes: ExecutionPlanNode[] = [];
    const nameToRef = new Map<string, string>();
    const outCounts = new Map<string, number>();

    arrowChain.nodes.forEach((rawName, idx) => {
      const ref = `n${idx + 1}`;
      nameToRef.set(rawName.toLowerCase(), ref);
      const inferred = inferShapeIdFromLabel(rawName, domain);
      nodes.push({
        ref,
        label: rawName,
        role: inferred.domainKind,
        domainKind: inferred.domainKind,
        layerIndex: idx,
        orderInLayer: 0,
        sectionId: 'sec_flow',
        preferredShapeId: inferred.shapeId,
        fallbackElementType: inferred.fallbackType,
        requirementIds,
        operation: 'create',
      });
    });

    // Compute topological layer index from edges
    const adj = new Map<string, string[]>();
    const inDeg = new Map<string, number>();
    nodes.forEach((n) => {
      adj.set(n.ref, []);
      inDeg.set(n.ref, 0);
    });
    const edges: ExecutionPlanEdge[] = [];
    arrowChain.edges.forEach((e, idx) => {
      const fromRef = nameToRef.get(e.from.toLowerCase());
      const toRef = nameToRef.get(e.to.toLowerCase());
      if (!fromRef || !toRef || fromRef === toRef) return;
      adj.get(fromRef)!.push(toRef);
      inDeg.set(toRef, (inDeg.get(toRef) ?? 0) + 1);
      outCounts.set(fromRef, (outCounts.get(fromRef) ?? 0) + 1);
      edges.push({
        ref: `e${idx + 1}`,
        fromRef,
        toRef,
        label: e.label,
        elbowed: true,
        styleVariant: 'primary',
        requirementIds,
      });
    });

    // Longest-path layering on DAG
    const queue = nodes.filter((n) => (inDeg.get(n.ref) ?? 0) === 0).map((n) => n.ref);
    const layerMap = new Map<string, number>();
    queue.forEach((r) => layerMap.set(r, 0));
    let head = 0;
    while (head < queue.length && head < 100) {
      const cur = queue[head++];
      const curL = layerMap.get(cur) ?? 0;
      for (const nxt of adj.get(cur) ?? []) {
        if ((layerMap.get(nxt) ?? -1) < curL + 1) {
          layerMap.set(nxt, curL + 1);
        }
        if (!queue.includes(nxt)) queue.push(nxt);
      }
    }
    const perLayerCount = new Map<number, number>();
    for (const node of nodes) {
      const l = layerMap.get(node.ref) ?? node.layerIndex;
      node.layerIndex = l;
      const ord = perLayerCount.get(l) ?? 0;
      node.orderInLayer = ord;
      perLayerCount.set(l, ord + 1);
    }

    return {
      title: prompt.slice(0, 46).trim() || (language === 'pl' ? 'Diagram Systemowy' : 'System Diagram'),
      summary: language === 'pl'
        ? `Wygenerowano diagram ${nodes.length} komponentów i ${edges.length} połączeń na podstawie jawnej ścieżki użytkownika.`
        : `Generated ${nodes.length} components and ${edges.length} connections from explicit user flow.`,
      sections: [
        {
          id: 'sec_flow',
          title: language === 'pl' ? 'Architektura Przepływu' : 'Flow Architecture',
          role: 'container',
          nodeRefs: nodes.map((n) => n.ref),
          accentColor: '#6965db',
          order: 0,
        },
      ],
      nodes,
      edges,
    };
  }

  // 2. Sticky notes / brainstorm mode
  if (domain === 'sticky_notes') {
    const entities = extractBulletOrCommaEntities(prompt);
    const items = entities.length >= 2
      ? entities
      : language === 'pl'
        ? [
            'Cel główny i wartość biznesowa',
            'Kluczowe komponenty MVP',
            'Zadania wdrożeniowe i priorytety',
            'Potencjalne ryzyka i ograniczenia',
            'Otwarte pytania do zespołu',
            'Kryteria akceptacji i metryki',
          ]
        : [
            'Core Goal & Business Value',
            'Essential MVP Components',
            'Actionable Engineering Tasks',
            'Key Technical Risks & Edge Cases',
            'Open Architecture Questions',
            'Success Metrics & Acceptance',
          ];

    const nodes: ExecutionPlanNode[] = items.map((item, idx) => ({
      ref: `note_${idx + 1}`,
      label: item.split(/[:–—-]/)[0].trim().slice(0, 42),
      subtitle: item.includes(':') ? item.split(':').slice(1).join(':').trim() : item,
      role: 'note',
      domainKind: 'sticky_note',
      layerIndex: Math.floor(idx / 3),
      orderInLayer: idx % 3,
      sectionId: 'sec_notes',
      fallbackElementType: 'note',
      requirementIds,
      operation: 'create',
    }));

    return {
      title: language === 'pl' ? 'Zestaw Notatek AI' : 'AI Notes Board',
      summary: language === 'pl' ? `Przygotowano ${nodes.length} ustrukturyzowanych notatek w ramce.` : `Prepared ${nodes.length} structured sticky notes inside a frame.`,
      sections: [
        {
          id: 'sec_notes',
          title: prompt.slice(0, 38).trim() || (language === 'pl' ? 'Notatki i Pomysły' : 'Notes & Ideas'),
          role: 'container',
          nodeRefs: nodes.map((n) => n.ref),
          accentColor: '#6965db',
          order: 0,
        },
      ],
      nodes,
      edges: [],
    };
  }

  // 3. Extract explicit bullet/comma list for custom topics if user listed concrete components
  const listedEntities = extractBulletOrCommaEntities(prompt);
  if (listedEntities.length >= 3) {
    const nodes: ExecutionPlanNode[] = listedEntities.map((raw, idx) => {
      const inferred = inferShapeIdFromLabel(raw, domain);
      return {
        ref: `n${idx + 1}`,
        label: raw,
        role: inferred.domainKind,
        domainKind: inferred.domainKind,
        layerIndex: idx,
        orderInLayer: 0,
        sectionId: 'sec_main',
        preferredShapeId: inferred.shapeId,
        fallbackElementType: inferred.fallbackType,
        requirementIds,
        operation: 'create',
      };
    });
    const edges: ExecutionPlanEdge[] = [];
    for (let i = 0; i < nodes.length - 1; i += 1) {
      edges.push({
        ref: `e${i + 1}`,
        fromRef: nodes[i].ref,
        toRef: nodes[i + 1].ref,
        elbowed: true,
        styleVariant: 'primary',
        requirementIds,
      });
    }
    return {
      title: prompt.slice(0, 44).trim(),
      summary: language === 'pl'
        ? `Zbudowano diagram dla ${nodes.length} wyspecyfikowanych elementów.`
        : `Built diagram for ${nodes.length} user-specified components.`,
      sections: [
        {
          id: 'sec_main',
          title: prompt.slice(0, 36).trim() || (language === 'pl' ? 'Komponenty Systemu' : 'System Components'),
          role: 'container',
          nodeRefs: nodes.map((n) => n.ref),
          accentColor: '#6965db',
          order: 0,
        },
      ],
      nodes,
      edges,
    };
  }

  // 4. Score rich domain blueprints
  let bestBp = BLUEPRINTS[1]; // default SaaS cloud architecture
  let bestScore = -1;
  for (const bp of BLUEPRINTS) {
    let score = bp.domain === domain ? 3 : 0;
    for (const kw of bp.keywords) {
      if (lower.includes(kw)) score += 2;
    }
    if (score > bestScore) {
      bestScore = score;
      bestBp = bp;
    }
  }

  const isPl = language === 'pl';
  return {
    title: isPl ? bestBp.titlePl : bestBp.titleEn,
    summary: isPl ? bestBp.summaryPl : bestBp.summaryEn,
    sections: bestBp.sections.map((s, idx) => ({
      id: s.id,
      title: isPl ? s.titlePl : s.titleEn,
      role: s.role,
      nodeRefs: [...s.nodeRefs],
      accentColor: s.accentColor,
      order: idx,
    })),
    nodes: bestBp.nodes.map((n) => ({
      ref: n.ref,
      label: isPl ? n.labelPl : n.labelEn,
      subtitle: isPl ? n.subtitlePl : n.subtitleEn,
      role: n.role,
      domainKind: n.domainKind,
      layerIndex: n.layerIndex,
      orderInLayer: n.orderInLayer,
      sectionId: n.sectionId,
      preferredShapeId: n.preferredShapeId,
      fallbackElementType: 'rectangle',
      propsHint: n.propsHint,
      requirementIds,
      operation: 'create',
    })),
    edges: bestBp.edges.map((e, idx) => ({
      ref: `e${idx + 1}`,
      fromRef: e.fromRef,
      toRef: e.toRef,
      label: isPl ? e.labelPl : e.labelEn,
      dashed: e.dashed,
      elbowed: true,
      styleVariant: e.styleVariant ?? 'primary',
      requirementIds,
    })),
  };
}
