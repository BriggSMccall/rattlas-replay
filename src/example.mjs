import { readFileSync } from 'node:fs'

function read(file) {
  return readFileSync(new URL('../' + file, import.meta.url))
}

export const source = read('rattle/fee_change.rt')
export const receipt = JSON.parse(read('examples/receipt.json'))
export const keys = JSON.parse(read('examples/public-keys.json'))
