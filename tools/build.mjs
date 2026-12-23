import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { sha256 } from '../src/replay.mjs'
import { source } from '../src/example.mjs'

const dir = process.argv[2]
if (!dir) throw Error('Usage: node tools/build.mjs <rattlec-directory> [output.so]')
const js = readFileSync(resolve(dir, 'rattlec.js'))
const wasm = readFileSync(resolve(dir, 'rattlec.wasm'))
assert.equal(sha256(js), '85c5d8420e33634185c93bf9b525c3c87587beeddba2e121a76645c4bb7332fc')
assert.equal(sha256(wasm), '966e07bbbdded303cd3e7b3b1495779c54e550058b30be5aab54b2d745063fc4')
const { loadCompiler } = await import('data:text/javascript;base64,' + js.toString('base64'))

async function compile() {
  const compiler = await loadCompiler(wasm)
  const result = compiler.compile(source.toString('utf8'))
  if (!result.ok) throw Error(result.error)
  assert.equal(result.instructions, 78)
  return Buffer.from(result.so)
}
const elf = await compile()
assert.deepEqual(elf, await compile())
assert.equal(elf.readUInt32LE(48), 3)
assert.equal(elf.length, 1640)
assert.equal(sha256(elf), '895197ae2eb0d3d51cb827701f77b0b2be09f22460ecbd73505c9712367c85c2')
console.log('Matching sBPF v3 builds, 78 instructions, 1640 bytes, SHA-256', sha256(elf))
if (process.argv[3]) writeFileSync(process.argv[3], elf, { flag: 'wx' })
