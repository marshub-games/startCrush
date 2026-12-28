const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require(process.env.TYPESCRIPT_PATH || 'C:/ProgramData/cocos/editors/Creator/3.8.8/resources/app.asar.unpacked/node_modules/typescript');
const source = fs.readFileSync(__dirname + '/../assets/scripts/RevisitRewards.ts', 'utf8');
const exportsObject = {};
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText,
    { exports: exportsObject, require: () => ({ sys: {} }), setTimeout, clearTimeout });
const { RevisitRewards, REWARD_STORAGE_KEY } = exportsObject;
const report = [];
function setup() {
    let value = null, denied = false;
    const storage = { getItem: () => value, setItem: (_key, data) => { if (denied) throw Error('quota'); value = data; } };
    const eligible = { shortcut: false, sidebar: false };
    const calls = { shortcut: 0, sidebar: 0 };
    let onShow;
    const api = {
        canIUse: () => true,
        addShortcut: ({ success }) => success(), startEntranceMission: ({ success }) => success(),
        getShortcutMissionReward: ({ success }) => { calls.shortcut++; success({ canReceiveReward: eligible.shortcut }); },
        getEntranceMissionReward: ({ success }) => { calls.sidebar++; success({ canReceiveReward: eligible.sidebar }); },
        onShow: fn => { onShow = fn; }, offShow: fn => { if (onShow === fn) onShow = undefined; },
    };
    return { storage, api, eligible, calls, rewards: new RevisitRewards(storage, () => api, 20),
        deny: v => denied = v, corrupt: () => value = '{broken', resume: () => onShow?.(), hasListener: () => !!onShow };
}
async function test(name, fn) { await fn(); report.push({ name, result: 'PASS' }); console.log('PASS', name); }
(async () => {
    await test('Unsupported / partial capabilities never grant', async () => {
        const f = setup(); f.api.canIUse = name => name !== 'getShortcutMissionReward';
        assert.equal(f.rewards.supported('shortcut'), false);
        assert.equal(await f.rewards.begin('shortcut'), 'unavailable');
        assert.equal(f.rewards.supported('sidebar'), true);
        assert.equal(await new RevisitRewards(f.storage, () => undefined).check('sidebar'), 'unavailable');
    });
    await test('Action success and false eligibility do not grant', async () => {
        const f = setup();
        for (const kind of ['shortcut', 'sidebar']) assert.equal(await f.rewards.begin(kind), 'waiting');
        assert.equal(f.rewards.balance('shuffle'), 0);
        f.api.getShortcutMissionReward = ({ success }) => success({ canReceiveReward: 'true' });
        assert.equal(await f.rewards.check('shortcut'), 'waiting');
    });
    await test('Both missions are independently once-only across reload and repeated callbacks', async () => {
        const f = setup(); f.eligible.shortcut = f.eligible.sidebar = true;
        f.api.getShortcutMissionReward = ({ success }) => { success({ canReceiveReward: true }); success({ canReceiveReward: true }); };
        await Promise.all([f.rewards.check('shortcut'), f.rewards.check('shortcut'), f.rewards.check('sidebar')]);
        assert.equal(f.rewards.balance('shuffle'), 2); assert.equal(f.rewards.balance('wildcard'), 2);
        const reload = new RevisitRewards(f.storage, () => f.api);
        await reload.check('shortcut'); await reload.check('sidebar');
        assert.equal(reload.balance('shuffle'), 2);
        assert.equal(reload.consume('shuffle'), true); assert.equal(reload.consume('shuffle'), true);
        assert.equal(reload.consume('shuffle'), false);
        await reload.check('shortcut'); await reload.check('sidebar');
        assert.equal(reload.balance('shuffle'), 0); assert.equal(reload.balance('wildcard'), 2);
        assert.equal(JSON.parse(f.storage.getItem(REWARD_STORAGE_KEY)).sidebar, true);
    });
    await test('Concurrent asynchronous checks collapse to one request', async () => {
        const f = setup(); let callback;
        f.api.getShortcutMissionReward = ({ success }) => { f.calls.shortcut++; callback = success; };
        const a = f.rewards.check('shortcut'), b = f.rewards.check('shortcut');
        assert.equal(a, b); assert.equal(f.calls.shortcut, 1);
        callback({ canReceiveReward: true }); await a;
        assert.equal(f.rewards.balance('shuffle'), 1);
    });
    await test('Storage failure is retryable and never grants partial inventory', async () => {
        const f = setup(); f.eligible.shortcut = true; f.deny(true);
        assert.equal(await f.rewards.check('shortcut'), 'error');
        assert.equal(f.rewards.claimed('shortcut'), false); assert.equal(f.rewards.balance('shuffle'), 0);
        f.deny(false); assert.equal(await f.rewards.check('shortcut'), 'claimed');
        f.deny(true); assert.equal(f.rewards.consume('shuffle'), false); assert.equal(f.rewards.balance('shuffle'), 1);
        f.deny(false); f.corrupt(); assert.equal(await f.rewards.check('shortcut'), 'error');
    });
    await test('API fail, throw, timeout and late callbacks cannot grant', async () => {
        const f = setup();
        f.api.getShortcutMissionReward = ({ fail }) => fail(); assert.equal(await f.rewards.check('shortcut'), 'error');
        f.api.getShortcutMissionReward = () => { throw Error('API error'); }; assert.equal(await f.rewards.check('shortcut'), 'error');
        let late; f.api.getShortcutMissionReward = ({ success }) => { late = success; };
        assert.equal(await f.rewards.check('shortcut'), 'error'); late({ canReceiveReward: true });
        assert.equal(f.rewards.balance('shuffle'), 0);
    });
    await test('Startup, warm return and listener cleanup', async () => {
        const f = setup(); f.rewards.start(); await Promise.resolve(); await Promise.resolve();
        f.eligible.sidebar = true; f.resume(); await Promise.resolve(); await Promise.resolve();
        assert.equal(f.rewards.claimed('sidebar'), true); assert.equal(f.rewards.balance('wildcard'), 1);
        f.resume(); assert.equal(f.rewards.balance('wildcard'), 1);
        f.rewards.stop(); assert.equal(f.hasListener(), false);
    });
    fs.writeFileSync(__dirname + '/revisit-rewards-results.json', JSON.stringify(report, null, 2));
})().catch(error => { console.error(error); process.exitCode = 1; });
