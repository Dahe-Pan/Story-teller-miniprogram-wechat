// pages/index/index.js - 故事生成主页逻辑
const { callCloudFn, showToast } = require('../../utils/util');

// ─── 常量数据 ────────────────────────────────────────────────
const ANIMAL_OPTIONS = [
  { emoji: '🐼', label: '熊猫', value: '熊猫' },
  { emoji: '🦁', label: '狮子', value: '狮子' },
  { emoji: '🐰', label: '兔子', value: '兔子' },
  { emoji: '🦊', label: '狐狸', value: '狐狸' },
  { emoji: '🐘', label: '大象', value: '大象' },
  { emoji: '🦒', label: '长颈鹿', value: '长颈鹿' },
  { emoji: '🐬', label: '海豚', value: '海豚' },
  { emoji: '🦋', label: '蝴蝶', value: '蝴蝶' }
];

const THEME_OPTIONS = [
  { label: '学会分享', value: '学会分享' },
  { label: '勇敢面对恐惧', value: '勇敢面对恐惧' },
  { label: '诚实守信', value: '诚实守信' },
  { label: '爱护环境', value: '爱护环境' },
  { label: '尊重他人', value: '尊重他人' },
  { label: '坚持不懈', value: '坚持不懈' }
];

const STYLE_OPTIONS = [
  { label: '🌈 温馨童话', value: '温馨童话' },
  { label: '🚀 奇幻冒险', value: '奇幻冒险' },
  { label: '😄 轻松幽默', value: '轻松幽默' }
];

const LOADING_TEXTS = [
  '✍️ AI 正在创作故事...',
  '🎵 正在生成配音...',
  '🌟 即将完成，请稍候...'
];

Page({
  // ─── 初始数据 ──────────────────────────────────────────────
  data: {
    animalOptions: ANIMAL_OPTIONS,
    themeOptions: THEME_OPTIONS,
    styleOptions: STYLE_OPTIONS,
    form: {
      childName: '',
      animal: '',
      customAnimal: '',
      theme: '',
      behavior: '',
      style: '温馨童话'
    },
    userStatus: {
      isSubscribed: false,
      remainingQuota: 0
    },
    isGenerating: false,
    loadingText: LOADING_TEXTS[0],
    canGenerate: false
  },

  // ─── 生命周期 ──────────────────────────────────────────────
  onLoad() {
    this._loadUserStatus();
  },

  onShow() {
    // 每次显示页面时刷新用量（从详情页返回后可能有变化）
    this._loadUserStatus();
  },

  // ─── 加载用户状态 ──────────────────────────────────────────
  async _loadUserStatus() {
    try {
      const res = await callCloudFn('check_quota', { action: 'get_status' });
      this.setData({
        userStatus: {
          isSubscribed: res.isSubscribed || false,
          remainingQuota: res.remainingQuota || 0
        }
      });
      // 更新全局
      const app = getApp();
      app.globalData.isSubscribed = res.isSubscribed;
      app.globalData.remainingQuota = res.remainingQuota;
    } catch (e) {
      console.warn('[Index] 加载用量失败:', e.message);
    }
  },

  // ─── 表单输入 ──────────────────────────────────────────────
  onInputChildName(e) {
    this.setData({ 'form.childName': e.detail.value });
    this._validateForm();
  },

  onInputBehavior(e) {
    this.setData({ 'form.behavior': e.detail.value });
    this._validateForm();
  },

  onInputCustomAnimal(e) {
    this.setData({
      'form.customAnimal': e.detail.value,
      'form.animal': ''       // 取消预设选择
    });
    this._validateForm();
  },

  clearAnimalSelection() {
    this.setData({ 'form.animal': '' });
  },

  selectAnimal(e) {
    const value = e.currentTarget.dataset.value;
    this.setData({
      'form.animal': value,
      'form.customAnimal': '' // 清除自定义输入
    });
    this._validateForm();
  },

  selectTheme(e) {
    const value = e.currentTarget.dataset.value;
    this.setData({ 'form.theme': value, 'form.behavior': value });
    this._validateForm();
  },

  selectStyle(e) {
    this.setData({ 'form.style': e.currentTarget.dataset.value });
  },

  // ─── 表单验证 ──────────────────────────────────────────────
  _validateForm() {
    const { childName, animal, customAnimal, behavior } = this.data.form;
    const hasAnimal = !!(animal || customAnimal);
    const canGenerate = !!(childName.trim() && hasAnimal && behavior.trim());
    this.setData({ canGenerate });
  },

  // ─── 主生成逻辑 ────────────────────────────────────────────
  async onGenerate() {
    if (!this.data.canGenerate || this.data.isGenerating) return;

    const { isSubscribed, remainingQuota } = this.data.userStatus;

    // 检查余量
    if (!isSubscribed && remainingQuota <= 0) {
      wx.showModal({
        title: '次数不足',
        content: '您的生成次数已用完，立即购买套餐继续使用？',
        confirmText: '去购买',
        cancelText: '取消',
        success: (res) => {
          if (res.confirm) this.goSubscribe();
        }
      });
      return;
    }

    this.setData({ isGenerating: true, loadingText: LOADING_TEXTS[0] });

    // 滚动进度文案
    let step = 0;
    const textTimer = setInterval(() => {
      step = Math.min(step + 1, LOADING_TEXTS.length - 1);
      this.setData({ loadingText: LOADING_TEXTS[step] });
    }, 4000);

    try {
      const { form } = this.data;
      const finalAnimal = form.animal || form.customAnimal;

      // ① 服务端校验并扣除配额（防止绕过前端检查直接调用云函数）
      const quotaRes = await callCloudFn('check_quota', { action: 'deduct' });
      if (!quotaRes.allowed) {
        clearInterval(textTimer);
        this.setData({ isGenerating: false });
        wx.showModal({
          title: '次数不足',
          content: '您的生成次数已用完，请购买套餐后继续使用。',
          confirmText: '去购买',
          cancelText: '取消',
          success: (r) => { if (r.confirm) this.goSubscribe(); }
        });
        return;
      }

      // ② 生成故事文本
      const storyRes = await callCloudFn('generate_story', {
        childName: form.childName.trim(),
        animal: finalAnimal,
        behavior: form.behavior.trim(),
        style: form.style
      });

      // ③ 生成音频
      const audioRes = await callCloudFn('generate_audio', {
        text: storyRes.story,
        childName: form.childName.trim()
      });

      // ④ 保存记录
      const saveRes = await callCloudFn('save_history', {
        childName: form.childName.trim(),
        animal: finalAnimal,
        behavior: form.behavior.trim(),
        style: form.style,
        story: storyRes.story,
        audioUrl: audioRes.audioUrl,
        audioFileId: audioRes.fileId,
        duration: audioRes.duration || 0
      });

      clearInterval(textTimer);
      this.setData({ isGenerating: false });

      // 刷新用量
      this._loadUserStatus();

      // 跳转播放页
      wx.navigateTo({
        url: `/pages/player/player?recordId=${saveRes.recordId}`
      });

    } catch (err) {
      clearInterval(textTimer);
      this.setData({ isGenerating: false });
      wx.showModal({
        title: '生成失败',
        content: err.message || '网络异常，请重试',
        showCancel: false,
        confirmText: '好的'
      });
    }
  },

  // ─── 单次购买 ──────────────────────────────────────────────
  async onSinglePurchase() {
    try {
      const res = await callCloudFn('wechat_pay', {
        type: 'single',
        amount: 500   // 单位：分，500 = 5 元
      });
      // 调起微信支付
      wx.requestPayment({
        ...res.payParams,
        success: () => {
          showToast('购买成功！', 'success');
          this._loadUserStatus();
        },
        fail: (err) => {
          if (err.errMsg !== 'requestPayment:fail cancel') {
            showToast('支付失败，请重试');
          }
        }
      });
    } catch (e) {
      showToast(e.message || '发起支付失败');
    }
  },

  // ─── 导航 ──────────────────────────────────────────────────
  goSubscribe() {
    wx.switchTab({ url: '/pages/subscribe/subscribe' });
  }
});
