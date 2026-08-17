import type { UserRepository } from '../ports/user.repository';
import type { AuditGateway } from '../ports/audit-gateway';
import { User, UserRole } from '../../domain/user.entity';
import { ForbiddenError, NotFoundError } from '../../errors/domain-error';
import { UpdateUserRoleUseCase } from './update-user-role.use-case';

describe('UpdateUserRoleUseCase', () => {
  const repo: UserRepository = {
    findById: jest.fn(),
    findByEmail: jest.fn(),
    create: jest.fn(),
    countByTenant: jest.fn(),
    list: jest.fn(),
    updateRole: jest.fn(),
    delete: jest.fn(),
  };
  const auditGateway: AuditGateway = { emit: jest.fn() };

  const useCase = new UpdateUserRoleUseCase(repo, auditGateway);

  const owner = User.create({
    id: 'owner-1',
    tenantId: 'tenant-a',
    email: 'owner@acme.test',
    displayName: 'Owner',
    role: UserRole.Owner,
  });
  const admin = User.create({
    id: 'admin-1',
    tenantId: 'tenant-a',
    email: 'admin@acme.test',
    displayName: 'Admin',
    role: UserRole.Admin,
  });
  const member = User.create({
    id: 'member-1',
    tenantId: 'tenant-a',
    email: 'member@acme.test',
    displayName: 'Member',
    role: UserRole.Member,
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('re-lit l’acteur depuis le repository puis modifie le rôle d’un membre quand l’acteur est owner', async () => {
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(owner)
      .mockResolvedValueOnce(member);
    const updated = User.create({
      id: member.id,
      tenantId: member.tenantId,
      email: member.email,
      displayName: member.displayName,
      role: UserRole.Admin,
    });
    (repo.updateRole as jest.Mock).mockResolvedValue(updated);

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      actorId: owner.id,
      userId: member.id,
      role: UserRole.Admin,
    });

    expect(result).toBe(updated);
    expect(repo.findById).toHaveBeenNthCalledWith(1, {
      tenantId: 'tenant-a',
      id: owner.id,
    });
    expect(repo.findById).toHaveBeenNthCalledWith(2, {
      tenantId: 'tenant-a',
      id: member.id,
    });
    expect(repo.updateRole).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      id: member.id,
      role: UserRole.Admin,
    });
    expect(auditGateway.emit).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      actorId: owner.id,
      action: 'UPDATE_ROLE',
      resource: 'user',
      payload: { targetId: member.id, role: UserRole.Admin },
    });
  });

  it('modifie le rôle d’un membre quand l’acteur est admin', async () => {
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(admin)
      .mockResolvedValueOnce(member);
    (repo.updateRole as jest.Mock).mockResolvedValue(member);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: admin.id,
        userId: member.id,
        role: UserRole.Member,
      }),
    ).resolves.toBe(member);
  });

  it('lève ForbiddenError si l’acteur est introuvable', async () => {
    (repo.findById as jest.Mock).mockResolvedValue(null);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: 'inconnu',
        userId: member.id,
        role: UserRole.Admin,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(repo.updateRole).not.toHaveBeenCalled();
  });

  it('lève ForbiddenError si l’acteur n’est ni owner ni admin', async () => {
    (repo.findById as jest.Mock).mockResolvedValue(member);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: member.id,
        userId: member.id,
        role: UserRole.Admin,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(repo.findById).toHaveBeenCalledTimes(1);
    expect(repo.updateRole).not.toHaveBeenCalled();
  });

  it('lève NotFoundError si la cible est introuvable dans le tenant', async () => {
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(owner)
      .mockResolvedValueOnce(null);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: owner.id,
        userId: 'inconnu',
        role: UserRole.Admin,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(repo.updateRole).not.toHaveBeenCalled();
  });

  it('lève ForbiddenError si l’acteur modifie son propre rôle', async () => {
    (repo.findById as jest.Mock).mockResolvedValue(owner);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: owner.id,
        userId: owner.id,
        role: UserRole.Member,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(repo.findById).toHaveBeenCalledTimes(1);
    expect(repo.updateRole).not.toHaveBeenCalled();
  });

  it('lève ForbiddenError si un admin modifie un owner', async () => {
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(admin)
      .mockResolvedValueOnce(owner);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: admin.id,
        userId: owner.id,
        role: UserRole.Member,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(repo.updateRole).not.toHaveBeenCalled();
  });

  it('lève ForbiddenError si un admin attribue le rôle owner à un membre', async () => {
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(admin)
      .mockResolvedValueOnce(member);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: admin.id,
        userId: member.id,
        role: UserRole.Owner,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(repo.updateRole).not.toHaveBeenCalled();
  });

  it('lève NotFoundError si updateRole retourne null', async () => {
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(owner)
      .mockResolvedValueOnce(member);
    (repo.updateRole as jest.Mock).mockResolvedValue(null);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: owner.id,
        userId: member.id,
        role: UserRole.Admin,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(repo.updateRole).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      id: member.id,
      role: UserRole.Admin,
    });
  });
});
