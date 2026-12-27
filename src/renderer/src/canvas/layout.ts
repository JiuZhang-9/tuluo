import type { FileNode } from '@shared/types'

export const NODE_WIDTH = 300
export const ROOT_WIDTH = 240
export const FILE_HEIGHT = 38
export const DIR_HEIGHT = 50
export const ROOT_HEIGHT = 76
export const H_GAP = 64
export const V_GAP = 10
export const PAGER_WIDTH = 344
export const PAGER_HEIGHT = 36
export const PAGER_GAP = 10
export const FILTER_WIDTH = 344
export const FILTER_HEIGHT = 36
export const FILTER_GAP = 10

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

export interface PagerState {
  page: number
  totalPages: number
  total: number
  loading?: boolean
}

export interface LayoutPager {
  dirPath: string
  x: number
  y: number
  width: number
  height: number
  page: number
  totalPages: number
  total: number
  loading: boolean
}

export interface FilterBarState {
  key?: string | null
  loading?: boolean
  total?: number
}

export interface LayoutFilterBar {
  dirPath: string
  x: number
  y: number
  width: number
  height: number
  active: string | null
  loading: boolean
  total: number | null
}

export interface TreeLayout {
  nodes: LayoutNode[]
  edges: LayoutEdge[]
  byPath: Map<string, LayoutNode>
  pagers: LayoutPager[]
  filters: LayoutFilterBar[]
}

function heightOf(node: FileNode, rootPath: string, compactRoot: boolean): number {
  if (node.path === rootPath) return compactRoot ? DIR_HEIGHT : ROOT_HEIGHT
  return node.isDirectory ? DIR_HEIGHT : FILE_HEIGHT
}

function widthOf(node: FileNode, rootPath: string, compactRoot: boolean): number {
  if (node.path === rootPath) return compactRoot ? NODE_WIDTH : ROOT_WIDTH
  return NODE_WIDTH
}

function xOfDepth(depth: number): number {
  return depth === 0 ? 0 : ROOT_WIDTH + H_GAP + (depth - 1) * (NODE_WIDTH + H_GAP)
}

export function buildLayout(
  root: FileNode,
  childrenByDir: Record<string, FileNode[]>,
  expandedDirs: Record<string, true>,
  loadingDirs: Record<string, true>,
  compactRoot = false,
  pagerByDir: Record<string, PagerState> = {},
  filterByDir: Record<string, FilterBarState> = {}
): TreeLayout {
  const nodes: LayoutNode[] = []
  const edges: LayoutEdge[] = []
  const pagers: LayoutPager[] = []
  const filters: LayoutFilterBar[] = []
  const byPath = new Map<string, LayoutNode>()
  const heights = new Map<string, number>()

  const isExpandedDir = (node: FileNode): boolean =>
    node.isDirectory && (node.path === root.path || Boolean(expandedDirs[node.path]))

  const childrenOf = (node: FileNode): FileNode[] => {
    if (!isExpandedDir(node)) return []
    return childrenByDir[node.path] ?? []
  }

  const pagerOf = (node: FileNode): PagerState | null => {
    if (!isExpandedDir(node)) return null
    const pager = pagerByDir[node.path]
    if (!pager || pager.totalPages <= 1) return null
    return pager
  }

  const pagerHeightOf = (node: FileNode): number => {
    if (!pagerOf(node)) return 0
    return PAGER_GAP + PAGER_HEIGHT
  }

  const hasFilterBar = (node: FileNode): boolean =>
    isExpandedDir(node) && Object.prototype.hasOwnProperty.call(filterByDir, node.path)

  const filterHeightOf = (node: FileNode): number => {
    if (!hasFilterBar(node)) return 0
    return FILTER_GAP + FILTER_HEIGHT
  }

  const childrenHeight = (node: FileNode): number => {
    if (!isExpandedDir(node)) return 0
    const children = childrenOf(node)
    return (
      children.reduce((sum, child) => sum + measure(child), 0) +
      (children.length > 0 ? V_GAP * (children.length - 1) : 0) +
      pagerHeightOf(node) +
      filterHeightOf(node)
    )
  }

  const measure = (node: FileNode): number => {
    const cached = heights.get(node.path)
    if (cached !== undefined) return cached
    const own = heightOf(node, root.path, compactRoot)
    const total = Math.max(own, childrenHeight(node))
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
      if (hasFilterBar(node)) {
        const filterTop = top + block / 2 - FILTER_HEIGHT / 2
        const filter = filterByDir[node.path]
        filters.push({
          dirPath: node.path,
          x: xOfDepth(depth + 1),
          y: filterTop,
          width: FILTER_WIDTH,
          height: FILTER_HEIGHT,
          active: filter?.key ?? null,
          loading: Boolean(filter?.loading),
          total: filter?.total ?? null
        })
      }
    } else {
      const pureChildrenHeight =
        children.reduce((sum, child) => sum + measure(child), 0) +
        V_GAP * (children.length - 1)
      const pagerHeight = pagerHeightOf(node)
      const filterHeight = filterHeightOf(node)
      const contentHeight = pureChildrenHeight + pagerHeight + filterHeight
      const cursorTop = top + (block - contentHeight) / 2
      let cursor = cursorTop
      const centers: number[] = []
      for (const child of children) {
        const childBlock = measure(child)
        centers.push(place(child, depth + 1, cursor))
        cursor += childBlock + V_GAP
      }
      const pager = pagerOf(node)
      if (pager && pagerHeight > 0) {
        pagers.push({
          dirPath: node.path,
          x: xOfDepth(depth + 1),
          y: cursor - V_GAP + PAGER_GAP,
          width: PAGER_WIDTH,
          height: PAGER_HEIGHT,
          page: pager.page,
          totalPages: pager.totalPages,
          total: pager.total,
          loading: Boolean(pager.loading)
        })
      }
      if (hasFilterBar(node)) {
        const filter = filterByDir[node.path]
        filters.push({
          dirPath: node.path,
          x: xOfDepth(depth + 1),
          y: cursor - V_GAP + pagerHeight + FILTER_GAP,
          width: FILTER_WIDTH,
          height: FILTER_HEIGHT,
          active: filter?.key ?? null,
          loading: Boolean(filter?.loading),
          total: filter?.total ?? null
        })
      }
      centerY = (centers[0] + centers[centers.length - 1]) / 2
    }

    const layoutNode: LayoutNode = {
      node,
      x: xOfDepth(depth),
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
  return { nodes, edges, byPath, pagers, filters }
}
