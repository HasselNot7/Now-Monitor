import type { GroupedWidget, NodeBase, Widget } from "../types";

export interface LayerNode {
  rep: number;
  i?: number;
  path?: string;
  kids?: LayerNode[];
}

export interface TreeRow {
  el: HTMLElement;
  top: number;
  bottom: number;
  leaf?: number;
  group?: string;
  depth: number;
  prompt?: boolean;
}

export type TreeDropSpec =
  | { kind: "gap"; a: number; strip: boolean }
  | { kind: "into"; path: string }
  | { kind: "blank"; a: number; strip: boolean };

export interface TreeDragPending {
  srcs: number[];
  path?: string;
  startX: number;
  startY: number;
  active: boolean;
}

/** 组路径深度："g1" → 1，"g1/g2" → 2。 */
export const tagDepth = (tag?: string) => (tag ? tag.split("/").length : 0);

/** path 组的整棵子树（直属成员 + 所有后代下标）。 */
export const subtreeOf = (widgets: { group?: string }[], path: string): number[] =>
  widgets.map((w, j) => (w?.group === path || w?.group?.startsWith(path + "/") ? j : -1))
    .filter(j => j >= 0);

/** 在已进入 grpPath 层的前提下，点击 i 应选中的集合（Figma 进入组语义）。 */
export const selTargetsAt = (widgets: { group?: string }[], i: number, grpPath: string): number[] => {
  const tag = widgets[i]?.group;
  if (!tag) return [i];
  const d = grpPath ? grpPath.split("/").length : 0;
  if (d >= tagDepth(tag)) return [i];
  const target = tag.split("/").slice(0, d + 1).join("/");
  return subtreeOf(widgets, target);
};

/** 组子树边界：rep = 最上层成员（最大下标），low = 最底层（最小下标）。 */
export function grpBounds(widgets: { group?: string }[], p: string) {
  const m = subtreeOf(widgets, p);
  return { members: m, rep: Math.max(...m), low: Math.min(...m) };
}

/** 把平铺 widgets 数组按 group 路径聚合成顶层在上的图层树。 */
export function buildLayerTree(widgets: Widget[]): LayerNode[] {
  const frontToBack = widgets.map((_, i) => i).reverse();
  const items: LayerNode[] = [];
  const groups = new Map<string, LayerNode>();
  for (const i of frontToBack) {
    const tag = widgets[i]?.group;
    if (!tag) { items.push({ rep: i, i }); continue; }
    const segs = tag.split("/");
    let parent: LayerNode | undefined;
    for (let d = 1; d <= segs.length; d++) {
      const p = segs.slice(0, d).join("/");
      let g = groups.get(p);
      if (!g) {
        g = { rep: i, path: p, kids: [] };
        groups.set(p, g);
        if (d === 1) items.push(g);
        else parent?.kids?.push(g);
      }
      parent = g;
    }
    parent?.kids?.push({ rep: i, i });
  }
  return items;
}

/** 目标行 + 热区 → 落位规格；非法目标返回 null（防环/locked/prompt/叶子中段）。 */
export function resolveTreeDrop(
  widgets: Widget[],
  row: TreeRow | null,
  zone: 0 | 1 | 2,
  d: Pick<TreeDragPending, "srcs" | "path">,
): TreeDropSpec | null {
  const isGroupSrc = d.path != null;
  const srcLeaf = d.srcs[0];
  const srcTag = isGroupSrc ? d.path! : (widgets[srcLeaf] as GroupedWidget)?.group;
  if (!row) {
    const a = widgets.reduce((m, _, i) => Math.min(m, i), Infinity);
    return { kind: "blank", a, strip: !isGroupSrc && !!srcTag };
  }
  if (row.prompt) return null;
  if (row.leaf !== undefined && d.srcs.includes(row.leaf)) return null;
  if (row.group && isGroupSrc && (row.group === d.path ||
    row.group.startsWith(d.path + "/") || d.path!.startsWith(row.group + "/"))) return null;
  if (row.leaf !== undefined && (widgets[row.leaf] as NodeBase).locked) return null;
  if (row.group) {
    const { members, rep, low } = grpBounds(widgets, row.group);
    if (members.some(j => (widgets[j] as NodeBase).locked)) return null;
    if (zone === 1) {
      if (!isGroupSrc && srcTag === row.group) return null;
      return { kind: "into", path: row.group };
    }
    const a = zone === 0 ? rep + 1 : low;
    const strip = !isGroupSrc && row.depth === 0 && !!srcTag;
    return { kind: "gap", a, strip };
  }
  if (zone === 1) return null;
  const a = zone === 0 ? row.leaf! + 1 : row.leaf!;
  const strip = !isGroupSrc && row.depth === 0 && !!srcTag;
  return { kind: "gap", a, strip };
}

/** 执行图层树落位（原地改 widgets 数组）：splice + group 前缀改写，返回 oldIdx → newIdx 映射。 */
export function applyTreeDrop(
  arr: Widget[],
  d: Pick<TreeDragPending, "srcs" | "path">,
  spec: TreeDropSpec,
): { indexMap: Map<number, number>; orig: Widget[] } {
  const orig = arr.slice();
  const block = d.srcs.map(i => arr[i]);
  const sorted = [...d.srcs].sort((a, b) => a - b);
  const at0 = spec.kind === "into" ? grpBounds(arr, spec.path).rep + 1 : spec.a;
  for (let k = sorted.length - 1; k >= 0; k--) arr.splice(sorted[k], 1);
  const k2 = Math.max(0, Math.min(arr.length, at0 - sorted.filter(s => s < at0).length));
  arr.splice(k2, 0, ...block);
  if (spec.kind === "into") {
    for (const w of block) {
      const gw = w as GroupedWidget;
      gw.group = d.path != null && gw.group ? `${spec.path}/${gw.group}` : spec.path;
    }
  } else if (spec.strip) {
    for (const w of block) {
      const gw = w as GroupedWidget;
      if (!gw.group) continue;
      const cut = gw.group.lastIndexOf("/");
      if (cut < 0) delete gw.group;
      else gw.group = gw.group.slice(0, cut);
    }
  }
  const indexMap = new Map<number, number>();
  arr.forEach((w, ni) => indexMap.set(orig.indexOf(w), ni));
  return { indexMap, orig };
}
