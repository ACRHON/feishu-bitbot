const config = require('../config');
const { logger } = require('./utils');
const { getTableConfigByName, getBaseRecord, getAllBaseRecords, updateBaseRecord } = require('./base-operations');
// 打破循环依赖，不直接导入sendTestMessage
const { signCache } = require('./cache');
const { buildCardJson, sendCardMessage, buildSummaryCard } = require('./card-builder');

// 时间轮算法实现 - 按照之前的方案重新实现
class TimeWheel {
  constructor() {
    this.slots = new Map(); // 按时间戳分组的定时器，key: 时间戳, value: 回调数组
    this.timerId = null; // 主定时器ID
    this.interval = 1000; // 1秒轮询间隔
  }
  
  // 添加定时器
  addTimer(time, callback) {
    if (!this.slots.has(time)) {
      this.slots.set(time, []);
    }
    this.slots.get(time).push(callback);
    
    // 启动主定时器
    this.start();
  }
  
  // 移除指定时间的所有定时器
  removeTimers(time) {
    this.slots.delete(time);
  }
  
  // 启动主定时器
  start() {
    if (this.timerId) return;
    
    this.timerId = setInterval(() => {
      this.tick();
    }, this.interval);
    // console.log('⏰ 时间轮主定时器已启动');
  }
  
  // 停止主定时器
  stop() {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
      console.log('⏰ 时间轮主定时器已停止');
    }
  }
  
  // 处理到期的定时器
  tick() {
    const now = Date.now();
    
    // 遍历所有时间戳，执行到期的定时器
    for (const [time, callbacks] of this.slots.entries()) {
      if (time <= now) {
        console.log(`🔔 时间轮触发: ${new Date(time).toLocaleString()}, 执行 ${callbacks.length} 个回调`);
        
        // 执行所有到期的回调
        callbacks.forEach(async (callback) => {
          try {
            await callback();
          } catch (error) {
            console.error('❌ 定时器回调执行失败:', error.message);
            console.error(error.stack);
          }
        });
        
        // 移除已执行的定时器
        this.slots.delete(time);
      }
    }
    
    // 如果没有定时器了，停止主定时器
    if (this.slots.size === 0) {
      this.stop();
    }
  }
  
  // 获取定时器数量
  getCount() {
    let count = 0;
    for (const callbacks of this.slots.values()) {
      count += callbacks.length;
    }
    return count;
  }
}

// 全局时间轮实例 - 拆分为两个独立的时间轮
const classTimeWheel = new TimeWheel(); // 用于上课定时器
const endTimeWheel = new TimeWheel();   // 用于下课定时器

// 全局定时器Map，用于快速删除旧定时器
// key: recordId, value: { triggerTime, type, ... }
const timers = new Map();

// 打印当前定时器状态的辅助函数（简化版）
const printTimerStatus = () => {
  const totalCount = exports.getTimerCount();
  
  console.log(`
⏰ 当前定时器总数: ${totalCount}`);
  console.log(`------------------------------------------`);
};

/**
 * 添加上课定时器
 * @param {object} client - Lark客户端实例
 * @param {object} tableConfig - 表格配置
 * @param {string} classTime - 上课时间
 * @param {string} chatId - 聊天ID
 * @param {string} recordId - 记录ID
 */
exports.addTimer = (client, tableConfig, classTime, chatId, recordId) => {
  // 先清除旧的相同类型定时器
  exports.clearRecordTimer(recordId, 'class');
  
  const time = new Date(classTime).getTime();
  const now = Date.now();
  
  if (time <= now) {
    console.warn(`⚠️  上课时间 ${new Date(time).toLocaleString()} 已过期，跳过添加上课定时器`);
    return;
  }
  
  classTimeWheel.addTimer(time, async () => {
    console.log(`🔔 上课时间到，开始发送提醒...`);
    // 动态导入，打破循环依赖
    const { sendTestMessage } = require('./message-handler');
    await sendTestMessage(client, tableConfig, chatId, classTime, recordId);
    // 执行完自动清除定时器记录
    timers.delete(`${recordId}_class`);
  });
  
  // 保存定时器信息，用于快速删除
  timers.set(`${recordId}_class`, { 
    triggerTime: time, 
    type: 'class',
    recordId: recordId 
  });
};

/**
 * 添加下课定时器
 * @param {object} client - Lark客户端实例
 * @param {string} recordId - 记录ID
 * @param {string} endTime - 下课时间
 * @param {string} chatId - 聊天ID
 */
exports.addEndTimer = (client, recordId, endTime, chatId) => {
  // 先清除旧的相同类型定时器
  exports.clearRecordTimer(recordId, 'end');
  
  const time = new Date(endTime).getTime();
  const now = Date.now();
  
  if (time <= now) {
    console.warn(`⚠️  下课时间 ${new Date(time).toLocaleString()} 已过期，跳过添加下课定时器`);
    return;
  }
  
  endTimeWheel.addTimer(time, async () => {
    console.log(`🔔 下课时间到，开始发送汇总卡片...`);
    
    const snap = signCache.get(`${recordId}_snapshot`);
    if (!snap) {
      console.warn(`⚠️  未找到课程快照，跳过汇总`);
      timers.delete(`${recordId}_end`);
      return;
    }
    
    try {
      // 获取签到记录和请假记录
      const signInConfig = getTableConfigByName('签到记录');
      const leaveConfig = getTableConfigByName('请假记录');
      
      let signed = [];
      let leaved = [];
      
      if (signInConfig && leaveConfig) {
        // 直接调用飞书API获取当前课程的签到和请假记录
        try {
          // 获取签到记录
          const signResponse = await client.request({
            method: 'GET',
            url: `/open-apis/bitable/v1/apps/${signInConfig.baseId}/tables/${signInConfig.tableId}/records`,
            params: {
              filter: `CurrentValue.[record_id]="${recordId}"`,
              page_size: 100
            }
          });
          signed = signResponse.data?.items || [];
          
          // 获取请假记录
          const leaveResponse = await client.request({
            method: 'GET',
            url: `/open-apis/bitable/v1/apps/${leaveConfig.baseId}/tables/${leaveConfig.tableId}/records`,
            params: {
              filter: `CurrentValue.[record_id]="${recordId}"`,
              page_size: 100
            }
          });
          leaved = leaveResponse.data?.items || [];
          
          console.log(`📊 签到记录数: ${signed.length}, 请假记录数: ${leaved.length}`);
        } catch (error) {
          console.error(`❌ 获取签到/请假记录失败:`, error.message);
        }
      }
      
      // 从recordMessageMap中获取对应的messageId
      const { recordMessageMap, messageCardMap } = require('./card-builder');
      const messageId = recordMessageMap.get(recordId);
      
      // 分类学员，获取真正的缺勤学员列表
      const absentStudents = [];
      
      // 尝试从messageCardMap获取卡片信息，根据学员状态分类
      let cardInfo = null;
      if (messageId) {
        cardInfo = messageCardMap.get(messageId);
        console.log(`📋 从messageCardMap获取卡片信息: messageId=${messageId}, cardInfo=${cardInfo ? '找到' : '未找到'}`);
      }
      
      // 计算每个学员的状态，无论是否从messageCardMap获取到卡片信息
      console.log(`📋 开始计算学员状态，快照中共有 ${snap.students.length} 名学员`);
      
      // 计算每个学员的状态
      snap.students.forEach((student) => {
        // 检查学员是否签到
        const isSigned = signed.some(item => {
          const fields = item.fields;
          return fields && (
            (fields['学员名称'] && fields['学员名称'] === student.name) ||
            (fields['学员姓名'] && fields['学员姓名'] === student.name) ||
            (fields['学员'] && fields['学员'] === student.name) ||
            (fields['学员ID'] && fields['学员ID'] === student.id) ||
            (fields['关联学员'] && Array.isArray(fields['关联学员']) && fields['关联学员'].includes(student.id))
          );
        });
        
        // 检查学员是否请假
        const isLeaved = leaved.some(item => {
          const fields = item.fields;
          return fields && (
            (fields['学员名称'] && fields['学员名称'] === student.name) ||
            (fields['学员姓名'] && fields['学员姓名'] === student.name) ||
            (fields['学员'] && fields['学员'] === student.name) ||
            (fields['学员ID'] && fields['学员ID'] === student.id) ||
            (fields['关联学员'] && Array.isArray(fields['关联学员']) && fields['关联学员'].includes(student.id))
          );
        });
        
        // 同时检查卡片中的状态，优先使用卡片中的状态
        let cardSignedIn = false;
        let cardAskedLeave = false;
        
        if (cardInfo && cardInfo.students) {
          const cardStudent = cardInfo.students.find(s => s.id === student.id || s.name === student.name);
          if (cardStudent) {
            cardSignedIn = cardStudent.signedIn || false;
            cardAskedLeave = cardStudent.askedLeave || false;
          }
        }
        
        // 最终状态：卡片中的状态优先，如果卡片中没有状态，则使用签到记录表中的状态，补课学员算已到
        const finalSignedIn = cardSignedIn || isSigned || student.isMakeup;
        const finalAskedLeave = cardAskedLeave || isLeaved;
        
        console.log(`📋 学员 ${student.name} (${student.id}) 状态 - 卡片签到: ${cardSignedIn}, 实际签到: ${isSigned}, 补课: ${student.isMakeup}, 最终签到: ${finalSignedIn}; 卡片请假: ${cardAskedLeave}, 实际请假: ${isLeaved}, 最终请假: ${finalAskedLeave}`);
        
        // 分类学员
        if (!finalSignedIn && !finalAskedLeave) {
          // 没有签到且没有请假的算缺勤
          absentStudents.push(student);
        } else if (student.isMakeup) {
          console.log(`📋 学员 ${student.name} (${student.id}) 是补课人员，视为已到`);
        }
      });
      
      console.log(`📋 学员状态计算完成，缺勤学员数: ${absentStudents.length}`);
      
      // 处理缺勤人员，将缺勤记录添加到请假记录表中
      const { safeAddRecord } = require('./base-operations');
      
      // 遍历所有缺勤学员，添加到请假记录表
      console.log(`📋 开始处理缺勤人员`);
      console.log(`📋 缺勤学员数: ${absentStudents.length}`);
      
      // 保存缺勤记录ID，用于后续生成补签按钮
      const absentRecordMap = new Map();
      
      for (const student of absentStudents) {
        // 跳过没有ID的学员
        if (!student.id) {
          console.log(`⚠️  学员 ${student.name} 没有ID，跳过缺勤处理`);
          continue;
        }
        
        console.log(`⚠️  学员 ${student.name} (${student.id}) 缺勤，将添加到请假记录表`);
        
        // 构建缺勤记录数据
        const value = {
          student_id: student.id,
          student_name: student.name,
          campus_name: snap.campusName,
          course_name: snap.className,
          class_name: snap.courseName,
          record_id: snap.recordId,
          teacher: snap.teacher
        };
        
        // 操作人信息，使用系统默认值
        const operator = {
          name: '系统自动记录',
          id: 'system'
        };
        
        // 向请假记录表添加缺勤记录
        const addResult = await safeAddRecord(client, value, operator, '缺勤');
        
        // 保存缺勤记录ID
        if (addResult.success) {
          absentRecordMap.set(student.id, {
            recordId: addResult.recordId,
            studentId: student.id,
            studentName: student.name,
            addTime: new Date().toISOString()
          });
          console.log(`📝 保存缺勤记录ID: ${student.name} -> ${addResult.recordId}`);
        }
        
        // 更新leaved数组，确保后续构建汇总卡片时能包含缺勤记录
        leaved.push({
          fields: {
            '关联学员': [student.id],
            '签到情况': '缺勤',
            '姓名': student.name,
            'record_id': addResult.recordId || ''
          }
        });
      }
      
      // 将缺勤记录映射保存到缓存，供构建汇总卡片时使用
      signCache.set(`absent_record_map:${recordId}`, absentRecordMap);
      console.log(`📊 缺勤记录映射已保存到缓存，共 ${absentRecordMap.size} 条`);
      
      // 构建汇总卡片
      const card = buildSummaryCard(snap.record, snap.recordId, snap.className, snap.courseName, snap.campusName, snap.teacher, snap.assistantTeacher, snap.students, snap.timeRange, signed, leaved, messageId);
      
      // 输出详细的汇总卡片JSON数据
     // console.log(`📋 详细的汇总卡片JSON数据:`);
      //console.log(JSON.stringify(card, null, 2));
      
      // 发送汇总卡片
      await sendCardMessage(client, card, [], snap.recordId);
      
      // 发送完汇总卡片后，修改多维表格记录，将上下课时间更新为一周后
      console.log(`
🔄 开始修改上下课时间为一周后...`);
      
      // 获取排课管理表格配置
      const scheduleConfig = getTableConfigByName('排课管理');
      if (!scheduleConfig) {
        console.error(`❌ 未找到排课管理表格配置，无法修改上下课时间`);
        return;
      }
      
      // 获取原始记录
      const originalRecord = await getBaseRecord(client, scheduleConfig, recordId);
      if (!originalRecord || !originalRecord.fields) {
        console.error(`❌ 无法获取原始记录 ${recordId}，无法修改上下课时间`);
        return;
      }
      
      const fields = originalRecord.fields;
      
      // 准备更新数据
      const updateData = {};
      
      // 更新上课时间为一周后
      if (scheduleConfig.timeFieldName && fields[scheduleConfig.timeFieldName]) {
        const originalStartTime = new Date(fields[scheduleConfig.timeFieldName]);
        if (!isNaN(originalStartTime.getTime())) {
          const nextWeekStartTime = new Date(originalStartTime.getTime() + 7 * 24 * 60 * 60 * 1000);
          // 将日期转换为Unix时间戳（毫秒）
          const nextWeekStartTimeTimestamp = nextWeekStartTime.getTime();
          updateData[scheduleConfig.timeFieldName] = nextWeekStartTimeTimestamp;
          console.log(`📅 原始上课时间: ${originalStartTime.toLocaleString()}`);
          console.log(`📅 新上课时间: ${nextWeekStartTime.toLocaleString()} (时间戳: ${nextWeekStartTimeTimestamp})`);
        }
      }
      
      // 更新下课时间为一周后
      if (scheduleConfig.endTimeFieldName && fields[scheduleConfig.endTimeFieldName]) {
        const originalEndTimeField = fields[scheduleConfig.endTimeFieldName];
        let originalEndTime;
        
        // 处理不同格式的时间字段
        if (typeof originalEndTimeField === 'object' && originalEndTimeField.value) {
          originalEndTime = new Date(originalEndTimeField.value);
        } else if (typeof originalEndTimeField === 'string') {
          originalEndTime = new Date(originalEndTimeField);
        } else if (typeof originalEndTimeField === 'number') {
          originalEndTime = new Date(originalEndTimeField);
        }
        
        if (originalEndTime && !isNaN(originalEndTime.getTime())) {
          const nextWeekEndTime = new Date(originalEndTime.getTime() + 7 * 24 * 60 * 60 * 1000);
          // 将日期转换为Unix时间戳（毫秒）
          const nextWeekEndTimeTimestamp = nextWeekEndTime.getTime();
          updateData[scheduleConfig.endTimeFieldName] = nextWeekEndTimeTimestamp;
          console.log(`📅 原始下课时间: ${originalEndTime.toLocaleString()}`);
          console.log(`📅 新下课时间: ${nextWeekEndTime.toLocaleString()} (时间戳: ${nextWeekEndTimeTimestamp})`);
        }
      }
      
      // 如果有需要更新的字段，执行更新操作
      if (Object.keys(updateData).length > 0) {
        console.log(`
🔄 准备将记录 ${recordId} 的上下课时间更新为一个星期后`);
        
        // 修改多维表格记录
        const updateResult = await updateBaseRecord(client, scheduleConfig, recordId, updateData);
        
        if (updateResult) {
          console.log(`✅ 记录 ${recordId} 时间更新成功`);
        } else {
          console.error(`❌ 记录 ${recordId} 时间更新失败`);
        }
      } else {
        console.log(`⚠️  没有需要更新的时间字段，跳过时间更新`);
      }
      
      // 下课即删缓存
      signCache.delete(`${recordId}_snapshot`);
      console.log(`✅ 汇总卡片发送成功`);
    } catch (error) {
      console.error(`❌ 发送汇总卡片失败:`, error);
    } finally {
      // 执行完自动清除定时器记录
      timers.delete(`${recordId}_end`);
    }
  });
  
  // 保存定时器信息，用于快速删除
  timers.set(`${recordId}_end`, { 
    triggerTime: time, 
    type: 'end',
    recordId: recordId 
  });
};

/**
 * 清除记录的定时器
 * @param {string} recordId - 记录ID
 * @param {string} [type] - 定时器类型，可选：'class' | 'end'，不填则清除所有类型
 */
exports.clearRecordTimer = (recordId, type) => {
  if (!type) {
    // 清除该记录的所有类型定时器
    const timerKeys = [
      `${recordId}_class`,
      `${recordId}_end`
    ];
    
    timerKeys.forEach(key => {
      const timerInfo = timers.get(key);
      if (timerInfo) {
          // 根据类型选择对应的时间轮
          if (timerInfo.type === 'class') {
            classTimeWheel.removeTimers(timerInfo.triggerTime);
          } else if (timerInfo.type === 'end') {
            endTimeWheel.removeTimers(timerInfo.triggerTime);
          }
          timers.delete(key);
          console.log(`🗑️  清除定时器: 记录ID=${recordId}, 类型=${timerInfo.type}`);
        }
    });
  } else {
    // 清除指定类型的定时器
    const key = `${recordId}_${type}`;
    const timerInfo = timers.get(key);
    if (timerInfo) {
      // 根据类型选择对应的时间轮
      if (type === 'class') {
        classTimeWheel.removeTimers(timerInfo.triggerTime);
      } else if (type === 'end') {
        endTimeWheel.removeTimers(timerInfo.triggerTime);
      }
      timers.delete(key);
      console.log(`🗑️  清除定时器: 记录ID=${recordId}, 类型=${type}`);
    }
  }
};

/**
 * 检查多维表格记录，添加定时器
 * @param {object} client - Lark客户端实例
 */
exports.checkBaseRecords = async function (client) {
  try {
    console.log(`
🔍 开始检查多维表格记录...`);
    
    if (!client || !client.request) {
      console.error('❌ 客户端实例无效');
      return false;
    }
    
    // 处理所有表格
    for (const baseConfig of config.bases) {
      console.log(`📋 检查表格: ${baseConfig.name}`);
      
      // 获取所有记录
      const records = await getAllBaseRecords(client, baseConfig);
      
      console.log(`📋 获取到 ${records.length} 条记录`);
      
      // 处理排课管理表格，添加定时器
      if (baseConfig.timeFieldName) {
        // 处理每个记录
        const courseList = [];
        for (const record of records) {
          if (!record.fields) {
            console.log(`⚠️  记录 ${record.record_id || '未知'} 没有fields，跳过`);
            continue;
          }
          
          const fields = record.fields;
          const recordId = record.record_id;
          
          // 1. 处理上课时间
          const timeFieldName = baseConfig.timeFieldName;
          if (fields[timeFieldName]) {
            const classTime = fields[timeFieldName];
            // 添加上课定时器
            exports.addTimer(client, baseConfig, classTime, config.feishu.chatId, recordId);
          }
          
          // 2. 处理下课时间
          if (baseConfig.endTimeFieldName && fields[baseConfig.endTimeFieldName]) {
            const endTime = fields[baseConfig.endTimeFieldName];
            // 添加下课定时器
            exports.addEndTimer(client, recordId, endTime, config.feishu.chatId);
          }
          
          // 3. 收集课程数据，用于创建日程
          // 处理课程名称，支持不同格式
          let courseName = '未知课程';
          const nameField = fields.course_name || fields['课程名称'] || fields['名称'];
          if (nameField) {
            if (typeof nameField === 'string') {
              courseName = nameField;
            } else if (typeof nameField === 'object' && nameField !== null) {
              // 处理对象格式，如 { text: '课程名称' } 或 [{ text: '课程名称' }]
              if (Array.isArray(nameField) && nameField.length > 0) {
                const firstItem = nameField[0];
                courseName = typeof firstItem === 'string' ? firstItem : firstItem.text || firstItem.value || String(firstItem);
              } else {
                courseName = nameField.text || nameField.value || String(nameField);
              }
            }
          }
          
          // 处理课程类型
          let courseType = '未知类型';
          const typeField = fields.course_type || fields['课程类型'];
          if (typeField) {
            if (typeof typeField === 'string') {
              courseType = typeField;
            } else if (typeof typeField === 'object' && typeField !== null) {
              if (Array.isArray(typeField) && typeField.length > 0) {
                const firstItem = typeField[0];
                courseType = typeof firstItem === 'string' ? firstItem : firstItem.text || firstItem.value || String(firstItem);
              } else {
                courseType = typeField.text || typeField.value || String(typeField);
              }
            }
          }
          
          // 处理开始时间
          const startTime = fields[timeFieldName];
          if (!startTime) {
            console.warn(`⚠️  记录 ${recordId} 没有有效的开始时间，跳过创建日程`);
            continue;
          }
          
          // 处理结束时间
          let endTime = fields[baseConfig.endTimeFieldName];
          if (!endTime) {
            // 如果没有结束时间，默认设置为开始时间后1小时
            const startDate = new Date(startTime);
            if (!isNaN(startDate.getTime())) {
              endTime = new Date(startDate.getTime() + 60 * 60 * 1000);
            } else {
              console.warn(`⚠️  记录 ${recordId} 开始时间无效，跳过创建日程`);
              continue;
            }
          }
          
          // 处理老师信息
          let teacher = '';
          if (baseConfig.teacherFieldName && fields[baseConfig.teacherFieldName]) {
            const teacherField = fields[baseConfig.teacherFieldName];
            if (typeof teacherField === 'string') {
              teacher = teacherField;
            } else if (typeof teacherField === 'object' && teacherField !== null) {
              if (Array.isArray(teacherField) && teacherField.length > 0) {
                const firstItem = teacherField[0];
                teacher = typeof firstItem === 'string' ? firstItem : firstItem.text || firstItem.value || String(firstItem);
              } else {
                teacher = teacherField.text || teacherField.value || String(teacherField);
              }
            }
          }
          
          // 处理校区名称，支持双向关联字段
          let campusName = '未知校区';
          const campusField = fields['校区名称'] || fields.campus_name || fields.campus;
          if (campusField) {
            if (typeof campusField === 'string') {
              campusName = campusField;
            } else if (typeof campusField === 'object' && campusField !== null) {
              // 处理双向关联字段，可能是数组或对象格式
              if (Array.isArray(campusField) && campusField.length > 0) {
                const firstItem = campusField[0];
                campusName = typeof firstItem === 'string' ? firstItem : firstItem.text || firstItem.value || firstItem.name || String(firstItem);
              } else {
                campusName = campusField.text || campusField.value || campusField.name || String(campusField);
              }
            }
          }
          
          // 处理学员信息
          let students = [];
          // 尝试从多个可能的学员字段中获取学员信息
          const studentsFields = ['上课学员', '学员', '学员姓名', '学员名称'];
          let studentsField = null;
          for (const field of studentsFields) {
            if (fields[field]) {
              studentsField = fields[field];
              break;
            }
          }
          
          if (studentsField) {
            // 从card-builder模块导入processStudents函数
            const { processStudents } = require('./card-builder');
            students = processStudents(studentsField);
          }
          
          courseList.push({
            id: recordId,
            name: courseName,
            courseType: courseType,
            teacher: teacher,
            campusName: campusName, // 添加校区名称字段
            calendarId: config.feishu.calendarId || 'primary', // 使用配置中的日历ID或默认主日历
            startTime: startTime,
            endTime: endTime,
            description: fields.description || fields['课程描述'] || '',
            participants: [], // 可以根据实际情况从关联字段中获取参与人
            attendees: students // 添加学员列表
          });
        }
        
        // 4. 加载课程数据到缓存并创建日程
        if (courseList.length > 0) {
          console.log(`📅 开始加载 ${courseList.length} 门课程数据到缓存并创建日程`);
          const { loadCourses } = require('./cache');
          await loadCourses(courseList);
        }
      } 
      // 处理学员信息表格，加载到缓存
      else if (baseConfig.name === '学员信息') {
        console.log(`📦 开始加载学员信息到缓存...`);
        
        // 从缓存模块导入所需函数
        const { setStudentsInfo } = require('./cache');
        
        // 转换记录格式
        const studentsToCache = [];
        for (const record of records) {
          if (record.fields && record.record_id) {
            // 使用配置中定义的姓名字段，默认为'姓名'
            const studentNameField = baseConfig.studentsID || '姓名';
            let studentName = record.fields[studentNameField];
            
            // 处理不同类型的姓名字段值
            if (Array.isArray(studentName) && studentName.length > 0) {
              if (studentName[0].type === 'text' && studentName[0].text) {
                studentName = studentName[0].text;
              } else if (studentName[0].text) {
                studentName = studentName[0].text;
              } else {
                studentName = studentName.toString();
              }
            } else if (typeof studentName === 'object' && studentName !== null) {
              if (studentName.text) {
                studentName = studentName.text;
              } else {
                studentName = studentName.toString();
              }
            }
            
            studentName = String(studentName).trim();
            
            if (studentName) {
              studentsToCache.push({
                id: record.record_id,
                name: studentName,
                fields: record.fields
              });
            }
          }
        }
        
        // 加载到缓存
        if (studentsToCache.length > 0) {
          const cacheResult = setStudentsInfo(studentsToCache);
          console.log(`✅ 学员信息已加载到缓存，共 ${studentsToCache.length} 名学员，缓存结果: ${cacheResult}`);
        }
      }
      // 处理教师信息表格，加载到缓存
      else if (baseConfig.name === '教师信息') {
        console.log(`📦 开始加载教师信息到缓存...`);
        
        // 从缓存模块导入所需函数
        const { setTeachersInfo } = require('./cache');
        
        // 转换记录格式
        const teachersToCache = [];
        for (const record of records) {
          if (record.fields && record.record_id) {
            // 使用配置中定义的教师姓名字段
            const teacherNameField = baseConfig.teacherNameField || '姓名';
            const teacherIdField = baseConfig.teacherIdField || '教师ID';
            const teacherRoleField = baseConfig.teacherRoleField || '身份';
            // 新增：教师飞书用户ID字段 - 从"人员"字段获取
            const teacherUserIdField = baseConfig.teacherUserIdField || '人员';
            
            let teacherName = record.fields[teacherNameField];
            let teacherId = record.fields[teacherIdField];
            // 新增：获取教师飞书用户ID
            let teacherUserId = record.fields[teacherUserIdField];
            let teacherRole = record.fields[teacherRoleField] || '教师';
            
            // 处理不同类型的字段值
            if (typeof teacherName === 'object' && teacherName !== null) {
              if (Array.isArray(teacherName) && teacherName.length > 0) {
                const firstItem = teacherName[0];
                teacherName = typeof firstItem === 'string' ? firstItem : firstItem.text || String(firstItem);
              } else {
                teacherName = teacherName.text || String(teacherName);
              }
            }
            
            if (typeof teacherId === 'object' && teacherId !== null) {
              if (Array.isArray(teacherId) && teacherId.length > 0) {
                const firstItem = teacherId[0];
                teacherId = typeof firstItem === 'string' ? firstItem : firstItem.text || String(firstItem);
              } else {
                teacherId = teacherId.text || String(teacherId);
              }
            }
            
            // 新增：处理教师飞书用户ID字段 - 处理"人员"字段的特殊格式
            if (typeof teacherUserId === 'object' && teacherUserId !== null) {
              if (Array.isArray(teacherUserId) && teacherUserId.length > 0) {
                const firstItem = teacherUserId[0];
                if (typeof firstItem === 'object') {
                  // 处理人员字段的对象格式，如 { "id": "ou_xxx", "name": "张三" }
                  teacherUserId = firstItem.id || firstItem.userId || firstItem.open_id || String(firstItem);
                } else {
                  teacherUserId = typeof firstItem === 'string' ? firstItem : String(firstItem);
                }
              } else if (teacherUserId.id || teacherUserId.userId || teacherUserId.open_id) {
                // 处理单个人员对象格式
                teacherUserId = teacherUserId.id || teacherUserId.userId || teacherUserId.open_id || String(teacherUserId);
              } else {
                teacherUserId = teacherUserId.text || String(teacherUserId);
              }
            }
            
            // 直接从fields中获取身份字段，确保不会丢失
            console.log(`🔍 直接从fields获取身份字段: fields['身份']=${record.fields['身份']}`);
            // 优先使用直接从fields获取的身份字段
            if (record.fields && record.fields['身份']) {
              teacherRole = record.fields['身份'];
              console.log(`✅ 优先使用直接从fields获取的身份: ${teacherRole}`);
            } else if (typeof teacherRole === 'object' && teacherRole !== null) {
              // 原有的对象类型处理逻辑
              if (Array.isArray(teacherRole) && teacherRole.length > 0) {
                const firstItem = teacherRole[0];
                teacherRole = typeof firstItem === 'string' ? firstItem : firstItem.text || String(firstItem);
              } else {
                teacherRole = teacherRole.text || String(teacherRole);
              }
            }
            
            teacherName = String(teacherName).trim();
            
            if (teacherName) {
              teachersToCache.push({
                id: record.record_id,
                name: teacherName,
                userId: teacherUserId || '',  // 现在使用飞书用户ID
                role: teacherRole,
                fields: record.fields
              });
            }
          }
        }
        
        // 加载到缓存
        if (teachersToCache.length > 0) {
          console.log(`📋 准备加载到缓存的教师信息:`, teachersToCache);
          const cacheResult = setTeachersInfo(teachersToCache);
          console.log(`✅ 教师信息已加载到缓存，共 ${teachersToCache.length} 名教师，缓存结果: ${cacheResult}`);
        }
      }
      // 其他表格，只记录日志
      else {
        console.log(`⚠️  表格 ${baseConfig.name} 没有配置timeFieldName，跳过定时器处理`);
      }
    }
    
    console.log(`✅ 多维表格记录检查完成`);
    // 打印当前定时器状态
    printTimerStatus();
    return true;
  } catch (error) {
    console.error('❌ 检查多维表格记录失败:', error.message);
    console.error(error.stack);
    return false;
  }
};

/**
 * 更新记录定时器
 * @param {object} client - Lark客户端实例
 * @param {string} recordId - 记录ID
 * @param {object} tableConfig - 表格配置
 * @returns {Promise<boolean>} 更新结果
 */
exports.updateRecordTimer = async function (client, recordId, tableConfig) {
  try {
    console.log(`🔄 更新记录定时器: recordId=${recordId}, table=${tableConfig.name}`);
    
    // 获取记录详情
    const record = await getBaseRecord(client, tableConfig, recordId);
    if (!record) {
      console.error(`❌ 无法获取记录 ${recordId}`);
      return false;
    }
    
    const fields = record.fields;
    
    // 1. 更新上课时间定时器
    if (tableConfig.timeFieldName && fields[tableConfig.timeFieldName]) {
      const classTime = fields[tableConfig.timeFieldName];
      exports.addTimer(client, tableConfig, classTime, config.feishu.chatId, recordId);
    }
    
    // 2. 更新下课时间定时器
    if (tableConfig.endTimeFieldName && fields[tableConfig.endTimeFieldName]) {
      const endTime = fields[tableConfig.endTimeFieldName];
      exports.addEndTimer(client, recordId, endTime, config.feishu.chatId);
    }
    
    console.log(`✅ 记录定时器更新完成`);
    return true;
  } catch (error) {
    console.error('❌ 更新记录定时器失败:', error.message);
    console.error(error.stack);
    return false;
  }
};

/**
 * 获取定时器数量
 * @returns {number} 定时器数量
 */
exports.getTimerCount = function () {
  // 返回两个时间轮的定时器数量之和
  return classTimeWheel.getCount() + endTimeWheel.getCount();
};

/**
 * 获取timers Map大小
 * @returns {number} timers Map大小
 */
exports.getTimersMapSize = function () {
  return timers.size;
};

/**
 * 获取上课定时器数量
 * @returns {number} 上课定时器数量
 */
exports.getClassTimerCount = function () {
  return classTimeWheel.getCount();
};

/**
 * 获取下课定时器数量
 * @returns {number} 下课定时器数量
 */
exports.getEndTimerCount = function () {
  return endTimeWheel.getCount();
};
