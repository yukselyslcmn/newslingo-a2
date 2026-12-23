'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Languages,
  Loader2,
  MessageSquare,
  Mic,
  Send,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import { ChatMessage, SimplifiedArticle } from '@/types';
import {
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  speakText,
  startSpeechRecognition,
} from '@/lib/speech';
import { addMistakeLogs } from '@/lib/storage';

interface NewsChatTutorProps {
  article: SimplifiedArticle;
}

const QUICK_STARTERS = [
  'I think this news is very interesting because...',
  'Can you explain the main reason in simple words?',
  'Do you think this will change daily life?',
];

export default function NewsChatTutor({ article }: NewsChatTutorProps) {
  const initialMessage = useMemo<ChatMessage>(
    () => ({
      id: 'welcome',
      role: 'assistant',
      textEn: `Hi! We just read "${article.a2Title}". ${
        article.writingPromptEn ||
        'What did you find most interesting about this story?'
      }`,
      translationTr: `Merhaba! Az önce bu haberi okuduk. ${
        article.writingPromptTr ||
        'Bu haberde seni en çok ne ilgilendirdi? Kısaca İngilizce yaz veya konuşarak cevapla!'
      }`,
      createdAt: new Date().toISOString(),
    }),
    [article.a2Title, article.writingPromptEn, article.writingPromptTr]
  );

  const [messages, setMessages] = useState<ChatMessage[]>([initialMessage]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openTr, setOpenTr] = useState<Record<string, boolean>>({
    welcome: true,
  });
  const [ttsSupported, setTtsSupported] = useState(true);
  const [sttSupported, setSttSupported] = useState(false);
  const [listening, setListening] = useState(false);

  const recognizerRef = useRef<{ stop: () => void } | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setTtsSupported(isSpeechSynthesisSupported());
    setSttSupported(isSpeechRecognitionSupported());
  }, []);

  useEffect(() => {
    setMessages([initialMessage]);
    setOpenTr({ welcome: true });
    setInput('');
    setError(null);
  }, [initialMessage]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length, loading]);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `user_${Date.now()}`,
      role: 'user',
      textEn: trimmed,
      createdAt: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setError(null);
    setLoading(true);

    try {
      const articleText = article.paragraphs.map((p) => p.en).join('\n\n');
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          articleTitle: article.a2Title,
          articleText,
          level: article.level || 'A2',
          history: messages.map((m) => ({ role: m.role, textEn: m.textEn })),
          userMessage: trimmed,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Sohbet yanıtı alınamadı.');
      }

      const aiMsg: ChatMessage = {
        id: `ai_${Date.now()}`,
        role: 'assistant',
        textEn: data.replyEn,
        translationTr: data.translationTr,
        correctionTipTr: data.correctionTipTr,
        betterWayEn: data.betterWayEn,
        createdAt: new Date().toISOString(),
      };

      if (data.correctionTipTr && data.betterWayEn) {
        addMistakeLogs([
          {
            type: 'writing',
            original: trimmed,
            correction: data.betterWayEn,
            reasonTr: data.correctionTipTr,
            articleTitle: article.a2Title,
          },
        ]);
      }

      setMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Sohbet sırasında hata oluştu.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleToggleVoiceInput = () => {
    if (listening) {
      recognizerRef.current?.stop();
      setListening(false);
      return;
    }

    setError(null);
    setListening(true);
    recognizerRef.current = startSpeechRecognition({
      lang: 'en-US',
      onInterim: (t) => setInput(t),
      onFinal: (finalText) => {
        setInput(finalText);
        setListening(false);
      },
      onError: (msg) => {
        setError(msg);
        setListening(false);
      },
      onEnd: () => setListening(false),
    });
  };

  return (
    <section
      id="ai-chat-tutor"
      className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
            <MessageSquare className="h-3.5 w-3.5" />
            <span>AI Haber Sohbet Öğretmeni ({article.level || 'A2'})</span>
          </div>
          <h2 className="mt-2 text-lg font-extrabold text-slate-900 sm:text-xl dark:text-white">
            Bu Haber Hakkında İngilizce Sohbet Et
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm dark:text-slate-400">
            Seviyene uygun doğal diyalog kur; öğretmen sohbeti bölmeden küçük
            ifade ipuçları verir.
          </p>
        </div>
      </div>

      {/* Mesaj Alanı */}
      <div className="max-h-[380px] space-y-3 overflow-y-auto rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 sm:p-4 dark:border-slate-800 dark:bg-slate-950/50">
        {messages.map((msg) => {
          const isAi = msg.role === 'assistant';
          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isAi ? 'items-start' : 'items-end'}`}
            >
              <div
                className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed sm:max-w-[82%] ${
                  isAi
                    ? 'border border-slate-200 bg-white text-slate-800 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
                    : 'bg-blue-600 text-white shadow-sm'
                }`}
              >
                {isAi && (
                  <div className="mb-1 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-violet-600 dark:text-violet-400">
                      <Bot className="h-3.5 w-3.5" />
                      AI Öğretmen
                    </span>
                    <div className="flex items-center gap-1.5">
                      {ttsSupported && (
                        <button
                          type="button"
                          onClick={() => speakText(msg.textEn, { rate: 0.92 })}
                          title="Yanıtı Dinle"
                          className="rounded-lg p-1 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-slate-800"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {msg.translationTr && (
                        <button
                          type="button"
                          onClick={() =>
                            setOpenTr((prev) => ({
                              ...prev,
                              [msg.id]: !prev[msg.id],
                            }))
                          }
                          title="Türkçe Çeviriyi Göster/Gizle"
                          className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                        >
                          <Languages className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <p>{msg.textEn}</p>

                {isAi && openTr[msg.id] && msg.translationTr && (
                  <p className="mt-2 border-t border-slate-100 pt-1.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    {msg.translationTr}
                  </p>
                )}

                {isAi && msg.correctionTipTr && (
                  <div className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50/80 p-2.5 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-100">
                    <div className="inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-300">
                      <Sparkles className="h-3 w-3" />
                      Küçük İpucu:
                    </div>
                    <p className="mt-0.5">{msg.correctionTipTr}</p>
                    {msg.betterWayEn && (
                      <p className="mt-1 font-semibold text-emerald-700 dark:text-emerald-300">
                        Daha doğal hali: &ldquo;{msg.betterWayEn}&rdquo;
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {loading && (
          <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin text-violet-600" />
            <span>AI Öğretmen yazıyor...</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Hızlı Başlatıcı İfadeler */}
      {messages.length <= 2 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {QUICK_STARTERS.map((starter) => (
            <button
              key={starter}
              type="button"
              onClick={() => setInput(starter)}
              className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              + {starter}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="mt-3 flex items-start gap-2 overflow-hidden rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 break-words">{error}</span>
        </div>
      )}

      {/* Mesaj Gönderme Formu (Klavye + Sesli Dikte) */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
        className="mt-3.5 flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="İngilizce cevabını yaz veya mikrofona bas..."
          className="flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />

        {sttSupported && (
          <button
            type="button"
            onClick={handleToggleVoiceInput}
            aria-label="Sesle yaz"
            title="İngilizce konuşarak yaz"
            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition-colors ${
              listening
                ? 'animate-pulse border-rose-500 bg-rose-600 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {listening ? (
              <Square className="h-4 w-4 fill-current" />
            ) : (
              <Mic className="h-4 w-4" />
            )}
          </button>
        )}

        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-violet-600 px-4 text-sm font-bold text-white shadow-sm hover:bg-violet-700 disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Gönder</span>
        </button>
      </form>
    </section>
  );
}
