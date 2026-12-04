export function isLocalDemoAuthEnabled({ mode, enabled, isDev, hostname }) {
  return isDev === true
    && mode === 'local'
    && enabled === 'true'
    && (hostname === 'localhost' || hostname === '127.0.0.1')
}
