// 新手導覽「建立世界觀」這段的壓力測試:從章節選單點進第③篇,一路走到
// 「填好之後送出」,真的送出表單,確認每一次都有導向新世界觀頁面、導覽
// 也接著跳到下一步,不會卡在空白的建立表單上。同一段流程重複跑很多次,
// 專門抓偶發的時間差問題。
//
// 名稱以 own 開頭的情境測「已經有自己世界觀的人」:導覽要優先導到自己的
// 世界觀,不用再走一次建立表單。
//
// 預設搭配 e2e/mock-supabase.mjs(假的 Supabase,不需要帳密):
//   npm i -D playwright && npx playwright install chromium
//   node e2e/mock-supabase.mjs &
//   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399 NEXT_PUBLIC_SUPABASE_ANON_KEY=anon \
//     SUPABASE_SERVICE_ROLE_KEY=service npx next build
//   (同樣的環境變數) npx next start -p 3100 &
//   E2E_BASE_URL=http://127.0.0.1:3100 node e2e/tour-create-world.mjs
//
// 每個情境開始前都會清空假 Supabase 的世界觀,所以不能對真的 Supabase 跑。
//
// 參數(環境變數):
//   E2E_RUNS          每種情境跑幾次(預設 20)
//   E2E_SCENARIOS     逗號分隔,只跑指定情境(預設全部)
//   E2E_REDUCED_MOTION=1  模擬「減少動態效果」(捲動改成瞬間,不是 smooth)
import { chromium } from "playwright";
import { makeSessionCookieValue } from "./mock-supabase.mjs";

const base = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";
const runs = Number(process.env.E2E_RUNS ?? 20);
const only = process.env.E2E_SCENARIOS?.split(",").filter(Boolean);
const reducedMotion = process.env.E2E_REDUCED_MOTION === "1" ? "reduce" : "no-preference";
// @supabase/ssr 的 cookie 名稱是 sb-<網址第一段>-auth-token
const cookieName = `sb-${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54399").hostname.split(".")[0]}-auth-token`;

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54399";
async function mockControl(path, body = {}) {
  const res = await fetch(`${supabaseUrl}${path}`, { method: "POST", body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`假 Supabase 的 ${path} 回應 ${res.status}`);
}
const seedWorld = (world) => mockControl("/__seed", world);

const TOUR = '[role="dialog"][aria-label="新手導覽"]';
const STEP_TIMEOUT = 15000;

async function enterCreateWorldForm(page, startPath = "/dashboard") {
  await page.goto(`${base}${startPath}?tour=1`);
  await page.getByRole("button", { name: /③ 建立與協作/ }).click();
  await page.getByRole("button", { name: "我想動手建立世界觀" }).click();
  const tour = page.locator(TOUR);
  await tour.getByText("建立你的第一個世界觀").waitFor({ timeout: STEP_TIMEOUT });
  await tour.getByRole("button", { name: "下一步" }).click();
  await page.waitForURL(/\/dashboard\/worlds\/new$/, { timeout: STEP_TIMEOUT });
  await tour.getByText("填好之後送出").waitFor({ timeout: STEP_TIMEOUT });
  return tour;
}

async function expectCreatedAndTourContinues(page, tour, slug) {
  await page.waitForURL(new RegExp(`/dashboard/worlds/${slug}\\?new=1$`), { timeout: STEP_TIMEOUT });
  await tour.getByText("建立完成,接下來可以做這些").waitFor({ timeout: STEP_TIMEOUT });
  // 再多等一下,確認不會又被彈回建立表單(之前卡住的樣子)
  await page.waitForTimeout(500);
  const path = new URL(page.url()).pathname;
  if (path !== `/dashboard/worlds/${slug}`) throw new Error(`導向後又跑到 ${page.url()}`);
}

let slugCounter = 0;
const uniqueSlug = () => `e2e-${Date.now().toString(36)}-${(slugCounter++).toString(36)}`;

const scenarios = {
  // 一般情況:填好直接按送出。
  async submit(page) {
    const tour = await enterCreateWorldForm(page);
    const slug = uniqueSlug();
    await page.fill("#name", `測試世界 ${slug}`);
    await page.fill("#slug", slug);
    await page.locator('[data-tour="create-world-submit"]').click();
    await expectCreatedAndTourContinues(page, tour, slug);
  },

  // 網址一換到建立表單就立刻填完送出,不等導覽提示框出現(聚光燈/捲動
  // 動畫可能都還在跑)。
  async fastSubmit(page) {
    const tour = page.locator(TOUR);
    await page.goto(`${base}/dashboard?tour=1`);
    await page.getByRole("button", { name: /③ 建立與協作/ }).click();
    await page.getByRole("button", { name: "我想動手建立世界觀" }).click();
    await tour.getByRole("button", { name: "下一步" }).click();
    await page.waitForURL(/\/dashboard\/worlds\/new$/, { timeout: STEP_TIMEOUT });
    const slug = uniqueSlug();
    await page.locator("#name").fill(`急速 ${slug}`);
    await page.locator("#slug").fill(slug);
    await page.locator('[data-tour="create-world-submit"]').click();
    await expectCreatedAndTourContinues(page, tour, slug);
  },

  // 用 Enter 送出表單(不經過按鈕的 click)。
  async enterKey(page) {
    const tour = await enterCreateWorldForm(page);
    const slug = uniqueSlug();
    await page.fill("#name", `Enter ${slug}`);
    await page.fill("#slug", slug);
    await page.press("#slug", "Enter");
    await expectCreatedAndTourContinues(page, tour, slug);
  },

  // 欄位沒填就按送出:瀏覽器擋下來不會真的送出,導覽提示框不能消失
  // (不然使用者只剩一個「正在前往下一步」的提示、連「跳過這步」都按不到),
  // 之後補填再送出要能正常繼續。
  async invalidThenSubmit(page) {
    const tour = await enterCreateWorldForm(page);
    await page.locator('[data-tour="create-world-submit"]').click();
    await page.waitForTimeout(400);
    if (!(await tour.getByText("填好之後送出").isVisible())) {
      throw new Error("空白表單按送出後,導覽提示框不見了");
    }
    const slug = uniqueSlug();
    await page.fill("#name", `補填 ${slug}`);
    await page.fill("#slug", slug);
    await page.locator('[data-tour="create-world-submit"]').click();
    await expectCreatedAndTourContinues(page, tour, slug);
  },

  // slug 重複,伺服器回錯誤:要留在表單、提示框還在,換一個 slug 再送要能成功。
  // (React 的 <form action> 在動作結束後會把沒受控的欄位清空,所以名稱要重填。)
  async duplicateSlugThenSubmit(page) {
    const taken = uniqueSlug();
    await seedWorld({ slug: taken, name: `別人先佔用 ${taken}` });
    const tour = await enterCreateWorldForm(page);
    await page.fill("#name", `重複 ${taken}`);
    await page.fill("#slug", taken);
    await page.locator('[data-tour="create-world-submit"]').click();
    await page.getByText("這個 slug 已經被使用了").waitFor({ timeout: STEP_TIMEOUT });
    await page.waitForTimeout(400);
    if (!(await tour.getByText("填好之後送出").isVisible())) {
      throw new Error("slug 重複的錯誤出現後,導覽提示框不見了");
    }
    const slug = uniqueSlug();
    await page.fill("#name", `改名 ${slug}`);
    await page.fill("#slug", slug);
    await page.locator('[data-tour="create-world-submit"]').click();
    await expectCreatedAndTourContinues(page, tour, slug);
  },

  // 從首頁(不在後台)開始點第③篇:第 1 步要先導去 /dashboard 再顯示,
  // 不能卡在「正在前往下一步」或被跳過。
  async fromHome(page) {
    const tour = await enterCreateWorldForm(page, "/");
    const slug = uniqueSlug();
    await page.fill("#name", `首頁出發 ${slug}`);
    await page.fill("#slug", slug);
    await page.locator('[data-tour="create-world-submit"]').click();
    await expectCreatedAndTourContinues(page, tour, slug);
  },

  // 從個人資料頁(後台的其他頁)開始點第③篇。
  async fromProfile(page) {
    const tour = await enterCreateWorldForm(page, "/dashboard/profile");
    const slug = uniqueSlug();
    await page.fill("#name", `個人頁出發 ${slug}`);
    await page.fill("#slug", slug);
    await page.locator('[data-tour="create-world-submit"]').click();
    await expectCreatedAndTourContinues(page, tour, slug);
  },

  // 第 1 步不按提示框的「下一步」,直接點聚光燈框起來的「+ 建立新世界觀」
  // ——很多人會這樣點。要進到建立表單、導覽接著顯示第 2 步,不能被彈回後台首頁。
  async clickHighlightedLink(page) {
    const tour = page.locator(TOUR);
    await page.goto(`${base}/dashboard?tour=1`);
    await page.getByRole("button", { name: /③ 建立與協作/ }).click();
    await page.getByRole("button", { name: "我想動手建立世界觀" }).click();
    await tour.getByText("建立你的第一個世界觀").waitFor({ timeout: STEP_TIMEOUT });
    await page.locator('[data-tour="create-world"]').click();
    await page.waitForURL(/\/dashboard\/worlds\/new$/, { timeout: STEP_TIMEOUT });
    await tour.getByText("填好之後送出").waitFor({ timeout: STEP_TIMEOUT });
    await page.waitForTimeout(800);
    if (new URL(page.url()).pathname !== "/dashboard/worlds/new") {
      throw new Error(`點了建立新世界觀之後又被帶到 ${page.url()}`);
    }
    const slug = uniqueSlug();
    await page.fill("#name", `點連結 ${slug}`);
    await page.fill("#slug", slug);
    await page.locator('[data-tour="create-world-submit"]').click();
    await expectCreatedAndTourContinues(page, tour, slug);
  },

  // 訪客(沒登入)點第②篇 → 提示卡「前往註冊」→ 註冊頁要能正常輸入。
  // 這個情境不用登入 cookie,所以 context 要是乾淨的。
  async signupCheckpoint(page) {
    await page.goto(`${base}/?tour=1`);
    await page.getByRole("button", { name: /② 註冊與社交/ }).click({ timeout: STEP_TIMEOUT });
    await page.getByRole("link", { name: "前往註冊" }).click();
    await page.waitForURL(/\/signup/, { timeout: STEP_TIMEOUT });
    await page.waitForTimeout(800);
    const email = page.locator('input[type="email"]');
    await email.fill("e2e-visitor@example.com", { timeout: STEP_TIMEOUT });
    const value = await email.inputValue();
    if (value !== "e2e-visitor@example.com") throw new Error("註冊頁的 Email 沒有填進去");
    if (await page.getByText("先註冊,才能繼續").isVisible()) {
      throw new Error("已經到註冊頁,但「先註冊」提示卡還蓋在上面");
    }
  },

  // 已經選過身分(創作者)之後,直接從章節選單點第③篇進入:不會再問身分,
  // 第 1 步要自己導去 /dashboard 並顯示出來。從幾個不同的頁面出發,並且
  // 在「跳過導覽」之後再點一次。
  async chapter3Direct(page) {
    const tour = page.locator(TOUR);
    const starts = ["/", "/dashboard/profile", "/dashboard/worlds/new", "/dashboard"];
    for (const start of starts) {
      await page.goto(`${base}${start}?tour=1`);
      await page.getByRole("button", { name: /③ 建立與協作/ }).click({ timeout: STEP_TIMEOUT });
      if (await page.getByRole("button", { name: "我想動手建立世界觀" }).isVisible().catch(() => false)) {
        await page.getByRole("button", { name: "我想動手建立世界觀" }).click();
      }
      await tour.getByText("建立你的第一個世界觀").waitFor({ timeout: STEP_TIMEOUT }).catch((e) => {
        throw new Error(`從 ${start} 點第③篇後沒有顯示第 1 步:${e.message.split("\n")[0]}`);
      });
      await page.getByRole("button", { name: "跳過導覽" }).click();
    }
  },

  // 訪客從註冊頁開章節列表(?tour=1),點第③篇:要顯示「先登入」提示卡,
  // 不能被送去登入頁而卡在「正在前往下一步」。
  async chapter3Anonymous(page) {
    await page.goto(`${base}/signup?tour=1`);
    await page.getByRole("button", { name: /③ 建立與協作/ }).click({ timeout: STEP_TIMEOUT });
    await page.getByText("先登入,才能繼續").waitFor({ timeout: STEP_TIMEOUT });
    await page.waitForTimeout(800);
    if (!new URL(page.url()).pathname.startsWith("/signup")) {
      throw new Error(`訪客點第③篇後被帶到 ${page.url()}`);
    }
  },

  // 註冊頁的邀請碼欄位下面要有「沒有邀請碼?請洽站務人員」,連到 /staff。
  async signupInviteHint(page) {
    await page.goto(`${base}/signup`);
    const hint = page.getByText("沒有邀請碼?請洽");
    await hint.waitFor({ timeout: STEP_TIMEOUT });
    const link = hint.getByRole("link", { name: "站務人員" });
    const href = await link.getAttribute("href");
    if (href !== "/staff") throw new Error(`邀請碼提示的連結指向 ${href}`);
  },

  // 「跳過這步」也要能往下走。
  async skipStep(page) {
    const tour = await enterCreateWorldForm(page);
    await tour.getByRole("button", { name: "跳過這步" }).click();
    await tour.getByText("建立完成,接下來可以做這些").or(tour.getByText("邀請其他人共同創作"))
      .or(tour.getByText("發布公告,讓大家知道最新進度")).or(tour.getByText("新手任務清單會一路跟著你"))
      .first().waitFor({ timeout: STEP_TIMEOUT });
  },

  // 第①篇的百科步驟:有自己的世界觀(就算是私人的、別人的比較新)要導到
  // 自己的;有好幾個就挑最近更新的。
  async ownDirectory(page) {
    await seedWorld({ slug: "mine-old", name: "我的舊世界", mine: true, updated_at: "2026-01-01T00:00:00Z" });
    await seedWorld({ slug: "mine", name: "我的世界", mine: true, is_public: false, updated_at: "2026-02-01T00:00:00Z" });
    await seedWorld({ slug: "theirs", name: "別人的世界", updated_at: "2026-03-01T00:00:00Z" });
    await goToDirectoryStep(page);
    await page.waitForURL(`${base}/worlds/mine`, { timeout: STEP_TIMEOUT });
    await page.locator(TOUR).getByText("這是「我的世界」的公開頁面").waitFor({ timeout: STEP_TIMEOUT });
  },

  // 沒有自己的世界觀:維持逛別人的公開世界觀。
  async noOwnDirectory(page) {
    await seedWorld({ slug: "theirs", name: "別人的世界" });
    await goToDirectoryStep(page);
    await page.waitForURL(`${base}/worlds/theirs`, { timeout: STEP_TIMEOUT });
    await page.locator(TOUR).getByText("每個世界觀都有自己的百科").waitFor({ timeout: STEP_TIMEOUT });
  },

  // 看過導覽之後才建立世界觀,從章節選單重看要導到新的那個,不能沿用
  // 上次記在 localStorage 的結果。
  async ownCreatedAfterTour(page) {
    await seedWorld({ slug: "theirs", name: "別人的世界" });
    await goToDirectoryStep(page);
    await page.waitForURL(`${base}/worlds/theirs`, { timeout: STEP_TIMEOUT });
    await page.locator(TOUR).filter({ hasText: "每個世界觀都有自己的百科" })
      .getByRole("button", { name: "跳過導覽" }).click({ timeout: STEP_TIMEOUT });
    await seedWorld({ slug: "mine", name: "我的世界", mine: true });
    await goToDirectoryStep(page, { reopen: false });
    await page.waitForURL(`${base}/worlds/mine`, { timeout: STEP_TIMEOUT });
    await page.locator(TOUR).getByText("這是「我的世界」的公開頁面").waitFor({ timeout: STEP_TIMEOUT });
  },

  // 換主題那一步:打開選單後每個選項都要按得到(不能被提示框蓋住),選好
  // 要自動往下走,不用再按「完成本篇」。
  async themeAutoAdvance(page) {
    await seedWorld({ slug: "theirs", name: "別人的世界" });
    await goToDirectoryStep(page);
    await passStep(page, "每個世界觀都有自己的百科");
    await page.locator(TOUR).getByText("換一套排版風格").waitFor({ timeout: STEP_TIMEOUT });
    await page.getByRole("button", { name: "切換主題" }).click({ timeout: STEP_TIMEOUT });
    const options = page.locator("button[aria-pressed]");
    // trial:只檢查按不按得到(會等提示框移開),不真的按。
    for (const option of await options.all()) await option.click({ trial: true, timeout: STEP_TIMEOUT });
    await page.getByRole("button", { name: "報紙手帳" }).click({ timeout: STEP_TIMEOUT });
    await page.getByRole("heading", { name: "歡迎來到 Heldendicht" }).waitFor({ timeout: STEP_TIMEOUT });
    const theme = await page.evaluate(() => document.documentElement.getAttribute("data-art-theme"));
    if (theme !== "gazette") throw new Error(`選了報紙手帳,實際套用 ${theme}`);
  },

  // 追蹤創作者不能追蹤自己:有自己的世界觀也還是要去別人的個人頁。
  async ownFollowsOthers(page) {
    await seedWorld({ slug: "mine", name: "我的世界", mine: true });
    await seedWorld({ slug: "theirs", name: "別人的世界" });
    await page.goto(`${base}/?tour=1`);
    await page.getByRole("button", { name: /② 註冊與社交/ }).click({ timeout: STEP_TIMEOUT });
    await page.waitForURL(/\/u\/other$/, { timeout: STEP_TIMEOUT });
  },

  // 第③篇:有自己的世界觀就直接到自己的後台,走完整篇都不會出現建立表單。
  // 從首頁、自己的後台(同一頁、只差參數)、後台的其他分頁各出發一次。
  async ownChapter3(page) {
    const tour = page.locator(TOUR);
    await seedWorld({ slug: "mine", name: "我的世界", mine: true });
    for (const start of ["/?tour=1", "/dashboard/worlds/mine?tour=1", "/dashboard/worlds/mine?tab=admin&tour=1"]) {
      await page.goto(`${base}${start}`);
      await page.getByRole("button", { name: /③ 建立與協作/ }).click({ timeout: STEP_TIMEOUT });
      await page.getByRole("button", { name: "我想經營自己的世界觀" }).click({ timeout: STEP_TIMEOUT });
      await tour.getByText("從你的世界觀接著做").waitFor({ timeout: STEP_TIMEOUT });
      expectPath(page, "/dashboard/worlds/mine");
      if (await page.getByText("世界觀建立完成").isVisible()) throw new Error("既有的世界觀顯示了「建立完成」");
      await passStep(page, "從你的世界觀接著做");
      await passStep(page, "邀請其他人共同創作");
      await passStep(page, "發布公告,讓大家知道最新進度");
      await tour.getByText("新手任務清單會一路跟著你").waitFor({ timeout: STEP_TIMEOUT });
      expectPath(page, "/dashboard/worlds/mine");
      await tour.getByRole("button", { name: "完成導覽" }).click();
      await page.getByText("三篇都導覽完成").waitFor({ timeout: STEP_TIMEOUT });
    }
  },

  // 「個人創作」沒有成員管理:跳過邀請那一步。
  async ownSolo(page) {
    const tour = page.locator(TOUR);
    await seedWorld({ slug: "solo", name: "個人世界", mine: true, is_solo: true });
    await page.goto(`${base}/dashboard?tour=1`);
    await page.getByRole("button", { name: /③ 建立與協作/ }).click({ timeout: STEP_TIMEOUT });
    await page.getByRole("button", { name: "我想經營自己的世界觀" }).click({ timeout: STEP_TIMEOUT });
    await passStep(page, "從你的世界觀接著做");
    await tour.getByText("發布公告,讓大家知道最新進度").waitFor({ timeout: STEP_TIMEOUT });
  },
};

/** 等到某一步顯示,按它的「下一步」。換步時舊提示框還在淡出,所以要用標題認。 */
async function passStep(page, title) {
  const tip = page.locator(TOUR).filter({ hasText: title });
  await tip.waitFor({ timeout: STEP_TIMEOUT });
  await tip.getByRole("button", { name: "下一步" }).click({ timeout: STEP_TIMEOUT });
}

/** 從章節選單進第①篇,按到第 3 步(百科)。reopen: false 表示選單已經開著。 */
async function goToDirectoryStep(page, { reopen = true } = {}) {
  if (reopen) await page.goto(`${base}/?tour=1`);
  await page.getByRole("button", { name: /① 首頁與公開世界觀/ }).click({ timeout: STEP_TIMEOUT });
  await passStep(page, "先逛逛別人打造的世界");
  await passStep(page, "全站最新動態");
}

function expectPath(page, expected) {
  const path = new URL(page.url()).pathname;
  if (path !== expected) throw new Error(`應該在 ${expected},實際在 ${path}`);
}

const browser = await chromium.launch();
const summary = {};
let failed = 0;

for (const [name, fn] of Object.entries(scenarios)) {
  if (only && !only.includes(name)) continue;
  summary[name] = { pass: 0, fail: 0 };
  for (let i = 0; i < runs; i++) {
    // E2E_MOBILE=1:用手機尺寸(Android 常見的 412x915、觸控)重跑同樣的流程。
    const mobile = process.env.E2E_MOBILE === "1";
    const context = await browser.newContext(
      mobile
        ? { reducedMotion, viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2.625 }
        : { reducedMotion, viewport: { width: 1280, height: 720 } },
    );
    // signupCheckpoint、signupInviteHint 要以訪客身分測試,不帶登入 cookie。
    if (!["signupCheckpoint", "signupInviteHint", "chapter3Anonymous"].includes(name)) {
      await context.addCookies([{ name: cookieName, value: makeSessionCookieValue(), url: base }]);
    }
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    try {
      await mockControl("/__reset");
      await fn(page);
      summary[name].pass++;
    } catch (e) {
      summary[name].fail++;
      failed++;
      const shot = `/tmp/tour-e2e-${name}-${i}.png`;
      await page.screenshot({ path: shot }).catch(() => {});
      console.log(`FAIL  ${name} #${i + 1}: ${e.message.split("\n")[0]}`);
      console.log(`      網址 ${page.url()},截圖 ${shot}${errors.length ? `,頁面錯誤:${errors.join(" | ")}` : ""}`);
    }
    await context.close();
  }
  console.log(`${summary[name].fail ? "FAIL" : "PASS"}  ${name}: ${summary[name].pass}/${runs}`);
}

await browser.close();
process.exit(failed ? 1 : 0);
