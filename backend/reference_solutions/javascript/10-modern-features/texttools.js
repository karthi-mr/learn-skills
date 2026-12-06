// Reference solution — Module 10: Text & Data Tools

// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   ranges.js   Ranges and chunks
//   logs.js     Parsing log lines
//   text.js     Hashtags
//   format.js   Formatting money and relative times with Intl
//   objects.js  A strict object (Proxy)

export { range, chunk } from './ranges.js'
export { parseLogLine } from './logs.js'
export { extractHashtags } from './text.js'
export { formatMoney, timeAgo } from './format.js'
export { strictObject } from './objects.js'
