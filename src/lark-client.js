const config = require('../config');
const { logger } = require('./utils');
const adapterManager = require('./adapters/adapter-manager');

// 初始化适配器管理器
const initAdapter = async () => {
  await adapterManager.initialize({
    appId: config.feishu.appId,
    appSecret: config.feishu.appSecret
  });
};

// 立即初始化适配器
initAdapter().catch(err => {
  logger.error(`❌ 适配器初始化失败: ${err.message}`);
  process.exit(1);
});

// 导出适配器管理器，方便其他模块使用
exports.adapterManager = adapterManager;

/**
 * LarkClient 对象池类，用于复用 LarkClient 实例，限制连接数
 */
class LarkClientPool {
  constructor(maxSize = 10, minSize = 2) {
    this.maxSize = maxSize; // 最大连接数
    this.minSize = minSize; // 初始连接数
    this.freeClients = []; // 空闲客户端列表
    this.busyClients = new Set(); // 忙碌客户端集合
    this.isInitialized = false; // 是否初始化完成
    this.initPromise = null; // 初始化Promise
  }

  /**
   * 初始化对象池
   * @returns {Promise<void>} 初始化结果
   */
  async initialize() {
    if (this.isInitialized) {
      return;
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = new Promise((resolve, reject) => {
      try {
        // 初始化最小数量的客户端
        for (let i = 0; i < this.minSize; i++) {
          const client = adapterManager.createClient();
          this.freeClients.push(client);
        }
        this.isInitialized = true;
        logger.info(`✅ LarkClient 对象池初始化完成，初始客户端数量: ${this.minSize}, 最大连接数: ${this.maxSize}`);
        resolve();
      } catch (error) {
        logger.error(`❌ LarkClient 对象池初始化失败: ${error.message}`);
        reject(error);
      }
    });

    return this.initPromise;
  }

  /**
   * 从对象池获取一个 LarkClient 实例
   * @returns {Promise<object>} LarkClient 实例
   */
  async acquire() {
    // 确保对象池已初始化
    await this.initialize();

    // 如果有空闲客户端，直接返回
    if (this.freeClients.length > 0) {
      const client = this.freeClients.pop();
      this.busyClients.add(client);
      logger.debug(`📤 从对象池获取客户端，当前空闲: ${this.freeClients.length}, 忙碌: ${this.busyClients.size}`);
      return client;
    }

    // 如果未达到最大连接数，创建新客户端
    if (this.busyClients.size < this.maxSize) {
      const client = adapterManager.createClient();
      this.busyClients.add(client);
      logger.debug(`📥 创建新客户端，当前空闲: ${this.freeClients.length}, 忙碌: ${this.busyClients.size}`);
      return client;
    }

    // 等待有客户端归还，最多等待5秒
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('获取 LarkClient 超时，对象池已满'));
      }, 5000);

      // 轮询检查是否有空闲客户端
      const checkInterval = setInterval(() => {
        if (this.freeClients.length > 0) {
          clearTimeout(timeout);
          clearInterval(checkInterval);
          const client = this.freeClients.pop();
          this.busyClients.add(client);
          logger.debug(`📤 等待后获取客户端，当前空闲: ${this.freeClients.length}, 忙碌: ${this.busyClients.size}`);
          resolve(client);
        }
      }, 100);
    });
  }

  /**
   * 将 LarkClient 实例归还到对象池
   * @param {object} client - 要归还的 LarkClient 实例
   */
  release(client) {
    if (this.busyClients.has(client)) {
      this.busyClients.delete(client);
      this.freeClients.push(client);
      logger.debug(`📥 归还客户端到对象池，当前空闲: ${this.freeClients.length}, 忙碌: ${this.busyClients.size}`);
    }
  }

  /**
   * 获取当前对象池状态
   * @returns {object} 对象池状态
   */
  getStatus() {
    return {
      free: this.freeClients.length,
      busy: this.busyClients.size,
      total: this.freeClients.length + this.busyClients.size,
      maxSize: this.maxSize,
      minSize: this.minSize
    };
  }
}

// 创建对象池实例，限制最大连接数为10
const clientPool = new LarkClientPool(10, 2);

/**
 * 创建并初始化 Lark 客户端
 * @returns {Lark.Client} Lark 客户端实例
 * @deprecated 请使用 getClient() 或 acquireClient() 替代
 */
exports.createClient = function () {
  logger.warn('⚠️  createClient() 方法已过时，请使用 getClient() 或 acquireClient() 替代');
  return adapterManager.createClient();
};

/**
 * 创建并初始化 WebSocket 客户端
 * @returns {object} WebSocket 客户端实例
 */
exports.createWSClient = function () {
  return adapterManager.createWSClient();
};

/**
 * 验证配置的有效性
 * @returns {boolean} 配置是否有效
 */
exports.validateConfig = function () {
  let isValid = true;
  
  // 验证飞书应用配置
  if (!config.feishu.appId) {
    console.error('错误: 请配置飞书 appId (FEISHU_APP_ID 环境变量或 config.js)');
    isValid = false;
  }
  
  if (!config.feishu.appSecret) {
    console.error('错误: 请配置飞书 appSecret (FEISHU_APP_SECRET 环境变量或 config.js)');
    isValid = false;
  }
  
  // 验证多维表格配置
  if (!config.bases || !Array.isArray(config.bases) || config.bases.length === 0) {
    console.error('错误: 请配置至少一个多维表格');
    isValid = false;
  } else {
    // 验证每个表格配置
    for (const base of config.bases) {
      if (!base.name) {
        console.error('错误: 多维表格配置缺少 name 字段');
        isValid = false;
      }
      
      if (!base.baseId) {
        console.error(`错误: 表格 ${base.name} 缺少 baseId 字段`);
        isValid = false;
      }
      
      if (!base.tableId) {
        console.error(`错误: 表格 ${base.name} 缺少 tableId 字段`);
        isValid = false;
      }
    }
  }
  
  // 验证表格名称常量配置
  if (!config.tableNames || typeof config.tableNames !== 'object') {
    console.error('错误: 请配置 tableNames 常量');
    isValid = false;
  }
  
  // 验证签到状态常量配置
  if (!config.signStatus || typeof config.signStatus !== 'object') {
    console.error('错误: 请配置 signStatus 常量');
    isValid = false;
  }
  
  // 验证事件类型常量配置
  if (!config.eventTypes || typeof config.eventTypes !== 'object') {
    console.error('错误: 请配置 eventTypes 常量');
    isValid = false;
  }
  
  return isValid;
};

// 单例客户端实例（兼容旧代码）
let clientInstance = null;

/**
 * 获取单例 Lark 客户端实例（兼容旧代码）
 * @returns {object} Lark 客户端实例
 */
exports.getClient = function () {
  if (!clientInstance) {
    clientInstance = adapterManager.createClient();
  }
  return clientInstance;
};

/**
 * 从对象池获取一个 LarkClient 实例
 * @returns {Promise<object>} LarkClient 实例
 */
exports.acquireClient = async function () {
  return await clientPool.acquire();
};

/**
 * 将 LarkClient 实例归还到对象池
 * @param {object} client - 要归还的 LarkClient 实例
 */
exports.releaseClient = function (client) {
  clientPool.release(client);
};

/**
 * 获取对象池状态
 * @returns {object} 对象池状态
 */
exports.getClientPoolStatus = function () {
  return clientPool.getStatus();
};