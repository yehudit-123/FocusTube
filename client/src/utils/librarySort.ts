/**
 * FocusTube - display options for a list of videos (view and sort).
 * Pure functions, no React: reusable by any view that shows ContentItems.
 */

import type { ContentItem } from '../types';

export type LibraryLayout = 'large' | 'small' | 'rows';
export type LibrarySort = 'newest' | 'oldest' | 'shortest' | 'longest';

export const LIBRARY_LAYOUTS: readonly LibraryLayout[] = ['large', 'small', 'rows'];
export const LIBRARY_SORTS: readonly { value: LibrarySort; label: string }[] = [
  { value: 'newest', label: 'החדש ביותר' },
  { value: 'oldest', label: 'הישן ביותר' },
  { value: 'shortest', label: 'הקצר ביותר' },
  { value: 'longest', label: 'הארוך ביותר' },
];

// When the shared video was created (first add, or re-added after a delete).
const createdTime = (item: ContentItem): number => {
  const t = Date.parse(item.video.created_at);
  return Number.isNaN(t) ? 0 : t;
};

// Unknown (0 or missing) for failed, queued, processing or deleted videos.
const knownDuration = (item: ContentItem): number | null => {
  const d = item.video.duration_seconds;
  return typeof d === 'number' && d > 0 ? d : null;
};

const newestFirst = (a: ContentItem, b: ContentItem) => createdTime(b) - createdTime(a);

/**
 * A sorted copy (the input is not changed). Array.prototype.sort is stable, so items that
 * compare equal keep their input order. By length: videos with an unknown duration go last
 * in both directions, newest first among themselves; equal lengths are newest first.
 */
export function sortLibraryItems(items: readonly ContentItem[], sort: LibrarySort): ContentItem[] {
  const copy = [...items];
  if (sort === 'newest') return copy.sort(newestFirst);
  if (sort === 'oldest') return copy.sort((a, b) => createdTime(a) - createdTime(b));

  const direction = sort === 'shortest' ? 1 : -1;
  return copy.sort((a, b) => {
    const da = knownDuration(a);
    const db = knownDuration(b);
    if (da === null || db === null) {
      if (da !== db) return da === null ? 1 : -1; // unknown last
      return newestFirst(a, b);
    }
    return (da - db) * direction || newestFirst(a, b);
  });
}
