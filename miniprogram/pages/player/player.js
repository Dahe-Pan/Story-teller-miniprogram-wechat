// pages/player/player.js - 故事播放页逻辑
const { callCloudFn, formatDuration, formatDate, showToast } = require('../../utils/util');

// 动物 Emoji 映射
const ANIMAL_EMOJI_MAP = {
  '熊猫': '🐼', '狮子': '🦁', '兔子': '🐰', '狐狸': '🦊',
  '大象': '🐘', '长颈鹿': '🦒', '海豚': '🐬', '蝴蝶': '🦋',
  '恐龙': '🦕', '独角兽': '🦄', '老虎': '🐯', '小猫': '🐱'
};

Page({
  // ─── 初始数据 ──────────────────────────────────────────────
  data: {
    record: {
      childName: '',
      animal: '',
      animalEmoji: '🌙',
      style: '',
      story: '',
      audioUrl: '',
      dateStr: '',
      behavior: ''
    },
    player: {
      isPlaying: false,
      currentTime: 0,
      duration: 1,           // 防止除零
      currentTimeStr: '00:00',
      durationStr: '00:00',
      rate: 1.0,
      isSeeking: false       // 是否正在拖动进度条
    },
    speedOptions: [0.75, 1.0, 1.25, 1.5],
    fontSize: 32,
    isLoading: true
  },

  // ─── 音频管理器（全局背景音频，支持锁屏播放）─────────────────
  _audioCtx: null,

  // ─── 生命周期 ──────────────────────────────────────────────
  onLoad(options) {
    const { recordId } = options;
    if (recordId) {
      this._loadRecord(recordId);
    } else {
      showToast('参数错误，请重新生成');
      wx.navigateBack();
    }
  },

  onUnload() {
    // 离开页面时停止播放，释放资源
    this._stopAudio();
  },

  // ─── 加载故事记录 ──────────────────────────────────────────
  async _loadRecord(recordId) {
    try {
      const res = await callCloudFn('save_history', {
        action: 'get',
        recordId
      });
      const r = res.record;
      this.setData({
        record: {
          childName: r.childName,
          animal: r.animal,
          animalEmoji: ANIMAL_EMOJI_MAP[r.animal] || '🌙',
          style: r.style,
          story: r.story,
          audioUrl: r.audioUrl,
          dateStr: formatDate(r.createTime),
          behavior: r.behavior
        },
        isLoading: false
      });
      // 初始化播放器
      this._initAudioPlayer(r.audioUrl, r.duration);
    } catch (e) {
      showToast('加载失败：' + e.message);
      this.setData({ isLoading: false });
    }
  },

  // ─── 初始化后台音频播放器 ──────────────────────────────────
  _initAudioPlayer(src, duration) {
    const ctx = wx.getBackgroundAudioManager();
    this._audioCtx = ctx;
    this._pendingSrc = src;       // 存储 URL，由用户点击播放时加载
    if (this._listenersAttached) return; // 防止重复绑定事件监听器
    this._listenersAttached = true;

    // 仅设置锁屏通知栏标题，切勿在此设置 ctx.src —— 设置 src 会立即自动播放
    ctx.title = `${this.data.record.childName}的睡前故事`;

    // 监听 canplay（首次点击播放后触发）
    ctx.onCanplay(() => {
      this.setData({ 'player.duration': duration || 1 });
    });

    // 监听播放进度
    ctx.onTimeUpdate(() => {
      if (this.data.player.isSeeking) return;
      const cur = ctx.currentTime || 0;
      const dur = ctx.duration || duration || 1;
      this.setData({
        'player.currentTime': cur,
        'player.duration': dur,
        'player.currentTimeStr': formatDuration(cur),
        'player.durationStr': formatDuration(dur),
        'player.isPlaying': true
      });
    });

    // 监听播放/暂停/结束
    ctx.onPlay(()  => this.setData({ 'player.isPlaying': true }));
    ctx.onPause(() => this.setData({ 'player.isPlaying': false }));
    ctx.onStop(()  => this.setData({ 'player.isPlaying': false, 'player.currentTime': 0 }));
    ctx.onEnded(() => {
      this.setData({
        'player.isPlaying': false,
        'player.currentTime': 0,
        'player.currentTimeStr': '00:00'
      });
    });

    ctx.onError((err) => {
      console.error('[Player] 音频错误:', err);
      showToast('音频加载失败，请检查网络');
      this.setData({ 'player.isPlaying': false });
    });
  },

  // ─── 控制：播放/暂停 ───────────────────────────────────────
  onTogglePlay() {
    const ctx = this._audioCtx;
    if (!ctx) return;
    if (this.data.player.isPlaying) {
      ctx.pause();
    } else {
      if (!ctx.src) {
        // 首次播放：设置 src 会自动开始播放，无需再调 ctx.play()
        ctx.src = this._pendingSrc || this.data.record.audioUrl;
      } else {
        ctx.play();
      }
    }
  },

  // ─── 控制：快退 15 秒 ──────────────────────────────────────
  onRewind() {
    const ctx = this._audioCtx;
    if (!ctx) return;
    const t = Math.max(0, this.data.player.currentTime - 15);
    ctx.seek(t);
    this.setData({ 'player.currentTime': t, 'player.currentTimeStr': formatDuration(t) });
  },

  // ─── 控制：快进 15 秒 ──────────────────────────────────────
  onForward() {
    const ctx = this._audioCtx;
    if (!ctx) return;
    const t = Math.min(this.data.player.duration, this.data.player.currentTime + 15);
    ctx.seek(t);
    this.setData({ 'player.currentTime': t, 'player.currentTimeStr': formatDuration(t) });
  },

  // ─── 控制：进度条拖动 ──────────────────────────────────────
  onSliderChanging(e) {
    // 拖动中只更新显示，不 seek
    this.setData({
      'player.isSeeking': true,
      'player.currentTime': e.detail.value,
      'player.currentTimeStr': formatDuration(e.detail.value)
    });
  },

  onSliderChange(e) {
    const ctx = this._audioCtx;
    const t = e.detail.value;
    this.setData({ 'player.isSeeking': false, 'player.currentTime': t });
    if (ctx) ctx.seek(t);
  },

  // ─── 控制：播放速度 ────────────────────────────────────────
  onChangeSpeed(e) {
    const rate = e.currentTarget.dataset.rate;
    this.setData({ 'player.rate': rate });
    // BackgroundAudioManager 对 playbackRate 支持有限，部分版本微信不生效
    if (this._audioCtx) {
      try { this._audioCtx.playbackRate = rate; } catch (_) { /* 静默忽略 */ }
    }
  },

  // ─── 停止音频 ─────────────────────────────────────────────
  _stopAudio() {
    if (this._audioCtx) {
      try { this._audioCtx.stop(); } catch (e) { /* ignore */ }
    }
  },

  // ─── 字体大小 ─────────────────────────────────────────────
  increaseFontSize() {
    this.setData({ fontSize: Math.min(48, this.data.fontSize + 4) });
  },
  decreaseFontSize() {
    this.setData({ fontSize: Math.max(24, this.data.fontSize - 4) });
  },

  // ─── 分享 ─────────────────────────────────────────────────
  onShare() {
    wx.showShareMenu({ withShareTicket: true, menus: ['shareAppMessage'] });
  },

  onShareAppMessage() {
    return {
      title: `AI 为 ${this.data.record.childName} 创作了一个专属睡前故事 🌙`,
      path: `/pages/index/index`,
      imageUrl: ''
    };
  },

  // ─── 下载音频 ─────────────────────────────────────────────
  async onDownload() {
    const { audioUrl } = this.data.record;
    if (!audioUrl) { showToast('音频链接不存在'); return; }

    wx.showLoading({ title: '下载中...', mask: true });
    try {
      const res = await new Promise((resolve, reject) => {
        wx.downloadFile({
          url: audioUrl,
          success: resolve,
          fail: reject
        });
      });
      wx.hideLoading();
      if (res.statusCode === 200) {
        // MP3 为音频文件，不能存相册；保存到本地文件系统后可分享
        wx.getFileSystemManager().saveFile({
          tempFilePath: res.tempFilePath,
          success: () => showToast('音频已保存到本地', 'success'),
          fail: () => wx.openDocument({ filePath: res.tempFilePath, showMenu: true })
        });
      }
    } catch (e) {
      wx.hideLoading();
      showToast('下载失败，请重试');
    }
  },

  // ─── 返回首页 ─────────────────────────────────────────────
  goBack() {
    this._stopAudio();
    wx.navigateBack();
  }
});
