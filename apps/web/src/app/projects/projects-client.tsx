'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Project } from '@/lib/projects';

interface ProjectsClientProps {
  projects: Project[];
}

const errorStyle = { color: '#b91c1c' } as const;

export default function ProjectsClient({ projects }: ProjectsClientProps) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const response = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          slug,
          description:
            description.trim() === '' ? null : description.trim(),
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) {
        if (response.status === 401) {
          router.push('/login');
          return;
        }
        setError(body?.error ?? 'Échec de la création du projet.');
        return;
      }
      setName('');
      setSlug('');
      setDescription('');
      router.refresh();
    } catch {
      setError('Erreur réseau, veuillez réessayer.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Supprimer ce projet ?')) return;
    setError(null);
    setDeletingId(id);
    try {
      const response = await fetch(`/api/projects/${id}`, {
        method: 'DELETE',
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) {
        if (response.status === 401) {
          router.push('/login');
          return;
        }
        setError(body?.error ?? 'Échec de la suppression du projet.');
        return;
      }
      router.refresh();
    } catch {
      setError('Erreur réseau, veuillez réessayer.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div>
      {projects.length > 0 && (
        <ul>
          {projects.map((project) => (
            <li
              key={project.id}
              style={{
                marginBottom: '0.75rem',
                padding: '0.75rem',
                border: '1px solid #e2e8f0',
                borderRadius: 6,
                listStyle: 'none',
              }}
            >
              <strong>{project.name}</strong>{' '}
              <span style={{ color: '#475569' }}>({project.slug})</span>
              {project.description ? (
                <p style={{ margin: '0.25rem 0' }}>{project.description}</p>
              ) : null}
              <p style={{ margin: '0.25rem 0', color: '#64748b' }}>
                Créé le {new Date(project.createdAt).toLocaleDateString('fr-FR')} · Modifié
                le {new Date(project.updatedAt).toLocaleDateString('fr-FR')}
              </p>
              <button
                type="button"
                onClick={() => void handleDelete(project.id)}
                disabled={deletingId === project.id}
                style={errorStyle}
              >
                Supprimer
              </button>
            </li>
          ))}
        </ul>
      )}

      {error ? <p style={errorStyle}>{error}</p> : null}

      <form
        onSubmit={(event) => void handleCreate(event)}
        style={{ marginTop: '1rem' }}
      >
        <h2>Créer un projet</h2>
        <div style={{ marginBottom: '0.5rem' }}>
          <label htmlFor="project-name" style={{ display: 'block' }}>
            Nom
          </label>
          <input
            id="project-name"
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            minLength={2}
            maxLength={120}
          />
        </div>
        <div style={{ marginBottom: '0.5rem' }}>
          <label htmlFor="project-slug" style={{ display: 'block' }}>
            Slug
          </label>
          <input
            id="project-slug"
            type="text"
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
            required
            minLength={2}
            maxLength={80}
            pattern="[a-z0-9-]+"
            placeholder="ex. website-redesign"
          />
        </div>
        <div style={{ marginBottom: '0.5rem' }}>
          <label htmlFor="project-description" style={{ display: 'block' }}>
            Description
          </label>
          <textarea
            id="project-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={500}
          />
        </div>
        <button type="submit" disabled={submitting}>
          Créer le projet
        </button>
      </form>
    </div>
  );
}
