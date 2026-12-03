# daed — Project overview

## Purpose

`daed` provides a web dashboard to configure and operate [dae](https://github.com/daeuniverse/dae), an
eBPF transparent proxy. The shipped artifact is a single `daed` binary that bundles three layers:

1. **dae** (eBPF core) — the actual traffic engine.
2. **dae-wing** — the Go backend, a git submodule at `wing/` (itself embeds `dae-core`), exposing a
   GraphQL API and serving the frontend.
3. **daed** (this repo's `apps/web`) — the React dashboard UI.

The monorepo also publishes four npm libraries and a VS Code extension that provide language tooling for
the `dae` configuration DSL (see [docs/architecture.md](architecture.md)).

### Intended users

- End users who run `dae` on their Linux gateway/desktop and configure proxy nodes, subscriptions, groups,
  routing, DNS, and global settings through a browser at `http://localhost:2023`.
- Contributors to the dashboard and to the `dae` language tooling.

### Inputs / outputs

- **Inputs:** GraphQL operations (queries/mutations) against the `dae-wing` endpoint; user-entered proxy
  URLs, subscription URLs, and routing/DNS config text; `.dae`/`dns`/`routing` text for the editors.
  Subscription URLs may return SIP008 JSON, Clash/Mihomo YAML or a base64/plaintext share-link list;
  parsing runs in `dae-wing`, not in the SPA. For Clash profiles the SPA can additionally request a
  read-only preview and import the generated strategy-group, DNS and RoutingA drafts explicitly.
- **Outputs:** rendered dashboard; config text edits applied via GraphQL; formatted/parsed proxy URLs;
  `.dae` files for the LSP/editor tooling.

### Non-goals

- The frontend does **not** implement dae's traffic engine or backend persistence — those live in `dae`
  and `dae-wing`.
- The frontend does not define the GraphQL schema — it consumes the backend schema via generated types
  (`apps/web/src/schemas/gql/**`).

## Sources of requirements

- `README.md`, `CONTRIBUTING.md`, `docs/getting-started.md`, `docs/build.md` (user-facing goals and usage).
- Package `README.md`s (`packages/*/README.md`) state each library's feature set.
- Acceptance tests under `packages/*/tests/` and `apps/web/src/**/*.test.ts` encode behavioral contracts
  (formatter, parser, DNS config round-trip, protocol link generation, `deriveTime`).
- The `.github/workflows/release-please.yml` release pipeline encodes packaging/deployment requirements.

## Success criteria

| Goal                                 | Observable outcome                                                                                | Verification method                                                  | Evidence                                                    | Status            |
| ------------------------------------ | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------- | ----------------- |
| Configure dae through a web UI       | Dashboard renders and CRUDs configs, nodes, subscriptions, groups, DNS, routing                   | Manual use against a running `dae-wing`                              | `apps/web/src/pages`; exercised in an Arch VM (7.2.2/7.3.6) | Runtime exercised |
| Authenticate against backend         | Bearer token issued at `/setup`, used in `authorization` header                                   | `apps/web/src/contexts/index.tsx`, `apps/web/src/pages/Setup.tsx`    | Exercised via `daed --api-only` and the VM                  | Runtime exercised |
| Run offline demo/screenshots         | Mock-mode build serves demo data without backend                                                  | `pnpm dev:mock` / `pnpm build:mock`; `apps/web/src/mocks/`           | CI `update-screenshots` job                                 | Code-confirmed    |
| Format `dae` config                  | `formatDocument` normalizes indentation/operators                                                 | `packages/dae-lang-core/tests/formatter.test.ts`                     | `pnpm test` passes                                          | Passing           |
| LSP features on `.dae`               | Completion/hover/definition/references/rename/diagnostics/formatting                              | `packages/dae-lsp/tests/parser.test.ts` + manual in VS Code          | `pnpm test` passes                                          | Passing           |
| Parse/generate proxy URLs            | Round-trip all supported protocols                                                                | `packages/dae-node-parser/tests/parser.test.ts`, `generator.test.ts` | `pnpm test` passes                                          | Passing           |
| Ship single `daed` binary + packages | `make` produces binary; release-please + fpm produce .deb/.rpm/.pkg; GH Packages publish npm libs | `Makefile`, `release-please.yml`, `publish-packages.yml`             | `make` + `PKGBUILD` (2.1.1-2) produce the binary/package    | Executed          |

> The rows above were analyzed without executing; the build, the test suite and the vng eBPF/traffic
> harness have since been run in this checkout (kernel 7.2.11).

## Baseline & scope

- **Repository:** `/home/linze/try/daed` (this checkout).
- **Revision:** commit `be4ef873c352a9ec930c877a3a821163f4b4ac0a` (`main`), dated 2026-09-24,
  `ci(release): build with Go 1.26 (#787)`.
- **Analysis date:** 2026-11-03.
- **Uncommitted changes:** 9 untracked dotfiles (`.bash_profile`, `.bashrc`, `.env`, `.gitconfig`,
  `.mcp.json`, `.profile`, `.ripgreprc`, `.zprofile`, `.zshrc`). These are container/user shell-config
  artifacts placed at the repo root; they are **not** project files and were not read or documented.
- **Coverage:** all first-party TypeScript/JS source, configs, CI, and packaging files were inventoried
  and assigned to modules (see [docs/modules/index.md](modules/index.md)).

## Exclusions

- `wing/` — git submodule, initialized and pinned to `c062d47` (`wing/dae-core` → `0d85246` =
  dae-core v2.1.3). Backend internals are out of scope; only the interface boundary (GraphQL,
  `make bundle`, `daed run`) is documented.
- `pnpm-lock.yaml` — generated lockfile (regenerated by `pnpm install`).
- `node_modules/`, `dist/`, `.turbo/` — build outputs (absent; gitignored).
- Binary assets: `docs/screenshots/**`, `apps/web/public/logo*`, `install/icons/**`,
  `packages/dae-vscode/images/icon.png` (images).

## Known issues / unverified areas

- Build, test, lint, and codegen have since been run (pnpm 12, `make`, and the vng tests on kernel
  7.2.11); see [docs/development.md](development.md).
- The generated types were regenerated against the dae-core v2.1.3 schema (`go run . export schema`
  followed by `pnpm codegen`); `SCHEMA_PATH` is still not recorded in-repo.
- `wing` backend behavior (resolvers, auth, `run`/`check` semantics, subscription cron) is described only
  from the frontend's use of it and from the Makefile/Dockerfile/CI, not from backend source.
