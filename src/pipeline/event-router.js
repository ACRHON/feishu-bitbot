const HandlerBase = require('./handler-base');
const { logger } = require('../utils');
const pluginManager = require('../plugins/plugin-manager');
const strategyManager = require('../strategies');

/**
 * 事件路由处理器
 */
class EventRouter extends HandlerBase {
  /**
   * 处理事件路由
   * @param {object} context - 事件上下文
   * @returns {Promise<boolean>} 路由结果
   */
  async process(context) {
    logger.debug(`🚦 开始路由事件: ${context.eventType}`);
    
    // 1. 首先尝试使用策略管理器处理
    const strategyResult = await this.handleWithStrategy(context);
    if (strategyResult) {
      logger.debug(`✅ 事件通过策略管理器处理完成: ${context.eventType}`);
      return true;
    }
    
    // 2. 然后尝试使用插件系统处理
    const pluginResult = await this.handleWithPlugins(context);
    if (pluginResult) {
      logger.debug(`✅ 事件通过插件系统处理完成: ${context.eventType}`);
      return true;
    }
    
    // 3. 如果没有找到处理器，记录警告
    logger.warn(`⚠️  未找到事件处理器: ${context.eventType}`);
    
    return true;
  }
  
  /**
   * 使用策略管理器处理事件
   * @param {object} context - 事件上下文
   * @returns {Promise<boolean>} 处理结果
   */
  async handleWithStrategy(context) {
    try {
      // 注意：对于card.action.trigger事件，我们不直接使用策略管理器处理
      // 而是让它通过插件系统处理，因为card-callback-plugin.js已经正确处理了这个事件
      // 这里主要处理其他类型的事件
      if (context.eventType === 'card.action.trigger') {
        // 卡片动作事件通过插件系统处理
        return false;
      }
      
      // 根据事件类型获取对应的策略
      const strategy = strategyManager.getStrategy(context.eventType);
      if (strategy) {
        logger.debug(`🎯 找到事件策略: ${context.eventType} -> ${strategy.name}`);
        await strategy.execute(context);
        return true;
      }
      
      return false;
    } catch (error) {
      logger.error(`❌ 策略处理事件失败: ${error.message}`);
      // 策略处理失败，继续尝试插件处理
      return false;
    }
  }
  
  /**
   * 使用插件系统处理事件
   * @param {object} context - 事件上下文
   * @returns {Promise<boolean>} 处理结果
   */
  async handleWithPlugins(context) {
    try {
      const handlers = pluginManager.getEventHandlers(context.eventType);
      if (handlers && handlers.length > 0) {
        logger.debug(`🧩 找到 ${handlers.length} 个事件插件处理器`);
        
        // 将解析后的事件数据添加到eventData中，以便插件使用
        context.eventData.parsedEvent = context.parsedEvent;
        
        await pluginManager.handleEvent(context.eventType, context.eventData);
        return true;
      }
      
      return false;
    } catch (error) {
      logger.error(`❌ 插件处理事件失败: ${error.message}`);
      // 插件处理失败，返回false表示未处理
      return false;
    }
  }
}

module.exports = EventRouter;
