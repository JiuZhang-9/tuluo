export const MAP_PAGE_SIZE = 10

export type PaginationSlot = number | 'start-ellipsis' | 'end-ellipsis'

export function pageCount(total: number, pageSize = MAP_PAGE_SIZE): number {
  const size = Math.max(1, Math.floor(pageSize))
  return Math.max(1, Math.ceil(Math.max(0, total) / size))
}

/**
 * Page numbers for a standard web paginator: first/last are always visible,
 * with a small window around the current page and ellipses for gaps.
 * `current` and the returned numbers are 1-based.
 */
export function pageWindow(current: number, totalPages: number): PaginationSlot[] {
  const total = Math.max(1, Math.floor(totalPages))
  const cur = Math.min(total, Math.max(1, Math.floor(current)))
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1)
  }
  if (cur <= 4) {
    const slots: PaginationSlot[] = [1, 2, 3, 4, 5, 'end-ellipsis']
    slots.push(total)
    return slots
  }
  if (cur >= total - 3) {
    const slots: PaginationSlot[] = [1, 'start-ellipsis']
    for (let page = total - 4; page <= total; page += 1) slots.push(page)
    return slots
  }
  return [1, 'start-ellipsis', cur - 1, cur, cur + 1, 'end-ellipsis', total]
}
