import { DATA_AI_CLOUD_PACK_65 } from './catalogDataAiCloudPack';
import { DOMAIN_BUNDLES_80_MANIFESTS } from './catalogDomainBundles';
import { EXT_50_MANIFESTS } from './catalogExt50';
import { FINAL_STRETCH_75_MANIFESTS } from './catalogFinalStretchPack';
import { INDUSTRY_PACKS_60_MANIFESTS } from './catalogIndustryPacks';
import { PRO_EXPANSION_60_MANIFESTS } from './catalogProExpansion';
import { QUANTUM_BIO_55_MANIFESTS } from './catalogQuantumBioPack';
import {
  registerSmartManifests,
  registerSmartTemplates,
} from './coreRegistry';
import { EXTRA_PRESET_BLOCKS_40 } from './smartBlockPresetsPlus';
import { SMART_TEMPLATES as ALL_SMART_TEMPLATES } from './templates';

// Register all extended catalogs & templates synchronously when full smart/index is imported (e.g., tests/SSR).
registerSmartManifests([
  ...EXT_50_MANIFESTS,
  ...PRO_EXPANSION_60_MANIFESTS,
  ...DOMAIN_BUNDLES_80_MANIFESTS,
  ...EXTRA_PRESET_BLOCKS_40,
  ...INDUSTRY_PACKS_60_MANIFESTS,
  ...DATA_AI_CLOUD_PACK_65,
  ...FINAL_STRETCH_75_MANIFESTS,
  ...QUANTUM_BIO_55_MANIFESTS,
]);
registerSmartTemplates(ALL_SMART_TEMPLATES);

export * from './coreRegistry';
