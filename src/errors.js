/**
 * Errores con código HTTP: los servicios lanzan HttpError y el manejador central de app.js
 * responde con ese código y mensaje. Así las reglas de negocio no dependen de Express.
 */
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const badRequest = (message) => new HttpError(400, message);
export const forbidden = (message) => new HttpError(403, message);
export const notFound = (message) => new HttpError(404, message);
export const conflict = (message) => new HttpError(409, message);

// Envuelve un controlador async: cualquier error (o rechazo) llega al manejador central.
export const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Código de error de PostgreSQL (Drizzle envuelve el error original en `cause`).
export const pgCode = (err) => err?.code ?? err?.cause?.code;
