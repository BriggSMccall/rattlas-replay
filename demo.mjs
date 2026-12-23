import assert from 'node:assert/strict'
import { keys, receipt, source } from './src/example.mjs'
import { verifyReceipt } from './src/replay.mjs'

function decimal(value, places) {
  const s = value.padStart(places + 1, '0')
  return s.slice(0, -places) + '.' + s.slice(-places)
}
const { before, after } = verifyReceipt(receipt, keys, source)
console.log('Rattlas Replay  /  offline fixture  /  USDC to SOL')
console.log('Ed25519 + ML-DSA-44 signatures verified. Rattle source digest matches.')
console.log('Input', decimal(receipt.payload.amountMicros, 6), 'USDC')
console.log('Minimum', decimal(receipt.payload.minOutLamports, 9), 'SOL')
for (const [label, q] of [['Before', before], ['After ', after]]) {
  console.log([label, decimal(q.feeBps, 2) + '%', decimal(q.quoteLamports, 9) + ' SOL',
    q.meetsMinimum ? 'PASS' : 'BELOW MINIMUM'].join('  |  '))
}
const edited = structuredClone(receipt)
edited.payload.afterBps = '120'
assert.throws(() => verifyReceipt(edited, keys, source), /Invalid ed25519/)
console.log('Edited fee (120 bps) rejected. No transaction sent.')
