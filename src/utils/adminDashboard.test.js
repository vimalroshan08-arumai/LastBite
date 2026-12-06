import test from 'node:test'
import assert from 'node:assert/strict'
import { adminAnalyticsParams, adminDashboardState } from './adminDashboard.js'

test('admin overview distinguishes loading, error, empty, and ready states', () => {
  assert.equal(adminDashboardState({ loading: true, error: '', data: null }), 'loading')
  assert.equal(adminDashboardState({ loading: false, error: 'offline', data: null }), 'error')
  assert.equal(adminDashboardState({ loading: false, error: '', data: null }), 'empty')
  assert.equal(adminDashboardState({ loading: false, error: '', data: {} }), 'ready')
})

test('analytics filters trim search and retain date and status filters', () => {
  assert.deepEqual(adminAnalyticsParams({
    from: '2026-12-01',
    to: '2026-12-07',
    shop: '  bakery  ',
    listing: '  bread ',
    status: 'COLLECTED',
  }), {
    from: '2026-12-01',
    to: '2026-12-07',
    shop: 'bakery',
    listing: 'bread',
    status: 'COLLECTED',
  })
})
