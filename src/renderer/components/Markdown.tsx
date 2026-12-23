import type { ReactNode } from 'react'
import { api } from '@/lib/api'

/**
 * A deliberately small Markdown renderer for assistant replies: headings, lists,
 * fenced code, inline code, bold/italic, links, quotes and rules. It renders to
 * React elements, so no HTML from a model is ever injected into the page.
 */
function inline(text: string, keyBase: string): ReactNode[] {
  const nodes: ReactNode[] = []
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\n]+\*|_[^_\n]+_|\[[^\]]+\]\([^)\s]+\))/g
  let last = 0
  let index = 0
  let match: RegExpExecArray | null

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index))
    const token = match[0]
    const key = `${keyBase}-${index++}`

    if (token.startsWith('`')) {
      nodes.push(<code key={key}>{token.slice(1, -1)}</code>)
    } else if (token.startsWith('**') || token.startsWith('__')) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>)
    } else if (token.startsWith('[')) {
      const link = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)
      if (link) {
        nodes.push(
          <a
            key={key}
            href={link[2]}
            onClick={(event) => {
              event.preventDefault()
              void api.app.openExternal(link[2]).catch(() => undefined)
            }}
          >
            {link[1]}
          </a>
        )
      } else {
        nodes.push(token)
      }
    } else {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>)
    }
    last = match.index + token.length
  }

  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

export function Markdown({ text }: { text: string }): JSX.Element {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let paragraph: string[] = []
  let key = 0
  let line = 0

  const flush = (): void => {
    if (!paragraph.length) return
    blocks.push(<p key={key++}>{inline(paragraph.join(' '), `p${key}`)}</p>)
    paragraph = []
  }

  while (line < lines.length) {
    const current = lines[line]

    const fence = current.match(/^\s*```/)
    if (fence) {
      flush()
      line += 1
      const code: string[] = []
      while (line < lines.length && !/^\s*```/.test(lines[line])) code.push(lines[line++])
      line += 1
      blocks.push(
        <pre key={key++}>
          <code>{code.join('\n')}</code>
        </pre>
      )
      continue
    }

    if (!current.trim()) {
      flush()
      line += 1
      continue
    }

    const heading = current.match(/^(#{1,6})\s+(.*)$/)
    if (heading) {
      flush()
      const level = Math.min(heading[1].length, 4)
      blocks.push(
        <div key={key++} className={`md-heading md-h${level}`}>
          {inline(heading[2], `h${key}`)}
        </div>
      )
      line += 1
      continue
    }

    if (/^\s*([-*_])\1{2,}\s*$/.test(current)) {
      flush()
      blocks.push(<hr key={key++} />)
      line += 1
      continue
    }

    if (
      current.includes('|') &&
      line + 1 < lines.length &&
      /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[line + 1])
    ) {
      flush()
      const splitRow = (row: string): string[] =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split(/(?<!\\)\|/)
          .map((cell) => cell.trim().replace(/\\\|/g, '|'))
      const header = splitRow(current)
      line += 2
      const rows: string[][] = []
      while (line < lines.length && lines[line].trim() && lines[line].includes('|')) {
        rows.push(splitRow(lines[line]))
        line += 1
      }
      const tableKey = key++
      blocks.push(
        <div key={tableKey} className="md-table-wrap">
          <table>
            <thead>
              <tr>
                {header.map((cell, cellIndex) => (
                  <th key={cellIndex}>{inline(cell, `th${tableKey}-${cellIndex}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex}>{inline(cell || '—', `td${tableKey}-${rowIndex}-${cellIndex}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
      continue
    }

    if (/^\s*>/.test(current)) {
      flush()
      const quote: string[] = []
      while (line < lines.length && /^\s*>/.test(lines[line])) {
        quote.push(lines[line++].replace(/^\s*>\s?/, ''))
      }
      blocks.push(<blockquote key={key++}>{inline(quote.join(' '), `q${key}`)}</blockquote>)
      continue
    }

    if (/^\s*([-*+]|\d+\.)\s+/.test(current)) {
      flush()
      const ordered = /^\s*\d+\./.test(current)
      const items: string[] = []
      while (line < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[line])) {
        items.push(lines[line++].replace(/^\s*([-*+]|\d+\.)\s+/, ''))
      }
      const children = items.map((item, itemIndex) => <li key={itemIndex}>{inline(item, `li${key}-${itemIndex}`)}</li>)
      blocks.push(ordered ? <ol key={key++}>{children}</ol> : <ul key={key++}>{children}</ul>)
      continue
    }

    paragraph.push(current.trim())
    line += 1
  }

  flush()
  return <div className="md">{blocks}</div>
}
