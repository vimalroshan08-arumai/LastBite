import test from 'node:test'
import assert from 'node:assert/strict'
import { shouldLoadReservationDetails } from './reservationDetails.js'

test('reservation summary pages load authoritative details after reopening or refresh', () => {
  assert.equal(shouldLoadReservationDetails('reservation-1', null), true)
})

test('a reservation detail request is not repeated after it has loaded', () => {
  assert.equal(shouldLoadReservationDetails('reservation-1', 'reservation-1'), false)
})

test('reservation details are not requested before a reservation id is available', () => {
  assert.equal(shouldLoadReservationDetails(null, null), false)
})
