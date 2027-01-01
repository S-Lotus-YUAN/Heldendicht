# Heldendicht

Heldendicht 是一個 TRPG/世界觀共筆協作平台。使用者可以建立「世界觀」,在裡面共同撰寫地點、物產、角色等百科節點,拉角色關係線、寫故事時間軸與「副本」章節,發公告、辦活動報名並用視覺小說介面跑劇情場次,並在個人頁展示跨世界觀的角色身分。站上另有個人動態、關注動態牆、私訊與群組訊息等社交功能。介面文字以繁體中文為主。

正式站:<https://heldendicht.vercel.app>(邀請碼註冊制)

## 技術棧

- [Next.js](https://nextjs.org) 16.5(App Router)+ React 19
- [Supabase](https://supabase.com):Postgres + RLS、Auth、Storage(透過 `@supabase/ssr` 做 cookie-based SSR 認證)
- Zod v4(Server Action 表單驗證)、d3-force(故事地圖排版)、motion(動畫)、pinyin-pro(中文標題轉網址代稱)
- Tailwind CSS v4、TypeScript 5、ESLint 9

路由、資料表、權限模型、儲存架構與共用程式碼的完整說明在 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)。

> **注意:** 這個版本的 Next.js 跟一般教學不同,例如 `middleware.ts` 已改名為 `src/proxy.ts`。動手改程式前請先看 [`AGENTS.md`](AGENTS.md) 與 `node_modules/next/dist/docs/` 裡的對應指南。

## 本機開發

建議使用 Node.js 22 以上(`npm test` 的 glob 寫法需要 Node 21+),以及一個 Supabase 專案。

```bash
npm install
cp .env.local.example .env.local   # 填入 Supabase 的 URL、anon key、service role key
npm run dev
```

打開 <http://localhost:3000>。

`SUPABASE_SERVICE_ROLE_KEY` 只能在伺服器端使用,不要加 `NEXT_PUBLIC_` 前綴,也不要 commit `.env.local`。

### 資料庫 schema

**資料庫 schema 不在這個 repo 裡。** `schema.sql`、`migrations/` 與記錄每次設計決策的 `RLS_POLICIES.md` 放在專案同層的 `../database` 資料夾,另外管理。修改資料表或 RLS 時,要一起更新那邊的檔案,並重新產生 `src/lib/supabase/database.types.ts`。

## 常用指令

| 指令 | 說明 |
|---|---|
| `npm run dev` | 開發伺服器 |
| `npm run build` | 正式版建置 |
| `npm start` | 啟動建置後的正式版 |
| `npm run lint` | ESLint |
| `npm test` | 用 Node 內建 `node --test` 跑 `src/**/*.test.ts` 單元測試 |

### 煙霧測試

`e2e/smoke.mjs` 會登入後逐一載入幾個主要頁面,確認沒有回傳錯誤。帳密只從環境變數讀取:

```bash
npm i -D playwright && npx playwright install chromium
E2E_EMAIL=you@example.com E2E_PASSWORD=*** node e2e/smoke.mjs
```

預設打正式站,可用 `E2E_BASE_URL` 指向其他環境(例如 `http://localhost:3000`)。

## 專案結構

```
src/
  app/
    (site)/        公開站台:首頁、登入註冊、世界觀公開頁、個人頁
    dashboard/     登入後的後台:世界觀管理、個人設定、訊息、站務
    auth/confirm/  Supabase email/OTP 確認
    fonts/         自架的中文字型
  components/      共用元件(含新手導覽 OnboardingTour)
  lib/
    actions/       Server Actions
    supabase/      Supabase client 與產生的資料庫型別
  proxy.ts         未登入導向(只是使用體驗,權限一律靠資料庫 RLS)
docs/              架構文件
e2e/               煙霧測試腳本
```

## 部署

部署在 Vercel。環境變數與 `.env.local.example` 相同。大型檔案(節點附件、地圖底圖、頭貼等)走「伺服器簽票券、瀏覽器直傳 Supabase Storage」的兩段式上傳,避開 Vercel serverless 的 request body 上限,細節見架構文件第 6 節。
