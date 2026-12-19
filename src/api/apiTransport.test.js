import assert from 'node:assert/strict'
import test from 'node:test'
import { ApiError, fetchApi } from './apiTransport.js'

test('forwards cancellation and preserves caller-initiated aborts', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = (_url, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener('abort', () => {
      reject(new DOMException('Request aborted.', 'AbortError'))
    }, { once: true })
  })
  const controller = new AbortController()

  try {
    const request = fetchApi('/api/v1/assistant/chat', {
      method: 'POST',
      signal: controller.signal,
    })
    controller.abort()
    await assert.rejects(request, (error) => error.name === 'AbortError')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('converts network errors to the existing API error type', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => {
    throw new Error('offline')
  }

  try {
    await assert.rejects(
      fetchApi('/api/v1/assistant/chat', {}),
      (error) => error instanceof ApiError && error.status === 0,
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})
