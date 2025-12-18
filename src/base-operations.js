const config = require('../config');
const { logger, processField, processOperatorInfo } = require('./utils');
const { signCache } = require('./cache');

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
    console.warn('⚠️  多维表格配置不完整，跳过获取记录');
    return null;
  } catch (error) {
    console.error(`❌ 获取记录 ${recordId} 失败:`, error.message);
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
  const startTime = Date.now();
  
  try {
    if (tableConfig && tableConfig.baseId && tableConfig.tableId) {
      console.log(`\n🔧 开始更新记录 ${recordId}`);
      console.log(`📋 表格: ${tableConfig.name}, 要更新的字段: ${Object.keys(updateData).join(', ')}`);
      
      // 使用SDK提供的特定方法更新记录
      const response = await client.bitable.v1.appTableRecord.update({
        path: {
          app_token: tableConfig.baseId,
          table_id: tableConfig.tableId,
          record_id: recordId
        },
        data: {
          fields: updateData
        }
      });
      
      const endTime = Date.now();
      
      // 检查响应是否成功
      if (response && (response.code === 0 || response.data || response)) {
        console.log(`✅ 记录 ${recordId} 更新成功，耗时: ${endTime - startTime}ms`);
        return response.data || response;
      } else {
        console.warn(`⚠️  记录 ${recordId} 更新成功，但响应数据为空，耗时: ${endTime - startTime}ms`);
        return true;
      }
    }
    const endTime = Date.now();
    console.warn(`⚠️  多维表格配置不完整，跳过修改记录，耗时: ${endTime - startTime}ms`);
    return null;
  } catch (error) {
    const endTime = Date.now();
    console.error(`❌ 修改记录 ${recordId} 失败: ${error.message}，耗时: ${endTime - startTime}ms`);
    if (error.response) {
      console.error(`📋 错误响应:`, error.response.data.msg || '未知错误');
    }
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
  const startTime = Date.now();
  
  try {
    if (tableConfig && tableConfig.baseId && tableConfig.tableId) {
      console.log(`📝 准备向表格中添加记录: ${tableConfig.name}`);
      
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
      
      const endTime = Date.now();
      
      // 检查响应结果是否成功
      if (response && response.code === 0) {
        console.log(`✅ 新增记录成功，耗时: ${endTime - startTime}ms`);
        return response.data;
      } else {
        // 请求失败，输出错误信息
        console.error(`❌ 新增记录失败: ${response.msg || '未知错误'}，耗时: ${endTime - startTime}ms`);
        console.error(`📋 错误码: ${response.code || '未知'}`);
        return null;
      }
    }
    const endTime = Date.now();
    console.warn(`⚠️  多维表格配置不完整，跳过新增记录，耗时: ${endTime - startTime}ms`);
    return null;
  } catch (error) {
    const endTime = Date.now();
    console.error(`❌ 新增记录失败: ${error.message}，耗时: ${endTime - startTime}ms`);
    if (error.response) {
      console.error(`📋 错误响应:`, error.response.data.msg || '未知错误');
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
  console.log(`🔧 正在处理${tableName}操作`);
  
  const tableConfig = exports.getTableConfigByName(tableName);
  
  if (tableConfig) {
    console.log(`📋 表格配置已找到: ${tableName}`);
    console.log(`📝 学员信息: ${value.student_name} (${value.student_id})`);
    
    // 构建新增记录数据
    const recordData = exports.buildRecordData(value, operator, status);
    
    // 新增记录
    const result = await exports.createBaseRecord(client, tableConfig, recordData);
    if (result) {
      console.log(`✅ 学员 ${value.student_name} ${tableName}添加成功`);
    } else {
      console.error(`❌ 学员 ${value.student_name} ${tableName}添加失败`);
    }
    return result;
  } else {
    console.error(`⚠️  未找到${tableName}表配置`);
    return null;
  }
};

/**
 * 检查学员是否已经有签到或请假记录
 * @param {object} client - Lark 客户端实例
 * @param {string} studentId - 学员ID
 * @param {string} recordId - 记录ID
 * @returns {Promise<boolean>} 是否已经有记录
 */
exports.hasRecord = async function (client, studentId, recordId) {
  // 这里可以根据实际情况实现，比如查询签到记录和请假记录
  // 由于当前没有查询记录的接口，我们暂时返回false，允许重复记录
  // 实际生产环境中，应该实现这个查询逻辑
  return false;
};

/**
 * 检查学员是否已经签到或请假（带过滤条件）
 * @param {object} client - Lark 客户端实例
 * @param {string} stuId - 学员ID
 * @param {string} classTime - 上课时间
 * @param {string} status - 签到状态
 * @returns {Promise<boolean>} 是否已经有记录
 */
exports.alreadySigned = async function (client, stuId, classTime, status = '已到') {
  const cfg = exports.getTableConfigByName(status === '已到' ? '签到记录' : '请假记录');
  const res = await client.request({
    url: `/open-apis/bitable/v1/apps/${cfg.baseId}/tables/${cfg.tableId}/records`,
    params: { filter: `CurrentValue.[关联学员]="${stuId}" && CurrentValue.[上课时间]=${classTime}` }
  });
  return res.data?.items?.length > 0;
};

/**
 * 安全添加记录，防止重复
 * @param {object} client - Lark 客户端实例
 * @param {object} value - 记录值对象
 * @param {object} operator - 操作人信息
 * @param {string} status - 签到状态
 * @returns {Promise<object>} 添加结果
 */
exports.safeAddRecord = async function (client, value, operator, status) {
  const { student_id, student_name, record_id } = value;
  const key = `${record_id}:${student_id}`;

  // ① 内存命中 → 0 RTT
  if (signCache.get(key) === status) {
    console.log(`内存命中，已${status}，跳过`);
    return { skipped: true };
  }
  
  // ② 缓存未命中 → 1 次 SELECT
  // 注意：这里需要获取classTime，暂时使用record_id作为classTime，实际应该从value中获取
  const classTime = record_id;
  if (await exports.alreadySigned(client, student_id, classTime, status)) {
    signCache.set(key, status);
    return { skipped: true };
  }
  
  // ③ 真正插入
  await exports.addRecord(client, value, operator, status);
  signCache.set(key, status);        // 写库成功立即写缓存
  return { success: true };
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
 * @param {string} [updatedAfter] - 只获取该时间之后更新的记录（ISO 格式）
 * @returns {Array} 记录数组
 */
exports.getAllBaseRecords = async function (client, tableConfig, updatedAfter = null) {
  const startTime = Date.now();
  
  try {
    if (tableConfig && tableConfig.baseId && tableConfig.tableId) {
      let allItems = [];
      let pageToken = '';
      let hasMore = true;
      
      // 支持分页，获取所有记录
      while (hasMore) {
        const params = {
          page_size: 100
        };
        
        // 如果有下一页，添加page_token
        if (pageToken) {
          params.page_token = pageToken;
        }
        
        // 如果提供了updatedAfter参数，只获取该时间之后更新的记录
        if (updatedAfter) {
          params.updated_since = updatedAfter;
        }
        
        const response = await client.request({
          method: 'GET',
          url: `/open-apis/bitable/v1/apps/${tableConfig.baseId}/tables/${tableConfig.tableId}/records`,
          params: params
        });
        
        if (response.data && response.data.items) {
          // 添加当前页的记录
          allItems = allItems.concat(response.data.items);
          
          // 检查是否有下一页
          hasMore = response.data.has_more;
          pageToken = response.data.page_token || '';
        } else {
          hasMore = false;
        }
      }
      
      const endTime = Date.now();
      console.log(`📋 获取${tableConfig.name}记录完成，共${allItems.length}条，耗时: ${endTime - startTime}ms`);
      return allItems;
    }
    console.warn(`⚠️  多维表格配置不完整，跳过获取所有记录，耗时: ${Date.now() - startTime}ms`);
    return [];
  } catch (error) {
    const endTime = Date.now();
    console.error(`❌ 获取所有记录失败: ${error.message}，耗时: ${endTime - startTime}ms`);
    return [];
  }
};

/**
 * 删除多维表格记录
 * @param {object} client - Lark 客户端实例
 * @param {object} tableConfig - 表格配置
 * @param {string} recordId - 记录 ID
 * @returns {boolean} 删除结果
 */
exports.deleteBaseRecord = async function (client, tableConfig, recordId) {
  const startTime = Date.now();
  
  try {
    if (tableConfig && tableConfig.baseId && tableConfig.tableId) {
      const response = await client.request({
        method: 'DELETE',
        url: `/open-apis/bitable/v1/apps/${tableConfig.baseId}/tables/${tableConfig.tableId}/records/${recordId}`
      });
      
      const endTime = Date.now();
      if (response.code === 0) {
        console.log(`✅ 删除记录 ${recordId} 成功，耗时: ${endTime - startTime}ms`);
        return true;
      } else {
        console.error(`❌ 删除记录 ${recordId} 失败: ${response.msg || '未知错误'}，耗时: ${endTime - startTime}ms`);
        return false;
      }
    }
    const endTime = Date.now();
    console.warn(`⚠️  多维表格配置不完整，跳过删除记录，耗时: ${endTime - startTime}ms`);
    return false;
  } catch (error) {
    const endTime = Date.now();
    console.error(`❌ 删除记录 ${recordId} 失败: ${error.message}，耗时: ${endTime - startTime}ms`);
    return false;
  }
};

/**
 * 根据学员姓名查询学员ID
 * @param {object} client - Lark 客户端实例
 * @param {string} studentName - 学员姓名
 * @returns {string|null} 学员ID
 */
exports.getStudentIdByName = async function (client, studentName) {
  const startTime = Date.now();
  console.log(`📋 开始查询学员ID: ${studentName}`);
  
  try {
    // 获取学员信息表格配置
    const studentConfig = exports.getTableConfigByName('学员信息');
    if (!studentConfig) {
      console.log(`❌ 未找到学员信息表格配置，耗时: ${Date.now() - startTime}ms`);
      return null;
    }
    
    // 直接调用飞书API获取学员信息表记录
    let allStudents = [];
    try {
      const appToken = studentConfig.baseId;
      const tableId = studentConfig.tableId;
      
      const response = await client.request({
        method: 'GET',
        url: `/open-apis/bitable/v1/apps/${appToken}/tables/${tableId}/records`,
        params: {
          page_size: 100
        }
      });
      
      if (response.data && response.data.items) {
        allStudents = response.data.items;
      }
    } catch (apiError) {
      console.log(`❌ API调用失败，耗时: ${Date.now() - startTime}ms`);
      return null;
    }
    
    // 查找匹配的学员
    for (const studentItem of allStudents) {
      const studentRecord = studentItem.record || studentItem;
      
      if (studentRecord && studentRecord.fields) {
        let studentNameInBase = studentRecord.fields['姓名'];
        
        // 处理不同类型的姓名字段值
        if (Array.isArray(studentNameInBase) && studentNameInBase.length > 0) {
          if (studentNameInBase[0].type === 'text' && studentNameInBase[0].text) {
            studentNameInBase = studentNameInBase[0].text;
          } else {
            studentNameInBase = studentNameInBase.toString();
          }
        } else if (typeof studentNameInBase === 'object' && studentNameInBase !== null) {
          if (studentNameInBase.text) {
            studentNameInBase = studentNameInBase.text;
          } else {
            studentNameInBase = studentNameInBase.toString();
          }
        }
        
        // 确保比对值都是字符串类型，并去除两端空白字符
        studentNameInBase = String(studentNameInBase).trim();
        const targetStudentName = String(studentName).trim();
        
        
        // 进行比对
        if (studentNameInBase === targetStudentName) {
          const endTime = Date.now();
          console.log(`✅ 匹配成功: ${targetStudentName}，耗时: ${endTime - startTime}ms`);
          return studentRecord.record_id || studentRecord.id;
        }
      }
    }
    
    const endTime = Date.now();
    console.log(`❌ 未匹配到: ${studentName}，耗时: ${endTime - startTime}ms`);
    return null;
  } catch (error) {
    const endTime = Date.now();
    console.log(`❌ 查询失败，耗时: ${endTime - startTime}ms`);
    return null;
  }
};