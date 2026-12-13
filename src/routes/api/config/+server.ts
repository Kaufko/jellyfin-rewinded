import {
  JELLYFIN_SERVER_URL,
  PUBLIC_JELLYFIN_SERVER_URL,
} from "$app/env/private";
import { json, type RequestHandler } from "@sveltejs/kit";

export const prerender = false;

export const GET: RequestHandler = () => {
  const jellyfinServerUrl = PUBLIC_JELLYFIN_SERVER_URL?.trim() ||
    JELLYFIN_SERVER_URL?.trim() || "";

  return json(
    { jellyfinServerUrl },
    { headers: { "Cache-Control": "no-store" } },
  );
};
