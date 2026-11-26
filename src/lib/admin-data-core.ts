export function hasDbUrl(): boolean {
  return Boolean(
    process.env.DATABASE_URL ||
      process.env.POSTGRES_PRISMA_URL ||
      process.env.POSTGRES_URL
  );
}

export type DataMode = "postgres" | "file";

export function dataMode(): DataMode {
  return hasDbUrl() ? "postgres" : "file";
}

export class AdminDataError extends Error {
  readonly userMessage: string;
  readonly cause?: unknown;

  constructor(userMessage: string, cause?: unknown) {
    super(`${userMessage}${cause instanceof Error ? ` (${cause.message})` : ""}`);
    this.name = "AdminDataError";
    this.userMessage = userMessage;
    this.cause = cause;
  }
}

export function isAdminDataError(err: unknown): err is AdminDataError {
  return err instanceof AdminDataError;
}
