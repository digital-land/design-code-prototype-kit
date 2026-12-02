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

  // ---- On a phone: "Filter" shows and hides the filters, as on GOV.UK's search ----
  //
  // The heading gets a button, shown only at phone width (see .app-v5-filters__toggle). On larger
  // screens the filters are always shown and the heading reads as before.

  var heading = document.getElementById('v5-filters-heading')
  var options = document.getElementById('v5-filter-options')
  if (heading && options) {
    var headingText = document.createElement('span')
    headingText.className = 'app-v5-filters__heading-text'
    headingText.textContent = heading.textContent.trim()

    var filterToggle = document.createElement('button')
    filterToggle.type = 'button'
    filterToggle.className = 'app-v5-filters__toggle'
    filterToggle.setAttribute('aria-expanded', 'false')
    filterToggle.setAttribute('aria-controls', 'v5-filter-options')
    filterToggle.innerHTML = '<svg class="app-v5-filters__toggle-icon" width="34" height="34" viewBox="0 0 34 34" aria-hidden="true" focusable="false">' +
      '<path d="M17 21.8167L8.5 13.3167L10.4833 11.3333L17 17.85L23.5167 11.3333L25.5 13.3167L17 21.8167Z" fill="currentColor"/></svg>' +
      headingText.textContent

    heading.textContent = ''
    heading.appendChild(headingText)
    heading.appendChild(filterToggle)
    heading.classList.add('app-v5-filters__heading--toggle')
    options.classList.add('app-v5-filters__options--collapsible')

    filterToggle.addEventListener('click', function () {
      var open = filterToggle.getAttribute('aria-expanded') !== 'true'
      filterToggle.setAttribute('aria-expanded', String(open))
      options.classList.toggle('app-v5-filters__options--open', open)
    })
  }
})()
