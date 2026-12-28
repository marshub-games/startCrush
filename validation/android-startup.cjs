const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const entry = fs.readFileSync(path.join(root, 'scripts/tiktok/game.js'), 'utf8');
const adapter = fs.readFileSync(path.join(root, 'build/tiktok/web-adapter.js'), 'utf8');
const report = [];
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function boot({ platform = 'android', namespace = 'tt', stalledRAF = false, failModule } = {}) {
    const calls = [], errors = [], dialogs = [], cache = new Map();
    let started = 0;
    const api = {
        getSystemInfoSync: () => ({ platform, screenWidth: 360, screenHeight: 640,
            windowWidth: 360, windowHeight: 640, devicePixelRatio: 2, system: 'Android 7.0', language: 'en', version: '44.0.0' }),
        createCanvas: () => ({ width: 360, height: 640, getContext: () => ({}) }),
        createImage: () => ({}),
        getFileSystemManager: () => ({}), env: { USER_DATA_PATH: '/user' },
        getStorageInfoSync: () => ({ keys: [] }), getStorageSync: () => null,
        onTouchStart() {}, onTouchMove() {}, onTouchEnd() {}, onTouchCancel() {},
        onShow() {}, onHide() {}, onNetworkStatusChange() {}, onAccelerometerChange() {},
        showModal: options => dialogs.push(options),
    };
    const context = { setTimeout, clearTimeout, console: { log() {}, warn() {}, error: (...args) => errors.push(args.join(' ')) } };
    if (namespace === 'TTMinis') context.TTMinis = { game: api }; else context[namespace] = api;
    if (stalledRAF) {
        context.GameGlobal = { requestAnimationFrame: () => 1, cancelAnimationFrame() {} };
        context.requestAnimationFrame = context.GameGlobal.requestAnimationFrame;
        context.cancelAnimationFrame = context.GameGlobal.cancelAnimationFrame;
    }
    const engine = { macro: { ENABLE_WEBGL_ANTIALIAS: true } };
    context.System = {
        warmup(options) { assert.ok(options.importMap); },
        async import(id) {
            calls.push(id);
            if (id === failModule) throw Error('Simulated engine load failure');
            if (id === 'cc') return engine;
            return { Application: class {
                init(cc) { assert.equal(cc, engine); }
                async start() { started++; }
            } };
        },
    };
    vm.createContext(context);
    context.require = id => {
        calls.push(id);
        if (id === failModule) throw Error('Simulated adapter load failure');
        if (id === './web-adapter') {
            if (!cache.has(id)) {
                cache.set(id, {});
                vm.runInContext('(function(require,module,exports){' + adapter + '\n})', context)(context.require, { exports: {} }, {});
            }
            return cache.get(id);
        }
        if (id === './src/import-map.js') return { default: {} };
        if (['./src/polyfills.bundle.js', './src/system.bundle.js', './engine-adapter'].includes(id)) return {};
        throw Error('Unexpected module: ' + id);
    };
    vm.runInContext(entry, context);
    for (let i = 0; i < 40 && !context.__colorCrushBoot.ready && !context.__colorCrushBoot.error; i++) await delay(5);
    return { context, calls, errors, dialogs, started, engine };
}

async function check(name, fn) { await fn(); report.push({ name, result: 'PASS' }); console.log('PASS', name); }
(async () => {
    await check('Original Android entry crashes before adapter when GameGlobal is missing', () => {
        const old = fs.readFileSync(path.join(root, 'build/wechatgame/game.js'), 'utf8');
        assert.throws(() => vm.runInNewContext(old, { wx: { getSystemInfoSync: () => ({ platform: 'android' }) } }), /GameGlobal is not defined/);
    });
    for (const scenario of [
        { namespace: 'tt' }, { namespace: 'TTMinis' }, { namespace: 'wx' },
        { namespace: 'tt', stalledRAF: true }, { namespace: 'tt', platform: 'ios' },
    ]) {
        await check('Actual Cocos adapter boots with ' + JSON.stringify(scenario), async () => {
            const r = await boot(scenario);
            assert.deepEqual(r.errors, []); assert.equal(r.context.__colorCrushBoot.ready, true);
            assert.equal(r.started, 1); assert.equal(r.engine.macro.ENABLE_WEBGL_ANTIALIAS, false);
            assert.equal(r.calls.some(id => id.includes('first-screen')), false);
            assert.ok(r.context.window); assert.ok(r.context.GameGlobal);
        });
    }
    await check('Entry exceptions are reported with the failing startup stage', async () => {
        for (const [failModule, stage] of [['./web-adapter', 'adapter'], ['cc', 'engine']]) {
            const r = await boot({ failModule });
            assert.equal(r.started, 0); assert.equal(r.context.__colorCrushBoot.stage, stage);
            assert.equal(r.errors.length, 1); assert.equal(r.dialogs.length, 1);
        }
    });
    fs.writeFileSync(path.join(__dirname, 'android-startup-results.json'), JSON.stringify(report, null, 2) + '\n');
})().catch(error => { console.error(error); process.exitCode = 1; });
