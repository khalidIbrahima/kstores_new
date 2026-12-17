/* T1 « Fiche technique » : calme et précis, comme une fiche d'ingénieur. Le produit détouré sur un plateau clair,
   des lignes de cote se tracent vers des points du produit et font apparaître 3 ou 4 caractéristiques, puis le prix,
   puis « Commander sur kapitalstores.com ».
   Grille musicale : 100 BPM (1 temps = 0,6 s), 24 temps = 14,4 s.
     temps 0-3 : grille, nom tapé, plateau ; 3, 6, 9, 12 : une cote par caractéristique (accent musical) ;
     15-19 : prix (ancien prix barré au temps 16, nouveau prix au temps 16,2, badge au temps 17) ; 19-24 : fin, éclair au temps 20. */
import { clamp, ease, prog } from '../ease'
import { grid as beats } from '../film'
import { BRAND, card, containPart, floorShadow, grain, grainTile, measure, pill, rr, strike, text, typed } from '../draw'
import { fit } from '../layout'
import { hero, onProduct, priceParts, type Kit, type Style } from '../piece'
import { FPS, H, SAFE, W, endCard, nightBg } from './common'

const at = beats(100).at
/** Cibles des cotes, en fractions de la boîte du produit ; chaque point est ensuite posé sur le produit (masque). */
const TARGETS: [number, number][] = [[.25, .25], [.75, .3], [.3, .72], [.78, .72]]
const STAGE = { x: 60, y: 440, w: W - 120, h: 600 }
const ROW0 = 1150, ROWH = 95

export const T1: Style = {
  id: 'T1', title: 'Fiche technique', blurb: 'Calme et précis : des lignes de cote font apparaître les caractéristiques.', dur: at(24),
  build(k: Kit) {
    const { p, img } = k
    const tile = grainTile(3)
    const h0 = hero(p), him = img[h0.key], box = h0.box ?? { x: 0, y: 0, w: 1, h: 1 }
    const plainHero = h0.plain && !!h0.box
    const specs = p.specs.length ? p.specs : ['Livraison à Dakar', 'Paiement par Wave', 'Garantie']
    const n = Math.min(4, specs.length), pr = priceParts(p.price)
    // Placement du produit dans le plateau (calculé une fois, sans le zoom de respiration)
    const pad = { x: Math.max(0, box.x - .03), y: Math.max(0, box.y - .03), w: Math.min(1 - Math.max(0, box.x - .03), box.w + .06), h: Math.min(1 - Math.max(0, box.y - .03), box.h + .06) }
    const inner = { x: STAGE.x + 40, y: STAGE.y + 36, w: STAGE.w - 80, h: STAGE.h - 72 }
    const sc = Math.min(inner.w / (pad.w * him.width), inner.h / (pad.h * him.height))
    const drawn = { w: pad.w * him.width * sc, h: pad.h * him.height * sc }
    const origin = { x: inner.x + (inner.w - drawn.w) / 2, y: inner.y + (inner.h - drawn.h) / 2 }
    /** Point (fractions de la photo) → pixels du film. */
    const toPx = (fx: number, fy: number) => [origin.x + (fx - pad.x) / pad.w * drawn.w, origin.y + (fy - pad.y) / pad.h * drawn.h]
    const anchors = TARGETS.slice(0, n).map(([tx, ty]) => {
      const f = plainHero ? onProduct(h0, box.x + box.w * tx, box.y + box.h * ty) : [.2 + .6 * tx, .2 + .6 * ty]
      return plainHero ? toPx(f[0], f[1]) : [STAGE.x + STAGE.w * f[0], STAGE.y + STAGE.h * f[1]]
    })
    const zoomAt = (t: number) => 1 + .035 * ease.inOutSine(prog(t, at(2), at(15)))
    const cx = STAGE.x + STAGE.w / 2, cy = STAGE.y + STAGE.h / 2
    const zoomPt = (x: number, y: number, z: number) => [cx + (x - cx) * z, cy + (y - cy) * z]

    return {
      w: W, h: H, fps: FPS, dur: at(24), bg: BRAND.night,
      scenes: [
        { from: 0, to: at(24), name: 'fond', draw: ({ g, t }) => {
          nightBg(g, .6)
          const k = ease.outCubic(prog(t, 0, at(2.5)))
          g.save(); g.strokeStyle = 'rgba(148,163,184,.07)'; g.lineWidth = 1.5
          for (let x = 60; x <= W - 60; x += 80) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H * k); g.stroke() }
          for (let y = 40; y <= H; y += 80) { g.beginPath(); g.moveTo(0, y); g.lineTo(W * k, y); g.stroke() }
          g.restore()
        } },
        // Nom tapé au-dessus du plateau (temps 0,5 → 2,7), sorti au temps 19
        { from: at(.5), to: at(19.5), name: 'nom', draw: ({ g }, l) => {
          const o = { size: 66, weight: 900 as const, italic: true, color: BRAND.white }
          const f = fit(g, p.name, o, W - 160, { lines: 2, min: 40 })
          const out = 1 - ease.inOutSine(prog(l.t, at(18.6) - at(.5), at(19.3) - at(.5)))
          const y0 = f.lines.length === 1 ? SAFE.top + 130 : SAFE.top + 100
          text(g, 'FICHE PRODUIT', 80, y0 - 74, { size: 26, weight: 700, color: BRAND.green, track: .25, alpha: out * clamp(l.t / .4) })
          const total = f.lines.reduce((a, s) => a + s.length, 0)
          let done = 0
          f.lines.forEach((s, i) => {
            const kk = clamp((l.t / at(2.2) * total - done) / s.length); done += s.length
            typed(g, s, 80, y0 + i * f.lead, { ...o, size: f.size, alpha: out }, kk, i === f.lines.length - 1)
          })
        } },
        // Plateau et produit
        { from: 0, to: at(19.5), name: 'produit', draw: ({ g, t }) => {
          const kin = ease.outQuart(prog(t, at(.5), at(2.5))), out = 1 - ease.inOutCubic(prog(t, at(18.5), at(19.5)))
          const z = zoomAt(t)
          g.save(); g.globalAlpha = kin * out; g.translate(0, (1 - kin) * 50 - (1 - out) * 60)
          if (plainHero) {
            rr(g, STAGE.x, STAGE.y, STAGE.w, STAGE.h, 36); g.fillStyle = h0.bg; g.fill()
            g.save(); rr(g, STAGE.x, STAGE.y, STAGE.w, STAGE.h, 36); g.clip()
            g.translate(cx, cy); g.scale(z, z); g.translate(-cx, -cy)
            floorShadow(g, cx, origin.y + drawn.h - 10, drawn.w * .4, 16, .16)
            containPart(g, him, pad, origin.x, origin.y, drawn.w, drawn.h)
            g.restore()
          } else card(g, him, STAGE.x, STAGE.y, STAGE.w, STAGE.h, { zoom: z })
          g.restore()
        } },
        // Cotes : une caractéristique tous les 3 temps (temps 3, 6, 9, 12), sorties au temps 15
        { from: at(3), to: at(15.6), name: 'cotes', draw: ({ g, t }) => {
          const dim = 1 - ease.inOutSine(prog(t, at(14.8), at(15.6))), z = zoomAt(t)
          for (let i = 0; i < n; i++) {
            const kk = t - at(3 + 3 * i)
            if (kk < 0) continue
            const [px, py] = zoomPt(anchors[i][0], anchors[i][1], z)
            const right = i % 2 === 1, ry = ROW0 + i * ROWH, lineY = ry + 22, ex = right ? W - 80 : 80
            const kline = ease.inOutCubic(prog(kk, 0, .85)), ktext = prog(kk, .55, 1.4), pulse = ease.outCubic(prog(kk, 0, .7))
            g.save(); g.globalAlpha = dim
            // point d'ancrage sur le produit : anneau qui s'ouvre une fois
            g.beginPath(); g.arc(px, py, 11, 0, Math.PI * 2); g.fillStyle = BRAND.green; g.fill()
            g.lineWidth = 3; g.strokeStyle = BRAND.white; g.stroke()
            g.beginPath(); g.arc(px, py, 11 + 40 * pulse, 0, Math.PI * 2); g.strokeStyle = `rgba(34,197,94,${.8 * (1 - pulse)})`; g.stroke()
            // ligne de cote : du point vers la marge, descend le long de la marge, puis souligne la caractéristique
            const o = { size: 46, weight: 700 as const, color: BRAND.white, alpha: dim }
            const f = fit(g, specs[i], o, W - 200, { lines: 1, min: 30 })
            const tw = measure(g, f.lines[0], { ...o, size: f.size })
            const mx = right ? W - 32 : 32, end = right ? ex - tw : ex + tw
            const pts: [number, number][] = [[px + (right ? 13 : -13), py], [mx, py], [mx, lineY], [end, lineY]]
            const segs = pts.slice(1).map((q, j) => Math.hypot(q[0] - pts[j][0], q[1] - pts[j][1])), total = segs.reduce((a, b) => a + b, 0)
            let left = total * kline
            g.strokeStyle = 'rgba(34,197,94,.9)'; g.lineWidth = 3; g.lineJoin = 'round'; g.beginPath(); g.moveTo(...pts[0])
            for (let j = 0; j < segs.length && left > 0; j++) {
              const u = Math.min(1, left / segs[j]); left -= segs[j]
              g.lineTo(pts[j][0] + (pts[j + 1][0] - pts[j][0]) * u, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * u)
            }
            g.stroke()
            if (kline >= 1) { g.beginPath(); g.arc(end, lineY, 6, 0, Math.PI * 2); g.fillStyle = BRAND.green; g.fill() }
            g.restore()
            // caractéristique tapée au-dessus du trait, côté de la marge
            typed(g, f.lines[0], right ? ex - tw : ex, ry, { ...o, size: f.size }, ktext)
            text(g, String(i + 1).padStart(2, '0'), right ? ex - tw - 22 : ex + tw + 22, ry - 4, { size: 24, weight: 700, color: BRAND.green, track: .1, align: right ? 'right' : 'left', alpha: dim * clamp((ktext - .9) * 10) })
          }
        } },
        // Prix (temps 15 → 19)
        { from: at(15), to: at(19.5), name: 'prix', draw: ({ g, t }) => {
          if (!pr) return
          const out = 1 - ease.inOutCubic(prog(t, at(18.6), at(19.4))), k = ease.outQuart(prog(t, at(15.2), at(16))), y = 1330
          g.save(); g.globalAlpha = out
          text(g, 'PRIX', W / 2, y - 170, { size: 26, weight: 700, color: BRAND.green, track: .3, align: 'center', alpha: k })
          if (pr.was) {
            const ww = text(g, pr.was, W / 2, y - 90, { size: 50, weight: 500, color: BRAND.mute, align: 'center', alpha: k })
            strike(g, W / 2 - ww / 2 - 8, W / 2 + ww / 2 + 8, y - 106, BRAND.green, 5, ease.inOutCubic(prog(t, at(16), at(16.5))))
          }
          const kn = prog(t, at(16.2), at(17)), s = .86 + .14 * ease.outBack(1.6)(kn)
          g.save(); g.translate(W / 2, y + 30); g.scale(s, s)
          text(g, pr.now, 0, 0, { size: 112, weight: 900, italic: true, color: BRAND.white, align: 'center', alpha: clamp(kn * 3) })
          g.restore()
          if (pr.pct) pill(g, pr.pct, W / 2, y + 120, { size: 40, weight: 700, color: BRAND.ink, bg: BRAND.green, alpha: ease.outQuart(prog(t, at(17), at(17.5))) })
          if (pr.until) text(g, pr.until, W / 2, y + 200, { size: 34, weight: 500, color: BRAND.mute, align: 'center', alpha: ease.outQuart(prog(t, at(17.3), at(18))) })
          g.restore()
        } },
        // Fin (temps 19 → 24) : l'éclair s'allume au temps 20, sur l'accord final
        { from: at(19), to: at(24), name: 'fin', draw: ({ g }, l) => endCard(g, l.t, { boltAt: at(20) - at(19) }) },
      ],
      after: ({ g }) => grain(g, tile, W, H, .035),
    }
  },
}
