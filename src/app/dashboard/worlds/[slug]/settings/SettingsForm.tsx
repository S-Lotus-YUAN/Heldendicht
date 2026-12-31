"use client";

import { useActionState, useState } from "react";
import { updateWorldSettings } from "@/lib/actions/worlds";
import {
  deriveWorldType,
  getWorldTypeChangeWarning,
  WORLD_TYPE_LABEL,
  WORLD_TYPE_DESCRIPTION,
  type WorldType,
} from "@/lib/worldType";

import {
  WORLD_SOCIAL_PLATFORMS,
  type WorldSocialLinks,
  type WorldSocialPlatformKey,
} from "@/lib/socialLinks";

import { toTaipeiDatetimeLocalValue } from "@/lib/taipeiTime";

const WORLD_TYPES: WorldType[] = ["project", "paro", "personal"];

const WORLD_SOCIAL_FIELD_NAME: Record<WorldSocialPlatformKey, string> = {
  discord: "socialDiscord",
  instagram: "socialInstagram",
  facebook: "socialFacebook",
  website: "socialWebsite",
};

export function SettingsForm({
  world,
  socialLinks,
  unofficialAutoPublish,
  endsAt,
}: {
  world: {
    id: string;
    slug: string;
    name: string;
    tagline: string | null;
    description: string | null;
    default_pc_quota: number;
    is_public: boolean;
    pc_auto_approve: boolean;
    npc_auto_approve: boolean;
    is_solo: boolean;
    member_items_open: boolean;
  };
  socialLinks: WorldSocialLinks;
  unofficialAutoPublish: boolean | null;
  /** undefined 代表資料庫還沒有這個欄位,不顯示。 */
  endsAt: string | null | undefined;
}) {
  const [state, formAction, pending] = useActionState(
    updateWorldSettings,
    undefined,
  );
  const originalType = deriveWorldType(world);
  const [worldType, setWorldType] = useState<WorldType>(originalType);
  const typeChangeWarning = getWorldTypeChangeWarning(originalType, worldType);

  return (
    <form action={formAction} className="mt-6 flex max-w-xl flex-col gap-4">
      <input type="hidden" name="worldId" value={world.id} />
      <input type="hidden" name="worldSlug" value={world.slug} />

      <div className="flex flex-col gap-1">
        <label htmlFor="name" className="text-sm font-medium">
          世界觀名稱
        </label>
        <input
          id="name"
          name="name"
          defaultValue={world.name}
          required
          className="rounded-lg border border-border bg-surface px-3 py-2"
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="tagline" className="text-sm font-medium">
          一句話簡介
        </label>
        <input
          id="tagline"
          name="tagline"
          defaultValue={world.tagline ?? ""}
          className="rounded-lg border border-border bg-surface px-3 py-2"
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="description" className="text-sm font-medium">
          導讀
        </label>
        <textarea
          id="description"
          name="description"
          rows={6}
          defaultValue={world.description ?? ""}
          className="rounded-lg border border-border bg-surface px-3 py-2"
        />
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">外部社群連結(選填,會顯示在世界觀主頁)</span>
        {WORLD_SOCIAL_PLATFORMS.map((platform) => (
          <div key={platform.key} className="flex flex-col gap-1">
            <label
              htmlFor={WORLD_SOCIAL_FIELD_NAME[platform.key]}
              className="text-xs text-muted-foreground"
            >
              {platform.label}
            </label>
            <input
              id={WORLD_SOCIAL_FIELD_NAME[platform.key]}
              name={WORLD_SOCIAL_FIELD_NAME[platform.key]}
              type={platform.key === "instagram" ? "text" : "url"}
              placeholder={platform.placeholder}
              defaultValue={socialLinks[platform.key] ?? ""}
              className="rounded-lg border border-border bg-surface px-3 py-2 text-sm"
            />
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="defaultPcQuota" className="text-sm font-medium">
          每人 PC 角色配額預設值
        </label>
        <input
          id="defaultPcQuota"
          name="defaultPcQuota"
          type="number"
          min={0}
          defaultValue={world.default_pc_quota}
          className="w-32 rounded-lg border border-border bg-surface px-3 py-2"
        />
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="isPublic"
          defaultChecked={world.is_public}
        />
        公開(訪客不登入也能看到企劃介紹)
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">世界觀類型</legend>
        {WORLD_TYPES.map((type) => (
          <label key={type} className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name="worldType"
              value={type}
              checked={worldType === type}
              onChange={() => setWorldType(type)}
              className="mt-1"
            />
            <span>
              {WORLD_TYPE_LABEL[type]}
              <span className="block text-xs text-muted-foreground">
                {WORLD_TYPE_DESCRIPTION[type]}
                {type === "personal" &&
                  "要切換成這個模式,世界觀裡不能有除了自己以外的其他成員。"}
              </span>
            </span>
          </label>
        ))}
      </fieldset>

      {typeChangeWarning && (
        <div className="rounded-lg border border-badge-pending-fg/30 bg-badge-pending-bg p-3 text-sm">
          <p className="text-badge-pending-fg">⚠️ {typeChangeWarning}</p>
        </div>
      )}

      {endsAt !== undefined && <input type="hidden" name="endsAtShown" value="1" />}
      {endsAt !== undefined && worldType !== "personal" && (
        <div className="flex flex-col gap-1">
          <label htmlFor="endsAt" className="text-sm font-medium">
            企劃期限(選填,台灣時間)
          </label>
          <input
            id="endsAt"
            name="endsAt"
            type="datetime-local"
            defaultValue={endsAt ? toTaipeiDatetimeLocalValue(endsAt) : ""}
            className="w-fit max-w-full rounded-lg border border-border bg-surface px-3 py-2"
          />
          <p className="text-xs text-muted-foreground">
            留空代表沒有期限。期限會顯示在世界觀首頁;到期後,一般成員不能再新增或修改內容,只能瀏覽。主辦/編輯不受影響,把期限改晚或清空就會重新開放。活動報名另外看各活動自己的報名截止時間。
          </p>
        </div>
      )}

      {worldType === "project" && (
        <label className="flex items-start gap-2 text-sm">
          <input type="hidden" name="memberItemsOpenShown" value="1" />
          <input
            type="checkbox"
            name="memberItemsOpen"
            defaultChecked={world.member_items_open}
            className="mt-1"
          />
          <span>
            開放一般成員新增物產
            <span className="block text-xs text-muted-foreground">
              預設關閉,只有主辦/編輯能新增物產。開啟後,成員新增的物產要先經過審核(除非開了下面的免審)。
            </span>
          </span>
        </label>
      )}

      {worldType !== "personal" && unofficialAutoPublish !== null && (
        <label className="flex items-start gap-2 text-sm">
          <input type="hidden" name="unofficialAutoPublishShown" value="1" />
          <input
            type="checkbox"
            name="unofficialAutoPublish"
            defaultChecked={unofficialAutoPublish}
            className="mt-1"
          />
          <span>
            非官方條目免審直接公開
            <span className="block text-xs text-muted-foreground">
              {worldType === "paro"
                ? "預設關閉。開啟後,成員除了 PC/NPC,也能新增地點、物產等非官方條目並直接公開,且只能編輯自己建立的。"
                : "預設關閉。開啟後,成員新增的非官方條目(角色除外)不用審核。"}
              主辦/編輯仍可駁回,或要求修改、刪除。已經在待審的條目不受影響。
            </span>
          </span>
        </label>
      )}

      {state && "error" in state && (
        <p className="text-sm text-danger">{state.error}</p>
      )}
      {state && "fieldErrors" in state && (
        <p className="text-sm text-danger">
          {Object.values(state.fieldErrors).flat()[0]}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="mt-2 w-fit rounded-lg bg-primary px-4 py-2 text-primary-foreground transition hover:bg-primary-hover disabled:opacity-50"
      >
        {pending ? "儲存中…" : "儲存設定"}
      </button>
    </form>
  );
}
