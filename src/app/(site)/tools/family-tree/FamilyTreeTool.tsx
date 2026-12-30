"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  addFamilyRelation,
  impliedPartner,
  MAX_NAME_LENGTH,
  MAX_TITLE_LENGTH,
  parseDraft,
  swapFamilyRelation,
  type FamilyRelation,
  type FamilyTreeDraft,
  type SourceRelationship,
} from "@/lib/familyTree/relations";
import { layoutFamilyTree } from "@/lib/familyTree/layout";
import { FamilyTreeCanvas, TITLE_HEIGHT } from "./FamilyTreeCanvas";
import { downloadSvgAsPng } from "./exportPng";

export type WorldPerson = {
  id: string;
  name: string;
  slug: string;
  characterType: "pc" | "npc" | null;
  /** 不是所有人都看得到的角色(限定可見範圍或還沒過審)。 */
  isRestricted: boolean;
};

type Props = {
  worldSlug: string | null;
  worldName: string | null;
  people: WorldPerson[];
  detected: { relations: FamilyRelation[]; unplaced: SourceRelationship[] };
};

type Role = "parent" | "child" | "spouse" | "sibling";
const ROLE_LABELS: Record<Role, string> = {
  parent: "父母",
  child: "子女",
  spouse: "配偶",
  sibling: "手足",
};

const FIELD = "min-h-11 w-full min-w-0 rounded-lg border border-border bg-surface px-3 py-2 text-sm";
const SMALL_BUTTON =
  "min-h-9 rounded-lg border border-border bg-surface px-2 text-xs hover:bg-muted disabled:opacity-50";

const noSubscription = () => () => {};

/** 草稿存在瀏覽器裡,伺服器端讀不到,等到瀏覽器接手才掛上編輯器。 */
export function FamilyTreeTool(props: Props) {
  const isBrowser = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  if (!isBrowser) return <p className="mt-6 text-sm text-muted-foreground">載入中…</p>;
  return <Editor {...props} />;
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, draft: FamilyTreeDraft) {
  try {
    localStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // 無痕模式或空間不足時存不了,不影響這次的編輯。
  }
}

function Editor({ worldSlug, worldName, people, detected }: Props) {
  const storageKey = `heldendicht-family-tree:${worldSlug ?? ""}`;
  const svgRef = useRef<SVGSVGElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<FamilyTreeDraft>(
    () =>
      parseDraft(readStorage(storageKey), new Set(people.map((p) => p.id))) ?? {
        title: worldName ? `${worldName} 家族樹` : "家族樹",
        custom: [],
        relations: detected.relations,
      },
  );
  const [subject, setSubject] = useState("");
  const [other, setOther] = useState("");
  const [role, setRole] = useState<Role>("parent");
  const [dashed, setDashed] = useState(false);
  const [newName, setNewName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const persons = useMemo(
    () =>
      new Map<string, { name: string; world: WorldPerson | null }>([
        ...people.map((p) => [p.id, { name: p.name, world: p }] as const),
        ...draft.custom.map((p) => [p.id, { name: p.name, world: null }] as const),
      ]),
    [people, draft.custom],
  );
  const layout = useMemo(() => layoutFamilyTree(draft.relations), [draft.relations]);
  const nameOf = (id: string) => persons.get(id)?.name ?? "";
  const restricted = layout.cards.flatMap(({ id }) => {
    const world = persons.get(id)?.world;
    return world?.isRestricted ? [world.name] : [];
  });
  const selectedWorldPerson = persons.get(other)?.world;

  // 有改動才存,沒動過的樹會一直跟著世界觀的最新資料。
  function update(change: Partial<FamilyTreeDraft>) {
    const next = { ...draft, ...change };
    setDraft(next);
    writeStorage(storageKey, next);
    setMessage(null);
  }

  function addRelation(e: React.FormEvent) {
    e.preventDefault();
    if (subject === other) {
      setMessage("請選兩個不同的人。");
      return;
    }
    const added: FamilyRelation =
      role === "child"
        ? { type: "parent", a: other, b: subject, dashed }
        : { type: role, a: subject, b: other, dashed };
    const relations = addFamilyRelation(draft.relations, added);
    if (!relations) {
      setMessage(
        `${nameOf(added.a)}是${nameOf(added.b)}的晚輩,不能同時是父母。請先移除或對調原本的關係。`,
      );
      return;
    }
    update({ relations });
    setSubject("");
  }

  function addCustomPerson(e: React.FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    const id = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    update({ custom: [...draft.custom, { id, name }] });
    setNewName("");
    if (!subject) setSubject(id);
    else if (!other) setOther(id);
  }

  function removeCustomPerson(id: string) {
    update({
      custom: draft.custom.filter((p) => p.id !== id),
      relations: draft.relations.filter((r) => r.a !== id && r.b !== id),
    });
    if (subject === id) setSubject("");
    if (other === id) setOther("");
  }

  function swap(index: number) {
    const relations = swapFamilyRelation(draft.relations, index);
    if (relations) update({ relations });
    else setMessage("對調後會跟其他親子關係互相矛盾,請先移除相關的關係。");
  }

  function reimport() {
    let relations = draft.relations;
    for (const r of detected.relations) {
      const exists = relations.some(
        (x) => x.type === r.type && [x.a, x.b].sort().join() === [r.a, r.b].sort().join(),
      );
      if (!exists) relations = addFamilyRelation(relations, r) ?? relations;
    }
    const count = relations.length - draft.relations.length;
    if (count > 0) update({ relations });
    setMessage(count > 0 ? `帶入了 ${count} 條關係。` : "世界觀裡的親屬關係都已經在樹上了。");
  }

  function clear() {
    if (!window.confirm("要清空這棵家族樹嗎?自己加的人物和關係都會消失。")) return;
    update({ custom: [], relations: [] });
    setSubject("");
    setOther("");
  }

  async function download() {
    if (!svgRef.current) return;
    setExporting(true);
    setMessage(null);
    try {
      await downloadSvgAsPng(
        svgRef.current,
        layout.width,
        layout.height + (draft.title.trim() ? TITLE_HEIGHT : 0),
        draft.title,
      );
    } catch {
      setMessage("圖片產生失敗,請換一個瀏覽器再試一次。");
    } finally {
      setExporting(false);
    }
  }

  const personOptions = (
    <>
      <option value="" disabled>
        選擇人物
      </option>
      {draft.custom.length > 0 && (
        <optgroup label="自己加的人物">
          {draft.custom.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </optgroup>
      )}
      {people.length > 0 && (
        <optgroup label="世界觀角色">
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </optgroup>
      )}
    </>
  );

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <section aria-label="家族樹" className="min-w-0 lg:order-2">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-0 flex-1 basis-48 flex-col gap-1 text-sm font-medium">
            圖片標題
            <input
              value={draft.title}
              maxLength={MAX_TITLE_LENGTH}
              onChange={(e) => update({ title: e.target.value })}
              className={`${FIELD} font-normal`}
            />
          </label>
          <button
            type="button"
            onClick={download}
            disabled={exporting || layout.cards.length === 0}
            className="min-h-11 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground transition hover:bg-primary-hover disabled:opacity-50"
          >
            {exporting ? "產生中…" : "下載圖片"}
          </button>
        </div>

        <p role="status" className="mt-2 min-h-5 text-sm text-danger">
          {message}
        </p>

        {layout.cards.length === 0 ? (
          <div className="rounded-lg border border-border bg-surface px-6 py-16 text-center text-sm text-muted-foreground">
            {worldSlug && detected.relations.length === 0
              ? "這個世界觀的關係線裡還沒有親屬稱呼。你可以在「加入關係」自己排,不會影響世界觀的內容。"
              : "在「加入關係」選兩個人,家族樹就會出現在這裡。"}
          </div>
        ) : (
          <FamilyTreeCanvas
            svgRef={svgRef}
            layout={layout}
            title={draft.title.trim()}
            persons={persons}
            selectedId={other}
            onSelect={(id) => {
              setOther(id);
              formRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
            }}
          />
        )}

        {restricted.length > 0 && (
          <p className="mt-2 text-sm text-danger">
            分享圖片前請留意:{restricted.join("、")}在世界觀裡不是公開的角色。
          </p>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          雙線是配偶,單線是親子或手足,虛線是收養、結拜、前任等關係。子女的線從伴侶兩人中間往下連;只屬於其中一位時,在「樹上的關係」按「只連」。點樹上的人,可以直接替他加親屬。
          修改只存在這個瀏覽器,不會改到世界觀裡的關係線。
        </p>
      </section>

      <div className="flex min-w-0 flex-col gap-6 lg:order-1">
        <section>
          <h2 className="text-lg font-semibold">加入關係</h2>
          <form ref={formRef} onSubmit={addRelation} className="mt-3 flex flex-col gap-2">
            <select
              aria-label="人物"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className={FIELD}
            >
              {personOptions}
            </select>
            <div className="flex items-center gap-2 text-sm">
              <span className="shrink-0">是</span>
              <select
                aria-label="對方"
                required
                value={other}
                onChange={(e) => setOther(e.target.value)}
                className={FIELD}
              >
                {personOptions}
              </select>
              <span className="shrink-0">的</span>
            </div>
            <select
              aria-label="關係"
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              className={FIELD}
            >
              {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
            <label className="flex min-h-9 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={dashed}
                onChange={(e) => setDashed(e.target.checked)}
              />
              畫成虛線(收養、結拜、前任等)
            </label>
            <button
              type="submit"
              className="min-h-11 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground transition hover:bg-primary-hover"
            >
              加入
            </button>
          </form>
          {selectedWorldPerson && worldSlug && (
            <a
              href={`/worlds/${worldSlug}/nodes/${selectedWorldPerson.slug}`}
              target="_blank"
              className="mt-2 inline-block text-sm text-muted-foreground underline underline-offset-2"
            >
              開啟{selectedWorldPerson.name}的角色頁
            </a>
          )}
        </section>

        <section>
          <h2 className="text-lg font-semibold">自己加的人物</h2>
          <form onSubmit={addCustomPerson} className="mt-3 flex gap-2">
            <input
              aria-label="人物名字"
              placeholder="例如:早逝的祖母"
              value={newName}
              maxLength={MAX_NAME_LENGTH}
              onChange={(e) => setNewName(e.target.value)}
              className={FIELD}
            />
            <button type="submit" className={`${SMALL_BUTTON} min-h-11 shrink-0 px-3 text-sm`}>
              新增
            </button>
          </form>
          {draft.custom.length > 0 && (
            <ul className="mt-2 flex flex-col divide-y divide-border">
              {draft.custom.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0 break-words">{p.name}</span>
                  <button
                    type="button"
                    onClick={() => removeCustomPerson(p.id)}
                    aria-label={`移除${p.name}`}
                    className={`${SMALL_BUTTON} shrink-0`}
                  >
                    移除
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2 className="text-lg font-semibold">樹上的關係({draft.relations.length})</h2>
          <ul className="mt-2 flex max-h-96 flex-col divide-y divide-border overflow-y-auto">
            {draft.relations.map((r, i) => {
              const partner = impliedPartner(draft.relations, r);
              const text =
                r.type === "parent"
                  ? `${nameOf(r.a)} 是 ${nameOf(r.b)} 的父母`
                  : `${nameOf(r.a)} 和 ${nameOf(r.b)} 是${ROLE_LABELS[r.type]}`;
              return (
                <li key={`${r.type}-${r.a}-${r.b}`} className="flex flex-col gap-1 py-2 text-sm">
                  <span className="break-words">{text}</span>
                  <span className="flex flex-wrap gap-1">
                    {r.type === "parent" && (
                      <button
                        type="button"
                        onClick={() => swap(i)}
                        aria-label={`對調:${text}`}
                        className={SMALL_BUTTON}
                      >
                        對調
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        update({ relations: draft.relations.with(i, { ...r, dashed: !r.dashed }) })
                      }
                      aria-label={`${r.dashed ? "改成實線" : "改成虛線"}:${text}`}
                      className={SMALL_BUTTON}
                    >
                      {r.dashed ? "改成實線" : "改成虛線"}
                    </button>
                    {partner && (
                      <button
                        type="button"
                        onClick={() =>
                          update({ relations: draft.relations.with(i, { ...r, solo: !r.solo }) })
                        }
                        aria-label={`${r.solo ? `從${nameOf(r.a)}和${nameOf(partner)}中間往下連` : `只從${nameOf(r.a)}往下連`}:${text}`}
                        className={SMALL_BUTTON}
                      >
                        {r.solo ? "改從兩人中間連" : `只連${nameOf(r.a)}`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => update({ relations: draft.relations.toSpliced(i, 1) })}
                      aria-label={`移除:${text}`}
                      className={SMALL_BUTTON}
                    >
                      移除
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            {detected.relations.length > 0 && (
              <button type="button" onClick={reimport} className={SMALL_BUTTON}>
                從世界觀重新帶入
              </button>
            )}
            {(draft.relations.length > 0 || draft.custom.length > 0) && (
              <button type="button" onClick={clear} className={SMALL_BUTTON}>
                清空
              </button>
            )}
          </div>
        </section>

        {detected.unplaced.length > 0 && (
          <section>
            <h2 className="text-lg font-semibold">要自己補的關係</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              這些關係線看起來是親屬,但缺了中間的人,或跟其他關係矛盾,沒有自動放進樹裡。
            </p>
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {detected.unplaced.map((r, i) => (
                <li key={i} className="break-words">
                  {r.label
                    ? `${nameOf(r.bId)} 是 ${nameOf(r.aId)} 的「${r.label}」`
                    : `${nameOf(r.aId)} 是 ${nameOf(r.bId)} 的「${r.labelReverse}」`}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
