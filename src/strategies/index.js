const strategyManager = require('./strategy-manager');

// 导入所有策略
const signInStrategy = require('./sign-in-strategy');
const leaveStrategy = require('./leave-strategy');
const signInAllStrategy = require('./sign-in-all-strategy');
const addMakeupStrategy = require('./add-makeup-strategy');
const makeupSignStrategy = require('./makeup-sign-strategy');

// 注册策略
function registerStrategies() {
  // 注册签到策略
  signInStrategy.actionTypes.forEach(action => {
    strategyManager.register(action, signInStrategy);
  });
  
  // 注册请假策略
  leaveStrategy.actionTypes.forEach(action => {
    strategyManager.register(action, leaveStrategy);
  });
  
  // 注册全部签到策略
  signInAllStrategy.actionTypes.forEach(action => {
    strategyManager.register(action, signInAllStrategy);
  });
  
  // 注册添加补课策略
  addMakeupStrategy.actionTypes.forEach(action => {
    strategyManager.register(action, addMakeupStrategy);
  });
  
  // 注册补签策略
  makeupSignStrategy.actionTypes.forEach(action => {
    strategyManager.register(action, makeupSignStrategy);
  });
}

// 初始化策略
registerStrategies();

// 导出策略管理器
module.exports = strategyManager;
