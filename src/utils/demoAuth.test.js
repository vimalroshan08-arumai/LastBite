import test from 'node:test'
import assert from 'node:assert/strict'
import { isLocalDemoAuthEnabled } from './demoAuth.js'

const localConfig = {
  mode: 'local',
  enabled: 'true',
  isDev: true,
}

test('enables demo sign-in only for an explicitly enabled local development build', () => {
  assert.equal(isLocalDemoAuthEnabled({ ...localConfig, hostname: 'localhost' }), true)
  assert.equal(isLocalDemoAuthEnabled({ ...localConfig, hostname: '127.0.0.1' }), true)
})

test('hides demo sign-in in production, on deployed hosts, and when disabled', () => {
  assert.equal(isLocalDemoAuthEnabled({ ...localConfig, isDev: false, hostname: 'localhost' }), false)
  assert.equal(isLocalDemoAuthEnabled({ ...localConfig, hostname: 'lastbite.vercel.app' }), false)
  assert.equal(isLocalDemoAuthEnabled({ ...localConfig, enabled: 'false', hostname: 'localhost' }), false)
  assert.equal(isLocalDemoAuthEnabled({ ...localConfig, mode: 'preview', hostname: 'localhost' }), false)
})
