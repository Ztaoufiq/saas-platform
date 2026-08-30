import { ApiError, apiFetch } from './api';

export interface Project {
  id: string;
  tenantId: string;
  name: string;
  slug: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProjectInput {
  name: string;
  slug: string;
  description?: string | null;
}

export async function fetchProjects(): Promise<Project[] | null> {
  try {
    const page = await apiFetch<{ items: Project[]; nextCursor: string | null }>(
      '/projects',
    );
    return page.items;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export async function createProject(input: CreateProjectInput): Promise<void> {
  await apiFetch<unknown>('/projects', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function deleteProject(id: string): Promise<void> {
  await apiFetch<unknown>(`/projects/${id}`, { method: 'DELETE' });
}
