const Lark = require('@larksuiteoapi/node-sdk');
const config = require('../config');
const { logger } = require('./utils');
const { getTableConfigByName, createBaseRecord, buildRecordData, addRecord, hasRecord, safeAddRecord, deleteAbsentRecord } = require('./base-operations');
const { updateCardButtons, updateCardElement, batchUpdateCardElements, messageCardMap, recordMessageMap } = require('./card-builder');
const { ioQueue } = require('./queue');
const pMap = require('p-map');


/**
 * 处理卡片按钮回调事件
 * @param {object} client - Lark 客户端实例
 * @param {object} eventData - 事件数据
 * @returns {object} 响应对象
 */
exports.handleCardCallback = async function (client, eventData) {
  console.log("handleCardCallback", eventData)
  try {
    // 输出事件类型，便于调试
    const eventType = eventData.event_type || 'unknown';
    console.log(`\n\n==========================================`);
    console.log(`📥 收到${eventType}事件`);
    console.log(`📅 事件时间: ${new Date().toISOString()}`);
    
    // 解析事件数据，兼容多种事件格式
    const event = eventData;
    console.log('\n🔍 完整事件数据:');
    console.log(JSON.stringify(event, null, 2));
    
    // 提取事件关键信息，兼容多种事件格式
    let cardId, action, studentId, openMessageId, elementId, value;
    console.log("收到事件" + event.event_type)
    // 兼容不同的事件格式
    if (event.event_type === 'card.action.trigger') {
      // 长连接事件格式（新格式）
      console.log('\n📋 事件格式: 长连接事件格式（新格式）');
      cardId = null; // 在新格式中，card_id可能不存在于回调中
      openMessageId = event.context.open_message_id;
      action = event.action.value.action;
      studentId = event.action.value.student_id;
      elementId = event.action.value.element_id || event.action.element_id;
      value = event.action.value;
    } else if (event.event?.type === 'card.action.trigger') {
      // 长连接事件格式（旧格式）
      console.log('\n📋 事件格式: 长连接事件格式（旧格式）');
      cardId = event.event.context.card_id;
      openMessageId = event.event.context.open_message_id;
      action = event.event.action.value.action;
      studentId = event.event.action.value.student_id;
      elementId = event.event.action.element_id;
      value = event.event.action.value;
    } else if (event.action && event.context) {
      // HTTP回调事件格式
      console.log('\n📋 事件格式: HTTP回调事件格式');
      cardId = event.context.card_id;
      openMessageId = event.context.open_message_id;
      action = event.action.value.action;
      studentId = event.action.value.student_id;
      elementId = event.action.element_id;
      value = event.action.value;
    } else {
      console.error('\n❌ 无法解析事件数据格式:');
      console.error(JSON.stringify(event, null, 2));
      return {
        code: 0,
        msg: 'success',
        toast: {
          type: 'error',
          content: '操作失败，无法解析事件',
        },
      };
    }
    
    // 输出提取的关键信息
    console.log('\n🔑 提取的关键信息:');
    console.log(`   - cardId: ${cardId}`);
    console.log(`   - openMessageId: ${openMessageId}`);
    console.log(`   - action: ${action}`);
    console.log(`   - studentId: ${studentId}`);
    console.log(`   - elementId: ${elementId}`);
    console.log(`   - value: ${JSON.stringify(value, null, 2)}`);

    // 使用open_message_id检索对应的card_id（如果card_id为空）
    let actualCardId = cardId;
    
    // 1. 检查messageCardMap是否已经包含openMessageId
    console.log(`\n🔍 步骤1: 检查messageCardMap是否已经包含openMessageId: ${openMessageId}`);
    let cardInfoFromMap = messageCardMap.get(openMessageId);
    if (cardInfoFromMap) {
      console.log(`✅ 直接使用openMessageId找到卡片信息`);
    } else {
      // 2. 尝试从事件中获取message_id
      const messageIdFromEvent = event.message_id || event.event?.message_id;
      console.log(`\n🔍 步骤2: 尝试从事件中获取message_id: ${messageIdFromEvent}`);
      
      // 如果有message_id，尝试使用message_id获取卡片信息
      if (messageIdFromEvent) {
        console.log(`   - 尝试使用messageIdFromEvent查找卡片信息: ${messageIdFromEvent}`);
        cardInfoFromMap = messageCardMap.get(messageIdFromEvent);
        // console.log(`   - 获取到的cardInfo: ${JSON.stringify(cardInfoFromMap, null, 2)}`);
        
        // 如果找到卡片信息，将openMessageId也作为键存储到messageCardMap中
        if (cardInfoFromMap) {
          console.log(`✅ 使用messageIdFromEvent找到卡片信息，将openMessageId也作为键存储`);
          messageCardMap.set(openMessageId, cardInfoFromMap);
          // 同时将openMessageId与recordId关联
          if (value.record_id) {
            recordMessageMap.set(value.record_id, openMessageId);
          }
        }
      }
    }
    

    
    // 如果找到了卡片信息，更新actualCardId
    if (cardInfoFromMap && cardInfoFromMap.card_id) {
      actualCardId = cardInfoFromMap.card_id;
      console.log(`✅ 已更新为映射的card_id: ${actualCardId}`);
    } else {
      console.log(`⚠️  未找到对应的卡片信息`);
    }
    
    console.log(`\n📋 messageCardMap当前状态:`);
    console.log(`   - 大小: ${messageCardMap.size}`);
    console.log(`   - 所有键: ${Array.from(messageCardMap.keys()).join(', ')}`);
    console.log(`   - 详细内容:`);
    for (const [key, value] of messageCardMap.entries()) {
      console.log(`     - ${key}: ${JSON.stringify(value, null, 2)}`);
    }
    
    // 确定操作名称
    let actionName;
    // 提取学生名字
    const studentName = value.student_name || studentId;
    
    switch (action) {
      case 'sign_in':
        actionName = `学生 ${studentName} 签到`;
        break;
      case 'leave':
      case 'ask_for_leave':
        actionName = `学生 ${studentName} 请假`;
        break;
      case 'sign_in_all':
      case 'one_click_sign_in':
        actionName = '全部签到';
        break;
      case 'add_makeup':
      case 'add_makeup_student':
        actionName = '添加补课';
        break;
      case 'makeup_sign':
        actionName = `学生 ${studentName} 补签`;
        break;
      default:
        actionName = `未知操作: ${action}`;
    }
    console.log(`操作已处理: ${actionName}`);

    // 响应回调，返回Toast提示
    // 注意：根据飞书API要求，必须先返回响应，再异步执行卡片更新和数据添加操作
    // 飞书要求响应必须包含code字段，0表示成功
    const response = {
      code: 0,
      msg: 'success',
      toast: {
        type: 'success',
        content: `正在为 ${actionName} 操作，请稍后...`,
      },
    };
    
    // 先返回响应，不等待队列处理完成
    // 这可以确保飞书API不会超时，同时用户能及时看到操作结果
    const responseToReturn = response;
    
    // 将任务添加到队列中，不等待执行完成
    // 注意：移除了await关键字，直接调用ioQueue.add()
    ioQueue.add(async () => {
      try {
        // 根据action类型处理不同的卡片更新和数据添加
        if (action === 'sign_in') {
          // 处理签到操作
          console.log(`异步处理学生 ${studentId} 签到`);
          
          // 获取当前学生的签到和请假按钮ID
          const signInId = event.action?.value?.sign_in_id || event.event?.action?.value?.sign_in_id || event.action?.value?.element_id;
          const leaveId = event.action?.value?.leave_id || event.event?.action?.value?.leave_id;
          
          console.log(`签到按钮ID: ${signInId}, 请假按钮ID: ${leaveId}`);
          console.log(`openMessageId: ${openMessageId}, recordId: ${value.record_id}`);
          
          // 直接使用recordId查找messageId，然后将openMessageId与messageId关联
          const messageIdFromRecord = recordMessageMap.get(value.record_id);
          if (messageIdFromRecord) {
            console.log(`✅ 步骤3: 通过recordId找到messageId: ${messageIdFromRecord}`);
            const cardInfoFromRecord = messageCardMap.get(messageIdFromRecord);
            if (cardInfoFromRecord) {
              console.log(`✅ 步骤4: 通过messageId找到卡片信息，将openMessageId也作为键存储`);
              messageCardMap.set(openMessageId, cardInfoFromRecord);
              console.log(`   - 存储openMessageId与卡片信息的对应关系: ${openMessageId} -> ${cardInfoFromRecord.card_id}`);
            }
          }
          
          // 使用updateCardButtons函数更新按钮状态，该函数会自动查找card_id
          await updateCardButtons(client, openMessageId, studentName, action, studentId, value.record_id, signInId, leaveId);
          
          // 调用新增记录函数
          const signInResult = await safeAddRecord(client, value, event.operator || event.event?.operator, "已到");
          if (signInResult) {
            console.log(`✅ 学员 ${studentName} 签到记录添加成功`);
          } else {
            console.error(`❌ 学员 ${studentName} 签到记录添加失败`);
          }
        } else if (action === 'leave' || action === 'ask_for_leave') {
          // 处理请假操作
          console.log(`异步处理学生 ${studentId} 请假`);
          
          // 获取当前学生的签到和请假按钮ID
          const signInId = event.action?.value?.sign_in_id || event.event?.action?.value?.sign_in_id;
          const leaveId = event.action?.value?.leave_id || event.event?.action?.value?.leave_id || event.action?.value?.element_id;
          
          console.log(`签到按钮ID: ${signInId}, 请假按钮ID: ${leaveId}`);
          console.log(`openMessageId: ${openMessageId}, recordId: ${value.record_id}`);
          
          // 直接使用recordId查找messageId，然后将openMessageId与messageId关联
          const messageIdFromRecord = recordMessageMap.get(value.record_id);
          if (messageIdFromRecord) {
            console.log(`✅ 步骤3: 通过recordId找到messageId: ${messageIdFromRecord}`);
            const cardInfoFromRecord = messageCardMap.get(messageIdFromRecord);
            if (cardInfoFromRecord) {
              console.log(`✅ 步骤4: 通过messageId找到卡片信息，将openMessageId也作为键存储`);
              messageCardMap.set(openMessageId, cardInfoFromRecord);
              console.log(`   - 存储openMessageId与卡片信息的对应关系: ${openMessageId} -> ${cardInfoFromRecord.card_id}`);
            }
          }
          
          // 使用updateCardButtons函数更新按钮状态，该函数会自动查找card_id
          await updateCardButtons(client, openMessageId, studentName, action, studentId, value.record_id, signInId, leaveId);
          
          // 调用新增记录函数
          const leaveResult = await safeAddRecord(client, value, event.operator || event.event?.operator, "请假");
          if (leaveResult) {
            console.log(`✅ 学员 ${studentName} 请假记录添加成功`);
          } else {
            console.error(`❌ 学员 ${studentName} 请假记录添加失败`);
          }
        } else if (action === 'sign_in_all' || action === 'one_click_sign_in') {
          // 处理一键签到操作
          console.log(`🔄 处理一键签到动作`);
          
          // 从messageCardMap中获取卡片信息
          const cardInfo = messageCardMap.get(openMessageId) || messageCardMap.get(messageId);
          if (cardInfo && cardInfo.students && cardInfo.students.length > 0) {
            console.log(`📋 开始为 ${cardInfo.students.length} 名学员执行一键签到...`);
            
            // 1. 定义写表函数
            async function signOneStudent(client, student, cardInfo, operator) {
              const { id, name } = student;
              const { recordId, campusName, courseName, teacher, assistantTeacher } = cardInfo;
              
              // 1. 检查是否已有记录
              const alreadyHasRecord = await hasRecord(client, id, recordId);
              if (alreadyHasRecord) {
                console.log(`📌 学员 ${name} 已有签到/请假记录，跳过`);
                return;
              }
              
              // 2. 检查学员是否已经有签到或请假状态
              if (student.signedIn || student.askedLeave) {
                console.log(`📌 学员 ${name} 已经有签到或请假状态，跳过`);
                return;
              }
              
              // 3. 写签到记录
              // 合并上课老师和助教老师，确保buildRecordData函数能正确处理
              let combinedTeachers = teacher;
              if (assistantTeacher && assistantTeacher.trim()) {
                combinedTeachers = `${teacher} ${assistantTeacher}`;
              }
              
    const signInData = {
      action: 'sign_in',
      student_id: id,
      student_name: name,
      record_id: recordId,
      campus_name: campusName,
      course_name: cardInfo.className, // 课程字段：课程大类名称
      class_name: cardInfo.courseName, // 课程名称字段：课程名称
      teacher: combinedTeachers,
      sign_in_id: `${id.slice(0, 12)}_sign`,
      leave_id: `${id.slice(0, 12)}_leave`
    };
    await safeAddRecord(client, signInData, operator, '已到');
              
              // 4. 标记学员已经处理过
              student.buttonUpdated = true;
              student.signedIn = true;
              student.askedLeave = false;
              
              // 5. 按钮状态已在批量更新里完成，这里不再单独PATCH
            }
            
            // 2. 准备批量更新数据
            let batchUpdates = [];
            
            // 准备所有学员按钮的更新数据
            for (const student of cardInfo.students) {
              try {
                console.log(`📌 准备学员 ${student.name} 的一键签到数据...`);
                
                // 检查学员是否已经更新过按钮状态，如果是则跳过
                if (student.buttonUpdated) {
                  console.log(`📌 学员 ${student.name} 已经更新过按钮状态，跳过`);
                  continue;
                }
                
                // 生成按钮ID，确保长度不超过20个字符
                let shortStudentId = '';
                if (student.id) {
                  shortStudentId = student.id.substring(0, 12);
                } else {
                  // 如果学生ID为空，使用学生姓名的哈希值作为唯一标识
                  shortStudentId = student.name.substring(0, 8).toLowerCase().replace(/\s+/g, '_');
                }
                const signInElementId = `${shortStudentId}_sign`;
                const leaveElementId = `${shortStudentId}_leave`;
                
                // 添加签到按钮更新数据
                batchUpdates.push({
                  element_id: signInElementId,
                  partial_element: {
                    text: {
                      tag: 'plain_text',
                      content: '✅到'
                    },
                    disabled: true,
                    type: 'default'
                  }
                });
                
                // 添加请假按钮更新数据
                batchUpdates.push({
                  element_id: leaveElementId,
                  partial_element: {
                    disabled: true
                  }
                });
                
                // 注意：这里不标记学员按钮已更新，因为还没有写入签到记录
                // 只有在签到记录写入成功后才会标记
                
              } catch (error) {
                console.error(`❌ 准备学员 ${student.name} 一键签到数据时出错:`, error.message);
                console.error(error.stack);
              }
            }
            
            // 添加一键签到按钮的更新数据（合并到批量更新中）
            batchUpdates.push({
              element_id: 'sign_in_all_btn',
              partial_element: {
                text: {
                  tag: 'plain_text',
                  content: '✅已签到'
                },
                disabled: true,
                type: 'default'
              }
            });
            
            // 3. 先一次性批量更新所有按钮状态
            if (batchUpdates.length > 0) {
              console.log(`📋 开始批量更新所有按钮状态...`);
              console.log(`   - 批量更新总数: ${batchUpdates.length}`);
              const batchResult = await batchUpdateCardElements(cardInfo.card_id, batchUpdates);
              
              if (batchResult) {
                console.log(`✅ 批量更新按钮状态完成`);
              } else {
                console.warn(`⚠️  批量更新失败，开始执行单个更新降级方案...`);
                
                // 批量更新失败，降级为逐个更新
                let successCount = 0;
                let failCount = 0;
                
                for (const update of batchUpdates) {
                  try {
                    await updateCardElement(cardInfo.card_id, update.element_id, update.partial_element);
                    successCount++;
                  } catch (error) {
                    console.error(`❌ 单个更新失败: ${update.element_id}`, error.message);
                    failCount++;
                  }
                }
                
                console.log(`✅ 单个更新降级方案完成，成功: ${successCount} 个，失败: ${failCount} 个`);
              }
            }
            
            // 4. 获取操作人信息
            const operator = event.operator || event.event?.operator;
            
            // 5. 再并发写数据库（限额5条同时写，避免飞书限流）
            console.log(`📋 开始并发处理 ${cardInfo.students.length} 名学员的签到记录...`);
            await pMap(cardInfo.students, student => signOneStudent(client, student, cardInfo, operator), { concurrency: 5 });
            
            console.log(`✅ 一键签到完成，共处理 ${cardInfo.students.length} 名学员`);
          } else {
            console.error(`❌ 无法获取学员列表，一键签到失败`);
            console.error(`🔍 当前messageCardMap:`, Array.from(messageCardMap.entries()));
          }
        } else if (action === 'makeup_sign') {
          // 处理补签操作
          console.log(`异步处理学生 ${studentName} 补签`);
          
          // 1. 先更新卡片，将补签按钮禁用并修改文案为"✅补"，提升用户体验
          console.log(`📝 开始更新补签按钮状态`);
          
          // 生成补签按钮的element_id，与buildSummaryCard函数中生成的保持一致
          const shortStudentId = studentId.substring(0, 12).replace(/[^a-zA-Z0-9_]/g, '');
          const makeupElementId = `makeup_${shortStudentId}`.substring(0, 20);
          
          // 获取卡片信息
          const cardInfo = messageCardMap.get(openMessageId);
          if (cardInfo && cardInfo.card_id) {
            // 准备按钮更新数据
            const makeupButtonUpdate = {
              text: {
                tag: 'plain_text',
                content: '✅补'
              },
              disabled: true,
              type: 'default'
            };
            
            // 执行按钮更新
            console.log(`📋 开始更新补签按钮: ${makeupElementId}`);
            const updateResult = await batchUpdateCardElements(cardInfo.card_id, [{
              element_id: makeupElementId,
              partial_element: makeupButtonUpdate
            }]);
            
            if (updateResult) {
              console.log(`✅ 补签按钮更新成功`);
            } else {
              console.error(`❌ 补签按钮更新失败`);
            }
          }
          
          // 2. 删除请假记录
          if (value.absent_record_id) {
            console.log(`📝 开始删除学员 ${studentName} 的缺勤记录: ${value.absent_record_id}`);
            const deleteResult = await deleteAbsentRecord(client, value.absent_record_id);
            if (deleteResult) {
              console.log(`✅ 学员 ${studentName} 的缺勤记录删除成功`);
            } else {
              console.error(`❌ 学员 ${studentName} 的缺勤记录删除失败`);
            }
          }
          
          // 3. 添加补签记录到签到表
          console.log(`📝 开始添加学员 ${studentName} 的补签记录`);
          
          // 构建补签记录数据，包含签到时间
          const makeupValue = {
            ...value,
            signTime: new Date().toISOString() // 使用当前时间作为签到时间
          };
          
          // 调用safeAddRecord函数添加补签记录
          const makeupResult = await safeAddRecord(client, makeupValue, event.operator || event.event?.operator, '补签');
          if (makeupResult.success) {
            console.log(`✅ 学员 ${studentName} 补签记录添加成功`);
          } else {
            console.error(`❌ 学员 ${studentName} 补签记录添加失败`);
          }
          
          console.log(`📝 已完成学员 ${studentName} 的补签操作`);
        }
      } catch (error) {
        console.error('异步处理卡片回调失败:', error);
        console.error('错误详情:', JSON.stringify(error.response?.data, null, 4));
      }
    }, { priority: 1 }); // 设置最高优先级，确保任务被尽快执行
    
    // 立即返回响应，不等待队列处理完成
    return responseToReturn;
  } catch (error) {
    console.error('处理卡片回调失败:', error);
    return {
      code: 0,
      msg: 'success',
      toast: {
        type: 'error',
        content: '操作失败',
      },
    };
  }
};

/**
 * 处理卡片动作触发事件
 * @param {object} client - Lark 客户端实例
 * @param {object} eventData - 事件数据
 * @returns {object} 响应对象
 */
exports.handleCardActionTrigger = async function (client, eventData) {
  // 直接调用现有的handleCardCallback函数处理，因为它们的处理逻辑相同
  return await exports.handleCardCallback(client, eventData);
};