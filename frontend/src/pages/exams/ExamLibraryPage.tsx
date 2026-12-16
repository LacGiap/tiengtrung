import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import StudentAppLayout from "../../components/StudentAppLayout";
import { apiRequest } from "../../services/api";
import koalaBook from "../../assets/koala/book.webp";
import koalaTrophy from "../../assets/koala/trophy.webp";
import "./Exams.css";

type ExamCard = {
  id: number;
  code: string;
  title: string;
  level: string;
  standard_version: string;
  description: string;
  duration_minutes: number;
  total_score: number;
  passing_score: number;
  question_count: number;
  has_official_audio: boolean;
  skills: string[];
  attempt_count: number;
  best_score: number | null;
  best_passed: boolean;
  latest_attempt_id: number | null;
};

type ExamListResponse = {
  summary: { total_exams: number; attempted_exams: number; passed_exams: number; highest_score: number };
  exams: ExamCard[];
};

const LEVELS = ["Tất cả", "HSK 1", "HSK 2", "HSK 3"] as const;
const LEVEL_TONE: Record<string, string> = { "HSK 1": "tone-1", "HSK 2": "tone-2", "HSK 3": "tone-3" };

export default function ExamLibraryPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<ExamListResponse | null>(null);
  const [error, setError] = useState("");
  const [level, setLevel] = useState<(typeof LEVELS)[number]>("Tất cả");

  useEffect(() => {
    let live = true;
    apiRequest("/exams")
      .then(res => live && setData(res as ExamListResponse))
      .catch(e => live && setError(e instanceof Error ? e.message : "Không tải được danh sách đề thi."));
    return () => { live = false; };
  }, []);

  const groups = useMemo(() => {
    const list = (data?.exams || []).filter(e => level === "Tất cả" || e.level === level);
    const map = new Map<string, ExamCard[]>();
    for (const ex of list) {
      const key = ex.standard_version || "Khác";
      map.set(key, [...(map.get(key) || []), ex]);
    }
    // Official HSK 2.0 papers first, then NEW HSK 3.0 practice sets
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [data, level]);

  const s = data?.summary;

  return (
    <StudentAppLayout>
      <main className="hx-page">
        <section className="hx-hero">
          <div className="hx-hero-copy">
            <span className="hx-eyebrow">📝 PHÒNG THI THỬ HSK</span>
            <h1>Thử sức như <em>phòng thi thật</em></h1>
            <p>Đề chuẩn Hanban có file nghe gốc, đồng hồ đếm ngược, chấm điểm thang 200 và chữa đề chi tiết từng câu.</p>
            <div className="hx-hero-stats">
              <div><strong>{s?.total_exams ?? "–"}</strong><span>Đề đang mở</span></div>
              <div><strong>{s?.attempted_exams ?? 0}</strong><span>Đề đã làm</span></div>
              <div><strong>{s?.passed_exams ?? 0}</strong><span>Đề đã đạt</span></div>
              <div><strong>{s?.highest_score ?? 0}</strong><span>Điểm cao nhất</span></div>
            </div>
          </div>
          <img className="hx-hero-koala" src={koalaBook} alt="Koala ôn thi" />
        </section>

        <div className="hx-level-tabs" role="tablist" aria-label="Chọn cấp độ">
          {LEVELS.map(l => (
            <button key={l} role="tab" aria-selected={level === l} className={level === l ? "is-active" : ""} onClick={() => setLevel(l)}>
              {l}
            </button>
          ))}
        </div>

        {error && <div className="hx-alert" role="alert">{error}</div>}
        {!data && !error && <div className="hx-empty">Đang tải đề thi…</div>}
        {data && groups.length === 0 && <div className="hx-empty">Chưa có đề thi nào cho cấp độ này. Giảng viên sẽ sớm bổ sung!</div>}

        {groups.map(([version, exams]) => (
          <section key={version} className="hx-group">
            <header className="hx-group-head">
              <h2>{version === "HSK 2.0" ? "Đề chuẩn quốc tế (HSK 2.0)" : version === "HSK 3.0" ? "Luyện đề NEW HSK (3.0)" : version}</h2>
              {version === "HSK 3.0" && <span className="hx-new-badge">Mới</span>}
            </header>
            <div className="hx-card-row">
              {exams.map(ex => (
                <article key={ex.id} className={`hx-card ${LEVEL_TONE[ex.level] || "tone-1"}`}>
                  <div className="hx-card-top">
                    <span className="hx-card-level">{ex.level}</span>
                    {ex.has_official_audio && <span className="hx-card-chip">🎧 Audio gốc</span>}
                    {ex.best_passed && <img className="hx-card-trophy" src={koalaTrophy} alt="Đã đạt" />}
                  </div>
                  <h3>{ex.title}</h3>
                  <p className="hx-card-desc">{ex.description}</p>
                  <ul className="hx-card-meta">
                    <li>📋 {ex.question_count} câu</li>
                    <li>⏱ {ex.duration_minutes} phút</li>
                    <li>🎯 {ex.skills.join(" · ")}</li>
                  </ul>
                  {ex.best_score !== null ? (
                    <div className={`hx-card-best ${ex.best_passed ? "is-pass" : ""}`}>
                      Điểm cao nhất <strong>{ex.best_score}/{ex.total_score}</strong>
                      <span>· {ex.attempt_count} lần làm</span>
                    </div>
                  ) : (
                    <div className="hx-card-best is-new">Chưa làm · Đạt từ {ex.passing_score} điểm</div>
                  )}
                  <div className="hx-card-actions">
                    <button className="hx-btn-primary" onClick={() => navigate(`/exams/${ex.id}`)}>
                      {ex.attempt_count ? "Làm lại" : "Bắt đầu thi"}
                    </button>
                    {ex.latest_attempt_id && (
                      <button className="hx-btn-ghost" onClick={() => navigate(`/exams/result/${ex.latest_attempt_id}`)}>
                        Xem chữa đề
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
      </main>
    </StudentAppLayout>
  );
}
