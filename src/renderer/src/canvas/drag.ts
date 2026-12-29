import type { FileNode } from '@shared/types'

let dragged: FileNode | null = null

export function setDraggedNode(node: FileNode): void {
  dragged = node
}

export function getDraggedNode(): FileNode | null {
  return dragged
}

export function clearDraggedNode(): void {
  dragged = null
}
