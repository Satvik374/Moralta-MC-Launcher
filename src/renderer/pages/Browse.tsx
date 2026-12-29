import { useCallback, useEffect, useRef, useState } from 'react'
import { Boxes, Compass, Download, ExternalLink, Maximize2, Search, SlidersHorizontal } from 'lucide-react'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import { Modal, SectionHeader, Segmented, SkeletonCards, Spinner } from '@/components/ui'
import { VersionPicker } from '@/components/VersionPicker'
import { Lightbox } from '@/components/Lightbox'
import { formatNumber, loaderLabel, stripMarkdown } from '@/lib/format'
import type { ModVersion, ProjectDetail, SearchHit, SearchParams } from '@shared/types'

const tabs = [
  { id: 'mod', label: 'Mods' },
  { id: 'modpack', label: 'Modpacks' },
  { id: 'shader', label: 'Shaders' },
  { id: 'resourcepack', label: 'Resource packs' }
] as const

type Tab = (typeof tabs)[number]['id']

export default function Browse(): JSX.Element {
  const instances = useApp((s) => s.instances)
  const activeInstanceId = useApp((s) => s.activeInstanceId)
  const setActiveInstance = useApp((s) => s.setActiveInstance)
  const toast = useApp((s) => s.toast)
  const refreshInstances = useApp((s) => s.refreshInstances)
  const navigate = useApp((s) => s.navigate)
  const settings = useApp((s) => s.settings)

  const instance = instances.find((i) => i.id === activeInstanceId)
  const [tab, setTab] = useState<Tab>('mod')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SearchParams['sort']>('relevance')
  const [gameVersion, setGameVersion] = useState(instance?.mcVersion ?? '')
  const [loader, setLoader] = useState<string>(instance?.loader ?? 'fabric')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [detail, setDetail] = useState<ProjectDetail | null>(null)
  const [versions, setVersions] = useState<ModVersion[]>([])
  const [selectedVersion, setSelectedVersion] = useState('')
  const [installing, setInstalling] = useState(false)
  const [shot, setShot] = useState<number | null>(null)
  const lastWarning = useRef('')

  useEffect(() => {
    if (instance) {
      setGameVersion(instance.mcVersion)
      setLoader(instance.loader)
    }
  }, [instance?.id])

  const search = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params: SearchParams = {
        query,
        projectType: tab,
        sort,
        offset,
        limit: 20,
        // Shaders/resource packs aren't tied to a specific Minecraft version.
        gameVersion: tab === 'mod' || tab === 'modpack' ? gameVersion || undefined : undefined,
        loader: tab === 'mod' || tab === 'modpack' ? loader : undefined
      }
      if (tab === 'modpack') {
        const result = await api.modpacks.search(params)
        setHits(
          result.hits.map((hit) => ({
            id: hit.projectId ?? '',
            slug: hit.name,
            title: hit.name,
            description: hit.description,
            author: hit.author,
            iconUrl: hit.iconUrl,
            downloads: hit.downloads,
            follows: 0,
            categories: hit.categories,
            versions: hit.mcVersion ? [hit.mcVersion] : [],
            loaders: hit.loader ? [hit.loader] : [],
            projectType: 'modpack'
          }))
        )
        setTotal(result.total)
      } else {
        const result = await api.mods.search(params)
        if (result.warning && lastWarning.current !== result.warning) {
          lastWarning.current = result.warning
          toast(result.warning, 'info')
        }
        setHits(result.hits)
        setTotal(result.total)
      }
    } catch (caught) {
      setError((caught as Error).message)
      setHits([])
    } finally {
      setLoading(false)
    }
  }, [query, tab, sort, offset, gameVersion, loader])

  useEffect(() => {
    const timer = window.setTimeout(() => void search(), 320)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    setOffset(0)
  }, [tab, query, sort, gameVersion, loader])

  const openDetail = async (hit: SearchHit): Promise<void> => {
    try {
      setDetail({ ...hit, versions: [] })
      setVersions([])
      const project = await api.mods.project(hit.id)
      setDetail(project)
      // Key off the project itself: a shader opened from the Mods tab still has builds.
      const projectType = project.projectType ?? hit.projectType
      if (projectType !== 'modpack') {
        const list = await api.mods
          .versions(hit.id, gameVersion || instance?.mcVersion, loader, projectType)
          .catch(() => [])
        setVersions(list)
        setSelectedVersion(list[0]?.id ?? '')
      }
    } catch (error) {
      toast((error as Error).message, 'error')
    }
  }

  const install = async (): Promise<void> => {
    if (!detail) return
    if (tab === 'modpack') {
      setInstalling(true)
      try {
        const created = await api.modpacks.install(detail.id)
        toast(`${created.name} installed`, 'success')
        await refreshInstances()
        navigate('instance', created.id)
        setDetail(null)
      } catch (error) {
        toast((error as Error).message, 'error')
      } finally {
        setInstalling(false)
      }
      return
    }
    if (!instance) {
      toast('Select or create an instance first.', 'error')
      return
    }
    setInstalling(true)
    try {
      const result = await api.mods.install({
        instanceId: instance.id,
        source: detail.id.startsWith('cf:') ? 'curseforge' : 'modrinth',
        projectId: detail.id,
        versionId: selectedVersion || versions[0]?.id,
        projectType:
          detail.projectType === 'shader' || detail.projectType === 'resourcepack'
            ? detail.projectType
            : tab
      })
      toast(
        `Installed ${result.installed.length} file${result.installed.length === 1 ? '' : 's'} into ${instance.name}`,
        'success'
      )
      if (result.warnings.length) toast(result.warnings[0], 'info')
      setDetail(null)
    } catch (error) {
      toast((error as Error).message, 'error')
    } finally {
      setInstalling(false)
    }
  }

  const activeVersion = versions.find((version) => version.id === selectedVersion) ?? versions[0]
  const activeFile = activeVersion?.files.find((file) => file.primary) ?? activeVersion?.files[0]
  const activeSize = activeFile ? `${Math.max(0.1, activeFile.size / 1048576).toFixed(1)} MB` : null
  const activePublished = activeVersion?.datePublished
    ? new Date(activeVersion.datePublished).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      })
    : null
  const needsInstance = tab !== 'modpack' && !instance

  return (
    <div className="page">
      <SectionHeader
        title="Browse"
        subtitle="Mods, shaders and resource packs from Modrinth, plus CurseForge when you add an API key."
        actions={
          <select
            className="select"
            style={{ width: 240 }}
            value={activeInstanceId ?? ''}
            onChange={(event) => setActiveInstance(event.target.value)}
          >
            {instances.length === 0 && <option value="">No instance</option>}
            {instances.map((i) => (
              <option key={i.id} value={i.id}>
                Install into: {i.name}
              </option>
            ))}
          </select>
        }
      />

      <div className="browse-toolbar">
        <Segmented options={tabs.map((t) => ({ id: t.id, label: t.label }))} value={tab} onChange={(id) => setTab(id as Tab)} />
        <div className="search grow">
          <Search size={15} />
          <input
            className="input"
            placeholder="Search projects…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <input
          className="input"
          style={{ width: 130 }}
          placeholder="1.21.1"
          value={gameVersion}
          onChange={(event) => setGameVersion(event.target.value)}
          title="Minecraft version"
        />
        {(tab === 'mod' || tab === 'modpack') && (
          <select className="select" style={{ width: 130 }} value={loader} onChange={(event) => setLoader(event.target.value)}>
            <option value="fabric">Fabric</option>
            <option value="quilt">Quilt</option>
            <option value="forge">Forge</option>
            <option value="neoforge">NeoForge</option>
          </select>
        )}
        <select className="select" style={{ width: 150 }} value={sort} onChange={(event) => setSort(event.target.value as SearchParams['sort'])}>
          <option value="relevance">Relevance</option>
          <option value="downloads">Downloads</option>
          <option value="follows">Followers</option>
          <option value="newest">Newest</option>
          <option value="updated">Recently updated</option>
        </select>
      </div>

      {!instance && (
        <div className="card card-pad mb-16 row gap-8">
          <SlidersHorizontal size={16} className="muted" />
          <span className="small">No instance selected — packs can still be installed, but mods need one.</span>
        </div>
      )}

      {error ? (
        <div className="empty">
          <Compass size={22} />
          <h3>Could not load results</h3>
          <p className="muted">{error}</p>
        </div>
      ) : loading && hits.length === 0 ? (
        <div className="col gap-12">
          <span className="muted small">
            Searching {settings?.curseforgeEnabled && settings.curseforgeKey.trim() ? 'marketplaces' : 'Modrinth'}…
          </span>
          <SkeletonCards count={4} />
        </div>
      ) : hits.length === 0 ? (
        <div className="empty">
          <Compass size={22} />
          <h3>No results</h3>
          <p className="muted">Try another search term or remove the version filter.</p>
        </div>
      ) : (
        <>
          {loading && <div className="busy-line" role="status" aria-label="Updating results" />}
          <div className={`card-grid${loading ? ' is-refreshing' : ''}`}>
            {hits.map((hit) => (
              <div key={hit.id} className="card card-hover browse-card" onClick={() => void openDetail(hit)}>
                <div className="browse-card-head">
                  {hit.iconUrl ? (
                    <img src={hit.iconUrl} alt="" className="browse-icon" />
                  ) : (
                    <div className="browse-icon">{hit.title.charAt(0).toUpperCase()}</div>
                  )}
                  <div className="min-w-0">
                    <div className="browse-title truncate">{hit.title}</div>
                    <div className="muted tiny truncate">{hit.author ?? 'Community project'}</div>
                  </div>
                </div>
                <div className="browse-desc">{hit.description}</div>
                <div className="row gap-4 wrap">
                  {hit.categories.slice(0, 3).map((category) => (
                    <span key={category} className="badge">
                      {category}
                    </span>
                  ))}
                </div>
                <div className="browse-foot">
                  <span className="row gap-4">
                    <Download size={11} /> {formatNumber(hit.downloads)}
                  </span>
                  <span>{hit.versions[0] ?? ''}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="row between mt-20">
            <span className="muted small">
              {offset + 1}–{offset + hits.length} of {formatNumber(total)}
            </span>
            <div className="row gap-8">
              <button className="btn btn-sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 20))}>
                Previous
              </button>
              <button
                className="btn btn-sm"
                disabled={offset + 20 >= total}
                onClick={() => setOffset(offset + 20)}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}

      <Modal
        open={Boolean(detail)}
        onClose={() => {
          setDetail(null)
          setShot(null)
        }}
        title={detail?.title ?? 'Project'}
        subtitle={detail ? `${formatNumber(detail.downloads)} downloads · ${detail.license ?? 'Community licence'}` : ''}
        wide
        footer={
          <>
            {detail?.sourceUrl && (
              <button className="btn" onClick={() => void api.app.openExternal(detail.sourceUrl as string)}>
                <ExternalLink size={14} /> Source
              </button>
            )}
            <button className="btn" onClick={() => setDetail(null)}>
              Close
            </button>
            <button className="btn btn-primary" disabled={installing || needsInstance} onClick={() => void install()}>
              {installing ? <Spinner size={14} /> : <Download size={14} />}
              {tab === 'modpack' ? 'Install modpack' : `Install${instance ? ` into ${instance.name}` : ''}`}
            </button>
          </>
        }
      >
        {detail && (
          <div className="install-sheet">
            <div className="install-hero">
              {detail.iconUrl ? (
                <img src={detail.iconUrl} alt="" className="install-icon" />
              ) : (
                <div className="install-icon">{detail.title.charAt(0).toUpperCase()}</div>
              )}
              <div className="install-hero-copy">
                <p>{detail.description}</p>
                <div className="install-tags">
                  {detail.categories.slice(0, 5).map((category) => (
                    <span key={category} className="badge">
                      {category}
                    </span>
                  ))}
                  {activeVersion && <span className="badge accent">{activeVersion.gameVersions[0]}</span>}
                </div>
              </div>
            </div>

            <div className={`install-target${instance ? '' : ' is-empty'}`}>
              <div className="install-target-main">
                <Boxes size={15} />
                <div className="min-w-0">
                  <div className="install-label">Install into</div>
                  <div className="install-target-name truncate">
                    {instance ? instance.name : 'No instance selected'}
                  </div>
                </div>
              </div>
              {instance ? (
                <div className="install-target-meta">
                  <span className="badge">{instance.mcVersion}</span>
                  <span className="badge">{loaderLabel(instance.loader)}</span>
                </div>
              ) : (
                <span className="install-target-hint">Pick one in the header</span>
              )}
            </div>

            {versions.length > 0 ? (
              <div className="install-build">
                <div className="install-build-head">
                  <span className="install-label">Version</span>
                  <span className="install-count">
                    {versions.length} compatible {versions.length === 1 ? 'build' : 'builds'}
                  </span>
                </div>
                <VersionPicker versions={versions} value={selectedVersion} onChange={setSelectedVersion} />
                <div className="build-facts">
                  {activeVersion && (
                    <span className="row gap-4">
                      <Download size={11} />
                      {formatNumber(activeVersion.downloads)}
                    </span>
                  )}
                  {activeSize && <span>{activeSize}</span>}
                  {activePublished && <span>Published {activePublished}</span>}
                </div>
              </div>
            ) : tab === 'modpack' ? null : (
              <p className="install-note">
                {instance
                  ? "No build matches this instance's version and loader."
                  : 'Select an instance at the top of this page to install.'}
              </p>
            )}

            {detail.body && (
              <div className="install-about">
                <div className="install-label">Overview</div>
                <div className="install-about-body">
                  <p>{stripMarkdown(detail.body, 3000)}</p>
                </div>
              </div>
            )}

            {detail.gallery && detail.gallery.length > 0 && (
              <div className="install-gallery">
                {detail.gallery.map((image, i) => (
                  <button
                    type="button"
                    key={`${image}-${i}`}
                    className="install-shot"
                    aria-label={`Open screenshot ${i + 1}`}
                    onClick={() => setShot(i)}
                  >
                    <img src={image} alt="" loading="lazy" />
                    <span className="install-shot-zoom" aria-hidden>
                      <Maximize2 size={13} />
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      <Lightbox images={detail?.gallery ?? []} index={shot} onChange={setShot} onClose={() => setShot(null)} />
    </div>
  )
}
