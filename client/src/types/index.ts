/**
 * FocusTube Type Definitions
 */

export interface User {
  id: string;
  email: string;
  display_name: string;
  avatar_url?: string | null;
  created_at: string;
  email_verified?: boolean;
  has_password?: boolean;
}

// GET /api/users/me/quota: quota for processing NEW videos.
export interface VideoQuota {
  limit_seconds: number | null;
  used_seconds: number;
  remaining_seconds: number | null;
  window_resets_at: string | null; // UTC ISO; null before the first charge
  exempt: boolean;
}

export interface Question {
  question: string;
  options: [string, string, string, string];
  question_index: number;
}

export interface QuizQuestion {
  question: string;
  options: string[];
}

export interface QuizQuestionSet {
  video_title: string;
  questions: QuizQuestion[];
}

export interface QuizQuestionResult extends QuizQuestion {
  selected_index: number;
  correct_index: number;
  is_correct: boolean;
}

export interface QuizSubmissionResult {
  score: number;
  total: number;
  results: QuizQuestionResult[];
}

export interface VideoSegment {
  index: number;
  start_seconds: float;
  end_seconds: float;
  title: string;
  summary: string;
  text?: string;
  questions: Question[];
}

export interface Video {
  id: string;
  youtube_id: string;
  title: string;
  duration_seconds: number;
  categories: string[];
  segments: VideoSegment[];
  status: 'ready' | 'processing' | 'queued' | 'deleted' | 'questions_failed';
  failure_reason?: 'no_api_key' | 'invalid_api_key' | 'gemini_unavailable' | 'gemini_quota_exceeded' | 'no_transcript' | 'invalid_ai_response' | 'quota_exceeded' | 'video_too_long' | 'queue_cancelled' | null;
  // Hebrew text from the server for quota failures (with the numbers); shown instead of the generic reason.
  failure_message?: string | null;
  processed_at?: string;
  created_at: string;
  last_retry_at?: string;
}

export interface ContentItem {
  id: string;
  user_id: string | null;
  video_id: string;
  video: Video;
  created_at: string;
  already_exists?: boolean;
  // Main library, admins only: present only when the server sends them.
  added_by_email?: string | null;
  added_by_deleted?: boolean;
  added_at?: string | null;
}

// One page of the main library (GET /api/content/library).
export interface LibraryPage {
  items: ContentItem[];
  total: number;
  page: number;
  page_size: number;
}

export interface SessionReading {
  position_seconds: number;
  score: number;
  raw_score?: number;
  timestamp: string;
}

export interface PauseEvent {
  timestamp: string;
  position_seconds: number;
  segment_index?: number;
  question?: string;
  selected_option_index?: number;
  is_correct?: boolean;
  action_taken: 'answered' | 'rewound' | 'continued' | 'no_face';
}

export interface Session {
  id: string;
  user_id: string;
  content_id: string;
  video_title: string;
  youtube_id: string;
  started_at: string;
  ended_at?: string;
  is_active: boolean;
  reading_count: number;
  average_score: number;
  readings: SessionReading[];
  pause_events: PauseEvent[];
}

export interface StudentMetric {
  user_id: string;
  display_name: string;
  email: string;
  sessions_count: number;
  total_watch_time_seconds: number;
  average_concentration: number;
  pauses_count: number;
  correct_answers_count: number;
  wrong_answers_count: number;
  timeline_readings: Array<{
    position_seconds: number;
    score: number;
    timestamp?: string;
  }>;
}

// One student's aggregated data for one class video (sessions with at least one reading).
export interface VideoStudentMetric {
  user_id: string;
  sessions_count: number;
  total_watch_time_seconds: number;
  average_concentration: number;
  pauses_count: number;
  correct_answers_count: number;
  wrong_answers_count: number;
  timeline_readings: Array<{ position_seconds: number; score: number }>; // sampled, latest session
}

export interface VideoMetrics {
  content_id: string; // the id stored in the class content_ids
  video_id: string;
  youtube_id: string;
  title: string;
  deleted: boolean; // the video itself was deleted (tombstone)
  removed: boolean; // soft-removed from the class (hidden from students)
  students: VideoStudentMetric[]; // only students who watched the video
}

export interface ClassMember {
  user_id: string;
  display_name: string;
  email: string; // empty unless the viewer owns the class (or is this member)
  is_owner: boolean;
  avatar_url?: string | null; // future profile image
  created_at?: string | null; // owner only
}

export interface JoinRequest {
  user_id: string;
  display_name: string;
  email: string;
  requested_at: string;
}

export type ClassMembership = 'owner' | 'member' | 'invited' | 'pending' | 'none';

export interface Classroom {
  id: string;
  owner_id: string;
  owner_name: string;
  name: string;
  category: string;
  role: 'student' | 'teacher';
  join_code: string;
  content_ids: string[]; // for non-owners, without the soft-removed ones
  removed_content_ids: string[]; // owner only: soft-removed, hidden from students
  member_ids: string[];
  authorized_students: string[]; // owner only
  created_at: string;
  membership: ClassMembership;
  member_count: number;
  members: ClassMember[];
  join_requests: JoinRequest[]; // owner only
  metrics?: StudentMetric[];
  metrics_by_video?: VideoMetrics[]; // owner of a teacher class only
}

type float = number;
