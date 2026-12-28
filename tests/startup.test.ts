import { expect, test } from 'bun:test'
import { copyFile, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const SHIM = join(import.meta.dir, '..', 'app.js')

/** Runs app.js under Node beside the given package.json, as each deploy lays it out. */
async function start(type: 'module' | undefined, withApp: boolean) {
  const dir = await mkdtemp(join(tmpdir(), 'stepwise-start-'))
  await copyFile(SHIM, join(dir, 'app.js'))
  await writeFile(join(dir, 'package.json'), JSON.stringify({ type }))
  if (withApp) await writeFile(join(dir, 'app.cjs'), `require('node:fs'); console.log('app.cjs started')`)
  // With no app.cjs the shim keeps serving its error page, so end it by hand.
  const child = Bun.spawn(['node', 'app.js'], { cwd: dir, env: { ...process.env, PORT: '39171' }, stdout: 'pipe', stderr: 'pipe' })
  const stop = setTimeout(() => child.kill(), 1_500)
  const output = (await new Response(child.stdout).text()) + (await new Response(child.stderr).text())
  await child.exited
  clearTimeout(stop)
  await rm(dir, { recursive: true, force: true })
  return output
}

for (const type of ['module', undefined] as const) {
  test(`app.js starts app.cjs when package.json has type ${type ?? 'unset'}`, async () => {
    expect((await start(type, true)).trim()).toBe('app.cjs started')
  })
}

test('app.js reports a missing app.cjs instead of dying on its own error', async () => {
  const output = await start('module', false)
  expect(output).toContain('app.cjs could not be loaded')
  expect(output).not.toContain('is not defined')
})
