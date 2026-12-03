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
 assert.equal(e.run(`getGearDifficultyMods(${full2}).hpMult`),1.0);
 assert.equal(e.run(`getGearDifficultyMods(${full3}).hpMult`),1.0);
 assert.equal(e.run(`getGearDifficultyMods(${full4}).hpMult`),1.0);
 assert.equal(e.run(`getGearDifficultyMods(${full5}).hpMult`),1.0);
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
 assert.equal(e.run('G.enemies[0].hp'),mob1,'Upgrading gear stars must not secretly penalize enemy HP');
 e.run('G.enemies=[];spawnGravediggerBoss(false);');
 assert.equal(e.run('G.enemies.find(x=>x.isBoss).maxHp'),boss1);
 e.run('G.p.shield=0;G.p.armor=0;G.p.hp=500;G.p.maxHp=500;G.p.inv=0;damagePlayer(40);');
 assert.equal(e.run('500-G.p.hp'),dmg1,'Gear stars must not increase incoming damage');
 e.run(`save.equip=${full5};startGame();G.enemies=[];G.waveSpawnedCount=0;spawn(CONFIG.enemies.zombie,0,100);`);
 assert.equal(e.run('G.enemies[0].hp'),mob1);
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

 // BAL-007 & BAL-008: Ch2/Ch3 unlock gates (Lv.10 + 1500 / Lv.20 + 5000) & AA-12 tighter spread/range
 assert.equal(e.run('LEVELS[1].reqLv'),10);
 assert.equal(e.run('LEVELS[1].cost'),1500);
 assert.equal(e.run('LEVELS[2].reqLv'),20);
 assert.equal(e.run('LEVELS[2].cost'),5000);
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

async function testTesterFeedbackFixes(){
 const e=await fresh();
 // 1. Level cap raised to 55 + late-wave HP curve softened past W30
 assert.equal(e.run('MAX_RUN_LVL'),55);
 assert.ok(e.run('getWaveHpScale(50)')<6.7,'W50 mob HP scale must be softened below 6.7');
 assert.ok(e.run('getWaveHpScale(30)')>3.5,'W1-30 mob HP curve must remain intact');

 // 2. Shield & Aegis rebalance + 1★-5★ progression ladder & clean loot tables
 assert.ok(e.run('ITEMS.sh_aegis.m.shield')<=150 && e.run('ITEMS.sh_aegis.m.shield')>=120,'5* Aegis base shield must be balanced for Ch3');
 assert.ok(e.run('LEVELS[2].multHp')>=10 && e.run('LEVELS[2].multDmg')>=3.5,'Ch3 Bunker must enforce 4*-5* gear wall');
 assert.equal(e.run('CHAPTER_LOOT_CONFIG[2].waves[30].gearTier'),4,'Ch2 W30 must drop 4* gear for Bunker prep');
 assert.equal(e.run('CHAPTER_LOOT_CONFIG[3].waves[30].gearTier'),5,'Ch3 W30 must drop 5* gear before final boss');
 assert.equal(e.run('CHAPTER_LOOT_CONFIG[3].weapons.every(id=>ITEMS[id].r>=4)'),true,'Ch3 Bunker loot pool must only contain 4*-5* weapons');
 const shRes=e.run(`(()=>{
  save.unlockedLvls=[1,2,3];selectedLvlIdx=2;
  save.inv=['w_laser','sh_aegis','pet_treant','art_battery','art_plate','art_nanites'];
  save.equip={weapon:'w_laser',shield:'sh_aegis',pet:'pet_treant',art1:'art_battery',art2:'art_plate',art3:'art_nanites'};
  save.itemUpgrades={sh_aegis:{shield:10,shieldRegen:10,armor:10},pet_treant:{dmg:10,hp:10,cd:10},art_battery:{shield:10,shieldRegen:10},art_plate:{hp:10,armor:10},art_nanites:{hp:10,regen:10}};
  startGame();G.spawnT=0;drawGame=()=>{};drawLobby=()=>{};
  const maxSh=G.p.maxShield, petHp=G.pet.maxHp;
  G.p.inv=0;G.p.aegisLevel=5;G.p.aegisReady=true;G.p.aegisCd=0;
  damagePlayer(20);
  const aegisCdAfterBlock=G.p.aegisCd;
  G.p.inv=0;G.p.aegisReady=false;
  damagePlayer(10);
  const hitCd=G.p.shieldCooldown;
  G.p.inv=0;G.p.shield=5;
  damagePlayer(40);
  const breakCd=G.p.shieldCooldown;
  const beforePetHp=G.pet.hp;
  G.pet.invT=0;damagePet(G,G.pet,20,0,0,false);
  const petDmgTaken=beforePetHp-G.pet.hp;
  return {maxSh,petHp,aegisCdAfterBlock,hitCd,breakCd,petDmgTaken};
 })()`);
 assert.ok(shRes.aegisCdAfterBlock>=7.9,`Aegis Lv5 CD must be >=8.0s, got ${shRes.aegisCdAfterBlock}`);
 assert.ok(shRes.hitCd>=3.9,`Shield hit regen delay must be >=4.0s, got ${shRes.hitCd}`);
 assert.ok(shRes.breakCd>=6.4,`Shield broken regen delay must be >=6.5s, got ${shRes.breakCd}`);
 assert.ok(shRes.petHp<=1400,`Ch3 5* Lv10 Treant maxHp must be <=1400, got ${shRes.petHp}`);
 assert.ok(shRes.petDmgTaken>=20,`damagePet must scale with chapter multDmg (>=20 dmg from 20 base in Ch3), got ${shRes.petDmgTaken}`);

 // 3. Regular bunker mobs do NOT knock player back
 const mobKb=e.run(`(()=>{
  save.unlockedLvls=[1,2,3];selectedLvlIdx=2;startGame();G.spawnT=0;G.pet=null;G.enemies=[];
  G.p.x=300;G.p.y=300;G.p.hp=500;G.p.maxHp=500;G.p.shield=0;G.p.inv=0;
  const brute={x:320,y:300,hp:500,maxHp:500,c:{r:22,damage:20},enemyType:'bunker_bio_brute',dead:false};
  triggerBunkerBioSlam(G,brute,G.p,G.lvlConfig);
  const afterSlamDist=Math.hypot(G.p.x-300,G.p.y-300);
  return {afterSlamDist,hpLost:500-G.p.hp};
 })()`);
 assert.equal(mobKb.afterSlamDist,0,'Regular Bunker Bio-Brute slam must not displace player');
 assert.ok(mobKb.hpLost>0,'Regular Bunker Bio-Brute slam must still deal damage');

 // 4. Reactive Nano-Armor & Rejuvenation Aura use smooth velocity knockback + kineticWave FX (no 1-frame teleport)
 const kbFx=e.run(`(()=>{
  save.unlockedLvls=[1,2,3];selectedLvlIdx=0;startGame();G.spawnT=0;G.pet=null;G.enemies=[];G.fx=[];
  G.p.x=200;G.p.y=200;G.p.hp=500;G.p.maxHp=500;G.p.shield=0;G.p.inv=0;G.p.reactiveArmor=3;G.p.reactiveCd=0;
  const mob={x:240,y:200,hp:999,maxHp:999,c:{r:14,speed:80,damage:10},dead:false,kbVx:0,kbVy:0};
  G.enemies.push(mob);
  damagePlayer(10);
  const teleportDelta=Math.hypot(mob.x-240,mob.y-200);
  const kbSpeed=Math.hypot(mob.kbVx||0,mob.kbVy||0);
  const hasWave=G.fx.some(f=>f.type==='kineticWave');
  G.fx=[];mob.kbVx=0;mob.kbVy=0;
  G.p.rejuvAura=3;G.p.nanitePulseCd=0;G.spawn=1e9;
  update(1/60);
  const rejuvWave=G.fx.some(f=>f.type==='kineticWave');
  const rejuvKb=Math.hypot(mob.kbVx||0,mob.kbVy||0);
  return {teleportDelta,kbSpeed,hasWave,rejuvWave,rejuvKb};
 })()`);
 assert.equal(kbFx.teleportDelta,0,'Reactive Nano-Armor must not teleport mob in 1 frame');
 assert.ok(kbFx.kbSpeed>=250,'Reactive Nano-Armor must apply smooth kbVx/kbVy');
 assert.equal(kbFx.hasWave,true,'Reactive Nano-Armor must emit kineticWave FX');
 assert.equal(kbFx.rejuvWave,true,'Rejuvenation Aura must emit kineticWave FX');
 assert.ok(kbFx.rejuvKb>=200,'Rejuvenation Aura must apply smooth kbVx/kbVy');

 // 5. Neuro-Overmind beam_prep locks aim during final 0.36s so player can strafe out cleanly
 const beamRes=e.run(`(()=>{
  save.unlockedLvls=[1,2,3];selectedLvlIdx=2;startGame();G.spawnT=0;G.pet=null;G.spawn=1e9;G.waveSpawnedCount=9999;G.nextAirdropT=1e9;G.enemies=[];
  spawnNeuroOvermindBoss(false);
  const b=G.enemies.find(x=>x.isBoss),a=G.bossArena;
  b.spawnState='active';b.invulnerable=false;b.x=a.cx;b.y=a.cy-120;
  G.p.x=a.cx;G.p.y=a.cy+60;G.p.speed=160;G.p.hp=500;G.p.maxHp=500;G.p.shield=0;G.p.armor=0;G.p.inv=0;
  b.action='beam_prep';b.actionT=0.92;b.actionMaxT=0.92;b.beamAngle=Math.atan2(G.p.y-(b.y-12),G.p.x-b.x);
  let lockedAngle=null,fireAngle=null;
  keys['KeyD']=false;
  for(let i=0;i<90;i++){
    if(b.action==='beam_prep' && b.actionT<=0.34){
      if(lockedAngle===null) lockedAngle=b.beamAngle;
      keys['KeyD']=true;
    }
    const wasPrep=b.action==='beam_prep';
    update(1/60);
    if(wasPrep && b.action==='beam_fire'){ fireAngle=b.beamAngle; break; }
  }
  const hpAfterFirstFire=G.p.hp;
  for(let i=0;i<20;i++) update(1/60);
  keys['KeyD']=false;
  return {angleDrift:Math.abs((fireAngle??0)-(lockedAngle??0)),hpLost:500-G.p.hp,hpAfterFirstFire};
 })()`);
 assert.ok(beamRes.angleDrift<0.02,`Neuro-Overmind beam_prep must lock aim in final 0.36s, drift=${beamRes.angleDrift}`);
 assert.equal(beamRes.hpLost,0,`Player strafing during lock window must dodge Neuro-Overmind beam, lost=${beamRes.hpLost}`);

 // 6. Patient Zero blood_eclipse_zone detonates with crimsonPillar + groundQuake + blood puddle + real damage
 const pzRes=e.run(`(()=>{
  save.unlockedLvls=[1,2,3];selectedLvlIdx=2;startGame();G.spawnT=0;G.pet=null;G.spawn=1e9;G.waveSpawnedCount=9999;G.nextAirdropT=1e9;G.enemies=[];G.fx=[];
  G.p.x=300;G.p.y=300;G.p.hp=500;G.p.maxHp=500;G.p.shield=0;G.p.armor=0;G.p.inv=0;
  G.bossShockwaves=[{x:300,y:300,vx:0,vy:0,l:0.01,maxL:1.15,rad:76,hitR:76,dmg:50,type:'blood_eclipse_zone',col:'#dc2626'}];
  update(1/60);
  return {
    hpLost:500-G.p.hp,
    hasPillar:G.fx.some(f=>f.type==='crimsonPillar'),
    hasQuake:G.fx.some(f=>f.type==='groundQuake'),
    hasPuddle:G.bossShockwaves.some(s=>s.type==='puddle')
  };
 })()`);
 assert.ok(pzRes.hpLost>=50,`blood_eclipse_zone must hit hard (>=50 dmg), got ${pzRes.hpLost}`);
 assert.equal(pzRes.hasPillar,true,'blood_eclipse_zone detonation must spawn crimsonPillar FX');
 assert.equal(pzRes.hasQuake,true,'blood_eclipse_zone detonation must spawn groundQuake FX');
 assert.equal(pzRes.hasPuddle,true,'blood_eclipse_zone detonation must leave a burning blood puddle');

 // 7. Post-campaign refinements: 4★ weapon parity, Ch3 W10 5★ access, bossLootPity cap, hero progression, Ch2 smoothing
 assert.ok(e.run('ITEMS.w_nova.dmg')>=95 && e.run('ITEMS.w_nova.speed')>=900,'w_nova must have competitive Ch3 speed & damage');
 assert.ok(e.run('ITEMS.w_aa12.spread')<=0.18 && parseInt(e.run('ITEMS.w_aa12.range'),10)>=280,'w_aa12 must have tighter spread & mid-range reach');
 assert.ok(e.run('ITEMS.m_void.radius')>=230 && parseInt(e.run('ITEMS.m_void.range'),10)>=280,'m_void must have viable Bunker range & pulse radius');
 assert.ok(e.run('ITEMS.m_astral.dmg')>=210 && e.run('ITEMS.m_astral.dmg')<=245 && e.run('ITEMS.m_astral.speed')>=700,'m_astral base damage & speed must stay balanced against w_laser/w_phantom');
 assert.equal(e.run('HERO_VISUAL_META.leon.perk'),'+19% RATE','Leon badge must match actual +19% fire rate');
 assert.equal(e.run('HERO_VISUAL_META.rex.perk'),'+14% ARMOR','Rex badge must match actual +14% armor');
 assert.equal(e.run('HERO_VISUAL_META.kael.perk'),'+15% CRIT','Kael badge must match actual +15% crit');
 for(const aid of ['wep_vector_ap','wep_nova_cryo','wep_phantom_overload','wep_laser_overheat','wep_scepter_overcharge']){
  assert.ok(e.run(`Boolean(ABILITY_ICON_FILES['${aid}'])`),`${aid} must have a style2 webp icon entry`);
 }
 assert.ok(e.run('Array.isArray(CHAPTER_LOOT_CONFIG[3].waves[10].highWeaponPool) && CHAPTER_LOOT_CONFIG[3].waves[10].highWeaponPool.length===3'),'Ch3 W10 must allow 5* weapon highPool once 4* weapon is owned');
 assert.ok(e.run('LEVELS[1].multHp')<=1.85 && e.run('LEVELS[1].multDmg')<=1.35,'Ch2 transition must be smoother than 1.95/1.40');
 const heroCurve=e.run(`(()=>{
  const byId=id=>CHARACTERS.find(c=>c.id===id);
  const leon=byId('leon'), viktor=byId('viktor'), rex=byId('rex'), kael=byId('kael');
  return {
    kaelFasterThanLeon: kael.coolMod < leon.coolMod,
    kaelStrongerThanLeon: kael.dmgMod > leon.dmgMod,
    viktorCost: viktor.cost, rexCost: rex.cost, kaelCost: kael.cost,
    rexNoSlow: rex.spdMod >= 1.0
  };
 })()`);
 assert.equal(heroCurve.kaelFasterThanLeon,true,'Endgame Kael must have faster fire rate than mid-tier Leon');
 assert.equal(heroCurve.kaelStrongerThanLeon,true,'Endgame Kael must deal higher base damage than Leon');
 assert.equal(heroCurve.rexNoSlow,true,'Rex must not suffer move speed penalty');
 const pityCap=e.run(`(()=>{
  save.unlockedLvls=[1,2,3];selectedLvlIdx=2;
  save.inv=Object.keys(ITEMS);
  save.firstBossGearCleared={'3_10':true,'3_20':true,'3_30':true,'3_40':true,'3_50':true};
  save.bossLootPity=3;
  startGame();G.wave=10;G.gems=[];G.lootDrops=[];
  const beforeCry=G.gems.filter(g=>g.type==='purple').length;
  awardBossKillRewards({bossId:'cyber_cerberus',x:100,y:100});
  return {pityAfter:save.bossLootPity, crystalsSpawned:G.gems.filter(g=>g.type==='purple').length-beforeCry};
 })()`);
 assert.equal(pityCap.pityAfter,0,'bossLootPity must reset to 0 when tier pool is exhausted (no unbounded growth)');
 assert.ok(pityCap.crystalsSpawned>12,'exhausted bossLootPity must pay out bonus crystals');

 // 8. Audit bug fixes: m_void safe-orbit pull (no suicide pull), Lv.38-54 bonus cards before Lv.55 cap, bossLootPity sanitize
 const voidSafe=e.run(`(()=>{
  drawGame=()=>{};drawLobby=()=>{};W=1280;H=720;
  save.unlockedLvls=[1,2,3];selectedLvlIdx=2;save.inv=Object.keys(ITEMS);
  save.equip={weapon:'m_void',shield:'sh_aegis',pet:null,art1:null,art2:null,art3:null};
  startGame();G.spawnT=0;G.spawn=1e9;G.nextAirdropT=1e9;G.enemies=[];G.p.voidSingularity=2;
  const closeMob={x:G.p.x+48,y:G.p.y,hp:99999,maxHp:99999,c:{r:14,speed:0,damage:0,xp:1},dead:false,fl:0,oh:0,facing:1,animT:0,kbVx:0,kbVy:0};
  const farMob={x:G.p.x+170,y:G.p.y,hp:99999,maxHp:99999,c:{r:14,speed:0,damage:0,xp:1},dead:false,fl:0,oh:0,facing:1,animT:0,kbVx:0,kbVy:0};
  G.enemies.push(closeMob,farMob);G.p.cd=0;
  update(1/60);
  const closeAfterD=Math.hypot(closeMob.x-G.p.x,closeMob.y-G.p.y);
  const farAfterD=Math.hypot(farMob.x-G.p.x,farMob.y-G.p.y);
  const closeKbOut=closeMob.kbVx;
  // Also verify void_singularity vortex pushes close mob outward rather than sucking onto player
  closeMob.x=G.p.x+45;closeMob.y=G.p.y;closeMob.kbVx=0;closeMob.kbVy=0;G.p.cd=99;
  update(1/60);
  const afterVorD=Math.hypot(closeMob.x-G.p.x,closeMob.y-G.p.y);
  return {closeAfterD,farAfterD,closeKbOut,afterVorD};
 })()`);
 assert.ok(voidSafe.closeKbOut>=150,`m_void must repel close mob outward instead of pulling into hitbox, kbVx=${voidSafe.closeKbOut}`);
 assert.ok(voidSafe.farAfterD>=103,`m_void pull must stop at safe orbit (>=104px), got ${voidSafe.farAfterD}`);
 assert.ok(voidSafe.afterVorD>45,`void_singularity vortex must not suck close mob inward, d=${voidSafe.afterVorD}`);

 const lvlBonus=e.run(`(()=>{
  drawGame=()=>{};drawLobby=()=>{};W=1280;H=720;
  save.unlockedLvls=[1,2,3];selectedLvlIdx=2;save.inv=Object.keys(ITEMS);
  save.equip={weapon:'m_astral',shield:'sh_aegis',pet:'pet_treant',art1:'art_crown',art2:'art_heart',art3:'art_singularity'};
  startGame();G.spawnT=0;G.spawn=1e9;G.nextAirdropT=1e9;G.enemies=[];
  let pickedBelowCap=0, autoAtCap=0, maxLvl=0;
  for(let s=0;s<62;s++){
    G.xp=G.need+1;
    update(1/60);
    if(G.lvl>maxLvl)maxLvl=G.lvl;
    if(G.pause){
      const btns=document.getElementById('levelup-cards-box').querySelectorAll('button');
      if(G.lvl<MAX_RUN_LVL) pickedBelowCap++;
      btns[0].onclick();
    } else if(G.lvl>=MAX_RUN_LVL){
      autoAtCap++;
    }
  }
  return {pickedBelowCap,autoAtCap,maxLvl};
 })()`);
 assert.equal(lvlBonus.maxLvl,55,'Run level must cap cleanly at MAX_RUN_LVL (55)');
 assert.equal(lvlBonus.pickedBelowCap,53,'Levels 2..54 must all present upgrade/bonus cards (no premature Lv.38 cutoff)');
 assert.ok(lvlBonus.autoAtCap>=6,'Post-Lv.55 overflow must auto-grant seamless max-level bonus without modal');

 const pityNorm=e.run(`(()=>{
  save.bossLootPity=-10;normalizeSave();const a=save.bossLootPity;
  save.bossLootPity=99;normalizeSave();const b=save.bossLootPity;
  save.bossLootPity=NaN;normalizeSave();const c=save.bossLootPity;
  return {a,b,c};
 })()`);
 assert.equal(pityNorm.a,0,'negative bossLootPity must clamp to 0');
 assert.equal(pityNorm.b,3,'overflow bossLootPity must clamp to 3');
 assert.equal(pityNorm.c,0,'NaN bossLootPity must clamp to 0');
}

async function testAccountXpAndUnlocks(){
 const e=await fresh();
 // 1. At Lv.1 only Inventory/Gear is open; Stats (Lv.2), Forge (Lv.4), Heroes (Lv.6) are locked
 assert.equal(e.run('save.accLv'),1);
 assert.equal(e.run("isFeatureUnlocked('inventory')"),true);
 assert.equal(e.run("isFeatureUnlocked('stats')"),false);
 assert.equal(e.run("isFeatureUnlocked('craft')"),false);
 assert.equal(e.run("isFeatureUnlocked('chars')"),false);
 assert.equal(e.run("openModal('modal-stats')"),false,'Stats modal blocked at Lv.1');
 assert.equal(e.run("openModal('modal-craft')"),false,'Forge modal blocked at Lv.1');
 assert.equal(e.run("openModal('modal-characters')"),false,'Heroes modal blocked at Lv.1');
 assert.notEqual(e.run("openModal('modal-inventory')"),false,'Inventory modal must be open at Lv.1');
 assert.equal(e.element('btn-dock-stats').classList.contains('is-locked'),true);
 assert.equal(e.element('btn-dock-craft').classList.contains('is-locked'),true);
 assert.equal(e.element('btn-dock-chars').classList.contains('is-locked'),true);

 // 2. Progressive unlocks at Lv.2, Lv.4, Lv.6
 e.run('save.accLv=2;updateMenuUI()');
 assert.equal(e.run("isFeatureUnlocked('stats')"),true);
 assert.equal(e.run("isFeatureUnlocked('craft')"),false);
 assert.equal(e.element('btn-dock-stats').classList.contains('is-locked'),false);
 e.run('save.accLv=4;updateMenuUI()');
 assert.equal(e.run("isFeatureUnlocked('craft')"),true);
 assert.equal(e.run("isFeatureUnlocked('chars')"),false);
 e.run('save.accLv=6;updateMenuUI()');
 assert.equal(e.run("isFeatureUnlocked('chars')"),true);
 assert.equal(e.element('btn-dock-chars').classList.contains('is-locked'),false);

 // 3. New organic Account XP curve: Lv.1->2 <= 350, cumTo10 around 9k-12k, cumTo20 around 35k-48k
 const curve=e.run(`(()=>{
  let c10=0,c20=0;
  for(let lv=1;lv<10;lv++) c10+=accNeed(lv);
  for(let lv=1;lv<20;lv++) c20+=accNeed(lv);
  return {lv1:accNeed(1),c10,c20};
 })()`);
 assert.ok(curve.lv1>=250 && curve.lv1<=350,`Lv.1->2 XP should be 250..350, got ${curve.lv1}`);
 assert.ok(curve.c10>=8500 && curve.c10<=12500,`Cumulative XP to Lv.10 should be ~10k, got ${curve.c10}`);
 assert.ok(curve.c20>=34000 && curve.c20<=48000,`Cumulative XP to Lv.20 should be ~41k, got ${curve.c20}`);

 // 4. Chapters 2 & 3 require Lv.10 + 1500 gold and Lv.20 + 5000 gold (no free auto-unlock on clear)
 assert.equal(e.run('LEVELS[1].reqLv'),10);
 assert.equal(e.run('LEVELS[1].cost'),1500);
 assert.equal(e.run('LEVELS[2].reqLv'),20);
 assert.equal(e.run('LEVELS[2].cost'),5000);

 // Cannot buy Ch2 at Lv.9 even with 10,000 gold
 e.run('save.accLv=9;save.gold=10000;selectedLvlIdx=1;updateMenuUI()');
 assert.equal(e.element('btn-lvl-unlock').disabled,true,'Ch2 must stay locked below Lv.10');
 // At Lv.10 with 1500+ gold, can buy Ch2 (with 2-tap caution if Ch1 not cleared)
 e.run('save.accLv=10;save.completedLvls=[1];updateMenuUI()');
 assert.equal(e.element('btn-lvl-unlock').disabled,false,'Ch2 must be buyable at Lv.10 with 1500 gold');
 e.element('btn-lvl-unlock').onclick();
 assert.equal(e.run('save.unlockedLvls.includes(2)'),true,'Buying Ch2 must unlock Chapter 2');
 assert.equal(e.run('save.gold'),8500,'Buying Ch2 must deduct 1500 gold');

 // Cannot buy Ch3 at Lv.19 even with 8500 gold
 e.run('save.accLv=19;selectedLvlIdx=2;updateMenuUI()');
 assert.equal(e.element('btn-lvl-unlock').disabled,true,'Ch3 must stay locked below Lv.20');
 // At Lv.20 with 5000+ gold, can buy Ch3
 e.run('save.accLv=20;save.completedLvls=[1,2];updateMenuUI()');
 assert.equal(e.element('btn-lvl-unlock').disabled,false,'Ch3 must be buyable at Lv.20 with 5000 gold');
 e.element('btn-lvl-unlock').onclick();
 assert.equal(e.run('save.unlockedLvls.includes(3)'),true,'Buying Ch3 must unlock Chapter 3');
 assert.equal(e.run('save.gold'),3500,'Buying Ch3 must deduct 5000 gold');

 // 5. Profile renders unlock roadmap
 e.run("openModal('modal-profile')");
 assert.ok(e.element('profile-body').innerHTML.includes('prof-roadmap-list'),'Profile must render unlock roadmap');
}

async function testEndingCutscene(){
 const e=await fresh();
 // 1. Winning Chapter 1 or Chapter 2 must NOT trigger the game-ending cutscene
 e.run("save.unlockedLvls=[1,2,3];save.accLv=20;selectedLvlIdx=0;startGame();G.wave=30;die(true);");
 assert.equal(e.run('isEndingCutsceneOpen()'),false,'Ch1 victory must not open final ending cutscene');
 e.run("quitToMenu();selectedLvlIdx=1;startGame();G.wave=40;die(true);");
 assert.equal(e.run('isEndingCutsceneOpen()'),false,'Ch2 victory must not open final ending cutscene');

 // 2. Winning Chapter 3 Wave 50 MUST open ending cutscene (Act 0 -> 1 -> 2 -> Finale Card)
 e.run("quitToMenu();selectedLvlIdx=2;save.inv=Object.keys(ITEMS);save.equip.weapon='m_astral';startGame();G.wave=50;G.t=785;G.kills=2950;die(true);");
 assert.equal(e.run('save.completedLvls.includes(3)'),true,'Ch3 victory must record Chapter 3 completion');
 assert.equal(e.run('isEndingCutsceneOpen()'),true,'Ch3 Wave 50 victory must automatically open ending cutscene');
 assert.equal(e.run('_endingState.act'),0,'Ending cutscene must start on Act I');
 assert.equal(e.element('ending-finale-wrap').classList.contains('show'),false,'Finale card hidden during Act I');

 // Advance Act I -> II -> III -> IV (THE END)
 e.run('advanceEndingAct()');
 assert.equal(e.run('_endingState.act'),1);
 e.run('advanceEndingAct()');
 assert.equal(e.run('_endingState.act'),2);
 e.run('advanceEndingAct()');
 assert.equal(e.run('_endingState.act'),3,'Advancing past Act III must reveal Finale Card');
 assert.equal(e.element('ending-finale-wrap').classList.contains('show'),true,'Finale card must be visible on Act IV');
 assert.ok(e.element('ending-finale-title').textContent.length>0,'Finale title must be populated');
 assert.ok(e.element('ending-stats-grid').innerHTML.includes('3 / 3'),'Finale stats must show 3 / 3 chapters cleared');

 // Battle Stats button closes ending overlay while keeping gameover modal accessible
 e.element('btn-ending-stats').onclick({});
 assert.equal(e.run('isEndingCutsceneOpen()'),false,'View Battle Stats must close ending overlay');
 assert.equal(e.element('btn-go-ending').style.display,'flex','Gameover modal must offer Watch Ending button after Ch3 win');

 // Re-open from gameover modal, Skip straight to Finale, Replay back to Act I, then Return to Main Menu
 e.element('btn-go-ending').onclick();
 assert.equal(e.run('isEndingCutsceneOpen()'),true);
 e.element('btn-ending-skip').onclick({});
 assert.equal(e.run('_endingState.act'),3,'Skip button must jump directly to Finale Card');
 assert.ok(e.element('ending-sectors-row').innerHTML.includes('01')&&e.element('ending-sectors-row').innerHTML.includes('03'),'Finale card must show 3 liberated sector pills');
 e.element('btn-ending-replay').onclick({});
 assert.equal(e.run('_endingState.act'),0,'Replay button must restart ending cutscene at Act I');
 e.element('btn-ending-skip').onclick({});
 e.element('btn-ending-menu').onclick({});
 assert.equal(e.run('isEndingCutsceneOpen()'),false,'Return to Main Menu must close ending cutscene');
 assert.equal(e.run('currentScreen'),'menu','Return to Main Menu must return to lobby menu');

 // Profile shows replay button once Ch3 is cleared
 e.run("openModal('modal-profile')");
 assert.ok(e.element('profile-body').innerHTML.includes('btn-prof-ending'),'Profile must show Watch Ending replay button after Ch3 clear');

 // Boss fight must clear pre-existing crates/airdrops and block new crate/airdrop spawns during boss arena
 const bossCrateCheck=e.run(`(()=>{
  save.unlockedLvls=[1,2,3];selectedLvlIdx=2;startGame();G.spawnT=0;
  G.crates=[{x:G.p.x-600,y:G.p.y},{x:G.p.x+120,y:G.p.y}];
  G.airdrops=[{x:G.p.x-500,y:G.p.y,altitude:0,vy:110,landed:true,hp:50,maxHp:50,flareT:0,dead:false}];
  G.wave=20;spawnBioButcherBoss();
  const afterSpawnCrates=G.crates.length, afterSpawnDrops=G.airdrops.length;
  G.nextAirdropT=0;G.t=200;G.lastCrateWave=10;
  for(let i=0;i<15;i++) update(1/60);
  return {afterSpawnCrates,afterSpawnDrops,duringCrates:G.crates.length,duringDrops:G.airdrops.length};
 })()`);
 assert.equal(bossCrateCheck.afterSpawnCrates,0,'prepareBossArena must clear pre-existing crates');
 assert.equal(bossCrateCheck.afterSpawnDrops,0,'prepareBossArena must clear pre-existing airdrops');
 assert.equal(bossCrateCheck.duringCrates,0,'No crates may spawn during active boss fight');
 assert.equal(bossCrateCheck.duringDrops,0,'No airdrops may spawn during active boss fight');

 // All 6 extra languages translate THE END
 for(const lang of ['de','es','fr','zh','ja','pt']){
  assert.notEqual(e.run(`LANG='${lang}';T('THE END','КОНЕЦ ИГРЫ')`),'THE END',`${lang} missing THE END translation`);
 }
 e.run("LANG='ru';");
}
async function testFreshStartAndGiveAll(){
 const e=environment();await e.loadAll();
 // 1. Brand-new account has ONLY w_pistol (no starter pet, shield, or extra weapons)
 assert.deepEqual(Array.from(e.run('save.inv')),['w_pistol'],'Fresh save must contain only w_pistol');
 assert.equal(e.run('save.equip.weapon'),'w_pistol');
 assert.equal(e.run('save.equip.shield'),null,'Fresh save must not have a starter shield equipped');
 assert.equal(e.run('save.equip.pet'),null,'Fresh save must not have a starter pet equipped');
 assert.equal(e.run('save.equip.art1'),null);
 assert.equal(e.run('save.equip.art2'),null);
 assert.equal(e.run('save.equip.art3'),null);
 e.run('renderMenuLoadout();');
 assert.equal(e.element('menu-loadout-slots').innerHTML.includes('loadout-empty-plus'),false,'Empty shield/pet slots must not show + alert when player owns none');
 e.run('startGame();drawGame=()=>{};drawLobby=()=>{};');
 assert.equal(e.run('G.pet'),null,'Fresh start run must not spawn a pet');
 assert.equal(e.run('G.p.maxShield'),0,'Fresh start run must not grant starter shield');

 // 2. Chapter 1 loot pool drops first 1★ shield and pets naturally
 assert.equal(e.run("GEAR_BY_TIER[1].includes('sh_buckler')"),true,'Ch1 1★ loot pool must include sh_buckler');
 assert.equal(e.run("GEAR_BY_TIER[1].includes('pet_slime')"),true,'Ch1 1★ loot pool must include pet_slime');
 assert.equal(e.run("GEAR_BY_TIER[1].includes('pet_mushroom')"),true,'Ch1 1★ loot pool must include pet_mushroom');
 const rolledGear=e.run("rollGearId(1,{preferMissingSlot:true})");
 assert.ok(e.run(`GEAR_BY_TIER[1].includes('${rolledGear}')`),`Fresh save 1★ drop must roll from Ch1 1★ gear pool, got ${rolledGear}`);

 // 3. Settings modal exposes GIVE ALL button without ?dev=1 and grants full test loadout
 assert.equal(e.run('DEV_TOOLS'),false,'Default run must have DEV_TOOLS=false');
 e.run("quitToMenu();openModal('modal-settings');");
 assert.ok(e.element('settings-body').innerHTML.includes('btn-dev-give-all'),'Settings modal must expose #btn-dev-give-all outside DEV_TOOLS');
 assert.equal(typeof e.element('btn-dev-give-all').onclick,'function','#btn-dev-give-all must bind click handler');
 e.element('btn-dev-give-all').onclick();
 assert.equal(e.run('save.inv.length'),e.run('Object.keys(ITEMS).length'),'GIVE ALL must grant all items');
 assert.equal(e.run('save.unlockedChars.length'),e.run('CHARACTERS.length'),'GIVE ALL must unlock all heroes');
 assert.equal(e.run('save.unlockedLvls.length'),e.run('LEVELS.length'),'GIVE ALL must unlock all chapters');
 assert.ok(e.run('save.accLv')>=25,'GIVE ALL must raise account level to >=25');
 assert.ok(e.run('save.gold')>=50000,'GIVE ALL must grant >=50000 gold');
 assert.ok(e.run('save.gems')>=5000,'GIVE ALL must grant >=5000 gems');
 assert.equal(e.run("isFeatureUnlocked('chars')"),true,'GIVE ALL must unlock all dock tabs');
 assert.equal(e.element('menu-loadout-slots').innerHTML.includes('loadout-empty-plus'),true,'Empty shield/pet slots should show + badge once player owns unequipped shield/pet');

 // 4. Reset to zero returns cleanly to pistol-only Lv.1 state
 e.run('resetAllGameProgress();');
 assert.deepEqual(Array.from(e.run('save.inv')),['w_pistol'],'resetAllGameProgress must reset inventory to pistol-only');
 assert.equal(e.run('save.equip.shield'),null);
 assert.equal(e.run('save.equip.pet'),null);
 assert.equal(e.run('save.accLv'),1);
 assert.deepEqual(Array.from(e.run('save.unlockedLvls')),[1]);
}
async function testSpeedTreantAndBossOverhaul(){
 const e=await fresh();
 // 1. Move speed at 315 cap still upgrades to 20/20 and converts overflow into Crit Chance
 const spdRes=e.run(`(()=>{
  save.inv=Object.keys(ITEMS);save.unlockedChars=CHARACTERS.map(c=>c.id);
  save.selectedChar='kael';save.accLv=25;save.gold=69587;
  save.hpLv=20;save.dmgLv=20;save.pickLv=20;save.rateLv=20;save.spdLv=16;
  save.equip={weapon:'w_laser',shield:'sh_aegis',pet:'pet_treant',art1:'art_chronos',art2:'art_heart',art3:'art_crown'};
  renderStats();
  const html16=document.getElementById('stat-up-list').innerHTML;
  const crit16=calcStats().spdCrit;
  for(let k=0;k<4;k++) document.getElementById('stat-up-list').onclick({target:{closest:()=>({dataset:{up:'spd'},disabled:false})}});
  const crit20=calcStats().spdCrit;
  startGame();
  return {hasCapLock:html16.includes('is-cap'),spdLv:save.spdLv,crit16,crit20,runOverflow:G.p.spdOverflowCrit};
 })()`);
 assert.equal(spdRes.hasCapLock,false,'Move speed Lv.16 must not be locked by CAP');
 assert.equal(spdRes.spdLv,20,'Move speed must reach 20/20 MAX');
 assert.ok(spdRes.crit20>spdRes.crit16+0.02,'Overflow Move Speed must increase Crit Chance');
 assert.ok(spdRes.runOverflow>0.02,'startGame must apply spdOverflowCrit');

 // 2. Treant heals consistently out-of-combat AND in-combat with a moving Sanctuary Aura following the hero
 const trRes=e.run(`(()=>{
  save.unlockedLvls=[1,2,3];selectedLvlIdx=2;save.inv=Object.keys(ITEMS);
  save.equip={weapon:'w_pistol',shield:null,pet:'pet_treant',art1:null,art2:null,art3:null};
  save.itemUpgrades={pet_treant:{dmg:10,cool:10,hp:10}};
  startGame();G.spawnT=0;G.spawn=1e9;G.waveSpawnedCount=0;G.nextAirdropT=1e9;G.enemies=[];G.crates=[];G.pickups=[];
  G.p.maxHp=355;G.p.hp=60;G.p.regen=0;G.p.cd=1e9;G.p.speed=315;
  keys['KeyD']=true;
  const popups=[];let maxDist=0;
  for(let f=0;f<600;f++){
   G.waveProgressT=0;G.spawn=1e9;
   const n0=G.fx.length;update(1/60);
   for(let i=n0;i<G.fx.length;i++) if(G.fx[i]&&G.fx[i].type==='dmg'&&String(G.fx[i].txt).includes('💚')) popups.push(G.fx[i].txt);
   const aura=G.fx.find(x=>x.type==='sanctuaryGrove');
   if(aura) maxDist=Math.max(maxDist,Math.hypot(aura.x-G.p.x,aura.y-G.p.y));
  }
  keys['KeyD']=false;
  return {healed:Math.round(G.p.hp-60),popups,maxDist};
 })()`);
 assert.ok(trRes.healed>=140,`Lv10 Treant must heal >=140 HP in 10s out of combat, got ${trRes.healed}`);
 assert.ok(trRes.maxDist<=5,`Treant Sanctuary Aura must follow moving hero, maxDist=${trRes.maxDist}`);
 assert.equal([...new Set(trRes.popups)].length,1,`Treant heal numbers must stay consistent, got ${JSON.stringify(trRes.popups)}`);

 // 3. Patient Zero 2-Stage Apotheosis Rebirth & Final Cutscene lifecycle + canvas stack check
 const pzRes=e.run(`(()=>{
  save.unlockedLvls=[1,2,3];selectedLvlIdx=2;save.inv=Object.keys(ITEMS);save.equip={weapon:'w_pistol'};
  startGame();G.spawnT=0;G.spawn=1e9;G.wave=50;G.waveSpawnedCount=9999;G.enemies=[];G.p.cd=1e9;
  spawnPatientZeroBoss();
  const b=G.enemies.find(x=>x.isBoss);
  b.spawnState='active';b.invulnerable=false;
  const s1Hp=b.maxHp;
  b.hp=50;hurt(b,500);
  const inRebirth=(b.spawnState==='apotheosis_rebirth'&&!b.dead&&b.invulnerable===true);
  const endingDuringRebirth=isEndingCutsceneOpen();
  for(let f=0;f<180;f++) update(1/60);
  const after={spawnState:b.spawnState,phase2Form:b.phase2Form,hp:b.hp,maxHp:b.maxHp,invuln:b.invulnerable};
  b.hp=50;hurt(b,500);
  return {s1Hp,inRebirth,endingDuringRebirth,after,deadS2:b.dead,cleared:!!G.chapterClearedPending,noBossIntercept:!_PET_INTERCEPT_TYPES.has('apocalypse_orb')&&!_PET_INTERCEPT_TYPES.has('abomination')};
 })()`);
 assert.equal(pzRes.inRebirth,true,'Patient Zero Stage 1 defeat must trigger apotheosis_rebirth');
 assert.equal(pzRes.endingDuringRebirth,false,'Ending cutscene must not open during Stage 2 rebirth');
 assert.equal(pzRes.after.phase2Form,true,'Patient Zero must enter Stage 2 Apotheosis after rebirth');
 assert.equal(pzRes.after.invuln,false,'Patient Zero must become targetable after rebirth');
 assert.ok(pzRes.after.hp>=pzRes.after.maxHp*0.95 && pzRes.after.maxHp>pzRes.s1Hp,'Stage 2 must grant a higher full HP bar');
 assert.equal(pzRes.deadS2,true,'Stage 2 defeat must kill Patient Zero');
 assert.equal(pzRes.cleared,true,'Stage 2 defeat must trigger Chapter 3 victory/ending');
 assert.equal(pzRes.noBossIntercept,true,'Boss signature projectiles must not be deleted by pet body-block');
}
async function testChapter1BossRework(){
 const e=await fresh();
 // 1. Airborne leaping bosses (jumpY > 24) must not deal ground body-contact damage while mid-air
 const airRes=e.run(`(()=>{
  selectedLvlIdx=0;save.equip={weapon:'w_pistol',shield:null,pet:null};startGame();
  G.spawn=1e9;G.waveSpawnedCount=9999;G.enemies=[];G.p.cd=1e9;G.p.inv=0;G.p.hp=200;G.p.maxHp=200;
  spawnGravediggerBoss(false);
  const b=G.enemies.find(x=>x.isBoss);
  b.spawnState='active';b.invulnerable=false;b.action='leap_air';b.actionT=0.3;b.actionMaxT=0.42;
  b.leapStartX=G.p.x;b.leapStartY=G.p.y;b.leapTargetX=G.p.x;b.leapTargetY=G.p.y;
  b.x=G.p.x;b.y=G.p.y;b.jumpY=80;
  update(1/60);
  return 200-G.p.hp;
 })()`);
 assert.equal(airRes,0,'Mid-air leaping boss (jumpY>24) must not deal ground contact damage');

 // 2. All 3 Chapter 1 bosses must actively punish mindless back-and-forth walking (previously 0 dmg on Gravedigger/Abomination)
 for(const [kind,wave,spawner] of [['gravedigger',10,'spawnGravediggerBoss(false)'],['abomination',20,'spawnAbominationBoss()'],['rat_king',30,'spawnRatKingBoss()']]){
  const res=e.run(`(()=>{
   selectedLvlIdx=0;save.inv=Object.keys(ITEMS);save.hpLv=5;save.spdLv=5;
   save.equip={weapon:'w_pistol',shield:null,pet:null};startGame();
   G.nextAirdropT=1e9;G.spawn=1e9;G.wave=${wave};G.waveSpawnedCount=9999;G.enemies=[];G.bossShockwaves=[];
   G.p.maxHp=99999;G.p.hp=99999;G.p.cd=1e9;
   ${spawner};
   const b=G.enemies.find(x=>x.isBoss);b.spawnState='active';b.invulnerable=false;
   let dmg=0,hits=0,hadToxicNova=false;
   for(let f=0;f<15*60;f++){
    const t=f/60,a=G.bossArena;
    const tx=a.cx+Math.sin(t*1.5)*240,ty=a.cy+140;
    const dx=tx-G.p.x,dy=ty-G.p.y,d=Math.hypot(dx,dy)||1;
    keys.KeyD=dx/d>0.2;keys.KeyA=dx/d<-0.2;keys.KeyS=dy/d>0.2;keys.KeyW=dy/d<-0.2;
    const hp0=G.p.hp;update(1/60);
    if(G.p.hp<hp0){dmg+=hp0-G.p.hp;hits++;}
    if(G.bossShockwaves.some(s=>s.type==='chitin_toxic_nova')) hadToxicNova=true;
   }
   keys.KeyD=keys.KeyA=keys.KeyS=keys.KeyW=false;
   return {dmg:Math.round(dmg),hits,hadToxicNova};
  })()`);
  assert.ok(res.hits>=4 && res.dmg>=120,`${kind} must punish mindless back-and-forth walking (>=4 hits & >=120 dmg in 15s), got ${JSON.stringify(res)}`);
  assert.equal(res.hadToxicNova,false,`${kind} (Ch1) must not spawn undodgeable chitin_toxic_nova`);
 }
}
async function testChapter2BossRework(){
 const e=await fresh();
 // 1. Airborne leaping Toxic Slime (negative jumpY) must not deal ground body-contact damage mid-air
 const slimeAir=e.run(`(()=>{
  selectedLvlIdx=1;save.unlockedLvls=[1,2,3];save.equip={weapon:'w_pistol',shield:null,pet:null};startGame();
  G.spawn=1e9;G.waveSpawnedCount=9999;G.enemies=[];G.p.cd=1e9;G.p.inv=0;G.p.hp=300;G.p.maxHp=300;
  spawnSlimeBoss();
  const b=G.enemies.find(x=>x.isBoss);
  b.spawnState='active';b.invulnerable=false;b.action='slam_air';b.actionT=0.22;b.jumpDur=0.44;
  b.jumpStartX=G.p.x;b.jumpStartY=G.p.y;b.jumpTargetX=G.p.x;b.jumpTargetY=G.p.y;
  b.x=G.p.x;b.y=G.p.y;b.jumpY=-68;
  update(1/60);
  return 300-G.p.hp;
 })()`);
 assert.equal(slimeAir,0,'Mid-air Toxic Slime (negative jumpY) must not deal ground contact damage');

 // 2. All 4 Chapter 2 bosses punish mindless back-and-forth walking & Toxic Slime avoids undodgeable chitin_toxic_nova
 for(const [kind,wave,spawner] of [['broodmother',10,'spawnBroodmotherBoss()'],['toxic_slime',20,'spawnSlimeBoss()'],['treant',30,'spawnTreantBoss()'],['kraken',40,'spawnKrakenBoss()']]){
  const res=e.run(`(()=>{
   selectedLvlIdx=1;save.unlockedLvls=[1,2,3];save.inv=Object.keys(ITEMS);save.hpLv=10;save.spdLv=10;
   save.equip={weapon:'w_pistol',shield:null,pet:null};startGame();
   G.nextAirdropT=1e9;G.spawn=1e9;G.wave=${wave};G.waveSpawnedCount=9999;G.enemies=[];G.bossShockwaves=[];
   G.p.maxHp=99999;G.p.hp=99999;G.p.cd=1e9;
   ${spawner};
   const b=G.enemies.find(x=>x.isBoss);b.spawnState='active';b.invulnerable=false;
   let dmg=0,hits=0,hadToxicNova=false;
   for(let f=0;f<15*60;f++){
    const t=f/60,a=G.bossArena;
    const tx=a.cx+Math.sin(t*1.5)*250,ty=a.cy+145;
    const dx=tx-G.p.x,dy=ty-G.p.y,d=Math.hypot(dx,dy)||1;
    keys.KeyD=dx/d>0.2;keys.KeyA=dx/d<-0.2;keys.KeyS=dy/d>0.2;keys.KeyW=dy/d<-0.2;
    const hp0=G.p.hp;update(1/60);
    if(G.p.hp<hp0){dmg+=hp0-G.p.hp;hits++;}
    if(G.bossShockwaves.some(s=>s.type==='chitin_toxic_nova')) hadToxicNova=true;
   }
   keys.KeyD=keys.KeyA=keys.KeyS=keys.KeyW=false;
   return {dmg:Math.round(dmg),hits,hadToxicNova};
  })()`);
  assert.ok(res.hits>=4 && res.dmg>=150,`${kind} must punish mindless back-and-forth walking (>=4 hits & >=150 dmg in 15s), got ${JSON.stringify(res)}`);
  assert.equal(res.hadToxicNova,false,`${kind} (Ch2) must not spawn undodgeable chitin_toxic_nova`);
 }
}
async function testChapter3BossRework(){
 const e=await fresh();
 // 1. Mid-air Patient Zero (crimson_leap_air) must not deal ground body-contact damage even near takeoff/landing
 const pzAir=e.run(`(()=>{
  selectedLvlIdx=2;save.unlockedLvls=[1,2,3];save.equip={weapon:'w_pistol',shield:null,pet:null};startGame();
  G.spawn=1e9;G.waveSpawnedCount=9999;G.enemies=[];G.p.cd=1e9;G.p.inv=0;G.p.hp=500;G.p.maxHp=500;
  spawnPatientZeroBoss();
  const b=G.enemies.find(x=>x.isBoss);
  b.spawnState='active';b.invulnerable=false;b.action='crimson_leap_air';b.actionT=0.35;b.actionMaxT=0.40;
  b.leapStartX=G.p.x;b.leapStartY=G.p.y;b.leapTargetX=G.p.x;b.leapTargetY=G.p.y;
  b.x=G.p.x;b.y=G.p.y;b.jumpY=10;
  update(1/60);
  return 500-G.p.hp;
 })()`);
 assert.equal(pzAir,0,'Mid-air Patient Zero (crimson_leap_air) must not deal ground contact damage');

 // 2. Regular Ch3 bunker mobs & summoned boss adds must NEVER hit harder than Ch3 bosses (preventing W1-W5 mob brick wall)
 const mobDmgCheck=e.run(`(()=>{
  selectedLvlIdx=2;save.unlockedLvls=[1,2,3];save.equip={weapon:'w_pistol',shield:null,pet:null};startGame();
  G.spawnT=0;G.wave=5;G.spawn=1e9;G.waveSpawnedCount=0;G.enemies=[];G.p.cd=1e9;G.p.inv=0;G.p.armor=0.25;G.p.hp=500;G.p.maxHp=500;G.p.shield=0;
  spawn(CONFIG.enemies.bunker_servo_hound,0,0,{x:G.p.x,y:G.p.y});
  G.enemies[0].x=G.p.x;G.enemies[0].y=G.p.y;
  update(1/60);
  const w5Hound=Math.round(500-G.p.hp);
  G.wave=50;G.waveSpawnedCount=0;G.enemies=[];G.p.inv=0;G.p.armor=0.35;G.p.hp=500;G.p.maxHp=500;G.p.shield=0;
  spawn(CONFIG.enemies.bunker_bio_brute,0,0,{x:G.p.x,y:G.p.y});
  G.enemies[0].x=G.p.x;G.enemies[0].y=G.p.y;
  update(1/60);
  const w50Brute=Math.round(500-G.p.hp);
  G.enemies=[];G.p.inv=0;G.p.hp=500;G.p.shield=0;
  spawnPatientZeroBoss();
  const b=G.enemies.find(x=>x.isBoss);b.spawnState='active';b.x=G.p.x+400;b.y=G.p.y+400;
  spawnBossBunkerAdds(G,b,['bunker_saw_bot'],0.35,3,'#ef4444');
  const add=G.enemies.find(x=>x.isBossAdd);add.x=G.p.x;add.y=G.p.y;
  update(1/60);
  const w50Add=Math.round(500-G.p.hp);
  return {w5Hound,w50Brute,w50Add};
 })()`);
 assert.ok(mobDmgCheck.w5Hound>0 && mobDmgCheck.w5Hound<=50,`Ch3 W5 Servo-Hound must be survivable in 4★ gear (<=50 dmg), got ${mobDmgCheck.w5Hound}`);
 assert.ok(mobDmgCheck.w50Brute>0 && mobDmgCheck.w50Brute<=85,`Ch3 W50 Bio-Brute must not out-damage W50 boss (<=85 dmg), got ${mobDmgCheck.w50Brute}`);
 assert.ok(mobDmgCheck.w50Add>0 && mobDmgCheck.w50Add<=75,`Summoned Ch3 boss add must deal scaled damage (<=75 dmg at W50), got ${mobDmgCheck.w50Add}`);

 // 3. All 5 Chapter 3 bosses punish mindless walking AND lazy circling (esp. Chitin Reaper!), spawn 0 chitin_toxic_nova, and stay <=115 max single hit
 for(const [kind,wave,spawner] of [
  ['cyber_cerberus',10,'spawnCyberCerberusBoss()'],
  ['bio_butcher',20,'spawnBioButcherBoss()'],
  ['chitin_reaper',30,'spawnChitinReaperBoss()'],
  ['neuro_overmind',40,'spawnNeuroOvermindBoss()'],
  ['patient_zero',50,'spawnPatientZeroBoss()']
 ]){
  for(const mode of ['backforth','circle']){
   const res=e.run(`(()=>{
    selectedLvlIdx=2;save.unlockedLvls=[1,2,3];save.inv=Object.keys(ITEMS);save.hpLv=20;save.spdLv=20;
    save.equip={weapon:'w_pistol',shield:null,pet:null};startGame();
    G.nextAirdropT=1e9;G.spawn=1e9;G.wave=${wave};G.waveSpawnedCount=9999;G.enemies=[];G.bossShockwaves=[];
    G.p.maxHp=99999;G.p.hp=99999;G.p.armor=0.38;G.p.cd=1e9;
    ${spawner};
    const b=G.enemies.find(x=>x.isBoss);b.spawnState='active';b.invulnerable=false;
    let dmg=0,hits=0,maxHit=0,hadToxicNova=false;
    for(let f=0;f<20*60;f++){
     const t=f/60,a=G.bossArena;
     let tx,ty;
     if('${mode}'==='circle'){
      const ang=t*1.35,rad=(a.rad||a.size/2)-45;
      tx=a.cx+Math.cos(ang)*rad*0.78;ty=a.cy+Math.sin(ang)*rad*0.78;
     } else {
      tx=a.cx+Math.sin(t*1.5)*220;ty=a.cy+120;
     }
     const dx=tx-G.p.x,dy=ty-G.p.y,d=Math.hypot(dx,dy)||1;
     keys.KeyD=dx/d>0.2;keys.KeyA=dx/d<-0.2;keys.KeyS=dy/d>0.2;keys.KeyW=dy/d<-0.2;
     const hp0=G.p.hp;update(1/60);
     if(G.p.hp<hp0){const lost=hp0-G.p.hp;dmg+=lost;hits++;if(lost>maxHit)maxHit=lost;}
     if(G.bossShockwaves.some(s=>s.type==='chitin_toxic_nova')) hadToxicNova=true;
    }
    keys.KeyD=keys.KeyA=keys.KeyS=keys.KeyW=false;
    return {dmg:Math.round(dmg),hits,maxHit:Math.round(maxHit),hadToxicNova};
   })()`);
   assert.ok(res.hits>=4 && res.dmg>=240,`${kind} (${mode}) must punish lazy movement (>=4 hits & >=240 dmg in 20s), got ${JSON.stringify(res)}`);
   assert.equal(res.hadToxicNova,false,`${kind} (Ch3) must not spawn undodgeable chitin_toxic_nova`);
   assert.ok(res.maxHit<=115,`${kind} (${mode}) single-hit damage must be calibrated (<=115 on 0.38 armor), got ${res.maxHit}`);
  }
 }
}
(async()=>{for(const test of [testFrameTransitions,testRevive,testDamageAndStats,testEconomyAndRarity,testSecondaryAndWaves,testGroundDamageAndHealing,testEvolutionSlots,testCadenceAndRefund,testAdaptiveDifficultyAndFixes,testPlaytestAuditFixes,testTesterFeedbackFixes,testAccountXpAndUnlocks,testEndingCutscene,testFreshStartAndGiveAll,testSpeedTreantAndBossOverhaul,testChapter1BossRework,testChapter2BossRework,testChapter3BossRework]){await test();console.log('PASS '+test.name);}})().catch(e=>{console.error(e);process.exitCode=1;});

