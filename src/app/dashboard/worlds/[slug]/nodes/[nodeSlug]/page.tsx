import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { requireUser } from "@/lib/dal";
import { WorldEndedNotice } from "@/components/WorldEndedNotice";
import { getWorldDeadline } from "@/lib/worldDeadline";
import { createClient } from "@/lib/supabase/server";
import { findRedirectedNodeSlug } from "@/lib/nodeSlugRedirect";
import { getAttachmentSignedUrls } from "@/lib/attachments";
import { deleteNode, resubmitNode } from "@/lib/actions/nodes";
import { fetchReviewChanges } from "@/lib/reviewChanges";
import { formatTaipeiDateTime } from "@/lib/taipeiTime";
import { ReviewChangesView } from "@/components/ReviewChangesView";
import { NodeReviewForm } from "./NodeReviewForm";
import { ConvertToCharacterForm } from "./ConvertToCharacterForm";
import { EditNodeForm } from "./EditNodeForm";
import { NodeUsageForm } from "./NodeUsageForm";
import { NodeUsageBadge } from "@/components/NodeUsageBadge";
import { VisibilityBadge } from "@/components/VisibilityBadge";
import { VisibilityControl } from "@/components/VisibilityControl";
import { visibilityOptions, type ContentVisibility } from "@/lib/contentVisibility";
import { fetchNodeVisibility } from "@/lib/contentVisibilityQuery";
import { deriveNodeUsage } from "@/lib/nodeUsage";
import {
  assigneeCanEditContent,
  deriveWorldType,
  membersCanEditNonCharacterNode,
} from "@/lib/worldType";
import { fetchNodeAssignments } from "@/lib/nodeAssignmentQuery";
import { WikiLinkContent } from "./WikiLinkContent";
import { AttachmentsSection, type AttachmentItem } from "./AttachmentsSection";
import { NodeStagePanel } from "./NodeStagePanel";
import { NodeAssignmentPanel } from "./NodeAssignmentPanel";
import { CharacterPersonaForm } from "./CharacterPersonaForm";
import { CharacterFieldsForm, CharacterFieldsDisplay } from "./CharacterFieldsForm";
import { CategoryFieldsForm, CategoryFieldsDisplay } from "./CategoryFieldsForm";
import { NodeSectionsEditor } from "./NodeSectionsEditor";
import { CharacterTimelineEditor } from "./CharacterTimelineEditor";
import { CharacterTimelineDisplay } from "./CharacterTimelineDisplay";
import { NodeMediaUpload } from "./NodeMediaUpload";
import { NodeHero } from "./NodeHero";
import { ReportForm } from "@/components/ReportForm";
import { NODE_TYPE_LABEL, NODE_STATUS_LABEL } from "@/lib/nodeTypeLabels";
import { getNodeMediaSignedUrls } from "@/lib/nodeMedia";
import { unwrapRelation } from "@/lib/unwrapRelation";
import {
  fetchCharacterTimelineEvents,
  fetchCharacterParticipantChapters,
  fetchCharacterApprovedSubmissions,
} from "@/lib/storyTimeline";
import { CharacterSharedChapters } from "@/components/CharacterSharedChapters";

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/worlds/[slug]/nodes/[nodeSlug]">): Promise<Metadata> {
  const { slug, nodeSlug } = await params;
  const supabase = await createClient();
  const { data: world } = await supabase
    .from("worlds")
    .select("id, name")
    .eq("slug", slug)
    .maybeSingle();
  if (!world) return {};
  const { data: node } = await supabase
    .from("nodes")
    .select("title")
    .eq("world_id", world.id)
    .eq("slug", nodeSlug)
    .maybeSingle();
  if (!node) return {};
  return { title: `${node.title} ｜ ${world.name}` };
}

export default async function NodeDetailPage({
  params,
}: PageProps<"/dashboard/worlds/[slug]/nodes/[nodeSlug]">) {
  const { slug, nodeSlug } = await params;
  const user = await requireUser();
  const supabase = await createClient();

  const { data: world } = await supabase
    .from("worlds")
    .select(
      "id, slug, name, is_solo, pc_auto_approve, npc_auto_approve, member_items_open, unofficial_auto_publish",
    )
    .eq("slug", slug)
    .maybeSingle();
  if (!world) notFound();

  const { data: node } = await supabase
    .from("nodes")
    .select(
      "id, title, slug, node_type, content, status, edit_mode, is_placeholder, creator_id, category_id, image_path, review_note, reviewed_at, submitted_at, completed_by, is_official, usage_permission, characters(character_type, owner_id, persona_id, avatar_path, illustration_path, profiles(display_name, username))",
    )
    .eq("world_id", world.id)
    .eq("slug", nodeSlug)
    .maybeSingle();
  if (!node) {
    const newSlug = await findRedirectedNodeSlug(supabase, world.id, nodeSlug);
    if (newSlug) permanentRedirect(`/dashboard/worlds/${world.slug}/nodes/${newSlug}`);
    notFound();
  }

  // 分開查:資料庫還沒加上這個欄位時,只是沒有這個功能,頁面照常顯示。
  const { data: requestRow, error: requestError } = await supabase
    .from("nodes")
    .select("change_request")
    .eq("id", node.id)
    .maybeSingle();
  const changeRequest = requestRow?.change_request ?? null;
  const nodeVisibility = await fetchNodeVisibility(supabase, node.id, true);
  const deadline = await getWorldDeadline(supabase, world.id);
  const assignments = world.is_solo
    ? null
    : await fetchNodeAssignments(supabase, node.id, user.id);

  const character = unwrapRelation(node.characters);
  const characterOwner = character?.owner_id
    ? unwrapRelation(character.profiles)
    : null;
  const isPersonaOwner =
    character?.character_type === "pc" && character.owner_id === user.id;

  const [
    { data: isStaff },
    { data: isMember },
    { data: creatorIsStaff },
    { data: revisions },
    { data: outboundLinks },
    { data: attachments },
    { data: personas },
    { data: sections },
    { data: characterFieldDefs },
    { data: characterFieldValues },
    { data: categories },
    { data: categoryFieldDefs },
    { data: categoryFieldValues },
    { data: usageGrants },
  ] = await Promise.all([
    supabase.rpc("is_world_staff", { p_world_id: world.id }),
    supabase.rpc("is_world_member", { p_world_id: world.id }),
    supabase.rpc("creator_is_world_staff", {
      p_creator_id: node.creator_id,
      p_world_id: world.id,
    }),
    supabase
      .from("node_revisions")
      .select("id, title, editor_id, created_at")
      .eq("node_id", node.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("wikilinks")
      .select(
        "raw_text, target:nodes!wikilinks_target_node_id_fkey(slug, is_placeholder)",
      )
      .eq("source_node_id", node.id),
    supabase
      .from("node_attachments")
      .select(
        "id, file_name, file_size, kind, storage_path, is_spoiler, created_at, profiles(display_name, username)",
      )
      .eq("node_id", node.id)
      .order("created_at", { ascending: false }),
    isPersonaOwner
      ? supabase
          .from("character_personas")
          .select("id, name")
          .eq("owner_id", user.id)
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: null }),
    supabase
      .from("node_sections")
      .select("id, title, content, is_spoiler")
      .eq("node_id", node.id)
      .order("order_index", { ascending: true }),
    node.node_type === "character"
      ? supabase
          .from("world_character_fields")
          .select(
            "id, label, character_type, field_type, options, range_min, range_max, range_step",
          )
          .eq("world_id", world.id)
          .order("order_index", { ascending: true })
      : Promise.resolve({ data: null }),
    node.node_type === "character"
      ? supabase
          .from("character_field_values")
          .select("field_id, value")
          .eq("node_id", node.id)
      : Promise.resolve({ data: null }),
    supabase
      .from("world_content_categories")
      .select("id, name, accepts_submissions, parent_id")
      .eq("world_id", world.id)
      .order("order_index", { ascending: true }),
    node.category_id
      ? supabase
          .from("world_category_fields")
          .select(
            "id, label, is_required, field_type, options, range_min, range_max, range_step",
          )
          .eq("category_id", node.category_id)
          .order("order_index", { ascending: true })
      : Promise.resolve({ data: null }),
    node.category_id
      ? supabase
          .from("category_field_values")
          .select("field_id, value")
          .eq("node_id", node.id)
      : Promise.resolve({ data: null }),
    // RLS 只讓建立者/主辦/編輯看到完整名單,其他人只看得到自己那筆。
    supabase
      .from("node_usage_grants")
      .select("user_id, profiles(display_name, username)")
      .eq("node_id", node.id)
      .order("created_at", { ascending: true }),
  ]);

  const timelineEvents =
    node.node_type === "character"
      ? await fetchCharacterTimelineEvents(supabase, node.id)
      : [];
  const participantChapters =
    node.node_type === "character"
      ? await fetchCharacterParticipantChapters(supabase, node.id)
      : [];
  const approvedSubmissions =
    node.node_type === "character"
      ? await fetchCharacterApprovedSubmissions(supabase, node.id)
      : [];

  // 一般成員只能改選開放投稿的分類,或是節點目前已經掛著的那個分類
  // (即使那個分類後來被關閉,也不會因此把選項憑空拿掉、逼他們選別的)。
  const selectableCategories = (categories ?? []).filter(
    (c) => c.accepts_submissions || isStaff || c.id === node.category_id,
  );

  const valueByFieldId = new Map(
    (characterFieldValues ?? []).map((v) => [v.field_id, v.value]),
  );
  // 共用欄位(character_type 是 NULL)兩邊都出現,'pc'/'npc' 只在對應類型出現。
  const characterFields = (characterFieldDefs ?? [])
    .filter(
      (f) => f.character_type === null || f.character_type === character?.character_type,
    )
    .map((f) => ({
      id: f.id,
      label: f.label,
      value: valueByFieldId.get(f.id) ?? "",
      fieldType: f.field_type,
      options: f.options,
      rangeMin: f.range_min,
      rangeMax: f.range_max,
      rangeStep: f.range_step,
    }));

  const valueByCategoryFieldId = new Map(
    (categoryFieldValues ?? []).map((v) => [v.field_id, v.value]),
  );
  const categoryFields = (categoryFieldDefs ?? []).map((f) => ({
    id: f.id,
    label: f.label,
    isRequired: f.is_required,
    value: valueByCategoryFieldId.get(f.id) ?? "",
    fieldType: f.field_type,
    options: f.options,
    rangeMin: f.range_min,
    rangeMax: f.range_max,
    rangeStep: f.range_step,
  }));

  const wikiLinkMap = new Map(
    (outboundLinks ?? []).flatMap((link) => {
      const target = unwrapRelation(link.target);
      // 看不到的條目查不到 target,不放進 Map,畫面只顯示文字。
      return target
        ? [[link.raw_text, { slug: target.slug, isPlaceholder: target.is_placeholder }] as const]
        : [];
    }),
  );

  const isCreator = node.creator_id === user.id;
  // staff「不管是誰建的都能改/刪」這個豁免,只適用在建立者自己也是
  // staff(admin/editor)的節點——一般 member 建立的節點,staff 只能審核
  // (核准/駁回/打回審核中),不能直接改內容或直接刪除。
  // Paro 只開放一般成員編輯角色,其他條目鎖住(見 guard_node_world_type)。
  const memberLocked =
    !isStaff &&
    node.node_type !== "character" &&
    !membersCanEditNonCharacterNode(world, node, user.id);
  const isAssignee = assignments?.isAssignee ?? false;
  // 企劃到期後一般成員只能瀏覽(見資料庫的 guard_world_ended)。
  const isClosed = Boolean(deadline?.hasEnded) && !isStaff;
  const assignedByStaff = assignments?.assignedByStaff ?? false;
  const couldEdit =
    (!memberLocked &&
      (isCreator ||
        (node.edit_mode === "collaborative" && Boolean(isMember)) ||
        (Boolean(isStaff) && Boolean(creatorIsStaff)))) ||
    (isAssignee && (Boolean(isStaff) || assigneeCanEditContent(world, node, assignedByStaff)));
  const canEdit = couldEdit && !isClosed;
  // 佔位條目只有建立者、主辦/編輯與被指派的人能轉換成角色,資料庫也有同樣的
  // 防護(guard_character_node、guard_node_ownership)。Paro 的建立者雖然不能
  // 補完其他類型,還是可以轉換。
  const canConvert = !isClosed && node.is_placeholder && (isCreator || Boolean(isStaff) || isAssignee);
  const canConvertOnly = !canEdit && canConvert;

  const ownsNode = isCreator || character?.owner_id === user.id;
  function partAccess(id: string) {
    const part = nodeVisibility?.parts.get(id);
    if (!part) return undefined;
    return {
      visibility: part.visibility,
      viewers: part.viewers,
      // 這個功能上線前的區塊沒有記錄作者,視為條目建立者寫的。
      isAuthor: part.authorId ? part.authorId === user.id : ownsNode,
    };
  }
  let createVisibilities: ContentVisibility[] = [];
  if (nodeVisibility && canEdit) {
    createVisibilities = visibilityOptions({
      current: "public",
      isAuthor: true,
      isStaff: Boolean(isStaff),
      isSolo: world.is_solo,
    });
  } else if (nodeVisibility && isStaff && !node.is_placeholder) {
    // 主辦/編輯不能改別人的內容,但可以加上祕密區塊。
    createVisibilities = ["staff", "selected"];
  }

  const usage = deriveNodeUsage(node, world);
  const grantees = (usageGrants ?? []).map((g) => {
    const profile = unwrapRelation(g.profiles);
    return { id: g.user_id, name: profile?.display_name || profile?.username || "未知玩家" };
  });
  const canDelete =
    (Boolean(isStaff) && Boolean(creatorIsStaff)) ||
    (isCreator && (node.status === "pending" || changeRequest !== null));
  // 補完者(佔位條目是他補完的)跟編輯者一樣,可以看到駁回提示並重新送審。
  // 對應資料庫的 guard_node_review_fields() 與 is_node_assignee() 的補完規則。
  const isCompleter = node.completed_by === user.id;
  // 角色的擁有者(玩家)可以看到被駁回的角色與審核意見,但不能重新送審。
  const isCharacterOwner = Boolean(character?.owner_id) && character?.owner_id === user.id;
  const canResubmit =
    !isClosed &&
    (isCreator || isAssignee || (isCompleter && !memberLocked)) &&
    node.status === "rejected" &&
    changeRequest !== "delete" &&
    !node.is_placeholder;
  // 讀不到時要講明,不能讓審核的人以為沒有更動。
  const reviewChanges =
    isStaff && !node.is_placeholder
      ? await fetchReviewChanges(supabase, node).catch(() => "error" as const)
      : null;
  const canRequestChange =
    !requestError &&
    Boolean(isStaff) &&
    !isCreator &&
    !world.is_solo &&
    !node.is_placeholder &&
    usage.kind === "unofficial";

  const [attachmentUrlMap, nodeMediaUrlMap] = await Promise.all([
    getAttachmentSignedUrls(
      (attachments ?? []).map((a) => ({
        storagePath: a.storage_path,
        download: a.kind === "file" ? a.file_name : undefined,
      })),
    ),
    getNodeMediaSignedUrls([
      node.image_path,
      character?.avatar_path,
      character?.illustration_path,
      ...timelineEvents.map((e) => e.image_path),
    ]),
  ]);

  const attachmentItems: AttachmentItem[] = (attachments ?? []).map((a) => {
    const uploader = unwrapRelation(a.profiles);
    return {
      id: a.id,
      fileName: a.file_name,
      fileSize: a.file_size,
      kind: a.kind,
      url: attachmentUrlMap.get(a.storage_path) ?? "",
      uploaderLabel:
        uploader?.display_name || uploader?.username || "未知玩家",
      createdAt: a.created_at,
      isSpoiler: a.is_spoiler,
      access: partAccess(a.id),
    };
  });
  const imageMap = new Map(
    attachmentItems
      .filter((a) => a.kind === "image")
      .map((a) => [
        a.id,
        { url: a.url, fileName: a.fileName, isSpoiler: a.isSpoiler },
      ]),
  );

  const nodeImageUrl = node.image_path ? (nodeMediaUrlMap.get(node.image_path) ?? null) : null;
  const characterAvatarUrl = character?.avatar_path
    ? (nodeMediaUrlMap.get(character.avatar_path) ?? null)
    : null;
  const characterIllustrationUrl = character?.illustration_path
    ? (nodeMediaUrlMap.get(character.illustration_path) ?? null)
    : null;

  const timelineEventItems = timelineEvents.map((e) => ({
    id: e.id,
    label: e.label,
    description: e.description,
    content: e.content,
    imageUrl: e.image_path ? (nodeMediaUrlMap.get(e.image_path) ?? null) : null,
    isSpoiler: e.is_spoiler,
    worldYear: e.world_year,
    worldYearMonth: e.world_year_month,
    worldYearDay: e.world_year_day,
  }));

  const approvedSubmissionByChapter = new Map(
    approvedSubmissions.map((s) => [s.chapter_id, s.content]),
  );
  const sharedChapterItems = participantChapters.map((c) => ({
    id: c.id,
    title: c.title,
    description: c.description,
    yearStart: c.year_start,
    yearStartMonth: c.year_start_month,
    yearStartDay: c.year_start_day,
    yearEnd: c.year_end,
    yearEndMonth: c.year_end_month,
    yearEndDay: c.year_end_day,
    href: `/dashboard/worlds/${world.slug}/story/chapters/${c.id}`,
    submissionContent: approvedSubmissionByChapter.get(c.id) ?? null,
  }));

  const category = categories?.find((c) => c.id === node.category_id);
  const extraBadges =
    !world.is_solo ||
    node.status !== "approved" ||
    node.is_placeholder ||
    (nodeVisibility && nodeVisibility.node.visibility !== "public") ? (
      <>
        {!world.is_solo && !node.is_placeholder && <NodeUsageBadge usage={usage} />}
        {nodeVisibility && (
          <VisibilityBadge visibility={nodeVisibility.node.visibility} isSolo={world.is_solo} />
        )}
        {node.status !== "approved" && (
          <span
            className={
              node.status === "rejected"
                ? "rounded-full bg-badge-danger-bg px-2 py-0.5 text-xs text-badge-danger-fg"
                : "rounded-full bg-badge-pending-bg px-2 py-0.5 text-xs text-badge-pending-fg"
            }
          >
            {NODE_STATUS_LABEL[node.status]}
          </span>
        )}
        {node.is_placeholder && (
          <span className="rounded-full bg-badge-neutral-bg px-2 py-0.5 text-xs text-badge-neutral-fg">
            WikiLink 自動建立的待撰寫條目
          </span>
        )}
      </>
    ) : undefined;

  const isCharacter = node.node_type === "character" && character;
  const heroProps = {
    name: node.title,
    characterType: isCharacter ? character.character_type : null,
    extraBadges,
    nodeTypeLabel: `${NODE_TYPE_LABEL[node.node_type]} ・${
      node.edit_mode === "collaborative"
        ? "開放共筆"
        : isAssignee && !isCreator
          ? "你已獲得編輯權限"
          : "僅自己可改"
    }`,
    categoryName: category?.name ?? null,
    ownerLabel:
      isCharacter && character.character_type === "pc"
        ? characterOwner?.display_name ||
          characterOwner?.username ||
          "未知玩家"
        : null,
    avatarUrl: isCharacter ? characterAvatarUrl : null,
    coverUrl: nodeImageUrl,
    // 編輯者在下面的表單就看得到內文,橫幅不用重複顯示引言。
    quote: !canEdit && node.content ? (
      <blockquote className="mt-4 border-l-4 border-border pl-4 text-muted-foreground">
        <WikiLinkContent
          content={node.content}
          basePath={`/dashboard/worlds/${world.slug}/nodes`}
          links={wikiLinkMap}
          images={imageMap}
        />
      </blockquote>
    ) : null,
  };

  return (
    <div className="max-w-2xl lg:max-w-7xl">
      <div className="flex items-center justify-between gap-2">
        <Link
          href={`/dashboard/worlds/${world.slug}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← 返回世界觀
        </Link>
        <Link
          href={`/worlds/${world.slug}/nodes/${node.slug}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          公開頁面 →
        </Link>
      </div>

      <div className="mt-2">
        <NodeHero {...heroProps} />
      </div>

      <div className="mt-6 lg:flex lg:items-start lg:gap-8">
        <div className="lg:w-72 lg:shrink-0">
          {canEdit && (
            <div className="mt-4 flex flex-wrap gap-6 lg:flex-col lg:items-center">
              <NodeMediaUpload
                kind="image"
                label={node.node_type === "character" ? "封面" : "代表圖"}
                nodeId={node.id}
                worldSlug={world.slug}
                nodeSlug={node.slug}
                imageUrl={nodeImageUrl}
                isCharacter={node.node_type === "character"}
                previewClassName="h-32 w-32 rounded-lg border border-border object-cover"
              />
              {node.node_type === "character" && (
                <>
                  <NodeMediaUpload
                    kind="avatar"
                    label="頭貼"
                    nodeId={node.id}
                    worldSlug={world.slug}
                    nodeSlug={node.slug}
                    imageUrl={characterAvatarUrl}
                    previewClassName="h-32 w-32 rounded-full border border-border object-cover"
                  />
                  <NodeMediaUpload
                    kind="illustration"
                    label="立繪"
                    nodeId={node.id}
                    worldSlug={world.slug}
                    nodeSlug={node.slug}
                    imageUrl={characterIllustrationUrl}
                    previewClassName="h-56 w-auto rounded-lg border border-border object-cover"
                  />
                </>
              )}
            </div>
          )}

          {node.node_type === "character" &&
            (canEdit ? (
              <CharacterFieldsForm
                nodeId={node.id}
                worldSlug={world.slug}
                fields={characterFields}
              />
            ) : (
              <CharacterFieldsDisplay
                fields={characterFields}
                basePath={`/dashboard/worlds/${world.slug}/nodes`}
                wikiLinkMap={wikiLinkMap}
              />
            ))}

          {node.node_type === "character" && characterIllustrationUrl && (
            <div className="mt-4 flex flex-col items-center gap-1">
              <span className="text-xs text-muted-foreground">立繪</span>
              {/* eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域 */}
              <img
                src={characterIllustrationUrl}
                alt=""
                className="w-full rounded-lg border border-border"
              />
            </div>
          )}
        </div>

        <div className="mt-4 lg:mt-0 lg:min-w-0 lg:flex-1">
          {couldEdit && isClosed && <WorldEndedNotice />}

          {isPersonaOwner && !isClosed && (
            <CharacterPersonaForm
              nodeId={node.id}
              worldSlug={world.slug}
              nodeSlug={node.slug}
              currentPersonaId={character?.persona_id ?? null}
              personas={personas ?? []}
            />
          )}

          {(isCreator || isStaff || isAssignee || isCompleter || isCharacterOwner) &&
            node.status === "rejected" && (
            <div className="mt-4 rounded-lg border border-danger bg-surface p-3 text-sm">
              <p className="font-medium text-danger">
                {changeRequest === "modify"
                  ? "主辦/編輯要求修改這個條目"
                  : changeRequest === "delete"
                    ? "主辦/編輯要求刪除這個條目"
                    : "主辦/編輯駁回了這個條目"}
              </p>
              <p className="mt-1 text-muted-foreground">
                目前只有建立者、補完的人、角色的擁有者、主辦/編輯和負責填寫的人看得到。
                {changeRequest !== "delete" && !isClosed && "改完並儲存後,按「重新送審」,主辦確認後才會公開。"}
              </p>
              {canResubmit && (
                <form action={resubmitNode.bind(null, node.id, world.slug, node.slug)}>
                  <button className="mt-2 rounded-lg bg-primary px-3 py-1.5 text-primary-foreground hover:bg-primary-hover">
                    重新送審
                  </button>
                </form>
              )}
            </div>
          )}

          {(isCreator || isStaff || isAssignee || isCompleter || isCharacterOwner) &&
            node.review_note && (
            <p className="mt-4 rounded-lg border border-border bg-surface p-3 text-sm">
              <span className="font-medium">審核意見:</span> {node.review_note}
            </p>
          )}

          {reviewChanges === "error" ? (
            <p className="mt-4 text-sm text-danger">讀不到上次審核後的更動,請重新整理。</p>
          ) : (
            reviewChanges &&
            (node.status === "pending" || reviewChanges.title || reviewChanges.content) && (
              <div className="mt-4">
                <ReviewChangesView changes={reviewChanges} />
              </div>
            )
          )}

          {isStaff && (
            <NodeReviewForm
              nodeId={node.id}
              worldSlug={world.slug}
              nodeSlug={node.slug}
              status={node.status}
              existingNote={node.review_note}
              isPlaceholder={node.is_placeholder}
              canRequestChange={canRequestChange}
            />
          )}

          {assignments && !isClosed && (
            <NodeAssignmentPanel
              target={{ nodeId: node.id, worldSlug: world.slug, nodeSlug: node.slug }}
              assignments={assignments}
              isStaff={Boolean(isStaff)}
              // 角色不開放申請。待撰寫的條目就算能編輯,也要被指派才能轉換成角色。
              canRequest={
                Boolean(isMember) &&
                node.node_type !== "character" &&
                node.status !== "rejected" &&
                (node.is_placeholder || !canEdit)
              }
              isPlaceholder={node.is_placeholder}
              convertOnly={
                !isStaff && !assigneeCanEditContent(world, node, false)
              }
            />
          )}

          {!node.is_placeholder && (
            <NodeUsageForm
              nodeId={node.id}
              worldSlug={world.slug}
              nodeSlug={node.slug}
              usage={usage}
              canSetOfficial={
                Boolean(isStaff) &&
                !world.is_solo &&
                (Boolean(creatorIsStaff) || usage.kind === "official")
              }
              canSetPermission={isCreator}
              viewerIsGranted={grantees.some((g) => g.id === user.id)}
              grantees={grantees}
            />
          )}

          {nodeVisibility && (ownsNode || isStaff) && (
            <section className="mt-4 rounded-lg border border-border bg-surface p-4">
              <VisibilityControl
                target={{
                  kind: "node",
                  id: node.id,
                  nodeId: node.id,
                  worldSlug: world.slug,
                  nodeSlug: node.slug,
                }}
                visibility={nodeVisibility.node.visibility}
                viewers={nodeVisibility.node.viewers}
                isAuthor={ownsNode}
                isStaff={Boolean(isStaff)}
                isSolo={world.is_solo}
              />
            </section>
          )}

          {nodeVisibility && (
            <NodeStagePanel
              world={{ id: world.id, slug: world.slug, isSolo: world.is_solo }}
              node={{ id: node.id, slug: node.slug }}
              isStaff={Boolean(isStaff)}
              contents={[
                { kind: "node", id: node.id, label: "整個條目", isAuthor: ownsNode },
                ...(sections ?? []).map((s) => ({
                  kind: "section" as const,
                  id: s.id,
                  label: `區塊:${s.title || "未命名"}`,
                  isAuthor: partAccess(s.id)?.isAuthor ?? false,
                })),
                ...(attachments ?? []).map((a) => ({
                  kind: "attachment" as const,
                  id: a.id,
                  label: `附件:${a.file_name}`,
                  isAuthor: partAccess(a.id)?.isAuthor ?? false,
                })),
              ]}
            />
          )}

          {canConvertOnly && (
            <div className="mt-4 text-sm">
              <p className="text-muted-foreground">
                這是待撰寫的條目。Paro 世界觀的一般成員只能把它轉換成角色,其他類型由主辦/編輯補完。
              </p>
              <ConvertToCharacterForm
                nodeId={node.id}
                worldSlug={world.slug}
                nodeSlug={node.slug}
              />
            </div>
          )}

          {canEdit && (
            <div className="mt-6">
              <EditNodeForm
                nodeId={node.id}
                worldSlug={world.slug}
                nodeSlug={node.slug}
                title={node.title}
                content={node.content}
                isPlaceholder={node.is_placeholder}
                canConvert={canConvert}
                nodeType={node.node_type}
                categories={selectableCategories}
                currentCategoryId={node.category_id}
                isStaff={Boolean(isStaff)}
                canCreateItems={
                  Boolean(isStaff) ||
                  (deriveWorldType(world) === "paro"
                    ? world.unofficial_auto_publish || assignedByStaff
                    : world.member_items_open)
                }
              />
            </div>
          )}

          {canEdit ? (
            <CategoryFieldsForm
              nodeId={node.id}
              worldSlug={world.slug}
              fields={categoryFields}
            />
          ) : (
            <CategoryFieldsDisplay
              fields={categoryFields}
              basePath={`/dashboard/worlds/${world.slug}/nodes`}
              wikiLinkMap={wikiLinkMap}
            />
          )}

          <AttachmentsSection
            nodeId={node.id}
            worldSlug={world.slug}
            nodeSlug={node.slug}
            canEdit={canEdit}
            attachments={attachmentItems}
            isStaff={Boolean(isStaff)}
            isSolo={world.is_solo}
            createVisibilities={canEdit ? createVisibilities : []}
          />

          <NodeSectionsEditor
            nodeId={node.id}
            worldSlug={world.slug}
            nodeSlug={node.slug}
            canEdit={canEdit}
            sections={(sections ?? []).map((s) => ({ ...s, access: partAccess(s.id) }))}
            isStaff={Boolean(isStaff)}
            isSolo={world.is_solo}
            createVisibilities={createVisibilities}
          />

          {node.node_type === "character" && (
            <div className="mt-10">
              <CharacterTimelineDisplay events={timelineEventItems} />
              <CharacterSharedChapters chapters={sharedChapterItems} />
            </div>
          )}

          {node.node_type === "character" && (
            <CharacterTimelineEditor
              nodeId={node.id}
              worldSlug={world.slug}
              nodeSlug={node.slug}
              canEdit={canEdit}
              events={timelineEventItems}
            />
          )}
        </div>
      </div>

      {canDelete && (
        <form
          action={deleteNode.bind(null, node.id, world.slug)}
          className="mt-6"
        >
          <button className="text-sm text-danger underline">
            刪除這個條目
          </button>
        </form>
      )}

      <ReportForm
        targetType="node"
        targetId={node.id}
        redirectPath={`/dashboard/worlds/${world.slug}/nodes/${node.slug}`}
      />

      {/* 舊版本只有能編輯的人讀得到,其他人不用看到一個空的區塊。 */}
      {(canEdit || isStaff) && (
      <section className="mt-10">
        <h2 className="text-lg font-semibold">版本歷史</h2>
        <ul className="mt-3 divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
          {revisions?.map((rev) => (
            <li key={rev.id} className="py-2 text-muted-foreground">
              {formatTaipeiDateTime(rev.created_at)} · {rev.title}
            </li>
          ))}
          {revisions?.length === 0 && (
            <li className="py-2 text-muted-foreground">目前還沒有修改紀錄。</li>
          )}
        </ul>
      </section>
      )}
    </div>
  );
}
