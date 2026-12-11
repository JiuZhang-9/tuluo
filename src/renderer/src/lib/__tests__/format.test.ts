import { describe, expect, it } from 'vitest'
import { errorText, formatBytes, parentDirectories, shortenPath } from '../format'

describe('format helpers', () => {
  it('formats bytes', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1024)).toBe('1.0 KB')
    expect(formatBytes(1024 * 1024 * 2)).toBe('2.0 MB')
  })

  it('shortens long paths', () => {
    const value = 'C:\very\long\folder\name\with\many\levels\file.txt'
    const shortened = shortenPath(value, 30)
    expect(shortened.length).toBeLessThanOrEqual(31)
    expect(shortened).toContain('…')
  })

  it('builds parent directories', () => {
    expect(parentDirectories('C:/a/b/c.txt', 'C:/a')).toEqual(['C:/a', 'C:/a/b'])
  })

  it('strips electron ipc error prefix', () => {
    expect(errorText(new Error("Error invoking remote method 'x': Error: 失败"))).toBe('失败')
  })
})
