//
// For guidance on how to create routes see:
// https://prototype-kit.service.gov.uk/docs/create-routes
//
// Each version of the prototype has its own routes file in app/routes/,
// mounted under its own path (for example /v2). Load each one here.
//

require('./routes/v2')
require('./routes/v3')
require('./routes/v4')
require('./routes/v5')

// Review pages, outside the versions, such as /review/figure-check
require('./routes/review')
