// Client-side Jellyfin server URL - read from VITE_JELLYFIN_SERVER_URL at build time
// Falls back to empty string if not set (server-side code uses $app/env/private instead)
export const JELLYFIN_SERVER_URL = import.meta.env.VITE_JELLYFIN_SERVER_URL ?? "";
export const PLAYBACK_REPORTING_PLUGIN_ID =
  "5c53438191a343cb907a35aa02eb9d2c";
