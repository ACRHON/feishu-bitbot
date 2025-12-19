const NodeCache = require('node-cache'); 
const config = require('../config');

// 进程级内存缓存，用于存储已签到/请假的学员信息
exports.signCache = new Map();   // key = `${recordId}:${studentId}`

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
 * 清空所有缓存
 */
exports.clearAllCaches = function () {
  exports.signCache.clear();
  exports.studentCache.flushAll();
  exports.studentNameMap.clear();
  exports.apiCache.flushAll();
  pendingRequests.clear();
};
