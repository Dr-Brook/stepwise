import { useRef, useState, type FormEvent } from 'react'

import { Avatar, Badge, Button, ConfirmDialog, Field, Input, PageHeader, useFieldId, useToast } from '../components/ui'
import { ApiError, api, saveSettings, useApiMutation, useMe } from '../lib/api'
import type { BackupRestoreResult, LibraryBackup, StudySettings } from '../../shared/types'

export function Settings() {
  const { data: me } = useMe()
  const toast = useToast()
  const [confirm, setConfirm] = useState<'reset' | 'clear' | null>(null)
  const keys = ['me', 'decks', 'deck', 'stats', 'study']
  const reset = useApiMutation(() => api('/account/reset', { method: 'POST' }), keys, {
    onSuccess: () => {
      setConfirm(null)
      toast('Step 1 starter decks restored')
    },
  })
  const clear = useApiMutation(() => api('/account/data', { method: 'DELETE' }), keys, {
    onSuccess: () => {
      setConfirm(null)
      toast('Library cleared')
    },
  })
  const signOut = useApiMutation(() => api('/auth/logout', { method: 'POST' }), ['me'], {
    onSuccess: () => {
      window.location.href = '/'
    },
  })
  const fileInput = useRef<HTMLInputElement>(null)
  const [exporting, setExporting] = useState(false)
  const restore = useApiMutation((backup: LibraryBackup) => api<BackupRestoreResult>('/transfer/import', { method: 'POST', json: backup }), keys, {
    onSuccess: (result) => toast(`Restored ${result.decks} decks and ${result.cards} cards`),
  })

  // The Freebuff deployment keeps its data in D1 and the cPanel one in MySQL, so
  // moving a library means a file: download here, restore there.
  async function downloadBackup() {
    setExporting(true)
    try {
      const backup = await api<LibraryBackup>('/transfer/export')
      const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `stepwise-backup-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      URL.revokeObjectURL(url)
      toast(backup.imagesSkipped ? `Downloaded, without ${backup.imagesSkipped} images that were too large` : 'Backup downloaded')
    } catch (error) {
      toast(error instanceof ApiError ? error.message : 'Could not export your library')
    } finally {
      setExporting(false)
    }
  }

  async function uploadBackup(file: File) {
    try {
      restore.mutate(JSON.parse(await file.text()) as LibraryBackup)
    } catch {
      toast('That file is not valid JSON')
    }
  }
  if (!me) return null

  return (
    <div className="mx-auto max-w-[640px]">
      <PageHeader title="Settings" subtitle="Account, storage and library tools." />

      <section className="mt-7">
        <h2 className="font-serif text-[19px] font-semibold">Account</h2>
        <div className="mt-3 flex items-center gap-4 border border-line bg-surface p-4">
          <Avatar name={me.user.name ?? me.user.email ?? 'You'} hue={250} src={me.user.picture} size={48} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-serif text-[17px] font-semibold">{me.user.name ?? 'Signed in'}</p>
            {me.user.email && <p className="truncate text-[13px] text-muted">{me.user.email}</p>}
          </div>
          {me.capabilities.auth === 'freebuff' ? (
            <form method="post" action="/auth/freebuff/signout">
              <input type="hidden" name="returnTo" value="/" />
              <Button type="submit">Sign out</Button>
            </form>
          ) : me.capabilities.auth === 'session' ? (
            <Button onClick={() => signOut.mutate(undefined)} loading={signOut.isPending}>
              Sign out
            </Button>
          ) : (
            <Badge tone="warning">Development user</Badge>
          )}
        </div>
        {me.capabilities.auth === 'development' && <p className="mt-2 text-[12.5px] text-faint">Sign in with Freebuff is not configured yet. Run the app with FREEBUFF_CLIENT_ID set to use real accounts.</p>}
      </section>

      <StudyPlan settings={me.settings} />

      <section className="mt-8 border-t border-line pt-5">
        <h2 className="font-serif text-[19px] font-semibold">Connections</h2>
        <ul className="mt-3 divide-y divide-line border border-line bg-surface">
          {[
            ['Database', me.capabilities.database, me.capabilities.auth === 'session' ? 'MySQL connection' : 'D1 via the DB binding'],
            ['Card images', me.capabilities.files, me.capabilities.auth === 'session' ? 'A storage directory on the server' : 'R2 via the FILES binding'],
            [me.capabilities.auth === 'session' ? 'Password sign-in' : 'Sign in with Freebuff', me.capabilities.auth !== 'development', me.capabilities.auth === 'session' ? 'Sessions in MySQL' : 'FREEBUFF_CLIENT_ID'],
          ].map(([label, ok, detail]) => (
            <li key={label as string} className="flex h-13 items-center gap-3 px-4">
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-medium">{label}</span>
                <span className="block truncate text-[12px] text-faint">{detail}</span>
              </span>
              <Badge tone={ok ? 'success' : 'neutral'} dot>
                {ok ? 'Connected' : 'Not connected'}
              </Badge>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8 border-t border-line pt-5">
        <h2 className="font-serif text-[19px] font-semibold">Data</h2>
        <div className="mt-3 divide-y divide-line border border-line bg-surface">
          <div className="flex items-center gap-3 p-4">
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium">Restore starter decks</span>
              <span className="block text-[12.5px] text-muted">Replaces your library with the twenty-two USMLE Step 1 starter decks.</span>
            </span>
            <Button onClick={() => setConfirm('reset')}>Restore</Button>
          </div>
          <div className="flex items-center gap-3 p-4">
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium">Clear library</span>
              <span className="block text-[12.5px] text-muted">Deletes every deck, card and session. This cannot be undone.</span>
            </span>
            <Button variant="danger" onClick={() => setConfirm('clear')}>
              Clear
            </Button>
          </div>
        </div>
      </section>

      <section className="mt-8 border-t border-line pt-5">
        <h2 className="font-serif text-[19px] font-semibold">Backup</h2>
        <div className="mt-3 divide-y divide-line border border-line bg-surface">
          <div className="flex items-center gap-3 p-4">
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium">Download a backup</span>
              <span className="block text-[12.5px] text-muted">Every deck, card, mark and session as one JSON file, with card images up to 24 MB. Use it to move your library to another deployment.</span>
            </span>
            <Button onClick={downloadBackup} loading={exporting}>
              Download
            </Button>
          </div>
          <div className="flex items-center gap-3 p-4">
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-medium">Restore a backup</span>
              <span className="block text-[12.5px] text-muted">Adds the decks and cards in that file to this library. Nothing is deleted.</span>
            </span>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) void uploadBackup(file)
              }}
            />
            <Button onClick={() => fileInput.current?.click()} loading={restore.isPending}>
              Restore
            </Button>
          </div>
          {restore.error && (
            <p className="px-4 pb-3 text-[12.5px] text-danger">{restore.error instanceof ApiError ? restore.error.message : 'Could not restore that backup.'}</p>
          )}
        </div>
      </section>

      <ConfirmDialog open={confirm === 'reset'} onClose={() => setConfirm(null)} onConfirm={() => reset.mutate(undefined)} loading={reset.isPending} title="Restore starter decks?" description="Your current decks and progress are replaced." confirmLabel="Restore" />
      <ConfirmDialog open={confirm === 'clear'} onClose={() => setConfirm(null)} onConfirm={() => clear.mutate(undefined)} loading={clear.isPending} title="Clear your library?" description="Every deck, card, image and session is deleted." confirmLabel="Clear everything" />
    </div>
  )
}

function FieldInput(props: React.ComponentPropsWithoutRef<typeof Input>) {
  const id = useFieldId()
  return <Input id={id} {...props} />
}

function StudyPlan({ settings }: { settings: StudySettings }) {
  const toast = useToast()
  const [examDate, setExamDate] = useState(settings.examDate ?? '')
  const [perDay, setPerDay] = useState(String(settings.newPerDay))
  const save = useApiMutation(() => saveSettings({ examDate: examDate || null, newPerDay: Number(perDay) }), ['me', 'decks', 'deck', 'study'], { onSuccess: () => toast('Study plan saved') })

  function submit(e: FormEvent) {
    e.preventDefault()
    save.mutate(undefined)
  }

  return (
    <section className="mt-8 border-t border-line pt-5">
      <h2 className="font-serif text-[19px] font-semibold">Study plan</h2>
      <form onSubmit={submit} className="mt-3 grid gap-4 border border-line bg-surface p-4 sm:grid-cols-2">
        <Field label="Exam date" hint="Reviews are paced so each card comes round again before this day. Leave it empty for no date.">
          <FieldInput type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
        </Field>
        <Field label="New cards a day" hint="How many unseen cards join your reviews each day, from 0 to 200.">
          <FieldInput type="number" inputMode="numeric" min={0} max={200} step={1} required value={perDay} onChange={(e) => setPerDay(e.target.value)} />
        </Field>
        <div className="flex items-center gap-3 sm:col-span-2">
          <Button type="submit" variant="primary" loading={save.isPending}>
            Save plan
          </Button>
          {save.error && <p className="text-[12.5px] text-danger">{save.error.message}</p>}
        </div>
      </form>
    </section>
  )
}
