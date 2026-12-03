//
// Review pages, outside the prototype's versions, for checking data before it is used.
//
// /review/figure-check: the six rules whose spreadsheet image cites a page but no figure number,
// or a page with more than one figure, so the figure extracted from the PDF was matched by
// looking. Each was checked again by reading the PDF's caption under the figure, and checking
// that its number fits between the figures before and after it.
//

const fs = require('fs')
const path = require('path')
const govukPrototypeKit = require('govuk-prototype-kit')

const router = govukPrototypeKit.requests.setupRouter('/review')

const SOURCES = path.join(__dirname, '..', 'data', 'Sources')

// The figure mapping (app/data/Sources/<design code>-figures.csv), by figure number
function mappingFor (code) {
  const text = fs.readFileSync(path.join(SOURCES, `${code}-figures.csv`), 'utf8')
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i++ } else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === ',') { row.push(field); field = '' } else if (char === '\n') { row.push(field); rows.push(row); row = []; field = '' } else field += char
  }
  const [header, ...lines] = rows
  return lines.map(line => Object.fromEntries(header.map((name, index) => [name, line[index]])))
}

// What was checked for each: the caption as the PDF prints it, where it is, and the figures
// either side. Pages are the design code's own page numbers.
const CHECKS = [
  {
    designCode: 'East Riding Design Code',
    mapping: 'east-riding',
    slug: 'east-riding',
    number: '35',
    pdfCaption: 'Figure 35 Public open space character in different places',
    where: 'PDF page 36 (printed page 66), under the three drawings on the right of the spread',
    before: 'Figure 34, on the same page, under the three round photos on the left. Figure 33 is on PDF page 35.',
    after: 'Figure 36, on PDF page 38',
    why: 'The spreadsheet cited PDF page 36 with no figure number. The page has Figures 34 and 35. The spreadsheet image is the "formal space: town centre" drawing, the first panel of Figure 35. Figure 34 is photos.',
    rules: ['5.5.2-1']
  },
  {
    designCode: 'Chatham Centre Design Code',
    mapping: 'chatham-centre',
    slug: 'medway',
    number: '88',
    pdfCaption: 'Fig.88 Indicative Chatham Cross street elevation',
    where: 'Page 94 (Volume 3a, PDF page 25), under the street elevation at the bottom left',
    before: 'Figure 87, on page 93',
    after: 'Figure 89, on the same page, under the plot layout on the right. Figure 90 is on page 95.',
    why: 'The spreadsheet cited page 94 with no figure number. The page has Figures 88 and 89. The spreadsheet image is the street elevation with "Min 2m width", which is Figure 88.',
    rules: ['3.3.67', '3.3.68', '3.3.69', '3.3.70', '3.3.71', '3.3.72', '3.3.73', '3.3.74', '3.3.75']
  },
  {
    designCode: 'Chatham Centre Design Code',
    mapping: 'chatham-centre',
    slug: 'medway',
    number: '105',
    pdfCaption: 'Fig.105 Urban Avenues Public Comments',
    where: 'Page 115 (Volume 3b, PDF page 24), under the aerial photo with comment notes',
    before: 'Figure 104, on the same page, under the street elevations above it',
    after: 'Figure 106, on page 119',
    why: 'The spreadsheet cited page 115 with no figure number. The page has Figures 104 and 105. The spreadsheet image is the aerial photo with comments, Figure 105. Its crop also takes in the "Fig.104" caption above it, which is why it looked like Figure 104.',
    rules: ['3.5.13', '3.5.14', '3.5.20', '3.5.21', '3.5.30', '3.5.31', '3.5.33', '3.5.36', '3.5.41']
  },
  {
    designCode: 'Chatham Centre Design Code',
    mapping: 'chatham-centre',
    slug: 'medway',
    number: '109',
    pdfCaption: 'Fig.109 Urban Avenues Illustrative Plantings Plan',
    where: 'Page 123 (Volume 3b, PDF page 32), under the map, the only figure on the page',
    before: 'Figure 108, on page 121',
    after: 'Figure 110, on page 124',
    why: 'The spreadsheet cited page 123 with no figure number. Figure 109 is the only figure on that page, and the spreadsheet image is the same planting map.',
    rules: ['3.5.57', '3.5.58', '3.5.60']
  },
  {
    designCode: 'Chatham Centre Design Code',
    mapping: 'chatham-centre',
    slug: 'medway',
    number: '115',
    pdfCaption: 'Fig.115 Street Section with Spill Out Area',
    where: 'Page 130 (Volume 3b, PDF page 39), under the left-hand street section',
    before: 'Figure 114, on page 129',
    after: 'Figure 116, on the same page, under the right-hand street section ("Privacy Strip")',
    why: 'The spreadsheet cited page 130 with no figure number. The page has Figures 115 and 116. The spreadsheet image shows "Mixed-use Frontage" and "Spill Out Area", which are in Figure 115.',
    rules: ['3.5.89', '3.5.90']
  },
  {
    designCode: 'Chatham Centre Design Code',
    mapping: 'chatham-centre',
    slug: 'medway',
    number: '124',
    pdfCaption: 'Fig.124 Illustrative Street Elevation',
    where: 'Page 144 (Volume 3c, PDF page 17), under the street elevation at the top',
    before: 'Figure 123, on page 141',
    after: 'Figure 125, on the same page, under the plot drawing below it. Figure 126 is on page 145.',
    why: 'The spreadsheet cited page 144 with no figure number. The page has Figures 124 and 125. The spreadsheet image is part of the street elevation, with "Backland Plots" and "Max 10m", which is Figure 124.',
    rules: ['3.6.61', '3.6.62', '3.6.63', '3.6.65', '3.6.70', '3.6.73']
  }
]

router.get('/figure-check', (req, res) => {
  const mappings = {}
  const checks = CHECKS.map(check => {
    mappings[check.mapping] = mappings[check.mapping] || mappingFor(check.mapping)
    const rows = mappings[check.mapping].filter(row => row['figure-number'] === check.number && row['image-source'] === 'extracted from PDF')
    const image = fs.readdirSync(path.join(__dirname, '..', 'assets', 'images', 'design-codes', check.mapping))
      .find(file => new RegExp(`^figure-${check.number}\\.(webp|png|svg)$`).test(file))
    return {
      ...check,
      src: image ? `/public/images/design-codes/${check.mapping}/${image}` : '',
      caption: (rows[0] || {}).caption || '',
      alt: (rows[0] || {})['alt-text'] || '',
      rules: check.rules.map(reference => ({
        reference,
        mapped: rows.some(row => row['rule-reference'] === reference),
        href: `/v5/design-code/${check.slug}/${reference}`
      })),
      // Rules that cite the figure by number in the spreadsheet, so weren't part of this check
      others: rows.map(row => row['rule-reference']).filter(reference => !check.rules.includes(reference))
    }
  })
  res.render('review/figure-check', { checks })
})
