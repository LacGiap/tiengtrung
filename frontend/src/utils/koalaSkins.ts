import heroWebp from "../assets/koala/hero.webp";

import studentImg from "../assets/koala/skins/student.jpg";
import graduateImg from "../assets/koala/skins/graduate.jpg";
import hoodieImg from "../assets/koala/skins/hoodie.jpg";
import chefImg from "../assets/koala/skins/chef.jpg";
import bossImg from "../assets/koala/skins/boss.jpg";
import hanfuImg from "../assets/koala/skins/hanfu.jpg";
import qipaoImg from "../assets/koala/skins/qipao.jpg";
import pandaImg from "../assets/koala/skins/panda.jpg";
import tetImg from "../assets/koala/skins/tet.jpg";
import wizardImg from "../assets/koala/skins/wizard.jpg";
import astronautImg from "../assets/koala/skins/astronaut.jpg";
import championImg from "../assets/koala/skins/champion.jpg";

import studentCutout from "../assets/koala/skins_cutout/student.png";
import graduateCutout from "../assets/koala/skins_cutout/graduate.png";
import hoodieCutout from "../assets/koala/skins_cutout/hoodie.png";
import chefCutout from "../assets/koala/skins_cutout/chef.png";
import bossCutout from "../assets/koala/skins_cutout/boss.png";
import hanfuCutout from "../assets/koala/skins_cutout/hanfu.png";
import qipaoCutout from "../assets/koala/skins_cutout/qipao.png";
import pandaCutout from "../assets/koala/skins_cutout/panda.png";
import tetCutout from "../assets/koala/skins_cutout/tet.png";
import wizardCutout from "../assets/koala/skins_cutout/wizard.png";
import astronautCutout from "../assets/koala/skins_cutout/astronaut.png";
import championCutout from "../assets/koala/skins_cutout/champion.png";

import { apiRequest } from "../services/api";

export type KoalaSkinTier = "starter" | "common" | "rare" | "epic" | "honor";

export type KoalaSkinDef = {
  id: string;
  name: string;
  tier: KoalaSkinTier;
  tierLabel: string;
  price: number;
  bg: string;
  image: string;
  cutout: string;
  isWebGLDefault?: boolean;
  description: string;
};

export type WeekDayCheck = {
  label: string;
  date: string;
  checked: boolean;
  is_today: boolean;
};

export type GamificationState = {
  coins: number;
  weekly_coins: number;
  week_key: string;
  streak_days: number;
  best_streak: number;
  last_checkin_date: string | null;
  streak_bonus_claimed: number;
  week_strip: WeekDayCheck[];
  equipped_skin: string;
  unlocked_skins: string[];
};

export const KOALA_SKINS: KoalaSkinDef[] = [
  {
    id: "default",
    name: "小语 Mặc định (Khăn đỏ)",
    tier: "starter",
    tierLabel: "★ Mặc định",
    price: 0,
    bg: "#e6f4f1",
    image: heroWebp,
    cutout: heroWebp,
    isWebGLDefault: true,
    description: "Trang phục khăn quàng đỏ mặc định nguyên bản của Koala 小语 3D.",
  },
  {
    id: "student",
    name: "Học trò chăm chỉ",
    tier: "starter",
    tierLabel: "★ Khởi đầu",
    price: 100,
    bg: "#dff5ea",
    image: studentImg,
    cutout: studentCutout,
    description: "Áo gile học sinh xanh navy, kính tròn và sách giáo trình HSK 1.",
  },
  {
    id: "graduate",
    name: "Tân cử nhân",
    tier: "common",
    tierLabel: "★ Thường",
    price: 300,
    bg: "#e4dff8",
    image: graduateImg,
    cutout: graduateCutout,
    description: "Áo choàng & mũ cử nhân tua rua vàng kèm bằng tốt nghiệp.",
  },
  {
    id: "hoodie",
    name: "Hoodie đường phố",
    tier: "common",
    tierLabel: "★ Thường",
    price: 300,
    bg: "#ebd9f7",
    image: hoodieImg,
    cutout: hoodieCutout,
    description: "Áo hoodie tím năng động kèm tai nghe chụp tai và ly trà sữa trân châu.",
  },
  {
    id: "chef",
    name: "Đầu bếp mì",
    tier: "common",
    tierLabel: "★ Thường",
    price: 300,
    bg: "#f9f1dc",
    image: chefImg,
    cutout: chefCutout,
    description: "Áo bếp trưởng trắng, mũ đầu bếp cao và muôi nấu mì trường thọ.",
  },
  {
    id: "boss",
    name: "Sếp nhí",
    tier: "rare",
    tierLabel: "★★ Hiếm",
    price: 700,
    bg: "#fce1cc",
    image: bossImg,
    cutout: bossCutout,
    description: "Vest tổng tài đen lịch lãm, nơ đỏ, kính gọng vàng và ly cà phê.",
  },
  {
    id: "hanfu",
    name: "Hán phục",
    tier: "rare",
    tierLabel: "★★ Hiếm",
    price: 700,
    bg: "#f5e6cf",
    image: hanfuImg,
    cutout: hanfuCutout,
    description: "Hán phục cổ phong đỏ viền vàng, mũ phát quan và quạt xếp thư pháp.",
  },
  {
    id: "qipao",
    name: "Sườn xám hoa",
    tier: "rare",
    tierLabel: "★★ Hiếm",
    price: 700,
    bg: "#fcdce3",
    image: qipaoImg,
    cutout: qipaoCutout,
    description: "Sườn xám hồng điểm hoa đào, cài tóc hoa đào và quạt tròn cung đình.",
  },
  {
    id: "panda",
    name: "Gấu trúc tròn",
    tier: "epic",
    tierLabel: "★★★ Sử thi",
    price: 1200,
    bg: "#d8f0cb",
    image: pandaImg,
    cutout: pandaCutout,
    description: "Bộ đồ Gấu Trúc Tứ Xuyên tai đen tròn kèm cành trúc xanh.",
  },
  {
    id: "tet",
    name: "Tết sum vầy",
    tier: "epic",
    tierLabel: "★★★ Sử thi",
    price: 1200,
    bg: "#fdefb2",
    image: tetImg,
    cutout: tetCutout,
    description: "Áo Đường trang đỏ thêu vàng, mũ Tết và phong bao lì xì may mắn.",
  },
  {
    id: "wizard",
    name: "Phù thủy chữ Hán",
    tier: "epic",
    tierLabel: "★★★ Sử thi",
    price: 1200,
    bg: "#dec8f8",
    image: wizardImg,
    cutout: wizardCutout,
    description: "Áo choàng phép thuật ngàn sao, mũ chóp phù thủy và đũa phép phát sáng.",
  },
  {
    id: "astronaut",
    name: "Phi hành gia",
    tier: "epic",
    tierLabel: "★★★ Sử thi",
    price: 1200,
    bg: "#cceafa",
    image: astronautImg,
    cutout: astronautCutout,
    description: "Bộ giáp phi hành gia trắng cam, mũ kính vòm trong suốt và tiểu hành tinh.",
  },
  {
    id: "champion",
    name: "Vương miện Top 1",
    tier: "honor",
    tierLabel: "👑 Vinh danh",
    price: 1500,
    bg: "#edd182",
    image: championImg,
    cutout: championCutout,
    description: "Vòng nguyệt quế vàng, áo choàng quán quân, huy chương và cúp vô địch.",
  },
];

export function getKoalaSkinById(id?: string | null): KoalaSkinDef {
  return KOALA_SKINS.find((s) => s.id === id) || KOALA_SKINS[0];
}

function getStorageKey(): string {
  try {
    const token = localStorage.getItem("access_token");
    if (token) {
      const payload = JSON.parse(
        atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))
      );
      if (payload?.sub) return `koala-gamification-v2/${payload.sub}`;
    }
  } catch {
    /* ignore */
  }
  return "koala-gamification-v2/guest";
}

function buildTodayWeekStrip(checkedDates: string[]): WeekDayCheck[] {
  const now = new Date();
  const dayOfWeek = (now.getDay() + 6) % 7; // Monday = 0 .. Sunday = 6
  const monday = new Date(now);
  monday.setDate(now.getDate() - dayOfWeek);
  const labels = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
  const todayIso = now.toISOString().slice(0, 10);
  const set = new Set([...checkedDates, todayIso]);

  return labels.map((label, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const iso = d.toISOString().slice(0, 10);
    return {
      label,
      date: iso,
      checked: set.has(iso),
      is_today: iso === todayIso,
    };
  });
}

export function readLocalGamificationState(): GamificationState {
  const key = getStorageKey();
  const todayIso = new Date().toISOString().slice(0, 10);
  const legacySkin = localStorage.getItem("koala-equipped-skin") || "default";

  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GamificationState> & {
        checked_dates?: string[];
      };
      const unlocked = Array.from(
        new Set(["default", "student", ...(parsed.unlocked_skins || [])])
      );
      const equipped =
        parsed.equipped_skin && KOALA_SKINS.some((s) => s.id === parsed.equipped_skin)
          ? parsed.equipped_skin
          : legacySkin;
      let coins = typeof parsed.coins === "number" ? parsed.coins : 1200;
      let weeklyCoins = typeof parsed.weekly_coins === "number" ? parsed.weekly_coins : 250;
      let streakDays = typeof parsed.streak_days === "number" ? parsed.streak_days : 1;
      let bestStreak = typeof parsed.best_streak === "number" ? parsed.best_streak : 1;
      let bonusClaimed = 0;
      const checkedDates = Array.isArray(parsed.checked_dates)
        ? [...parsed.checked_dates]
        : [todayIso];

      if (parsed.last_checkin_date !== todayIso) {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yIso = yesterday.toISOString().slice(0, 10);
        streakDays = parsed.last_checkin_date === yIso ? streakDays + 1 : 1;
        bestStreak = Math.max(bestStreak, streakDays);
        bonusClaimed = 25;
        coins += bonusClaimed;
        weeklyCoins += bonusClaimed;
        if (!checkedDates.includes(todayIso)) checkedDates.push(todayIso);
        const updated = {
          coins,
          weekly_coins: weeklyCoins,
          week_key: parsed.week_key || "2026-W48",
          streak_days: streakDays,
          best_streak: bestStreak,
          last_checkin_date: todayIso,
          streak_bonus_claimed: bonusClaimed,
          checked_dates: checkedDates.slice(-21),
          week_strip: buildTodayWeekStrip(checkedDates),
          equipped_skin: equipped,
          unlocked_skins: unlocked,
        };
        localStorage.setItem(key, JSON.stringify(updated));
        localStorage.setItem("koala-equipped-skin", equipped);
        return updated;
      }

      return {
        coins,
        weekly_coins: weeklyCoins,
        week_key: parsed.week_key || "2026-W48",
        streak_days: streakDays,
        best_streak: bestStreak,
        last_checkin_date: todayIso,
        streak_bonus_claimed: 0,
        week_strip: buildTodayWeekStrip(checkedDates),
        equipped_skin: equipped,
        unlocked_skins: unlocked,
      };
    }
  } catch {
    /* ignore */
  }

  const initial: GamificationState & { checked_dates: string[] } = {
    coins: 1200,
    weekly_coins: 250,
    week_key: "2026-W48",
    streak_days: 1,
    best_streak: 1,
    last_checkin_date: todayIso,
    streak_bonus_claimed: 25,
    checked_dates: [todayIso],
    week_strip: buildTodayWeekStrip([todayIso]),
    equipped_skin:
      KOALA_SKINS.some((s) => s.id === legacySkin) ? legacySkin : "default",
    unlocked_skins: ["default", "student"],
  };
  try {
    localStorage.setItem(key, JSON.stringify(initial));
    localStorage.setItem("koala-equipped-skin", initial.equipped_skin);
  } catch {
    /* ignore */
  }
  return initial;
}

export function writeLocalGamificationState(next: GamificationState): GamificationState {
  const key = getStorageKey();
  const unlocked = Array.from(new Set(["default", "student", ...(next.unlocked_skins || [])]));
  const equipped = KOALA_SKINS.some((s) => s.id === next.equipped_skin)
    ? next.equipped_skin
    : "default";
  const normalized: GamificationState = {
    ...next,
    equipped_skin: equipped,
    unlocked_skins: unlocked,
    week_strip: next.week_strip?.length ? next.week_strip : buildTodayWeekStrip([]),
  };
  try {
    localStorage.setItem(key, JSON.stringify(normalized));
    localStorage.setItem("koala-equipped-skin", equipped);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(
    new CustomEvent("koala-gamification-updated", { detail: normalized })
  );
  return normalized;
}

export function getSavedEquippedSkinId(): string {
  const local = readLocalGamificationState();
  return local.equipped_skin || "default";
}

export function setSavedEquippedSkinId(skinId: string) {
  const current = readLocalGamificationState();
  writeLocalGamificationState({
    ...current,
    equipped_skin: skinId,
  });
}

/**
 * Loads gamification state from local store + merges with backend if available.
 */
export async function fetchGamificationState(): Promise<GamificationState> {
  const local = readLocalGamificationState();
  try {
    const remote = (await apiRequest("/gamification/me")) as Partial<GamificationState>;
    if (remote && typeof remote.coins === "number") {
      const mergedUnlocked = Array.from(
        new Set([
          "default",
          "student",
          ...local.unlocked_skins,
          ...(remote.unlocked_skins || []),
        ])
      );
      const merged: GamificationState = {
        ...local,
        ...remote,
        // Keep whichever coin balance or unlocked list reflects latest local purchases
        coins: Math.max(0, local.coins),
        weekly_coins: Math.max(local.weekly_coins, remote.weekly_coins || 0),
        equipped_skin: local.equipped_skin || remote.equipped_skin || "default",
        unlocked_skins: mergedUnlocked,
        week_strip: remote.week_strip?.length ? remote.week_strip : local.week_strip,
      };
      return writeLocalGamificationState(merged);
    }
  } catch {
    /* Backend route not reloaded yet -> local store handles everything seamlessly */
  }
  return local;
}

/**
 * Buy or equip any of the 13 Koala skins using server-authoritative balance & row locking.
 */
export async function buyOrEquipKoalaSkin(skinId: string): Promise<{
  state: GamificationState;
  action: "equipped" | "bought";
}> {
  const skin = getKoalaSkinById(skinId);
  const current = readLocalGamificationState();
  const isOwned = current.unlocked_skins.includes(skin.id) || skin.price === 0;

  if (isOwned) {
    const res = await apiRequest("/gamification/skins/equip", {
      method: "POST",
      body: JSON.stringify({ skin_id: skin.id }),
    });
    const next = writeLocalGamificationState({
      ...current,
      ...(res || {}),
      equipped_skin: res?.equipped_skin || skin.id,
      unlocked_skins: Array.isArray(res?.unlocked_skins)
        ? res.unlocked_skins
        : Array.from(new Set([...current.unlocked_skins, skin.id])),
    });
    return { state: next, action: "equipped" };
  }

  if (current.coins < skin.price) {
    throw new Error(
      `Bạn chưa đủ Xu! Bộ "${skin.name}" cần ${skin.price} Xu (hiện có ${current.coins} Xu).`
    );
  }

  const res = await apiRequest("/gamification/skins/buy", {
    method: "POST",
    body: JSON.stringify({ skin_id: skin.id }),
  });

  const next = writeLocalGamificationState({
    ...current,
    ...(res || {}),
    coins: typeof res?.coins === "number" ? res.coins : current.coins - skin.price,
    equipped_skin: res?.equipped_skin || skin.id,
    unlocked_skins: Array.isArray(res?.unlocked_skins)
      ? res.unlocked_skins
      : Array.from(new Set([...current.unlocked_skins, skin.id])),
  });

  return { state: next, action: "bought" };
}

/**
 * Call when a user finishes a game, vocabulary review, or lesson to award Koala Coins.
 * Strictly trusts the server's anti-farming response (source cap, cooldown & daily ceiling).
 */
export async function rewardUserActivity(
  source: "game" | "lesson" | "review",
  amount = 30,
  reason = "Hoàn thành trò chơi"
): Promise<{ awarded: number; coins: number }> {
  const current = readLocalGamificationState();
  try {
    const res = await apiRequest("/gamification/reward", {
      method: "POST",
      body: JSON.stringify({ source, amount, reason }),
    });
    const awarded = typeof res?.awarded === "number" ? res.awarded : 0;
    const next = writeLocalGamificationState({
      ...current,
      ...(res || {}),
      coins: typeof res?.coins === "number" ? res.coins : current.coins,
      weekly_coins:
        typeof res?.weekly_coins === "number"
          ? res.weekly_coins
          : current.weekly_coins,
    });
    return { awarded, coins: next.coins };
  } catch {
    // Cooldown (429), daily cap reached, or offline -> never mint fake local coins.
    return { awarded: 0, coins: current.coins };
  }
}
