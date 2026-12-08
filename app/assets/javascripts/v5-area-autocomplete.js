// v5: on the Design code page (design-code/find.html), suggest councils and places as they're typed
// in the search box, using GOV.UK's accessible autocomplete (alphagov/accessible-autocomplete). Its
// files are served from node_modules by the accessible-autocomplete route in app/routes/v5.js.
// Styled from the Figma frame "Find design requirements page – search suggestions" (node 1878:868).
//
// The suggestions come from the page (areaSuggestions() in app/routes/v5.js). Each has 2 lines, so
// places that share a name can be told apart: the name, with what's typed in bold, then what and
// where it is, such as "Town in Medway Council" or "Local authority". Up to 5 are suggested: names
// that start with what's typed, then names that contain it.
//
// Choosing one fills the box with the name and council ("Chatham, Medway Council") and puts its id
// in a hidden "choice" field, so Search goes straight to that area. Typing over it clears the
// choice. Postcodes and other places can still be typed in full and searched for.

(function () {
  var dataElement = document.getElementById('v5-area-suggestions')
  var input = document.getElementById('area-search')
  if (!dataElement || !input || !window.accessibleAutocomplete) return

  var suggestions = JSON.parse(dataElement.textContent)
  var MAX_SUGGESTIONS = 5
  var typed = ''

  var normalise = function (text) {
    return String(text || '').trim().toLowerCase().replace(/\s+/g, ' ')
  }

  var escapeHtml = function (text) {
    return String(text).replace(/[&<>"']/g, function (char) {
      return '&#' + char.charCodeAt(0) + ';'
    })
  }

  // Names that start with what's typed come first, then names that contain it, each in A to Z order
  function suggest (query, populate) {
    typed = normalise(query)
    if (!typed) return populate([])
    var starts = []
    var contains = []
    suggestions.forEach(function (suggestion) {
      var name = normalise(suggestion.name)
      if (name.indexOf(typed) === 0) starts.push(suggestion)
      else if (name.indexOf(typed) !== -1) contains.push(suggestion)
    })
    var byName = function (a, b) { return a.name.localeCompare(b.name) }
    populate(starts.sort(byName).concat(contains.sort(byName)).slice(0, MAX_SUGGESTIONS))
  }

  // The name, with the part that matches what's typed in bold
  function highlight (name) {
    var start = normalise(name).indexOf(typed)
    // Spaces are squashed when comparing, so only highlight when the match lines up with the name
    if (start === -1 || name.substr(start, typed.length).toLowerCase() !== typed) return escapeHtml(name)
    return escapeHtml(name.slice(0, start)) +
      '<strong class="app-autocomplete__match">' + escapeHtml(name.substr(start, typed.length)) + '</strong>' +
      escapeHtml(name.slice(start + typed.length))
  }

  // What the box reads once a suggestion is chosen: "Newport, East Riding of Yorkshire Council"
  function inputValue (suggestion) {
    if (!suggestion) return ''
    return typeof suggestion === 'string' ? suggestion : suggestion.inputValue
  }

  // 2 lines, which screen readers don't read. They read the hidden text instead, so each option's
  // name includes the council: "Newport, Village in East Riding of Yorkshire Council". (The
  // autocomplete adds "1 of 5" with aria-posinset and aria-setsize.)
  function suggestionHtml (suggestion) {
    if (!suggestion) return ''
    if (typeof suggestion === 'string') return escapeHtml(suggestion)
    return '<span class="govuk-visually-hidden">' + escapeHtml(suggestion.name + ', ' + suggestion.description) + '</span>' +
      '<span class="app-autocomplete__option" aria-hidden="true">' +
        '<span class="app-autocomplete__name">' + highlight(suggestion.name) + '</span>' +
        '<span class="app-autocomplete__description">' + escapeHtml(suggestion.description) + '</span>' +
      '</span>'
  }

  // The hint and any error message describe the box, as they did the plain input
  var describedBy = input.getAttribute('aria-describedby')
  var hasError = input.classList.contains('govuk-input--error')

  // The chosen suggestion's id, sent with the search. It's disabled, so not sent, until one is chosen
  var choice = document.createElement('input')
  choice.type = 'hidden'
  choice.name = 'choice'
  choice.disabled = true
  var chosenValue = null

  // The autocomplete draws its own input, with the same id and name, where the plain one was
  var container = document.createElement('div')
  container.className = 'app-autocomplete'
  input.parentNode.replaceChild(container, input)
  container.parentNode.insertBefore(choice, container.nextSibling)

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
    templates: {
      inputValue: inputValue,
      suggestion: suggestionHtml
    },
    onConfirm: function (suggestion) {
      if (!suggestion || typeof suggestion === 'string') return
      choice.value = suggestion.id
      choice.disabled = false
      chosenValue = suggestion.inputValue
    },
    tStatusQueryTooShort: function (minQueryLength) {
      return 'Type ' + minQueryLength + ' or more characters for suggestions'
    }
  })

  var autocompleteInput = document.getElementById('area-search')
  if (!autocompleteInput) return
  autocompleteInput.setAttribute('spellcheck', 'false')

  // The autocomplete sets aria-describedby itself (to its "use up and down arrows" hint, then to
  // nothing once people type), so the page's hint and error are added back whenever they're lost
  function keepDescribedBy () {
    if (!describedBy) return
    var current = (autocompleteInput.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean)
    var missing = describedBy.split(/\s+/).filter(function (id) { return current.indexOf(id) === -1 })
    if (missing.length) autocompleteInput.setAttribute('aria-describedby', missing.concat(current).join(' '))
  }
  keepDescribedBy()
  new MutationObserver(keepDescribedBy).observe(autocompleteInput, { attributes: true, attributeFilter: ['aria-describedby'] })

  // Typing over a chosen suggestion means it's no longer the choice
  autocompleteInput.addEventListener('input', function () {
    if (autocompleteInput.value !== chosenValue) {
      choice.value = ''
      choice.disabled = true
      chosenValue = null
    }
  })
})()
