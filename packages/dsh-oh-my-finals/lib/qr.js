/**
 * Minimal zero-dependency ISO/IEC 18004 QR Code SVG generator (Byte mode, EC Level L, Versions 1-8).
 * Supports up to 192 UTF-8 bytes — plenty for LAN cast URLs with session tokens.
 */

// GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)
{
  let x = 1
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x
    GF_LOG[x] = i
    x <<= 1
    if (x & 0x100) x ^= 0x11d
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]
}

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0
  return GF_EXP[GF_LOG[a] + GF_LOG[b]]
}

function rsGeneratorPoly(degree) {
  let poly = [1]
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0)
    const factor = GF_EXP[i]
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j]
      next[j + 1] ^= gfMul(poly[j], factor)
    }
    poly = next
  }
  return poly
}

function rsRemainder(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount)
  const res = new Uint8Array(ecCount)
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0]
    for (let j = 0; j < ecCount - 1; j++) res[j] = res[j + 1] ^ gfMul(gen[j + 1], factor)
    res[ecCount - 1] = gfMul(gen[ecCount], factor)
  }
  return res
}

// Version tables for EC Level L (Versions 1..8)
// [version, totalCodewords, ecPerBlock, numBlocks, maxByteCapacity, alignCenters]
const VER_TABLE = [
  null,
  { v: 1, total: 26, ecPerBlk: 7, blocks: 1, cap: 17, align: [] },
  { v: 2, total: 44, ecPerBlk: 10, blocks: 1, cap: 32, align: [6, 18] },
  { v: 3, total: 70, ecPerBlk: 15, blocks: 1, cap: 53, align: [6, 22] },
  { v: 4, total: 100, ecPerBlk: 20, blocks: 1, cap: 78, align: [6, 26] },
  { v: 5, total: 134, ecPerBlk: 26, blocks: 1, cap: 106, align: [6, 30] },
  { v: 6, total: 172, ecPerBlk: 18, blocks: 2, cap: 134, align: [6, 34] },
  { v: 7, total: 196, ecPerBlk: 20, blocks: 2, cap: 154, align: [6, 22, 38] },
  { v: 8, total: 242, ecPerBlk: 24, blocks: 2, cap: 192, align: [6, 24, 42] },
]

// Precomputed 18-bit version info for V7, V8
const VERSION_BITS = {
  7: 0x07c94,
  8: 0x085bc,
}

// Format info bits (15-bit) for EC Level L (01) and Mask 0..7
const FORMAT_BITS_L = [
  0x77c4, // mask 0
  0x72f3, // mask 1
  0x7daa, // mask 2
  0x789d, // mask 3
  0x662f, // mask 4
  0x6318, // mask 5
  0x6c41, // mask 6
  0x6976, // mask 7
]

const MASK_FNS = [
  (r, c) => (r + c) % 2 === 0,
  (r, _c) => r % 2 === 0,
  (_r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
]

function buildCodewords(bytes, spec) {
  const dataCodewords = spec.total - spec.ecPerBlk * spec.blocks
  const bits = []
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1)
  }

  // Mode indicator: Byte mode = 0100
  pushBits(0b0100, 4)
  // Character count indicator (8 bits for Versions 1..9)
  pushBits(bytes.length, 8)
  for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8)

  const maxBits = dataCodewords * 8
  const termLen = Math.min(4, maxBits - bits.length)
  pushBits(0, termLen)
  while (bits.length % 8 !== 0) bits.push(0)

  const cw = []
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j]
    cw.push(b)
  }
  const padBytes = [0xec, 0x11]
  let pi = 0
  while (cw.length < dataCodewords) {
    cw.push(padBytes[pi & 1])
    pi++
  }

  // Split into blocks & compute Reed-Solomon EC codewords
  const blkLen = Math.floor(dataCodewords / spec.blocks)
  const dataBlocks = []
  const ecBlocks = []
  let offset = 0
  for (let b = 0; b < spec.blocks; b++) {
    const slice = cw.slice(offset, offset + blkLen)
    offset += blkLen
    dataBlocks.push(slice)
    ecBlocks.push(rsRemainder(slice, spec.ecPerBlk))
  }

  const out = []
  for (let i = 0; i < blkLen; i++) {
    for (let b = 0; b < spec.blocks; b++) out.push(dataBlocks[b][i])
  }
  for (let i = 0; i < spec.ecPerBlk; i++) {
    for (let b = 0; b < spec.blocks; b++) out.push(ecBlocks[b][i])
  }
  return out
}

function createBaseMatrix(spec) {
  const n = spec.v * 4 + 17
  const mat = Array.from({ length: n }, () => new Int8Array(n)) // 0=empty, 1=dark, -1=light
  const fn = Array.from({ length: n }, () => new Uint8Array(n)) // 1=function module

  const setFn = (r, c, dark) => {
    if (r < 0 || r >= n || c < 0 || c >= n) return
    mat[r][c] = dark ? 1 : -1
    fn[r][c] = 1
  }

  const drawFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr, c = c0 + dc
        if (r < 0 || r >= n || c < 0 || c >= n) continue
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6
        const dark = inOuter && (
          dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
          (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)
        )
        setFn(r, c, dark)
      }
    }
  }

  drawFinder(0, 0)
  drawFinder(0, n - 7)
  drawFinder(n - 7, 0)

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    setFn(6, i, i % 2 === 0)
    setFn(i, 6, i % 2 === 0)
  }

  // Alignment patterns
  const centers = spec.align
  for (const r0 of centers) {
    for (const c0 of centers) {
      if (fn[r0][c0]) continue
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1
          setFn(r0 + dr, c0 + dc, dark)
        }
      }
    }
  }

  // Reserve format info areas + dark module
  for (let i = 0; i <= 8; i++) {
    if (!fn[8][i]) setFn(8, i, false)
    if (!fn[i][8]) setFn(i, 8, false)
  }
  for (let i = n - 8; i < n; i++) {
    setFn(8, i, false)
    setFn(i, 8, false)
  }
  setFn(4 * spec.v + 9, 8, true)

  // Version info for V7+
  if (spec.v >= 7 && VERSION_BITS[spec.v]) {
    const vb = VERSION_BITS[spec.v]
    for (let i = 0; i < 18; i++) {
      const bit = ((vb >>> i) & 1) === 1
      const a = Math.floor(i / 3), b = n - 11 + (i % 3)
      setFn(a, b, bit)
      setFn(b, a, bit)
    }
  }

  return { n, mat, fn }
}

function writeFormatInfo(mat, n, maskId) {
  const bits = FORMAT_BITS_L[maskId]
  const bitAt = (i) => ((bits >>> i) & 1) === 1 ? 1 : -1

  // Around top-left finder
  for (let i = 0; i <= 5; i++) mat[8][i] = bitAt(14 - i)
  mat[8][7] = bitAt(8)
  mat[8][8] = bitAt(7)
  mat[7][8] = bitAt(6)
  for (let i = 0; i <= 5; i++) mat[5 - i][8] = bitAt(5 - i)

  // Bottom-left & top-right
  for (let i = 0; i <= 6; i++) mat[n - 1 - i][8] = bitAt(14 - i)
  for (let i = 0; i <= 7; i++) mat[8][n - 8 + i] = bitAt(7 - i)
}

function penaltyScore(mat, n) {
  let score = 0
  // Rule 1: consecutive modules in row/col
  for (let r = 0; r < n; r++) {
    let run = 1
    for (let c = 1; c < n; c++) {
      if (mat[r][c] === mat[r][c - 1]) {
        run++
        if (run === 5) score += 3
        else if (run > 5) score += 1
      } else run = 1
    }
  }
  for (let c = 0; c < n; c++) {
    let run = 1
    for (let r = 1; r < n; r++) {
      if (mat[r][c] === mat[r - 1][c]) {
        run++
        if (run === 5) score += 3
        else if (run > 5) score += 1
      } else run = 1
    }
  }
  // Rule 2: 2x2 blocks
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = mat[r][c]
      if (v === mat[r][c + 1] && v === mat[r + 1][c] && v === mat[r + 1][c + 1]) score += 3
    }
  }
  // Rule 4: dark ratio balance
  let dark = 0
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (mat[r][c] === 1) dark++
  const pct = (dark * 100) / (n * n)
  score += Math.floor(Math.abs(pct - 50) / 5) * 10
  return score
}

export function encodeQrMatrix(text) {
  const bytes = Buffer.from(String(text || ''), 'utf8')
  let spec = null
  for (let v = 1; v < VER_TABLE.length; v++) {
    if (bytes.length <= VER_TABLE[v].cap) {
      spec = VER_TABLE[v]
      break
    }
  }
  if (!spec) throw new Error(`QR payload too long (${bytes.length} bytes, max 192)`)

  const codewords = buildCodewords(bytes, spec)
  const { n, mat: baseMat, fn } = createBaseMatrix(spec)

  // Place data bits in zig-zag columns
  let bitIdx = 0
  const totalBits = codewords.length * 8
  for (let col = n - 1; col >= 1; col -= 2) {
    if (col === 6) col = 5 // skip timing column
    const upward = ((n - 1 - col) >> 1) % 2 === 0
    for (let i = 0; i < n; i++) {
      const r = upward ? n - 1 - i : i
      for (let dx = 0; dx < 2; dx++) {
        const c = col - dx
        if (fn[r][c]) continue
        let dark = false
        if (bitIdx < totalBits) {
          const cw = codewords[bitIdx >> 3]
          dark = ((cw >>> (7 - (bitIdx & 7))) & 1) === 1
          bitIdx++
        }
        baseMat[r][c] = dark ? 1 : -1
      }
    }
  }

  // Pick mask with lowest penalty score
  let bestMask = 0
  let bestScore = Infinity
  let bestMat = null
  for (let m = 0; m < 8; m++) {
    const copy = baseMat.map(row => new Int8Array(row))
    const maskFn = MASK_FNS[m]
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!fn[r][c] && maskFn(r, c)) copy[r][c] = -copy[r][c]
      }
    }
    writeFormatInfo(copy, n, m)
    const sc = penaltyScore(copy, n)
    if (sc < bestScore) {
      bestScore = sc
      bestMask = m
      bestMat = copy
    }
  }

  return { size: n, version: spec.v, mask: bestMask, matrix: bestMat }
}

export function makeQrSvg(text, opts = {}) {
  const { size, matrix } = encodeQrMatrix(text)
  const quiet = opts.quiet ?? 3
  const full = size + quiet * 2
  const fg = opts.fg || '#111113'
  const bg = opts.bg || '#ffffff'
  const px = opts.pixelSize || 184

  const paths = []
  for (let r = 0; r < size; r++) {
    let runStart = -1
    for (let c = 0; c <= size; c++) {
      const dark = c < size && matrix[r][c] === 1
      if (dark && runStart < 0) runStart = c
      else if (!dark && runStart >= 0) {
        paths.push(`M${runStart + quiet},${r + quiet}h${c - runStart}v1h-${c - runStart}z`)
        runStart = -1
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" width="${px}" height="${px}" shape-rendering="crispEdges"><rect width="${full}" height="${full}" rx="2" fill="${bg}"/><path d="${paths.join('')}" fill="${fg}"/></svg>`
}
