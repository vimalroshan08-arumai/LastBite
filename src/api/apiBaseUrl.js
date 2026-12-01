export function createApiBaseUrl(configuredBaseUrl) {
  const baseUrl = String(configuredBaseUrl || '/api/v1').replace(/\/+$/, '')
  return baseUrl.endsWith('/api/v1') ? baseUrl : `${baseUrl}/api/v1`
}
