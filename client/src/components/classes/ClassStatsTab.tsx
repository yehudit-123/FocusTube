/**
 * FocusTube - "Viewing data" tab of a teacher class (owner only): a class overview,
 * and drill-downs by student (all class videos for one student) or by video (all
 * students for one video). Aggregated concentration data only.
 *
 * The open sub-view lives in the parent (see AnalyticsView), so other tabs can open a
 * detail directly and the auto-refresh, which only replaces the class data, keeps it.
 */

import React, { useState } from 'react';
import { Classroom, ClassMember, SessionReading, VideoMetrics, VideoStudentMetric } from '../../types';
import { SessionChart } from '../SessionChart';
import { Avatar, StudentCard } from './StudentCard';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  HelpCircle,
  LineChart,
  Search,
  TrendingUp,
  User as UserIcon,
  Users,
  Video as VideoIcon,
} from 'lucide-react';

export type AnalyticsMode = 'student' | 'video';

export interface AnalyticsView {
  mode: AnalyticsMode | null; // null = class overview
  selectedId: string | null; // student user_id, or class content_id of the video
}

export const ANALYTICS_OVERVIEW: AnalyticsView = { mode: null, selectedId: null };

interface ClassStatsTabProps {
  classroom: Classroom;
  view: AnalyticsView;
  onViewChange: (view: AnalyticsView) => void;
}

const formatWatchTime = (seconds: number) => {
  if (seconds > 0 && seconds < 60) return `${Math.round(seconds)} שנ׳`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} דק׳`;
  return `${Math.floor(minutes / 60)} ש׳ ${minutes % 60} דק׳`;
};

const concentrationTone = (score: number) =>
  score >= 0.75 ? 'text-emerald-400' : score >= 0.6 ? 'text-amber-400' : 'text-rose-400';

interface Summary {
  sessions: number;
  watchSeconds: number;
  average: number | null; // null = no data
}

// Session-weighted average over several per-video metrics.
const summarize = (metrics: VideoStudentMetric[]): Summary => {
  const sessions = metrics.reduce((sum, m) => sum + m.sessions_count, 0);
  return {
    sessions,
    watchSeconds: metrics.reduce((sum, m) => sum + m.total_watch_time_seconds, 0),
    average: sessions
      ? metrics.reduce((sum, m) => sum + m.average_concentration * m.sessions_count, 0) / sessions
      : null,
  };
};

const Stat: React.FC<{ label: string; value: React.ReactNode; valueClass?: string }> = ({ label, value, valueClass = 'text-white' }) => (
  <div className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-center min-w-20">
    <span className="block text-[10px] text-slate-400">{label}</span>
    <span className={`text-sm font-black font-mono ${valueClass}`}>{value}</span>
  </div>
);

const EmptyState: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="text-sm text-slate-400 py-6 text-center">{children}</p>
);

// A video that was both deleted and removed from the class shows the more severe label.
const VideoStatusLabel: React.FC<{ video: VideoMetrics }> = ({ video }) => (
  <span className="shrink-0 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-800 text-slate-300 border border-slate-600">
    {video.deleted ? 'סרטון שנמחק' : 'הוסר מהכיתה'}
  </span>
);

const BackButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium"
  >
    <ArrowRight className="w-4 h-4" />
    חזרה
  </button>
);

const Thumbnail: React.FC<{ youtubeId: string; className?: string }> = ({ youtubeId, className = '' }) => (
  <img
    src={`https://img.youtube.com/vi/${youtubeId}/mqdefault.jpg`}
    alt=""
    loading="lazy"
    className={`aspect-video object-cover rounded-lg bg-slate-900 ${className}`}
  />
);

// One student's data for one video: the stats chips and, on demand, the concentration chart.
const MetricDetails: React.FC<{ metric: VideoStudentMetric; chartOpen: boolean; onToggleChart: () => void }> = ({
  metric,
  chartOpen,
  onToggleChart,
}) => {
  const readings: SessionReading[] = metric.timeline_readings.map((r) => ({ ...r, timestamp: '' }));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Stat label="ריכוז ממוצע" value={metric.average_concentration.toFixed(2)} valueClass={concentrationTone(metric.average_concentration)} />
        <Stat label="סשנים" value={metric.sessions_count} />
        <Stat label="זמן צפייה" value={formatWatchTime(metric.total_watch_time_seconds)} />
        <Stat label="עצירות" value={metric.pauses_count} />
        <Stat label="תשובות נכונות" value={metric.correct_answers_count} valueClass="text-emerald-400" />
        <Stat label="תשובות שגויות" value={metric.wrong_answers_count} valueClass="text-rose-400" />
        {readings.length > 0 && (
          <button
            type="button"
            onClick={onToggleChart}
            aria-expanded={chartOpen}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-indigo-300 hover:text-white bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30"
          >
            <LineChart className="w-4 h-4" />
            {chartOpen ? 'הסתר גרף ריכוז' : 'הצג גרף ריכוז'}
          </button>
        )}
      </div>
      {chartOpen && readings.length > 0 && (
        <div className="space-y-1">
          <p className="text-[11px] text-slate-500">ריכוז לאורך הסרטון, בצפייה האחרונה</p>
          <SessionChart readings={readings} />
        </div>
      )}
    </div>
  );
};

const SearchAndSort = <T extends string>({
  search,
  onSearch,
  placeholder,
  sort,
  onSort,
  options,
}: {
  search: string;
  onSearch: (value: string) => void;
  placeholder: string;
  sort: T;
  onSort: (value: T) => void;
  options: Array<{ value: T; label: string }>;
}) => (
  <div className="flex flex-col sm:flex-row gap-2">
    <div className="relative flex-1">
      <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="text"
        value={search}
        onChange={(e) => onSearch(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="w-full pr-10 pl-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white text-sm placeholder-slate-500 focus:outline-none focus:border-indigo-500"
      />
    </div>
    <label className="flex items-center gap-2 text-xs text-slate-400">
      מיון:
      <select
        value={sort}
        onChange={(e) => onSort(e.target.value as T)}
        className="px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white text-sm focus:outline-none focus:border-indigo-500"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  </div>
);

type StudentSort = 'name' | 'concentration' | 'watch';
type VideoSort = 'title' | 'concentration' | 'watchers';

// Students without data go last when sorting by a number.
const byNumberDesc = (a: number | null, b: number | null) => (b ?? -1) - (a ?? -1);

export const ClassStatsTab: React.FC<ClassStatsTabProps> = ({ classroom, view, onViewChange }) => {
  const [studentSearch, setStudentSearch] = useState('');
  const [studentSort, setStudentSort] = useState<StudentSort>('name');
  const [videoSearch, setVideoSearch] = useState('');
  const [videoSort, setVideoSort] = useState<VideoSort>('title');
  const [openCharts, setOpenCharts] = useState<Set<string>>(new Set());

  const students = classroom.members.filter((m) => !m.is_owner);
  const videos = classroom.metrics_by_video ?? [];

  const metricFor = (video: VideoMetrics, userId: string) => video.students.find((s) => s.user_id === userId);
  const studentSummary = (userId: string) =>
    summarize(videos.flatMap((v) => v.students.filter((s) => s.user_id === userId)));
  const videoSummary = (video: VideoMetrics) => summarize(video.students);

  const toggleChart = (key: string) =>
    setOpenCharts((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // Pressing the active option again goes back to the overview.
  const selectMode = (mode: AnalyticsMode) =>
    onViewChange(view.mode === mode ? ANALYTICS_OVERVIEW : { mode, selectedId: null });

  // A selection that no longer exists (student removed, video removed) shows the grid.
  const selectedStudent = view.mode === 'student' ? students.find((s) => s.user_id === view.selectedId) : undefined;
  const selectedVideo = view.mode === 'video' ? videos.find((v) => v.content_id === view.selectedId) : undefined;

  const switcher = (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="group" aria-label="תצוגת נתוני צפייה">
      {([
        { mode: 'student' as const, label: 'לפי תלמיד', icon: UserIcon, help: 'בחרו תלמיד כדי לראות את נתוניו בכל הסרטונים' },
        { mode: 'video' as const, label: 'לפי סרטון', icon: VideoIcon, help: 'בחרו סרטון כדי לראות את נתוני כל התלמידים בו' },
      ]).map(({ mode, label, icon: Icon, help }) => {
        const isActive = view.mode === mode;
        return (
          <button
            key={mode}
            type="button"
            aria-pressed={isActive}
            onClick={() => selectMode(mode)}
            className={`p-3 rounded-2xl border text-right transition-all cursor-pointer ${
              isActive
                ? 'bg-indigo-600/20 border-indigo-500 shadow-md shadow-indigo-600/20'
                : 'bg-slate-950 border-slate-800 hover:border-slate-700'
            }`}
          >
            <span className={`flex items-center gap-2 text-sm font-bold ${isActive ? 'text-white' : 'text-slate-200'}`}>
              <Icon className="w-4 h-4 text-indigo-400" />
              {label}
            </span>
            <span className="block text-xs text-slate-400 mt-1">{help}</span>
          </button>
        );
      })}
    </div>
  );

  const renderOverview = () => {
    if (students.length === 0) {
      return <EmptyState>עדיין אין תלמידים בכיתה. כאשר תלמידים יצטרפו ויצפו בסרטונים, הנתונים יופיעו כאן אוטומטית.</EmptyState>;
    }
    if (videos.length === 0) {
      return <EmptyState>עדיין לא נוספו סרטונים לכיתה. הוסיפו סרטונים בלשונית "סרטונים" כדי לעקוב אחר הצפייה בהם.</EmptyState>;
    }
    const summaries = students.map((s) => studentSummary(s.user_id));
    const watched = summaries.filter((s) => s.average !== null);
    const classAverage = watched.length ? watched.reduce((sum, s) => sum + (s.average ?? 0), 0) / watched.length : null;
    return (
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { icon: Users, label: 'תלמידים שצפו', value: `${watched.length} / ${students.length}` },
          {
            icon: TrendingUp,
            label: 'ריכוז ממוצע בכיתה',
            value: classAverage === null ? '—' : <span className={concentrationTone(classAverage)}>{classAverage.toFixed(2)}</span>,
          },
          { icon: BarChart3, label: 'סה״כ סשנים', value: summaries.reduce((sum, s) => sum + s.sessions, 0) },
          { icon: Clock, label: 'זמן צפייה כולל', value: formatWatchTime(summaries.reduce((sum, s) => sum + s.watchSeconds, 0)) },
        ].map(({ icon: Icon, label, value }) => (
          <div key={label} className="p-3 rounded-2xl bg-slate-950 border border-slate-800">
            <div className="flex items-center gap-1.5 text-xs text-slate-400 mb-1">
              <Icon className="w-3.5 h-3.5 text-indigo-400" />
              {label}
            </div>
            <div className="text-lg font-black text-white font-mono">{value}</div>
          </div>
        ))}
      </div>
    );
  };

  const renderStudentGrid = () => {
    const query = studentSearch.trim().toLowerCase();
    const rows = students
      .filter((s) => !query || s.display_name.toLowerCase().includes(query))
      .map((member) => ({ member, summary: studentSummary(member.user_id) }))
      .sort((a, b) =>
        studentSort === 'concentration' ? byNumberDesc(a.summary.average, b.summary.average)
          : studentSort === 'watch' ? b.summary.watchSeconds - a.summary.watchSeconds
          : a.member.display_name.localeCompare(b.member.display_name, 'he')
      );
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-white font-bold">תלמידי הכיתה ({students.length})</h3>
          <BackButton onClick={() => onViewChange(ANALYTICS_OVERVIEW)} />
        </div>
        {students.length === 0 ? (
          <EmptyState>עדיין אין תלמידים בכיתה. שתפו את קוד הכיתה כדי שתלמידים יוכלו להצטרף.</EmptyState>
        ) : (
          <>
            <SearchAndSort
              search={studentSearch}
              onSearch={setStudentSearch}
              placeholder="חיפוש תלמיד לפי שם..."
              sort={studentSort}
              onSort={setStudentSort}
              options={[
                { value: 'name', label: 'שם' },
                { value: 'concentration', label: 'ריכוז ממוצע' },
                { value: 'watch', label: 'זמן צפייה' },
              ]}
            />
            {rows.length === 0 ? (
              <EmptyState>לא נמצאו תלמידים התואמים לחיפוש.</EmptyState>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                {rows.map(({ member, summary }) => (
                  <StudentCard
                    key={member.user_id}
                    member={member}
                    isTeacherClass
                    onOpen={() => onViewChange({ mode: 'student', selectedId: member.user_id })}
                    footer={
                      <div className="flex items-center justify-between pt-2 border-t border-slate-800/60 text-xs text-slate-400">
                        {summary.average === null ? (
                          <span>עדיין לא צפה/תה בסרטוני הכיתה</span>
                        ) : (
                          <>
                            <span>
                              ריכוז ממוצע{' '}
                              <strong className={`font-mono ${concentrationTone(summary.average)}`}>{summary.average.toFixed(2)}</strong>
                            </span>
                            <span>{formatWatchTime(summary.watchSeconds)} צפייה</span>
                          </>
                        )}
                      </div>
                    }
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  const renderStudentDetail = (student: ClassMember) => {
    const summary = studentSummary(student.user_id);
    return (
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar name={student.display_name} imageUrl={student.avatar_url} size="lg" />
            <div className="min-w-0">
              <h3 className="text-lg font-bold text-white truncate">{student.display_name}</h3>
              {student.email && <p className="text-xs text-slate-400 font-mono truncate" dir="ltr">{student.email}</p>}
              <p className="text-xs text-slate-400 mt-0.5">
                {summary.average === null
                  ? 'עדיין לא צפה/תה בסרטוני הכיתה'
                  : `ריכוז ממוצע ${summary.average.toFixed(2)} · ${summary.sessions} סשנים · ${formatWatchTime(summary.watchSeconds)} צפייה`}
              </p>
            </div>
          </div>
          <BackButton onClick={() => onViewChange({ mode: 'student', selectedId: null })} />
        </div>
        {videos.length === 0 ? (
          <EmptyState>עדיין לא נוספו סרטונים לכיתה.</EmptyState>
        ) : (
          <ul className="space-y-3">
            {videos.map((video) => {
              const metric = metricFor(video, student.user_id);
              const chartKey = `${video.content_id}:${student.user_id}`;
              return (
                <li key={video.content_id} className={`p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3 ${video.deleted || video.removed ? 'opacity-75' : ''}`}>
                  <div className="flex items-center gap-3">
                    <Thumbnail youtubeId={video.youtube_id} className="w-24 shrink-0" />
                    <h4 className="flex-1 min-w-0 text-sm font-bold text-white line-clamp-2" title={video.title}>{video.title}</h4>
                    {(video.deleted || video.removed) && <VideoStatusLabel video={video} />}
                  </div>
                  {metric ? (
                    <MetricDetails metric={metric} chartOpen={openCharts.has(chartKey)} onToggleChart={() => toggleChart(chartKey)} />
                  ) : (
                    <p className="text-xs text-slate-500">אין עדיין נתוני צפייה עבור תלמיד זה</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  };

  const renderVideoGrid = () => {
    const query = videoSearch.trim().toLowerCase();
    const rows = videos
      .filter((v) => !query || v.title.toLowerCase().includes(query))
      .map((video) => ({ video, summary: videoSummary(video) }))
      .sort((a, b) =>
        videoSort === 'concentration' ? byNumberDesc(a.summary.average, b.summary.average)
          : videoSort === 'watchers' ? b.video.students.length - a.video.students.length
          : a.video.title.localeCompare(b.video.title, 'he')
      );
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-white font-bold">סרטוני הכיתה ({videos.length})</h3>
          <BackButton onClick={() => onViewChange(ANALYTICS_OVERVIEW)} />
        </div>
        {videos.length === 0 ? (
          <EmptyState>עדיין לא נוספו סרטונים לכיתה. הוסיפו סרטונים בלשונית "סרטונים".</EmptyState>
        ) : (
          <>
            <SearchAndSort
              search={videoSearch}
              onSearch={setVideoSearch}
              placeholder="חיפוש סרטון לפי כותרת..."
              sort={videoSort}
              onSort={setVideoSort}
              options={[
                { value: 'title', label: 'כותרת' },
                { value: 'concentration', label: 'ריכוז ממוצע' },
                { value: 'watchers', label: 'מספר צופים' },
              ]}
            />
            {rows.length === 0 ? (
              <EmptyState>לא נמצאו סרטונים התואמים לחיפוש.</EmptyState>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                {rows.map(({ video, summary }) => (
                  <button
                    key={video.content_id}
                    type="button"
                    onClick={() => onViewChange({ mode: 'video', selectedId: video.content_id })}
                    aria-label={`נתוני הצפייה בסרטון ${video.title}`}
                    className={`flex flex-col gap-2 p-3 rounded-2xl bg-slate-950 border border-slate-800 text-right transition-all cursor-pointer hover:border-indigo-500/60 hover:bg-slate-900 ${video.deleted || video.removed ? 'opacity-60' : ''}`}
                  >
                    <div className="relative w-full">
                      <Thumbnail youtubeId={video.youtube_id} className="w-full" />
                      {(video.deleted || video.removed) && <span className="absolute top-2 left-2"><VideoStatusLabel video={video} /></span>}
                    </div>
                    <span className="text-sm font-bold text-white line-clamp-2" title={video.title}>{video.title}</span>
                    <span className="flex items-center justify-between w-full pt-2 border-t border-slate-800/60 text-xs text-slate-400">
                      <span>{video.students.length} / {students.length} תלמידים צפו</span>
                      {summary.average !== null && (
                        <span>
                          ריכוז{' '}
                          <strong className={`font-mono ${concentrationTone(summary.average)}`}>{summary.average.toFixed(2)}</strong>
                        </span>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  const renderVideoDetail = (video: VideoMetrics) => {
    const summary = videoSummary(video);
    return (
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Thumbnail youtubeId={video.youtube_id} className={`w-28 shrink-0 ${video.deleted || video.removed ? 'opacity-60' : ''}`} />
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-white line-clamp-2" title={video.title}>{video.title}</h3>
                {(video.deleted || video.removed) && <VideoStatusLabel video={video} />}
              </div>
              <p className="text-xs text-slate-400">
                {video.students.length} / {students.length} תלמידים צפו
                {summary.average !== null && ` · ריכוז ממוצע ${summary.average.toFixed(2)} · ${formatWatchTime(summary.watchSeconds)} צפייה`}
              </p>
            </div>
          </div>
          <BackButton onClick={() => onViewChange({ mode: 'video', selectedId: null })} />
        </div>
        {students.length === 0 ? (
          <EmptyState>עדיין אין תלמידים בכיתה.</EmptyState>
        ) : (
          <ul className="space-y-3">
            {students.map((student) => {
              const metric = metricFor(video, student.user_id);
              const chartKey = `${video.content_id}:${student.user_id}`;
              return (
                <li key={student.user_id} className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
                  <div className="flex items-center gap-3">
                    <Avatar name={student.display_name} imageUrl={student.avatar_url} />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate">{student.display_name}</p>
                      {metric
                        ? student.email && <p className="text-xs text-slate-400 font-mono truncate" dir="ltr">{student.email}</p>
                        : <p className="text-xs text-slate-500">לא צפה בסרטון זה</p>}
                    </div>
                  </div>
                  {metric && (
                    <MetricDetails metric={metric} chartOpen={openCharts.has(chartKey)} onToggleChart={() => toggleChart(chartKey)} />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <p className="text-xs text-slate-400 flex items-center gap-1.5">
        <BarChart3 className="w-4 h-4 text-indigo-400" />
        מוצגים נתונים מצרפיים בלבד (ללא וידאו או נקודות פנים), עבור סרטוני הכיתה.
      </p>

      {switcher}

      {view.mode === null && renderOverview()}
      {view.mode === 'student' && (selectedStudent ? renderStudentDetail(selectedStudent) : renderStudentGrid())}
      {view.mode === 'video' && (selectedVideo ? renderVideoDetail(selectedVideo) : renderVideoGrid())}

      {/* Answers legend, shown with any detail */}
      {(selectedStudent || selectedVideo) && (
        <p className="flex items-center gap-3 text-[11px] text-slate-500">
          <span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> תשובות נכונות לשאלות ההבנה</span>
          <span className="flex items-center gap-1"><HelpCircle className="w-3.5 h-3.5 text-rose-400" /> תשובות שגויות</span>
        </p>
      )}
    </div>
  );
};
