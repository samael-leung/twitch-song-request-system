const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'legacy-animations-'));
Object.assign(process.env,{ANIMATIONS_FILE:path.join(dir,'animations.json'),ALERTS_FILE:path.join(dir,'alerts.json'),REWARD_EFFECTS_FILE:path.join(dir,'effects.json'),ALERT_MEDIA_DIR:path.join(dir,'media')});
fs.mkdirSync(process.env.ALERT_MEDIA_DIR);fs.writeFileSync(path.join(process.env.ALERT_MEDIA_DIR,'voice.wav'),'fixture');
const anim=require('../server/animations'),alerts=require('../server/alerts'),fx=require('../server/reward-effects');
test.after(()=>{anim._reset();fx._reset();fs.rmSync(dir,{recursive:true,force:true})});
test('initial integration keeps existing notifications and together/queue effects while new templates start off without modifying the old files',()=>{
 const oldAlerts=JSON.stringify({defaultSound:'voice.wav',kinds:{follow:{on:true,seconds:7,sound:'voice.wav',volume:40}}});
 const oldEffects=JSON.stringify({state:'on',together:'together',volume:65,effects:[{rewardId:'voice',title:'Play recording',on:true,sounds:['voice.wav'],seconds:0,volume:80}]});
 fs.writeFileSync(process.env.ALERTS_FILE,oldAlerts);fs.writeFileSync(process.env.REWARD_EFFECTS_FILE,oldEffects);anim._reset();alerts._reset();fx._reset();
 const sent=[];anim.init({preserveLegacy:true,send:m=>sent.push(m),toDashboards:()=>{}});
 alerts.init(()=>{});fx.init({toOverlays:()=>{},toDashboards:()=>{}});
 assert.equal(fx.status().together,'together');assert.deepEqual(fx.status().effects[0].sounds,['voice.wav']);assert.equal(alerts.status().defaultSound,'voice.wav');
 assert.ok(anim.status().machines.filter(x=>x.builtIn).every(x=>x.state==='off'));
 anim.fromRecord({kind:'follow',user:{id:'u',name:'Viewer'}});assert.equal(sent.filter(x=>x.type==='anim-state').length,0);
 const settled=[];anim.init({settle:(...args)=>settled.push(args)});
 assert.equal(anim.fromRecord({kind:'redeem',id:'r',rewardId:'voice',user:{name:'Viewer'}},{legacyReward:true}),0);
 assert.equal(settled.length,0,'disabled imported templates must not refund an original recording redemption');
 assert.equal(fs.readFileSync(process.env.ALERTS_FILE,'utf8'),oldAlerts);assert.equal(fs.readFileSync(process.env.REWARD_EFFECTS_FILE,'utf8'),oldEffects);
});
test('custom animations remain available alongside the original sound-playback engine and survive restart',()=>{
 const sent=[];anim.init({preserveLegacy:true,send:m=>sent.push(m),toDashboards:()=>{}});
 const machine=anim.saveMachine({name:'New animation',start:'idle',states:[{id:'idle',sounds:['voice.wav'],rows:[]}]});
 assert.ok(anim.test(machine.id,'idle'));assert.ok(sent.some(x=>x.type==='anim-state'&&x.machine===machine.id));
 anim._reset();anim.init({preserveLegacy:true,send:()=>{},toDashboards:()=>{}});
 assert.ok(anim.status().machines.some(m=>m.id===machine.id&&m.state==='on'));
});
test('automatic animation pausing excludes rewards that retain an original playback effect',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../server/index.js'),'utf8');let options;
 const start=source.indexOf('animations.init({ preserveLegacy:');const end=source.indexOf('// 🎁 Giveaways:',start);
 vm.runInNewContext(source.slice(start,end),{animations:{init:o=>options=o},sendAnimation(){},sendChat(){},Map,
  redemptions:{manageableRewards:async()=>new Map([['voice',{}],['new',{}]]),setRewardPaused(){}},rewardEffects:{hasEffect:id=>id==='voice'}});
 assert.deepEqual([...(await options.appRewards()).keys()],['new']);
});
test('rewards API retains the original effect flag while distinguishing the animation checkbox',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../server/index.js'),'utf8');let handler,result;
 const start=source.indexOf("app.get('/api/rewards',");const end=source.indexOf("app.post('/api/rewards/use'",start);
 vm.runInNewContext(source.slice(start,end),{app:{get:(p,fn)=>handler=fn},Map,rewardIconUrls:new Map(),errorBody:e=>({error:e.message}),
  redemptions:{listRewards:async()=>({rewards:[{id:'voice'},{id:'animation'}]})},
  rewardEffects:{hasEffect:id=>id==='voice'},animations:{hasEffect:id=>id==='animation',machinesFor:()=>[]}});
 await handler({}, {json:value=>result=value,status(){return this}});
 assert.equal(result.rewards[0].effect,true);assert.equal(result.rewards[0].legacyEffect,true);assert.equal(result.rewards[0].animationEffect,false);
 assert.equal(result.rewards[1].effect,true);assert.equal(result.rewards[1].animationEffect,true);
});
test('restarting in a saved mode restores and clears pause for both playback engines',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../server/modes.js'),'utf8');
 const data={active:'sing',modes:[{id:'sing',pauseEffects:true,holdClips:false}]};const original=[],animation=[];
 const context={data,load(){},broadcast:null,mediaQueue:{setHold(){}},console,
  rewardEffects:{setModePause:on=>original.push(on)},animations:{setModePause:on=>animation.push(on)},singCheck:{setModes(){}}};
 vm.runInNewContext(source.slice(source.indexOf('function init(send)'),source.indexOf('const byId')),context);
 context.init(()=>{});data.active=null;context.init(()=>{});
 assert.deepEqual(original,[true,false]);assert.deepEqual(animation,[true,false]);
});
