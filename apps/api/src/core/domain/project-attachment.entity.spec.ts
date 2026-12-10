import { DomainError } from '../errors/domain-error';
import {
  ProjectAttachment,
  ProjectAttachmentStatus,
} from './project-attachment.entity';

const baseProps = {
  tenantId: 'tenant-a',
  projectId: 'project-a',
  fileName: 'report.pdf',
  contentType: 'application/pdf',
  contentLength: 1234,
  checksumSha256: 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=',
};

describe('ProjectAttachment', () => {
  describe('create', () => {
    it('creates a PENDING attachment with server defaults and no event', () => {
      const attachment = ProjectAttachment.create(baseProps);

      expect(attachment.id).toEqual(expect.any(String));
      expect(attachment.status).toBe(ProjectAttachmentStatus.PENDING);
      expect(attachment.version).toBe(0);
      expect(attachment.updatedAt).toEqual(attachment.createdAt);
      expect(attachment.pullDomainEvents()).toHaveLength(0);
    });

    it('keeps the provided id, status, timestamps and version for rehydration', () => {
      const createdAt = new Date('2026-01-01T00:00:00.000Z');
      const updatedAt = new Date('2026-02-01T00:00:00.000Z');

      const attachment = ProjectAttachment.create({
        ...baseProps,
        id: 'attachment-1',
        status: ProjectAttachmentStatus.ACTIVE,
        createdAt,
        updatedAt,
        version: 3,
      });

      expect(attachment.id).toBe('attachment-1');
      expect(attachment.status).toBe(ProjectAttachmentStatus.ACTIVE);
      expect(attachment.createdAt).toEqual(createdAt);
      expect(attachment.updatedAt).toEqual(updatedAt);
      expect(attachment.version).toBe(3);
    });

    it('sanitizes the file name server-side', () => {
      const attachment = ProjectAttachment.create({
        ...baseProps,
        fileName: '../../evil\\My Report\u0000.pdf',
      });

      expect(attachment.fileName).toBe('My Report.pdf');
    });

    it('falls back to "file" when the name is blank', () => {
      const attachment = ProjectAttachment.create({
        ...baseProps,
        fileName: '   ',
      });

      expect(attachment.fileName).toBe('file');
    });
  });

  describe('objectKey', () => {
    it('builds the tenant/project-scoped key from the server-owned id', () => {
      const attachment = ProjectAttachment.create({
        ...baseProps,
        id: 'attachment-1',
      });

      expect(attachment.objectKey).toBe(
        'tenants/tenant-a/projects/project-a/attachment-1',
      );
    });
  });

  describe('validation', () => {
    const invalid = (overrides: Partial<typeof baseProps> & { id?: string }) =>
      ProjectAttachment.create({ ...baseProps, ...overrides });

    const expectInvalid = (fn: () => unknown) => {
      const error = (() => {
        try {
          fn();
        } catch (e: unknown) {
          return e;
        }
        return undefined;
      })();
      expect(error).toBeInstanceOf(DomainError);
      expect(error).toMatchObject({ code: 'PROJECT_ATTACHMENT.INVALID' });
    };

    it('rejects empty ids', () => {
      expectInvalid(() => invalid({ id: '  ' }));
      expectInvalid(() => invalid({ tenantId: '' }));
      expectInvalid(() => invalid({ projectId: '   ' }));
    });

    it('rejects an empty checksum', () => {
      expectInvalid(() => invalid({ checksumSha256: '   ' }));
    });

    it('rejects an empty or too long content type', () => {
      expectInvalid(() => invalid({ contentType: '   ' }));
      expectInvalid(() => invalid({ contentType: 'a'.repeat(256) }));
    });

    it('rejects a non-integer or negative content length', () => {
      expectInvalid(() => invalid({ contentLength: -1 }));
      expectInvalid(() => invalid({ contentLength: 1.5 }));
    });
  });

  describe('activate', () => {
    it('moves PENDING to ACTIVE and bumps updatedAt', () => {
      const attachment = ProjectAttachment.create({
        ...baseProps,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      });
      const now = new Date('2026-03-01T00:00:00.000Z');

      attachment.activate(now);

      expect(attachment.status).toBe(ProjectAttachmentStatus.ACTIVE);
      expect(attachment.updatedAt).toEqual(now);
    });

    it('is idempotent and does not bump updatedAt once ACTIVE', () => {
      const attachment = ProjectAttachment.create({
        ...baseProps,
        status: ProjectAttachmentStatus.ACTIVE,
        updatedAt: new Date('2026-02-01T00:00:00.000Z'),
      });
      const before = attachment.updatedAt;

      attachment.activate(new Date('2026-03-01T00:00:00.000Z'));

      expect(attachment.status).toBe(ProjectAttachmentStatus.ACTIVE);
      expect(attachment.updatedAt).toEqual(before);
    });

    it('records no domain events', () => {
      const attachment = ProjectAttachment.create(baseProps);

      attachment.activate();

      expect(attachment.pullDomainEvents()).toHaveLength(0);
    });
  });
});
