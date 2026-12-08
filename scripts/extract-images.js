//
// Extracts every figure from the design codes' source PDFs, at full quality.
//
// Reads the PDFs in app/data/Sources/ (not in git: they're large, so add them there first) and
// saves each figure as app/assets/images/design-codes/<design code>/figure-<number>.<ext>.
//
// For each figure it finds the caption ("Figure 20 …" or "Fig.84 …") and the drawn content next
// to it, then uses the best way to get that area out of the PDF:
//   1. embedded - one photo fills the area with no text over it: the image as it's stored in the
//      PDF (pdfimages -all), at its original resolution, as WebP at quality 85
//   2. vector   - a drawing with no photos in it: the page cut down to that area as SVG
//      (pdftocairo -svg)
//   3. render   - anything else (photos with labels, several photos together, drawings over
//      photos): the area drawn at 300 dpi (pdftoppm), as PNG if it has text in it, or else WebP
//      at quality 85
// Where the area found isn't right, FIGURE_OVERRIDES below sets it by hand. FIGURE_AREAS saves
// areas that aren't one captioned figure, such as two figures side by side.
//
// It also writes app/data/Sources/<design code>-extracted-figures.json: each figure's number,
// page, caption, file and how it was made, and the resolution of any photo in it, which the
// mapping files (app/data/Sources/<design code>-figures.csv) are checked against.
//
// Needs poppler (pdfimages, pdftocairo, pdftoppm, pdftotext) and webp (cwebp):
//   brew install poppler webp
//
// Run with: npm run images
//

const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync } = require('child_process')

const ROOT = path.join(__dirname, '..')
const SOURCES_DIR = path.join(ROOT, 'app', 'data', 'Sources')
const IMAGES_DIR = path.join(ROOT, 'app', 'assets', 'images', 'design-codes')

// Photos in a figure below this resolution, at the size they're printed in the PDF, are listed
// as low resolution
const LOW_PPI = 150
const RENDER_DPI = 300
const WEBP_QUALITY = 85
// An SVG bigger than this is drawn at 300 dpi instead
const MAX_SVG_BYTES = 1.5 * 1024 * 1024

// Each design code's PDFs, and how its captions start. Chatham Centre's volumes number their
// figures on from each other (Volume 3A starts at Fig.69), so the numbers don't clash.
const DESIGN_CODES = {
  'east-riding': {
    pdfs: ['East Riding Full Design Code - April 2025.pdf'],
    // Each PDF page is two printed pages side by side, and no figure crosses the middle
    spreads: true,
    caption: words => words[0] === 'Figure' && /^\d+$/.test(words[1]) ? { number: words[1], skip: 2 } : null
  },
  'chatham-centre': {
    pdfs: [
      'Chatham_Centre_Design_Code_SPD___Volume_1.pdf',
      'Chatham_Centre_Design_Code_SPD___Volume_2.pdf',
      'Chatham_Centre_Design_Code_SPD___Volume_3a.pdf',
      'Chatham_Centre_Design_Code_SPD___Volume_3b.pdf',
      'Chatham_Centre_Design_Code_SPD___Volume_3c.pdf'
    ],
    // "Fig.84 Chatham …", or "Fig." and the number apart. "(see Fig 75)" in the text has no dot.
    caption: words => {
      const joined = /^Fig\.(\d+)$/.exec(words[0])
      // Volume 1 writes "Fig.01"
      if (joined) return { number: String(Number(joined[1])), skip: 1 }
      if (words[0] === 'Fig.' && /^\d+$/.test(words[1])) return { number: String(Number(words[1])), skip: 2 }
      return null
    }
  },
  becontree: {
    pdfs: ['Becontree Estate SPD and Design Code - May 2026.pdf'],
    // Its drawings are stored as pictures with see-through masks, which come out on black when
    // saved as they're stored, so they're drawn from the page
    drawMasked: true,
    // "Fig. 19 Example of …", and now and then "fig. 24", "Fig 4." or "Fig.48". "(see Fig. 24)." in
    // the text doesn't start a line.
    caption: words => {
      const label = /^[Ff]ig\.?(\d+)?$/.exec(words[0])
      if (!label) return null
      if (label[1]) return { number: label[1], skip: 1 }
      const number = /^(\d+)[.:]?$/.exec(words[1] || '')
      return number ? { number: number[1], skip: 2 } : null
    }
  }
}

// Figures whose area or method is set by hand, by design code and figure number:
//   box: [left, top, width, height] in points from the top left of the page
//   method: 'embedded', 'vector' or 'render'
//   page: the PDF page the figure is on, where that isn't the caption's page
// Each was checked against the page: the area found missed part of the figure (one across both
// pages of a spread, or in parts with labels between them), took in something else, or wasn't
// found because a panel of text overlaps the figure.
const FIGURE_OVERRIDES = {
  'east-riding': {
    4: { box: [20, 85, 1145, 705] }, // the whole spread, labelled
    6: { page: 9, box: [30, 75, 1135, 740] }, // the flow charts overleaf
    16: { box: [700, 260, 455, 270] }, // the drawing, with the note over its corner
    17: { box: [30, 220, 515, 320] },
    18: { box: [655, 220, 500, 315] },
    20: { box: [680, 92, 445, 586] }, // before and after
    23: { box: [635, 85, 520, 358] }, // with the note that overlaps it, as the spreadsheet had
    29: { box: [30, 471, 515, 278] }, // with the whole note that overlaps it
    32: { box: [645, 165, 515, 430] },
    33: { box: [30, 105, 1125, 683] }, // across the spread
    38: { box: [651, 60, 503, 630] },
    40: { box: [650, 418, 500, 288] },
    49: { box: [662, 75, 465, 624] }, // top and bottom
    50: { box: [650, 75, 465, 582] }, // all three carriageways
    57: { box: [650, 515, 505, 205] },
    58: { box: [40, 78, 1115, 610] }, // across the spread
    55: { box: [655, 245, 499, 442] }, // without the parking bay table above it
    59: { box: [650, 68, 492, 662] }, // every boundary
    69: { box: [651, 96, 503, 299] } // with its labels on the right
  },
  'chatham-centre': {
    83: { box: [306, 188, 486, 350] }, // the map, without Fig.82's street elevations above it
    87: { box: [555, 88, 286.5, 154] }, // without the tab at the top of the page
    88: { box: [96, 423, 405, 108] }, // without its caption
    96: { box: [313, 228, 463, 309] }, // without the text above it
    109: { box: [45, 100, 770, 440] }, // the map and its key
    112: { box: [54, 104, 750, 410] }, // every street section, and the plan of where they are
    113: { box: [300, 95, 514, 400] }, // both frontages
    141: { box: [29, 74, 512, 216] }, // without the column of text beside it
    142: { box: [55.5, 48, 742, 492] }, // without the tab at the edge of the page
    146: { box: [322, 229, 463, 295] } // without the text above it
  },
  becontree: {
    23: { box: [1225, 630, 262, 272] }, // the corner, which was taken for Fig. 22 (its caption is beside it)
    55: { box: [828, 185, 757, 465] } // both non-compliant plots, without Fig. 54's rear plot
  }
}

// Areas of a page to save that aren't one captioned figure: two figures side by side, or part of
// a page with figures, photos and text together. The Becontree spreadsheet shows these for its
// rules, so they're saved as figure-<name> for the mapping file to use.
//   page: the PDF page, box: [left, top, width, height] in points, caption: what's in it
const FIGURE_AREAS = {
  becontree: {
    '31-32': { page: 41, box: [450, 250, 1130, 506], caption: 'Single entrance front garden, and shared entrance front garden' },
    '37-38': { page: 46, box: [440, 262, 1142, 482], caption: 'Roof alteration and solar array on semi-detached homes, and on corner homes' },
    '41-42': { page: 50, box: [455, 230, 1126, 495], caption: 'One storey and two storey rear extension alteration zoning' },
    '50-51': { page: 59, box: [455, 280, 1130, 345], caption: 'Corner green outside the curtilage of your property with front-facing entrances, and inside it with side-facing entrances' },
    '52-53': { page: 60, box: [55, 130, 795, 395], caption: 'Corner green with front-facing entrances, and with side-facing entrances' },
    'page-31': { page: 31, box: [30, 100, 1555, 810], caption: 'Illustrative eaves detail, precedents and suggested materials palette' },
    'page-35': { page: 35, box: [455, 135, 1127, 765], caption: 'Single entrance porch detail, precedents and suggested material palette' },
    'page-42': { page: 42, box: [30, 95, 1555, 815], caption: 'Example front garden layouts, permeable surface detail, permeable surfacing materials and precedents' },
    'page-43': { page: 43, box: [980, 105, 600, 795], caption: 'Example routing of EV charging cables, and precedents' },
    'page-47-precedents': { page: 47, box: [1015, 132, 568, 395], caption: 'Dormer precedents' },
    'page-47-materials': { page: 47, box: [672, 715, 230, 140], caption: 'Zinc and integrated solar panels, from the suggested material palette' },
    'page-65': { page: 65, box: [595, 530, 370, 295], caption: 'Site development checklist: access to an infill site' }
  }
}

// ---- Running the poppler tools ----

function run (command, args, options = {}) {
  return execFileSync(command, args, { maxBuffer: 512 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'], ...options })
}

function checkTools () {
  for (const tool of ['pdfimages', 'pdftocairo', 'pdftoppm', 'pdftotext', 'cwebp']) {
    try {
      run('which', [tool])
    } catch (error) {
      console.error(`${tool} isn't installed. Install it with: brew install poppler webp`)
      process.exit(1)
    }
  }
}

// ---- Reading the PDF's text: captions and where the words are ----

const decode = text => text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
const boxOf = attributes => {
  const value = name => Number(new RegExp(`${name}="([\\d.-]+)"`).exec(attributes)[1])
  return { x0: value('xMin'), y0: value('yMin'), x1: value('xMax'), y1: value('yMax') }
}

// Every page's size and its words, grouped into lines and blocks, in points from the top left
function readText (pdf) {
  const xhtml = run('pdftotext', ['-bbox-layout', pdf, '-']).toString()
  return xhtml.split('<page ').slice(1).map((pageXml, index) => {
    const size = /width="([\d.]+)" height="([\d.]+)"/.exec(pageXml)
    const blocks = pageXml.split('<block ').slice(1).map(blockXml => ({
      lines: blockXml.split('<line ').slice(1).map(lineXml => {
        const words = [...lineXml.matchAll(/<word ([^>]*)>([^<]*)<\/word>/g)]
          .map(match => ({ ...boxOf(match[1]), text: decode(match[2]) }))
        return { ...boxOf(lineXml), words }
      })
    }))
    const words = blocks.flatMap(block => block.lines.flatMap(line => line.words))
    return {
      number: index + 1,
      width: Number(size[1]),
      height: Number(size[2]),
      blocks,
      words,
      text: words.map(word => word.text).join(' ')
    }
  })
}

// The captions on a page: the line that starts with the figure's label, and the lines straight
// under it that line up with it
function findCaptions (page, captionOf) {
  const captions = []
  for (const block of page.blocks) {
    block.lines.forEach((line, index) => {
      const label = captionOf(line.words.map(word => word.text))
      if (!label) return
      const lines = [line]
      for (let next = index + 1; next < block.lines.length && lines.length < 4; next++) {
        const candidate = block.lines[next]
        const previous = lines[lines.length - 1]
        const height = previous.y1 - previous.y0
        if (candidate.y0 - previous.y1 > height * 0.6 || Math.abs(candidate.x0 - line.x0) > 3) break
        if (captionOf(candidate.words.map(word => word.text))) break
        lines.push(candidate)
      }
      const text = [line.words.slice(label.skip), ...lines.slice(1).map(item => item.words)]
        .flat().map(word => word.text).join(' ').replace(/\s+/g, ' ').trim()
      captions.push({
        number: label.number,
        text,
        box: {
          x0: Math.min(...lines.map(item => item.x0)),
          y0: line.y0,
          x1: Math.max(...lines.map(item => item.x1)),
          y1: lines[lines.length - 1].y1
        },
        // A caption on its own is a short block; a mention in the text is part of a paragraph
        paragraph: block.lines.length > lines.length + 2
      })
    })
  }
  return captions
}

// ---- Finding what's drawn on the page ----

const SCAN_DPI = 48
const pt = px => px * 72 / SCAN_DPI
const px = value => Math.round(value * SCAN_DPI / 72)

function readPgm (file) {
  const data = fs.readFileSync(file)
  // "P5\n<width> <height>\n255\n" then a byte for each pixel
  const header = /^P5\s+(\d+)\s+(\d+)\s+(\d+)\s/.exec(data.toString('latin1', 0, 40))
  return { width: Number(header[1]), height: Number(header[2]), pixels: data.subarray(header[0].length) }
}

// The areas of the page with something drawn in them (not text), as boxes in points. The page is
// drawn small in grey, the words are blanked out, and what's left is joined up where it's close.
function drawnAreas (pdf, page, workDir) {
  const prefix = path.join(workDir, `scan-${page.number}`)
  run('pdftoppm', ['-gray', '-r', String(SCAN_DPI), '-f', String(page.number), '-l', String(page.number), '-singlefile', pdf, prefix])
  const { width, height, pixels } = readPgm(prefix + '.pgm')
  fs.rmSync(prefix + '.pgm')

  // The page's background is its commonest shade
  const counts = new Array(256).fill(0)
  for (const value of pixels) counts[value]++
  const background = counts.indexOf(Math.max(...counts))
  const ink = new Uint8Array(width * height)
  for (let i = 0; i < ink.length; i++) ink[i] = Math.abs(pixels[i] - background) > 12 ? 1 : 0
  for (const word of page.words) {
    for (let y = Math.max(0, px(word.y0) - 1); y < Math.min(height, px(word.y1) + 1); y++) {
      for (let x = Math.max(0, px(word.x0) - 1); x < Math.min(width, px(word.x1) + 1); x++) ink[y * width + x] = 0
    }
  }

  // Join up parts within 6 points of each other (a gap between photos in a grid, say)
  const reach = px(6)
  const grown = new Uint8Array(ink.length)
  const across = new Uint8Array(ink.length)
  for (let y = 0; y < height; y++) {
    let last = -Infinity
    for (let x = 0; x < width; x++) if (ink[y * width + x]) last = x; else if (x - last <= reach) across[y * width + x] = 1
    last = Infinity
    for (let x = width - 1; x >= 0; x--) if (ink[y * width + x]) last = x; else if (last - x <= reach) across[y * width + x] = 1
    for (let x = 0; x < width; x++) if (ink[y * width + x]) across[y * width + x] = 1
  }
  for (let x = 0; x < width; x++) {
    let last = -Infinity
    for (let y = 0; y < height; y++) if (across[y * width + x]) last = y; else if (y - last <= reach) grown[y * width + x] = 1
    last = Infinity
    for (let y = height - 1; y >= 0; y--) if (across[y * width + x]) last = y; else if (last - y <= reach) grown[y * width + x] = 1
    for (let y = 0; y < height; y++) if (across[y * width + x]) grown[y * width + x] = 1
  }

  // Each joined-up area, with the box round what's actually drawn in it, how much of that box is
  // drawn on, and how much of the drawing is one flat shade (a coloured panel behind text is)
  const seen = new Uint8Array(grown.length)
  const areas = []
  for (let start = 0; start < grown.length; start++) {
    if (!grown[start] || seen[start]) continue
    const stack = [start]
    seen[start] = 1
    const shades = new Map()
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity; let inked = 0
    while (stack.length) {
      const i = stack.pop()
      const x = i % width
      const y = (i - x) / width
      if (ink[i]) {
        inked++
        shades.set(pixels[i], (shades.get(pixels[i]) || 0) + 1)
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (j >= 0 && j < grown.length && grown[j] && !seen[j]) { seen[j] = 1; stack.push(j) }
      }
    }
    if (!inked) continue
    const box = { x0: pt(x0), y0: pt(y0), x1: pt(x1 + 1), y1: pt(y1 + 1) }
    const cells = (x1 - x0 + 1) * (y1 - y0 + 1)
    areas.push({
      ...box,
      area: (box.x1 - box.x0) * (box.y1 - box.y0),
      filled: inked / cells,
      flat: Math.max(...shades.values()) / inked
    })
  }
  return areas
}

const overlap = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0))
const union = (a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) })
const gapBetween = (a, b) => Math.max(0, a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1)
const intersects = (a, b) => overlap(a.x0, a.x1, b.x0, b.x1) > 0.5 && overlap(a.y0, a.y1, b.y0, b.y1) > 0.5
const areaOf = box => (box.x1 - box.x0) * (box.y1 - box.y0)
const covered = (inner, outer) => overlap(inner.x0, inner.x1, outer.x0, outer.x1) * overlap(inner.y0, inner.y1, outer.y0, outer.y1) / Math.max(areaOf(inner), 1)

// Pieces of a figure that are up to this far apart are joined into it
const JOIN = 35

// A map's scale bar and north arrow can sit level with its caption, under the map. A drawn area
// that's mostly above the caption but reaches down beside it is cut off at the caption's top.
function clipTo (caption, area) {
  const c = caption.box
  if (area.y0 < c.y0 - 40 && area.y1 > c.y0 && area.y1 <= c.y1 + 40) return { ...area, y1: c.y0 - 1 }
  return area
}

// The figure above each caption. It starts from what's drawn just above the caption, then takes
// in what's drawn close by, until it would reach another caption or figure, a paragraph of text,
// a coloured panel of text, or (on a two-page spread) the other page.
function figureAreas (page, captions, areas, spreads) {
  // Body text: blocks of several lines with several words on each. A rotated label comes out as
  // many short lines of a word or two, so it isn't one.
  const paragraphs = page.blocks
    .filter(block => {
      const words = block.lines.reduce((sum, line) => sum + line.words.length, 0)
      return block.lines.length >= 3 && words >= 20 && words / block.lines.length >= 3.5
    })
    .map(block => ({
      x0: Math.min(...block.lines.map(line => line.x0)),
      y0: Math.min(...block.lines.map(line => line.y0)),
      x1: Math.max(...block.lines.map(line => line.x1)),
      y1: Math.max(...block.lines.map(line => line.y1))
    }))
  const wordsIn = box => page.words.filter(word => covered(word, box) > 0.5)
  const usable = areas.filter(area => {
    // The page's header band and the tabs down its side
    if (area.y1 < 50 || (area.x1 - area.x0 < 25 && area.y1 - area.y0 > 100)) return false
    // A coloured panel with text on it
    const words = wordsIn(area)
    const textShare = words.reduce((sum, word) => sum + areaOf(word), 0) / area.area
    if (area.filled > 0.6 && area.flat > 0.6 && words.length >= 12 && textShare > 0.05) return false
    return area.area >= 40
  })
  const spine = page.width / 2
  const side = box => !spreads || page.width < page.height ? 0 : (box.x1 <= spine + 2 ? -1 : box.x0 >= spine - 2 ? 1 : 0)

  const owner = new Map()
  const results = captions.map(caption => {
    const c = caption.box
    const reach = Math.max(c.x1 - c.x0, 120)
    const seedsWithin = limit => usable.filter(area => !owner.has(area) &&
      clipTo(caption, area).y1 <= c.y0 + 4 && c.y0 - clipTo(caption, area).y1 <= limit &&
      overlap(area.x0, area.x1, c.x0 - 5, c.x0 + reach) > 0)
    let seeds = seedsWithin(45)
    if (!seeds.length) seeds = seedsWithin(90)
    // Only the seeds as near as the nearest one, give or take
    const nearest = Math.min(...seeds.map(area => c.y0 - clipTo(caption, area).y1))
    seeds = seeds.filter(area => c.y0 - clipTo(caption, area).y1 <= nearest + 15)
    if (!seeds.length) return { caption, box: null }
    seeds.forEach(area => owner.set(area, caption))
    const box = seeds.map(area => clipTo(caption, area)).reduce((all, area) => union(all, area))
    return { caption, box, side: side(box) }
  })

  const allowed = (result, merged) => {
    if (merged.y1 > result.caption.box.y0 + 4) return false
    if (spreads && result.side && side(merged) !== result.side) return false
    if (captions.some(caption => caption !== result.caption && intersects(merged, caption.box))) return false
    if (results.some(other => other !== result && other.box && intersects(merged, other.box))) return false
    if (paragraphs.some(paragraph => covered(paragraph, merged) > 0.3)) return false
    return true
  }
  let changed = true
  while (changed) {
    changed = false
    for (const result of results) {
      if (!result.box) continue
      for (const area of usable) {
        if (owner.has(area) || gapBetween(area, result.box) > JOIN) continue
        const merged = union(result.box, clipTo(result.caption, area))
        if (!allowed(result, merged)) continue
        result.box = merged
        owner.set(area, result.caption)
        changed = true
      }
    }
  }
  // Take in the labels round each figure: short pieces of text close to it that aren't body
  // text, a caption, or part of another figure
  const inParagraph = word => paragraphs.some(paragraph => covered(word, paragraph) > 0.5)
  // A line of body text has more words on it than a label does
  const longLines = page.blocks.flatMap(block => block.lines).filter(line => line.words.length >= 7)
  const labels = page.words.filter(word => !inParagraph(word) && word.y0 > 48 && word.y1 < page.height - 35 &&
    !longLines.some(line => line.words.includes(word)) &&
    !captions.some(caption => covered(word, caption.box) > 0.5))
  for (const result of results) {
    if (!result.box) continue
    let grew = true
    while (grew) {
      grew = false
      for (const word of labels) {
        if (covered(word, result.box) > 0.9 || gapBetween(word, result.box) > 14) continue
        const merged = union(result.box, word)
        if (!allowed(result, merged)) continue
        result.box = merged
        grew = true
      }
    }
  }

  // Keep clear of the page's header, and of the tab down the outer edge of a spread
  for (const result of results) {
    if (!result.box) continue
    result.box.y0 = Math.max(result.box.y0, 48)
    if (spreads && page.width > page.height) result.box.x1 = Math.min(result.box.x1, page.width - 36)
  }
  return results
}

// ---- The photos on a page, and where they're placed ----

// The photos drawn on the page, from its SVG: each one's size in pixels and its box in points
function placedImages (svg) {
  const sizes = new Map()
  for (const match of svg.matchAll(/<image id="([^"]+)" x="[^"]*" y="[^"]*" width="(\d+)" height="(\d+)"/g)) {
    sizes.set(match[1], { width: Number(match[2]), height: Number(match[3]) })
  }
  const placed = []
  for (const match of svg.matchAll(/<use xlink:href="#([^"]+)"([^>]*)\/>/g)) {
    const size = sizes.get(match[1])
    // Uses with a filter make the photo's see-through mask, not the photo itself
    if (!size || /filter=/.test(match[2])) continue
    const transform = /transform="matrix\(([^)]*)\)"/.exec(match[2])
    const [a, b, c, d, e, f] = (transform ? transform[1] : '1,0,0,1,0,0').split(',').map(Number)
    const corners = [[0, 0], [size.width, 0], [0, size.height], [size.width, size.height]]
      .map(([x, y]) => [a * x + c * y + e, b * x + d * y + f])
    const xs = corners.map(corner => corner[0])
    const ys = corners.map(corner => corner[1])
    placed.push({
      ...size,
      x0: Math.min(...xs),
      y0: Math.min(...ys),
      x1: Math.max(...xs),
      y1: Math.max(...ys),
      // The resolution it's printed at
      ppi: size.width / ((Math.max(...xs) - Math.min(...xs)) / 72),
      // Drawn the way it's stored: not turned or flipped
      upright: Math.abs(b) < 1e-6 && Math.abs(c) < 1e-6 && a > 0 && d > 0
    })
  }
  return placed
}

// The page's images as stored in the PDF, with their sizes, from pdfimages -list
function storedImages (pdf, pageNumber) {
  return run('pdfimages', ['-list', '-f', String(pageNumber), '-l', String(pageNumber), pdf]).toString()
    .split('\n').slice(2).filter(Boolean).map(line => line.trim().split(/\s+/))
    .map(columns => ({
      number: Number(columns[1]),
      type: columns[2],
      width: Number(columns[3]),
      height: Number(columns[4]),
      color: columns[5],
      encoding: columns[8]
    }))
}

// ---- Saving a figure ----

function hasText (page, box, caption) {
  return page.words.some(word => !intersects(word, caption.box) &&
    overlap(word.x0, word.x1, box.x0, box.x1) > (word.x1 - word.x0) * 0.5 &&
    overlap(word.y0, word.y1, box.y0, box.y1) > (word.y1 - word.y0) * 0.5)
}

function chooseMethod (box, images, textInside) {
  const inside = images.filter(image => intersects(image, box) &&
    overlap(image.x0, image.x1, box.x0, box.x1) * overlap(image.y0, image.y1, box.y0, box.y1) > 25)
  if (!inside.length) return { method: 'vector', inside }
  const area = (box.x1 - box.x0) * (box.y1 - box.y0)
  if (inside.length === 1 && !textInside && inside[0].upright) {
    const image = inside[0]
    const shared = overlap(image.x0, image.x1, box.x0, box.x1) * overlap(image.y0, image.y1, box.y0, box.y1)
    const imageArea = (image.x1 - image.x0) * (image.y1 - image.y0)
    // The photo fills the figure, and isn't cut down much by the page
    if (shared / area > 0.92 && shared / imageArea > 0.85) return { method: 'embedded', inside }
  }
  return { method: 'render', inside }
}

function saveWebp (input, output) {
  run('cwebp', ['-quiet', '-q', String(WEBP_QUALITY), '-metadata', 'icc', input, '-o', output])
}

// The figure as the image stored in the PDF. Returns false if that can't be done.
function saveEmbedded (pdf, page, image, output, workDir, drawMasked) {
  const all = storedImages(pdf, page.number)
  const stored = all.filter(item => item.type === 'image' &&
    item.width === image.width && item.height === image.height)
  if (stored.length !== 1 || !['rgb', 'icc', 'gray'].includes(stored[0].color)) return false
  // A picture with a see-through mask (listed straight after it) loses it, so where a design
  // code's masks hide part of the picture, it's drawn from the page instead
  const next = all[all.indexOf(stored[0]) + 1]
  if (drawMasked && next && next.type === 'smask') return false
  const prefix = path.join(workDir, `embedded-${page.number}`)
  run('pdfimages', ['-all', '-f', String(page.number), '-l', String(page.number), pdf, prefix])
  const file = fs.readdirSync(workDir).find(name => name.startsWith(path.basename(prefix) + '-') &&
    new RegExp(`-${String(stored[0].number).padStart(3, '0')}\\.(jpg|png|tif)$`).test(name))
  if (!file) return false
  try {
    saveWebp(path.join(workDir, file), output)
  } catch (error) {
    return false
  }
  return true
}

function saveVector (pdf, page, box, output, workDir) {
  const file = path.join(workDir, `vector-${page.number}.svg`)
  run('pdftocairo', ['-svg', '-r', String(RENDER_DPI), '-f', String(page.number), '-l', String(page.number), pdf, file])
  const width = box.x1 - box.x0
  const height = box.y1 - box.y0
  const svg = fs.readFileSync(file, 'utf8').replace(/<svg ([^>]*)>/, (tag, attributes) => '<svg ' + attributes
    .replace(/width="[^"]*"/, `width="${width.toFixed(2)}pt"`)
    .replace(/height="[^"]*"/, `height="${height.toFixed(2)}pt"`)
    .replace(/viewBox="[^"]*"/, `viewBox="${box.x0.toFixed(2)} ${box.y0.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)}"`) + '>')
  // Masks and filters (see-through effects) aren't drawn the same in every browser
  if (Buffer.byteLength(svg) > MAX_SVG_BYTES || /<mask|filter="/.test(svg)) return false
  fs.writeFileSync(output, svg)
  return true
}

function saveRender (pdf, page, box, output, asPng, workDir) {
  const scale = RENDER_DPI / 72
  const prefix = path.join(workDir, `render-${page.number}`)
  run('pdftoppm', ['-png', '-r', String(RENDER_DPI), '-f', String(page.number), '-l', String(page.number), '-singlefile',
    '-x', String(Math.floor(box.x0 * scale)), '-y', String(Math.floor(box.y0 * scale)),
    '-W', String(Math.ceil((box.x1 - box.x0) * scale)), '-H', String(Math.ceil((box.y1 - box.y0) * scale)), pdf, prefix])
  if (asPng) fs.copyFileSync(prefix + '.png', output)
  else saveWebp(prefix + '.png', output)
  fs.rmSync(prefix + '.png')
}

// The page number printed at the foot of the page, on the same side as the figure (each of East
// Riding's PDF pages is two printed pages, numbered in their outer corners), which the design
// codes' rules cite
function printedPage (page, box) {
  // Becontree's pages say "Page 34" in a tab at the foot
  const labelled = page.words.findIndex((word, index) => word.text === 'Page' && /^\d{1,3}$/.test((page.words[index + 1] || {}).text) && word.y0 > page.height - 45)
  if (labelled >= 0) return Number(page.words[labelled + 1].text)
  const numbers = page.words.filter(word => /^\d{1,3}$/.test(word.text) && word.y0 > page.height - 45)
  if (!numbers.length) return null
  const middle = (box.x0 + box.x1) / 2
  const sameSide = numbers.filter(word => page.width < page.height || ((word.x0 + word.x1) / 2 < page.width / 2) === (middle < page.width / 2))
  const pick = (sameSide.length ? sameSide : numbers)
    .sort((a, b) => Math.abs((a.x0 + a.x1) / 2 - middle) - Math.abs((b.x0 + b.x1) / 2 - middle))[0]
  return Number(pick.text)
}

// ---- Each design code ----

function extract (code, config) {
  const outputDir = path.join(IMAGES_DIR, code)
  fs.mkdirSync(outputDir, { recursive: true })
  // Only this script's files: the images from the spreadsheet (figure-<hash>) stay where they are
  for (const name of fs.readdirSync(outputDir)) {
    if (/^figure-(\d+(-\d+)?|page-\d+(-[a-z]+)?)\.(webp|png|svg)$/.test(name)) fs.rmSync(path.join(outputDir, name))
  }
  const figures = []
  const notFound = []
  for (const file of config.pdfs) {
    const pdf = path.join(SOURCES_DIR, file)
    if (!fs.existsSync(pdf)) {
      console.warn(`  missing ${file}: add it to app/data/Sources/`)
      continue
    }
    console.log(`  ${file}`)
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'figures-'))
    try {
      const pages = readText(pdf)
      const overrides = FIGURE_OVERRIDES[code] || {}
      const photos = new Map()
      const photosOn = page => {
        if (!photos.has(page.number)) {
          const svgFile = path.join(workDir, `page-${page.number}.svg`)
          run('pdftocairo', ['-svg', '-f', String(page.number), '-l', String(page.number), pdf, svgFile])
          photos.set(page.number, placedImages(fs.readFileSync(svgFile, 'utf8')))
          fs.rmSync(svgFile)
        }
        return photos.get(page.number)
      }
      // Saves the figure in this box, the best way for what's in it
      const save = (figurePage, box, caption, name, forced) => {
        const textInside = hasText(figurePage, box, caption)
        const chosen = chooseMethod(box, photosOn(figurePage), textInside)
        let method = forced || chosen.method
        const base = path.join(outputDir, `figure-${name}`)
        let output
        if (method === 'embedded') {
          output = base + '.webp'
          if (!chosen.inside.length || !saveEmbedded(pdf, figurePage, chosen.inside[0], output, workDir, config.drawMasked)) method = 'render'
        }
        if (method === 'vector') {
          output = base + '.svg'
          if (!saveVector(pdf, figurePage, box, output, workDir)) method = 'render'
        }
        if (method === 'render') {
          output = base + (textInside ? '.png' : '.webp')
          saveRender(pdf, figurePage, box, output, textInside, workDir)
        }
        const lowest = chosen.inside.length ? Math.round(Math.min(...chosen.inside.map(image => image.ppi))) : null
        return {
          number: name,
          pdf: file,
          'pdf-page': figurePage.number,
          page: printedPage(figurePage, box),
          caption: caption.text,
          method,
          box: [box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0].map(value => Math.round(value * 10) / 10),
          image: path.relative(path.join(ROOT, 'app', 'assets'), output).replace(/^images/, '/public/images'),
          bytes: fs.statSync(output).size,
          ...(lowest !== null ? { 'lowest-photo-ppi': lowest, 'low-resolution': lowest < LOW_PPI } : {})
        }
      }
      for (const page of pages) {
        const captions = findCaptions(page, config.caption)
        if (!captions.length) continue
        const areas = drawnAreas(pdf, page, workDir)

        for (const result of figureAreas(page, captions, areas, config.spreads)) {
          const { caption } = result
          const override = overrides[caption.number]
          // A figure can be on another page from its caption ("Figure 6 (overleaf)")
          const figurePage = override && override.page ? pages[override.page - 1] : page
          const box = override && override.box
            ? { x0: override.box[0], y0: override.box[1], x1: override.box[0] + override.box[2], y1: override.box[1] + override.box[3] }
            : result.box
          if (!box) {
            if (!caption.paragraph) notFound.push({ number: caption.number, pdf: file, 'pdf-page': page.number, caption: caption.text, 'caption-box': [caption.box.x0, caption.box.y0, caption.box.x1 - caption.box.x0, caption.box.y1 - caption.box.y0].map(Math.round) })
            continue
          }
          // A figure found twice (its caption, and a mention in the text) keeps the better one
          const existing = figures.find(figure => figure.number === caption.number)
          if (existing && (caption.paragraph || !existing.paragraph)) continue
          if (existing) figures.splice(figures.indexOf(existing), 1)

          figures.push({ ...save(figurePage, box, caption, caption.number, override && override.method), paragraph: caption.paragraph, ...(override ? { override: true } : {}) })
        }
      }
      // The areas set by hand that aren't one captioned figure
      for (const [name, area] of Object.entries(FIGURE_AREAS[code] || {})) {
        const page = pages[area.page - 1]
        const box = { x0: area.box[0], y0: area.box[1], x1: area.box[0] + area.box[2], y1: area.box[1] + area.box[3] }
        // No caption of its own: an empty one, off the page, so none of its text is left out
        const caption = { text: area.caption, box: { x0: -10, y0: -10, x1: -9, y1: -9 } }
        figures.push({ ...save(page, box, caption, name), area: true })
      }
    } finally {
      fs.rmSync(workDir, { recursive: true, force: true })
    }
  }
  figures.sort((a, b) => (parseInt(a.number) || 9999) - (parseInt(b.number) || 9999) || a.number.localeCompare(b.number))
  figures.forEach(figure => delete figure.paragraph)
  // Figures in an area of two figures ('37-38') count as found
  const inAreas = Object.keys(FIGURE_AREAS[code] || {}).flatMap(name => name.split('-'))
  const missed = notFound.filter(item => !figures.some(figure => figure.number === item.number) && !inAreas.includes(item.number))
    .filter((item, index, all) => all.findIndex(other => other.number === item.number) === index)
  fs.writeFileSync(path.join(SOURCES_DIR, `${code}-extracted-figures.json`), JSON.stringify(figures, null, 2) + '\n')
  fs.writeFileSync(path.join(SOURCES_DIR, `${code}-figures-not-found.json`), JSON.stringify(missed, null, 2) + '\n')
  return { figures, missed }
}

function main () {
  checkTools()
  const only = process.argv[2]
  for (const [code, config] of Object.entries(DESIGN_CODES)) {
    if (only && only !== code) continue
    console.log(code)
    const { figures, missed } = extract(code, config)
    const by = method => figures.filter(figure => figure.method === method).length
    console.log(`  ${figures.length} figures: ${by('embedded')} photos as stored, ${by('vector')} SVG, ${by('render')} drawn at ${RENDER_DPI} dpi`)
    if (missed.length) console.log(`  not found (add them to FIGURE_OVERRIDES): ${missed.map(item => item.number).join(', ')}`)
    const low = figures.filter(figure => figure['low-resolution'])
    if (low.length) console.log(`  low resolution in the PDF: ${low.map(figure => `figure ${figure.number} (${figure['lowest-photo-ppi']} ppi)`).join(', ')}`)
  }
}

main()
