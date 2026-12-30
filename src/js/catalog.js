/**
 * Single source of truth for DeepClean catalog, unit price and stock.
 * Used by the storefront (main.js) and by build-time feed/sitemap generators.
 * Do not invent GTINs, ratings, shipping costs or return policies here.
 */

export const CANONICAL_HOST = 'https://www.deepclean.shopping';

export const BRAND = 'DeepClean';

export const PRODUCT_GROUP_ID = 'deepclean';

export const PRODUCT_NAME =
  'DeepClean – Limpiador de Oídos Inalámbrico con Cámara WiFi HD';

export const PRODUCT_DESCRIPTION =
  'DeepClean: Limpiador de oídos inalámbrico con cámara HD 1080p, WiFi 2.4GHz, 6 luces LED, IP67. Incluye 8 accesorios + envío gratis a todo Costa Rica. Entrega en 2–3 días.';

/** Absolute product image already used on the site. */
export const PRODUCT_IMAGE_PATH = '/images/product.png';

/** Unit price for 1 item (CRC). Bundle tiers below are checkout-only. */
export const UNIT_PRICE_CRC = 15900;

/**
 * Quantity → total CRC. Must stay aligned with payment backends.
 * Feed items use UNIT_PRICE_CRC (one purchasable unit / color).
 */
export const pricing = {
  1: 15900,
  2: 28900,
  3: 39900,
  4: 49900,
  5: 58900
};

export const SHIPPING_COST = 0;

/**
 * Stock is not driven by env today; the storefront always accepts orders.
 * Keep availability here so feed + pages share one switch if that changes.
 */
export const DEFAULT_AVAILABILITY = 'in_stock';

/** One purchasable variant per color (as sold on the single-page store). */
export const variants = [
  {
    id: 'deepclean-blanco',
    itemGroupId: PRODUCT_GROUP_ID,
    color: 'Blanco',
    title: `${PRODUCT_NAME} - Blanco`,
    availability: DEFAULT_AVAILABILITY,
    priceCrc: UNIT_PRICE_CRC
  },
  {
    id: 'deepclean-negro',
    itemGroupId: PRODUCT_GROUP_ID,
    color: 'Negro',
    title: `${PRODUCT_NAME} - Negro`,
    availability: DEFAULT_AVAILABILITY,
    priceCrc: UNIT_PRICE_CRC
  }
];

export function productUrl() {
  return `${CANONICAL_HOST}/`;
}

export function productImageUrl() {
  return `${CANONICAL_HOST}${PRODUCT_IMAGE_PATH}`;
}

export function formatMerchantPrice(amountCrc) {
  const n = Math.round(Number(amountCrc) || 0);
  return `${n} CRC`;
}

export function schemaAvailability(availability) {
  switch (availability) {
    case 'in_stock':
      return 'https://schema.org/InStock';
    case 'out_of_stock':
      return 'https://schema.org/OutOfStock';
    default: {
      const _exhaustive = availability;
      void _exhaustive;
      return 'https://schema.org/OutOfStock';
    }
  }
}

/** schema.org Product + Offer JSON-LD (CRC), safe for <script type="application/ld+json"> */
export function buildProductJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: PRODUCT_NAME,
    description: PRODUCT_DESCRIPTION,
    image: productImageUrl(),
    brand: {
      '@type': 'Brand',
      name: BRAND
    },
    sku: PRODUCT_GROUP_ID,
    offers: variants.map((variant) => ({
      '@type': 'Offer',
      sku: variant.id,
      url: productUrl(),
      priceCurrency: 'CRC',
      price: String(variant.priceCrc),
      availability: schemaAvailability(variant.availability),
      itemCondition: 'https://schema.org/NewCondition',
      color: variant.color
    }))
  };
}
