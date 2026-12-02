import {
  Bot,
  Boxes,
  Compass,
  Cpu,
  Gauge,
  Globe2,
  Home,
  Package2,
  Settings as SettingsIcon,
  Shirt,
  ShieldAlert,
  Sparkles,
  UserRound
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useApp } from '@/store/app'
import type { PageName } from '@/store/app'
import { loaderLabel, playtime } from '@/lib/format'

const items: { id: PageName; label: string; icon: LucideIcon; group: string }[] = [
  { id: 'home', label: 'Home', icon: Home, group: 'Play' },
  { id: 'instances', label: 'Instances', icon: Boxes, group: 'Play' },
  { id: 'viewer', label: 'Bot viewer', icon: Bot, group: 'Play' },
  { id: 'browse', label: 'Browse', icon: Compass, group: 'Library' },
  { id: 'modpacks', label: 'Modpacks', icon: Package2, group: 'Library' },
  { id: 'worlds', label: 'Worlds', icon: Globe2, group: 'Library' },
  { id: 'servers', label: 'Servers', icon: Sparkles, group: 'Library' },
  { id: 'skins', label: 'Skins', icon: Shirt, group: 'Library' },
  { id: 'accounts', label: 'Accounts', icon: UserRound, group: 'Player' },
  { id: 'performance', label: 'Performance', icon: Gauge, group: 'Player' },
  { id: 'diagnostics', label: 'Crash reports', icon: ShieldAlert, group: 'Player' },
  { id: 'assistant', label: 'AI assistant', icon: Cpu, group: 'Player' },
  { id: 'settings', label: 'Settings', icon: SettingsIcon, group: 'Player' }
]

export default function Sidebar(): JSX.Element {
  const page = useApp((s) => s.page)
  const navigate = useApp((s) => s.navigate)
  const accounts = useApp((s) => s.accounts)
  const instances = useApp((s) => s.instances)
  const activeInstanceId = useApp((s) => s.activeInstanceId)
  const active = accounts.find((a) => a.active)
  const instance = instances.find((i) => i.id === activeInstanceId)
  const groups = ['Play', 'Library', 'Player']

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <div className="brand-mark">M</div>
        <div>
          <div className="brand-name">Moralta</div>
          <div className="brand-sub">Minecraft launcher</div>
        </div>
      </div>

      <nav className="nav" aria-label="Main">
        {groups.map((group) => (
          <div key={group} className="nav-group">
            <div className="nav-group-label">{group}</div>
            {items
              .filter((item) => item.group === group)
              .map((item) => (
                <button
                  key={item.id}
                  className={`nav-item ${page === item.id || (page === 'instance' && item.id === 'instances') ? 'active' : ''}`}
                  aria-current={page === item.id || (page === 'instance' && item.id === 'instances') ? 'page' : undefined}
                  onClick={() => navigate(item.id)}
                >
                  <item.icon size={17} strokeWidth={1.8} />
                  <span>{item.label}</span>
                </button>
              ))}
          </div>
        ))}
      </nav>

      <div className="sidebar-footer">
        {instance && (
          <div className="sidebar-instance">
            <div className="instance-chip" style={{ background: instance.color }}>
              {instance.name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="truncate small strong">{instance.name}</div>
              <div className="muted tiny">
                {instance.mcVersion} · {loaderLabel(instance.loader)} · {playtime(instance.playTimeMs)}
              </div>
            </div>
          </div>
        )}
        <button className="account-card" onClick={() => navigate('accounts')}>
          <div className="avatar">
            {active?.skinUrl ? (
              <SkinFace uri={active.skinUrl} />
            ) : (
              <span>{(active?.name ?? '?').charAt(0).toUpperCase()}</span>
            )}
          </div>
          <div className="min-w-0">
            <div className="truncate strong">{active?.name ?? 'No account'}</div>
            <div className="muted tiny">
              {active ? (active.type === 'microsoft' ? 'Microsoft account' : 'Offline account') : 'Click to add one'}
            </div>
          </div>
        </button>
      </div>
    </aside>
  )
}

export function SkinFace({ uri }: { uri: string }): JSX.Element {
  return (
    <div className="skin-face" style={{ backgroundImage: `url(${uri})` }} aria-hidden />
  )
}
