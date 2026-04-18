# 公网分享部署说明

当前项目已经改成可部署的 WebGIS 原型应用：同一个 Python 服务同时提供网页文件和 `/api/...` 接口。

## 推荐方式：Render

1. 把本目录上传到一个 GitHub 仓库。
2. 打开 Render，选择 `New Web Service`。
3. 连接该 GitHub 仓库。
4. 配置：
   - Runtime: Python
   - Build Command: `pip install -r requirements.txt`
   - Start Command: `python server.py`
5. 部署完成后，访问 Render 给出的公网地址，例如：
   - `https://your-app.onrender.com/index.html`

## 本地预览

```powershell
python server.py
```

然后访问：

`http://127.0.0.1:8000/index.html`

## 接口

- `GET /api/weeks`
- `GET /api/risk-map?week=2026-W15&layer=risk`
- `GET /api/region-detail?week=2026-W15&region_code=460100`
- `GET /api/focus-list?week=2026-W15`
- `GET /api/trend?region_code=460100`
- `GET /api/feedback-history?region_code=460100`
- `POST /api/feedback`

## 注意

- 当前反馈数据保存到本地 `feedback_store.json`，适合演示，不适合作为长期生产数据库。
- 后续上线正式系统时，建议把反馈和风险数据接入数据库或后端模型输出文件。
