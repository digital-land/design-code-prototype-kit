// v5: on the Design code page (design-code/find.html), suggest councils as they're typed in the
// search box, using GOV.UK's accessible autocomplete (alphagov/accessible-autocomplete). Its files
// are served from node_modules by the accessible-autocomplete route in app/routes/v5.js.
//
// Up to 5 councils with design code rules in the prototype are suggested. Choosing one only fills in
// the box: the user still selects Search. Postcodes and places can still be typed in full, so what
// the user types is kept as it is rather than replaced by a suggestion.

(function () {
  var dataElement = document.getElementById('v5-councils-data')
  var input = document.getElementById('area-search')
  if (!dataElement || !input || !window.accessibleAutocomplete) return

  var councils = JSON.parse(dataElement.textContent)
  var MAX_SUGGESTIONS = 5

  // Councils whose name has a word starting with what's typed come first, then any that contain it
  function suggest (query, populate) {
    var typed = query.trim().toLowerCase().replace(/\s+/g, ' ')
    if (!typed) return populate([])
    var starts = []
    var contains = []
    councils.forEach(function (council) {
      var name = council.toLowerCase()
      var wordStart = name.indexOf(typed) === 0 || name.indexOf(' ' + typed) !== -1
      if (wordStart) starts.push(council)
      else if (name.indexOf(typed) !== -1) contains.push(council)
    })
    populate(starts.concat(contains).slice(0, MAX_SUGGESTIONS))
  }

  // The hint and any error message describe the box, as they did the plain input
  var describedBy = input.getAttribute('aria-describedby')
  var hasError = input.classList.contains('govuk-input--error')

  // The autocomplete draws its own input, with the same id and name, where the plain one was
  var container = document.createElement('div')
  container.className = 'app-autocomplete'
  input.parentNode.replaceChild(container, input)

  window.accessibleAutocomplete({
    element: container,
    id: 'area-search',
    name: 'q',
    defaultValue: input.value,
    source: suggest,
    minLength: 2,
    // Keep what's typed (such as a postcode) when leaving the box, and don't say "No results found"
    confirmOnBlur: false,
    showNoOptionsFound: false,
    inputClasses: 'govuk-input' + (hasError ? ' govuk-input--error' : ''),
    tStatusQueryTooShort: function (minQueryLength) {
      return 'Type ' + minQueryLength + ' or more characters for council suggestions'
    }
  })

  var autocompleteInput = document.getElementById('area-search')
  if (autocompleteInput && describedBy) {
    autocompleteInput.setAttribute('aria-describedby', describedBy)
    autocompleteInput.setAttribute('spellcheck', 'false')
  }
})()
