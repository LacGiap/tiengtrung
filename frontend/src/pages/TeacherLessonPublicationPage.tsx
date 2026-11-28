import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { apiRequest } from "../services/api";
import "./TeacherLessonPublicationPage.css";

type Check = { key: string; label: string; ok: boolean; detail: string };
type Review = {
  lesson_id: number;
  course_id: number;
  course_code: string;
  review_mode: "editorial" | "textbook_pdf";
  grammar_required?: boolean;
  lesson_title: string;
  lesson_number: number;
  lesson_is_published: boolean;
  course_is_active: boolean;
  counts: Record<string, number>;
  checks: Check[];
  can_publish: boolean;
  review_token: string;
  course_notice: string;
  publication: { published_by_id: number; published_at: string | null } | null;
};
type Choice = "confirmed_all_book_pages" | "confirmed_hanzi_pinyin_vi" | "confirmed_activities" | "confirm_publish";
const confirmations: {key: Choice; text: string}[] = [
  {key: "confirmed_all_book_pages", text: "Tôi đã đối chiếu toàn bộ phần của bài này với các trang PDF nguồn."},
  {key: "confirmed_hanzi_pinyin_vi", text: "Tôi đã kiểm tra chữ Hán, Pinyin, nghĩa tiếng Việt và danh từ riêng."},
  {key: "confirmed_activities", text: "Tôi đã kiểm tra bài khóa, ngữ pháp, bài luyện và đáp án."},
  {key: "confirm_publish", text: "Tôi là Teacher và chủ động quyết định xuất bản bài học này."},
];
const initialConfirmed: Record<Choice, boolean> = {
  confirmed_all_book_pages: false,
  confirmed_hanzi_pinyin_vi: false,
  confirmed_activities: false,
  confirm_publish: false,
};

export default function TeacherLessonPublicationPage() {
  const navigate = useNavigate();
  const { lessonId } = useParams();
  const id = Number(lessonId);
  const [review, setReview] = useState<Review | null>(null);
  const [confirmationsState, setConfirmationsState] = useState(initialConfirmed);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadReview = useCallback(async () => {
    if (!Number.isInteger(id) || id <= 0) { setError("Mã bài học không hợp lệ."); setLoading(false); return; }
    setLoading(true);
    setError("");
    try {
      const data = (await apiRequest(`/teacher/lessons/${id}/publication-review`)) as Review;
      setReview(data);
      setConfirmationsState({...initialConfirmed});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được kết quả kiểm tra xuất bản.");
    } finally { setLoading(false); }
  }, [id]);

  useEffect(() => { void loadReview(); }, [loadReview]);

  const allConfirmed = confirmations.every(item => confirmationsState[item.key]);
  const mayPublish = Boolean(review?.can_publish && !review.lesson_is_published && allConfirmed && !saving);
  const publish = async () => {
    if (!review || !mayPublish) return;
    const accepted = window.confirm(
      `XUẤT BẢN BÀI ${review.lesson_number}: ${review.lesson_title}?\n\n` +
      "Học viên có thể truy cập khi khóa học được kích hoạt. " +
      "Sau khi xuất bản, các API Teacher cũ sẽ chặn chỉnh sửa trực tiếp."
    );
    if (!accepted) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const result = await apiRequest(`/teacher/lessons/${id}/publish`, {
        method: "POST",
        body: JSON.stringify({review_token: review.review_token, ...confirmationsState}),
      }) as { message: string };
      setNotice(result.message);
      await loadReview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xuất bản. Hãy làm mới bảng kiểm tra.");
    } finally { setSaving(false); }
  };

  return <main className="teacher-publish-page">
    <header className="teacher-publish-header">
      <div>
        <p className="teacher-publish-kicker">TEACHER CENTER / KIỂM DUYỆT BÀI HỌC</p>
        <h1>Kiểm tra toàn bài &amp; xuất bản</h1>
        <p>Chỉ Teacher kiểm duyệt và quyết định xuất bản. Gemini không có quyền xuất bản.</p>
      </div>
      <button className="teacher-publish-subtle" onClick={() => navigate("/teacher/lessons")}>← Danh sách bài học</button>
    </header>

    {loading && <p role="status">Đang kiểm tra dữ liệu bài học...</p>}
    {error && <p className="teacher-publish-error" role="alert">{error}</p>}
    {notice && <p className="teacher-publish-success" role="status">{notice}</p>}

    {!loading && review && <>
      <section className="teacher-publish-card">
        <div className="teacher-publish-title">
          <div><h2>Bài {review.lesson_number}: {review.lesson_title}</h2>
            <p>Khóa học: {review.course_code} · ID bài: {review.lesson_id}</p></div>
          <span className={review.lesson_is_published ? "teacher-publish-pill done" : "teacher-publish-pill"}>
            {review.lesson_is_published ? "Đã xuất bản" : "Chưa xuất bản"}
          </span>
        </div>
        <p className="teacher-publish-notice">{review.course_notice}</p>
        <div className="teacher-publish-stats">
          <div><strong>{review.counts.vocabulary}</strong><span>Từ vựng</span></div>
          <div><strong>{review.counts.proper_nouns}</strong><span>Danh từ riêng</span></div>
          <div><strong>{review.counts.dialogue_lines}</strong><span>Câu hội thoại</span></div>
          <div><strong>{review.counts.grammar_points}</strong><span>{review.grammar_required === false ? "Ngữ pháp (không bắt buộc)" : "Ngữ pháp"}</span></div>
          <div><strong>{review.counts.exercises}</strong><span>Bài tập</span></div>
        </div>
      </section>
      <section className="teacher-publish-card">
        <div className="teacher-publish-title"><h2>1. Kiểm tra điều kiện xuất bản</h2>
          <button className="teacher-publish-subtle" onClick={() => void loadReview()}>Làm mới kết quả</button></div>
        <p>Hệ thống đối chiếu trực tiếp với dữ liệu chính thức trong PostgreSQL, không lấy bản nháp AI chưa nhập.</p>
        <div className="teacher-publish-checklist">
          {review.checks.map(c => <div className="teacher-publish-check" key={c.key}>
            <span aria-label={c.ok ? "Đạt" : "Chưa đạt"} className={c.ok ? "teacher-publish-icon ok" : "teacher-publish-icon nope"}>{c.ok ? "✓" : "!"}</span>
            <div><strong>{c.label}</strong><p>{c.detail}</p></div>
            <span className={c.ok ? "teacher-publish-text-ok" : "teacher-publish-text-nope"}>{c.ok ? "Đạt" : "Cần bổ sung"}</span>
          </div>)}
        </div>
        {!review.can_publish && !review.lesson_is_published && <p className="teacher-publish-notice">
          Bài còn mục chưa đạt. Teacher hãy sửa nội dung ở trang Quản lý bài học hoặc nhập bản nháp đã kiểm duyệt, rồi quay lại làm mới.
        </p>}
        <div className="teacher-publish-actions">
          <button className="teacher-publish-subtle" onClick={() => navigate(`/teacher/lessons/${id}`)}>Chỉnh sửa bài học</button>
          {review.review_mode === "textbook_pdf" && <button className="teacher-publish-subtle" onClick={() => navigate("/teacher/materials", {state: {courseId: review.course_id, lessonId: review.lesson_id}})}>Quản lý PDF nguồn</button>}
        </div>
      </section>
      <section className="teacher-publish-card">
        <h2>2. Giáo viên xác nhận đã đối chiếu</h2>
        <p>{review.grammar_required === false
          ? "Bài giao tiếp theo chủ đề: kiểm tra chữ Hán, Pinyin, nghĩa Việt, cụm từ, hội thoại, bài luyện và đáp án. Không bắt buộc có điểm ngữ pháp."
          : review.review_mode === "editorial"
            ? "Bài HSK tự biên soạn: kiểm tra Pinyin, ngữ pháp và đáp án; không yêu cầu PDF giáo trình nếu không có."
            : "Bài từ PDF: phải kiểm tra đầy đủ các trang liên quan trong giáo trình, không chỉ một trang."}</p>
        <div className="teacher-publish-confirmations">
          {confirmations.map(item => <label key={item.key}>
            <input type="checkbox" checked={confirmationsState[item.key]} disabled={!review.can_publish || saving || review.lesson_is_published}
              onChange={event => setConfirmationsState(old => ({...old,[item.key]:event.target.checked}))}/>
            <span>{item.key === "confirmed_all_book_pages" && review.review_mode === "editorial"
              ? "Tôi đã đọc, đối chiếu và tự chịu trách nhiệm kiểm duyệt học liệu tự biên soạn; đây KHÔNG phải nội dung trích từ PDF chính thức."
              : item.key === "confirmed_activities" && review.grammar_required === false
                ? "Tôi đã kiểm tra cụm từ, hội thoại, câu nghe–nói, bài luyện và đáp án; bài giao tiếp không bắt buộc có ngữ pháp."
                : item.text}</span>
          </label>)}
        </div>
        <button className="teacher-publish-danger" disabled={!mayPublish} onClick={() => void publish()}>
          {saving ? "Đang xuất bản..." : review.lesson_is_published ? "Bài đã xuất bản" : "Teacher xác nhận xuất bản bài học"}
        </button>
        <p className="teacher-publish-footnote">Không kích hoạt khóa học tự động. Bài tự biên soạn phải được Teacher kiểm duyệt riêng và không được ghi là giáo trình chính thức.</p>
      </section>
    </>}
  </main>;
}
