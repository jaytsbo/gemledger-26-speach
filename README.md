# 📊 GemLedger-26 Mobile (v2.2.0) ── Local-First 跨平台多幣別 AI 智慧記帳系統

[![Version](https://img.shields.io/badge/Version-v2.2.0-047857.svg)](https://github.com/jaytsbo/gemledger-26-speach)
[![Live Demo](https://img.shields.io/badge/Live_Demo-gemledger--26.pages.dev-22c55e?logo=cloudflare&logoColor=white)](https://gemledger-26.pages.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-0f766e.svg)](https://opensource.org/licenses/MIT)
[![Expo SDK 52](https://img.shields.io/badge/Expo_SDK_52-000020?logo=expo&logoColor=white)](https://expo.dev/)
[![React Native](https://img.shields.io/badge/React_Native-0.76-61DAFB?logo=react&logoColor=black)](https://reactnative.dev/)
[![Expo SQLite](https://img.shields.io/badge/Local--First-expo--sqlite-0f766e?logo=sqlite&logoColor=white)](https://docs.expo.dev/versions/latest/sdk/sqlite/)
[![Gemini AI](https://img.shields.io/badge/Gemini_3.5_%2F_3.6-8E75B2?logo=google-gemini&logoColor=white)](https://ai.google.dev/)

> 🌐 **線上網頁版即時體驗 (Live Web Demo)**：[**https://gemledger-26.pages.dev/**](https://gemledger-26.pages.dev/)

---

## 📱 應用程式畫面預覽 (App Screenshots)

### 1. 總覽首頁、月度預算與財務統計分析（Fintech 新預設主題）

| 🏠 總覽首頁 (`Overview`) | 🎯 月度預算 (`Budget`) | 📈 統計分析 (`Analytics`) |
| :---: | :---: | :---: |
| <img src="./docs/images/app_overview.png" alt="總覽首頁" width="250" /> | <img src="./docs/images/app_budget.png" alt="月度預算" width="250" /> | <img src="./docs/images/app_analytics.png" alt="統計分析" width="250" /> |
| **雙頁 Hero（跨幣別淨資產 ↔ 今日可花費 Safe-to-Spend）**、收合搜尋、`#標籤`/專案/待收回代墊篩選 | **月度總預算上限與分類配額**、安全/警示/超支狀態與情境化空狀態引導 | **SVG 甜甜圈結構圖 (`DonutChart`)**、收支趨勢圖、分類/帳戶維度與 `#標籤`/專案支出統計 |

### 2. 帳戶錢包、極速記帳、AI 智慧記帳與系統設定

| 👛 帳戶錢包 (`Wallet`) | ⚡ 極速記帳 (`Manual Quick Add`) | ✨ AI 智慧記帳 (`Gemini AI Bookkeep`) |
| :---: | :---: | :---: |
| <img src="./docs/images/app_wallet.png" alt="帳戶錢包" width="250" /> | <img src="./docs/images/app_quick_add_manual.png" alt="極速記帳" width="250" /> | <img src="./docs/images/app_quick_add_ai.png" alt="AI 智慧記帳" width="250" /> |
| **資產分佈色條**、自訂帳戶圖示、折算基準幣別餘額與資產占比進度條 | **單排精簡 Header + 計算機鍵盤**、拆帳編輯、`#Tags`/專案選取與成對內部轉帳 | **獨立輸入框防卡頓 + 骨架卡 + 5 秒 Undo 自動入帳**、支援多模態與標籤/拆帳辨識 |

### 3. 三主題切換與奶油吉伊卡哇陪伴模式

| ⚙️ 系統設定 (`Settings`) | 🧸 吉伊卡哇陪伴主題 (`Chiikawa`) |
| :---: | :---: |
| <img src="./docs/images/app_settings.png" alt="系統設定" width="250" /> | <img src="./docs/images/app_overview_chiikawa.png" alt="吉伊卡哇陪伴主題" width="250" /> |
| **三主題切換**、AI 自動入帳、固定收支、專案帳本與 **Cloudflare E2E 雲端同步 / 發票載具** | **保留原版吉祥物角色、暖雲背景、對話氣泡、餵食互動與星星收集獎勵**（並強化淺色深可可字與深色輔助字對比） |

---

## 一、 v2.2.0 現代化升級亮點（Phase A–D 全數落地）

**GemLedger-26** 原為基於 Google Apps Script + Google Sheets 的無伺服器記帳系統（原始碼歸檔於 [`legacy-gas/`](./legacy-gas/)）。目前為 **Local-First 原生行動優先架構（React Native 0.76 + Expo SDK 52 + Expo Router v4 + `expo-sqlite` + Gemini 3.5/3.6 Direct Multi-Modal Engine）**，一套程式碼同時支援 **Android APK、iOS 與 Web (Cloudflare Pages)**：

1. **三主題視覺系統 (`Fintech` 新預設 + 舊主題原魂保留)**：
   - **現代簡約 Fintech（預設）**：零背景粒子、零 HUD 準心框、純白/深炭灰高對比卡片＋翡翠綠重點色、`tabular-nums` 等寬數字對齊。
   - **賽博霓虹 Cyberpunk**：完整保留動態極光神經網路 (`CyberNeuralBackground`)、HUD 準心邊框 (`HudReticle`) 與 AI 模型徽章（優化淺色白卡與深色邊框可讀性）。
   - **奶油吉伊卡哇 Chiikawa**：完整保留暖雲背景、角色吉祥物、對話氣泡、餵食互動與星星獎勵（強化淺色深可可字 `#3E2718` 與深色輔助字 `#B89F8B` 對比）。
2. **Phase A — 每日 UX 體感升級**：
   - **雙頁 Safe-to-Spend Hero (`NetWorthHeroCard` + `safeToSpend.ts`)**：支援左右滑動＋顯式切換鈕，第 1 頁看跨幣別淨資產，第 2 頁看「今日可花費額度（剩餘預算 ÷ 剩餘天數）」與進度條。
   - **單手收合搜尋（Thumb Zone）**：搜尋列預設收合，由頂部 44×44 搜尋鈕切換（不搶 `RefreshControl` 下拉更新）。
   - **情境化空狀態引導 (`EmptyStateCard`)**：預算與統計頁提供清晰引導 CTA 與一鍵載入範例資料。
   - **AI 漸進式信任 Auto-Commit + 5 秒 Undo (`aiAutoCommit.ts` + `AutoCommitUndoBar`)**：預設關閉；開啟後僅「單筆 ＋ 非離線降級 ＋ 欄位齊全 ＋ ≤ 可調上限（預設 `NT$1,000`）」自動入帳並附 5 秒倒數撤銷條。
3. **Phase B — 自動化與多維記帳引擎**：
   - **多維標籤 (`#Tags`) 與專案帳本 (`ProjectLedger`)**：SQLite 冪等 `ALTER TABLE` 遷移擴充可選欄位（完全相容舊帳本與 CSV），分析頁自動顯示標籤/專案支出統計並支援點擊篩選。
   - **單筆交易拆帳與代墊沖銷 (`SplitTransactionSheet` + `reimbursement.ts`)**：支援 2+ 筆拆帳、均分、即時平衡檢核、`待收回` 代墊標記與一鍵 `標記收回` 產生配對 `代墊回收` 紀錄。
   - **固定收支／訂閱與分期引擎 (`app/recurring.tsx` + `recurringEngine.ts`)**：支援週/月/年、`自動入帳` vs `推播待確認草稿`、分期期數進度條與達標自動停用，App 啟動時冪等補跑。
4. **Phase C — Cloudflare Workers + D1 E2E 同步與雲端發票 CSV**：
   - **獨立 Worker 後端 ([`workers/gemledger-sync/`](./workers/gemledger-sync/))**：提供 Email Magic Link / Google OAuth JWT、樂觀鎖防覆蓋同步（衝突回傳 `conflicts[]` 供前端雙留）、以及 **Cloudflare Email Routing `email()` handler** 解析財政部每月明細 CSV（`M/D` 行格式）並以 `invoiceNo` 嚴格去重。
   - **客戶端 E2E 加密 (`e2eCrypto.ts` + `cloudSyncService.ts` + `CloudSyncModal.tsx`)**：純 Web Crypto PBKDF2-SHA256 (100k) + AES-256-GCM（Passphrase 永不離開裝置），並排衝突選擇（保留本機 / 保留雲端 / 兩筆都保留）與發票 CSV 匯入 (`invoiceCsv.ts` + `csvImport.ts`)。
5. **Phase D — Android 原生快捷入口與 Deep Link**：
   - **Deep Link (`deepLink.ts`)**：支援 `gemledger://quick-add?mode=ai&voice=1` 自動切至 AI 並啟動語音錄音（同時相容 iOS Shortcuts）。
   - **Android Config Plugin ([`plugins/withAndroidQuickWidgets.js`](./plugins/withAndroidQuickWidgets.js) + `widgetBridge.ts`)**：自動產生並註冊 Kotlin **4×2 Safe-to-Spend 桌面小工具** 與 **Quick Settings 下拉語音快捷磚**。

---

## 二、 核心功能模組

- **總覽首頁 ([`app/(tabs)/index.tsx`](./app/(tabs)/index.tsx))**：雙頁 Safe-to-Spend Hero、收合搜尋、`時間 / 帳戶 / 分類 / 專案 / 待收回代墊 / #tag` 篩選膠囊、按日 `SectionList` 時間軸與一鍵沖銷代墊。
- **月度預算 ([`app/(tabs)/budget.tsx`](./app/(tabs)/budget.tsx))**：月度總上限、分類額度/覆寫、批次精靈、超支提醒吐司與空狀態引導。
- **統計分析 ([`app/(tabs)/analytics.tsx`](./app/(tabs)/analytics.tsx))**：排除 `初始資產`/`內部轉帳`/`代墊款` 的精準財務口徑、互動式 `DonutChart` + `TrendBarChart` 與 `#標籤與專案支出` 統計。
- **帳戶錢包 ([`app/(tabs)/wallet.tsx`](./app/(tabs)/wallet.tsx))**：資產分佈色條與多幣別折算餘額卡片。
- **快速記帳 ([`app/quick-add.tsx`](./app/quick-add.tsx))**：單排 Header、懶掛載、四則計算機、拆帳/標籤/專案、獨立 `AiComposerBar` 防卡頓、等高 `AiSkeletonDraftCard`、5 秒 `AutoCommitUndoBar` 與 `voice=1` Deep Link 直達語音。
- **固定收支與分期 ([`app/recurring.tsx`](./app/recurring.tsx))**：待確認草稿、分期進度條、暫停/恢復與手動檢查到期項目。
- **系統設定 ([`app/settings.tsx`](./app/settings.tsx))**：三主題切換、吉祥物設定、AI 自動入帳、專案帳本管理、固定收支入口、Cloudflare E2E 同步/發票載具 Modal、幣別匯率、帳戶/分類管理與 CSV/JSON 匯入匯出。

---

## 三、 系統架構與目錄結構

```mermaid
flowchart TD
    subgraph Client["GemLedger-26 Client (Android / iOS / Web)"]
        OS["Android 4x2 Widget + Quick Settings Tile + Deep Link"]
        Router["Expo Router v4 (app/)"]
        Themes["3-Preset Theme System (Fintech / Cyberpunk / Chiikawa)"]
        Store["Zustand Store (Recurring / Split / Auto-Commit 5s Undo)"]
        Adapter["ApiService (Single isGasEnv Adapter)"]
        Crypto["E2E Crypto (PBKDF2 + AES-256-GCM)"]
        GeminiDirect["Gemini Cascade: 3.5-flash-lite -> 3.6-flash -> 3.5-flash"]
        Fallback["Offline Rule Engine (fallbackParseTransaction)"]
        SQLite["Local-First: expo-sqlite / localStorage"]
    end

    subgraph CF["Cloudflare Backend (workers/gemledger-sync/)"]
        Auth["Auth Worker (Magic Link / Google OAuth)"]
        Sync["Sync API (Optimistic Lock + Conflicts[])"]
        Mail["Email Routing Worker (MOF e-Invoice CSV M/D)"]
        D1["Cloudflare D1 Database"]
    end

    OS --> Router --> Themes --> Store
    Store --> Adapter
    Adapter --> SQLite
    Adapter --> GeminiDirect --> Fallback
    Store --> Crypto --> Sync --> D1
    Auth --> D1
    Mail -->|Dedupe by invoiceNo| D1
```

### 目錄與關鍵檔案

```text
gemledger-26/
├── app/                          # Expo Router 頁面與導航
│   ├── _layout.tsx               # Root Stack + 初始化後非阻斷補跑到期週期規則
│   ├── quick-add.tsx             # 單排 Header 雙模式記帳 Modal（支援 Deep Link voice=1）
│   ├── recurring.tsx             # 固定收支與分期管理頁
│   ├── settings.tsx              # 系統設定（三主題、自動入帳、專案、E2E 同步與發票）
│   └── (tabs)/                   # index / budget / analytics / wallet
├── src/
│   ├── types/                    # ledger.ts (11 幣別、擴充欄位) / sync.ts
│   ├── theme/                    # ThemeContext.tsx / colors.ts (Fintech / Cyberpunk / Chiikawa)
│   ├── utils/                    # safeToSpend, aiAutoCommit, recurringEngine, reimbursement, invoiceCsv, deepLink, budget, analytics, currency, csvImport
│   ├── services/                 # database.ts, apiService.ts, e2eCrypto.ts, cloudSyncService.ts, widgetBridge.ts, geminiDirectService.ts, fallbackParser.ts
│   ├── store/useLedgerStore.ts   # Zustand 全域狀態管理
│   └── components/               # budget/, chiikawa/, quick-add/, settings/, ui/, 圖表與卡片元件
├── plugins/                      # withAndroidBuildFix.js, withAndroidQuickWidgets.js
├── workers/gemledger-sync/       # 獨立 Cloudflare Workers + D1 + Email Routing 後端專案
├── assets/chiikawa/              # 吉伊卡哇 / 小八 / 烏薩奇 角色圖檔 (12 張)
├── design-system/gemledger-26/   # 設計系統規範 (MASTER.md) 與 DTCG tokens.json
├── docs/images/                  # README 應用程式實機截圖
├── scripts/                      # version.mjs 與 build-apk.mjs
├── tests/                        # 13 個測試檔、147 項單元與整合測試
└── legacy-gas/                   # 歸檔之 Google Apps Script 舊版程式碼
```

---

## 四、 安裝、測試、部署與打包指南

### 1. 安裝與開發啟動

```bash
npm install
npm start       # Expo 開發伺服器
npm run web     # Web (Metro Bundler)
npm run android # Android 模擬器 / 實體機
npm run ios     # iOS 模擬器
```

### 2. 型別檢查與自動化測試（147 項測試）

```bash
npm run typecheck
npx tsc --noEmit -p workers/gemledger-sync/tsconfig.json
npm test
```

### 3. Web 部署、Android APK 打包與 Cloudflare Worker 設定

```bash
# 匯出 Web 靜態網站至 dist/
npx expo export --platform web

# 一鍵升級 Patch 版本號並編譯 Android Release APK
npm run release:apk
```

Cloudflare Workers + D1 + Email Routing 部署步驟詳見 [`workers/gemledger-sync/README.md`](./workers/gemledger-sync/README.md)。

---

## 五、 舊版 GAS 歸檔與開源授權

原 Google Apps Script + Google Sheets 原始碼保留於 [`legacy-gas/`](./legacy-gas/)。本專案基於 [MIT License](https://opensource.org/licenses/MIT) 授權開源。
