import { generateKeyPairSync, sign } from 'node:crypto'
import { message } from './replay.mjs'

// Offline fixtures only. Neither private key is exported or written to disk.
export function signDemo(payload) {
  const snapshot = structuredClone(payload)
  const bytes = message(snapshot)
  const keys = {}
  const signatures = {}
  for (const name of ['ed25519', 'ml-dsa-44']) {
    const { publicKey, privateKey } = generateKeyPairSync(name)
    keys[name] = publicKey.export({ type: 'spki', format: 'pem' })
    signatures[name] = sign(null, bytes, privateKey).toString('base64')
  }
  return { keys, receipt: { payload: snapshot, signatures } }
}
