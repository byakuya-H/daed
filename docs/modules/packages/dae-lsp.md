# Module: @daeuniverse/dae-lsp

## Identity

- **Package:** `@daeuniverse/dae-lsp`, version `0.1.1`, MIT. Workspace: `packages/dae-lsp`.
- **Covered files:** `src/{mod,server-core,server-node,browser-server}.ts`,
  `src/core/{mod,parser,completions,docs,formatter}.ts`, `tests/parser.test.ts`, `tsdown.config.ts`,
  `package.json`, `README.md`, `LICENSE`.
- **Baseline:** `be4ef87` (2026-09-24). Status: analyzed; build/tests since run.

## Responsibility

A **Language Server** for the dae configuration language. Implements completion, hover, go-to-definition,
find-references, rename, diagnostics, document formatting, and semantic tokens. Ships three entry points:

- `./mod` (library: `core/mod` re-export)
- `./server` (Node server over stdio/IPC, `bin: dae-lsp` → `dist/server.cjs`)
- `./server/browser` (Web Worker server speaking JSON-string messages, for Monaco)

## Structure

| File                      | Role                                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `src/core/parser.ts`      | line-based parser → `ParseResult { symbols, references, diagnostics }`                                        |
| `src/core/completions.ts` | static completion items + `PROPERTY_VALUES` for value completion                                              |
| `src/core/docs.ts`        | hover/parameter documentation (`SECTION_DOCS`, `PARAM_DOCS`, `FUNCTION_DOCS`, `OUTBOUND_DOCS`, `PREFIX_DOCS`) |
| `src/core/formatter.ts`   | re-exports `formatDocument` from `dae-lang-core`                                                              |
| `src/server-core.ts`      | platform-agnostic LSP handler wiring (`initializeServer`)                                                     |
| `src/server-node.ts`      | Node entry (stdio/IPC via `vscode-languageserver/node`)                                                       |
| `src/browser-server.ts`   | browser worker entry (custom `JsonStringMessageReader`/`Writer`)                                              |

## Internal mechanisms

**Parser (`parseDocument`):** iterates lines, strips comments (quote-aware), builds a symbol stack:

- top-level sections `global|subscription|node|dns|group|routing` (and subsections
  `upstream|routing|request|response|fixed_domain_ttl`);
- named definitions `name: value` become `subscription`/`node`/`upstream` symbols depending on the
  enclosing section;
- `->` rules and `fallback: X` produce `Reference`s (kind `group` for routing, `upstream` for DNS);
  `subtag(...)`/`name(...)`/`upstream(...)` args produce references too;
- undefined non-builtin references yield **warning** diagnostics (`Undefined <kind>: '<name>'`); group
  references are deliberately not flagged (groups are defined in the web UI, not in config text).

The parser is used by hover/definition/references/rename via `findSymbolAtPosition`,
`findReferenceAtPosition`, `findSymbolByName`, `findAllReferences`, and `getPositionContext`.

**Server (`initializeServer`):** advertises `textDocumentSync: Incremental`, completion (trigger chars
`.`, `:`, `(`, `,`, ` `), hover, definition, references, rename (with prepare), document formatting, and
full semantic tokens. Completion is context-aware (filter/name/subtag args, property values, DNS/routing
contexts, user-defined symbols). Diagnostics are pushed on `didChangeContent`; a `parseCache` keyed by
URI+version avoids re-parsing.

**Browser server:** implements `MessageReader`/`MessageWriter` over `postMessage` with JSON **string**
payloads to match `MonacoLspClient` in `dae-editor`.

## Interface contracts

| Interface                                 | Parameters                        | Returns                 | Failure semantics                                     | Side effects                         |
| ----------------------------------------- | --------------------------------- | ----------------------- | ----------------------------------------------------- | ------------------------------------ |
| `parseDocument(text)`                     | `string`                          | `ParseResult`           | malformed text → partial symbols, warning diagnostics | none                                 |
| `initializeServer(connection, documents)` | LSP `Connection`, `TextDocuments` | void                    | n/a                                                   | registers handlers, starts listening |
| LSP completion                            | `TextDocumentPositionParams`      | `CompletionItem[]`      | empty list if no doc                                  | none                                 |
| LSP hover                                 | position                          | `Hover \| null`         | `null` when unresolved                                | none                                 |
| LSP rename                                | position, newName                 | `WorkspaceEdit \| null` | `null` if not on symbol/reference                     | none                                 |
| LSP formatting                            | `DocumentFormattingParams`        | `TextEdit[] \| null`    | `null` if unchanged                                   | none                                 |

## Dependencies and change impacts

| Change                      | Contract                                        | Internal impact       | Consumers                                      | Validation                                   |
| --------------------------- | ----------------------------------------------- | --------------------- | ---------------------------------------------- | -------------------------------------------- |
| Change parser grammar       | `ParseResult` shape, `Symbol`/`Reference` kinds | `parser.ts`, handlers | `dae-editor` (`MonacoLspClient`), `dae-vscode` | `parser.test.ts`                             |
| Change completion data      | `DAE_COMPLETION_ITEMS`, `PROPERTY_VALUES`       | `completions.ts`      | editor completions                             | `pnpm test --filter "@daeuniverse/dae-lsp"`  |
| Change capabilities         | `onInitialize` result                           | `server-core.ts`      | LSP clients                                    | manual in VS Code/browser                    |
| Change formatter dependency | re-export                                       | `core/formatter.ts`   | formatting                                     | `dae-lang-core` tests                        |
| Change build outputs        | `tsdown.config.ts`                              | `dist/server*.js`     | `dae-vscode` (bundles `server.bundled.cjs`)    | `pnpm build --filter "@daeuniverse/dae-lsp"` |

Propagation chain: parser/semantics change → LSP responses → `MonacoLspClient` → dashboard editor and the
VS Code extension; `server.bundled.cjs` must be rebuilt before `dae-vscode` build copies it.

## Tests

| Test                                    | Covers                                                                            | Command                                     |
| --------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------- |
| `packages/dae-lsp/tests/parser.test.ts` | symbols, references, find/context helpers, OUTBOUNDS/RULE_FUNCTIONS/SECTION_NAMES | `pnpm test --filter "@daeuniverse/dae-lsp"` |

## Caveats

- `dae-lsp` requires Node ≥ 22 per its README (repo-level target is ≥ 20); the bundled browser server
  targets `es2022`, the Node server targets Node 18.
- Semantic tokens are regex-based (per line) and marked `TODO: use parseResult`; symbol-aware tokens are
  not yet implemented.
- The `./server.bundled` export is the only thing `dae-vscode` consumes.
