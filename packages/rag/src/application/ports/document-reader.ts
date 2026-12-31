export interface DocumentReader {
  read(documentPath: string): Promise<string>;
}

export const DOCUMENT_READER = Symbol('RAG_DOCUMENT_READER');
