import { useEffect, useRef } from 'react'

interface Props {
  src?: string
  model?: 'classic' | 'slim'
  className?: string
}

/** Draws the front of a Minecraft skin (head, torso, arms, legs) on a canvas. */
export default function SkinPreview({ src, model = 'classic', className }: Props): JSX.Element {
  const ref = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = 220 * dpr
    canvas.height = 330 * dpr
    ctx.scale(dpr, dpr)
    ctx.clearRect(0, 0, 220, 330)
    if (!src) {
      ctx.fillStyle = 'rgba(255,255,255,0.18)'
      ctx.font = '13px Inter, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('No skin selected', 110, 168)
      return
    }
    const image = new Image()
    image.onload = () => {
      const unit = 15
      const slim = model === 'slim'
      const armWidth = slim ? 3 : 4
      const centerX = 110
      const top = 34
      ctx.imageSmoothingEnabled = false
      const draw = (sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void => {
        try {
          ctx.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh)
        } catch {
          /* regions outside a 64x32 skin are skipped */
        }
      }
      // Head
      draw(8, 8, 8, 8, centerX - 4 * unit, top, 8 * unit, 8 * unit)
      draw(40, 8, 8, 8, centerX - 4 * unit, top, 8 * unit, 8 * unit)
      // Body
      draw(20, 20, 8, 12, centerX - 4 * unit, top + 8 * unit, 8 * unit, 12 * unit)
      draw(20, 36, 8, 12, centerX - 4 * unit, top + 8 * unit, 8 * unit, 12 * unit)
      // Right arm (player's right appears on the left of a front view)
      draw(44, 20, armWidth, 12, centerX - (4 + armWidth) * unit, top + 8 * unit, armWidth * unit, 12 * unit)
      draw(44, 36, armWidth, 12, centerX - (4 + armWidth) * unit, top + 8 * unit, armWidth * unit, 12 * unit)
      // Left arm
      draw(36, 52, armWidth, 12, centerX + 4 * unit, top + 8 * unit, armWidth * unit, 12 * unit)
      draw(52, 52, armWidth, 12, centerX + 4 * unit, top + 8 * unit, armWidth * unit, 12 * unit)
      // Legs
      draw(4, 20, 4, 12, centerX - 4 * unit, top + 20 * unit, 4 * unit, 12 * unit)
      draw(20, 52, 4, 12, centerX, top + 20 * unit, 4 * unit, 12 * unit)
    }
    image.onerror = () => undefined
    image.src = src
  }, [src, model])

  return <canvas ref={ref} className={className ?? 'skin-canvas'} aria-label="Skin preview" />
}
