/* T3 « Dans le téléphone » : un smartphone montre la fiche du produit comme un client la parcourt. Le doigt fait défiler
   les photos, les caractéristiques apparaissent en pastilles, la page descend jusqu'au prix, le doigt touche « Commander »
   et une notification « Commande envoyée » glisse en haut. Marche avec n'importe quelle photo (fond compris).
   Grille musicale (même musique que l'ancienne T3) : 96 BPM (1 temps = 0,625 s), 22 temps = 13,75 s.
     0-4 : le téléphone monte, la page se charge (coups de bois 1, 2, 3) ; 4-8 : 3 glissements de photos (montée) ;
     8 : la page s'agrandit (le groupe entre) ; 8-12 : une pastille par temps ; 12-16 : la page descend jusqu'au prix ;
     16 : toucher « Commander » ; 17 : notification ; 18-22 : fin, éclair au temps 19. */
import { clamp, ease, prog, spring, SPRING } from '../ease'
import { grid as beats } from '../film'
import { BRAND, cover, grain, grainTile, logo, measure, rr, strike, text } from '../draw'
import { fit, lines } from '../layout'
import { priceParts, type Kit, type Style } from '../piece'
import { FPS, H, W, endCard, nightBg } from './common'

const at = beats(96).at
// Téléphone : 600 × 1200, centré ; écran avec 22 px de bord
const PW = 600, PH = 1210, PX = (W - PW) / 2, PY = 290, BEZ = 22
const SX = PX + BEZ, SY = PY + BEZ, SW = PW - 2 * BEZ, SH = PH - 2 * BEZ

/** Doigt : disque clair avec ombre ; `press` 0..1 l'enfonce, `ripple` 0..1 fait une onde. */
function finger(g: CanvasRenderingContext2D, x: number, y: number, press: number, ripple: number, alpha: number) {
  if (alpha <= 0) return
  g.save(); g.globalAlpha *= alpha
  if (ripple > 0 && ripple < 1) {
    g.beginPath(); g.arc(x, y, 30 + 90 * ripple, 0, Math.PI * 2); g.strokeStyle = `rgba(255,255,255,${.6 * (1 - ripple)})`; g.lineWidth = 4; g.stroke()
  }
  const r = 34 * (1 - .15 * press)
  g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 24; g.shadowOffsetY = 10 * (1 - press)
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,.85)'; g.fill()
  g.restore()
}

export const T3: Style = {
  id: 'T3', title: 'Dans le téléphone', blurb: 'La fiche du produit parcourue sur un téléphone, jusqu’à « Commander ».', dur: at(22),
  build(k: Kit) {
    const { p, img } = k
    const tile = grainTile(11)
    const photos = p.photos.slice(0, 4).map(ph => img[ph.key])
    const pr = priceParts(p.price)
    const specs = (p.specs.length ? p.specs : ['Livraison à Dakar', 'Paiement Wave']).slice(0, 4)

    /** Contenu de la page (dans le repère de l'écran, avant défilement) ; renvoie la position du bouton. */
    const page = (g: CanvasRenderingContext2D, t: number, scroll: number) => {
      const load = ease.outCubic(prog(t, at(1), at(3)))
      g.save(); g.translate(SX, SY - scroll)
      // barre d'état, en-tête de la boutique, barre d'adresse (sous l'encoche)
      g.fillStyle = BRAND.panel; g.fillRect(0, 0, SW, 230)
      text(g, '9:41', 56, 50, { size: 26, weight: 700, color: BRAND.white })
      rr(g, SW - 96, 32, 46, 22, 6); g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.8)'; g.stroke()
      rr(g, SW - 92, 36, 32, 14, 3); g.fillStyle = BRAND.white; g.fill()
      logo(g, 52, 108, 40)
      const wm = { size: 28, weight: 900 as const, italic: true }
      text(g, 'KAPITAL', 84, 118, { ...wm, color: BRAND.white })
      text(g, 'STORES', 84 + measure(g, 'KAPITAL', wm), 118, { ...wm, color: BRAND.green })
      rr(g, 24, 152, SW - 48, 56, 28); g.fillStyle = '#0b1220'; g.fill()
      text(g, 'kapitalstores.com', SW / 2, 190, { size: 24, weight: 500, color: BRAND.mute, align: 'center' })
      // carrousel de photos : 3 glissements aux temps 5, 6, 7 (le doigt balaie)
      const PHY = 230, PHH = 540
      g.save(); g.beginPath(); g.rect(0, PHY, SW, PHH); g.clip()
      g.fillStyle = '#0d1420'; g.fillRect(0, PHY, SW, PHH)
      let pos = 0
      for (let i = 1; i <= 3; i++) pos += ease.inOutCubic(prog(t, at(4 + i) - .3, at(4 + i) + .05))
      pos = Math.min(pos, photos.length - 1 + (photos.length > 1 ? 0 : 0))
      photos.forEach((im, i) => {
        const x = (i - pos) * SW
        if (x > -SW && x < SW) cover(g, im, x, PHY, SW, PHH, { alpha: load })
      })
      g.restore()
      // points du carrousel
      photos.forEach((_, i) => {
        const on = Math.max(0, 1 - Math.abs(pos - i))
        rr(g, SW / 2 - photos.length * 14 + i * 28 - 6 + (on > .5 ? -6 : 0), PHY + PHH - 28, on > .5 ? 24 : 12, 12, 6)
        g.fillStyle = on > .5 ? BRAND.green : 'rgba(255,255,255,.55)'; g.fill()
      })
      // nom, pastilles, prix, bouton
      let y = PHY + PHH + 70
      const o = { size: 44, weight: 900 as const, italic: true, color: BRAND.white, alpha: load }
      const f = fit(g, p.name, o, SW - 60, { lines: 2, min: 30 })
      lines(g, f, 30, y, o); y += f.lead * (f.lines.length - 1) + 40
      // pastilles de caractéristiques : une par temps, de 8 à 11
      let cx = 30, cy = y
      specs.forEach((s, i) => {
        const kk = spring(t - at(8 + i), SPRING.snappy), so = { size: 26, weight: 700 as const }
        const w = Math.min(SW - 60, measure(g, s, so) + 44)
        if (cx + w > SW - 30) { cx = 30; cy += 66 }
        if (kk > 0) {
          g.save(); g.translate(cx + w / 2, cy + 24); g.scale(kk, kk)
          rr(g, -w / 2, -26, w, 52, 26); g.fillStyle = 'rgba(34,197,94,.14)'; g.fill(); g.lineWidth = 2; g.strokeStyle = 'rgba(34,197,94,.6)'; g.stroke()
          g.save(); g.beginPath(); g.rect(-w / 2 + 14, -26, w - 28, 52); g.clip()
          text(g, s, -w / 2 + 22, 9, { ...so, color: '#bbf7d0' }); g.restore()
          g.restore()
        }
        cx += w + 14
      })
      y = cy + 120
      // prix
      if (pr) {
        if (pr.was) {
          const ww = text(g, pr.was, 30, y, { size: 32, weight: 500, color: BRAND.mute })
          strike(g, 24, 30 + ww + 6, y - 11, BRAND.green, 4, ease.inOutCubic(prog(t, at(13.6), at(14.1))))
          if (pr.pct) {
            const pw = measure(g, pr.pct, { size: 28, weight: 700 }) + 28
            rr(g, 30 + ww + 22, y - 34, pw, 44, 22); g.fillStyle = BRAND.green; g.fill()
            text(g, pr.pct, 30 + ww + 22 + pw / 2, y - 3, { size: 28, weight: 700, color: BRAND.ink, align: 'center' })
          }
          y += 78
        }
        const pulse = 1 + .08 * Math.max(0, 1 - Math.abs(t - at(14)) / .35)
        g.save(); g.translate(30, y); g.scale(pulse, pulse)
        text(g, pr.now, 0, 0, { size: 70, weight: 900, italic: true, color: BRAND.white })
        g.restore()
        y += 60
      }
      // bouton « Commander »
      const press = Math.max(0, 1 - Math.abs(t - at(16)) / .18)
      const by = y + 20, bh = 104
      g.save(); g.translate(SW / 2, by + bh / 2); g.scale(1 - .04 * press, 1 - .04 * press)
      rr(g, -(SW - 60) / 2, -bh / 2, SW - 60, bh, 24); g.fillStyle = press > .3 ? BRAND.greenDeep : BRAND.green; g.fill()
      text(g, 'Commander', 0, 16, { size: 42, weight: 700, color: BRAND.ink, align: 'center' })
      g.restore()
      g.restore()
      return { bx: SX + SW / 2, by: SY - scroll + by + bh / 2, end: by + bh + 40 }
    }

    return {
      w: W, h: H, fps: FPS, dur: at(22), bg: BRAND.night,
      scenes: [
        { from: 0, to: at(22), name: 'fond', draw: ({ g, t }) => nightBg(g, .5 + .4 * ease.inOutSine(prog(t, at(6), at(8))), 900) },
        { from: 0, to: at(18.6), name: 'telephone', draw: ({ g, t }) => {
          const up = spring(t, SPRING.smooth), out = ease.inCubic(prog(t, at(17.8), at(18.6)))
          const zoom = 1 + .1 * ease.inOutCubic(prog(t, at(7.6), at(8.4))) - .1 * ease.inOutCubic(prog(t, at(15), at(15.8)))
          g.save()
          g.translate(W / 2, PY + PH / 2 + (1 - up) * 1300 + out * 1500); g.rotate((1 - up) * .12); g.scale(zoom, zoom); g.translate(-W / 2, -(PY + PH / 2))
          // corps et écran
          g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 80; g.shadowOffsetY = 40
          rr(g, PX, PY, PW, PH, 86); g.fillStyle = '#1a1f2b'; g.fill(); g.shadowColor = 'transparent'
          g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.12)'; g.stroke()
          g.save(); rr(g, SX, SY, SW, SH, 66); g.clip()
          g.fillStyle = BRAND.night; g.fillRect(SX, SY, SW, SH)
          // défilement de la page : 12 → 15,4 (jusqu'au bouton)
          const probe = page(g, t, 0) // calcule la hauteur sans défilement (redessiné ensuite)
          const maxScroll = Math.max(0, probe.end - SH + 20)
          g.fillStyle = BRAND.night; g.fillRect(SX, SY, SW, SH)
          const scroll = maxScroll * ease.inOutCubic(prog(t, at(12), at(13.6)))
          const b = page(g, t, scroll)
          // notification au temps 17
          const nk = spring(t - at(17), SPRING.snappy)
          if (nk > 0) {
            g.save(); g.translate(0, (nk - 1) * 220)
            rr(g, SX + 20, SY + 30, SW - 40, 150, 34); g.fillStyle = 'rgba(17,24,39,.96)'; g.fill(); g.lineWidth = 2; g.strokeStyle = 'rgba(34,197,94,.55)'; g.stroke()
            g.beginPath(); g.arc(SX + 84, SY + 105, 30, 0, Math.PI * 2); g.fillStyle = BRAND.green; g.fill()
            g.strokeStyle = BRAND.ink; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round'
            g.beginPath(); g.moveTo(SX + 70, SY + 106); g.lineTo(SX + 80, SY + 117); g.lineTo(SX + 99, SY + 94); g.stroke()
            text(g, 'Commande envoyée', SX + 134, SY + 96, { size: 32, weight: 700, color: BRAND.white })
            text(g, 'On vous appelle pour la livraison', SX + 134, SY + 138, { size: 24, weight: 500, color: BRAND.mute })
            g.restore()
          }
          g.restore()
          // encoche
          rr(g, W / 2 - 70, SY + 18, 140, 38, 19); g.fillStyle = '#05070c'; g.fill()
          g.restore()
          // doigt : balaie les photos (4-8), puis vient toucher « Commander » (15,4 → 16)
          const swipe = (i: number) => { const k0 = prog(t, at(4 + i) - .35, at(4 + i) + .05); return k0 > 0 && k0 < 1 ? k0 : -1 }
          let fx = -1, fy = 0, fa = 0, press = 0, ripple = 0
          for (let i = 1; i <= 3; i++) { const s = swipe(i); if (s >= 0) { fx = W / 2 + 200 - 360 * ease.inOutCubic(s); fy = SY + 150 + 280; fa = Math.sin(Math.PI * s) } }
          const tap = prog(t, at(15), at(15.9))
          if (t > at(15) && t < at(17)) {
            const zx = W / 2 + (b.bx - W / 2) * zoom, zy = PY + PH / 2 + (b.by - (PY + PH / 2)) * zoom
            fx = zx + 160 * (1 - ease.outCubic(tap)); fy = zy + 220 * (1 - ease.outCubic(tap)); fa = clamp(tap * 3) * (1 - prog(t, at(16.5), at(17)))
            press = Math.max(0, 1 - Math.abs(t - at(16)) / .15); ripple = prog(t, at(16), at(16.6))
          }
          if (fx >= 0) finger(g, fx, fy, press, ripple, fa)
        } },
        { from: at(18), to: at(22), name: 'fin', draw: ({ g }, l) => endCard(g, l.t, { boltAt: at(19) - at(18) }) },
      ],
      after: ({ g }) => grain(g, tile, W, H, .035),
    }
  },
}
