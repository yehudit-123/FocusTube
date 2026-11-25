/**
 * FocusTube - sorting the "My videos" list in the browser (the list is not paged).
 * "Newest" and "oldest" mean when the video was added to MY list (the item's created_at),
 * not when the shared video was created.
 */

import type { ContentItem } from '../types';
import type { LibrarySort } from './librarySort';
import { parseServerDate } from './serverDate';

const addedTime = (item: ContentItem): number => {
  const t = item.created_at ? parseServerDate(item.created_at).getTime() : NaN;
  return Number.isNaN(t) ? 0 : t;
};

// Unknown (0 or missing) for failed, queued, processing or deleted videos.
const knownDuration = (item: ContentItem): number | null => {
  const d = item.video.duration_seconds;
  return typeof d === 'number' && d > 0 ? d : null;
};

const newestFirst = (a: ContentItem, b: ContentItem) => addedTime(b) - addedTime(a);

/**
 * A sorted copy (the input is not changed). Array.prototype.sort is stable, so items that
 * compare equal (same time, same length) keep their input order. By length: videos with an
 * unknown duration go last in both directions, newest first among themselves.
 */
export function sortMyVideos(items: readonly ContentItem[], sort: LibrarySort): ContentItem[] {
  const copy = [...items];
  if (sort === 'newest') return copy.sort(newestFirst);
  if (sort === 'oldest') return copy.sort((a, b) => addedTime(a) - addedTime(b));

  const direction = sort === 'shortest' ? 1 : -1;
  return copy.sort((a, b) => {
    const da = knownDuration(a);
    const db = knownDuration(b);
    if (da === null || db === null) {
      if (da !== db) return da === null ? 1 : -1; // unknown last
      return newestFirst(a, b);
    }
    return (da - db) * direction;
  });
}
