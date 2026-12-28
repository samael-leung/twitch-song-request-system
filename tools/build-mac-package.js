// Release a code-only source preview. Personal state and dependencies are not tracked in Git.
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
const root = path.resolve(__dirname, '..'), pkg = require('../package.json');
const out = path.join(root, 'macos-installer/out'); fs.mkdirSync(out, { recursive: true });
const file = path.join(out, `SongQueue-macOS-${pkg.version}-${pkg.macosDistribution.build}.zip`);
cp.execFileSync('git', ['archive', '--format=zip', '--prefix=SongQueue-macOS/', '--output', file, 'HEAD'], { cwd: root });
const data = fs.readFileSync(file);
const metadata = { version: pkg.version, build: pkg.macosDistribution.build, distribution: 'source-preview', apple_notarized: false,
  source: cp.execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  file: path.basename(file), size: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex') };
fs.writeFileSync(path.join(out, 'update.json'), JSON.stringify(metadata, null, 2) + '\n');
console.log('Unsigned source preview; Apple signing/notarization has not been performed.');
console.log(JSON.stringify(metadata));
