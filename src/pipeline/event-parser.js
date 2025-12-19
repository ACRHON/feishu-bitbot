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
    return {
      messageId: eventData.event.message.message_id,
      chatId: eventData.event.message.chat_id,
      senderId: eventData.event.sender.sender_id?.open_id || eventData.event.sender.sender_id?.union_id,
      messageType: eventData.event.message.message_type,
      content: JSON.parse(eventData.event.message.content),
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
    
    return {
      fileToken: fileToken,
      tableId: tableId,
      recordId: eventData.event?.record?.record_id,
      fieldName: eventData.event?.field?.name,
      raw: eventData
    };
  }
}

module.exports = EventParser;
