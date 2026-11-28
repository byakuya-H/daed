import type { GlobalInput } from '~/schemas/gql/graphql'

beforeAll(() => {
  vi.stubGlobal('location', {
    protocol: 'http:',
    hostname: 'localhost',
  })
})

afterAll(() => {
  vi.unstubAllGlobals()
})

// These direct property accesses compile only if the generated GlobalInput
// type still exposes the fields — a stale codegen or removed field breaks here.
it('default config exposes the new dae global fields with aligned defaults', async () => {
  const { DEFAULT_CONFIG_WITH_LAN_INTERFACEs } = await import('./default')
  const defaults = DEFAULT_CONFIG_WITH_LAN_INTERFACEs([]) as GlobalInput

  expect(defaults.tlsFragment).toBe(false)
  expect(defaults.tlsFragmentLength).toBe('50-100')
  expect(defaults.tlsFragmentInterval).toBe('10-20')
  expect(defaults.udphopInterval).toBe('30s')
  expect(defaults.disableThp).toBe(false)
  expect(defaults.autoSniffPunt).toBe(true)
  expect(defaults.bpfConnStateMapSize).toBe(262144)
})

it('no longer sets the deprecated enableLocalTcpFastRedirect field', async () => {
  const { DEFAULT_CONFIG_WITH_LAN_INTERFACEs } = await import('./default')
  const defaults = DEFAULT_CONFIG_WITH_LAN_INTERFACEs([]) as unknown as Record<string, unknown>

  expect(defaults).not.toHaveProperty('enableLocalTcpFastRedirect')
})
