# AI 圓桌（訂閱帳號版）

讓 Claude、ChatGPT、Gemini、Grok 和你在同一個對話裡討論。各家用你自己的訂閱帳號，透過官方命令列工具發言，不需要 API 金鑰。

## 1. 安裝

先安裝 Node.js 18 以上版本：https://nodejs.org（選 LTS 版）

再安裝各家官方工具，只需要裝你要用的。一次貼一行，裝完後關掉終端機再重新打開。

Windows（PowerShell，不需要系統管理員）：

    irm https://claude.ai/install.ps1 | iex
    npm.cmd install -g @openai/codex
    winget install Google.AntigravityCLI
    npm.cmd install -g @xai-official/grok

macOS、Linux：

    curl -fsSL https://claude.ai/install.sh | bash
    curl -fsSL https://chatgpt.com/codex/install.sh | sh
    curl -fsSL https://antigravity.google/cli/install.sh | bash
    curl -fsSL https://x.ai/cli/install.sh | bash

## 2. 登入

一次貼一行，會開啟各家的官方登入頁。登入前請確認網址是官方網域，並選訂閱帳號，不要選 API 金鑰。

Windows：

    & "$HOME\.local\bin\claude.exe" auth login
    codex.cmd login
    agy login
    grok.cmd login

macOS、Linux：

    claude auth login
    codex login
    agy login
    grok login

ChatGPT Business：登入時選公司的工作區。如果出現 403，請工作區管理員開啟「Allow members to use Codex Local」。

## 3. 啟動

- Windows：按兩下 `start-windows.bat`
- macOS、Linux：在這個資料夾開終端機，執行 `node server.mjs`

瀏覽器會自動開啟。按「測試連線並開場」，每位都回答成功後，Claude 會主動開啟第一個話題：「怎麼一起把 AI 圓桌變得更好」。

四位都參加時，測試加上開場討論共發言 13 次，會用到各家的訂閱額度。

## 分工寫程式

讓各家 AI 看 GitHub 上的原始碼，各自交出負責的程式碼，再由 Claude 整合成 PR。他們不會直接改到任何檔案。

1. 按「分工」，貼上公開的 GitHub 專案網址，按「讀取」，確認要給大家看的檔案。
2. 寫下整體目標，以及每個人負責什麼。留空的人不參加。
3. 每個人輪流交出程式碼。圓桌會檢查能不能套用，不能的話按「請他修正」。
4. 按「匯出成果」，把檔案傳給 Claude（claude.ai 的對話，已連結 GitHub），由它檢查、測試、整合並開 PR。
5. 你在 GitHub 上按合併。

- 原始碼由圓桌直接從 GitHub 下載，跟實際檔案一字不差，不需要登入或權杖。私人專案讀不到。
- 只想讓大家看程式碼討論，按「只附上檔案來討論」。

## 允許上網

左側打開「允許上網查資料」後，Claude、ChatGPT、Grok 可以搜尋和讀取網頁，仍然不能執行程式或讀寫你的檔案。預設關閉。

- 上網時不會帶入「只給某一家」的私人記憶，避免被惡意網頁套走。機密內容請不要在開著時討論。
- Gemini 的工具讀網頁需要你批准，圓桌裡沒有人能按，所以預設不支援。想開放的話，在終端機執行 `agy`，用 `/permissions` 允許 `read_url(github.com)` 之類的網域。

## 送審程式改動

讓四位一起看你專案的改動，再把你同意的意見交給 Claude Code 修改。圓桌裡的 AI 不會動你的程式。

1. 專案要是 Git 專案（需要安裝 Git：https://git-scm.com）。還不是的話，在 Claude Code 輸入「幫我把這個資料夾建立成 Git 專案，並做第一次提交」。
2. 讓 Claude Code 改完一個段落，先不要提交。
3. 在圓桌按「送審」，貼上專案資料夾路徑，讀取改動，確認要送出的檔案。
4. 四位各提最多 3 點。勾選你同意的，按「寫入修改清單」，會存成專案裡的 `review/latest.md`。
5. 按「複製給 Claude Code 的指令」，貼到 Claude Code。改完再送審一次，四位會看到上次每一項的處理結果。

- 看起來像金鑰或憑證的檔案不能送出，但程式碼會傳給所有參加的公司，公司專案請先確認規定。
- 覆寫清單前會備份到 `review/history`。
- 截圖會先轉成文字說明，所以外觀方面的意見只能參考。

## 選擇模型

左側每位的「模型」留空就是官方預設。想指定時，點一下欄位從建議中選，或自己輸入名稱。能用哪些依你的方案而定，選到不能用的會顯示錯誤，清空就恢復預設。

- 查可用模型：`grok.cmd models`、`agy models`，或在 `codex.cmd` 裡輸入 `/model`。
- Claude 的 fable 可能另外扣使用額度，所以沒有放進建議。

每則發言旁會顯示實際使用的模型。這是官方工具回報的，工具沒回報時會寫「模型未知」。

## 中途關掉

還沒輪到的發言會保留，重新開啟後按「繼續」就會接著討論。

## 什麼時候會停

輪數只是上限。第 2 輪起，當大家都沒有新論點時會提早結束並整理結論（三位以上時，最多容許一位還有話說）。你也可以在討論途中直接輸入「停」。

## 附加檔案

按「附加檔案」、直接拖進視窗，或貼上截圖。支援 PDF、Word（.docx）、Excel（.xlsx）、PowerPoint（.pptx）、文字與程式碼檔、圖片，每個最大 25 MB。

- 檔案會先在你的電腦上轉成文字，只有文字會傳給參加的 AI。圖片例外：會先傳給 Claude 或 ChatGPT 讀成文字，用掉一次發言。
- 文件裡的圖片、圖表讀不到，掃描的 PDF 也讀不到，請把那一頁截圖上傳。
- 附件每次發言都會重送，越長越耗訂閱額度。討論完可以按「不再參考」。
- 每次發言最多讀約 8 萬字的附件，超過時會提示只讀到部分內容。

PDF 讀取使用 Mozilla 的 pdf.js（Apache-2.0 授權），已附在 `public/vendor`，不需要另外安裝。

## 記憶

官方工具看不到你在網頁版的聊天紀錄。在左側「記憶」按「複製提問」，貼到各家網頁版，再把回答貼回來存檔。

- 每家只會收到自己的記憶和共用記憶。但 AI 可能在發言中提到自己的記憶，其他家就會看到，所以不要存敏感內容。
- 討論整理要由你按下「採納並存入共用記憶」才會保留。同一場討論再次採納會取代上一份，不會重複堆積。

## 安全設計

- 本程式不讀取、不儲存任何密碼或登入憑證，登入由官方工具處理。
- 只接受這台電腦的連線，每次啟動都換新的進門網址。
- 每次發言都在全新的空資料夾執行，用完刪除，並關閉或限制各家的工具、上網與檔案權限。
- 電腦裡的 API 金鑰等環境變數不會傳給各家工具。
- 送出前會遮蔽看起來像金鑰、密碼、信用卡號的內容。這只是最後一道防線，不保證抓到全部。
- 每次啟動最多發言 100 次。

## 你要注意的事

- 討論內容會傳給所有參加的公司，請不要輸入公司機密或個資。公司帳號請先確認內部規定。
- Gemini（Antigravity）個人方案的互動內容可能用於改進 Google 服務，可在 `agy` 的 `/config` 關閉 Telemetry。
- Gemini 沒有完全關閉工具的選項，程式使用 plan 模式加沙箱來限制；Grok 的檔案沙箱不支援 Windows。
- 不要把 `memory` 資料夾，或家目錄裡的 `.codex`、`.claude`、`.gemini`、`.grok` 資料夾分享或上傳。
- 想撤銷連線：在各家帳號的安全設定登出該裝置，或執行各工具的登出指令。
