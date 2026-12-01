import type { Metadata } from 'next';
import Link from 'next/link';
import SiteFooter from '@/components/SiteFooter';

// Account deletion instructions. Google Play requires a web page, reachable
// without the app, that explains how to ask for an account and its data to be
// deleted and what (if anything) is kept. The in-app route (Account → Delete
// account) calls DELETE /api/mobile/v1/me, which disconnects HMRC at once and
// notifies support, who complete the deletion within 30 days.

export const metadata: Metadata = {
  title: 'Delete your account',
  description:
    'How to delete your MTD Buddy account and data, from the app or by email, and what we keep.',
  alternates: { canonical: 'https://mtdbuddy.com/delete-account' },
};

const SUPPORT = 'support@mtdbuddy.com';
const MAILTO = `mailto:${SUPPORT}?subject=${encodeURIComponent('Delete my MTD Buddy account')}`;

function H2({ children }: { children: React.ReactNode }) {
  return (
    <h2
      style={{
        fontFamily: 'var(--font-display), Playfair Display, Georgia, serif',
        fontSize: '1.4rem',
        fontWeight: 700,
        color: '#1C1208',
        marginBottom: '0.75rem',
      }}
    >
      {children}
    </h2>
  );
}

export default function DeleteAccount() {
  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: '#FDFCF8', fontFamily: 'var(--font-body), DM Sans, system-ui, sans-serif' }}
    >
      <nav style={{ borderBottom: '1px solid #E8E2DA', backgroundColor: '#FDFCF8' }}>
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-5 flex justify-between items-center">
          <Link
            href="/"
            style={{
              fontFamily: 'var(--font-display), Playfair Display, Georgia, serif',
              fontSize: '1.25rem',
              fontWeight: 700,
              color: '#A04E1C',
              textDecoration: 'none',
            }}
          >
            MTD Buddy
          </Link>
          <Link href="/" style={{ fontSize: '0.875rem', color: '#6B6256', textDecoration: 'none' }}>
            ← Back to Home
          </Link>
        </div>
      </nav>

      <main id="main-content" className="flex-grow max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-16 w-full">
        <h1
          style={{
            fontFamily: 'var(--font-display), Playfair Display, Georgia, serif',
            fontSize: 'clamp(1.9rem, 5vw, 2.5rem)',
            fontWeight: 700,
            color: '#1C1208',
            marginBottom: '0.75rem',
          }}
        >
          Delete your MTD Buddy account
        </h1>
        <p style={{ color: '#4A4035', lineHeight: 1.7, marginBottom: '2.5rem' }}>
          This page explains how to delete your account and data for MTD Buddy, the website and the
          iOS and Android apps run by Finance Panda Limited. You don&apos;t need the app to do it.
        </p>

        <div style={{ color: '#4A4035', lineHeight: 1.8 }} className="space-y-10">
          <section>
            <H2>In the app</H2>
            <ol className="list-decimal pl-6 space-y-1">
              <li>Open MTD Buddy and sign in.</li>
              <li>Go to <strong>Account</strong>, then <strong>Delete account</strong>.</li>
              <li>Type <strong>DELETE</strong> to confirm.</li>
            </ol>
          </section>

          <section>
            <H2>By email (without the app)</H2>
            <p>
              Email{' '}
              <a href={MAILTO} style={{ color: '#A04E1C', fontWeight: 600 }}>
                {SUPPORT}
              </a>{' '}
              from the email address you signed up with, with the subject &ldquo;Delete my MTD
              Buddy account&rdquo;. If you can&apos;t use that address, tell us and we&apos;ll
              check it&apos;s you before deleting anything.
            </p>
          </section>

          <section>
            <H2>What happens next</H2>
            <ul className="list-disc pl-6 space-y-1">
              <li>
                We disconnect MTD Buddy from your HMRC account straight away, so we can no longer
                send anything to HMRC for you.
              </li>
              <li>
                Within 30 days we delete your account, your profile and your income and expense
                records, and email you to confirm.
              </li>
              <li>
                Updates you have already sent stay with HMRC. Deleting your MTD Buddy account
                doesn&apos;t change or withdraw them.
              </li>
            </ul>
          </section>

          <section>
            <H2>What we keep</H2>
            <p>
              Some data has to be kept for a set time after you leave, for example the details of
              updates you sent to HMRC (7 years) and the fraud prevention data HMRC requires us to
              collect (13 months). The full list and the reasons are in section 3 of our{' '}
              <Link href="/privacy" style={{ color: '#A04E1C' }}>
                Privacy Policy
              </Link>
              . We delete it when that period ends.
            </p>
          </section>

          <section>
            <H2>Download your data first</H2>
            <p>
              If you want a copy of your records, say so in the same email and we&apos;ll send it
              to you before we delete anything.
            </p>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
