const { logger } = require('../utils');
const LarkAdapter = require('./lark-adapter');

/**
 * 适配器管理器，用于管理和切换不同的 SDK 适配器
 */
class AdapterManager {
  constructor() {
    this.adapters = new Map();
    this.currentAdapter = null;
    this.config = null;
  }

  /**
   * 初始化适配器管理器
   * @param {object} config - 配置信息
   * @param {string} [adapterType='lark'] - 适配器类型
   */
  async initialize(config, adapterType = 'lark') {
    this.config = config;
    
    // 注册默认适配器
    this.registerAdapter('lark', LarkAdapter);
    
    // 设置当前适配器
    await this.setAdapter(adapterType);
    
    logger.info(`✅ 适配器管理器初始化完成，当前适配器: ${adapterType}`);
  }

  /**
   * 注册适配器
   * @param {string} type - 适配器类型
   * @param {Function} AdapterClass - 适配器类
   */
  registerAdapter(type, AdapterClass) {
    this.adapters.set(type, AdapterClass);
    logger.info(`✅ 适配器 ${type} 已注册`);
  }

  /**
   * 设置当前适配器
   * @param {string} type - 适配器类型
   */
  async setAdapter(type) {
    const AdapterClass = this.adapters.get(type);
    if (!AdapterClass) {
      throw new Error(`未知的适配器类型: ${type}`);
    }
    
    this.currentAdapter = new AdapterClass(this.config);
    await this.currentAdapter.initialize();
    logger.info(`🔄 适配器已切换到: ${type}`);
  }

  /**
   * 获取当前适配器
   * @returns {BaseAdapter} 当前适配器实例
   */
  getAdapter() {
    if (!this.currentAdapter) {
      throw new Error('适配器尚未初始化');
    }
    return this.currentAdapter;
  }

  /**
   * 创建 HTTP 客户端
   * @returns {object} HTTP 客户端实例
   */
  createClient() {
    return this.getAdapter().createClient();
  }

  /**
   * 创建 WebSocket 客户端
   * @returns {object} WebSocket 客户端实例
   */
  createWSClient() {
    return this.getAdapter().createWSClient();
  }

  /**
   * 发送消息
   * @param {object} client - 客户端实例
   * @param {object} params - 消息参数
   * @returns {Promise<object>} 发送结果
   */
  async sendMessage(client, params) {
    return await this.getAdapter().sendMessage(client, params);
  }

  /**
   * 更新消息卡片
   * @param {object} client - 客户端实例
   * @param {object} params - 更新参数
   * @returns {Promise<object>} 更新结果
   */
  async updateCard(client, params) {
    return await this.getAdapter().updateCard(client, params);
  }

  /**
   * 获取多维表格记录
   * @param {object} client - 客户端实例
   * @param {object} params - 查询参数
   * @returns {Promise<object>} 查询结果
   */
  async getBitableRecords(client, params) {
    return await this.getAdapter().getBitableRecords(client, params);
  }

  /**
   * 添加多维表格记录
   * @param {object} client - 客户端实例
   * @param {object} params - 添加参数
   * @returns {Promise<object>} 添加结果
   */
  async addBitableRecord(client, params) {
    return await this.getAdapter().addBitableRecord(client, params);
  }

  /**
   * 更新多维表格记录
   * @param {object} client - 客户端实例
   * @param {object} params - 更新参数
   * @returns {Promise<object>} 更新结果
   */
  async updateBitableRecord(client, params) {
    return await this.getAdapter().updateBitableRecord(client, params);
  }

  /**
   * 删除多维表格记录
   * @param {object} client - 客户端实例
   * @param {object} params - 删除参数
   * @returns {Promise<object>} 删除结果
   */
  async deleteBitableRecord(client, params) {
    return await this.getAdapter().deleteBitableRecord(client, params);
  }

  /**
   * 获取用户信息
   * @param {object} client - 客户端实例
   * @param {string} userId - 用户ID
   * @param {string} [userType='open_id'] - 用户ID类型
   * @returns {Promise<object>} 用户信息
   */
  async getUserInfo(client, userId, userType = 'open_id') {
    if (this.getAdapter().getUserInfo) {
      return await this.getAdapter().getUserInfo(client, userId, userType);
    }
    throw new Error('当前适配器不支持获取用户信息');
  }
}

// 创建单例实例
const adapterManager = new AdapterManager();

module.exports = adapterManager;
