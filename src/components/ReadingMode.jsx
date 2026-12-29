import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { SURAHS } from '../data/surahs';
import { sanitizeKemenagText } from '../utils/textHelper';
import ReadingChatDrawer from './ReadingChatDrawer';

const PREFS_STORAGE_KEY = 'quran_reading_prefs_v3';
const FONT_SIZES = [16, 18, 20, 22];

const DEFAULT_PREFS = {
  theme: 'warm',
  layout: 'paragraph',
  showAllArabic: false,
  showLatin: true,
  showAllTafsir: false,
  fontFamily: 'sans',
  fontSizeIndex: 0,
  showSurahSidebar: true,
  showChatSidebar: true,
};

function loadReadingPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_PREFS;
    return {
      theme: ['warm', 'light', 'dark'].includes(parsed.theme) ? parsed.theme : DEFAULT_PREFS.theme,
      layout: ['verse', 'paragraph'].includes(parsed.layout) ? parsed.layout : DEFAULT_PREFS.layout,
      showAllArabic: typeof parsed.showAllArabic === 'boolean' ? parsed.showAllArabic : DEFAULT_PREFS.showAllArabic,
      showLatin: typeof parsed.showLatin === 'boolean' ? parsed.showLatin : DEFAULT_PREFS.showLatin,
      showAllTafsir: typeof parsed.showAllTafsir === 'boolean' ? parsed.showAllTafsir : DEFAULT_PREFS.showAllTafsir,
      fontFamily: ['serif', 'sans'].includes(parsed.fontFamily) ? parsed.fontFamily : DEFAULT_PREFS.fontFamily,
      fontSizeIndex:
        Number.isInteger(parsed.fontSizeIndex) && parsed.fontSizeIndex >= 0 && parsed.fontSizeIndex < FONT_SIZES.length
          ? parsed.fontSizeIndex
          : DEFAULT_PREFS.fontSizeIndex,
      showSurahSidebar:
        typeof parsed.showSurahSidebar === 'boolean' ? parsed.showSurahSidebar : DEFAULT_PREFS.showSurahSidebar,
      showChatSidebar:
        typeof parsed.showChatSidebar === 'boolean' ? parsed.showChatSidebar : DEFAULT_PREFS.showChatSidebar,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function groupVersesIntoParagraphs(verses) {
  if (!Array.isArray(verses) || verses.length === 0) return [];

  const hasRukuMetadata = verses.some((v) => typeof v.rukuNumber === 'number');
  if (hasRukuMetadata) {
    const groups = [];
    let current = [];
    let currentRuku = verses[0].rukuNumber ?? null;

    for (let i = 0; i < verses.length; i += 1) {
      const verse = verses[i];
      const verseRuku = verse.rukuNumber ?? currentRuku;
      if (current.length > 0 && verseRuku !== currentRuku) {
        groups.push({
          rukuIndex: groups.length + 1,
          rukuNumber: currentRuku,
          verses: current,
        });
        current = [];
        currentRuku = verseRuku;
      }
      current.push(verse);
    }

    if (current.length > 0) {
      groups.push({
        rukuIndex: groups.length + 1,
        rukuNumber: currentRuku,
        verses: current,
      });
    }

    return groups;
  }

  // Fallback heuristic when Quran.com ruku metadata is unavailable
  const groups = [];
  let current = [];

  for (let i = 0; i < verses.length; i += 1) {
    const verse = verses[i];
    current.push(verse);
    const trimmed = (verse.indonesianText || '').trim();
    const endsSentence = /[.!?]["”’)]?$/.test(trimmed);

    if ((endsSentence && current.length >= 3) || current.length >= 6) {
      groups.push({ rukuIndex: null, rukuNumber: null, verses: current });
      current = [];
    }
  }

  if (current.length > 0) {
    groups.push({ rukuIndex: null, rukuNumber: null, verses: current });
  }

  return groups;
}

function neutralizeIntroText(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/,?\s*termasuk golongan\s+(?:surat-surat|surah-surah|surat|surah)\s+(?:Makkiyyah|Makkiyah|Madaniyyah|Madaniyah)/gi, '')
    .replace(/\b(?:Makkiyyah|Makkiyah|Madaniyyah|Madaniyah)\b/gi, '')
    .replace(/\bAl[- ]?Qur'?an\b/gi, 'kitab ini')
    .replace(/\b(?:Surat-surat|Surah-surah)\b/g, 'Bab-bab')
    .replace(/\b(?:surat-surat|surah-surah)\b/g, 'bab-bab')
    .replace(/\b(?:Surat|Surah)\b/g, 'Bab')
    .replace(/\b(?:surat|surah)\b/g, 'bab')
    .replace(/\bAyat-ayat\b/g, 'Bait-bait')
    .replace(/\bayat-ayat\b/g, 'bait-bait')
    .replace(/\bAyat\b/g, 'Bait')
    .replace(/\bayat\b/g, 'bait')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/,\s*\./g, '.')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function ToggleSwitch({ id, checked, onToggle, label, compact = false }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <label
        htmlFor={id}
        className={`${compact ? 'text-xs' : 'text-sm'} font-medium cursor-pointer`}
        style={{ color: compact ? 'var(--r-muted)' : 'var(--r-text)' }}
      >
        {label}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onToggle}
        className={`relative inline-flex ${compact ? 'h-6 w-10' : 'h-7 w-12'} shrink-0 items-center rounded-full border transition-colors`}
        style={{
          backgroundColor: checked ? 'var(--r-accent)' : 'var(--r-surface)',
          borderColor: checked ? 'var(--r-accent)' : 'var(--r-border)',
        }}
      >
        <span
          className={`inline-block ${compact ? 'h-4 w-4' : 'h-5 w-5'} rounded-full transition-transform`}
          style={{
            backgroundColor: checked ? 'var(--r-accent-fg)' : 'var(--r-muted)',
            transform: checked
              ? compact
                ? 'translateX(19px)'
                : 'translateX(21px)'
              : compact
                ? 'translateX(2px)'
                : 'translateX(3px)',
          }}
        />
      </button>
    </div>
  );
}

function TafsirBody({ text, loading, error, onRetry }) {
  if (loading) {
    return (
      <p className="text-sm font-jakarta" style={{ color: 'var(--r-muted)' }}>
        Memuat catatan...
      </p>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <p className="text-sm font-jakarta" style={{ color: 'var(--r-muted)' }}>
          {error}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="min-h-[36px] px-3 rounded-md border text-xs font-semibold font-jakarta shrink-0"
          style={{
            borderColor: 'var(--r-accent)',
            color: 'var(--r-accent)',
            backgroundColor: 'var(--r-accent-soft)',
          }}
        >
          Coba lagi
        </button>
      </div>
    );
  }

  if (!text) {
    return (
      <p className="text-sm font-jakarta" style={{ color: 'var(--r-muted)' }}>
        Catatan untuk bait ini belum tersedia.
      </p>
    );
  }

  const paragraphs = text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div className="space-y-2.5 text-[15px] leading-relaxed font-jakarta" style={{ color: 'var(--r-text)' }}>
      {paragraphs.map((paragraph, idx) => (
        <p key={idx} className="m-0">
          {paragraph}
        </p>
      ))}
    </div>
  );
}

export default function ReadingMode({
  selectedSurah,
  setSelectedSurah,
  surahVerses = [],
  surahMeta = null,
  loading = false,
  error = null,
  onRetryFetch,
  onSwitchToStudio,
  isStudioUnlocked = false,
  authModal = null,
}) {
  const [prefs, setPrefs] = useState(loadReadingPrefs);
  const [revealedArabic, setRevealedArabic] = useState(() => new Set());
  const [revealedTafsir, setRevealedTafsir] = useState(() => new Set());
  const [activeProseVerse, setActiveProseVerse] = useState({});

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [pendingJump, setPendingJump] = useState(null);
  const [surahDescExpanded, setSurahDescExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [scrollProgress, setScrollProgress] = useState(0);

  // Lazy-loaded tafsir cache & state
  const tafsirCacheRef = useRef({});
  const activeSurahRef = useRef(selectedSurah);
  const [tafsirMap, setTafsirMap] = useState({});
  const [tafsirLoading, setTafsirLoading] = useState(false);
  const [tafsirError, setTafsirError] = useState(null);

  const settingsContainerRef = useRef(null);
  const drawerSearchInputRef = useRef(null);
  const openSurahButtonRef = useRef(null);
  const centerPaneRef = useRef(null);

  const updatePref = useCallback((key, value) => {
    setPrefs((prev) => ({ ...prev, [key]: value }));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage errors
    }
  }, [prefs]);

  const ensureTafsirLoaded = useCallback(async (surahNum, forceReload = false) => {
    if (!forceReload && tafsirCacheRef.current[surahNum]) {
      if (activeSurahRef.current === surahNum) {
        setTafsirMap(tafsirCacheRef.current[surahNum]);
        setTafsirError(null);
        setTafsirLoading(false);
      }
      return;
    }

    if (activeSurahRef.current === surahNum) {
      setTafsirLoading(true);
      setTafsirError(null);
    }

    try {
      const res = await fetch(`https://equran.id/api/v2/tafsir/${surahNum}`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = await res.json();
      if (json.code !== 200 || !Array.isArray(json.data?.tafsir)) {
        throw new Error('Format data tafsir tidak sesuai.');
      }

      const nextMap = {};
      json.data.tafsir.forEach((item) => {
        if (item && typeof item.ayat === 'number') {
          nextMap[item.ayat] = sanitizeKemenagText(item.teks || '');
        }
      });

      tafsirCacheRef.current[surahNum] = nextMap;
      if (activeSurahRef.current === surahNum) {
        setTafsirMap(nextMap);
      }
    } catch (err) {
      console.error('Fetch tafsir error:', err);
      if (activeSurahRef.current === surahNum) {
        setTafsirError('Gagal memuat catatan. Periksa koneksi internet Anda lalu coba lagi.');
      }
    } finally {
      if (activeSurahRef.current === surahNum) {
        setTafsirLoading(false);
      }
    }
  }, []);

  // Reset per-verse disclosures only when surah changes
  useEffect(() => {
    activeSurahRef.current = selectedSurah;
    setRevealedArabic(new Set());
    setRevealedTafsir(new Set());
    setActiveProseVerse({});
    setSurahDescExpanded(false);
    setTafsirError(null);

    if (tafsirCacheRef.current[selectedSurah]) {
      setTafsirMap(tafsirCacheRef.current[selectedSurah]);
      setTafsirLoading(false);
    } else {
      setTafsirMap({});
      setTafsirLoading(false);
    }
  }, [selectedSurah]);

  // Trigger tafsir load when global tafsir switch is ON
  useEffect(() => {
    if (prefs.showAllTafsir) {
      ensureTafsirLoaded(selectedSurah);
    }
  }, [prefs.showAllTafsir, selectedSurah, ensureTafsirLoaded]);

  // Scroll progress tracking (center pane on desktop, window on mobile/tablet)
  useEffect(() => {
    const centerEl = centerPaneRef.current;

    const updateProgress = () => {
      const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 1024;
      if (isDesktop && centerEl) {
        const max = centerEl.scrollHeight - centerEl.clientHeight;
        setScrollProgress(max <= 0 ? 100 : Math.min(100, Math.max(0, (centerEl.scrollTop / max) * 100)));
        return;
      }

      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight <= 0) {
        setScrollProgress(100);
        return;
      }
      const pct = Math.min(100, Math.max(0, (window.scrollY / docHeight) * 100));
      setScrollProgress(pct);
    };

    updateProgress();
    if (centerEl) {
      centerEl.addEventListener('scroll', updateProgress, { passive: true });
    }
    window.addEventListener('scroll', updateProgress, { passive: true });
    window.addEventListener('resize', updateProgress);
    return () => {
      if (centerEl) {
        centerEl.removeEventListener('scroll', updateProgress);
      }
      window.removeEventListener('scroll', updateProgress);
      window.removeEventListener('resize', updateProgress);
    };
  }, [surahVerses, prefs.layout, prefs.fontSizeIndex, prefs.showAllArabic, prefs.showAllTafsir, revealedArabic, revealedTafsir, activeProseVerse]);

  // Close settings popover on outside click
  useEffect(() => {
    if (!settingsOpen) return;
    const handleOutsideClick = (e) => {
      if (settingsContainerRef.current && !settingsContainerRef.current.contains(e.target)) {
        setSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [settingsOpen]);

  // Set neutral browser tab title while in Reading Mode
  useEffect(() => {
    document.title = 'Catatan Bacaan';
    return () => {
      document.title = 'Soul of Quran';
    };
  }, []);

  // Escape closes overlay chat (mobile/tablet), drawer, and settings popover
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (chatOpen && typeof window !== 'undefined' && window.innerWidth < 1024) {
          setChatOpen(false);
        } else if (drawerOpen) {
          setDrawerOpen(false);
          openSurahButtonRef.current?.focus();
        } else if (settingsOpen) {
          setSettingsOpen(false);
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [chatOpen, drawerOpen, settingsOpen]);

  // Focus search input when drawer opens
  useEffect(() => {
    if (drawerOpen) {
      const timer = setTimeout(() => {
        drawerSearchInputRef.current?.focus();
      }, 20);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [drawerOpen]);

  const fallbackSurah = useMemo(
    () => SURAHS.find((s) => s.number === selectedSurah) || SURAHS[0],
    [selectedSurah]
  );

  const displaySurah = useMemo(() => {
    const namaLatin = surahMeta?.namaLatin || fallbackSurah.indonesianName || fallbackSurah.englishName;
    const arti = surahMeta?.arti || fallbackSurah.indonesianTranslation || fallbackSurah.englishNameTranslation;
    const jumlahAyat = surahMeta?.jumlahAyat || fallbackSurah.numberOfAyahs;
    return { namaLatin, arti, jumlahAyat };
  }, [surahMeta, fallbackSurah]);

  const prevSurah = useMemo(
    () => (selectedSurah > 1 ? SURAHS.find((s) => s.number === selectedSurah - 1) : null),
    [selectedSurah]
  );
  const nextSurah = useMemo(
    () => (selectedSurah < 114 ? SURAHS.find((s) => s.number === selectedSurah + 1) : null),
    [selectedSurah]
  );

  const filteredSurahs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return SURAHS;
    return SURAHS.filter(
      (s) =>
        (s.indonesianTranslation || '').toLowerCase().includes(q) ||
        (s.indonesianName || '').toLowerCase().includes(q) ||
        s.englishName.toLowerCase().includes(q) ||
        s.englishNameTranslation.toLowerCase().includes(q) ||
        String(s.number).includes(q)
    );
  }, [searchQuery]);

  const paragraphGroups = useMemo(() => groupVersesIntoParagraphs(surahVerses), [surahVerses]);

  const fontSize = FONT_SIZES[prefs.fontSizeIndex];
  const arabicFontSize = Math.round(fontSize * 1.55);
  const fontClass = prefs.fontFamily === 'serif' ? 'font-lora' : 'font-jakarta';

  const handleSelectSurah = (surahNum) => {
    setSelectedSurah(surahNum);
    setDrawerOpen(false);
    setSearchQuery('');
    centerPaneRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleVerseArabic = (ayahNumber) => {
    setRevealedArabic((prev) => {
      const next = new Set(prev);
      if (next.has(ayahNumber)) next.delete(ayahNumber);
      else next.add(ayahNumber);
      return next;
    });
  };

  const toggleVerseTafsir = (ayahNumber) => {
    const willOpen = !revealedTafsir.has(ayahNumber);
    setRevealedTafsir((prev) => {
      const next = new Set(prev);
      if (willOpen) next.add(ayahNumber);
      else next.delete(ayahNumber);
      return next;
    });
    if (willOpen) {
      ensureTafsirLoaded(selectedSurah);
    }
  };

  const handleToggleGlobalTafsir = () => {
    const nextVal = !prefs.showAllTafsir;
    updatePref('showAllTafsir', nextVal);
    if (nextVal) {
      ensureTafsirLoaded(selectedSurah);
    }
  };

  const handleClickProseVerse = (paragraphIdx, ayahNumber) => {
    setActiveProseVerse((prev) => {
      const existing = prev[paragraphIdx];
      if (existing && existing.verseNumber === ayahNumber) {
        const next = { ...prev };
        delete next[paragraphIdx];
        return next;
      }

      if (!prefs.showAllTafsir) {
        ensureTafsirLoaded(selectedSurah);
        return {
          ...prev,
          [paragraphIdx]: { verseNumber: ayahNumber, showArabic: false, showTafsir: true },
        };
      }

      return {
        ...prev,
        [paragraphIdx]: { verseNumber: ayahNumber, showArabic: true, showTafsir: false },
      };
    });
  };

  const handleToggleProsePanelPart = (paragraphIdx, part) => {
    setActiveProseVerse((prev) => {
      const existing = prev[paragraphIdx];
      if (!existing) return prev;
      const nextValue = !existing[part];
      if (part === 'showTafsir' && nextValue) {
        ensureTafsirLoaded(selectedSurah);
      }
      return {
        ...prev,
        [paragraphIdx]: { ...existing, [part]: nextValue },
      };
    });
  };

  const handleCloseProsePanel = (paragraphIdx) => {
    setActiveProseVerse((prev) => {
      const next = { ...prev };
      delete next[paragraphIdx];
      return next;
    });
  };

  const handleJumpToReference = useCallback(
    (targetSurah, targetAyah) => {
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setChatOpen(false);
      }
      setSettingsOpen(false);
      setDrawerOpen(false);
      setPendingJump({ surah: targetSurah, ayah: targetAyah });
      if (targetSurah !== selectedSurah) {
        setSelectedSurah(targetSurah);
      }
    },
    [selectedSurah, setSelectedSurah]
  );

  // Execute scroll & inline reveal once the target surah verses are ready
  useEffect(() => {
    if (!pendingJump || pendingJump.surah !== selectedSurah || loading || surahVerses.length === 0) {
      return undefined;
    }

    const targetAyah = pendingJump.ayah;
    if (prefs.layout === 'paragraph') {
      const pIdx = paragraphGroups.findIndex((g) =>
        g.verses.some((v) => v.numberInSurah === targetAyah)
      );
      if (pIdx !== -1) {
        if (!prefs.showAllTafsir) {
          ensureTafsirLoaded(selectedSurah);
          setActiveProseVerse((prev) => ({
            ...prev,
            [pIdx]: { verseNumber: targetAyah, showArabic: false, showTafsir: true },
          }));
        } else if (!prefs.showAllArabic) {
          setActiveProseVerse((prev) => ({
            ...prev,
            [pIdx]: { verseNumber: targetAyah, showArabic: true, showTafsir: false },
          }));
        }
      }
    } else if (!prefs.showAllTafsir) {
      ensureTafsirLoaded(selectedSurah);
      setRevealedTafsir((prev) => {
        const next = new Set(prev);
        next.add(targetAyah);
        return next;
      });
    }

    const timer = setTimeout(() => {
      const el = document.getElementById(`reading-ayah-${targetAyah}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      setPendingJump(null);
    }, 80);

    return () => clearTimeout(timer);
  }, [
    pendingJump,
    selectedSurah,
    loading,
    surahVerses,
    prefs.layout,
    prefs.showAllTafsir,
    prefs.showAllArabic,
    paragraphGroups,
    ensureTafsirLoaded,
  ]);

  const neutralizedDescription = useMemo(
    () => neutralizeIntroText(surahMeta?.deskripsi || ''),
    [surahMeta?.deskripsi]
  );

  const descriptionParagraphs = useMemo(() => {
    if (!neutralizedDescription) return [];
    return neutralizedDescription
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
  }, [neutralizedDescription]);

  const isLongDescription = useMemo(
    () => descriptionParagraphs.length > 1 || neutralizedDescription.length > 155,
    [descriptionParagraphs, neutralizedDescription]
  );

  return (
    <div
      className="reading-shell flex flex-col lg:h-screen lg:overflow-hidden overflow-x-clip font-jakarta"
      data-reading-theme={prefs.theme}
    >
      {/* Minimal fixed-height top bar */}
      <header
        className="shrink-0 z-40 h-16 border-b"
        style={{ backgroundColor: 'var(--r-bg)', borderColor: 'var(--r-border)' }}
      >
        <div className="w-full h-full px-3 sm:px-5 flex items-center justify-between gap-2">
          {/* Left cluster: Mode switcher, mobile Surah trigger, desktop surah indicator */}
          <div className="flex items-center gap-2 min-w-0">
            <nav
              aria-label="Pilihan mode aplikasi"
              className="inline-flex items-center p-1 rounded-lg border shrink-0"
              style={{ backgroundColor: 'var(--r-surface)', borderColor: 'var(--r-border)' }}
            >
              <button
                type="button"
                aria-pressed="true"
                className="min-h-[34px] px-2.5 sm:px-3 rounded-md text-xs sm:text-sm font-semibold transition-colors"
                style={{
                  backgroundColor: 'var(--r-surface-elevated)',
                  color: 'var(--r-text)',
                  border: '1px solid var(--r-border)',
                }}
              >
                Reading
              </button>
              <button
                type="button"
                onClick={onSwitchToStudio}
                aria-pressed="false"
                className="min-h-[34px] px-2.5 sm:px-3 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer inline-flex items-center gap-1.5"
                style={{ color: 'var(--r-muted)' }}
              >
                <span>Studio</span>
                {!isStudioUnlocked && (
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                )}
              </button>
            </nav>

            {/* Mobile-only Surah picker button */}
            <button
              ref={openSurahButtonRef}
              type="button"
              onClick={() => {
                setSettingsOpen(false);
                setChatOpen(false);
                setSearchQuery('');
                setDrawerOpen(true);
              }}
              aria-haspopup="dialog"
              aria-expanded={drawerOpen}
              className="lg:hidden shrink-0 min-h-[38px] px-2.5 rounded-lg border inline-flex items-center gap-1 text-xs font-medium transition-colors hover:opacity-85"
              style={{
                borderColor: 'var(--r-border)',
                color: 'var(--r-text)',
                backgroundColor: 'var(--r-surface)',
              }}
            >
              <span className="sm:hidden whitespace-nowrap">
                Bab {selectedSurah}
              </span>
              <span className="hidden sm:inline truncate max-w-[160px]">
                {selectedSurah}. {displaySurah.arti}
              </span>
              <svg
                width="14"
                height="14"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="shrink-0"
                style={{ color: 'var(--r-muted)' }}
              >
                <path d="M6 8l4 4 4-4" />
              </svg>
            </button>

            {/* Desktop active chapter indicator */}
            <span
              className="hidden lg:inline-block text-sm font-semibold pl-2 truncate"
              style={{ color: 'var(--r-text)' }}
            >
              {selectedSurah}. {displaySurah.arti}
            </span>
          </div>

          {/* Right cluster: Quick original text toggle, Quick notes toggle (sm+), mobile Asisten button, Settings popover */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => updatePref('showAllArabic', !prefs.showAllArabic)}
              aria-pressed={prefs.showAllArabic}
              className="hidden sm:inline-flex items-center min-h-[40px] px-3 rounded-lg border text-xs sm:text-sm font-medium transition-colors"
              style={{
                borderColor: prefs.showAllArabic ? 'var(--r-accent)' : 'var(--r-border)',
                backgroundColor: prefs.showAllArabic ? 'var(--r-accent-soft)' : 'transparent',
                color: prefs.showAllArabic ? 'var(--r-accent)' : 'var(--r-text)',
              }}
              title="Tampilkan atau sembunyikan seluruh teks asli"
            >
              <span className="hidden md:inline">
                {prefs.showAllArabic ? 'Tutup Teks Asli' : 'Teks Asli'}
              </span>
              <span className="md:hidden">
                {prefs.showAllArabic ? 'Tutup' : 'Asli'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleToggleGlobalTafsir}
              aria-pressed={prefs.showAllTafsir}
              className="hidden sm:inline-flex items-center min-h-[40px] px-3 rounded-lg border text-xs sm:text-sm font-medium transition-colors"
              style={{
                borderColor: prefs.showAllTafsir ? 'var(--r-accent)' : 'var(--r-border)',
                backgroundColor: prefs.showAllTafsir ? 'var(--r-accent-soft)' : 'transparent',
                color: prefs.showAllTafsir ? 'var(--r-accent)' : 'var(--r-text)',
              }}
              title="Tampilkan atau sembunyikan seluruh catatan"
            >
              {prefs.showAllTafsir ? 'Tutup Catatan' : 'Catatan'}
            </button>

            <button
              type="button"
              onClick={() => {
                setSettingsOpen(false);
                setDrawerOpen(false);
                setChatOpen((prev) => !prev);
              }}
              aria-expanded={chatOpen}
              className="lg:hidden min-h-[40px] px-2.5 rounded-lg border text-xs font-medium transition-colors"
              style={{
                borderColor: chatOpen ? 'var(--r-accent)' : 'var(--r-accent)',
                backgroundColor: 'var(--r-accent-soft)',
                color: 'var(--r-accent)',
              }}
              title="Buka panel asisten"
            >
              Asisten
            </button>

            <div className="relative" ref={settingsContainerRef}>
              <button
                type="button"
                onClick={() => setSettingsOpen((prev) => !prev)}
                aria-expanded={settingsOpen}
                aria-controls="reading-settings-popover"
                aria-label="Pengaturan tampilan baca"
                className="min-h-[40px] min-w-[40px] px-2.5 sm:px-3 rounded-lg border inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-medium transition-colors"
                style={{
                  borderColor: 'var(--r-border)',
                  color: 'var(--r-text)',
                  backgroundColor: 'var(--r-surface)',
                }}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M4 6h12M4 10h12M4 14h12" />
                  <circle cx="7" cy="6" r="1.5" fill="currentColor" />
                  <circle cx="13" cy="10" r="1.5" fill="currentColor" />
                  <circle cx="9" cy="14" r="1.5" fill="currentColor" />
                </svg>
                <span className="hidden lg:inline">Tampilan</span>
              </button>

              {settingsOpen && (
                <div
                  id="reading-settings-popover"
                  role="dialog"
                  aria-label="Pengaturan tampilan baca"
                  className="reading-reveal absolute right-0 mt-2 w-[min(320px,calc(100vw-24px))] rounded-xl border p-4 z-50"
                  style={{
                    backgroundColor: 'var(--r-surface-elevated)',
                    borderColor: 'var(--r-border)',
                    boxShadow: 'var(--r-shadow)',
                    color: 'var(--r-text)',
                  }}
                >
                  <div
                    className="flex items-center justify-between pb-3 mb-3 border-b"
                    style={{ borderColor: 'var(--r-border)' }}
                  >
                    <span className="text-sm font-semibold">Pengaturan Baca</span>
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(false)}
                      aria-label="Tutup pengaturan"
                      className="min-h-[34px] px-2 rounded-md text-xs font-medium hover:opacity-80"
                      style={{ color: 'var(--r-muted)' }}
                    >
                      Tutup
                    </button>
                  </div>

                  <div className="space-y-4">
                    {/* Tema Kertas */}
                    <div>
                      <div className="text-xs font-medium mb-2" style={{ color: 'var(--r-muted)' }}>
                        Tema Kertas
                      </div>
                      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Pilih tema kertas">
                        {[
                          { id: 'warm', label: 'Hangat', bg: '#faf7f0', fg: '#292524', bd: '#d8cfc0' },
                          { id: 'light', label: 'Terang', bg: '#f8fafc', fg: '#1e293b', bd: '#cbd5e1' },
                          { id: 'dark', label: 'Malam', bg: '#141615', fg: '#e2e0d8', bd: '#3d4440' },
                        ].map((item) => {
                          const active = prefs.theme === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => updatePref('theme', item.id)}
                              className="min-h-[42px] px-2 py-2 rounded-lg border text-xs font-medium transition-colors"
                              style={{
                                backgroundColor: item.bg,
                                color: item.fg,
                                borderColor: active ? 'var(--r-accent)' : item.bd,
                                boxShadow: active ? '0 0 0 2px var(--r-accent)' : 'none',
                              }}
                            >
                              {item.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Gaya Teks */}
                    <div>
                      <div className="text-xs font-medium mb-2" style={{ color: 'var(--r-muted)' }}>
                        Gaya Teks
                      </div>
                      <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Pilih gaya teks">
                        {[
                          { id: 'verse', label: 'Per Bait' },
                          { id: 'paragraph', label: 'Paragraf' },
                        ].map((item) => {
                          const active = prefs.layout === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => updatePref('layout', item.id)}
                              className="min-h-[42px] px-3 rounded-lg border text-xs font-medium transition-colors"
                              style={{
                                backgroundColor: active ? 'var(--r-accent-soft)' : 'var(--r-surface)',
                                borderColor: active ? 'var(--r-accent)' : 'var(--r-border)',
                                color: active ? 'var(--r-accent)' : 'var(--r-text)',
                              }}
                            >
                              {item.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Toggle Teks Asli, Transliterasi, Catatan */}
                    <div className="pt-2.5 border-t space-y-2.5" style={{ borderColor: 'var(--r-border)' }}>
                      <ToggleSwitch
                        id="reading-toggle-all-arabic"
                        checked={prefs.showAllArabic}
                        onToggle={() => updatePref('showAllArabic', !prefs.showAllArabic)}
                        label="Tampilkan Semua Teks Asli"
                      />
                      <ToggleSwitch
                        id="reading-toggle-latin"
                        checked={prefs.showLatin}
                        onToggle={() => updatePref('showLatin', !prefs.showLatin)}
                        label="Sertakan Transliterasi"
                        compact
                      />
                      <ToggleSwitch
                        id="reading-toggle-all-tafsir"
                        checked={prefs.showAllTafsir}
                        onToggle={handleToggleGlobalTafsir}
                        label="Tampilkan Semua Catatan"
                      />
                    </div>

                    {/* Toggle Panel Samping (Desktop) */}
                    <div className="hidden lg:block pt-2.5 border-t space-y-2.5" style={{ borderColor: 'var(--r-border)' }}>
                      <div className="text-xs font-medium" style={{ color: 'var(--r-muted)' }}>
                        Panel Samping
                      </div>
                      <ToggleSwitch
                        id="reading-toggle-surah-sidebar"
                        checked={prefs.showSurahSidebar}
                        onToggle={() => updatePref('showSurahSidebar', !prefs.showSurahSidebar)}
                        label="Daftar Bab"
                      />
                      <ToggleSwitch
                        id="reading-toggle-chat-sidebar"
                        checked={prefs.showChatSidebar}
                        onToggle={() => updatePref('showChatSidebar', !prefs.showChatSidebar)}
                        label="Panel Asisten"
                      />
                    </div>

                    {/* Jenis Huruf */}
                    <div className="pt-2.5 border-t" style={{ borderColor: 'var(--r-border)' }}>
                      <div className="text-xs font-medium mb-2" style={{ color: 'var(--r-muted)' }}>
                        Jenis Huruf
                      </div>
                      <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Pilih jenis huruf">
                        <button
                          type="button"
                          aria-pressed={prefs.fontFamily === 'serif'}
                          onClick={() => updatePref('fontFamily', 'serif')}
                          className="min-h-[42px] px-3 rounded-lg border text-xs font-medium font-lora transition-colors"
                          style={{
                            backgroundColor: prefs.fontFamily === 'serif' ? 'var(--r-accent-soft)' : 'var(--r-surface)',
                            borderColor: prefs.fontFamily === 'serif' ? 'var(--r-accent)' : 'var(--r-border)',
                            color: prefs.fontFamily === 'serif' ? 'var(--r-accent)' : 'var(--r-text)',
                          }}
                        >
                          Serif (Lora)
                        </button>
                        <button
                          type="button"
                          aria-pressed={prefs.fontFamily === 'sans'}
                          onClick={() => updatePref('fontFamily', 'sans')}
                          className="min-h-[42px] px-3 rounded-lg border text-xs font-medium font-jakarta transition-colors"
                          style={{
                            backgroundColor: prefs.fontFamily === 'sans' ? 'var(--r-accent-soft)' : 'var(--r-surface)',
                            borderColor: prefs.fontFamily === 'sans' ? 'var(--r-accent)' : 'var(--r-border)',
                            color: prefs.fontFamily === 'sans' ? 'var(--r-accent)' : 'var(--r-text)',
                          }}
                        >
                          Sans (Jakarta)
                        </button>
                      </div>
                    </div>

                    {/* Ukuran Huruf */}
                    <div className="pt-2.5 border-t" style={{ borderColor: 'var(--r-border)' }}>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-medium" style={{ color: 'var(--r-muted)' }}>
                          Ukuran Huruf
                        </span>
                        <span className="text-xs font-semibold tabular-nums">{fontSize}px</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-label="Perkecil ukuran huruf"
                          disabled={prefs.fontSizeIndex === 0}
                          onClick={() => updatePref('fontSizeIndex', Math.max(0, prefs.fontSizeIndex - 1))}
                          className="min-h-[42px] flex-1 rounded-lg border text-sm font-semibold transition-colors"
                          style={{
                            backgroundColor: 'var(--r-surface)',
                            borderColor: 'var(--r-border)',
                            color: 'var(--r-text)',
                          }}
                        >
                          A-
                        </button>
                        <button
                          type="button"
                          aria-label="Perbesar ukuran huruf"
                          disabled={prefs.fontSizeIndex === FONT_SIZES.length - 1}
                          onClick={() =>
                            updatePref('fontSizeIndex', Math.min(FONT_SIZES.length - 1, prefs.fontSizeIndex + 1))
                          }
                          className="min-h-[42px] flex-1 rounded-lg border text-base font-semibold transition-colors"
                          style={{
                            backgroundColor: 'var(--r-surface)',
                            borderColor: 'var(--r-border)',
                            color: 'var(--r-text)',
                          }}
                        >
                          A+
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* 3-pane fixed-shell body: left Surah list + scrollable center + always-open right Tanya panel */}
      <div className="flex-1 min-h-0 w-full flex">
        {/* LEFT PANE: Fixed Surah List (drawer on mobile/tablet) */}
        <div
          className={`${
            drawerOpen ? 'fixed inset-0 z-50 flex' : 'hidden'
          } ${
            prefs.showSurahSidebar
              ? 'lg:static lg:inset-auto lg:z-auto lg:flex lg:w-[270px] xl:w-[300px] 2xl:w-[330px] lg:shrink-0 lg:h-full'
              : 'lg:hidden'
          }`}
        >
          {drawerOpen && (
            <div
              className="fixed inset-0 lg:hidden"
              style={{ backgroundColor: 'rgba(15, 18, 16, 0.48)' }}
              onClick={() => {
                setDrawerOpen(false);
                openSurahButtonRef.current?.focus();
              }}
              aria-hidden="true"
            />
          )}
          <aside
            aria-label="Daftar bab"
            className="relative z-10 w-[85vw] max-w-xs h-full lg:w-full lg:max-w-none border-r flex flex-col"
            style={{
              backgroundColor: 'var(--r-surface-elevated)',
              borderColor: 'var(--r-border)',
              color: 'var(--r-text)',
            }}
          >
            <div className="p-3 border-b shrink-0 space-y-2" style={{ borderColor: 'var(--r-border)' }}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wide m-0" style={{ color: 'var(--r-muted)' }}>
                  Daftar Bab
                </h2>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] tabular-nums" style={{ color: 'var(--r-muted)' }}>
                    114
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      openSurahButtonRef.current?.focus();
                    }}
                    aria-label="Tutup daftar bab"
                    className="lg:hidden min-h-[32px] px-2 rounded-md text-xs font-medium hover:opacity-80"
                    style={{ color: 'var(--r-muted)' }}
                  >
                    Tutup
                  </button>
                </div>
              </div>
              <label htmlFor="reading-surah-search" className="sr-only">
                Cari bab atau nomor
              </label>
              <input
                ref={drawerSearchInputRef}
                id="reading-surah-search"
                type="search"
                autoComplete="off"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari bab atau nomor..."
                className="w-full min-h-[38px] px-3 rounded-lg border text-xs sm:text-sm"
                style={{
                  backgroundColor: 'var(--r-bg)',
                  borderColor: 'var(--r-border)',
                  color: 'var(--r-text)',
                }}
              />
            </div>

            {filteredSurahs.length > 0 ? (
              <ul className="flex-1 overflow-y-auto divide-y m-0 p-0 list-none" style={{ borderColor: 'var(--r-border)' }}>
                {filteredSurahs.map((s) => {
                  const isCurrent = s.number === selectedSurah;
                  const chapterTitle = s.indonesianTranslation || s.englishNameTranslation;
                  const chapterSub = s.indonesianName || s.englishName;
                  return (
                    <li key={s.number} style={{ borderColor: 'var(--r-border)' }}>
                      <button
                        type="button"
                        onClick={() => handleSelectSurah(s.number)}
                        className="w-full min-h-[48px] px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition-colors hover:opacity-90"
                        style={{
                          backgroundColor: isCurrent ? 'var(--r-accent-soft)' : 'transparent',
                          color: 'var(--r-text)',
                        }}
                      >
                        <div className="min-w-0">
                          <div
                            className="text-xs sm:text-[13px] font-semibold truncate"
                            style={{ color: isCurrent ? 'var(--r-accent)' : 'var(--r-text)' }}
                          >
                            {s.number}. {chapterTitle}
                          </div>
                          <div className="text-[11px] truncate" style={{ color: 'var(--r-muted)' }}>
                            {chapterSub} · {s.numberOfAyahs} bait
                          </div>
                        </div>
                        {isCurrent && (
                          <span
                            className="text-[11px] font-medium shrink-0"
                            style={{ color: 'var(--r-accent)' }}
                          >
                            Aktif
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="px-4 py-8 text-center text-xs sm:text-sm" style={{ color: 'var(--r-muted)' }}>
                Tidak ada bab yang cocok dengan pencarian &quot;{searchQuery}&quot;.
              </div>
            )}
          </aside>
        </div>

        {/* CENTER PANE WRAPPER: keeps edge pull-tabs pinned outside scroll area */}
        <div className="relative flex-1 min-w-0 lg:h-full flex flex-col">
          {/* Desktop left edge tag (Daftar Bab) */}
          <button
            type="button"
            onClick={() => updatePref('showSurahSidebar', !prefs.showSurahSidebar)}
            aria-expanded={prefs.showSurahSidebar}
            title={prefs.showSurahSidebar ? 'Tutup Daftar Bab' : 'Buka Daftar Bab'}
            className="hidden lg:inline-flex reading-edge-tab reading-edge-tab-left items-center justify-center text-[11px] font-semibold tracking-wider select-none"
          >
            <span className="reading-edge-tab-flip">
              {prefs.showSurahSidebar ? 'Tutup' : 'Buka Bab'}
            </span>
          </button>

          {/* Desktop right edge tag (Panel Asisten) */}
          <button
            type="button"
            onClick={() => updatePref('showChatSidebar', !prefs.showChatSidebar)}
            aria-expanded={prefs.showChatSidebar}
            title={prefs.showChatSidebar ? 'Tutup Panel Asisten' : 'Buka Panel Asisten'}
            className="hidden lg:inline-flex reading-edge-tab reading-edge-tab-right items-center justify-center text-[11px] font-semibold tracking-wider select-none"
          >
            <span>
              {prefs.showChatSidebar ? 'Tutup' : 'Buka Asisten'}
            </span>
          </button>

          {/* Independently scrollable reading content */}
          <div
            ref={centerPaneRef}
            className="flex-1 min-w-0 lg:h-full lg:overflow-y-auto relative flex flex-col"
          >
          {/* 2px sticky reading progress bar inside center pane */}
          <div
            className="sticky top-0 left-0 right-0 h-[2px] z-20 pointer-events-none shrink-0"
            aria-hidden="true"
          >
            <div
              className="reading-progress-fill h-full transition-[width] duration-150"
              style={{ width: `${scrollProgress.toFixed(1)}%`, backgroundColor: 'var(--r-accent)' }}
            />
          </div>

          {/* Main reading content */}
          <main className="flex-1 w-full px-5 sm:px-8 lg:px-12 pt-8 pb-16">
        <article className="max-w-[68ch] mx-auto">
          {/* Editorial Chapter Header */}
          <header className="text-center pb-8 mb-10 border-b" style={{ borderColor: 'var(--r-border)' }}>
            <p className="text-xs font-semibold tracking-wide mb-2" style={{ color: 'var(--r-accent)' }}>
              Bab {selectedSurah}
            </p>
            <h1
              className={`text-2xl sm:text-4xl font-semibold tracking-tight mb-2 ${fontClass}`}
              style={{ color: 'var(--r-text)' }}
            >
              {displaySurah.arti}
            </h1>
            <p className="text-sm mb-3" style={{ color: 'var(--r-muted)' }}>
              {displaySurah.namaLatin} · {displaySurah.jumlahAyat} bait
            </p>
            {descriptionParagraphs.length > 0 && (
              <div className={`w-full text-left mt-3 ${fontClass}`}>
                {!surahDescExpanded ? (
                  <p
                    className="line-clamp-2 m-0"
                    style={{
                      color: 'var(--r-muted)',
                      fontSize: `${fontSize}px`,
                      lineHeight: 1.75,
                    }}
                  >
                    {descriptionParagraphs.join(' ')}
                  </p>
                ) : (
                  <div
                    className="space-y-2.5 reading-reveal"
                    style={{
                      color: 'var(--r-muted)',
                      fontSize: `${fontSize}px`,
                      lineHeight: 1.75,
                    }}
                  >
                    {descriptionParagraphs.map((paragraph, idx) => (
                      <p key={idx} className="m-0">
                        {paragraph}
                      </p>
                    ))}
                  </div>
                )}
                {isLongDescription && (
                  <button
                    type="button"
                    aria-expanded={surahDescExpanded}
                    onClick={() => setSurahDescExpanded((prev) => !prev)}
                    className="min-h-[32px] px-0 mt-1.5 rounded-md text-sm font-semibold font-jakarta transition-colors hover:opacity-80"
                    style={{ color: 'var(--r-accent)' }}
                  >
                    {surahDescExpanded ? 'Ringkas' : 'Selengkapnya'}
                  </button>
                )}
              </div>
            )}
          </header>

          {/* Loading, error, and empty states (R-27) */}
          {loading ? (
            <div className="py-16 text-center">
              <p className="text-sm font-medium" style={{ color: 'var(--r-muted)' }}>
                Memuat bab {displaySurah.arti}...
              </p>
            </div>
          ) : error ? (
            <div
              className="rounded-xl border p-6 text-center space-y-3"
              style={{ backgroundColor: 'var(--r-surface)', borderColor: 'var(--r-border)' }}
            >
              <p className="text-sm font-medium" style={{ color: 'var(--r-text)' }}>
                {error}
              </p>
              <button
                type="button"
                onClick={onRetryFetch}
                className="min-h-[42px] px-4 rounded-lg border text-sm font-semibold transition-colors"
                style={{
                  borderColor: 'var(--r-accent)',
                  backgroundColor: 'var(--r-accent-soft)',
                  color: 'var(--r-accent)',
                }}
              >
                Muat Ulang
              </button>
            </div>
          ) : surahVerses.length === 0 ? (
            <div
              className="rounded-xl border p-6 text-center space-y-3"
              style={{ backgroundColor: 'var(--r-surface)', borderColor: 'var(--r-border)' }}
            >
              <p className="text-sm" style={{ color: 'var(--r-muted)' }}>
                Belum ada bait yang dapat ditampilkan untuk bab ini.
              </p>
              {onRetryFetch && (
                <button
                  type="button"
                  onClick={onRetryFetch}
                  className="min-h-[42px] px-4 rounded-lg border text-sm font-semibold transition-colors"
                  style={{
                    borderColor: 'var(--r-accent)',
                    backgroundColor: 'var(--r-accent-soft)',
                    color: 'var(--r-accent)',
                  }}
                >
                  Coba Muat Ulang
                </button>
              )}
            </div>
          ) : prefs.layout === 'verse' ? (
            /* PER AYAT LAYOUT */
            <div
              className={`space-y-8 ${fontClass}`}
              style={{ fontSize: `${fontSize}px`, lineHeight: prefs.fontSizeIndex >= 2 ? 1.8 : 1.85 }}
            >
              {surahVerses.map((verse) => {
                const num = verse.numberInSurah;
                const isArabicOpen = prefs.showAllArabic || revealedArabic.has(num);
                const isTafsirOpen = prefs.showAllTafsir || revealedTafsir.has(num);

                return (
                  <section
                    key={num}
                    id={`reading-ayah-${num}`}
                    className="reading-verse-item grid grid-cols-1 sm:grid-cols-[2.75rem_1fr] gap-2 sm:gap-4 items-baseline scroll-mt-24"
                  >
                    <div className="flex items-center sm:block">
                      <span
                        className="text-xs sm:text-sm font-semibold tabular-nums font-jakarta"
                        style={{ color: 'var(--r-accent)' }}
                      >
                        {num}
                      </span>
                    </div>

                    <div className="min-w-0">
                      {isArabicOpen && (
                        <div
                          className="reading-reveal mb-3 pb-3 border-b"
                          style={{ borderColor: 'var(--r-border)' }}
                        >
                          <p
                            className="font-scheherazade text-right m-0"
                            dir="rtl"
                            style={{
                              fontSize: `${arabicFontSize}px`,
                              lineHeight: 2.15,
                              color: 'var(--r-text)',
                            }}
                          >
                            {verse.arabicText}
                          </p>
                          {prefs.showLatin && verse.latinText && (
                            <p
                              className="text-xs sm:text-sm italic mt-1.5 font-jakarta m-0"
                              style={{ color: 'var(--r-muted)' }}
                            >
                              {verse.latinText}
                            </p>
                          )}
                        </div>
                      )}

                      <p className="m-0" style={{ color: 'var(--r-text)' }}>
                        {verse.indonesianText}
                      </p>

                      {(!prefs.showAllArabic || !prefs.showAllTafsir) && (
                        <div className="flex flex-wrap items-center gap-2 mt-2.5">
                          {!prefs.showAllArabic && (
                            <button
                              type="button"
                              onClick={() => toggleVerseArabic(num)}
                              aria-expanded={isArabicOpen}
                              aria-label={
                                isArabicOpen
                                  ? `Sembunyikan teks asli bait ${num}`
                                  : `Lihat teks asli bait ${num}`
                              }
                              className="reading-verse-action min-h-[36px] sm:min-h-[30px] px-2.5 rounded-md border text-xs font-medium font-jakarta"
                              style={{
                                borderColor: isArabicOpen ? 'var(--r-accent)' : 'var(--r-border)',
                                backgroundColor: isArabicOpen ? 'var(--r-accent-soft)' : 'transparent',
                                color: isArabicOpen ? 'var(--r-accent)' : 'var(--r-muted)',
                              }}
                            >
                              {isArabicOpen ? 'Tutup Teks Asli' : 'Teks Asli'}
                            </button>
                          )}

                          {!prefs.showAllTafsir && (
                            <button
                              type="button"
                              onClick={() => toggleVerseTafsir(num)}
                              aria-expanded={isTafsirOpen}
                              aria-label={
                                isTafsirOpen
                                  ? `Sembunyikan catatan bait ${num}`
                                  : `Lihat catatan bait ${num}`
                              }
                              className="reading-verse-action min-h-[36px] sm:min-h-[30px] px-2.5 rounded-md border text-xs font-medium font-jakarta"
                              style={{
                                borderColor: isTafsirOpen ? 'var(--r-accent)' : 'var(--r-border)',
                                backgroundColor: isTafsirOpen ? 'var(--r-accent-soft)' : 'transparent',
                                color: isTafsirOpen ? 'var(--r-accent)' : 'var(--r-muted)',
                              }}
                            >
                              {isTafsirOpen ? 'Tutup Catatan' : 'Lihat Catatan'}
                            </button>
                          )}
                        </div>
                      )}

                      {isTafsirOpen && (
                        <div
                          className="reading-reveal mt-3 p-4 rounded-lg border"
                          style={{
                            backgroundColor: 'var(--r-surface)',
                            borderColor: 'var(--r-border)',
                          }}
                        >
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <span
                              className="text-xs font-semibold font-jakarta"
                              style={{ color: 'var(--r-accent)' }}
                            >
                              Catatan Bait {num}
                            </span>
                            {!prefs.showAllTafsir && (
                              <button
                                type="button"
                                onClick={() => toggleVerseTafsir(num)}
                                className="min-h-[30px] px-2 rounded-md text-xs font-medium font-jakarta hover:opacity-80"
                                style={{ color: 'var(--r-muted)' }}
                              >
                                Tutup
                              </button>
                            )}
                          </div>
                          <TafsirBody
                            text={tafsirMap[num]}
                            loading={tafsirLoading && !tafsirMap[num]}
                            error={tafsirError}
                            onRetry={() => ensureTafsirLoaded(selectedSurah, true)}
                          />
                        </div>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            /* PARAGRAF LAYOUT */
            <div
              className={`space-y-8 ${fontClass}`}
              style={{ fontSize: `${fontSize}px`, lineHeight: prefs.fontSizeIndex >= 2 ? 1.8 : 1.85 }}
            >
              {paragraphGroups.map(({ rukuIndex, verses: group }, pIdx) => {
                const activePanel = activeProseVerse[pIdx] || null;
                const activeVerse = activePanel
                  ? group.find((v) => v.numberInSurah === activePanel.verseNumber)
                  : null;
                const canClickSuperscript = !prefs.showAllArabic || !prefs.showAllTafsir;

                return (
                  <section key={pIdx}>
                    {rukuIndex !== null && paragraphGroups.length > 1 && (
                      <div
                        className="text-xs font-medium font-jakarta mb-2"
                        style={{ color: 'var(--r-muted)' }}
                      >
                        Bagian {rukuIndex} · Bait {group[0].numberInSurah} - {group[group.length - 1].numberInSurah}
                      </div>
                    )}

                    {prefs.showAllArabic && (
                      <div
                        className="reading-reveal mb-4 pb-3 border-b space-y-2"
                        style={{ borderColor: 'var(--r-border)' }}
                      >
                        <p
                          className="font-scheherazade text-right m-0"
                          dir="rtl"
                          style={{
                            fontSize: `${Math.round(fontSize * 1.5)}px`,
                            lineHeight: 2.15,
                            color: 'var(--r-text)',
                          }}
                        >
                          {group.map((v) => `${v.arabicText} (${v.numberInSurah})`).join('  ')}
                        </p>
                        {prefs.showLatin && (
                          <p
                            className="text-xs sm:text-sm italic font-jakarta m-0"
                            style={{ color: 'var(--r-muted)' }}
                          >
                            {group
                              .filter((v) => v.latinText)
                              .map((v) => `${v.numberInSurah}. ${v.latinText}`)
                              .join(' ')}
                          </p>
                        )}
                      </div>
                    )}

                    <p className="m-0 text-left sm:text-justify" style={{ color: 'var(--r-text)' }}>
                      {group.map((verse, idx) => {
                        const num = verse.numberInSurah;
                        const isSelected = activePanel?.verseNumber === num;

                        return (
                          <React.Fragment key={num}>
                            {canClickSuperscript ? (
                              <button
                                id={`reading-ayah-${num}`}
                                type="button"
                                onClick={() => handleClickProseVerse(pIdx, num)}
                                aria-expanded={isSelected}
                                aria-label={`Buka rincian bait ${num}`}
                                className="inline-flex items-center justify-center align-super text-[11px] font-semibold font-jakarta mr-1 px-1.5 min-w-[22px] min-h-[22px] rounded transition-colors scroll-mt-24"
                                style={{
                                  color: isSelected ? 'var(--r-accent-fg)' : 'var(--r-accent)',
                                  backgroundColor: isSelected ? 'var(--r-accent)' : 'var(--r-accent-soft)',
                                }}
                              >
                                {num}
                              </button>
                            ) : (
                              <sup
                                id={`reading-ayah-${num}`}
                                className="text-[11px] font-semibold font-jakarta mr-1 scroll-mt-24"
                                style={{ color: 'var(--r-accent)' }}
                              >
                                {num}
                              </sup>
                            )}
                            <span className={isSelected ? 'reading-prose-active' : undefined}>
                              {verse.indonesianText}
                            </span>
                            {idx < group.length - 1 ? ' ' : ''}
                          </React.Fragment>
                        );
                      })}
                    </p>

                    {/* Inline peek panel for clicked verse in Paragraf mode */}
                    {canClickSuperscript && activeVerse && activePanel && (
                      <div
                        className="reading-reveal mt-4 p-4 rounded-lg border space-y-3"
                        style={{
                          backgroundColor: 'var(--r-surface)',
                          borderColor: 'var(--r-border)',
                        }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className="text-xs font-semibold font-jakarta"
                              style={{ color: 'var(--r-accent)' }}
                            >
                              Bait {activeVerse.numberInSurah}
                            </span>
                            {!prefs.showAllTafsir && (
                              <button
                                type="button"
                                onClick={() => handleToggleProsePanelPart(pIdx, 'showTafsir')}
                                aria-pressed={activePanel.showTafsir}
                                className="min-h-[32px] px-2.5 rounded-md border text-xs font-medium font-jakarta"
                                style={{
                                  borderColor: activePanel.showTafsir ? 'var(--r-accent)' : 'var(--r-border)',
                                  backgroundColor: activePanel.showTafsir
                                    ? 'var(--r-accent-soft)'
                                    : 'var(--r-surface-elevated)',
                                  color: activePanel.showTafsir ? 'var(--r-accent)' : 'var(--r-text)',
                                }}
                              >
                                Catatan
                              </button>
                            )}
                            {!prefs.showAllArabic && (
                              <button
                                type="button"
                                onClick={() => handleToggleProsePanelPart(pIdx, 'showArabic')}
                                aria-pressed={activePanel.showArabic}
                                className="min-h-[32px] px-2.5 rounded-md border text-xs font-medium font-jakarta"
                                style={{
                                  borderColor: activePanel.showArabic ? 'var(--r-accent)' : 'var(--r-border)',
                                  backgroundColor: activePanel.showArabic
                                    ? 'var(--r-accent-soft)'
                                    : 'var(--r-surface-elevated)',
                                  color: activePanel.showArabic ? 'var(--r-accent)' : 'var(--r-text)',
                                }}
                              >
                                Teks Asli
                              </button>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCloseProsePanel(pIdx)}
                            className="min-h-[32px] px-2.5 rounded-md text-xs font-medium font-jakarta hover:opacity-80"
                            style={{ color: 'var(--r-muted)' }}
                          >
                            Tutup
                          </button>
                        </div>

                        {activePanel.showArabic && !prefs.showAllArabic && (
                          <div
                            className={activePanel.showTafsir && !prefs.showAllTafsir ? 'pb-3 border-b' : ''}
                            style={{ borderColor: 'var(--r-border)' }}
                          >
                            <p
                              className="font-scheherazade text-right m-0"
                              dir="rtl"
                              style={{
                                fontSize: `${Math.round(fontSize * 1.5)}px`,
                                lineHeight: 2.15,
                                color: 'var(--r-text)',
                              }}
                            >
                              {activeVerse.arabicText}
                            </p>
                            {prefs.showLatin && activeVerse.latinText && (
                              <p
                                className="text-xs sm:text-sm italic mt-1.5 font-jakarta m-0"
                                style={{ color: 'var(--r-muted)' }}
                              >
                                {activeVerse.latinText}
                              </p>
                            )}
                          </div>
                        )}

                        {activePanel.showTafsir && !prefs.showAllTafsir && (
                          <div>
                            <div
                              className="text-xs font-semibold font-jakarta mb-2"
                              style={{ color: 'var(--r-muted)' }}
                            >
                              Catatan
                            </div>
                            <TafsirBody
                              text={tafsirMap[activeVerse.numberInSurah]}
                              loading={tafsirLoading && !tafsirMap[activeVerse.numberInSurah]}
                              error={tafsirError}
                              onRetry={() => ensureTafsirLoaded(selectedSurah, true)}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Global Tafsir block below each paragraph */}
                    {prefs.showAllTafsir && (
                      <div
                        className="reading-reveal mt-4 p-4 rounded-lg border space-y-4"
                        style={{
                          backgroundColor: 'var(--r-surface)',
                          borderColor: 'var(--r-border)',
                        }}
                      >
                        <div
                          className="text-xs font-semibold font-jakarta"
                          style={{ color: 'var(--r-accent)' }}
                        >
                          Catatan Bait {group[0].numberInSurah}
                          {group.length > 1 ? ` - ${group[group.length - 1].numberInSurah}` : ''}
                        </div>

                        {tafsirLoading && Object.keys(tafsirMap).length === 0 ? (
                          <p className="text-sm font-jakarta m-0" style={{ color: 'var(--r-muted)' }}>
                            Memuat catatan...
                          </p>
                        ) : tafsirError ? (
                          <TafsirBody
                            text=""
                            loading={false}
                            error={tafsirError}
                            onRetry={() => ensureTafsirLoaded(selectedSurah, true)}
                          />
                        ) : (
                          group.map((v) => (
                            <div key={v.numberInSurah} className="space-y-1">
                              <div
                                className="text-xs font-semibold font-jakarta"
                                style={{ color: 'var(--r-muted)' }}
                              >
                                Bait {v.numberInSurah}
                              </div>
                              <TafsirBody
                                text={tafsirMap[v.numberInSurah]}
                                loading={false}
                                error={null}
                                onRetry={() => ensureTafsirLoaded(selectedSurah, true)}
                              />
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}

          {/* Bottom Chapter Navigation */}
          <nav
            aria-label="Navigasi bab"
            className="mt-14 pt-8 border-t flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3"
            style={{ borderColor: 'var(--r-border)' }}
          >
            {prevSurah ? (
              <button
                type="button"
                onClick={() => handleSelectSurah(prevSurah.number)}
                className="min-h-[52px] px-4 py-3 rounded-lg border text-left transition-colors"
                style={{
                  backgroundColor: 'var(--r-surface)',
                  borderColor: 'var(--r-border)',
                  color: 'var(--r-text)',
                }}
              >
                <span className="block text-xs" style={{ color: 'var(--r-muted)' }}>
                  Bab Sebelumnya
                </span>
                <span className="block text-sm font-semibold">
                  {prevSurah.number}. {prevSurah.indonesianTranslation || prevSurah.englishNameTranslation}
                </span>
              </button>
            ) : (
              <div className="hidden sm:block" />
            )}

            {nextSurah && (
              <button
                type="button"
                onClick={() => handleSelectSurah(nextSurah.number)}
                className="min-h-[52px] px-4 py-3 rounded-lg border text-left sm:text-right transition-colors"
                style={{
                  backgroundColor: 'var(--r-surface)',
                  borderColor: 'var(--r-border)',
                  color: 'var(--r-text)',
                }}
              >
                <span className="block text-xs" style={{ color: 'var(--r-muted)' }}>
                  Bab Berikutnya
                </span>
                <span className="block text-sm font-semibold">
                  {nextSurah.number}. {nextSurah.indonesianTranslation || nextSurah.englishNameTranslation}
                </span>
              </button>
            )}
          </nav>
        </article>
      </main>
          </div>
        </div>

        <ReadingChatDrawer
          open={chatOpen}
          onClose={() => setChatOpen(false)}
          currentSurah={{
            number: selectedSurah,
            name: displaySurah.namaLatin,
            translation: displaySurah.arti,
          }}
          onJumpToReference={handleJumpToReference}
          desktopVisible={prefs.showChatSidebar}
        />
      </div>

      {authModal}
    </div>
  );
}
