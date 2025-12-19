const NodeCache = require('node-cache'); 
const config = require('../config');

// 进程级内存缓存，用于存储已签到/请假的学员信息
exports.signCache = new Map();   // key = `${recordId}:${studentId}`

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
    signCacheSize: exports.signCache.size
  };
};
