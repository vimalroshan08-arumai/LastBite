import test from 'node:test'
import assert from 'node:assert/strict'
import { INSTALL_DISMISSED_KEY, isAppInstalled, isIosDevice, readInstallDismissal, writeInstallDismissal } from './installState.js'

test('detects an installed standalone app on browser and iOS', () => {
  assert.equal(isAppInstalled({ standalone: true }), true)
  assert.equal(isAppInstalled({}, true), true)
  assert.equal(isAppInstalled({ standalone: false }, false), false)
})

test('detects iPhone, iPad, and touch-enabled iPadOS user agents', () => {
  assert.equal(isIosDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' }), true)
  assert.equal(isIosDevice({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)' }), true)
  assert.equal(isIosDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', platform: 'MacIntel', maxTouchPoints: 5 }), true)
  assert.equal(isIosDevice({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32' }), false)
})

test('persists and reads the install banner dismissal preference', () => {
  const values = new Map()
  const windowLike = {
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
  }

  assert.equal(readInstallDismissal(windowLike), false)
  writeInstallDismissal(windowLike)
  assert.equal(values.get(INSTALL_DISMISSED_KEY), 'true')
  assert.equal(readInstallDismissal(windowLike), true)
})
