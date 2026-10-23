import { User, UserRole } from '../../core/domain/user.entity';
import type { AuthenticatedUser } from '../../infra/auth/current-user.decorator';
import type { InviteMemberUseCase } from '../../core/application/use-cases/invite-member.use-case';
import type { ListUsersUseCase } from '../../core/application/use-cases/list-users.use-case';
import type { RemoveUserUseCase } from '../../core/application/use-cases/remove-user.use-case';
import type { UpdateUserRoleUseCase } from '../../core/application/use-cases/update-user-role.use-case';
import { UsersController } from './users.controller';

const USER_ID = '00000000-0000-4000-8000-000000000001';
const TENANT_ID = '00000000-0000-4000-8000-0000000000aa';

const actor: AuthenticatedUser = {
  id: '00000000-0000-4000-8000-000000000002',
  tenantId: TENANT_ID,
  email: 'owner@acme.test',
  role: 'owner',
};

function expectNoInternalFields(body: Record<string, unknown>): void {
  expect(body).not.toHaveProperty('version');
  expect(body).not.toHaveProperty('updatedAt');
  expect(body).not.toHaveProperty('domainEvents');
}

describe('UsersController', () => {
  const listUsers = { execute: jest.fn() };
  const updateUserRole = { execute: jest.fn() };
  const removeUser = { execute: jest.fn() };
  const inviteMember = { execute: jest.fn() };

  const controller = new UsersController(
    listUsers as unknown as ListUsersUseCase,
    updateUserRole as unknown as UpdateUserRoleUseCase,
    removeUser as unknown as RemoveUserUseCase,
    inviteMember as unknown as InviteMemberUseCase,
  );

  const user = User.create({
    id: USER_ID,
    tenantId: TENANT_ID,
    email: 'member@acme.test',
    displayName: 'Member',
    role: UserRole.Member,
    version: 3,
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('liste avec la limite par défaut (20) et projette les utilisateurs', async () => {
    listUsers.execute.mockResolvedValue({
      items: [user],
      nextCursor: 'next',
    });

    const result = await controller.list(actor, {} as never);

    expect(listUsers.execute).toHaveBeenCalledWith({
      tenantId: TENANT_ID,
      limit: 20,
      cursor: null,
    });
    expect(result.nextCursor).toBe('next');
    expect(result.items).toHaveLength(1);
    expectNoInternalFields(
      result.items[0] as unknown as Record<string, unknown>,
    );
  });

  it('projette la réponse PATCH sans exposer les champs internes', async () => {
    updateUserRole.execute.mockResolvedValue(user);

    const result = await controller.updateRole(
      USER_ID,
      { role: UserRole.Admin },
      actor,
    );

    expect(updateUserRole.execute).toHaveBeenCalledWith({
      tenantId: TENANT_ID,
      actorId: actor.id,
      userId: USER_ID,
      role: UserRole.Admin,
    });
    expectNoInternalFields(result as unknown as Record<string, unknown>);
  });

  it('projette la réponse d’invitation sans exposer les champs internes', async () => {
    inviteMember.execute.mockResolvedValue(user);

    const result = await controller.invite(USER_ID, actor);

    expect(inviteMember.execute).toHaveBeenCalledWith({
      tenantId: TENANT_ID,
      actorId: actor.id,
      userId: USER_ID,
      invitedByEmail: actor.email,
    });
    expectNoInternalFields(result as unknown as Record<string, unknown>);
  });

  it('délègue la suppression au use case', async () => {
    removeUser.execute.mockResolvedValue(undefined);

    await controller.remove(USER_ID, actor);

    expect(removeUser.execute).toHaveBeenCalledWith({
      tenantId: TENANT_ID,
      actorId: actor.id,
      userId: USER_ID,
    });
  });
});
