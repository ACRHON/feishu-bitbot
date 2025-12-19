const Lark = require('@larksuiteoapi/node-sdk');
const config = require('./config');

// 导入进程守护模块，确保每次只有一个实例在运行
const { initProcessGuard } = require('./src/process-guard');

// 初始化进程守护
if (!initProcessGuard()) {
  process.exit(1);
}

// 导入模块
const { createClient, createWSClient, validateConfig } = require('./src/lark-client');// 导入模块
const { hasValidBaseConfig, getTableConfigByName } = require('./src/base-operations');
const { checkBaseRecords, updateRecordTimer, getTimerCount } = require('./src/timer-manager');
const { handleCardCallback, handleCardActionTrigger } = require('./src/button-handler');
const { logger } = require('./src/utils');
const { ioQueue, onQueueEvent } = require('./src/queue');
const pipelineManager = require('./src/pipeline/pipeline-manager');
const pluginManager = require('./src/plugins/plugin-manager');

// 初始化队列事件监听
function initQueueEvents() {
  // 任务添加事件
  onQueueEvent('add', (data) => {
    console.log(JSON.stringify({
      level: 'info',
      message: '任务添加到队列',
      data: data,
      timestamp: new Date().toISOString()
    }));
  });
  
  // 任务完成事件
  onQueueEvent('completed', (data) => {
    console.log(JSON.stringify({
      level: 'info',
      message: '任务执行完成',
      data: data,
      timestamp: new Date().toISOString()
    }));
  });
  
  // 任务失败事件
  onQueueEvent('error', (data) => {
    console.log(JSON.stringify({
      level: 'error',
      message: '任务执行失败',
      data: data,
      timestamp: new Date().toISOString()
    }));
  });
}

// 调用队列事件初始化函数
initQueueEvents();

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
    
    console.log('正在启动 WebSocket 长连接...');
    
    // 创建 WebSocket 客户端
    const wsClient = createWSClient();
    
    // 初始化插件管理器
    await pluginManager.initialize();
    
    // 初始化事件流水线
    pipelineManager.initialize();
    
    // 启动 WebSocket 并注册事件
    await wsClient.start({
      eventDispatcher: new Lark.EventDispatcher({}).register({
        // 统一事件处理入口，使用责任链流水线
        '*': async (eventData) => {
          const eventType = eventData.header?.event_type || eventData.event_type || 'unknown';
          
          // 异步处理，放入队列
          ioQueue.add(async () => {
            try {
              // 使用事件流水线处理事件
              await pipelineManager.execute(eventType, eventData);
            } catch (error) {
              console.error(`❌ 事件处理失败:`, error.message);
              console.error(error.stack);
            }
          });
        }
      })
    });
    
    // 启动时检查一次多维表格记录（放入队列）
    ioQueue.add(() => checkBaseRecords(client));
    
    // 每隔一段时间检查一次多维表格记录，确保没有遗漏
    setInterval(() => {
      ioQueue.add(() => checkBaseRecords(client));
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
