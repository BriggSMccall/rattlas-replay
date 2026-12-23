# Rattlas Replay v1

The local receipt is a UTF-8 JSON object with exactly two fields, `payload` and
`signatures`. Load trusted public keys separately. Reject duplicate names when
parsing untrusted JSON. The fixture loader assumes checked-in files.

## Signed bytes

Use the following order irrespective of object insertion order. Every value is a
string. Numbers are unsigned canonical base-10 integers with no leading zeroes
except the single digit zero. The maximum u64 is 18446744073709551615.

| Position | Field | Value or range |
| ---: | --- | --- |
| 1 | schema | `rattlas/fee-replay/v1` |
| 2 | network | `local` |
| 3 | pool | `demo-usdc-sol` |
| 4 | sourceSha256 | 64 lowercase hex characters, SHA-256 of exact Rattle file bytes including final LF |
| 5 | reserveInMicros | 1 through u64 maximum, in millionths of USDC |
| 6 | reserveOutLamports | 1 through u64 maximum, in billionths of SOL |
| 7 | amountMicros | 1 through u64 maximum |
| 8 | minOutLamports | 0 through u64 maximum |
| 9 | beforeBps | 0 through 9999 |
| 10 | afterBps | 0 through 9999 |

Encode the ten values as a compact JSON array with UTF-8 encoding, no BOM,
whitespace or final newline. No extra fields are permitted. Both algorithms
sign these identical bytes directly using the default empty context.

## Authentication

The signature map contains exactly `ed25519` and `ml-dsa-44` with standard
padded Base64 values of 64 and 2420 decoded bytes respectively. Trusted keys
use the same names with SPKI public keys in PEM. Check the key types, both
signatures and the signed source digest before replay. A signature authenticates
inputs under the chosen key pair. It grants no transfer authority.

## Arithmetic

Evaluate each fee rate independently against the original reserves. Use
arbitrary precision unsigned intermediates. Each division rounds down.

```text
feeMicros = amountMicros * feeBps / 10000
net = amountMicros - feeMicros
quoteLamports = reserveOutLamports * net / (reserveInMicros + net)
meetsMinimum = quoteLamports >= minOutLamports
```

Return `before` and `after` with decimal strings for feeBps, feeMicros and
quoteLamports, and a boolean for meetsMinimum. Neither run changes balances.
