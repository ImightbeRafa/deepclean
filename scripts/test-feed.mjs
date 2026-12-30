#!/usr/bin/env node
/**
 * Validates Merchant RSS feed: well-formed XML + prices/availability match catalog.
 * Asserts committed public/ assets match the generator (no drift), then vite build
 * and checks dist/feed.xml.
 *
 * Run: node scripts/test-feed.mjs
 */
import { readFile, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import {
  buildFeedXml,
  buildSitemapXml,
  buildRobotsTxt
} from './generate-ai-shopping-assets.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

function fail(msg) {
  console.error(`FAIL: ${msg}`);
  process.exitCode = 1;
}

function pass(msg) {
  console.log(`PASS: ${msg}`);
}

async function run(cmd, args) {
  await new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd: root,
      stdio: 'inherit',
      env: process.env
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(' ')} exited ${code}`));
    });
  });
}

function extractTag(block, tag) {
  const re = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`);
  const m = block.match(re);
  return m ? m[1].trim() : null;
}

function parseItems(xml) {
  const items = [];
  const re = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const block = m[1];
    items.push({
      id: extractTag(block, 'g:id'),
      itemGroupId: extractTag(block, 'g:item_group_id'),
      title: extractTag(block, 'g:title'),
      description: extractTag(block, 'g:description'),
      link: extractTag(block, 'g:link'),
      imageLink: extractTag(block, 'g:image_link'),
      availability: extractTag(block, 'g:availability'),
      price: extractTag(block, 'g:price'),
      brand: extractTag(block, 'g:brand'),
      color: extractTag(block, 'g:color')
    });
  }
  return items;
}

function assertBasicXml(xml, label) {
  if (!xml.startsWith('<?xml')) {
    fail(`${label}: missing XML declaration`);
    return false;
  }
  if (!xml.includes('xmlns:g="http://base.google.com/ns/1.0"')) {
    fail(`${label}: missing Google Merchant namespace`);
    return false;
  }
  if (!xml.includes('<rss version="2.0"')) {
    fail(`${label}: not RSS 2.0`);
    return false;
  }
  if ((xml.match(/<item>/g) || []).length !== (xml.match(/<\/item>/g) || []).length) {
    fail(`${label}: unbalanced <item> tags`);
    return false;
  }
  if (!xml.trimEnd().endsWith('</rss>')) {
    fail(`${label}: does not end with </rss>`);
    return false;
  }
  pass(`${label}: basic XML / RSS structure OK`);
  return true;
}

function normalize(text) {
  return String(text).replace(/\r\n/g, '\n');
}

const catalog = await import(pathToFileURL(path.join(root, 'src/js/catalog.js')).href);
const {
  variants,
  formatMerchantPrice,
  productUrl,
  productImageUrl,
  BRAND,
  PRODUCT_DESCRIPTION,
  buildProductJsonLd
} = catalog;

const expectedFeed = buildFeedXml();
const expectedSitemap = buildSitemapXml();
const expectedRobots = buildRobotsTxt();

console.log('→ Checking committed public/ assets match catalog generator…');
const publicFeed = await readFile(path.join(root, 'public/feed.xml'), 'utf8');
const publicSitemap = await readFile(path.join(root, 'public/sitemap.xml'), 'utf8');
const publicRobots = await readFile(path.join(root, 'public/robots.txt'), 'utf8');

if (normalize(publicFeed) !== normalize(expectedFeed)) {
  fail(
    'public/feed.xml is out of date vs catalog — run: node scripts/generate-ai-shopping-assets.mjs'
  );
} else {
  pass('public/feed.xml matches catalog generator');
}
if (normalize(publicSitemap) !== normalize(expectedSitemap)) {
  fail('public/sitemap.xml is out of date vs catalog generator');
} else {
  pass('public/sitemap.xml matches catalog generator');
}
if (normalize(publicRobots) !== normalize(expectedRobots)) {
  fail('public/robots.txt is out of date vs catalog generator');
} else {
  pass('public/robots.txt matches catalog generator');
}

console.log('→ Building site (vite build)…');
await run('npm', ['run', 'build']);

const feedPath = path.join(root, 'dist/feed.xml');
try {
  await access(feedPath);
} catch {
  fail(`dist/feed.xml missing after build at ${feedPath}`);
  process.exit(1);
}

const xml = await readFile(feedPath, 'utf8');
if (normalize(xml) !== normalize(expectedFeed)) {
  fail('dist/feed.xml does not match catalog generator output');
} else {
  pass('dist/feed.xml matches catalog generator (copied from public/ at build)');
}

assertBasicXml(xml, 'dist/feed.xml');

const items = parseItems(xml);
if (items.length !== variants.length) {
  fail(`expected ${variants.length} feed items, got ${items.length}`);
} else {
  pass(`feed has ${items.length} items (one per color)`);
}

for (const variant of variants) {
  const item = items.find((i) => i.id === variant.id);
  if (!item) {
    fail(`missing feed item for ${variant.id}`);
    continue;
  }
  const expectedPrice = formatMerchantPrice(variant.priceCrc);
  if (item.price !== expectedPrice) {
    fail(`${variant.id}: price ${item.price} !== catalog ${expectedPrice}`);
  } else {
    pass(`${variant.id}: price matches catalog (${expectedPrice})`);
  }
  if (item.availability !== variant.availability) {
    fail(
      `${variant.id}: availability ${item.availability} !== catalog ${variant.availability}`
    );
  } else {
    pass(`${variant.id}: availability matches catalog (${variant.availability})`);
  }
  if (item.color !== variant.color) {
    fail(`${variant.id}: color ${item.color} !== ${variant.color}`);
  }
  if (item.brand !== BRAND) {
    fail(`${variant.id}: brand mismatch`);
  }
  if (item.link !== productUrl()) {
    fail(`${variant.id}: link ${item.link} !== ${productUrl()}`);
  }
  if (item.imageLink !== productImageUrl()) {
    fail(`${variant.id}: image_link mismatch`);
  }
  if (!item.title || !item.description) {
    fail(`${variant.id}: missing title/description`);
  }
  if (item.description !== PRODUCT_DESCRIPTION) {
    fail(`${variant.id}: description drift from catalog`);
  }
}

const robots = await readFile(path.join(root, 'dist/robots.txt'), 'utf8');
if (!robots.includes('Disallow: /api/')) {
  fail('robots.txt missing Disallow: /api/');
} else {
  pass('robots.txt disallows /api/');
}
if (!/Sitemap:\s*https:\/\/www\.deepclean\.shopping\/sitemap\.xml/.test(robots)) {
  fail('robots.txt missing sitemap pointer');
} else {
  pass('robots.txt points to sitemap');
}

const sitemap = await readFile(path.join(root, 'dist/sitemap.xml'), 'utf8');
if (!sitemap.includes(productUrl())) {
  fail('sitemap.xml missing canonical URL');
} else {
  pass('sitemap.xml includes canonical URL');
}

const html = await readFile(path.join(root, 'dist/index.html'), 'utf8');
if (
  !html.includes(
    'rel="alternate" type="application/rss+xml" title="Product feed" href="https://www.deepclean.shopping/feed.xml"'
  )
) {
  fail('index.html missing product feed alternate link');
} else {
  pass('index.html has feed alternate link');
}

const ldMatch = html.match(
  /<script type="application\/ld\+json">([\s\S]*?)<\/script>/
);
if (!ldMatch) {
  fail('index.html missing JSON-LD');
} else {
  let parsed;
  try {
    parsed = JSON.parse(ldMatch[1]);
  } catch (err) {
    fail(`JSON-LD parse error: ${err.message}`);
    parsed = null;
  }
  if (parsed) {
    const expected = buildProductJsonLd();
    if (parsed['@type'] !== 'Product') {
      fail('JSON-LD @type is not Product');
    }
    if (!Array.isArray(parsed.offers) || parsed.offers.length !== expected.offers.length) {
      fail('JSON-LD offers count mismatch');
    } else {
      for (let i = 0; i < expected.offers.length; i++) {
        const got = parsed.offers[i];
        const exp = expected.offers[i];
        if (got.price !== exp.price || got.priceCurrency !== 'CRC') {
          fail(`JSON-LD offer[${i}] price mismatch`);
        } else if (got.availability !== exp.availability) {
          fail(`JSON-LD offer[${i}] availability mismatch`);
        } else if (got.sku !== exp.sku) {
          fail(`JSON-LD offer[${i}] sku mismatch`);
        } else {
          pass(`JSON-LD offer ${got.sku}: price/availability match catalog`);
        }
      }
    }
  }
}

if (process.exitCode && process.exitCode !== 0) {
  console.error('\nFeed tests failed.');
  process.exit(process.exitCode);
}
console.log('\nAll feed tests passed.');
