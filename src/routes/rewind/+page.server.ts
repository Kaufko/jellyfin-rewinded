import type { PageServerLoad } from "./$types";
import { loadRewindFeatureConfig } from "$lib/server/rewindFeatureConfig";

export const load: PageServerLoad = async () => {
  return { rewindFeatureConfig: await loadRewindFeatureConfig() };
};
