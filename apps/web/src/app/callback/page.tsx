'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';

function CallbackInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const code = searchParams.get('code');

    if (!code) {
      setError("Aucun code d'échange reçu du fournisseur OAuth2.");
      return;
    }

    fetch('/api/auth/exchange', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    })
      .then((res) => {
        if (!res.ok) throw new Error('exchange-failed');
        router.replace('/dashboard');
      })
      .catch(() => {
        setError("Code d'échange invalide ou expiré, veuillez réessayer.");
      });
  }, [router, searchParams]);

  return <p>{error ?? 'Authentification en cours, redirection…'}</p>;
}

export default function CallbackPage() {
  return (
    <section>
      <Suspense fallback={<p>Authentification en cours…</p>}>
        <CallbackInner />
      </Suspense>
    </section>
  );
}
