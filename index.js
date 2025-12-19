const Lark = require('@larksuiteoapi/node-sdk');
const config = require('./config');

// 导入进程守护模块，确保每次只有一个实例在运行
const { initProcessGuard } = require('./src/process-guard');

// 初始化进程守护
if (!initProcessGuard()) {
  process.exit(1);
}

// 导入模块
const { createClient, createWSClient, validateConfig } = require('./src/lark-client');// 导入模块
const { hasValidBaseConfig, getTableConfigByName } = require('./src/base-operations');
const { checkBaseRecords, updateRecordTimer, getTimerCount } = require('./src/timer-manager');
const { handleCardCallback, handleCardActionTrigger } = require('./src/button-handler');
const { logger } = require('./src/utils');
const { ioQueue, onQueueEvent } = require('./src/queue');

// 初始化队列事件监听
function initQueueEvents() {
  // 任务添加事件
  onQueueEvent('add', (data) => {
    console.log(JSON.stringify({
      level: 'info',
      message: '任务添加到队列',
      data: data,
      timestamp: new Date().toISOString()
    }));
  });
  
  // 任务完成事件
  onQueueEvent('completed', (data) => {
    console.log(JSON.stringify({
      level: 'info',
      message: '任务执行完成',
      data: data,
      timestamp: new Date().toISOString()
    }));
  });
  
  // 任务失败事件
  onQueueEvent('error', (data) => {
    console.log(JSON.stringify({
      level: 'error',
      message: '任务执行失败',
      data: data,
      timestamp: new Date().toISOString()
    }));
  });
}

// 调用队列事件初始化函数
initQueueEvents();

// 创建客户端
const client = createClient();

// 启动 WebSocket 长连接
async function startWebSocket() {
  try {
    console.log('=== 飞书机器人 ===');
    
    // 验证配置
    if (!validateConfig()) {
      process.exit(1);
    }
    
    console.log('正在启动 WebSocket 长连接...');
    
    // 创建 WebSocket 客户端
    const wsClient = createWSClient();
    
    // 启动 WebSocket 并注册事件
    await wsClient.start({
      eventDispatcher: new Lark.EventDispatcher({}).register({

        'im.message.receive_v1': async (eventData) => {
          const startTime = Date.now();
          console.log(`\n📩 收到消息事件，时间: ${new Date().toISOString()}`);
          
          // 异步处理，放入队列
          ioQueue.add(async () => {
            try {
              const chatId = eventData.message?.chat_id;
              const messageContent = eventData.message?.content;
              
              if (chatId) {
                console.log(`💬 群聊 chatid: ${chatId}`);
                
                if (messageContent) {
                  try {
                    const contentObj = JSON.parse(messageContent);
                    const text = contentObj.text || '';
                    console.log(`📝 消息内容: ${text}`);
                  } catch (e) {
                    console.log(`📝 消息内容: ${messageContent}`);
                  }
                }
              }
              
              const endTime = Date.now();
              console.log(`✅ 消息事件处理完成，耗时: ${endTime - startTime}ms`);
            } catch (error) {
              console.error(`❌ 消息事件处理失败:`, error.message);
            }
          });
        },
        
        'drive.file.bitable_record_changed_v1': async (eventData) => {
          const startTime = Date.now();
          console.log(`\n🔔 收到多维表格记录变更事件，时间: ${new Date().toISOString()}`);
          
          // 异步处理，放入队列
          ioQueue.add(async () => {
            try {
              console.log(`📋 事件类型: ${eventData.header?.event_type || eventData.event_type}`);
              
              // 获取事件相关的表格信息
              const fileToken = eventData.file_token || eventData.resource?.file_token;
              const tableId = eventData.table_id || eventData.resource?.table_id;
              
              // 获取排课管理表格配置
              const scheduleConfig = getTableConfigByName('排课管理');
              // 获取签到记录表格配置
              const checkInConfig = getTableConfigByName('签到记录');
              
              console.log(`📋 表格信息 - fileToken: ${fileToken}, tableId: ${tableId}`);
              
              // 判断是否是排课管理表格的变更事件
              if (fileToken === scheduleConfig?.baseId && tableId === scheduleConfig?.tableId) {
                console.log('✅ 这是排课管理表格的变更事件，开始处理...');
                
                // 适配多种可能的数据结构获取recordId
                let recordId;
                
                // 尝试从不同位置获取recordId
                if (eventData.event?.record?.record_id) {
                  recordId = eventData.event.record.record_id;
                  console.log('📝 从event.record.record_id获取记录ID');
                } else if (eventData.resource?.record?.record_id) {
                  recordId = eventData.resource.record.record_id;
                  console.log('📝 从resource.record.record_id获取记录ID');
                } else if (eventData.action_list && eventData.action_list.length > 0) {
                  // 尝试从action_list中获取recordId
                  const firstAction = eventData.action_list[0];
                  recordId = firstAction.record_id || firstAction.after_record_id || firstAction.before_record_id;
                  console.log('📝 从action_list获取记录ID');
                } else if (eventData.data?.record?.record_id) {
                  recordId = eventData.data.record.record_id;
                  console.log('📝 从data.record.record_id获取记录ID');
                }
                
                console.log(`📋 尝试获取记录ID: ${recordId || '未找到'}`);
                
                if (recordId) {
                  console.log(`📝 变更的记录ID: ${recordId}`);
                  
                  // 直接传递表格配置，避免遍历所有表格
                  await updateRecordTimer(client, recordId, scheduleConfig);
                  
                  // 输出定时器状态，方便比对（已注释，避免长输出）
                  // console.log(`📋 当前定时器数量: ${getTimerCount()}`);
                  // 只输出定时器数量，不再直接访问timers对象
                } else {
                  console.error('❌ 事件数据中未找到记录ID');
                  
                  // 输出简化的事件数据结构，方便调试
                  console.log('🔍 事件数据简化结构:');
                  console.log(`   - event: ${typeof eventData.event}`);
                  console.log(`   - resource: ${typeof eventData.resource}`);
                  console.log(`   - action_list: ${eventData.action_list ? `${eventData.action_list.length} items` : 'undefined'}`);
                  console.log(`   - data: ${typeof eventData.data}`);
                  
                  console.log('\n🔍 无法获取记录ID，回退到重新检查所有记录...');
                  // 使用Promise.race添加超时机制
                  await Promise.race([
                    checkBaseRecords(client),
                    new Promise((_, reject) => setTimeout(() => reject(new Error('checkBaseRecords超时')), 30000))
                  ]);
                }
              } 
              // 判断是否是签到记录表格的变更事件
              else if (fileToken === checkInConfig?.baseId && tableId === checkInConfig?.tableId) {
                console.log('✅ 这是签到记录表格的变更事件，开始处理...');
                
                // 获取action_list
                const actionList = eventData.action_list || [];
                console.log(`📋 找到 ${actionList.length} 个动作`);
                
                // 处理每个action
                for (const action of actionList) {
                  // 注释掉详细动作输出，避免输出太臃肿
                  // console.log(`📋 动作详情: ${JSON.stringify(action, null, 2)}`);
                  
                  // 处理所有类型的动作，不仅限于record_added
                  if (action.action === 'record_added' || action.action === 'record_changed' || action.action === 'record_deleted') {
                    const actionStartTime = Date.now();
                    console.log(`✅ 处理${action.action}动作`);
                    
                    // 获取record_id
                    const recordId = action.record_id || action.after_record_id || action.before_record_id;
                    
                    if (!recordId) {
                      console.error('❌ 动作中未找到record_id');
                      continue;
                    }
                    
                    console.log(`📝 记录ID: ${recordId}`);
                    
                    // 获取记录字段值，支持新增和修改动作
                    let afterValue = action.after_value || [];
                    
                    // 对于record_added动作，after_value应该直接存在于action中
                    if (action.action === 'record_added' && !afterValue.length) {
                      afterValue = action.action === 'record_added' ? action.after_value : [];
                    }
                    
                    // console.log(`📋 afterValue: ${JSON.stringify(afterValue, null, 2)}`);
                    
                    if (!afterValue || afterValue.length === 0) {
                      console.error('❌ 动作中未找到记录字段值');
                      continue;
                    }
                    
                    // 构建记录字段对象
                    const recordFields = {};
                    
                    // 定义字段映射关系，从field_id到字段名
                    const fieldMapping = {
                      "fldCqNgnUU": "姓名", // 正确的学员姓名字段
                      "fld7Zro9do": "校区名称",
                      "fld4dnZnmf": "操作人",
                      "fldSK4XASQ": "签到情况",
                      "fldh0L4c5s": "签到方式",
                      "fldT79bV3w": "课程",
                      "fld3z4W77Z": "上课时间",
                      "fld96x8J0N": "关联学员",
                      "fldE9Z5sWv": "上课老师",
                      "fldV8x7F6B": "助教老师",
                      "fldhMRl68O": "签到情况文本",
                      "fldcJgzI1v": "其他姓名", // 修复：改为其他姓名，避免覆盖正确的学员姓名
                      "fld93h7syu": "上课老师",
                      "fldnuySHDN": "创建时间",
                      "fldLvC4JKb": "课程",
                      "fld2YLlyvc": "课程名称",
                      "fldZZYKHrw": "签到方式",
                      "fldxuAafAB": "助教老师"
                    };
                    
                    // 输出所有字段信息，方便调试 - 注释掉以减少日志输出
                    // console.log(`📋 原始字段数据: ${JSON.stringify(afterValue, null, 2)}`);
                    
                    for (const field of afterValue) {
                      // 获取字段ID
                      const fieldId = field.field_id;
                      
                      // 根据field_id获取字段名
                      let fieldName = fieldMapping[fieldId] || fieldId;
                      
                      let fieldValue = field.field_value;
                      
                      console.log(`📋 原始字段 - ${fieldId} (${fieldName}): ${fieldValue}`);
                      
                      // 解析不同类型的字段值
                      try {
                        if (typeof fieldValue === 'string') {
                          // 尝试解析为JSON
                          fieldValue = JSON.parse(fieldValue);
                        }
                      } catch (e) {
                        // 如果解析失败，直接使用原始值
                        console.log(`⚠️  字段 ${fieldName} 值解析失败，使用原始值: ${fieldValue}`);
                      }
                      
                      // 特殊处理文本类型字段
                      if (Array.isArray(fieldValue) && fieldValue.length > 0) {
                        if (fieldValue[0].type === 'text') {
                          fieldValue = fieldValue[0].text;
                        } else if (typeof fieldValue[0] === 'object' && fieldValue[0].text) {
                          fieldValue = fieldValue[0].text;
                        }
                      } 
                      // 特殊处理对象类型字段
                      else if (typeof fieldValue === 'object' && fieldValue !== null) {
                        if (fieldValue.text) {
                          fieldValue = fieldValue.text;
                        } 
                        // 处理用户类型字段（如操作人）
                        else if (fieldValue.users) {
                          // 对于操作人字段，我们只需要姓名
                          fieldValue = fieldValue.users[0]?.name || fieldValue.users[0]?.enName || JSON.stringify(fieldValue);
                        }
                      }
                      
                      // 处理字符串类型的字段值，移除换行符和多余空格
                      if (typeof fieldValue === 'string') {
                        // 移除所有换行符和回车符
                        fieldValue = fieldValue.replace(/[\n\r]/g, '');
                        // 移除多余的空格
                        fieldValue = fieldValue.trim();
                      }
                      
                      // 处理签到方式字段，默认为手动添加
                      if (fieldName === '签到方式' && !fieldValue) {
                        fieldValue = '手动添加';
                      }
                      
                      recordFields[fieldName] = fieldValue;
                      console.log(`📝 解析字段 - ${fieldName}: ${JSON.stringify(fieldValue)}`);
                    }
                    
                    // 检查记录是否符合条件：手动添加（签到方式不是"教务机器人"）、签到情况为补课、关联学员为空
                    const isManualAdd = recordFields['签到方式'] !== '教务机器人';
                    
                    // 正确判断签到情况是否为补课，检查多个可能的字段
                    let isMakeup = false;
                    
                    // 遍历所有字段，寻找签到情况相关字段
                    for (const [key, value] of Object.entries(recordFields)) {
                      if (key.includes('签到情况')) {
                        console.log(`📋 检查签到情况字段 ${key}: ${JSON.stringify(value)}`);
                        
                        // 检查字段值是否为补课
                        if (value === '补课') {
                          isMakeup = true;
                          break;
                        }
                        // 检查选项ID是否对应补课
                        else if (value === 'optkDWX7Pz') {
                          isMakeup = true;
                          break;
                        }
                        // 检查数组类型的字段值
                        else if (Array.isArray(value)) {
                          for (const item of value) {
                            if (item === '补课' || (typeof item === 'object' && item.text === '补课')) {
                              isMakeup = true;
                              break;
                            }
                          }
                          if (isMakeup) break;
                        }
                        // 检查对象类型的字段值
                        else if (typeof value === 'object' && value !== null) {
                          if (value.text === '补课') {
                            isMakeup = true;
                            break;
                          }
                        }
                      }
                    }
                    
                    // 检查关联学员字段 - 手动添加的记录通常没有关联学员
                    const hasRelatedStudent = recordFields['关联学员'] && Array.isArray(recordFields['关联学员']) && recordFields['关联学员'].length > 0;
                    const hasNoStudent = !hasRelatedStudent;
                    
                    // 输出所有记录字段，方便调试
                    console.log(`📋 完整记录字段: ${JSON.stringify(recordFields, null, 2)}`);
                    
                    console.log(`🔍 检查条件 - 手动添加: ${isManualAdd}, 签到情况为补课: ${isMakeup}, 关联学员为空: ${hasNoStudent}`);
                    
                    // 改进条件判断，确保手动添加的记录能够被处理
                    if (isManualAdd) {
                      // 如果签到情况为补课，或者没有明确的签到情况（手动添加时可能未设置）
                      if (isMakeup || !recordFields['签到情况'] || recordFields['签到情况'] === '') {
                        console.log('✅ 记录符合条件，开始处理...');
                      
                        // 获取学员姓名
                        const studentName = recordFields['姓名'];
                        if (!studentName) {
                          console.error('❌ 记录中未找到学员姓名，无法处理');
                          continue;
                        }
                      
                        console.log(`📝 学员姓名: ${studentName}`);
                      
                        // 调用base-operations.js中的getStudentIdByName函数查找学员ID
                        const { getStudentIdByName, updateBaseRecord, deleteBaseRecord, getBaseRecord } = require('./src/base-operations');
                        const studentId = await getStudentIdByName(client, studentName);
                      
                        if (studentId) {
                          console.log(`✅ 找到学员 ${studentName} 的ID: ${studentId}`);
                          
                          // 更新记录的关联学员字段
                          const updateData = {
                            '关联学员': [studentId]
                          };
                          const updateResult = await updateBaseRecord(client, checkInConfig, recordId, updateData);
                          if (updateResult) {
                            console.log(`✅ 成功更新学员 ${studentName} 的关联学员记录`);
                          
                            // 发送补课签到成功通知
                            const config = require('./config');
                            const chatId = config.feishu?.chatId;
                            if (chatId) {
                              try {
                                // 构建通知卡片
                                const successCard = {
                                  "config": {
                                    "wide_screen_mode": true
                                  },
                                  "elements": [
                                    {
                                      "tag": "div",
                                      "text": {
                                        "content": `学员  ${studentName}  补课签到成功\n\n- 签到状态: 补课\n- 操作时间: ${new Date().toLocaleString('zh-CN')}`,
                                        "tag": "lark_md"
                                      }
                                    }
                                  ],
                                  "header": {
                                    "template": "green",
                                    "title": {
                                      "content": "补课签到成功",
                                      "tag": "lark_md"
                                    }
                                  }
                                };
                                
                                // 发送通知
                                const sendResult = await client.im.message.create({
                                  params: {
                                    receive_id_type: 'chat_id',
                                  },
                                  data: {
                                    receive_id: chatId,
                                    msg_type: 'interactive',
                                    content: JSON.stringify(successCard),
                                  },
                                });
                                console.log(`✅ 成功发送补课签到成功通知，消息ID: ${sendResult.data?.message_id}`);
                              } catch (sendError) {
                                console.error('❌ 发送补课签到成功通知失败:', sendError.message);
                              }
                            }
                            
                            // 获取当前记录的课程ID，用于查找课程快照
                            const record = await getBaseRecord(client, checkInConfig, recordId);
                            
                            if (record && record.fields) {
                              console.log(`📋 记录字段列表: ${Object.keys(record.fields).join(', ')}`);
                              
                              // 从备注字段获取课程ID（由添加学员表单传入）
                              let courseRecordId = record.fields['备注'] || 
                                                 record.fields['remark'] ||
                                                 record.fields['record_id'] || 
                                                 record.fields['课程ID'] || 
                                                 record.fields['课程id'] || 
                                                 record.fields['recordId'] || 
                                                 record.fields['RecordId'];
                              
                              console.log(`📋 从多个字段尝试获取课程ID，最终获取到: ${courseRecordId}`);
                              
                              if (courseRecordId) {
                                // 从缓存中获取课程快照
                                const { signCache } = require('./src/cache');
                                const cacheKey = `${courseRecordId}_snapshot`;
                                let courseSnapshot = signCache.get(cacheKey);
                                
                                if (courseSnapshot) {
                                  console.log(`✅ 找到课程快照 ${cacheKey}，包含 ${courseSnapshot.students.length} 名学员`);
                                  
                                  // 检查学员是否已经在快照中
                                  const isAlreadyInSnapshot = courseSnapshot.students.some(student => 
                                    student.id === studentId || student.name.trim() === studentName.trim()
                                  );
                                  
                                  if (!isAlreadyInSnapshot) {
                                    // 将学员添加到快照的students列表，标记为补课人员
                                    courseSnapshot.students.push({
                                      id: studentId,
                                      name: studentName,
                                      isMakeup: true
                                    });
                                    
                                    // 更新缓存中的课程快照
                                    signCache.set(cacheKey, courseSnapshot);
                                    console.log(`✅ 成功将学员 ${studentName} 添加到课程快照中`);
                                    console.log(`📋 更新后快照中的学员数量: ${courseSnapshot.students.length}`);
                                  } else {
                                    console.log(`⚠️  学员 ${studentName} 已在课程快照中，跳过添加`);
                                  }
                                } else {
                                  console.log(`⚠️  未找到课程快照 ${cacheKey}，创建新的课程快照`);
                                  
                                  // 创建新的课程快照
                                  const newCourseSnapshot = {
                                    recordId: courseRecordId,
                                    students: [
                                      {
                                        id: studentId,
                                        name: studentName,
                                        isMakeup: true
                                      }
                                    ]
                                  };
                                  
                                  // 保存新的课程快照到缓存
                                  signCache.set(cacheKey, newCourseSnapshot);
                                  console.log(`✅ 成功创建新课程快照并添加学员 ${studentName}`);
                                }
                              } else {
                                console.log(`❌ 无法从签到记录中获取课程ID`);
                              }
                            }
                          } else {
                            console.error(`❌ 更新学员 ${studentName} 的关联学员记录失败`);
                          }
                        } else {
                          console.log(`❌ 未找到学员 ${studentName} 的ID，准备删除记录并发送通知`);
                          
                          // 删除记录
                          const deleteResult = await deleteBaseRecord(client, checkInConfig, recordId);
                          if (deleteResult) {
                            console.log(`✅ 成功删除学员 ${studentName} 的签到记录`);
                            
                            // 发送群聊消息，提示学员信息不在信息库中
                            // 直接使用客户端的im.message.create方法发送消息
                            const notificationCard = {
                              "config": {
                                "wide_screen_mode": true
                              },
                              "elements": [
                                {
                                  "tag": "div",
                                  "text": {
                                    "content": `学员 ${studentName} 签到失败\n\n该学员信息不在信息库中，请您先添加学员\n或检查学员姓名是否有误`,
                                    "tag": "lark_md"
                                  }
                                },
                                {
                                  "actions": [
                                    {
                                      "tag": "button",
                                      "text": {
                                        "content": "添加学员",
                                        "tag": "lark_md"
                                      },
                                      "type": "primary",
                                      "url": `https://rzg4gvjb2u.feishu.cn/share/base/form/shrcnssRSVtnNh7nKeK1yxv0Ztb?prefill_姓名=${encodeURIComponent(studentName)}`
                                    }
                                  ],
                                  "tag": "action"
                                }
                              ],
                              "header": {
                                "template": "red",
                                "title": {
                                  "content": "学员签到失败通知",
                                  "tag": "lark_md"
                                }
                              }
                            };
                            
                            // 正确获取配置对象，不使用对象解构
                            const config = require('./config');
                            // 使用正确的字段名 chatId，而不是 groupChatId
                            const chatId = config.feishu?.chatId;
                            if (chatId) {
                              try {
                                // 直接使用客户端发送消息
                                const sendResult = await client.im.message.create({
                                  params: {
                                    receive_id_type: 'chat_id',
                                  },
                                  data: {
                                    receive_id: chatId,
                                    msg_type: 'interactive',
                                    content: JSON.stringify(notificationCard),
                                  },
                                });
                                console.log(`✅ 成功发送学员 ${studentName} 签到失败通知，消息ID: ${sendResult.data?.message_id}`);
                              } catch (sendError) {
                                console.error('❌ 发送群聊消息失败:', sendError.message);
                                if (sendError.response) {
                                  console.error(`📋 错误响应: ${sendError.response.data.msg || '未知错误'}`);
                                }
                              }
                            } else {
                              console.error('❌ 配置中未找到群聊ID，无法发送通知');
                            }
                          } else {
                            console.error(`❌ 删除学员 ${studentName} 的签到记录失败`);
                          }
                        }
                      } else {
                        console.log('⚠️  签到情况不符合条件，跳过处理');
                      }
                    } else {
                      console.log('⚠️  记录不符合条件，跳过处理');
                    }
                    
                    const actionEndTime = Date.now();
                    console.log(`✅ 动作处理完成，耗时: ${actionEndTime - actionStartTime}ms`);
                  }
                }
              } 
              else {
                console.log('⚠️  这不是排课管理或签到记录表格的变更事件，跳过处理');
              }
              
              const endTime = Date.now();
              console.log(`✅ 多维表格记录变更事件处理完成，耗时: ${endTime - startTime}ms`);
            } catch (error) {
              const endTime = Date.now();
              console.error(`❌ 多维表格记录变更事件处理失败: ${error.message}，耗时: ${endTime - startTime}ms`);
            }
          });
        },
        
        'drive.file.bitable_field_changed_v1': async (eventData) => {
          const startTime = Date.now();
          console.log(`\n🔔 收到多维表格字段变更事件，时间: ${new Date().toISOString()}`);
          
          // 异步处理，放入队列
          ioQueue.add(async () => {
            try {
              console.log('📋 事件类型:', eventData.header?.event_type);
              
              // 获取事件相关的表格信息
              const fileToken = eventData.file_token; // 多维表格ID
              const tableId = eventData.table_id; // 表格ID
              
              // 获取排课管理表格配置
              const scheduleConfig = getTableConfigByName('排课管理');
              
              // 判断是否是排课管理表格的变更事件
              if (fileToken === scheduleConfig.baseId && tableId === scheduleConfig.tableId) {
                console.log('✅ 这是排课管理表格的变更事件，开始处理...');
                
                const changedFieldName = eventData.event?.field?.name;
                
                // 检查是否是时间字段更新
                if (changedFieldName === scheduleConfig.timeFieldName || changedFieldName === scheduleConfig.endTimeFieldName) {
                  console.log(`✅ 检测到排课管理表格的 ${changedFieldName} 字段更新`);
                  
                  const recordId = eventData.event?.record?.record_id;
                  if (recordId) {
                    console.log(`📝 变更的记录ID: ${recordId}`);
                    // 直接传递表格配置，避免遍历所有表格
                    await updateRecordTimer(client, recordId, scheduleConfig);
                  } else {
                    console.error('❌ 事件数据中未找到记录ID');

                    console.log('\n🔍 无法获取记录ID，回退到重新检查所有记录...');
                    // 使用Promise.race添加超时机制
                    await Promise.race([
                      checkBaseRecords(client),
                      new Promise((_, reject) => setTimeout(() => reject(new Error('checkBaseRecords超时')), 30000))
                    ]);
                  }
                } else {
                  console.log(`⚠️  检测到排课管理表格的其他字段更新，跳过处理: ${changedFieldName}`);
                }
              } else {
                console.log('⚠️  这不是排课管理表格的变更事件，跳过处理');
              }
              
              const endTime = Date.now();
              console.log(`✅ 多维表格字段变更事件处理完成，耗时: ${endTime - startTime}ms`);
            } catch (error) {
              console.error(`❌ 多维表格字段变更事件处理失败:`, error.message);
            }
          });
        },
        
        // 监听卡片按钮回调事件（支持两种事件类型）
        'interactive.message.callback_v1': async (eventData) => {
          const startTime = Date.now();
          console.log(`\n🔔 收到卡片按钮回调事件v1，时间: ${new Date().toISOString()}`);
          
          // 异步处理，避免阻塞事件循环
          return await new Promise((resolve) => {
            setTimeout(async () => {
              try {
                const result = await handleCardCallback(client, eventData);
                const endTime = Date.now();
                console.log(`✅ 卡片按钮回调事件处理完成，耗时: ${endTime - startTime}ms`);
                resolve(result);
              } catch (error) {
                console.error(`❌ 卡片按钮回调事件处理失败:`, error.message);
                resolve({ code: 0, msg: 'success' });
              }
            }, 0);
          });
        },
        
        // 监听卡片动作触发事件
        'card.action.trigger': async (eventData) => {
          const startTime = Date.now();
          console.log(`\n🔔 收到卡片动作触发事件card.action.trigger，时间: ${new Date().toISOString()}`);
          
          // 异步处理，避免阻塞事件循环
          return await new Promise((resolve) => {
            setTimeout(async () => {
              try {
                const result = await handleCardActionTrigger(client, eventData);
                const endTime = Date.now();
                console.log(`✅ 卡片动作触发事件处理完成，耗时: ${endTime - startTime}ms`);
                resolve(result);
              } catch (error) {
                console.error(`❌ 卡片动作触发事件处理失败:`, error.message);
                resolve({ code: 0, msg: 'success' });
              }
            }, 0);
          });
        }
      })
    });
    
    // 启动时检查一次多维表格记录（放入队列）
    ioQueue.add(() => checkBaseRecords(client));
    
    // 每隔一段时间检查一次多维表格记录，确保没有遗漏
    setInterval(() => {
      ioQueue.add(() => checkBaseRecords(client));
    }, 60 * 60 * 1000); // 每60分钟检查一次
    
    console.log('✅ WebSocket 长连接已启动');
    
  } catch (error) {
    console.error('❌ 启动 WebSocket 失败:', error.message);
    if (error.response) {
      console.error('📋 错误响应:', error.response.data);
    }
    process.exit(1);
  }
}

// 启动应用
startWebSocket();