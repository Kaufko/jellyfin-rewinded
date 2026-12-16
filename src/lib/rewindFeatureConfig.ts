export const REWIND_FEATURE_IDS = [
  "intro",
  "sourceDisclaimer",
  "totalPlaytime",
  "topTrack",
  "topTracks",
  "daysListened",
  "monthlyHighlight1",
  "monthlyHighlight2",
  "monthlyHighlight3",
  "topArtist",
  "topArtists",
  "libraryStats",
  "topAlbum",
  "topAlbums",
  "featureDelta",
  "forgottenFavorites",
  "topGenres",
  "leastSkippedTracks",
  "mostSkippedTracks",
  "summary",
  "outro",
] as const;

export type RewindFeatureId = typeof REWIND_FEATURE_IDS[number];
export type RewindFeatureConfig = Record<RewindFeatureId, boolean> & {
  requireOfflineImportUserIdMatch: boolean;
};

const ALWAYS_AVAILABLE_FEATURE_IDS: RewindFeatureId[] = [
  "intro",
  "totalPlaytime",
  "topTrack",
  "topTracks",
  "daysListened",
  "topArtist",
  "topArtists",
  "libraryStats",
  "topAlbum",
  "topAlbums",
  "featureDelta",
  "topGenres",
  "mostSkippedTracks",
  "summary",
  "outro",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseRewindFeatureConfig(
  value: unknown,
): RewindFeatureConfig {
  if (!isRecord(value)) {
    throw new Error("rewind-features.json must contain a JSON object.");
  }

  const unknownFeature = Object.keys(value).find((key) =>
    !REWIND_FEATURE_IDS.some((featureId) => featureId === key) &&
    key !== "requireOfflineImportUserIdMatch"
  );
  if (unknownFeature) {
    throw new Error(`Unknown rewind feature "${unknownFeature}".`);
  }

  const readEnabled = (featureId: RewindFeatureId) => {
    const enabled = value[featureId];
    if (typeof enabled !== "boolean") {
      throw new Error(
        `rewind-features.json must set "${featureId}" to true or false.`,
      );
    }
    return enabled;
  };
  const requireOfflineImportUserIdMatch =
    "requireOfflineImportUserIdMatch" in value
      ? value.requireOfflineImportUserIdMatch
      : true;
  if (typeof requireOfflineImportUserIdMatch !== "boolean") {
    throw new Error(
      'rewind-features.json must set "requireOfflineImportUserIdMatch" to true or false.',
    );
  }

  const config: RewindFeatureConfig = {
    intro: readEnabled("intro"),
    sourceDisclaimer: readEnabled("sourceDisclaimer"),
    totalPlaytime: readEnabled("totalPlaytime"),
    topTrack: readEnabled("topTrack"),
    topTracks: readEnabled("topTracks"),
    daysListened: readEnabled("daysListened"),
    monthlyHighlight1: readEnabled("monthlyHighlight1"),
    monthlyHighlight2: readEnabled("monthlyHighlight2"),
    monthlyHighlight3: readEnabled("monthlyHighlight3"),
    topArtist: readEnabled("topArtist"),
    topArtists: readEnabled("topArtists"),
    libraryStats: readEnabled("libraryStats"),
    topAlbum: readEnabled("topAlbum"),
    topAlbums: readEnabled("topAlbums"),
    featureDelta: readEnabled("featureDelta"),
    forgottenFavorites: readEnabled("forgottenFavorites"),
    topGenres: readEnabled("topGenres"),
    leastSkippedTracks: readEnabled("leastSkippedTracks"),
    mostSkippedTracks: readEnabled("mostSkippedTracks"),
    summary: readEnabled("summary"),
    outro: readEnabled("outro"),
    requireOfflineImportUserIdMatch,
  };

  if (!ALWAYS_AVAILABLE_FEATURE_IDS.some((featureId) => config[featureId])) {
    throw new Error("At least one always-available rewind feature must be enabled.");
  }

  return config;
}
