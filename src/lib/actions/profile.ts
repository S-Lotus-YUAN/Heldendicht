"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/dal";
import {
  PROFILE_MEDIA_BUCKET,
  PROFILE_MEDIA_MAX_BYTES,
  PROFILE_MEDIA_ALLOWED_TYPES,
} from "@/lib/profileMedia";
import { PROFILE_SECTIONS } from "@/lib/profileSections";
import { isOwnedStoragePath } from "@/lib/storagePath";
import { createSignedUploadTicket, removeStorageObjects } from "@/lib/storageUpload";
import {
  SOCIAL_PLATFORMS,
  SOCIAL_ICON_PATH_PREFIX,
  CUSTOM_SOCIAL_LINK_MAX,
  CUSTOM_SOCIAL_LABEL_MAX,
  socialFieldName,
  socialIconFieldName,
  parseCustomSocialLinks,
  parseSocialIcons,
  type CustomSocialLink,
} from "@/lib/socialLinks";

export type ProfileFormState =
  | { error: string }
  | { fieldErrors: Record<string, string[]> }
  | undefined;

const UsernameSchema = z
  .string()
  .regex(/^[a-z0-9_-]{3,20}$/, {
    error: "網址代號只能用小寫英文、數字、底線與連字號,長度 3~20",
  });

const SocialUrlSchema = z.union([
  z.url({ protocol: /^https?$/, error: "請輸入有效的網址(需包含 http:// 或 https://)" }),
  z.literal(""),
]);

const DiscordFieldSchema = z.union([
  z.url({ protocol: /^https?$/, error: "請輸入有效的網址(需包含 http:// 或 https://)" }),
  z.string().trim().regex(/^[^\s<>:/]{1,100}$/, {
    error: "Discord 請填寫使用者名稱 / ID(不含空白),或完整的 https:// 網址",
  }),
  z.literal(""),
]);

const UpdateProfileSchema = z.object({
  displayName: z.string().trim().max(50, { error: "暱稱最多 50 字" }),
  username: z.union([UsernameSchema, z.literal("")]),
  bio: z.string().trim().max(1000, { error: "自我介紹最多 1000 字" }),
});

function platformSchema(key: (typeof SOCIAL_PLATFORMS)[number]["key"]) {
  return key === "discord" ? DiscordFieldSchema : SocialUrlSchema;
}

const SOCIAL_ICON_MAX_BYTES = 1024 * 1024;

/** 讀表單裡的自訂連結列(customLabel / customUrl / customIcon 三個同長度的重複欄位)。 */
function readCustomLinks(
  formData: FormData,
  userId: string,
): { links: CustomSocialLink[] } | { error: string } {
  const labels = formData.getAll("customLabel").map((v) => (typeof v === "string" ? v.trim() : ""));
  const urls = formData.getAll("customUrl").map((v) => (typeof v === "string" ? v.trim() : ""));
  const icons = formData.getAll("customIcon").map((v) => (typeof v === "string" ? v.trim() : ""));

  const links: CustomSocialLink[] = [];
  for (let i = 0; i < labels.length; i++) {
    const label = labels[i] ?? "";
    const url = urls[i] ?? "";
    const icon = icons[i] ?? "";
    if (!label && !url) continue; // 整列空白就當作沒填
    if (!label) return { error: "自訂連結請填寫顯示名稱" };
    if (label.length > CUSTOM_SOCIAL_LABEL_MAX) {
      return { error: `自訂連結名稱最多 ${CUSTOM_SOCIAL_LABEL_MAX} 字` };
    }
    if (!SocialUrlSchema.safeParse(url).success || !url) {
      return { error: `「${label}」請輸入有效的網址(需包含 http:// 或 https://)` };
    }
    if (icon && !isOwnedStoragePath(icon, `${userId}/${SOCIAL_ICON_PATH_PREFIX}`)) {
      return { error: "無效的圖示路徑,請重新上傳" };
    }
    links.push(icon ? { label, url, icon } : { label, url });
  }
  if (links.length > CUSTOM_SOCIAL_LINK_MAX) {
    return { error: `自訂連結最多 ${CUSTOM_SOCIAL_LINK_MAX} 個` };
  }
  return { links };
}

/** 更新個人頁面的暱稱/網址代號/自我介紹/社群連結。 */
export async function updateProfileDetails(
  _prevState: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  const user = await requireUser();

  const parsed = UpdateProfileSchema.safeParse({
    displayName: formData.get("displayName") ?? "",
    username: formData.get("username") ?? "",
    bio: formData.get("bio") ?? "",
  });
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const socialLinks: Record<string, unknown> = {};
  const platformIcons: Record<string, string> = {};
  const socialErrors: Record<string, string[]> = {};
  for (const { key } of SOCIAL_PLATFORMS) {
    const result = platformSchema(key).safeParse(formData.get(socialFieldName(key)) ?? "");
    if (!result.success) {
      socialErrors[key] = result.error.issues.map((issue) => issue.message);
      continue;
    }
    if (!result.data) continue; // 沒填連結的平台,圖示也不留
    socialLinks[key] = result.data;
    const rawIcon = formData.get(socialIconFieldName(key));
    const icon = typeof rawIcon === "string" ? rawIcon.trim() : "";
    if (icon) {
      if (!isOwnedStoragePath(icon, `${user.id}/${SOCIAL_ICON_PATH_PREFIX}`)) {
        return { error: "無效的圖示路徑,請重新上傳" };
      }
      platformIcons[key] = icon;
    }
  }
  if (Object.keys(socialErrors).length > 0) {
    return { fieldErrors: socialErrors };
  }
  if (Object.keys(platformIcons).length > 0) socialLinks.icons = platformIcons;

  const custom = readCustomLinks(formData, user.id);
  if ("error" in custom) return { error: custom.error };
  if (custom.links.length > 0) socialLinks.custom = custom.links;

  const supabase = await createClient();
  const { data: before } = await supabase
    .from("profiles")
    .select("social_links")
    .eq("id", user.id)
    .maybeSingle();

  const { error } = await supabase
    .from("profiles")
    .update({
      display_name: parsed.data.displayName || null,
      username: parsed.data.username || null,
      bio: parsed.data.bio || null,
      social_links: socialLinks as Json,
    })
    .eq("id", user.id);

  if (error) {
    if (error.code === "23505") {
      return { error: "這個網址代號已經有人用了,換一個看看" };
    }
    return { error: "更新失敗,請稍後再試" };
  }

  // 被拿掉或換掉的自訂圖示順手從 Storage 清掉,只刪自己前綴底下的檔案。
  const keptIcons = new Set([
    ...custom.links.map((l) => l.icon),
    ...Object.values(platformIcons),
  ]);
  const staleIcons = [
    ...parseCustomSocialLinks(before?.social_links).map((l) => l.icon),
    ...Object.values(parseSocialIcons(before?.social_links)),
  ]
    .filter(
      (icon): icon is string =>
        !!icon &&
        !keptIcons.has(icon) &&
        isOwnedStoragePath(icon, `${user.id}/${SOCIAL_ICON_PATH_PREFIX}`),
    );
  await removeStorageObjects(PROFILE_MEDIA_BUCKET, staleIcons);

  revalidatePath("/dashboard/profile");
  revalidatePath("/dashboard/profile/security");
  revalidatePath("/dashboard/profile/worlds");
  revalidatePath("/dashboard/profile/personas");
  if (parsed.data.username) revalidatePath(`/u/${parsed.data.username}`);
  return undefined;
}

/**
 * 自訂社群連結的小圖示:跟頭貼同一套兩段式簽名上傳,但只簽票券、不寫回
 * 資料庫——圖示路徑會先放在表單的隱藏欄位,按「儲存」時才跟其他社群連結
 * 一起寫進 profiles.social_links。
 */
export async function createSocialIconUploadTicket(
  contentType: string,
  fileSize: number,
): Promise<UploadTicketResult> {
  const user = await requireUser();

  if (fileSize <= 0) {
    return { error: "請選擇一張圖片" };
  }
  if (fileSize > SOCIAL_ICON_MAX_BYTES) {
    return { error: "圖示不能超過 1MB" };
  }
  const ext = PROFILE_MEDIA_ALLOWED_TYPES[contentType];
  if (!ext) {
    return { error: "只接受 PNG / JPEG / WebP 圖片" };
  }

  const path = `${user.id}/${SOCIAL_ICON_PATH_PREFIX}${Date.now()}.${ext}`;
  return createSignedUploadTicket(PROFILE_MEDIA_BUCKET, path);
}

/**
 * 更新個人頁面「精選世界觀」——只是展示選項,不是新的權限系統,能不能
 * 精選成功完全交給 guard_profile_featured_world trigger(必須是自己以
 * admin 身分主辦的世界觀)在資料庫層把關,這裡不重複檢查一次。
 */
export async function updateFeaturedWorld(
  _prevState: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  const user = await requireUser();
  const raw = formData.get("featuredWorldId");
  const featuredWorldId = typeof raw === "string" && raw ? raw : null;

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ featured_world_id: featuredWorldId })
    .eq("id", user.id);

  if (error) {
    return {
      error: error.message.includes("只能精選自己以 admin 身分主辦的世界觀")
        ? error.message
        : "更新失敗,請稍後再試",
    };
  }

  revalidatePath("/dashboard/profile/worlds");
  const { data: profile } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", user.id)
    .maybeSingle();
  if (profile?.username) revalidatePath(`/u/${profile.username}`);
  return undefined;
}

/** 個人頁面上的內容改變後,讓前台重新讀取。 */
async function revalidatePublicProfile(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
) {
  const { data: profile } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", userId)
    .maybeSingle();
  if (profile?.username) revalidatePath(`/u/${profile.username}`, "layout");
}

/**
 * 逐個選擇要在個人頁面顯示哪些世界觀。非公開的預設不顯示,勾選的記在
 * profile_shown_worlds;公開的預設顯示,取消勾選的記在 profile_hidden_worlds。
 * 實際給誰看由 public_world_memberships 在資料庫把關;只能選自己參加的
 * 世界觀,由外鍵把關。
 */
export async function updateShownWorlds(
  _prevState: { error: string } | { success: true } | undefined,
  formData: FormData,
): Promise<{ error: string } | { success: true }> {
  const user = await requireUser();
  const IdsSchema = z.array(z.uuid());
  const parsed = z
    .object({ checked: IdsSchema, listedPublic: IdsSchema, listedPrivate: IdsSchema })
    .safeParse({
      checked: formData.getAll("worldId"),
      listedPublic: formData.getAll("listedPublic"),
      listedPrivate: formData.getAll("listedPrivate"),
    });
  if (!parsed.success) return { error: "更新失敗,請重新整理後再試" };
  const { checked, listedPublic, listedPrivate } = parsed.data;
  const checkedIds = new Set(checked);
  const toRow = (worldId: string) => ({ user_id: user.id, world_id: worldId });
  const isChecked = (id: string) => checkedIds.has(id);
  const isUnchecked = (id: string) => !checkedIds.has(id);

  const supabase = await createClient();
  const shown = () => supabase.from("profile_shown_worlds");
  const hidden = () => supabase.from("profile_hidden_worlds");
  const onConflict = { onConflict: "user_id,world_id", ignoreDuplicates: true };

  // 先收起來再顯示:中途失敗時,寧可少顯示也不要多顯示。
  const steps = [
    {
      ids: listedPrivate.filter(isUnchecked),
      run: (ids: string[]) => shown().delete().eq("user_id", user.id).in("world_id", ids),
    },
    {
      ids: listedPublic.filter(isUnchecked),
      run: (ids: string[]) => hidden().upsert(ids.map(toRow), onConflict),
    },
    {
      ids: listedPrivate.filter(isChecked),
      run: (ids: string[]) => shown().upsert(ids.map(toRow), onConflict),
    },
    {
      ids: listedPublic.filter(isChecked),
      run: (ids: string[]) => hidden().delete().eq("user_id", user.id).in("world_id", ids),
    },
  ];
  for (const { ids, run } of steps) {
    if (ids.length === 0) continue;
    const { error } = await run(ids);
    if (error) return { error: "更新失敗,請重新整理後再試" };
  }

  revalidatePath("/dashboard/profile/worlds");
  await revalidatePublicProfile(supabase, user.id);
  return { success: true };
}

/** 自選個人頁面要顯示哪些區塊,資料庫存的是「不顯示」的那些。 */
export async function updateProfileSections(
  _prevState: { error: string } | { success: true } | undefined,
  formData: FormData,
): Promise<{ error: string } | { success: true }> {
  const user = await requireUser();
  const shown = new Set(formData.getAll("section"));

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("profiles")
    .update(
      {
        hidden_profile_sections: PROFILE_SECTIONS.map((s) => s.key).filter((k) => !shown.has(k)),
      },
      { count: "exact" },
    )
    .eq("id", user.id);
  if (error || count === 0) return { error: "更新失敗,請稍後再試" };

  revalidatePath("/dashboard/profile");
  await revalidatePublicProfile(supabase, user.id);
  return { success: true };
}

export type ProfileMediaKind = "avatar" | "banner";
export type UploadTicketResult =
  | { error: string }
  | { path: string; token: string };

const KIND_COLUMN: Record<ProfileMediaKind, "avatar_path" | "banner_path"> = {
  avatar: "avatar_path",
  banner: "banner_path",
};
const KIND_LABEL: Record<ProfileMediaKind, string> = {
  avatar: "頭貼",
  banner: "橫幅",
};

/**
 * 頭貼/橫幅上傳跟節點代表圖/世界地圖底圖同一套兩段式簽名上傳流程(見
 * lib/actions/nodeMedia.ts 的說明):先跟這裡要簽名上傳票券,瀏覽器直接
 * 把檔案傳到 Supabase Storage,完全不經過我們自己的 server——避免大圖片
 * (手機拍的照片常常好幾 MB)撞到 Vercel serverless function 的 request
 * body 大小限制,導致上傳整個失敗。
 */
export async function createProfileMediaUploadTicket(
  kind: ProfileMediaKind,
  contentType: string,
  fileSize: number,
): Promise<UploadTicketResult> {
  const user = await requireUser();

  if (fileSize <= 0) {
    return { error: "請選擇一張圖片" };
  }
  if (fileSize > PROFILE_MEDIA_MAX_BYTES) {
    return { error: "圖片不能超過 5MB" };
  }
  const ext = PROFILE_MEDIA_ALLOWED_TYPES[contentType];
  if (!ext) {
    return { error: "只接受 PNG / JPEG / WebP 圖片" };
  }

  const path = `${user.id}/${KIND_COLUMN[kind]}-${Date.now()}.${ext}`;
  return createSignedUploadTicket(PROFILE_MEDIA_BUCKET, path);
}

/** 瀏覽器直接把檔案傳到 Supabase Storage 成功後,呼叫這裡把路徑寫回個人頁面資料。 */
export async function finalizeProfileMediaUpload(
  kind: ProfileMediaKind,
  path: string,
): Promise<ProfileFormState> {
  const user = await requireUser();
  const column = KIND_COLUMN[kind];
  if (!isOwnedStoragePath(path, `${user.id}/${column}-`)) {
    return { error: "無效的圖片路徑,請重新上傳" };
  }

  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("avatar_path, banner_path")
    .eq("id", user.id)
    .maybeSingle();

  const { error: updateError, count } = await supabase
    .from("profiles")
    .update(
      column === "avatar_path" ? { avatar_path: path } : { banner_path: path },
      { count: "exact" },
    )
    .eq("id", user.id);
  if (updateError || count === 0) {
    const admin = createAdminClient();
    await admin.storage.from(PROFILE_MEDIA_BUCKET).remove([path]);
    console.error("finalizeProfileMediaUpload", kind, updateError);
    return { error: `更新${KIND_LABEL[kind]}失敗,請稍後再試` };
  }

  const oldPath = profile?.[column];
  if (oldPath && oldPath !== path) {
    const admin = createAdminClient();
    await admin.storage.from(PROFILE_MEDIA_BUCKET).remove([oldPath]);
  }

  revalidatePath("/dashboard/profile");
  return undefined;
}
