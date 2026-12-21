/**
 * FocusTube - Video Card Component
 */

import React, { useEffect, useState } from 'react';
import { Video, ContentItem } from '../types';
import { Play, RotateCw, Trash2, Clock, AlertTriangle, CheckCircle, Loader2 } from 'lucide-react';
import { api, getVideoFailureText, notifyQuotaChanged } from '../services/api';
import { AddedByDetails } from './AddedByDetails';
import { parseServerDate } from '../utils/serverDate';
import { IconButton } from './IconButton';
import { InfoTip } from './InfoTip';

interface VideoCardProps {
  contentItem: ContentItem;
  onWatch: (item: ContentItem) => void;
  onDelete?: (contentId: string) => void;
  onVideoUpdated?: (updatedVideo: Video) => void;
  onVideoDeleted?: (videoId: string) => void;
  onNotice?: (message: string) => void; // short success message from an admin action
  showDelete?: boolean;
  extraActions?: React.ReactNode; // more buttons in the footer, after "watch"
  disableCardClick?: boolean; // only the footer buttons act; thumbnail and title do nothing
  // 'grid': the regular card. 'compact': smaller, for dense grids. 'row': full width, the
  // thumbnail on one side and the details beside it.
  layout?: 'grid' | 'compact' | 'row';
}

export const VideoCard: React.FC<VideoCardProps> = ({
  contentItem,
  onWatch,
  onDelete,
  onVideoDeleted,
  onNotice,
  onVideoUpdated,
  showDelete = false,
  extraActions,
  disableCardClick = false,
  layout = 'grid',
}) => {
  const { video } = contentItem;
  const [isRetrying, setIsRetrying] = useState(false);
  const [retryMessage, setRetryMessage] = useState<string | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [isDeleting, setIsDeleting] = useState(false);
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);
  const [isDeletingVideo, setIsDeletingVideo] = useState(false);
  const [showConfirmVideoDelete, setShowConfirmVideoDelete] = useState(false);
  const [isReuploading, setIsReuploading] = useState(false);

  useEffect(() => {
    // Queued videos are polled too: they move to processing, then to a final state.
    if (video.status !== 'processing' && video.status !== 'queued') return;

    let active = true;
    let checking = false;
    const refreshStatus = async () => {
      if (checking) return;
      checking = true;
      try {
        const latestVideo = await api.getVideo(video.id);
        if (active && latestVideo.status !== video.status) {
          setRetryMessage(null);
          onVideoUpdated?.(latestVideo);
          // A charge (unknown duration) or a refund (failure) may have changed the quota.
          notifyQuotaChanged();
        }
      } catch (err: any) {
        if (active) setRetryMessage(err?.message || 'לא ניתן לבדוק את מצב עיבוד הסרטון');
      } finally {
        checking = false;
      }
    };

    const intervalId = window.setInterval(refreshStatus, 3000);
    void refreshStatus();
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [video.id, video.status, onVideoUpdated]);

  useEffect(() => {
    if (video.status !== 'questions_failed') return;
    const intervalId = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(intervalId);
  }, [video.status]);

  // UTC without a time zone, like every server datetime (Date.parse would read it as local time).
  const retryTimestamp = video.last_retry_at ? parseServerDate(video.last_retry_at).getTime() : NaN;
  const retryAvailableAt = cooldownUntil ?? (Number.isNaN(retryTimestamp) ? null : retryTimestamp + 60000);
  const retrySecondsRemaining = retryAvailableAt
    ? Math.max(0, Math.ceil((retryAvailableAt - now) / 1000))
    : 0;

  const formatDuration = (seconds: number) => {
    if (!seconds || seconds <= 0) return '0:00';
    const total = Math.floor(seconds);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const ss = `${s < 10 ? '0' : ''}${s}`;
    // 1 hour or more: h:mm:ss (1:20:05); otherwise m:ss as before.
    if (h > 0) return `${h}:${m < 10 ? '0' : ''}${m}:${ss}`;
    return `${m}:${ss}`;
  };

  const handleRetry = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsRetrying(true);
    setRetryMessage(null);

    try {
      const updated = await api.retryVideo(video.id);
      onVideoUpdated?.(updated);
      notifyQuotaChanged();
      setCooldownUntil(null);
      setRetryMessage('העיבוד החוזר הופעל. בודק מחדש...');
    } catch (err: any) {
      const remainingMatch = String(err?.message || '').match(/בעוד\s+(\d+)\s+שניות/);
      if (remainingMatch) {
        const seconds = Number(remainingMatch[1]);
        setCooldownUntil(Date.now() + seconds * 1000);
      }
      setRetryMessage(err?.message || 'לא ניתן היה להפעיל עיבוד מחדש');
    } finally {
      setIsRetrying(false);
    }
  };

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onDelete) return;

    setIsDeleting(true);
    try {
      await api.deleteContent(contentItem.id);
      onDelete(contentItem.id);
    } catch (err: any) {
      alert(err?.message || 'שגיאה במחיקת הסרטון');
      setIsDeleting(false);
      setShowConfirmDelete(false);
    }
  };

    // Only linked users (real content id, not "lib-...") may delete a flawed video
  const canDeleteVideo = video.status === 'questions_failed' && !contentItem.id.startsWith('lib-');
  const isUnavailable = video.status === 'deleted';

  const handleDeleteVideo = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsDeletingVideo(true);
    try {
      await api.deleteVideo(video.id);
      onVideoDeleted?.(video.id);
    } catch (err: any) {
      setRetryMessage(err?.message || 'לא ניתן היה למחוק את הסרטון');
      setIsDeletingVideo(false);
      setShowConfirmVideoDelete(false);
    }
  };

  const handleReupload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsReuploading(true);
    setRetryMessage(null);
    try {
      const created = await api.addContent(video.youtube_id);
      onVideoUpdated?.(created.video); // same video id as before, now "processing"
    } catch (err: any) {
      setRetryMessage(err?.message || 'לא ניתן היה להעלות את הסרטון מחדש');
    } finally {
      setIsReuploading(false);
    }
  };

  const handleCardWatch = disableCardClick ? undefined : () => onWatch(contentItem);
  const isRow = layout === 'row';
  const isCompact = layout === 'compact';
  const isSmall = isRow || isCompact; // a small thumbnail: smaller badges and play button
  const badgeSize = isSmall ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs';

  // Inline confirms, shared by the regular footer and the compact action line.
  const videoDeleteConfirm = (
    <div className="flex items-center gap-1">
      <span className="text-xs text-slate-300">למחוק לצמיתות?</span>
      <button
        onClick={handleDeleteVideo}
        disabled={isDeletingVideo}
        className="px-2 py-1 rounded text-xs bg-rose-600 text-white font-medium hover:bg-rose-500 disabled:opacity-50"
      >
        {isDeletingVideo ? 'מוחק...' : 'אישור'}
      </button>
      <button
        onClick={(e) => { e.stopPropagation(); setShowConfirmVideoDelete(false); }}
        className="px-2 py-1 rounded text-xs text-slate-400 hover:text-white"
      >
        ביטול
      </button>
    </div>
  );
  const removeConfirm = (
    <div className="flex items-center gap-1">
      <button
        onClick={handleDelete}
        disabled={isDeleting}
        className="px-2 py-1 rounded text-xs bg-rose-600 text-white font-medium hover:bg-rose-500 transition-colors"
      >
        אישור
      </button>
      <button
        onClick={(e) => {
          e.stopPropagation();
          setShowConfirmDelete(false);
        }}
        className="px-2 py-1 rounded text-xs text-slate-400 hover:text-white transition-colors"
      >
        ביטול
      </button>
    </div>
  );

  const failureText = video.status === 'questions_failed' ? getVideoFailureText(video) : null;
  const handleAdminDeleted = (videoId: string, message: string) => {
    onVideoDeleted?.(videoId);
    onNotice?.(message);
  };

  // Small grid and rows: one line of icon-only actions. The failure message and the
  // "unavailable" note move into tooltips; the admin details become an icon (small grid)
  // or one truncated line (rows). Same actions, states and confirms as the regular footer.
  const compactActions = (
    <div className={`flex flex-wrap items-center gap-1.5 ${isRow ? 'pt-1' : 'pt-2.5 border-t border-slate-800/80'}`}>
      {failureText && (
        <InfoTip
          label="הסרטון נוסף ללא שאלות AI: הצגת הסיבה"
          content={
            <>
              <p className="font-semibold mb-1 text-rose-300">הסרטון נוסף ללא שאלות AI:</p>
              <p>{failureText}</p>
            </>
          }
          className="shrink-0 inline-flex items-center justify-center h-8 w-8 rounded-xl text-rose-300 hover:text-white bg-rose-500/10 border border-rose-500/30"
        >
          <AlertTriangle className="w-4 h-4" />
        </InfoTip>
      )}

      {isUnavailable && (
        <InfoTip
          label="הסרטון אינו זמין עקב מחיקה"
          content={
            <>
              <p className="font-semibold mb-1">הסרטון אינו זמין עקב מחיקה</p>
              <p>אפשר להעלות אותו מחדש או להסיר אותו מהרשימה.</p>
            </>
          }
          className="shrink-0 inline-flex items-center justify-center h-8 w-8 rounded-xl text-slate-300 bg-slate-800/60 border border-slate-700"
        >
          <AlertTriangle className="w-4 h-4" />
        </InfoTip>
      )}

      <IconButton
        label="צפייה ולמידה"
        tone="primary"
        disabled={isUnavailable}
        onClick={(e) => {
          e.stopPropagation();
          if (!isUnavailable) onWatch(contentItem);
        }}
      >
        <Play className="w-3.5 h-3.5 fill-current" />
      </IconButton>

      {extraActions}

      {video.status === 'questions_failed' && (
        <IconButton
          label={retrySecondsRemaining > 0 ? `ניתן לנסות שוב בעוד ${retrySecondsRemaining} שניות` : 'ניסיון חוזר ליצור שאלות'}
          tone="amber"
          disabled={isRetrying || retrySecondsRemaining > 0}
          onClick={handleRetry}
        >
          <RotateCw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
          {retrySecondsRemaining > 0 && <span>{retrySecondsRemaining}</span>}
        </IconButton>
      )}

      {canDeleteVideo && (
        showConfirmVideoDelete ? (
          videoDeleteConfirm
        ) : (
          <IconButton
            label="מחיקת סרטון פגום"
            tone="rose"
            onClick={(e) => { e.stopPropagation(); setShowConfirmVideoDelete(true); }}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </IconButton>
        )
      )}

      {isUnavailable && (
        <IconButton label={isReuploading ? 'מעלה...' : 'העלאה מחדש'} tone="amber" disabled={isReuploading} onClick={handleReupload}>
          <RotateCw className={`w-3.5 h-3.5 ${isReuploading ? 'animate-spin' : ''}`} />
        </IconButton>
      )}

      {showDelete && (
        showConfirmDelete ? (
          removeConfirm
        ) : (
          <IconButton
            label="הסרה מהסרטונים שלי"
            onClick={(e) => { e.stopPropagation(); setShowConfirmDelete(true); }}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </IconButton>
        )
      )}

      <AddedByDetails contentItem={contentItem} onAdminDeleted={handleAdminDeleted} variant={isRow ? 'inline' : 'icon'} />
    </div>
  );

  return (
    <div className={`bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden hover:border-slate-700/80 transition-all flex group shadow-lg ${isRow ? 'flex-row' : 'flex-col'}`}>
      {/* Thumbnail area */}
      <div className={`relative aspect-video bg-slate-950 overflow-hidden ${isRow ? 'w-36 sm:w-64 shrink-0 self-start' : ''} ${disableCardClick ? '' : 'cursor-pointer'}`} onClick={handleCardWatch}>
        <img
          src={`https://img.youtube.com/vi/${video.youtube_id}/hqdefault.jpg`}
          alt={video.title}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          loading="lazy"
        />

        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-black/30" />

        {/* Play overlay button */}
        <div className={`absolute inset-0 flex items-center justify-center opacity-0 transition-opacity ${disableCardClick ? '' : 'group-hover:opacity-100'}`}>
          <div className={`${isSmall ? 'w-10 h-10' : 'w-14 h-14'} rounded-full bg-indigo-600/90 text-white flex items-center justify-center shadow-xl shadow-indigo-600/40 backdrop-blur-sm transform scale-90 group-hover:scale-100 transition-transform`}>
            <Play className={`${isSmall ? 'w-4 h-4' : 'w-6 h-6'} fill-current mr-0.5`} />
          </div>
        </div>

        {/* Status Badges */}
        <div className={`absolute flex items-center gap-1.5 ${isSmall ? 'top-1.5 right-1.5' : 'top-3 right-3'}`}>
          {video.status === 'ready' && (
            <span className={`inline-flex items-center gap-1 ${badgeSize} rounded-full font-semibold bg-emerald-500/90 text-white shadow-md backdrop-blur-sm`}>
              <CheckCircle className="w-3.5 h-3.5" />
              <span>מוכן עם שאלות</span>
            </span>
          )}

          {video.status === 'processing' && (
            <span className={`inline-flex items-center gap-1 ${badgeSize} rounded-full font-semibold bg-amber-500/90 text-white shadow-md backdrop-blur-sm animate-pulse`}>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>מעבד שאלות...</span>
            </span>
          )}

          {video.status === 'queued' && (
            <span className={`inline-flex items-center gap-1 ${badgeSize} rounded-full font-semibold bg-slate-700/90 text-slate-100 shadow-md backdrop-blur-sm`}>
              <Clock className="w-3.5 h-3.5" />
              <span>ממתין בתור</span>
            </span>
          )}

          {video.status === 'questions_failed' && (
            <span className={`inline-flex items-center gap-1 ${badgeSize} rounded-full font-bold bg-rose-600 text-white shadow-md shadow-rose-600/30`}>
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>פגום</span>
            </span>
          )}
        </div>

        {/* Duration badge */}
        {video.duration_seconds > 0 && (
          <div className="absolute bottom-2 left-2 flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/80 text-white text-xs font-mono">
            <Clock className="w-3 h-3 text-slate-300" />
            <span>{formatDuration(video.duration_seconds)}</span>
          </div>
        )}
      </div>

      {/* Card Content */}
      <div className={`flex-1 min-w-0 flex flex-col justify-between ${isSmall ? 'p-3' : 'p-4'}`}>
        <div>
          {/* Categories (hidden on phones in the small layouts, to keep them readable) */}
          <div className={`flex-wrap gap-1.5 mb-2 ${isSmall ? 'hidden sm:flex' : 'flex'}`}>
            {video.categories && video.categories.length > 0 ? (
              video.categories.map((cat, idx) => (
                <span
                  key={idx}
                  className="px-2 py-0.5 rounded-md text-xs font-medium bg-slate-800 text-indigo-300 border border-indigo-900/40"
                >
                  {cat}
                </span>
              ))
            ) : (
              <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-slate-800 text-slate-400">
                אחר
              </span>
            )}
          </div>

          {/* Title */}
          <h3
            className={`${isCompact ? 'text-sm' : 'text-base'} font-bold text-white line-clamp-2 mb-2 ${disableCardClick ? '' : 'hover:text-indigo-300 transition-colors cursor-pointer'}`}
            onClick={handleCardWatch}
            title={video.title}
          >
            {video.title}
          </h3>

          {/* Failure reason explanation if questions failed */}
          {video.status === 'questions_failed' && !isSmall && (
            <div className="mb-3 p-2.5 rounded-xl bg-rose-950/40 border border-rose-800/40 text-rose-300 text-xs">
              <p className="font-semibold mb-1">הסרטון נוסף ללא שאלות AI:</p>
              <p>{getVideoFailureText(video)}</p>
            </div>
          )}

          {retryMessage && (!retryMessage.includes('ניתן לנסות שוב בעוד') || retrySecondsRemaining > 0) && (
            <p className="text-xs text-indigo-300 mb-2">
              {retryMessage.includes('ניתן לנסות שוב בעוד')
                ? `ניתן לנסות שוב בעוד ${retrySecondsRemaining} שניות`
                : retryMessage}
            </p>
          )}
        </div>

          {isUnavailable && !isSmall && (
            <div className="mb-3 p-2.5 rounded-xl bg-slate-800/60 border border-slate-700 text-slate-300 text-xs">
              <p className="font-semibold mb-1">הסרטון אינו זמין עקב מחיקה</p>
              <p>אפשר להעלות אותו מחדש או להסיר אותו מהרשימה.</p>
            </div>
          )}

        {isSmall ? compactActions : (<>
        {/* Card Footer Actions */}
        <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
            disabled={isUnavailable}
              onClick={() =>{
                if (isUnavailable) return;
                onWatch(contentItem)}}
              className="disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-all shadow-md shadow-indigo-600/20"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>צפייה ולמידה</span>
            </button>

            {extraActions}

            {video.status === 'questions_failed' && (
              <button
                onClick={handleRetry}
                disabled={isRetrying || retrySecondsRemaining > 0}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-amber-300 hover:text-white bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 transition-colors disabled:opacity-50"
                title="ניסיון חוזר ליצור שאלות באמצעות Gemini"
              >
                <RotateCw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin' : ''}`} />
                <span>{retrySecondsRemaining > 0 ? `ניסיון חוזר בעוד ${retrySecondsRemaining} שניות` : 'ניסיון חוזר ליצור שאלות'}</span>
              </button>
            )}

                        {canDeleteVideo && (
              showConfirmVideoDelete ? (
                videoDeleteConfirm
              ) : (
                <button
                  onClick={(e) => { e.stopPropagation(); setShowConfirmVideoDelete(true); }}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-rose-300 hover:text-white bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30"
                  title="מחיקה לצמיתות של סרטון פגום מהמאגר"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>מחיקת סרטון פגום</span>
                </button>
              )
            )}

            {isUnavailable && (
              <button
                onClick={handleReupload}
                disabled={isReuploading}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-amber-300 hover:text-white bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 disabled:opacity-50"
              >
                <RotateCw className={`w-3.5 h-3.5 ${isReuploading ? 'animate-spin' : ''}`} />
                <span>{isReuploading ? 'מעלה...' : 'העלאה מחדש'}</span>
              </button>
            )}
          </div>

          {showDelete && (
            <div>
              {showConfirmDelete ? (
                removeConfirm
              ) : (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowConfirmDelete(true);
                  }}
                  className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-slate-800 rounded-lg transition-colors"
                  title="הסרה מהסרטונים שלי"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Admins only (main library): who added this video and when */}
        <AddedByDetails
          contentItem={contentItem}
          onAdminDeleted={(videoId, message) => {
            onVideoDeleted?.(videoId);
            onNotice?.(message);
          }}
        />
        </>)}
      </div>
    </div>
  );
};
