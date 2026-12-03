# Module: dae-vscode (dae-routinga)

## Identity

- **Package:** publisher `daeuniverse`, name `dae-routinga`, version `0.0.1`, MIT. Workspace:
  `packages/dae-vscode`.
- **Covered files:** `src/extension.ts`, `syntaxes/dae.tmLanguage.json`, `language-configuration.json`,
  `snippets/dae.json`, `images/icon.png`, `tsdown.config.ts`, `package.json`, `README.md`, `LICENSE`.
- **Baseline:** `be4ef87` (2026-09-24). Status: analyzed; build/tests since run.

## Responsibility

The **VS Code extension** for `.dae` files. It contributes the `dae` language (grammar, comments,
brackets, indentation rules), snippets, and launches the bundled `dae-lsp` server for IntelliSense.

## Structure

| File                           | Role                                                                                                                              |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `package.json`                 | `contributes`: language id `dae` (`.dae`), `source.dae` grammar, snippets, `[dae]` format-on-save defaults; engine `vscode ^1.85` |
| `language-configuration.json`  | comments (`#`), brackets, auto-closing, folding, indentation rules                                                                |
| `syntaxes/dae.tmLanguage.json` | TextMate grammar                                                                                                                  |
| `snippets/dae.json`            | code snippets                                                                                                                     |
| `src/extension.ts`             | `activate`/`deactivate`, starts `LanguageClient` over IPC                                                                         |
| `tsdown.config.ts`             | builds `dist/extension.cjs`; copies `dae-lsp` `server.bundled.cjs` → `dist/server/server.cjs`                                     |

## Internal mechanisms

**`activate`:** resolves `dist/server/server.cjs`, configures a `LanguageClient` (server over
`TransportKind.ipc`; debug variant with `--nolazy --inspect=6009`). `documentSelector` covers `file` and
`untitled` schemes for language `dae`; it synchronizes via a `**/*.dae` file watcher. On failure it shows
an error and returns. It also registers an explicit `registerDocumentFormattingEditProvider` (because the
LSP client does not auto-register formatting) that forwards `textDocument/formatting` requests and maps
the returned edits to `vscode.TextEdit`.

**Build:** tsdown emits CJS (`dist/extension.cjs`) with `external: ['vscode']`. `onSuccess` copies
`packages/dae-lsp/dist/server.bundled.cjs` → `dist/server/server.cjs` (warning if missing; build order:
`dae-lsp` first — see `.vscode/tasks.json`).

## Interface contracts

| Interface           | Parameters         | Returns         | Failure semantics                                  | Side effects                            |
| ------------------- | ------------------ | --------------- | -------------------------------------------------- | --------------------------------------- |
| `activate(context)` | `ExtensionContext` | `Promise<void>` | error message + early return if server start fails | registers client + formatting providers |
| `deactivate()`      | none               | `Promise<void>` | n/a                                                | stops client                            |

## Dependencies and change impacts

| Change                  | Contract                       | Internal impact              | Consumers           | Validation                                  |
| ----------------------- | ------------------------------ | ---------------------------- | ------------------- | ------------------------------------------- |
| Change LSP server       | `server.bundled.cjs`           | extension behavior           | all `.dae` editors  | rebuild `dae-lsp` then `dae-vscode`; manual |
| Change grammar/snippets | `syntaxes/*`, `snippets/*`     | static highlighting/snippets | editors             | reload extension                            |
| Change `contributes`    | language id/extension/config   | `package.json`               | VS Code marketplace | `pnpm package` (`vsce`)                     |
| Change build copy step  | `tsdown.config.ts` `onSuccess` | `dist/server/server.cjs`     | runtime client      | `pnpm build --filter dae-routinga`          |

## Tests

No test files. Validation is manual (`Run dae-vscode Extension` launch config in `.vscode/launch.json`) or
via `vsce package`.

## Caveats

- The extension is version `0.0.1` and not part of release-please (`release-please-config.json` lists only
  the four npm packages + `apps/web`); its publish path is `pnpm publish:vsce`.
- `dae-vscode` bundles the LSP server but not its transitive deps at runtime — the copied
  `server.bundled.cjs` is already self-contained (`noExternal` in `dae-lsp`'s tsdown config).
