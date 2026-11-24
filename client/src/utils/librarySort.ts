/**
 * FocusTube - display options for the main library (view, sort and page size).
 * The sorting itself runs on the server (GET /api/content/library).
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

// Videos per page in each view.
export const LIBRARY_PAGE_SIZES: Record<LibraryLayout, number> = { large: 30, small: 50, rows: 40 };
