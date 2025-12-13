const { logger } = require('./utils');
const { getTableConfigByName, createBaseRecord, buildRecordData, addRecord } = require('./base-operations');
const { updateCardButtons } = require('./card-builder');

/**
 * 处理卡片按钮回调事件
 * @param {object} client - Lark 客户端实例
 * @param {object} eventData - 事件数据
 * @returns {object} 响应对象
 */
exports.handleCardCallback = async function (client, eventData) {
  // 输出完整事件数据，便于调试
  const eventType = eventData.event_type || 'unknown';
  logger.info(`\n📥 收到${eventType}事件`);
  logger.info(`📋 完整事件数据:`, JSON.stringify(eventData, null, 2));
  
  // 尝试从多个位置获取messageId，使用可选链操作符避免访问undefined属性
  const messageId = eventData.message?.message_id || eventData.event?.message_id || eventData.action?.message_id || eventData.message_id || eventData.context?.open_message_id;
  logger.info(`🔍 提取到的messageId: ${messageId}`);

  // 默认响应
  let response = {
    code: 0,
    msg: 'success'
  };

  // 提取操作人信息，兼容两种事件类型
  const operator = eventData.operator || eventData.event?.operator;
  
  // 提取value，兼容两种事件类型
  let value;
  if (eventData.event?.value) {
    // 旧版事件: interactive.message.callback_v1
    value = eventData.event.value;
  } else if (eventData.action?.value) {
    // 新版事件: card.action.trigger
    value = eventData.action.value;
  }
  
  if (value && value.action) {
    // 根据不同的动作类型进行处理
    switch (value.action) {
      case 'sign_in':
        // 处理签到动作
        logger.info(`🔄 处理签到动作，学员: ${value.student_name}`);
        // 调用新增记录函数
        const signInResult = await addRecord(client, value, operator, "已到");
        if (signInResult) {
          logger.info(`✅ 签到成功，学员: ${value.student_name}`);
        } else {
          logger.error(`❌ 签到失败，学员: ${value.student_name}`);
        }
        // 独立调用更新按钮状态函数，与新增记录解耦
        await updateCardButtons(client, messageId, value.student_name, "sign_in", value.student_id, value.record_id);
        break;
      
      case 'ask_for_leave':
        // 处理请假动作
        logger.info(`🔄 处理请假动作，学员: ${value.student_name}`);
        // 调用新增记录函数
        const askForLeaveResult = await addRecord(client, value, operator, "请假");
        if (askForLeaveResult) {
          logger.info(`✅ 请假成功，学员: ${value.student_name}`);
        } else {
          logger.error(`❌ 请假失败，学员: ${value.student_name}`);
        }
        // 独立调用更新按钮状态函数，与新增记录解耦
        await updateCardButtons(client, messageId, value.student_name, "ask_for_leave", value.student_id, value.record_id);
        break;
      
      case 'one_click_sign_in':
        // 处理一键签到动作
        logger.info(`🔄 处理一键签到动作`);
        logger.info(`📝 一键签到记录ID: ${value.record_id}`);
        // 这里可以实现一键签到的逻辑
        break;
      
      case 'add_makeup_student':
        // 处理补课学员动作
        logger.info(`🔄 处理补课学员动作`);
        logger.info(`📝 补课学员记录ID: ${value.record_id}`);
        // 这里可以实现添加补课学员的逻辑
        break;
      
      default:
        logger.warn(`⚠️  未知的动作类型: ${value.action}`);
    }
  } else {
    logger.warn(`⚠️  无法提取有效事件数据，value或value.action不存在`);
    logger.warn(`📋 事件数据结构:`, JSON.stringify(eventData, null, 2));
  }

  return response;
};

/**
 * 处理卡片动作触发事件
 * @param {object} client - Lark 客户端实例
 * @param {object} eventData - 事件数据
 * @returns {object} 响应对象
 */
exports.handleCardActionTrigger = async function (client, eventData) {
  // 直接调用现有的handleCardCallback函数处理，因为它们的处理逻辑相同
  return await exports.handleCardCallback(client, eventData);
};