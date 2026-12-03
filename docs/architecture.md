# daed — Architecture

## Core principles

1. **Frontend is a thin, stateless consumer of a GraphQL backend.** All dae state (configs, nodes,
   subscriptions, groups, DNS, routing, user/auth) is owned by `dae-wing` and accessed through generated
   GraphQL operations (`apps/web/src/apis/`). The client only persists UI preferences (theme, sort order,
   profiles) in `localStorage` via `nanostores`.
2. **One language stack, layered by reuse.** `dae-lang-core` is the single source of truth for formatting;
   `dae-lsp` implements the LSP on top of it; `dae-editor` wires Monaco + LSP for the browser; `dae-vscode`
   wraps the same LSP server for the desktop. `dae-node-parser` is an independent protocol-URL library
   used by the web forms.
3. **Generated contracts.** TypeScript bindings for the GraphQL schema are generated into
   `apps/web/src/schemas/gql/**` (never hand-edited); source of truth is the `wing` schema.
4. **Single deployable.** The `Makefile` builds the frontend (`dist`), then invokes `wing`'s own
   `make bundle` to embed it into one Go binary; Dockerfiles/CI do the same for container images.

## Module responsibilities and dependency direction

```
apps/web (daed dashboard)
 ├─ pages (Setup, Orchestrate + subpages)      ── reads ──► apis / store / components / foundations
 ├─ components (modals, DnD cards, shadcn ui)  ── reads ──► apis / constants / hooks / monaco
 ├─ data-layer (apis, contexts, store, mocks)  ── reads ──► schemas/gql (generated), constants
 └─ foundations (constants, hooks, utils, lib, i18n, monaco) ──► @daeuniverse/dae-{editor,lsp,node-parser}

packages/
 ├─ dae-editor ──► dae-lang-core (formatter), dae-lsp (browser worker via app)
 ├─ dae-lsp    ──► dae-lang-core (formatter)
 ├─ dae-vscode ──► dae-lsp (bundled server.bundled.cjs)
 ├─ dae-node-parser (independent; js-base64 only)
 └─ dae-lang-core (no deps)
```

Dependency direction is strictly **downward**: packages never import `apps/web`; `dae-lang-core` is the
leaf. The one cross-package runtime bridge is `apps/web/src/monaco.ts`, which imports the `dae-lsp`
browser worker (`?worker`) and drives it through `dae-editor`'s `MonacoLspClient`.

## The "dae" configuration language (RoutingA)

`dae` config is a section-based DSL. Sections: `global` (key: value params), `subscription`
(named URLs), `node` (named proxy URLs, incl. chains `a -> b`), `dns` (with `upstream { name: 'url' }`
and `routing { request/response { rules } }`), `group` (filter + policy outbounds), and `routing`
(rules `condition -> outbound`, `fallback: outbound`). Built-in outbounds: `direct`, `proxy`, `block`,
`must_direct`, `must_proxy` (DNS adds `accept`). Matching functions include `domain`, `dip`, `dport`,
`pname`, `qname`, `l4proto`, etc.; match types use `geosite:`, `geoip:`, `full:`, `contains:`, `regexp:`
prefixes. This DSL is the contract shared by `dae-lang-core` (formatting), `dae-lsp` (parsing/symbols),
`dae-editor` (Monarch tokens/completions), and `dae-vscode` (grammar).

## End-to-end flows

### Flow 1 — First-run setup and initialization (live mode)

1. `apps/web/src/main.tsx` initializes i18n, then renders `<App>` → `<Router>` (HashRouter in prod,
   BrowserRouter in dev).
2. `MainLayout` (route `/`) calls `useInitialize()` (`apps/web/src/initialize.ts`):
   - queries `general.interfaces` for LAN interfaces with `flag.default` set;
   - reads `jsonStorage` defaults (`defaultConfigID`, `defaultRoutingID`, `defaultDNSID`,
     `defaultGroupID`, `mode`);
   - creates/selects any missing default config/routing/DNS/group via mutations, persisting IDs to
     `setJsonStorage`; sets `modeAtom` (simple/advanced/rule);
   - stores the default IDs in `defaultResourcesAtom`.
3. If `endpointURL` or `token` is missing (and not in mock mode), `MainLayout` redirects to `/setup`.
4. `SetupPage` walks a 4-step wizard: endpoint URL (defaults to `http(s)://<host>:2023/graphql`) →
   `numberUsers` check → signup or login → stores `endpointURLAtom` + `tokenAtom`.
5. `QueryProvider` (`apps/web/src/contexts/index.tsx`) creates one `graphql-request` `GraphQLClient` per
   `endpoint|token` identity, with `authorization: Bearer <token>` and a `responseMiddleware` that toasts
   errors and clears the token on `access denied`.

### Flow 2 — Editing routing/DNS with LSP

1. `OrchestratePage` renders `Config`/`DNS`/`Group`/`Node`/`Routing`/`Subscription` sections plus
   `TrafficOverview`.
2. `Routing`/`DNS` open `RoutingFormModal`/`DNSFormModal`, which embed `DaeEditor`
   (`apps/web/src/components/DaeEditor.tsx`).
3. `DaeEditor` on mount calls `handleEditorBeforeMount` (registers `routingA` + `dnsA` Monarch languages)
   and `initLsp`, which instantiates the `dae-lsp` browser worker and a `MonacoLspClient`
   (`packages/dae-editor/src/lsp-client.ts`), then syncs the model (`syncModelWithLsp` → `didOpen`,
   `didChange`, `didClose`).
4. User completions go through the worker → `server-core.ts` handlers → `parseDocument`/completion data.
5. `Routing.tsx` pushes the group names as dynamic completion items
   (`createGroupCompletionItems` → `setDynamicCompletionItems`) so group outbounds autocomplete.

### Flow 3 — Subscription import (nodes, plus Clash group/DNS/routing drafts)

1. The dashboard submits only `link` + `tag` (`importSubscription`); fetching happens server-side.
2. `dae-wing` fetches the URL (direct first, then through dae's routing) and detects the payload format:
   **SIP008 JSON → Clash/Mihomo YAML → base64 or plaintext URI list**.
3. For Clash YAML, `proxies` becomes dae nodes: each proxy is converted to a share link and fed through
   `node.Import`, which parses it with `dae-core`'s dialer and stores
   `Node{link, name, address, protocol, subscriptionID}`. Entries dae cannot speak are skipped per node
   (VMess `alterId > 0` — dae is AEAD-only —, snell/wireguard, SSR, plugin options unsupported by the
   dialer); the import only fails when nothing is importable, and the error aggregates the first few
   reasons.
4. `previewClashSubscription(link)` is read-only (nothing is persisted). It counts proxies/groups/rules,
   maps `proxy-groups` to **group drafts** (policy mapping + members), and generates two drafts:
   - a `dns { ... }` body (nameserver / fallback / proxy-server-nameserver / nameserver-policy), validated
     through `dae.ParseConfig` before it is offered;
   - a **RoutingA** body from the Clash `rules` (domain/geoip/IP-CIDR/port/process/protocol matchers,
     `MATCH` → `fallback:`) plus a matched/total coverage report. Targets are sanitized to dae identifiers
     and re-prefixed with the subscription tag when applied.
5. Applying is explicit and per artifact. After a successful import the dashboard asks once whether to
   create the group drafts (`createGroup` + `groupAddNodes` over concrete node IDs — members never bind to
   "the whole subscription"). DNS and routing drafts each open their own confirmation dialog
   (`createDns` with optional `selectDns`, `createRouting`); nothing is written without a click.
6. Nodes are re-resolved on every subscription update (manual or cron); old nodes still referenced by a
   group are kept. `nodes(includeSubscriptionNodes: true)` lets the Node section list subscription-owned
   nodes read-only, while pickers keep the default (standalone nodes only).
7. The new operations are raw `graphql-request` documents with hand-written TS types
   (`apps/web/src/apis/query.ts`): `pnpm codegen` is not run for them, because regenerating would turn
   `Policy` from an enum into a union and break the existing `Policy.Fixed` call sites.

### Flow 4 — Mock mode (demo/screenshots)

- `isMockMode()` reads `VITE_MOCK_MODE`; when set, `QueryProvider` returns a `MockGraphQLClient`
  (`apps/web/src/mocks/client.ts`) that dispatches on the GraphQL operation name to canned data in
  `apps/web/src/mocks/data.ts`. `useInitialize` short-circuits to `MOCK_DEFAULT_IDS`.
- `scripts/screenshot.ts` builds with `VITE_MOCK_MODE=true`, serves via `vite preview` on port 4199, and
  captures desktop/mobile screenshots with Playwright.

## State & resource lifecycles

- **React Query cache:** one `QueryClient` per `endpoint|token`; it is cleared on unmount. Query keys in
  `apps/web/src/constants/misc.ts` (`QUERY_KEY_*`). Mutations invalidate related keys (`onSuccess`).
- **Persistent UI state** (`nanostores/persistent`, `localStorage`): `modeAtom`, `tokenAtom`,
  `endpointURLAtom`, `appStateAtom`, `groupSortOrdersAtom`, `profilesAtom`. Keys like `APP_STATE`,
  `GROUP_SORT_ORDERS`, `PROFILES`.
- **LSP worker:** `MonacoLspClient` owns a `Worker`, a pending-request map, and a document-version map;
  `dispose()` sends `shutdown`/`exit`, rejects pending requests, and terminates the worker.
- **Parse cache:** `dae-lsp` caches `parseDocument` results per URI+version (`server-core.ts`), evicted on
  close.

## Failure paths

- **Auth failure:** `responseMiddleware` toasts GraphQL errors and, on `access denied`, clears `tokenAtom`
  → `MainLayout` redirects to `/setup`.
- **LSP/monaco errors:** `MonacoLspClient` catches provider errors and returns empty results; worker
  message parse errors are logged via an `Emitter`. `initLspClient` failure logs and leaves
  `lspInitialized=false` (editor still works without LSP).
- **Form validation:** `useNodeForm` merges react-hook-form + Zod errors; `ConfigureNodeFormModal`
  blocks import until the `tag` field is valid (`trigger()`).
- **Screenshot CI:** `takeScreenshots` sets `process.exitCode=1` on failure; per-page capture failures are
  logged non-fatally.

## Cross-module contracts (summary)

| Contract                                                    | Primary document                                       | Consumers                                      |
| ----------------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------- |
| RoutingA formatter (`formatDocument`, `FormatOptions`)      | [dae-lang-core](modules/packages/dae-lang-core.md)     | dae-lsp, dae-editor                            |
| LSP server protocol & capabilities                          | [dae-lsp](modules/packages/dae-lsp.md)                 | dae-editor (`MonacoLspClient`), dae-vscode     |
| `MonacoLspClient` + Monaco registration helpers             | [dae-editor](modules/packages/dae-editor.md)           | apps/web `monaco.ts`, `DaeEditor`              |
| Proxy URL parse/generate (`parseNodeUrl`, `generateURL`, …) | [dae-node-parser](modules/packages/dae-node-parser.md) | apps/web node forms (`ConfigureNodeFormModal`) |
| GraphQL schema/types (generated)                            | [data-layer](modules/apps/web/data-layer.md)           | apps/web apis                                  |
| `make` bundle / `daed run` / systemd                        | [build-and-release](modules/build-and-release.md)      | deployments                                    |

## Compatibility & performance constraints

- The dashboard must work **without** HTTPS in production (HashRouter) and under HTTPS on GitHub Pages
  (backend must be HTTPS to avoid mixed content — see `README.md`).
- Vite build sets a 10 MB chunk-size warning limit and `base: './'` (relative assets) for the embedded
  server case.
- Turbo build tasks depend on `^build` (upstream packages first); `dae-vscode` build copies the bundled
  `dae-lsp` server into `dist/server/server.cjs`.
- `dae-lsp` bundles the browser server with `platform: 'browser'`, `target: es2022`; Node server targets
  Node 18.

## Data/schema

- Backend GraphQL schema is external (in `wing`); regenerated into `apps/web/src/schemas/gql/` via
  `pnpm codegen` (`codegen.ts`, `SCHEMA_PATH` env). Generated files include `graphql.ts` (types),
  `gql.ts` (typed document helpers), `fragment-masking.ts`.
- `apps/web/src/constants/schema.ts` mirrors the proxy-protocol field sets as Zod schemas (source of form
  validation); `packages/dae-node-parser/src/types.ts` mirrors them as TS interfaces.
