//
// A rule's diagram that people can zoom and move around in its box (v5 rule page).
//
// For each <figure data-module="app-diagram-zoom">, adds a strip inside the diagram's border, under the image:
//   - Zoom in, Zoom out and Reset buttons, and buttons to move up, down, left and right, styled
//     as the Defra Interactive Map's controls (see .app-v5-diagram__button in application.scss)
//   - a polite live region that says the zoom level after each change ("Diagram zoomed to 200%")
//
// Zooms from 100% to 400% in steps. Once zoomed in, people can move around by dragging (mouse or
// touch), with the arrow keys when the diagram has focus, or with the move buttons (WCAG 2.5.7).
// Two fingers pinch to zoom. The mouse wheel and trackpad scrolling still scroll the page: only
// Ctrl or Cmd with the wheel (and a trackpad pinch, which browsers send as Ctrl and the wheel)
// zooms.
//
// The diagram is drawn as the background of a layer the size of its box, resized and moved with
// background-size and background-position: the browser draws it from the full size file at each
// zoom level, so it stays sharp, and nothing sticks out of the box (which would hide the text
// around it from accessibility checkers working out its contrast).
//
// Without JavaScript, the page shows the whole diagram and a link to open it at full size.
//
(function () {
  'use strict'

  var STEPS = [1, 1.5, 2, 3, 4]
  var MIN_SCALE = 1
  var MAX_SCALE = 4
  // How far one press of an arrow key or move button goes, in pixels (three times with Shift)
  var MOVE_STEP = 60

  // Lucide icons, as the Defra map uses
  var ICONS = {
    zoomIn: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    zoomOut: '<path d="M5 12h14"/>',
    reset: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    up: '<path d="m18 15-6-6-6 6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>'
  }

  function button (name, label) {
    var element = document.createElement('button')
    element.type = 'button'
    element.className = 'app-v5-diagram__button app-v5-diagram__button--' + name
    element.setAttribute('aria-label', label)
    element.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + ICONS[name] + '</svg>'
    return element
  }

  function group (label, buttons) {
    var element = document.createElement('div')
    element.className = 'app-v5-diagram__group'
    element.setAttribute('role', 'group')
    element.setAttribute('aria-label', label)
    buttons.forEach(function (item) { element.appendChild(item) })
    return element
  }

  function init (figure, index) {
    var viewport = figure.querySelector('.app-v5-diagram__viewport')
    var image = viewport && viewport.querySelector('.app-v5-diagram__image')
    if (!image) return

    var id = 'app-diagram-' + (index + 1)
    var buttons = {
      zoomIn: button('zoomIn', 'Zoom in to diagram'),
      zoomOut: button('zoomOut', 'Zoom out of diagram'),
      reset: button('reset', 'Reset diagram zoom'),
      left: button('left', 'Move left in diagram'),
      up: button('up', 'Move up in diagram'),
      down: button('down', 'Move down in diagram'),
      right: button('right', 'Move right in diagram')
    }
    var controls = document.createElement('div')
    controls.className = 'app-v5-diagram__controls'
    controls.appendChild(group('Diagram zoom', [buttons.zoomIn, buttons.zoomOut, buttons.reset]))
    controls.appendChild(group('Move around the diagram', [buttons.left, buttons.up, buttons.down, buttons.right]))

    // Read out when the diagram has focus, so people know the keys
    var hint = document.createElement('span')
    hint.id = id + '-hint'
    hint.className = 'govuk-visually-hidden'
    hint.textContent = 'Use the arrow keys to move around the diagram. Use plus and minus to zoom in and out, and 0 to reset.'

    var status = document.createElement('div')
    status.className = 'govuk-visually-hidden'
    status.setAttribute('aria-live', 'polite')

    var layer = document.createElement('div')
    layer.className = 'app-v5-diagram__layer'
    layer.style.backgroundImage = 'url("' + (image.currentSrc || image.src).replace(/"/g, '%22') + '")'

    // One bordered box holds the image and, under it, the controls
    var frame = document.createElement('div')
    frame.className = 'app-v5-diagram__frame'
    viewport.insertAdjacentElement('beforebegin', frame)
    frame.appendChild(viewport)
    frame.appendChild(controls)
    viewport.appendChild(layer)
    controls.appendChild(hint)
    controls.appendChild(status)
    figure.classList.add('app-v5-diagram--enhanced')

    // The image's size at 100% (the whole diagram fits the box), the zoom, and where the image's
    // top left corner is in the box
    var base = { width: 0, height: 0 }
    var box = { width: 0, height: 0 }
    var scale = 1
    var x = 0
    var y = 0

    function measure () {
      box.width = viewport.clientWidth
      box.height = viewport.clientHeight
      var natural = { width: image.naturalWidth || box.width, height: image.naturalHeight || box.height }
      // The whole diagram fits the box, but small images aren't enlarged past their own size
      var fit = Math.min(1, box.width / natural.width, box.height / natural.height)
      base.width = natural.width * fit
      base.height = natural.height * fit
    }

    // How far the image can move each way: none where it's smaller than the box (it's centred)
    function limits () {
      var width = base.width * scale
      var height = base.height * scale
      return {
        minX: Math.min(0, box.width - width),
        maxX: width <= box.width ? (box.width - width) / 2 : 0,
        minY: Math.min(0, box.height - height),
        maxY: height <= box.height ? (box.height - height) / 2 : 0,
        width: width,
        height: height
      }
    }

    function render () {
      var edges = limits()
      if (edges.width <= box.width) x = edges.maxX
      else x = Math.min(edges.maxX, Math.max(edges.minX, x))
      if (edges.height <= box.height) y = edges.maxY
      else y = Math.min(edges.maxY, Math.max(edges.minY, y))

      layer.style.backgroundSize = edges.width + 'px ' + edges.height + 'px'
      layer.style.backgroundPosition = Math.round(x) + 'px ' + Math.round(y) + 'px'

      var zoomed = scale > MIN_SCALE + 0.001
      setDisabled(buttons.zoomIn, scale >= MAX_SCALE - 0.001)
      setDisabled(buttons.zoomOut, !zoomed)
      setDisabled(buttons.reset, !zoomed)
      setDisabled(buttons.left, x >= edges.maxX - 0.5)
      setDisabled(buttons.right, x <= edges.minX + 0.5)
      setDisabled(buttons.up, y >= edges.maxY - 0.5)
      setDisabled(buttons.down, y <= edges.minY + 0.5)

      viewport.classList.toggle('app-v5-diagram__viewport--zoomed', zoomed)
      // Focusable only once zoomed, when the arrow keys have something to do
      if (zoomed) {
        viewport.setAttribute('tabindex', '0')
        viewport.setAttribute('role', 'group')
        viewport.setAttribute('aria-label', 'Diagram, zoomed to ' + percent() + '%')
        viewport.setAttribute('aria-describedby', hint.id)
      } else {
        if (document.activeElement === viewport) buttons.zoomIn.focus()
        viewport.removeAttribute('tabindex')
        viewport.removeAttribute('role')
        viewport.removeAttribute('aria-label')
        viewport.removeAttribute('aria-describedby')
      }
    }

    // aria-disabled rather than disabled, so a button keeps focus when it can't be used
    function setDisabled (element, disabled) {
      if (disabled) element.setAttribute('aria-disabled', 'true')
      else element.removeAttribute('aria-disabled')
    }

    function percent () {
      return Math.round(scale * 100)
    }

    var announceTimer
    function announce (message) {
      clearTimeout(announceTimer)
      // Cleared first, so the same message is read again
      status.textContent = ''
      announceTimer = setTimeout(function () {
        status.textContent = message || (scale <= MIN_SCALE ? 'Diagram zoom reset to 100%' : 'Diagram zoomed to ' + percent() + '%')
      }, 100)
    }

    // Zoom about a point in the box (its centre by default), so that point stays where it is
    function zoomTo (newScale, pointX, pointY) {
      newScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, newScale))
      if (pointX === undefined) { pointX = box.width / 2; pointY = box.height / 2 }
      var ratio = newScale / scale
      x = pointX - (pointX - x) * ratio
      y = pointY - (pointY - y) * ratio
      scale = newScale
      render()
    }

    var animateTimer
    function animate () {
      figure.classList.add('app-v5-diagram--animating')
      clearTimeout(animateTimer)
      animateTimer = setTimeout(function () { figure.classList.remove('app-v5-diagram--animating') }, 200)
    }

    function step (direction) {
      var next = direction > 0
        ? STEPS.filter(function (value) { return value > scale + 0.001 })[0]
        : STEPS.filter(function (value) { return value < scale - 0.001 }).pop()
      if (next === undefined) return
      animate()
      zoomTo(next)
      announce()
    }

    function reset () {
      if (scale <= MIN_SCALE) return
      animate()
      scale = MIN_SCALE
      render()
      announce()
    }

    function move (dx, dy) {
      x += dx
      y += dy
      render()
    }

    function onButton (element, action) {
      element.addEventListener('click', function () {
        if (element.getAttribute('aria-disabled') === 'true') return
        action()
      })
    }
    onButton(buttons.zoomIn, function () { step(1) })
    onButton(buttons.zoomOut, function () { step(-1) })
    onButton(buttons.reset, reset)
    // "Move left" shows more of the left of the diagram, so the image moves right
    onButton(buttons.left, function () { move(MOVE_STEP, 0) })
    onButton(buttons.right, function () { move(-MOVE_STEP, 0) })
    onButton(buttons.up, function () { move(0, MOVE_STEP) })
    onButton(buttons.down, function () { move(0, -MOVE_STEP) })

    viewport.addEventListener('keydown', function (event) {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      var distance = event.shiftKey ? MOVE_STEP * 3 : MOVE_STEP
      switch (event.key) {
        case 'ArrowLeft': move(distance, 0); break
        case 'ArrowRight': move(-distance, 0); break
        case 'ArrowUp': move(0, distance); break
        case 'ArrowDown': move(0, -distance); break
        case '+': case '=': step(1); break
        case '-': case '_': step(-1); break
        case '0': reset(); break
        default: return
      }
      event.preventDefault()
    })

    // Ctrl or Cmd and the wheel, or a trackpad pinch, zooms. Plain scrolling is left alone, so it
    // scrolls the page.
    viewport.addEventListener('wheel', function (event) {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      var rect = viewport.getBoundingClientRect()
      zoomTo(scale * Math.exp(-event.deltaY * 0.01), event.clientX - rect.left - viewport.clientLeft, event.clientY - rect.top - viewport.clientTop)
      announce()
    }, { passive: false })

    // Dragging (one pointer, once zoomed) and pinching (two touches)
    var pointers = new Map()
    var drag = null
    var pinch = null

    function point (event) {
      var rect = viewport.getBoundingClientRect()
      return { x: event.clientX - rect.left - viewport.clientLeft, y: event.clientY - rect.top - viewport.clientTop }
    }

    function pinchState () {
      var both = Array.from(pointers.values())
      var dx = both[0].x - both[1].x
      var dy = both[0].y - both[1].y
      return { distance: Math.hypot(dx, dy), x: (both[0].x + both[1].x) / 2, y: (both[0].y + both[1].y) / 2 }
    }

    viewport.addEventListener('pointerdown', function (event) {
      if (event.pointerType === 'mouse' && event.button !== 0) return
      pointers.set(event.pointerId, point(event))
      if (pointers.size === 2) {
        var state = pinchState()
        pinch = { distance: state.distance, scale: scale, x: state.x, y: state.y }
        drag = null
        viewport.setPointerCapture(event.pointerId)
      } else if (pointers.size === 1 && scale > MIN_SCALE) {
        var start = point(event)
        drag = { x: start.x, y: start.y, imageX: x, imageY: y }
        viewport.setPointerCapture(event.pointerId)
        viewport.classList.add('app-v5-diagram__viewport--dragging')
        event.preventDefault()
      }
    })

    viewport.addEventListener('pointermove', function (event) {
      if (!pointers.has(event.pointerId)) return
      pointers.set(event.pointerId, point(event))
      if (pinch && pointers.size === 2) {
        var state = pinchState()
        // Move with the fingers' midpoint, then zoom about it
        x += state.x - pinch.x
        y += state.y - pinch.y
        pinch.x = state.x
        pinch.y = state.y
        zoomTo(pinch.scale * state.distance / pinch.distance, state.x, state.y)
        event.preventDefault()
      } else if (drag) {
        var now = point(event)
        x = drag.imageX + now.x - drag.x
        y = drag.imageY + now.y - drag.y
        render()
        event.preventDefault()
      }
    })

    function end (event) {
      if (!pointers.has(event.pointerId)) return
      pointers.delete(event.pointerId)
      if (pinch && pointers.size < 2) {
        pinch = null
        announce()
      }
      if (pointers.size === 0) {
        drag = null
        viewport.classList.remove('app-v5-diagram__viewport--dragging')
      }
    }
    viewport.addEventListener('pointerup', end)
    viewport.addEventListener('pointercancel', end)

    function layout () {
      measure()
      render()
    }
    if (image.complete && image.naturalWidth) layout()
    else image.addEventListener('load', layout)
    if (window.ResizeObserver) new window.ResizeObserver(layout).observe(viewport)
    else window.addEventListener('resize', layout)
  }

  document.querySelectorAll('[data-module="app-diagram-zoom"]').forEach(init)
})()
