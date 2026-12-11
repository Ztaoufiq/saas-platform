import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { MAX_OBJECT_SIZE_BYTES } from '../../../core/application/ports/object-storage';
import { CreateProjectAttachmentDto } from './create-project-attachment.dto';
import { ListProjectAttachmentsQueryDto } from './list-project-attachments-query.dto';

const CHECKSUM = 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=';

const validPayload = {
  fileName: 'report.pdf',
  contentType: 'application/pdf',
  contentLength: 1234,
  checksumSha256: CHECKSUM,
};

async function validateCreate(payload: Record<string, unknown>) {
  return validate(plainToInstance(CreateProjectAttachmentDto, payload));
}

describe('CreateProjectAttachmentDto', () => {
  it('accepts a valid payload', async () => {
    await expect(validateCreate(validPayload)).resolves.toHaveLength(0);
  });

  it('rejects an empty file name', async () => {
    const errors = await validateCreate({ ...validPayload, fileName: '' });
    expect(errors.some((e) => e.property === 'fileName')).toBe(true);
  });

  it('rejects a file name longer than 255 chars', async () => {
    const errors = await validateCreate({
      ...validPayload,
      fileName: 'a'.repeat(256),
    });
    expect(errors.some((e) => e.property === 'fileName')).toBe(true);
  });

  it('rejects a content length above the maximum', async () => {
    const errors = await validateCreate({
      ...validPayload,
      contentLength: MAX_OBJECT_SIZE_BYTES + 1,
    });
    expect(errors.some((e) => e.property === 'contentLength')).toBe(true);
  });

  it('rejects a content length below 1', async () => {
    const errors = await validateCreate({ ...validPayload, contentLength: 0 });
    expect(errors.some((e) => e.property === 'contentLength')).toBe(true);
  });

  it('rejects a non base64 SHA-256 checksum', async () => {
    const errors = await validateCreate({
      ...validPayload,
      checksumSha256: 'not-a-checksum',
    });
    expect(errors.some((e) => e.property === 'checksumSha256')).toBe(true);
  });

  it('rejects a checksum with the wrong length', async () => {
    const errors = await validateCreate({
      ...validPayload,
      checksumSha256: 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQ=',
    });
    expect(errors.some((e) => e.property === 'checksumSha256')).toBe(true);
  });
});

describe('ListProjectAttachmentsQueryDto', () => {
  it('accepts an empty query and a valid cursor', async () => {
    await expect(
      validate(plainToInstance(ListProjectAttachmentsQueryDto, {})),
    ).resolves.toHaveLength(0);
    await expect(
      validate(
        plainToInstance(ListProjectAttachmentsQueryDto, {
          limit: 20,
          cursor: 'YWJjZA==',
        }),
      ),
    ).resolves.toHaveLength(0);
  });

  it('rejects an invalid limit and cursor', async () => {
    const errors = await validate(
      plainToInstance(ListProjectAttachmentsQueryDto, {
        limit: 101,
        cursor: 'invalid cursor!',
      }),
    );
    expect(errors.some((e) => e.property === 'limit')).toBe(true);
    expect(errors.some((e) => e.property === 'cursor')).toBe(true);
  });
});
