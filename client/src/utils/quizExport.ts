/**
 * FocusTube - the browser side of the quiz options: open the exam in a new tab and save
 * the PDF. Used at the end of a session and in a teacher class's videos tab.
 */

// /quiz?videoId=..&sessionId=..  or  /quiz?classId=..&contentId=.. (practice, nothing saved)
export const openQuizTab = (params: Record<string, string>) => {
  const link = document.createElement('a');
  link.href = `/quiz?${new URLSearchParams(params).toString()}`;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.click();
};

export const saveQuizPdf = (pdf: Blob) => {
  const url = URL.createObjectURL(pdf);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'focustube-quiz.pdf';
  link.click();
  URL.revokeObjectURL(url);
};
