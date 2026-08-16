import Link from 'next/link';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { ACCESS_TOKEN_COOKIE, TENANT_COOKIE } from '@/lib/auth';
import { fetchCurrentUser } from '@/lib/api';

export default async function DashboardPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACCESS_TOKEN_COOKIE)?.value;
  if (!token) {
    redirect('/login');
  }

  const tenantId = cookieStore.get(TENANT_COOKIE)?.value;
  const user = await fetchCurrentUser();

  if (!user) {
    redirect('/login');
  }

  return (
    <section>
      <h1>Tableau de bord</h1>
      <dl>
        <dt>Utilisateur</dt>
        <dd>{user.email}</dd>
        <dt>Tenant</dt>
        <dd>{tenantId ?? user.tenantId}</dd>
        <dt>Rôle</dt>
        <dd>{user.role}</dd>
      </dl>
      <p>
        <Link href="/members">Membres</Link> ·{' '}
        <Link href="/">Retour à l’accueil</Link>
      </p>
    </section>
  );
}
