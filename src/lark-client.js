const Lark = require('@larksuiteoapi/node-sdk');
const config = require('../config');
const { logger } = require('./utils');

// 基础配置
const baseConfig = {
  appId: config.feishu.appId,
  appSecret: config.feishu.appSecret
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
  const wsClientConfig = Object.assign({}, baseConfig);
  wsClientConfig.loggerLevel = Lark.LoggerLevel.info;
  return new Lark.WSClient(wsClientConfig);
};

/**
 * 验证配置的有效性
 * @returns {boolean} 配置是否有效
 */
exports.validateConfig = function () {
  if (!baseConfig.appId || !baseConfig.appSecret) {
    logger.error('错误: 请配置 appId 和 appSecret');
    return false;
  }
  return true;
};

// 导出基础配置，供其他模块使用
exports.baseConfig = baseConfig;