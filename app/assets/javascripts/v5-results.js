// v5: the design requirements (Figma node 1408:43154).
//
// "Your location" is drawn on the Defra interactive map by v5-location-map.js.
//
// "Development type": shortened to one line, with Expand to show them all and Collapse to shorten
// them again. Without JavaScript they're all shown.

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
    setExpanded(types, false)
    // Expand only when there's more to see: more than one type, or one too long for the line
    if (list.children.length < 2 && list.scrollWidth <= list.clientWidth) {
      types.classList.remove('app-v5-types--collapsed')
      return
    }
    toggle.hidden = false
    toggle.addEventListener('click', function () {
      setExpanded(types, toggle.getAttribute('aria-expanded') !== 'true')
    })
  })
})()
