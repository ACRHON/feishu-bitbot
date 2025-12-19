const { updateCardButtons } = require('../card-builder');
const { safeAddRecord } = require('../base-operations');
const { logger } = require('../utils');

class LeaveStrategy {
  constructor() {
    this.actionTypes = ['leave', 'ask_for_leave'];
  }

  /**
   * 获取动作名称
   * @param {object} context - 上下文对象
   * @returns {string} 动作名称
   */
  getActionName(context) {
    const { studentName } = context;
    return `学生 ${studentName} 请假`;
  }

  /**
   * 执行策略
   * @param {object} context - 上下文对象
   * @returns {Promise<void>} 执行结果
   */
  async execute(context) {
    const { client, studentId, studentName, value, event, openMessageId, recordMessageMap, messageCardMap } = context;
    
    try {
      logger.info(`异步处理学生 ${studentId} 请假`);
      
      // 获取当前学生的签到和请假按钮ID
      const signInId = event.action?.value?.sign_in_id || event.event?.action?.value?.sign_in_id;
      const leaveId = event.action?.value?.leave_id || event.event?.action?.value?.leave_id || event.action?.value?.element_id;
      
      logger.info(`签到按钮ID: ${signInId}, 请假按钮ID: ${leaveId}`);
      logger.info(`openMessageId: ${openMessageId}, recordId: ${value.record_id}`);
      
      // 直接使用recordId查找messageId，然后将openMessageId与messageId关联
      const messageIdFromRecord = recordMessageMap.get(value.record_id);
      if (messageIdFromRecord) {
        logger.info(`✅ 步骤3: 通过recordId找到messageId: ${messageIdFromRecord}`);
        const cardInfoFromRecord = messageCardMap.get(messageIdFromRecord);
        if (cardInfoFromRecord) {
          logger.info(`✅ 步骤4: 通过messageId找到卡片信息，将openMessageId也作为键存储`);
          messageCardMap.set(openMessageId, cardInfoFromRecord);
          logger.info(`   - 存储openMessageId与卡片信息的对应关系: ${openMessageId} -> ${cardInfoFromRecord.card_id}`);
        }
      }
      
      // 使用updateCardButtons函数更新按钮状态，该函数会自动查找card_id
      await updateCardButtons(client, openMessageId, studentName, 'leave', studentId, value.record_id, signInId, leaveId);
      
      // 调用新增记录函数
      const leaveResult = await safeAddRecord(client, value, event.operator || event.event?.operator, "请假");
      if (leaveResult) {
        logger.info(`✅ 学员 ${studentName} 请假记录添加成功`);
      } else {
        logger.error(`❌ 学员 ${studentName} 请假记录添加失败`);
      }
    } catch (error) {
      logger.error(`❌ 执行请假策略失败: ${error.message}`);
      throw error;
    }
  }
}

module.exports = new LeaveStrategy();
