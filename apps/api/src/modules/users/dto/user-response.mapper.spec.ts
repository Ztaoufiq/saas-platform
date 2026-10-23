import { User } from '../../../core/domain/user.entity';
import { toUserResponseDto } from './user-response.mapper';

describe('toUserResponseDto', () => {
  it('exposes only public fields', () => {
    const user = User.create({
      id: 'user-1',
      tenantId: 'tenant-1',
      email: 'john@acme.com',
      displayName: 'John Doe',
      role: 'member' as any,
      version: 5,
      updatedAt: new Date(),
    });
    (user as any).pullDomainEvents = () => [];

    const dto = toUserResponseDto(user);

    expect(dto).toEqual({
      id: 'user-1',
      tenantId: 'tenant-1',
      email: 'john@acme.com',
      displayName: 'John Doe',
      role: 'member',
      createdAt: expect.any(Date),
    });
    expect((dto as any).version).toBeUndefined();
    expect((dto as any).updatedAt).toBeUndefined();
    expect((dto as any).domainEvents).toBeUndefined();
  });
});
