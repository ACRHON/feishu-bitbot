module.exports = {
  // 服务器配置
  server: {
    port: process.env.PORT || 3000
  },
  // 飞书应用配置
  feishu: {
    appId: 'cli_a9bd0030fdfb5bc4',
    appSecret: 'p1PRcONGU0te59pc0Bo9ZfP7KioICVUC',
    verificationToken: 'cqng2xk82QrhRhQSXIkk3dAq7W1hj81d',
    encryptKey: 'BHI3kULwzieYl7V4R1kHBc5ucT3pGFUt',
    // 机器人所在群聊的 open_id 或 chat_id
    chatId: 'oc_988154a5f7f52a4d78d456fcd02b3c86',
  },
  // 多维表格配置列表
  bases: [
    {
      // 表格名称
      name: '排课管理',
      // 多维表格 ID
      baseId: 'BcBSbPuA1a8s9rsfgoTcRMRTnSe',
      // 表格 ID
      tableId: 'tblz5qEbR9nahb9l',
      // 时间字段名
      timeFieldName: '上课时间',
      // 下课时间字段名
      endTimeFieldName: '下课时间',
    },
    {
      // 表格名称
      name: '学员信息',
      // 多维表格 ID
      baseId: 'BcBSbPuA1a8s9rsfgoTcRMRTnSe',
      // 表格 ID
      tableId: 'tblTQkIfnp5mOOQu',
      // 获取学员姓名
      studentsID: '姓名'
    },
    {
      // 表格名称
      name: '签到记录',
      // 多维表格 ID
      baseId: 'BcBSbPuA1a8s9rsfgoTcRMRTnSe',
      // 表格 ID
      tableId: 'tblyQrFTBL9J2XvM',
    },
    {
      // 表格名称
      name: '请假记录',
      // 多维表格 ID
      baseId: 'BcBSbPuA1a8s9rsfgoTcRMRTnSe',
      // 表格 ID
      tableId: 'tblBB7eEDBgGbmCm',
    }
  ],
  // 定时检查间隔（毫秒）
  checkInterval: 60000,
};