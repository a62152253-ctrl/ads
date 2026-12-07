import type { BaseElement, CanvasCommand, CommandSource, ElementPatch } from '../../canvas/core/types';

export type PermissionScope =
  | 'canvas:read'
  | 'canvas:write'
  | 'canvas:delete'
  | 'note:read'
  | 'note:write'
  | 'database:read'
  | 'database:write'
  | 'ide:read'
  | 'ide:write'
  | 'keep:read'
  | 'keep:write'
  | 'workspace:delete'
  | 'ai:invoke'
  | 'semantic:write'
  | 'code:write'
  | 'simulation:run'
  | 'workflow:run'
  | 'storage:read'
  | 'storage:write'
  | 'network:fetch';

export interface PermissionCheckResult {
  allowed: boolean;
  reason?: string;
  blockedElementIds?: string[];
  missingScopes?: PermissionScope[];
}

export interface PluginPermissionContext {
  pluginId: string;
  grantedScopes: ReadonlySet<PermissionScope>;
}

const RESTRICTED_NON_USER_SOURCES = new Set<CommandSource>([
  'ai',
  'copilot',
  'plugin',
  'workflow',
  'semantic',
  'code',
]);

/**
 * Maps built-in canvas command types to required permission scopes (for plugins/external actors).
 */
export function getRequiredScopesForCommand(type: string): PermissionScope[] {
  switch (type) {
    case 'CREATE_ELEMENT':
    case 'CREATE_ELEMENTS_BATCH':
    case 'UPDATE_ELEMENT':
    case 'REPLACE_ELEMENTS':
    case 'COMMIT_ATOMIC_SCENE':
      return ['canvas:write'];
    case 'DELETE_ELEMENTS':
      return ['canvas:delete'];
    case 'SET_SELECTION':
    default:
      return ['canvas:read'];
  }
}

function isUnlockingPatch(patch: ElementPatch | undefined): boolean {
  if (!patch) return false;
  return patch.locked === false;
}

function isOnlyLockTogglePatch(patch: ElementPatch | undefined): boolean {
  if (!patch) return false;
  const keys = Object.keys(patch).filter((k) => (patch as Record<string, unknown>)[k] !== undefined);
  return keys.length === 1 && keys[0] === 'locked';
}

export class PermissionGuard {
  private pluginGrants = new Map<string, Set<PermissionScope>>();
  private readOnlySources = new Set<CommandSource>();

  registerPluginPermissions(pluginId: string, scopes: PermissionScope[]): void {
    this.pluginGrants.set(pluginId, new Set(scopes));
  }

  revokePluginPermissions(pluginId: string): void {
    this.pluginGrants.delete(pluginId);
  }

  getPluginPermissions(pluginId: string): PermissionScope[] {
    return Array.from(this.pluginGrants.get(pluginId) ?? []);
  }

  setSourceReadOnly(source: CommandSource, readOnly: boolean): void {
    if (readOnly) {
      this.readOnlySources.add(source);
    } else {
      this.readOnlySources.delete(source);
    }
  }

  checkPluginScope(pluginId: string, required: PermissionScope[]): PermissionCheckResult {
    const granted = this.pluginGrants.get(pluginId);
    if (!granted) {
      return {
        allowed: false,
        reason: `Wtyczka "${pluginId}" nie ma zarejestrowanego manifestu uprawnień.`,
        missingScopes: required,
      };
    }
    const missing = required.filter((s) => !granted.has(s));
    if (missing.length > 0) {
      return {
        allowed: false,
        reason: `Wtyczka "${pluginId}" nie posiada uprawnień: ${missing.join(', ')}.`,
        missingScopes: missing,
      };
    }
    return { allowed: true };
  }

  checkCommand(
    command: CanvasCommand,
    getElementById: (id: string) => BaseElement | undefined,
  ): PermissionCheckResult {
    const source: CommandSource = command.source ?? 'user';

    if (this.readOnlySources.has(source)) {
      const req = getRequiredScopesForCommand(command.type);
      if (req.some((s) => s !== 'canvas:read')) {
        return {
          allowed: false,
          reason: `Źródło "${source}" działa obecnie w trybie tylko do odczytu.`,
        };
      }
    }

    if (source === 'plugin') {
      const pluginId = command.actorId || 'unknown_plugin';
      const required = getRequiredScopesForCommand(command.type);
      const scopeCheck = this.checkPluginScope(pluginId, required);
      if (!scopeCheck.allowed) return scopeCheck;
    }

    if (command.allowLocked) {
      return { allowed: true };
    }

    if (command.type === 'UPDATE_ELEMENT') {
      const payload = command.payload as { id?: string; patch?: ElementPatch } | undefined;
      const target = payload?.id ? getElementById(payload.id) : undefined;
      if (target?.locked) {
        if (source === 'user' && (isUnlockingPatch(payload?.patch) || isOnlyLockTogglePatch(payload?.patch))) {
          return { allowed: true };
        }
        if (RESTRICTED_NON_USER_SOURCES.has(source) || source === 'user') {
          return {
            allowed: false,
            reason: `Element ${target.id} jest zablokowany (locked) — źródło "${source}" nie może go modyfikować.`,
            blockedElementIds: [target.id],
          };
        }
      }
    }

    if (command.type === 'DELETE_ELEMENTS') {
      const ids = Array.isArray(command.payload) ? (command.payload as string[]) : [];
      const blocked = ids.filter((id) => getElementById(id)?.locked);
      if (blocked.length > 0 && RESTRICTED_NON_USER_SOURCES.has(source)) {
        return {
          allowed: false,
          reason: `Nie można usunąć zablokowanych elementów (${blocked.join(', ')}) przez źródło "${source}".`,
          blockedElementIds: blocked,
        };
      }
    }

    return { allowed: true };
  }
}

export function isNonUserRestrictedSource(source: CommandSource | undefined): boolean {
  return Boolean(source && RESTRICTED_NON_USER_SOURCES.has(source));
}
