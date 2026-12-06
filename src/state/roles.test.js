import assert from 'node:assert/strict'
import test from 'node:test'
import { frontendRole } from './roles.js'

test('normalizes API roles and already-normalized workspace roles consistently', () => {
  assert.equal(frontendRole('SHOP_OWNER'), 'shop')
  assert.equal(frontendRole('shop'), 'shop')
  assert.equal(frontendRole('SHOPPER'), 'shopper')
  assert.equal(frontendRole('shopper'), 'shopper')
  assert.equal(frontendRole('ADMIN'), 'admin')
  assert.equal(frontendRole('admin'), 'admin')
})
