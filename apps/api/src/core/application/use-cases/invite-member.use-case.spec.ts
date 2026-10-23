import { User, UserRole } from '../../domain/user.entity';
import { ForbiddenError, NotFoundError } from '../../errors/domain-error';
import type { AuditGateway } from '../ports/audit-gateway';
import type { EmailQueue } from '../ports/email-queue';
import type { UserRepository } from '../ports/user.repository';
import { InviteMemberUseCase } from './invite-member.use-case';

describe('InviteMemberUseCase', () => {
  const repo: UserRepository = {
    findById: jest.fn(),
    findByEmail: jest.fn(),
    save: jest.fn(),
    countByTenant: jest.fn(),
    countOwnersByTenant: jest.fn(),
    list: jest.fn(),
    delete: jest.fn(),
  };
  const emailQueue: EmailQueue = { enqueue: jest.fn() };
  const auditGateway: AuditGateway = { emit: jest.fn() };

  const useCase = new InviteMemberUseCase(repo, emailQueue, auditGateway);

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

  it('envoie l’email d’invitation et émet l’audit quand l’acteur est owner', async () => {
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(owner)
      .mockResolvedValueOnce(member);

    const result = await useCase.execute({
      tenantId: 'tenant-a',
      actorId: owner.id,
      userId: member.id,
      invitedByEmail: owner.email,
    });

    expect(result).toBe(member);
    expect(repo.findById).toHaveBeenNthCalledWith(1, {
      tenantId: 'tenant-a',
      id: owner.id,
    });
    expect(repo.findById).toHaveBeenNthCalledWith(2, {
      tenantId: 'tenant-a',
      id: member.id,
    });
    expect(emailQueue.enqueue).toHaveBeenCalledWith({
      to: member.email,
      subject: 'Invitation — SaaS Plateforme',
      text: expect.stringContaining(member.displayName) as string,
    });
    expect(auditGateway.emit).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      actorId: owner.id,
      action: 'INVITE',
      resource: 'user',
      payload: { targetId: member.id, to: member.email },
    });
  });

  it('envoie l’email d’invitation quand l’acteur est admin', async () => {
    (repo.findById as jest.Mock)
      .mockResolvedValueOnce(admin)
      .mockResolvedValueOnce(member);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: admin.id,
        userId: member.id,
        invitedByEmail: admin.email,
      }),
    ).resolves.toBe(member);
    expect(emailQueue.enqueue).toHaveBeenCalledTimes(1);
    expect(auditGateway.emit).toHaveBeenCalledTimes(1);
  });

  it('lève ForbiddenError si l’acteur est introuvable', async () => {
    (repo.findById as jest.Mock).mockResolvedValue(null);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: 'inconnu',
        userId: member.id,
        invitedByEmail: owner.email,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(emailQueue.enqueue).not.toHaveBeenCalled();
    expect(auditGateway.emit).not.toHaveBeenCalled();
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
        invitedByEmail: member.email,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(emailQueue.enqueue).not.toHaveBeenCalled();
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
        invitedByEmail: owner.email,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(emailQueue.enqueue).not.toHaveBeenCalled();
    expect(auditGateway.emit).not.toHaveBeenCalled();
  });

  it('lève ForbiddenError si l’acteur tente de s’inviter lui-même', async () => {
    (repo.findById as jest.Mock).mockResolvedValue(owner);

    await expect(
      useCase.execute({
        tenantId: 'tenant-a',
        actorId: owner.id,
        userId: owner.id,
        invitedByEmail: owner.email,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(emailQueue.enqueue).not.toHaveBeenCalled();
    expect(auditGateway.emit).not.toHaveBeenCalled();
  });
});
