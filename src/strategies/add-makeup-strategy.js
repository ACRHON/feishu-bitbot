const { logger } = require('../utils');
const { signCache } = require('../cache');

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
          
          // 添加补课学生到课程快照
          logger.info(`📋 开始添加补课学生到课程快照`);
          
          // 从缓存中获取课程快照
          const courseSnapshot = signCache.get(`${value.record_id}_snapshot`);
          if (courseSnapshot) {
            // 从value中提取补课学员信息
            const makeupStudent = {
              id: value.student_id,
              name: value.student_name,
              isMakeup: true, // 标记为补课学员
              signedIn: true, // 补课学员自动视为已签到
              askedLeave: false,
              buttonUpdated: false
            };
            
            // 检查学员是否已经在课程快照中
            const isStudentExist = courseSnapshot.students.some(student => student.id === makeupStudent.id || student.name === makeupStudent.name);
            if (!isStudentExist) {
              // 添加补课学员到课程快照
              courseSnapshot.students.push(makeupStudent);
              
              // 将更新后的课程快照保存回缓存
              signCache.set(`${value.record_id}_snapshot`, courseSnapshot);
              logger.info(`✅ 成功将补课学员 ${makeupStudent.name} (${makeupStudent.id}) 添加到课程快照，当前课程快照包含 ${courseSnapshot.students.length} 名学员`);
              
              // 同时更新messageCardMap中的卡片信息
              cardInfoFromRecord.students.push(makeupStudent);
              messageCardMap.set(openMessageId, cardInfoFromRecord);
              messageCardMap.set(messageIdFromRecord, cardInfoFromRecord);
              logger.info(`✅ 同时更新了卡片信息中的学员列表`);
            } else {
              logger.info(`📋 学员 ${makeupStudent.name} 已经在课程快照中，跳过添加`);
            }
          } else {
            logger.error(`❌ 无法获取课程快照，补课学员添加失败`);
          }
        }
      }
    } catch (error) {
      logger.error(`❌ 执行添加补课学生策略失败: ${error.message}`);
      logger.error(error.stack);
      throw error;
    }
  }
}

module.exports = new AddMakeupStrategy();
