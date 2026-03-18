// pages/subscribe/subscribe.js - 会员订阅/购买页逻辑
const { callCloudFn, showToast, formatDate } = require('../../utils/util');

// 套餐定义
const PLANS = {
  single:  { amount: 500,   label: '单次体验',  type: 'single'  },
  monthly: { amount: 2000,  label: '月度会员',  type: 'monthly' },
  yearly:  { amount: 16800, label: '年度会员',  type: 'yearly'  }
};

Page({
  data: {
    userInfo: {},
    status: {
      isSubscribed: false,
      remainingQuota: 0,
      expireStr: ''
    },
    selectedPlan: 'monthly',      // 默认选月度
    planPriceMap: { single: '5', monthly: '20', yearly: '168' },
    isPaying: false
  },

  onShow() {
    this._loadUserInfo();
    this._loadStatus();
  },

  // ─── 加载用户信息 ──────────────────────────────────────────
  _loadUserInfo() {
    const info = getApp().globalData.userInfo;
    if (info) {
      this.setData({ userInfo: info });
    } else {
      // 尝试获取用户头像/昵称（需用户授权）
      wx.getUserProfile({
        desc: '展示您的头像和昵称',
        success: (res) => {
          getApp().globalData.userInfo = res.userInfo;
          this.setData({ userInfo: res.userInfo });
        },
        fail: () => { /* 未授权，使用默认头像 */ }
      });
    }
  },

  // ─── 加载订阅状态 ──────────────────────────────────────────
  async _loadStatus() {
    try {
      const res = await callCloudFn('check_quota', { action: 'get_status' });
      const expireStr = res.subscribeExpire
        ? formatDate(res.subscribeExpire)
        : '';
      this.setData({
        status: {
          isSubscribed: res.isSubscribed || false,
          remainingQuota: res.remainingQuota || 0,
          expireStr
        }
      });
    } catch (e) {
      console.warn('[Subscribe] 加载状态失败:', e.message);
    }
  },

  // ─── 选择套餐 ──────────────────────────────────────────────
  selectPlan(e) {
    this.setData({ selectedPlan: e.currentTarget.dataset.plan });
  },

  // ─── 发起支付 ──────────────────────────────────────────────
  async onPay() {
    if (this.data.isPaying) return;
    this.setData({ isPaying: true });

    const plan = PLANS[this.data.selectedPlan];

    try {
      // 1. 调用云函数创建微信支付订单
      const res = await callCloudFn('wechat_pay', {
        type: plan.type,
        amount: plan.amount,
        description: `宝宝故事屋 - ${plan.label}`
      });

      // 2. 调起微信支付
      await new Promise((resolve, reject) => {
        wx.requestPayment({
          ...res.payParams,
          success: resolve,
          fail: (err) => {
            if (err.errMsg === 'requestPayment:fail cancel') {
              reject(new Error('CANCEL'));
            } else {
              reject(new Error('支付失败'));
            }
          }
        });
      });

      // 3. 支付成功
      showToast(`${plan.label}购买成功！`, 'success');
      this._loadStatus();

    } catch (e) {
      if (e.message !== 'CANCEL') {
        showToast(e.message || '支付失败，请重试');
      }
    } finally {
      this.setData({ isPaying: false });
    }
  },

  // ─── 联系客服 ──────────────────────────────────────────────
  contactService() {
    // 需要在微信公众平台配置客服
    wx.openCustomerServiceChat({
      extInfo: { url: 'YOUR_CUSTOMER_SERVICE_URL' },
      corpId: 'YOUR_CORP_ID',
      fail: () => {
        wx.showModal({
          title: '联系客服',
          content: '请发送邮件至 support@yourdomain.com',
          showCancel: false,
          confirmText: '好的'
        });
      }
    });
  }
});
