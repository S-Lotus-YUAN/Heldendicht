export type SceneLineKind = "narration" | "npc" | "say" | "act" | "think";

export const SCENE_LINE_MAX = 2000;

export type SceneLine = {
  id: string;
  actId: string;
  actTitle: string;
  kind: SceneLineKind;
  characterId: string | null;
  speakerName: string;
  content: string;
  mine: boolean;
};

export type SceneStage = {
  /** 左右兩個立繪位置。 */
  slots: [string | null, string | null];
  /** 正在說話的角色;旁白時沒有人亮起。 */
  activeId: string | null;
};

/**
 * 播到第 index 句時台上有誰。只看同一幕裡到這一句為止的內容:角色第一次開口
 * 佔一個空位,兩邊都有人時換掉比較久沒開口的那一位,位置不會左右跳。
 */
export function stageAt(
  lines: Pick<SceneLine, "actId" | "characterId" | "kind">[],
  index: number,
): SceneStage {
  const current = lines[index];
  const slots: [string | null, string | null] = [null, null];
  if (!current) return { slots, activeId: null };
  const lastSpoke: [number, number] = [-1, -1];
  for (let i = 0; i <= index; i++) {
    const line = lines[i];
    if (line.actId !== current.actId || !line.characterId) continue;
    let slot = slots.indexOf(line.characterId);
    if (slot === -1) slot = slots[0] === null ? 0 : slots[1] === null ? 1 : lastSpoke[0] <= lastSpoke[1] ? 0 : 1;
    slots[slot] = line.characterId;
    lastSpoke[slot] = i;
  }
  return { slots, activeId: current.kind === "narration" ? null : current.characterId };
}

/** 進畫面時停在哪一句:最新一幕的第一句。 */
export function startIndex(lines: Pick<SceneLine, "actId">[]): number {
  if (lines.length === 0) return 0;
  const lastAct = lines[lines.length - 1].actId;
  return lines.findIndex((l) => l.actId === lastAct);
}
