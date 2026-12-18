"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser, getCurrentUser } from "@/lib/dal";
import { unwrapRelation } from "@/lib/unwrapRelation";
import { resolveProfilePostImages } from "@/lib/profilePostImages";
import { PROFILE_POST_ATTACHMENTS_BUCKET } from "@/lib/attachments";
import type { PostVisibility } from "@/lib/supabase/database.types";
import type { MarkdownImage } from "@/components/MarkdownText";

const PROFILE_POST_PAGE_SIZE = 10;

export type PostFormState =
  | { error: string }
  | { fieldErrors: Record<string, string[]> }
  | { post: ProfilePostWithMeta }
  | undefined;

const ContentSchema = z
  .string()
  .trim()
  .min(1, { error: "請輸入動態內容" })
  .max(4000, { error: "動態內容最多 4000 字" });

const VisibilitySchema = z.enum(["public", "followers"]);

export type ProfilePostAuthor = {
  username: string | null;
  display_name: string | null;
  avatar_path: string | null;
};

type RawPost = {
  id: string;
  author_id: string;
  content: string;
  visibility: PostVisibility;
  created_at: string;
  updated_at: string;
  author: ProfilePostAuthor | null;
};

const POST_SELECT =
  "id, author_id, content, visibility, created_at, updated_at, author:profiles!profile_posts_author_id_fkey(username, display_name, avatar_path)";

export type ProfilePostWithMeta = RawPost & {
  likeCount: number;
  commentCount: number;
  likedByViewer: boolean;
};

export type LoadPostsResult = {
  posts: ProfilePostWithMeta[];
  hasMore: boolean;
  images: Map<string, MarkdownImage>;
};

/**
 * 幫一批貼文補上讚數/留言數/目前使用者是否按過讚——這個站的動態牆規模
 * 不大,不值得為了這個另外開一個 RPC 做 group by,直接撈這批貼文的
 * 讚/留言原始列,在這裡用 JS 算 count,跟全站其他頁面「撈多筆關聯資料
 * 自己在 server 端 map/reduce」是同一種做法(例如 u/[username]/page.tsx
 * 處理 persona 的 characters 關聯)。
 */
async function attachMeta(
  supabase: Awaited<ReturnType<typeof createClient>>,
  posts: RawPost[],
  viewerId: string | null,
): Promise<ProfilePostWithMeta[]> {
  if (posts.length === 0) return [];
  const postIds = posts.map((p) => p.id);

  const [{ data: likeRows }, { data: commentRows }] = await Promise.all([
    supabase.from("profile_post_likes").select("post_id, user_id").in("post_id", postIds),
    supabase.from("profile_post_comments").select("post_id").in("post_id", postIds),
  ]);

  const likeCounts = new Map<string, number>();
  const likedByViewer = new Set<string>();
  for (const row of likeRows ?? []) {
    likeCounts.set(row.post_id, (likeCounts.get(row.post_id) ?? 0) + 1);
    if (viewerId && row.user_id === viewerId) likedByViewer.add(row.post_id);
  }
  const commentCounts = new Map<string, number>();
  for (const row of commentRows ?? []) {
    commentCounts.set(row.post_id, (commentCounts.get(row.post_id) ?? 0) + 1);
  }

  return posts.map((p) => ({
    ...p,
    likeCount: likeCounts.get(p.id) ?? 0,
    commentCount: commentCounts.get(p.id) ?? 0,
    likedByViewer: likedByViewer.has(p.id),
  }));
}

/**
 * 某個人的動態牆——公開檔案頁的「動態」區塊跟專屬的 /u/[username]/posts
 * 分頁清單共用這個函式,帶 beforeCreatedAt 游標往前翻頁(仿
 * loadOlderMessages 的手法)。可見度(公開/僅追蹤者)交給 profile_posts
 * 的 RLS policy 把關,這裡用一般 RLS-gated client 查,看不到的貼文自然
 * 不會出現在結果裡。
 */
export async function loadProfilePosts(
  authorId: string,
  beforeCreatedAt?: string,
): Promise<LoadPostsResult> {
  const currentUser = await getCurrentUser();
  const supabase = await createClient();

  let query = supabase
    .from("profile_posts")
    .select(POST_SELECT)
    .eq("author_id", authorId)
    .order("created_at", { ascending: false })
    .limit(PROFILE_POST_PAGE_SIZE + 1);
  if (beforeCreatedAt) query = query.lt("created_at", beforeCreatedAt);

  const { data: rows } = await query;
  const allRows = (rows ?? []).map((r) => ({ ...r, author: unwrapRelation(r.author) ?? null }));
  const hasMore = allRows.length > PROFILE_POST_PAGE_SIZE;
  const page = allRows.slice(0, PROFILE_POST_PAGE_SIZE);

  const [posts, images] = await Promise.all([
    attachMeta(supabase, page, currentUser?.id ?? null),
    resolveProfilePostImages(supabase, page.map((p) => p.id)),
  ]);
  return { posts, hasMore, images };
}

/**
 * 「關注動態」彙整頁——自己 + 所有追蹤中的人的貼文混在一起照時間排序,
 * 跟 loadProfilePosts 一樣可見度交給 RLS,這裡只是把查詢範圍限制在
 * 「自己 + 追蹤中」,不然會變成撈全站公開貼文。
 */
export async function loadFollowingFeed(beforeCreatedAt?: string): Promise<LoadPostsResult> {
  const user = await requireUser();
  const supabase = await createClient();

  const { data: followingRows } = await supabase
    .from("follows")
    .select("followee_id")
    .eq("follower_id", user.id);
  const authorIds = [user.id, ...(followingRows ?? []).map((r) => r.followee_id)];

  let query = supabase
    .from("profile_posts")
    .select(POST_SELECT)
    .in("author_id", authorIds)
    .order("created_at", { ascending: false })
    .limit(PROFILE_POST_PAGE_SIZE + 1);
  if (beforeCreatedAt) query = query.lt("created_at", beforeCreatedAt);

  const { data: rows } = await query;
  const allRows = (rows ?? []).map((r) => ({ ...r, author: unwrapRelation(r.author) ?? null }));
  const hasMore = allRows.length > PROFILE_POST_PAGE_SIZE;
  const page = allRows.slice(0, PROFILE_POST_PAGE_SIZE);

  const [posts, images] = await Promise.all([
    attachMeta(supabase, page, user.id),
    resolveProfilePostImages(supabase, page.map((p) => p.id)),
  ]);
  return { posts, hasMore, images };
}

export async function createProfilePost(
  _prevState: PostFormState,
  formData: FormData,
): Promise<PostFormState> {
  const user = await requireUser();

  const content = ContentSchema.safeParse(formData.get("content") ?? "");
  const visibility = VisibilitySchema.safeParse(formData.get("visibility") ?? "public");
  if (!content.success || !visibility.success) {
    return {
      fieldErrors: {
        ...(content.success ? {} : { content: [content.error.issues[0].message] }),
        ...(visibility.success ? {} : { visibility: ["可見度不正確"] }),
      },
    };
  }

  const supabase = await createClient();
  const { data: inserted, error } = await supabase
    .from("profile_posts")
    .insert({
      author_id: user.id,
      content: content.data,
      visibility: visibility.data,
    })
    .select(POST_SELECT)
    .single();
  if (error || !inserted) return { error: "發布失敗,請稍後再試" };

  revalidatePath("/dashboard/profile/posts");
  revalidatePath("/dashboard/feed");
  const { data: profile } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", user.id)
    .maybeSingle();
  if (profile?.username) {
    revalidatePath(`/u/${profile.username}`);
    revalidatePath(`/u/${profile.username}/posts`);
  }

  const rawPost: RawPost = {
    ...inserted,
    author: unwrapRelation(inserted.author) ?? null,
  };
  return {
    post: { ...rawPost, likeCount: 0, commentCount: 0, likedByViewer: false },
  };
}

export async function updateProfilePost(
  _prevState: PostFormState,
  formData: FormData,
): Promise<PostFormState> {
  const user = await requireUser();

  const postId = formData.get("postId");
  if (typeof postId !== "string") {
    return { error: "缺少必要欄位" };
  }
  const content = ContentSchema.safeParse(formData.get("content") ?? "");
  const visibility = VisibilitySchema.safeParse(formData.get("visibility") ?? "public");
  if (!content.success || !visibility.success) {
    return {
      fieldErrors: {
        ...(content.success ? {} : { content: [content.error.issues[0].message] }),
        ...(visibility.success ? {} : { visibility: ["可見度不正確"] }),
      },
    };
  }

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("profile_posts")
    .update(
      { content: content.data, visibility: visibility.data, updated_at: new Date().toISOString() },
      { count: "exact" },
    )
    .eq("id", postId);
  if (error || count === 0) return { error: "更新失敗,或你沒有權限" };

  revalidatePath("/dashboard/profile/posts");
  revalidatePath("/dashboard/feed");
  const { data: profile } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", user.id)
    .maybeSingle();
  if (profile?.username) {
    revalidatePath(`/u/${profile.username}`);
    revalidatePath(`/u/${profile.username}/posts`);
  }
  return undefined;
}

export async function deleteProfilePost(postId: string): Promise<void> {
  const user = await requireUser();
  const supabase = await createClient();

  const { data: attachments } = await supabase
    .from("profile_post_attachments")
    .select("storage_path")
    .eq("post_id", postId);

  const { error, count } = await supabase
    .from("profile_posts")
    .delete({ count: "exact" })
    .eq("id", postId);
  if (error || count === 0) {
    throw new Error("刪除失敗,或你沒有權限");
  }

  const paths = (attachments ?? []).map((a) => a.storage_path).filter(Boolean);
  if (paths.length > 0) {
    const admin = createAdminClient();
    await admin.storage.from(PROFILE_POST_ATTACHMENTS_BUCKET).remove(paths);
  }

  revalidatePath("/dashboard/profile/posts");
  revalidatePath("/dashboard/feed");
  const { data: profile } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", user.id)
    .maybeSingle();
  if (profile?.username) {
    revalidatePath(`/u/${profile.username}`);
    revalidatePath(`/u/${profile.username}/posts`);
  }
}

export type LikeResult = { error: string } | { ok: true };

/** 按讚/收回讚——誰看得到貼文才能按讚交給 insert policy 把關,23505 表示
 * 重複按讚(已經讚過),當成功處理,不用特別提示錯誤。 */
export async function likePost(postId: string): Promise<LikeResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const { error } = await supabase
    .from("profile_post_likes")
    .insert({ post_id: postId, user_id: user.id });
  if (error && error.code !== "23505") {
    return { error: "按讚失敗,請稍後再試" };
  }
  return { ok: true };
}

export async function unlikePost(postId: string): Promise<LikeResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const { error } = await supabase
    .from("profile_post_likes")
    .delete()
    .eq("post_id", postId)
    .eq("user_id", user.id);
  if (error) {
    return { error: "取消讚失敗,請稍後再試" };
  }
  return { ok: true };
}

export type ProfilePostComment = {
  id: string;
  post_id: string;
  author_id: string;
  content: string;
  created_at: string;
  author: { username: string | null; display_name: string | null; avatar_path: string | null } | null;
};

/** 留言串不分頁,一次全部載入——動態牆規模不大,不值得為留言另外做游標翻頁。 */
export async function loadComments(postId: string): Promise<ProfilePostComment[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("profile_post_comments")
    .select(
      "id, post_id, author_id, content, created_at, author:profiles!profile_post_comments_author_id_fkey(username, display_name, avatar_path)",
    )
    .eq("post_id", postId)
    .order("created_at", { ascending: true });

  return (data ?? []).map((row) => ({
    ...row,
    author: unwrapRelation(row.author) ?? null,
  }));
}

export type AddCommentResult = { error: string } | { comment: ProfilePostComment };

/**
 * 留言是即時加到畫面上的(呼叫端自己把回傳的留言插進留言串),不整頁
 * revalidate——跟 FollowButton/讚一樣是前端局部更新,不需要為了一則留言
 * 重新整頁撈所有資料。
 */
export async function addComment(postId: string, content: string): Promise<AddCommentResult> {
  const user = await requireUser();

  const parsed = ContentSchema.safeParse(content);
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profile_post_comments")
    .insert({ post_id: postId, author_id: user.id, content: parsed.data })
    .select(
      "id, post_id, author_id, content, created_at, author:profiles!profile_post_comments_author_id_fkey(username, display_name, avatar_path)",
    )
    .single();
  if (error || !data) return { error: "留言失敗,請確認你看得到這則動態" };

  return { comment: { ...data, author: unwrapRelation(data.author) ?? null } };
}

export async function deleteComment(commentId: string): Promise<void> {
  await requireUser();
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("profile_post_comments")
    .delete({ count: "exact" })
    .eq("id", commentId);
  if (error || count === 0) {
    throw new Error("刪除失敗,或你沒有權限");
  }
}
