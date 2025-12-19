/**
 * 卡片构建服务
 * 包含纯函数，用于构建和处理飞书卡片
 */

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
 * 构建学员行元素
 * @param {object} student - 学员对象
 * @param {string} recordId - 记录ID
 * @param {string} campusName - 校区名称
 * @param {string} className - 课程名称
 * @param {string} teacher - 老师名称
 * @returns {object} 学员行元素
 */
exports.createStudentRow = function (student, recordId, campusName, className, teacher) {
  if (student.name.trim()) {
    // 生成按钮ID，确保长度不超过20个字符
    // 截取学生id的前12个字符，加上按钮标识后总长度不超过20
    const shortStudentId = student.id.substring(0, 12);
    const signInElementId = `${shortStudentId}_sign`;
    const leaveElementId = `${shortStudentId}_leave`;
    
    return {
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
                          "content": student.name.trim(),
                          "text_size": "normal",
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
                      "element_id": signInElementId,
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
                        "type": "trigger",
                        "value": {
                          "action": "sign_in",
                          "student_id": String(student.id),
                          "student_name": student.name.trim(),
                          "record_id": String(recordId),
                          "campus_name": campusName,
                          "course_name": className,
                          "teacher": teacher,
                          "sign_in_id": signInElementId,
                          "leave_id": leaveElementId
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
                      "element_id": leaveElementId,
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
                          "type": "trigger",
                          "value": {
                            "action": "leave",
                            "student_id": String(student.id),
                            "student_name": student.name.trim(),
                            "record_id": String(recordId),
                            "campus_name": campusName,
                            "course_name": className,
                            "teacher": teacher,
                            "sign_in_id": signInElementId,
                            "leave_id": leaveElementId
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
 * 构建详细的消息卡片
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
exports.buildCardJson = function (record, recordId, className, courseName, campusName, teacher, assistantTeacher, students, timeRange) {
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
                    "type": "trigger",
                    "value": {
                      "action": "sign_in",
                      "student_id": student.id,
                      "sign_in_id": signInElementId,
                      "leave_id": leaveElementId,
                      "student_name": student.name,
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
                    "type": "trigger",
                    "value": {
                      "action": "leave",
                      "student_id": student.id,
                      "sign_in_id": signInElementId,
                      "leave_id": leaveElementId,
                      "student_name": student.name,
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
      "direction": "vertical",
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
          "content": "👨‍🎓 应到学员：" + students.length + " 人",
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
                      "type": "trigger",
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
                            "default_url": "https://rzg4gvjb2u.feishu.cn/share/base/form/shrcn9VRSmcdpGPYDXDGOdtMlOg?prefill_校区名称=" + encodeURIComponent(campusName) + "&prefill_课程=" + encodeURIComponent(className) + "&prefill_课程名称=" + encodeURIComponent(courseName || "") + "&prefill_上课老师=" + encodeURIComponent(teacher) + "&prefill_助教老师=" + encodeURIComponent(assistantTeacher) + "&prefill_备注=" + encodeURIComponent(`${className} ${courseName} ${campusName}`),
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
