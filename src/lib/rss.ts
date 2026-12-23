import crypto from 'crypto';
import Parser from 'rss-parser';
import { NewsCategory, RawNewsItem } from '@/types';

interface FeedSource {
  url: string;
  source: string;
  category: NewsCategory;
}

type RssCategory = Exclude<NewsCategory, 'custom'>;

export const RSS_FEEDS: Record<RssCategory, FeedSource[]> = {
  general: [
    {
      url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
      source: 'BBC News',
      category: 'general',
    },
    {
      url: 'https://feeds.npr.org/1001/rss.xml',
      source: 'NPR News',
      category: 'general',
    },
    {
      url: 'https://www.theguardian.com/world/rss',
      source: 'The Guardian',
      category: 'general',
    },
  ],
  technology: [
    {
      url: 'https://feeds.bbci.co.uk/news/technology/rss.xml',
      source: 'BBC Tech',
      category: 'technology',
    },
    {
      url: 'https://www.theguardian.com/uk/technology/rss',
      source: 'The Guardian',
      category: 'technology',
    },
    {
      url: 'https://feeds.npr.org/1019/rss.xml',
      source: 'NPR Tech',
      category: 'technology',
    },
  ],
  science: [
    {
      url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml',
      source: 'BBC Science',
      category: 'science',
    },
    {
      url: 'https://www.theguardian.com/science/rss',
      source: 'The Guardian',
      category: 'science',
    },
    {
      url: 'https://feeds.npr.org/1007/rss.xml',
      source: 'NPR Science',
      category: 'science',
    },
  ],
  culture: [
    {
      url: 'https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml',
      source: 'BBC Culture',
      category: 'culture',
    },
    {
      url: 'https://www.theguardian.com/uk/culture/rss',
      source: 'The Guardian',
      category: 'culture',
    },
    {
      url: 'https://feeds.npr.org/1008/rss.xml',
      source: 'NPR Culture',
      category: 'culture',
    },
  ],
  sports: [
    {
      url: 'https://feeds.bbci.co.uk/sport/rss.xml',
      source: 'BBC Sport',
      category: 'sports',
    },
    {
      url: 'https://www.theguardian.com/uk/sport/rss',
      source: 'The Guardian',
      category: 'sports',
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
  timeout: 8000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (compatible; NewsLingoA2/1.0)',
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

const CACHE_TTL_MS = 30 * 60 * 1000; // 30 dakika

interface CacheEntry {
  items: RawNewsItem[];
  timestamp: number;
}

const categoryCache = new Map<NewsCategory, CacheEntry>();
const itemByIdCache = new Map<string, RawNewsItem>();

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

  text = text.replace(
    /&[a-zA-Z0-9#]+;/g,
    (entity) => {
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
    }
  );

  return text
    .replace(/Continue reading\.{0,3}/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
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

  // 4. HTML içerisindeki ilk img etiketi
  const htmlCandidate = item.contentEncoded || item.content || item.description || '';
  const imgMatch = htmlCandidate.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (imgMatch?.[1] && /^https?:\/\//i.test(imgMatch[1])) {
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
    source: 'BBC Tech',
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
    source: 'NPR Culture',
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
    source: 'BBC Sport',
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

export async function fetchNewsByCategory(
  category: NewsCategory = 'general',
  limit = 15
): Promise<RawNewsItem[]> {
  const safeCategory: RssCategory =
    category === 'custom' ? 'general' : category;
  const now = Date.now();
  const cached = categoryCache.get(safeCategory);
  if (cached && now - cached.timestamp < CACHE_TTL_MS && cached.items.length > 0) {
    return cached.items.slice(0, limit);
  }

  const feeds = RSS_FEEDS[safeCategory] || RSS_FEEDS.general;

  const results = await Promise.allSettled(
    feeds.map(async (feedSource) => {
      const feed = await parser.parseURL(feedSource.url);
      const parsedItems: RawNewsItem[] = [];

      for (const item of (feed.items || []).slice(0, 10)) {
        const title = cleanHtmlText(item.title);
        const link = (item.link || '').trim();
        if (!title || !link) continue;

        const fullText = cleanHtmlText(
          item.contentEncoded || item.content || item.contentSnippet || item.description || ''
        );
        const snippetBase = cleanHtmlText(
          item.contentSnippet || item.description || fullText
        );

        const snippet =
          snippetBase.length > 210
            ? `${snippetBase.slice(0, 207).trimEnd()}...`
            : snippetBase || title;

        const content = fullText ? fullText.slice(0, 2400) : snippet;

        const pubDate = item.isoDate || item.pubDate || new Date().toISOString();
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

        itemByIdCache.set(id, newsItem);
        parsedItems.push(newsItem);
      }

      return parsedItems;
    })
  );

  const merged: RawNewsItem[] = [];
  const seenIds = new Set<string>();

  for (const res of results) {
    if (res.status === 'fulfilled') {
      for (const item of res.value) {
        if (!seenIds.has(item.id)) {
          seenIds.add(item.id);
          merged.push(item);
        }
      }
    }
  }

  merged.sort((a, b) => {
    const timeA = Date.parse(a.pubDate) || 0;
    const timeB = Date.parse(b.pubDate) || 0;
    return timeB - timeA;
  });

  if (merged.length === 0) {
    const fallbacks = OFFLINE_FALLBACK_NEWS.filter(
      (n) => n.category === safeCategory || safeCategory === 'general'
    );
    for (const item of fallbacks) {
      itemByIdCache.set(item.id, item);
    }
    return fallbacks.slice(0, limit);
  }

  const finalItems = merged.slice(0, limit);
  categoryCache.set(safeCategory, {
    items: finalItems,
    timestamp: now,
  });

  return finalItems;
}

export async function findNewsItemById(id: string): Promise<RawNewsItem | null> {
  const existing = itemByIdCache.get(id);
  if (existing) return existing;

  for (const fallback of OFFLINE_FALLBACK_NEWS) {
    itemByIdCache.set(fallback.id, fallback);
  }
  if (itemByIdCache.has(id)) {
    return itemByIdCache.get(id) || null;
  }

  const categories: NewsCategory[] = [
    'general',
    'technology',
    'science',
    'culture',
    'sports',
  ];

  await Promise.allSettled(categories.map((cat) => fetchNewsByCategory(cat, 15)));
  return itemByIdCache.get(id) || null;
}
