/**
 * 飞书 SDK 适配器基类
 */
class BaseAdapter {
  constructor(config) {
    this.config = config;
  }

  /**
   * 初始化适配器
   * @returns {Promise<void>} 初始化结果
   */
  async initialize() {
    throw new Error('子类必须实现 initialize 方法');
  }

  /**
   * 创建 HTTP 客户端
   * @returns {object} HTTP 客户端实例
   */
  createClient() {
    throw new Error('子类必须实现 createClient 方法');
  }

  /**
   * 创建 WebSocket 客户端
   * @returns {object} WebSocket 客户端实例
   */
  createWSClient() {
    throw new Error('子类必须实现 createWSClient 方法');
  }

  /**
   * 发送消息
   * @param {object} params - 消息参数
   * @returns {Promise<object>} 发送结果
   */
  async sendMessage(params) {
    throw new Error('子类必须实现 sendMessage 方法');
  }

  /**
   * 更新消息卡片
   * @param {object} params - 更新参数
   * @returns {Promise<object>} 更新结果
   */
  async updateCard(params) {
    throw new Error('子类必须实现 updateCard 方法');
  }

  /**
   * 获取多维表格记录
   * @param {object} params - 查询参数
   * @returns {Promise<object>} 查询结果
   */
  async getBitableRecords(params) {
    throw new Error('子类必须实现 getBitableRecords 方法');
  }

  /**
   * 添加多维表格记录
   * @param {object} params - 添加参数
   * @returns {Promise<object>} 添加结果
   */
  async addBitableRecord(params) {
    throw new Error('子类必须实现 addBitableRecord 方法');
  }

  /**
   * 更新多维表格记录
   * @param {object} params - 更新参数
   * @returns {Promise<object>} 更新结果
   */
  async updateBitableRecord(params) {
    throw new Error('子类必须实现 updateBitableRecord 方法');
  }

  /**
   * 删除多维表格记录
   * @param {object} params - 删除参数
   * @returns {Promise<object>} 删除结果
   */
  async deleteBitableRecord(params) {
    throw new Error('子类必须实现 deleteBitableRecord 方法');
  }
}

module.exports = BaseAdapter;
