// cloudfunctions/generate_audio/index.js
// 云函数：调用 Minimax TTS API 生成语音，并上传至云存储

const cloud = require('wx-server-sdk');
const https = require('https');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

// ─── 配置（在云开发「云函数环境变量」中设置）─────────────────
const CONFIG = {
  // Minimax TTS API
  TTS_API_URL: process.env.TTS_API_URL || 'https://api.minimax.chat/v1/t2a_v2',
  TTS_API_KEY: process.env.TTS_API_KEY || 'YOUR_MINIMAX_API_KEY',
  TTS_GROUP_ID: process.env.TTS_GROUP_ID || 'YOUR_MINIMAX_GROUP_ID',
  // 语音参数（温柔女声，适合睡前）
  VOICE_ID:    'female-shaonv',   // Minimax 声音 ID，可在控制台选择
  VOICE_SPEED: 0.9,               // 语速稍慢，适合睡前
  VOICE_VOL:   1.0,
  // 云存储目录
  STORAGE_DIR: 'audio/'
};

// ─── HTTP 请求辅助 ───────────────────────────────────────────
function httpPost(url, headers, body) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const options = {
      hostname: urlObj.hostname,
      path:     urlObj.pathname + urlObj.search,
      method:   'POST',
      headers
    };

    const chunks = [];
    const req = https.request(options, (res) => {
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const contentType = res.headers['content-type'] || '';
        const buf = Buffer.concat(chunks);
        if (contentType.includes('application/json')) {
          try { resolve({ type: 'json', data: JSON.parse(buf.toString()) }); }
          catch (e) { reject(new Error('JSON 解析失败')); }
        } else {
          // 二进制音频流
          resolve({ type: 'binary', data: buf });
        }
      });
    });
    req.on('error', reject);
    req.write(JSON.stringify(body));
    req.end();
  });
}

// ─── 主函数 ──────────────────────────────────────────────────
exports.main = async (event, context) => {
  const { text, childName } = event;
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  if (!text) return { code: 1, message: '缺少 text 参数' };

  // 超长文本截断（TTS 一般限制 2000 字符）
  const safeText = text.slice(0, 2000);

  try {
    // ① 调用 Minimax TTS API
    const ttsBody = {
      model:    'speech-01-hd',
      text:     safeText,
      stream:   false,
      voice_setting: {
        voice_id:  CONFIG.VOICE_ID,
        speed:     CONFIG.VOICE_SPEED,
        vol:       CONFIG.VOICE_VOL,
        pitch:     0
      },
      audio_setting: {
        audio_sample_rate: 32000,
        bitrate: 128000,
        format:  'mp3'
      }
    };

    const ttsResult = await httpPost(
      `${CONFIG.TTS_API_URL}?GroupId=${CONFIG.TTS_GROUP_ID}`,
      {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${CONFIG.TTS_API_KEY}`
      },
      ttsBody
    );

    let audioBuf;
    let apiDurationMs = 0;

    if (ttsResult.type === 'json') {
      // Minimax 返回 JSON + audio 字段（base64 或 URL）
      const payload = ttsResult.data;
      if (payload.base_resp && payload.base_resp.status_code !== 0) {
        return { code: 1, message: `TTS 错误: ${payload.base_resp.status_msg}` };
      }
      if (payload.data && payload.data.audio) {
        // Minimax T2A v2: data.audio 为十六进制编码的 MP3 数据
        audioBuf = Buffer.from(payload.data.audio, 'hex');
        // 优先使用 API 返回的精确时长（毫秒）
        if (payload.data.extra_info && payload.data.extra_info.duration) {
          apiDurationMs = payload.data.extra_info.duration;
        }
      } else {
        console.error('[generate_audio] TTS 响应结构异常:', JSON.stringify(payload).slice(0, 300));
        return { code: 1, message: 'TTS 响应格式异常' };
      }
    } else {
      audioBuf = ttsResult.data;
    }

    // ② 上传 MP3 至微信云存储
    const timestamp = Date.now();
    const filename = `${CONFIG.STORAGE_DIR}${openid}_${timestamp}.mp3`;

    const uploadRes = await cloud.uploadFile({
      cloudPath: filename,
      fileContent: audioBuf
    });

    if (!uploadRes.fileID) {
      return { code: 1, message: '音频上传云存储失败' };
    }

    // ③ 获取临时访问链接（7 天）
    const urlRes = await cloud.getTempFileURL({
      fileList: [uploadRes.fileID]
    });

    const audioUrl = urlRes.fileList[0].tempFileURL;

    // ④ 优先使用 API 精确时长，fallback 按 MP3 128kbps 估算
    const duration = apiDurationMs
      ? Math.ceil(apiDurationMs / 1000)
      : Math.ceil((audioBuf.length * 8) / 128000);

    return {
      code: 0,
      fileId:    uploadRes.fileID,
      audioUrl,
      duration,
      message:   '音频生成成功'
    };

  } catch (err) {
    console.error('[generate_audio] 失败:', err);
    return { code: 1, message: `音频生成失败: ${err.message}` };
  }
};
