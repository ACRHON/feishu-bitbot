const { logger } = require('../../utils');
const { getTableConfigByName, getBaseRecord, getStudentIdByName, deleteBaseRecord, updateBaseRecord } = require('../../base-operations');
const { sendCardMessage, buildClassReminderCard } = require('../../card-builder');
const { updateRecordTimer } = require('../../timer-manager');
// 导入配置文件，用于根据tableId判断表格类型
const config = require('../../../config');

/**
 * 多维表格记录变更事件插件
 */
module.exports = {
  name: 'bitable-record-changed-plugin',
  
  // 防抖机制：存储正在处理的记录ID和超时ID
  debounceMap: new Map(),
  
  /**
   * 处理多维表格记录变更事件
   * @param {string} eventType - 事件类型
   * @param {object} eventData - 事件数据
   */
  async handleEvent(eventType, eventData) {
    try {
      logger.info(`📝 接收到多维表格记录变更事件: ${eventType}`);
      // 只打印事件摘要，避免循环引用错误
      logger.info(`📋 事件摘要: event_id=${eventData.event_id}, event_type=${eventData.event_type}, file_token=${eventData.file_token}, table_id=${eventData.table_id}`);
      
      // 提取事件数据，尝试多种可能的结构
      logger.info(`📋 开始提取事件数据...`);
      
      // 打印原始eventData结构，便于调试
      logger.info(`📋 eventData类型: ${typeof eventData}`);
      logger.info(`📋 eventData是否包含event: ${'event' in eventData}`);
      logger.info(`📋 eventData是否包含data: ${'data' in eventData}`);
      
      // 提取事件数据，支持多种事件格式
      const event = eventData?.event || eventData?.data || eventData;
      logger.info(`📋 提取后的event类型: ${typeof event}`);
      logger.info(`📋 提取后的event包含parsedEvent: ${'parsedEvent' in event}`);
      
      // 提取resource，支持多种事件格式
      const resource = event?.resource || event?.table || event?.resource_info;
      logger.info(`📋 提取后的resource: ${resource ? typeof resource : 'undefined'}`);
      
      // 提取table相关信息，支持多种事件格式
      let tableName = '';
      let tableId = '';
      
      // 方式1: 从resource中获取
      if (resource) {
        tableName = resource?.table_name || resource?.name || '';
        tableId = resource?.table_id || '';
      }
      
      // 方式2: 直接从event中获取
      if (!tableName) {
        tableName = event?.table_name || event?.table || '';
      }
      if (!tableId) {
        tableId = event?.table_id || '';
      }
      
      // 方式3: 从action_list中判断是否包含签到记录的典型字段
      const hasSignRecordFields = event?.action_list?.some(action => 
        action?.after_value?.some(field => {
          const fieldValue = field?.field_value || '';
          
          // 尝试解析JSON字符串，获取实际文本值
          let actualValue = fieldValue;
          try {
            // 解析field_value（可能是JSON格式）
            const parsed = JSON.parse(fieldValue);
            
            // 如果是数组，提取文本内容
            if (Array.isArray(parsed)) {
              actualValue = parsed.map(item => {
                // 处理不同结构的字段值
                if (typeof item === 'object' && item) {
                  return item.text || item.field_value || '';
                }
                return String(item);
              }).join(' ');
            }
            // 如果是对象，提取text属性
            else if (typeof parsed === 'object' && parsed) {
              actualValue = parsed.text || JSON.stringify(parsed);
            }
          } catch (error) {
            // 不是JSON格式，直接使用原始值
            actualValue = fieldValue;
          }
          
          return actualValue.includes('补课') || 
                 actualValue.includes('签到') || 
                 actualValue.includes('课程') ||
                 actualValue.includes('校区') ||
                 actualValue.includes('老师');
        })
      );
      
      logger.info(`📋 提取后的tableName: ${tableName}`);
      logger.info(`📋 提取后的tableId: ${tableId}`);
      logger.info(`📋 是否包含签到记录典型字段: ${hasSignRecordFields}`);
      
      // 打印获取到的表格ID和名称，便于调试
      logger.info(`📋 实际获取到的表格ID: "${tableId}", 表格名称: "${tableName}"`);
      
      // 根据tableId判断表格类型
      let tableType = null;
      let tableConfig = null;
      
      // 遍历配置文件中的表格，匹配tableId
      for (const configTable of config.bases) {
        if (configTable.tableId === tableId) {
          tableType = configTable.name;
          tableConfig = configTable;
          break;
        }
      }
      
      logger.info(`📋 匹配到的表格类型: ${tableType || '未知'}`);
      
      // 判断是否是签到记录表的事件
      const isSignRecordTable = tableType === '签到记录' || hasSignRecordFields;
      
      // 判断是否是排课记录表的事件
      const isScheduleTable = tableType === '排课管理';
      
      logger.info(`📋 事件来源表格: ${tableName || tableId} (类型: ${tableType || '未知'})`);
      logger.info(`📋 是否是签到记录表: ${isSignRecordTable}`);
      logger.info(`📋 是否是排课记录表: ${isScheduleTable}`);
      
      if (isSignRecordTable) {
        logger.info(`📋 开始处理签到记录变更事件...`);
        await this.handleSignRecordChange(eventType, eventData, event, resource);
      } else if (isScheduleTable) {
        logger.info(`📋 开始处理排课记录变更事件...`);
        await this.handleScheduleRecordChange(eventType, eventData, event, resource, tableConfig);
      } else {
        logger.info(`📋 事件不是来自签到记录表或排课记录表，跳过处理`);
      }
      
      return true;
    } catch (error) {
      logger.error(`❌ 处理多维表格记录变更事件失败: ${error.message}`);
      logger.error(error.stack);
      return false;
    }
  },
  
  /**
   * 处理签到记录变更事件
   * @param {string} eventType - 事件类型
   * @param {object} eventData - 事件数据
   * @param {object} event - 提取后的事件对象
   * @param {object} resource - 提取后的资源对象
   */
  async handleSignRecordChange(eventType, eventData, event, resource) {
    try {
      logger.info(`📋 开始处理签到记录变更事件`);
      
      // 从eventData中获取解析后的事件数据
      let record = null;
      let parsedEvent = {};
      
      // 检查eventData是否包含解析后的事件数据
      if (eventData.parsedEvent) {
        parsedEvent = eventData.parsedEvent;
        logger.info(`📋 从eventData获取解析后的事件数据: recordId=${parsedEvent.recordId}, action=${parsedEvent.action}, fieldsCount=${Object.keys(parsedEvent.fields || {}).length}`);
        
        // 从解析后的事件数据创建record对象
        record = {
          record_id: parsedEvent.recordId,
          fields: parsedEvent.fields
        };
        logger.info(`📋 从parsedEvent创建record对象: record_id=${record.record_id}, fieldsCount=${Object.keys(record.fields || {}).length}`);
      } else {
        // 兼容旧格式：尝试多种方式提取记录数据
        logger.info(`📋 开始提取记录数据...`);
        
        // 尝试多种方式获取记录数据
        // 方式1: 直接从event中获取record
        if (event.record) {
          record = event.record;
          logger.info(`📋 从event.record获取到记录数据`);
        }
        // 方式2: 从event.data.event.record获取
        else if (event.data?.event?.record) {
          record = event.data.event.record;
          logger.info(`📋 从event.data.event.record获取到记录数据`);
        }
        // 方式3: 从eventData.event.record获取
        else if (eventData.event?.record) {
          record = eventData.event.record;
          logger.info(`📋 从eventData.event.record获取到记录数据`);
        }
        // 方式4: 从eventData.data.event.record获取
        else if (eventData.data?.event?.record) {
          record = eventData.data.event.record;
          logger.info(`📋 从eventData.data.event.record获取到记录数据`);
        }
        // 方式5: 直接从eventData获取
        else if (eventData.record) {
          record = eventData.record;
          logger.info(`📋 直接从eventData.record获取到记录数据`);
        }
      }
      
      if (!record) {
        logger.error(`❌ 无法获取记录数据，跳过处理`);
        logger.error(`📋 完整eventData: ${JSON.stringify(eventData, null, 2)}`);
        return;
      }
      
      logger.info(`📋 获取到的记录: ${JSON.stringify(record, null, 2)}`);
      
      const recordId = record.record_id || record.id;
      if (!recordId) {
        logger.error(`❌ 无recordId，跳过处理`);
        return;
      }
      
      logger.info(`📋 记录ID: ${recordId}`);
      
      // 防抖逻辑：检查该记录ID是否正在处理中
      if (this.debounceMap.has(recordId)) {
        logger.info(`📋 记录ID: ${recordId} 正在处理中，跳过本次事件`);
        return;
      }
      
      // 设置防抖标记
      this.debounceMap.set(recordId, Date.now());
      
      // 1秒后清除防抖标记
      setTimeout(() => {
        this.debounceMap.delete(recordId);
        logger.info(`📋 记录ID: ${recordId} 防抖标记已清除`);
      }, 1000);
      
      const fields = record.fields;
      logger.info(`📋 记录字段: ${JSON.stringify(fields, null, 2)}`);
      
      // 辅助函数：解析field_value中的JSON字符串，获取实际文本值
      function parseFieldValue(fieldValue) {
        if (!fieldValue || typeof fieldValue !== 'string') {
          return '';
        }
        try {
          const parsed = JSON.parse(fieldValue);
          if (Array.isArray(parsed)) {
            // 处理数组格式，如 [{"type":"text","text":"补课"}] 或 [{"text":"香山校区","type":"text"}]
            return parsed.map(item => {
              if (typeof item === 'object' && item) {
                return item.text || item.field_value || '';
              }
              return String(item);
            }).join(' ').trim();
          } else if (typeof parsed === 'object') {
            // 处理对象格式
            return parsed.text || JSON.stringify(parsed);
          }
          return String(parsed);
        } catch (error) {
          // 不是JSON格式，直接返回原始值
          return fieldValue;
        }
      }
      
      // 提取字段值
      const fieldValues = {};
      for (const [fieldId, fieldValue] of Object.entries(fields)) {
        fieldValues[fieldId] = parseFieldValue(fieldValue);
      }
      
      // 从解析后的字段值中提取学员信息
      // 注意：由于字段名是field_id，需要根据实际值判断字段含义
      let studentName = '';
      let studentId = '';
      let campusName = '';
      let className = '';
      let courseName = '';
      let teacher = '';
      let assistantTeacher = '';
      let signStatus = '';
      let recordMethod = '';
      
      // 遍历所有字段值，根据内容判断字段含义
      let potentialStudentNames = [];
      
      for (const [fieldId, value] of Object.entries(fieldValues)) {
        // 1. 先处理明确的字段类型
        if (value.includes('课程') || value.includes('班') || value.includes('课') || value.includes('美术') || value.includes('音乐') || value.includes('舞蹈') || value.includes('硬笔')) {
          if (!className && (value.includes('美术') || value.includes('音乐') || value.includes('舞蹈') || value.includes('硬笔'))) {
            className = value;
          } else if (!courseName) {
            courseName = value;
          }
        } else if (value.includes('校区') || value.includes('学校')) {
          campusName = value;
        } else if (value.includes('老师') || value.includes('助教')) {
          if (value.includes('助教')) {
            assistantTeacher = value;
          } else if (!teacher) {
            teacher = value;
          }
        } else if (value.includes('补课') || value.includes('签到') || value.includes('记录')) {
          recordMethod = value;
        } else if (value && typeof value === 'string') {
          // 2. 处理学员姓名字段
          // 排除ID字段（包含数字和字母组合）
          const isProbablyId = /^[a-zA-Z0-9]{10,}$/.test(value);
          // 检查是否是中文名
          const isProbablyChineseName = /^[一-龥]{2,4}$/.test(value);
          
          // 3. 排除老师姓名（已经被识别为老师的姓名不再作为学员姓名）
          const isTeacherName = value === teacher || value === assistantTeacher;
          
          if (!isTeacherName && isProbablyChineseName) {
            // 如果是中文名且不是老师姓名，添加到潜在学员姓名列表
            potentialStudentNames.push(value);
          }
        }
      }
      
      // 4. 确定最终学员姓名
      // 优先选择非记录创建者的姓名，通过检查是否在用户字段中出现来判断
      let userFieldNames = [];
      
      // 提取所有用户字段中的姓名
      for (const [fieldId, value] of Object.entries(fieldValues)) {
        if (value && typeof value === 'string' && value.includes('userId')) {
          try {
            const parsed = JSON.parse(value);
            if (parsed.users && Array.isArray(parsed.users)) {
              parsed.users.forEach(user => {
                if (user.name) {
                  userFieldNames.push(user.name);
                }
              });
            }
          } catch (error) {
            // 不是有效的JSON，忽略
          }
        }
      }
      
      // 选择第一个不在用户字段中的潜在学员姓名
      studentName = potentialStudentNames.find(name => !userFieldNames.includes(name)) || potentialStudentNames[0] || '';
      
      // 如果没有找到合适的学员姓名，尝试使用所有潜在姓名中的第一个
      if (!studentName && potentialStudentNames.length > 0) {
        studentName = potentialStudentNames[0];
      }
      
      logger.info(`📋 记录方式: ${recordMethod}`);
      
      // 判断是否是手动添加的记录（非"教务机器人"）
      const isManualRecord = recordMethod !== '教务机器人';
      logger.info(`📋 是否手动添加: ${isManualRecord}`);
      
      if (!isManualRecord) {
        logger.info(`📋 记录是由机器人添加的，跳过处理`);
        return;
      }
      
      logger.info(`📋 学员信息: ${studentName} (${studentId})`);
      logger.info(`📋 签到状态: ${signStatus}`);
      logger.info(`📋 解析后的字段值: ${JSON.stringify(fieldValues, null, 2)}`);
      
      // 检查学员姓名是否为空，如果为空，跳过处理
      if (!studentName || studentName.trim() === '') {
        logger.info(`📋 学员姓名为空，跳过处理`);
        return;
      }
      
      // 检查记录中是否已经有了关联学员ID
      // 支持两种格式：字符串格式 ("recvxxx") 和数组格式 (["recvxxx"])
      let hasAssociatedStudentId = false;
      let associatedStudentIds = [];
      
      // 只检查关联学员字段，根据日志分析，关联学员字段是 fldiK4XtLL
      // 从之前的日志中可以看到，当补录学员ID后，这个字段的值是学员ID
      const associatedStudentField = 'fldiK4XtLL';
      const associatedStudentValue = fieldValues[associatedStudentField];
      
      // 打印关联学员字段信息，方便调试
      logger.info(`📋 关联学员字段调试: ${associatedStudentField} = ${associatedStudentValue}`);
      
      // 检查关联学员字段的值
      if (associatedStudentValue && typeof associatedStudentValue === 'string') {
        // 情况1: 直接是学员ID字符串，如 "recvxxx"
        if (associatedStudentValue.startsWith('recv')) {
          hasAssociatedStudentId = true;
          associatedStudentIds.push(associatedStudentValue);
          logger.info(`📋 发现字符串格式的学员ID: ${associatedStudentValue}`);
        }
        // 情况2: 是学员ID数组的JSON字符串，如 '["recvxxx"]'
        else if (associatedStudentValue.startsWith('[')) {
          try {
            const parsedValue = JSON.parse(associatedStudentValue);
            if (Array.isArray(parsedValue) && parsedValue.length > 0) {
              // 过滤出有效的学员ID
              const validIds = parsedValue.filter(id => typeof id === 'string' && id.startsWith('recv'));
              if (validIds.length > 0) {
                hasAssociatedStudentId = true;
                associatedStudentIds = validIds;
                logger.info(`📋 发现数组格式的学员ID: ${validIds.join(', ')}`);
              }
            }
          } catch (error) {
            // 不是有效的JSON，忽略
            logger.info(`📋 关联学员字段值不是有效的JSON数组: ${associatedStudentValue}`);
          }
        }
      }
      
      // 打印关联学员ID列表，方便调试
      logger.info(`📋 关联学员ID列表: ${associatedStudentIds.join(', ')}`);
      
      // 如果已经有了关联学员ID，就不再处理，避免重复操作
      if (hasAssociatedStudentId) {
        logger.info(`📋 记录中已经有了关联学员ID，跳过处理`);
        return;
      }
      
      // 获取client实例
      const { getClient } = require('../../lark-client');
      const clientInstance = getClient();
      
      // 从缓存中查找学员ID
      const { getStudentIdByName: getStudentIdFromCacheMap } = require('../../cache');
      const cachedStudentId = getStudentIdFromCacheMap(studentName);
      
      if (!cachedStudentId) {
        // 缓存中找不到学员ID，删除该签到记录
        logger.error(`❌ 缓存中找不到学员: ${studentName}，准备删除该签到记录`);
        
        // 获取签到记录表配置
        const signRecordConfig = getTableConfigByName('签到记录');
        if (signRecordConfig) {
          try {
            // 删除签到记录
            await deleteBaseRecord(clientInstance, signRecordConfig, recordId);
            logger.info(`✅ 成功删除无效的签到记录: ${recordId}`);
            
            // 发送删除通知
            await this.sendNotificationCard(clientInstance, null, [], recordId, studentName, campusName, className, courseName, teacher, assistantTeacher, true);
          } catch (deleteError) {
            logger.error(`❌ 删除无效签到记录失败: ${deleteError.message}`);
          }
        }
        return;
      }
      
      // 找到学员ID，继续处理
      logger.info(`✅ 从缓存中找到学员: ${studentName} (ID: ${cachedStudentId})`);
      
      // 补录学员ID到签到记录中
      try {
        const signRecordConfig = getTableConfigByName('签到记录');
        if (signRecordConfig) {
          // 补录学员ID到签到记录的'关联学员'字段
          const updateResult = await updateBaseRecord(clientInstance, signRecordConfig, recordId, {
            '关联学员': [cachedStudentId]
          });
          logger.info(`✅ 学员ID补录成功: ${studentName} -> ${cachedStudentId}`);
        }
      } catch (error) {
        logger.error(`❌ 补录入学员ID失败: ${error.message}`);
      }
      
      // 如果是补课学员，将其添加到课程快照中
      if (recordMethod.includes('补课')) {
        const { signCache } = require('../../cache');
        const { messageCardMap, recordMessageMap } = require('../../card-builder');
        
        logger.info(`📋 处理补课学员，将其添加到课程快照中`);
        
        // 从recordId中提取课程记录ID（补课学员的recordId是课程记录ID）
        const courseRecordId = recordId;
        
        // 从缓存中获取课程快照
        const courseSnapshot = signCache.get(`${courseRecordId}_snapshot`);
        if (courseSnapshot) {
          // 创建补课学员对象
          const makeupStudent = {
            id: cachedStudentId,
            name: studentName,
            isMakeup: true, // 标记为补课学员
            signedIn: true, // 补课学员自动视为已签到
            askedLeave: false,
            buttonUpdated: false
          };
          
          // 检查学员是否已经在课程快照中
          const isStudentExist = courseSnapshot.students.some(student => student.id === makeupStudent.id || student.name === makeupStudent.name);
          if (!isStudentExist) {
            // 添加补课学员到课程快照
            courseSnapshot.students.push(makeupStudent);
            
            // 将更新后的课程快照保存回缓存
            signCache.set(`${courseRecordId}_snapshot`, courseSnapshot);
            logger.info(`✅ 成功将补课学员 ${makeupStudent.name} (${makeupStudent.id}) 添加到课程快照，当前课程快照包含 ${courseSnapshot.students.length} 名学员`);
            
            // 同时更新messageCardMap中的卡片信息
            // 查找对应的messageId
            const messageIdFromRecord = recordMessageMap.get(courseRecordId);
            if (messageIdFromRecord) {
              const cardInfoFromRecord = messageCardMap.get(messageIdFromRecord);
              if (cardInfoFromRecord) {
                cardInfoFromRecord.students.push(makeupStudent);
                messageCardMap.set(messageIdFromRecord, cardInfoFromRecord);
                logger.info(`✅ 同时更新了卡片信息中的学员列表`);
              }
            }
          } else {
            logger.info(`📋 学员 ${makeupStudent.name} 已经在课程快照中，跳过添加`);
          }
        } else {
          logger.error(`❌ 无法获取课程快照，补课学员添加失败`);
        }
      }
      
      // 匹配关联学员
      const associatedStudents = await this.matchAssociatedStudents(clientInstance, cachedStudentId, studentName);
      
      // 获取排课管理表配置
      const scheduleConfig = getTableConfigByName('排课管理');
      if (!scheduleConfig) {
        logger.error(`❌ 未找到排课管理表格配置，无法发送消息卡片`);
        return;
      }
      
      // 构建并发送消息卡片
      await this.sendNotificationCard(clientInstance, scheduleConfig, associatedStudents, recordId, studentName, campusName, className, courseName, teacher, assistantTeacher, false);
      
      logger.info(`✅ 签到记录变更事件处理完成`);
      
    } catch (error) {
      logger.error(`❌ 处理签到记录变更事件失败: ${error.message}`);
      logger.error(error.stack);
    }
  },
  
  /**
   * 处理排课记录变更事件
   * @param {string} eventType - 事件类型
   * @param {object} eventData - 事件数据
   * @param {object} event - 提取后的事件对象
   * @param {object} resource - 提取后的资源对象
   * @param {object} tableConfig - 匹配到的表格配置
   */
  async handleScheduleRecordChange(eventType, eventData, event, resource, tableConfig) {
    try {
      logger.info(`📋 开始处理排课记录变更事件`);
      
      // 从eventData中获取解析后的事件数据
      let record = null;
      let recordId = null;
      
      // 检查eventData是否包含解析后的事件数据
      if (eventData.parsedEvent) {
        logger.info(`📋 从eventData获取解析后的事件数据: recordId=${eventData.parsedEvent.recordId}, action=${eventData.parsedEvent.action}`);
        recordId = eventData.parsedEvent.recordId;
      } else {
        // 兼容旧格式：尝试多种方式提取记录数据
        logger.info(`📋 开始提取记录数据...`);
        
        // 尝试多种方式获取记录ID
        if (event.record?.record_id) {
          recordId = event.record.record_id;
          logger.info(`📋 从event.record获取到记录ID: ${recordId}`);
        } else if (event.data?.event?.record?.record_id) {
          recordId = event.data.event.record.record_id;
          logger.info(`📋 从event.data.event.record获取到记录ID: ${recordId}`);
        } else if (eventData.event?.record?.record_id) {
          recordId = eventData.event.record.record_id;
          logger.info(`📋 从eventData.event.record获取到记录ID: ${recordId}`);
        } else if (eventData.data?.event?.record?.record_id) {
          recordId = eventData.data.event.record.record_id;
          logger.info(`📋 从eventData.data.event.record获取到记录ID: ${recordId}`);
        } else if (eventData.record?.record_id) {
          recordId = eventData.record.record_id;
          logger.info(`📋 直接从eventData.record获取到记录ID: ${recordId}`);
        } else if (event.record?.id) {
          recordId = event.record.id;
          logger.info(`📋 从event.record获取到记录ID: ${recordId}`);
        } else if (eventData.record?.id) {
          recordId = eventData.record.id;
          logger.info(`📋 直接从eventData.record获取到记录ID: ${recordId}`);
        }
      }
      
      if (!recordId) {
        logger.error(`❌ 无法获取记录ID，跳过处理`);
        logger.error(`📋 完整eventData: ${JSON.stringify(eventData, null, 2)}`);
        return;
      }
      
      logger.info(`📋 记录ID: ${recordId}`);
      
      // 检查是否获取到表格配置
      if (!tableConfig) {
        logger.error(`❌ 未获取到表格配置，无法更新定时器`);
        return;
      }
      
      // 获取飞书客户端实例
      const { getClient } = require('../../lark-client');
      const clientInstance = getClient();
      
      // 更新记录定时器
      logger.info(`🔄 正在更新记录定时器: ${recordId}`);
      await updateRecordTimer(clientInstance, recordId, tableConfig);
      logger.info(`✅ 记录定时器更新成功: ${recordId}`);
      
      // 获取更新后的课程信息
      const { getStudentById } = require('../../base-operations');
      const { courseCache } = require('../../cache');
      const { updateCourseReminder } = require('../../services/calendar-service');
      
      // 从缓存获取更新后的课程信息
      let course = courseCache.get(recordId);
      if (!course) {
        // 缓存未命中时，重新拉取单条课程数据
        logger.info(`📋 缓存未命中课程数据，重新拉取: ${recordId}`);
        // 这里可以根据实际情况添加拉取单条课程数据的逻辑
        // 示例：course = await getCourseById(recordId);
      }
      
      // 如果获取到课程信息，更新日程
      if (course) {
        logger.info(`🔄 正在更新课程日程: ${course.name}`);
        await updateCourseReminder(course);
        logger.info(`✅ 课程 ${recordId} 日程更新成功`);
      }
      
      logger.info(`✅ 排课记录变更事件处理完成`);
      
    } catch (error) {
      logger.error(`❌ 处理排课记录变更事件失败: ${error.message}`);
      logger.error(error.stack);
    }
  },
  
  /**
   * 匹配关联学员
   * @param {object} client - Lark客户端实例
   * @param {string} studentId - 学员ID
   * @param {string} studentName - 学员姓名
   * @returns {Promise<Array>} 关联学员列表
   */
  async matchAssociatedStudents(client, studentId, studentName) {
    try {
      logger.info(`🔍 正在匹配学员 ${studentName} (${studentId}) 的关联学员`);
      
      // 这里可以根据实际业务逻辑实现关联学员匹配
      // 例如：从学员信息表中查询关联学员
      // 目前实现为直接返回当前学员作为关联学员
      const associatedStudents = [
        {
          id: studentId,
          name: studentName
        }
      ];
      
      logger.info(`✅ 成功匹配到 ${associatedStudents.length} 个关联学员`);
      return associatedStudents;
    } catch (error) {
      logger.error(`❌ 匹配关联学员失败: ${error.message}`);
      return [
        {
          id: studentId,
          name: studentName
        }
      ];
    }
  },
  
  /**
   * 发送通知卡片
   * @param {object} client - Lark客户端实例
   * @param {object} scheduleConfig - 排课管理表配置
   * @param {Array} associatedStudents - 关联学员列表
   * @param {string} recordId - 记录ID
   * @param {string} studentName - 学员姓名
   * @param {string} campusName - 校区名称
   * @param {string} className - 课程大类名称
   * @param {string} courseName - 课程名称
   * @param {string} teacher - 老师姓名
   * @param {string} assistantTeacher - 助教老师姓名
   * @param {boolean} isFailed - 是否是失败通知
   */
  async sendNotificationCard(client, scheduleConfig, associatedStudents, recordId, studentName, campusName, className, courseName, teacher, assistantTeacher, isFailed = false) {
    try {
      logger.info(`📤 正在发送签到记录通知卡片`);
      
      // 直接发送交互式卡片，不使用createCardEntity函数
      // 获取client实例
      const { getClient } = require('../../lark-client');
      const clientInstance = getClient();
      
      // 构建卡片内容
      let interactiveCard = {};
      
      if (isFailed) {
        // 失败通知卡片
        interactiveCard = {
          "config": {
            "wide_screen_mode": true,
            "enable_forward": true
          },
          "header": {
            "template": "red",
            "title": {
              "tag": "plain_text",
              "content": `🚨 签到记录添加失败`
            }
          },
          "elements": [
            {
              "tag": "div",
              "text": {
                "tag": "lark_md",
                "content": `### 签到记录添加失败通知`
              }
            },
            {
              "tag": "div",
              "fields": [
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `**失败原因**`
                  }
                },
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `未在学员信息表中找到该学员`
                  }
                },
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `**记录ID**`
                  }
                },
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `${recordId}`
                  }
                },
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `**尝试添加的学员**`
                  }
                },
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `${studentName}`
                  }
                },
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `**操作**`
                  }
                },
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `记录已被删除`
                  }
                }
              ]
            },
            {
              "tag": "div",
              "text": {
                "tag": "lark_md",
                "content": `### 详细信息`
              }
            },
            {
              "tag": "div",
              "fields": [
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `**校区**`
                  }
                },
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `${campusName}`
                  }
                },
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `**课程**`
                  }
                },
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `${className} ${courseName}`
                  }
                },
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `**老师**`
                  }
                },
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `${teacher} ${assistantTeacher ? `（助教：${assistantTeacher}）` : ''}`
                  }
                }
              ]
            },
            {
              "tag": "note",
              "elements": [
                {
                  "tag": "plain_text",
                  "content": `📅 ${new Date().toLocaleString()}`
                }
              ]
            }
          ]
        };
      } else {
        // 成功通知卡片
        interactiveCard = {
          "config": {
            "wide_screen_mode": true,
            "enable_forward": true
          },
          "header": {
            "template": "blue",
            "title": {
              "tag": "plain_text",
              "content": `🚨 签到记录手动添加通知`
            }
          },
          "elements": [
            {
              "tag": "div",
              "text": {
                "tag": "lark_md",
                "content": `### 签到记录已手动添加`
              }
            },
            {
              "tag": "div",
              "fields": [
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `**学员姓名**`
                  }
                },
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `${studentName}`
                  }
                },
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `**校区**`
                  }
                },
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `${campusName}`
                  }
                },
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `**课程**`
                  }
                },
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `${className} ${courseName}`
                  }
                },
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `**老师**`
                  }
                },
                {
                  "is_short": true,
                  "text": {
                    "tag": "lark_md",
                    "content": `${teacher} ${assistantTeacher ? `（助教：${assistantTeacher}）` : ''}`
                  }
                }
              ]
            },
            {
              "tag": "div",
              "elements": associatedStudents.map(student => ({
                "tag": "div",
                "text": {
                  "tag": "lark_md",
                  "content": `- ${student.name} (ID: ${student.id})`
                }
              }))
            },
            {
              "tag": "note",
              "elements": [
                {
                  "tag": "plain_text",
                  "content": `📅 ${new Date().toLocaleString()}`
                }
              ]
            }
          ]
        };
      }
      
      logger.info(`📤 正在发送交互式卡片消息...`);
      
      // 获取飞书配置
      const config = require('../../../config');
      
      // 直接使用飞书SDK发送交互式卡片
      const response = await clientInstance.im.message.create({
        params: {
          receive_id_type: 'chat_id',
        },
        data: {
          receive_id: config.feishu.chatId,
          msg_type: 'interactive',
          content: JSON.stringify(interactiveCard),
        },
      });
      
      const messageId = response.data.message_id;
      logger.info(`✅ 签到记录通知卡片发送成功，message_id: ${messageId}`);
      
    } catch (error) {
      logger.error(`❌ 发送通知卡片失败: ${error.message}`);
      logger.error(error.stack);
    }
  }
};
