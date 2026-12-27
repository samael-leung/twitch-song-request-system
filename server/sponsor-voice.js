// server/sponsor-voice.js
// Makes the sponsor roll's built-in voices on first run (each one that's missing):
//   ja      clip-player/sponsor-voice.{wav|mp3}  この番組は　ご覧のスポンサーの提供でお送りします。
//   zh, en, thanks, bye                clip-player/voices/<key>.mp3
// Japanese: VoiceVox (local, high-quality) → Google TTS (online fallback). The others: Google TTS.
// Only these fixed lines are sent; nothing about the user or the channel. 💬 Chat → ⚙ → 📺 Sponsor roll picks one
// per roll (sponsor-roll.js).

const axios = require('axios');
const fs    = require('fs');
const path  = require('path');

const DIR  = path.join(__dirname, '..', 'clip-player');
const WAV  = path.join(DIR, 'sponsor-voice.wav');
const MP3  = path.join(DIR, 'sponsor-voice.mp3');
const VOICE_DIR = path.join(DIR, 'voices');

const VOICES = {
  ja:     { lang: 'ja',    text: 'この番組は　ご覧のスポンサーの提供でお送りします。' },
  zh:     { lang: 'zh-TW', text: '本節目由以下贊助單位提供。' },
  en:     { lang: 'en',    text: 'This program is brought to you by the following sponsors.' },
  thanks: { lang: 'zh-TW', text: '感謝以下觀眾的支持！' },
  bye:    { lang: 'zh-TW', text: '感謝收看，我們下次見！' },
};
const TEXT = VOICES.ja.text;

// VoiceVox: speaker 8 = Shikoku Metan (normal), 3 = Zundamon (normal)
// Any ja voice works — change SPEAKER_ID if the user prefers another
const VOICEVOX_SPEAKER = 8;

const fileOf = (key) => path.join(VOICE_DIR, `${key}.mp3`);

// The voice's address for the clip player, or '' when it isn't made (yet)
function voiceUrl(key) {
  if (key === 'ja') {
    if (fs.existsSync(WAV)) return '/clip-player/sponsor-voice.wav';
    if (fs.existsSync(MP3)) return '/clip-player/sponsor-voice.mp3';
    return '';
  }
  return VOICES[key] && fs.existsSync(fileOf(key)) ? `/clip-player/voices/${key}.mp3` : '';
}

async function tryVoiceVox() {
  const base = 'http://localhost:50021';
  const { data: query } = await axios.post(
    `${base}/audio_query?text=${encodeURIComponent(TEXT)}&speaker=${VOICEVOX_SPEAKER}`,
    null, { timeout: 5000 }
  );
  query.speedScale = 0.9;
  const { data: wav } = await axios.post(
    `${base}/synthesis?speaker=${VOICEVOX_SPEAKER}`,
    query,
    { responseType: 'arraybuffer', timeout: 15000 }
  );
  fs.writeFileSync(WAV, Buffer.from(wav));
  console.log('[sponsor-voice] Generated via VoiceVox →', WAV);
}

async function tryGoogleTTS(key, out) {
  const { lang, text } = VOICES[key];
  const url = 'https://translate.google.com/translate_tts'
    + `?ie=UTF-8&tl=${lang}&client=tw-ob&ttsspeed=0.85`
    + `&q=${encodeURIComponent(text)}`;
  const { data } = await axios.get(url, {
    responseType: 'arraybuffer',
    headers: { 'User-Agent': 'Mozilla/5.0' },
    timeout: 10000,
  });
  if (!data || data.byteLength < 1000) throw new Error('empty answer');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(data));
  console.log(`[sponsor-voice] Generated "${key}" via Google TTS →`, out);
}

async function generateIfMissing() {
  if (!voiceUrl('ja')) {
    try {
      await tryVoiceVox();
    } catch (_) {
      // VoiceVox not running — try online fallback
      try {
        await tryGoogleTTS('ja', MP3);
      } catch (err) {
        console.warn('[sponsor-voice] Could not generate sponsor voice:', err.message);
        console.warn('[sponsor-voice] Drop your own sponsor-voice.wav into clip-player/ to fix this.');
      }
    }
  }
  for (const key of Object.keys(VOICES)) {
    if (key === 'ja' || voiceUrl(key)) continue;
    try {
      await tryGoogleTTS(key, fileOf(key));
    } catch (err) {
      console.warn(`[sponsor-voice] Could not make the "${key}" voice (tried again on the next start):`, err.message);
    }
  }
}

module.exports = { generateIfMissing, voiceUrl, VOICES };
