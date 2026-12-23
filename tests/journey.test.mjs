import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Frustum, Group, Matrix4, MeshStandardMaterial, PerspectiveCamera, Raycaster, Texture, Vector3 } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { streetTrees } from '../src/cityTrees.ts'
import { avenueCrossing, fareCustomer } from '../src/commuters.ts'
import { Journey } from '../src/journey.ts'
import { fjellheisen, hangerHeight, placeCar, rioLower } from '../src/lift.ts'
import { clearOfRoad, onPraiaRoad, ring } from '../src/praiaRoads.ts'
import { rioBayFleet } from '../src/rioBayBoats.ts'
import { buildCoastField } from '../src/rioBayCoast.ts'
import { parseElevation, parseTerrain } from '../src/rioLand.ts'
import { urcaLedges } from '../src/rioLandCanopy.ts'
import { rioSun } from '../src/rioLight.ts'
import { rioVisitors } from '../src/rioVisitors.ts'
import { ferryService } from '../src/riverLife.ts'
import { departureUrl, destinations, readDeparture, routes } from '../src/routes.ts'
import { printSize } from '../src/postcard.ts'
import { parseRidge } from '../src/tromsoLand.ts'
import { placeRiders, winterCast } from '../src/tromsoVisitors.ts'
import { avenueLight, avenueTraffic } from '../src/traffic.ts'
import { waterHeight } from '../src/tidalWater.ts'
import { visitorCast } from '../src/visitors.ts'
import { hikingPaths } from '../src/walkers.ts'
import { mountFittings } from '../src/wengenCabin.ts'

function walk(trip, seconds = 30) {
  trip.interact()
  assert.ok(trip.guided)
  for (let i = 0; i < 60 * seconds && trip.guided; i++) trip.move(1 / 60, 0, 0, false)
  assert.ok(!trip.guided, 'the passenger reached the end of the path')
}

test('a shared departure opens the same station clock, even below a project subpath', () => {
  const base = 'https://example.org/fernweh/?lang=en#ride'
  for (const id of destinations) {
    const line = routes[id]
    for (const evening of 'late' in line ? [false, true] : [false]) {
      const url = departureUrl(base, id, evening)
      assert.equal(url.pathname, '/fernweh/')
      assert.equal(url.searchParams.get('lang'), 'en')
      assert.equal(url.hash, '#ride')
      const choice = readDeparture(url.searchParams)
      assert.equal(choice.route, id)
      const trip = new Journey('round', choice.route, choice.evening)
      assert.equal(trip.stationSeconds, evening ? line.eveningStart : line.start)
    }
  }
})

test('switching places drops an unrelated time and an unknown route returns to First Lift', () => {
  const late = 'https://example.org/?route=tromso&time=aurora'
  assert.deepEqual(readDeparture(new URL(late).searchParams), { route: 'tromso', evening: true })
  const rio = departureUrl(late, 'rio', false)
  assert.equal(rio.search, '?route=rio')
  assert.deepEqual(readDeparture(new URLSearchParams('route=rio&time=aurora')), { route: 'rio', evening: false })
  assert.deepEqual(readDeparture(new URLSearchParams('route=unknown&time=sunset')), { route: 'wengen', evening: false })
  assert.equal(departureUrl(late, 'wengen', false).search, '')
})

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

function checkPassingView(route) {
  const rider = { car: new Group(), bogie: new Group() }
  const other = { car: new Group(), bogie: new Group() }
  const camera = new PerspectiveCamera(86, 390 / 844, .12, 36000)
  rider.car.add(camera)
  const full = new Journey('round', route)
  for (const trip of [new Journey('quick', route), full, full]) {
    if (!trip.quick) {
      walk(trip)
      trip.interact()
      trip.advance(2.4)
    }
    for (const offset of [-2, -1, 0, 1, 2]) {
      trip.advance(trip.duration / 2 + offset - trip.seconds)
      trip.move(1 / 60, 0, 0, false)
      placeCar(rider, trip, true, true)
      placeCar(other, trip, false, true)
      camera.position.set(trip.x, 1.62, trip.z)
      camera.rotation.set(trip.pitch, trip.yaw, 0, 'YXZ')
      rider.car.updateMatrixWorld()
      const centre = other.car.position.clone().add(new Vector3(0, 1.35, 0)).project(camera)
      assert.ok(Math.abs(centre.x) < .5 && Math.abs(centre.y) < .4 && Math.abs(centre.z) < 1)
      assert.ok(Math.abs(trip.x) <= 1.52 && Math.abs(trip.z) <= 2.48)
    }
    if (route === 'nyc' && (trip.quick || trip.origin === 'Manhattan')) {
      trip.advance(trip.quick ? 22 : 34)
      trip.move(1 / 60, 0, 0, false)
      assert.ok(trip.x > 1 && Math.sin(trip.yaw) < -.95, 'turn away from the bridge and look upriver')
    }
    if (!trip.quick) {
      trip.advance(trip.duration - trip.seconds + 3)
      walk(trip)
    }
  }
}

test('Wengen frames the passing car in preview and both full-journey directions', () => checkPassingView('wengen'))
test('East River frames the passing tram and opens onto the river', () => checkPassingView('nyc'))

test('the passing view stays paused and yields permanently to rider input or reduced motion', () => {
  const pose = trip => [trip.x, trip.z, trip.yaw, trip.pitch]
  for (const takeOver of [
    trip => trip.look(.3, .2),
    trip => trip.move(.05, 1, 0, false),
    trip => trip.cancelGuidedView(),
    trip => trip.move(.05, 0, 0, false, true),
  ]) {
    for (const route of ['wengen', 'nyc']) {
      const trip = new Journey('quick', route)
      const before = pose(trip)
      trip.advance(25)
      trip.move(.05, 0, 0, true)
      assert.deepEqual(pose(trip), before)
      takeOver(trip)
      const manual = pose(trip)
      trip.advance(5)
      trip.move(.05, 0, 0, false)
      assert.deepEqual(pose(trip), manual)
    }
  }
})

test('the leaves meet before the door seals and unseat before they slide open', () => {
  const trip = new Journey('round', 'nyc', true)
  walk(trip)
  trip.interact()
  trip.advance(1.4)
  assert.ok(trip.doorSlide > 0 && trip.doorSlide < 1)
  assert.equal(trip.doorPlug, 1)
  trip.advance(.74)
  assert.equal(trip.doorSlide, 0)
  assert.ok(trip.doorPlug > 0 && trip.doorPlug < 1)
  trip.advance(.5)
  assert.equal(trip.phase, 'moving')
  assert.equal(trip.doorPlug, 0)
  trip.advance(trip.duration + .55)
  assert.equal(trip.phase, 'opening')
  assert.ok(trip.doorPlug > 0 && trip.doorPlug < 1)
  assert.equal(trip.doorSlide, 0)
  trip.advance(.75)
  assert.equal(trip.doorPlug, 1)
  assert.ok(trip.doorSlide > 0 && trip.doorSlide < 1)
})

test('Wengen kickplates follow the opening leaves and leave the boarding aisle clear', async () => {
  const bytes = readFileSync(new URL('../public/wengen/cabin.glb', import.meta.url))
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  // Decode the actual fittings in Node without a browser image decoder.
  loader.register(() => ({ name: 'geometry-only', loadMaterial: async () => new MeshStandardMaterial() }))
  const { scene } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
  const car = new Group()
  const doors = [new Group(), new Group()]
  car.add(...doors)
  const swing = mountFittings({ car, doors }, scene)
  swing(0, new Journey('round'))
  car.updateMatrixWorld()
  const blocked = (x, y, z) => {
    const ray = new Raycaster(new Vector3(0, y, z), new Vector3(x, 0, 0), 0, 2.1)
    return ray.intersectObject(car).length > 0
  }
  for (const z of [-.42, .42]) assert.ok(blocked(-1, .32, z))
  doors[0].position.set(-.064, 0, -.8)
  doors[1].position.set(-.064, 0, .8)
  car.updateMatrixWorld()
  for (const z of [-.42, .42]) {
    assert.ok(blocked(1, .32, z), 'opposite doors stay shut')
    for (const y of [.15, .32, .58, .85, 1.62, 2]) assert.ok(!blocked(-1, y, z))
  }
})

test('the suspended cabins lag at departure and lead on braking without lifting the bogies off the cable', () => {
  const car = new Group()
  const bogie = new Group()
  bogie.position.y = hangerHeight
  car.add(bogie)
  for (const route of ['nyc', 'wengen']) {
    const trip = new Journey('round', route)
    function check(direction) {
      for (const passenger of [true, false]) {
        placeCar({ car, bogie }, trip, passenger, true)
        const tilt = car.rotation.x * (passenger ? 1 : -1)
        assert.ok(tilt * direction > 0 && Math.abs(tilt) < Math.PI / 90)
        const pivot = bogie.getWorldPosition(new Vector3())
        placeCar({ car, bogie }, trip, passenger, false)
        assert.equal(Math.abs(car.rotation.x), 0)
        assert.ok(pivot.distanceTo(bogie.getWorldPosition(new Vector3())) < 1e-8)
      }
    }
    for (const direction of [1, -1]) {
      walk(trip)
      trip.interact()
      trip.advance(5.4)
      check(direction)
      trip.advance(trip.duration - 6)
      check(-direction)
      trip.advance(6)
      placeCar({ car, bogie }, trip, true, true)
      assert.equal(car.rotation.x, 0)
      walk(trip)
    }
  }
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

test('the sunset follows the passenger across Urca and keeps changing while both cars wait', () => {
  const trip = new Journey('round','rio',true)
  const start = trip.stationSeconds
  const departure = rioSun(trip)
  assert.equal(start,17*3600+20*60)
  assert.ok(departure.up > 0 && !departure.lights)
  walk(trip)
  trip.advance(15)
  trip.interact()
  trip.advance(125)
  walk(trip,80)
  trip.advance(67)
  const terrace = rioSun(trip)
  trip.interact()
  assert.equal(trip.upperLine,true)
  assert.deepEqual(rioSun(trip),terrace,'switching cabin frames must not reset the light')
  for (let i=0; i<1600 && trip.guided; i++) trip.move(.05,0,0,false)
  trip.advance(68)
  trip.interact()
  trip.advance(125)
  walk(trip,45)
  trip.advance(34)
  const summit = rioSun(trip)
  assert.equal(trip.photoPlace,'Pão de Açúcar · Mirante')
  assert.ok(summit.up > 0 && summit.up < terrace.up && terrace.up < departure.up)
  assert.ok(summit.lights > terrace.lights && summit.lights < 1)
  trip.move(95,0,0,true)
  assert.deepEqual(rioSun(trip),summit)
  trip.advance(190)
  const late = rioSun(trip)
  assert.equal(trip.stationSeconds,start+624)
  assert.ok(late.up < 0 && !late.direct && late.lights > summit.lights)
  assert.equal(trip.doors,1)
  walk(trip,45)
  trip.interact()
  trip.advance(62.4)
  assert.equal(trip.fraction,.5)
  assert.equal(trip.photoPlace,'Pão de Açúcar → Morro da Urca')
  assert.ok(rioSun(trip).night > late.night)
})

test('the upper sunset excerpt shares the full ride clock without changing daylight or other places', () => {
  const preview = new Journey('quick','rio',true)
  const full = new Journey('round','rio',true)
  const day = new Journey('round','rio')
  const afternoon = rioSun(day)
  full.advance(preview.stationSeconds-full.stationSeconds)
  assert.ok(full.clock>4*60 && full.clock<6*60)
  for (const t of [0,15,15]) {
    preview.advance(t)
    full.advance(t)
    assert.equal(preview.stationSeconds,full.stationSeconds)
    assert.deepEqual(rioSun(preview),rioSun(full))
  }
  assert.equal(preview.phase,'complete')
  day.advance(1200)
  assert.deepEqual(rioSun(day),afternoon)
  assert.equal(day.stationSeconds,16*3600+54*60)
  assert.equal(new Journey('round','nyc',true).sunset,false)
  assert.equal(new Journey('quick','wengen',true).sunset,false)
})

test('the Rio preview still starts on the upper midspan and passes over the saddle in 30 seconds', () => {
  const passenger = { car: new Group(), bogie: new Group() }
  const other = { car: new Group(), bogie: new Group() }
  const trip = new Journey('quick', 'rio', true)
  assert.equal(trip.photoPlace, 'Morro da Urca → Pão de Açúcar')
  assert.equal(trip.blueHour, false)
  assert.equal(trip.action, '')
  trip.interact()
  assert.equal(trip.phase, 'moving')
  assert.equal(trip.doors, 0)
  const start = trip.stationSeconds
  placeCar(passenger, trip, true, false)
  const first = passenger.car.position.clone()
  trip.advance(15)
  assert.equal(trip.fraction, trip.oppositeFraction)
  placeCar(passenger, trip, true, false)
  placeCar(other, trip, false, false)
  assert.equal(passenger.car.position.y, other.car.position.y)
  assert.ok(passenger.car.position.distanceTo(other.car.position) > 4)
  trip.advance(14.95)
  assert.equal(trip.phase, 'moving')
  assert.ok(trip.fraction < 1)
  placeCar(passenger, trip, true, false)
  assert.ok(passenger.car.position.y > first.y && passenger.car.position.x > first.x)
  trip.advance(.05)
  assert.equal(trip.phase, 'complete')
  assert.equal(trip.stationSeconds, start + 30)
})

function rioPose(trip) {
  const cabin = { car: new Group(), bogie: new Group() }
  placeCar(cabin, trip, true, false)
  return {
    position: cabin.car.localToWorld(new Vector3(trip.x, trip.floorOffset, trip.z)),
    bearing: trip.yaw + cabin.car.rotation.y,
  }
}

test('Rio waits at both Urca berths and counts a lap only after leaving the last cabin', () => {
  const trip = new Journey('round', 'rio')
  const start = trip.stationSeconds
  assert.equal(trip.photoPlace, 'Praia Vermelha')
  walk(trip)
  for (const [to, endpoint] of [['Morro da Urca',1],['Pão de Açúcar',1],['Morro da Urca',0],['Praia Vermelha',0]]) {
    assert.equal(trip.action, `Ride to ${to}`)
    const from = trip.origin
    trip.interact()
    trip.advance(62.4)
    assert.equal(trip.photoPlace, `${from} → ${to}`)
    assert.equal(trip.fraction, .5)
    assert.equal(trip.oppositeFraction, .5)
    assert.equal(trip.doors, 0)
    trip.advance(61)
    assert.equal(trip.phase, 'opening')
    assert.equal(trip.photoPlace, to)
    trip.advance(16.6)
    assert.equal(trip.fraction, endpoint)
    assert.equal(trip.origin, to)
    assert.equal(trip.laps, 0)
    walk(trip, 80)
    if (to === 'Morro da Urca') {
      assert.equal(trip.photoPlace,'Morro da Urca · Mirante')
      const before = rioPose(trip)
      assert.equal(before.position.y,220)
      const distance = trip.distanceWalked
      trip.interact()
      const after = rioPose(trip)
      assert.ok(before.position.distanceTo(after.position) < 1e-7, 'no jump at the change of cabin')
      assert.ok(Math.abs(after.bearing-before.bearing) < 1e-7)
      trip.move(.1,0,0,true)
      assert.equal(trip.distanceWalked,distance)
      trip.interact()
      assert.equal(trip.action, endpoint ? 'Walk to upper cabin' : 'Walk to lower cabin')
      walk(trip,80)
      assert.equal(rioPose(trip).position.y, endpoint ? 216 : 220)
    } else if (to === 'Pão de Açúcar') {
      assert.equal(trip.photoPlace, 'Pão de Açúcar · Mirante')
      assert.equal(rioPose(trip).position.y,396)
      walk(trip,45)
    }
  }
  assert.equal(trip.stationSeconds, start + 560)
  assert.equal(trip.laps, 1)
  walk(trip)
  assert.equal(trip.action, 'Ride to Morro da Urca')
})

test('a visitor can walk the transfer manually, including both inclined approaches, without crossing the rails', () => {
  const trip = new Journey('round', 'rio')
  walk(trip)
  trip.interact()
  trip.advance(125)
  walk(trip,80)
  function approach(x,z) {
    const { position, bearing } = rioPose(trip)
    const angle = Math.atan2(position.x-x,position.z-z)
    trip.look(bearing-angle,0)
    for (let i=0; i<1800; i++) {
      trip.move(.05,0,1,false)
      const next = rioPose(trip)
      assert.ok(Math.abs(Math.sin(next.bearing-angle)) < 1e-6)
      if (Math.hypot(next.position.x-x,next.position.z-z) < .15) return
    }
    assert.fail(`Could not walk to ${x}, ${z}`)
  }
  // Walk inland from the middle of the overlook, straight at the back rail.
  approach(-418.85,181.22)
  const middle = rioPose(trip).position
  for (let i=0; i<80; i++) trip.move(.05,0,1,false)
  const rail = rioPose(trip).position
  assert.ok(rail.distanceTo(middle) < 3.3)
  for (let i=0; i<50; i++) trip.move(.05,0,1,false)
  assert.ok(rioPose(trip).position.distanceTo(rail) < .05)
  approach(-418.85,181.22)
  approach(-347.7,153.41)
  approach(-354.73,124.25)
  assert.equal(trip.action, 'Ride to Pão de Açúcar')
  trip.interact()
  trip.advance(125)
  walk(trip,50)
  trip.yaw = -Math.PI/2
  for (let i=0; i<150; i++) trip.move(.05,0,1,false)
  assert.ok(trip.z < -17 && trip.x <= -36, 'cannot cross the rail beside the summit ramp')
  walk(trip,45)
  assert.equal(trip.action, 'Ride to Morro da Urca')
})

test('turning back at Urca without riding the upper line does not complete Rio', () => {
  const trip = new Journey('round','rio')
  walk(trip)
  trip.interact()
  trip.advance(125)
  trip.interact()
  for (let i=0; i<120 && trip.x > -3; i++) trip.move(.05,0,0,false)
  assert.ok(trip.x < -2.32)
  trip.yaw = -Math.PI/2
  for (let i=0;i<55;i++) trip.move(.05,0,1,false)
  assert.equal(trip.action,'Ride to Praia Vermelha')
  trip.interact()
  trip.advance(125)
  walk(trip)
  assert.equal(trip.laps,0)
})

test('full Rio guided views yield to a camera or reduced motion and cannot restart during the crossing', () => {
  for (const reduced of [true,false]) {
    const trip = new Journey('round','rio')
    walk(trip)
    trip.interact()
    trip.advance(11)
    trip.move(.03,0,0,false,reduced)
    if (!reduced) trip.cancelGuidedView()
    const pose = [trip.x,trip.z,trip.yaw,trip.pitch]
    trip.advance(51)
    trip.move(.03,0,0,false)
    assert.deepEqual([trip.x,trip.z,trip.yaw,trip.pitch],pose)
  }
})

test('the Rio turn holds when paused and yields to free look, walking, the camera or reduced motion', () => {
  const pose = trip => [trip.x, trip.z, trip.yaw, trip.pitch]
  const tour = new Journey('quick', 'rio')
  const front = pose(tour)
  tour.advance(15)
  tour.move(.04, 0, 0, true)
  assert.deepEqual(pose(tour), front)
  tour.move(.04, 0, 0, false)
  assert.ok(Math.sin(tour.yaw) < -.9, 'look toward the descending car at midspan')
  tour.advance(13)
  tour.move(.04, 0, 0, false)
  assert.ok(Math.cos(tour.yaw) > .7, 'finish looking back at Rio')
  for (const takeOver of [
    trip => trip.look(.27, -.14),
    trip => trip.move(.04, 1, 0, false),
    trip => trip.cancelGuidedView(),
    trip => trip.move(.04, 0, 0, false, true),
  ]) {
    const trip = new Journey('quick', 'rio')
    takeOver(trip)
    const manual = pose(trip)
    trip.advance(22)
    trip.move(.04, 0, 0, false)
    assert.deepEqual(pose(trip), manual)
  }
})

test('both Fjellheisen cabins clear the winter slope along the full span', () => {
  const bytes = readFileSync(new URL('../public/tromso/land/ridge.bin',import.meta.url))
  const { height } = parseRidge(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
  const cabin = { car: new Group(), bogie: new Group() }
  const trip = new Journey('round','tromso')
  const point = new Vector3()
  walk(trip)
  trip.interact()
  trip.advance(2.4)
  for (let i = 0; i <= 480; i++) {
    for (const passenger of [true,false]) {
      placeCar(cabin,trip,passenger,true)
      cabin.car.updateMatrixWorld()
      for (const x of [-1.9,0,1.9]) {
        for (const z of [-3,0,3]) {
          point.set(x,-.25,z).applyMatrix4(cabin.car.matrixWorld)
          assert.ok(point.y > height(point.x,point.z), `cabin meets slope at ${trip.seconds} s`)
        }
      }
    }
    trip.advance(.5)
  }
})

test('Fjellheisen docks at both walkable floors and the full terrace leads back through the narrow aisle', () => {
  const trip = new Journey('round','tromso',true)
  const cabin = { car: new Group(), bogie: new Group() }
  function dockedAt(berth) {
    placeCar(cabin,trip,true,false)
    assert.ok(cabin.car.position.distanceTo(berth) < .001)
    assert.equal(trip.doors,1)
  }
  dockedAt(fjellheisen.bottom)
  walk(trip)
  trip.interact()
  trip.advance(2.4 + 240 + 2.4 + .01)
  dockedAt(fjellheisen.top)
  assert.equal(trip.action,'Walk to terrace')
  walk(trip)
  assert.equal(trip.photoPlace,'Storsteinen · Tromsø')
  assert.ok(trip.z < -7 && Math.cos(trip.yaw) > .9)
  trip.yaw = 0
  for (let i=0; i<180; i++) trip.move(.05,-1,1,false)
  assert.equal(trip.x,-24.5)
  assert.equal(trip.z,-7.55)
  for (let i=0; i<180; i++) trip.move(.05,1,0,false)
  assert.ok(trip.x <= -11.5 && trip.x > -12, 'slide along the rail but not into the station wall')
  trip.advance(300)
  assert.equal(trip.action,'Walk to cabin')
  walk(trip)
  assert.equal(trip.action,'Ride to Tromsdalen')
  trip.interact()
  trip.advance(245)
  dockedAt(fjellheisen.bottom)
  walk(trip)
  assert.equal(trip.laps,1)
  assert.equal(trip.photoPlace,'Tromsdalen')
})

test('the polar pass and photo clock line up in both modes and the guide yields to manual control', () => {
  for (const aurora of [true,false]) {
    const quick = new Journey('quick','tromso',aurora)
    const full = new Journey('round','tromso',aurora)
    walk(full)
    full.interact()
    full.advance(122.4)
    quick.advance(30)
    assert.equal(quick.fraction,full.fraction)
    assert.equal(quick.fraction,quick.oppositeFraction)
    assert.equal(quick.stationSeconds+2.4,full.stationSeconds)
    const before = quick.yaw
    quick.move(.05,0,0,true)
    assert.equal(quick.yaw,before)
    quick.move(.05,0,0,false)
    assert.ok(Math.sin(quick.yaw) < -.95)
    quick.look(.25,.06)
    const manual = quick.yaw
    quick.advance(18)
    quick.move(.05,0,0,false)
    assert.equal(quick.yaw,manual)
    full.move(.05,0,0,false,true)
    const still = full.yaw
    full.advance(10)
    full.move(.05,0,0,false)
    assert.equal(full.yaw,still)
  }
})

test('the opposite Fjellheisen photographer takes a picture as the cars pass and keeps the pose on pause', async () => {
  const { place } = await castFor('wengen',winterCast)
  const riders = placeRiders(place)
  const hand = riders.group.children[0].getObjectByName('m_Bip01_R_Hand')
  const camera = hand.children.find(o => o.isGroup)
  function lens(seconds, x = -7) {
    riders.update(seconds,new Vector3(x,1.62,0))
    return camera.getWorldPosition(new Vector3())
  }
  const approaching = lens(-6), taking = lens(0)
  assert.ok(approaching.y < 1 && taking.y > 1.45)
  assert.ok(lens(0,-6).distanceTo(taking) < 1e-6)
  assert.ok(lens(9).y < 1)
  assert.ok(lens(-6).distanceTo(approaching) < 1e-6)
})

test('both lanes around the square exclude trees in the local garden and the Rio forest', () => {
  const up = new Vector3(0,1,0)
  for (let i=0;i<120;i++) {
    const p = ring.getPointAt(i/120)
    const right = ring.getTangentAt(i/120).cross(up)
    for (const side of [-1,1]) {
      const lane = p.clone().addScaledVector(right,side*3.9)
      assert.ok(!clearOfRoad(lane.x,lane.z,6))
      lane.applyAxisAngle(up,rioLower.heading).add(rioLower.bottom)
      assert.ok(onPraiaRoad(lane.x,lane.z))
    }
  }
  const lawn = new Vector3(-65,0,99).applyAxisAngle(up,rioLower.heading).add(rioLower.bottom)
  assert.ok(!onPraiaRoad(lawn.x,lawn.z))
})

function rioData(file) {
  const bytes = readFileSync(new URL(`../public/rio/${file}`,import.meta.url))
  return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)
}

test('Urca plantings stay below both moving cars and cast contact shade on the bank', () => {
  const geometry = parseTerrain(rioData('land/terrain.bin'))
  const { crowns, roots, grid } = urcaLedges(geometry)
  const sites = crowns.getAttribute('iPos')
  const sizes = crowns.getAttribute('iScaleTilt')
  const { width, height, data } = roots.image
  const car = new Vector3()
  const plant = new Vector3()
  for (const lane of [-5.4, 5.4]) {
    let planted = false
    for (let step = 0; step < 340; step++) {
      rioLower.sample(car, 1 - step / 1000, lane)
      for (let i = 0; i < sites.count; i++) {
        plant.fromBufferAttribute(sites, i)
        const radius = sizes.getX(i)
        // Enclose the full tilted, swaying crown and the cabin corners.
        const reach = 4 + 2 * radius
        if ((plant.x-car.x)**2 + (plant.z-car.z)**2 > reach**2) continue
        assert.ok(plant.y + 2.3 * radius < car.y - 1, 'clear the underside, not just the cable')
        planted = true
      }
    }
    assert.ok(planted, 'plant both sides of the approach')
  }
  for (let i = 0; i < sites.count; i++) {
    const x = Math.floor(width * (sites.getX(i) - grid.x) / grid.z)
    const z = Math.floor(height * (sites.getZ(i) - grid.y) / grid.z)
    assert.ok(data[z * width + x] > 0, 'contact follows the planted site')
  }
  geometry.dispose()
  crowns.dispose()
  roots.dispose()
})

test('a boat crosses the Praia view and the coasting ship and wakes stay off mapped land', () => {
  const elevation = parseElevation(rioData('land/elev.bin'))
  const coast = buildCoastField(elevation,new Vector3(-.86,.5,-.26).normalize())
  const fleet = rioBayFleet(coast,{value:0})
  let launch = false, ship = false
  for (let t=0;t<=800;t+=2) {
    fleet.update(t)
    for (const [i,{x,y:z}] of fleet.wakePosDir.entries()) {
      const params = fleet.wakeParams[i]
      if (!params.z) continue
      const large = params.x>2
      assert.ok(elevation(x,z)<0 && coast.shoreDistance(x,z)>(large?120:22))
      if (x < -180 && z>435 && z<650 && t<90) launch = true
      if (large && z>1900) ship = true
    }
  }
  assert.ok(launch && ship)
  coast.texture.dispose()
})

test('the terrace photographer raises a camera to eye level and the same clock restores the pose', async () => {
  const models = await new GLTFLoader().parseAsync(rioData('visitors.glb'),'')
  const people = rioVisitors(models,new Texture())([['stripes','picture',-6,0,40,-1.27,0]])
  function pose(t) {
    people.update(t,new Vector3(-4,1.62,39))
    const hand = people.group.getObjectByName('m_Bip01_R_Hand')
    const prop = hand.children.find(o=>o.isGroup)
    return prop.getWorldPosition(new Vector3())
  }
  const lowered = pose(0), raised = pose(2.7)
  assert.ok(lowered.y < 1 && raised.y > 1.48 && raised.y < 1.75)
  assert.ok(pose(14).y < 1)
  assert.ok(pose(2.7).distanceTo(raised) < 1e-6)
})

async function castFor(folder, names) {
  const bytes = readFileSync(new URL(`../public/${folder}/visitors.glb`,import.meta.url))
  const models = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')
  return visitorCast(models,new Texture(),names)
}

test('the commuter reaches the fare display twice, without moving the other copy of that model', async () => {
  const { place, animations } = await castFor('new-york',{tweed:'m004'})
  let page
  const group = place([fareCustomer(animations, value=>{ page=value }),['tweed','wait',0,0,0,0,0,.973]])
  function fingertip(t) {
    group.update(t,new Vector3(-14,1.62,-2))
    const [customer,other] = group.group.children
    const finger = rig => rig.getObjectByName('m_Bip01_L_Finger12').getWorldPosition(new Vector3())
    assert.ok(finger(other).y<.95)
    return finger(customer)
  }
  assert.ok(fingertip(0).y<.95)
  assert.equal(page,'fares')
  const first = fingertip(2.93)
  assert.equal(page,'single')
  assert.ok(fingertip(3.6).z > -4.61)
  assert.equal(page,'single')
  const second = fingertip(4.4)
  assert.equal(page,'reader')
  for (const p of [first,second]) {
    assert.ok(Math.abs(p.x+11.85)<.22 && p.y>1 && p.y<1.53)
    assert.ok(p.z > -4.72 && p.z < -4.67,'the last joint stops just short of the glass')
  }
  assert.ok(first.y-second.y>.07)
  assert.ok(fingertip(6).y<.95)
  assert.equal(page,'reader')
  assert.ok(fingertip(2.93).distanceTo(first)<1e-6)
  assert.equal(page,'single')
})

test('on the Wengen trail the pack follows an upright hiker and a frozen clock fixes the pose', async () => {
  const { place } = await castFor('wengen',{vest:'m009'})
  const [walk] = hikingPaths().low
  const people = place([{person:'vest',walk,pack:0x384556}])
  const rig = people.group.children[0]
  const at = name => rig.getObjectByName(name).getWorldPosition(new Vector3())
  function sample(t) {
    const step = walk(t)
    people.update(t,step.position)
    const torso = at('m_Bip01_Neck').sub(at('m_Bip01_Spine')).normalize()
    const forward = new Vector3(Math.sin(step.yaw),0,Math.cos(step.yaw))
    assert.ok(torso.dot(forward)>-.09,'the walker does not pitch back into the hill')
    const foot = at('m_Bip01_L_Foot')
    const height = step.position.y + step.gradeX*(foot.x-step.position.x) + step.gradeZ*(foot.z-step.position.z)
    assert.ok(foot.y-height>.06 && foot.y-height<.38)
    const pack = rig.getObjectByName('Daypack')
    return new Vector3(0,122,-22).applyMatrix4(pack.matrixWorld)
  }
  const start = sample(73)
  assert.ok(start.distanceTo(sample(73))<1e-7)
  assert.ok(start.distanceTo(sample(75))>1)
  assert.ok(start.distanceTo(sample(73))<1e-7)
})

test('the passing cabin carries the rendered skin even when the passenger pose is frozen', async () => {
  const { place } = await castFor('wengen',{shell:'m022'})
  const people = place([['shell','talk',1.12,.01,-.49,.26,12.03]])
  const cabin = new Group()
  cabin.add(people.group)
  const { skeleton } = people.group.getObjectByProperty('isSkinnedMesh',true)
  const neck = skeleton.bones.findIndex(b=>b.name.endsWith('_Neck'))
  skeleton.computeBoneTexture()
  for (const x of [12,9,12]) {
    cabin.position.set(x,1700+x*.63,40)
    people.update(3,new Vector3(0,1706,40))
    const skin = new Matrix4().fromArray(skeleton.boneMatrices,16*neck)
    skin.multiply(skeleton.boneInverses[neck].clone().invert())
    const position = new Vector3().setFromMatrixPosition(skin)
    assert.ok(position.distanceTo(skeleton.bones[neck].getWorldPosition(new Vector3()))<.001)
  }
})

test('on steep ground the uphill lean does not rotate a planted shoe through the trail', async () => {
  const { place } = await castFor('wengen',{vest:'m009',fleece:'f012'})
  for (const [i,walk] of hikingPaths().low.entries()) {
    const rig = place([{person:i ? 'fleece' : 'vest',walk,pack:0x284d4f}])
    const joint = name => rig.group.getObjectByName(`${i?'f':'m'}_Bip01_${name}`).getWorldPosition(new Vector3())
    let uphill = 0
    for (let t=0;t<100;t+=.1) {
      const step = walk(t)
      if (Math.abs(step.incline)<.16 || step.speed<1) continue
      const p = step.position
      rig.update(t,p)
      const height = v => v.y-p.y-step.gradeX*(v.x-p.x)-step.gradeZ*(v.z-p.z)
      for (const side of ['L','R']) assert.ok(height(joint(`${side}_Toe0`))>-.012)
      if (step.incline>0) {
        uphill++
        const torso = joint('Neck').sub(joint('Spine')).normalize()
        assert.ok(torso.dot(new Vector3(Math.sin(step.yaw),0,Math.cos(step.yaw)))>0)
      }
    }
    assert.ok(uphill>10)
  }
})

test('the bay measures clearance from land and moves a near-shore course into open water', () => {
  const sun = new Vector3(-.86,.5,-.26).normalize()
  const coast = buildCoastField((x, z) => Math.hypot(x,z) < 300 ? 24 : 0, sun)
  assert.equal(coast.shoreDistance(100, 0), 0)
  const moved = coast.nudgeOffshore(320, 0, 115)
  assert.ok(moved && Math.hypot(...moved) > 400)
  assert.ok(coast.shoreDistance(...moved) >= 115)
  assert.deepEqual(coast.nudgeOffshore(-800, 100, 115), [-800, 100])
  coast.texture.dispose()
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

test('photo locations follow boarding, both legs and the lookout on the station clock', () => {
  const trip = new Journey('round')
  assert.equal(trip.photoPlace, 'Wengen')
  walk(trip)
  trip.interact()
  trip.advance(2)
  assert.equal(trip.photoPlace, 'Wengen')
  trip.advance(1)
  assert.equal(trip.photoPlace, 'Wengen → Männlichen')
  trip.advance(300)
  assert.equal(trip.photoPlace, 'Männlichen')
  trip.advance(2)
  walk(trip)
  assert.equal(trip.photoPlace, 'Männlichen lookout')
  assert.equal(trip.stationSeconds, 8 * 3600 + 20 * 60 + 5)
  walk(trip)
  assert.equal(trip.photoPlace, 'Männlichen')
  trip.interact()
  trip.advance(100)
  assert.equal(trip.photoPlace, 'Männlichen → Wengen')
  assert.equal(new Journey('quick').photoPlace, 'Wengen → Männlichen')
})

test('the optional telescope is reached on foot and never blocks the return trip', () => {
  const trip = new Journey('round')
  trip.walkToTelescope()
  assert.equal(trip.guided, false)
  walk(trip)
  trip.interact()
  trip.advance(310)
  trip.walkToTelescope()
  assert.equal(trip.guided, false)
  walk(trip)
  trip.walkToTelescope()
  assert.equal(trip.guided, true)
  trip.move(.1, 0, 1, false)
  assert.equal(trip.guided, false)
  assert.equal(trip.usingTelescope, false)
  trip.walkToTelescope()
  trip.look(-.1, .03)
  for (let i = 0; i < 90 && trip.guided; i++) trip.move(.05, 0, 0, false, true)
  assert.equal(trip.usingTelescope, true)
  assert.ok(trip.x < -35 && trip.z < -4)
  trip.interact()
  assert.equal(trip.usingTelescope, false)
  walk(trip)
  assert.equal(trip.action, 'Ride to Wengen')
})

test('print rendering fills a UHD frame without stretching portrait or ultrawide compositions', () => {
  assert.deepEqual(printSize(1280, 720), { width: 3840, height: 2160 })
  assert.deepEqual(printSize(720, 1280), { width: 2160, height: 3840 })
  for (const [w, h] of [[1280, 800], [393, 852], [911, 911], [901, 912], [3440, 1440]]) {
    const { width, height } = printSize(w, h)
    assert.ok(Math.max(width, height) <= 3840 && width * height <= 3840 * 2160)
    assert.ok(Math.abs(width - w / h * height) < 1.5)
  }
})

test('East River docks at the island terrace, returns to the plaza and meets the other tram halfway', () => {
  const trip = new Journey('round', 'nyc')
  assert.equal(trip.photoPlace, 'Manhattan')
  for (const [name,action] of [['Roosevelt Island','Walk to terrace'], ['Manhattan','Walk to plaza']]) {
    walk(trip, 85)
    assert.equal(trip.action, `Ride to ${name}`)
    trip.interact()
    trip.advance(92.4)
    assert.ok(Math.abs(trip.fraction - .5) < 1e-8)
    trip.advance(89)
    assert.equal(trip.phase, 'moving')
    trip.advance(4)
    assert.equal(trip.origin, name)
    assert.equal(trip.action, action)
    walk(trip)
    assert.ok(trip.x >= -21 && trip.x < -12)
    trip.walkToTelescope()
    assert.equal(trip.guided, false)
    if (name === 'Roosevelt Island') {
      assert.equal(trip.photoPlace, 'Roosevelt Island terrace')
      assert.ok(Math.cos(trip.yaw) > .75, 'look back at Manhattan')
      trip.walkToRiver()
      for (let i = 0; i < 66 && trip.guided; i++) trip.move(1,0,0,false)
      assert.equal(trip.photoPlace, 'East River promenade')
      assert.equal(trip.canVisitRiver, false)
      assert.ok(trip.z < -100)
      trip.yaw = 0
      trip.move(4,1,0,false)
      trip.move(8,0,-1,false)
      assert.ok(trip.z < -96, 'the outer corners have a rail, not a shortcut')
    }
  }
  assert.equal(trip.laps, 1)
})

test('the New York quick crossing puts the passing tram over the river after 30 seconds', () => {
  const trip = new Journey('quick','nyc')
  assert.equal(trip.photoPlace, 'Manhattan → Roosevelt Island')
  assert.equal(trip.fraction, .5)
  trip.advance(30)
  assert.equal(trip.fraction, trip.oppositeFraction)
  assert.ok(trip.fraction * 957 > 576 && trip.fraction * 957 < 860)
  trip.advance(30)
  assert.equal(trip.phase, 'complete')
  assert.ok(Math.abs(trip.fraction - 5/6) < 1e-8)
  assert.ok(Math.abs(trip.oppositeFraction - .5) < 1e-8)
})

test('blue hour changes the New York station and photo clock without retiming the ride', () => {
  const day = new Journey('round', 'nyc')
  const dusk = new Journey('round', 'nyc', true)
  assert.equal(day.stationSeconds, 17 * 3600 + 40 * 60)
  assert.equal(dusk.stationSeconds, 20 * 3600 + 42 * 60)
  for (const trip of [day, dusk]) {
    walk(trip)
    trip.interact()
    trip.advance(92.4)
    assert.equal(trip.fraction, .5)
    trip.advance(92.4)
    assert.equal(trip.origin, 'Roosevelt Island')
    assert.equal(trip.photoPlace, 'Roosevelt Island')
  }
  assert.equal(dusk.clock, day.clock)
  assert.equal(dusk.stationSeconds - day.stationSeconds, 182 * 60)
  const quick = new Journey('quick', 'nyc', true)
  quick.advance(30)
  assert.equal(quick.stationSeconds, 20 * 3600 + 42 * 60 + 30)
  assert.equal(quick.fraction, quick.oppositeFraction)
  const swiss = new Journey('round', 'wengen', true)
  assert.equal(swiss.blueHour, false)
  assert.equal(swiss.stationSeconds, new Journey('round').stationSeconds)
})

test('manual island exploration respects the pier entrance, rails and guided return', () => {
  const trip = new Journey('round', 'nyc')
  trip.walkToRiver()
  assert.equal(trip.guided, false)
  walk(trip)
  trip.interact()
  trip.advance(185)
  walk(trip)
  trip.yaw = 0
  const move = (right, forward, seconds) => {
    for (let i = 0; i < seconds * 20; i++) trip.move(.05, right, forward, false)
  }
  move(1, 0, 2)
  move(0, 1, 4)
  assert.equal(trip.photoPlace, 'Roosevelt Island terrace', 'the rail blocks the edge beside the opening')
  move(-1, 0, 2)
  move(0, 1, 8)
  assert.equal(trip.photoPlace, 'East River promenade')
  move(-1, 0, 3)
  assert.ok(trip.x > -21)
  trip.walkToRiver()
  move(0, -1, 1)
  assert.equal(trip.guided, false)
  walk(trip, 40)
  assert.equal(trip.action, 'Ride to Manhattan')
})

function cityData(file) {
  const data = readFileSync(new URL(`../public/new-york/${file}`, import.meta.url))
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
}

test('island groves leave headroom along the actual pier walk and reflect only their silhouettes', () => {
  const maps = { roads:new Texture(), shade:new Texture(), sprigs:new Texture(), crowns:new Texture() }
  const trees = streetTrees(cityData('trees.bin'),maps,{value:0},{blueHour:{value:false},lampMap:{value:new Texture()}})
  const reflection = trees.getObjectByName('city-trees-reflection')
  assert.ok(reflection.layers.isEnabled(1) && !reflection.layers.isEnabled(0))
  const centre = new Vector3()
  let besideWalk = 0
  for (const tree of trees.children) {
    const { aPosScale } = tree.geometry.attributes
    if (!aPosScale) continue
    assert.ok(!tree.layers.isEnabled(1))
    for (let i=0;i<aPosScale.count;i++) {
      centre.fromBufferAttribute(aPosScale,i)
      const radius = aPosScale.getW(i)
      assert.ok(tree.geometry.boundingSphere.containsPoint(centre))
      if (centre.z<846 || centre.z>952 || Math.abs(centre.x+24.4)>12) continue
      besideWalk++
      assert.ok(centre.y-radius>10 || centre.y+radius<7 || Math.abs(centre.x+24.4)-radius>2)
    }
  }
  assert.ok(besideWalk>0)
})

function cityFleet(blueHour) {
  return avenueTraffic(cityData('lanes.bin'), undefined, blueHour)
}

function streetScene() {
  const fleet = cityFleet()
  return (t, eye, frustum) => {
    fleet.update(t, eye, frustum)
    const result = []
    const matrix = new Matrix4()
    for (const mesh of fleet.group.children) {
      if (!mesh.visible || mesh.material.transparent) continue
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix)
        assert.ok(matrix.elements.every(Number.isFinite))
        result.push(new Vector3().setFromMatrixPosition(matrix).toArray())
      }
    }
    return result
  }
}

test('traffic keeps its place when the passenger turns away and back with the clock paused', () => {
  const vehicles = streetScene()
  const camera = new PerspectiveCamera(55, 16/9, .1, 350)
  camera.position.set(-5, 34, 65)
  function snapshot(t, z) {
    camera.lookAt(-5, 20, z)
    camera.updateMatrixWorld()
    const projection = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    return vehicles(t, camera.position, new Frustum().setFromProjectionMatrix(projection))
  }
  const avenue = snapshot(42, 23)
  assert.ok(avenue.some(([x, y, z]) => Math.abs(x)<30 && Math.abs(y-20)<.25 && Math.abs(z-23)<6))
  assert.notDeepEqual(snapshot(42, 252), avenue)
  assert.notDeepEqual(snapshot(43, 23), avenue)
  assert.deepEqual(snapshot(42, 23), avenue)
})

test('the front of each Second Avenue lane waits behind the crosswalk and starts on green', () => {
  const vehicles = streetScene()
  const atLight = t => vehicles(t, new Vector3(23,23,24))
    .filter(([x, , z]) => Math.abs(z-24)<7 && x>-25 && x<38)
    .map(([x]) => x).sort((a,b) => a-b)
  assert.equal(avenueLight(14), 'amber')
  assert.equal(avenueLight(20), 'red')
  const waiting = atLight(20)
  assert.ok(waiting.length>=3 && waiting[0]>26)
  assert.deepEqual(atLight(22),waiting)
  assert.equal(avenueLight(29),'green')
  assert.ok(atLight(29)[0]<20)
})

test('commuters step off opposite curbs on red and clear the path of the next vehicles', () => {
  const pedestrians = avenueCrossing()
  const traffic = streetScene(), eye = new Vector3(6,20,23)
  for (const t of [16,64]) {
    const before = pedestrians.map(walk=>walk(t-.25).position.z)
    assert.equal(avenueLight(t-.25),'amber')
    assert.ok(pedestrians.every(walk=>walk(t-.25).speed===0))
    assert.equal(avenueLight(t+1),'red')
    assert.ok(pedestrians.every(walk=>walk(t+1).speed>0))
    for (let i=0;i<15;i+=.25) {
      const vehicles = traffic(t+i,eye)
      for (const walk of pedestrians) {
        const {position:p} = walk(t+i)
        assert.ok(vehicles.every(([x,,z])=>Math.abs(p.x-5.4-x)>3.5 || Math.abs(p.z-z)>1.75))
      }
    }
    assert.deepEqual(pedestrians.map(walk=>walk(t+15).position.z),before.reverse())
  }
})

test('the cars along East 60th stay parked as traffic turns past the first tram tower', () => {
  const vehicles = streetScene()
  const eye = new Vector3(0, 39, 135)
  const curb = ([x, , z]) => x>8 && x<15 && z>160 && z<232
  const turn = ([x, , z]) => x>-16 && x<8 && z>140 && z<232
  const now = vehicles(35, eye)
  const later = vehicles(41, eye)
  assert.ok(now.some(curb) && now.some(turn))
  assert.deepEqual(now.filter(curb), later.filter(curb))
  assert.notDeepEqual(now.filter(turn), later.filter(turn))
})

test('blue hour lights follow moving vehicles, including the stopped queue but not parked cars', () => {
  const evening = { value: false }
  const fleet = cityFleet(evening)
  const eye = new Vector3(0, 36, 22)
  const lamps = fleet.group.getObjectByName('Vehicle lamps')
  const spill = fleet.group.getObjectByName('Road light spill')
  const pose = new Matrix4()
  function positions(mesh) {
    return Array.from({ length: mesh.count }, (_, i) => {
      mesh.getMatrixAt(i, pose)
      return new Vector3().setFromMatrixPosition(pose).toArray()
    })
  }
  fleet.update(20, eye)
  assert.ok(!lamps.visible && !spill.visible)
  evening.value = true
  for (const t of [20, 31]) {
    fleet.update(t, eye)
    const cars = fleet.group.children.filter(m => !m.material.transparent).flatMap(positions)
    const parked = ([x, , z]) => x>8 && x<15 && z>160 && z<232
    const lights = positions(lamps)
    assert.ok(cars.some(parked))
    assert.ok(!lights.some(parked))
    assert.ok(lights.every(at => cars.some(car => car.every((v,i) => v === at[i]))))
    assert.equal(spill.count, lights.length)
    if (t === 20) assert.ok(lights.some(([x, , z]) => x>26 && x<34 && Math.abs(z-24)<6))
    else assert.ok(lights.some(([x, , z]) => x<6 && x>-15 && Math.abs(z-24)<6))
  }
  evening.value = false
  fleet.update(31, eye)
  assert.ok(!lamps.visible && !spill.visible)
})

test('a ferry riding the tide is stable at rest and moves continuously through the channel', () => {
  const height = t => waterHeight(6.65*t-960, 690+.153*(6.65*t-960), t)
  const start = height(140)
  const elevations = Array.from({ length: 600 }, (_, i) => height(140 + i/60))
  assert.ok(Math.max(...elevations) - Math.min(...elevations) > .05)
  for (let i=1; i<elevations.length; i++) {
    assert.ok(Math.abs(elevations[i]-elevations[i-1]) < .02, 'no abrupt heave between frames')
  }
  assert.equal(height(140),start)
})

test('the pier wakes stay attached to their hulls when the view changes or the clock is restored', () => {
  const fleet = ferryService({value:true})
  const pier = new Vector3(-24,8,847)
  function snapshot(t, eye) {
    fleet.update(t,eye)
    return fleet.wakes.map(({course,scale},i)=>{
      const hull = fleet.group.children[i]
      const {x,z} = hull.position
      assert.ok(Math.hypot(course.x-x,course.y-z)<1e-5)
      assert.ok(Math.abs(course.z-Math.sin(hull.rotation.y))<1e-5)
      assert.ok(Math.abs(course.w-Math.cos(hull.rotation.y))<1e-5)
      assert.equal(scale,hull.scale.x)
      return [...course.toArray(),hull.position.y,hull.rotation.x,hull.rotation.z]
    })
  }
  const here = snapshot(277.7,pier)
  assert.ok(here.some(([x,z])=>Math.abs(x-pier.x)<40 && Math.abs(z-pier.z)<150))
  assert.deepEqual(snapshot(277.7,new Vector3(1,72,500)),here)
  assert.notDeepEqual(snapshot(278,pier),here)
  assert.deepEqual(snapshot(277.7,pier),here)
})
