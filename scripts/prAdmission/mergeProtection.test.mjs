import { describe, expect, it, vi } from 'vitest'
import { liveFixture } from './fixtures.mjs'
import { checkLiveMergeProtection, validateMergeProtectionPolicy } from './mergeProtection.mjs'
import { exitCode } from './report.mjs'

function fixture() {
  const { policy: admission, protection } = liveFixture()
  const state = { policy: admission.mergeProtection, protection, rules: [], rulesets: {} }
  const gh = vi.fn(async (args) => {
    const endpoint = args.at(-1)
    let value
    if (endpoint.endsWith('/protection')) {
      value = state.protection
    }
    else if (endpoint.includes('/rules/branches/')) {
      const page = Number(new URL(`https://api.github.com/${endpoint}`).searchParams.get('page'))
      value = state.pages ? state.pages[page - 1] : state.rules
    }
    else {
      const id = /\/rulesets\/(\d+)\?/u.exec(endpoint)?.[1]
      value = state.rulesets[id]
    }
    if (value instanceof Error) {
      throw value
    }
    if (value === undefined) {
      throw new Error(`unexpected fixture endpoint: ${endpoint}`)
    }
    return JSON.stringify(value)
  })
  return Object.assign(state, { gh, options: { repository: 'example/project', root: '.', gh } })
}

function withClassicCheck(state, context = state.policy.forbiddenRequiredStatusCheck) {
  state.protection.required_status_checks = {
    strict: true,
    contexts: [context],
    checks: [{ context, app_id: 15368 }],
  }
}

function withRuleset(state, context = state.policy.forbiddenRequiredStatusCheck) {
  state.protection = new Error('HTTP 404')
  const rule = {
    type: 'required_status_checks',
    ruleset_id: 17,
    ruleset_source: 'example/project',
    ruleset_source_type: 'Repository',
    parameters: {
      strict_required_status_checks_policy: true,
      required_status_checks: [{ context, integration_id: 15368 }],
    },
  }
  const ruleset = {
    id: 17,
    source: rule.ruleset_source,
    source_type: rule.ruleset_source_type,
    target: 'branch',
    enforcement: 'active',
    bypass_actors: [],
    current_user_can_bypass: 'never',
    rules: [{ type: rule.type, parameters: structuredClone(rule.parameters) }],
  }
  state.rules = [rule]
  state.rulesets[17] = ruleset
  return { rule, ruleset }
}

const audit = state => checkLiveMergeProtection(state.policy, state.options)

describe('merge protection policy', () => {
  it('returns the approved policy without copying it', () => {
    const { policy } = fixture()
    expect(validateMergeProtectionPolicy(policy)).toBe(policy)
  })

  it.each([
    ['branch', 'other'],
    ['forbiddenRequiredStatusCheck', 'another check'],
    ['forbiddenRequiredStatusCheck', ''],
  ])('rejects malformed %s', (key, value) => {
    const { policy } = fixture()
    policy[key] = value
    expect(() => validateMergeProtectionPolicy(policy)).toThrow(TypeError)
  })

  it.each(['branch', 'forbiddenRequiredStatusCheck'])('requires %s', (key) => {
    const { policy } = fixture()
    delete policy[key]
    expect(() => validateMergeProtectionPolicy(policy)).toThrow(TypeError)
  })

  it.each([
    ['mergeQueue', undefined],
    ['mergeQueue.enabled', false],
    ['mergeQueue.requiredStatusCheck', 'PR snapshot checks'],
    ['mergeQueue.initialGroupSize', 2],
    ['mergeQueue.strategy', 'lifo'],
  ])('rejects invalid %s', (path, value) => {
    const { policy } = fixture()
    if (path === 'mergeQueue') {
      delete policy.mergeQueue
    }
    else {
      policy.mergeQueue[path.split('.')[1]] = value
    }
    expect(() => validateMergeProtectionPolicy(policy)).toThrow(TypeError)
  })

  it.each([null, undefined, {}, []])('rejects missing policy: %j', (policy) => {
    expect(() => validateMergeProtectionPolicy(policy)).toThrow(TypeError)
  })
})

describe('read-only live merge protection audit', () => {
  it('accepts an empty classic required-check list after reading effective rules', async () => {
    const state = fixture()
    expect(exitCode(await audit(state))).toBe(0)
    expect(state.gh.mock.calls.map(([args]) => args.at(-1))).toEqual([
      'repos/example/project/branches/main/protection',
      'repos/example/project/rules/branches/main?per_page=100&page=1',
    ])
  })

  it('allows other required checks in classic branch protection', async () => {
    const state = fixture()
    withClassicCheck(state, 'other')
    expect(exitCode(await audit(state))).toBe(0)
  })

  it('accepts the GitHub response that omits disabled required status checks', async () => {
    const state = fixture()
    delete state.protection.required_status_checks
    expect(exitCode(await audit(state))).toBe(0)
  })

  it('rejects the prohibited context in classic contexts even when checks is empty', async () => {
    const state = fixture()
    state.protection.required_status_checks = {
      strict: true,
      contexts: [state.policy.forbiddenRequiredStatusCheck],
      checks: [],
    }
    expect(exitCode(await audit(state))).toBe(1)
  })

  it('rejects the prohibited context reported by checks', async () => {
    const state = fixture()
    withClassicCheck(state)
    state.protection.required_status_checks.contexts = ['other']
    expect(exitCode(await audit(state))).toBe(1)
  })

  it.each([
    ['disabled protection', (state) => { state.protection.enabled = false }],
    ['disabled status enforcement', (state) => { state.protection.required_status_checks.enforcement_level = 'off' }],
  ])('does not treat %s as an active requirement', async (_name, mutate) => {
    const state = fixture()
    withClassicCheck(state)
    mutate(state)
    expect(exitCode(await audit(state))).toBe(0)
  })

  it('accepts an unprotected branch only after successfully reading its effective rules', async () => {
    const state = fixture()
    state.protection = new Error('HTTP 404')
    expect(exitCode(await audit(state))).toBe(0)
    expect(state.gh.mock.calls.map(([args]) => args.at(-1))).toEqual([
      'repos/example/project/branches/main/protection',
      'repos/example/project/rules/branches/main?per_page=100&page=1',
    ])
  })

  it('rejects an active ruleset that requires PR snapshot checks', async () => {
    const state = fixture()
    withRuleset(state)
    expect(exitCode(await audit(state))).toBe(1)
    expect(state.gh.mock.calls.map(([args]) => args.at(-1))).toEqual([
      'repos/example/project/branches/main/protection',
      'repos/example/project/rules/branches/main?per_page=100&page=1',
      'repos/example/project/rulesets/17?includes_parents=true',
    ])
  })

  it('allows unrelated checks in an active ruleset', async () => {
    const state = fixture()
    withRuleset(state, 'other')
    expect(exitCode(await audit(state))).toBe(0)
  })

  it.each(['disabled', 'evaluate'])('does not treat a %s ruleset as an active requirement', async (enforcement) => {
    const state = fixture()
    const { ruleset } = withRuleset(state)
    ruleset.enforcement = enforcement
    expect(exitCode(await audit(state))).toBe(0)
  })

  it('checks inherited active rulesets', async () => {
    const state = fixture()
    const { rule, ruleset } = withRuleset(state, 'other')
    rule.ruleset_source_type = 'Organization'
    rule.ruleset_source = 'example'
    ruleset.source_type = 'Organization'
    ruleset.source = 'example'
    expect(exitCode(await audit(state))).toBe(0)
  })

  it('reads a ruleset only once for duplicate effective rules', async () => {
    const state = fixture()
    const { rule } = withRuleset(state, 'other')
    state.rules.unshift(structuredClone(rule))
    expect(exitCode(await audit(state))).toBe(0)
    expect(state.gh).toHaveBeenCalledTimes(3)
  })

  it('reads every effective-rules page before accepting the policy', async () => {
    const state = fixture()
    state.pages = [Array.from({ length: 100 }, () => ({ type: 'deletion' })), []]
    expect(exitCode(await audit(state))).toBe(0)
    expect(state.gh.mock.calls.at(-1)[0].at(-1)).toBe('repos/example/project/rules/branches/main?per_page=100&page=2')
  })

  it.each(['HTTP 401', 'HTTP 403', 'network unavailable', 'query timeout'])('does not replace %s with an unverified pass', async (message) => {
    const state = fixture()
    state.protection = new Error(message)
    expect(exitCode(await audit(state))).toBe(2)
    expect(state.gh).toHaveBeenCalledTimes(1)
  })

  it('does not mistake an inaccessible repository for absent protection', async () => {
    const state = fixture()
    state.protection = new Error('HTTP 404')
    state.rules = new Error('HTTP 404')
    expect(exitCode(await audit(state))).toBe(2)
  })

  it.each([
    (state) => { state.protection = {} },
    (state) => { delete state.protection.enforce_admins },
    (state) => { state.protection.required_status_checks = { contexts: [], checks: null } },
    (state) => { state.protection.required_status_checks = { contexts: [null], checks: [] } },
    (state) => { state.protection.required_status_checks = { contexts: [], checks: [{ context: 'other', app_id: '15368' }] } },
    (state) => { state.protection.required_status_checks = { contexts: [], checks: [], enforcement_level: 'unknown' } },
  ])('marks malformed classic protection incomplete', async (mutate) => {
    const state = fixture()
    mutate(state)
    expect(exitCode(await audit(state))).toBe(2)
  })

  it('reports malformed JSON without reading alternate configuration', async () => {
    const state = fixture()
    state.gh.mockResolvedValueOnce('not JSON')
    expect(await audit(state)).toEqual([
      expect.objectContaining({ status: 'error', actual: 'GitHub API 响应不是有效 JSON' }),
    ])
    expect(state.gh).toHaveBeenCalledTimes(1)
  })

  it('rejects invalid policy and repository before contacting GitHub', async () => {
    const state = fixture()
    state.policy.branch = 'other'
    expect(exitCode(await audit(state))).toBe(2)
    expect(exitCode(await checkLiveMergeProtection(fixture().policy, { ...state.options, repository: 'invalid' }))).toBe(2)
    expect(state.gh).not.toHaveBeenCalled()
  })

  it.each([
    (state) => { state.rules = { rules: [] } },
    (state) => {
      withRuleset(state)
      delete state.rules[0].ruleset_id
    },
    (state) => {
      withRuleset(state)
      state.rules[0].parameters.required_status_checks[0].integration_id = '15368'
    },
    (state) => {
      withRuleset(state)
      delete state.rules[0].parameters.strict_required_status_checks_policy
    },
    (state) => {
      withRuleset(state)
      delete state.rulesets[17].rules
    },
    (state) => {
      withRuleset(state)
      state.rulesets[17].source = 'different/project'
    },
    (state) => {
      withRuleset(state)
      state.rulesets[17].enforcement = 'unknown'
    },
    (state) => {
      withRuleset(state)
      state.rulesets[17].rules[0].parameters.required_status_checks[0].context = 'mismatch'
    },
  ])('marks malformed or mismatched effective rules incomplete', async (mutate) => {
    const state = fixture()
    mutate(state)
    expect(exitCode(await audit(state))).toBe(2)
  })

  it.each(['HTTP 403', 'HTTP 404', 'network unavailable'])('preserves incomplete ruleset reads: %s', async (message) => {
    const state = fixture()
    withRuleset(state)
    state.rulesets[17] = new Error(message)
    expect(exitCode(await audit(state))).toBe(2)
  })
})
