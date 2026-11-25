/**
 * FocusTube - display options for video lists (view, sort and page size).
 * The main library sorts on the server (GET /api/content/library); My videos sorts its
 * own list (utils/myVideosSort.ts).
 */

export type LibraryLayout = 'large' | 'small' | 'rows';
export type LibrarySort = 'newest' | 'oldest' | 'shortest' | 'longest';

export const LIBRARY_LAYOUTS: readonly LibraryLayout[] = ['large', 'small', 'rows'];
export const LIBRARY_SORTS: readonly { value: LibrarySort; label: string }[] = [
  { value: 'newest', label: 'החדש ביותר' },
  { value: 'oldest', label: 'הישן ביותר' },
  { value: 'shortest', label: 'הקצר ביותר' },
  { value: 'longest', label: 'הארוך ביותר' },
];

// One saved view for the main library, My videos and the class videos tab.
export const LIBRARY_LAYOUT_KEY = 'FocusTube_library_layout';

// The card layout for each view.
export const CARD_LAYOUT = { large: 'grid', small: 'compact', rows: 'row' } as const;

// Grid per view on a full-width page. Large is the original layout; small is denser but
// stays readable on phones.
export const LAYOUT_CLASSES: Record<LibraryLayout, string> = {
  large: 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6',
  small: 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4',
  rows: 'flex flex-col gap-3',
};

// Videos per page in each view.
export const LIBRARY_PAGE_SIZES: Record<LibraryLayout, number> = { large: 30, small: 50, rows: 40 };
