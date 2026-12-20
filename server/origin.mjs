export function kontrolleraOrigin(req, publikUrl) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return true
  const origin = req.headers.origin
  if (!origin) return true
  let url
  try {
    url = new URL(origin)
  } catch {
    return false
  }
  // Den inställda publika adressen är alltid ett giltigt ursprung.
  if (publikUrl && origin === publikUrl) return true
  const host = String(req.headers.host ?? '')
  const förväntatProtokoll = String(req.headers['x-forwarded-proto'] ?? '')
    .split(',')[0]
    .trim() || (req.socket?.encrypted ? 'https' : 'http')
  if (url.protocol !== `${förväntatProtokoll}:`) return false
  if (host && url.host === host) return true
  // Bakom en omvänd proxy som byter Host (t.ex. hzflow) står den riktiga
  // värden i X-Forwarded-Host. Den litar vi bara på när anropet kommer från
  // den egna maskinen, alltså från proxyn.
  const fjärr = String(req.socket?.remoteAddress ?? '')
  const lokalProxy = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(fjärr)
  const vidarebefordrad = String(req.headers['x-forwarded-host'] ?? '').split(',')[0].trim()
  return lokalProxy && Boolean(vidarebefordrad) && url.host === vidarebefordrad
}
