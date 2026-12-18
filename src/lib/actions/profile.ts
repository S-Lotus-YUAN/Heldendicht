"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/dal";
import {
  PROFILE_MEDIA_BUCKET,
  PROFILE_MEDIA_MAX_BYTES,
  PROFILE_MEDIA_ALLOWED_TYPES,
} from "@/lib/profileMedia";
import { isOwnedStoragePath } from "@/lib/storagePath";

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
  socialX: SocialUrlSchema,
  socialInstagram: SocialUrlSchema,
  socialPlurk: SocialUrlSchema,
  socialDiscord: DiscordFieldSchema,
  socialOther: SocialUrlSchema,
});

/** 更新個人頁面的暱稱/網址代號/自我介紹。 */
export async function updateProfileDetails(
  _prevState: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  const user = await requireUser();

  const parsed = UpdateProfileSchema.safeParse({
    displayName: formData.get("displayName") ?? "",
    username: formData.get("username") ?? "",
    bio: formData.get("bio") ?? "",
    socialX: formData.get("socialX") ?? "",
    socialInstagram: formData.get("socialInstagram") ?? "",
    socialPlurk: formData.get("socialPlurk") ?? "",
    socialDiscord: formData.get("socialDiscord") ?? "",
    socialOther: formData.get("socialOther") ?? "",
  });
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const socialLinks: Record<string, string> = {};
  if (parsed.data.socialX) socialLinks.x = parsed.data.socialX;
  if (parsed.data.socialInstagram) socialLinks.instagram = parsed.data.socialInstagram;
  if (parsed.data.socialPlurk) socialLinks.plurk = parsed.data.socialPlurk;
  if (parsed.data.socialDiscord) socialLinks.discord = parsed.data.socialDiscord;
  if (parsed.data.socialOther) socialLinks.other = parsed.data.socialOther;

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      display_name: parsed.data.displayName || null,
      username: parsed.data.username || null,
      bio: parsed.data.bio || null,
      social_links: socialLinks,
    })
    .eq("id", user.id);

  if (error) {
    if (error.code === "23505") {
      return { error: "這個網址代號已經有人用了,換一個看看" };
    }
    return { error: "更新失敗,請稍後再試" };
  }

  revalidatePath("/dashboard/profile");
  revalidatePath("/dashboard/profile/security");
  revalidatePath("/dashboard/profile/worlds");
  revalidatePath("/dashboard/profile/personas");
  if (parsed.data.username) revalidatePath(`/u/${parsed.data.username}`);
  return undefined;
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

  const admin = createAdminClient();
  const path = `${user.id}/${KIND_COLUMN[kind]}-${Date.now()}.${ext}`;
  const { data, error } = await admin.storage
    .from(PROFILE_MEDIA_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data) {
    console.error("createProfileMediaUploadTicket", kind, error);
    return { error: "無法建立上傳票券,請稍後再試" };
  }

  return { path: data.path, token: data.token };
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
