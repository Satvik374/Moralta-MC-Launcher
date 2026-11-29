import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'

export function Lightbox({
  images,
  index,
  onChange,
  onClose
}: {
  images: string[]
  index: number | null
  onChange: (index: number) => void
  onClose: () => void
}): JSX.Element | null {
  const open = index !== null && images.length > 0
  const total = images.length

  useEffect(() => {
    if (!open || index === null) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
      else if (event.key === 'ArrowRight') onChange((index + 1) % total)
      else if (event.key === 'ArrowLeft') onChange((index - 1 + total) % total)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, index, total, onChange, onClose])

  if (!open || index === null) return null
  const current = Math.min(Math.max(index, 0), total - 1)

  return createPortal(
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="Project screenshots" onClick={onClose}>
      <div className="lightbox-top">
        <span className="lightbox-count">
          {current + 1} / {total}
        </span>
        <button type="button" className="lightbox-btn" aria-label="Close viewer" onClick={onClose}>
          <X size={18} />
        </button>
      </div>

      <img
        className="lightbox-image"
        src={images[current]}
        alt=""
        onClick={(event) => event.stopPropagation()}
      />

      {total > 1 && (
        <>
          <button
            type="button"
            className="lightbox-btn lightbox-arrow left"
            aria-label="Previous screenshot"
            onClick={(event) => {
              event.stopPropagation()
              onChange((current - 1 + total) % total)
            }}
          >
            <ChevronLeft size={22} />
          </button>
          <button
            type="button"
            className="lightbox-btn lightbox-arrow right"
            aria-label="Next screenshot"
            onClick={(event) => {
              event.stopPropagation()
              onChange((current + 1) % total)
            }}
          >
            <ChevronRight size={22} />
          </button>

          <div className="lightbox-thumbs" onClick={(event) => event.stopPropagation()}>
            {images.map((image, i) => (
              <button
                type="button"
                key={`${image}-${i}`}
                className={`lightbox-thumb${i === current ? ' is-active' : ''}`}
                aria-label={`Screenshot ${i + 1}`}
                onClick={() => onChange(i)}
              >
                <img src={image} alt="" />
              </button>
            ))}
          </div>
        </>
      )}
    </div>,
    document.body
  )
}
