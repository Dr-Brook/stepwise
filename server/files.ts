import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

// Card images live in R2 on the Worker. On cPanel they are written under a
// storage directory instead, with the same `put`/`get`/`delete` shape the
// routes use. Each object has a `<key>.type` sidecar holding its content type,
// because keys are opaque (`<owner>/cards/<id>/<uuid>`) and carry no extension.

type PutOptions = { httpMetadata?: { contentType?: string } }

export type StoredObject = {
  body: ReadableStream
  httpMetadata: { contentType: string }
}

export type DiskBucket = {
  put(key: string, value: ReadableStream | Blob | ArrayBuffer | string, options?: PutOptions): Promise<void>
  get(key: string): Promise<StoredObject | null>
  delete(key: string | string[]): Promise<void>
}

const DEFAULT_TYPE = 'application/octet-stream'

export function diskBucket(root: string): DiskBucket {
  const base = resolve(root)

  const pathFor = (key: string): string => {
    const full = resolve(base, key)
    if (!full.startsWith(base + sep)) throw new Error(`Refusing to touch a path outside storage: ${key}`)
    return full
  }

  return {
    async put(key, value, options) {
      const full = pathFor(key)
      await mkdir(dirname(full), { recursive: true })
      if (typeof value === 'string') await writeFile(full, value)
      else if (value instanceof Blob) await writeFile(full, Buffer.from(await value.arrayBuffer()))
      else if (value instanceof ArrayBuffer) await writeFile(full, Buffer.from(value))
      else if (value instanceof Uint8Array) await writeFile(full, value)
      else await pipeline(Readable.fromWeb(value as never), createWriteStream(full))
      await writeFile(`${full}.type`, options?.httpMetadata?.contentType ?? DEFAULT_TYPE)
    },

    async get(key) {
      const full = pathFor(key)
      try {
        await stat(full)
      } catch {
        return null
      }
      let contentType = DEFAULT_TYPE
      try {
        contentType = (await readFile(`${full}.type`, 'utf8')).trim() || DEFAULT_TYPE
      } catch {
        // Older objects may predate the sidecar.
      }
      return { body: Readable.toWeb(createReadStream(full)) as ReadableStream, httpMetadata: { contentType } }
    },

    async delete(key) {
      for (const single of Array.isArray(key) ? key : [key]) {
        const full = pathFor(single)
        await rm(full, { force: true })
        await rm(`${full}.type`, { force: true })
      }
    },
  }
}
