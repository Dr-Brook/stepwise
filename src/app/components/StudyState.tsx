import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'

import { StudyFrame } from './Shell'
import { buttonClass, Spinner } from './ui'

type Back = { to: string; label: string }

/** Shown until a round is drawn, or when its cards could not be loaded. */
export function StudyLoading({ error, back }: { error?: Error | null; back: Back }) {
  if (error) return <NothingToStudy title="Could not load your cards" detail={error.message} back={back} />
  return (
    <div className="grid min-h-screen place-items-center">
      <Spinner />
    </div>
  )
}

export function NothingToStudy({ title, detail, back, children }: { title: string; detail: string; back: Back; children?: ReactNode }) {
  const navigate = useNavigate()
  return (
    <StudyFrame title="" onExit={() => navigate(back.to)}>
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <h1 className="font-serif text-[30px] font-semibold leading-tight">{title}</h1>
        <p className="mt-2 max-w-[420px] text-[14px] leading-relaxed text-muted">{detail}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link to={back.to} className={buttonClass({})}>
            {back.label}
          </Link>
          {children}
        </div>
      </div>
    </StudyFrame>
  )
}
