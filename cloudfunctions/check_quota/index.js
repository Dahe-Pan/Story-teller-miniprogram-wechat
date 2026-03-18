// cloudfunctions/check_quota/index.js
// 云函数：检查/更新用户配额与订阅状态，静默登录

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const USERS_COL = 'users';   // 用户集合

// ─── 主函数 ──────────────────────────────────────────────────
exports.main = async (event, context) => {
  const wxContext  = cloud.getWXContext();
  const openid     = wxContext.OPENID;
  const { action = 'get_status' } = event;

  // add_subscription 可由云函数间调用（支付回调），此时 openid 为空，需检查 targetOpenid
  if (!openid && !event.targetOpenid) return { code: 1, message: '获取 openid 失败' };

  try {
    switch (action) {

      // ── 静默登录：获取或创建用户 ─────────────────────────────
      case 'login': {
        const user = await _getOrCreateUser(openid);
        return {
          code:           0,
          openid,
          isSubscribed:   _isSubscriptionActive(user),
          remainingQuota: user.remainingQuota || 0,
          subscribeExpire: user.subscribeExpire || null
        };
      }

      // ── 获取当前状态 ─────────────────────────────────────────
      case 'get_status': {
        const user = await _getUser(openid);
        if (!user) {
          await _createUser(openid);
          return { code: 0, openid, isSubscribed: false, remainingQuota: 1 }; // 新用户赠送 1 次
        }
        return {
          code:            0,
          openid,
          isSubscribed:    _isSubscriptionActive(user),
          remainingQuota:  user.remainingQuota || 0,
          subscribeExpire: user.subscribeExpire || null
        };
      }

      // ── 扣除一次生成次数（在 generate_story 调用前使用）───────
      case 'deduct': {
        const user = await _getUser(openid);
        if (!user) return { code: 1, message: '用户不存在' };

        if (_isSubscriptionActive(user)) {
          // 订阅用户：不扣次数，直接通过
          return { code: 0, allowed: true, isSubscribed: true };
        }

        if (user.remainingQuota <= 0) {
          return { code: 0, allowed: false, remainingQuota: 0, message: '次数不足' };
        }

        // 扣减次数（原子操作）
        await db.collection(USERS_COL).doc(user._id).update({
          data: { remainingQuota: db.command.inc(-1) }
        });

        return {
          code:  0,
          allowed:        true,
          remainingQuota: user.remainingQuota - 1
        };
      }

      // ── 订阅处理：支付成功后由 wechat_pay 调用 ───────────────
      case 'add_subscription': {
        const { subscriptionType } = event;
        // 支付回调（云函数间调用）时 wxContext.OPENID 为空，使用 targetOpenid
        const targetOid = event.targetOpenid || openid;
        if (!targetOid) return { code: 1, message: '无法确定用户身份' };

        const now    = Date.now();
        let expireMs = now;

        if (subscriptionType === 'monthly') {
          expireMs = now + 30 * 24 * 60 * 60 * 1000;
        } else if (subscriptionType === 'yearly') {
          expireMs = now + 365 * 24 * 60 * 60 * 1000;
        } else if (subscriptionType === 'single') {
          // 单次购买：增加 1 次次数，不设订阅
          await _ensureUser(targetOid);
          await db.collection(USERS_COL)
            .where({ openid: targetOid })
            .update({ data: { remainingQuota: db.command.inc(1) } });
          return { code: 0, message: '单次购买成功，已添加 1 次' };
        }

        // 更新订阅到期时间
        await _ensureUser(targetOid);
        await db.collection(USERS_COL)
          .where({ openid: targetOid })
          .update({
            data: {
              isSubscribed:    true,
              subscribeExpire: new Date(expireMs),
              subscribeType:   subscriptionType,
              updatedTime:     db.serverDate()
            }
          });

        return { code: 0, message: '订阅开通成功', subscribeExpire: expireMs };
      }

      // ── 开发专用：为当前用户补充测试配额（需云函数环境变量 DEV_MODE=true）───
      case 'grant_dev_quota': {
        if (process.env.DEV_MODE !== 'true') {
          return { code: 1, message: 'grant_dev_quota 仅在 DEV_MODE=true 时可用' };
        }
        const targetOid = event.targetOpenid || openid;
        if (!targetOid) return { code: 1, message: '请在测试入参中传入 targetOpenid' };
        await _ensureUser(targetOid);
        await db.collection(USERS_COL)
          .where({ openid: targetOid })
          .update({ data: { remainingQuota: db.command.inc(10) } });
        const updated = await _getUser(targetOid);
        return {
          code: 0,
          message: '已补充 10 次测试配额',
          remainingQuota: updated.remainingQuota
        };
      }

      default:
        return { code: 1, message: `未知操作: ${action}` };
    }

  } catch (err) {
    console.error('[check_quota] 操作失败:', err);
    return { code: 1, message: err.message || '操作失败' };
  }
};

// ─── 辅助函数 ─────────────────────────────────────────────────

async function _getUser(openid) {
  const res = await db.collection(USERS_COL).where({ openid }).limit(1).get();
  return res.data[0] || null;
}

async function _createUser(openid) {
  return db.collection(USERS_COL).add({
    data: {
      openid,
      remainingQuota: 1,         // 新用户赠送 1 次体验
      isSubscribed:   false,
      subscribeExpire: null,
      subscribeType:  null,
      createTime:     db.serverDate(),
      updatedTime:    db.serverDate()
    }
  });
}

async function _getOrCreateUser(openid) {
  let user = await _getUser(openid);
  if (!user) {
    await _createUser(openid);
    user = await _getUser(openid);
  }
  return user;
}

async function _ensureUser(openid) {
  const user = await _getUser(openid);
  if (!user) await _createUser(openid);
}

function _isSubscriptionActive(user) {
  if (!user || !user.isSubscribed || !user.subscribeExpire) return false;
  return new Date(user.subscribeExpire).getTime() > Date.now();
}
