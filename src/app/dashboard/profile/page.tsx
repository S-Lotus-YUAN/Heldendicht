import type { Metadata } from "next";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { getProfileMediaPublicUrl } from "@/lib/profileMedia";
import {
  parseCustomSocialLinks,
  parseSocialIcons,
  parseSocialLinks,
} from "@/lib/socialLinks";
import { ProfileDetailsForm } from "./ProfileDetailsForm";
import { ProfileImageForm } from "./ProfileImageForm";
import { ProfileHeader } from "./ProfileHeader";

export const metadata: Metadata = { title: "個人頁面" };

export default async function ProfilePage() {
  const user = await requireUser();
  const supabase = await createClient();

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, username, bio, avatar_path, banner_path, social_links")
    .eq("id", user.id)
    .single();

  const avatarUrl = getProfileMediaPublicUrl(profile?.avatar_path ?? null);
  const bannerUrl = getProfileMediaPublicUrl(profile?.banner_path ?? null);

  return (
    <div>
      <ProfileHeader username={profile?.username ?? null} />

      <div className="mt-6 flex flex-wrap gap-6">
        <ProfileImageForm
          kind="banner"
          label="橫幅"
          currentUrl={bannerUrl}
          previewClassName="h-32 w-full max-w-md rounded-lg border border-border object-cover sm:w-80"
        />
        <ProfileImageForm
          kind="avatar"
          label="頭貼"
          currentUrl={avatarUrl}
          previewClassName="h-24 w-24 rounded-full border border-border object-cover"
        />
      </div>

      <ProfileDetailsForm
        displayName={profile?.display_name ?? null}
        username={profile?.username ?? null}
        bio={profile?.bio ?? null}
        socialLinks={parseSocialLinks(profile?.social_links)}
        socialIcons={parseSocialIcons(profile?.social_links)}
        customLinks={parseCustomSocialLinks(profile?.social_links)}
      />
    </div>
  );
}
