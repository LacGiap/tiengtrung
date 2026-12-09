import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { shuffle } from "./gameDeck";
import KenneyCustomer3D, { type KenneySkinName } from "../components/KenneyCustomer3D";
import GameVolumeControl, { getEffectiveGameVolume } from "../components/GameVolumeControl";
import { rewardUserActivity } from "../utils/koalaSkins";
import { speakChineseAudio, stopChineseAudio } from "../utils/chineseTts";
import "./MilkTeaShopArena.css";

type CustomerAvatarId = KenneySkinName;
type CustomerMood = "neutral" | "happy" | "angry";
type DrinkKind = "milktea" | "coffee" | "greentea" | "water";

type DialogueOption = {
  hanzi: string;
  pinyin: string;
  meaning_vi: string;
  isCorrect: boolean;
  feedback_vi: string;
};

type ShopOrderScenario = {
  id: string;
  customerName: string;
  avatar: CustomerAvatarId;
  drink: DrinkKind;
  priceYuan: number;
  customerHanzi: string;
  customerPinyin: string;
  customerMeaningVi: string;
  hskTag: string;
  options: DialogueOption[];
};

/**
 * 12 tình huống giao tiếp xoay quanh 100% từ vựng HSK 1 của hệ thống:
 * 你好, 请问, 我要, 一杯, 奶茶, 咖啡, 茶, 水, 喝, 多少钱, 块, 大, 小, 热, 冷,
 * 谢谢, 不客气, 没关系, 对不起, 请稍等/等一下, 好的, 再见, 喜欢, 朋友, 今天...
 */
const HSK1_SHOP_SCENARIOS: ShopOrderScenario[] = [
  {
    id: "order_milktea_basic",
    customerName: "Tiểu Mỹ (小美)",
    avatar: "skaterFemaleA",
    drink: "milktea",
    priceYuan: 15,
    customerHanzi: "你好！我要一杯奶茶。",
    customerPinyin: "Nǐ hǎo! Wǒ yào yī bēi nǎichá.",
    customerMeaningVi: "Xin chào! Tôi muốn một ly trà sữa.",
    hskTag: "HSK 1 · Gọi món (要 / 一杯)",
    options: [
      {
        hanzi: "好的，请等一下！",
        pinyin: "Hǎo de, qǐng děng yīxià!",
        meaning_vi: "Vâng ạ, xin đợi một chút!",
        isCorrect: true,
        feedback_vi: "Chính xác! Đáp lại lịch sự khi nhận đơn của khách.",
      },
      {
        hanzi: "再见，明天见！",
        pinyin: "Zàijiàn, míngtiān jiàn!",
        meaning_vi: "Tạm biệt, hẹn gặp ngày mai!",
        isCorrect: false,
        feedback_vi: "Khách vừa mới gọi món, chưa thể nói tạm biệt!",
      },
      {
        hanzi: "我不认识你。",
        pinyin: "Wǒ bù rènshi nǐ.",
        meaning_vi: "Tôi không quen bạn.",
        isCorrect: false,
        feedback_vi: "Câu này không lịch sự với khách hàng.",
      },
      {
        hanzi: "今天天气很好。",
        pinyin: "Jīntiān tiānqì hěn hǎo.",
        meaning_vi: "Hôm nay thời tiết rất đẹp.",
        isCorrect: false,
        feedback_vi: "Lạc đề rồi! Khách đang gọi 1 ly trà sữa.",
      },
    ],
  },
  {
    id: "ask_price_milktea",
    customerName: "Anh Minh (小明)",
    avatar: "skaterMaleA",
    drink: "milktea",
    priceYuan: 15,
    customerHanzi: "请问，一杯奶茶多少钱？",
    customerPinyin: "Qǐngwèn, yī bēi nǎichá duōshao qián?",
    customerMeaningVi: "Xin hỏi, một ly trà sữa bao nhiêu tiền?",
    hskTag: "HSK 1 · Hỏi giá (多少钱 / 块)",
    options: [
      {
        hanzi: "一杯奶茶十五块钱。",
        pinyin: "Yī bēi nǎichá shíwǔ kuài qián.",
        meaning_vi: "Một ly trà sữa 15 tệ ạ.",
        isCorrect: true,
        feedback_vi: "Chuẩn xác! Nhìn bảng thực đơn: 奶茶 ¥15 (十五块).",
      },
      {
        hanzi: "一杯咖啡十二块钱。",
        pinyin: "Yī bēi kāfēi shí'èr kuài qián.",
        meaning_vi: "Một ly cà phê 12 tệ ạ.",
        isCorrect: false,
        feedback_vi: "Khách hỏi giá Trà sữa (奶茶 ¥15), không phải Cà phê (咖啡).",
      },
      {
        hanzi: "我今年二十岁。",
        pinyin: "Wǒ jīnnián èrshí suì.",
        meaning_vi: "Năm nay tôi 20 tuổi.",
        isCorrect: false,
        feedback_vi: "Khách đang hỏi giá tiền (多少钱), không hỏi tuổi!",
      },
      {
        hanzi: "现在是下午三点。",
        pinyin: "Xiànzài shì xiàwǔ sān diǎn.",
        meaning_vi: "Bây giờ là 3 giờ chiều.",
        isCorrect: false,
        feedback_vi: "Sai chủ đề rồi, khách đang hỏi giá tiền.",
      },
    ],
  },
  {
    id: "order_coffee_hot",
    customerName: "Cô Lan (兰阿姨)",
    avatar: "cyborgFemaleA",
    drink: "coffee",
    priceYuan: 12,
    customerHanzi: "我要一杯热咖啡，不要冷的。",
    customerPinyin: "Wǒ yào yī bēi rè kāfēi, bùyào lěng de.",
    customerMeaningVi: "Tôi muốn một ly cà phê nóng, không lấy lạnh.",
    hskTag: "HSK 1 · Nóng / Lạnh (热 / 冷)",
    options: [
      {
        hanzi: "好的，给您一杯热咖啡。",
        pinyin: "Hǎo de, gěi nín yī bēi rè kāfēi.",
        meaning_vi: "Vâng ạ, gửi cô một ly cà phê nóng.",
        isCorrect: true,
        feedback_vi: "Tuyệt vời! Dùng 您 (nín) và làm đúng 热咖啡 (cà phê nóng).",
      },
      {
        hanzi: "好的，给您一杯冷咖啡。",
        pinyin: "Hǎo de, gěi nín yī bēi lěng kāfēi.",
        meaning_vi: "Vâng, gửi cô một ly cà phê lạnh.",
        isCorrect: false,
        feedback_vi: "Khách dặn 不要冷的 (không lấy lạnh) mà!",
      },
      {
        hanzi: "好的，给您一杯绿茶。",
        pinyin: "Hǎo de, gěi nín yī bēi lǜchá.",
        meaning_vi: "Vâng, gửi cô một ly trà xanh.",
        isCorrect: false,
        feedback_vi: "Nhầm món rồi! Khách gọi 咖啡 (cà phê), không phải 绿茶.",
      },
      {
        hanzi: "对不起，我不会说汉语。",
        pinyin: "Duìbuqǐ, wǒ bù huì shuō Hànyǔ.",
        meaning_vi: "Xin lỗi, tôi không biết nói tiếng Trung.",
        isCorrect: false,
        feedback_vi: "Chủ tiệm phải phục vụ khách bằng tiếng Trung chứ!",
      },
    ],
  },
  {
    id: "ask_price_coffee",
    customerName: "Bạn Hạo (大伟)",
    avatar: "criminalMaleA",
    drink: "coffee",
    priceYuan: 12,
    customerHanzi: "咖啡多少钱一杯？",
    customerPinyin: "Kāfēi duōshao qián yī bēi?",
    customerMeaningVi: "Cà phê bao nhiêu tiền một ly?",
    hskTag: "HSK 1 · Số đếm & Giá (十二块)",
    options: [
      {
        hanzi: "咖啡十二块钱一杯。",
        pinyin: "Kāfēi shí'èr kuài qián yī bēi.",
        meaning_vi: "Cà phê 12 tệ một ly ạ.",
        isCorrect: true,
        feedback_vi: "Chính xác! Trên bảng thực đơn: 咖啡 ¥12 (十二块).",
      },
      {
        hanzi: "咖啡十块钱一杯。",
        pinyin: "Kāfēi shí kuài qián yī bēi.",
        meaning_vi: "Cà phê 10 tệ một ly.",
        isCorrect: false,
        feedback_vi: "Nhìn bảng giá trên tường kìa: 咖啡 là ¥12, 绿茶 mới là ¥10!",
      },
      {
        hanzi: "我喜欢喝咖啡。",
        pinyin: "Wǒ xǐhuan hē kāfēi.",
        meaning_vi: "Tôi thích uống cà phê.",
        isCorrect: false,
        feedback_vi: "Khách đang hỏi giá tiền, chưa hỏi sở thích của bạn.",
      },
      {
        hanzi: "不客气！",
        pinyin: "Bù kèqi!",
        meaning_vi: "Không có gì!",
        isCorrect: false,
        feedback_vi: "Khách chưa cảm ơn, khách đang hỏi giá.",
      },
    ],
  },
  {
    id: "order_greentea_two",
    customerName: "Tiểu Mỹ (小美)",
    avatar: "skaterFemaleA",
    drink: "greentea",
    priceYuan: 20,
    customerHanzi: "我和朋友要两杯绿茶，一共多少钱？",
    customerPinyin: "Wǒ hé péngyou yào liǎng bēi lǜchá, yīgòng duōshao qián?",
    customerMeaningVi: "Tôi và bạn muốn 2 ly trà xanh, tổng cộng bao nhiêu tiền?",
    hskTag: "HSK 1 · Tính tiền (两杯 / 二十块)",
    options: [
      {
        hanzi: "两杯绿茶一共二十块钱。",
        pinyin: "Liǎng bēi lǜchá yīgòng èrshí kuài qián.",
        meaning_vi: "Hai ly trà xanh tổng cộng 20 tệ ạ.",
        isCorrect: true,
        feedback_vi: "Tính tiền chuẩn quá! 1 ly 绿茶 ¥10 × 2 = ¥20 (二十块).",
      },
      {
        hanzi: "两杯绿茶一共十块钱。",
        pinyin: "Liǎng bēi lǜchá yīgòng shí kuài qián.",
        meaning_vi: "Hai ly trà xanh tổng cộng 10 tệ.",
        isCorrect: false,
        feedback_vi: "Lỗ vốn rồi chủ tiệm ơi! 1 ly đã 10 tệ, 2 ly phải là 20 tệ (二十块).",
      },
      {
        hanzi: "我没有朋友。",
        pinyin: "Wǒ méiyǒu péngyou.",
        meaning_vi: "Tôi không có bạn bè.",
        isCorrect: false,
        feedback_vi: "Lạc đề hoàn toàn rồi!",
      },
      {
        hanzi: "这是我的书。",
        pinyin: "Zhè shì wǒ de shū.",
        meaning_vi: "Đây là sách của tôi.",
        isCorrect: false,
        feedback_vi: "Không liên quan tới việc tính tiền trà xanh.",
      },
    ],
  },
  {
    id: "customer_thanks",
    customerName: "Khách VIP (小语)",
    avatar: "cyborgFemaleA",
    drink: "milktea",
    priceYuan: 15,
    customerHanzi: "奶茶很好喝！谢谢你！",
    customerPinyin: "Nǎichá hěn hǎohē! Xièxie nǐ!",
    customerMeaningVi: "Trà sữa rất ngon! Cảm ơn bạn!",
    hskTag: "HSK 1 · Cảm ơn (谢谢 / 不客气)",
    options: [
      {
        hanzi: "不客气！欢迎下次再来！",
        pinyin: "Bù kèqi! Huānyíng xià cì zài lái!",
        meaning_vi: "Không có gì ạ! Chào mừng lần sau lại ghé!",
        isCorrect: true,
        feedback_vi: "Quá chuẩn! Đáp lại 谢谢 bằng 不客气 thật duyên dáng.",
      },
      {
        hanzi: "对不起！",
        pinyin: "Duìbuqǐ!",
        meaning_vi: "Xin lỗi!",
        isCorrect: false,
        feedback_vi: "Khách đang khen ngon và cảm ơn, không cần xin lỗi đâu.",
      },
      {
        hanzi: "你是哪国人？",
        pinyin: "Nǐ shì nǎ guó rén?",
        meaning_vi: "Bạn là người nước nào?",
        isCorrect: false,
        feedback_vi: "Không phù hợp để đáp lại lời cảm ơn.",
      },
      {
        hanzi: "我不想喝茶。",
        pinyin: "Wǒ bù xiǎng hē chá.",
        meaning_vi: "Tôi không muốn uống trà.",
        isCorrect: false,
        feedback_vi: "Sai ngữ cảnh giao tiếp.",
      },
    ],
  },
  {
    id: "ask_water",
    customerName: "Cô Lan (兰阿姨)",
    avatar: "skaterFemaleA",
    drink: "water",
    priceYuan: 5,
    customerHanzi: "请问，这里有热的水吗？",
    customerPinyin: "Qǐngwèn, zhèlǐ yǒu rè de shuǐ ma?",
    customerMeaningVi: "Xin hỏi, ở đây có nước nóng không?",
    hskTag: "HSK 1 · Câu hỏi 有...吗 (水 / 热)",
    options: [
      {
        hanzi: "有，请稍等，我给您倒一杯热水。",
        pinyin: "Yǒu, qǐng shāoděng, wǒ gěi nín dào yī bēi rè shuǐ.",
        meaning_vi: "Có ạ, xin đợi chút, tôi rót cho cô một ly nước nóng.",
        isCorrect: true,
        feedback_vi: "Rất chu đáo! Trả lời đúng câu hỏi 有...吗 bằng 有.",
      },
      {
        hanzi: "我明天去北京。",
        pinyin: "Wǒ míngtiān qù Běijīng.",
        meaning_vi: "Ngày mai tôi đi Bắc Kinh.",
        isCorrect: false,
        feedback_vi: "Trả lời không liên quan đến nước nóng!",
      },
      {
        hanzi: "这是我的猫。",
        pinyin: "Zhè shì wǒ de māo.",
        meaning_vi: "Đây là con mèo của tôi.",
        isCorrect: false,
        feedback_vi: "Khách đang hỏi có nước nóng không mà!",
      },
      {
        hanzi: "他是我爸爸。",
        pinyin: "Tā shì wǒ bàba.",
        meaning_vi: "Ông ấy là bố tôi.",
        isCorrect: false,
        feedback_vi: "Sai hoàn toàn ngữ cảnh.",
      },
    ],
  },
  {
    id: "size_big_small",
    customerName: "Anh Minh (小明)",
    avatar: "skaterMaleA",
    drink: "milktea",
    priceYuan: 15,
    customerHanzi: "我要一杯大杯奶茶，不要小的。",
    customerPinyin: "Wǒ yào yī bēi dà bēi nǎichá, bùyào xiǎo de.",
    customerMeaningVi: "Tôi muốn một ly trà sữa cỡ lớn, không lấy cỡ nhỏ.",
    hskTag: "HSK 1 · Tính từ đối lập (大 / 小)",
    options: [
      {
        hanzi: "好的，一杯大杯奶茶，马上就好！",
        pinyin: "Hǎo de, yī bēi dà bēi nǎichá, mǎshàng jiù hǎo!",
        meaning_vi: "Vâng, một ly trà sữa cỡ lớn, có ngay ạ!",
        isCorrect: true,
        feedback_vi: "Chính xác! Khách chọn 大杯 (ly lớn), trả lời rất chuyên nghiệp.",
      },
      {
        hanzi: "好的，一杯小杯奶茶。",
        pinyin: "Hǎo de, yī bēi xiǎo bēi nǎichá.",
        meaning_vi: "Vâng, một ly trà sữa cỡ nhỏ.",
        isCorrect: false,
        feedback_vi: "Khách dặn 不要小的 (không lấy cỡ nhỏ) rồi mà!",
      },
      {
        hanzi: "我不吃米饭。",
        pinyin: "Wǒ bù chī mǐfàn.",
        meaning_vi: "Tôi không ăn cơm.",
        isCorrect: false,
        feedback_vi: "Không liên quan tới cỡ ly trà sữa.",
      },
      {
        hanzi: "你叫什么名字？",
        pinyin: "Nǐ jiào shénme míngzi?",
        meaning_vi: "Bạn tên là gì?",
        isCorrect: false,
        feedback_vi: "Hãy xác nhận đơn ly lớn cho khách trước nhé!",
      },
    ],
  },
  {
    id: "recommend_drink",
    customerName: "Bạn Hạo (大伟)",
    avatar: "criminalMaleA",
    drink: "greentea",
    priceYuan: 10,
    customerHanzi: "今天很热，喝什么好呢？",
    customerPinyin: "Jīntiān hěn rè, hē shénme hǎo ne?",
    customerMeaningVi: "Hôm nay trời rất nóng, uống gì thì ngon nhỉ?",
    hskTag: "HSK 1 · Tư vấn đồ uống (今天 / 热 / 喝什么)",
    options: [
      {
        hanzi: "喝一杯冷绿茶吧，很好喝！",
        pinyin: "Hē yī bēi lěng lǜchá ba, hěn hǎohē!",
        meaning_vi: "Uống một ly trà xanh lạnh đi, rất ngon đấy!",
        isCorrect: true,
        feedback_vi: "Gợi ý tuyệt vời! Trời nóng (很热) uống trà xanh lạnh rất hợp.",
      },
      {
        hanzi: "今天很冷，多穿衣服。",
        pinyin: "Jīntiān hěn lěng, duō chuān yīfu.",
        meaning_vi: "Hôm nay rất lạnh, mặc thêm áo vào.",
        isCorrect: false,
        feedback_vi: "Khách vừa bảo 今天很热 (Hôm nay rất nóng) cơ mà!",
      },
      {
        hanzi: "我在学校学习汉语。",
        pinyin: "Wǒ zài xuéxiào xuéxí Hànyǔ.",
        meaning_vi: "Tôi học tiếng Trung ở trường.",
        isCorrect: false,
        feedback_vi: "Lạc đề rồi! Khách đang nhờ gợi ý đồ uống.",
      },
      {
        hanzi: "星期天我不工作。",
        pinyin: "Xīngqītiān wǒ bù gōngzuò.",
        meaning_vi: "Chủ nhật tôi không làm việc.",
        isCorrect: false,
        feedback_vi: "Chưa trả lời câu hỏi 喝什么好呢 của khách.",
      },
    ],
  },
  {
    id: "sorry_wait",
    customerName: "Khách VIP (小语)",
    avatar: "skaterMaleA",
    drink: "coffee",
    priceYuan: 12,
    customerHanzi: "对不起，我忘了带钱，明天给你，行吗？",
    customerPinyin: "Duìbuqǐ, wǒ wàng le dài qián, míngtiān gěi nǐ, xíng ma?",
    customerMeaningVi: "Xin lỗi, tôi quên mang tiền, ngày mai trả bạn được không?",
    hskTag: "HSK 1 · Đáp lời xin lỗi (对不起 / 没关系)",
    options: [
      {
        hanzi: "没关系，我们是好朋友，明天给吧！",
        pinyin: "Méi guānxi, wǒmen shì hǎo péngyou, míngtiān gěi ba!",
        meaning_vi: "Không sao đâu, chúng ta là bạn tốt, mai trả cũng được!",
        isCorrect: true,
        feedback_vi: "Quá ấm áp! Đáp lại 对不起 chuẩn HSK 1 bằng 没关系.",
      },
      {
        hanzi: "不客气！",
        pinyin: "Bù kèqi!",
        meaning_vi: "Không có gì!",
        isCorrect: false,
        feedback_vi: "不客气 dùng để đáp lại 谢谢, còn đáp lại 对不起 phải dùng 没关系!",
      },
      {
        hanzi: "我吃苹果。",
        pinyin: "Wǒ chī píngguǒ.",
        meaning_vi: "Tôi ăn táo.",
        isCorrect: false,
        feedback_vi: "Trả lời lạc đề rồi!",
      },
      {
        hanzi: "你家有几口人？",
        pinyin: "Nǐ jiā yǒu jǐ kǒu rén?",
        meaning_vi: "Nhà bạn có mấy người?",
        isCorrect: false,
        feedback_vi: "Không liên quan tới tình huống khách xin lỗi.",
      },
    ],
  },
];

/**
 * Web Audio SFX for Milk Tea Shop:
 * - "bell": Welcome shop door chime
 * - "coin": Cheerful "Ka-ching!" cash register & tip sound
 * - "fail": Disappointed buzzer when wrong or timeout
 */
function useShopSound() {
  const ctxRef = useRef<AudioContext | null>(null);
  const [enabled, setEnabled] = useState(true);

  const play = useCallback(
    (type: "bell" | "coin" | "fail") => {
      const vol = getEffectiveGameVolume();
      if (!enabled || vol <= 0) return;
      try {
        const ctx = ctxRef.current ?? new AudioContext();
        ctxRef.current = ctx;
        if (ctx.state === "suspended") void ctx.resume().catch(() => {});
        const now = ctx.currentTime;

        if (type === "bell") {
          [1046.5, 1318.5].forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = "sine";
            const t = now + idx * 0.09;
            osc.frequency.setValueAtTime(freq, t);
            g.gain.setValueAtTime(0.14, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
            osc.connect(g).connect(ctx.destination);
            osc.start(t);
            osc.stop(t + 0.35);
          });
          return;
        }

        if (type === "coin") {
          [987.77, 1318.51, 1567.98].forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = "triangle";
            const t = now + idx * 0.065;
            osc.frequency.setValueAtTime(freq, t);
            g.gain.setValueAtTime(0.16, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
            osc.connect(g).connect(ctx.destination);
            osc.start(t);
            osc.stop(t + 0.28);
          });
          return;
        }

        if (type === "fail") {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(210, now);
          osc.frequency.exponentialRampToValueAtTime(95, now + 0.38);
          g.gain.setValueAtTime(0.15, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
          osc.connect(g).connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.38);
        }
      } catch {
        /* ignore */
      }
    },
    [enabled]
  );

  return { enabled, toggle: () => setEnabled((v) => !v), play };
}

function ServedDrinkCup({ drink }: { drink: DrinkKind }) {
  const meta: Record<DrinkKind, { label: string; emoji: string; color: string }> = {
    milktea: { label: "奶茶", emoji: "🧋", color: "#d97706" },
    coffee: { label: "咖啡", emoji: "☕", color: "#78350f" },
    greentea: { label: "绿茶", emoji: "🍵", color: "#15803d" },
    water: { label: "热水", emoji: "🥛", color: "#0284c7" },
  };
  const info = meta[drink];
  return (
    <div className="mts-served-cup" style={{ borderColor: info.color }}>
      <span className="cup-emoji">{info.emoji}</span>
      <strong lang="zh">{info.label}</strong>
    </div>
  );
}

const PATIENCE_SECONDS = 18;

export default function MilkTeaShopArena({ exit }: { exit: () => void }) {
  const [scenarios, setScenarios] = useState<ShopOrderScenario[]>(() => shuffle(HSK1_SHOP_SCENARIOS).slice(0, 8));
  const [index, setIndex] = useState(0);
  const [reputation, setReputation] = useState(3); // 3 hearts
  const [revenue, setRevenue] = useState(0);
  const [tips, setTips] = useState(0);
  const [servedCount, setServedCount] = useState(0);
  const [patience, setPatience] = useState(PATIENCE_SECONDS);
  const [showPinyin, setShowPinyin] = useState(true);
  const [showMeaning, setShowMeaning] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const [selectedOptIdx, setSelectedOptIdx] = useState<number | null>(null);
  const [mood, setMood] = useState<CustomerMood>("neutral");
  const [feedback, setFeedback] = useState("");
  const [floatingCoin, setFloatingCoin] = useState("");
  const [bellRinging, setBellRinging] = useState(false);

  const { play: playShopSound } = useShopSound();
  const current = scenarios[index];
  const isFinished = reputation <= 0 || index >= scenarios.length;

  const speakLine = useCallback((text: string, slow = false) => {
    const vol = getEffectiveGameVolume();
    if (vol <= 0 || !text) return;
    setIsSpeaking(true);
    speakChineseAudio(text, {
      rate: slow ? 0.72 : 0.9,
      volume: vol,
      onEnd: () => setIsSpeaking(false),
    });
  }, []);

  useEffect(() => {
    return () => {
      stopChineseAudio();
    };
  }, []);

  // Shuffle 4 options per scenario deterministically per round
  const shuffledOptions = useMemo(() => {
    if (!current) return [];
    return shuffle(current.options);
  }, [current]);

  // Speak customer line & ring shop bell ONLY when a new customer (index) steps up
  useEffect(() => {
    if (!current || isFinished) return;
    setSelectedOptIdx(null);
    setMood("neutral");
    setFeedback("");
    setFloatingCoin("");
    setPatience(PATIENCE_SECONDS);
    setBellRinging(true);
    playShopSound("bell");
    const tBell = window.setTimeout(() => setBellRinging(false), 500);
    const tSpeak = window.setTimeout(() => {
      speakLine(current.customerHanzi, false);
    }, 360);
    return () => {
      window.clearTimeout(tBell);
      window.clearTimeout(tSpeak);
    };
  }, [index, current, isFinished, playShopSound, speakLine]);

  // Customer patience countdown
  useEffect(() => {
    if (!current || isFinished || selectedOptIdx !== null) return;
    const timer = window.setInterval(() => {
      setPatience((prev) => {
        if (prev > 1) return prev - 1;
        // Timed out -> customer angry, lose 1 reputation heart
        playShopSound("fail");
        setMood("angry");
        setSelectedOptIdx(-1);
        setReputation((r) => Math.max(0, r - 1));
        setFeedback("⏰ Khách đợi lâu quá nên bỏ đi mất rồi! (-1 ♥ uy tín)");
        return 0;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [current, isFinished, selectedOptIdx, playShopSound]);

  const handleSelectOption = (opt: DialogueOption, optIdx: number) => {
    if (selectedOptIdx !== null || !current) return;
    setSelectedOptIdx(optIdx);

    if (opt.isCorrect) {
      playShopSound("coin");
      setMood("happy");
      const bonusTip = patience >= 10 ? 5 : patience >= 5 ? 2 : 0;
      setRevenue((rev) => rev + current.priceYuan);
      setTips((tp) => tp + bonusTip);
      setServedCount((c) => c + 1);
      setFloatingCoin(
        bonusTip > 0 ? `+¥${current.priceYuan} · +¥${bonusTip} tiền boa!` : `+¥${current.priceYuan}`
      );
      setFeedback(`✓ ${opt.feedback_vi}`);
      void rewardUserActivity("game", 10, "Phục vụ khách tiệm trà sữa");
      // Speak the player's correct Chinese reply so they hear both sides of the dialogue!
      window.setTimeout(() => speakLine(opt.hanzi, false), 220);
    } else {
      playShopSound("fail");
      setMood("angry");
      setReputation((r) => Math.max(0, r - 1));
      setFeedback(`✗ ${opt.feedback_vi} (-1 ♥ uy tín)`);
    }
  };

  const nextCustomer = () => {
    setIndex((i) => i + 1);
  };

  const restartDay = () => {
    setScenarios(shuffle(HSK1_SHOP_SCENARIOS).slice(0, 8));
    setIndex(0);
    setReputation(3);
    setRevenue(0);
    setTips(0);
    setServedCount(0);
    setSelectedOptIdx(null);
    setMood("neutral");
    setFeedback("");
  };

  const patiencePct = Math.max(0, Math.min(100, (patience / PATIENCE_SECONDS) * 100));

  return (
    <section className="mts-arena">
      {/* Top Shop HUD */}
      <header className="mts-hud">
        <div className="mts-hud-left">
          <button type="button" className="mts-back-btn" onClick={exit}>
            ← Phòng trò chơi
          </button>
          <div className="mts-shop-badge">
            <strong>🧋 CHỦ TIỆM TRÀ SỮA</strong>
            <span>HSK 1 · Giao tiếp sau quầy</span>
          </div>
        </div>

        <div className="mts-hud-stats">
          <div className="mts-stat-pill is-money">
            <span>Doanh thu</span>
            <strong>¥{revenue + tips}</strong>
            {tips > 0 && <small>(Boa +¥{tips})</small>}
          </div>
          <div className="mts-stat-pill">
            <span>Khách</span>
            <strong>{Math.min(index + 1, scenarios.length)} / {scenarios.length}</strong>
          </div>
          <div className="mts-stat-pill is-hearts" aria-label={`Uy tín ${reputation}/3 tim`}>
            {[0, 1, 2].map((i) => (
              <span key={i} className={i < reputation ? "heart-on" : "heart-off"}>
                ♥
              </span>
            ))}
          </div>
          <button
            type="button"
            className={`mts-toggle-btn ${!showPinyin ? "is-off" : ""}`}
            onClick={() => setShowPinyin((v) => !v)}
          >
            {showPinyin ? "👁 Ẩn Pinyin" : "👁 Hiện Pinyin"}
          </button>
          <button
            type="button"
            className={`mts-toggle-btn ${!showMeaning ? "is-off" : ""}`}
            onClick={() => setShowMeaning((v) => !v)}
          >
            {showMeaning ? "👁 Ẩn nghĩa Việt" : "👁 Hiện nghĩa Việt"}
          </button>
          <GameVolumeControl />
        </div>
      </header>

      {/* Main First-Person Milk Tea Shop Counter Scene (matching user's mockup!) */}
      <div className={`mts-shop-scene ${mood === "angry" ? "is-angry-shake" : ""}`}>
        {/* Wall: Window on Left, Lantern + Patience Bar in Center, Menu Chalkboard on Right */}
        <div className="mts-wall">
          {/* Sky Window */}
          <div className="mts-window" aria-hidden="true">
            <div className="mts-window-cloud c1" />
            <div className="mts-window-cloud c2" />
          </div>

          {/* Lantern & Customer Patience Bar */}
          <div className="mts-lantern-bar">
            <span className="mts-lantern" aria-hidden="true">🏮</span>
            <div className="mts-patience-wrap">
              <div className="mts-patience-track">
                <span
                  className={patiencePct < 35 ? "is-low" : ""}
                  style={{ width: `${patiencePct}%` }}
                />
              </div>
              <small>Kiên nhẫn của khách: {patience}s</small>
            </div>
          </div>

          {/* Green Chalkboard Menu matching mockup: 菜单 奶茶 ¥15 / 咖啡 ¥12 / 绿茶 ¥10 */}
          <aside className="mts-menu-board" aria-label="Thực đơn tiệm trà sữa">
            <strong lang="zh">菜单</strong>
            <div><span lang="zh">奶茶</span><b>¥15</b></div>
            <div><span lang="zh">咖啡</span><b>¥12</b></div>
            <div><span lang="zh">绿茶</span><b>¥10</b></div>
          </aside>
        </div>

        {/* Customer & Speech Bubble Area */}
        {!isFinished && current && (
          <div className="mts-customer-stage">
            {/* Customer Speech Bubble */}
            <div className="mts-speech-bubble">
              <div className="mts-speech-top">
                <span className="mts-customer-name">{current.customerName}</span>
                <span className="mts-hsk-chip">{current.hskTag}</span>
                <button
                  type="button"
                  className="mts-replay-voice"
                  onClick={() => speakLine(current.customerHanzi, false)}
                  title="Nghe lại giọng khách"
                >
                  {isSpeaking ? "🔊 Đang đọc..." : "🔊 Nghe lại"}
                </button>
                <button
                  type="button"
                  className="mts-replay-voice"
                  onClick={() => speakLine(current.customerHanzi, true)}
                  title="Nghe chậm"
                >
                  🐢 Chậm
                </button>
              </div>
              <p className="mts-speech-hanzi" lang="zh">{current.customerHanzi}</p>
              {showPinyin && <p className="mts-speech-pinyin">{current.customerPinyin}</p>}
              {showMeaning && <p className="mts-speech-vi">{current.customerMeaningVi}</p>}
            </div>

            {/* 3D Kenney Animated Customer standing right behind the counter */}
            <KenneyCustomer3D skin={current.avatar} mood={mood} />

            {/* Floating Coin Tip Animation */}
            {floatingCoin && <div className="mts-floating-coin">🪙 {floatingCoin}</div>}
          </div>
        )}

        {/* Wooden Counter Top Ledge (Bell on Left, Served Cup + Feedback + Next Button in Center, Receipt on Right) */}
        <div className="mts-counter-top">
          <button
            type="button"
            className={`mts-counter-bell ${bellRinging ? "is-ringing" : ""}`}
            onClick={() => {
              playShopSound("bell");
              if (current && !isFinished) speakLine(current.customerHanzi, false);
            }}
            title="Bấm chuông gọi khách nhắc lại"
          >
            🔔
          </button>

          <div className="mts-counter-mid-bar">
            {mood === "happy" && current && <ServedDrinkCup drink={current.drink} />}
            {feedback && (
              <div className={`mts-feedback-inline ${mood === "happy" ? "is-good" : "is-bad"}`} role="status">
                {feedback}
              </div>
            )}
            {selectedOptIdx !== null && !isFinished && (
              <button type="button" className="mts-next-btn" onClick={nextCustomer}>
                {index + 1 >= scenarios.length ? "Xem doanh thu cuối ca →" : "Đón khách tiếp theo →"}
              </button>
            )}
          </div>

          <div className="mts-counter-receipt" title="Hóa đơn ca làm việc">
            <span>🧾</span>
            <small>{servedCount} đơn</small>
          </div>
        </div>

        {/* Wooden Counter Front Panel with 4 Integrated Answer Choices (Zero scrolling!) */}
        <div className="mts-counter-front">
          {!isFinished && current && (
            <div className="mts-options-grid">
              {shuffledOptions.map((opt, idx) => {
                const isPicked = selectedOptIdx === idx;
                const revealed = selectedOptIdx !== null;
                let stateClass = "";
                if (revealed) {
                  if (opt.isCorrect) stateClass = "is-correct";
                  else if (isPicked) stateClass = "is-wrong";
                }
                return (
                  <button
                    key={opt.hanzi}
                    type="button"
                    disabled={revealed}
                    className={`mts-option-btn ${stateClass}`}
                    onClick={() => handleSelectOption(opt, idx)}
                  >
                    <span className="mts-opt-letter">{String.fromCharCode(65 + idx)}</span>
                    <div className="mts-opt-text">
                      <strong lang="zh">{opt.hanzi}</strong>
                      {(showPinyin || showMeaning) && (
                        <span className="mts-opt-pinyin">
                          {[showPinyin ? opt.pinyin : "", showMeaning ? opt.meaning_vi : ""]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* End of Day Summary Overlay */}
        {isFinished && (
          <div className="mts-end-overlay" role="dialog" aria-label="Tổng kết ca bán hàng">
            <div className="mts-end-card">
              <div className="mts-end-icon">{reputation > 0 ? "🏆🧋" : "😅🧋"}</div>
              <h2>
                {reputation > 0
                  ? "Hoàn thành ca bán trà sữa xuất sắc!"
                  : "Tiệm tạm đóng cửa vì hết tim uy tín!"}
              </h2>
              <p>
                Bạn đã phục vụ thành công <strong>{servedCount}/{scenarios.length}</strong> vị khách HSK 1,
                thu về <strong>¥{revenue}</strong> tiền nước và <strong>¥{tips}</strong> tiền boa!
              </p>
              <div className="mts-end-actions">
                <button type="button" className="is-primary" onClick={restartDay}>
                  🧋 Mở ca bán hàng mới
                </button>
                <button type="button" onClick={exit}>
                  Quay lại Phòng trò chơi
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
