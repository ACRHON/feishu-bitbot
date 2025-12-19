const { logger } = require('../utils');

class AddMakeupStrategy {
  constructor() {
    this.actionTypes = ['add_makeup', 'add_makeup_student'];
  }

  /**
   * 获取动作名称
   * @param {object} context - 上下文对象
   * @returns {string} 动作名称
   */
  getActionName(context) {
    return '添加补课';
  }

  /**
   * 执行策略
   * @param {object} context - 上下文对象
   * @returns {Promise<void>} 执行结果
   */
  async execute(context) {
    const { value, event, openMessageId, recordMessageMap, messageCardMap } = context;
    
    try {
      logger.info('异步处理添加补课学生');
      
      // 直接使用recordId查找messageId，然后将openMessageId与messageId关联
      const messageIdFromRecord = recordMessageMap.get(value.record_id);
      if (messageIdFromRecord) {
        logger.info(`✅ 步骤3: 通过recordId找到messageId: ${messageIdFromRecord}`);
        const cardInfoFromRecord = messageCardMap.get(messageIdFromRecord);
        if (cardInfoFromRecord) {
          logger.info(`✅ 步骤4: 通过messageId找到卡片信息，将openMessageId也作为键存储`);
          messageCardMap.set(openMessageId, cardInfoFromRecord);
          
          // 这里可以添加添加补课学生的逻辑
          logger.info(`📋 添加补课学生操作，当前卡片信息: ${JSON.stringify(cardInfoFromRecord, null, 2)}`);
        }
      }
    } catch (error) {
      logger.error(`❌ 执行添加补课学生策略失败: ${error.message}`);
      throw error;
    }
  }
}

module.exports = new AddMakeupStrategy();
