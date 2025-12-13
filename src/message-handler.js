const { logger } = require('./utils');
const { processField } = require('./utils');
const { getBaseRecord, updateBaseRecord } = require('./base-operations');
const { processStudents, buildCardJson, messageCardMap, recordMessageMap } = require('./card-builder');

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
    console.log(`📊 查询到的记录字段:`, JSON.stringify(fields, null, 2));
    
    // 使用通用字段处理函数提取各字段内容
    const className = processField(fields['课程']);
    const campusName = processField(fields['校区名称']);
    const teacher = processField(fields['上课老师']);
    
    // 处理学员信息，获取学员ID和名称
    let students = processStudents(fields['上课学员']);
    console.log(`📊 处理后的学员列表:`, JSON.stringify(students, null, 2));
    
    // 使用多维表格中的时间段字段，而不是自己组合
    const timeRange = processField(fields['时间段']);
    
    // 输出处理后的字段值
    console.log(`📊 处理后课程名称: ${className}`);
    console.log(`📊 处理后校区名称: ${campusName}`);
    console.log(`📊 处理后老师名称: ${teacher}`);
    
    // 构建详细的消息卡片模板
    const cardJson = buildCardJson(record, recordId, className, campusName, teacher, students, timeRange);
    
    // 发送消息 - 使用原始方式，直接发送完整卡片JSON
    console.log(`📤 开始发送消息...`);
    const sendResult = await client.im.v1.message.create({
      params: {
        receive_id_type: 'chat_id'
      },
      data: {
        receive_id: chatId,
        content: JSON.stringify(cardJson),
        msg_type: 'interactive'
      }
    });
    
    // 保存消息ID、recordId映射和卡片内容，用于后续更新
    if (sendResult.data && sendResult.data.message_id) {
      const messageId = sendResult.data.message_id;
      // 保存消息ID和卡片内容的映射
      messageCardMap.set(messageId, cardJson);
      // 保存recordId和消息ID的映射
      recordMessageMap.set(recordId, messageId);
      console.log(`✅ 上课提醒发送成功，消息ID: ${messageId}，记录ID: ${recordId}`);
      console.log(`🔗 已保存recordId和messageId映射: ${recordId} -> ${messageId}`);
    } else {
      console.error('❌ 上课提醒发送失败或未返回消息ID');
      console.error(`📋 发送结果:`, JSON.stringify(sendResult, null, 2));
    }
    
    const originalStartTime = new Date(classTime);
    const nextWeekStartTime = new Date(originalStartTime.getTime() + 7 * 24 * 60 * 60 * 1000);
    
    // 准备更新数据
    const updateData = {
      [tableConfig.timeFieldName]: nextWeekStartTime.toISOString()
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
        updateData[tableConfig.endTimeFieldName] = nextWeekEndTime.toISOString();
        
        console.log(`\n🔄 准备将记录 ${recordId} 的上下课时间更新为一个星期后`);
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
    console.error('❌ 发送测试信息失败:', error.message);
  }
};