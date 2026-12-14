import type { FileNode } from '@shared/types'

export const NODE_WIDTH = 300
export const ROOT_WIDTH = 240
export const FILE_HEIGHT = 38
export const DIR_HEIGHT = 50
export const ROOT_HEIGHT = 76
export const H_GAP = 64
export const V_GAP = 10

export interface LayoutNode {
  node: FileNode
  x: number
  y: number
  width: number
  height: number
  depth: number
  expanded: boolean
  loading: boolean
  childCount: number | null
  hasChildren: boolean
}

export interface LayoutEdge {
  id: string
  source: string
  target: string
}

export interface TreeLayout {
  nodes: LayoutNode[]
  edges: LayoutEdge[]
  byPath: Map<string, LayoutNode>
}

function heightOf(node: FileNode, rootPath: string, compactRoot: boolean): number {
  if (node.path === rootPath) return compactRoot ? DIR_HEIGHT : ROOT_HEIGHT
  return node.isDirectory ? DIR_HEIGHT : FILE_HEIGHT
}

function widthOf(node: FileNode, rootPath: string, compactRoot: boolean): number {
  if (node.path === rootPath) return compactRoot ? NODE_WIDTH : ROOT_WIDTH
  return NODE_WIDTH
}

export function buildLayout(
  root: FileNode,
  childrenByDir: Record<string, FileNode[]>,
  expandedDirs: Record<string, true>,
  loadingDirs: Record<string, true>,
  compactRoot = false
): TreeLayout {
  const nodes: LayoutNode[] = []
  const edges: LayoutEdge[] = []
  const byPath = new Map<string, LayoutNode>()
  const heights = new Map<string, number>()

  const childrenOf = (node: FileNode): FileNode[] => {
    if (!node.isDirectory) return []
    if (node.path !== root.path && !expandedDirs[node.path]) return []
    return childrenByDir[node.path] ?? []
  }

  const childrenHeight = (children: FileNode[]): number =>
    children.length === 0
      ? 0
      : children.reduce((sum, child) => sum + measure(child), 0) + V_GAP * (children.length - 1)

  const measure = (node: FileNode): number => {
    const cached = heights.get(node.path)
    if (cached !== undefined) return cached
    const own = heightOf(node, root.path, compactRoot)
    const children = childrenOf(node)
    const total = Math.max(own, childrenHeight(children))
    heights.set(node.path, total)
    return total
  }

  const place = (node: FileNode, depth: number, top: number): number => {
    const block = measure(node)
    const ownHeight = heightOf(node, root.path, compactRoot)
    const children = childrenOf(node)
    let centerY: number

    if (children.length === 0) {
      centerY = top + block / 2
    } else {
      const totalChildrenHeight = childrenHeight(children)
      const cursorTop = top + (block - totalChildrenHeight) / 2
      let cursor = cursorTop
      const centers: number[] = []
      for (const child of children) {
        const childBlock = measure(child)
        centers.push(place(child, depth + 1, cursor))
        cursor += childBlock + V_GAP
      }
      centerY = (centers[0] + centers[centers.length - 1]) / 2
    }

    const layoutNode: LayoutNode = {
      node,
      x:
        depth === 0
          ? 0
          : ROOT_WIDTH + H_GAP + (depth - 1) * (NODE_WIDTH + H_GAP),
      y: centerY - ownHeight / 2,
      width: widthOf(node, root.path, compactRoot),
      height: ownHeight,
      depth,
      expanded: node.isDirectory && (node.path === root.path || Boolean(expandedDirs[node.path])),
      loading: Boolean(loadingDirs[node.path]),
      childCount: node.isDirectory ? (childrenByDir[node.path]?.length ?? null) : null,
      hasChildren: node.isDirectory
    }
    nodes.push(layoutNode)
    byPath.set(node.path, layoutNode)

    for (const child of children) {
      edges.push({
        id: `e:${node.path}->${child.path}`,
        source: node.path,
        target: child.path
      })
    }

    return centerY
  }

  place(root, 0, 0)
  return { nodes, edges, byPath }
}
