// 用法(帳密只放環境變數,不要寫進檔案或 commit):
//   npm i -D playwright && npx playwright install chromium
//   E2E_EMAIL=you@example.com E2E_PASSWORD=*** node e2e/smoke.mjs
//   可用 E2E_BASE_URL 指向其他環境(預設正式站)
import { chromium } from "playwright";

const base = process.env.E2E_BASE_URL ?? "https://heldendicht.vercel.app";
const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
if (!email || !password) {
  console.error("請設定 E2E_EMAIL 與 E2E_PASSWORD 環境變數");
  process.exit(1);
}

const results = [];
const check = (name, ok, extra = "") => {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} ${extra}`);
};

const browser = await chromium.launch();
const page = await browser.newPage();

await page.goto(`${base}/login`);
await page.fill('input[type="email"]', email);
await page.fill('input[type="password"]', password);
await page.click('button[type="submit"]');
await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 15000 }).catch(() => {});
check("登入", !new URL(page.url()).pathname.startsWith("/login"), page.url());

for (const path of ["/dashboard", "/dashboard/messages", "/dashboard/profile", "/worlds?q=a", "/worlds?q=a,b"]) {
  const res = await page.goto(`${base}${path}`);
  check(`載入 ${path}`, !!res && res.status() < 400, `HTTP ${res?.status()}`);
}

await browser.close();
process.exit(results.every(Boolean) ? 0 : 1);
