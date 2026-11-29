import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import type { ModVersion } from '@shared/types'

export function VersionPicker({
  versions,
  value,
  onChange
}: {
  versions: ModVersion[]
  value: string
  onChange: (id: string) => void
}): JSX.Element {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const selected = versions.find((version) => version.id === value) ?? versions[0]

  useEffect(() => {
    setOpen(false)
  }, [value])

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent): void => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  if (!selected) return <></>

  return (
    <div
      className={`version-picker${open ? ' is-open' : ''}`}
      ref={wrap}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setOpen(false)
      }}
    >
      <button
        type="button"
        className="version-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="version-trigger-main">
          <span className="version-number">{selected.versionNumber}</span>
          <span className="version-sub">
            {selected.gameVersions.slice(0, 3).join(' · ')}
            {selected.loaders.length ? ` · ${selected.loaders.join(', ')}` : ''}
          </span>
        </span>
        <ChevronDown size={15} className="version-chevron" />
      </button>

      {open && (
        <div className="version-menu" role="listbox" aria-label="Build version">
          {versions.map((version) => {
            const active = version.id === selected.id
            return (
              <button
                type="button"
                key={version.id}
                role="option"
                aria-selected={active}
                className={`version-option${active ? ' is-active' : ''}`}
                onClick={() => {
                  onChange(version.id)
                  setOpen(false)
                }}
              >
                <span className="version-option-main">
                  <span className="version-option-number">{version.versionNumber}</span>
                  <span className="version-option-sub">
                    {version.gameVersions.slice(0, 3).join(' · ')}
                    {version.loaders.length ? ` · ${version.loaders.join(', ')}` : ''}
                  </span>
                </span>
                {active && <Check size={14} />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
