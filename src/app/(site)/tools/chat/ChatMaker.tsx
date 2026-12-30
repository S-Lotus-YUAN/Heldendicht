"use client";

import { useEffect, useState } from "react";
import { cropAvatar, toAvatarSourceDataUrl, toBackgroundDataUrl, toMessageImageDataUrl } from "@/lib/chatMaker/image";
import { CHAT_SKINS } from "@/lib/chatMaker/render";
import { parseScript } from "@/lib/chatMaker/script";
import {
  CHAT_STORAGE_KEY,
  MAX_ITEMS,
  MAX_SPEAKERS,
  MAX_TEXT_LENGTH,
  createEmptyDoc,
  createSampleDoc,
  createSpeaker,
  newId,
  parseChatDoc,
  type ChatDoc,
  type ChatItem,
  type ChatSkin,
  type ChatSpeaker,
  type SpeakerInput,
} from "@/lib/chatMaker/types";
import { BackgroundField } from "./BackgroundField";
import { ImageCropDialog } from "@/components/ImageCropEditor";
import { CROP_FRAMES } from "@/lib/imageCrop";
import { CharacterImport } from "./CharacterImport";
import { Composer, ScriptImport } from "./Composer";
import { MessagesPanel } from "./MessagesPanel";
import { PreviewPanel } from "./PreviewPanel";
import { SpeakersPanel } from "./SpeakersPanel";
import { BUTTON, INPUT } from "./ui";

function loadDoc(): ChatDoc {
  try {
    return parseChatDoc(localStorage.getItem(CHAT_STORAGE_KEY)) ?? createSampleDoc();
  } catch {
    return createSampleDoc();
  }
}

const TOGGLES = [
  ["showNames", "顯示名字"],
  ["showRead", "顯示已讀"],
  ["showInputBar", "顯示輸入列"],
  ["tintBubbles", "泡泡用角色代表色"],
] as const;

const SECTION = "rounded-lg border border-border bg-surface p-4";

export function ChatMaker({ worlds }: { worlds: { id: string; name: string }[] | null }) {
  const [doc, setDoc] = useState<ChatDoc>(loadDoc);
  const [tab, setTab] = useState<"edit" | "preview">("preview");
  const [saveFailed, setSaveFailed] = useState(false);
  const [croppingId, setCroppingId] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(doc));
        setSaveFailed(false);
      } catch {
        setSaveFailed(true);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [doc]);

  const patch = (p: Partial<ChatDoc>) => setDoc((d) => ({ ...d, ...p }));
  const patchSpeaker = (id: string, p: Partial<ChatSpeaker>) =>
    setDoc((d) => ({ ...d, speakers: d.speakers.map((s) => (s.id === id ? { ...s, ...p } : s)) }));
  const updateItem = (id: string, update: (item: ChatItem) => ChatItem) =>
    setDoc((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? update(i) : i)) }));
  const addSpeaker = (input: SpeakerInput) =>
    setDoc((d) =>
      d.speakers.length >= MAX_SPEAKERS
        ? d
        : { ...d, speakers: [...d.speakers, createSpeaker(d.speakers, input)] },
    );

  function removeSpeaker(speaker: ChatSpeaker) {
    const count = doc.items.filter((i) => i.kind === "message" && i.speakerId === speaker.id).length;
    if (count > 0 && !window.confirm(`「${speaker.name || "未命名角色"}」說的 ${count} 則訊息會一起刪掉,確定嗎?`)) {
      return;
    }
    setDoc((d) => ({
      ...d,
      speakers: d.speakers.filter((s) => s.id !== speaker.id),
      items: d.items.filter((i) => i.kind === "note" || i.speakerId !== speaker.id),
    }));
  }

  function moveItem(index: number, offset: -1 | 1) {
    setDoc((d) => {
      const items = [...d.items];
      const [moved] = items.splice(index, 1);
      items.splice(index + offset, 0, moved);
      return { ...d, items };
    });
  }

  function send(speakerId: string | null, text: string) {
    const item: ChatItem =
      speakerId === null
        ? { id: newId(), kind: "note", text }
        : { id: newId(), kind: "message", speakerId, text, time: "", image: null };
    setDoc((d) => ({ ...d, items: [...d.items, item].slice(0, MAX_ITEMS) }));
  }

  function importScript(source: string) {
    const speakers = [...doc.speakers];
    const added: ChatItem[] = [];
    for (const line of parseScript(source)) {
      const text = line.text.slice(0, MAX_TEXT_LENGTH);
      if (line.kind === "note") {
        added.push({ id: newId(), kind: "note", text });
        continue;
      }
      let speaker = speakers.find((s) => s.name.trim() === line.name);
      if (!speaker) {
        if (speakers.length >= MAX_SPEAKERS) continue;
        speaker = createSpeaker(speakers, { name: line.name });
        speakers.push(speaker);
      }
      added.push({ id: newId(), kind: "message", speakerId: speaker.id, text, time: "", image: null });
    }
    setDoc((d) => ({ ...d, speakers, items: [...d.items, ...added].slice(0, MAX_ITEMS) }));
  }

  async function pickImage(
    file: File,
    convert: (f: File) => Promise<string>,
    apply: (url: string) => void | Promise<void>,
  ) {
    setImageError(null);
    try {
      await apply(await convert(file));
    } catch (e) {
      // decode() 失敗丟的是 DOMException,訊息是英文的,換成看得懂的。
      setImageError(e instanceof Error && !(e instanceof DOMException) ? e.message : "這張圖片打不開,請換一張。");
    }
  }

  const cropping = doc.speakers.find((s) => s.id === croppingId);
  const croppingSource = cropping?.avatarSource ?? cropping?.avatar;

  const speakersFull = doc.speakers.length >= MAX_SPEAKERS;

  return (
    <div className="mt-6">
      <div role="group" aria-label="切換編輯與預覽" className="sticky top-0 z-10 -mx-4 mb-4 flex gap-2 bg-background px-4 py-2 sm:-mx-6 sm:px-6 lg:hidden">
        {(["preview", "edit"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
            className={
              "flex-1 rounded-lg px-3 py-2 text-sm " +
              (tab === t ? "bg-primary text-primary-foreground" : "border border-border bg-surface")
            }
          >
            {t === "edit" ? "角色與設定" : "聊天畫面"}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className={`flex min-w-0 flex-col gap-4 ${tab === "edit" ? "" : "hidden lg:flex"}`}>
          {saveFailed && (
            <p role="alert" className="rounded-lg bg-badge-pending-bg p-3 text-sm text-badge-pending-fg">
              圖片太多,瀏覽器存不下了。現在還能下載,但重新整理後最近的修改會不見。拿掉幾張圖就能恢復自動儲存。
            </p>
          )}
          {imageError && (
            <p role="alert" className="rounded-lg bg-badge-danger-bg p-3 text-sm text-badge-danger-fg">
              {imageError}
            </p>
          )}

          <section className={SECTION}>
            <h2 className="text-lg font-semibold">角色</h2>
            <SpeakersPanel
              speakers={doc.speakers}
              full={speakersFull}
              onAdd={() => addSpeaker({ name: "" })}
              onChange={patchSpeaker}
              onRemove={removeSpeaker}
              onPickAvatar={(id, file) =>
                pickImage(file, toAvatarSourceDataUrl, async (avatarSource) => {
                  patchSpeaker(id, { avatarSource, avatarCrop: null, avatar: await cropAvatar(avatarSource) });
                  // 上傳完直接打開裁切,不想調的按取消就維持置中。
                  setCroppingId(id);
                })
              }
              onCropAvatar={setCroppingId}
            />
            <CharacterImport worlds={worlds} full={speakersFull} onAdd={addSpeaker} />
          </section>

          <section className={SECTION}>
            <h2 className="text-lg font-semibold">外觀</h2>
            <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              畫面標題
              <input
                type="text"
                value={doc.title}
                maxLength={60}
                placeholder="不填就用對方的名字"
                onChange={(e) => patch({ title: e.target.value })}
                className={`${INPUT} min-w-0 flex-1`}
              />
            </label>
            <div role="group" aria-label="樣式" className="mt-3 flex flex-wrap gap-2">
              {(Object.keys(CHAT_SKINS) as ChatSkin[]).map((id) => {
                const skin = CHAT_SKINS[id];
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={doc.skin === id}
                    onClick={() => patch({ skin: id })}
                    className={
                      "flex items-center gap-2 rounded-lg border-2 px-3 py-1.5 text-sm " +
                      (doc.skin === id ? "border-primary" : "border-border")
                    }
                  >
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 rounded-full border border-border"
                      style={{ background: `linear-gradient(135deg, ${skin.background} 50%, ${skin.mine} 50%)` }}
                    />
                    {skin.label}
                  </button>
                );
              })}
            </div>
            <BackgroundField
              doc={doc}
              skinColor={CHAT_SKINS[doc.skin].background}
              onChange={patch}
              onPickImage={(file) =>
                pickImage(file, toBackgroundDataUrl, (bgImage) => patch({ bgImage, bgColor: null }))
              }
            />
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
              {TOGGLES.map(([key, label]) => (
                <label key={key} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={doc[key]}
                    onChange={(e) => patch({ [key]: e.target.checked })}
                  />
                  {label}
                </label>
              ))}
            </div>
          </section>

          <section className={SECTION}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">修改訊息</h2>
              <button
                type="button"
                className={BUTTON}
                onClick={() => {
                  if (window.confirm("角色和訊息都會清空,確定嗎?")) setDoc(createEmptyDoc());
                }}
              >
                全部清空
              </button>
            </div>
            <MessagesPanel
              items={doc.items}
              speakers={doc.speakers}
              onChange={updateItem}
              onMove={moveItem}
              onRemove={(id) => setDoc((d) => ({ ...d, items: d.items.filter((i) => i.id !== id) }))}
              onPickImage={(id, file) =>
                pickImage(file, toMessageImageDataUrl, (image) =>
                  updateItem(id, (i) => (i.kind === "message" ? { ...i, image } : i)),
                )
              }
            />
            <ScriptImport full={doc.items.length >= MAX_ITEMS} onImportScript={importScript} />
          </section>
        </div>

        <div className={`min-w-0 lg:sticky lg:top-4 lg:block lg:self-start ${tab === "preview" ? "" : "hidden"}`}>
          <PreviewPanel
            doc={doc}
            composer={
              <Composer speakers={doc.speakers} full={doc.items.length >= MAX_ITEMS} onSend={send} />
            }
          />
        </div>
      </div>

      {cropping && croppingSource && (
        <ImageCropDialog
          src={croppingSource}
          label="頭貼"
          frames={CROP_FRAMES.avatar}
          initialCrop={cropping.avatarCrop}
          onSave={async (crop) => {
            try {
              const avatar = await cropAvatar(croppingSource, crop);
              patchSpeaker(cropping.id, { avatarSource: croppingSource, avatarCrop: crop, avatar });
            } catch {
              return { error: "裁切失敗,請換一張圖片。" };
            }
          }}
          onClose={() => setCroppingId(null)}
        />
      )}
    </div>
  );
}
