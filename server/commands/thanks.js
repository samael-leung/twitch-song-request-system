// server/commands/thanks.js
// !tk — plays the Japanese-TV-style sponsor roll for all !so'd broadcasters
// since the last time !tk was used. Mods and broadcaster only.

const mediaQueue = require('../media-queue');
const sponsorRoll = require('../sponsor-roll');
const { getAndClear, restore } = require('../shoutout-history');

// A random background of the ones turned on in 💬 Chat → ⚙ → 📺 Sponsor roll ('' = dark)
const pickBgUrl = () => sponsorRoll.pickBg();

module.exports = function register(registerCommand) {
  registerCommand({
    prefix: '!tk',
    modsOnly: true,
    async handler() {
      const broadcasters = getAndClear();
      if (!broadcasters.length) {
        if (mediaQueue.waiting().some(w => w.from === '!tk')) console.log('[thanks] !tk fired, but a sponsor roll is already waiting for the mode to change (see the dashboard\'s top bar)');
        else console.log('[thanks] !tk fired but shoutout list is empty — no-op');
        return;
      }

      const bgUrl = pickBgUrl();
      console.log(`[thanks] Queuing sponsor roll for ${broadcasters.length} broadcaster(s)`);

      mediaQueue.enqueue({
        type: 'media',
        kind: 'sponsor-card',
        title: '提供 Sponsor Roll',
        bgUrl,
        roll: sponsorRoll.playback('tk'),   // music, voice, timing
        broadcasters,
      }, { onDrop: () => restore(broadcasters) });   // not played: a later !tk thanks them
    },
  });
};

// !endingtk uses the same backgrounds
module.exports.pickBgUrl = pickBgUrl;
