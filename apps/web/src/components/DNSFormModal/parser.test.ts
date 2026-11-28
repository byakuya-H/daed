import { generateDNSConfig, parseDNSConfig } from './parser'

it.each(['request', 'response'])('round-trips a DNS URL fallback in %s routing', (direction) => {
  const config = `routing {\n  ${direction} {\n    fallback: udp://8.8.8.8:53\n  }\n}`

  expect(generateDNSConfig(parseDNSConfig(config))).toBe(config)
})

it('preserves top-level bind and optimistic-cache fields', () => {
  const config = [
    'bind: 127.0.0.1:5353',
    'optimistic_cache: true',
    'optimistic_stale_reply_ttl: 30',
    'max_cache_size: 65536',
  ].join('\n')

  const roundTripped = generateDNSConfig(parseDNSConfig(config))

  expect(roundTripped).toContain('bind: 127.0.0.1:5353')
  expect(roundTripped).toContain('optimistic_cache: true')
  expect(roundTripped).toContain('optimistic_stale_reply_ttl: 30')
  expect(roundTripped).toContain('max_cache_size: 65536')
})
