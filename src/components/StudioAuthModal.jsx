import React, { useState, useEffect, useRef } from 'react';

export default function StudioAuthModal({ open, onClose, onSuccess }) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setPassword('');
      setShowPassword(false);
      setError('');
      const frame = requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }

    setPassword('');
    setShowPassword(false);
    setError('');
    setSubmitting(false);
    return undefined;
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !submitting) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const handleBackdropClick = (event) => {
    if (event.target === event.currentTarget && !submitting) {
      onClose();
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    if (!password) {
      setError('Masukkan sandi terlebih dahulu.');
      inputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      const response = await fetch('/api/studio-auth', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password }),
      });

      let data = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (response.ok && data?.ok) {
        setPassword('');
        setShowPassword(false);
        setError('');
        onSuccess();
        return;
      }

      setError(
        data?.error || 'Gagal memverifikasi sandi. Periksa koneksi lalu coba lagi.'
      );
      inputRef.current?.focus();
      inputRef.current?.select();
    } catch {
      setError('Tidak dapat terhubung ke server verifikasi. Silakan coba lagi.');
      inputRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(15, 23, 42, 0.52)' }}
      onClick={handleBackdropClick}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="studio-auth-title"
        aria-describedby="studio-auth-description"
        className="w-full max-w-sm rounded-xl border p-5 sm:p-6"
        style={{
          backgroundColor: 'var(--r-surface-elevated, #ffffff)',
          borderColor: 'var(--r-border, #e2e8f0)',
          color: 'var(--r-text, #1e293b)',
          boxShadow: 'var(--r-shadow, 0 12px 32px rgba(15, 23, 42, 0.16))',
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="studio-auth-title"
              className="text-base font-semibold tracking-tight"
              style={{ color: 'var(--r-text, #1e293b)' }}
            >
              Buka Mode Studio
            </h2>
            <p
              id="studio-auth-description"
              className="mt-1 text-sm leading-relaxed"
              style={{ color: 'var(--r-muted, #475569)' }}
            >
              Masukkan sandi untuk membuka alat pembuat gambar ayat pada sesi tab ini.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Tutup dialog sandi"
            className="shrink-0 min-h-[44px] min-w-[44px] -mt-2 -mr-2 inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{ color: 'var(--r-muted, #475569)' }}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="studio-password-input"
              className="block text-sm font-medium"
              style={{ color: 'var(--r-text, #1e293b)' }}
            >
              Sandi Studio
            </label>
            <div className="relative flex items-center">
              <input
                ref={inputRef}
                id="studio-password-input"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (error) setError('');
                }}
                disabled={submitting}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder="Masukkan sandi"
                aria-invalid={error ? 'true' : 'false'}
                aria-describedby={error ? 'studio-auth-error' : undefined}
                className="w-full min-h-[44px] rounded-lg border pl-3.5 pr-12 text-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: 'var(--r-surface, #f8fafc)',
                  borderColor: error
                    ? 'var(--r-danger, #b91c1c)'
                    : 'var(--r-border, #cbd5e1)',
                  color: 'var(--r-text, #1e293b)',
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                disabled={submitting}
                aria-label={showPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                aria-pressed={showPassword}
                className="absolute right-0 min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-r-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
                style={{ color: 'var(--r-muted, #475569)' }}
              >
                {showPassword ? (
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                    <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                    <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                ) : (
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
          </div>

          {error && (
            <p
              id="studio-auth-error"
              role="alert"
              className="rounded-lg border px-3 py-2 text-xs leading-relaxed font-medium"
              style={{
                color: 'var(--r-danger, #b91c1c)',
                backgroundColor: 'var(--r-danger-bg, #fef2f2)',
                borderColor: 'var(--r-danger-border, #fecaca)',
              }}
            >
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[44px] px-4 rounded-lg border text-sm font-medium transition-colors cursor-pointer disabled:cursor-not-allowed"
              style={{
                backgroundColor: 'transparent',
                borderColor: 'var(--r-border, #cbd5e1)',
                color: 'var(--r-text, #1e293b)',
              }}
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] px-4 rounded-lg text-sm font-semibold transition-opacity cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed"
              style={{
                backgroundColor: 'var(--r-accent, #047857)',
                color: 'var(--r-accent-fg, #ffffff)',
              }}
            >
              {submitting ? 'Memeriksa...' : 'Masuk Studio'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
