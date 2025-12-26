const Lark = require('@larksuiteoapi/node-sdk');
const config = require('./config');

// 导入进程守护模块，确保每次只有一个实例在运行
const { initProcessGuard } = require('./src/process-guard');

// 初始化进程守护
if (!initProcessGuard()) {
  process.exit(1);
}

// 导入模块
const { getClient, createWSClient, validateConfig } = require('./src/lark-client');
const { hasValidBaseConfig, getTableConfigByName } = require('./src/base-operations');
const { checkBaseRecords, updateRecordTimer, getTimerCount } = require('./src/timer-manager');
const { handleCardCallback, handleCardActionTrigger } = require('./src/button-handler');
const { logger } = require('./src/utils');
const queue = require('./src/infra/queue');
const pipelineManager = require('./src/pipeline/pipeline-manager');
const pluginManager = require('./src/plugins/plugin-manager');

// 初始化队列事件监听
function initQueueEvents() {
  // 任务添加事件
  queue.on('add', (data) => {
    logger.info('任务添加到队列', {
      jobId: data.jobId,
      jobName: data.jobName,
      traceId: data.traceId
    });
  });
  
  // 任务完成事件
  queue.on('completed', (data) => {
    logger.info('任务执行完成', {
      jobId: data.jobId,
      traceId: data.traceId,
      result: data.result
    });
  });
  
  // 任务失败事件
  queue.on('error', (data) => {
    logger.error('任务执行失败', {
      jobId: data.jobId,
      traceId: data.traceId,
      error: data.error
    });
  });
}

// 调用队列事件初始化函数
initQueueEvents();

// 创建客户端
const client = getClient();

// 启动 WebSocket 长连接
async function startWebSocket() {
  try {
    console.log('=== 飞书机器人 ===');
    
    // 验证配置
    if (!validateConfig()) {
      process.exit(1);
    }
    
    console.log('正在启动 WebSocket 长连接...');
    
    // 创建 WebSocket 客户端
    const wsClient = createWSClient();
    
    // 初始化插件管理器
    await pluginManager.initialize();
    
    // 初始化事件流水线
    pipelineManager.initialize();
    
    // 注册所有可能的事件类型
    const eventDispatcher = new Lark.EventDispatcher({});
    
    // 获取插件管理器中注册的所有事件类型
    const registeredEvents = pluginManager.getRegisteredEvents();
    logger.info(`📋 已注册的事件类型: ${registeredEvents.join(', ')}`);
    
    // 为每个已注册的事件类型创建处理器
    for (const eventType of registeredEvents) {
      eventDispatcher.register({ 
        [eventType]: async (eventData) => {
          try {
            logger.info(`📥 接收到事件: ${eventType}`);
            logger.debug(`📋 事件数据: ${JSON.stringify(eventData, null, 2)}`);
            
            // 异步处理，放入队列
            queue.pushJob(async () => {
              try {
                // 使用事件流水线处理事件
                await pipelineManager.execute(eventType, eventData);
              } catch (error) {
                logger.error(`❌ 事件处理失败:`, error.message);
                logger.error(error.stack);
              }
            });
          } catch (error) {
            logger.error(`❌ 处理${eventType}事件失败: ${error.message}`);
            logger.error(error.stack);
          }
        }
      });
    }
    
    // 启动 WebSocket 并注册事件调度器
    await wsClient.start({
      eventDispatcher: eventDispatcher
    });
    
    // 启动时检查一次多维表格记录（放入队列）
    queue.pushJob(() => checkBaseRecords(client));
    
    // 每隔一段时间检查一次多维表格记录，确保没有遗漏
    setInterval(() => {
      queue.pushJob(() => checkBaseRecords(client));
    }, 60 * 60 * 1000); // 每60分钟检查一次
    
    console.log('✅ WebSocket 长连接已启动');
    
  } catch (error) {
    console.error('❌ 启动 WebSocket 失败:', error.message);
    if (error.response) {
      console.error('📋 错误响应:', error.response.data);
    }
    process.exit(1);
  }
}

// 启动应用
startWebSocket();
