// node scripts/test_balance_fixes.cjs
// Execute the actual game script; reuse the existing browser fixture.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
let source=fs.readFileSync(path.join(__dirname,'test_web_platform_fixes.js'),'utf8');
source=source.slice(0,source.lastIndexOf('\n(async () => {'));
source=source.replace("style: { setProperty() {} }, textContent: '', innerHTML: '',",`style: { setProperty() {} }, textContent: '', _html: '', _buttons: [],
get innerHTML(){return this._html;},set innerHTML(v){this._html=v;this._buttons=[...v.matchAll(/data-i="(\\d+)"/g)].map(m=>({dataset:{i:m[1]}}));},`);
source=source.replace('querySelectorAll: () => [], appendChild() {},',"querySelectorAll(selector){return selector==='button'?this._buttons:[];},appendChild() {},");
const environment=new Function('require','__dirname',source+'\nreturn environment;')(require,__dirname);
async function fresh(){const e=environment();await e.loadAll();e.run('startGame();drawGame=()=>{};drawLobby=()=>{};');return e;}
async function testFrameTransitions(){
 for(const fps of [20,30,60,120]){
  let e=await fresh();e.run(`G.coinsCollected=100;G.crystalsCollected=10;G.kills=20;G.p.hp=0;loop(last+1000/${fps});if(${fps}>60)loop(last+1000/${fps});`);
  assert.equal(e.run('save.gold'),100);assert.equal(e.run('save.gems'),25);assert.equal(e.run('save.totalKills'),20);
  e.run('die(false)');assert.equal(e.run('save.gold'),100);
  e=await fresh();e.run(`G.pet=null;G.xp=1000;loop(last+1000/${fps});if(${fps}>60)loop(last+1000/${fps});`);assert.equal(e.run('G.lvl'),2);
  for(let i=0;i<3;i++){
   e.run("document.getElementById('levelup-cards-box').querySelectorAll('button')[0].onclick();");
   e.run(`loop(last+1000/${fps});if(${fps}>60)loop(last+1000/${fps})`);
  }
  assert.equal(e.run('Object.values(G.p.got).reduce((a,b)=>a+b,0)'),3);
 }
}
async function testRevive(){
 const e=await fresh();e.run('G.coinsCollected=100;G.crystalsCollected=10;G.kills=20;die(false);Platform.rewarded=cb=>cb(true);');
 e.run("document.getElementById('btn-go-revive').onclick();G.crystalsCollected+=2;G.kills+=3;die(false);");
 assert.equal(e.run('save.gems'),27);assert.equal(e.run('save.totalKills'),23);assert.equal(e.run('save.totalGoldEarned'),100);
}
async function testDamageAndStats(){
 const e=await fresh();
 e.run("G.p.dmg=100;G.p.got={};FIREARM_ABILITIES.find(a=>a.id==='tac_sprint').apply(G.p);FIREARM_ABILITIES.find(a=>a.id==='fmj_ammo').apply(G.p);");
 assert.ok(Math.abs(e.run('G.p.dmg')-110)<1e-9,'Speed must not dilute damage bonuses');
 e.run("FIREARM_ABILITIES.find(a=>a.id==='stopping_power').apply(G.p);");
 assert.ok(Math.abs(e.run('G.p.dmg')-119)<1e-9,'Damage card bonuses must add within their own budget');
 e.run('G.p.shield=0;G.p.armor=.5;G.p.hp=100;G.p.inv=0;damagePlayer(40);');assert.equal(e.run('G.p.hp'),80);
 e.run("G.p.armor=.65;FIREARM_ABILITIES.find(a=>a.id==='kevlar_vest').apply(G.p);G.p.critChance=.9;FIREARM_ABILITIES.find(a=>a.id==='laser_pointer').apply(G.p)");
 assert.equal(e.run('G.p.armor'),.65);assert.equal(e.run('G.p.critChance'),.9);
 e.run("save.inv.push('w_vector');save.equip.weapon='w_vector';startGame()");
 assert.equal(e.run('calcStats().dmg'),e.run('G.p.dmg'));assert.equal(e.run('calcStats().rate'),e.run('1/G.p.cool'));
}
async function testEconomyAndRarity(){
 const e=await fresh();e.run('G.p.goldBonus=.25;');assert.equal(e.run('Array.from({length:100},()=>collectCoinValue(1)).reduce((a,b)=>a+b,0)'),125);
 e.run("save.inv=Object.keys(ITEMS).filter(id=>id!=='w_phantom'&&id!=='pet_treant');");
 assert.equal(e.run('ITEMS[rollWeaponId(1)].r'),1);assert.equal(e.run('ITEMS[rollGearId(1)].r'),1);
}
async function testSecondaryAndWaves(){
 const e=await fresh();assert.equal(e.run("G.weaponDef={fireRate:'1.5',projectiles:1};secondaryDamage({dmg:20})"),20);
 assert.equal(e.run("G.weaponDef={fireRate:'6',projectiles:1};secondaryDamage({dmg:5})"),20);
 const hp=e.run('G.enemies=[];G.waveSpawnedCount=0;spawn(CONFIG.enemies.zombie,0,100);G.enemies[0].hp');
 assert.equal(e.run('G.enemies=[];G.waveSpawnedCount=0;G.t=1200;spawn(CONFIG.enemies.zombie,0,100);G.enemies[0].hp'),hp);
}
async function testGroundDamageAndHealing(){
 const values=[];
 for(const count of [1,30]){
  const e=await fresh();values.push(e.run(`(()=>{G.pet=null;G.p.cd=1e9;G.spawn=1e9;G.waveSpawnedCount=12;G.nextAirdropT=1e9;const t={x:0,y:-100,hp:1e6,maxHp:1e6,isDummy:true,c:{...CONFIG.enemies.zombie,speed:0},frame:0,animT:0};G.enemies=[t];G.firePatches=Array.from({length:${count}},()=>({x:0,y:-100,rad:50,l:4,dmg:10,tick:0}));for(let i=0;i<60;i++)update(1/60);return 1e6-t.hp;})()`));
 }
 assert.equal(values[0],values[1]);
 const e=await fresh();e.run('G.p.hp=1;G.p.maxHp=1000;G.p.petHealBudget=12;');
 assert.equal(e.run('Array.from({length:30},()=>healFromPet(G.p,100)).reduce((a,b)=>a+b,0)'),12);
}
async function testEvolutionSlots(){
 const e=await fresh();e.run("save.inv=Object.keys(ITEMS);save.equip.weapon='m_astral';startGame();G.p.got={mana_shield:5,mana_shield_evo:1,arcane_power:1,quick_cast:1,arcane_focus:1};G.p.evolved={mana_shield:true,mana_shield_evo:true};");
 // Deterministic RNG selects a new weapon skill if it is still in the legal pool.
 const html=e.run("(()=>{let result='';for(let i=0;i<100;i++){triggerLevelUp();result+=document.getElementById('levelup-cards-box').innerHTML;}return result;})()");
 assert.ok(html.includes('arcane_multicast.webp')||html.includes('meteor_rain.webp'));
}
async function testCadenceAndRefund(){
 const damage=[];
 for(const fps of [20,30,60,120]){
  const e=await fresh();damage.push(e.run(`(()=>{save.inv.push('w_vector');save.equip={weapon:'w_vector'};startGame();G.spawn=1e9;G.waveSpawnedCount=12;G.nextAirdropT=1e9;G.enemies=[{x:0,y:-100,hp:1e6,maxHp:1e6,isDummy:true,c:{...CONFIG.enemies.zombie,speed:0},frame:0,animT:0}];const target=G.enemies[0],start=last;for(let i=1;i<=10*${fps};i++)loop(start+i*1000/${fps});return 1e6-target.hp;})()`));
 }
 assert.ok(damage.every(x=>x===damage[0]),JSON.stringify(damage));
 const e=await fresh();e.run("save.itemUpgrades.w_pistol={dmg:2,rate:1};save.gems=0;refundItemUpgrades('w_pistol');");
 assert.equal(e.run('save.gems'),52);e.run("refundItemUpgrades('w_pistol')");assert.equal(e.run('save.gems'),52);
}
async function testAdaptiveDifficultyAndFixes(){
 const e=await fresh();
 e.run("save.inv=Object.keys(ITEMS);save.itemUpgrades={};");
 const full1="{weapon:'w_pistol',shield:'sh_buckler',pet:'pet_slime',art1:'art_scope',art2:'art_bandage',art3:'art_boots'}";
 const full2="{weapon:'w_vector',shield:'sh_riot',pet:'pet_spider',art1:'art_gloves',art2:'art_plate',art3:'art_battery'}";
 const full3="{weapon:'w_marauder',shield:'sh_plasma',pet:'pet_rat',art1:'art_crystal',art2:'art_stim',art3:'art_generator'}";
 const full4="{weapon:'w_nova',shield:'sh_titan',pet:'pet_ghoul',art1:'art_overdrive',art2:'art_skull',art3:'art_nanites'}";
 const full5="{weapon:'w_phantom',shield:'sh_aegis',pet:'pet_treant',art1:'art_crown',art2:'art_singularity',art3:'art_phoenix'}";
 assert.equal(e.run(`getGearDifficultyMods(${full1}).hpMult`),1.0);
 assert.ok(Math.abs(e.run(`getGearDifficultyMods(${full2}).hpMult`)-1.10)<1e-9);
 assert.ok(Math.abs(e.run(`getGearDifficultyMods(${full3}).hpMult`)-1.25)<1e-9);
 assert.ok(Math.abs(e.run(`getGearDifficultyMods(${full4}).hpMult`)-1.40)<1e-9);
 assert.ok(Math.abs(e.run(`getGearDifficultyMods(${full5}).hpMult`)-1.70)<1e-9);
 assert.equal(e.run(`getGearDifficultyMods(${full3}).dmgMult`),1);
 assert.equal(e.run(`getGearDifficultyMods(${full5}).dmgMult`),1);
 assert.ok(e.run("WEAPON_ABILITY_RULES.w_phantom.has('leadstorm')"),'w_phantom must allow leadstorm for 2nd offensive evo');
 e.run(`save.equip=${full1};startGame();G.enemies=[];G.waveSpawnedCount=0;spawn(CONFIG.enemies.zombie,0,100);`);
 const mob1=e.run('G.enemies[0].hp');
 e.run('G.enemies=[];spawnGravediggerBoss(false);');
 const boss1=e.run('G.enemies.find(x=>x.isBoss).maxHp');
 e.run('G.p.shield=0;G.p.armor=0;G.p.hp=500;G.p.maxHp=500;G.p.inv=0;damagePlayer(40);');
 const dmg1=e.run('500-G.p.hp');
 e.run(`save.equip=${full3};startGame();G.enemies=[];G.waveSpawnedCount=0;spawn(CONFIG.enemies.zombie,0,100);`);
 assert.equal(e.run('G.enemies[0].hp'),mob1*1.25);
 e.run('G.enemies=[];spawnGravediggerBoss(false);');
 assert.equal(e.run('G.enemies.find(x=>x.isBoss).maxHp'),Math.round(boss1*1.25));
 e.run('G.p.shield=0;G.p.armor=0;G.p.hp=500;G.p.maxHp=500;G.p.inv=0;damagePlayer(40);');
 assert.equal(e.run('500-G.p.hp'),dmg1,'BAL-010: adaptive gear scaling must scale HP only, not incoming damage');
 e.run(`save.equip=${full5};startGame();G.enemies=[];G.waveSpawnedCount=0;spawn(CONFIG.enemies.zombie,0,100);`);
 assert.ok(Math.abs(e.run('G.enemies[0].hp')-mob1*1.70)<1e-6);
 const laserDmg=e.run("(()=>{save.equip={weapon:'w_laser',shield:'sh_buckler'};startGame();G.pet=null;G.spawn=1e9;G.waveSpawnedCount=9999;G.p.critChance=0;G.p.cd=0;const en={x:0,y:-120,hp:1e6,maxHp:1e6,isDummy:true,c:{...CONFIG.enemies.zombie,speed:0,r:16},frame:0,animT:0,dead:false};G.enemies=[en];for(let i=0;i<6;i++)update(1/60);return Math.round((1e6-en.hp)*10)/10;})()");
 assert.ok(laserDmg>14,`Expected both w_laser beams to hit (>14 dmg), got ${laserDmg}`);
 e.run("save.itemUpgrades={w_phantom:{dmg:10,rate:10,range:10}};");
 assert.equal(e.run("getItemUpgradeDefs('w_phantom')[0].curVal"),'+'+e.run("getWeaponEffectiveStats('w_phantom').dmgBonusPct.toFixed(1)")+'%');
 assert.equal(e.run("getItemUpgradeDefs('w_phantom')[1].curVal"),'+'+e.run("getWeaponEffectiveStats('w_phantom').rateBonusPct.toFixed(1)")+'%');
 const novaHit=e.run(`(()=>{save.itemUpgrades={};save.equip=${full1};startGame();G.pet=null;G.spawn=1e9;G.waveSpawnedCount=9999;G.enemies=[];G.p.x=120;G.p.y=0;G.p.inv=0;G.p.shield=0;G.p.armor=0;G.p.hp=500;G.p.maxHp=500;G.bossShockwaves=[{x:0,y:0,vx:0,vy:0,rad:115,l:0.5,maxL:1.0,dmg:26,type:'chitin_toxic_nova',col:'#22c55e'}];update(1/60);return 500-G.p.hp;})()`);
 assert.ok(novaHit>0,'chitin_toxic_nova must damage player on ring perimeter');
 const shCd=e.run(`(()=>{startGame();G.pet=null;G.spawn=1e9;G.waveSpawnedCount=9999;G.enemies=[];G.p.shield=20;G.p.maxShield=100;G.p.shieldCooldown=0;G.p.poisonT=2;G.p.poisonDps=4;G.p.poisonTick=0.01;update(1/60);return G.p.shieldCooldown;})()`);
 assert.equal(shCd,0);
 // Reactive armor killing boss mid-bossShockwaves loop must not crash when G.bossShockwaves is filtered
 const swSurv=e.run(`(()=>{save.itemUpgrades={};save.equip=${full4};startGame();G.pet=null;G.spawn=1e9;G.waveSpawnedCount=9999;G.enemies=[];spawnGravediggerBoss(false);const b=G.enemies.find(x=>x.isBoss);b.spawnState='active';b.invulnerable=false;b.hp=1;b.x=G.p.x+20;b.y=G.p.y;G.p.inv=0;G.p.hp=500;G.p.maxHp=500;G.p.reactiveArmor=2;G.p.reactiveCd=0;G.bossShockwaves=Array.from({length:5},(_,k)=>({x:G.p.x,y:G.p.y,vx:0,vy:0,l:2,maxL:2,dmg:10,type:'web',hitR:30}));update(1/60);return b.dead;})()`);
 assert.equal(swSurv,true);
}
async function testPlaytestAuditFixes(){
 const e=environment();await e.loadAll();
 // TECH-001: AudioContext must NOT be created prior to user gesture
 e.run("Sfx.setVolume(0.5);Sfx.play('click');");
 assert.equal(e.run('Sfx.ctx'),null,'TECH-001: Sfx.ctx must remain null before first user gesture');
 e.run('Sfx.init(true);');
 assert.equal(e.run('Sfx._gestureUnlocked'),true,'TECH-001: Sfx.init(true) must unlock audio');

 // GAME-003: Revive button label reflects Platform.hasAdSdk()
 assert.equal(e.run('Platform.hasAdSdk()'),false);
 assert.ok(!/\(AD\)|\(РЕКЛАМА\)/i.test(e.run('getReviveBtnLabel()')),'Web build without Ad SDK must omit (AD) label');
 e.run("Platform.type='yandex';");
 assert.equal(e.run('Platform.hasAdSdk()'),true);
 assert.ok(/\(AD\)|\(РЕКЛАМА\)/i.test(e.run('getReviveBtnLabel()')),'Ad SDK build must include (AD) label');
 e.run("Platform.type='web';");

 // GAME-001/002/004/005 + Bunker W10/W20: Shared boss telegraph geometry constants
 assert.equal(e.run('GRAVEDIGGER_LEAP_RADIUS'),105);
 assert.equal(e.run('ABOM_CLAW_RANGE'),148);
 assert.equal(e.run('ABOM_CLAW_HALF_ANG'),0.72);
 assert.equal(e.run('SLIME_SLAM_RADIUS'),108);
 assert.equal(e.run('KRAKEN_SLAM_RANGE'),105);
 assert.equal(e.run('KRAKEN_SLAM_HALF_ANG'),1.05);
 assert.equal(e.run('CERBERUS_HOWL_RADIUS'),145);
 assert.equal(e.run('CERBERUS_DASH_HIT_R'),54);
 assert.equal(e.run('BUTCHER_RUSH_HIT_R'),58);
 assert.equal(e.run('BUTCHER_SPIN_RADIUS'),85);

 // BAL-007 & BAL-008: Ch2 unlock gate & AA-12 tighter spread/range
 assert.equal(e.run('LEVELS[1].reqLv'),5);
 assert.equal(e.run('LEVELS[1].cost'),600);
 assert.ok(e.run('ITEMS.w_aa12.spread')<=0.25);
 assert.ok(parseInt(e.run('ITEMS.w_aa12.range'),10)>=250);
 // 8-language localization check for new Package 2-3 strings
 for(const lang of ['de','es','fr','zh','ja','pt']){
  assert.notEqual(e.run(`LANG='${lang}';T('REVIVE','ВОСКРЕСНУТЬ')`),'REVIVE',`${lang} missing REVIVE translation`);
  assert.notEqual(e.run(`LANG='${lang}';T('HARD WITHOUT 2★ SET · TAP AGAIN','СЛОЖНО БЕЗ 2★ СЕТА · ЕЩЁ РАЗ')`),'HARD WITHOUT 2★ SET · TAP AGAIN',`${lang} missing Ch2 warning translation`);
  assert.notEqual(e.run(`LANG='${lang}';T(LEVELS[1].recTextEn,LEVELS[1].recText)`),e.run('LEVELS[1].recTextEn'),`${lang} missing Ch2 recText translation`);
 }
 e.run("LANG='ru';");

 // BAL-004 & UX-002: Missing-slot 2* gear picker is immune to unequip exploit & 0..6 counter accurate
 e.run("save.inv=['w_pistol'];save.equip={weapon:'w_pistol'};");
 assert.equal(e.run('getOwnedTierSlotCount(2)'),0);
 const firstMissing=e.run('pickMissingTierItem(2)');
 assert.ok(firstMissing && e.run(`ITEMS['${firstMissing}'].r`)>=2,'pickMissingTierItem(2) must return a 2*+ item when missing');
 e.run("save.inv=['w_vector','sh_riot','pet_spider','art_gloves','art_plate','art_battery'];save.equip={weapon:'w_pistol'};");
 assert.equal(e.run('getOwnedTierSlotCount(2)'),6);
 assert.equal(e.run('pickMissingTierItem(2)'),null,'pickMissingTierItem(2) must check save.inv, not only save.equip');

 // UX-001: Controls hint displays for first 2 runs and dismisses on movement
 e.run("save.gamesPlayed=0;startGame();drawGame=()=>{};drawLobby=()=>{};");
 assert.ok(e.run('G.controlsHintT')>0,'Controls hint must activate on run 1');
 assert.equal(e.run("document.getElementById('hud-controls-hint').style.display"),'block');
 e.run("G.spawnT=0;keys['KeyD']=true;for(let i=0;i<90;i++)update(1/60);keys['KeyD']=false;");
 assert.equal(e.run('G.controlsHintT'),0,'Controls hint must dismiss after player moves >= 110px');
 e.run("save.gamesPlayed=2;startGame();");
 assert.equal(e.run('G.controlsHintT'),0,'Controls hint must not activate after 2 runs');

 // BAL-003: Broodmother enraged leap (1st & chained 2nd) dodgeable at 240ms reaction, hits at 380ms
 const broodRes=e.run(`(()=>{
  const runCase=(delayMs, crouchT)=>{
    save.unlockedLvls=[1,2,3];selectedLvlIdx=1;startGame();G.spawnT=0;G.pet=null;G.spawn=1e9;G.waveSpawnedCount=9999;G.nextAirdropT=1e9;G.enemies=[];
    spawnBroodmotherBoss(false);
    const b=G.enemies.find(x=>x.isBoss),a=G.bossArena;
    b.spawnState='active';b.invulnerable=false;b.enraged=true;b.hp=b.maxHp*0.4;
    G.p.x=a.cx;G.p.y=a.cy;b.x=a.cx-160;b.y=a.cy;
    G.p.speed=150;G.p.hp=500;G.p.maxHp=500;G.p.shield=0;G.p.armor=0;G.p.inv=0;
    b.action='jump_crouch';b.actionT=crouchT;b.actionMaxT=crouchT;b.jumpPrepT=crouchT;b.jumpTargetX=G.p.x;b.jumpTargetY=G.p.y;
    let t=0;keys['KeyD']=false;
    for(let i=0;i<90;i++){
      if(t*1000>=delayMs)keys['KeyD']=true;
      const prevAct=b.action;
      update(1/60);t+=1/60;
      if(prevAct==='jump_airborne' && b.action!=='jump_airborne') break;
    }
    keys['KeyD']=false;
    return (500-G.p.hp)>0;
  };
  return {hit240:runCase(240,0.56),hit380:runCase(380,0.56),chain240:runCase(240,0.54),chain380:runCase(380,0.54)};
 })()`);
 assert.equal(broodRes.hit240,false,'BAL-003: Broodmother enraged leap must be dodgeable at 240ms reaction');
 assert.equal(broodRes.hit380,true,'BAL-003: Broodmother enraged leap should still hit at 380ms late reaction');
 assert.equal(broodRes.chain240,false,'BAL-003: Broodmother enraged chained leap must be dodgeable at 240ms reaction');
 assert.equal(broodRes.chain380,true,'BAL-003: Broodmother enraged chained leap should still hit at 380ms late reaction');

 // GAME-006: Boss arena corner escape with Patient Zero
 const cornerRes=e.run(`(()=>{
  save.unlockedLvls=[1,2,3];selectedLvlIdx=2;startGame();G.spawnT=0;G.pet=null;G.spawn=1e9;G.waveSpawnedCount=9999;G.nextAirdropT=1e9;G.enemies=[];
  spawnPatientZeroBoss(false);
  const b=G.enemies.find(x=>x.isBoss),a=G.bossArena;
  b.spawnState='active';b.invulnerable=false;b.action='idle';b.actionT=5;
  b.dashCd=99;b.slamCd=99;b.summonCd=99;b.orbCd=99;b.beamCd=99;b.novaCd=99;
  const cx=a.x+20,cy=a.y+20;
  G.p.x=cx;G.p.y=cy;G.p.speed=150;G.p.hp=9999;G.p.maxHp=9999;G.p.inv=10;
  b.x=cx+42;b.y=cy+32;
  keys['KeyD']=true;let maxStep=0;
  for(let i=0;i<90;i++){
    const px=G.p.x,py=G.p.y;
    update(1/60);
    maxStep=Math.max(maxStep,Math.hypot(G.p.x-px,G.p.y-py));
  }
  keys['KeyD']=false;
  return {dist:Math.hypot(G.p.x-cx,G.p.y-cy),maxStep};
 })()`);
 assert.ok(cornerRes.dist>=80,`GAME-006: player must escape corner pin (>=80px), got ${cornerRes.dist.toFixed(1)}`);
 assert.ok(cornerRes.maxStep<=18,`GAME-006: corner slip must stay smooth (<=18px/frame), got ${cornerRes.maxStep.toFixed(1)}`);
}
(async()=>{for(const test of [testFrameTransitions,testRevive,testDamageAndStats,testEconomyAndRarity,testSecondaryAndWaves,testGroundDamageAndHealing,testEvolutionSlots,testCadenceAndRefund,testAdaptiveDifficultyAndFixes,testPlaytestAuditFixes]){await test();console.log('PASS '+test.name);}})().catch(e=>{console.error(e);process.exitCode=1;});

