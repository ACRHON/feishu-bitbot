class ApplicationError extends Error {
  constructor(message, code, status) {
    super(message);
    this.name = this.constructor.name;
    this.code = code || 'APPLICATION_ERROR';
    this.status = status || 500;
    Error.captureStackTrace(this, this.constructor);
  }
}

class ValidationError extends ApplicationError {
  constructor(message, field = null) {
    super(message || '参数验证失败', 'VALIDATION_ERROR', 400);
    this.field = field;
  }
}

class ApiError extends ApplicationError {
  constructor(message, code, status) {
    super(message || 'API调用失败', code || 'API_ERROR', status || 503);
  }
}

class NotFoundError extends ApplicationError {
  constructor(message, resource = null) {
    super(message || '资源不存在', 'NOT_FOUND_ERROR', 404);
    this.resource = resource;
  }
}

class DatabaseError extends ApplicationError {
  constructor(message, operation = null) {
    super(message || '数据库操作失败', 'DATABASE_ERROR', 500);
    this.operation = operation;
  }
}

class CacheError extends ApplicationError {
  constructor(message, operation = null) {
    super(message || '缓存操作失败', 'CACHE_ERROR', 500);
    this.operation = operation;
  }
}

class ConfigurationError extends ApplicationError {
  constructor(message, configKey = null) {
    super(message || '配置错误', 'CONFIGURATION_ERROR', 500);
    this.configKey = configKey;
  }
}

module.exports = {
  ApplicationError,
  ValidationError,
  ApiError,
  NotFoundError,
  DatabaseError,
  CacheError,
  ConfigurationError
};
