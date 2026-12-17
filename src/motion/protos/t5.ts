/* T5 « Ticket » : la photo en haut ; dessous, un ticket sort d'une fente et s'imprime ligne par ligne : nom, caractéristiques,
   prix barré, réduction, total ; le tampon « −10 % » tombe en dernier ; fin sur le logo. Marche avec n'importe quelle photo.
   C'est une affiche publicitaire, pas un reçu : aucun numéro, aucune mention de paiement.
   Grille musicale (même musique que T1) : 100 BPM (1 temps = 0,6 s), 24 temps = 14,4 s.
     0-3 : photo, fente, en-tête du ticket ; 3, 6, 9, 12 : une caractéristique (note de vibraphone) ; 15-17 : prix, remise,
     total ; 18 : tampon ; 19-24 : fin, éclair au temps 20. */
import { clamp, ease, prog, spring, SPRING } from '../ease'
import { grid as beats } from '../film'
import { BRAND, card, grain, grainTile, measure, rr, strike, text } from '../draw'
import { fit } from '../layout'
import { priceParts, type Kit, type Style } from '../piece'
import { FPS, H, SAFE, W, endCard, nightBg } from './common'

const at = beats(100).at
const PAPER = '#f7f6f1', INK = '#14171f', FADE = '#6b7280'
const TW = 820, TX = (W - TW) / 2, SLOT_Y = 790, LH = 56

type Line = { at: number; kind: 'head' | 'sub' | 'rule' | 'name' | 'spec' | 'row' | 'total' | 'site'; a?: string; b?: string; strike?: boolean }

export const T5: Style = {
  id: 'T5', title: 'Ticket', blurb: 'Un ticket s’imprime ligne par ligne : caractéristiques, prix, réduction.', dur: at(24),
  build(k: Kit) {
    const { p, img } = k
    const tile = grainTile(23)
    const pr = priceParts(p.price)
    const specs = (p.specs.length ? p.specs : ['Livraison à Dakar', 'Paiement Wave']).slice(0, 4)
    const im = img[p.photos[0].key]
    const lines: Line[] = [
      { at: 1, kind: 'head', a: 'KAPITALSTORES' },
      { at: 1.5, kind: 'sub', a: 'kapitalstores.com · Dakar' },
      { at: 2, kind: 'rule' },
      { at: 2.3, kind: 'name', a: p.name },
      ...specs.map((s, i): Line => ({ at: 3 + 3 * i, kind: 'spec', a: s })),
      { at: 14.5, kind: 'rule' },
    ]
    if (pr) {
      if (pr.was) {
        lines.push({ at: 15, kind: 'row', a: 'Prix', b: pr.was, strike: true })
        if (pr.pct) lines.push({ at: 16, kind: 'row', a: 'Réduction', b: pr.pct })
      }
      lines.push({ at: 17, kind: 'total', a: 'TOTAL', b: pr.now })
    }
    lines.push({ at: 17.6, kind: 'site', a: 'Commander sur kapitalstores.com' })
    const hOf = (l: Line, g: CanvasRenderingContext2D) => {
      if (l.kind === 'name') return fit(g, l.a!, { size: 44, weight: 900, italic: true }, TW - 100, { lines: 2, min: 30 }).lines.length * 52 + 14
      return l.kind === 'head' ? 70 : l.kind === 'rule' ? 34 : l.kind === 'total' ? 92 : l.kind === 'site' ? 70 : LH
    }

    // Hauteur finale du ticket : il remonte juste assez pour que sa dernière ligne reste au-dessus de la zone cachée du bas,
    // et la photo rapetisse d'autant (elle reste visible).
    const mg = document.createElement('canvas').getContext('2d')!
    const total = 30 + lines.reduce((a, l) => a + hOf(l, mg), 0) + 40 + 14
    const LIFT = Math.max(0, SLOT_Y + 20 + total - (SAFE.bottom - 30))
    const liftAt = (t: number) => ease.inOutCubic(prog(t, at(14), at(15))) * LIFT

    return {
      w: W, h: H, fps: FPS, dur: at(24), bg: BRAND.night,
      scenes: [
        { from: 0, to: at(24), name: 'fond', draw: ({ g }) => nightBg(g, .5, 700) },
        // photo (carte) en haut
        { from: 0, to: at(19.4), name: 'photo', draw: ({ g, t }) => {
          const kin = spring(t - at(.2), SPRING.smooth), out = 1 - ease.inOutCubic(prog(t, at(18.6), at(19.4)))
          const ph = SLOT_Y - SAFE.top - 60 - liftAt(t), pw = Math.min(W - 300, ph * 1.6)
          const z = 1.06 - .06 * ease.inOutSine(prog(t, 0, at(19)))
          g.save(); g.translate(0, (1 - kin) * -200 - (1 - out) * 300); g.globalAlpha = clamp(kin) * out
          card(g, im, (W - pw) / 2, SAFE.top + 10, pw, ph, { zoom: z, radius: 26 })
          g.restore()
        } },
        // ticket : sort de la fente, s'allonge à chaque ligne
        { from: 0, to: at(19.4), name: 'ticket', draw: ({ g, t }) => {
          const out = ease.inCubic(prog(t, at(18.6), at(19.4)))
          let h = 30
          const shown: { l: Line; y: number; k: number }[] = []
          for (const l of lines) {
            const k = ease.outCubic(prog(t, at(l.at), at(l.at) + .35))
            if (k <= 0) break
            shown.push({ l, y: h, k }); h += hOf(l, g) * k
          }
          h += 40
          // à partir du temps 14, la photo s'efface et le ticket remonte : la suite s'imprime dans la zone visible
          const lift = liftAt(t)
          const slotY = SLOT_Y - lift, top = slotY + 20, y0 = top + out * 900
          // le ticket : papier, bord bas dentelé
          g.save(); g.beginPath(); g.rect(0, top, W, H); g.clip()
          g.save(); g.translate(0, y0 - top)
          g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 40; g.shadowOffsetY = 18
          g.beginPath(); g.moveTo(TX, top); g.lineTo(TX + TW, top); g.lineTo(TX + TW, top + h)
          for (let x = TX + TW; x > TX; x -= 28) { g.lineTo(x - 14, top + h + 14); g.lineTo(x - 28, top + h) }
          g.closePath(); g.fillStyle = PAPER; g.fill(); g.shadowColor = 'transparent'
          for (const { l, y, k } of shown) {
            const yy = top + y, a = k
            switch (l.kind) {
              case 'head': text(g, l.a!, W / 2, yy + 46, { size: 44, weight: 900, italic: true, color: INK, align: 'center', alpha: a, track: .04 }); break
              case 'sub': text(g, l.a!, W / 2, yy + 34, { size: 26, weight: 500, color: FADE, align: 'center', alpha: a }); break
              case 'rule': {
                g.save(); g.globalAlpha = a; g.strokeStyle = 'rgba(20,23,31,.35)'; g.lineWidth = 3; g.setLineDash([12, 10])
                g.beginPath(); g.moveTo(TX + 40, yy + 17); g.lineTo(TX + 40 + (TW - 80) * k, yy + 17); g.stroke(); g.restore(); break
              }
              case 'name': {
                const o = { size: 44, weight: 900 as const, italic: true, color: INK, alpha: a }
                const f = fit(g, l.a!, o, TW - 100, { lines: 2, min: 30 })
                f.lines.forEach((s, i) => text(g, s, TX + 50, yy + 44 + i * 52, { ...o, size: f.size }))
                break
              }
              case 'spec': {
                const o = { size: 34, weight: 700 as const, color: INK, alpha: a }
                const f = fit(g, l.a!, o, TW - 170, { lines: 1, min: 24 })
                g.save(); g.globalAlpha = a; g.beginPath(); g.arc(TX + 66, yy + 26, 14, 0, Math.PI * 2); g.fillStyle = BRAND.green; g.fill()
                g.strokeStyle = INK; g.lineWidth = 4; g.lineCap = 'round'; g.lineJoin = 'round'
                g.beginPath(); g.moveTo(TX + 59, yy + 26); g.lineTo(TX + 64, yy + 32); g.lineTo(TX + 74, yy + 20); g.stroke(); g.restore()
                text(g, f.lines[0], TX + 96, yy + 38, { ...o, size: f.size })
                break
              }
              case 'row': {
                text(g, l.a!, TX + 50, yy + 38, { size: 34, weight: 500, color: FADE, alpha: a })
                const w = text(g, l.b!, TX + TW - 50, yy + 38, { size: 34, weight: 700, color: l.strike ? FADE : INK, align: 'right', alpha: a })
                if (l.strike) strike(g, TX + TW - 56 - w, TX + TW - 44, yy + 26, BRAND.greenDeep, 4, ease.inOutCubic(prog(t, at(l.at + .5), at(l.at + 1))))
                break
              }
              case 'total': {
                g.save(); g.globalAlpha = a; rr(g, TX + 30, yy + 8, TW - 60, 76, 16); g.fillStyle = INK; g.fill(); g.restore()
                text(g, l.a!, TX + 60, yy + 60, { size: 34, weight: 700, color: BRAND.green, alpha: a, track: .15 })
                text(g, l.b!, TX + TW - 60, yy + 64, { size: 52, weight: 900, italic: true, color: BRAND.white, align: 'right', alpha: a })
                break
              }
              case 'site': text(g, l.a!, W / 2, yy + 46, { size: 30, weight: 700, color: BRAND.greenDeep, align: 'center', alpha: a }); break
            }
          }
          g.restore(); g.restore()
          // fente de l'imprimante, devant le haut du ticket
          rr(g, TX - 40, slotY, TW + 80, 40, 20); g.fillStyle = '#05070c'; g.fill()
          g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.1)'; g.stroke()
          // tampon de la réduction (temps 18)
          if (pr?.pct) {
            const ks = t - at(18), sc = 1 + 1.4 * (1 - spring(ks, SPRING.slam))
            if (ks >= 0 && out < 1) {
              const first = shown.find(s => s.l.kind === 'spec'), sy = top + (first ? first.y : 200) + 60 + out * 900
              g.save(); g.translate(TX + TW - 160, sy); g.rotate(-.24); g.scale(sc, sc); g.globalAlpha = .92
              const o = { size: 70, weight: 900 as const, italic: true }, w = measure(g, pr.pct, o) + 60
              g.lineWidth = 8; g.strokeStyle = BRAND.greenDeep; rr(g, -w / 2, -60, w, 120, 18); g.stroke()
              text(g, pr.pct, 0, 25, { ...o, color: BRAND.greenDeep, align: 'center' })
              g.restore()
            }
          }
        } },
        { from: at(19), to: at(24), name: 'fin', draw: ({ g }, l) => endCard(g, l.t, { boltAt: at(20) - at(19) }) },
      ],
      after: ({ g }) => grain(g, tile, W, H, .035),
    }
  },
}
