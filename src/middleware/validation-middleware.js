const { ValidationError } = require('../errors');

class Validator {
  constructor(data) {
    this.data = data;
    this.errors = [];
  }

  // 检查是否存在该字段
  required(field, message = `${field} 是必填字段`) {
    if (!this.data || this.data[field] === undefined || this.data[field] === null) {
      this.errors.push({ field, message });
    }
    return this;
  }

  // 检查字段是否为字符串类型
  string(field, message = `${field} 必须是字符串类型`) {
    if (this.data && this.data[field] !== undefined && this.data[field] !== null && typeof this.data[field] !== 'string') {
      this.errors.push({ field, message });
    }
    return this;
  }

  // 检查字段是否为数组类型
  array(field, message = `${field} 必须是数组类型`) {
    if (this.data && this.data[field] !== undefined && this.data[field] !== null && !Array.isArray(this.data[field])) {
      this.errors.push({ field, message });
    }
    return this;
  }

  // 检查字段是否为对象类型
  object(field, message = `${field} 必须是对象类型`) {
    if (this.data && this.data[field] !== undefined && this.data[field] !== null && typeof this.data[field] !== 'object') {
      this.errors.push({ field, message });
    }
    return this;
  }

  // 检查字段是否为数字类型
  number(field, message = `${field} 必须是数字类型`) {
    if (this.data && this.data[field] !== undefined && this.data[field] !== null && typeof this.data[field] !== 'number') {
      this.errors.push({ field, message });
    }
    return this;
  }

  // 检查字符串长度
  length(field, min, max, message = `${field} 长度必须在 ${min} 到 ${max} 之间`) {
    if (this.data && this.data[field] !== undefined && this.data[field] !== null) {
      const value = String(this.data[field]);
      if (value.length < min || value.length > max) {
        this.errors.push({ field, message });
      }
    }
    return this;
  }

  // 检查值是否在允许的列表中
  oneOf(field, allowedValues, message = `${field} 必须是 ${allowedValues.join(', ')} 中的一个`) {
    if (this.data && this.data[field] !== undefined && this.data[field] !== null) {
      if (!allowedValues.includes(this.data[field])) {
        this.errors.push({ field, message });
      }
    }
    return this;
  }

  // 检查字段是否匹配正则表达式
  matches(field, regex, message = `${field} 格式不正确`) {
    if (this.data && this.data[field] !== undefined && this.data[field] !== null) {
      if (!regex.test(String(this.data[field]))) {
        this.errors.push({ field, message });
      }
    }
    return this;
  }

  // 自定义验证函数
  custom(field, validatorFn, message = `${field} 验证失败`) {
    if (this.data && this.data[field] !== undefined && this.data[field] !== null) {
      if (!validatorFn(this.data[field])) {
        this.errors.push({ field, message });
      }
    }
    return this;
  }

  // 运行验证
  validate() {
    if (this.errors.length > 0) {
      const errorMessages = this.errors.map(err => err.message).join('; ');
      const firstError = this.errors[0];
      throw new ValidationError(errorMessages, firstError.field);
    }
    return true;
  }
}

// 导出验证中间件
function validateInput(data) {
  return new Validator(data);
}

// 事件验证函数
exports.validateEvent = function (eventData) {
  return validateInput(eventData)
    .required('header', '事件数据必须包含header字段')
    .object('header')
    .required('header.event_type', '事件数据必须包含event_type字段')
    .string('header.event_type')
    .validate();
};

// 卡片回调验证函数
exports.validateCardCallback = function (callbackData) {
  return validateInput(callbackData)
    .required('action', '卡片回调必须包含action字段')
    .object('action')
    .required('action.name', '卡片回调action必须包含name字段')
    .string('action.name')
    .required('action.value', '卡片回调action必须包含value字段')
    .validate();
};

// 消息事件验证函数
exports.validateMessageEvent = function (messageData) {
  return validateInput(messageData)
    .required('message', '消息事件必须包含message字段')
    .object('message')
    .required('message.chat_id', '消息事件必须包含chat_id字段')
    .string('message.chat_id')
    .required('message.content', '消息事件必须包含content字段')
    .string('message.content')
    .validate();
};

module.exports = {
  validateInput,
  Validator,
  ...exports
};
