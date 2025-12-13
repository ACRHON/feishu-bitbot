const config = require('../config');
const { logger, processField, processOperatorInfo } = require('./utils');

/**
 * 检查多维表格配置是否完整
 * @returns {boolean} 配置是否完整
 */
exports.hasValidBaseConfig = function () {
  return config.bases && Array.isArray(config.bases) && config.bases.length > 0;
};

/**
 * 根据表格名称获取表格配置
 * @param {string} name - 表格名称
 * @returns {object|null} 表格配置对象
 */
exports.getTableConfigByName = function (name) {
  return config.bases.find(base => base.name === name) || null;
};

/**
 * 获取单条多维表格记录
 * @param {object} client - Lark 客户端实例
 * @param {object} tableConfig - 表格配置
 * @param {string} recordId - 记录 ID
 * @returns {object|null} 记录对象
 */
exports.getBaseRecord = async function (client, tableConfig, recordId) {
  try {
    if (tableConfig && tableConfig.baseId && tableConfig.tableId) {
      const response = await client.request({
        method: 'GET',
        url: `/open-apis/bitable/v1/apps/${tableConfig.baseId}/tables/${tableConfig.tableId}/records/${recordId}`
      });
      return response.data.record;
    }
    logger.warn('⚠️  多维表格配置不完整，跳过获取记录');
    return null;
  } catch (error) {
    logger.error(`❌ 获取记录 ${recordId} 失败:`, error.message);
    return null;
  }
};

/**
 * 修改多维表格记录
 * @param {object} client - Lark 客户端实例
 * @param {object} tableConfig - 表格配置
 * @param {string} recordId - 记录 ID
 * @param {object} updateData - 更新数据
 * @returns {object|null} 更新结果
 */
exports.updateBaseRecord = async function (client, tableConfig, recordId, updateData) {
  try {
    if (tableConfig && tableConfig.baseId && tableConfig.tableId) {
      const response = await client.request({
        method: 'PUT',
        url: `/open-apis/bitable/v1/apps/${tableConfig.baseId}/tables/${tableConfig.tableId}/records/${recordId}`,
        data: {
          fields: updateData
        }
      });
      return response.data;
    }
    logger.warn('⚠️  多维表格配置不完整，跳过修改记录');
    return null;
  } catch (error) {
    logger.error(`❌ 修改记录 ${recordId} 失败:`, error.message);
    return null;
  }
};

/**
 * 新增多维表格记录
 * @param {object} client - Lark 客户端实例
 * @param {object} tableConfig - 表格配置
 * @param {object} recordData - 记录数据
 * @returns {object|null} 创建结果
 */
exports.createBaseRecord = async function (client, tableConfig, recordData) {
  try {
    if (tableConfig && tableConfig.baseId && tableConfig.tableId) {
      logger.info(`📝 准备向表格中添加记录: ${tableConfig.baseId}/${tableConfig.tableId}`);
      logger.info(`📋 表格名称: ${tableConfig.name}`);
      logger.info(`🔍 准备添加的记录数据:`, JSON.stringify(recordData, null, 2));
      
      const response = await client.request({
        method: 'POST',
        url: `/open-apis/bitable/v1/apps/${tableConfig.baseId}/tables/${tableConfig.tableId}/records`,
        params: {
          // 用户 ID 类型，默认值：open_id
          user_id_type: 'open_id',
          // 忽略一致性读写检查，提高性能
          ignore_consistency_check: true
        },
        data: {
          fields: recordData
        }
      });
      
      logger.info(`📥 收到响应:`, JSON.stringify(response, null, 2));
      
      // 检查响应结果是否成功
      if (response && response.code === 0) {
        logger.info(`✅ 新增记录成功`);
        return response.data;
      } else {
        // 请求失败，输出详细错误信息
        logger.error(`❌ 新增记录失败: ${response.msg || '未知错误'}`);
        logger.error(`📋 错误码: ${response.code || '未知'}`);
        logger.error(`📥 完整响应:`, JSON.stringify(response, null, 2));
        return null;
      }
    }
    logger.warn('⚠️  多维表格配置不完整，跳过新增记录');
    return null;
  } catch (error) {
    logger.error(`❌ 新增记录失败:`, error.message);
    logger.error(`📋 错误堆栈:`, error.stack);
    if (error.response) {
      logger.error(`📥 错误响应数据:`, JSON.stringify(error.response.data, null, 2));
    }
    return null;
  }
};

/**
 * 向签到记录表或请假记录表中新增记录
 * @param {object} client - Lark 客户端实例
 * @param {object} value - 按钮值对象
 * @param {object} operator - 操作人信息
 * @param {string} status - 签到状态
 * @returns {object|null} 添加结果
 */
exports.addRecord = async function (client, value, operator, status) {
  // 获取对应表格配置
  const tableName = (status === "已到" || status === "补课") ? "签到记录" : "请假记录";
  logger.info(`🔧 正在处理${tableName}操作`);
  
  const tableConfig = exports.getTableConfigByName(tableName);
  
  if (tableConfig) {
    logger.info(`📋 表格配置已找到: ${tableName}`);
    logger.info(`📝 学员信息: ${value.student_name} (${value.student_id})`);
    
    // 构建新增记录数据
    const recordData = exports.buildRecordData(value, operator, status);
    logger.info(`🔍 构建的记录数据:`, JSON.stringify(recordData, null, 2));
    
    // 新增记录
    const result = await exports.createBaseRecord(client, tableConfig, recordData);
    if (result) {
      logger.info(`✅ 学员 ${value.student_name} ${tableName}添加成功`);
      logger.info(`📋 新增记录结果:`, JSON.stringify(result, null, 2));
    } else {
      logger.error(`❌ 学员 ${value.student_name} ${tableName}添加失败`);
    }
    return result;
  } else {
    logger.error(`⚠️  未找到${tableName}表配置`);
    return null;
  }
};

/**
 * 构建新增记录数据
 * @param {object} value - 记录值对象
 * @param {object} operator - 操作人信息
 * @param {string} status - 签到状态
 * @returns {object} 构建后的记录数据
 */
exports.buildRecordData = function (value, operator, status) {
  // 处理操作人信息
  const operatorField = processOperatorInfo(operator);
  
  // 构建基础记录数据
  const recordData = {
    "姓名": value.student_name,
    "校区名称": value.campus_name,
    "课程": value.course_name,
    "签到情况": status,
    "关联学员": [value.student_id],
    "操作人": operatorField,
    "签到方式": "教务机器人"
  };
  
  // 只有请假状态不添加老师信息
  if (status !== "请假" && value.teacher) {
    // 分割老师姓名，支持多个老师
    const teachers = value.teacher.split(/\s+/).filter(teacher => teacher.trim() !== '');
    
    if (teachers.length > 0) {
      // 第一个老师作为上课老师
      recordData["上课老师"] = teachers[0];
      
      // 如果有第二个老师，作为助教老师
      if (teachers.length > 1) {
        recordData["助教老师"] = teachers[1];
      }
    }
  }
  
  return recordData;
};

/**
 * 获取表格中的所有记录
 * @param {object} client - Lark 客户端实例
 * @param {object} tableConfig - 表格配置
 * @returns {Array} 记录数组
 */
exports.getAllBaseRecords = async function (client, tableConfig) {
  try {
    if (tableConfig && tableConfig.baseId && tableConfig.tableId) {
      const response = await client.request({
        method: 'GET',
        url: `/open-apis/bitable/v1/apps/${tableConfig.baseId}/tables/${tableConfig.tableId}/records`,
        params: {
          page_size: 100
        }
      });
      return response.data && response.data.items ? response.data.items : [];
    }
    logger.warn('⚠️  多维表格配置不完整，跳过获取所有记录');
    return [];
  } catch (error) {
    logger.error(`❌ 获取所有记录失败:`, error.message);
    return [];
  }
};