const { logger } = require('../../utils');

/**
 * 消息接收事件插件
 */
module.exports = {
  name: 'message-receive-plugin',
  
  /**
   * 处理消息接收事件
   * @param {string} eventType - 事件类型
   * @param {object} eventData - 事件数据
   */
  async handleEvent(eventType, eventData) {
    try {
      logger.info(`📩 接收到消息事件: ${eventType}`);
      
      // 提取消息数据
      const event = eventData?.event || eventData;
      const message = event?.message;
      const sender = event?.sender;
      
      if (message && sender) {
        // 提取消息内容
        let content = '';
        if (message.content) {
          try {
            const contentObj = JSON.parse(message.content);
            content = contentObj.text || contentObj.content || JSON.stringify(contentObj);
          } catch (e) {
            content = message.content;
          }
        }
        
        // 提取发送者信息
        const senderName = sender.sender_name?.nickname || sender.sender_name?.en_name || '未知用户';
        const senderId = sender.sender_id?.open_id || sender.sender_id?.user_id || '未知ID';
        
        // 提取聊天信息
        const chatId = message.chat_id || '未知聊天室';
        const messageType = message.message_type || '未知类型';
        const messageId = message.message_id || '';
        
        // 打印消息内容和发送者信息
        logger.info(`💬 [${messageType}] ${senderName} (${senderId}) 在 ${chatId} 中发送: ${content}`);
        
        // 检查是否@了机器人
        if (content && content.includes('@机器人') || content.includes('@飞书机器人')) {
          logger.info(`🤖 检测到@机器人，准备回复"收到"`);
          
          // 从上下文获取解析后的事件数据
          const parsedEvent = eventData.parsedEvent || {};
          
          // 获取client实例
          const { getClient } = require('../../lark-client');
          const clientInstance = getClient();
          
          try {
            // 构建回复消息
            const replyContent = {
              text: '收到'
            };
            
            // 发送回复消息
            const response = await clientInstance.im.message.create({
              params: {
                receive_id_type: 'chat_id',
              },
              data: {
                receive_id: chatId,
                msg_type: 'text',
                content: JSON.stringify(replyContent),
                // 回复消息时需要指定父消息ID
                reply_message_id: messageId
              },
            });
            
            logger.info(`✅ 回复"收到"成功，message_id: ${response.data.message_id}`);
          } catch (replyError) {
            logger.error(`❌ 回复消息失败: ${replyError.message}`);
            logger.error(replyError.stack);
          }
        }
      } else {
        logger.debug(`📋 消息事件数据: ${JSON.stringify(eventData, null, 2)}`);
      }
      
      // 消息接收事件的基本处理逻辑
      // 实际的消息处理会由策略管理器处理
      
      return true;
    } catch (error) {
      logger.error(`❌ 处理消息事件失败: ${error.message}`);
      logger.error(error.stack);
      logger.debug(`📋 错误事件数据: ${JSON.stringify(eventData, null, 2)}`);
      return false;
    }
  }
};
