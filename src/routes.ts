// Keep the timetable independent of the 3D world so it can load before WebGL.
export const routes = {
  wengen: {
    title: 'First Lift', number: '01', region: 'Bernese Oberland', country: 'Switzerland',
    from: 'Wengen', to: 'Männlichen', minutes: 5, start: 8 * 3600 + 15 * 60,
    approach: -24, overlook: -34.5, finish: 'Above Wengen',
    credit: '©swisstopo',
  },
  nyc: {
    title: 'East River', number: '02', region: 'New York City', country: 'United States',
    from: 'Manhattan', to: 'Roosevelt Island', minutes: 3, start: 17 * 3600 + 40 * 60,
    eveningStart: 20 * 3600 + 42 * 60, late: 'blue-hour',
    approach: -18, overlook: -19, finish: 'Above the East River',
    credit: 'NYC Open Data',
  },
  rio: {
    title: 'Sugarloaf', number: '03', region: 'Rio de Janeiro', country: 'Brazil',
    from: 'Praia Vermelha', via: 'Morro da Urca', to: 'Pão de Açúcar', minutes: 2, start: 16 * 3600 + 34 * 60,
    eveningStart: 17 * 3600 + 20 * 60, late: 'sunset',
    approach: -20, overlook: -40, previewSeconds: 30, finish: 'Above Guanabara Bay',
    credit: 'Copernicus · ESA · IPP/Rio · Google Open Buildings',
  },
  tromso: {
    title: 'Polar Night', number: '04', region: 'Tromsø', country: 'Norway',
    from: 'Tromsdalen', to: 'Storsteinen', minutes: 4, start: 14 * 3600 + 5 * 60,
    eveningStart: 18 * 3600 + 40 * 60, late: 'aurora',
    approach: -18.5, overlook: -19.5, finish: 'Above Tromsø',
    credit: '©Kartverket',
  },
} as const

export type Route = keyof typeof routes
export const destinations = ['wengen', 'nyc', 'rio', 'tromso'] as const
export const quickDuration = 60

export function readDeparture(query: URLSearchParams) {
  const route = destinations.find(id => id === query.get('route')) ?? 'wengen'
  const line = routes[route]
  return { route, evening: 'late' in line && query.get('time') === line.late }
}

export function departureUrl(href: string, route: Route, evening: boolean) {
  const url = new URL(href)
  const line = routes[route]
  if (route === 'wengen') url.searchParams.delete('route')
  else url.searchParams.set('route', route)
  if (evening && 'late' in line) url.searchParams.set('time', line.late)
  else url.searchParams.delete('time')
  return url
}
