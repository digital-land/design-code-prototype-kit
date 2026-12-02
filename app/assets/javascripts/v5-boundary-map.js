// v5: "Add a location boundary" on the Defra interactive map (@defra/interactive-map, MapLibre),
// set up without a bundler (UMD). Its files are served from node_modules by the defra-map route in
// app/routes/v5.js.
//
// The map opens on the council's whole outline, with a pin on the place searched for. "Add location
// boundary" (a button on the map) draws a polygon with the Draw plugin, or a square from two opposite
// corners. The Draw plugin has no square tool, so the square is added to it as a finished shape.
// Once a boundary is drawn, the counts say how many design requirements are for the kind of place it
// is, and Continue sends the boundary and its kind of place to the list of design requirements.
//
// Which rules are for a kind of place is shared with the list's route (place-kinds.js).

(function () {
  var dataElement = document.getElementById('v5-boundary-data')
  var mapElement = document.getElementById('v5-map')
  if (!dataElement || !mapElement || !window.defra || !window.PlaceKinds) return

  var data = JSON.parse(dataElement.textContent)
  var designCode = data.designCode
  var KINDS = window.PlaceKinds.KINDS
  var colourKind = window.PlaceKinds.colourKind
  var fitsKind = window.PlaceKinds.fitsKind

  var BLUE = '#1d70b8'
  var BOUNDARY_STYLE = { stroke: BLUE, fill: 'rgba(29, 112, 184, 0.15)', strokeWidth: 2 }
  var MAP_HEIGHT = 531

  // ---- The counts, and what Continue sends ----

  var form = document.getElementById('v5-continue')
  var kindInput = form.querySelector('[name="kind"]')
  var boundaryInput = form.querySelector('[name="boundary"]')
  var requirementsCount = document.getElementById('v5-count-requirements')
  var placeNote = document.getElementById('v5-place')
  var drawInstructions = document.getElementById('v5-draw-instructions')
  var total = designCode.rules.length
  var lookup = 0 // Which boundary the kind of place is being worked out for

  function escapeHtml (text) {
    var div = document.createElement('div')
    div.textContent = text == null ? '' : String(text)
    return div.innerHTML
  }

  function setNote (html) {
    placeNote.innerHTML = html
    placeNote.hidden = !html
  }

  function announce (text) {
    drawInstructions.textContent = text
  }

  // The kind of place the boundary is, and the requirements for it. A kind with no requirements
  // just for it isn't sent, so the list shows them all.
  function showKind (kind) {
    var details = kind && KINDS[kind]
    var count = details ? designCode.rules.filter(function (rule) { return fitsKind(rule, kind) }).length : 0
    if (details && count) {
      kindInput.value = kind
      requirementsCount.textContent = count
    } else {
      kindInput.value = ''
      requirementsCount.textContent = total
    }
  }

  // ---- Is a place in the area? Points are { lat, lng }; GeoJSON rings are [lng, lat] ----

  var areaGeometry = null

  function inRing (point, ring) {
    var x = point[0]
    var y = point[1]
    var inside = false
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var xi = ring[i][0]
      var yi = ring[i][1]
      var xj = ring[j][0]
      var yj = ring[j][1]
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside
    }
    return inside
  }

  // Polygons as lists of rings of [lng, lat]
  function polygonsOf (geometry) {
    if (!geometry) return []
    return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  }

  function inGeometry (point, geometry) {
    return polygonsOf(geometry).some(function (polygon) {
      return inRing(point, polygon[0]) && !polygon.slice(1).some(function (hole) { return inRing(point, hole) })
    })
  }

  // A drawn area overlaps the area if a corner of either is inside the other
  function overlapsArea (points) {
    if (!areaGeometry) return true
    var ring = points.map(function (point) { return [point.lng, point.lat] })
    if (ring.some(function (point) { return inGeometry(point, areaGeometry) })) return true
    return polygonsOf(areaGeometry).some(function (polygon) {
      return polygon[0].some(function (point) { return inRing(point, ring) })
    })
  }

  // ---- Where the map opens: the middle of the area (or the boundary drawn before), zoomed to fit ----

  function mercatorY (lat) {
    var sin = Math.sin(lat * Math.PI / 180)
    return Math.log((1 + sin) / (1 - sin)) / 2
  }

  // Centre and zoom that fit [lng, lat] points in a width by height map, with a margin. MapLibre's
  // world is 512 pixels wide at zoom 0.
  function viewFor (points, width, height) {
    var lngs = points.map(function (point) { return point[0] })
    var lats = points.map(function (point) { return point[1] })
    var west = Math.min.apply(null, lngs)
    var east = Math.max.apply(null, lngs)
    var south = Math.min.apply(null, lats)
    var north = Math.max.apply(null, lats)
    var margin = 40
    var zoomX = Math.log2((width - margin * 2) * 360 / (512 * Math.max(east - west, 1e-6)))
    var zoomY = Math.log2((height - margin * 2) * 2 * Math.PI / (512 * Math.max(mercatorY(north) - mercatorY(south), 1e-6)))
    return {
      center: [(west + east) / 2, (south + north) / 2],
      zoom: Math.max(5, Math.min(14, Math.floor(Math.min(zoomX, zoomY) * 4) / 4))
    }
  }

  function coordinatesOf (geometry) {
    return polygonsOf(geometry).reduce(function (all, polygon) { return all.concat(polygon[0]) }, [])
  }

  // ---- What kind of place (as in v4), from OpenStreetMap's map colours ----

  var TILE_ZOOM = 17 // Detailed enough to show parks, buildings and streets
  var tiles = {}

  // Where a place is on OpenStreetMap's 256 pixel tiles at a zoom
  function tilePixel (point, zoom) {
    var size = 256 * Math.pow(2, zoom)
    return {
      x: (point.lng + 180) / 360 * size,
      y: (1 - mercatorY(point.lat) / Math.PI) / 2 * size
    }
  }

  function loadTile (x, y) {
    var key = x + '/' + y
    if (!tiles[key]) {
      tiles[key] = new Promise(function (resolve, reject) {
        var image = new Image()
        image.crossOrigin = 'anonymous'
        image.onload = function () { resolve(image) }
        image.onerror = reject
        image.src = 'https://tile.openstreetmap.org/' + TILE_ZOOM + '/' + x + '/' + y + '.png'
      })
    }
    return tiles[key]
  }

  // Votes for each kind of place in the 25 by 25 pixels (about 30m) around a point. Streets only
  // count if the point is on one: otherwise the streets around every block would outvote it.
  function kindVotes (point) {
    var pixel = tilePixel(point, TILE_ZOOM)
    var x = Math.floor(pixel.x / 256)
    var y = Math.floor(pixel.y / 256)
    return loadTile(x, y).then(function (image) {
      var canvas = document.createElement('canvas')
      canvas.width = canvas.height = 256
      var context = canvas.getContext('2d', { willReadFrequently: true })
      context.drawImage(image, 0, 0)
      var px = Math.floor(pixel.x - x * 256)
      var py = Math.floor(pixel.y - y * 256)
      var votes = {}
      var middle = {}
      for (var dy = -12; dy <= 12; dy++) {
        for (var dx = -12; dx <= 12; dx++) {
          var sx = px + dx
          var sy = py + dy
          if (sx < 0 || sy < 0 || sx > 255 || sy > 255) continue
          var colour = context.getImageData(sx, sy, 1, 1).data
          var kind = colourKind(colour[0], colour[1], colour[2])
          if (!kind) continue
          if (Math.abs(dx) <= 2 && Math.abs(dy) <= 2) middle[kind] = (middle[kind] || 0) + 1
          if (kind !== 'street') votes[kind] = (votes[kind] || 0) + 1
        }
      }
      // On a street: most of the 5 by 5 pixels in the middle are road
      if ((middle.street || 0) >= 13) return { street: 100 }
      return votes
    })
  }

  // Buildings are drawn in one colour whatever they're used for, so for buildings, OpenStreetMap is
  // asked for the nearest shop, office, café or other place of interest. One within 40m means a
  // town centre or high street (or industry); otherwise it's taken to be homes.
  var USES = [
    ['industry', /^(industrial|warehouse|works|factory|storage|depot)$/],
    ['shops', /^(shop|office|craft|tourism)$/],
    // Street furniture and the like is everywhere, so it says nothing about the place
    ['', /^(post_box|parking|parking_space|bench|waste_basket|bicycle_parking|telephone|recycling|vending_machine|letter_box|grit_bin|motorcycle_parking|charging_station|drinking_water|clock|parcel_locker)$/],
    ['shops', /^amenity$/]
  ]

  function metresBetween (a, b) {
    var x = (b.lng - a.lng) * Math.PI / 180 * Math.cos((a.lat + b.lat) / 2 * Math.PI / 180)
    var y = (b.lat - a.lat) * Math.PI / 180
    return Math.sqrt(x * x + y * y) * 6371000
  }

  function buildingUse (point) {
    var controller = window.AbortController ? new AbortController() : null
    var timer = setTimeout(function () { if (controller) controller.abort() }, 5000)
    return fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&layer=poi&lat=' + point.lat + '&lon=' + point.lng,
      controller ? { signal: controller.signal } : {})
      .then(function (response) { return response.json() })
      .then(function (found) {
        clearTimeout(timer)
        if (!found.lat || metresBetween(point, { lat: Number(found.lat), lng: Number(found.lon) }) > 40) return null
        // The type is checked first ("parking"), then the category ("amenity")
        var use = USES.find(function (entry) { return entry[1].test(String(found.type)) }) ||
          USES.find(function (entry) { return entry[1].test(String(found.category)) })
        return use && use[0] ? use[0] : null
      })
      .catch(function () { clearTimeout(timer); return null })
  }

  // The kind of place at some points, or null if it's not clear
  function placeKind (points) {
    return Promise.all(points.map(kindVotes)).then(function (results) {
      var votes = {}
      var count = 0
      results.forEach(function (result) {
        Object.keys(result).forEach(function (kind) {
          votes[kind] = (votes[kind] || 0) + result[kind]
          count += result[kind]
        })
      })
      var kind = Object.keys(votes).sort(function (a, b) { return votes[b] - votes[a] })[0]
      kind = kind && votes[kind] > count * 0.3 ? kind : null
      // Buildings, or nothing clear: ask what's there, and keep the colours' answer if that fails
      if (kind === 'homes' || !kind) {
        return buildingUse(points[0]).then(function (use) { return use || kind })
      }
      return kind
    }).catch(function () { return null })
  }

  // ---- The map ----

  fetch(data.boundaries)
    .then(function (response) { return response.json() })
    .then(function (geojson) {
      var area = geojson.features.find(function (feature) { return feature.properties.id === designCode.area })
      areaGeometry = area ? area.geometry : null
      createMap(area)
    })
    .catch(function () { createMap(null) })

  function createMap (area) {
    // Coming back from the list, the map opens on the boundary drawn before; otherwise the area
    var viewPoints = data.boundary
      ? data.boundary.map(function (point) { return [point[1], point[0]] })
      : (area ? coordinatesOf(area.geometry) : [[0.53, 51.38]])
    var view = viewFor(viewPoints, mapElement.clientWidth || 553, MAP_HEIGHT)

    var drawPlugin = defra.drawPlugin()
    var interactiveMap = new defra.InteractiveMap('v5-map', {
      behaviour: 'hybrid',
      mapLabel: 'Map for adding a location boundary',
      pageTitle: 'Map',
      center: view.center,
      zoom: view.zoom,
      containerHeight: MAP_HEIGHT + 'px',
      mapStyle: {
        id: 'default', // The Draw plugin needs the style to have an id
        url: 'https://tiles.openfreemap.org/styles/liberty',
        attribution: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap',
        backgroundColor: '#f5f5f0'
      },
      plugins: [drawPlugin],
      hasExitButton: true,
      // The page's own address says which area it is, so the map doesn't add its view to it
      urlPosition: 'none'
    })

    var maplibre = null
    var boundaryId = null // The drawn boundary's id in the Draw plugin
    var boundaryCount = 0
    var square = null // While drawing a square: { first }

    // ---- The area's outline ----

    interactiveMap.on('map:ready', function (event) {
      maplibre = event.map
    })

    interactiveMap.on('map:loaded', function () {
      if (!maplibre) return
      if (area) {
        maplibre.addSource('v5-area', { type: 'geojson', data: area })
        maplibre.addLayer({ id: 'v5-area-fill', type: 'fill', source: 'v5-area', paint: { 'fill-color': BLUE, 'fill-opacity': 0.06 } })
        maplibre.addLayer({ id: 'v5-area-line', type: 'line', source: 'v5-area', paint: { 'line-color': BLUE, 'line-width': 2, 'line-opacity': 0.9 } })
      }
      // While drawing a square, the square so far
      maplibre.addSource('v5-square', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      maplibre.addLayer({ id: 'v5-square-fill', type: 'fill', source: 'v5-square', paint: { 'fill-color': BLUE, 'fill-opacity': 0.15 } })
      maplibre.addLayer({ id: 'v5-square-line', type: 'line', source: 'v5-square', paint: { 'line-color': BLUE, 'line-width': 2 } })
      maplibre.on('click', squareClick)
      maplibre.on('mousemove', squareMove)
      setUpDrawDot()
      // The place searched for, unless the boundary drawn before has put its pin in the middle
      if (data.pin && !boundaryInput.value) setPin(data.pin)
    })

    // ---- The pin: on the place searched for, or the middle of the boundary ----

    function setPin (point) {
      interactiveMap.removeMarker('v5-pin')
      if (point) interactiveMap.addMarker('v5-pin', [point.lng, point.lat], { backgroundColor: '#0b0c0c' })
    }

    // ---- "Add location boundary" ----

    var ICONS = {
      polygon: '<path d="M19.5 7v10M4.5 7v10M7 19.5h10M7 4.5h10"/><path d="M22 18v3a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1zm0-15v3a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1zM7 18v3a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1zM7 3v3a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1z"/>',
      square: '<rect x="4" y="4" width="16" height="16" rx="1"/>',
      delete: '<path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>'
    }

    var buttonReady = false

    // With a boundary drawn, it can be deleted, then a new one drawn
    function setEditing (editing) {
      if (!buttonReady) return
      interactiveMap.toggleButtonState('v5DrawPolygon', 'disabled', editing)
      interactiveMap.toggleButtonState('v5DrawSquare', 'disabled', editing)
      interactiveMap.toggleButtonState('v5DrawDelete', 'hidden', !editing)
    }

    // Hidden while drawing, as the Draw plugin shows its own Done and Cancel
    function showMenu (show) {
      if (buttonReady) interactiveMap.toggleButtonState('v5Draw', 'hidden', !show)
    }

    interactiveMap.on('draw:ready', function () {
      interactiveMap.addButton('v5Draw', {
        label: 'Add location boundary',
        mobile: { slot: 'top-middle' },
        tablet: { slot: 'top-middle' },
        desktop: { slot: 'top-middle' },
        menuItems: [
          { id: 'v5DrawPolygon', label: 'Add polygon', iconSvgContent: ICONS.polygon, onClick: startPolygon },
          { id: 'v5DrawSquare', label: 'Add a square', iconSvgContent: ICONS.square, onClick: startSquare },
          { id: 'v5DrawDelete', label: 'Delete shape', iconSvgContent: ICONS.delete, onClick: deleteBoundary }
        ]
      })
      buttonReady = true
      setEditing(false)

      // Coming back from the list: the boundary drawn before, and the kind of place it was
      if (data.boundary) {
        var points = data.boundary.map(function (point) { return { lat: point[0], lng: point[1] } })
        addBoundary(points)
        showBoundary(points, data.kind)
      }
    })

    // ---- While drawing a polygon: a red dot on the pointer ----
    //
    // It trails the pointer slightly, to show drawing is on, as in earlier versions. The delay is a
    // CSS transition (.app-v4-draw-dot), which is left out for people who prefer reduced motion.

    var drawDot = null
    var drawingPolygon = false

    function setUpDrawDot () {
      drawDot = document.createElement('div')
      drawDot.className = 'app-v4-draw-dot'
      drawDot.setAttribute('aria-hidden', 'true')
      drawDot.hidden = true
      maplibre.getContainer().appendChild(drawDot)
      maplibre.on('mousemove', function (event) {
        if (!drawingPolygon) return
        var position = 'translate(' + event.point.x + 'px, ' + event.point.y + 'px)'
        // Starts where the pointer is, rather than sliding in from where it was last seen
        if (drawDot.hidden) {
          drawDot.classList.add('app-v4-draw-dot--still')
          drawDot.style.transform = position
          drawDot.hidden = false
          drawDot.offsetWidth // eslint-disable-line no-unused-expressions
          drawDot.classList.remove('app-v4-draw-dot--still')
          return
        }
        drawDot.style.transform = position
      })
      maplibre.on('mouseout', function () { drawDot.hidden = true })
    }

    function stopDrawDot () {
      drawingPolygon = false
      if (drawDot) drawDot.hidden = true
    }

    // ---- A polygon, with the Draw plugin ----

    function startPolygon () {
      drawingPolygon = true
      showMenu(false)
      boundaryId = 'v5-boundary-' + (++boundaryCount)
      drawPlugin.newPolygon(boundaryId, BOUNDARY_STYLE)
      announce('Select points on the map to draw your area, then select Done.')
    }

    interactiveMap.on('draw:created', function (event) {
      var feature = event && event.geometry ? event : (event && event.feature)
      stopDrawDot()
      showMenu(true)
      if (!feature || !feature.geometry || feature.geometry.type !== 'Polygon') return
      boundaryId = feature.id || boundaryId
      var points = feature.geometry.coordinates[0].slice(0, -1).map(function (point) { return { lat: point[1], lng: point[0] } })
      showBoundary(points)
    })

    interactiveMap.on('draw:cancelled', function () {
      stopDrawDot()
      showMenu(true)
      if (!boundaryInput.value) boundaryId = null
      announce('')
    })

    // ---- A square, from two opposite corners (the Draw plugin has no square tool) ----

    function squareCorners (a, b) {
      return [{ lat: a.lat, lng: a.lng }, { lat: a.lat, lng: b.lng }, { lat: b.lat, lng: b.lng }, { lat: b.lat, lng: a.lng }]
    }

    function ringOf (points) {
      var ring = points.map(function (point) { return [point.lng, point.lat] })
      return ring.concat([ring[0]])
    }

    function previewSquare (points) {
      if (!maplibre || !maplibre.getSource('v5-square')) return
      maplibre.getSource('v5-square').setData({
        type: 'FeatureCollection',
        features: points ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ringOf(points)] } }] : []
      })
    }

    function startSquare () {
      showMenu(false)
      square = { first: null }
      maplibre.getCanvas().style.cursor = 'crosshair'
      interactiveMap.showHint('Select one corner of your area on the map, then the opposite corner. Press Escape to cancel.', { duration: 0 })
      announce('Select one corner of your area on the map, then the opposite corner. Press Escape to cancel.')
    }

    function stopSquare () {
      square = null
      previewSquare(null)
      if (maplibre) maplibre.getCanvas().style.cursor = ''
      interactiveMap.dismissHint()
      showMenu(true)
    }

    function squareClick (event) {
      if (!square) return
      var point = { lat: event.lngLat.lat, lng: event.lngLat.lng }
      if (!square.first) {
        square.first = point
        announce('Now select the opposite corner.')
        return
      }
      // A square needs some width and height: a second corner level with the first is ignored
      var a = maplibre.project([square.first.lng, square.first.lat])
      if (Math.abs(a.x - event.point.x) < 5 || Math.abs(a.y - event.point.y) < 5) return
      var points = squareCorners(square.first, point)
      stopSquare()
      boundaryId = 'v5-boundary-' + (++boundaryCount)
      addBoundary(points)
      showBoundary(points)
    }

    function squareMove (event) {
      if (square && square.first) previewSquare(squareCorners(square.first, { lat: event.lngLat.lat, lng: event.lngLat.lng }))
    }

    document.addEventListener('keydown', function (event) {
      if (square && event.key === 'Escape') {
        stopSquare()
        announce('Square cancelled.')
      }
    })

    // A finished shape, added to the Draw plugin so it looks and is deleted like a drawn polygon
    function addBoundary (points) {
      if (!boundaryId) boundaryId = 'v5-boundary-' + (++boundaryCount)
      drawPlugin.addFeature({
        id: boundaryId,
        type: 'Feature',
        properties: {},
        geometry: { type: 'Polygon', coordinates: [ringOf(points)] },
        stroke: BOUNDARY_STYLE.stroke,
        fill: BOUNDARY_STYLE.fill,
        strokeWidth: BOUNDARY_STYLE.strokeWidth
      })
    }

    // ---- The boundary: a pin in its middle, its corners for Continue, and its kind of place ----

    function showBoundary (points, knownKind) {
      setEditing(true)
      var lats = points.map(function (point) { return point.lat })
      var lngs = points.map(function (point) { return point.lng })
      var centre = {
        lat: (Math.min.apply(null, lats) + Math.max.apply(null, lats)) / 2,
        lng: (Math.min.apply(null, lngs) + Math.max.apply(null, lngs)) / 2
      }
      setPin(centre)
      boundaryInput.value = points.map(function (point) { return point.lat.toFixed(5) + ',' + point.lng.toFixed(5) }).join(';')
      var current = ++lookup
      announce('Location boundary added. Select Continue, or Delete shape to draw it again.')
      if (!overlapsArea(points)) {
        kindInput.value = ''
        requirementsCount.textContent = total
        setNote('This boundary is outside ' + escapeHtml(designCode.name) + '. Draw one inside the area outlined on the map.')
        return
      }
      setNote('') // Only the outside-the-area message shows here, not the kind of place
      if (knownKind !== undefined) return showKind(knownKind)
      kindInput.value = ''
      // The kind of place is worked out from its middle, and from halfway to each corner
      var samples = [centre].concat(points.map(function (point) {
        return { lat: (point.lat + centre.lat) / 2, lng: (point.lng + centre.lng) / 2 }
      }))
      placeKind(samples).then(function (kind) {
        if (current === lookup) showKind(kind)
      })
    }

    // The boundary is deleted: back to the whole area
    function deleteBoundary () {
      if (boundaryId) drawPlugin.deleteFeature([boundaryId])
      boundaryId = null
      lookup++
      kindInput.value = ''
      boundaryInput.value = ''
      requirementsCount.textContent = total
      setNote('')
      setPin(data.pin)
      setEditing(false)
      announce('Location boundary deleted.')
    }
  }
})()
