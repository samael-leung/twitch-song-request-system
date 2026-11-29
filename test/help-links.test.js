const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');

test('every dashboard tab opens its existing help page on the integration branch in either language', () => {
  const root = path.join(__dirname, '..');
  const source = fs.readFileSync(path.join(root, 'dashboard/index.html'), 'utf8');
  const start = source.indexOf('function openHelp()'), end = source.indexOf('let nodeStatus', start);
  const opened = []; let language = 'en';
  const context = vm.createContext({ currentTab: '', I18N: { getLang: () => language },
    window: { open: (url, target, rel) => opened.push({ url, target, rel }) } });
  vm.runInContext(source.slice(start, end), context);
  const tabs = [...source.matchAll(/id="tabbtn-([^"]+)"/g)].map(m => m[1]);
  assert.ok(tabs.includes('bot') && tabs.includes('rewards'));
  for (language of ['en', 'zh-TW']) for (const tab of tabs) {
    context.currentTab = tab; context.openHelp();
    const file = `docs/tabs/${tab}${language === 'en' ? '' : '_zh_TW'}.md`;
    assert.ok(fs.existsSync(path.join(root, file)), file);
    assert.deepEqual(opened.at(-1), { url: `https://github.com/samael-leung/twitch-song-request-system/blob/leihu-song-request-sync/${file}`,
      target: '_blank', rel: 'noopener' });
  }
});
