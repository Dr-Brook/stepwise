import { useState, type ComponentPropsWithoutRef, type ReactNode } from 'react'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Database } from 'lucide-react'

import { Logo } from '../components/Shell'
import { Button, buttonClass, Field, Input, useFieldId } from '../components/ui'
import { ApiError, api } from '../lib/api'
import { BRAND, TRACK } from '../../shared/types'

type AuthStatus = { mode: 'freebuff' | 'development' | 'session' | 'off' }

export function SignIn() {
  // A Freebuff deployment sends the learner through the hosted account flow; the
  // cPanel deployment answers `session` and gets the password form below.
  const status = useQuery({ queryKey: ['auth-status'], queryFn: () => api<AuthStatus>('/auth/status'), retry: false, staleTime: 300_000 })
  return status.data?.mode === 'session' ? <PasswordSignIn /> : <FreebuffSignIn />
}

function FieldInput(props: ComponentPropsWithoutRef<typeof Input>) {
  const id = useFieldId()
  return <Input id={id} {...props} />
}

function SpecimenCard() {
  return (
    <div className="relative mt-10 hidden w-full max-w-[380px] border border-line bg-surface p-6 shadow-float sm:block">
      <span className="absolute -top-2.5 left-5 bg-mark px-2 py-0.5 text-[10.5px] font-bold text-fg">Sample card</span>
      <div className="flex items-center justify-between border-b border-line pb-2 text-[10.5px] font-semibold text-muted">
        <span>Pharmacology</span>
        <span className="tabular-nums">12 / 16</span>
      </div>
      <p className="mt-5 font-serif text-[25px] font-semibold leading-tight">Loop diuretics</p>
      <p className="mt-2 text-[13.5px] leading-relaxed text-muted">Inhibit NKCC2 in the thick ascending limb of the loop of Henle.</p>
      <div className="mt-5 flex items-center justify-between border-t border-line pt-3 text-[11.5px]">
        <span className="text-faint">Spaced review</span>
        <span className="font-semibold text-success">Mastered</span>
      </div>
    </div>
  )
}

function AuthFrame({ children, panel }: { children: ReactNode; panel: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col lg:grid lg:grid-cols-[1.05fr_0.95fr]">
      <header className="border-b border-line px-5 py-4 sm:px-8 lg:hidden">
        <Logo />
      </header>
      <div className="order-2 flex flex-col px-5 py-8 sm:px-8 lg:order-1 lg:px-14 lg:py-9">
        <header className="hidden lg:block">
          <Logo />
        </header>
        <div className="flex flex-1 flex-col justify-center py-4 lg:py-14">{children}</div>
      </div>
      <div className="order-1 border-b border-line bg-surface px-5 py-8 sm:px-8 lg:order-2 lg:border-b-0 lg:border-l lg:px-14 lg:py-10">
        <div className="w-full max-w-[400px] lg:mx-auto">{panel}</div>
      </div>
    </div>
  )
}

function Intro({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <p className="text-[12px] font-semibold text-muted">{TRACK}</p>
      <h1 className="mt-2 max-w-[560px] font-serif text-[40px] font-semibold leading-[1.05] sm:text-[50px]">{title}</h1>
      <p className="mt-4 max-w-[460px] text-[15px] leading-relaxed text-muted">{children}</p>
      <SpecimenCard />
    </>
  )
}

function PasswordSignIn() {
  const [registering, setRegistering] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const client = useQueryClient()
  const signIn = useMutation({
    mutationFn: () =>
      api<{ ok: boolean }>(`/auth/${registering ? 'register' : 'login'}`, {
        method: 'POST',
        json: registering ? { name, email, password } : { email, password },
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['me'] }),
  })
  const message = signIn.error instanceof ApiError ? signIn.error.message : signIn.error ? 'Could not sign in.' : null

  return (
    <AuthFrame
      panel={
        <>
          <p className="text-[11.5px] font-semibold text-muted">{registering ? 'New account' : 'Account'}</p>
          <h2 className="mt-1 font-serif text-[28px] font-semibold leading-tight">{registering ? `Create your ${BRAND} account` : `Sign in to ${BRAND}`}</h2>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">
            {registering ? 'Your decks and progress are stored on this server.' : 'Your decks, progress and streak stay on this server.'}
          </p>

          <form
            className="mt-6 grid gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              signIn.mutate()
            }}
          >
            {registering && (
              <Field label="Name">
                <FieldInput value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Optional" />
              </Field>
            )}
            <Field label="Email">
              <FieldInput type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" />
            </Field>
            <Field label="Password" hint={registering ? 'At least 8 characters.' : undefined}>
              <FieldInput
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={registering ? 'new-password' : 'current-password'}
              />
            </Field>
            {message && <p className="text-[13px] text-danger">{message}</p>}
            <Button type="submit" variant="primary" loading={signIn.isPending} className="mt-1 w-full">
              {registering ? 'Create account' : 'Sign in'}
              <ArrowRight className="size-4" />
            </Button>
          </form>

          <button
            type="button"
            className="mt-4 text-[13px] font-medium text-muted underline-offset-4 hover:text-fg hover:underline"
            onClick={() => {
              signIn.reset()
              setRegistering(!registering)
            }}
          >
            {registering ? 'I already have an account' : 'Create an account'}
          </button>
        </>
      }
    >
      <Intro title={registering ? 'Start your Step 1 record.' : 'Pick up where you left off.'}>
        {registering ? 'Every card you miss comes back on schedule, so the next round is shorter than the last.' : 'Your library, mastery and due dates are waiting. Sign in to open them.'}
      </Intro>
    </AuthFrame>
  )
}

function FreebuffSignIn() {
  const returnTo = encodeURIComponent(`${window.location.pathname}${window.location.search}`)
  return (
    <AuthFrame
      panel={
        <>
          <p className="text-[11.5px] font-semibold text-muted">Account</p>
          <h2 className="mt-1 font-serif text-[28px] font-semibold leading-tight">Sign in with Freebuff</h2>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">Uses your Freebuff account. No password to remember, which is the point.</p>
          <a
            href={`/auth/freebuff/signin?returnTo=${returnTo}`}
            className={buttonClass({ variant: 'primary', size: 'lg', className: 'mt-6 w-full' })}
          >
            <span className="grid size-5 place-items-center rounded-[3px] bg-surface text-[11px] font-bold text-accent">F</span>
            Sign in with Freebuff
            <ArrowRight className="size-4" />
          </a>
          <p className="mt-5 border-t border-line pt-4 text-[12px] leading-relaxed text-faint">Your decks, progress and streak are stored on this server. Signing in keeps them with your account.</p>
        </>
      }
    >
      <Intro title="Master Step 1, one card at a time.">
        High-yield cards across biochem, physiology, pharmacology, micro, pathology, biostats and anatomy, with quizzes and matching games that schedule themselves around what you forget.
      </Intro>
    </AuthFrame>
  )
}

export function SetupNeeded({ message, hint }: { message: string; hint?: string }) {
  return (
    <div className="grid min-h-screen place-items-center p-6">
      <div className="w-full max-w-md border border-line bg-surface p-8">
        <div className="grid size-10 place-items-center rounded-tile border border-line bg-surface-2 text-muted">
          <Database className="size-4" />
        </div>
        <h1 className="mt-4 font-serif text-[26px] font-semibold leading-tight">The server is not ready</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">{message}</p>
        <p className="mt-4 border-t border-line pt-3 text-[12.5px] leading-relaxed text-faint">
          {hint ?? 'In Freebuff, ask the agent to add D1 storage named DB and R2 storage named FILES, then deploy again.'}
        </p>
      </div>
    </div>
  )
}
