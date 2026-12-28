// Runs in the page as the body of an async function. Returns what is on screen and anything that breaks a layout rule.
const root = document.querySelector('dialog[open]') || document.querySelector('#root')
const problems = [], sizes = new Set(), words = []
const name = (e) => (e.getAttribute?.('aria-label') || e.textContent || e.className || e.tagName).trim().slice(0, 30)
const probe = document.createElement('div')
probe.style.cssText = 'position:fixed;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'
document.body.append(probe)
const safe = getComputedStyle(probe)
const inset = { top: parseFloat(safe.paddingTop), right: parseFloat(safe.paddingRight), bottom: parseFloat(safe.paddingBottom), left: parseFloat(safe.paddingLeft) }
probe.remove()
const shown = (e) => e.checkVisibility({ visibilityProperty: true }) && !e.closest('.visually-hidden')
const inList = (q, e) => {
  const list = e.closest('.itinerary, .dialog, .empty-panel')
  if (!list) return true
  const r = list.getBoundingClientRect()
  return q.top >= r.top && q.bottom <= r.bottom
}

if (document.documentElement.scrollWidth > innerWidth) problems.push(`page is ${document.documentElement.scrollWidth} wide on a ${innerWidth} screen`)

for (const e of root.querySelectorAll('*')) {
  if (!shown(e)) continue
  const c = getComputedStyle(e), box = e.getBoundingClientRect()
  // The top bar, the video screen and the laptop columns add the phone's own safe area to theirs.
  // A line centred in a box whose height is on the grid is on the grid.
  if (!e.matches('.station-button'))
    for (const k of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'rowGap', 'columnGap'])
      if (parseFloat(c[k]) % 8 > 0.01 && c[k] !== '20px' && !(k.startsWith('padding') && e.matches('.topbar, .preview, .workspace, .result, .results-empty'))) problems.push(`${name(e)} has ${k} ${c[k]}`)

  const pressable = e.matches('button, a[href], textarea, input:not([type=radio]), .segment')
  if (pressable && !e.matches('textarea, input')) {
    if (box.width < 44 || box.height < 44) problems.push(`"${name(e)}" is ${Math.round(box.width)} by ${Math.round(box.height)}, too small for a finger`)
    if (inList(box, e) && (box.top < inset.top - 1 || box.bottom > innerHeight - inset.bottom + 1 || box.left < inset.left - 1 || box.right > innerWidth - inset.right + 1)) problems.push(`"${name(e)}" is outside the safe area`)
    if (inList(box, e) && !e.disabled) {
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
      if (top && !e.contains(top) && !top.contains(e)) problems.push(`"${name(e)}" is covered by ${top.className || top.tagName}`)
    }
  }

  const text = [...e.childNodes].filter((n) => n.nodeType === 3 && n.data.trim())
  const field = e.matches('input:not([type=radio]):not([type=range]):not([type=checkbox]), textarea')
  if (!text.length && !field) continue
  sizes.add(c.fontSize)
  if (e.scrollWidth > e.clientWidth + 1 && c.overflow !== 'visible' && e.clientWidth) problems.push(`"${name(e)}" is cut off`)
  let q = box
  if (text.length) {
    const range = document.createRange()
    range.selectNodeContents(text[0])
    q = range.getBoundingClientRect()
  } else if (e.matches('input')) q = new DOMRect(box.x, box.y + box.height / 2 - 12, box.width, 24)
  if (e.closest(':disabled, .is-disabled') || !inList(q, e) || q.bottom < 0 || q.top > innerHeight || e.closest('[aria-hidden=true]')) continue
  const pen = document.createElement('canvas').getContext('2d')
  pen.fillStyle = field && !e.value ? getComputedStyle(e, '::placeholder').color : c.color
  pen.fillRect(0, 0, 1, 1)
  words.push({ text: (e.value || e.placeholder || e.textContent).trim().slice(0, 28), size: parseFloat(c.fontSize), bold: parseFloat(c.fontWeight) >= 700, color: [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3), x: q.x, y: q.y, w: q.width, h: q.height })
}

// Corners are one of Apple's three shapes. A button is a capsule. A panel has a fixed 26. A box in a panel is concentric,
// which is the panel's corner less the space between the two, and never under 8. The film and notices are not panels.
const painted = (c) => c.backgroundColor !== 'rgba(0, 0, 0, 0)' && !/\/ 0\)$/.test(c.backgroundColor)
const corner = (e) => {
  const c = getComputedStyle(e), b = e.getBoundingClientRect(), r = parseFloat(c.borderTopLeftRadius)
  return r > 0 && painted(c) && b.width ? { r, b, capsule: r >= Math.min(b.width, b.height) / 2 - 0.5 } : null
}
for (const e of [root, ...root.querySelectorAll('*')]) {
  const own = shown(e) && corner(e)
  if (own && !own.capsule && e.matches('button, .segment > span')) problems.push(`button "${name(e)}" has a ${own.r} corner, not a capsule`)
  if (!own || own.capsule) continue
  let up = e.parentElement, outer = null
  while (up && root.contains(up) && !(outer = corner(up))) up = up.parentElement
  if (!outer) {
    if (own.r !== 26 && !e.matches('.preview-frame, .notice')) problems.push(`${name(e)} has a ${own.r} corner, a panel has 26`)
    continue
  }
  // In a list that has been scrolled, the space to the panel's edge is wherever the scroll stopped.
  if (up.scrollHeight > up.clientHeight + 1) continue
  const space = Math.min(own.b.left - outer.b.left, own.b.top - outer.b.top, outer.b.right - own.b.right, outer.b.bottom - own.b.bottom)
  const want = Math.max(8, outer.r - space)
  if (Math.abs(own.r - want) > 0.6) problems.push(`${name(e)} has a ${own.r} corner, ${space.toFixed(1)} inside a ${outer.r} one, so it needs ${want.toFixed(1)}`)
}

// The map is behind every screen but Share.
const map = document.querySelector('.hero-canvas') || document.querySelector('.app:not([data-view=share]) .preview-canvas')
if (map) {
  const m = map.getBoundingClientRect()
  if (m.left > 0.6 || m.top > 0.6 || m.right < innerWidth - 0.6 || m.bottom < innerHeight - 0.6) problems.push(`the map is ${Math.round(m.width)} by ${Math.round(m.height)} at ${Math.round(m.left)}, ${Math.round(m.top)}, not the whole screen`)
}

// Every pane of glass starts and ends on the screen's margin, which is Apple's: 16, and 20 from 414 wide.
const margin = innerWidth >= 414 ? 20 : 16
if (innerWidth <= 900 && innerHeight > 500)
  for (const e of document.querySelectorAll('.search-field, .map-panel, .empty-panel, .itinerary, .viewtabs, .controls, dialog[open]')) {
    if (!shown(e)) continue
    const b = e.getBoundingClientRect(), l = Math.max(margin, inset.left), r = innerWidth - Math.max(margin, inset.right)
    if (Math.abs(b.left - l) > 0.6 || Math.abs(b.right - r) > 0.6) problems.push(`${e.className} runs ${b.left} to ${b.right}, not ${l} to ${r}`)
  }

return JSON.stringify({ sizes: [...sizes].sort(), problems: [...new Set(problems)], words })
