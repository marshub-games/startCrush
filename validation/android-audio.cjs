const { open } = require('./cdp.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const report = [];
(async () => {
    const p = await open();
    try {
        await p.goto('http://127.0.0.1:8123'); await p.delay(1500);
        await p.evaluate(`(async()=>{
            window.cc=await System.import('cc');
            window.controller=cc.director.getScene().getChildByName('Canvas').getComponent('ColorCrush');
            window.originalLoad=controller.load.bind(controller);
            return true;
        })()`);
        for (const mode of ['failed', 'never-completes']) {
            const state = await p.evaluate(`(async()=>{
                controller.onDestroy(); controller.stopped=false; controller.current=undefined;
                controller.clips.clear();
                controller.load=(path,type)=>path.startsWith('audio/')
                    ? (${JSON.stringify(mode)}==='failed' ? Promise.reject(new Error('Simulated unsupported audio decoder')) : new Promise(()=>{}))
                    : originalLoad(path,type);
                const result=await Promise.race([controller.start().then(()=>true),new Promise(resolve=>setTimeout(()=>resolve(false),5000))]);
                return {finished:result,scene:controller.current?.key,clips:controller.clips.size};
            })()`);
            assert.deepEqual(state, { finished: true, scene: 'MainMenu', clips: 0 });
            await p.delay(1300); await p.click(240, 540); await p.delay(400);
            assert.equal(await p.evaluate('controller.current.key'), 'Game');
            assert.equal(await p.evaluate('controller.current.grid.flat().filter(Boolean).length'), 100);
            report.push({ name: `Game remains playable when audio is ${mode}`, result: 'PASS' });
            console.log('PASS', report.at(-1).name);
        }
        assert.deepEqual(p.errors, []);
    } finally {
        await p.close(); fs.writeFileSync(__dirname + '/android-audio-results.json', JSON.stringify(report, null, 2) + '\n');
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
