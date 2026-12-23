import { GoogleGenAI, Schema, Type } from '@google/genai';
import {
  CefrLevel,
  NewsCategory,
  SimplifiedArticle,
  WordLookupResult,
  WritingFeedback,
} from '@/types';

const CANDIDATE_MODELS = [
  process.env.GEMINI_MODEL?.trim(),
  'gemini-3.5-flash-lite',
  'gemini-3-flash-preview',
  'gemini-2.5-flash',
].filter((m): m is string => Boolean(m));

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithFallbackModel(
  ai: GoogleGenAI,
  params: {
    contents: string;
    systemInstruction: string;
    responseSchema: Schema;
    temperature: number;
  }
) {
  let lastError: unknown;
  const activeModels = [...CANDIDATE_MODELS];

  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt > 0) {
      await sleep(1200);
    }

    for (let i = 0; i < activeModels.length; i += 1) {
      const model = activeModels[i];
      try {
        return await ai.models.generateContent({
          model,
          contents: params.contents,
          config: {
            systemInstruction: params.systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: params.responseSchema,
            temperature: params.temperature,
          },
        });
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isNotFound =
          msg.includes('404') ||
          msg.includes('NOT_FOUND') ||
          msg.includes('no longer available');
        const isTransientOverload =
          msg.includes('503') || msg.includes('UNAVAILABLE');

        if (isNotFound) {
          continue;
        }
        if (isTransientOverload) {
          continue;
        }
        throw err;
      }
    }
  }

  throw lastError;
}

const simplifiedServerCache = new Map<string, SimplifiedArticle>();
const wordServerCache = new Map<string, WordLookupResult>();

export function getGeminiApiKey(): string | null {
  const raw = process.env.GEMINI_API_KEY?.trim();
  if (!raw) return null;
  if (
    raw.startsWith('buraya_') ||
    raw.startsWith('your_') ||
    raw === 'GEMINI_API_KEY'
  ) {
    return null;
  }
  return raw;
}

export function isGeminiConfigured(): boolean {
  return getGeminiApiKey() !== null;
}

const simplifiedArticleSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    a2Title: {
      type: Type.STRING,
      description: 'Short, clear CEFR A2 English headline for the news story.',
    },
    a2TitleTr: {
      type: Type.STRING,
      description: 'Natural Turkish translation of the A2 headline.',
    },
    paragraphs: {
      type: Type.ARRAY,
      description:
        '3 to 4 short CEFR A2 paragraphs (total 120-160 words) with natural Turkish translations.',
      items: {
        type: Type.OBJECT,
        properties: {
          en: {
            type: Type.STRING,
            description: 'Short paragraph written in clear CEFR A2 English.',
          },
          tr: {
            type: Type.STRING,
            description: 'Natural Turkish translation of this paragraph.',
          },
        },
        required: ['en', 'tr'],
      },
    },
    keyVocabulary: {
      type: Type.ARRAY,
      description:
        '5 useful English vocabulary words appearing in the A2 text with Turkish meaning and simple A2 example sentence.',
      items: {
        type: Type.OBJECT,
        properties: {
          word: {
            type: Type.STRING,
            description: 'English word from the A2 article.',
          },
          tr: {
            type: Type.STRING,
            description: 'Contextual Turkish meaning of the word.',
          },
          example: {
            type: Type.STRING,
            description: 'Short A2-level English example sentence.',
          },
        },
        required: ['word', 'tr', 'example'],
      },
    },
    speakingSentences: {
      type: Type.ARRAY,
      description:
        '4 short, clear A2 English sentences (6 to 12 words each) from the story for speaking practice.',
      items: {
        type: Type.STRING,
      },
    },
    writingPromptEn: {
      type: Type.STRING,
      description:
        'Simple A2 English question asking the learner to summarize or share an opinion in 2-3 sentences.',
    },
    writingPromptTr: {
      type: Type.STRING,
      description: 'Turkish translation of writingPromptEn.',
    },
  },
  required: [
    'a2Title',
    'a2TitleTr',
    'paragraphs',
    'keyVocabulary',
    'speakingSentences',
    'writingPromptEn',
    'writingPromptTr',
  ],
};

const wordLookupSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    word: {
      type: Type.STRING,
      description: 'The clicked word as used in the sentence.',
    },
    baseForm: {
      type: Type.STRING,
      description: 'Dictionary base form (lemma) of the word in lowercase.',
    },
    partOfSpeech: {
      type: Type.STRING,
      description:
        'Part of speech in Turkish with English in parentheses, e.g. "Fiil (Verb)", "İsim (Noun)", "Sıfat (Adjective)", "Zarf (Adverb)".',
    },
    translationTr: {
      type: Type.STRING,
      description:
        'Exact Turkish translation matching the word meaning in the given context sentence (1-4 words).',
    },
    simpleDefinitionEn: {
      type: Type.STRING,
      description:
        'Very short CEFR A1-A2 English definition explaining the word in this context (max 14 words).',
    },
  },
  required: [
    'word',
    'baseForm',
    'partOfSpeech',
    'translationTr',
    'simpleDefinitionEn',
  ],
};

export interface SimplifyArticleInput {
  id: string;
  level?: CefrLevel;
  title: string;
  contentOrSnippet: string;
  source: string;
  link?: string;
  publishedAt?: string;
  imageUrl?: string;
  category?: NewsCategory;
  isCustom?: boolean;
}

function buildFallbackSimplifiedArticle(
  input: SimplifyArticleInput
): SimplifiedArticle {
  const rawText = (input.contentOrSnippet || input.title).trim();
  const sentences = rawText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const grouped: string[] = [];
  if (sentences.length <= 2) {
    grouped.push(input.title.endsWith('.') ? input.title : `${input.title}.`);
    if (rawText && rawText !== input.title) {
      grouped.push(rawText);
    }
    grouped.push(
      `This news report was published by ${input.source || 'an international news source'}. Add your Gemini API key in .env.local to see full CEFR A2 simplification and Turkish translations.`
    );
  } else {
    for (let i = 0; i < Math.min(sentences.length, 6); i += 2) {
      grouped.push(sentences.slice(i, i + 2).join(' '));
    }
  }

  const paragraphs = grouped.slice(0, 4).map((en, idx) => ({
    en,
    tr:
      idx === grouped.length - 1 && sentences.length <= 2
        ? 'Tam CEFR A2 sadeleştirmesi ve gerçek Türkçe paragraf çevirileri için .env.local dosyasına GEMINI_API_KEY ekleyin.'
        : 'Önizleme modu: Gerçek Türkçe paragraf çevirisi GEMINI_API_KEY tanımlandığında otomatik üretilir.',
  }));

  return {
    id: input.id,
    level: input.level || 'A2',
    originalTitle: input.title,
    a2Title: input.title,
    a2TitleTr:
      'Önizleme Modu — Türkçe başlık çevirisi için GEMINI_API_KEY tanımlayın',
    source: input.source || 'News Source',
    publishedAt: input.publishedAt || new Date().toISOString(),
    paragraphs,
    keyVocabulary: [
      {
        word: 'report',
        tr: 'haber, rapor',
        example: 'This report explains an important event today.',
      },
      {
        word: 'world',
        tr: 'dünya',
        example: 'People around the world read daily news.',
      },
      {
        word: 'change',
        tr: 'değişim, değiştirmek',
        example: 'New technology can change daily life.',
      },
    ],
    speakingSentences: paragraphs.slice(0, 3).map((p) => p.en.split('.')[0] + '.'),
    writingPromptEn:
      'What is this news about? Write 2 or 3 simple sentences in your own words.',
    writingPromptTr:
      'Bu haber ne hakkında? Kendi cümlelerinle 2-3 basit İngilizce cümle yaz.',
    originalUrl: input.link,
    originalText: rawText,
    imageUrl: input.imageUrl,
    category: input.category,
    isDemoFallback: true,
    fallbackNotice:
      'GEMINI_API_KEY henüz ayarlanmadığı için önizleme modu gösteriliyor. Gerçek Gemini 2.5 Flash A2 sadeleştirmesi ve Türkçe çeviri için .env.local dosyasına API anahtarınızı ekleyin.',
  };
}

export async function simplifyArticleWithGemini(
  input: SimplifyArticleInput
): Promise<SimplifiedArticle> {
  const level: CefrLevel = input.level === 'B1' ? 'B1' : 'A2';
  const cacheKey = `${input.id}::${level}`;

  if (input.id && simplifiedServerCache.has(cacheKey)) {
    return simplifiedServerCache.get(cacheKey)!;
  }

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return buildFallbackSimplifiedArticle({ ...input, level });
  }

  const ai = new GoogleGenAI({ apiKey });

  const levelGuidelines =
    level === 'B1'
      ? `Rewrite the provided English text into clear, natural CEFR B1 (Intermediate) English:
1. Write 3 to 4 medium paragraphs (total around 185-240 words).
2. Use natural CEFR B1 vocabulary and intermediate structures (Present Perfect, past tenses, simple relative clauses with "who/which/that", conditionals, and connectors like "although", "however", "therefore", "while", "as a result").
3. Avoid overly obscure C2 academic jargon, and explain specialized terms naturally in context.
4. Stay strictly faithful to the facts in the provided headline and text. Do not invent names, numbers, or events.
5. Provide accurate, natural Turkish translations for the B1 headline and every paragraph.
6. Select 5 B1-level key vocabulary words from your text, with contextual Turkish meanings and clear B1 example sentences.
7. Provide 4 clear B1 sentences (9-16 words each) from your text for speaking practice, and an engaging B1 writing prompt (asking for a 3-4 sentence summary and opinion).`
      : `Rewrite the provided news article into clear, engaging CEFR A2 (Pre-Intermediate) English:
1. Write 3 to 4 short paragraphs (total around 120-160 words).
2. Use simple, everyday vocabulary and short sentences (mostly Present Simple, Past Simple, Present Continuous, and basic connectors such as "because", "so", "but", "when", "after").
3. Avoid complex passive structures, rare idioms, and advanced academic jargon. If a special term is essential, explain it simply.
4. Stay strictly faithful to the facts in the provided headline and text. Do not invent names, numbers, or events that are not supported by the source text.
5. Provide accurate, natural Turkish translations for the A2 headline and every paragraph.
6. Select 5 helpful vocabulary words that actually appear in your A2 paragraphs, with contextual Turkish meanings and short A2 example sentences.
7. Provide 4 short sentences (6-12 words each) from your A2 text for speaking practice.`;

  const systemInstruction = `You are an expert ESL/EFL teacher specializing in CEFR ${level} level English for Turkish learners.\n${levelGuidelines}`;

  const userPrompt = `Target CEFR Level: ${level}
Source: ${input.source}
Original Headline: ${input.title}
Original Content / Summary:
${input.contentOrSnippet || input.title}
${input.link ? `Reference Link: ${input.link}` : ''}`;

  const response = await generateWithFallbackModel(ai, {
    contents: userPrompt,
    systemInstruction,
    responseSchema: simplifiedArticleSchema,
    temperature: 0.2,
  });

  if (!response.text) {
    throw new Error('Gemini API boş yanıt döndürdü.');
  }

  const parsed = JSON.parse(response.text) as Omit<
    SimplifiedArticle,
    'id' | 'originalTitle' | 'source' | 'publishedAt'
  >;

  const simplified: SimplifiedArticle = {
    id: input.id,
    level,
    originalTitle: input.title,
    a2Title: parsed.a2Title,
    a2TitleTr: parsed.a2TitleTr,
    source: input.source,
    publishedAt: input.publishedAt || new Date().toISOString(),
    paragraphs: parsed.paragraphs,
    keyVocabulary: parsed.keyVocabulary,
    speakingSentences: parsed.speakingSentences,
    writingPromptEn: parsed.writingPromptEn,
    writingPromptTr: parsed.writingPromptTr,
    originalUrl: input.link,
    originalText: input.contentOrSnippet,
    imageUrl: input.imageUrl,
    category: input.category,
    isCustom: input.isCustom,
  };

  if (input.id) {
    simplifiedServerCache.set(cacheKey, simplified);
  }

  return simplified;
}

const MINI_FALLBACK_DICTIONARY: Record<
  string,
  { pos: string; tr: string; def: string }
> = {
  news: {
    pos: 'İsim (Noun)',
    tr: 'haber, haberler',
    def: 'Information about important recent events.',
  },
  report: {
    pos: 'İsim / Fiil (Noun / Verb)',
    tr: 'rapor, haber bildirmek',
    def: 'A spoken or written description of an event.',
  },
  world: {
    pos: 'İsim (Noun)',
    tr: 'dünya',
    def: 'The Earth and all the people and countries on it.',
  },
  people: {
    pos: 'İsim (Noun)',
    tr: 'insanlar, kişiler',
    def: 'Men, women, and children.',
  },
  government: {
    pos: 'İsim (Noun)',
    tr: 'hükümet, yönetim',
    def: 'The group of people who control and lead a country.',
  },
  country: {
    pos: 'İsim (Noun)',
    tr: 'ülke',
    def: 'An area of land that has its own government.',
  },
  city: {
    pos: 'İsim (Noun)',
    tr: 'şehir, kent',
    def: 'A large and important town where many people live.',
  },
  new: {
    pos: 'Sıfat (Adjective)',
    tr: 'yeni',
    def: 'Made, bought, or discovered recently.',
  },
  clean: {
    pos: 'Sıfat / Fiil (Adjective / Verb)',
    tr: 'temiz, temizlemek',
    def: 'Free from dirt or pollution.',
  },
  energy: {
    pos: 'İsim (Noun)',
    tr: 'enerji',
    def: 'Power from electricity, sun, wind, or fuel.',
  },
  help: {
    pos: 'Fiil / İsim (Verb / Noun)',
    tr: 'yardım etmek, yardım',
    def: 'To make it easier for someone to do something.',
  },
  say: {
    pos: 'Fiil (Verb)',
    tr: 'söylemek, belirtmek',
    def: 'To speak words or share information.',
  },
  make: {
    pos: 'Fiil (Verb)',
    tr: 'yapmak, üretmek',
    def: 'To create, build, or cause something.',
  },
  change: {
    pos: 'Fiil / İsim (Verb / Noun)',
    tr: 'değiştirmek, değişim',
    def: 'To become different or make something different.',
  },
  scientist: {
    pos: 'İsim (Noun)',
    tr: 'bilim insanı',
    def: 'A person who studies science and does research.',
  },
  technology: {
    pos: 'İsim (Noun)',
    tr: 'teknoloji',
    def: 'Modern machines, computers, and scientific tools.',
  },
  health: {
    pos: 'İsim (Noun)',
    tr: 'sağlık',
    def: 'The condition of a person’s body or mind.',
  },
  project: {
    pos: 'İsim (Noun)',
    tr: 'proje, çalışma',
    def: 'A planned piece of work with a clear goal.',
  },
  year: {
    pos: 'İsim (Noun)',
    tr: 'yıl, sene',
    def: 'A period of twelve months.',
  },
  today: {
    pos: 'Zarf / İsim (Adverb / Noun)',
    tr: 'bugün',
    def: 'On this present day.',
  },
};

function stemSimpleEnglishWord(lower: string): string {
  if (MINI_FALLBACK_DICTIONARY[lower]) return lower;
  if (lower.endsWith('ies') && lower.length > 4) {
    const candidate = `${lower.slice(0, -3)}y`;
    if (MINI_FALLBACK_DICTIONARY[candidate]) return candidate;
  }
  if (lower.endsWith('es') && lower.length > 3) {
    const candidate = lower.slice(0, -2);
    if (MINI_FALLBACK_DICTIONARY[candidate]) return candidate;
  }
  if (lower.endsWith('s') && lower.length > 3) {
    const candidate = lower.slice(0, -1);
    if (MINI_FALLBACK_DICTIONARY[candidate]) return candidate;
  }
  if (lower.endsWith('ed') && lower.length > 4) {
    const candidate = lower.slice(0, -2);
    if (MINI_FALLBACK_DICTIONARY[candidate]) return candidate;
    const candidateE = `${lower.slice(0, -2)}e`;
    if (MINI_FALLBACK_DICTIONARY[candidateE]) return candidateE;
  }
  if (lower.endsWith('ing') && lower.length > 5) {
    const candidate = lower.slice(0, -3);
    if (MINI_FALLBACK_DICTIONARY[candidate]) return candidate;
    const candidateE = `${lower.slice(0, -3)}e`;
    if (MINI_FALLBACK_DICTIONARY[candidateE]) return candidateE;
  }
  return lower;
}

export async function lookupWordWithGemini(input: {
  word: string;
  contextSentence: string;
  level?: CefrLevel;
}): Promise<WordLookupResult> {
  const level: CefrLevel = input.level === 'B1' ? 'B1' : 'A2';
  const cleanedWord = input.word
    .replace(/^[^a-zA-Z0-9'-]+|[^a-zA-Z0-9'-]+$/g, '')
    .trim();

  if (!cleanedWord) {
    throw new Error('Geçerli bir kelime seçilmedi.');
  }

  const lower = cleanedWord.toLowerCase();
  const contextTrimmed = (input.contextSentence || cleanedWord)
    .trim()
    .slice(0, 300);
  const cacheKey = `${level}::${lower}::${contextTrimmed}`;

  if (wordServerCache.has(cacheKey)) {
    return wordServerCache.get(cacheKey)!;
  }

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    const base = stemSimpleEnglishWord(lower);
    const hit = MINI_FALLBACK_DICTIONARY[base];
    return {
      word: cleanedWord,
      baseForm: base,
      partOfSpeech: hit ? hit.pos : 'Kelime (Word)',
      translationTr: hit
        ? hit.tr
        : 'Bağlam içi çeviri için GEMINI_API_KEY gerekli',
      simpleDefinitionEn: hit
        ? hit.def
        : 'Add GEMINI_API_KEY in .env.local to see context-aware translation and A2 explanation.',
      isDemoFallback: true,
      fallbackNotice:
        'Tam bağlam içi Türkçe çeviri için .env.local dosyasına GEMINI_API_KEY ekleyin.',
    };
  }

  const ai = new GoogleGenAI({ apiKey });

  const systemInstruction = `You are a bilingual English-Turkish dictionary assistant for CEFR ${level} learners.
Given an English word and the exact sentence where it appears:
1. Determine the EXACT meaning of the word in THAT specific sentence context (for example, if "run" is used as "run a company", translate it as "yönetmek, işletmek", NOT "koşmak").
2. Provide its lowercase dictionary base form (lemma).
3. Provide the part of speech in format like "Fiil (Verb)", "İsim (Noun)", "Sıfat (Adjective)", "Zarf (Adverb)", "Edat (Preposition)", or "Bağlaç (Conjunction)".
4. Give a concise, natural Turkish translation (1-4 words).
5. Write a very short, easy CEFR ${level === 'B1' ? 'A2-B1' : 'A1-A2'} English explanation (maximum 16 words).`;

  const response = await generateWithFallbackModel(ai, {
    contents: `Target word: "${cleanedWord}"
Context sentence: "${contextTrimmed}"`,
    systemInstruction,
    responseSchema: wordLookupSchema,
    temperature: 0.1,
  });

  if (!response.text) {
    throw new Error('Kelime çevirisi alınamadı.');
  }

  const result = JSON.parse(response.text) as WordLookupResult;
  wordServerCache.set(cacheKey, result);
  return result;
}

const writingFeedbackSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    score: {
      type: Type.INTEGER,
      description:
        '0 to 100 score reflecting CEFR A2 clarity, relevance to the news story, and basic grammar.',
    },
    correctedText: {
      type: Type.STRING,
      description:
        'The learner’s English sentences with grammar, spelling, and punctuation errors fixed while keeping their original meaning.',
    },
    naturalAlternative: {
      type: Type.STRING,
      description:
        'A natural, smooth CEFR A2-B1 bridge version of the learner’s summary (2-4 short sentences).',
    },
    explanationTr: {
      type: Type.STRING,
      description:
        'Short, warm, motivating feedback in Turkish highlighting what they did well and 1-2 key tips.',
    },
    mistakes: {
      type: Type.ARRAY,
      description:
        'Up to 4 most important grammar, vocabulary, or spelling corrections. Empty array if there are no mistakes.',
      items: {
        type: Type.OBJECT,
        properties: {
          original: {
            type: Type.STRING,
            description: 'The exact phrase or word with an error from userText.',
          },
          fixed: {
            type: Type.STRING,
            description: 'The corrected English word or phrase.',
          },
          reasonTr: {
            type: Type.STRING,
            description:
              'Simple, clear Turkish explanation suitable for an A2 learner.',
          },
        },
        required: ['original', 'fixed', 'reasonTr'],
      },
    },
  },
  required: [
    'score',
    'correctedText',
    'naturalAlternative',
    'explanationTr',
    'mistakes',
  ],
};

export async function evaluateWritingWithGemini(input: {
  articleTitle?: string;
  articleSummary: string;
  userText: string;
  level?: CefrLevel;
}): Promise<WritingFeedback> {
  const level: CefrLevel = input.level === 'B1' ? 'B1' : 'A2';
  const trimmedUserText = input.userText.trim();
  const apiKey = getGeminiApiKey();

  if (!apiKey) {
    return {
      score: 75,
      correctedText: trimmedUserText,
      naturalAlternative:
        'This news story shares an important update. Many people are following these new developments closely.',
      explanationTr:
        'Önizleme modu: Gerçek yapay zeka dilbilgisi düzeltmesi ve kişisel puanlama için .env.local dosyasında GEMINI_API_KEY tanımlı olmalıdır.',
      mistakes: [],
      isDemoFallback: true,
    };
  }

  const ai = new GoogleGenAI({ apiKey });
  const nextBridge = level === 'B1' ? 'B1-B2' : 'A2-B1';

  const systemInstruction = `You are a supportive, encouraging ESL writing coach for Turkish-speaking CEFR ${level} English learners.
Evaluate the learner's 2-4 sentence summary or opinion about the provided news article:
1. Be encouraging and fair for CEFR ${level} level.
2. Fix grammar, spelling, word order, and tense errors in "correctedText" while preserving the learner's own voice.
3. Provide a slightly smoother, natural ${nextBridge} version in "naturalAlternative".
4. Write a short, friendly Turkish feedback note in "explanationTr" (2-3 sentences).
5. Focus on at most 3 to 4 most helpful corrections in "mistakes" with simple Turkish explanations ("reasonTr"). If the learner's English has no mistakes, return an empty "mistakes" array.`;

  const contents = `Article Headline: ${input.articleTitle || 'News Article'}
Article A2 Text:
${input.articleSummary.slice(0, 2000)}

Learner's Written Summary:
"${trimmedUserText}"`;

  const response = await generateWithFallbackModel(ai, {
    contents,
    systemInstruction,
    responseSchema: writingFeedbackSchema,
    temperature: 0.2,
  });

  if (!response.text) {
    throw new Error('Yazma değerlendirmesi alınamadı.');
  }

  return JSON.parse(response.text) as WritingFeedback;
}
