import { useEffect, useMemo, useState } from 'react'
import { Boxes, FolderOpen, Plus, RefreshCw } from 'lucide-react'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import InstanceCard from '@/components/InstanceCard'
import { EmptyState, Field, Modal, SectionHeader, Segmented, Spinner } from '@/components/ui'
import { loaderLabel } from '@/lib/format'
import type { LoaderKind, McVersion } from '@shared/types'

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

      {instances.length ? (
        <div className="instance-grid">
          {instances.map((instance) => (
            <InstanceCard key={instance.id} instance={instance} onOpen={(i) => navigate('instance', i.id)} />
          ))}
        </div>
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
            <button className="btn btn-primary" disabled={creating || loaderLoading} onClick={() => void create()}>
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
                    const folder = await api.app.chooseFolder()
                    if (folder) setForm({ ...form, path: folder })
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
