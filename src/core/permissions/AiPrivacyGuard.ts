import type { AiDiffSummary } from '../../intelligence/diff/AiDiffPreview';
import type { CommandSource } from '../../canvas/core/types';
import { isNonUserRestrictedSource } from './PermissionGuard';

export interface RedactionReport {
  sanitized: string;
  redactedCount: number;
  redactedKinds: string[];
}

const SENSITIVE_PATTERNS: Array<{ kind: string; regex: RegExp; replacement: string }> = [
  {
    kind: 'groq_api_key',
    regex: /\bgsk_[A-Za-z0-9_-]{10,}\b/g,
    replacement: '[REDACTED_GROQ_KEY]',
  },
  {
    kind: 'api_key',
    regex: /\b(?:sk-[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|ghp_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g,
    replacement: '[REDACTED_API_KEY]',
  },
  {
    kind: 'bearer_token',
    regex: /\bBearer\s+[A-Za-z0-9._-]{16,}\b/gi,
    replacement: 'Bearer [REDACTED_TOKEN]',
  },
  {
    kind: 'jwt_token',
    regex: /\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\b/g,
    replacement: '[REDACTED_JWT]',
  },
  {
    kind: 'private_key',
    regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
    replacement: '[REDACTED_PRIVATE_KEY]',
  },
  {
    kind: 'credential_assignment',
    regex: /\b(password|passwd|secret|api_key|apikey|access_token|auth_token)\s*[:=]\s*(['"]?)[^\s'",;]{4,}\2/gi,
    replacement: '$1=[REDACTED]',
  },
];

/**
 * Strips API keys, auth tokens, JWTs, private keys, and credential assignments
 * before text or attached Workspace context is sent to an external AI provider.
 */
export function redactSensitiveTextForAi(input: string): RedactionReport {
  if (!input) {
    return { sanitized: '', redactedCount: 0, redactedKinds: [] };
  }
  let current = input;
  let redactedCount = 0;
  const kinds = new Set<string>();

  for (const rule of SENSITIVE_PATTERNS) {
    const matches = current.match(rule.regex);
    if (matches && matches.length > 0) {
      redactedCount += matches.length;
      kinds.add(rule.kind);
      current = current.replace(rule.regex, rule.replacement);
    }
  }

  return {
    sanitized: current,
    redactedCount,
    redactedKinds: Array.from(kinds),
  };
}

/**
 * Determines whether an AI diff contains destructive changes (deletions, conflicts,
 * or broad modification of existing elements) that require explicit user confirmation.
 */
export function requiresDestructiveConfirmation(
  summary: AiDiffSummary | null | undefined,
  existingElementCount = 0,
): { required: boolean; reason?: string } {
  if (!summary || summary.items.length === 0) {
    return { required: false };
  }
  if (summary.deletedCount > 0) {
    return {
      required: true,
      reason: `AI proponuje usunięcie ${summary.deletedCount} element(ów). Wymagane zatwierdzenie.`,
    };
  }
  if (summary.conflictCount > 0) {
    return {
      required: true,
      reason: `Wykryto ${summary.conflictCount} konflikt(ów) równoczesnej edycji.`,
    };
  }
  if (existingElementCount > 0 && summary.modifiedCount >= Math.max(3, Math.ceil(existingElementCount * 0.5))) {
    return {
      required: true,
      reason: `AI modyfikuje ${summary.modifiedCount} istniejących elementów. Zweryfikuj różnice.`,
    };
  }
  return { required: false };
}

/**
 * Guards sensitive browser storage keys from automated/non-user AI/plugin access.
 */
export function isRestrictedStorageAccessAllowed(source: CommandSource | undefined): boolean {
  return !isNonUserRestrictedSource(source);
}
