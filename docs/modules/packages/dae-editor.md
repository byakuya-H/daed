# Module: @daeuniverse/dae-editor

## Identity

- **Package:** `@daeuniverse/dae-editor`, version `1.20.1`, MIT. Workspace: `packages/dae-editor`.
- **Covered files:** `src/{index,constants,formatter,monaco,lsp-client}.ts`, `tsdown.config.ts`,
  `package.json`, `README.md`.
- **Baseline:** `be4ef87` (2026-09-24). Status: analyzed; build/tests since run.

## Responsibility

Monaco integration for the `routingA` (dae) language: language registration, Monarch tokenization,
completion, document formatting, Shiki theming, and a **lightweight LSP client** (`MonacoLspClient`) that
connects Monaco to an LSP server running in a Web Worker.

## Public interface

| Symbol                                                                                                                                                                                                   | Location        | Contract                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `EDITOR_OPTIONS`, `EDITOR_THEME_DARK/LIGHT(+_FALLBACK)`, `ROUTINGA_COMPLETION_ITEMS`, `EDITOR_LANGUAGE_ROUTINGA`                                                                                         | `constants.ts`  | Monaco options, Shiki theme names, static completions, Monarch grammar                                                         |
| `formatRoutingA` (= `formatDocument`), `FormatOptions`                                                                                                                                                   | `formatter.ts`  | re-export from `dae-lang-core`                                                                                                 |
| `MonacoLspClient`                                                                                                                                                                                        | `lsp-client.ts` | LSP-over-Worker client (initialize, providers, didOpen/Change/Close, completion/hover/def/refs/rename/formatting, diagnostics) |
| `registerRoutingALanguage`, `handleEditorBeforeMount`, `setDynamicCompletionItems`, `getAllCompletionItems`, `applyShikiThemes`, `initShikiHighlighter`, `isShikiReady`, `SHIKI_THEMES`, `GITHUB_THEMES` | `monaco.ts`     | language/provider registration + Shiki theme application                                                                       |
| `CompletionItemKind`, `DiagnosticSeverity`, `InsertTextFormat`, `ConfigContext`                                                                                                                          | `lsp-client.ts` | LSP enum constants + completion-context type                                                                                   |

## Internal mechanisms

**Language registration:** `registerRoutingALanguage` registers id `routingA` (extension `.dae`) and sets
the Monarch tokenizer (`EDITOR_LANGUAGE_ROUTINGA`). Registration is guarded by a module-level
`routingARegistered` flag (also shared with `handleEditorBeforeMount`, which additionally registers a
static completion provider and a document-formatting provider using `formatRoutingA`). In the dashboard,
only `registerRoutingALanguage` is used — the LSP supplies the actual providers.

**`MonacoLspClient`:** constructs a `Worker` (from a `Worker` instance or URL), assigns `onmessage`, and
implements JSON-RPC 2.0: `sendRequest` (id → pending map), `sendNotification`. `registerProviders`
registers completion/hover/definition/references/rename/formatting providers that translate LSP ranges to
Monaco coordinates and convert completion items (snippet rules, kind map, markdown docs).
`filterCompletionsByContext` applies a whitelist per `configContext` (`'routing'`/`'dns'`) using
`ROUTING_FUNCTIONS`, `ROUTING_MATCH_TYPES`, `ROUTING_OUTBOUNDS`, `ROUTING_KEYWORDS`, `DNS_*` sets.
`dispose()` sends `shutdown`/`exit`, disposes providers, rejects pending requests, terminates the worker.

**Theming:** `initShikiHighlighter` lazily creates a Shiki highlighter
(`vitesse-dark/light`, `github-dark/light` themes); `applyShikiThemes` maps Shiki themes into Monaco via
`shikiToMonaco` (once, guarded by `shikiThemesApplied`).

## Interface contracts

| Interface                                      | Parameters                 | Returns         | Failure semantics                                              | Side effects                       |
| ---------------------------------------------- | -------------------------- | --------------- | -------------------------------------------------------------- | ---------------------------------- |
| `new MonacoLspClient(workerOrUrl)`             | `Worker \| string \| URL`  | client          | worker errors logged; postMessage throw → reject with `-32800` | spawns worker                      |
| `client.initialize()`                          | none                       | `Promise<void>` | idempotent (`initialized` flag)                                | sends `initialize` + `initialized` |
| `client.registerProviders(monaco, languageId)` | `typeof monaco`, `string`  | void            | provider errors swallowed (empty results)                      | registers providers                |
| `client.setDynamicCompletionItems(items)`      | `CompletionItem[]`         | void            | none                                                           | stores for routing-context merge   |
| `setDynamicCompletionItems` (module)           | `RoutingACompletionItem[]` | void            | none                                                           | merges into static completions     |

## Dependencies and change impacts

| Change                             | Contract                                                | Internal impact | Consumers                                                   | Validation                                      |
| ---------------------------------- | ------------------------------------------------------- | --------------- | ----------------------------------------------------------- | ----------------------------------------------- |
| Change `MonacoLspClient` protocol  | JSON-RPC + LSP message types                            | `lsp-client.ts` | `apps/web/src/monaco.ts`, `dae-vscode` (indirectly via LSP) | `pnpm dev` + browser test                       |
| Change Monarch grammar/completions | `EDITOR_LANGUAGE_ROUTINGA`, `ROUTINGA_COMPLETION_ITEMS` | `constants.ts`  | dashboard editor                                            | `pnpm dev`                                      |
| Change `dae-lang-core`             | `formatRoutingA`                                        | `formatter.ts`  | formatting provider                                         | `dae-lang-core` tests                           |
| Change Shiki themes                | `SHIKI_THEMES`/`GITHUB_THEMES`                          | `monaco.ts`     | dashboard theming                                           | `pnpm dev`                                      |
| Change build externals             | `tsdown.config.ts` external list                        | build           | npm consumers                                               | `pnpm build --filter "@daeuniverse/dae-editor"` |

## Tests

No test files in this package. Validation is via `dae-lsp`/`dae-lang-core` tests and manual browser/VS Code
usage.

## Caveats

- `peerDependencies`: `@monaco-editor/react >=4`, `monaco-editor >=0.40`, `shiki >=1`. The package keeps
  them **external** at build time (`tsdown.config.ts`), so consumers must provide them (the dashboard
  does, via the pnpm catalog).
- The module-level `routingARegistered` flag means `handleEditorBeforeMount` and `registerRoutingALanguage`
  are mutually exclusive per process — the dashboard intentionally uses only `registerRoutingALanguage`.
