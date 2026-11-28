// Minimal read-only SQLite reader, enough to walk the table b-trees inside an
// Anki collection. It understands the file header, table leaf and interior
// pages, record encoding and overflow pages — no queries, no indexes, no
// writes. Anki's own database is plain SQLite, so this avoids shipping a WASM
// engine for one import screen.

export type SqlValue = string | number | null | Uint8Array

const LEAF_TABLE = 0x0d
const INTERIOR_TABLE = 0x05

export function openSqlite(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  if (new TextDecoder().decode(bytes.subarray(0, 15)) !== 'SQLite format 3') {
    throw new Error('The package does not contain an Anki database.')
  }
  const headerSize = view.getUint16(16)
  let pageSize = headerSize === 1 ? 65536 : headerSize
  if (!pageSize || pageSize % 512 !== 0) throw new Error('The Anki database has an unreadable page size.')
  const usable = pageSize - bytes[20]
  const decoder = new TextDecoder()
  const roots = new Map<string, number>()

  const varint = (offset: number, limit: number): [number, number] => {
    let value = 0
    for (let i = 0; i < 9; i++) {
      const byte = bytes[offset++]
      if (i === 8) return [value * 256 + byte, offset]
      value = value * 128 + (byte & 0x7f)
      if ((byte & 0x80) === 0) break
      if (offset >= limit) break
    }
    return [value, offset]
  }

  function readPayload(start: number, length: number): Uint8Array {
    const maxLocal = usable - 35
    const minLocal = Math.floor(((usable - 12) * 32) / 255) - 23
    let local = length
    let overflowPage = 0
    if (length > maxLocal) {
      local = minLocal + ((length - minLocal) % (usable - 4))
      if (local > maxLocal) local = minLocal
      overflowPage = view.getUint32(start + local, false)
    }
    const payload = new Uint8Array(length)
    payload.set(bytes.subarray(start, start + local), 0)
    let written = local
    while (overflowPage && written < length) {
      const base = (overflowPage - 1) * pageSize
      const take = Math.min(usable - 4, length - written)
      payload.set(bytes.subarray(base + 4, base + 4 + take), written)
      written += take
      overflowPage = view.getUint32(base, false)
    }
    return payload
  }

  function decodeRecord(payload: Uint8Array): SqlValue[] {
    const read = (offset: number): [number, number] => {
      let value = 0
      for (let i = 0; i < 9; i++) {
        const byte = payload[offset++]
        if (i === 8) return [value * 256 + byte, offset]
        value = value * 128 + (byte & 0x7f)
        if ((byte & 0x80) === 0) break
      }
      return [value, offset]
    }
    const [headerLength, afterHeader] = read(0)
    const types: number[] = []
    let pos = afterHeader
    while (pos < headerLength) {
      const [type, next] = read(pos)
      types.push(type)
      pos = next
    }
    const row: SqlValue[] = []
    let data = headerLength
    for (const type of types) {
      if (type === 0) {
        row.push(null)
      } else if (type >= 1 && type <= 6) {
        const size = [0, 1, 2, 3, 4, 6, 8][type]
        row.push(readInt(payload, data, size))
        data += size
      } else if (type === 7) {
        row.push(new DataView(payload.buffer, payload.byteOffset + data, 8).getFloat64(0, false))
        data += 8
      } else if (type === 8 || type === 9) {
        row.push(type === 8 ? 0 : 1)
      } else if (type >= 12) {
        const size = type % 2 === 0 ? (type - 12) / 2 : (type - 13) / 2
        const slice = payload.subarray(data, data + size)
        row.push(type % 2 === 0 ? slice : decoder.decode(slice))
        data += size
      } else {
        throw new Error('The Anki database uses a value this reader cannot decode.')
      }
    }
    return row
  }

  function walk(page: number, onRow: (row: SqlValue[]) => void) {
    const base = (page - 1) * pageSize
    // Page 1 keeps the 100-byte file header, so its b-tree header starts after it.
    const header = base + (page === 1 ? 100 : 0)
    const type = bytes[header]
    const count = (bytes[header + 3] << 8) | bytes[header + 4]
    if (type === LEAF_TABLE) {
      for (let i = 0; i < count; i++) {
        const pointer = header + 8 + i * 2
        const cell = base + ((bytes[pointer] << 8) | bytes[pointer + 1])
        const [payloadLength, afterLength] = varint(cell, base + pageSize)
        const [rowid, payloadStart] = varint(afterLength, base + pageSize)
        const row = decodeRecord(readPayload(payloadStart, payloadLength))
        // "id INTEGER PRIMARY KEY" is the rowid: SQLite stores it as NULL there.
        if (row.length > 0 && row[0] === null) row[0] = rowid
        onRow(row)
      }
      return
    }
    if (type === INTERIOR_TABLE) {
      const children: number[] = []
      for (let i = 0; i < count; i++) {
        const pointer = header + 12 + i * 2
        const cell = base + ((bytes[pointer] << 8) | bytes[pointer + 1])
        children.push(view.getUint32(cell, false))
      }
      const rightmost = view.getUint32(header + 8, false)
      for (const child of children) walk(child, onRow)
      walk(rightmost, onRow)
      return
    }
    throw new Error('The Anki database has a page this reader cannot decode.')
  }

  walk(1, (row) => {
    if (row[0] === 'table' && typeof row[1] === 'string' && typeof row[3] === 'number') roots.set(row[1], row[3])
  })

  return {
    tables: () => [...roots.keys()],
    scan(table: string, onRow: (row: SqlValue[]) => void) {
      const root = roots.get(table)
      if (!root) throw new Error(`The package has no ${table} table.`)
      walk(root, onRow)
    },
  }
}

function readInt(payload: Uint8Array, start: number, size: number): number {
  if (size === 8) {
    const view = new DataView(payload.buffer, payload.byteOffset + start, 8)
    return Number(view.getBigInt64(0, false))
  }
  let value = 0
  for (let i = 0; i < size; i++) value = value * 256 + payload[start + i]
  const limit = Math.pow(2, size * 8 - 1)
  return value >= limit ? value - limit * 2 : value
}
