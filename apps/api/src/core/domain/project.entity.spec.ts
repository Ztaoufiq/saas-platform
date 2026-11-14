import { DOMAIN_EVENT_TYPES } from './domain-event';
import { Project } from './project.entity';

describe('Project', () => {
  describe('create', () => {
    it('creates a project with defaults and no event', () => {
      const project = Project.create({
        tenantId: 'tenant-1',
        name: 'Website redesign',
        slug: 'website-redesign',
      });

      expect(project.id).toEqual(expect.any(String));
      expect(project.version).toBe(0);
      expect(project.updatedAt).toEqual(project.createdAt);
      expect(project.description).toBeNull();
      expect(project.pullDomainEvents()).toHaveLength(0);
    });

    it('keeps the provided id, updatedAt and version for rehydration', () => {
      const createdAt = new Date('2026-01-01T00:00:00.000Z');
      const updatedAt = new Date('2026-02-01T00:00:00.000Z');

      const project = Project.create({
        id: 'project-1',
        tenantId: 'tenant-1',
        name: 'Website redesign',
        slug: 'website-redesign',
        description: 'Marketing site revamp',
        createdAt,
        updatedAt,
        version: 3,
      });

      expect(project.id).toBe('project-1');
      expect(project.createdAt).toEqual(createdAt);
      expect(project.updatedAt).toEqual(updatedAt);
      expect(project.version).toBe(3);
    });
  });

  describe('open', () => {
    it('emits project.created with the exact payload', () => {
      const project = Project.open({
        id: 'project-1',
        tenantId: 'tenant-1',
        name: 'Website redesign',
        slug: 'website-redesign',
      });

      const events = project.pullDomainEvents();
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        type: DOMAIN_EVENT_TYPES.PROJECT_CREATED,
        tenantId: 'tenant-1',
        occurredAt: expect.any(String),
      });
      expect(events[0]?.payload).toEqual({
        projectId: 'project-1',
        name: 'Website redesign',
        slug: 'website-redesign',
      });
    });
  });

  describe('transitions', () => {
    const build = () =>
      Project.create({
        id: 'project-1',
        tenantId: 'tenant-1',
        name: 'Website redesign',
        slug: 'website-redesign',
        description: 'Marketing site revamp',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      });

    it('rename mutates the name and bumps updatedAt', () => {
      const project = build();
      const now = new Date('2026-03-01T00:00:00.000Z');

      project.rename('Website redesign v2', now);

      expect(project.name).toBe('Website redesign v2');
      expect(project.updatedAt).toEqual(now);
    });

    it('changeSlug mutates the slug and bumps updatedAt', () => {
      const project = build();
      const now = new Date('2026-03-01T00:00:00.000Z');

      project.changeSlug('website-redesign-v2', now);

      expect(project.slug).toBe('website-redesign-v2');
      expect(project.updatedAt).toEqual(now);
    });

    it('updateDescription mutates the description and bumps updatedAt', () => {
      const project = build();
      const now = new Date('2026-03-01T00:00:00.000Z');

      project.updateDescription(null, now);

      expect(project.description).toBeNull();
      expect(project.updatedAt).toEqual(now);
    });

    it('is idempotent and does not bump updatedAt when the value is identical', () => {
      const project = build();
      const before = project.updatedAt;
      const now = new Date('2026-03-01T00:00:00.000Z');

      project.rename('Website redesign', now);
      project.changeSlug('website-redesign', now);
      project.updateDescription('Marketing site revamp', now);

      expect(project.updatedAt).toEqual(before);
    });

    it('records no domain events on transitions', () => {
      const project = build();

      project.rename('New name');
      project.changeSlug('new-slug');
      project.updateDescription('New description');

      expect(project.pullDomainEvents()).toHaveLength(0);
    });
  });
});
