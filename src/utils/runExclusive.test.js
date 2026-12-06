import assert from 'node:assert/strict'
import test from 'node:test'
import { runExclusive } from './runExclusive.js'

test('reports pending during a successful action and clears it afterward', async () => {
  const lock = { current: false }
  const pending = []
  const result = await runExclusive(lock, (value) => pending.push(value), async () => 'saved')

  assert.equal(result, 'saved')
  assert.deepEqual(pending, [true, false])
  assert.equal(lock.current, false)
})

test('ignores duplicate submissions while the first action is pending', async () => {
  const lock = { current: false }
  const pending = []
  let resolveFirst
  const first = runExclusive(lock, (value) => pending.push(value), () => new Promise((resolve) => {
    resolveFirst = resolve
  }))

  assert.equal(await runExclusive(lock, (value) => pending.push(value), async () => 'duplicate'), undefined)
  assert.deepEqual(pending, [true])

  resolveFirst('first')
  assert.equal(await first, 'first')
  assert.deepEqual(pending, [true, false])
})

test('clears pending and releases the lock after a failed action', async () => {
  const lock = { current: false }
  const pending = []

  await assert.rejects(
    runExclusive(lock, (value) => pending.push(value), async () => {
      throw new Error('request failed')
    }),
    /request failed/,
  )

  assert.deepEqual(pending, [true, false])
  assert.equal(lock.current, false)
})
