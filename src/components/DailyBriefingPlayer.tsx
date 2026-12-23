'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Headphones,
  Languages,
  Loader2,
  Play,
  Radio,
  Square,
} from 'lucide-react';
import { CefrLevel, DailyBriefingData } from '@/types';
import {
  prefetchSpeech,
  speakText,
  stopSpeaking,
} from '@/lib/speech';
import { getTodayDateKey } from '@/lib/storage';

interface DailyBriefingPlayerProps {
  level: CefrLevel;
}

export default function DailyBriefingPlayer({
  level,
}: DailyBriefingPlayerProps) {
  const [briefing, setBriefing] = useState<DailyBriefingData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [showTr, setShowTr] = useState(false);
  const [playingIdx, setPlayingIdx] = useState<number | null>(null);
  const [audioLoading, setAudioLoading] = useState(false);

  const sessionRef = useRef(0);

  useEffect(() => {
    // Seviye değiştiğinde oynatmayı durdur ve yeni seviye için hazır ol
    sessionRef.current += 1;
    stopSpeaking();
    setPlayingIdx(null);
    setBriefing(null);
  }, [level]);

  useEffect(() => {
    return () => {
      sessionRef.current += 1;
      stopSpeaking();
    };
  }, []);

  const ensureBriefingLoaded = async (): Promise<DailyBriefingData | null> => {
    if (briefing && briefing.level === level) return briefing;

    const cacheKey = `newslingo_briefing_${getTodayDateKey()}_${level}`;
    try {
      const localRaw = window.localStorage.getItem(cacheKey);
      if (localRaw) {
        const parsed = JSON.parse(localRaw) as DailyBriefingData;
        if (parsed?.segments?.length > 0) {
          setBriefing(parsed);
          return parsed;
        }
      }
    } catch {
      // sessizce geç
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/briefing?level=${level}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Bülten hazırlanamadı.');
      }
      const loaded = data as DailyBriefingData;
      setBriefing(loaded);
      try {
        window.localStorage.setItem(cacheKey, JSON.stringify(loaded));
      } catch {
        // sessizce geç
      }
      return loaded;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Sesli bülten yüklenemedi.'
      );
      return null;
    } finally {
      setLoading(false);
    }
  };

  const handleStop = () => {
    sessionRef.current += 1;
    stopSpeaking();
    setPlayingIdx(null);
    setAudioLoading(false);
  };

  const playFromSegment = (data: DailyBriefingData, startIndex: number) => {
    const token = sessionRef.current + 1;
    sessionRef.current = token;
    setExpanded(true);

    const playStep = (idx: number) => {
      if (sessionRef.current !== token) return;
      if (idx >= data.segments.length) {
        setPlayingIdx(null);
        setAudioLoading(false);
        return;
      }

      const seg = data.segments[idx];
      const nextSeg = data.segments[idx + 1];
      if (nextSeg) {
        prefetchSpeech(nextSeg.textEn);
      }

      setPlayingIdx(idx);
      speakText(seg.textEn, {
        rate: 0.95,
        onLoading: (l) => {
          if (sessionRef.current === token) setAudioLoading(l);
        },
        onEnd: () => playStep(idx + 1),
        onError: () => {
          if (sessionRef.current === token) {
            setPlayingIdx(null);
            setAudioLoading(false);
          }
        },
      });
    };

    playStep(startIndex);
  };

  const handleTogglePlay = async () => {
    if (playingIdx !== null) {
      handleStop();
      return;
    }
    const data = await ensureBriefingLoaded();
    if (data && data.segments.length > 0) {
      playFromSegment(data, 0);
    }
  };

  const handleToggleExpand = async () => {
    if (!expanded && !briefing) {
      await ensureBriefingLoaded();
    }
    setExpanded((prev) => !prev);
  };

  return (
    <section className="overflow-hidden rounded-3xl border border-indigo-200/80 bg-gradient-to-r from-indigo-950 via-slate-900 to-blue-950 text-white shadow-md dark:border-indigo-500/30">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-blue-500/20 text-blue-300 ring-1 ring-blue-400/30">
            <Radio
              className={`h-5 w-5 ${playingIdx !== null ? 'animate-pulse text-emerald-400' : ''}`}
            />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-blue-500/25 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-blue-200">
                2 Dk Podcast • {level}
              </span>
              {playingIdx !== null && briefing && (
                <span className="text-xs font-bold text-emerald-300">
                  Haber {playingIdx + 1} / {briefing.segments.length} çalıyor
                </span>
              )}
            </div>
            <h2 className="mt-0.5 text-sm font-extrabold tracking-tight text-white sm:text-base">
              {briefing?.headlineTr || `Günün 2 Dakikalık ${level} Sesli Haber Bülteni`}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleTogglePlay()}
            className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-extrabold shadow-sm transition-all disabled:opacity-60 sm:text-sm ${
              playingIdx !== null
                ? 'bg-rose-500 text-white hover:bg-rose-600'
                : 'bg-white text-slate-900 hover:bg-blue-50'
            }`}
          >
            {loading || audioLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Hazırlanıyor...</span>
              </>
            ) : playingIdx !== null ? (
              <>
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Durdur</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" />
                <span>Bülteni Dinle</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleToggleExpand()}
            aria-label="Bülten metnini aç/kapat"
            className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-white/10 text-slate-200 transition-colors hover:bg-white/20"
          >
            {expanded ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="border-t border-white/10 bg-rose-950/60 px-5 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {expanded && briefing && (
        <div className="space-y-3 border-t border-white/10 bg-slate-950/40 px-4 py-4 sm:px-6">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <Headphones className="h-3.5 w-3.5 text-blue-400" />
              <span>4 Öne Çıkan Dünya Haberi</span>
            </span>
            <button
              type="button"
              onClick={() => setShowTr((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1 text-xs font-semibold text-slate-200 hover:bg-white/20"
            >
              <Languages className="h-3.5 w-3.5" />
              <span>{showTr ? 'Türkçeyi Gizle' : 'Türkçe Çeviriyi Göster'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {briefing.segments.map((seg, idx) => {
              const active = playingIdx === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => playFromSegment(briefing, idx)}
                  className={`rounded-2xl border p-3.5 text-left transition-all ${
                    active
                      ? 'border-blue-400 bg-blue-500/20 ring-1 ring-blue-400/50'
                      : 'border-white/10 bg-white/5 hover:bg-white/10'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-extrabold text-blue-300">
                      #{idx + 1} • {seg.source}
                    </span>
                    {active && (
                      <span className="rounded-full bg-emerald-500/25 px-2 py-0.5 font-bold text-emerald-300">
                        Okunuyor
                      </span>
                    )}
                  </div>
                  <p className="text-xs leading-relaxed text-slate-100 sm:text-sm">
                    {seg.textEn}
                  </p>
                  {showTr && seg.textTr && (
                    <p className="mt-2 border-t border-white/10 pt-1.5 text-xs leading-relaxed text-slate-300">
                      {seg.textTr}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
