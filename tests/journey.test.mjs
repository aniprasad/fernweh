import test from 'node:test'
import assert from 'node:assert/strict'
import { Journey } from '../src/journey.ts'

function walk(trip) {
  trip.interact()
  assert.ok(trip.guided)
  for (let i = 0; i < 60 * 30 && trip.guided; i++) trip.move(1 / 60, 0, 0, false)
  assert.ok(!trip.guided, 'the passenger reached the end of the path')
}

test('a full lap waits at both stops, opens only after stopping and can be repeated', () => {
  const trip = new Journey('round')
  for (const [from, to, origin] of [['Wengen', 'Männlichen', 0], ['Männlichen', 'Wengen', 1]]) {
    assert.equal(trip.origin, from)
    trip.advance(600)
    assert.equal(trip.doors, 1)
    assert.equal(trip.fraction, origin)
    walk(trip)
    assert.ok(Math.abs(trip.x) < 1.52)
    trip.interact()
    trip.advance(1.5)
    assert.equal(trip.fraction, origin)
    assert.ok(trip.doors > 0 && trip.doors < 1)
    trip.advance(1.9)
    assert.equal(trip.doors, 0)
    assert.ok(trip.speed > 0 && trip.speed < .1)
    trip.advance(149)
    assert.equal(trip.fraction, .5)
    assert.equal(trip.speed, 1)
    trip.advance(149)
    assert.ok(trip.speed > 0 && trip.speed < .1)
    assert.equal(trip.doors, 0)
    trip.advance(2.5)
    assert.equal(trip.fraction, 1 - origin)
    assert.equal(trip.speed, 0)
    assert.ok(trip.doors > 0 && trip.doors < 1)
    trip.advance(60)
    assert.equal(trip.origin, to)
    assert.equal(trip.doors, 1)
    walk(trip)
    assert.ok(trip.x < (to === 'Wengen' ? -12 : -26))
    assert.ok(Math.sin(trip.yaw) > .99, 'face the destination, not the cabin doors')
  }
  assert.equal(trip.laps, 1)
  walk(trip)
  trip.interact()
  assert.equal(trip.phase, 'closing')
})

test('manual walking can interrupt the guide, but cannot bypass walls or depart in the doorway', () => {
  const trip = new Journey('round')
  trip.interact()
  trip.move(.1, 0, 0, true)
  assert.equal(trip.x, -24)
  const step = (side, forward, count) => {
    for (let i = 0; i < count; i++) trip.move(.05, side, forward, false)
  }
  step(1, 0, 80)
  assert.equal(trip.guided, false)
  step(0, 1, 180)
  assert.ok(trip.x <= -11.5)
  step(-1, 0, 50)
  while (trip.x < -2 && trip.z < .56) {
    const before = trip.x
    step(0, 1, 1)
    assert.ok(trip.x > before)
  }
  assert.ok(trip.x > -2.32 && trip.x < -1.52)
  trip.interact()
  assert.equal(trip.phase, 'station')
  step(0, 1, 30)
  trip.interact()
  trip.advance(16)
  step(0, -1, 90)
  assert.equal(trip.phase, 'moving')
  assert.ok(trip.x >= -1.52)
})

test('Quick Ride is still the original one-minute middle section, not a sped-up full trip', () => {
  const trip = new Journey('quick')
  assert.equal(trip.fraction, .4)
  trip.advance(30)
  assert.equal(trip.fraction, .5)
  trip.advance(29.9)
  assert.equal(trip.phase, 'moving')
  trip.advance(.2)
  assert.equal(trip.phase, 'complete')
  assert.equal(trip.fraction, .6)
  assert.equal(trip.doors, 0)
})

test('looking through the viewfinder takes priority over automatic departure framing', () => {
  const trip = new Journey('round')
  walk(trip)
  trip.interact()
  trip.look(.42, -.08)
  const pose = [trip.yaw, trip.pitch]
  trip.advance(7)
  trip.move(.02, 0, 0, false)
  assert.deepEqual([trip.yaw, trip.pitch], pose)
})
