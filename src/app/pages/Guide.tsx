import { ArrowLeft, ArrowRight, Check, Clock } from 'lucide-react'
import { Link, Navigate, useParams } from 'react-router'

import { GUIDE, type GuideBlock } from '../content/guide'
import { cx } from '../lib/cx'
import { TRACK } from '../../shared/types'

export function GuideIndex() {
  return (
    <div className="mx-auto max-w-[760px]">
      <header className="border-b border-line pb-6">
        <p className="text-[11.5px] font-semibold text-muted">Study guide</p>
        <h1 className="mt-1 font-serif text-[34px] font-semibold leading-[1.08] sm:text-[40px]">How to study for {TRACK}</h1>
        <p className="mt-3 max-w-[620px] text-[14.5px] leading-relaxed text-muted">
          The exam method, mechanics and reference ranges, adapted from First Aid for the USMLE Step 1, plus how the organ-system chapters are organised. Read the early chapters once before you start,
          then come back when a plan stops working.
        </p>
      </header>

      <div>
        {GUIDE.map((chapter) => (
          <Link
            key={chapter.slug}
            to={`/guide/${chapter.slug}`}
            className="group grid grid-cols-[38px_minmax(0,1fr)_18px] items-start gap-3 border-b border-line py-4 transition-colors hover:bg-surface-2/45 sm:gap-4"
          >
            <span className="pt-0.5 font-serif text-[17px] font-semibold tabular-nums text-faint">{String(chapter.number).padStart(2, '0')}</span>
            <span className="min-w-0">
              <span className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <span className="font-serif text-[18.5px] font-semibold leading-snug">{chapter.title}</span>
                <span className="inline-flex items-center gap-1 text-[11.5px] text-faint">
                  <Clock className="size-3" />
                  {chapter.minutes} min
                </span>
              </span>
              <span className="mt-1 block text-[13px] leading-relaxed text-muted">{chapter.summary}</span>
            </span>
            <ArrowRight className="mt-1 size-4 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-fg" />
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
    <article className="mx-auto max-w-[700px]">
      <Link to="/guide" className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted transition-colors hover:text-fg">
        <ArrowLeft className="size-4" />
        Study guide
      </Link>

      <header className="mt-5 border-b border-line pb-6">
        <p className="text-[11.5px] font-semibold text-muted">
          Chapter {chapter.number} / {chapter.minutes} min read
        </p>
        <h1 className="mt-1.5 font-serif text-[32px] font-semibold leading-[1.1] sm:text-[38px]">{chapter.title}</h1>
        <p className="mt-2.5 text-[15px] leading-relaxed text-muted">{chapter.summary}</p>
      </header>

      <div className="mt-8 grid gap-9">
        {chapter.sections.map((section, i) => (
          <section key={section.title}>
            <h2 className="flex items-baseline gap-3 font-serif text-[21px] font-semibold leading-tight">
              <span aria-hidden className="text-[11.5px] tabular-nums text-faint">{String(i + 1).padStart(2, '0')}</span>
              {section.title}
            </h2>
            <div className="mt-3.5 grid gap-3.5">
              {section.blocks.map((block, j) => (
                <Block key={j} block={block} />
              ))}
            </div>
          </section>
        ))}
      </div>

      {chapter.takeaways && (
        <section className="mt-10 border-t-[1.5px] border-fg pt-4">
          <h2 className="font-serif text-[19px] font-semibold">Keep these</h2>
          <ul className="mt-3 grid gap-2.5">
            {chapter.takeaways.map((takeaway) => (
              <li key={takeaway} className="flex gap-2.5 text-[14px] leading-relaxed">
                <Check className="mt-0.5 size-4 shrink-0 text-success" />
                <span>{takeaway}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="mt-6 border-t border-line pt-3 text-[11.5px] leading-relaxed text-faint">{chapter.provenance ?? 'Adapted from First Aid for the USMLE Step 1 2026.'}</p>

      <nav className="mt-8 flex items-center justify-between gap-3 border-t border-line pt-5">
        {previous ? (
          <Link to={`/guide/${previous.slug}`} className="inline-flex max-w-[45%] items-center gap-2 text-[13px] font-semibold text-muted transition-colors hover:text-fg">
            <ArrowLeft className="size-4 shrink-0" />
            <span className="truncate">{previous.title}</span>
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link to={`/guide/${next.slug}`} className="inline-flex max-w-[45%] items-center gap-2 text-right text-[13px] font-semibold text-muted transition-colors hover:text-fg">
            <span className="truncate">{next.title}</span>
            <ArrowRight className="size-4 shrink-0" />
          </Link>
        ) : (
          <Link to="/" className="inline-flex items-center gap-2 text-[13px] font-semibold text-accent hover:text-accent-deep">
            Start studying
            <ArrowRight className="size-4" />
          </Link>
        )}
      </nav>
    </article>
  )
}

function Block({ block }: { block: GuideBlock }) {
  if (block.kind === 'p') return <p className="text-[15.5px] leading-[1.75] text-muted">{block.text}</p>

  if (block.kind === 'list') {
    return (
      <ul className="grid gap-2.5">
        {block.items.map((item) => (
          <li key={item} className="flex gap-2.5 text-[14.5px] leading-relaxed text-muted">
            <span className="mt-[9px] size-1.5 shrink-0 bg-accent/70" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    )
  }

  if (block.kind === 'table') {
    return (
      <div className="overflow-hidden border border-line bg-surface">
        {block.title && <p className="border-b border-line px-4 py-2 text-[11.5px] font-semibold text-muted">{block.title}</p>}
        <div className="scrollbar-thin overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-left">
            <thead>
              <tr className="border-b border-fg">
                {block.columns.map((column) => (
                  <th key={column} scope="col" className="whitespace-nowrap px-4 py-2.5 text-[11px] font-semibold text-faint">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, i) => (
                <tr key={i} className={cx(i % 2 === 1 && 'bg-surface-2/30')}>
                  {row.map((cell, j) => (
                    <td key={j} className={cx('border-t border-line px-4 py-2.5 align-top text-[13px] leading-snug', j === 0 ? 'font-semibold' : 'text-muted')}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {block.note && <p className="border-t border-line px-4 py-2.5 text-[11.5px] leading-relaxed text-faint">{block.note}</p>}
      </div>
    )
  }

  if (block.kind === 'callout') {
    return (
      <aside className="border-l-[3px] border-accent bg-accent-soft/50 px-4 py-3.5 sm:px-5">
        <p className="text-[12.5px] font-semibold text-accent-deep">{block.title}</p>
        <p className="mt-1 text-[14px] leading-relaxed text-muted">{block.text}</p>
      </aside>
    )
  }

  return (
    <ol className="grid gap-3">
      {block.items.map((item, i) => (
        <li key={item.title} className="flex gap-3">
          <span className="grid size-7 shrink-0 place-items-center rounded-[2px] border border-line bg-surface text-[11.5px] font-semibold tabular-nums text-muted">{i + 1}</span>
          <span className="min-w-0">
            <span className="block font-serif text-[16px] font-semibold">{item.title}</span>
            <span className="mt-0.5 block text-[14px] leading-relaxed text-muted">{item.text}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}
