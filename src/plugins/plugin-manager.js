const fs = require('fs');
const path = require('path');
const { logger } = require('../utils');

/**
 * 事件插件管理器，用于加载和管理事件插件
 */
class PluginManager {
  constructor() {
    this.plugins = new Map(); // 存储已加载的插件
    this.eventHandlers = new Map(); // 存储事件处理器映射
    this.pluginDir = path.join(__dirname, 'events'); // 事件插件目录
    this.configPath = path.join(__dirname, 'plugin-config.json'); // 插件配置文件路径
  }

  /**
   * 初始化插件管理器
   * @returns {Promise<void>} 初始化结果
   */
  async initialize() {
    // 创建插件目录（如果不存在）
    if (!fs.existsSync(this.pluginDir)) {
      fs.mkdirSync(this.pluginDir, { recursive: true });
    }

    // 加载插件配置
    await this.loadPluginConfig();

    // 加载所有插件
    await this.loadAllPlugins();

    logger.info(`✅ 插件管理器初始化完成，已加载 ${this.plugins.size} 个插件，注册了 ${this.eventHandlers.size} 个事件处理器`);
  }

  /**
   * 加载插件配置文件
   * @returns {Promise<void>} 加载结果
   */
  async loadPluginConfig() {
    if (fs.existsSync(this.configPath)) {
      try {
        const configContent = fs.readFileSync(this.configPath, 'utf8');
        const config = JSON.parse(configContent);
        
        // 处理插件配置
        if (config.plugins && Array.isArray(config.plugins)) {
          for (const pluginConfig of config.plugins) {
            await this.registerPluginFromConfig(pluginConfig);
          }
        }
        
        logger.info(`✅ 成功加载插件配置，共 ${config.plugins?.length || 0} 个插件配置`);
      } catch (error) {
        logger.error(`❌ 加载插件配置失败: ${error.message}`);
      }
    } else {
      logger.warn(`⚠️  插件配置文件不存在，创建默认配置文件`);
      await this.createDefaultConfig();
    }
  }

  /**
   * 创建默认插件配置文件
   * @returns {Promise<void>} 创建结果
   */
  async createDefaultConfig() {
    const defaultConfig = {
      plugins: [
        {
          name: 'message-receive-plugin',
          file: 'message-receive-plugin.js',
          enabled: true,
          events: ['im.message.receive_v1']
        },
        {
          name: 'bitable-record-changed-plugin',
          file: 'bitable-record-changed-plugin.js',
          enabled: true,
          events: ['drive.file.bitable_record_changed_v1']
        },
        {
          name: 'bitable-field-changed-plugin',
          file: 'bitable-field-changed-plugin.js',
          enabled: true,
          events: ['drive.file.bitable_field_changed_v1']
        },
        {
          name: 'card-callback-plugin',
          file: 'card-callback-plugin.js',
          enabled: true,
          events: ['interactive.message.callback_v1', 'card.action.trigger']
        }
      ]
    };

    fs.writeFileSync(this.configPath, JSON.stringify(defaultConfig, null, 2), 'utf8');
    logger.info(`✅ 创建默认插件配置文件成功`);
  }

  /**
   * 从配置注册插件
   * @param {object} pluginConfig - 插件配置
   * @returns {Promise<void>} 注册结果
   */
  async registerPluginFromConfig(pluginConfig) {
    const { name, file, enabled, events } = pluginConfig;
    
    if (!enabled) {
      logger.info(`⚠️  插件 ${name} 已禁用，跳过加载`);
      return;
    }

    try {
      const pluginPath = path.join(this.pluginDir, file);
      if (fs.existsSync(pluginPath)) {
        // 加载插件
        const plugin = require(pluginPath);
        
        // 验证插件结构
        if (plugin.name && plugin.handleEvent) {
          // 注册插件
          this.plugins.set(name, plugin);
          
          // 注册事件处理器，绑定插件实例作为this上下文
          if (events && Array.isArray(events)) {
            for (const eventType of events) {
              this.registerEventHandler(eventType, plugin.handleEvent.bind(plugin));
            }
          }
          
          logger.info(`✅ 成功注册插件: ${name}，事件: ${events.join(', ')}`);
        } else {
          logger.error(`❌ 插件 ${name} 结构不正确，缺少 name 或 handleEvent 方法`);
        }
      } else {
        logger.error(`❌ 插件文件不存在: ${pluginPath}`);
      }
    } catch (error) {
      logger.error(`❌ 注册插件 ${name} 失败: ${error.message}`);
    }
  }

  /**
   * 加载所有插件
   * @returns {Promise<void>} 加载结果
   */
  async loadAllPlugins() {
    try {
      const files = fs.readdirSync(this.pluginDir);
      for (const file of files) {
        if (file.endsWith('.js')) {
          const pluginPath = path.join(this.pluginDir, file);
          try {
            const plugin = require(pluginPath);
            if (plugin.name && plugin.handleEvent) {
              this.plugins.set(plugin.name, plugin);
              logger.info(`✅ 自动加载插件: ${plugin.name}`);
            }
          } catch (error) {
            logger.error(`❌ 加载插件 ${file} 失败: ${error.message}`);
          }
        }
      }
    } catch (error) {
      logger.error(`❌ 读取插件目录失败: ${error.message}`);
    }
  }

  /**
   * 注册事件处理器
   * @param {string} eventType - 事件类型
   * @param {Function} handler - 事件处理函数
   */
  registerEventHandler(eventType, handler) {
    if (!this.eventHandlers.has(eventType)) {
      this.eventHandlers.set(eventType, []);
    }
    this.eventHandlers.get(eventType).push(handler);
  }

  /**
   * 获取事件处理器
   * @param {string} eventType - 事件类型
   * @returns {Array<Function>} 事件处理函数列表
   */
  getEventHandlers(eventType) {
    return this.eventHandlers.get(eventType) || [];
  }

  /**
   * 处理事件
   * @param {string} eventType - 事件类型
   * @param {object} eventData - 事件数据
   * @returns {Promise<void>} 处理结果
   */
  async handleEvent(eventType, eventData) {
    const handlers = this.getEventHandlers(eventType);
    for (const handler of handlers) {
      try {
        await handler(eventType, eventData);
      } catch (error) {
        logger.error(`❌ 执行事件处理器失败 (${eventType}): ${error.message}`);
      }
    }
  }

  /**
   * 获取所有已注册的事件类型
   * @returns {Array<string>} 事件类型列表
   */
  getRegisteredEvents() {
    return Array.from(this.eventHandlers.keys());
  }

  /**
   * 获取插件管理器状态
   * @returns {object} 状态信息
   */
  getStatus() {
    return {
      plugins: this.plugins.size,
      eventHandlers: this.eventHandlers.size,
      registeredEvents: this.getRegisteredEvents()
    };
  }
}

// 创建插件管理器单例
const pluginManager = new PluginManager();

module.exports = pluginManager;