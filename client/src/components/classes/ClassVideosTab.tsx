/**
 * FocusTube - "Videos" tab of a class: the class videos as cards, and for the
 * owner a live search over the whole library to add more. In a teacher class the
 * owner also gets a shortcut to each video's viewing data. Removing a video there is
 * two-step: "remove" hides it from the students (faded for the teacher, restorable,
 * data kept), and only a removed or deleted video can be removed from the class for good.
 * The owner of a teacher class also gets, for each video with questions, the end-of-session
 * options: a practice exam on all the questions (nothing saved), a PDF, and an email.
 */

import React, { useEffect, useRef, useState } from 'react';
import { ContentItem, Video } from '../../types';
import { VideoCard } from '../VideoCard';
import { IconButton } from '../IconButton';
import { LibraryViewControls } from '../LibraryViewControls';
import { ActionNotice, ClassNotice } from './ActionNotice';
import { EndOfVideoDialog } from '../EndOfVideoDialog';
import { api } from '../../services/api';
import { openQuizTab, saveQuizPdf } from '../../utils/quizExport';
import { useStoredOption } from '../../hooks/useStoredOption';
import { CARD_LAYOUT, LIBRARY_LAYOUT_KEY, LIBRARY_LAYOUTS, LibraryLayout } from '../../utils/librarySort';
import { AlertTriangle, BarChart3, Download, Loader2, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';

// Grid per view in this narrow panel (about 750px on a desktop). Large is the original
// layout; small is at most 3 per row; the class order is kept in every view.
const LAYOUT_CLASSES: Record<LibraryLayout, string> = {
  large: 'grid grid-cols-1 sm:grid-cols-2 gap-4',
  small: 'grid grid-cols-2 sm:grid-cols-3 gap-3',
  rows: 'flex flex-col gap-3',
};

export interface ClassVideoEntry {
  contentId: string; // the id stored in the class (may differ from item.id)
  item: ContentItem;
  removed: boolean; // soft-removed by the teacher: hidden from the students
}

const EXPORT_LABEL = 'שאלות הסרטון: מבחן, PDF ומייל';

interface ClassVideosTabProps {
  classId: string;
  classVideos: ClassVideoEntry[];
  libraryVideos: ContentItem[];
  libraryLoaded: boolean;
  canManage: boolean;
  isTeacherClass: boolean;
  isBusy: boolean;
  onAddVideo: (videoId: string) => void;
  onRemoveVideo: (contentId: string) => void; // permanent
  onSoftRemoveVideo: (contentId: string) => void; // teacher class: hide from students
  onRestoreVideo: (contentId: string) => void;
  notice: ClassNotice | null;
  onWatch: (item: ContentItem) => void;
  onVideoUpdated: (video: Video) => void;
  onOpenVideoStats?: (contentId: string) => void; // teacher class owner only
}

export const ClassVideosTab: React.FC<ClassVideosTabProps> = ({
  classId,
  classVideos,
  libraryVideos,
  libraryLoaded,
  canManage,
  isTeacherClass,
  isBusy,
  onAddVideo,
  onRemoveVideo,
  onSoftRemoveVideo,
  onRestoreVideo,
  notice,
  onWatch,
  onVideoUpdated,
  onOpenVideoStats,
}) => {
  const [search, setSearch] = useState('');
  const [exportEntry, setExportEntry] = useState<ClassVideoEntry | null>(null);
  const [confirmPurge, setConfirmPurge] = useState<ClassVideoEntry | null>(null);
  const isTeacherOwner = canManage && isTeacherClass;
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);
  // The same saved view as the main library and My videos.
  const [layout, setLayout] = useStoredOption(LIBRARY_LAYOUT_KEY, LIBRARY_LAYOUTS, 'large');
  const isLarge = layout === 'large';

  // The add-video list shows only while searching: close it on a click outside the
  // search area (clicks on its "add" buttons keep it open).
  useEffect(() => {
    if (!isPickerOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setIsPickerOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isPickerOpen]);

  // Same matching as the library search: title or category contains the query.
  const query = search.trim().toLowerCase();
  const inClass = new Set(classVideos.map(({ item }) => item.video.id));
  const availableToAdd = libraryVideos.filter((item) =>
    !inClass.has(item.video.id) &&
    (!query ||
      item.video.title.toLowerCase().includes(query) ||
      item.video.categories.some((cat) => cat.toLowerCase().includes(query)))
  );

  return (
    <div className="space-y-5">
      {canManage && (
        <div
          ref={pickerRef}
          className="space-y-2"
          onKeyDown={(e) => { if (e.key === 'Escape') setIsPickerOpen(false); }}
        >
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setIsPickerOpen(true); }}
              onFocus={() => setIsPickerOpen(true)}
              placeholder="חיפוש סרטון בכל הספרייה להוספה לכיתה..."
              aria-label="חיפוש סרטון להוספה לכיתה"
              className="w-full pr-10 pl-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-white text-sm placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
          {!isPickerOpen ? null : !libraryLoaded ? (
            <p className="text-xs text-slate-400 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              טוען את ספריית הסרטונים...
            </p>
          ) : availableToAdd.length === 0 ? (
            <p className="text-xs text-slate-400">
              {query ? 'לא נמצאו סרטונים תואמים בספרייה.' : 'כל סרטוני הספרייה כבר נמצאים בכיתה.'}
            </p>
          ) : (
            <ul className="max-h-72 overflow-y-auto space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-2">
              {availableToAdd.map((item) => (
                <li key={item.video.id} className="flex items-center gap-3 rounded-lg p-1.5 hover:bg-slate-800/60">
                  <img
                    src={`https://img.youtube.com/vi/${item.video.youtube_id}/mqdefault.jpg`}
                    alt=""
                    loading="lazy"
                    className="w-24 aspect-video shrink-0 rounded-md object-cover bg-slate-900"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-white line-clamp-2" title={item.video.title}>{item.video.title}</p>
                    <p className="text-xs text-indigo-300 truncate">{item.video.categories.join(' · ')}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAddVideo(item.video.id)}
                    disabled={isBusy}
                    className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium disabled:opacity-50"
                    aria-label={`הוספת ${item.video.title} לכיתה`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    הוספה
                  </button>
                </li>
              ))}
            </ul>
          )}
          <ActionNotice notice={notice} anchor="videos-add" />
        </div>
      )}

      <ActionNotice notice={notice} anchor="videos" />

      {classVideos.length === 0 ? (
        <p className="text-sm text-slate-400 py-6 text-center">
          {canManage ? 'עדיין לא נוספו סרטונים לכיתה. חפשו סרטון בתיבה למעלה כדי להוסיף.' : 'עדיין לא נוספו סרטונים לכיתה.'}
        </p>
      ) : (
        <div className="space-y-4">
          <div className="flex justify-end">
            <LibraryViewControls layout={layout} onLayoutChange={setLayout} />
          </div>
          <div className={LAYOUT_CLASSES[layout]}>
            {classVideos.map((entry) => {
              const { contentId, item, removed } = entry;
              // The teacher keeps a deleted or soft-removed video (and its data) until
              // removing it for good. A deleted video shows the more severe label.
              const isDeletedForTeacher = isTeacherOwner && item.video.status === 'deleted';
              const isRemovedForTeacher = isTeacherOwner && removed;
              const fadedLabel = isDeletedForTeacher ? 'סרטון שנמחק' : isRemovedForTeacher ? 'הוסר מהכיתה' : null;
              // Teacher class: first step, hide from the students. Student group: remove.
              const handleRemove = () => (isTeacherOwner ? onSoftRemoveVideo(contentId) : onRemoveVideo(contentId));
              // Teacher class owner, a video with questions (not processing, queued, failed or deleted).
              const canExport = isTeacherOwner && item.video.status === 'ready'
                && item.video.segments.some((segment) => segment.questions?.length > 0);
              // Small grid and rows: the class actions join the card's icon line (with the same
              // labels as tooltips), instead of buttons and a label over the thumbnail.
              const compactClassActions = (
                <>
                  {fadedLabel && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-950/90 text-slate-200 border border-slate-600">
                      {fadedLabel}
                    </span>
                  )}
                  {onOpenVideoStats && (
                    <IconButton label="נתוני צפייה" onClick={() => onOpenVideoStats(contentId)}>
                      <BarChart3 className="w-3.5 h-3.5 text-indigo-400" />
                    </IconButton>
                  )}
                  {canExport && (
                    <IconButton label={EXPORT_LABEL} onClick={() => setExportEntry(entry)}>
                      <Download className="w-3.5 h-3.5 text-indigo-400" />
                    </IconButton>
                  )}
                  {isRemovedForTeacher && (
                    <IconButton label="שחזור לכיתה" tone="emerald" disabled={isBusy} onClick={() => onRestoreVideo(contentId)}>
                      <RotateCcw className="w-3.5 h-3.5" />
                    </IconButton>
                  )}
                  {fadedLabel ? (
                    <IconButton label="מחיקה לצמיתות מהכיתה" tone="rose" disabled={isBusy} onClick={() => setConfirmPurge(entry)}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </IconButton>
                  ) : canManage && (
                    <IconButton label={isTeacherOwner ? 'הסרה מהכיתה' : 'הסרת סרטון מהכיתה'} tone="rose" disabled={isBusy} onClick={handleRemove}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </IconButton>
                  )}
                </>
              );
              return (
                <div key={contentId} className="relative space-y-2">
                  <div className={fadedLabel ? 'opacity-60' : undefined}>
                    <VideoCard
                      contentItem={{ ...item, id: `lib-${item.video.id}` }}
                      layout={CARD_LAYOUT[layout]}
                      onWatch={onWatch}
                      onVideoUpdated={onVideoUpdated}
                      disableCardClick={isTeacherClass}
                      extraActions={!isLarge ? compactClassActions : (onOpenVideoStats || fadedLabel || canExport) && (
                        <>
                          {onOpenVideoStats && (
                            <button
                              type="button"
                              onClick={() => onOpenVideoStats(contentId)}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium"
                            >
                              <BarChart3 className="w-3.5 h-3.5 text-indigo-400" />
                              <span>נתוני צפייה</span>
                            </button>
                          )}
                          {canExport && (
                            <button
                              type="button"
                              onClick={() => setExportEntry(entry)}
                              title={EXPORT_LABEL}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium"
                            >
                              <Download className="w-3.5 h-3.5 text-indigo-400" />
                              <span>שאלות הסרטון</span>
                            </button>
                          )}
                          {isRemovedForTeacher && (
                            <button
                              type="button"
                              onClick={() => onRestoreVideo(contentId)}
                              disabled={isBusy}
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-emerald-300 hover:text-white bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 disabled:opacity-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>שחזור לכיתה</span>
                            </button>
                          )}
                          {fadedLabel && (
                            <button
                              type="button"
                              onClick={() => setConfirmPurge(entry)}
                              disabled={isBusy}
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-rose-300 hover:text-white bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>מחיקה לצמיתות מהכיתה</span>
                            </button>
                          )}
                        </>
                      )}
                    />
                  </div>
                  {!isLarge ? null : fadedLabel ? (
                    <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-950/90 text-slate-200 border border-slate-600">
                      {fadedLabel}
                    </span>
                  ) : canManage && (
                    <button
                      type="button"
                      onClick={handleRemove}
                      disabled={isBusy}
                      className="absolute top-3 left-3 p-2 rounded-lg bg-slate-950/80 text-slate-300 hover:text-rose-300 hover:bg-rose-500/20 backdrop-blur-sm disabled:opacity-50"
                      title={isTeacherOwner ? 'הסרה מהכיתה' : 'הסרת סרטון מהכיתה'}
                      aria-label={`הסרת ${item.video.title} מהכיתה`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <ActionNotice notice={notice} anchor={`video:${contentId}`} />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {exportEntry && (
        <EndOfVideoDialog
          title="שאלות הסרטון"
          description={`מבחן תרגול על כל השאלות של "${exportEntry.item.video.title}" (התשובות והציון אינם נשמרים), או ייצוא שלהן לקובץ PDF או למייל שלך.`}
          onOpenQuiz={() => {
            openQuizTab({ classId, contentId: exportEntry.contentId });
            return true;
          }}
          onDownloadPdf={async () => saveQuizPdf(await api.downloadClassVideoQuizPdf(classId, exportEntry.contentId))}
          onEmailPdf={async () => { await api.emailClassVideoQuizPdf(classId, exportEntry.contentId); }}
          onClose={() => setExportEntry(null)}
        />
      )}

      {confirmPurge && (
        <div className="fixed inset-0 z-50 flex items-center-safe justify-center overflow-y-auto p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div role="alertdialog" aria-modal="true" aria-labelledby="purge-title" className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/10 text-rose-400 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h2 id="purge-title" className="text-lg font-bold text-white">מחיקה לצמיתות מהכיתה</h2>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              הסרטון <strong className="text-white">{confirmPurge.item.video.title}</strong> יוסר מהכיתה לצמיתות, ונתוני הצפייה של התלמידים בו לא יוצגו לך יותר.
            </p>
            <p className="text-sm font-semibold text-rose-300">לא ניתן לבטל פעולה זו.</p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmPurge(null)}
                className="px-4 py-2.5 rounded-xl text-slate-300 hover:text-white"
              >
                ביטול
              </button>
              <button
                type="button"
                onClick={() => { onRemoveVideo(confirmPurge.contentId); setConfirmPurge(null); }}
                disabled={isBusy}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-medium text-sm disabled:opacity-50"
              >
                מחיקה לצמיתות
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
