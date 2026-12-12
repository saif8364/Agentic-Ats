import { ZodError } from "zod";
export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export const notFound = () =>
  new HttpError(404, "NOT_FOUND", "Resource not found");
export function errorHandler(logger) {
  return (error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof ZodError)
      return res
        .status(400)
        .json({
          error: {
            code: "VALIDATION",
            message: "Invalid request",
            fields: error.issues.map((i) => ({
              path: i.path.join("."),
              message: i.message,
            })),
          },
        });
    if (error.code === "23505")
      return res
        .status(409)
        .json({
          error: { code: "CONFLICT", message: "Record already exists" },
        });
    if (error.type === "entity.parse.failed")
      return res
        .status(400)
        .json({
          error: { code: "INVALID_JSON", message: "Invalid JSON body" },
        });
    if (error.code === "LIMIT_FILE_SIZE")
      return res
        .status(413)
        .json({
          error: {
            code: "FILE_SIZE",
            message: "Each resume must be at most 10 MB",
          },
        });
    const status = error.status || (error.name === "MulterError" ? 400 : 500);
    if (status >= 500)
      logger.error(
        { code: error.code ?? "INTERNAL", requestId: req.id },
        "Request failed",
      );
    res
      .status(status)
      .json({
        error: {
          code: status >= 500 ? "INTERNAL" : (error.code ?? "BAD_REQUEST"),
          message:
            status >= 500 ? "Request could not be completed" : error.message,
        },
      });
  };
}
