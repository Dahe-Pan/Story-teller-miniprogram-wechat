// pages/history/history.js - 历史故事列表页逻辑
const { callCloudFn, formatDate } = require('../../utils/util');

const ANIMAL_EMOJI_MAP = {
  '熊猫': '🐼', '狮子': '🦁', '兔子': '🐰', '狐狸': '🦊',
  '大象': '🐘', '长颈鹿': '🦒', '海豚': '🐬', '蝴蝶': '🦋',
  '恐龙': '🦕', '独角兽': '🦄', '老虎': '🐯', '小猫': '🐱'
};
const PAGE_SIZE = 10;

Page({
  data: {
    list: [],
    total: 0,
    page: 1,
    hasMore: true,
    isLoading: true,
    isLoadingMore: false
  },

  onShow() {
    // 每次切到此 tab 时刷新列表
    this.setData({ list: [], page: 1, hasMore: true });
    this._fetchList(true);
  },

  // ─── 拉取故事列表 ──────────────────────────────────────────
  async _fetchList(reset = false) {
    if (reset) {
      this.setData({ isLoading: true });
    } else {
      this.setData({ isLoadingMore: true });
    }

    try {
      const res = await callCloudFn('save_history', {
        action: 'list',
        page: this.data.page,
        pageSize: PAGE_SIZE
      });

      const newItems = (res.list || []).map(r => ({
        ...r,
        animalEmoji: ANIMAL_EMOJI_MAP[r.animal] || '🌙',
        dateStr: formatDate(r.createTime)
      }));

      this.setData({
        list: reset ? newItems : [...this.data.list, ...newItems],
        total: res.total || 0,
        hasMore: newItems.length >= PAGE_SIZE,
        isLoading: false,
        isLoadingMore: false
      });
    } catch (e) {
      this.setData({ isLoading: false, isLoadingMore: false });
      wx.showToast({ title: '加载失败', icon: 'none' });
    }
  },

  // ─── 加载更多 ──────────────────────────────────────────────
  loadMore() {
    if (!this.data.hasMore || this.data.isLoadingMore) return;
    this.setData({ page: this.data.page + 1 });
    this._fetchList(false);
  },

  // ─── 跳转播放 ──────────────────────────────────────────────
  onItemTap(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/player/player?recordId=${id}` });
  },

  // ─── 去首页创建 ────────────────────────────────────────────
  goCreate() {
    wx.switchTab({ url: '/pages/index/index' });
  }
});
