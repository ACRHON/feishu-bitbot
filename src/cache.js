const NodeCache = require('node-cache'); 
const config = require('../config');

// 进程级内存缓存，用于存储已签到/请假的学员信息
exports.signCache = new Map();   // key = `${recordId}:${studentId}`

// 课程数据缓存配置
exports.courseCache = new NodeCache({
  stdTTL: 86400, // 课程数据缓存24小时（周单位数据有效期内）
  checkperiod: 3600
});

// 存储正在进行中的API请求，用于合并相同请求
const pendingRequests = new Map();

// 批量请求配置
const batchConfig = {
  batchInterval: config.cache?.batchConfig?.interval || 100, // 100ms内的相同请求合并
  maxBatchSize: config.cache?.batchConfig?.maxSize || 50 // 最大批量大小
};

// 学员信息缓存配置
const studentCacheConfig = {
  stdTTL: config.cache?.studentCache?.ttl || 3600, // 默认过期时间1小时
  checkperiod: 600, // 每10分钟检查一次过期项
  maxKeys: config.cache?.studentCache?.maxKeys || 10000, // 最大缓存10000个学员信息
  useClones: false // 不使用克隆，提高性能
};

// 学员信息LRU缓存
exports.studentCache = new NodeCache(studentCacheConfig);

// 学员姓名到ID的映射，实现O(1)查询
exports.studentNameMap = new Map();

// 教师信息缓存配置
const teacherCacheConfig = {
  stdTTL: config.cache?.teacherCache?.ttl || 3600, // 默认过期时间1小时
  checkperiod: 600, // 每10分钟检查一次过期项
  maxKeys: config.cache?.teacherCache?.maxKeys || 1000, // 最大缓存1000个教师信息
  useClones: false // 不使用克隆，提高性能
};

// 教师信息LRU缓存
exports.teacherCache = new NodeCache(teacherCacheConfig);

// 教师姓名到ID的映射，实现O(1)查询
exports.teacherNameMap = new Map();

// 教师姓名到用户ID的映射
exports.teacherNameToUserIdMap = new Map();

// 教师姓名到身份的映射
exports.teacherNameToRoleMap = new Map();

// API结果缓存配置
const apiCacheConfig = {
  stdTTL: config.cache?.apiCache?.ttl || 5, // 5秒过期
  checkperiod: 1, // 每秒检查一次过期项
  maxKeys: config.cache?.apiCache?.maxKeys || 500, // 最大缓存500个API请求结果
  useClones: false // 不使用克隆，提高性能
};

// API结果缓存
exports.apiCache = new NodeCache(apiCacheConfig);

/**
 * 生成API请求的缓存键
 * @param {string} url - API请求URL
 * @param {object} params - API请求参数
 * @returns {string} 缓存键
 */
exports.generateApiCacheKey = function (url, params = {}) {
  // 对参数进行排序，确保相同参数顺序不同时生成相同的缓存键
  const sortedParams = Object.keys(params).sort().reduce((obj, key) => {
    obj[key] = params[key];
    return obj;
  }, {});
  return `${url}_${JSON.stringify(sortedParams)}`;
};

/**
 * 获取API缓存结果
 * @param {string} cacheKey - 缓存键
 * @returns {object|null} 缓存的API结果
 */
exports.getApiCache = function (cacheKey) {
  return exports.apiCache.get(cacheKey) || null;
};

/**
 * 设置API缓存结果
 * @param {string} cacheKey - 缓存键
 * @param {object} data - API结果数据
 * @returns {boolean} 是否设置成功
 */
exports.setApiCache = function (cacheKey, data) {
  return exports.apiCache.set(cacheKey, data);
};

/**
 * 获取学员信息
 * @param {string} studentId - 学员ID
 * @returns {object|null} 学员信息对象
 */
exports.getStudentById = function (studentId) {
  return exports.studentCache.get(studentId) || null;
};

/**
 * 根据学员姓名获取学员ID
 * @param {string} studentName - 学员姓名
 * @returns {string|null} 学员ID
 */
exports.getStudentIdByName = function (studentName) {
  return exports.studentNameMap.get(studentName.trim()) || null;
};

/**
 * 设置学员信息
 * @param {string} studentId - 学员ID
 * @param {object} studentInfo - 学员信息对象
 * @returns {boolean} 是否设置成功
 */
exports.setStudentInfo = function (studentId, studentInfo) {
  // 设置学员信息到LRU缓存
  const cacheResult = exports.studentCache.set(studentId, studentInfo);
  
  // 更新姓名到ID的映射
  if (studentInfo.name) {
    exports.studentNameMap.set(studentInfo.name.trim(), studentId);
  }
  
  return cacheResult;
};

/**
 * 设置教师信息
 * @param {string} teacherId - 教师ID
 * @param {object} teacherInfo - 教师信息对象
 * @returns {boolean} 是否设置成功
 */
exports.setTeacherInfo = function (teacherId, teacherInfo) {
  // 设置教师信息到LRU缓存
  const cacheResult = exports.teacherCache.set(teacherId, teacherInfo);
  
  // 更新姓名到ID的映射
  if (teacherInfo.name) {
    exports.teacherNameMap.set(teacherInfo.name.trim(), teacherId);
    // 更新教师姓名到用户ID的映射
    if (teacherInfo.userId) {
      exports.teacherNameToUserIdMap.set(teacherInfo.name.trim(), teacherInfo.userId);
    }
  }
  
  return cacheResult;
};

/**
 * 删除学员信息
 * @param {string} studentId - 学员ID
 * @returns {number} 删除的数量
 */
exports.deleteStudentInfo = function (studentId) {
  const studentInfo = exports.studentCache.get(studentId);
  
  // 删除姓名映射
  if (studentInfo?.name) {
    exports.studentNameMap.delete(studentInfo.name.trim());
  }
  
  // 删除LRU缓存中的学员信息
  return exports.studentCache.del(studentId);
};

/**
 * 批量设置学员信息
 * @param {Array<object>} students - 学员信息数组
 * @returns {boolean} 是否全部设置成功
 */
exports.setStudentsInfo = function (students) {
  const cacheData = {};
  let allSuccess = true;
  
  students.forEach(student => {
    if (student.id && student.name) {
      cacheData[student.id] = student;
      exports.studentNameMap.set(student.name.trim(), student.id);
    } else {
      allSuccess = false;
    }
  });
  
  if (Object.keys(cacheData).length > 0) {
    const cacheResult = exports.studentCache.mset(cacheData);
    allSuccess = allSuccess && cacheResult;
  }
  
  return allSuccess;
};

/**
 * 批量设置教师信息
 * @param {Array<object>} teachers - 教师信息数组
 * @returns {boolean} 是否全部设置成功
 */
exports.setTeachersInfo = function (teachers) {
  console.log(`🔍 setTeachersInfo - 开始处理 ${teachers.length} 名教师信息`);
  const cacheData = {};
  let allSuccess = true;
  
  teachers.forEach(teacher => {
    console.log(`🔍 setTeachersInfo - 处理教师: id=${teacher.id}, name=${teacher.name}, userId=${teacher.userId}, role=${teacher.role}`);
    if (teacher.id && teacher.name) {
      cacheData[teacher.id] = teacher;
      exports.teacherNameMap.set(teacher.name.trim(), teacher.id);
      if (teacher.userId) {
        exports.teacherNameToUserIdMap.set(teacher.name.trim(), teacher.userId);
        console.log(`✅ setTeachersInfo - 教师 ${teacher.name} 映射关系已设置: userId=${teacher.userId}`);
      }
      
      // 将role字段存储到teacherNameToRoleMap中
      if (teacher.role) {
        exports.teacherNameToRoleMap.set(teacher.name.trim(), teacher.role);
        console.log(`✅ setTeachersInfo - 教师 ${teacher.name} 身份映射已设置: role=${teacher.role}`);
      }
      
      console.log(`✅ setTeachersInfo - 教师 ${teacher.name} 已添加到 cacheData`);
    } else {
      console.error(`❌ setTeachersInfo - 教师信息不完整: id=${teacher.id}, name=${teacher.name}`);
      allSuccess = false;
    }
  });
  
  console.log(`🔍 setTeachersInfo - cacheData内容:`, cacheData);
  console.log(`🔍 setTeachersInfo - cacheData长度: ${Object.keys(cacheData).length}`);
  
  if (Object.keys(cacheData).length > 0) {
    console.log(`📋 setTeachersInfo - 开始调用 teacherCache.mset 保存 ${Object.keys(cacheData).length} 名教师信息`);
    const cacheResult = exports.teacherCache.mset(cacheData);
    console.log(`📋 setTeachersInfo - teacherCache.mset 结果: ${cacheResult}`);
    
    // 验证保存结果
    const stats = exports.teacherCache.getStats();
    console.log(`📋 setTeachersInfo - 保存后 teacherCache 统计信息:`, stats);
    
    // 尝试获取第一个教师信息，验证保存是否成功
    const firstKey = Object.keys(cacheData)[0];
    if (firstKey) {
      const savedTeacher = exports.teacherCache.get(firstKey);
      console.log(`📋 setTeachersInfo - 验证保存结果 - 尝试获取教师 ${firstKey}:`, savedTeacher);
    }
    
    allSuccess = allSuccess && cacheResult;
  }
  
  console.log(`✅ setTeachersInfo - 完成，结果: ${allSuccess}`);
  return allSuccess;
};

/**
 * 根据教师ID获取教师信息
 * @param {string} teacherId - 教师ID
 * @returns {object|null} 教师信息对象
 */
exports.getTeacherById = function (teacherId) {
  return exports.teacherCache.get(teacherId) || null;
};

/**
 * 根据教师姓名获取教师ID
 * @param {string} teacherName - 教师姓名
 * @returns {string|null} 教师ID
 */
exports.getTeacherIdByName = function (teacherName) {
  return exports.teacherNameMap.get(teacherName.trim()) || null;
};

/**
 * 根据教师姓名获取教师用户ID
 * @param {string} teacherName - 教师姓名
 * @returns {string|null} 教师用户ID
 */
exports.getTeacherUserIdByName = function (teacherName) {
  return exports.teacherNameToUserIdMap.get(teacherName.trim()) || null;
};

/**
 * 获取所有教师信息
 * @returns {Array} 所有教师信息数组
 */
exports.getAllTeachersInfo = function () {
  console.log(`🔍 getAllTeachersInfo - 开始获取教师信息`);
  const teachers = [];
  
  // 打印所有map的大小
  console.log(`🔍 getAllTeachersInfo - teacherNameMap.size: ${exports.teacherNameMap.size}`);
  console.log(`🔍 getAllTeachersInfo - teacherNameToUserIdMap.size: ${exports.teacherNameToUserIdMap.size}`);
  console.log(`🔍 getAllTeachersInfo - teacherNameToRoleMap.size: ${exports.teacherNameToRoleMap.size}`);
  
  // 遍历teacherNameMap，获取所有教师
  for (const [teacherName, teacherId] of exports.teacherNameMap.entries()) {
    console.log(`🔍 getAllTeachersInfo - 处理教师: 姓名=${teacherName}, ID=${teacherId}`);
    
    // 优先从teacherCache中获取完整教师信息
    let teacher = exports.teacherCache.get(teacherId);
    
    if (!teacher) {
      // 从各个map中获取教师信息
      const userId = exports.teacherNameToUserIdMap.get(teacherName);
      const role = exports.teacherNameToRoleMap.get(teacherName) || '教师';
      
      console.log(`🔍 getAllTeachersInfo - 从map获取教师信息: userId=${userId}, role=${role}`);
      
      // 构建完整的教师信息对象
      teacher = {
        id: teacherId,
        name: teacherName,
        userId: userId || '',
        role: role
      };
      
      // 将教师信息保存到teacherCache中，以便下次使用
      exports.teacherCache.set(teacherId, teacher);
      
      console.log(`✅ getAllTeachersInfo - 教师 ${teacherName} 信息已构建:`, teacher);
    } else {
      // 如果从缓存中获取到教师信息，确保userId不为undefined
      if (teacher.userId === undefined) {
        const userId = exports.teacherNameToUserIdMap.get(teacherName);
        teacher.userId = userId || '';
        // 更新缓存中的教师信息
        exports.teacherCache.set(teacherId, teacher);
        console.log(`✅ getAllTeachersInfo - 教师 ${teacherName} userId已更新: userId=${teacher.userId}`);
      }
      console.log(`✅ getAllTeachersInfo - 从缓存中获取教师 ${teacherName} 信息:`, teacher);
    }
    
    teachers.push(teacher);
  }
  
  // 去重，确保每个教师只出现一次
  const uniqueTeachers = [...new Map(teachers.map(teacher => [teacher.id, teacher])).values()];
  console.log(`✅ getAllTeachersInfo - 返回 ${uniqueTeachers.length} 名教师信息`);
  
  return uniqueTeachers;
};

/**
 * 获取缓存统计信息
 * @returns {object} 缓存统计信息
 */
exports.getCacheStats = function () {
  return {
    studentCache: exports.studentCache.getStats(),
    studentNameMapSize: exports.studentNameMap.size,
    signCacheSize: exports.signCache.size,
    apiCache: exports.apiCache.getStats(),
    pendingRequests: pendingRequests.size
  };
};

/**
 * 执行API请求，支持批量合并
 * @param {function} apiFn - API调用函数
 * @param {string} url - API请求URL
 * @param {object} params - API请求参数
 * @param {object} options - 配置选项
 * @param {boolean} options.useCache - 是否使用缓存
 * @param {number} options.ttl - 缓存过期时间（秒）
 * @returns {Promise<object>} API请求结果
 */
exports.executeApiRequest = async function (apiFn, url, params = {}, options = {}) {
  const {
    useCache = true,
    ttl = config.cache?.apiCache?.ttl || 5
  } = options;
  
  // 生成缓存键
  const cacheKey = exports.generateApiCacheKey(url, params);
  
  // 1. 检查缓存
  if (useCache) {
    const cachedResult = exports.getApiCache(cacheKey);
    if (cachedResult) {
      return cachedResult;
    }
  }
  
  // 2. 检查是否有正在进行的相同请求
  if (pendingRequests.has(cacheKey)) {
    // 等待正在进行的请求完成
    return pendingRequests.get(cacheKey);
  }
  
  // 3. 创建新的请求
  const requestPromise = new Promise(async (resolve, reject) => {
    try {
      // 执行API请求
      const result = await apiFn(url, params);
      
      // 设置缓存
      if (useCache) {
        exports.apiCache.set(cacheKey, result, ttl);
      }
      
      resolve(result);
    } catch (error) {
      reject(error);
    } finally {
      // 请求完成后从pending中移除
      pendingRequests.delete(cacheKey);
    }
  });
  
  // 存储正在进行的请求
  pendingRequests.set(cacheKey, requestPromise);
  
  return requestPromise;
};

/**
 * 批量执行API请求，合并相同的请求
 * @param {function} apiFn - API调用函数
 * @param {Array<{url: string, params: object, options: object}>} requests - 请求数组
 * @returns {Promise<Array<object>>} API请求结果数组
 */
exports.batchExecuteApiRequests = async function (apiFn, requests) {
  if (!requests || requests.length === 0) {
    return [];
  }
  
  // 对请求进行分组，相同cacheKey的请求分到同一组
  const requestGroups = new Map();
  
  // 记录请求顺序，用于保持结果顺序与请求顺序一致
  const requestOrder = [];
  
  // 1. 分组请求
  requests.forEach((req, index) => {
    const cacheKey = exports.generateApiCacheKey(req.url, req.params);
    
    if (!requestGroups.has(cacheKey)) {
      requestGroups.set(cacheKey, {
        requests: [],
        cacheKey,
        url: req.url,
        params: req.params,
        options: req.options
      });
    }
    
    requestGroups.get(cacheKey).requests.push({
      index,
      options: req.options
    });
    
    requestOrder.push(cacheKey);
  });
  
  // 2. 执行分组请求
  const groupResults = new Map();
  
  for (const [cacheKey, group] of requestGroups.entries()) {
    try {
      const result = await exports.executeApiRequest(
        apiFn,
        group.url,
        group.params,
        group.options
      );
      groupResults.set(cacheKey, { success: true, data: result });
    } catch (error) {
      groupResults.set(cacheKey, { success: false, error });
    }
  }
  
  // 3. 构建结果数组，保持与请求顺序一致
  const results = [];
  
  requestOrder.forEach((cacheKey, index) => {
    const groupResult = groupResults.get(cacheKey);
    if (groupResult.success) {
      results[index] = groupResult.data;
    } else {
      results[index] = groupResult.error;
    }
  });
  
  return results;
};

/**
 * 批量加载课程数据并创建日程
 * @param {Array<object>} courseList - 课程列表
 */
exports.loadCourses = async function(courseList) {
  // 存储课程到缓存
  courseList.forEach(course => {
    exports.courseCache.set(course.id, course);
  });
  
  // 批量创建日程（调用飞书API）
  const { createWeeklyCourseReminders } = require('./services/calendar-service');
  await createWeeklyCourseReminders(courseList);
};

/**
 * 清空所有缓存
 */
exports.clearAllCaches = function () {
  exports.signCache.clear();
  exports.studentCache.flushAll();
  exports.studentNameMap.clear();
  exports.teacherCache.flushAll();
  exports.teacherNameMap.clear();
  exports.teacherNameToUserIdMap.clear();
  exports.apiCache.flushAll();
  exports.courseCache.flushAll();
  pendingRequests.clear();
};
