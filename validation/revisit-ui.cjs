const { open } = require('./cdp.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const key = 'color-crush.revisit-rewards.v1';
const report = [];
const pass = name => { console.log('PASS', name); report.push({ name, result: 'PASS' }); };
(async () => {
    const p = await open();
    const boot = async () => {
        await p.goto('http://127.0.0.1:8123'); await p.delay(1000);
        await p.evaluate(`(async()=>{window.cc=await System.import('cc');window.controller=cc.director.getScene().getChildByName('Canvas').getComponent('ColorCrush');return true;})()`);
    };
    const state = () => p.evaluate(`JSON.parse(localStorage.getItem('${key}'))`);
    try {
        await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `
            window.mission={shortcut:false,sidebar:false,starts:0,shows:[]};
            window.TTMinis={game:{
                canIUse:()=>true,
                addShortcut:({success})=>{mission.starts++;success();},
                startEntranceMission:({success})=>{mission.starts++;success();},
                getShortcutMissionReward:({success})=>success({canReceiveReward:mission.shortcut}),
                getEntranceMissionReward:({success})=>success({canReceiveReward:mission.sidebar}),
                onShow:fn=>mission.shows.push(fn),offShow:fn=>mission.shows=mission.shows.filter(x=>x!==fn)
            }};
            window.resumeMission=()=>mission.shows.forEach(fn=>fn());
        ` });
        await boot(); await p.evaluate(`localStorage.removeItem('${key}');true`); await boot();
        assert.equal(await state(), null);
        await p.screenshot('revisit-menu.png');
        // A release over a new button must not activate it without its own press.
        await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 130, y: 652 }] });
        assert.equal(await p.evaluate('controller.current.modal.length'), 0);
        await p.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 20, y: 450 }] });
        await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        assert.equal(await p.evaluate('controller.current.modal.length'), 0);
        await p.click(130, 652);
        assert.ok(await p.evaluate('controller.current.modal.length') > 0);
        await p.screenshot('revisit-shortcut-guide.png');
        await p.click(240, 540); await p.delay(250);
        assert.equal(await p.evaluate('controller.current.key'), 'MainMenu');
        await p.click(240, 506); await p.delay(100);
        assert.equal(await p.evaluate('mission.starts'), 1); assert.equal(await state(), null);
        await p.click(240, 579); assert.equal(await state(), null);
        pass('Home cards, release/cancel behavior, modal blocks PLAY, actions alone give no reward');
        await p.evaluate('mission.shortcut=true;resumeMission();true'); await p.delay(100);
        assert.deepEqual(await state(), { version: 1, shortcut: true, sidebar: false, shuffle: 1, wildcard: 1 });
        await p.click(240, 506); await p.click(240, 579);
        assert.equal(await p.evaluate('mission.starts'), 1);
        await p.screenshot('revisit-shortcut-claimed.png');
        await p.click(418, 180); await p.click(350, 652);
        await p.screenshot('revisit-sidebar-guide.png');
        await p.click(240, 506); assert.equal(await p.evaluate('mission.starts'), 2);
        await p.click(418, 180); await p.click(240, 540); await p.delay(500);
        await p.evaluate('window.g=controller.current;mission.sidebar=true;resumeMission();true'); await p.delay(100);
        assert.deepEqual(await state(), { version: 1, shortcut: true, sidebar: true, shuffle: 2, wildcard: 2 });
        assert.equal(await p.evaluate('g.totalShuffleUses'), 5);
        assert.equal(await p.evaluate('g.totalWildcardUses'), 5);
        pass('Warm returns grant each mission once and update live game tool counts');
        await p.evaluate('g.shuffleUses=0;g.wildcardUses=0;g.updateShuffleButton();g.updateWildcardButton();true');
        await p.click(155, 120); await p.delay(700);
        await p.click(325, 120);
        const tile = await p.evaluate('(()=>{const b=g.grid.flat().find(Boolean);return {x:b.img.x,y:b.img.y};})()');
        await p.click(tile.x, tile.y); await p.delay(1300);
        assert.equal((await state()).shuffle, 1); assert.equal((await state()).wildcard, 1);
        await p.evaluate('g.restart();true');
        assert.equal(await p.evaluate('g.totalShuffleUses'), 4); assert.equal(await p.evaluate('g.totalWildcardUses'), 4);
        await boot();
        assert.equal((await state()).shuffle, 1); assert.equal((await state()).wildcard, 1);
        await p.evaluate('mission.shortcut=true;mission.sidebar=true;resumeMission();resumeMission();true');
        assert.equal((await state()).shuffle, 1); assert.equal((await state()).wildcard, 1);
        pass('Reward tools are usable, persist across restart/reload and never refill after claiming');
        await p.screenshot('revisit-menu-claimed.png');
        for (const [width, height] of [[360,640],[390,844],[800,480]]) {
            await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
            await p.delay(250);
            await p.evaluate(`controller.current.openReward('sidebar');true`);
            await p.screenshot(`revisit-${width}x${height}.png`);
            await p.evaluate('controller.current.closeReward();true');
        }
        assert.deepEqual(p.errors, []); pass('Responsive reward layouts and no browser errors');
        await p.evaluate(`localStorage.removeItem('${key}');true`);
    } finally {
        await p.close(); fs.writeFileSync(__dirname + '/revisit-ui-results.json', JSON.stringify(report, null, 2));
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
