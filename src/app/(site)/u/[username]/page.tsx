import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/dal";
import { getProfileMediaPublicUrl } from "@/lib/profileMedia";
import { getWorldMediaSignedUrls } from "@/lib/worldMedia";
import { WorldHero } from "@/app/dashboard/worlds/[slug]/WorldHero";
import { WorldCard } from "@/components/WorldCard";
import type { PersonaField } from "@/lib/actions/personas";
import { FollowButton } from "@/components/FollowButton";
import { FollowListCard, type FollowProfile } from "@/components/FollowListCard";
import { UnfollowButton } from "./UnfollowButton";
import { unwrapRelation, toRelationArray } from "@/lib/unwrapRelation";
import { SocialPlatformIcon } from "@/components/SocialPlatformIcon";
import {
  SOCIAL_PLATFORMS,
  isHttpUrl,
  parseCustomSocialLinks,
  parseSocialIcons,
  parseSocialLinks,
} from "@/lib/socialLinks";
import { loadProfilePosts } from "@/lib/actions/profilePosts";
import { ProfilePostsList } from "@/components/ProfilePostsList";
import { ProfileMotionGrid, ProfileMotionCard } from "./ProfileMotionGrid";
import { FeatureShowcase, type ShowcaseSlide } from "../../FeatureShowcase";

const WORLD_CARDS_PREVIEW_LIMIT = 6;
const POSTS_PREVIEW_LIMIT = 3;

/** 分頁標題「暱稱/帳號 ｜ Heldendicht」+ 分享預覽卡,頭貼走 profile-media
 * 的公開網址,不需要簽名。 */
export async function generateMetadata({
  params,
}: PageProps<"/u/[username]">): Promise<Metadata> {
  const { username } = await params;
  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("username, display_name, bio, avatar_path")
    .eq("username", username)
    .maybeSingle();
  if (!profile) return {};

  const title = profile.display_name || profile.username || "使用者";
  const description = profile.bio || undefined;
  const avatarUrl = getProfileMediaPublicUrl(profile.avatar_path) ?? "/og-default.png";

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: [avatarUrl],
    },
  };
}

export default async function PublicProfilePage({
  params,
}: PageProps<"/u/[username]">) {
  const { username } = await params;
  const supabase = await createClient();
  const currentUser = await getCurrentUser();

  const { data: profile } = await supabase
    .from("profiles")
    .select(
      "id, username, display_name, bio, avatar_path, banner_path, featured_world_id, social_links",
    )
    .eq("username", username)
    .maybeSingle();

  if (!profile) notFound();

  const [
    { data: worlds },
    { data: personas },
    { data: standaloneCharacters },
    { data: followerRows },
    { data: followingRows },
    isFollowing,
    { posts: recentPosts, hasMore: hasMorePosts, images: postImages },
  ] = await Promise.all([
    supabase.rpc("public_world_memberships", { p_user_id: profile.id }),
    supabase
      .from("character_personas")
      .select(
        "id, name, tagline, bio, fields, avatar_path, characters(node_id, nodes(slug, title, status, worlds(slug, name)))",
      )
      .eq("owner_id", profile.id)
      .order("created_at", { ascending: true }),
    // 沒有連結任何 persona 的 PC——目前這個頁面唯一會列出它們的地方,
    // 直接連回節點本身的詳細頁(沒有 persona 可以展示「本尊」全頁)。
    supabase
      .from("characters")
      .select("node_id, nodes(slug, title, status, worlds(slug, name))")
      .eq("owner_id", profile.id)
      .is("persona_id", null),
    supabase
      .from("follows")
      .select("follower:profiles!follows_follower_id_fkey(id, username, display_name, avatar_path)")
      .eq("followee_id", profile.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("follows")
      .select("followee:profiles!follows_followee_id_fkey(id, username, display_name, avatar_path)")
      .eq("follower_id", profile.id)
      .order("created_at", { ascending: false }),
    currentUser
      ? supabase
          .from("follows")
          .select("follower_id")
          .eq("follower_id", currentUser.id)
          .eq("followee_id", profile.id)
          .maybeSingle()
          .then(({ data }) => Boolean(data))
      : Promise.resolve(false),
    loadProfilePosts(profile.id),
  ]);

  const isOwnProfile = currentUser?.id === profile.id;

  const worldMediaUrls = await getWorldMediaSignedUrls(worlds ?? []);
  const worldCards = (worlds ?? []).map((w, i) => ({
    ...w,
    ...worldMediaUrls[i],
  }));
  const featuredWorld = worldCards.find(
    (w) => w.world_id === profile.featured_world_id,
  );

  const followerProfiles = (followerRows ?? [])
    .map((r) => (unwrapRelation(r.follower)))
    .filter((p): p is FollowProfile => p != null);
  const followingProfiles = (followingRows ?? [])
    .map((r) => (unwrapRelation(r.followee)))
    .filter((p): p is FollowProfile => p != null);

  const avatarUrl = getProfileMediaPublicUrl(profile.avatar_path);
  const bannerUrl = getProfileMediaPublicUrl(profile.banner_path);
  const label = profile.display_name || profile.username;

  const personaCards = (personas ?? [])
    .map((p) => {
      const characterRows = toRelationArray(p.characters);
      const links = characterRows.flatMap((c) => {
        const node = unwrapRelation(c.nodes);
        if (!node) return [];
        const world = unwrapRelation(node.worlds);
        if (!world) return [];
        return [
          {
            title: node.title,
            nodeSlug: node.slug,
            status: node.status,
            worldSlug: world.slug,
            worldName: world.name,
          },
        ];
      });
      return {
        id: p.id,
        name: p.name,
        tagline: p.tagline,
        bio: p.bio,
        fields: (Array.isArray(p.fields) ? p.fields : []) as PersonaField[],
        avatarUrl: getProfileMediaPublicUrl(p.avatar_path),
        links,
      };
    })
    // 沒有任何看得到的世界觀連結就不展示——避免出現一張看起來像壞掉的空卡片。
    .filter((p) => p.links.length > 0);

  const standalonePcLinks = (standaloneCharacters ?? []).flatMap((c) => {
    const node = unwrapRelation(c.nodes);
    if (!node) return [];
    const world = unwrapRelation(node.worlds);
    if (!world) return [];
    return [
      {
        nodeId: c.node_id,
        title: node.title,
        nodeSlug: node.slug,
        status: node.status,
        worldSlug: world.slug,
        worldName: world.name,
      },
    ];
  });

  // 電腦版(lg 以上)的 PC 角色身分用展示輪播呈現:左邊大頭貼、右邊文字資訊;
  // 手機/平板維持下面的網格。
  const personaSlides: ShowcaseSlide[] = personaCards.map((p) => ({
    id: p.id,
    label: p.name,
    content: (
      <div className="flex h-full">
        <div
          className="relative w-2/5 shrink-0 bg-cover bg-center"
          style={
            p.avatarUrl
              ? { backgroundImage: `url(${p.avatarUrl})` }
              : { background: "linear-gradient(135deg, var(--primary), var(--muted))" }
          }
        >
          {!p.avatarUrl && (
            <span
              aria-hidden="true"
              className="absolute inset-0 flex items-center justify-center font-display text-6xl text-white/90"
            >
              {p.name.slice(0, 1)}
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2 overflow-y-auto p-6">
          <Link
            href={`/u/${username}/personas/${p.id}`}
            className="font-display text-2xl font-semibold hover:underline"
          >
            {p.name}
          </Link>
          {p.tagline && (
            <p className="text-sm italic text-muted-foreground">「{p.tagline}」</p>
          )}
          {p.fields.length > 0 && (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs">
              {p.fields.map((f, i) => (
                <div key={i} className="flex gap-1">
                  <dt className="text-muted-foreground">{f.label}</dt>
                  <dd>{f.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {p.bio && (
            <p className="line-clamp-3 whitespace-pre-wrap text-sm text-muted-foreground">
              {p.bio}
            </p>
          )}
          <ul className="mt-auto flex flex-wrap gap-x-3 gap-y-1 pt-1 text-xs text-muted-foreground">
            {p.links.map((link, i) => (
              <li key={i}>
                <Link
                  href={`/worlds/${link.worldSlug}/nodes/${link.nodeSlug}`}
                  className="hover:underline"
                >
                  {link.worldName} ·{link.title}
                  {link.status === "pending" && "(未正式過審)"}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    ),
  }));

  return (
    <div className="flex flex-1 flex-col bg-background">
      <div
        className="h-48 w-full sm:h-64"
        style={
          bannerUrl
            ? {
                backgroundImage: `url(${bannerUrl})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
              }
            : { background: "linear-gradient(135deg, var(--primary), var(--muted))" }
        }
      />

      <main className="mx-auto w-full max-w-3xl flex-1 px-6 pb-16">
        <div className="-mt-12 flex items-end gap-4 sm:-mt-16">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- public bucket 網址,無法用 next/image 白名單網域
            <img
              src={avatarUrl}
              alt={label ?? ""}
              className="h-24 w-24 rounded-full border-4 border-background object-cover sm:h-32 sm:w-32"
            />
          ) : (
            <div className="h-24 w-24 rounded-full border-4 border-background bg-muted sm:h-32 sm:w-32" />
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">{label}</h1>
            {profile.username && (
              <p className="text-sm text-muted-foreground">@{profile.username}</p>
            )}
            <p className="mt-1 text-sm text-muted-foreground">
              追蹤者 {followerProfiles.length} ・ 追蹤中 {followingProfiles.length}
            </p>
          </div>
          {currentUser && currentUser.id !== profile.id && (
            <div className="flex items-center gap-2">
              <FollowButton
                followeeId={profile.id}
                username={username}
                initialFollowing={isFollowing}
              />
              <Link
                href={`/dashboard/messages/${profile.id}`}
                className="w-fit rounded-lg border border-border bg-surface px-4 py-1.5 text-sm transition hover:bg-muted"
              >
                私訊
              </Link>
            </div>
          )}
        </div>

        {profile.bio && (
          <p className="mt-4 max-w-2xl whitespace-pre-wrap text-sm">
            {profile.bio}
          </p>
        )}

        {(() => {
          const links = parseSocialLinks(profile.social_links);
          const entries = SOCIAL_PLATFORMS.filter((p) => links[p.key]);
          const customLinks = parseCustomSocialLinks(profile.social_links);
          const icons = parseSocialIcons(profile.social_links);
          if (entries.length === 0 && customLinks.length === 0) return null;
          return (
            <div className="mt-3 flex flex-wrap gap-2">
              {entries.map((p) => {
                const value = links[p.key]!;
                const iconUrl = getProfileMediaPublicUrl(icons[p.key] ?? null);
                const icon = iconUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- public bucket 網址,無法用 next/image 白名單網域
                  <img
                    src={iconUrl}
                    alt=""
                    loading="lazy"
                    className="h-4 w-4 rounded-sm object-cover"
                  />
                ) : (
                  <SocialPlatformIcon platform={p.key} />
                );
                return isHttpUrl(value) ? (
                  <a
                    key={p.key}
                    href={value}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-xs transition hover:bg-muted"
                  >
                    {icon}
                    {p.label}
                  </a>
                ) : (
                  <span
                    key={p.key}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-xs"
                  >
                    {icon}
                    {p.label}：{value}
                  </span>
                );
              })}
              {customLinks.map((link, i) => {
                const iconUrl = getProfileMediaPublicUrl(link.icon ?? null);
                return (
                  <a
                    key={`custom-${i}`}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-xs transition hover:bg-muted"
                  >
                    {iconUrl && (
                      // eslint-disable-next-line @next/next/no-img-element -- public bucket 網址,無法用 next/image 白名單網域
                      <img
                        src={iconUrl}
                        alt=""
                        loading="lazy"
                        className="h-4 w-4 rounded-sm object-cover"
                      />
                    )}
                    {link.label}
                  </a>
                );
              })}
            </div>
          );
        })()}

        <div className="mt-10 flex items-center justify-between">
          <h2 className="text-lg font-semibold">動態</h2>
          {(recentPosts.length > POSTS_PREVIEW_LIMIT || hasMorePosts) && (
            <Link href={`/u/${username}/posts`} className="text-sm underline">
              查看全部 →
            </Link>
          )}
        </div>
        <div className="mt-4">
          <ProfilePostsList
            authorId={profile.id}
            initialPosts={recentPosts.slice(0, POSTS_PREVIEW_LIMIT)}
            initialHasMore={false}
            initialImages={postImages}
            viewerId={currentUser?.id}
            emptyMessage="還沒有發布任何動態。"
          />
        </div>

        {featuredWorld && (
          <div className="mt-8">
            <h2 className="text-lg font-semibold">精選世界觀</h2>
            {featuredWorld.viewer_can_view ? (
              <Link href={`/worlds/${featuredWorld.slug}`} className="mt-3 block">
                <WorldHero
                  name={featuredWorld.name}
                  tagline={featuredWorld.tagline}
                  bannerUrl={featuredWorld.bannerUrl}
                  iconUrl={featuredWorld.iconUrl}
                />
              </Link>
            ) : (
              <div className="mt-3">
                <WorldHero
                  name={featuredWorld.name}
                  tagline={featuredWorld.tagline}
                  bannerUrl={featuredWorld.bannerUrl}
                  iconUrl={featuredWorld.iconUrl}
                />
                <p className="mt-1 text-xs text-muted-foreground">私人世界觀,你目前看不到內容</p>
              </div>
            )}
          </div>
        )}

        <div className="mt-10 grid gap-8 sm:grid-cols-2">
          <div>
            <h2 className="text-lg font-semibold">追蹤者 ({followerProfiles.length})</h2>
            {followerProfiles.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">目前還沒有人追蹤。</p>
            ) : (
              <div className="mt-3 flex flex-col gap-2">
                {followerProfiles.map((p) => (
                  <FollowListCard key={p.id} profile={p} />
                ))}
              </div>
            )}
          </div>

          <div>
            <h2 className="text-lg font-semibold">追蹤中 ({followingProfiles.length})</h2>
            {followingProfiles.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">還沒有追蹤任何人。</p>
            ) : (
              <div className="mt-3 flex flex-col gap-2">
                {followingProfiles.map((p) => (
                  <FollowListCard
                    key={p.id}
                    profile={p}
                    action={
                      isOwnProfile ? (
                        <UnfollowButton followeeId={p.id} username={username} />
                      ) : undefined
                    }
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="mt-10 flex items-center justify-between">
          <h2 className="text-lg font-semibold">參加的企劃</h2>
          {worldCards.length > WORLD_CARDS_PREVIEW_LIMIT && (
            <Link href={`/u/${username}/worlds`} className="text-sm underline">
              查看全部 →
            </Link>
          )}
        </div>
        <ProfileMotionGrid className="mt-4 grid gap-3 sm:grid-cols-2">
          {worldCards.slice(0, WORLD_CARDS_PREVIEW_LIMIT).map((w) => (
            <ProfileMotionCard key={w.world_id}>
              <WorldCard
                slug={w.slug}
                name={w.name}
                tagline={w.tagline}
                bannerUrl={w.bannerUrl}
                iconUrl={w.iconUrl}
                badge={w.is_owner ? "主辦" : w.role}
                viewable={w.viewer_can_view}
              />
            </ProfileMotionCard>
          ))}
          {worldCards.length === 0 && (
            <p className="text-sm text-muted-foreground">
              目前沒有公開的參加紀錄。
            </p>
          )}
        </ProfileMotionGrid>

        {personaCards.length > 0 && (
          <>
            <h2 className="mt-10 text-lg font-semibold">PC</h2>
            <div className="hidden w-full lg:block">
              <FeatureShowcase slides={personaSlides} label="PC 角色身分" />
            </div>
            <ProfileMotionGrid className="mt-4 grid gap-4 sm:grid-cols-2 lg:hidden">
              {personaCards.map((p) => (
                <ProfileMotionCard
                  key={p.id}
                  className="flex gap-3 rounded-lg border border-border bg-surface p-4"
                >
                  <Link href={`/u/${username}/personas/${p.id}`} className="shrink-0">
                    {p.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- public bucket 網址,無法用 next/image 白名單網域
                      <img
                        src={p.avatarUrl}
                        alt={p.name}
                        className="h-14 w-14 rounded-full border border-border object-cover"
                      />
                    ) : (
                      <div className="h-14 w-14 rounded-full border border-border bg-muted" />
                    )}
                  </Link>
                  <div>
                    <Link
                      href={`/u/${username}/personas/${p.id}`}
                      className="font-medium hover:underline"
                    >
                      {p.name}
                    </Link>
                    {p.tagline && (
                      <p className="mt-0.5 text-sm italic text-muted-foreground">
                        「{p.tagline}」
                      </p>
                    )}
                    {p.fields.length > 0 && (
                      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs">
                        {p.fields.map((f, i) => (
                          <div key={i} className="flex gap-1">
                            <dt className="text-muted-foreground">{f.label}</dt>
                            <dd>{f.value}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    {p.bio && (
                      <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
                        {p.bio}
                      </p>
                    )}
                    <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      {p.links.map((link, i) => (
                        <li key={i}>
                          <Link
                            href={`/worlds/${link.worldSlug}/nodes/${link.nodeSlug}`}
                            className="hover:underline"
                          >
                            {link.worldName} ·{link.title}
                            {link.status === "pending" && "(未正式過審)"}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                </ProfileMotionCard>
              ))}
            </ProfileMotionGrid>
          </>
        )}

        {standalonePcLinks.length > 0 && (
          <>
            <h2 className="mt-10 text-lg font-semibold">獨立 PC</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              還沒有歸類到跨世界觀角色身分的 PC。
            </p>
            <ul className="mt-4 flex flex-col gap-2">
              {standalonePcLinks.map((link) => (
                <li key={link.nodeId}>
                  <Link
                    href={`/worlds/${link.worldSlug}/nodes/${link.nodeSlug}`}
                    className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface px-4 py-3 transition hover:border-primary/50"
                  >
                    <span className="font-medium">{link.title}</span>
                    <span className="text-xs text-muted-foreground">{link.worldName}</span>
                    {link.status === "pending" && (
                      <span className="rounded-full bg-badge-pending-bg px-2 py-0.5 text-xs text-badge-pending-fg">
                        未正式過審
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </main>
    </div>
  );
}
