import assert from 'node:assert/strict'
import { it } from 'vitest'
import { discoverPackageSkills } from '../../skills/scripts/package-skills.mjs'
import packageSkillIndex from '../../website/.vitepress/data/packageSkills.data.mjs'

it('derives the /ai skill list from package discovery', async () => {
  const { packageSkills } = await packageSkillIndex.load()
  const expected = (await discoverPackageSkills()).flatMap(pkg => pkg.skills).sort()
  assert.deepEqual(packageSkills, expected)
})
