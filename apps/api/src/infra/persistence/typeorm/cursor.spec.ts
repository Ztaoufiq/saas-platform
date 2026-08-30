import { BadRequestException } from '@nestjs/common';
import { decodeCursor, encodeCursor } from './cursor';

describe('cursor (shared cursor codec)', () => {
  const payload = {
    createdAt: '2026-01-15T10:30:00.000Z',
    id: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
  };

  it('round-trips an encoded payload', () => {
    const encoded = encodeCursor(payload);
    expect(decodeCursor(encoded)).toEqual(payload);
  });

  it('rejects a cursor that does not decode to valid JSON (400)', () => {
    expect(() => decodeCursor(Buffer.from('{invalid json').toString('base64url'))).toThrow(
      BadRequestException,
    );
  });

  it('rejects a cursor whose payload is not an object (400)', () => {
    expect(() => decodeCursor(Buffer.from('"just a string"').toString('base64url'))).toThrow(
      BadRequestException,
    );
  });

  it('rejects a payload with a missing id (400)', () => {
    const encoded = Buffer.from(JSON.stringify({ createdAt: payload.createdAt })).toString(
      'base64url',
    );
    expect(() => decodeCursor(encoded)).toThrow(BadRequestException);
  });

  it('rejects a payload with an empty id (400)', () => {
    const encoded = Buffer.from(
      JSON.stringify({ createdAt: payload.createdAt, id: '' }),
    ).toString('base64url');
    expect(() => decodeCursor(encoded)).toThrow(BadRequestException);
  });

  it('rejects a payload with an unparseable createdAt (400)', () => {
    const encoded = Buffer.from(
      JSON.stringify({ createdAt: 'not-a-date', id: payload.id }),
    ).toString('base64url');
    expect(() => decodeCursor(encoded)).toThrow(BadRequestException);
  });

  it('accepts a padded standard base64 input (tolerant decoding)', () => {
    const padded = Buffer.from(JSON.stringify(payload)).toString('base64');
    expect(decodeCursor(padded)).toEqual(payload);
  });
});