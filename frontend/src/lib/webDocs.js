// CSS and HTML docs for the editor: hover cards, parameter hints and suggestion details for CSS properties,
// functions, pseudo-classes and at-rules, and HTML elements and attributes — and the CSS checks VS Code does
// ("Unknown property", an invalid value). Each entry: [syntax, what it does, example].

const P = {
  // box model
  display: ['display: block | inline | inline-block | flex | grid | none | …', 'How the element is laid out: as a block, inline, a flex or grid container — or not shown at all (`none`).', '.row { display: flex; }'],
  width: ['width: <length> | <percentage> | auto | fit-content', 'The width of the content box (or the border box with `box-sizing: border-box`).', '.card { width: 320px; }'],
  height: ['height: <length> | <percentage> | auto', 'The height of the content box.', '.hero { height: 60vh; }'],
  'min-width': ['min-width: <length> | <percentage>', 'The element is never narrower than this.', 'button { min-width: 6rem; }'],
  'max-width': ['max-width: <length> | <percentage> | none', 'The element is never wider than this — great for readable text columns.', 'main { max-width: 70ch; margin: 0 auto; }'],
  'min-height': ['min-height: <length> | <percentage>', 'The element is never shorter than this.', 'body { min-height: 100vh; }'],
  'max-height': ['max-height: <length> | <percentage> | none', 'The element is never taller than this.', '.list { max-height: 200px; overflow: auto; }'],
  margin: ['margin: <top> [<right> [<bottom> [<left>]]]', 'Space outside the border. One value for all sides, two for vertical/horizontal, four clockwise from the top. `auto` centres a block horizontally.', '.box { margin: 1rem auto; }'],
  'margin-top': ['margin-top: <length> | auto', 'Space outside the top border.', 'h2 { margin-top: 2rem; }'],
  'margin-bottom': ['margin-bottom: <length> | auto', 'Space outside the bottom border.', 'p { margin-bottom: 1em; }'],
  'margin-left': ['margin-left: <length> | auto', 'Space outside the left border.', '.push { margin-left: auto; }'],
  'margin-right': ['margin-right: <length> | auto', 'Space outside the right border.', 'img { margin-right: 8px; }'],
  'margin-inline': ['margin-inline: <start> [<end>]', 'Margin on the left and right (in left-to-right text).', '.center { margin-inline: auto; }'],
  'margin-block': ['margin-block: <start> [<end>]', 'Margin on the top and bottom.', 'section { margin-block: 2rem; }'],
  padding: ['padding: <top> [<right> [<bottom> [<left>]]]', 'Space inside the border, around the content. Same 1–4 value pattern as margin.', 'button { padding: 0.5rem 1rem; }'],
  'padding-top': ['padding-top: <length>', 'Space inside the top border.', '.card { padding-top: 12px; }'],
  'padding-bottom': ['padding-bottom: <length>', 'Space inside the bottom border.', '.card { padding-bottom: 12px; }'],
  'padding-left': ['padding-left: <length>', 'Space inside the left border.', 'ul { padding-left: 1.2em; }'],
  'padding-right': ['padding-right: <length>', 'Space inside the right border.', 'input { padding-right: 2rem; }'],
  'padding-inline': ['padding-inline: <start> [<end>]', 'Padding on the left and right.', '.pill { padding-inline: 12px; }'],
  'padding-block': ['padding-block: <start> [<end>]', 'Padding on the top and bottom.', '.bar { padding-block: 8px; }'],
  'box-sizing': ['box-sizing: content-box | border-box', '`border-box` makes width and height include padding and border — what most layouts want.', '*, *::before, *::after { box-sizing: border-box; }'],
  border: ['border: <width> <style> <color>', 'The border on all four sides in one line. The style (solid, dashed, dotted…) is required.', '.card { border: 1px solid #ddd; }'],
  'border-top': ['border-top: <width> <style> <color>', 'The top border.', 'footer { border-top: 1px solid #eee; }'],
  'border-bottom': ['border-bottom: <width> <style> <color>', 'The bottom border.', 'h1 { border-bottom: 2px solid currentColor; }'],
  'border-left': ['border-left: <width> <style> <color>', 'The left border.', 'blockquote { border-left: 4px solid #ccc; }'],
  'border-right': ['border-right: <width> <style> <color>', 'The right border.', '.sidebar { border-right: 1px solid #eee; }'],
  'border-radius': ['border-radius: <length> | <percentage>', 'Rounds the corners. `50%` on a square makes a circle.', '.avatar { border-radius: 50%; }'],
  'border-color': ['border-color: <color>', 'The colour of the border.', 'input:focus { border-color: royalblue; }'],
  'border-width': ['border-width: <length>', 'The thickness of the border.', '.thick { border-width: 3px; }'],
  'border-style': ['border-style: none | solid | dashed | dotted | double', 'The line style of the border.', '.drop { border-style: dashed; }'],
  'border-collapse': ['border-collapse: collapse | separate', 'Whether table cells share one border.', 'table { border-collapse: collapse; }'],
  outline: ['outline: <width> <style> <color>', 'A line outside the border that takes no space — browsers use it to show focus.', 'button:focus-visible { outline: 2px solid royalblue; }'],
  'outline-offset': ['outline-offset: <length>', 'The gap between the border and the outline.', 'a:focus-visible { outline-offset: 2px; }'],
  'aspect-ratio': ['aspect-ratio: <width> / <height>', 'Keeps the element\'s width and height in this ratio.', '.video { aspect-ratio: 16 / 9; }'],
  overflow: ['overflow: visible | hidden | scroll | auto | clip', 'What happens to content too big for the box: show it, clip it, or add scroll bars (`auto`: only when needed).', '.log { overflow: auto; }'],
  'overflow-x': ['overflow-x: visible | hidden | scroll | auto', 'Overflow on the horizontal axis.', 'pre { overflow-x: auto; }'],
  'overflow-y': ['overflow-y: visible | hidden | scroll | auto', 'Overflow on the vertical axis.', '.panel { overflow-y: auto; }'],
  // positioning
  position: ['position: static | relative | absolute | fixed | sticky', 'How `top`/`left`/… place the element: `relative` to its normal place, `absolute` to the nearest positioned parent, `fixed` to the window, `sticky` sticks while scrolling.', '.badge { position: absolute; top: 0; right: 0; }'],
  top: ['top: <length> | <percentage> | auto', 'The distance from the top edge (needs `position` other than static).', '.sticky { position: sticky; top: 0; }'],
  right: ['right: <length> | <percentage> | auto', 'The distance from the right edge (needs `position`).', '.close { position: absolute; right: 8px; }'],
  bottom: ['bottom: <length> | <percentage> | auto', 'The distance from the bottom edge (needs `position`).', '.toast { position: fixed; bottom: 1rem; }'],
  left: ['left: <length> | <percentage> | auto', 'The distance from the left edge (needs `position`).', '.tip { position: absolute; left: 50%; }'],
  inset: ['inset: <top> [<right> [<bottom> [<left>]]]', 'top, right, bottom and left in one line. `inset: 0` fills the positioned parent.', '.overlay { position: fixed; inset: 0; }'],
  'z-index': ['z-index: <integer> | auto', 'Which positioned element is on top: higher numbers cover lower ones.', '.modal { position: fixed; z-index: 100; }'],
  float: ['float: left | right | none', 'Moves the element to one side; text wraps around it.', 'img.left { float: left; margin-right: 1rem; }'],
  clear: ['clear: left | right | both | none', 'Moves the element below earlier floats.', 'footer { clear: both; }'],
  // flexbox
  flex: ['flex: <grow> [<shrink>] [<basis>]', 'How a flex item grows and shrinks. `flex: 1` shares the free space equally.', '.main { flex: 1; }'],
  'flex-direction': ['flex-direction: row | row-reverse | column | column-reverse', 'The direction flex items are placed in.', '.stack { display: flex; flex-direction: column; }'],
  'flex-wrap': ['flex-wrap: nowrap | wrap | wrap-reverse', 'Whether flex items wrap onto new lines.', '.tags { display: flex; flex-wrap: wrap; }'],
  'flex-flow': ['flex-flow: <direction> <wrap>', 'flex-direction and flex-wrap in one line.', '.grid { flex-flow: row wrap; }'],
  'flex-grow': ['flex-grow: <number>', 'How much of the free space this item takes, relative to the others.', '.grow { flex-grow: 1; }'],
  'flex-shrink': ['flex-shrink: <number>', 'How much the item shrinks when space is short (0 = never).', '.logo { flex-shrink: 0; }'],
  'flex-basis': ['flex-basis: <length> | auto', 'The item\'s starting size before growing or shrinking.', '.col { flex-basis: 200px; }'],
  'justify-content': ['justify-content: flex-start | center | flex-end | space-between | space-around | space-evenly', 'Spaces the items along the main axis (horizontally in a row).', '.nav { display: flex; justify-content: space-between; }'],
  'align-items': ['align-items: stretch | flex-start | center | flex-end | baseline', 'Aligns the items on the cross axis (vertically in a row).', '.row { display: flex; align-items: center; }'],
  'align-self': ['align-self: auto | flex-start | center | flex-end | stretch', 'Aligns this one item on the cross axis.', '.end { align-self: flex-end; }'],
  'align-content': ['align-content: flex-start | center | space-between | stretch', 'Spaces wrapped lines (flex) or tracks (grid) on the cross axis.', '.wrap { align-content: start; }'],
  'justify-items': ['justify-items: start | center | end | stretch', 'Aligns grid items inside their cells horizontally.', '.grid { justify-items: center; }'],
  'justify-self': ['justify-self: start | center | end | stretch', 'Aligns this grid item inside its cell horizontally.', '.right { justify-self: end; }'],
  'place-items': ['place-items: <align> [<justify>]', 'align-items and justify-items in one — `place-items: center` centres in both directions.', '.center { display: grid; place-items: center; }'],
  order: ['order: <integer>', 'Changes the visual order of a flex or grid item.', '.first { order: -1; }'],
  gap: ['gap: <row-gap> [<column-gap>]', 'Space between flex or grid items (not at the edges).', '.grid { display: grid; gap: 1rem; }'],
  'row-gap': ['row-gap: <length>', 'Space between rows.', '.list { row-gap: 8px; }'],
  'column-gap': ['column-gap: <length>', 'Space between columns.', '.cols { column-gap: 2rem; }'],
  // grid
  'grid-template-columns': ['grid-template-columns: <track>...', 'The grid\'s columns: sizes like `200px`, `1fr` (a share of the free space), `repeat(3, 1fr)`, `minmax(…)`.', '.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); }'],
  'grid-template-rows': ['grid-template-rows: <track>...', 'The grid\'s rows.', '.page { grid-template-rows: auto 1fr auto; }'],
  'grid-template-areas': ['grid-template-areas: "<names>"...', 'Names areas of the grid with strings, one per row; items take a place with `grid-area`.', '.page { grid-template-areas: "head head" "side main"; }'],
  'grid-column': ['grid-column: <start> [/ <end>]', 'Which columns the item spans: `1 / 3`, `span 2`, `1 / -1` (all).', '.wide { grid-column: 1 / -1; }'],
  'grid-row': ['grid-row: <start> [/ <end>]', 'Which rows the item spans.', '.tall { grid-row: span 2; }'],
  'grid-area': ['grid-area: <name> | <row-start> / <column-start> / <row-end> / <column-end>', 'Places the item in a named area of grid-template-areas.', 'header { grid-area: head; }'],
  'grid-auto-flow': ['grid-auto-flow: row | column | dense', 'How items without a place fill the grid.', '.masonry { grid-auto-flow: dense; }'],
  'grid-auto-rows': ['grid-auto-rows: <track>', 'The size of rows the grid creates by itself.', '.grid { grid-auto-rows: minmax(100px, auto); }'],
  // text
  color: ['color: <color>', 'The text colour (and `currentColor`, which borders and SVGs can use).', 'a { color: #0b5fff; }'],
  'font-family': ['font-family: <family>[, <fallback>]..., <generic>', 'The typeface, with fallbacks; end with a generic family (sans-serif, serif, monospace).', 'body { font-family: Inter, system-ui, sans-serif; }'],
  'font-size': ['font-size: <length> | <percentage> | small | medium | large …', 'The size of the text. `rem` is relative to the root, `em` to the parent.', 'h1 { font-size: 2.5rem; }'],
  'font-weight': ['font-weight: normal | bold | 100–900', 'How heavy the text is: 400 normal, 700 bold.', 'strong { font-weight: 600; }'],
  'font-style': ['font-style: normal | italic | oblique', 'Italic or upright text.', 'em { font-style: italic; }'],
  font: ['font: [<style>] [<weight>] <size>[/<line-height>] <family>', 'Several font properties in one line (size and family are required).', 'body { font: 16px/1.5 system-ui, sans-serif; }'],
  'line-height': ['line-height: normal | <number> | <length>', 'The height of a line of text. A plain number (1.5) scales with the font size.', 'p { line-height: 1.6; }'],
  'letter-spacing': ['letter-spacing: normal | <length>', 'Extra space between letters.', '.caps { letter-spacing: 0.05em; }'],
  'text-align': ['text-align: left | right | center | justify | start | end', 'Horizontal alignment of the text inside the block.', 'h1 { text-align: center; }'],
  'text-decoration': ['text-decoration: none | underline | line-through | overline [<style>] [<color>]', 'Lines on the text — `none` removes a link\'s underline.', 'a { text-decoration: none; }'],
  'text-transform': ['text-transform: none | uppercase | lowercase | capitalize', 'Changes the case of the text as shown.', '.label { text-transform: uppercase; }'],
  'text-overflow': ['text-overflow: clip | ellipsis', 'What cut-off text shows (needs `overflow: hidden` and `white-space: nowrap`).', '.one-line { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }'],
  'text-shadow': ['text-shadow: <x> <y> [<blur>] <color>', 'A shadow behind the text.', 'h1 { text-shadow: 0 2px 4px rgb(0 0 0 / 0.3); }'],
  'white-space': ['white-space: normal | nowrap | pre | pre-wrap | pre-line', 'How spaces and line breaks are kept and whether text wraps.', 'code { white-space: pre-wrap; }'],
  'word-break': ['word-break: normal | break-all | keep-all', 'Where long words may break.', '.url { word-break: break-all; }'],
  'overflow-wrap': ['overflow-wrap: normal | break-word | anywhere', 'Breaks long words that would overflow the box.', 'p { overflow-wrap: anywhere; }'],
  'vertical-align': ['vertical-align: baseline | middle | top | bottom | <length>', 'Vertical alignment of inline elements and table cells.', 'img.icon { vertical-align: middle; }'],
  'list-style': ['list-style: <type> [<position>] [<image>]', 'The bullets or numbers of a list — `none` removes them.', 'ul.plain { list-style: none; padding: 0; }'],
  // colours and backgrounds
  background: ['background: <color> | <image> [<position>] [/ <size>] [<repeat>]', 'All background properties in one line.', '.hero { background: url(sky.jpg) center / cover no-repeat; }'],
  'background-color': ['background-color: <color>', 'The background colour.', 'body { background-color: #fafafa; }'],
  'background-image': ['background-image: url(…) | <gradient>', 'A background image or gradient.', '.btn { background-image: linear-gradient(#4f8cff, #2563eb); }'],
  'background-size': ['background-size: cover | contain | <length>', '`cover` fills the box (may crop), `contain` fits it whole.', '.hero { background-size: cover; }'],
  'background-position': ['background-position: <x> <y>', 'Where the background image sits.', '.hero { background-position: center; }'],
  'background-repeat': ['background-repeat: repeat | no-repeat | repeat-x | repeat-y', 'Whether the background image tiles.', '.logo { background-repeat: no-repeat; }'],
  opacity: ['opacity: <number 0–1>', 'How opaque the element is, children included: 0 invisible, 1 solid.', '.disabled { opacity: 0.5; }'],
  'box-shadow': ['box-shadow: [inset] <x> <y> [<blur>] [<spread>] <color>', 'A shadow around the box. Several shadows separated by commas.', '.card { box-shadow: 0 2px 8px rgb(0 0 0 / 0.15); }'],
  filter: ['filter: blur() | brightness() | grayscale() | drop-shadow() …', 'Graphic effects on the element.', 'img.gray { filter: grayscale(1); }'],
  'backdrop-filter': ['backdrop-filter: blur() | …', 'Effects on what is behind the element (frosted glass).', '.glass { backdrop-filter: blur(8px); }'],
  // transforms, transitions, animation
  transform: ['transform: translate() | rotate() | scale() | skew() …', 'Moves, rotates, scales or skews the element without changing the layout.', '.card:hover { transform: translateY(-4px) scale(1.02); }'],
  'transform-origin': ['transform-origin: <x> <y>', 'The point a transform rotates or scales around.', '.spin { transform-origin: center; }'],
  transition: ['transition: <property> <duration> [<easing>] [<delay>]', 'Animates changes to a property smoothly.', 'button { transition: background-color 0.2s ease; }'],
  animation: ['animation: <name> <duration> [<easing>] [<delay>] [<count>] [<direction>]', 'Runs @keyframes on the element.', '.spinner { animation: spin 1s linear infinite; }'],
  // interaction and misc
  cursor: ['cursor: auto | pointer | default | text | move | not-allowed | grab …', 'The mouse pointer over the element.', 'button { cursor: pointer; }'],
  'pointer-events': ['pointer-events: auto | none', '`none`: clicks go through the element to what is under it.', '.overlay { pointer-events: none; }'],
  'user-select': ['user-select: auto | none | text | all', 'Whether the user can select the text.', '.btn { user-select: none; }'],
  visibility: ['visibility: visible | hidden | collapse', 'Hides the element but keeps its space (unlike `display: none`).', '.ghost { visibility: hidden; }'],
  content: ['content: "<text>" | attr(…) | counter(…) | none', 'What ::before and ::after show.', '.req::after { content: " *"; color: red; }'],
  'object-fit': ['object-fit: fill | contain | cover | none | scale-down', 'How an image or video fills its box: `cover` crops to fill.', 'img.thumb { width: 100px; height: 100px; object-fit: cover; }'],
  resize: ['resize: none | both | horizontal | vertical', 'Whether the user can resize the element.', 'textarea { resize: vertical; }'],
  'scroll-behavior': ['scroll-behavior: auto | smooth', '`smooth` animates scrolling to anchors.', 'html { scroll-behavior: smooth; }'],
  'accent-color': ['accent-color: <color>', 'The colour of checkboxes, radio buttons, range sliders.', 'input { accent-color: royalblue; }'],
  'caret-color': ['caret-color: <color>', 'The colour of the text cursor.', 'input { caret-color: red; }'],
  'list-style-type': ['list-style-type: disc | circle | square | decimal | none …', 'The kind of bullet or number.', 'ol { list-style-type: upper-roman; }'],
  'table-layout': ['table-layout: auto | fixed', '`fixed`: column widths come from the first row — faster and predictable.', 'table { table-layout: fixed; }'],
  'container-type': ['container-type: normal | inline-size | size', 'Makes the element a container that @container queries can measure.', '.card-list { container-type: inline-size; }'],
}

const FN = {
  calc: ['calc(expression)', 'Calculates a value, mixing units: `+ - * /` (spaces needed around + and -).', 'width: calc(100% - 2rem);'],
  var: ['var(name, fallback)', 'The value of a custom property (`--name`), or the fallback when it isn\'t set.', 'color: var(--brand, #333);'],
  rgb: ['rgb(red, green, blue, alpha)', 'A colour from red, green and blue (0–255). Modern syntax: `rgb(0 0 0 / 0.5)`.', 'color: rgb(255, 99, 71);'],
  rgba: ['rgba(red, green, blue, alpha)', 'A colour with transparency (alpha 0–1). Same as rgb() with four values.', 'background: rgba(0, 0, 0, 0.5);'],
  hsl: ['hsl(hue, saturation, lightness, alpha)', 'A colour from hue (0–360°), saturation and lightness (%).', 'color: hsl(220, 90%, 56%);'],
  hsla: ['hsla(hue, saturation, lightness, alpha)', 'An hsl() colour with transparency.', 'background: hsla(0, 0%, 0%, 0.3);'],
  min: ['min(*values)', 'The smallest of the values — a maximum size that still shrinks.', 'width: min(100%, 600px);'],
  max: ['max(*values)', 'The largest of the values — a minimum size that still grows.', 'font-size: max(1rem, 2vw);'],
  clamp: ['clamp(min, preferred, max)', 'The preferred value, kept between min and max — fluid sizes in one line.', 'font-size: clamp(1rem, 2.5vw, 2rem);'],
  repeat: ['repeat(count, tracks)', 'Repeats grid tracks. `auto-fill` / `auto-fit` make as many as fit.', 'grid-template-columns: repeat(3, 1fr);'],
  minmax: ['minmax(min, max)', 'A grid track no smaller than min and no larger than max.', 'grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));'],
  'fit-content': ['fit-content(limit)', 'Sizes to the content, but no larger than the limit.', 'grid-template-columns: fit-content(300px) 1fr;'],
  'linear-gradient': ['linear-gradient(direction, *color_stops)', 'A gradient along a line: `to right`, `45deg`…', 'background: linear-gradient(to right, #4f8cff, #a855f7);'],
  'radial-gradient': ['radial-gradient(shape, *color_stops)', 'A gradient from a centre outwards.', 'background: radial-gradient(circle, white, #ddd);'],
  'conic-gradient': ['conic-gradient(from_angle, *color_stops)', 'A gradient around a centre (pie charts).', 'background: conic-gradient(red 25%, gold 0 50%, #ddd 0);'],
  url: ['url(address)', 'A file: an image, a font…', 'background-image: url("bg.png");'],
  translate: ['translate(x, y)', 'Moves the element (transform).', 'transform: translate(-50%, -50%);'],
  translateX: ['translateX(x)', 'Moves the element horizontally.', 'transform: translateX(10px);'],
  translateY: ['translateY(y)', 'Moves the element vertically.', 'transform: translateY(-4px);'],
  rotate: ['rotate(angle)', 'Rotates the element: `45deg`, `0.5turn`.', 'transform: rotate(45deg);'],
  scale: ['scale(x, y)', 'Scales the element (1 = normal size).', 'transform: scale(1.05);'],
  skew: ['skew(x-angle, y-angle)', 'Slants the element.', 'transform: skew(10deg);'],
  blur: ['blur(radius)', 'Blurs (filter / backdrop-filter).', 'filter: blur(4px);'],
  brightness: ['brightness(amount)', 'Makes it brighter or darker (1 = unchanged).', 'filter: brightness(1.2);'],
  grayscale: ['grayscale(amount)', 'Removes colour (1 = fully grey).', 'filter: grayscale(1);'],
  'drop-shadow': ['drop-shadow(x, y, blur, color)', 'A shadow that follows the shape (transparent PNGs, SVGs).', 'filter: drop-shadow(0 2px 4px black);'],
  attr: ['attr(name)', 'The value of an HTML attribute (in `content`).', 'a::after { content: " (" attr(href) ")"; }'],
  'cubic-bezier': ['cubic-bezier(x1, y1, x2, y2)', 'A custom easing curve for transitions and animations.', 'transition: transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1);'],
  steps: ['steps(count, position)', 'An easing that jumps in `count` steps (sprite animations).', 'animation: walk 1s steps(8) infinite;'],
  counter: ['counter(name, style)', 'The value of a CSS counter (in `content`).', 'h2::before { content: counter(section) ". "; }'],
  env: ['env(name, fallback)', 'A value from the device, like `safe-area-inset-bottom` on phones.', 'padding-bottom: env(safe-area-inset-bottom, 0);'],
}

const PSEUDO = {
  hover: 'The mouse is over the element.', focus: 'The element has keyboard focus (also after a click).', 'focus-visible': 'The element has focus and the browser shows it (keyboard users) — the right place for focus outlines.',
  'focus-within': 'The element or something inside it has focus.', active: 'The element is being pressed.', visited: 'A link the user has visited.', link: 'A link not visited yet.',
  'first-child': 'The first child of its parent.', 'last-child': 'The last child of its parent.', 'only-child': 'The only child of its parent.',
  'nth-child': 'Children by position: `:nth-child(2)`, `:nth-child(odd)`, `:nth-child(3n + 1)`.', 'nth-of-type': 'Elements of the same type by position.', 'first-of-type': 'The first of its type among its siblings.', 'last-of-type': 'The last of its type among its siblings.',
  not: 'Elements that do NOT match the selector inside: `li:not(.done)`.', is: 'Elements matching any selector in the list: `:is(h1, h2, h3)`.', where: 'Like :is(), but adds no specificity.', has: 'Elements that contain a match: `.card:has(img)` — a parent selector.',
  checked: 'A checked checkbox or radio button.', disabled: 'A disabled form control.', enabled: 'An enabled form control.', required: 'A required form field.', invalid: 'A form field whose value is not valid.', valid: 'A form field whose value is valid.',
  'placeholder-shown': 'An input showing its placeholder.', empty: 'An element with no children or text.', root: 'The document\'s root element (<html>) — where global custom properties go.', target: 'The element the URL\'s #fragment points to.',
  before: 'Generated content inserted before the element\'s content (needs `content`).', after: 'Generated content inserted after the element\'s content (needs `content`).', placeholder: 'The placeholder text of an input.', selection: 'The part of the page the user has selected.', marker: 'The bullet or number of a list item.', 'first-line': 'The first line of text.', 'first-letter': 'The first letter of the text.',
}

const AT = {
  media: ['@media <query> { … }', 'Rules that apply only when the media query matches: screen width, dark mode, print…', '@media (max-width: 600px) {\n  .sidebar { display: none; }\n}'],
  keyframes: ['@keyframes <name> { from { … } to { … } }', 'Defines an animation\'s steps, used by `animation`.', '@keyframes spin {\n  to { transform: rotate(360deg); }\n}'],
  import: ['@import url(…);', 'Loads another stylesheet (must come first in the file).', '@import url("theme.css");'],
  'font-face': ['@font-face { font-family: …; src: url(…); }', 'Loads a custom font.', '@font-face {\n  font-family: "Brand";\n  src: url("brand.woff2") format("woff2");\n}'],
  supports: ['@supports (<declaration>) { … }', 'Rules that apply only when the browser supports a feature.', '@supports (display: grid) {\n  .list { display: grid; }\n}'],
  container: ['@container [<name>] (<condition>) { … }', 'Rules based on the size of a container (`container-type`), not the window.', '@container (min-width: 400px) {\n  .card { flex-direction: row; }\n}'],
  layer: ['@layer <name> { … }', 'Groups rules into cascade layers; later layers win over earlier ones.', '@layer base, components;'],
}

const block = (lang, code) => `\n\n\`\`\`${lang}\n${code}\n\`\`\``

export function cssPropertyDoc(name) {
  const p = P[String(name || '').toLowerCase()]
  return p ? { code: p[0], doc: `${p[1]}${block('css', p[2])}` } : null
}
export function cssFunctionDoc(name) {
  const f = FN[name] || FN[String(name || '').toLowerCase()]
  return f ? { code: f[0], doc: `${f[1]}${block('css', f[2])}` } : null
}
export function cssPseudoDoc(name) {
  const n = String(name || '').replace(/^:+/, '').toLowerCase()
  return PSEUDO[n] ? { code: `${n in { before: 1, after: 1, placeholder: 1, selection: 1, marker: 1, 'first-line': 1, 'first-letter': 1 } ? '::' : ':'}${n}`, doc: PSEUDO[n] } : null
}
export function cssAtRuleDoc(name) {
  const a = AT[String(name || '').replace(/^@/, '').toLowerCase()]
  return a ? { code: a[0], doc: `${a[1]}${block('css', a[2])}` } : null
}
export const cssPropertyNames = () => Object.keys(P)

// ---------------------------------------------------------------------------- HTML
const T = {
  html: ['<html lang="…">', 'The root of the page. Set `lang` so screen readers and translators know the language.'],
  head: ['<head>', 'The page\'s metadata: title, styles, scripts, meta tags — not shown on the page.'],
  body: ['<body>', 'Everything shown on the page.'],
  title: ['<title>', 'The page title shown in the browser tab and search results.'],
  meta: ['<meta name="…" content="…">', 'Metadata: `charset="utf-8"`, `name="viewport" content="width=device-width, initial-scale=1"`, description…'],
  link: ['<link rel="stylesheet" href="…">', 'Links an external resource — usually a stylesheet.'],
  style: ['<style>', 'CSS for the page, written in the HTML.'],
  script: ['<script src="…" type="module" defer>', 'JavaScript — inline or from `src`. `defer` / `type="module"` run it after the page is parsed.'],
  div: ['<div>', 'A generic block container with no meaning — for layout and styling. Prefer a semantic element when one fits.'],
  span: ['<span>', 'A generic inline container — to style a piece of text.'],
  p: ['<p>', 'A paragraph of text.'],
  a: ['<a href="…">', 'A link. `target="_blank"` opens a new tab (add `rel="noopener"`).'],
  img: ['<img src="…" alt="…">', 'An image. Always write `alt` — the text read out or shown when the image can\'t be seen (empty `alt=""` for decoration).'],
  h1: ['<h1>', 'The main heading — one per page. h2–h6 are sub-headings, in order.'],
  h2: ['<h2>', 'A section heading.'], h3: ['<h3>', 'A sub-section heading.'], h4: ['<h4>', 'A heading of level 4.'], h5: ['<h5>', 'A heading of level 5.'], h6: ['<h6>', 'A heading of level 6.'],
  ul: ['<ul>', 'A bulleted (unordered) list of <li> items.'],
  ol: ['<ol start="…" reversed>', 'A numbered (ordered) list of <li> items.'],
  li: ['<li>', 'An item of a <ul> or <ol>.'],
  dl: ['<dl>', 'A description list: <dt> terms and their <dd> descriptions.'],
  button: ['<button type="button | submit | reset">', 'A clickable button. Inside a form it submits by default — write `type="button"` when it shouldn\'t.'],
  form: ['<form action="…" method="get | post">', 'A form: its inputs are sent when it is submitted.'],
  input: ['<input type="…" name="…">', 'A form field: `text`, `email`, `password`, `number`, `checkbox`, `radio`, `date`, `range`, `file`… Pair it with a <label>.'],
  label: ['<label for="id">', 'The name of a form field. Clicking it focuses the field; screen readers read it.'],
  textarea: ['<textarea rows="…" cols="…">', 'A multi-line text field.'],
  select: ['<select name="…">', 'A drop-down list of <option>s.'],
  option: ['<option value="…" selected>', 'One choice in a <select> or <datalist>.'],
  fieldset: ['<fieldset>', 'Groups related form fields, with a <legend> as its caption.'],
  legend: ['<legend>', 'The caption of a <fieldset>.'],
  table: ['<table>', 'A table of data: <thead>, <tbody>, <tr> rows, <th> header cells and <td> cells.'],
  thead: ['<thead>', 'The header rows of a table.'], tbody: ['<tbody>', 'The body rows of a table.'], tfoot: ['<tfoot>', 'The footer rows of a table.'],
  tr: ['<tr>', 'A table row.'], th: ['<th scope="col | row">', 'A header cell.'], td: ['<td colspan="…" rowspan="…">', 'A data cell.'],
  caption: ['<caption>', 'The title of a table.'],
  header: ['<header>', 'Introductory content: a site header with logo and navigation, or the header of a section.'],
  nav: ['<nav>', 'A block of navigation links.'],
  main: ['<main>', 'The main content of the page — one per page.'],
  section: ['<section>', 'A thematic section of the page, usually with a heading.'],
  article: ['<article>', 'Self-contained content: a post, a card, a comment.'],
  aside: ['<aside>', 'Content aside from the main flow: a sidebar, a note.'],
  footer: ['<footer>', 'The footer of the page or a section.'],
  figure: ['<figure>', 'An image, diagram or code listing with a <figcaption>.'],
  figcaption: ['<figcaption>', 'The caption of a <figure>.'],
  strong: ['<strong>', 'Important text (bold by default).'], em: ['<em>', 'Stressed text (italic by default).'],
  b: ['<b>', 'Bold text without extra importance.'], i: ['<i>', 'Text in an alternate voice (italic): terms, foreign words.'],
  code: ['<code>', 'A piece of code.'], pre: ['<pre>', 'Preformatted text: spaces and line breaks are kept.'],
  br: ['<br>', 'A line break.'], hr: ['<hr>', 'A thematic break between paragraphs (a horizontal line).'],
  blockquote: ['<blockquote cite="…">', 'A quotation from another source.'],
  small: ['<small>', 'Side comments and fine print.'],
  mark: ['<mark>', 'Highlighted text.'],
  time: ['<time datetime="…">', 'A date or time, with a machine-readable `datetime`.'],
  video: ['<video src="…" controls>', 'A video player. `controls` shows play/pause; `autoplay` needs `muted`.'],
  audio: ['<audio src="…" controls>', 'A sound player.'],
  source: ['<source src="…" type="…">', 'One of several sources for <video>, <audio> or <picture>.'],
  picture: ['<picture>', 'An image with alternative sources for different screens or formats.'],
  iframe: ['<iframe src="…" title="…">', 'Another page embedded in this one.'],
  canvas: ['<canvas width="…" height="…">', 'A drawing surface for JavaScript graphics.'],
  svg: ['<svg viewBox="…">', 'Inline vector graphics.'],
  details: ['<details>', 'A disclosure widget: a <summary> the user clicks to show the rest.'],
  summary: ['<summary>', 'The always-visible heading of a <details>.'],
  dialog: ['<dialog>', 'A dialog box; open it with `showModal()` in JavaScript.'],
  template: ['<template>', 'HTML that isn\'t shown — cloned by JavaScript.'],
  slot: ['<slot>', 'A placeholder in a web component\'s shadow DOM.'],
  progress: ['<progress value="…" max="…">', 'A progress bar.'],
  meter: ['<meter value="…" min="…" max="…">', 'A measurement in a known range (disk usage…).'],
  output: ['<output for="…">', 'The result of a calculation.'],
  abbr: ['<abbr title="…">', 'An abbreviation; `title` gives the full form.'],
  sup: ['<sup>', 'Superscript.'], sub: ['<sub>', 'Subscript.'],
  noscript: ['<noscript>', 'Shown only when JavaScript is off.'],
}

const A = {
  id: 'A unique name for the element on the page — for links (#id), labels (`for`), CSS (#id) and `getElementById`.',
  class: 'Space-separated class names, for CSS (.name) and JavaScript (`classList`).',
  style: 'Inline CSS for this element only.',
  title: 'Extra information shown as a tooltip.',
  href: 'Where the link goes: a URL, a path, `#id`, `mailto:`, `tel:`.',
  src: 'The address of the image, script, video or frame.',
  alt: 'The text alternative of an image — read by screen readers, shown if the image fails.',
  type: 'The kind of input, button or script.',
  name: 'The field\'s name when the form is sent.',
  value: 'The field\'s value (the starting value for inputs).',
  placeholder: 'A hint shown in an empty field — not a replacement for a <label>.',
  required: 'The form can\'t be sent while this field is empty.',
  disabled: 'The control can\'t be used and isn\'t sent.',
  readonly: 'The field can\'t be edited but is sent.',
  checked: 'The checkbox or radio button starts checked.',
  selected: 'The option starts selected.',
  for: 'The id of the form field this label belongs to.',
  action: 'Where the form is sent.',
  method: 'How the form is sent: `get` (in the URL) or `post` (in the body).',
  target: 'Where to open the link or form result: `_blank` is a new tab.',
  rel: 'How the linked resource relates: `stylesheet`, `noopener`, `icon`…',
  lang: 'The language of the content: `en`, `fr`…',
  hidden: 'The element is not shown.',
  tabindex: 'Whether the element can get keyboard focus, and in which order (0 = normal order, -1 = only by script).',
  'aria-label': 'An accessible name for screen readers when there is no visible text (an icon button).',
  'aria-hidden': '`true` hides the element from screen readers (decorative icons).',
  role: 'What the element is, for assistive technology (`button`, `dialog`, `alert`…) — prefer the real element.',
  width: 'The width in pixels.', height: 'The height in pixels.',
  min: 'The smallest allowed value.', max: 'The largest allowed value.', step: 'The step between allowed values.',
  pattern: 'A regular expression the value must match.',
  maxlength: 'The most characters allowed.', minlength: 'The fewest characters allowed.',
  autocomplete: 'What the browser may fill in: `email`, `name`, `current-password`, `off`…',
  autofocus: 'Focus this field when the page loads.',
  multiple: 'More than one value may be chosen (files, emails, options).',
  colspan: 'How many columns the cell spans.', rowspan: 'How many rows the cell spans.',
  controls: 'Show the play / pause controls.', autoplay: 'Start playing at once (videos need `muted`).', loop: 'Start again at the end.', muted: 'Start without sound.',
  loading: '`lazy`: load the image or frame only when it is near the screen.',
  defer: 'Run the script after the page is parsed.', async: 'Run the script as soon as it has loaded.',
  charset: 'The character encoding — `utf-8`.', content: 'The value of a <meta>.',
  'data-*': 'Your own data on the element, read in JavaScript as `element.dataset.name`.',
  download: 'Download the linked file instead of opening it.',
  contenteditable: 'The user can edit the element\'s content.',
  draggable: 'Whether the element can be dragged.',
  onclick: 'JavaScript to run on a click — `addEventListener` in a script is cleaner.',
}

/** An HTML element's docs: { code, doc } — or null. */
export function htmlTagDoc(name) {
  const t = T[String(name || '').toLowerCase()]
  return t ? { code: t[0], doc: t[1] } : null
}
/** An attribute's docs (data-foo → data-*). */
export function htmlAttributeDoc(name) {
  const n = String(name || '').toLowerCase()
  const d = A[n] || (n.startsWith('data-') ? A['data-*'] : n.startsWith('aria-') ? 'An accessibility attribute for screen readers.' : null)
  return d ? { code: `${n}="…"`, doc: d } : null
}

// ---------------------------------------------------------------------------- CSS checks
const KNOWN_EXTRA = new Set(['composes', 'src', 'unicode-range', 'font-display', 'size-adjust', 'ascent-override', 'descent-override', 'line-gap-override', 'syntax', 'inherits', 'initial-value'])

/** Is `name` a CSS property the browser knows? (custom properties and vendor prefixes always pass) */
export function knownCssProperty(name) {
  const n = String(name || '').toLowerCase()
  if (!n || n.startsWith('--') || n.startsWith('-') || P[n] || KNOWN_EXTRA.has(n)) return true
  if (typeof CSS === 'undefined' || !CSS.supports) return true                // no browser: nothing to check against
  return CSS.supports(n, 'inherit')
}
/** Is `value` valid for the property? (anything with var(), env() or attr() is only known at run time) */
export function validCssValue(name, value) {
  const n = String(name || '').toLowerCase()
  const v = String(value || '').replace(/\s*!\s*important\s*$/i, '').trim()
  if (!v || n.startsWith('--') || n.startsWith('-') || /\b(var|env|attr)\s*\(/i.test(v) || KNOWN_EXTRA.has(n)) return true
  if (typeof CSS === 'undefined' || !CSS.supports) return true
  if (!CSS.supports(n, 'inherit')) return true                                  // unknown property: reported by itself
  return CSS.supports(n, v)
}

/** The closest known property name, for "Did you mean …?" */
export function closestCssProperty(name) {
  const n = String(name || '').toLowerCase()
  let best = null
  let bestD = 3
  for (const p of Object.keys(P)) {
    const d = editDistance(n, p, bestD)
    if (d < bestD) { best = p; bestD = d }
  }
  return best
}
function editDistance(a, b, limit) {
  if (Math.abs(a.length - b.length) >= limit) return limit
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]
}

/**
 * VS Code's CSS warnings from the parse tree (@lezer/css, also inside HTML <style>): "Unknown property: 'colr'"
 * (with "Did you mean 'color'?") and an invalid value for a known property. `tree` must cover the document.
 */
export function cssProblems(doc, tree, limit = 30) {
  const out = []
  const lineCol = (pos) => { const line = doc.lineAt(pos); return [line.number, pos - line.from + 1] }
  tree.iterate({
    enter(n) {
      if (out.length >= limit) return false
      if (n.name !== 'Declaration') return
      const prop = n.node.getChild('PropertyName')
      if (!prop) return
      const name = doc.sliceString(prop.from, prop.to)
      const colon = n.node.getChild(':')
      const valueFrom = colon ? colon.to : prop.to
      let valueTo = n.to
      const text = doc.sliceString(valueFrom, valueTo)
      // the declaration may run to the ;
      const value = text.replace(/;\s*$/, '').trim()
      if (!knownCssProperty(name)) {
        const near = closestCssProperty(name)
        const [line, col] = lineCol(prop.from)
        const [endLine, endCol] = lineCol(prop.to)
        out.push({ line, col, endLine, endCol, severity: 'warning', message: `Unknown property: '${name}'${near ? `. Did you mean '${near}'?` : ''}`, source: 'css', code: 'unknownProperty' })
      } else if (value && !/[{}]/.test(value) && !validCssValue(name, value)) {
        const start = valueFrom + (text.length - text.trimStart().length)
        valueTo = start + value.length
        const [line, col] = lineCol(start)
        const [endLine, endCol] = lineCol(valueTo)
        out.push({ line, col, endLine, endCol, severity: 'warning', message: `Invalid value for '${name}': ${value}`, source: 'css', code: 'invalidValue' })
      }
    },
  })
  return out
}
