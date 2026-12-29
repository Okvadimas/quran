import React, { useRef } from 'react';
import Navbar from './Navbar';
import VerseSelector from './VerseSelector';
import StyleControls from './StyleControls';
import VersePreview from './VersePreview';
import ExportToolbar from './ExportToolbar';
import VerseChunker from './VerseChunker';

export default function StudioWorkspace({
  activeDataSource,
  appView,
  onChangeView,
  isStudioUnlocked,
  onLockStudio,
  selectedSurah,
  setSelectedSurah,
  selectedAyah,
  setSelectedAyah,
  mode,
  setMode,
  startAyah,
  setStartAyah,
  endAyah,
  setEndAyah,
  loading,
  error,
  onRandomVerse,
  fontFamily,
  setFontFamily,
  arabicFontSize,
  setArabicFontSize,
  arabicLineHeight,
  setArabicLineHeight,
  isTransparent,
  setIsTransparent,
  bgColor,
  setBgColor,
  textColor,
  setTextColor,
  showArabic,
  setShowArabic,
  showTranslation,
  setShowTranslation,
  showTransliteration,
  setShowTransliteration,
  latinFontSize,
  setLatinFontSize,
  translationLang,
  setTranslationLang,
  translationFontSize,
  setTranslationFontSize,
  translationFontFamily,
  setTranslationFontFamily,
  translationAllCaps,
  setTranslationAllCaps,
  showTranslationAyahNumber,
  setShowTranslationAyahNumber,
  translationTextColor,
  setTranslationTextColor,
  aspectRatio,
  setAspectRatio,
  verticalOffset,
  setVerticalOffset,
  showReference,
  setShowReference,
  showBismillah,
  setShowBismillah,
  showAyahNumber,
  setShowAyahNumber,
  textAlign,
  setTextAlign,
  currentSurahData,
  surahVerses,
  currentVerseData,
  activeAyahNumber,
  customVerseTranslation,
  onUpdateCustomVerseTranslation,
  defaultVerseTranslation,
  customVerseLatin,
  onUpdateCustomVerseLatin,
  defaultVerseLatin,
  currentSlideIndex,
  setCurrentSlideIndex,
  totalRangeSlides,
  rangeAyahsList,
  isChunkMode,
  setIsChunkMode,
  chunks,
  setChunks,
  activeChunkIndex,
  setActiveChunkIndex,
  previewTarget,
  setPreviewTarget,
}) {
  const previewRef = useRef(null);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col selection:bg-emerald-500/20 selection:text-emerald-900">
      <Navbar
        dataSource={activeDataSource}
        appView={appView}
        onChangeView={onChangeView}
        isStudioUnlocked={isStudioUnlocked}
        onLockStudio={onLockStudio}
      />

      {/* Full width container without max-w-7xl constraint */}
      <main className="flex-1 w-full px-4 sm:px-6 lg:px-8 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* SISI KIRI: Configuration & Controls */}
          <div className="lg:col-span-5 flex flex-col gap-5">
            {/* 1. Surah & Verse Selector */}
            <VerseSelector
              selectedSurah={selectedSurah}
              setSelectedSurah={setSelectedSurah}
              selectedAyah={selectedAyah}
              setSelectedAyah={setSelectedAyah}
              mode={mode}
              setMode={setMode}
              startAyah={startAyah}
              setStartAyah={setStartAyah}
              endAyah={endAyah}
              setEndAyah={setEndAyah}
              loading={loading}
              onRandomVerse={onRandomVerse}
            />

            {/* 2. Aspect Ratio & Advanced Design Settings */}
            <StyleControls
              fontFamily={fontFamily}
              setFontFamily={setFontFamily}
              arabicFontSize={arabicFontSize}
              setArabicFontSize={setArabicFontSize}
              arabicLineHeight={arabicLineHeight}
              setArabicLineHeight={setArabicLineHeight}
              isTransparent={isTransparent}
              setIsTransparent={setIsTransparent}
              bgColor={bgColor}
              setBgColor={setBgColor}
              textColor={textColor}
              setTextColor={setTextColor}
              showTranslation={showTranslation}
              setShowTranslation={setShowTranslation}
              translationLang={translationLang}
              setTranslationLang={setTranslationLang}
              translationFontSize={translationFontSize}
              setTranslationFontSize={setTranslationFontSize}
              translationFontFamily={translationFontFamily}
              setTranslationFontFamily={setTranslationFontFamily}
              translationAllCaps={translationAllCaps}
              setTranslationAllCaps={setTranslationAllCaps}
              showTranslationAyahNumber={showTranslationAyahNumber}
              setShowTranslationAyahNumber={setShowTranslationAyahNumber}
              selectedAyah={activeAyahNumber}
              aspectRatio={aspectRatio}
              setAspectRatio={setAspectRatio}
              showReference={showReference}
              setShowReference={setShowReference}
              showBismillah={showBismillah}
              setShowBismillah={setShowBismillah}
              showAyahNumber={showAyahNumber}
              setShowAyahNumber={setShowAyahNumber}
              textAlign={textAlign}
              setTextAlign={setTextAlign}
              customVerseTranslation={customVerseTranslation}
              onUpdateCustomVerseTranslation={onUpdateCustomVerseTranslation}
              defaultVerseTranslation={defaultVerseTranslation}
              customVerseLatin={customVerseLatin}
              onUpdateCustomVerseLatin={onUpdateCustomVerseLatin}
              defaultVerseLatin={defaultVerseLatin}
              translationTextColor={translationTextColor}
              setTranslationTextColor={setTranslationTextColor}
              showArabic={showArabic}
              setShowArabic={setShowArabic}
              showTransliteration={showTransliteration}
              setShowTransliteration={setShowTransliteration}
              latinFontSize={latinFontSize}
              setLatinFontSize={setLatinFontSize}
              verticalOffset={verticalOffset}
              setVerticalOffset={setVerticalOffset}
            />

            {/* 3. Export Toolbar */}
            <ExportToolbar
              previewRef={previewRef}
              surahInfo={currentSurahData}
              selectedAyah={activeAyahNumber}
              isTransparent={isTransparent}
              bgColor={bgColor}
              mode={mode}
              startAyah={startAyah}
              endAyah={endAyah}
              totalSlides={totalRangeSlides}
              rangeAyahsList={rangeAyahsList}
              setCurrentSlideIndex={setCurrentSlideIndex}
              isChunkMode={isChunkMode}
              activeChunkIndex={activeChunkIndex}
              totalChunks={chunks.length}
            />
          </div>

          {/* SISI KANAN: Live Preview & Studio (Sticky on desktop with scroll support) */}
          <div className="lg:col-span-7 flex flex-col gap-4 lg:sticky lg:top-6 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto pr-1">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-800">
                Live Preview
              </h2>
              <span className="text-xs text-slate-500">
                Aspect Ratio:{' '}
                <span className="font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded border border-emerald-200/60">
                  {aspectRatio === 'auto' ? 'Auto Fit' : aspectRatio}
                </span>
              </span>
            </div>

            {/* Canvas / Image Preview */}
            <VersePreview
              ref={previewRef}
              verseData={currentVerseData}
              loading={loading}
              error={error}
              fontFamily={fontFamily}
              arabicFontSize={arabicFontSize}
              arabicLineHeight={arabicLineHeight}
              isTransparent={isTransparent}
              bgColor={bgColor}
              textColor={textColor}
              showArabic={showArabic}
              showTranslation={showTranslation}
              showTransliteration={showTransliteration}
              latinFontSize={latinFontSize}
              translationLang={translationLang}
              translationFontSize={translationFontSize}
              translationFontFamily={translationFontFamily}
              translationAllCaps={translationAllCaps}
              showTranslationAyahNumber={showTranslationAyahNumber}
              aspectRatio={aspectRatio}
              showReference={showReference}
              showBismillah={showBismillah}
              showAyahNumber={showAyahNumber}
              textAlign={textAlign}
              surahInfo={currentSurahData}
              selectedAyah={activeAyahNumber}
              mode={mode}
              currentSlideIndex={currentSlideIndex}
              setCurrentSlideIndex={setCurrentSlideIndex}
              totalSlides={totalRangeSlides}
              startAyah={startAyah}
              endAyah={endAyah}
              chunks={chunks}
              activeChunkIndex={activeChunkIndex}
              setActiveChunkIndex={setActiveChunkIndex}
              previewTarget={previewTarget}
              setPreviewTarget={setPreviewTarget}
              customVerseTranslation={customVerseTranslation}
              onUpdateCustomVerseTranslation={onUpdateCustomVerseTranslation}
              defaultVerseTranslation={defaultVerseTranslation}
              customVerseLatin={customVerseLatin}
              onUpdateCustomVerseLatin={onUpdateCustomVerseLatin}
              defaultVerseLatin={defaultVerseLatin}
              translationTextColor={translationTextColor}
              verticalOffset={verticalOffset}
            />

            {/* Recitation Splitter (Potongan Nafas Imam) - Placed directly below Live Preview */}
            {mode === 'single' && (
              <VerseChunker
                previewRef={previewRef}
                currentVerseData={
                  surahVerses.find((v) => v.numberInSurah === selectedAyah) ||
                  currentVerseData
                }
                selectedAyah={selectedAyah}
                surahInfo={currentSurahData}
                isTransparent={isTransparent}
                bgColor={bgColor}
                textColor={textColor}
                isChunkMode={isChunkMode}
                setIsChunkMode={setIsChunkMode}
                chunks={chunks}
                setChunks={setChunks}
                activeChunkIndex={activeChunkIndex}
                setActiveChunkIndex={setActiveChunkIndex}
                previewTarget={previewTarget}
                setPreviewTarget={setPreviewTarget}
                fontFamily={fontFamily}
                arabicFontSize={arabicFontSize}
                arabicLineHeight={arabicLineHeight}
                aspectRatio={aspectRatio}
                showArabic={showArabic}
                showTranslation={showTranslation}
                showTransliteration={showTransliteration}
                customVerseTranslation={customVerseTranslation}
                latinFontSize={latinFontSize}
                translationLang={translationLang}
                translationFontSize={translationFontSize}
                translationFontFamily={translationFontFamily}
                translationAllCaps={translationAllCaps}
                showTranslationAyahNumber={showTranslationAyahNumber}
                translationTextColor={translationTextColor}
                showReference={showReference}
                showBismillah={showBismillah}
                showAyahNumber={showAyahNumber}
                textAlign={textAlign}
                verticalOffset={verticalOffset}
              />
            )}
          </div>
        </div>
      </main>

      {/* Full width footer */}
      <footer className="border-t border-slate-200/80 bg-white py-6 mt-12 text-center text-xs text-slate-500 w-full px-4 sm:px-6 lg:px-8">
        <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>© {new Date().getFullYear()} Soul of Quran - Minimal Light Edition</p>
          <p className="text-slate-500">
            Source Data:{' '}
            <span
              className={`font-semibold ${
                activeDataSource === 'kemenag' ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {activeDataSource === 'kemenag'
                ? 'Kemenag RI (EQuran.id)'
                : 'AlQuran.cloud (Mode Fallback)'}
            </span>
          </p>
        </div>
      </footer>
    </div>
  );
}
