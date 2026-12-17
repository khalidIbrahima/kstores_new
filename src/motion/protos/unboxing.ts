/* Ancienne T3 « Unboxing », écartée le 17 déc. : elle demande des photos sans fond (détourage), rares chez les fournisseurs.
   Gardée pour mémoire ; remplacée par T3 « Dans le téléphone », T4 « Mosaïque » et T5 « Ticket ».
   « Unboxing » : une boîte à la marque, dessinée en 2D, s'ouvre ; le produit en sort et se pose sur son ombre ;
   les photos défilent ensuite comme des cartes ; fin sur le nom, le prix et le logo.
   Grille musicale : 96 BPM (1 temps = 0,625 s), 22 temps = 13,75 s.
     0-4 : boîte fermée, petits sauts aux temps 1 et 2, rabats ouverts au temps 3 ; 4-8 : le produit monte, la boîte
     descend, il se pose au temps 8 (entrée du groupe) ; 8-16 : une carte photo tous les 2 temps ; 16-18 : nom et prix ;
     18-22 : fin, éclair au temps 19. */
import { clamp, ease, prog, spring, SPRING } from '../ease'
import { grid as beats } from '../film'
import { BRAND, card, cutout, floorShadow, grain, grainTile, logo, pill, rr, strike, text } from '../draw'
import { fit, lines } from '../layout'
import { hero, priceParts, scenes, type Kit, type Style } from '../piece'
import { FPS, H, SAFE, W, endCard, nightBg } from './common'

const at = beats(96).at

/** Boîte vue de face, légèrement plongeante : face avant (bw × bh), dessus en perspective, rabats (open = ouverture 0..1).
    En deux passes : `back` (intérieur et lueur, derrière le produit), puis la face avant et les rabats, devant lui. */
function box(g: CanvasRenderingContext2D, cx: number, by: number, bw: number, bh: number, open: number, glow: number, pass: 'back' | 'front') {
  const top = by - bh, depth = bw * .22, x0 = cx - bw / 2, x1 = cx + bw / 2
  if (pass === 'back') {
    if (open <= 0) return
    g.save(); g.beginPath(); g.moveTo(x0, top); g.lineTo(x0 + depth * .6, top - depth); g.lineTo(x1 - depth * .6, top - depth); g.lineTo(x1, top); g.closePath()
    g.fillStyle = '#05080f'; g.fill()
    if (glow > 0) {
      const r = g.createRadialGradient(cx, top - depth / 2, 0, cx, top - depth / 2, bw * .9)
      r.addColorStop(0, `rgba(34,197,94,${.55 * glow})`); r.addColorStop(1, 'rgba(34,197,94,0)')
      g.globalCompositeOperation = 'lighter'; g.fillStyle = r; g.fillRect(cx - bw, top - bw, 2 * bw, 2 * bw)
    }
    g.restore()
    return
  }
  if (open <= 0) {
    // dessus fermé
    g.beginPath(); g.moveTo(x0, top); g.lineTo(x0 + depth * .6, top - depth); g.lineTo(x1 - depth * .6, top - depth); g.lineTo(x1, top); g.closePath()
    g.fillStyle = '#1b2433'; g.fill()
    g.fillStyle = BRAND.green; g.beginPath(); g.moveTo(cx - 22, top); g.lineTo(cx - 14, top - depth); g.lineTo(cx + 14, top - depth); g.lineTo(cx + 22, top); g.fill()
  }
  // face avant
  rr(g, x0, top, bw, bh, 10); g.fillStyle = BRAND.panel; g.fill()
  g.save(); rr(g, x0, top, bw, bh, 10); g.clip()
  const shade = g.createLinearGradient(0, top, 0, by); shade.addColorStop(0, 'rgba(255,255,255,.06)'); shade.addColorStop(1, 'rgba(0,0,0,.25)')
  g.fillStyle = shade; g.fillRect(x0, top, bw, bh)
  g.fillStyle = BRAND.green; g.fillRect(cx - 22, top, 44, bh * .32) // ruban
  g.restore()
  logo(g, cx, top + bh * .62, bh * .36)
  // rabats : quatre volets qui basculent vers l'extérieur
  if (open > 0) {
    const a = ease.outBack(1.3)(open)
    const flap = (sx: number, sign: number) => {
      g.save(); g.translate(sx, top); g.scale(sign, 1)
      g.beginPath(); g.moveTo(0, 0); g.lineTo(-bw * .42 * a, -depth * (1 - a) - bw * .18 * a); g.lineTo(-bw * .42 * a + depth * .6 * (1 - a), -depth - bw * .1 * a); g.lineTo(depth * .6, -depth); g.closePath()
      g.fillStyle = '#243044'; g.fill(); g.restore()
    }
    flap(x0, 1); flap(x1, -1)
  }
}

export const UNBOXING: Style = {
  id: 'T3', title: 'Unboxing (abandonné)', blurb: 'La boîte s’ouvre, le produit se pose, les photos défilent comme des cartes.', dur: at(22),
  build(k: Kit) {
    const { p, img } = k
    const tile = grainTile(9)
    const h0 = hero(p), him = img[h0.key], bx = h0.box, plainHero = h0.plain && !!bx
    const pad = bx ? { x: Math.max(0, bx.x - .02), y: Math.max(0, bx.y - .02), w: Math.min(1, bx.w + .04), h: Math.min(1, bx.h + .04) } : { x: 0, y: 0, w: 1, h: 1 }
    const cut = plainHero ? cutout(him, h0.bg, pad) : null
    const shots = scenes(p).map(s => img[s.key]).slice(0, 4)
    const pr = priceParts(p.price)
    const BX = W / 2, BY = 1380, BW = 560, BH = 380
    /** Produit (détouré, ou en carte) dans une boîte de hauteur maxH, bas au centre (cx, bottom). */
    const product = (g: CanvasRenderingContext2D, cx: number, bottom: number, maxW: number, maxH: number, alpha = 1) => {
      if (cut) {
        const s = Math.min(maxW / cut.width, maxH / cut.height), w = cut.width * s, h = cut.height * s
        g.save(); g.globalAlpha *= alpha; g.drawImage(cut, cx - w / 2, bottom - h, w, h); g.restore()
        return { w, h }
      }
      const s = Math.min(maxW, maxH); card(g, him, cx - s / 2, bottom - s, s, s, { alpha }); return { w: s, h: s }
    }

    return {
      w: W, h: H, fps: FPS, dur: at(22), bg: BRAND.night,
      scenes: [
        { from: 0, to: at(22), name: 'fond', draw: ({ g, t }) => nightBg(g, .4 + .6 * ease.inOutSine(prog(t, at(3), at(8))), 900) },
        // 0 → 8 : la boîte, puis le produit qui en sort
        { from: 0, to: at(8.6), name: 'boite', draw: ({ g, t }) => {
          const hop = (t0: number) => { const k = t - t0; return k < 0 || k > .5 ? 0 : Math.sin(Math.PI * k / .5) * 40 * (1 - k) }
          const enter = spring(t, SPRING.smooth), fall = ease.inCubic(prog(t, at(6.5), at(8))) // la boîte descend hors champ
          const y = BY + (1 - enter) * 700 - hop(at(1)) - hop(at(2)) + fall * 900
          const open = prog(t, at(3), at(3.8)), glow = ease.outCubic(prog(t, at(3.2), at(4))) * (1 - prog(t, at(7), at(8)))
          floorShadow(g, BX, BY + 10 + fall * 900, BW * .62, 40, .5 * (1 - fall))
          // le produit sort de la boîte en grandissant, masqué sous le bord tant qu'il est dedans ; posé au temps 7,2
          box(g, BX, y, BW, BH, open, glow, 'back')
          const rise = ease.inOutCubic(prog(t, at(4), at(7.2)))
          if (t > at(3.6) && t < at(7.2)) {
            const bottom = BY + (1036 - BY) * rise, maxH = 300 + 340 * rise
            g.save()
            if (rise < .7) { g.beginPath(); g.rect(0, 0, W, y - BH + 4); g.clip() }
            product(g, W / 2, bottom, 420 + 340 * rise, maxH, clamp(prog(t, at(3.6), at(4.2))))
            g.restore()
          }
          box(g, BX, y, BW, BH, open, glow, 'front')
        } },
        // 8 → 16 : produit posé en haut, cartes photos qui arrivent tous les 2 temps
        { from: at(7.2), to: at(18.2), name: 'produit', draw: ({ g, t }) => {
          const up = ease.inOutCubic(prog(t, at(9), at(10))), back = ease.inOutCubic(prog(t, at(15.5), at(16.3)))
          const out = 1 - ease.inOutCubic(prog(t, at(17.6), at(18.2)))
          const k = Math.max(0, up - back), bottom = 1036 - 40 * (1 - spring(t - at(7.2), SPRING.bouncy)) - k * 330, maxH = 640 - k * 300
          floorShadow(g, W / 2, bottom + 4, 300 - k * 140, 26 - k * 10, .55 * out)
          product(g, W / 2, bottom, 760 - k * 360, maxH, out)
          // éclat au moment où il se pose
          const hit = Math.max(0, 1 - Math.abs(t - at(8)) / .3)
          if (hit > 0) {
            const r = g.createRadialGradient(W / 2, bottom, 0, W / 2, bottom, 600)
            r.addColorStop(0, `rgba(34,197,94,${.3 * hit})`); r.addColorStop(1, 'rgba(34,197,94,0)')
            g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = r; g.fillRect(0, bottom - 600, W, 1200); g.restore()
          }
        } },
        { from: at(10), to: at(16.4), name: 'cartes', draw: ({ g, t }) => {
          const out = 1 - ease.inOutCubic(prog(t, at(15.4), at(16.3)))
          const n = Math.max(1, shots.length), cw = 640, ch = 640, cy = 1150
          for (let i = 0; i < n; i++) {
            const t0 = at(10 + i * 1.5), kk = t - t0
            if (kk < 0) continue
            const arrive = spring(kk, SPRING.snappy), later = Math.max(0, Math.min(n - 1, (t - at(10)) / at(1.5)) - i) // cartes déjà passées
            const x = W / 2 + (1 - arrive) * W - later * 70, rot = (i % 2 ? .05 : -.05) * (1 - arrive) + (i % 2 ? .02 : -.03) * Math.min(1, later)
            const sc = 1 - .06 * Math.min(2, later)
            g.save(); g.translate(x, cy); g.rotate(rot); g.scale(sc, sc)
            card(g, shots[i % shots.length], -cw / 2, -ch / 2, cw, ch, { alpha: out * clamp(1 - (later - 1.5)), radius: 30 })
            g.restore()
          }
        } },
        // 16 → 18 : nom et prix
        { from: at(16), to: at(18.2), name: 'prix', draw: ({ g, t }) => {
          const kin = ease.outQuart(prog(t, at(16.1), at(16.8))), out = 1 - ease.inOutCubic(prog(t, at(17.6), at(18.2)))
          g.save(); g.globalAlpha = out; g.translate(0, (1 - kin) * 40)
          const o = { size: 64, weight: 900 as const, italic: true, color: BRAND.white, align: 'center' as const, alpha: kin }
          const f = fit(g, p.name, o, W - 160, { lines: 2, min: 40 })
          lines(g, f, W / 2, 1140, o)
          if (pr) {
            const y = 1140 + f.lead * (f.lines.length - 1) + 140
            const ww = pr.was ? text(g, pr.was, W / 2, y - 64, { size: 44, weight: 500, color: BRAND.mute, align: 'center', alpha: kin }) : 0
            if (pr.was) strike(g, W / 2 - ww / 2 - 6, W / 2 + ww / 2 + 6, y - 78, BRAND.green, 5, ease.inOutCubic(prog(t, at(16.6), at(17))))
            text(g, pr.now, W / 2, y + 36, { size: 96, weight: 900, italic: true, color: BRAND.green, align: 'center', alpha: ease.outQuart(prog(t, at(16.5), at(17))) })
            if (pr.pct) pill(g, pr.pct, W / 2, y + 120, { size: 36, weight: 700, color: BRAND.ink, bg: BRAND.green, alpha: ease.outQuart(prog(t, at(17), at(17.4))) })
          }
          g.restore()
        } },
        { from: at(18), to: at(22), name: 'fin', draw: ({ g }, l) => endCard(g, l.t, { boltAt: at(19) - at(18) }) },
        { from: 0, to: at(3), name: 'titre', draw: ({ g, t }) => {
          const a = ease.outQuart(prog(t, .2, .8)) * (1 - ease.inOutSine(prog(t, at(2.4), at(3))))
          text(g, 'ARRIVAGE', W / 2, SAFE.top + 120, { size: 34, weight: 700, color: BRAND.green, track: .4, align: 'center', alpha: a })
          text(g, 'On ouvre ?', W / 2, SAFE.top + 220, { size: 84, weight: 900, italic: true, color: BRAND.white, align: 'center', alpha: a })
        } },
      ],
      after: ({ g }) => grain(g, tile, W, H, .04),
    }
  },
}
