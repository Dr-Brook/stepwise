import { ArrowLeft, ArrowRight, Check, Clock } from 'lucide-react'
import { Link, Navigate, useParams } from 'react-router'

import { GUIDE, type GuideBlock } from '../content/guide'
import { cx } from '../lib/cx'
import { TRACK } from '../../shared/types'

export function GuideIndex() {
  return (
    <div className="mx-auto max-w-[720px]">
      <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-accent">Study guide</p>
      <h1 className="mt-1 text-[26px] font-bold tracking-[-0.02em]">How to study for {TRACK}</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-muted">
        The exam method, mechanics and reference ranges, adapted from First Aid for the USMLE Step 1, plus how the organ-system chapters are organised. Read the early chapters once before you start,
        then come back when a plan stops working.
      </p>

      <div className="mt-8 grid gap-3">
        {GUIDE.map((chapter) => (
          <Link
            key={chapter.slug}
            to={`/guide/${chapter.slug}`}
            className="group flex items-start gap-4 rounded-card bg-surface p-5 shadow-card transition-transform hover:-translate-y-0.5"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-[15px] bg-accent-soft text-[13px] font-semibold tabular-nums text-accent">
              {String(chapter.number).padStart(2, '0')}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="text-[16px] font-semibold">{chapter.title}</span>
                <span className="inline-flex items-center gap-1 text-[12px] text-faint">
                  <Clock className="size-3.5" />
                  {chapter.minutes} min
                </span>
              </span>
              <span className="mt-1 block text-[13.5px] leading-relaxed text-muted">{chapter.summary}</span>
            </span>
            <ArrowRight className="mt-1 size-4 shrink-0 text-faint transition-transform group-hover:translate-x-0.5" />
          </Link>
        ))}
      </div>
    </div>
  )
}

export function GuideChapterPage() {
  const { slug } = useParams()
  const index = GUIDE.findIndex((c) => c.slug === slug)
  const chapter = GUIDE[index]
  if (!chapter) return <Navigate to="/guide" replace />

  const previous = GUIDE[index - 1]
  const next = GUIDE[index + 1]

  return (
    <article className="mx-auto max-w-[680px]">
      <Link to="/guide" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted transition-colors hover:text-fg">
        <ArrowLeft className="size-4" />
        Study guide
      </Link>

      <header className="mt-6 border-b border-line pb-6">
        <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-accent">
          Chapter {chapter.number} · {chapter.minutes} min read
        </p>
        <h1 className="mt-1.5 text-[28px] font-bold leading-tight tracking-[-0.02em] sm:text-[32px]">{chapter.title}</h1>
        <p className="mt-2 text-[15.5px] leading-relaxed text-muted">{chapter.summary}</p>
      </header>

      <div className="mt-8 grid gap-9">
        {chapter.sections.map((section, i) => (
          <section key={section.title}>
            <h2 className="flex items-baseline gap-2.5 text-[18px] font-semibold tracking-[-0.01em]">
              <span className="text-[12.5px] tabular-nums text-faint">{String(i + 1).padStart(2, '0')}</span>
              {section.title}
            </h2>
            <div className="mt-3 grid gap-3.5">
              {section.blocks.map((block, j) => (
                <Block key={j} block={block} />
              ))}
            </div>
          </section>
        ))}
      </div>

      {chapter.takeaways && (
        <section className="mt-10 rounded-card bg-surface p-5 shadow-card sm:p-6">
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.12em] text-muted">Keep these</h2>
          <ul className="mt-3 grid gap-2.5">
            {chapter.takeaways.map((takeaway) => (
              <li key={takeaway} className="flex gap-2.5 text-[14.5px] leading-relaxed">
                <Check className="mt-0.5 size-4 shrink-0 text-success" />
                <span>{takeaway}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

                <p className="mt-6 text-[12px] leading-relaxed text-faint">
            {chapter.provenance ??
              'Adapted from the “How to Use This Book” chapter of First Aid for the USMLE Step 1 2026, applied to studying with decks.'}
          </p>

      <nav className="mt-8 flex items-center justify-between gap-3 border-t border-line pt-5">
        {previous ? (
          <Link to={`/guide/${previous.slug}`} className="inline-flex max-w-[45%] items-center gap-2 text-[13.5px] font-medium text-muted transition-colors hover:text-fg">
            <ArrowLeft className="size-4 shrink-0" />
            <span className="truncate">{previous.title}</span>
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link to={`/guide/${next.slug}`} className="inline-flex max-w-[45%] items-center gap-2 text-right text-[13.5px] font-medium text-muted transition-colors hover:text-fg">
            <span className="truncate">{next.title}</span>
            <ArrowRight className="size-4 shrink-0" />
          </Link>
        ) : (
          <Link to="/" className="inline-flex items-center gap-2 text-[13.5px] font-medium text-accent hover:text-accent-deep">
            Start studying
            <ArrowRight className="size-4" />
          </Link>
        )}
      </nav>
    </article>
  )
}

function Block({ block }: { block: GuideBlock }) {
  if (block.kind === 'p') return <p className="text-[15px] leading-[1.75] text-muted">{block.text}</p>

  if (block.kind === 'list') {
    return (
      <ul className="grid gap-2.5">
        {block.items.map((item) => (
          <li key={item} className="flex gap-2.5 text-[14.5px] leading-relaxed text-muted">
            <span className="mt-[9px] size-1.5 shrink-0 rounded-full bg-accent/60" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    )
  }

  if (block.kind === 'table') {
    return (
      <div className="overflow-hidden rounded-card bg-surface shadow-card">
        {block.title && (
          <p className="border-b border-line px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">{block.title}</p>
        )}
        <div className="scrollbar-thin overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-left">
            <thead>
              <tr className="border-b border-line">
                {block.columns.map((column) => (
                  <th key={column} scope="col" className="whitespace-nowrap px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, i) => (
                <tr key={i} className={cx(i % 2 === 1 && 'bg-surface-2/40')}>
                  {row.map((cell, j) => (
                    <td key={j} className={cx('border-t border-line/70 px-4 py-2.5 align-top text-[13.5px] leading-snug', j === 0 ? 'font-medium' : 'text-muted')}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {block.note && <p className="border-t border-line px-4 py-2.5 text-[12px] leading-relaxed text-faint">{block.note}</p>}
      </div>
    )
  }

  if (block.kind === 'callout') {
    return (
      <aside className="rounded-card border-l-[3px] border-accent bg-accent-soft/60 px-4 py-3.5 sm:px-5">
        <p className="text-[13px] font-semibold text-accent-deep">{block.title}</p>
        <p className="mt-1 text-[14px] leading-relaxed text-muted">{block.text}</p>
      </aside>
    )
  }

  return (
    <ol className="grid gap-3">
      {block.items.map((item, i) => (
        <li key={item.title} className="flex gap-3">
          <span className="grid size-7 shrink-0 place-items-center rounded-[9px] bg-surface-2 text-[12.5px] font-semibold tabular-nums text-muted">{i + 1}</span>
          <span className="min-w-0">
            <span className="block text-[14.5px] font-semibold">{item.title}</span>
            <span className="mt-0.5 block text-[14px] leading-relaxed text-muted">{item.text}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}
