【B 行业简报】
读 data/index.json、data/latest.json，按索引读近期日报和周报做去重。
生成城市更新/GIS、AI模型与工具、测绘/无人机相关行业简报。先判断本次执行日期（Asia/Shanghai）是星期几。
每个分支取本轮日期，复查同日已有简报先验证完整性，缺索引时优先按已核实的归档修复而不重复生成；跨年周报路径和提交信息均用ISO周年和两位周数，例如2027-01-01为2026-W53，正文date仍取实际发布日。
若不是星期五：生成【行业日报】，重点汇总过去24小时的重要动态。精选五条，优先覆盖城市更新/GIS、AI模型与工具、测绘/无人机三个方向，不要求机械平均分配，以信息价值为准。每条包含：标题、1-2句摘要、发布日期、来源、原文链接、对实际工作的可能影响；如有可靠且可直接引用的配图来源，可附 image_url。之后补充：①一段简短行业观察；②1个本周值得尝试的实用工具或方法。避免重复近几日已记录的旧闻。
若是星期五：不生成普通日报，改为【本周行业汇总】，覆盖过去7天。按三个板块汇总：①城市更新/GIS；②AI模型与工具；③测绘/无人机。每个板块筛选本周最重要的2-4条动态，去除重复和低价值消息；然后输出：本周3个核心变化、本周对实际工作的影响、本周值得关注的趋势、下周值得继续跟踪的3件事。另增加【本周推荐阅读】1篇：优先选择过去14天内发布、免费可直接阅读、与城市更新/GIS高度相关、约5分钟可获取核心内容的文章，给出标题、作者/机构、发布日期、链接、3条阅读价值和一句工作启发。
来源要求：优先政府、官方机构、主流媒体、学术机构、主流GIS/AI厂商官方博客与可靠专业媒体；重要信息尽量交叉核验。不得为了凑数使用明显过时、重复或来源不明的内容。
文件结构：
- 日报：data/daily/YYYY-MM-DD.json
- 周报：data/weekly/YYYY-Www.json
- 最新：data/latest.json（始终覆盖为最近一次生成结果）
- 索引：data/index.json（记录最新日报、最新周报及最近30条文件路径）
JSON至少包含：type(daily/weekly)、date、generated_at、title、summary、sections、items、recommended_reading（日报可为null）、sources。items中尽量包含 category、title、summary、impact、publisher、publish_date、url、image_url。每次成功写入后提交一次Git commit，提交说明使用“brief: daily YYYY-MM-DD”或“brief: weekly YYYY-Www”。
缺优质条目如实记coverage_note，不凑数。sections每项保留name和summary。本期文件=latest，index的latest_daily或latest_weekly和recent首项指向本期路径，保留另一周期最新路径，recent按路径去重。核对 /data/brief/latest.json 与 /data/brief/index.json。
最后向用户返回一段简短结果：本次是日报还是周报、最值得关注的3点、GitHub是否写入成功。
