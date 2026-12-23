const COMMON_ABBREVIATIONS = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'sr',
  'jr',
  'st',
  'vs',
  'etc',
  'inc',
  'ltd',
  'co',
  'corp',
  'gen',
  'gov',
  'sen',
  'rep',
  'jan',
  'feb',
  'mar',
  'apr',
  'jun',
  'jul',
  'aug',
  'sep',
  'sept',
  'oct',
  'nov',
  'dec',
  'no',
  'fig',
  'approx',
]);

/**
 * Kısaltmaları (U.S., U.K., Dr., Mr., Inc., e.g.) bölmeden
 * İngilizce metni doğal cümlelere ayırır.
 */
export function splitEnglishSentences(text: string): string[] {
  const cleaned = (text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const parts = cleaned.split(/\s+/);
  const sentences: string[] = [];
  let buffer: string[] = [];

  for (let i = 0; i < parts.length; i += 1) {
    const token = parts[i];
    buffer.push(token);

    const endsWithPunct = /[.!?]["'”’)\]]*$/.test(token);
    if (!endsWithPunct) continue;

    // Kısaltma veya çok noktalı kısaltma kontrolü (örn. U.S., U.K., e.g., i.e., Dr.)
    const stripped = token.replace(/["'”’)\]]+$/g, '');
    const isMultiDotInitialism = /^(?:[A-Za-z]\.){2,}$/.test(stripped);
    const bareLower = stripped.replace(/\.$/, '').toLowerCase();
    const isCommonAbbrev =
      stripped.endsWith('.') &&
      (COMMON_ABBREVIATIONS.has(bareLower) || /^[a-z]$/.test(bareLower));

    const nextToken = parts[i + 1];
    const nextStartsLower = Boolean(nextToken && /^[a-z]/.test(nextToken));

    if (
      (isMultiDotInitialism || isCommonAbbrev) &&
      nextToken &&
      (nextStartsLower || isCommonAbbrev)
    ) {
      continue;
    }

    sentences.push(buffer.join(' ').trim());
    buffer = [];
  }

  if (buffer.length > 0) {
    sentences.push(buffer.join(' ').trim());
  }

  return sentences.filter(Boolean);
}

/**
 * 0–999 arası tam sayıları İngilizce kelimeye çevirir (konuşma eşleştirmesi için: "14" ↔ "fourteen").
 */
const ONES = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];

const TENS = [
  '',
  '',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
];

export function integerToEnglishWords(n: number): string | null {
  if (!Number.isInteger(n) || n < 0 || n > 999) return null;
  if (n < 20) return ONES[n];
  if (n < 100) {
    const t = Math.floor(n / 10);
    const r = n % 10;
    return r === 0 ? TENS[t] : `${TENS[t]} ${ONES[r]}`;
  }
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (rem === 0) return `${ONES[h]} hundred`;
  return `${ONES[h]} hundred ${integerToEnglishWords(rem)}`;
}
