import { useState, type FormEvent } from "react";
import { apiRequest } from "../services/api";

export type CreatedCourseItem = {
  id: number;
  code: string;
  title: string;
  description?: string | null;
  level: string;
  total_lessons: number;
  is_active: boolean;
};

type Props = {
  open: boolean;
  onClose: () => void;
  onCreated: (course: CreatedCourseItem) => void;
};

const QUICK_PRESETS = [
  {
    label: "📘 HSK 2",
    category: "hsk" as const,
    title: "HSK 2 — Giáo trình chuẩn",
    code: "HSK2_2026",
    level: "HSK2",
    totalLessons: "15",
    description: "Lộ trình HSK 2 chuẩn gồm từ vựng, hội thoại, ngữ pháp và luyện tập.",
  },
  {
    label: "📗 HSK 3",
    category: "hsk" as const,
    title: "HSK 3 — Giáo trình chuẩn",
    code: "HSK3_2026",
    level: "HSK3",
    totalLessons: "20",
    description: "Lộ trình HSK 3 giao tiếp trung cấp và luyện đọc hiểu.",
  },
  {
    label: "📙 HSK 4",
    category: "hsk" as const,
    title: "HSK 4 — Giáo trình chuẩn",
    code: "HSK4_2026",
    level: "HSK4",
    totalLessons: "20",
    description: "Lộ trình HSK 4 nâng cao ngữ pháp và diễn đạt thực tế.",
  },
  {
    label: "🎯 Chủ đề mới",
    category: "topic" as const,
    title: "Chủ đề — Tiếng Trung Công nghệ thông tin",
    code: "",
    level: "CHU_DE",
    totalLessons: "10",
    description: "Giao tiếp và từ vựng chuyên ngành theo tình huống thực tế.",
  },
];

export default function TeacherCreateCourseModal({ open, onClose, onCreated }: Props) {
  const [category, setCategory] = useState<"hsk" | "topic">("topic");
  const [title, setTitle] = useState("");
  const [code, setCode] = useState("");
  const [level, setLevel] = useState("CHU_DE");
  const [totalLessons, setTotalLessons] = useState("10");
  const [description, setDescription] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

  const applyPreset = (p: (typeof QUICK_PRESETS)[number]) => {
    setCategory(p.category);
    setTitle(p.title);
    setCode(p.code);
    setLevel(p.level);
    setTotalLessons(p.totalLessons);
    setDescription(p.description);
    setError("");
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    setError("");
    try {
      const created = (await apiRequest("/teacher/courses", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          code: code.trim() || null,
          category,
          level: level.trim() || (category === "hsk" ? "HSK2" : "CHU_DE"),
          description: description.trim() || null,
          total_lessons: Math.max(1, Math.min(100, Number(totalLessons) || 10)),
          is_active: isActive,
        }),
      })) as CreatedCourseItem;

      onCreated(created);
      setTitle("");
      setCode("");
      setDescription("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tạo khóa học / chủ đề mới.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="tla-modal-backdrop" role="presentation" onClick={onClose}>
      <section
        className="tla-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tla-create-course-title"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 620 }}
      >
        <header className="tla-modal-header">
          <div>
            <span className="tla-modal-eyebrow">MỞ RỘNG CHƯƠNG TRÌNH · KHÓA HỌC &amp; CHỦ ĐỀ</span>
            <h2 id="tla-create-course-title">Tạo khóa học / Chủ đề mới</h2>
          </div>
          <button type="button" className="tla-modal-close" onClick={onClose} aria-label="Đóng">
            ✕
          </button>
        </header>

        <div style={{ padding: "0 24px 10px", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ fontSize: 12, fontWeight: 750, color: "#78716c" }}>Mẫu nhanh:</span>
          {QUICK_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => applyPreset(p)}
              style={{
                border: "1px solid #eadad0",
                background: "#fff6f1",
                color: "#c83e31",
                borderRadius: 999,
                padding: "5px 11px",
                fontSize: 12,
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="tla-modal-error" role="alert">
            {error}
          </div>
        )}

        <form className="tla-modal-form" onSubmit={handleSubmit}>
          <div className="tla-form-row">
            <label className="tla-form-field">
              <span>Loại khóa học *</span>
              <select
                value={category}
                onChange={(e) => {
                  const next = e.target.value as "hsk" | "topic";
                  setCategory(next);
                  if (next === "hsk" && level === "CHU_DE") setLevel("HSK2");
                  if (next === "topic" && level.startsWith("HSK")) setLevel("CHU_DE");
                }}
              >
                <option value="hsk">📚 Giáo trình HSK (HSK 2, HSK 3, HSK 4...)</option>
                <option value="topic">🎯 Chủ đề chuyên ngành / Giao tiếp</option>
              </select>
            </label>

            <label className="tla-form-field">
              <span>Trình độ / Nhãn</span>
              <input
                value={level}
                maxLength={20}
                onChange={(e) => setLevel(e.target.value)}
                placeholder="VD: HSK2, HSK3, CHU_DE..."
              />
            </label>
          </div>

          <label className="tla-form-field">
            <span>Tên khóa học / chủ đề *</span>
            <input
              value={title}
              maxLength={150}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: HSK 2 — Giáo trình chuẩn hoặc Chủ đề — Phỏng vấn xin việc"
              required
            />
          </label>

          <div className="tla-form-row">
            <label className="tla-form-field tla-field-grow">
              <span>Mã khóa (tùy chọn — để trống tự sinh)</span>
              <input
                value={code}
                maxLength={20}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="VD: HSK2_2026 hoặc CD_IT_26"
              />
            </label>

            <label className="tla-form-field tla-field-short">
              <span>Số bài dự kiến</span>
              <input
                type="number"
                min={1}
                max={100}
                value={totalLessons}
                onChange={(e) => setTotalLessons(e.target.value)}
              />
            </label>
          </div>

          <label className="tla-form-field">
            <span>Mô tả ngắn</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mô tả mục tiêu học tập của khóa học hoặc chủ đề này..."
            />
          </label>

          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: "#44403c", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              style={{ accentColor: "#c83e31" }}
            />
            <span>Kích hoạt khóa học ngay (học viên sẽ thấy trong Thư viện khi có bài đã xuất bản)</span>
          </label>

          <div className="tla-modal-footer">
            <button type="button" className="tla-btn-secondary" onClick={onClose} disabled={saving}>
              Hủy
            </button>
            <button type="submit" className="tla-btn-primary" disabled={saving || !title.trim()}>
              {saving ? "Đang tạo..." : "✓ Tạo khóa học / chủ đề"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
