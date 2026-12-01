// v5: "Your location" at the top of the design requirements' filters, on the Defra interactive map
// (@defra/interactive-map, MapLibre, UMD). Its files are served from node_modules by the defra-map
// route in app/routes/v5.js.
//
// A small map of the area's outline, with the boundary drawn on the boundary page, or a pin on the
// place searched for. It can't be moved or zoomed: "Amend your selection" goes back to change it.

(function () {
  var dataElement = document.getElementById('v5-location-data')
  var mapElement = document.getElementById('v5-location-map')
  if (!dataElement || !mapElement || !window.defra) return

  var data = JSON.parse(dataElement.textContent)
  var BLUE = '#1d70b8'
  var MAP_HEIGHT = 140

  function polygonsOf (geometry) {
    if (!geometry) return []
    return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  }

  function mercatorY (lat) {
    var sin = Math.sin(lat * Math.PI / 180)
    return Math.log((1 + sin) / (1 - sin)) / 2
  }

  // Centre and zoom that fit [lng, lat] points in a width by height map, with a margin. MapLibre's
  // world is 512 pixels wide at zoom 0. (As on the boundary page, in v5-boundary-map.js.)
  function viewFor (points, width, height) {
    var lngs = points.map(function (point) { return point[0] })
    var lats = points.map(function (point) { return point[1] })
    var west = Math.min.apply(null, lngs)
    var east = Math.max.apply(null, lngs)
    var south = Math.min.apply(null, lats)
    var north = Math.max.apply(null, lats)
    var margin = 10
    var zoomX = Math.log2((width - margin * 2) * 360 / (512 * Math.max(east - west, 1e-6)))
    var zoomY = Math.log2((height - margin * 2) * 2 * Math.PI / (512 * Math.max(mercatorY(north) - mercatorY(south), 1e-6)))
    return {
      center: [(west + east) / 2, (south + north) / 2],
      zoom: Math.max(3, Math.min(14, Math.floor(Math.min(zoomX, zoomY) * 4) / 4))
    }
  }

  fetch(data.boundaries)
    .then(function (response) { return response.json() })
    .then(function (geojson) {
      createMap(geojson.features.find(function (feature) { return feature.properties.id === data.area }))
    })
    .catch(function () { createMap(null) })

  function createMap (area) {
    // The boundary as [lng, lat], closed
    var boundary = data.boundary
      ? data.boundary.map(function (point) { return [point[1], point[0]] })
      : null
    if (boundary) boundary.push(boundary[0])

    var viewPoints = boundary ||
      (area ? polygonsOf(area.geometry).reduce(function (all, polygon) { return all.concat(polygon[0]) }, []) : null) ||
      (data.pin ? [[data.pin.lng, data.pin.lat]] : [[-1.2, 53]])
    var view = viewFor(viewPoints, mapElement.clientWidth || 263, MAP_HEIGHT)

    var interactiveMap = new defra.InteractiveMap('v5-location-map', {
      // Always on the page, at every size, rather than behind a button on small screens
      behaviour: 'inline',
      mapLabel: mapElement.getAttribute('data-map-label') || 'Map of your location',
      center: view.center,
      zoom: view.zoom,
      containerHeight: MAP_HEIGHT + 'px',
      mapStyle: {
        id: 'default',
        url: 'https://tiles.openfreemap.org/styles/liberty',
        attribution: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap',
        backgroundColor: '#f5f5f0',
        // A map this small counts as a phone-sized one, which hides the credit otherwise
        showAttributionOnMobile: true
      },
      // A picture of the location: nothing to move, zoom or press
      interactive: false,
      enableMapControls: false,
      enableZoomControls: false,
      urlPosition: 'none'
    })

    var maplibre = null

    interactiveMap.on('map:ready', function (event) {
      maplibre = event.map
    })

    interactiveMap.on('map:loaded', function () {
      if (maplibre && area) {
        maplibre.addSource('v5-area', { type: 'geojson', data: area })
        maplibre.addLayer({ id: 'v5-area-fill', type: 'fill', source: 'v5-area', paint: { 'fill-color': BLUE, 'fill-opacity': 0.06 } })
        maplibre.addLayer({ id: 'v5-area-line', type: 'line', source: 'v5-area', paint: { 'line-color': BLUE, 'line-width': 2, 'line-opacity': 0.9 } })
      }
      if (maplibre && boundary) {
        maplibre.addSource('v5-boundary', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [boundary] } } })
        maplibre.addLayer({ id: 'v5-boundary-fill', type: 'fill', source: 'v5-boundary', paint: { 'fill-color': BLUE, 'fill-opacity': 0.15 } })
        maplibre.addLayer({ id: 'v5-boundary-line', type: 'line', source: 'v5-boundary', paint: { 'line-color': BLUE, 'line-width': 2 } })
      }
      // A pin in the middle of the boundary, or on the place searched for
      if (boundary) {
        interactiveMap.addMarker('v5-pin', view.center, { backgroundColor: '#0b0c0c' })
      } else if (data.pin) {
        interactiveMap.addMarker('v5-pin', [data.pin.lng, data.pin.lat], { backgroundColor: '#0b0c0c' })
      }
    })
  }
})()
