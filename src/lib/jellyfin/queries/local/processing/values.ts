import {
  type Album,
  type Artist,
  type CombinedDeviceClientInfo,
  type Genre,
  type Listen,
  normalCountersInit,
  PlaybackCounter,
  type Track,
} from "$lib/types.ts";
import Cache from "$lib/utility/cache.ts";
import Value from "$lib/utility/value.ts";

export const tracksCache = new Cache<Track>(normalCountersInit);
export const albumsCache = new Cache<Album>(normalCountersInit);
export const artistCache = new Cache<Artist>(
  normalCountersInit,
);
export const genresCache = new Cache<Genre>(normalCountersInit);

export const listensCache = new Cache<Listen>(normalCountersInit);

export const deviceCache = new Cache<null>(normalCountersInit);
export const clientCache = new Cache<null>(normalCountersInit);
export const combinedDeviceClientCache = new Cache<CombinedDeviceClientInfo>(
  normalCountersInit,
);
export const playbackCache = new Cache<null>(
  normalCountersInit,
);

export const dayOfMonthCache = new Cache<null>(normalCountersInit);
export const monthOfYearCache = new Cache<null>(normalCountersInit);
export const dayOfWeekCache = new Cache<null>(normalCountersInit);
export const hourOfDayCache = new Cache<null>(normalCountersInit);
export const dayOfYearCache = new Cache<null>(normalCountersInit);

export const favorites = new Value(0);
export const generalCounter = new Value<PlaybackCounter>(
  new PlaybackCounter(normalCountersInit),
);
export const skipped = new Value(0);

export function createProcessingState() {
  return {
    tracksCache: new Cache<Track>(normalCountersInit),
    albumsCache: new Cache<Album>(normalCountersInit),
    artistCache: new Cache<Artist>(normalCountersInit),
    genresCache: new Cache<Genre>(normalCountersInit),
    listensCache: new Cache<Listen>(normalCountersInit),
    deviceCache: new Cache<null>(normalCountersInit),
    clientCache: new Cache<null>(normalCountersInit),
    combinedDeviceClientCache: new Cache<CombinedDeviceClientInfo>(
      normalCountersInit,
    ),
    playbackCache: new Cache<null>(normalCountersInit),
    dayOfMonthCache: new Cache<null>(normalCountersInit),
    monthOfYearCache: new Cache<null>(normalCountersInit),
    dayOfWeekCache: new Cache<null>(normalCountersInit),
    hourOfDayCache: new Cache<null>(normalCountersInit),
    dayOfYearCache: new Cache<null>(normalCountersInit),
    favorites: new Value(0),
    generalCounter: new Value<PlaybackCounter>(
      new PlaybackCounter(normalCountersInit),
    ),
    skipped: new Value(0),
  };
}
