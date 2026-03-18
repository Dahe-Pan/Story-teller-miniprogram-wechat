# 宝宝故事屋 - 个性化儿童睡前故事 Mini Program

> 一人公司 SaaS 产品：微信小程序 + 云开发 + DeepSeek AI + Minimax TTS

---

## 项目架构

```
wechat-story-teller/
├── miniprogram/                  # 前端小程序
│   ├── app.js/json/wxss          # 全局配置、样式、登录
│   ├── pages/
│   │   ├── index/                # 主页（故事生成表单）
│   │   ├── player/               # 故事播放页
│   │   ├── history/              # 历史记录页
│   │   └── subscribe/            # 会员/购买页
│   └── utils/util.js             # 工具函数
└── cloudfunctions/               # 云函数（Node.js）
    ├── generate_story/           # 调用 DeepSeek 生成故事
    ├── generate_audio/           # 调用 Minimax TTS 生成语音
    ├── save_history/             # CRUD 故事记录
    ├── check_quota/              # 用户配额与订阅管理
    └── wechat_pay/               # 微信支付统一下单
```

---

## 数据库 Collections（CloudBase）

### `users` - 用户表
| 字段 | 类型 | 说明 |
|------|------|------|
| `openid` | string | 微信 OpenID（唯一） |
| `remainingQuota` | number | 剩余生成次数（新用户送 1 次） |
| `isSubscribed` | boolean | 是否有效订阅 |
| `subscribeExpire` | date | 订阅到期时间 |
| `subscribeType` | string | `single/monthly/yearly` |
| `createTime` | date | 注册时间 |

### `stories` - 故事记录表
| 字段 | 类型 | 说明 |
|------|------|------|
| `openid` | string | 所属用户 |
| `childName` | string | 孩子名字 |
| `animal` | string | 动物 |
| `behavior` | string | 故事主题/道理 |
| `style` | string | 故事风格 |
| `story` | string | 故事全文 |
| `audioUrl` | string | 音频临时URL |
| `audioFileId` | string | 云存储 FileID |
| `duration` | number | 音频时长（秒） |
| `isDeleted` | boolean | 软删除标记 |
| `createTime` | date | 创建时间 |

### `orders` - 支付订单表
| 字段 | 类型 | 说明 |
|------|------|------|
| `openid` | string | 用户 OpenID |
| `outTradeNo` | string | 商户订单号 |
| `planType` | string | `single/monthly/yearly` |
| `amount` | number | 金额（分） |
| `status` | string | `pending/paid/failed` |
| `createTime` | date | 下单时间 |

---

## Step 1：注册与准备

1. **微信小程序账号**
   - 前往 [mp.weixin.qq.com](https://mp.weixin.qq.com) 注册小程序账号
   - 类目选择：**教育 > 在线教育**（支持支付）
   - 记录 `AppID`，填入 `project.config.json`

2. **开通云开发**
   - 微信开发者工具 → 云开发 → 开通（选择按量付费环境）
   - 记录 **环境 ID**，填入 `miniprogram/app.js` 的 `ENV_ID`

3. **申请 AI API**
   | 服务 | 地址 | 用途 |
   |------|------|------|
   | DeepSeek | [platform.deepseek.com](https://platform.deepseek.com) | 故事文本生成 |
   | Minimax | [api.minimax.chat](https://api.minimax.chat) | TTS 语音合成 |

---

## Step 2：配置 API 密钥（云函数环境变量）

> ⚠️ **绝对不要把密钥硬编码在代码里！** 使用云开发控制台的「环境变量」功能。

在 **云开发控制台 → 云函数 → 对应函数 → 配置 → 环境变量** 中添加：

### `generate_story` 函数环境变量
```
LLM_API_KEY    = sk-xxxxxxxxxxxxxxxx        # DeepSeek API Key
LLM_API_URL    = https://api.deepseek.com/v1/chat/completions
LLM_MODEL      = deepseek-chat
```

### `generate_audio` 函数环境变量
```
TTS_API_KEY    = xxxxxxxxxxxxxxxx            # Minimax API Key
TTS_GROUP_ID   = 1234567890                 # Minimax Group ID
TTS_API_URL    = https://api.minimax.chat/v1/t2a_v2
```

### `wechat_pay` 函数环境变量
```
WECHAT_SUB_MCHID = 1234567890               # 微信支付子商户号
```

---

## Step 3：初始化数据库

在云开发控制台 → 数据库中：

1. 创建集合 `users`
   - 权限设置：**仅创建者可读写**（确保用户只能访问自己的数据）

2. 创建集合 `stories`
   - 权限设置：**仅创建者可读写**

3. 创建集合 `orders`
   - 权限设置：**仅管理端可读写**（防止客户端篡改订单）

---

## Step 4：部署云函数

在微信开发者工具中，**右键点击每个云函数文件夹** → 上传并部署（云端安装依赖）

部署顺序：
1. `check_quota`（基础，其他函数依赖它）
2. `save_history`
3. `generate_story`
4. `generate_audio`
5. `wechat_pay`（需先完成微信支付开通）

---

## Step 5：微信支付开通

1. 登录 [pay.weixin.qq.com](https://pay.weixin.qq.com) 申请商户号
2. 在微信小程序后台绑定支付商户号
3. 在云开发控制台 → **微信支付** → 绑定商户号
4. 将 `WECHAT_SUB_MCHID` 填入 `wechat_pay` 云函数环境变量
5. ⚠️ 支付联调需要小程序**正式版**，开发版无法真实支付

---

## Step 6：上传与发布

```
1. 微信开发者工具 → 上传代码（填写版本号和备注）
2. 前往 mp.weixin.qq.com → 版本管理 → 提交审核
3. 审核材料准备：
   - 小程序功能说明截图
   - 隐私政策页面（必须有，可在 pages 中新增）
   - 如有支付功能，需上传营业执照
4. 审核时间：通常 1-3 个工作日
5. 审核通过后 → 发布上线
```

---

## Step 7：成本估算（月度）

| 项目 | 单价 | 月均用量（500用户） | 月费用 |
|------|------|---------------------|--------|
| DeepSeek API | ~¥0.004/千token，约800token/故事 | 1000个故事 | ~¥3.2 |
| Minimax TTS | ~¥0.1/千字，约400字/故事 | 1000个故事 | ~¥40 |
| 云开发云函数 | 免费额度充足 | - | ~¥0 |
| 云开发数据库 | 免费额度充足 | - | ~¥0 |
| 云存储（MP3） | ~¥0.1/GB | 1000个×1MB | ~¥0.1 |
| **合计** | | | **~¥44/月** |

**月收入预估（500活跃用户）：**
- 20% 月费会员 × 100人 × ¥20 = ¥2,000
- 单次购买 × 200人 × ¥5 = ¥1,000
- **净利润 ≈ ¥3,000 - ¥44 = ¥2,956/月** 🎉

---

## 环境变量快速参考

| 云函数 | 变量名 | 值 |
|--------|--------|----|
| generate_story | `LLM_API_KEY` | DeepSeek Key |
| generate_story | `LLM_API_URL` | DeepSeek endpoint |
| generate_story | `LLM_MODEL` | `deepseek-chat` |
| generate_audio | `TTS_API_KEY` | Minimax Key |
| generate_audio | `TTS_GROUP_ID` | Minimax GroupID |
| wechat_pay | `WECHAT_SUB_MCHID` | 微信支付子商户号 |

---

## 常见问题

**Q: 云函数超时？**  
A: `generate_story` + `generate_audio` 合计可能需要 15-25 秒，在微信开发者工具中将云函数超时设为 **60 秒**。

**Q: 音频播放失败？**  
A: 云存储的 `tempFileURL` 只有 **7 天**有效期。建议定期刷新（可在 `save_history` get 操作中自动刷新）。

**Q: 审核被拒？**  
A: 常见原因：缺少隐私政策、支付未授权、内容描述不符。确保小程序描述与实际功能一致。

---

## 超详细部署实操清单（含每步期望结果）

本章节用于你在正式上线前，按步骤逐项确认。每一步都包含：

1. 你要做什么
2. 成功时你应该看到什么
3. 异常时最常见原因

### Phase A：本地与项目基础检查

1. 打开项目 `wechat-story-teller`
   - 操作：微信开发者工具 -> 导入项目 -> 选择项目目录。
   - 期望：能看到 4 个页面 tab（`生成故事`/`我的故事`/`会员中心`）并正常切换。
   - 异常：如果启动失败，优先检查 `project.config.json` 的 `appid` 是否已替换。

2. 校验云环境 ID
   - 操作：检查 `miniprogram/app.js` 中 `ENV_ID`。
   - 期望：启动后控制台无 `请使用 2.2.3 或以上基础库`、无 `cloud init failed`。
   - 异常：环境 ID 写错会导致所有 `wx.cloud.callFunction` 失败。

3. 校验小程序页面注册
   - 操作：检查 `miniprogram/app.json` 的 `pages` 和 `tabBar`。
   - 期望：无 `page not found`，无 tab 图标资源缺失报错。
   - 异常：路径错误或引用了不存在资源。

### Phase B：云开发配置

1. 开通并选择正确云环境
   - 操作：微信开发者工具 -> 云开发 -> 开通/切换环境。
   - 期望：云控制台能看到当前环境，且和 `ENV_ID` 一致。
   - 异常：环境不一致会出现函数找不到或数据库为空。

2. 创建数据库集合
   - 操作：创建 `users`、`stories`、`orders`。
   - 期望：集合创建后可见，权限策略已设置。
   - 异常：权限过宽会有安全风险，权限过窄会导致云函数写入失败。

3. 设置云函数环境变量
   - 操作：逐个函数设置变量。
   - `generate_story`:
     - `LLM_API_KEY`
     - `LLM_API_URL`
     - `LLM_MODEL=deepseek-chat`
   - `generate_audio`:
     - `TTS_API_KEY`
     - `TTS_GROUP_ID`
     - `TTS_API_URL`
   - `wechat_pay`:
     - `WECHAT_SUB_MCHID`
   - 期望：保存后函数详情页可见变量名（值默认被遮罩）。
   - 异常：变量缺失时函数日志会报鉴权失败或参数错误。

### Phase C：部署云函数

按顺序部署：`check_quota` -> `save_history` -> `generate_story` -> `generate_audio` -> `wechat_pay`

1. 部署 `check_quota`
   - 操作：右键函数目录 -> 上传并部署（云端安装依赖）。
   - 期望：部署成功，无语法报错。
   - 验证：在小程序首页首次打开后，`users` 集合出现当前用户文档。

2. 部署 `save_history`
   - 期望：部署成功。
   - 验证：后续生成故事后，`stories` 会新增一条记录。

3. 部署 `generate_story`
   - 期望：部署成功。
   - 验证：函数测试传入样例参数时返回 `code: 0` 和中文故事文本。

4. 部署 `generate_audio`
   - 期望：部署成功。
   - 验证：函数测试返回 `audioUrl` + `fileId` + `duration`，云存储里有 `audio/` 文件。

5. 部署 `wechat_pay`
   - 期望：部署成功。
   - 验证：`unifiedOrder` 失败时会有明确日志，不会出现回调逻辑无法进入的错误。

### Phase D：联调（不含真实支付）

1. 首页表单联调
   - 操作：输入姓名、动物、行为主题，点击生成。
   - 期望：出现加载遮罩，随后跳转播放器页面。
   - 期望数据：
     - `stories` 新增文档，字段齐全（`story`、`audioUrl`、`audioFileId`、`duration`）。
   - 异常：如果跳转失败，优先检查 `save_history` 返回的 `recordId`。

2. 播放器联调
   - 操作：进入播放器后点击播放。
   - 期望：不会自动播放；点击后开始播放；进度条变化；快进快退生效。
   - 异常：如果无声，检查 `audioUrl` 是否可访问、`generate_audio` 日志是否异常。

3. 历史记录联调
   - 操作：切到 `我的故事`。
   - 期望：看到刚生成记录，点击可打开播放器。
   - 异常：为空时检查 `save_history` 写库和列表查询条件（openid）。

### Phase E：真实支付联调（上线前必须）

1. 支付资质准备
   - 操作：完成商户号申请、子商户号绑定、云开发支付配置。
   - 期望：支付配置页面显示已绑定成功。

2. 发起支付
   - 操作：会员页选择 `单次` 或 `月费`，点击支付。
   - 期望：拉起微信支付收银台。
   - 异常：若拉不起收银台，检查 `wechat_pay` 中 `openId`、`subMchId`、环境一致性。

3. 支付回调验证
   - 操作：完成支付后观察数据库。
   - 期望：
     - `orders` 对应订单从 `pending` 变为 `paid`
     - 单次购买：`users.remainingQuota +1`
     - 月/年会员：`users.isSubscribed=true` 且 `subscribeExpire` 更新
   - 异常：如订单已支付但权益没到账，优先看 `wechat_pay` 回调日志和 `check_quota add_subscription` 日志。

### Phase F：提审与发布

1. 上传版本
   - 操作：微信开发者工具 -> 上传。
   - 期望：上传成功并有版本号。

2. 提交审核
   - 操作：mp 后台 -> 版本管理 -> 提交审核。
   - 必备材料：
     - 功能截图
     - 隐私政策
     - 支付相关资质
   - 期望：状态进入审核中。

3. 发布
   - 操作：审核通过后发布。
   - 期望：线上用户可访问，日志稳定。

---

## 如果一切正常，你应看到的“健康信号”

1. 首次打开首页，`users` 自动创建，且 `remainingQuota` 有初始值。
2. 点击生成后，依次成功调用：`check_quota(deduct)` -> `generate_story` -> `generate_audio` -> `save_history`。
3. `stories` 文档字段完整：`story`、`audioUrl`、`audioFileId`、`duration`、`createTime`。
4. 播放器默认不自动播放，用户点击后才播放。
5. 历史页能看到最新记录，能回放。
6. 支付成功后：`orders.status=paid`，用户权益同步到账。
7. 故事内容为简体中文，语音为普通话，内容适合儿童。

---

## 全项目可行性检查方法（上线前必做）

建议用“5层可行性法”做验收：功能、内容安全、支付、性能成本、运维安全。

### 1) 功能可行性（Feature Feasibility）

执行 10 次端到端流程（不同输入）：

1. 输入中文常见名词（如小明、小雨）
2. 输入非常规动物（如独角兽）
3. 输入负向行为（如不分享、发脾气）

通过标准：

1. 成功率 >= 95%
2. 平均总耗时 <= 25 秒
3. 无崩溃、无空白页、无死循环 loading

### 2) 内容可行性（Content Safety + Mandarin）

抽检 30 篇故事，按下表打标：

1. 语言：必须是简体中文（普通话语义），无英文夹杂
2. 适龄：3-8岁可理解
3. 安全：无暴力、恐怖、成人化内容
4. 教育性：有正向行为引导
5. 结尾：有温柔收束（如晚安语句）

通过标准：

1. 合格率 >= 90%
2. 严重违规（暴力/成人）= 0

### 3) 支付可行性（Payment Feasibility）

执行真实小额支付测试：

1. 单次购买测试 3 次
2. 月会员测试 2 次
3. 支付取消测试 2 次

通过标准：

1. 已支付订单到账率 = 100%
2. 取消支付不应误加权益
3. `orders` 状态与实际支付状态一致

### 4) 成本与性能可行性（Cost & Performance）

记录最近 100 次调用：

1. `generate_story` 平均耗时
2. `generate_audio` 平均耗时
3. 单次故事 token 消耗
4. 单次故事音频大小

计算：

1. 每单成本（LLM + TTS + 云资源）
2. 毛利（售价 - 成本）

通过标准：

1. 单次成本远低于 5 元（建议 < 0.5 元）
2. 月订阅在平均使用量下仍有正毛利

### 5) 运维与安全可行性（Ops & Security）

检查项：

1. API Key 全在环境变量，不在仓库明文
2. 数据库权限最小化
3. 云函数日志可追踪（含订单号、openid、函数耗时）
4. 支付回调具备幂等处理（同订单重复回调不会重复加权益）
5. 失败重试策略明确（至少人工补单流程）

通过标准：

1. 不存在明文密钥泄露
2. 不存在越权读写
3. 支付幂等测试通过

---

## 建议你按这个“上线闸门”做最终决定

满足以下全部条件再上线：

1. E2E 成功率 >= 95%
2. 内容安全严重违规 = 0
3. 支付到账率 = 100%
4. 单次生成成本在可控范围
5. 数据与密钥安全检查通过

若任一项不满足，先继续灰度测试，不建议直接全量发布。
