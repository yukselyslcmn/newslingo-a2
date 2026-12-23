'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Headphones,
  Languages,
  Loader2,
  Pause,
  Play,
  Radio,
  RotateCcw,
  RotateCw,
  Square,
} from 'lucide-react';
import { CefrLevel, DailyBriefingData } from '@/types';
import {
  pauseSpeaking,
  prefetchSpeech,
  resumeSpeaking,
  seekActiveSpeechBy,
  seekActiveSpeechToFraction,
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
  const [isPaused, setIsPaused] = useState(false);
  const [segmentProgress, setSegmentProgress] = useState(0); // 0..1 aktif haber içi ilerleme
  const [audioLoading, setAudioLoading] = useState(false);

  const sessionRef = useRef(0);
  const activeBriefingRef = useRef<DailyBriefingData | null>(null);
  const playingIdxRef = useRef<number | null>(null);

  useEffect(() => {
    sessionRef.current += 1;
    stopSpeaking();
    setPlayingIdx(null);
    playingIdxRef.current = null;
    setIsPaused(false);
    setSegmentProgress(0);
    setBriefing(null);
    activeBriefingRef.current = null;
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
          activeBriefingRef.current = parsed;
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
      activeBriefingRef.current = loaded;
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
    playingIdxRef.current = null;
    setIsPaused(false);
    setSegmentProgress(0);
    setAudioLoading(false);
  };

  const playFromSegment = (data: DailyBriefingData, startIndex: number) => {
    const token = sessionRef.current + 1;
    sessionRef.current = token;
    activeBriefingRef.current = data;
    setIsPaused(false);
    setExpanded(true);

    const playStep = (idx: number) => {
      if (sessionRef.current !== token) return;
      if (idx >= data.segments.length) {
        setPlayingIdx(null);
        playingIdxRef.current = null;
        setIsPaused(false);
        setSegmentProgress(0);
        setAudioLoading(false);
        return;
      }

      const seg = data.segments[idx];
      const nextSeg = data.segments[idx + 1];
      if (nextSeg) {
        prefetchSpeech(nextSeg.textEn);
      }

      setPlayingIdx(idx);
      playingIdxRef.current = idx;
      setSegmentProgress(0);

      speakText(seg.textEn, {
        rate: 0.95,
        onLoading: (l) => {
          if (sessionRef.current === token) setAudioLoading(l);
        },
        onTimeUpdate: (curr, dur) => {
          if (sessionRef.current === token && dur > 0) {
            setSegmentProgress(Math.min(1, Math.max(0, curr / dur)));
          }
        },
        onEnd: () => playStep(idx + 1),
        onError: () => {
          if (sessionRef.current === token) {
            setPlayingIdx(null);
            playingIdxRef.current = null;
            setIsPaused(false);
            setSegmentProgress(0);
            setAudioLoading(false);
          }
        },
      });
    };

    const safeStart = Math.min(Math.max(0, startIndex), data.segments.length - 1);
    playStep(safeStart);
  };

  const handleTogglePlay = async () => {
    if (playingIdx !== null) {
      if (audioLoading) return;
      if (isPaused) {
        if (resumeSpeaking()) setIsPaused(false);
      } else if (pauseSpeaking()) {
        setIsPaused(true);
      }
      return;
    }

    const data = await ensureBriefingLoaded();
    if (data && data.segments.length > 0) {
      playFromSegment(data, 0);
    }
  };

  const handleSkipSeconds = (deltaSeconds: number) => {
    const data = activeBriefingRef.current || briefing;
    const currentIdx = playingIdxRef.current;
    if (!data || currentIdx === null) return;

    const outcome = seekActiveSpeechBy(deltaSeconds);
    if (outcome === 'prev') {
      const prevIdx = Math.max(0, currentIdx - 1);
      playFromSegment(data, prevIdx);
    } else if (outcome === 'next') {
      const nextIdx = Math.min(data.segments.length - 1, currentIdx + 1);
      if (nextIdx !== currentIdx) {
        playFromSegment(data, nextIdx);
      }
    }
  };

  const handleScrubTo = (rawValue: number) => {
    const data = activeBriefingRef.current || briefing;
    const currentIdx = playingIdxRef.current;
    if (!data || data.segments.length === 0 || currentIdx === null) return;

    const clamped = Math.min(data.segments.length - 0.02, Math.max(0, rawValue));
    const targetIdx = Math.floor(clamped);
    const inSegmentFraction = clamped - targetIdx;

    if (targetIdx === currentIdx) {
      if (seekActiveSpeechToFraction(inSegmentFraction)) {
        setSegmentProgress(inSegmentFraction);
      }
      return;
    }

    playFromSegment(data, targetIdx);
  };

  const handleToggleExpand = async () => {
    if (!expanded && !briefing) {
      await ensureBriefingLoaded();
    }
    setExpanded((prev) => !prev);
  };

  const totalSegments = briefing?.segments.length || 0;

  return (
    <section className="overflow-hidden rounded-3xl border border-indigo-200/80 bg-gradient-to-r from-indigo-950 via-slate-900 to-blue-950 text-white shadow-md dark:border-indigo-500/30">
      <div className="px-4 py-3.5 sm:px-6 sm:py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-blue-500/20 text-blue-300 ring-1 ring-blue-400/30">
              <Radio
                className={`h-5 w-5 ${
                  playingIdx !== null && !isPaused
                    ? 'animate-pulse text-emerald-400'
                    : ''
                }`}
              />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-blue-500/25 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-blue-200">
                  2 Dk Podcast • {level}
                </span>
                {playingIdx !== null && briefing && (
                  <span className="text-xs font-bold text-emerald-300">
                    Haber {playingIdx + 1} / {briefing.segments.length}
                    {isPaused ? ' (Duraklatıldı)' : ' çalıyor'}
                  </span>
                )}
              </div>
              <h2 className="mt-0.5 text-sm font-extrabold tracking-tight text-white sm:text-base">
                {briefing?.headlineTr ||
                  `Günün 2 Dakikalık ${level} Sesli Haber Bülteni`}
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
                  ? isPaused
                    ? 'bg-emerald-500 text-white hover:bg-emerald-400'
                    : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                  : 'bg-white text-slate-900 hover:bg-blue-50'
              }`}
            >
              {loading || audioLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Hazırlanıyor...</span>
                </>
              ) : playingIdx !== null ? (
                isPaused ? (
                  <>
                    <Play className="h-4 w-4 fill-current" />
                    <span>Devam Et</span>
                  </>
                ) : (
                  <>
                    <Pause className="h-4 w-4 fill-current" />
                    <span>Duraklat</span>
                  </>
                )
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" />
                  <span>Bülteni Dinle</span>
                </>
              )}
            </button>

            {playingIdx !== null && (
              <button
                type="button"
                onClick={handleStop}
                title="Bülteni Durdur"
                aria-label="Bülteni Durdur"
                className="inline-flex h-10 items-center justify-center gap-1 rounded-2xl bg-rose-500/90 px-3 text-xs font-bold text-white transition-colors hover:bg-rose-600"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span className="hidden sm:inline">Bitir</span>
              </button>
            )}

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

        {/* İleri / Geri Sarma Çubuğu (Bülten Çalarken veya Duraklatıldığında) */}
        {playingIdx !== null && totalSegments > 0 && (
          <div className="mt-3 flex items-center gap-2.5 border-t border-white/10 pt-2.5">
            <button
              type="button"
              onClick={() => handleSkipSeconds(-5)}
              title="5 sn Geri Al / Önceki Haber"
              aria-label="Geri Al"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-bold text-slate-200 transition-colors hover:bg-white/20"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>-5s</span>
            </button>

            <input
              type="range"
              min={0}
              max={totalSegments}
              step={0.02}
              value={Math.min(totalSegments, playingIdx + segmentProgress)}
              onChange={(e) => handleScrubTo(Number(e.target.value))}
              aria-label="Bülten ses konumu"
              className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-white/20 accent-blue-400"
            />

            <button
              type="button"
              onClick={() => handleSkipSeconds(5)}
              title="5 sn İleri Sar / Sonraki Haber"
              aria-label="İleri Sar"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-bold text-slate-200 transition-colors hover:bg-white/20"
            >
              <span>+5s</span>
              <RotateCw className="h-3.5 w-3.5" />
            </button>

            <span className="shrink-0 text-[11px] font-bold tabular-nums text-slate-300">
              {playingIdx + 1}/{totalSegments}
            </span>
          </div>
        )}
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
              <span>
                {showTr ? 'Türkçeyi Gizle' : 'Türkçe Çeviriyi Göster'}
              </span>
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
                        {isPaused ? 'Duraklatıldı' : 'Okunuyor'}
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
