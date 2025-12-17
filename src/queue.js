// 统一队列入口，所有任务都通过 pushJob 函数添加到队列
// 实际队列实现位于 src/infra/queue.js
const { pushJob, getQueueStatus, on, off } = require('./infra/queue');

// 导出队列实例
// 为了保持兼容性，继续导出 ioQueue，但实际使用的是新的队列实现
// 这个导出将在后续版本中移除
exports.ioQueue = {
  add: (fn, options = {}) => {
    return pushJob(fn, options);
  }
};

// 导出新的队列API，推荐使用这些API
exports.pushJob = pushJob;
exports.getQueueStatus = getQueueStatus;
exports.onQueueEvent = on;
exports.offQueueEvent = off;
