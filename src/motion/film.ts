/* Film : des scènes posées sur une timeline, rendues dans un canevas 2D.
   Rendu = fonction pure du numéro d'image : aucune horloge, aucun requestAnimationFrame.
   Le même film peut être rendu image par image (Playwright + ffmpeg, téléphone + WebCodecs) ou prévisualisé. */
export type Stage = {
  g: CanvasRenderingContext2D; W: number; H: number; fps: number
  /** Temps global (s) et numéro d'image. */
  t: number; f: number
}
/** Temps local d'une scène : t depuis son début, dur sa durée, u = t / dur. */
export type Local = { t: number; dur: number; u: number }
export type Scene = { from: number; to: number; name?: string; draw(s: Stage, l: Local): void }
export type FilmSpec = {
  w: number; h: number; fps: number; dur: number; bg: string; scenes: Scene[]
  /** Passes globales après les scènes (filigrane, grain…). */
  after?: (s: Stage) => void
}

export class Film {
  readonly frames: number
  constructor(readonly spec: FilmSpec) { this.frames = Math.round(spec.dur * spec.fps) }
  /** Dessine l'image f dans g (canevas de spec.w × spec.h × k : k < 1 pour le 720p ou les vignettes). */
  render(g: CanvasRenderingContext2D, f: number, k = 1) {
    const { w: W, h: H, fps, bg, scenes, after } = this.spec, t = f / fps
    const s: Stage = { g, W, H, fps, t, f }
    g.setTransform(k, 0, 0, k, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.imageSmoothingQuality = 'high'
    g.fillStyle = bg; g.fillRect(0, 0, W, H)
    for (const sc of scenes) {
      if (t < sc.from || t >= sc.to) continue
      const dur = sc.to - sc.from, lt = t - sc.from
      g.save(); sc.draw(s, { t: lt, dur, u: lt / dur }); g.restore()
    }
    if (after) { g.save(); after(s); g.restore() }
  }
}

/** Grille musicale : temps (s) du temps n (beats) à `bpm`, décalé de `offset`. */
export const grid = (bpm: number, offset = 0) => ({ beat: 60 / bpm, at: (n: number) => offset + n * 60 / bpm, bar: 240 / bpm })
