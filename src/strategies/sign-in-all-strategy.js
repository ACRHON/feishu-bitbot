const { updateCardButtons } = require('../card-builder');
const { safeAddRecord, hasRecord } = require('../base-operations');
const { logger } = require('../utils');
const pMap = require('p-map');

class SignInAllStrategy {
  constructor() {
    this.actionTypes = ['sign_in_all', 'one_click_sign_in'];
  }

  /**
   * 获取动作名称
   * @param {object} context - 上下文对象
   * @returns {string} 动作名称
   */
  getActionName(context) {
    return '全部签到';
  }

  /**
   * 执行策略
   * @param {object} context - 上下文对象
   * @returns {Promise<void>} 执行结果
   */
  async execute(context) {
    const { client, value, event, openMessageId, recordMessageMap, messageCardMap } = context;
    
    try {
      logger.info('异步处理一键签到');
      
      // 直接使用recordId查找messageId，然后将openMessageId与messageId关联
      const messageIdFromRecord = recordMessageMap.get(value.record_id);
      if (messageIdFromRecord) {
        logger.info(`✅ 步骤3: 通过recordId找到messageId: ${messageIdFromRecord}`);
        const cardInfoFromRecord = messageCardMap.get(messageIdFromRecord);
        if (cardInfoFromRecord) {
          logger.info(`✅ 步骤4: 通过messageId找到卡片信息，将openMessageId也作为键存储`);
          messageCardMap.set(openMessageId, cardInfoFromRecord);
          logger.info(`   - 存储openMessageId与卡片信息的对应关系: ${openMessageId} -> ${cardInfoFromRecord.card_id}`);
          
          // 遍历所有学员，更新按钮状态并添加签到记录
          logger.info(`📋 开始处理一键签到，共 ${cardInfoFromRecord.students.length} 名学员`);
          
          // 使用p-map控制并发，最多同时处理5个请求
          const concurrency = 5;
          await pMap(cardInfoFromRecord.students, async (student) => {
            logger.info(`📋 开始处理学员: ${student.name} (${student.id})`);
            
            // 获取当前学生的签到和请假按钮ID
            const studentInfo = cardInfoFromRecord.studentsMap.get(student.id);
            if (studentInfo) {
              const signInId = studentInfo.signInId;
              const leaveId = studentInfo.leaveId;
              
              // 更新按钮状态
              await updateCardButtons(client, openMessageId, student.name, 'sign_in_all', student.id, value.record_id, signInId, leaveId);
              
              // 添加签到记录
              const recordData = {
                record_id: value.record_id,
                student_id: student.id,
                student_name: student.name
              };
              
              // 检查学员是否已经有签到或请假记录
              const hasExistingRecord = await hasRecord(client, recordData);
              if (!hasExistingRecord) {
                await safeAddRecord(client, recordData, event.operator || event.event?.operator, "已到");
              } else {
                logger.info(`📌 学员 ${student.name} 已有签到/请假记录，跳过`);
              }
            }
          }, { concurrency });
          
          logger.info(`✅ 一键签到处理完成`);
        }
      }
    } catch (error) {
      logger.error(`❌ 执行一键签到策略失败: ${error.message}`);
      throw error;
    }
  }
}

module.exports = new SignInAllStrategy();
