const { logger } = require('../utils');
const EventValidator = require('./event-validator');
const EventParser = require('./event-parser');
const EventRouter = require('./event-router');

/**
 * 事件流水线管理器
 */
class PipelineManager {
  constructor() {
    this.handlers = [];
    this.pipeline = null;
    this.isInitialized = false;
  }

  /**
   * 初始化流水线
   */
  initialize() {
    if (this.isInitialized) {
      return;
    }
    
    logger.info('🏗️  初始化事件流水线...');
    
    // 创建默认处理器链
    this.buildDefaultPipeline();
    
    this.isInitialized = true;
    logger.info('✅ 事件流水线初始化完成');
  }

  /**
   * 构建默认流水线
   */
  buildDefaultPipeline() {
    // 创建处理器实例
    const validator = new EventValidator();
    const parser = new EventParser();
    const router = new EventRouter();
    
    // 构建责任链
    validator.setNext(parser).setNext(router);
    
    // 保存流水线
    this.pipeline = validator;
    this.handlers = [validator, parser, router];
    
    logger.debug('🔗 流水线构建完成: EventValidator → EventParser → EventRouter');
  }

  /**
   * 执行事件流水线
   * @param {string} eventType - 事件类型
   * @param {object} eventData - 事件数据
   * @param {object} [options] - 执行选项
   * @param {object} [options.rawRequest] - 原始请求对象
   * @returns {Promise<object>} 处理结果
   */
  async execute(eventType, eventData, options = {}) {
    if (!this.isInitialized) {
      this.initialize();
    }
    
    const startTime = Date.now();
    logger.info(`🚀 开始执行事件流水线: ${eventType}`);
    
    // 创建事件上下文
    const context = {
      eventType,
      eventData,
      rawRequest: options.rawRequest,
      startTime,
      // 可以添加更多上下文信息
      requestId: this.generateRequestId(),
      metadata: {}
    };
    
    try {
      // 执行流水线
      const result = await this.pipeline.handle(context);
      
      const endTime = Date.now();
      logger.info(`✅ 事件流水线执行完成: ${eventType}，耗时: ${endTime - startTime}ms`);
      
      return {
        success: true,
        context,
        result,
        duration: endTime - startTime
      };
    } catch (error) {
      const endTime = Date.now();
      logger.error(`❌ 事件流水线执行失败: ${eventType}，耗时: ${endTime - startTime}ms，错误: ${error.message}`);
      logger.error(error.stack);
      
      return {
        success: false,
        context,
        error: error.message,
        stack: error.stack,
        duration: endTime - startTime
      };
    }
  }

  /**
   * 生成请求ID
   * @returns {string} 请求ID
   */
  generateRequestId() {
    return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * 添加自定义处理器到流水线
   * @param {object} handler - 自定义处理器实例
   * @param {string} [position] - 插入位置: 'start' | 'end' | 'after:HandlerName' | 'before:HandlerName'
   */
  addHandler(handler, position = 'end') {
    if (!this.isInitialized) {
      this.initialize();
    }
    
    // 简单实现，只支持添加到末尾
    if (position === 'end') {
      // 找到最后一个处理器
      let lastHandler = this.pipeline;
      while (lastHandler.nextHandler) {
        lastHandler = lastHandler.nextHandler;
      }
      lastHandler.setNext(handler);
      this.handlers.push(handler);
    }
    
    logger.info(`🔌 自定义处理器已添加到流水线: ${handler.name}`);
  }

  /**
   * 获取流水线状态
   * @returns {object} 流水线状态
   */
  getStatus() {
    return {
      isInitialized: this.isInitialized,
      handlerCount: this.handlers.length,
      handlers: this.handlers.map(handler => handler.name)
    };
  }
}

// 创建单例实例
const pipelineManager = new PipelineManager();

module.exports = pipelineManager;
