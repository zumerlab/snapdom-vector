/** Integration checks for the paid plugin against the locally mounted v3 build. */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { serve } from './serve.mjs'
import { loadChromium, instrument, openFixture, check, report } from './harness.mjs'
import { buildVector } from '../build.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// The package ships ONE built file, not `src/`. It is rebuilt here so the checks at the end of
// this suite judge the bundle of THIS source, never a stale one left in the working tree.
await buildVector({ logLevel: 'silent' })
const server = await serve(0)
const browser = await (await loadChromium()).launch()
try {
  const page = await browser.newPage()
  // toFigma() writes the clipboard, and the check reads it back.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: `http://localhost:${server.port}` })
  const { errors } = instrument(page)
  await openFixture(page, `http://localhost:${server.port}/test/fixtures/vector.html`)
  const results = await page.evaluate(async () => {
    const { snapdom } = await import('@zumer/snapdom')
    const { vector } = await import('@zumer/snapdom-vector')
    const { validate } = await import('@zumer/svd')
    const checks = []
    const test = (name, ok, detail = '') => checks.push({ name, ok, detail })
    const style = document.createElement('style')
    style.textContent = '@font-face{font-family:VectorFixture;src:url(/demo/fonts/Inter-400.ttf)}'
    document.head.appendChild(style)
    const holder = document.createElement('div')
    holder.style.cssText = 'width:320px'
    holder.innerHTML = '<div id="plugin-target" style="box-sizing:border-box;width:100%;padding:12px;border:2px solid black;font:16px VectorFixture;background:white">' +
      '<p id="plugin-keep">Keep this sentence</p><p id="plugin-drop">Drop this sentence</p></div>'
    document.body.appendChild(holder)
    const el = holder.firstElementChild
    await document.fonts.load('16px VectorFixture')
    const textOf = (doc) => Object.values(doc.nodes).map(n => n.text?.characters || '').join('\n')
    const fontsOf = (doc) => Object.values(doc.assets).filter(a => a.kind === 'font').length
    const plugin = vector({ silent: true, embedFonts: false, exclude: '#plugin-drop' })
    const result = await snapdom(el, { plugins: [plugin], embedFonts: true })
    const doc = await result.toVector()
    test('v3 result exposes the vector exporters', ['toVector', 'toVectorSvg', 'toVectorFigmaClipboard'].every(k => typeof result[k] === 'function'))
    test('the exported document validates', validate(doc).ok)
    test('factory exclusions survive normalized core defaults', !textOf(doc).includes('Drop this sentence'))
    test('factory embedFonts:false survives core embedFonts:true', fontsOf(doc) === 0)
    test('a border-box percentage root keeps its captured width', Math.abs(doc.capture.root.w - el.getBoundingClientRect().width) < 0.1, `${doc.capture.root.w}px`)
    test('the mounted border-box clone has no geometry drift', doc.report.drift.max < 0.1, JSON.stringify(doc.report.drift))
    const svg = await result.toVectorSvg()
    test('SVG uses the same factory exclusion', !svg.includes('Drop this sentence'))
    const h2d = await result.toVectorFigmaClipboard({ vectorFallback: false })
    test('Figma clipboard uses the same factory exclusion', !h2d.json.includes('Drop this sentence'))

    const overridden = await result.toVector({ exclude: [], embedFonts: true })
    test('explicit per-export options override factory defaults', textOf(overridden).includes('Drop this sentence') && fontsOf(overridden) > 0)
    const mutated = { exclude: [] }
    const queued = result.toVector(mutated)
    mutated.exclude = '#plugin-keep'
    test('queued export options retain their call-time value', textOf(await queued).includes('Keep this sentence'))

    const hookResult = await snapdom(el, {
      plugins: [vector({ silent: true, exclude: '#plugin-drop', embedFonts: false }), {
        name: 'vector-export-options',
        beforeExport(_ctx, payload) { payload.options.exclude = '#plugin-keep'; payload.options.embedFonts = true },
      }],
      embedFonts: false,
    })
    const hooked = await hookResult.toVector()
    test('beforeExport mutations override factory defaults', !textOf(hooked).includes('Keep this sentence') && textOf(hooked).includes('Drop this sentence') && fontsOf(hooked) > 0)
    const pushedResult = await snapdom(el, {
      plugins: [vector({ silent: true, exclude: ['#plugin-drop'] }), {
        name: 'vector-export-push',
        beforeExport(_ctx, payload) { payload.options.exclude.push('#plugin-keep') },
      }],
    })
    const pushed = await pushedResult.toVector()
    test('in-place beforeExport array mutations override factory defaults', !textOf(pushed).includes('Keep this sentence') && textOf(pushed).includes('Drop this sentence'))
    // The public entry is what customers get: two exports, one option.
    const publicModule = await import('/src/public.js')
    test('the public entry exports only vector and default', JSON.stringify(Object.keys(publicModule).sort()) === '["default","vector"]')
    const pub = await snapdom(el, { plugins: [publicModule.vector({ exclude: '#plugin-drop', mode: 'replica' })] })
    test('the public plugin adds toVector and toFigma and nothing else',
      typeof pub.toVector === 'function' && typeof pub.toFigma === 'function' && pub.toVectorSvg === undefined && pub.toVectorFigmaClipboard === undefined)
    // Losing the network after capture must not lose an already embedded face.
    const originalFetch = window.fetch
    let publicSvg, fontRequests = 0
    try {
      window.fetch = async (url, ...args) => {
        if (!String(url.url || url).includes('/demo/fonts/Inter-400.ttf')) return originalFetch(url, ...args)
        fontRequests++
        throw new Error('Offline after capture')
      }
      publicSvg = await pub.toVector()
    } finally { window.fetch = originalFetch }
    test('toVector() reuses the captured font offline without fetching it again',
      !fontRequests && publicSvg.includes('data:font/ttf;base64,') && publicSvg.includes('textLength='), `${fontRequests} font requests`)
    test('toVector() returns a standalone SVG string', typeof publicSvg === 'string' && /^\s*(<\?xml[^>]*>\s*)?<svg/.test(publicSvg) && !publicSvg.includes('foreignObject'), publicSvg.slice(0, 40))
    test('toVector() keeps the text and honours the factory exclude', publicSvg.includes('Keep this sentence') && !publicSvg.includes('Drop this sentence'))
    test('a call-time exclude wins over the factory default', (await pub.toVector({ exclude: [] })).includes('Drop this sentence'))
    await pub.toFigma()
    const [item] = await navigator.clipboard.read()
    const pasted = item.types.includes('text/html') ? await (await item.getType('text/html')).text() : ''
    test('toFigma() puts Figma paste HTML on the clipboard without the excluded text', pasted.length > 100 && !pasted.includes('Drop this sentence'), `${pasted.length} chars`)

    // What the customer installs is the BUILT bundle (`dist/snapdom-vector.mjs`, minified), and
    // `index.js` is the door to it. The suites above import `src/`, so they are blind to a bundle
    // that is missing, mis-exported or changed by minification — these four are not.
    const built = await import('/dist/snapdom-vector.mjs')
    const door = await import('/index.js')
    test('the built bundle exports only vector and default', JSON.stringify(Object.keys(built).sort()) === '["default","vector"]')
    test('index.js re-exports the built bundle', door.vector === built.vector && door.default === built.default)
    {
      // Same element, same options, the clock frozen: the bundle has to write the same file.
      const RealDate = Date
      class Frozen extends RealDate { constructor (...a) { if (a.length) super(...a); else super(1e12) } static now () { return 1e12 } }
      globalThis.Date = Frozen
      try {
        const fromSource = await (await snapdom(el, { plugins: [publicModule.vector({ exclude: '#plugin-drop' })] })).toVector()
        const fromBundle = await (await snapdom(el, { plugins: [built.vector({ exclude: '#plugin-drop' })] })).toVector()
        test('the built bundle writes the same SVG as the source, byte for byte', fromSource === fromBundle,
          fromSource === fromBundle ? `${fromBundle.length} chars` : `source ${fromSource.length} chars, bundle ${fromBundle.length}`)
        const viaBundle = await snapdom(el, { plugins: [built.vector()] })
        test('the built plugin adds toVector and toFigma and nothing else',
          typeof viaBundle.toVector === 'function' && typeof viaBundle.toFigma === 'function' && viaBundle.toVectorSvg === undefined)
      } finally { globalThis.Date = RealDate }
    }

    el.querySelector('#plugin-keep').textContent = 'A later capture'
    const later = await snapdom(el, { plugins: [plugin] })
    const olderDoc = await result.toVector()
    const newerDoc = await later.toVector()
    test('a reused plugin instance keeps capture text separate', textOf(olderDoc).includes('Keep this sentence') && textOf(newerDoc).includes('A later capture'))
    const inline = document.createElement('div')
    inline.style.cssText = 'font:16px Arial'
    inline.innerHTML = '<span class="inline-drop">PRIVATE_SENTINEL</span><span>PUBLIC_SENTINEL</span>'
    holder.appendChild(inline)
    const inlineResult = await snapdom(inline, { plugins: [vector({ silent: true, exclude: '.inline-drop' })] })
    const inlineDoc = await inlineResult.toVector()
    test('inline exclusions remove text and layer names from SVD', !JSON.stringify(inlineDoc).includes('PRIVATE_SENTINEL') && textOf(inlineDoc).includes('PUBLIC_SENTINEL'))
    const inlineSvg = await inlineResult.toVectorSvg()
    test('inline exclusions remove text from SVG', !inlineSvg.includes('PRIVATE_SENTINEL') && inlineSvg.includes('PUBLIC_SENTINEL'))
    const inlineH2d = await inlineResult.toVectorFigmaClipboard({ vectorFallback: false })
    test('inline exclusions remove text from Figma clipboard', !inlineH2d.json.includes('PRIVATE_SENTINEL') && inlineH2d.json.includes('PUBLIC_SENTINEL'))
    // A late rewrite changes the SVG, leaving the clone with the original text.
    // Neither public export may deliver that clone, in either plugin order.
    const editable = publicModule.vector()
    const redact = {
      name: 'redact',
      afterRender (ctx) {
        ctx.dataURL = ctx.dataURL.replace('PRIVATE_SENTINEL', 'REMOVED')
        ctx.svgString = ctx.svgString.replace('PRIVATE_SENTINEL', 'REMOVED')
      },
    }
    let writes = 0
    navigator.clipboard.write = async () => { writes++ }
    try {
      for (const plugins of [[editable, redact], [redact, editable]]) {
        const shot = await snapdom(inline, { plugins })
        const outputs = await Promise.allSettled([shot.toVector(), shot.toFigma()])
        test(`redaction with ${plugins[0].name} first preserves only the final artifact`,
          shot.url.includes('REMOVED') && !shot.url.includes('PRIVATE_SENTINEL') &&
          outputs.every(o => o.status === 'rejected' && /afterRender.*afterClone/.test(o.reason.message)))
      }
      test('a rejected Figma export never starts a clipboard write', writes === 0)
    } finally { delete navigator.clipboard.write }

    const safe = await snapdom(inline, { plugins: [editable, {
      name: 'edit-clone',
      afterClone (ctx) { ctx.clone.firstElementChild.textContent = 'REMOVED' },
      afterRender (ctx) { return ctx.dataURL },
    }] })
    const safeSvg = await safe.toVector()
    test('a clone edit and read-only render hook still allow editable output',
      safeSvg.includes('REMOVED') && !safeSvg.includes('PRIVATE_SENTINEL'))

    // The selector's ancestor is outside the capture. Only the core's
    // placeholder rule can restore this style when the input is remounted.
    holder.className = 'placeholder-host'
    style.sheet.insertRule('.placeholder-host input::placeholder { color:#e81327; opacity:.6 }')
    const field = document.createElement('input')
    field.placeholder = 'July'
    holder.appendChild(field)
    const fieldSvg = await (await snapdom(field, { plugins: [editable] })).toVector()
    const hint = new DOMParser().parseFromString(fieldSvg, 'image/svg+xml').querySelector('text')
    test('placeholder text keeps its scoped color and opacity',
      hint?.textContent === 'July' && hint.getAttribute('fill') === '#e81327' &&
      Number(hint.closest('[opacity]')?.getAttribute('opacity')) === 0.6)

    // The text of an inline element belongs to its block's text node, so a gradient clipped to it has to reach those runs.
    const priced = document.createElement('p')
    priced.style.cssText = 'margin:0;padding:8px;font:bold 32px Arial;color:#111827;background:white'
    priced.innerHTML = 'Now <b style="background:linear-gradient(90deg,#2e4bf0,#db2777);-webkit-background-clip:text;background-clip:text;color:transparent">$89</b>'
    holder.appendChild(priced)
    const tinted = (canvas) => {
      const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
      let hits = 0
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] > 128 && Math.max(data[i], data[i + 2]) > 120 && data[i] + data[i + 2] - 2 * data[i + 1] > 100) hits++
      }
      return hits / (canvas.width * canvas.height)
    }
    const pricedResult = await snapdom(priced, { plugins: [publicModule.vector()] })
    const live = tinted(await pricedResult.toCanvas())
    const pricedSvg = await pricedResult.toVector()
    const img = new Image()
    img.src = URL.createObjectURL(new Blob([pricedSvg], { type: 'image/svg+xml' }))
    await img.decode()
    const drawn = document.createElement('canvas')
    drawn.width = img.naturalWidth
    drawn.height = img.naturalHeight
    drawn.getContext('2d').drawImage(img, 0, 0)
    URL.revokeObjectURL(img.src)
    test('an inline background-clip:text gradient paints its glyphs in toVector()', live > 0.01 && tinted(drawn) > live * 0.5, `live ${live.toFixed(4)} svg ${tinted(drawn).toFixed(4)}`)
    test('repeated exports leave no mounted clone or stylesheet', document.querySelectorAll('[data-snapdom-vector]').length === 0)
    const { collectImage } = await import('/src/collect/image.js')
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    icon.setAttribute('width', '40'); icon.setAttribute('height', '40')
    icon.innerHTML = '<rect width="40" height="40" fill="red" style="mask-position:10px 20px;mask-size:20px 30px;mask-repeat:no-repeat"/>'
    holder.appendChild(icon)
    const markup = async () => (await collectImage(icon, getComputedStyle(icon))).asset.markup
    test('unmasked SVG omits inert mask longhands', !(await markup()).includes('mask-position'))
    icon.firstElementChild.style.maskImage = 'linear-gradient(black, transparent)'
    test('active SVG mask retains its positioning and size', (await markup()).includes('mask-position: 10px 20px') && (await markup()).includes('mask-size: 20px 30px'))
    icon.firstElementChild.style.maskImage = 'none'
    icon.insertAdjacentHTML('afterbegin', '<style>rect { mask-image:linear-gradient(black, transparent) }</style>')
    test('embedded SVG stylesheet preserves mask longhands', (await markup()).includes('mask-position: 10px 20px'))

    // Collection starts every image before awaiting any of them. Two uses of
    // the same bitmap can crop opposite sides, or even select different densities.
    const bitmap = document.createElement('canvas')
    bitmap.width = 4
    bitmap.height = 2
    const png = bitmap.toDataURL()
    const photos = [new Image(2, 2), new Image(2, 2), new Image(2, 2)]
    photos[0].src = png
    photos[1].srcset = png + ' 1x'
    photos[2].srcset = png + ' 2x'
    photos.forEach((photo, i) => {
      photo.style.cssText = 'object-fit:cover;object-position:' + (i ? 'right' : 'left')
      holder.appendChild(photo)
    })
    await Promise.all(photos.map(photo => photo.decode()))
    const imageCtx = { maxAssetBytes: 1 }
    const decode = window.atob
    let uses, reads = 0
    try {
      window.atob = data => { reads++; return decode(data) }
      uses = await Promise.all(photos.map(photo => collectImage(photo, getComputedStyle(photo), imageCtx)))
    } finally { window.atob = decode }
    const [left, right, scaled] = uses
    test('concurrent uses decode one bitmap and keep their own placement',
      reads === 1 && left.asset === right.asset && left.fill.crop.x === 0 && right.fill.crop.x === 2, `${reads} decodes`)
    test('reused assets retain diagnostics and per-node srcset notes',
      left.warnings.length === 1 && left.warnings[0] === right.warnings[0] &&
      !left.fill.notes.includes('srcset-currentsrc') && right.fill.notes.includes('srcset-currentsrc'))
    test('different densities retain their own natural size',
      left.asset.id !== scaled.asset.id && left.asset.w === 4 && scaled.asset.w === 2 && scaled.fill.crop.x === 1)
    test('a new capture collects its own bitmap', (await collectImage(photos[0], getComputedStyle(photos[0]))).asset !== left.asset)

    // Start collection in the very turn that replaces a loaded image.
    // An unresolved currentSrc may still point to the previous bitmap.
    bitmap.width = 8
    const replacement = bitmap.toDataURL()
    photos[0].src = replacement
    const replaced = await collectImage(photos[0], getComputedStyle(photos[0]), imageCtx)
    test('a pending inline replacement uses the new bytes and natural size',
      replaced.asset.data === replacement && replaced.asset.w === 8 && replaced.fill.crop.w === 2)

    // Keep CSP last. Removing the meta element cannot relax it for later checks.
    const bg = document.createElement('div')
    const circle = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><circle cx="4" cy="4" r="4"/></svg>')
    const tile = document.createElement('canvas').toDataURL()
    bg.style.cssText = `width:8px;height:8px;background-image:url("${circle}#icon"),url("${tile}")`
    holder.appendChild(bg)
    const captured = await snapdom(bg, { plugins: [vector({ silent: true })] })
    const policy = document.createElement('meta')
    policy.httpEquiv = 'Content-Security-Policy'
    policy.content = "connect-src 'none'; img-src data: blob:"
    document.head.appendChild(policy)
    const assets = Object.values((await captured.toVector()).assets)
    test('data: backgrounds with a fragment stay editable and embedded when CSP blocks fetch',
      assets.some(a => a.markup?.includes('<circle')) && assets.some(a => a.data?.startsWith('data:image/png;base64,')))
    holder.remove()
    style.remove()
    return checks
  })
  for (const row of results) check(row.name, row.ok, row.detail)
  check('the fixture raises no page error', errors.length === 0, errors.join(' | '))
  report()
} finally {
  await browser.close()
  await new Promise(resolve => server.close(resolve))
}
