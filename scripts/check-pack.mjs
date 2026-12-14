/**
 * What actually ships: pack the package the way npm would, then use the tarball the way a
 * consumer would. The suites in `test/` import `src/` through a page, so they are blind to
 * what is in the tarball and to what its declarations say to a compiler.
 *
 * 1. Pack from a tree with no `dist/`: `prepack` has to rebuild it.
 * 2. The tarball holds the manifest, README, LICENSE, CHANGELOG, CONTRACT.md, the built
 *    file, the `index.js` that re-exports it and the declarations, and nothing else.
 * 3. The built file imports nothing: a CDN serves it as one request, and a bare specifier
 *    left in it does not resolve in a browser.
 * 4. It installs next to the pinned core, which also catches an unsatisfied peer range, and
 *    typechecks with `skipLibCheck: false` under both `node16` and `bundler`.
 * 5. It resolves at runtime, and the factory registers a named plugin.
 *
 *   node scripts/check-pack.mjs
 *
 * @module
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'esbuild'

const ROOT = resolve(import.meta.dirname, '..')
const BUILT = 'dist/snapdom-vector.mjs'
const work = mkdtempSync(join(tmpdir(), 'snapdom-vector-pack-'))
let failures = 0

const log = (...a) => console.log(...a)
const fail = (msg) => { failures++; console.error(`  ✗ ${msg}`) }
const pass = (msg) => log(`  ✓ ${msg}`)
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: 'pipe', ...opts })
const pack = (cwd, ...flags) => join(work, run('npm', ['pack', '--pack-destination', work, '--silent', ...flags], { cwd }).trim().split('\n').pop().trim())

try {
  log('\n1. pack from a tree with no dist/ (prepack must rebuild it)')
  rmSync(join(ROOT, 'dist'), { recursive: true, force: true })
  const tgz = pack(ROOT)
  const listed = run('tar', ['-tzf', tgz]).split('\n').map((s) => s.trim()).filter(Boolean)
  const required = [
    'package/package.json', 'package/README.md', 'package/LICENSE', 'package/CHANGELOG.md',
    'package/CONTRACT.md', 'package/index.js', 'package/index.d.ts', `package/${BUILT}`,
  ]
  const missing = required.filter((f) => !listed.includes(f))
  const extra = listed.filter((f) => !required.includes(f))
  if (missing.length) fail(`MISSING from the tarball: ${missing.join(', ')}`)
  if (extra.length) fail(`EXTRA files in the tarball: ${extra.join(', ')}`)
  if (!missing.length && !extra.length) pass(`${listed.length} files: the manifest, the docs, ${BUILT}, index.js and the declarations`)

  log('\n2. the built file')
  run('tar', ['-xzf', tgz, '-C', work])
  const pkg = JSON.parse(readFileSync(join(work, 'package', 'package.json'), 'utf8'))
  const imports = []
  await build({
    entryPoints: [join(work, 'package', BUILT)], bundle: true, write: false, logLevel: 'silent',
    plugins: [{ name: 'imports', setup: (b) => b.onResolve({ filter: /.*/ }, (a) => a.kind === 'entry-point' ? null : (imports.push(a.path), { path: a.path, external: true })) }],
  })
  if (!imports.length) pass(`${BUILT} imports nothing`)
  else fail(`${BUILT} imports ${imports.join(', ')}, expected nothing`)

  log('\n3. install the tarball next to the pinned core')
  const consumer = join(work, 'consumer')
  mkdirSync(consumer)
  writeFileSync(join(consumer, 'package.json'), JSON.stringify({ name: 'consumer', version: '1.0.0', type: 'module', private: true }))
  // The installed core is already built, and its prepack is the build of its own repo.
  const core = pack(join(ROOT, 'node_modules', '@zumer', 'snapdom'), '--ignore-scripts')
  run('npm', ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', '--package-lock=false', core, tgz], { cwd: consumer })
  const coreVersion = JSON.parse(readFileSync(join(consumer, 'node_modules', '@zumer', 'snapdom', 'package.json'), 'utf8')).version
  pass(`${pkg.name}@${pkg.version} installs with @zumer/snapdom@${coreVersion} (peer ${pkg.peerDependencies['@zumer/snapdom']})`)

  writeFileSync(join(consumer, 'index.ts'), `
import { snapdom } from '@zumer/snapdom'
import vectorDefault, { vector } from '@zumer/snapdom-vector'

// CaptureResult takes any method name (\`[key: string]: any\`), so a call typechecks with or
// without this package's declarations. IsAny is what fails without them.
type IsAny<T> = 0 extends (1 & T) ? true : false

export async function use(el: HTMLElement) {
  const capture = await snapdom(el, { plugins: [vector({ exclude: '.no-export' })] })
  const declared: [IsAny<typeof capture.toVector>, IsAny<typeof capture.toFigma>] = [false, false]
  const svg: string = await capture.toVector({ exclude: [(node) => node.id === 'skip'] })
  const copied: void = await capture.toFigma()
  return [declared, svg, copied, vectorDefault]
}
`)
  // Both resolvers, because they disagree about the exports map: "bundler" reads it loosely,
  // "node16" enforces it.
  const TSC = join(ROOT, 'node_modules', '.bin', 'tsc')
  for (const moduleMode of ['node16', 'bundler']) {
    writeFileSync(join(consumer, 'tsconfig.json'), JSON.stringify({
      compilerOptions: {
        target: 'ES2020',
        module: moduleMode === 'node16' ? 'node16' : 'esnext',
        moduleResolution: moduleMode,
        lib: ['ES2020', 'DOM'],
        strict: true,
        noEmit: true,
        skipLibCheck: false,
        types: [],
      },
      include: ['index.ts'],
    }))
    try {
      run(TSC, ['-p', join(consumer, 'tsconfig.json')], { cwd: consumer })
      pass(`tsc moduleResolution=${moduleMode}, skipLibCheck=false`)
    } catch (e) {
      fail(`tsc moduleResolution=${moduleMode}:\n${e.stdout || e.message}`)
    }
  }

  log('\n4. resolve the entry at runtime')
  try {
    run(process.execPath, ['--input-type=module', '-e', `
      const { registerPlugins, getGlobalPlugins, clearPlugins } = await import('@zumer/snapdom')
      const mod = await import('@zumer/snapdom-vector')
      if (mod.default !== mod.vector) throw new Error('the default export is not vector')
      const plugin = mod.vector()
      if (!plugin.name) throw new Error('unnamed plugin')
      registerPlugins(plugin)
      if (getGlobalPlugins().length !== 1) throw new Error('the plugin did not register')
      clearPlugins()
    `], { cwd: consumer })
    pass('the entry imports, and vector() registers a named plugin')
  } catch (e) {
    fail(`runtime: ${(e.stderr || e.message).split('\n').find((l) => l.includes('Error')) || e.message}`)
  }

  log(`\ntarball: ${tgz.split('/').pop()} (${listed.length} entries)`)
} finally {
  rmSync(work, { recursive: true, force: true })
}

if (failures) {
  console.error(`\n${failures} packaging check(s) failed\n`)
  process.exit(1)
}
console.log('\nAll packaging checks passed\n')
