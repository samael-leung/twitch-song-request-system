# Mac 安裝與使用

目標：macOS 14 以上、Apple Silicon arm64 或 Intel x64。請使用可寫入且路徑固定的原始碼資料夾，例如 `~/Applications/TwitchSongRequest`。

## 發佈狀態

目前是未經 Apple 簽署／公證的原始碼測試版，沒有已受 Apple 驗證的 .app／.pkg。以下是可信原始碼的開發安裝流程，不是 Gatekeeper 驗收聲明；不提供停用驗證或移除隔離標記的操作。使用者不需要 Apple Developer 帳號。

## 準備環境

- 安裝原生 Node.js 24 LTS（https://nodejs.org/），Apple Silicon 用 arm64，Intel 用 x64。腳本會檢查版本是否符合上游安全版本要求。
- 安裝 ffmpeg；已有 Homebrew 時可用 `brew install node@24 ffmpeg`。本安裝腳本不自行安裝 Homebrew。
- Apple Silicon 不使用 Rosetta 執行這個專案或 Node.js。JavaScript 套件會在該台 Mac 安裝，不複製 Windows 的 node_modules。

## 安裝與啟動

1. 將可信原始碼放到固定資料夾，在 Terminal 進入該資料夾。
2. 執行 `bash setup/install-mac.sh`。會安裝鎖定套件、檢查模組；缺少 Node／ffmpeg 且已有 Homebrew 時安裝所需項目。不會覆蓋已有的 .env、設定或素材。
3. 用 `Start-Mac.command` 或 `bash setup/start-mac.sh` 啟動；英文入口為 Start-Mac-English.command。
4. 首次設定與 Twitch 登入用平常的瀏覽器。完成後自動開啟獨立 Chrome／Edge／Brave 控制台；若尚未安裝這些瀏覽器則沿用預設瀏覽器。請保留 Terminal，Ctrl+C 停止伺服器。

預設 http://localhost:3000/dashboard ，首次設定 http://localhost:3000/setup?lang=zh-TW 。`.env` 的 PORT 同時用於啟動及開窗。再次啟動會沿用同一資料夾的伺服器；別的程式占用此埠時，不會關閉它，請先結束衝突的程式或自行更改 PORT。

## 練唱台、OBS 與 Streamlabs

練唱台請使用獨立的 [macOS 練唱台分支](https://github.com/samael-leung/Leihu-singsing/tree/macos-upstream)。先完成該分支的原生 Python 安裝，啟動過一次以記住路徑；或在 .env 設定 `LEIHU_ROOT=/Users/你的帳號/Applications/LeihuLiantai`。自動尋找 `.venv/bin/python`，也可用 LEIHU_PYTHON 指定原生執行環境。從 Windows 搬來的 python.exe 不會自動選用；Mac 不使用 LEIHU_GPU 的 CUDA 選擇。

OBS／Streamlabs 控制仍採上游的本機 WebSocket 協定，主機、連接埠與權限在 Mac 上重新確認。顯示層網址和功能不變。Mac 的音訊擷取與路由需要在 OBS／Streamlabs 個別設定；獨立瀏覽器 profile 不代表已完成 macOS 應用程式音訊隔離。麥克風與螢幕錄製權限由 macOS 系統設定管理。

## 搬移已有設定

先關閉兩台電腦的程式，複製 .env、Google 金鑰（如有）、上游共用的個人設定 JSON、chat-logs 及 alert-media 等素材到相同相對位置。保留 Twitch／獎勵／歌單設定，但在 Mac 修正 Windows 絕對路徑、LEIHU_ROOT、LEIHU_PYTHON 及音訊裝置。不要在聊天或 Git 上傳金鑰。

Windows 整合版另加的舊通知／錄音特效 JSON 不會在本上游 Mac 版自動轉換；素材可複製到 alert-media，再用上游動畫設定連接兌換項目。

不複製 Windows node_modules、Python、EXE 或 DLL；在 Mac 重新安裝套件。已處理歌曲屬於練唱台資料夾，依練唱台 Mac 說明搬移，不需由點歌系統重新處理。

## 更新與修復

Windows 的整合分支與本 Mac 分支分別更新，不互相覆寫。控制台一鍵更新需透過 Start-Mac 啟動，並且不是 Git 工作目錄。它固定下載本 Mac 分支的一個提交，核對同提交的 package 版本與 Mac build，先下載／安裝新的純 JavaScript 套件到隔離目錄，再備份及套用程式；失敗恢復舊程式與 node_modules。只有仍符合前次安裝內容的已淘汰程式檔會移到備份，手動修改及個人設定保留。

備份位於 logs/mac-update-*/backup。手動執行 Update-Mac.command 前先停止伺服器。Git 安裝使用 git pull；需要修復套件時用 Repair-Mac.command，或重新執行 `bash setup/install-mac.sh`。這些動作不會刪除設定／紀錄／素材。

## 驗證範圍

自動測試包含上游功能、Mac 瀏覽器指令與路徑（OS 邊界使用替身）、設定完成後只開一次視窗、固定 Mac 更新來源、同版本新 build、ZIP／更新資料保留與故障還原。Chromium 可驗證控制台、設定、顯示層與音訊流程；不代表 Mac 音訊／權限或 Apple 簽署驗收已通過。

目前自動測試共 376 項全數通過。瀏覽器驗證使用真實 Node／Flask 路由與合成音訊，外部 Twitch／Google／AI 與原生 OS 動作使用受控資料，未送出真實聊天室訊息或修改直播設定。

## 2027-01-02：上游 2026.12-5／Mac build 3

合併 4e2fbd6 的點歌紀錄／兌換補收與重試、抽獎公平性、重複點擊及原子寫檔修正；保留所有 Mac 平台適配。`config.local.json` 是個人設定，不會被更新覆蓋。若以前直接改 server/config.js，請從 logs/mac-update-*/backup 的備份比對，將設定移入 config.local.json；歌單外觀改用 OBS 的自訂 CSS。更新後重新整理 OBS 歌單與動畫來源。
