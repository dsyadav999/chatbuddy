import env from '../config/env.js';

// Central Express error middleware returning uniform { success: false, message, errors? } JSON
export default function errorHandler(err, req, res, next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error';
  let errors = err.errors || undefined;

  // Mongoose schema validation error -> 400
  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = 'Validation failed';
    errors = Object.values(err.errors).map((item) => ({
      field: item.path,
      message: item.message,
    }));
  }

  // Mongoose invalid ObjectId / cast error -> 400
  if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path || 'identifier'}`;
  }

  // Invalid JSON body syntax error -> 400
  if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Malformed JSON request body';
  }

  // MongoDB duplicate key error -> 409
  if (err.code === 11000) {
    statusCode = 409;
    const fields = Object.keys(err.keyValue || {});
    message =
      fields.length > 0
        ? `Duplicate value for ${fields.join(', ')}`
        : 'Resource already exists';
  }

  // JWT errors -> 401
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    statusCode = 401;
    message =
      err.name === 'TokenExpiredError'
        ? 'Access token expired'
        : 'Invalid authentication token';
  }

  // Log unexpected non-operational server errors without leaking internals to clients
  if (statusCode >= 500) {
    if (!err.isOperational) {
      console.error('Server error:', err);
    }
    if (env.NODE_ENV === 'production') {
      message = 'Internal server error';
      errors = undefined;
    }
  }

  const payload = {
    success: false,
    message,
  };

  if (errors) {
    payload.errors = errors;
  }

  res.status(statusCode).json(payload);
}
