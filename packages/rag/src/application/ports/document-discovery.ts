import type { DiscoveredFile } from '../../domain/knowledge-chunk.js';

export interface DocumentDiscovery {
  discover(): Promise<readonly DiscoveredFile[]>;
}

export const DOCUMENT_DISCOVERY = Symbol('RAG_DOCUMENT_DISCOVERY');
