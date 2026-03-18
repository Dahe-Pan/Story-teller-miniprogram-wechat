// app.js - 全局应用入口
App({
  // ─── 全局数据 ─────────────────────────────────────────────
  globalData: {
    userInfo: null,
    openid: null,
    isSubscribed: false,      // 是否订阅会员
    remainingQuota: 0,        // 剩余单次生成次数
    ENV_ID: 'cloud1-6glb4o7r4fe7cd56' // 替换为你的云开发环境ID
  },

  // ─── 小程序启动 ────────────────────────────────────────────
  onLaunch() {
    // 初始化云开发
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力');
    } else {
      wx.cloud.init({
        env: this.globalData.ENV_ID,
        traceUser: true
      });
    }

    // 静默登录，获取 openid
    this._silentLogin();
  },

  // ─── 静默登录 ──────────────────────────────────────────────
  _silentLogin() {
    wx.cloud.callFunction({
      name: 'check_quota',
      data: { action: 'login' }
    }).then(res => {
      if (res.result && res.result.openid) {
        this.globalData.openid = res.result.openid;
        this.globalData.isSubscribed = res.result.isSubscribed || false;
        this.globalData.remainingQuota = res.result.remainingQuota || 0;
        console.log('[App] 登录成功, openid:', this.globalData.openid);
      }
    }).catch(err => {
      console.error('[App] 静默登录失败:', err);
    });
  }
});
