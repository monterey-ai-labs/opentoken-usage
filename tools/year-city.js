// Both views use exactly the information a recipient of the link sees.
function yearCity($, months, url, returnToStart) {
  const sky = yearSky()
  const lights = ['day', 'sunset', 'night']
  const bands = ['under 25%', '25% to under 50%', '50% to under 75%', '75–100%']
  const canvas = $('skyCanvas')
  const menu = $('skyMonth')
  const manual = $('skyManual')
  let scene, selected
  function clearLink() {
    manual.value = ''
    manual.hidden = true
    $('skyStatus').textContent = ''
  }
  function clear() {
    scene = selected = undefined
    $('sky').hidden = true
    menu.replaceChildren()
    $('skyCity').removeAttribute('href')
    for (const id of ['skyTitle', 'skySource', 'skyValue', 'skyDetail']) $(id).textContent = ''
    canvas.width = 0
    clearLink()
  }
  function draw() {
    for (const id of lights) $(id).setAttribute('aria-pressed', String(id === scene.light))
    $('skyDetail').textContent = sky.describe(scene)
    paintSky(canvas, scene, selected)
  }
  function select(index) {
    const building = scene?.buildings[index]
    if (!building) return
    selected = index
    menu.value = String(index)
    const amount = building.floors + (building.floors === 1 ? ' floor' : ' floors')
    $('skyValue').textContent = amount + ' · ' + bands[scene.bands[index]] + ' from cache'
    $('skyCity').href = 'https://opentoken2.vercel.app/city' + sky.city(scene, index)
    $('skyCity').textContent = 'Edit ' + months[index] + ' in Open City ↗'
    draw()
  }
  function show(next, received) {
    clear()
    if (!next) return
    scene = next
    const panel = $('sky')
    const before = received ? $('received') : document.querySelector('.chartGrid')
    before.before(panel)
    panel.hidden = false
    $('skyTitle').textContent = (received ? 'A shared skyline' : 'Your skyline') + ' · ' + scene.year
    $('skySource').textContent =
      (received ? 'Anyone can edit this link. These figures are unverified. ' : '') +
      (scene.partial ? 'Some records are missing or incomplete.' : '')
    $('buildMine').hidden = !received
    $('copySky').className = received ? '' : 'primary'
    scene.buildings.forEach((building, i) => {
      if (building) menu.add(new Option(months[i], String(i)))
    })
    select(scene.buildings.findIndex((b) => b?.floors === 6))
  }
  for (const light of lights) {
    $(light).onclick = () => {
      if (!scene || scene.light === light) return
      clearLink()
      scene = sky.parse(scene.hash.replace('.' + scene.light + '.', '.' + light + '.'))
      draw()
    }
  }
  canvas.onclick = (event) => {
    const box = canvas.getBoundingClientRect()
    if (!scene || !box.width) return
    const x = ((event.clientX - box.left) * canvas.width) / box.width
    select(Math.round((x - 104) / 112))
  }
  menu.onchange = () => select(+menu.value)
  $('buildMine').onclick = returnToStart
  $('copySky').onclick = async () => {
    if (!scene) return
    clearLink()
    const which = scene
    const link = url + which.hash
    try {
      await navigator.clipboard.writeText(link)
      if (which === scene) $('skyStatus').textContent = 'Skyline link copied'
    } catch {
      if (which !== scene) return
      manual.hidden = false
      manual.value = link
      manual.focus()
      manual.select()
      $('skyStatus').textContent = 'Copy this link to share the skyline.'
    }
  }
  $('saveSky').onclick = () => {
    if (!scene) return
    const picture = document.createElement('canvas')
    paintSky(picture, scene)
    const a = document.createElement('a')
    a.download = 'OpenToken-skyline-' + scene.year + '-' + scene.light + '.png'
    a.href = picture.toDataURL('image/png')
    document.body.append(a)
    a.click()
    a.remove()
    picture.width = 0
  }
  return {
    clear,
    report: (summary) => show(sky.make(summary, scene?.light), false),
    shared: (hash, visible) => {
      const decoded = sky.parse(hash)
      if (visible) show(decoded, true)
      return !!decoded
    },
  }
}
