import { impliedPartner, type FamilyRelation } from "./relations.ts";

/**
 * 家族樹排版:同一代排在同一列,夫妻相鄰,父母置中在子女上方。
 * 純函式,同一份資料每次算出來的位置都一樣。
 */

export const CARD_WIDTH = 132;
export const CARD_HEIGHT = 56;
const COUPLE_GAP = 40;
const UNIT_GAP = 28;
const COMPONENT_GAP = 72;
const DUMMY_WIDTH = 16;
const ROW_GAP = 48;
const LANE = 12;
const BRACKET = 10;
const PADDING = 28;
/** 沒有血緣相連的家族並排時,一列最寬到這裡就換行。 */
const SHELF_WIDTH = 1600;

export type TreeLine = { d: string; dashed: boolean };
export type TreeLayout = {
  width: number;
  height: number;
  /** x、y 是卡片左上角。 */
  cards: { id: string; x: number; y: number }[];
  lines: TreeLine[];
};

/** 同一列裡綁在一起移動的一組人(夫妻);跨代連線經過的列放一個空的佔位。 */
type Unit = { row: number; members: string[]; width: number; x: number };
/** 兩列之間的一組連線:一個起點往下接到一個或多個終點。 */
type Link = {
  from: { unit: Unit; parents: string[] };
  to: { unit: Unit; member: string | null; dashed: boolean }[];
};

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const average = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
}

function connectedGroups(ids: string[], pairs: [string, string][]): string[][] {
  const next = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const [a, b] of pairs) {
    next.get(a)!.push(b);
    next.get(b)!.push(a);
  }
  const seen = new Set<string>();
  const groups: string[][] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const group = [id];
    for (let i = 0; i < group.length; i++) {
      for (const other of next.get(group[i])!) {
        if (!seen.has(other)) {
          seen.add(other);
          group.push(other);
        }
      }
    }
    groups.push(group);
  }
  return groups;
}

/**
 * 每個人在第幾代。配偶、手足、共同的父母放同一代;如果這樣會跟親子關係
 * 矛盾(神話裡跟自己的長輩結婚之類),就不強求同代。
 */
function assignRows(ids: string[], relations: FamilyRelation[]): Map<string, number> {
  const group = new Map(ids.map((id) => [id, id]));
  const parentLinks = relations.filter((r) => r.type === "parent");

  const reaches = (from: string, to: string) => {
    const seen = new Set([from]);
    const queue = [from];
    while (queue.length > 0) {
      const current = queue.pop()!;
      for (const r of parentLinks) {
        if (group.get(r.a) !== current) continue;
        const child = group.get(r.b)!;
        if (child === to) return true;
        if (!seen.has(child)) {
          seen.add(child);
          queue.push(child);
        }
      }
    }
    return false;
  };
  const merge = (a: string, b: string) => {
    const ga = group.get(a)!;
    const gb = group.get(b)!;
    if (ga === gb || reaches(ga, gb) || reaches(gb, ga)) return;
    for (const [id, g] of group) if (g === gb) group.set(id, ga);
  };

  for (const r of relations) if (r.type === "spouse") merge(r.a, r.b);
  for (const r of relations) if (r.type === "sibling") merge(r.a, r.b);
  for (const links of groupBy(parentLinks, (r) => r.b).values()) {
    if (links.length === 2) merge(links[0].a, links[1].a);
  }

  const parentsOf = new Map<string, Set<string>>();
  const childrenOf = new Map<string, Set<string>>();
  for (const r of parentLinks) {
    const a = group.get(r.a)!;
    const b = group.get(r.b)!;
    parentsOf.set(b, (parentsOf.get(b) ?? new Set()).add(a));
    childrenOf.set(a, (childrenOf.get(a) ?? new Set()).add(b));
  }
  const depth = new Map<string, number>();
  const depthOf = (g: string): number => {
    const known = depth.get(g);
    if (known !== undefined) return known;
    const value = Math.max(-1, ...[...(parentsOf.get(g) ?? [])].map(depthOf)) + 1;
    depth.set(g, value);
    return value;
  };
  const groups = new Set(group.values());
  for (const g of groups) depthOf(g);
  // 沒有上一代的人往下靠到子女的正上方,不要全部擠在第一列。
  for (const g of groups) {
    const children = childrenOf.get(g);
    if (children && !parentsOf.has(g)) {
      depth.set(g, Math.min(...[...children].map((c) => depth.get(c)!)) - 1);
    }
  }
  const top = Math.min(...depth.values());
  return new Map(ids.map((id) => [id, depth.get(group.get(id)!)! - top]));
}

/** 把一組互為配偶的人排成一列,讓每一對盡量相鄰;多個配偶時本人在中間。 */
function orderCouples(members: string[], pairs: [string, string][]): string[] {
  const partners = new Map<string, string[]>(members.map((id) => [id, []]));
  for (const [a, b] of pairs) {
    if (!partners.has(a) || !partners.has(b)) continue;
    partners.get(a)!.push(b);
    partners.get(b)!.push(a);
  }
  const degree = (id: string) => partners.get(id)!.length;
  const busiest = members.reduce((best, id) => (degree(id) > degree(best) ? id : best));
  const start = degree(busiest) > 2 ? busiest : (members.find((id) => degree(id) === 1) ?? busiest);
  const order = [start];
  const queue = [start];
  while (queue.length > 0) {
    const id = queue.shift()!;
    for (const partner of partners.get(id)!) {
      if (order.includes(partner)) continue;
      const at = order.indexOf(id);
      const isPartner = (other: string | undefined) =>
        other !== undefined && partners.get(id)!.includes(other);
      const right = !isPartner(order[at + 1]) || isPartner(order[at - 1]);
      order.splice(right ? at + 1 : at, 0, partner);
      queue.push(partner);
    }
  }
  return order;
}

/** 維持左右順序與最小間距,讓每一組離自己想要的位置最近(保序迴歸)。 */
function placeRow(units: Unit[], desired: { x: number; weight: number }[]) {
  const offsets: number[] = [];
  units.forEach((unit, i) => {
    offsets.push(
      i === 0 ? 0 : offsets[i - 1] + (units[i - 1].width + unit.width) / 2 + UNIT_GAP,
    );
  });
  const blocks: { x: number; weight: number; count: number }[] = [];
  desired.forEach((d, i) => {
    let block = { x: d.x - offsets[i], weight: d.weight, count: 1 };
    while (blocks.length > 0 && blocks[blocks.length - 1].x > block.x) {
      const last = blocks.pop()!;
      const weight = last.weight + block.weight;
      block = {
        x: (last.x * last.weight + block.x * block.weight) / weight,
        weight,
        count: last.count + block.count,
      };
    }
    blocks.push(block);
  });
  let i = 0;
  for (const block of blocks) {
    for (let k = 0; k < block.count; k++, i++) units[i].x = block.x + offsets[i];
  }
}

const memberOffset = (unit: Unit, id: string) =>
  (unit.members.indexOf(id) - (unit.members.length - 1) / 2) * (CARD_WIDTH + COUPLE_GAP);

const isAdjacent = (unit: Unit, a: string, b: string) =>
  Math.abs(unit.members.indexOf(a) - unit.members.indexOf(b)) === 1;

/** 親子線從哪裡往下:相鄰的夫妻在兩人中間,不相鄰的在較晚那位的旁邊。 */
function sourceOffset({ unit, parents }: Link["from"]): number {
  if (parents.length === 0) return 0;
  const offsets = parents.map((p) => memberOffset(unit, p));
  if (parents.length === 1) return offsets[0];
  if (isAdjacent(unit, parents[0], parents[1])) return average(offsets);
  return Math.max(...offsets) - (CARD_WIDTH + COUPLE_GAP) / 2;
}

function layoutComponent(ids: string[], relations: FamilyRelation[]): TreeLayout {
  const rowOf = assignRows(ids, relations);
  const spouses = relations.filter((r) => r.type === "spouse");
  const spousePairs = new Map(spouses.map((r) => [pairKey(r.a, r.b), r]));

  // 子女 → 父母分組:互為配偶的兩人一組;剛好兩位且同代的也算一組;
  // 只登記一位時,跟他唯一的伴侶算一組;其他人各自一組。
  const families = new Map<string, { parents: string[]; children: Map<string, boolean> }>();
  const coParents: [string, string][] = [];
  const parentLinks = relations.filter((r) => r.type === "parent");
  for (const [child, links] of groupBy(parentLinks, (r) => r.b)) {
    const rest = [...links];
    while (rest.length > 0) {
      const first = rest.shift()!;
      const partner = rest.findIndex(
        (r) =>
          rowOf.get(r.a) === rowOf.get(first.a) &&
          (spousePairs.has(pairKey(r.a, first.a)) || links.length === 2),
      );
      const second = partner === -1 ? null : rest.splice(partner, 1)[0];
      const partnerId =
        second?.a ?? (links.length === 1 && !first.solo ? impliedPartner(relations, first) : null);
      const parents =
        partnerId && rowOf.get(partnerId) === rowOf.get(first.a)
          ? [first.a, partnerId].sort()
          : [first.a];
      if (second && !spousePairs.has(pairKey(first.a, second.a))) {
        coParents.push([first.a, second.a]);
      }
      const key = parents.join("|");
      const family = families.get(key) ?? { parents, children: new Map() };
      family.children.set(child, first.dashed && (second?.dashed ?? true));
      families.set(key, family);
    }
  }

  const couples: [string, string][] = [
    ...spouses.map((r): [string, string] => [r.a, r.b]),
    ...coParents,
  ].filter(([a, b]) => rowOf.get(a) === rowOf.get(b));
  const units: Unit[] = connectedGroups(ids, couples).map((members) => ({
    row: rowOf.get(members[0])!,
    members: orderCouples(members, couples),
    width: members.length * CARD_WIDTH + (members.length - 1) * COUPLE_GAP,
    x: 0,
  }));
  const unitOf = new Map(units.flatMap((u) => u.members.map((id) => [id, u] as const)));

  const links: Link[] = [];
  for (const family of families.values()) {
    const unit = unitOf.get(family.parents[0])!;
    const direct: Link = { from: { unit, parents: family.parents }, to: [] };
    for (const [child, dashed] of family.children) {
      const target = unitOf.get(child)!;
      let link = direct;
      for (let row = unit.row + 1; row < target.row; row++) {
        const dummy: Unit = { row, members: [], width: DUMMY_WIDTH, x: 0 };
        units.push(dummy);
        link.to.push({ unit: dummy, member: null, dashed });
        link = { from: { unit: dummy, parents: [] }, to: [] };
        links.push(link);
      }
      link.to.push({ unit: target, member: child, dashed });
    }
    links.push(direct);
  }

  const siblings = relations.filter(
    (r) =>
      r.type === "sibling" &&
      rowOf.get(r.a) === rowOf.get(r.b) &&
      !parentLinks.some(
        (p) => p.b === r.a && parentLinks.some((q) => q.b === r.b && q.a === p.a),
      ),
  );

  // ---- 左右順序 ----
  const rowCount = Math.max(...units.map((u) => u.row)) + 1;
  const linksInto = groupBy(
    links.flatMap((link) => link.to.map((to) => ({ link, to }))),
    (l) => l.to.unit,
  );
  const linksFrom = groupBy(links, (l) => l.from.unit);
  const siblingUnits = new Map<Unit, Unit[]>();
  for (const r of siblings) {
    const a = unitOf.get(r.a)!;
    const b = unitOf.get(r.b)!;
    if (a === b) continue;
    siblingUnits.set(a, [...(siblingUnits.get(a) ?? []), b]);
    siblingUnits.set(b, [...(siblingUnits.get(b) ?? []), a]);
  }

  // 從最上面一代開始走訪,讓同一支的人一開始就排在一起。
  let rows: Unit[][] = Array.from({ length: rowCount }, () => []);
  const visited = new Set<Unit>();
  const visit = (unit: Unit) => {
    if (visited.has(unit)) return;
    visited.add(unit);
    rows[unit.row].push(unit);
    for (const link of linksFrom.get(unit) ?? []) for (const to of link.to) visit(to.unit);
    for (const sibling of siblingUnits.get(unit) ?? []) visit(sibling);
    for (const { link } of linksInto.get(unit) ?? []) visit(link.from.unit);
  };
  for (const unit of units.toSorted((a, b) => a.row - b.row)) visit(unit);

  const spread = () => {
    for (const row of rows) placeRow(row, row.map(() => ({ x: 0, weight: 1 })));
  };
  const sourceX = (link: Link) => link.from.unit.x + sourceOffset(link.from);
  const targetX = (to: Link["to"][number]) =>
    to.unit.x + (to.member ? memberOffset(to.unit, to.member) : 0);
  const crossings = () => {
    const segments = links.flatMap((link) =>
      link.to.map((to) => ({ row: link.from.unit.row, a: sourceX(link), b: targetX(to) })),
    );
    let count = 0;
    segments.forEach((s, i) => {
      for (const t of segments.slice(i + 1)) {
        if (s.row === t.row && (s.a - t.a) * (s.b - t.b) < -1e-6) count++;
      }
    });
    return count;
  };
  const upKey = (unit: Unit) => {
    const xs = (linksInto.get(unit) ?? []).map(({ link }) => sourceX(link));
    if (xs.length > 0) return average(xs);
    const near = siblingUnits.get(unit);
    return near ? average(near.map((u) => u.x)) : unit.x;
  };
  const downKey = (unit: Unit) => {
    const xs = (linksFrom.get(unit) ?? []).flatMap((link) => link.to.map(targetX));
    return xs.length > 0 ? average(xs) : unit.x;
  };

  spread();
  let best = rows;
  let bestCrossings = crossings();
  for (let pass = 0; pass < 12 && bestCrossings > 0; pass++) {
    const key = pass % 2 === 0 ? upKey : downKey;
    const order = rows.map((_, i) => (pass % 2 === 0 ? i : rowCount - 1 - i));
    rows = [...rows];
    for (const r of order) {
      const keys = new Map(rows[r].map((u) => [u, key(u)]));
      rows[r] = rows[r].toSorted((a, b) => keys.get(a)! - keys.get(b)!);
      placeRow(rows[r], rows[r].map(() => ({ x: 0, weight: 1 })));
    }
    const count = crossings();
    if (count < bestCrossings) {
      best = rows;
      bestCrossings = count;
    }
  }
  rows = best;
  spread();

  // 上面只看親子線。沒有父母的手足再逐一試每個位置,挑離兄弟姊妹最近、線最不交叉的。
  const siblingDistance = () =>
    siblings.reduce((sum, r) => {
      const [a, b] = [r.a, r.b].map((id) => unitOf.get(id)!.x + memberOffset(unitOf.get(id)!, id));
      return sum + Math.abs(a - b);
    }, 0);
  const linkLength = () =>
    links.reduce(
      (sum, link) => sum + link.to.reduce((s, to) => s + Math.abs(sourceX(link) - targetX(to)), 0),
      0,
    );
  const cost = () => crossings() * 1000 + linkLength() + siblingDistance();
  for (const unit of siblingUnits.keys()) {
    if (linksInto.has(unit) || units.length > 80) continue;
    const others = rows[unit.row].filter((u) => u !== unit);
    let bestRow = rows[unit.row];
    let bestCost = cost();
    for (let i = 0; i <= others.length; i++) {
      const row = others.toSpliced(i, 0, unit);
      placeRow(row, row.map(() => ({ x: 0, weight: 1 })));
      const value = cost();
      if (value < bestCost - 1) {
        bestCost = value;
        bestRow = row;
      }
    }
    rows[unit.row] = bestRow;
    placeRow(bestRow, bestRow.map(() => ({ x: 0, weight: 1 })));
  }

  // ---- 水平位置 ----
  /** 這個方向沒有連線的人:有手足就往手足靠,否則留在原地。 */
  const resting = (unit: Unit) => {
    const near = siblingUnits.get(unit);
    return { x: near ? average(near.map((u) => u.x)) : unit.x, weight: 0.01 };
  };
  const settle = () => {
    for (let pass = 0; pass < 24; pass++) {
      for (const row of rows) {
        placeRow(
          row,
          row.map((unit) => {
            const into = linksInto.get(unit) ?? [];
            if (into.length === 0) return resting(unit);
            const x = average(
              into.map(({ link, to }) => sourceX(link) - (targetX(to) - unit.x)),
            );
            return { x, weight: into.length };
          }),
        );
      }
      for (const row of rows.toReversed()) {
        placeRow(
          row,
          row.map((unit) => {
            const from = linksFrom.get(unit) ?? [];
            if (from.length === 0) return resting(unit);
            const x = average(
              from.map((link) => {
                const xs = link.to.map(targetX);
                return (Math.min(...xs) + Math.max(...xs)) / 2 - sourceOffset(link.from);
              }),
            );
            return { x, weight: from.length };
          }),
        );
      }
    }
  };
  settle();
  // 夫妻左右對調後,離自己的父母或子女更近就對調。
  const pull = (unit: Unit) =>
    (linksInto.get(unit) ?? []).reduce(
      (sum, { link, to }) => sum + Math.abs(sourceX(link) - targetX(to)),
      0,
    );
  let flipped = false;
  for (const unit of units) {
    if (unit.members.length < 2) continue;
    const before = pull(unit);
    unit.members.reverse();
    if (pull(unit) < before - 1) flipped = true;
    else unit.members.reverse();
  }
  if (flipped) settle();

  // ---- 垂直位置:每一列上方留給連線的空間,依線的數量決定 ----
  const laneOf = new Map<Link, number>();
  const attach = new Map<Link["to"][number], number>();
  for (const into of linksInto.values()) {
    for (const same of groupBy(into, ({ to }) => to.member).values()) {
      same
        .toSorted((a, b) => sourceX(a.link) - sourceX(b.link))
        .forEach(({ link, to }, i) => {
          const x = targetX(to) + (i - (same.length - 1) / 2) * 24;
          // 幾乎對齊時就畫成一條直線,不要留下一個小折角。
          attach.set(to, Math.abs(x - sourceX(link)) < 1.5 ? sourceX(link) : x);
        });
    }
  }
  const spans = new Map(
    links.map((link) => {
      const xs = [sourceX(link), ...link.to.map((to) => attach.get(to)!)];
      return [link, [Math.min(...xs), Math.max(...xs)] as const];
    }),
  );
  const linksByRow = groupBy(links, (l) => l.from.unit.row);
  const lanesInRow = (row: number) =>
    Math.max(0, ...(linksByRow.get(row) ?? []).map((l) => laneOf.get(l)! + 1));
  for (const group of linksByRow.values()) {
    for (const link of group) laneOf.set(link, 0);
    // 上面那條的起點剛好在下面那條的終點正上方時,起點那條要走比較高的路,兩條線才不會疊在一起。
    const mustBeAbove = (a: Link, b: Link) =>
      b.to.some((to) => Math.abs(attach.get(to)! - sourceX(a)) < 6);
    for (let pass = 0, changed = true; changed && pass < 40; pass++) {
      changed = false;
      group.forEach((a, i) => {
        for (const b of group.slice(i + 1)) {
          const [a1, a2] = spans.get(a)!;
          const [b1, b2] = spans.get(b)!;
          if (a1 > b2 + 8 || b1 > a2 + 8) continue;
          const [upper, lower] = mustBeAbove(b, a) && !mustBeAbove(a, b) ? [b, a] : [a, b];
          const ordered = mustBeAbove(upper, lower);
          const gap = laneOf.get(lower)! - laneOf.get(upper)!;
          if (gap === 0 || (ordered && gap < 0)) {
            laneOf.set(lower, laneOf.get(upper)! + 1);
            changed = true;
          }
        }
      });
    }
  }

  const brackets = connectedGroups(
    [...new Set(siblings.flatMap((r) => [r.a, r.b]))],
    siblings.map((r) => [r.a, r.b]),
  ).map((members) => ({
    members,
    row: rowOf.get(members[0])!,
    dashed: siblings.filter((r) => members.includes(r.a)).every((r) => r.dashed),
  }));
  const bracketsByRow = groupBy(brackets, (b) => b.row);
  const rowTop: number[] = [];
  let y = 0;
  for (let row = 0; row < rowCount; row++) {
    const bracketSpace = (bracketsByRow.get(row)?.length ?? 0) * BRACKET;
    if (row > 0) y += ROW_GAP + lanesInRow(row - 1) * LANE;
    y += bracketSpace + (row === 0 && bracketSpace > 0 ? BRACKET : 0);
    rowTop.push(y);
    y += CARD_HEIGHT;
  }

  // ---- 畫線 ----
  const lines: TreeLine[] = [];
  const centerX = (id: string) => unitOf.get(id)!.x + memberOffset(unitOf.get(id)!, id);
  const top = (id: string) => rowTop[rowOf.get(id)!];
  const under = (id: string) => top(id) + CARD_HEIGHT + 12;

  for (const [a, b] of couples) {
    const [left, right] = centerX(a) < centerX(b) ? [a, b] : [b, a];
    const relation = spousePairs.get(pairKey(a, b));
    const dashed = relation?.dashed ?? false;
    // 配偶畫雙線,只是有共同子女的畫單線。
    for (const shift of relation ? [-2.5, 2.5] : [0]) {
      if (isAdjacent(unitOf.get(a)!, a, b)) {
        const lineY = top(a) + CARD_HEIGHT / 2 + shift;
        lines.push({
          d: `M${centerX(left) + CARD_WIDTH / 2} ${lineY}H${centerX(right) - CARD_WIDTH / 2}`,
          dashed,
        });
      } else {
        const lineY = under(a) + shift;
        lines.push({
          d: `M${centerX(left) - shift} ${top(a) + CARD_HEIGHT}V${lineY}H${centerX(right) + shift}V${top(a) + CARD_HEIGHT}`,
          dashed,
        });
      }
    }
  }

  for (const link of links) {
    const { unit, parents } = link.from;
    const x = sourceX(link);
    const bottom = rowTop[unit.row] + CARD_HEIGHT;
    let start = bottom;
    if (parents.length === 0) start = rowTop[unit.row];
    else if (parents.length === 2) {
      const adjacent = isAdjacent(unit, parents[0], parents[1]);
      const double = spousePairs.has(pairKey(parents[0], parents[1])) ? 2.5 : 0;
      start = (adjacent ? bottom - CARD_HEIGHT / 2 : bottom + 12) + double;
    }
    const bus = bottom + ROW_GAP / 2 + laneOf.get(link)! * LANE;
    const allDashed = link.to.every((to) => to.dashed);
    lines.push({ d: `M${x} ${start}V${bus}`, dashed: allDashed });
    for (const dashed of [true, false]) {
      const xs = link.to.filter((to) => to.dashed === dashed).map((to) => attach.get(to)!);
      if (xs.length === 0) continue;
      const from = Math.min(x, ...xs);
      const to = Math.max(x, ...xs);
      if (to - from > 0.5) lines.push({ d: `M${from} ${bus}H${to}`, dashed });
    }
    for (const to of link.to) {
      lines.push({ d: `M${attach.get(to)!} ${bus}V${rowTop[to.unit.row]}`, dashed: to.dashed });
    }
  }

  for (const [row, group] of bracketsByRow) {
    const drops = links
      .flatMap((link) => link.to)
      .filter((to) => to.unit.row === row)
      .map((to) => attach.get(to)!)
      .sort((a, b) => a - b);
    group.forEach(({ members, dashed }, i) => {
      const lineY = rowTop[row] - (i + 1) * BRACKET;
      // 往左偏一點,避開從正上方接下來的親子線。
      const xs = members.map((id) => centerX(id) - 28).sort((a, b) => a - b);
      const ticks = xs.map((x) => `M${x} ${rowTop[row]}V${lineY}`).join("");
      // 橫線遇到別人的親子線時拱過去,不然會看起來像同一對父母的子女。
      const end = xs[xs.length - 1];
      const hops = drops
        .filter((x) => x > xs[0] + 7 && x < end - 7)
        .map((x) => `H${x - 6}C${x - 6} ${lineY - 8} ${x + 6} ${lineY - 8} ${x + 6} ${lineY}`)
        .join("");
      lines.push({ d: `${ticks}M${xs[0]} ${lineY}${hops}H${end}`, dashed });
    });
  }

  // 不在同一代的配偶、手足:直接拉一條曲線。
  for (const r of relations) {
    if (r.type === "parent" || rowOf.get(r.a) === rowOf.get(r.b)) continue;
    const [upper, lower] = rowOf.get(r.a)! < rowOf.get(r.b)! ? [r.a, r.b] : [r.b, r.a];
    const side = CARD_WIDTH / 2;
    const x1 = centerX(upper) + side;
    const x2 = centerX(lower) + side;
    const y1 = top(upper) + CARD_HEIGHT / 2;
    const y2 = top(lower) + CARD_HEIGHT / 2;
    const bend = Math.max(x1, x2) + 24;
    for (const shift of r.type === "spouse" ? [0, 5] : [0]) {
      lines.push({
        d: `M${x1} ${y1 + shift}C${bend + shift} ${y1 + shift} ${bend + shift} ${y2 - shift} ${x2} ${y2 - shift}`,
        dashed: r.dashed,
      });
    }
  }

  const left = Math.min(...units.map((u) => u.x - u.width / 2));
  const right = Math.max(...units.map((u) => u.x + u.width / 2));
  return {
    width: right - left,
    height: y,
    cards: ids.map((id) => ({ id, x: centerX(id) - CARD_WIDTH / 2 - left, y: top(id) })),
    lines: lines.map((line) => ({ ...line, d: translatePath(line.d, -left, 0) })),
  };
}

/** 只處理這個檔案自己產生的絕對座標指令(M、V、H、C)。 */
function translatePath(d: string, dx: number, dy: number): string {
  const round = (n: number) => Math.round(n * 100) / 100;
  return d.replace(/([MVHC])([^MVHC]*)/g, (_, command: string, args: string) => {
    const numbers = args.trim().split(/\s+/).map(Number);
    const moved = numbers.map((n, i) => {
      const vertical = command === "V" || (command !== "H" && i % 2 === 1);
      return round(n + (vertical ? dy : dx));
    });
    return command + moved.join(" ");
  });
}

/** 有關係的人才會出現在樹上;彼此沒有關聯的家族分開並排。 */
export function layoutFamilyTree(relations: FamilyRelation[]): TreeLayout {
  const ids = [...new Set(relations.flatMap((r) => [r.a, r.b]))];
  if (ids.length === 0) return { width: 0, height: 0, cards: [], lines: [] };

  const components = connectedGroups(ids, relations.map((r) => [r.a, r.b]))
    .map((members) => {
      const set = new Set(members);
      return layoutComponent(members, relations.filter((r) => set.has(r.a)));
    })
    .sort((a, b) => b.cards.length - a.cards.length);

  const maxWidth = Math.max(SHELF_WIDTH, components[0].width);
  const cards: TreeLayout["cards"] = [];
  const lines: TreeLine[] = [];
  let x = 0;
  let y = 0;
  let shelfHeight = 0;
  let width = 0;
  for (const component of components) {
    if (x > 0 && x + component.width > maxWidth) {
      x = 0;
      y += shelfHeight + COMPONENT_GAP;
      shelfHeight = 0;
    }
    const dx = x + PADDING;
    const dy = y + PADDING;
    for (const card of component.cards) cards.push({ ...card, x: card.x + dx, y: card.y + dy });
    for (const line of component.lines) lines.push({ ...line, d: translatePath(line.d, dx, dy) });
    x += component.width + COMPONENT_GAP;
    width = Math.max(width, x - COMPONENT_GAP);
    shelfHeight = Math.max(shelfHeight, component.height);
  }
  return { width: width + PADDING * 2, height: y + shelfHeight + PADDING * 2, cards, lines };
}
