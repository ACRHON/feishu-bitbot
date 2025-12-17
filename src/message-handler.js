const Lark = require('@larksuiteoapi/node-sdk');
const axios = require('axios');
const config = require('../config');
const { logger } = require('./utils');
const { processField } = require('./utils');
const { getBaseRecord, updateBaseRecord } = require('./base-operations');
const { processStudents, buildCardJson, messageCardMap, recordMessageMap, getTenantAccessToken, sendCardMessage } = require('./card-builder');

/**
 * 发送测试信息到群聊
 * @param {object} client - Lark 客户端实例
 * @param {object} tableConfig - 表格配置
 * @param {string} chatId - 群聊 ID
 * @param {string} classTime - 上课时间
 * @param {string} recordId - 记录 ID
 */
exports.sendTestMessage = async function (client, tableConfig, chatId, classTime, recordId) {
  try {
    console.log(`\n⏰ 时间到！准备发送上课提醒...`);
    console.log(`📅 上课时间: ${new Date(classTime).toLocaleString()}`);
    console.log(`📝 记录ID: ${recordId}`);
    console.log(`📋 表格配置: ${tableConfig.name}`);
    
    if (!chatId) {
      console.error('❌ 群聊 ID 未配置，跳过消息发送');
      return;
    }
    
    // 获取完整的记录信息
    const record = await getBaseRecord(client, tableConfig, recordId);
    if (!record) {
      console.error(`❌ 无法获取记录 ${recordId}，跳过消息发送`);
      return;
    }
    
    const fields = record.fields;
    
    // 输出查询到的内容，便于调试

    
    // 使用通用字段处理函数提取各字段内容
    const className = processField(fields['课程']); // 课程大类名称
    const courseName = processField(fields['课程名称']); // 课程名称
    const campusName = processField(fields['校区名称']);
    
    // 处理老师名单，区分上课老师和助教老师
    let teacher = '';
    let assistantTeacher = '';
    const teacherField = fields['上课老师'];
    
    if (teacherField) {
      // 获取老师列表
      let teachers = [];
      if (Array.isArray(teacherField)) {
        for (const item of teacherField) {
          if (typeof item === 'object') {
            if (item.text_arr) {
              teachers.push(...item.text_arr);
            } else if (item.text) {
              teachers.push(item.text);
            } else {
              teachers.push(item.name || item.value || '');
            }
          } else {
            teachers.push(item.toString());
          }
        }
      } else if (typeof teacherField === 'object') {
        if (teacherField.text_arr) {
          teachers = teacherField.text_arr;
        } else if (teacherField.text) {
          teachers = [teacherField.text];
        } else {
          teachers = [teacherField.name || teacherField.value || ''];
        }
      } else if (typeof teacherField === 'string') {
        // 如果是字符串，按空格或逗号分隔
        teachers = teacherField.split(/[\s,，]/).filter(t => t.trim());
      } else {
        teachers = [teacherField.toString()];
      }
      
      // 过滤空值
      teachers = teachers.filter(t => t.trim());
      
      // 处理老师名单
      if (teachers.length > 0) {
        // 只有一个老师时，只填写上课老师
        if (teachers.length === 1) {
          teacher = teachers[0].trim();
          assistantTeacher = '';
        } 
        // 有两个或更多老师时，第一个是上课老师，其余是助教老师
        else {
          teacher = teachers[0].trim();
          // 其余老师都填入助教老师，用逗号分隔
          assistantTeacher = teachers.slice(1).map(t => t.trim()).join(',');
        }
      }
    }
    
    // 处理学员信息，获取学员ID和名称
    let students = processStudents(fields['上课学员']);
    
    // 使用多维表格中的时间段字段，而不是自己组合
    const timeRange = processField(fields['时间段']);
    
    // 输出处理后的字段值
    console.log(`📊 处理后课程大类名称: ${className}`);
    console.log(`📊 处理后课程名称: ${courseName}`);
    console.log(`📊 处理后校区名称: ${campusName}`);
    console.log(`📊 处理后上课老师: ${teacher}`);
    console.log(`📊 处理后助教老师: ${assistantTeacher}`);
    
    // 构建详细的消息卡片模板
    const cardJson = buildCardJson(record, recordId, className, courseName, campusName, teacher, assistantTeacher, students, timeRange);
    
    // 输出详细的消息卡片JSON数据
    console.log(`\n📋 详细的消息卡片JSON数据:`);
    console.log(JSON.stringify(cardJson, null, 2));
    
    // 步骤1：创建卡片实体，使用与测试文件相同的API调用方式
    console.log(`📤 开始创建卡片实体...`);
    let cardId;
    try {
      // 使用cardkit API创建卡片实体，与测试文件完全一致
      const tenantAccessToken = await getTenantAccessToken();
      const response = await axios.post('https://open.feishu.cn/open-apis/cardkit/v1/cards', {
        type: 'card_json',
        data: JSON.stringify(cardJson)
      }, {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Authorization': `Bearer ${tenantAccessToken}`
        }
      });


      
      if (response.data.data && response.data.data.card_id) {
        cardId = response.data.data.card_id;
        console.log(`✅ 卡片实体创建成功，card_id: ${cardId}`);
} else {
        // 请求失败，输出详细错误信息
        console.error('❌ 卡片实体创建失败或未返回card_id');
        return;
      }
    } catch (cardError) {
      console.error('❌ 创建卡片实体时发生错误:', cardError.message);
      return;
    }
    
    // 步骤2：使用卡片实体发送消息，调用sendCardMessage函数
    console.log(`📤 开始使用卡片实体发送消息...`);
    try {
      const messageId = await sendCardMessage(client, cardId, students, recordId, campusName, className, teacher);
      console.log(`✅ 上课提醒发送成功，消息ID: ${messageId}，card_id: ${cardId}，记录ID: ${recordId}`);
    } catch (sendError) {
      console.error('❌ 发送卡片消息失败:', sendError.message);
      return;
    }
    
    const originalStartTime = new Date(classTime);
    const nextWeekStartTime = new Date(originalStartTime.getTime() + 7 * 24 * 60 * 60 * 1000);
    
    // 准备更新数据 - 飞书API要求日期字段的值必须是Unix时间戳，而不是ISO格式的日期字符串
    // 将日期转换为Unix时间戳（毫秒）
    const nextWeekStartTimeTimestamp = nextWeekStartTime.getTime();
    
    const updateData = {
      [tableConfig.timeFieldName]: nextWeekStartTimeTimestamp
    };
    
    // 如果配置了下课时间字段，且记录中有下课时间，也更新为一个星期后
    if (tableConfig.endTimeFieldName && fields[tableConfig.endTimeFieldName]) {
      const originalEndTimeField = fields[tableConfig.endTimeFieldName];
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
        updateData[tableConfig.endTimeFieldName] = nextWeekEndTimeTimestamp;
        
        console.log(`
🔄 准备将记录 ${recordId} 的上下课时间更新为一个星期后`);
        console.log(`📅 新上课时间: ${nextWeekStartTime.toLocaleString()} (时间戳: ${nextWeekStartTimeTimestamp})`);
        console.log(`📅 新下课时间: ${nextWeekEndTime.toLocaleString()} (时间戳: ${nextWeekEndTimeTimestamp})`);
      } else {
        console.log(`⚠️  记录 ${recordId} 没有有效的下课时间，仅更新上课时间`);
      }
    } else {    
      console.log(`⚠️  未配置下课时间字段或记录 ${recordId} 没有下课时间，仅更新上课时间`);
    }
    
    // 修改多维表格记录
    const updateResult = await updateBaseRecord(client, tableConfig, recordId, updateData);
    
    if (updateResult) {
      console.log(`✅ 记录 ${recordId} 时间更新成功`);
    } else {
      console.error(`❌ 记录 ${recordId} 时间更新失败`);
    }
    
  } catch (error) {
    console.error('❌ 发送测试信息失败:', error.message, error.response?.data);

  }
};