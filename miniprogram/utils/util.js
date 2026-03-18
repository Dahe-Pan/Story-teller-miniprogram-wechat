// utils/util.js - 通用工具函数

/**
 * 格式化时间戳为中文日期字符串
 * @param {Date|number} date
 * @returns {string} 例: "2026年03月09日 22:05"
 */
const formatDate = (date) => {
  const d = new Date(date);
  const Y = d.getFullYear();
  const M = String(d.getMonth() + 1).padStart(2, '0');
  const D = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${Y}年${M}月${D}日 ${h}:${m}`;
};

/**
 * 将秒数格式化为 mm:ss
 * @param {number} seconds
 * @returns {string} 例: "03:45"
 */
const formatDuration = (seconds) => {
  const s = Math.floor(seconds) || 0;
  const min = String(Math.floor(s / 60)).padStart(2, '0');
  const sec = String(s % 60).padStart(2, '0');
  return `${min}:${sec}`;
};

/**
 * 调用云函数的封装，统一错误处理
 * @param {string} name  云函数名
 * @param {object} data  入参
 * @returns {Promise<any>} result 字段
 */
const callCloudFn = (name, data = {}) => {
  return new Promise((resolve, reject) => {
    wx.cloud.callFunction({ name, data })
      .then(res => {
        if (res.result && res.result.code === 0) {
          resolve(res.result);
        } else {
          const msg = (res.result && res.result.message) || '操作失败，请重试';
          reject(new Error(msg));
        }
      })
      .catch(err => {
        console.error(`[callCloudFn] ${name} 失败:`, err);
        reject(err);
      });
  });
};

/**
 * 显示统一 Toast
 * @param {string} title
 * @param {'success'|'error'|'loading'|'none'} icon
 */
const showToast = (title, icon = 'none') => {
  wx.showToast({ title, icon, duration: 2000 });
};

/**
 * 显示统一 Loading
 * @param {string} title
 */
const showLoading = (title = '请稍候...') => {
  wx.showLoading({ title, mask: true });
};

const hideLoading = () => wx.hideLoading();

/**
 * 防抖函数
 * @param {Function} fn
 * @param {number} delay ms
 */
const debounce = (fn, delay = 500) => {
  let timer = null;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
};

module.exports = {
  formatDate,
  formatDuration,
  callCloudFn,
  showToast,
  showLoading,
  hideLoading,
  debounce
};
