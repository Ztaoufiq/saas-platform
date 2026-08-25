export interface LoggerPort {
  log(messageOrContext: string | Record<string, unknown>): void;
  warn(messageOrContext: string | Record<string, unknown>): void;
  error(messageOrContext: string | Record<string, unknown>): void;
}

export const LOGGER_PORT = Symbol('LOGGER_PORT');
