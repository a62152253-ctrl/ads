import { DESIGN_THEMES } from '../../smart/themesAndPresets';
import type { AutoLayoutDirection } from '../../connectors/AutoLayoutEngine';
import type {
  CanvasEditScope,
  DiagramDomainType,
  IntentAnalysisResult,
  IntentRequirement,
  PromptComplexity,
  TargetAudience,
} from './types';

function detectLanguage(prompt: string): 'pl' | 'en' {
  const plMarkers =
    /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]|\b(hej|czesc|cześć|siema|witam|prosze|proszę|chce|chcę|stw[oóu]rz\w*|utw[oóu]rz\w*|zr[oó]b\w*|zbuduj\w*|dodaj\w*|narysuj\w*|rysuj\w*|naszkicuj\w*|zilustruj\w*|ilustracj\w*|obrazek\w*|kot\w*|pies|psa|dom\w*|drzew\w*|samoch[oó]d\w*|rakiet\w*|poka[zż]\w*|wykres\w*|s[lł]upk\w*|liniow\w*|ko[lł]ow\w*|tablic\w*|diagram\w*|architektur\w*|notat\w*|podsumuj|po[lł][aą]cz\w*|u[lł][oó][zż]\w*|wyr[oó]wnaj\w*|uporz[aą]dkuj\w*|zaznacz\w*|schemat\w*|baz[aeyę]\b|danych\b|u[zż]ytkownik\w*|proces(?:y|u|ie|em|ów|ow|ach|ami)?\b|ramk\w*|por[oó]wnaj\w*|kolejk\w*|p[lł]atno[sś]\w*|bramk\w*|serwis\w*|warstw\w*|bezpiecze[nń]stw\w*|przep[lł]yw\w*|komponent\w*|zmie[nń]\w*|usu[nń]\w*|rozbuduj\w*|popraw\w*|tabel[aei]\w*|zmierz\w*|dystans\w*|przetnij\w*|zetnij\w*|no[zż]yczk\w*|wyma[zż]\w*|gumk\w*|zakre[sś]l\w*|p[eę]dzl\w*|o[lł][oó]wk\w*|pi[oó]r\w*|gwiazd\w*|wielok[aą]t\w*|dymek|cenzur\w*|krok(?:i|u|ów|ow)?\b|narz[eę]dz\w*|wiadr\w*|pipet\w*|malarz\w*|skopiuj|prze[lł][aą]cz\w*|obr[oó][cćt]\w*|odbij\w*|kadruj\w*)\b/i;
  return plMarkers.test(prompt) ? 'pl' : 'en';
}

function detectEditScope(prompt: string, hasSelection: boolean, hasExisting: boolean): CanvasEditScope {
  const lower = prompt.toLowerCase();
  const isPureGreetingOrSmalltalk =
    /^\s*(?:hi|hello|hey|hej|cześć|czesc|siema|yo|elo|witam|dzień\s*dobry|dzien\s*dobry|good\s*(?:morning|afternoon|evening)|ok|okay|thanks|dzięki|dzieki|thx|spoko|super|cool|test|\?+)\s*[!?.]*\s*$/i.test(
      lower,
    );
  const isPureConversationalQuestion =
    /^\s*(?:co\s+(?:potrafisz|umiesz|jest)|kim\s+jesteś|jak\s+(?:działa|to\s+działa|możesz)|czym\s+jest|pomóż|help|what\s+(?:can\s+you|is\s+this)|who\s+are\s+you|how\s+does)/i.test(
      lower,
    ) &&
    !/(?:stw[oóu]rz|utw[oóu]rz|zr[oó]b|zbuduj|dodaj|narysuj|wygeneruj|create|build|draw|generate|make\s+a)/i.test(
      lower,
    );

  if (
    isPureGreetingOrSmalltalk ||
    isPureConversationalQuestion ||
    /(tylko w czacie|odpowiedz.*czacie|bez zmian na tablicy|bez edycji|oceń tylko|przeanalizuj.*powiedz|co jest na tablicy|explain|what is on|audit only|review without editing)/i.test(
      lower,
    )
  ) {
    return 'explain_only';
  }
  if (/(podsumuj|streść|summarize|summary|tldr|wnioski.*notatk)/i.test(lower) && hasExisting) {
    return 'summarize_canvas';
  }
  const hasExplicitNewBuild =
    /(dodaj.*komponent|stwórz.*nowy|zbuduj.*now|wygeneruj.*diagram|create new|build new|generate a|add.*node|add.*cache|add.*service|dodaj.*po prawej|dodaj.*serwis|dodaj.*redis|dodaj.*baz)/i.test(
      lower,
    );
  if (
    hasExisting &&
    !hasExplicitNewBuild &&
    /(uporządkuj|wyrównaj|auto.?layout|align|distribute|tidy|posprzątaj|przeorganizuj|reorganize|zamknij.*ramce|group.*frame)/i.test(
      lower,
    )
  ) {
    return 'organize_existing';
  }
  if (
    hasExisting &&
    !hasExplicitNewBuild &&
    !/(wiadr|pipet|malarz|tylko|z\s+\S+\s+na\s+\S+|copy.*style|bucket|eyedropper)/i.test(lower) &&
    /(zmień motyw|przemaluj|zmień kolory|theme|palette|dark mode|ciemny motyw|jasny motyw|restyle)/i.test(
      lower,
    )
  ) {
    return 'retheme_existing';
  }
  const hasEditVerb =
    /(zmie[nń]|zaktualizuj|zmodyfikuj|przer[oó]b|przekszta[lł][cć]|zamie[nń]|popraw|ulepsz|powi[eę]ksz|zmniejsz|przekoloruj|przesu[nń]|obr[oó][cć]|rozwi[nń]|rozbuduj|dopisz|edytuj|uaktualnij|usu[nń]|skasuj|update|modify|edit|rewrite|resize|recolor|replace|convert|refactor|extend|upgrade|rename|move|rotate|delete)/i.test(
      lower,
    );
  const explicitTargetHint =
    /(zaznaczon|selected|istniej[aą]c|obecny|obecn[eą]|wybran|ten |t[eę] |tego |wszystk|ka[zż]d|kart[eęy]|blok|element|baz[eęy]|gateway|bramk|komponent|ekran|code edit|html|css|przycisk|formularz|notatk|kolor|t[lł]o|obramowani|napis|tekst|tytu[lł]|rozmiar|szeroko|wysoko|pozycj|serwis|us[lł]ug|w[eę]z[eł]|strza[lł]|ramk|k[oó][lł]|prostok|kształt|svg|kot|pies|dom|all|item|shape|box|node|card|label|title|text|color|fill|stroke)/i.test(
      lower,
    );
  if (
    hasSelection &&
    /(zaznaczon|selected|rozwiń|rozbuduj|extend|zmodyfikuj|ulepsz|uaktualnij|dodaj.*obok|po prawej|nadaj kod|html\+css|zmie[nń]|popraw|powi[eę]ksz|zmniejsz|przer[oó]b|przesu[nń]|usu[nń]|edytuj|edit|update|resize|recolor|delete|move|rename)/i.test(
      lower,
    )
  ) {
    return 'modify_selected';
  }
  if (hasExisting && hasEditVerb && (explicitTargetHint || !hasExplicitNewBuild)) {
    return 'modify_selected';
  }
  if (
    hasExisting &&
    /(spójrz na.*tablic|obecnej tablic|dodaj po prawej|dodaj obok|połącz z|connect to|extend|append|dobuduj)/i.test(
      lower,
    )
  ) {
    return 'extend_existing';
  }
  return 'create_new';
}

function detectDiagramType(prompt: string, editScope: CanvasEditScope): DiagramDomainType {
  const lower = prompt.toLowerCase();
  if (
    editScope === 'summarize_canvas' ||
    /(notatk|karteczk|sticky|burza mózgów|brainstorm|retro|retrospektyw|pros and cons)/i.test(lower)
  ) {
    return 'sticky_notes';
  }
  if (
    /(erd|schema|schemat bazy|create table|prisma|tabele|tables|sql|postgres|relacje|multi-tenant|klucze obce|foreign key|entity)/i.test(
      lower,
    )
  ) {
    return 'erd';
  }
  const isChartPrompt =
    /(?:\bwykres\w*|\bs[lł]upkow\w*|\bko[lł]ow\w*|\bbar\s*chart|\bline\s*chart|\bpie\s*chart|\bdonut\s*chart|\bradar\s*chart|\bfunnel\s*chart|\barea\s*chart|\bhistogram|\bchart\b)/i.test(
      lower,
    );
  if (
    isChartPrompt ||
    /(dashboard|kpi|analytics panel|metryki|saas.*mockup|wireframe|makieta|ekran|login form)/i.test(lower)
  ) {
    return isChartPrompt || /(dashboard|kpi|analytics|metryk)/i.test(lower) ? 'dashboard' : 'ui_wireframe';
  }
  if (/(kanban|sprint|backlog|roadmap|timeline|harmonogram|kamienie milowe|\bq[1-4]\b)/i.test(lower)) {
    return /(timeline|roadmap|harmonogram|\bq[1-4]\b)/i.test(lower) ? 'timeline' : 'kanban';
  }
  if (/(oauth|pkce|security|threat|zero.?trust|firewall|waf|jwt|bezpieczeńst|siem|compliance|pci|hipaa|nis2|gdpr)/i.test(lower)) {
    return 'security_threat';
  }
  if (/(etl|elt|lakehouse|bigquery|spark|data pipeline|medallion|bronze|silver|gold|iceberg|airflow|dbt|hurtownia)/i.test(lower)) {
    return 'data_pipeline';
  }
  if (/(sequence|sekwencj|lifeline)/i.test(lower)) {
    return 'sequence';
  }
  if (/(c4|context diagram|container diagram)/i.test(lower)) {
    return 'c4_model';
  }
  if (/(incident|incydent|retry|circuit breaker|fallback|resilience|sre|failover|runbook|dead[- ]?letter|dlq)/i.test(lower)) {
    return 'incident_flow';
  }
  if (/(mindmap|mapa myśli|gałęzie|drzewo pojęć)/i.test(lower)) {
    return 'mindmap';
  }
  if (/(porównan|comparison|versus|\bvs\.?\b|kontra)/i.test(lower)) {
    return 'comparison';
  }
  if (/(flowchart|przepływ|workflow|algorytm|kroki|process|decision|ci\/cd|cicd|krok po kroku|onboarding)/i.test(lower)) {
    return 'flowchart';
  }
  if (
    /(architektur|architecture|system|saas|cloud|mikroserwis|microservice|rag|ai|agent|mcp|api|backend|fintech|e-commerce|ecommerce|genomic|crispr|quantum|qubit|healthcare|fhir|robotics|ros2|telemetry|->|→|=>)/i.test(
      lower,
    )
  ) {
    return 'architecture';
  }
  return 'freeform';
}

const DOMAIN_ENTITY_LEXICON: Array<{ pattern: RegExp; canonical?: string }> = [
  { pattern: /\b(API\s*Gateway|Bramka\s*API|Gateway)\b/gi, canonical: 'API Gateway' },
  { pattern: /\b(CDN|CloudFront|Edge)\b/gi, canonical: 'CDN Edge' },
  { pattern: /\b(WAF|Firewall|Zapora)\b/gi, canonical: 'WAF Firewall' },
  { pattern: /\b(Load\s*Balancer|ALB|Ingress)\b/gi, canonical: 'Load Balancer' },
  { pattern: /\b(OAuth2?(?:\s*PKCE)?|OIDC|Keycloak|Auth0?|Uwierzytelnianie|Identity\s*Provider|IdP)\b/gi, canonical: 'Auth / OIDC' },
  { pattern: /\b(JWT|Passkey|SSO|MFA)\b/gi },
  { pattern: /\b(PostgreSQL|Postgres|PG|Relational\s*DB|Relacyjna\s*Baza)\b/gi, canonical: 'PostgreSQL' },
  { pattern: /\b(MySQL|MariaDB|SQLite|CockroachDB|Spanner|DynamoDB|MongoDB|Firestore)\b/gi },
  { pattern: /\b(Redis|Memcached|Cache|Pamięć\s*podręczna)\b/gi, canonical: 'Redis Cache' },
  { pattern: /\b(Kafka|RabbitMQ|NATS|Pub\/?Sub|Event\s*Bus|Kolejka|Message\s*Queue|SQS|DLQ)\b/gi },
  { pattern: /\b(Docker|Kubernetes|K8s|Helm|ArgoCD|Terraform|CI\/CD|Pipeline|Registry)\b/gi },
  { pattern: /\b(RAG|LLM(?:\s*Router)?|MCP(?:\s*Server)?|Agent(?:\s*Loop)?|Guardrails|LangGraph|Embedding\s*Worker)\b/gi },
  { pattern: /\b(Vector\s*DB|Baza\s*Wektorowa|pgvector|Qdrant|Pinecone|Milvus)\b/gi, canonical: 'Vector DB' },
  { pattern: /\b(GraphQL|gRPC|Webhook|REST\s*API|WebSocket|SSE)\b/gi },
  { pattern: /\b(S3|Object\s*Storage|GCS|Blob\s*Storage|Delta\s*Lake|Iceberg)\b/gi, canonical: 'Object Storage S3' },
  { pattern: /\b(Spark|Dataproc|Airflow|dbt|Dataform|BigQuery|Snowflake|Flink|CDC|Debezium|Feature\s*Store)\b/gi },
  { pattern: /\b(Grafana|Prometheus|OpenTelemetry|OTel|Alertmanager|SIEM|Monitoring|Telemetria|Audit\s*Log)\b/gi },
  { pattern: /\b(Vault|KMS|HSM|Secrets\s*Manager|OPA|DLP|RBAC)\b/gi },
  { pattern: /\b(Stripe|Payment\s*(?:Gateway|Orchestrator)|Ledger|KYC|AML|Fraud(?:\s*ML)?|Billing|Checkout|Faktury)\b/gi },
  { pattern: /\b(HL7|FHIR|EHR|DICOM|Genomics|CRISPR|Biobank|Clinical\s*Trial)\b/gi },
  { pattern: /\b(Quantum|Qubit|Cryostat|QPU|ROS2|Digital\s*Twin|MQTT|Telemetry\s*Downlink)\b/gi },
  { pattern: /\b(React|Next\.?js|Frontend|Mobile\s*App|Web\s*App|Browser|Client|Klient|Użytkownik|Admin\s*Panel)\b/gi },
  { pattern: /\b(Order\s*Service|Serwis\s*Zamówień|Billing\s*Service|Notification|Powiadomienia|Worker|Search|Elasticsearch)\b/gi },
  { pattern: /\b(Dashboard|KPI|Kanban|Timeline|Roadmap|Login\s*Form|Sidebar|Navbar)\b/gi },
];

function extractQuotedAndBacktickLabels(prompt: string): string[] {
  const out: string[] = [];
  const re = /["`„”']([^"`„”'\n]{2,42})["`„”']/g;
  let m: RegExpExecArray | null = null;
  while ((m = re.exec(prompt)) !== null) {
    const clean = m[1].trim();
    if (clean && !out.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      out.push(clean);
    }
  }
  return out.slice(0, 12);
}

function extractBulletedOrNumberedSteps(prompt: string): string[] {
  const lines = prompt.split(/\r?\n/);
  const steps: string[] = [];
  for (const line of lines) {
    const m = line.match(/^\s*(?:\d+[.)]|[-*•])\s+(.{2,64})$/);
    if (m) {
      const cleaned = m[1].trim().replace(/[.;]+$/, '');
      if (cleaned) steps.push(cleaned);
    }
  }
  if (steps.length >= 2) return steps.slice(0, 14);

  // Also check inline "1) ... 2) ... 3) ..." patterns
  const inlineMatches = [...prompt.matchAll(/(?:^|\s)\d+[.)]\s*([^0-9\n][^;\n,]{2,48})(?=\s+\d+[.)]|$)/g)];
  if (inlineMatches.length >= 2) {
    return inlineMatches.map((m) => m[1].trim()).slice(0, 14);
  }
  return [];
}

function detectConstraints(prompt: string): string[] {
  const constraints: string[] = [];
  const rules: Array<[string, RegExp]> = [
    ['high_availability', /\b(ha|high availability|failover|multi-az|multi-region|redundant|niezawodn)/i],
    ['event_driven', /\b(event[- ]driven|async|asynchroniczn|pub\/?sub|kafka|rabbitmq|kolejk|cdc)/i],
    ['zero_trust', /\b(zero[- ]?trust|mtls|waf|oauth|oidc|pkce|rbac|vault|kms|encrypt|szyfrowan)/i],
    ['real_time', /\b(real[- ]?time|streaming|websocket|sse|grpc|niskie opóźnieni|low latency)/i],
    ['multi_tenant', /\b(multi[- ]?tenant|wielodostęp|org_id|tenant|saas)/i],
    ['observability', /\b(otel|opentelemetry|grafana|prometheus|monitoring|telemetry|tracing|alert|audit)/i],
    ['resilience', /\b(circuit breaker|retry|backoff|dlq|dead[- ]letter|rate limit|idempoten)/i],
    ['html_widget', /\b(html|css|widget|widżet|live dom|custom card)/i],
  ];
  for (const [key, re] of rules) {
    if (re.test(prompt)) constraints.push(key);
  }
  return constraints;
}

function detectRequestedFormat(
  prompt: string,
  diagramType: DiagramDomainType,
  steps: string[],
): IntentAnalysisResult['detectedFormat'] {
  if (/^\s*(?:flowchart|graph|sequenceDiagram|erDiagram|stateDiagram|classDiagram|gantt|pie|journey)\b/im.test(prompt)) {
    return 'mermaid';
  }
  if (/\bCREATE\s+TABLE\b/i.test(prompt)) return 'sql_ddl';
  if (/\bmodel\s+[A-Za-z0-9_]+\s*\{/i.test(prompt)) return 'prisma';
  if (diagramType === 'comparison') return 'comparison';
  if (diagramType === 'timeline' || /\bq1\b.*\bq4\b/i.test(prompt)) return 'roadmap';
  if (steps.length >= 2) return 'list';
  return 'natural';
}

function detectLayoutDirection(prompt: string, diagramType: DiagramDomainType): AutoLayoutDirection {
  const lower = prompt.toLowerCase();
  if (/(mindmap|mapa myśli|gałęzi)/i.test(lower) || diagramType === 'mindmap') return 'mindmap';
  if (/(swimlane|pasm|pasach|torach|ról|role lanes)/i.test(lower)) return 'swimlane';
  if (/(radial|kołow|promieni|wokół centrum|around center)/i.test(lower)) return 'radial';
  if (/(org ?chart|hierarch|struktura organizacyj)/i.test(lower)) return 'org_tree';
  if (/(pionow|vertical|top[- ]to[- ]bottom|\bTD\b|\bTB\b|sequence|timeline|roadmap)/i.test(lower)) {
    return 'TD';
  }
  if (diagramType === 'sticky_notes' || diagramType === 'dashboard' || diagramType === 'kanban') {
    return 'grid';
  }
  return 'LR';
}

function detectRequestedThemeId(prompt: string): string | undefined {
  const lower = prompt.toLowerCase();
  for (const t of DESIGN_THEMES) {
    if (lower.includes(t.id.toLowerCase()) || lower.includes(t.name.toLowerCase())) {
      return t.id;
    }
  }
  if (/nord|iceberg|arctic|cold/i.test(lower)) return 'theme.nord_frost';
  if (/cyber|neon|night|ciemny|dark mode/i.test(lower)) return 'theme.cyber_neon';
  if (/blueprint|architekt|engineering|erd/i.test(lower) && /cobalt|blueprint/i.test(lower)) {
    return 'theme.cobalt_blueprint';
  }
  if (/terracotta|warm|earth|creative/i.test(lower)) return 'theme.earth_terracotta';
  if (/editorial|serif|magazine|classic/i.test(lower)) return 'theme.editorial_serif';
  if (/clinical|medical|health|clean white/i.test(lower)) return 'theme.clinical_clean';
  return undefined;
}

function detectComplexity(prompt: string, entitiesCount: number): PromptComplexity {
  const words = prompt.trim().split(/\s+/).length;
  if (
    words > 42 ||
    entitiesCount >= 7 ||
    /(enterprise|kompleksow|pełny system|full-stack|end-to-end|multi-region|produkcj|kompletny)/i.test(prompt)
  ) {
    return 'enterprise';
  }
  if (words > 18 || entitiesCount >= 4 || /(złożon|detailed|architektur|pipeline|multi|warstw)/i.test(prompt)) {
    return 'complex';
  }
  if (words > 7 || entitiesCount >= 2) {
    return 'moderate';
  }
  return 'simple';
}

function detectAudience(diagramType: DiagramDomainType, prompt: string): TargetAudience {
  if (/zarząd|executive|kpi|ceo|biznes|przychód|inwestor/i.test(prompt) || diagramType === 'dashboard') {
    return 'executives';
  }
  if (diagramType === 'ui_wireframe') return 'product_designers';
  if (
    diagramType === 'architecture' ||
    diagramType === 'c4_model' ||
    diagramType === 'security_threat'
  ) {
    return 'architects';
  }
  if (diagramType === 'erd' || diagramType === 'data_pipeline' || diagramType === 'flowchart') {
    return 'engineers';
  }
  return 'general_team';
}

function detectIncrementalDirective(
  prompt: string,
  hasExisting: boolean,
): IntentAnalysisResult['incrementalDirective'] {
  if (!hasExisting) return undefined;
  const renamePl = prompt.match(/\b(?:przemianuj|zmień nazwę|zmien nazwe|nazwij)\s+["`„]?([^"`”\n]{2,36})["`”]?\s+na\s+["`„]?([^"`”\n]{2,36})["`”]?/i);
  if (renamePl) {
    return { kind: 'rename', targets: [renamePl[1].trim()], newName: renamePl[2].trim() };
  }
  const renameEn = prompt.match(/\b(?:rename)\s+["`']?([^"`'\n]{2,36})["`']?\s+to\s+["`']?([^"`'\n]{2,36})["`']?/i);
  if (renameEn) {
    return { kind: 'rename', targets: [renameEn[1].trim()], newName: renameEn[2].trim() };
  }
  const delMatch = prompt.match(/\b(?:usuń|usun|skasuj|delete|remove)\s+["`„']?([^"`”'\n]{2,36})["`”']?/i);
  if (delMatch && !/(zduplikowan|nakładaj|redundan|broken)/i.test(delMatch[1])) {
    return { kind: 'delete', targets: [delMatch[1].trim()] };
  }
  const connMatch = prompt.match(/\b(?:połącz|polacz|connect|link)\s+["`„']?([^"`”'\n]{2,30})["`”']?\s+(?:z|do|to|with|and)\s+["`„']?([^"`”'\n]{2,30})["`”']?/i);
  if (connMatch) {
    return { kind: 'connect', targets: [connMatch[1].trim(), connMatch[2].trim()] };
  }
  return undefined;
}

/**
 * Stage 01 — User Intent Analysis
 * Deep linguistic, constraint, format, entity, relationship, conversational memory, and edit-scope analysis.
 */
export function runStage01IntentAnalysis(options: {
  prompt: string;
  hasExistingElements: boolean;
  hasSelection: boolean;
  wrapInFrameDefault?: boolean;
  historyTurns?: Array<{ role: 'user' | 'assistant'; text: string }>;
}): IntentAnalysisResult {
  const rawPrompt = options.prompt.trim();
  const normalizedPrompt = rawPrompt.replace(/\s+/g, ' ');
  const language = detectLanguage(rawPrompt);
  const incrementalDirective = detectIncrementalDirective(rawPrompt, options.hasExistingElements);
  const detectedScope = detectEditScope(rawPrompt, options.hasSelection, options.hasExistingElements);
  const editScope =
    incrementalDirective && detectedScope === 'create_new'
      ? options.hasSelection
        ? 'modify_selected'
        : 'extend_existing'
      : detectedScope;
  const diagramType = detectDiagramType(rawPrompt, editScope);

  const entityCandidates: string[] = [];
  const pushEntity = (val: string) => {
    const clean = val.trim();
    if (clean.length < 2) return;
    if (!entityCandidates.some((e) => e.toLowerCase() === clean.toLowerCase())) {
      entityCandidates.push(clean);
    }
  };

  for (const rule of DOMAIN_ENTITY_LEXICON) {
    const matches = rawPrompt.match(rule.pattern);
    if (matches) {
      for (const m of matches) {
        pushEntity(rule.canonical ?? m);
      }
    }
  }

  // Inherit context entities across follow-up pronouns ("do tego", "to", "it", "this")
  if (
    entityCandidates.length === 0 &&
    options.historyTurns &&
    options.historyTurns.length > 0 &&
    /\b(do tego|z tym|ten |tę |to |rozwiń to|expand this|add to it|connect it)\b/i.test(rawPrompt)
  ) {
    const prevUserTexts = options.historyTurns
      .filter((t) => t.role === 'user')
      .slice(-2)
      .map((t) => t.text)
      .join(' ');
    for (const rule of DOMAIN_ENTITY_LEXICON) {
      const mPrev = prevUserTexts.match(rule.pattern);
      if (mPrev) pushEntity(rule.canonical ?? mPrev[0]);
    }
  }

  const quotedLabels = extractQuotedAndBacktickLabels(rawPrompt);
  quotedLabels.forEach(pushEntity);

  const arrowMatches = [
    ...rawPrompt.matchAll(
      /([A-Za-z0-9ĄĆĘŁŃÓŚŹŻąćęłńóśźż _.-]{2,34})\s*(?:->|→|=>|──>|—>)\s*([A-Za-z0-9ĄĆĘŁŃÓŚŹŻąćęłńóśźż _.-]{2,34})/g,
    ),
  ];
  const requestedRelationships = arrowMatches.map((m) => ({
    fromHint: m[1].trim(),
    toHint: m[2].trim(),
  }));

  for (const rel of requestedRelationships) {
    if (rel.fromHint.length <= 28) pushEntity(rel.fromHint);
    if (rel.toHint.length <= 28) pushEntity(rel.toHint);
  }

  const detectedListSteps = extractBulletedOrNumberedSteps(rawPrompt);
  const architecturalConstraints = detectConstraints(rawPrompt);
  const detectedFormat = detectRequestedFormat(rawPrompt, diagramType, detectedListSteps);
  const complexity = detectComplexity(rawPrompt, Math.max(entityCandidates.length, detectedListSteps.length));
  const targetAudience = detectAudience(diagramType, rawPrompt);
  const layoutPreference = detectLayoutDirection(rawPrompt, diagramType);

  const explicitRequirements: IntentRequirement[] = [
    {
      id: 'req_exp_primary',
      kind: 'explicit',
      category: 'component',
      description:
        language === 'pl'
          ? `Realizacja głównego celu zapytania: "${rawPrompt.slice(0, 120)}"`
          : `Fulfill primary prompt goal: "${rawPrompt.slice(0, 120)}"`,
      keywords: entityCandidates.slice(0, 8),
      priority: 'must',
    },
  ];

  entityCandidates.forEach((ent, idx) => {
    explicitRequirements.push({
      id: `req_exp_entity_${idx + 1}`,
      kind: 'explicit',
      category: 'component',
      description:
        language === 'pl'
          ? `Uwzględnij komponent lub encję "${ent}"`
          : `Include component or entity "${ent}"`,
      keywords: [ent.toLowerCase()],
      priority: 'must',
    });
  });

  if (requestedRelationships.length > 0) {
    explicitRequirements.push({
      id: 'req_exp_rels',
      kind: 'explicit',
      category: 'relationship',
      description:
        language === 'pl'
          ? `Zachowaj jawne połączenia (${requestedRelationships.length}) wskazane w zapytaniu`
          : `Preserve explicit relationships (${requestedRelationships.length}) specified in prompt`,
      keywords: requestedRelationships.flatMap((r) => [r.fromHint.toLowerCase(), r.toHint.toLowerCase()]),
      priority: 'must',
    });
  }

  const preferHtmlWidgets = architecturalConstraints.includes('html_widget');
  if (preferHtmlWidgets) {
    explicitRequirements.push({
      id: 'req_exp_html',
      kind: 'explicit',
      category: 'styling',
      description:
        language === 'pl'
          ? 'Wygeneruj zwalidowany i bezpieczny komponent HTML+CSS'
          : 'Generate validated and sanitized HTML+CSS component',
      keywords: ['html', 'css'],
      priority: 'must',
    });
  }

  if (architecturalConstraints.includes('observability')) {
    explicitRequirements.push({
      id: 'req_exp_obs',
      kind: 'explicit',
      category: 'reliability' as IntentRequirement['category'],
      description:
        language === 'pl'
          ? 'Zapewnij warstwę telemetrii i monitoringu'
          : 'Include telemetry and observability layer',
      keywords: ['grafana', 'otel', 'prometheus', 'monitoring', 'audit'],
      priority: 'should',
    });
  }

  const implicitRequirements: IntentRequirement[] = [
    {
      id: 'req_imp_no_overlap',
      kind: 'implicit',
      category: 'layout',
      description:
        language === 'pl'
          ? 'Brak nakładania się elementów i czytelne odstępy między warstwami'
          : 'Zero overlapping elements and clean spacing between hierarchy layers',
      keywords: ['overlap', 'spacing'],
      priority: 'must',
    },
    {
      id: 'req_imp_bound_edges',
      kind: 'implicit',
      category: 'relationship',
      description:
        language === 'pl'
          ? 'Wszystkie połączenia muszą być trwale powiązane z portami i omijać przeszkody'
          : 'All connectors must be cleanly bound to element ports and avoid crossing nodes',
      keywords: ['connector', 'binding'],
      priority: 'must',
    },
    {
      id: 'req_imp_contrast',
      kind: 'implicit',
      category: 'styling',
      description:
        language === 'pl'
          ? 'Wysoki kontrast tekstu, brak przyciętych etykiet i spójna paleta kolorystyczna'
          : 'High text contrast, zero clipped labels, and cohesive color palette',
      keywords: ['contrast', 'readability'],
      priority: 'must',
    },
    {
      id: 'req_imp_preserve',
      kind: 'implicit',
      category: 'quality',
      description:
        language === 'pl'
          ? 'Pełne zachowanie istniejących elementów użytkownika niezwiązanych ze zmianą'
          : 'Preserve all unrelated user-created elements intact',
      keywords: ['preserve'],
      priority: 'must',
    },
  ];

  const wrapInFrames =
    /(bez ramk|no frame|without frame)/i.test(rawPrompt)
      ? false
      : Boolean(options.wrapInFrameDefault ?? true);

  if (
    wrapInFrames &&
    (diagramType === 'architecture' ||
      diagramType === 'erd' ||
      diagramType === 'kanban' ||
      diagramType === 'data_pipeline' ||
      options.wrapInFrameDefault)
  ) {
    implicitRequirements.push({
      id: 'req_imp_grouping',
      kind: 'implicit',
      category: 'grouping',
      description:
        language === 'pl'
          ? 'Logiczne pogrupowanie sekcji w czytelnych ramkach z tytułami'
          : 'Logical section grouping inside labeled frames',
      keywords: ['frame', 'group'],
      priority: 'should',
    });
  }

  return {
    rawPrompt,
    normalizedPrompt,
    language,
    diagramType,
    editScope,
    purpose:
      language === 'pl'
        ? `Utworzenie czytelnej, edytowalnej wizualizacji (${diagramType}) zgodnie z kontekstem zapytania`
        : `Create a clean, editable ${diagramType} visual artifact matching user intent`,
    expectedOutcome:
      editScope === 'explain_only'
        ? 'Textual analysis without modifying canvas elements'
        : `Production-quality, fully editable ${diagramType} composition atomically committed to canvas`,
    complexity,
    targetAudience,
    layoutPreference,
    explicitRequirements,
    implicitRequirements,
    requestedEntities: entityCandidates,
    requestedRelationships,
    styleHints: {
      requestedThemeId: detectRequestedThemeId(rawPrompt),
      preferDark: /(dark|ciemny|nocny|cyber)/i.test(rawPrompt),
      preferLight: /(light|jasny|clean|minimal)/i.test(rawPrompt),
      preferHtmlWidgets,
      preferSketch: /(szkic|sketch|hand[- ]drawn|odręczny)/i.test(rawPrompt),
      preferClean: /(clean|nowoczesn|modern|saas|pro)/i.test(rawPrompt),
      wrapInFrames,
    },
    architecturalConstraints,
    detectedListSteps,
    detectedFormat,
    quotedLabels,
    incrementalDirective,
    requiresCanvasMutation: editScope !== 'explain_only',
    confidence: rawPrompt.length >= 6 ? 0.94 : 0.7,
  };
}
