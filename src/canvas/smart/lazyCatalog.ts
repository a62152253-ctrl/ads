import type { BaseElement } from '../core/types';
import {
  getSmartShapeManifest,
  registerSmartManifests,
  registerSmartTemplates,
} from './coreRegistry';
import { getSmartBlockPayload } from './types';

export type SmartPackId =
  | 'ext50'
  | 'proExpansion'
  | 'domainBundles'
  | 'presetsPlus'
  | 'industryPacks'
  | 'dataAiCloud'
  | 'finalStretch'
  | 'quantumBio';

let fullCatalogPromise: Promise<void> | null = null;
let fullTemplatesPromise: Promise<void> | null = null;
const loadedPacks = new Set<SmartPackId>();

export async function loadSmartCatalogPack(packId: SmartPackId): Promise<void> {
  if (loadedPacks.has(packId)) return;
  loadedPacks.add(packId);
  switch (packId) {
    case 'ext50': {
      const m = await import('./catalogExt50');
      registerSmartManifests(m.EXT_50_MANIFESTS);
      break;
    }
    case 'proExpansion': {
      const m = await import('./catalogProExpansion');
      registerSmartManifests(m.PRO_EXPANSION_60_MANIFESTS);
      break;
    }
    case 'domainBundles': {
      const m = await import('./catalogDomainBundles');
      registerSmartManifests(m.DOMAIN_BUNDLES_80_MANIFESTS);
      break;
    }
    case 'presetsPlus': {
      const m = await import('./smartBlockPresetsPlus');
      registerSmartManifests(m.EXTRA_PRESET_BLOCKS_40);
      break;
    }
    case 'industryPacks': {
      const m = await import('./catalogIndustryPacks');
      registerSmartManifests(m.INDUSTRY_PACKS_60_MANIFESTS);
      break;
    }
    case 'dataAiCloud': {
      const m = await import('./catalogDataAiCloudPack');
      registerSmartManifests(m.DATA_AI_CLOUD_PACK_65);
      break;
    }
    case 'finalStretch': {
      const m = await import('./catalogFinalStretchPack');
      registerSmartManifests(m.FINAL_STRETCH_75_MANIFESTS);
      break;
    }
    case 'quantumBio': {
      const m = await import('./catalogQuantumBioPack');
      registerSmartManifests(m.QUANTUM_BIO_55_MANIFESTS);
      break;
    }
  }
}

export function ensureAllSmartCatalogsLoaded(): Promise<void> {
  if (!fullCatalogPromise) {
    fullCatalogPromise = Promise.all([
      loadSmartCatalogPack('ext50'),
      loadSmartCatalogPack('proExpansion'),
      loadSmartCatalogPack('domainBundles'),
      loadSmartCatalogPack('presetsPlus'),
      loadSmartCatalogPack('industryPacks'),
      loadSmartCatalogPack('dataAiCloud'),
      loadSmartCatalogPack('finalStretch'),
      loadSmartCatalogPack('quantumBio'),
    ]).then(() => undefined);
  }
  return fullCatalogPromise;
}

export function ensureAllSmartTemplatesLoaded(): Promise<void> {
  if (!fullTemplatesPromise) {
    fullTemplatesPromise = Promise.all([
      import('./templatesExpansion').then((m) => registerSmartTemplates(m.PRO_TEMPLATES_10)),
      import('./templatesDomainPacks').then((m) => registerSmartTemplates(m.DOMAIN_TEMPLATES_18)),
      import('./templatesIndustryPacks').then((m) => registerSmartTemplates(m.INDUSTRY_TEMPLATES_15)),
      import('./templatesDataAiPro').then((m) => registerSmartTemplates(m.DATA_AI_TEMPLATES_15)),
      import('./templatesFinalStretchPack').then((m) => registerSmartTemplates(m.FINAL_STRETCH_TEMPLATES_15)),
      import('./templatesQuantumBioPack').then((m) => registerSmartTemplates(m.QUANTUM_BIO_TEMPLATES_15)),
    ]).then(() => undefined);
  }
  return fullTemplatesPromise;
}

export async function ensureSmartAssetsReady(): Promise<void> {
  await Promise.all([ensureAllSmartCatalogsLoaded(), ensureAllSmartTemplatesLoaded()]);
}

export async function ensureSmartManifestsForElements(elements: BaseElement[]): Promise<boolean> {
  const needsExtended = elements.some((el) => {
    const payload = getSmartBlockPayload(el);
    return Boolean(payload && !getSmartShapeManifest(payload.shapeId));
  });
  if (!needsExtended) return false;
  await ensureAllSmartCatalogsLoaded();
  return true;
}

export function isFullSmartCatalogLoaded(): boolean {
  return loadedPacks.size === 8;
}
