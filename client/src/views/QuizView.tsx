import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, XCircle } from 'lucide-react';
import { api } from '../services/api';
import { QuizQuestionSet, QuizSubmissionResult } from '../types';

export const QuizView: React.FC = () => {
  const [params] = useSearchParams();
  const videoId = params.get('videoId');
  const sessionId = params.get('sessionId');
  // Or a video of a teacher class, for its owner: practice only, nothing is saved.
  const classId = params.get('classId');
  const contentId = params.get('contentId');
  const isClassPractice = !!(classId && contentId);
  const loadQuiz = () =>
    isClassPractice ? api.getClassVideoQuiz(classId!, contentId!) : api.getVideoQuiz(videoId!, sessionId!);
  const submitQuiz = (chosen: number[]) =>
    isClassPractice ? api.submitClassVideoQuiz(classId!, contentId!, chosen) : api.submitVideoQuiz(videoId!, sessionId!, chosen);
  const [quiz, setQuiz] = useState<QuizQuestionSet | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [result, setResult] = useState<QuizSubmissionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isClassPractice && (!videoId || !sessionId)) {
      setError('חסרים פרטי המבחן');
      setIsLoading(false);
      return;
    }
    loadQuiz()
      .then((data) => {
        setQuiz(data);
        setAnswers(Array(data.questions.length).fill(-1));
      })
      .catch((err: any) => setError(err?.message || 'לא ניתן לטעון את המבחן'))
      .finally(() => setIsLoading(false));
  }, [videoId, sessionId, classId, contentId]);

  const submit = async () => {
    if (!quiz) return;
    if (answers.some((answer) => answer < 0)) {
      setError('יש לענות על כל השאלות');
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      setResult(await submitQuiz(answers));
    } catch (err: any) {
      setError(err?.message || 'לא ניתן לשלוח את המבחן');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) return <div className="py-20 text-center text-slate-400">טוען מבחן...</div>;
  if (error && !quiz) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <AlertCircle className="mx-auto h-10 w-10 text-rose-400" />
        <p role="alert" className="mt-4 text-rose-300">{error}</p>
      </div>
    );
  }

  return (
    <main id="main-content" className="min-h-screen w-full bg-slate-950 px-4 py-8 text-slate-100" dir="rtl" tabIndex={-1}>
      <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-black text-white">מבחן מסכם</h1>
      {quiz && <p className="mt-2 text-slate-400">{quiz.video_title}</p>}
      {isClassPractice && (
        <p className="mt-2 text-sm text-indigo-300">מבחן תרגול: התשובות והציון אינם נשמרים.</p>
      )}

      {!result && quiz && (
        <div className="mt-6 space-y-5">
          {quiz.questions.map((question, questionIndex) => (
            <section key={questionIndex} className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <p className="font-bold leading-relaxed text-white">{questionIndex + 1}. {question.question}</p>
              <div className="mt-3 grid gap-2">
                {question.options.map((option, optionIndex) => (
                  <label key={optionIndex} className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-800 p-3 text-sm text-slate-200 hover:bg-slate-800">
                    <input
                      type="radio"
                      name={`question-${questionIndex}`}
                      checked={answers[questionIndex] === optionIndex}
                      onChange={() => setAnswers((current) => current.map((answer, index) => index === questionIndex ? optionIndex : answer))}
                    />
                    <span>{option}</span>
                  </label>
                ))}
              </div>
            </section>
          ))}
          {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void submit()}
            className="w-full rounded-xl bg-indigo-600 px-5 py-3 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {isSubmitting ? 'שולח...' : 'שליחת המבחן'}
          </button>
        </div>
      )}

      {result && (
        <div className="mt-6 space-y-5">
          <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-5 text-center">
            <p className="text-sm text-indigo-300">ציון סופי</p>
            <p className="mt-1 text-3xl font-black text-white">{result.score}/{result.total}</p>
          </div>
          {result.results.map((item, index) => (
            <div key={index} className={`rounded-2xl border p-5 ${item.is_correct ? 'border-emerald-500/30 bg-emerald-950/20' : 'border-rose-500/30 bg-rose-950/20'}`}>
              <div className="flex items-start gap-3">
                {item.is_correct ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" /> : <XCircle className="h-5 w-5 shrink-0 text-rose-400" />}
                <div>
                  <p className="font-bold text-white">{index + 1}. {item.question}</p>
                  <p className="mt-2 text-sm text-slate-300">התשובה הנכונה: {item.options[item.correct_index]}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      </div>
    </main>
  );
};
