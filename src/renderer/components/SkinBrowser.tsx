import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Download, Search } from 'lucide-react'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import { EmptyState, Segmented, SkeletonCards, Spinner } from '@/components/ui'
import { formatNumber } from '@/lib/format'
import type { SkinBrowseHit, SkinEntry } from '@shared/types'

const models = [
  { id: '', label: 'All' },
  { id: 'classic', label: 'Classic' },
  { id: 'slim', label: 'Slim' }
] as const

export default function SkinBrowser({
  skins,
  onInstalled
}: {
  skins: SkinEntry[]
  onInstalled: (entry: SkinEntry) => void
}): JSX.Element {
  const toast = useApp((s) => s.toast)
  const [query, setQuery] = useState('')
  const [model, setModel] = useState<'' | 'classic' | 'slim'>('')
  const [sort, setSort] = useState<'downloads' | 'new'>('downloads')
  const [hits, setHits] = useState<SkinBrowseHit[]>([])
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [installing, setInstalling] = useState('')
  const requestId = useRef(0)

  const load = useCallback(
    async (pageNumber: number, replace: boolean): Promise<void> => {
      const id = ++requestId.current
      setLoading(true)
      setError('')
      try {
        const result = await api.skins.browse({
          query,
          page: pageNumber,
          model: model || undefined,
          sort
        })
        if (id !== requestId.current) return
        setHits((current) => (replace ? result.hits : [...current, ...result.hits]))
        setPage(result.page)
        setPages(result.pages)
        setTotal(result.total)
      } catch (err) {
        if (id !== requestId.current) return
        setError((err as Error).message)
        toast((err as Error).message, 'error')
      } finally {
        if (id === requestId.current) setLoading(false)
      }
    },
    [query, model, sort, toast]
  )

  useEffect(() => {
    const timer = window.setTimeout(() => void load(1, true), 350)
    return () => window.clearTimeout(timer)
  }, [load])

  const install = async (hit: SkinBrowseHit): Promise<void> => {
    setInstalling(hit.id)
    try {
      const entry = await api.skins.installBrowsed({ id: hit.id, name: hit.name, model: hit.model })
      onInstalled(entry)
      toast(`${entry.name} added to your library`, 'success')
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setInstalling('')
    }
  }

  const installedIds = new Set(skins.map((skin) => skin.sourceId).filter(Boolean) as string[])

  return (
    <div className="col gap-16">
      <div className="browse-toolbar">
        <div className="search">
          <Search size={15} />
          <input
            className="input"
            value={query}
            placeholder="Search 27,000+ skins — knight, dragon, anime, hoodie…"
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <Segmented options={models.map((entry) => ({ ...entry }))} value={model} onChange={(id) => setModel(id as '' | 'classic' | 'slim')} />
        <select
          className="select"
          style={{ width: 170 }}
          value={sort}
          onChange={(event) => setSort(event.target.value as 'downloads' | 'new')}
        >
          <option value="downloads">Most downloaded</option>
          <option value="new">Newest first</option>
        </select>
      </div>

      <div className="row between gap-8">
        <span className="muted small">
          {loading && !hits.length ? 'Searching the catalogue…' : `${formatNumber(total)} skins · page ${page} of ${pages}`}
        </span>
        {loading && hits.length > 0 && <Spinner size={14} />}
      </div>

      {loading && !hits.length ? (
        <SkeletonCards count={10} className="skin-grid skin-grid-lg" />
      ) : error && !hits.length ? (
        <EmptyState
          icon={<Search size={20} />}
          title="Could not reach the skin catalogue"
          text={error}
          action={
            <button className="btn mt-8" onClick={() => void load(1, true)}>
              Try again
            </button>
          }
        />
      ) : !hits.length && !loading ? (
        <EmptyState
          icon={<Search size={20} />}
          title="No skins match that search"
          text="Try fewer words, or switch the model filter to All."
        />
      ) : (
        <>
          <div className="skin-grid skin-grid-lg">
            {hits.map((hit) => {
              const installedId = installedIds.has(hit.id)
              const busy = installing === hit.id
              return (
                <div key={hit.id} className="card skin-card">
                  <div className="skin-thumb">
                    <img src={hit.previewUrl} alt={hit.name} loading="lazy" />
                  </div>
                  <div className="small strong truncate" style={{ maxWidth: '100%' }} title={hit.name}>
                    {hit.name}
                  </div>
                  <div className="row gap-4 wrap center">
                    <span className="badge">{hit.model === 'slim' ? 'Slim' : 'Classic'}</span>
                    {hit.author && (
                      <span className="muted tiny truncate" style={{ maxWidth: 110 }}>
                        {hit.author}
                      </span>
                    )}
                  </div>
                  <button
                    className={`btn btn-sm btn-block ${installedId ? '' : 'btn-primary'}`}
                    disabled={busy || installedId}
                    onClick={() => void install(hit)}
                  >
                    {busy ? <Spinner size={12} /> : installedId ? <Check size={12} /> : <Download size={12} />}
                    {installedId ? 'In library' : busy ? 'Installing…' : 'Install'}
                  </button>
                </div>
              )
            })}
          </div>

          {page < pages && (
            <button className="btn" disabled={loading} onClick={() => void load(page + 1, false)}>
              {loading ? <Spinner size={13} /> : null} Load more skins
            </button>
          )}
        </>
      )}

      <p className="muted tiny">
        Catalogue provided by Mosaicary. Installing downloads the 64×64 PNG into your local library, so it works offline
        afterwards.
      </p>
    </div>
  )
}
