'use client';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { MessageCircle, X, Send, CheckCircle2 } from 'lucide-react';
import { isEmbedPath } from '@/lib/embed';

export default function ContactWidget() {
  // The embeddable widget is rendered inside someone else's page, often at
  // 400×220. A floating contact bubble belongs to our site, not to theirs, and
  // in a box that size it covers the answer. The root layout mounts this on
  // every route, so the opt-out has to live here.
  const pathname = usePathname();
  const t = useTranslations('contact');

  const [open,       setOpen]       = useState(false);
  const [name,       setName]       = useState('');
  const [email,      setEmail]      = useState('');
  const [message,    setMessage]    = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent,       setSent]       = useState(false);
  const [error,      setError]      = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, message }),
      });
      const d = await res.json();
      if (d.error) { setError(d.error); return; }
      setSent(true);
    } catch {
      setError(t('error'));
    } finally {
      setSubmitting(false);
    }
  }

  function handleClose() {
    setOpen(false);
    if (sent) {
      setTimeout(() => { setSent(false); setName(''); setEmail(''); setMessage(''); }, 400);
    }
  }

  if (isEmbedPath(pathname)) return null;

  return (
    <>
      {/* Floating button */}
      <button
        onClick={() => setOpen(o => !o)}
        aria-label={t('title')}
        style={{
          position: 'fixed', bottom: '1.5rem', right: '1.5rem', zIndex: 50,
          width: 52, height: 52, borderRadius: '50%',
          backgroundColor: '#A04E1C', color: '#FDFCF8',
          border: 'none', cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 4px 16px #A04E1C50',
          transition: 'transform 0.2s, box-shadow 0.2s',
        }}
        className="hover:scale-110"
      >
        {open ? <X size={22} /> : <MessageCircle size={22} />}
      </button>

      {/* Panel */}
      {open && (
        <div style={{
          position: 'fixed', bottom: '5rem', right: '1.5rem', zIndex: 50,
          width: 340, borderRadius: '1rem', overflow: 'hidden',
          boxShadow: '0 8px 40px rgba(0,0,0,0.15)',
          fontFamily: 'var(--font-body), DM Sans, system-ui, sans-serif',
          animation: 'slideUp 0.2s ease-out',
        }}>
          {/* Header */}
          <div style={{ backgroundColor: '#1C1208', padding: '16px 20px' }}>
            <p style={{ margin: 0, color: '#FDFCF8', fontWeight: 700, fontSize: '0.95rem' }}>{t('title')}</p>
            <p style={{ margin: '2px 0 0', color: '#A89D90', fontSize: '0.75rem' }}>{t('reply')}</p>
          </div>

          {/* Body */}
          <div style={{ backgroundColor: '#FDFCF8', padding: '20px' }}>
            {sent ? (
              <div style={{ textAlign: 'center', padding: '20px 0' }}>
                <CheckCircle2 size={40} color="#4B6A4E" style={{ margin: '0 auto 12px' }} />
                <p style={{ fontWeight: 700, color: '#1C1208', marginBottom: 4 }}>{t('sent')}</p>
                <p style={{ color: '#6B6256', fontSize: '0.85rem' }}>{t('soon')}</p>
                <button onClick={handleClose} style={{ marginTop: 16, fontSize: '0.85rem', color: '#A04E1C', background: 'none', border: 'none', cursor: 'pointer' }}>
                  {t('close')}
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {error && (
                  <p style={{ fontSize: '0.8rem', color: '#B3261E', margin: 0 }}>{error}</p>
                )}
                <input autoComplete="name" aria-label={t('name')}
                  required value={name} onChange={e => setName(e.target.value)}
                  placeholder={t('name')}
                  style={{ padding: '10px 12px', borderRadius: 8, border: '1.5px solid #E8E2DA', fontSize: '0.875rem', outline: 'none', color: '#1C1208', backgroundColor: '#FFFFFF' }}
                />
                <input autoComplete="email" aria-label={t('email')}
                  required type="email" value={email} onChange={e => setEmail(e.target.value)}
                  placeholder={t('email')}
                  style={{ padding: '10px 12px', borderRadius: 8, border: '1.5px solid #E8E2DA', fontSize: '0.875rem', outline: 'none', color: '#1C1208', backgroundColor: '#FFFFFF' }}
                />
                <textarea aria-label={t('message')}
                  required value={message} onChange={e => setMessage(e.target.value)}
                  placeholder={t('help')}
                  rows={4}
                  style={{ padding: '10px 12px', borderRadius: 8, border: '1.5px solid #E8E2DA', fontSize: '0.875rem', outline: 'none', color: '#1C1208', resize: 'none', backgroundColor: '#FFFFFF', fontFamily: 'inherit' }}
                />
                <button
                  type="submit" disabled={submitting}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                    padding: '10px', borderRadius: 8, border: 'none', cursor: submitting ? 'wait' : 'pointer',
                    backgroundColor: '#A04E1C', color: '#FDFCF8', fontWeight: 600, fontSize: '0.875rem',
                    opacity: submitting ? 0.7 : 1,
                  }}
                >
                  {submitting
                    ? <><div style={{ width: 14, height: 14, borderRadius: '50%', border: '2px solid white', borderTopColor: 'transparent', animation: 'spin 0.6s linear infinite' }} /> {t('sending')}</>
                    : <><Send size={14} /> {t('send')}</>}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      <style>{`
        @keyframes slideUp { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </>
  );
}
