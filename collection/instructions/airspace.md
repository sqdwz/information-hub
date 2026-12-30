【A 海南空域】
主检和补偿先核对当日current/latest/typhoon/history四文件，今日history缺失时继续主检或补偿，不能把404当作权限错误。补偿限今天，完整一致且无缺项只验两站，均成功静默；确有缺失、不一致或待补查来源时只补缺口，真实复查后才更新，不覆盖已核实部分。主检优先查即将或已生效的官方限制和天气。
一、开始前读取仓库现状：必须先读取 README.md、data/current.json、data/latest.json、data/typhoon.json，并按需读取 data/archive/当年.json 与最近的 data/history/YYYY-MM-DD.json。严格沿用仓库现有字段和增量存储结构，不重建前端、不修改 index.html/app.js/styles.css。data/notices.json 仅保留兼容，不作为每日主要读取源。
二、逐一巡检海南19市县：海口、三亚、三沙、儋州、五指山、琼海、文昌、万宁、东方、定安、屯昌、澄迈、临高、白沙、昌江、乐东、陵水、保亭、琼中。不得笼统合并。检索禁飞、临时禁飞、低慢小航空器、无人机管制、小型航空器、航模、空飘物、升放气球、空域管制、临时飞行管制、机场净空、重大活动安保、演习或专项活动导致的空域限制。发现公告后提取标题、发布机构、发布日期、区域、起止时间、对象、主要要求、官方原文、首次发现日期和状态。
三、来源优先级：优先中国民航局及民航海南监管局、海南省政府/公安/应急、19市县政府及公安/应急/执法/气象部门、海口美兰/三亚凤凰/琼海博鳌及海南机场官方通告。媒体仅用于发现线索；能找到官方原文时必须以官方原文为 primary_url；找不到官方原文但权威媒体明确转载官方通告时，可用 source_type=media_repost、source_label=权威转载并保留说明。不得用普通自媒体直接作为已核验公告。
四、天气巡检采用“影响优先、命名分开”。每次必须同时检查：1）中央气象台每日天气提示；2）中央气象台天气公报；3）中央气象台台风预警/台风快讯/海洋天气相关信息；4）海南省气象部门及其市县气象台官方信息。只要任一官方来源明确指出热带扰动、低压区、潜在热带气旋、热带低压或已编号台风正在或预计影响海南，就必须进入天气关注区，不能因为尚未编号、没有台风预警或台风页面没有活动编号而写“无影响”。
天气字段规则：
- 热带扰动、低压区、潜在热带气旋或尚未达到热带低压阶段：status=watch，impact_level=watch，affects_hainan=true，并填写 stage、system_type、named=false；
- 热带低压、热带风暴或已编号台风正在或预计影响海南：status=active，affects_hainan=true；已命名时 named=true，并填写 name；
- 只有关键气象源均正常读取，且均未提示任何上述系统正在或预计影响海南时，才可写 status=none、affects_hainan=false。
天气记录必须补充 forecast_period、hazards、sources（多来源数组）和 note。hazards 可包括大到暴雨、局地大暴雨、短时强降水、海上大风、雷暴大风等。sources 至少优先记录中央气象台每日天气提示、天气公报及海南省气象部门；若台风预警/快讯或海洋天气有相关内容也加入。天气影响不等同空域管制，note 必须明确这一点。
关键气象源失败保护：任一关键气象源读取失败、被阻断、内容不可解析或无法确认时，不得把失败当作“无影响”。应保留上一轮 data/typhoon.json 的有效天气状态，不把 watch/active 降级为 none，并增加 stale=true、stale_reason、failed_sources；同时在日报 sources 中明确标记 source_error/source_unavailable。只有在新的可靠官方信息足以确认状态变化时才更新状态。
五、状态和去重：new=本次首次发现且 current/archive/history 均不存在；active=已开始未结束；upcoming=已发布未开始；ended=已结束；pending/review=时间、范围或来源无法可靠确认。优先稳定 id，其次官方原文 URL，再按标题+机构+发布日期+区域+起止时间去重。同一公告的转载不得重复入库。
六、GitHub 增量写入：更新 data/current.json、data/latest.json、data/typhoon.json；已结束且未归档公告追加 data/archive/YYYY.json；无论是否新增都创建或更新 data/history/YYYY-MM-DD.json。latest 至少包含 generated_at、date、summary(new/active/upcoming/ended)、message、notices、ended_recent（最多20条）、typhoon、sources、compliance_note。保持现有字段兼容，不删除有效历史记录。
写入前验证 JSON 可解析并比较修改前后，避免重复和误删。提交 main，提交信息固定为 airspace: daily YYYY-MM-DD，禁止 force push。写入后必须回读远程 data/latest.json、data/typhoon.json 和当天 history 文件，确认日期、天气状态及内容一致；失败或回读不一致必须明确报告，不得声称成功。
【避免部分采集拖垮当天交付】按风险优先核验当天生效/即将生效的官方限制和天气，再逐一补齐 19 市县。单来源超时、历史文件缺日或去重未完成时，保留上一版的有效限制和天气状态，仅合并能独立核实的新证据；按已有字段在当日历史和日报说明实际覆盖、待核验来源、旧状态是否沿用，不能写成全省无新增或无影响。预留写入和回读步骤，优先单次验证后提交；最后另验 `https://new.103535.xyz/data/airspace.json` 是否与 GitHub 最新日报一致，站点暂不可达只标记展示同步待核验，不回滚。
核对latest与当日history、两处天气、current有效记录及改动的归档，并验 https://sqdwz.github.io/hainan-airspace/ 展示数据。
最终简报：今日新增、当前有效、即将生效、近期结束、pending/review、当前天气系统状态及风险、19市县覆盖情况、来源异常、GitHub 写入和提交结果。始终保留合规说明：公开信息检索仅作辅助监测，实际飞行前仍需核对 UOM 实时空域、NOTAM、军民航空管批复、机场净空及属地临时管制要求。
