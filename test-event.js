const Lark = require('@larksuiteoapi/node-sdk');
const config = require('./config');

// 创建客户端配置
const clientConfig = {
  appId: config.feishu.appId,
  appSecret: config.feishu.appSecret,
  loggerLevel: Lark.LoggerLevel.debug
};

// 创建WebSocket客户端
const wsClient = new Lark.WSClient(clientConfig);

console.log('=== 测试飞书WebSocket事件监听 ===');
console.log('appId:', config.feishu.appId);
console.log('appSecret:', config.feishu.appSecret);

// 启动WebSocket连接并测试事件监听
async function testWebSocket() {
  try {
    console.log('正在启动WebSocket连接...');
    
    // 启动WebSocket并注册事件
    await wsClient.start({
      eventDispatcher: new Lark.EventDispatcher({}).register({
        'drive.file.bitable_record_changed_v1': async (eventData) => {
          console.log('\n🔔 收到多维表格记录变更事件');
          console.log('完整事件数据:', JSON.stringify(eventData, null, 2));
        },
        
        'drive.file.bitable_field_changed_v1': async (eventData) => {
          console.log('\n🔔 收到多维表格字段变更事件');
          console.log('完整事件数据:', JSON.stringify(eventData, null, 2));
        },
        
        // 监听所有事件，用于调试
        '*': async (eventData) => {
          console.log('\n🔔 收到未知事件类型:', eventData.header?.event_type);
          console.log('事件数据:', JSON.stringify(eventData, null, 2));
        }
      })
    });
    
    console.log('✅ WebSocket连接已启动，正在监听事件...');
    console.log('请在飞书多维表格中进行操作，观察是否有事件输出');
    
  } catch (error) {
    console.error('❌ 启动WebSocket失败:', error.message);
    console.error('错误详情:', error.stack);
  }
}

testWebSocket();