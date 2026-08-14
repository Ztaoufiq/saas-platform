import Link from 'next/link';

export default function HomePage() {
  return (
    <section>
      <h1>Bienvenue</h1>
      <p>Plateforme SaaS multi-tenant.</p>
      <p>
        <Link href="/login">Se connecter</Link>
      </p>
    </section>
  );
}
