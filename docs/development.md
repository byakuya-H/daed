# daed — Development

> User-facing quick-start guides live in [getting-started.md](getting-started.md) (install/run) and
> [build.md](build.md) (build from source); commit conventions are in
> [commit-msg-guide.md](commit-msg-guide.md) and [../CONTRIBUTING.md](../CONTRIBUTING.md). This document
> is the engineering reference for build/run/test/verify procedures.

## Languages & toolchains

| Layer               | Toolchain                                              | Version source                                                                         |
| ------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| Frontend + packages | TypeScript, Node.js, pnpm, Vite, tsdown, Turbo, Vitest | `package.json` (`packageManager: pnpm@12.14.0`), `pnpm-workspace.yaml` (catalog)       |
| Backend bundle      | Go, Clang/LLVM, Make                                   | `Dockerfile` (golang:1.22, clang-15), `.github/workflows/release-please.yml` (go 1.26) |
| Lint/format         | ESLint (@antfu/eslint-config), Prettier                | `eslint.config.js`, `.prettierrc`                                                      |
| Commits             | commitlint (conventional), husky, lint-staged          | `.commitlintrc.yml`, `.husky/*`, `.lintstagedrc.yml`                                   |

- **Node.js ≥ 20** (repo target; toolchain here is Node 26). **pnpm ≥ 9** (repo pins 12.14.0).
- Go ≥ 1.22 and Clang/LLVM ≥ 15 are required **only** to build the `wing` bundle (`make`).
- Package versions are centralized in the pnpm **catalog** (`pnpm-workspace.yaml`); workspace packages
  are `apps/*` and `packages/*`.

## Install

```bash
pnpm install          # from repo root; installs all workspaces + triggers husky via "prepare"
```

Backend (needs the submodule and Go toolchain — not part of the npm install):

```bash
git submodule update --init --recursive   # checks out wing/ (and wing/dae-core)
```

> **Status:** the submodules are checked out (`wing` → `c062d47`, `wing/dae-core` → `0d85246` =
> dae-core v2.1.3); `pnpm install`/`pnpm build`/`make` and the vng tests have been run in this
> checkout.

## Configuration sources

- **Frontend runtime env:** Vite reads `import.meta.env`; `vite-plugin-environment` is a dev dependency.
  Relevant vars: `VITE_MOCK_MODE` (enable mock client), `SCHEMA_PATH` (codegen). `turbo.json` lists
  `globalPassThroughEnv`: `CI`, `VERCEL`, `NODE_ENV`, `VITE_MOCK_MODE`, `SCHEMA_PATH`.
- **Editor/theme defaults:** `apps/web/src/constants/default.ts`, `apps/web/src/constants/themes.ts`.
- **Endpoint default:** `DEFAULT_ENDPOINT_URL = ${location.protocol}//${location.hostname}:2023/graphql`.

## Build

```bash
pnpm build            # turbo run build  → all workspaces (apps/web vite build; packages tsdown)
pnpm build --filter daed            # frontend only
pnpm build --filter "@daeuniverse/*" # all publishable packages
pnpm build:mock       # frontend build with --mode mock (VITE_MOCK_MODE)
```

Artifacts: `apps/web/dist/` (Vite), `packages/*/dist/` (tsdown, `.mjs`/`.cjs`/`.d.mts` + `sourcemap`).
`dae-vscode`'s build additionally copies `packages/dae-lsp/dist/server.bundled.cjs` →
`packages/dae-vscode/dist/server/server.cjs`.

Backend bundle (needs `wing`):

```bash
make                  # submodule → wing deps → web dist → wing bundle → ./daed
make OUTPUT=… APPNAME=daed VERSION=… WEB_DIST=… bundle
SKIP_SUBMODULES=1 make dist   # web-only dist target
```

> Build and the vng tests below were run in this checkout. See `Makefile` for the exact target chain.
>
> **eBPF build + kernel checks:** `scripts/test-vng-ebpf.sh` boots the host kernel under virtme-ng
> (host network untouched) and asserts that the datapath loads and pins `/sys/fs/bpf/dae`, creates
> `dae0` and the `daens` netns. `scripts/test-vng-traffic.sh` adds a real-packet path test: a client
> netns reaches an HTTP server in another netns through dae over a pair of veths; it first proves
> dae is in the path with a `block` rule (request must fail) and then with `fallback: direct`
> (HTTP 200). `scripts/test-vng-internet.sh` runs the same two-phase check against the real internet
> using QEMU SLIRP (`--network user`) as the WAN, so the host needs working IPv4 internet (a
> transparent TUN proxy such as Clash Meta can stay on; SLIRP's egress is routed through it). It also
> adds a `MASQUERADE` rule on the WAN, because dae's `direct` preserves the source address and the
> client subnet is not routable on the internet. The
> `wing/dae-core` pin is v2.1.3 (`0d85246`), which fixed the clang 23 miscompile of
> `get_pid_pname()` (`invalid variable-offset read from stack`, PR #1172), so the default `clang`
> works; rolling the pin back below v2.1.3 requires building the eBPF objects with clang ≤ 22.

## Run

```bash
pnpm dev              # turbo run dev (persistent) → apps/web vite dev + package watch
pnpm dev:mock         # dev server with mock data (no backend needed)
pnpm dev --filter daed

# Production binary (after make):
sudo daed run -c /etc/daed          # dashboard at http://localhost:2023
daed --help
```

Healthy-operation signals: dashboard loads at `/`, `/setup` wizard completes, GraphQL returns data.
Shutdown: `Ctrl-C` for dev server; `systemctl stop daed` for the service (`install/daed.service`).

## Test / check commands

| Command                               | Scope                                                                                | Working dir                   |
| ------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------- |
| `pnpm test`                           | `turbo run test` → all packages with a `test` script (vitest)                        | repo root                     |
| `pnpm test --filter daed`             | apps/web unit tests                                                                  | repo root                     |
| `pnpm test --filter "@daeuniverse/*"` | library tests                                                                        | repo root                     |
| `pnpm lint`                           | `eslint --fix .`                                                                     | repo root                     |
| `pnpm check-types`                    | `turbo run check-types` (tsc --noEmit); currently only `apps/web` defines the script | repo root                     |
| `pnpm codegen`                        | regenerate `apps/web/src/schemas/gql/**`                                             | repo root (`SCHEMA_PATH` env) |

Test inventory (all **Vitest**; `pnpm test` passes in this checkout — 18 frontend + 97 lib):

- `apps/web/src/utils/index.test.ts` — `deriveTime` duration parsing.
- `apps/web/src/constants/default.test.ts` — default global config + mock data shape.
- `apps/web/src/constants/global-contract.test.ts` — global config defaults match the backend contract.
- `apps/web/src/components/DNSFormModal/parser.test.ts` — DNS request/response fallback round-trip.
- `apps/web/src/components/ConfigureNodeFormModal/protocols/complex.test.ts` — vmess link field mapping.
- `packages/dae-lang-core/tests/formatter.test.ts` — formatter/comment parsing.
- `packages/dae-lsp/tests/parser.test.ts` — AST symbols/references/context.
- `packages/dae-node-parser/tests/parser.test.ts` — protocol URL parsing.
- `packages/dae-node-parser/tests/generator.test.ts` — hysteria2/anytls URL fragment encoding.

### Pre-commit / CI

- `.husky/pre-commit` runs `pnpm test` then `pnpm lint-staged`.
- `.husky/commit-msg` runs `pnpm commitlint -e` (conventional commits).
- CI: `.github/workflows/release-please.yml` (release, screenshots, multi-arch bundle + packages,
  GitHub Pages, container images), `.github/workflows/publish-packages.yml` (npm → GitHub Packages),
  `.github/dependabot.yml`.

## Codegen (GraphQL)

`codegen.ts` uses `@graphql-codegen/client-preset`; documents `apps/web/src/**/*`, generates into
`apps/web/src/schemas/gql/`, and formats with prettier after each file. Requires `SCHEMA_PATH`:

```bash
SCHEMA_PATH=http://localhost:2023/graphql pnpm codegen
SCHEMA_PATH=./schema.graphql pnpm codegen --watch
```

## Local cleanup

- `make clean` removes `dist`, `apps/web/dist`, and the `daed` binary.
- Dev/preview artifacts: `node_modules`, `apps/web/dist`, `packages/*/dist`, `.turbo/` (all gitignored).
- Screenshots are written to `docs/screenshots/` (`pnpm screenshot`).

## Verification & doc-maintenance workflow

Docs record a baseline commit and execution status. After changing code, update the affected module doc
(see [docs/modules/index.md](modules/index.md)) and any reverse-dependency notes; regenerate GraphQL types
and re-run the checks above. Do not edit generated files (`schemas/gql/**`, `pnpm-lock.yaml`) by hand.
