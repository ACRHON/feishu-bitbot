const config = require('../config');
const { logger } = require('./utils');
const { getTableConfigByName, getBaseRecord, getAllBaseRecords } = require('./base-operations');
const { sendTestMessage } = require('./message-handler');

// 时间轮算法实现
class TimeWheel {
  constructor() {
    this.slots = new Map(); // 按时间戳分组的定时器
    this.timerId = null; // 主定时器ID
    this.minInterval = 1000; // 最小轮询间隔（毫秒）
  }
  
  // 添加定时器
  addTimer(time, callback, data) {
    // 将定时器按时间戳分组
    if (!this.slots.has(time)) {
      this.slots.set(time, []);
    }
    this.slots.get(time).push({ callback, data });
    
    // 启动主定时器
    this.start();
  }
  
  // 移除指定时间的所有定时器
  removeTimers(time) {
    this.slots.delete(time);
    
    // 如果没有定时器，停止主定时器
    if (this.slots.size === 0) {
      this.stop();
    }
  }
  
  // 清除所有定时器
  clearAll() {
    this.stop();
    this.slots.clear();
  }
  
  // 启动主定时器
  start() {
    if (!this.timerId) {
      this.timerId = setInterval(() => {
        const now = Date.now();
        // 执行所有到期的定时器
        for (const [time, timers] of this.slots.entries()) {
          if (time <= now) {
            for (const timer of timers) {
              try {
                timer.callback(timer.data);
              } catch (error) {
                logger.error(`❌ 定时器执行失败: ${error.message}`, { data: timer.data });
              }
            }
            this.slots.delete(time);
          }
        }
        
        // 没有定时器时停止主定时器
        if (this.slots.size === 0) {
          this.stop();
        }
      }, this.minInterval);
    }
  }
  
  // 停止主定时器
  stop() {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }
  
  // 获取定时器数量
  getSize() {
    let count = 0;
    for (const timers of this.slots.values()) {
      count += timers.length;
    }
    return count;
  }
}

// 定时器管理对象
const timers = new Map(); // 存储定时器记录，key: recordId
const timeWheel = new TimeWheel(); // 时间轮实例
const updateLocks = new Map(); // 防止同一记录并发更新的锁，key: recordId

/**
 * 添加定时器
 * @param {object} client - Lark 客户端实例
 * @param {object} tableConfig - 表格配置
 * @param {string} classTime - 上课时间
 * @param {string} chatId - 群聊ID
 * @param {string} recordId - 记录ID
 * @returns {boolean} 是否添加成功
 */
exports.addTimer = function (client, tableConfig, classTime, chatId, recordId) {
  // 验证参数
  if (!tableConfig || !classTime || !recordId) {
    logger.error('❌ 添加定时器失败：缺少必要参数');
    return false;
  }
  
  try {
    logger.info(`📋 [addTimer] 开始处理，记录ID: ${recordId}`);
    logger.debug(`   - 输入classTime: ${classTime}`);
    logger.debug(`   - classTime类型: ${typeof classTime}`);
    
    const now = Date.now();
    logger.debug(`   - 当前时间戳: ${now}`);
    
    const time = new Date(classTime).getTime();
    logger.debug(`   - 转换后时间戳: ${time}`);
    
    // 检查时间是否有效
    if (isNaN(time)) {
      logger.error(`❌ 添加定时器失败：时间格式错误 ${classTime}`);
      return false;
    }
    
    // 如果时间已过，跳过
    if (time <= now) {
      const timeDiff = now - time;
      const minutesDiff = Math.floor(timeDiff / (1000 * 60));
      const hoursDiff = Math.floor(timeDiff / (1000 * 60 * 60));
      logger.info(`⏰ 时间已过，跳过定时器创建：`);
      logger.info(`   - 原始时间: ${classTime}`);
      logger.info(`   - 转换后: ${new Date(classTime).toLocaleString()}`);
      logger.info(`   - 时间已过 ${hoursDiff}小时 ${minutesDiff % 60}分钟`);
      logger.info(`   - 记录ID: ${recordId}`);
      return false;
    }
    
    // 计算延迟时间（毫秒）
    const delay = time - now;
    const delayMinutes = Math.floor(delay / (1000 * 60));
    const delayHours = Math.floor(delay / (1000 * 60 * 60));
    logger.debug(`   - 计算延迟时间: ${delay}毫秒 (${delayHours}小时 ${delayMinutes % 60}分钟)`);
    
    // 使用recordId作为定时器主键，方便后续比对
    const timerKey = recordId;
    logger.debug(`   - 创建定时器键: ${timerKey}`);
    
    // 如果已存在相同记录的定时器，先清除
    if (timers.has(timerKey)) {
      const existingTimer = timers.get(timerKey);
      timeWheel.removeTimers(existingTimer.triggerTime);
      logger.debug(`   - 已清除旧定时器: ${timerKey}`);
    }
    
    // 定义定时器回调函数
    const timerCallback = async (data) => {
      // 触发器开始执行时输出详细日志
      logger.info(`\n🚀 定时器开始执行: ${new Date(data.classTime).toLocaleString()} (记录ID: ${data.recordId})`);
      try {
        console.log(`   - 定时器回调开始执行: ${new Date(data.classTime).toLocaleString()} (记录ID: ${data.recordId})`);
        await sendTestMessage(data.client, data.tableConfig, data.chatId, data.classTime, data.recordId);
        // 发送完成后移除定时器记录
        timers.delete(data.recordId);
        logger.info(`🔄 定时器已执行并移除: ${data.recordId}`);
      } catch (error) {
        logger.error(`❌ 定时器执行失败: ${error.message}`, { recordId: data.recordId, classTime: data.classTime });
      }
    };
    
    // 将定时器添加到时间轮
    timeWheel.addTimer(time, timerCallback, {
      client,
      tableConfig,
      chatId,
      classTime,
      recordId
    });
    
    // 保存定时器记录，包含详细信息
    timers.set(timerKey, {
      recordId,
      classTime,
      triggerTime: time,
      delay,
      tableConfig
    });
    
    logger.info(`✅ 添加定时器成功: ${timerKey}`);
    logger.info(`   - 触发时间: ${new Date(classTime).toLocaleString()}`);
    return true;
  } catch (error) {
    logger.error(`❌ 添加定时器失败：${error.message}`);
    logger.error(`   - 错误堆栈: ${error.stack}`);
    return false;
  }
};

/**
 * 清除指定记录的所有定时器
 * @param {string} recordId - 记录ID
 * @returns {number} 清除的定时器数量
 */
exports.clearRecordTimer = function (recordId) {
  let timerCount = 0;
  
  // 直接使用recordId作为定时器键，无需遍历整个Map
  if (timers.has(recordId)) {
    const existingTimer = timers.get(recordId);
    timeWheel.removeTimers(existingTimer.triggerTime);
    timers.delete(recordId);
    timerCount++;
    logger.info(`🔄 已清除 1 个与记录 ${recordId} 相关的定时器`);
  }
  
  return timerCount;
};

/**
 * 更新单条记录的定时器
 * @param {object} client - Lark 客户端实例
 * @param {string} recordId - 记录ID
 * @param {object} [specificTableConfig] - 特定表格配置（可选，用于优化性能）
 */
exports.updateRecordTimer = async function (client, recordId, specificTableConfig = null) {
  // 检查是否已有更新锁，如果有则直接返回，避免并发更新
  if (updateLocks.has(recordId)) {
    logger.info(`📋 记录 ${recordId} 已有更新锁，跳过本次更新`);
    return;
  }
  
  // 添加更新锁
  updateLocks.set(recordId, true);
  
  try {
    logger.info(`🔄 开始更新记录 ${recordId} 的定时器`);
    
    // 先清除该记录的所有现有定时器
    exports.clearRecordTimer(recordId);
    
    // 如果提供了特定表格配置，直接使用
    if (specificTableConfig) {
      logger.info(`📋 使用特定表格配置: ${specificTableConfig.name}`);
      const record = await getBaseRecord(client, specificTableConfig, recordId);
      if (record) {
        logger.info(`📋 找到记录 ${recordId} 在表格 ${specificTableConfig.name} 中`);
        processRecord(record, specificTableConfig);
      } else {
        logger.error(`❌ 未找到记录 ${recordId} 在表格 ${specificTableConfig.name} 中`);
      }
    } else {
      // 否则遍历所有表格配置，尝试查找记录
      logger.info(`📋 遍历所有表格配置查找记录 ${recordId}`);
      for (const tableConfig of config.bases) {
        const record = await getBaseRecord(client, tableConfig, recordId);
        if (record) {
          logger.info(`📋 找到记录 ${recordId} 在表格 ${tableConfig.name} 中`);
          processRecord(record, tableConfig);
          // 记录找到了，不需要继续查找
          break;
        }
      }
    }
    
    logger.info(`✅ 更新记录 ${recordId} 的定时器完成`);
  } catch (error) {
    logger.error(`❌ 更新记录 ${recordId} 定时器失败:`, error.message);
    logger.error(`📋 错误详情:`, error.stack);
  } finally {
    // 移除更新锁
    updateLocks.delete(recordId);
    logger.debug(`🔓 已释放记录 ${recordId} 的更新锁`);
  }
  
  // 处理记录的内部函数
  function processRecord(record, tableConfig) {
    logger.info(`📋 开始处理记录 ${recordId}，表格: ${tableConfig.name}`);
    
    // 检查表格是否配置了timeFieldName
    if (!tableConfig.timeFieldName) {
      logger.info(`📋 跳过记录处理: 表格 ${tableConfig.name} 未配置timeFieldName`);
      return;
    }
    
    const fields = record.fields;
    const classTimeField = fields[tableConfig.timeFieldName];
    
    logger.debug(`📋 上课时间字段值: ${classTimeField}`);
    logger.debug(`📋 上课时间字段类型: ${typeof classTimeField}`);
    
    // 如果有上课时间字段，创建新定时器
    if (classTimeField) {
      let classTime;
      
      // 处理不同格式的时间字段
      if (typeof classTimeField === 'object' && classTimeField.value) {
        classTime = classTimeField.value;
        logger.debug(`📋 解析上课时间（对象格式）: ${classTime}`);
        logger.debug(`📋 解析后类型: ${typeof classTime}`);
      } else if (typeof classTimeField === 'string') {
        classTime = classTimeField;
        logger.debug(`📋 解析上课时间（字符串格式）: ${classTime}`);
        logger.debug(`📋 解析后类型: ${typeof classTime}`);
      } else if (typeof classTimeField === 'number') {
        classTime = new Date(classTimeField).toISOString();
        logger.debug(`📋 解析上课时间（数字格式）: ${classTime}`);
        logger.debug(`📋 解析后类型: ${typeof classTime}`);
      }
      
      if (classTime) {
        // 打印时间格式详情
        const classTimeDate = new Date(classTime);
        logger.debug(`📋 准备添加定时器:`);
        logger.debug(`   - 原始上课时间: ${classTime}`);
        logger.debug(`   - 转换为Date对象: ${classTimeDate}`);
        logger.debug(`   - Date对象时间戳: ${classTimeDate.getTime()}`);
        logger.debug(`   - 当前时间: ${new Date()}`);
        logger.debug(`   - 当前时间戳: ${Date.now()}`);
        
        exports.addTimer(client, tableConfig, classTime, config.feishu.chatId, recordId);
      } else {
        logger.error(`❌ 无法解析上课时间: ${classTimeField}`);
      }
    } else {
      logger.error(`❌ 记录 ${recordId} 中没有找到上课时间字段: ${tableConfig.timeFieldName}`);
    }
  }
};

/**
 * 解析上课时间字段
 * @param {any} classTimeField - 上课时间字段值
 * @returns {string|null} 解析后的上课时间字符串，格式为ISO字符串
 */
function parseClassTime(classTimeField) {
  if (typeof classTimeField === 'object' && classTimeField.value) {
    return classTimeField.value;
  } else if (typeof classTimeField === 'string') {
    return classTimeField;
  } else if (typeof classTimeField === 'number') {
    return new Date(classTimeField).toISOString();
  }
  return null;
}

/**
 * 检查多维表格记录并添加定时器
 * @param {object} client - Lark 客户端实例
 */
exports.checkBaseRecords = async function (client) {
  try {
    logger.info('\n🔍 开始检查多维表格记录...');
    
    // 配置验证
    if (!config.bases || !Array.isArray(config.bases) || config.bases.length === 0) {
      logger.info('⚠️  多维表格信息未配置，跳过检查');
      return;
    }
    
    if (!config.feishu || !config.feishu.chatId) {
      logger.error('❌ 配置错误：缺少飞书群聊ID');
      return;
    }
    
    // 优化：只检查最近24小时更新的记录，减少API调用和数据处理量
    const updatedAfter = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    logger.info(`📅 只检查 ${updatedAfter} 之后更新的记录`);
    
    // 异步处理所有表格配置
    await Promise.all(config.bases.map(async (tableConfig) => {
      // 只处理设置了timeFieldName的表格
      if (!tableConfig.timeFieldName) {
        logger.info(`\n📋 跳过表格: ${tableConfig.name} (未配置timeFieldName)`);
        return;
      }
      
      logger.info(`\n📋 检查表格: ${tableConfig.name}`);
      
      try {
        // 只获取最近更新的记录
        const records = await getAllBaseRecords(client, tableConfig, updatedAfter);
        logger.info(`📝 记录数量: ${records.length}`);
        
        // 批量异步处理记录
        logger.info(`📝 开始处理 ${records.length} 条记录...`);
        await Promise.all(records.map(async (record) => {
          const recordId = record.record_id;
          const fields = record.fields;
          const classTimeField = fields[tableConfig.timeFieldName];
          
          if (classTimeField) {
            const classTime = parseClassTime(classTimeField);
            
            if (classTime) {
              // 直接添加定时器，addTimer函数内部会处理重复情况
              exports.addTimer(client, tableConfig, classTime, config.feishu.chatId, recordId);
            }
          }
        }));
        logger.info(`✅ ${records.length} 条记录处理完成`);
      } catch (error) {
        logger.error(`❌ 检查表格 ${tableConfig.name} 失败:`, error.message);
        logger.error(`📋 错误详情:`, error.stack);
      }
    }));
    
    // 输出定时器状态
    logger.info(`\n📋 当前定时器数量: ${timers.size}`);
    
    // 显示定时器的详细信息和具体触发时间
    if (timers.size > 0) {
      logger.info(`🔍 定时器数量: ${timers.size}`);
    }
  } catch (error) {
    logger.error('❌ 检查多维表格记录失败:', error.message);
    logger.error('📋 错误详情:', error.stack);
  }
};

/**
 * 获取当前定时器数量
 * @returns {number} 定时器数量
 */
exports.getTimerCount = function () {
  return timeWheel.getSize();
};

/**
 * 清除所有定时器
 */
exports.clearAllTimers = function () {
  timeWheel.clearAll();
  timers.clear();
  logger.info(`🔄 已清除所有定时器`);
};