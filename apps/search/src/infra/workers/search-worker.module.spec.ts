import { Test } from '@nestjs/testing';
import { SearchWorkerModule } from './search-worker.module';

describe('SearchWorkerModule', () => {
  it('compiles the search worker composition root', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [SearchWorkerModule],
    }).compile();

    expect(moduleRef).toBeDefined();
  });
});