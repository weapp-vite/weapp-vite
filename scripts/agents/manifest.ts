import type { AgentManifest } from './types'
import path from 'node:path'
import { TEMPLATE_DEFINITIONS } from '../../packages/create-weapp-vite/src/templates'

const content = (name: string) => path.join('scripts/agents/content', name)
const templateNames = TEMPLATE_DEFINITIONS.map(template => template.id)
const sharedTemplateContent: Partial<Record<string, string>> = {
  'lib': 'default',
  'tailwindcss': 'default',
  'tdesign': 'default',
  'vant': 'default',
  'wevu-tdesign': 'wevu',
}

export const agentManifest: AgentManifest = {
  version: 1,
  generatorVersion: '1',
  sections: {
    'shared.docs-first': { id: 'shared.docs-first', contentFile: content('shared-docs-first.md') },
    'shared.local-overlay': { id: 'shared.local-overlay', contentFile: content('shared-local-overlay.md') },
    'shared.template-runtime-host': { id: 'shared.template-runtime-host', contentFile: content('shared-template-runtime-host.md') },
    'root.intro': { id: 'root.intro', contentFile: content('root-intro.md') },
    'dashboard.intro': { id: 'dashboard.intro', contentFile: content('dashboard-intro.md') },
    'dashboard.checks': { id: 'dashboard.checks', contentFile: content('dashboard-01-required-checks.md') },
    'dashboard.vue-config': { id: 'dashboard.vue-config', contentFile: content('dashboard-02-vue-type-configuration-guard.md') },
    'dashboard.ui-validation': { id: 'dashboard.ui-validation', contentFile: content('dashboard-03-real-ui-validation.md') },
    'dashboard-ui-lab.intro': { id: 'dashboard-ui-lab.intro', contentFile: content('dashboard-ui-lab-intro.md') },
    'dashboard-ui-lab.workflow': { id: 'dashboard-ui-lab.workflow', contentFile: content('dashboard-ui-lab-01-required-workflow.md') },
    'dashboard-ui-lab.validation': { id: 'dashboard-ui-lab.validation', contentFile: content('dashboard-ui-lab-02-validation-notes.md') },
  },
  layers: {
    'shared': {
      include: ['shared.docs-first', 'shared.local-overlay'],
    },
    'root': {
      include: ['shared.local-overlay', 'root.intro'],
    },
    'dashboard': {
      base: 'shared',
      include: ['dashboard.intro', 'dashboard.checks', 'dashboard.vue-config', 'dashboard.ui-validation'],
    },
    'dashboard-ui-lab': {
      base: 'shared',
      include: ['dashboard-ui-lab.intro', 'dashboard-ui-lab.workflow', 'dashboard-ui-lab.validation'],
    },
    'template-runtime-host': {
      include: ['shared.template-runtime-host'],
    },
  },
  documents: [
    { path: 'AGENTS.md', title: 'AGENTS Guidelines (Global Baseline)', layer: 'root' },
    { path: 'packages/dashboard/AGENTS.md', title: 'AGENTS Guidelines for @weapp-vite/dashboard', layer: 'dashboard' },
    { path: 'apps/dashboard-ui-lab/AGENTS.md', title: 'AGENTS Guidelines for dashboard-ui-lab', layer: 'dashboard-ui-lab' },
  ],
  templates: Object.fromEntries(templateNames.map(name => [name, {
    title: 'AGENTS Guidelines',
    layer: `template:${name}`,
  }])),
}

for (const name of Object.keys(agentManifest.templates)) {
  const sectionId = `template.${name}`
  agentManifest.sections[sectionId] = {
    id: sectionId,
    contentFile: content(`template-${sharedTemplateContent[name] ?? name}.md`),
  }
  agentManifest.layers[`template:${name}`] = {
    base: name === 'wevu-varo' ? 'template:wevu' : 'template-runtime-host',
    include: [sectionId],
  }
}

export const AGENTS_MANIFEST_PATH = path.resolve(import.meta.dirname, 'manifest.ts')
