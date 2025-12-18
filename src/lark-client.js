const Lark = require('@larksuiteoapi/node-sdk');
const config = require('../config');
const { logger } = require('./utils');

// 基础配置
const baseConfig = {
  appId: config.feishu.appId,
  appSecret: config.feishu.appSecret,
  // disableTokenCache为false时，SDK会自动管理租户token的获取与刷新，无需手动传递
  disableTokenCache: false
};

/**
 * 创建并初始化 Lark 客户端
 * @returns {Lark.Client} Lark 客户端实例
 */
exports.createClient = function () {
  return new Lark.Client(baseConfig);
};

/**
 * 创建并初始化 WebSocket 客户端
 * @returns {Lark.WSClient} WebSocket 客户端实例
 */
exports.createWSClient = function () {
  const wsClientConfig = Object.assign({}, baseConfig, {
    loggerLevel: Lark.LoggerLevel.debug, // 提高日志级别，便于调试
    retryConfig: {
      maxAttempts: 10,
      initialDelay: 1000,
      maxDelay: 30000
    },
    heartbeatInterval: 30000, // 30秒心跳检测
    autoReconnect: true // 启用自动重连
  });
  return new Lark.WSClient(wsClientConfig);
};

/**
 * 验证配置的有效性
 * @returns {boolean} 配置是否有效
 */
exports.validateConfig = function () {
  if (!baseConfig.appId || !baseConfig.appSecret) {
    console.error('错误: 请配置 appId 和 appSecret');
    return false;
  }
  return true;
};

// 单例客户端实例
let clientInstance = null;

/**
 * 获取单例 Lark 客户端实例
 * @returns {Lark.Client} Lark 客户端实例
 */
exports.getClient = function () {
  if (!clientInstance) {
    clientInstance = new Lark.Client(baseConfig);
  }
  return clientInstance;
};

// 导出基础配置，供其他模块使用
exports.baseConfig = baseConfig;