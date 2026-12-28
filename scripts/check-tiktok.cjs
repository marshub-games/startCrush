// Prepare the export and validate both input and compiled package sizes before upload.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
require('./prepare-tiktok.cjs');
const project = path.resolve(__dirname, '..');
const entry = path.join(project, 'build/tiktok');
const output = path.join(project, 'temp', `tiktok-check-${Date.now()}`);
const reportPath = path.join(project, 'validation/tiktok-size-check.json');
const size = dir => fs.readdirSync(dir, { withFileTypes: true }).reduce((total, item) => {
    const file = path.join(dir, item.name);
    return total + (item.isDirectory() ? size(file) : fs.statSync(file).size);
}, 0);
const report = {
    checkedAt: new Date().toISOString(), status: 'checking',
    source: JSON.parse(fs.readFileSync(path.join(project, 'validation/tiktok-package.json'), 'utf8')),
    mainLimitBytes: 4 * 1024 * 1024, totalLimitBytes: 30 * 1024 * 1024,
};
(async () => {
    // The globally installed ttmg CLI owns its matching native compiler dependency.
    const cliModules = path.join(path.dirname(process.execPath), 'node_modules/@ttmg/cli/node_modules');
    const packer = require(require.resolve('ttmg-pack', { paths: [project, cliModules] }));
    await packer.buildPkgs({ entry, output, build: {
        pkgSizeLimit: report.totalLimitBytes, mainPkgSizeLimit: report.mainLimitBytes, enableOdr: false,
    } }, { lang: 'en-US' });
    const config = JSON.parse(fs.readFileSync(path.join(output, 'packageConfig.json'), 'utf8'));
    report.compiledPackages = Object.entries(config.packages).map(([name, item]) => ({
        name, independent: !!item.independent, bytes: size(path.join(output, name)),
    }));
    report.compiledTotalBytes = report.compiledPackages.reduce((sum, item) => sum + item.bytes, 0);
    for (const item of report.compiledPackages) {
        if (item.name === '__GAME__' || item.independent) {
            assert.ok(item.bytes <= report.mainLimitBytes, `Compiled ${item.name} is ${(item.bytes / 1048576).toFixed(2)} MiB; limit is 4 MiB`);
        }
    }
    assert.ok(report.compiledTotalBytes <= report.totalLimitBytes, 'Compiled total exceeds 30 MiB');
    report.status = 'passed';
    report.compileOutput = path.relative(project, output).replaceAll('\\', '/');
    console.log('PASS: source and compiled packages are within limits.');
})().catch(error => {
    report.status = 'failed'; report.error = String(error.message || error);
    console.error(error); process.exitCode = 1;
}).finally(() => {
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
});
