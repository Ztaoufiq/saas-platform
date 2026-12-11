import type { PresignedUpload } from '../../../core/application/ports/object-storage';
import { ProjectAttachment } from '../../../core/domain/project-attachment.entity';
import {
  toPresignedUploadResponseDto,
  toProjectAttachmentResponseDto,
} from './project-attachment-response.mapper';

const CHECKSUM = 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=';

describe('project attachment response mapper', () => {
  it('exposes only safe attachment fields (no objectKey, version, events)', () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    const updatedAt = new Date('2026-02-01T00:00:00.000Z');
    const attachment = ProjectAttachment.create({
      id: 'attachment-1',
      tenantId: 'tenant-a',
      projectId: 'project-a',
      fileName: 'report.pdf',
      contentType: 'application/pdf',
      contentLength: 1234,
      checksumSha256: CHECKSUM,
      createdAt,
      updatedAt,
      version: 5,
    });

    const dto = toProjectAttachmentResponseDto(attachment);

    expect(dto).toEqual({
      id: 'attachment-1',
      projectId: 'project-a',
      tenantId: 'tenant-a',
      fileName: 'report.pdf',
      contentType: 'application/pdf',
      contentLength: 1234,
      checksumSha256: CHECKSUM,
      status: 'pending',
      createdAt,
      updatedAt,
    });
    const record = dto as unknown as Record<string, unknown>;
    expect(record.objectKey).toBeUndefined();
    expect(record.version).toBeUndefined();
    expect(record.domainEvents).toBeUndefined();
  });

  it('never exposes the internal storage key in the presigned upload', () => {
    const upload: PresignedUpload = {
      key: 'tenants/tenant-a/projects/project-a/attachment-1',
      url: 'https://s3.example.com/signed',
      method: 'PUT',
      headers: { 'Content-Type': 'application/pdf' },
      expiresAt: '2026-03-01T00:00:00.000Z',
      fileName: 'report.pdf',
    };

    const dto = toPresignedUploadResponseDto(upload);

    expect(dto).toEqual({
      url: 'https://s3.example.com/signed',
      method: 'PUT',
      headers: { 'Content-Type': 'application/pdf' },
      expiresAt: '2026-03-01T00:00:00.000Z',
      fileName: 'report.pdf',
    });
    expect((dto as unknown as Record<string, unknown>).key).toBeUndefined();
  });
});
