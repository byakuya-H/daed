# Module: apps/web — data & state layer

## Identity

- **Covered files:** `apps/web/src/apis/{index,query,mutation}.ts`, `apps/web/src/contexts/index.tsx`,
  `apps/web/src/store/index.ts`, `apps/web/src/mocks/{index,client,data}.ts`,
  `apps/web/src/schemas/gql/*` (generated).
- **Baseline:** `be4ef87` (2026-09-24). Status: analyzed; build/tests since run.

This layer owns all backend interaction and client state: the GraphQL client, react-query hooks,
nanostores atoms, the mock-mode client, and the generated schema types.

## Responsibility

- Define the single `GQLClientInterface` and instantiate the real (`graphql-request` `GraphQLClient`) or
  mock (`MockGraphQLClient`) client based on `isMockMode()`.
- Expose typed **query hooks** (`useNodesQuery`, `useConfigsQuery`, …) and **mutation hooks**
  (`useCreateConfigMutation`, `useImportNodesMutation`, …) with cache invalidation.
- `useNodesQuery(includeSubscriptionNodes = false)` maps to `nodes(includeSubscriptionNodes:)`;
  the Node page passes `true` (read-only subscription nodes) while pickers keep the default
  (standalone nodes only). Its `NodesQuery` type is hand-written in `apis/query.ts` because
  `pnpm codegen` is not run for this addition.
- `fetchClashProfilePreview` / `useClashProfilePreviewQuery` and `fetchSubscriptionNodes` are raw
  `graphql-request` documents with hand-written types (`ClashCount`, `ClashGroupDraft`, `ClashDNSDraft`,
  `ClashRoutingDraft`, `ClashProfilePreview`, `NodeItem`). They deliberately bypass
  `schemas/gql/**` (see the `Policy` union caveat above).
- Hold persistent UI state (`nanostores/persistent`) and in-memory state (`nanostores`) atoms.
- Provide mock data + handlers so the app runs without a backend.

## Key symbols

| Symbol                                                                                                                                                      | Location                            | Role                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | --------------------------------------------------- |
| `GQLClientInterface` / `GQLClient`                                                                                                                          | `contexts/index.tsx`                | `request<T,V>(document, variables)`                 |
| `GQLQueryClientProvider`, `useGQLQueryClient`, `QueryProvider`, `useColorScheme`                                                                            | `contexts/index.tsx`                | client context + react-query + color scheme context |
| `use*Query` / `use*Mutation`                                                                                                                                | `apis/query.ts`, `apis/mutation.ts` | react-query wrappers                                |
| atoms: `modeAtom`, `tokenAtom`, `endpointURLAtom`, `appStateAtom`, `defaultResourcesAtom`, `colorSchemeAtom`, `groupSortOrdersAtom`, `profilesAtom`         | `store/index.ts`                    | client state                                        |
| `MockGraphQLClient`, `mockHandlers`, `createGraphQLClient`, `isMockMode`                                                                                    | `mocks/client.ts`                   | mock transport                                      |
| `mockConfigs`, `mockNodes`, `mockSubscriptions`, `mockGroups`, `mockRoutings`, `mockDNSs`, `mockGeneral`, `mockJsonStorage`, `mockUser`, `MOCK_DEFAULT_IDS` | `mocks/data.ts`                     | canned data                                         |

## Internal mechanisms

**Client construction (`QueryProvider`):** computes `identity = ${endpoint}|${token}`; creates one
`QueryClient` per identity (keyed remount so observers don't reuse a retired cache) and one `gqlClient`.
Real client sets `authorization: Bearer <token>` and a `responseMiddleware` that toasts the first GraphQL
error and clears `tokenAtom` when the message is `access denied`. Mock client is used when
`isMockMode()` (i.e. `VITE_MOCK_MODE`).

**Query hooks** each carry a stable `queryKey` from `constants/misc.ts` (`QUERY_KEY_*`) and use the
`graphql(...)` template tag from generated `schemas/gql`. Notable behaviors:

- `useTrafficOverviewQuery(windowSec, maxPoints)` computes `refetchInterval = clamp(500, 5000, round(windowSec/60)*500)` and uses `placeholderData: previousData => previousData`.
- `useNodeLatenciesQuery(refetchIntervalMs)` clamps to ≥1000 ms and refetches in background.
- `useDefaultsQuery` returns `undefined` until data is available.

**Mutations** invalidate related query keys in `onSuccess` (e.g. `useRemoveNodesMutation` invalidates
`NODE`, `GROUP`, `CONFIG`; `useUpdateConfigMutation` invalidates `CONFIG` + `GENERAL`). Multi-item
operations map over IDs with `Promise.all` (`useImportSubscriptionsMutation`, `useUpdateSubscriptionsMutation`).

**Mock dispatch (`mocks/client.ts`):** `getOperationName` extracts the operation name from a string or
`TypedDocumentNode`; `mockHandlers` maps name → canned response. `request()` simulates 100 ms latency and
returns `{ message: 'OK' }` for unknown operations. `rawRequest`/`batchRequests` throw (not implemented).

**State (`store/index.ts`):** persistent atoms use localStorage keys `mode`, `token`, `endpointURL`,
`APP_STATE`, `GROUP_SORT_ORDERS`, `PROFILES`. `appStateAtom` is a `persistentMap` with
`encode/decode` JSON; `defaultResourcesAtom`/`colorSchemeAtom` are in-memory only.

## Interface contracts

| Interface                             | Parameters                                                   | Returns            | Failure semantics                                               | Side effects                               |
| ------------------------------------- | ------------------------------------------------------------ | ------------------ | --------------------------------------------------------------- | ------------------------------------------ |
| `GQLClientInterface.request`          | `document: RequestDocument\|TypedDocumentNode`, `variables?` | `Promise<T>`       | GraphQL errors surfaced via toast; `access denied` clears token | network call                               |
| `useXxxQuery`                         | hook args (e.g. `windowSec`, `maxPoints`)                    | react-query result | `undefined`/`null` until loaded                                 | none (read)                                |
| `useXxxMutation().mutate/mutateAsync` | mutation payload                                             | mutation result    | error propagates to caller; cache invalidation only on success  | writes via backend; invalidates query keys |
| `MockGraphQLClient.request`           | `document`, `variables?`                                     | canned `T`         | unknown op → `{message:'OK'}`                                   | none                                       |

## Dependencies and change impacts

| Change                         | Contract to preserve                           | Internal impact | Consumers                 | Validation                           |
| ------------------------------ | ---------------------------------------------- | --------------- | ------------------------- | ------------------------------------ |
| Add/change a GraphQL operation | field names & shapes in `schemas/gql`          | `apis/*`        | `pages`, `initialize`     | `pnpm codegen` + `pnpm check-types`  |
| Change a query key             | `QUERY_KEY_*` constants                        | cache identity  | mutations invalidating it | grep for the key                     |
| Change an atom shape           | `AppState`/`Profile`/`DEFAULT_RESOURCES` types | `store`         | `App`, `pages`, `Header`  | `pnpm check-types`                   |
| Change mock data               | shape parity with `graphql.ts`                 | `mocks/data.ts` | mock-mode UI, screenshots | `pnpm build:mock`, `pnpm screenshot` |
| Change auth handling           | `authorization` header, `access denied` reset  | `contexts`      | `SetupPage`, `MainLayout` | manual login flow                    |

## Tests

| Test                                     | Covers                                                            | Command                   |
| ---------------------------------------- | ----------------------------------------------------------------- | ------------------------- |
| `apps/web/src/constants/default.test.ts` | mock configs keep `bootstrapResolver` string; `GlobalInput` shape | `pnpm test --filter daed` |

No dedicated tests for `apis`/`contexts`/`store`/`mocks/client`.

## Caveats

- `apps/web/src/schemas/gql/**` is **generated** (graphql-codegen); edit only via `pnpm codegen`.
- The real backend schema version is not recorded in-repo, so regenerating requires a live `wing` schema.
- `useUpdatePasswordMutation` uses a raw GraphQL string (not the `graphql` tag) and returns the new token
  to the caller for auth-state updates.
