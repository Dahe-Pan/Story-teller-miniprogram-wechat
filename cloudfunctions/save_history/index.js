// cloudfunctions/save_history/index.js
// 云函数：保存故事记录 / 查询历史 / 获取单条记录

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const COLLECTION = 'stories';   // 数据库集合名

// ─── 主函数 ──────────────────────────────────────────────────
exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  const { action = 'save' } = event;

  try {
    switch (action) {

      // ── 保存新故事记录 ──────────────────────────────────────
      case 'save': {
        const { childName, animal, behavior, style, story, audioUrl, audioFileId, duration } = event;

        if (!story || !audioUrl) {
          return { code: 1, message: '缺少 story 或 audioUrl' };
        }

        const record = {
          openid,
          childName,
          animal,
          behavior,
          style,
          story,
          audioUrl,
          audioFileId,
          duration: duration || 0,
          createTime: db.serverDate(),
          isDeleted: false
        };

        const addRes = await db.collection(COLLECTION).add({ data: record });
        return { code: 0, recordId: addRes._id, message: '保存成功' };
      }

      // ── 获取单条记录 ────────────────────────────────────────
      case 'get': {
        const { recordId } = event;
        if (!recordId) return { code: 1, message: '缺少 recordId' };

        const res = await db.collection(COLLECTION).doc(recordId).get();

        // 安全检查：只能查看自己的记录
        if (res.data.openid !== openid) {
          return { code: 1, message: '无权访问此记录' };
        }

        return { code: 0, record: res.data };
      }

      // ── 获取历史列表（分页）─────────────────────────────────
      case 'list': {
        const page     = Math.max(1, parseInt(event.page) || 1);
        const pageSize = Math.min(20, parseInt(event.pageSize) || 10);
        const skip     = (page - 1) * pageSize;

        const [countRes, listRes] = await Promise.all([
          db.collection(COLLECTION)
            .where({ openid, isDeleted: false })
            .count(),
          db.collection(COLLECTION)
            .where({ openid, isDeleted: false })
            .orderBy('createTime', 'desc')
            .skip(skip)
            .limit(pageSize)
            .get()
        ]);

        return {
          code:  0,
          list:  listRes.data,
          total: countRes.total,
          page,
          pageSize
        };
      }

      // ── 软删除记录 ──────────────────────────────────────────
      case 'delete': {
        const { recordId } = event;
        if (!recordId) return { code: 1, message: '缺少 recordId' };

        await db.collection(COLLECTION).doc(recordId).update({
          data: { isDeleted: true }
        });
        return { code: 0, message: '删除成功' };
      }

      default:
        return { code: 1, message: `未知操作: ${action}` };
    }

  } catch (err) {
    console.error('[save_history] 操作失败:', err);
    return { code: 1, message: err.message || '数据库操作失败' };
  }
};
