import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import StudentAppLayout from "../components/StudentAppLayout";
import { apiRequest } from "../services/api";
import {
  KOALA_SKINS,
  buyOrEquipKoalaSkin,
  fetchGamificationState,
  getKoalaSkinById,
  readLocalGamificationState,
  rewardUserActivity,
  type GamificationState,
  type KoalaSkinDef,
  type KoalaSkinTier,
} from "../utils/koalaSkins";
import "./KoalaShopAndLeaderboardPage.css";

type LeaderEntry = {
  rank: number;
  user_id: number;
  full_name: string;
  is_me: boolean;
  weekly_coins: number;
  total_coins: number;
  streak_days: number;
  equipped_skin: string;
};

type LeaderboardPayload = {
  week_key: string;
  my_rank: number;
  my_weekly_coins: number;
  my_total_coins: number;
  my_streak_days: number;
  my_equipped_skin: string;
  leaders: LeaderEntry[];
};

const CLASSMATE_SEEDS: Omit<LeaderEntry, "rank">[] = [
  {
    user_id: -101,
    full_name: "Minh Anh · HSK 1",
    is_me: false,
    weekly_coins: 540,
    total_coins: 1420,
    streak_days: 9,
    equipped_skin: "hanfu",
  },
  {
    user_id: -102,
    full_name: "Trần Hoàng Nam",
    is_me: false,
    weekly_coins: 460,
    total_coins: 1150,
    streak_days: 7,
    equipped_skin: "panda",
  },
  {
    user_id: -103,
    full_name: "Lê Khánh Linh",
    is_me: false,
    weekly_coins: 390,
    total_coins: 980,
    streak_days: 6,
    equipped_skin: "qipao",
  },
  {
    user_id: -104,
    full_name: "Phạm Quốc Bảo",
    is_me: false,
    weekly_coins: 310,
    total_coins: 840,
    streak_days: 5,
    equipped_skin: "hoodie",
  },
  {
    user_id: -105,
    full_name: "Nguyễn Thảo Vy",
    is_me: false,
    weekly_coins: 240,
    total_coins: 690,
    streak_days: 4,
    equipped_skin: "graduate",
  },
  {
    user_id: -106,
    full_name: "Đặng Gia Huy",
    is_me: false,
    weekly_coins: 180,
    total_coins: 520,
    streak_days: 3,
    equipped_skin: "chef",
  },
];

function buildLocalLeaderboard(state: GamificationState): LeaderboardPayload {
  const all = [
    ...CLASSMATE_SEEDS,
    {
      user_id: 1,
      full_name: "Bạn (Học viên)",
      is_me: true,
      weekly_coins: state.weekly_coins,
      total_coins: state.coins,
      streak_days: state.streak_days,
      equipped_skin: state.equipped_skin,
    },
  ].sort(
    (a, b) =>
      b.weekly_coins - a.weekly_coins ||
      b.streak_days - a.streak_days ||
      b.total_coins - a.total_coins
  );

  let myRank = 1;
  const leaders: LeaderEntry[] = all.map((item, idx) => {
    const rank = idx + 1;
    if (item.is_me) myRank = rank;
    return { ...item, rank };
  });

  return {
    week_key: state.week_key || "2026-W48",
    my_rank: myRank,
    my_weekly_coins: state.weekly_coins,
    my_total_coins: state.coins,
    my_streak_days: state.streak_days,
    my_equipped_skin: state.equipped_skin,
    leaders,
  };
}

export default function KoalaShopAndLeaderboardPage() {
  const [activeTab, setActiveTab] = useState<"shop" | "leaderboard">("shop");
  const [tierFilter, setTierFilter] = useState<"all" | "owned" | KoalaSkinTier>("all");
  const [state, setState] = useState<GamificationState>(() =>
    readLocalGamificationState()
  );
  const [remoteLeaderboard, setRemoteLeaderboard] =
    useState<LeaderboardPayload | null>(null);
  const [busySkinId, setBusySkinId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string>("");

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? "" : prev));
    }, 3400);
  }, []);

  const loadAll = useCallback(async () => {
    const meState = await fetchGamificationState();
    setState(meState);
    if (Number(meState.streak_bonus_claimed) > 0) {
      showToast(
        `🔥 Điểm danh chuỗi ${meState.streak_days} ngày thành công! +${meState.streak_bonus_claimed} Xu Koala`
      );
    }
    try {
      const lbRes = (await apiRequest(
        "/gamification/leaderboard"
      )) as LeaderboardPayload;
      if (lbRes?.leaders?.length) {
        setRemoteLeaderboard(lbRes);
      }
    } catch {
      /* Fallback uses buildLocalLeaderboard(state) seamlessly */
    }
  }, [showToast]);

  useEffect(() => {
    void loadAll();
    const onSync = () => {
      setState(readLocalGamificationState());
    };
    window.addEventListener("koala-gamification-updated", onSync);
    return () => window.removeEventListener("koala-gamification-updated", onSync);
  }, [loadAll]);

  const leaderboard = useMemo<LeaderboardPayload>(() => {
    if (remoteLeaderboard?.leaders?.length) {
      // Ensure "is_me" entry reflects latest local equipped skin and coins
      const updated = remoteLeaderboard.leaders
        .map((l) =>
          l.is_me
            ? {
                ...l,
                weekly_coins: Math.max(l.weekly_coins, state.weekly_coins),
                total_coins: state.coins,
                streak_days: state.streak_days,
                equipped_skin: state.equipped_skin,
              }
            : l
        )
        .sort((a, b) => b.weekly_coins - a.weekly_coins)
        .map((l, idx) => ({ ...l, rank: idx + 1 }));
      const myRank = updated.find((l) => l.is_me)?.rank || 1;
      return {
        ...remoteLeaderboard,
        my_rank: myRank,
        my_weekly_coins: state.weekly_coins,
        my_total_coins: state.coins,
        my_equipped_skin: state.equipped_skin,
        leaders: updated,
      };
    }
    return buildLocalLeaderboard(state);
  }, [remoteLeaderboard, state]);

  const handleSkinClick = async (skin: KoalaSkinDef) => {
    if (busySkinId) return;
    if (state.equipped_skin === skin.id) {
      showToast(`✨ Koala 小语 đang mặc bộ "${skin.name}" ở góc dưới phải rồi!`);
      return;
    }

    setBusySkinId(skin.id);
    try {
      const { state: updated, action } = await buyOrEquipKoalaSkin(skin.id);
      setState(updated);
      if (action === "bought") {
        showToast(
          `🎉 Đã mua & mặc ngay bộ "${skin.name}" cho Koala 小语 (-${skin.price} Xu)!`
        );
      } else {
        showToast(`👕 Đã đổi sang bộ "${skin.name}" cho Koala 小语!`);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Không thể thực hiện thao tác.";
      showToast(`⚠️ ${msg}`);
    } finally {
      setBusySkinId(null);
    }
  };

  const handleClaimTestCoins = async () => {
    const res = await rewardUserActivity("game", 500, "Nhận Xu trải nghiệm Tủ đồ Koala");
    setState(readLocalGamificationState());
    showToast(`🪙 Đã cộng +${res.awarded} Xu! Bạn hiện có ${res.coins} Xu để mua đồ cho Koala.`);
  };

  const equippedSkinDef = getKoalaSkinById(state.equipped_skin);

  const filteredSkins = KOALA_SKINS.filter((s) => {
    if (tierFilter === "all") return true;
    if (tierFilter === "owned")
      return state.unlocked_skins.includes(s.id) || s.price === 0;
    return s.tier === tierFilter;
  });

  const leaders = leaderboard.leaders;
  const top1 = leaders[0];
  const top2 = leaders[1];
  const top3 = leaders[2];

  return (
    <StudentAppLayout>
      <div className="ksl-page">
        {toastMsg && (
          <div className="ksl-toast" role="status">
            {toastMsg}
          </div>
        )}

        {/* Top Hero: Daily Streak + Equipped Koala Showcase + Coin Wallet */}
        <section className="ksl-hero-grid">
          {/* Card 1: Daily Login Streak */}
          <div className="ksl-streak-card">
            <div className="ksl-streak-header">
              <div className="ksl-streak-flame-wrap">
                <span className="ksl-flame-icon">🔥</span>
                <div>
                  <span className="ksl-eyebrow">CHUỖI NGÀY HỌC LIÊN TIẾP</span>
                  <h2>
                    {state.streak_days} ngày <span>giữ lửa</span>
                  </h2>
                </div>
              </div>
              <div className="ksl-best-pill">
                Kỷ lục: <strong>{state.best_streak} ngày</strong>
              </div>
            </div>

            <div className="ksl-week-strip">
              {state.week_strip.map((d) => (
                <div
                  key={d.label}
                  className={`ksl-day-node ${d.checked ? "is-checked" : ""} ${
                    d.is_today ? "is-today" : ""
                  }`}
                >
                  <div className="day-circle">{d.checked ? "🔥" : "·"}</div>
                  <span>{d.label}</span>
                </div>
              ))}
            </div>

            <div className="ksl-streak-tip">
              <span>
                💡 Điểm danh mỗi ngày nhận +25 Xu · Học xong bài nhận +60 Xu · Thắng
                game nhận +50 Xu!
              </span>
              <div className="ksl-quick-earn-links">
                <Link to="/roadmap">Học bài ngay →</Link>
                <Link to="/games">Chơi game kiếm Xu →</Link>
                <button
                  type="button"
                  onClick={() => void handleClaimTestCoins()}
                  style={{
                    fontSize: "12px",
                    fontWeight: 800,
                    color: "#b45309",
                    background: "#fffbeb",
                    padding: "5px 12px",
                    borderRadius: "999px",
                    border: "1px solid #fde68a",
                    cursor: "pointer",
                  }}
                >
                  🪙 +500 Xu thử đồ
                </button>
              </div>
            </div>
          </div>

          {/* Card 2: Currently Equipped Koala Mascot & Coin Balance */}
          <div className="ksl-mascot-wallet-card">
            <div
              className="ksl-equipped-preview"
              style={{ background: equippedSkinDef.bg }}
            >
              <img src={equippedSkinDef.image} alt={equippedSkinDef.name} />
              <span className="ksl-equipped-badge">Đang mặc cho Bot</span>
            </div>

            <div className="ksl-wallet-info">
              <span className="ksl-eyebrow">TRỢ LÝ 3D KOALA 小语 Ở GÓC PHẢI</span>
              <h3>{equippedSkinDef.name}</h3>
              <p>{equippedSkinDef.description}</p>

              <div className="ksl-wallet-pills">
                <div className="ksl-coin-box">
                  <span className="ksl-coin-glyph">K</span>
                  <div>
                    <small>Xu hiện có</small>
                    <strong>{state.coins.toLocaleString("vi-VN")} Xu</strong>
                  </div>
                </div>

                <div className="ksl-coin-box is-weekly">
                  <span className="ksl-trophy-glyph">🏆</span>
                  <div>
                    <small>Xu kiếm trong tuần</small>
                    <strong>
                      {state.weekly_coins.toLocaleString("vi-VN")} Xu (Hạng #
                      {leaderboard.my_rank})
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Main Navigation Tabs: Tủ đồ Skin Koala vs Bảng xếp hạng Tuần */}
        <div className="ksl-main-tabs">
          <button
            type="button"
            className={`ksl-tab-btn ${activeTab === "shop" ? "is-active" : ""}`}
            onClick={() => setActiveTab("shop")}
          >
            👕 Tủ đồ & Cửa hàng Skin Koala ({state.unlocked_skins.length}/
            {KOALA_SKINS.length})
          </button>
          <button
            type="button"
            className={`ksl-tab-btn ${
              activeTab === "leaderboard" ? "is-active" : ""
            }`}
            onClick={() => setActiveTab("leaderboard")}
          >
            🏆 Bảng xếp hạng Tuần (Đua Top Xu)
          </button>
        </div>

        {/* TAB 1: KOALA SKIN SHOP */}
        {activeTab === "shop" && (
          <section className="ksl-shop-section">
            <div className="ksl-shop-toolbar">
              <div className="ksl-filter-pills">
                {[
                  { key: "all", label: `Tất cả (${KOALA_SKINS.length})` },
                  {
                    key: "owned",
                    label: `Đã sở hữu (${state.unlocked_skins.length})`,
                  },
                  { key: "starter", label: "★ Mặc định / Khởi đầu" },
                  { key: "common", label: "★ Thường" },
                  { key: "rare", label: "★★ Hiếm" },
                  { key: "epic", label: "★★★ Sử thi" },
                  { key: "honor", label: "👑 Vinh danh" },
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    className={`ksl-filter-btn ${
                      tierFilter === f.key ? "is-active" : ""
                    }`}
                    onClick={() =>
                      setTierFilter(f.key as "all" | "owned" | KoalaSkinTier)
                    }
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="ksl-skin-grid">
              {filteredSkins.map((skin) => {
                const isOwned =
                  state.unlocked_skins.includes(skin.id) || skin.price === 0;
                const isEquipped = state.equipped_skin === skin.id;
                const canAfford = state.coins >= skin.price;

                return (
                  <article
                    key={skin.id}
                    className={`ksl-skin-card tier-${skin.tier} ${
                      isEquipped ? "is-equipped" : ""
                    } ${isOwned ? "is-owned" : ""}`}
                    onClick={() => void handleSkinClick(skin)}
                  >
                    <div
                      className="ksl-skin-art"
                      style={{ backgroundColor: skin.bg }}
                    >
                      <span className={`ksl-tier-badge tier-${skin.tier}`}>
                        {skin.tierLabel}
                      </span>
                      <img src={skin.image} alt={skin.name} loading="lazy" />
                    </div>

                    <div className="ksl-skin-meta">
                      <div className="ksl-skin-title-row">
                        <h4>{skin.name}</h4>
                        {isOwned && (
                          <span className="ksl-owned-dot" title="Đã sở hữu" />
                        )}
                      </div>

                      <div className="ksl-skin-price-row">
                        <div className="ksl-price-tag">
                          <span className="ksl-coin-glyph">K</span>
                          <strong>
                            {skin.price === 0 ? "Miễn phí" : skin.price}
                          </strong>
                        </div>

                        <button
                          type="button"
                          className={`ksl-skin-action-btn ${
                            isEquipped
                              ? "btn-equipped"
                              : isOwned
                              ? "btn-equip"
                              : canAfford
                              ? "btn-buy"
                              : "btn-locked"
                          }`}
                          disabled={busySkinId === skin.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleSkinClick(skin);
                          }}
                        >
                          {busySkinId === skin.id
                            ? "..."
                            : isEquipped
                            ? "Đang mặc ✓"
                            : isOwned
                            ? "Mặc ngay"
                            : "Mua ngay"}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* TAB 2: WEEKLY COIN LEADERBOARD */}
        {activeTab === "leaderboard" && (
          <section className="ksl-leaderboard-section">
            <div className="ksl-lb-header">
              <div>
                <span className="ksl-eyebrow">
                  BẢNG XẾP HẠNG TUẦN · {leaderboard.week_key}
                </span>
                <h2>Ai kiếm được nhiều Xu Koala nhất tuần này?</h2>
              </div>
              <div className="ksl-my-rank-summary">
                <span>Thứ hạng của bạn:</span>
                <strong>Hạng #{leaderboard.my_rank}</strong>
                <small>({state.weekly_coins} Xu tuần này)</small>
              </div>
            </div>

            {/* Top 1 - 2 - 3 Podium */}
            {leaders.length >= 3 && (
              <div className="ksl-podium-grid">
                {/* Rank 2 */}
                {top2 && (
                  <div
                    className={`ksl-podium-card rank-2 ${
                      top2.is_me ? "is-me" : ""
                    }`}
                  >
                    <div className="podium-medal">🥈 Top 2</div>
                    <div
                      className="podium-avatar"
                      style={{
                        background: getKoalaSkinById(top2.equipped_skin).bg,
                      }}
                    >
                      <img
                        src={getKoalaSkinById(top2.equipped_skin).image}
                        alt={top2.full_name}
                      />
                    </div>
                    <h4>
                      {top2.full_name} {top2.is_me && <em>(Bạn)</em>}
                    </h4>
                    <span className="podium-skin-name">
                      {getKoalaSkinById(top2.equipped_skin).name}
                    </span>
                    <div className="podium-stats">
                      <span className="podium-coins">
                        <i className="ksl-coin-glyph">K</i> {top2.weekly_coins}{" "}
                        Xu
                      </span>
                      <span className="podium-streak">
                        🔥 {top2.streak_days} ngày
                      </span>
                    </div>
                  </div>
                )}

                {/* Rank 1 */}
                {top1 && (
                  <div
                    className={`ksl-podium-card rank-1 ${
                      top1.is_me ? "is-me" : ""
                    }`}
                  >
                    <div className="podium-crown">👑</div>
                    <div className="podium-medal">🥇 Quán Quân Tuần</div>
                    <div
                      className="podium-avatar"
                      style={{
                        background: getKoalaSkinById(top1.equipped_skin).bg,
                      }}
                    >
                      <img
                        src={getKoalaSkinById(top1.equipped_skin).image}
                        alt={top1.full_name}
                      />
                    </div>
                    <h4>
                      {top1.full_name} {top1.is_me && <em>(Bạn)</em>}
                    </h4>
                    <span className="podium-skin-name">
                      {getKoalaSkinById(top1.equipped_skin).name}
                    </span>
                    <div className="podium-stats">
                      <span className="podium-coins">
                        <i className="ksl-coin-glyph">K</i> {top1.weekly_coins}{" "}
                        Xu
                      </span>
                      <span className="podium-streak">
                        🔥 {top1.streak_days} ngày
                      </span>
                    </div>
                  </div>
                )}

                {/* Rank 3 */}
                {top3 && (
                  <div
                    className={`ksl-podium-card rank-3 ${
                      top3.is_me ? "is-me" : ""
                    }`}
                  >
                    <div className="podium-medal">🥉 Top 3</div>
                    <div
                      className="podium-avatar"
                      style={{
                        background: getKoalaSkinById(top3.equipped_skin).bg,
                      }}
                    >
                      <img
                        src={getKoalaSkinById(top3.equipped_skin).image}
                        alt={top3.full_name}
                      />
                    </div>
                    <h4>
                      {top3.full_name} {top3.is_me && <em>(Bạn)</em>}
                    </h4>
                    <span className="podium-skin-name">
                      {getKoalaSkinById(top3.equipped_skin).name}
                    </span>
                    <div className="podium-stats">
                      <span className="podium-coins">
                        <i className="ksl-coin-glyph">K</i> {top3.weekly_coins}{" "}
                        Xu
                      </span>
                      <span className="podium-streak">
                        🔥 {top3.streak_days} ngày
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Full Leaderboard List */}
            <div className="ksl-lb-list">
              {leaders.map((entry) => {
                const skinDef = getKoalaSkinById(entry.equipped_skin);
                return (
                  <div
                    key={`${entry.user_id}-${entry.rank}`}
                    className={`ksl-lb-row ${entry.is_me ? "is-me" : ""}`}
                  >
                    <div className={`lb-rank-badge r-${entry.rank}`}>
                      {entry.rank === 1
                        ? "🥇"
                        : entry.rank === 2
                        ? "🥈"
                        : entry.rank === 3
                        ? "🥉"
                        : `#${entry.rank}`}
                    </div>

                    <div
                      className="lb-user-avatar"
                      style={{ background: skinDef.bg }}
                    >
                      <img src={skinDef.image} alt={skinDef.name} />
                    </div>

                    <div className="lb-user-info">
                      <strong>
                        {entry.full_name}{" "}
                        {entry.is_me && <span className="lb-you-pill">Bạn</span>}
                      </strong>
                      <small>Trang phục Koala: {skinDef.name}</small>
                    </div>

                    <div className="lb-user-streak">
                      🔥 {entry.streak_days} ngày liên tiếp
                    </div>

                    <div className="lb-user-coins">
                      <span className="ksl-coin-glyph">K</span>
                      <strong>
                        {entry.weekly_coins.toLocaleString("vi-VN")} Xu
                      </strong>
                      <small>tuần này</small>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </StudentAppLayout>
  );
}
