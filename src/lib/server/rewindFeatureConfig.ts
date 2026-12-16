import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseRewindFeatureConfig } from "$lib/rewindFeatureConfig";

export async function loadRewindFeatureConfig() {
  const configPath = resolve(process.cwd(), "rewind-features.json");
  const contents = await readFile(configPath, "utf8");
  let config: unknown;
  try {
    config = JSON.parse(contents);
  } catch (error) {
    throw new Error("rewind-features.json must contain valid JSON.", {
      cause: error,
    });
  }

  return parseRewindFeatureConfig(config);
}
