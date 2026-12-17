/* Chargement des ressources d'un film : images décodées une fois (ImageBitmap) et polices de la marque. */
/** Côté le plus long gardé en mémoire : assez pour un plein cadre 1080 × 1920 zoomé, sans garder une photo de 12 Mpx. */
const MAX = 1600
export async function loadImages(urls: Record<string, string>, signal?: AbortSignal) {
  const out: Record<string, ImageBitmap> = {}
  await Promise.all(Object.entries(urls).map(async ([k, u]) => {
    // originaux du Storage public : requête CORS (crossOrigin anonymous), sinon le canevas serait « sali » et illisible
    const r = await fetch(u, { mode: 'cors', credentials: 'omit', signal }); if (!r.ok) throw new Error('image ' + u)
    let b = await createImageBitmap(await r.blob(), { imageOrientation: 'from-image' } as ImageBitmapOptions)
    const s = MAX / Math.max(b.width, b.height)
    if (s < 1) try { const c = await createImageBitmap(b, { resizeWidth: Math.round(b.width * s), resizeHeight: Math.round(b.height * s), resizeQuality: 'high' }); b.close(); b = c } catch { /* resize non pris en charge : image entière */ }
    out[k] = b
  }))
  return out
}
/** Polices du site (Archivo 500, 700, 900 italique), attendues avant la 1re image. */
export async function loadFonts(f: { family: string; url: string; weight?: string; style?: string }[]) {
  await Promise.all(f.map(async x => {
    const ff = new FontFace(x.family, `url(${x.url})`, { weight: x.weight ?? '400', style: x.style ?? 'normal' }); await ff.load(); document.fonts.add(ff)
  }))
  await document.fonts.ready
}
