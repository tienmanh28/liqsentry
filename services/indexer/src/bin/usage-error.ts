/** A configuration or usage mistake of a command-line tool: exit code 2, the message is ours and holds no secret. */
export class UsageError extends Error {}

/** The database did not accept the connection. Still a UsageError for every existing bin (exit 2, unchanged); a bin that wants to treat it as transient (a sleeping Neon database waking up) can tell it apart. */
export class DbConnectError extends UsageError {}
