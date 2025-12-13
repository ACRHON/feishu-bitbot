// 日志级别配置
const LOG_LEVELS = {
  DEBUG: 0,
  INFO: 1,
  WARN: 2,
  ERROR: 3
};

// 当前日志级别，可根据需要调整
const LOG_LEVEL = LOG_LEVELS.INFO;

/**
 * 日志记录函数
 * @param {number} level - 日志级别
 * @param {string} message - 日志消息
 * @param {...any} args - 额外参数
 */
function log(level, message, ...args) {
  if (level < LOG_LEVEL) {
    return;
  }
  
  const timestamp = new Date().toLocaleString();
  let levelLabel;
  
  switch (level) {
    case LOG_LEVELS.DEBUG:
      levelLabel = 'DEBUG';
      break;
    case LOG_LEVELS.INFO:
      levelLabel = 'INFO';
      break;
    case LOG_LEVELS.WARN:
      levelLabel = 'WARN';
      break;
    case LOG_LEVELS.ERROR:
      levelLabel = 'ERROR';
      break;
    default:
      levelLabel = 'UNKNOWN';
  }
  
  console.log(`[${timestamp}] [${levelLabel}] ${message}`, ...args);
}

// 便捷日志方法
exports.logger = {
  debug: (message, ...args) => log(LOG_LEVELS.DEBUG, message, ...args),
  info: (message, ...args) => log(LOG_LEVELS.INFO, message, ...args),
  warn: (message, ...args) => log(LOG_LEVELS.WARN, message, ...args),
  error: (message, ...args) => log(LOG_LEVELS.ERROR, message, ...args)
};

/**
 * 通用字段处理函数，用于从各种类型的字段中提取文本内容
 * @param {any} field - 字段值
 * @param {string} separator - 分隔符，默认为空格
 * @returns {string} 处理后的文本内容
 */
exports.processField = function (field, separator = ' ') {
  if (!field) {
    return '未设置';
  }

  let result = [];

  // 处理数组类型
  if (Array.isArray(field)) {
    for (const item of field) {
      if (typeof item === 'object') {
        // 处理对象类型
        if (item.text_arr) {
          result.push(...item.text_arr);
        } else if (item.text) {
          result.push(item.text);
        } else {
          result.push(item.name || item.value || '');
        }
      } else {
        // 处理基本类型
        result.push(item.toString());
      }
    }
  } 
  // 处理对象类型
  else if (typeof field === 'object') {
    if (field.text_arr) {
      result.push(...field.text_arr);
    } else if (field.text) {
      result.push(field.text);
    } else {
      result.push(field.name || field.value || '');
    }
  } 
  // 处理字符串类型
  else if (typeof field === 'string') {
    result.push(field);
  } 
  // 处理其他类型
  else {
    result.push(field.toString());
  }

  // 过滤空值，去除换行符，合并结果
  return result
    .filter(item => item.trim())
    .map(item => item.replace(/[\n\r]/g, ''))
    .join(separator);
};

/**
 * 处理操作人信息，返回符合飞书API要求的操作人字段格式
 * @param {object} operator - 操作人信息对象
 * @returns {Array|null} 处理后的操作人信息数组
 */
exports.processOperatorInfo = function (operator) {
  // 优先使用 open_id，其次使用 user_id，最后使用 union_id
  const operatorId = operator ? (operator.open_id || operator.user_id || operator.union_id || null) : null;
  return operatorId ? [{
    "email": operator.email || "",
    "en_name": operator.en_name || operator.name || "",
    "id": operatorId,
    "name": operator.name || ""
  }] : null;
};