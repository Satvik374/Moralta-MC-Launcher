import { AnimatePresence, motion } from 'framer-motion'
import { DownloadCloud } from 'lucide-react'
import { useApp } from '@/store/app'
import { ProgressBar } from './ui'

export default function ProgressDock(): JSX.Element {
  const progress = useApp((s) => s.progress)
  return (
    <AnimatePresence>
      {progress && (
        <motion.div
          className="progress-dock"
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
        >
          <div className="progress-dock-head">
            <DownloadCloud size={16} />
            <span className="strong truncate">{progress.label}</span>
            <span className="muted small nowrap">
              {progress.total > 1 ? `${progress.current}/${progress.total}` : ''}
            </span>
          </div>
          <div className="muted tiny">{progress.stage}</div>
          <ProgressBar value={progress.current} max={Math.max(progress.total, 1)} />
        </motion.div>
      )}
    </AnimatePresence>
  )
}
