"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/dal";
import { moveOrderedItem } from "@/lib/orderedList";
import {
  PROFILE_MEDIA_ALLOWED_TYPES,
  PROFILE_MEDIA_BUCKET,
  PROFILE_MEDIA_MAX_BYTES,
} from "@/lib/profileMedia";
import { SITE_CARD_IMAGE_PREFIX, uploadedCardImagePaths } from "@/lib/featureCard";
import {
  createSignedUploadTicket,
  removeStorageObjects,
  type SignedUploadTicketResult,
} from "@/lib/storageUpload";

export type FeatureCardFormState =
  | { error: string }
  | { fieldErrors: Record<string, string[]> }
  | undefined;

const LabelSchema = z
  .string()
  .trim()
  .min(1, { error: "請輸入標題" })
  .max(60, { error: "標題最多 60 字" });

const ContentSchema = z
  .string()
  .trim()
  .min(1, { error: "請輸入說明內容" })
  .max(20000, { error: "內文最多 20000 字" });

const ADMIN_HOMEPAGE_PATH = "/dashboard/admin/homepage";

/**
 * 卡片內文的圖片:首頁本來就是所有人都看得到,所以放在公開的
 * profile-media bucket,內文直接存 `![說明](公開網址)`,不需要附件表。
 */
export async function createFeatureCardImageUploadTicket(
  contentType: string,
  fileSize: number,
): Promise<SignedUploadTicketResult> {
  await requireUser();
  const supabase = await createClient();
  const { data: isSiteAdmin } = await supabase.rpc("is_site_admin");
  if (!isSiteAdmin) return { error: "只有站方管理員可以上傳圖片" };

  if (fileSize <= 0) return { error: "請選擇一張圖片" };
  if (fileSize > PROFILE_MEDIA_MAX_BYTES) return { error: "圖片不能超過 5MB" };
  const ext = PROFILE_MEDIA_ALLOWED_TYPES[contentType];
  if (!ext) return { error: "只接受 PNG / JPEG / WebP 圖片" };

  const path = `${SITE_CARD_IMAGE_PREFIX}${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  return createSignedUploadTicket(PROFILE_MEDIA_BUCKET, path);
}

/** 刪掉舊內文用過、但現在沒有任何卡片在用的上傳圖片。 */
async function removeUnusedImages(
  supabase: Awaited<ReturnType<typeof createClient>>,
  oldContent: string | undefined,
): Promise<void> {
  const candidates = uploadedCardImagePaths(oldContent ?? "");
  if (candidates.length === 0) return;
  const { data: cards } = await supabase.from("site_feature_cards").select("content");
  if (!cards) return;
  const inUse = new Set(cards.flatMap((card) => uploadedCardImagePaths(card.content)));
  await removeStorageObjects(
    PROFILE_MEDIA_BUCKET,
    candidates.filter((path) => !inUse.has(path)),
  );
}

/**
 * 首頁「平台特色」卡片(site_feature_cards)——數量不固定,站務可以自己
 * 新增/刪除/排序,內容可能是介紹平台功能、公告網站更新、或推廣某個
 * 世界觀(直接在內容裡用 MarkdownText 的 [文字](網址) 語法插連結)。
 * 「只有 site_admin 能管理」交給 site_feature_cards_write RLS policy
 * 把關,這裡不重複檢查——跟 siteRuleFields.ts 幾乎一樣的形狀,差在這裡
 * 標題不要求唯一(見 migration 040 的說明)。
 */
export async function createSiteFeatureCard(
  _prevState: FeatureCardFormState,
  formData: FormData,
): Promise<FeatureCardFormState> {
  await requireUser();

  const label = LabelSchema.safeParse(formData.get("label") ?? "");
  const content = ContentSchema.safeParse(formData.get("content") ?? "");
  if (!label.success || !content.success) {
    return {
      fieldErrors: {
        ...(label.success ? {} : { label: [label.error.issues[0].message] }),
        ...(content.success ? {} : { content: [content.error.issues[0].message] }),
      },
    };
  }

  const supabase = await createClient();
  const { data: last } = await supabase
    .from("site_feature_cards")
    .select("order_index")
    .eq("card_type", "text")
    .order("order_index", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { error } = await supabase.from("site_feature_cards").insert({
    label: label.data,
    content: content.data,
    order_index: (last?.order_index ?? -1) + 1,
  });
  if (error) {
    return { error: "新增失敗,請確認你是站方管理員" };
  }

  revalidatePath(ADMIN_HOMEPAGE_PATH);
  revalidatePath("/");
  return undefined;
}

export async function updateSiteFeatureCard(
  _prevState: FeatureCardFormState,
  formData: FormData,
): Promise<FeatureCardFormState> {
  await requireUser();

  const fieldId = formData.get("fieldId");
  if (typeof fieldId !== "string") {
    return { error: "缺少必要欄位" };
  }

  const label = LabelSchema.safeParse(formData.get("label") ?? "");
  const content = ContentSchema.safeParse(formData.get("content") ?? "");
  if (!label.success || !content.success) {
    return {
      fieldErrors: {
        ...(label.success ? {} : { label: [label.error.issues[0].message] }),
        ...(content.success ? {} : { content: [content.error.issues[0].message] }),
      },
    };
  }

  const supabase = await createClient();
  const { data: old } = await supabase
    .from("site_feature_cards")
    .select("content")
    .eq("id", fieldId)
    .maybeSingle();
  const { error, count } = await supabase
    .from("site_feature_cards")
    .update({ label: label.data, content: content.data }, { count: "exact" })
    .eq("id", fieldId);
  if (error || count === 0) {
    return { error: "更新失敗,請確認你是站方管理員" };
  }
  await removeUnusedImages(supabase, old?.content);

  revalidatePath(ADMIN_HOMEPAGE_PATH);
  revalidatePath("/");
  return undefined;
}

export async function deleteSiteFeatureCard(fieldId: string): Promise<void> {
  await requireUser();
  const supabase = await createClient();

  const { data: old } = await supabase
    .from("site_feature_cards")
    .select("content")
    .eq("id", fieldId)
    .maybeSingle();
  const { error, count } = await supabase
    .from("site_feature_cards")
    .delete({ count: "exact" })
    .eq("id", fieldId);
  if (error || count === 0) {
    throw new Error("刪除失敗,或你沒有權限");
  }
  await removeUnusedImages(supabase, old?.content);

  revalidatePath(ADMIN_HOMEPAGE_PATH);
  revalidatePath("/");
}

/** 上移/下移一張文字卡片:跟相鄰的「同樣是文字卡片」互換 order_index
 * ——限定 card_type='text'(見 moveOrderedItem 的 group 參數),不然
 * 「相鄰」可能找到世界觀卡片,order_index 是同一個欄位但兩種型態各自
 * 獨立排序,混在一起互換沒有意義。 */
export async function moveSiteFeatureCard(
  fieldId: string,
  direction: "up" | "down",
): Promise<void> {
  await requireUser();
  const supabase = await createClient();

  const { error } = await moveOrderedItem({
    supabase,
    table: "site_feature_cards",
    itemId: fieldId,
    group: { column: "card_type", value: "text" },
    direction,
  });
  if (error) throw new Error(error);

  revalidatePath(ADMIN_HOMEPAGE_PATH);
  revalidatePath("/");
}

const WorldIdsSchema = z.array(z.uuid());

/**
 * 推薦世界觀儲存失敗時的訊息——只有真的被 RLS 擋下(42501)才說「不是
 * 站務」,其他資料庫錯誤(欄位不存在、NOT NULL/CHECK 違反⋯⋯)把錯誤碼
 * 一起顯示,站務回報時才看得出真正原因。這頁只有 site_admin 看得到,
 * 顯示錯誤碼不會外洩給一般使用者。
 */
function featuredWorldsErrorMessage(error: { code?: string; message?: string }): string {
  if (error.code === "42501") {
    return "更新失敗:資料庫判定你沒有站務權限";
  }
  return `更新失敗(錯誤碼 ${error.code ?? "unknown"}),請稍後再試`;
}

/**
 * 整批設定首頁 What's New 要展示的「世界觀卡片」(勾選清單,全部替換)
 * ——跟 updateChapterParticipants 同一套慣例:先刪掉所有 card_type='world'
 * 的列,再依勾選的世界觀清單重新插入,不逐條 diff。不在這裡檢查
 * 「是不是公開世界觀」——呼叫端(管理頁)只會列出公開世界觀讓站務勾選,
 * 而且就算之後有世界觀被改成非公開,首頁顯示端也會因為內嵌關聯查不到
 * 資料而自動跳過那張卡片(見 fetchFeaturedWorldCards 的說明),不是
 * 安全邊界,只是省一次重複判斷。
 */
export async function updateFeaturedWorlds(
  _prevState: FeatureCardFormState,
  formData: FormData,
): Promise<FeatureCardFormState> {
  await requireUser();

  const parsed = WorldIdsSchema.safeParse(formData.getAll("worldIds"));
  if (!parsed.success) {
    return { error: "資料格式錯誤,請重新整理頁面再試一次" };
  }

  const supabase = await createClient();

  const wanted = Array.from(new Set(parsed.data));

  const { data: existingCards, error: existingError } = await supabase
    .from("site_feature_cards")
    .select("id, world_id")
    .eq("card_type", "world");
  if (existingError) {
    console.error("updateFeaturedWorlds select", existingError);
    return { error: featuredWorldsErrorMessage(existingError) };
  }

  const keptByWorld = new Map<string, string>();
  const removeIds: string[] = [];
  for (const row of existingCards ?? []) {
    if (row.world_id && wanted.includes(row.world_id) && !keptByWorld.has(row.world_id)) {
      keptByWorld.set(row.world_id, row.id);
    } else {
      removeIds.push(row.id);
    }
  }

  const toAdd = wanted
    .map((worldId, i) => ({ worldId, i }))
    .filter(({ worldId }) => !keptByWorld.has(worldId));
  if (toAdd.length > 0) {
    const { error: insertError } = await supabase.from("site_feature_cards").insert(
      toAdd.map(({ worldId, i }) => ({
        card_type: "world",
        world_id: worldId,
        // 世界觀卡片不用標題/內容(顯示時即時讀 worlds),但這兩欄是
        // migration 040 建表時的 NOT NULL 欄位,不明確給值就會靠資料庫
        // 預設值——沒有預設值時 insert 直接失敗,畫面上只會看到「不是
        // 站務」的誤導訊息。
        label: "",
        content: "",
        order_index: i,
      })),
    );
    if (insertError) {
      console.error("updateFeaturedWorlds insert", insertError);
      return { error: featuredWorldsErrorMessage(insertError) };
    }
  }

  for (const [i, worldId] of wanted.entries()) {
    const id = keptByWorld.get(worldId);
    if (!id) continue;
    const { error: orderError } = await supabase
      .from("site_feature_cards")
      .update({ order_index: i })
      .eq("id", id);
    if (orderError) {
      console.error("updateFeaturedWorlds reorder", orderError);
      return { error: featuredWorldsErrorMessage(orderError) };
    }
  }

  if (removeIds.length > 0) {
    const { error: deleteError } = await supabase
      .from("site_feature_cards")
      .delete()
      .in("id", removeIds);
    if (deleteError) {
      console.error("updateFeaturedWorlds delete", deleteError);
      return { error: featuredWorldsErrorMessage(deleteError) };
    }
  }

  revalidatePath(ADMIN_HOMEPAGE_PATH);
  revalidatePath("/");
  return undefined;
}
