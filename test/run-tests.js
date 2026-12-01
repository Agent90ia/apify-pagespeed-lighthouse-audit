// Local test harness: runs the Actor 3 times on real public pages whose content is openly licensed
// (example.com = IANA reserved domain; Wikipedia = CC BY-SA 4.0; MDN = CC BY-SA 2.5), using the Apify SDK
// local storage emulation (no Apify account). Set CHROME_PATH (and LD_LIBRARY_PATH if libs are missing).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const cases = [
    { name: 'T1-example.com mobile performance (IANA reserved domain)', input: { urls: ['https://example.com'], strategy: 'mobile' }, ok: 1, failed: 0 },
    { name: 'T2-Wikipedia article desktop, 4 categories (CC BY-SA 4.0)', input: { urls: ['https://en.wikipedia.org/wiki/Web_performance'], strategy: 'desktop', categories: ['performance', 'accessibility', 'best-practices', 'seo'] }, ok: 1, failed: 0, cats: 4 },
    { name: 'T3-MDN page mobile+desktop (CC BY-SA 2.5) + private IP + dead host', input: { urls: ['https://developer.mozilla.org/en-US/docs/Web/Performance', 'http://127.0.0.1:8080/', 'https://this-host-does-not-exist-t452.invalid/'], strategy: 'both', topOpportunities: 3 }, ok: 2, failed: 4 },
];
let failures = 0;
for (const [i, c] of cases.entries()) {
    const dir = path.join(root, 'storage-test', `run${i + 1}`);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(path.join(dir, 'key_value_stores/default'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'key_value_stores/default/INPUT.json'), JSON.stringify(c.input));
    const t0 = Date.now();
    const r = spawnSync('/usr/bin/time', ['-v', 'node', 'src/main.js'], { cwd: root, env: { ...process.env, CRAWLEE_STORAGE_DIR: dir }, encoding: 'utf8', maxBuffer: 1 << 26 });
    const secs = (Date.now() - t0) / 1000;
    const out = JSON.parse(fs.readFileSync(path.join(dir, 'key_value_stores/default/OUTPUT.json'), 'utf8'));
    const dsDir = path.join(dir, 'datasets/default');
    const items = fs.readdirSync(dsDir).sort().map((f) => JSON.parse(fs.readFileSync(path.join(dsDir, f), 'utf8')));
    const cpu = (/User time \(seconds\): ([\d.]+)/.exec(r.stderr)?.[1] ?? '?') + '+' + (/System time \(seconds\): ([\d.]+)/.exec(r.stderr)?.[1] ?? '?');
    const rss = /Maximum resident set size \(kbytes\): (\d+)/.exec(r.stderr)?.[1];
    console.log(`\n=== ${c.name} (wall ${secs.toFixed(1)}s, exit ${r.status}, node CPU ${cpu}s, node RSS ${rss} kB) ===`);
    for (const it of items) {
        console.log(JSON.stringify({ url: it.url, device: it.strategy, status: it.status, scores: it.scores, lcp: it.metrics?.lcpMs, cls: it.metrics?.cls, tbt: it.metrics?.tbtMs, weight: it.pageWeightBytes, opp: it.opportunities?.map((o) => o.id), error: it.error }));
        if (it.status === 'ok') {
            const good = Object.values(it.scores).every((s) => Number.isInteger(s) && s >= 0 && s <= 100) && it.metrics.lcpMs > 0 && it.ratings.lcpMs;
            if (!good) { failures++; console.log('CHECK FAILED (scores/metrics out of range)'); }
            if (c.cats && Object.keys(it.scores).length !== c.cats) { failures++; console.log('CHECK FAILED (categories)'); }
        }
    }
    const nOk = items.filter((x) => x.status === 'ok').length;
    const nFail = items.filter((x) => x.status === 'failed').length;
    if (r.status !== 0 || out.audited !== c.ok || out.failed !== c.failed - 0 && out.failed !== (c.failed) || nOk !== c.ok) { failures++; console.log('CASE FAILED', JSON.stringify(out), nOk, nFail); }
    console.log('OUTPUT', JSON.stringify(out));
}
console.log(failures ? `\nFAILURES: ${failures}` : '\nALL TESTS PASSED');
process.exit(failures ? 1 : 0);
