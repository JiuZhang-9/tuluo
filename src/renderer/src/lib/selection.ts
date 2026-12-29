import type { FileNode } from '@shared/types'

function isUnder(child: string, parent: string): boolean {
  if (child === parent) return true
  const separator = parent.includes('\\') ? '\\' : '/'
  return child.startsWith(`${parent}${separator}`)
}

/** Drop selected descendants when their parent folder is also selected. */
export function topLevelNodes(nodes: FileNode[]): FileNode[] {
  return nodes.filter(
    (node) =>
      !nodes.some(
        (other) =>
          other.path !== node.path && other.isDirectory && isUnder(node.path, other.path)
      )
  )
}
