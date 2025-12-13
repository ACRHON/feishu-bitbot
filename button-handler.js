const { logger } = require('./utils');
const { getTableConfigByName, createBaseRecord, buildRecordData } = require('./base-operations');
const { updateCardButtons } = require('./card-builder');

/**
 * 处理按钮点击事件，向多维表格添加记录
 * @param {object} client - Lark 客户端实例
 * @param {object} value - 按钮值对象
 * @param {object} operator - 操作人信息
 * @param {string} status - 签到状态
 * @returns {object|null} 添加结果
 */
exports.handleButtonClick = async function (client, value, operator, status) {
  // 获取对应表格配置
  const tableName = status === "已到" ? "签到记录" : "请假记录";
  const tableConfig = getTableConfigByName(tableName);
  
  if (tableConfig) {
    console.log(`🔧 正在向${tableName}表中新增记录...`);
    
    // 构建新增记录数据
    const recordData = buildRecordData(value, operator, status);
    
    // 新增记录
    const result = await createBaseRecord(client, tableConfig, recordData);
    if (result) {
      console.log(`✅ 学员 ${value.student_name} ${tableName}添加成功`);
    } else {
      console.error(`❌ 学员 ${value.student_name} ${tableName}添加失败`);
    }
    return result;
  } else {
    console.error(`⚠️  未找到${tableName}表配置`);
    return null;
  }
};

/**
 * 处理卡片按钮回调事件
 * @param {object} client - Lark 客户端实例
 * @param {object} eventData - 事件数据
 * @returns {object} 响应对象
 */
exports.handleCardCallback = async function (client, eventData) {
  // 输出完整事件数据，便于调试
  console.log(`\n📥 收到interactive.message.callback_v1事件`);
  console.log(`📋 完整事件数据:`, JSON.stringify(eventData, null, 2));
  
  // 提取回调数据
  const callbackData = eventData.event;
  // 尝试从多个位置获取messageId，使用可选链操作符避免访问undefined属性
  const messageId = eventData.message?.message_id || callbackData?.message_id || eventData.message_id || eventData.context?.open_message_id;
  console.log(`🔍 提取到的messageId: ${messageId}`);

  // 默认响应
  let response = {
    code: 0,
    msg: 'success'
  };

  if (callbackData) {
    // 提取action和value
    const action = callbackData.action;
    const value = callbackData.value;
    
    if (action && value && value.action) {
      // 提取操作人信息
      const operator = callbackData.operator || eventData.operator;
        
        // 根据不同的动作类型进行处理
        switch (value.action) {
          case 'sign_in':
            // 处理签到动作
            const signInResult = await exports.handleButtonClick(client, value, operator, "已到");
            if (signInResult) {
              // 更新卡片按钮状态
              await updateCardButtons(messageId, value.student_name, "sign_in", value.student_id, value.record_id);
            }
            break;
          
          case 'ask_for_leave':
            // 处理请假动作
            const askForLeaveResult = await exports.handleButtonClick(client, value, operator, "请假");
            if (askForLeaveResult) {
              // 更新卡片按钮状态
              await updateCardButtons(messageId, value.student_name, "ask_for_leave", value.student_id, value.record_id);
            }
            break;
          
          case 'one_click_sign_in':
            // 处理一键签到动作
            console.log(`🔄 处理一键签到动作`);
            console.log(`📝 一键签到记录ID: ${value.record_id}`);
            // 这里可以实现一键签到的逻辑
            break;
          
          case 'add_makeup_student':
            // 处理补课学员动作
            console.log(`🔄 处理补课学员动作`);
            console.log(`📝 补课学员记录ID: ${value.record_id}`);
            // 这里可以实现添加补课学员的逻辑
            break;
          
          default:
            console.warn(`⚠️  未知的动作类型: ${value.action}`);
        }
    }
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
  // 输出完整事件数据，便于调试
  console.log(`\n📥 收到card.action.trigger事件`);
  console.log(`📋 完整事件数据:`, JSON.stringify(eventData, null, 2));
  
  // 默认响应
  const response = {
    code: 0,
    msg: 'success'
  };
  
  // 直接调用现有的handleCardCallback函数处理，因为它们的处理逻辑相同
  return await exports.handleCardCallback(client, eventData);
};