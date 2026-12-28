import { useEffect, useMemo, useState } from 'react'
import { Boxes, FolderOpen, Plus, RefreshCw, Search, Star } from 'lucide-react'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import InstanceTile from '@/components/InstanceTile'
import { EmptyState, Field, Modal, SectionHeader, Segmented, Spinner } from '@/components/ui'
import { loaderLabel } from '@/lib/format'
import type { Instance, LoaderKind, McVersion } from '@shared/types'

type SortKey = 'recent' | 'name' | 'playtime' | 'created'

const LOADERS: { id: LoaderKind; label: string }[] = [
  { id: 'vanilla', label: 'Vanilla' },
  { id: 'fabric', label: 'Fabric' },
  { id: 'forge', label: 'Forge' },
  { id: 'neoforge', label: 'NeoForge' },
  { id: 'quilt', label: 'Quilt' },
  { id: 'optifine', label: 'OptiFine' }
]

export default function Instances(): JSX.Element {
  const instances = useApp((s) => s.instances)
  const refreshInstances = useApp((s) => s.refreshInstances)
  const navigate = useApp((s) => s.navigate)
  const toast = useApp((s) => s.toast)
  const setActiveInstance = useApp((s) => s.setActiveInstance)

  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [versions, setVersions] = useState<McVersion[]>([])
  const [loaders, setLoaders] = useState<{ version: string; label: string; stable: boolean }[]>([])
  const [loaderLoading, setLoaderLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('recent')
  const [loaderFilter, setLoaderFilter] = useState<'all' | LoaderKind>('all')
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [form, setForm] = useState({
    name: '',
    mcVersion: '',
    loader: 'fabric' as LoaderKind,
    loaderVersion: '',
    path: '',
    maxRam: 4096
  })

  useEffect(() => {
    if (!open || versions.length) return
    void api.versions
      .list()
      .then((list) => {
        setVersions(list)
        setForm((current) => ({ ...current, mcVersion: current.mcVersion || list[0]?.id || '' }))
      })
      .catch((error: Error) => toast(error.message, 'error'))
  }, [open, versions.length, toast])

  useEffect(() => {
    if (!open || !form.mcVersion || form.loader === 'vanilla' || form.loader === 'optifine') {
      setLoaders([])
      return
    }
    let cancelled = false
    setLoaderLoading(true)
    setLoaders([])
    api.versions
      .loaders(form.loader, form.mcVersion)
      .then((list) => {
        if (cancelled) return
        setLoaders(list)
        setForm((current) => ({ ...current, loaderVersion: list.find((l) => l.stable)?.version ?? list[0]?.version ?? '' }))
      })
      .catch((error: Error) => {
        if (!cancelled) toast(`${loaderLabel(form.loader)}: ${error.message}`, 'error')
      })
      .finally(() => {
        if (!cancelled) setLoaderLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, form.loader, form.mcVersion, toast])

  const filteredVersions = useMemo(() => versions, [versions])

  // The loader picks its own build when it has one, so only ask for a build
  // version on the loaders that really take one.
  const needsLoaderVersion =
    form.loader !== 'vanilla' && form.loader !== 'optifine'
  const canCreate =
    form.name.trim().length > 0 &&
    form.mcVersion.length > 0 &&
    (!needsLoaderVersion || form.loaderVersion.length > 0) &&
    !creating &&
    !loaderLoading

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const matches = instances.filter((instance) => {
      if (needle && !`${instance.name} ${instance.mcVersion} ${instance.loader}`.toLowerCase().includes(needle)) return false
      if (loaderFilter !== 'all' && instance.loader !== loaderFilter) return false
      if (favoritesOnly && !instance.favorite) return false
      return true
    })
    const compare: Record<SortKey, (a: Instance, b: Instance) => number> = {
      recent: (a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0),
      name: (a, b) => a.name.localeCompare(b.name),
      playtime: (a, b) => b.playTimeMs - a.playTimeMs,
      created: (a, b) => b.createdAt - a.createdAt
    }
    // Favourites stay on top whatever the sort: they are the pin, not a filter.
    return [...matches].sort(
      (a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)) || compare[sort](a, b)
    )
  }, [instances, query, loaderFilter, favoritesOnly, sort])

  const create = async (): Promise<void> => {
    if (!form.name.trim()) {
      toast('Give the instance a name.', 'error')
      return
    }
    setCreating(true)
    try {
      const instance = await api.instances.create({
        name: form.name.trim(),
        mcVersion: form.mcVersion,
        loader: form.loader,
        loaderVersion: form.loaderVersion || undefined,
        path: form.path || undefined,
        maxRam: form.maxRam,
        minRam: 1024
      })
      await refreshInstances()
      setActiveInstance(instance.id)
      setOpen(false)
      setForm({ name: '', mcVersion: versions[0]?.id ?? '', loader: 'fabric', loaderVersion: '', path: '', maxRam: 4096 })
      toast(`${instance.name} created. Installing game files…`, 'success')
      navigate('instance', instance.id)
      api.instances.install(instance.id).catch((error: Error) => toast(error.message, 'error'))
    } catch (error) {
      toast((error as Error).message, 'error')
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="page">
      <SectionHeader
        title="Instances"
        subtitle="Separate game installs, each with its own loader, mods, worlds and settings."
        actions={
          <>
            <button className="btn" onClick={() => void refreshInstances()}>
              <RefreshCw size={14} /> Refresh
            </button>
            <button className="btn btn-primary" onClick={() => setOpen(true)}>
              <Plus size={15} /> New instance
            </button>
          </>
        }
      />

      {instances.length > 0 && (
        <div className="library-bar">
          <div className="library-search">
            <Search size={14} aria-hidden />
            <input
              className="input"
              placeholder="Search instances"
              aria-label="Search instances"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <select
            className="select"
            aria-label="Filter by mod loader"
            value={loaderFilter}
            onChange={(event) => setLoaderFilter(event.target.value as 'all' | LoaderKind)}
          >
            <option value="all">All loaders</option>
            {LOADERS.map((loader) => (
              <option key={loader.id} value={loader.id}>
                {loader.label}
              </option>
            ))}
          </select>
          <select
            className="select"
            aria-label="Sort instances"
            value={sort}
            onChange={(event) => setSort(event.target.value as 'recent' | 'name' | 'playtime' | 'created')}
          >
            <option value="recent">Recently played</option>
            <option value="name">Name A–Z</option>
            <option value="playtime">Most played</option>
            <option value="created">Newest first</option>
          </select>
          <button
            className={`btn btn-sm${favoritesOnly ? ' btn-soft' : ''}`}
            aria-pressed={favoritesOnly}
            onClick={() => setFavoritesOnly((current) => !current)}
          >
            <Star size={13} fill={favoritesOnly ? 'currentColor' : 'none'} /> Favourites
          </button>
          <span className="muted tiny library-count" role="status" aria-live="polite">
            {visible.length} of {instances.length}
          </span>
        </div>
      )}

      {instances.length ? (
        visible.length ? (
          <div className="instance-grid">
            {visible.map((instance) => (
              <InstanceTile key={instance.id} instance={instance} onOpen={(i) => navigate('instance', i.id)} />
            ))}
          </div>
        ) : (
          <div className="empty">
            <Search size={22} />
            <h3>No instances match</h3>
            <p className="muted">
              {favoritesOnly ? 'Nothing here is a favourite yet.' : 'Try a different search term or loader.'}
            </p>
            <button
              className="btn mt-8"
              onClick={() => {
                setQuery('')
                setLoaderFilter('all')
                setFavoritesOnly(false)
              }}
            >
              Clear filters
            </button>
          </div>
        )
      ) : (
        <EmptyState
          icon={<Boxes size={22} />}
          title="No instances yet"
          text="Pick a Minecraft version and a mod loader — Moralta downloads everything for you."
          action={
            <button className="btn btn-primary mt-8" onClick={() => setOpen(true)}>
              <Plus size={15} /> Create instance
            </button>
          }
        />
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Create a new instance"
        subtitle="Choose a version and a mod loader. Loader files install automatically."
        wide
        footer={
          <>
            <button className="btn" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="btn btn-primary" disabled={!canCreate} onClick={() => void create()}>
              {creating ? <Spinner size={15} /> : <Plus size={15} />} Create instance
            </button>
          </>
        }
      >
        <div className="col gap-16">
          <Field label="Instance name">
            <input
              className="input"
              placeholder="My survival world"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </Field>

          <div className="row gap-12" style={{ alignItems: 'flex-start' }}>
            <Field label="Minecraft version" hint="Releases only — enable snapshots in Settings">
              <select
                className="select"
                value={form.mcVersion}
                onChange={(event) => setForm({ ...form, mcVersion: event.target.value })}
              >
                {filteredVersions.map((version) => (
                  <option key={version.id} value={version.id}>
                    {version.id} · {version.type}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Custom folder" hint="Leave empty for the launcher data folder">
              <div className="row gap-8">
                <input
                  className="input"
                  placeholder="Default location"
                  value={form.path}
                  onChange={(event) => setForm({ ...form, path: event.target.value })}
                />
                <button
                  className="icon-btn"
                  title="Choose folder"
                  onClick={async () => {
                    try {
                      const folder = await api.app.chooseFolder()
                      if (folder) setForm({ ...form, path: folder })
                    } catch (error) {
                      toast((error as Error).message, 'error')
                    }
                  }}
                >
                  <FolderOpen size={15} />
                </button>
              </div>
            </Field>
          </div>

          <div>
            <div className="field-label mb-8">Mod loader</div>
            <Segmented
              options={LOADERS}
              value={form.loader}
              onChange={(loader) => setForm({ ...form, loader, loaderVersion: '' })}
            />
          </div>

          {form.loader !== 'vanilla' && form.loader !== 'optifine' && (
            <Field label={`${loaderLabel(form.loader)} version`} hint="Recommended stable build is preselected">
              {loaderLoading ? (
                <div className="row gap-8 muted small">
                  <Spinner size={14} /> Fetching available builds…
                </div>
              ) : (
                <select
                  className="select"
                  value={form.loaderVersion}
                  onChange={(event) => setForm({ ...form, loaderVersion: event.target.value })}
                >
                  {loaders.length === 0 && <option value="">No builds found</option>}
                  {loaders.map((entry) => (
                    <option key={entry.version} value={entry.version}>
                      {entry.label}
                      {entry.stable ? ' (stable)' : ''}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}

          {form.loader === 'optifine' && (
            <p className="muted small">
              OptiFine ships its own installer. After creating the instance, place the OptiFine jar for this version in
              your launcher data folder under <span className="mono">meta/optifine</span> and press install again.
            </p>
          )}

          <Field label={`Maximum memory — ${form.maxRam} MB`} hint="More RAM helps large modpacks; 4 GB is plenty for vanilla and light modding.">
            <input
              type="range"
              min={1024}
              max={16384}
              step={512}
              value={form.maxRam}
              style={{ ['--fill' as string]: `${((form.maxRam - 1024) / (16384 - 1024)) * 100}%` }}
              onChange={(event) => setForm({ ...form, maxRam: Number(event.target.value) })}
            />
          </Field>
        </div>
      </Modal>
    </div>
  )
}
