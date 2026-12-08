// server/setup-state.js
// What the setup wizard has done, from the .env values. Only Twitch (the app's Client ID and the login) is
// required: once it's there, setup counts as done and the app connects to Twitch, so chat, alerts, giveaways
// and the rest work. Song requests (點歌) are optional: the 點歌 reward and the Google song sheet.

// A value that's set (the .env.example placeholders say "your_…")
function set(v) {
  return !!(v && !String(v).includes('your_'));
}

// The Twitch app and the login: required
function twitchReady(env = process.env) {
  return set(env.TWITCH_CLIENT_ID) && set(env.TWITCH_BROADCASTER_ID) && set(env.TWITCH_USER_ACCESS_TOKEN);
}

// The song sheet (and which column holds the titles)
function sheetReady(env = process.env) {
  return set(env.GOOGLE_SHEET_ID) && set(env.SHEET_SONG_COLUMN);
}

// Song requests: the 點歌 reward and the song sheet
function songsReady(env = process.env) {
  return set(env.TWITCH_REWARD_ID) && sheetReady(env);
}

module.exports = { twitchReady, sheetReady, songsReady };
