import { ZodError } from "zod";

/**
 * validate({ body, query, params }) – parses with zod, strips unknown keys,
 * and exposes the parsed values on req.valid (Express 5 makes req.query read-only).
 */
export const validate = (schemas) => (req, _res, next) => {
  try {
    req.valid = {};
    if (schemas.params) req.valid.params = schemas.params.parse(req.params);
    if (schemas.query) req.valid.query = schemas.query.parse(req.query);
    if (schemas.body) {
      req.valid.body = schemas.body.parse(req.body ?? {});
      req.body = req.valid.body;
    }
    next();
  } catch (err) {
    if (err instanceof ZodError) return next(err);
    next(err);
  }
};
