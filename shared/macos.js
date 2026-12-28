// Platform wording and help only. Upstream engines, controls and stored preferences stay intact.
(async () => {
  const r = await fetch('/api/macos/runtime').then(r => r.json()).catch(() => null);
  if (!r || r.target !== 'darwin') return;
  document.documentElement.dataset.platform = 'macos';
  const note = document.createElement('p');
  note.id = 'macos-runtime-note';
  note.style.cssText = 'margin:8px 16px;font-size:13px;color:inherit;opacity:.85';
  const zh = !((globalThis.I18N?.getLang?.() || new URL(location.href).searchParams.get('lang') || document.documentElement.lang || '').startsWith('en'));
  note.textContent = zh
    ? `macOS 版 build ${r.build} · 支援 Apple Silicon 與 Intel。用 Start-Mac.command 啟動；練唱台請使用 Mac 版本。`
    : `macOS build ${r.build} · Apple Silicon and Intel. Start with Start-Mac.command; use the Mac version of Leihu.`;
  document.body.insertBefore(note, document.body.firstChild);
  if (location.pathname.startsWith('/setup')) {
    const rewrite = () => {
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const n = walk.currentNode;
        if (['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT'].includes(n.parentElement?.tagName)) continue;
        n.textContent = n.textContent.replace(/start_zh\.bat|start\.bat/g, 'Start-Mac.command')
          .replace(/start_zh\.ps1|start\.ps1/g, 'setup/start-mac.sh');
      }
    };
    rewrite();
    document.addEventListener('click', () => setTimeout(rewrite, 0));
  }
})().catch(console.error);
