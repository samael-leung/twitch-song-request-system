const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const U=require('../server/update');
const sha='a'.repeat(40),repo='samael-leung/twitch-song-request-system',branch='leihu-song-request-sync';
const pkg={name:'vtuber-song-queue',version:'2026.12-4',integration:{repository:repo,branch}};
const quiet={log(){},error(){}};
function fixture(t,options={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'integration-update-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const calls=[];let failure=false;
 const get=async(url)=>{calls.push(url);if(failure)return{ok:false,status:503};return{ok:true,json:async()=>url===U.DEFAULT_API?{sha}:options.pkg||pkg};};
 return{root,calls,fail:()=>{failure=true},up:U.createUpdater({root,version:'2026.12-3',log:quiet,fetch:get,...options})};
}
test('default update source pins our integration branch package and archive to one commit',async t=>{
 const f=fixture(t);const s=await f.up.check();assert.equal(s.error,'');
 assert.deepEqual(f.calls,[`https://api.github.com/repos/${repo}/commits/${branch}`,`https://raw.githubusercontent.com/${repo}/${sha}/package.json`]);
 assert.deepEqual(s.latest,{version:'2026.12-4',zip:`https://github.com/${repo}/archive/${sha}.zip`,url:`https://github.com/${repo}/tree/${branch}`});
 assert.equal(fs.existsSync(path.join(f.root,'update-request.json')),false,'checking must not install or alter user settings');
 f.fail();assert.equal((await f.up.check()).latest,null,'a failed recheck must revoke a previously offered update');
});
test('a package missing our integration marker or belonging to upstream is never offered',async t=>{
 for(const integration of [undefined,{repository:'sheng7337/twitch-song-request-system',branch:'master'},{repository:repo,branch:'master'}]){
  const f=fixture(t,{pkg:{...pkg,integration}});const s=await f.up.check();assert.equal(s.latest,null);assert.match(s.error,/not the Leihu integration/);
 }
});
test('branch lookup must return a commit SHA, not a URL or moving ref',async t=>{
 for(const value of ['master','https://example.test/package','a'.repeat(39),'z'.repeat(40)]){
  const f=fixture(t,{fetch:async()=>({ok:true,json:async()=>({sha:value})})});const s=await f.up.check();assert.equal(s.latest,null);assert.match(s.error,/invalid integration commit/);
 }
});
test('even an explicitly injected release feed cannot offer the original upstream archive',async t=>{
 const f=fixture(t,{api:'http://127.0.0.1/fake-feed',fetch:async()=>({ok:true,json:async()=>({tag_name:'v2026.12-4',zipball_url:'https://github.com/sheng7337/twitch-song-request-system/archive/refs/heads/master.zip'})})});
 const s=await f.up.check();assert.equal(s.latest,null);assert.match(s.error,/unexpected download/);
 assert.equal(U.trustedZip(`https://github.com/${repo}/archive/${sha}.zip`),true);
 assert.equal(U.trustedZip(`https://github.com/${repo}-other/archive/${sha}.zip`),false);
});
test('start-script install requests use the pinned fork and keep existing personal files intact',async t=>{
 const f=fixture(t,{launcher:'start_zh'});fs.writeFileSync(path.join(f.root,'.env'),'PRIVATE=do-not-change\n');
 fs.writeFileSync(path.join(f.root,'queue-state.json'),'personal queue');
 const platform=Object.getOwnPropertyDescriptor(process,'platform');Object.defineProperty(process,'platform',{value:'win32'});t.after(()=>Object.defineProperty(process,'platform',platform));
 await f.up.check();assert.deepEqual(f.up.requestInstall(),{ok:true,version:'2026.12-4'});
 const req=JSON.parse(fs.readFileSync(path.join(f.root,'update-request.json')));assert.equal(req.zip,`https://github.com/${repo}/archive/${sha}.zip`);
 assert.equal(fs.readFileSync(path.join(f.root,'.env'),'utf8'),'PRIVATE=do-not-change\n');assert.equal(fs.readFileSync(path.join(f.root,'queue-state.json'),'utf8'),'personal queue');
 fs.writeFileSync(path.join(f.root,'.git'),'gitdir: elsewhere');assert.equal(f.up.status().canInstall,false);
});
