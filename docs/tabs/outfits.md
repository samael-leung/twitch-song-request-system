# 🐯 Avatars

**English** · [繁體中文](outfits_zh_TW.md) · [All pages](../README.md)

Two pages, picked at the top of the tab:

- **👕 veadotube**: viewers redeem a reward, you pick the outfit: your avatar's state in veadotube mini (2.1 or newer).
- **🎥 VTube Studio**: press your model's hotkeys, turn expressions on and off and load models from the dashboard,
  instead of the keyboard. Rewards can press a hotkey too, through their [🎟️ reward effect](alerts.md#reward-effects).

## 👕 veadotube

### Set up once

1. In veadotube mini → **program settings**, turn on the **WebSocket server**.
2. Open **🐯 Avatars › 👕 veadotube**: your veadotube windows show with a picture of each state. Click one to wear it.
3. Press **☆** on your usual outfit: it becomes the default, and its window the one redemptions change. With the
   same avatar in two windows, press ☆ in the right one, once after opening veadotube.
4. In [🎟️ Rewards](rewards.md), set the rewards that change the outfit to **👕 Outfit**.
5. Back here, under **Redemptions**, set **Back to the default outfit after** N minutes (0 = it stays until the
   next redemption).

### During a stream

When one is redeemed, a card with your outfits pops up on any tab: click the one to wear. Rewards the app manages
are then marked done, or **↩ Refund**; others stay in Twitch's own queue.

### When something goes wrong

- **No windows show:** veadotube's WebSocket server is off, or veadotube isn't running.
- **The wrong window changes:** press ☆ in the right window again (needed once after each veadotube start when the
  same avatar is open twice).

## 🎥 VTube Studio

### Set up once

1. In VTube Studio → **Settings**, turn on **Start API (allow plugins)**. The port is 8001 unless you changed it
   there (then set the same **Port** here).
2. Open **🐯 Avatars › 🎥 VTube Studio** and press **▶ Connect**. VTube Studio asks whether to allow this app: click
   **Allow**. From then on the app connects by itself whenever VTube Studio is running.

### Using it

- **Hotkeys**: the current model's hotkeys, as set up in VTube Studio. A click does what the keyboard shortcut does.
- **Expressions**: every expression of the model; a click turns it on or off (✓ = on). Ones turned on by a hotkey
  show here too.
- **Models**: click a model twice to load it (it changes what's on stream). VTube Studio allows one load every 2 s.
- **Redemptions**: which rewards press which hotkey. Set them on each reward's effect in
  [🔔 Alerts › Reward effects](alerts.md#reward-effects): **🎥 VTube Studio hotkey** and **back after** N seconds.

**Back after:** an expression goes back to how it was before (on or off); any other hotkey (an animation, an item…)
is pressed again. If the reward is redeemed again before then, the time starts over instead of pressing it twice.

### 👕 Outfits in VTube Studio

Each expression is a cloth or an accessory. A **cloth** is a hotkey you make in VTube Studio ("change to cloth A"),
which turns on and off whatever expressions that cloth needs.

1. In VTube Studio, make a hotkey for each cloth (and one to go back to your usual look).
2. In [🎟️ Rewards](rewards.md), set the rewards that change the cloth to **👕 Outfit (VTube Studio)**.
3. Under **Redemptions › 👕 Outfits**, tick the hotkeys that are clothes, and press **☆** on your usual one: it becomes
   the default.
4. For each reward, choose how its cloth is chosen:
   - **👕 Its own cloth**: the reward puts on the cloth you set for it, at once (e.g. "穿冬裝").
   - **🖱 I pick**: a card with the clothes pops up on any tab; your click puts it on.
   - **🎡 Wheel**: a wheel spins on the giveaway overlay ([🎁 Giveaway](giveaway.md): `/overlay/giveaway.html`) and the
     cloth it lands on goes on, with a card saying whose it is. The cloth on now and the ⭐ default aren't on the wheel.
5. Set **Back to the ⭐ default cloth after** N minutes (0 = it stays until the next one).

The redemption is marked done once its cloth is on. When it can't go on by itself (VTube Studio isn't connected, the
reward has no cloth set, a wheel is already spinning, or the giveaway overlay is showing a giveaway), it waits on the
pick card instead; **↩ Refund** works there too.

### When something goes wrong

- **"VTube Studio wasn't found":** VTube Studio isn't running, or **Start API** is off, or the port differs.
- **"You clicked Deny" / "no longer allows this app":** press **▶ Connect** and click **Allow** this time. To take
  access away, remove the app in VTube Studio's plugin list; **✕ Disconnect** here only stops connecting.
- **A reward's hotkey says "(not in this model)":** the model on now has no hotkey with that name. Each model has its
  own hotkeys: give the hotkey the same name in each model and the reward finds it in each one.
- **A cloth shows "(not in this model)":** it's ticked, but the model on now has no hotkey with that name. Untick it,
  or give the hotkey that name in this model.
