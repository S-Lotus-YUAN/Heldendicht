// 新手導覽「建立世界觀」這段的壓力測試:從章節選單點進第③篇,一路走到
// 「填好之後送出」,真的送出表單,確認每一次都有導向新世界觀頁面、導覽
// 也接著跳到下一步,不會卡在空白的建立表單上。同一段流程重複跑很多次,
// 專門抓偶發的時間差問題。
//
// 預設搭配 e2e/mock-supabase.mjs(假的 Supabase,不需要帳密):
//   npm i -D playwright && npx playwright install chromium
//   node e2e/mock-supabase.mjs &
//   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399 NEXT_PUBLIC_SUPABASE_ANON_KEY=anon \
//     SUPABASE_SERVICE_ROLE_KEY=service npx next build
//   (同樣的環境變數) npx next start -p 3100 &
//   E2E_BASE_URL=http://127.0.0.1:3100 node e2e/tour-create-world.mjs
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

const TOUR = '[role="dialog"][aria-label="新手導覽"]';
const STEP_TIMEOUT = 15000;

async function enterCreateWorldForm(page) {
  await page.goto(`${base}/dashboard?tour=1`);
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
    {
      const tour = await enterCreateWorldForm(page);
      await page.fill("#name", `先佔用 ${taken}`);
      await page.fill("#slug", taken);
      await page.locator('[data-tour="create-world-submit"]').click();
      await expectCreatedAndTourContinues(page, tour, taken);
    }
    await page.evaluate(() => localStorage.clear());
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

  // 「跳過這步」也要能往下走。
  async skipStep(page) {
    const tour = await enterCreateWorldForm(page);
    await tour.getByRole("button", { name: "跳過這步" }).click();
    await tour.getByText("建立完成,接下來可以做這些").or(tour.getByText("邀請其他人共同創作"))
      .or(tour.getByText("發布公告,讓大家知道最新進度")).or(tour.getByText("新手任務清單會一路跟著你"))
      .first().waitFor({ timeout: STEP_TIMEOUT });
  },
};

const browser = await chromium.launch();
const summary = {};
let failed = 0;

for (const [name, fn] of Object.entries(scenarios)) {
  if (only && !only.includes(name)) continue;
  summary[name] = { pass: 0, fail: 0 };
  for (let i = 0; i < runs; i++) {
    const context = await browser.newContext({ reducedMotion, viewport: { width: 1280, height: 720 } });
    await context.addCookies([{ name: cookieName, value: makeSessionCookieValue(), url: base }]);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    try {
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
