import crypto from 'crypto';
import Parser from 'rss-parser';
import { NewsCategory, RawNewsItem } from '@/types';

interface FeedSource {
  url: string;
  source: string;
  category: NewsCategory;
  isGoogleNews?: boolean;
}

type RssCategory = Exclude<NewsCategory, 'custom'>;

/**
 * Dünyanın önde gelen 10 İngilizce haber kaynağı
 */
export const TOP_ENGLISH_NEWS_SOURCES = [
  'BBC News',
  'The New York Times',
  'CNN',
  'Reuters',
  'Associated Press (AP)',
  'Al Jazeera English',
  'The Guardian',
  'NPR News',
  'CBS News',
  'Sky News',
] as const;

export const NEWS_REFRESH_INTERVAL_MINUTES = 20;
export const NEWS_STALE_TTL_MINUTES = 40;
const CACHE_TTL_MS = NEWS_REFRESH_INTERVAL_MINUTES * 60 * 1000; // 20 dakika taze önbellek
const STALE_TTL_MS = NEWS_STALE_TTL_MINUTES * 60 * 1000; // 40 dakikaya kadar arka planda tazeleme (SWR)
const MANUAL_REFRESH_COOLDOWN_MS = 60 * 1000; // Manuel yenileme için 60 sn koruma
const MAX_ITEM_CACHE_SIZE = 600;

export const RSS_FEEDS: Record<RssCategory, FeedSource[]> = {
  general: [
    {
      url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
      source: 'BBC News',
      category: 'general',
    },
    {
      url: 'https://rss.nytimes.com/services/xml/rss/nyt/World.xml',
      source: 'The New York Times',
      category: 'general',
    },
    {
      url: 'https://news.google.com/rss/search?q=site:cnn.com+when:2d&hl=en-US&gl=US&ceid=US:en',
      source: 'CNN',
      category: 'general',
      isGoogleNews: true,
    },
    {
      url: 'https://news.google.com/rss/search?q=site:reuters.com+when:2d&hl=en-US&gl=US&ceid=US:en',
      source: 'Reuters',
      category: 'general',
      isGoogleNews: true,
    },
    {
      url: 'https://news.google.com/rss/search?q=site:apnews.com+when:2d&hl=en-US&gl=US&ceid=US:en',
      source: 'Associated Press (AP)',
      category: 'general',
      isGoogleNews: true,
    },
    {
      url: 'https://www.aljazeera.com/xml/rss/all.xml',
      source: 'Al Jazeera English',
      category: 'general',
    },
    {
      url: 'https://www.theguardian.com/world/rss',
      source: 'The Guardian',
      category: 'general',
    },
    {
      url: 'https://feeds.npr.org/1001/rss.xml',
      source: 'NPR News',
      category: 'general',
    },
    {
      url: 'https://www.cbsnews.com/latest/rss/world',
      source: 'CBS News',
      category: 'general',
    },
    {
      url: 'https://feeds.skynews.com/feeds/rss/world.xml',
      source: 'Sky News',
      category: 'general',
    },
  ],
  technology: [
    {
      url: 'https://feeds.bbci.co.uk/news/technology/rss.xml',
      source: 'BBC News',
      category: 'technology',
    },
    {
      url: 'https://rss.nytimes.com/services/xml/rss/nyt/Technology.xml',
      source: 'The New York Times',
      category: 'technology',
    },
    {
      url: 'https://news.google.com/rss/search?q=site:cnn.com/tech+OR+(site:cnn.com+technology)+when:7d&hl=en-US&gl=US&ceid=US:en',
      source: 'CNN',
      category: 'technology',
      isGoogleNews: true,
    },
    {
      url: 'https://news.google.com/rss/search?q=site:reuters.com/technology+when:7d&hl=en-US&gl=US&ceid=US:en',
      source: 'Reuters',
      category: 'technology',
      isGoogleNews: true,
    },
    {
      url: 'https://news.google.com/rss/search?q=site:apnews.com/technology+OR+(site:apnews.com+technology)+when:7d&hl=en-US&gl=US&ceid=US:en',
      source: 'Associated Press (AP)',
      category: 'technology',
      isGoogleNews: true,
    },
    {
      url: 'https://www.theguardian.com/uk/technology/rss',
      source: 'The Guardian',
      category: 'technology',
    },
    {
      url: 'https://feeds.npr.org/1019/rss.xml',
      source: 'NPR News',
      category: 'technology',
    },
    {
      url: 'https://www.cbsnews.com/latest/rss/technology',
      source: 'CBS News',
      category: 'technology',
    },
    {
      url: 'https://feeds.skynews.com/feeds/rss/technology.xml',
      source: 'Sky News',
      category: 'technology',
    },
  ],
  science: [
    {
      url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml',
      source: 'BBC News',
      category: 'science',
    },
    {
      url: 'https://rss.nytimes.com/services/xml/rss/nyt/Science.xml',
      source: 'The New York Times',
      category: 'science',
    },
    {
      url: 'https://news.google.com/rss/search?q=site:cnn.com/science+OR+(site:cnn.com+science+space+climate)+when:7d&hl=en-US&gl=US&ceid=US:en',
      source: 'CNN',
      category: 'science',
      isGoogleNews: true,
    },
    {
      url: 'https://news.google.com/rss/search?q=site:reuters.com/science+OR+(site:reuters.com+science+climate)+when:7d&hl=en-US&gl=US&ceid=US:en',
      source: 'Reuters',
      category: 'science',
      isGoogleNews: true,
    },
    {
      url: 'https://news.google.com/rss/search?q=site:apnews.com/science+OR+(site:apnews.com+science)+when:7d&hl=en-US&gl=US&ceid=US:en',
      source: 'Associated Press (AP)',
      category: 'science',
      isGoogleNews: true,
    },
    {
      url: 'https://www.theguardian.com/science/rss',
      source: 'The Guardian',
      category: 'science',
    },
    {
      url: 'https://feeds.npr.org/1007/rss.xml',
      source: 'NPR News',
      category: 'science',
    },
    {
      url: 'https://www.cbsnews.com/latest/rss/science',
      source: 'CBS News',
      category: 'science',
    },
  ],
  culture: [
    {
      url: 'https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml',
      source: 'BBC News',
      category: 'culture',
    },
    {
      url: 'https://rss.nytimes.com/services/xml/rss/nyt/Arts.xml',
      source: 'The New York Times',
      category: 'culture',
    },
    {
      url: 'https://news.google.com/rss/search?q=site:cnn.com/entertainment+OR+site:cnn.com/style+when:7d&hl=en-US&gl=US&ceid=US:en',
      source: 'CNN',
      category: 'culture',
      isGoogleNews: true,
    },
    {
      url: 'https://news.google.com/rss/search?q=site:apnews.com/entertainment+OR+(site:apnews.com+arts+culture)+when:7d&hl=en-US&gl=US&ceid=US:en',
      source: 'Associated Press (AP)',
      category: 'culture',
      isGoogleNews: true,
    },
    {
      url: 'https://www.theguardian.com/uk/culture/rss',
      source: 'The Guardian',
      category: 'culture',
    },
    {
      url: 'https://feeds.npr.org/1008/rss.xml',
      source: 'NPR News',
      category: 'culture',
    },
    {
      url: 'https://www.cbsnews.com/latest/rss/entertainment',
      source: 'CBS News',
      category: 'culture',
    },
    {
      url: 'https://feeds.skynews.com/feeds/rss/entertainment.xml',
      source: 'Sky News',
      category: 'culture',
    },
  ],
  sports: [
    {
      url: 'https://feeds.bbci.co.uk/sport/rss.xml',
      source: 'BBC News',
      category: 'sports',
    },
    {
      url: 'https://www.theguardian.com/uk/sport/rss',
      source: 'The Guardian',
      category: 'sports',
    },
    {
      url: 'https://feeds.npr.org/1055/rss.xml',
      source: 'NPR News',
      category: 'sports',
    },
    {
      url: 'https://www.cbssports.com/rss/headlines/',
      source: 'CBS News',
      category: 'sports',
    },
    {
      url: 'https://www.skysports.com/rss/12040',
      source: 'Sky News',
      category: 'sports',
    },
    {
      url: 'https://news.google.com/rss/search?q=site:aljazeera.com/sports+when:7d&hl=en-US&gl=US&ceid=US:en',
      source: 'Al Jazeera English',
      category: 'sports',
      isGoogleNews: true,
    },
    {
      url: 'https://news.google.com/rss/search?q=site:nytimes.com/athletic+when:7d&hl=en-US&gl=US&ceid=US:en',
      source: 'The New York Times',
      category: 'sports',
      isGoogleNews: true,
    },
  ],
};

type CustomFeedItem = Parser.Item & {
  mediaThumbnail?: { $?: { url?: string } } | Array<{ $?: { url?: string } }>;
  mediaContent?:
    | { $?: { url?: string; width?: string } }
    | Array<{ $?: { url?: string; width?: string } }>;
  contentEncoded?: string;
  description?: string;
};

const parser: Parser<Record<string, unknown>, CustomFeedItem> = new Parser({
  timeout: 6500,
  headers: {
    'User-Agent': 'NewsLingoBot/2.0 (+https://newslingo.app)',
    Accept: 'application/rss+xml, application/xml, text/xml, */*',
  },
  customFields: {
    item: [
      ['media:thumbnail', 'mediaThumbnail'],
      ['media:content', 'mediaContent', { keepArray: true }],
      ['content:encoded', 'contentEncoded'],
      ['description', 'description'],
    ],
  },
});

interface CacheEntry {
  items: RawNewsItem[];
  timestamp: number;
}

const categoryCache = new Map<RssCategory, CacheEntry>();
const inFlightFetches = new Map<RssCategory, Promise<RawNewsItem[]>>();
const itemByIdCache = new Map<string, RawNewsItem>();

function rememberItemById(item: RawNewsItem): void {
  if (itemByIdCache.has(item.id)) {
    itemByIdCache.delete(item.id);
  } else if (itemByIdCache.size >= MAX_ITEM_CACHE_SIZE) {
    const oldestKey = itemByIdCache.keys().next().value;
    if (oldestKey) itemByIdCache.delete(oldestKey);
  }
  itemByIdCache.set(item.id, item);
}

const HTML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
  '&rsquo;': "'",
  '&lsquo;': "'",
  '&rdquo;': '"',
  '&ldquo;': '"',
  '&ndash;': '–',
  '&mdash;': '—',
  '&hellip;': '...',
};

export function cleanHtmlText(raw?: string): string {
  if (!raw) return '';
  let text = raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/(p|div|li|br|h[1-6])>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');

  text = text.replace(/&[a-zA-Z0-9#]+;/g, (entity) => {
    if (HTML_ENTITIES[entity]) return HTML_ENTITIES[entity];
    const decMatch = entity.match(/^&#(\d+);$/);
    if (decMatch) {
      return String.fromCodePoint(Number(decMatch[1]));
    }
    const hexMatch = entity.match(/^&#x([0-9a-fA-F]+);$/);
    if (hexMatch) {
      return String.fromCodePoint(parseInt(hexMatch[1], 16));
    }
    return ' ';
  });

  return text
    .replace(/Continue reading\.{0,3}/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripGoogleNewsSourceSuffix(title: string): string {
  return title
    .replace(
      /\s[-–—|]\s*(CNN|Reuters|AP News|Associated Press|The New York Times|New York Times|The Athletic|Al Jazeera|Al Jazeera English|The Guardian|BBC News|BBC|NPR|CBS News|Sky News)\s*$/i,
      ''
    )
    .trim();
}

function normalizeTitleForDedup(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 72);
}

export function generateArticleId(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 12);
}

function extractImageUrl(item: CustomFeedItem): string | undefined {
  // 1. media:content (birden fazla çözünürlük varsa en uygununu seç)
  if (Array.isArray(item.mediaContent) && item.mediaContent.length > 0) {
    let bestUrl: string | undefined;
    let bestWidth = 0;
    for (const media of item.mediaContent) {
      const url = media?.$?.url;
      const width = Number(media?.$?.width || 0);
      if (url && /^https?:\/\//i.test(url)) {
        if (width >= bestWidth && width <= 1200) {
          bestWidth = width;
          bestUrl = url;
        } else if (!bestUrl) {
          bestUrl = url;
        }
      }
    }
    if (bestUrl) return bestUrl;
  } else if (
    item.mediaContent &&
    !Array.isArray(item.mediaContent) &&
    item.mediaContent.$?.url
  ) {
    return item.mediaContent.$.url;
  }

  // 2. media:thumbnail
  if (Array.isArray(item.mediaThumbnail) && item.mediaThumbnail[0]?.$?.url) {
    return item.mediaThumbnail[0].$.url;
  }
  if (
    item.mediaThumbnail &&
    !Array.isArray(item.mediaThumbnail) &&
    item.mediaThumbnail.$?.url
  ) {
    return item.mediaThumbnail.$.url;
  }

  // 3. enclosure
  if (
    item.enclosure?.url &&
    (!item.enclosure.type || item.enclosure.type.startsWith('image/'))
  ) {
    return item.enclosure.url;
  }

  // 4. HTML içerisindeki ilk img etiketi (küçük izleme piksellerini hariç tut)
  const htmlCandidate =
    item.contentEncoded || item.content || item.description || '';
  const imgMatch = htmlCandidate.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (
    imgMatch?.[1] &&
    /^https?:\/\//i.test(imgMatch[1]) &&
    !/tracking|pixel|1x1/i.test(imgMatch[1])
  ) {
    return imgMatch[1];
  }

  return undefined;
}

const OFFLINE_FALLBACK_NEWS: RawNewsItem[] = [
  {
    id: generateArticleId('offline-solar-train-europe'),
    title: 'New solar-powered trains help European cities cut clean energy costs',
    link: 'https://www.bbc.com/news',
    pubDate: new Date().toISOString(),
    source: 'BBC News',
    category: 'general',
    snippet:
      'Several European railway stations are installing solar panels along train tracks to power daily commuter trains with clean electricity.',
    content:
      'Several European railway stations are installing solar panels along train tracks to power daily commuter trains with clean electricity. Engineers say the new project reduces energy bills and lowers carbon emissions across busy city routes. Local passengers have welcomed quieter and cleaner electric trains.',
  },
  {
    id: generateArticleId('offline-ai-translation-glasses'),
    title: 'Lightweight smart glasses help travelers read street signs in real time',
    link: 'https://www.bbc.com/news/technology',
    pubDate: new Date().toISOString(),
    source: 'BBC News',
    category: 'technology',
    snippet:
      'Technology researchers introduced lighter smart glasses that translate menus, train schedules, and street signs for tourists.',
    content:
      'Technology researchers introduced lighter smart glasses that translate menus, train schedules, and street signs for tourists. The glasses connect to a smartphone app and display short translations on a small lens screen. Battery life now lasts a full day of walking around a new city.',
  },
  {
    id: generateArticleId('offline-ocean-coral-garden'),
    title: 'Marine scientists plant heat-resistant coral gardens to protect sea life',
    link: 'https://www.theguardian.com/science',
    pubDate: new Date().toISOString(),
    source: 'The Guardian',
    category: 'science',
    snippet:
      'Marine biologists are growing stronger young corals in underwater nurseries to restore warm ocean reefs.',
    content:
      'Marine biologists are growing stronger young corals in underwater nurseries to restore warm ocean reefs. Fish and sea turtles are already returning to areas where new coral gardens were planted two years ago. Divers check the reefs every week to measure healthy growth.',
  },
  {
    id: generateArticleId('offline-community-library-cafes'),
    title: 'Evening library cafes bring young readers back to printed books',
    link: 'https://www.npr.org/sections/arts/',
    pubDate: new Date().toISOString(),
    source: 'NPR News',
    category: 'culture',
    snippet:
      'Public libraries in several cities are staying open later with quiet tea corners and weekly language reading clubs.',
    content:
      'Public libraries in several cities are staying open later with quiet tea corners and weekly language reading clubs. Students and working adults say evening hours give them a calm place to read without phone distractions. Book loans increased by twenty percent this season.',
  },
  {
    id: generateArticleId('offline-city-running-parks'),
    title: 'Free weekend park runs inspire thousands of first-time runners',
    link: 'https://www.bbc.com/sport',
    pubDate: new Date().toISOString(),
    source: 'BBC News',
    category: 'sports',
    snippet:
      'Community five-kilometer park walks and runs are attracting beginners of all ages every Saturday morning.',
    content:
      'Community five-kilometer park walks and runs are attracting beginners of all ages every Saturday morning. Volunteers organize the routes so people can jog or walk at their own comfortable pace. Doctors say regular group exercise improves both heart health and daily mood.',
  },
];

export function isValidCategory(value?: string | null): value is RssCategory {
  return (
    value === 'general' ||
    value === 'technology' ||
    value === 'science' ||
    value === 'culture' ||
    value === 'sports'
  );
}

/**
 * Her kaynağın en güncel haberlerini dengeli biçimde harmanlar (round-robin)
 * Böylece tek bir yüksek hacimli kaynak tüm akışı domine etmez, 10 kaynaktan da haber görünür.
 */
function mergeWithSourceDiversity(
  itemsBySource: RawNewsItem[][],
  maxItems: number
): RawNewsItem[] {
  const sortedBuckets = itemsBySource
    .filter((bucket) => bucket.length > 0)
    .map((bucket) =>
      [...bucket].sort(
        (a, b) => (Date.parse(b.pubDate) || 0) - (Date.parse(a.pubDate) || 0)
      )
    );

  const merged: RawNewsItem[] = [];
  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();

  const maxDepth = Math.max(0, ...sortedBuckets.map((b) => b.length));

  for (let round = 0; round < maxDepth && merged.length < maxItems; round += 1) {
    const roundCandidates: RawNewsItem[] = [];
    for (const bucket of sortedBuckets) {
      const candidate = bucket[round];
      if (candidate) {
        roundCandidates.push(candidate);
      }
    }

    roundCandidates.sort(
      (a, b) => (Date.parse(b.pubDate) || 0) - (Date.parse(a.pubDate) || 0)
    );

    for (const item of roundCandidates) {
      if (merged.length >= maxItems) break;
      const titleKey = normalizeTitleForDedup(item.title);
      if (seenIds.has(item.id) || (titleKey && seenTitles.has(titleKey))) {
        continue;
      }
      seenIds.add(item.id);
      if (titleKey) seenTitles.add(titleKey);
      merged.push(item);
    }
  }

  return merged;
}

async function fetchCategoryFromUpstream(
  safeCategory: RssCategory
): Promise<RawNewsItem[]> {
  const existingPromise = inFlightFetches.get(safeCategory);
  if (existingPromise) {
    return existingPromise;
  }

  const feeds = RSS_FEEDS[safeCategory] || RSS_FEEDS.general;

  const task = (async () => {
    try {
      const results = await Promise.allSettled(
        feeds.map(async (feedSource) => {
          const feed = await parser.parseURL(feedSource.url);
          const parsedItems: RawNewsItem[] = [];

          for (const item of (feed.items || []).slice(0, 8)) {
            const rawTitle = cleanHtmlText(item.title);
            const title = feedSource.isGoogleNews
              ? stripGoogleNewsSourceSuffix(rawTitle)
              : rawTitle;
            const link = (item.link || '').trim();

            if (!title || title.length < 15 || !link) continue;

            const fullText = cleanHtmlText(
              item.contentEncoded ||
                item.content ||
                item.contentSnippet ||
                item.description ||
                ''
            );
            const snippetRaw = cleanHtmlText(
              item.contentSnippet || item.description || fullText
            );

            // Google News RSS özetleri genelde başlık + kaynak adını tekrarlar; tekrarı engelle
            const isDuplicateOfTitle =
              feedSource.isGoogleNews &&
              normalizeTitleForDedup(
                stripGoogleNewsSourceSuffix(snippetRaw)
              ).startsWith(normalizeTitleForDedup(title).slice(0, 40));

            const snippet = isDuplicateOfTitle
              ? ''
              : snippetRaw.length > 210
              ? `${snippetRaw.slice(0, 207).trimEnd()}...`
              : snippetRaw;

            const content =
              !isDuplicateOfTitle && fullText
                ? fullText.slice(0, 2400)
                : snippet || title;

            const pubDate =
              item.isoDate || item.pubDate || new Date().toISOString();
            const id = generateArticleId(link);
            const imageUrl = extractImageUrl(item);

            const newsItem: RawNewsItem = {
              id,
              title,
              link,
              pubDate,
              source: feedSource.source,
              category: feedSource.category,
              snippet,
              content,
              imageUrl,
            };

            rememberItemById(newsItem);
            parsedItems.push(newsItem);
          }

          return parsedItems;
        })
      );

      const fulfilledBuckets: RawNewsItem[][] = [];
      for (const res of results) {
        if (res.status === 'fulfilled' && res.value.length > 0) {
          fulfilledBuckets.push(res.value);
        }
      }

      const merged = mergeWithSourceDiversity(fulfilledBuckets, 40);

      if (merged.length > 0) {
        categoryCache.set(safeCategory, {
          items: merged,
          timestamp: Date.now(),
        });
        return merged;
      }

      const previousCached = categoryCache.get(safeCategory);
      if (previousCached && previousCached.items.length > 0) {
        return previousCached.items;
      }

      const fallbacks = OFFLINE_FALLBACK_NEWS.filter(
        (n) => n.category === safeCategory || safeCategory === 'general'
      );
      for (const item of fallbacks) {
        rememberItemById(item);
      }
      return fallbacks;
    } finally {
      inFlightFetches.delete(safeCategory);
    }
  })();

  inFlightFetches.set(safeCategory, task);
  return task;
}

export interface FetchNewsResult {
  items: RawNewsItem[];
  updatedAt: string;
  cached: boolean;
  refreshIntervalMinutes: number;
  activeSources: string[];
}

export async function fetchNewsWithMeta(
  category: NewsCategory = 'general',
  limit = 30,
  options?: { forceRefresh?: boolean }
): Promise<FetchNewsResult> {
  const safeCategory: RssCategory =
    category === 'custom' ? 'general' : category;
  const now = Date.now();
  const cached = categoryCache.get(safeCategory);
  const forceRefresh = Boolean(options?.forceRefresh);

  // 1. Taze önbellek (< 20 dk): doğrudan dön (manuel yenileme 60 sn bekleme süresindeyse de önbellekten dön)
  if (cached && cached.items.length > 0) {
    const ageMs = now - cached.timestamp;
    const withinCooldown = ageMs < MANUAL_REFRESH_COOLDOWN_MS;

    if ((!forceRefresh && ageMs < CACHE_TTL_MS) || (forceRefresh && withinCooldown)) {
      const sliced = cached.items.slice(0, limit);
      return {
        items: sliced,
        updatedAt: new Date(cached.timestamp).toISOString(),
        cached: true,
        refreshIntervalMinutes: NEWS_REFRESH_INTERVAL_MINUTES,
        activeSources: Array.from(new Set(sliced.map((i) => i.source))),
      };
    }

    // 2. SWR penceresi (20–40 dk): kullanıcıya anında dön, arka planda tazele
    if (!forceRefresh && ageMs < STALE_TTL_MS) {
      void fetchCategoryFromUpstream(safeCategory);
      const sliced = cached.items.slice(0, limit);
      return {
        items: sliced,
        updatedAt: new Date(cached.timestamp).toISOString(),
        cached: true,
        refreshIntervalMinutes: NEWS_REFRESH_INTERVAL_MINUTES,
        activeSources: Array.from(new Set(sliced.map((i) => i.source))),
      };
    }
  }

  // 3. Önbellek yok, 40 dk'dan eski veya manuel yenileme (cooldown geçmiş): canlı çek
  const freshItems = await fetchCategoryFromUpstream(safeCategory);
  const latestEntry = categoryCache.get(safeCategory);
  const sliced = freshItems.slice(0, limit);

  return {
    items: sliced,
    updatedAt: new Date(latestEntry?.timestamp || Date.now()).toISOString(),
    cached: false,
    refreshIntervalMinutes: NEWS_REFRESH_INTERVAL_MINUTES,
    activeSources: Array.from(new Set(sliced.map((i) => i.source))),
  };
}

export async function fetchNewsByCategory(
  category: NewsCategory = 'general',
  limit = 30
): Promise<RawNewsItem[]> {
  const result = await fetchNewsWithMeta(category, limit);
  return result.items;
}

export async function findNewsItemById(id: string): Promise<RawNewsItem | null> {
  const existing = itemByIdCache.get(id);
  if (existing) return existing;

  for (const fallback of OFFLINE_FALLBACK_NEWS) {
    rememberItemById(fallback);
  }
  if (itemByIdCache.has(id)) {
    return itemByIdCache.get(id) || null;
  }

  const categories: RssCategory[] = [
    'general',
    'technology',
    'science',
    'culture',
    'sports',
  ];

  await Promise.allSettled(categories.map((cat) => fetchNewsByCategory(cat, 30)));
  return itemByIdCache.get(id) || null;
}
