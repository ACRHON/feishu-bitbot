const chalk = require('chalk');

// 日志级别配置
const LOG_LEVELS = {
  DEBUG: 0,
  INFO: 1,
  WARN: 2,
  ERROR: 3
};

// 日志级别名称映射
const LOG_LEVEL_NAMES = {
  0: 'DEBUG',
  1: 'INFO',
  2: 'WARN',
  3: 'ERROR'
};

// 日志级别颜色映射
const LEVEL_COLOR = {
  DEBUG: chalk.gray,
  INFO: chalk.green,
  WARN: chalk.yellow,
  ERROR: chalk.red
};

/**
 * 统一日志管理器
 */
class Logger {
  constructor() {
    // 当前日志级别，可动态调整
    this.logLevel = LOG_LEVELS.INFO;
    // 是否输出到控制台（可配置为文件或其他输出）
    this.outputToConsole = true;
    // 日志格式配置
    this.format = 'json'; // json 或 simple
    // 日志输出流
    this.outputStreams = [];
    // 全局上下文
    this.globalContext = {};
  }

  /**
   * 设置日志级别
   * @param {string|number} level - 日志级别名称或数值
   */
  setLevel(level) {
    if (typeof level === 'string') {
      const levelName = level.toUpperCase();
      if (LOG_LEVELS[levelName] !== undefined) {
        this.logLevel = LOG_LEVELS[levelName];
      } else {
        throw new Error(`无效的日志级别: ${level}`);
      }
    } else if (typeof level === 'number' && Object.values(LOG_LEVELS).includes(level)) {
      this.logLevel = level;
    } else {
      throw new Error(`无效的日志级别: ${level}`);
    }
  }

  /**
   * 获取当前日志级别
   * @returns {string} 当前日志级别名称
   */
  getLevel() {
    return LOG_LEVEL_NAMES[this.logLevel];
  }

  /**
   * 设置日志格式
   * @param {string} format - 日志格式 (json 或 simple)
   */
  setFormat(format) {
    if (format === 'json' || format === 'simple') {
      this.format = format;
    } else {
      throw new Error(`无效的日志格式: ${format}`);
    }
  }

  /**
   * 记录日志
   * @param {number} level - 日志级别
   * @param {string} message - 日志消息
   * @param {object} [metadata] - 元数据
   */
  log(level, message, metadata = {}) {
    if (level < this.logLevel) {
      return;
    }

    const logEntry = this.buildLogEntry(level, message, metadata);
    this.writeLog(logEntry);
  }

  /**
   * 构建日志条目
   * @param {number} level - 日志级别
   * @param {string} message - 日志消息
   * @param {object} metadata - 元数据
   * @returns {object} 日志条目
   */
  buildLogEntry(level, message, metadata) {
    const timestamp = new Date().toISOString();
    const levelName = LOG_LEVEL_NAMES[level];

    return {
      timestamp,
      level: levelName,
      message,
      ...this.globalContext,
      ...metadata
    };
  }

  /**
   * 写入日志
   * @param {object} logEntry - 日志条目
   */
  writeLog(logEntry) {
    let logString;

    // 极简日志格式：[时间] 级别 关键词 数据
    const time = new Date(logEntry.timestamp).toLocaleTimeString('zh-CN', { hour12: false });
    const level = logEntry.level;
    const message = logEntry.message;
    
    // 处理消息，提取关键词
    let keywords = message;
    let data = {};
    
    // 解析常见日志格式，提取关键词
    if (message.includes('事件流水线执行完成')) {
      const duration = message.match(/耗时: (\d+)ms/)?.[1] || 0;
      keywords = `流水线完成 ${duration}ms`;
      data = { event: logEntry.metadata?.eventType || '' };
    } else if (message.includes('开始执行事件流水线')) {
      const eventType = message.match(/流水线: (.+)/)?.[1] || '';
      keywords = `事件流水线 ${eventType}`;
    } else if (message.includes('任务执行完成')) {
      const jobId = logEntry.metadata?.jobId || '';
      keywords = `任务完成 ${jobId}`;
    } else if (message.includes('接收到卡片事件')) {
      const eventType = message.match(/卡片事件: (.+)/)?.[1] || '';
      keywords = `卡片事件 ${eventType}`;
    } else if (message.includes('接收到消息事件')) {
      const eventType = message.match(/消息事件: (.+)/)?.[1] || '';
      keywords = `消息事件 ${eventType}`;
    }
    
    // 添加剩余元数据
    if (logEntry.metadata) {
      data = { ...data, ...logEntry.metadata };
    }
    
    // 移除重复的message字段
    if (data.message) delete data.message;
    if (data.timestamp) delete data.timestamp;
    if (data.level) delete data.level;
    
    // 生成日志字符串
    const color = LEVEL_COLOR[level] || chalk.white;
    const timeStr = chalk.dim(`[${time}]`);
    const levelStr = color(`${level.padEnd(5)}`);
    const keywordsStr = chalk.white(keywords);
    const dataStr = Object.keys(data).length > 0 ? chalk.dim(` ${JSON.stringify(data)}`) : '';
    
    logString = `${timeStr} ${levelStr} ${keywordsStr}${dataStr}`;

    // 输出到控制台
    if (this.outputToConsole) {
      console.log(logString);
    }

    // 输出到其他流
    for (const stream of this.outputStreams) {
      stream.write(logString + '\n');
    }
  }

  /**
   * 添加日志输出流
   * @param {object} stream - 可写流对象
   */
  addOutputStream(stream) {
    if (stream && typeof stream.write === 'function') {
      this.outputStreams.push(stream);
    }
  }

  /**
   * 移除日志输出流
   * @param {object} stream - 可写流对象
   */
  removeOutputStream(stream) {
    const index = this.outputStreams.indexOf(stream);
    if (index > -1) {
      this.outputStreams.splice(index, 1);
    }
  }

  /**
   * 设置全局上下文
   * @param {object} context - 全局上下文对象
   */
  setGlobalContext(context) {
    this.globalContext = { ...this.globalContext, ...context };
  }

  /**
   * 获取全局上下文
   * @returns {object} 全局上下文对象
   */
  getGlobalContext() {
    return { ...this.globalContext };
  }

  /**
   * 清除全局上下文
   */
  clearGlobalContext() {
    this.globalContext = {};
  }

  /**
   * 创建带上下文的日志记录器
   * @param {object} context - 上下文对象
   * @returns {object} 带上下文的日志记录器
   */
  withContext(context) {
    const parentLogger = this;
    return {
      debug: (message, metadata = {}) => parentLogger.debug(message, { ...context, ...metadata }),
      info: (message, metadata = {}) => parentLogger.info(message, { ...context, ...metadata }),
      warn: (message, metadata = {}) => parentLogger.warn(message, { ...context, ...metadata }),
      error: (message, metadata = {}) => parentLogger.error(message, { ...context, ...metadata }),
      withContext: (newContext) => parentLogger.withContext({ ...context, ...newContext })
    };
  }

  /**
   * 生成唯一请求ID
   * @returns {string} 请求ID
   */
  generateRequestId() {
    return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  // 便捷日志方法
  debug(message, metadata = {}) {
    this.log(LOG_LEVELS.DEBUG, message, metadata);
  }

  info(message, metadata = {}) {
    this.log(LOG_LEVELS.INFO, message, metadata);
  }

  warn(message, metadata = {}) {
    this.log(LOG_LEVELS.WARN, message, metadata);
  }

  error(message, metadata = {}) {
    this.log(LOG_LEVELS.ERROR, message, metadata);
  }
}

// 创建logger单例
const loggerInstance = new Logger();

// 从配置加载日志级别（如果配置文件中指定了日志级别）
const config = require('../config');
if (config.logger?.level) {
  try {
    loggerInstance.setLevel(config.logger.level);
  } catch (error) {
    loggerInstance.error(`无效的日志级别配置: ${config.logger.level}`);
  }
}

// 从配置加载日志格式（如果配置文件中指定了日志格式）
if (config.logger?.format) {
  try {
    loggerInstance.setFormat(config.logger.format);
  } catch (error) {
    loggerInstance.error(`无效的日志格式配置: ${config.logger.format}`);
  }
}

// 导出logger实例
exports.logger = loggerInstance;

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