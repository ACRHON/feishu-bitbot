const { logger } = require('./src/utils');
const { getClient } = require('./src/lark-client');

// 测试脚本：创建共享日历，配置访问控制，创建测试日程
async function testCalendar() {
  logger.info(`🔄 开始测试日历功能...`);
  
  const client = getClient();
  
  try {
    // 步骤1：创建共享日历
    logger.info(`📅 步骤1：创建共享日历...`);
    const createCalendarResult = await client.request({
      method: 'POST',
      url: `/open-apis/calendar/v4/calendars`,
      data: {
        summary: "课程日历测试",
        permissions: "private",
        description: "老师课程日程容器测试"
      }
    });
    
    if (!createCalendarResult || !createCalendarResult.data || !createCalendarResult.data.calendar) {
      logger.error(`❌ 创建共享日历失败: ${JSON.stringify(createCalendarResult)}`);
      return;
    }
    
    const calendar = createCalendarResult.data.calendar;
    const calendarId = calendar.calendar_id;
    logger.info(`✅ 成功创建共享日历: ${calendar.summary} (ID: ${calendarId})`);
    
    // 步骤2：为老师配置访问控制（假设老师的用户ID为"user_123456"，实际应该从教师信息表获取）
    logger.info(`📅 步骤2：为老师配置访问控制...`);
    try {
      const addTeacherAclResult = await client.request({
        method: 'POST',
        url: `/open-apis/calendar/v4/calendars/${calendarId}/acls`,
        data: {
          role: "reader",
          scope: {
            type: "user",
            user_id: "user_123456" // 这里应该替换为实际的老师用户ID
          }
        }
      });
      logger.info(`✅ 成功为老师配置访问控制`);
    } catch (error) {
      logger.error(`⚠️  为老师配置访问控制失败（可能是测试环境没有真实用户ID）: ${error.message}`);
    }
    
    // 步骤3：为负责人配置访问控制（假设负责人的用户ID为"user_654321"，实际应该从配置获取）
    logger.info(`📅 步骤3：为负责人配置访问控制...`);
    try {
      const addOwnerAclResult = await client.request({
        method: 'POST',
        url: `/open-apis/calendar/v4/calendars/${calendarId}/acls`,
        data: {
          role: "owner",
          scope: {
            type: "user",
            user_id: "user_654321" // 这里应该替换为实际的负责人用户ID
          }
        }
      });
      logger.info(`✅ 成功为负责人配置访问控制`);
    } catch (error) {
      logger.error(`⚠️  为负责人配置访问控制失败（可能是测试环境没有真实用户ID）: ${error.message}`);
    }
    
    // 步骤4：创建测试日程
    logger.info(`📅 步骤4：创建测试日程...`);
    
    // 获取当前时间和结束时间（1小时后）
    const now = new Date();
    const startTime = now.getTime();
    const endTime = now.getTime() + 60 * 60 * 1000;
    
    const createEventResult = await client.request({
      method: 'POST',
      url: `/open-apis/calendar/v4/calendars/${calendarId}/events`,
      data: {
        summary: "测试课程",
        description: "这是一个测试课程日程",
        start_time: {
          timestamp: Math.floor(startTime / 1000),
          time_zone: "Asia/Shanghai"
        },
        end_time: {
          timestamp: Math.floor(endTime / 1000),
          time_zone: "Asia/Shanghai"
        },
        visibility: "default",
        free_busy_status: "busy",
        need_notification: true
      }
    });
    
    if (!createEventResult || !createEventResult.data || !createEventResult.data.event) {
      logger.error(`❌ 创建测试日程失败: ${JSON.stringify(createEventResult)}`);
      return;
    }
    
    const event = createEventResult.data.event;
    logger.info(`✅ 成功创建测试日程: ${event.summary} (ID: ${event.event_id})`);
    logger.info(`📅 日程时间: ${new Date(startTime).toLocaleString()} - ${new Date(endTime).toLocaleString()}`);
    logger.info(`📅 日历ID: ${calendarId}`);
    
    // 步骤5：验证创建的日历和日程
    logger.info(`📅 步骤5：验证创建的日历和日程...`);
    
    // 查询日历信息
    const getCalendarResult = await client.request({
      method: 'GET',
      url: `/open-apis/calendar/v4/calendars/${calendarId}`
    });
    
    if (getCalendarResult && getCalendarResult.data && getCalendarResult.data.calendar) {
      logger.info(`✅ 成功获取日历信息: ${getCalendarResult.data.calendar.summary}`);
    } else {
      logger.error(`❌ 获取日历信息失败: ${JSON.stringify(getCalendarResult)}`);
    }
    
    // 查询日历的日程列表
    const getEventsResult = await client.request({
      method: 'GET',
      url: `/open-apis/calendar/v4/calendars/${calendarId}/events`
    });
    
    if (getEventsResult && getEventsResult.data && Array.isArray(getEventsResult.data.items)) {
      logger.info(`✅ 成功获取日历日程列表，共 ${getEventsResult.data.items.length} 个日程`);
      getEventsResult.data.items.forEach((event, index) => {
        logger.info(`📋 日程 ${index + 1}: ${event.summary || '无标题'} (ID: ${event.event_id})`);
      });
    } else {
      logger.error(`❌ 获取日历日程列表失败: ${JSON.stringify(getEventsResult)}`);
    }
    
    logger.info(`✅ 日历功能测试完成`);
    
  } catch (error) {
    logger.error(`❌ 测试日历功能失败: ${error.message}`);
    logger.error(`📅 错误详情: ${JSON.stringify(error, null, 2)}`);
  }
}

// 执行测试脚本
testCalendar().then(() => {
  logger.info(`✅ 测试脚本执行完成`);
  process.exit(0);
}).catch((error) => {
  logger.error(`❌ 测试脚本执行失败: ${error.message}`);
  process.exit(1);
});
