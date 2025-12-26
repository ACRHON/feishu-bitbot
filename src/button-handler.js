const Lark = require('@larksuiteoapi/node-sdk');
const config = require('../config');
const { logger } = require('./utils');
const { getTableConfigByName, createBaseRecord, buildRecordData, addRecord, hasRecord, safeAddRecord, deleteAbsentRecord } = require('./base-operations');
const { updateCardButtons, updateCardElement, batchUpdateCardElements, messageCardMap, recordMessageMap } = require('./card-builder');
const { ioQueue } = require('./queue');
const pMap = require('p-map');
const strategyManager = require('./strategies'); // 导入策略管理器


/**
 * 处理卡片按钮回调事件
 * @param {object} client - Lark 客户端实例
 * @param {object} eventData - 事件数据
 * @returns {object} 响应对象
 */
exports.handleCardCallback = async function (client, eventData) {
  console.log("handleCardCallback", eventData)
  try {
    // 输出事件类型，便于调试
    const eventType = eventData.event_type || 'unknown';
    console.log(`\n\n==========================================`);
    console.log(`📥 收到${eventType}事件`);
    console.log(`📅 事件时间: ${new Date().toISOString()}`);
    
    // 解析事件数据，兼容多种事件格式
    const event = eventData;
    console.log('\n🔍 完整事件数据:');
    // 使用自定义函数处理循环引用，避免JSON.stringify失败
    const safeStringify = (obj) => {
      const seen = new Set();
      return JSON.stringify(obj, (key, value) => {
        if (typeof value === 'object' && value !== null) {
          if (seen.has(value)) {
            return '[Circular]';
          }
          seen.add(value);
        }
        return value;
      }, 2);
    };
    console.log(safeStringify(event));
    
    // 提取事件关键信息，兼容多种事件格式
    let cardId, action, studentId, openMessageId, elementId, value;
    console.log("收到事件" + event.event_type)
    // 兼容不同的事件格式
    if (event.event_type === 'card.action.trigger') {
      // 长连接事件格式（新格式）
      console.log('\n📋 事件格式: 长连接事件格式（新格式）');
      cardId = null; // 在新格式中，card_id可能不存在于回调中
      openMessageId = event.context.open_message_id;
      action = event.action.value.action;
      studentId = event.action.value.student_id;
      elementId = event.action.value.element_id || event.action.element_id;
      value = event.action.value;
    } else if (event.event?.type === 'card.action.trigger') {
      // 长连接事件格式（旧格式）
      console.log('\n📋 事件格式: 长连接事件格式（旧格式）');
      cardId = event.event.context.card_id;
      openMessageId = event.event.context.open_message_id;
      action = event.event.action.value.action;
      studentId = event.event.action.value.student_id;
      elementId = event.event.action.element_id;
      value = event.event.action.value;
    } else if (event.action && event.context) {
      // HTTP回调事件格式
      console.log('\n📋 事件格式: HTTP回调事件格式');
      cardId = event.context.card_id;
      openMessageId = event.context.open_message_id;
      action = event.action.value.action;
      studentId = event.action.value.student_id;
      elementId = event.action.element_id;
      value = event.action.value;
    } else {
      console.error('\n❌ 无法解析事件数据格式:');
      console.error(JSON.stringify(event, null, 2));
      return {
        code: 0,
        msg: 'success',
        toast: {
          type: 'error',
          content: '操作失败，无法解析事件',
        },
      };
    }
    
    // 输出提取的关键信息
    console.log('\n🔑 提取的关键信息:');
    console.log(`   - cardId: ${cardId}`);
    console.log(`   - openMessageId: ${openMessageId}`);
    console.log(`   - action: ${action}`);
    console.log(`   - studentId: ${studentId}`);
    console.log(`   - elementId: ${elementId}`);
    console.log(`   - value: ${JSON.stringify(value, null, 2)}`);

    // 使用open_message_id检索对应的card_id（如果card_id为空）
    let actualCardId = cardId;
    
    // 1. 检查messageCardMap是否已经包含openMessageId
    console.log(`\n🔍 步骤1: 检查messageCardMap是否已经包含openMessageId: ${openMessageId}`);
    let cardInfoFromMap = messageCardMap.get(openMessageId);
    if (cardInfoFromMap) {
      console.log(`✅ 直接使用openMessageId找到卡片信息`);
    } else {
      // 2. 尝试从事件中获取message_id
      const messageIdFromEvent = event.message_id || event.event?.message_id;
      console.log(`\n🔍 步骤2: 尝试从事件中获取message_id: ${messageIdFromEvent}`);
      
      // 如果有message_id，尝试使用message_id获取卡片信息
      if (messageIdFromEvent) {
        console.log(`   - 尝试使用messageIdFromEvent查找卡片信息: ${messageIdFromEvent}`);
        cardInfoFromMap = messageCardMap.get(messageIdFromEvent);
        // console.log(`   - 获取到的cardInfo: ${JSON.stringify(cardInfoFromMap, null, 2)}`);
        
        // 如果找到卡片信息，将openMessageId也作为键存储到messageCardMap中
        if (cardInfoFromMap) {
          console.log(`✅ 使用messageIdFromEvent找到卡片信息，将openMessageId也作为键存储`);
          messageCardMap.set(openMessageId, cardInfoFromMap);
          // 同时将openMessageId与recordId关联
          if (value.record_id) {
            recordMessageMap.set(value.record_id, openMessageId);
          }
        }
      }
    }
    

    
    // 如果找到了卡片信息，更新actualCardId
    if (cardInfoFromMap && cardInfoFromMap.card_id) {
      actualCardId = cardInfoFromMap.card_id;
      console.log(`✅ 已更新为映射的card_id: ${actualCardId}`);
    } else {
      console.log(`⚠️  未找到对应的卡片信息`);
    }
    
    console.log(`\n📋 messageCardMap当前状态:`);
    console.log(`   - 大小: ${messageCardMap.size}`);
    console.log(`   - 所有键: ${Array.from(messageCardMap.keys()).join(', ')}`);
    console.log(`   - 详细内容:`);
    for (const [key, value] of messageCardMap.entries()) {
      console.log(`     - ${key}: ${JSON.stringify(value, null, 2)}`);
    }
    
    // 确定操作名称
    let actionName;
    // 提取学生名字
    const studentName = value.student_name || studentId;
    
    // 使用策略管理器获取动作名称
    actionName = strategyManager.getActionName(action, { studentName });
    console.log(`操作已处理: ${actionName}`);

    // 响应回调，返回Toast提示
    // 注意：根据飞书API要求，必须先返回响应，再异步执行卡片更新和数据添加操作
    // 飞书要求响应必须包含code字段，0表示成功
    const response = {
      code: 0,
      msg: 'success',
      toast: {
        type: 'success',
        content: `正在为 ${actionName} 操作，请稍后...`,
      },
    };
    
    // 先返回响应，不等待队列处理完成
    // 这可以确保飞书API不会超时，同时用户能及时看到操作结果
    const responseToReturn = response;
    
    // 将任务添加到队列中，不等待执行完成
    // 注意：移除了await关键字，直接调用ioQueue.add()
    ioQueue.add(async () => {
      try {
        // 准备上下文
        const context = {
          client,
          studentId,
          studentName,
          value,
          event,
          openMessageId,
          recordMessageMap,
          messageCardMap
        };
        
        // 使用策略管理器执行策略
        await strategyManager.execute(action, context);
        console.log(`✅ 操作 ${actionName} 执行成功`);
      } catch (error) {
        console.error(`❌ 操作 ${actionName} 执行失败:`, error.message);
        console.error(`📝 错误详情:`, error.stack);
        if (error.response) {
          console.error('📝 错误响应数据:', JSON.stringify(error.response?.data, null, 4));
        }
      }
    }, { priority: 1 }); // 设置最高优先级，确保任务被尽快执行
    
    // 立即返回响应，不等待队列处理完成
    return responseToReturn;
  } catch (error) {
    console.error('处理卡片回调失败:', error);
    return {
      code: 0,
      msg: 'success',
      toast: {
        type: 'error',
        content: '操作失败',
      },
    };
  }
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