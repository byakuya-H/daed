# Module: apps/web — pages

## Identity

- **Covered files:** `apps/web/src/pages/index.ts`, `MainLayout.tsx`, `Setup.tsx`,
  `Orchestrate/{index,Config,DNS,Group,Node,Routing,Subscription,TrafficOverview}.tsx`.
- **Baseline:** `be4ef87` (2026-09-24). Status: analyzed; build/tests since run.

## Responsibility

Present the two top-level screens (`/setup` wizard and `/` orchestrate dashboard) and the seven
orchestrate sections. Pages coordinate data hooks (from the [data-layer](data-layer.md)) with
[components](components.md) and drive mutations; they hold little business logic themselves.

## Pages

| Page/component            | Location                          | Role                                                                                                                    |
| ------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `MainLayout`              | `MainLayout.tsx`                  | shell chrome, auth guard, calls `useInitialize`                                                                         |
| `SetupPage`               | `Setup.tsx`                       | 3-step wizard: endpoint → `numberUsers` → signup/login (signup auto-logs in)                                            |
| `OrchestratePage`         | `Orchestrate/index.tsx`           | DnD context, sort orders, latency polling; composes sections                                                            |
| `Config`                  | `Orchestrate/Config.tsx`          | global config CRUD/select; opens `ConfigFormDrawer`                                                                     |
| `DNS`                     | `Orchestrate/DNS.tsx`             | DNS config CRUD/select; opens `DNSFormModal`                                                                            |
| `Group` (`GroupResource`) | `Orchestrate/Group.tsx`           | group CRUD, policy, add/remove nodes & subscriptions                                                                    |
| `Node` (`NodeResource`)   | `Orchestrate/Node.tsx`            | node import/remove/edit, QR, configure modal, latency; lists subscription-owned nodes read-only (badge, no edit/remove) |
| `Routing`                 | `Orchestrate/Routing.tsx`         | routing CRUD/select; feeds group names as editor completions                                                            |
| `SubscriptionResource`    | `Orchestrate/Subscription.tsx`    | subscription import/update/remove, cron, node list, latency probe; Clash preview + group/DNS/routing import dialogs     |
| `TrafficOverview`         | `Orchestrate/TrafficOverview.tsx` | runtime overview charts + metric cards                                                                                  |

## Internal mechanisms

**Setup wizard (`Setup.tsx`):** `active` step 0..2. Step 0 validates `endpointURL` with a Zod
`.url().min(1)` schema and calls `getNumberUsers` (a raw `graphql-request` `request`, not the context
client) before committing `endpointURLAtom`. Step 1 validates username (4–20) and password (6–20, and
both a letter and a digit, matching the backend) and calls `createUser` or `login`. `createUser`
already returns a JWT, so signup signs the user in directly (`tokenAtom.set`) instead of asking for the
same credentials again. The `QueryProvider` is keyed on the authenticated `MainLayout` (not the whole
tree), so writing the token does not remount `/setup` and reset the wizard to step 0.

**Orchestrate (`Orchestrate/index.tsx`):** the heart of the dashboard.

- Fetches configs/nodes/groups/subscriptions; keeps sort orders in `appStateAtom`
  (`nodeSortableKeys`, `subscriptionSortableKeys`, `groupSortableKeys`).
- Derives node-latency refetch interval from the selected config's `checkInterval`
  (`deriveTime(interval,'ms')`, clamped ≥ 1000 ms) and polls `nodeLatencies` via
  `useNodeLatenciesQuery`.
- Drag-and-drop is coordinated through `DragDropContext` + `@hello-pangea/dnd` with droppable IDs
  `node-list`, `subscription-list`, per-group `-nodes`/`-subscriptions`, and `group`. Dragging a
  subscription node into a group's `-nodes` area calls `groupAddNodesMutation`; dragging a subscription
  into a group calls `groupAddSubscriptionsMutation`.
- `lastLatencyProbeAt`/`testingLatencies` drive the "test all" gauge button
  (`useTestNodeLatenciesMutation`).

**Routing/DNS editors:** `Routing` calls `createGroupCompletionItems(groupNames)` →
`setDynamicCompletionItems` (found in `apps/web/src/monaco.ts`) so group outbounds autocomplete in the
`DaeEditor`. `DNS` opens `DNSFormModal` with the DNS text and updates via `useUpdateDNSMutation`.

**Clash subscription preview/import (`Subscription.tsx` + `components/ClashProfilePreviewModal.tsx`):**
`ImportResourceFormModal` exposes a per-row preview button (`onPreview(link, tag)`); the form sets
`keepOpen` while the preview is open and always ignores outside clicks, so pasted links/tags survive a
stacked dialog. The preview dialog is read-only (`previewClashSubscription`) and its footer opens two
stacked confirmation dialogs (`DNSImportDialog`, `RoutingImportDialog`); they let the user edit the
profile name and apply the drafts via `createDns` (+ optional `selectDns`) or `createRouting`. After
`importSubscription` succeeds the page re-fetches the preview and, when group drafts exist, asks once
whether to create them: `createGroup` with `daeGroupName(tag, name)` (`utils/dae-name.ts`) followed by
`groupAddNodes` over the node IDs from `fetchSubscriptionNodes` — members are a snapshot, never the whole
subscription.

**TrafficOverview:** selects a time range (1m/10m/30m/1h → `windowSec`, `maxPoints`), renders two
recharts `AreaChart`s (upload/download rates) and metric cards (speed, totals, active connections, UDP
sessions). Byte/rate formatting is local to the file (`formatBytes`, `formatRate`, `safeParseMetricTotal`).

## Interface contracts

| Interface                       | Parameters                 | Returns                              | Failure semantics                                | Side effects                      |
| ------------------------------- | -------------------------- | ------------------------------------ | ------------------------------------------------ | --------------------------------- |
| `SetupPage` flow                | form data                  | stored `endpointURLAtom`/`tokenAtom` | toast on network/validation error; stays on step | persists atoms                    |
| `OrchestratePage` DnD           | `DropResult`, `DragUpdate` | group membership mutations           | mutation errors propagate                        | reorders `appStateAtom` sort keys |
| `GroupResource.renderGroupCard` | group fields               | card tree                            | n/a                                              | mutation calls                    |

## Dependencies and change impacts

| Change                        | Contract                                    | Internal impact         | Consumers                             | Validation         |
| ----------------------------- | ------------------------------------------- | ----------------------- | ------------------------------------- | ------------------ |
| Add a section                 | `OrchestratePage` composition               | `pages/index` exports   | none                                  | `pnpm dev`         |
| Change DnD semantics          | droppable IDs & types (`constants/misc.ts`) | `Orchestrate/index.tsx` | `Group`, `Node`, `Subscription` cards | `pnpm check-types` |
| Change a mutation signature   | `apis/mutation.ts`                          | page call sites         | —                                     | `pnpm check-types` |
| Change editor completion feed | `createGroupCompletionItems`                | `Routing`               | `monaco.ts`                           | `pnpm dev`         |

## Tests

None dedicated to pages. Behavioral coverage is indirect through `constants/default.test.ts` and
`utils/index.test.ts`.

## Caveats

- `Orchestrate/index.tsx` is the largest, most stateful file and carries several targeted ESLint rule
  disables (see `eslint.config.js`).
- Screenshots target `/setup` (`form`) and `/` (`[data-testid="section"]`) — the `data-testid` is emitted
  by `Section` (`components/Section.tsx`); keep it for the screenshot pipeline.
