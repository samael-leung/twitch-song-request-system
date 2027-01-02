// .env lines the way dotenv reads them back (T02).
// dotenv ends an unquoted value at the first "#" and trims it, so a reward or tab name with "#" (or JSON holding
// one) came back cut short after a restart. Such values are written in quotes the value doesn't contain:
// single quotes first (taken literally), then backticks, then double quotes (dotenv turns \n in those into
// line breaks, so they come last).
const dotenv = require('dotenv');

function envLine(key, value) {
  const v = String(value);
  if (/[\r\n]/.test(v)) throw new Error(`Invalid value for ${key}: line breaks are not allowed`);
  if (!/[#'"`]/.test(v) && v === v.trim()) return `${key}=${v}`;
  const q = ["'", '`', '"'].find(c => !v.includes(c) && (c !== '"' || !/\\[nr]/.test(v)));
  if (!q) throw new Error(`Invalid value for ${key}: it can't hold ' and \` and " all at once`);
  return `${key}=${q}${v}${q}`;
}

// The .env text with `key` set to `value` (replacing its line, or added at the end)
function setLine(content, key, value) {
  const line = envLine(key, value);
  const re = new RegExp(`^${key}=.*$`, 'm');
  if (re.test(content)) return content.replace(re, () => line);   // a "$" in the value is not a back-reference
  return content + (content === '' || content.endsWith('\n') ? '' : '\n') + line + '\n';
}

const parse = content => dotenv.parse(content.charCodeAt(0) === 0xFEFF ? content.slice(1) : content);

module.exports = { envLine, setLine, parse };
