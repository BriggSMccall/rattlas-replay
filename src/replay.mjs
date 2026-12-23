import { createHash, createPublicKey, verify } from 'node:crypto'

const context = {
  schema: 'rattlas/fee-replay/v1',
  network: 'local',
  pool: 'demo-usdc-sol'
}
const numbers = ['reserveInMicros', 'reserveOutLamports', 'amountMicros',
  'minOutLamports', 'beforeBps', 'afterBps']
const order = [...Object.keys(context), 'sourceSha256', ...numbers]
const algorithms = { ed25519: 64, 'ml-dsa-44': 2420 }
const maxU64 = (1n << 64n) - 1n

export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function fields(obj, names) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) ||
      Reflect.ownKeys(obj).length !== names.length ||
      !names.every(key => Object.hasOwn(obj, key) &&
        Object.hasOwn(Object.getOwnPropertyDescriptor(obj, key), 'value'))) {
    throw Error('Unexpected or missing fields')
  }
}

function validated(payload) {
  fields(payload, order)
  const p = Object.fromEntries(order.map(key => [key, payload[key]]))
  for (const [key, expected] of Object.entries(context)) {
    if (p[key] !== expected) throw Error('Unexpected ' + key)
  }
  if (typeof p.sourceSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(p.sourceSha256)) {
    throw Error('Invalid sourceSha256')
  }
  for (const key of numbers) {
    const value = p[key]
    const max = key.endsWith('Bps') ? 9999n : maxU64
    const min = key.startsWith('reserve') || key === 'amountMicros' ? 1n : 0n
    if (typeof value !== 'string' || !/^(?:0|[1-9][0-9]{0,19})$/.test(value) ||
        BigInt(value) < min || BigInt(value) > max) throw Error('Invalid ' + key)
  }
  return p
}

function encode(p) {
  return Buffer.from(JSON.stringify(order.map(key => p[key])), 'utf8')
}

export function message(payload) {
  return encode(validated(payload))
}

function quotes(p) {
  const x = BigInt(p.reserveInMicros)
  const y = BigInt(p.reserveOutLamports)
  const amount = BigInt(p.amountMicros)
  const minimum = BigInt(p.minOutLamports)
  function quote(feeBps) {
    const fee = amount * BigInt(feeBps) / 10000n
    const net = amount - fee
    const output = y * net / (x + net)
    return {
      feeBps, feeMicros: String(fee), quoteLamports: String(output),
      meetsMinimum: output >= minimum
    }
  }
  return { before: quote(p.beforeBps), after: quote(p.afterBps) }
}

export function replay(payload) {
  return quotes(validated(payload))
}

export function verifyReceipt(receipt, trustedKeys, referenceSource) {
  fields(receipt, ['payload', 'signatures'])
  const p = validated(receipt.payload)
  const bytes = encode(p)
  fields(receipt.signatures, Object.keys(algorithms))
  fields(trustedKeys, Object.keys(algorithms))
  for (const [name, size] of Object.entries(algorithms)) {
    const sig = receipt.signatures[name]
    const pem = trustedKeys[name]
    const invalid = () => Error('Invalid ' + name + ' signature or public key')
    if (typeof sig !== 'string' || sig.length !== 4 * Math.ceil(size / 3) ||
        typeof pem !== 'string' || !pem.startsWith('-----BEGIN PUBLIC KEY-----')) throw invalid()
    const raw = Buffer.from(sig, 'base64')
    if (raw.length !== size || raw.toString('base64') !== sig) throw invalid()
    let key
    try { key = createPublicKey(pem) } catch { throw invalid() }
    if (key.asymmetricKeyType !== name || !verify(null, bytes, key, raw)) throw invalid()
  }
  if (sha256(referenceSource) !== p.sourceSha256) throw Error('Rattle source digest mismatch')
  return quotes(p)
}
