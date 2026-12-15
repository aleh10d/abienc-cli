import test from "node:test";
import assert from "node:assert/strict";

import { encodeCalldata, encodeParams, findFunction, parseAbi, selectorFor } from "../src/abi.ts";

const ERC20 = [
  {
    type: "function",
    name: "transfer",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "owner", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
];

const HOLDER = "d8da6bf26964af9d7eed9e03e53415d37aa96045";

function word(value: bigint): string {
  return value.toString(16).padStart(64, "0");
}

test("derives well known selectors", () => {
  assert.equal(selectorFor("transfer(address,uint256)"), "a9059cbb");
  assert.equal(selectorFor("balanceOf(address)"), "70a08231");
});

test("encodes a uint256 into one word", () => {
  assert.equal(encodeParams(["uint256"], ["100"]), word(100n));
});

test("sign extends a negative int256", () => {
  assert.equal(encodeParams(["int256"], ["-1"]), "f".repeat(64));
  assert.equal(encodeParams(["int256"], ["-2"]), "f".repeat(63) + "e");
});

test("left pads an address", () => {
  assert.equal(encodeParams(["address"], [`0x${HOLDER}`]), "0".repeat(24) + HOLDER);
});

test("builds transfer calldata", () => {
  const calldata = encodeCalldata(ERC20, "transfer", [`0x${HOLDER}`, "100"]);
  assert.equal(calldata.slice(0, 10), "0xa9059cbb");
  assert.equal(calldata.length, 10 + 64 * 2);
  assert.ok(calldata.endsWith(word(100n)));
});

test("writes dynamic strings into the tail", () => {
  const encoded = encodeParams(["string"], ["hi"]);
  assert.equal(encoded.length, 64 * 3);
  assert.equal(encoded.slice(0, 64), word(32n));
  assert.equal(encoded.slice(64, 128), word(2n));
  assert.equal(encoded.slice(128, 192), "6869".padEnd(64, "0"));
});

test("rejects out of range and mismatched input", () => {
  assert.throws(() => encodeParams(["uint256"], []), /expected 1 arguments/);
  assert.throws(() => encodeParams(["uint256"], ["-5"]), /uint256 out of range/);
  assert.throws(() => findFunction(ERC20, "transfer", 1), /expects 2 arguments/);
  assert.throws(() => parseAbi("{\"nope\":1}"), /abi must be a JSON array/);
});
