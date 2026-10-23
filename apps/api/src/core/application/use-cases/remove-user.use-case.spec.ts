import type { UserRepository } from '../ports/user.repository';
import type { AuditGateway } from '../ports/audit-gateway';
import { User, UserRole } from '../../domain/user.entity';
import { ForbiddenError, NotFoundError } from '../../errors/domain-error';
import { RemoveUserUseCase } from './remove-user.use-case';

describe('RemoveUserUseCase', () => {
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

  const useCase = new RemoveUserUseCase(repo, auditGateway);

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

  it('re-lit l’acteur depuis le repository puis retire un membre quand l’acteur est owner', async () => {
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(owner)
      .mockResolvedValueOnce(member);

    await useCase.execute({
      tenantId: 'tenant-a',
      actorId: owner.id,
      userId: member.id,
    });

    expect(repo.findById).toHaveBeenNthCalledWith(1, {
      tenantId: 'tenant-a',
      id: owner.id,
    });
    expect(repo.findById).toHaveBeenNthCalledWith(2, {
      tenantId: 'tenant-a',
      id: member.id,
    });
    expect(repo.delete).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      id: member.id,
    });
    expect(auditGateway.emit).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      actorId: owner.id,
      action: 'REMOVE',
      resource: 'user',
      payload: { targetId: member.id },
    });
  });

  it('retire un membre quand l’acteur est admin', async () => {
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(admin)
      .mockResolvedValueOnce(member);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: admin.id,
        userId: member.id,
      }),
    ).resolves.toBeUndefined();
  });

  it('lève ForbiddenError si l’acteur est introuvable', async () => {
    (repo.findById as jest.Mock).mockResolvedValue(null);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: 'inconnu',
        userId: member.id,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(repo.delete).not.toHaveBeenCalled();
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
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(repo.delete).not.toHaveBeenCalled();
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
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(repo.delete).not.toHaveBeenCalled();
  });

  it('lève ForbiddenError si l’acteur tente de se retirer lui-même', async () => {
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(owner)
      .mockResolvedValueOnce(owner);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: owner.id,
        userId: owner.id,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(repo.delete).not.toHaveBeenCalled();
  });

  it('refuse de retirer le dernier owner du tenant', async () => {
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
    });

    await expect(promise).rejects.toBeInstanceOf(ForbiddenError);
    await expect(promise).rejects.toThrow(
      'Impossible de retirer le dernier owner du tenant',
    );
    expect(repo.countOwnersByTenant).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
    });
    expect(repo.delete).not.toHaveBeenCalled();
    expect(auditGateway.emit).not.toHaveBeenCalled();
  });

  it('autorise le retrait d’un owner quand un autre owner subsiste', async () => {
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

    await useCase.execute({
      tenantId: 'tenant-a',
      actorId: owner.id,
      userId: otherOwner.id,
    });

    expect(repo.countOwnersByTenant).toHaveBeenCalledTimes(1);
    expect(repo.delete).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      id: otherOwner.id,
    });
  });

  it('ne compte pas les owners quand la cible n’est pas owner', async () => {
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(owner)
      .mockResolvedValueOnce(member);

    await useCase.execute({
      tenantId: 'tenant-a',
      actorId: owner.id,
      userId: member.id,
    });

    expect(repo.countOwnersByTenant).not.toHaveBeenCalled();
    expect(repo.delete).toHaveBeenCalledTimes(1);
  });

  it('lève ForbiddenError si un admin retire un owner', async () => {
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(admin)
      .mockResolvedValueOnce(owner);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: admin.id,
        userId: owner.id,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(repo.delete).not.toHaveBeenCalled();
  });
});
