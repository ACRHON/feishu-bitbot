const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// PID文件路径
const PID_FILE = path.join(__dirname, '../.pid');

/**
 * 检查进程是否存在
 * @param {number} pid - 进程ID
 * @returns {boolean} 进程是否存在
 */
function isProcessRunning(pid) {
  try {
    // Windows系统使用tasklist命令检查进程
    execSync(`tasklist /fi "PID eq ${pid}"`, { stdio: 'ignore' });
    return true;
  } catch (error) {
    return false;
  }
}

/**
 * 获取当前项目相关的Node.js进程
 * @returns {Array<number>} 进程ID列表
 */
function getProjectRelatedProcesses() {
  // 安全模式：只返回空数组，不检查所有Node进程
  // 这种方式最安全，不会影响其他Node程序
  // 我们只通过PID文件来管理进程，不检查系统中的所有Node进程
  return [];
}

/**
 * 终止指定进程
 * @param {number} pid - 进程ID
 */
function killProcess(pid) {
  try {
    execSync(`taskkill /pid ${pid} /f`, { stdio: 'ignore' });
    console.log(`✅ 成功终止进程: ${pid}`);
  } catch (error) {
    console.error(`❌ 终止进程 ${pid} 失败:`, error.message);
  }
}

/**
 * 清理与当前项目相关的旧Node进程
 */
function cleanOldProcesses() {
  const relatedProcesses = getProjectRelatedProcesses();
  
  if (relatedProcesses.length > 0) {
    console.log(`⚠️  发现 ${relatedProcesses.length} 个与当前项目相关的旧Node进程，准备清理:`);
    relatedProcesses.forEach(pid => {
      killProcess(pid);
    });
  } else {
    console.log(`✅ 未发现与当前项目相关的旧Node进程`);
  }
}

/**
 * 初始化进程守护
 * @returns {boolean} 是否可以继续运行
 */
function initProcessGuard() {
  console.log('🔒 初始化进程守护...');
  
  // 首先检查PID文件
  if (fs.existsSync(PID_FILE)) {
    try {
      // 读取旧的PID
      const oldPid = parseInt(fs.readFileSync(PID_FILE, 'utf8'), 10);
      
      if (isProcessRunning(oldPid)) {
        console.log(`⚠️  发现已有实例在运行 (PID: ${oldPid})，尝试终止它`);
        // 尝试杀死旧实例
        killProcess(oldPid);
        // 等待一段时间，确保旧进程被终止
        setTimeout(() => {}, 1000);
        // 再次检查旧进程是否仍在运行
        if (isProcessRunning(oldPid)) {
          console.error(`❌ 无法终止旧实例 (PID: ${oldPid})，尝试清理所有相关Node进程`);
        } else {
          console.log(`✅ 成功终止旧实例 (PID: ${oldPid})`);
        }
      } 
      // 删除旧的PID文件
      console.log(`⚠️  删除旧PID文件`);
      fs.unlinkSync(PID_FILE);
    } catch (error) {
      console.error(`❌ 处理PID文件失败:`, error.message);
      // 无论如何都删除损坏的PID文件
      try {
        fs.unlinkSync(PID_FILE);
      } catch (e) {
        // 忽略删除错误
      }
    }
  }
  
  // 清理所有旧的Node进程
  cleanOldProcesses();
  
  // 创建新的PID文件
  fs.writeFileSync(PID_FILE, process.pid.toString());
  console.log(`✅ 进程守护初始化成功，PID: ${process.pid}，PID文件已创建: ${PID_FILE}`);
  
  // 注册退出事件，确保PID文件被删除
  process.on('exit', () => {
    try {
      if (fs.existsSync(PID_FILE)) {
        fs.unlinkSync(PID_FILE);
        console.log(`✅ 进程退出，PID文件已删除`);
      }
    } catch (error) {
      console.error(`❌ 删除PID文件失败:`, error.message);
    }
  });
  
  // 注册SIGINT事件（Ctrl+C）
  process.on('SIGINT', () => {
    console.log(`\n🔴 收到SIGINT信号，准备退出`);
    process.exit(0);
  });
  
  // 注册SIGTERM事件
  process.on('SIGTERM', () => {
    console.log(`\n🔴 收到SIGTERM信号，准备退出`);
    process.exit(0);
  });
  
  // 注册未捕获异常事件
  process.on('uncaughtException', (error) => {
    console.error(`\n💥 未捕获异常:`, error.message);
    console.error(error.stack);
    process.exit(1);
  });
  
  // 注册未处理的Promise拒绝事件
  process.on('unhandledRejection', (reason, promise) => {
    console.error(`\n💥 未处理的Promise拒绝:`, reason);
    process.exit(1);
  });
  
  return true;
}

module.exports = {
  initProcessGuard
};
