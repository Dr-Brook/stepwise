import { useMemo, useRef, useState } from 'react'
import { FileUp } from 'lucide-react'

import { deckParts, parseAnkiExport } from '../lib/anki'
import { importAnkiFile, importAnkiText, importApkgFile, scanAnkiFile, type ImportProgress, type ImportReport } from '../lib/ankiUpload'
import { useInvalidate } from '../lib/api'
import { Button, Dialog, Field, Textarea, useFieldId, useToast } from './ui'

// Imports an Anki text export into the library. The cards are third-party
// content, so they are filed under their own section rather than mixed into the
// First Aid decks, and the deck description says where they came from.
//
// A chosen file is streamed off disk and uploaded in batches, so a multi-
// hundred-megabyte export never has to fit in memory or in one request. "Check
// file" runs the same pass without writing, which is how a large skipped count
// can be explained before anything is imported.

export function ImportAnkiDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast()
  const invalidate = useInvalidate()
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [phase, setPhase] = useState<'check' | 'import' | null>(null)
  const [progress, setProgress] = useState<ImportProgress | null>(null)
  const [report, setReport] = useState<ImportReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const stop = useRef(false)
  const parsed = useMemo(() => (!file && text.trim() ? parseAnkiExport(text) : null), [file, text])
  const pastedCards = parsed?.decks.reduce((n, deck) => n + deck.cards.length, 0) ?? 0
  const apkg = Boolean(file && file.name.toLowerCase().endsWith('.apkg'))
  const busy = phase !== null

  function close() {
    if (busy) return
    setText('')
    setFile(null)
    setReport(null)
    setError(null)
    onClose()
  }

  async function run(kind: 'check' | 'import') {
    if (busy || (kind === 'import' && !file && pastedCards === 0) || (kind === 'check' && !file)) return
    stop.current = false
    setError(null)
    setReport(null)
    setPhase(kind)
    setProgress({ cards: 0, decks: 0, images: 0, deck: '' })
    const hooks = { onProgress: setProgress, shouldStop: () => stop.current }
    try {
      if (kind === 'check' && file) {
        const result = apkg ? await importApkgFile(file, hooks, true) : await scanAnkiFile(file, hooks)
        if (result) setReport(result)
        return
      }
      const result = file ? (apkg ? await importApkgFile(file, hooks) : await importAnkiFile(file, hooks)) : await importAnkiText(text, hooks)
      if (!result) return
      await invalidate('decks', 'me')
      setReport(result)
      if (result.stopped) toast(`Stopped after ${result.cards.toLocaleString()} cards`)
      else {
        toast(`Imported ${result.cards.toLocaleString()} cards into ${result.decks} ${result.decks === 1 ? 'deck' : 'decks'}`)
        setFile(null)
        setText('')
      }
    } catch (caught) {
      if (stop.current) return
      if (kind === 'import') await invalidate('decks', 'me')
      setError(caught instanceof Error ? caught.message : 'The import stopped unexpectedly.')
    } finally {
      setPhase(null)
      setProgress(null)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Import from Anki"
      width={560}
      footer={
        phase ? (
          <>
            <span className="mr-auto text-[12.5px] text-muted">
              {phase === 'check' ? 'Checking' : 'Importing'} · {progress?.cards.toLocaleString() ?? 0} cards · {progress?.decks ?? 0}{' '}
              {progress?.decks === 1 ? 'deck' : 'decks'}
            </span>
            <Button onClick={() => (stop.current = true)} disabled={stop.current}>
              {stop.current ? 'Stopping…' : 'Stop'}
            </Button>
          </>
        ) : (
          <>
            <Button onClick={close}>{report && !report.dryRun ? 'Done' : 'Cancel'}</Button>
            {file && (
              <Button onClick={() => run('check')} disabled={busy}>
                Check file
              </Button>
            )}
            <Button variant="primary" onClick={() => run('import')} disabled={!file && pastedCards === 0}>
              {file ? `Import ${formatBytes(file.size)}` : pastedCards > 0 ? `Import ${pastedCards.toLocaleString()} cards` : 'Import'}
            </Button>
          </>
        )
      }
    >
      <div className="grid gap-4">
        <Field
          label="Anki export"
          hint={'Export pictures too: in Anki, Browse → select notes → File → Export → Anki Deck Package (.apkg), tick "Include media" and "Support older Anki versions". A .txt export (Notes in Plain Text) works too, but it carries picture file names only, so cards whose picture is the question cannot come from it. Text files are read straight from disk in batches, so size is not a limit.'}
        >
          <label className="flex cursor-pointer items-center gap-2 rounded-[4px] border border-dashed border-line-strong bg-surface px-4 py-3 text-[13.5px] text-muted transition-colors hover:border-fg hover:text-fg">
            <FileUp className="size-4 shrink-0" />
            <span className="truncate">{file ? `${file.name} · ${formatBytes(file.size)}` : 'Choose .txt or .apkg export'}</span>
            <input
              type="file"
              accept=".txt,.tsv,.apkg,text/plain,application/zip"
              className="hidden"
              disabled={busy}
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null)
                setText('')
                setReport(null)
                setError(null)
              }}
            />
          </label>
        </Field>

        {!file && (
          <Field label="Or paste a smaller export" hint="The header lines (#separator, #html, columns) are read automatically. Pasted text is parsed in the browser to show what will be imported.">
            <PasteArea value={text} onChange={setText} disabled={busy} />
          </Field>
        )}

        {parsed && (
          <div className="rounded-[4px] border border-line bg-surface-2 p-3.5 text-[13px]">
            <p className="font-semibold">
              {parsed.decks.length} {parsed.decks.length === 1 ? 'deck' : 'decks'}, {pastedCards.toLocaleString()} cards
              {parsed.skipped > 0 ? ` · ${parsed.skipped.toLocaleString()} rows skipped` : ''}
            </p>
            <ul className="mt-2 grid gap-1 text-muted">
              {parsed.decks.slice(0, 5).map((deck) => (
                <li key={deck.name} className="truncate">
                  {deckParts(deck.name).topic} · {deck.cards.length.toLocaleString()}
                </li>
              ))}
              {parsed.decks.length > 5 && <li>…and {parsed.decks.length - 5} more</li>}
            </ul>
          </div>
        )}

        {progress && phase && (
          <div className="rounded-[4px] border border-line bg-surface-2 p-3.5 text-[13px]">
            <p className="font-semibold">
              {phase === 'check' ? 'Checking…' : 'Importing…'} {progress.cards.toLocaleString()} cards in {progress.decks}{' '}
              {progress.decks === 1 ? 'deck' : 'decks'}
            </p>
            {progress.deck && <p className="mt-1 truncate text-muted">{progress.deck}</p>}
            <p className="mt-1.5 text-[12.5px] text-faint">
              {phase === 'check' ? 'Nothing is written while checking.' : 'Keep this tab open. Stopping keeps the decks already imported.'}
            </p>
          </div>
        )}

        {report && (
          <div className="rounded-[4px] border border-line bg-surface-2 p-3.5 text-[13px]">
            <p className="font-semibold">
              {report.dryRun ? 'Would import ' : report.stopped ? 'Stopped after ' : 'Imported '}
              {report.cards.toLocaleString()} cards across {report.decks.toLocaleString()} {report.decks === 1 ? 'deck' : 'decks'}
              {report.images > 0 ? `, with ${report.images.toLocaleString()} ${report.images === 1 ? 'picture' : 'pictures'}` : ''}
            </p>
            {report.imagesSkipped > 0 && (
              <p className="mt-1 text-muted">
                {report.imagesSkipped.toLocaleString()} pictures were left out: missing from the package, an unsupported format, or over 4 MB.
              </p>
            )}
            {report.imageOnly > 0 && (
              <p className="mt-1 text-muted">
                {report.imageOnly.toLocaleString()} {report.imageOnly === 1 ? 'card is' : 'cards are'} a picture with no text at all, so they still cannot become a text prompt.
              </p>
            )}
            {report.skipped > 0 ? (
              <>
                <p className="mt-1 text-muted">
                  {report.skipped.toLocaleString()} rows produced no card
                  {describeSkips(report) ? `: ${describeSkips(report)}` : ''}.
                </p>
                {report.samples.length > 0 && (
                  <ul className="mt-2 grid gap-1 text-[12.5px] text-faint">
                    {report.samples.map((sample, i) => (
                      <li key={i} className="truncate">
                        {sample.reason === 'deleted' ? '!DELETE' : 'no text'}: {sample.front || sample.back || '(image or sound only)'}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <p className="mt-1 text-muted">Nothing was skipped.</p>
            )}
            {report.stopped && <p className="mt-1 text-muted">Everything imported before you pressed Stop was kept.</p>}
            {!report.dryRun && !report.stopped && <p className="mt-1.5 text-[12.5px] text-faint">Find them under AnKing in the library.</p>}
          </div>
        )}

        {error && <p className="text-[13px] text-danger">{error}</p>}
      </div>
    </Dialog>
  )
}

function describeSkips(report: ImportReport) {
  return [
    report.empty > 0 ? `${report.empty.toLocaleString()} blank or image/sound-only` : '',
    report.deleted > 0 ? `${report.deleted.toLocaleString()} tagged !DELETE (retired by AnKing)` : '',
    report.duplicates > 0 ? `${report.duplicates.toLocaleString()} duplicate prompts` : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

function PasteArea({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled?: boolean }) {
  const id = useFieldId()
  return (
    <Textarea
      id={id}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      placeholder={'#separator:tab\n#html:true\n#deck column:3\nguid\ttags\tdeck\tfront\tback'}
      className="min-h-[120px] font-mono text-[12px]"
    />
  )
}

function formatBytes(bytes: number) {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(1)} GB`
  if (bytes >= 1_000_000) return `${Math.round(bytes / 1_000_000)} MB`
  return `${Math.max(1, Math.round(bytes / 1_000))} KB`
}
