/**
 * Minimal hand-written typings for the subset of `pg` (node-postgres) this service uses.
 * Owner QĐ-2 allows exactly one new library (`pg`), so `@types/pg` is not added. Extend this
 * file only with members that are actually called; keep return shapes conservative.
 */
declare module 'pg' {
  export type QueryResultRow = Record<string, unknown>;
  export interface QueryResult<R extends QueryResultRow = QueryResultRow> {
    rows: R[];
    rowCount: number | null;
    command: string;
  }
  export interface ClientConfig {
    connectionString?: string;
    host?: string;
    port?: number;
    user?: string;
    password?: string;
    database?: string;
    connectionTimeoutMillis?: number;
    statement_timeout?: number;
    application_name?: string;
  }
  export class Client {
    constructor(config?: ClientConfig);
    connect(): Promise<void>;
    query<R extends QueryResultRow = QueryResultRow>(text: string, values?: readonly unknown[]): Promise<QueryResult<R>>;
    end(): Promise<void>;
    on(event: 'error', listener: (err: Error) => void): this;
  }
  export function escapeIdentifier(value: string): string;
  export function escapeLiteral(value: string): string;
}
