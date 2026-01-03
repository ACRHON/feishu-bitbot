const { logger } = require('./src/utils');
const { getClient } = require('./src/lark-client');
const { courseCache, clearAllCaches } = require('./src/cache');

// 清空所有日历和日程的函数
async function clearAllCalendarsAndEvents() {
  logger.info(`🔄 开始清空所有日历和日程...`);
  
  const client = getClient();
  
  try {
    // 1. 获取所有日历列表
    logger.info(`📅 正在获取所有日历列表...`);
    const calendarListResult = await client.request({
      method: 'GET',
      url: `/open-apis/calendar/v4/calendars`
    });
    
    if (!calendarListResult || !calendarListResult.data || !Array.isArray(calendarListResult.data.calendar_list)) {
      logger.error(`❌ 无法获取日历列表: ${JSON.stringify(calendarListResult)}`);
      return;
    }
    
    const calendars = calendarListResult.data.calendar_list;
    logger.info(`✅ 成功获取 ${calendars.length} 个日历`);
    // 输出所有日历的详细信息
    calendars.forEach((calendar, index) => {
      logger.info(`📅 日历 ${index + 1}: ${calendar.summary} (ID: ${calendar.calendar_id}, Type: ${calendar.type}, Owner: ${calendar.owner})`);
    });
    
    // 2. 遍历每个日历，直接删除日历
    for (const calendar of calendars) {
      const calendarId = calendar.calendar_id;
      const calendarSummary = calendar.summary;
      
      logger.info(`📅 正在处理日历: ${calendarSummary} (ID: ${calendarId})`);
      
      // 直接删除日历
      try {
        logger.info(`📅 正在直接删除日历: ${calendarSummary} (ID: ${calendarId})`);
        await client.request({
          method: 'DELETE',
          url: `/open-apis/calendar/v4/calendars/${calendarId}`
        });
        logger.info(`✅ 成功删除日历: ${calendarSummary}`);
      } catch (error) {
        logger.error(`❌ 删除日历失败: ${calendarId}, 错误: ${error.message}`);
        logger.error(`📅 错误详情: ${JSON.stringify(error, null, 2)}`);
      }
    }
    
    // 3. 清空本地缓存，确保下次运行时重新创建所有日程
    logger.info(`📦 正在清空本地缓存...`);
    clearAllCaches();
    logger.info(`✅ 本地缓存清空完成`);
    
    logger.info(`✅ 所有日历和日程清空完成`);
  } catch (error) {
    logger.error(`❌ 清空日历和日程失败: ${error.message}`);
    logger.error(error.stack);
  }
}

// 调用函数执行清空操作
clearAllCalendarsAndEvents().then(() => {
  logger.info(`✅ 日历和日程清空脚本执行完成`);
  process.exit(0);
}).catch((error) => {
  logger.error(`❌ 日历和日程清空脚本执行失败: ${error.message}`);
  process.exit(1);
});
