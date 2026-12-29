import { describe, expect, it } from 'vitest'
import { classify, extensionOf, mimeFor } from '../files'

describe('file classification', () => {
  it('treats PSD and PSB as image files', () => {
    expect(classify('mockup.psd', false)).toBe('image')
    expect(classify('mockup.PSB', false)).toBe('image')
    expect(extensionOf('mockup.psd')).toBe('psd')
    expect(mimeFor('mockup.psd')).toBe('image/vnd.adobe.photoshop')
  })

  it('keeps folders and unknown extensions unchanged', () => {
    expect(classify('assets', true)).toBe('folder')
    expect(classify('model.max', false)).toBe('other')
    expect(mimeFor('model.max')).toBe('application/octet-stream')
  })
})
