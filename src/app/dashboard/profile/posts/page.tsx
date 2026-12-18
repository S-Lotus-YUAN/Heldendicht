import type { Metadata } from "next";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { loadProfilePosts } from "@/lib/actions/profilePosts";
import { ProfileHeader } from "../ProfileHeader";
import { ProfilePostsManager } from "./ProfilePostsManager";

export const metadata: Metadata = { title: "我的動態 ｜ 個人頁面" };

export default async function ProfilePostsPage() {
  const user = await requireUser();
  const supabase = await createClient();

  const [{ data: profile }, { posts, hasMore, images }] = await Promise.all([
    supabase.from("profiles").select("username").eq("id", user.id).single(),
    loadProfilePosts(user.id),
  ]);

  return (
    <div>
      <ProfileHeader username={profile?.username ?? null} />

      <section className="mt-6 max-w-xl">
        <h2 className="text-lg font-semibold">我的動態</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          跟世界觀無關的個人動態牆,想自主探索的訪客也能在這裡看到你的近況。
        </p>
        <div className="mt-4">
          <ProfilePostsManager
            userId={user.id}
            initialPosts={posts}
            initialHasMore={hasMore}
            initialImages={images}
          />
        </div>
      </section>
    </div>
  );
}
