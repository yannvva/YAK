import { useId, useLayoutEffect, useRef, useState, type HTMLAttributes, type RefObject } from 'react'

/*
 * Verre qui dévie la lumière sur ses bords, comme une lentille.
 * Une carte de déplacement est calculée à la taille de l'élément, puis appliquée au fond par un filtre SVG.
 * Seuls les navigateurs Chromium savent le faire ; les autres gardent le flou défini dans styles.css.
 */
const LENS = typeof navigator !== 'undefined' && /Chrome\//.test(navigator.userAgent)

function map(w: number, h: number, r: number, bezel: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const g = c.getContext('2d')!, im = g.createImageData(w, h), d = im.data
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    // distance au bord d'un rectangle arrondi, et direction vers ce bord
    const px = x + .5 - w / 2, py = y + .5 - h / 2, qx = Math.abs(px) - w / 2 + r, qy = Math.abs(py) - h / 2 + r
    const ox = Math.max(qx, 0), oy = Math.max(qy, 0), len = Math.hypot(ox, oy)
    const inside = r - len - Math.min(Math.max(qx, qy), 0)
    let nx = 0, ny = 0
    if (len > 0) { nx = ox / len; ny = oy / len } else if (qx > qy) nx = 1; else ny = 1
    const t = Math.max(0, 1 - Math.max(0, inside) / bezel), k = t * t * 127
    d[i] = 128 - Math.sign(px) * nx * k; d[i + 1] = 128 - Math.sign(py) * ny * k; d[i + 2] = 128; d[i + 3] = 255
  }
  g.putImageData(im, 0, 0)
  return c.toDataURL()
}
/** La lentille, pour n'importe quel élément : le style à poser, et le filtre à mettre dedans */
export function useLens(ref: RefObject<HTMLElement | null>, blur = 4) {
  const id = 'l' + useId().replace(/\W/g, '')
  const [m, setM] = useState<{ w: number; h: number; src: string } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!LENS || !el || matchMedia('(prefers-reduced-transparency: reduce)').matches) return
    let t = 0
    const draw = () => {
      const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight)
      if (w < 20 || h < 20 || w * h > 700_000) return setM(null)
      const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2)
      setM(o => o?.w === w && o.h === h ? o : { w, h, src: map(w, h, r, Math.min(22, h / 2.4)) })
    }
    const ro = new ResizeObserver(() => { clearTimeout(t); t = window.setTimeout(draw, 60) })
    ro.observe(el); return () => { ro.disconnect(); clearTimeout(t) }
  }, [])
  return { style: m ? { backdropFilter: `url(#${id})` } : undefined, lens: m && <svg className="lens" aria-hidden width="0" height="0"><filter id={id} x="0" y="0" width={m.w} height={m.h} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
      <feGaussianBlur in="SourceGraphic" stdDeviation={blur} result="b" /><feImage href={m.src} x="0" y="0" width={m.w} height={m.h} result="m" preserveAspectRatio="none" />
      <feDisplacementMap in="b" in2="m" scale="58" xChannelSelector="R" yChannelSelector="G" result="d" /><feColorMatrix in="d" type="saturate" values="1.75" /></filter></svg> }
}
export function Glass({ className = '', children, blur, ...rest }: HTMLAttributes<HTMLDivElement> & { blur?: number }) {
  const ref = useRef<HTMLDivElement>(null), l = useLens(ref, blur)
  return <div {...rest} ref={ref} className={'glass ' + className} style={{ ...rest.style, ...l.style }}>{l.lens}{children}</div>
}
