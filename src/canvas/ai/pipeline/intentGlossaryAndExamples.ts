import type { BaseElement } from '../../core/types';
import { getSmartBlockPayload } from '../../smart/types';

export interface SuggestedPromptChip {
  id: string;
  label: string;
  prompt: string;
  reason: string;
}

export interface PipelineEstimate {
  complexityLabel: string;
  estimatedSeconds: number;
  recommendedOfflineMode: boolean;
}

/**
 * Generates smart, context-aware prompt chips based on what currently sits on the user's canvas!
 */
export function suggestContextAwareAiPrompts(elements: BaseElement[]): SuggestedPromptChip[] {
  const active = elements.filter((e) => !e.isDeleted);
  if (active.length === 0) {
    return [
      {
        id: 'sug_rag',
        label: '🤖 Architektura RAG + MCP',
        prompt: 'Zaprojektuj kompletną architekturę Agentic RAG AI: Panel Czatu -> Guardrails -> LLM Router -> MCP Server + Baza Wektorowa + OpenTelemetry.',
        reason: 'Pusta tablica — świetny szablon startowy AI',
      },
      {
        id: 'sug_fintech',
        label: '💳 Fintech PCI-DSS Ledger',
        prompt: 'Zaprojektuj architekturę płatności Fintech z Checkout Web, WAF, Payment Orchestrator, Fraud ML oraz Double-Entry Ledger.',
        reason: 'Popularny wzorzec wysokiej niezawodności',
      },
      {
        id: 'sug_erd',
        label: '🗄 Schemat Bazy SaaS ERD',
        prompt: 'Stwórz schemat bazy danych PostgreSQL ERD multi-tenant z tabelami organizations, users, projects, subscriptions i audit_logs.',
        reason: 'Relacyjna baza z kluczami PK/FK',
      },
      {
        id: 'sug_cmp',
        label: '⚖ Porównanie PostgreSQL vs DynamoDB',
        prompt: 'Porównaj PostgreSQL vs DynamoDB dla aplikacji SaaS wraz z macierzą kryteriów i rekomendacją ADR.',
        reason: 'Automatyczna macierz decyzji',
      },
    ];
  }

  const chips: SuggestedPromptChip[] = [];
  const hasNotes = active.some((e) => e.type === 'note');
  const hasErd = active.some((e) => getSmartBlockPayload(e)?.shapeId?.startsWith('erd.'));
  const hasSecurity = active.some((e) =>
    /sec\.|firewall|oauth|waf|dlp|opa|kms/i.test(getSmartBlockPayload(e)?.shapeId ?? e.text ?? ''),
  );
  const hasObservability = active.some((e) =>
    /otel|grafana|prometheus|alert|audit/i.test(getSmartBlockPayload(e)?.shapeId ?? e.text ?? ''),
  );

  if (!hasSecurity) {
    chips.push({
      id: 'sug_add_sec',
      label: '🛡 Dodaj warstwę Security/Auth',
      prompt: 'Przeanalizuj obecną architekturę na tablicy i dobuduj brakującą warstwę bezpieczeństwa (WAF + OAuth PKCE + Audit Trail) po lewej/obok.',
      reason: 'Brak dedykowanego węzła Security na obecnej scenie',
    });
  }
  if (!hasObservability) {
    chips.push({
      id: 'sug_add_obs',
      label: '📈 Podłącz Telemetrię OTel + Grafana',
      prompt: 'Dodaj po prawej sekcję obserwowalności: OpenTelemetry Collector -> Grafana + Alertmanager i połącz z głównymi serwisami.',
      reason: 'Scena nie zawiera monitoringu SLO/Logów',
    });
  }
  if (hasNotes) {
    chips.push({
      id: 'sug_notes_to_diag',
      label: '✨ Zmień notatki w Diagram Smart',
      prompt: 'Przekonwertuj istniejące karteczki na tablicy w uporządkowany, połączony diagram procesowy i obramuj go sekcją.',
      reason: 'Wykryto luźne karteczki Sticky Note',
    });
  }
  if (hasErd) {
    chips.push({
      id: 'sug_erd_api',
      label: '🚀 Dobuduj Warstwę API do ERD',
      prompt: 'Stwórz warstwę API Gateway, GraphQL / Core Service oraz Redis Cache obsługującą widoczne tabele bazy danych.',
      reason: 'Wykryto tabele ERD na płótnie',
    });
  }

  chips.push({
    id: 'sug_tidy_health',
    label: '🩺 Wyrównaj i Zoptymalizuj układ',
    prompt: 'Sprawdź strukturę i kontrast całej tablicy, wyrównaj obiekty, zoptymalizuj trasy strzałek i zamknij sekcje w czytelnych ramkach.',
    reason: 'Optymalizacja jakości wizualnej sceny',
  });

  return chips.slice(0, 4);
}

export function estimatePipelineRunCostAndDuration(
  prompt: string,
  useOffline: boolean,
): PipelineEstimate {
  const words = prompt.trim().split(/\s+/).filter(Boolean).length;
  if (useOffline) {
    return {
      complexityLabel: words > 24 ? 'Enterprise Lokalny' : 'Szybki Lokalny (<0.4s)',
      estimatedSeconds: 0.4,
      recommendedOfflineMode: true,
    };
  }
  return {
    complexityLabel: words > 24 ? 'Architektura LLM + 16 Etapów' : 'Standardowy 16-Etapowy AI',
    estimatedSeconds: words > 24 ? 6.5 : 3.5,
    recommendedOfflineMode: false,
  };
}
