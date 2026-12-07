import { CORE_SMART_TEMPLATES } from './coreTemplates';
import { DATA_AI_TEMPLATES_15 } from './templatesDataAiPro';
import { DOMAIN_TEMPLATES_18 } from './templatesDomainPacks';
import { FINAL_STRETCH_TEMPLATES_15 } from './templatesFinalStretchPack';
import { INDUSTRY_TEMPLATES_15 } from './templatesIndustryPacks';
import { QUANTUM_BIO_TEMPLATES_15 } from './templatesQuantumBioPack';
import { PRO_TEMPLATES_10 } from './templatesExpansion';
import type { SmartTemplateManifest } from './types';

export const SMART_TEMPLATES: SmartTemplateManifest[] = [
  ...CORE_SMART_TEMPLATES,
  ...PRO_TEMPLATES_10,
  ...DOMAIN_TEMPLATES_18,
  ...INDUSTRY_TEMPLATES_15,
  ...DATA_AI_TEMPLATES_15,
  ...FINAL_STRETCH_TEMPLATES_15,
  ...QUANTUM_BIO_TEMPLATES_15,
];
