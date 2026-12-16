import { randomUUID } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { json, type RequestHandler } from "@sveltejs/kit";
import { JELLYFIN_REWIND_DATA_DIR } from "$app/env/private";
import {
  JellyfinProxyError,
} from "$lib/server/jellyfin";
import { generateServerRewind } from "$lib/server/rewind";

function getReportDirectory() {
  return resolve(
    JELLYFIN_REWIND_DATA_DIR?.trim() || "data/rewind-reports",
  );
}

export const POST: RequestHandler = async ({ request }) => {
  try {
    const authorization = request.headers.get("authorization");
    if (!authorization) {
      throw new JellyfinProxyError("Sign in to Jellyfin first.", 401);
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new JellyfinProxyError(
        "The rewind generation request must be valid JSON.",
        400,
      );
    }
    if (
      !body ||
      typeof body !== "object" ||
      !("year" in body) ||
      typeof body.year !== "number" ||
      !Number.isInteger(body.year)
    ) {
      throw new JellyfinProxyError("A valid report year is required.", 400);
    }
    const currentYear = new Date().getFullYear();
    if (body.year < 2000 || body.year > currentYear) {
      throw new JellyfinProxyError(
        `The report year must be between 2000 and ${currentYear}.`,
        400,
      );
    }

    const reportYear = body.year;
    const encoder = new TextEncoder();
    let isOpen = true;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const send = (record: unknown) => {
          if (isOpen) controller.enqueue(
            encoder.encode(`${JSON.stringify(record)}\n`),
          );
        };

        void (async () => {
          try {
            send({ type: "status", message: "Validating Jellyfin session" });
            const report = await generateServerRewind({
              authorization,
              year: reportYear,
              onProgress: (_progress, message) => {
                send({ type: "status", message });
              },
            });
            const rewind = report.jellyfinRewindReport;
            const safeUserId = rewind.user.id
              .toLowerCase()
              .replace(/[^a-f0-9]/g, "");
            if (!/^(?:[a-f\d]{32}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(
              rewind.user.id,
            )) {
              throw new JellyfinProxyError(
                "Jellyfin returned an invalid user ID.",
                502,
              );
            }

            send({ type: "status", message: "Saving rewind report" });
            const directory = getReportDirectory();
            const filePath = resolve(
              directory,
              `${safeUserId}-${rewind.year}.json`,
            );
            const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
            await mkdir(directory, { recursive: true });
            await writeFile(temporaryPath, `${JSON.stringify(rewind)}\n`, {
              encoding: "utf8",
              mode: 0o600,
            });
            await rename(temporaryPath, filePath);
            send({ type: "complete", report });
          } catch (error) {
            const message = error instanceof Error
              ? error.message
              : "Could not generate the rewind report.";
            console.error("[Server Rewind] Generation failed", error);
            send({ type: "error", error: message });
          } finally {
            if (isOpen) controller.close();
          }
        })();
      },
      cancel() {
        isOpen = false;
      },
    });

    return new Response(stream, {
      headers: {
        "Cache-Control": "no-cache, no-transform",
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    const status = error instanceof JellyfinProxyError ? error.status : 500;
    const message = error instanceof Error
      ? error.message
      : "Could not generate the rewind report.";
    console.error("[Server Rewind] Generation failed", error);
    return json({ error: message }, { status });
  }
};
