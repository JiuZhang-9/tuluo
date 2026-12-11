import { create } from 'zustand'
import type { KnowledgePage } from '@shared/types'

interface KnowledgeState {
  pages: KnowledgePage[]
  loaded: boolean
  loading: boolean
  currentId: string | null
  query: string
  load: () => Promise<void>
  createPage: (parentId?: string | null) => Promise<KnowledgePage | null>
  savePage: (page: Partial<KnowledgePage>) => Promise<KnowledgePage | null>
  removePage: (id: string) => Promise<void>
  setCurrent: (id: string | null) => void
  setQuery: (query: string) => void
}

export const useKnowledgeStore = create<KnowledgeState>()((set, get) => ({
  pages: [],
  loaded: false,
  loading: false,
  currentId: null,
  query: '',

  load: async () => {
    set({ loading: true })
    try {
      const pages = await window.tuluo.listKnowledge()
      set((state) => ({
        pages,
        loaded: true,
        currentId:
          state.currentId && pages.some((page) => page.id === state.currentId)
            ? state.currentId
            : (pages[0]?.id ?? null)
      }))
    } finally {
      set({ loading: false })
    }
  },

  createPage: async (parentId = null) => {
    const page = await window.tuluo.saveKnowledgePage({
      title: '未命名页面',
      content: '',
      parentId
    })
    await get().load()
    set({ currentId: page.id })
    return page
  },

  savePage: async (page) => {
    try {
      const saved = await window.tuluo.saveKnowledgePage(page)
      set((state) => ({
        pages: state.pages.map((item) => (item.id === saved.id ? saved : item))
      }))
      return saved
    } catch {
      return null
    }
  },

  removePage: async (id) => {
    await window.tuluo.removeKnowledgePage(id)
    set({ currentId: get().currentId === id ? null : get().currentId })
    await get().load()
  },

  setCurrent: (id) => set({ currentId: id }),
  setQuery: (query) => set({ query })
}))
