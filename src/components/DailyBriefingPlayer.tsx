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
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CefrLevel, DailyBriefingData } from '@/types';
import {
  getPreferredVolume,
  isPreferredMuted,
  pauseSpeaking,
  prefetchSpeech,
  resumeSpeaking,
  seekActiveSpeechBy,
  seekActiveSpeechToFraction,
  setPreferredMuted,
  setPreferredVolume,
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
  const [segmentProgress, setSegmentProgress] = useState(0);
  const [audioLoading, setAudioLoading] = useState(false);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isScrolledPast, setIsScrolledPast] = useState(false);

  const containerRef = useRef<HTMLElement | null>(null);
  const sessionRef = useRef(0);
  const activeBriefingRef = useRef<DailyBriefingData | null>(null);
  const playingIdxRef = useRef<number | null>(null);
  const lastNonZeroVolRef = useRef(0.8);

  useEffect(() => {
    const savedVol = getPreferredVolume();
    const savedMuted = isPreferredMuted();
    setVolume(savedVol);
    setIsMuted(savedMuted || savedVol === 0);
    if (savedVol > 0) lastNonZeroVolRef.current = savedVol;
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        setIsScrolledPast(!entries[0].isIntersecting);
      },
      { threshold: 0.05 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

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

  const handleChangeVolume = (nextVolume: number) => {
    const clamped = Math.min(1, Math.max(0, nextVolume));
    setVolume(clamped);
    setPreferredVolume(clamped);
    if (clamped === 0) {
      setIsMuted(true);
      setPreferredMuted(true);
    } else {
      lastNonZeroVolRef.current = clamped;
      if (isMuted) {
        setIsMuted(false);
        setPreferredMuted(false);
      }
    }
  };

  const handleToggleMute = () => {
    if (isMuted || volume === 0) {
      const restored = volume > 0 ? volume : lastNonZeroVolRef.current || 0.8;
      setVolume(restored);
      setIsMuted(false);
      setPreferredVolume(restored);
      setPreferredMuted(false);
    } else {
      lastNonZeroVolRef.current = volume > 0 ? volume : 0.8;
      setIsMuted(true);
      setPreferredMuted(true);
    }
  };

  const effectiveVolume = isMuted ? 0 : volume;
  const volumePercent = Math.round(effectiveVolume * 100);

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
        rate: 1.0,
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
  const currentSegment =
    playingIdx !== null && briefing ? briefing.segments[playingIdx] : null;

  return (
    <>
      <section
        ref={containerRef}
        className="nl-card overflow-hidden"
      >
        <div className="px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0F1D36] text-white dark:bg-teal-500/20 dark:text-teal-300">
                <Radio
                  className={`h-5 w-5 ${
                    playingIdx !== null && !isPaused
                      ? 'animate-pulse text-emerald-400'
                      : ''
                  }`}
                />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#1A73E8] dark:bg-teal-500/15 dark:text-teal-300">
                    2 DK BÜLTEN · {level} · 1.0X
                  </span>
                  {playingIdx !== null && briefing && (
                    <span className="font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                      Haber {playingIdx + 1}/{briefing.segments.length}
                      {isPaused ? ' (Duraklatıldı)' : ' çalıyor'}
                    </span>
                  )}
                </div>
                <h2 className="mt-0.5 truncate text-sm font-bold text-slate-900 sm:text-[15px] dark:text-[#ECF2F5]">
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
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold shadow-sm transition-colors disabled:opacity-60 sm:text-sm ${
                  playingIdx !== null
                    ? isPaused
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                    : 'bg-[#1A73E8] text-white hover:bg-blue-700 dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400'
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
                  className="inline-flex h-9 items-center justify-center gap-1 rounded-xl bg-rose-600 px-3 text-xs font-bold text-white transition-colors hover:bg-rose-700"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span className="hidden sm:inline">Bitir</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleToggleExpand()}
                aria-label="Bülten metnini aç/kapat"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:bg-slate-100 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#93A5B1] dark:hover:text-white"
              >
                {expanded ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {/* İleri/Geri Sarma & Ses Seviyesi Çubuğu */}
          {playingIdx !== null && totalSegments > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2.5 border-t border-slate-200/80 pt-3 dark:border-[#2B373E]">
              <button
                type="button"
                onClick={() => handleSkipSeconds(-5)}
                title="5 sn Geri Al / Önceki Haber"
                aria-label="Geri Al"
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#ECF2F5]"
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
                className="h-1.5 min-w-[100px] flex-1 cursor-pointer appearance-none rounded-full bg-slate-200 accent-[#1A73E8] dark:bg-[#2B373E] dark:accent-teal-400"
              />

              <button
                type="button"
                onClick={() => handleSkipSeconds(5)}
                title="5 sn İleri Sar / Sonraki Haber"
                aria-label="İleri Sar"
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#ECF2F5]"
              >
                <span>+5s</span>
                <RotateCw className="h-3.5 w-3.5" />
              </button>

              <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums text-slate-500 dark:text-[#93A5B1]">
                {playingIdx + 1}/{totalSegments}
              </span>

              <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 dark:border-[#2B373E] dark:bg-[#1F282D]">
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={effectiveVolume === 0 ? 'Sesi Aç' : 'Sesi Kapat'}
                  className="text-slate-600 hover:text-slate-900 dark:text-[#93A5B1] dark:hover:text-white"
                >
                  {effectiveVolume === 0 ? (
                    <VolumeX className="h-3.5 w-3.5 text-rose-500" />
                  ) : effectiveVolume < 0.5 ? (
                    <Volume1 className="h-3.5 w-3.5 text-[#1A73E8] dark:text-teal-400" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 text-[#1A73E8] dark:text-teal-400" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={effectiveVolume}
                  onChange={(e) => handleChangeVolume(Number(e.target.value))}
                  aria-label="Bülten ses seviyesi"
                  className="h-1.5 w-16 cursor-pointer appearance-none rounded-full bg-slate-200 accent-[#1A73E8] dark:bg-[#2B373E] dark:accent-teal-400"
                />
                <span className="w-8 text-right font-mono text-[10px] font-bold tabular-nums text-slate-500 dark:text-[#93A5B1]">
                  %{volumePercent}
                </span>
              </div>
            </div>
          )}
        </div>

        {error && (
          <div className="border-t border-rose-200 bg-rose-50 px-5 py-2.5 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-200">
            {error}
          </div>
        )}

        {expanded && briefing && (
          <div className="space-y-3 border-t border-slate-200/80 bg-slate-50/70 px-4 py-4 sm:px-5 dark:border-[#2B373E] dark:bg-[#141A1D]">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-[#93A5B1]">
                <Headphones className="h-3.5 w-3.5 text-[#1A73E8] dark:text-teal-400" />
                <span>4 Öne Çıkan Dünya Haberi</span>
              </span>
              <button
                type="button"
                onClick={() => setShowTr((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#2B373E] dark:bg-[#181F23] dark:text-[#ECF2F5]"
              >
                <Languages className="h-3.5 w-3.5 text-[#1A73E8] dark:text-teal-400" />
                <span>{showTr ? 'Türkçeyi Gizle' : 'Türkçe Çeviri'}</span>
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
                    className={`rounded-xl border p-3.5 text-left transition-all ${
                      active
                        ? 'border-[#1A73E8] bg-blue-50/80 ring-1 ring-[#1A73E8]/30 dark:border-teal-500 dark:bg-teal-500/10'
                        : 'border-slate-200/90 bg-white hover:border-slate-300 dark:border-[#2B373E] dark:bg-[#181F23] dark:hover:border-teal-500/40'
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="font-bold text-[#1A73E8] dark:text-teal-400">
                        #{idx + 1} · {seg.source}
                      </span>
                      {active && (
                        <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                          {isPaused ? 'Duraklatıldı' : 'Okunuyor'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs leading-relaxed text-slate-800 sm:text-sm dark:text-[#ECF2F5]">
                      {seg.textEn}
                    </p>
                    {showTr && seg.textTr && (
                      <p className="mt-2 border-t border-slate-200/70 pt-1.5 text-xs leading-relaxed text-slate-500 dark:border-[#2B373E] dark:text-[#93A5B1]">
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

      {/* Seçenek 6: Kaydırınca Ekranda Sabit Kalan Mini Ses Çubuğu */}
      {playingIdx !== null && isScrolledPast && totalSegments > 0 && (
        <div
          role="region"
          aria-label="Sabit Mini Bülten Oynatıcı"
          className="fixed inset-x-3 bottom-[68px] z-40 rounded-2xl border border-slate-200 bg-white/95 p-2.5 shadow-xl backdrop-blur-xl md:bottom-5 md:left-auto md:right-6 md:w-96 dark:border-[#2B373E] dark:bg-[#181F23]/95"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleTogglePlay()}
                aria-label={isPaused ? 'Devam Et' : 'Duraklat'}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1A73E8] text-white shadow-sm hover:bg-blue-700 dark:bg-teal-500 dark:text-slate-950"
              >
                {isPaused ? (
                  <Play className="h-3.5 w-3.5 fill-current" />
                ) : (
                  <Pause className="h-3.5 w-3.5 fill-current" />
                )}
              </button>
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-slate-900 dark:text-[#ECF2F5]">
                  {currentSegment?.source || '2 Dk Bülten'} · #{playingIdx + 1}/
                  {totalSegments}
                </div>
                <div className="mt-1 h-1 w-28 overflow-hidden rounded-full bg-slate-200 dark:bg-[#2B373E]">
                  <div
                    className="h-full bg-[#1A73E8] transition-all dark:bg-teal-400"
                    style={{
                      width: `${Math.round(
                        ((playingIdx + segmentProgress) / totalSegments) * 100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => handleSkipSeconds(-5)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] font-bold text-slate-700 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#ECF2F5]"
              >
                -5s
              </button>
              <button
                type="button"
                onClick={() => handleSkipSeconds(5)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] font-bold text-slate-700 dark:border-[#2B373E] dark:bg-[#1F282D] dark:text-[#ECF2F5]"
              >
                +5s
              </button>
              <button
                type="button"
                onClick={handleStop}
                aria-label="Bülteni kapat"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
