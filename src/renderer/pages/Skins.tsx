import { useCallback, useEffect, useRef, useState } from 'react'
import { Image as ImageIcon, Shirt, Trash2, Upload, UserCheck } from 'lucide-react'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import SkinPreview from '@/components/SkinPreview'
import SkinBrowser from '@/components/SkinBrowser'
import { EmptyState, Field, SectionHeader, Segmented, Spinner } from '@/components/ui'
import { formatDate } from '@/lib/format'
import type { SkinEntry } from '@shared/types'

export default function Skins(): JSX.Element {
  const accounts = useApp((s) => s.accounts)
  const instances = useApp((s) => s.instances)
  const activeInstanceId = useApp((s) => s.activeInstanceId)
  const setActiveInstance = useApp((s) => s.setActiveInstance)
  const toast = useApp((s) => s.toast)
  const [skins, setSkins] = useState<SkinEntry[]>([])
  const [view, setView] = useState<'library' | 'browse'>('library')
  const [selected, setSelected] = useState<string>('')
  const [model, setModel] = useState<'classic' | 'slim'>('classic')
  const [busy, setBusy] = useState('')
  const fileInput = useRef<HTMLInputElement | null>(null)

  const activeAccount = accounts.find((a) => a.active)
  const activeInstance = instances.find((i) => i.id === activeInstanceId)
  const current = skins.find((s) => s.id === selected)

  const load = useCallback(async () => {
    try {
      const list = await api.skins.list()
      setSkins(list)
      if (list[0] && !selected) setSelected(list[0].id)
    } catch (error) {
      toast((error as Error).message, 'error')
    }
  }, [selected, toast])

  useEffect(() => {
    void load()
  }, [load])

  const handleFile = async (file: File): Promise<void> => {
    const reader = new FileReader()
    reader.onload = async () => {
      try {
        const entry = await api.skins.importData(String(reader.result), file.name.replace(/\.png$/i, ''), model)
        await load()
        setSelected(entry.id)
        toast('Skin added to your library', 'success')
      } catch (error) {
        toast((error as Error).message, 'error')
      }
    }
    reader.readAsDataURL(file)
  }

  return (
    <div className="page">
      <SectionHeader
        title="Skins"
        subtitle="Keep a library of skins, preview the front view and apply a skin to your account or an instance."
        actions={
          <>
            <button className="btn" onClick={() => fileInput.current?.click()}>
              <Upload size={14} /> Upload PNG
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="image/png"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void handleFile(file)
              }}
            />
          </>
        }
      />

      <div className="row between gap-12 mb-16 wrap">
        <Segmented
          options={[
            { id: 'library', label: 'Your library' },
            { id: 'browse', label: 'Browse skins' }
          ]}
          value={view}
          onChange={(id) => setView(id as 'library' | 'browse')}
        />
        <span className="muted small">
          {view === 'library' ? `${skins.length} saved` : 'Public catalogue · one-click install'}
        </span>
      </div>

      {view === 'browse' ? (
        <SkinBrowser
          skins={skins}
          onInstalled={(entry) => {
            setSkins((current) => [...current.filter((skin) => skin.id !== entry.id), entry])
            setSelected(entry.id)
          }}
        />
      ) : (
        <>
      <div className="card card-pad skin-showcase">
        <div className="skin-stage wrap">
          <div className="skin-preview-wrap">
            <SkinPreview src={current?.dataUrl} model={current?.model ?? model} />
            <span className="skin-view-label">Front view</span>
          </div>
          <div className="col gap-12 grow" style={{ minWidth: 260 }}>
            <div>
              <div className="panel-title">Selected skin</div>
              <h2>{current?.name ?? 'Nothing selected'}</h2>
              <p className="muted small mt-4">
                {current
                  ? `${current.model === 'slim' ? 'Slim (Alex)' : 'Classic (Steve)'} · added ${formatDate(current.createdAt)}`
                  : 'Upload a 64×64 PNG to preview it here.'}
              </p>
            </div>

            <div className="row gap-8 wrap">
              <button
                className="btn btn-primary"
                disabled={!current || busy === 'account'}
                onClick={async () => {
                  if (!current) return
                  setBusy('account')
                  try {
                    await api.skins.applyAccount(current.id)
                    toast('Skin uploaded to your Microsoft account', 'success')
                  } catch (error) {
                    toast((error as Error).message, 'error')
                  } finally {
                    setBusy('')
                  }
                }}
              >
                {busy === 'account' ? <Spinner size={14} /> : <UserCheck size={14} />} Apply to account
              </button>
              <button
                className="btn"
                disabled={!current || !activeInstance}
                onClick={async () => {
                  if (!current || !activeInstance) return
                  setBusy('local')
                  try {
                    await api.skins.applyLocal(activeInstance.id, current.id)
                    toast('Local skin pack installed into the instance', 'success')
                  } catch (error) {
                    toast((error as Error).message, 'error')
                  } finally {
                    setBusy('')
                  }
                }}
              >
                {busy === 'local' ? <Spinner size={14} /> : <Shirt size={14} />} Apply locally
              </button>
              <button
                className="btn btn-danger"
                disabled={!current}
                onClick={async () => {
                  if (!current) return
                  try {
                    setSkins(await api.skins.remove(current.id))
                    setSelected('')
                  } catch (error) {
                    toast((error as Error).message, 'error')
                  }
                }}
              >
                <Trash2 size={14} /> Delete
              </button>
            </div>

            <div className="col gap-8">
              <Field label="Apply local skin to instance">
                <select
                  className="select"
                  value={activeInstanceId ?? ''}
                  onChange={(event) => setActiveInstance(event.target.value)}
                >
                  {instances.length === 0 && <option value="">No instances</option>}
                  {instances.map((instance) => (
                    <option key={instance.id} value={instance.id}>
                      {instance.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="New uploads default to">
                <Segmented
                  options={[
                    { id: 'classic', label: 'Classic' },
                    { id: 'slim', label: 'Slim' }
                  ]}
                  value={model}
                  onChange={(id) => setModel(id as 'classic' | 'slim')}
                />
              </Field>
            </div>

            {activeAccount?.skinUrl && (
              <div className="row gap-12 card" style={{ padding: 10 }}>
                <div className="skin-thumb" style={{ width: 46, height: 46 }}>
                  <img src={activeAccount.skinUrl} alt="" />
                </div>
                <div className="min-w-0">
                  <div className="small strong">Current account skin</div>
                  <div className="muted tiny">
                    {activeAccount.name} · {activeAccount.type === 'microsoft' ? 'Microsoft' : 'Offline'}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="row between mt-24 mb-12">
        <h2>Your library</h2>
        <span className="muted small">{skins.length} {skins.length === 1 ? 'skin' : 'skins'}</span>
      </div>

      {skins.length === 0 ? (
        <EmptyState
          icon={<ImageIcon size={22} />}
          title="No skins saved yet"
          text="Upload a Minecraft skin PNG (64×64 or 64×32). Everything stays on your computer."
          action={
            <button className="btn btn-primary mt-8" onClick={() => fileInput.current?.click()}>
              <Upload size={14} /> Upload a skin
            </button>
          }
        />
      ) : (
        <div className="skin-grid">
          {skins.map((skin) => (
            <button
              key={skin.id}
              className={`card card-hover skin-card ${selected === skin.id ? 'active' : ''}`}
              aria-pressed={selected === skin.id}
              onClick={() => setSelected(skin.id)}
            >
              <div className="skin-thumb">
                <img src={skin.dataUrl} alt={skin.name} />
              </div>
              <div className="small strong truncate" style={{ maxWidth: '100%' }}>
                {skin.name}
              </div>
              <span className="badge">{skin.model === 'slim' ? 'Slim' : 'Classic'}</span>
            </button>
          ))}
        </div>
      )}

      <div className="card card-pad mt-24">
        <div className="panel-title">How local skins work</div>
        <p className="muted small">
          Minecraft servers decide skins from Mojang's profile data, so offline accounts cannot upload one. Moralta writes
          your skin into <span className="mono">CustomSkinLoader/LocalSkin</span> for CustomSkinLoader users and installs a
          small resource pack that replaces the default player texture, which shows your skin in singleplayer.
        </p>
      </div>
        </>
      )}
    </div>
  )
}
