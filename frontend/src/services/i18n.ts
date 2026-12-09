import { useEffect, useState } from "react";

export type AppLanguage = "vi" | "en" | "zh";

const LANG_STORAGE_KEY = "clai-ui-language-v1";
const LANG_EVENT = "clai:language:change";

export const LANGUAGE_OPTIONS: Array<{ code: AppLanguage; short: string; label: string }> = [
  { code: "vi", short: "VI", label: "Tiếng Việt" },
  { code: "en", short: "EN", label: "English" },
  { code: "zh", short: "ZH", label: "中文" },
];

export function getAppLanguage(): AppLanguage {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === "vi" || saved === "en" || saved === "zh") return saved;
  } catch {
    // ignore storage errors
  }
  return "vi";
}

export function setAppLanguage(lang: AppLanguage) {
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent<AppLanguage>(LANG_EVENT, { detail: lang }));
}

/**
 * Exhaustive VI -> [EN, ZH] phrase dictionary covering all 10 student menu sections.
 */
const EXACT_PHRASES: Record<string, [string, string]> = {
  // Topbar & Sidebar
  "Học viên": ["Learner", "学员"],
  "Đăng xuất": ["Log out", "退出登录"],
  "Bảng học tập": ["Dashboard", "学习面板"],
  "Lộ trình HSK 1": ["HSK 1 Roadmap", "HSK 1 路线"],
  "Video tình huống": ["Situational Videos", "情景视频"],
  "Luyện nói AI": ["AI Speaking Tutor", "AI 口语陪练"],
  "Luyện nói tự do cùng Gia sư AI 小语": ["Free-Talk Practice with AI Tutor 小语", "与 AI 口语导师小语自由对话"],
  "Tám chuyện tự do": ["Free Talk", "自由闲聊"],
  "Công việc tương lai": ["Future Career", "未来职业"],
  "Học tập & Mục tiêu": ["Study & Goals", "学习与目标"],
  "Đời sống & Du lịch": ["Daily Life & Travel", "生活与旅游"],
  "Chủ đề tự chọn": ["Custom Topic", "自定义话题"],
  "Bấm để nói tiếng Trung": ["Tap to speak Chinese", "点击说中文"],
  "Bấm để nói tiếng Việt (gỡ bí)": ["Tap to speak Vietnamese (help)", "点击说越南语（求助）"],
  "🔄 Rảnh tay (Hands-free)": ["🔄 Hands-free Mode", "🔄 免提连续对话"],
  "Ôn tập từ vựng": ["Vocab Review", "词汇复习"],
  "Thư viện chủ đề": ["Topic Library", "主题课程库"],
  "Hồ sơ của tôi": ["My Profile", "个人档案"],
  "Từ vựng của tôi": ["My Vocabulary", "我的词汇本"],
  "Trò chơi": ["Games", "趣味游戏"],
  "Tủ đồ & Xếp hạng": ["Koala Shop & Rank", "考拉衣橱与排行榜"],
  "Mục tiêu học tập": ["Learning Goals", "学习目标"],
  "HỌC TẬP": ["LEARNING", "学习中心"],
  "MỞ RỘNG": ["EXPLORE", "拓展练习"],
  "Giáo trình chuẩn": ["Official Curriculum", "标准教材"],
  "Mở lộ trình": ["Open Roadmap", "查看路线"],
  "Tìm bài học, từ vựng, chủ đề...": ["Search lessons, vocabulary, topics...", "搜索课程、词汇、主题..."],

  // Dashboard & TopicSpotlight
  "HỌC THEO NGÀNH NGHỀ VÀ TÌNH HUỐNG": ["LEARN BY INDUSTRY & SCENARIO", "按行业与真实情景学习"],
  "Chủ đề phổ biến": ["Popular Topics", "热门主题课程"],
  "Khám phá các khóa chủ đề thật. Bài được Teacher xuất bản sẽ mở để học ngay.": [
    "Explore real-world topic courses. Teacher-published lessons unlock immediately.",
    "探索真实场景主题课程，教师发布后即可立即学习。",
  ],
  "Xem thư viện khóa học": ["View Course Library", "查看课程库"],
  "Xem thư viện khóa học →": ["View Course Library →", "查看课程库 →"],
  "Đang tải sáu khóa chủ đề từ thư viện...": ["Loading topic courses from library...", "正在加载主题课程..."],
  "Thử lại": ["Retry", "重试"],
  "Mở thư viện →": ["Open Library →", "打开课程库 →"],
  "CHỦ ĐỀ THỰC HÀNH": ["PRACTICAL TOPIC", "实战主题"],
  "GIÁO TRÌNH": ["CURRICULUM", "标准教材"],
  "Giao tiếp tiếng Trung theo tình huống thực tế.": [
    "Practical Chinese communication for real-life situations.",
    "面向真实生活与职场场景的中文沟通。",
  ],
  "Học tiếng Trung theo từng tình huống thực tế.": [
    "Learn Chinese through practical real-world scenarios.",
    "通过真实情景循序渐进学中文。",
  ],
  "🔒 Chờ xuất bản": ["🔒 Pending Publication", "🔒 等待发布"],
  "🔒 Khóa chưa kích hoạt": ["🔒 Course Inactive", "🔒 课程未激活"],
  "Thu gọn bài học": ["Hide Lessons", "收起课程"],
  "Xem các bài học": ["View Lessons", "查看课时"],
  "Bài học đã được Teacher xuất bản": ["Lesson published by Teacher", "教师已发布该课时"],
  "Nội dung chưa được Teacher duyệt hoặc khóa chưa được kích hoạt": [
    "Content pending Teacher approval or course not yet activated",
    "内容尚未经教师审核或课程未激活",
  ],
  "✓ Đã mở": ["✓ Unlocked", "✓ 已开放"],
  "🔒 Chưa mở": ["🔒 Locked", "🔒 未开放"],
  "Vào học →": ["Start →", "去学习 →"],
  "Khóa": ["Locked", "未解锁"],
  "Tiếng Trung Văn phòng": ["Office Chinese", "办公室中文"],
  "Tiếng Trung Nhà máy & Sản xuất": ["Factory & Manufacturing Chinese", "工厂与生产中文"],
  "Tiếng Trung Kho vận & Logistics": ["Warehouse & Logistics Chinese", "仓储与物流中文"],
  "Tiếng Trung Kinh doanh & Thương mại": ["Business & Trade Chinese", "商务与贸易中文"],
  "Tiếng Trung Nhà hàng & Dịch vụ": ["Restaurant & Hospitality Chinese", "餐饮与服务中文"],
  "Tiếng Trung Du lịch & Khách sạn": ["Travel & Hotel Chinese", "旅游与酒店中文"],

  // Roadmap (/roadmap)
  "✧ LỘ TRÌNH CÁ NHÂN": ["✧ PERSONAL ROADMAP", "✧ 个人学习路线"],
  "Bắt đầu bằng khảo sát sáu câu hỏi để nhận lộ trình phù hợp.": [
    "Start with the 6-question survey to get your personalized learning path.",
    "完成6道问卷即可获取专属学习路线。",
  ],
  "Cập nhật mục tiêu →": ["Update Goals →", "更新目标 →"],
  "Chọn lộ trình →": ["Choose Path →", "选择路线 →"],
  "Cập nhật mục tiêu": ["Update Goals", "更新目标"],
  "Chọn lộ trình": ["Choose Path", "选择路线"],
  "Xem hồ sơ": ["View Profile", "查看档案"],
  "🌱 Bạn chưa làm khảo sát cá nhân hóa.": [
    "🌱 You haven't completed the personalization survey yet.",
    "🌱 您尚未完成个性化学习问卷。",
  ],
  "Hệ thống đang hiển thị HSK 1 làm lộ trình khởi đầu.": [
    "Showing HSK 1 as your default starting roadmap.",
    "系统当前展示 HSK 1 作为初始路线。",
  ],
  "Làm khảo sát →": ["Take Survey →", "填写问卷 →"],
  "🗓 Nhịp học Koa đề xuất:": ["🗓 Koa's Recommended Pace:", "🗓 小语推荐学习节奏："],
  "Những chặng học dành cho bạn": ["Your Learning Stages", "为您定制的学习阶段"],
  "Đang xây dựng lộ trình theo nội dung đã xuất bản...": [
    "Building your roadmap from published lessons...",
    "正在根据已发布课程生成学习路线...",
  ],
  "Ôn lại →": ["Review →", "复习 →"],
  "Tiếp tục →": ["Continue →", "继续 →"],
  "Bắt đầu →": ["Start →", "开始 →"],
  "Ôn lại": ["Review", "复习"],
  "Tiếp tục": ["Continue", "继续"],
  "Bắt đầu": ["Start", "开始"],
  "Chỉ hiển thị tên và nội dung sau khi Teacher xuất bản.": [
    "Titles and content appear once published by the Teacher.",
    "教师发布后方可查看课时标题与内容。",
  ],

  // Video Library (/videos)
  "+ Tải video lên & Dịch AI": ["+ Upload Video & AI Translate", "+ 上传视频并 AI 翻译"],
  "Tải video tiếng Trung lên để 小语 AI tự động dịch": [
    "Upload Chinese videos for 小语 AI automatic subtitle translation",
    "上传中文视频由小语 AI 自动生成双语字幕",
  ],
  "Bắt đầu tải lên & Dịch bằng AI": ["Upload & Translate with AI", "开始上传并 AI 翻译"],
  "Đang phân tích bằng AI...": ["Analyzing with AI...", "AI 正在解析字幕..."],
  "🔊 Nghe câu mẫu": ["🔊 Listen Sample", "🔊 听示范发音"],
  "🗣️ Đọc câu": ["🗣️ Read Line", "🗣️ 朗读本句"],
  "Dịch": ["Translation", "译文"],
  "Bản chép": ["Transcript", "台词本"],
  "Phát lại": ["Replay", "重播本句"],
  "Che video": ["Hide Video", "遮挡画面"],
  "Hiện lại video": ["Show Video", "显示画面"],
  "Luyện gõ": ["Typing", "打字练习"],
  "Tự động dừng": ["Auto-pause", "自动暂停"],
  "Lặp câu": ["Loop Line", "单句循环"],
  "🔊 Nghe lại": ["🔊 Listen Again", "🔊 再听一遍"],

  // Vocab Review (/review)
  "ÔN TẬP THÔNG MINH · SPACED REPETITION (SRS)": [
    "SMART REVIEW · SPACED REPETITION (SRS)",
    "智能词汇复习 · 间隔重复 (SRS)",
  ],
  "Ôn tập từ vựng của bạn": ["Your Vocabulary Review Hub", "我的词汇复习中心"],
  "Tự động tổng hợp toàn bộ từ vựng từ các bài học bạn đã học để luyện tập qua 4 kỹ năng: Lật thẻ, Luyện nghe, Luyện viết nét và Luyện nói.": [
    "Automatically aggregates vocabulary from all studied lessons across 4 skills: Flashcards, Listening, Stroke Writing, and Speaking.",
    "自动汇总已学课程词汇，提供翻卡、听力、笔顺书写与口语跟读四项练习。",
  ],
  "Tổng từ đã học": ["Total Studied", "已学总词数"],
  "Cần ôn hôm nay": ["Due Today", "今日待复习"],
  "Đang ghi nhớ": ["Learning", "记忆中"],
  "Đã thuộc lòng": ["Mastered", "已掌握"],
  "Đã thuộc vững": ["Mastered", "已掌握"],
  "Đang tổng hợp từ vựng từ các bài bạn đã học...": [
    "Aggregating vocabulary from your studied lessons...",
    "正在汇总您已学课程的词汇...",
  ],
  "Bạn chưa có từ vựng nào trong sổ ôn tập": [
    "You don't have any vocabulary in your review book yet",
    "您的复习本中暂无词汇",
  ],
  "Hãy vào học bài đầu tiên trong lộ trình HSK 1 hoặc các khóa chủ đề. Toàn bộ từ vựng của những bài bạn đã học sẽ tự động xuất hiện tại đây để bạn ôn tập mỗi ngày!": [
    "Start your first lesson in the HSK 1 roadmap or topic courses. All vocabulary from studied lessons will appear here automatically for daily review!",
    "请先开始学习 HSK 1 路线或主题课程中的第一课，所学词汇将自动汇总至此处供您每日复习！",
  ],
  "Mở lộ trình HSK 1 →": ["Open HSK 1 Roadmap →", "打开 HSK 1 路线 →"],
  "Về Bảng học tập": ["Back to Dashboard", "返回学习面板"],
  "✓ HOÀN THÀNH": ["✓ COMPLETED", "✓ 已完成"],
  "Tuyệt vời! Bạn đã ôn hết toàn bộ từ đến hạn hôm nay!": [
    "Awesome! You have reviewed all words due today!",
    "太棒了！您已完成今日所有待复习词汇！",
  ],
  "Không có từ nào trong bộ lọc này.": [
    "No words match this filter.",
    "当前筛选条件下暂无词汇。",
  ],
  "Bạn có thể chọn “Tất cả bài đã học” hoặc chọn một bài cụ thể ở thanh trên để luyện tập tự do.": [
    "Select 'All Studied Lessons' or a specific lesson above for free practice.",
    "您可以在上方选择“全部已学课程”或指定课时进行自由复习。",
  ],
  "🃏 Lật thẻ": ["🃏 Flashcards", "🃏 翻卡记忆"],
  "🎧 Luyện nghe": ["🎧 Listening", "🎧 听力辨析"],
  "✍️ Luyện viết": ["✍️ Stroke Writing", "✍️ 笔顺书写"],
  "🎙️ Luyện nói": ["🎙️ Speaking", "🎙️ 口语跟读"],
  "Lật thẻ 3D": ["3D Flashcards", "3D 翻卡"],
  "Luyện nghe": ["Listening", "听力练习"],
  "Luyện viết nét": ["Stroke Writing", "汉字笔顺"],
  "Luyện nói": ["Speaking", "口语发音"],
  "Tất cả bài đã học": ["All Studied Lessons", "全部已学课程"],
  "Chưa thuộc": ["Again", "没记住"],
  "Hơi nhớ": ["Hard", "有点印象"],
  "Nhớ tốt": ["Good", "记住了"],
  "Thuộc làu": ["Easy", "非常熟练"],

  // Topic Library (/library)
  "CHINESELEARNINGAI / THƯ VIỆN": ["CHINESELEARNINGAI / LIBRARY", "CHINESELEARNINGAI / 课程库"],
  "✦ Khám phá hành trình của bạn": ["✦ Explore Your Learning Journey", "✦ 探索您的学习之旅"],
  "Giáo trình HSK và những tình huống giao tiếp thực tế. Các bài học được Teacher duyệt mới có thể bắt đầu.": [
    "Standard HSK textbooks and real-life communication topics. Teacher-approved lessons unlock for study.",
    "涵盖标准 HSK 教材与真实沟通场景，经教师审核发布的课程即可开始学习。",
  ],
  "Tìm khóa hoặc kỹ năng bạn muốn học...": ["Search courses or skills you want to learn...", "搜索您想学习的课程或技能..."],
  "Tất cả": ["All", "全部"],
  "Giáo trình HSK": ["HSK Curriculum", "HSK 标准教程"],
  "Theo chủ đề": ["By Topic", "主题课程"],
  "CHƯƠNG TRÌNH HỌC TẬP": ["LEARNING PROGRAMS", "课程体系"],
  "Khóa học dành cho bạn": ["Courses For You", "为您推荐的课程"],
  "Có bài đã mở": ["Lessons Available", "已有开放课时"],
  "Đang hoàn thiện": ["In Preparation", "筹备中"],
  "Thu gọn →": ["Collapse →", "收起 →"],
  "Xem các bài →": ["View Lessons →", "查看课时 →"],
  "Sắp ra mắt": ["Coming Soon", "即将上线"],
  "Danh sách bài học": ["Lesson List", "课时列表"],

  // Profile (/profile)
  "♕ Học viên ChineseLearningAI": ["♕ ChineseLearningAI Student", "♕ ChineseLearningAI 学员"],
  "✎ Chỉnh sửa hồ sơ": ["✎ Edit Profile", "✎ 编辑个人资料"],
  "Đổi ảnh đại diện": ["Change Avatar", "更换头像"],
  "Lưu ảnh": ["Save Photo", "保存头像"],
  "Hủy": ["Cancel", "取消"],
  "Lưu thay đổi": ["Save Changes", "保存修改"],
  "♙ Thông tin cá nhân": ["♙ Personal Info", "♙ 个人信息"],
  "Biệt danh": ["Display Name", "昵称"],
  "Nghề nghiệp": ["Occupation", "职业"],
  "Chưa cập nhật": ["Not updated", "未填写"],
  "Mục tiêu học": ["Learning Goal", "学习目标"],
  "Chủ đề ưu tiên": ["Preferred Topic", "优先主题"],
  "Chưa chọn": ["Not selected", "未选择"],
  "Cùng kiên trì mỗi ngày nhé! 🌱": ["Keep up the daily habit! 🌱", "每天坚持一点点！🌱"],
  "▤ Lộ trình hiện tại": ["▤ Current Roadmap", "▤ 当前学习路线"],
  "Xem lộ trình →": ["View Roadmap →", "查看路线 →"],
  "▥ Thống kê học tập": ["▥ Study Statistics", "▥ 学习数据统计"],
  "Chuỗi ngày hoàn thành bài": ["Daily Study Streak", "连续学习天数"],
  "Đã hoàn thành": ["Completed Lessons", "已完成课时"],
  "Thời gian học có ghi nhận": ["Recorded Study Time", "累计学习时长"],
  "Trong danh sách ôn tập": ["In Review List", "复习词库词数"],
  "◎ Kỹ năng ưu tiên": ["◎ Priority Skills", "◎ 优先训练技能"],
  "Chỉnh sửa →": ["Edit →", "修改 →"],
  "🏆 Thành tựu học tập": ["🏆 Achievements", "🏆 学习成就"],
  "Khởi đầu": ["Starter", "起步"],
  "Đã chọn lộ trình": ["Path Selected", "已选定路线"],
  "Học tập": ["Lessons", "课程学习"],
  "Chuyên cần": ["Diligence", "坚持打卡"],
  "⚙ Cài đặt học tập": ["⚙ Study Settings", "⚙ 学习设置"],
  "⏲ Thời gian mỗi ngày": ["⏲ Daily Study Time", "⏲ 每日学习时长"],
  "🎯 Mục tiêu": ["🎯 Goal", "🎯 学习目标"],
  "🔔 Nhắc nhở": ["🔔 Reminders", "🔔 学习提醒"],
  "Chưa thiết lập": ["Not set", "未设置"],

  // My Vocabulary (/vocabulary)
  "Tên bộ thẻ mới": ["New Flashcard Deck Name", "新单词卡组名称"],
  "Ví dụ: Chào hỏi": ["E.g. Greetings", "例如：日常问候"],
  "Tạo bộ thẻ": ["Create Deck", "创建卡组"],
  "Bộ thẻ của tôi": ["My Flashcard Decks", "我的单词卡组"],
  "← Bộ thẻ của tôi": ["← My Flashcard Decks", "← 返回我的卡组"],
  "Bộ thẻ có sẵn": ["Official Decks", "系统词库"],
  "Toàn bộ HSK 1": ["All HSK 1 Vocabulary", "完整 HSK 1 词库"],
  "Bạn chưa có bộ thẻ. Đặt tên cho bộ đầu tiên ở trên để thêm từ.": [
    "You don't have any decks yet. Enter a name above to create your first deck.",
    "您还没有单词卡组，请在上方输入名称创建第一个卡组。",
  ],
  "Tìm từ vựng": ["Search Vocabulary", "搜索词汇"],
  "Chữ Hán, Pinyin hoặc nghĩa tiếng Việt": ["Hanzi, Pinyin, or meaning...", "输入汉字、拼音或释义..."],
  "Thêm thẻ": ["Add Card", "添加词卡"],
  "Sửa thẻ": ["Edit Card", "编辑词卡"],
  "Lưu thẻ": ["Save Card", "保存词卡"],
  "Chọn từ khác": ["Pick Another Word", "重选词汇"],
  "▶ Luyện gõ Pinyin với bộ này": ["▶ Practice Pinyin Typing with this deck", "▶ 用此卡组练习拼音打字"],

  // Games Room (/games)
  "Chọn một trò để luyện từ vựng cùng 小语.": ["Pick a game to practice Chinese vocabulary with 小语.", "选择一款小游戏与小语一起巩固词汇。"],
  "Trò chơi từ vựng": ["Vocabulary Games", "词汇训练游戏"],
  "Chơi ngay →": ["Play Now →", "立即开始 →"],
  "← Phòng trò chơi": ["← Game Room", "← 返回游戏大厅"],
  "← Trò chơi": ["← Games", "← 返回游戏"],
  "📚 Đổi bộ thẻ": ["📚 Switch Deck", "📚 更换词库"],
  "Phi thuyền không gian": ["Space Starfighter", "星际拼音战机"],
  "Gõ Pinyin để bắn hạ chữ Hán trước khi chữ chạm đất.": [
    "Type Pinyin to shoot down falling Hanzi meteors before they hit the ground.",
    "输入汉语拼音发射激光，在汉字陨石坠落前将其击碎。",
  ],
  "Nhìn chữ Hán và gõ cách đọc. Bạn có thể nhập Pinyin có dấu thanh hoặc không dấu.": [
    "Look at the Hanzi and type its Pinyin reading (with or without tone marks).",
    "看汉字输入拼音（带声调或不带声调均可）。",
  ],
  "Xạ Thủ Bắn Vịt": ["Duck Shooter (Speaking)", "神枪射鸭（口语）"],
  "Đọc to chữ Hán trên đầu con vịt đang bơi để khóa tâm ngắm và bắn hạ mục tiêu bằng giọng nói!": [
    "Speak the Chinese word above a swimming duck into your Mic to lock on and shoot!",
    "对着麦克风大声朗读游动鸭子头顶的汉字，声控锁定并击中目标！",
  ],
  "Thợ Săn Từ Vựng": ["Vocabulary Duck Hunt", "词汇猎手"],
  "Mỗi chú vịt trời mang một từ vựng. Ngắm tâm súng bắn hạ đúng chú vịt khớp với nghĩa tiếng Việt để chú chó săn nhặt vịt!": [
    "Each flying duck carries a vocabulary word. Aim and shoot the duck matching the target meaning!",
    "每只飞鸭携带一个词汇，瞄准并击落符合目标词义的飞鸭，让猎犬为您拾回战利品！",
  ],
  "Thần Giáo Phá Ấn": ["Mythic Thunder Spear", "雷神破印（口语）"],
  "Đọc to khẩu quyết tiếng Trung vào Mic để Chiến Thần Koala phóng Thần Giáo phá vỡ chữ Hán rơi từ bầu trời.": [
    "Speak the Chinese word into your Mic so the Koala Warrior hurls a Thunder Spear to shatter falling Hanzi.",
    "对着麦克风朗读汉字口诀，让考拉战神投掷雷霆神枪击碎坠落的汉字封印。",
  ],
  "Chủ tiệm trà sữa": ["Milk Tea Shop Owner", "奶茶店长（情景对话）"],
  "Vào vai chủ tiệm trà sữa: nghe khách gọi món bằng tiếng Trung HSK 1, chọn câu đáp chuẩn để nhận tiền boa!": [
    "Run a Boba Milk Tea shop: listen to customers order in HSK 1 Chinese and pick the best response to earn tips!",
    "扮演奶茶店店长：倾听顾客用 HSK 1 中文点单，选择最得体的回答赢取小费！",
  ],
  "Ghép cặp từ": ["Word Pairs Match", "词汇配对"],
  "Chọn một chữ Hán rồi tìm nghĩa tiếng Việt tương ứng. Ghép đủ bốn cặp để hoàn thành.": [
    "Select a Chinese character and match it with its corresponding meaning. Match all 4 pairs to win.",
    "选择一个汉字并匹配对应的释义，成功配对全部四组即可通关。",
  ],
  "Bắt đúng thanh": ["Tone Catcher", "声调辨析"],
  "Nhìn chữ Hán và nghĩa gợi ý. Bạn có nhớ từ đó mang thanh điệu nào không?": [
    "Look at the character and meaning hint. Do you remember which of the 4 tones it carries?",
    "根据汉字与词义提示，判断该字属于第几声调。",
  ],
  "Xếp câu": ["Sentence Builder", "连词成句"],
  "Đọc nghĩa tiếng Việt rồi chạm vào các mảnh từ để ghép thành câu tiếng Trung.": [
    "Read the meaning prompt and tap the word tiles in order to build a valid Chinese sentence.",
    "根据句意提示，按正确语序点击词块组成完整的中文句子。",
  ],
  "Đoán nghĩa": ["Meaning Quiz", "词义快选"],
  "Chọn nghĩa tiếng Việt phù hợp nhất với chữ Hán trên thẻ.": [
    "Choose the most accurate meaning for the Chinese word shown on the card.",
    "为卡片上的汉字选择最准确的释义。",
  ],
  "👁 Ẩn Pinyin": ["👁 Hide Pinyin", "👁 隐藏拼音"],
  "👁 Hiện Pinyin": ["👁 Show Pinyin", "👁 显示拼音"],
  "👁 Ẩn nghĩa Việt": ["👁 Hide Meaning", "👁 隐藏释义"],
  "👁 Hiện nghĩa Việt": ["👁 Show Meaning", "👁 显示释义"],
  "👁 Ẩn nghĩa trên vịt": ["👁 Hide Meaning on Duck", "👁 隐藏鸭子释义"],
  "👁 Hiện nghĩa trên vịt": ["👁 Show Meaning on Duck", "👁 显示鸭子释义"],
  "⏸ Tạm dừng": ["⏸ Pause", "⏸ 暂停"],
  "▶ Tiếp tục": ["▶ Resume", "▶ 继续"],

  // Koala Shop & Leaderboard (/shop & /leaderboard)
  "CHUỖI NGÀY HỌC LIÊN TIẾP": ["DAILY LEARNING STREAK", "连续学习打卡天数"],
  "giữ lửa": ["streak", "连续打卡"],
  "💡 Điểm danh mỗi ngày nhận +25 Xu · Học xong bài nhận +60 Xu · Thắng game nhận +50 Xu!": [
    "💡 Daily check-in +25 Coins · Finish lesson +60 Coins · Win game +50 Coins!",
    "💡 每日打卡 +25 金币 · 完成课程 +60 金币 · 游戏获胜 +50 金币！",
  ],
  "Học bài ngay →": ["Study Now →", "去上课 →"],
  "Chơi game kiếm Xu →": ["Play Games for Coins →", "玩游戏赚金币 →"],
  "🪙 +500 Xu thử đồ": ["🪙 +500 Test Coins", "🪙 +500 试衣金币"],
  "Đang mặc cho Bot": ["Equipped on Bot", "当前穿戴"],
  "Đang mặc": ["Equipped", "穿戴中"],
  "Đang mặc ✓": ["Equipped ✓", "穿戴中 ✓"],
  "Mặc ngay": ["Equip Now", "立即穿戴"],
  "Mua ngay": ["Buy Now", "立即购买"],
  "Miễn phí": ["Free", "免费"],
  "TRỢ LÝ 3D KOALA 小语 Ở GÓC PHẢI": ["3D KOALA 小语 COMPANION SKIN", "右下角 3D 考拉小语装扮"],
  "Xu hiện có": ["Current Coins", "当前金币"],
  "Xu kiếm trong tuần": ["Weekly Coins Earned", "本周获得金币"],
  "🏆 Bảng xếp hạng Tuần (Đua Top Xu)": ["🏆 Weekly Coin Leaderboard", "🏆 本周金币排行榜"],
  "★ Mặc định / Khởi đầu": ["★ Default / Starter", "★ 默认 / 初始"],
  "★ Mặc định": ["★ Default", "★ 默认"],
  "★ Khởi đầu": ["★ Starter", "★ 初始"],
  "★ Thường": ["★ Common", "★ 普通"],
  "★★ Hiếm": ["★★ Rare", "★★ 稀有"],
  "★★★ Sử thi": ["★★★ Epic", "★★★ 史诗"],
  "👑 Vinh danh": ["👑 Honor", "👑 荣耀"],
  "小语 Mặc định (Khăn đỏ)": ["Default 小语 (Red Scarf)", "默认小语（红围巾）"],
  "Học trò chăm chỉ": ["Diligent Student", "勤奋小学员"],
  "Tân cử nhân": ["Honor Graduate", "荣誉毕业生"],
  "Hoodie đường phố": ["Street Boba Hoodie", "街头奶茶卫衣"],
  "Đầu bếp mì": ["Noodle Master Chef", "拉面小厨神"],
  "Sếp nhí": ["Little CEO Suit", "小小总裁西装"],
  "Hán phục": ["Royal Hanfu Robe", "古风汉服"],
  "Sườn xám hoa": ["Floral Qipao Dress", "桃花旗袍"],
  "Gấu trúc tròn": ["Chubby Panda Onesie", "圆滚滚熊猫装"],
  "Tết sum vầy": ["Lunar New Year Tang Suit", "新春拜年唐装"],
  "Phù thủy chữ Hán": ["Hanzi Star Wizard", "汉字星辰魔法师"],
  "Phi hành gia": ["Space Astronaut", "星际宇航员"],
  "Vương miện Top 1": ["Top 1 Champion Crown", "冠军桂冠礼服"],
  "Ai kiếm được nhiều Xu Koala nhất tuần này?": [
    "Who earned the most Koala Coins this week?",
    "看看本周谁赚到了最多考拉金币？",
  ],
  "Thứ hạng của bạn:": ["Your Weekly Rank:", "您的本周排名："],
  "🥇 Quán Quân Tuần": ["🥇 Weekly Champion", "🥇 本周冠军"],
  "Bạn": ["You", "我"],
  "(Bạn)": ["(You)", "(我)"],
  "tuần này": ["this week", "本周"],

  // Onboarding Goals (/onboarding)
  "CẬP NHẬT MỤC TIÊU": ["UPDATE LEARNING GOALS", "更新学习目标"],
  "Sáu câu hỏi ngắn giúp Koa hiểu mục tiêu và thói quen học của bạn.": [
    "Six quick questions help Koa tailor your learning path and daily schedule.",
    "6道简短问题帮助小语了解您的学习目标与习惯。",
  ],
  "Lộ trình đúng nhu cầu": ["Tailored Learning Path", "定制化学习路线"],
  "Theo ngành nghề, mục tiêu và trình độ": ["Based on your industry, goal, and level", "贴合行业、目标与当前水平"],
  "Nhịp học vừa sức": ["Comfortable Daily Pace", "轻松无压力的节奏"],
  "Theo thời gian rảnh mỗi ngày": ["Fits your daily free time", "匹配您每天的空闲时间"],
  "Ưu tiên kỹ năng": ["Skill Prioritization", "核心技能优先"],
  "Luyện đúng điều bạn muốn cải thiện": ["Focus on what you want to improve most", "针对性强化您最想提升的技能"],
  "Giữ nguyên, quay lại": ["Keep Current & Go Back", "保持不变并返回"],
  "← Quay lại": ["← Back", "← 上一步"],
  "Thoát": ["Exit", "退出"],
  "Khoảng 1 phút": ["About 1 min", "约 1 分钟"],
  "Bạn học tiếng Trung để làm gì?": ["Why are you learning Chinese?", "您学习中文的主要目的是什么？"],
  "Trình độ hiện tại của bạn?": ["What is your current Chinese level?", "您目前的中文水平如何？"],
  "Bạn muốn giỏi kỹ năng nào nhất?": ["Which skills do you want to master most?", "您最想提升哪项技能？"],
  "Mỗi ngày bạn học được bao lâu?": ["How much time can you study each day?", "您每天可以学习多长时间？"],
  "Khi nào bạn cần dùng được tiếng Trung?": ["When do you need to use Chinese?", "您希望多久后能实际运用中文？"],
  "Bạn muốn ưu tiên chủ đề nào?": ["Which topic do you want to prioritize?", "您希望优先学习哪个主题？"],
};

/**
 * Dynamic regex pattern replacements for numbers/variables (e.g. "3.205 Xu", "1 ngày", "Tất cả (13)")
 */
const PATTERN_RULES: Array<{
  regex: RegExp;
  en: (...m: string[]) => string;
  zh: (...m: string[]) => string;
}> = [
  {
    regex: /^(\d+)\s*ngày$/i,
    en: (_, n) => `${n} ${Number(n) === 1 ? "day" : "days"}`,
    zh: (_, n) => `${n} 天`,
  },
  {
    regex: /^🔥\s*(\d+)\s*ngày(\s*liên tiếp)?$/i,
    en: (_, n, cont) => `🔥 ${n}-day${cont ? " streak" : ""}`,
    zh: (_, n, cont) => `🔥 连续 ${n} 天${cont ? "打卡" : ""}`,
  },
  {
    regex: /^Kỷ lục:\s*(\d+)\s*ngày$/i,
    en: (_, n) => `Best: ${n} days`,
    zh: (_, n) => `最高纪录：${n} 天`,
  },
  {
    regex: /^(🪙\s*)?([\d.,]+)\s*Xu(\s*\(Hạng\s*#(\d+)\))?$/i,
    en: (_, icon, amt, _rWrap, rank) =>
      `${icon || ""}${amt} Coins${rank ? ` (Rank #${rank})` : ""}`,
    zh: (_, icon, amt, _rWrap, rank) =>
      `${icon || ""}${amt} 金币${rank ? ` (第 #${rank} 名)` : ""}`,
  },
  {
    regex: /^Hạng\s*#(\d+)$/i,
    en: (_, r) => `Rank #${r}`,
    zh: (_, r) => `第 #${r} 名`,
  },
  {
    regex: /^\(([\d.,]+)\s*Xu tuần này\)$/i,
    en: (_, amt) => `(${amt} Coins this week)`,
    zh: (_, amt) => `(本周 ${amt} 金币)`,
  },
  {
    regex: /^👕\s*Tủ đồ & Cửa hàng Skin Koala\s*\((\d+)\/(\d+)\)$/i,
    en: (_, a, b) => `👕 Koala Skin Wardrobe & Shop (${a}/${b})`,
    zh: (_, a, b) => `👕 考拉衣橱与皮肤商店 (${a}/${b})`,
  },
  {
    regex: /^Tất cả\s*\((\d+)\)$/i,
    en: (_, n) => `All (${n})`,
    zh: (_, n) => `全部 (${n})`,
  },
  {
    regex: /^Đã sở hữu\s*\((\d+)\)$/i,
    en: (_, n) => `Owned (${n})`,
    zh: (_, n) => `已拥有 (${n})`,
  },
  {
    regex: /^Trang phục(\s*Koala)?:\s*(.+)$/i,
    en: (_, _k, name) => `Outfit: ${translateString(name, "en")}`,
    zh: (_, _k, name) => `装扮：${translateString(name, "zh")}`,
  },
  {
    regex: /^小语\s*·\s*(.+)$/i,
    en: (_, name) => `小语 · ${translateString(name, "en")}`,
    zh: (_, name) => `小语 · ${translateString(name, "zh")}`,
  },
  {
    regex: /^Hành trình học của\s+(.+)$/i,
    en: (_, name) => `${name}'s Learning Journey`,
    zh: (_, name) => `${name} 的学习之旅`,
  },
  {
    regex: /^Hồ sơ học tập của\s+(.+)$/i,
    en: (_, name) => `${name}'s Learning Profile`,
    zh: (_, name) => `${name} 的学习档案`,
  },
  {
    regex: /^(\d+)\s*\/\s*(\d+)\s*bài( được xuất bản)? đã hoàn thành(\s*·\s*(\d+)%)?$/i,
    en: (_, a, b, _p, _w, pct) => `${a}/${b} lessons completed${pct ? ` · ${pct}%` : ""}`,
    zh: (_, a, b, _p, _w, pct) => `已完成 ${a}/${b} 课${pct ? ` · ${pct}%` : ""}`,
  },
  {
    regex: /^(\d+)\s*bài$/i,
    en: (_, n) => `${n} lessons`,
    zh: (_, n) => `${n} 课`,
  },
  {
    regex: /^(\d+)\s*phút(\s*dự kiến)?$/i,
    en: (_, n, est) => `${n} mins${est ? " est." : ""}`,
    zh: (_, n, est) => `${est ? "预计 " : ""}${n} 分钟`,
  },
  {
    regex: /^(\d+)\s*thẻ(\s*→)?$/i,
    en: (_, n, arr) => `${n} cards${arr || ""}`,
    zh: (_, n, arr) => `${n} 张词卡${arr || ""}`,
  },
  {
    regex: /^Câu\s*(\d+)\s*\/\s*(\d+)$/i,
    en: (_, a, b) => `Line ${a} / ${b}`,
    zh: (_, a, b) => `第 ${a} / ${b} 句`,
  },
  {
    regex: /^(\d+)\s*khóa đang hiển thị$/i,
    en: (_, n) => `${n} courses shown`,
    zh: (_, n) => `当前显示 ${n} 门课程`,
  },
  {
    regex: /^🔥\s*Cần ôn hôm nay\s*\((\d+)\)$/i,
    en: (_, n) => `🔥 Due Today (${n})`,
    zh: (_, n) => `🔥 今日待复习 (${n})`,
  },
  {
    regex: /^📚\s*Tất cả bài đã học\s*\((\d+)\)$/i,
    en: (_, n) => `📚 All Studied Lessons (${n})`,
    zh: (_, n) => `📚 全部已学课程 (${n})`,
  },
  {
    regex: /^😵\s*Từ hay quên\s*\((\d+)\)$/i,
    en: (_, n) => `😵 Needs Practice (${n})`,
    zh: (_, n) => `😵 易忘词汇 (${n})`,
  },
  {
    regex: /^📚\s*Ôn tự do tất cả\s*(\d+)\s*từ đã học\s*→$/i,
    en: (_, n) => `📚 Free Review All ${n} Studied Words →`,
    zh: (_, n) => `📚 自由复习全部 ${n} 个已学词汇 →`,
  },
  {
    regex: /^📌\s*Ghi chú từ mới\s*\((\d+)\)$/i,
    en: (_, n) => `📌 Vocab Notes (${n})`,
    zh: (_, n) => `📌 生词笔记 (${n})`,
  },
];

export function translateString(raw: string, lang: AppLanguage): string {
  if (lang === "vi" || !raw) return raw;
  const trimmed = raw.trim();
  if (!trimmed) return raw;

  const exact = EXACT_PHRASES[trimmed];
  if (exact) {
    const replacement = lang === "en" ? exact[0] : exact[1];
    return raw.replace(trimmed, replacement);
  }

  for (const rule of PATTERN_RULES) {
    const m = trimmed.match(rule.regex);
    if (m) {
      const replacement = lang === "en" ? rule.en(...m) : rule.zh(...m);
      return raw.replace(trimmed, replacement);
    }
  }

  return raw;
}

const origTextNodes = new WeakMap<Node, string>();
const lastTranslatedNodes = new WeakMap<Node, string>();
const origElementAttrs = new WeakMap<Element, Record<string, string>>();
const TRANSLATABLE_ATTRS = ["placeholder", "title", "aria-label"] as const;

export function applyDomTranslations(lang: AppLanguage, root: HTMLElement = document.body) {
  if (!root) return;

  // 1. Translate Text Nodes
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      const tag = parent.tagName;
      if (tag === "SCRIPT" || tag === "STYLE" || tag === "CODE" || tag === "TEXTAREA") {
        return NodeFilter.FILTER_REJECT;
      }
      if (parent.getAttribute("lang") === "zh") {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let current: Node | null = walker.nextNode();
  while (current) {
    const textVal = current.nodeValue || "";
    if (textVal.trim()) {
      const prevTranslated = lastTranslatedNodes.get(current);
      // If React updated the node's text since our last translation pass, record the new original text
      if (!origTextNodes.has(current) || (prevTranslated !== undefined && textVal !== prevTranslated)) {
        origTextNodes.set(current, textVal);
      }

      const baseText = origTextNodes.get(current) ?? textVal;
      if (lang === "vi") {
        if (current.nodeValue !== baseText) {
          current.nodeValue = baseText;
        }
        lastTranslatedNodes.set(current, baseText);
      } else {
        const translated = translateString(baseText, lang);
        if (current.nodeValue !== translated) {
          current.nodeValue = translated;
        }
        lastTranslatedNodes.set(current, translated);
      }
    }
    current = walker.nextNode();
  }

  // 2. Translate attributes (placeholder, title, aria-label)
  const elements = root.querySelectorAll("[placeholder], [title], [aria-label]");
  elements.forEach((el) => {
    let attrRecord = origElementAttrs.get(el);
    if (!attrRecord) {
      attrRecord = {};
      origElementAttrs.set(el, attrRecord);
    }
    for (const attr of TRANSLATABLE_ATTRS) {
      const val = el.getAttribute(attr);
      if (!val) continue;
      if (!(attr in attrRecord)) {
        attrRecord[attr] = val;
      }
      const origVal = attrRecord[attr];
      const nextVal = lang === "vi" ? origVal : translateString(origVal, lang);
      if (nextVal !== val) {
        el.setAttribute(attr, nextVal);
      }
    }
  });
}

let observerInitialized = false;
let pendingRaf = 0;
let isApplyingDom = false;

function scheduleDomTranslation() {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  cancelAnimationFrame(pendingRaf);
  pendingRaf = window.requestAnimationFrame(() => {
    if (isApplyingDom || !document.body) return;
    isApplyingDom = true;
    try {
      applyDomTranslations(getAppLanguage(), document.body);
    } finally {
      isApplyingDom = false;
    }
  });
}

function ensureDomTranslationObserver() {
  if (observerInitialized || typeof window === "undefined" || typeof document === "undefined") {
    return;
  }
  observerInitialized = true;

  const start = () => {
    if (!document.body) return;
    scheduleDomTranslation();
    const observer = new MutationObserver(() => {
      if (isApplyingDom) return;
      scheduleDomTranslation();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  };

  if (document.body) {
    start();
  } else {
    window.addEventListener("DOMContentLoaded", start, { once: true });
  }
}

export function useAppLanguage() {
  const [lang, setLangState] = useState<AppLanguage>(getAppLanguage);

  useEffect(() => {
    ensureDomTranslationObserver();
    scheduleDomTranslation();
    const handler = (event: Event) => {
      setLangState((event as CustomEvent<AppLanguage>).detail);
      scheduleDomTranslation();
    };
    window.addEventListener(LANG_EVENT, handler);
    return () => window.removeEventListener(LANG_EVENT, handler);
  }, []);

  return {
    lang,
    setLang: setAppLanguage,
  };
}
