# Module: apps/web — foundations (constants, hooks, utils, i18n, monaco, types)

## Identity

- **Covered files:** `apps/web/src/constants/*`, `apps/web/src/hooks/*`, `apps/web/src/utils/*`,
  `apps/web/src/lib/*`, `apps/web/src/i18n/*`, `apps/web/src/monaco.ts`, `apps/web/src/types/index.d.ts`,
  `apps/web/src/suppress-monaco-errors.ts`, `apps/web/src/vite-env.d.ts`.
- **Baseline:** `be4ef87` (2026-09-24). Status: analyzed; build/tests since run.

## Responsibility

Cross-cutting, non-visual foundations: domain constants/defaults, themes, shared hooks, utilities, i18n,
and the Monaco ↔ LSP bridge.

## Sub-areas

### Constants (`constants/`)

- `misc.ts` — enums (`LogLevel`, `DialMode`, `TcpCheckHttpMethod`, `TLSImplementation`, `UTLSImitate`,
  `MODE`, `DraggableResourceType`, `RuleType`), `COLS_PER_ROW`, and `QUERY_KEY_*` constants.
- `default.ts` — defaults for global config, DNS, routing, group (`DEFAULT_*`), and per-protocol form
  defaults (`DEFAULT_V2RAY_FORM_VALUES`, …). `DEFAULT_ENDPOINT_URL` derives `location` at load.
- `schema.ts` — Zod schemas mirroring each protocol's fields (used by node forms).
- `themes.ts` — 8 `ThemeDefinition`s (amber/ocean/rose/emerald/violet/slate/sunset/teal),
  `DEFAULT_THEME_ID='amber'`, `getThemeById`, `themeColorsToCSSVars`.
- `editor.ts` — re-exports Monaco editor constants from `@daeuniverse/dae-editor`.

### Hooks (`hooks/`)

- `useDisclosure` (open/close/toggle), `useMediaQuery` (matchMedia, sync-on-change).
- `useKeyboardShortcuts` + `formatShortcutKey` — cross-platform keybinding engine (Ctrl/Cmd, shift
  handling for special chars, ignores inputs except `Escape`).
- `useNodeForm` — shared node-form engine (Zod + react-hook-form + `loadFromURL`), described in
  [components.md](components.md).
- `useSetValue` — wraps react-hook-form `setValue` with `shouldDirty`/`shouldValidate`.

### Utils & lib (`utils/`, `lib/`)

- `utils/helper.ts` — `Defer<T>`, `fileToBase64`, `parseDigitAndUnit`/`deriveTime` (Go-duration-like
  string → ms/s via dayjs).
- `utils/latency.ts` — `hasMeasuredLatency`, `formatLatencyLabel` (ms / failed / unavailable).
- `utils/dnd.ts` — `getInstantDropStyle` (disables drop animation).
- `utils/dae-name.ts` — `sanitizeDaeName`/`daeGroupName` turn Clash group names into identifiers dae
  accepts (`common.ValidateId`); kept in sync with `sanitizeRoutingTarget` in dae-wing.
- `lib/utils.ts` — `cn` (clsx + tailwind-merge), used everywhere.

### i18n (`i18n/`)

- `index.ts` — `i18next` + browser language detection + `react-i18next`; resources `en` and `zh-Hans`
  (JSON in `locales/`). Fallback: `zh-CN → zh-Hans`, else `en`. `i18nInit()` returns the init promise
  (awaited in `main.tsx`).

### Monaco/LSP bridge (`monaco.ts`)

The only file that wires the packages together at runtime:

- Configures `MonacoEnvironment.getWorker` for json/html/typescript/editor workers (Vite `?worker`).
- Registers `routingA` (via `dae-editor`) and a local lightweight `dnsA` Monarch language.
- `initLsp` creates the `dae-lsp` browser worker (`@daeuniverse/dae-lsp/server/browser?worker`) and a
  `MonacoLspClient`; `registerProviders(..., 'routingA')`; maps diagnostics to Monaco markers.
- `syncModelWithLsp(model)` opens/tracks/closes a routingA document.
- `setDynamicCompletionItems` / `createGroupCompletionItems` feed user group names into completions
  (used by `Routing.tsx`).

### Types (`types/index.d.ts`)

- Global helper types (`SortableList`, `SimpleDisplayable`, `Displayable`, `Optional`) and the
  `i18next` `CustomTypeOptions` augmentation for typed translations.

## Interface contracts

| Interface                             | Parameters                            | Returns                                 | Failure semantics                            | Side effects                |
| ------------------------------------- | ------------------------------------- | --------------------------------------- | -------------------------------------------- | --------------------------- |
| `deriveTime(timeStr, outputUnit)`     | `'1h1m'`, `'ms'\|'s'`                 | `number` (dayjs `.as`)                  | unparseable → 0-ish/partial                  | none                        |
| `parseDigitAndUnit(timeStr, output?)` | duration string                       | `{hours,minutes,seconds,milliseconds}`  | no match → returns `output`                  | none                        |
| `formatLatencyLabel(result, t)`       | `NodeLatencyProbeResult`, `TFunction` | `string\|undefined`                     | `alive=false` → "failed"; else "unavailable" | none                        |
| `themeColorsToCSSVars(colors)`        | `ThemeColors`                         | `Record<string,string>` (CSS var names) | none                                         | none                        |
| `i18nInit()`                          | none                                  | `Promise<TFunction>`                    | none                                         | initializes i18n            |
| `setDynamicCompletionItems(items)`    | `RoutingACompletionItem[]`            | void                                    | none                                         | updates editor + LSP client |
| `createGroupCompletionItems(names)`   | `string[]`                            | `RoutingACompletionItem[]`              | none                                         | none                        |

## Dependencies and change impacts

| Change                        | Contract                           | Internal impact       | Consumers                             | Validation                      |
| ----------------------------- | ---------------------------------- | --------------------- | ------------------------------------- | ------------------------------- |
| Rename/remove a `QUERY_KEY_*` | key strings                        | cache identity        | `apis/*`                              | grep + `pnpm check-types`       |
| Change a Zod schema field     | protocol field set                 | `constants/schema.ts` | `components/ConfigureNodeFormModal`   | `complex.test.ts`               |
| Change a theme shape          | `ThemeColors`/`ThemeDefinition`    | `themes.ts`           | `App.tsx`, `ThemePicker`              | `pnpm check-types`              |
| Change `deriveTime` semantics | duration parsing                   | `helper.ts`           | `Orchestrate/index.tsx`, `Config.tsx` | `utils/index.test.ts`           |
| Change the Monaco bridge      | `syncModelWithLsp`, worker imports | `monaco.ts`           | `DaeEditor`                           | `pnpm dev`                      |
| Add/change i18n keys          | `locales/*.json`                   | `i18n`                | all pages/components via `t()`        | `pnpm check-types` (typed keys) |

## Tests

| Test                        | Covers                         | Command                   |
| --------------------------- | ------------------------------ | ------------------------- |
| `utils/index.test.ts`       | `deriveTime` units/combination | `pnpm test --filter daed` |
| `constants/default.test.ts` | default global config fields   | `pnpm test --filter daed` |

## Caveats

- `constants/default.ts` reads `location` at import time → tests must stub `globalThis.location`.
- `dnsA` is a local Monarch-only language (syntax highlighting); it has no LSP server — only `routingA`
  is LSP-backed.
- The Monaco worker list omits a `graphql`/markdown worker; only json/html/ts/editor are wired.
