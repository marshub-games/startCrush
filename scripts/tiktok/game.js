// TikTok entry for Cocos 3.8.8. Installed by prepare-tiktok.cjs after each export.
(function (root) {
    'use strict';
    var api = (root.TTMinis && root.TTMinis.game) || root.tt || root.wx;
    var boot = root.__colorCrushBoot = { stage: 'platform', ready: false, error: null };
    var timer;
    function stage(name) {
        boot.stage = name;
        console.log('[ColorCrush boot] ' + name);
    }
    function fail(error) {
        if (boot.error || boot.ready) return;
        clearTimeout(timer);
        boot.error = String(error && error.message || error);
        console.error('[ColorCrush boot] ' + boot.stage + ': ' + boot.error);
        if (api && typeof api.showModal === 'function') {
            try {
                api.showModal({ title: 'Unable to start', showCancel: false,
                    content: 'Please reopen the game. If this continues, report this startup step: ' + boot.stage });
            } catch (_) { /* Keep the original startup error in the console. */ }
        }
    }
    try {
        if (!api) throw new Error('TikTok game API is unavailable');
        // Older hosts may expose tt without the WeChat compatibility globals.
        if (!root.wx) root.wx = api;
        if (!root.GameGlobal) root.GameGlobal = root;
        if (!root.window) root.window = root;
        if (!root.WXWebAssembly) root.WXWebAssembly = root.TTWebAssembly || root.WebAssembly;
        if (!root.requestAnimationFrame && typeof root.GameGlobal.requestAnimationFrame === 'function') {
            root.requestAnimationFrame = root.GameGlobal.requestAnimationFrame.bind(root.GameGlobal);
        }
        if (!root.cancelAnimationFrame && typeof root.GameGlobal.cancelAnimationFrame === 'function') {
            root.cancelAnimationFrame = root.GameGlobal.cancelAnimationFrame.bind(root.GameGlobal);
        }
        if (!root.requestAnimationFrame || !root.cancelAnimationFrame) {
            root.requestAnimationFrame = function (callback) { return setTimeout(function () { callback(Date.now()); }, 16); };
            root.cancelAnimationFrame = function (id) { clearTimeout(id); };
        }
        if (typeof root.GameGlobal.requestAnimationFrame !== 'function') {
            root.GameGlobal.requestAnimationFrame = root.requestAnimationFrame;
        }
        if (typeof root.GameGlobal.cancelAnimationFrame !== 'function') {
            root.GameGlobal.cancelAnimationFrame = root.cancelAnimationFrame;
        }
        root.__wxRequire = require;
        timer = setTimeout(function () { fail(new Error('Startup timed out')); }, 60000);
        // A timer does not depend on the host starting its animation-frame loop first.
        setTimeout(function () {
            Promise.resolve().then(function () {
                stage('adapter');
                require('./web-adapter');
                require('./src/polyfills.bundle.js');
                require('./src/system.bundle.js');
                stage('modules');
                System.warmup({
                    importMap: require('./src/import-map.js').default,
                    importMapUrl: 'src/import-map.js',
                    defaultHandler: function (url) { require('.' + url); },
                    handlers: {
                        'plugin:': function (url) { requirePlugin(url); },
                        'project:': function (url) { require(url); },
                    },
                });
                return System.import('./application.js');
            }).then(function (module) {
                var application = new module.Application();
                stage('engine');
                return System.import('cc').then(function (cc) {
                    // Avoid allocating a separate splash GL context and MSAA buffers.
                    cc.macro.ENABLE_WEBGL_ANTIALIAS = false;
                    require('./engine-adapter');
                    application.init(cc);
                    stage('scene');
                    return application.start();
                });
            }).then(function () {
                clearTimeout(timer);
                boot.ready = true;
                stage('running');
            }).catch(fail);
        }, 0);
    } catch (error) { fail(error); }
})(globalThis);
