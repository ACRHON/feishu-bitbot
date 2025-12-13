const Lark = require('@larksuiteoapi/node-sdk');
const config = require('./config');

// 导入模块
const { createClient, createWSClient, validateConfig } = require('./src/lark-client');
const { hasValidBaseConfig, getTableConfigByName } = require('./src/base-operations');
const { checkBaseRecords, updateRecordTimer } = require('./src/timer-manager');
const { handleCardCallback, handleCardActionTrigger } = require('./src/button-handler');
const { logger } = require('./src/utils');

// 创建客户端
const client = createClient();

// 启动 WebSocket 长连接
async function startWebSocket() {
  try {
    console.log('=== 飞书机器人 ===');
    
    // 验证配置
    if (!validateConfig()) {
      process.exit(1);
    }
    
    logger.info('正在启动 WebSocket 长连接...');
    
    // 创建 WebSocket 客户端
    const wsClient = createWSClient();
    
    // 启动 WebSocket 并注册事件
    await wsClient.start({
      eventDispatcher: new Lark.EventDispatcher({}).register({
        'im.message.receive_v1': async (eventData) => {
          const chatId = eventData.message?.chat_id;
          const messageContent = eventData.message?.content;
          
          if (chatId) {
            logger.info(`\n📩 收到消息事件`);
            logger.info(`💬 群聊 chatid: ${chatId}`);
            
            if (messageContent) {
              try {
                const contentObj = JSON.parse(messageContent);
                const text = contentObj.text || '';
                logger.info(`📝 消息内容: ${text}`);
              } catch (e) {
                logger.info(`📝 消息内容: ${messageContent}`);
              }
            }
          }
        },
        
        'drive.file.bitable_record_changed_v1': async (eventData) => {
          logger.info('\n🔔 收到多维表格记录变更事件');
          logger.info('📋 事件类型:', eventData.header?.event_type);
          
          // 获取事件相关的表格信息
          const fileToken = eventData.file_token; // 多维表格ID
          const tableId = eventData.table_id; // 表格ID
          
          // 获取排课管理表格配置
          const scheduleConfig = getTableConfigByName('排课管理');
          
          // 判断是否是排课管理表格的变更事件
          if (fileToken === scheduleConfig.baseId && tableId === scheduleConfig.tableId) {
            logger.info('✅ 这是排课管理表格的变更事件，开始处理...');
            
            const recordId = eventData.event?.record?.record_id;
            if (recordId) {
              logger.info(`📝 变更的记录ID: ${recordId}`);
              // 直接传递表格配置，避免遍历所有表格
              await updateRecordTimer(client, recordId, scheduleConfig);
            } else {
              logger.error('❌ 事件数据中未找到记录ID');
              logger.info('\n🔍 无法获取记录ID，回退到重新检查所有记录...');
              await checkBaseRecords(client);
            }
          } else {
            logger.info('⚠️  这不是排课管理表格的变更事件，跳过处理');
          }
        },
        
        'drive.file.bitable_field_changed_v1': async (eventData) => {
          logger.info('\n🔔 收到多维表格字段变更事件');
          logger.info('📋 事件类型:', eventData.header?.event_type);
          
          // 获取事件相关的表格信息
          const fileToken = eventData.file_token; // 多维表格ID
          const tableId = eventData.table_id; // 表格ID
          
          // 获取排课管理表格配置
          const scheduleConfig = getTableConfigByName('排课管理');
          
          // 判断是否是排课管理表格的变更事件
          if (fileToken === scheduleConfig.baseId && tableId === scheduleConfig.tableId) {
            logger.info('✅ 这是排课管理表格的变更事件，开始处理...');
            
            const changedFieldName = eventData.event?.field?.name;
            
            // 检查是否是时间字段更新
            if (changedFieldName === scheduleConfig.timeFieldName || changedFieldName === scheduleConfig.endTimeFieldName) {
              logger.info(`✅ 检测到排课管理表格的 ${changedFieldName} 字段更新`);
              
              const recordId = eventData.event?.record?.record_id;
              if (recordId) {
                logger.info(`📝 变更的记录ID: ${recordId}`);
                // 直接传递表格配置，避免遍历所有表格
                await updateRecordTimer(client, recordId, scheduleConfig);
              } else {
                logger.error('❌ 事件数据中未找到记录ID');
                logger.info('📝 事件详细信息:', JSON.stringify(eventData, null, 2));
                logger.info('\n🔍 无法获取记录ID，回退到重新检查所有记录...');
                await checkBaseRecords(client);
              }
            } else {
              logger.info(`⚠️  检测到排课管理表格的其他字段更新，跳过处理: ${changedFieldName}`);
            }
          } else {
            logger.info('⚠️  这不是排课管理表格的变更事件，跳过处理');
          }
        },
        
        // 监听卡片按钮回调事件（支持两种事件类型）
        'interactive.message.callback_v1': async (eventData) => {
          return await handleCardCallback(client, eventData);
        },
        
        // 监听卡片动作触发事件
        'card.action.trigger': async (eventData) => {
          return await handleCardActionTrigger(client, eventData);
        }
      })
    });
    
    // 启动时检查一次多维表格记录
    await checkBaseRecords(client);
    
    // 每隔一段时间检查一次多维表格记录，确保没有遗漏
    setInterval(async () => {
      await checkBaseRecords(client);
    }, 30 * 60 * 1000); // 每30分钟检查一次
    
    logger.info('✅ WebSocket 长连接已启动');
    
  } catch (error) {
    logger.error('❌ 启动 WebSocket 失败:', error.message);
    if (error.response) {
      logger.error('📋 错误响应:', error.response.data);
    }
    process.exit(1);
  }
}

// 启动应用
startWebSocket();