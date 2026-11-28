import { useEffect, useState } from "react";
import { apiRequest } from "../services/api";
import "./TeacherDraftImportPanel.css";

type Item = {
  key: string;
  kind: "vocabulary" | "proper_noun" | "supplement" | "dialogue" | "grammar" | "exercise";
  pdf_page: number;
  title: string;
  decision: "add" | "skip" | "needs_review" | "not_supported" | "excluded";
  reason: string;
};
type Preview = {
  lesson_id: number;
  lesson_title: string;
  preview_token: string;
  items: Item[];
  can_import: boolean;
  counts: { add: number; skip: number; needs_review: number; not_supported: number; excluded: number };
  notice: string;
};
type ImportResult = {
  status: string;
  lesson_id: number;
  message: string;
  summary: { added: Array<{ kind: string; record_id: number }>; counts: Preview["counts"] };
};

const TYPE_NAMES: Record<Item["kind"], string> = {
  vocabulary: "Từ mới", proper_noun: "Danh từ riêng", supplement: "Bổ trợ", dialogue: "Hội thoại", grammar: "Ngữ pháp", exercise: "Bài tập",
};
const STATE_NAMES: Record<Item["decision"], string> = {
  add: "Sẽ thêm", skip: "Bỏ qua vì trùng",
  needs_review: "Cần kiểm tra", not_supported: "Chưa hỗ trợ nhập", excluded: "Không nhập chính thức",
};
const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Có lỗi khi kiểm tra bản nháp.";

export default function TeacherDraftImportPanel({
  materialId, draftId, draftStatus, unsaved, onImported,
}: {
  materialId: number;
  draftId: number;
  draftStatus: string;
  unsaved: boolean;
  onImported: () => Promise<void>;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [checked, setChecked] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);

  useEffect(() => {
    setPreview(null);
    setResult(null);
    setChecked(false);
    setSelectedKeys([]);
    setError("");
  }, [materialId, draftId, draftStatus]);

  const viewPlan = async () => {
    if (unsaved || busy || draftStatus !== "draft") return;
    setBusy(true);
    setError("");
    setChecked(false);
    setSelectedKeys([]);
    try {
      const data = await apiRequest(
        `/teacher/materials/${materialId}/drafts/${draftId}/import-preview`
      ) as Preview;
      setPreview(data);
    } catch (err) {
      setError(errorMessage(err));
      setPreview(null);
    } finally {
      setBusy(false);
    }
  };

  const importApproved = async () => {
    if (!preview?.can_import || !checked || selectedKeys.length === 0 || unsaved || busy || draftStatus !== "draft") return;
    if (!window.confirm(
      "Xác nhận Teacher đã đối chiếu trang PDF và chỉ NHẬP NHỮNG MỤC MỚI HỢP LỆ vào bài CHƯA xuất bản? Dữ liệu cũ sẽ được giữ nguyên."
    )) return;
    setBusy(true);
    setError("");
    try {
      const saved = await apiRequest(
        `/teacher/materials/${materialId}/drafts/${draftId}/import`,
        {
          method: "POST",
          body: JSON.stringify({
            preview_token: preview.preview_token,
            confirm: true,
            verified_pdf: true,
            selected_keys: selectedKeys,
          }),
        }
      ) as ImportResult;
      setResult(saved);
      setPreview(null);
      setChecked(false);
      setSelectedKeys([]);
      await onImported();
    } catch (err) {
      setError(errorMessage(err));
      setPreview(null); // An import preview can become stale: always reload.
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="teacher-import-panel" aria-label="Duyệt và nhập học liệu">
      <h3>5. Teacher kiểm duyệt và nhập vào bài học (V4.1)</h3>
      <p>
        Chỉ <strong>Teacher</strong> xác nhận được thao tác này. Hệ thống sẽ thêm các mục chưa có
        vào <strong>bài học chưa xuất bản</strong>. Không ghi đè mục cũ, không tự xuất bản.
      </p>
      {draftStatus !== "draft" ? (
        <p className="teacher-import-info" role="status">
          Bản nháp này đã được xử lý (trạng thái: <strong>{draftStatus}</strong>).
          Để kiểm tra dữ liệu bài học, mở trang quản lý bài của Teacher.
        </p>
      ) : (
        <>
          {unsaved && <p className="teacher-import-warning" role="alert">
            Bản nháp có chỉnh sửa chưa lưu. Hãy nhấn <strong>Lưu bản nháp</strong> trước khi xem kế hoạch nhập.
          </p>}
          <button type="button" className="teacher-import-button" disabled={unsaved || busy}
            onClick={() => void viewPlan()}>
            {busy ? "Đang kiểm tra..." : preview ? "Làm mới kế hoạch nhập" : "Xem trước mục sẽ nhập / mục trùng"}
          </button>
          {preview && (
            <div className="teacher-import-preview">
              <p><strong>Đích:</strong> {preview.lesson_title} (ID {preview.lesson_id})</p>
              <div className="teacher-import-stats">
                <span>Sẽ thêm: <strong>{preview.counts.add}</strong></span>
                <span>Đã trùng: <strong>{preview.counts.skip}</strong></span>
                <span>Cần kiểm tra: <strong>{preview.counts.needs_review}</strong></span>
                <span>Chưa hỗ trợ: <strong>{preview.counts.not_supported}</strong></span>
                <span>Chỉ bổ trợ: <strong>{preview.counts.excluded}</strong></span>
              </div>
              <div className="teacher-import-list">
                {preview.items.length === 0 && <p>Bản nháp chưa có mục có thể nhập.</p>}
                {preview.items.map((item) => (
                  <div className="teacher-import-item" key={item.key}>
                    <div className="teacher-import-item-top">
                      <strong>
                        {item.decision === "add" && (
                          <input
                            type="checkbox"
                            aria-label={`Chọn nhập ${TYPE_NAMES[item.kind]} ${item.title}`}
                            checked={selectedKeys.includes(item.key)}
                            onChange={(e) => setSelectedKeys((keys) => e.target.checked
                              ? [...keys, item.key] : keys.filter((key) => key !== item.key))}
                          />
                        )}
                        {TYPE_NAMES[item.kind]} · {item.title}
                      </strong>
                      <span className={`teacher-import-state teacher-import-${item.decision}`}>
                        {STATE_NAMES[item.decision]}
                      </span>
                    </div>
                    <small>Trang PDF {item.pdf_page} · {item.reason}</small>
                  </div>
                ))}
              </div>
              <p className="teacher-import-info">
                Các mục <strong>Danh từ riêng</strong> sẽ lưu ở bảng riêng sau khi Teacher xác nhận,
                không bị tính vào danh sách từ mới chính thức. Mục <strong>Nội dung bổ trợ</strong> chỉ giữ trong bản nháp.
              </p>
              <p className="teacher-import-info">
                Teacher hãy đánh dấu riêng từng mục <strong>"Sẽ thêm"</strong> sau khi kiểm tra.
                Mặc định không chọn mục nào. Các mục không được chọn sẽ không được nhập
                và sau khi xác nhận, bản nháp này sẽ khóa để tránh nhập trùng.
              </p>
              <p className="teacher-import-warning">
                Các mục thiếu dữ liệu, trùng nội dung hoặc bài tập thiếu đáp án có cấu trúc
                được <strong>giữ trong bản nháp</strong> để Teacher xem lại. Không nhập vào bài chính thức.
              </p>
              <label className="teacher-import-consent">
                <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)}/>
                Tôi đã đối chiếu từng mục với PDF gốc và đồng ý nhập các mục được đánh dấu "Sẽ thêm".
              </label>
              <button type="button" className="teacher-import-confirm"
                disabled={busy || unsaved || !checked || !preview.can_import || selectedKeys.length === 0}
                onClick={() => void importApproved()}>
                {busy ? "Đang xử lý..." : "Teacher xác nhận nhập {selectedKeys.length} mục đã chọn vào bài CHƯA xuất bản"}
              </button>
              {!preview.can_import && <p className="teacher-import-info">
                Không có mục mới hợp lệ. Bài học và dữ liệu hiện có được giữ nguyên.
              </p>}
            </div>
          )}
        </>
      )}
      {error && <p className="teacher-import-error" role="alert">{error}</p>}
      {result && <p className="teacher-import-success" role="status">
        {result.message} Đã thêm {result.summary.added.length} mục mới. Bài vẫn chưa xuất bản.
      </p>}
    </section>
  );
}
