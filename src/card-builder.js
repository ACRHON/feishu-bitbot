const { logger } = require('./utils');

/**
 * 保存消息ID和对应的卡片内容，用于后续更新卡片
 */
exports.messageCardMap = new Map();

/**
 * 保存recordId和消息ID的映射关系
 */
exports.recordMessageMap = new Map();

/**
 * 处理学员信息，获取学员ID和名称列表
 * @param {any} studentsField - 学员字段数据
 * @returns {Array} 学员列表
 */
exports.processStudents = function (studentsField) {
  let students = [];
  if (studentsField) {
    if (Array.isArray(studentsField)) {
      // 数组类型，处理每个学员对象
      for (const item of studentsField) {
        if (typeof item === 'object') {
          if (item.text_arr && item.record_ids) {
            // 处理关联记录类型，text_arr包含学员姓名，record_ids包含对应的学员ID
            for (let i = 0; i < item.text_arr.length; i++) {
              const studentName = item.text_arr[i];
              const studentId = item.record_ids[i] || '';
              if (studentName && studentName.trim()) {
                students.push({
                  id: studentId,
                  name: studentName.trim()
                });
              }
            }
          } else if (item.text) {
            // 处理文本类型，支持多种分隔符
            const studentNames = item.text
              .replace(/[\n\r]/g, '')
              .split(/[,，;；、]/)
              .map(s => s.trim())
              .filter(s => s);
            students = students.concat(studentNames.map(name => ({
              id: '',
              name: name
            })));
          }
        } else if (typeof item === 'string') {
          students.push({
            id: '',
            name: item.trim()
          });
        }
      }
    } else if (typeof studentsField === 'object') {
      // 单个对象类型
      if (studentsField.text_arr && studentsField.record_ids) {
        // 处理关联记录类型，text_arr包含学员姓名，record_ids包含对应的学员ID
        for (let i = 0; i < studentsField.text_arr.length; i++) {
          const studentName = studentsField.text_arr[i];
          const studentId = studentsField.record_ids[i] || '';
          if (studentName && studentName.trim()) {
            students.push({
              id: studentId,
              name: studentName.trim()
            });
          }
        }
      } else if (studentsField.text) {
        // 处理文本类型，支持多种分隔符
        const studentNames = studentsField.text
          .replace(/[\n\r]/g, '')
          .split(/[,，;；、]/)
          .map(s => s.trim())
          .filter(s => s);
        students = studentNames.map(name => ({
          id: '',
          name: name
        }));
      } else {
        // 其他对象类型，使用processField处理
        students = [{
          id: studentsField.id || studentsField.record_id || '',
          name: studentsField.name || studentsField.text || ''
        }];
      }
    } else if (typeof studentsField === 'string') {
      // 字符串格式学员，支持多种分隔符
      const studentNames = studentsField
        .replace(/[\n\r]/g, '')
        .split(/[,，;；、]/)
        .map(s => s.trim())
        .filter(s => s);
      students = studentNames.map(name => ({
        id: '',
        name: name
      }));
    }
  }
  return students;
};

/**
 * 创建学员行元素
 * @param {object} student - 学员对象
 * @param {string} recordId - 记录ID
 * @param {string} campusName - 校区名称
 * @param {string} className - 课程名称
 * @param {string} teacher - 老师名称
 * @returns {object} 学员行元素
 */
exports.createStudentRow = function (student, recordId, campusName, className, teacher) {
  if (student.name.trim()) {
    // 生成按钮ID，确保长度不超过限制
    const shortStudentId = student.id.substring(0, 8);
    const shortRecordId = recordId.substring(0, 8);
    
    return {
      "tag": "column_set",
      "flex_mode": "trisect",
      "horizontal_spacing": "8px",
      "horizontal_align": "left",
      "columns": [
          {
              "tag": "column",
              "width": "weighted",
              "elements": [
                  {
                      "tag": "div",
                      "text": {
                          "tag": "plain_text",
                          "content": student.name.trim(),
                          "text_size": "normal_v2",
                          "text_align": "center",
                          "text_color": "default"
                      },
                      "icon": {
                          "tag": "standard_icon",
                          "token": "todo_colorful",
                          "color": "grey"
                      },
                      "margin": "0px 0px 0px 0px"
                  }
              ],
              "vertical_spacing": "8px",
              "horizontal_align": "left",
              "vertical_align": "top",
              "weight": 2
          },
          {
              "tag": "column",
              "width": "weighted",
              "elements": [
                  {
                      "tag": "button",
                      "element_id": `sign_in_${shortStudentId}_${shortRecordId}`,
                      "text": {
                          "tag": "plain_text",
                          "content": "签到"
                      },
                      "type": "primary",
                      "width": "default",
                      "size": "small",
                      "margin": "4px 0px 4px 0px",
                      "disabled": false,
                    "behaviors": [
                      {
                        "type": "callback",
                        "value": {
                          "action": "sign_in",
                          "student_id": String(student.id),
                          "student_name": student.name.trim(),
                          "record_id": String(recordId),
                          "campus_name": campusName,
                          "course_name": className,
                          "teacher": teacher
                        }
                      }
                    ]
                  }
              ],
              "vertical_spacing": "8px",
              "horizontal_align": "left",
              "vertical_align": "top",
              "weight": 1
          },
          {
              "tag": "column",
              "width": "weighted",
              "elements": [
                  {
                      "tag": "button",
                      "element_id": `ask_for_leave_${shortStudentId}_${shortRecordId}`,
                      "text": {
                          "tag": "plain_text",
                          "content": "请假"
                      },
                      "type": "danger",
                      "width": "default",
                      "size": "small",
                      "margin": "4px 0px 4px 0px",
                      "disabled": false,
                    "behaviors": [
                        {
                          "type": "callback",
                          "value": {
                            "action": "ask_for_leave",
                            "student_id": String(student.id),
                            "student_name": student.name.trim(),
                            "record_id": String(recordId),
                            "campus_name": campusName,
                            "course_name": className,
                            "teacher": teacher
                          }
                        }
                      ]
                  }
              ],
              "vertical_spacing": "8px",
              "horizontal_align": "left",
              "vertical_align": "top",
              "weight": 1
          }
      ],
      "margin": "0px 0px 0px 0px"
    };
  }
  return null;
};

/**
 * 根据课程名称设置卡片颜色
 * @param {string} className - 课程名称
 * @returns {string} 卡片颜色模板
 */
exports.getHeaderTemplateByCourse = function (className) {
  const courseNameLower = className.toLowerCase();
  if (courseNameLower.includes('硬笔')) {
      return 'blue';
  } else if (courseNameLower.includes('毛笔')) {
      return 'orange';
  } else if (courseNameLower.includes('美术')) {
      return 'red';
  }
  return 'blue';
};

/**
 * 构建详细的消息卡片
 * @param {object} record - 记录对象
 * @param {string} recordId - 记录ID
 * @param {string} className - 课程名称
 * @param {string} campusName - 校区名称
 * @param {string} teacher - 老师名称
 * @param {Array} students - 学员列表
 * @param {string} timeRange - 时间段
 * @returns {object} 消息卡片JSON
 */
exports.buildCardJson = function (record, recordId, className, campusName, teacher, students, timeRange) {
  // 创建学员行数组
  const studentRows = [];
  for (const student of students) {
    const row = exports.createStudentRow(student, recordId, campusName, className, teacher);
    if (row) {
      studentRows.push(row);
    }
  }
  
  // 根据课程名称设置卡片颜色
  const headerTemplate = exports.getHeaderTemplateByCourse(className);
  
  // 使用用户提供的完整模板构建卡片
  return {
      "schema": "2.0",
      "config": {
          "update_multi": true,
          "style": {
              "text_size": {
                  "normal_v2": {
                      "default": "normal",
                      "pc": "normal",
                      "mobile": "heading"
                  }
              }
          }
      },
      "body": {
          "direction": "vertical",
          "elements": [
              {
                  "tag": "markdown",
                  "content": `🎯 本节课开始啦！\n请${teacher}做好课堂准备哦~`,
                  "text_align": "left",
                  "text_size": "normal",
                  "margin": "0px 0px 0px 0px"
              },
              {
                  "tag": "column_set",
                  "flex_mode": "stretch",
                  "horizontal_spacing": "8px",
                  "horizontal_align": "left",
                  "columns": [
                      {
                          "tag": "column",
                          "width": "weighted",
                          "elements": [
                              {
                                  "tag": "markdown",
                                  "content": `🏫 校区名称：${campusName}`,
                                  "text_align": "left",
                                  "text_size": "normal",
                                  "margin": "0px 0px 0px 0px"
                              }
                          ],
                          "vertical_spacing": "8px",
                          "horizontal_align": "left",
                          "vertical_align": "top",
                          "weight": 1
                      },
                      {
                          "tag": "column",
                          "width": "weighted",
                          "elements": [
                              {
                                  "tag": "markdown",
                                  "content": `📚 课程名称：${className}    `,
                                  "text_align": "left",
                                  "text_size": "normal",
                                  "margin": "0px 0px 0px 0px"
                              }
                          ],
                          "vertical_spacing": "8px",
                          "horizontal_align": "left",
                          "vertical_align": "top",
                          "weight": 1
                      }
                  ],
                  "margin": "0px 0px 0px 0px"
              },
              {
                  "tag": "column_set",
                  "flex_mode": "stretch",
                  "horizontal_spacing": "8px",
                  "horizontal_align": "left",
                  "columns": [
                      {
                          "tag": "column",
                          "width": "weighted",
                          "elements": [
                              {
                                  "tag": "markdown",
                                  "content": `👨‍🎓 上课老师：${teacher}`,
                                  "text_align": "left",
                                  "text_size": "normal",
                                  "margin": "0px 0px 0px 0px"
                              }
                          ],
                          "vertical_spacing": "8px",
                          "horizontal_align": "left",
                          "vertical_align": "top",
                          "weight": 1
                      },
                      {
                          "tag": "column",
                          "width": "weighted",
                          "elements": [
                              {
                                  "tag": "markdown",
                                  "content": `⏰ 上课时间：${timeRange}`,
                                  "text_align": "left",
                                  "text_size": "normal",
                                  "margin": "0px 0px 0px 0px"
                              }
                          ],
                          "vertical_spacing": "8px",
                          "horizontal_align": "left",
                          "vertical_align": "top",
                          "weight": 1
                      }
                  ],
                  "margin": "0px 0px 0px 0px"
              },
              {
                  "tag": "hr",
                  "margin": "0px 0px 0px 0px"
              },
              {
                  "tag": "markdown",
                  "content": `👨‍🎓 应到学员：${students.length} 人`,
                  "text_align": "left",
                  "text_size": "normal",
                  "margin": "0px 0px 0px 0px"
              },
              // 添加所有学员行
              ...studentRows,
              {
                  "tag": "column_set",
                  "flex_mode": "flow",
                  "horizontal_spacing": "8px",
                  "horizontal_align": "left",
                  "columns": [
                      {
                          "tag": "column",
                          "width": "weighted",
                          "elements": [
                              {
                                  "tag": "button",
                                  "text": {
                                      "tag": "plain_text",
                                      "content": "一键签到"
                                  },
                                  "type": "primary",
                                  "width": "fill",
                                  "size": "small",
                                  "icon": {
                                      "tag": "standard_icon",
                                      "token": "ai-common_colorful"
                                  },
                                  "margin": "4px 0px 4px 0px",
                                  "behaviors": [
                                      {
                                          "type": "callback",
                                          "value": {
                                              "action": "one_click_sign_in",
                                              "record_id": String(recordId),
                                              "campus_name": campusName,
                                              "course_name": className,
                                              "teacher": teacher
                                          }
                                      }
                                  ]
                              }
                          ],
                          "vertical_spacing": "8px",
                          "horizontal_align": "left",
                          "vertical_align": "top",
                          "weight": 1
                      },
                      {
                          "tag": "column",
                          "width": "weighted",
                          "elements": [
                              {
                                  "tag": "button",
                                  "text": {
                                      "tag": "plain_text",
                                      "content": "补课学员"
                                  },
                                  "type": "default",
                                  "width": "fill",
                                  "size": "small",
                                  "icon": {
                                      "tag": "standard_icon",
                                      "token": "add_filled"
                                  },
                                  "behaviors": [
                                      {
                                          "type": "callback",
                                          "value": {
                                              "action": "add_makeup_student",
                                              "record_id": String(recordId),
                                              "campus_name": campusName,
                                              "course_name": className,
                                              "teacher": teacher
                                          }
                                      }
                                  ],
                                  "margin": "4px 0px 4px 0px"
                              }
                          ],
                          "vertical_spacing": "8px",
                          "horizontal_align": "left",
                          "vertical_align": "top",
                          "weight": 1
                      }
                  ],
                  "margin": "0px 0px 0px 0px"
              },
              {
                  "tag": "div",
                  "text": {
                      "tag": "plain_text",
                      "content": `本消息由教务机器人自动推送,如有疑问请联系@马老师`,
                      "text_size": "notation",
                      "text_align": "left",
                      "text_color": "grey"
                  },
                  "icon": {
                      "tag": "standard_icon",
                      "token": "robot_filled",
                      "color": "default"
                  },
                  "margin": "0px 0px 0px 0px"
              }
          ]
      },
      "header": {
          "title": {
              "tag": "plain_text",
              "content": `⏰ ${className}上课通知`
          },
          "subtitle": {
              "tag": "plain_text",
              "content": ""
          },
          "template": headerTemplate,
          "padding": "12px 16px 12px 16px"
      }
  };
};

/**
 * 更新卡片按钮状态
 * @param {object} client - Lark 客户端实例
 * @param {string} messageId - 消息ID
 * @param {string} studentName - 学员姓名
 * @param {string} action - 操作类型
 * @param {string} studentId - 学员ID
 * @param {string} recordId - 记录ID
 * @returns {boolean} 更新结果
 */
exports.updateCardButtons = async function (client, messageId, studentName, action, studentId = '', recordId = '') {
  logger.info(`
🔄 开始更新卡片按钮状态`);
  logger.info(`📝 messageId: ${messageId}`);
  logger.info(`👤 studentName: ${studentName}`);
  logger.info(`👤 studentId: ${studentId}`);
  logger.info(`📝 recordId: ${recordId}`);
  logger.info(`🎯 action: ${action}`);
  
  // 生成按钮ID，确保长度不超过限制
  const shortStudentId = studentId.substring(0, 8);
  const shortRecordId = recordId.substring(0, 8);
  
  // 确定需要更新的按钮ID和新文本
  let targetElementId, newText;
  if (action === 'sign_in') {
    targetElementId = `sign_in_${shortStudentId}_${shortRecordId}`;
    newText = '已签到';
  } else if (action === 'ask_for_leave') {
    targetElementId = `ask_for_leave_${shortStudentId}_${shortRecordId}`;
    newText = '已请假';
  } else {
    logger.warn(`⚠️  未知的操作类型: ${action}`);
    return true;
  }
  
  logger.info(`📋 目标按钮element_id: ${targetElementId}`);
  logger.info(`📋 新按钮文本: ${newText}`);
  
  try {
    // 步骤1：修改按钮的disabled属性（禁用按钮）
    logger.info(`📤 正在调用更新组件属性接口，修改disabled属性`);
    const patchResponse = await client.request({
      method: 'PATCH',
      url: `/open-apis/cardkit-v1/cards/${messageId}/elements/${targetElementId}`,
      data: {
        disabled: true
      }
    });
    
    // 检查响应结果是否成功
    if (patchResponse && patchResponse.code === 0) {
      logger.info(`✅ 成功修改按钮disabled属性`);
      logger.info(`📋 响应结果:`, JSON.stringify(patchResponse.data, null, 2));
    } else {
      // 请求失败，输出详细错误信息
      logger.error(`❌ 修改按钮disabled属性失败: ${patchResponse.msg || '未知错误'}`);
      logger.error(`📋 错误码: ${patchResponse.code || '未知'}`);
      logger.error(`📋 完整响应:`, JSON.stringify(patchResponse, null, 2));
    }
    
    // 步骤2：修改按钮的text属性（变更文本）
    logger.info(`📤 正在调用更新组件接口，修改text属性`);
    const updateResponse = await client.request({
      method: 'PUT',
      url: `/open-apis/cardkit-v1/cards/${messageId}/elements/${targetElementId}`,
      data: {
        element: {
          tag: 'button',
          text: {
            tag: 'plain_text',
            content: newText
          }
        }
      }
    });
    
    // 检查响应结果是否成功
    if (updateResponse && updateResponse.code === 0) {
      logger.info(`✅ 成功修改按钮text属性`);
      logger.info(`📋 响应结果:`, JSON.stringify(updateResponse.data, null, 2));
    } else {
      // 请求失败，输出详细错误信息
      logger.error(`❌ 修改按钮text属性失败: ${updateResponse.msg || '未知错误'}`);
      logger.error(`📋 错误码: ${updateResponse.code || '未知'}`);
      logger.error(`📋 完整响应:`, JSON.stringify(updateResponse, null, 2));
    }
    
    logger.info(`✅ 已完成学员 ${studentName} 的按钮状态更新`);
    return true;
  } catch (error) {
    logger.error(`❌ 更新卡片按钮状态失败:`, error.message);
    logger.error(`📋 错误堆栈:`, error.stack);
    if (error.response) {
      logger.error(`📋 错误响应数据:`, JSON.stringify(error.response.data, null, 2));
      logger.error(`📋 错误响应状态码:`, error.response.status);
    }
    return false;
  }
};