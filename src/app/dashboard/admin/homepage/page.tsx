import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import {
  fetchSiteSettings,
  fetchSiteFeatureCards,
  fetchFeaturedWorldCards,
} from "@/lib/siteSettings";

export const metadata: Metadata = { title: "首頁內容" };
import { FeatureCardsEditor } from "./FeatureCardsEditor";
import { SiteSettingsForm } from "./SiteSettingsForm";
import { FeaturedWorldsForm } from "./FeaturedWorldsForm";

export default async function SiteHomepageSettingsPage() {
  await requireUser();
  const supabase = await createClient();

  const { data: isSiteAdmin } = await supabase.rpc("is_site_admin");

  if (!isSiteAdmin) {
    return (
      <div>
        <BackLink />
        <h1 className="mt-2 text-2xl font-semibold">首頁內容</h1>
      </div>
    );
  }

  const [settings, featureCards, featuredWorlds, { data: publicWorlds }] = await Promise.all([
    fetchSiteSettings(supabase),
    fetchSiteFeatureCards(supabase),
    fetchFeaturedWorldCards(supabase),
    supabase.from("worlds").select("id, name").eq("is_public", true).order("name"),
  ]);

  return (
    <div>
      <BackLink />
      <h1 className="mt-2 text-2xl font-semibold">首頁內容</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        編輯首頁 Hero 區塊、底部 CTA 區塊的文字,以及全站頁尾「聯繫站務人員」連結要導去的帳號。「全站最新動態」是即時查詢,不在這裡編輯;CTA 的按鈕(登入/註冊/建立世界觀等)是跟登入狀態綁定的功能性連結,也不開放自訂。
      </p>
      <SiteSettingsForm
        heroTitle={settings.hero_title}
        heroTagline={settings.hero_tagline}
        disclaimerContent={settings.disclaimer_content}
        ctaHeading={settings.cta_heading}
        ctaDescriptionGuest={settings.cta_description_guest}
        ctaDescriptionMember={settings.cta_description_member}
        staffContactUsername={settings.staff_contact_username ?? ""}
      />

      <div className="mt-10 border-t border-border pt-6">
        <h2 className="text-lg font-semibold">推薦與分享卡片</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          首頁「推薦與分享」區塊的卡片清單,數量不限,可以新增/刪除/排序。每張卡片都可以點開看全文;內文較長時,首頁卡片只露出開頭。圖片可以用工具列上傳,也可以貼外部圖片網址。
        </p>
        <FeatureCardsEditor items={featureCards} />
      </div>

      <div className="mt-10 border-t border-border pt-6">
        <h2 className="text-lg font-semibold">推薦世界觀卡片</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          勾選要在首頁展示的公開世界觀,呈現方式跟個人頁面的世界觀卡片一樣(橫幅+頭貼+一句話介紹),內容即時讀取世界觀目前的資料,不用另外維護文字。
        </p>
        <FeaturedWorldsForm
          worldOptions={publicWorlds ?? []}
          selectedWorldIds={featuredWorlds.map((w) => w.id)}
        />
      </div>
    </div>
  );
}

function BackLink() {
  return (
    <Link href="/dashboard/admin" className="text-sm text-muted-foreground hover:underline">
      ← 返回站務
    </Link>
  );
}
