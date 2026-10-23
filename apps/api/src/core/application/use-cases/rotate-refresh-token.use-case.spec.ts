import type {
  RefreshTokenPayloadData,
  RefreshTokenStore,
} from '../ports/refresh-token.store';
import type { UserRepository } from '../ports/user.repository';
import { User, UserRole } from '../../domain/user.entity';
import { InvalidRefreshTokenError } from '../../errors/domain-error';
import { RotateRefreshTokenUseCase } from './rotate-refresh-token.use-case';

describe('RotateRefreshTokenUseCase', () => {
  const store = {
    save: jest.fn(),
    consume: jest.fn(),
    revoke: jest.fn(),
  };
  const userRepository: any = {
    findById: jest.fn(),
    findByEmail: jest.fn(),
    save: jest.fn(),
    countByTenant: jest.fn(),
    countOwnersByTenant: jest.fn(),
    list: jest.fn(),
    delete: jest.fn(),
  };

  let useCase: RotateRefreshTokenUseCase;

  beforeEach(() => {
    jest.clearAllMocks();
    useCase = new RotateRefreshTokenUseCase(store as any, userRepository as any);
  });

  const storedData: RefreshTokenPayloadData = {
    userId: 'user-1',
    tenantId: 'tenant-1',
  };

  const makeUser = (overrides?: Partial<{ id: string; tenantId: string; role: UserRole }>) =>
    User.create({
      id: overrides?.id ?? 'user-1',
      tenantId: overrides?.tenantId ?? 'tenant-1',
      email: 'john@acme.com',
      displayName: 'John Doe',
      role: overrides?.role ?? UserRole.Member,
    });

  beforeEach(() => {
    jest.clearAllMocks();
    useCase = new RotateRefreshTokenUseCase(
      store as RefreshTokenStore,
      userRepository as UserRepository,
    );
  });

  it('consomme le token brut et recharge les claims frais de l’utilisateur', async () => {
    store.consume.mockResolvedValue(storedData);
    // Le rôle a changé depuis l'émission du token : la rotation doit
    // renvoyer les claims à jour.
    userRepository.findById.mockResolvedValue(
      makeUser({ role: UserRole.Admin }),
    );

    await expect(
      useCase.execute({ refreshToken: 'raw-token' }),
    ).resolves.toEqual({
      user: {
        id: 'user-1',
        tenantId: 'tenant-1',
        email: 'john@acme.com',
        role: 'admin',
      },
      tenantId: 'tenant-1',
    });

    expect(store.consume).toHaveBeenCalledWith('raw-token');
    expect(userRepository.findById).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
      id: 'user-1',
    });
    expect(store.revoke).not.toHaveBeenCalled();
  });

  it('lève InvalidRefreshTokenError pour un token inconnu ou déjà consommé', async () => {
    store.consume.mockResolvedValue(null);

    await expect(useCase.execute({ refreshToken: 'raw-token' })).rejects.toBeInstanceOf(
      InvalidRefreshTokenError,
    );
    expect(userRepository.findById).not.toHaveBeenCalled();
  });

  it('lève InvalidRefreshTokenError et révoque quand l’utilisateur est introuvable', async () => {
    store.consume.mockResolvedValue(storedData);
    userRepository.findById.mockResolvedValue(null);

    await expect(useCase.execute({ refreshToken: 'raw-token' })).rejects.toBeInstanceOf(
      InvalidRefreshTokenError,
    );
    expect(store.revoke).toHaveBeenCalledTimes(1);
    expect(store.revoke).toHaveBeenCalledWith('raw-token');
  });

  it('révoque silencieusement en cas de mismatch de tenant (isolation)', async () => {
    store.consume.mockResolvedValue({
      userId: 'user-1',
      tenantId: 'tenant-attacker-controlled',
    });
    userRepository.findById.mockResolvedValue(makeUser());

    await expect(useCase.execute({ refreshToken: 'raw-token' })).rejects.toThrow(
      InvalidRefreshTokenError,
    );
    expect(store.revoke).toHaveBeenCalledTimes(1);
    expect(store.revoke).toHaveBeenCalledWith('raw-token');
  });
});
