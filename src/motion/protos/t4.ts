/* T4 « Révélation en mosaïque » : la photo apparaît case par case dans une grille verte qui se remplit au rythme de la musique,
   puis se reforme à chaque temps fort avec la photo suivante ; prix tamponné ; fin sur le logo. Marche avec n'importe quelle photo.
   Grille musicale (même musique que T2) : 112,5 BPM (1 temps = 0,533 s), 28 temps = 14,93 s.
     0-4 : la grille se dessine, le nom ; 4-8 : 1re photo, cases une à une (montée) ; 8 : 2e photo révélée du centre (le log drum
     entre) ; 8-16 : une photo tous les 2 temps, une caractéristique sur un bandeau ; 16-20 : les cases virent au vert, le prix
     apparaît, tampon au temps 18 ; 20-22 : les cases tombent ; 22-28 : fin, éclair au temps 27. */
import { clamp, ease, hash, prog, spring, SPRING } from '../ease'
import { grid as beats } from '../film'
import { BRAND, coverRect, grain, grainTile, measure, rr, strike, text } from '../draw'
import { fit } from '../layout'
import { priceParts, type Kit, type Style } from '../piece'
import { FPS, H, SAFE, W, endCard, nightBg } from './common'

const at = beats(112.5).at
const COLS = 6, ROWS = 7, GAP = 8
const GX = 60, GW = W - 120, CELL = (GW - GAP * (COLS - 1)) / COLS, GH = ROWS * CELL + GAP * (ROWS - 1), GY = 270
const N = COLS * ROWS

type Order = (i: number) => number // 0..1 : moment d'apparition de la case dans la vague
const byRandom: Order = i => hash(i * 13 + 7)
const fromCenter: Order = i => { const c = i % COLS, r = Math.floor(i / COLS); return Math.hypot(c - (COLS - 1) / 2, r - (ROWS - 1) / 2) / Math.hypot(COLS / 2, ROWS / 2) }
const diagonal: Order = i => { const c = i % COLS, r = Math.floor(i / COLS); return (c + r) / (COLS + ROWS - 2) }
const columns: Order = i => (i % COLS) / (COLS - 1) * .85 + hash(i) * .15

export const T4: Style = {
  id: 'T4', title: 'Mosaïque', blurb: 'La photo se révèle case par case, au rythme de la musique.', dur: at(28),
  build(k: Kit) {
    const { p, img } = k
    const tile = grainTile(17)
    const ims = p.photos.map(ph => img[ph.key])
    const pr = priceParts(p.price)
    const specs = (p.specs.length ? p.specs : ['Livraison à Dakar', 'Paiement Wave']).slice(0, 4)
    // Révélations : [début (temps), durée de la vague (temps), photo, ordre]
    const reveals: [number, number, number, Order][] = [
      [4, 3.5, 0, byRandom], [8, 1, 1 % ims.length, fromCenter], [10, 1, 2 % ims.length, diagonal],
      [12, 1, 3 % ims.length, columns], [14, 1, 0, fromCenter],
    ]
    const cellRect = (i: number) => ({ x: GX + (i % COLS) * (CELL + GAP), y: GY + Math.floor(i / COLS) * (CELL + GAP) })

    return {
      w: W, h: H, fps: FPS, dur: at(28), bg: BRAND.night,
      scenes: [
        { from: 0, to: at(28), name: 'fond', draw: ({ g }) => nightBg(g, .5, GY + GH / 2) },
        { from: 0, to: at(22), name: 'grille', draw: ({ g, t }) => {
          const draw = ease.outCubic(prog(t, 0, at(2)))
          const fall = (i: number) => ease.inCubic(prog(t, at(20) + hash(i * 5) * at(1.2), at(20) + hash(i * 5) * at(1.2) + .35))
          for (let i = 0; i < N; i++) {
            const { x, y } = cellRect(i), f = fall(i)
            if (f >= 1) continue
            const appear = clamp(draw * 1.4 - hash(i) * .4)
            // photo de la case : la dernière révélation commencée pour cette case
            let im = -1, pop = 0
            for (const [b0, len, pi, order] of reveals) {
              const t0 = at(b0) + order(i) * at(len)
              if (t >= t0) { im = pi; pop = spring(t - t0, SPRING.snappy) }
            }
            // prix : les cases virent au vert du temps 16 au temps 17
            const green = ease.inOutCubic(prog(t, at(16) + diagonal(i) * at(1), at(16) + diagonal(i) * at(1) + .25))
            g.save(); g.translate(x + CELL / 2, y + CELL / 2 + f * 900); g.rotate(f * (hash(i) - .5) * 2)
            const sc = (.7 + .3 * appear) * (im >= 0 ? .86 + .14 * pop : 1)
            g.scale(sc, sc); g.translate(-(x + CELL / 2), -(y + CELL / 2))
            rr(g, x, y, CELL, CELL, 14); g.fillStyle = `rgba(34,197,94,${.1 + .12 * appear})`; g.fill()
            if (im >= 0 && green < 1) {
              // la photo entière couvre la grille : chaque case en montre sa part
              const r = coverRect(ims[im], GX, GY, GW, GH, { zoom: 1.04 })
              g.save(); rr(g, x, y, CELL, CELL, 14); g.clip(); g.globalAlpha = clamp(pop * 1.5) * (1 - green)
              g.drawImage(ims[im], r.dx, r.dy, r.iw, r.ih); g.restore()
            }
            if (green > 0) { g.save(); g.globalAlpha = green; rr(g, x, y, CELL, CELL, 14); g.fillStyle = BRAND.green; g.fill(); g.restore() }
            g.restore()
          }
          // nom (0 → 4), au centre de la grille
          const nk = ease.outQuart(prog(t, at(.5), at(1.5))), no = 1 - ease.inOutCubic(prog(t, at(3.6), at(4.2)))
          if (nk * no > 0) {
            const o = { size: 92, weight: 900 as const, italic: true, color: BRAND.white }
            const f = fit(g, p.name.toUpperCase(), o, GW - 60, { lines: 3, min: 48 })
            const y0 = GY + GH / 2 - (f.lines.length - 1) * f.lead / 2 + f.size * .35
            f.lines.forEach((l, i) => {
              const kk = ease.outQuart(prog(t, at(.5 + i * .5), at(1.3 + i * .5)))
              text(g, l, W / 2, y0 + i * f.lead + (1 - kk) * 40, { ...o, size: f.size, align: 'center', alpha: kk * no })
            })
          }
        } },
        // Caractéristiques : bandeau sombre sous la grille, une tous les 2 temps (8, 10, 12, 14)
        { from: at(8), to: at(16), name: 'carac', draw: ({ g, t }) => {
          const i = Math.min(3, Math.floor((t - at(8)) / at(2))), s = specs[i]
          if (!s) return
          const kin = spring(t - at(8 + 2 * i), SPRING.snappy), kout = ease.inCubic(prog(t, at(9.7 + 2 * i), at(10 + 2 * i)))
          const o = { size: 54, weight: 900 as const, italic: true, color: BRAND.white }
          const f = fit(g, s.toUpperCase(), o, W - 240, { lines: 1, min: 34 })
          const y = GY + GH + 24, w = measure(g, f.lines[0], { ...o, size: f.size }) + 80
          g.save(); g.translate(W / 2 + (1 - kin) * -W + kout * W, y + 50)
          rr(g, -w / 2, -50, w, 100, 24); g.fillStyle = BRAND.ink; g.fill(); g.lineWidth = 3; g.strokeStyle = BRAND.green; g.stroke()
          text(g, f.lines[0], 0, f.size * .36, { ...o, size: f.size, align: 'center' })
          g.restore()
        } },
        // Prix (16 → 20) : sur les cases vertes
        { from: at(16), to: at(20.4), name: 'prix', draw: ({ g, t }) => {
          if (!pr) return
          const out = 1 - ease.inOutCubic(prog(t, at(19.8), at(20.4)))
          const kin = spring(t - at(16.8), SPRING.snappy), cy = GY + GH / 2
          g.save(); g.globalAlpha = out
          // les cases vertes se soudent en un seul panneau, pour que le prix se lise
          const weld = ease.inOutCubic(prog(t, at(16.8), at(17.3)))
          if (weld > 0) { g.save(); g.globalAlpha *= weld; rr(g, GX, GY, GW, GH, 22); g.fillStyle = BRAND.green; g.fill(); g.restore() }
          text(g, 'PRIX', W / 2, cy - 170, { size: 34, weight: 700, color: BRAND.ink, track: .35, align: 'center', alpha: clamp(kin) })
          g.save(); g.translate(W / 2, cy + 20); g.scale(.8 + .2 * kin, .8 + .2 * kin)
          text(g, pr.now, 0, 0, { size: 124, weight: 900, italic: true, color: BRAND.ink, align: 'center', alpha: clamp(kin * 2) })
          g.restore()
          if (pr.was) {
            const ka = ease.outQuart(prog(t, at(17.2), at(17.8)))
            const ww = text(g, pr.was, W / 2, cy + 110, { size: 52, weight: 700, color: 'rgba(11,18,32,.65)', align: 'center', alpha: ka })
            strike(g, W / 2 - ww / 2 - 8, W / 2 + ww / 2 + 8, cy + 94, BRAND.ink, 6, ease.inOutCubic(prog(t, at(17.6), at(18))))
          }
          if (pr.pct) {
            const ks = t - at(18), sc = 1 + 1.6 * (1 - spring(ks, SPRING.slam))
            if (ks >= 0) {
              g.save(); g.translate(W / 2 + 250, cy - 250); g.rotate(-.2); g.scale(sc, sc)
              const o = { size: 80, weight: 900 as const, italic: true }, w = measure(g, pr.pct, o) + 70
              rr(g, -w / 2, -68, w, 136, 22); g.fillStyle = BRAND.ink; g.fill()
              text(g, pr.pct, 0, 28, { ...o, color: BRAND.green, align: 'center' })
              g.restore()
            }
          }
          if (pr.until) text(g, pr.until, W / 2, cy + 190, { size: 36, weight: 700, color: BRAND.ink, align: 'center', alpha: ease.outQuart(prog(t, at(18.3), at(19))) })
          g.restore()
        } },
        { from: at(22), to: at(28), name: 'fin', draw: ({ g }, l) => endCard(g, l.t, { boltAt: at(27) - at(22) }) },
        { from: 0, to: at(4), name: 'haut', draw: ({ g, t }) => {
          text(g, 'NOUVEAU', W / 2, SAFE.top + 10, { size: 30, weight: 700, color: BRAND.green, track: .4, align: 'center', alpha: ease.outQuart(prog(t, at(.2), at(1))) * (1 - prog(t, at(3.6), at(4))) })
        } },
      ],
      after: ({ g }) => grain(g, tile, W, H, .04),
    }
  },
}
