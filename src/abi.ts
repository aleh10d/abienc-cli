export interface AbiInput {
  name: string;
  type: string;
}

export interface AbiEntry {
  type: string;
  name?: string;
  inputs?: AbiInput[];
  stateMutability?: string;
}

export interface EncodedValue {
  dynamic: boolean;
  hex: string;
}

const MASK_64 = (1n << 64n) - 1n;
const MASK_256 = (1n << 256n) - 1n;

const ROUND_CONSTANTS: bigint[] = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];

const ROTATION_OFFSETS: bigint[] = [
  1n, 3n, 6n, 10n, 15n, 21n, 28n, 36n, 45n, 55n, 2n, 14n,
  27n, 41n, 56n, 8n, 25n, 43n, 62n, 18n, 39n, 61n, 20n, 44n,
];

function rotateLeft(value: bigint, shift: bigint): bigint {
  return ((value << shift) | (value >> (64n - shift))) & MASK_64;
}

function permute(state: bigint[]): void {
  for (let round = 0; round < 24; round += 1) {
    const columns: bigint[] = [];
    for (let x = 0; x < 5; x += 1) {
      columns[x] = state[x] ^ state[x + 5] ^ state[x + 10] ^ state[x + 15] ^ state[x + 20];
    }
    for (let x = 0; x < 5; x += 1) {
      const delta = columns[(x + 4) % 5] ^ rotateLeft(columns[(x + 1) % 5], 1n);
      for (let y = 0; y < 25; y += 5) {
        state[x + y] ^= delta;
      }
    }
    let px = 1;
    let py = 0;
    let carried = state[1];
    for (let step = 0; step < 24; step += 1) {
      const nx = py;
      const ny = (2 * px + 3 * py) % 5;
      const next = state[nx + 5 * ny];
      state[nx + 5 * ny] = rotateLeft(carried, ROTATION_OFFSETS[step]);
      carried = next;
      px = nx;
      py = ny;
    }
    for (let y = 0; y < 25; y += 5) {
      const row = state.slice(y, y + 5);
      for (let x = 0; x < 5; x += 1) {
        state[y + x] = row[x] ^ (~row[(x + 1) % 5] & MASK_64 & row[(x + 2) % 5]);
      }
    }
    state[0] ^= ROUND_CONSTANTS[round];
  }
}

export function keccak256(input: Uint8Array): Uint8Array {
  const rate = 136;
  const state: bigint[] = new Array(25).fill(0n);
  const padded = new Uint8Array(Math.ceil((input.length + 1) / rate) * rate);
  padded.set(input);
  padded[input.length] ^= 0x01;
  padded[padded.length - 1] ^= 0x80;
  for (let offset = 0; offset < padded.length; offset += rate) {
    for (let lane = 0; lane < rate / 8; lane += 1) {
      let value = 0n;
      for (let byte = 7; byte >= 0; byte -= 1) {
        value = (value << 8n) | BigInt(padded[offset + lane * 8 + byte]);
      }
      state[lane] ^= value;
    }
    permute(state);
  }
  const digest = new Uint8Array(32);
  for (let lane = 0; lane < 4; lane += 1) {
    let value = state[lane];
    for (let byte = 0; byte < 8; byte += 1) {
      digest[lane * 8 + byte] = Number(value & 0xffn);
      value >>= 8n;
    }
  }
  return digest;
}

export function selectorFor(signature: string): string {
  const digest = keccak256(new TextEncoder().encode(signature));
  return Buffer.from(digest.slice(0, 4)).toString("hex");
}

function stripPrefix(value: string): string {
  const trimmed = value.trim();
  return trimmed.startsWith("0x") || trimmed.startsWith("0X") ? trimmed.slice(2) : trimmed;
}

function padLeft(hex: string): string {
  return hex.padStart(64, "0");
}

function padRight(hex: string): string {
  const target = Math.ceil(hex.length / 64) * 64;
  return hex.padEnd(target, "0");
}

function encodeUnsigned(raw: string): string {
  const value = BigInt(raw);
  if (value < 0n || value > MASK_256) {
    throw new Error(`uint256 out of range: ${raw}`);
  }
  return padLeft(value.toString(16));
}

function encodeSigned(raw: string): string {
  const value = BigInt(raw);
  if (value < -(1n << 255n) || value > (1n << 255n) - 1n) {
    throw new Error(`int256 out of range: ${raw}`);
  }
  return padLeft(((value + MASK_256 + 1n) & MASK_256).toString(16));
}

function encodeLengthPrefixed(data: string): string {
  return padLeft((data.length / 2).toString(16)) + padRight(data);
}

export function encodeValue(type: string, raw: string): EncodedValue {
  if (type === "string") {
    return { dynamic: true, hex: encodeLengthPrefixed(Buffer.from(raw, "utf8").toString("hex")) };
  }
  if (type === "bytes") {
    const data = stripPrefix(raw).toLowerCase();
    if (!/^([0-9a-f]{2})*$/.test(data)) {
      throw new Error(`invalid hex payload for bytes: ${raw}`);
    }
    return { dynamic: true, hex: encodeLengthPrefixed(data) };
  }
  if (type === "address") {
    const body = stripPrefix(raw).toLowerCase();
    if (!/^[0-9a-f]{40}$/.test(body)) {
      throw new Error(`invalid address: ${raw}`);
    }
    return { dynamic: false, hex: padLeft(body) };
  }
  if (type === "bool") {
    const normalized = raw.trim().toLowerCase();
    if (normalized !== "true" && normalized !== "false" && normalized !== "1" && normalized !== "0") {
      throw new Error(`invalid bool: ${raw}`);
    }
    const flag = normalized === "true" || normalized === "1" ? "1" : "0";
    return { dynamic: false, hex: padLeft(flag) };
  }
  const fixedBytes = /^bytes(\d+)$/.exec(type);
  if (fixedBytes) {
    const size = Number(fixedBytes[1]);
    const body = stripPrefix(raw).toLowerCase();
    if (body.length !== size * 2 || !/^[0-9a-f]*$/.test(body)) {
      throw new Error(`invalid bytes${size} value: ${raw}`);
    }
    return { dynamic: false, hex: padRight(body) };
  }
  if (/^uint\d*$/.test(type)) {
    return { dynamic: false, hex: encodeUnsigned(raw) };
  }
  if (/^int\d*$/.test(type)) {
    return { dynamic: false, hex: encodeSigned(raw) };
  }
  throw new Error(`unsupported abi type: ${type}`);
}

export function encodeParams(types: string[], values: string[]): string {
  if (types.length !== values.length) {
    throw new Error(`expected ${types.length} arguments, received ${values.length}`);
  }
  const encoded = types.map((type, index) => encodeValue(type, values[index]));
  const headSize = encoded.reduce((total, item) => total + (item.dynamic ? 32 : item.hex.length / 2), 0);
  let head = "";
  let tail = "";
  encoded.forEach((item) => {
    if (item.dynamic) {
      head += padLeft((headSize + tail.length / 2).toString(16));
      tail += item.hex;
    } else {
      head += item.hex;
    }
  });
  return head + tail;
}

export function parseAbi(text: string): AbiEntry[] {
  const parsed: unknown = JSON.parse(text);
  const entries = Array.isArray(parsed) ? parsed : (parsed as { abi?: unknown }).abi;
  if (!Array.isArray(entries)) {
    throw new Error("abi must be a JSON array or an object with an abi array");
  }
  return entries as AbiEntry[];
}

export function signature(entry: AbiEntry): string {
  const inputs = entry.inputs ?? [];
  return `${entry.name ?? ""}(${inputs.map((input) => input.type).join(",")})`;
}

export function findFunction(abi: AbiEntry[], name: string, arity: number): AbiEntry {
  const candidates = abi.filter((entry) => entry.type === "function" && entry.name === name);
  if (candidates.length === 0) {
    throw new Error(`function not found in abi: ${name}`);
  }
  const matching = candidates.filter((entry) => (entry.inputs ?? []).length === arity);
  if (matching.length === 0) {
    const expected = candidates.map((entry) => (entry.inputs ?? []).length).join(" or ");
    throw new Error(`function ${name} expects ${expected} arguments, received ${arity}`);
  }
  if (matching.length > 1) {
    throw new Error(`ambiguous function ${name}: ${candidates.map(signature).join(", ")}`);
  }
  return matching[0];
}

export function encodeCalldata(abi: AbiEntry[], name: string, args: string[]): string {
  const entry = findFunction(abi, name, args.length);
  const types = (entry.inputs ?? []).map((input) => input.type);
  return `0x${selectorFor(signature(entry))}${encodeParams(types, args)}`;
}
