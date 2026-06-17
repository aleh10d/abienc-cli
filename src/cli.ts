import { encodeCalldata, encodeParams, findFunction, parseAbi } from "./abi.ts";
import { loadAbi } from "./fetchAbi.ts";

const USAGE = "usage: abienc <abi-file-or-url> <function> [--args v1,v2] [--selector 0xdeadbeef] [--json]";

export interface CliOptions {
  positional: string[];
  args: string;
  selector: string;
  json: boolean;
  help: boolean;
}

export function parseArgv(argv: string[]): CliOptions {
  const options: CliOptions = { positional: [], args: "", selector: "", json: false, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--args") {
      options.args = argv[index + 1] ?? "";
      index += 1;
    } else if (token === "--selector") {
      options.selector = argv[index + 1] ?? "";
      index += 1;
    } else if (token === "--json") {
      options.json = true;
    } else if (token === "--help" || token === "-h") {
      options.help = true;
    } else {
      options.positional.push(token);
    }
  }
  return options;
}

function buildCalldata(abiText: string, name: string, values: string[], selector: string): string {
  const abi = parseAbi(abiText);
  if (selector.length === 0) {
    return encodeCalldata(abi, name, values);
  }
  const prefix = selector.replace(/^0x/i, "").toLowerCase();
  if (!/^[0-9a-f]{8}$/.test(prefix)) {
    throw new Error(`invalid selector: ${selector}`);
  }
  const entry = findFunction(abi, name, values.length);
  const types = (entry.inputs ?? []).map((input) => input.type);
  return `0x${prefix}${encodeParams(types, values)}`;
}

export async function main(argv: string[]): Promise<number> {
  const options = parseArgv(argv);
  if (options.help || options.positional.length < 2) {
    console.log(USAGE);
    return options.help ? 0 : 2;
  }
  const source = options.positional[0];
  const fnName = options.positional[1];
  const values = options.args.length > 0 ? options.args.split(",").map((item) => item.trim()) : [];
  try {
    const abiText = await loadAbi(source);
    const calldata = buildCalldata(abiText, fnName, values, options.selector);
    if (options.json) {
      console.log(JSON.stringify({ function: fnName, calldata }, null, 2));
    } else {
      console.log(calldata);
    }
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`abienc: ${message}`);
    return 1;
  }
}

main(process.argv.slice(2)).then((code) => {
  process.exitCode = code;
});
