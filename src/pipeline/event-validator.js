const HandlerBase = require('./handler-base');
const { ValidationError } = require('../errors');
const { logger } = require('../utils');

/**
 * 事件验证处理器
 */
class EventValidator extends HandlerBase {
  /**
   * 处理事件验证
   * @param {object} context - 事件上下文
   * @returns {Promise<boolean>} 验证结果
   */
  async process(context) {
    logger.debug(`🔍 开始验证事件: ${context.eventType}`);
    
    // 检查基本事件结构
    if (!context.eventData) {
      throw new ValidationError('事件数据不能为空');
    }
    
    if (!context.eventType) {
      throw new ValidationError('事件类型不能为空');
    }
    
    // 验证事件签名（如果需要）
    if (context.rawRequest && context.rawRequest.headers) {
      // 这里可以添加事件签名验证逻辑
      // 例如：验证飞书事件的签名
    }
    
    logger.debug(`✅ 事件验证通过: ${context.eventType}`);
    return true;
  }
}

module.exports = EventValidator;
