// design-rules compare (slice 11): how close a screenshot is to a picture, and where it differs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import { run } from '../src/cli.ts'

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const chunk = (kind: string, body: Buffer) => { const k = Buffer.concat([Buffer.from(kind), body]); const out = Buffer.alloc(12 + body.length); out.writeUInt32BE(body.length, 0); k.copy(out, 4); out.writeUInt32BE(crc(k), 8 + body.length); return out }
/** An RGB PNG whose every pixel is colour(x, y), with a different filter on each row so the decoder's filters are all exercised. */
function png(width: number, height: number, colour: (x: number, y: number) => [number, number, number]): Buffer {
  const rows: Buffer[] = []
  const prev = Buffer.alloc(width * 3)
  for (let y = 0; y < height; y++) {
    const cur = Buffer.alloc(width * 3)
    for (let x = 0; x < width; x++) colour(x, y).forEach((v, i) => { cur[x * 3 + i] = v })
    const filter = y % 5
    const out = Buffer.alloc(1 + width * 3)
    out[0] = filter
    for (let i = 0; i < width * 3; i++) {
      const a = i >= 3 ? cur[i - 3] : 0, b = prev[i], c = i >= 3 ? prev[i - 3] : 0
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
      const guess = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      out[1 + i] = (cur[i] - guess) & 255
    }
    rows.push(out)
    cur.copy(prev)
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 2
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))])
}
const dir = () => mkdtempSync(join(tmpdir(), 'design-rules-compare-'))
const page = (x: number, y: number): [number, number, number] => (y < 20 ? [30, 60, 120] : x < 40 ? [240, 240, 240] : [255, 255, 255])

test('compare says an identical render is close, a broken one is not, and names where it differs', () => {
  const d = dir()
  writeFileSync(join(d, 'picture.png'), png(120, 200, page))
  writeFileSync(join(d, 'same.png'), png(120, 200, page))
  const same = run(['compare', 'picture.png', 'same.png'], d)
  assert.equal(same.code, 0, same.out)
  assert.match(same.out, /100\.0%.*close enough/)
  assert.match(same.out, /No region stands out/)

  // The header band is missing and the sidebar colour is wrong.
  writeFileSync(join(d, 'off.png'), png(120, 200, (x, y) => (x < 40 ? [20, 20, 20] : [255, 255, 255])))
  const off = run(['compare', 'picture.png', 'off.png'], d)
  assert.equal(off.code, 1)
  assert.match(off.out, /not yet close enough/)
  assert.match(off.out, /Furthest from the picture:\n\s+\w[\w ]* left: /)
  assert.equal(run(['compare', 'picture.png', 'off.png', '--threshold', '10'], d).code, 0, 'the aim can be lowered')
})

test('compare scales the render to the picture\'s width, says when the heights differ, and refuses what is not a usable PNG', () => {
  const d = dir()
  writeFileSync(join(d, 'picture.png'), png(120, 200, page))
  writeFileSync(join(d, 'double.png'), png(240, 400, (x, y) => page(Math.floor(x / 2), Math.floor(y / 2))))
  const doubled = run(['compare', 'picture.png', 'double.png'], d)
  assert.match(doubled.out, /9\d\.\d%|100\.0%/)
  assert.equal(doubled.code, 0, doubled.out)
  writeFileSync(join(d, 'short.png'), png(120, 100, page))
  assert.match(run(['compare', 'picture.png', 'short.png'], d).out, /shorter than the picture/)
  writeFileSync(join(d, 'photo.jpg'), 'not a png')
  assert.match(run(['compare', 'picture.png', 'photo.jpg'], d).out, /photo\.jpg is not a PNG/)
  assert.equal(run(['compare', 'picture.png', 'photo.jpg'], d).code, 2)
  assert.match(run(['compare', 'picture.png'], d).out, /say which two PNGs/)
  assert.match(run(['compare', 'picture.png', 'missing.png'], d).out, /missing\.png cannot be read/)
})
