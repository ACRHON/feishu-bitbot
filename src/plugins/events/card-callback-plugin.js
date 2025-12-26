const { logger } = require('../../utils');
const { handleCardCallback } = require('../../button-handler');
const { getClient } = require('../../lark-client');

/**
 * 卡片回调事件插件
 */
module.exports = {
  name: 'card-callback-plugin',
  
  /**
   * 处理卡片回调事件
   * @param {string} eventType - 事件类型
   * @param {object} eventData - 事件数据
   */
  async handleEvent(eventType, eventData) {
    try {
      logger.info(`🎴 接收到卡片事件: ${eventType}`);
      // 只打印事件摘要，避免循环引用错误
      logger.debug(`📋 卡片事件摘要: event_id=${eventData.event_id || 'N/A'}, event_type=${eventData.event_type || 'N/A'}, action=${eventData.action || eventData.parsedEvent?.action || 'N/A'}`);
      
      // 使用现有客户端处理卡片回调事件
      const client = getClient();
      return await handleCardCallback(client, eventData);
    } catch (error) {
      logger.error(`❌ 处理卡片事件失败: ${error.message}`);
      return false;
    }
  }
};
