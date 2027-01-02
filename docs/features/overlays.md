# 🖼 Overlays and 🎨 Look

**English** · [繁體中文](overlays_zh_TW.md) · [All pages](../README.md)

Everything the app shows on stream is a **Browser Source** in OBS or Streamlabs. Each one's address and size are in
the dashboard: **🎨 Look & overlays** (top, beside EN / 中文), with **Copy**.

| Source | Address | Size | More |
|---|---|---|---|
| Song list | `/overlay/index.html` | 960 × 1470, scaled to 50% | below |
| Clip player | `/clip-player/index.html` | 1920 × 1080, full screen, on top | below |
| Chat on stream | `/overlay/chat.html?style=…` | e.g. 960 × 1080, scaled to 50% | below |
| Alerts | `/overlay/animation.html?m=alerts&layout=…` | 800 × 600 or 1600 × 300, scaled to 50% | [🔔 Alerts](../tabs/alerts.md) |
| Reward effects | `/overlay/animation.html?m=effects` | 1920 × 1080, full screen, on top | [🔔 Alerts](../tabs/alerts.md#reward-effects) |
| Your own animations | `/overlay/animation.html?m=…` (🔔 Alerts → ⚙) | 1920 × 1080, full screen, on top | [🔔 Alerts](../tabs/alerts.md#set-up-once) |
| 🎁 Giveaway | `/overlay/giveaway.html` | 1600 × 900, scaled to 50% | [🎁 Giveaway](../tabs/giveaway.md#set-up-once) |
| On break / Starting soon | `/overlay/break.html` (`?card=opening`) | 960 × 260, scaled to 50% | below |
| 🌦️ Weather | `/overlay/weather.html?layer=back` and `?layer=front` | 1920 × 1080 (vertical: 1080 × 1920), at 100% | below |
| Prompter (tablet, not OBS) | `/prompter` | | [🎤 Leihu Singsing](../tabs/leihu.md#-prompter-lyrics-and-chat-on-a-tablet) |

Every address starts with `http://localhost:3000`. All of them are transparent while there's nothing to show.

## Song list

1. Add a **Browser** source: `http://localhost:3000/overlay/index.html`, Width `960`, Height `1470`.
2. **Custom CSS**:
   ```css
   body { background-color: rgba(0, 0, 0, 0) !important; margin: 0px auto; overflow: hidden; }
   ```
3. Untick **Shutdown source when not visible**.
4. In your scene, resize it to `480 × 735` (50%): it renders at 2× for sharp text.
5. Optional: the list's height and scroll speed, added to the Custom CSS (now 240px and 16 px a second):
   `:root[data-surface="overlay"] { --list-height: 320px; --scroll-speed: 24; }`. A taller list needs a taller source: add 40 to the Height for every 10 px you add (320px → Height
   `1790`, then `480 × 895` in the scene). See-through and text size: 🎨 Look & overlays.

## Clip player

Add a **Browser** source: `http://localhost:3000/clip-player/index.html`, Width `1920`, Height `1080`, on top of
the scene, covering the whole screen. It shows content only for `!so`, `!watch`, `!tk` and `!endingtk`
([Clips and rolls](clips-and-rolls.md)).

## Chat on stream

Your Twitch chat on stream, instead of OneComme: the last messages, newest at the bottom, with badges, emotes and
cheers, channel-point redemptions and subs / gifts / raids / follows.

1. Add a **Browser** source with one of the styles (💬 Chat → ⚙ → **Chat on stream** lists them with **Copy**):
   - `…/overlay/chat.html?style=panel`: the song list's look
   - `…/overlay/chat.html?style=bubble`: speech bubbles
   - `…/overlay/chat.html?style=list`: plain lines with an outline, for over a game or video
   - `…/overlay/chat.html?style=row`: one strip, e.g. along the top: newest on the right (`3840 × 200`)
2. Any size, e.g. `960 × 1080`, the same Custom CSS as the song list, scaled to 50%.
3. 💬 Chat → ⚙ → **Chat on stream**: how many messages, text size, and whether it shows redemptions, subs / raids /
   follows, `!commands` and bots. Changes show at once.

Messages a mod deletes, and a timed-out or banned viewer's, leave the stream at once. Moving from OneComme: run both
for one stream, then remove the OneComme source; modes that showed or hid it mark it ⚠: pick the new chat with
**Pick a replacement…**.

## ☕ On break and starting-soon cards

A card in the song list's look, to show with a mode (☕). Add a **Browser** source, Width `960`, Height `260`, scaled to 50%:
- `http://localhost:3000/overlay/break.html`: **On break**; `?card=opening`: **Starting soon** (green).
- `?min=10` counts down 10 minutes, `?at=20:00` counts down to 20:00 (then "Back soon" / "Any moment"). Without either,
  the break card counts the time up and the opening card shows the time.
- The clock starts when the page loads: tick **Refresh browser when scene becomes active** (or **Shutdown source when not
  visible**) so it starts again on every break.
- Its text size is in 🎨 Look & overlays.

## 🌦️ Weather

Snow falling over your background, set in **🎨 Look & overlays → 🌦️ Weather** (more weathers are coming).

1. Add **two** Browser sources, each the size of your canvas (1920 × 1080; on a vertical display 1080 × 1920),
   **not** scaled down:
   - `http://localhost:3000/overlay/weather.html?layer=back` just above your background, **below** your avatar.
   - `http://localhost:3000/overlay/weather.html?layer=front` **above** your avatar: a few big, soft flakes for depth.
   On a display with both a horizontal and a vertical canvas (Streamlabs), add them to each.
2. In 🌦️ Weather choose **Weather** (❄️ Snow or None), **How much** (light, normal, heavy: a blizzard with gusts)
   and **Wind**. "A few pieces in front of the avatar too" turns the front layer on or off.
3. **Viewers:** give a reward the use **🌦️ Weather** in the [🎟️ Rewards](../tabs/rewards.md) tab and choose its
   weather, amount and seconds there. A redemption starts it at once and is marked done. The same weather again adds
   time; a different one waits its turn. Heavier snow over lighter snow goes first, and the lighter one's time left
   plays right after. Then your weather comes back. **⏹ Stop** in 🌦️ Weather ends it now and
   refunds the waiting ones.
4. **A line in chat** when a viewer's weather starts: write your own for each weather (`{user}` = who redeemed it),
   leave it empty for the default, or turn it off.

5. **⛄ Snow piles up at the bottom**: tick **In front of the avatar** and / or **Behind the avatar**. It grows while
   it snows (full in about 30 min when light, 15 normal, 5 heavy) and melts in about 8 min once it stops. In front,
   it covers the bottom of your avatar (and anything else down there, like a chat box); behind, it shows only where
   the avatar isn't. Each has its own **Highest point**, how tall it gets when full, so it fits your background: a %
   of the screen height (on a vertical canvas, the same height as on the horizontal one). Make the one behind taller
   than the one in front if you want it to show above it.
   The card shows how deep it is.

What's showing for a viewer and the pile's depth aren't kept when the app restarts (your own weather is).

## 🎨 Look & overlays

One place for what isn't a single tab's:
- **Themes**: **Neon** (the original), **Daylight**, **High contrast**, **Ocean**, **Cream & coffee**, chosen apart
  for the dashboard and for the overlays. One overlay in another theme: add `?theme=daylight` (`neon`, `daylight`,
  `contrast`, `ocean`, `coffee`) to its address.
- **Text sizes**: the dashboard's (85–140%, the same on every browser and phone that opens it), the song list's and
  the break card's. Overlays change at once and keep their size in OBS (bigger text, fewer songs in the same space).
  The chat's text size is under 💬 Chat → ⚙.
- **Overlays**: panel opacity, brightness and **Overlay language** (English or 繁體中文).
- **Chat language** (繁體中文 or English): the app's own lines in Twitch chat, e.g. 🎁 giveaway replies (tickets,
  `!我的抽獎券`, winners) and the 🤖 bot's `$(uptime)` / `$(followage)`. 繁體中文 until you change it.
- Each overlay's address and size, the version, and **📂 This run's logs**.

**EN / 中文** switches the dashboard, the links page and the setup wizard together; the overlays follow **Overlay language**.

## When something goes wrong

- **An overlay is blank:** the app isn't running, or the address is wrong (copy it from 🎨 Look & overlays).
- **Blurry text:** the source isn't at 2× (e.g. 960 × 1470) scaled down to 50%.
- **No sound from alerts or reward effects:** tick **Control audio via OBS** on the source, and check that the
  mode on doesn't mute it.
