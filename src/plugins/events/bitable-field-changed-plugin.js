const { logger } = require('../../utils');

/**
 * 多维表格字段变更事件插件
 */
module.exports = {
  name: 'bitable-field-changed-plugin',
  
  /**
   * 处理多维表格字段变更事件
   * @param {string} eventType - 事件类型
   * @param {object} eventData - 事件数据
   */
  async handleEvent(eventType, eventData) {
    try {
      logger.info(`📊 接收到多维表格字段变更事件: ${eventType}`);
      logger.debug(`📋 字段变更事件数据: ${JSON.stringify(eventData, null, 2)}`);
      
      // 多维表格字段变更事件的基本处理逻辑
      // 实际的字段处理会由策略管理器处理
      
      return true;
    } catch (error) {
      logger.error(`❌ 处理多维表格字段变更事件失败: ${error.message}`);
      return false;
    }
  }
};
