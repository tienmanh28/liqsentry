/** The node's answer is malformed or contradicts itself. The batch is dropped; nothing is written. */
export class IntegrityError extends Error {
  readonly errorClass: string;
  constructor(errorClass: string, message: string) {
    super(message);
    this.name = 'IntegrityError';
    this.errorClass = errorClass;
  }
}
