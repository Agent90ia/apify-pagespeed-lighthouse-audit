import { Actor, log } from 'apify';
import lighthouse from 'lighthouse';
import desktopConfig from 'lighthouse/core/config/desktop-config.js';
import * as chromeLauncher from 'chrome-launcher';
import dns from 'node:dns/promises';
import net from 'node:net';

const EVENT_NAME = 'audit-completed';
const ALL_CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'];
const METRICS = {
    lcpMs: 'largest-contentful-paint',
    fcpMs: 'first-contentful-paint',
    tbtMs: 'total-blocking-time',
    cls: 'cumulative-layout-shift',
    speedIndexMs: 'speed-index',
    ttiMs: 'interactive',
};

function isPrivateIp(ip) {
    if (net.isIPv4(ip)) {
        const [a, b] = ip.split('.').map(Number);
        return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
            || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
    }
    const l = ip.toLowerCase();
    if (l.startsWith('::ffff:')) return isPrivateIp(l.slice(7));
    return l === '::1' || l === '::' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80');
}

/** Only audit public http(s) hosts: the Actor must not become a way to probe internal networks. */
async function assertPublicUrl(rawUrl) {
    const u = new URL(rawUrl);
    if (!['http:', 'https:'].includes(u.protocol)) throw new Error(`Unsupported protocol ${u.protocol}`);
    if (process.env.PAGESPEED_AUDIT_ALLOW_PRIVATE === '1') return u;
    const host = u.hostname.replace(/^\[|\]$/g, '');
    const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
    if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error('Host resolves to a non-public address');
    return u;
}

function normalizeUrl(raw) {
    const s = String(raw).trim();
    return /^https?:\/\//i.test(s) ? s : `https://${s}`;
}

function round(n, d = 0) {
    if (typeof n !== 'number' || Number.isNaN(n)) return null;
    const f = 10 ** d;
    return Math.round(n * f) / f;
}

function rating(metric, v) {
    // Google "Core Web Vitals" thresholds (web.dev): good / needs improvement / poor
    const t = { lcpMs: [2500, 4000], fcpMs: [1800, 3000], tbtMs: [200, 600], cls: [0.1, 0.25] }[metric];
    if (!t || v == null) return null;
    return v <= t[0] ? 'good' : v <= t[1] ? 'needs-improvement' : 'poor';
}

async function runLighthouse(url, strategy, categories, timeoutMs) {
    const chrome = await chromeLauncher.launch({
        chromePath: process.env.CHROME_PATH || process.env.APIFY_CHROME_EXECUTABLE_PATH || undefined,
        chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
    });
    try {
        const flags = {
            port: chrome.port,
            output: 'json',
            logLevel: 'error',
            onlyCategories: categories,
            maxWaitForLoad: timeoutMs,
        };
        const config = strategy === 'desktop' ? desktopConfig : undefined;
        const result = await lighthouse(url, flags, config);
        if (!result?.lhr) throw new Error('Lighthouse returned no result');
        return result.lhr;
    } finally {
        try { await chrome.kill(); } catch { /* already gone */ }
    }
}

function summarize(lhr, topOpportunities) {
    const scores = {};
    for (const [id, c] of Object.entries(lhr.categories)) scores[id] = c.score == null ? null : Math.round(c.score * 100);
    const metrics = {};
    for (const [k, auditId] of Object.entries(METRICS)) {
        const v = lhr.audits[auditId]?.numericValue;
        metrics[k] = k === 'cls' ? round(v, 3) : round(v);
    }
    const ratings = {};
    for (const k of ['lcpMs', 'fcpMs', 'tbtMs', 'cls']) ratings[k] = rating(k, metrics[k]);
    const opportunities = Object.values(lhr.audits)
        .filter((a) => a.details?.type === 'opportunity' && (a.details.overallSavingsMs || 0) > 0)
        .sort((a, b) => b.details.overallSavingsMs - a.details.overallSavingsMs)
        .slice(0, topOpportunities)
        .map((a) => ({ id: a.id, title: a.title, savingsMs: round(a.details.overallSavingsMs), savingsBytes: round(a.details.overallSavingsBytes || 0) }));
    return {
        scores,
        metrics,
        ratings,
        opportunities,
        pageWeightBytes: round(lhr.audits['total-byte-weight']?.numericValue),
        requests: lhr.audits['network-requests']?.details?.items?.length ?? null,
        finalUrl: lhr.finalDisplayedUrl || lhr.finalUrl,
        lighthouseVersion: lhr.lighthouseVersion,
        warnings: (lhr.runWarnings || []).slice(0, 3),
    };
}

await Actor.init();
const input = (await Actor.getInput()) || {};
const {
    urls = [],
    strategy = 'mobile',
    categories = ['performance'],
    topOpportunities = 5,
    maxUrls = 100,
    timeoutSeconds = 60,
    includeFullReport = false,
} = input;

const cats = categories.filter((c) => ALL_CATEGORIES.includes(c));
if (!cats.length) cats.push('performance');
const strategies = strategy === 'both' ? ['mobile', 'desktop'] : [strategy === 'desktop' ? 'desktop' : 'mobile'];
const list = [...new Set(urls.map((u) => normalizeUrl(typeof u === 'string' ? u : u.url)))].slice(0, maxUrls);
if (!list.length) {
    await Actor.fail('No URLs provided. Add at least one page URL to "urls".');
} else {
    log.info(`Auditing ${list.length} URL(s) x ${strategies.join('+')} (${cats.join(', ')})`);
    const stats = { audited: 0, failed: 0 };
    // Lighthouse measures real timing: one audit at a time keeps results comparable (no CPU contention).
    for (const url of list) {
        for (const st of strategies) {
            const base = { url, strategy: st, auditedAt: new Date().toISOString() };
            try {
                await assertPublicUrl(url);
                const lhr = await runLighthouse(url, st, cats, timeoutSeconds * 1000);
                if (lhr.runtimeError) throw new Error(`${lhr.runtimeError.code}: ${lhr.runtimeError.message}`);
                const item = { ...base, status: 'ok', ...summarize(lhr, topOpportunities) };
                if (includeFullReport) await Actor.setValue(`report-${stats.audited + stats.failed + 1}.json`, lhr);
                await Actor.pushData(item);
                await Actor.charge({ eventName: EVENT_NAME });
                stats.audited++;
                log.info(`OK ${st} ${url} perf=${item.scores.performance ?? '-'} lcp=${item.metrics.lcpMs}ms`);
            } catch (e) {
                stats.failed++;
                await Actor.pushData({ ...base, status: 'failed', error: String(e.message || e).slice(0, 300) });
                log.warning(`FAILED ${st} ${url}: ${e.message}`);
            }
        }
    }
    await Actor.setValue('OUTPUT', stats);
    log.info(`Done: ${stats.audited} audited, ${stats.failed} failed (failed audits are not charged)`);
}
await Actor.exit();
