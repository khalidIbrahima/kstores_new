// Rendu des prototypes vidéo (repris de maison-kodda) : construit la page (esbuild), la sert en local, fait avancer le film
// image par image dans Chrome sans écran, et envoie les JPEG à ffmpeg (H.264 + AAC).
// Photos : dossier ASSETS (env), servi sous /assets/. esbuild : ESBUILD=<module esbuild> si absent du dépôt.
// Usage :
//   node scripts/motion/render.mjs T1 --stills 0,90,200 --dir /tmp/stills   images fixes (JPEG)
//   --q 'prod=mic&price=none' (options de scripts/motion/page.ts) --tag -mic (suffixe des fichiers)
//   node scripts/motion/render.mjs T1 --video /tmp/T1.mp4 --audio /tmp/T1.wav
// Env : PLAYWRIGHT=<module playwright> CHROME=<exécutable Chrome>.
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const args = process.argv.slice(2), id = (args[0] ?? 'T1').toUpperCase()
const ASSETS = resolve(process.env.ASSETS ?? join(ROOT, '.motion-assets'))
const { build } = await import(process.env.ESBUILD ?? 'esbuild')
const opt = k => { const i = args.indexOf('--' + k); return i > 0 ? args[i + 1] : undefined }

await build({ entryPoints: [join(ROOT, 'scripts/motion/page.ts')], bundle: true, format: 'esm', outfile: join(ROOT, 'scripts/motion/.out/page.js'), target: 'es2021', logLevel: 'warning' })

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' }
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  const top = path.startsWith('/assets/') ? ASSETS : ROOT, p = join(top, path.startsWith('/assets/') ? path.slice(8) : path)
  if (!p.startsWith(top)) { res.writeHead(403); return res.end() }
  try { if (!statSync(p).isFile()) throw 0; res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }); res.end(readFileSync(p)) } catch { res.writeHead(404); res.end() }
}).listen(0, '127.0.0.1')
await new Promise(r => server.once('listening', r))
const url = `http://127.0.0.1:${server.address().port}/scripts/motion/index.html?p=${id}${opt('q') ? '&' + opt('q') : ''}`

const pw = await import(process.env.PLAYWRIGHT ?? 'playwright'), { chromium } = pw.chromium ? pw : pw.default
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}),
  args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 540, height: 960 } })
page.on('console', m => m.type() === 'error' && console.error('[page]', m.text()))
page.on('pageerror', e => console.error('[page]', e.message))
await page.goto(url)
const info = await page.evaluate(() => window.motion.ready)
console.log(`${id} « ${info.title} » : ${info.frames} images, ${info.fps} i/s`)
const jpeg = async n => Buffer.from((await page.evaluate(([n]) => window.motion.frame(n, .93), [n])).split(',')[1], 'base64')

const stills = opt('stills'), video = opt('video')
if (stills) {
  const dir = resolve(opt('dir') ?? '/tmp/motion-stills'); mkdirSync(dir, { recursive: true })
  for (const s of stills.split(',')) { const n = Math.min(info.frames - 1, s.endsWith('s') ? Math.round(parseFloat(s) * info.fps) : +s), t0 = Date.now(), b = await jpeg(n); writeFileSync(join(dir, `${id}${opt('tag') ?? ''}-${String(n).padStart(3, '0')}.jpg`), b); console.log(`image ${n} (${(n / info.fps).toFixed(2)} s) : ${Date.now() - t0} ms`) }
}
if (video) {
  const out = resolve(ROOT, video), audio = opt('audio'); mkdirSync(dirname(out), { recursive: true })
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(info.fps), '-i', '-',
    ...(audio ? ['-i', audio] : []),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', opt('crf') ?? '21', '-maxrate', '3.6M', '-bufsize', '7M', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-level', '4.1',
    ...(audio ? ['-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-shortest'] : []), '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] })
  const t0 = Date.now()
  for (let n = 0; n < info.frames; n++) {
    const b = await jpeg(n); if (!ff.stdin.write(b)) await new Promise(r => ff.stdin.once('drain', r))
    if (n % 60 === 0) console.log(`image ${n}/${info.frames} (${((Date.now() - t0) / 1000).toFixed(0)} s)`)
  }
  ff.stdin.end(); await new Promise((r, j) => ff.on('close', c => c ? j(new Error('ffmpeg ' + c)) : r()))
  console.log(`${out} : ${(statSync(out).size / 1e6).toFixed(2)} Mo, ${((Date.now() - t0) / 1000).toFixed(0)} s`)
}
await browser.close(); server.close()
