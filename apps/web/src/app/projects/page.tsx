import Link from 'next/link';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { ACCESS_TOKEN_COOKIE } from '@/lib/auth';
import { fetchProjects } from '@/lib/projects';
import ProjectsClient from './projects-client';

export default async function ProjectsPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ACCESS_TOKEN_COOKIE)?.value;
  if (!token) {
    redirect('/login');
  }

  const projects = await fetchProjects();
  if (!projects) {
    redirect('/login');
  }

  return (
    <section>
      <h1>Projets</h1>
      <p>
        <Link href="/dashboard">Tableau de bord</Link> ·{' '}
        <Link href="/">Accueil</Link>
      </p>
      {projects.length === 0 ? (
        <p>Aucun projet pour le moment.</p>
      ) : null}
      <ProjectsClient projects={projects} />
    </section>
  );
}
