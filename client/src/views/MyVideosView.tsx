/**
 * FocusTube - My Videos View (הסרטונים שלי)
 */

import React, { useState, useEffect, useMemo } from 'react';
import { ContentItem } from '../types';
import { api } from '../services/api';
import { useAutoRefresh, keepIfSame } from '../hooks/useAutoRefresh';
import { VideoCard } from '../components/VideoCard';
import { AddVideoModal } from '../components/AddVideoModal';
import { Plus, Video as VideoIcon, AlertCircle } from 'lucide-react';
import { BlinkingEye } from '../components/BlinkingEye';
import { LibraryViewControls } from '../components/LibraryViewControls';
import { useStoredOption } from '../hooks/useStoredOption';
import { CARD_LAYOUT, LAYOUT_CLASSES, LIBRARY_LAYOUT_KEY, LIBRARY_LAYOUTS, LIBRARY_SORTS } from '../utils/librarySort';
import { sortMyVideos } from '../utils/myVideosSort';

interface MyVideosViewProps {
  onWatchVideo: (item: ContentItem) => void;
}

export const MyVideosView: React.FC<MyVideosViewProps> = ({ onWatchVideo }) => {
  const [items, setItems] = useState<ContentItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  // Remembered in this browser: the view is shared with the library, the sort is this page's.
  const [layout, setLayout] = useStoredOption(LIBRARY_LAYOUT_KEY, LIBRARY_LAYOUTS, 'large');
  const [sort, setSort] = useStoredOption('FocusTube_my_videos_sort', LIBRARY_SORTS.map((s) => s.value), 'newest');
  const sortedItems = useMemo(() => sortMyVideos(items, sort), [items, sort]);

  const fetchMyVideos = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await api.getContent({ scope: 'mine' });
      setItems(data);
    } catch (err: any) {
      setError(err?.message || 'אירעה שגיאה בטעינת הסרטונים האישיים');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchMyVideos();
  }, []);

  // Silent refresh: no spinner, and errors are left for the next tick.
  useAutoRefresh(async () => {
    if (isLoading) return;
    const data = await api.getContent({ scope: 'mine' });
    setItems((prev) => keepIfSame(prev, data));
    setError(null);
  }, { enabled: !isAddModalOpen });

  const handleVideoAdded = (newItem: ContentItem) => {
    // An already-existing video comes back from the server as the same item: move it to the top instead of duplicating it.
    setItems((prev) => [newItem, ...prev.filter((it) => it.video.id !== newItem.video.id)]);
  };

  const handleVideoDeleted = (deletedContentId: string) => {
    setItems((prev) => prev.filter((it) => it.id !== deletedContentId));
  };

  const handleVideoUpdated = (updatedVideo: any) => {
    setItems((prev) =>
      prev.map((it) => (it.video.id === updatedVideo.id ? { ...it, video: updatedVideo } : it))
    );
  };
  // After a permanent delete of a flawed video: reload the list quietly.
  // The server either removed the user's link (item disappears) or
  // keeps it, in which case it comes back as an "unavailable" item.
  const refreshMyVideosQuietly = async () => {
    try {
      const data = await api.getContent({ scope: 'mine' });
      setItems(data);
    } catch (err: any) {
      setError(err?.message || 'אירעה שגיאה בטעינת הסרטונים האישיים');
    }
  };
  
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-white">
            הסרטונים שלי
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            רשימת הסרטונים שהעלית או קישרת לחשבונך לצורך מעקב ותרגול
          </p>
        </div>

        <button
          onClick={() => setIsAddModalOpen(true)}
          className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-sm transition-all shadow-lg shadow-indigo-600/30 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>הוספת סרטון חדש</span>
        </button>
      </div>

      {isLoading ? (
        <BlinkingEye text="טוען את הסרטונים שלך..." />
      ) : error ? (
        <div className="p-6 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 flex items-center gap-3">
          <AlertCircle className="w-6 h-6 shrink-0" />
          <p>{error}</p>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center bg-slate-900/60 border border-slate-800/80 rounded-3xl p-8 space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-slate-800 text-slate-400 flex items-center justify-center">
            <VideoIcon className="w-8 h-8" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white mb-1">עדיין לא הוספת סרטונים</h3>
            <p className="text-sm text-slate-400 max-w-md">
              אפשר להוסיף סרטוני יוטיוב כדי ליצור לעצמך מרחב למידה אישי עם מעקב ריכוז ושאלות הבנה.
            </p>
          </div>
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>הוספת סרטון ראשון</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex justify-end">
            <LibraryViewControls layout={layout} onLayoutChange={setLayout} sort={sort} onSortChange={setSort} />
          </div>
          <div className={LAYOUT_CLASSES[layout]}>
            {sortedItems.map((item) => (
              <VideoCard
                key={item.id}
                layout={CARD_LAYOUT[layout]}
                contentItem={item}
                onWatch={onWatchVideo}
                onDelete={handleVideoDeleted}
                onVideoUpdated={handleVideoUpdated}
                showDelete={true}
                onVideoDeleted={refreshMyVideosQuietly}
              />
            ))}
          </div>
        </div>
      )}

      {/* Add Video Modal */}
      <AddVideoModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onVideoAdded={handleVideoAdded}
      />
    </div>
  );
};
