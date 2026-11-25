export class AppError extends Error {
  constructor(status, message, { code, details } = {}) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
export const badRequest = (m, o) => new AppError(400, m, o);
export const unauthorized = (m = "Authentication required", o) => new AppError(401, m, o);
export const forbidden = (m = "You do not have permission to do this", o) => new AppError(403, m, o);
export const notFound = (m = "Not found", o) => new AppError(404, m, o);
export const conflict = (m, o) => new AppError(409, m, o);
