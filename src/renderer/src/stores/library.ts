import { create } from 'zustand'
import type { LibraryItem, LibraryType } from '@shared/types'

interface LibraryState {
  items: LibraryItem[]
  loaded: boolean
  loading: boolean
  query: string
  type: LibraryType | 'all'
  load: () => Promise<void>
  addFiles: (copy?: boolean) => Promise<number>
  saveItem: (item: Partial<LibraryItem>) => Promise<LibraryItem | null>
  removeItem: (id: string) => Promise<void>
  setQuery: (query: string) => void
  setType: (type: LibraryType | 'all') => void
}

export const useLibraryStore = create<LibraryState>()((set, get) => ({
  items: [],
  loaded: false,
  loading: false,
  query: '',
  type: 'all',

  load: async () => {
    set({ loading: true })
    try {
      const items = await window.tuluo.listLibrary()
      set({ items, loaded: true })
    } finally {
      set({ loading: false })
    }
  },

  addFiles: async (copy = false) => {
    const paths = await window.tuluo.pickLibraryFiles()
    if (paths.length === 0) return 0
    for (const filePath of paths) {
      const lower = filePath.toLowerCase()
      const type: LibraryType = /\.(png|jpe?g|gif|webp|bmp|svg|heic|tiff?)$/.test(lower)
        ? 'image'
        : /\.(xlsx?|csv|numbers)$/.test(lower)
          ? 'data'
          : /\.(pptx?|potx?)$/.test(lower)
            ? 'template'
            : /\.(docx?|pdf|txt|md)$/.test(lower)
              ? 'standard'
              : 'other'
      await window.tuluo.saveLibraryItem({ filePath, type, copy })
    }
    await get().load()
    return paths.length
  },

  saveItem: async (item) => {
    try {
      const saved = await window.tuluo.saveLibraryItem(item)
      await get().load()
      return saved
    } catch {
      return null
    }
  },

  removeItem: async (id) => {
    await window.tuluo.removeLibraryItem(id)
    set((state) => ({ items: state.items.filter((item) => item.id !== id) }))
  },

  setQuery: (query) => set({ query }),
  setType: (type) => set({ type })
}))
