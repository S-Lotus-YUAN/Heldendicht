"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/dal";
import { fromTaipeiDatetimeLocalValue } from "@/lib/taipeiTime";
import { worldTypeToFlags } from "@/lib/worldType";

export type WorldFormState =
  | { error: string }
  | { fieldErrors: Record<string, string[]> }
  | undefined;

const SlugSchema = z
  .string()
  .min(1, { error: "請輸入 slug" })
  .regex(/^[a-z0-9-]+$/, { error: "slug 只能用小寫英文、數字與連字號" });

const CreateWorldSchema = z.object({
  slug: SlugSchema,
  name: z.string().min(1, { error: "請輸入世界觀名稱" }),
  tagline: z.string(),
  description: z.string(),
  defaultPcQuota: z.coerce.number().int().min(0, { error: "配額不能是負數" }),
  isPublic: z.boolean(),
  // 企劃/Paro/個人創作,底層是 is_solo + pc_auto_approve + npc_auto_approve
  // 三個欄位的組合,見 worldType.ts 的 worldTypeToFlags()。
  worldType: z.enum(["project", "paro", "personal"]),
});

/**
 * 建立世界觀。任何登入的使用者都可以建立(worlds_insert_authenticated policy),
 * 建立後 DB trigger(handle_new_world)會自動把建立者寫進 world_memberships 當 admin,
 * 這裡不用手動再 insert 一次成員資格。
 */
export async function createWorld(
  _prevState: WorldFormState,
  formData: FormData,
): Promise<WorldFormState> {
  const user = await requireUser();

  const parsed = CreateWorldSchema.safeParse({
    slug: formData.get("slug"),
    name: formData.get("name"),
    tagline: formData.get("tagline") ?? "",
    description: formData.get("description") ?? "",
    defaultPcQuota: formData.get("defaultPcQuota") || 3,
    isPublic: formData.get("isPublic") === "on",
    worldType: formData.get("worldType"),
  });
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("worlds")
    .insert({
      slug: parsed.data.slug,
      name: parsed.data.name,
      tagline: parsed.data.tagline || null,
      description: parsed.data.description || null,
      default_pc_quota: parsed.data.defaultPcQuota,
      is_public: parsed.data.isPublic,
      ...worldTypeToFlags(parsed.data.worldType),
      owner_id: user.id,
    })
    .select("slug")
    .single();

  if (error) {
    return {
      error:
        error.code === "23505" ? "這個 slug 已經被使用了" : "建立失敗,請稍後再試",
    };
  }

  // ?new=1 讓世界觀首頁知道要顯示「接下來可以做什麼」的新手指引——只在
  // 剛建立完成的這次導向帶上,之後從別的連結點進來都不會有這個參數。
  redirect(`/dashboard/worlds/${data.slug}?new=1`);
}

const WorldSocialUrlSchema = z.union([
  z.url({ protocol: /^https?$/, error: "請輸入有效的網址(需包含 http:// 或 https://)" }),
  z.literal(""),
]);

const WorldInstagramSchema = z.union([
  z.url({ protocol: /^https?$/, error: "請輸入有效的網址(需包含 http:// 或 https://)" }),
  z.string().trim().regex(/^@?[a-zA-Z0-9._]{1,30}$/, {
    error: "Instagram 請填寫 @帳號 或完整的 https:// 網址",
  }),
  z.literal(""),
]);

const UpdateWorldSchema = CreateWorldSchema.omit({ slug: true }).extend({
  worldId: z.uuid(),
  worldSlug: z.string(),
  // 只有「企劃」才會顯示這個開關;其他類型送出時是 undefined,維持原值不動。
  unofficialAutoPublish: z.enum(["on", "off"]).optional(),
  memberItemsOpen: z.enum(["on", "off"]).optional(),
  // datetime-local 的值,空字串代表沒有期限;表單沒顯示這個欄位時是 undefined。
  endsAt: z
    .union([
      z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, { error: "期限的日期時間格式不對" }),
      z.literal(""),
    ])
    .optional(),
  socialDiscord: WorldSocialUrlSchema,
  socialInstagram: WorldInstagramSchema,
  socialFacebook: WorldSocialUrlSchema,
  socialWebsite: WorldSocialUrlSchema,
});

/**
 * 更新世界觀設定。只在 UI 上檢查過「目前使用者是 admin」才會顯示這個表單,
 * 但真正擋住非 admin 亂改的是 worlds_update_admin 這條 RLS policy——
 * 就算有人繞過前端直接打 API,RLS 一樣會擋下來(update 影響 0 rows)。
 */
export async function updateWorldSettings(
  _prevState: WorldFormState,
  formData: FormData,
): Promise<WorldFormState> {
  await requireUser();

  const parsed = UpdateWorldSchema.safeParse({
    worldId: formData.get("worldId"),
    worldSlug: formData.get("worldSlug"),
    name: formData.get("name"),
    tagline: formData.get("tagline") ?? "",
    description: formData.get("description") ?? "",
    defaultPcQuota: formData.get("defaultPcQuota") || 0,
    isPublic: formData.get("isPublic") === "on",
    worldType: formData.get("worldType"),
    memberItemsOpen: formData.has("memberItemsOpenShown")
      ? formData.get("memberItemsOpen") === "on"
        ? "on"
        : "off"
      : undefined,
    unofficialAutoPublish: formData.has("unofficialAutoPublishShown")
      ? formData.get("unofficialAutoPublish") === "on"
        ? "on"
        : "off"
      : undefined,
    // 個人創作沒有期限,切換過去時欄位不會送出,一併清空。
    endsAt: formData.has("endsAtShown") ? (formData.get("endsAt") ?? "") : undefined,
    socialDiscord: formData.get("socialDiscord") ?? "",
    socialInstagram: formData.get("socialInstagram") ?? "",
    socialFacebook: formData.get("socialFacebook") ?? "",
    socialWebsite: formData.get("socialWebsite") ?? "",
  });
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const socialLinks: Record<string, string> = {};
  if (parsed.data.socialDiscord) socialLinks.discord = parsed.data.socialDiscord;
  if (parsed.data.socialInstagram) socialLinks.instagram = parsed.data.socialInstagram;
  if (parsed.data.socialFacebook) socialLinks.facebook = parsed.data.socialFacebook;
  if (parsed.data.socialWebsite) socialLinks.website = parsed.data.socialWebsite;

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("worlds")
    .update(
      {
        name: parsed.data.name,
        tagline: parsed.data.tagline || null,
        description: parsed.data.description || null,
        default_pc_quota: parsed.data.defaultPcQuota,
        is_public: parsed.data.isPublic,
        social_links: socialLinks,
        ...(parsed.data.memberItemsOpen && {
          member_items_open: parsed.data.memberItemsOpen === "on",
        }),
        ...(parsed.data.unofficialAutoPublish && {
          unofficial_auto_publish: parsed.data.unofficialAutoPublish === "on",
        }),
        ...(parsed.data.endsAt !== undefined && {
          ends_at: parsed.data.endsAt ? fromTaipeiDatetimeLocalValue(parsed.data.endsAt) : null,
        }),
        ...worldTypeToFlags(parsed.data.worldType),
      },
      { count: "exact" },
    )
    .eq("id", parsed.data.worldId);

  if (error) {
    return {
      error: error.message.includes("沒辦法切換成個人寫作模式")
        ? error.message
        : "更新失敗,請稍後再試",
    };
  }
  if (count === 0) {
    return { error: "你沒有權限修改這個世界觀的設定" };
  }

  revalidatePath(`/worlds/${parsed.data.worldSlug}`);
  revalidatePath(`/dashboard/worlds/${parsed.data.worldSlug}`);
  revalidatePath(`/dashboard/worlds/${parsed.data.worldSlug}/settings`);
  return undefined;
}

const RequestWorldDeletionSchema = z.object({
  worldId: z.uuid(),
  worldSlug: SlugSchema,
  worldName: z.string().min(1),
  reason: z.string().min(1, { error: "請說明申請刪除的原因" }),
});

/**
 * 申請刪除世界觀。連 admin 都不能直接刪,只能提出申請,交給站務
 * (site_admin)審核——由 world_deletion_requests_insert policy 把關
 * (僅該世界觀的 admin 能發起)。
 */
export async function requestWorldDeletion(
  _prevState: WorldFormState,
  formData: FormData,
): Promise<WorldFormState> {
  const user = await requireUser();

  const parsed = RequestWorldDeletionSchema.safeParse({
    worldId: formData.get("worldId"),
    worldSlug: formData.get("worldSlug"),
    worldName: formData.get("worldName"),
    reason: formData.get("reason") ?? "",
  });
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("world_deletion_requests").insert({
    world_id: parsed.data.worldId,
    world_slug: parsed.data.worldSlug,
    world_name: parsed.data.worldName,
    requested_by: user.id,
    reason: parsed.data.reason,
  });

  if (error) {
    return { error: "申請失敗,只有這個世界觀的主辦(admin)可以提出申請" };
  }

  revalidatePath(`/dashboard/worlds/${parsed.data.worldSlug}/settings`);
  return undefined;
}

/**
 * 核准/駁回世界觀刪除申請。只有站務(site_admin)能呼叫——由
 * resolve_world_deletion_request() RPC 把關,核准的話會在同一個交易裡
 * 直接刪除該世界觀。
 */
export async function resolveWorldDeletionRequest(
  requestId: string,
  approve: boolean,
): Promise<void> {
  await requireUser();
  const supabase = await createClient();

  const { error } = await supabase.rpc("resolve_world_deletion_request", {
    p_request_id: requestId,
    p_approve: approve,
  });

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/dashboard/admin/world-deletion-requests");
}
