const {open}=require('./cdp.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const crypto=require('node:crypto');
const report=[];
const pass=(name,detail)=>{report.push({name,result:'PASS',detail});console.log('PASS',name,JSON.stringify(detail??''));};
(async()=>{
 const p=await open();
 try {
  await p.goto('http://127.0.0.1:8123'); await p.delay(2000);
  await p.evaluate(`(async()=>{window.cc=await System.import('cc');window.controller=cc.director.getScene().getChildByName('Canvas').getComponent('ColorCrush');return true;})()`);
  assert.equal(await p.evaluate('controller.current.key'),'MainMenu');
  await p.screenshot('cocos-menu-final.png');
  await p.click(240,540);await p.delay(500);
  assert.equal(await p.evaluate('controller.current.key'),'Game');
  await p.evaluate('window.g=controller.current;true');
  assert.equal(await p.evaluate('g.grid.flat().filter(Boolean).length'),100);
  pass('Menu Play click / 100-tile board');
  await p.screenshot('cocos-game-final.png');
  const group=await p.evaluate(`(()=>{for(let c=0;c<10;c++)for(let r=0;r<10;r++){const b=g.grid[c][r];const cells=g.findConnectedGroup(c,r,b.colorIndex);if(cells.length>=2&&cells.length<5)return {x:b.img.x,y:b.img.y,n:cells.length};}throw new Error('No suitable group');})()`);
  await p.click(group.x,group.y);await p.delay(1300);
  const after=await p.evaluate(`({score:g.score,count:g.grid.flat().filter(Boolean).length,processing:g.isProcessing,positions:g.grid.flatMap((col,c)=>col.flatMap((b,r)=>b?[{x:b.img.x,y:b.img.y,c,r}]:[]))})`);
  assert.equal(after.score,5*group.n**2);assert.equal(after.count,100-group.n);assert.equal(after.processing,false);
  for(const b of after.positions){assert.ok(Math.abs(b.x-(37+b.c*45))<.01);assert.ok(Math.abs(b.y-(331+b.r*45))<.01);}
  pass('Connected group score, elimination and gravity',{group:group.n,score:after.score});
  await p.click(325,120);assert.equal(await p.evaluate('g.wildcardMode'),true);
  const one=await p.evaluate('(()=>{const b=g.grid.flat().find(Boolean);return {x:b.img.x,y:b.img.y};})()');
  await p.click(one.x,one.y);await p.delay(1300);
  assert.deepEqual(await p.evaluate('({count:g.grid.flat().filter(Boolean).length,score:g.score,uses:g.wildcardUses,active:g.wildcardMode})'),{count:after.count-1,score:after.score,uses:2,active:false});
  pass('Wildcard removes one tile without score');
  const colors=await p.evaluate('g.grid.flat().filter(Boolean).map(b=>b.colorIndex).sort().join()');
  await p.click(155,120);await p.delay(700);
  assert.equal(await p.evaluate('g.shuffleUses'),2);assert.equal(await p.evaluate('g.isProcessing'),false);
  assert.equal(await p.evaluate('g.grid.flat().filter(Boolean).map(b=>b.colorIndex).sort().join()'),colors);
  pass('Shuffle preserves tiles and consumes one use');
  await p.evaluate('g.score=g.targetScore;g.checkLevelComplete();true');
  assert.equal(await p.evaluate('g.levelCompleteShown'),true);
  await p.screenshot('cocos-level-complete.png');
  await p.click(350,205);await p.delay(500);
  assert.deepEqual(await p.evaluate('({level:g.level,score:g.score,target:g.targetScore,count:g.grid.flat().filter(Boolean).length,shuffle:g.shuffleUses,wildcard:g.wildcardUses})'),{level:2,score:0,target:750,count:100,shuffle:2,wildcard:2});
  pass('Next level resets board/score, increases target, retains tool-use rule');
  await p.evaluate(`(()=>{for(let c=0;c<10;c++)for(let r=0;r<10;r++)g.grid[c][r].colorIndex=(c+r)%5;g.shuffleUses=0;g.wildcardUses=0;g.updateShuffleButton();g.updateWildcardButton();g.checkGameOver();return true;})()`);
  await p.delay(150);assert.equal(await p.evaluate('g.isProcessing'),true);
  assert.equal(await p.evaluate(`g.objects.some(o=>o.label?.string==='Game Over!')`),true);
  await p.screenshot('cocos-game-over.png');await p.click(240,480);await p.delay(400);
  assert.deepEqual(await p.evaluate('({level:g.level,score:g.score,shuffle:g.shuffleUses,wildcard:g.wildcardUses,count:g.grid.flat().filter(Boolean).length,processing:g.isProcessing})'),{level:1,score:0,shuffle:3,wildcard:3,count:100,processing:false});
  pass('No-move game over and tap restart');
  await p.evaluate(`(()=>{for(const col of g.grid)for(const b of col){b.img.destroy();b.highlight.destroy();b.star.destroy();b.starShadow.destroy();}g.grid=[];g.generateGrid();for(let c=0;c<10;c++)for(let r=0;r<10;r++){if(c===0||(c===1&&r>5)){const b=g.grid[c][r];for(const part of ['img','highlight','star','starShadow'])b[part].destroy();g.grid[c][r]=null;}}g.isProcessing=true;g.applyGravity(()=>g.shiftLeft(()=>g.isProcessing=false));return true;})()`);
  await p.delay(1800);
  assert.equal(await p.evaluate('g.grid[9].every(b=>b===null)'),true);
  assert.equal(await p.evaluate('g.grid[0].slice(0,4).every(b=>b===null)&&g.grid[0].slice(4).every(Boolean)'),true);
  assert.equal(await p.evaluate('g.grid[0][9].img.x===37&&g.grid[0][9].img.y===736'),true);
  pass('Empty-column left shift and sparse-column gravity');
  for(const [width,height] of [[390,844],[360,640],[800,480]]) {
   await p.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});await p.delay(500);
   await p.evaluate(`controller.show('MainMenu');true`);await p.delay(1700);
   const bounds=await p.evaluate(`(()=>{const r=document.querySelector('canvas').getBoundingClientRect(), v=cc.view.getViewportRect(), scale=r.width/document.querySelector('canvas').width;return {x:r.x+v.x*scale,y:r.y+(document.querySelector('canvas').height-v.y-v.height)*scale,w:v.width*scale,h:v.height*scale};})()`);
   assert.ok(Math.abs(bounds.w/bounds.h-.6)<.005,JSON.stringify(bounds));
   await p.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:bounds.x+bounds.w/2,y:bounds.y+bounds.h*540/800}]});
   await p.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await p.delay(400);
   assert.equal(await p.evaluate('controller.current.key'),'Game');
   await p.screenshot(`cocos-${width}x${height}.png`);
   pass(`Portrait fit and native touch at ${width}x${height}`,bounds);
  }
  assert.deepEqual(p.errors,[]);pass('No browser runtime errors');
  for(const file of ['bg.png','pageBg.png','logo.png','color-crush-cover.png']) {
   const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
   assert.equal(hash((process.env.COLOR_CRUSH_SOURCE || 'E:/GAME/start')+'/public/assets/'+file),hash((process.env.COLOR_CRUSH_TARGET || 'E:/GAME-cocos/startCrush')+'/assets/resources/images/'+file));
  }
  pass('Original PNG files are byte-identical');
 }finally{await p.close();fs.writeFileSync(__dirname+'/verification.json',JSON.stringify(report,null,2));}
})().catch(e=>{console.error(e);process.exitCode=1;});
