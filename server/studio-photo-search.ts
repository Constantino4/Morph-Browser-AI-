/**
 * Clean real-world editorial & product photography search for Studio websites.
 * Fetches watermark-free HTTPS image candidates and verifies them before embedding
 * so generated websites render real photography instead of flat SVG placeholders.
 */

const BLOCKED_IMAGE_DOMAINS_RE =
  /shutterstock|gettyimages|istockphoto|dreamstime|alamy|123rf|depositphotos|vecteezy|ftcdn\.net|adobe\.com\/.*stock|freepik|stockcake|pngtree|clipart|transparentpng|cleanpng|favpng|seekpng|kindpng|pikpng|vhv\.rs|pinclipart|kisspng|emoji|avatar|favicon|svgrepo|icons8|flaticon/i;

const PREFERRED_HOST_RE =
  /images\.unsplash\.com|images\.pexels\.com|m\.media-amazon\.com|cdn\.mos\.cms\.futurecdn\.net|hips\.hearstapps\.com|images\.squarespace-cdn\.com|cdn\.shopify\.com|upload\.wikimedia\.org|i\.ebayimg\.com/i;

const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9,pt;q=0.8',
};

export interface VerifiedRealPhoto {
  url: string;
  dataUrl?: string;
  mimeType: string;
  bytes: number;
  widthHint?: number;
}

export function isCleanEditorialPhotoUrl(rawUrl: string): boolean {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed.startsWith('https://')) return false;
  if (trimmed.length > 500) return false;
  if (BLOCKED_IMAGE_DOMAINS_RE.test(trimmed)) return false;
  if (/\/(logo|icon|sprite|badge|banner-ad|pixel|tracking|avatar|thumb_small)\b/i.test(trimmed)) {
    return false;
  }
  if (/\.svg(\?|$)|\.gif(\?|$)/i.test(trimmed)) return false;
  return /\.(jpe?g|png|webp)(\?|$)/i.test(trimmed) || PREFERRED_HOST_RE.test(trimmed);
}

export function extractBingImageUrls(html: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const re = /murl&quot;:&quot;(https?:\/\/[^&]+)&quot;/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    const raw = match[1].replace(/\\u0026/g, '&').trim();
    if (!seen.has(raw) && isCleanEditorialPhotoUrl(raw)) {
      seen.add(raw);
      out.push(raw);
    }
  }
  // Sort preferred high-res hosts first
  return out.sort((a, b) => {
    const aPref = PREFERRED_HOST_RE.test(a) ? 0 : 1;
    const bPref = PREFERRED_HOST_RE.test(b) ? 0 : 1;
    return aPref - bPref;
  });
}

export function buildPhotoSearchQuery(rawPrompt: string, fallbackStyle = 'product photography'): string {
  const cleaned = String(rawPrompt || '')
    .replace(/\b(cria|crie|fotografia|editorial|profissional|em\s+est[úu]dio|para|uma?|de|do|da|dos|das|com|sem|no|na|nos|nas|estilo|inspirad[oa]|modern[oa]|hd|4k|alta\s+resolu[çc][ãa]o|destaque|banner|principal|segundo|primeiro|artigo|produto)\b/gi, ' ')
    .replace(/[^a-zA-Z0-9À-ÿ\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = cleaned.split(' ').filter((w) => w.length >= 2).slice(0, 5);
  return `${words.join(' ')} ${fallbackStyle}`.trim();
}

async function verifyAndDownloadPhoto(
  url: string,
  embedDataUrl: boolean,
  maxEmbedBytes = 240_000
): Promise<VerifiedRealPhoto | null> {
  try {
    const res = await fetch(url, {
      headers: {
        ...FETCH_HEADERS,
        Accept: 'image/webp,image/jpeg,image/png,*/*;q=0.8',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/') || contentType.includes('svg') || contentType.includes('gif')) {
      return null;
    }

    const buf = Buffer.from(await res.arrayBuffer());
    // Reject tiny icons/broken thumbnails (< 8 KB) and gigantic downloads (> 2.8 MB)
    if (buf.length < 8_000 || buf.length > 2_800_000) return null;

    const mimeType = contentType.split(';')[0].trim() || 'image/jpeg';
    const dataUrl =
      embedDataUrl && buf.length <= maxEmbedBytes
        ? `data:${mimeType};base64,${buf.toString('base64')}`
        : undefined;

    return {
      url,
      dataUrl,
      mimeType,
      bytes: buf.length,
    };
  } catch {
    return null;
  }
}

export async function searchRealEditorialPhotos(params: {
  query: string;
  limit?: number;
  embedDataUrl?: boolean;
  excludeUrls?: Set<string>;
}): Promise<VerifiedRealPhoto[]> {
  const limit = Math.max(1, Math.min(6, params.limit ?? 1));
  const query = buildPhotoSearchQuery(params.query, 'product photography');
  if (!query) return [];

  const searchUrl = `https://www.bing.com/images/async?q=${encodeURIComponent(query)}&first=1&count=24&mmasync=1`;
  let candidates: string[] = [];
  try {
    const res = await fetch(searchUrl, {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) return [];
    const html = await res.text();
    candidates = extractBingImageUrls(html).filter((u) => !params.excludeUrls?.has(u));
  } catch {
    return [];
  }

  const verified: VerifiedRealPhoto[] = [];
  const maxAttempts = Math.min(candidates.length, limit * 4 + 3);
  for (let i = 0; i < maxAttempts && verified.length < limit; i++) {
    const url = candidates[i];
    const photo = await verifyAndDownloadPhoto(url, params.embedDataUrl ?? true);
    if (photo) {
      verified.push(photo);
      params.excludeUrls?.add(url);
    }
  }
  return verified;
}

export function inferDomainProductPhotoQueries(userPrompt: string): Array<{
  key: string;
  label: string;
  query: string;
}> {
  const low = (userPrompt || '').toLowerCase();
  if (/amazon|e-?commerce|loja|marketplace|shop|eletr[óo]nic|gadget|tech/i.test(low)) {
    return [
      { key: 'hero', label: 'Banner Tecnologia & Ofertas', query: 'modern electronics gadgets desk banner dark moody' },
      { key: 'product1', label: 'Auscultadores Wireless', query: 'wireless headphones sony black product studio' },
      { key: 'product2', label: 'Smartwatch', query: 'smartwatch fitness black screen studio' },
      { key: 'product3', label: 'Portátil / Laptop', query: 'modern silver laptop desk minimal' },
      { key: 'product4', label: 'Telemóvel / Smartphone', query: 'modern smartphone flagship studio' },
      { key: 'product5', label: 'Coluna Bluetooth', query: 'portable bluetooth speaker studio' },
    ];
  }
  if (/restaurante|caf[ée]|comida|pizza|burger|padaria|culin[áa]ria/i.test(low)) {
    return [
      { key: 'hero', label: 'Mesa Restaurante', query: 'artisan restaurant food table warm lighting' },
      { key: 'product1', label: 'Prato Principal', query: 'gourmet pasta dish restaurant plating' },
      { key: 'product2', label: 'Hambúrguer Artesanal', query: 'gourmet burger wooden board photo' },
      { key: 'product3', label: 'Café Especial', query: 'latte art espresso coffee cup cafe' },
      { key: 'product4', label: 'Sobremesa', query: 'artisan chocolate cake dessert plate' },
    ];
  }
  if (/moda|roupa|t[eé]nis|sapato|vestido|fashion|boutique/i.test(low)) {
    return [
      { key: 'hero', label: 'Editorial Moda', query: 'modern fashion editorial boutique minimal' },
      { key: 'product1', label: 'Ténis', query: 'white running sneakers studio' },
      { key: 'product2', label: 'Casaco', query: 'minimalist beige coat jacket fashion' },
      { key: 'product3', label: 'Mala / Bolsa', query: 'leather handbag fashion studio' },
      { key: 'product4', label: 'Óculos de Sol', query: 'stylish sunglasses fashion studio' },
    ];
  }
  if (/imobili[áa]ria|casa|apartamento|hotel|viag|turismo/i.test(low)) {
    return [
      { key: 'hero', label: 'Arquitetura Moderna', query: 'modern luxury house interior architecture' },
      { key: 'product1', label: 'Sala Moderna', query: 'modern minimalist living room sofa' },
      { key: 'product2', label: 'Quarto Hotel', query: 'luxury hotel bedroom warm light' },
      { key: 'product3', label: 'Piscina / Exterior', query: 'modern house pool terrace architecture' },
    ];
  }
  return [
    { key: 'hero', label: 'Banner Principal', query: `${userPrompt.slice(0, 60)} modern banner` },
    { key: 'product1', label: 'Destaque 1', query: `${userPrompt.slice(0, 50)} detail` },
    { key: 'product2', label: 'Destaque 2', query: `${userPrompt.slice(0, 50)} workspace` },
    { key: 'product3', label: 'Destaque 3', query: `${userPrompt.slice(0, 50)} showcase` },
  ];
}

const PT_TO_EN_PRODUCT_TERMS: Array<[RegExp, string]> = [
  [/\bauscultadores?|fones?\s+de\s+ouvido|headset\b/gi, 'wireless headphones'],
  [/\bteclado\s+mec[âa]nico|teclado\b/gi, 'mechanical keyboard'],
  [/\brato\s+gaming|rato\s+sem\s+fios|\brato\b|\bmouse\b/gi, 'wireless gaming mouse'],
  [/\bmonitor\s+4k|monitor\b/gi, '4k computer monitor desk'],
  [/\bcadeira\s+ergon[óo]mica|cadeira\s+gamer|cadeira\b/gi, 'ergonomic office gaming chair'],
  [/\bl[âa]mpada\s+inteligente|l[âa]mpada\b/gi, 'smart wifi led lamp bulb'],
  [/\bmochila\s+(?:para\s+)?laptop|mochila\b/gi, 'modern laptop backpack'],
  [/\bport[áa]til|notebook|ultrabook|laptop\b/gi, 'modern silver laptop'],
  [/\bsmartphone|telem[óo]vel|celular\b/gi, 'modern smartphone flagship'],
  [/\bsmartwatch|rel[óo]gio\s+inteligente|rel[óo]gio\b/gi, 'black smartwatch'],
  [/\bcoluna\s+bluetooth|caixa\s+de\s+som|altifalante\b/gi, 'portable bluetooth speaker'],
  [/\bc[âa]mara|c[âa]mera|webcam\b/gi, 'digital camera lens'],
  [/\btablet|ipad\b/gi, 'modern tablet screen'],
  [/\bconsola|console|gaming\b/gi, 'gaming console controller'],
  [/\bcarregador|powerbank|power\s+bank\b/gi, 'portable charger power bank'],
  [/\bmicrofone\b/gi, 'studio usb condenser microphone'],
  [/\bcaf[ée]\s+expresso|m[áa]quina\s+de\s+caf[ée]|cafeteira\b/gi, 'espresso coffee machine'],
  [/\bt[eé]nis|sapatilhas|sapatos?\b/gi, 'running sneakers'],
  [/\bcasaco|blazer|jaqueta\b/gi, 'minimalist jacket coat'],
  [/\bvestido\b/gi, 'elegant minimalist dress'],
  [/\b[óo]culos\b/gi, 'stylish sunglasses'],
  [/\bgarrafa\s+t[ée]rmica|garrafa\b/gi, 'insulated steel water bottle'],
  [/\bmesa|secret[áa]ria\b/gi, 'modern minimalist desk'],
];

export function translateProductNameForPhotoSearch(name: string, category = ''): string {
  const combined = `${name || ''} ${category || ''}`.trim();
  for (const [pattern, enQuery] of PT_TO_EN_PRODUCT_TERMS) {
    if (pattern.test(combined)) {
      pattern.lastIndex = 0;
      return `${enQuery} product photo`;
    }
    pattern.lastIndex = 0;
  }
  return buildPhotoSearchQuery(combined, 'product photography');
}

export interface CatalogProductEntry {
  name: string;
  category?: string;
  imageKey?: string;
}

export function extractCatalogProductsFromCode(code: string): CatalogProductEntry[] {
  const src = String(code || '');
  if (!src) return [];
  const entries: CatalogProductEntry[] = [];
  const seenNames = new Set<string>();

  // Match JS object literals containing name/title field
  const blockRe = /\{[^{}]{12,900}\}/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(src)) !== null && entries.length < 14) {
    const block = m[0];
    const nameMatch = block.match(
      /\b(?:name|title|nome|titulo)\s*:\s*(?:'([^'\n]{3,80})'|"([^"\n]{3,80})"|`([^`\n]{3,80})`)/i
    );
    if (!nameMatch) continue;
    const name = (nameMatch[1] || nameMatch[2] || nameMatch[3] || '').trim();
    if (!name || seenNames.has(name.toLowerCase())) continue;
    // Skip non-product config objects (like categories or nav items)
    const looksLikeItem =
      /\b(?:price|preco|preço|rating|avaliacao|image|imageKey|img|sku|desc|description|stock)\s*:/i.test(block);
    if (!looksLikeItem) continue;

    seenNames.add(name.toLowerCase());
    const catMatch = block.match(/\b(?:category|categoria)\s*:\s*(['"`])([^'"`]{2,40})\1/i);
    const keyMatch = block.match(/\b(?:imageKey|photoKey)\s*:\s*(['"`])([^'"`]{2,40})\1/i);
    entries.push({
      name,
      category: catMatch?.[2]?.trim(),
      imageKey: keyMatch?.[2]?.trim(),
    });
  }

  return entries;
}

export async function hydrateStudioCatalogPhotos(params: {
  files: Record<string, string>;
  existingAssets: Record<string, string>;
  excludeUrls?: Set<string>;
  maxProducts?: number;
}): Promise<{
  files: Record<string, string>;
  addedAssets: Record<string, string>;
  hydratedCount: number;
}> {
  const maxProducts = Math.max(1, Math.min(12, params.maxProducts ?? 12));
  const usedUrls = new Set<string>(params.excludeUrls || []);
  for (const val of Object.values(params.existingAssets)) {
    if (val.startsWith('https://')) usedUrls.add(val);
  }

  const catalogPath = Object.keys(params.files).find((p) =>
    /(?:^|\/)src\/data\/(?:catalog|products|items|menu)\.(?:js|ts)$/i.test(p)
  );
  if (!catalogPath) {
    return { files: params.files, addedAssets: {}, hydratedCount: 0 };
  }

  let catalogCode = params.files[catalogPath] || '';
  const products = extractCatalogProductsFromCode(catalogCode).slice(0, maxProducts);
  if (products.length === 0) {
    return { files: params.files, addedAssets: {}, hydratedCount: 0 };
  }

  const addedAssets: Record<string, string> = {};
  const usedKeysInCatalog = new Set<string>();
  const tasks = products.map(async (prod, idx) => {
    const slug = prod.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 18);
    let key = `prod_${idx + 1}_${slug || 'item'}`;
    if (usedKeysInCatalog.has(key)) key = `prod_${idx + 1}_${Date.now().toString(36).slice(-3)}`;
    usedKeysInCatalog.add(key);

    const query = translateProductNameForPhotoSearch(prod.name, prod.category);
    const found = await searchRealEditorialPhotos({
      query,
      limit: 3,
      embedDataUrl: false,
      excludeUrls: usedUrls,
    });
    const uniquePick = found.find((f) => f?.url && !usedUrls.has(f.url)) || found[0];
    if (!uniquePick?.url) return null;
    usedUrls.add(uniquePick.url);
    return { prod, key, url: uniquePick.url, alreadyHad: false };
  });

  const settled = await Promise.race([
    Promise.allSettled(tasks),
    new Promise<PromiseSettledResult<{ prod: CatalogProductEntry; key: string; url: string; alreadyHad: boolean } | null>[]>(
      (resolve) => setTimeout(() => resolve([]), 24_000)
    ),
  ]);

  let hydratedCount = 0;
  for (const res of settled) {
    if (res.status !== 'fulfilled' || !res.value) continue;
    const { prod, key, url, alreadyHad } = res.value;
    if (!alreadyHad) {
      addedAssets[key] = url;
      hydratedCount++;
    }

    // Safely bind imageKey (and update existing STUDIO_ASSETS.<oldKey> or image: fallback) inside the exact product block
    const escapedName = prod.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const objBlockRe = new RegExp(
      `(\\{[^{}]{0,700}\\b(?:name|title|nome|titulo)\\s*:\\s*(['"\`])${escapedName}\\2[^{}]{0,700}\\})`,
      'i'
    );
    catalogCode = catalogCode.replace(objBlockRe, (block) => {
      let updated = block;
      if (/\bimageKey\s*:\s*['"`][^'"`]*['"`]/i.test(updated)) {
        updated = updated.replace(/\bimageKey\s*:\s*['"`][^'"`]*['"`]/i, `imageKey: '${key}'`);
      } else {
        updated = updated.replace(/\}\s*$/, `, imageKey: '${key}' }`);
      }
      if (/\b(?:image|img|imageUrl|photo|thumbnail)\s*:\s*STUDIO_ASSETS(?:\.[a-zA-Z0-9_]+|\[['"`][^'"`]+['"`]\])(?:\s*\|\|\s*makeSvgFallback\([^)]*\))?/i.test(updated)) {
        updated = updated.replace(
          /\b(image|img|imageUrl|photo|thumbnail)\s*:\s*STUDIO_ASSETS(?:\.[a-zA-Z0-9_]+|\[['"`][^'"`]+['"`]\])(?:\s*\|\|\s*makeSvgFallback\([^)]*\))?/i,
          `$1: STUDIO_ASSETS['${key}']`
        );
      } else if (/\b(?:image|img|imageUrl|photo|thumbnail)\s*:\s*makeSvgFallback\([^)]*\)/i.test(updated)) {
        updated = updated.replace(
          /\b(image|img|imageUrl|photo|thumbnail)\s*:\s*makeSvgFallback\([^)]*\)/i,
          `$1: STUDIO_ASSETS['${key}']`
        );
      } else if (/\b(?:image|img|imageUrl|photo|thumbnail)\s*:\s*['"`]https?:\/\/[^'"`]*['"`]/i.test(updated)) {
        updated = updated.replace(
          /\b(image|img|imageUrl|photo|thumbnail)\s*:\s*['"`]https?:\/\/[^'"`]*['"`]/i,
          `$1: STUDIO_ASSETS['${key}']`
        );
      }
      return updated;
    });
  }

  return {
    files: {
      ...params.files,
      [catalogPath]: catalogCode,
    },
    addedAssets,
    hydratedCount,
  };
}
