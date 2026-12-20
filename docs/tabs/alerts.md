# 🔔 Alerts and 🎞️ animations

This integration retains the original alert and recorded-reward engines, together/queue playback, settings files and original overlay URLs. Open the original-alerts section on the dashboard to configure them. New animation templates start off; enable them and disable corresponding old effects when switching. Old overlay pages retain their original players. See [the retained alert/effect guide](alerts-legacy.md).


**English** · [繁體中文](alerts_zh_TW.md) · [All pages](../README.md)

An **animation** shows one picture at a time on stream (a PNG, GIF or video, with a sound and words if you like) and
changes to another when a viewer redeems a channel-point reward, a follow / sub / gift / cheer / raid comes in, or a
few seconds have passed. Each picture is a **state**; each way to another state is a **row**.

Two animations are built in:
- **🔔 Alerts**: follows, subs, gifts, cheers and raids on stream, instead of Streamlabs' Alert Box. One at a time,
  in the overlay theme and language; a gift of several subs is one alert.
- **🎟️ Reward effects**: a channel-point reward plays a sound, a picture / GIF / video, or both, instead of TriggerFyre.

You can make your own, e.g. a tiger that's idle, eats when someone redeems "Feed", is full 3 seconds later, and is idle
again when someone redeems "Pet":

```
★ Idle ──🎟️ Feed──▶ Eating ──⏱ 3 s──▶ Full ──🎟️ Pet──▶ Idle
```

## Set up once

1. Each animation has its own **Browser** source: press **⚙ Settings** in the tab for the addresses (with **Copy**).
   - **Over the whole scene** (reward effects; your own, if you pick it): Width `1920`, Height `1080`, on top of everything.
   - **Alert card** (alerts; your own, if you pick it): its own source, so you can size it and put it anywhere: `…&layout=vertical` (picture above) Width `800`, Height `600`, or `…&layout=horizontal`
     (picture on the left) `1600 × 300`. Scale it to 50% and place it (it renders at 2×).
   - It's transparent while there's nothing to show. The old addresses (`/overlay/alerts.html?layout=…`,
     `/overlay/reward-effects.html`) still work: sources set up before don't need changing.
2. **Sound:** in the source's properties tick **Control audio via OBS**, and in the mixer (⚙ → **Advanced Audio
   Properties**) set Audio Monitoring to **Monitor and Output** so you hear it too. Then its sound follows the
   source's volume and mute, so a mode that mutes the source (🎤 singing) shows it silently.
3. Your pictures, GIFs, videos and sounds: put the files in the `alert-media` folder and press **↻ Read the folder
   again** (in ⚙). Sound files don't need to match: each is evened out to the same loudness (−16 LUFS) as it plays.

## The tab

One line per animation: what it shows **now**, how many **wait**, and:
- **▶ On / ⏸ Pause / 🔇 Off**: paused, things wait; off, redemptions are refunded.
- **⏭ Skip**: the state showing ends now and moves on. **🗑 Clear the queue**: the waiting ones are refunded.
- **✎ Edit** opens it right under its line, **✕ Close** folds it (one at a time). The alerts line also lists the latest alerts, with **↻** to show one again.

For your own animations, the editor shows a **diagram** (boxes and arrows, the state showing now in green; click a box to open
it) and its **states**, one line each: click a line to open it. In a state:
- **Picture**: a file from `alert-media`, **🎟️ The reward's icon** (the icon of the reward that led here), or none.
- **Words**: none, who redeemed it (and what they wrote), or an alert line ("… followed!"; big: larger).
- **Where** and **Size** (over the whole scene only), **Sounds** (several = one at random each time), the volume.
- **🎥 VTube Studio hotkey** to press, and **back after** N seconds (an expression goes back to how it was, any other
  hotkey is pressed again; [🐯 Avatars](outfits.md#-vtube-studio)). A state can be just a hotkey: then nothing shows,
  and while VTube Studio isn't connected its redemption is refunded.
- **Moves on**: no (it stays), after N seconds, or when its sound / video ends, to another state.
- **Goes to another state when…**: its rows. A reward, or an event from an amount up (e.g. 🚀 Raid from 50 viewers).
  The first row that fits wins (**↑** checks one earlier).
- **▶ Test** shows it on stream now, as if someone had triggered it. Nothing goes to Twitch.

Above the diagram: the name, the **transition** (how states come and go: pop, fade, slide up, or none — an instant swap,
for frames of one picture), whether **a mode's ⏸ pauses it**, its volume, and its OBS address. Your own animations also
pick a **look**: over the whole scene, or an alert card. A card can turn off its **outline and background** (🔔 Alerts
too): then just the picture and words show.

🔔 Alerts and 🎟️ Reward effects keep their shape: no diagram, and no states to add or remove. Each state's look,
sounds and how long it shows can change, and whether it shows at all (and from what amount).

## Alerts

In 🔔 Alerts each kind of alert is a state, which shows for its seconds and then goes back to nothing.
- A kind's **minimum** is its "from" (e.g. cheers from 1 bit). Untick **Shows on: …** to skip that kind.
- The **big version** is its own state, used from a larger amount (e.g. raids from 50 viewers):
  larger, longer, its own picture and sound.
- A state without a picture shows the kind's built-in icon (a raid: the raider's picture).
- **🔊 Default sound** (in ⚙) is what every state set to *(default: …)* plays, so one pick changes them all. Without
  your own sound files, they play the built-in chime.

Moving from Streamlabs: run both for one stream with the Alert Box muted, then remove the Alert Box.

## Reward effects

1. In [🎟️ Rewards](rewards.md), tick **🎟️ Effect** on the reward: it gets a state here (its icon at 10%: the icon is
   112 × 112 and blurs when larger). Its **⚙** opens that state.
2. Set its picture, sounds, where, **Shows** (for N seconds, or as long as its sound / video) and **Words → who
   redeemed it**.

Moving from TriggerFyre: save your sounds and pictures into `alert-media`, set the rewards up here, then turn each one
off in TriggerFyre, or it plays twice.

## Points and waiting

- A redemption is **done** when the state it led to ends (at once if that state stays). One that doesn't play is
  **refunded**: no row for it from a state that stays, 🔇 Off, more than 20 waiting, or
  **🗑 Clear the queue**.
- A redemption that comes while a state is still playing (one that moves on by itself) **waits its turn**.
- **A reward no animation can use right now is paused on Twitch**, so viewers can't redeem it (and lose nothing); it's
  turned on again as soon as an animation can use it. A timed state counts where it settles, so rewards don't blink off
  and on. The animation's line and the reward's row say **⏸ paused on Twitch**. Only rewards the app made and only
  animations use; a reward you paused by hand on Twitch stays paused. A redemption that slips in just as it changes
  waits or is refunded as above.
- A reward used by several animations is done if any of them played it, refunded only if none did.
- A reward that's also a song request, random song, outfit or mood request is left to that: animations only play it.
  Only rewards the app manages can be marked done or refunded; others still play ([🎟️ Rewards](rewards.md)).
- **⏸ Pause**, a mode with **🎟️ Pause reward effects** (e.g. 🎤 singing) for the animations that follow modes, or no
  OBS source of that animation open: things wait, and play when it's over. Alerts that waited 2 minutes are dropped.
- After a restart every animation starts at its start state (★); waiting redemptions stay in Twitch's own queue.
- Your settings are in `animations.json`. The first time, alerts and reward effects were made from `alerts.json` and
  `reward-effects.json`, which are left as they were.

## When something goes wrong

- **No sound on stream:** **Control audio via OBS** isn't ticked, or a mode mutes the source.
- **Nothing plays:** its OBS source isn't open (the line says so), it's paused, or the row is off.
- **A redemption was refunded:** the state showing then has no row for that reward (and doesn't move on by itself). With
  rewards the app made, that only happens in the moment before Twitch pauses it.
- **A reward stays paused on Twitch:** no animation can use it from where it is (see its row), or you paused it by hand.