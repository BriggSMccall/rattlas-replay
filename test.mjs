import assert from 'node:assert/strict'
import { receipt, source, keys } from './src/example.mjs'
import { message, sha256, verifyReceipt, replay } from './src/replay.mjs'
import { signDemo } from './src/sign-demo.mjs'

let count = 0
function check(name, run) {
  run()
  console.log('ok ' + (++count) + ' - ' + name)
}
const p = receipt.payload
const verify = (r = receipt, k = keys, s = source) => verifyReceipt(r, k, s)
const withPayload = edits => ({ ...receipt, payload: { ...p, ...edits } })
check('Both expected quotes and both fee amounts match the fixture', () => {
  assert.equal(sha256(source), p.sourceSha256)
  assert.equal(message(p).length, 186)
  assert.deepEqual(verify(), {
    before: { feeBps: '30', feeMicros: '3000000', quoteLamports: '9960069810', meetsMinimum: true },
    after: { feeBps: '100', feeMicros: '10000000', quoteLamports: '9890208693', meetsMinimum: false }
  })
})
check('The output minimum is inclusive', () => {
  const at = minOutLamports => replay({ ...p, minOutLamports }).after.meetsMinimum
  assert.equal(at('9890208693'), true)
  assert.equal(at('9890208694'), false)
})
check('A higher fee cannot increase this quote', () => {
  let prev = BigInt(p.reserveOutLamports)
  for (let bps = 0; bps < 10000; bps++) {
    const { after } = replay({ ...p, afterBps: String(bps) })
    assert.ok(BigInt(after.quoteLamports) <= prev)
    assert.equal(after.meetsMinimum, bps <= 60)
    if (bps === 60) assert.equal(after.quoteLamports, '9930129451')
    if (bps === 61) assert.equal(after.quoteLamports, '9929131436')
    prev = BigInt(after.quoteLamports)
  }
})
check('Unchanged fee reproduces the same result', () => {
  const { before, after } = replay({ ...p, afterBps: p.beforeBps })
  assert.deepEqual(before, after)
})
check('Object key order has no effect', () => {
  const payload = Object.fromEntries(Object.entries(p).reverse())
  assert.deepEqual(message(payload), message(p))
  assert.deepEqual(verify({ ...receipt, payload }), verify())
})
check('Edits to the stated rate or the minimum invalidate the receipt', () => {
  for (const edit of [{ afterBps: '120' }, { minOutLamports: '0' }]) {
    assert.throws(() => verify(withPayload(edit)), /Invalid ed25519/)
  }
})
for (const name of ['ed25519', 'ml-dsa-44']) {
  check('A missing ' + name + ' signature is rejected', () => {
    const edited = structuredClone(receipt)
    delete edited.signatures[name]
    assert.throws(() => verify(edited), /Unexpected or missing fields/)
  })
  check('A mismatched ' + name + ' signature is rejected', () => {
    const edited = structuredClone(receipt)
    const raw = Buffer.from(receipt.signatures[name], 'base64')
    raw[0] ^= 1
    for (const v of [raw.toString('base64'), '', receipt.signatures[name] + ' ']) {
      edited.signatures[name] = v
      assert.throws(() => verify(edited), new RegExp('Invalid ' + name))
    }
  })
}
check('A different reference source fails the digest check', () => {
  assert.throws(() => verify(receipt, keys, source.subarray(0, -1)), /digest mismatch/)
})
check('Public keys belong outside the signed receipt', () => {
  assert.throws(() => verify({ ...receipt, keys }), /Unexpected or missing fields/)
})
check('A fresh local identity verifies only under its own key pair', () => {
  const local = signDemo({ ...p, afterBps: '60' })
  assert.equal(verify(local.receipt, local.keys).after.quoteLamports, '9930129451')
  assert.throws(() => verify(local.receipt), /Invalid ed25519/)
  assert.throws(() => verify(receipt, { ...keys, 'ml-dsa-44': local.keys['ml-dsa-44'] }),
    /Invalid ml-dsa-44/)
})
check('Wrong network, schema or extra fields are rejected', () => {
  for (const edit of [{ network: 'mainnet' }, { schema: 'v0' }, { pool: 'other' },
    { meetsMinimum: true }, { sourceSha256: 'abc' }]) {
    assert.throws(() => verify(withPayload(edit)), /Unexpected|Invalid source/)
  }
  assert.throws(() => verify({ ...receipt, signatures: { ...receipt.signatures, other: '' } }))
})
check('Amounts and rates are bounded and canonical', () => {
  for (const name of ['amountMicros', 'reserveInMicros', 'reserveOutLamports', 'minOutLamports',
    'beforeBps', 'afterBps']) {
    for (const value of ['18446744073709551616', '-1', '+1', '00', ' 1', '1.0', '1e2', 1, null]) {
      assert.throws(() => replay({ ...p, [name]: value }), /Invalid/)
    }
    if (name.endsWith('Bps')) assert.throws(() => replay({ ...p, [name]: '10000' }))
    else if (name !== 'minOutLamports') assert.throws(() => replay({ ...p, [name]: '0' }))
  }
  assert.equal(replay({ ...p, amountMicros: '333', afterBps: '30' }).after.feeMicros, '0')
  assert.equal(replay({ ...p, amountMicros: '334', afterBps: '30' }).after.feeMicros, '1')
})
assert.equal(count, 15)
console.log(count + ' checks passed')
