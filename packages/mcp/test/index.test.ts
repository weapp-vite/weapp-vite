import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { createMcpHandler } from '@modelcontextprotocol/server'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { loadExposedCatalog } from '@/catalog'
import { runCommand } from '@/commandOps'
import { EXPOSED_PACKAGES } from '@/constants'
import { resolveExposedPackage } from '@/exposedPackages'
import { readFileContent } from '@/fileOps'
import { createWeappViteMcpServerFactory } from '@/server'
import { resolveWorkspaceRoot } from '@/workspace'

const workspaceRoot = resolveWorkspaceRoot(path.resolve(import.meta.dirname, '../..'))
const tempDirs: string[] = []

interface ModernMcpClientHarness {
  client: Client
  close: () => Promise<void>
}

async function createModernMcpClient(root: string): Promise<ModernMcpClientHarness> {
  const factory = await createWeappViteMcpServerFactory({ workspaceRoot: root })
  const handler = createMcpHandler(() => factory.createServer())
  const transport = new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), {
    fetch: (url, init) => handler.fetch(new Request(url, init)),
  })
  const client = new Client({
    name: '@weapp-vite/mcp-test',
    version: '1.0.0',
  }, {
    versionNegotiation: {
      mode: { pin: '2026-07-28' },
    },
  })
  await client.connect(transport)

  return {
    client,
    close: async () => {
      await client.close()
      await handler.close()
    },
  }
}

async function createInstalledWorkspaceFixture() {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'weapp-vite-mcp-installed-'))
  tempDirs.push(root)

  await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({
    name: 'fixture-app',
    private: true,
  }, null, 2))

  await fs.mkdir(path.join(root, 'node_modules', 'weapp-vite', 'bin'), { recursive: true })
  await fs.mkdir(path.join(root, 'node_modules', 'weapp-vite', 'dist', 'docs'), { recursive: true })
  await fs.mkdir(path.join(root, 'node_modules', 'wevu'), { recursive: true })
  await fs.mkdir(path.join(root, 'node_modules', '@wevu', 'compiler'), { recursive: true })

  await fs.writeFile(path.join(root, 'node_modules', 'weapp-vite', 'package.json'), JSON.stringify({
    name: 'weapp-vite',
    version: '6.12.4',
    scripts: {
      dev: 'node bin/weapp-vite.js dev',
    },
    bin: {
      'weapp-vite': 'bin/weapp-vite.js',
    },
  }, null, 2))
  await fs.writeFile(path.join(root, 'node_modules', 'weapp-vite', 'bin', 'weapp-vite.js'), 'console.log("fixture weapp-vite cli")\n')
  await fs.writeFile(path.join(root, 'node_modules', 'weapp-vite', 'dist', 'docs', 'README.md'), '# Installed weapp-vite docs\n')

  await fs.writeFile(path.join(root, 'node_modules', 'wevu', 'package.json'), JSON.stringify({
    name: 'wevu',
    version: '6.12.4',
    scripts: {
      build: 'echo build',
    },
  }, null, 2))
  await fs.writeFile(path.join(root, 'node_modules', '@wevu', 'compiler', 'package.json'), JSON.stringify({
    name: '@wevu/compiler',
    version: '6.12.4',
    scripts: {
      build: 'echo build',
    },
  }, null, 2))

  return root
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map(dir => fs.rm(dir, { recursive: true, force: true })))
})

describe('catalog', () => {
  it('loads all exposed package summaries', async () => {
    const catalog = await loadExposedCatalog(workspaceRoot)
    expect(catalog.map(item => item.id)).toEqual([
      'weapp-vite',
      'wevu',
      'wevu-compiler',
    ])
    expect(catalog[0]?.packageName).toBeTruthy()
    expect(catalog[0]?.scripts.length).toBeGreaterThan(0)
  })

  it('loads installed-package summaries from node_modules workspaces', async () => {
    const installedWorkspaceRoot = await createInstalledWorkspaceFixture()

    const catalog = await loadExposedCatalog(installedWorkspaceRoot)

    expect(catalog.map(item => item.id)).toEqual([
      'weapp-vite',
      'wevu',
      'wevu-compiler',
    ])
    expect(catalog[0]?.relativePath).toBe(path.join('node_modules', 'weapp-vite'))
    expect(catalog[0]?.docs.readme?.endsWith(path.join('node_modules', 'weapp-vite', 'dist', 'docs', 'README.md'))).toBe(true)
    expect(catalog[1]?.docs.readme).toBeUndefined()
  })
})

describe('file operations', () => {
  it('reads file snippet from package path', async () => {
    const packageRoot = path.join(workspaceRoot, EXPOSED_PACKAGES['weapp-vite'].relativePath)
    const result = await readFileContent(packageRoot, 'README.md', {
      startLine: 1,
      endLine: 6,
    })
    expect(result.content).toContain('Weapp Vite')
  })

  it('rejects path traversal', async () => {
    const packageRoot = path.join(workspaceRoot, EXPOSED_PACKAGES['weapp-vite'].relativePath)
    await expect(readFileContent(packageRoot, '../package.json')).rejects.toThrow('路径越界')
  })
})

describe('command runner', () => {
  it('executes node command with output', async () => {
    const result = await runCommand(workspaceRoot, 'node', ['-e', 'console.log("mcp-ok")'])
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('mcp-ok')
  })

  it('blocks unsupported commands', async () => {
    await expect(runCommand(workspaceRoot, 'bash', ['-lc', 'echo nope'])).rejects.toThrow('不允许的命令')
  })
})

describe('mcp server registration', () => {
  let harness: ModernMcpClientHarness

  beforeAll(async () => {
    harness = await createModernMcpClient(workspaceRoot)
  })

  afterAll(async () => {
    await harness.close()
  })

  it('negotiates the MCP 2026-07-28 protocol era', () => {
    expect(harness.client.getProtocolEra()).toBe('modern')
  })

  it('exposes core tools through the MCP v2 protocol', async () => {
    const { tools } = await harness.client.listTools()
    expect(tools.map(tool => tool.name)).toEqual(expect.arrayContaining([
      'workspace_catalog',
      'read_source_file',
      'search_source_code',
      'run_package_script',
      'run_weapp_vite_cli',
      'take_weapp_screenshot',
      'compare_weapp_screenshot',
      'run_repo_command',
      'weapp_devtools_connect',
      'weapp_devtools_active_page',
      'weapp_devtools_console',
      'weapp_runtime_find_node',
      'weapp_runtime_find_node_by_xpath',
      'weapp_runtime_tap_node',
    ]))
    for (const tool of tools) {
      expect(tool.title, `missing title on ${tool.name}`).toBeTruthy()
      expect(tool.annotations, `missing annotations on ${tool.name}`).toBeDefined()
      expect(tool.outputSchema, `missing outputSchema on ${tool.name}`).toBeDefined()
    }
    const readTool = tools.find(tool => tool.name === 'read_source_file')
    expect(readTool?.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    })
    const commandTool = tools.find(tool => tool.name === 'run_repo_command')
    expect(commandTool?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
      openWorldHint: true,
    })
    for (const name of ['weapp_devtools_host_api', 'weapp_runtime_invoke_page', 'weapp_runtime_invoke_component']) {
      expect(tools.find(tool => tool.name === name)?.annotations, name).toMatchObject({
        readOnlyHint: false,
        destructiveHint: true,
        openWorldHint: true,
      })
    }
    for (const name of ['weapp_devtools_capture', 'take_weapp_screenshot', 'compare_weapp_screenshot']) {
      expect(tools.find(tool => tool.name === name)?.annotations, name).toMatchObject({
        readOnlyHint: false,
        destructiveHint: true,
      })
    }
  })

  it('throws protocol errors when reading invalid source template resources', async () => {
    await expect(harness.client.readResource({
      uri: 'weapp-vite://source/unknown-pkg?path=README.md',
    })).rejects.toThrow(/未知 package/)
  })

  it('exposes documentation resources through the MCP v2 protocol', async () => {
    const { resources } = await harness.client.listResources()
    expect(resources.map(resource => resource.uri)).toEqual(expect.arrayContaining([
      'weapp-vite://workspace/catalog',
      'weapp-vite://docs/weapp-vite/README.md',
      'weapp-vite://docs/wevu/README.md',
    ]))
  })

  it('creates an MCP v2 server for installed-package workspaces', async () => {
    const installedWorkspaceRoot = await createInstalledWorkspaceFixture()
    const installedHarness = await createModernMcpClient(installedWorkspaceRoot)
    try {
      const installedCli = await resolveExposedPackage(installedWorkspaceRoot, 'weapp-vite')
      const { resources } = await installedHarness.client.listResources()

      expect(installedCli.cliPath?.endsWith(path.join('node_modules', 'weapp-vite', 'bin', 'weapp-vite.js'))).toBe(true)
      expect(resources.map(resource => resource.uri)).toContain('weapp-vite://docs/weapp-vite/README.md')
    }
    finally {
      await installedHarness.close()
    }
  })

  it('resolves installed weapp-vite cli entries for command execution', async () => {
    const installedWorkspaceRoot = await createInstalledWorkspaceFixture()
    const installedCli = await resolveExposedPackage(installedWorkspaceRoot, 'weapp-vite')

    const result = await runCommand(installedWorkspaceRoot, 'node', [installedCli.cliPath!])

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('fixture weapp-vite cli')
  })
})
