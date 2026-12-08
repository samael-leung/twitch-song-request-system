# 🎁 Giveaway

**English** · [繁體中文](giveaway_zh_TW.md) · [All pages](../README.md)

Giveaways with two ways to enter, prizes that each draw from their own pool, and a draw on stream as a 🎰 reel or a
🎡 wheel. Several giveaways can be open at once.

| | 💬 **Keyword giveaway** | 🎟️ **Ticket giveaway** |
|---|---|---|
| Runs | within one stream | one stream or many (e.g. two weeks) |
| To enter | type the keyword in chat (e.g. `!抽獎`), once each | redeem a ticket reward with channel points |
| Who may enter | the groups you tick for the keyword | the groups you tick for each ticket type |
| Limit | 1 per viewer | per viewer, per ticket type, over the whole event |
| Points | — | each ticket waits on Twitch: **done** when the giveaway is finished, **refunded** if it's canceled |

**Groups:** Followers · Tier 1 · Tier 2 · Tier 3 · VIP, in any mix. They're taken literally: a Tier 3 sub is in
"Tier 3" only, so a ticket for every sub ticks Tier 1, 2 and 3. A viewer's groups are checked once, when they enter.

## Set up once

1. **Sub and VIP tickets:** after updating, press **Authorize again →** in the notice at the top of the dashboard,
   so Twitch lets the app read subscribers and VIPs. Followers and keyword giveaways work without it.
2. **On stream:** add a **Browser** source `http://localhost:3000/overlay/giveaway.html`, Width `1600`, Height `900`,
   scaled to 50% where you like (it's transparent when there's nothing). Tick **Control audio via OBS** for its sound.
   **▶ Test 🎰 reel** / **▶ Test 🎡 wheel** / **▶ Test 🍀 LUCKY** in the 📺 box play a made-up draw on stream only.

## Making a giveaway

Press **＋ 💬 Keyword giveaway** or **＋ 🎟️ Ticket giveaway**, then:
- **Keyword:** the word, who may enter, and whether chat confirms entries (several names in one message).
- **Tickets (＋ Ticket):** each type's name (its reward's name on Twitch), points, groups and **Each viewer up to**.
  **Viewers type text** makes Twitch ask for text when they redeem it (e.g. a song and artist for a "learn a new song"
  giveaway); **Description on Twitch** is what the reward says (empty = the usual one). Both are set before ▶ Open.
- **Prizes (＋ Prize):** the name, **Drawn from** (which ticket types, or for a keyword giveaway which groups),
  **Winners**, the game (🎰 Reel or 🎡 Wheel) and its length (short / normal / long).
  Example: 「全體」 for everyone and 「T3／VIP」 for Tier 3 and VIPs; prize A from both, prize B from 「T3／VIP」 only.
- Optional: **Closes at** (it closes by itself then), **Winner answers in chat within** N s, and the **Chat line for
  a winner** (`{name}`, `{prize}` and `{text}`, the ticket's text, are filled in).

## Running it

1. **▶ Open.** For a ticket giveaway the app makes the ticket rewards on Twitch. They can be bought **only while you're
   live**: they're paused when the stream ends and turned on again when you go live, so a two-week event just stays
   open. The panel goes on stream with the running total.
2. **While it's open:** the entries list shows who entered with what, and the 💬 text of a ticket that asks for it
   (**↩** removes one and refunds a ticket: use it for wrong or unsuitable text).
   A ticket from someone outside its groups, over the limit, or after the close is refunded, and chat says why.
   Viewers can check their tickets with `!我的抽獎券` (the name can be changed at the top of the tab).
3. **⏹ Close entries** (or the closing time). The pools are fixed now.
4. **🎲 Draw** on a prize. For 🎰 / 🎡, its first draw puts **everyone who's in** on stream (by name, with their tickets;
   it scrolls when they don't fit), so viewers see they're in. Press **▶ Spin** when you're ready: the overlay plays its
   game and shows the winner; the 🎉 line goes to chat once it's shown. Later draws of that prize spin at once.
   - **Text:** a ticket with text is drawn as one ticket (each ticket of a viewer as likely), and its 💬 text goes with
     the winner: on the card, in the 🎉 line and in the draws list.
   - **🍀 LUCKY:** someone who already won a prize in this giveaway can be drawn again. They don't get it: the overlay
     shows the 🍀 card, nothing is posted, and the button turns into **🔁 Redraw** — press it when you're ready.
   - **⏭ Next** takes the card off the stream. **No answer → redraw** leaves a winner out of that prize (with the reply
     check, ✅ / ⌛ shows whether they answered in chat).
5. **🏆 Show the winners** puts the list on stream; **🙈 Hide** clears the overlay.
6. **✓ Finish:** every ticket is marked done and the giveaway goes to *Earlier giveaways*. **🗑 Delete its rewards on
   Twitch** removes the ticket rewards. **✕ Cancel** instead refunds every ticket.

Odds go by tickets: 5 tickets in a pool are 5 chances. The app picks the winner, and the game only shows it.

## ⚙ Settings

- **Viewers can check their tickets with** `!我的抽獎券`: on / off and the command.
- **📺 On stream:** the overlay's address, volume, and the sounds (spinning, winner, 🍀 LUCKY): built in, none, or a
  file from `alert-media`.

## Good to know

- Tickets aren't in 💬 Chat's *To announce* or *Waiting redemptions*, and their ✓ / ↩ are left to the giveaway. The
  ending roll still counts ticket buyers under redemptions.
- A ticket bought while the app was closed (say, it crashed during a stream) is checked when the app starts again.
- The 🤖 Bot can't use `!我的抽獎券` or an open giveaway's keyword.

## When something goes wrong

- **"The app can't check subs and VIPs yet":** press **Authorize again →** (above). Tickets that couldn't be checked
  wait on Twitch; **↻ Check again** once it's done.
- **Nobody can buy tickets:** you're not live (the tab says so), or the giveaway isn't open.
- **The wheel warns about the pool's size:** it shows up to 40 people; use the 🎰 reel for bigger pools.
- **Nothing on stream:** the giveaway source isn't in the current scene, or 🙈 Hide was pressed — use 📺 Show its panel.
