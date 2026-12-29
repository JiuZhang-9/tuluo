import { create } from 'zustand'
import type { Contact } from '@shared/types'

interface ContactsState {
  items: Contact[]
  loaded: boolean
  loading: boolean
  load: () => Promise<void>
  save: (contact: Partial<Contact>) => Promise<Contact | null>
  remove: (id: string) => Promise<void>
}

export const useContactsStore = create<ContactsState>()((set, get) => ({
  items: [],
  loaded: false,
  loading: false,

  load: async () => {
    set({ loading: true })
    try {
      const items = await window.tuluo.listContacts()
      set({ items, loaded: true })
    } finally {
      set({ loading: false })
    }
  },

  save: async (contact) => {
    try {
      const saved = await window.tuluo.saveContact(contact)
      await get().load()
      return saved
    } catch {
      return null
    }
  },

  remove: async (id) => {
    await window.tuluo.removeContact(id)
    set((state) => ({ items: state.items.filter((item) => item.id !== id) }))
  }
}))
