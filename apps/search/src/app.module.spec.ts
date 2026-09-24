import { getDataSourceToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import { AppModule } from './app.module';

describe('AppModule', () => {
  it('compiles the Search API composition root', async () => {
    // The HTTP API bootstraps its own read-only Postgres DataSource; unit tests
    // replace it with a stub so no real connection is attempted offline.
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(getDataSourceToken())
      .useValue({ manager: {} })
      .compile();

    expect(moduleRef).toBeDefined();
  });
});