# Module: apps/web (package `daed`) — app shell

## Identity

- **Package name:** `daed`, version `1.28.0`, `private: true`. Workspace: `apps/web`.
- **Covered files:** `apps/web/src/main.tsx`, `App.tsx`, `Router.tsx`, `initialize.ts`, `index.css`,
  `index.html`, `vite.config.ts`, `tsconfig.json`, `tsconfig.node.json`, `package.json`,
  `components.json`, `public/*`.
- **Baseline:** `be4ef87` (2026-09-24). Status: analyzed; build/tests since run.

This document covers the application **shell**: startup, routing, theming, first-run initialization, and
build configuration. The feature code is documented in the sibling docs
[data-layer](data-layer.md), [pages](pages.md), [components](components.md), [foundations](foundations.md).

## Responsibility

- Boot the React tree after i18n is ready (`main.tsx` → `i18nInit().then(render <App>)`).
- Apply theme (dark/light + color theme via CSS variables) in `App.tsx`.
- Route `/` (MainLayout + Orchestrate) and `/setup`, plus an optional `/graphiql` route when an endpoint
  is configured (`Router.tsx`). Uses `HashRouter` in production (for the embedded `dae-wing` server and
  GitHub Pages) and `BrowserRouter` in dev.
- On first run, ensure default config/routing/DNS/group exist and seed backend `jsonStorage`
  (`initialize.ts`).

## Entry points & symbols

| Symbol          | Location                            | Role                                                                            |
| --------------- | ----------------------------------- | ------------------------------------------------------------------------------- |
| `main`          | `apps/web/src/main.tsx`             | i18n init → render `App` into `#root`                                           |
| `App`           | `apps/web/src/App.tsx`              | theme derivation (`themeMode`, `colorTheme`), sets `colorSchemeAtom` + CSS vars |
| `Router`        | `apps/web/src/Router.tsx`           | route table; GraphiQL fetcher from `endpointURLAtom`/`tokenAtom`                |
| `useInitialize` | `apps/web/src/initialize.ts`        | first-run bootstrap (see below)                                                 |
| `MainLayout`    | `apps/web/src/pages/MainLayout.tsx` | shell chrome, auth guard, calls `useInitialize`                                 |

## Internal mechanisms

**Theming (`App.tsx`):** `themeMode` ∈ `system|light|dark`; `colorTheme` is a `ThemeId`. The effective
scheme is `system` → `matchMedia('(prefers-color-scheme: dark)')`. It adds/removes the `dark` class on
`<html>` and maps the theme's `ThemeColors` to CSS custom properties (`--background`, `--primary`,
`--chart-1`…`--chart-5`, `--sidebar*`, …) via `themeColorsToCSSVars` (`apps/web/src/constants/themes.ts`).

**Routing (`Router.tsx`):** `import.meta.env.DEV ? BrowserRouter : HashRouter`. Routes:

- `/` → `MainLayout`, index → `OrchestratePage`
- `/setup` → `SetupPage`
- `/graphiql` (only when `endpointURL` set) → `GraphiQL` with `createGraphiQLFetcher({ url, headers })`.

**First-run bootstrap (`useInitialize`):** returns an async callback used by `MainLayout`. In mock mode it
just sets `modeAtom=rule` and `defaultResourcesAtom=MOCK_DEFAULT_IDS`. Otherwise it:

1. `getInterfaces()` → LAN interface names where `flag.default` is truthy.
2. `getDefaults()` → reads 4 `jsonStorage` keys.
3. For each missing default, runs the matching `create*` + `select*` (config/routing/dns) or `create*`
   (group) mutation, persisting the new ID via `setJsonStorage`.
4. Reads `mode`; defaults it to `simple` if unset; then re-reads and stores all four default IDs in
   `defaultResourcesAtom`.

## Interface contracts

| Interface         | Parameters/inputs              | Returns/outputs       | Failure semantics                                                        | Side effects                                                                       |
| ----------------- | ------------------------------ | --------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `useInitialize()` | none                           | `() => Promise<void>` | partial failure: if one mutation rejects, later steps skip (no rollback) | creates/selects defaults; writes `jsonStorage`, `modeAtom`, `defaultResourcesAtom` |
| `App` render      | store atoms                    | React tree            | n/a                                                                      | mutates `document.documentElement` class + CSS vars, `colorSchemeAtom`             |
| `Router` routes   | `endpointURLAtom`, `tokenAtom` | route rendering       | GraphiQL only mounts with endpoint set                                   | none                                                                               |

## Dependencies and change impacts

| Change                    | Contract to preserve                                        | Internal impact           | Consumers                     | Validation                                             |
| ------------------------- | ----------------------------------------------------------- | ------------------------- | ----------------------------- | ------------------------------------------------------ |
| Add a route               | route table in `Router.tsx`                                 | `Router`                  | `App`                         | `pnpm dev`; `pnpm build`                               |
| Change theme model        | `ThemeMode`/`ThemeId`/`ThemeColors`                         | `App`, `constants/themes` | `ThemePicker`, `appStateAtom` | `pnpm check-types`                                     |
| Change first-run defaults | `DEFAULT_*` in `constants/default.ts`                       | `useInitialize`           | backend state, `pages`        | `constants/default.test.ts`, `pnpm test --filter daed` |
| Change Vite base/aliases  | `vite.config.ts` (`base: './'`, `~` alias, package aliases) | build                     | all `apps/web` code           | `pnpm build`                                           |

## Tests

| Test                                     | Covers                                 | Command                   |
| ---------------------------------------- | -------------------------------------- | ------------------------- |
| `apps/web/src/constants/default.test.ts` | default global config, mock data shape | `pnpm test --filter daed` |
| `apps/web/src/utils/index.test.ts`       | `deriveTime`                           | `pnpm test --filter daed` |

No dedicated tests for `App`/`Router`/`initialize`.

## Caveats

- `DEFAULT_ENDPOINT_URL` is computed from `location` at module load (`constants/default.ts`); tests must
  stub `globalThis.location` (see `default.test.ts`).
- `vite.config.ts` aliases `@daeuniverse/dae-node-parser` and `@daeuniverse/dae-editor` to their
  **source** (`src/index.ts`) rather than built `dist`, so the app always builds against current package
  source.
