# Module: @daeuniverse/dae-lang-core

## Identity

- **Package:** `@daeuniverse/dae-lang-core`, version `0.2.0`, MIT. Workspace: `packages/dae-lang-core`.
- **Covered files:** `packages/dae-lang-core/src/{index,formatter}.ts`,
  `packages/dae-lang-core/tests/formatter.test.ts`, `tsdown.config.ts`, `tsconfig.json`, `package.json`.
- **Baseline:** `be4ef87` (2026-09-24). Status: analyzed; build/tests since run.

## Responsibility

Single source of truth for **formatting the dae "RoutingA" configuration language**. It has **no
dependencies** and is platform-agnostic. `dae-lsp` and `dae-editor` both re-export it (directly or as an
adapter), so one formatting change propagates to both.

It does **not** parse symbols, validate, or complete — parsing/semantics live in `dae-lsp`.

## Public interface

| Symbol                           | Location       | Contract                                                                   |
| -------------------------------- | -------------- | -------------------------------------------------------------------------- |
| `formatDocument(text, options?)` | `formatter.ts` | formats a whole document; always ends output with `\n`                     |
| `formatLineContent(content)`     | `formatter.ts` | normalizes a single line's operators/spacing                               |
| `parseLine(line)`                | `formatter.ts` | splits a line into `{content, comment, isBlank, isBlockStart, isBlockEnd}` |
| `findCommentStart(line)`         | `formatter.ts` | index of `#` outside quotes (respects `\` escapes), or `-1`                |
| `FormatOptions`                  | `formatter.ts` | `{ tabSize?: number (default 2); insertSpaces?: boolean (default true) }`  |

## Internal mechanisms

`formatDocument` splits on `\n`, parses each line, tracks an indentation level around `{`/`}` (dedent
before a closing brace, indent after an opening brace), collapses consecutive blank lines, strips
trailing blanks, and appends a final newline. `formatLineContent` applies pre-compiled regexes:

- collapse multiple spaces → normalize `->`, `&&`, `!`, `,`, parentheses, braces;
- colon handling preserves no-space colons for type-prefix keywords in `TYPE_KEYWORDS`
  (`geosite`, `geoip`, `full`, `contains`, `regexp`, `ext`, `keyword`, `regex`) so `geosite:cn` stays
  compact while `fallback: proxy` gets a space;
- indentation uses spaces (`tabSize` default 2) or `\t` when `insertSpaces=false`.

Comments: `findCommentStart` scans for `#` not inside single/double quotes and not escaped. Inline
comments are preserved and re-attached with a single leading space when content precedes them.

## Failure semantics

- Blank/unparseable lines pass through (blank lines collapsed); no exceptions are thrown for malformed
  input. Formatting is idempotent for already-formatted text (used by `dae-lsp` to skip edits when
  unchanged).

## Dependencies and change impacts

| Change                         | Contract              | Internal impact     | Consumers                                                                                                | Validation                                                             |
| ------------------------------ | --------------------- | ------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Change `formatDocument` output | formatting rules      | `dae-lang-core`     | `dae-lsp` (`core/formatter.ts` re-export), `dae-editor` (`formatter.ts` as `formatRoutingA`), `apps/web` | `formatter.test.ts`, `pnpm test --filter "@daeuniverse/dae-lang-core"` |
| Add/remove `TYPE_KEYWORDS`     | colon spacing         | `formatLineContent` | all formatter consumers                                                                                  | `formatter.test.ts`                                                    |
| Change `FormatOptions`         | option shape/defaults | formatter           | LSP `onDocumentFormatting`, editor formatting provider                                                   | `pnpm check-types`                                                     |

Propagation chain: formatter change → `dae-lsp` document-formatting + `dae-editor` Monaco formatting →
VS Code extension and the dashboard's `DaeEditor`.

## Tests

| Test                                             | Covers                                                                 | Command                                           |
| ------------------------------------------------ | ---------------------------------------------------------------------- | ------------------------------------------------- |
| `packages/dae-lang-core/tests/formatter.test.ts` | `findCommentStart`, `parseLine`, `formatLineContent`, `formatDocument` | `pnpm test --filter "@daeuniverse/dae-lang-core"` |

## Caveats

- The package publishes ESM only (`dist/index.mjs`, types `dist/index.d.mts`) via tsdown
  (`format: ['esm']`, `dts: true`).
- No test currently asserts idempotency explicitly; the LSP relies on `formatted === text` short-circuit.
