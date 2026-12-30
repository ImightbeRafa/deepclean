#!/usr/bin/env node
/**
 * Build-time generator for AI / Merchant shopping surfaces.
 * Writes feed.xml, sitemap.xml and robots.txt into public/ (copied to dist by Vite)
 * and optionally into an existing dist/ folder after `vite build`.
 *
 * Run: node scripts/generate-ai-shopping-assets.mjs
 * Does not modify package.json / vite.config.js (other PRs own those files).
 */
import { writeFile, mkdir, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const catalogUrl = pathToFileURL(path.join(root, 'src/js/catalog.js')).href;
const catalog = await import(catalogUrl);

const {
  CANONICAL_HOST,
  BRAND,
  PRODUCT_DESCRIPTION,
  PRODUCT_GROUP_ID,
  variants,
  productUrl,
  productImageUrl,
  formatMerchantPrice,
  buildProductJsonLd
} = catalog;

export function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildFeedXml() {
  const items = variants
    .map((variant) => {
      const lines = [
        '    <item>',
        `      <g:id>${escapeXml(variant.id)}</g:id>`,
        `      <g:item_group_id>${escapeXml(variant.itemGroupId || PRODUCT_GROUP_ID)}</g:item_group_id>`,
        `      <g:title>${escapeXml(variant.title)}</g:title>`,
        `      <g:description>${escapeXml(PRODUCT_DESCRIPTION)}</g:description>`,
        `      <g:link>${escapeXml(productUrl())}</g:link>`,
        `      <g:image_link>${escapeXml(productImageUrl())}</g:image_link>`,
        `      <g:availability>${escapeXml(variant.availability)}</g:availability>`,
        `      <g:price>${escapeXml(formatMerchantPrice(variant.priceCrc))}</g:price>`,
        `      <g:brand>${escapeXml(BRAND)}</g:brand>`,
        `      <g:condition>new</g:condition>`,
        `      <g:color>${escapeXml(variant.color)}</g:color>`,
        '    </item>'
      ];
      return lines.join('\n');
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>${escapeXml(BRAND)} Product Feed</title>
    <link>${escapeXml(productUrl())}</link>
    <description>${escapeXml(`${BRAND} — catálogo para Google Merchant Center`)}</description>
${items}
  </channel>
</rss>
`;
}

export function buildSitemapXml() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${escapeXml(productUrl())}</loc>
  </url>
</urlset>
`;
}

export function buildRobotsTxt() {
  // Origin had no Allow/Disallow rules in-repo; live edge only served Cloudflare
  // content-signal preamble. Add crawl rules for public pages + sitemap pointer.
  return `User-agent: *
Allow: /
Disallow: /api/

Sitemap: ${CANONICAL_HOST}/sitemap.xml
`;
}

async function pathExists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

export async function writeAssets(dir) {
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'feed.xml'), buildFeedXml(), 'utf8');
  await writeFile(path.join(dir, 'sitemap.xml'), buildSitemapXml(), 'utf8');
  await writeFile(path.join(dir, 'robots.txt'), buildRobotsTxt(), 'utf8');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const publicDir = path.join(root, 'public');
  await writeAssets(publicDir);

  const distDir = path.join(root, 'dist');
  if (await pathExists(distDir)) {
    await writeAssets(distDir);
  }

  const jsonLd = buildProductJsonLd();
  console.log(
    JSON.stringify(
      {
        ok: true,
        wrote: ['feed.xml', 'sitemap.xml', 'robots.txt'],
        targets: (await pathExists(distDir)) ? ['public', 'dist'] : ['public'],
        variantCount: variants.length,
        prices: variants.map((v) => formatMerchantPrice(v.priceCrc)),
        jsonLdOfferCount: jsonLd.offers.length
      },
      null,
      2
    )
  );
}
