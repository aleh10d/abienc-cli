# abienc-cli

Turn a JSON ABI plus a list of arguments into ready-to-send EVM calldata. Selectors are derived locally with an embedded Keccak-256, so encoding works offline; pass an ABI URL and the tool fetches it over HTTP instead.

## Quick start

```
git clone https://github.com/aleh10d/abienc-cli
cd abienc-cli
node --experimental-strip-types src/cli.ts erc20.json transfer --args 0xd8da6bf26964af9d7eed9e03e53415d37aa96045,100
```

The output is one hex string:

```
0xa9059cbb000000000000000000000000d8da6bf26964af9d7eed9e03e53415d37aa960450000000000000000000000000000000000000000000000000000000000000064
```

## Flags

| flag | value | notes |
| --- | --- | --- |
| `--args` | `v1,v2,...` | Argument values in ABI order, split on commas. |
| `--selector` | `0xdeadbeef` | Skips hashing and uses the given 4-byte selector. |
| `--json` | none | Emits `{ "function", "calldata" }` instead of bare hex. |
| `--help` | none | Prints the usage line. |

## Supported types

`uint<M>`, `int<M>`, `address`, `bool`, `bytes<M>`, `bytes` and `string`. Dynamic values are placed in the tail with a 32-byte offset word; static values fill the head. Arrays and tuples are rejected with a clear error rather than encoded incorrectly.

## Exit codes

| code | meaning |
| --- | --- |
| 0 | calldata printed |
| 1 | ABI lookup, parsing, or encoding failure |
| 2 | missing arguments, or `--help` without a target |

## Tests

```
node --experimental-strip-types --test tests/
```

The suite checks known selectors (`transfer`, `balanceOf`), head and tail offsets for dynamic values, and the argument-count guards.
