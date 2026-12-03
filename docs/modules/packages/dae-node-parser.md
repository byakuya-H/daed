# Module: @daeuniverse/dae-node-parser

## Identity

- **Package:** `@daeuniverse/dae-node-parser`, version `1.21.0`, MIT. Workspace: `packages/dae-node-parser`.
- **Covered files:** `src/{index,parser,generator,types}.ts`, `tests/{parser,generator}.test.ts`,
  `tsdown.config.ts`, `package.json`, `README.md`.
- **Baseline:** `be4ef87` (2026-09-24). Status: analyzed; build/tests since run.

## Responsibility

Parse and generate **proxy-node share URLs** for the protocols dae supports:
`http(s)`, `socks5`, `ss`, `ssr`, `trojan`/`trojan-go`, `tuic`, `juicity`, `hysteria2` (`hy2`), `anytls`,
`vmess`, `vless`. Single runtime dependency: `js-base64`.

It is independent of the UI — `apps/web` node forms consume it, and the forms additionally hand-roll some
link generation (see [components](../apps/web/components.md)).

## Public interface

Parsers (all return `Partial<Config> | null`; `null` on wrong scheme or parse failure):

- `parseNodeUrl(url)` — dispatches by scheme → `{ type, data }` union (`ParseResult`).
- `parseHTTPUrl`, `parseSocks5Url`, `parseSSUrl`, `parseSSRUrl`, `parseTrojanUrl`, `parseTuicUrl`,
  `parseJuicityUrl`, `parseHysteria2Url`, `parseAnytlsUrl`, `parseVMessUrl`, `parseVLessUrl`,
  `parseV2rayUrl` (vmess/vless dispatch).

Generators:

- `generateURL({ username?, password?, protocol, host, port, params?, hash, path? })` — generic URL
  builder (skips empty params, encodes auth + hash).
- `generateHysteria2URL({ protocol, auth, host, port, params, hash? })` — `URL`-based, encodes auth and hash.
- `generateAnytlsURL(...)` — alias of `generateHysteria2URL`.

Types: `ProxyProtocol`, `V2rayConfig`, `SSConfig`, `SSRConfig`, `TrojanConfig`, `TuicConfig`,
`JuicityConfig`, `Hysteria2Config`, `AnytlsConfig`, `HTTPConfig`, `Socks5Config`, `GenerateURLParams`,
`GenerateHysteria2URLParams`, `ParseResult`.

## Internal mechanisms

- **HTTP/SOCKS5/Trojan/TUIC/Juicity/Hysteria2/AnyTLS/VLESS** parse via the standard `URL` API
  (`username`/`password`/`hostname`/`port`/`hash`), then read query params (e.g. Trojan `allowInsecure`,
  TUIC `congestion_control`/`allow_insecure`/`disable_sni`, Hysteria2 `obfs`/`obfs-password`/`insecure`).
- **SS** supports two forms: `ss://BASE64(method:password)@host:port/?plugin=...` and
  `ss://BASE64(method:password@host:port)`, decoding the userinfo with `Base64.decode` and parsing
  `plugin` options (`v2ray-plugin` → `tls/mode/host/path/impl`; `simple-obfs` → `obfs/obfs-host/obfs-path`).
- **SSR** decodes `ssr://BASE64(server:port:proto:method:obfs:BASE64(password)/?remarks=...&protoparam=...&obfsparam=...)`
  (IPv6-aware by joining split parts), Base64-decoding `password` and the query values.
- **VMess** supports the legacy `vmess://BASE64(JSON)` format and the XTLS proposal
  `vmess://uuid@host:port?params#name`. `normalizeNetworkType` maps share-link `http` → `h2`; `getPathValue`
  picks `serviceName` (gRPC) / `seed` (mKCP) / `path` (default).
- **VLESS** parses the XTLS proposal URL, `scy` is always `none`, `aid` is `0`, `allowInsecure` forced
  `false` in the standard form.
- `generateHysteria2URL`/`generateAnytlsURL` use `new URL(protocol://auth@host:port/)` to keep the encoded
  fragment intact (covered by `generator.test.ts`).

## Failure semantics

All parsers wrap parsing in `try/catch` and return `null` on malformed input or wrong scheme; they never
throw. `generateURL` omits null/empty params (empty query string omitted); `generateHysteria2URL` appends
only non-empty params.

## Dependencies and change impacts

| Change                    | Contract                                                      | Internal impact                       | Consumers                                                              | Validation                                                              |
| ------------------------- | ------------------------------------------------------------- | ------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Add a protocol            | `ProxyProtocol`, parse/generate pair, `parseNodeUrl` dispatch | `parser.ts`/`generator.ts`/`types.ts` | `apps/web` node forms, `README`                                        | `parser.test.ts`, `generator.test.ts`                                   |
| Change a field name/shape | `*Config` interfaces                                          | `types.ts`                            | form schemas in `apps/web/src/constants/schema.ts` (must stay aligned) | `pnpm test --filter "@daeuniverse/dae-node-parser"` + web `check-types` |
| Change URL format         | parse/generate round-trip                                     | parser/generator                      | node import/QR                                                         | parser + generator tests                                                |

Propagation chain: config field change → `types.ts` + parser/generator → `constants/schema.ts` Zod schemas
and `ConfigureNodeFormModal/protocols/*` → node import/link generation UI.

## Tests

| Test                                               | Covers                                        | Command                                             |
| -------------------------------------------------- | --------------------------------------------- | --------------------------------------------------- |
| `packages/dae-node-parser/tests/parser.test.ts`    | HTTP/SS/SOCKS5/Trojan/Hysteria2/V2Ray parsing | `pnpm test --filter "@daeuniverse/dae-node-parser"` |
| `packages/dae-node-parser/tests/generator.test.ts` | hysteria2/anytls fragment encoding            | `pnpm test --filter "@daeuniverse/dae-node-parser"` |

## Caveats

- The VMess legacy parser is best-effort over a loosely specified JSON schema; unknown fields default to
  empty/zero values rather than failing.
- `parseNodeUrl` returns `null` for unrecognized schemes — callers must fall back (e.g. `ImportResourceFormModal`).
