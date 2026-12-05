# CLAUDE.md — repo root

Monorepo for the EOCRM design system. Four packages, managed by npm workspaces.

## Layout

- `packages/design-tokens/` — validated token source plus generated Sass and Kotlin Multiplatform/Compose contracts.
- `packages/design-system/` — `@eocrm/design-system`. The library that ships to the CRM via npmjs (public).
- `packages/design-system-mcp/` — `@eocrm/design-system-mcp`. MCP server that serves a project's pinned design-system docs to AI agents; releases independently (see Publishing).
- `packages/playground/` — local dev gallery + demo pages. **Never published.** The most realistic preview of how the library behaves when consumed.

Each package has its own `CLAUDE.md` with package-specific rules. Read them when working in that package.

## Core invariant (cross-package)

Adding a component to `@eocrm/design-system` is **not complete** until:

1. Unit tests exist alongside the component (`<Name>.test.tsx`)
2. A demo page exists in the playground (`packages/playground/src/pages/components/<Name>Demo.tsx`)
3. The demo is wired into `packages/playground/src/App.tsx` (route), `src/layout/AppShell/navItems.ts` (sidebar nav — `componentGroups`; `AppShell.tsx` only consumes it), `src/pages/components/ComponentsIndex.tsx` (All components grid) and `src/pages/components/overviewSchematics.tsx` (its schematic preview), and — if the demo passes `componentName` to `DemoLayout`, as nearly all do — the component name is added to the `ComponentName` union in `src/pages/mockups/registry.ts`, which that prop is typed to (`componentName` is optional, so a demo may omit both)
4. The component is re-exported from `packages/design-system/src/index.ts`
5. `packages/design-system/docs/components/<Name>.md` is added (TL;DR, "When NOT to use" / anti-patterns, generated props table via `npm run build:docs`; the H1 must be `# \`<Name>\` — <summary>`, since the summary feeds `docs/components/index.json`) plus its index line in `packages/design-system/AI-PRIMER.md`; the component's JSDoc stays a one-line summary + `@see docs/components/<Name>.md`
6. A `CLUSTERS` entry is added in **both** parallel maps — `packages/design-system/src/_meta/manifest.ts` and `packages/design-system/scripts/generate-manifest.mjs` (they are kept in sync) — then `npm run build:manifest` is run from `packages/design-system`. Editing only the `.mjs` leaves `manifest.ts` stale and fails the manifest drift test in `npm test`.

Missing any of these = component does not exist as far as the design system is concerned. Don't merge half-built components.

## Conventions (apply everywhere)

- **Tokens, not raw values.** No raw colors / spacing / radii in any `.module.scss`. Shared token values are edited only in `packages/design-tokens/src/tokens.json`; generated Sass and Kotlin must never be edited directly. Run `npm run tokens:check` after every token change.
- **Components don't place themselves.** A component's root sets no `margin` (a `margin: 0` UA reset aside), non-`relative` `position`, insets, `z-index`, `flex: 1` / `align-self`, grid placement, or `width` other than `100%` / its own intrinsic or computed size (`height: 100%` only to fill a container it exists to fill). Placement is the parent's job; internal parts may be positioned inside the root. Named exceptions (Sticky, TopBar, vertical Divider, Constrain, compound grid items, layout frames, viewport layers) are in `packages/design-system/CLAUDE.md` Hard rule 4.
- **Use `Stack` / `Cluster` for layout**, not ad-hoc `display: flex` divs.
- **Imports in playground always use `@eocrm/design-system`**, never relative paths into the library. Only exception: demo `?raw` source-display imports via the `@lib-source/*` alias.
- **The test-placement principles** in `packages/design-system/CLAUDE.md` ("Test placement") apply to every package's tests, including `packages/design-tokens/test` (Vitest project names are design-system-specific).

## Planning proportionality

For small ad-hoc tasks, implement directly without creating a Superpowers
design spec or implementation-plan document. This includes localized
documentation, copy, badge, comment, and similarly narrow one-file changes
whose intended result is already explicit.

Use the full brainstorm → spec → plan workflow only when the work needs design
decisions, spans multiple coupled changes, or the user explicitly requests a
written spec or plan. Skipping planning paperwork does not skip relevant tests,
formatting, verification, or PR/review gates.

## Work tracking

Bugs and feature requests live in **eocrm, space DS** (keys like `DS-41`), not GitHub issues. Use the eocrm `tasks_*` tools to read and update them, and the `implement-task` skill to take one from open to released and Done. File new defects there as `bug` tasks.

## Git workflow

**Code, configs, and workflows go through PRs — direct pushes to `main` are prohibited.**

Applies to:

- Source code (`*.ts`, `*.tsx`, `*.scss`, `*.css`, `*.js`)
- Build / lint / test config (`package.json`, `tsconfig*.json`, `.stylelintrc.json`, `vite.config.ts`, `vitest.*.ts`, `Makefile`)
- GitHub workflows (`.github/workflows/**`)
- `.gitignore`, `.npmignore`, `.npmrc`, anything that affects the build, test, or release pipeline

Process for those:

1. Branch off `main` (`git checkout -b <kind>/<short-description>`)
2. Commit + push the branch
3. Open a PR (`gh pr create`)
4. Wait for the `Quality / check` status check to pass
5. Merge (squash or merge commit — caller's choice)

**Standalone docs may be direct-pushed.** A `.md` change that is NOT bundled with a code/config/workflow change — typo fixes, restructures, new clarifications, JSDoc-style markdown — can go straight to `main`. Examples: editing root `README.md` or root `CLAUDE.md`. Nothing under `packages/design-system/` is direct-pushable (`AI-PRIMER.md`, `docs/**`, its `README.md` and `CLAUDE.md` included): it goes through the PR + pre-push review. If the doc change is _part of_ a code change, it goes through the same PR as the code.

**Explicit override**: the user may authorize a direct push for any specific change ("just push it", "no PR needed", etc.). When in doubt, default to branch + PR for code; default to direct-push for standalone docs.

## Git hooks

**Hooks MUST be installed.** A `pre-push` hook (managed by Husky) runs prettier, stylelint, ESLint, and typecheck before every push. It exists because the CI quality gate runs the same checks — local failures are cheaper than a red PR.

Installation is automatic: `npm install` (or `make install`) triggers the `prepare` script which sets `core.hooksPath` to `.husky/_` and wires every hook in `.husky/`.

Before doing any work in this repo, verify:

```bash
git config --get core.hooksPath   # must print: .husky/_
test -x .husky/pre-push           # exit 0
```

If either fails, run `npm install` again — do not proceed with code changes until both pass.

**Never bypass with `--no-verify` on your own initiative.** If the hook blocks a push you believe is correct, the right move is to (a) fix the failing check, or (b) explain the failure to the user and let them decide whether to authorize the bypass. A hook bypass without authorization defeats the purpose of having the hook.

## Publishing

Releases are automatic. Merging to `main` triggers the `Release` workflow (`.github/workflows/release.yml`): it runs the quality gate, and **if the library changed** auto-increments from the latest `v*` tag (patch by default), refuses to overwrite existing tags, publishes both npm packages to npmjs (trusted publishing, no token) and the Compose Maven artifact to GitHub Packages, and pushes a `vX.Y.Z` tag. It then redeploys the playground whenever quality passes (even on playground-only changes). There is no manual workflow button — merge to release. Force a minor/major bump by editing `BUMP` in `release.yml` on a branch and merging. If a Release run fails after its first npmjs publish (a later npmjs, Compose, verify or tag step), re-run that failed run before merging another library change — a newer merge recomputes the same version and wedges every later release.

`@eocrm/design-system-mcp` (`packages/design-system-mcp/`) releases independently. `release.yml` ignores that path and only reads `v*` tags. A merge that touches the package triggers `.github/workflows/release-mcp.yml` instead: it tests the package, patch-bumps from the latest `mcp-vX.Y.Z` tag (starting at `0.1.0`), bundles the offline snapshot from `@eocrm/design-system@latest` (as published when the bundle step runs), publishes to npmjs via trusted publishing and pushes an `mcp-vX.Y.Z` tag. Before that workflow can publish for the first time, a human must publish the package once by hand (with a `0.0.x` version, e.g. `0.0.1`, because automation starts at `0.1.0` and a hand-published `0.1.0` would collide) and register `release-mcp.yml` as its trusted publisher on npmjs. If a release-mcp run fails after publishing, re-run that failed run before merging another MCP change. A merge that touches both the design system and the MCP package runs both releases concurrently; if the design-system release publishes between the MCP bundle and verify steps, the MCP verify fails with a version mismatch, so re-run the MCP run.

See `packages/design-system/README.md` for the consumer-side install instructions and `packages/design-system/AI-PRIMER.md` for the agent-facing component primer.
