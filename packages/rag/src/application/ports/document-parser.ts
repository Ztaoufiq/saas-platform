import type { ParsedDocument } from '../../domain/knowledge-chunk.js';

export interface DocumentParser {
  parse(documentPath: string, content: string): ParsedDocument;
}

export const DOCUMENT_PARSER = Symbol('RAG_DOCUMENT_PARSER');
