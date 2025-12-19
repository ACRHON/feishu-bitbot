const BaseAdapter = require('./base-adapter');
const Lark = require('@larksuiteoapi/node-sdk');
const { logger } = require('../utils');

/**
 * 飞书 SDK 适配器实现
 */
class LarkAdapter extends BaseAdapter {
  constructor(config) {
    super(config);
    this.baseConfig = {
      appId: config.appId,
      appSecret: config.appSecret,
      disableTokenCache: false,
      httpConfig: {
        timeout: 10000,
        retryConfig: {
          maxAttempts: 3,
          initialDelay: 500,
          maxDelay: 5000,
          shouldRetry: (err) => {
            if (err?.response) {
              const status = err.response.status;
              return status >= 500 && status < 600;
            }
            return true;
          }
        }
      }
    };
  }

  /**
   * 初始化适配器
   * @returns {Promise<void>} 初始化结果
   */
  async initialize() {
    logger.info('✅ 飞书 SDK 适配器初始化完成');
  }

  /**
   * 创建 HTTP 客户端
   * @returns {object} HTTP 客户端实例
   */
  createClient() {
    return new Lark.Client(this.baseConfig);
  }

  /**
   * 创建 WebSocket 客户端
   * @returns {object} WebSocket 客户端实例
   */
  createWSClient() {
    const wsClientConfig = Object.assign({}, this.baseConfig, {
      loggerLevel: Lark.LoggerLevel.debug,
      retryConfig: {
        maxAttempts: 10,
        initialDelay: 1000,
        maxDelay: 30000
      },
      heartbeatInterval: 30000,
      autoReconnect: true
    });
    return new Lark.WSClient(wsClientConfig);
  }

  /**
   * 发送消息
   * @param {object} client - 客户端实例
   * @param {object} params - 消息参数
   * @returns {Promise<object>} 发送结果
   */
  async sendMessage(client, params) {
    const { chatId, content, msgType = 'text' } = params;
    
    return await client.request({
      url: '/open-apis/im/v1/messages',
      method: 'POST',
      body: {
        receive_id: chatId,
        msg_type: msgType,
        content: JSON.stringify(content)
      }
    });
  }

  /**
   * 更新消息卡片
   * @param {object} client - 客户端实例
   * @param {object} params - 更新参数
   * @returns {Promise<object>} 更新结果
   */
  async updateCard(client, params) {
    const { cardId, openMessageId, content } = params;
    
    // 根据参数选择合适的更新方式
    if (openMessageId) {
      // 使用 open_message_id 更新卡片
      return await client.request({
        url: `/open-apis/im/v1/messages/${openMessageId}/update`,
        method: 'PUT',
        body: {
          card: JSON.stringify(content)
        }
      });
    } else if (cardId) {
      // 使用 card_id 更新卡片
      return await client.request({
        url: `/open-apis/interactive/v1/cards/${cardId}/update`,
        method: 'POST',
        body: {
          card: JSON.stringify(content)
        }
      });
    }
    
    throw new Error('更新卡片必须提供 cardId 或 openMessageId');
  }

  /**
   * 获取多维表格记录
   * @param {object} client - 客户端实例
   * @param {object} params - 查询参数
   * @returns {Promise<object>} 查询结果
   */
  async getBitableRecords(client, params) {
    const { baseId, tableId, filter = '', pageSize = 100, pageToken = '' } = params;
    
    return await client.request({
      url: `/open-apis/bitable/v1/apps/${baseId}/tables/${tableId}/records`,
      method: 'GET',
      params: {
        filter,
        page_size: pageSize,
        page_token: pageToken
      }
    });
  }

  /**
   * 添加多维表格记录
   * @param {object} client - 客户端实例
   * @param {object} params - 添加参数
   * @returns {Promise<object>} 添加结果
   */
  async addBitableRecord(client, params) {
    const { baseId, tableId, fields } = params;
    
    return await client.request({
      url: `/open-apis/bitable/v1/apps/${baseId}/tables/${tableId}/records`,
      method: 'POST',
      body: {
        fields
      }
    });
  }

  /**
   * 更新多维表格记录
   * @param {object} client - 客户端实例
   * @param {object} params - 更新参数
   * @returns {Promise<object>} 更新结果
   */
  async updateBitableRecord(client, params) {
    const { baseId, tableId, recordId, fields } = params;
    
    return await client.request({
      url: `/open-apis/bitable/v1/apps/${baseId}/tables/${tableId}/records/${recordId}`,
      method: 'PUT',
      body: {
        fields
      }
    });
  }

  /**
   * 删除多维表格记录
   * @param {object} client - 客户端实例
   * @param {object} params - 删除参数
   * @returns {Promise<object>} 删除结果
   */
  async deleteBitableRecord(client, params) {
    const { baseId, tableId, recordId } = params;
    
    return await client.request({
      url: `/open-apis/bitable/v1/apps/${baseId}/tables/${tableId}/records/${recordId}`,
      method: 'DELETE'
    });
  }

  /**
   * 获取用户信息
   * @param {object} client - 客户端实例
   * @param {string} userId - 用户ID
   * @param {string} [userType='open_id'] - 用户ID类型
   * @returns {Promise<object>} 用户信息
   */
  async getUserInfo(client, userId, userType = 'open_id') {
    return await client.request({
      url: `/open-apis/contact/v3/users/${userId}`,
      method: 'GET',
      params: {
        user_id_type: userType
      }
    });
  }
}

module.exports = LarkAdapter;
