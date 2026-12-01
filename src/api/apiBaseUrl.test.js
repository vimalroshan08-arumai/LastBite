import assert from 'node:assert/strict'
import test from 'node:test'
import { createApiBaseUrl } from './apiBaseUrl.js'

test('defaults to the same-origin API prefix in local development', () => {
  assert.equal(createApiBaseUrl(), '/api/v1')
})

test('accepts a Render service origin and adds the API prefix', () => {
  assert.equal(
    createApiBaseUrl('https://lastbite-api.onrender.com'),
    'https://lastbite-api.onrender.com/api/v1',
  )
})

test('does not duplicate an explicitly configured API prefix', () => {
  assert.equal(
    createApiBaseUrl('https://lastbite-api.onrender.com/api/v1/'),
    'https://lastbite-api.onrender.com/api/v1',
  )
})
