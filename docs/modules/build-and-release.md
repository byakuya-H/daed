# Module: build & release infrastructure

## Identity

- **Covered files:** `Makefile`, `Dockerfile`, `publish.Dockerfile`, `docker-compose.yml`, `install/*`,
  `hack/checkout.sh`, `scripts/screenshot.ts`, `.github/workflows/*`, `.github/dependabot.yml`,
  `release-please-config.json`, `.release-please-manifest.json`, `.gitmodules`, `.gitmodules.d.mk`.
- **Baseline:** `be4ef87` (2026-09-24). Status: analyzed; since then the build and the vng tests
  have been run in this checkout (pnpm 12, `make`, kernel 7.2.11).

## Responsibility

Build the single `daed` binary (frontend + `dae-wing` backend), package OS installers (.deb/.rpm/.pkg),
publish npm packages and container images, and generate screenshots. It does **not** contain application
logic.

## Components

### `Makefile`

Targets:

- `daed` (default) → `submodule` (init `wing/`) → `$(DAE_WING_READY)` (`wing` deps) → `dist` (pnpm build,
  copy `apps/web/dist` → `dist`) → `wing` `make bundle` with `OUTPUT`, `APPNAME`, `VERSION`, `WEB_DIST`.
- `dist` — frontend-only build (`pnpm i` + `pnpm build`, guarded by `HUSKY=0` when no `.git`).
  Depends on `package.json`, `pnpm-lock.yaml` **and** every file under `apps/web/src` (`WEB_SRCS`), so
  a source edit rebuilds the bundle embedded in `daed` instead of shipping a stale one.
- `submodule(s)` — regenerate `.gitmodules.d.mk` and `git submodule update --init --recursive`.
- `clean` — remove `dist`, `apps/web/dist`, `daed`.

Variables: `OUTPUT ?= daed`, `APPNAME ?= daed`, `VERSION ?= 0.0.0.unknown`, `SKIP_SUBMODULES`,
`PFLAGS`.

### Docker

- `Dockerfile` — multi-stage: `build-web` (Node alpine → `pnpm build`), `build-bundle`
  (golang 1.22 + clang-15, copies `apps/web/dist` and `wing`, `make bundle`), runtime `alpine`
  (downloads `geoip.dat`/`geosite.dat` into `/usr/local/share/daed`, `EXPOSE 2023`,
  `CMD daed run -c /etc/daed`).
- `publish.Dockerfile` — publishing-only variant (build-arg `DAED_VERSION`, expects `apps/web/dist`
  prebuilt).
- `docker-compose.yml` — `privileged`, `network_mode: host`, `pid: host`, mounts `/sys` and `/etc/daed`.

### Installers (`install/`)

- `daed.service` (systemd unit: `ExecStart=/usr/bin/daed run -c /etc/daed/`, `Restart=on-abnormal`),
  `daed.desktop` (opens `http://127.0.0.1:2023`), `friendly-filenames.json` (per-arch release names),
  `package_after_install.sh`/`package_after_remove.sh` (systemd reload/restart), `icons/*` (hicolor sizes).

### CI/CD (`.github/workflows/`)

- `release-please.yml` — release-please (`apps/web` tag drives releases); on release: screenshots update,
  full-source ZIP, `build-web`, GitHub Pages publish, `build-bundle` matrix (386/riscv64/arm64/amd64
  v1-v3 + mips family), fpm packaging (.deb/.rpm/.pkg.tar.zst), release asset upload, and multi-registry
  container image push (linux/386, amd64, arm64).
- `publish-packages.yml` — on tags `dae-{editor,node-parser,lsp,lang-core}-v*`, builds and `pnpm publish`s
  each to GitHub Packages (`@daeuniverse` scope).
- `dependabot.yml` — github-actions, gitsubmodule (daily), npm (weekly, grouped).

### Screenshots (`scripts/screenshot.ts`)

Builds `apps/web` with `VITE_MOCK_MODE=true`, serves `vite preview` on `:4199`, Playwright (chromium)
captures `/setup` and `/` at desktop (1920×1080 @2x) and mobile (390×844 @3x) into `docs/screenshots/`.

### Submodule helpers

`.gitmodules` pins `wing` → `https://github.com/daeuniverse/dae-wing`. `hack/checkout.sh` resets/pulls the
repo and checks out `wing`/`dae-core` branches (`hack/checkout.sh wing <branch>` / `core <branch>`) —
destructive (asks for confirmation, `git reset --hard`).

## Interface contracts

| Interface                              | Parameters                                           | Returns                    | Failure semantics                                      | Side effects                               |
| -------------------------------------- | ---------------------------------------------------- | -------------------------- | ------------------------------------------------------ | ------------------------------------------ |
| `make [daed]`                          | `OUTPUT/APPNAME/VERSION/WEB_DIST`, `SKIP_SUBMODULES` | `./daed` binary            | fails on missing `wing`/Go/clang or pnpm build failure | builds frontend + backend, inits submodule |
| `make dist`                            | `PFLAGS`                                             | `dist/`                    | n/a                                                    | installs deps, builds web                  |
| `hack/checkout.sh wing\|core <branch>` | branch                                               | none                       | exits 1 on unknown branch/command                      | `git reset --hard`, submodule update       |
| `pnpm screenshot`                      | `PORT`, `OUTPUT_DIR`                                 | PNGs in `docs/screenshots` | exit code 1 on fatal; per-page errors logged           | builds + serves preview, launches Chromium |

## Dependencies and change impacts

| Change                              | Contract                                   | Internal impact | Consumers                         | Validation                       |
| ----------------------------------- | ------------------------------------------ | --------------- | --------------------------------- | -------------------------------- |
| Change `Makefile` bundle vars       | `OUTPUT/APPNAME/VERSION/WEB_DIST`          | local build     | `release-please.yml`, Dockerfiles | `make` on a checkout with `wing` |
| Change `daed.service`/install paths | systemd unit, `/usr/bin/daed`, `/etc/daed` | installers      | packaged OS installs              | install test                     |
| Change release matrix               | `build-bundle` arch list                   | CI              | releases                          | CI run                           |
| Change `friendly-filenames.json`    | filename keys `GOOS-GOARCH[GOAMD64]`       | CI naming       | release assets                    | CI run                           |
| Change npm publish tags             | `publish-packages.yml` tag prefixes        | CI              | package consumers                 | tag + CI run                     |

## Tests

No unit tests. Verification is `make` (local full build) and the CI jobs (`release-please.yml`,
`publish-packages.yml`).

## Caveats

- `make` requires the `wing` submodule and a Go/clang toolchain; it has since been run in this checkout.
- `release-please` uses `release-type: node` and `separate-pull-requests: false`, but tags are driven by
  the `apps/web` component (`include-component-in-tag: false`, `include-v-in-tag: true`).
- Docker support is i386/amd64/armv7/arm64 per `docs/getting-started.md`; the publish workflow currently
  builds `linux/386, linux/amd64, linux/arm64`.
