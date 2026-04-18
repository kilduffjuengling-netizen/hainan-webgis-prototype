# 基于社交网络信息的海南传染病风险预警原型

这是一个用于大创答辩和科研项目展示的静态 WebGIS 前端原型，定位为科研/政务风轻量化风险预警系统。

## 打开方式

直接在浏览器中打开：

`C:\Users\19837\Documents\Codex\2026-04-17-webgis-a-e-c-g-region-2\index.html`

## 本次升级内容

- 地图已替换为海南市县级真实行政区边界数据，使用本地 `hainan.js` 离线加载，三沙市以离岛小图呈现。
- 去除了原手工拼接 SVG 示意图、椭圆外框和装饰弧线。
- 全局配色按答辩版要求统一为 `#F7F5EF`、`#FCFBF8`、`#2E4053`、`#D8DEE3`，风险色为 `#C46E62`、`#CDB072`、`#8FA593`。
- 地图、重点关注名单、区域诊断、趋势图、反馈模块实现联动。
- 支持周次切换、风险筛选、地区搜索、反馈状态筛选、重点关注筛选。
- 增加风险分级、下一周重点关注、空间支持 3 个图层。
- 增加输入暴露图层，按 `E_score` 透明度表达外部输入暴露强度。
- A/E/C/G 四因素已改为横向条形图。
- 增加自动风险解释文本、风险变化方向、主要驱动因素提示。
- 增加反馈闭环：当前地区绑定、反馈状态、备注、保存时间和历史记录。
- 增加重点关注名单排序、状态标签和 CSV 导出。
- 答辩版已隐藏“后端接口预留”等开发辅助模块，页面聚焦地图、诊断、名单和趋势。

## 数据字段预留

前端已预留以下字段，后续可由 Python 后端接口替换 `app.js` 中的静态数据：

- `region_name`
- `week_label`
- `risk_level`
- `risk_score`
- `A_score`
- `E_score`
- `C_score`
- `G_score`
- `focus_flag`
- `focus_rank`
- `trend_series`
- `feedback_status`
- `feedback_note`
- `updated_at`

## 后端接口建议

当前原型已提供动态接口：

- `GET /api/weeks`
- `GET /api/risk-map?week=2026-W15&layer=risk`
- `GET /api/region-detail?week=2026-W15&region_code=460100`
- `GET /api/focus-list?week=2026-W15`
- `GET /api/trend?region_code=460100`
- `GET /api/feedback-history?region_code=460100`
- `POST /api/feedback`

启动方式：

```powershell
python server.py
```

访问地址：

`http://127.0.0.1:8000/index.html`

公网分享部署见：

`DEPLOY.md`

## 边界数据说明

`hainan.geojson` / `hainan.js` 来自公开 GeoJSON 边界数据源，并按本地静态演示方式保存。页面使用行政区 `adcode` 映射中文市县名，以确保浏览器本地打开时名称显示稳定。
