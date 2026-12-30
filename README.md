# 📊 GemLedger-26 Mobile (v2.1.6) ── Local-First 跨平台多幣別 AI 智慧記帳系統

[![Version](https://img.shields.io/badge/Version-v2.1.6-047857.svg)](https://github.com/jaytsbo/gemledger-26-speach)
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
| **高對比跨幣別淨資產看板**、即時匯率同步、關鍵字搜尋與時間/帳戶/分類篩選（有篩選時才顯示重置鈕） | **月度總預算上限與分類配額**、安全/警示/超支狀態追蹤與快速設定精靈 | **SVG 甜甜圈結構圖 (`DonutChart`)**、收支趨勢圖、分類/帳戶維度切換與排行占比 |

### 2. 帳戶錢包、極速記帳、AI 智慧記帳與系統設定

| 👛 帳戶錢包 (`Wallet`) | ⚡ 極速記帳 (`Manual Quick Add`) | ✨ AI 智慧記帳 (`Gemini AI Bookkeep`) |
| :---: | :---: | :---: |
| <img src="./docs/images/app_wallet.png" alt="帳戶錢包" width="250" /> | <img src="./docs/images/app_quick_add_manual.png" alt="極速記帳" width="250" /> | <img src="./docs/images/app_quick_add_ai.png" alt="AI 智慧記帳" width="250" /> |
| **資產分佈色條**、自訂帳戶圖示、折算基準幣別餘額與資產占比進度條 | **單排精簡 Header + 計算機鍵盤**、11 國幣別即時換算、成對內部轉帳與連續記帳 | **獨立輸入框防卡頓 + 骨架載入卡**、多模態解析、單筆隱藏冗餘批次寫入鈕 |

### 3. 三主題切換與奶油吉伊卡哇陪伴模式

| ⚙️ 系統設定 (`Settings`) | 🧸 吉伊卡哇陪伴主題 (`Chiikawa`) |
| :---: | :---: |
| <img src="./docs/images/app_settings.png" alt="系統設定" width="250" /> | <img src="./docs/images/app_overview_chiikawa.png" alt="吉伊卡哇陪伴主題" width="250" /> |
| **三主題色塊切換器**（`Fintech` / `Cyberpunk` / `Chiikawa`）、本位幣別、帳戶/分類級聯管理與備份匯出 | **保留原版吉祥物角色、暖雲背景、對話氣泡、餵食互動與星星收集獎勵**（並強化淺色深可可字與深色輔助字對比） |

---

## 一、 專案背景與 v2.1.6 升級亮點

**GemLedger-26** 原為基於 Google Apps Script + Google Sheets 的無伺服器記帳系統（原始碼已完整歸檔於 [`legacy-gas/`](./legacy-gas/)）。目前為 **Local-First 原生行動優先架構（React Native 0.76 + Expo SDK 52 + Expo Router v4 + `expo-sqlite` + Gemini 3.5/3.6 Direct Multi-Modal Engine）**，一套程式碼同時支援 **Android APK、iOS 與 Web (Cloudflare Pages)**：

1. **三主題視覺系統 (`Fintech` 新預設 + 舊主題原魂保留)**：
   - **現代簡約 Fintech（預設）**：零背景粒子、零 HUD 準心框、純白/深炭灰高對比卡片＋翡翠綠重點色、`tabular-nums` 等寬數字對齊，開放日常大眾零壓迫使用。
   - **賽博霓虹 Cyberpunk**：完整保留動態極光神經網路 (`CyberNeuralBackground`)、HUD 準心邊框 (`HudReticle`) 與 AI 模型徽章，僅改善淺色不透明白卡與深色邊框可讀性。
   - **奶油吉伊卡哇 Chiikawa**：完整保留暖雲背景 (`ChiikawaWarmBackground`)、角色吉祥物 (`ChiikawaCharacterSprite`)、對話氣泡、餵食互動與記帳星星獎勵，並修正淺色 Hero 深可可文字 (`#3E2718`) 與深色輔助文字 (`#B89F8B`) 對比度。
2. **AI 記帳效能重構與精簡 UX**：
   - 拆離輸入框 State 至獨立 `React.memo` 元件 (`AiComposerBar`)，打字時不再重繪歷史對話與草稿卡；`AIDraftCard` 同步包裹 `React.memo`。
   - `app/quick-add.tsx` Header 壓縮為單排 `[X] [極速 | AI] [清除]`，並以 `visitedModes` 懶掛載非當前模式（切換後仍保留輸入草稿）。
   - 解析中顯示等高骨架卡 (`AiSkeletonDraftCard`，支援 `accessibilityLiveRegion` / `aria-busy` 與 reduced-motion)；範例膠囊僅於空對話顯示；`一鍵全部寫入` 僅於 `>= 2` 筆未寫入草稿時出現。
3. **全新月度預算管理 (`app/(tabs)/budget.tsx`)**：
   - 支援月度總預算上限、各分類預設預算與單月覆寫、批次設定精靈 (`BatchBudgetSetupModal`)、警示/超支狀態與即時預算提示吐司 (`BudgetAlertToast`)。
4. **資料主權完全本地化 (Local-First) 與三層模型級聯**：
   - 所有交易、自訂帳戶/分類、預算設定、匯率快取與 AI 對話草稿皆優先儲存於裝置本機 SQLite（Web/Node 自動切換 `localStorage`），零延遲讀寫、離線可用。
   - 直連 Google Gemini `v1beta` 多模態端點，內建三層模型級聯 (`gemini-3.5-flash-lite` $\rightarrow$ `gemini-3.6-flash` $\rightarrow$ `gemini-3.5-flash`) 與離線規則備援引擎 (`fallbackParseTransaction`)。

---

## 二、 核心功能模組

### 1. 總覽首頁與跨幣別淨資產看板 ([`app/(tabs)/index.tsx`](./app/(tabs)/index.tsx))
- **淨資產總覽卡 ([`NetWorthHeroCard`](./src/components/NetWorthHeroCard.tsx))**：採用 `tabular-nums` 等寬數字排版，整合 11 國幣別自動折算 (`TWD`, `USD`, `JPY`, `EUR`, `KRW`, `GBP`, `CNY`, `HKD`, `SGD`, `THB`, `AUD`) 與即時匯率更新。
- **完整查詢與日期分組明細**：保留關鍵字即時搜尋、時間（近兩日 / 年 / 月 / 日）、帳戶、分類篩選與下拉更新（`重置篩選` 僅在套用篩選時顯示）；Web 寬螢幕自動置中限寬 (`maxWidth: 960`)。

### 2. 月度預算管理 ([`app/(tabs)/budget.tsx`](./app/(tabs)/budget.tsx))
- **預算總覽與分類額度**：整合 [`BudgetHeroCard`](./src/components/budget/BudgetHeroCard.tsx)、[`CategoryBudgetCard`](./src/components/budget/CategoryBudgetCard.tsx)、[`CategoryBudgetEditSheet`](./src/components/budget/CategoryBudgetEditSheet.tsx) 與 [`BatchBudgetSetupModal`](./src/components/budget/BatchBudgetSetupModal.tsx)，記帳觸及警示/超支門檻時彈出 [`BudgetAlertToast`](./src/components/budget/BudgetAlertToast.tsx)。

### 3. 互動式財務分析儀表板 ([`app/(tabs)/analytics.tsx`](./app/(tabs)/analytics.tsx))
- **精準財務口徑 (`computeKPIStats`)**：計算「實質總收入」、「本期純支出」與淨現金流時自動排除 `初始資產`、`內部轉帳` 與 `代墊款`。
- **SVG 互動式雙圖表**：[`DonutChart`](./src/components/DonutChart.tsx)（支出/收入 × 分類/帳戶四象限切換）與 [`TrendBarChart`](./src/components/TrendBarChart.tsx)（按月/按年趨勢長條圖）。

### 4. 帳戶錢包視圖 ([`app/(tabs)/wallet.tsx`](./app/(tabs)/wallet.tsx))
- **資產分佈橫條與自訂帳戶卡片**：呈現正資產帳戶資金配置權重，折算基準幣別餘額與佔比進度條，點擊帳戶卡可直接跳轉首頁並套用該帳戶篩選。

### 5. 極速記帳與 Gemini AI 智慧記帳 ([`app/quick-add.tsx`](./app/quick-add.tsx))
- **⚡ 極速記帳模式 ([`ManualBookkeepView`](./src/components/quick-add/ManualBookkeepView.tsx))**：整合 [`CalculatorKeypad`](./src/components/CalculatorKeypad.tsx)（支援 `120+45` 行內算式求值）、11 幣別即時折算預覽與成對內部轉帳寫入。
- **✨ AI 智慧記帳模式 ([`AiBookkeepChatView`](./src/components/quick-add/AiBookkeepChatView.tsx))**：
  - **多模態輸入**：自然語言文字、**麥克風語音錄音 (`voiceRecorder.ts`)** 與 **相機／相簿收據壓縮辨識 (`mediaCompressor.ts`)**。
  - **流暢草稿確認 ([`AiComposerBar`](./src/components/quick-add/AiComposerBar.tsx) / [`AiSkeletonDraftCard`](./src/components/quick-add/AiSkeletonDraftCard.tsx) / [`AIDraftCard`](./src/components/AIDraftCard.tsx))**：輸入防卡頓、等高骨架載入、微調/單筆確認，以及 `>= 2` 筆草稿時的「一鍵全部寫入」。

### 6. 系統設定與資料可攜性 ([`app/settings.tsx`](./app/settings.tsx))
- 由各分頁右上角 [`SettingsGearButton`](./src/components/ui/SettingsGearButton.tsx) 進入。
- 提供 **三主題色塊切換**、淺深色切換、Chiikawa 吉祥物挑選、本位幣別與匯率 ([`CurrencyFxModal`](./src/components/settings/CurrencyFxModal.tsx))、帳戶/分類級聯管理、個人 Gemini API Key（原生端加密儲存於 `SecureStore`）及 CSV/JSON 匯入匯出備份。

---

## 三、 系統架構與目錄結構

```mermaid
flowchart TD
    subgraph Client["Expo React Native Client (Android / iOS / Web)"]
        Router["Expo Router v4 (app/)"]
        Themes["3-Preset Theme System (Fintech / Cyberpunk / Chiikawa)"]
        UI["UI Screens & SVG Charts"]
        Store["Zustand Store (useLedgerStore)"]
        Adapter["ApiService (Single isGasEnv Adapter)"]
        GeminiDirect["Gemini Direct Multi-Modal Service (geminiDirectService.ts)"]
        Cascade["Frozen Cascade: gemini-3.5-flash-lite -> gemini-3.6-flash -> gemini-3.5-flash"]
        Fallback["Offline Rule Engine (fallbackParseTransaction)"]
    end

    subgraph LocalStorage["Local-First Storage (src/services/database.ts)"]
        SQLite["Native: expo-sqlite (gemledger.db) + SecureStore"]
        WebLS["Web/Node: localStorage (MOCK_SHEET_DATA / MOCK_CUSTOM_SETTINGS)"]
    end

    Router --> Themes --> UI
    UI --> Store
    Store --> Adapter
    Adapter -->|Native| SQLite
    Adapter -->|Web / Node| WebLS
    Adapter -->|Text / Image / Audio| GeminiDirect
    GeminiDirect --> Cascade
    Cascade -->|429 / 503 / Offline| Fallback
```

### 目錄與關鍵檔案

```text
gemledger-26/
├── app/                          # Expo Router 頁面與導航
│   ├── _layout.tsx               # Root Stack (SafeAreaProvider + ThemeProvider + Store 初始化)
│   ├── quick-add.tsx             # 單排 Header 雙模式記帳 Modal（懶掛載）
│   ├── settings.tsx              # 系統設定（三主題切換、吉祥物、匯率、金鑰、CSV/JSON 匯入匯出）
│   └── (tabs)/
│       ├── _layout.tsx           # 4 分頁浮動底部導航列 + 中央 + FAB
│       ├── index.tsx             # 首頁總覽與交易明細時間軸
│       ├── budget.tsx            # 月度預算總上限與分類配額管理
│       ├── analytics.tsx         # 統計分析儀表板 (分類/帳戶結構 + 趨勢圖)
│       └── wallet.tsx            # 多幣別帳戶錢包與資產分佈條
├── src/
│   ├── types/ledger.ts           # 核心 TypeScript 型別與 11 幣別 / 3 主題定義
│   ├── theme/                    # ThemeContext.tsx / colors.ts (Fintech, Cyberpunk, Chiikawa)
│   ├── utils/                    # currency.ts, analytics.ts, budget.ts, chiikawaCompanion.ts, csvImport.ts
│   ├── services/                 # database.ts, apiService.ts, geminiDirectService.ts, fallbackParser.ts, mediaCompressor.ts, voiceRecorder.ts
│   ├── store/useLedgerStore.ts   # Zustand 全域狀態管理
│   └── components/               # budget/, chiikawa/, quick-add/, settings/, ui/, DonutChart, TrendBarChart, NetWorthHeroCard, TransactionCard, AIDraftCard
├── assets/chiikawa/              # 吉伊卡哇 / 小八 / 烏薩奇 角色圖檔 (12 張)
├── design-system/gemledger-26/   # 設計系統規範 (MASTER.md) 與 DTCG tokens.json
├── docs/images/                  # README 應用程式實機截圖
├── scripts/                      # version.mjs 與 build-apk.mjs
├── tests/                        # 92 項單元與整合測試 (ledger, ai-speed, data-layer, analytics-breakdown, budget, chiikawa-theme)
└── legacy-gas/                   # 歸檔之 Google Apps Script 舊版程式碼
```

---

## 四、 安裝、啟動、測試與打包指南

### 1. 安裝與啟動開發伺服器

```bash
# 安裝相依套件
npm install

# 啟動 Expo 開發伺服器
npm start

# 或直接啟動指定平台
npm run web       # Expo Web (Metro Bundler)
npm run android   # Android 模擬器 / 實體機
npm run ios       # iOS 模擬器
```

> 💡 **零設定離線體驗**：即使尚未填入個人 Gemini API Key，系統亦會自動載入預設種子帳務資料 (`localStorage` / `expo-sqlite`) 與本地規則解析引擎 (`fallbackParseTransaction`)，開箱即可完整體驗所有記帳、預算與圖表功能。

### 2. 型別檢查與自動化測試

```bash
# TypeScript 嚴格型別檢查
npm run typecheck

# 執行 92 項完整單元與整合測試 (node:test via tsx)
npm test
```

### 3. Web 靜態打包與 Android APK 發行

```bash
# 匯出 Web 靜態網站至 dist/
npx expo export --platform web

# 一鍵升級 Patch 版本號並編譯 Android Release APK
npm run release:apk
```

---

## 五、 舊版 GAS 歸檔說明

原 Google Apps Script + Google Sheets 版本之 `Code.gs`、`index.html`、`appsscript.json`、`.claspignore` 與 `.clasp.json.example` 已完整保留歸檔於 [`legacy-gas/`](./legacy-gas/)，供歷史版本對照參考。

---

## 📄 開源授權 (License)

本專案基於 [MIT License](https://opensource.org/licenses/MIT) 授權開源。
