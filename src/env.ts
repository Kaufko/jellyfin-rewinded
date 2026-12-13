import { defineEnvVars } from "@sveltejs/kit/env";

export const variables = defineEnvVars({
  JELLYFIN_API_KEY: { schema: (value) => value },
  JELLYFIN_SERVER_URL: { schema: (value) => value },
  PUBLIC_JELLYFIN_SERVER_URL: { schema: (value) => value },
  JELLYFIN_REWIND_DATA_DIR: { schema: (value) => value },
});
