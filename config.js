module.exports = {
  // 服务器配置
  server: {
    port: process.env.PORT || 3000
  },
  // 日志配置
  logger: {
    level: 'DEBUG',
    format: 'simple'
  },
  // 飞书应用配置
  feishu: {
    //测试
    appId: process.env.FEISHU_APP_ID || 'cli_a9b0511570e1dbcb',
    //测试 
    appSecret: process.env.FEISHU_APP_SECRET || '3lvhv9NpsmkU80l3XybZOeQ7TmtzyOBy',

    // 正式 cqng2xk82QrhRhQSXIkk3dAq7W1hj81d
    // 测试 cqng2xk82QrhRhQSXIkk3dAq7W1hj81d
    verificationToken: process.env.FEISHU_VERIFICATION_TOKEN || 'cqng2xk82QrhRhQSXIkk3dAq7W1hj81d',
    
    // 正式 BHI3kULwzieYl7V4R1kHBc5ucT3pGFUt
    // 测试 BHI3kULwzieYl7V4R1kHBc5ucT3pGFUt
    encryptKey: process.env.FEISHU_ENCRYPT_KEY || 'BHI3kULwzieYl7V4R1kHBc5ucT3pGFUt',

    // 机器人所在群聊的 open_id 或 chat_id  
    // 正式  oc_988154a5f7f52a4d78d456fcd02b3c86
    // 测试  oc_d576298c2d5ec8b7b0650ceef6959e2f
    chatId: process.env.FEISHU_CHAT_ID || 'oc_d576298c2d5ec8b7b0650ceef6959e2f',
    
    // 飞书日历ID，用于创建课程日程
    // 需要通过飞书API的"查询日历列表"接口获取，或在飞书客户端中查看日历的分享链接获取
    // 示例：feishu.cn_xxxxxxxxxx@group.calendar.feishu.cn
    calendarId: process.env.FEISHU_CALENDAR_ID || '',

  },
  // 多维表格配置列表
  bases: [
    {
      // 表格名称
      name: '教师信息',
      // 多维表格 ID
      baseId: 'Bkfcb8qIgal5Tfsq6Vpc0uwfnNe',
      // 表格 ID - 这里应该使用正确的教师信息表格 ID
      // 注意：根据之前的日志，现在正在测试的是学员信息表，所以暂时使用学员信息表的tableId
      tableId: 'tblPd3tJB0OarFZ9', // 暂时使用学员信息表的tableId进行测试
      // 教师姓名字段名
      teacherNameField: '姓名',
      // 教师飞书用户ID字段名 - 从"人员"字段获取
      teacherUserIdField: '人员',
      // 教师身份字段名
      teacherRoleField: '身份', // 标注教师或管理
    },
    {
      // 表格名称
      name: '学员信息',
      // 多维表格 ID
      // 正式 BcBSbPuA1a8s9rsfgoTcRMRTnSe
      // 测试 Bkfcb8qIgal5Tfsq6Vpc0uwfnNe
      baseId: 'Bkfcb8qIgal5Tfsq6Vpc0uwfnNe',
      // 表格 ID
      // 正式 tblTQkIfnp5mOOQu
      // 测试 tblWJ8KRwaMCN29X
      tableId: 'tblWJ8KRwaMCN29X',
      // 获取学员姓名
      studentsID: '姓名'
    },
    {
      // 表格名称
      name: '排课管理',
      // 多维表格 ID 
      // 正式 BcBSbPuA1a8s9rsfgoTcRMRTnSe
      // 测试 Bkfcb8qIgal5Tfsq6Vpc0uwfnNe
      baseId: 'Bkfcb8qIgal5Tfsq6Vpc0uwfnNe',
      // 表格 ID
      // 正式 tblz5qEbR9nahb9l
      // 测试 tblADLNhroEQlIZ8
      tableId: 'tblADLNhroEQlIZ8',
      // 时间字段名
      timeFieldName: '上课时间',
      // 下课时间字段名
      endTimeFieldName: '下课时间',
      // 老师字段名
      teacherFieldName: '上课老师',
    },
    {
      // 表格名称
      name: '签到记录',
      // 多维表格 ID
      // 正式 BcBSbPuA1a8s9rsfgoTcRMRTnSe
      // 测试 Bkfcb8qIgal5Tfsq6Vpc0uwfnNe
      baseId: 'Bkfcb8qIgal5Tfsq6Vpc0uwfnNe',
      // 表格 ID
      // 正式 tblyQrFTBL9J2XvM
      // 测试 tblcDXE3fuh25gPA
      tableId: 'tblcDXE3fuh25gPA',
    },
    {
      // 表格名称
      name: '请假记录',
      // 多维表格 ID
      // 正式 BcBSbPuA1a8s9rsfgoTcRMRTnSe
      // 测试 Bkfcb8qIgal5Tfsq6Vpc0uwfnNe
      baseId: 'Bkfcb8qIgal5Tfsq6Vpc0uwfnNe',
      // 表格 ID
      // 正式 tblBB7eEDBgGbmCm
      // 测试 tbllESiJKspL1Xvk
      tableId: 'tbllESiJKspL1Xvk',
    }
  ],
  // 表格名称常量
  tableNames: {
    SCHEDULE_MANAGEMENT: '排课管理',
    STUDENT_INFO: '学员信息',
    SIGN_IN_RECORD: '签到记录',
    LEAVE_RECORD: '请假记录'
  },
  // 签到状态常量
  signStatus: {
    PRESENT: '已到',
    MAKEUP: '补课',
    SUPPLEMENT: '补签',
    ABSENT: '缺勤',
    LEAVE: '请假'
  },
  // 事件类型常量
  eventTypes: {
    MESSAGE_RECEIVE: 'im.message.receive_v1',
    BITABLE_RECORD_CHANGED: 'drive.file.bitable_record_changed_v1',
    BITABLE_FIELD_CHANGED: 'drive.file.bitable_field_changed_v1',
    CARD_CALLBACK: 'interactive.message.callback_v1',
    CARD_ACTION_TRIGGER: 'card.action.trigger'
  },
  // 定时检查间隔（毫秒）
  checkInterval: 60000,
  // 缓存配置
  cache: {
    studentCache: {
      ttl: 3600,
      maxKeys: 10000
    },
    apiCache: {
      ttl: 5,
      maxKeys: 500
    }
  }
};