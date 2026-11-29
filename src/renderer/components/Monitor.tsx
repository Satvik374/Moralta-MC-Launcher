import { useEffect, useRef, useState } from 'react'
import { useApp } from '@/store/app'
import { formatBytes } from '@/lib/format'

export default function Monitor({ compact }: { compact?: boolean }): JSX.Element {
  const stats = useApp((s) => s.stats)
  const refreshStats = useApp((s) => s.refreshStats)
  const history = useRef<number[]>([])

  useEffect(() => {
    const timer = window.setInterval(() => void refreshStats(), 3000)
    return () => window.clearInterval(timer)
  }, [refreshStats])

  useEffect(() => {
    if (stats) {
      history.current = [...history.current.slice(-39), stats.cpuPercent]
    }
  }, [stats])

  const ramPercent = stats ? Math.round((stats.usedRamMb / stats.totalRamMb) * 100) : 0
  const points = history.current
  const path = points
    .map((value, index) => {
      const x = (index / Math.max(points.length - 1, 1)) * 100
      const y = 44 - (value / 100) * 40
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')

  return (
    <div className={compact ? 'col gap-12' : 'card card-pad col gap-16'}>
      {!compact && <div className="panel-title">System monitor</div>}
      <div className="row between gap-16">
        <div className="meter grow">
          <div className="meter-head">
            <span>CPU</span>
            <span className="strong">{stats?.cpuPercent ?? 0}%</span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${stats?.cpuPercent ?? 0}%` }} />
          </div>
        </div>
        <div className="meter grow">
          <div className="meter-head">
            <span>RAM</span>
            <span className="strong">
              {stats ? `${formatBytes(stats.usedRamMb * 1024 * 1024)} / ${formatBytes(stats.totalRamMb * 1024 * 1024)}` : '–'}
            </span>
          </div>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ width: `${ramPercent}%`, background: ramPercent > 85 ? 'var(--red)' : undefined }}
            />
          </div>
        </div>
      </div>

      {!compact && (
        <>
          <svg className="sparkline" viewBox="0 0 100 48" preserveAspectRatio="none">
            <defs>
              <linearGradient id="spark" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.45" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {path && (
              <>
                <path d={`${path} L100,48 L0,48 Z`} fill="url(#spark)" />
                <path d={path} fill="none" stroke="var(--accent)" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
              </>
            )}
          </svg>
          <div className="row between tiny muted">
            <span>{stats?.gpu ?? 'Detecting GPU…'}</span>
            <span>
              {stats?.javaProcesses ? `${stats.javaProcesses} Java process${stats.javaProcesses > 1 ? 'es' : ''}` : 'No game running'}
              {stats?.gameRamMb ? ` · ${formatBytes(stats.gameRamMb * 1024 * 1024)}` : ''}
            </span>
          </div>
        </>
      )}
    </div>
  )
}

export function useClock(): string {
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  return now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}
