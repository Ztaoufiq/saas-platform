import { Project } from '../../../core/domain/project.entity';
import { toProjectResponseDto } from './project-response.mapper';

describe('toProjectResponseDto', () => {
  it('exposes only public fields including updatedAt', () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    const updatedAt = new Date('2026-02-01T00:00:00.000Z');
    const project = Project.open({
      id: 'project-1',
      tenantId: 'tenant-1',
      name: 'Website redesign',
      slug: 'website-redesign',
      description: 'Marketing site revamp',
      createdAt,
      updatedAt,
      version: 5,
    });

    const dto = toProjectResponseDto(project);

    expect(dto).toEqual({
      id: 'project-1',
      tenantId: 'tenant-1',
      name: 'Website redesign',
      slug: 'website-redesign',
      description: 'Marketing site revamp',
      createdAt,
      updatedAt,
    });
    const record = dto as unknown as Record<string, unknown>;
    expect(record.version).toBeUndefined();
    expect(record.domainEvents).toBeUndefined();
  });
});
