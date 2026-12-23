'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  Clock,
  FilePlus2,
  FileText,
  Link2,
  Loader2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { CefrLevel, RawNewsItem } from '@/types';
import {
  CUSTOM_ARTICLES_UPDATED_EVENT,
  getCustomArticles,
  getPreferredLevel,
  LEVEL_UPDATED_EVENT,
  removeCustomArticle,
  saveCustomArticle,
  setPreferredLevel,
} from '@/lib/storage';
import { formatRelativeDateTr } from '@/components/NewsCard';

type InputTab = 'url' | 'text';

const SAMPLE_CUSTOM_TEXT = {
  title: 'Remote work hubs transform small coastal towns',
  text: 'Many technology employees now choose to work from smaller coastal towns instead of crowded capital cities. Local municipalities have converted historic post offices and old train stations into modern coworking hubs with fast fiber internet. Small bakeries, bookshops, and cafes report steady year-round customers rather than relying only on summer tourism. However, town mayors say building affordable housing for local families remains their most important priority.',
};

function makeClientCustomId(seed: string): string {
  let h1 = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    h1 ^= seed.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return `custom_${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export default function CustomArticlePage() {
  const router = useRouter();
  const [tab, setTab] = useState<InputTab>('text');
  const [level, setLevel] = useState<CefrLevel>('A2');

  const [urlInput, setUrlInput] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [customText, setCustomText] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<RawNewsItem[]>([]);

  useEffect(() => {
    setLevel(getPreferredLevel());
    setHistory(getCustomArticles());

    const syncLevel = () => setLevel(getPreferredLevel());
    const syncHistory = () => setHistory(getCustomArticles());

    window.addEventListener(LEVEL_UPDATED_EVENT, syncLevel);
    window.addEventListener(CUSTOM_ARTICLES_UPDATED_EVENT, syncHistory);
    return () => {
      window.removeEventListener(LEVEL_UPDATED_EVENT, syncLevel);
      window.removeEventListener(CUSTOM_ARTICLES_UPDATED_EVENT, syncHistory);
    };
  }, []);

  const handleSelectLevel = (next: CefrLevel) => {
    setLevel(next);
    setPreferredLevel(next);
  };

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) {
      setError('Lütfen bir İngilizce haber veya makale linki girin.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: urlInput.trim() }),
      });

      const data = await res.json();
      if (!res.ok || !data?.item) {
        throw new Error(
          data?.error || 'Bağlantıdaki makale metni çıkarılamadı.'
        );
      }

      const item = data.item as RawNewsItem;
      saveCustomArticle(item);
      router.push(`/article/${item.id}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Link işlenirken beklenmeyen bir hata oluştu.'
      );
      setLoading(false);
    }
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedText = customText.trim();
    if (cleanedText.length < 30) {
      setError(
        'Lütfen dönüştürmek için en az birkaç cümlelik (min. 30 karakter) İngilizce bir metin yapıştırın.'
      );
      return;
    }

    setError(null);
    setLoading(true);

    const firstSentence = cleanedText
      .split(/(?<=[.!?])\s+/)[0]
      ?.slice(0, 90)
      .trim();
    const finalTitle =
      customTitle.trim() || firstSentence || 'Custom English Reading Passage';

    const snippet =
      cleanedText.length > 200
        ? `${cleanedText.slice(0, 197).trimEnd()}...`
        : cleanedText;

    const id = makeClientCustomId(`${finalTitle}::${cleanedText.slice(0, 300)}`);

    const item: RawNewsItem = {
      id,
      title: finalTitle,
      link: '',
      pubDate: new Date().toISOString(),
      source: 'Kendi Metnim',
      category: 'custom',
      snippet,
      content: cleanedText.slice(0, 4500),
      isCustom: true,
    };

    saveCustomArticle(item);
    router.push(`/article/${item.id}`);
  };

  const wordCount = customText
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  return (
    <div className="space-y-6">
      {/* Üst Kart */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-3 py-1 text-xs font-bold text-violet-700">
          <FilePlus2 className="h-3.5 w-3.5" />
          <span>Kendi Metnini veya Haber Linkini Ekle</span>
        </div>

        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900">
          İstediğin İngilizce İçeriği {level} Seviyesine Dönüştür
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-slate-500 sm:text-sm">
          İnternette gördüğünüz bir İngilizce makale linkini veya kendi
          metninizi yapıştırın; yapay zeka seçtiğiniz seviyeye ({level}) uygun
          okuma, dinleme, kelime, yazma ve konuşma dersine dönüştürsün.
        </p>

        {/* Hedef Seviye Seçici (A2 / B1) */}
        <div className="mt-5 rounded-2xl border border-slate-200/80 bg-slate-50 p-3.5">
          <div className="mb-2 text-xs font-bold text-slate-700">
            Dönüştürülecek Hedef İngilizce Seviyesi:
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => handleSelectLevel('A2')}
              className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                level === 'A2'
                  ? 'border-emerald-500 bg-emerald-50/80 ring-1 ring-emerald-500'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-xs font-extrabold text-white">
                  CEFR A2
                </span>
                <span className="text-sm font-bold text-slate-900">
                  Temel – Orta Geçiş
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Kısa ve net cümleler (~120–160 kelime), günlük kelimeler.
              </p>
            </button>

            <button
              type="button"
              onClick={() => handleSelectLevel('B1')}
              className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                level === 'B1'
                  ? 'border-indigo-500 bg-indigo-50/80 ring-1 ring-indigo-500'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-indigo-600 px-2 py-0.5 text-xs font-extrabold text-white">
                  CEFR B1
                </span>
                <span className="text-sm font-bold text-slate-900">
                  Orta Seviye (Intermediate)
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Daha zengin bağlaçlar, doğal orta seviye yapılar (~190–240
                kelime).
              </p>
            </button>
          </div>
        </div>

        {/* Giriş Türü Sekmeleri: Metin Yapıştır vs Haber Linki */}
        <div className="mt-5 inline-flex rounded-2xl border border-slate-200 bg-slate-50 p-1 text-xs font-bold sm:text-sm">
          <button
            type="button"
            onClick={() => {
              setTab('text');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 transition-colors ${
              tab === 'text'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="h-4 w-4" />
            <span>İngilizce Metin Yapıştır</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('url');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 transition-colors ${
              tab === 'url'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Link2 className="h-4 w-4" />
            <span>Haber / Makale Linki</span>
          </button>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-700 sm:text-sm">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Sekme 1: Metin Yapıştır Formu */}
        {tab === 'text' ? (
          <form onSubmit={handleTextSubmit} className="mt-4 space-y-4">
            <div className="flex items-center justify-between">
              <label
                htmlFor="custom-title"
                className="text-xs font-bold text-slate-700"
              >
                Başlık (İsteğe Bağlı)
              </label>
              <button
                type="button"
                onClick={() => {
                  setCustomTitle(SAMPLE_CUSTOM_TEXT.title);
                  setCustomText(SAMPLE_CUSTOM_TEXT.text);
                  setError(null);
                }}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                Örnek İngilizce Metin Doldur
              </button>
            </div>

            <input
              id="custom-title"
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="Örn: Climate technology in modern cities"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />

            <div>
              <label
                htmlFor="custom-body"
                className="mb-1.5 block text-xs font-bold text-slate-700"
              >
                İngilizce Metin
              </label>
              <textarea
                id="custom-body"
                rows={7}
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
                placeholder="Okumak ve çalışmak istediğiniz İngilizce haber, makale, kitap paragrafı veya e-posta metnini buraya yapıştırın..."
                className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
              />
              <div className="mt-1 flex items-center justify-between text-xs text-slate-400">
                <span>En fazla 4.500 karakter</span>
                <span>{wordCount} kelime</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || customText.trim().length < 30}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 px-5 py-3.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-50 sm:w-auto"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Hazırlanıyor...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>
                    {level} Seviyesine Dönüştür ve Çalışmaya Başla
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        ) : (
          /* Sekme 2: URL Çıkarma Formu */
          <form onSubmit={handleUrlSubmit} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="custom-url"
                className="mb-1.5 block text-xs font-bold text-slate-700"
              >
                İngilizce Haber veya Makale Linki (URL)
              </label>
              <input
                id="custom-url"
                type="url"
                required
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://www.bbc.com/news/articles/..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
              />
              <p className="mt-1.5 text-xs text-slate-500">
                BBC, The Guardian, NPR, Wikipedia veya blog yazılarını doğrudan
                yapıştırabilirsiniz.
              </p>
            </div>

            <button
              type="submit"
              disabled={loading || !urlInput.trim()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 px-5 py-3.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-50 sm:w-auto"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Makale Çekiliyor...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>
                    Haberi Çek ve {level} Seviyesinde Aç
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        )}
      </section>

      {/* Daha Önce Eklenen Özel Metinler Listesi */}
      {history.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-extrabold text-slate-900 sm:text-lg">
            Eklediğim Metinler ({history.length})
          </h2>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {history.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm"
              >
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="rounded-full bg-violet-50 px-2.5 py-0.5 font-semibold text-violet-700">
                      {item.source || 'Kendi Metnim'}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatRelativeDateTr(item.pubDate)}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeCustomArticle(item.id)}
                        title="Listeden Kaldır"
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <Link
                    href={`/article/${item.id}`}
                    className="text-base font-bold leading-snug text-slate-900 hover:text-blue-600"
                  >
                    {item.title}
                  </Link>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600">
                    {item.snippet}
                  </p>
                </div>

                <Link
                  href={`/article/${item.id}`}
                  className="mt-3.5 inline-flex items-center gap-1.5 border-t border-slate-100 pt-2.5 text-xs font-bold text-blue-600 hover:text-blue-700"
                >
                  <span>Çalışmaya Devam Et</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
