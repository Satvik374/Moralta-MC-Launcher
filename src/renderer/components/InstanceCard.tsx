import { Copy, FolderOpen, Play, Square, Star, Trash2 } from 'lucide-react'
import type { Instance } from '@shared/types'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import { loaderLabel, playtime, relativeTime } from '@/lib/format'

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
  const running = launch.running && launch.instanceId === instance.id

  return (
    <div className="card card-hover instance-card" onClick={() => onOpen(instance)}>
      <div className="instance-top">
        <div className="instance-art" style={{ background: instance.color }}>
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
      </div>

      <div className="instance-actions" onClick={(event) => event.stopPropagation()}>
        {running ? (
          <button className="btn btn-danger btn-sm" onClick={() => void stopGame()}>
            <Square size={13} /> Stop
          </button>
        ) : (
          <button
            className="btn btn-primary btn-sm"
            disabled={launching || launch.running}
            onClick={() => void startLaunch(instance.id)}
          >
            {launching && launch.instanceId !== instance.id ? <Play size={13} /> : <Play size={13} />}
            {launching ? 'Launching…' : 'Play'}
          </button>
        )}
        <button
          className={`icon-btn${instance.favorite ? ' is-favorite' : ''}`}
          title={instance.favorite ? 'Remove from favourites' : 'Add to favourites'}
          aria-pressed={Boolean(instance.favorite)}
          aria-label={instance.favorite ? `Remove ${instance.name} from favourites` : `Add ${instance.name} to favourites`}
          onClick={async () => {
            try {
              await api.instances.update(instance.id, { favorite: !instance.favorite })
              await refreshInstances()
            } catch (error) {
              toast((error as Error).message, 'error')
            }
          }}
        >
          <Star size={15} fill={instance.favorite ? 'currentColor' : 'none'} />
        </button>
        <button
          className="icon-btn"
          title="Open instance folder"
          onClick={() => void api.instances.openFolder(instance.id)}
        >
          <FolderOpen size={15} />
        </button>
        <button
          className="icon-btn"
          title="Duplicate instance"
          onClick={async () => {
            try {
              await api.instances.duplicate(instance.id)
              toast('Instance duplicated', 'success')
              await refreshInstances()
            } catch (error) {
              toast((error as Error).message, 'error')
            }
          }}
        >
          <Copy size={15} />
        </button>
        <button
          className="icon-btn danger"
          title="Delete instance"
          onClick={async () => {
            const deleteFiles = window.confirm(
              `Delete "${instance.name}"?\n\nChoose OK to also delete the instance folder on disk, or Cancel to keep the files.`
            )
            try {
              await api.instances.remove(instance.id, deleteFiles)
              toast('Instance removed', 'success')
              await refreshInstances()
            } catch (error) {
              toast((error as Error).message, 'error')
            }
          }}
        >
          <Trash2 size={15} />
        </button>
      </div>

      <div className="instance-foot">
        <span>Last played {relativeTime(instance.lastPlayed)}</span>
        <span>{playtime(instance.playTimeMs)}</span>
      </div>
    </div>
  )
}
