// Draw the same pixels for the local preview, PNG and incoming link.
// With no selected data the blue year is decorative and has no scale.
function paintYear(canvas, year, card) {
  const dpr = 1.5
  const width = 1200,
    height = card ? 844 : 600
  canvas.width = width * dpr
  canvas.height = height * dpr
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.scale(dpr, dpr)
  const gradient = ctx.createLinearGradient(0, 0, 1180, height)
  gradient.addColorStop(0, '#172a4d')
  gradient.addColorStop(0.6, '#0d1934')
  gradient.addColorStop(1, '#0c1324')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, width, height)
  const number = (n) => n.toLocaleString('en-US')
  function print(
    text,
    x,
    y,
    size = 28,
    weight = 600,
    color = '#fff',
    align = 'left',
    max = 1160,
    mono = false,
  ) {
    ctx.fillStyle = color
    ctx.font =
      weight +
      ' ' +
      size +
      'px ' +
      (mono
        ? 'ui-monospace, Menlo, Consolas, monospace'
        : '-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif')
    ctx.textAlign = align
    ctx.fillText(text, x, y, max)
  }
  function box(x, y, w, h, fill, r = 0) {
    ctx.fillStyle = fill
    if (!r || !ctx.roundRect) return ctx.fillRect(x, y, w, h)
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.fill()
  }
  function plus(x, y) {
    box(x - 10, y - 1, 20, 2, '#7793b8')
    box(x - 1, y - 10, 2, 20, '#7793b8')
  }
  const glyphs = [
    [30, 63, 51, 51, 51, 51, 51, 63, 30],
    [12, 28, 60, 12, 12, 12, 12, 63, 63],
    [30, 63, 51, 3, 6, 12, 24, 63, 63],
    [62, 63, 3, 14, 14, 3, 51, 63, 30],
    [6, 14, 30, 54, 54, 63, 63, 6, 6],
    [63, 63, 48, 62, 63, 3, 51, 63, 30],
    [30, 63, 48, 62, 63, 51, 51, 63, 30],
    [63, 63, 3, 6, 6, 12, 12, 24, 24],
    [30, 63, 51, 30, 63, 51, 51, 63, 30],
    [30, 63, 51, 51, 63, 31, 3, 63, 30],
  ]
  // The strips fill from the bottom. Remainders occupy a fraction of a row.
  const digits = String(year)
  const dots = [],
    pitch = 10,
    top = card ? 112 : 117
  for (let y = 35; y >= 0; y--) {
    for (let x = 0; x < 108; x++) {
      const digit = glyphs[+digits[Math.floor(x / 28)]]
      const bit = 5 - Math.floor((x % 28) / 4)
      const px = 60 + x * pitch + 1,
        py = top + y * pitch + 1
      if (bit >= 0 && digit[Math.floor(y / 4)] & (1 << bit)) dots.push([px, py])
      else box(px + 2, py + 2, 3, 3, '#2b3e5b', 1.4)
    }
  }
  const layers = []
  let acc = 0
  for (const part of card?.parts || []) {
    acc += part.tenths
    layers.push({ through: acc / 1000, color: part.color })
  }
  for (let i = 0; i < dots.length; i++) {
    const [x, y] = dots[i]
    const color = card
      ? layers.find((layer) => layer.through > (i + 0.5) / dots.length).color
      : 'hsl(' + (211 - (y - top) * 0.088) + ', 91%, ' + (68 + 12 * (x / 1200)) + '%)'
    box(x, y, 8.5, 8.5, color, 1.7)
  }
  if (!card) {
    plus(64, 61)
    plus(1136, 61)
    plus(64, 540)
    plus(1136, 540)
    print('OPENTOKEN   /   YEAR IN TOKENS', 600, 73, 32, 600, '#d6e7ff', 'center', 1060, true)
    print('CODEX    +    CLAUDE CODE', 600, 553, 31, 500, '#d6e7ff', 'center', 1060, true)
    return
  }
  print('My year in coding tokens', 60, 69, 38, 700)
  print(card.partial ? 'PARTIAL ESTIMATE' : 'SELECTED LOGS', 1140, 66, 23, 600, '#c2d6f4', 'right', 340, true)
  if (card.full) {
    print(number(card.total) + ' tokens', 60, 541, 42, 750, '#ffffff', 'left', 605)
    print(
      number(card.days) + ' days  /  ' + number(card.calls) + ' calls',
      1140,
      537,
      31,
      600,
      '#daebff',
      'right',
      430,
    )
  } else {
    print('How my tokens split', 60, 541, 40, 730)
    print('Share of recorded usage', 1140, 538, 30, 550, '#daebff', 'right', 520)
  }
  box(60, 574, 1080, 1, '#475974')
  const n = card.parts.length
  for (let i = 0; i < n; i++) {
    const part = card.parts[i],
      left = 60 + 220 * i
    box(left, 607, 18, 18, part.color, 4)
    print(part.title, left + 28, 626, 24, 560, '#dbebff', 'left', 179)
    print(part.percent, left, 683, 42, 700, part.color)
    if (card.full) print(number(part.tokens), left, 721, 22, 500, '#dde8fd', 'left', 196, true)
  }
  box(60, 756, 1080, 1, '#475974')
  print('OpenToken', 60, 811, 32, 780)
  print('opentoken2.vercel.app/year', 1140, 810, 25, 600, '#c8e0ff', 'right', 850, true)
}
