const { logger } = require('../utils');
const { getClient } = require('../lark-client');
const pMap = require('p-map');
const { courseCache } = require('../cache');

// 缓存用户主日历ID，key为用户ID，value为主日历ID
const userPrimaryCalendarCache = new Map();

// 共享日历ID缓存，使用一个日历来管理所有课程日程
let sharedCalendarId = null;

// 缓存已配置的日历访问控制，key为 `${calendarId}:${userId}`，value为权限角色
const aclCache = new Map();

// 初始化缓存与远程日历的一致性
async function syncCacheWithRemoteCalendar(calendarId, courses) {
  logger.info(`📅 开始同步缓存与远程日历的一致性...`);
  
  const client = getClient();
  try {
    // 计算有效的开始时间和结束时间
    const now = Date.now();
    const oneDayMs = 24 * 60 * 60 * 1000;
    const startTime = Math.floor(now / 1000);
    const endTime = Math.floor((now + 30 * oneDayMs) / 1000);
    
    // 调用飞书API获取日历中的所有日程
    const result = await client.request({
      method: 'GET',
      url: `/open-apis/calendar/v4/calendars/${calendarId}/events`,
      params: {
        // 只查询未来30天的日程
        start_time: startTime,
        end_time: endTime,
        page_size: 100
      }
    });
    
    if (result && result.data && Array.isArray(result.data.items)) {
      logger.info(`📅 从远程日历获取到 ${result.data.items.length} 个日程`);
      
      // 清空现有的courseCache中与日程相关的缓存项
      logger.info(`📦 正在清空现有的日程缓存...`);
      const keys = courseCache.keys();
      for (const key of keys) {
        if (key.startsWith('event_id_')) {
          courseCache.del(key);
        }
      }
      
      // 遍历远程日历中的日程，更新缓存
      logger.info(`📦 正在更新缓存，将远程日程信息保存到本地缓存...`);
      let updatedCount = 0;
      
      // 遍历所有课程，检查是否在远程日历中已存在
      for (const course of courses) {
        const courseName = course.name;
        const courseId = course.id;
        
        // 在远程日程中查找匹配的日程
        // 检查日程描述中是否包含课程的唯一记录ID
        const matchedEvent = result.data.items.find(event => {
          return event.description && event.description.includes(`记录ID: ${courseId}`);
        });
        
        // 如果找到匹配的日程，将其ID保存到缓存中
        if (matchedEvent) {
          const cacheKey = `event_id_${courseId}_${getCurrentWeek()}`;
          courseCache.set(cacheKey, matchedEvent.event_id);
          logger.debug(`✅ 课程 ${courseName} (记录ID: ${courseId}) 的日程已存在于远程日历中，ID: ${matchedEvent.event_id}，已更新到缓存`);
          updatedCount++;
        } else {
          logger.debug(`⚠️  课程 ${courseName} (记录ID: ${courseId}) 的日程不存在于远程日历中`);
        }
      }
      
      logger.info(`✅ 缓存与远程日历同步完成，共更新 ${updatedCount} 个缓存项`);
      return true;
    } else {
      logger.error(`❌ 无法获取远程日程列表: ${JSON.stringify(result)}`);
      return false;
    }
  } catch (error) {
    logger.error(`❌ 同步缓存与远程日历失败: ${error.message}`);
    logger.error(`📋 错误详情: ${JSON.stringify(error.response?.data || {})}`);
    return false;
  }
}

// 分割老师名称，支持多个老师用逗号分隔的情况
function splitTeacherNames(teacherName) {
  if (!teacherName || typeof teacherName !== 'string') {
    return [];
  }
  return teacherName.split(',').map(name => name.trim()).filter(name => name);
}

// 根据课程数据获取颜色，使用预定义的美拉德色系颜色，同课程使用同一种颜色
function getCourseColor(course) {
  // 预定义美拉德色系颜色列表，包括棕色、橙色、深红色、金色等暖色调
  const maillardColors = [
    -6349735,   // 深棕色
    -49407,     // 浅棕色
    -24803,     // 棕褐色
    -14745599,  // 暗橙色
    -62447,     // 橙色
    -13681638,  // 橙红色
    -3573121,   // 深红色
    -16711681,  // 暗红色
    -10011217,  // 金棕色
    -8388480,   // 金色
    -12828863,  // 红棕色
    -3092272,   // 浅橙色
    -14606046,  // 深橙色
    -13311,     // 深棕褐色
    -7650029    // 暖棕色
  ];
  
  // 确保课程名称存在，避免空字符串导致的问题
  const courseName = course.name || "未知课程";
  
  // 生成课程名称的哈希值，确保相同课程名称总是映射到相同的颜色
  let hash = 0;
  for (let i = 0; i < courseName.length; i++) {
    const char = courseName.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // 转换为32位整数
  }
  
  // 取哈希值的绝对值，并对颜色数组长度取模，得到颜色索引
  const colorIndex = Math.abs(hash) % maillardColors.length;
  const selectedColor = maillardColors[colorIndex];
  
  logger.debug(`📋 课程 ${courseName} 使用美拉德色系颜色: ${selectedColor}`);
  return selectedColor;
}

// 获取用户的主日历ID
async function getUserPrimaryCalendarId(userId) {
  // 先从缓存中获取
  if (userPrimaryCalendarCache.has(userId)) {
    logger.info(`📅 从缓存中获取用户 ${userId} 的主日历ID: ${userPrimaryCalendarCache.get(userId)}`);
    return userPrimaryCalendarCache.get(userId);
  }
  
  const client = getClient();
  try {
    // 调用飞书API获取用户的日历列表，查找主日历
    const calendarListResult = await client.request({
      method: 'GET',
      url: `/open-apis/calendar/v4/users/${userId}/calendars`
    });
    
    if (calendarListResult && calendarListResult.data && Array.isArray(calendarListResult.data.calendars)) {
      // 找到主日历（primary类型）
      const primaryCalendar = calendarListResult.data.calendars.find(item => item.calendar.type === 'primary');
      if (primaryCalendar) {
        const calendarId = primaryCalendar.calendar.calendar_id;
        logger.info(`✅ 找到用户 ${userId} 的主日历ID: ${calendarId}`);
        // 缓存主日历ID
        userPrimaryCalendarCache.set(userId, calendarId);
        return calendarId;
      }
      
      logger.error(`❌ 未找到用户 ${userId} 的主日历`);
      return null;
    }
  } catch (error) {
    logger.error(`❌ 获取用户 ${userId} 的主日历ID失败: ${error.message}`);
    if (error.response && error.response.data) {
      logger.error(`📋 API返回错误: ${JSON.stringify(error.response.data, null, 2)}`);
    }
  }
  
  return null;
}

// 创建或获取共享日历
async function getOrCreateSharedCalendar() {
  // 如果已经有共享日历ID，直接返回
  if (sharedCalendarId) {
    logger.info(`📅 使用已存在的共享日历: ${sharedCalendarId}`);
    return sharedCalendarId;
  }
  
  logger.info(`📅 正在创建或获取共享日历...`);
  
  const client = getClient();
  try {
    // 首先查询是否已经存在课程日历
    const calendarsResult = await client.request({
      method: 'GET',
      url: `/open-apis/calendar/v4/calendars`
    });
    
    if (calendarsResult && calendarsResult.data && Array.isArray(calendarsResult.data.calendar_list)) {
      // 查找已存在的课程日历
      const existingCalendar = calendarsResult.data.calendar_list.find(calendar => 
        calendar.summary === "课程日历"
      );
      
      if (existingCalendar) {
        sharedCalendarId = existingCalendar.calendar_id;
        logger.info(`✅ 找到已存在的共享日历: ${existingCalendar.summary} (ID: ${sharedCalendarId})`);
        return sharedCalendarId;
      }
    }
    
    // 创建共享日历
    const createCalendarResult = await client.request({
      method: 'POST',
      url: `/open-apis/calendar/v4/calendars`,
      data: {
        summary: "课程日历",
        permissions: "public",
        description: "所有课程日程容器",
        allow_view_participants: true
      }
    });
    
    if (createCalendarResult && createCalendarResult.data && createCalendarResult.data.calendar) {
      const calendar = createCalendarResult.data.calendar;
      sharedCalendarId = calendar.calendar_id;
      logger.info(`✅ 成功创建共享日历: ${calendar.summary} (ID: ${sharedCalendarId})`);
      return sharedCalendarId;
    } else {
      logger.error(`❌ 创建共享日历失败: ${JSON.stringify(createCalendarResult)}`);
      return null;
    }
  } catch (error) {
    logger.error(`❌ 创建或获取共享日历失败: ${error.message}`);
    if (error.response && error.response.data) {
      logger.error(`📋 API返回错误: ${JSON.stringify(error.response.data, null, 2)}`);
    }
    return null;
  }
}

// 查询飞书日历中是否已经存在该课程的日程
async function checkEventExists(calendarId, course) {
  // 使用排课管理表中的记录唯一id作为日程的唯一标识符
  logger.info(`📅 正在查询日历中是否已存在课程 ${course.name} (记录ID: ${course.id}) 的日程`);
  
  const client = getClient();
  try {
    // 计算查询时间范围，确保start_time和end_time都是有效的数字
    const now = Date.now();
    const oneDayMs = 24 * 60 * 60 * 1000;
    
    // 检查课程开始时间和结束时间是否有效
    const courseStartTime = new Date(course.startTime);
    const courseEndTime = new Date(course.endTime);
    
    // 获取时间戳，确保是有效数字
    const courseStartTimestamp = courseStartTime.getTime();
    const courseEndTimestamp = courseEndTime.getTime();
    
    // 计算start_time和end_time参数
    // 如果课程时间有效，查询课程时间附近的日程（课程开始前30分钟到结束后30分钟）
    // 如果课程时间无效，查询未来30天的日程
    let startTime, endTime;
    if (!isNaN(courseStartTimestamp) && !isNaN(courseEndTimestamp)) {
      startTime = Math.floor((courseStartTimestamp - 30 * 60 * 1000) / 1000); // 课程开始前30分钟
      endTime = Math.floor((courseEndTimestamp + 30 * oneDayMs) / 1000); // 课程结束后30分钟
    } else {
      // 使用默认时间范围：当前时间到未来30天
      startTime = Math.floor(now / 1000);
      endTime = Math.floor((now + 30 * oneDayMs) / 1000);
    }
    
    // 最后验证，确保startTime和endTime都是有效的数字
    if (isNaN(startTime) || isNaN(endTime)) {
      logger.error(`❌ 计算的查询时间无效: startTime=${startTime}, endTime=${endTime}`);
      // 使用绝对安全的默认值
      startTime = Math.floor(now / 1000);
      endTime = Math.floor((now + 30 * oneDayMs) / 1000);
    }
    
    // 调用飞书API查询日程列表
    const result = await client.request({
      method: 'GET',
      url: `/open-apis/calendar/v4/calendars/${calendarId}/events`,
      params: {
        start_time: startTime,
        end_time: endTime,
        page_size: 50
      }
    });
    
    if (result && result.data && Array.isArray(result.data.items)) {
      // 遍历日程列表，检查是否存在相同的课程日程
      for (const event of result.data.items) {
        // 检查日程描述中是否包含课程的唯一记录ID
        // 我们将在创建日程时把排课记录ID存储在描述中
        if (event.description && event.description.includes(`记录ID: ${course.id}`)) {
          logger.info(`⚠️ 日历中已存在课程 ${course.name} (记录ID: ${course.id}) 的日程，跳过创建`);
          // 将已存在的日程ID保存到缓存
          courseCache.set(`event_id_${course.id}_${getCurrentWeek()}`, event.event_id);
          return true;
        }
      }
    }
    
    logger.info(`✅ 日历中不存在课程 ${course.name} (记录ID: ${course.id}) 的日程，可以创建`);
    return false;
  } catch (error) {
    logger.error(`❌ 查询日历日程失败: ${error.message}`);
    if (error.response && error.response.data) {
      logger.error(`📋 API返回错误: ${JSON.stringify(error.response.data, null, 2)}`);
    }
    // 如果查询失败，默认允许创建日程
    return false;
  }
}

// 为用户配置日历访问控制
async function addCalendarAcl(calendarId, userId, role) {
  // 检查userId是否有效，如果无效则直接返回
  if (!userId || userId === undefined || userId === null || userId === '') {
    logger.debug(`📅 用户ID无效: ${userId}，跳过权限配置`);
    return false;
  }
  
  // 生成缓存键
  const cacheKey = `${calendarId}:${userId}`;
  
  // 检查缓存，如果已经配置过相同的权限，则直接返回，避免重复请求
  const cachedRole = aclCache.get(cacheKey);
  if (cachedRole === role) {
    logger.info(`📅 用户 ${userId} 已经配置了 ${role} 权限，跳过重复配置`);
    return true;
  }
  
  logger.info(`📅 为用户 ${userId} 配置日历访问控制，权限级别: ${role}`);
  
  const client = getClient();
  try {
    // 调用飞书API添加访问控制
    const addAclResult = await client.request({
      method: 'POST',
      url: `/open-apis/calendar/v4/calendars/${calendarId}/acls`,
      data: {
        role: role,
        scope: {
          type: "user",
          user_id: userId
        }
      }
    });
    
    logger.info(`✅ 成功为用户 ${userId} 配置日历访问控制`);
    
    // 更新缓存
    aclCache.set(cacheKey, role);
    
    return true;
  } catch (error) {
    logger.error(`❌ 为用户 ${userId} 配置日历访问控制失败: ${error.message}`);
    if (error.response && error.response.data) {
      logger.error(`📋 API返回错误: ${JSON.stringify(error.response.data, null, 2)}`);
      
      // 检查错误类型，如果是权限已存在或重复配置的错误，也更新缓存
      if (error.response.data.code === 615022 || error.response.data.msg.includes('already exists') || error.response.data.msg.includes('重复')) {
        logger.info(`📅 检测到权限已存在，更新缓存`);
        aclCache.set(cacheKey, role);
        return true;
      }
    }
    return false;
  }
}

// 提取权限判断逻辑为单独函数，提高代码复用性
function getTeacherRole(teacher) {
  if (!teacher || !teacher.role) {
    return "reader";
  }
  
  const roleStr = String(teacher.role).toLowerCase();
  if (roleStr.includes('管理') || roleStr === '管理' || 
      roleStr.includes('管理员') || roleStr === '管理员' ||
      roleStr.includes('manage') || roleStr === 'manage' ||
      roleStr.includes('admin') || roleStr === 'admin') {
    return "writer";
  }
  
  return "reader";
}

// 创建当周课程日程，优化为批量处理权限配置
exports.createWeeklyCourseReminders = async (courses) => {
  logger.info(`📅 开始创建当周课程日程，共 ${courses.length} 门课程`);
  
  // 获取共享日历ID
  const calendarId = await getOrCreateSharedCalendar();
  if (!calendarId) {
    logger.error(`❌ 获取共享日历失败，无法创建日程`);
    return;
  }
  
  // 同步缓存与远程日历的一致性，确保缓存中的日程信息与实际日历一致
  await syncCacheWithRemoteCalendar(calendarId, courses);
  
  // 3. 批量创建日程，优化并发控制
  logger.info(`📅 开始批量创建日程，共 ${courses.length} 门课程`);
  
  // 优化：将courses分为已存在和需要创建两组
  const coursesToCreate = [];
  
  // 预检查：批量检查课程是否存在
  for (const course of courses) {
    // 快速检查，避免不必要的计算
    const cacheKey = `event_id_${course.id}_${getCurrentWeek()}`;
    if (courseCache.get(cacheKey)) {
      logger.debug(`⚠️ 课程 ${course.name} 的日程已存在（缓存中），跳过创建`);
      continue;
    }
    
    // 时间检查
    const startTime = new Date(course.startTime);
    if (isNaN(startTime.getTime()) || startTime < new Date()) {
      logger.debug(`⚠️ 课程 ${course.name} 时间无效或已过期，跳过创建`);
      continue;
    }
    
    // 添加到需要创建的列表中
    coursesToCreate.push(course);
  }
  
  logger.info(`✅ 需要创建的课程数量: ${coursesToCreate.length}`);
  
  // 只对需要创建的课程执行创建操作
  if (coursesToCreate.length > 0) {
    const result = await pMap(coursesToCreate, async (course) => {
      await createSingleCourseReminder(course, true); // 传入skipPermissionConfig参数，跳过权限配置
      // 添加适当延迟，优化为动态延迟
      await new Promise(resolve => setTimeout(resolve, 300)); // 从500ms减少到300ms，提高效率
    }, {
      concurrency: 3 // 优化并发数，从2提高到3，在API限制范围内提高效率
    });
    
    logger.info(`📅 日程创建完成，成功创建 ${coursesToCreate.length} 门课程的日程`);
    return result;
  } else {
    logger.info(`✅ 所有课程日程已存在，无需创建`);
    return [];
  }
};

// 创建单个课程日程
async function createSingleCourseReminder(course, skipPermissionConfig = false) {
  try {
    const cacheKey = `course_reminder_${course.id}_${getCurrentWeek()}`;
    logger.debug(`📅 开始处理课程日程: ${course.name}, 缓存键: ${cacheKey}`);
    
    // 1. 快速验证课程数据，只做最基本的检查
    if (!course || !course.name || !course.startTime || !course.endTime) {
      logger.error(`❌ 课程数据不完整: ${JSON.stringify(course)}`);
      return null;
    }
    
    // 2. 检查时间是否在未来（快速检查）
    const startTime = new Date(course.startTime);
    if (isNaN(startTime.getTime())) {
      logger.error(`❌ 课程时间无效: 开始时间=${course.startTime}`);
      return null;
    }
    
    const now = new Date();
    if (startTime < now) {
      logger.debug(`⚠️ 课程时间 ${startTime.toLocaleString()} 已过期，跳过创建日程`);
      return null;
    }
    
    // 3. 检查日程是否存在（关键优化点：提前检查，避免后续大量计算）
    // 3.1 首先检查本地缓存
    if (courseCache.get(`event_id_${course.id}_${getCurrentWeek()}`)) {
      logger.debug(`⚠️ 课程 ${course.name} 的日程已存在（缓存中），跳过创建`);
      return true;
    }
    
    // 3.2 获取共享日历ID
    const calendarId = await getOrCreateSharedCalendar();
    if (!calendarId) {
      logger.error(`❌ 获取共享日历失败，跳过创建日程`);
      return null;
    }
    
    // 3.3 查询飞书日历中是否已经存在该课程的日程
    const eventExists = await checkEventExists(calendarId, course);
    if (eventExists) {
      return true;
    }
    
    // 4. 只有当日程不存在时，才进行后续的复杂计算
    logger.info(`✅ 课程 ${course.name} 需要创建日程，开始处理详细信息`);
    
    // 检查结束时间格式（现在才需要）
    const endTime = new Date(course.endTime);
    if (isNaN(endTime.getTime())) {
      logger.error(`❌ 课程结束时间无效: ${course.endTime}`);
      return null;
    }
    
    // 5. 处理老师信息，支持多个老师
    const teacherName = course.teacher || '未知老师';
    logger.debug(`👨‍🏫 课程老师: ${teacherName}`);
    const { getTeacherUserIdByName, getTeacherIdByName, getTeacherById, getAllTeachersInfo } = require('../cache');
    
    // 分割老师名称，支持多个老师用逗号分隔的情况
    const teacherNames = splitTeacherNames(teacherName);
    logger.debug(`📋 分割后的老师列表: [${teacherNames.join(',')}]`);
    
    // 6. 获取所有老师的用户ID
    const teacherUserIds = [];
    for (const tName of teacherNames) {
      const tId = getTeacherUserIdByName(tName);
      if (tId) {
        teacherUserIds.push(tId);
        logger.debug(`📋 老师 ${tName} 的用户ID: ${tId}`);
      } else {
        logger.debug(`⚠️ 无法获取老师 ${tName} 的用户ID，跳过该老师`);
      }
    }
    
    logger.debug(`✅ 成功获取 ${teacherUserIds.length} 个老师的用户ID: [${teacherUserIds.join(',')}]`);
    
    // 7. 获取马玉臣老师的用户ID（仅在需要时获取）
    let mayuchenUserId = null;
    // 只有在需要添加到参与者列表时才获取
    if (!skipPermissionConfig || teacherNames.some(name => name.includes('马玉臣'))) {
      mayuchenUserId = getTeacherUserIdByName('马玉臣');
    }
    
    // 8. 为所有老师配置日历访问控制，确保他们能查看和接收提醒
    // 如果skipPermissionConfig为true，则跳过权限配置（已经在批量处理中完成）
    if (!skipPermissionConfig) {
      logger.info(`📅 开始为 ${teacherUserIds.length} 个老师配置日历访问控制`);
      
      // 为每个课程老师单独获取其详细信息并配置权限
      for (const tName of teacherNames) {
        // 获取老师ID和用户ID
        const teacherId = getTeacherIdByName(tName);
        const tId = getTeacherUserIdByName(tName);
        
        if (teacherId && tId) {
          // 获取老师详细信息
          const teacher = getTeacherById(teacherId);
          
          // 使用提取的getTeacherRole函数获取权限
          const role = getTeacherRole(teacher);
          
          logger.debug(`📋 正在为 ${tName}(${tId}) 配置 ${role} 权限`);
          await addCalendarAcl(calendarId, tId, role);
          // 添加适当延迟
          await new Promise(resolve => setTimeout(resolve, 300));
        }
      }
      
      // 单独处理马玉臣老师，确保他被配置为writer权限
      if (mayuchenUserId) {
        logger.debug(`📋 正在为管理身份教师 马玉臣(${mayuchenUserId}) 配置 writer 权限`);
        await addCalendarAcl(calendarId, mayuchenUserId, "writer");
        // 添加适当延迟
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    }
    
    // 9. 构造参与者列表
    // 注意：根据飞书API文档，创建日程时attendees字段的格式可能与添加参与者API不同
    // 创建日程时，attendees字段应该是一个数组，每个元素包含user_id和optional字段
    let attendees = [];
    
    // 优化：去重处理，避免重复添加参与者
    const addedUserIds = new Set();
    
    // 获取所有管理身份的教师
    const allTeachers = getAllTeachersInfo();
    const managementTeachers = allTeachers.filter(teacher => {
      return getTeacherRole(teacher) === "writer";
    });
    
    // 1. 添加所有管理身份的人员到参与人中
    logger.debug(`📋 开始添加 ${managementTeachers.length} 名管理身份教师到参与人列表`);
    for (const teacher of managementTeachers) {
      if (teacher.userId && !addedUserIds.has(teacher.userId)) {
        attendees.push({
          user_id: teacher.userId,
          type: "user",
          optional: false
        });
        addedUserIds.add(teacher.userId);
        logger.debug(`📋 已将管理人员 ${teacher.name} (${teacher.userId}) 添加到日程参与人中`);
      }
    }
    
    // 2. 添加课程老师作为参与人（只会被添加到自己上课的日程中）
    logger.debug(`📋 开始添加 ${teacherUserIds.length} 名课程老师到参与人列表`);
    for (const tId of teacherUserIds) {
      if (tId && !addedUserIds.has(tId)) {
        attendees.push({
          user_id: tId,
          type: "user",
          optional: false
        });
        addedUserIds.add(tId);
      }
    }
    
    // 3. 确保如果能获取到老师的用户id，将上课老师添加到日程的联系人中
    for (const tName of teacherNames) {
      const tId = getTeacherUserIdByName(tName);
      if (tId && !addedUserIds.has(tId)) {
        attendees.push({
          user_id: tId,
          type: "user",
          optional: false
        });
        addedUserIds.add(tId);
        logger.debug(`📋 已将课程老师 ${tName} (${tId}) 添加到日程参与人中`);
      }
    }
    
    // 确保attendees数组不为空时才包含在请求中，或者为空数组
    logger.debug(`📋 最终参与人列表大小: ${attendees.length}`);
    // 如果参与人列表为空，不包含该字段或设置为[]，根据API要求调整
    // 飞书API可能不允许在创建日程时包含空的attendees数组，或者对格式有严格要求
    // 因此，我们将根据实际情况决定是否包含该字段
    if (attendees.length === 0) {
      logger.debug(`📋 参与人列表为空，创建日程时不包含attendees字段`);
      // 在requestData中不包含attendees字段，或者设置为undefined
    }
    
    logger.debug(`📋 参与者列表大小: ${attendees.length}`);
    
    // 10. 处理校区名称，用于日程标题
    // 优先使用从排课管理表格获取的campusName字段，这是双向关联字段
    const campusName = course.campusName || '未知校区';
    logger.debug(`📋 课程 ${course.name} 的校区名称: ${campusName}`);
    
    // 11. 构造请求体
    // 确保在描述中包含排课管理表中的记录唯一ID和应到学员信息，用于后续检查日程是否存在
    // 从course对象中提取应到学员信息，如果没有则使用空字符串
    const courseAttendees = course.attendees || [];
    const attendeeNames = courseAttendees.map(attendee => attendee.name || attendee.email || attendee.id).join(', ');
    
    const description = course.description || `课程时间: ${startTime.toLocaleString()}\n上课老师: ${teacherName}\n应到学员: ${attendeeNames}`;
    
    // 计算时间戳，确保是有效数字
    const startTimestamp = Math.floor(startTime.getTime() / 1000);
    const endTimestamp = Math.floor(endTime.getTime() / 1000);
    
    // 最终验证，确保时间戳有效
    if (isNaN(startTimestamp) || isNaN(endTimestamp)) {
      logger.error(`❌ 计算的日程时间戳无效: startTimestamp=${startTimestamp}, endTimestamp=${endTimestamp}`);
      return null;
    }
    
    // 构造基础请求数据，不包含attendees字段
    const requestData = {
      summary: `${course.name}(${campusName})`, // 调整日程标题格式为"课程名称(校区名称)"
      description: description,
      start_time: {
        timestamp: startTimestamp,
        time_zone: "Asia/Shanghai"
      },
      end_time: {
        timestamp: endTimestamp,
        time_zone: "Asia/Shanghai"
      },
      // 添加日程提醒，默认在课程开始前15分钟提醒
      reminders: [
        {
          minutes: 15 // 日程开始前15分钟提醒
        }
      ],
      visibility: "default", // 跟随日历权限，确保授权用户能看到日程详情
      free_busy_status: "busy", // 显示为忙碌状态
      need_notification: true,
      // 不隐藏参与者列表
      hide_participants: false,
      // 根据科目设置颜色
      color: getCourseColor(course)
    };
    
    // 只有当attendees数组不为空时，才添加到请求数据中
    if (attendees.length > 0) {
      requestData.attendees = attendees;
      // 设置创建日程时不发送通知
      requestData.need_notification = false;
      logger.debug(`📋 已添加 ${attendees.length} 名参与者到请求数据中，不发送创建通知`);
    } else {
      logger.debug(`📋 参与者列表为空，未添加到请求数据中`);
    }
    
    // 减少不必要的JSON.stringify调用，提高性能
    logger.debug(`📋 创建日程请求: calendarId=${calendarId}, summary=${requestData.summary}`);
    
    // 12. 调用飞书API创建日程
    logger.info(`📅 正在调用飞书API创建日程: ${course.name}`);
    const client = getClient();
    const result = await client.request({
      method: 'POST',
      url: `/open-apis/calendar/v4/calendars/${calendarId}/events`,
      data: requestData
    });
    
    // 13. 检查API响应是否成功
    if (result && result.data && result.data.event) {
      const eventId = result.data.event.event_id;
      logger.info(`✅ 课程日程创建成功: ${course.name} (校区: ${campusName}), 日程ID: ${eventId}`);
      logger.info(`📅 日程时间: ${startTime.toLocaleString()} - ${endTime.toLocaleString()}`);
      logger.info(`📅 日历ID: ${calendarId}`);
      
      // 保存event_id到缓存，用于后续更新和删除
      courseCache.set(`event_id_${course.id}_${getCurrentWeek()}`, eventId);
      
      // 14. 日程创建成功后，单独调用添加参与人的API，确保参与人能够成功添加
      if (attendees.length > 0) {
        logger.debug(`📋 开始调用飞书API添加 ${attendees.length} 名参与人到日程`);
        try {
          // 构造添加参与人的请求数据
          const addAttendeesData = {
            attendees: attendees,
            need_notification: false
          };
          
          // 调用飞书API添加参与人
          const addAttendeesResult = await client.request({
            method: 'POST',
            url: `/open-apis/calendar/v4/calendars/${calendarId}/events/${eventId}/attendees`,
            data: addAttendeesData
          });
          
          logger.info(`✅ 成功添加 ${attendees.length} 名参与人到日程`);
        } catch (error) {
          logger.error(`❌ 添加参与人失败: ${error.message}`);
          if (error.response && error.response.data) {
            logger.error(`📋 API返回错误: ${JSON.stringify(error.response.data, null, 2)}`);
          }
          // 不影响日程创建的成功状态，继续返回true
        }
      }
      
      return true;
    } else {
      logger.error(`❌ 课程日程创建失败: ${course.name} (校区: ${campusName}), API响应异常: ${JSON.stringify(result, null, 2)}`);
      return null;
    }
  } catch (error) {
    logger.error(`❌ 创建课程日程失败: ${course.name}`);
    logger.error(`📋 错误详情: ${error.message}`);
    logger.error(`📋 完整错误: ${JSON.stringify(error, null, 2)}`);
    // 输出飞书API返回的具体错误信息
    if (error.response && error.response.data) {
      logger.error(`📋 API返回错误: ${JSON.stringify(error.response.data, null, 2)}`);
    }
    // 不抛出错误，避免影响其他日程创建
    return null;
  }
}

// 更新课程日程
exports.updateCourseReminder = async (course) => {
  try {
    logger.info(`🔄 开始更新课程日程: ${course.name}`);
    
    // 获取飞书客户端实例
    const client = getClient();
    const { courseCache, getTeacherUserIdByName } = require('../cache');
    
    // 先删除旧日程（如果存在）
    const eventId = courseCache.get(`event_id_${course.id}_${getCurrentWeek()}`);
    
    if (eventId) {
      // 获取共享日历ID
      const calendarId = await getOrCreateSharedCalendar();
      if (calendarId) {
        try {
          await client.request({
            url: `/open-apis/calendar/v4/calendars/${calendarId}/events/${eventId}`,
            method: 'DELETE'
          });
          logger.info(`📅 旧课程日程已删除: ${course.name}, event_id: ${eventId}`);
          
          // 删除缓存中的event_id
          courseCache.del(`event_id_${course.id}_${getCurrentWeek()}`);
        } catch (deleteError) {
          logger.warn(`⚠️ 删除旧课程日程失败（可能不存在）: ${course.name}, event_id: ${eventId}, 错误: ${deleteError.message}`);
        }
      }
    }
    
    // 再创建新日程
    return await createSingleCourseReminder(course);
  } catch (error) {
    logger.error(`❌ 更新课程日程失败: ${course.name}, 错误: ${error.message}`);
    logger.error(error.stack);
    throw error;
  }
};

// 删除课程日程
exports.deleteCourseReminder = async (course) => {
  try {
    logger.info(`🗑️ 开始删除课程日程: ${course.name}`);
    
    // 获取飞书客户端实例
    const client = getClient();
    const { courseCache } = require('../cache');
    
    // 获取共享日历ID
    const calendarId = await getOrCreateSharedCalendar();
    if (!calendarId) {
      logger.error(`❌ 无法获取共享日历ID，跳过删除日程`);
      return false;
    }
    
    // 从缓存中获取event_id
    const eventId = courseCache.get(`event_id_${course.id}_${getCurrentWeek()}`);
    
    if (eventId) {
      try {
        await client.request({
          url: `/open-apis/calendar/v4/calendars/${calendarId}/events/${eventId}`,
          method: 'DELETE'
        });
        
        // 删除缓存中的event_id
        courseCache.del(`event_id_${course.id}_${getCurrentWeek()}`);
        
        logger.info(`✅ 课程日程删除成功: ${course.name}, event_id: ${eventId}`);
        return true;
      } catch (error) {
        logger.error(`❌ 删除课程日程失败: ${course.name}, event_id: ${eventId}, 错误: ${error.message}`);
        return false;
      }
    } else {
      logger.warn(`⚠️ 未找到课程日程的event_id，无法删除: ${course.name}`);
      return false;
    }
  } catch (error) {
    logger.error(`❌ 删除课程日程失败: ${course.name}, 错误: ${error.message}`);
    logger.error(error.stack);
    throw error;
  }
};

// 获取当前周数
function getCurrentWeek() {
  const now = new Date();
  const firstDayOfYear = new Date(now.getFullYear(), 0, 1);
  const pastDaysOfYear = (now - firstDayOfYear) / 86400000;
  return Math.ceil((pastDaysOfYear + firstDayOfYear.getDay() + 1) / 7);
}

/**
 * 查询日历列表，用于验证日历是否创建成功
 * @returns {Promise<Array>} 日历列表
 */
exports.listCalendars = async function() {
  // 不再输出详细的日历信息，避免影响终端可读性
  // logger.info(`📅 正在查询日历列表...`);
  
  const client = getClient();
  try {
    // 调用飞书API查询日历列表
    const result = await client.request({
      method: 'GET',
      url: `/open-apis/calendar/v4/calendars`
    });
    
    if (result && result.data && Array.isArray(result.data.calendar_list)) {
      const calendars = result.data.calendar_list;
      // 只输出简单的统计信息，不再输出详细的日历列表
      // logger.info(`✅ 成功获取日历列表，共 ${calendars.length} 个日历`);
      
      return calendars;
    } else {
      // logger.error(`❌ 查询日历列表失败: API返回异常`);
      return [];
    }
  } catch (error) {
    // logger.error(`❌ 查询日历列表失败: ${error.message}`);
    // if (error.response && error.response.data) {
    //   logger.error(`📋 API返回错误: ${JSON.stringify(error.response.data, null, 2)}`);
    // }
    return [];
  }
};

/**
 * 查询指定日历的日程列表，用于验证日程是否添加成功
 * @param {string} calendarId - 日历ID
 * @param {string} summary - 日历名称（用于日志显示）
 * @returns {Promise<Array>} 日程列表
 */
async function listCalendarEvents(calendarId, summary) {
  // 不再输出详细的日程信息，避免影响终端可读性
  // logger.info(`📅 正在查询日历 "${summary}" 的日程列表...`);
  
  const client = getClient();
  try {
    // 调用飞书API查询日历日程
    const result = await client.request({
      method: 'GET',
      url: `/open-apis/calendar/v4/calendars/${calendarId}/events`
    });
    
    if (result && result.data && Array.isArray(result.data.items)) {
      const events = result.data.items;
      // 只输出简单的统计信息，不再输出详细的日程列表
      // logger.info(`✅ 成功获取日历 "${summary}" 的日程列表，共 ${events.length} 个日程`);
      
      return events;
    } else {
      // logger.error(`❌ 查询日历 "${summary}" 的日程列表失败: API返回异常`);
      return [];
    }
  } catch (error) {
    // logger.error(`❌ 查询日历 "${summary}" 的日程列表失败: ${error.message}`);
    // if (error.response && error.response.data) {
    //   logger.error(`📋 API返回错误: ${JSON.stringify(error.response.data, null, 2)}`);
    // }
    return [];
  }
}

/**
 * 查询所有日历的日程列表，用于验证所有日程是否添加成功
 * @returns {Promise<void>}
 * @deprecated 不再使用，避免输出大量多余信息
 */
exports.listAllCalendarEvents = async function() {
  logger.info(`📅 不再查询所有日历的日程列表，避免输出大量多余信息`);
  return;
};
