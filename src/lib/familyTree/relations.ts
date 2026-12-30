/**
 * 家族樹的資料模型,以及「從關係線的稱呼判斷親屬關係」的規則。
 * 只有純函式,不碰資料庫與瀏覽器,方便單元測試。
 */

export type FamilyRelationType = "parent" | "spouse" | "sibling";

/** type 是 parent 時,a 是 b 的父母;spouse、sibling 沒有方向。 */
export type FamilyRelation = {
  type: FamilyRelationType;
  a: string;
  b: string;
  /** 畫成虛線:收養、繼親、結拜、前任等。 */
  dashed: boolean;
  /** 只用在親子:孩子只屬於這一位,線不要從他跟伴侶中間往下畫。 */
  solo?: boolean;
};

export type SourceRelationship = {
  aId: string;
  bId: string;
  /** B 是 A 的什麼人(跟條目頁「人際關係」清單的讀法一致)。 */
  label: string | null;
  /** A 是 B 的什麼人。 */
  labelReverse: string | null;
};

type Kin = "parent" | "child" | "spouse" | "sibling";
type Reading = { kin: Kin; dashed: boolean };

const words = (text: string) => text.split(" ");

const WORDS: Record<Kin, Set<string>> = {
  parent: new Set(
    words(
      "父 母 父親 母親 父母 雙親 爸 媽 爸爸 媽媽 爹 娘 爹爹 娘親 阿爸 阿母 阿爹 阿娘 老爸 老媽 父皇 母后 父王 母妃 father mother dad mom parent",
    ),
  ),
  child: new Set(
    words(
      "子 女 兒子 女兒 孩子 子女 兒女 長子 長女 次子 次女 三子 三女 么子 么女 幼子 幼女 獨子 獨女 嫡子 嫡女 庶子 庶女 私生子 私生女 son daughter child",
    ),
  ),
  spouse: new Set(
    words(
      "配偶 夫妻 夫婦 夫 妻 丈夫 妻子 老公 老婆 太太 夫君 娘子 相公 髮妻 正妻 側室 妾 伴侶 道侶 husband wife spouse",
    ),
  ),
  sibling: new Set(
    words(
      "手足 兄弟 姊妹 姐妹 兄妹 姊弟 姐弟 兄 弟 姊 姐 妹 哥哥 弟弟 姊姊 姐姐 妹妹 兄長 胞兄 胞弟 胞姊 胞姐 胞妹 雙胞胎 孿生兄弟 孿生姊妹 brother sister sibling twin",
    ),
  ),
};

/** 兩個人合稱的寫法,依字的順序:A 是前面那個人。 */
const PARENT_FIRST_PAIRS = new Set(words("父子 父女 母子 母女"));

const BLOOD_PREFIX = /^(我的|親生的?|生|同父異母的?|同母異父的?|亡)/;
const DASHED_PREFIX = /^(養|義|乾|繼|前|未婚)/;

/** 看起來是親屬,但缺中間的人(祖孫、叔姪)或說法有歧義(大哥),要請使用者自己補。 */
const UNPLACED_KIN =
  /祖父|祖母|外公|外婆|爺爺|奶奶|阿公|阿嬤|曾祖|祖先|後代|後裔|孫|伯父|伯母|叔叔|叔父|嬸|姑姑|姑母|姑媽|舅|阿姨|姨母|姨媽|姪|侄|甥|堂兄|堂弟|堂姊|堂姐|堂妹|表兄|表弟|表哥|表姊|表姐|表妹|岳父|岳母|公公|婆婆|媳婦|女婿|妯娌|連襟|嫂|姊夫|姐夫|妹夫|大哥|二哥|三哥|大姊|大姐|二姊|二姐|家人|親戚|家族|血親/;

function readWord(word: string): Reading | "a-parent-of-b" | "a-parent-of-b-dashed" | null {
  let rest = word;
  let dashed = false;
  for (let i = 0; i < 3; i++) {
    for (const kin of Object.keys(WORDS) as Kin[]) {
      if (WORDS[kin].has(rest)) return { kin, dashed };
    }
    if (PARENT_FIRST_PAIRS.has(rest)) return dashed ? "a-parent-of-b-dashed" : "a-parent-of-b";
    if (DASHED_PREFIX.test(rest)) {
      dashed = true;
      rest = rest.replace(DASHED_PREFIX, "");
    } else if (BLOOD_PREFIX.test(rest)) {
      rest = rest.replace(BLOOD_PREFIX, "");
    } else {
      return null;
    }
  }
  return null;
}

/** 「subject 是 other 的 label」。讀不出親屬關係時回傳 null。 */
function readLabel(label: string | null, subject: string, other: string): FamilyRelation | null {
  for (const part of (label ?? "").toLowerCase().split(/[\s/、,,;;|()()・·&+]+/)) {
    const reading = readWord(part);
    if (!reading) continue;
    if (typeof reading === "string") {
      // 合稱照字面順序,前面的人是這條關係線的 other(也就是說出稱呼的那一端)。
      return { type: "parent", a: other, b: subject, dashed: reading.endsWith("dashed") };
    }
    const { kin, dashed } = reading;
    if (kin === "parent") return { type: "parent", a: subject, b: other, dashed };
    if (kin === "child") return { type: "parent", a: other, b: subject, dashed };
    return { type: kin, a: other, b: subject, dashed };
  }
  return null;
}

const samePair = (r: FamilyRelation, a: string, b: string) =>
  (r.a === a && r.b === b) || (r.a === b && r.b === a);

/** ancestor 是不是 person 的直系長輩(或就是同一人)。 */
function isAncestor(relations: FamilyRelation[], ancestor: string, person: string): boolean {
  const seen = new Set<string>();
  const queue = [person];
  while (queue.length > 0) {
    const current = queue.pop()!;
    if (current === ancestor) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const r of relations) if (r.type === "parent" && r.b === current) queue.push(r.a);
  }
  return false;
}

/**
 * 只登記了一位父母、而他剛好只有一位(實線的)伴侶時,回傳那位伴侶:
 * 親子線照家族樹的慣例從兩人中間往下畫。有好幾位伴侶就無從判斷,不猜。
 */
export function impliedPartner(relations: FamilyRelation[], link: FamilyRelation): string | null {
  if (link.type !== "parent") return null;
  if (relations.filter((r) => r.type === "parent" && r.b === link.b).length !== 1) return null;
  const partners = relations.filter((r) => r.type === "spouse" && (r.a === link.a || r.b === link.a));
  if (partners.length !== 1 || partners[0].dashed) return null;
  const partner = partners[0].a === link.a ? partners[0].b : partners[0].a;
  return partner === link.b ? null : partner;
}

/** 加入一條關係。會變成「自己的長輩是自己的晚輩」時不加,回傳 null。 */
export function addFamilyRelation(
  relations: FamilyRelation[],
  added: FamilyRelation,
): FamilyRelation[] | null {
  if (added.a === added.b) return null;
  if (added.type === "parent" && isAncestor(relations, added.b, added.a)) return null;
  const index = relations.findIndex((r) => r.type === added.type && samePair(r, added.a, added.b));
  return index === -1 ? [...relations, added] : relations.with(index, added);
}

/** 把親子關係的兩端對調。對調後會互相矛盾時回傳 null。 */
export function swapFamilyRelation(
  relations: FamilyRelation[],
  index: number,
): FamilyRelation[] | null {
  const target = relations[index];
  const swapped = { type: target.type, a: target.b, b: target.a, dashed: target.dashed };
  if (isAncestor(relations.toSpliced(index, 1), swapped.b, swapped.a)) return null;
  return relations.with(index, swapped);
}

/** 從世界觀的關係線挑出能放進家族樹的,其餘看起來像親屬的另外列出。 */
export function detectFamilyRelations(rows: SourceRelationship[]): {
  relations: FamilyRelation[];
  unplaced: SourceRelationship[];
} {
  let relations: FamilyRelation[] = [];
  const unplaced: SourceRelationship[] = [];
  for (const row of rows) {
    const found =
      readLabel(row.label, row.bId, row.aId) ?? readLabel(row.labelReverse, row.aId, row.bId);
    const next = found && addFamilyRelation(relations, found);
    if (next) relations = next;
    else if (found || UNPLACED_KIN.test(`${row.label ?? ""} ${row.labelReverse ?? ""}`)) {
      unplaced.push(row);
    }
  }
  return { relations, unplaced };
}

export type CustomPerson = { id: string; name: string };

export type FamilyTreeDraft = {
  title: string;
  custom: CustomPerson[];
  relations: FamilyRelation[];
};

export const MAX_NAME_LENGTH = 40;
export const MAX_TITLE_LENGTH = 60;

/**
 * 讀回存在瀏覽器裡的草稿。世界觀角色只存 id,名字每次都用伺服器給的;
 * 已經看不到或刪掉的角色(不在 knownIds 裡)連同他的關係一起略過。
 */
export function parseDraft(raw: string | null, knownIds: Set<string>): FamilyTreeDraft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    const custom: CustomPerson[] = value.custom
      .filter((p: CustomPerson) => typeof p.id === "string" && typeof p.name === "string")
      .map((p: CustomPerson) => ({ id: p.id, name: p.name.slice(0, MAX_NAME_LENGTH) }));
    const ids = new Set([...knownIds, ...custom.map((p) => p.id)]);
    let relations: FamilyRelation[] = [];
    for (const r of value.relations as FamilyRelation[]) {
      if (!["parent", "spouse", "sibling"].includes(r.type) || !ids.has(r.a) || !ids.has(r.b)) {
        continue;
      }
      relations =
        addFamilyRelation(relations, {
          type: r.type,
          a: r.a,
          b: r.b,
          dashed: r.dashed === true,
          ...(r.type === "parent" && r.solo === true && { solo: true }),
        }) ?? relations;
    }
    return { title: String(value.title).slice(0, MAX_TITLE_LENGTH), custom, relations };
  } catch {
    return null;
  }
}
