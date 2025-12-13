const config = require('../config');
const { logger } = require('./utils');
const { getTableConfigByName, getBaseRecord, getAllBaseRecords } = require('./base-operations');
const { sendTestMessage } = require('./message-handler');

// 定时器管理对象，key: `${tableConfig.baseId}-${tableConfig.tableId}-${recordId}`
// 值包含timerId和详细信息
const timers = new Map();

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
    const now = Date.now();
    const time = new Date(classTime).getTime();
    
    // 检查时间是否有效
    if (isNaN(time)) {
      logger.error(`❌ 添加定时器失败：时间格式错误 ${classTime}`);
      return false;
    }
    
    // 如果时间已过，跳过
    if (time <= now) {
      logger.info(`⏰ 时间已过，跳过定时器创建：${new Date(classTime).toLocaleString()} (记录ID: ${recordId})`);
      return false;
    }
    
    // 计算延迟时间（毫秒）
    const delay = time - now;
    
    // 创建唯一的定时器键，使用固定格式便于清除
    const timerKey = `${tableConfig.baseId}-${tableConfig.tableId}-${recordId}`;
    
    // 如果已存在相同记录的定时器，先清除
    if (timers.has(timerKey)) {
      const existingTimer = timers.get(timerKey);
      clearTimeout(existingTimer.timerId);
      logger.info(`🔄 更新定时器：${new Date(classTime).toLocaleString()} (记录ID: ${recordId})`);
    }
    
    // 创建定时器
    const timerId = setTimeout(async () => {
      // 触发器开始执行时输出详细日志
      logger.info(`\n🚀 定时器开始执行: ${new Date(classTime).toLocaleString()} (记录ID: ${recordId})`);
      await sendTestMessage(client, tableConfig, chatId, classTime, recordId);
      // 发送完成后移除定时器记录
      timers.delete(timerKey);
      logger.info(`🔄 定时器已执行并移除: ${timerKey}`);
    }, delay);
    
    // 保存定时器记录，包含详细信息
    timers.set(timerKey, {
      timerId,
      recordId,
      classTime,
      triggerTime: time,
      delay,
      tableConfig
    });
    
    logger.info(`✅ 定时器添加成功: ${timerKey}，触发时间: ${new Date(classTime).toLocaleString()}`);
    return true;
  } catch (error) {
    logger.error(`❌ 添加定时器失败：${error.message}`);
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
  
  // 创建一个数组来存储需要清除的键，避免在迭代中修改Map
  const keysToDelete = [];
  
  for (const [timerKey, timerInfo] of timers.entries()) {
    // 直接比较recordId，因为定时器键的格式是固定的
    if (timerInfo.recordId === recordId) {
      clearTimeout(timerInfo.timerId);
      keysToDelete.push(timerKey);
      timerCount++;
    }
  }
  
  // 删除所有匹配的定时器
  for (const key of keysToDelete) {
    timers.delete(key);
  }
  
  if (timerCount > 0) {
    logger.info(`🔄 已清除 ${timerCount} 个与记录 ${recordId} 相关的定时器`);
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
  }
  
  // 处理记录的内部函数
  function processRecord(record, tableConfig) {
    logger.info(`📋 开始处理记录 ${recordId}，表格: ${tableConfig.name}`);
    const fields = record.fields;
    logger.info(`📋 记录字段: ${JSON.stringify(fields)}`);
    
    const classTimeField = fields[tableConfig.timeFieldName];
    logger.info(`📋 上课时间字段: ${JSON.stringify(classTimeField)}`);
    
    // 如果有上课时间字段，创建新定时器
    if (classTimeField) {
      let classTime;
      
      // 处理不同格式的时间字段
      if (typeof classTimeField === 'object' && classTimeField.value) {
        classTime = classTimeField.value;
        logger.info(`📋 解析上课时间（对象格式）: ${classTime}`);
      } else if (typeof classTimeField === 'string') {
        classTime = classTimeField;
        logger.info(`📋 解析上课时间（字符串格式）: ${classTime}`);
      } else if (typeof classTimeField === 'number') {
        classTime = new Date(classTimeField).toISOString();
        logger.info(`📋 解析上课时间（数字格式）: ${classTime}`);
      }
      
      if (classTime) {
        logger.info(`📋 准备添加定时器，上课时间: ${classTime}`);
        exports.addTimer(client, tableConfig, classTime, config.feishu.chatId, recordId);
      } else {
        logger.error(`❌ 无法解析上课时间: ${JSON.stringify(classTimeField)}`);
      }
    } else {
      logger.error(`❌ 记录 ${recordId} 中没有找到上课时间字段: ${tableConfig.timeFieldName}`);
    }
  }
};

/**
 * 检查多维表格记录并添加定时器
 * @param {object} client - Lark 客户端实例
 */
exports.checkBaseRecords = async function (client) {
  try {
    logger.info('\n🔍 开始检查多维表格记录...');
    
    if (!config.bases || !Array.isArray(config.bases) || config.bases.length === 0) {
      logger.info('⚠️  多维表格信息未配置，跳过检查');
      return;
    }
    
    // 遍历所有表格配置
    for (const tableConfig of config.bases) {
      logger.info(`\n📋 检查表格: ${tableConfig.name}`);
      
      try {
        const records = await getAllBaseRecords(client, tableConfig);
        logger.info(`📝 记录数量: ${records.length}`);
        
        // 遍历所有记录
        for (const record of records) {
          const recordId = record.record_id;
          const fields = record.fields;
          const classTimeField = fields[tableConfig.timeFieldName];
          
          if (classTimeField) {
            let classTime;
            
            // 处理不同格式的时间字段
            if (typeof classTimeField === 'object' && classTimeField.value) {
              classTime = classTimeField.value;
            } else if (typeof classTimeField === 'string') {
              classTime = classTimeField;
            } else if (typeof classTimeField === 'number') {
              classTime = new Date(classTimeField).toISOString();
            }
            
            if (classTime) {
              // 直接添加定时器，addTimer函数内部会处理重复情况
              exports.addTimer(client, tableConfig, classTime, config.feishu.chatId, recordId);
            }
          }
        }
      } catch (error) {
        logger.error(`❌ 检查表格 ${tableConfig.name} 失败:`, error.message);
      }
    }
    
    // 输出定时器状态
    logger.info(`\n📋 当前定时器数量: ${timers.size}`);
    
    // 显示定时器的详细信息和具体触发时间
    if (timers.size > 0) {
      logger.info(`🔍 定时器数量: ${timers.size}`);
      // 输出所有定时器的详细信息
      logger.info('🔍 定时器详细信息:');
      for (const [key, timerInfo] of timers.entries()) {
        logger.info(`  - ${key}: 触发时间: ${new Date(timerInfo.triggerTime).toLocaleString()}, 延迟: ${timerInfo.delay}ms`);
      }
    }
  } catch (error) {
    logger.error('❌ 检查多维表格记录失败:', error.message);
  }
};

/**
 * 获取当前定时器数量
 * @returns {number} 定时器数量
 */
exports.getTimerCount = function () {
  return timers.size;
};

/**
 * 清除所有定时器
 */
exports.clearAllTimers = function () {
  for (const [timerKey, timerInfo] of timers.entries()) {
    clearTimeout(timerInfo.timerId);
  }
  timers.clear();
  logger.info(`🔄 已清除所有定时器`);
};