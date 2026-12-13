import {
  InformationSource,
  type FullRewindReport,
  type LightRewindReport,
  type RewindReport,
} from "$lib/types";
import { importRewindReport } from "$lib/utility/oldReportDelta";

type ArchivedReportData =
  | FullRewindReport["jellyfinRewindReport"]
  | LightRewindReport["jellyfinRewindReport"];
type CurrentReportData = RewindReport["jellyfinRewindReport"];

function isLegacyReport(
  report: ArchivedReportData | CurrentReportData,
): report is ArchivedReportData {
  return Array.isArray(report.tracks.duration);
}

function sortBySource<T>(
  items: T[],
  metric: (item: T, source: InformationSource) => number,
  direction: "ascending" | "descending" = "descending",
): Record<InformationSource, T[]> {
  const sort = (source: InformationSource) =>
    [...items].sort((left, right) => {
      const difference = metric(left, source) - metric(right, source);
      return direction === "ascending" ? difference : -difference;
    });

  return {
    [InformationSource.PLAYBACK_REPORTING]: sort(
      InformationSource.PLAYBACK_REPORTING,
    ),
    [InformationSource.JELLYFIN]: sort(InformationSource.JELLYFIN),
    [InformationSource.AVERAGE]: sort(InformationSource.AVERAGE),
  };
}

export function normalizeArchivedReport(
  report: ArchivedReportData | CurrentReportData,
): CurrentReportData {
  if (!isLegacyReport(report)) return report;

  return {
    commit: report.commit,
    year: report.year,
    timestamp: report.timestamp,
    user: report.user,
    server: report.server,
    type: "light",
    playbackReportAvailable: report.playbackReportAvailable,
    playbackReportDataMissing: report.playbackReportDataMissing,
    generalStats: report.generalStats,
    tracks: {
      duration: sortBySource(
        report.tracks.duration,
        (track, source) => track.totalPlayDuration[source] ?? 0,
      ),
      playCount: sortBySource(
        report.tracks.playCount,
        (track, source) => track.playCount[source] ?? 0,
      ),
      leastSkipped: sortBySource(
        report.tracks.leastSkipped,
        (track, source) => track.skips.score[source] ?? Number.POSITIVE_INFINITY,
        "ascending",
      ),
      mostSkipped: sortBySource(
        report.tracks.mostSkipped,
        (track) => track.skips.full ?? 0,
      ),
      forgottenFavoriteTracks: report.tracks.forgottenFavoriteTracks,
    },
    albums: {
      duration: sortBySource(
        report.albums.duration,
        (album, source) => album.totalPlayDuration[source] ?? 0,
      ),
      playCount: sortBySource(
        report.albums.playCount,
        (album, source) => album.playCount[source] ?? 0,
      ),
    },
    artists: {
      duration: sortBySource(
        report.artists.duration,
        (artist, source) => artist.totalPlayDuration[source] ?? 0,
      ),
      playCount: sortBySource(
        report.artists.playCount,
        (artist, source) => artist.playCount[source] ?? 0,
      ),
    },
    genres: {
      duration: sortBySource(
        report.genres.duration,
        (genre, source) => genre.totalPlayDuration[source] ?? 0,
      ),
      playCount: sortBySource(
        report.genres.playCount,
        (genre, source) => genre.playCount[source] ?? 0,
      ),
    },
    libraryStats: report.libraryStats,
    playbackReportComplete: report.playbackReportComplete,
  };
}

async function getErrorMessage(response: Response, fallback: string) {
  const result: unknown = await response.json().catch(() => undefined);
  if (
    result && typeof result === "object" && "error" in result &&
    typeof result.error === "string"
  ) {
    return result.error;
  }
  return `${fallback} (${response.status}).`;
}

export async function saveRewindReport(
  report: RewindReport["jellyfinRewindReport"],
  authorization: string,
) {
  const response = await fetch("/api/rewind-reports", {
    method: "PUT",
    headers: {
      Authorization: authorization,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(report),
  });
  if (!response.ok) {
    throw new Error(await getErrorMessage(response, "Saving the report failed"));
  }
}

export async function loadPreviousRewindReport(
  reportYear: number,
  authorization: string,
): Promise<FullRewindReport | LightRewindReport | undefined> {
  const response = await fetch(
    `/api/rewind-reports?year=${encodeURIComponent(reportYear)}`,
    { headers: { Authorization: authorization } },
  );
  if (response.status === 404) return undefined;
  if (!response.ok) {
    throw new Error(
      await getErrorMessage(response, "Loading the saved report failed"),
    );
  }
  return await importRewindReport(await response.blob());
}
