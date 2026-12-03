// dae validates group names with `^[a-zA-Z_][-a-zA-Z0-9_/\\^*+.=@$!#%]*$`
// (common.ValidateId in dae-wing), so Clash proxy-group names such as
// "[ikuuu] PROXY" or "🇭🇰 HK 01" must be sanitized before they can become dae
// groups. Keep this in sync with sanitizeRoutingTarget() in
// dae-wing/graphql/service/subscription/clash_routing.go, which sanitizes the
// same names when it generates a RoutingA draft.
const daeNameChar = /^[-\w/\\^*+.=@$!#%]$/

/** Sanitizes one name (no subscription prefix). */
export function sanitizeDaeName(value: string) {
  let out = ''
  let lastUnderscore = false
  for (const char of value) {
    if (daeNameChar.test(char)) {
      out += char
      lastUnderscore = false
      continue
    }
    if (!lastUnderscore) {
      out += '_'
      lastUnderscore = true
    }
  }
  out = out.replace(/^_+|_+$/g, '')
  if (out === '') return 'group'
  return /^[a-z_]/i.test(out) ? out : `g_${out}`
}

/**
 * Builds the daed group name for a Clash proxy-group: subscription tag first,
 * then the (sanitized) Clash name, e.g. `ikuuu_PROXY`.
 */
export function daeGroupName(tag: string, name: string) {
  if (!tag) return sanitizeDaeName(name)
  return sanitizeDaeName(`${tag} ${name}`)
}
