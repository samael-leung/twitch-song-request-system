# 🎁 Giveaway

**English** · [繁體中文](giveaway_zh_TW.md) · [All pages](../README.md)

Giveaways with two ways to enter, prizes that each draw from their own pool, and a draw on stream as a 🎰 reel, a
🎡 wheel or a 🏆 tournament. Several giveaways can be open at once.

| | 💬 **Keyword giveaway** | 🎟️ **Ticket giveaway** |
|---|---|---|
| Runs | within one stream | one stream or many (e.g. two weeks) |
| To enter | type the keyword in chat (e.g. `!抽獎`), once each | redeem a ticket reward with channel points |
| Who may enter | the groups you tick for the keyword | the groups you tick for each ticket type |
| Limit | 1 per viewer | per viewer, per ticket type, over the whole event |
| Points | — | each ticket waits on Twitch: **done** when the giveaway is finished, **refunded** if it's canceled |

**Groups:** Followers · Tier 1 · Tier 2 · Tier 3 · VIP · Mods, in any mix (mods can't be VIPs, so give them their own ticket or tick Mods on one). They're taken literally: a Tier 3 sub is in
"Tier 3" only, so a ticket for every sub ticks Tier 1, 2 and 3. A viewer's groups are checked once, when they enter.

## Set up once

1. **Sub, VIP and mod tickets:** after updating, press **Authorize again →** in the notice at the top of the dashboard,
   so Twitch lets the app read subscribers, VIPs and mods. Followers and keyword giveaways work without it.
2. **On stream:** add a **Browser** source `http://localhost:3000/overlay/giveaway.html`, Width `1600`, Height `900`,
   scaled to 50% where you like (it's transparent when there's nothing). Tick **Control audio via OBS** for its sound.
   **▶ Test 🎰 reel** / **▶ Test 🎡 wheel** / **▶ Test 🍀 LUCKY** / **▶ Test 🏆 tournament** in the 📺 box play a made-up
   draw on stream only.

## Making a giveaway

Press **＋ 💬 Keyword giveaway** or **＋ 🎟️ Ticket giveaway**, then:
- **Keyword:** the word, who may enter, and whether chat confirms entries (several names in one message).
- **Tickets (＋ Ticket):** each type's name (its reward's name on Twitch), points, groups and **Each viewer up to**.
  **Viewers type text** makes Twitch ask for text when they redeem it (e.g. a song and artist for a "learn a new song"
  giveaway); **Description on Twitch** is what the reward says (empty = the usual one). Both are set before ▶ Open.
- **Prizes (＋ Prize):** the name, **Drawn from** (which ticket types, or for a keyword giveaway which groups),
  **Winners**, the game (🎰 Reel, 🎡 Wheel or [🏆 Tournament](#-tournament)) and its length (short / normal / long; for a
  tournament, the length of each fight).
  Example: 「全體」 for everyone and 「T3／VIP」 for Tier 3 and VIPs; prize A from both, prize B from 「T3／VIP」 only.
- Optional: **Closes at** (it closes by itself then), **Winner answers in chat within** N s, and the **Chat line for
  a winner** (`{name}`, `{prize}` and `{text}`, the ticket's text, are filled in).

## Running it

1. **▶ Open.** For a ticket giveaway the app makes the ticket rewards on Twitch. They can be bought **only while you're
   live**: they're paused when the stream ends and turned on again when you go live, so a two-week event just stays
   open. The panel goes on stream, top to bottom: the name and **closing time**, the prizes, each ticket (who can
   buy it, how many per person), and the running total.
2. **While it's open:** the entries list shows who entered with what, and the 💬 text of a ticket that asks for it
   (newest first, or **Sort → By name**; tick the ones to remove, then **↩ Remove n**: their tickets are refunded; use it for wrong or unsuitable text).
   A ticket from someone outside its groups, over the limit, or after the close is refunded, and chat says why.
   Viewers can check their tickets with `!我的抽獎券` (the name can be changed at the top of the tab).
   A ticket's **limit** and **groups** can still change: a group can be added any time, and taken out only while nobody in
   it has bought that ticket (its box is greyed out once someone has).
3. **⏹ Close entries** (or the closing time). The pools are fixed now. A closed giveaway can't reopen, so the button takes three clicks ("Close entries?" → "Really?").
4. **🎲 Draw** on a prize. For 🎰 / 🎡, its first draw puts **everyone who's in** on stream (by name, with their tickets;
   it scrolls when they don't fit), so viewers see they're in. Press **▶ Spin** when you're ready: the overlay plays its
   game and shows the winner; the 🎉 line goes to chat once it's shown. Later draws of that prize spin at once.
   - **Text:** a ticket with text is drawn as one ticket (each ticket of a viewer as likely), and its 💬 text goes with
     the winner: on the card, in the 🎉 line and in the draws list. A 🏆 tournament winner gets all their texts.
   - **🍀 LUCKY:** someone who already won a prize in this giveaway can be drawn again. They don't get it: the overlay
     shows the 🍀 card, nothing is posted, and the button turns into **🔁 Redraw** — press it when you're ready.
   - **⏭ Next** takes the card off the stream. **No answer → redraw** leaves a winner out of that prize (with the reply
     check, ✅ / ⌛ shows whether they answered in chat).
5. **🏆 Show the winners** puts the list on stream; **🙈 Hide** clears the overlay.
6. **✓ Finish:** every ticket is marked done and the giveaway goes to *Earlier giveaways*. **🗑 Delete its rewards on
   Twitch** removes the ticket rewards. **✕ Cancel** instead refunds every ticket.

Odds go by tickets: 5 tickets in a pool are 5 chances. The app picks the winner, and the game only shows it.

### 🧪 Dry run

**🧪 Dry run** on a prize (once anyone has entered, also while it's still open) draws that prize with the entries as they
are now, in a **separate window** only. Viewers don't see it, nothing goes to chat, and the giveaway stays as it is: no
winners, entries or tournament are kept, and the stream overlay keeps showing what it shows.

- The window plays the prize's game as the stream would, with its buttons at the bottom: **▶ Spin** / **▶ Draw the next
  one** for 🎰 / 🎡, and Go for it! / Next round / Tie breaker for 🏆 (the swaps there are made up).
- Real winners of other prizes show up as 🍀, as they would in the real draw. **↻ Try again** starts over with the
  entries as they are then.
- **🔊 Sound** plays the sounds on this computer. Turn it off if OBS picks up your computer's sound.
- **⏹ End the dry run**, or close the window. Allow pop-up windows if the browser blocks it.

## 🏆 Tournament

Pick **🏆 Tournament** as a prize's game for a knockout on stream instead of single draws. One tournament decides every
winner of its prize.

- **How it's decided:** everyone in the pool gets a place on the map. Each fight is a chance by tickets: someone with
  4 tickets beats someone with 1 two times in three (5 vs 2: 61%, equal: 50%), so more tickets help but anyone can win.
  Each fighter's chance (勝率) is on their card before the fight; 「爆冷！」 shows when the one with fewer tickets wins.
  Over a whole tournament, the champion is about as likely as their share of the tickets. Places go by the round
  reached: everyone out in the same round shares a place (both semi-final losers are 3rd), and the top **Winners** win
  (🍀 earlier winners are skipped).
- **Tie breaker:** when the prizes run out inside a shared place (say 3 prizes and two players at 3rd), they fight again.
  The strip says **⚠ Tie breaker is needed**, and those players show as *tie breaker next* on stream.
  **▶ Tie breaker** puts them on a map of their own (the same chances by tickets), one round per press, only
  as many rounds as it takes to settle who gets the prizes. If a place is still shared across the prizes after that, it
  asks for another one.
- **Bigger pools:** the map holds up to 32. With more people (up to 128), Go for it! is on all of them, shown as a grid of
  pairs, and then the preliminary plays on stream on that grid, 8 fights at a time, until 32 are left for the map.
- **Ticket colours:** each avatar's outline shows how many tickets they have compared with the others, from grey (fewest)
  through green, blue and purple to orange-red (most). From the map on (before Go for it! too), a line under the title
  shows the order. The exact counts show in the 📜 Who's in roll and on the fight card.

Running it, after **⏹ Close entries**:
1. **🏆 Start the tournament** on the prize: first a **📜 Who's in** roll goes up the screen like end credits:
   everyone in the tournament with their tickets, most first, so each viewer can check they're in (about 10–20 s;
   more than 32 people use 2–4 columns). Then the map (with more than 32, the grid of pairs). ▶ Go for it! during the
   roll ends it.
2. **▶ Go for it!:** for the set time, contestants type `!換` or `!swap` in chat to jump to a random place: one swap per
   ticket, up to the cap (🔄 on the map shows what's left). A swap in the last 10 s adds 5 s, up to 30 s. Chat is told when
   it opens and at 10 s left. Whoever swaps flies across to their new place. **⏭ Skip to the fights** goes on without it.
3. **The preliminary** (more than 32 only): when Go for it! ends, the early rounds play on the grid, 8 fights at a time
   (about 3 s each batch), each row with its chance; then the 32 left go on to the map. **⏭ Skip the preliminary** goes
   straight on (its results stand).
4. **🎴 The players' intro:** a card for each player goes by: their tickets and, after a preliminary, who they beat.
   **⏭ Skip the intro** if you like.
5. **▶ Next round (k/n):** each fight plays on its own, zoomed in. Press it for each round, up to **▶ The final**.
6. At the end the winners go to chat, and the giveaway's results list them with their place. If a place is shared across
   the prizes, **▶ Tie breaker** first (see above); its winners go to chat when it's over. If one forfeits
   (**No answer → redraw**), **⏭ Next in line** gives the prize to the next place, after a tie breaker if that place is shared.

The strip under the prize shows where the tournament is, and its button does what comes next. If something else is on
stream, pressing it puts this tournament up first (**📺 Show it** does only that). **↺ Start over** (before the end)
takes it off stream; the places are drawn again at the next start.

**▶ Test 🏆 tournament** plays a made-up tournament on stream only, with the number of people next to it (2–128) and
made-up swaps; its strip shows under the test buttons.

**🎵 BGM:** paste a YouTube link on a 🏆 prize to play music under its whole tournament: from the map, through Go for it!
and the fights, to the results and the winner's card, over and over, until the giveaway overlay shows something else or
is hidden (it fades out). 🔊 sets its volume, and changes are heard at once. It plays in the 🧪 dry run too.
Some videos can't be played outside YouTube, and copyrighted music can get your stream or VOD muted.

## ⚙ Settings

**⚙ Settings** at the top right of the tab. Set once, for every giveaway:

- **💬 Chat:** **Viewers can check their tickets with** `!我的抽獎券`: on / off and the command.
- **🔊 Sounds on stream:** the volume, and the sounds (spinning, winner, 🍀 LUCKY): built in, none, or a file from
  `alert-media`. **▶** next to a sound plays it here (not on stream).
- **🏆 Tournament:**
  - **Go for it!** how many seconds (30–600) and **Swaps: one per ticket, at most** N (2 at first, so Go for it! doesn't drag on).
  - **Earlier winners of this giveaway:** *play too* (🍀, skipped if they place) or *stay out*.
  - **Fight sounds:** hit, crit, head-on clash, final blow, miss · knocked away, the samurai slash, and the finishers
    (cracks, shatter, star, dust, stomp). Each is built in, none, or a file from `alert-media`, with **▶** to listen;
    one set for every tournament. The countdown and the cheer use *Spinning* and *Winner* above.

## Good to know

- Tickets aren't in 💬 Chat's *To announce* or *Waiting redemptions*, and their ✓ / ↩ are left to the giveaway. The
  ending roll still counts ticket buyers under redemptions.
- A ticket bought while the app was closed (say, it crashed during a stream) is checked when the app starts again.
- The 🤖 Bot can't use `!我的抽獎券` or an open giveaway's keyword, nor `!換` / `!swap` while a giveaway with a 🏆 prize is on.

## When something goes wrong

- **"The app can't check subs, VIPs and mods yet":** press **Authorize again →** (above). Tickets that couldn't be checked
  wait on Twitch; **↻ Check again** once it's done.
- **"n ticket(s) not refunded or marked on Twitch yet":** Twitch had a hiccup. Press **↻ Try again**; the app also
  tries again when it restarts or reconnects to Twitch. Until they're all through, **🗑 Delete its rewards on Twitch**
  is blocked (once a reward is deleted, its waiting tickets can't be refunded any more), and so is deleting the
  giveaway itself (its record is what refunds them). Deleting the rewards, or a giveaway whose rewards are still on
  Twitch, first asks Twitch for tickets the app never saw (bought while it was closed) and refunds them; if Twitch
  can't be asked, nothing is deleted. Tickets from more than a day ago are refunded without a line in chat.
- **Nobody can buy tickets:** you're not live (the tab says so), or the giveaway isn't open.
- **The wheel warns about the pool's size:** it shows up to 40 people; use the 🎰 reel for bigger pools.
- **Nothing on stream:** the giveaway source isn't in the current scene, or 🙈 Hide was pressed — use 📺 Show its panel
  (for a tournament, **📺 Show it**).
- **A swap doesn't happen:** only someone on the map can swap, during Go for it!, with swaps left.
- **The giveaway can't be finished:** a 🏆 tournament is still on. Play it to the end, or **↺ Start over**.
