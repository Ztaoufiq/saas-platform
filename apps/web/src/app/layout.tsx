import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'SaaS Plateforme',
  description: 'Plateforme SaaS multi-tenant',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      {/* Browser extensions may inject attributes on <html>/<body> before React hydrates ; suppress the resulting hydration mismatch. */}
      <body suppressHydrationWarning>
        <header
          style={{
            padding: '1rem',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <strong>SaaS Plateforme</strong>
        </header>
        <main style={{ padding: '2rem', maxWidth: 960, margin: '0 auto' }}>
          {children}
        </main>
      </body>
    </html>
  );
}
