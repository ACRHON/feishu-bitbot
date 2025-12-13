// 配置文件模板
// 复制此文件为 config.js 并填写实际配置
module.exports = {
  feishu: {
    // 飞书应用的 App ID
    appId: 'your_app_id',
    // 飞书应用的 App Secret
    appSecret: 'your_app_secret',
    // 群聊 ID，用于发送消息
    chatId: 'your_chat_id'
  },
  bases: [
    {
      // 排课管理表格配置
      name: '排课管理',
      // 多维表格 ID
      baseId: 'your_base_id',
      // 表格 ID
      tableId: 'your_table_id',
      // 上课时间字段名称
      timeFieldName: '上课时间',
      // 下课时间字段名称（可选）
      endTimeFieldName: '下课时间'
    },
    {
      // 签到记录表配置
      name: '签到记录',
      // 多维表格 ID
      baseId: 'your_checkin_base_id',
      // 表格 ID
      tableId: 'your_checkin_table_id'
    },
    {
      // 请假记录表配置
      name: '请假记录',
      // 多维表格 ID
      baseId: 'your_leave_base_id',
      // 表格 ID
      tableId: 'your_leave_table_id'
    }
  ]
};