import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Plus,
  Trash2,
  Copy,
  Check,
  Download,
  Archive,
  Eye,
  Repeat,
  Info,
  Layers,
  SlidersHorizontal,
  BookmarkCheck,
  Flag,
  FileText,
  Sparkles,
  Loader2,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { toPng, toJpeg } from 'html-to-image';
import confetti from 'canvas-confetti';
import JSZip from 'jszip';
import AyahMarker from './AyahMarker';
import { triggerFileDownload } from '../utils/downloadHelper';
import {
  splitVerseChunksWithAI,
  translateSingleChunkWithAI,
} from '../services/aiTranslationService';

// Helper to tokenize Arabic words and handle waqaf pause marks
export function parseArabicWords(text) {
  if (!text) return [];
  const rawTokens = text.trim().split(/\s+/).filter(Boolean);
  const words = [];
  const waqafOnlyRegex = /^[\u06D6-\u06ED\u0615-\u061Aۗۖۘۙۚۛۜ]+$/;

  for (let i = 0; i < rawTokens.length; i++) {
    const token = rawTokens[i];
    if (waqafOnlyRegex.test(token) && words.length > 0) {
      words[words.length - 1].text += ` ${token}`;
      words[words.length - 1].hasWaqaf = true;
    } else {
      words.push({
        index: words.length,
        text: token,
        hasWaqaf: false,
      });
    }
  }
  return words;
}

// Helper to tokenize translation words for translation-only splitting
export function parseTranslationWords(text) {
  if (!text) return [];
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((token, index) => ({
      index,
      text: token,
    }));
}

function createInitialTranslationChunks(tWords, arabicFallbackText, arabicWordCount) {
  const safeArabicEnd = Math.max(0, arabicWordCount - 1);
  const now = Date.now();
  if (tWords.length > 14) {
    const mid = Math.floor(tWords.length / 2);
    return [
      {
        id: `chunk-${now}-1`,
        chunkType: 'translation',
        startIndex: 0,
        endIndex: safeArabicEnd,
        arabicText: arabicFallbackText,
        translationStartIndex: 0,
        translationEndIndex: mid,
        customTranslation: tWords.slice(0, mid + 1).map((w) => w.text).join(' '),
      },
      {
        id: `chunk-${now}-2`,
        chunkType: 'translation',
        startIndex: 0,
        endIndex: safeArabicEnd,
        arabicText: arabicFallbackText,
        translationStartIndex: Math.min(tWords.length - 1, mid + 1),
        translationEndIndex: tWords.length - 1,
        customTranslation: tWords.slice(mid + 1).map((w) => w.text).join(' '),
      },
    ];
  }
  return [
    {
      id: `chunk-${now}-1`,
      chunkType: 'translation',
      startIndex: 0,
      endIndex: safeArabicEnd,
      arabicText: arabicFallbackText,
      translationStartIndex: 0,
      translationEndIndex: tWords.length - 1,
      customTranslation: tWords.map((w) => w.text).join(' '),
    },
  ];
}

export default function VerseChunker({
  previewRef,
  currentVerseData,
  selectedAyah,
  surahInfo,
  isTransparent,
  bgColor,
  textColor = '#fdf6e6',
  isChunkMode,
  setIsChunkMode,
  chunks,
  setChunks,
  activeChunkIndex,
  setActiveChunkIndex,
  previewTarget = 'full',
  setPreviewTarget,
  fontFamily = 'font-scheherazade',
  arabicFontSize = 32,
  arabicLineHeight = 2.2,
  aspectRatio = '16:9',
  showArabic = true,
  showTranslation = true,
  showTransliteration = true,
  latinFontSize = 14,
  translationLang = 'id',
  translationFontSize = 19,
  translationFontFamily = 'font-outfit',
  translationAllCaps = false,
  showTranslationAyahNumber = true,
  translationTextColor = '#d4b187',
  showReference = false,
  showBismillah = false,
  showAyahNumber = true,
  textAlign = 'center',
  verticalOffset = 0,
  customVerseTranslation = '',
}) {
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [zipProgress, setZipProgress] = useState({ text: '', percent: 0 });
  const [downloadingSingle, setDownloadingSingle] = useState(false);
  const chunkExportRef = useRef(null);
  const [exportingChunk, setExportingChunk] = useState(null);

  // AI Translation States
  const [isAiSplitting, setIsAiSplitting] = useState(false);
  const [singleAiLoadingId, setSingleAiLoadingId] = useState(null);
  const [aiFeedback, setAiFeedback] = useState(null);

  // Target boundary to set when clicking word chips: 'start' or 'end'
  const [selectionTarget, setSelectionTarget] = useState('start');

  // Parse words from current verse
  const words = useMemo(() => {
    return parseArabicWords(currentVerseData?.arabicText || '');
  }, [currentVerseData?.arabicText]);

  const isTranslationOnly = !showArabic && showTranslation;

  const activeFullTranslation = useMemo(() => {
    if (customVerseTranslation && customVerseTranslation.trim() !== '') {
      return customVerseTranslation.trim();
    }
    return translationLang === 'id'
      ? currentVerseData?.indonesianText || ''
      : currentVerseData?.englishText || '';
  }, [
    customVerseTranslation,
    translationLang,
    currentVerseData?.indonesianText,
    currentVerseData?.englishText,
  ]);

  const translationWords = useMemo(() => {
    return parseTranslationWords(activeFullTranslation);
  }, [activeFullTranslation]);

  const activeWords = isTranslationOnly ? translationWords : words;

  // Current active chunk target
  const currentTargetChunk = useMemo(() => {
    return chunks[activeChunkIndex] || chunks[0];
  }, [chunks, activeChunkIndex]);

  // Range state for currently active / edited chunk
  const [rangeSelection, setRangeSelection] = useState({ start: 0, end: 0 });

  const prevTranslationLangRef = useRef(translationLang);

  // Initialize chunks when verse changes, mode changes, or when chunk list is empty
  useEffect(() => {
    if (isTranslationOnly) {
      if (translationWords.length === 0) return;
      const hasOnlyUntouchedArabicChunks =
        chunks.length > 0 &&
        chunks.every(
          (c) =>
            c.chunkType !== 'translation' &&
            c.translationStartIndex === undefined &&
            !(c.customTranslation || '').trim()
        );

      if (chunks.length === 0 || hasOnlyUntouchedArabicChunks) {
        setChunks(
          createInitialTranslationChunks(
            translationWords,
            currentVerseData?.arabicText || '',
            words.length
          )
        );
        setActiveChunkIndex(0);
      }
      return;
    }

    if (words.length > 0 && chunks.length === 0) {
      if (words.length > 14) {
        const mid = Math.floor(words.length / 2);
        const chunk1 = {
          id: `chunk-${Date.now()}-1`,
          chunkType: 'arabic',
          startIndex: 0,
          endIndex: mid,
          arabicText: words.slice(0, mid + 1).map((w) => w.text).join(' '),
          customTranslation: '',
        };
        const chunk2 = {
          id: `chunk-${Date.now()}-2`,
          chunkType: 'arabic',
          startIndex: Math.min(words.length - 1, mid + 1),
          endIndex: words.length - 1,
          arabicText: words.slice(mid + 1).map((w) => w.text).join(' '),
          customTranslation: '',
        };
        setChunks([chunk1, chunk2]);
        setActiveChunkIndex(0);
      } else {
        const chunk1 = {
          id: `chunk-${Date.now()}-1`,
          chunkType: 'arabic',
          startIndex: 0,
          endIndex: words.length - 1,
          arabicText: words.map((w) => w.text).join(' '),
          customTranslation: '',
        };
        setChunks([chunk1]);
        setActiveChunkIndex(0);
      }
    }
  }, [
    selectedAyah,
    surahInfo?.number,
    words.length,
    isTranslationOnly,
    translationWords.length,
    chunks.length,
  ]);

  // Re-initialize translation chunks when language changes in translation-only mode
  useEffect(() => {
    if (prevTranslationLangRef.current !== translationLang) {
      prevTranslationLangRef.current = translationLang;
      if (isTranslationOnly && translationWords.length > 0) {
        setChunks(
          createInitialTranslationChunks(
            translationWords,
            currentVerseData?.arabicText || '',
            words.length
          )
        );
        setActiveChunkIndex(0);
      }
    }
  }, [translationLang, isTranslationOnly, translationWords, currentVerseData?.arabicText, words.length]);

  // Keep rangeSelection in sync with the current chunk
  useEffect(() => {
    if (currentTargetChunk && activeWords.length > 0) {
      const rawStart = isTranslationOnly
        ? currentTargetChunk.translationStartIndex ?? 0
        : currentTargetChunk.startIndex ?? 0;
      const rawEnd = isTranslationOnly
        ? currentTargetChunk.translationEndIndex ?? activeWords.length - 1
        : currentTargetChunk.endIndex ?? activeWords.length - 1;
      const validStart = Math.min(Math.max(0, rawStart), activeWords.length - 1);
      const validEnd = Math.min(Math.max(validStart, rawEnd), activeWords.length - 1);
      setRangeSelection({ start: validStart, end: validEnd });
    }
  }, [currentTargetChunk, activeWords.length, isTranslationOnly]);

  // Safe and direct chunk range update helper
  const updateChunkRange = (chunkId, newStart, newEnd) => {
    if (!chunkId || activeWords.length === 0) return;
    const validStart = Math.max(0, Math.min(newStart, activeWords.length - 1));
    const validEnd = Math.max(validStart, Math.min(newEnd, activeWords.length - 1));
    const slicedText = activeWords
      .slice(validStart, validEnd + 1)
      .map((w) => w.text)
      .join(' ');

    setRangeSelection({ start: validStart, end: validEnd });

    setChunks((prev) =>
      prev.map((c) => {
        if (c.id === chunkId) {
          if (isTranslationOnly) {
            return {
              ...c,
              chunkType: 'translation',
              translationStartIndex: validStart,
              translationEndIndex: validEnd,
              customTranslation: slicedText,
            };
          }
          return {
            ...c,
            chunkType: 'arabic',
            startIndex: validStart,
            endIndex: validEnd,
            arabicText: slicedText,
          };
        }
        return c;
      })
    );
  };

  // Handle clicking a word chip in the word cloud
  const handleWordChipClick = (clickedIdx) => {
    if (!currentTargetChunk) return;

    if (selectionTarget === 'start') {
      // Set start word
      const newStart = clickedIdx;
      const newEnd = Math.max(newStart, rangeSelection.end);
      updateChunkRange(currentTargetChunk.id, newStart, newEnd);
      // Automatically advance to 'end' target for the next click
      setSelectionTarget('end');
    } else {
      // Set end word
      const newEnd = clickedIdx;
      const newStart = Math.min(rangeSelection.start, newEnd);
      updateChunkRange(currentTargetChunk.id, newStart, newEnd);
      // Switch back to 'start' target
      setSelectionTarget('start');
    }
  };

  // Helper for export styles
  const getAspectRatioStyle = (ratio) => {
    switch (ratio) {
      case '1:1':
        return { aspectRatio: '1 / 1', minHeight: '480px', width: '100%' };
      case '9:16':
        return { aspectRatio: '9 / 16', minHeight: '620px', width: '100%' };
      case '4:5':
        return { aspectRatio: '4 / 5', minHeight: '540px', width: '100%' };
      case '16:9':
        return { aspectRatio: '16 / 9', minHeight: '400px', width: '100%' };
      case 'auto':
      default:
        return { minHeight: 'auto', width: '100%' };
    }
  };

  const getFontFamilyName = (f) => {
    if (f === 'font-scheherazade') return "'Scheherazade New', serif";
    if (f === 'font-amiri-quran') return "'Amiri Quran', serif";
    return "'Amiri', serif";
  };

  const getTranslationFontName = () => {
    switch (translationFontFamily) {
      case 'font-bebas':
        return "'Bebas Neue', Impact, sans-serif";
      case 'font-oswald':
        return "'Oswald', sans-serif";
      case 'font-lora':
        return "'Lora', Georgia, serif";
      case 'font-jakarta':
        return "'Plus Jakarta Sans', system-ui, sans-serif";
      case 'font-merriweather':
        return "'Merriweather', Georgia, serif";
      case 'font-outfit':
        return "'Outfit', system-ui, sans-serif";
      case 'font-inter':
      default:
        return "'Inter', system-ui, sans-serif";
    }
  };

  // Add a new chunk (Arabic breath chunk or Translation piece)
  const handleAddChunk = () => {
    if (isTranslationOnly) {
      if (translationWords.length === 0) return;
      const lastChunk = chunks[chunks.length - 1];
      const lastEnd = lastChunk?.translationEndIndex;
      let nextStart = 0;
      let nextEnd = translationWords.length - 1;

      if (typeof lastEnd === 'number') {
        if (lastEnd < translationWords.length - 1) {
          nextStart = lastEnd + 1;
          nextEnd = translationWords.length - 1;
        } else {
          nextStart = Math.floor(translationWords.length / 2);
          nextEnd = translationWords.length - 1;
        }
      }

      const newChunk = {
        id: `chunk-${Date.now()}`,
        chunkType: 'translation',
        startIndex: 0,
        endIndex: Math.max(0, words.length - 1),
        arabicText: currentVerseData?.arabicText || '',
        translationStartIndex: nextStart,
        translationEndIndex: nextEnd,
        customTranslation: translationWords.slice(nextStart, nextEnd + 1).map((w) => w.text).join(' '),
      };

      const newChunks = [...chunks, newChunk];
      setChunks(newChunks);
      setActiveChunkIndex(newChunks.length - 1);
      return;
    }

    if (words.length === 0) return;
    const lastChunk = chunks[chunks.length - 1];
    let nextStart = 0;
    let nextEnd = words.length - 1;

    if (lastChunk) {
      if (lastChunk.endIndex < words.length - 1) {
        nextStart = lastChunk.endIndex + 1;
        nextEnd = words.length - 1;
      } else {
        nextStart = Math.floor(words.length / 2);
        nextEnd = words.length - 1;
      }
    }

    const newChunk = {
      id: `chunk-${Date.now()}`,
      chunkType: 'arabic',
      startIndex: nextStart,
      endIndex: nextEnd,
      arabicText: words.slice(nextStart, nextEnd + 1).map((w) => w.text).join(' '),
      customTranslation: '',
    };

    const newChunks = [...chunks, newChunk];
    setChunks(newChunks);
    setActiveChunkIndex(newChunks.length - 1);
  };

  // Duplicate chunk
  const handleDuplicateChunk = (chunk, index) => {
    const duplicated = {
      ...chunk,
      id: `chunk-${Date.now()}`,
    };
    const newChunks = [...chunks];
    newChunks.splice(index + 1, 0, duplicated);
    setChunks(newChunks);
    setActiveChunkIndex(index + 1);
  };

  // Delete chunk
  const handleDeleteChunk = (chunkId, index) => {
    if (chunks.length <= 1) return;
    const newChunks = chunks.filter((c) => c.id !== chunkId);
    setChunks(newChunks);
    if (activeChunkIndex >= newChunks.length) {
      setActiveChunkIndex(newChunks.length - 1);
    } else if (activeChunkIndex === index) {
      setActiveChunkIndex(Math.max(0, index - 1));
    }
  };

  // Update translation for chunk
  const handleUpdateTranslation = (chunkId, text) => {
    setChunks((prev) =>
      prev.map((c) => (c.id === chunkId ? { ...c, customTranslation: text } : c))
    );
  };

  // Update custom latin for chunk
  const handleUpdateLatin = (chunkId, text) => {
    setChunks((prev) =>
      prev.map((c) => (c.id === chunkId ? { ...c, customLatin: text } : c))
    );
  };

  // Auto-split all chunk translations using AI (Gemini)
  const handleAiSplitAll = async () => {
    if (!currentVerseData?.indonesianText) {
      setAiFeedback({
        type: 'error',
        message: 'Teks terjemahan Indonesia untuk ayat ini tidak ditemukan.',
      });
      return;
    }

    if (chunks.length === 0) return;

    setIsAiSplitting(true);
    setAiFeedback(null);

    try {
      const results = await splitVerseChunksWithAI({
        fullArabic: currentVerseData.arabicText,
        fullIndonesian: currentVerseData.indonesianText,
        chunks,
      });

      if (Array.isArray(results) && results.length > 0) {
        setChunks((prev) =>
          prev.map((c, i) => {
            const aiTranslation = results[i];
            return aiTranslation ? { ...c, customTranslation: aiTranslation.trim() } : c;
          })
        );

        setAiFeedback({
          type: 'success',
          message: `Berhasil memisahkan terjemahan untuk ${results.length} potongan ayat!`,
        });

        confetti({
          particleCount: 25,
          spread: 45,
          origin: { y: 0.6 },
        });
      } else {
        throw new Error('Hasil terjemahan kosong dari model AI.');
      }
    } catch (err) {
      console.error('AI Split Error:', err);
      setAiFeedback({
        type: 'error',
        message: err.message || 'Gagal memproses terjemahan AI.',
      });
    } finally {
      setIsAiSplitting(false);
    }
  };

  // Translate a single chunk using AI
  const handleAiTranslateSingle = async (chunk, idx) => {
    if (!currentVerseData?.indonesianText || !chunk) return;

    setSingleAiLoadingId(chunk.id);
    setAiFeedback(null);

    try {
      const translated = await translateSingleChunkWithAI({
        fullArabic: currentVerseData.arabicText,
        fullIndonesian: currentVerseData.indonesianText,
        chunkArabic: chunk.arabicText,
        chunkIndex: idx,
        totalChunks: chunks.length,
      });

      if (translated) {
        handleUpdateTranslation(chunk.id, translated);
      }
    } catch (err) {
      console.error('Single AI Translate Error:', err);
      setAiFeedback({
        type: 'error',
        message: `Gagal menerjemahkan potongan #${idx + 1}: ${err.message}`,
      });
    } finally {
      setSingleAiLoadingId(null);
    }
  };

  // Download single chunk with dedicated offscreen renderer
  const handleDownloadSingleChunk = async (chunkToDownload, index, format = 'png') => {
    if (!chunkToDownload) return;
    setDownloadingSingle(true);

    try {
      setExportingChunk({
        ...chunkToDownload,
        partIndex: index + 1,
      });

      // Wait a tick for offscreen DOM element to render
      await new Promise((r) => setTimeout(r, 80));

      if (!chunkExportRef.current) {
        throw new Error('Export node not ready');
      }

      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }

      const node = chunkExportRef.current;
      const options = {
        pixelRatio: 3,
        cacheBust: true,
        backgroundColor:
          format === 'jpeg'
            ? isTransparent
              ? '#ffffff'
              : bgColor
            : isTransparent
            ? null
            : bgColor,
      };

      const dataUrl =
        format === 'png'
          ? await toPng(node, options)
          : await toJpeg(node, { ...options, quality: 0.95 });

      const surahClean = (surahInfo?.englishName || 'Surah')
        .replace(/[^a-zA-Z0-9]/g, '_')
        .toLowerCase();
      const filename = `Quran_${surahClean}_Verse_${selectedAyah}_part_${index + 1}.${
        format === 'jpeg' ? 'jpg' : 'png'
      }`;
      triggerFileDownload(dataUrl, filename);

      try {
        confetti({ particleCount: 50, spread: 60, origin: { y: 0.8 } });
      } catch (e) {
        // ignore
      }
    } catch (err) {
      console.error('Download chunk error:', err);
    } finally {
      setDownloadingSingle(false);
      setExportingChunk(null);
    }
  };

  const handleDownloadActiveChunk = (format = 'png') => {
    handleDownloadSingleChunk(currentTargetChunk, activeChunkIndex, format);
  };

  // Download all chunks as ZIP
  const handleDownloadAllChunksZip = async () => {
    if (chunks.length === 0) return;
    setDownloadingZip(true);
    setZipProgress({ text: 'Memulai ekspor potongan...', percent: 0 });

    const zip = new JSZip();
    const total = chunks.length;
    const surahClean = (surahInfo?.englishName || 'Surah')
      .replace(/[^a-zA-Z0-9]/g, '_')
      .toLowerCase();

    try {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }

      const options = {
        pixelRatio: 3,
        cacheBust: true,
        backgroundColor: isTransparent ? null : bgColor,
      };

      for (let i = 0; i < total; i++) {
        setZipProgress({
          text: `Memproses Gambar Potongan ${i + 1} dari ${total}...`,
          percent: Math.round(((i + 1) / (total + 1)) * 100),
        });

        setExportingChunk({
          ...chunks[i],
          partIndex: i + 1,
        });

        await new Promise((r) => setTimeout(r, 80));

        if (!chunkExportRef.current) continue;
        const dataUrl = await toPng(chunkExportRef.current, options);
        const base64Data = dataUrl.replace(/^data:image\/png;base64,/, '');

        const paddedIndex = String(i + 1).padStart(2, '0');
        const filename = `Verse_${selectedAyah}_Part_${paddedIndex}_QS_${surahClean}.png`;
        zip.file(filename, base64Data, { base64: true });
      }

      setZipProgress({ text: 'Mengemas ke file ZIP...', percent: 95 });

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const filename = `Quran_${surahClean}_Verse_${selectedAyah}_Parts_1_to_${total}.zip`;
      triggerFileDownload(zipBlob, filename);

      setZipProgress({ text: 'Selesai!', percent: 100 });
      try {
        confetti({ particleCount: 70, spread: 80, origin: { y: 0.8 } });
      } catch (e) {
        // ignore
      }
    } catch (err) {
      console.error('ZIP chunks export error:', err);
    } finally {
      setDownloadingZip(false);
      setZipProgress({ text: '', percent: 0 });
      setExportingChunk(null);
    }
  };

  return (
    <div className="w-full bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs transition-all space-y-4">
      {/* Header with Switch Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div
            className={`p-2 rounded-xl transition-colors ${
              isChunkMode ? 'bg-emerald-100/70 text-emerald-800' : 'bg-slate-100 text-slate-600'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-800">
                {isTranslationOnly ? 'Pecah Terjemahan' : 'Pecah Ayat / Potongan Nafas'}
              </h3>
              <span className="text-[10px] font-semibold tracking-wider uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                {isTranslationOnly ? 'Mode Terjemahan' : 'Imam Recitation'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {isTranslationOnly
                ? 'Potong teks terjemahan menjadi beberapa bagian dengan memilih kata awal sampai akhir'
                : 'Potong ayat jadi beberapa tarikan nafas & tentukan kata awal sampai akhir secara custom'}
            </p>
          </div>
        </div>

        {/* Toggle Switch */}
        <div className="flex items-center gap-2 self-start sm:self-center">
          <span className="text-xs font-medium text-slate-600">
            {isChunkMode ? 'Aktif' : 'Nonaktif'}
          </span>
          <button
            type="button"
            onClick={() => setIsChunkMode(!isChunkMode)}
            role="switch"
            aria-checked={isChunkMode}
            className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
              isChunkMode ? 'bg-emerald-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                isChunkMode ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* When Inactive, show brief benefit invitation */}
      {!isChunkMode && (
        <div className="py-2.5 px-3 rounded-xl bg-slate-50 border border-slate-200/60 flex items-start gap-3 text-xs text-slate-600">
          <Info className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            {isTranslationOnly ? (
              <>
                <span className="font-semibold text-slate-700">Tips Mode Terjemahan:</span>{' '}
                Aktifkan fitur ini jika terjemahan terlalu panjang untuk satu slide. Anda bisa memecah
                teks terjemahan dari kata mana saja sampai kata mana saja, lalu ekspor semuanya ke file .ZIP!
              </>
            ) : (
              <>
                <span className="font-semibold text-slate-700">Tips Murottal / Video Quran:</span>{' '}
                Aktifkan fitur ini jika imam tidak membaca 1 ayat dalam 1 tarikan nafas. Anda bisa membagi ayat
                ke dalam potongan nafas terpisah dari kata berapa saja sampai kata berapa saja, lalu ekspor semuanya
                ke file .ZIP!
              </>
            )}
          </div>
        </div>
      )}

      {/* Active Mode Studio */}
      {isChunkMode && (
        <div className="space-y-5">
          {/* 1. Interactive Word Selector Section */}
          <div className="bg-slate-50/90 border border-slate-200/90 rounded-xl p-3.5 sm:p-4 space-y-3.5">
            {/* Header: which chunk is being edited + Word Pick Target Buttons */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                <span className="text-xs font-bold text-slate-800">
                  Pilih Kata untuk{' '}
                  <span className="text-emerald-700 font-extrabold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                    {isTranslationOnly ? 'Bagian' : 'Nafas'} #{activeChunkIndex + 1}
                  </span>
                </span>
                <span className="text-[11px] text-slate-500 bg-white px-2 py-0.5 rounded border border-slate-200">
                  Total {activeWords.length} Kata
                </span>
              </div>

              {/* Mode Tabs for Clicking: Start vs End Word */}
              <div className="flex items-center gap-1.5 self-start sm:self-auto bg-white p-1 rounded-lg border border-slate-200 text-xs shadow-2xs">
                <button
                  type="button"
                  onClick={() => setSelectionTarget('start')}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-emerald-600 focus-visible:outline-offset-2 ${
                    selectionTarget === 'start'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>1. Pilih Kata Awal</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectionTarget('end')}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-all cursor-pointer flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-emerald-600 focus-visible:outline-offset-2 ${
                    selectionTarget === 'end'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>2. Pilih Kata Akhir</span>
                </button>
              </div>
            </div>

            {/* Word Cloud (LTR for Translation-Only, RTL for Arabic) */}
            {activeWords.length === 0 ? (
              <div className="p-4 bg-white rounded-xl border border-slate-200/90 text-xs text-slate-500 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                <span>
                  {isTranslationOnly
                    ? 'Teks terjemahan tidak tersedia untuk ayat ini.'
                    : 'Teks Arab tidak tersedia untuk ayat ini.'}
                </span>
              </div>
            ) : (
              <div
                dir={isTranslationOnly ? 'ltr' : 'rtl'}
                className="flex flex-wrap gap-2 p-3.5 bg-white rounded-xl border border-slate-200/90 max-h-60 overflow-y-auto selection:bg-none"
              >
                {activeWords.map((word) => {
                  const isStart = word.index === rangeSelection.start;
                  const isEnd = word.index === rangeSelection.end;
                  const isSelected =
                    word.index >= rangeSelection.start && word.index <= rangeSelection.end;

                  return (
                    <button
                      key={`word-chip-${word.index}`}
                      type="button"
                      onClick={() => handleWordChipClick(word.index)}
                      className={`group relative inline-flex items-center gap-2 px-3 py-1.5 rounded-xl font-arabic transition-all cursor-pointer border select-none focus-visible:outline-2 focus-visible:outline-emerald-600 focus-visible:outline-offset-2 ${
                        isTranslationOnly ? 'text-sm' : 'text-base sm:text-lg'
                      } ${
                        isSelected
                          ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs scale-[1.02] ring-1 ring-emerald-500'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200/80 hover:border-slate-300'
                      }`}
                    >
                      {/* Word text */}
                      <span
                        className={
                          isTranslationOnly
                            ? 'font-sans text-sm font-medium leading-snug'
                            : 'font-scheherazade text-base sm:text-xl leading-none'
                        }
                      >
                        {word.text}
                      </span>

                      {/* Order & boundary badge */}
                      <div className="flex items-center gap-1">
                        <span
                          className={`text-[10px] font-sans px-1.5 py-0.5 rounded-md font-bold transition-colors ${
                            isSelected
                              ? 'bg-emerald-800 text-emerald-100'
                              : 'bg-slate-200/90 text-slate-600 group-hover:bg-slate-300'
                          }`}
                        >
                          {word.index + 1}
                        </span>

                        {/* Start / End badge tags */}
                        {isStart && isEnd ? (
                          <span className="text-[9px] font-sans bg-amber-400 text-amber-950 font-extrabold px-1.5 py-0.2 rounded">
                            1 Kata
                          </span>
                        ) : isStart ? (
                          <span className="text-[9px] font-sans bg-amber-400 text-amber-950 font-extrabold px-1.5 py-0.2 rounded">
                            Awal
                          </span>
                        ) : isEnd ? (
                          <span className="text-[9px] font-sans bg-blue-300 text-blue-950 font-extrabold px-1.5 py-0.2 rounded">
                            Akhir
                          </span>
                        ) : null}
                      </div>

                      {/* Waqaf alert indicator */}
                      {!isTranslationOnly && word.hasWaqaf && (
                        <span
                          title="Tanda waqaf (titik berhenti)"
                          className="w-2 h-2 rounded-full bg-amber-400 absolute -top-1 -right-1 ring-2 ring-white"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Summary info bar */}
            <div className="flex items-center justify-between text-xs pt-1">
              <div className="flex items-center gap-2">
                <span className="text-slate-500 font-medium">Rentang Aktif:</span>
                <span className="font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-md border border-emerald-200">
                  Kata #{rangeSelection.start + 1} s/d #{rangeSelection.end + 1} (
                  {rangeSelection.end - rangeSelection.start + 1} kata)
                </span>
              </div>

              <span className="text-[11px] text-slate-400">
                Klik berikutnya akan mengubah:{' '}
                <strong className="text-emerald-700">
                  {selectionTarget === 'start' ? 'Kata Awal' : 'Kata Akhir'}
                </strong>
              </span>
            </div>
          </div>

          {/* 2. Daftar Potongan Nafas (Chunk Cards List) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  {isTranslationOnly ? 'Daftar Potongan Terjemahan' : 'Daftar Potongan Nafas'} ({chunks.length})
                </h4>
              </div>

              <div className="flex items-center gap-2">
                {/* AI Split All Button (only when Arabic text is active) */}
                {!isTranslationOnly && (
                  <button
                    type="button"
                    onClick={handleAiSplitAll}
                    disabled={isAiSplitting || chunks.length === 0}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer disabled:opacity-60"
                    title="Pecah otomatis terjemahan resmi Kemenag menggunakan AI sesuai potongan ayat"
                  >
                    {isAiSplitting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        <span>Memproses AI...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                        <span>Pisahkan Terjemahan (AI)</span>
                      </>
                    )}
                  </button>
                )}

                {/* Add Chunk */}
                <button
                  type="button"
                  onClick={handleAddChunk}
                  disabled={activeWords.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold border border-emerald-200 transition-all cursor-pointer shadow-2xs disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tambah Potongan</span>
                </button>
              </div>
            </div>

            {/* AI Feedback message */}
            {aiFeedback && (
              <div
                className={`p-2.5 rounded-lg text-xs flex items-center justify-between gap-2 border ${
                  aiFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  {aiFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  )}
                  <span>{aiFeedback.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setAiFeedback(null)}
                  className="text-slate-400 hover:text-slate-600 font-bold ml-2 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            )}

            {/* List of Chunks */}
            <div className="space-y-2.5">
              {chunks.map((chunk, idx) => {
                const isActive = idx === activeChunkIndex;
                const isCurrentPreview = isActive && previewTarget === 'chunk';

                return (
                  <div
                    key={chunk.id}
                    onClick={() => {
                      setActiveChunkIndex(idx);
                      if (setPreviewTarget) setPreviewTarget('chunk');
                    }}
                    className={`rounded-xl border p-3.5 transition-all cursor-pointer ${
                      isCurrentPreview
                        ? 'bg-emerald-50/50 border-emerald-400 shadow-xs ring-1 ring-emerald-300/50'
                        : 'bg-white hover:bg-slate-50 hover:border-slate-300 border-slate-200'
                    }`}
                  >
                    {/* Chunk Top Bar */}
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                            isCurrentPreview
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {isTranslationOnly ? 'Bagian' : 'Nafas'} #{idx + 1}
                        </span>

                        {isTranslationOnly && typeof chunk.translationStartIndex === 'number' && typeof chunk.translationEndIndex === 'number' ? (
                          <span className="text-[11px] font-medium text-slate-500">
                            Kata {chunk.translationStartIndex + 1} - {chunk.translationEndIndex + 1} (
                            {chunk.translationEndIndex - chunk.translationStartIndex + 1} kata)
                          </span>
                        ) : !isTranslationOnly ? (
                          <span className="text-[11px] font-medium text-slate-500">
                            Kata {chunk.startIndex + 1} - {chunk.endIndex + 1} (
                            {chunk.endIndex - chunk.startIndex + 1} kata)
                          </span>
                        ) : null}
                      </div>

                      {/* Action buttons */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveChunkIndex(idx);
                            if (setPreviewTarget) setPreviewTarget('chunk');
                          }}
                          className={`text-xs font-semibold px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                            isCurrentPreview
                              ? 'bg-emerald-700 text-white shadow-xs'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                          }`}
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{isCurrentPreview ? 'Preview Aktif' : 'Tampilkan di Preview'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownloadSingleChunk(chunk, idx);
                          }}
                          aria-label={`Download gambar potongan #${idx + 1}`}
                          title="Download gambar potongan ini"
                          disabled={downloadingSingle || downloadingZip}
                          className="p-1.5 rounded-md text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDuplicateChunk(chunk, idx);
                          }}
                          aria-label={`Duplikat potongan #${idx + 1}`}
                          title="Duplikat potongan"
                          className="p-1.5 rounded-md text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>

                        {chunks.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteChunk(chunk.id, idx);
                            }}
                            aria-label={`Hapus potongan #${idx + 1}`}
                            title="Hapus potongan ini"
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Arabic snippet with Ayah Marker ornament ONLY IF at end of ayat (hidden in translation-only mode) */}
                    {!isTranslationOnly && (
                      <div
                        dir="rtl"
                        className="font-scheherazade text-lg sm:text-xl text-slate-800 leading-relaxed py-2 px-3 bg-slate-50/70 rounded-lg border border-slate-100 text-right select-none flex items-center justify-between gap-3"
                      >
                        <span className="flex-1">{chunk.arabicText || '...'}</span>
                        {showAyahNumber && selectedAyah && chunk.endIndex === words.length - 1 && (
                          <AyahMarker
                            number={selectedAyah}
                            size={28}
                            color="#0f172a"
                          />
                        )}
                      </div>
                    )}

                    {/* Latin Input per chunk */}
                    {showTransliteration && (
                      <div className="mt-2.5 pt-2 border-t border-slate-100">
                        <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                          <label className="font-medium flex items-center gap-1">
                            <FileText className="w-3 h-3 text-slate-400" />
                            Teks Latin Potongan
                          </label>
                          {chunk.customLatin && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUpdateLatin(chunk.id, '');
                              }}
                              className="text-rose-600 hover:underline cursor-pointer"
                            >
                              Kosongkan
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          value={chunk.customLatin || ''}
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveChunkIndex(idx);
                            if (setPreviewTarget) setPreviewTarget('chunk');
                          }}
                          onChange={(e) => handleUpdateLatin(chunk.id, e.target.value)}
                          placeholder="Ketik teks latin untuk potongan ini..."
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 placeholder-slate-400 focus:outline-hidden focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all font-inter cursor-text"
                        />
                      </div>
                    )}

                    {/* Translation Input per chunk */}
                    {showTranslation && (
                      <div className={isTranslationOnly ? 'mt-1 pt-2 border-t border-slate-100' : 'mt-2.5 pt-2 border-t border-slate-100'}>
                        <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                          <label htmlFor={`chunk-translation-${chunk.id}`} className="font-medium flex items-center gap-1">
                            <FileText className="w-3 h-3 text-slate-400" aria-hidden="true" />
                            Terjemahan Potongan
                          </label>
                          <div className="flex items-center gap-2">
                            {!isTranslationOnly && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleAiTranslateSingle(chunk, idx);
                                }}
                                disabled={singleAiLoadingId === chunk.id || isAiSplitting}
                                title="Terjemahkan potongan ini menggunakan AI Gemini"
                                className="inline-flex items-center gap-1 text-[11px] text-emerald-700 hover:text-emerald-800 font-semibold hover:underline cursor-pointer disabled:opacity-50"
                              >
                                {singleAiLoadingId === chunk.id ? (
                                  <>
                                    <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                                    <span>Menerjemahkan...</span>
                                  </>
                                ) : (
                                  <>
                                    <Sparkles className="w-3 h-3 text-amber-500" aria-hidden="true" />
                                    <span>AI Terjemahkan</span>
                                  </>
                                )}
                              </button>
                            )}
                            {chunk.customTranslation && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleUpdateTranslation(chunk.id, '');
                                }}
                                className="text-rose-600 hover:underline cursor-pointer"
                              >
                                Kosongkan
                              </button>
                            )}
                          </div>
                        </div>
                        {isTranslationOnly ? (
                          <textarea
                            id={`chunk-translation-${chunk.id}`}
                            rows={2}
                            value={chunk.customTranslation || ''}
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveChunkIndex(idx);
                              if (setPreviewTarget) setPreviewTarget('chunk');
                            }}
                            onChange={(e) => handleUpdateTranslation(chunk.id, e.target.value)}
                            placeholder="Ketik terjemahan untuk potongan ini..."
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 placeholder-slate-400 focus:outline-hidden focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all font-inter cursor-text resize-y leading-relaxed"
                          />
                        ) : (
                          <input
                            id={`chunk-translation-${chunk.id}`}
                            type="text"
                            value={chunk.customTranslation || ''}
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveChunkIndex(idx);
                              if (setPreviewTarget) setPreviewTarget('chunk');
                            }}
                            onChange={(e) => handleUpdateTranslation(chunk.id, e.target.value)}
                            placeholder="Ketik terjemahan untuk potongan ini..."
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 placeholder-slate-400 focus:outline-hidden focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all font-inter cursor-text"
                          />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3. Export & Download Controls for Chunks */}
          <div className="bg-slate-50 border border-slate-200/90 rounded-xl p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5 text-emerald-700" />
                Ekspor Gambar Potongan
              </span>
              <span className="text-[11px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 font-semibold">
                Ultra HD (3x)
              </span>
            </div>

            {/* Progress indicator during ZIP download */}
            {downloadingZip && (
              <div className="bg-white border border-emerald-200 rounded-lg p-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-700 font-medium">
                  <span>{zipProgress.text}</span>
                  <span>{zipProgress.percent}%</span>
                </div>
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-all duration-200"
                    style={{ width: `${zipProgress.percent}%` }}
                  />
                </div>
              </div>
            )}

            {/* Buttons Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleDownloadActiveChunk('png')}
                disabled={downloadingSingle || downloadingZip}
                className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-xs font-semibold shadow-2xs hover:shadow-xs transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                <span>Download {isTranslationOnly ? 'Bagian' : 'Nafas'} #{activeChunkIndex + 1} (PNG)</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadAllChunksZip}
                disabled={downloadingZip || downloadingSingle || chunks.length === 0}
                className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Download Semua Potongan (.ZIP)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offscreen Dedicated Node for Chunk Rendering & Export */}
      <div
        style={{
          position: 'fixed',
          left: '-9999px',
          top: 0,
          width: '1000px',
          pointerEvents: 'none',
          zIndex: -999,
          opacity: 1,
        }}
      >
        {exportingChunk && (
          <div
            ref={chunkExportRef}
            style={{
              ...getAspectRatioStyle(aspectRatio),
              backgroundColor: isTransparent ? 'transparent' : bgColor,
              color: textColor,
            }}
            className={`relative w-full flex flex-col items-center justify-between ${
              aspectRatio === 'auto' ? 'py-8 px-8 sm:px-10' : 'p-10 sm:p-12'
            } rounded-xl select-none`}
          >
            {/* Top Header / Bismillah */}
            {showBismillah && (
              <div className="w-full flex flex-col items-center text-center pt-1 mb-2">
                <div
                  className="font-amiri text-xl opacity-90 select-none inline-block"
                  style={{
                    ...(textColor?.toLowerCase() === '#fdf6e6'
                      ? {
                          backgroundImage: 'linear-gradient(180deg, #FFFFFF 0%, #FFF8EB 26%, #FBDCA0 62%, #EDB14A 100%)',
                          WebkitBackgroundImage: 'linear-gradient(180deg, #FFFFFF 0%, #FFF8EB 26%, #FBDCA0 62%, #EDB14A 100%)',
                          WebkitBackgroundClip: 'text',
                          backgroundClip: 'text',
                          WebkitTextFillColor: 'transparent',
                          color: '#FFF8EB',
                          filter: 'drop-shadow(0 0 2.5px rgba(255, 240, 195, 0.35)) drop-shadow(0 0 6px rgba(230, 165, 55, 0.12))',
                        }
                      : {
                          color: textColor,
                        }),
                  }}
                  dir="rtl"
                >
                  بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
                </div>
              </div>
            )}

            {/* Center Content */}
            {(() => {
              const hasChunkLatin =
                showTransliteration && Boolean((exportingChunk.customLatin || '').trim());
              const hasChunkTranslation =
                showTranslation && Boolean((exportingChunk.customTranslation || '').trim());

              const chunkLatinBlock = hasChunkLatin && (
                <div
                  className="w-full max-w-4xl text-center select-none px-4"
                  style={{
                    marginTop: showArabic ? '8px' : '0px',
                    marginBottom: '0px',
                  }}
                >
                  <p
                    style={{
                      fontFamily: "'Outfit', sans-serif",
                      fontSize: `${latinFontSize}px`,
                      color: translationTextColor || textColor,
                      opacity: 0.85,
                      letterSpacing: '0.02em',
                      fontStyle: 'italic',
                      lineHeight: 1.4,
                      textAlign: textAlign,
                    }}
                  >
                    {exportingChunk.customLatin}
                  </p>
                </div>
              );

              const chunkTranslationBlock =
                hasChunkTranslation &&
                (() => {
                  const effectiveColor = translationTextColor || textColor;
                  const isGradient =
                    typeof effectiveColor === 'string' && effectiveColor.includes('gradient');
                  const showDivider = showArabic || hasChunkLatin;
                  const arabicBottomSlack =
                    showArabic && !hasChunkLatin
                      ? Math.max(0, (arabicLineHeight - 1.4) * arabicFontSize * 0.45)
                      : 0;
                  const dividerMarginTop = hasChunkLatin
                    ? 14
                    : Math.max(2, Math.round(20 - arabicBottomSlack));
                  const dividerMarginBottom = hasChunkLatin ? 14 : 20;

                  return (
                    <div className="w-full flex flex-col items-center">
                      {showDivider && (
                        <div
                          className="w-16 opacity-30"
                          style={{
                            background: effectiveColor,
                            height: '1.5px',
                            marginTop: `${dividerMarginTop}px`,
                            marginBottom: `${dividerMarginBottom}px`,
                          }}
                        ></div>
                      )}
                      <p
                        style={{
                          fontFamily: getTranslationFontName(),
                          fontSize: `${translationFontSize}px`,
                          textAlign: textAlign,
                          textTransform: translationAllCaps ? 'uppercase' : 'none',
                          letterSpacing: translationAllCaps ? '0.04em' : 'normal',
                          ...(isGradient
                            ? {
                                backgroundImage: effectiveColor,
                                WebkitBackgroundImage: effectiveColor,
                                WebkitBackgroundClip: 'text',
                                backgroundClip: 'text',
                                WebkitTextFillColor: 'transparent',
                                color: '#e4d5ab',
                              }
                            : {
                                color: effectiveColor,
                              }),
                        }}
                        className="max-w-5xl w-full font-normal leading-relaxed opacity-90 select-none px-4"
                      >
                        {showTranslationAyahNumber &&
                          selectedAyah &&
                          (exportingChunk.partIndex === 1 ||
                            (exportingChunk.chunkType === 'translation'
                              ? exportingChunk.translationStartIndex === 0
                              : exportingChunk.startIndex === 0)) &&
                          !/^\s*[\(\[]\s*\d+\s*[\)\]]/.test(exportingChunk.customTranslation) && (
                            <span className="font-semibold mr-2 opacity-95">
                              ( {selectedAyah} )
                            </span>
                          )}
                        {exportingChunk.customTranslation}
                      </p>
                    </div>
                  );
                })();

              const chunkVerticalStyle = verticalOffset
                ? { transform: `translateY(${verticalOffset}px)` }
                : undefined;

              if (!showArabic) {
                return (
                  <div
                    style={chunkVerticalStyle}
                    className="w-full my-auto py-2 flex flex-col items-center justify-center"
                  >
                    {chunkLatinBlock}
                    {chunkTranslationBlock}
                  </div>
                );
              }

              return (
                <div
                  style={chunkVerticalStyle}
                  className="w-full my-auto py-2 grid grid-rows-[1fr_auto_1fr] items-center"
                >
                  {/* Row 1: Top spacing balance */}
                  <div className="w-full min-h-[10px]"></div>

                  {/* Row 2: Arabic Text (Anchored Center) */}
                  <div className="w-full flex items-center justify-center pt-1 pb-0">
                    <p
                      dir="rtl"
                      style={{
                        fontFamily: getFontFamilyName(fontFamily),
                        fontSize: `${arabicFontSize}px`,
                        lineHeight: arabicLineHeight,
                        textAlign: textAlign,
                        filter:
                          textColor?.toLowerCase() === '#fdf6e6'
                            ? 'drop-shadow(0 0 2.5px rgba(255, 240, 195, 0.35)) drop-shadow(0 0 6px rgba(230, 165, 55, 0.12))'
                            : undefined,
                      }}
                      className="w-full tracking-wide select-none"
                    >
                      <span
                        style={
                          textColor?.toLowerCase() === '#fdf6e6'
                            ? {
                                backgroundImage:
                                  'linear-gradient(180deg, #FFFFFF 0%, #FFFDF2 30%, #FCE6B5 75%, #F2BF5E 100%)',
                                WebkitBackgroundImage:
                                  'linear-gradient(180deg, #FFFFFF 0%, #FFFDF2 30%, #FCE6B5 75%, #F2BF5E 100%)',
                                WebkitBackgroundClip: 'text',
                                backgroundClip: 'text',
                                WebkitTextFillColor: 'transparent',
                                color: '#FFFDF2',
                              }
                            : {
                                color: textColor,
                              }
                        }
                      >
                        {exportingChunk.arabicText}
                      </span>
                      {showAyahNumber && selectedAyah && exportingChunk.endIndex === words.length - 1 && (
                        <AyahMarker
                          number={selectedAyah}
                          size={Math.max(28, Math.round(arabicFontSize * 1.15))}
                          color={textColor}
                        />
                      )}
                    </p>
                  </div>

                  {/* Row 3: Transliteration & Translation in Chunk Export (Top-aligned, flows downward) */}
                  <div className="w-full flex flex-col items-center justify-start self-start">
                    {chunkLatinBlock}
                    {chunkTranslationBlock}
                  </div>
                </div>
              );
            })()}

            {/* Bottom Reference Badge */}
            {showReference && (
              <div className="w-full flex items-center justify-center pb-1 pt-3">
                <div
                  className="px-3.5 py-1 rounded-full text-xs font-medium tracking-wide flex items-center gap-2 select-none"
                  style={{
                    color: textColor,
                    border: `1px solid ${textColor}30`,
                    backgroundColor: isTransparent ? 'transparent' : `${textColor}0d`,
                  }}
                >
                  <span>
                    QS. {surahInfo?.englishName || 'Surah'} [{surahInfo?.number || 1}]: {selectedAyah}
                    <span className="opacity-90 font-medium">
                      {' '}• Bagian {exportingChunk.partIndex}/{chunks.length}
                    </span>
                  </span>
                  <span className="opacity-40">•</span>
                  <span className="font-amiri text-sm" dir="rtl">
                    {surahInfo?.name}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );
}
