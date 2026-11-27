/** Errors shown to the person as form messages. NotFoundError (→ 404) lives in ./access. */

export type AuthCode = "invalid" | "locked" | "expired" | "weak-password" | "forbidden";

export class AuthError extends Error {
  constructor(
    readonly code: AuthCode,
    message: string,
  ) {
    super(message);
  }
}

export class AlbumError extends Error {
  readonly status = 400;
}
