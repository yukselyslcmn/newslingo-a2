import { GoogleGenAI, Schema, Type } from '@google/genai';
import {
  CefrLevel,
  ClozeExercise,
  DailyBriefingData,
  GrammarPoint,
  NewsCategory,
  QuizQuestion,
  SimplifiedArticle,
  SpeechEvaluationResult,
  WordLookupResult,
  WritingFeedback,
} from '@/types';
import {
  getCachedArticleFromSupabase,
  saveCachedArticleToSupabase,
} from '@/lib/supabaseCache';

const CANDIDATE_MODELS = [
  process.env.GEMINI_MODEL?.trim(),
  'gemini-flash-lite-latest',
  'gemini-3.1-flash-lite-preview',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-flash-latest',
  'gemini-3-flash-preview',
  'gemma-4-26b-a4b-it',
  'gemma-4-31b-it',
].filter((m): m is string => Boolean(m));

const AUDIO_CANDIDATE_MODELS = [
  process.env.GEMINI_AUDIO_MODEL?.trim(),
  'gemini-3.5-flash',
  'gemini-flash-latest',
  'gemini-3.1-flash-lite-preview',
  'gemini-3.5-flash-lite',
  'gemini-3-flash-preview',
].filter((m): m is string => Boolean(m));

// 429 kota veya 404 veren modelleri geçici olarak atla (her istekte zaman kaybetme)
const modelCooldownUntil = new Map<string, number>();

const VALID_CEFR_LEVELS = new Set<CefrLevel>(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);

export function normalizeCefrLevel(value?: unknown): CefrLevel {
  if (typeof value === 'string') {
    const upper = value.trim().toUpperCase() as CefrLevel;
    if (VALID_CEFR_LEVELS.has(upper)) {
      return upper;
    }
  }
  return 'A2';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithFallbackModel(
  ai: GoogleGenAI,
  params: {
    contents: unknown;
    systemInstruction: string;
    responseSchema: Schema;
    temperature: number;
    models?: string[];
  }
) {
  let lastError: unknown;
  const allModels = [...(params.models || CANDIDATE_MODELS)];
  const now = Date.now();
  const readyModels = allModels.filter(
    (m) => (modelCooldownUntil.get(m) || 0) <= now
  );
  const activeModels = readyModels.length > 0 ? readyModels : allModels;

  for (let i = 0; i < activeModels.length; i += 1) {
    const model = activeModels[i];
    try {
      return await ai.models.generateContent({
        model,
        contents: params.contents as string,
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
      const isQuotaExhausted =
        msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');

      if (isNotFound) {
        modelCooldownUntil.set(model, Date.now() + 60 * 60 * 1000);
        continue;
      }
      if (isQuotaExhausted) {
        modelCooldownUntil.set(model, Date.now() + 5 * 60 * 1000);
        continue;
      }
      if (isTransientOverload) {
        await sleep(400);
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

const MAX_RAM_ARTICLES = 120;
const simplifiedServerCache = new Map<string, SimplifiedArticle>();
const wordServerCache = new Map<string, WordLookupResult>();

function rememberSimplifiedInRam(key: string, value: SimplifiedArticle): void {
  if (simplifiedServerCache.has(key)) {
    simplifiedServerCache.delete(key);
  } else if (simplifiedServerCache.size >= MAX_RAM_ARTICLES) {
    const oldest = simplifiedServerCache.keys().next().value;
    if (oldest) simplifiedServerCache.delete(oldest);
  }
  simplifiedServerCache.set(key, value);
}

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
      description: 'Short, clear headline written at the target CEFR level.',
    },
    a2TitleTr: {
      type: Type.STRING,
      description: 'Natural Turkish translation of the headline.',
    },
    paragraphs: {
      type: Type.ARRAY,
      description:
        '3 to 4 paragraphs written at the target CEFR level with natural Turkish translations.',
      items: {
        type: Type.OBJECT,
        properties: {
          en: {
            type: Type.STRING,
            description: 'Paragraph written in clear target CEFR English.',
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
        '5 useful English vocabulary words appearing in the text with Turkish meaning and example sentence.',
      items: {
        type: Type.OBJECT,
        properties: {
          word: {
            type: Type.STRING,
            description: 'English word from the article.',
          },
          tr: {
            type: Type.STRING,
            description: 'Contextual Turkish meaning of the word.',
          },
          example: {
            type: Type.STRING,
            description: 'Short example sentence at target CEFR level.',
          },
        },
        required: ['word', 'tr', 'example'],
      },
    },
    speakingSentences: {
      type: Type.ARRAY,
      description:
        '4 clear sentences from the story suitable for speaking practice at the target CEFR level.',
      items: {
        type: Type.STRING,
      },
    },
    writingPromptEn: {
      type: Type.STRING,
      description:
        'Target CEFR English question asking the learner to summarize or share an opinion.',
    },
    writingPromptTr: {
      type: Type.STRING,
      description: 'Turkish translation of writingPromptEn.',
    },
    quiz: {
      type: Type.ARRAY,
      description:
        '3 multiple-choice reading comprehension questions based strictly on the rewritten text.',
      items: {
        type: Type.OBJECT,
        properties: {
          questionEn: {
            type: Type.STRING,
            description: 'Comprehension question in English at target CEFR level.',
          },
          questionTr: {
            type: Type.STRING,
            description: 'Turkish translation of the question.',
          },
          options: {
            type: Type.ARRAY,
            description: 'Exactly 4 concise English answer options.',
            items: { type: Type.STRING },
          },
          correctIndex: {
            type: Type.INTEGER,
            description: '0-based index (0, 1, 2, or 3) of the single correct option.',
          },
          explanationTr: {
            type: Type.STRING,
            description: 'Brief Turkish explanation of why the correct option is right.',
          },
        },
        required: [
          'questionEn',
          'questionTr',
          'options',
          'correctIndex',
          'explanationTr',
        ],
      },
    },
    grammarPoints: {
      type: Type.ARRAY,
      description:
        '3 useful grammar patterns, tenses, or natural collocations/phrasal verbs appearing in the rewritten article.',
      items: {
        type: Type.OBJECT,
        properties: {
          pattern: {
            type: Type.STRING,
            description:
              'Short name of the grammar structure or expression (e.g., "Present Perfect", "Passive Voice", "lead to + noun").',
          },
          exampleEn: {
            type: Type.STRING,
            description:
              'Exact sentence or clause from the rewritten article demonstrating this pattern.',
          },
          explanationTr: {
            type: Type.STRING,
            description:
              'Clear, practical 1-2 sentence Turkish explanation for Turkish learners.',
          },
        },
        required: ['pattern', 'exampleEn', 'explanationTr'],
      },
    },
    clozeExercises: {
      type: Type.ARRAY,
      description:
        '3 listening fill-in-the-blank (cloze) exercises based on short sentences from the rewritten article.',
      items: {
        type: Type.OBJECT,
        properties: {
          fullSentence: {
            type: Type.STRING,
            description: 'Complete English sentence from the article (7-15 words).',
          },
          blankSentence: {
            type: Type.STRING,
            description:
              'The exact same sentence with one key word replaced by "___".',
          },
          answer: {
            type: Type.STRING,
            description: 'The single missing English word that fills "___".',
          },
          hintTr: {
            type: Type.STRING,
            description: 'Short Turkish meaning hint for the missing word.',
          },
          distractors: {
            type: Type.ARRAY,
            description:
              '3 plausible but incorrect single-word English distractors of similar part of speech.',
            items: { type: Type.STRING },
          },
        },
        required: [
          'fullSentence',
          'blankSentence',
          'answer',
          'hintTr',
          'distractors',
        ],
      },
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
    'quiz',
    'grammarPoints',
    'clozeExercises',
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
        'Short clear English definition explaining the word in this context (max 16 words).',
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
  fullTextExtracted?: boolean;
  forceRefresh?: boolean;
}

function buildFallbackSimplifiedArticle(
  input: SimplifyArticleInput
): SimplifiedArticle {
  const level = normalizeCefrLevel(input.level);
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
      `This news report was published by ${input.source || 'an international news source'}. Add your Gemini API key in .env.local to see full CEFR ${level} simplification and Turkish translations.`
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
        ? `Tam CEFR ${level} sadeleştirmesi ve gerçek Türkçe paragraf çevirileri için .env.local dosyasına GEMINI_API_KEY ekleyin.`
        : 'Önizleme modu: Gerçek Türkçe paragraf çevirisi GEMINI_API_KEY tanımlandığında otomatik üretilir.',
  }));

  const fallbackQuiz: QuizQuestion[] = [
    {
      questionEn: 'Which news organization published this report?',
      questionTr: 'Bu haberi hangi haber kuruluşu yayınladı?',
      options: [
        input.source || 'International News',
        'Local Weather Radio',
        'A Sports Magazine',
        'A Travel Guide',
      ],
      correctIndex: 0,
      explanationTr: `Haberin kaynağı ${input.source || 'uluslararası haber kaynağı'} olarak belirtiliyor.`,
    },
  ];

  return {
    id: input.id,
    level,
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
    quiz: fallbackQuiz,
    grammarPoints: [
      {
        pattern: 'Present Continuous (Şimdiki Zaman)',
        exampleEn: paragraphs[0]?.en || input.title,
        explanationTr:
          'Güncel gelişen haber olaylarını anlatmak için be + V-ing yapısı kullanılır.',
      },
    ],
    clozeExercises: [
      {
        fullSentence: 'People around the world read daily news reports.',
        blankSentence: 'People around the world read daily ___ reports.',
        answer: 'news',
        hintTr: 'haber',
        distractors: ['book', 'music', 'sport'],
      },
    ],
    originalUrl: input.link,
    originalText: rawText,
    fullTextExtracted: input.fullTextExtracted,
    imageUrl: input.imageUrl,
    category: input.category,
    isCustom: input.isCustom,
    isDemoFallback: true,
    fallbackNotice: `GEMINI_API_KEY henüz ayarlanmadığı için önizleme modu gösteriliyor. Gerçek Gemini CEFR ${level} sadeleştirmesi ve Türkçe çeviri için .env.local dosyasına API anahtarınızı ekleyin.`,
  };
}

export async function simplifyArticleWithGemini(
  input: SimplifyArticleInput
): Promise<SimplifiedArticle> {
  const level = normalizeCefrLevel(input.level);
  const cacheKey = `${input.id}::${level}`;

  // 1. RAM önbelleği
  if (input.id && !input.forceRefresh && simplifiedServerCache.has(cacheKey)) {
    const cached = simplifiedServerCache.get(cacheKey)!;
    if (
      Array.isArray(cached.quiz) &&
      cached.quiz.length > 0 &&
      Array.isArray(cached.grammarPoints) &&
      cached.grammarPoints.length > 0
    ) {
      return cached;
    }
  }

  // 2. Supabase ortak veritabanı önbelleği (sadece herkese açık RSS haberleri için)
  if (input.id && !input.isCustom && !input.forceRefresh) {
    const dbCached = await getCachedArticleFromSupabase(input.id, level);
    if (
      dbCached &&
      Array.isArray(dbCached.quiz) &&
      dbCached.quiz.length > 0 &&
      Array.isArray(dbCached.grammarPoints) &&
      dbCached.grammarPoints.length > 0
    ) {
      rememberSimplifiedInRam(cacheKey, dbCached);
      return dbCached;
    }
  }

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return buildFallbackSimplifiedArticle({ ...input, level });
  }

  const ai = new GoogleGenAI({ apiKey });

  let levelGuidelines: string;
  if (level === 'C2') {
    levelGuidelines = `Rewrite the provided English news article into authoritative, publication-grade CEFR C2 (Proficiency / Mastery) journalistic prose (similar to The Economist or The New York Times):
1. Write 4 cohesive, nuanced paragraphs (total around 320-400 words).
2. Employ sophisticated, low-frequency lexical precision, idiomatic nuance, varied syntax (inversion, cleft sentences, participial clauses, subtle hedging, rhetorical balance) while staying completely clear and readable.
3. Preserve every factual detail, policy implication, and systemic nuance from the source without inventing facts.
4. Provide polished, idiomatic Turkish translations for the C2 headline and every paragraph.
5. Select 5 high-value C2-level words, idiomatic expressions, or collocations appearing in your text, with exact contextual Turkish meanings and refined C2 example sentences.
6. Provide 4 articulate C2 sentences (14-22 words each) from your text for speaking/shadowing practice, and a critical-thinking C2 writing prompt (asking for a nuanced 4-6 sentence analytical response).
7. Generate 3 inference- and detail-based multiple-choice reading comprehension questions ("quiz") based strictly on the rewritten text, each with 4 concise English options, a 0-based "correctIndex", and a clear Turkish "explanationTr".
8. Extract 3 advanced C2 grammar, stylistic, or collocation structures ("grammarPoints") from your text with Turkish explanations, and 3 listening fill-in-the-blank exercises ("clozeExercises") where one key word is replaced with "___".`;
  } else if (level === 'C1') {
    levelGuidelines = `Rewrite the provided English news article into fluent, sophisticated CEFR C1 (Advanced) journalistic English:
1. Write 3 to 4 well-structured paragraphs (total around 280-350 words).
2. Use advanced CEFR C1 vocabulary, natural academic/journalistic collocations, complex subordination, passive constructions, modals of deduction, and cohesive discourse markers ("nonetheless", "albeit", "in light of", "whereas", "consequently").
3. Preserve nuance, cause-and-effect, and institutional context faithfully without inventing facts.
4. Provide accurate, fluent Turkish translations for the C1 headline and every paragraph.
5. Select 5 valuable C1-level words or collocations appearing in your text, with contextual Turkish meanings and strong C1 example sentences.
6. Provide 4 natural C1 sentences (12-20 words each) from your text for speaking practice, and an analytical C1 writing prompt (asking for a 4-5 sentence summary and evaluation).
7. Generate 3 multiple-choice reading comprehension questions ("quiz") based strictly on the rewritten text, each with 4 concise English options, a 0-based "correctIndex", and a clear Turkish "explanationTr".
8. Extract 3 useful C1 grammar patterns or advanced expressions ("grammarPoints") from your text with Turkish explanations, and 3 listening fill-in-the-blank exercises ("clozeExercises") where one key word is replaced with "___".`;
  } else if (level === 'B2') {
    levelGuidelines = `Rewrite the provided English news article into articulate, engaging CEFR B2 (Upper-Intermediate) English:
1. Write 3 to 4 well-developed paragraphs (total around 230-290 words).
2. Use rich CEFR B2 vocabulary, natural collocations, varied sentence structures (passive voice where natural, non-defining relative clauses, conditionals, participles, discourse markers such as "nevertheless", "consequently", "meanwhile", "in contrast", "despite").
3. Preserve nuance, cause-and-effect relationships, and policy/context details from the source without inventing facts.
4. Provide accurate, natural, fluent Turkish translations for the B2 headline and every paragraph.
5. Select 5 valuable B2-level words or collocations that actually appear in your text, with contextual Turkish meanings and natural B2 example sentences.
6. Provide 4 clear B2 sentences (11-18 words each) from your text for speaking practice, and a thought-provoking B2 writing prompt (asking for a 3-5 sentence summary and critical opinion).
7. Generate 3 multiple-choice reading comprehension questions ("quiz") based strictly on the rewritten text, each with 4 concise English options, a 0-based "correctIndex", and a clear Turkish "explanationTr".
8. Extract 3 useful B2 grammar patterns or natural expressions ("grammarPoints") from your text with Turkish explanations, and 3 listening fill-in-the-blank exercises ("clozeExercises") where one key word in a sentence is replaced with "___".`;
  } else if (level === 'B1') {
    levelGuidelines = `Rewrite the provided English text into clear, natural CEFR B1 (Intermediate) English:
1. Write 3 to 4 medium paragraphs (total around 185-240 words).
2. Use natural CEFR B1 vocabulary and intermediate structures (Present Perfect, past tenses, simple relative clauses with "who/which/that", conditionals, and connectors like "although", "however", "therefore", "while", "as a result").
3. Avoid overly obscure C2 academic jargon, and explain specialized terms naturally in context.
4. Stay strictly faithful to the facts in the provided headline and text. Do not invent names, numbers, or events.
5. Provide accurate, natural Turkish translations for the B1 headline and every paragraph.
6. Select 5 B1-level key vocabulary words from your text, with contextual Turkish meanings and clear B1 example sentences.
7. Provide 4 clear B1 sentences (9-16 words each) from your text for speaking practice, and an engaging B1 writing prompt (asking for a 3-4 sentence summary and opinion).
8. Generate 3 multiple-choice reading comprehension questions ("quiz") based strictly on the rewritten text, each with 4 concise English options, a 0-based "correctIndex", and a clear Turkish "explanationTr".
9. Extract 3 useful B1 grammar patterns or collocations ("grammarPoints") from your text with Turkish explanations, and 3 listening fill-in-the-blank exercises ("clozeExercises") where one key word in a sentence is replaced with "___".`;
  } else if (level === 'A1') {
    levelGuidelines = `Rewrite the provided news article into very simple, beginner-friendly CEFR A1 (Beginner) English:
1. Write 3 short, easy paragraphs (total around 90-120 words).
2. Use ONLY high-frequency everyday A1 words and very short, direct sentences (5-9 words per sentence). Stick primarily to Present Simple, basic Past Simple, and "be / can / have", with simple connectors ("and", "but", "because").
3. Completely avoid passive voice, idioms, phrasal verbs, and complex clauses. Keep facts concrete and crystal clear.
4. Stay strictly faithful to the facts in the provided headline and text. Do not invent names, numbers, or events.
5. Provide accurate, natural Turkish translations for the A1 headline and every paragraph.
6. Select 5 essential beginner A1 vocabulary words that actually appear in your A1 text, with clear Turkish meanings and very short A1 example sentences.
7. Provide 4 very short, easy sentences (5-9 words each) from your A1 text for speaking practice, and a gentle A1 writing prompt (asking for 1-2 simple sentences).
8. Generate 3 straightforward multiple-choice reading comprehension questions ("quiz") based strictly on your A1 text, each with 4 very short options, a 0-based "correctIndex", and a simple Turkish "explanationTr".
9. Extract 3 foundational A1 grammar patterns ("grammarPoints") from your text with very clear Turkish explanations, and 3 easy listening fill-in-the-blank exercises ("clozeExercises") where one simple key word is replaced with "___".`;
  } else {
    levelGuidelines = `Rewrite the provided news article into clear, engaging CEFR A2 (Pre-Intermediate) English:
1. Write 3 to 4 short paragraphs (total around 120-160 words).
2. Use simple, everyday vocabulary and short sentences (mostly Present Simple, Past Simple, Present Continuous, and basic connectors such as "because", "so", "but", "when", "after").
3. Avoid complex passive structures, rare idioms, and advanced academic jargon. If a special term is essential, explain it simply.
4. Stay strictly faithful to the facts in the provided headline and text. Do not invent names, numbers, or events that are not supported by the source text.
5. Provide accurate, natural Turkish translations for the A2 headline and every paragraph.
6. Select 5 helpful vocabulary words that actually appear in your A2 paragraphs, with contextual Turkish meanings and short A2 example sentences.
7. Provide 4 short sentences (6-12 words each) from your A2 text for speaking practice.
8. Generate 3 multiple-choice reading comprehension questions ("quiz") based strictly on your A2 text, each with 4 simple English options, a 0-based "correctIndex", and a clear Turkish "explanationTr".
9. Extract 3 useful A2 grammar patterns or everyday phrases ("grammarPoints") from your text with simple Turkish explanations, and 3 listening fill-in-the-blank exercises ("clozeExercises") where one key word in a sentence is replaced with "___".`;
  }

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

  const sanitizedQuiz: QuizQuestion[] = Array.isArray(parsed.quiz)
    ? parsed.quiz
        .filter(
          (q) =>
            q &&
            typeof q.questionEn === 'string' &&
            Array.isArray(q.options) &&
            q.options.length >= 2
        )
        .slice(0, 4)
        .map((q) => ({
          questionEn: q.questionEn.trim(),
          questionTr: (q.questionTr || '').trim(),
          options: q.options.slice(0, 4).map((o) => String(o).trim()),
          correctIndex: Math.min(
            Math.max(0, Number(q.correctIndex) || 0),
            Math.min(q.options.length, 4) - 1
          ),
          explanationTr: (q.explanationTr || '').trim(),
        }))
    : [];

  const sanitizedGrammar: GrammarPoint[] = Array.isArray(parsed.grammarPoints)
    ? parsed.grammarPoints
        .filter(
          (g) =>
            g &&
            typeof g.pattern === 'string' &&
            typeof g.exampleEn === 'string'
        )
        .slice(0, 4)
        .map((g) => ({
          pattern: g.pattern.trim(),
          exampleEn: g.exampleEn.trim(),
          explanationTr: (g.explanationTr || '').trim(),
        }))
    : [];

  const sanitizedCloze: ClozeExercise[] = Array.isArray(parsed.clozeExercises)
    ? parsed.clozeExercises
        .filter(
          (c) =>
            c &&
            typeof c.fullSentence === 'string' &&
            typeof c.blankSentence === 'string' &&
            typeof c.answer === 'string' &&
            c.blankSentence.includes('___')
        )
        .slice(0, 4)
        .map((c) => ({
          fullSentence: c.fullSentence.trim(),
          blankSentence: c.blankSentence.trim(),
          answer: c.answer.trim(),
          hintTr: (c.hintTr || '').trim(),
          distractors: Array.isArray(c.distractors)
            ? c.distractors
                .map((d) => String(d).trim())
                .filter((d) => d && d.toLowerCase() !== c.answer.trim().toLowerCase())
                .slice(0, 3)
            : [],
        }))
    : [];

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
    quiz: sanitizedQuiz,
    grammarPoints: sanitizedGrammar,
    clozeExercises: sanitizedCloze,
    originalUrl: input.link,
    originalText: input.contentOrSnippet,
    fullTextExtracted: input.fullTextExtracted,
    imageUrl: input.imageUrl,
    category: input.category,
    isCustom: input.isCustom,
  };

  if (input.id) {
    rememberSimplifiedInRam(cacheKey, simplified);
    if (!input.isCustom) {
      // Ortak Supabase önbelleğine arka planda yaz
      void saveCachedArticleToSupabase(simplified);
    }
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
  const level = normalizeCefrLevel(input.level);
  const cleanedWord = input.word
    .replace(/^[^a-zA-Z0-9'-]+|[^a-zA-Z0-9'-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);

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
        : 'Add GEMINI_API_KEY in .env.local to see context-aware translation and explanation.',
      isDemoFallback: true,
      fallbackNotice:
        'Tam bağlam içi Türkçe çeviri için .env.local dosyasına GEMINI_API_KEY ekleyin.',
    };
  }

  const ai = new GoogleGenAI({ apiKey });
  const defLevelMap: Record<CefrLevel, string> = {
    A1: 'very simple A1',
    A2: 'A1-A2',
    B1: 'A2-B1',
    B2: 'B1-B2',
    C1: 'B2-C1',
    C2: 'C1-C2',
  };
  const defLevel = defLevelMap[level];

  const systemInstruction = `You are a bilingual English-Turkish dictionary and phrase tutor for CEFR ${level} learners.
Given an English word OR multi-word phrase/idiom/phrasal verb and the exact sentence where it appears:
1. Determine the EXACT meaning of the word or expression in THAT specific sentence context (for example, if "give up" appears, translate it as "vazgeçmek, bırakmak"; if "run" is used as "run a company", translate it as "yönetmek, işletmek").
2. Provide its lowercase dictionary base form (lemma or base phrasal verb).
3. Provide the part of speech in format like "Fiil (Verb)", "Deyimsel Fiil (Phrasal Verb)", "İfade / Kalıp (Phrase)", "İsim (Noun)", "Sıfat (Adjective)", "Zarf (Adverb)".
4. Give a concise, natural Turkish translation (1-5 words).
5. Write a very short, clear CEFR ${defLevel} English explanation (maximum 18 words).`;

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
        '0 to 100 score reflecting clarity, relevance to the news story, and grammar at target CEFR level.',
    },
    correctedText: {
      type: Type.STRING,
      description:
        'The learner’s English sentences with grammar, spelling, and punctuation errors fixed while keeping their original meaning.',
    },
    naturalAlternative: {
      type: Type.STRING,
      description:
        'A natural, smooth bridge version of the learner’s summary.',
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
            description: 'Simple, clear Turkish explanation.',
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
  const level = normalizeCefrLevel(input.level);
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
  const nextBridgeMap: Record<CefrLevel, string> = {
    A1: 'A1-A2',
    A2: 'A2-B1',
    B1: 'B1-B2',
    B2: 'B2-C1',
    C1: 'C1-C2',
    C2: 'refined native-level C2',
  };
  const nextBridge = nextBridgeMap[level];

  const systemInstruction = `You are a supportive, encouraging ESL writing coach for Turkish-speaking CEFR ${level} English learners.
Evaluate the learner's summary or opinion about the provided news article:
1. Be encouraging and fair for CEFR ${level} level.
2. Fix grammar, spelling, word order, and tense errors in "correctedText" while preserving the learner's own voice.
3. Provide a slightly smoother, natural ${nextBridge} version in "naturalAlternative".
4. Write a short, friendly Turkish feedback note in "explanationTr" (2-3 sentences).
5. Focus on at most 3 to 4 most helpful corrections in "mistakes" with simple Turkish explanations ("reasonTr"). If the learner's English has no mistakes, return an empty "mistakes" array.`;

  const contents = `Article Headline: ${input.articleTitle || 'News Article'}
Article ${level} Text:
${input.articleSummary.slice(0, 2200)}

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

/* ---------------- Gemini Multimodal Sesli Telaffuz & Akıcılık Koçu ---------------- */

const pronunciationSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    overallScore: {
      type: Type.INTEGER,
      description: 'Overall speaking score from 0 to 100.',
    },
    accuracyScore: {
      type: Type.INTEGER,
      description: 'Pronunciation and word accuracy score from 0 to 100.',
    },
    fluencyScore: {
      type: Type.INTEGER,
      description: 'Rhythm, stress, and fluency score from 0 to 100.',
    },
    transcript: {
      type: Type.STRING,
      description: 'Exact English transcription of what the learner actually spoke.',
    },
    feedbackTr: {
      type: Type.STRING,
      description:
        'Warm, specific 2-3 sentence pronunciation and intonation coaching note in Turkish.',
    },
    items: {
      type: Type.ARRAY,
      description:
        'Word-by-word evaluation matching EVERY word in the target sentence in order.',
      items: {
        type: Type.OBJECT,
        properties: {
          targetWord: {
            type: Type.STRING,
            description: 'The exact target word from the sentence.',
          },
          spokenWord: {
            type: Type.STRING,
            description: 'What the learner sounded like saying (empty string if omitted).',
          },
          status: {
            type: Type.STRING,
            description: 'Must be one of: "correct", "close", or "missing".',
          },
          tipTr: {
            type: Type.STRING,
            description:
              'Short Turkish pronunciation tip if status is "close" or "missing" (e.g., "\'th\' sesini dil ucunla dişlerine değdirerek çıkar"), otherwise empty string.',
          },
        },
        required: ['targetWord', 'status'],
      },
    },
  },
  required: [
    'overallScore',
    'accuracyScore',
    'fluencyScore',
    'transcript',
    'feedbackTr',
    'items',
  ],
};

export async function evaluatePronunciationWithGemini(input: {
  audioBase64: string;
  mimeType: string;
  targetSentence: string;
  level?: CefrLevel;
}): Promise<SpeechEvaluationResult> {
  const level = normalizeCefrLevel(input.level);
  const apiKey = getGeminiApiKey();

  if (!apiKey) {
    throw new Error(
      'AI Telaffuz Koçu için .env.local dosyasında GEMINI_API_KEY tanımlı olmalıdır.'
    );
  }

  const ai = new GoogleGenAI({ apiKey });

  const systemInstruction = `You are a friendly, expert English pronunciation coach for Turkish-speaking CEFR ${level} learners.
Listen carefully to the learner's audio recording as they try to read the given target English sentence aloud.
1. Transcribe exactly what you hear in "transcript". If the audio is completely silent or unintelligible, return empty transcript and score 0.
2. Score "accuracyScore" (phoneme clarity and word correctness, 0-100), "fluencyScore" (pace, rhythm, natural stress, 0-100), and "overallScore" (0-100). Be fair and encouraging to a Turkish learner (do not penalize a light Turkish accent if the word is clearly understandable!).
3. Evaluate EVERY word of the target sentence in order inside "items":
   - "correct": pronounced clearly and accurately.
   - "close": understandable but noticeable mispronunciation/stress issue (include a short practical Turkish "tipTr").
   - "missing": skipped or completely different word (include a short Turkish "tipTr").
4. Write a concise, motivating Turkish coaching note in "feedbackTr" mentioning 1 strength and 1-2 concrete tips (like th/w/r/vowel length or word stress).`;

  const response = await generateWithFallbackModel(ai, {
    models: AUDIO_CANDIDATE_MODELS,
    contents: [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              mimeType: input.mimeType,
              data: input.audioBase64,
            },
          },
          {
            text: `Target CEFR Level: ${level}\nTarget English sentence to read aloud:\n"${input.targetSentence}"`,
          },
        ],
      },
    ],
    systemInstruction,
    responseSchema: pronunciationSchema,
    temperature: 0.15,
  });

  if (!response.text) {
    throw new Error('Gemini sesli telaffuz değerlendirmesi boş döndü.');
  }

  const raw = JSON.parse(response.text) as {
    overallScore: number;
    accuracyScore: number;
    fluencyScore: number;
    transcript: string;
    feedbackTr: string;
    items: Array<{
      targetWord: string;
      spokenWord?: string;
      status: string;
      tipTr?: string;
    }>;
  };

  const clamp = (n: number) =>
    Math.min(100, Math.max(0, Math.round(Number(n) || 0)));

  return {
    accuracy: clamp(raw.accuracyScore),
    fluencyScore: clamp(raw.fluencyScore),
    overallScore: clamp(raw.overallScore),
    transcript: (raw.transcript || '').trim(),
    feedbackTr: (raw.feedbackTr || '').trim(),
    engine: 'gemini-audio',
    items: (raw.items || []).map((it) => ({
      targetWord: it.targetWord,
      spokenWord: it.spokenWord || undefined,
      status:
        it.status === 'correct' || it.status === 'close' ? it.status : 'missing',
      tipTr: it.tipTr?.trim() || undefined,
    })),
  };
}

/* ---------------- #1 Haber Üzerine AI Sohbet & Rol Yapma Öğretmeni ---------------- */

const newsChatReplySchema: Schema = {
  type: Type.OBJECT,
  properties: {
    replyEn: {
      type: Type.STRING,
      description:
        'Natural, encouraging English tutor reply at the target CEFR level (2-3 short sentences) ending with one engaging follow-up question about the news.',
    },
    translationTr: {
      type: Type.STRING,
      description: 'Natural Turkish translation of replyEn.',
    },
    correctionTipTr: {
      type: Type.STRING,
      description:
        'Optional short, gentle Turkish tip if the learner made a noticeable grammar or vocabulary mistake. Empty string if their message was fine.',
    },
    betterWayEn: {
      type: Type.STRING,
      description:
        'Optional more natural English phrasing of the learner’s last message. Empty string if no improvement needed.',
    },
  },
  required: ['replyEn', 'translationTr'],
};

export async function chatAboutArticleWithGemini(input: {
  articleTitle: string;
  articleText: string;
  level: CefrLevel;
  history: Array<{ role: 'user' | 'assistant'; textEn: string }>;
  userMessage: string;
}): Promise<{
  replyEn: string;
  translationTr: string;
  correctionTipTr?: string;
  betterWayEn?: string;
}> {
  const level = normalizeCefrLevel(input.level);
  const apiKey = getGeminiApiKey();

  if (!apiKey) {
    return {
      replyEn:
        'That is an interesting point about the news! What do you think will happen next?',
      translationTr:
        'Haberle ilgili ilginç bir nokta! Sence bundan sonra ne olacak? (Gerçek AI sohbet için GEMINI_API_KEY gerekli.)',
    };
  }

  const ai = new GoogleGenAI({ apiKey });

  const systemInstruction = `You are a warm, conversational English speaking/chat tutor for a Turkish-speaking CEFR ${level} learner.
You are discussing a specific news article together.
Rules:
1. Keep "replyEn" natural, friendly, and strictly matched to CEFR ${level} (2-3 sentences max) and always end with ONE simple, engaging follow-up question to keep the conversation going.
2. Provide a natural Turkish translation of your reply in "translationTr".
3. Never interrupt or scold the learner. If their last message had a clear grammar/word-choice mistake, gently note it in 1 short Turkish sentence in "correctionTipTr" and give a smooth version in "betterWayEn". If their English was already clear and natural, leave both empty strings.`;

  const historyText = input.history
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'Learner' : 'Tutor'}: ${m.textEn}`)
    .join('\n');

  const contents = `Target CEFR Level: ${level}
News Headline: ${input.articleTitle}
News Context:
${input.articleText.slice(0, 1800)}

Conversation so far:
${historyText || '(Start of conversation)'}

Learner's new message:
"${input.userMessage.slice(0, 600)}"`;

  const response = await generateWithFallbackModel(ai, {
    contents,
    systemInstruction,
    responseSchema: newsChatReplySchema,
    temperature: 0.45,
  });

  if (!response.text) {
    throw new Error('AI sohbet yanıtı alınamadı.');
  }

  const parsed = JSON.parse(response.text) as {
    replyEn: string;
    translationTr: string;
    correctionTipTr?: string;
    betterWayEn?: string;
  };

  return {
    replyEn: (parsed.replyEn || '').trim(),
    translationTr: (parsed.translationTr || '').trim(),
    correctionTipTr: parsed.correctionTipTr?.trim() || undefined,
    betterWayEn: parsed.betterWayEn?.trim() || undefined,
  };
}

/* ---------------- #7 Günlük 2 Dakikalık Sesli Haber Bülteni ---------------- */

const dailyBriefingSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    headlineTr: {
      type: Type.STRING,
      description: 'Short catchy Turkish title for today’s 2-minute briefing.',
    },
    segments: {
      type: Type.ARRAY,
      description: '4 short radio-style news segments (2-3 clear sentences each).',
      items: {
        type: Type.OBJECT,
        properties: {
          source: { type: Type.STRING },
          title: { type: Type.STRING },
          textEn: {
            type: Type.STRING,
            description:
              'Radio anchor style English summary at target CEFR level (35-55 words).',
          },
          textTr: {
            type: Type.STRING,
            description: 'Natural Turkish translation of textEn.',
          },
        },
        required: ['source', 'title', 'textEn', 'textTr'],
      },
    },
  },
  required: ['headlineTr', 'segments'],
};

const dailyBriefingCache = new Map<string, DailyBriefingData>();

export async function generateDailyBriefingWithGemini(input: {
  dateKey: string;
  level: CefrLevel;
  headlines: Array<{ source: string; title: string; snippet: string }>;
}): Promise<DailyBriefingData> {
  const level = normalizeCefrLevel(input.level);
  const cacheKey = `${input.dateKey}::${level}`;
  const cached = dailyBriefingCache.get(cacheKey);
  if (cached) return cached;

  const picked = input.headlines.slice(0, 4);
  const apiKey = getGeminiApiKey();

  if (!apiKey || picked.length === 0) {
    return {
      date: input.dateKey,
      level,
      headlineTr: `Günün ${level} Sesli Haber Özeti`,
      segments: picked.map((h) => ({
        source: h.source,
        title: h.title,
        textEn: `${h.title}. ${h.snippet || ''}`.trim(),
        textTr: 'Canlı Türkçe bülten özeti için GEMINI_API_KEY gereklidir.',
      })),
    };
  }

  const ai = new GoogleGenAI({ apiKey });

  const systemInstruction = `You are a friendly English news radio anchor creating a crisp 2-minute Daily News Briefing for Turkish CEFR ${level} learners.
Summarize the 4 given world news items into 4 short, smooth spoken segments (35-55 words each) suitable for listening aloud, with natural Turkish translations. Stay strictly faithful to the provided headlines/snippets.`;

  const listPrompt = picked
    .map(
      (h, i) =>
        `${i + 1}. [${h.source}] ${h.title}\nSummary: ${h.snippet || h.title}`
    )
    .join('\n\n');

  const response = await generateWithFallbackModel(ai, {
    contents: `Date: ${input.dateKey}\nTarget CEFR Level: ${level}\n\nTop 4 World News Items:\n${listPrompt}`,
    systemInstruction,
    responseSchema: dailyBriefingSchema,
    temperature: 0.25,
  });

  if (!response.text) {
    throw new Error('Günlük sesli bülten oluşturulamadı.');
  }

  const parsed = JSON.parse(response.text) as {
    headlineTr: string;
    segments: DailyBriefingData['segments'];
  };

  const result: DailyBriefingData = {
    date: input.dateKey,
    level,
    headlineTr: parsed.headlineTr || `Günün ${level} Sesli Özeti`,
    segments: (parsed.segments || []).slice(0, 4),
  };

  dailyBriefingCache.set(cacheKey, result);
  return result;
}
