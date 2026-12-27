import { useCallback, useEffect, useState } from 'react'
import { Boxes, Download, Flame, Package2, Search, Sparkles, Star, Upload } from 'lucide-react'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import { EmptyState, Field, Modal, SectionHeader, Segmented, SkeletonCards, Spinner } from '@/components/ui'
import { formatNumber, formatDate } from '@/lib/format'
import type { InstalledModpack, ModpackManifestEntry, SearchParams } from '@shared/types'

const categories = [
  { id: '', label: 'All' },
  { id: 'adventure', label: 'Survival' },
  { id: 'combat', label: 'PvP' },
  { id: 'quests', label: 'RPG' },
  { id: 'technology', label: 'Technology' },
  { id: 'magic', label: 'Magic' },
  { id: 'hardcore', label: 'Hardcore' }
]

export default function Modpacks(): JSX.Element {
  const instances = useApp((s) => s.instances)
  const toast = useApp((s) => s.toast)
  const navigate = useApp((s) => s.navigate)
  const refreshInstances = useApp((s) => s.refreshInstances)
  const [mode, setMode] = useState<'featured' | 'trending' | 'newest'>('featured')
  const [category, setCategory] = useState('')
  const [query, setQuery] = useState('')
  const [packs, setPacks] = useState<ModpackManifestEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [installing, setInstalling] = useState('')
  const [installed, setInstalled] = useState<InstalledModpack[]>([])
  const [exportOpen, setExportOpen] = useState(false)
  const [exportInstance, setExportInstance] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params: SearchParams = {
        query,
        projectType: 'modpack',
        category: category || undefined,
        sort: mode === 'featured' ? 'follows' : mode === 'newest' ? 'newest' : 'downloads',
        limit: 24
      }
      const result = await api.modpacks.search(params)
      setPacks(result.hits)
    } catch (caught) {
      setError((caught as Error).message)
      setPacks([])
    } finally {
      setLoading(false)
    }
  }, [query, category, mode])

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 300)
    return () => window.clearTimeout(timer)
  }, [load])

  useEffect(() => {
    api.modpacks.installed().then(setInstalled).catch(() => undefined)
  }, [])

  const install = async (pack: ModpackManifestEntry): Promise<void> => {
    setInstalling(pack.projectId ?? pack.name)
    try {
      const instance = await api.modpacks.install(pack.projectId ?? '')
      toast(`${instance.name} installed — ${pack.name}`, 'success')
      await refreshInstances()
      setInstalled(await api.modpacks.installed())
      navigate('instance', instance.id)
    } catch (error) {
      toast((error as Error).message, 'error')
    } finally {
      setInstalling('')
    }
  }

  return (
    <div className="page">
      <SectionHeader
        title="Modpacks"
        subtitle="Community packs curated by downloads and trends, installed in one click with the right loader and mods."
        actions={
          <>
            <button
              className="btn"
              onClick={async () => {
                try {
                  const file = await api.app.chooseFile([{ name: 'Modpack', extensions: ['mrpack', 'zip'] }])
                  if (!file) return
                  const instance = await api.modpacks.import(file)
                  toast(`${instance.name} imported`, 'success')
                  await refreshInstances()
                  navigate('instance', instance.id)
                } catch (error) {
                  toast((error as Error).message, 'error')
                }
              }}
            >
              <Upload size={14} /> Import pack
            </button>
            <button className="btn btn-primary" onClick={() => setExportOpen(true)} disabled={instances.length === 0}>
              <Download size={14} /> Export a pack
            </button>
          </>
        }
      />

      <div className="browse-toolbar">
        <Segmented
          options={[
            { id: 'featured', label: 'Featured' },
            { id: 'trending', label: 'Trending' },
            { id: 'newest', label: 'Newest' }
          ]}
          value={mode}
          onChange={(id) => setMode(id as typeof mode)}
        />
        <div className="search grow">
          <Search size={15} />
          <input
            className="input"
            placeholder="Search modpacks…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>

      <div className="categories">
        {categories.map((entry) => (
          <button
            key={entry.id}
            className={`chip ${category === entry.id ? 'active' : ''}`}
            onClick={() => setCategory(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {error ? (
        <EmptyState icon={<Package2 size={22} />} title="Could not load modpacks" text={error} />
      ) : loading && packs.length === 0 ? (
        <div className="col gap-12">
          <div className="row gap-8 muted small">
            <Spinner size={15} /> Loading modpacks…
          </div>
          <SkeletonCards count={6} className="pack-grid" />
        </div>
      ) : packs.length === 0 ? (
        <EmptyState icon={<Package2 size={22} />} title="No modpacks found" text="Try a different category or search term." />
      ) : (
        <>
        {loading && <div className="busy-line" role="status" aria-label="Updating modpacks" />}
        <div className={`pack-grid${loading ? ' is-refreshing' : ''}`}>
          {packs.filter((pack) => pack.projectId).map((pack) => (
            <div key={pack.projectId} className="card card-hover pack-card">
              <div className="pack-card-head">
                <div className="pack-icon">
                  {pack.iconUrl ? <img src={pack.iconUrl} alt="" loading="lazy" /> : <Package2 size={20} />}
                </div>
                <div className="min-w-0 grow">
                  <div className="row between gap-8">
                    <span className="strong truncate">{pack.name}</span>
                    <span className="badge accent">{pack.mcVersion || 'Any'}</span>
                  </div>
                  <div className="row gap-8 muted tiny mt-4">
                    <Star size={11} /> {formatNumber(pack.downloads)} downloads
                    <span>·</span>
                    <span>{pack.loader}</span>
                  </div>
                </div>
              </div>
              <div className="col gap-12 pack-card-body">
                <p className="browse-desc">{pack.description}</p>
                <div className="row gap-4 wrap">
                  {pack.categories.slice(0, 3).map((cat) => (
                    <span key={cat} className="badge">
                      {cat}
                    </span>
                  ))}
                </div>
                <button
                  className="btn btn-primary btn-sm btn-block"
                  disabled={Boolean(installing)}
                  onClick={() => void install(pack)}
                >
                  {installing === (pack.projectId ?? pack.name) ? <Spinner size={13} /> : <Download size={13} />}
                  Install
                </button>
              </div>
            </div>
          ))}
        </div>
        </>
      )}

      <div className="row gap-8 mt-24 mb-12">
        <Boxes size={16} className="muted" />
        <h2>Installed packs</h2>
      </div>
      {installed.length === 0 ? (
        <EmptyState
          icon={<Package2 size={20} />}
          title="No installed packs yet"
          text="Install a pack from above, or import a .mrpack archive. It will appear here with its version and loader."
        />
      ) : (
        <div className="card list">
          {installed.map((pack) => (
            <div key={`${pack.instanceId}-${pack.name}`} className="list-row">
              <div className="browse-icon" style={{ width: 36, height: 36 }}>
                {pack.iconUrl ? <img src={pack.iconUrl} alt="" style={{ width: '100%' }} /> : <Package2 size={15} />}
              </div>
              <div className="grow min-w-0">
                <div className="small strong truncate">{pack.name}</div>
                <div className="muted tiny">
                  {pack.mcVersion} · {pack.loader} · {pack.mods} files · installed {formatDate(pack.installedAt)}
                </div>
              </div>
              <span className="badge">{pack.source}</span>
              <button className="btn btn-sm" onClick={() => navigate('instance', pack.instanceId)}>
                Open instance
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="card card-pad mt-24 row between wrap gap-12 export-note">
        <div className="row gap-12 min-w-0 grow">
          <Flame size={18} className="export-note-icon" />
          <div className="min-w-0">
            <div className="strong">Make your own pack</div>
            <p className="muted small">
              Export any instance with its mods, configs and resource packs. Import the archive again whenever you like.
            </p>
          </div>
        </div>
        <span className="badge"><Sparkles size={11} /> Shareable archive</span>
      </div>

      <Modal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="Export a modpack"
        subtitle="Packages the instance's mods with its loader and version."
        footer={
          <>
            <button className="btn" onClick={() => setExportOpen(false)}>
              Cancel
            </button>
            <button
              className="btn btn-primary"
              disabled={!exportInstance}
              onClick={async () => {
                try {
                  const file = await api.modpacks.export(exportInstance)
                  toast(`Saved to ${file}`, 'success')
                  setExportOpen(false)
                } catch (error) {
                  toast((error as Error).message, 'error')
                }
              }}
            >
              <Download size={14} /> Export
            </button>
          </>
        }
      >
        <Field label="Instance to export">
          <select className="select" value={exportInstance} onChange={(event) => setExportInstance(event.target.value)}>
            <option value="">Choose an instance…</option>
            {instances.map((instance) => (
              <option key={instance.id} value={instance.id}>
                {instance.name} · {instance.mcVersion} · {instance.loader}
              </option>
            ))}
          </select>
        </Field>
      </Modal>
    </div>
  )
}
