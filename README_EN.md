# 🎵 VTuber Song Queue

A song request system for Twitch streamers: viewers request songs with channel points, the song list shows on
stream, and one dashboard runs the requests, the chat and your stream's scenes. It runs on your own PC, free and open source.

**[繁體中文](README.md)** · **[Starter Guide (from scratch)](docs/STARTER_GUIDE.md)** · **[Download the latest release](https://github.com/samael-leung/twitch-song-request-system/archive/refs/heads/leihu-song-request-sync.zip)** · **[Changelog](CHANGELOG.md)**

![The dashboard: song queue and chat](docs/images/dashboard-queue-en.png)

---

## What it does

### 🎵 Channel-point song requests
- Viewers redeem "Request a song" and type a title; it's matched against your song list in Google Sheets — exact,
  misspelled, romanized or kana titles all work. Songs it can't find wait in Pending Review for you to decide.
- A **random song** reward, optionally from one tab only (e.g. "Random Japanese song"); songs sung recently cool
  down for a few days, and songs nobody has asked for in a while come up more often.
- Each song shows when it was last requested and by whom; the queue survives a restart mid-stream.
- Tick which sheet tabs can be requested or drawn (songs you're still practising stay out, but Leihu still prepares them).

<img src="docs/images/overlay-en.png" width="320" alt="The song list on stream">

### 🎤 Leihu Singsing (optional)
Works with [Leihu Singsing](https://github.com/LeihuTW/Leihu-singsing), which makes backing tracks and timed lyrics from YouTube.
- Requested songs can get their backing track ready by themselves; **🎤 Sing** opens the song in Leihu at its key.
- Leihu shows in a dashboard tab; prepare the whole sheet ahead, and find YouTube links for it.

### 💬 Chat
- Live chat beside every tab: search, filters, earlier streams. What to thank or greet on stream (first chats,
  subs, bits, raids, redemptions) is highlighted.
- Send and reply, ban / timeout, Shoutout, raid, pin, and complete or refund redemptions — from the dashboard.
- **Chat on stream** (instead of OneComme): four styles, Twitch badges and emotes; deleted messages leave at once.

<img src="docs/images/chat-overlay-en.png" width="640" alt="Chat on stream: panel and bubbles">

### 🔔 Alerts
Instead of Streamlabs' Alert Box: follows, subs, gift subs, cheers and raids, one at a time, in the overlay
theme and language.
- Each kind has on / off, a minimum, how long it shows, and a picture, GIF, video and sound from the
  `alert-media` folder (or a built-in chime); one default sound for all, unless a kind picks its own. Every sound file is evened out to the same loudness.
- A **big version** from an amount up (e.g. raids from 50 viewers); a gift of several subs is one alert.
- **▶ Test** shows on stream only — nothing goes to Twitch.
- Alerts and 🎟️ reward effects are 🎞️ **animations**: one picture at a time (PNG, GIF, video) that changes when someone redeems, follows, subs… or after a few seconds. Make your own too, e.g. redeem "Feed" → eating → full 3 seconds later.

<img src="docs/images/alerts-en.png" width="640" alt="Alerts on stream: picture above and picture on the left">

**🎟️ Reward effects** (instead of TriggerFyre): a channel-point reward plays a sound, a picture, GIF or video,
where you put it on screen.
- Several sounds per reward, one at random each time; it can show who redeemed it and what they typed.
- Played → the redemption is marked done; not played (turned off, skipped, queue full) → refunded.
- A mode can pause them (while singing, say); they play in turn afterwards.

### 🎛 Modes
"🎤 Singing", "💬 Talking", "☕ Break"… one click sets Streamlabs Desktop or OBS — scene, which sources show,
positions and audio — and can hold clips, post in chat and switch the dashboard tab.

### 🎬 Clips, thank-you rolls and raids
- `!so` sends a Shoutout and plays one of their clips; `!watch` plays a Twitch clip or YouTube video.
- `!tk` thank-you roll and `!endingtk` ending roll: raiders, subs, bits, new followers, redemptions, requests and
  the most active chatters.
- **Raid with the ending roll**: the roll is timed so the raid goes 10 seconds after it ends.
- **📺 Roll settings**: each roll's music and opening voice (5 built in, like 「提供」), seconds per page and which
  background pictures to use, in 💬 Chat → ⚙, with ▶ Test.
- **🚀 Raid suggestions**: 🚀 Raid in 💬 Chat lists live channels you can raid (ones you follow, ones that raided
  you); it opens by itself when several viewers say good night.

### 🎁 Giveaways
A keyword in chat, or channel-point tickets over one stream or several weeks (each ticket for the groups you pick, with a
limit per viewer). Prizes draw from their own pools, weighted by tickets, on stream as a 🎰 reel or 🎡 wheel; someone who
already won can come up again as 🍀 LUCKY.
Or play a **🏆 Tournament**: the pool's viewers face off on stream, match by match, with odds by ticket count; one
tournament decides every winner of its prize.

### 🌦️ Weather
Snow falling over your background (more weathers are coming). Viewers redeem a reward like "Snow!" and it starts;
the same weather again adds time, a different one waits its turn. Snow piles up at the bottom and melts after it
stops, and a line you write goes to chat when a viewer's weather starts.

### 🎭 Mood requests (情境點歌)
A viewer writes how they feel; Claude (Anthropic's AI) picks a song from your list and writes a line for chat, in 中文
and English. Nothing goes out before you've read it. Uses your own Anthropic API key (about US$0.01–0.05 a pick).

### 🤖 Chat bot (instead of Nightbot)
Your own commands (`!歌單` → your song sheet's link) with variables and cooldowns, and timed messages that wait until
chat has moved on. They post as your account.

### 📱 Prompter
Leihu's lyrics as they play and the chat, on a tablet behind the mic shield.

### 🐯 Avatars (veadotube mini, VTube Studio)
veadotube: viewers redeem a reward, a card pops up, and you click the outfit to wear; it can go back to your default after a few minutes.
VTube Studio: press hotkeys, turn expressions on and off and switch models from the dashboard; a reward effect can press a hotkey and put it back after a while.

### ☕ Break and starting-soon cards
Countdown cards for your stream: add `?min=10` or `?at=20:00` to the address.

<img src="docs/images/cards.png" width="480" alt="On break and starting soon cards">

### 🎨 Themes and text sizes
Five themes (Neon, Daylight, High contrast, Ocean, Cream & coffee), picked apart for the dashboard and the overlays,
and adjustable text sizes that keep the layout. The dashboard works on a phone too, in English or 繁體中文.

<img src="docs/images/themes.png" alt="The song list in five themes">

---

## What you need

- A Windows PC with [Node.js LTS](https://nodejs.org)
- A Twitch account (with two-factor authentication on, to register a Twitch app)
- A Google account, **only for song requests** (your song list lives in Google Sheets); not needed for chat,
  alerts, giveaways and the rest
- OBS Studio or Streamlabs Desktop
- Optional: [Leihu Singsing](https://github.com/LeihuTW/Leihu-singsing), veadotube mini, VTube Studio

---

## Getting started

**New, with no song list yet?** Start with the [Starter Guide](docs/STARTER_GUIDE.md) — no coding needed.

**First install**: install [Node.js LTS](https://nodejs.org), double-click `start.bat` and follow the setup wizard in your browser.

**Every stream**: double-click `start.bat`. The dashboard is at `http://localhost:3000/dashboard`.

**Updating**: from 2026.12-4 on, click **⬇ Update now** when the dashboard says a new version is out; the steps to do show in the dashboard. From 2026.12-3 or older, update by hand one last time with [Updating to a new version](docs/STARTER_GUIDE.md#12-updating-to-a-new-version) — your settings aren't overwritten.

> How each tab works: [docs/README.md](docs/README.md). Installing and configuration: [SETUP.md](SETUP.md); setting up by hand without the wizard: [SETUP_MANUAL.md](SETUP_MANUAL.md).

---

## OBS Browser Sources

**🎨 Look & overlays** at the top of the dashboard lists each address and size, with **Copy**.

| Source | Address | Size |
|---|---|---|
| Song list | `http://localhost:3000/overlay/index.html` | 960×1470, scaled to 50% in your scene (480×735) |
| Clip player | `http://localhost:3000/clip-player/index.html` | 1920×1080 |
| Chat | `http://localhost:3000/overlay/chat.html?style=panel` (or `bubble`, `list`, `row` for one line) | e.g. 960×1080 (`row`: 3840×200), scaled to 50% |
| Alerts | `http://localhost:3000/overlay/animation.html?m=alerts&layout=vertical` (or `horizontal`, picture on the left) | 800×600 (`horizontal`: 1600×300), scaled to 50% |
| Reward effects | `http://localhost:3000/overlay/animation.html?m=effects` | 1920×1080, over the whole scene |
| Your own animations | 🔔 Alerts tab → ⚙ | 1920×1080, over the whole scene |
| On break card | `http://localhost:3000/overlay/break.html` | 960×260, scaled to 50% |
| Starting soon card | `http://localhost:3000/overlay/break.html?card=opening` | 960×260, scaled to 50% |
| 🎁 Giveaway | `http://localhost:3000/overlay/giveaway.html` | 1600×900, scaled to 50% |
| 🌦️ Weather (behind the avatar) | `http://localhost:3000/overlay/weather.html?layer=back` | your canvas size (1920×1080), not scaled, below the avatar |
| 🌦️ Weather (in front) | `http://localhost:3000/overlay/weather.html?layer=front` | your canvas size, not scaled, above the avatar |

Custom CSS for the song list:
```css
body { background-color: rgba(0, 0, 0, 0) !important; margin: 0px auto; overflow: hidden; }
```

---

## Chat commands (mods / broadcaster)

| Command | What it does |
|---|---|
| `!so <channel>` | Sends Twitch's Shoutout, plays a random clip of that channel, and adds it to the thank-you roll |
| `!tk` | Plays the thank-you roll of every `!so` this stream |
| `!endingtk` | The ending roll: raiders, subs, bits, new followers, redemptions, requests and the most active chatters |
| `!watch <url>` | Plays a Twitch clip, YouTube or video link |
| `!replay` | Plays the last clip again |
| `!stop` | Stops what's playing now |

**Roll backgrounds**: put pictures (jpg / png / gif / webp) in `clip-player/sponsor-bgs/`, as many as you like; one
is picked at random each time. 💬 Chat → ⚙ → 📺 Sponsor roll shows them as thumbnails; untick any you don't want. With none
to use, the background is dark.

---

## License

[MIT](LICENSE). Leihu Singsing is separate software with its own license.


## Integration branch

This branch merges upstream 2026.12-5 (`4e2fbd6`) and retains bidirectional Leihu selection, saved links, requester and queue state, secure dependencies, the legacy CLI setup wizard, and the active-mode Clip hold fix. Turning off Hold clips on the active mode immediately resumes held `!so` clips without reapplying scenes or sending chat. Only `leihu-song-request-sync` is updated. See [LEIHU_INTEGRATION.md](LEIHU_INTEGRATION.md).

2026-11-29: merged upstream 2026.11-4 and per-tab help. Bot commands/timers, reward roles and mood requests, the prompter, clip loudness and newest-clip selection coexist with all custom integrations and the independent-window fix. Help links target this integration branch.

2026-12-08: merged upstream 2026.12-1 with keyword/ticket giveaways, reel/wheel overlays, VTube Studio controls/outfits, LEIHU_GPU selection and ordered mood logs. All previous integrations, bidirectional selection, persistent links, requester/key preservation, independent-window and immediate Clip-unhold fixes, legacy CLI setup and repair ZIPs remain. Restart and refresh after updating; subscriber/VIP ticket giveaways require the additional Twitch permissions described above.

2026-12-14: merged upstream 2026.12-2 with tournament giveaways, per-prize BGM, fight sounds, isolated dry-run previews, raid suggestions and announcement fixes. All custom selection/linking, requester/key preservation, independent-window and Clip-unhold fixes, legacy CLI setup and repair ZIPs remain. Restart and refresh; reauthorize when prompted for followed-channel suggestions or moderator tickets.

## Integration 2026.12-5 (2027-01-02)

Merged upstream 4e2fbd6, retaining bidirectional Leihu selection and requester/KEY/redemption/queue persistence, original recording/notification effects, animations, Clip hold fix, standalone dashboard and CLI setup. Adds the upstream fixes for double clicks, refunds/retries, startup catch-up, giveaway fairness, safe history-sheet writes, quoted settings and atomic persistence. The updater stays pinned to this integration branch; the Mac branch updates independently.

After updating, refresh OBS song-list and animation Browser Sources. Move any personal edits to server/config.js into config.local.json; use OBS Custom CSS for song-list layout. Keep the history header total_requests and use a separate history spreadsheet. See the full 2026.12-5 action list. All 419 Node tests and controlled browser regression checks passed; native services and Windows installation still require device validation.

## Integration 2026.12-4 (2026-12-28)

Merged upstream `a07da6a` into **leihu-song-request-sync** only. Adds in-app updates, snow/weather overlays and rewards, same-ID reward editing, sponsor roll music/voice/timing settings, and chat font/reconnect fixes. Keeps bidirectional Leihu selection, saved links, requester/KEY/queue, original notification and recording effects, overlay URLs, Clip hold fix, independent dashboard window and deferred startup, and CLI setup tools. Works with the existing Leihu 2.4.6 installation.

**Update the song request app by hand this time:** [integration ZIP](https://github.com/samael-leung/twitch-song-request-system/archive/refs/heads/leihu-song-request-sync.zip), then follow [Updating by hand](docs/STARTER_GUIDE.md#updating-by-hand). Preserve .env, keys, settings, history and alert-media. Future dashboard updates use an immutable commit of this integration branch, verify the integration marker and modules, and back up program files; they never install the original upstream archive. Git checkouts and direct npm start use the manual guide.

Validation: all 354 Node tests passed. Chromium/Node/Flask checks cover real synthetic audio for old effects and new animations, two-way selection/requester retention, weather rendering, sponsor settings, reward editing, and integration update links. Existing UI IDs/functions remain. Windows PowerShell installation/rollback and native streaming/Twitch services still need device validation.

## Integration 2026.12-3 (2026-12-20)

Merged upstream animation state machines, Twitch-only setup, late sheet loading, tournament and overlay-language fixes. Original alerts, recorded reward sounds, together/queue playback, VTube Studio effects, their files and overlay URLs remain in the expandable original-alerts section. Fresh built-in animation templates start off to prevent duplicate playback or refunds; custom animations remain available. Setup now remembers the launcher's pending window request and opens it once Twitch setup completes, preserving its language/tab and actual listening port. All 323 tests and browser integration checks passed; actual Windows process launch still needs on-device confirmation. Leihu stays at integration 2.4.3.
