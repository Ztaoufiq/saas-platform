import type { UserRepository } from '../ports/user.repository';
import type { AuditGateway } from '../ports/audit-gateway';
import { User, UserRole } from '../../domain/user.entity';
import { ForbiddenError, NotFoundError } from '../../errors/domain-error';
import { UpdateUserRoleUseCase } from './update-user-role.use-case';

describe('UpdateUserRoleUseCase', () => {
  const repo: UserRepository = {
    findById: jest.fn(),
    findByEmail: jest.fn(),
    save: jest.fn(),
    countByTenant: jest.fn(),
    countOwnersByTenant: jest.fn(),
    list: jest.fn(),
    delete: jest.fn(),
  };
  const auditGateway: AuditGateway = { emit: jest.fn() };

  const useCase = new UpdateUserRoleUseCase(repo, auditGateway);

  let owner: User;
  let admin: User;
  let member: User;

  beforeEach(() => {
    jest.clearAllMocks();
    // Fresh fixtures per test: changeRoleBy mutates the target in place.
    owner = User.create({
      id: 'owner-1',
      tenantId: 'tenant-a',
      email: 'owner@acme.test',
      displayName: 'Owner',
      role: UserRole.Owner,
    });
    admin = User.create({
      id: 'admin-1',
      tenantId: 'tenant-a',
      email: 'admin@acme.test',
      displayName: 'Admin',
      role: UserRole.Admin,
    });
    member = User.create({
      id: 'member-1',
      tenantId: 'tenant-a',
      email: 'member@acme.test',
      displayName: 'Member',
      role: UserRole.Member,
    });
  });

  it('re-lit l’acteur depuis le repository puis modifie le rôle d’un membre quand l’acteur est owner', async () => {
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(owner)
      .mockResolvedValueOnce(member);
    (repo.save as jest.Mock).mockImplementation(async (u) => u);

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      actorId: owner.id,
      userId: member.id,
      role: UserRole.Admin,
    });

    expect(result.role).toBe(UserRole.Admin);
    expect(repo.findById).toHaveBeenNthCalledWith(1, {
      tenantId: 'tenant-a',
      id: owner.id,
    });
    expect(repo.findById).toHaveBeenNthCalledWith(2, {
      tenantId: 'tenant-a',
      id: member.id,
    });
    expect(repo.save).toHaveBeenCalled();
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
    (repo.save as jest.Mock).mockImplementation(async (u) => u);

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      actorId: admin.id,
      userId: member.id,
      role: UserRole.Admin,
    });

    expect(result.role).toBe(UserRole.Admin);
    expect(repo.save).toHaveBeenCalledTimes(1);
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
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('lève ForbiddenError si l’acteur n’est ni owner ni admin', async () => {
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(member)
      .mockResolvedValueOnce(member);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: member.id,
        userId: member.id,
        role: UserRole.Admin,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(repo.save).not.toHaveBeenCalled();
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
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('lève ForbiddenError si l’acteur modifie son propre rôle', async () => {
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(owner)
      .mockResolvedValueOnce(owner);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: owner.id,
        userId: owner.id,
        role: UserRole.Member,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(repo.save).not.toHaveBeenCalled();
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
    expect(repo.save).not.toHaveBeenCalled();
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
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('refuse de rétrograder le dernier owner du tenant', async () => {
    const otherOwner = User.create({
      id: 'owner-2',
      tenantId: 'tenant-a',
      email: 'owner2@acme.test',
      displayName: 'Owner 2',
      role: UserRole.Owner,
    });
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(owner)
      .mockResolvedValueOnce(otherOwner);
    (repo.countOwnersByTenant as jest.Mock).mockResolvedValue(1);

    const promise = useCase.execute({
      tenantId: 'tenant-a',
      actorId: owner.id,
      userId: otherOwner.id,
      role: UserRole.Member,
    });

    await expect(promise).rejects.toBeInstanceOf(ForbiddenError);
    await expect(promise).rejects.toThrow(
      'Impossible de retirer le dernier owner du tenant',
    );
    expect(repo.countOwnersByTenant).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
    });
    expect(repo.save).not.toHaveBeenCalled();
    expect(auditGateway.emit).not.toHaveBeenCalled();
  });

  it('autorise la rétrogradation d’un owner quand un autre owner subsiste', async () => {
    const otherOwner = User.create({
      id: 'owner-2',
      tenantId: 'tenant-a',
      email: 'owner2@acme.test',
      displayName: 'Owner 2',
      role: UserRole.Owner,
    });
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(owner)
      .mockResolvedValueOnce(otherOwner);
    (repo.countOwnersByTenant as jest.Mock).mockResolvedValue(2);
    (repo.save as jest.Mock).mockImplementation(async (u) => u);

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      actorId: owner.id,
      userId: otherOwner.id,
      role: UserRole.Admin,
    });

    expect(result.role).toBe(UserRole.Admin);
    expect(repo.countOwnersByTenant).toHaveBeenCalledTimes(1);
    expect(repo.save).toHaveBeenCalledTimes(1);
  });

  it('ne compte pas les owners quand la cible n’est pas owner', async () => {
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(owner)
      .mockResolvedValueOnce(member);
    (repo.save as jest.Mock).mockImplementation(async (u) => u);

    await useCase.execute({
      tenantId: 'tenant-a',
      actorId: owner.id,
      userId: member.id,
      role: UserRole.Admin,
    });

    expect(repo.countOwnersByTenant).not.toHaveBeenCalled();
  });

  it('est idempotent : même rôle → aucun save mais audit conservé', async () => {
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(owner)
      .mockResolvedValueOnce(member);

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      actorId: owner.id,
      userId: member.id,
      role: UserRole.Member,
    });

    expect(result).toBe(member);
    expect(repo.save).not.toHaveBeenCalled();
    expect(auditGateway.emit).toHaveBeenCalledTimes(1);
  });

  it('propage NotFoundError si la persistance ne retrouve plus la cible', async () => {
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(owner)
      .mockResolvedValueOnce(member);
    (repo.save as jest.Mock).mockRejectedValue(
      new NotFoundError('User', member.id),
    );

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: owner.id,
        userId: member.id,
        role: UserRole.Admin,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(repo.save).toHaveBeenCalled();
  });
});
