// Read-only ZIP reader for Anki packages (.apkg), which are zips holding a
// SQLite database, a media map and the media files themselves.
//
// Entries are read on demand from the chosen File: the central directory is
// parsed once, and `blob(name)` slices just that entry, inflating it with the
// browser's own DecompressionStream. Nothing is loaded whole, which matters for
// packages that run to a gigabyte of images.

export type ZipEntry = { name: string; method: number; compressedSize: number; size: number; offset: number }
export type Zip = { names: string[]; has: (name: string) => boolean; blob: (name: string) => Promise<Blob> }

const EOCD = 0x06054b50
const CENTRAL = 0x02014b50
const LOCAL = 0x04034b50

export async function openZip(file: Blob): Promise<Zip> {
  const tailLength = Math.min(file.size, 66_000)
  const tail = new DataView(await file.slice(file.size - tailLength).arrayBuffer())
  let eocd = -1
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === EOCD) {
      eocd = i
      break
    }
  }
  if (eocd === -1) throw new Error('That file is not a zip package. Export it from Anki as .apkg.')

  const count = tail.getUint16(eocd + 10, true)
  const directorySize = tail.getUint32(eocd + 12, true)
  const directoryOffset = tail.getUint32(eocd + 16, true)
  if (directorySize === 0xffffffff || directoryOffset === 0xffffffff) {
    throw new Error('This package is larger than 4 GB, which is beyond what the browser can read.')
  }

  const directory = new DataView(await file.slice(directoryOffset, directoryOffset + directorySize).arrayBuffer())
  const entries = new Map<string, ZipEntry>()
  let pos = 0
  for (let i = 0; i < count && pos + 46 <= directory.byteLength; i++) {
    if (directory.getUint32(pos, true) !== CENTRAL) break
    const nameLength = directory.getUint16(pos + 28, true)
    const extraLength = directory.getUint16(pos + 30, true)
    const commentLength = directory.getUint16(pos + 32, true)
    const name = new TextDecoder().decode(new Uint8Array(directory.buffer, directory.byteOffset + pos + 46, nameLength))
    entries.set(name, {
      name,
      method: directory.getUint16(pos + 10, true),
      compressedSize: directory.getUint32(pos + 20, true),
      size: directory.getUint32(pos + 24, true),
      offset: directory.getUint32(pos + 42, true),
    })
    pos += 46 + nameLength + extraLength + commentLength
  }

  async function blob(name: string): Promise<Blob> {
    const entry = entries.get(name)
    if (!entry) throw new Error(`The package has no ${name}.`)
    const header = new DataView(await file.slice(entry.offset, entry.offset + 30).arrayBuffer())
    if (header.getUint32(0, true) !== LOCAL) throw new Error('The package is damaged partway through.')
    const start = entry.offset + 30 + header.getUint16(26, true) + header.getUint16(28, true)
    const data = file.slice(start, start + entry.compressedSize)
    if (entry.method === 0) return data
    if (entry.method !== 8) throw new Error(`The package uses an unsupported compression method (${entry.method}).`)
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot decompress zip files.')
    return new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob()
  }

  return { names: [...entries.keys()], has: (name) => entries.has(name), blob }
}
