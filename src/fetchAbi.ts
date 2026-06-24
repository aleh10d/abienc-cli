import { readFile } from "node:fs/promises";

const URL_PATTERN = /^https?:\/\//i;

export async function loadAbi(source: string): Promise<string> {
  if (URL_PATTERN.test(source)) {
    const response = await fetch(source);
    if (!response.ok) {
      throw new Error(`abi request failed: ${response.status} ${response.statusText}`);
    }
    return await response.text();
  }
  return await readFile(source, "utf8");
}
