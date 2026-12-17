# dsh-unattended-mode

[English](README.md) | [简体中文](README.zh-CN.md) | 繁體中文（香港）

DeepSeek Harness 外掛：為啟用了官方 **Auto review / 自動審查** 的工作階段提供「無人值守」開關。

## 功能

- 只在目前工作階段的官方權限預設為「自動審查（Auto review）」時，在輸入列的官方自動審查控制項旁顯示「無人值守」按鈕（`conversation.input.left` 插槽）。
- 按下按鈕啟用：將目前工作階段的審批策略由 `ask` 改為 `never`。之後 Auto Review 的拒絕不會再彈出人工審批，而是立即返回 `AUTO_REVIEW_DENIED`。
- 啟用後會在下一次模型步驟注入一則上下文訊息，包括：
  - 清楚標示「無人值守模式：已開啟 / ENABLED」；
  - 目前審批策略為 `never` 與 `AUTO_REVIEW_DENIED` 的說明；
  - 使用者可編輯的 Prompt 內容。
- 停用時恢復 `ask` 策略，並注入「無人值守模式：已關閉 / DISABLED」狀態，告知模型之前的無人值守 Prompt 不再適用。
- 如果使用者在啟用期間從官方控制項切換離開 Auto review，或把審批策略改回 `ask`，外掛會自動結束無人值守模式並注入關閉狀態，避免按鈕狀態與實際審批策略不一致。
- 按下按鈕旁邊的鉛筆圖示可以編輯並儲存 Prompt；內容儲存在目前 profile 的外掛設定 `dsh-unattended-mode.prompt`（最多 20000 個字元），修改即時生效，無需重新載入外掛。
- 亦支援指令：`/unattended-mode on`、`/unattended-mode off`、`/unattended-mode status`。

## 安裝

在 DSH 的 Plugins 頁面選擇 **Add plugin**，加入本機外掛目錄（儲存庫根目錄，或你複製後的本地絕對路徑）：

```text
./dsh-unattended-mode
```

此 bundle 的 `engines.dsh` 為 `^0.3.0-rc.3`，適用於目前執行的 DSH 0.3.0-rc.3。

## 行為與界限

- 只更改目前工作階段的 `approval/policy`；不會更改全域預設策略或其他工作階段。
- Auto review 的審核邏輯、拒絕文案與 `AUTO_REVIEW_DENIED` 錯誤碼仍由官方 `@deepseek-ai/dsh-experimental-auto-review` 實作；本外掛只會開啟官方 `never` 分支所需的審批策略與 override。
- 外掛注入的訊息來源是 `source.kind = "unattended-mode"`，因此不會被 Auto Review 誤當成新的使用者授權；即使用戶 Prompt 中寫有額外授權，審核仍按官方規則運作。
- 注入會透過官方 `agent.inject()` 進入下一次模型步驟（閒置時為下一輪）；不會主動喚醒閒置工作階段。
- 停用無人值守模式時，只要目前仍是 Auto review，就會恢復官方常規的 `ask` 策略；即使啟用前的有效預設策略已經是 `never`，停用仍會恢復 `ask`。
- 如果外掛被卸載或熱重新載入，使用中的工作階段會執行一次 `/unattended-mode off` 並恢復策略。工作階段 Agent 被銷毀（關閉工作階段或重新啟動應用程式）時，亦會把 `ask` 寫回日誌並結束無人值守模式，避免已休眠的工作階段停留在 `never`；因此無人值守模式只會在目前使用中的工作階段期間保持啟用，不會跨應用程式重啟保留。

## 開發

```sh
pnpm install
pnpm test
pnpm run check
```

Host 入口為 `index.js`，瀏覽器模組為 `client.js`，沒有建置步驟。

## License

[MIT](./LICENSE) © 2026 KouTakutenn
