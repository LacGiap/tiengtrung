import { Link, useParams } from "react-router-dom";
import LessonDialogues from "../components/LessonDialogues";

export default function NewHSKPreviewPage() {
  const { lessonId } = useParams<{ lessonId: string }>();
  const numericId = Number(lessonId);

  return (
    <main style={{ minHeight: "100vh", padding: "28px 16px", background: "#f3f7fb" }}>
      <div style={{ maxWidth: 980, margin: "0 auto" }}>
        <Link to="/teacher/lessons" style={{ color: "#326cb0", fontWeight: 600 }}>
          ← Quay lại trang quản lý bài học
        </Link>
        <h1 style={{ margin: "20px 0 8px", fontSize: 26 }}>
          Xem trước bài khóa NEW HSK1
        </h1>
        <p style={{ margin: 0, color: "#576a80" }}>
          Chế độ thử nghiệm dành cho Teacher/Admin. Bài học chưa xuất bản.
        </p>
        <LessonDialogues lessonId={numericId} />
      </div>
    </main>
  );
}
