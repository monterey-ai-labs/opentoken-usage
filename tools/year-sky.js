// One postcard, 360 by 225 logical pixels. All twelve lots use the same
// foundation and story height, even when a month is selected.
function paintSky(canvas, scene, selected = -1, illustration = false) {
  canvas.width = 1440
  canvas.height = 900
  const c = canvas.getContext('2d', { willReadFrequently: true })
  c.scale(4, 4)
  c.imageSmoothingEnabled = false
  const night = scene.light === 'night'
  const day = scene.light === 'day'
  const ink = night ? '#161632' : '#272440'
  const cream = '#fff2ce'
  const gold = '#ffcc61'
  const dock = 158
  const water = 180
  const lot = (i) => 26 + 28 * i
  const floorTop = (b) => dock - 4 - b.floors * 13

  // Independent seeds keep the scenery still as the buildings change.
  function random(seed) {
    return (limit) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return Math.floor((seed / 4294967296) * limit)
    }
  }
  function mix(a, b, amount) {
    let color = '#'
    for (let i = 1; i < 7; i += 2) {
      const start = parseInt(a.slice(i, i + 2), 16)
      const end = parseInt(b.slice(i, i + 2), 16)
      color += Math.round(start + (end - start) * amount)
        .toString(16)
        .padStart(2, '0')
    }
    return color
  }
  function box(x, y, w, h, color) {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  function line(x, y, dx, dy, color, width = 1) {
    const n = Math.max(Math.abs(dx), Math.abs(dy), 1)
    for (let i = 0; i <= n; i++) {
      box(x + Math.round((dx * i) / n), y + Math.round((dy * i) / n), width, width, color)
    }
  }
  function oval(x, y, w, h, color) {
    for (let i = -h; i <= h; i++) {
      const span = Math.round(w * Math.sqrt(1 - (i / (h + 0.3)) ** 2))
      box(x - span, y + i, span * 2 + 1, 1, color)
    }
  }
  function bands(y, height, colors) {
    for (let i = 0; i < height; i++) {
      const step = (i / height) * (colors.length - 1)
      const j = Math.floor(step)
      box(0, y + i, 360, 1, mix(colors[j], colors[j + 1], step - j))
    }
  }
  function twinkle(x, y, color) {
    box(x - 1, y, 3, 1, color)
    box(x, y - 2, 1, 5, color)
  }

  function sky() {
    const roll = random(240)
    const colors = night
      ? ['#101439', '#202260', '#474399', '#a26ab3', '#f09a9c']
      : day
        ? ['#59b5ed', '#84d4ff', '#b9ebfb', '#ffedce']
        : ['#35306e', '#8a5f9f', '#f08d91', '#ffbd81', '#ffe4a4']
    bands(0, dock, colors)
    // Keep the moon above the gap between lots, even at six floors.
    const sunX = 264,
      sunY = day ? 61 : night ? 56 : 78
    if (!day) {
      const stars = night ? 154 : 42
      for (let i = 0; i < stars; i++) {
        const x = roll(360),
          y = roll(night ? 104 : 61)
        if (y < 39 && x > 6 && x < 350) continue
        if (i % 15 === 0) twinkle(x, y, '#ffe9ac')
        else box(x, y, 1, 1, i % 3 ? '#fff5de77' : '#e7ecff')
      }
    }
    if (night) {
      for (let i = 0; i < 24; i++) {
        box(184 - i, 56 + Math.floor(i / 2), 1, 1, mix('#40408d', '#fff6cb', i / 24))
      }
      twinkle(160, 68, cream)
    }
    const size = night ? 14 : day ? 17 : 20
    for (const r of [15, 8, 3]) oval(sunX, sunY, size + r, size + r, '#fff3bc16')
    oval(sunX, sunY, size, size, night ? '#ffe2a1' : '#fff7c9')
    if (night) {
      oval(sunX - 2, sunY - 2, 12, 12, '#fff6d3')
      for (const [x, y, w] of [
        [5, -5, 2],
        [-7, 4, 2],
        [-4, 1, 1],
        [7, 2, 1],
        [-5, -8, 1],
      ]) {
        oval(sunX + x, sunY + y, w, w, '#ffe9b5')
      }
    }
    const clouds = night
      ? ['#534897', '#7764b9', '#ae85ce']
      : day
        ? ['#b9d6ef', '#e2f2fa', '#fffdf0']
        : ['#db7091', '#ff9b90', '#ffd398']
    function cloud(x, y, size) {
      const lobes = [
        [0, 0.35],
        [1, 0.68],
        [2, 1.16],
        [3, 0.78],
        [4, 0.8],
        [5, 0.52],
        [6, 0.28],
      ]
      for (const [offset, weight] of lobes) {
        const h = Math.floor(size * weight) + roll(3)
        const w = h + 3
        for (let i = -w; i <= w; i++) {
          const dy = Math.round(h * Math.sqrt(1 - (i / w) ** 2))
          if (!dy) continue
          const u = x + offset * size + i
          box(u, y - dy, 1, dy, clouds[2])
          if (dy > 2) box(u, y - dy + 2, 1, dy - 2, clouds[1])
        }
      }
      box(x - 11, y, 6 * size + 20, 1, clouds[1])
      box(x - 3, y + 1, 6 * size + 12, 2, clouds[0])
      box(x + 7, y + 4, 3 * size, 1, clouds[0])
      box(x - 17, y + 3, 12, 1, clouds[1])
      box(x + size * 5, y + 5, 2 * size, 1, clouds[0])
    }
    for (const p of [
      [-9, 63, 11],
      [82, 79, 6],
      [310, 63, 10],
      [210, 91, 5],
      [144, 108, 12],
      [-15, 105, 15],
      [304, 106, 14],
    ])
      cloud(...p)
    if (!night) {
      for (const [x, y] of [
        [177, 54],
        [169, 60],
        [186, 58],
        [195, 64],
        [181, 67],
      ]) {
        box(x - 3, y - 1, 2, 1, '#39345b')
        box(x + 2, y - 1, 2, 1, '#39345b')
        box(x - 1, y, 3, 1, '#39345b')
        box(x, y + 1, 1, 1, '#39345b')
      }
    }
  }

  function coast() {
    const roll = random(277)
    const cliffs = night
      ? ['#6454a0', '#413e84', '#292e65']
      : day
        ? ['#88afc4', '#6599b6', '#407892']
        : ['#c97992', '#8a5881', '#534679']
    for (let i = 0; i < 3; i++) {
      let bump = 0
      for (let x = 0; x < 360; x++) {
        bump = Math.max(-5, Math.min(5, bump + roll(3) - 1))
        const y = Math.round(112 + i * 15 + 12 * Math.sin(x / 53 + i * 3) + 5 * Math.cos(x / 16) + bump)
        box(x, y, 1, dock - y, cliffs[i])
        if (roll(5) === 0 && !day) box(x, y + 2 + roll(8), 1 + roll(2), 1, '#ffbd86')
      }
    }
    // The far shore and the suspension bridge behind the town.
    const steel = day ? '#665982' : night ? '#343169' : '#794e75'
    const cable = day ? '#a96364' : night ? '#dba2af' : '#ffc192'
    const light = day ? '#ffb076' : '#ffe1a1'
    for (let x = 0; x < 360; x++) {
      const t = ((x + 130) % 142) / 142
      const y = Math.round(91 + 89 * t * (1 - t))
      if (x % 7 === 0) box(x, y, 1, 120 - y, cable)
      box(x, y, 1, 1, x % 4 ? steel : light)
    }
    for (const x of [12, 154, 296]) {
      for (const d of [-3, 2]) {
        box(x + d, 89, 2, 64, steel)
        box(x + d, 88, 2, 1, light)
      }
      for (const y of [92, 96, 107, 126]) box(x - 3, y, 7, 2, steel)
    }
    box(0, 119, 360, 3, steel)
    for (let x = 1; x < 360; x += 7) box(x, 118, 1, 1, light)
    bands(145, 14, day ? ['#84b8cc', '#3e889e'] : ['#3b4c86', '#283460'])
    for (let i = 0; i < 50; i++) box(roll(360), 146 + roll(9), 1 + roll(4), 1, '#ffe9b769')
  }

  const leaves = night
    ? ['#10334e', '#146267', '#40a27e', '#77bd79']
    : day
      ? ['#215d5e', '#348967', '#75bc67', '#b0db65']
      : ['#253659', '#30616a', '#65a573', '#bfcd69']
  function tree(x, y, size, seed) {
    const roll = random(seed * 211)
    const [dark, core, leaf, light] = leaves
    const h = size * 2 + 3
    box(x - 1, y - h, 2, h, ink)
    if (size > 4 && seed % 3 === 1) {
      for (let i = 0; i < 4; i++) {
        const v = y - 4 - size * 4 + i * size
        const w = size - 3 + i
        for (let j = 0; j <= w; j++) {
          box(x - j, v + j, 2 * j + 1, 1, dark)
          box(x - j, v + j, j + 1, 1, core)
          box(x - j, v + j, 1, 1, leaf)
        }
      }
      return
    }
    line(x, y - size, 4, -5, ink)
    line(x - 1, y - size + 2, -4, -5, ink)
    for (const [dx, dy] of [
      [-2, 0],
      [2, -1],
      [0, -size],
    ]) {
      const u = x + dx
      const v = y - h + dy
      oval(u, v, size, size, dark)
      oval(u, v - 1, size - 1, size - 1, core)
      oval(u - 1, v - 2, size - 2, size - 2, leaf)
      for (let j = 0; j < 14; j++) {
        const k = roll(size * 2 - 1) - size + 1
        const a = roll(size * 2 - 1) - size + 1
        if (k * k + a * a < size * size) box(u + k, v + a, 1 + roll(2), 1, a < -1 ? light : dark)
      }
    }
  }
  function garden(x, y, w, seed) {
    const roll = random(seed * 61)
    for (let i = 0; i < w; i++) {
      const h = roll(3) + 1
      box(x + i, y - h, 1, h, leaves[1 + roll(2)])
      if (roll(3) === 1) box(x + i, y - h - 1, 1, 1, [gold, '#ff8b97', cream][roll(3)])
    }
    box(x, y, w, 1, '#c36351')
    box(x + 1, y + 1, w - 2, 1, ink)
  }
  function lamp(x) {
    box(x, dock - 10, 1, 11, ink)
    box(x - 1, dock - 1, 3, 2, ink)
    if (!day) {
      oval(x, dock - 10, 6, 6, '#ffcb5315')
      oval(x, dock - 10, 4, 4, '#ffc84d22')
    }
    box(x - 1, dock - 12, 3, 4, day ? '#efe4cf' : gold)
    box(x, dock - 11, 1, 2, cream)
    box(x - 2, dock - 12, 5, 1, ink)
    box(x, dock - 13, 1, 1, ink)
  }

  function building(i, b) {
    const x = lot(i),
      y = floorTop(b),
      roll = random(121 + 5 * i)
    const wall = b.wall,
      roof = b.roof,
      trim = b.accent
    const light = mix(wall, cream, 0.44),
      side = mix(wall, ink, 0.38)
    const tile = mix(roof, ink, 0.46),
      edge = mix(roof, cream, 0.34)
    const shade = mix(trim, ink, 0.52)
    const shop = b.type === 'shop',
      columns = b.type === 'temple' || b.type === 'park'
    const glass = day ? '#385477' : '#27294e'
    const frame = mix(wall, ink, 0.72)
    const tall = b.type === 'tower'

    function windowAt(u, v, width, height, forced, arch) {
      const lit = forced || roll(10) < (day ? 2 : night ? 8 : 6)
      const panel = lit ? [gold, '#ffe99a', '#ffa869'][roll(3)] : glass
      const top = arch ? 1 : 0
      box(u, v + top, width, height - top, frame)
      if (arch) box(u + 1, v, width - 2, 1, frame)
      box(u + 1, v + 1, width - 2, height - 2, panel)
      box(u + 1, v + 2, width - 2, 1, lit ? cream : '#6684ac')
      box(u + 1, v + height - 2, width - 2, 1, lit ? '#f49a59' : '#414572')
      if (width > 4) box(u + Math.floor(width / 2), v + 1, 1, height - 2, lit ? '#be743b' : frame)
      box(u - 1, v + height, width + 2, 1, light)
    }

    // Brickwork, corner stones and thin cast shadows between houses.
    box(x - 12, y, 25, dock - y, ink)
    box(x - 11, y, 23, dock - y, side)
    box(x - 11, y + 1, 20, dock - y - 1, wall)
    box(x - 11, y + 1, 1, dock - y - 1, light)
    for (let j = 0; j < 4 * b.floors; j++) {
      box(x - 10 + roll(17), y + 1 + roll(dock - y - 1), 1 + roll(2), 1, side)
    }

    for (let k = 1; k < b.floors; k++) {
      const v = dock - 17 - 13 * k
      if (columns || tall) {
        for (const off of [-10, 9]) box(x + off, v, 1, 13, trim)
        if (columns) box(x - 10, v + 1, 20, 1, light)
      } else {
        box(x - 11, v + 12, 23, 1, side)
        box(x - 11, v + 11, 21, 1, light)
      }
      if (tall) {
        for (const off of [-8, -3, 2]) windowAt(x + off, v + 2, 4, 9, false, false)
        box(x + 7, v + 2, 1, 9, trim)
      } else if (columns || i % 3 === 0) {
        for (const off of [-8, -2, 4]) windowAt(x + off, v + 2, 4, 8, false, true)
      } else {
        for (const off of [-8, 1]) {
          windowAt(x + off, v + 2, 6, 8, false, i % 2 === 1)
          box(x + off - 1, v + 3, 1, 6, trim)
          box(x + off + 6, v + 3, 1, 6, trim)
        }
      }
      if (b.feature === 'balcony' && k % 2 === 1) balcony(v + 10)
      if (b.feature === 'garden' && k % 2 === 0) garden(x - 8, v + 10, 15, i + k)
    }

    function balcony(v) {
      box(x - 10, v - 3, 20, 1, shade)
      for (let j = -10; j < 11; j += 2) box(x + j, v - 3, 1, 4, shade)
      box(x - 11, v, 23, 1, trim)
      box(x - 11, v + 1, 23, 1, ink)
    }
    // Each frontage has a lit door, with either a shopfront or a stoop.
    const ground = dock - 17
    box(x - 11, ground, 23, 1, trim)
    box(x - 10, ground + 1, 22, 1, side)
    box(x - 11, dock - 2, 23, 2, shade)
    const door = shop ? x + 3 : x - 3
    if (shop) {
      windowAt(x - 9, ground + 5, 11, 9, true, false)
      box(x - 9, ground + 10, 11, 1, trim)
    } else {
      for (const off of [-9, 5]) windowAt(x + off, ground + 5, 4, 8, false, true)
    }
    box(door, ground + 5, 6, 12, shade)
    box(door + 1, ground + 4, 4, 1, shade)
    box(door + 1, ground + 5, 4, 11, trim)
    box(door + 2, ground + 6, 2, 5, day ? cream : gold)
    box(door + 4, ground + 13, 1, 1, cream)
    box(door - 1, dock - 1, 8, 1, side)
    if (columns) {
      for (const off of [-10, -4, 3, 9]) {
        box(x + off, ground + 4, 1, 11, light)
        box(x + off - 1, ground + 3, 3, 1, trim)
        box(x + off - 1, ground + 15, 3, 1, light)
      }
    }
    if (shop || b.feature === 'sign') {
      for (let j = 0; j < 7; j++) {
        box(x - 11 + j * 3, ground + 1, 3, 3, j % 2 ? cream : trim)
        box(x - 11 + j * 3, ground + 4, 3, 1, j % 2 ? light : shade)
      }
    }
    if (b.feature === 'garden') {
      garden(x - 12, dock - 3, 8, i + 1)
      garden(x + 4, dock - 3, 8, i + 2)
    }
    if (b.feature === 'balcony' && b.floors === 1) balcony(ground + 5)
    if (b.feature === 'sign') {
      box(x + 8, ground + 2, 6, 1, ink)
      box(x + 10, ground + 3, 1, 4, ink)
      box(x + 8, ground + 5, 6, 7, shade)
      box(x + 9, ground + 6, 4, 5, trim)
      box(x + 10, ground + 7, 2, 3, cream)
    }

    // The roof silhouette and ornament follow the shared Open City design.
    if (b.style === 'gable') {
      box(x + 6, y - 9, 3, 7, side)
      box(x + 5, y - 10, 5, 1, trim)
      for (let j = 0; j < 10; j++) {
        const d = Math.round(1.3 * j)
        box(x - d, y - 10 + j, d * 2 + 1, 1, roof)
        if (d > 3) box(x - d + 3, y - 10 + j, d * 2 - 5, 1, wall)
        box(x - d, y - 10 + j, 2, 1, edge)
        box(x + d - 1, y - 10 + j, 2, 1, tile)
      }
      box(x - 2, y - 5, 5, 5, trim)
      box(x - 1, y - 4, 3, 3, day ? glass : gold)
    } else if (b.style === 'hip') {
      for (let j = 0; j < 8; j++) {
        box(x - 5 - j, y - 8 + j, 11 + 2 * j, 1, roof)
        box(x + 4, y - 8 + j, 2 + j, 1, tile)
        box(x - 5 - j, y - 8 + j, 2 + j, 1, edge)
      }
      box(x - 5, y - 9, 11, 1, tile)
      for (let j = 0; j < 5; j++) box(x - 4 + j * 2, y - 6, 1, 5, '#10103632')
    } else if (b.style === 'dome') {
      for (let j = 0; j < 10; j++) {
        const d = Math.round(10 * Math.sqrt(1 - ((9 - j) / 9.3) ** 2))
        box(x - d, y - 10 + j, 2 * d + 1, 1, roof)
        box(x + d - Math.floor(j / 3), y - 10 + j, 1 + Math.floor(j / 3), 1, tile)
        box(x - Math.round(d / 2), y - 10 + j, 1, 1, edge)
      }
      box(x, y - 13, 1, 4, trim)
      box(x - 1, y - 13, 3, 2, gold)
    } else {
      box(x - 11, y - 4, 23, 4, roof)
      box(x - 12, y - 5, 25, 1, edge)
      box(x - 11, y - 1, 23, 1, tile)
      box(x + 5, y - 8, 4, 3, side)
      box(x + 4, y - 8, 6, 1, trim)
      for (let j = -9; j <= 8; j += 4) box(x + j, y - 3, 2, 1, edge)
    }
    box(x - 13, y - 1, 27, 2, tile)
    box(x - 13, y - 1, 25, 1, roof)
    box(x - 12, y + 1, 24, 1, trim)
    if (b.feature === 'solar') {
      for (let j = 0; j < 5; j++) {
        const u = x - 5 - Math.floor(j / 2)
        box(u, y - 7 + j, 14, 1, cream)
        if (j % 2) {
          for (let k = 0; k < 4; k++) box(u + 1 + 3 * k, y - 7 + j, 2, 1, '#224c99')
        }
      }
    }
    if (b.feature === 'clock') {
      oval(x, y + 1, 5, 5, shade)
      oval(x, y + 1, 4, 4, cream)
      line(x, y + 1, 0, -3, ink)
      line(x, y + 1, 2, 1, ink)
      box(x, y + 1, 1, 1, '#ce5533')
    }
  }

  function waterfront() {
    for (let i = -1; i <= 12; i++) {
      const b = scene.buildings[i]
      const x = lot(i)
      if (!b) {
        const offset = i % 2 ? 5 : -5
        tree(x + offset, dock, 5, 19 + i)
        tree(x - offset, dock, 6 + ((i + 1) % 3), 30 + i)
        garden(x - 10, dock - 2, 20, 412 + i)
      } else building(i, b)
    }
    for (let i = 0; i <= 12; i++) {
      const x = lot(i) - 14
      if (i % 3 === 0) tree(x, dock, 4, i + 20)
      else lamp(x)
    }
    box(0, dock, 360, 1, ink)
    box(0, dock + 1, 360, 3, day ? '#ddbaa3' : '#9c747e')
    for (let i = 0; i < 360; i += 7) box(i, dock + 2, 1, 1, ink)
    box(0, dock + 4, 360, 1, cream)
  }

  function harbor() {
    const roll = random(471)
    const colors = day
      ? ['#368ba9', '#2a93ae', '#4cb5bf']
      : night
        ? ['#173063', '#263765', '#121c46']
        : ['#3b4777', '#5f5484', '#353969']
    bands(water, 225 - water, colors)
    // Reflect the town itself in narrow broken strokes, with longer
    // ripples farther from the quay. Pixel reads use physical coordinates.
    const height = dock - 52
    const image = c.getImageData(0, 4 * (dock - height), canvas.width, 4 * height).data
    for (let y = water; y < 225; y++) {
      const depth = y - water
      const source = Math.max(0, height - 1 - Math.round(depth * 2.2) - roll(4))
      c.globalAlpha = 0.78 - depth / 85
      for (let x = 0; x < 360;) {
        const length = 1 + roll(4 + Math.floor(depth / 8))
        const from = (360 + x + roll(3) - 1 + Math.round(2 * Math.sin(y * 2 + x / 23))) % 360
        const p = (source * canvas.width + from) * 16
        if (roll(7)) {
          box(x, y, length, 1, 'rgb(' + image[p] + ',' + image[p + 1] + ',' + image[p + 2] + ')')
        }
        x += length
      }
    }
    c.globalAlpha = 1
    for (let i = 0; i < 180; i++) {
      const x = roll(360),
        y = water + roll(45)
      box(x, y, 1 + roll(10), 1, i % 3 ? '#171a4b66' : '#9debff6b')
    }
    for (let i = 0; i < 12; i++) {
      const x = lot(i)
      if (!scene.buildings[i]) continue
      for (let j = 0; j < 14; j++) {
        box(x + roll(8) - 4, water + roll(29), 1 + roll(5), 1, day ? '#ffefb47a' : '#ffce746b')
      }
    }

    // Harbor launch, its wheelhouse, running lights and wake.
    const x = 220
    const paper = '#fff4d5',
      glass = day ? '#356585' : '#484064'
    for (let j = 0; j < 4; j++) {
      box(x - 10 - roll(14), 208 + j * 2, 18 + roll(18), 1, '#c3e9ef')
      box(x - 40 - roll(6), 211 + j, 6 + roll(10), 1, '#a7e2f2')
    }
    box(x + 31, 186, 1, 13, ink)
    box(x + 32, 187, 6, 3, '#ff643f')
    box(x + 25, 193, 14, 6, paper)
    box(x + 24, 192, 16, 1, ink)
    for (let j = 0; j < 3; j++) box(x + 27 + j * 4, 194, 3, 3, glass)
    box(x + 13, 193, 6, 7, '#f35e36')
    box(x + 13, 192, 6, 2, ink)
    box(x + 4, 198, 40, 7, paper)
    box(x + 3, 198, 41, 1, ink)
    for (let j = 0; j < 9; j++) box(x + 6 + j * 4, 200, 3, 3, j % 3 ? glass : gold)
    box(x, 204, 55, 1, paper)
    for (let j = 0; j < 6; j++) box(x + j, 205 + j, 54 - 2 * j, 1, j > 3 ? '#eb6344' : ink)
    box(x + 3, 206, 32, 1, gold)
    box(x + 47, 206, 2, 1, cream)
    box(x + 4, 211, 46, 1, cream)
    for (let j = 0; j < 19; j++) {
      box(x + roll(44), 212 + roll(6), 3 + roll(8), 1, j % 3 ? '#121e52a1' : '#f393726b')
    }
  }

  // Text is set at full resolution rather than enlarged from a bitmap.
  function label(text, x, y, size, weight, color, align = 'left', max = 360) {
    c.fillStyle = color
    c.font = weight + ' ' + size + 'px -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif'
    c.textAlign = align
    c.fillText(text, x, y, max)
  }
  function calendar() {
    box(0, dock + 5, 360, 17, '#141934')
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    names.forEach((name, i) => {
      const x = lot(i)
      const focus = i === selected
      if (focus) {
        box(x - 13, dock + 5, 26, 17, gold)
        const b = scene.buildings[i]
        const top = b ? floorTop(b) - 22 : dock - 43
        box(x - 6, top - 1, 13, 2, ink)
        for (let row = 0; row < 6; row++) {
          box(x - 6 + row, top + row, 13 - row * 2, 2, ink)
          box(x - 5 + row, top + row, 11 - row * 2, 1, gold)
        }
      }
      label(name, x, 175, 10.2, 680, focus ? ink : cream, 'center', 24)
    })
  }

  function header() {
    const front = day ? '#14305c' : '#fff6de'
    const sub = day ? '#153957' : '#f4e5f3'
    // Five-bit rows, with a two-pixel extrusion in the shade.
    const numbers = [
      [14, 27, 27, 27, 27, 27, 14],
      [4, 12, 4, 4, 4, 4, 14],
      [30, 3, 3, 14, 24, 24, 31],
      [30, 3, 3, 14, 3, 3, 30],
      [3, 7, 15, 27, 31, 3, 3],
      [31, 24, 24, 30, 3, 3, 30],
      [14, 24, 24, 30, 27, 27, 14],
      [31, 3, 3, 6, 6, 12, 12],
      [14, 27, 27, 14, 27, 27, 14],
      [14, 27, 27, 15, 3, 3, 14],
    ]
    const digits = String(scene.year).split('')
    for (const offset of [2, 0]) {
      digits.forEach((digit, k) => {
        numbers[Number(digit)].forEach((row, i) => {
          for (let j = 0; j < 5; j++)
            if (row & (16 >> j)) {
              box(
                13 + k * 18 + j * 3,
                13 + 3 * i + offset,
                3,
                3,
                offset ? (day ? '#d8f7ff' : '#c86e68') : day ? front : gold,
              )
            }
        })
      })
    }
    label(illustration ? 'Example skyline' : 'My coding skyline', 92, 25, 17, 780, front, 'left', 162)
    label('Height = relative token use', 93, 38, 10, 560, sub, 'left', 155)
    // The warped grid of the OpenToken mark.
    c.strokeStyle = front
    c.lineWidth = 0.85
    c.strokeRect(268, 15, 10, 10)
    c.beginPath()
    for (const d of [2.5, 5, 7.5]) {
      c.moveTo(268 + d, 15)
      c.bezierCurveTo(268 + d, 18, 270 + d, 21, 268 + d, 25)
      c.moveTo(268, 15 + d)
      c.bezierCurveTo(271, 15 + d, 274, 13 + d, 278, 15 + d)
    }
    c.stroke()
    label('OpenToken', 282, 24, 11.3, 730, front, 'left', 66)
    if (scene.partial) label('Partial logs', 347, 38, 10, 640, sub, 'right')
  }

  sky()
  coast()
  waterfront()
  harbor()
  calendar()
  header()
}
