import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../services/api";

type VersionSummary = {
  id: number;
  lesson_id: number;
  lesson_number: number;
  lesson_title: string;
  status: "staged" | "approved" | string;
  published: boolean;
  stale: boolean;
  source_verified: boolean;
  teacher_reviewed: boolean;
  learning_history: Record<string, number>;
  current_counts: Record<string, number>;
  candidate_counts: Record<string, number>;
  source_pdf_page_range: number[];
};
type CompareItem = { old: unknown; new: unknown; note?: string };
type VersionDetail = VersionSummary & {
  review_token: string;
  source_title: string;
  source_pdf_sha256: string;
  changes: Record<string, CompareItem | unknown>;
  warnings: string[];
};

const card: CSSProperties = { border: "1px solid #e8ded9", background: "#fff", borderRadius: 16, padding: 18, boxShadow: "0 8px 24px #00000005" };
const light: CSSProperties = { fontSize: 13, color: "#726860" };
const btn: CSSProperties = { border: "none", background: "#ff574d", color: "white", padding: "12px 16px", borderRadius: 11, fontWeight: 700, cursor: "pointer" };

const show = (value: unknown) => JSON.stringify(value, null, 2);

export default function TeacherHSK1VersionsPage() {
  const [items, setItems] = useState<VersionSummary[]>([]);
  const [detail, setDetail] = useState<VersionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [checks, setChecks] = useState([false, false, false, false]);
  const reload = async () => {
    setLoading(true); setError("");
    try {
      const data = await apiRequest("/teacher/hsk1-book-versions");
      setItems((data.versions || []) as VersionSummary[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải dữ liệu.");
    } finally { setLoading(false); }
  };
  useEffect(() => { void reload(); }, []);
  const openItem = async (id: number) => {
    setLoading(true); setError(""); setSuccess(""); setChecks([false, false, false, false]);
    try {
      const data = await apiRequest(`/teacher/hsk1-book-versions/${id}`);
      setDetail(data as VersionDetail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải nội dung đối chiếu.");
    } finally { setLoading(false); }
  };
  const approve = async () => {
    if (!detail || !checks.every(Boolean) || detail.stale || !detail.source_verified) return;
    setWorking(true); setError(""); setSuccess("");
    try {
      await apiRequest(`/teacher/hsk1-book-versions/${detail.id}/approve`, {
        method: "POST",
        body: JSON.stringify({
          review_token: detail.review_token,
          confirmed_pdf_pages: checks[0],
          confirmed_hanzi_pinyin_vi: checks[1],
          confirmed_non_book_exercises: checks[2],
          confirmed_no_activation: checks[3],
        }),
      });
      await reload();
      await openItem(detail.id);
      setSuccess("Đã lưu xác nhận Teacher. Nội dung đang xuất bản, bài tập và tiến độ học viên KHÔNG bị thay đổi.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không duyệt được phiên bản.");
    } finally { setWorking(false); }
  };
  const rows: Array<[string, string]> = [
    ["vocabularies", "Từ vựng"], ["proper_nouns", "Danh từ riêng"],
    ["sections", "Ba bài khóa / hội thoại"], ["grammar_points", "Ngữ pháp"],
    ["exercises", "Bài tập – kiểm tra nguồn"], ["listening", "Luyện nghe"],
    ["supplements", "Nội dung bổ trợ chưa nhập"],
  ];

  return (
    <main style={{ maxWidth: 1180, margin: "32px auto", padding: "0 20px 80px", color: "#29262a" }}>
      <p style={light}><Link to="/teacher/lessons">← Teacher · Bài học</Link> / HSK 1</p>
      <h1 style={{ fontSize: 30, margin: "14px 0" }}>NEW HSK 1 · Đối chiếu phiên bản an toàn</h1>
      <p><Link to="/teacher/hsk1-release">🚀 Sang trang phát hành bản đã duyệt (V15.7)</Link></p>
      <p style={light}>V15.8 · Đối chiếu học liệu NEW HSK 1 · Bài 1–7. Phiên bản nằm riêng trong database, <strong>chưa ghi đè bài đang xuất bản</strong>.</p>
      <div style={{ ...card, margin: "18px 0", background: "#fff7f0" }}>
        <strong>Quan trọng:</strong> Một số bài đã có lịch sử học viên. Nút "Duyệt bản nháp" chỉ ghi nhận việc Teacher đối chiếu giáo trình; KHÔNG xuất bản, KHÔNG xóa tiến độ và KHÔNG tự thay nội dung đang học.
      </div>
      {error && <div role="alert" style={{ ...card, background: "#fff1f1", color: "#b72d2a", marginBottom: 12 }}>{error}</div>}
      {success && <div role="status" style={{ ...card, background: "#f0fff5", marginBottom: 12 }}>{success}</div>}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
        <h2 style={{ fontSize: 21 }}>Các phiên bản đã lưu</h2>
        <button style={{ ...btn, background: "#394555" }} disabled={loading} onClick={() => void reload()}>Tải lại</button>
      </div>
      {loading && <p>Đang tải…</p>}
      {!loading && !items.length && <div style={card}>Chưa có bản nháp. Chạy <code>scripts\hsk1_version_v156.py --stage</code> với file PDF đã xác minh theo hướng dẫn V15.6.</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 12 }}>
        {items.map(v => (
          <article key={v.id} style={{ ...card, borderColor: detail?.id === v.id ? "#ff574d" : "#e8ded9" }}>
            <strong>Bài {v.lesson_number} · Phiên bản #{v.id}</strong>
            <p style={{ fontSize: 14, margin: "6px 0" }}>{v.lesson_title}</p>
            <p style={light}>PDF trang {v.source_pdf_page_range.join("–")} · {v.candidate_counts.vocabulary} từ · {v.candidate_counts.dialogue_lines} lượt thoại</p>
            <p style={{ fontSize: 13 }}>{v.status === "approved" ? "✅ Teacher đã đối chiếu" : "⏳ Chờ Teacher đối chiếu"}</p>
            {Object.keys(v.learning_history || {}).length > 0 && <p style={{ color: "#a33829", fontSize: 13 }}>🔒 Có lịch sử học viên: {Object.entries(v.learning_history).map(([k,n]) => `${k}: ${n}`).join(", ")}</p>}
            {v.stale && <p style={{ color: "#a33829", fontSize: 13 }}>⚠️ Bài đang dùng đã thay đổi, cần tạo bản nháp mới.</p>}
            <button style={btn} onClick={() => void openItem(v.id)}>Xem đối chiếu đầy đủ</button>
          </article>
        ))}
      </div>
      {detail && <section style={{ marginTop: 28 }}>
        <h2>Bài {detail.lesson_number} · Dữ liệu cũ và bản theo sách</h2>
        <p style={light}>Nguồn: {detail.source_title} · PDF trang {detail.source_pdf_page_range.join("–")}</p>
        <p style={{ ...light, wordBreak: "break-all" }}>SHA-256 của nguồn: {detail.source_pdf_sha256}</p>
        {detail.warnings.map((w, i) => <p key={i} style={{ color: "#9d3c2b", fontSize: 14 }}>⚠ {w}</p>)}
        <div style={{ ...card, marginBottom: 12 }}>
          <h3>Chênh lệch số lượng</h3>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 18 }}>
            {Object.entries(detail.candidate_counts).map(([k,v]) => <div key={k}><strong>{k}</strong><div style={light}>Hiện tại: {detail.current_counts[k] ?? 0}</div><div>Đề xuất: {v}</div></div>)}
          </div>
        </div>
        {["title", "objective", ...rows.map(r => r[0])].map(key => {
          const field = detail.changes[key] as CompareItem | undefined;
          if (!field) return null;
          const heading = rows.find(r => r[0] === key)?.[1] ?? (key === "title" ? "Tên bài" : "Mục tiêu học tập");
          return <div key={key} style={{ ...card, marginBottom: 12 }}>
            <h3 style={{ marginTop: 0 }}>{heading}</h3>
            {field.note && <p style={{ color: "#9d3c2b" }}>{field.note}</p>}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 12 }}>
              <div><strong style={light}>TRONG DATABASE HIỆN TẠI</strong><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 13, background: "#f7f4f2", padding: 12, borderRadius: 12 }}>{show(field.old)}</pre></div>
              <div><strong style={light}>BẢN ĐỐI CHIẾU GIÁO TRÌNH</strong><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 13, background: "#fff6ef", padding: 12, borderRadius: 12 }}>{show(field.new)}</pre></div>
            </div>
          </div>;
        })}
        {detail.status === "staged" && <section style={{ ...card, borderColor: "#ffb3aa" }}>
          <h3>Teacher xác nhận đối chiếu bản nháp</h3>
          {["Tôi đã đối chiếu các trang nguồn PDF ghi trong từng mục.",
            "Tôi đã đối chiếu chữ Hán, Pinyin và nghĩa Việt; không đánh dấu những chỗ chưa chắc là đúng sách.",
            "Tôi hiểu bài tập/đáp án cũ không được mặc nhiên coi là của giáo trình.",
            "Tôi hiểu thao tác này không thay thế, không xuất bản và không ảnh hưởng tiến độ học viên."].map((c,i) =>
              <label key={i} style={{ display: "block", marginBottom: 12, lineHeight: 1.5 }}>
                <input type="checkbox" style={{ marginRight: 8 }} checked={checks[i]} onChange={e => setChecks(a => a.map((x,j) => j===i ? e.target.checked : x))}/>{c}
              </label>)}
          <button style={{ ...btn, opacity: checks.every(Boolean) && !detail.stale && detail.source_verified && !working ? 1 : .45 }} disabled={!checks.every(Boolean) || detail.stale || !detail.source_verified || working} onClick={() => void approve()}>{working ? "Đang lưu…" : "Duyệt phiên bản đã đối chiếu (KHÔNG xuất bản)"}</button>
        </section>}
        {detail.status === "approved" && <div style={{ ...card, background: "#f0fff5" }}>✅ Đã ghi nhận Teacher đối chiếu. Bài học hiện tại vẫn nguyên vẹn; chuyển nội dung lên phiên bản học viên sẽ cần bước phát hành có kiểm thử và nguồn đáp án riêng.</div>}
      </section>}
    </main>
  );
}
