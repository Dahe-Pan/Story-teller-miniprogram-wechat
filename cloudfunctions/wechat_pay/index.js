// cloudfunctions/wechat_pay/index.js
// 云函数：微信支付 - 统一下单 + 支付回调处理
//
// ❗ 重要：微信小程序 + 云开发 推荐使用「云调用」方式调用支付API
//    无需自己签名，只需在云函数中 callFunction 调用
//    参考文档：https://developers.weixin.qq.com/miniprogram/dev/wxcloud/guide/wechatpay/wechatpay.html

const cloud = require('wx-server-sdk');
const crypto = require('crypto');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const ORDERS_COL = 'orders';   // 订单集合

// ─── 套餐配置 ─────────────────────────────────────────────────
const PLANS = {
  single:  { amount: 500,   label: '宝宝故事屋-单次体验', quota: 1,   subscriptionType: 'single'  },
  monthly: { amount: 2000,  label: '宝宝故事屋-月度会员', quota: 999, subscriptionType: 'monthly' },
  yearly:  { amount: 16800, label: '宝宝故事屋-年度会员', quota: 999, subscriptionType: 'yearly'  }
};

// ─── 主函数 ───────────────────────────────────────────────────
exports.main = async (event, context) => {
  const wxContext  = cloud.getWXContext();
  const openid     = wxContext.OPENID;
  const { type = 'single', description } = event;

  // ─── 如果是支付结果通知（回调）─────────────────────────────
  // 微信支付回调由系统触发，不携带用户 openid，必须先于 openid 检查
  if (event._wxpay_callback) {
    return _handlePayCallback(event);
  }

  if (!openid) return { code: 1, message: '获取 openid 失败' };

  const plan = PLANS[type];
  if (!plan) return { code: 1, message: `未知套餐类型: ${type}` };

  // ─── 正常发起支付 ─────────────────────────────────────────
  try {
    // 生成商户订单号
    const outTradeNo = `STORY_${openid.slice(-8)}_${Date.now()}`;

    // 保存待支付订单到数据库
    await db.collection(ORDERS_COL).add({
      data: {
        openid,
        outTradeNo,
        planType:        type,
        amount:          plan.amount,
        description:     description || plan.label,
        status:          'pending',  // pending / paid / failed
        createTime:      db.serverDate()
      }
    });

    // ── 使用微信云开发「云调用」统一下单（推荐，无需维护私钥）──
    // 文档：https://developers.weixin.qq.com/miniprogram/dev/wxcloud/reference-sdk-api/open/pay/CloudPay.unifiedOrder.html
    const payResult = await cloud.cloudPay.unifiedOrder({
      body:            plan.label,
      outTradeNo,
      spbillCreateIp:  '127.0.0.1',
      subMchId:        process.env.WECHAT_SUB_MCHID || 'YOUR_SUB_MCHID',  // 子商户号（云开发支付必填）
      totalFee:        plan.amount,                                          // 单位：分
      envId:           cloud.DYNAMIC_CURRENT_ENV,
      functionName:    'wechat_pay',                   // 支付结果回调本函数
      nonceStr:        crypto.randomBytes(16).toString('hex').slice(0, 32),
      tradeType:       'JSAPI',
      openId:          openid                          // JSAPI 支付必须传入付款用户的 openid
    });

    if (payResult.errcode !== 0) {
      console.error('[wechat_pay] 统一下单失败:', payResult);
      return { code: 1, message: `下单失败: ${payResult.errmsg}` };
    }

    // 返回前端所需的支付参数
    return {
      code:      0,
      payParams: {
        timeStamp: payResult.timeStamp,
        nonceStr:  payResult.nonceStr,
        package:   payResult.package,
        signType:  payResult.signType,
        paySign:   payResult.paySign
      },
      outTradeNo
    };

  } catch (err) {
    console.error('[wechat_pay] 发起支付失败:', err);
    return { code: 1, message: `支付发起失败: ${err.message}` };
  }
};

// ─── 支付回调处理 ──────────────────────────────────────────────
async function _handlePayCallback(event) {
  const { outTradeNo, resultCode } = event;

  if (resultCode !== 'SUCCESS') {
    console.log('[wechat_pay] 支付失败回调:', outTradeNo, resultCode);
    await db.collection(ORDERS_COL)
      .where({ outTradeNo, status: 'pending' })
      .update({
        data: {
          status: 'failed',
          failCode: resultCode,
          failedTime: db.serverDate()
        }
      });
    return { code: 0 };
  }

  // 查询订单
  const orderRes = await db.collection(ORDERS_COL)
    .where({ outTradeNo })
    .limit(1)
    .get();

  if (!orderRes.data.length) {
    console.error('[wechat_pay] 找不到订单:', outTradeNo);
    return { code: 0 };
  }

  const order = orderRes.data[0];

  // 防止重复处理
  if (order.status === 'paid') return { code: 0 };

  // 仅当订单仍未完成时才更新为 paid，避免并发重复发权益
  const updateRes = await db.collection(ORDERS_COL)
    .where({ outTradeNo, status: _.in(['pending', 'failed']) })
    .update({ data: { status: 'paid', paidTime: db.serverDate() } });

  const updatedCount = (updateRes && updateRes.stats && updateRes.stats.updated) || 0;
  if (updatedCount === 0) return { code: 0 };

  // 调用 check_quota 给用户充值/开通订阅
  const plan = PLANS[order.planType];
  if (plan) {
    try {
      await cloud.callFunction({
        name: 'check_quota',
        data: {
          action:           'add_subscription',
          subscriptionType: plan.subscriptionType,
          targetOpenid:     order.openid  // 以订单关联的 openid 为准
        }
      });
    } catch (e) {
      console.error('[wechat_pay] 充值调用失败:', e);
    }
  }

  return { code: 0 };
}
