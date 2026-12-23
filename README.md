<h1 align="center">Rattlas Replay</h1>

<p align="center">
  <strong>Verify a signed fee change. Replay the same swap. Find the exact point where it fails.</strong>
</p>

<p align="center">
  <a href="#quickstart"><img alt="Runs offline" src="https://img.shields.io/badge/runtime-offline-117964?style=flat-square"></a>
  <a href="#quickstart"><img alt="Node.js 24.6 or later" src="https://img.shields.io/badge/Node.js-24.6%2B-315897?style=flat-square"></a>
  <a href="#signed-receipts"><img alt="Ed25519 and ML-DSA-44" src="https://img.shields.io/badge/Ed25519-ML--DSA--44-6645AE?style=flat-square"></a>
  <a href="#rattle-program"><img alt="Rattle target sBPF v3" src="https://img.shields.io/badge/Rattle-sBPF%20v3-9B5420?style=flat-square"></a>
</p>

<p align="center">
  <a href="#quickstart">Quickstart</a> ·
  <a href="#find-the-cutoff">Fee experiment</a> ·
  <a href="#javascript-api">API</a> ·
  <a href="#rattle-program">Rattle</a> ·
  <a href="#network-design">Network design</a> ·
  <a href="#contributing">Contributing</a>
</p>

**A trader wants at least 9.93 SOL for 1,000 USDC.** The pool holds the same reserves in both runs. Only the fee changes. Why does the second quote miss the minimum?

| Pool setting | Trading fee | Quoted output | Margin against the minimum | Decision |
| :--- | ---: | ---: | ---: | :--- |
| Before · 30 bps | 3 USDC | 9.960069810 SOL | +0.030069810 SOL | **Pass** |
| After · 100 bps | 10 USDC | 9.890208693 SOL | −0.039791307 SOL | **Below minimum** |

Rattlas is a proposed execution network for applications written in Rattle. **Replay is the working reference implementation** of one part of that design. It authenticates the inputs, checks the companion Rattle source and calculates both quotes locally. The design gives wallet developers and explorer authors a common set of inputs and expected results.

> [!NOTE]
> The example uses simulated balances. Node.js runs the calculation. The separate Rattle program has a recorded compilation. No funds move, no RPC request leaves the demo, and the repository contains no deployed network or token contract.

## Quickstart

Use **Node.js 24.6 or later** with built-in [ML-DSA support](https://nodejs.org/docs/latest-v24.x/api/crypto.html). The demo and tests ran on Node.js 24.21.0 with OpenSSL 3.5.8. Run these commands from the directory containing [demo.mjs](./demo.mjs). The demo and all 15 JavaScript checks use only built-in modules.

```sh
node demo.mjs
node test.mjs
```

```text
Rattlas Replay  /  offline fixture  /  USDC to SOL
Ed25519 + ML-DSA-44 signatures verified. Rattle source digest matches.
Input 1000.000000 USDC
Minimum 9.930000000 SOL
Before  |  0.30%  |  9.960069810 SOL  |  PASS
After   |  1.00%  |  9.890208693 SOL  |  BELOW MINIMUM
Edited fee (120 bps) rejected. No transaction sent.
```

**Both signatures pass even though the second quote fails.** The signatures authenticate the fee rates and inputs. The trader's minimum decides whether the quote clears. The final line tests a separate case by changing the signed 100 bps to 120 bps in memory. The verifier rejects the edited copy.

The test command finishes with `15 checks passed`. To inspect the data directly, open the [receipt](./examples/receipt.json), [public keys](./examples/public-keys.json) and [Rattle source](./rattle/fee_change.rt).

## Find the cutoff

The signed receipt contains two fee rates. You can also ask a different question using the same pool snapshot. **What is the highest whole basis-point fee the trader could accept?**

| Fee | Quoted SOL | Distance from 9.93 SOL |
| ---: | ---: | ---: |
| 0.60% | 9.930129451 | 129,451 lamports above |
| 0.61% | 9.929131436 | 868,564 lamports below |

One additional basis point changes the decision. To reproduce the boundary, run this in a POSIX shell from the repository root. The script verifies the original receipt first. It then uses the unsigned simulator to vary one input without changing the files.

```sh
node --input-type=module <<'JS'
import { receipt, keys, source } from './src/example.mjs'
import { verifyReceipt, replay } from './src/replay.mjs'

verifyReceipt(receipt, keys, source)
let lastPass
for (let bps = 0; bps < 10_000; bps++) {
  const { after } = replay({ ...receipt.payload, afterBps: String(bps) })
  if (!after.meetsMinimum) {
    if (lastPass) console.log('Last pass', lastPass.feeBps, lastPass.quoteLamports)
    console.log('First miss', after.feeBps, after.quoteLamports)
    break
  }
  lastPass = after
}
JS
```

```text
Last pass 60 9930129451
First miss 61 9929131436
```

### Quote arithmetic

The [model](./src/replay.mjs) starts each run with **1,000,000 USDC** and **10,000 SOL**. It measures USDC in millionths and SOL in lamports. One basis point is 0.01%. Integer arithmetic keeps the decision reproducible at the last lamport.

```text
fee      = floor(amountIn × feeBps / 10000)
netIn    = amountIn − fee
quoteOut = floor(reserveOut × netIn / (reserveIn + netIn))
accept   = quoteOut >= minOut
```

The higher rate reduces the quoted output by **69,861,117 lamports**. The table shows the fee used in each calculation. A declined quote incurs no debit in this model. Both runs read the original reserves, so the first quote has no price impact on the second.

## Signed receipts

The verifier takes three independent inputs. The receipt supplies the signed data. The caller supplies public keys and the exact bytes of the reference source.

```mermaid
flowchart TD
    A["Receipt"] --> B{"Valid fields and context?"}
    B -->|Yes| C["Encode ordered payload"]
    K["Trusted public keys"] --> D{"Both signatures valid?"}
    C --> D
    D -->|Yes| E{"Source digest matches?"}
    S["Local Rattle file"] --> E
    E -->|Yes| F["Calculate both quotes"]
    F --> G["Compare each quote to the minimum"]
    B -->|No| X["Reject receipt"]
    D -->|No| X
    E -->|No| X
```

| Check | Input | What a pass establishes |
| :--- | :--- | :--- |
| Context | `rattlas/fee-replay/v1`, `local`, `demo-usdc-sol` | The input fits the demo's schema and bounds. |
| Ed25519 | 64-byte signature | The receipt verifies under the supplied classical public key. |
| ML-DSA-44 | 2,420-byte signature | The same message verifies under the supplied post-quantum public key. |
| Source | SHA-256 of `rattle/fee_change.rt` | The local file matches the digest inside the signed message. |
| Replay | Two fee rates, one reserve snapshot | The code computes both decisions from the authenticated inputs. |

The signatures cover the **inputs**. The verifier computes the outputs. It never accepts a precomputed pass flag from a receipt.

<details>
<summary><strong>Inspect all ten signed fields and their byte encoding</strong></summary>

This checkout uses a newly created test identity and a reconstructed reference source. Its fingerprints apply only to these files. The file has two top-level fields, `payload` and `signatures`. Here is the complete payload from the checked-in example.

```json
{
  "schema": "rattlas/fee-replay/v1",
  "network": "local",
  "pool": "demo-usdc-sol",
  "sourceSha256": "79428d24653170b9579c22e3e4c7e168f8f9f5d354aa195407f4adfcebaa8f7e",
  "reserveInMicros": "1000000000000",
  "reserveOutLamports": "10000000000000",
  "amountMicros": "1000000000",
  "minOutLamports": "9930000000",
  "beforeBps": "30",
  "afterBps": "100"
}
```

The encoder reads the values in the order listed above and serializes them as a compact UTF-8 JSON array of strings, with no trailing newline. Reordering JSON object keys leaves the signed message unchanged. Changing a value changes the message. This example produces **186 bytes**.

The signature map holds padded Base64 values under `ed25519` and `ml-dsa-44`. Public keys use PEM-encoded SPKI. The file format, integer bounds and exact order are specified in [FORMAT.md](./FORMAT.md).

| Object | SHA-256 |
| :--- | :--- |
| Encoded message | `e4d66953df42805fbac1a5db44eb10757995da0172810a5002be1f2dfe7591a4` |
| Reference source | `79428d24653170b9579c22e3e4c7e168f8f9f5d354aa195407f4adfcebaa8f7e` |
| Receipt file | `3042b3f46c94a4c31cd7623c48ac661d49729cc4e6dffecc41d8720e9e3392c1` |
| Public keys file | `8c625ce5ad259ef273815eb1cf3d9af04423f98f2d525721efb68b4880e8fbf1` |

Reformatting a JSON file can change its file digest while preserving the encoded message. The source check reads exact bytes, including its final newline. These fingerprints help reproduce this checkout. A trusted release needs an independent way to authenticate its keys.

</details>

## JavaScript API

Import the local ES modules directly. Keep the verification call at the point where signed data enters your application.

```js
import { receipt, keys, source } from './src/example.mjs'
import { verifyReceipt } from './src/replay.mjs'

const { before, after } = verifyReceipt(receipt, keys, source)
console.log(before.quoteLamports, after.quoteLamports)
console.log(after.meetsMinimum ? 'ACCEPT' : 'DECLINE')
```

| Export | Result | Use |
| :--- | :--- | :--- |
| `verifyReceipt(receipt, trustedKeys, referenceSource)` | `{ before, after }` or throws | Authenticate the receipt and source before calculating. |
| `replay(payload)` | `{ before, after }` or throws | Explore unsigned scenarios with validated input ranges. |
| `message(payload)` | `Buffer` | Inspect the bytes covered by both signatures. |
| `sha256(bytes)` | Lowercase hex string | Compare a local digest with a known value. |
| `signDemo(payload)` | `{ keys, receipt }` | Generate temporary test identities in [sign-demo.mjs](./src/sign-demo.mjs). |

The first four exports live in [replay.mjs](./src/replay.mjs). Each quote contains three decimal strings, `feeBps`, `feeMicros` and `quoteLamports`, plus a boolean `meetsMinimum`. Keep the strings intact when moving amounts through JSON.

<details>
<summary><strong>Generate a fresh receipt and check signer separation</strong></summary>

Run from the repository root. The helper generates both key pairs in memory. It returns only public keys and signed data.

```sh
node --input-type=module <<'JS'
import assert from 'node:assert/strict'
import { receipt, keys, source } from './src/example.mjs'
import { signDemo } from './src/sign-demo.mjs'
import { verifyReceipt } from './src/replay.mjs'

const local = signDemo({ ...receipt.payload, afterBps: '60' })
const result = verifyReceipt(local.receipt, local.keys, source)
assert.equal(result.after.quoteLamports, '9930129451')
assert.throws(() => verifyReceipt(local.receipt, keys, source), /Invalid ed25519/)
console.log('Fresh signature pair accepted under its own keys only')
JS
```

This signs a local scenario using the JavaScript model. The Rattle file still contains the fixed 30 and 100 bps cases. Its digest identifies the file, irrespective of the scenario you choose to sign.

</details>

## Rattle program

[fee_change.rt](./rattle/fee_change.rt) expresses the same two quotes as a separate Rattle program. Its entry point compares each quote with a fixed expected value, then checks the two minimum-output decisions. The source uses whole USDC because both fees in this particular example are whole numbers. The JavaScript model uses millionths of a USDC across the full fee sweep.

| Return code | Meaning in the source |
| ---: | :--- |
| `0` | Both quotes and both decisions match. |
| `1` or `2` | The old or new quote differs from the expected amount. |
| `3` or `4` | The old quote misses the minimum or the new quote unexpectedly clears it. |

### Reproduce the build

Use the JavaScript loader and WASM from [rattlec v0.4.0](https://github.com/RattleSolana/rattlec/releases/tag/v0.4.0). Place both files in the same directory. The optional [build script](./tools/build.mjs) verifies both tool hashes, compiles twice in separate compiler instances and checks the ELF against the record. The output path must be new.

```sh
node tools/build.mjs /path/to/rattlec fee-change.so
```

To execute this fixed case in an isolated VM, use a Python environment with `solders==0.29.0` installed. The [VM check](./tools/check-vm.py) accepts only the recorded ELF. It creates a temporary local payer inside LiteSVM and runs without RPC or a wallet.

```sh
python tools/check-vm.py fee-change.so
```

| Recorded build | Value |
| :--- | :--- |
| Compiler | `rattlec 0.4.0` |
| Target | sBPF v3 |
| Instruction count | 78 |
| ELF size | 1,640 bytes |
| ELF SHA-256 | `895197ae2eb0d3d51cb827701f77b0b2be09f22460ecbd73505c9712367c85c2` |

A different compiler version can emit a different binary. The signed `sourceSha256` identifies the text file. The ELF digest identifies one compiled output. This repository ships only the source.

> [!IMPORTANT]
> The fixed example compiled twice with identical output and passed in LiteSVM using solders 0.29.0 with 74 compute units. Broader VM parity, independent builds, comparison against a deployed program and formal verification remain open. This file contains no annotated proof obligations. The 15 local tests exercise the JavaScript verifier and calculation.

## Tests and CI

[The workflow](./.github/workflows/replay.yml) runs the same two quickstart commands on pushes and pull requests using Node.js 24.x. It requires read access to the repository and no wallet credentials.

| Checks | Coverage |
| :--- | :--- |
| 1–4 | Exact fees and quotes, an inclusive minimum, all 10,000 whole basis-point rates for this pool, and unchanged fees |
| 5–6 | Reordered fields, modified rate and modified minimum |
| 7–10 | Missing and invalid signatures, exercised separately for each algorithm |
| 11–13 | Altered source, embedded keys, independent signers and a mismatched post-quantum key |
| 14–15 | Wrong network, unsupported schema, unexpected fields, invalid numbers, empty reserves and rate bounds |

<details>
<summary><strong>Full output from the local test run</strong></summary>

```text
ok 1 - Both expected quotes and both fee amounts match the fixture
ok 2 - The output minimum is inclusive
ok 3 - A higher fee cannot increase this quote
ok 4 - Unchanged fee reproduces the same result
ok 5 - Object key order has no effect
ok 6 - Edits to the stated rate or the minimum invalidate the receipt
ok 7 - A missing ed25519 signature is rejected
ok 8 - A mismatched ed25519 signature is rejected
ok 9 - A missing ml-dsa-44 signature is rejected
ok 10 - A mismatched ml-dsa-44 signature is rejected
ok 11 - A different reference source fails the digest check
ok 12 - Public keys belong outside the signed receipt
ok 13 - A fresh local identity verifies only under its own key pair
ok 14 - Wrong network, schema or extra fields are rejected
ok 15 - Amounts and rates are bounded and canonical
15 checks passed
```

</details>

<details>
<summary><strong>Diagnose a failed run</strong></summary>

| Symptom | What to check |
| :--- | :--- |
| Unsupported algorithm or key type | Run `node -p "process.versions"` and confirm that your Node build supports ML-DSA-44. |
| Cannot find a module or file | Start from the full repository root. Preserve the paths under `examples/`, `src/` and `rattle/`. |
| `Unexpected or missing fields` | Check both top-level objects and every field in [FORMAT.md](./FORMAT.md). Store amounts as decimal strings. |
| `Invalid ed25519 signature` or `Invalid ml-dsa-44 signature` | Compare the receipt and trusted keys with the intended release. The verifier stops at the first failure. |
| `Rattle source digest mismatch` | Compare the exact file with the signed digest. Check LF endings and the final newline. |
| `BELOW MINIMUM` in the demo | This is the expected result for the second quote. The receipt itself passed verification. |

</details>

## Trust model

**Who signed the receipt?** A disposable local identity. Both public keys are in this checkout. A person who can replace both the receipt and those keys can present a different consistent example. Applications need a separately authenticated binding between keys and permissions.

**Where did the reserves come from?** The fixture supplies both balances. Neither signature establishes that a live pool held those balances. Independent historical replay would require the original account data, program versions and runtime configuration.

**What does the post-quantum signature cover?** The 186-byte fixture message. Both signatures must verify. This policy applies to the local receipt. Solana transactions, external wallets and any future token retain their own authorization mechanisms.

**Can the receipt be used twice?** Yes. Anyone can repeat an offline calculation. A payment or state update needs a separate authorization format, expiry, a unique request identifier and persistent checks against reuse. Never accept this receipt as a transfer instruction.

**Can the verifier accept arbitrary JSON from a network?** The local example uses `JSON.parse` on a checked-in fixture. Before integrating an external feed, limit input sizes, reject duplicate JSON keys during parsing, pin trusted keys independently and require the expected application context.

---

## Network design

**Proposal.** The sections below describe the broader Rattlas design. The repository currently implements the offline replay described above. A network deployment would require separate runtime, storage, signing and checkpoint services.

The product question is simple. **What changed since my last interaction?** A developer could publish a new release, an operator could change a pool setting, or the market could move. An explorer would preserve those events separately so that a user could isolate the cause.

### Applications and tools

| Component | Proposed responsibility |
| :--- | :--- |
| Studio | Build Rattle programs from pinned sources and dependencies. Run reference operations on both versions before a release. |
| Runtime | Execute a supported sBPF profile with explicit account formats, allowed system calls and compute limits. |
| Explorer | Show source revisions, compiler versions, parameter changes, upgrade authority and receipt history. |
| Verification service | Rebuild releases and record the scope of available tests and formal proofs. |
| Developer Cloud | Provide isolated builds, snapshots and repeatable release comparisons. |
| API and MCP | Let wallets and agents query current rules, quote changes and verification status before requesting a signature. |
| Launchpad | Publish applications, templates, release manifests, permissions and test results in a searchable catalog. |

### A batch from execution to Solana

The proposed pilot uses one sequencer and three independent replay nodes. Each node starts from the same previous snapshot and runs the same ordered inputs using the designated program and runtime versions.

```mermaid
flowchart TD
    A["Sequencer orders signed operations"] --> B["Archive inputs and previous state"]
    B --> C["Three nodes replay the batch"]
    C --> D{"All three agree?"}
    D -->|No or unavailable| E["Hold publication and retain evidence"]
    D -->|Yes| F["Nodes sign the batch header"]
    F --> G["Publish batch number and header hash on Solana"]
    F --> H["Archive signed header and receipt paths"]
    G --> I["Explorer checks finalized record"]
    H --> I
```

Unanimity makes the pilot easy to inspect. It also makes confirmation dependent on all three nodes being available. The sequencer controls order and can delay inclusion. These are explicit trust assumptions for the pilot.

A proposed batch header would bind the sequence number, prior header, operation root, receipt root, resulting state root, runtime version and archive digest. The full signatures and replay data would remain in the archive.

| Explorer status | Evidence a reader would need |
| :--- | :--- |
| Executed | A receipt tied to the operation, input state and rule version |
| Replayed | Matching results and authenticated signatures from the required nodes |
| Checkpoint finalized | A finalized Solana record matching the batch number and header digest |
| Receipt included | A valid inclusion path from the receipt to the committed receipt root |
| Independently reproduced | The archived inputs, prior state and exact execution environment, plus a matching local result |

Publishing the header hash anchors a particular commitment. Correct execution remains a separate question. If the archive is missing, the explorer should still display available inclusion evidence and mark full replay unavailable.

### Keys, releases and proof scope

A network account would register two public keys. Actions would bind the network, application, operation, version, limits, request identifier and expiry. A release would also bind the source revision, dependencies, compiler, executable digest and declared properties. Key rotation would require the current pair or a preconfigured recovery pair with an activation delay.

The explorer would report each kind of evidence independently. A source match answers which bytes were built. A replay answers how a program behaved on specific inputs. A model proof addresses a named property under stated assumptions. Connecting that property to a deployed binary requires additional evidence.

## Token and service credits

**Proposed utility for `$RATTLAS` on Solana.** The design keeps public reports and local receipt verification free. Developers could fund metered builds, computation, snapshot retention and API access with service credits. An application could sponsor usage within a spending limit.

For a proposed Pump.fun launch, a payment service would quote the credit amount in advance, check the finalized transfer against the expected mint, recipient, amount and order, and credit each qualifying transfer instruction once. Credits would be nontransferable and usable only for services. The design requires no asset bridge for this billing flow.

<details>
<summary><strong>Proposed use of creator fees</strong></summary>

The allocation applies only to creator fees actually received. It is a funding proposal. No fee collection or distribution code is included here.

| Share | Use |
| ---: | :--- |
| 50% | Test nodes, RPC, storage and access to replay archives |
| 30% | Developer credits for public builds and verification jobs |
| 20% | Independent review of the implementation, signature integration and key recovery |

The demo has no token gate, payment address, mint or wallet integration.

</details>

## Engineering milestones

| Work item | Acceptance criterion |
| :--- | :--- |
| **Complete · Local replay** | Verify both signatures, reproduce both quotes and reject edited input. |
| **Complete · Rattle compilation** | Record a successful sBPF build of the fixed reference program. |
| **Open · VM parity** | Extend the passing fixed-vector VM check to fractional fees with matched units and rounding. |
| **Open · Reproducible release** | Two independent builds from pinned inputs produce the same binary digest. |
| **Open · Account authorization** | Exercise key registration, rotation, recovery, request expiry and duplicate rejection. |
| **Open · Devnet checkpoint** | Three nodes agree, an independent client verifies inclusion against Solana devnet, and a missing archive is reported explicitly. |
| **Open · Developer integration** | An external team publishes a test application and a wallet or agent reports a rule change before signing. |

## Repository guide

| File | Purpose |
| :--- | :--- |
| [demo.mjs](./demo.mjs) | Runs the reference case and one negative control. |
| [test.mjs](./test.mjs) | Exercises the verifier and integer model. |
| [FORMAT.md](./FORMAT.md) | Defines the receipt, wire encoding and quote arithmetic. |
| [src/replay.mjs](./src/replay.mjs) | Validates inputs, encodes messages, verifies signatures and calculates quotes. |
| [src/example.mjs](./src/example.mjs) | Loads fixture files relative to the module. |
| [src/sign-demo.mjs](./src/sign-demo.mjs) | Creates throwaway test identities. |
| [examples/receipt.json](./examples/receipt.json) · [public-keys.json](./examples/public-keys.json) | Provide the signed input and public test keys. |
| [rattle/fee_change.rt](./rattle/fee_change.rt) | Contains the separate fixed Rattle vector. |
| [.github/workflows/replay.yml](./.github/workflows/replay.yml) | Runs the demo and suite in GitHub Actions. |

## Contributing

Useful contributions include a pinned VM runner, cross-language receipt fixtures and rounding tests for additional reserve sizes. For a behavior change, include the input, expected result in base units and a regression test. Run both quickstart commands before sending a pull request.

For a reproducibility issue, include the commit, OS, Node and OpenSSL versions, failing command and first error. Use synthetic inputs. Keep private keys, seed phrases, tokens and private RPC URLs out of issues, logs and commits.

### References

- [Rattle and AnTT](https://github.com/anthropics/rattle) · Research language and proof tooling.
- [rattlec](https://github.com/RattleSolana/rattlec) · Solana compiler, proof scope and build examples.
- [NIST FIPS 204](https://csrc.nist.gov/pubs/fips/204/final) · ML-DSA signature standard.
- [Node.js cryptography](https://nodejs.org/docs/latest-v24.x/api/crypto.html) · Signature verification and key generation.
- [Solana transaction structure](https://solana.com/docs/core/transactions/transaction-structure) · Native transaction signatures and message format.

Rattlas is an independent project. This checkout does not include a license file.
