const API_BASE_URL = String(import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1').replace(/\/$/, '')

let accessToken = null
let refreshInFlight = null

export class ApiError extends Error {
  constructor(message, status, errors) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.errors = errors
  }
}

export function setAccessToken(token) {
  accessToken = token || null
}

export function clearAccessToken() {
  accessToken = null
}

async function refreshAccessToken() {
  if (!refreshInFlight) {
    refreshInFlight = fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    })
      .then(async (response) => {
        const payload = await readPayload(response)
        if (!response.ok || !payload?.success) {
          throw new ApiError(payload?.message || 'Your session has expired.', response.status, payload?.errors)
        }
        accessToken = payload.data.accessToken
        return accessToken
      })
      .finally(() => { refreshInFlight = null })
  }
  return refreshInFlight
}

export async function apiRequest(path, options = {}, retry = true) {
  const headers = new Headers(options.headers || {})
  const body = options.body
  const isFormData = body instanceof FormData
  if (body !== undefined && !isFormData && typeof body !== 'string') {
    headers.set('Content-Type', 'application/json')
  }
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`)

  let response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      credentials: 'include',
      body: body !== undefined && !isFormData && typeof body !== 'string' ? JSON.stringify(body) : body,
    })
  } catch (error) {
    throw new ApiError(error instanceof Error ? error.message : 'The API is unavailable.', 0)
  }

  const payload = await readPayload(response)
  const isAuthRoute = path.startsWith('/auth/')
  if (response.status === 401 && retry && accessToken && !isAuthRoute) {
    try {
      await refreshAccessToken()
      return apiRequest(path, options, false)
    } catch (error) {
      accessToken = null
      throw error
    }
  }
  if (!response.ok || !payload?.success) {
    throw new ApiError(payload?.message || response.statusText || 'Request failed.', response.status, payload?.errors)
  }
  return payload.data
}

async function readPayload(response) {
  if (response.status === 204) return { success: true, data: null }
  try {
    return await response.json()
  } catch {
    return { success: false, message: 'The server returned an invalid response.' }
  }
}

function queryString(params) {
  const query = new URLSearchParams()
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value))
  })
  const value = query.toString()
  return value ? `?${value}` : ''
}

export const api = {
  auth: {
    login: (body) => apiRequest('/auth/login', { method: 'POST', body }),
    registerShopper: (body) => apiRequest('/auth/register/shopper', { method: 'POST', body }),
    registerShop: (body) => apiRequest('/auth/register/shop', { method: 'POST', body }),
    refresh: () => apiRequest('/auth/refresh', { method: 'POST' }),
    session: () => apiRequest('/auth/session'),
    logout: () => apiRequest('/auth/logout', { method: 'POST' }),
    forgotPassword: (body) => apiRequest('/auth/password/forgot', { method: 'POST', body }),
    resetPassword: (body) => apiRequest('/auth/password/reset', { method: 'POST', body }),
    changePassword: (body) => apiRequest('/auth/password/change', { method: 'POST', body }),
    google: (credential) => apiRequest('/auth/oauth/google', { method: 'POST', body: { credential } }),
  },
  listings: {
    list: (params) => apiRequest(`/listings${queryString(params)}`),
    get: (id) => apiRequest(`/listings/${encodeURIComponent(id)}`),
    mine: (status) => apiRequest(`/listings/mine${queryString({ status })}`),
    create: (body) => apiRequest('/listings', { method: 'POST', body }),
    update: (id, body) => apiRequest(`/listings/${encodeURIComponent(id)}`, { method: 'PATCH', body }),
    setStatus: (id, status) => apiRequest(`/listings/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: { status } }),
    archive: (id) => apiRequest(`/listings/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    uploadUrl: (body) => apiRequest('/listings/upload-url', { method: 'POST', body }),
  },
  favorites: {
    list: () => apiRequest('/favorites'),
    add: (listingId) => apiRequest(`/favorites/${encodeURIComponent(listingId)}`, { method: 'POST' }),
    remove: (listingId) => apiRequest(`/favorites/${encodeURIComponent(listingId)}`, { method: 'DELETE' }),
  },
  reservations: {
    list: (params) => apiRequest(`/reservations${queryString(params)}`),
    shopList: (params) => apiRequest(`/reservations/shop${queryString(params)}`),
    get: (id) => apiRequest(`/reservations/${encodeURIComponent(id)}`),
    create: (body) => apiRequest('/reservations', { method: 'POST', body }),
    cancel: (id) => apiRequest(`/reservations/${encodeURIComponent(id)}/cancel`, { method: 'POST' }),
    ready: (id) => apiRequest(`/reservations/${encodeURIComponent(id)}/ready`, { method: 'POST' }),
    collect: (id, collectionCode) => apiRequest(`/reservations/${encodeURIComponent(id)}/collect`, {
      method: 'POST',
      body: { collectionCode },
    }),
    report: (id, body) => apiRequest(`/reservations/${encodeURIComponent(id)}/issues`, { method: 'POST', body }),
  },
  profiles: {
    shopper: () => apiRequest('/shoppers/me'),
    updateShopper: (body) => apiRequest('/shoppers/me', { method: 'PATCH', body }),
    shop: () => apiRequest('/shops/me'),
    updateShop: (body) => apiRequest('/shops/me', { method: 'PATCH', body }),
  },
  impact: {
    summary: () => apiRequest('/impact/summary'),
    monthly: (months = 6) => apiRequest(`/impact/monthly${queryString({ months })}`),
    recent: (limit = 10) => apiRequest(`/impact/recent${queryString({ limit })}`),
    categories: () => apiRequest('/impact/categories'),
    export: () => apiRequest('/impact/export'),
  },
  notifications: {
    list: () => apiRequest('/notifications'),
    read: (id) => apiRequest(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' }),
    readAll: () => apiRequest('/notifications/read-all', { method: 'POST' }),
  },
}

export async function uploadFile(url, file) {
  let response
  try {
    response = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': file.type },
      body: file,
    })
  } catch (error) {
    throw new ApiError(error instanceof Error ? error.message : 'Image upload failed.', 0)
  }
  if (!response.ok) throw new ApiError('Image upload failed. Try again.', response.status)
}
