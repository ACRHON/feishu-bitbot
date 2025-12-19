const { logger } = require('../utils');

/**
 * 责任链处理器基类
 */
class HandlerBase {
  constructor() {
    this.nextHandler = null;
    this.name = this.constructor.name;
  }

  /**
   * 设置下一个处理器
   * @param {HandlerBase} handler - 下一个处理器实例
   * @returns {HandlerBase} 返回下一个处理器，用于链式调用
   */
  setNext(handler) {
    this.nextHandler = handler;
    return handler;
  }

  /**
   * 处理事件
   * @param {object} context - 事件上下文
   * @returns {Promise<object>} 处理结果
   */
  async handle(context) {
    try {
      // 执行当前处理器的逻辑
      const result = await this.process(context);
      
      // 如果当前处理器返回 false 或 null，表示中断链
      if (result === false || result === null) {
        logger.debug(`🔌 处理器 ${this.name} 中断了责任链`);
        return context;
      }
      
      // 如果有下一个处理器，继续传递
      if (this.nextHandler) {
        logger.debug(`🔗 处理器 ${this.name} 传递给下一个处理器 ${this.nextHandler.name}`);
        return await this.nextHandler.handle(context);
      }
      
      // 责任链结束
      logger.debug(`✅ 处理器 ${this.name} 完成，责任链执行结束`);
      return context;
    } catch (error) {
      logger.error(`❌ 处理器 ${this.name} 执行失败: ${error.message}`);
      logger.error(error.stack);
      // 抛出错误，让调用方处理
      throw error;
    }
  }

  /**
   * 具体的处理逻辑，子类必须实现
   * @param {object} context - 事件上下文
   * @returns {Promise<any>} 处理结果
   * @abstract
   */
  async process(context) {
    throw new Error('子类必须实现 process 方法');
  }
}

module.exports = HandlerBase;
