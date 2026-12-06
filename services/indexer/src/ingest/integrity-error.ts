/** The node's answer is malformed or contradicts itself. The batch is dropped; nothing is written. */
export class IntegrityError extends Error {
  readonly errorClass: string;
  /** P7-6a, for the worker's log line only: the JSON-RPC method whose answer was wrong, and the block concerned when known */
  readonly method: string | undefined;
  readonly blockNumber: bigint | undefined;
  constructor(errorClass: string, message: string, info: { method?: string; blockNumber?: bigint } = {}) {
    super(message);
    this.name = 'IntegrityError';
    this.errorClass = errorClass;
    this.method = info.method;
    this.blockNumber = info.blockNumber;
  }
}
