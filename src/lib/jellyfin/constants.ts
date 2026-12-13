// Client-side Jellyfin server URL - read from JELLYFIN_SERVER_URL at runtime
// Falls back to VITE_JELLYFIN_SERVER_URL for development, or empty string if not set
export const JELLYFIN_SERVER_URL = import.meta.env.PUBLIC_JELLYFIN_SERVER_URL ?? import.meta.env.VITE_JELLYFIN_SERVER_URL ?? "";
export const PLAYBACK_REPORTING_PLUGIN_ID =
  "5c53438191a343cb907a35aa02eb9d2c";
