import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/dal";
import { getHiddenProfileSections } from "@/lib/profileSections";
import { loadProfilePosts } from "@/lib/actions/profilePosts";
import { ProfilePostsList } from "@/components/ProfilePostsList";

/**
 * 跟 /u/[username]/worlds 同一種「摘要頁有限,這裡看完整清單」的作法,
 * 可見度(公開/僅追蹤者)一樣交給 profile_posts 的 RLS policy 把關。
 */
export default async function PublicPostsPage({
  params,
}: PageProps<"/u/[username]/posts">) {
  const { username } = await params;
  const supabase = await createClient();

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, username, display_name")
    .eq("username", username)
    .maybeSingle();
  if (!profile) notFound();

  const [currentUser, { hidden }] = await Promise.all([
    getCurrentUser(),
    getHiddenProfileSections(supabase, profile.id),
  ]);
  if (hidden.has("posts") && currentUser?.id !== profile.id) notFound();

  const { posts, hasMore, images } = await loadProfilePosts(profile.id);
  const label = profile.display_name || profile.username;

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
      <Link href={`/u/${username}`} className="text-sm text-muted-foreground hover:underline">
        ← 返回 {label} 的個人頁面
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">{label} 的動態</h1>

      <div className="mt-8">
        <ProfilePostsList
          authorId={profile.id}
          initialPosts={posts}
          initialHasMore={hasMore}
          initialImages={images}
          viewerId={currentUser?.id}
          emptyMessage="還沒有發布任何動態。"
        />
      </div>
    </div>
  );
}
