const HandlerBase = require('./handler-base');
const { logger } = require('../utils');

/**
 * 事件解析处理器
 */
class EventParser extends HandlerBase {
  /**
   * 处理事件解析
   * @param {object} context - 事件上下文
   * @returns {Promise<boolean>} 解析结果
   */
  async process(context) {
    logger.debug(`🔧 开始解析事件: ${context.eventType}`);
    
    // 根据事件类型解析事件数据
    const parsedData = this.parseEventData(context.eventType, context.eventData);
    context.parsedEvent = parsedData;
    
    logger.debug(`✅ 事件解析完成: ${context.eventType}`);
    return true;
  }
  
  /**
   * 解析事件数据
   * @param {string} eventType - 事件类型
   * @param {object} eventData - 原始事件数据
   * @returns {object} 解析后的事件数据
   */
  parseEventData(eventType, eventData) {
    // 兼容不同的事件格式
    if (eventType === 'card.action.trigger') {
      return this.parseCardActionEvent(eventData);
    } else if (eventType === 'im.message.receive_v1') {
      return this.parseMessageReceiveEvent(eventData);
    } else if (eventType.startsWith('drive.file.bitable_')) {
      return this.parseBitableEvent(eventData);
    }
    
    // 默认直接返回原始数据
    return eventData;
  }
  
  /**
   * 解析卡片动作事件
   * @param {object} eventData - 原始事件数据
   * @returns {object} 解析后的事件数据
   */
  parseCardActionEvent(eventData) {
    // 兼容多种事件格式
    let parsed = {};
    
    if (eventData.action && eventData.context) {
      // HTTP回调事件格式
      parsed = {
        cardId: eventData.context.card_id,
        openMessageId: eventData.context.open_message_id,
        action: eventData.action.value.action,
        studentId: eventData.action.value.student_id,
        elementId: eventData.action.element_id,
        value: eventData.action.value,
        raw: eventData
      };
    } else if (eventData.event?.type === 'card.action.trigger') {
      // 长连接事件格式（旧格式）
      parsed = {
        cardId: eventData.event.context.card_id,
        openMessageId: eventData.event.context.open_message_id,
        action: eventData.event.action.value.action,
        studentId: eventData.event.action.value.student_id,
        elementId: eventData.event.action.element_id,
        value: eventData.event.action.value,
        raw: eventData
      };
    } else if (eventData.context?.open_message_id) {
      // 长连接事件格式（新格式）
      parsed = {
        cardId: null,
        openMessageId: eventData.context.open_message_id,
        action: eventData.action.value.action,
        studentId: eventData.action.value.student_id,
        elementId: eventData.action.value.element_id || eventData.action.element_id,
        value: eventData.action.value,
        raw: eventData
      };
    }
    
    return parsed;
  }
  
  /**
   * 解析消息接收事件
   * @param {object} eventData - 原始事件数据
   * @returns {object} 解析后的事件数据
   */
  parseMessageReceiveEvent(eventData) {
    // 添加空值检查，处理不同格式的事件数据
    let event = eventData.event;
    if (!event) {
      // 兼容长连接事件格式
      event = eventData;
    }
    
    // 确保event.message存在
    const message = event.message || {};
    const sender = event.sender || {};
    
    return {
      messageId: message.message_id,
      chatId: message.chat_id,
      senderId: sender.sender_id?.open_id || sender.sender_id?.union_id,
      messageType: message.message_type,
      content: message.content ? JSON.parse(message.content) : {},
      raw: eventData
    };
  }
  
  /**
   * 解析多维表格事件
   * @param {object} eventData - 原始事件数据
   * @returns {object} 解析后的事件数据
   */
  parseBitableEvent(eventData) {
    // 兼容不同的多维表格事件格式
    const fileToken = eventData.file_token || eventData.resource?.file_token;
    const tableId = eventData.table_id || eventData.resource?.table_id;
    
    const parsed = {
      fileToken: fileToken,
      tableId: tableId,
      recordId: eventData.event?.record?.record_id,
      fieldName: eventData.event?.field?.name,
      raw: eventData
    };
    
    // 兼容 2025-12 飞书新格式：记录数据在 action_list[].after_value
    if (!parsed.recordId && Array.isArray(eventData.action_list)) {
      const first = eventData.action_list[0];
      parsed.recordId = first?.record_id;
      parsed.action    = first?.action;          // record_added / record_edited
      parsed.fields    = first?.after_value?.reduce((acc, v) => {
        // after_value 是数组，把 field_id → 真实值
        acc[v.field_id] = v.field_value;
        return acc;
      }, {});
    }
    
    return parsed;
  }
}

module.exports = EventParser;
