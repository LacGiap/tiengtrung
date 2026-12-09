export type VocabNoteItem = {
  word: string;
  pinyin: string;
  meaning_vi: string;
  note?: string;
};

export type VideoSegment = {
  index: number;
  start_sec: number;
  end_sec: number;
  speaker: string;
  hanzi: string;
  pinyin: string;
  meaning_vi: string;
  highlight?: string;
  notes?: VocabNoteItem[];
};

export type VideoLesson = {
  id: string;
  lesson_number?: number;
  title_vi: string;
  summary_vi: string;
  level: string;
  topic: string;
  category: string;
  duration_label: string;
  stored_filename: string | null;
  youtube_url?: string | null;
  original_filename?: string;
  ai_source?: string;
  ai_model?: string | null;
  ai_error?: string | null;
  created_at: string;
  segments: VideoSegment[];
  vocabulary_notes?: VocabNoteItem[];
};

const OVERRIDES_KEY = "clai_video_lessons_overrides_v1";
const CUSTOM_YT_VIDEOS_KEY = "clai_custom_yt_videos_v1";
const DELETED_VIDEOS_KEY = "clai_deleted_video_ids_v1";

export function extractYouTubeId(input?: string | null): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/i,
    /[?&]v=([a-zA-Z0-9_-]{11})/i,
  ];
  for (const reg of patterns) {
    const match = trimmed.match(reg);
    if (match && match[1]) return match[1];
  }
  return null;
}

export function getYouTubeEmbedUrl(input?: string | null, startSec = 0): string | null {
  const id = extractYouTubeId(input);
  if (!id) return null;
  const startParam = startSec > 0 ? `&start=${Math.floor(startSec)}` : "";
  return `https://www.youtube.com/embed/${id}?rel=0&modestbranding=1&playsinline=1${startParam}`;
}

export const FIXED_HSK1_YOUTUBE_VIDEOS: VideoLesson[] = [
  {
    id: "hsk1-lesson-1",
    lesson_number: 1,
    title_vi: "Bài 1 · AI小语，你好！ (Xin chào AI Tiểu Ngữ!)",
    summary_vi: "Bài giảng cố định HSK 1 Bài 1: Cách chào hỏi 你好 / 您好, cảm ơn 谢谢 và tạm biệt 再见.",
    level: "HSK 1",
    topic: "Giáo trình HSK 1",
    category: "15 Bài cố định",
    duration_label: "Bài 1 · YouTube",
    stored_filename: null,
    youtube_url: "https://www.youtube.com/watch?v=FmldJqW1Hd4",
    created_at: "2026-11-30T08:01:00Z",
    segments: [
      {
        index: 1,
        start_sec: 0,
        end_sec: 5,
        speaker: "李文 · Lý Văn",
        hanzi: "AI小语，你好！",
        pinyin: "AI Xiǎoyǔ, nǐ hǎo!",
        meaning_vi: "Xin chào AI Tiểu Ngữ!",
        highlight: "你好",
        notes: [{ word: "你好", pinyin: "nǐ hǎo", meaning_vi: "xin chào" }],
      },
      {
        index: 2,
        start_sec: 5,
        end_sec: 10,
        speaker: "小语 · Tiểu Ngữ",
        hanzi: "您好！很高兴可以帮助您。",
        pinyin: "nín hǎo! hěn gāoxìng kěyǐ bāngzhù nín.",
        meaning_vi: "Chào bạn! Rất vui được giúp đỡ bạn.",
        highlight: "您好",
        notes: [{ word: "您好", pinyin: "nín hǎo", meaning_vi: "xin chào (lịch sự, kính trọng)" }],
      },
      {
        index: 3,
        start_sec: 10,
        end_sec: 16,
        speaker: "李文 · Lý Văn",
        hanzi: "谢谢你，小语，再见！",
        pinyin: "xièxie nǐ, Xiǎoyǔ, zàijiàn!",
        meaning_vi: "Cảm ơn cậu nhé Tiểu Ngữ, tạm biệt!",
        highlight: "再见",
        notes: [
          { word: "谢谢", pinyin: "xièxie", meaning_vi: "cảm ơn" },
          { word: "再见", pinyin: "zàijiàn", meaning_vi: "tạm biệt" },
        ],
      },
    ],
    vocabulary_notes: [
      { word: "你好", pinyin: "nǐ hǎo", meaning_vi: "xin chào", note: "Lời chào thông dụng nhất trong tiếng Trung" },
      { word: "您好", pinyin: "nín hǎo", meaning_vi: "chào ông/bà/ngài", note: "Dùng khi chào người lớn tuổi hoặc cấp trên" },
      { word: "谢谢", pinyin: "xièxie", meaning_vi: "cảm ơn", note: "Đáp lại bằng 不客气 (đừng khách sáo)" },
      { word: "再见", pinyin: "zàijiàn", meaning_vi: "tạm biệt", note: "Chào khi chia tay, hẹn gặp lại" },
    ],
  },
  {
    id: "hsk1-lesson-2",
    lesson_number: 2,
    title_vi: "Bài 2 · 我叫李文 (Mình tên là Lý Văn)",
    summary_vi: "Bài giảng cố định HSK 1 Bài 2: Cách hỏi và giới thiệu họ tên với 叫, 姓 và 什么名字.",
    level: "HSK 1",
    topic: "Giáo trình HSK 1",
    category: "15 Bài cố định",
    duration_label: "Bài 2 · YouTube",
    stored_filename: null,
    youtube_url: "https://www.youtube.com/watch?v=zkFTZ8pQUOc",
    created_at: "2026-11-30T08:02:00Z",
    segments: [
      {
        index: 1,
        start_sec: 0,
        end_sec: 5,
        speaker: "老师 · Giáo viên",
        hanzi: "你好，请问你叫什么名字？",
        pinyin: "nǐ hǎo, qǐngwèn nǐ jiào shénme míngzi?",
        meaning_vi: "Xin chào, cho hỏi bạn tên là gì?",
        highlight: "什么名字",
        notes: [
          { word: "叫", pinyin: "jiào", meaning_vi: "gọi là, tên là" },
          { word: "名字", pinyin: "míngzi", meaning_vi: "tên" },
        ],
      },
      {
        index: 2,
        start_sec: 5,
        end_sec: 10,
        speaker: "李文 · Lý Văn",
        hanzi: "我姓李，我叫李文。",
        pinyin: "wǒ xìng Lǐ, wǒ jiào Lǐ Wén.",
        meaning_vi: "Em họ Lý, em tên là Lý Văn.",
        highlight: "姓李",
        notes: [{ word: "姓", pinyin: "xìng", meaning_vi: "họ (danh từ / động từ)" }],
      },
      {
        index: 3,
        start_sec: 10,
        end_sec: 16,
        speaker: "老师 · Giáo viên",
        hanzi: "认识你很高兴！",
        pinyin: "rènshi nǐ hěn gāoxìng!",
        meaning_vi: "Rất vui được làm quen với bạn!",
        highlight: "高兴",
        notes: [
          { word: "认识", pinyin: "rènshi", meaning_vi: "quen biết" },
          { word: "高兴", pinyin: "gāoxìng", meaning_vi: "vui vẻ" },
        ],
      },
    ],
  },
  {
    id: "hsk1-lesson-3",
    lesson_number: 3,
    title_vi: "Bài 3 · 我是中国人 (Mình là người Trung Quốc)",
    summary_vi: "Bài giảng cố định HSK 1 Bài 3: Câu chữ 是, trợ từ sở hữu 的 và câu hỏi Có–không với 吗.",
    level: "HSK 1",
    topic: "Giáo trình HSK 1",
    category: "15 Bài cố định",
    duration_label: "Bài 3 · YouTube",
    stored_filename: null,
    youtube_url: "https://www.youtube.com/watch?v=JMStfbZDt1k",
    created_at: "2026-11-30T08:03:00Z",
    segments: [
      {
        index: 1,
        start_sec: 0,
        end_sec: 5,
        speaker: "同学 · Bạn học",
        hanzi: "请问，你是哪国人？",
        pinyin: "qǐngwèn, nǐ shì nǎ guó rén?",
        meaning_vi: "Xin hỏi, bạn là người nước nào?",
        highlight: "哪国人",
        notes: [{ word: "哪国", pinyin: "nǎ guó", meaning_vi: "nước nào" }],
      },
      {
        index: 2,
        start_sec: 5,
        end_sec: 10,
        speaker: "李文 · Lý Văn",
        hanzi: "我是中国人，你是越南学生吗？",
        pinyin: "wǒ shì Zhōngguó rén, nǐ shì Yuènán xuésheng ma?",
        meaning_vi: "Mình là người Trung Quốc, bạn là học sinh Việt Nam phải không?",
        highlight: "中国人",
        notes: [
          { word: "中国", pinyin: "Zhōngguó", meaning_vi: "Trung Quốc" },
          { word: "学生", pinyin: "xuésheng", meaning_vi: "học sinh, sinh viên" },
        ],
      },
      {
        index: 3,
        start_sec: 10,
        end_sec: 16,
        speaker: "同学 · Bạn học",
        hanzi: "是的，她是我的汉语老师。",
        pinyin: "shì de, tā shì wǒ de Hànyǔ lǎoshī.",
        meaning_vi: "Đúng vậy, cô ấy là giáo viên tiếng Trung của mình.",
        highlight: "汉语老师",
        notes: [{ word: "汉语", pinyin: "Hànyǔ", meaning_vi: "tiếng Hán, tiếng Trung" }],
      },
    ],
  },
  {
    id: "hsk1-lesson-4",
    lesson_number: 4,
    title_vi: "Bài 4 · 我有两个孩子 (Tôi có hai con)",
    summary_vi: "Bài giảng cố định HSK 1 Bài 4: Câu chữ 有, cách dùng 两 / 二, lượng từ 个 và đại từ nghi vấn 几.",
    level: "HSK 1",
    topic: "Giáo trình HSK 1",
    category: "15 Bài cố định",
    duration_label: "Bài 4 · YouTube",
    stored_filename: null,
    youtube_url: "https://www.youtube.com/watch?v=4Llsy1mjGa4",
    created_at: "2026-11-30T08:04:00Z",
    segments: [
      {
        index: 1,
        start_sec: 0,
        end_sec: 5,
        speaker: "张老师 · Cô Trương",
        hanzi: "你家有几口人？",
        pinyin: "nǐ jiā yǒu jǐ kǒu rén?",
        meaning_vi: "Gia đình bạn có mấy người?",
        highlight: "几口人",
        notes: [{ word: "家", pinyin: "jiā", meaning_vi: "nhà, gia đình" }],
      },
      {
        index: 2,
        start_sec: 5,
        end_sec: 10,
        speaker: "王先生 · Anh Vương",
        hanzi: "我家有四口人，我有两个孩子。",
        pinyin: "wǒ jiā yǒu sì kǒu rén, wǒ yǒu liǎng ge háizi.",
        meaning_vi: "Nhà tôi có 4 người, tôi có hai đứa con.",
        highlight: "两个孩子",
        notes: [
          { word: "两", pinyin: "liǎng", meaning_vi: "hai (dùng trước lượng từ)" },
          { word: "孩子", pinyin: "háizi", meaning_vi: "con cái, đứa trẻ" },
        ],
      },
      {
        index: 3,
        start_sec: 10,
        end_sec: 16,
        speaker: "张老师 · Cô Trương",
        hanzi: "你的儿子今年几岁了？",
        pinyin: "nǐ de érzi jīnnián jǐ suì le?",
        meaning_vi: "Con trai của anh năm nay mấy tuổi rồi?",
        highlight: "几岁",
        notes: [{ word: "岁", pinyin: "suì", meaning_vi: "tuổi" }],
      },
    ],
  },
  {
    id: "hsk1-lesson-5",
    lesson_number: 5,
    title_vi: "Bài 5 · 今天我休息 (Hôm nay tôi nghỉ)",
    summary_vi: "Bài giảng cố định HSK 1 Bài 5: Diễn đạt thứ ngày tháng, từ chỉ thời gian 今天 / 明天 và động từ 会.",
    level: "HSK 1",
    topic: "Giáo trình HSK 1",
    category: "15 Bài cố định",
    duration_label: "Bài 5 · YouTube",
    stored_filename: null,
    youtube_url: "https://www.youtube.com/watch?v=JCFMSylWKx8",
    created_at: "2026-11-30T08:05:00Z",
    segments: [
      {
        index: 1,
        start_sec: 0,
        end_sec: 5,
        speaker: "朋友 · Bạn bè",
        hanzi: "今天是星期几？你工作吗？",
        pinyin: "jīntiān shì xīngqījǐ? nǐ gōngzuò ma?",
        meaning_vi: "Hôm nay là thứ mấy? Bạn có đi làm không?",
        highlight: "星期几",
        notes: [{ word: "星期", pinyin: "xīngqī", meaning_vi: "tuần, thứ" }],
      },
      {
        index: 2,
        start_sec: 5,
        end_sec: 11,
        speaker: "李文 · Lý Văn",
        hanzi: "今天是星期六，今天我休息。",
        pinyin: "jīntiān shì xīngqīliù, jīntiān wǒ xiūxi.",
        meaning_vi: "Hôm nay là thứ Bảy, hôm nay tôi nghỉ ngơi.",
        highlight: "休息",
        notes: [{ word: "休息", pinyin: "xiūxi", meaning_vi: "nghỉ ngơi" }],
      },
      {
        index: 3,
        start_sec: 11,
        end_sec: 16,
        speaker: "朋友 · Bạn bè",
        hanzi: "太好了，你会做中国菜吗？",
        pinyin: "tài hǎo le, nǐ huì zuò Zhōngguó cài ma?",
        meaning_vi: "Tuyệt quá, bạn có biết nấu món ăn Trung Quốc không?",
        highlight: "中国菜",
        notes: [{ word: "会", pinyin: "huì", meaning_vi: "biết (kỹ năng đã học)" }],
      },
    ],
  },
  {
    id: "hsk1-lesson-6",
    lesson_number: 6,
    title_vi: "Bài 6 · 你的手机号是多少？ (Số điện thoại của bạn là bao nhiêu?)",
    summary_vi: "Bài giảng cố định HSK 1 Bài 6: Cách đọc số điện thoại (1 đọc là yāo), động từ năng nguyện 想 và đại từ 怎么.",
    level: "HSK 1",
    topic: "Giáo trình HSK 1",
    category: "15 Bài cố định",
    duration_label: "Bài 6 · YouTube",
    stored_filename: null,
    youtube_url: "https://www.youtube.com/watch?v=veU5Vu96L3E",
    created_at: "2026-11-30T08:06:00Z",
    segments: [
      {
        index: 1,
        start_sec: 0,
        end_sec: 5,
        speaker: "同事 · Đồng nghiệp",
        hanzi: "我想给你打电话，你的手机号是多少？",
        pinyin: "wǒ xiǎng gěi nǐ dǎ diànhuà, nǐ de shǒujīhào shì duōshao?",
        meaning_vi: "Tôi muốn gọi điện cho bạn, số điện thoại của bạn là bao nhiêu?",
        highlight: "手机号",
        notes: [
          { word: "手机号", pinyin: "shǒujīhào", meaning_vi: "số điện thoại di động" },
          { word: "多少", pinyin: "duōshao", meaning_vi: "bao nhiêu" },
        ],
      },
      {
        index: 2,
        start_sec: 5,
        end_sec: 11,
        speaker: "李文 · Lý Văn",
        hanzi: "我的手机号是一三八五六七八。",
        pinyin: "wǒ de shǒujīhào shì yāo sān bā wǔ liù qī bā.",
        meaning_vi: "Số di động của mình là 138-5678.",
        highlight: "一三八",
        notes: [{ word: "一 (yāo)", pinyin: "yāo", meaning_vi: "số 1 khi đọc dãy số điện thoại/số phòng" }],
      },
      {
        index: 3,
        start_sec: 11,
        end_sec: 16,
        speaker: "同事 · Đồng nghiệp",
        hanzi: "这个汉字怎么读？谢谢！",
        pinyin: "zhège Hànzì zěnme dú? xièxie!",
        meaning_vi: "Chữ Hán này đọc thế nào nhỉ? Cảm ơn bạn!",
        highlight: "怎么读",
        notes: [{ word: "怎么", pinyin: "zěnme", meaning_vi: "như thế nào, làm sao" }],
      },
    ],
  },
  {
    id: "hsk1-lesson-7",
    lesson_number: 7,
    title_vi: "Bài 7 · 我晚上六点半下班 (Tôi tan làm lúc sáu rưỡi tối)",
    summary_vi: "Bài giảng cố định HSK 1 Bài 7: Cách nói giờ giấc (点, 分, 半), trạng ngữ thời gian và trợ động từ 要.",
    level: "HSK 1",
    topic: "Giáo trình HSK 1",
    category: "15 Bài cố định",
    duration_label: "Bài 7 · YouTube",
    stored_filename: null,
    youtube_url: "https://www.youtube.com/watch?v=gwyl4PC5hrQ",
    created_at: "2026-11-30T08:07:00Z",
    segments: [
      {
        index: 1,
        start_sec: 0,
        end_sec: 5,
        speaker: "朋友 · Bạn bè",
        hanzi: "现在几点了？你今天几点下班？",
        pinyin: "xiànzài jǐ diǎn le? nǐ jīntiān jǐ diǎn xiàbān?",
        meaning_vi: "Bây giờ là mấy giờ rồi? Hôm nay mấy giờ bạn tan làm?",
        highlight: "几点下班",
        notes: [
          { word: "现在", pinyin: "xiànzài", meaning_vi: "bây giờ, hiện tại" },
          { word: "下班", pinyin: "xiàbān", meaning_vi: "tan làm, hết ca" },
        ],
      },
      {
        index: 2,
        start_sec: 5,
        end_sec: 11,
        speaker: "李文 · Lý Văn",
        hanzi: "现在五点，我晚上六点半下班。",
        pinyin: "xiànzài wǔ diǎn, wǒ wǎnshang liù diǎn bàn xiàbān.",
        meaning_vi: "Bây giờ là 5 giờ, tôi tan làm lúc 6 rưỡi tối.",
        highlight: "六点半",
        notes: [{ word: "半", pinyin: "bàn", meaning_vi: "rưỡi, một nửa (30 phút)" }],
      },
      {
        index: 3,
        start_sec: 11,
        end_sec: 16,
        speaker: "朋友 · Bạn bè",
        hanzi: "我们七点一起去吃晚饭吧！",
        pinyin: "wǒmen qī diǎn yìqǐ qù chī wǎnfàn ba!",
        meaning_vi: "7 giờ chúng mình cùng đi ăn tối nhé!",
        highlight: "吃晚饭",
        notes: [{ word: "晚饭", pinyin: "wǎnfàn", meaning_vi: "bữa tối" }],
      },
    ],
  },
  {
    id: "hsk1-lesson-8",
    lesson_number: 8,
    title_vi: "Bài 8 · 我爸爸也在医院工作 (Bố tôi cũng làm việc ở bệnh viện)",
    summary_vi: "Bài giảng cố định HSK 1 Bài 8: Giới từ chỉ nơi chốn 在, phương vị từ và động từ năng nguyện 能.",
    level: "HSK 1",
    topic: "Giáo trình HSK 1",
    category: "15 Bài cố định",
    duration_label: "Bài 8 · YouTube",
    stored_filename: null,
    youtube_url: "https://www.youtube.com/watch?v=gEUBwjDXeRo",
    created_at: "2026-11-30T08:08:00Z",
    segments: [
      {
        index: 1,
        start_sec: 0,
        end_sec: 5,
        speaker: "同学 · Bạn học",
        hanzi: "你妈妈在哪儿工作？",
        pinyin: "nǐ māma zài nǎr gōngzuò?",
        meaning_vi: "Mẹ của bạn làm việc ở đâu?",
        highlight: "在哪儿",
        notes: [
          { word: "在", pinyin: "zài", meaning_vi: "ở, tại" },
          { word: "工作", pinyin: "gōngzuò", meaning_vi: "làm việc, công việc" },
        ],
      },
      {
        index: 2,
        start_sec: 5,
        end_sec: 11,
        speaker: "李文 · Lý Văn",
        hanzi: "她在医院工作，我爸爸也在医院工作。",
        pinyin: "tā zài yīyuàn gōngzuò, wǒ bàba yě zài yīyuàn gōngzuò.",
        meaning_vi: "Mẹ mình làm ở bệnh viện, bố mình cũng làm việc ở bệnh viện.",
        highlight: "医院",
        notes: [
          { word: "医院", pinyin: "yīyuàn", meaning_vi: "bệnh viện" },
          { word: "也", pinyin: "yě", meaning_vi: "cũng" },
        ],
      },
      {
        index: 3,
        start_sec: 11,
        end_sec: 16,
        speaker: "同学 · Bạn học",
        hanzi: "他们都是医生，真厉害！",
        pinyin: "tāmen dōu shì yīshēng, zhēn lìhai!",
        meaning_vi: "Họ đều là bác sĩ, giỏi thật đấy!",
        highlight: "医生",
        notes: [{ word: "医生", pinyin: "yīshēng", meaning_vi: "bác sĩ" }],
      },
    ],
  },
  {
    id: "hsk1-lesson-9",
    lesson_number: 9,
    title_vi: "Bài 9 · 我明天上午在学校学习 (Sáng mai mình học ở trường)",
    summary_vi: "Bài giảng cố định HSK 1 Bài 9: Trật tự trạng ngữ thời gian + nơi chốn + động từ, câu tồn hiện và thứ tự 第.",
    level: "HSK 1",
    topic: "Giáo trình HSK 1",
    category: "15 Bài cố định",
    duration_label: "Bài 9 · YouTube",
    stored_filename: null,
    youtube_url: "https://www.youtube.com/watch?v=npWrnshjsIY",
    created_at: "2026-11-30T08:09:00Z",
    segments: [
      {
        index: 1,
        start_sec: 0,
        end_sec: 5,
        speaker: "同学 · Bạn học",
        hanzi: "明天上午你在哪儿？",
        pinyin: "míngtiān shàngwǔ nǐ zài nǎr?",
        meaning_vi: "Sáng ngày mai bạn ở đâu?",
        highlight: "明天上午",
        notes: [{ word: "上午", pinyin: "shàngwǔ", meaning_vi: "buổi sáng" }],
      },
      {
        index: 2,
        start_sec: 5,
        end_sec: 11,
        speaker: "李文 · Lý Văn",
        hanzi: "我明天上午在学校学习汉语。",
        pinyin: "wǒ míngtiān shàngwǔ zài xuéxiào xuéxí Hànyǔ.",
        meaning_vi: "Sáng mai mình học tiếng Trung ở trường.",
        highlight: "在学校学习",
        notes: [
          { word: "学校", pinyin: "xuéxiào", meaning_vi: "trường học" },
          { word: "学习", pinyin: "xuéxí", meaning_vi: "học tập" },
        ],
      },
      {
        index: 3,
        start_sec: 11,
        end_sec: 16,
        speaker: "同学 · Bạn học",
        hanzi: "学校里有一个很大的图书馆。",
        pinyin: "xuéxiào lǐ yǒu yí ge hěn dà de túshūguǎn.",
        meaning_vi: "Trong trường có một thư viện rất lớn.",
        highlight: "学校里",
        notes: [{ word: "里", pinyin: "lǐ", meaning_vi: "bên trong" }],
      },
    ],
  },
  {
    id: "hsk1-lesson-10",
    lesson_number: 10,
    title_vi: "Bài 10 · 这儿的苹果真便宜！ (Táo ở đây rẻ thật!)",
    summary_vi: "Bài giảng cố định HSK 1 Bài 10: Cách hỏi giá tiền 多少钱, đơn vị 块/元, câu tính từ và đại từ 怎么样.",
    level: "HSK 1",
    topic: "Giáo trình HSK 1",
    category: "15 Bài cố định",
    duration_label: "Bài 10 · YouTube",
    stored_filename: null,
    youtube_url: "https://www.youtube.com/watch?v=EpSs4cdSML0",
    created_at: "2026-11-30T08:10:00Z",
    segments: [
      {
        index: 1,
        start_sec: 0,
        end_sec: 5,
        speaker: "顾客 · Khách hàng",
        hanzi: "老板，请问苹果怎么卖？多少钱一斤？",
        pinyin: "lǎobǎn, qǐngwèn píngguǒ zěnme mài? duōshao qián yì jīn?",
        meaning_vi: "Ông chủ ơi, táo bán thế nào? Bao nhiêu tiền một cân (500g)?",
        highlight: "苹果",
        notes: [
          { word: "苹果", pinyin: "píngguǒ", meaning_vi: "quả táo" },
          { word: "多少钱", pinyin: "duōshao qián", meaning_vi: "bao nhiêu tiền" },
        ],
      },
      {
        index: 2,
        start_sec: 5,
        end_sec: 10,
        speaker: "老板 · Chủ quán",
        hanzi: "五块钱一斤，很甜，你尝尝怎么样？",
        pinyin: "wǔ kuài qián yì jīn, hěn tián, nǐ chángchang zěnmeyàng?",
        meaning_vi: "5 tệ một cân, ngọt lắm, bạn nếm thử xem thế nào?",
        highlight: "五块钱",
        notes: [
          { word: "块", pinyin: "kuài", meaning_vi: "đồng, tệ (khẩu ngữ của 元)" },
          { word: "怎么样", pinyin: "zěnmeyàng", meaning_vi: "như thế nào" },
        ],
      },
      {
        index: 3,
        start_sec: 10,
        end_sec: 16,
        speaker: "顾客 · Khách hàng",
        hanzi: "这儿的苹果真便宜！我要三斤。",
        pinyin: "zhèr de píngguǒ zhēn piányi! wǒ yào sān jīn.",
        meaning_vi: "Táo ở đây rẻ thật! Cho tôi lấy 3 cân.",
        highlight: "真便宜",
        notes: [{ word: "便宜", pinyin: "piányi", meaning_vi: "rẻ" }],
      },
    ],
  },
  {
    id: "hsk1-lesson-11",
    lesson_number: 11,
    title_vi: "Bài 11 · 我读大学呢 (Em đang học đại học)",
    summary_vi: "Bài giảng cố định HSK 1 Bài 11: Phó từ đang diễn ra 在 / 正在 ... 呢, câu hỏi chính phản và động từ 要.",
    level: "HSK 1",
    topic: "Giáo trình HSK 1",
    category: "15 Bài cố định",
    duration_label: "Bài 11 · YouTube",
    stored_filename: null,
    youtube_url: "https://www.youtube.com/watch?v=EfN5_uU35vY",
    created_at: "2026-11-30T08:11:00Z",
    segments: [
      {
        index: 1,
        start_sec: 0,
        end_sec: 5,
        speaker: "阿姨 · Cô",
        hanzi: "李文，你现在工作还是读书？",
        pinyin: "Lǐ Wén, nǐ xiànzài gōngzuò háishi dúshū?",
        meaning_vi: "Lý Văn, bây giờ cháu đi làm hay đang đi học?",
        highlight: "读书",
        notes: [{ word: "读书", pinyin: "dúshū", meaning_vi: "đọc sách, đi học" }],
      },
      {
        index: 2,
        start_sec: 5,
        end_sec: 11,
        speaker: "李文 · Lý Văn",
        hanzi: "我读大学呢，正在学习人工智能。",
        pinyin: "wǒ dú dàxué ne, zhèngzài xuéxí réngōng zhìnéng.",
        meaning_vi: "Cháu đang học đại học ạ, đang học ngành trí tuệ nhân tạo.",
        highlight: "读大学呢",
        notes: [
          { word: "大学", pinyin: "dàxué", meaning_vi: "đại học" },
          { word: "正在", pinyin: "zhèngzài", meaning_vi: "đang (hành động đang diễn ra)" },
        ],
      },
      {
        index: 3,
        start_sec: 11,
        end_sec: 16,
        speaker: "阿姨 · Cô",
        hanzi: "你们学校大不大？学习忙不忙？",
        pinyin: "nǐmen xuéxiào dà bu dà? xuéxí máng bu máng?",
        meaning_vi: "Trường cháu có lớn không? Việc học có bận không?",
        highlight: "忙不忙",
        notes: [{ word: "忙", pinyin: "máng", meaning_vi: "bận rộn" }],
      },
    ],
  },
  {
    id: "hsk1-lesson-12",
    lesson_number: 12,
    title_vi: "Bài 12 · 昨天下雪了 (Hôm qua tuyết rơi rồi)",
    summary_vi: "Bài giảng cố định HSK 1 Bài 12: Miêu tả thời tiết (下雨, 下雪, 冷, 热), trợ từ ngữ khí 了 và cấu trúc 太…了!",
    level: "HSK 1",
    topic: "Giáo trình HSK 1",
    category: "15 Bài cố định",
    duration_label: "Bài 12 · YouTube",
    stored_filename: null,
    youtube_url: "https://www.youtube.com/watch?v=otjbcgctNOY",
    created_at: "2026-11-30T08:12:00Z",
    segments: [
      {
        index: 1,
        start_sec: 0,
        end_sec: 5,
        speaker: "朋友 · Bạn bè",
        hanzi: "今天北京的天气怎么样？",
        pinyin: "jīntiān Běijīng de tiānqì zěnmeyàng?",
        meaning_vi: "Thời tiết Bắc Kinh hôm nay thế nào?",
        highlight: "天气",
        notes: [{ word: "天气", pinyin: "tiānqì", meaning_vi: "thời tiết" }],
      },
      {
        index: 2,
        start_sec: 5,
        end_sec: 11,
        speaker: "李文 · Lý Văn",
        hanzi: "昨天下雪了，今天太冷了！",
        pinyin: "zuótiān xià xuě le, jīntiān tài lěng le!",
        meaning_vi: "Hôm qua tuyết rơi rồi, hôm nay lạnh quá!",
        highlight: "下雪了",
        notes: [
          { word: "下雪", pinyin: "xià xuě", meaning_vi: "tuyết rơi" },
          { word: "冷", pinyin: "lěng", meaning_vi: "lạnh" },
        ],
      },
      {
        index: 3,
        start_sec: 11,
        end_sec: 16,
        speaker: "朋友 · Bạn bè",
        hanzi: "那你多喝一点儿热水吧。",
        pinyin: "nà nǐ duō hē yìdiǎnr rè shuǐ ba.",
        meaning_vi: "Vậy bạn uống nhiều nước ấm một chút nhé.",
        highlight: "热水",
        notes: [{ word: "热水", pinyin: "rè shuǐ", meaning_vi: "nước nóng / nước ấm" }],
      },
    ],
  },
  {
    id: "hsk1-lesson-13",
    lesson_number: 13,
    title_vi: "Bài 13 · 请给我一杯茶 (Cho tôi một cốc trà)",
    summary_vi: "Bài giảng cố định HSK 1 Bài 13: Động từ năng nguyện 可以, cấu trúc Động từ + 一下 và câu hai tân ngữ với 给.",
    level: "HSK 1",
    topic: "Giáo trình HSK 1",
    category: "15 Bài cố định",
    duration_label: "Bài 13 · YouTube",
    stored_filename: null,
    youtube_url: "https://www.youtube.com/watch?v=_62kVpC2ZLA",
    created_at: "2026-11-30T08:13:00Z",
    segments: [
      {
        index: 1,
        start_sec: 0,
        end_sec: 5,
        speaker: "服务员 · Phục vụ",
        hanzi: "您好，请问您可以看一下菜单吗？",
        pinyin: "nín hǎo, qǐngwèn nín kěyǐ kàn yíxià càidān ma?",
        meaning_vi: "Xin chào, mời bạn xem qua thực đơn một chút nhé?",
        highlight: "看一下",
        notes: [
          { word: "可以", pinyin: "kěyǐ", meaning_vi: "có thể (xin phép/đề nghị)" },
          { word: "一下", pinyin: "yíxià", meaning_vi: "một chút, qua một lượt" },
        ],
      },
      {
        index: 2,
        start_sec: 5,
        end_sec: 11,
        speaker: "顾客 · Khách hàng",
        hanzi: "好的，请给我一杯热茶。",
        pinyin: "hǎo de, qǐng gěi wǒ yì bēi rè chá.",
        meaning_vi: "Được, làm ơn cho tôi một cốc trà nóng.",
        highlight: "一杯热茶",
        notes: [
          { word: "给", pinyin: "gěi", meaning_vi: "đưa cho, cho" },
          { word: "茶", pinyin: "chá", meaning_vi: "trà" },
        ],
      },
      {
        index: 3,
        start_sec: 11,
        end_sec: 16,
        speaker: "服务员 · Phục vụ",
        hanzi: "好的，请稍等，马上来！",
        pinyin: "hǎo de, qǐng shāoděng, mǎshàng lái!",
        meaning_vi: "Vâng, xin đợi một lát, có ngay đây ạ!",
        highlight: "请稍等",
      },
    ],
  },
  {
    id: "hsk1-lesson-14",
    lesson_number: 14,
    title_vi: "Bài 14 · 我看了一个电影 (Mình đã xem một bộ phim)",
    summary_vi: "Bài giảng cố định HSK 1 Bài 14: Trợ từ động thái 了 sau động từ, phó từ chỉ phạm vi 都 và phó từ mức độ 挺.",
    level: "HSK 1",
    topic: "Giáo trình HSK 1",
    category: "15 Bài cố định",
    duration_label: "Bài 14 · YouTube",
    stored_filename: null,
    youtube_url: "https://www.youtube.com/watch?v=dEwfYaCVy6M",
    created_at: "2026-11-30T08:14:00Z",
    segments: [
      {
        index: 1,
        start_sec: 0,
        end_sec: 5,
        speaker: "同学 · Bạn học",
        hanzi: "昨天晚上你做什么了？",
        pinyin: "zuótiān wǎnshang nǐ zuò shénme le?",
        meaning_vi: "Tối hôm qua bạn đã làm gì thế?",
        highlight: "做什么了",
      },
      {
        index: 2,
        start_sec: 5,
        end_sec: 11,
        speaker: "李文 · Lý Văn",
        hanzi: "我和朋友看了一个中国电影。",
        pinyin: "wǒ hé péngyou kàn le yí ge Zhōngguó diànyǐng.",
        meaning_vi: "Mình và bạn đã xem một bộ phim Trung Quốc.",
        highlight: "看了一个",
        notes: [{ word: "电影", pinyin: "diànyǐng", meaning_vi: "bộ phim, điện ảnh" }],
      },
      {
        index: 3,
        start_sec: 11,
        end_sec: 16,
        speaker: "同学 · Bạn học",
        hanzi: "那个电影怎么样？我们都挺喜欢看的。",
        pinyin: "nàge diànyǐng zěnmeyàng? wǒmen dōu tǐng xǐhuan kàn de.",
        meaning_vi: "Bộ phim đó thế nào? Bọn mình đều khá thích xem.",
        highlight: "都挺喜欢",
        notes: [
          { word: "都", pinyin: "dōu", meaning_vi: "đều, tất cả" },
          { word: "挺", pinyin: "tǐng", meaning_vi: "khá, rất (thường đi với 挺…的)" },
        ],
      },
    ],
  },
  {
    id: "hsk1-lesson-15",
    lesson_number: 15,
    title_vi: "Bài 15 · 大兴机场见！ (Hẹn gặp ở sân bay Đại Hưng!)",
    summary_vi: "Bài giảng cố định HSK 1 Bài 15: Phương tiện giao thông (坐飞机, 坐高铁, 开车) và câu ghép ……，还/也……",
    level: "HSK 1",
    topic: "Giáo trình HSK 1",
    category: "15 Bài cố định",
    duration_label: "Bài 15 · YouTube",
    stored_filename: null,
    youtube_url: "https://www.youtube.com/watch?v=P21zEODQQoU",
    created_at: "2026-11-30T08:15:00Z",
    segments: [
      {
        index: 1,
        start_sec: 0,
        end_sec: 5,
        speaker: "朋友 · Bạn bè",
        hanzi: "明天你怎么去大兴机场？",
        pinyin: "míngtiān nǐ zěnme qù Dàxīng jīchǎng?",
        meaning_vi: "Ngày mai bạn đi ra sân bay Đại Hưng bằng cách nào?",
        highlight: "大兴机场",
        notes: [{ word: "机场", pinyin: "jīchǎng", meaning_vi: "sân bay" }],
      },
      {
        index: 2,
        start_sec: 5,
        end_sec: 11,
        speaker: "李文 · Lý Văn",
        hanzi: "我坐地铁去，又快又方便。",
        pinyin: "wǒ zuò dìtiě qù, yòu kuài yòu fāngbiàn.",
        meaning_vi: "Mình đi bằng tàu điện ngầm, vừa nhanh vừa tiện.",
        highlight: "坐地铁",
        notes: [{ word: "坐", pinyin: "zuò", meaning_vi: "ngồi, đi bằng (phương tiện)" }],
      },
      {
        index: 3,
        start_sec: 11,
        end_sec: 16,
        speaker: "朋友 · Bạn bè",
        hanzi: "好，那我们明天上午十点大兴机场见！",
        pinyin: "hǎo, nà wǒmen míngtiān shàngwǔ shí diǎn Dàxīng jīchǎng jiàn!",
        meaning_vi: "Được, vậy 10 giờ sáng mai chúng ta hẹn gặp ở sân bay Đại Hưng nhé!",
        highlight: "大兴机场见",
        notes: [{ word: "见", pinyin: "jiàn", meaning_vi: "gặp, hẹn gặp" }],
      },
    ],
  },
];

type VideoOverrideMap = Record<
  string,
  {
    youtube_url?: string;
    title_vi?: string;
    summary_vi?: string;
    segments?: VideoSegment[];
    vocabulary_notes?: VocabNoteItem[];
  }
>;

export function readVideoOverrides(): VideoOverrideMap {
  try {
    const raw = window.localStorage.getItem(OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as VideoOverrideMap) : {};
  } catch {
    return {};
  }
}

export function saveVideoOverride(
  videoId: string,
  patch: Partial<{
    youtube_url: string;
    title_vi: string;
    summary_vi: string;
    segments: VideoSegment[];
    vocabulary_notes: VocabNoteItem[];
  }>
) {
  try {
    const current = readVideoOverrides();
    current[videoId] = {
      ...(current[videoId] || {}),
      ...patch,
    };
    window.localStorage.setItem(OVERRIDES_KEY, JSON.stringify(current));
  } catch {
    // ignore storage errors
  }
}

export function readCustomYouTubeVideos(): VideoLesson[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_YT_VIDEOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VideoLesson[]) : [];
  } catch {
    return [];
  }
}

export function addCustomYouTubeVideo(newVideo: VideoLesson) {
  try {
    const current = readCustomYouTubeVideos().filter((v) => v.id !== newVideo.id);
    window.localStorage.setItem(CUSTOM_YT_VIDEOS_KEY, JSON.stringify([newVideo, ...current]));
  } catch {
    // ignore storage errors
  }
}

export function readDeletedVideoIds(): string[] {
  try {
    const raw = window.localStorage.getItem(DELETED_VIDEOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}

export function deleteVideoLessonLocal(videoId: string) {
  try {
    // Remove if it was a custom YouTube video
    const custom = readCustomYouTubeVideos().filter((v) => v.id !== videoId);
    window.localStorage.setItem(CUSTOM_YT_VIDEOS_KEY, JSON.stringify(custom));

    // Also record in deleted IDs list so built-in/API items stay deleted
    const deleted = new Set(readDeletedVideoIds());
    deleted.add(videoId);
    window.localStorage.setItem(DELETED_VIDEOS_KEY, JSON.stringify(Array.from(deleted)));
  } catch {
    // ignore storage errors
  }
}

export function restoreDeletedDefaultVideos() {
  try {
    window.localStorage.removeItem(DELETED_VIDEOS_KEY);
  } catch {
    // ignore storage errors
  }
}

export function mergeWithFixedHsk1Videos(apiVideos: VideoLesson[]): VideoLesson[] {
  const overrides = readVideoOverrides();
  const customYt = readCustomYouTubeVideos();
  const deletedSet = new Set(readDeletedVideoIds());
  const byId = new Map<string, VideoLesson>();

  // 1. Add all 15 fixed HSK 1 lessons first in order Bài 1 -> Bài 15
  for (const fixed of FIXED_HSK1_YOUTUBE_VIDEOS) {
    if (deletedSet.has(fixed.id)) continue;
    const ov = overrides[fixed.id];
    byId.set(fixed.id, {
      ...fixed,
      ...(ov || {}),
    });
  }

  // 2. Merge API videos (updating existing IDs or appending situational/uploaded videos)
  for (const apiItem of apiVideos) {
    if (deletedSet.has(apiItem.id)) continue;
    const existing = byId.get(apiItem.id);
    const ov = overrides[apiItem.id];
    if (existing) {
      byId.set(apiItem.id, {
        ...existing,
        ...apiItem,
        youtube_url: ov?.youtube_url ?? apiItem.youtube_url ?? existing.youtube_url,
        segments: ov?.segments ?? (apiItem.segments?.length ? apiItem.segments : existing.segments),
        vocabulary_notes:
          ov?.vocabulary_notes ??
          (apiItem.vocabulary_notes?.length ? apiItem.vocabulary_notes : existing.vocabulary_notes),
      });
    } else {
      byId.set(apiItem.id, {
        ...apiItem,
        ...(ov || {}),
      });
    }
  }

  // 3. Merge any custom YouTube videos added on frontend
  for (const item of customYt) {
    if (deletedSet.has(item.id)) continue;
    if (!byId.has(item.id)) {
      const ov = overrides[item.id];
      byId.set(item.id, {
        ...item,
        ...(ov || {}),
      });
    }
  }

  return Array.from(byId.values());
}

export function getHsk1VideoByLessonNumber(lessonNumber: number): VideoLesson | null {
  const all = mergeWithFixedHsk1Videos([]);
  return (
    all.find((v) => v.lesson_number === lessonNumber || v.id === `hsk1-lesson-${lessonNumber}`) ??
    null
  );
}
