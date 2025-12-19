class StrategyManager {
  constructor() {
    this.strategies = new Map();
  }

  /**
   * 注册策略
   * @param {string} action - 动作类型
   * @param {object} strategy - 策略对象
   */
  register(action, strategy) {
    this.strategies.set(action, strategy);
  }

  /**
   * 获取策略
   * @param {string} action - 动作类型
   * @returns {object|null} 策略对象
   */
  getStrategy(action) {
    return this.strategies.get(action) || null;
  }

  /**
   * 执行策略
   * @param {string} action - 动作类型
   * @param {object} context - 上下文对象
   * @returns {Promise<any>} 执行结果
   */
  async execute(action, context) {
    const strategy = this.getStrategy(action);
    if (strategy) {
      return await strategy.execute(context);
    }
    throw new Error(`Unknown action: ${action}`);
  }

  /**
   * 获取动作名称
   * @param {string} action - 动作类型
   * @param {object} context - 上下文对象
   * @returns {string} 动作名称
   */
  getActionName(action, context) {
    const strategy = this.getStrategy(action);
    if (strategy && strategy.getActionName) {
      return strategy.getActionName(context);
    }
    return `未知操作: ${action}`;
  }
}

// 创建单例实例
const strategyManager = new StrategyManager();

// 导出单例实例
module.exports = strategyManager;
