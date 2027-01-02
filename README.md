# VTuber 點歌系統 — macOS 版

來自原始上游 [sheng7337/twitch-song-request-system](https://github.com/sheng7337/twitch-song-request-system) **2026.12-5**（`4e2fbd6`），分支 **macos-upstream**，Mac build **3**，支援 **Apple Silicon arm64 與 Intel x64**。

本分支只保留上游功能與必要 macOS 適配；不加入 Windows 整合分支的雙向選歌相容 API、原有通知引擎、Clip 修補工具或其他自訂功能。原始上游的點歌／佇列、聊天室、獎勵、動畫／錄音、天氣、抽獎、模式、OBS／Streamlabs、VTube Studio、原生練唱台分頁與感謝名單均保留。

**這是原始碼開發測試版本，尚未經 Apple Developer ID 簽署或公證，不是已通過 Gatekeeper 的 .app／.pkg 安裝包。** 不會停用 macOS 的驗證功能。正式套件的簽署由維護者負責，使用者不需申請開發者帳號。

[Mac 安裝與使用](README_MACOS.md) · [上游功能說明](README_UPSTREAM.md) · [下載此分支原始碼 ZIP](https://github.com/samael-leung/twitch-song-request-system/archive/refs/heads/macos-upstream.zip)

在可信原始碼工作目錄中，`bash setup/install-mac.sh` 會檢查原生 Node.js、安全版本與 ffmpeg，安裝本機套件並保留已有設定。`Start-Mac.command`（或 `bash setup/start-mac.sh`）啟動；首次設定與 Twitch 授權在一般瀏覽器，設定完成後開啟 Chrome／Edge／Brave 獨立視窗。沒有這些瀏覽器時使用預設瀏覽器。

預設控制台 http://localhost:3000/dashboard ，所有上游 OBS 顯示層網址維持原樣；`.env` 的 PORT 可改連接埠。結束直播後在啟動 Terminal 按 Ctrl+C。練唱台另裝 macOS 版；不執行 Windows 的 Python／EXE／DLL。

後續「立即更新」及 Update-Mac 只下載此 Mac 分支的固定提交，檢查版本／build 與檔案，先在隔離目錄準備套件，備份後更新；失敗恢復原程式與套件。Git 工作目錄請使用 git 更新。歌曲、金鑰、設定、紀錄與素材不在更新包中。

測試：`npm ci --ignore-scripts` 後執行 `npm test`。新增 Mac 開窗、設定完成後開窗、原生 Python 路徑、更新來源及更新／失敗還原測試。原生 Apple Silicon／Intel CI 見 [macOS 工作流程](https://github.com/samael-leung/twitch-song-request-system/actions/workflows/macos.yml?query=branch%3Amacos-upstream)。實際瀏覽器開窗、麥克風、音訊路由與直播軟體仍需 Mac 實機確認。

目前 Linux 驗證：376 項測試全數通過；Chromium／Node／Flask 驗證天氣畫面、感謝名單設定、兌換編輯、Mac 控制台／設定入口、原生練唱台配對及合成音訊播放／暫停，沒有頁面程式錯誤。OS 邊界採替身；Apple Silicon／Intel 原生 CI 與實機仍需另外確認。
