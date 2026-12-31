export interface SecretFinding {
  readonly path: string;
  readonly line: number;
  readonly rule: string;
}

export interface SecretScanner {
  scan(path: string, content: string): readonly SecretFinding[];
}

export const SECRET_SCANNER = Symbol('RAG_SECRET_SCANNER');
