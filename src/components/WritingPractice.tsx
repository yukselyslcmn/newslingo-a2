'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  PenLine,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { CEFR_LEVEL_META, CEFR_LEVELS, CefrLevel, SimplifiedArticle, WritingFeedback } from '@/types';
import {
  addMistakeLogs,
  getSavedWritingDraft,
  markRoutineStepCompleted,
  recordWritingScoreStat,
  saveWritingDraft,
} from '@/lib/storage';
import { isSpeechSynthesisSupported, speakText } from '@/lib/speech';

interface WritingPracticeProps {
  article: SimplifiedArticle;
  onStepCompleted?: () => void;
}

export default function WritingPractice({
  article,
  onStepCompleted,
}: WritingPracticeProps) {
  const [userText, setUserText] = useState('');
  const [feedback, setFeedback] = useState<WritingFeedback | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showArticlePeek, setShowArticlePeek] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(true);

  useEffect(() => {
    setTtsSupported(isSpeechSynthesisSupported());
    const saved = getSavedWritingDraft(article.id);
    if (saved) {
      setUserText(saved.userText || '');
      setFeedback(saved.feedback || null);
    } else {
      setUserText('');
      setFeedback(null);
    }
  }, [article.id]);

  const wordCount = userText
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  const handleInsertVocab = (word: string) => {
    setUserText((prev) => {
      if (!prev.trim()) return word;
      const needsSpace = !prev.endsWith(' ');
      return `${prev}${needsSpace ? ' ' : ''}${word}`;
    });
  };

  const handleTextChange = (value: string) => {
    setUserText(value);
    saveWritingDraft({
      articleId: article.id,
      userText: value,
      feedback: feedback || undefined,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userText.trim() || userText.trim().length < 5) {
      setError('Lütfen en az bir kısa İngilizce cümle yazın.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const articleSummary = article.paragraphs.map((p) => p.en).join('\n\n');

      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          articleTitle: article.a2Title,
          articleSummary,
          userText: userText.trim(),
          level: article.level || 'A2',
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Geri bildirim alınamadı.');
      }

      const result = data as WritingFeedback;
      setFeedback(result);

      saveWritingDraft({
        articleId: article.id,
        userText: userText.trim(),
        feedback: result,
        updatedAt: new Date().toISOString(),
      });

      if (!result.isDemoFallback) {
        recordWritingScoreStat(result.score);
        if (result.mistakes.length > 0) {
          addMistakeLogs(
            result.mistakes.map((m) => ({
              type: 'writing',
              original: m.original,
              correction: m.fixed,
              reasonTr: m.reasonTr,
              articleTitle: article.a2Title,
            }))
          );
        }
      }

      markRoutineStepCompleted('writing', article.id);
      onStepCompleted?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Değerlendirme sırasında bir hata oluştu.'
      );
    } finally {
      setLoading(false);
    }
  };

  const getScoreStyle = (score: number) => {
    if (score >= 80) {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
    if (score >= 60) {
      return 'bg-blue-50 text-blue-700 border-blue-200';
    }
    return 'bg-amber-50 text-amber-700 border-amber-200';
  };

  return (
    <section
      id="writing-practice"
      className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7 dark:border-[#2B373E] dark:bg-[#181F23]"
    >
      {/* Üst Başlık */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
            <PenLine className="h-3.5 w-3.5" />
            <span>Adım 3 • Yazma Pratiği</span>
          </div>
          <h2 className="mt-2 text-lg font-extrabold text-slate-900 sm:text-xl dark:text-white">
            Haberi Kendi Cümlelerinle Özetle
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setShowArticlePeek((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-slate-200"
        >
          <span>{showArticlePeek ? 'Metni Gizle' : 'Habere Göz At'}</span>
          {showArticlePeek ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {/* İsteğe Bağlı Haber Özeti Hatırlatıcı */}
      {showArticlePeek && (
        <div className="mt-4 space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 text-sm leading-relaxed text-slate-700">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
            {article.a2Title}
          </div>
          {article.paragraphs.map((p, idx) => (
            <p key={idx}>{p.en}</p>
          ))}
        </div>
      )}

      {/* Yazma Sorusu (Prompt) */}
      <div className="mt-4 rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 dark:border-indigo-900/50 dark:bg-indigo-950/40">
        <p className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
          {article.writingPromptEn ||
            'What happened in this news story? Write 2-3 simple sentences in your own words.'}
        </p>
        <p className="mt-1 text-xs text-slate-600 sm:text-sm dark:text-slate-300">
          {article.writingPromptTr ||
            'Bu haberde ne oldu? Kendi cümlelerinle 2–3 basit İngilizce cümle yaz.'}
        </p>
      </div>

      {/* Kullanılabilecek Anahtar Kelime İpuçları */}
      {article.keyVocabulary && article.keyVocabulary.length > 0 && (
        <div className="mt-3.5">
          <span className="text-xs font-medium text-slate-500">
            İpucu kelimeler (eklemek için dokun):
          </span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {article.keyVocabulary.map((v, i) => (
              <button
                key={`${v.word}-${i}`}
                type="button"
                onClick={() => handleInsertVocab(v.word)}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
              >
                <span>+ {v.word}</span>
                <span className="text-slate-400">({v.tr})</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Yazma Formu */}
      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <div>
          <textarea
            rows={4}
            value={userText}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder="Örn: In this news, scientists are planting strong corals in the ocean. This helps fish and sea animals..."
            className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100 sm:text-base dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-slate-100 dark:focus:bg-slate-900 dark:focus:ring-blue-500/20"
          />
          <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
            <span>Hedef: 2–4 basit İngilizce cümle</span>
            <span>{wordCount} kelime</span>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 sm:text-sm">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="submit"
            disabled={loading || !userText.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Yapay Zeka İnceliyor...</span>
              </>
            ) : (
              <>
                <Send className="h-4 w-4" />
                <span>
                  {feedback ? 'Tekrar Değerlendir' : 'AI Geri Bildirimi Al'}
                </span>
              </>
            )}
          </button>

          {userText && !loading && (
            <button
              type="button"
              onClick={() => {
                setUserText('');
                setFeedback(null);
                saveWritingDraft({
                  articleId: article.id,
                  userText: '',
                  updatedAt: new Date().toISOString(),
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Temizle</span>
            </button>
          )}
        </div>
      </form>

      {/* AI Geri Bildirim Kartı */}
      {feedback && !loading && (
        <div className="mt-6 space-y-4 border-t border-slate-100 pt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-blue-600" />
              <h3 className="text-base font-bold text-slate-900">
                Yapay Zeka Değerlendirmesi
              </h3>
            </div>

            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-sm font-extrabold ${getScoreStyle(
                feedback.score
              )}`}
            >
              <span>Puan: {feedback.score} / 100</span>
            </div>
          </div>

          {/* Türkçe Açıklama */}
          <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-4 text-sm leading-relaxed text-slate-800">
            {feedback.explanationTr}
          </div>

          {/* Düzeltilmiş Metin & Doğal A2-B1 Alternatifi */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Düzeltilmiş Metnin
                </span>
                {ttsSupported && (
                  <button
                    type="button"
                    onClick={() =>
                      speakText(feedback.correctedText, { rate: 0.88 })
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>Dinle</span>
                  </button>
                )}
              </div>
              <p className="mt-2 text-sm font-medium leading-relaxed text-slate-900">
                {feedback.correctedText}
              </p>
            </div>

            <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/50 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#1A73E8] dark:text-teal-300">
                  Doğal{' '}
                  {
                    CEFR_LEVEL_META[
                      CEFR_LEVELS.includes(article.level as CefrLevel)
                        ? (article.level as CefrLevel)
                        : 'A2'
                    ].nextBridge
                  }{' '}
                  Alternatifi
                </span>
                {ttsSupported && (
                  <button
                    type="button"
                    onClick={() =>
                      speakText(feedback.naturalAlternative, { rate: 0.9 })
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>Dinle</span>
                  </button>
                )}
              </div>
              <p className="mt-2 text-sm font-medium leading-relaxed text-slate-900">
                {feedback.naturalAlternative}
              </p>
            </div>
          </div>

          {/* Hata Analizi Listesi */}
          {feedback.mistakes.length === 0 ? (
            <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-medium text-emerald-800">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
              <span>Harika! Cümlelerinde belirgin bir dilbilgisi hatası yok.</span>
            </div>
          ) : (
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Önemli Düzeltmeler ({feedback.mistakes.length})
              </h4>
              {feedback.mistakes.map((m, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3.5"
                >
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="rounded-lg bg-rose-100 px-2 py-0.5 font-medium text-rose-800 line-through">
                      {m.original}
                    </span>
                    <span className="text-slate-400">→</span>
                    <span className="rounded-lg bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800">
                      {m.fixed}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                    {m.reasonTr}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
