# 整合分支更新（2027-01-02）

合併上游 2026.12-5（4e2fbd6），保留所有個人功能與各自分支更新來源。原有通知／兌換錄音、雙向選歌、點歌者／KEY／兌換／佇列保存、Clip 暫停與獨立視窗修正均保留。新增 config.local.json、原子寫檔與上游退點／紀錄表／抽獎／連點修正。更新後依下方 2026.12-5 的「需要動手」操作，毋須重裝練唱台。

# 整合分支更新（2026-12-28）

合併上游 2026.12-4（`a07da6a`），保留雙向選歌、配對／點歌者／KEY／佇列、原有通知／兌換錄音、Clip 暫停修正、獨立控制台視窗與 CLI 設定。加入天氣、兌換編輯、感謝名單設定與一鍵更新。一鍵更新固定到本整合分支的提交，驗證整合標記／必要模組，避免未來更新覆蓋自訂功能。這次先依手動步驟更新點歌系統；既有練唱台 2.4.6 不需重裝。

# 整合分支更新（2026-12-20）

合併上游 2026.12-3（a8ac555），保留全部既有功能並加入新動畫系統；原有通知／兌換錄音、播放佇列與同時播放、舊網址與設定檔完整保留。新內建動畫範本預設關閉，避免重複播放、誤暫停或誤退原錄音兌換。修復啟動時先進設定精靈、完成設定後未補開獨立視窗：記住開窗請求，完成後以原語言／分頁及實際連接埠補開一次。雙向同步、配對、點歌者／KEY、Clip 取消暫停修正、舊 CLI 與修復 ZIP 保留。323 項測試及新舊音訊瀏覽器檢查通過，依賴鎖定版本不變。

# 整合分支更新（2026-12-14）

合併上游 2026.12-2（5acb007）：淘汰賽抽獎、背景音樂／對戰音效、獨立預演、揪團建議與事件宣讀修正。保留雙向同步、永久配對、點歌者／KEY、獨立視窗開啟、Clip 立即取消暫停、舊 CLI 設定、修復 ZIP 與全部既有功能。所有依賴鎖定版本不變，lockfile 僅更新應用程式版本。

# 整合分支更新（2026-12-08）

合併上游 2026.12-1（44d1283），加入關鍵字／抽獎券抽獎、拉霸／輪盤畫面、VTube Studio 操作與換裝、LEIHU_GPU 顯示卡指定和情境點歌記錄排序。保留所有既有功能，包含雙向選歌與永久配對、點歌者／KEY、獨立視窗修正、即時取消 Clip 暫停、舊 CLI 設定及兩個 ZIP 修復工具。套件版本與安全鎖定不變；lockfile 僅同步應用程式版本。

# 整合分支更新（2026-11-29）

合併上游 2026.11-4 與各分頁說明（bdd83ed），保留雙向選歌、永久配對、點歌者／KEY、Clip 即時取消暫停、獨立視窗修正、舊 CLI 設定與兩個 ZIP 修復工具。新增機器人指令／計時器、情境點歌、獎勵用途與分頁範圍、手機提詞器及 Clip 響度／最新選項。說明連結改用本分支，提詞器網址使用實際連接埠。既有相依套件鎖定版本不變，只加入上游要求的 Anthropic SDK。

# 整合分支修復（2026-11-25）

修正 `/api/stream-window` 使用作用域外 `listeningPort`，導致 Windows 啟動腳本無法開啟獨立控制台。現在使用伺服器實際監聽的連接埠，並記錄開視窗失敗的原因；保留 Chrome／Edge、語言、控制台／練唱分頁與初次設定流程。提供會備份且只替換已知錯誤運算式的 ZIP 修復工具，保留所有既有自訂功能與資料。

# 整合分支更新（2026-11-23）

合併上游 2026.11-3（fa90879），保留所有既有自訂整合、Clip 即時取消暫停與舊版 SO 修復工具。新增提醒、兌換特效、暫停 Clip 清單與立即播放、記錄檔、音量正規化及斷線後補回兌換。編輯目前模式的兌換特效暫停也會即時生效。

# 整合分支更新（2026-11-21）

合併上游 2026.11-2（333337d）：聊天室顯示層、主題與字體大小、造型切換、片尾揪團、依歌名與歌手區分歷史。保留雙向同步、永久配對、點歌者與佇列、原有命令列安裝精靈、安全依賴及目前模式取消 Clip 暫停後立即播放的修正。README 修正為一般檔案。

# Changelog / 更新紀錄

版本號是 `YYYY.MM-W`：年、月（兩位數），以及這是該月第幾個發佈週末（以週六算）。兩個週末之間的緊急修正
會加上 `.N`（`2026.11-1.1`）。目前的版本顯示在控制台最上面的「**🎨 外觀與疊加層**」。更新前請先看「⚠ 需要動手」。

Versions are `YYYY.MM-W`: the year, the month (two digits) and which release weekend of that month it
is, counted by its Saturday. A hotfix between weekends adds `.N` (`2026.11-1.1`). The version shows in
the dashboard under **🎨 Look & overlays** (at the top). Read **⚠ Action needed** before updating.

---

## 2026.12-5 — 2026-12-31

### 繁體中文

#### ⚠ 需要動手

- 在 OBS 裡**重新整理**點歌歌單和動畫（通知、兌換特效、自己做的動畫）的瀏覽器來源。
- **改過 `server/config.js` 或 `overlay/index.html` 的話**：這次更新會換掉它們，你改的版本在 `backup\2026.12-4`。
  比對門檻、隨機權重、辨識語言這些值，改寫進 `.env` 旁邊的 `config.local.json`（[說明](SETUP_zh_TW.md#設定檔說明)）；
  歌單的高度和捲動速度，改用 OBS 歌單來源的「自訂 CSS」（[說明](docs/features/overlays_zh_TW.md#歌單顯示層)；加高的話來源也要加高），
  透明度用「🎨 外觀與疊加層」。之後更新就不會再被蓋掉。
- **改過點歌紀錄表標題列的話**：程式現在會檢查第一列，要有 `total_requests` 這個標題（原本在第 3 欄），不然點歌紀錄會停用，控制台上方會提示。
  把標題改回來，一分鐘內就會恢復。
- **兌換項目或分頁名稱有「#」的話**：重新啟動後壞掉的 🎲 隨機點歌，要在「🎟️ 兌換」重新設定一次（見下面的修正）。

#### 修正

- **連點兩下「✓ 唱完了」或 ✕，下一首也被處理**：按 ✓ 會把還沒唱的下一首也算唱完（兌換被標成完成），按 ✕ 會連下一首一起移除並退點。
  現在按一下之後的半秒內不會再處理第二下，待審核的 ✓、「▶ 加入歌單並準備」和「＋ 加入（分頁）」、🎭 的送出和 🎲 重抽也一樣；拖曳途中清單變了，也不會移到別首。
- **名稱有「#」時，重新啟動後所有 🎲 隨機點歌都失效**：兌換項目或分頁名稱有「#」（例如「隨機點歌 #1」），存進設定時「#」後面會被當成註解，
  重新啟動後 🎲 不出歌也不退點，再設一次 🎲 還會清掉其他 🎲。欄位名稱、OBS 密碼裡的「#」也一樣。現在這些設定會原封不動保留。
- **啟動時網路還沒連上，Twitch 就不會再連**：電腦剛開機、網路還沒好就啟動程式時，兌換、聊天室、指令、追隨全部沒反應，要重新啟動才會好。
  現在會每 5 秒再試一次，網路好了就自己連上，也會補做開台狀態和 🎁 抽獎券的檢查。
- **🎁 取消抽獎時 Twitch 出錯，剩下的抽獎券就不會退**：退點途中 Twitch 出錯或斷線，之後沒有任何方式能再退；被拒收的抽獎券退點失敗時，聊天室仍說已經退還。
  現在沒退成的會在程式重新啟動、重新連上 Twitch，或按「**↻ 再試一次**」時再試，每張剛好退一次；退成功才在聊天室說。全部退完之前不能刪除抽獎券的兌換項目。
  觀眾剛買抽獎券、還在確認身分時按取消，那張也會退還（之前會留在已取消的抽獎裡）。用 ↩ 移除參加者時退點失敗、確認不了的抽獎券、
  退點途中程式關掉的，之後也都會再退；程式關著時買的、抽獎結束後才看到的抽獎券也會退。還有沒退的券時，不能刪除這個抽獎；
  刪除兌換項目或整個抽獎前，也會先向 Twitch 確認沒有漏掉的券；超過一天前買的，退點時不會在聊天室說。用 ↩ 移除的人，退點途中剛好補收也不會重新參加，名單上會寫「用 ↩ 移除」。
  抽獎券的兌換項目先在 Twitch 上刪掉的話，不會再卡在「還沒退」，「🗑 刪除 Twitch 上的兌換項目」也照常能用。
- **退點時 Twitch 剛好出錯，就沒退**：移除歌曲（✕）等退點遇到 Twitch 暫時出錯時只試一次。現在會再試兩次；還是不行，控制台會跳出提示，
  可以到「💬 聊天室 → 待處理兌換」自己退。
- **找 YouTube 連結途中按「停止」，整個程式當掉**：歌單有幾百首還沒有連結時，搜尋途中按停止會讓程式直接結束，控制台、OBS 歌單、兌換全部中斷。現在只會停止搜尋。
- **OBS 歌單的待唱清單捲出畫面，變成一片空白**：待唱 6 首以上、短時間內連續有人點歌後，唱到剩 5 首以內時，清單會一直往上捲走，只剩「5 首等待中」。現在會停在原位顯示。
- **🎞️ 動畫播放中按「⏸ 暫停」沒有用**：有固定秒數的特效正在播時按暫停，排隊的（連暫停之後才兌換的）還是全部播完，兌換也都標成完成；播放中改秒數或圖片，排隊的也還用舊設定。
  現在播完目前這個就停，其他的等著；排隊的會用改過的設定。
- **🎞️ 特效播放中 OBS 重新載入，畫面最多卡 70 秒**：設成「音效結束時」的特效還在畫面上時，OBS 重新載入來源（或在「🔔 通知」改這台動畫），
  圖片會留在畫面上，其他兌換一直排隊。現在 5 秒後就離開。
- **程式關閉或重新啟動期間的點歌兌換，不會進歌單**：直播中更新或程式當掉重開時，觀眾在這段時間兌換的 🎤、🎲、🎭 會留在 Twitch 自己的佇列，歌單和待審核都看不到。
  現在重新連上 Twitch 時會補收（程式關閉不到 6 小時的話），已經在歌單或聊天紀錄裡的不會重複加；補收時 Twitch 出錯會再試，不會漏掉。
  程式關著時兌換的其他項目（特效、換裝、天氣等）不算數，開程式時會退點，不會突然播出；只有程式建立的兌換項目才能自動退，
  關閉超過 6 小時的話也不會退（例如收播後隔天才開），這些會留在 Twitch 的兌換佇列裡。剛開程式那一刻兌換的，不會退了點又播出。
- **🎁 截止前打了關鍵字的觀眾被丟掉**：最後一刻很多人同時輸入關鍵字時，每個人要先問 Twitch 是否追隨，截止時還沒問完的全部作廢。
  現在截止前輸入的都算數；第一次抽之前會等他們都加進來。
- **🎁 有追隨的訂閱者、VIP、管理員，抽不到「追隨者」獎品**：他們顯示已參加，卻不在只從追隨者抽的獎品裡。現在有追隨就算追隨者（創始訂閱者也會查訂閱等級）；Twitch 查不到時，有徽章的人照樣能參加。
- **🎁 連點 ▶ 一次抽出兩位得獎者**：獎品有 2 位以上得獎者時，連點兩下或還在轉時再按，會抽出兩位（聊天室恭喜兩位，畫面只演一位）。現在上一輪演完才能再抽；抽獎中途按取消或完成，也不會再抽出得獎者或顯示名單和 🏆 錦標賽。
- **🎁 一直有人參加時，抽獎截止不了**：「⏹ 截止」要按三次確認，但每有一個人參加畫面就重畫，確認又從頭開始。現在確認中不會被打斷。
- **一鍵更新會蓋掉自己改過的設定**：說明教大家直接改 `server/config.js`（比對門檻、隨機權重、辨識語言）和 `overlay/index.html`（歌單高度、捲動速度），
  但更新會換掉這些檔案，畫面卻說設定都會保留。現在自己的值放在 `config.local.json`，歌單的外觀用 OBS 的自訂 CSS，更新都不會動到；更新按鈕的說明也改正了。
- **把歌單當成點歌紀錄表，KEY 和連結會被蓋掉**：在設定精靈的點歌紀錄步驟貼上歌單（或同一份檔案的其他分頁），每唱一首就蓋掉一列歌的 KEY、YTLink 和備註。
  現在精靈會拒絕，並說明要用另一份全新、空白的試算表；程式也不會寫進第一列不是點歌紀錄標題的試算表，控制台上方會說明點歌紀錄已停用和原因。
- **程式開著時排序或刪除點歌紀錄表的列，會蓋掉別首歌的紀錄**：現在每次寫入前會重新找這首歌現在在哪一列；列被刪掉了就新增一列。
- **換了點歌紀錄試算表，仍寫到舊的**：重跑精靈換表後，要重新啟動才會換。現在存好就換；舊表沒寫進去的紀錄不會寫到新表。
- **點歌紀錄停用時唱的歌沒記到，次數也可能算錯**：點歌紀錄表的標題列被排序走時，那段時間唱的歌都沒記；Google 回應太慢時，同一次點歌可能被算兩次、新歌多出一列。
  現在這段時間點的歌會先記著，表修好後一分鐘內自動恢復並寫進去，不用重開程式；每次寫入都以表上現在的次數為準，不會重複算或重複加列。
- **程式啟動時連不上 Google，整場都沒有點歌紀錄**：之前要等改設定或重開程式才會再試，控制台也沒有提示。
  現在每分鐘會再試一次，控制台上方會說明；這段時間點的歌會先記著，連上後一起寫進去。
- **重跑設定精靈新增 🎲 隨機兌換項目，會刪掉原有的**：精靈的隨機步驟一開始是空的，存檔後原本的 🎲 設定就不見了，但 Twitch 上還能兌換（不出歌也不退點）。
  現在在隨機步驟新增，只會加上新的，原本的保留；要移除請到「🎟️ 兌換」。
- **寫檔途中程式被關掉，設定或歌單可能整份壞掉**：`.env`（Twitch 登入）、歌單狀態、歌單快取和機器人指令，現在都先寫到暫存檔再換上，寫到一半被關掉或當掉，也會留著上一份完整的。
  歌單快取壞掉又連不上 Google 時，程式也能照常啟動。

### English

#### ⚠ Action needed

- In OBS, **refresh** the Browser sources of the song list and the animations (alerts, reward effects, your own).
- **If you changed `server/config.js` or `overlay/index.html`**: this update replaces them; your copy is in
  `backup\2026.12-4`. Put matching thresholds, random weights and recognition languages in `config.local.json` next to
  `.env` ([how](SETUP.md#configuration)); the song list's height and scroll speed go in its Custom CSS in OBS
  ([how](docs/features/overlays.md#song-list); a taller list needs a taller source), and see-through in 🎨 Look &
  overlays. Updates leave both alone from now on.
- **If you renamed the history sheet's header row**: the app now checks the first row, which must have the
  `total_requests` header (column 3 originally). Without it, request history turns off and the dashboard says so.
  Put the header back and it turns on again within a minute.
- **If a reward or tab name has a "#"**: a 🎲 random request that broke after a restart needs setting once more in
  🎟️ Rewards (see the fix below).

#### Fixed

- **Double-clicking "✓ Finished" or ✕ also hit the next song**: ✓ marked the next, unsung song as done too (its
  redemption completed), and ✕ removed and refunded the next one as well. A second click within half a second now
  does nothing, on Pending ✓, ▶ Queue + prepare and ＋ Add to (tab), 🎭 send and 🎲 redraw too; a list that changes mid-drag no longer moves another song.
- **A "#" in a name broke every 🎲 random request after a restart**: with a "#" in a reward or tab name (like
  "Random #1"), the settings file read everything after it as a comment, so after a restart the 🎲 rewards gave no
  song and no refund, and setting a 🎲 again cleared the others. The same happened to a "#" in a column name or the
  OBS password. These settings are now kept exactly.
- **Started before the network was up, Twitch never connected**: redemptions, chat, commands and follows all stayed
  silent until a restart. It now tries again every 5 seconds and connects once the network is back, then catches up
  on the live status and 🎁 tickets.
- **🎁 A Twitch error while canceling a giveaway left the other tickets unrefunded**: nothing tried those refunds
  again, and a refused ticket whose refund failed was still announced in chat as refunded. Refunds that didn't go
  through are now tried again when the app restarts or reconnects to Twitch, or on **↻ Try again**, each exactly once;
  chat hears about it only once it's done. The ticket rewards can't be deleted until all are through. A ticket still
  being checked when you cancel is refunded too (it used to stay in the canceled giveaway). Refunds that failed after
  ↩ removing an entrant, tickets Twitch couldn't check, and refunds cut off by closing the app are tried again too.
  Tickets bought while the app was closed and only seen after the giveaway ended are refunded as well (ones bought
  more than a day ago without a line in chat). A giveaway with tickets still to refund can't be deleted, and deleting
  the ticket rewards or the whole giveaway first checks Twitch for any missed. Someone removed with ↩ isn't entered
  again by a catch-up that runs during the refund; the list says "removed with ↩". Ticket rewards deleted on Twitch
  first no longer leave it stuck at "not refunded", and 🗑 Delete its rewards on Twitch still works then.
- **A refund that hit a Twitch hiccup was lost**: removing a song (✕) and other refunds tried only once. They now try
  twice more; if Twitch still says no, the dashboard tells you, and you can refund it in 💬 Chat → Waiting redemptions.
- **Stop in the YouTube link search crashed the whole app**: with a few hundred songs still missing links, Stop could
  end the app, taking the dashboard, the OBS song list and redemptions down with it. It now stops only the search.
- **The OBS song list scrolled away into blank**: after two quick requests with 6+ songs waiting, the list kept
  scrolling up once it was down to 5 or fewer, leaving only "5 waiting" on screen. It now stays put and shows them.
- **🎞️ ⏸ Pause did nothing while an animation played**: pausing during a timed effect still played the whole queue
  (even redemptions made after the pause) and marked them done; changing its seconds or picture mid-play didn't reach
  the waiting ones either. It now stops after the one playing, the rest wait, and the waiting ones use your changes.
- **🎞️ An effect stuck on screen for up to 70 seconds after OBS reloaded**: with "when its sound ends", reloading the
  source in OBS (or editing that animation in 🔔 Alerts) left the picture up and every other redemption waiting. It
  now leaves after 5 seconds.
- **Song redemptions made while the app was closed never reached the list**: after an update mid-stream or a crash,
  🎤, 🎲 and 🎭 redeemed meanwhile stayed in Twitch's own queue, missing from the queue and Pending review. They're now
  picked up when the app connects again (if it was closed for less than 6 hours); ones already in the queue or the
  chat log aren't added twice, and a Twitch error during that check is tried again. Other redemptions made while the app was closed (effects, outfits, weather…) don't
  count: they're refunded at start rather than played out of nowhere. Only rewards the app created can be refunded
  this way, and not after more than 6 hours closed (say, opened the day after the stream); those stay in Twitch's
  redemption queue. One redeemed right as the app starts is no longer refunded and then played anyway.
- **🎁 Viewers who typed the keyword before the close were dropped**: when many typed it at the last moment, each one
  was checked with Twitch first, and the ones not checked yet when you closed were thrown away. Everyone who typed
  it before the close now counts; the first draw waits until they're all in.
- **🎁 Subscribers, VIPs and mods who follow couldn't win a followers-only prize**: they showed as entered but weren't
  in that prize's pool. Following now counts for them too (and a founder's tier is checked); when Twitch can't be
  asked, their badge still gets them in.
- **🎁 A double click on ▶ drew two winners**: with 2+ winners, clicking twice (or again while it spun) drew two, chat
  congratulated both and the stream showed one. The next draw now waits until the last one has played, and a draw
  stops if the giveaway is canceled or finished meanwhile (so do the entrants' board and the 🏆 tournament).
- **🎁 A busy giveaway couldn't be closed**: ⏹ Close takes three clicks, and every new entrant repainted the tab and
  reset them. The "Sure?" steps now hold.
- **One-click update undid your own settings**: the docs said to edit `server/config.js` (matching thresholds, random
  weights, recognition languages) and `overlay/index.html` (list height, scroll speed), but an update replaces those
  files while the button said settings stay. Your own values now go in `config.local.json`, and the song list's look
  in its Custom CSS in OBS; updates leave both alone. The update button's tip says what it replaces.
- **Using the song list as the history sheet wrote over KEYs and links**: pasting the song list (or another tab of it)
  in the wizard's history step made every sung song overwrite a row's KEY, YTLink and notes. The wizard now refuses
  it and asks for a new, blank sheet; the app also won't write to a sheet whose first row isn't the history headers,
  and a banner on the dashboard says history is off and why.
- **Sorting or deleting history rows while the app ran wrote over other songs**: each write now finds the song's row
  as it is now; a song whose row was deleted gets a new one.
- **A new history sheet chosen in the wizard wasn't used until a restart**: it's used as soon as it's saved, and
  records the old sheet didn't take don't go into the new one.
- **Songs sung while request history was off weren't recorded, and counts could go wrong**: while the history
  sheet's header row was sorted away, sung songs were dropped; when Google answered slowly, one request could count
  twice or a new song get two rows. Songs sung meanwhile are now kept, and history turns back on by itself within a
  minute of the sheet being fixed, no restart needed. Each write builds on the count the sheet has at that moment, so
  nothing is counted or added twice.
- **No request history for the whole stream when Google couldn't be reached at start**: it was only tried again
  after a settings change or a restart, with no word on the dashboard. It now tries every minute and the dashboard
  says so; songs sung meanwhile are kept and go in once it connects.
- **Adding a 🎲 random reward in the setup wizard dropped the ones you had**: the wizard's random step starts empty,
  and saving it cleared the existing 🎲 settings while Twitch kept selling them (no song, no refund). Adding one in
  the random step now keeps the others. Remove one in 🎟️ Rewards.
- **The app closing mid-write could ruin settings or the queue**: `.env` (the Twitch login), the queue state, the
  song list cache and the bot's commands are now written to a temp file first and then swapped in, so a write cut off
  by the app closing or crashing leaves the last complete copy. A damaged song cache with Google out of reach no longer stops the app starting.

---

## 2026.12-4 — 2026-12-27

### 繁體中文

#### ⚠ 需要動手

- **這次要手動更新**（最後一次）：照[手動更新](docs/STARTER_GUIDE_zh_TW.md#手動更新)的步驟。之後就能在控制台按「⬇ 立即更新」。
- **重新啟動**程式（關掉後再執行 `start.bat`／`start_zh.bat`），並重新整理控制台。
  第一次啟動會產生 `!tk`／`!endingtk` 的新內建語音（需要網路）。
- 在 OBS 裡**重新整理**聊天室、點歌歌單和 Clip Player 的瀏覽器來源，也重新整理提詞頁（網址不用改）。
- 想用天氣的話：加兩個瀏覽器來源，一個在頭像後面、一個在前面（網址在[天氣的說明](docs/features/overlays_zh_TW.md#️-天氣)）。

#### 新功能

- **🆕 在控制台裡一鍵更新**：有新版本時，控制台最上面會出現「🆕 2026.12-x 推出了」（黑色視窗也會寫）。
  按「**⬇ 立即更新**」再確認一次，程式會自己下載、把舊檔案備份到 `backup` 資料夾、複製新的檔案並重新啟動，控制台也會自己重新整理。
  新版本不再用的檔案也會移到 `backup`，不會留在資料夾裡。
  你的設定、金鑰、紀錄和素材都不會動到；更新失敗會放回原本的檔案，照常啟動目前的版本
  （說明：[docs/STARTER_GUIDE_zh_TW.md](docs/STARTER_GUIDE_zh_TW.md#12-更新到新版本)）。
  - 只有按了才會更新，不會自己更新，也不要在直播中按。
  - 更新後，控制台會列出要做的「⚠ 需要動手」步驟（跳過好幾版的話全部列出），每一項打勾後才消失。
  - **這次還是要手動更新**（照上面說明裡的「手動更新」），這是最後一次。
- **🌦️ 直播畫面的天氣（先有 ❄️ 下雪）**：在「🎨 外觀與疊加層 → 🌦️ 天氣」選天氣、多少和風。加兩個瀏覽器來源：
  一個在頭像後面，一個在頭像前面飄幾片大雪
  （說明：[docs/features/overlays_zh_TW.md](docs/features/overlays_zh_TW.md#️-天氣)）。
  - 觀眾也能改天氣：在「🎟️ 兌換」把一個兌換項目的用途設為「**🌦️ 天氣**」，選天氣、多少和秒數（例如「下大雪」60 秒）。
    同樣的天氣會加時間，不同的天氣排隊等（比較大的雪會先下，較小的雪剩下的時間接在後面），結束後回到原本的天氣；「⏹ 停止」會退還排隊中的點數。
  - 觀眾的天氣開始時，會在聊天室說一句話（可以自己寫，也可以關掉）。
  - ⛄ 積雪：下雪時畫面下面會越積越高（大雪積得快），停了之後慢慢融化。頭像前面和後面可以分開開關，各自最高積到多高也可以調，配合背景。
- **✏️ 在「🎟️ 兌換」編輯兌換項目**：點歌系統建立的項目可以直接改名稱、點數、顏色、說明、開啟／暫停、輸入文字、限制、冷卻和跳過佇列。還是同一個項目，用途、特效和天氣都會保留。在 Twitch 建立的項目要在 Twitch 改（「✏️ ↗」）
  （說明：[docs/tabs/rewards_zh_TW.md](docs/tabs/rewards_zh_TW.md#️-編輯兌換項目)）。
- **📺 `!tk`／`!endingtk` 感謝名單的設定**：在「💬 聊天室 → ⚙ → 📺 感謝名單」看得到下次 `!tk` 和 `!endingtk` 會感謝誰（列出名字；原本的「片尾感謝名單」併進這一區）。
  兩種名單可以各自選**背景音樂**（alert-media 裡的聲音檔，重複播放、結束時淡出）和**開頭語音**（5 個內建：日文「提供」、中文、英文、
  「感謝支持」、「下次見」，也可以選「無」或用自己的聲音檔）；每頁秒數、語音音量、要用哪些背景圖片也能在這裡改，還有「▶ 測試」。
  新的內建語音會在下次啟動時產生（說明：[docs/features/clips-and-rolls_zh_TW.md](docs/features/clips-and-rolls_zh_TW.md#-設定與名單)）。

#### 修正

- **💬 直播畫面的聊天室偶爾出現亂碼**（中文字缺一塊或拼錯）：中文字型是分很多小塊下載的，聊天室一出現新的字就會載入新的一塊，
  Streamlabs 的瀏覽器這時可能把畫面上的字畫錯。現在每載入一塊就重畫一次，正在滑進來的訊息會繼續滑。
  點歌歌單也一樣（新的歌名），重畫時歌單照常捲動，不會跳回開頭。
- **💬 直播畫面的聊天室重新整理後少了幾句**：來源重新整理或切換場景時，載入中說的幾句話會不見，留下一個缺口。現在會補回來。
  控制台的「💬 聊天室」和提詞頁也一樣：重新整理或斷線重連時說的話（和那時兌換的 ✓ 完成／↩ 退還）不會再不見。

### English

#### ⚠ Action needed

- **Update by hand this time** (the last time): follow [Updating by hand](docs/STARTER_GUIDE.md#updating-by-hand).
  From then on, use ⬇ Update now in the dashboard.
- **Restart** the app (close it, then run `start.bat` / `start_zh.bat`) and reload the dashboard. The first start
  makes the new built-in voices for `!tk` / `!endingtk` (needs the internet).
- In OBS, **refresh** the chat, song list and clip player Browser Sources, and reload the prompter page (the URLs
  stay the same).
- To use the weather: add two Browser Sources, one behind your avatar and one in front (URLs in
  [the weather guide](docs/features/overlays.md#️-weather)).

#### What's new

- **🆕 One-click updates in the dashboard**: when a new version is out, the top of the dashboard says
  "🆕 2026.12-x is out" (so does the black window). Click **⬇ Update now** and confirm: the app downloads it, saves
  the old files to a `backup` folder, copies the new ones and starts again, and the dashboard reloads by itself.
  Files the new version no longer uses are moved to `backup` too, so they don't pile up.
  Your settings, keys, logs and media aren't touched; if it fails, the old files go back and the version you had
  starts ([docs/STARTER_GUIDE.md](docs/STARTER_GUIDE.md#12-updating-to-a-new-version)).
  - It only updates when you click, never by itself. Don't click it during a stream.
  - After an update, the dashboard lists the **⚠ Action needed** steps (all of them if you skipped versions);
    the list stays until every step is ticked.
  - **This time you still update by hand** (see "Updating by hand" in the guide above). It's the last time.
- **🌦️ Weather on stream (❄️ snow first)**: choose the weather, how much and the wind in 🎨 Look & overlays →
  🌦️ Weather. Add two Browser Sources: one behind your avatar, one in front of it for a few big flakes
  ([docs/features/overlays.md](docs/features/overlays.md#️-weather)).
  - Viewers can change it too: give a reward the use **🌦️ Weather** in 🎟️ Rewards and choose its weather, amount
    and seconds (e.g. "Blizzard", 60 s). The same weather again adds time, a different one waits its turn (heavier
    snow goes first, and the lighter snow's time left plays after), then yours comes back; ⏹ Stop refunds the waiting ones.
  - A line goes in chat when a viewer's weather starts (write your own, or turn it off).
  - ⛄ Snow piles up along the bottom while it snows (faster when heavy) and melts slowly after. In front of the
    avatar and behind it turn on separately, each with its own highest point to fit your background.
- **✏️ Edit rewards in 🎟️ Rewards**: change a reward the app made right there: name, points, color, description,
  on / paused, typing, limits, cooldown and skipping the queue. It stays the same reward, so its use, effect and
  weather stay. A reward made on Twitch is edited on Twitch (✏️ ↗)
  ([docs/tabs/rewards.md](docs/tabs/rewards.md#️-edit-a-reward)).
- **📺 Settings for the `!tk` / `!endingtk` rolls**: 💬 Chat → ⚙ → 📺 Sponsor roll shows who the next `!tk` and
  `!endingtk` would thank (by name; the old Ending roll part is merged into it). Each roll gets its own **music** (a sound from alert-media, looped, faded out at
  the end) and **voice** at the start (5 built in: Japanese 「提供」, Chinese, English, a thank-you and a goodbye; or
  none, or your own sound). The seconds a page shows, the voice volume and which background pictures are used are
  set there too, with ▶ Test. The new built-in voices are made on the next start
  ([docs/features/clips-and-rolls.md](docs/features/clips-and-rolls.md#-settings-and-lists)).

#### Fixed

- **💬 The chat on stream sometimes showed garbled Chinese text** (wrong pieces of letters): a Chinese font downloads
  in many small pieces, and new characters in chat load new pieces; Streamlabs' browser could then draw the text on
  screen wrong. The lines are drawn again after each piece loads; a line sliding in keeps sliding. The song list
  overlay does the same for new song titles, and its lists keep scrolling instead of jumping back to the top.
- **💬 The chat on stream lost a few lines after a refresh**: when the source refreshed or the scene changed, the
  lines said while it loaded went missing and left a gap. They're kept now. The same for the dashboard's 💬 Chat
  tab and the prompter page: lines said during a refresh or reconnect (and redemptions marked ✓ Done / ↩ Refunded
  then) no longer go missing.

---

## 2026.12-3 — 2026-12-19

### 繁體中文

#### ⚠ 需要動手

- **重新啟動**程式（關掉後再執行 `start.bat`／`start_zh.bat`），並重新整理控制台。
  「🔔 通知」和「🎟️ 兌換特效」的設定會在啟動時自動搬到新的 🎞️ 動畫。
- 在 OBS 裡**重新整理**抽獎、通知和兌換特效的瀏覽器來源（網址不用改）。
- 想讓淘汰賽的換位次數最多 2 次：在「🎁 抽獎」的淘汰賽設定把「**換位：每張抽獎券一次，最多**」改成 2（已經在用的會保留原本的 3）。

#### 新功能

- **🏆 淘汰賽開始前的參賽名單**：按「🏆 開始淘汰賽」後，先像片尾名單一樣捲過所有參賽者和他們的抽獎券張數（多的在前），
  讓觀眾確認自己有在裡面，然後才出現對戰表。超過 32 人會分欄，所以最多大約 20 秒；名單捲動時按「▶ Go for it!」會直接結束名單
  （說明：[docs/tabs/giveaway_zh_TW.md](docs/tabs/giveaway_zh_TW.md#-淘汰賽)）。
- **安裝精靈：點歌變成選用**：只有連接 Twitch 是必要的，接著精靈會問「**要設定點歌嗎？**」，可以「先跳過」。
  只想用聊天室、通知、抽獎、雷虎練唱台這些功能，不需要 Google 帳號和歌單
  （說明：[docs/STARTER_GUIDE_zh_TW.md](docs/STARTER_GUIDE_zh_TW.md#7-執行安裝精靈)）。
  - 跳過點歌的話，「🎵 點歌佇列」上方會寫「**點歌還沒設定**」，按「**設定點歌 →**」就從點歌的部分繼續。
  - 最後一頁列出其他每個功能，各有「**打開分頁**」和「**使用說明**」。
  - 精靈的說明也更新了：Twitch 授權列出所有權限，點歌的步驟改叫「點歌 1～6」。
- **🎞️ 動畫**：在「🔔 通知」分頁自己做動畫：在直播畫面上顯示圖片（PNG、GIF 或影片，可以加音效和文字），
  觀眾兌換頻道點數、追隨、訂閱、贈訂、送小奇點、揪團，或經過幾秒後，就切換成另一個畫面。例如兌換「餵老虎」→ 吃東西
  → 3 秒後吃飽了 → 兌換「摸摸頭」→ 回到待機。每個動畫有自己的 OBS 來源；編輯時會畫出狀態流程圖
  （說明：[docs/tabs/alerts_zh_TW.md](docs/tabs/alerts_zh_TW.md)）。
  - 每個動畫可以選**轉場**：彈出、淡入淡出、往上滑入，或「無」（直接切換，適合同一張圖的不同畫格）。
    顯示方式可以是全畫面或通知卡片；卡片可以關掉外框和背景，只顯示圖片和文字。
  - 目前的狀態沒有符合的切換條件時，兌換會退還點數；畫面還在播放時進來的會排隊等候。
  - **目前沒有動畫用得到的兌換項目會在 Twitch 上暫停**，觀眾不會白花點數；用得到時自動開啟（只限點歌系統建立、只有動畫在用的項目，
    你自己暫停的項目不會被打開）。
  - 「🔔 通知」和「🎟️ 兌換特效」現在是內建的兩個動畫（結構固定），設定會自動搬過去（`alerts.json` 和
    `reward-effects.json` 不會被改）。OBS 裡的來源不用改：舊的網址仍然可以用。
  - 「🔔 通知」分頁變短了：每個動畫一行，「✎ 編輯」在那一行下面展開；網址和素材資料夾移到「⚙ 設定」。

#### 改變

- **兌換特效拿掉了「同時兩個」的設定**：一次播一個，新的兌換排隊等候，輪到它時再播（原本設成「一起播放」或「跳過新的」的，
  都改成依序播放）。

#### 修正

- **🏆 淘汰賽換位置時，頭像外框看不清楚**：地圖和大表格上的外框加粗，一眼就看得出抽獎券多寡的顏色；
  顏色的順序（橘 > 紫 > …）在按 Go for it! 之前就會顯示。
- **🏆 換位次數的預設改成最多 2 次**（原本 3 次），Go for it! 才不會拖太久。只影響新安裝；已經在用的請看上面的「⚠ 需要動手」。
- **🏆 先出手的人大多會輸**（觀眾發現的）：以前約 8 成的對戰是輸的人先出手，一看就知道結果。現在誰先出手是一半一半；
  一擊必殺不變。結果本來就是公平抽出的，只有動畫會洩漏。
- **換模式（例如唱歌 → 聊天）後，🎁 抽獎畫面和 🎞️ 動畫的提醒有時變成另一種語言**：現在一定照「直播畫面語言」，
  中途改語言也會馬上換。提醒名字上方的小字（新追隨者、訂閱、揪團⋯）也跟著語言了。
- **🎁 「⏹ 截止」太容易誤按**：截止後不能再開放，所以現在要按三下（「確定截止？」→「真的要截止？」）。

### English

#### ⚠ Action needed

- **Restart** the app (close it, then run `start.bat` / `start_zh.bat`) and refresh the dashboard. 🔔 Alerts and
  🎟️ Reward effects settings move over to the new 🎞️ Animations on start.
- In OBS, **refresh** the giveaway, alerts and reward effects browser sources (their addresses stay the same).
- For at most 2 swaps in tournaments: in 🎁 Giveaway's tournament settings, set **Swaps: one per ticket, at most** to 2
  (an app already in use keeps its 3).

#### What's new

- **🏆 Who's in, before the tournament**: 🏆 Start first rolls everyone in the tournament and their tickets up the
  screen like end credits (most first), so viewers can check they're in; then the map. More than 32 people use
  columns, so it takes about 20 s at most; ▶ Go for it! during the roll ends it
  ([docs/tabs/giveaway.md](docs/tabs/giveaway.md#-tournament)).
- **Setup wizard: song requests are optional**: only connecting Twitch is required; then the wizard asks
  **Set up song requests?**, and you can skip it. For chat, alerts, giveaways or Leihu alone, no Google account or
  song list is needed ([docs/STARTER_GUIDE.md](docs/STARTER_GUIDE.md#7-run-the-setup-wizard)).
  - With song requests skipped, the 🎵 Song Queue tab says **Song requests aren't set up yet**: **Set up song
    requests →** goes on from the song part.
  - The last page lists every other feature, each with **Open tab** and **How-to**.
  - The wizard's text is up to date too: the Twitch step lists every permission, and the song steps are now
    "Song requests 1–6".
- **🎞️ Animations**: make your own moving pictures in the 🔔 Alerts tab: one picture at a time (PNG, GIF or video,
  with a sound and words if you like) that changes when someone redeems a channel-point reward, follows / subs /
  gifts / cheers / raids, or after a few seconds. E.g. redeem "Feed" → eating → full 3 seconds later → redeem "Pet" →
  idle again. Each one has its own OBS source; the editor draws it as boxes and arrows
  ([docs/tabs/alerts.md](docs/tabs/alerts.md)).
  - Each one picks its **transition**: pop, fade, slide up, or none (an instant swap, for frames of one picture).
    It shows over the whole scene or as an alert card; a card can turn off its outline and background, leaving just the
    picture and words.
  - A redemption with no way on from the state showing is refunded; one that comes while a state is still playing waits.
  - **A reward no animation can use right now is paused on Twitch**, so viewers don't spend points for nothing; it comes
    back on when one can (rewards the app made and only animations use; one you paused yourself stays paused).
  - 🔔 Alerts and 🎟️ Reward effects are animations now too, and your settings move over by themselves (`alerts.json`
    and `reward-effects.json` are left as they were). OBS sources don't need changing: the old addresses still work.
  - 🔔 Alerts and 🎟️ Reward effects are the two built-in ones and keep their shape (no states to add or remove).
  - The 🔔 Alerts tab is shorter: one line per animation, **✎ Edit** opens it under its line; addresses and the folder are in ⚙.

#### Changed

- **Reward effects lost the "Two at once" setting**: one at a time, and a new redemption waits its turn (ones set to
  "play together" or "skip the new one" now play one after the other).

#### Fixed

- **🏆 Tournament: the ticket outline was hard to see while swapping**: on the map and the big grid the outline is now
  thicker, so its colour (how many tickets) reads at a glance; the colour order (orange > purple > …) shows before
  Go for it! too.
- **🏆 Swaps are capped at 2 by default** (was 3), so Go for it! doesn't drag on. This is for new installs; an app
  already in use keeps its setting (see **⚠ Action needed** above).
- **🏆 The first to attack usually lost** (found by viewers): in about 8 of 10 fights the loser struck first, which gave the
  result away. Now who strikes first is 50/50; one-hit kills are unchanged. The results were always drawn fairly; only
  the animation gave them away.
- **After a mode change (e.g. sing → chat), the 🎁 giveaway overlay and 🎞️ animation alerts could switch to the other
  language**: they now always follow the overlay language, and change at once when you change it. The small line above
  an alert's name (NEW FOLLOWER, SUBSCRIBER, RAID…) follows the language too.
- **🎁 "⏹ Close entries" was easy to click by mistake**: a closed giveaway can't reopen, so it now takes three clicks
  ("Close entries?" → "Really?").

---

## 2026.12-2 — 2026-12-14

### 繁體中文

#### ⚠ 需要動手

- **重新啟動**程式（關掉後再執行 `start.bat`／`start_zh.bat`），並重新整理控制台。
- 想讓「🚀 揪團」的建議列出你追隨的頻道：控制台上方會出現權限提示，按「**重新授權 →**」，讓 Twitch 多給一項權限（讀取你追隨的頻道）。
- 想給 🛡 管理員抽獎券：同樣按「**重新授權 →**」（讀取誰是管理員）。授權前管理員買的抽獎券會先等著，不會退還；授權後按「**↻ 再確認一次**」。

#### 新功能

- **🚀 揪團建議**：「💬 聊天室」上方的「**🚀 揪團**」可以輸入頻道名稱揪團，下面列出建議：現在有在直播的、你追隨的和以前揪團過你的頻道
  （說明：[docs/tabs/chat_zh_TW.md](docs/tabs/chat_zh_TW.md#揪團和揪團建議)）。原本「🛡 管理」裡輸入名稱揪團的地方搬到這裡；點聊天室裡的名字一樣可以揪團。
  - 揪團過你、你還沒揪回去的排最前面，其他的照你多久沒揪團給對方排。每張卡片寫著為什麼，例如「🔁 3 天前帶 25 人來揪團」。
  - 按卡片上的「🚀 揪團」和平常一樣先確認，可以搭配片尾名單。
  - 聊天室有好幾位觀眾在說晚安（晚安、掰掰、gn、おやすみ…）時，「🚀 揪團」會自己打開。只在控制台，不會自己揪團。

- **🏆 淘汰賽**：抽獎獎品的第三種遊戲，一場淘汰賽決定這個獎品的所有得獎人
  （說明：[docs/tabs/giveaway_zh_TW.md#-淘汰賽](docs/tabs/giveaway_zh_TW.md#-淘汰賽)）。
  - 每場對戰的勝率看抽獎券張數（4 張對 1 張約 67%），開打前顯示在卡片上；張數少的贏了是「**爆冷！**」。拿到冠軍的機會大約等於抽獎券的比例。
  - 同一輪被淘汰的人同名次（準決賽輸的兩人都是第 3 名）。名額卡在同一個名次時會提醒「**需要同分加賽**」，按「**▶ 同分加賽**」讓他們再打，直到分出誰得獎。
  - 頭像外框顏色表示抽獎券多寡（灰 → 綠 → 藍 → 紫 → 橘紅），確切張數只在對戰卡上顯示。
  - 「**▶ Go for it!**」：參賽者在聊天室打 `!換` 或 `!swap` 飛到隨機的位置（每張抽獎券一次，有上限；最後 10 秒換位會延長）。
  - 超過 32 人（最多 128 人）：Go for it! 是一格一組的畫面，接著在直播上打「**預賽**」，一次 8 場，剩下 32 人進對戰表。
  - 接著是「**🎴 選手介紹**」，然後每按一次「**▶ 下一輪**」就打一輪：每場對戰單獨放大，有連擊、會心一擊、閃過，偶爾是一刀定勝負的武士對決；
    輸的人會被打飛、碎成玻璃、飛成星星、化成灰或被踩扁。
  - 設定（分頁的「⚙ 設定」）：Go for it! 的秒數、換位上限、已中獎的人要不要參賽。「**▶ 測試 🏆 淘汰賽**」可以選人數（2–128）。
  - **🎵 背景音樂**：每個淘汰賽獎品可以貼一個 YouTube 連結，整場淘汰賽重複播放，直到抽獎畫面隱藏；🔊 調音量。
  - **新的對戰音效**：一般攻擊、會心一擊、正面對撞、決勝一擊、揮空各有自己的聲音，每次都有一點不同，不會聽起來像重播。
    每一種對戰音效都可以在「**🏆 對戰音效**」換成 `alert-media` 裡的檔案或關掉（「⚙ 設定 → 🏆 淘汰賽」，每場淘汰賽都用這一組），按「▶」試聽。

- **🧪 抽獎試跑**：獎品上的「**🧪 試跑**」會用目前的報名試抽這個獎項，只在另一個視窗顯示（開放期間也可以）
  （說明：[docs/tabs/giveaway_zh_TW.md#-試跑](docs/tabs/giveaway_zh_TW.md#-試跑)）。
  觀眾看不到、聊天室不會發話，活動也不會改變。🎰／🎡／🏆 都可以，按鈕在視窗下方。

#### 改變

- **🎭 情境點歌的設定搬到「🎵 點歌佇列 → ⚙ 設定」**（Anthropic API 金鑰、幫歌曲標記心情、花費）：它們都跟歌單有關。
  「🎟️ 兌換」分頁裡 🎭 項目的「**⚙**」會打開它。
- **🎁 抽獎的設定搬到分頁右上角的「⚙ 設定」**：`!我的抽獎券`、音量和音效、淘汰賽的設定和對戰音效。分頁上只留下抽獎本身和測試按鈕。
- **🎁 抽獎多了「管理員」群組**：管理員不能當 VIP，現在可以給他們專屬的抽獎券，或在現有的抽獎券勾「管理員」。
  抽獎開放期間也能改抽獎券的群組：隨時可以新增；要取消，只能在那個群組還沒有人買這張抽獎券的時候。
- **🎁 直播畫面上的抽獎面板重新排列**（由上到下）：名稱和醒目的 ⏰ 截止時間、獎品、每種抽獎券（名稱、👥 誰可以買、每人最多幾張；不再顯示點數），
  最後是目前的張數和人數（🎟️ 張數　👥 人數）。群組用短名稱：追隨・層一・層二・層三・VIP・劍鎚。

#### 修正

- **🎁 抽獎在聊天室的回覆變回中文**（買抽獎券、不能買的原因、`!我的抽獎券`、得獎、淘汰賽）：之前跟著疊加層語言，疊加層是英文時就變成英文。
  現在有自己的「**聊天室語言**」（🎨 外觀與疊加層，預設繁體中文），🤖 機器人的 `$(uptime)`／`$(followage)` 也跟著它。
- **🎁 抽獎的截止時間第一次選常常被清掉**：選好的時間還沒存，畫面就重畫了。現在會等它存好。
- **🎁 參加名單不再每一筆都有「↩」**：勾選要移除的，再按一次「**↩ 移除 n 筆**」（抽獎券一樣會退還）。
  也可以「**排序**」：兌換時間（新到舊）或名稱。
- **切換控制台語言（EN／中文）時，「🎁 抽獎」和「🐯 虛擬形象」分頁要切到別的分頁再回來才會變**：現在立刻改變。
  聊天室疊加層的設定、聊天室上方的提示、權限和唱歌模式的提醒也一樣。
- **🎁 買抽獎券不再出現在聊天室的「要宣讀」**：控制台開著時才開放的抽獎，或已經刪掉獎勵的抽獎，買抽獎券之前還是會被標成要宣讀。
- **💬 要宣讀：加上用在 Power-up 的小奇點**（放大表情符號、訊息特效、畫面慶祝）。之前只有在聊天室加油的小奇點會標示。
- **💬 要宣讀：你自己的兌換不再標示**（例如測試獎勵時）。


### English

#### ⚠ Action needed

- **Restart** the app (close it, run `start.bat` / `start_zh.bat` again) and refresh the dashboard.
- For 🚀 Raid's suggestions to list the channels you follow: press **Authorize again →** in the permission notice at the top
  of the dashboard, so Twitch gives one more permission (reading who you follow).
- For 🛡 mod tickets in giveaways: **Authorize again →** too (reading who your mods are). Until then a mod's ticket waits
  (it isn't refunded); press **↻ Check again** afterwards.

#### What's new

- **🚀 Raid suggestions**: **🚀 Raid** at the top of 💬 Chat takes a channel name, and below it suggests channels to raid
  now: live ones you follow and live ones that raided you before ([docs/tabs/chat.md](docs/tabs/chat.md#raid-and-raid-suggestions)).
  Raiding a typed name moved here from 🛡 Moderate; clicking a name in the chat still offers 🚀 Raid.
  - Channels that raided you and haven't been raided back come first; the rest go by how long since you raided them.
    Each card says why, e.g. "🔁 raided you 3 days ago with 25".
  - A card's **🚀 Raid** asks first as usual, with the ending roll if you like.
  - When several viewers say good night in chat (晚安, 掰掰, gn, おやすみ…), **🚀 Raid** opens by itself. Only on the
    dashboard, and it never raids by itself.
- **🏆 Tournament**: a third game for a giveaway prize; one tournament decides every winner of that prize
  ([docs/tabs/giveaway.md#-tournament](docs/tabs/giveaway.md#-tournament)).
  - Each fight is a chance by tickets (4 vs 1: about 67%), shown on the cards before it; fewer tickets winning is an
    **Upset!**. The champion is about as likely as their share of the tickets.
  - Everyone out in the same round shares a place (both semi-final losers are 3rd). When the prizes run out inside a
    shared place, you're told **a tie breaker is needed**: **▶ Tie breaker** has them fight again until it's settled.
  - Avatar outlines show who has more tickets (grey → green → blue → purple → orange-red); the exact count is on the fight card.
  - **▶ Go for it!**: contestants type `!換` or `!swap` in chat to fly to a random place (one per ticket, up to a cap; a
    late swap adds time).
  - More than 32 people (up to 128): Go for it! is on a grid of pairs, then a **preliminary** plays on stream, 8 fights at
    a time, until 32 are left for the map.
  - Then **🎴 the players' intro**, and **▶ Next round** plays a round at a time: every fight zoomed in, with combos, crits and
    dodges, now and then a one-slash samurai duel; the loser is knocked away, shattered, sent up to a star, crumbled to dust
    or stomped flat.
  - Settings (the tab's ⚙ Settings): Go for it!'s seconds, the swap cap, and whether earlier winners play. **▶ Test 🏆 tournament** takes a number
    of people (2–128).
  - **🎵 BGM**: a YouTube link on a tournament prize plays under the whole tournament, over and over, until the giveaway
    overlay is hidden; 🔊 sets its volume.
  - **New fight sounds**: a hit, a crit, a head-on clash, the final blow and a miss each have their own sound, a little
    different every time so they don't sound like a loop. Every fight sound can be swapped for a file in `alert-media`
    or turned off in **⚙ Settings → 🏆 Tournament** (one set for every tournament), with ▶ to listen.
- **🧪 Giveaway dry run**: **🧪 Dry run** on a prize draws it with the entries as they are now, in a separate window only
  (also while it's open; [docs/tabs/giveaway.md#-dry-run](docs/tabs/giveaway.md#-dry-run)). Viewers don't see it,
  nothing is posted, and the giveaway stays as it is. Works for 🎰 / 🎡 / 🏆, with its buttons at the bottom of the window.

#### Changed

- **🎭 Mood request settings moved to 🎵 Song Queue → ⚙ Settings** (the Anthropic API key, tagging songs by mood, the
  cost): they're about your song list. The 🎭 reward's **⚙** in 🎟️ Rewards opens them.
- **🎁 Giveaway settings moved to the tab's ⚙ Settings** (top right): `!我的抽獎券`, the volume and sounds, the tournament's
  settings and its fight sounds. The tab itself keeps the giveaways and the test buttons.
- **🎁 Giveaways have a Mods group**: mods can't be VIPs, so now they can have their own tickets, or tick Mods on an existing
  one. A ticket's groups can change while the giveaway is open too: a group can be added any time, and taken out only
  while nobody in it has bought that ticket.
- **🎁 The giveaway panel on stream is rearranged** (top to bottom): the name with a clear ⏰ closing time, the prizes, each
  ticket (its name, 👥 who can buy it, how many per person; no longer the points), then the running total (🎟️ tickets 👥 people). Groups have short names there:
  Follower·T1·T2·T3·VIP·Mod.

#### Fixed

- **🎁 Giveaway replies in chat are in Chinese again** (buying tickets, why one can't, `!我的抽獎券`, winners, the
  tournament): they followed the overlay language, so an English overlay made them English. They now have their own
  **Chat language** (🎨 Look & overlays, 繁體中文 by default), which the 🤖 bot's `$(uptime)` / `$(followage)` follow too.
- **🎁 A giveaway's closing time no longer clears the first time you pick it**: the tab was drawn again before the time
  was saved. It now waits for the save.
- **🎁 No more ↩ on every entry**: tick the ones to remove, then one **↩ Remove n** (their tickets are still refunded).
  Entries can also be **sorted**: newest first, or by name.
- **Switching the dashboard language (EN / 中文) left 🎁 Giveaway and 🐯 Avatars in the old one** until you went to another
  tab and back: they change at once now, as do the chat overlay settings, the banners above the chat, and the permission
  and singing-mode notices.
- **🎁 Ticket buys are no longer in 💬 Chat's To announce**: tickets of a giveaway opened while the dashboard was open,
  or one whose rewards were deleted, were still marked to announce.
- **💬 To announce: Bits on Power-ups are on it** (gigantified emotes, message effects, on-screen celebrations). Only
  cheers were before.
- **💬 To announce: your own redemptions are no longer on it** (e.g. testing a reward).

---

## 2026.12-1 — 2026-12-07

### 繁體中文

#### ⚠ 需要動手

- **重新啟動**程式（關掉後再執行 `start.bat`／`start_zh.bat`），並重新整理控制台。
- 想讓抽獎券只給訂閱者或 VIP：控制台上方會出現權限提示，按「**重新授權 →**」，讓 Twitch 多給兩項權限（讀取訂閱者和 VIP）。
  只用追隨者或關鍵字抽獎的話不需要。

#### 新功能

- **🎁 抽獎**：新的「**🎁 抽獎**」分頁，可以同時開好幾個抽獎（說明：[docs/tabs/giveaway_zh_TW.md](docs/tabs/giveaway_zh_TW.md)）。
  - **💬 關鍵字抽獎**：在一場直播內，觀眾在聊天室打關鍵字（例如 `!抽獎`）就參加，每人一次；可以選誰能參加
    （追隨者、T1／T2／T3 訂閱、VIP 任意組合）。
  - **🎟️ 抽獎券抽獎**：可以跨好幾場直播（例如兩週）。每種抽獎券是一個兌換項目（開始抽獎時由程式建立），各自設定點數、
    哪些群組可以買、每人最多幾張；**只有直播中才能買**。買的人不符合、超過上限或抽獎已截止，會自動退還點數並在聊天室說明。
    抽獎券會留在 Twitch 等待，抽完標成完成、取消就全部退還。
    抽獎券可以設定「**觀眾要輸入文字**」（例如學新歌的歌名和歌手）：文字列在參加名單（不適當的用「↩」退還），抽中那張的文字跟著得獎人上直播畫面和聊天室。
  - **獎品和抽獎池**：每個獎品設定從哪些抽獎券（或群組）抽、抽幾位。機率依張數。
  - **🍀 LUCKY**：已經中過的人還是可能被抽到 —— 不會拿到這個獎，準備好再按「🔁 重抽」。
  - 可以設定自動截止的時間、得獎人要在聊天室回應的秒數、得獎時發到聊天室的話。觀眾可以用 `!我的抽獎券` 查自己有幾張。
  - 抽獎券不會出現在聊天室的「要宣讀」和「待處理兌換」；片尾名單照樣算在兌換。
  - **📺 直播畫面**（新的瀏覽器來源 `/overlay/giveaway.html`，1600 × 900，縮小到 50%）：抽獎開放時顯示面板（怎麼參加、目前張數和人數、獎品、截止時間）；
    每個獎品第一次抽時先顯示「**參加名單**」（每個人的名字和張數），按「**▶ 開轉**」才開始；
    每次抽獎播放那個獎品選的遊戲 ——「🎰 拉霸」或「🎡 輪盤」（輪盤每人一塊，大小依張數），長度可選短／一般／長 —— 然後顯示得獎卡片
    （頭像、名字、獎品、彩帶）或 🍀 LUCKY 卡片，直到你按「⏭ 下一位」；最後可以顯示「🏆 得獎名單」。得獎的那句話等畫面揭曉後才發到聊天室。
    音效有內建的，也可以換成 `alert-media` 裡的檔案；「▶ 測試」只在直播畫面上播一次假的抽獎。
- **🎥 VTube Studio**：「👕 換裝」分頁改名為「**🐯 虛擬形象**」，上方可以切換「👕 veadotube」和「🎥 VTube Studio」兩頁
  （說明：[docs/tabs/outfits_zh_TW.md](docs/tabs/outfits_zh_TW.md#-vtube-studio)）。
  - 在 VTube Studio 打開「啟動 API（允許外掛）」，按「**▶ 連線**」並在 VTube Studio 按「允許」，之後它開著就會自動連上。
  - 在控制台按目前模型的**快捷鍵**（和按鍵盤一樣）、開關**表情**、**載入模型**（按兩次才載入）。
  - 兌換也能按快捷鍵：「🔔 通知」的每個兌換特效多了「**🎥 VTube Studio 快捷鍵**」和「**多久後還原**」（表情回到原本的樣子，其他快捷鍵再按一次）。
    特效可以只有快捷鍵；VTube Studio 沒連上時，只有快捷鍵的兌換會退還點數。
  - **👕 VTube Studio 換裝**：「🎟️ 兌換」多了「**👕 換裝（VTube Studio）**」（原本的改叫「👕 換裝（veadotube）」）。每套衣服是你在
    VTube Studio 做的一個快捷鍵（「換成衣服 A」），在這裡勾選。每個項目可以選「**👕 固定一套**」（直接換上）、「**🖱 我來選**」（跳出卡片）或
    「**🎡 輪盤**」（在抽獎畫面轉輪盤決定）。按 ☆ 設預設的衣服，可以設定幾分鐘後換回來。
- **🎤 雷虎練唱台用哪張顯示卡**：有兩張 NVIDIA 顯示卡時，可以在 `.env` 設定 `LEIHU_GPU`（顯示卡的 UUID，或 nvidia-smi 的編號），
  點歌系統啟動雷虎練唱台時就用那張卡（[docs/tabs/leihu_zh_TW.md](docs/tabs/leihu_zh_TW.md)）。用雷虎練唱台自己的捷徑開啟時不受影響。

#### 修正

- **🎭 情境點歌的紀錄**（`mood-picks.jsonl`）：同時發生的兩件事（例如選歌和送出）偶爾會倒過來記；現在一定照發生的順序。

### English

#### ⚠ Action needed

- **Restart** the app (close it, run `start.bat` / `start_zh.bat` again) and refresh the dashboard.
- For giveaway tickets only subs or VIPs can buy: press **Authorize again →** in the permission notice at the top of the
  dashboard, so Twitch gives two more permissions (reading subscribers and VIPs). Not needed for followers or keyword giveaways.

#### What's new

- **🎁 Giveaways**: a new **🎁 Giveaway** tab; several giveaways can be open at once ([docs/tabs/giveaway.md](docs/tabs/giveaway.md)).
  - **💬 Keyword giveaway**: within one stream, viewers type the keyword (e.g. `!抽獎`) in chat to enter, once each; you pick
    who may enter (followers, Tier 1 / 2 / 3 subs, VIPs, any mix).
  - **🎟️ Ticket giveaway**: can run over several streams (e.g. two weeks). Each ticket type is a reward (made by the app when the
    giveaway opens) with its own points, the groups that may buy it and a limit per viewer; **buyable only while you're live**.
    A ticket from someone outside its groups, over the limit, or after the close is refunded, with the reason in chat. Tickets
    wait on Twitch: done when the giveaway is finished, all refunded if it's canceled. A ticket can ask for text (**Viewers type
    text**, e.g. a song to learn): it's listed with the entry (**↩** refunds an unsuitable one), and the drawn ticket's text goes
    with its winner on stream and in chat.
  - **Prizes and pools**: each prize draws from the ticket types (or groups) you pick, with how many winners. Odds go by tickets.
  - **🍀 LUCKY**: someone who already won can be drawn again — they don't get that prize, and you press **🔁 Redraw** when ready.
  - A closing time, a reply check (the winner answers in chat within N seconds) and the winner's chat line can be set. Viewers can
    check their tickets with `!我的抽獎券`.
  - Tickets aren't in the Chat tab's "to announce" and "waiting redemptions"; the ending roll still counts them as redemptions.
  - **📺 On stream** (a new Browser Source, `/overlay/giveaway.html`, 1600 × 900, scaled to 50%): a panel while a giveaway is open
    (how to enter, the running total, the prizes, the closing time); a prize's first draw shows **everyone who's in** (names and
    tickets) until you press **▶ Spin**; each draw plays its prize's game — **🎰 reel** or **🎡 wheel**
    (one slice each, sized by tickets), short / normal / long — then the winner card (picture, name, prize, confetti) or the 🍀 LUCKY
    card until you press **⏭ Next**; and **🏆 the winners** at the end. The winner's chat line waits until the overlay shows who it
    is. Built-in sounds, or files from `alert-media`; **▶ Test** plays a made-up draw on stream only.
- **🎥 VTube Studio**: the 👕 Outfits tab is now **🐯 Avatars**, with two pages at the top: 👕 veadotube and 🎥 VTube Studio
  ([docs/tabs/outfits.md](docs/tabs/outfits.md#-vtube-studio)).
  - Turn on **Start API (allow plugins)** in VTube Studio, press **▶ Connect** and click Allow there; after that it connects by
    itself whenever VTube Studio is running.
  - Press the current model's **hotkeys** from the dashboard (as the keyboard does), turn **expressions** on and off, and
    **load models** (two clicks).
  - Rewards can press a hotkey too: each reward effect in 🔔 Alerts has a **🎥 VTube Studio hotkey** and **back after** (an
    expression goes back to how it was, any other hotkey is pressed again). An effect can be just a hotkey; while VTube Studio
    isn't connected, a reward with only a hotkey is refunded.
  - **👕 Outfits in VTube Studio**: 🎟️ Rewards has a new use, **👕 Outfit (VTube Studio)** (the old one is now "👕 Outfit
    (veadotube)"). Each cloth is a hotkey you make in VTube Studio ("change to cloth A"), ticked here. Each reward either puts
    on **👕 its own cloth**, waits for **🖱 your pick** on a card, or spins a **🎡 wheel** on the giveaway overlay. ☆ makes one
    the default, and it can go back after a few minutes.
- **🎤 Which graphics card Leihu uses**: with two NVIDIA cards, set `LEIHU_GPU` in `.env` (the card's UUID, or its
  nvidia-smi number) and Leihu uses that card when the song queue starts it ([docs/tabs/leihu.md](docs/tabs/leihu.md)).
  Leihu opened from its own shortcut isn't affected.

#### Fixes

- **🎭 Mood request log** (`mood-picks.jsonl`): two things happening at once (say, the pick and the send) were sometimes
  written in the wrong order; now always in the order they happened.

---

## 2026.11-4 — 2026-11-28

### 繁體中文

**搭配**：Node.js LTS · 雷虎練唱台 1.6.x–2.3.x（以 2.3.5 確認過）· 模式需要 Streamlabs Desktop 或 OBS Studio 30
以上 · 換裝需要 veadotube mini 2.1 以上。

#### ⚠ 需要動手

- **重新啟動**程式（關掉後再執行 `start.bat`／`start_zh.bat`），並重新整理控制台。
- 兌換項目的設定搬到新的「**🎟️ 兌換**」分頁；原本的設定都會保留，不用重設。
- 想讓片尾名單也感謝用在 Power-ups 的小奇點：控制台上方會出現權限提示，按「**重新授權 →**」，讓 Twitch 多給一項權限
  （讀取小奇點）。不授權也沒關係，其他都照常。

#### 新功能

- **🤖 聊天機器人（取代 Nightbot）**：新的「**🤖 機器人**」分頁可以設定自己的**指令**和**定時訊息**。
  - 指令：名稱和其他名稱、回覆內容、誰可以用（所有人／訂閱者以上／VIP 以上／管理員）、全體和每位觀眾的冷卻時間。
    回覆可以用 `$(user)` `$(touser)` `$(query)` `$(count)` `$(uptime)` `$(followage)` `$(sheet)`（歌單連結）
    `$(commands)` `$(pick a|b)` `$(random 1-100)` 等變數；「▶ 試試看」可以先看會說什麼，不會發出去。
  - 定時訊息：每幾分鐘發一次，可以設定「聊天室至少幾句」才發、只在直播中發；一次只發一則，間隔至少 2 分鐘。
  - 預設有 `!歌單`（歌單試算表連結）和 `!commands`。用你的 Twitch 帳號發言，只有程式開著時才會運作。
  - 設定好之後，**記得把 Nightbot 裡相同的指令和定時訊息關掉**，不然會發兩次。
- **🎭 情境點歌（AI 依心情選歌）**：觀眾兌換設成「🎭 情境點歌」的項目、寫下心情（例如「今天好寂寞」），
  Claude（Anthropic 的 AI）會從歌單挑一首，並寫一句要發到聊天室的話（中文和英文各一句）。**一定要你看過才會送出**：
  選好的歌在「待審核」等你，可以修改，按「✓ 加入佇列，發中文」或「發英文」才會加入佇列並把那一句發到聊天室；也可以「🔁 換一首」，或按 ✕ 退還點數。
  - 到「🎟️ 兌換」分頁把一個兌換項目設為「🎭 情境點歌」（記得在 Twitch 開啟「要求觀眾輸入文字」），並在下方輸入你的
    Anthropic API 金鑰（使用你自己的 Anthropic 帳號計費，每次選歌約 0.01–0.05 美元）。
  - 「🏷 幫歌曲標記心情」：Claude 讀雷虎練唱台裡的歌詞，幫每首歌記下心情，選歌會更準（整批半價，幾百首約 1–3 美元，做一次就好）。
  - 每次選歌都會記在 `mood-picks.jsonl`：觀眾寫的話、選了哪首、原因、花費，以及你發了中文、英文還是改過的那句，或退還了，
    方便直播後回顧。
- **⚠ 缺少 Twitch 權限的提示**：Twitch 授權是在某項功能加入之前做的，控制台上方會說明哪些功能因此無法使用，並提供「重新授權 →」。
- **🔊 統一 Clip 音量**：!so 和 !watch 的 Clip 會用差不多的音量播放：太小聲的調大、太大聲的調小，
  突然很大聲的片段（例如尖叫）會在播放時壓低。Clip 開始前只多等不到 0.1 秒。可以在「💬 聊天室 → ⚙ → Shoutout Clip」關閉。
  開啟後請在 OBS 重新調一次 Clip 播放器的音量。需要 ffmpeg（裝了雷虎練唱台就有）；沒有的話仍會壓低大聲的片段。
- **＋ 新增兌換項目**：在「🎟️ 兌換」分頁直接建立新的兌換項目（名稱、點數、用途、說明、是否要輸入文字）。
  由 App 建立，所以一建立就由點歌系統管理（可以完成和退還），不用再「交給點歌系統管理」。
- **🎟️ 兌換特效可以用兌換項目的圖示**：圖片可以選「🎟️ 兌換項目的圖示」，就是 Twitch 上那個項目的圖示（112 × 112；
  沒有自己的圖示就用 Twitch 預設的）。新加上特效的兌換項目會先用它，大小 10%（圖示很小，放大會糊）。原本的特效不會變。
  在 Twitch 換了圖示，特效也會跟著換。
- **🎟️ 兌換分頁**：頻道上每個兌換項目在這裡設定用途 ——「🎤 點歌」、「🎲 隨機點歌」（和要抽的歌單分頁）、「👕 換裝」、「🎭 情境點歌」或無 ——
  另外可以勾選「🎟️ 特效」，單獨使用或加在主要用途上（例如換裝時加一個音效）。完成和退還由主要用途決定。原本分散在「💬 聊天室 ⚙」
  （交給點歌系統管理）、「👕 換裝」（勾選會換裝的獎勵）和「🔔 通知」（加入兌換項目）的設定都搬到這裡。
  點歌、隨機點歌或換裝的項目如果沒辦法退還點數（還沒交給點歌系統管理，或在 Twitch 開了「略過獎勵請求佇列」），會顯示 ⚠ 和解決方法。
- **🎬 `!so` 播較新的 Clip**：以前只會從對方觀看次數最高的 20 個 Clip 裡挑，所以老是那幾個舊的；現在預設從最新的 50 個裡隨機挑。
  想用原本的方式，到聊天分頁 ⚙ →「**Shoutout 的 Clip**」選「觀看次數最高的 20 個」。
- **📋 練習分頁和每個兌換項目的分頁**：「🎵 點歌佇列 → ⚙ → 歌單分頁」改成選一個「**練習分頁**」（原本取消勾選的那個，
  會自動帶過來）：待審核的「＋ 加入」加到這裡，這裡的歌不會被點或抽到，但**雷虎練唱台的「全部準備」和 🔗 連結搜尋現在也會處理它們**，
  練歌時伴奏已經準備好。🎤 點歌可以用哪些分頁，現在和 🎲 一樣在「🎟️ 兌換」分頁勾選（都不勾 = 練習分頁以外全部）。
- **🎤 忘了切唱歌模式的提醒**：雷虎練唱台在不是唱歌的模式下播放歌曲時（例如聊天模式的 BGM 還開著），控制台最上面會出現提醒和
  「**切到 🎤 唱歌**」按鈕；按了才會切換，直播畫面不會自己改變。哪些模式算唱歌，在「🎛 模式」→ 編輯 →「**🎤 唱歌用**」設定；
  原本會暫停 Clip 的模式預設勾選。需要雷虎練唱台 1.4.3 以上。
- **📱 提詞機：在平板上看歌詞和聊天室**：給防噴罩擋住螢幕時用。平板或手機（和電腦連同一個 Wi-Fi）開 `http://<這台電腦>:3000/prompter`，
  會顯示雷虎練唱台正在播的歌詞（跟著唱的位置上色）、歌曲進度條和聊天室；直放時聊天室在下面，橫放時在右邊。
  歌詞和聊天室的字可以各自放大縮小，也可以隱藏聊天室。只是顯示，不會改到雷虎練唱台或直播。網址在「🎤 雷虎練唱台 → ⚙」。
- **📖 每個分頁的使用說明**：控制台每個分頁現在都有自己的說明頁（[docs/README_zh_TW.md](docs/README_zh_TW.md)），另外還有 🎭 情境點歌、
  🎬 Clip 和感謝名單、🖼 疊加層的說明。分頁列右邊的「**❓**」會打開目前分頁的說明（跟著控制台的語言）。`SETUP_zh_TW.md` 現在只放安裝、
  設定和問題排解。

#### 修正

- 一個兌換項目同時有特效和其他功能時，兩邊都可能標成完成或退還，互相蓋掉。現在只有主要用途會處理。
- 交給點歌系統管理的項目，換裝和特效的設定現在也會跟著換到複本（之前只有點歌和隨機點歌會）。
- 手機上的分頁列改成可以左右滑動，不會把分頁名稱擠成直的。
- 暫停清單、🤖 定時訊息、🔔 通知和 🎭 標記心情的時間，現在跟著控制台的語言顯示（之前跟著 Windows 的語言）。
- 🎭 情境點歌在片尾名單算點歌（之前算在兌換），聊天室也不會再把它標成要感謝的兌換。
- 揪團次數用完時，現在會說明 Twitch 每 10 分鐘只能揪團 10 次（被拒絕的也算），而不是只說「操作太頻繁」；被拒絕的揪團也會記在紀錄裡。
- 雷虎練唱台排隊的工作很多時（例如直播中它暫停背景處理），排在第 30 個以後的歌在歌單卡片上會顯示成失敗；現在只有雷虎練唱台
  真的回報錯誤才算失敗，其他都顯示處理中。
- 雷虎練唱台 2.3.1 起，YouTube 下載預設關閉：點歌系統會說明怎麼開啟（在雷虎練唱台 3 秒內點左上角標題五下），開啟前不會匯入，
  歌也不會被標成失敗。
- `!endingtk` 片尾名單：贈送訂閱的觀眾在「感謝訂閱」的名字後面會標出送了幾份（🎁×5）；收到的觀眾一樣列在「感謝訂閱」。
- `!endingtk` 片尾名單：用在 Power-ups（訊息特效、放大表情、慶祝特效）和連擊的小奇點，現在也算進「感謝小奇點」
  （之前只算聊天室裡的 Cheer）。需要重新授權一次，見上面。
- 🛡 管理 → 🚀 揪團：確認改成一個清楚的框，寫出要揪到哪裡（是否直播中、幾位觀眾、片尾名單何時播），下面有「**🚀 確定出發**」和「**先不要**」；
  之前是按鈕本身變成問句，看不出要再按一次。

### English

**Works with:** Node.js LTS · Leihu Singsing 1.6.x–2.3.x (checked with 2.3.5) · for modes, Streamlabs
Desktop or OBS Studio 30+ · for outfits, veadotube mini 2.1+.

#### ⚠ Action needed

- **Restart** the app (close it, run `start.bat` / `start_zh.bat` again) and refresh the dashboard.
- Reward settings moved to the new **🎟️ Rewards** tab; what you had set up is kept, nothing to redo.
- For the ending roll to thank Bits spent on Power-ups: press **Authorize again →** in the permission notice at the
  top of the dashboard, so Twitch gives one more permission (reading Bits). Without it everything else works as before.

#### What's new

- **🤖 Chat bot (instead of Nightbot)**: the new **🤖 Bot** tab sets up your own **commands** and **timers**.
  - Commands: a name and other names, the reply, who may use it (everyone / subscribers and up / VIPs and up /
    mods), and a cooldown for everyone and for each viewer. Replies can use `$(user)` `$(touser)` `$(query)`
    `$(count)` `$(uptime)` `$(followage)` `$(sheet)` (the song list link) `$(commands)` `$(pick a|b)`
    `$(random 1-100)`; **▶ Try** shows what it would say without posting it.
  - Timers: a message every so many minutes, optionally only after enough chat lines and only while live; one at a
    time, at least 2 minutes apart.
  - `!歌單` (the song sheet link) and `!commands` come ready. It posts as your Twitch account, only while the app runs.
  - Once it's set up, **turn the same commands and timers off in Nightbot**, or chat gets them twice.
- **🎭 Mood requests (情境點歌, AI picks a song for a mood)**: a viewer redeems a reward set to 🎭 and writes how
  they feel ("I'm feeling lonely today"); Claude (Anthropic's AI) picks one song from your list and writes a line for
  chat, in 中文 and in English. **Nothing goes out before you've seen it**: the pick waits in Pending Review, where you
  can change the lines and press **✓ Queue + post 中文** or **English** to queue the song and post that line, **🔁 Another** for a different song, or ✕ to refund.
  - In the **🎟️ Rewards** tab, set a reward to 🎭 Mood request (turn on "Require Viewer to Enter Text" for it on
    Twitch) and enter your Anthropic API key below the list (billed to your own Anthropic account, about
    US$0.01–0.05 per pick).
  - **🏷 Tag songs by mood**: Claude reads the lyrics in Leihu Singsing and notes each song's moods, for better picks
    (one batch at half price, roughly US$1–3 for a few hundred songs, once).
  - Every pick is written to `mood-picks.jsonl`: the viewer's words, the song, why, what it cost, and whether you
    sent the 中文, English or a changed line, or refunded it, to look back on after a stream.
- **⚠ Missing Twitch permissions notice**: when the Twitch authorization is older than a feature that needs it, the
  top of the dashboard says which features can't work and offers **Authorize again →**.
- **🔊 Even clip volume**: clips from !so and !watch play at about the same volume — quiet ones turned up,
  loud ones down, and loud moments (a scream) turned down as they play. A clip starts less than 0.1 s later.
  Turn it off in 💬 Chat → ⚙ → Shoutout clips. Set the clip player's volume in OBS once after updating.
  Needs ffmpeg (there with Leihu Singsing); without it, loud moments are still turned down.
- **＋ New reward**: create a reward right in the **🎟️ Rewards** tab (name, points, use, description, whether
  viewers type something). The app makes it, so the app manages it from the start (done and refund) — no
  taking over needed.
- **🎟️ Reward effects can show the reward's icon**: pick "🎟️ The reward's icon" as the picture: the reward's icon
  on Twitch (112 × 112; Twitch's standard one when it has none). A reward that gets an effect now starts with it,
  at 10 % (the icon is small and blurs when larger). Existing effects stay as they are. Change the icon on Twitch
  and the effect follows.
- **🎟️ Rewards tab**: every reward on your channel gets its use here — 🎤 song request, 🎲 random song (and the
  sheet tabs it draws from), 👕 outfit, 🎭 mood request or none — and a 🎟️ Effect tick, on its own or on top of the main use (e.g.
  an outfit change with a sound). The main use decides done and refund. What was spread over 💬 Chat ⚙ (handing
  rewards over), 👕 Outfits (ticking outfit rewards) and 🔔 Alerts (adding a reward) is all here now. A song,
  random-song or outfit reward that can't give points back (not handed over yet, or “Skip Reward Requests Queue”
  on at Twitch) shows a ⚠ with how to fix it.
- **🎬 `!so` plays newer clips**: it used to pick from the broadcaster's 20 most-viewed clips only, so the same old
  ones kept coming up; now it picks at random from their newest 50 by default. For the old way, Chat tab ⚙ →
  **Shoutout clips** → **The 20 most viewed**.
- **📋 A practice tab, and tabs per reward**: 🎵 Song Queue → ⚙ → Sheet tabs now picks one **practice tab** (the tab
  you had unticked carries over): Pending's "＋ Add to" adds there, and its songs can't be requested or drawn, but
  **Leihu's "Prepare all" and the 🔗 link finder now take them too**, so the backing track is ready when you practise.
  Which tabs 🎤 song requests take is now ticked in the 🎟️ Rewards tab, like 🎲 (none = every tab but the practice tab).
- **🎤 A reminder when you forget the singing mode**: when Leihu plays a song while the mode on isn't a singing one
  (e.g. a talking mode's BGM still on), a banner at the top of the dashboard says so, with **Switch to 🎤 Sing**;
  nothing on stream changes until you click. Which modes are for singing: 🎛 Modes → Edit → **🎤 For singing**,
  ticked by default on modes that hold clips. Needs Leihu 1.4.3+.
- **📱 Prompter: lyrics and chat on a tablet**: for when a mic shield hides the screen. On a tablet or phone on the
  same Wi-Fi, open `http://<this PC>:3000/prompter`: Leihu's lyrics as they play (filled as you sing), the song's
  progress and the chat — below in portrait, beside in landscape. Lyrics and chat each have their own text size, and
  the chat can be hidden. It only shows; nothing on it changes Leihu or the stream. Its address: 🎤 Leihu → ⚙.
- **📖 A how-to page for each tab**: every dashboard tab now has its own page ([docs/README.md](docs/README.md)), plus
  pages for 🎭 mood requests, 🎬 clips and rolls, and 🖼 overlays. **❓** at the right of the tab bar opens the page of the
  tab you're on (in the dashboard's language). `SETUP.md` is now installing, configuration and fixing problems only.

#### Fixes

- A reward with an effect and another use could be marked done by one and refunded by the other. Now only the
  main use does.
- Times in the held list, 🤖 timers, 🔔 alerts and 🎭 mood tagging now follow the dashboard's language (before,
  Windows' language).
- 🎭 Mood requests count as song requests on the ending roll (before, as redemptions), and the Chat tab no longer
  marks them as redemptions to thank.
- When raids run out, the dashboard now says Twitch allows 10 raid tries per 10 minutes, refused ones included
  (before, just "too many requests"). Refused raids are also written to the log.
- A reward handed over to the app now keeps its outfit and effect settings on the copy too (before, only song
  request and random song did).
- On a phone the tab bar scrolls sideways instead of squeezing the tab names into a column.
- With many jobs waiting in Leihu (e.g. while it pauses background work during a stream), songs past the 30th
  showed as failed on the queue cards; now only an error Leihu reports counts as failed, the rest show processing.
- From Leihu 2.3.1, YouTube downloads start off: the song queue says how to turn them on (click Leihu's title, top
  left, five times within 3 seconds); until then nothing is imported, and songs aren't marked failed.
- `!endingtk` ending roll: a viewer who gifted subs shows how many after their name under Subscribers (🎁×5);
  the viewers they gifted are listed there too.
- `!endingtk` ending roll: Bits spent on Power-ups (message effects, gigantified emotes, celebrations) and combos now
  count under Cheers (before, only cheers in chat did). Needs authorizing once more, see above.
- 🛡 Moderate → 🚀 Raid: the confirmation is now a clear box saying where the viewers go (live or not, viewers,
  when the ending roll plays), with **🚀 Raid now** and **Not now**; before, the button itself turned into a
  question, and nothing said to click it again.

---

## 2026.11-3 — 2026-11-23

### 繁體中文

**搭配**：Node.js LTS · 雷虎練唱台 1.6.x–2.0.x（以 2.0.0 確認過）· 模式需要 Streamlabs Desktop 或 OBS Studio 30
以上 · 換裝需要 veadotube mini 2.1 以上。

#### ⚠ 需要動手

- **重新啟動**程式（關掉後再執行 `start.bat`／`start_zh.bat`），並重新整理控制台。
- 從 **TriggerFyre** 換成 🎟️ 兌換特效：把音效和圖片存到 `alert-media`，設定好兌換項目，再到 TriggerFyre 把每一個關掉 ——
  否則會播兩次。
- 通知是選用的：加入它的瀏覽器來源之前，直播畫面上不會多出任何東西。如果你同時保留 Streamlabs 的 Alert Box
  （或其他通知服務），請把其中一個靜音或隱藏，否則每則通知會出現兩次。

#### 新功能

- **🔔 直播畫面上的通知**（`/overlay/alerts.html`），取代 Streamlabs 的 Alert Box：追隨、訂閱、贈訂、小奇點和揪團，
  一次一則，用疊加層的主題和語言；一次送出多份訂閱只顯示一則。在新的「**🔔 通知**」分頁，每一種都可以設定開關、
  最低門檻、顯示多久、`alert-media` 資料夾裡的圖片／GIF／影片和音效（或內建的提示音；全部共用一個「**🔊 預設音效**」，
  也可以各自選；每個音效檔播放時會自動調成一樣大聲），以及到達一定數量時的**大型通知**（例如 50 人以上的揪團）。
  「**▶ 測試**」只在直播畫面上顯示一則假的通知；「**↻ 重播**」再顯示一次最近的通知。兩種版面 —— 圖在上（800 × 600）
  或圖在左（1600 × 300）—— 都列在「🎨 外觀與疊加層」，可以「**複製**」。
- **🎟️ 兌換特效**（`/overlay/reward-effects.html`，在「🔔 通知」分頁），取代 TriggerFyre：頻道點數兌換時播放音效（放好幾個 =
  每次隨機一個）、放在你指定位置的圖片／GIF／影片，或兩者都有，也可以顯示兌換的人。播完 → 兌換標成完成；關閉、跳過、
  排隊超過 20 個或清除 → 退還點數。可以依序播放、一起播放（最多 3 個）或跳過新的。「**⏸ 暫停**」—— 或勾選「**🎟️ 這個模式時
  暫停兌換特效**」的模式（新的 🎤 唱歌模式預設勾選）—— 會讓兌換先排隊。
- **⏸ 等待中的 Clip 看得到了**：模式暫停 Clip（例如 🎤 唱歌）時，`!so`、`!watch`、`!tk`、`!endingtk` 會等到切換模式；
  現在最上面一列會顯示「**⏸ N 個等待中**」，按一下可以「**▶ 現在播放**」或「**✕ 不播**」（`!tk` 的名單會放回去）。
  模式按鈕上的 ⏸ 拿掉了。之前在唱歌時打 `!tk`，感謝名單會默默等到換模式才播，再打一次 `!tk` 還會說名單是空的。
- **📂 回報問題用的紀錄**：每次啟動都會把黑色視窗的內容存到 `logs/`，每次一個以日期時間命名的資料夾（`app.log`，點歌系統
  啟動雷虎練唱台時還有 `leihu.log`），token 和密碼會被遮掉。保留最近 30 次啟動，以及 14 天內的全部。「🎨 外觀與疊加層」→
  「**📂 這次執行的紀錄**」會打開目前這個。

#### 修正

- 直播中切換主題時，疊加層的文字可能變成亂碼（例如咖啡主題的「正在演唱」歌名），要再切一次才恢復：現在每個主題的字型
  只載入一次並保留，不再替換。
- 直播或網路斷線時：
  - 直播斷線 15 分鐘內恢復（Twitch 會開新的直播和 VOD）時，聊天室分頁的「**要宣讀**」會保留，斷線前的追隨、訂閱、
    揪團不會再消失。
  - 和 Twitch 斷線期間兌換的頻道點數（本系統建立的獎勵），連線恢復後會補收，不會停在 Twitch 的佇列裡沒人看到。
  - 沒有關閉、只是沒有回應的連線會在 15 秒內發現並重新連線；恢復時只訂閱到一部分（少了聊天室）的連線會重來，
    不會一直收不到直到重新啟動。
  - 點歌紀錄寫入失敗時會一直重試到試算表收到為止，不會遺失。

#### 說明文件

- 安裝說明：通知和兌換特效的瀏覽器來源要勾選「**透過 OBS 控制音訊**」，聲音才會出現在混音器、跟著來源的音量和靜音，
  並進到直播。
- 安裝說明：雷虎練唱台的聲音用「應用程式音訊擷取」時，如果人聲一下比音樂快、一下比音樂慢，有新的疑難排解（改擷取
  輸出裝置、錄音介面的硬體虛擬輸出或虛擬音訊線）。

### English

**Works with:** Node.js LTS · Leihu Singsing 1.6.x–2.0.x (checked with 2.0.0) · for modes, Streamlabs
Desktop or OBS Studio 30+ · for outfits, veadotube mini 2.1+.

#### ⚠ Action needed

- **Restart** the app (close it, run `start.bat` / `start_zh.bat` again) and refresh the dashboard.
- Moving from **TriggerFyre** to 🎟️ reward effects: save your sounds and pictures into `alert-media`, set the
  rewards up, then turn each one off in TriggerFyre — or it plays twice.
- Alerts are optional: nothing new shows on stream until you add their Browser Source. If you keep
  Streamlabs' Alert Box (or another alert service) too, mute or hide one of them, or each alert shows twice.

#### What's new

- **🔔 Alerts on stream** (`/overlay/alerts.html`), instead of Streamlabs' Alert Box: follows, subs, gift
  subs, cheers and raids, one at a time, in the overlay theme and language; a gift of several subs is one
  alert. In the new **🔔 Alerts** tab each kind has on / off, a minimum, how long it shows, a picture / GIF /
  video and a sound from the `alert-media` folder (or a built-in chime; one **🔊 default sound** for all of
  them, unless a kind picks its own; every sound file is evened out to the same loudness as it plays), and a
  **big version** from an amount up (e.g. raids from 50 viewers). **▶ Test** shows a made-up alert on stream
  only; **↻ Replay** shows a recent one again. Two layouts — picture above (800 × 600) or on the left
  (1600 × 300) — both listed under 🎨 Look & overlays with **Copy**.
- **🎟️ Reward effects** (`/overlay/reward-effects.html`, in the 🔔 Alerts tab), instead of TriggerFyre: a
  channel-point reward plays a sound (several = one at random), a picture / GIF / video where you put it, or
  both, and can show who redeemed it. Played → the redemption is marked done; turned off, skipped, past 20
  waiting or cleared → refunded. One after the other, together (up to 3) or skip the new one. **⏸ Pause** — or a
  mode with **🎟️ Pause reward effects** (new 🎤 singing modes have it) — keeps them waiting.
- **⏸ Held clips you can see**: while a mode holds clips (e.g. 🎤 singing), `!so`, `!watch`, `!tk` and `!endingtk` wait
  for the next mode; the top bar now shows **⏸ N waiting**, with **▶ Play now** and **✕ Drop** (a `!tk` roll's names go
  back on the list). The ⏸ on the mode button is gone. Before, a `!tk` while singing waited silently until the mode
  changed, and a second `!tk` said the list was empty.
- **📂 Logs for bug reports**: every start now saves what the black window shows in `logs/`, one folder per
  start named by date and time (`app.log`, plus `leihu.log` when the song queue starts Leihu), with tokens and
  passwords blanked. The last 30 starts and anything from the last 14 days are kept. 🎨 Look & overlays →
  **📂 This run's logs** opens the current one.

#### Fixes

- Changing the theme while an overlay is on stream could garble its text (e.g. the now-playing title in Coffee)
  until the next switch: each theme's fonts now load once and stay, instead of being swapped.
- When the stream or the network drops:
  - A stream that drops and is back within 15 minutes (Twitch starts a new broadcast and VOD) keeps
    the Chat tab's **To announce**: followers, subs and raids from before the drop no longer disappear.
  - Channel-point redemptions made while the connection to Twitch was down are picked up when it's back
    (rewards the app made), instead of waiting unseen in Twitch's queue.
  - A connection that goes quiet without closing is noticed within 15 seconds and made again, and one
    that comes back only partly subscribed (chat missing) starts over, instead of staying deaf until a restart.
  - A request-history write that fails is tried again until the sheet takes it, instead of being lost.

#### Docs

- Setup: tick **Control audio via OBS** on the alerts and reward-effects Browser Sources, so their sound is in
  the mixer, follows the source's volume and mute, and reaches the stream.
- Setup: new troubleshooting for the voice drifting ahead of and behind the music when Leihu's sound comes in
  through Application Audio Capture (capture an output device, an audio interface's virtual output or a
  virtual cable instead).

---

## 2026.11-2 — 2026-11-15

### 繁體中文

**搭配**：Node.js LTS · 雷虎練唱台 1.6.x–2.0.x（以 2.0.0 確認過）· 模式需要 Streamlabs Desktop 或 OBS Studio 30
以上 · 換裝需要 veadotube mini 2.1 以上。

#### ⚠ 需要動手

- **重新啟動**程式（關掉後再執行 `start.bat`／`start_zh.bat`），並重新整理控制台。
- 在 OBS／Streamlabs 把每個**瀏覽器來源重新整理**一次（內容 →「**重新整理目前頁面的快取**」）：歌單、休息卡和
  Clip 播放器要載入新的主題檔案。在你選別的主題之前，看起來都和原本一樣。
- 疊加層的面板不透明度、亮度和語言從「🎵 點歌佇列 → ⚙」移到最上面的「**🎨 外觀與疊加層**」；原本的數值不變。新功能都是
  選用的：其他什麼都不用改。
- 終端機版安裝精靈（`setup.bat`／`setup.ps1`、`setup_zh.*`）已移除：請用網頁版精靈（`start_zh.bat` 會開啟）或
  [SETUP_MANUAL.md](SETUP_MANUAL.md)。你的 `.env` 不受影響；資料夾裡留下的舊檔案可以刪掉。

#### 新功能

- **🎨 主題和文字大小**（最上面、EN／中文旁邊的「**🎨 外觀與疊加層**」）：五個主題 ——「**霓虹**」（原本的樣子）、「**日光**」、
  「**高對比**」、「**海洋**」、「**奶油咖啡**」—— 控制台和疊加層分開選；控制台的文字大小（85–140%，每個瀏覽器和
  手機都一樣）、歌單和休息卡的文字大小。疊加層立刻改變，在 OBS 裡的大小不變；疊加層網址加上 `?theme=…`
  可以單獨用別的主題。
- **💬 直播畫面上的聊天室**（`/overlay/chat.html`），取代 OneComme：四種樣式（面板、對話泡泡、簡單列表、橫向一排）、
  Twitch 徽章和表情符號、兌換和訂閱／贈訂／揪團／追隨；被刪除的訊息和被封鎖的觀眾會立刻消失。用過 OneComme 的模式
  會提供「**選擇替代…**」。
- **👕 換裝**（veadotube mini）：觀眾兌換獎勵後會跳出卡片（雷虎練唱台分頁不會跳），點一下要穿的衣服；兌換會自動
  完成，或退還。可以設定預設服裝（☆）和「**N 分鐘後換回預設服裝**」。
- **🚀 搭配片尾名單揪團**：🛡 管理 → 揪團，勾選「**🎬 搭配片尾名單**」會播 `!endingtk` 的片尾名單，名單結束 10 秒後
  出發。取消揪團，或這段期間有人揪團過來，兩個都會停止。
- 開場用的「**準備中／STARTING SOON**」卡片（`/overlay/break.html?card=opening`）；兩種卡片都可以用 `?min=10` 或
  `?at=20:00` 倒數。
- **歌單分頁和抽歌方式改在控制台設定**（🎵 點歌佇列 → ⚙）：勾選哪些分頁可以點歌，選擇加權或完全隨機 —— 不用再改 `.env`。
- **授權**：點歌系統現在以 [MIT 授權](LICENSE) 釋出。

#### 修正

- 同名但不同歌手的兩首歌，現在各自有自己的點歌紀錄（上次被點、被誰點、隨機點歌冷卻）。之前點其中一首會算到另一首；
  歷史試算表裡已經混在一起的舊紀錄不會改變。
- 點歌和隨機點歌的兌換不會再出現在 💬 聊天室分頁的「要宣讀」（歌單裡已經有了）。
- 停止 Clip 後馬上播的感謝名單不會再被清掉。
- 控制台的雷虎練唱台分頁現在會用它設定裡選的輸出裝置播放，和它自己的視窗一樣。之前瀏覽器不允許，雷虎練唱台只能用
  Windows 預設裝置播放。如果在雷虎練唱台分頁唱歌時，直播上的歌聲會稍微落後音樂（在它自己的視窗不會），這應該能修正。
- 切換 EN／中文時，最上面的雷虎練唱台狀態不會再暫時顯示成未開啟。
- 在手機上控制台不會超出畫面：最上面一列和手動點歌列會換行，很長的歌名也不會讓頁面變寬。

#### 雷虎練唱台 2.0

照常運作。它新的全域快捷鍵屬於雷虎練唱台自己的視窗：從控制台啟動（「**▶ 啟動雷虎練唱台**」）時沒有作用，而且控制的是
雷虎練唱台的視窗，不是控制台的雷虎練唱台分頁。

### English

**Works with:** Node.js LTS · Leihu Singsing 1.6.x–2.0.x (checked with 2.0.0) · for modes, Streamlabs
Desktop or OBS Studio 30+ · for outfits, veadotube mini 2.1+.

#### ⚠ Action needed

- **Restart** the app (close it, run `start.bat` / `start_zh.bat` again) and refresh the dashboard.
- **Refresh each Browser Source** in OBS / Streamlabs once (its properties → **Refresh cache of current
  page**): the song list, break card and clip player load the new theme files. They look as before until
  you pick another theme.
- The overlays' panel opacity, brightness and language moved from 🎵 Song Queue → ⚙ to **🎨 Look & overlays**
  at the top; your values stay. Everything new is optional: nothing else to change.
- The terminal setup wizard (`setup.bat` / `setup.ps1`, `setup_zh.*`) is gone: use the web wizard
  (`start.bat` opens it) or [SETUP_MANUAL.md](SETUP_MANUAL.md). Your `.env` stays as it is; the old
  files left in your folder can be deleted.

#### What's new

- **🎨 Themes and text sizes** (**🎨 Look & overlays** at the top, beside EN / 中文): five themes — **Neon** (the original),
  **Daylight**, **High contrast**, **Ocean**, **Cream & coffee** — chosen apart for the dashboard and the
  overlays; the dashboard's text size (85–140%, the same on every browser and phone), the song list's and
  the break card's. Overlays change at once and keep their size in OBS; `?theme=…` on an overlay URL gives
  it its own theme.
- **💬 Chat on stream** (`/overlay/chat.html`), instead of OneComme: four styles (panel, bubbles, plain
  lines, one row), Twitch badges and emotes, redemptions and subs / gifts / raids / follows; deleted
  messages and banned viewers leave at once. Modes that used OneComme offer **Pick a replacement…**.
- **👕 Outfits** with veadotube mini: viewers redeem a reward, a card pops up (not over the Leihu tab) and
  you click the outfit to wear; the redemption is completed, or refunded. A default outfit (☆) and
  **Back to the default after N minutes**.
- **🚀 Raid with the ending roll**: 🛡 Moderate → Raid with **🎬 With the ending roll** plays the
  `!endingtk` roll so the raid goes 10 seconds after it ends. Cancel, or someone raiding you meanwhile,
  stops both.
- **準備中 / STARTING SOON** card for the opening (`/overlay/break.html?card=opening`); both cards count
  down with `?min=10` or `?at=20:00`.
- **Sheet tabs and random pick in the dashboard** (🎵 Song Queue → ⚙): tick which tabs viewers can request,
  and choose weighted or pure random — no more editing `.env`.
- **License:** the song queue is now released under the [MIT License](LICENSE).

#### Fixes

- Two songs with the same title by different artists now each keep their own request history (last
  requested, by whom, the random cooldown). Before, requesting one updated the other's; past requests
  already mixed in the history sheet stay as they are.
- Song-request and random-song redemptions no longer show as "to announce" in the 💬 Chat tab (the queue
  already has them).
- Stopping a clip no longer blanks a sponsor roll that starts right after it.
- In the dashboard's Leihu tab, Leihu now plays on the output device chosen in its settings, like its own
  window. Before, the browser refused that and Leihu played on Windows' default device. If the singing on
  stream fell slightly behind the music in the Leihu tab (but not in Leihu's own window), this should fix it.
- Switching EN / 中文 no longer shows the top bar's Leihu as offline until the next check.
- On a phone the dashboard fits the screen: the top bar and the manual request bar wrap, and a long song
  title no longer makes the page wider than the screen.

#### Leihu Singsing 2.0

Works as before. Its new global hotkeys belong to Leihu's own window: they don't work when Leihu is
started from the dashboard (**▶ Start Leihu**), and act on Leihu's window, not the dashboard's Leihu tab.

---

## 2026.11-1 — 2026-11-08

### 繁體中文

第一個正式版本。

#### 🚀 第一次使用？

- 新手入門（從零開始，不需要會寫程式）：https://github.com/sheng7337/twitch-song-request-system/blob/v2026.11-1/docs/STARTER_GUIDE_zh_TW.md

**搭配**：Node.js LTS · 雷虎練唱台 1.6.x（以 1.6.8 確認過）· 模式需要 Streamlabs Desktop 或 OBS Studio 30 以上。

#### ⚠ 需要動手（只有之前用過舊版的人）

- **歌單瀏覽器來源**：高度改成 **1470**（原本 1362），在場景裡大小設為 **480 × 735**。顯示層現在高度固定；
  用 1362 時最下面會被切掉。
- **Twitch 權限**：如果 💬 聊天室分頁顯示「**重新授權 →**」，請做一次。發言、管理（封鎖／禁言／Shoutout／
  揪團／置頂）和兌換需要舊版沒有要求的權限。
- **重新啟動**程式（關掉後再執行 `start.bat`／`start_zh.bat`），並重新整理控制台。

#### 內容

**點歌**
- 頻道點數點歌，比對 Google 試算表歌單（完全相同、模糊、羅馬拼音和假名歌名），附隨機點歌與冷卻；
  不在歌單上的歌先放在待審核。
- 直播中重新啟動伺服器，佇列也不會不見；唱過的歌記錄到歷史試算表。
- 替歌單找 YouTube 連結，並有確認用的頁面。

**雷虎練唱台**
- 排隊的歌連到練唱台的伴奏；「**唱**」直接在練唱台打開那首歌和 KEY；可以事先準備整份歌單；練唱台顯示在控制台裡。

**控制台**
- 分頁：🎵 點歌佇列、🎤 雷虎練唱台、💬 聊天室、🎛 模式 —— 英文與繁體中文。
- **每個分頁都看得到聊天室**：右邊可調寬度的即時聊天；搜尋、篩選和之前的日期在聊天室分頁。
- 聊天室工具：標示要感謝或打招呼的事件、發言和回覆、封鎖／禁言／Shoutout／揪團／置頂、完成或退還兌換、
  疊加層上的歌曲註記。
- **模式**（🎤 唱歌／💬 聊天／☕ 休息…）：按一下設定 Streamlabs Desktop 或 OBS —— 場景、顯示項目、位置、音訊
  —— 並暫停 Clip、在聊天室發言、切換分頁。

**顯示層與指令**
- 歌單顯示層（960 × 1470）、`!so`、`!watch`、`!tk` 的 Clip 播放器、`!endingtk` 感謝名單，以及
  **休息中／ON BREAK** 卡片（`/overlay/break.html`，960 × 260）。

**安裝**
- Twitch、Google 試算表、獎勵和 OBS 的安裝精靈；給新手的入門指南。

### English

The first official release.

#### 🚀 First time?

- Starter Guide (English): https://github.com/sheng7337/twitch-song-request-system/blob/v2026.11-1/docs/STARTER_GUIDE.md

**Works with:** Node.js LTS · Leihu Singsing 1.6.x (checked with 1.6.8) · for modes, Streamlabs Desktop
or OBS Studio 30+.

#### ⚠ Action needed (only if you ran an earlier copy)

- **Song list Browser Source:** set Height to **1470** (was 1362) and size it **480 × 735** in your
  scene. The overlay is now always the same height; at 1362 its bottom was cut off.
- **Twitch permissions:** if the 💬 Chat tab shows **Authorize again →**, do it once. Sending messages,
  moderation (ban / timeout / Shoutout / raid / pin) and redemptions need permissions older setups
  didn't ask for.
- **Restart** the app (close it, run `start.bat` / `start_zh.bat` again) and refresh the dashboard.

#### What's in it

**Song requests**
- Channel-point song requests matched against your Google Sheet song list (exact, fuzzy, romanized and
  kana titles), with a random-song reward and a cooldown; songs not on the sheet wait in Pending Review.
- The queue survives a server restart mid-stream; sung songs are recorded to the history sheet.
- YouTube links found for the song sheet, with a page to review them.

**Leihu Singsing**
- Queued songs linked to Leihu's backing tracks; **Sing** opens the song in Leihu at its key; the whole
  sheet can be prepared ahead; Leihu shows inside the dashboard.

**Dashboard**
- Tabs: 🎵 Song Queue, 🎤 Leihu Singsing, 💬 Chat, 🎛 Modes — in English and 繁體中文.
- **Chat beside every tab:** live chat in a resizable panel on the right; search, filters and earlier
  days in the Chat tab.
- Chat tools: what to thank or greet on stream highlighted, sending and replying, ban / timeout /
  Shoutout / raid / pin, completing or refunding redemptions, song notes on the overlay.
- **Modes** (🎤 Singing / 💬 Talking / ☕ Break …): one click sets Streamlabs Desktop or OBS — scene, what
  shows, positions, sounds — and holds clips, posts in chat and opens a tab.

**Overlays and commands**
- Song list overlay (960 × 1470), clip player for `!so`, `!watch`, `!tk`, the `!endingtk` ending roll,
  and a **休息中 / ON BREAK** card (`/overlay/break.html`, 960 × 260).

**Setup**
- A setup wizard for Twitch, Google Sheets, rewards and OBS; a starter guide for newcomers.
