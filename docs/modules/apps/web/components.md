# Module: apps/web — components

## Identity

- **Covered files:** `apps/web/src/components/**` (modals/forms, DnD cards, `DaeEditor`, and the shadcn
  `ui/*` primitives). Listed in `components/index.ts`.
- **Baseline:** `be4ef87` (2026-09-24). Status: analyzed; build/tests since run.

## Responsibility

Provide all reusable UI. Three tiers:

1. **`ui/*`** — shadcn/ui base primitives (Radix wrappers + Tailwind styling), ~80 files
   (`button`, `dialog`, `select`, `tabs`, `form`, `chart`, …). Plus project-specific primitives
   (`scrollable-dialog`, `multi-select`, `input-list`, `number-input`, `field`, `spinner`, `empty`, …).
2. **Feature components** — modals/forms and cards that bind UI to the data layer.
3. **`DaeEditor`** — the Monaco editor wrapper with LSP wiring.

## Key feature components

| Component                                                                                       | Location                       | Role                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DaeEditor`                                                                                     | `DaeEditor.tsx`                | Monaco editor; registers languages, initializes LSP, syncs model                                                                                                                                |
| `RoutingFormModal`                                                                              | `RoutingFormModal.tsx`         | create/update routing (name + editor text, simple-mode presets)                                                                                                                                 |
| `DNSFormModal` / `DNSForm` / `RoutingList` / `UpstreamList`                                     | `DNSFormModal/*`               | DNS editor with parsed upstream/routing views                                                                                                                                                   |
| `ConfigureNodeFormModal`                                                                        | `ConfigureNodeFormModal/*`     | protocol-tabbed node builder (tag + protocol form)                                                                                                                                              |
| `ConfigFormModal`                                                                               | `ConfigFormModal.tsx`          | global config form (drawer)                                                                                                                                                                     |
| `ConfigDetailView`                                                                              | `ConfigDetailView.tsx`         | global config read view                                                                                                                                                                         |
| `GroupFormModal`, `GroupResourcePickerModal`, `GroupAddNodesModal`/`GroupAddSubscriptionsModal` | `Group*.tsx`                   | group create/edit + node/subscription pickers                                                                                                                                                   |
| `ImportResourceFormModal`                                                                       | `ImportResourceFormModal.tsx`  | bulk import nodes/subscriptions; optional per-row preview (`onPreview`) and `keepOpen` while a preview dialog is stacked                                                                        |
| `ClashProfilePreviewModal`                                                                      | `ClashProfilePreviewModal.tsx` | read-only Clash profile preview (counts, group drafts, DNS/RoutingA drafts) + stacked DNS/routing import dialogs; `applyTagToRoutingBody` re-prefixes routing targets with the subscription tag |
| `EditNodeFormModal`, `EditSubscriptionFormModal`                                                | `Edit*.tsx`                    | edit a node/subscription                                                                                                                                                                        |
| `Sortable*` / `Draggable*` / `DroppableGroupCard`                                               | various                        | `@hello-pangea/dnd` cards/badges                                                                                                                                                                |
| `Header` / `CommandPalette` / `KeyboardShortcutsModal` / `ThemePicker` / `ProfileSwitcher`      | various                        | chrome + keyboard navigation                                                                                                                                                                    |
| `QRCodeModal`                                                                                   | `QRCodeModal.tsx`              | QR of a node/subscription link                                                                                                                                                                  |
| `Section`, `SimpleCard`, `Table`, `SelectItemWithDescription`                                   | various                        | layout/display primitives                                                                                                                                                                       |

## Internal mechanisms

### `DaeEditor` (`DaeEditor.tsx`)

Props: `value`, `onChange`, `configType` (`'routing' | 'dns'`), `height`, `disabled`. On mount it calls
`handleEditorBeforeMount` (registers `routingA`/`dnsA` Monarch languages) and `initLsp`; it then syncs
the Monaco model with the LSP server via `syncModelWithLsp` (`didOpen`/`didChange`/`didClose`), maps LSP
diagnostics to Monaco markers, and sets the LSP `configContext` from `configType` for completion
filtering. Disposing the editor closes the LSP document.

### Node form protocol registry (`ConfigureNodeFormModal/protocols/`)

- `types.ts` defines `ProtocolConfig<T>` = `{ id, label, schema (Zod), defaultValues, generateLink,
parseLink?, fields? (FieldConfig[]), FormComponent? }` and `FieldConfig` for auto-generated forms
  (`text|number|select|checkbox|password`).
- `registry.ts` builds a global `protocolRegistry` and registers 10 protocols in order: `v2ray`, `ss`,
  `ssr`, `trojan`, `juicity`, `hysteria2`, `anytls`, `tuic`, `http`, `socks5`. `registerProtocol` allows
  runtime extension (duplicate IDs are skipped with a warning).
- `simple.ts` = HTTP + SOCKS5 using `generateURL`/`parse*` from `@daeuniverse/dae-node-parser` and
  declarative `fields`.
- `complex.ts` = the remaining 8 protocols with custom `FormComponent`s (`V2rayForm`, `SSForm`, …) and
  hand-written `generate*Link`/`parse*` (VMess/SS/SSR/Trojan use `js-base64`).
- `index.tsx` (`ConfigureNodeFormModal`) renders a `tag` input + `Tabs` over protocols;
  `ProtocolFormRenderer` uses `FormComponent` if present else `GenericNodeForm` (field-driven). On link
  generation it validates the tag (`trigger()`), then `importNodesMutation.mutateAsync([{ link, tag }])`.

### DNS editor (`DNSFormModal/`)

`parser.ts` parses `dns { upstream { name: 'url' } routing { request/response { rules } } }` into a
structured `DNSConfig` (`Upstream[]`, `RoutingRule[]`) via brace-matched block extraction, and
`generateDNSConfig` serializes it back. `DNSForm.tsx`/`RoutingList.tsx`/`UpstreamList.tsx` provide the
structured editing views; the raw text remains editable in the embedded editor.

### Form conventions

`useNodeForm` (`hooks/useNodeForm.ts`) is the shared form engine: merges `defaultValues` + `initialValues`,
validates with a Zod schema (react-hook-form `zodResolver`), derives `isValid` via `schema.safeParse`,
exposes `loadFromURL(url)` (parse + reset), and `submit()` for portal/footer buttons.

## Interface contracts

| Interface                   | Parameters       | Returns         | Failure semantics                               | Side effects                      |
| --------------------------- | ---------------- | --------------- | ----------------------------------------------- | --------------------------------- |
| `ProtocolConfig`            | see `types.ts`   | protocol tab    | bad `parseLink` → `loadFromURL` returns `false` | registers into `protocolRegistry` |
| `registerProtocol(config)`  | `ProtocolConfig` | void            | duplicate id → `console.warn` + skip            | mutates registry                  |
| `DaeEditor`                 | `DaeEditorProps` | editor          | LSP errors degrade to no-LSP editing            | spawns LSP worker                 |
| `DNSFormModal.handleSubmit` | `{ name, text }` | `Promise<void>` | error logged, modal stays open                  | caller mutation                   |

## Dependencies and change impacts

| Change                        | Contract                          | Internal impact                         | Consumers                          | Validation                                   |
| ----------------------------- | --------------------------------- | --------------------------------------- | ---------------------------------- | -------------------------------------------- |
| Add a protocol                | `ProtocolConfig` + registry entry | `protocols/*`, `ConfigureNodeFormModal` | node import                        | `complex.test.ts`, `pnpm test --filter daed` |
| Change `dae-node-parser` API  | parse/generate signatures         | `simple.ts`/`complex.ts`                | node forms                         | `pnpm test --filter daed`                    |
| Change DNS parse/format       | `DNSConfig` shape                 | `DNSFormModal/*`                        | `pages/DNS.tsx`                    | `parser.test.ts`                             |
| Change `DaeEditor` LSP wiring | `monaco.ts` bridge                | `DaeEditor`                             | `RoutingFormModal`, `DNSFormModal` | `pnpm dev`                                   |
| Change shadcn `ui/*`          | component props                   | many                                    | all feature components             | `pnpm check-types`, `pnpm lint`              |

## Tests

| Test                                                          | Covers                                      | Command                   |
| ------------------------------------------------------------- | ------------------------------------------- | ------------------------- |
| `components/DNSFormModal/parser.test.ts`                      | DNS fallback round-trip in request/response | `pnpm test --filter daed` |
| `components/ConfigureNodeFormModal/protocols/complex.test.ts` | vmess link field mapping across transports  | `pnpm test --filter daed` |

## Caveats

- `ui/*` is shadcn-generated boilerplate; the project patches some (e.g. `scrollable-dialog`,
  `multi-select`, `input-list`) — treat them as local code, not vendored.
- The node form's `generate*Link` for complex protocols re-implements URL construction in the UI (not
  delegated to `dae-node-parser`); keep the two in sync when adding protocol fields.
