# 🎵 VTuber 點歌系統

給 Twitch 實況主的點歌系統：觀眾用頻道點數點歌，歌單顯示在直播畫面上，你在一個控制台裡管理點歌、聊天室和直播場景。
在你自己的電腦上執行，免費、開放原始碼。

**[English](README_EN.md)** · **[新手入門（從零開始）](docs/STARTER_GUIDE_zh_TW.md)** · **[下載最新版本](https://github.com/samael-leung/twitch-song-request-system/archive/refs/heads/leihu-song-request-sync.zip)** · **[更新紀錄](CHANGELOG.md)**

![控制台：點歌佇列和聊天室](docs/images/dashboard-queue-zh.png)

---

## 可以做什麼

### 🎵 頻道點數點歌
- 觀眾兌換「點歌」並打上歌名，系統會比對你 Google 試算表裡的歌單：完全相同、打錯字、羅馬拼音、假名都找得到。
  找不到的歌先放到「待審核」，由你決定。
- **隨機點歌**獎勵：可以只從某個分頁抽（例如「隨機日語歌」），最近唱過的歌會冷卻幾天；很久沒被點的歌比較容易抽到。
- 每首歌記錄上次被點的時間和點歌的人，卡片上直接看得到；直播中重新啟動也不會弄丟歌單。
- 在控制台勾選哪些分頁可以被點、被抽（還在練的歌放在「待練勿點」就不會被點到，但雷虎練唱台照樣會準備）。

<img src="docs/images/overlay-zh.png" width="320" alt="直播畫面上的歌單">

### 🎤 雷虎練唱台（選用）
搭配 [雷虎練唱台 Leihu Singsing](https://github.com/LeihuTW/Leihu-singsing)：從 YouTube 做出伴奏和時間軸歌詞。
- 點歌進來可以自動準備伴奏，按「**🎤 練唱**」直接在雷虎練唱台打開這首歌，連 KEY 都調好。
- 雷虎練唱台的畫面就在控制台的分頁裡；也可以一次準備整份歌單，並替歌單找好 YouTube 連結。

### 💬 聊天室
- 每個分頁旁邊都有即時聊天室：搜尋、篩選、看之前的直播。要感謝或打招呼的事件（第一次發言、訂閱、小奇點、揪團、兌換）會標出來。
- 直接在控制台發言、回覆、封鎖／禁言、Shoutout、揪團、置頂訊息，以及完成或退還兌換。
- **直播畫面上的聊天室**（取代 OneComme）：四種樣式，有 Twitch 徽章和表情符號；被刪除的訊息會立刻消失。

<img src="docs/images/chat-overlay-zh.png" width="640" alt="直播畫面上的聊天室：面板和對話泡泡">

### 🔔 通知
取代 Streamlabs 的 Alert Box：追隨、訂閱、贈訂、小奇點和揪團，一次一則，用疊加層的主題和語言。
- 每一種都可以設定開關、最低門檻、顯示多久，以及 `alert-media` 資料夾裡的圖片、GIF、影片和音效（沒有的話用內建的提示音）；全部共用一個預設音效，也可以各自選。每個音效檔會自動調成一樣大聲。
- 到達一定數量就顯示**大型通知**（例如 50 人以上的揪團）；一次送出多份訂閱只顯示一則。
- 「**▶ 測試**」只顯示在直播畫面上，不會發到 Twitch。
- 通知和 🎟️ 兌換特效都是 🎞️ **動畫**：一次顯示一張圖（PNG、GIF、影片），有人兌換、追隨、訂閱…或過了幾秒就換下一張。也可以自己做，例如兌換「餵老虎」→ 吃東西 → 3 秒後吃飽了。

<img src="docs/images/alerts-zh.png" width="640" alt="直播畫面上的通知：圖在上和圖在左">

**🎟️ 兌換特效**（取代 TriggerFyre）：觀眾兌換頻道點數時播放音效、圖片／GIF／影片，放在畫面上你指定的位置。
- 一個兌換項目可以放好幾個音效，每次隨機播一個；可以顯示兌換的人和他打的字。
- 播完自動把兌換標成完成；沒有播的（關閉、跳過、排隊已滿）會退還點數。
- 模式可以暫停特效（例如唱歌時），之後再依序播放。

### 🎛 模式
「🎤 唱歌」「💬 聊天」「☕ 休息」……按一下就設定好 Streamlabs Desktop 或 OBS：場景、要顯示哪些來源、位置和音訊；
還可以暫停 Clip、在聊天室發一則訊息、切換控制台分頁。

### 🎬 Clip、感謝名單與揪團
- `!so` 送出 Shoutout 並播放對方的 Clip；`!watch` 播放 Twitch Clip 或 YouTube。
- `!tk` 感謝名單、`!endingtk` 片尾名單：揪團、訂閱、小奇點、新追隨、兌換、點歌和最活躍的觀眾。
- **搭配片尾名單揪團**：系統算好時間播片尾名單，名單結束 10 秒後剛好出發。

### 🎁 抽獎
在聊天室打關鍵字，或用頻道點數買抽獎券（可以跨好幾週，每種抽獎券給你選的群組，每人有上限）。每個獎品從自己的抽獎池抽，機率依張數，
在直播畫面上用 🎰 拉霸或 🎡 輪盤抽出；已經中過的人再被抽到就是 🍀 LUCKY。

### 🎭 情境點歌
觀眾寫下心情，Claude（Anthropic 的 AI）從你的歌單挑一首，並寫一句要發到聊天室的話（中文和英文）。你看過才會送出。
使用你自己的 Anthropic API 金鑰（每次選歌約 0.01–0.05 美元）。

### 🤖 聊天機器人（取代 Nightbot）
自己的指令（`!歌單` → 歌單試算表連結），有變數和冷卻時間；定時訊息會等聊天室有人講話才發。用你的帳號發言。

### 📱 提詞機
在防噴罩後面的平板上看雷虎練唱台正在播的歌詞和聊天室。

### 🐯 虛擬形象（veadotube mini、VTube Studio）
veadotube：觀眾兌換獎勵後跳出卡片，點一下要穿的衣服；可以設定幾分鐘後換回預設服裝。
VTube Studio：在控制台按快捷鍵、開關表情、換模型；兌換特效也能按快捷鍵，時間到自動還原。

### ☕ 休息中／準備中卡片
放在直播畫面上的倒數卡片，網址加上 `?min=10` 或 `?at=20:00` 就會倒數。

<img src="docs/images/cards.png" width="480" alt="休息中和準備中卡片">

### 🎨 主題和文字大小
五種主題（霓虹、日光、高對比、海洋、奶油咖啡），控制台和疊加層可以分開選，文字大小也可以調，版面不會跑掉。
控制台在手機上也能用，中英文介面。

<img src="docs/images/themes.png" alt="歌單疊加層的五種主題">

---

## 需要什麼

- Windows 電腦，以及 [Node.js LTS](https://nodejs.org)
- Twitch 帳號（要開啟雙重驗證，才能建立 Twitch 應用程式）
- Google 帳號：歌單放在 Google 試算表
- OBS Studio 或 Streamlabs Desktop
- 選用：[雷虎練唱台](https://github.com/LeihuTW/Leihu-singsing)、veadotube mini

---

## 開始使用

**第一次用、還沒有歌單？** 從 [新手入門（從零開始）](docs/STARTER_GUIDE_zh_TW.md) 開始 —— 不需要會寫程式。

**首次安裝**：安裝 [Node.js LTS](https://nodejs.org)，然後雙擊 `start_zh.bat`，跟著瀏覽器的安裝精靈走即可。

**每次直播**：雙擊 `start_zh.bat`，就這樣。控制台在 `http://localhost:3000/dashboard`。

**更新到新版本**：從 2026.12-4 開始，控制台出現「🆕 新版本」時按「**⬇ 立即更新**」就好，要做的步驟會列在控制台裡。2026.12-3 以前的版本要照[新手入門第 12 章](docs/STARTER_GUIDE_zh_TW.md#12-更新到新版本)手動更新最後一次 —— 你的設定不會被覆蓋。

> 每個分頁怎麼用：[docs/README_zh_TW.md](docs/README_zh_TW.md)。安裝和設定：[SETUP_zh_TW.md](SETUP_zh_TW.md)；不用安裝精靈的手動設定見 [SETUP_MANUAL.md](SETUP_MANUAL.md)。

---

## OBS 瀏覽器來源

控制台最上面的「**🎨 外觀與疊加層**」列出每一個網址和大小，可以直接「**複製**」。

| 來源 | 網址 | 尺寸 |
|---|---|---|
| 歌單 | `http://localhost:3000/overlay/index.html` | 960×1470，在場景裡縮小到 50%（480×735） |
| Clip 播放器 | `http://localhost:3000/clip-player/index.html` | 1920×1080 |
| 聊天室 | `http://localhost:3000/overlay/chat.html?style=panel`（或 `bubble`、`list`、`row` 橫向一排） | 例如 960×1080（`row`：3840×200），縮小到 50% |
| 通知 | `http://localhost:3000/overlay/animation.html?m=alerts&layout=vertical`（或 `horizontal` 圖在左） | 800×600（`horizontal`：1600×300），縮小到 50% |
| 兌換特效 | `http://localhost:3000/overlay/animation.html?m=effects` | 1920×1080，蓋住整個場景 |
| 自己做的動畫 | 「🔔 通知」分頁 → ⚙ | 1920×1080，蓋住整個場景 |
| 休息中卡片 | `http://localhost:3000/overlay/break.html` | 960×260，縮小到 50% |
| 準備中卡片 | `http://localhost:3000/overlay/break.html?card=opening` | 960×260，縮小到 50% |

歌單的自訂 CSS：
```css
body { background-color: rgba(0, 0, 0, 0) !important; margin: 0px auto; overflow: hidden; }
```

---

## 聊天指令（版主／台主限定）

| 指令 | 說明 |
|---|---|
| `!so <帳號>` | 送出 Twitch 的 Shoutout，播放指定頻道的隨機 Clip，並記錄到感謝名單 |
| `!tk` | 播放感謝名單，列出本場所有 `!so` 的頻道 |
| `!endingtk` | 片尾感謝名單：揪團、訂閱、小奇點、新追隨、兌換、點歌和最活躍的聊天觀眾 |
| `!watch <網址>` | 播放 Twitch Clip、YouTube 或影片連結 |
| `!replay` | 重播上一個片段 |
| `!stop` | 立即停止目前的播放 |

**感謝名單的背景圖**：把圖片（jpg／png／gif／webp）放進 `clip-player/sponsor-bgs/`，可以放很多張，每次隨機選一張；
重新啟動後生效。資料夾裡沒有圖片時，背景是深色。

---

## 授權 / License

[MIT](LICENSE)。雷虎練唱台（Leihu Singsing）是另一個軟體，有它自己的授權。


## 整合版 2026.12-4（2026-12-28）

已合併上游 **2026.12-4**（`a07da6a`），只更新本 repo 的 `leihu-song-request-sync` 分支。新增控制台一鍵更新、前後兩層天氣／下雪與積雪、觀眾兌換天氣、兌換項目原 ID 編輯、`!tk`／`!endingtk` 感謝名單的音樂／語音／時間設定，以及聊天室／提詞頁重連補訊息與字型修正。

**全部自訂功能保留**：練唱台雙向選歌、永久配對、點歌者／KEY／佇列、原有通知與兌換錄音、原有顯示層網址、Clip 即時取消暫停修正、獨立控制台視窗與設定完成後補開、原命令列設定工具。新舊動畫及錄音可並存，既有設定不遷移、不重設。練唱台 2.4.6 可繼續搭配，不需再執行練唱台 Update.exe。

**這次仍需手動更新點歌系統**：[下載整合分支 ZIP](https://github.com/samael-leung/twitch-song-request-system/archive/refs/heads/leihu-song-request-sync.zip)，依[手動更新](docs/STARTER_GUIDE_zh_TW.md#手動更新)關閉程式後複製新版程式到原資料夾，再執行 `start_zh.bat`。ZIP 不包含 `.env`、金鑰、個人設定、歷史紀錄或 `alert-media`；請保留這些資料。

之後使用 Windows 啟動腳本，遇到新版可在控制台按「立即更新」。**更新來源固定為這個整合分支**：先取得提交 SHA，再讀取同一提交的版本與下載 ZIP，檢查整合標記及必要自訂模組；不會改裝原作者 ZIP。更新先備份程式，保留資料，並記住成功安裝的來源以便下次清理已淘汰的程式。使用 Git／直接 `npm start` 時依說明更新。

驗證：354 項 Node 測試全部通過。Chromium／Node／Flask 使用合成音訊驗證新天氣前後畫面、感謝名單設定、兌換原 ID 編輯、整合更新連結、原有兌換錄音及新動畫實際播放／結束、雙向選歌與點歌者、舊分頁及自訂設定。既有 220 個 UI ID 與全部具名前端函式保留，沒有頁面程式錯誤。Twitch、AI、開窗與外部服務使用受控測試資料；Windows PowerShell 更新／還原、實際直播軟體及 Twitch 權限仍需實機驗收。

## 整合版 2026.12-3（2026-12-20）

合併上游動畫狀態機、只需 Twitch 的初次設定、稍後補讀點歌試算表、淘汰賽與顯示層語言修正。**原有通知、兌換錄音、依序／同時播放、音量、VTube Studio 特效與原本的 OBS／Streamlabs 網址全部保留**，在「🔔 通知 → 原有通知與兌換錄音」展開設定並可加入新的原有特效。新動畫另有編輯器及 `/overlay/animation.html?m=...` 網址；新建立的內建動畫範本先關閉，避免重複播放或誤退原錄音兌換。改用新動畫時，可自行啟用並停用對應的原有特效。

修復獨立視窗的另一個啟動情況：啟動腳本請求開窗時若尚未完成設定，先開精靈並記住語言／分頁；Twitch 設定完成後自動補開一次，使用實際連接埠。重複寫入設定不會重複開窗；手動開窗會清除待開請求，找不到瀏覽器時保留重試並記錄原因。先前 `listeningPort` 修復仍保留。請使用 `start_zh.bat`／`start.bat` 啟動；原本的命令列設定與修復 ZIP 均保留。

驗證：323 項 Node 測試全數通過，包含設定完成後補開、語言／分頁、重試與去重、原錄音設定完整保留、新動畫不誤暫停／退還原兌換。Flask／Node／Chromium 實測雙向選歌與點歌者、舊設定與分頁、新舊錄音的實際 WAV 播放與結束回報、新動畫建立／儲存／顯示層，沒有頁面程式錯誤。前版 220 個 UI ID 與所有具名前端函式保留。Windows 瀏覽器程序邊界以模擬測試；實際 Windows 彈窗與直播軟體仍需實機確認。此次練唱台上游未更新，沿用 2.4.3，不需重裝或重新分軌。

## 點歌系統獨立視窗修復（2026-11-25）

若啟動後沒有獨立 Chrome／Edge 控制台，也沒有 `[stream-window] Opened the dashboard in its own window` 記錄，本分支已修正開視窗 API 引用作用域外 `listeningPort` 的錯誤。ZIP 安裝可套用 [Stream-Window-Fix.zip](repair/Stream-Window-Fix.zip)：先關閉點歌系統，解壓縮後執行 `Install.cmd` 並指定點歌專案資料夾，再雙擊專案的 `start_zh.bat`。修復包只修改已知錯誤運算式，備份原檔、保留其他自訂程式與所有設定；未完成初次設定時仍開安裝精靈。直接執行 `npm start` 僅啟動伺服器，獨立視窗由 Windows 啟動腳本呼叫。

## 整合分支與 Clip 修正

`!so` 找到 Clip 卻沒有播放，若記錄顯示 `Queued ... held`，代表目前模式勾選了「這個模式時暫停播放 Clip」。可先切換到沒有暫停 Clip 的模式（例如聊天模式）；本分支也修正了編輯目前模式時取消勾選不會即時生效的問題，現在取消勾選便會立即播放佇列，且不會重套場景、音量或聊天室訊息。Twitch 因未開台或對自己 Shoutout 而拒絕公告，不影響 Clip 本身。

較舊、尚未含兌換特效的 ZIP 安裝可使用 [SO-Clip-Hold-Fix.zip](repair/SO-Clip-Hold-Fix.zip)，依內附說明停止程式、執行修復後重新啟動；只修復已知版本的 `server/modes.js`，保留備份並拒絕覆寫不明自訂版本。設定、金鑰、歌曲配對與模式資料均不修改。此修復屬於 Node.js 點歌系統，無須更新練唱台的 Update.exe。

## 雷虎練唱台雙向同步

本分支以 [sheng7337/twitch-song-request-system](https://github.com/sheng7337/twitch-song-request-system) 的 2026.12-3（`a8ac555`）為上游，保留原生雷虎整合、聊天室、模式切換與佇列保存，再加入練唱台 1.6.9 使用的 `/api/integrations/leihu/selection`。修復畫面的同步 404 不需要重裝練唱台或安裝 ngrok；已下載原作者 ZIP 者可直接套用相容修復包。兩個整合 repo 都只更新 `leihu-song-request-sync` 分支。部署與修復方式見 [LEIHU_INTEGRATION.md](LEIHU_INTEGRATION.md)。

本次合併新增聊天室顯示層、主題／字體、造型切換、片尾揪團、提醒、兌換特效、記錄檔與斷線恢復，保留原本的同步、配對、佇列、Clip 即時恢復及命令列設定精靈（`setup*.bat` / `setup*.ps1`）。

2026-11-29：合併 2026.11-4 及各分頁說明，保留全部自訂整合與獨立視窗修正。新增機器人指令／計時器、獎勵用途與情境點歌、手機提詞、Clip 音量處理及最新 Clip 選項；說明連結使用本整合分支。

2026-12-08：合併上游 2026.12-1：關鍵字／抽獎券抽獎與拉霸／輪盤畫面、VTube Studio 快捷鍵／表情／模型／換裝、LEIHU_GPU 顯示卡選擇與情境點歌記錄排序。保留全部原有功能、雙向選歌／永久配對、點歌者／KEY、獨立視窗開啟修正、`!so` Clip 即時取消暫停、舊 CLI 設定與修復 ZIP。更新後重新啟動並重新整理控制台；使用訂閱者／VIP 抽獎券時，依提示重新授權 Twitch。

2026-12-14：合併上游 2026.12-2，加入淘汰賽抽獎／背景音樂／對戰音效、獨立抽獎預演、揪團建議、情境點歌設定位置調整與待宣讀事件修正。保留全部既有功能、雙向選歌、永久配對、點歌者／KEY、獨立視窗修正、Clip 立即取消暫停、舊 CLI 設定與修復 ZIP。更新後重新啟動及重新整理；追隨頻道建議與管理員抽獎券可依提示補授權。
