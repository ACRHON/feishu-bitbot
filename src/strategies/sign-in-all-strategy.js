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
    const { client, event, openMessageId, messageCardMap } = context;
    
    try {
      logger.info('异步处理一键签到');
      
      // 从messageCardMap中获取卡片信息
      const cardInfoFromMap = messageCardMap.get(openMessageId);
      if (cardInfoFromMap) {
        logger.info(`✅ 从messageCardMap获取到卡片信息: card_id=${cardInfoFromMap.card_id}`);
        
        // 从卡片信息中获取recordId
        const recordId = cardInfoFromMap.recordId;
        if (!recordId) {
          logger.error(`❌ 卡片信息中没有recordId，无法继续处理`);
          return;
        }
        
        // 遍历所有学员，更新按钮状态并添加签到记录
        logger.info(`📋 开始处理一键签到，共 ${cardInfoFromMap.students.length} 名学员`);
        
        // 使用p-map控制并发，最多同时处理5个请求
        const concurrency = 5;
        await pMap(cardInfoFromMap.students, async (student) => {
          logger.info(`📋 开始处理学员: ${student.name} (${student.id})`);
          
          // 生成学生的签到和请假按钮ID
          const shortStudentId = student.id.substring(0, 12);
          const signInId = `${shortStudentId}_sign`;
          const leaveId = `${shortStudentId}_leave`;
          
          // 更新按钮状态
          await updateCardButtons(client, openMessageId, student.name, 'sign_in_all', student.id, recordId, signInId, leaveId);
          
          // 添加签到记录
          const recordData = {
            record_id: recordId,
            student_id: student.id,
            student_name: student.name,
            campus_name: cardInfoFromMap.campusName,
            course_name: cardInfoFromMap.className,
            class_name: cardInfoFromMap.courseName,
            teacher: cardInfoFromMap.teacher,
            action: 'sign_in_all',
            sign_in_id: signInId,
            leave_id: leaveId
          };
          
          // 检查学员是否已经有签到或请假记录
          const hasExistingRecord = await hasRecord(client, student.id, recordId);
          if (!hasExistingRecord) {
            await safeAddRecord(client, recordData, event.operator || event.event?.operator, "已到");
          } else {
            logger.info(`📌 学员 ${student.name} 已有签到/请假记录，跳过`);
          }
        }, { concurrency });
        
        // 更新messageCardMap中的学员状态为已签到
        logger.info(`📋 更新messageCardMap中的学员状态为已签到`);
        cardInfoFromMap.students.forEach(student => {
          student.signedIn = true;
          student.buttonUpdated = true;
        });
        messageCardMap.set(openMessageId, cardInfoFromMap);
        
        // 更新课程快照中的学员状态为已签到
        logger.info(`📋 更新课程快照中的学员状态为已签到`);
        const { signCache } = require('../cache');
        const courseSnapshot = signCache.get(`${recordId}_snapshot`);
        if (courseSnapshot) {
          courseSnapshot.students.forEach(student => {
            student.signedIn = true;
            student.buttonUpdated = true;
          });
          signCache.set(`${recordId}_snapshot`, courseSnapshot);
        }
        
        logger.info(`✅ 一键签到处理完成`);
      } else {
        logger.error(`❌ 无法从messageCardMap获取卡片信息，openMessageId: ${openMessageId}`);
      }
    } catch (error) {
      logger.error(`❌ 执行一键签到策略失败: ${error.message}`);
      logger.error(error.stack);
      throw error;
    }
  }
}

module.exports = new SignInAllStrategy();
