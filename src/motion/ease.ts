/* Courbes de mouvement. Tout est une fonction pure du temps : même t, même valeur, sur tout appareil. */
export type Ease = (x: number) => number
export const clamp = (x: number, a = 0, b = 1) => x < a ? a : x > b ? b : x
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k
/** Avancement 0..1 de t entre t0 et t1 (borné). */
export const prog = (t: number, t0: number, t1: number) => clamp((t - t0) / (t1 - t0))

export const ease = {
  linear: (x => x) as Ease,
  inQuad: (x => x * x) as Ease,
  outQuad: (x => 1 - (1 - x) * (1 - x)) as Ease,
  inCubic: (x => x * x * x) as Ease,
  outCubic: (x => 1 - (1 - x) ** 3) as Ease,
  inOutCubic: (x => x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2) as Ease,
  outQuart: (x => 1 - (1 - x) ** 4) as Ease,
  inOutQuart: (x => x < .5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2) as Ease,
  outExpo: (x => x >= 1 ? 1 : 1 - 2 ** (-10 * x)) as Ease,
  inExpo: (x => x <= 0 ? 0 : 2 ** (10 * x - 10)) as Ease,
  inOutExpo: (x => x <= 0 ? 0 : x >= 1 ? 1 : x < .5 ? 2 ** (20 * x - 10) / 2 : (2 - 2 ** (-20 * x + 10)) / 2) as Ease,
  inOutSine: (x => -(Math.cos(Math.PI * x) - 1) / 2) as Ease,
  outSine: (x => Math.sin(x * Math.PI / 2)) as Ease,
  /** Dépassement léger (s ≈ 1.2 doux, 1.7 franc). */
  outBack: (s = 1.4): Ease => x => 1 + (s + 1) * (x - 1) ** 3 + s * (x - 1) ** 2,
  /** Bézier cubique CSS (x1, y1, x2, y2), résolue par Newton. */
  bezier: (x1: number, y1: number, x2: number, y2: number): Ease => x => {
    if (x <= 0 || x >= 1) return x
    let u = x
    for (let i = 0; i < 8; i++) {
      const cx = 3 * x1 * u * (1 - u) ** 2 + 3 * x2 * u * u * (1 - u) + u ** 3 - x
      const d = 3 * x1 * (1 - u) ** 2 + 6 * (x2 - x1) * u * (1 - u) + 3 * (1 - x2) * u * u
      if (Math.abs(cx) < 1e-5 || !d) break
      u = clamp(u - cx / d)
    }
    return 3 * y1 * u * (1 - u) ** 2 + 3 * y2 * u * u * (1 - u) + u ** 3
  },
}
/** Courbe « maison » : départ vif, arrivée très douce (texte, cadres). */
export const soft = ease.bezier(.2, .7, .1, 1)

/** Ressort amorti en forme close (pas d'intégration pas à pas : pur). 0 → 1, t en secondes depuis le départ. */
export function spring(t: number, { stiffness = 170, damping = 18, mass = 1 } = {}) {
  if (t <= 0) return 0
  const w0 = Math.sqrt(stiffness / mass), z = damping / (2 * Math.sqrt(stiffness * mass))
  if (z < 1) { const wd = w0 * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + z * w0 / wd * Math.sin(wd * t)) }
  return 1 - Math.exp(-w0 * t) * (1 + w0 * t)
}
/** Ressorts nommés. */
export const SPRING = { snappy: { stiffness: 320, damping: 26 }, smooth: { stiffness: 90, damping: 19 }, bouncy: { stiffness: 260, damping: 14 }, slam: { stiffness: 520, damping: 24 } }

/** Interpolation t0..t1 → a..b avec une courbe. */
export const tween = (t: number, t0: number, t1: number, a: number, b: number, e: Ease = ease.inOutCubic) => lerp(a, b, e(prog(t, t0, t1)))

/** Clés [temps, valeur, courbe vers cette clé ?] ; constante avant la 1re et après la dernière. */
export function keys(t: number, k: [number, number, Ease?][]) {
  if (t <= k[0][0]) return k[0][1]
  for (let i = 1; i < k.length; i++) if (t <= k[i][0]) { const [t0, a] = k[i - 1], [t1, b, e] = k[i]; return lerp(a, b, (e ?? ease.inOutCubic)((t - t0) / (t1 - t0))) }
  return k[k.length - 1][1]
}
/** Fenêtre d'opacité : entre en `fi` s à partir de a, sort en `fo` s avant b. */
export const win = (t: number, a: number, b: number, fi = .4, fo = .4, e: Ease = ease.inOutSine) =>
  Math.min(e(prog(t, a, a + fi)), fo > 0 ? 1 - e(prog(t, b - fo, b)) : t < b ? 1 : 0)

/** Bruit pseudo-aléatoire déterministe (graine entière → 0..1). */
export const hash = (n: number) => { let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296 }
