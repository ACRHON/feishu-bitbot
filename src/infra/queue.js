const PQueue = require('p-queue').default;
const EventEmitter = require('events');

// 创建队列实例
const queue = new PQueue({
  concurrency: 5, // 并发数，根据实际情况调整
  timeout: 30000, // 任务超时时间，30秒
  throwOnTimeout: false, // 超时不抛出异常，只触发timeout事件
  autoStart: true // 自动开始处理任务
});

// 创建事件发射器
const queueEvents = new EventEmitter();

// 添加任务完成事件监听
queue.on('completed', (result, options) => {
  const traceId = options?.traceId || 'unknown';
  queueEvents.emit('completed', {
    traceId,
    jobId: Math.random().toString(36).substr(2, 9), // 生成随机jobId
    result,
    timestamp: new Date().toISOString()
  });
});

// 添加任务失败事件监听
queue.on('error', (error, options) => {
  const traceId = options?.traceId || 'unknown';
  queueEvents.emit('error', {
    traceId,
    jobId: Math.random().toString(36).substr(2, 9), // 生成随机jobId
    error: error.message,
    stack: error.stack,
    timestamp: new Date().toISOString()
  });
});

// 添加任务超时事件监听
queue.on('timeout', (options) => {
  const traceId = options?.traceId || 'unknown';
  queueEvents.emit('error', {
    traceId,
    jobId: Math.random().toString(36).substr(2, 9), // 生成随机jobId
    error: 'Task timed out after 30000 milliseconds',
    stack: 'TimeoutError: Task timed out after 30000 milliseconds',
    timestamp: new Date().toISOString()
  });
});

// 添加任务开始事件监听
queue.on('add', (fn, options) => {
  const traceId = options?.traceId || 'unknown';
  queueEvents.emit('add', {
    traceId,
    jobId: Math.random().toString(36).substr(2, 9), // 生成随机jobId
    jobName: options?.jobName || 'unknown',
    timestamp: new Date().toISOString()
  });
});

/**
 * 推送任务到队列
 * @param {Function} fn - 要执行的任务函数
 * @param {Object} options - 任务选项
 * @param {string} options.traceId - 追踪ID，用于日志关联
 * @param {string} options.jobName - 任务名称，用于日志
 * @param {number} options.priority - 任务优先级，值越小优先级越高
 * @returns {Promise<any>} 任务执行结果
 */
exports.pushJob = async function (fn, options = {}) {
  const {
    traceId = `job_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    jobName = fn.name || 'anonymous',
    priority = 0
  } = options;

  try {
    // 将任务添加到队列
    const result = await queue.add(fn, {
      priority,
      traceId,
      jobName
    });

    return result;
  } catch (error) {
    // 重新抛出错误，让调用方处理
    throw error;
  }
};

/**
 * 获取队列状态
 * @returns {Object} 队列状态信息
 */
exports.getQueueStatus = function () {
  return {
    size: queue.size,
    pending: queue.pending,
    concurrency: queue.concurrency,
    isPaused: queue.isPaused
  };
};

/**
 * 监听队列事件
 * @param {string} event - 事件名称
 * @param {Function} listener - 事件监听器
 */
exports.on = function (event, listener) {
  queueEvents.on(event, listener);
};

/**
 * 移除队列事件监听器
 * @param {string} event - 事件名称
 * @param {Function} listener - 事件监听器
 */
exports.off = function (event, listener) {
  queueEvents.off(event, listener);
};
