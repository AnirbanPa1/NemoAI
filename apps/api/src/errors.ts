export class ServiceError extends Error {
  readonly statusCode: number;
  readonly retryAfter?: number;
  constructor(statusCode: number, message: string, retryAfter?: number) {
    super(message);
    this.statusCode = statusCode;
    this.retryAfter = retryAfter;
  }
}

export function required(name: string) {
  const value = process.env[name];
  if (!value) throw new ServiceError(503, 'This service has not been configured.');
  return value;
}
