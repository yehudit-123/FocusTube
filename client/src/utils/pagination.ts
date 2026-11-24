/**
 * FocusTube - which page numbers to show in a pagination bar.
 */

export type PageSlot = number | 'gap';

/**
 * Up to 7 pages: all of them. More: the first, the last and the current one with its
 * neighbours (`aroundCurrent` on each side), with a gap ('…') where pages are skipped.
 * A gap never hides a single page: it is shown instead.
 * Examples (20 pages): current 5 -> 1 … 4 5 6 … 20; current 1 -> 1 2 … 20.
 */
export function pageSlots(current: number, totalPages: number, aroundCurrent = 1): PageSlot[] {
  if (totalPages <= 1) return totalPages === 1 ? [1] : [];
  const page = Math.min(Math.max(current, 1), totalPages);
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);

  const wanted = new Set<number>([1, totalPages]);
  for (let p = page - aroundCurrent; p <= page + aroundCurrent; p++) {
    if (p >= 1 && p <= totalPages) wanted.add(p);
  }
  const sorted = [...wanted].sort((a, b) => a - b);
  const slots: PageSlot[] = [];
  sorted.forEach((p, i) => {
    const prev = sorted[i - 1];
    if (prev !== undefined && p - prev === 2) slots.push(prev + 1); // one hidden page: show it
    else if (prev !== undefined && p - prev > 2) slots.push('gap');
    slots.push(p);
  });
  return slots;
}
