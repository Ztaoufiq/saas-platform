import Link from 'next/link';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { fetchCurrentUser } from '@/lib/api';
import { ACCESS_TOKEN_COOKIE } from '@/lib/auth';
import { fetchMembers } from '@/lib/members';
import MembersClient from './members-client';

export default async function MembersPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACCESS_TOKEN_COOKIE)?.value;
  if (!token) {
    redirect('/login');
  }

  const members = await fetchMembers();
  if (!members) {
    redirect('/login');
  }

  const currentUser = await fetchCurrentUser();
  if (!currentUser) {
    redirect('/login');
  }

  return (
    <section>
      <h1>Membres</h1>
      <p>
        <Link href="/dashboard">Tableau de bord</Link> ·{' '}
        <Link href="/">Accueil</Link>
      </p>
      {members.length === 0 ? (
        <p>Aucun membre pour le moment.</p>
      ) : null}
      <MembersClient
        members={members}
        currentUserId={currentUser.id}
        currentUserRole={currentUser.role}
      />
    </section>
  );
}
