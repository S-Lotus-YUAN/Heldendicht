# Heldendicht 系統架構總覽

> 這份文件整理目前整個系統的路由、資料庫、權限模型、儲存架構與共用程式碼模式,給開發者或其他 LLM 快速掌握全貌用。內容會隨系統演進而過時,發現不一致時以程式碼本身為準。

## 專案簡介

Heldendicht 是一個多世界觀(TRPG/世界觀共筆)協作平台:使用者可以建立「世界觀」,在裡面建立地點/物產/角色等「節點」內容、拉關係線、寫故事時間軸與「副本」章節投稿、發公告與辦活動報名,並支援跨世界觀的角色身分展示。社交面有個人動態(貼文/按讚/留言)、關注動態牆、私訊與群組訊息。正式站部署在 Vercel(`https://heldendicht.vercel.app`)。

**重要:資料庫 schema 不在這個 git repo 裡。** `schema.sql`、`migrations/`、`RLS_POLICIES.md`(記錄每一次資料庫設計決策的原因)存放在專案根目錄的**同層資料夾** `../database`,不進 git 版本控制,而是另外遞交管理。修改資料庫結構時,務必連同那份文件一起更新,不要只改這個 repo 裡的程式碼。

---

## 1. 技術棧

- **Next.js 16.5.3**(App Router)+ **React 19.2.8**——注意這個版本把 `middleware.ts` 改名成 `proxy.ts`,函式也從 `middleware()` 改成 `proxy()`,行為相同
- **Supabase**:`@supabase/supabase-js` + `@supabase/ssr`(cookie-based SSR 認證)。沒有 ORM,直接用型別化的 PostgREST 查詢,型別來自產生出來的 `src/lib/supabase/database.types.ts`
- **Zod v4**:所有 Server Action 的表單驗證(注意 v4 API 用 `{ error: "..." }` 而不是舊版的 `{ message: "..." }`)
- **d3-force**:純伺服器端(無 DOM)計算「故事地圖」的 force-directed graph 排版,固定跑 300 tick 後停止,靜態輸出成 SVG,不是即時互動模擬
- **motion**(v15):個人頁世界觀卡片/角色展示的 stagger 與 hover 動畫、貼文按讚回饋動畫、新手導覽的轉場
- **pinyin-pro**:中文標題轉拼音當節點網址代稱(`src/lib/slug.ts`),避免純中文標題的 slug 看不出對應哪個節點
- **Tailwind CSS v4**、**TypeScript 5**、**ESLint 9**
- **測試**:`npm test` 用 Node 內建的 `node --test` 跑 `src/**/*.test.ts`(只涵蓋純函式 helper);`e2e/smoke.mjs` 是用環境變數帶帳密的 Playwright 登入煙霧測試,預設打正式站
- `server-only` 套件標記 admin client / DAL / 部分 media helper,避免不小心被 Client Component import 進客戶端 bundle 造成 build 失敗

## 2. 路由地圖

### 公開站台(`src/app/(site)/` 群組)

| 路由 | 說明 |
|---|---|
| `/` | 行銷首頁 |
| `/login`、`/signup`、`/forgot-password`、`/reset-password` | 認證流程(signup 走邀請碼制) |
| `/rules` | 站方規則 |
| `/feedback` | 向站務反映意見(要登入才能送出),處理頁在 `/dashboard/admin/feedback` |
| `/staff` | 站方聯絡人個人頁的穩定捷徑(依 `display_name` 查,不怕改 username) |
| `/tools` | 小工具總覽,清單在 `src/lib/tools.ts` |
| `/tools/chat` | 角色對話畫面產生器:對話只存在瀏覽器,用 canvas 畫成 PNG(`src/lib/chatMaker/`)。登入後可帶入自己世界觀的角色,能帶哪些沿用匯出的收錄規則 |
| `/worlds` | 公開世界觀列表 |
| `/worlds/[slug]` | 世界觀首頁(分頁式:總覽/內容目錄/搜尋/近期變更/規則),含公告區與社群連結列 |
| `/worlds/[slug]/directory` | 內容目錄(手機版獨立路由,電腦版是首頁分頁) |
| `/worlds/[slug]/announcements/[announcementId]` | 世界觀公告詳細頁 |
| `/worlds/[slug]/events`、`/events/[eventId]` | 活動報名公告(唯讀,報名/抽籤在後台) |
| `/worlds/[slug]/map` | 唯讀「故事地圖」——節點/關係線/WikiLink 的 force-graph,純 SVG |
| `/worlds/[slug]/worldmap` | 唯讀像素世界地圖 |
| `/worlds/[slug]/nodes/[nodeSlug]` | 公開節點詳細頁 |
| `/worlds/[slug]/relationships/[id]` | 公開關係線詳細頁 |
| `/worlds/[slug]/story`、`/story/chapters/[chapterId]` | 公開故事時間軸 |
| `/u/[username]` | 公開個人頁 |
| `/u/[username]/posts`、`/u/[username]/worlds` | 個人動態完整列表、參加的世界觀完整列表 |
| `/u/[username]/personas/[personaId]` | 跨世界觀角色身分展示頁 |
| `/auth/confirm` | Supabase email/OTP 確認的 route handler |

### 後台(`src/app/dashboard/...`)

認證只靠 `src/proxy.ts` 做「樂觀導向」(未登入導去 `/login`),**真正的權限邊界一律是資料庫 RLS**,不是這層。

| 路由 | 說明 |
|---|---|
| `/dashboard` | 後台首頁(含關注動態/訊息入口、通知鈴鐺、偏好設定) |
| `/dashboard/feed` | 關注動態牆:自己+所有追蹤中的人的貼文依時間混排 |
| `/dashboard/profile` | 個人頁面編輯(暱稱/網址代號/自介/頭貼/橫幅/社群連結含 Discord ID) |
| `/dashboard/profile/personas`、`/posts`、`/worlds`、`/security` | 跨世界觀角色身分、個人動態管理、代表世界觀、改密碼 |
| `/dashboard/force-password-change` | 站務重設密碼後,強制使用者先改密碼 |
| `/dashboard/messages` | 「訊息」收件匣(一對一私訊+群組並列在左側欄) |
| `/dashboard/messages/[userId]` | 一對一私訊對話串 |
| `/dashboard/messages/groups/[groupId]` | 群組訊息對話串(含成員面板、邀請成員、退出群組) |
| `/dashboard/worlds/new` | 建立世界觀 |
| `/dashboard/worlds/[slug]` | 世界觀管理首頁 |
| `/dashboard/worlds/[slug]/settings` | 世界觀設定(含刪除申請) |
| `/dashboard/worlds/[slug]/members` | 成員管理 |
| `/dashboard/worlds/[slug]/categories`、`/categories/[categoryId]/fields` | 內容分類 CRUD + 分類欄位設定 |
| `/dashboard/worlds/[slug]/character-template` | 角色必填欄位 + 補充區塊範本統一設定頁 |
| `/dashboard/worlds/[slug]/characters/new` | 新增角色(手動填 / 貼文字匯入) |
| `/dashboard/worlds/[slug]/nodes/new` | 新增一般節點 |
| `/dashboard/worlds/[slug]/nodes/[nodeSlug]` | 節點編輯頁——全站最大的頁面,整合編輯/審核/附件/分類欄位/角色欄位/時間軸/媒體上傳 |
| `/dashboard/worlds/[slug]/relationships/new`、`/relationships/[id]` | 關係線 CRUD(刪除走請求制) |
| `/dashboard/worlds/[slug]/story`、`/story/chapters/...` | 故事時間軸撰寫 |
| `/dashboard/worlds/[slug]/worldmap`、`/worldmap/layers` | 像素世界地圖(底圖+節點標點,跟上面的 force-graph 地圖是不同概念) |
| `/dashboard/worlds/[slug]/story/chapters/[chapterId]` | 章節編輯,含「副本」參與角色管理、個人/共同投稿與審稿 |
| `/dashboard/worlds/[slug]/events`、`/events/new`、`/events/[eventId]` | 活動報名:建立/編輯(含報名資格條件)、報名、投稿、抽籤 |
| `/dashboard/worlds/[slug]/events/[eventId]/scene` | 劇情場次(視覺小說介面):主持人分幕寫旁白與 NPC,抽中者用角色送台詞、行動、內心話 |
| `/dashboard/worlds/[slug]/reviews` | 節點審核佇列 |
| `/dashboard/worlds/[slug]/reports` | 檢舉列表 |
| `/dashboard/worlds/[slug]/rules` | 世界觀規則 |
| `/dashboard/worlds/[slug]/export` | 匯出世界觀:預覽會收錄與不收錄的內容,並下載 zip |
| `/dashboard/worlds/[slug]/admin`、`/directory`、`/map` | 手機版的管理入口/目錄/地圖路由(電腦版是同頁 client 分頁) |

公告編輯(`WorldAnnouncementsEditor`)直接嵌在世界觀管理首頁,沒有獨立路由。

**站方專用**(`/dashboard/admin` 是集中入口;每個子頁各自再檢查一次 `is_site_admin()` RPC,不只靠 proxy):

| 路由 | 說明 |
|---|---|
| `/dashboard/admin/homepage` | 首頁設定:站台文字、功能卡片輪播、精選世界觀 |
| `/dashboard/admin/users` | 使用者搜尋、停權/解除停權 |
| `/dashboard/admin/worlds` | 全站世界觀列表(含非公開) |
| `/dashboard/admin/reports` | 全站檢舉總覽 |
| `/dashboard/admin/feedback` | 使用者從 `/feedback` 送來的意見反映 |
| `/dashboard/admin/audit-log` | 站務操作紀錄(`staff_actions_log`) |
| `/dashboard/admin/invite-codes`、`/reset-password`、`/rules`、`/world-deletion-requests` | 邀請碼、重設使用者密碼、站方規則、世界觀刪除申請審核 |

## 3. 資料庫 Schema(以領域分組)

### Enum 型別

`site_role`、`world_role`、`membership_status`、`node_type`(含 `unspecified` 給 WikiLink 自動佔位節點)、`node_status`、`edit_mode`、`character_type`、`relationship_status`、`relationship_direction`、`world_deletion_request_status`、`relationship_deletion_request_status`、`note_visibility`、`report_target_type`、`report_status`、`story_scope`、`story_chapter_submission_status`、`attachment_kind`、`notification_type`、`field_input_type`、`world_event_entry_status`

### 依領域分組的資料表

| 領域 | 表 | 重點 |
|---|---|---|
| 使用者/權限 | `profiles`、`invite_codes`、`invite_code_redemptions`、`follows` | 邀請碼註冊制;關注純社交,不影響內容可見度(例外:「僅追蹤者」貼文) |
| 個人動態 | `profile_posts`、`profile_post_attachments`、`profile_post_likes`、`profile_post_comments` | 貼文可設公開/僅追蹤者,內文用 `{{image:<id>}}` 嵌附件圖片 |
| 站台設定 | `site_settings`、`site_feature_cards`、`staff_actions_log` | 首頁文案/功能卡片/精選世界觀;站務操作紀錄只有 site_admin 能寫(`src/lib/staffLog.ts`) |
| 世界觀核心 | `worlds`、`world_deletion_requests`、`world_memberships`、`world_map_layers` | 刪除世界觀一律走請求+站方核准,不能直接刪 |
| 分類欄位系統 | `world_content_categories`、`world_category_fields`、`category_field_values`、`world_character_fields`、`character_field_values`、`world_section_templates`、`site_rule_fields`、`world_rule_fields` | 兩層分類階層;必填/選填欄位;簡答/下拉選單/橫條拉桿三種輸入類型 |
| 節點與內容 | `nodes`(核心多型表)、`node_revisions`、`node_attachments`、`node_sections`、`wikilinks`、`node_slug_redirects` | `wikilinks` 全自動 trigger 維護,含自動建立紅字佔位節點;改代稱後舊網址記在 `node_slug_redirects`,找不到節點時先查這張表再 301 |
| 公告與活動 | `world_announcements`、`announcement_attachments`、`world_events`、`world_event_eligibility_rules`、`world_event_entries` | 活動階段(未開放/報名中/待抽籤/已抽籤)由時間欄位即時算出(`src/lib/worldEvents.ts`),不存狀態欄位;抽籤走 `draw_event_winners()` RPC |
| 劇情場次 | `scene_sessions`、`scene_acts`、`scene_lines` | 一個活動最多一場;只有主持人(世界觀 staff/site_admin)與抽中者看得到,內心話只有本人與主持人看得到;落幕或企劃期限後參與者不能送出(migration 24) |
| 角色系統 | `characters`(1:1 掛在 `nodes` 上,`node_type='character'`)、`character_personas`(跨世界觀身分)、`character_timeline_events` | persona 刪除只解除連結,不刪節點 |
| 關係與社交圖 | `relationships`、`relationship_deletion_requests` | 硬刪除也要走請求+核准 |
| 故事時間軸 | `story_chapters`(`scope` 區分官方/角色個人)、`story_steps`、`story_chapter_participants`、`story_chapter_submissions` | 「副本」章節可指定參與角色,由參與者寫個人或共同投稿,再由 staff 審稿 |
| 個人筆記 | `notes` | 結構上完全隔離,`private` 筆記連 staff/site_admin 都看不到 |
| 社交/通知 | `notifications`、`direct_messages`、`direct_message_attachments` | 通知只由 trigger 寫入;「待審核數量」用即時 RPC 算,不用通知表 |
| 群組訊息 | `message_groups`、`message_group_members`、`group_messages`、`group_message_attachments` | 成員資格由 `is_message_group_member()` 判斷;任何成員都能邀請新成員,退出就是刪掉自己的成員列 |
| 檢舉/審核 | `reports`、`nodes` 上的審核欄位(`status`/`reviewed_by`/`reviewed_at`/`review_note`) | staff 只能核准/駁回會員節點,不能直接改內容 |
| 意見反映 | `site_feedback` | 只有本人和站務看得到;送出後不能改,站務只能改狀態;每人 24 小時最多 10 則(trigger) |

## 4. 權限模型

### 角色概念

- **`site_role`**(`profiles.site_role`):全站層級,`site_admin` / `user`。site_admin 幾乎在每條 policy 都是萬用覆蓋
- **`world_role`**(`world_memberships.role`):世界觀層級,`admin`(主辦)/ `editor`(編輯)/ `member`(一般成員)。程式碼裡「staff」= admin ∪ editor
- **`membership_status`**:`active` / `banned`,被封鎖的成員資格在所有角色檢查裡都會被排除

### 核心 helper functions

都是 `SECURITY DEFINER` + `stable`,並用 `coalesce(..., false)` 包起來避免 NULL 在 guard trigger 裡被誤判成通過:

| 函式 | 用途 |
|---|---|
| `is_site_admin()` | 是否為全站管理員 |
| `world_role(world_id)` | 目前使用者在該世界觀的角色 |
| `is_world_member/staff/admin(world_id)` | 是否為成員/staff/admin |
| `world_is_public(world_id)` | 世界觀是否公開 |
| `can_view_world_content(world_id)` | 內容可見度總閘門:公開世界觀 OR 成員 OR site_admin |
| `can_edit_node(node_id)` | 共用的「能不能編輯這個節點」邏輯——staff/site_admin、建立者本人、(collaborative 模式下的世界觀成員)、或被指派填寫的人;被附件/區塊/時間軸/欄位值等一大票子資源複用 |
| `owns_character(node_id)` | 是否擁有這隻角色(給角色個人時間軸用) |
| `creator_is_world_staff(creator_id, world_id)` | 節點的「建立者」是不是 staff(不是呼叫者)——決定 staff 能不能直接改動另一個 staff 建的節點 |
| `is_message_group_member(group_id)` | 是否為該訊息群組的成員,群組相關四張表的 RLS 共用 |
| `public_world_memberships(user_id)` | 給公開個人頁「參加的世界觀」用,回傳公開世界觀的有效成員資格(本人可在 `profile_hidden_worlds` 逐個隱藏);本人在 `profile_shown_worlds` 逐個勾選的非公開世界觀,本人與關注者也看得到。`profiles.hidden_profile_sections` 隱藏整個區塊時,別人只看得到精選世界觀 |
| `staff_review_summary()` | 即時算出待審核節點數+未結檢舉數,給後台角標用,不是存起來的通知 |

### 世界觀類型與投稿限制

類型是 `is_solo` + `pc_auto_approve` + `npc_auto_approve` 的組合(見 `src/lib/worldType.ts`),限制由 `nodes` 上的 `guard_node_world_type` trigger 把關:

- **企劃**:成員可新增角色與條目,都要審核。物產(`node_type = item`)預設不開放成員新增,由主辦在世界觀設定開啟(`worlds.member_items_open`)
- **期限**(`worlds.ends_at`,選填,企劃與 Paro 可設):過了之後一般成員不能新增或修改內容,staff 不受影響;活動報名照活動自己的截止時間。畫面用 `src/lib/worldDeadline.ts` 即時判斷,真正把關的是各內容資料表的 `guard_world_ended` trigger
- **Paro**:成員只能建立/編輯 PC/NPC,直接生效;其他條目鎖住,只有 staff 能動。例外是 WikiLink 自動建立的空白佔位條目,建立者可以把它轉換成角色。附件、章節等子資源靠 `can_edit_node()` 套用同一條限制
- **個人創作**:只有作者自己,全部直接生效

### 官方/非官方條目

- `nodes.is_official`:官方條目,一般玩家可自由取用。新增時由 `guard_node_usage` trigger 依建立者身分決定(staff 建立的非角色條目為官方);staff 可以切換,但不能把一般成員建立的條目設為官方
- `nodes.usage_permission`:非官方條目的授權,`closed` / `granted` / `open`,只有建立者能改;`granted` 的名單在 `node_usage_grants`
- 授權是給人看的標示,不會擋 WikiLink 或關係線。顯示邏輯在 `src/lib/nodeUsage.ts`,個人創作的世界觀一律當成非官方

### 可見範圍

- `nodes`、`node_sections`、`node_attachments` 各有 `visibility`:`public` / `members` / `selected` / `staff`(由寬到窄)。`selected` 的名單在 `content_view_grants`,只能加世界觀的有效成員
- 由限制型(restrictive)SELECT policy 把關,疊加在原有規則上;子資源靠回頭查 `nodes` 自動跟著隱藏。關係線要兩端條目都看得到才會回傳,`node_revisions` 只有能編輯條目的人讀得到
- 作者與主辦/編輯一律看得到。`staff` 的區塊/附件連條目建立者也看不到(主辦在玩家角色上加祕密用)
- 作者可任意調整;主辦/編輯對別人的內容只能收窄(`guard_*_visibility` trigger)
- 跟「防雷」(`is_spoiler`)是兩件事:防雷看得到但先遮住。標籤與選單邏輯在 `src/lib/contentVisibility.ts`
- 查詢 `nodes`、`wikilinks` 時,另一端可能是讀者看不到的條目,畫面要能處理缺少的節點

### RLS 慣例

- 每張表都開 RLS,policy 命名 `<table>_<動詞>[_限定詞]`
- **SELECT**:內容類表通常是「(未拒絕 AND 可見世界觀) OR 建立者本人 OR staff OR site_admin」;子資源表(附件/區塊/時間軸/欄位值)用 `EXISTS (SELECT 1 FROM nodes WHERE ...)` 子查詢對應到節點的可見度,不重複寫一次判斷邏輯
- **INSERT**:`with check` 要求 `creator_id`/`uploader_id`/`author_id = auth.uid()`,加上角色檢查
- **UPDATE**:內容編輯多半用 `can_edit_node()`;結構性/設定類表用角色判斷;`node_revisions`、`wikilinks` 等表故意不開 UPDATE policy(只能新增)
- **DELETE**:持續收斂——世界觀、關係線的硬刪除已經拿掉,只留請求+核准制,直接 DELETE policy 幾乎不存在
- **RLS 顆粒度不夠時用 trigger 補**:例如 staff 只能改節點的 `status`/`review_note`、不能碰 `title`/`content`(`guard_node_content_by_staff`);世界地圖座標鎖死只有 staff 能動(`guard_node_map_position`);私訊只有 `read_at` 能被收件者改
- **Storage bucket 是唯一不靠 RLS 把關的地方**:私有 bucket 完全沒開 `storage.objects` RLS policy,存取權限寫在 Server Action 裡——先用一般 client 查權限,通過才用 `service_role` client 操作(細節見第 6 節)

## 5. 關鍵設計決策演進

完整版在 `../database/RLS_POLICIES.md`(編號決策,含每次修改的原因跟已驗證情境;migration 編號已經到 046 以後)。下面只列早期比較重要的幾條,後續的公告、活動報名、副本投稿、個人動態、群組訊息、站務操作紀錄(migration 044)、節點代稱轉址(migration 046)等決策請直接看那份文件:

- **#19 權限總體檢**(migration 020):世界觀/關係線刪除都改成請求+核准制;staff 改會員節點只能審核不能直接改內容;staff 不能直接動別人的 PC/NPC
- **#20 分類預設欄位**(舊機制,已被 #24 取代):建立節點自動帶入 `node_sections` 草稿,純預填不驗證
- **#22** 補上「未分類節點」漏洞:一般節點(不含角色)不能建立成未分類
- **#23 角色卡範例值**:整併必填欄位+補充區塊範本成一個後台頁,加範例值做「複製範本」功能
- **#24 分類欄位結構化**:從「自動帶入草稿」整個換成結構化必填/選填欄位(`category_field_values` 表),取代 #20,套用範圍涵蓋所有節點類型(含角色)
- **#25 欄位輸入類型**:兩套欄位系統(分類欄位、角色欄位)統一支援簡答/下拉選單/橫條拉桿三種輸入類型,`field_input_type` enum + CHECK constraint 在 DB 層擋不合理設定,驗證邏輯集中在 `src/lib/fieldTypeConfig.ts`/`src/lib/fieldValueValidation.ts` 共用

## 6. 媒體/儲存架構

### Storage Buckets

| Bucket | 公開? | 內容 | 存取方式 |
|---|---|---|---|
| `world-maps` | 私有 | 世界地圖底圖 | 無 storage RLS,Server Action + service_role |
| `node-attachments` | 私有 | 節點圖片/PDF 附件 | metadata 先過 RLS 篩過可見度,才簽 600 秒 URL |
| `profile-media` | **公開** | 頭貼/橫幅/跨世界觀角色身分頭貼;首頁文字卡片的內文圖片放在 `site/card-*`,全文頁是 `/posts/[id]` | 純字串組公開網址,不用簽 URL |
| `world-media` | 私有 | 世界觀橫幅/Icon | 同 world-maps 模式 |
| `node-media` | 私有 | 節點代表圖、角色頭貼/立繪、時間軸事件圖片 | 同 node-attachments 模式,簽 300 秒 URL |
| `announcement-attachments` | 私有 | 世界觀公告內嵌圖片/附件 | metadata 依公告可見度過 RLS,再批次簽 URL |
| `profile-post-attachments` | 私有 | 個人動態貼文圖片 | 同上,依貼文可見度 |
| `message-attachments` | 私有 | 私訊與群組訊息的圖片/PDF(單檔 10MB,一則最多 10 個) | 先讀附件表(RLS 只放寄件者/收件者或群組成員),再簽 600 秒 URL |

需要一次簽很多張圖時用 `src/lib/storageSigning.ts` 的 `createSignedUrlMap()`(底層 `createSignedUrls` 批次簽),不要逐張呼叫。

### 兩種上傳模式

1. **兩段式簽名上傳**(現在幾乎所有實際檔案上傳都用這套):
   Server Action 驗證檔案大小/類型/權限 → 呼叫 `service_role` 的 `createSignedUploadUrl()` 簽發上傳票券 `{path, token}` → **瀏覽器直接把檔案傳到 Supabase Storage,完全不經過我們自己的 server** → 上傳成功後再呼叫一次 Server Action(`finalize*Upload`)把路徑寫回資料庫、刪舊檔、`revalidatePath`。
   採用這套的理由:單一 Server Action 直接收檔案內容當 request body 會撞到 Vercel serverless function 的 request body 大小限制,大圖片/PDF 很容易整個上傳失敗——這是這個 session 修過的實際 bug(個人頭貼/角色身分頭貼上傳失敗),根因跟節點附件/世界地圖底圖當初改用這套的原因一樣。
2. **單步直接上傳**(只用在不需要把檔案本身存成 blob 的場合):GeoJSON 地圖資料匯入、貼上文字匯入角色——整份內容當一般表單欄位送進 Server Action,解析完直接寫進資料表,沒有 Storage bucket 涉及。

上傳前會用 `src/lib/imageResize.ts` 的 `downscaleImageIfNeeded()` 在瀏覽器端把過大的圖片(手機拍照常見)用 canvas 縮小到最大邊長 2400px,PNG/WebP 保持原格式無損,其他格式才轉 JPEG——純效能優化,不是權限機制。

**圖片顯示範圍**:橫幅、頭貼、Icon、條目封面、時間軸配圖可以調整要對準哪裡、放大多少(`ImageCropEditor`)。原圖不裁切,範圍寫在 Storage 檔名尾端(`banner-1735-x500y300z150.jpg`,見 `src/lib/imageCrop.ts`),沒有另開資料庫欄位;儲存時 `src/lib/actions/imageCrop.ts` 把檔案複製成新檔名,再走跟換圖相同的 `finalize*`。顯示這些圖片一律用 `src/components/CroppedImage.tsx`,不要直接寫 `<img>`,否則設定的範圍不會生效;改版面比例時要一起改 `CROP_FRAMES`。

## 7. 共用程式碼模式

| 檔案 | 用途 |
|---|---|
| `src/lib/supabase/{client,server,admin}.ts` | 三種 Supabase client;`admin.ts`(service_role,略過所有 RLS)限定用在邀請碼註冊、私有 bucket 存取、站務頁的 Auth Admin API(停權/重設密碼/查 email),以及少數失敗時的補償清理(例如建群組時加成員失敗要刪掉剛建的群組),不該拿來查一般業務表 |
| `src/lib/storageUpload.ts`、`src/lib/clientUpload.ts`、`src/lib/storagePath.ts` | 兩段式上傳共用:伺服器端簽上傳票券/刪舊檔、瀏覽器端依票券上傳、檢查路徑前綴確實屬於呼叫者 |
| `src/lib/dal.ts` | `requireUser()`/`getCurrentUser()`——明確只是 UX 導向(未登入導去登入頁),不是安全邊界,真正權限一律靠 RLS |
| `src/lib/unwrapRelation.ts` | `unwrapRelation()`/`toRelationArray()`,統一處理 PostgREST embed 關聯的陣列/物件不一致問題,全站大量檔案在用 |
| `src/lib/orderedList.ts` | `moveOrderedItem()`,9 種不同的「可排序清單」功能(世界規則、分類欄位、角色欄位、章節段落、地圖圖層……)共用同一套上移/下移邏輯 |
| `src/lib/fieldTypeConfig.ts`、`src/lib/fieldValueValidation.ts` | 分類欄位、角色欄位兩套系統共用的欄位類型解析+驗證邏輯 |
| `src/lib/storymap-layout.ts` | d3-force 排版邏輯,公開故事地圖跟後台 `StoryMapGraph` 共用同一份 |
| `src/lib/characterTemplate.ts`、`src/lib/textImport.ts` | 純函式(無 I/O),同時給伺服器端驗證跟前端即時預覽用;純 regex 解析,沒有用到 AI/LLM |
| `src/components/DynamicFieldInput.tsx`、`src/components/FieldTypeConfigFields.tsx` | 欄位類型的填答輸入元件 / 後台設定元件,分類欄位跟角色欄位共用 |
| `src/lib/taipeiTime.ts`、`src/lib/worldDate.ts` | 台北時區的 `datetime-local` 轉換/顯示;世界觀內曆法日期的格式化 |
| `src/lib/socialLinks.ts` | 個人頁與世界觀首頁的社群連結解析/驗證 |
| `src/components/MarkdownText.tsx`、`MarkdownToolbar.tsx` | 公告/貼文/規則/首頁卡片共用的 Markdown 顯示與編輯工具列,支援 `{{image:<id>}}` 內嵌附件圖片 |

### 外觀主題

`src/lib/artTheme.ts` 定義七種美術主題(劇本手稿為預設,另有田野筆記、東方玄幻、羊皮紙卷軸、製圖師手記、占星曆書、報紙手帳),由 `ArtThemeSwitcher` 切換,只存在瀏覽器 localStorage,透過 `<html data-art-theme>` 套用,不需要登入。中文字型全部自架在 `src/app/fonts/`(思源宋體、霞鶩文楷、朝華、Kahik 等),不走外部字型 CDN。

### 新手導覽

`src/components/OnboardingTour.tsx` 掛在根 layout,步驟定義在 `src/lib/onboardingTour/steps.ts`,分章節(依「創作者/參與者」角色顯示不同文案)並有一份完成清單。導覽用真實的世界觀示範,由 `src/lib/actions/tour.ts` 即時挑選:使用者有自己建立的世界觀(公開或私人,多個時取最近更新的)就優先導到那裡,第③篇也會略過建立表單、直接從自己的後台(`?guide=1`)開始;沒有的話用別人的公開世界觀,站上沒有公開世界觀時會跳過相關步驟。「追蹤創作者」一步固定用別人的公開世界觀。`e2e/tour-create-world.mjs` 搭配假的 Supabase 測第③篇與上述導向。

### 認證流程重點

- `src/proxy.ts`(Next.js 16 把 `middleware.ts` 改名)只做「未登入導去 `/login`」的樂觀檢查,明確不是安全邊界;另外會把 JWT `app_metadata.force_password_change` 為真的使用者攔到 `/dashboard/force-password-change`(站務重設密碼時可勾選),改完密碼才清掉旗標
- 註冊是自訂的 4 步流程(不能只靠 Supabase 內建的公開註冊 API,那樣邀請碼擋不住):驗證邀請碼(不消耗)→ `service_role` 建立帳號 → 用 anon client 登入拿 session → 呼叫 `redeem_invite_code()` RPC 真正消耗邀請碼(row lock 避免超賣);最後一步失敗會刪掉剛建立的帳號,避免留下沒消耗有效邀請碼的帳號
- 改密碼會先用 `signInWithPassword()` 重新驗證目前密碼,才呼叫 `updateUser()`——避免共用電腦上的 session 被拿來直接改密碼

## 世界觀匯出(進行中)

- 資料用登入者自己的 client 讀,RLS 只決定看不看得到;能不能帶走由 `src/lib/export/policy.ts` 判斷,遇到不認得的值一律不收
- `src/lib/export/query.ts` 逐頁讀到空的一頁為止,任何查詢失敗就整個中止,不給不完整的結果
- `/export/data` 分頁給資料(`src/lib/export/data.ts`),每一頁都重查成員身分和授權,單頁超過約 3 MB 就提早換頁
- `?mode=mine` 是「只有我的創作」:`policy.ts` 的 `ExportContext.mode` 決定規則,收自己擁有的條目(任何審核狀態)、自己寫在別人條目上的區塊和附件、自己的副本投稿,以及兩端都是自己條目的關係線
- 瀏覽器用 `src/lib/export/markdown.ts` 組成 Markdown 和 JSON,再用 `client-zip` 打包;打包前會再清掉指向未收錄條目的參照
- 圖片和附件:瀏覽器只送「種類:資料列 id」(一次最多 20 個),`src/lib/export/files.ts` 用使用者身分重查並重跑收錄規則,再用 `isOwnedStoragePath()` 核對路徑,通過才簽 10 分鐘網址;`src/lib/export/download.ts` 同時下載 4 個,失敗重新簽名再試一次,還是失敗就列進 `README.md` 和 `manifest.json`

## 劇情階段(分批開放)

`story_stages` + `story_stage_items`(SQL 與 schema 一樣不在本 repo)。主辦/編輯把自己的內容直接排進階段;別人寫的內容只能送請求,作者同意後才算數。排入的內容改成「限主辦」,開放時 `stage_unlock` 在同一筆交易改成指定的可見範圍。清單只能透過 `stage_add_item` / `stage_respond_item` / `stage_remove_item` / `stage_unlock` 寫入,玩家讀不到階段名稱。三支可見範圍防護多認一個例外:`story_stage_releasing()`。資料庫還沒執行 SQL 時,畫面上相關功能自動隱藏。

## 重新送審與更動對比

被駁回或要求修改的條目,建立者、被指派的人與補完的人改完可以按「重新送審」(`resubmitNode()`,資料庫由 `guard_node_review_fields()` 把關);要求刪除的不行。

審核端在條目頁和審核佇列看得到「上次審核後的更動」(`src/lib/reviewChanges.ts`):`node_revisions` 存的是每次修改前的標題和內文,`reviewed_at` 之後的第一筆就是審核當下的內容,再用 `src/lib/textDiff.ts` 逐行、逐詞比對。分類、欄位、區塊和附件沒有版本紀錄,不在對比範圍。

## 條目的指派與申請填寫

`node_assignments`(`requested` / `active`)讓沒有權限的成員填寫單一條目,只能透過 `assign_node` / `request_node_assignment` / `respond_node_assignment` / `remove_node_assignment` 寫入。

- 能指派、同意申請:條目的建立者(角色含擁有者)與主辦/編輯。成員寫好、沒開放共筆的條目只有作者能決定。角色不開放申請。
- 被指派的人能編輯內容、欄位、區塊、附件,不能改可見範圍、授權、審核狀態,也不能刪除條目。看不到的區塊與附件還是看不到;條目本身看不到時指派不生效。
- 一般成員給的指派不會超過他自己的權限:Paro 鎖住的條目,只有主辦/編輯指派的人能編輯(`is_node_assignee(node_id, true)`,前端對應 `assigneeCanEditContent()`)。
- 被指派的人把佔位條目轉成角色後會成為建立者,其他指派與申請一併結束。
- 資料庫還沒執行 SQL 時,`fetchNodeAssignments()` 回傳 null,畫面自動隱藏。
