// v5: the design requirements (Figma node 1519:52531).
//
// "Your location": a small map of the area's outline, with the boundary drawn on the boundary page
// or a pin on the place searched for. It can't be moved: "Change location" goes back to change it.
//
// "Development type": the first and how many more ("Major – Homes and 4 more"), with Expand to
// show them all and Collapse to go back. Without JavaScript they're all shown.

(function () {
  // ---- Your location ----

  var data = window.v5LocationData
  var mapElement = document.getElementById('v5-location-map')
  if (data && mapElement && window.L) {
    var BLUE = '#1d70b8'
    var map = L.map(mapElement, {
      zoomControl: false,
      dragging: false,
      touchZoom: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      boxZoom: false,
      keyboard: false,
      zoomSnap: 0.25
    })
    map.attributionControl.setPrefix(false)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map)
    map.setView([53, -1.2], 6)

    var pinIcon = L.icon({
      iconUrl: '/public/images/design-codes/map/location-pin.png',
      iconSize: [39, 39],
      iconAnchor: [19, 37]
    })
    var padding = { padding: [10, 10], maxZoom: 14 }

    fetch(data.boundaries)
      .then(function (response) { return response.json() })
      .then(function (geojson) {
        // The filters' scrollbar can narrow the map once the page has laid out
        map.invalidateSize()
        var area = L.geoJSON(geojson, {
          filter: function (feature) { return feature.properties.id === data.area },
          style: function () { return { color: BLUE, weight: 2, opacity: 0.9, fillColor: BLUE, fillOpacity: 0.06, interactive: false } }
        }).addTo(map)
        if (data.boundary) {
          var boundary = L.polygon(data.boundary, { color: BLUE, weight: 2, fillColor: BLUE, fillOpacity: 0.15, interactive: false }).addTo(map)
          map.fitBounds(boundary.getBounds(), padding)
          L.marker(boundary.getBounds().getCenter(), { icon: pinIcon, keyboard: false, interactive: false }).addTo(map)
          return
        }
        if (area.getBounds().isValid()) map.fitBounds(area.getBounds(), padding)
        if (data.pin) L.marker([data.pin.lat, data.pin.lng], { icon: pinIcon, keyboard: false, interactive: false }).addTo(map)
      })
      .catch(function () {})

    window.addEventListener('resize', function () { map.invalidateSize() })
  }

  // ---- Development type: Expand and Collapse ----

  function setExpanded (types, expanded) {
    var toggle = types.querySelector('.app-v5-types__toggle')
    types.classList.toggle('app-v5-types--collapsed', !expanded)
    toggle.setAttribute('aria-expanded', String(expanded))
    toggle.querySelector('.app-v5-types__toggle-text').textContent = expanded ? 'Collapse' : 'Expand'
  }

  document.querySelectorAll('[data-v5-types]').forEach(function (types) {
    var list = types.querySelector('.app-v5-types__list')
    var toggle = types.querySelector('.app-v5-types__toggle')
    // Only one: it's shown as it is, with nothing to expand
    if (list.children.length < 2) return
    setExpanded(types, false)
    toggle.hidden = false
    toggle.addEventListener('click', function () {
      setExpanded(types, toggle.getAttribute('aria-expanded') !== 'true')
    })
  })
})()
