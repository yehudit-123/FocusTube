/**
 * FocusTube API Client
 * Communicates with the Python FastAPI backend via VITE_API_URL.
 * Supports token persistence, error parsing, and graceful offline preview fallback.
 */

import {
  User, ContentItem, Video, Session, Classroom, QuizQuestionSet, QuizSubmissionResult, VideoQuota, LibraryPage,
} from '../types';
import type { LibrarySort } from '../utils/librarySort';

// VITE_API_URL undefined -> local default (docker compose / npm run dev).
// VITE_API_URL = ''      -> same origin: requests go to relative paths like '/api/...'
//                           (Cloud Run behind a Load Balancer that routes /api/* and /health).
// A trailing slash is stripped so `${API_BASE_URL}/api/...` never produces '//'.
const API_BASE_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/+$/, '');
const TOKEN_KEY = 'FocusTube_token';
const USER_KEY = 'FocusTube_user';

export const getStoredToken = (): string | null => localStorage.getItem(TOKEN_KEY);
export const setStoredToken = (token: string): void => localStorage.setItem(TOKEN_KEY, token);
export const removeStoredToken = (): void => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
};

export const getStoredUser = (): User | null => {
  const data = localStorage.getItem(USER_KEY);
  return data ? JSON.parse(data) : null;
};

export const setStoredUser = (user: User): void => {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
};

// The client's only copy of the contact address, for the fallback quota texts below
// (used when a video has no failure_message). Server messages use the CONTACT_EMAIL setting.
const CONTACT_EMAIL = 'focustube.web@gmail.com';
const withContact = (text: string): string => `${text} אם יש צורך, ניתן לפנות אלינו במייל: ${CONTACT_EMAIL}`;

export const getHebrewFailureReason = (reason?: string | null): string => {
  switch (reason) {
    case 'no_api_key':
      return 'לא הוגדר מפתח Gemini API במערכת. הסרטון נוסף ללא שאלות וניתן לצפות בו כרגיל.';
    case 'invalid_api_key':
      return 'מפתח ה-Gemini API שהוגדר אינו תקין או שנחסם.';
    case 'gemini_unavailable':
      return 'שירות Gemini אינו זמין כרגע (עומס, חריגת מכסה או תקלה בשירות). ניתן לנסות שוב מאוחר יותר.';
    case 'gemini_quota_exceeded':
      return 'חרגנו ממכסת או מיתרת הקרדיט של Gemini. ניתן לנסות שוב מאוחר יותר.';
    case 'no_transcript':
      return 'לא נמצא תמלול ביוטיוב עבור סרטון זה (חסר כתוביות).';
    case 'invalid_ai_response':
      return 'התשובה שהתקבלה מהבינה המלאכותית לא תאמה את המבנה הנדרש.';
    case 'quota_exceeded':
      return withContact('אין מספיק מכסה לעיבוד הסרטון.');
    case 'video_too_long':
      return withContact('הסרטון ארוך מדי לעיבוד במסגרת המכסה.');
    case 'queue_cancelled':
      return 'העיבוד בוטל. אפשר לנסות שוב.';
    default:
      return 'אירעה שגיאה בעיבוד השאלות לסרטון זה.';
  }
};

// The server's own text when it sent one (quota failures carry the numbers), else the generic reason.
export const getVideoFailureText = (video: { failure_reason?: string | null; failure_message?: string | null }): string =>
  video.failure_message || getHebrewFailureReason(video.failure_reason);

// Quota display components refetch when this fires (after an add, or a failure that refunds).
export const QUOTA_CHANGED_EVENT = 'focustube:quota-changed';
export const notifyQuotaChanged = (): void => {
  window.dispatchEvent(new CustomEvent(QUOTA_CHANGED_EVENT));
};

// Check server availability
let isServerOnline: boolean | null = null;
export async function checkServerHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE_URL}/health`, { method: 'GET', signal: AbortSignal.timeout(2000) });
    if (res.ok) {
      isServerOnline = true;
      return true;
    }
  } catch {
    isServerOnline = false;
  }
  return false;
}

// An error response from the server, with its HTTP status.
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const classVideoQuizPath = (classId: string, contentId: string) =>
  `/api/classes/${encodeURIComponent(classId)}/videos/${encodeURIComponent(contentId)}/quiz`;

async function requestPdf(endpoint: string): Promise<Blob> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE_URL}${endpoint}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (res.status === 401 && token) {
    removeStoredToken();
    window.dispatchEvent(new CustomEvent('auth:unauthorized'));
    throw new Error('פג תוקף ההתחברות. יש להתחבר מחדש.');
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(
      data.message || data.detail?.message || 'שגיאה ביצירת קובץ המבחן',
      res.status,
    );
  }
  return res.blob();
}

// A detail page asked for an item that does not exist or is not the user's.
export const isNotFoundError = (err: unknown): boolean =>
  err instanceof ApiError && (err.status === 404 || err.status === 422);

const PUBLIC_AUTH_ENDPOINTS = [
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/google',
  '/api/auth/password-reset/request',
  '/api/auth/password-reset/validate',
  '/api/auth/password-reset/confirm',
];

// Request helper
async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const url = `${API_BASE_URL}${endpoint}`;

  try {
    const res = await fetch(url, {
      ...options,
      headers,
    });

    // Expired login: only when a token was sent and rejected on a protected route.
    // Login and registration errors (wrong password, lockout) keep their own message.
    if (res.status === 401 && token && !PUBLIC_AUTH_ENDPOINTS.includes(endpoint)) {
      removeStoredToken();
      window.dispatchEvent(new CustomEvent('auth:unauthorized'));
      throw new Error('פג תוקף ההתחברות או שהאסימון שגוי. יש להתחבר מחדש.');
    }

    if (res.status === 204) {
      return {} as T;
    }

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      const msg = data.message || data.detail?.message || 'אירעה שגיאה בבקשה';
      throw new ApiError(msg, res.status);
    }

    return data as T;
  } catch (err: any) {
    // If network error (backend not running or connection refused), handle gracefully
    if (err.message && (err.message.includes('Failed to fetch') || err.message.includes('NetworkError') || err.name === 'TimeoutError')) {
      throw new Error('לא ניתן להתחבר לשרת. יש לבדוק שהמערכת רצה ולנסות שוב.');
    }
    throw err;
  }
}

// ==========================================
// In-Browser Local Mock for Offline Previews
// Ensures reviewer or AI agent can navigate everything seamlessly even before docker-compose starts
// ==========================================
function getMockStorage<T>(key: string, defaultValue: T): T {
  const val = localStorage.getItem(`fl_mock_${key}`);
  return val ? JSON.parse(val) : defaultValue;
}
function setMockStorage<T>(key: string, val: T): void {
  localStorage.setItem(`fl_mock_${key}`, JSON.stringify(val));
}


// Exported API Methods
export const api = {
  // Auth
  register: (data: { email: string; password: string; display_name: string }) =>
    request<User>('/api/auth/register', { method: 'POST', body: JSON.stringify(data) }),

  login: (data: { email: string; password: string }) =>
    request<{ access_token: string; token_type: string; expires_in: number }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  googleLogin: (credential: string) =>
    request<{ access_token: string; token_type: string; expires_in: number }>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    }),

  logout: () =>
    request<void>('/api/auth/logout', { method: 'POST' }),

  getMe: () =>
    request<User>('/api/users/me'),

  getVideoQuota: () =>
    request<VideoQuota>('/api/users/me/quota'),

  updateMe: (data: { display_name?: string }) =>
    request<User>('/api/users/me', { method: 'PATCH', body: JSON.stringify(data) }),

  uploadAvatar: async (file: File): Promise<User> => {
    const token = getStoredToken();
    const formData = new FormData();
    formData.append('file', file);
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(`${API_BASE_URL}/api/users/me/avatar`, {
      method: 'POST',
      headers,
      body: formData,
    });
    if (res.status === 401) {
      removeStoredToken();
      window.dispatchEvent(new CustomEvent('auth:unauthorized'));
      throw new Error('פג תוקף ההתחברות. יש להתחבר מחדש.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = (data as any).message || (data as any).detail?.message || 'שגיאה בהעלאת התמונה';
      throw new Error(msg);
    }
    return data as User;
  },

  deleteAvatar: () =>
    request<User>('/api/users/me/avatar', { method: 'DELETE' }),

  // Revokes every token of the user, this one included, and returns a fresh one to store.
  changePassword: (data: { current_password: string; new_password: string }) =>
    request<{ access_token: string; token_type: string; expires_in: number }>('/api/users/me/change-password', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  deleteAccount: () =>
    request<{ message: string }>('/api/users/me', { method: 'DELETE' }),

  // Password reset by email link (public)
  requestPasswordReset: (email: string) =>
    request<{ status: string; message: string }>('/api/auth/password-reset/request', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  // The token goes in the body, never in the URL.
  validatePasswordReset: (token: string) =>
    request<{ valid: boolean }>('/api/auth/password-reset/validate', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  confirmPasswordReset: (token: string, new_password: string) =>
    request<{ access_token: string; token_type: string; expires_in: number }>('/api/auth/password-reset/confirm', {
      method: 'POST',
      body: JSON.stringify({ token, new_password }),
    }),

  // Email verification
  sendVerificationCode: () =>
    request<{ status: string }>('/api/auth/verify/send', { method: 'POST' }),

  confirmVerificationCode: (code: string) =>
    request<User>('/api/auth/verify/confirm', { method: 'POST', body: JSON.stringify({ code }) }),

  // Content & Library
  getContent: (params?: { search?: string; category?: string; scope?: 'mine' | 'all' }) => {
    const query = new URLSearchParams();
    if (params?.search) query.append('search', params.search);
    if (params?.category) query.append('category', params.category);
    if (params?.scope) query.append('scope', params.scope);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return request<ContentItem[]>(`/api/content${qs}`);
  },

  // One page of the main library, filtered, sorted and counted on the server.
  getLibraryPage: (params: { page: number; pageSize: number; sort: LibrarySort; search?: string; category?: string }) => {
    const query = new URLSearchParams({
      page: String(params.page),
      page_size: String(params.pageSize),
      sort: params.sort,
    });
    if (params.search) query.append('search', params.search);
    if (params.category) query.append('category', params.category);
    return request<LibraryPage>(`/api/content/library?${query.toString()}`);
  },

  getContentItem: (contentId: string) =>
    request<ContentItem>(`/api/content/${contentId}`),

  addContent: (url_or_id: string) =>
    request<ContentItem>('/api/content', { method: 'POST', body: JSON.stringify({ url_or_id }) }),

  deleteContent: (contentId: string) =>
    request<{ message: string }>(`/api/content/${contentId}`, { method: 'DELETE' }),

  // Video retry
  retryVideo: (videoId: string) =>
    request<Video>(`/api/videos/${videoId}/retry`, { method: 'POST' }),

  getVideo: (videoId: string) =>
    request<Video>(`/api/videos/${videoId}`),

  getVideoQuiz: (videoId: string, sessionId: string) =>
    request<QuizQuestionSet>(`/api/videos/${videoId}/quiz?session_id=${encodeURIComponent(sessionId)}`),

  submitVideoQuiz: (videoId: string, sessionId: string, answers: number[]) =>
    request<QuizSubmissionResult>(`/api/videos/${videoId}/quiz/submit?session_id=${encodeURIComponent(sessionId)}`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }),

  answerPromptQuestion: (sessionId: string, data: {
    position_seconds: number;
    segment_index: number;
    question_index: number;
    selected_option_index: number;
  }) =>
    request<{ is_correct: boolean; correct_index: number; explanation: string }>(`/api/sessions/${sessionId}/answer`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  downloadVideoQuizPdf: (videoId: string, sessionId: string) =>
    requestPdf(`/api/videos/${videoId}/quiz/pdf?session_id=${encodeURIComponent(sessionId)}`),

  emailVideoQuizPdf: (videoId: string, sessionId: string) =>
    request<{ message: string }>(`/api/videos/${videoId}/quiz/email?session_id=${encodeURIComponent(sessionId)}`, {
      method: 'POST',
    }),

  // The same options for the owner of a teacher class, for a video of the class: no session,
  // and the exam is practice only (nothing is saved).
  getClassVideoQuiz: (classId: string, contentId: string) =>
    request<QuizQuestionSet>(classVideoQuizPath(classId, contentId)),

  submitClassVideoQuiz: (classId: string, contentId: string, answers: number[]) =>
    request<QuizSubmissionResult>(`${classVideoQuizPath(classId, contentId)}/submit`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }),

  downloadClassVideoQuizPdf: (classId: string, contentId: string) =>
    requestPdf(`${classVideoQuizPath(classId, contentId)}/pdf`),

  emailClassVideoQuizPdf: (classId: string, contentId: string) =>
    request<{ message: string }>(`${classVideoQuizPath(classId, contentId)}/email`, { method: 'POST' }),

    // Permanently delete a flawed video (server keeps a tombstone)
  // Admins only (enforced on the server): delete any video for every user.
  adminDeleteVideo: (videoId: string) =>
    request<{ message: string }>(`/api/admin/videos/${encodeURIComponent(videoId)}`, { method: 'DELETE' }),

  deleteVideo: (videoId: string) =>
    request<{ message: string }>(`/api/videos/${videoId}`, { method: 'DELETE' }),
  
  // Sessions
  createSession: (content_id: string) =>
    request<Session>('/api/sessions', { method: 'POST', body: JSON.stringify({ content_id }) }),

  addReading: (sessionId: string, data: { position: number; score: number; raw_score?: number }) =>
    request<{ status: string; average_score: number; reading_count: number }>(`/api/sessions/${sessionId}/readings`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  recordPause: (sessionId: string, data: {
    position_seconds: number;
    segment_index?: number;
    question?: string;
    selected_option_index?: number;
    correct_option_index?: number;
    is_correct?: boolean;
    action_taken: string;
  }) =>
    request<{ status: string }>(`/api/sessions/${sessionId}/pause`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  endSession: (sessionId: string) =>
    request<{ id: string; reading_count: number; average_score: number; ended_at: string }>(`/api/sessions/${sessionId}/end`, {
      method: 'POST',
    }),

  getSessions: () =>
    request<Session[]>('/api/sessions'),

  getSession: (sessionId: string) =>
    request<Session>(`/api/sessions/${sessionId}`),

  // Classes
  getClasses: () =>
    request<Classroom[]>('/api/classes'),

  getClass: (classId: string) =>
    request<Classroom>(`/api/classes/${classId}`),

  createClass: (data: { name: string; category: string; role: 'student' | 'teacher'; authorized_students: string[] }) =>
    request<Classroom>('/api/classes', { method: 'POST', body: JSON.stringify(data) }),

  updateClass: (classId: string, data: { authorized_students?: string[] }) =>
    request<Classroom>(`/api/classes/${classId}`, { method: 'PATCH', body: JSON.stringify(data) }),

  joinClass: (data: { join_code: string; confirmed_privacy: boolean }) =>
    request<Classroom>('/api/classes/join', { method: 'POST', body: JSON.stringify(data) }),

  approveJoinRequest: (classId: string, userId: string) =>
    request<Classroom>(`/api/classes/${classId}/requests/${userId}/approve`, { method: 'POST' }),

  declineJoinRequest: (classId: string, userId: string) =>
    request<Classroom>(`/api/classes/${classId}/requests/${userId}/decline`, { method: 'POST' }),

  removeClassMember: (classId: string, userId: string) =>
    request<Classroom>(`/api/classes/${classId}/members/${userId}`, { method: 'DELETE' }),

  addVideoToClass: (classId: string, content_id: string) =>
    request<{ message: string }>(`/api/classes/${classId}/videos`, { method: 'POST', body: JSON.stringify({ content_id }) }),

  // Permanent: the video and its viewing data leave the class.
  removeVideoFromClass: (classId: string, content_id: string) =>
    request<{ message: string }>(`/api/classes/${classId}/videos/${content_id}`, { method: 'DELETE' }),

  // Teacher class: hide a video from the students (restorable), or show it again.
  softRemoveVideoFromClass: (classId: string, content_id: string) =>
    request<Classroom>(`/api/classes/${classId}/videos/${content_id}/remove`, { method: 'POST' }),

  restoreVideoToClass: (classId: string, content_id: string) =>
    request<Classroom>(`/api/classes/${classId}/videos/${content_id}/restore`, { method: 'POST' }),

  deleteClass: (classId: string) =>
    request<{ message: string }>(`/api/classes/${classId}`, { method: 'DELETE' }),
};
