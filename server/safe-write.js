// server/safe-write.js
// A file written whole or not at all (O18): the text goes to <file>.tmp first, then takes the file's place, so a
// power cut or crash mid-write leaves the last complete copy (.env, queue-state.json, song-cache.json, bot.json).
const fs = require('fs');

function writeFileSafe(file, text) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, text, 'utf8');
  try { fs.renameSync(tmp, file); } catch (err) {
    // Windows: another program (antivirus, an editor) holds the file. Written in place, as before.
    fs.writeFileSync(file, text, 'utf8');
    try { fs.unlinkSync(tmp); } catch {}
  }
}

module.exports = { writeFileSafe };
