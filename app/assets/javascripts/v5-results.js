// v5: the design requirements (Figma node 1519:52531).
//
// "Your location" is drawn on the Defra interactive map by v5-location-map.js.
//
// "Development type": the first and how many more ("Major – Homes and 4 more"), with Expand to
// show them all and Collapse to go back. Without JavaScript they're all shown.

(function () {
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
