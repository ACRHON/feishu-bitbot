const config = require('../config');
const { logger, processField, processOperatorInfo } = require('./utils');
const { 
  signCache, 
  studentCache, 
  studentNameMap, 
  getStudentIdByName: getStudentIdFromCacheMap, 
  setStudentInfo, 
  setStudentsInfo,
  apiCache,
  generateApiCacheKey,
  getApiCache,
  setApiCache
} = require('./cache');

/**
 * 通用API调用包装函数，带缓存机制
 * @param {object} client - Lark客户端实例
 * @param {object} options - API请求选项
 * @param {boolean} useCache - 是否使用缓存
 * @returns {object} API响应结果
 */
async function callApiWithCache(client, options, useCache = true) {
  if (!useCache) {
    return await client.request(options);
  }
  
  // 生成缓存键
  const cacheKey = generateApiCacheKey(options.url, options.params || {});
  
  // 检查缓存
  const cachedResult = getApiCache(cacheKey);
  if (cachedResult) {
    console.log(`📋 API缓存命中: ${options.url}`);
    return cachedResult;
  }
  
  // 缓存未命中，调用API
  console.log(`📋 API缓存未命中: ${options.url}`);
  const result = await client.request(options);
  
  // 设置缓存
  setApiCache(cacheKey, result);
  
  return result;
}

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
      const response = await callApiWithCache(client, {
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
      
      // 使用client.request方法更新记录，与其他函数保持一致
      const response = await client.request({
        method: 'PUT',
        url: `/open-apis/bitable/v1/apps/${tableConfig.baseId}/tables/${tableConfig.tableId}/records/${recordId}`,
        params: {
          user_id_type: 'open_id'
        },
        data: {
          fields: updateData
        }
      });
      
      const endTime = Date.now();
      
      // 检查响应是否成功
      if (response && response.code === 0) {
        console.log(`✅ 记录 ${recordId} 更新成功，耗时: ${endTime - startTime}ms`);
        return response.data || response;
      } else {
        console.error(`❌ 记录 ${recordId} 更新失败: ${response.msg || '未知错误'}，耗时: ${endTime - startTime}ms`);
        return null;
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
      // 输出构建的记录数据，查看使用了哪些字段名
      console.log(`📋 构建的记录数据:`, JSON.stringify(recordData, null, 2));
      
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
        // 请求失败，输出完整错误信息
        console.error(`❌ 新增记录失败，耗时: ${endTime - startTime}ms`);
        console.error(`📋 响应状态: ${response.status}`);
        console.error(`📋 响应数据:`, JSON.stringify(response, null, 2));
        console.error(`📋 错误码: ${response.code || '未知'}`);
        console.error(`📋 错误信息: ${response.msg || '未知错误'}`);
        return null;
      }
    }
    const endTime = Date.now();
    console.warn(`⚠️  多维表格配置不完整，跳过新增记录，耗时: ${endTime - startTime}ms`);
    return null;
  } catch (error) {
    const endTime = Date.now();
    console.error(`❌ 新增记录异常失败，耗时: ${endTime - startTime}ms`);
    console.error(`📋 异常信息:`, error.message);
    if (error.response) {
      console.error(`📋 错误响应:`, JSON.stringify(error.response.data, null, 2));
      console.error(`📋 错误码:`, error.response.data.code);
      console.error(`📋 错误信息:`, error.response.data.msg);
      console.error(`📋 错误详情:`, error.response.data.error);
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
  const tableName = (status === "已到" || status === "补课" || status === "补签") ? "签到记录" : "请假记录";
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
      const recordId = result.record?.record_id || result.record_id || null;
      console.log(`✅ 学员 ${value.student_name} ${tableName}添加成功，记录ID: ${recordId}`);
      return { success: true, recordId: recordId, data: result };
    } else {
      console.error(`❌ 学员 ${value.student_name} ${tableName}添加失败`);
      return { success: false };
    }
  } else {
    console.error(`⚠️  未找到${tableName}表配置`);
    return { success: false };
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
  try {
    const cfg = exports.getTableConfigByName(status === '已到' ? '签到记录' : '请假记录');
    
    // 检查配置是否存在
    if (!cfg) {
      console.error(`❌ 未找到${status === '已到' ? '签到记录' : '请假记录'}表配置`);
      return false;
    }
    
    // 调用飞书API，添加超时设置和错误处理
    const res = await client.request({
      url: `/open-apis/bitable/v1/apps/${cfg.baseId}/tables/${cfg.tableId}/records`,
      params: { 
        filter: `CurrentValue.[关联学员]="${stuId}" && CurrentValue.[上课时间]="${classTime}"`
      },
      timeout: 10000 // 设置10秒超时
    });
    
    return res.data?.items?.length > 0;
  } catch (error) {
    console.error(`❌ 检查学员签到状态失败: ${error.message}`);
    if (error.response) {
      console.error(`📋 错误响应:`, error.response.data.msg || '未知错误');
    }
    // 发生错误时默认返回false，允许继续操作
    return false;
  }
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
  const key = `${record_id}:${student_id}:${status}`;

  // ① 内存命中 → 0 RTT
  if (signCache.get(key) === status) {
    console.log(`内存命中，学员 ${student_name} (${student_id}) 已${status}，跳过`);
    return { skipped: true };
  }
  
  // ② 缓存未命中 → 1 次 SELECT
  // 使用record_id作为classTime，确保只检查当前课程的记录
  const classTime = record_id;
  const alreadySigned = await exports.alreadySigned(client, student_id, classTime, status);
  if (alreadySigned) {
    console.log(`数据库已存在记录，学员 ${student_name} (${student_id}) 已${status}，跳过`);
    signCache.set(key, status);
    return { skipped: true };
  }
  
  // ③ 真正插入
  console.log(`准备插入记录，学员 ${student_name} (${student_id}) ${status}`);
  const addResult = await exports.addRecord(client, value, operator, status);
  if (addResult.success) {
    signCache.set(key, status);        // 写库成功立即写缓存
    console.log(`记录插入成功，学员 ${student_name} (${student_id}) ${status}`);
    return { success: true, recordId: addResult.recordId };
  } else {
    console.error(`记录插入失败，学员 ${student_name} (${student_id}) ${status}`);
    return { success: false };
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
    "课程名称": value.class_name,
    "签到情况": status,
    "关联学员": [value.student_id],
    "操作人": operatorField,
    "记录方式": "教务机器人"
  };
  
  // 只有请假状态不添加老师信息
  if (status !== "请假" && status !== "缺勤" && value.teacher) {
    // 分割老师姓名，支持多个老师
    const teachers = value.teacher.split(/\s+/).filter(teacher => teacher.trim() !== '');
    
    if (teachers.length > 0) {
      // 第一个老师作为上课老师
      recordData["上课老师"] = teachers[0];
      
      // 如果有第二个老师，作为助教老师
      if (teachers.length > 1) {
        recordData["助教老师"] = teachers.slice(1).map(t => t.trim()).join(',');
      }
    }
  }
  
  // 输出构建的记录数据，便于调试
  console.log(`📋 最终构建的记录数据:`, JSON.stringify(recordData, null, 2));
  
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
 * 删除学员的缺勤记录
 * @param {object} client - Lark 客户端实例
 * @param {string} absentRecordId - 缺勤记录 ID
 * @returns {boolean} 删除结果
 */
exports.deleteAbsentRecord = async function (client, absentRecordId) {
  // 获取请假记录表配置
  const leaveConfig = exports.getTableConfigByName('请假记录');
  if (!leaveConfig) {
    console.error(`❌ 未找到请假记录表格配置`);
    return false;
  }
  
  // 删除缺勤记录
  return await exports.deleteBaseRecord(client, leaveConfig, absentRecordId);
};

/**
 * 根据学员姓名查询学员ID
 * @param {object} client - Lark 客户端实例
 * @param {string} studentName - 学员姓名
 * @returns {string|null} 学员ID
 */
exports.getStudentIdByName = async function (client, studentName) {
  const startTime = Date.now();
  const trimmedName = String(studentName).trim();
  console.log(`📋 开始查询学员ID: ${trimmedName}`);
  
  try {
    // 1. 先从缓存中查找
    const cachedStudentId = getStudentIdFromCacheMap(trimmedName);
    if (cachedStudentId) {
      const endTime = Date.now();
      console.log(`✅ 缓存命中: ${trimmedName}，耗时: ${endTime - startTime}ms`);
      return cachedStudentId;
    }
    
    console.log(`📋 缓存未命中: ${trimmedName}，开始从API获取`);
    
    // 2. 缓存未命中，从API获取学员信息
    // 获取学员信息表格配置
    const studentConfig = exports.getTableConfigByName('学员信息');
    if (!studentConfig) {
      console.log(`❌ 未找到学员信息表格配置，耗时: ${Date.now() - startTime}ms`);
      return null;
    }
    
    // 直接调用飞书API获取学员信息表记录，使用过滤参数只查询特定姓名的学员
    let allStudents = [];
    let pageToken = '';
    let hasMore = true;
    
    try {
      const appToken = studentConfig.baseId;
      const tableId = studentConfig.tableId;
      const studentNameField = studentConfig.studentsID || '姓名';
      
      // 构建过滤条件，只查询姓名匹配的学员
      const filter = `{"field_name":"${studentNameField}","filter_type":"text","text":"${trimmedName}"}`;
      
      // 循环获取所有页的记录
      while (hasMore) {
        const response = await callApiWithCache(client, {
          method: 'GET',
          url: `/open-apis/bitable/v1/apps/${appToken}/tables/${tableId}/records`,
          params: {
            page_size: 100,
            page_token: pageToken,
            filter: filter // 添加过滤参数
          }
        });
        
        if (response.data && response.data.items) {
          allStudents = allStudents.concat(response.data.items);
        }
        
        // 检查是否还有更多记录
        hasMore = response.data && response.data.has_more;
        // 获取下一页的page_token
        pageToken = response.data && response.data.page_token;
      }
      
      console.log(`📋 共获取到 ${allStudents.length} 条学员记录`);
    } catch (apiError) {
      console.log(`❌ API调用失败，耗时: ${Date.now() - startTime}ms`);
      console.log(`📝 错误详情: ${apiError.message}`);
      return null;
    }
    
    // 3. 处理获取到的学员信息，存入缓存
    const studentsToCache = [];
    let matchedStudentId = null;
    
    for (const studentItem of allStudents) {
      const studentRecord = studentItem.record || studentItem;
      
      if (studentRecord && studentRecord.fields) {
        // 使用配置文件中定义的姓名字段，默认为'姓名'
        const studentNameField = studentConfig.studentsID || '姓名';
        let studentNameInBase = studentRecord.fields[studentNameField];
        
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
        const studentId = studentRecord.record_id || studentRecord.id;
        
        // 构建学员信息对象
        const studentInfo = {
          id: studentId,
          name: studentNameInBase,
          fields: studentRecord.fields
        };
        
        // 添加到缓存列表
        studentsToCache.push(studentInfo);
        
        // 检查是否匹配目标学员
        if (studentNameInBase === trimmedName) {
          matchedStudentId = studentId;
        }
      }
    }
    
    // 4. 批量更新缓存
    if (studentsToCache.length > 0) {
      setStudentsInfo(studentsToCache);
      console.log(`✅ 已将 ${studentsToCache.length} 条学员信息存入缓存`);
    }
    
    const endTime = Date.now();
    
    if (matchedStudentId) {
      console.log(`✅ 匹配成功: ${trimmedName}，耗时: ${endTime - startTime}ms`);
      return matchedStudentId;
    } else {
      console.log(`❌ 未匹配到: ${trimmedName}，耗时: ${endTime - startTime}ms`);
      return null;
    }
  } catch (error) {
    const endTime = Date.now();
    console.log(`❌ 查询失败，耗时: ${endTime - startTime}ms`);
    console.error(`📝 错误详情: ${error.message}`);
    return null;
  }
};