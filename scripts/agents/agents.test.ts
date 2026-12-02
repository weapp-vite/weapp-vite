import { execFile } from 'node:child_process'
import path from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import { generatedAgentGuidelines } from '../../packages/create-weapp-vite/src/generated/agents'
import { recommendedSkillsInstallation } from '../../packages/create-weapp-vite/src/skills'
import { TEMPLATE_DEFINITIONS } from '../../packages/create-weapp-vite/src/templates'
import { discoverPackageSkills } from '../../skills/scripts/package-skills.mjs'
import { renderInstallTable, renderPackageSkillList, replaceGeneratedBlock } from './generatedDocs'
import { agentManifest } from './manifest'
import { AGENTS_GENERATED_MARKER, renderAgentDocument } from './render'
import { AgentManifestError, resolveLayer, validateManifest } from './resolve'

describe('agent manifest', () => {
  it('executes the CLI entrypoint through native Node file URLs', async () => {
    const root = path.resolve(import.meta.dirname, '../..')
    const { stdout } = await promisify(execFile)(process.execPath, [
      '--import',
      'tsx',
      'scripts/agents/cli.ts',
      '--target',
      'AGENTS.md',
      '--check',
    ], { cwd: root })
    expect(stdout.trim()).toBe('[agents] checked 1 file(s)')
  })

  it('validates the repository manifest and resolves every layer', async () => {
    expect(validateManifest(agentManifest).issues).toEqual([])
    expect((await resolveLayer(agentManifest, 'root')).map(section => section.id)).toContain('root.testing')
    expect((await resolveLayer(agentManifest, 'weapp-vite')).map(section => section.id)).toContain('weapp-vite.runtime')
    for (const layer of Object.keys(agentManifest.layers)) {
      expect((await resolveLayer(agentManifest, layer)).length).toBeGreaterThan(0)
    }
  })

  it('lists every discovered package skill owner in the root skills section', async () => {
    const content = (await resolveLayer(agentManifest, 'root')).find(section => section.id === 'root.skills')?.content ?? ''
    expect(content).not.toContain('{{ PACKAGE_SKILLS }}')
    for (const pkg of await discoverPackageSkills()) {
      expect(content).toContain(`\`${pkg.directory}/skills/\`: ${pkg.skills.map(skill => `\`${skill}\``).join(', ')}`)
    }
  })

  it('renders and applies the generated doc blocks', () => {
    const packages = [{ name: 'pkg-a', directory: 'packages/a', skills: ['skill-a', 'skill-b'] }]
    const list = renderPackageSkillList(packages)
    expect(list).toBe('- `packages/a/skills/`: `skill-a`, `skill-b`')
    const claudeMarkers = ['<!-- package-skills:start -->', '<!-- package-skills:end -->']
    const claude = 'Intro\n<!-- package-skills:start -->\nold\n<!-- package-skills:end -->\nOutro\n'
    expect(replaceGeneratedBlock('CLAUDE.md', claude, claudeMarkers, list))
      .toBe('Intro\n<!-- package-skills:start -->\n- `packages/a/skills/`: `skill-a`, `skill-b`\n<!-- package-skills:end -->\nOutro\n')
    expect(() => replaceGeneratedBlock('CLAUDE.md', 'no markers', claudeMarkers, list)).toThrow(/markers/)
    const table = renderInstallTable(packages)
    expect(table).toBe('| 直接依赖包 | 随包 skills |\n| --- | --- |\n| `pkg-a` | `skill-a`、`skill-b` |')
    const guideMarkers = ['<!-- package-install-table:start -->', '<!-- package-install-table:end -->']
    const guide = 'Intro\n<!-- package-install-table:start -->\nold\n<!-- package-install-table:end -->\nOutro\n'
    expect(replaceGeneratedBlock('website/guide/skills.md', guide, guideMarkers, table))
      .toBe('Intro\n<!-- package-install-table:start -->\n| 直接依赖包 | 随包 skills |\n| --- | --- |\n| `pkg-a` | `skill-a`、`skill-b` |\n<!-- package-install-table:end -->\nOutro\n')
  })

  it('checks the CLAUDE.md package skill block through the CLI', async () => {
    const root = path.resolve(import.meta.dirname, '../..')
    const { stdout } = await promisify(execFile)(process.execPath, [
      '--import',
      'tsx',
      'scripts/agents/cli.ts',
      '--target',
      'CLAUDE.md',
      '--check',
    ], { cwd: root })
    expect(stdout.trim()).toBe('[agents] checked 1 file(s)')
  })

  it('checks the consumer install table through the CLI', async () => {
    const root = path.resolve(import.meta.dirname, '../..')
    const { stdout } = await promisify(execFile)(process.execPath, [
      '--import',
      'tsx',
      'scripts/agents/cli.ts',
      '--target',
      'website/guide/skills.md',
      '--check',
    ], { cwd: root })
    expect(stdout.trim()).toBe('[agents] checked 1 file(s)')
  })

  it('generates a profile for every create-weapp-vite template', () => {
    expect(Object.keys(generatedAgentGuidelines).sort()).toEqual(Object.keys(agentManifest.templates).sort())
    for (const content of Object.values(generatedAgentGuidelines)) {
      expect(content).toContain('agents-generated: v1')
      expect(content).toContain('## Local Overlay')
    }
  })

  it.each(TEMPLATE_DEFINITIONS)('derives $id recommendations from the same metadata as installation', async (template) => {
    const sections = await resolveLayer(agentManifest, `template:${template.id}`)
    const content = sections.map(section => section.content).join('\n')
    expect(content).toContain(recommendedSkillsInstallation(template.id).command)
    const recommendedNames = [...content.matchAll(/`\$([^`]+)`/g)].map(match => match[1])
    expect(recommendedNames).toEqual(template.skills)
    expect(content).not.toContain('{{ TEMPLATE_SKILLS }}')
  })

  it('detects duplicate sections and inheritance cycles', async () => {
    const duplicate = {
      ...agentManifest,
      layers: {
        ...agentManifest.layers,
        duplicate: { include: ['shared.docs-first', 'shared.docs-first'] },
      },
    }
    await expect(resolveLayer(duplicate, 'duplicate')).rejects.toThrow(AgentManifestError)

    const cycle = {
      ...agentManifest,
      layers: {
        ...agentManifest.layers,
        cycleA: { base: 'cycleB' },
        cycleB: { base: 'cycleA' },
      },
    }
    await expect(resolveLayer(cycle, 'cycleA')).rejects.toThrow(/inheritance cycle/)
  })

  it('renders stable metadata and normalized line endings', () => {
    const rendered = renderAgentDocument(
      agentManifest,
      { title: 'Example', sections: [{ id: 'example', content: '## Rules\r\n\r\n- keep it stable' }] },
      'test:example',
    )
    expect(rendered).toContain(AGENTS_GENERATED_MARKER)
    expect(rendered).toContain('manifest-version: 1')
    expect(rendered).not.toContain('\r')
    expect(rendered.endsWith('\n')).toBe(true)
  })
})
