import { useEffect, useRef, useState } from 'react'
import { Copy, FolderOpen, MoreHorizontal, Play, Square, Star, Trash2 } from 'lucide-react'
import type { Instance } from '@shared/types'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import { Modal } from '@/components/ui'
import { loaderLabel, playtime, relativeTime } from '@/lib/format'
import { contrastInk } from '@/lib/contrast'

export default function InstanceCard({
  instance,
  onOpen
}: {
  instance: Instance
  onOpen: (instance: Instance) => void
}): JSX.Element {
  const launch = useApp((s) => s.launch)
  const launching = useApp((s) => s.launching)
  const startLaunch = useApp((s) => s.startLaunch)
  const stopGame = useApp((s) => s.stopGame)
  const toast = useApp((s) => s.toast)
  const refreshInstances = useApp((s) => s.refreshInstances)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [removing, setRemoving] = useState(false)
  const running = launch.running && launch.instanceId === instance.id

  // Keyboard: move focus into the menu when it opens, and let Escape close it
  // and put focus back on the button that opened it.
  useEffect(() => {
    if (!menuOpen) return
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setMenuOpen(false)
      menuButtonRef.current?.focus()
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [menuOpen])

  const remove = async (deleteFiles: boolean): Promise<void> => {
    setRemoving(true)
    try {
      await api.instances.remove(instance.id, deleteFiles)
      toast(deleteFiles ? 'Instance and files removed' : 'Instance removed, files kept', 'success')
      setDeleteOpen(false)
      await refreshInstances()
    } catch (error) {
      toast((error as Error).message, 'error')
    } finally {
      setRemoving(false)
    }
  }

  return (
    <div
      className="card card-hover instance-card"
      role="button"
      tabIndex={0}
      aria-label={`Open ${instance.name}`}
      onClick={() => onOpen(instance)}
      onKeyDown={(event) => {
        // Only act when the card itself has focus, not one of its buttons.
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpen(instance)
        }
      }}
    >
      <div className="instance-top">
        <div className="instance-art" style={{ background: instance.color, color: contrastInk(instance.color) }}>
          {instance.name.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 grow">
          <div className="instance-name truncate">{instance.name}</div>
          <div className="instance-meta">
            <span className="badge">{instance.mcVersion}</span>
            <span className="badge accent">{loaderLabel(instance.loader)}</span>
            {running && <span className="badge green">Running</span>}
          </div>
        </div>
        <button
          className={`icon-btn instance-star${instance.favorite ? ' is-favorite' : ''}`}
          title={instance.favorite ? 'Remove from favourites' : 'Add to favourites'}
          aria-pressed={Boolean(instance.favorite)}
          aria-label={instance.favorite ? `Remove ${instance.name} from favourites` : `Add ${instance.name} to favourites`}
          onClick={async (event) => {
            event.stopPropagation()
            try {
              await api.instances.update(instance.id, { favorite: !instance.favorite })
              await refreshInstances()
            } catch (error) {
              toast((error as Error).message, 'error')
            }
          }}
        >
          <Star size={16} fill={instance.favorite ? 'currentColor' : 'none'} />
        </button>
      </div>

      <div className="instance-actions" onClick={(event) => event.stopPropagation()}>
        {running ? (
          <button className="btn btn-danger btn-block" onClick={() => void stopGame()}>
            <Square size={13} /> Stop
          </button>
        ) : (
          <button
            className={`btn btn-primary btn-block${launching ? ' is-launching' : ''}`}
            disabled={launching || launch.running}
            onClick={() => void startLaunch(instance.id)}
          >
            {launching ? <span className="spinner" style={{ width: 13, height: 13 }} /> : <Play size={14} fill="currentColor" />}
            {launching ? 'Launching…' : 'Play'}
          </button>
        )}
        <button
          className="icon-btn"
          title="Open instance folder"
          aria-label={`Open ${instance.name} folder`}
          onClick={() => void api.instances.openFolder(instance.id)}
        >
          <FolderOpen size={16} />
        </button>
        <div className="instance-more">
          <button
            ref={menuButtonRef}
            className={`icon-btn${menuOpen ? ' is-open' : ''}`}
            title="More actions"
            aria-label={`More actions for ${instance.name}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <MoreHorizontal size={17} />
          </button>
          {menuOpen && (
            <>
              <button className="menu-scrim" aria-label="Close menu" onClick={() => setMenuOpen(false)} />
              <div
                className="menu-panel"
                role="menu"
                ref={menuRef}
                aria-label={`Actions for ${instance.name}`}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.stopPropagation()
                    setMenuOpen(false)
                    menuButtonRef.current?.focus()
                  }
                }}
              >
                <button
                  role="menuitem"
                  onClick={async () => {
                    setMenuOpen(false)
                    try {
                      await api.instances.duplicate(instance.id)
                      toast('Instance duplicated', 'success')
                      await refreshInstances()
                    } catch (error) {
                      toast((error as Error).message, 'error')
                    }
                  }}
                >
                  <Copy size={15} /> Duplicate
                </button>
                <button
                  role="menuitem"
                  className="danger"
                  onClick={() => {
                    setMenuOpen(false)
                    setDeleteOpen(true)
                  }}
                >
                  <Trash2 size={15} /> Remove…
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="instance-foot">
        <span>Last played {relativeTime(instance.lastPlayed)}</span>
        <span>{playtime(instance.playTimeMs)}</span>
      </div>

      <Modal
        open={deleteOpen}
        onClose={() => !removing && setDeleteOpen(false)}
        title={`Remove “${instance.name}”?`}
        subtitle="Choose whether the game folder stays on this computer."
        footer={
          <>
            <button className="btn" disabled={removing} onClick={() => setDeleteOpen(false)}>
              Cancel
            </button>
            <button className="btn" disabled={removing} onClick={() => void remove(false)}>
              Remove only
            </button>
            <button className="btn btn-danger-solid" disabled={removing} onClick={() => void remove(true)}>
              <Trash2 size={14} /> Delete files too
            </button>
          </>
        }
      >
        <p className="confirm-text">
          <strong>Remove only</strong> takes the instance off the list and keeps its mods, worlds and screenshots.{' '}
          <strong>Delete files too</strong> permanently removes that folder and cannot be undone.
        </p>
      </Modal>
    </div>
  )
}
