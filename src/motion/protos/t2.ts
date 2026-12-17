/* T2 « Drop rythmé » : coupes calées sur le temps, plans serrés sur les photos, le produit qui « tombe » sur le vert de la
   marque, les caractéristiques qui claquent, le prix tamponné, fin sur le badge et l'éclair.
   Grille musicale : 112,5 BPM (1 temps = 16 images = 0,533 s), 28 temps = 14,93 s (même ossature que la musique).
     0-4 : nom, un mot par temps ; 4-8 : 4 coupes (plans serrés) ; 8 : le produit tombe (entrée du log drum) ;
     8, 10, 12, 14 : une caractéristique tous les 2 temps ; 16-20 : prix, tampon au temps 18 ; 20-22 : mosaïque ;
     22-28 : fin, éclair au temps 27 (accord final). */
import { clamp, ease, hash, prog, spring, SPRING } from '../ease'
import { grid as beats } from '../film'
import { BRAND, cover, containPart, floorShadow, grain, grainTile, measure, pill, rr, strike, text } from '../draw'
import { fit, grid as tiles } from '../layout'
import { hero, onProduct, priceParts, scenes, type Kit, type Style } from '../piece'
import { FPS, H, SAFE, W, endCard, nightBg } from './common'

const at = beats(112.5).at
const BEAT = at(1)

/** Secousse brève (px) après un impact au temps t0. */
const shake = (t: number, t0: number, amp = 14) => {
  const k = t - t0; if (k < 0 || k > .25) return [0, 0]
  const d = (1 - k / .25) ** 2 * amp, f = Math.floor(k * 60)
  return [(hash(f * 3 + 1) - .5) * 2 * d, (hash(f * 3 + 2) - .5) * 2 * d]
}
/** Éclair blanc très court sur un temps fort. */
const flash = (g: CanvasRenderingContext2D, t: number, t0: number, a = .5) => {
  const k = t - t0; if (k < 0 || k > .12) return
  g.save(); g.fillStyle = `rgba(255,255,255,${a * (1 - k / .12)})`; g.fillRect(0, 0, W, H); g.restore()
}

export const T2: Style = {
  id: 'T2', title: 'Drop rythmé', blurb: 'Coupes sur le temps, plans serrés, prix tamponné : pour les Reels et TikTok.', dur: at(28),
  build(k: Kit) {
    const { p, img } = k
    const tile = grainTile(5)
    const h0 = hero(p), him = img[h0.key], box = h0.box ?? { x: .1, y: .1, w: .8, h: .8 }, plainHero = h0.plain && !!h0.box
    const shots = scenes(p).map(s => img[s.key])
    const specs = (p.specs.length ? p.specs : ['Livré à Dakar', 'Paiement Wave', 'Garantie']).slice(0, 4)
    const pr = priceParts(p.price)
    const words = p.name.toUpperCase().split(/\s+/).filter(Boolean)
    // Coupes 4 → 8 : plans serrés (photo, zoom, point focal), différents à chaque temps
    // (photos de mise en scène en alternance avec des gros plans du produit seul, plus lisibles)
    const cuts = [0, 1, 2, 3].map(i => plainHero && i % 2 === 1
      ? (() => { const [fx, fy] = onProduct(h0, box.x + box.w * [.55, .5][i >> 1], box.y + box.h * [.3, .68][i >> 1]); return { im: him, fx, fy, z0: 1.9, z1: 1.6 } })()
      : { im: shots[(i >> 1) % shots.length], fx: [.5, .5, .4, .6][i], fy: [.6, .5, .55, .5][i], z0: 1.18, z1: 1.04 })
    // Plans du produit 8 → 16 : entier, puis gros plans sur des quarts de la boîte (détails)
    const pad = { x: Math.max(0, box.x - .03), y: Math.max(0, box.y - .03), w: Math.min(1, box.w + .06), h: Math.min(1, box.h + .06) }
    const quads = [pad, { x: box.x, y: box.y, w: box.w * .55, h: box.h * .6 }, { x: box.x + box.w * .45, y: box.y + box.h * .1, w: box.w * .55, h: box.h * .6 }, { x: box.x + box.w * .2, y: box.y + box.h * .4, w: box.w * .6, h: box.h * .6 }]

    return {
      w: W, h: H, fps: FPS, dur: at(28), bg: BRAND.night,
      scenes: [
        // 0 → 4 : le nom, un mot par temps, qui claque
        { from: 0, to: at(4), name: 'nom', draw: ({ g, t }) => {
          nightBg(g, .3)
          const slab = ease.outExpo(prog(t, 0, at(.6)))
          g.save(); g.translate(W / 2, H * .5); g.rotate(-.12)
          g.fillStyle = BRAND.green; g.fillRect(-W, -150, 2 * W * slab, 300); g.restore()
          const per = Math.max(1, Math.ceil(words.length / 3)), groups: string[] = []
          for (let i = 0; i < words.length; i += per) groups.push(words.slice(i, i + per).join(' '))
          groups.forEach((s, i) => {
            const t0 = at(.5 + i), kk = t - t0
            if (kk < 0) return
            const sc = 1 + .45 * (1 - spring(kk, SPRING.slam)), [dx, dy] = shake(t, t0, 10)
            const o = { size: 118, weight: 900 as const, italic: true, color: i % 2 ? BRAND.ink : BRAND.white }
            const f = fit(g, s, o, W - 120, { lines: 1, min: 56 })
            const y = H * .5 - (groups.length - 1) * 70 + i * 140 + 40
            g.save(); g.translate(W / 2 + dx, y + dy); g.scale(sc, sc)
            text(g, f.lines[0], 0, 0, { ...o, size: f.size, align: 'center', alpha: clamp(kk / .06) })
            g.restore()
          })
          text(g, 'DISPO MAINTENANT', W / 2, SAFE.top + 60, { size: 30, weight: 700, color: BRAND.green, track: .35, align: 'center', alpha: ease.outQuart(prog(t, at(.2), at(1))) })
          flash(g, t, at(.5), .35)
        } },
        // 4 → 8 : coupes franches, un plan serré par temps
        { from: at(4), to: at(8), name: 'coupes', draw: ({ g, t }) => {
          const i = Math.min(3, Math.floor((t - at(4)) / BEAT)), c = cuts[i], kk = (t - at(4 + i)) / BEAT
          const z = c.z0 + (c.z1 - c.z0) * ease.outCubic(clamp(kk))
          g.save(); g.translate(W / 2, H / 2); g.rotate((i % 2 ? 1 : -1) * .015 * (1 - kk)); g.translate(-W / 2, -H / 2)
          cover(g, c.im, -20, -20, W + 40, H + 40, { zoom: z, fx: c.fx, fy: c.fy }); g.restore()
          // bandeau vert qui balaie l'image à chaque coupe
          const sw = ease.inOutCubic(prog(kk, 0, .35))
          g.save(); g.fillStyle = BRAND.green; g.globalAlpha = .9 * (1 - sw); g.fillRect(W * sw, 0, W * (1 - sw), H); g.restore()
          // compteur du temps, sur un dégradé sombre (lisible aussi sur un fond blanc)
          const gr = g.createLinearGradient(0, SAFE.bottom - 320, 0, SAFE.bottom + 80)
          gr.addColorStop(0, 'rgba(7,11,20,0)'); gr.addColorStop(1, 'rgba(7,11,20,.6)')
          g.fillStyle = gr; g.fillRect(0, SAFE.bottom - 320, W, 400)
          text(g, `0${i + 1}`, 70, SAFE.bottom - 20, { size: 140, weight: 900, italic: true, color: BRAND.white, alpha: .9 })
          g.save(); g.fillStyle = 'rgba(7,11,20,.35)'; g.fillRect(0, 0, W, SAFE.top); g.restore()
        } },
        // 8 → 16 : le produit tombe sur le vert, puis gros plans ; une caractéristique tous les 2 temps
        { from: at(8), to: at(16), name: 'produit', draw: ({ g, t }) => {
          const k = t - at(8), [dx, dy] = shake(t, at(8), 18)
          g.fillStyle = BRAND.green; g.fillRect(0, 0, W, H)
          // rayures diagonales sombres, qui défilent
          g.save(); g.globalAlpha = .08; g.fillStyle = BRAND.ink
          for (let x = -H; x < W + H; x += 90) { const o = (k * 120) % 90; g.beginPath(); g.moveTo(x + o, 0); g.lineTo(x + o + 40, 0); g.lineTo(x + o + 40 - H, H); g.lineTo(x + o - H, H); g.fill() }
          g.restore()
          const shot = Math.min(3, Math.floor(k / (2 * BEAT))), kk = (k - shot * 2 * BEAT) / (2 * BEAT)
          const part = quads[shot], fall = shot === 0 ? spring(k, SPRING.bouncy) : 1
          const z = 1 + .06 * kk, cardY = 380, cardH = 880
          g.save(); g.translate(dx, dy + (1 - fall) * -900)
          // carte claire (le produit garde son fond blanc, comme un plateau), légère rotation
          g.save(); g.translate(W / 2, cardY + cardH / 2); g.rotate((shot % 2 ? 1 : -1) * .025); g.scale(z, z); g.translate(-W / 2, -(cardY + cardH / 2))
          g.shadowColor = 'rgba(11,18,32,.45)'; g.shadowBlur = 70; g.shadowOffsetY = 30
          rr(g, 70, cardY, W - 140, cardH, 44); g.fillStyle = plainHero ? h0.bg : BRAND.panel; g.fill(); g.shadowColor = 'transparent'
          g.save(); rr(g, 70, cardY, W - 140, cardH, 44); g.clip()
          if (plainHero) {
            const r = containPart(g, him, part, 110, cardY + 40, W - 220, cardH - 80)
            if (shot === 0) floorShadow(g, W / 2, r.y + r.h - 8, r.w * .4, 14, .15)
          } else cover(g, him, 70, cardY, W - 140, cardH, { zoom: 1 + shot * .25, fx: [.5, .3, .7, .5][shot], fy: [.5, .35, .4, .65][shot] })
          g.restore(); g.restore(); g.restore()
          // caractéristique qui claque, sur un bandeau sombre en bas de la carte
          const sIdx = shot, s = specs[sIdx]
          if (s) {
            const kin = spring(k - shot * 2 * BEAT, SPRING.snappy), o = { size: 64, weight: 900 as const, italic: true, color: BRAND.white }
            const f = fit(g, s.toUpperCase(), o, W - 360, { lines: 2, min: 40 })
            const bh = 70 + f.lines.length * f.lead, by = 1300
            g.save(); g.translate((1 - kin) * W, 0)
            rr(g, 90, by, W - 180, bh, 26); g.fillStyle = BRAND.ink; g.fill()
            f.lines.forEach((l, i) => text(g, l, 130, by + 40 + f.size * .8 + i * f.lead, { ...o, size: f.size }))
            text(g, `${sIdx + 1}/${specs.length}`, W - 130, by + 40 + f.size * .8, { size: 30, weight: 700, color: BRAND.green, align: 'right' })
            g.restore()
          }
          flash(g, t, at(8), .55)
        } },
        // 16 → 20 : prix ; tampon au temps 18
        { from: at(16), to: at(20), name: 'prix', draw: ({ g, t }) => {
          nightBg(g, .9, 980)
          const k = t - at(16), kin = spring(k, SPRING.snappy)
          // photo du produit en grand, assombrie, derrière le prix
          if (plainHero) {
            rr(g, 140, 420, W - 280, 560, 40); g.fillStyle = h0.bg; g.fill()
            g.save(); rr(g, 140, 420, W - 280, 560, 40); g.clip(); containPart(g, him, pad, 180, 450, W - 360, 500); g.restore()
          } else cover(g, him, 140, 420, W - 280, 560, { radius: 40 })
          if (!pr) return
          const y = 1180
          g.save(); g.translate(0, (1 - kin) * 120); g.globalAlpha = clamp(k / .1)
          text(g, pr.now, W / 2, y, { size: 128, weight: 900, italic: true, color: BRAND.white, align: 'center' })
          g.restore()
          if (pr.was) {
            const ka = ease.outQuart(prog(t, at(17), at(17.6)))
            const ww = text(g, pr.was, W / 2, y + 100, { size: 52, weight: 500, color: BRAND.mute, align: 'center', alpha: ka })
            strike(g, W / 2 - ww / 2 - 8, W / 2 + ww / 2 + 8, y + 84, BRAND.green, 6, ease.inOutCubic(prog(t, at(17.5), at(18))))
          }
          if (pr.pct) {
            const ks = t - at(18), sc = 1 + 1.6 * (1 - spring(ks, SPRING.slam)), [dx, dy] = shake(t, at(18), 16)
            if (ks >= 0) {
              g.save(); g.translate(W - 250 + dx, 470 + dy); g.rotate(-.22); g.scale(sc, sc)
              const o = { size: 76, weight: 900 as const, italic: true }, w = measure(g, pr.pct, o) + 70
              rr(g, -w / 2, -66, w, 132, 22); g.fillStyle = BRAND.green; g.fill()
              g.lineWidth = 6; g.strokeStyle = BRAND.white; rr(g, -w / 2 + 10, -56, w - 20, 112, 16); g.stroke()
              text(g, pr.pct, 0, 26, { ...o, color: BRAND.ink, align: 'center' })
              g.restore()
            }
            flash(g, t, at(18), .4)
          }
          if (pr.until) text(g, pr.until, W / 2, y + 190, { size: 36, weight: 500, color: BRAND.mute, align: 'center', alpha: ease.outQuart(prog(t, at(18.3), at(19))) })
        } },
        // 20 → 22 : mosaïque des photos, une par demi-temps
        { from: at(20), to: at(22), name: 'mosaique', draw: ({ g, t }) => {
          nightBg(g, .4)
          const all = [him, ...shots].slice(0, 4), cells = tiles(all.length, 60, SAFE.top + 40, W - 120, SAFE.bottom - SAFE.top - 80, 1, 24)
          cells.forEach((c, i) => {
            const kk = spring(t - at(20 + i * .5), SPRING.snappy)
            if (kk <= 0) return
            g.save(); g.translate(c.x + c.w / 2, c.y + c.h / 2); g.scale(.7 + .3 * kk, .7 + .3 * kk); g.translate(-(c.x + c.w / 2), -(c.y + c.h / 2))
            cover(g, all[i], c.x, c.y, c.w, c.h, { radius: 28, alpha: clamp(kk) })
            g.restore()
          })
          pill(g, 'Commander sur kapitalstores.com', W / 2, SAFE.bottom - 40, { size: 38, weight: 700, color: BRAND.ink, bg: BRAND.green, alpha: ease.outQuart(prog(t, at(20.5), at(21.2))), h: 92 })
        } },
        // 22 → 28 : fin, éclair au temps 27
        { from: at(22), to: at(28), name: 'fin', draw: ({ g }, l) => { nightBg(g, .7); endCard(g, l.t, { boltAt: at(27) - at(22) }) } },
      ],
      after: ({ g }) => grain(g, tile, W, H, .045),
    }
  },
}
