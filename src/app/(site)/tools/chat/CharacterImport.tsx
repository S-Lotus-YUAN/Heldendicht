"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { getChatCharacters, type ChatCharacter } from "@/lib/actions/chatCharacters";
import { cropAvatar, toAvatarSourceDataUrl } from "@/lib/chatMaker/image";
import type { SpeakerInput } from "@/lib/chatMaker/types";
import { parseImageCrop } from "@/lib/imageCrop";
import { BUTTON, INPUT } from "./ui";

type Loaded = { worldId: string; characters: ChatCharacter[]; blocked: number };

/** 從自己參與的世界觀帶入角色的名字與頭貼。 */
export function CharacterImport({
  worlds,
  full,
  onAdd,
}: {
  /** null 代表沒登入。 */
  worlds: { id: string; name: string }[] | null;
  full: boolean;
  onAdd: (character: SpeakerInput) => void;
}) {
  const [worldId, setWorldId] = useState("");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (worlds === null) {
    return (
      <p className="mt-3 text-sm text-muted-foreground">
        <Link href="/login?next=/tools/chat" className="underline underline-offset-2">
          登入
        </Link>
        後可以直接帶入你世界觀裡的角色。
      </p>
    );
  }
  if (worlds.length === 0) return null;

  function choose(id: string) {
    setWorldId(id);
    setLoaded(null);
    setError(null);
    if (!id) return;
    startTransition(async () => {
      try {
        const result = await getChatCharacters(id);
        if (result.ok) setLoaded({ worldId: id, ...result });
        else setError(result.message);
      } catch {
        setError("讀取角色失敗,請稍後再試。");
      }
    });
  }

  async function add(character: ChatCharacter) {
    setAddingId(character.id);
    setError(null);
    let picture: Omit<SpeakerInput, "name"> = {};
    if (character.avatarUrl) {
      try {
        const response = await fetch(character.avatarUrl);
        if (!response.ok) throw new Error(String(response.status));
        const avatarSource = await toAvatarSourceDataUrl(await response.blob());
        const avatarCrop = parseImageCrop(character.avatarUrl);
        picture = { avatarSource, avatarCrop, avatar: await cropAvatar(avatarSource, avatarCrop) };
      } catch {
        setError(`「${character.name}」的頭貼讀不到,只帶入名字。重新選一次世界觀可以再試。`);
      }
    }
    onAdd({ name: character.name, ...picture });
    setAddingId(null);
  }

  const current = loaded?.worldId === worldId ? loaded : null;
  return (
    <div className="mt-3">
      <label className="flex flex-wrap items-center gap-2 text-sm">
        從世界觀帶入
        <select
          value={worldId}
          onChange={(e) => choose(e.target.value)}
          className={`${INPUT} min-w-0 flex-1`}
        >
          <option value="">選擇世界觀</option>
          {worlds.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      </label>
      {pending && <p className="mt-2 text-sm text-muted-foreground">讀取角色中…</p>}
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
      {current && (
        <>
          {current.characters.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">這個世界觀沒有可以帶入的角色。</p>
          ) : (
            <ul className="mt-2 flex max-h-48 flex-wrap gap-2 overflow-y-auto">
              {current.characters.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    disabled={full || addingId !== null}
                    onClick={() => add(c)}
                    className={BUTTON}
                  >
                    + {c.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {current.blocked > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              另有 {current.blocked} 個角色未開放他人使用,沒有列出。
            </p>
          )}
        </>
      )}
    </div>
  );
}
