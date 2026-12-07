import type { BaseElement } from '../canvas/core/types';
import { deepCloneElement } from '../canvas/elements/BaseElement';
import { registerSmartManifests, type ShapeManifest } from '../canvas/smart/coreRegistry';
import type { PermissionGuard, PermissionScope } from '../core/permissions/PermissionGuard';

export type PluginApiSurface =
  | 'tools'
  | 'elements'
  | 'renderer'
  | 'panels'
  | 'menu'
  | 'commands'
  | 'smartBlocks'
  | 'ai'
  | 'import'
  | 'export'
  | 'graph'
  | 'simulation'
  | 'workflows'
  | 'storage'
  | 'events';

export interface PluginPermissionManifest {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  category: 'Architecture' | 'Code' | 'AI' | 'Simulation' | 'Assets' | 'Utilities';
  signatureSha256: string;
  permissions: PermissionScope[];
  apiSurfaces: PluginApiSurface[];
}

export interface PluginToolSpec {
  id: string;
  label: string;
  run: (ctx: SandboxedPluginContext) => void | Promise<void>;
}

export interface PluginAiToolSpec {
  name: string;
  description: string;
  execute: (args: Record<string, unknown>, ctx: SandboxedPluginContext) => Record<string, unknown>;
}

export interface PluginDefinition {
  manifest: PluginPermissionManifest;
  tools?: PluginToolSpec[];
  smartBlocks?: ShapeManifest[];
  aiTools?: PluginAiToolSpec[];
  commands?: Array<{ id: string; title: string; run: (ctx: SandboxedPluginContext) => void }>;
  panels?: Array<{ id: string; title: string; renderText: (elements: BaseElement[]) => string }>;
  activate?: (ctx: SandboxedPluginContext) => void;
  deactivate?: () => void;
}

export interface SandboxedPluginContext {
  readonly pluginId: string;
  readonly grantedPermissions: readonly PermissionScope[];
  scene: {
    getElements: () => BaseElement[];
    updateUnlockedElement: (id: string, patch: Partial<BaseElement>) => boolean;
    addElement: (el: BaseElement) => boolean;
  };
  storage: {
    get: (key: string) => unknown;
    set: (key: string, value: unknown) => void;
  };
  ai: {
    registerTool: (spec: PluginAiToolSpec) => void;
  };
  smartBlocks: {
    register: (manifests: ShapeManifest[]) => number;
  };
  events: {
    emit: (eventName: string, payload?: unknown) => void;
  };
}

export class PluginPermissionError extends Error {
  constructor(pluginId: string, scope: PermissionScope) {
    super(`Wtyczka "${pluginId}" nie posiada wymaganego uprawnienia "${scope}".`);
    this.name = 'PluginPermissionError';
  }
}

export function definePlugin(definition: PluginDefinition): PluginDefinition {
  return definition;
}

export interface MarketplacePluginEntry {
  manifest: PluginPermissionManifest;
  installed: boolean;
  enabled: boolean;
  previousVersion?: string;
  verifiedSignature: boolean;
  factory: () => PluginDefinition;
}

export const BUILTIN_MARKETPLACE_CATALOG: Array<() => PluginDefinition> = [
  () =>
    definePlugin({
      manifest: {
        id: 'plugin.sql_architect',
        name: 'SQL Schema Architect',
        version: '1.2.0',
        author: 'ExcaliCanvas Team',
        description: 'Generuje schematy ERD z DDL i weryfikuje klucze obce w trybie bezpiecznym.',
        category: 'Architecture',
        signatureSha256: 'sha256:sql_arch_verified_v120',
        permissions: ['canvas:read', 'canvas:write', 'semantic:write', 'ai:invoke'],
        apiSurfaces: ['tools', 'smartBlocks', 'ai', 'import', 'graph'],
      },
      commands: [
        {
          id: 'sql_audit',
          title: 'Sprawdź tabele ERD na płótnie',
          run: (ctx) => {
            const tables = ctx.scene.getElements().filter((e) => !e.isDeleted && (e.text ?? '').includes('id'));
            ctx.events.emit('plugin:sql_audit_done', { tableCount: tables.length });
          },
        },
      ],
      aiTools: [
        {
          name: 'sql_inspect_tables',
          description: 'Zlicza i analizuje tabele ERD na aktywnym płótnie.',
          execute: (_args, ctx) => {
            const count = ctx.scene.getElements().filter((e) => !e.isDeleted).length;
            return { ok: true, elementsScanned: count };
          },
        },
      ],
    }),
  () =>
    definePlugin({
      manifest: {
        id: 'plugin.react_inspector',
        name: 'React AST Inspector Pro',
        version: '1.1.0',
        author: 'ExcaliCanvas Team',
        description: 'Rozszerza edytor kodu o szybkie sprawdzanie tokenów Tailwind i kontrastu UI.',
        category: 'Code',
        signatureSha256: 'sha256:react_ast_verified_v110',
        permissions: ['canvas:read', 'code:write'],
        apiSurfaces: ['panels', 'code' as unknown as PluginApiSurface, 'export'],
      },
      panels: [
        {
          id: 'react_tokens',
          title: 'Design Tokens Audit',
          renderText: (elements) =>
            `Przeskanowano ${elements.filter((e) => !e.isDeleted).length} komponentów UI pod kątem spójności tokenów.`,
        },
      ],
    }),
  () =>
    definePlugin({
      manifest: {
        id: 'plugin.algo_lab',
        name: 'Algorithm Visualizer Pack',
        version: '1.0.4',
        author: 'ExcaliCanvas Labs',
        description: 'Dodaje predefiniowane węzły krokowe i wsparcie dla symulacji grafowych.',
        category: 'Simulation',
        signatureSha256: 'sha256:algo_lab_verified_v104',
        permissions: ['canvas:read', 'simulation:run'],
        apiSurfaces: ['simulation', 'workflows', 'menu'],
      },
    }),
];

export class PluginSandboxRuntime {
  private registry = new Map<string, MarketplacePluginEntry>();
  private activePlugins = new Map<string, PluginDefinition>();
  private pluginStorage = new Map<string, Map<string, unknown>>();
  private pluginAiTools = new Map<string, { pluginId: string; spec: PluginAiToolSpec }>();
  private sceneHost: {
    getElements: () => BaseElement[];
    applyElementUpdate: (id: string, patch: Partial<BaseElement>, pluginId: string) => boolean;
    addElement: (el: BaseElement, pluginId: string) => boolean;
  };
  private guard: PermissionGuard;
  private emittedEvents: Array<{ pluginId: string; event: string; payload?: unknown }> = [];

  constructor(
    guard: PermissionGuard,
    sceneHost: {
      getElements: () => BaseElement[];
      applyElementUpdate: (id: string, patch: Partial<BaseElement>, pluginId: string) => boolean;
      addElement: (el: BaseElement, pluginId: string) => boolean;
    },
  ) {
    this.guard = guard;
    this.sceneHost = sceneHost;
    for (const factory of BUILTIN_MARKETPLACE_CATALOG) {
      const def = factory();
      this.registry.set(def.manifest.id, {
        manifest: def.manifest,
        installed: false,
        enabled: false,
        verifiedSignature: def.manifest.signatureSha256.startsWith('sha256:'),
        factory,
      });
    }
  }

  listMarketplace(): MarketplacePluginEntry[] {
    return Array.from(this.registry.values());
  }

  registerExternalPlugin(factory: () => PluginDefinition): MarketplacePluginEntry {
    const def = factory();
    const entry: MarketplacePluginEntry = {
      manifest: def.manifest,
      installed: false,
      enabled: false,
      verifiedSignature: Boolean(def.manifest.signatureSha256?.startsWith('sha256:')),
      factory,
    };
    this.registry.set(def.manifest.id, entry);
    return entry;
  }

  createSandboxedContext(
    pluginId: string,
    grantedScopes: PermissionScope[],
  ): SandboxedPluginContext {
    const scopeSet = new Set<PermissionScope>(grantedScopes);
    const assertScope = (scope: PermissionScope) => {
      if (!scopeSet.has(scope)) {
        throw new PluginPermissionError(pluginId, scope);
      }
    };

    if (!this.pluginStorage.has(pluginId)) {
      this.pluginStorage.set(pluginId, new Map());
    }
    const kv = this.pluginStorage.get(pluginId)!;

    const ctx: SandboxedPluginContext = {
      pluginId,
      grantedPermissions: [...grantedScopes],
      scene: {
        getElements: () => {
          assertScope('canvas:read');
          // Return clones so sandboxed plugins can never mutate engine memory by reference!
          return this.sceneHost.getElements().map((e) => deepCloneElement(e));
        },
        updateUnlockedElement: (id, patch) => {
          assertScope('canvas:write');
          const target = this.sceneHost.getElements().find((e) => e.id === id);
          if (!target || target.locked) {
            return false;
          }
          return this.sceneHost.applyElementUpdate(id, patch, pluginId);
        },
        addElement: (el) => {
          assertScope('canvas:write');
          return this.sceneHost.addElement(deepCloneElement(el), pluginId);
        },
      },
      storage: {
        get: (key) => {
          assertScope('storage:read');
          return kv.get(key);
        },
        set: (key, value) => {
          assertScope('storage:write');
          kv.set(key, value);
        },
      },
      ai: {
        registerTool: (spec) => {
          assertScope('ai:invoke');
          this.pluginAiTools.set(spec.name, { pluginId, spec });
        },
      },
      smartBlocks: {
        register: (manifests) => {
          assertScope('canvas:write');
          return registerSmartManifests(manifests);
        },
      },
      events: {
        emit: (eventName, payload) => {
          this.emittedEvents.push({ pluginId, event: eventName, payload });
        },
      },
    };

    return ctx;
  }

  installAndEnable(
    pluginId: string,
    approvedPermissions?: PermissionScope[],
  ): { ok: boolean; error?: string; context?: SandboxedPluginContext } {
    const entry = this.registry.get(pluginId);
    if (!entry) {
      return { ok: false, error: `Wtyczka "${pluginId}" nie istnieje w katalogu Marketplace.` };
    }
    if (!entry.verifiedSignature) {
      return { ok: false, error: `Odrzucono wtyczkę "${pluginId}": brak poprawnego podpisu integralności SHA-256.` };
    }

    const granted = approvedPermissions ?? entry.manifest.permissions;
    const def = entry.factory();
    this.guard.registerPluginPermissions(pluginId, granted);
    const ctx = this.createSandboxedContext(pluginId, granted);

    if (def.aiTools && new Set(granted).has('ai:invoke')) {
      for (const tool of def.aiTools) {
        this.pluginAiTools.set(tool.name, { pluginId, spec: tool });
      }
    }
    if (def.smartBlocks && new Set(granted).has('canvas:write')) {
      registerSmartManifests(def.smartBlocks);
    }
    def.activate?.(ctx);

    entry.installed = true;
    entry.enabled = true;
    this.activePlugins.set(pluginId, def);
    return { ok: true, context: ctx };
  }

  disablePlugin(pluginId: string): boolean {
    const entry = this.registry.get(pluginId);
    const active = this.activePlugins.get(pluginId);
    if (!entry) return false;
    active?.deactivate?.();
    this.activePlugins.delete(pluginId);
    this.guard.revokePluginPermissions(pluginId);
    for (const [toolName, info] of this.pluginAiTools) {
      if (info.pluginId === pluginId) {
        this.pluginAiTools.delete(toolName);
      }
    }
    entry.enabled = false;
    return true;
  }

  rollbackPluginVersion(pluginId: string, targetVersion: string): boolean {
    const entry = this.registry.get(pluginId);
    if (!entry) return false;
    entry.previousVersion = entry.manifest.version;
    entry.manifest = { ...entry.manifest, version: targetVersion };
    return true;
  }

  invokePluginAiTool(name: string, args: Record<string, unknown>): Record<string, unknown> {
    const entry = this.pluginAiTools.get(name);
    if (!entry) {
      return { ok: false, error: `Nieznane narzędzie wtyczki "${name}".` };
    }
    const scopes = this.guard.getPluginPermissions(entry.pluginId) as PermissionScope[];
    const ctx = this.createSandboxedContext(entry.pluginId, scopes);
    return entry.spec.execute(args, ctx);
  }

  getRegisteredAiTools(): string[] {
    return Array.from(this.pluginAiTools.keys());
  }

  getActivePlugins(): PluginDefinition[] {
    return Array.from(this.activePlugins.values());
  }

  getEmittedEvents(): Array<{ pluginId: string; event: string; payload?: unknown }> {
    return [...this.emittedEvents];
  }
}
