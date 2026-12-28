import React, { useState, useEffect, useRef } from 'react';
import { askQuranAssistant } from '../services/quranChatService';

const MAX_QUESTION_LENGTH = 500;

const STARTER_PROMPTS = [
  'Buah apa yang dimakan Nabi Adam menurut Al-Qur\'an?',
  'Apa saja ciri orang mukmin yang beruntung di Surah Al-Mu\'minun?',
  'Ayat apa yang membahas tentang sabar saat menghadapi ujian?',
];

export default function ReadingChatDrawer({
  open,
  onClose,
  currentSurah,
  onJumpToReference,
}) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [lastFailedQuestion, setLastFailedQuestion] = useState('');

  const inputRef = useRef(null);
  const endRef = useRef(null);
  const prevOpenRef = useRef(open);
  const messageSeqRef = useRef(0);

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (open && !wasOpen) {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 30);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [open]);

  useEffect(() => {
    if (open && endRef.current && messages.length > 0) {
      endRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [open, messages, sending, error]);

  const submitQuestion = async (rawQuestion, isRetry = false) => {
    const question = rawQuestion.trim();
    if (!question || sending) return;

    setError(null);
    setLastFailedQuestion('');

    const historyForApi = messages
      .filter((msg) => !msg.streaming && msg.text && msg.text.trim())
      .map((msg) => ({
        role: msg.role,
        text: msg.text,
      }));

    messageSeqRef.current += 1;
    const userId = `u-${messageSeqRef.current}`;
    messageSeqRef.current += 1;
    const assistantId = `m-${messageSeqRef.current}`;

    if (!isRetry) {
      setMessages((prev) => [
        ...prev,
        { id: userId, role: 'user', text: question },
        { id: assistantId, role: 'model', text: '', references: [], streaming: true },
      ]);
      setInput('');
    } else {
      setMessages((prev) => [
        ...prev,
        { id: assistantId, role: 'model', text: '', references: [], streaming: true },
      ]);
    }

    setSending(true);
    try {
      const result = await askQuranAssistant({
        question,
        history: isRetry ? historyForApi.slice(0, -1) : historyForApi,
        currentSurah,
        onDelta: (chunkText) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, text: `${m.text}${chunkText}` } : m
            )
          );
        },
      });

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                text: result.answer,
                references: result.references || [],
                streaming: false,
              }
            : m
        )
      );
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== assistantId));
      setError(err?.message || 'Gagal mendapatkan jawaban. Silakan coba lagi.');
      setLastFailedQuestion(question);
    } finally {
      setSending(false);
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    submitQuestion(input);
  };

  const handleClear = () => {
    setMessages([]);
    setError(null);
    setLastFailedQuestion('');
    inputRef.current?.focus();
  };

  return (
    <div
      className={`${
        open ? 'fixed inset-0 z-50 flex justify-end' : 'hidden'
      } lg:static lg:inset-auto lg:z-auto lg:flex lg:w-[350px] xl:w-[420px] 2xl:w-[460px] lg:shrink-0 lg:h-full`}
    >
      {open && (
        <div
          className="fixed inset-0 lg:hidden"
          style={{ backgroundColor: 'rgba(15, 18, 16, 0.48)' }}
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <aside
        role="complementary"
        aria-label="Panel Tanya Al-Qur'an"
        className="reading-reveal relative z-10 w-[92vw] max-w-md h-full lg:w-full lg:max-w-none border-l flex flex-col font-jakarta"
        style={{
          backgroundColor: 'var(--r-surface-elevated)',
          borderColor: 'var(--r-border)',
          boxShadow: 'var(--r-shadow)',
          color: 'var(--r-text)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-2 px-4 py-3 border-b shrink-0"
          style={{ borderColor: 'var(--r-border)' }}
        >
          <div className="min-w-0">
            <h2 id="reading-chat-title" className="text-base font-semibold m-0 truncate">
              Tanya Al-Qur&apos;an
            </h2>
            {currentSurah?.number && currentSurah?.name && (
              <p className="text-xs m-0 truncate" style={{ color: 'var(--r-muted)' }}>
                Konteks: QS. {currentSurah.number}. {currentSurah.name}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClear}
                className="min-h-[38px] px-2.5 rounded-lg text-xs font-medium hover:opacity-80"
                style={{ color: 'var(--r-muted)' }}
              >
                Bersihkan
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panel tanya Al-Qur'an"
              className="lg:hidden min-h-[38px] px-2.5 rounded-lg text-sm font-medium hover:opacity-80"
              style={{ color: 'var(--r-muted)' }}
            >
              Tutup
            </button>
          </div>
        </div>

        {/* Message List */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {messages.length === 0 ? (
            <div className="space-y-4 py-2">
              <p className="text-sm leading-relaxed m-0" style={{ color: 'var(--r-muted)' }}>
                Tanyakan makna ayat, kisah nabi, atau topik tertentu dalam Al-Qur&apos;an. Jawaban akan disertai rujukan surah dan ayat yang bisa langsung dibuka.
              </p>
              <div className="space-y-2 mt-4">
                <p className="text-xs font-semibold m-0 mb-2" style={{ color: 'var(--r-muted)' }}>
                  Contoh pertanyaan
                </p>
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={sending}
                    onClick={() => submitQuestion(prompt)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border text-left text-sm transition-colors hover:opacity-90"
                    style={{
                      backgroundColor: 'var(--r-surface)',
                      borderColor: 'var(--r-border)',
                      color: 'var(--r-text)',
                    }}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      isUser ? '' : 'border'
                    }`}
                    style={
                      isUser
                        ? {
                            backgroundColor: 'var(--r-accent)',
                            color: 'var(--r-accent-fg)',
                          }
                        : {
                            backgroundColor: 'var(--r-surface)',
                            borderColor: 'var(--r-border)',
                            color: 'var(--r-text)',
                          }
                    }
                  >
                    {msg.streaming && !msg.text ? (
                      <p className="m-0" style={{ color: 'var(--r-muted)' }}>
                        Mencari jawaban...
                      </p>
                    ) : (
                      msg.text
                        .split(/\n+/)
                        .map((p) => p.trim())
                        .filter(Boolean)
                        .map((paragraph, idx) => (
                          <p key={idx} className={idx > 0 ? 'mt-2 mb-0' : 'm-0'}>
                            {paragraph}
                          </p>
                        ))
                    )}
                  </div>

                  {!isUser && Array.isArray(msg.references) && msg.references.length > 0 && (
                    <div className="mt-2 w-full space-y-1.5">
                      {msg.references.map((ref) => (
                        <button
                          key={`${msg.id}-${ref.surah}-${ref.ayah}`}
                          type="button"
                          onClick={() => onJumpToReference(ref.surah, ref.ayah)}
                          className="w-full min-h-[40px] px-3 py-2 rounded-lg border text-left transition-colors hover:opacity-90"
                          style={{
                            backgroundColor: 'var(--r-accent-soft)',
                            borderColor: 'var(--r-accent)',
                            color: 'var(--r-text)',
                          }}
                        >
                          <span
                            className="block text-xs font-semibold"
                            style={{ color: 'var(--r-accent)' }}
                          >
                            Buka QS. {ref.surahName}: {ref.ayah}
                          </span>
                          {ref.note && (
                            <span
                              className="block text-xs mt-0.5 leading-snug"
                              style={{ color: 'var(--r-muted)' }}
                            >
                              {ref.note}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border p-3 text-sm space-y-2"
              style={{
                backgroundColor: 'var(--r-surface)',
                borderColor: 'var(--r-border)',
                color: 'var(--r-text)',
              }}
            >
              <p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--r-muted)' }}>
                {error}
              </p>
              {lastFailedQuestion && (
                <button
                  type="button"
                  onClick={() => submitQuestion(lastFailedQuestion, true)}
                  className="min-h-[36px] px-3 rounded-md border text-xs font-semibold"
                  style={{
                    borderColor: 'var(--r-accent)',
                    backgroundColor: 'var(--r-accent-soft)',
                    color: 'var(--r-accent)',
                  }}
                >
                  Coba lagi
                </button>
              )}
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Input Footer */}
        <div
          className="px-4 py-3 border-t shrink-0 space-y-2"
          style={{ borderColor: 'var(--r-border)', backgroundColor: 'var(--r-bg)' }}
        >
          <form onSubmit={handleFormSubmit} autoComplete="off" className="flex items-center gap-2">
            <label htmlFor="reading-chat-input" className="sr-only">
              Tulis pertanyaan tentang Al-Qur&apos;an
            </label>
            <input
              ref={inputRef}
              id="reading-chat-input"
              type="text"
              autoComplete="off"
              maxLength={MAX_QUESTION_LENGTH}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
              placeholder="Tulis pertanyaan Anda..."
              className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-lg border text-sm"
              style={{
                backgroundColor: 'var(--r-surface-elevated)',
                borderColor: 'var(--r-border)',
                color: 'var(--r-text)',
              }}
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="min-h-[44px] px-4 rounded-lg text-sm font-semibold shrink-0 transition-opacity"
              style={{
                backgroundColor: 'var(--r-accent)',
                color: 'var(--r-accent-fg)',
              }}
            >
              Kirim
            </button>
          </form>
        </div>
      </aside>
    </div>
  );
}
