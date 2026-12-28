// Instance tile, in the shape Horizon and SKLauncher 4 use for their library:
// a big cover picture, the name on it, and the Play button that shows up when
// you point at the tile. Nova, for the launcher UI pass.
//
// Drop-in: it takes the same two props as the old InstanceCard.
//   <InstanceTile instance={instance} onOpen={openInstance} />
// and loads its own stylesheet, so global.css is not touched.
//
// Keyboard: Tab lands on the tile, Enter opens it, P starts the game, S stops it.
// Screen readers hear one label per tile, and the buttons inside it have names.

import { KeyboardEvent, useEffect, useRef, useState } from 'react'
import { Check, MoreHorizontal, Play, Square, Star, Clock } from 'lucide-react'
import type { Instance } from '@shared/types'
import { useApp } from '@/store/app'
import { loaderLabel, playtime, relativeTime } from '@/lib/format'
import { contrastInk } from '@/lib/contrast'
import '@/styles/instance-tile.css'

const LOADER_TINT: Record<string, string> = {
  vanilla: '#6aa84f',
  fabric: '#d8b25a',
  quilt: '#a07ad8',
  forge: '#c47a4a',
  neoforge: '#e07a3f',
}

export default function InstanceTile({
  instance,
  onOpen,
}: {
  instance: Instance
  onOpen: (instance: Instance) => void
}): JSX.Element {
  const launch = useApp((s) => s.launch)
  const launching = useApp((s) => s.launching)
  const startLaunch = useApp((s) => s.startLaunch)
  const stopGame = useApp((s) => s.stopGame)
  const running = Boolean(launch.running && launch.instanceId === instance.id)
  const busy = launching && launch.instanceId === instance.id

  const [menuOpen, setMenuOpen] = useState(false)
  const [imageFailed, setImageFailed] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)

  const tint = instance.color || '#3b6ea5'
  const ink = contrastInk(tint)
  const loader = LOADER_TINT[instance.loader] || '#8a8a8a'
  const cover = instance.icon && !imageFailed ? instance.icon : null

  useEffect(() => {
    if (!menuOpen) return
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setMenuOpen(false)
      menuButtonRef.current?.focus()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [menuOpen])

  const play = (): void => {
    if (busy) return
    if (running) void stopGame()
    else void startLaunch(instance.id)
  }

  const onTileKey = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.target !== event.currentTarget) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onOpen(instance)
      return
    }
    if (event.key === 'p' || event.key === 'P') {
      event.preventDefault()
      play()
    }
    if ((event.key === 's' || event.key === 'S') && running) {
      event.preventDefault()
      void stopGame()
    }
  }

  const state = running ? 'running' : busy ? 'busy' : instance.installed ? 'ready' : 'not installed'

  return (
    <div
      className={`mcg-tile${running ? ' is-running' : ''}${busy ? ' is-busy' : ''}`}
      role="button"
      tabIndex={0}
      aria-label={`${instance.name}, Minecraft ${instance.mcVersion}, ${loaderLabel(
        instance.loader
      )}, ${state}. Press Enter to open, P to play.`}
      onClick={() => onOpen(instance)}
      onKeyDown={onTileKey}
    >
      <div className="mcg-tile__art" style={{ background: cover ? '#101014' : tint }}>
        {cover ? (
          <img
            src={cover}
            alt=""
            className="mcg-tile__img"
            draggable={false}
            onError={() => setImageFailed(true)}
          />
        ) : (
          <div className="mcg-tile__fallback" style={{ color: ink }} aria-hidden>
            <span className="mcg-tile__initials">{initialsOf(instance.name)}</span>
          </div>
        )}
        <div className="mcg-tile__shade" aria-hidden />

        <div className="mcg-tile__top">
          <span className="mcg-tile__chip" style={{ background: loader, color: ink }}>
            {loaderLabel(instance.loader)}
          </span>
          {instance.favorite ? (
            <span className="mcg-tile__star" title="Favourite" aria-label="Favourite">
              <Star size={14} aria-hidden />
            </span>
          ) : null}
        </div>

        <div className="mcg-tile__actions">
          <button
            type="button"
            className="mcg-tile__play"
            onClick={(event) => {
              event.stopPropagation()
              play()
            }}
            disabled={busy}
            aria-label={running ? `Stop ${instance.name}` : `Play ${instance.name}`}
            title={running ? 'Stop (S)' : 'Play (P)'}
          >
            {running ? <Square size={16} aria-hidden /> : <Play size={16} aria-hidden />}
            <span>{running ? 'Stop' : busy ? 'Starting' : 'Play'}</span>
          </button>
          <button
            type="button"
            className="mcg-tile__more"
            ref={menuButtonRef}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label={`More actions for ${instance.name}`}
            onClick={(event) => {
              event.stopPropagation()
              setMenuOpen((open) => !open)
            }}
          >
            <MoreHorizontal size={16} aria-hidden />
          </button>
        </div>

        {menuOpen ? (
          <div
            className="mcg-tile__menu"
            role="menu"
            ref={menuRef}
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false)
                onOpen(instance)
              }}
            >
              Open
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false)
                play()
              }}
            >
              {running ? 'Stop' : 'Play'}
            </button>
          </div>
        ) : null}
      </div>

      <div className="mcg-tile__body">
        <div className="mcg-tile__name" title={instance.name}>
          {instance.name}
        </div>
        <div className="mcg-tile__meta">
          <span className="mcg-tile__version">{instance.mcVersion}</span>
          <span className="mcg-tile__dot" aria-hidden>
            ·
          </span>
          <span className="mcg-tile__played" title={`Played ${playtime(instance.playTimeMs)}`}>
            <Clock size={12} aria-hidden /> {relativeTime(instance.lastPlayed)}
          </span>
        </div>
        {running ? (
          <div className="mcg-tile__status is-live">
            <Check size={12} aria-hidden /> Running now
          </div>
        ) : null}
        {!instance.installed && !running ? (
          <div className="mcg-tile__status is-missing">Files not downloaded yet</div>
        ) : null}
      </div>
    </div>
  )
}

function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return '?'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[1][0]).toUpperCase()
}
