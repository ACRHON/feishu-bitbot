const NodeCache = require('node-cache'); 

// 进程级内存缓存，用于存储已签到/请假的学员信息
exports.signCache = new Map();   // key = `${recordId}:${studentId}`
