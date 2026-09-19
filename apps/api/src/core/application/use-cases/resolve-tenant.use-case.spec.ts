import { Tenant } from '../../domain/tenant.entity';
import type { TenantRepository } from '../../application/ports/tenant.repository';
import { ResolveTenantUseCase } from './resolve-tenant.use-case';

describe('ResolveTenantUseCase', () => {
  const repo: TenantRepository = {
    findById: jest.fn(),
    findBySlug: jest.fn(),
    findByEmailDomain: jest.fn(),
    create: jest.fn(),
  };

  const useCase = new ResolveTenantUseCase(repo);

  const baseInput = {
    name: 'John Doe',
    slug: 'john',
    emailDomain: 'acme.com',
  };

  const tenant = (slug: string, emailDomain: string): Tenant =>
    Tenant.create({
      id: `tenant-${slug}`,
      name: 'John Doe',
      slug,
      emailDomain,
    });

  // Stubs findBySlug as a slug → emailDomain map: taken slugs return the
  // mapped tenant, free ones return null (the use case looks slugs up
  // several times: initial resolve + loop check + race re-read).
  const stubTakenSlugs = (taken: Record<string, string>): void => {
    (repo.findBySlug as jest.Mock).mockImplementation((slug: string) =>
      taken[slug] !== undefined ? tenant(slug, taken[slug] ?? '') : null,
    );
  };

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('crée un tenant quand le slug est libre (joinedExisting: false)', async () => {
    stubTakenSlugs({});
    (repo.create as jest.Mock).mockResolvedValue(tenant('john', 'acme.com'));

    const result = await useCase.execute(baseInput);

    expect(result).toEqual({ tenantId: 'tenant-john', joinedExisting: false });
    expect(repo.findByEmailDomain).toHaveBeenCalledWith('acme.com');
    expect(repo.findBySlug).toHaveBeenCalledWith('john');
    expect(repo.create).toHaveBeenCalledWith({
      name: 'John Doe',
      slug: 'john',
      emailDomain: 'acme.com',
    });
  });

  it('rejoint le tenant existant quand le slug ET le domaine correspondent', async () => {
    stubTakenSlugs({ john: 'acme.com' });

    const result = await useCase.execute(baseInput);

    expect(result).toEqual({ tenantId: 'tenant-john', joinedExisting: true });
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('rejoint par domaine quand un autre slug du même domaine est déjà pris', async () => {
    (repo.findByEmailDomain as jest.Mock).mockResolvedValue(
      tenant('john', 'acme.com'),
    );

    const result = await useCase.execute({ ...baseInput, slug: 'bob' });

    expect(result).toEqual({ tenantId: 'tenant-john', joinedExisting: true });
    expect(repo.findByEmailDomain).toHaveBeenCalledWith('acme.com');
    expect(repo.findBySlug).not.toHaveBeenCalled();
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('normalise le domaine brut (trim + minuscules) avant la jointure par domaine', async () => {
    (repo.findByEmailDomain as jest.Mock).mockResolvedValue(
      tenant('john', 'acme.com'),
    );

    const result = await useCase.execute({
      ...baseInput,
      emailDomain: ' Acme.COM ',
    });

    expect(result).toEqual({ tenantId: 'tenant-john', joinedExisting: true });
    expect(repo.findByEmailDomain).toHaveBeenCalledWith('acme.com');
    expect(repo.findByEmailDomain).not.toHaveBeenCalledWith(' Acme.COM ');
    expect(repo.findBySlug).not.toHaveBeenCalled();
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('ne rejoint jamais avec un domaine vide, même face à un tenant sans domaine', async () => {
    (repo.findBySlug as jest.Mock).mockImplementation((slug: string) =>
      slug === 'user'
        ? Tenant.create({
            id: 'tenant-anon',
            name: 'Anonymous',
            slug: 'user',
            emailDomain: null,
          })
        : null,
    );
    (repo.create as jest.Mock).mockResolvedValue(
      Tenant.create({
        id: 'tenant-user-2',
        name: 'Anonymous',
        slug: 'user-2',
        emailDomain: null,
      }),
    );

    const result = await useCase.execute({
      name: 'Anonymous',
      slug: 'user',
      emailDomain: '',
    });

    expect(result).toEqual({
      tenantId: 'tenant-user-2',
      joinedExisting: false,
    });
    expect(repo.findByEmailDomain).not.toHaveBeenCalled();
    expect(repo.findBySlug).toHaveBeenCalledWith('user');
    expect(repo.findBySlug).toHaveBeenCalledWith('user-2');
    expect(repo.create).toHaveBeenCalledWith({
      name: 'Anonymous',
      slug: 'user-2',
      emailDomain: null,
    });
  });

  it('ne rejoint pas un tenant d’un autre domaine : crée un slug suffixé', async () => {
    stubTakenSlugs({ john: 'gmail.com' });
    (repo.create as jest.Mock).mockResolvedValue(tenant('john-2', 'acme.com'));

    const result = await useCase.execute(baseInput);

    expect(result).toEqual({ tenantId: 'tenant-john-2', joinedExisting: false });
    expect(repo.findBySlug).toHaveBeenLastCalledWith('john-2');
    expect(repo.create).toHaveBeenCalledWith({
      name: 'John Doe',
      slug: 'john-2',
      emailDomain: 'acme.com',
    });
  });

  it('saute les slugs pris par d’autres domaines jusqu’au premier slug libre', async () => {
    stubTakenSlugs({ john: 'gmail.com', 'john-2': 'gmail.com' });
    (repo.create as jest.Mock).mockResolvedValue(tenant('john-3', 'acme.com'));

    const result = await useCase.execute(baseInput);

    expect(result).toEqual({ tenantId: 'tenant-john-3', joinedExisting: false });
    expect(repo.findBySlug).toHaveBeenLastCalledWith('john-3');
    expect(repo.create).toHaveBeenCalledWith({
      name: 'John Doe',
      slug: 'john-3',
      emailDomain: 'acme.com',
    });
  });

  it('gère la course : violation 23505 au premier create → retry sur slug-2', async () => {
    stubTakenSlugs({});
    (repo.create as jest.Mock)
      .mockRejectedValueOnce({ code: '23505' })
      .mockResolvedValueOnce(tenant('john-2', 'acme.com'));

    const result = await useCase.execute(baseInput);

    expect(result).toEqual({ tenantId: 'tenant-john-2', joinedExisting: false });
    const calls = (repo.create as jest.Mock).mock.calls;
    expect(calls[0]?.[0]).toMatchObject({ slug: 'john' });
    expect(calls[1]?.[0]).toMatchObject({
      slug: 'john-2',
      emailDomain: 'acme.com',
    });
  });

  it('course 23505 sur un slug : relit par domaine puis rejoint le tenant trouvé', async () => {
    (repo.findByEmailDomain as jest.Mock)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(tenant('john', 'acme.com'));
    (repo.findBySlug as jest.Mock).mockResolvedValue(null);
    (repo.create as jest.Mock).mockRejectedValue({ code: '23505' });

    const result = await useCase.execute(baseInput);

    expect(result).toEqual({ tenantId: 'tenant-john', joinedExisting: true });
    expect(repo.create).toHaveBeenCalledTimes(1);
    expect(repo.findByEmailDomain).toHaveBeenNthCalledWith(1, 'acme.com');
    expect(repo.findByEmailDomain).toHaveBeenNthCalledWith(2, 'acme.com');
  });

  it('laisse remonter les erreurs non liées à l’unicité', async () => {
    stubTakenSlugs({});
    (repo.create as jest.Mock).mockRejectedValue(new Error('db down'));

    await expect(useCase.execute(baseInput)).rejects.toThrow('db down');
  });

  it('abandonne par sécurité après épuisement des tentatives de suffixe', async () => {
    stubTakenSlugs({});
    (repo.create as jest.Mock).mockRejectedValue({ code: '23505' });

    await expect(useCase.execute(baseInput)).rejects.toBeDefined();
    expect((repo.create as jest.Mock).mock.calls.length).toBe(20);
  });
});