/* Fabrication du MP4 dans le navigateur de l'admin (repris de Maison Kodda).
   Vidéo : WebCodecs VideoEncoder H.264, image par image (le film est une fonction pure du numéro d'image), en rendant la main entre les images.
   Audio : piste AAC déjà encodée (public/motion/music-TX.aac, ADTS), copiée telle quelle : pas d'AudioEncoder (absent d'iOS).
   Assemblage : mp4-muxer (MIT), « fast start » (moov en tête : lecture immédiate, partage). Repli : MediaRecorder en temps réel. */
import { ArrayBufferTarget, Muxer } from 'mp4-muxer'
import type { Film } from './film'

export type Progress = { done: number; total: number; eta: number | null; note?: string }
export type Result = { blob: Blob; ext: 'mp4' | 'webm'; width: number; height: number; mode: 'webcodecs' | 'recorder'; ms: number; notes: string[] }
type Opt = { music: string; signal: AbortSignal; onProgress(p: Progress): void; canvas?: HTMLCanvasElement; force720?: boolean }

const FULL = { w: 1080, h: 1920, bitrate: 6_000_000 }, HD = { w: 720, h: 1280, bitrate: 3_500_000 }
/** Profils essayés dans l'ordre : High 4.0, Main 4.0, Baseline contraint 4.0 (le niveau 4.0 couvre 1080 × 1920 à 30 i/s). */
const CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']
/** Au-delà de ce temps estimé pour tout le film en 1080p, on passe en 720p. */
const SLOW_MS = 150_000

/** Rend la main au navigateur sans le délai minimal des minuteries (et sans leur ralentissement en arrière-plan). */
const yieldNow = () => new Promise<void>(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0) })
const abortErr = () => new DOMException('Annulé', 'AbortError')

export const canWebCodecs = () => typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined'
export const canRecorder = () => typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype

async function pickConfig(w: number, h: number, bitrate: number): Promise<VideoEncoderConfig | null> {
  for (const codec of CODECS) for (const hw of ['prefer-hardware', 'no-preference'] as const) {
    const c: VideoEncoderConfig = { codec, width: w, height: h, bitrate, framerate: 30, bitrateMode: 'variable', latencyMode: 'quality', hardwareAcceleration: hw, avc: { format: 'avc' } }
    try { const s = await VideoEncoder.isConfigSupported(c); if (s.supported) return s.config ?? c } catch { /* suivant */ }
  }
  return null
}

/** Paquets AAC d'un fichier ADTS (en-têtes de 7 ou 9 octets retirés) + AudioSpecificConfig (2 octets) tiré du 1er en-tête. */
export function parseAdts(buf: ArrayBuffer) {
  const b = new Uint8Array(buf), frames: Uint8Array[] = []
  let i = 0, asc: Uint8Array | null = null, rate = 44100, ch = 2
  const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350]
  while (i + 7 <= b.length) {
    if (b[i] !== 0xff || (b[i + 1] & 0xf6) !== 0xf0) throw new Error('ADTS invalide')
    const prot = b[i + 1] & 1, prof = (b[i + 2] >> 6) + 1, sri = (b[i + 2] >> 2) & 15, chan = ((b[i + 2] & 1) << 2) | (b[i + 3] >> 6)
    const len = ((b[i + 3] & 3) << 11) | (b[i + 4] << 3) | (b[i + 5] >> 5), head = prot ? 7 : 9
    if (!asc) { asc = new Uint8Array([(prof << 3) | (sri >> 1), ((sri & 1) << 7) | (chan << 3)]); rate = RATES[sri]; ch = chan }
    frames.push(b.subarray(i + head, i + len)); i += len
  }
  if (!asc || !frames.length) throw new Error('ADTS vide')
  return { frames, asc, rate, ch }
}

export async function encodeFilm(film: Film, o: Opt): Promise<Result> {
  if (canWebCodecs()) return webcodecs(film, o)
  if (canRecorder()) return recorder(film, o)
  throw new Error('Ce navigateur ne sait pas fabriquer de vidéo. Essayez Chrome ou Safari à jour.')
}

async function webcodecs(film: Film, o: Opt): Promise<Result> {
  const t0 = performance.now(), notes: string[] = []
  const audioP = fetch(o.music).then(r => { if (!r.ok) throw new Error('musique ' + r.status); return r.arrayBuffer() })
  let size = o.force720 ? HD : FULL, config = await pickConfig(size.w, size.h, size.bitrate)
  if (!config && size === FULL) { size = HD; config = await pickConfig(size.w, size.h, size.bitrate); if (config) notes.push('Le 1080p n’est pas pris en charge par cet appareil : vidéo en 720p.') }
  if (!config) { if (canRecorder()) return recorder(film, o); throw new Error('Encodage H.264 indisponible sur cet appareil.') }
  const cv = o.canvas ?? document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true, alpha: false })!
  const setSize = () => { cv.width = size.w; cv.height = size.h }
  setSize()
  // mesure : quelques images réparties sur le film (les plus chargées), sans les encoder : estimation du temps total en 1080p,
  // et coût relatif de chaque passage (certaines images coûtent plus) pour un temps restant honnête
  const probe = [.05, .2, .3, .45, .55, .62, .7, .8, .95].map(k => Math.floor(film.frames * k)), cost: number[] = []
  for (const f of probe) { const m0 = performance.now(); film.render(g, f, size.w / film.spec.w); cost.push(performance.now() - m0 + 4); await yieldNow(); if (o.signal.aborted) throw abortErr() }
  const w = Array.from({ length: film.frames }, (_, n) => { let i = 0; while (i < probe.length - 1 && Math.abs(probe[i + 1] - n) < Math.abs(probe[i] - n)) i++; return cost[i] })
  const left = new Array<number>(film.frames).fill(0); for (let n = film.frames - 2; n >= 0; n--) left[n] = left[n + 1] + w[n + 1]
  if (size === FULL) {
    const per = cost.reduce((a, b) => a + b, 0) / cost.length * 1.25 // + encodage
    if (per * film.frames > SLOW_MS) {
      const c720 = await pickConfig(HD.w, HD.h, HD.bitrate)
      if (c720) { size = HD; config = c720; setSize(); notes.push('Appareil lent : vidéo en 720p pour aller plus vite.') }
    }
  }
  const [aac] = await Promise.all([audioP])
  const audio = parseAdts(aac)
  const muxer = new Muxer({
    target: new ArrayBufferTarget(), fastStart: 'in-memory', firstTimestampBehavior: 'offset',
    video: { codec: 'avc', width: size.w, height: size.h, frameRate: 30 },
    audio: { codec: 'aac', numberOfChannels: audio.ch, sampleRate: audio.rate },
  })
  let failed: Error | null = null
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => { failed = e as Error } })
  enc.configure(config)
  const k = size.w / film.spec.w, total = film.frames, us = (n: number) => Math.round(n * 1e6 / film.spec.fps)
  const start = performance.now()
  try {
    for (let n = 0; n < total; n++) {
      if (o.signal.aborted) throw abortErr()
      if (failed) throw failed
      film.render(g, n, k)
      const fr = new VideoFrame(cv, { timestamp: us(n), duration: us(n + 1) - us(n) })
      enc.encode(fr, { keyFrame: n % 60 === 0 }); fr.close()
      while (enc.encodeQueueSize > 3) { await new Promise<void>(r => setTimeout(r, 4)); if (failed) throw failed } // file d'attente courte : mémoire bornée
      if (n % 2 === 1 || n === total - 1) {
        const el = performance.now() - start
        const spent = left[0] + w[0] - left[n] // coût prévu des images déjà faites
        o.onProgress({ done: n + 1, total, eta: n > 8 ? el * left[n] / Math.max(1, spent) : null })
      }
      await yieldNow()
    }
    await enc.flush()
    if (failed) throw failed
  } finally { if (enc.state !== 'closed') enc.close() }
  // audio : le 1er paquet de l'encodeur AAC est l'amorce (1024 échantillons de délai) : on l'écarte pour rester calé sur l'image
  const dur = total / film.spec.fps, step = 1024 / audio.rate, meta = { decoderConfig: { codec: 'mp4a.40.2', numberOfChannels: audio.ch, sampleRate: audio.rate, description: audio.asc } }
  for (let i = 1; i < audio.frames.length; i++) {
    const ts = (i - 1) * step; if (ts >= dur - step / 2) break
    muxer.addAudioChunkRaw(audio.frames[i], 'key', Math.round(ts * 1e6), Math.round(step * 1e6), i === 1 ? meta : undefined)
  }
  muxer.finalize()
  const blob = new Blob([(muxer.target as ArrayBufferTarget).buffer], { type: 'video/mp4' })
  return { blob, ext: 'mp4', width: size.w, height: size.h, mode: 'webcodecs', ms: performance.now() - t0, notes }
}

/** Repli sans WebCodecs : le film joue en temps réel dans le canevas, capturé avec la musique (WebAudio), comme un écran enregistré.
    Durée réelle du film (~15 s) ; l'écran doit rester allumé (une page en arrière-plan ralentit l'animation). */
async function recorder(film: Film, o: Opt): Promise<Result> {
  const t0 = performance.now(), notes = ['Enregistrement en temps réel (~15 s) : gardez l’écran allumé et la page ouverte.']
  const size = HD, cv = o.canvas ?? document.createElement('canvas'), g = cv.getContext('2d')!; cv.width = size.w; cv.height = size.h
  const ac = new AudioContext(), buf = await ac.decodeAudioData(await (await fetch(o.music)).arrayBuffer())
  const dest = ac.createMediaStreamDestination(), src = ac.createBufferSource(); src.buffer = buf; src.connect(dest)
  const stream = new MediaStream([...cv.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()])
  const type = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1,opus', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)) ?? ''
  const rec = new MediaRecorder(stream, { mimeType: type || undefined, videoBitsPerSecond: size.bitrate }), parts: Blob[] = []
  rec.ondataavailable = e => { if (e.data.size) parts.push(e.data) }
  const stopped = new Promise<void>(r => { rec.onstop = () => r() })
  const k = size.w / film.spec.w, dur = film.frames / film.spec.fps
  film.render(g, 0, k); rec.start(250); const start = ac.currentTime + .05; src.start(start)
  try { await new Promise<void>((done, fail) => {
    const tick = () => {
      if (o.signal.aborted) { fail(abortErr()); return }
      const t = ac.currentTime - start, n = Math.max(0, Math.min(film.frames - 1, Math.floor(t * film.spec.fps)))
      film.render(g, n, k); o.onProgress({ done: n + 1, total: film.frames, eta: Math.max(0, (dur - t) * 1000), note: notes[0] })
      if (t >= dur) done(); else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }) } finally { try { src.stop() } catch { /* déjà arrêté */ } if (rec.state !== 'inactive') rec.stop(); await stopped; stream.getTracks().forEach(t => t.stop()); void ac.close() }
  const mime = rec.mimeType || type || 'video/webm', ext = mime.includes('mp4') ? 'mp4' : 'webm'
  return { blob: new Blob(parts, { type: mime.split(';')[0] }), ext, width: size.w, height: size.h, mode: 'recorder', ms: performance.now() - t0, notes }
}
