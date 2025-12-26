const Lark = require('@larksuiteoapi/node-sdk');
const axios = require('axios');
const config = require('../config');
const { logger } = require('./utils');
const Mustache = require('mustache');

/**
 * 卡片部件Flyweight池，用于复用按钮、学生行等重复组件
 */
const cardComponents = {
  // 按钮部件模板
  buttons: {
    signIn: {
      tag: "button",
      text: {
        tag: "plain_text",
        content: "签到"
      },
      type: "primary",
      width: "default",
      size: "small",
      margin: "4px 0px 4px 0px",
      disabled: false
    },
    leave: {
      tag: "button",
      text: {
        tag: "plain_text",
        content: "请假"
      },
      type: "danger",
      width: "default",
      size: "small",
      margin: "4px 0px 4px 0px",
      disabled: false
    },
    makeup: {
      tag: "button",
      text: {
        tag: "plain_text",
        content: "补签"
      },
      type: "primary",
      width: "default",
      size: "small",
      margin: "0px 0px 8px 0px",
      disabled: false
    },
    signInAll: {
      tag: "button",
      text: {
        tag: "plain_text",
        content: "一键签到"
      },
      type: "primary",
      width: "fill",
      size: "small",
      margin: "4px 0px 4px 0px",
      disabled: false
    }
  },
  
  // 学生行部件模板
  studentRow: {
    tag: "column_set",
    flex_mode: "flow",
    horizontal_spacing: "8px",
    horizontal_align: "left",
    columns: [
      {
        tag: "column",
        width: "weighted",
        elements: [
          {
            tag: "div",
            text: {
              tag: "plain_text",
              content: "",
              text_size: "normal",
              text_align: "center",
              text_color: "default"
            },
            icon: {
              tag: "standard_icon",
              token: "todo_colorful",
              color: "grey"
            },
            margin: "0px 0px 0px 0px"
          }
        ],
        vertical_spacing: "8px",
        horizontal_align: "left",
        vertical_align: "top",
        weight: 2
      },
      {
        tag: "column",
        width: "weighted",
        elements: [],
        vertical_spacing: "8px",
        horizontal_align: "left",
        vertical_align: "top",
        weight: 1
      },
      {
        tag: "column",
        width: "weighted",
        elements: [],
        vertical_spacing: "8px",
        horizontal_align: "left",
        vertical_align: "top",
        weight: 1
      }
    ],
    margin: "0px 0px 0px 0px"
  }
};

/**
 * 卡片部件工厂，实现Flyweight模式
 */
class CardComponentFactory {
  constructor() {
    this.components = cardComponents;
    this.instances = new Map(); // 缓存已创建的组件实例
  }
  
  /**
   * 获取按钮部件
   * @param {string} type - 按钮类型
   * @param {object} overrides - 覆盖属性
   * @returns {object} 按钮部件实例
   */
  getButton(type, overrides = {}) {
    const key = `button_${type}_${JSON.stringify(overrides)}`;
    
    if (this.instances.has(key)) {
      return this.instances.get(key);
    }
    
    const buttonTemplate = this.components.buttons[type] || this.components.buttons.signIn;
    const button = { ...buttonTemplate, ...overrides };
    
    this.instances.set(key, button);
    return button;
  }
  
  /**
   * 获取学生行部件
   * @param {object} student - 学生信息
   * @param {string} recordId - 记录ID
   * @param {string} campusName - 校区名称
   * @param {string} className - 课程名称
   * @param {string} teacher - 老师名称
   * @returns {object} 学生行部件实例
   */
  getStudentRow(student, recordId, campusName, className, teacher) {
    const studentKey = `student_row_${student.id || student.name}`;
    
    if (this.instances.has(studentKey)) {
      return this.instances.get(studentKey);
    }
    
    // 生成按钮ID，确保长度不超过20个字符
    const shortStudentId = student.id.substring(0, 12);
    const signInElementId = `${shortStudentId}_sign`;
    const leaveElementId = `${shortStudentId}_leave`;
    
    // 获取学生行模板
    const studentRowTemplate = { ...this.components.studentRow };
    
    // 设置学生名称
    studentRowTemplate.columns[0].elements[0].text.content = student.name.trim();
    
    // 添加签到按钮
    const signInButton = this.getButton('signIn', {
      element_id: signInElementId,
      behaviors: [{
        type: "callback",
        value: {
          action: "sign_in",
          student_id: String(student.id),
          student_name: student.name.trim(),
          record_id: String(recordId),
          campus_name: campusName,
          course_name: className,
          class_name: courseName,
          teacher: teacher,
          sign_in_id: signInElementId,
          leave_id: leaveElementId
        }
      }]
    });
    studentRowTemplate.columns[1].elements.push(signInButton);
    
    // 添加请假按钮
    const leaveButton = this.getButton('leave', {
      element_id: leaveElementId,
      behaviors: [{
        type: "callback",
        value: {
          action: "leave",
          student_id: String(student.id),
          student_name: student.name.trim(),
          record_id: String(recordId),
          campus_name: campusName,
          course_name: className,
          class_name: courseName,
          teacher: teacher,
          sign_in_id: signInElementId,
          leave_id: leaveElementId
        }
      }]
    });
    studentRowTemplate.columns[2].elements.push(leaveButton);
    
    this.instances.set(studentKey, studentRowTemplate);
    return studentRowTemplate;
  }
  
  /**
   * 清空组件实例缓存
   */
  clearCache() {
    this.instances.clear();
  }
  
  /**
   * 获取缓存统计信息
   * @returns {object} 缓存统计信息
   */
  getStats() {
    return {
      buttonTemplates: Object.keys(this.components.buttons).length,
      cachedInstances: this.instances.size
    };
  }
}

// 创建组件工厂单例
const cardComponentFactory = new CardComponentFactory();

/**
 * 卡片模板缓存，实现Flyweight模式
 */
const cardTemplates = {
  // 课程提醒卡片模板
  classReminder: {
    config: {
      wide_screen_mode: true,
      enable_forward: true
    },
    header: {
      template: 'blue',
      title: {
        tag: 'plain_text',
        content: '{{title}}'
      }
    },
    elements: [
      {
        tag: 'div',
        text: {
          tag: 'lark_md',
          content: '### {{campusName}} {{className}} {{courseName}}\n**上课时间**: {{timeRange}}\n**老师**: {{teacher}}\n**助教**: {{assistantTeacher}}'
        }
      },
      {
        tag: 'hr'
      },
      {
        tag: 'div',
        text: {
          tag: 'lark_md',
          content: '### 学员列表'
        }
      },
      {
        tag: 'div',
        text: {
          tag: 'lark_md',
          content: '{{studentList}}'
        }
      },
      {
        tag: 'div',
        fields: [
          {
            is_short: true,
            text: {
              tag: 'lark_md',
              content: '**总人数**: {{totalStudents}}'
            }
          },
          {
            is_short: true,
            text: {
              tag: 'lark_md',
              content: '**已签到**: 0'
            }
          },
          {
            is_short: true,
            text: {
              tag: 'lark_md',
              content: '**已请假**: 0'
            }
          },
          {
            is_short: true,
            text: {
              tag: 'lark_md',
              content: '**缺勤**: 0'
            }
          }
        ]
      },
      {
        tag: 'action',
        actions: [
          {
            tag: 'button',
            text: {
              tag: 'plain_text',
              content: '一键签到'
            },
            type: 'primary',
            element_id: 'sign_in_all_btn',
            behaviors: [
              {
                type: 'callback',
                value: {
                  action: 'sign_in_all',
                  record_id: '{{recordId}}',
                  student_count: '{{totalStudents}}'
                }
              }
            ]
          }
        ]
      }
    ]
  },
  // 汇总卡片模板
  summary: {
    config: {
      wide_screen_mode: true,
      enable_forward: true
    },
    header: {
      template: 'green',
      title: {
        tag: 'plain_text',
        content: '{{title}}'
      }
    },
    elements: [
      {
        tag: 'div',
        text: {
          tag: 'lark_md',
          content: '### {{campusName}} {{className}} {{courseName}}\n**上课时间**: {{timeRange}}\n**老师**: {{teacher}}\n**助教**: {{assistantTeacher}}'
        }
      },
      {
        tag: 'hr'
      },
      {
        tag: 'div',
        text: {
          tag: 'lark_md',
          content: '### 学员签到情况汇总'
        }
      },
      {
        tag: 'div',
        fields: [
          {
            is_short: true,
            text: {
              tag: 'lark_md',
              content: '**总人数**: {{totalStudents}}'
            }
          },
          {
            is_short: true,
            text: {
              tag: 'lark_md',
              content: '**已签到**: {{signedCount}}'
            }
          },
          {
            is_short: true,
            text: {
              tag: 'lark_md',
              content: '**已请假**: {{leavedCount}}'
            }
          },
          {
            is_short: true,
            text: {
              tag: 'lark_md',
              content: '**缺勤**: {{absentCount}}'
            }
          }
        ]
      },
      {
        tag: 'div',
        text: {
          tag: 'lark_md',
          content: '{{studentSummary}}'
        }
      }
    ]
  }
};

/**
 * 卡片模板工厂，实现Flyweight模式
 */
class CardTemplateFactory {
  constructor() {
    this.templates = cardTemplates;
  }
  
  /**
   * 获取卡片模板
   * @param {string} type - 模板类型
   * @returns {object} 卡片模板
   */
  getTemplate(type) {
    return this.templates[type] || this.templates.classReminder;
  }
  
  /**
   * 使用模板和数据渲染卡片
   * @param {string} type - 模板类型
   * @param {object} data - 渲染数据
   * @returns {object} 渲染后的卡片
   */
  render(type, data) {
    const template = this.getTemplate(type);
    // 使用Mustache渲染模板
    const renderedCard = JSON.parse(Mustache.render(JSON.stringify(template), data));
    return renderedCard;
  }
}

// 创建模板工厂单例
const cardTemplateFactory = new CardTemplateFactory();

/**
 * 保存消息ID和对应的卡片内容，用于后续更新卡片
 */
exports.messageCardMap = new Map();

/**
 * 保存recordId和消息ID的映射关系
 */
exports.recordMessageMap = new Map();

/**
 * 保存学生ID和名字的映射关系
 */
exports.studentIdNameMap = new Map();

/**
 * 组件更新序列号计数器
 */
exports.sequenceCounter = 1;

/**
 * 获取飞书租户访问令牌
 * @returns {Promise<string>} 租户访问令牌
 */
exports.getTenantAccessToken = async function () {
  try {
    const response = await axios.post('https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal', {
      app_id: config.feishu.appId,
      app_secret: config.feishu.appSecret
    }, {
      headers: {
        'Content-Type': 'application/json; charset=utf-8'
      }
    });
    return response.data.tenant_access_token;
  } catch (error) {
    console.error('获取tenant_access_token失败:', error);
    console.error('错误详情:', error.response?.data);
    throw error;
  }
};

/**
 * 创建飞书卡片实体
 * @param {object} cardData - 卡片数据
 * @returns {Promise<string>} 卡片实体ID
 */
exports.createCardEntity = async function (cardData) {
  try {
    console.log('开始创建卡片实体...');
    
    // 使用cardkit API创建卡片实体
    const tenantAccessToken = await exports.getTenantAccessToken();
    const response = await axios.post('https://open.feishu.cn/open-apis/cardkit/v1/cards', {
      type: 'card_json',
      data: JSON.stringify(cardData)
    }, {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Authorization': `Bearer ${tenantAccessToken}`
      }
    });


    
    console.log('[Card] createCardEntity response', JSON.stringify(response.data, null, 2));
    
    const cardId = response.data.data?.card_id;
    if (!cardId) {
      throw new Error(`创建卡片实体失败，未返回card_id`);
    }
    
    console.log('卡片实体创建成功，card_id:', cardId);
    return cardId;
  } catch (error) {
    console.error('创建卡片实体失败:', error);
    console.error('错误详情:', error.response?.data);
    throw error;
  }
};

/**
 * 发送卡片消息
 * @param {object} client - Lark 客户端实例
 * @param {string|object} cardId - 卡片ID或卡片JSON对象
 * @param {Array} students - 学员列表
 * @param {string} recordId - 记录ID
 * @param {string} campusName - 校区名称
 * @param {string} className - 课程大类名称
 * @param {string} courseName - 课程名称
 * @param {string} teacher - 老师姓名
 * @param {string} assistantTeacher - 助教老师姓名
 * @returns {Promise<string>} 消息ID
 */
exports.sendCardMessage = async function (client, cardId, students = [], recordId = '', campusName = '', className = '', courseName = '', teacher = '', assistantTeacher = '') {
  try {
    // 如果cardId是一个对象，说明是直接传入的卡片JSON，需要先创建卡片实体
    if (typeof cardId === 'object') {
      console.log('📤 开始创建汇总卡片实体...');
      // 创建卡片实体
      const cardEntityId = await exports.createCardEntity(cardId);
      console.log(`✅ 汇总卡片实体创建成功，card_id: ${cardEntityId}`);
      // 使用创建的卡片实体ID发送消息
      cardId = cardEntityId;
    }
    
    // 构建卡片消息内容
    const cardContent = {
      type: "card",
      data: {
        card_id: cardId
      }
    };

    console.log('开始发送卡片消息...');
    const response = await client.im.message.create({
      params: {
        receive_id_type: 'chat_id',
      },
      data: {
        receive_id: config.feishu.chatId,
        msg_type: 'interactive',
        content: JSON.stringify(cardContent),
      },
    });

    const messageId = response.data.message_id;
    console.log(`[Card] sendCardMessage card_id=${cardId} -> message_id=${messageId}`);
    console.log('卡片消息发送成功，message_id:', messageId);
    
    // 存储完整的卡片信息，包括学员列表和记录ID等
    const cardInfo = {
      card_id: cardId
    };
    
    // 如果提供了学员列表，添加到卡片信息中
    if (students && Array.isArray(students) && students.length > 0) {
      cardInfo.students = students;
    }
    
    // 如果提供了其他信息，也添加到卡片信息中
    if (recordId) cardInfo.recordId = recordId;
    if (campusName) cardInfo.campusName = campusName;
    if (className) cardInfo.className = className; // 课程大类名称
    if (courseName) cardInfo.courseName = courseName; // 课程名称
    if (teacher) cardInfo.teacher = teacher;
    if (assistantTeacher) cardInfo.assistantTeacher = assistantTeacher;
    
    // 存储message_id和卡片信息的对应关系
    exports.messageCardMap.set(messageId, cardInfo);
    console.log('已存储message_id和卡片信息的对应关系:', messageId, '->', cardId);
    console.log('当前messageCardMap大小:', exports.messageCardMap.size);
    
    // 如果提供了recordId，保存recordId和messageId的映射
    if (recordId) {
      exports.recordMessageMap.set(recordId, messageId);
      console.log('🔗 已保存recordId和messageId映射:', recordId, '->', messageId);
      // 同时将recordId与卡片信息关联，便于后续查找
      const cardInfo = exports.messageCardMap.get(messageId);
      if (cardInfo) {
        cardInfo.recordId = recordId;
      }
    }
    
    return messageId;
  } catch (error) {
    console.error('发送卡片消息失败:', error);
    console.error('错误详情:', error.response?.data);
    throw error;
  }
};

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
    // 使用Flyweight工厂获取学生行部件
    return cardComponentFactory.getStudentRow(student, recordId, campusName, className, teacher);
  }
  return null;
};

/**
 * 导出卡片组件工厂，方便其他模块使用
 */
exports.cardComponentFactory = cardComponentFactory;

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
 * 构建上课提醒消息卡片
 * @param {object} record - 记录对象
 * @param {string} recordId - 记录ID
 * @param {string} className - 课程大类名称
 * @param {string} courseName - 课程名称
 * @param {string} campusName - 校区名称
 * @param {string} teacher - 上课老师名称
 * @param {string} assistantTeacher - 助教老师名称
 * @param {Array} students - 学员列表
 * @param {string} timeRange - 时间段
 * @returns {object} 消息卡片JSON
 */
exports.buildClassReminderCard = function (record, recordId, className, courseName, campusName, teacher, assistantTeacher, students, timeRange) {
  // 处理老师信息，最多显示前两个老师，用空格分隔，处理隐藏字符
  function processTeachers(mainTeacher, assistantTeachers) {
    // 合并所有老师
    let allTeachers = [mainTeacher];
    if (assistantTeachers) {
      allTeachers = allTeachers.concat(assistantTeachers.split(','));
    }
    
    // 过滤空值，处理隐藏字符，只保留中文字符和老师职称
    allTeachers = allTeachers.map(t => {
      // 移除所有非中文字符、数字、英文、老师职称（如"老师"、"助教"）
      return t.trim().replace(/[^\u4e00-\u9fa5a-zA-Z0-9\s老师助教]/g, '').trim();
    }).filter(t => t.length > 0);
    
    // 最多显示前两个老师，用空格分隔
    return allTeachers.slice(0, 2).join(' ');
  }
  
  // 获取处理后的老师列表
  const processedTeachers = processTeachers(teacher, assistantTeacher);
  
  // 存储学生ID和名字的映射关系
  students.forEach(student => {
    exports.studentIdNameMap.set(student.id, student.name);
  });

  // 生成学生列表元素
  const studentElements = [];
  students.forEach((student, index) => {
    // 生成符合要求的elementID，使用学生id+按钮标识，确保长度不超过20个字符
    // 截取学生id的前12个字符，加上按钮标识后总长度不超过20
    const shortStudentId = student.id.substring(0, 12);
    const signInElementId = `${shortStudentId}_sign`;
    const leaveElementId = `${shortStudentId}_leave`;
    
    studentElements.push(
      {
        "tag": "column_set",
        "flex_mode": "none",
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
                  "content": student.name,
                  "text_size": "normal_v2",
                  "text_align": "center",
                  "text_color": "default"
                },
                "icon": {
                  "tag": "standard_icon",
                  "token": "todo_colorful",
                  "color": "grey"
                },
                "margin": "4px 0px 0px 0px"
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
                "element_id": signInElementId,
                "text": {
                  "tag": "plain_text",
                  "content": "签到"
                },
                "type": "primary",
                "width": "default",
                "size": "small",
                "behaviors": [
                  {
                    "type": "callback",
                    "value": {
                      "action": "sign_in",
                      "student_id": student.id,
                      "sign_in_id": signInElementId,
                      "leave_id": leaveElementId,
                      "student_name": student.name,
                      "record_id": String(recordId),
                      "campus_name": campusName,
                      "course_name": className,
                      "class_name": courseName,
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
          },
          {
            "tag": "column",
            "width": "weighted",
            "elements": [
              {
                "tag": "button",
                "element_id": leaveElementId,
                "text": {
                  "tag": "plain_text",
                  "content": "请假"
                },
                "type": "danger",
                "width": "default",
                "size": "small",
                "behaviors": [
                  {
                    "type": "callback",
                    "value": {
                      "action": "leave",
                      "student_id": student.id,
                      "sign_in_id": signInElementId,
                      "leave_id": leaveElementId,
                      "student_name": student.name,
                      "record_id": String(recordId),
                      "campus_name": campusName,
                      "course_name": className,
                      "class_name": courseName,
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
      }
    );
  });

  // 使用与test-simple-card.js完全相同的模板构建卡片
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
    "header": {
      "title": {
        "tag": "plain_text",
        "content": "⏰" + className + "上课提醒"
      },
      "subtitle": {
        "tag": "plain_text",
        "content": ""
      },
      "template": "orange",
      "padding": "12px 16px 12px 16px"
    },
    "body": {
      "direction": "none",
      "elements": [
        {
          "tag": "markdown",
          "content": "🎯 本节课开始啦！\n请" + processedTeachers + "做好课堂准备哦~",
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
                  "content": "🏫 校区名称：" + campusName,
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
                  "content": "📚 课程名称：" + courseName + "    ",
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
                  "content": "👨‍🎓 上课老师：" + processedTeachers,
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
                  "content": "⏰ 上课时间：" + timeRange,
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
          "content": "👨‍🎓 应到学员：" + students.filter(s => !s.isMakeup).length + " 人",
          "text_align": "left",
          "text_size": "normal",
          "margin": "0px 0px 0px 0px"
        },
         {
              "tag": "div",
              "text": {
                  "tag": "plain_text",
                  "content": " 已到点签到，请假点请假，不点自动缺勤。",
                  "text_size": "notation",
                  "text_align": "left",
                  "text_color": "grey",
                  "lines": 1
              }
          },
        ...studentElements,
        {
          "tag": "hr",
          "margin": "0px 0px 0px 0px"
        },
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
                  "element_id": "sign_in_all_btn",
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
                  "confirm": {
                    "title": {
                        "tag": "plain_text",
                        "content": "确认签到"
                    },
                    "text": {
                        "tag": "plain_text",
                        "content": "点击后将为全部学员签到，操作不可撤回。是否继续？"
                    }
                  },
                  "behaviors": [
                    {
                      "type": "callback",
                      "value": {
                        "action": "sign_in_all"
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
            },
            {
              "tag": "column",
              "width": "weighted",
              "elements": [
                {
                  "tag": "button",
                  "element_id": "add_makeup_btn",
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
                              "type": "open_url",
                              "default_url": "https://rzg4gvjb2u.feishu.cn/share/base/form/shrcn9VRSmcdpGPYDXDGOdtMlOg?prefill_校区名称=" + encodeURIComponent(campusName) + "&prefill_课程=" + encodeURIComponent(className) + "&prefill_课程名称=" + encodeURIComponent(courseName || "") + "&prefill_上课老师=" + encodeURIComponent(teacher) + "&prefill_助教老师=" + encodeURIComponent(assistantTeacher) + "&prefill_备注=" + encodeURIComponent(recordId),
                              "pc_url": "",
                              "ios_url": "",
                              "android_url": ""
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
            "content": "本消息由教务机器人自动推送,如有疑问请联系@官方客服" ,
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
    }
  };
};

/**
 * 构建汇总消息卡片
 * @param {object} record - 记录对象
 * @param {string} recordId - 记录ID
 * @param {string} className - 课程大类名称
 * @param {string} courseName - 课程名称
 * @param {string} campusName - 校区名称
 * @param {string} teacher - 上课老师名称
 * @param {string} assistantTeacher - 助教老师名称
 * @param {Array} students - 学员列表
 * @param {string} timeRange - 时间段
 * @param {Array} signed - 签到记录列表
 * @param {Array} leaved - 请假记录列表
 * @param {string} messageId - 消息ID，用于从messageCardMap获取卡片信息
 * @returns {object} 消息卡片JSON
 */
exports.buildSummaryCard = function (record, recordId, className, courseName, campusName, teacher, assistantTeacher, students, timeRange, signed = [], leaved = [], messageId = '') {
  // 处理老师信息，最多显示前两个老师，用空格分隔，处理隐藏字符
  function processTeachers(mainTeacher, assistantTeachers) {
    // 合并所有老师
    let allTeachers = [mainTeacher];
    if (assistantTeachers) {
      allTeachers = allTeachers.concat(assistantTeachers.split(','));
    }
    
    // 过滤空值，处理隐藏字符，只保留中文字符、数字、英文和老师职称
    allTeachers = allTeachers.map(t => {
      // 移除所有非中文字符、数字、英文、老师职称（如"老师"、"助教"）
      return t.trim().replace(/[^\u4e00-\u9fa5a-zA-Z0-9\s老师助教]/g, '').trim();
    }).filter(t => t.length > 0);
    
    // 最多显示前两个老师，用空格分隔
    return allTeachers.slice(0, 2).join(' ');
  }
  
  // 获取处理后的老师列表
  const processedTeachers = processTeachers(teacher, assistantTeacher);
  
  // 分类学员列表
  const signedStudents = [];
  const leavedStudents = [];
  const absentStudents = [];
  
  // 尝试从messageCardMap获取卡片信息，根据学员状态分类
  let cardInfo = null;
  if (messageId) {
    cardInfo = exports.messageCardMap.get(messageId);
    console.log(`📋 从messageCardMap获取卡片信息: messageId=${messageId}, cardInfo=${cardInfo ? '找到' : '未找到'}`);
  }
  
  // 如果找到卡片信息，根据学员状态分类
  if (cardInfo && cardInfo.students && Array.isArray(cardInfo.students)) {
    console.log(`📊 从messageCardMap获取到学员列表: ${cardInfo.students.length}人`);
    
    // 根据messageCardMap中的学员状态分类
    cardInfo.students.forEach(student => {
      // 查找对应的原始学员对象，获取isMakeup标志，使用trim()处理姓名以避免空白字符问题
      const originalStudent = students.find(s => s.id === student.id || s.name.trim() === student.name.trim());
      const isMakeup = originalStudent?.isMakeup || false;
      
      if (student.signedIn || isMakeup) {
        // 签到了或者是补课人员的算已到
        signedStudents.push(student.name);
      } else if (student.askedLeave) {
        leavedStudents.push(student.name);
      } else {
        // 没有点任何状态且不是补课人员的算缺勤
        absentStudents.push(student.name);
      }
    });
  } else {
    // 否则使用原始逻辑
    console.log(`📋 未从messageCardMap获取到卡片信息，使用原始逻辑分类`);
    
    // 计算每个学员的状态
    students.forEach((student, index) => {
      // 检查学员是否签到
      const isSigned = signed.some(item => {
        // 尝试多种方式匹配学员，包括姓名和ID，使用trim()处理姓名以避免空白字符问题
        const fields = item.fields;
        return fields && (
          (fields['学员名称'] && fields['学员名称'].trim() === student.name.trim()) ||
          (fields['学员姓名'] && fields['学员姓名'].trim() === student.name.trim()) ||
          (fields['学员'] && fields['学员'].trim() === student.name.trim()) ||
          (fields['学员ID'] && fields['学员ID'] === student.id)
        );
      });
      
      // 检查学员是否请假
      const isLeaved = leaved.some(item => {
        // 尝试多种方式匹配学员，包括姓名和ID，使用trim()处理姓名以避免空白字符问题
        const fields = item.fields;
        return fields && (
          (fields['学员名称'] && fields['学员名称'].trim() === student.name.trim()) ||
          (fields['学员姓名'] && fields['学员姓名'].trim() === student.name.trim()) ||
          (fields['学员'] && fields['学员'].trim() === student.name.trim()) ||
          (fields['学员ID'] && fields['学员ID'] === student.id)
        );
      });
      
      // 分类学员
      if (isSigned || student.isMakeup) {
        // 签到了或者是补课人员的算已到
        signedStudents.push(student.name);
      } else if (isLeaved) {
        leavedStudents.push(student.name);
      } else {
        // 没有点任何状态且不是补课人员的算缺席
        absentStudents.push(student.name);
      }
    });
  }
  
  // 计算统计数据
  // 应到人数：只计算非补课人员
  const totalStudents = students.filter(s => !s.isMakeup).length;
  // 实际到课人数：包含补课人员
  const actualSignedCount = signedStudents.length;
  const actualLeavedCount = leavedStudents.length;
  const actualAbsentCount = absentStudents.length;
  // 完成率：只基于非补课人员计算
  const completionRate = totalStudents > 0 ? Math.round((actualSignedCount / totalStudents) * 100) : 0;
  
  // 生成完成率状态图标
  let completionIcon = '✅';
  if (completionRate < 60) {
    completionIcon = '❌';
  } else if (completionRate < 80) {
    completionIcon = '⚠️';
  }
  
  // 从缓存中获取缺勤记录映射
  const { signCache } = require('./cache');
  const absentRecordMap = signCache.get(`absent_record_map:${recordId}`) || new Map();
  
  // 构建学员状态元素
  const buildStudentStatusElements = (status, students, studentList) => {
    const elements = [];
    
    // 状态标题
    elements.push({
      "tag": "div",
      "text": {
        "tag": "plain_text",
        "content": status,
        "text_size": "heading",
        "text_weight": "bold"
      },
      "margin": "0px 0px 8px 0px"
    });
    
    // 学员列表
    if (students.length > 0) {
      // 对于缺勤学员，需要为每个学员添加补签按钮
      if (status.includes('缺席')) {
        students.forEach((studentName, index) => {
          // 查找对应的学员对象，使用trim()处理姓名以避免空白字符问题
          const student = studentList.find(s => s.name.trim() === studentName.trim());
          if (student) {
            // 获取缺勤记录信息
            const absentRecord = absentRecordMap.get(student.id);
            
            // 生成符合要求的elementID，只能包含字母、数字和下划线，必须以字母开头，长度不超过20个字符
                      const shortStudentId = student.id.substring(0, 12).replace(/[^a-zA-Z0-9_]/g, '');
                      const makeupElementId = `makeup_${shortStudentId}`.substring(0, 20);
                      
                      // 创建包含补签按钮的column_set
                      elements.push({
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
                                "tag": "div",
                                "text": {
                                  "tag": "plain_text",
                                  "content": studentName,
                                  "text_size": "normal"
                                },
                                "margin": "0px 0px 0px 0px"
                              }
                            ],
                            "weight": 2
                          },
                          {
                            "tag": "column",
                            "width": "fixed",
                            "elements": [
                              {
                                "tag": "button",
                                "element_id": makeupElementId,
                                "text": {
                                  "tag": "plain_text",
                                  "content": "补签"
                                },
                                "type": "primary",
                                "width": "default",
                                "size": "small",
                                "behaviors": [
                                  {
                                    "type": "callback",
                                    "value": {
                                      "action": "makeup_sign",
                                      "student_id": student.id,
                                      "student_name": studentName,
                                      "absent_record_id": absentRecord?.recordId,
                                      "absent_time": absentRecord?.addTime,
                                      "record_id": recordId,
                                      "campus_name": campusName,
                                      "course_name": className,
                                      "class_name": courseName,
                                      "teacher": teacher
                                    }
                                  }
                                ],
                                "margin": "0px 0px 8px 0px"
                              }
                            ],
                            "width": "80px"
                          }
                        ],
                        "margin": "0px 0px 8px 0px"
                      });
          } else {
            // 普通文本显示
            elements.push({
              "tag": "div",
              "text": {
                "tag": "plain_text",
                "content": studentName,
                "text_size": "normal"
              },
              "margin": "0px 0px 8px 0px"
            });
          }
        });
      } else {
        // 普通文本显示
        elements.push({
          "tag": "div",
          "text": {
            "tag": "plain_text",
            "content": students.join('　'),
            "text_size": "normal"
          },
          "margin": "0px 0px 16px 0px"
        });
      }
    } else {
      // 没有学员的情况
      elements.push({
        "tag": "div",
        "text": {
          "tag": "plain_text",
          "content": '—',
          "text_size": "normal"
        },
        "margin": "0px 0px 16px 0px"
      });
    }
    
    return elements;
  };
  
  // 使用官方推荐的JSON格式元素构建卡片内容
  const bodyElements = [
    // 课程基本信息
    {
      "tag": "div",
      "text": {
        "tag": "plain_text",
        "content": `📊 ${campusName} · ${className}`,
        "text_size": "heading",
        "text_weight": "bold"
      },
      "margin": "0px 0px 8px 0px"
    },
    {
      "tag": "div",
      "text": {
        "tag": "plain_text",
        "content": `${timeRange} 已结束 | 老师：${processedTeachers}`,
        "text_size": "normal",
        "text_color": "grey"
      },
      "margin": "0px 0px 16px 0px"
    },
    // 分割线
    {
      "tag": "hr",
      "margin": "0px 0px 16px 0px"
    },
    // 应到人数和实到人数
    {
      "tag": "div",
      "text": {
        "tag": "plain_text",
        "content": `👨‍🎓 应到学员：${totalStudents}人 ✅ 实到学员：${actualSignedCount}人`,
        "text_size": "heading",
        "text_weight": "bold"
      },
      "margin": "0px 0px 16px 0px"
    },
    // 签到状态统计
    ...buildStudentStatusElements(`✅ 已到（${actualSignedCount}人）`, signedStudents, students),
    // 请假状态统计
    ...buildStudentStatusElements(`🕒 请假（${actualLeavedCount}人）`, leavedStudents, students),
    // 缺席状态统计
    ...buildStudentStatusElements(`❌ 缺席（${actualAbsentCount}人）`, absentStudents, students)
  ];
  
  // 严格按照飞书官方文档的卡片 JSON 2.0 结构构建汇总卡片
  const cardJson = {
    "schema": "2.0",
    "config": {
      "streaming_mode": false,
      "summary": {
        "content": `${className}课程汇总`,
        "i18n_content": {
          "zh_cn": `${className}课程汇总`,
        }
      },
      "enable_forward": true,
      "update_multi": true,
      "use_custom_translation": false,
      "enable_forward_interaction": true
    },
    "header": {
      "title": {
        "tag": "plain_text",
        "content": `📊${className}课程汇总`
      },
      "template": "green",
      "padding": "12px 16px 12px 16px"
    },
    "body": {
      "direction": "none",
      "padding": "0px 16px 16px 16px",
      "vertical_spacing": "8px",
      "horizontal_align": "left",
      "elements": bodyElements
    }
  };

  // 输出汇总消息卡片创建时的 JSON 数据，方便调试（已注释，避免输出过长影响观看）
  // console.log(`\n📋 汇总卡片 JSON 数据:`);
  // console.log(JSON.stringify(cardJson, null, 2));

  return cardJson;
};

// 保持原有函数名的兼容性
exports.buildCardJson = exports.buildClassReminderCard;

/**
 * 更新飞书卡片组件属性
 * @param {string} cardId - 卡片实体ID
 * @param {string} elementId - 组件ID
 * @param {object} updates - 要更新的组件属性
 * @returns {Promise<boolean>} 更新结果
 */
exports.updateCardElement = async function (cardId, elementId, updates) {
  try {
    // 验证卡片ID有效性
    if (!cardId || cardId === 'undefined') {
      console.error(`更新组件 ${elementId} 失败: cardId无效`, cardId);
      return false;
    }
    
    console.log(`[Card] PATCH ${elementId} =>`, updates);
    console.log(`[Card] sequence=${exports.sequenceCounter - 1}`);
    
    console.log(`开始更新组件 ${elementId}...`);
    
    // 构建请求数据
    const requestData = {
      partial_element: JSON.stringify(updates),
      sequence: exports.sequenceCounter++ // 使用递增整数作为序列号
    };
    
    console.log(`更新请求数据:`, requestData);
    
    // 发送组件更新请求
    const tenantAccessToken = await exports.getTenantAccessToken();
    const response = await axios.patch(`https://open.feishu.cn/open-apis/cardkit/v1/cards/${cardId}/elements/${elementId}`, requestData, {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Authorization': `Bearer ${tenantAccessToken}`
      }
    });

    console.log(`组件 ${elementId} 更新成功，响应:`, response.data);
    return true;
  } catch (error) {
    console.error(`更新组件 ${elementId} 失败:`, error);
    console.error('错误详情:', error.response?.data?.msg || '未知错误');
    return false;
  }
};

/**
 * 批量更新飞书卡片组件属性
 * @param {string} cardId - 卡片实体ID
 * @param {Array} updates - 要更新的组件属性列表，格式：[{element_id: string, partial_element: object}]
 * @returns {Promise<boolean>} 更新结果
 */
exports.batchUpdateCardElements = async function (cardId, updates) {
  // 验证卡片ID有效性
  if (!cardId || cardId === 'undefined') {
    console.error(`批量更新组件失败: cardId无效`, cardId);
    return false;
  }
  
  // 验证更新列表有效性
  if (!Array.isArray(updates) || updates.length === 0) {
    console.error(`批量更新组件失败: 更新列表无效`, updates);
    return false;
  }
  
  console.log(`[Card] 批量更新 ${updates.length} 个组件`);
  console.log(`[Card] sequence=${exports.sequenceCounter}`);
  console.log(`[Card] 批量更新cardId: ${cardId}`);
  console.log(`[Card] 批量更新组件ID列表: ${updates.map(u => u.element_id).join(', ')}`);
  
  console.log(`开始批量更新组件...`);
  
  // 构建actions列表，每个action对应一个组件更新操作
  const actions = updates.map(update => ({
    action: "partial_update_element",
    params: {
      element_id: update.element_id,
      partial_element: update.partial_element
    }
  }));
  
  // 构建请求数据 - 根据官方示例，actions需要是JSON字符串
  const requestData = {
    sequence: exports.sequenceCounter++ // 使用递增整数作为序列号
  };
  
  // 根据官方示例，actions需要是JSON字符串格式
  requestData.actions = JSON.stringify(actions);
  
  console.log(`批量更新请求数据:`, JSON.stringify(requestData, null, 2));
  console.log(`批量更新actions原始数据:`, actions);
  
  // 发送批量更新请求 - 使用正确的批量更新接口
  try {
    const tenantAccessToken = await exports.getTenantAccessToken();
    const requestUrl = `https://open.feishu.cn/open-apis/cardkit/v1/cards/${cardId}/batch_update`;
    console.log(`[Card] 批量更新请求URL: ${requestUrl}`);
    
    const response = await axios.post(requestUrl, requestData, {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Authorization': `Bearer ${tenantAccessToken}`
      }
    });

    console.log(`批量更新组件成功，响应状态: ${response.status}`);
    console.log(`批量更新组件成功，响应数据:`, response.data);
    return true;
  } catch (error) {
    console.error(`批量更新组件失败:`, error.message);
    if (error.response) {
      console.error(`批量更新组件失败响应数据:`, error.response.data);
      console.error(`批量更新组件失败响应头:`, error.response.headers);
    } else if (error.request) {
      console.error(`批量更新组件失败请求:`, error.request);
    }
    console.error(`批量更新组件失败堆栈:`, error.stack);
    
    // 回退到单个更新
    console.log(`批量更新失败，回退到单个更新...`);
    let allSuccess = true;
    for (const update of updates) {
      const success = await exports.updateCardElement(cardId, update.element_id, update.partial_element);
      if (!success) {
        allSuccess = false;
      }
    }
    return allSuccess;
  }
};

/**
 * 更新卡片按钮状态
 * @param {object} client - Lark 客户端实例
 * @param {string} messageId - 消息ID
 * @param {string} studentName - 学员姓名
 * @param {string} action - 操作类型
 * @param {string} studentId - 学员ID
 * @param {string} recordId - 记录ID
 * @param {string} signInId - 签到按钮ID
 * @param {string} leaveId - 请假按钮ID
 * @returns {boolean} 更新结果
 */
exports.updateCardButtons = async function (client, messageId, studentName, action, studentId = '', recordId = '', signInId = '', leaveId = '') {
  console.log(`
==========================================`);
  console.log(`🔄 开始更新卡片按钮状态`);
  console.log(`📅 时间: ${new Date().toISOString()}`);
  console.log(`📝 messageId: ${messageId}`);
  console.log(`👤 studentName: ${studentName}`);
  console.log(`👤 studentId: ${studentId}`);
  console.log(`📝 recordId: ${recordId}`);
  console.log(`🎯 action: ${action}`);
  console.log(`🔘 signInId: ${signInId}`);
  console.log(`🔘 leaveId: ${leaveId}`);
  console.log(`==========================================`);
  
  // 1. 优先通过messageId获取卡片信息
  console.log(`\n🔍 步骤1: 优先通过messageId获取卡片信息`);
  console.log(`[Card] messageCardMap keys:`, [...exports.messageCardMap.keys()]);
  console.log(`[Card] lookup key: ${messageId}`);
  let cardInfo = exports.messageCardMap.get(messageId);
  let actualMessageId = messageId;
  console.log(`   - messageId: ${messageId}`);
  // console.log(`   - 获取到的cardInfo: ${JSON.stringify(cardInfo, null, 2)}`);
  
  // 如果找到了卡片信息，将openMessageId也作为键存储到messageCardMap中
  if (cardInfo) {
    console.log(`✅ 找到卡片信息，将openMessageId也作为键存储: ${messageId} -> ${messageId}`);
    exports.messageCardMap.set(messageId, cardInfo);
    // 确保openMessageId也能访问到相同的卡片信息
    if (messageId.startsWith('om_')) {
      console.log(`✅ openMessageId已在map中，无需重复存储`);
    }
  }
  
  // 2. 如果messageId无效或未找到卡片，尝试通过recordId获取messageId
  if (!cardInfo || !cardInfo.card_id) {
    console.log(`\n🔍 步骤2: messageId无效或未找到卡片，尝试通过recordId获取messageId`);
    if (recordId) {
      console.log(`   - recordId: ${recordId}`);
      console.log(`   - recordMessageMap大小: ${exports.recordMessageMap.size}`);
      console.log(`   - recordMessageMap所有键: ${Array.from(exports.recordMessageMap.keys()).join(', ')}`);
      
      const msgId = exports.recordMessageMap.get(recordId);
      console.log(`   - 通过recordId找到的msgId: ${msgId}`);
      
      if (msgId) {
        console.log(`✅ 通过recordId找到messageId: ${msgId}`);
        actualMessageId = msgId;
        cardInfo = exports.messageCardMap.get(actualMessageId);
        // console.log(`   - 通过新messageId获取到的cardInfo: ${JSON.stringify(cardInfo, null, 2)}`);
        
        // 如果找到卡片信息，并且传入的messageId是openMessageId，将openMessageId也作为键存储
        if (cardInfo && messageId !== msgId && messageId.startsWith('om_')) {
          console.log(`✅ 将openMessageId也作为键存储到messageCardMap中: ${messageId} -> ${cardInfo.card_id}`);
          exports.messageCardMap.set(messageId, cardInfo);
        }
      } else {
        console.log(`⚠️  未通过recordId找到对应的messageId`);
      }
    } else {
      console.log(`⚠️  recordId为空，无法通过recordId获取messageId`);
    }
  }
  
  // 3. 如果还是未找到卡片，尝试遍历所有卡片查找包含该学员的卡片
  if (!cardInfo || !cardInfo.card_id) {
    console.log(`\n🔍 步骤3: 尝试遍历所有卡片查找包含学员 ${studentName} 的卡片`);
    console.log(`   - messageCardMap大小: ${exports.messageCardMap.size}`);
    console.log(`   - messageCardMap所有键: ${Array.from(exports.messageCardMap.keys()).join(', ')}`);
    
    let found = false;
    for (const [msgId, info] of exports.messageCardMap.entries()) {
      console.log(`   - 检查卡片 ${msgId}: ${JSON.stringify(info, null, 2)}`);
      // 检查卡片信息中是否包含学员相关信息
      if (info.students && Array.isArray(info.students)) {
        const hasStudent = info.students.some(student => {
        const match = student.id === studentId || student.name.trim() === studentName.trim();
        console.log(`     - 学员 ${student.name} (${student.id}) 匹配: ${match}`);
        return match;
      });
        if (hasStudent) {
          console.log(`✅ 找到包含学员 ${studentName} 的卡片，messageId: ${msgId}`);
          actualMessageId = msgId;
          cardInfo = info;
          found = true;
          // 保存recordId和messageId的映射，便于下次使用
          if (recordId) {
            exports.recordMessageMap.set(recordId, msgId);
            console.log(`🔗 已保存recordId和messageId映射: ${recordId} -> ${msgId}`);
          }
          break;
        }
      }
    }
    if (!found) {
      console.log(`⚠️  遍历所有卡片未找到包含学员 ${studentName} 的卡片`);
    }
  }
  
  // 4. 如果仍然未找到卡片，返回失败
  if (!cardInfo || !cardInfo.card_id) {
    console.error(`\n❌ 步骤4: 无法获取卡片信息`);
    console.error(`   - messageId: ${messageId}`);
    console.error(`   - recordId: ${recordId}`);
    console.error(`   - messageCardMap中的消息ID: ${Array.from(exports.messageCardMap.keys()).join(', ')}`);
    console.error(`   - recordMessageMap中的映射: ${Array.from(exports.recordMessageMap.entries()).map(([k, v]) => `${k} -> ${v}`).join(', ')}`);
    return false;
  }
  
  const cardId = cardInfo.card_id;
  console.log(`📝 card_id: ${cardId}`);
  console.log(`📝 实际使用的messageId: ${actualMessageId}`);
  
  // 生成按钮ID，确保长度不超过20个字符
  // 与createStudentRow和buildCardJson函数保持一致
  let shortStudentId = '';
  if (studentId) {
    shortStudentId = studentId.substring(0, 12);
  } else {
    // 如果学生ID为空，使用学生姓名的哈希值作为唯一标识
    shortStudentId = studentName.substring(0, 8).toLowerCase().replace(/\s+/g, '_');
  }
  let signInElementId = signInId || `${shortStudentId}_sign`;
  let leaveElementId = leaveId || `${shortStudentId}_leave`;
  
  // 确保element_id长度不超过20个字符
  if (signInElementId.length > 20) {
    signInElementId = signInElementId.substring(0, 20);
    console.warn(`✅ 签到按钮ID过长，已截断: ${signInElementId}`);
  }
  if (leaveElementId.length > 20) {
    leaveElementId = leaveElementId.substring(0, 20);
    console.warn(`✅ 请假按钮ID过长，已截断: ${leaveElementId}`);
  }
  
  try {
    let updates = [];
    let signInUpdate = null;
    let leaveUpdate = null;
    
    if (action === 'sign_in') {
      // 更新签到按钮
      console.log(`📋 目标按钮element_id: ${signInElementId}`);
      console.log(`📋 新按钮文本: ✅到`);
      
      // 准备签到按钮更新数据
      signInUpdate = {
        text: {
          tag: 'plain_text',
          content: '✅到'
        },
        disabled: true,
        type: 'default'
      };
      updates.push({
        element_id: signInElementId,
        partial_element: signInUpdate
      });
      
      // 准备请假按钮更新数据
      leaveUpdate = {
        disabled: true
      };
      updates.push({
        element_id: leaveElementId,
        partial_element: leaveUpdate
      });
      
    } else if (action === 'leave' || action === 'ask_for_leave') {
      // 更新请假按钮
      console.log(`📋 目标按钮element_id: ${leaveElementId}`);
      console.log(`📋 新按钮文本: 🕒假`);
      
      // 准备请假按钮更新数据
      leaveUpdate = {
        text: {
          tag: 'plain_text',
          content: '🕒假'
        },
        disabled: true,
        type: 'default'
      };
      updates.push({
        element_id: leaveElementId,
        partial_element: leaveUpdate
      });
      
      // 准备签到按钮更新数据
      signInUpdate = {
        disabled: true
      };
      updates.push({
        element_id: signInElementId,
        partial_element: signInUpdate
      });
    } else if (action === 'sign_in_all' || action === 'one_click_sign_in') {
      // 处理一键签到动作，更新所有学员的按钮状态
      console.log(`📋 处理一键签到动作，更新所有学员的按钮状态`);
      
      // 遍历所有学员，为每个学员生成按钮更新数据
      if (cardInfo.students && Array.isArray(cardInfo.students)) {
        for (const student of cardInfo.students) {
          // 生成学生的签到和请假按钮ID
          const shortStudentId = student.id.substring(0, 12);
          const signInBtnId = `${shortStudentId}_sign`;
          const leaveBtnId = `${shortStudentId}_leave`;
          
          // 准备签到按钮更新数据
          const studentSignInUpdate = {
            text: {
              tag: 'plain_text',
              content: '✅到'
            },
            disabled: true,
            type: 'default'
          };
          updates.push({
            element_id: signInBtnId,
            partial_element: studentSignInUpdate
          });
          
          // 准备请假按钮更新数据
          const studentLeaveUpdate = {
            disabled: true
          };
          updates.push({
            element_id: leaveBtnId,
            partial_element: studentLeaveUpdate
          });
        }
        
        // 更新一键签到按钮本身
        const signInAllBtnUpdate = {
          text: {
            tag: 'plain_text',
            content: '✅已签到'
          },
          disabled: true,
          type: 'default'
        };
        updates.push({
          element_id: 'sign_in_all_btn',
          partial_element: signInAllBtnUpdate
        });
      }
    } else {
      console.warn(`⚠️  未知的操作类型: ${action}`);
      return true;
    }
    
    // 执行批量更新
    console.log(`📋 开始执行批量更新，共 ${updates.length} 个组件`);
    const updateSuccess = await exports.batchUpdateCardElements(cardId, updates);
    
    if (updateSuccess || (signInUpdate && leaveUpdate)) {
      // 更新成功，将学员的签到状态写入messageCardMap和课程快照
      console.log(`📋 更新学员 ${studentName} 的签到状态到messageCardMap和课程快照`);
      
      // 获取最新的卡片信息
      const latestCardInfo = exports.messageCardMap.get(actualMessageId) || exports.messageCardMap.get(messageId);
      if (latestCardInfo && latestCardInfo.students) {
        // 查找对应学员，使用trim()处理姓名以避免空白字符问题
        const studentIndex = latestCardInfo.students.findIndex(s => s.id === studentId || s.name.trim() === studentName.trim());
        if (studentIndex !== -1) {
          // 更新学员的签到状态
          latestCardInfo.students[studentIndex].signedIn = action === 'sign_in';
          latestCardInfo.students[studentIndex].askedLeave = action === 'leave' || action === 'ask_for_leave';
          latestCardInfo.students[studentIndex].buttonUpdated = true;
          
          // 重新存储到messageCardMap
          exports.messageCardMap.set(actualMessageId, latestCardInfo);
          if (messageId !== actualMessageId) {
            exports.messageCardMap.set(messageId, latestCardInfo);
          }
          
          console.log(`✅ 已更新学员 ${studentName} 的状态: signedIn=${latestCardInfo.students[studentIndex].signedIn}, askedLeave=${latestCardInfo.students[studentIndex].askedLeave}`);
          
          // 更新课程快照中的学员状态
          const { signCache } = require('./cache');
          const recordId = latestCardInfo.recordId;
          if (recordId) {
            const courseSnapshot = signCache.get(`${recordId}_snapshot`);
            if (courseSnapshot && courseSnapshot.students) {
              const snapshotStudentIndex = courseSnapshot.students.findIndex(s => s.id === studentId || s.name.trim() === studentName.trim());
              if (snapshotStudentIndex !== -1) {
                courseSnapshot.students[snapshotStudentIndex].signedIn = action === 'sign_in';
                courseSnapshot.students[snapshotStudentIndex].askedLeave = action === 'leave' || action === 'ask_for_leave';
                courseSnapshot.students[snapshotStudentIndex].buttonUpdated = true;
                signCache.set(`${recordId}_snapshot`, courseSnapshot);
                console.log(`✅ 已更新学员 ${studentName} 在课程快照中的状态`);
              }
            }
          }
        }
      }
      
      console.log(`✅ 已完成学员 ${studentName} 的按钮状态批量更新`);
      return true;
    } else {
      console.warn(`⚠️  批量更新失败，开始执行单个更新降级方案`);
      
      // 批量更新失败，降级为单个更新
      let signInResult = true;
      let leaveResult = true;
      
      // 更新签到按钮
      if (signInUpdate) {
        signInResult = await exports.updateCardElement(cardId, signInElementId, signInUpdate);
      }
      
      // 更新请假按钮
      if (leaveUpdate) {
        leaveResult = await exports.updateCardElement(cardId, leaveElementId, leaveUpdate);
      }
      
      if (signInResult && leaveResult) {
        // 更新成功，将学员的签到状态写入messageCardMap和课程快照
      console.log(`📋 更新学员 ${studentName} 的签到状态到messageCardMap和课程快照`);
      
      // 获取最新的卡片信息
      const latestCardInfo = exports.messageCardMap.get(actualMessageId) || exports.messageCardMap.get(messageId);
      if (latestCardInfo && latestCardInfo.students) {
        // 查找对应学员，使用trim()处理姓名以避免空白字符问题
        const studentIndex = latestCardInfo.students.findIndex(s => s.id === studentId || s.name.trim() === studentName.trim());
        if (studentIndex !== -1) {
          // 更新学员的签到状态
          latestCardInfo.students[studentIndex].signedIn = action === 'sign_in';
          latestCardInfo.students[studentIndex].askedLeave = action === 'leave' || action === 'ask_for_leave';
          latestCardInfo.students[studentIndex].buttonUpdated = true;
          
          // 重新存储到messageCardMap
          exports.messageCardMap.set(actualMessageId, latestCardInfo);
          if (messageId !== actualMessageId) {
            exports.messageCardMap.set(messageId, latestCardInfo);
          }
          
          console.log(`✅ 已更新学员 ${studentName} 的状态: signedIn=${latestCardInfo.students[studentIndex].signedIn}, askedLeave=${latestCardInfo.students[studentIndex].askedLeave}`);
          
          // 更新课程快照中的学员状态
          const { signCache } = require('./cache');
          const recordId = latestCardInfo.recordId;
          if (recordId) {
            const courseSnapshot = signCache.get(`${recordId}_snapshot`);
            if (courseSnapshot && courseSnapshot.students) {
              const snapshotStudentIndex = courseSnapshot.students.findIndex(s => s.id === studentId || s.name.trim() === studentName.trim());
              if (snapshotStudentIndex !== -1) {
                courseSnapshot.students[snapshotStudentIndex].signedIn = action === 'sign_in';
                courseSnapshot.students[snapshotStudentIndex].askedLeave = action === 'leave' || action === 'ask_for_leave';
                courseSnapshot.students[snapshotStudentIndex].buttonUpdated = true;
                signCache.set(`${recordId}_snapshot`, courseSnapshot);
                console.log(`✅ 已更新学员 ${studentName} 在课程快照中的状态`);
              }
            }
          }
        }
      }
        
        console.log(`✅ 已完成学员 ${studentName} 的按钮状态单个更新`);
        return true;
      } else {
        console.error(`❌ 更新学员 ${studentName} 的按钮状态失败，单个更新也失败了`);
        return false;
      }
    }
  } catch (error) {
    console.error(`❌ 更新卡片按钮状态失败:`, error.message);
    if (error.response) {
      console.error(`📋 错误响应数据:`, error.response.data.msg || '未知错误');
      console.error(`📋 错误响应状态码:`, error.response.status);
    } else {
      console.error(`📋 错误堆栈:`, error.stack);
    }
    return false;
  }
};