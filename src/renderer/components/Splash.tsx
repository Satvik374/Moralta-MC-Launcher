import type { CSSProperties } from 'react'

const COLUMNS = 31
const MID = (COLUMNS - 1) / 2

// A fixed skyline so every boot tells the same story: low at the edges,
// a lopsided ridge under the wordmark. Deterministic, never random.
const heights = Array.from({ length: COLUMNS }, (_, i) => {
  const ridge = Math.round(2.2 * Math.exp(-Math.pow((i - MID + 5) / 5.5, 2)))
  const step = (i * 7 + 3) % 4 === 0 ? 1 : 0
  const notch = (i * 11) % 13 === 0 ? -1 : 0
  return Math.max(2, 2 + ridge + step + notch)
})

const columns = heights.map((height, i) => {
  const distance = Math.round(Math.abs(i - MID) * 14)
  return {
    key: i,
    blocks: Array.from({ length: height }, (_, b) => ({
      key: b,
      delay: distance + b * 52,
      top: b === height - 1,
      ore: (i * 7 + b * 3) % 17 === 0
    }))
  }
})

export default function Splash({ exiting }: { exiting: boolean }): JSX.Element {
  return (
    <div className={`splash${exiting ? ' is-out' : ''}`} role="status" aria-live="polite">
      <div className="splash-core">
        <div className="splash-mark" aria-hidden>
          <span>M</span>
        </div>
        <h1 className="splash-word">
          {'MORALTA'.split('').map((letter, i) => (
            <span className="splash-letter" key={`${letter}-${i}`}>
              <span style={{ '--i': i } as CSSProperties}>{letter}</span>
            </span>
          ))}
        </h1>
        <p className="splash-status">Preparing your launcher</p>
        <div className="splash-progress" aria-hidden>
          <span />
        </div>
      </div>

      <div className="splash-scene" aria-hidden>
        <div className="splash-horizon" />
        <div className="splash-ground" />
        <div className="splash-world">
          {columns.map((column) => (
            <div className="splash-col" key={column.key}>
              {column.blocks.map((block) => (
                <span
                  className={`splash-block${block.top ? ' top' : ''}${block.ore ? ' ore' : ''}`}
                  key={block.key}
                  style={{ '--d': block.delay } as CSSProperties}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
