/**
 * FocusTube - Library View (כל הסרטונים)
 */

import React, { startTransition, useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ContentItem } from '../types';
import { api } from '../services/api';
import { useAutoRefresh, keepIfSame } from '../hooks/useAutoRefresh';
import { VideoCard } from '../components/VideoCard';
import { AddVideoModal } from '../components/AddVideoModal';
import { Search, Plus, Sparkles, AlertCircle, BookOpen } from 'lucide-react';
import { BlinkingEye } from '../components/BlinkingEye';
import { CategoryPicker } from '../components/CategoryPicker';
import { LibraryViewControls } from '../components/LibraryViewControls';
import { Pagination } from '../components/Pagination';
import { useStoredOption } from '../hooks/useStoredOption';
import { LIBRARY_LAYOUTS, LIBRARY_PAGE_SIZES, LIBRARY_SORTS, LibraryLayout, LibrarySort } from '../utils/librarySort';

// Grid per view. Large is the original layout; small is denser but stays readable on phones.
const LAYOUT_CLASSES: Record<LibraryLayout, string> = {
  large: 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6',
  small: 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4',
  rows: 'flex flex-col gap-3',
};
const CARD_LAYOUT = { large: 'grid', small: 'compact', rows: 'row' } as const;

// The page number in the URL: a whole number from 1; anything else is page 1.
const MAX_PAGE = 100000;
const parsePage = (raw: string | null): number => {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), MAX_PAGE) : 1;
};

const ALL_CATEGORIES = 'הכל';
const CATEGORIES = [
  ALL_CATEGORIES,
  'מתמטיקה',
  'מדעים',
  'שפות',
  'היסטוריה',
  'מחשבים והייטק',
  'אמנות ומוזיקה',
  'חברה וכלכלה',
  'פיתוח אישי',
  'אחר',
];

interface LibraryViewProps {
  onWatchVideo: (item: ContentItem) => void;
  isAuthenticated: boolean;
}

export const LibraryView: React.FC<LibraryViewProps> = ({ onWatchVideo, isAuthenticated }) => {
  const [items, setItems] = useState<ContentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  // The last submitted search: the list uses it, not the text still being typed.
  const [appliedSearch, setAppliedSearch] = useState('');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Remembered in this browser.
  const [layout, setLayout] = useStoredOption('FocusTube_library_layout', LIBRARY_LAYOUTS, 'large');
  const [sort, setSort] = useStoredOption('FocusTube_library_sort', LIBRARY_SORTS.map((s) => s.value), 'newest');
  const listTopRef = useRef<HTMLDivElement>(null);

  // The page and the category live in the URL (?page=N&category=X), so a reload, Back after
  // watching a video and a shared link keep them. A bad value falls back to page 1 or "הכל";
  // a category that is not in the list is still shown and filtered by.
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parsePage(searchParams.get('page'));
  const selectedCategory = (searchParams.get('category') || '').trim() || ALL_CATEGORIES;
  const updateParams = (change: (params: URLSearchParams) => void, replace: boolean) => {
    setSearchParams((params) => {
      const updated = new URLSearchParams(params);
      change(updated);
      return updated;
    }, { replace });
  };
  const setPage = (next: number, replace = false) =>
    updateParams((params) => {
      if (next > 1) params.set('page', String(next));
      else params.delete('page');
    }, replace);

  const pageSize = LIBRARY_PAGE_SIZES[layout];
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const query = useMemo(
    () => ({
      page,
      pageSize,
      sort,
      search: appliedSearch || undefined,
      category: selectedCategory === ALL_CATEGORIES ? undefined : selectedCategory,
    }),
    [page, pageSize, sort, appliedSearch, selectedCategory]
  );
  // The query of the list on screen; a response for an older query is ignored.
  const queryRef = useRef(query);
  queryRef.current = query;

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError(null);
    api.getLibraryPage(query)
      .then((data) => {
        if (!active) return;
        setItems(data.items);
        setTotal(data.total);
      })
      .catch((err: any) => {
        if (active) setError(err?.message || 'אירעה שגיאה בטעינת ספריית הסרטונים');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query]);

  // Fetch the current page again without a spinner; errors are left for the next tick.
  const refreshSilently = async () => {
    const current = queryRef.current;
    const data = await api.getLibraryPage(current);
    if (queryRef.current !== current) return; // the page, sort or filter changed meanwhile
    setItems((prev) => keepIfSame(prev, data.items));
    setTotal(data.total);
    setError(null);
  };

  useAutoRefresh(async () => {
    if (isLoading) return;
    await refreshSilently();
  }, { enabled: !isAddModalOpen });

  // Videos were removed and this page is now past the end: go to the last page.
  useEffect(() => {
    if (!isLoading && page > totalPages) setPage(totalPages, true);
  }, [isLoading, page, totalPages]);

  // A different view, sort, search or category starts again from page 1. The router applies
  // the URL change in a transition, so the other updates go in the same transition: one
  // render and one request for page 1, not first a request for the old page. Always reset
  // (not only when `page` here is above 1): a page click may still be pending in the URL.
  const changeAndResetPage = (update: () => void) => {
    startTransition(() => {
      update();
      setPage(1, true);
    });
  };
  const handleLayoutChange = (next: LibraryLayout) => changeAndResetPage(() => setLayout(next));
  const handleSortChange = (next: LibrarySort) => changeAndResetPage(() => setSort(next));
  // One URL update for the category and page 1, in the same transition (one render, one
  // request). A different category is a new history entry, like a page click; choosing the
  // current one again only resets the page.
  const handleCategoryChange = (cat: string) =>
    startTransition(() => {
      setAppliedSearch(searchQuery); // as before: the typed search applies with the category
      updateParams((params) => {
        if (cat === ALL_CATEGORIES) params.delete('category');
        else params.set('category', cat);
        params.delete('page');
      }, cat === selectedCategory);
    });

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    changeAndResetPage(() => setAppliedSearch(searchQuery));
  };

  const handlePageChange = (next: number) => {
    setPage(next);
    listTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleVideoAdded = (newItem: ContentItem) => {
    // Shown at once at the top (newest first), then page 1 is fetched again from the server.
    // An already-existing video comes back as the same item: no duplicate.
    if (page === 1 && sort === 'newest' && !query.search && !query.category) {
      setItems((prev) => [newItem, ...prev.filter((it) => it.video.id !== newItem.video.id)]);
    }
    if (page !== 1) setPage(1);
    else refreshSilently().catch(() => undefined);
  };

  const handleVideoUpdated = (updatedVideo: any) => {
    setItems((prev) =>
      prev.map((it) => (it.video.id === updatedVideo.id ? { ...it, video: updatedVideo } : it))
    );
  };

  const handleVideoDeleted = (videoId: string) => {
    setItems((prev) => prev.filter((it) => it.video.id !== videoId));
    refreshSilently().catch(() => undefined); // the next video moves up from the next page
  };

  // Short message after an admin deletion; hides itself after a few seconds.
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-fade-in">
      {/* Hero Banner / Header */}
      <div className="relative rounded-3xl bg-gradient-to-l from-indigo-950/70 via-slate-900 to-slate-900 border border-slate-800 p-6 sm:p-8 overflow-hidden shadow-2xl">
        <div className="relative z-10 max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>למידה חכמה מבוססת קשב ובינה מלאכותית</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight">
            ספריית הסרטונים הלימודיים
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            בחר סרטון והתחל לצפות. המערכת תנטר את רמת הריכוז שלך דרך המצלמה, תזהה מתי פספסת נקודה חשובה, ותעצור לשאלת הבנה ממוקדת.
          </p>
        </div>

        {/* Action button */}
        {isAuthenticated && (
          <div className="relative z-10 mt-6 sm:mt-0 sm:absolute sm:left-8 sm:bottom-8">
            <button
              onClick={() => setIsAddModalOpen(true)}
              className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition-all shadow-xl shadow-indigo-600/30 cursor-pointer"
            >
              <Plus className="w-5 h-5" />
              <span>הוסף סרטון יוטיוב</span>
            </button>
          </div>
        )}
      </div>

      {/* Search and Category Filters (a page change scrolls back here) */}
      <div ref={listTopRef} className="space-y-4 scroll-mt-24">
        {/* Search bar */}
        <form onSubmit={handleSearchSubmit} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-5 h-5 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="חיפוש לפי כותרת או נושא לימודי..."
              className="w-full pr-12 pl-4 py-3 bg-slate-900 border border-slate-800 rounded-2xl text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500 transition-colors"
            />
          </div>
          <button
            type="submit"
            className="px-6 py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-2xl font-medium text-sm transition-colors border border-slate-700 cursor-pointer"
          >
            חפש
          </button>
        </form>

        {/* The current category and its dropdown, then the view and sort controls (they wrap
            to their own line when the row is too narrow) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CategoryPicker categories={CATEGORIES} value={selectedCategory} onChange={handleCategoryChange} />
          <LibraryViewControls layout={layout} onLayoutChange={handleLayoutChange} sort={sort} onSortChange={handleSortChange} />
        </div>
      </div>

      {/* Video Grid / Loading / Empty States */}
      {isLoading ? (
        <BlinkingEye text="טוען את ספריית הסרטונים..." />
      ) : error ? (
        <div className="p-6 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 flex items-center gap-3">
          <AlertCircle className="w-6 h-6 shrink-0" />
          <p>{error}</p>
        </div>
      ) : items.length === 0 && total === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center bg-slate-900/60 border border-slate-800/80 rounded-3xl p-8 space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-slate-800 text-slate-400 flex items-center justify-center">
            <BookOpen className="w-8 h-8" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white mb-1">לא נמצאו סרטונים תואמים</h3>
            <p className="text-sm text-slate-400 max-w-md">
              לא נמצאו תוצאות עבור החיפוש או הקטגוריה שנבחרו. נסה לשנות את הסינון
              {isAuthenticated ? ' או הוסף סרטון יוטיוב חדש לספרייה.' : '.'}
            </p>
          </div>
          {isAuthenticated && (
            <button
              onClick={() => setIsAddModalOpen(true)}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>הוסף סרטון חדש כעת</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          <div className={LAYOUT_CLASSES[layout]}>
            {items.map((item) => (
              <VideoCard
                key={item.id}
                layout={CARD_LAYOUT[layout]}
                contentItem={item}
                onWatch={onWatchVideo}
                onVideoUpdated={handleVideoUpdated}
                showDelete={false}
                onVideoDeleted={handleVideoDeleted}
                onNotice={setNotice}
              />
            ))}
          </div>
          <Pagination page={page} totalPages={totalPages} onPageChange={handlePageChange} />
        </div>
      )}

      {notice && (
        <div role="status" className="fixed inset-0 z-[200] flex items-center justify-center px-4 pointer-events-none">
          <p className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-sm shadow-lg backdrop-blur-sm">
            {notice}
          </p>
        </div>
      )}

      {/* Add Video Modal */}
      {isAuthenticated && (
        <AddVideoModal
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          onVideoAdded={handleVideoAdded}
        />
      )}
    </div>
  );
};
