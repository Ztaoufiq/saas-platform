import { Tenant } from '../../domain/tenant.entity';
import type { TenantRepository } from '../../application/ports/tenant.repository';
import { ResolveTenantUseCase } from './resolve-tenant.use-case';

describe('ResolveTenantUseCase', () => {
  const repo: TenantRepository = {
    findById: jest.fn(),
    findBySlug: jest.fn(),
    findByEmailDomain: jest.fn(),
    save: jest.fn(),
  };

  const useCase = new ResolveTenantUseCase(repo);

  const baseInput = {
    name: 'John Doe',
    slug: 'john',
    emailDomain: 'acme.com',
  };

  const tenant = (slug: string, emailDomain: string | null): Tenant =>
    Tenant.create({
      id: `tenant-${slug}`,
      name: 'John Doe',
      slug,
      emailDomain,
    });

  // Stubs findBySlug as a slug → emailDomain map: taken slugs return the
  // mapped tenant, free ones return null (the use case looks slugs up
  // several times: initial resolve + loop check + race re-read).
  const stubTakenSlugs = (taken: Record<string, string | null>): void => {
    (repo.findBySlug as jest.Mock).mockImplementation((slug: string) =>
      slug in taken ? tenant(slug, taken[slug] ?? null) : null,
    );
  };

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('crée un tenant quand le slug est libre (joinedExisting: false)', async () => {
    stubTakenSlugs({});
    (repo.save as jest.Mock).mockResolvedValue(tenant('john', 'acme.com'));

    const result = await useCase.execute(baseInput);

    expect(result).toEqual({ tenantId: 'tenant-john', joinedExisting: false });
    expect(repo.findByEmailDomain).toHaveBeenCalledWith('acme.com');
    expect(repo.findBySlug).toHaveBeenCalledWith('john');
    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'John Doe',
        slug: 'john',
        emailDomain: 'acme.com',
      }),
    );
  });

  it('rejoint le tenant existant quand le slug ET le domaine correspondent', async () => {
    stubTakenSlugs({ john: 'acme.com' });

    const result = await useCase.execute(baseInput);

    expect(result).toEqual({ tenantId: 'tenant-john', joinedExisting: true });
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('rejoint par domaine quand un autre slug du même domaine est déjà pris', async () => {
    (repo.findByEmailDomain as jest.Mock).mockResolvedValue(
      tenant('john', 'acme.com'),
    );

    const result = await useCase.execute({ ...baseInput, slug: 'bob' });

    expect(result).toEqual({ tenantId: 'tenant-john', joinedExisting: true });
    expect(repo.findByEmailDomain).toHaveBeenCalledWith('acme.com');
    expect(repo.findBySlug).not.toHaveBeenCalled();
    expect(repo.save).not.toHaveBeenCalled();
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
    expect(repo.save).not.toHaveBeenCalled();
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
    (repo.save as jest.Mock).mockResolvedValue(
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
    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Anonymous',
        slug: 'user-2',
        emailDomain: null,
      }),
    );
  });

  it('ne rejoint pas un tenant d’un autre domaine : crée un slug suffixé', async () => {
    stubTakenSlugs({ john: 'gmail.com' });
    (repo.save as jest.Mock).mockResolvedValue(tenant('john-2', 'acme.com'));

    const result = await useCase.execute(baseInput);

    expect(result).toEqual({ tenantId: 'tenant-john-2', joinedExisting: false });
    expect(repo.findBySlug).toHaveBeenLastCalledWith('john-2');
    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'John Doe',
        slug: 'john-2',
        emailDomain: 'acme.com',
      }),
    );
  });

  it('saute les slugs pris par d’autres domaines jusqu’au premier slug libre', async () => {
    stubTakenSlugs({ john: 'gmail.com', 'john-2': 'gmail.com' });
    (repo.save as jest.Mock).mockResolvedValue(tenant('john-3', 'acme.com'));

    const result = await useCase.execute(baseInput);

    expect(result).toEqual({ tenantId: 'tenant-john-3', joinedExisting: false });
    expect(repo.findBySlug).toHaveBeenLastCalledWith('john-3');
    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'John Doe',
        slug: 'john-3',
        emailDomain: 'acme.com',
      }),
    );
  });

  it('gère la course : violation 23505 au premier save → retry sur slug-2', async () => {
    stubTakenSlugs({});
    (repo.save as jest.Mock)
      .mockRejectedValueOnce({ code: '23505' })
      .mockResolvedValueOnce(tenant('john-2', 'acme.com'));

    const result = await useCase.execute(baseInput);

    expect(result).toEqual({ tenantId: 'tenant-john-2', joinedExisting: false });
    const calls = (repo.save as jest.Mock).mock.calls;
    expect(calls[0]?.[0]).toMatchObject({ slug: 'john' });
    expect(calls[1]?.[0]).toMatchObject({
      slug: 'john-2',
      emailDomain: 'acme.com',
    });
  });

  it('course 23505 avec match domaine : rejoint sans relecture slug après conflit (parité `??` pré-migration)', async () => {
    (repo.findByEmailDomain as jest.Mock)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(tenant('john', 'acme.com'));
    (repo.findBySlug as jest.Mock).mockResolvedValue(null);

    let slugCallsAtConflict = 0;
    (repo.save as jest.Mock).mockImplementation(async () => {
      slugCallsAtConflict = (repo.findBySlug as jest.Mock).mock.calls.length;
      throw { code: '23505' };
    });

    const result = await useCase.execute(baseInput);

    expect(result).toEqual({ tenantId: 'tenant-john', joinedExisting: true });
    expect(repo.save).toHaveBeenCalledTimes(1);
    expect(repo.findByEmailDomain).toHaveBeenNthCalledWith(1, 'acme.com');
    expect(repo.findByEmailDomain).toHaveBeenNthCalledWith(2, 'acme.com');
    // One pre-loop slug probe (domain lookup was empty) + one loop clash
    // check. No extra call afterwards: the domain hit short-circuits the
    // slug re-read exactly like `findByEmailDomain(d) ?? findBySlug(...)`.
    expect(slugCallsAtConflict).toBe(2);
    expect(repo.findBySlug).toHaveBeenCalledTimes(slugCallsAtConflict);
  });

  it('relance un ConflictError sans cause 23505 au lieu de le traiter comme une course', async () => {
    stubTakenSlugs({});
    (repo.save as jest.Mock).mockRejectedValue({ code: 'Tenant.CONFLICT' });

    await expect(useCase.execute(baseInput)).rejects.toMatchObject({
      code: 'Tenant.CONFLICT',
    });
    expect(repo.save).toHaveBeenCalledTimes(1);
  });

  it('détecte la course quand le repository encapsule 23505 dans un ConflictError', async () => {
    stubTakenSlugs({});
    (repo.findByEmailDomain as jest.Mock)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(tenant('john', 'acme.com'));
    (repo.save as jest.Mock).mockRejectedValue({
      code: 'Tenant.CONFLICT',
      cause: { code: '23505' },
    });

    const result = await useCase.execute(baseInput);

    expect(result).toEqual({ tenantId: 'tenant-john', joinedExisting: true });
    expect(repo.save).toHaveBeenCalledTimes(1);
  });

  it('probe tous les suffixes jusqu’à slug-20 (borne incluse) quand les 19 premiers sont pris', async () => {
    // john (attempt 0) ... john-19 (attempt 18) are taken by another domain;
    // john-20 (attempt 19) is the last free candidate.
    const taken: Record<string, string> = { john: 'gmail.com' };
    for (let n = 2; n <= 19; n++) {
      taken[`john-${n}`] = 'gmail.com';
    }
    stubTakenSlugs(taken);
    (repo.save as jest.Mock).mockResolvedValue(tenant('john-20', 'acme.com'));

    const result = await useCase.execute(baseInput);

    expect(result).toEqual({ tenantId: 'tenant-john-20', joinedExisting: false });
    expect(repo.findBySlug).toHaveBeenLastCalledWith('john-20');
    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({ slug: 'john-20', emailDomain: 'acme.com' }),
    );
  });

  it('course 23505 : relecture par slug (domaine vide) → rejoint le tenant inséré par le concurrent', async () => {
    (repo.findByEmailDomain as jest.Mock).mockResolvedValue(null);
    (repo.findBySlug as jest.Mock)
      .mockResolvedValueOnce(null) // pre-loop slug decision (free)
      .mockResolvedValueOnce(null) // loop clash check for 'john'
      .mockResolvedValueOnce(tenant('john', 'acme.com')); // race re-read by slug
    (repo.save as jest.Mock).mockRejectedValueOnce({ code: '23505' });

    const result = await useCase.execute(baseInput);

    expect(result).toEqual({ tenantId: 'tenant-john', joinedExisting: true });
    expect(repo.save).toHaveBeenCalledTimes(1);
    // The domain re-read was empty, so the `?? findBySlug(candidate)` fallback
    // is exercised exactly like the pre-migration chain (SEC-1 parity).
    expect(repo.findBySlug).toHaveBeenCalledTimes(3);
  });

  it('course 23505 : relecture par slug d’un autre domaine → retry sur slug-2', async () => {
    let johnLookups = 0;
    (repo.findBySlug as jest.Mock).mockImplementation((slug: string) => {
      if (slug === 'john') {
        johnLookups += 1;
        // pre-loop probe + loop clash check are free; the race re-read finds
        // the concurrent tenant carved on a different domain.
        return johnLookups >= 3 ? tenant('john', 'gmail.com') : null;
      }
      return null; // john-2 is free
    });
    (repo.findByEmailDomain as jest.Mock).mockResolvedValue(null);
    (repo.save as jest.Mock)
      .mockRejectedValueOnce({ code: '23505' })
      .mockResolvedValueOnce(tenant('john-2', 'acme.com'));

    const result = await useCase.execute(baseInput);

    expect(result).toEqual({ tenantId: 'tenant-john-2', joinedExisting: false });
    const calls = (repo.save as jest.Mock).mock.calls;
    expect(calls[0]?.[0]).toMatchObject({ slug: 'john' });
    expect(calls[1]?.[0]).toMatchObject({
      slug: 'john-2',
      emailDomain: 'acme.com',
    });
  });

  it('laisse remonter les erreurs non liées à l’unicité', async () => {
    stubTakenSlugs({});
    (repo.save as jest.Mock).mockRejectedValue(new Error('db down'));

    await expect(useCase.execute(baseInput)).rejects.toThrow('db down');
  });

  it('abandonne par sécurité après épuisement des tentatives de suffixe', async () => {
    stubTakenSlugs({});
    (repo.save as jest.Mock).mockRejectedValue({ code: '23505' });

    await expect(useCase.execute(baseInput)).rejects.toBeDefined();
    expect((repo.save as jest.Mock).mock.calls.length).toBe(20);
  });
});
