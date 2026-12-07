import type { WorkspaceObjectKind } from '../objects/WorkspaceObjects';

/**
 * Classifies Polish and English user prompts into the right Workspace module.
 * Handles Polish inflections and disambiguates cases like "diagram bazy danych" (Canvas)
 * vs "baza danych klientów" (Database).
 */
export function inferAiTargetFromPrompt(prompt: string): WorkspaceObjectKind {
  const lower = prompt.toLowerCase().trim();
  if (!lower) return 'canvas';

  const scores: Record<WorkspaceObjectKind, number> = {
    canvas: 0,
    note: 0,
    database: 0,
    ide: 0,
    keep: 0,
    project: 0,
  };

  // Explicit diagram / drawing cues
  if (/(diagram|schemat|architektur|flowchart|erd|uml|mindmap|mapa my[śs]li|narysuj|rysuj|wykres|wireframe|makiet|tablic[aąeęy]|canvas|przep[łl]yw|workflow)/i.test(lower)) {
    scores.canvas += 4;
  }

  // Notes / specification / ADR / SWOT
  if (/(notatk|specyfikacj|wymagan|decyzj[aąeę]?\s*adr|\badr\b|\bswot\b|raport|podsumow|dokument|artyku[łl]|brief|retro\b|checklist[aąeęy]?)/i.test(lower)) {
    scores.note += 4;
  }

  // Database / table / CRM / tracker (penalized if user explicitly asks for a diagram/schema)
  if (/(baz[aąeęy]\s+danych|database|tabel[aąeęi]|rekord|kolumn|\bcrm\b|backlog|tracker|bud[żz]et|inwentarz|katalog\s+produkt|lista\s+zadań)/i.test(lower)) {
    if (/(diagram|schemat|erd|architektur|narysuj|rysuj)/i.test(lower)) {
      scores.canvas += 3;
    } else {
      scores.database += 4;
    }
  }

  // IDE / code / React / API / script
  if (/(\bide\b|kod\b|kodu|react|tsx|typescript|javascript|python|html|css|komponent|endpoint|\bapi\b|funkcj[aąeęi]|skrypt|stron[aąeęy]|formularz|landing|aplikacj[aąeęi]\s+(web|react|tsx|frontend)|panel\s+(admin|dashboard|u[żz]ytkownika)|plik[aąeęiu]?\s+)/i.test(lower)) {
    scores.ide += 4;
  }

  // Keep / quick capture / reminder
  if (/(\bkeep\b|przypomn|karteczk|szybk[aąeęo]\s+notat|lista\s+zakup|zapisz\s+my[śs]l|\btodo\b)/i.test(lower)) {
    scores.keep += 4;
  }

  // Project / initiative / roadmap
  if (/(projekt|inicjatyw|roadmap|kamieni[ea]\s+milow|\bworkspace\b|launch\s+plan)/i.test(lower)) {
    scores.project += 3.5;
  }

  // Disambiguate "projekt diagramu" / "notatka o projekcie"
  if (/projekt\s+(diagram|schemat|architekt|logo|ui)/i.test(lower)) {
    scores.canvas += 2;
  }
  if (/notatk\w*\s+(o\s+)?projekt/i.test(lower)) {
    scores.note += 2;
  }

  let best: WorkspaceObjectKind = 'canvas';
  let bestScore = 0;
  for (const kind of ['canvas', 'note', 'database', 'ide', 'keep', 'project'] as WorkspaceObjectKind[]) {
    if (scores[kind] > bestScore) {
      bestScore = scores[kind];
      best = kind;
    }
  }
  return best;
}
