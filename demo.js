const axios = require("axios");

// === input params start
const appID = process.env.APP_ID; // app_id, required, 应用 ID
// 应用唯一标识，创建应用后获得。有关app_id 的详细介绍。请参考通用参数https://open.feishu.cn/document/ukTMukTMukTM/uYTM5UjL2ETO14iNxkTN/terminology。
const appSecret = process.env.APP_SECRET; // app_secret, required, 应用 secret
// 应用秘钥，创建应用后获得。有关 app_secret 的详细介绍，请参考https://open.feishu.cn/document/ukTMukTMukTM/uYTM5UjL2ETO14iNxkTN/terminology。
const baseUrl = process.env.BASE_URL; // string, required, 多维表格 URL
// 多维表格 App 的唯一标识。不同形态的多维表格，其 app_token 的获取方式不同：- 如果多维表格的 URL 以 ==**feishu.cn/base**== 开头，该多维表格的 app_token 是下图高亮部分：![app_token.png](//sf3-cn.feishucdn.com/obj/open-platform-opendoc/6916f8cfac4045ba6585b90e3afdfb0a_GxbfkJHZBa.png?height=766&lazyload=true&width=3004)- 如果多维表格的 URL 以 ==**feishu.cn/wiki**== 开头，你需调用知识库相关[获取知识空间节点信息](https://go.feishu.cn/s/65W4PEw1g04)接口获取多维表格的 app_token。当 obj_type 的值为 bitable 时，obj_token 字段的值才是多维表格的 app_token。了解更多，参考[多维表格 app_token 获取方式](https://go.feishu.cn/s/671HilYws03#-752212c)。
const managerOpenID = process.env.MANAGER_OPEN_ID; // open_id, required, 负责人 Open ID
// 标识一个用户在某个应用中的身份。同一个用户在不同应用中的 Open ID 不同。[了解更多：如何获取 Open ID](https://go.feishu.cn/s/6dXEOYS0I01)
const teacherFieldName = process.env.TEACHER_FIELD_NAME || "老师"; // string, required, 老师字段名称
// 多维表格中存储老师信息的字段名称
const courseTimeFieldName = process.env.COURSE_TIME_FIELD_NAME || "课程时间"; // string, required, 课程时间字段名称
// 多维表格中存储课程时间信息的字段名称
const courseNameFieldName = process.env.COURSE_NAME_FIELD_NAME || "课程名称"; // string, required, 课程名称字段名称
// 多维表格中存储课程名称信息的字段名称
// === input params end

// 把错误信息和排查建议打印出来，方便排查
function axiosErrorLog(response) {
  const data = response?.data;
  if (data?.error) {
    console.error("Error:", data);
  }
}

// 获取 tenant_access_token
async function getTenantAccessToken(appID, appSecret) {
  const url =
    "https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal";

  const payload = {
    app_id: appID,
    app_secret: appSecret,
  };

  try {
    const response = await axios.post(url, payload, {
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });

    const result = response.data;
    if (result.code !== 0) {
      console.error("Error:", result);
      throw new Error(`failed to get tenant_access_token: ${result.msg}`);
    }
    return result.tenant_access_token;
  } catch (error) {
    axiosErrorLog(error.response);
    throw new Error(`Error getting tenant_access_token: ${error.message}`);
  }
}

/**
 * 获取知识空间节点信息
 * @param {string} tenantAccessToken
 * @param {string} nodeToken
 * @returns {Promise<object>} 返回 node 对象
 */
async function getWikiNodeInfo(tenantAccessToken, nodeToken) {
  // 文档：https://open.feishu.cn/document/ukTMukTMukTM/uUDN04SN0QjL1QDN/wiki-v2/space/get_node
  const url = `https://open.feishu.cn/open-apis/wiki/v2/spaces/get_node?token=${encodeURIComponent(
    nodeToken
  )}`;
  const headers = {
    Authorization: `Bearer ${tenantAccessToken}`,
    "Content-Type": "application/json; charset=utf-8",
  };

  try {
    console.log("GET:", url);
    const response = await axios.get(url, { headers });
    const result = response.data;
    if (result.code !== 0) {
      console.error("ERROR: 获取知识空间节点信息失败", result);
      throw new Error(`failed to get wiki node info: ${result.msg}`);
    }
    if (!result.data || !result.data.node) {
      throw new Error("未获取到节点信息");
    }
    console.log("节点信息获取成功:", {
      node_token: result.data.node.node_token,
      obj_type: result.data.node.obj_type,
      obj_token: result.data.node.obj_token,
      title: result.data.node.title,
    });
    return result.data.node;
  } catch (error) {
    axiosErrorLog(error.response);
    throw new Error(`Error getting wiki node info: ${error.message}`);
  }
}

// 解析多维表格参数
async function parseBaseUrl(tenantAccessToken, baseUrlString) {
  const baseUrl = new URL(baseUrlString);
  const pathname = baseUrl.pathname;
  let appToken = baseUrl.pathname.split("/").at(-1);

  if (pathname.includes("/wiki/")) {
    const nodeInfo = await getWikiNodeInfo(tenantAccessToken, appToken);
    appToken = nodeInfo.obj_token;
  }

  const viewID = baseUrl.searchParams.get("view");
  const tableID = baseUrl.searchParams.get("table");
  return { appToken, tableID, viewID };
}

// 从多维表格获取课程与老师信息
async function getCourseRecords(tenantAccessToken, appToken, tableID) {
  let hasMore = true;
  let pageToken = "";
  let records = [];

  while (hasMore) {
    const url = `https://open.feishu.cn/open-apis/bitable/v1/apps/${appToken}/tables/${tableID}/records/search`;
    
    const payload = {
      field_names: [teacherFieldName, courseTimeFieldName, courseNameFieldName],
      filter: {
        conjunction: "and",
        conditions: [
          {
            field_name: courseTimeFieldName,
            operator: "isGreater",
            value: [String(Math.floor(Date.now()/1000))]
          }
        ]
      }
    };

    const headers = {
      Authorization: `Bearer ${tenantAccessToken}`,
      "Content-Type": "application/json; charset=utf-8",
    };

    try {
      console.log("POST:", url);
      console.log("请求参数:", JSON.stringify(payload));
      const response = await axios.post(url, payload, { headers });
      const result = response.data;

      if (result.code !== 0) {
        const error = new Error(`failed to get records: ${result.msg}`);
        error.response = response;
        axiosErrorLog(error.response);
        throw error;
      }

      console.log("获取记录成功，数量:", result.data.items.length);
      records = records.concat(result.data.items);
      hasMore = result.data.has_more;
      pageToken = result.data.page_token;
    } catch (error) {
      axiosErrorLog(error.response);
      throw new Error(`Error getting records: ${error.message}`);
    }
  }

  console.log("所有课程记录获取完成，总数:", records.length);
  return records;
}

// 为老师创建专属共享日历
async function createTeacherCalendar(tenantAccessToken, teacherName) {
  const url = "https://open.feishu.cn/open-apis/calendar/v4/calendars";
  
  const payload = {
    summary: `${teacherName}的课程日历`,
    permissions: "private",
    description: `仅${teacherName}可见的课程日程`
  };

  const headers = {
    Authorization: `Bearer ${tenantAccessToken}`,
    "Content-Type": "application/json; charset=utf-8",
  };

  try {
    console.log("POST:", url);
    console.log("请求参数:", JSON.stringify(payload));
    const response = await axios.post(url, payload, { headers });
    const result = response.data;

    if (result.code !== 0) {
      console.error("Error:", result);
      throw new Error(`failed to create calendar: ${result.msg}`);
    }
    
    console.log(`为老师${teacherName}创建日历成功，日历ID:`, result.data.calendar.calendar_id);
    return result.data.calendar.calendar_id;
  } catch (error) {
    axiosErrorLog(error.response);
    throw new Error(`Error creating calendar: ${error.message}`);
  }
}

// 配置日历访问权限（老师与负责人）
async function setCalendarPermissions(tenantAccessToken, calendarId, teacherOpenID, managerOpenID) {
  // 给老师配置 reader 权限
  const teacherAclUrl = `https://open.feishu.cn/open-apis/calendar/v4/calendars/${calendarId}/acls`;
  const teacherPayload = {
    role: "reader",
    scope: {
      type: "user",
      user_id: teacherOpenID
    }
  };

  const headers = {
    Authorization: `Bearer ${tenantAccessToken}`,
    "Content-Type": "application/json; charset=utf-8",
  };

  try {
    console.log("POST:", teacherAclUrl);
    console.log("给老师配置权限参数:", JSON.stringify(teacherPayload));
    const teacherResponse = await axios.post(teacherAclUrl, teacherPayload, { headers });
    const teacherResult = teacherResponse.data;

    if (teacherResult.code !== 0) {
      console.error("Error:", teacherResult);
      throw new Error(`failed to set teacher permission: ${teacherResult.msg}`);
    }
    
    console.log(`给老师${teacherOpenID}设置reader权限成功`);
  } catch (error) {
    axiosErrorLog(error.response);
    throw new Error(`Error setting teacher permission: ${error.message}`);
  }

  // 给负责人配置 owner 权限
  const managerPayload = {
    role: "owner",
    scope: {
      type: "user",
      user_id: managerOpenID
    }
  };

  try {
    console.log("POST:", teacherAclUrl);
    console.log("给负责人配置权限参数:", JSON.stringify(managerPayload));
    const managerResponse = await axios.post(teacherAclUrl, managerPayload, { headers });
    const managerResult = managerResponse.data;

    if (managerResult.code !== 0) {
      console.error("Error:", managerResult);
      throw new Error(`failed to set manager permission: ${managerResult.msg}`);
    }
    
    console.log(`给负责人${managerOpenID}设置owner权限成功`);
  } catch (error) {
    axiosErrorLog(error.response);
    throw new Error(`Error setting manager permission: ${error.message}`);
  }
}

// 为老师创建课程日程提醒
async function createCourseEvent(tenantAccessToken, calendarId, courseName, startTime, endTime, teacherName) {
  const url = `https://open.feishu.cn/open-apis/calendar/v4/calendars/${calendarId}/events`;
  
  const payload = {
    summary: courseName,
    description: `课程名称：${courseName}；老师：${teacherName}`,
    start_time: {
      timestamp: String(startTime),
      timezone: "Asia/Shanghai"
    },
    end_time: {
      timestamp: String(endTime),
      timezone: "Asia/Shanghai"
    },
    reminders: [{ minutes: 30 }],
    visibility: "default",
    free_busy_status: "busy"
  };

  const headers = {
    Authorization: `Bearer ${tenantAccessToken}`,
    "Content-Type": "application/json; charset=utf-8",
  };

  try {
    console.log("POST:", url);
    console.log("创建日程参数:", JSON.stringify(payload));
    const response = await axios.post(url, payload, { headers });
    const result = response.data;

    if (result.code !== 0) {
      console.error("Error:", result);
      throw new Error(`failed to create event: ${result.msg}`);
    }
    
    console.log(`为老师${teacherName}创建课程"${courseName}"日程成功，日程ID:`, result.data.event.event_id);
    return result.data.event.event_id;
  } catch (error) {
    axiosErrorLog(error.response);
    throw new Error(`Error creating event: ${error.message}`);
  }
}

// 主函数：实现完整的课程排课日程提醒与权限可视化解决方案
async function main() {
  try {
    // 1. 获取 tenant_access_token
    console.log("开始获取 tenant_access_token...");
    const tenantAccessToken = await getTenantAccessToken(appID, appSecret);
    console.log("获取 tenant_access_token 成功");

    // 2. 解析多维表格 URL
    console.log("开始解析多维表格 URL...");
    const { appToken, tableID } = await parseBaseUrl(tenantAccessToken, baseUrl);
    if (!tableID) {
      throw new Error("未提供 tableID，请在 URL 中包含 table 参数");
    }
    console.log("解析多维表格参数成功:", { appToken, tableID });

    // 3. 从多维表格获取课程与老师信息
    console.log("开始从多维表格获取课程与老师信息...");
    const records = await getCourseRecords(tenantAccessToken, appToken, tableID);
    console.log("获取课程记录完成，共", records.length, "条记录");

    // 4. 按老师分组处理
    const teacherMap = new Map();
    for (const record of records) {
      const fields = record.fields;
      const teachers = fields[teacherFieldName];
      
      if (!teachers || !Array.isArray(teachers) || teachers.length === 0) {
        console.log("跳过无老师信息的记录:", record.record_id);
        continue;
      }
      
      // 处理每个老师
      for (const teacher of teachers) {
        const teacherID = teacher.id;
        const teacherName = teacher.name || "未知老师";
        
        if (!teacherMap.has(teacherID)) {
          teacherMap.set(teacherID, {
            name: teacherName,
            courses: []
          });
        }
        
        // 解析课程时间
        const courseTime = fields[courseTimeFieldName];
        if (!courseTime || !courseTime[0]) {
          console.log("跳过无课程时间的记录:", record.record_id);
          continue;
        }
        
        const courseName = fields[courseNameFieldName] || "未命名课程";
        
        teacherMap.get(teacherID).courses.push({
          name: courseName,
          startTime: courseTime[0].start_time,
          endTime: courseTime[0].end_time,
          recordId: record.record_id
        });
      }
    }

    console.log("共找到", teacherMap.size, "位老师需要创建日历");

    // 5. 为每位老师创建专属日历并配置权限
    for (const [teacherID, teacherData] of teacherMap.entries()) {
      console.log(`\n=== 开始处理老师: ${teacherData.name} (${teacherID}) ===`);
      
      // 创建专属日历
      const calendarId = await createTeacherCalendar(tenantAccessToken, teacherData.name);
      
      // 配置权限
      await setCalendarPermissions(tenantAccessToken, calendarId, teacherID, managerOpenID);
      
      // 为每门课程创建日程
      for (const course of teacherData.courses) {
        await createCourseEvent(
          tenantAccessToken, 
          calendarId, 
          course.name, 
          course.startTime, 
          course.endTime, 
          teacherData.name
        );
      }
      
      console.log(`=== 老师 ${teacherData.name} 处理完成 ===\n`);
    }

    console.log("所有老师课程日程创建完成！");
  } catch (error) {
    console.error("执行过程中发生错误:", error.message);
    process.exit(1);
  }
}

main();