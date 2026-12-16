import type { Metadata } from "next";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { ChangePasswordForm } from "../ChangePasswordForm";
import { ProfileHeader } from "../ProfileHeader";

export const metadata: Metadata = { title: "帳號安全 ｜ 個人頁面" };

export default async function ProfileSecurityPage() {
  const user = await requireUser();
  const supabase = await createClient();

  const { data: profile } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", user.id)
    .single();

  return (
    <div>
      <ProfileHeader username={profile?.username ?? null} />

      <section className="mt-6">
        <h2 className="text-lg font-semibold">修改密碼</h2>
        <ChangePasswordForm />
      </section>
    </div>
  );
}
