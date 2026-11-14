import type { AuditGateway } from '../../application/ports/audit-gateway';
import type { ProjectRepository } from '../../application/ports/project.repository';
import { Project } from '../../domain/project.entity';
import { ConflictError, NotFoundError } from '../../errors/domain-error';
import { UpdateProjectUseCase } from './update-project.use-case';

describe('UpdateProjectUseCase', () => {
  const repo: ProjectRepository = {
    findById: jest.fn(),
    findBySlug: jest.fn(),
    list: jest.fn(),
    save: jest.fn(),
    delete: jest.fn(),
  };
  const auditGateway: AuditGateway = { emit: jest.fn() };

  const useCase = new UpdateProjectUseCase(repo, auditGateway);

  const makeExisting = (): Project =>
    Project.create({
      id: '1',
      tenantId: 'tenant-a',
      name: 'Website redesign',
      slug: 'website-redesign',
      description: 'Marketing site revamp',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      version: 1,
    });

  beforeEach(() => {
    jest.clearAllMocks();
    (repo.save as jest.Mock).mockImplementation(async (project: Project) => project);
  });

  it('mutates the aggregate and saves when a provided value changes', async () => {
    const existing = makeExisting();
    (repo.findById as jest.Mock).mockResolvedValue(existing);
    (repo.findBySlug as jest.Mock).mockResolvedValue(null);

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      id: '1',
      name: 'Website redesign v2',
      slug: 'website-redesign-v2',
      description: 'New description',
    });

    expect(result).toBe(existing);
    expect(result.name).toBe('Website redesign v2');
    expect(result.slug).toBe('website-redesign-v2');
    expect(result.description).toBe('New description');
    expect(result.updatedAt).not.toEqual(existing.createdAt);
    expect(repo.findBySlug).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      slug: 'website-redesign-v2',
    });
    expect(repo.save).toHaveBeenCalledWith(existing);
    expect(auditGateway.emit).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      action: 'UPDATE',
      resource: 'project',
      payload: { projectId: '1' },
    });
  });

  it('does not save nor bump the version when nothing changes', async () => {
    const existing = makeExisting();
    (repo.findById as jest.Mock).mockResolvedValue(existing);

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      id: '1',
      name: existing.name,
      slug: existing.slug,
      description: existing.description,
    });

    expect(result).toBe(existing);
    expect(existing.updatedAt).toEqual(existing.createdAt);
    expect(existing.version).toBe(1);
    expect(repo.save).not.toHaveBeenCalled();
    expect(repo.findBySlug).not.toHaveBeenCalled();
    expect(auditGateway.emit).toHaveBeenCalledTimes(1);
  });

  it('does not save when no field is provided', async () => {
    const existing = makeExisting();
    (repo.findById as jest.Mock).mockResolvedValue(existing);

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      id: '1',
    });

    expect(result).toBe(existing);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('throws NotFoundError when the project is missing in the tenant', async () => {
    (repo.findById as jest.Mock).mockResolvedValue(null);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: 'user-a',
        id: 'inconnu',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(repo.save).not.toHaveBeenCalled();
    expect(auditGateway.emit).not.toHaveBeenCalled();
  });

  it('throws ConflictError when the new slug belongs to another project', async () => {
    const existing = makeExisting();
    (repo.findById as jest.Mock).mockResolvedValue(existing);
    (repo.findBySlug as jest.Mock).mockResolvedValue(
      Project.create({
        id: '2',
        tenantId: 'tenant-a',
        name: 'Other project',
        slug: 'website-redesign-v2',
        description: null,
      }),
    );

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: 'user-a',
        id: '1',
        slug: 'website-redesign-v2',
      }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(repo.save).not.toHaveBeenCalled();
    expect(auditGateway.emit).not.toHaveBeenCalled();
  });

  it('does not check slug uniqueness when the slug is unchanged', async () => {
    const existing = makeExisting();
    (repo.findById as jest.Mock).mockResolvedValue(existing);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: 'user-a',
        id: '1',
        name: 'Renamed',
      }),
    ).resolves.toBe(existing);
    expect(repo.findBySlug).not.toHaveBeenCalled();
    expect(repo.save).toHaveBeenCalledWith(existing);
  });

  it('clears the description when passed null', async () => {
    const existing = makeExisting();
    (repo.findById as jest.Mock).mockResolvedValue(existing);

    await useCase.execute({
      tenantId: 'tenant-a',
      actorId: 'user-a',
      id: '1',
      description: null,
    });

    expect(existing.description).toBeNull();
    expect(repo.save).toHaveBeenCalledWith(existing);
    expect(repo.findBySlug).not.toHaveBeenCalled();
  });
});
