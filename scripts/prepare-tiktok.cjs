// Run after Creator exports build-tiktok.json. Preserve the original Cocos source assets.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const project = path.resolve(__dirname, '..');
const root = path.join(project, 'build', 'tiktok');
const realRoot = fs.realpathSync(root);
assert.equal(realRoot.toLowerCase(), root.toLowerCase(), 'Unexpected build path');
const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const write = (name, data) => fs.writeFileSync(path.join(root, name), JSON.stringify(data, null, 2) + '\n');
const settings = read('src/settings.json');
const platform = settings.engine.platform;
assert.ok(['wechatgame', 'bytedance-mini-game'].includes(platform), `Unsupported export platform: ${platform}`);
// The compatibility bootstrap is for the WeChat adapter only. ByteDance exports
// already have their own tt adapter and must retain their matching entry script.
if (platform === 'wechatgame') {
    fs.copyFileSync(path.join(__dirname, 'tiktok', 'game.js'), path.join(root, 'game.js'));
}
const original = path.join(root, 'assets', 'resources');
const subpackage = path.join(root, 'subpackages', 'resources');
assert.ok(original.startsWith(root + path.sep) && subpackage.startsWith(root + path.sep));
if (fs.existsSync(original)) {
    assert.equal(fs.realpathSync(original).toLowerCase(), original.toLowerCase(), 'Unexpected resources path');
    assert.ok(!fs.existsSync(subpackage), 'Rebuild into a clean export before replacing an existing subpackage');
    fs.mkdirSync(path.dirname(subpackage), { recursive: true });
    fs.renameSync(original, subpackage);
}
assert.ok(fs.existsSync(path.join(subpackage, 'index.js')), 'Missing Cocos bundle entry');
assert.ok(fs.existsSync(path.join(subpackage, 'config.json')), 'Missing Cocos bundle config');
fs.writeFileSync(path.join(subpackage, 'game.js'), "require('./index.js');\n");
const game = read('game.json');
game.subpackages = [
    ...(game.subpackages || game.subPackages || []).filter(item => item.name !== 'resources'),
    { name: 'resources', root: 'subpackages/resources', main: 'game.js' },
];
delete game.subPackages;
write('game.json', game);
settings.assets.subpackages = [...new Set([...(settings.assets.subpackages || []), 'resources'])];
write('src/settings.json', settings);
write('project.config.json', {
    ...read('project.config.json'),
    appid: '7716721615031961606', projectname: 'start crush', compileType: 'game',
    description: 'Match connected colors, clear the board, and earn one-time revisit rewards.',
});
const files = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(file => {
    const full = path.join(dir, file.name);
    return file.isDirectory() ? files(full) : [{ path: path.relative(root, full).replaceAll('\\', '/'), bytes: fs.statSync(full).size }];
});
const list = files(root);
const total = list.reduce((n, f) => n + f.bytes, 0);
const packageRoots = game.subpackages.map(item => item.root.replace(/\/$/, '') + '/');
const main = list.filter(f => !packageRoots.some(prefix => f.path.startsWith(prefix))).reduce((n, f) => n + f.bytes, 0);
assert.ok(main <= 4 * 1024 * 1024, 'Main package exceeds 4 MiB');
assert.ok(total <= 30 * 1024 * 1024, 'Total package exceeds 30 MiB');
const report = { gameId: '7716721615031961606', directory: root, platform, mainBytes: main,
    resourceSubpackageBytes: list.filter(f => f.path.startsWith('subpackages/resources/')).reduce((n, f) => n + f.bytes, 0),
    totalBytes: total, files: list.length };
fs.writeFileSync(path.join(project, 'validation', 'tiktok-package.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
