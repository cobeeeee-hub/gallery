# Qjs · 网站作品集

[打开作品集](https://cobeeeee-hub.github.io/gallery/)

本目录保存了 2026 年网站作品集第一版可独立部署的静态文件，包含十个站点的前端、数据和素材。各项目的原始开发仓库、远端数据库、浏览器内的个人记录和托管平台的登录验证均不包含在内。

## 本地预览

在仓库根目录运行以下命令，然后打开 [本地首页](http://127.0.0.1:8080/)。部分项目需要通过 HTTP 加载 JSON 数据。

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory web-archive/dist
```

按 Ctrl+C 停止。若使用 Nginx，把网站根目录指向 web-archive/dist，保留其内部结构。需要私有访问时，请在开放网络访问前配置身份验证并覆盖所有子目录。仅将仓库设为私有无法保护自行部署的网站。

## 作品目录

| 作品 | 路径 |
| --- | --- |
| 点线面 · 本草环图 | [herbs](dist/sites/herbs/) |
| 圆运动的古中医学 | [circle](dist/sites/circle/) |
| 方 · 病机 · 病位 | [formula](dist/sites/formula/) |
| 场边笔记 | [tennis](dist/sites/tennis/) |
| 龙中医网球队训练手册 | [team](dist/sites/team/) |
| 词间 | [words](dist/sites/words/) |
| 诊间 | [clinic](dist/sites/clinic/) |
| Elastic 耄耋 | [cat](dist/sites/cat/) |
| 大狗叫 | [dog](dist/sites/dog/) |
| 舔了吗 | [relation](dist/sites/relation/) |

首页入口为 [index.html](dist/index.html)，作品清单和导航见 [archive.js](dist/archive.js)。子站各自使用独立目录，顶部“单独打开”按钮在新标签页打开本站对应的作品。整合版与原站不会自动同步。方剂修改、诊间等本地记录不会随项目迁移，诊间仅建议使用匿名模拟资料。对外发布前请检查受限项目和素材的分享范围。
