# AGENTS Guidelines (Global Baseline)

<!-- agents-generated: v1 -->
<!-- source: document:AGENTS.md; manifest-version: 1; generator-version: 1 -->

## Local Overlay

- If `AGENTS.local.md` exists in this project or directory, read it after this file and apply its project-specific additions.
- Keep generated `AGENTS.md` files managed by the repository tooling; put user-owned custom rules in `AGENTS.local.md`.

- Apply the nearest directory's guidance before these defaults. Bundlers own build output writes. Keep native fast paths opt-in with a working fallback; require parity and a measured benefit before expanding them.
- Follow [CONTRIBUTING.md](CONTRIBUTING.md) for verification and [test-audit](.agents/skills/test-audit/SKILL.md) when changing coverage. Rebuild changed dependencies consumed from `dist` before direct downstream validation.
- Treat the target mini-program host as authoritative; an environment failure is not a pass. Reproduce issues with the user's input, not a substitute. Follow [the DevTools runbook](skills/weapp-devtools-e2e-best-practices/SKILL.md) for provider parity, isolation and recovery.
- Before E2E, get any required sandbox escalation and acquire the machine lease. Preserve credentials, manually opened projects, and resources you do not own.
- Decide release intent by consumer impact. Follow [release recovery](docs/repoctl-release.md) and the [skills guide](website/guide/skills.md) when relevant.
- Do not push, approve CI, merge, release, or deploy without authorization. When a maintainer delegates continued repair and validation of a PR, that delegation authorizes the agent to approve that PR's `pr-ci-approval` Environment without asking again for each revision. Before each approval, verify that the repository, PR, workflow run, base and head refs, and current head SHA match, and confirm that the pending deployment targets `pr-ci-approval`; approve only the current revision. This authorization does not cover other Environments, release or deployment actions, or bypassing remaining CI, review, or branch-protection requirements. A maintainer must manually merge an official release PR.
- Write new JSDoc in Chinese. Default to Chinese for GitHub-facing text and keep private data and machine-specific paths out of public artifacts.
