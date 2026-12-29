import { describe, expect, it } from 'vitest'
import { MAP_PAGE_SIZE, pageCount, pageWindow } from '../pagination'

describe('pagination', () => {
  it('computes total pages for 10 items per page', () => {
    expect(MAP_PAGE_SIZE).toBe(10)
    expect(pageCount(0)).toBe(1)
    expect(pageCount(10)).toBe(1)
    expect(pageCount(11)).toBe(2)
    expect(pageCount(150)).toBe(15)
  })

  it('shows all pages when there are at most 7', () => {
    expect(pageWindow(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('keeps first, last and a window around the current page', () => {
    expect(pageWindow(1, 15)).toEqual([1, 2, 3, 4, 5, 'end-ellipsis', 15])
    expect(pageWindow(8, 15)).toEqual([1, 'start-ellipsis', 7, 8, 9, 'end-ellipsis', 15])
    expect(pageWindow(14, 15)).toEqual([1, 'start-ellipsis', 11, 12, 13, 14, 15])
  })

  it('clamps out-of-range current pages', () => {
    expect(pageWindow(99, 3)).toEqual([1, 2, 3])
    expect(pageWindow(0, 3)).toEqual([1, 2, 3])
  })
})
