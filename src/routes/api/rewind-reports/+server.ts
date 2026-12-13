import { randomUUID } from "node:crypto";
import type { Dirent } from "node:fs";
import { readdir, readFile, mkdir, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { JELLYFIN_REWIND_DATA_DIR } from "$app/env/private";
import { json, type RequestHandler } from "@sveltejs/kit";
import {
  getAuthenticatedUser,
  JellyfinProxyError,
} from "$lib/server/jellyfin";

type StoredRewindReport = Record<string, unknown> & {
  year: number;
  user: Record<string, unknown> & { id: string };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isStoredRewindReport(
  value: unknown,
): value is StoredRewindReport {
  return isRecord(value) &&
    typeof value.year === "number" &&
    Number.isInteger(value.year) &&
    value.year >= 1900 &&
    value.year <= 9999 &&
    isRecord(value.user) &&
    typeof value.user.id === "string";
}

function getReportDirectory() {
  return resolve(
    JELLYFIN_REWIND_DATA_DIR?.trim() || "data/rewind-reports",
  );
}

function getReportPath(userId: string, reportYear: number) {
  if (
    !/^(?:[a-f\d]{32}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(
      userId,
    )
  ) {
    throw new JellyfinProxyError("Jellyfin returned an invalid user ID.", 502);
  }
  if (
    !Number.isInteger(reportYear) || reportYear < 1900 || reportYear > 9999
  ) {
    throw new JellyfinProxyError("The rewind report year is invalid.", 400);
  }

  // Sanitize filename to prevent path traversal - only allow lowercase hex and digits
  const safeUserId = userId.toLowerCase().replace(/[^a-f0-9]/g, "");
  const safeFileName = `${safeUserId}-${reportYear}.json`;

  // Verify the constructed path stays within the report directory
  const basePath = getReportDirectory();
  const fullPath = resolve(basePath, safeFileName);

  // Ensure the resolved path starts with the base directory
  if (!fullPath.startsWith(basePath)) {
    throw new JellyfinProxyError("Invalid report file path.", 400);
  }

  return fullPath;
}

function isMissingFile(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

export const GET: RequestHandler = async ({ request, url }) => {
  try {
    const user = await getAuthenticatedUser(
      request.headers.get("authorization"),
    );

    // List reports for the user
    if (url.searchParams.get("list") === "1") {
      let entries: Dirent<string>[];
      try {
        entries = (await readdir(getReportDirectory(), {
          withFileTypes: true,
        })) as Dirent<string>[];
      } catch (error) {
        if (isMissingFile(error)) {
          return json({ reports: [] }, { headers: { "Cache-Control": "no-store" } });
        }
        throw error;
      }

      const reports: Array<{ year: number; timestamp: string; fileName: string }> = [];
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
        // Prevent directory traversal in filenames
        if (entry.name.includes("..") || entry.name.includes("/")) continue;
        const filePath = join(getReportDirectory(), entry.name);
        let report: unknown;
        try {
          report = JSON.parse(await readFile(filePath, "utf8"));
        } catch {
          continue;
        }
        if (
          !isStoredRewindReport(report) ||
          report.user.id.toLowerCase() !== user.id.toLowerCase()
        ) {
          continue;
        }
        reports.push({
          year: report.year,
          timestamp: (report.timestamp as string) ?? "",
          fileName: entry.name,
        });
      }

      reports.sort((a, b) => b.year - a.year);

      return json(
        { reports },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const yearParam = url.searchParams.get("year");
    const reportYear = yearParam && /^\d{4}$/.test(yearParam)
      ? Number(yearParam)
      : Number.NaN;
    const filePath = getReportPath(user.id, reportYear);

    let report: unknown;
    try {
      report = JSON.parse(await readFile(filePath, "utf8"));
    } catch (error) {
      if (isMissingFile(error)) {
        return json(
          { error: "No saved rewind report was found for that year." },
          { status: 404, headers: { "Cache-Control": "no-store" } },
        );
      }
      throw error;
    }

    if (
      !isStoredRewindReport(report) ||
      report.user.id.toLowerCase() !== user.id.toLowerCase() ||
      report.year !== reportYear
    ) {
      throw new JellyfinProxyError(
        "The saved rewind report is invalid or belongs to another user.",
        500,
      );
    }

    return json(
      { jellyfinRewindReport: report },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const status = error instanceof JellyfinProxyError ? error.status : 500;
    const message = error instanceof Error
      ? error.message
      : "Could not load the saved rewind report.";
    console.error("[Rewind Reports] Load failed", error);
    return json({ error: message }, { status });
  }
};

export const PUT: RequestHandler = async ({ request }) => {
  try {
    const user = await getAuthenticatedUser(
      request.headers.get("authorization"),
    );
    let report: unknown;
    try {
      report = await request.json();
    } catch {
      throw new JellyfinProxyError("The rewind report must be valid JSON.", 400);
    }
    if (!isStoredRewindReport(report)) {
      throw new JellyfinProxyError("The rewind report is invalid.", 400);
    }
    if (report.user.id.toLowerCase() !== user.id.toLowerCase()) {
      throw new JellyfinProxyError(
        "The rewind report belongs to a different user.",
        403,
      );
    }

    const filePath = getReportPath(user.id, report.year);
    const directory = getReportDirectory();
    const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
    await mkdir(directory, { recursive: true });
    await writeFile(temporaryPath, `${JSON.stringify(report)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
    await rename(temporaryPath, filePath);

    return json(
      { saved: true, year: report.year },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const status = error instanceof JellyfinProxyError ? error.status : 500;
    const message = error instanceof Error
      ? error.message
      : "Could not save the rewind report.";
    console.error("[Rewind Reports] Save failed", error);
    return json({ error: message }, { status });
  }
};
