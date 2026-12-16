import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { API_URL, apiRequest } from "../services/api";
import TeacherAppLayout from "../components/TeacherAppLayout";
import TeacherExerciseEditorForm, { type ExerciseDraftPayload } from "../components/TeacherExerciseEditorForm";
import TeacherQuestExtractorModal from "../components/TeacherQuestExtractorModal";
import { EXERCISE_TYPE_META } from "../components/InteractiveExerciseCard";
import "./TeacherLessonDetailPage.css";

type LessonInfo = {
  id: number;
  course_id: number;
  lesson_number: number;
  title: string;
  objective: string | null;
  is_published?: boolean;
};

type VocabularyItem = {
  id: number;
  hanzi: string;
  pinyin: string;
  meaning_vi: string;
  order_index: number;
};

type GrammarItem = {
  id: number;
  title: string;
  structure: string | null;
  explanation_vi: string;
  order_index: number;
};

type ExerciseItem = {
  id: number;
  exercise_type: string;
  question: string;
  options: string[];
  correct_answer: string;
  explanation_vi: string | null;
  order_index: number;
};

type TeacherLine = {
  id: number;
  speaker: string | null;
  hanzi: string;
  pinyin: string;
  meaning_vi: string;
};

type TeacherSection = {
  id: number;
  title: string | null;
  section_type: string;
  source_type: string;
  image_url?: string | null;
  lines: TeacherLine[];
};

type LessonDetailResponse = {
  lesson_sections?: TeacherSection[];
  lesson: LessonInfo;
  vocabularies: VocabularyItem[];
  grammar_points: GrammarItem[];
  exercises: ExerciseItem[];
};

type LessonUpdateResponse = {
  message: string;
  lesson: LessonInfo;
};

type VocabularyResponse = {
  message: string;
  vocabulary: VocabularyItem;
};

type GrammarResponse = {
  message: string;
  grammar_point: GrammarItem;
};

type ExerciseResponse = {
  message: string;
  exercise: ExerciseItem;
};

function resolveSectionImageUrl(imageUrl?: string | null): string | null {
  if (!imageUrl) return null;
  if (imageUrl.startsWith("http://") || imageUrl.startsWith("https://")) return imageUrl;
  return `${API_URL}${imageUrl}`;
}

function EditableSectionLine({line, onSaved, onDeleted}: {
  line: TeacherLine;
  onSaved: (updated: TeacherLine) => void;
  onDeleted: (lineId: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [speaker, setSpeaker] = useState(line.speaker || "");
  const [hanzi, setHanzi] = useState(line.hanzi);
  const [pinyin, setPinyin] = useState(line.pinyin);
  const [meaning, setMeaning] = useState(line.meaning_vi);

  useEffect(() => {
    setSpeaker(line.speaker || "");
    setHanzi(line.hanzi);
    setPinyin(line.pinyin);
    setMeaning(line.meaning_vi);
  }, [line]);

  const save = async () => {
    if (!hanzi.trim() || !pinyin.trim() || !meaning.trim()) {
      setError("Phải có chữ Hán, Pinyin và nghĩa tiếng Việt."); return;
    }
    setSaving(true); setError("");
    try {
      const result = await apiRequest(`/teacher/lesson-section-lines/${line.id}`, {
        method: "PUT",
        body: JSON.stringify({speaker: speaker.trim() || null, hanzi: hanzi.trim(),
          pinyin: pinyin.trim(), meaning_vi: meaning.trim()}),
      }) as { line: TeacherLine; message: string };
      onSaved(result.line);
      setEditing(false);
    } catch (err) { setError(err instanceof Error ? err.message : "Không lưu được dòng bài khóa."); }
    finally { setSaving(false); }
  };
  const remove = async () => {
    if (!window.confirm(`Xóa câu "${line.hanzi}" khỏi bài khóa?`)) return;
    setSaving(true); setError("");
    try {
      await apiRequest(`/teacher/lesson-section-lines/${line.id}`, { method: "DELETE" });
      onDeleted(line.id);
    } catch (err) { setError(err instanceof Error ? err.message : "Không xóa được câu bài khóa."); }
    finally { setSaving(false); }
  };
  return <div className="editorial-line">
    {!editing ? <div className="editorial-line-view">
      <div className="editorial-line-content">
        <div><strong>{line.speaker ? `${line.speaker} ` : ""}{line.hanzi}</strong></div>
        <div className={line.pinyin ? "pinyin" : "pinyin missing-pinyin"}>
          {line.pinyin || "Pinyin chưa có — cần Giảng viên bổ sung"}
        </div>
        <div className="editorial-line-meaning">{line.meaning_vi}</div>
      </div>
      <div className="editorial-line-actions">
        <button type="button" className="editorial-edit-line"
          onClick={() => { setEditing(true); setError(""); }}>✏️ Sửa</button>
        <button type="button" className="editorial-edit-line danger"
          disabled={saving}
          onClick={() => void remove()}>🗑️ Xóa</button>
      </div>
    </div> : <div className="editorial-line-form">
      <label>Nhân vật (nếu có)<input value={speaker} onChange={e => setSpeaker(e.target.value)} /></label>
      <label>Chữ Hán<textarea value={hanzi} onChange={e => setHanzi(e.target.value)} rows={2}/></label>
      <label>Pinyin<textarea value={pinyin} onChange={e => setPinyin(e.target.value)} rows={2}/></label>
      <label>Nghĩa tiếng Việt<textarea value={meaning} onChange={e => setMeaning(e.target.value)} rows={2}/></label>
      {error && <p className="editorial-line-error" role="alert">{error}</p>}
      <div className="editorial-line-buttons">
        <button type="button" disabled={saving} onClick={() => void save()}>
          {saving ? "Đang lưu..." : "Lưu dòng bài khóa"}
        </button>
        <button type="button" disabled={saving} onClick={() => {
          setEditing(false); setError(""); setSpeaker(line.speaker || "");
          setHanzi(line.hanzi); setPinyin(line.pinyin); setMeaning(line.meaning_vi);
        }}>Hủy</button>
      </div>
    </div>}
  </div>;
}

export default function TeacherLessonDetailPage() {
  const navigate = useNavigate();
  const { lessonId } = useParams();

  const [data, setData] =
    useState<LessonDetailResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [title, setTitle] = useState("");
  const [objective, setObjective] = useState("");

  const [editingVocabularyId, setEditingVocabularyId] =
    useState<number | null>(null);
  const [vocabularySaving, setVocabularySaving] = useState(false);
  const [vocabularyMessage, setVocabularyMessage] = useState("");
  const [draftHanzi, setDraftHanzi] = useState("");
  const [draftPinyin, setDraftPinyin] = useState("");
  const [draftMeaningVi, setDraftMeaningVi] = useState("");
  const [showAddVocabulary, setShowAddVocabulary] = useState(false);
  const [newHanzi, setNewHanzi] = useState("");
  const [newPinyin, setNewPinyin] = useState("");
  const [newMeaningVi, setNewMeaningVi] = useState("");

  const [editingGrammarId, setEditingGrammarId] =
    useState<number | null>(null);
  const [grammarSaving, setGrammarSaving] = useState(false);
  const [grammarMessage, setGrammarMessage] = useState("");
  const [draftGrammarTitle, setDraftGrammarTitle] = useState("");
  const [draftGrammarStructure, setDraftGrammarStructure] = useState("");
  const [draftGrammarExplanation, setDraftGrammarExplanation] =
    useState("");
  const [showAddGrammar, setShowAddGrammar] = useState(false);
  const [newGrammarTitle, setNewGrammarTitle] = useState("");
  const [newGrammarStructure, setNewGrammarStructure] = useState("");
  const [newGrammarExplanation, setNewGrammarExplanation] =
    useState("");

  const [showAddExercise, setShowAddExercise] = useState(false);
  const [showQuestExtractor, setShowQuestExtractor] = useState(false);
  const [editingExerciseId, setEditingExerciseId] =
    useState<number | null>(null);
  const [exerciseSaving, setExerciseSaving] = useState(false);
  const [exerciseMessage, setExerciseMessage] = useState("");
  const [imageUrlSectionId, setImageUrlSectionId] = useState<number | null>(null);
  const [draftImageUrl, setDraftImageUrl] = useState("");
  const [uploadingImageSectionId, setUploadingImageSectionId] = useState<number | null>(null);

  // Lesson Sections (Bài khóa: Hội thoại & Bài đọc) states
  const [showAddSection, setShowAddSection] = useState(false);
  const [newSectionType, setNewSectionType] = useState<"dialogue" | "reading">("dialogue");
  const [newSectionTitle, setNewSectionTitle] = useState("");
  const [newSectionSpeaker, setNewSectionSpeaker] = useState("");
  const [newSectionHanzi, setNewSectionHanzi] = useState("");
  const [newSectionPinyin, setNewSectionPinyin] = useState("");
  const [newSectionMeaning, setNewSectionMeaning] = useState("");
  const [sectionSaving, setSectionSaving] = useState(false);
  const [sectionMessage, setSectionMessage] = useState("");
  const [addingLineToSectionId, setAddingLineToSectionId] = useState<number | null>(null);
  const [newLineSpeaker, setNewLineSpeaker] = useState("");
  const [newLineHanzi, setNewLineHanzi] = useState("");
  const [newLinePinyin, setNewLinePinyin] = useState("");
  const [newLineMeaning, setNewLineMeaning] = useState("");

  useEffect(() => {
    const loadLesson = async () => {
      if (!lessonId) {
        setError("Không xác định được bài học.");
        setLoading(false);
        return;
      }

      try {
        setLoading(true);

        const result = (await apiRequest(
          `/teacher/lessons/${lessonId}`
        )) as LessonDetailResponse;

        setData({
          ...result,
          vocabularies: result.vocabularies ?? [],
          grammar_points: result.grammar_points ?? [],
          exercises: result.exercises ?? [],
          lesson_sections: result.lesson_sections ?? [],
        });
        setTitle(result.lesson.title);
        setObjective(result.lesson.objective || "");
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Không thể tải bài học."
        );
      } finally {
        setLoading(false);
      }
    };

    loadLesson();
  }, [lessonId]);

  const handleSaveLesson = async () => {
    if (!lessonId || !data) return;

    if (!title.trim()) {
      setSaveMessage("Tên bài học không được để trống.");
      return;
    }

    try {
      setSaving(true);

      const result = (await apiRequest(
        `/teacher/lessons/${lessonId}`,
        {
          method: "PUT",
          body: JSON.stringify({
            title: title.trim(),
            objective: objective.trim() || null,
          }),
        }
      )) as LessonUpdateResponse;

      setData({
        ...data,
        lesson: result.lesson,
      });

      setEditing(false);
      setSaveMessage("Đã lưu thay đổi.");
    } catch (err) {
      setSaveMessage(
        err instanceof Error
          ? err.message
          : "Không thể lưu bài học."
      );
    } finally {
      setSaving(false);
    }
  };

  const addLessonSection = async () => {
    if (!lessonId || !data || sectionSaving) return;
    const hasFirstLine = Boolean(newSectionHanzi.trim() || newSectionPinyin.trim() || newSectionMeaning.trim());
    if (hasFirstLine && (!newSectionHanzi.trim() || !newSectionPinyin.trim() || !newSectionMeaning.trim())) {
      setSectionMessage("Nếu nhập câu đầu tiên, hãy điền đủ Chữ Hán, Pinyin và Nghĩa tiếng Việt.");
      return;
    }
    setSectionSaving(true);
    setSectionMessage("");
    try {
      const payload: Record<string, unknown> = {
        section_type: newSectionType,
        title: newSectionTitle.trim() || null,
      };
      if (hasFirstLine) {
        payload.first_line = {
          speaker: newSectionSpeaker.trim() || null,
          hanzi: newSectionHanzi.trim(),
          pinyin: newSectionPinyin.trim(),
          meaning_vi: newSectionMeaning.trim(),
        };
      }
      const res = (await apiRequest(`/teacher/lessons/${lessonId}/sections`, {
        method: "POST",
        body: JSON.stringify(payload),
      })) as { message: string; section: TeacherSection };
      setData({
        ...data,
        lesson_sections: [...(data.lesson_sections ?? []), res.section],
      });
      setNewSectionTitle("");
      setNewSectionSpeaker("");
      setNewSectionHanzi("");
      setNewSectionPinyin("");
      setNewSectionMeaning("");
      setShowAddSection(false);
      setSectionMessage(res.message);
    } catch (err) {
      setSectionMessage(err instanceof Error ? err.message : "Không thể thêm phần bài khóa.");
    } finally {
      setSectionSaving(false);
    }
  };

  const deleteLessonSection = async (section: TeacherSection) => {
    if (!data || sectionSaving) return;
    if (!window.confirm(`Xóa toàn bộ phần bài khóa "${section.title || "Hội thoại"}" (${section.lines.length} câu)?`)) return;
    setSectionSaving(true);
    setSectionMessage("");
    try {
      await apiRequest(`/teacher/lesson-sections/${section.id}`, { method: "DELETE" });
      setData({
        ...data,
        lesson_sections: (data.lesson_sections ?? []).filter((s) => s.id !== section.id),
      });
      setSectionMessage("Đã xóa phần bài khóa.");
    } catch (err) {
      setSectionMessage(err instanceof Error ? err.message : "Không thể xóa phần bài khóa.");
    } finally {
      setSectionSaving(false);
    }
  };

  const addLineToSection = async (sectionId: number) => {
    if (!data || sectionSaving) return;
    if (!newLineHanzi.trim() || !newLinePinyin.trim() || !newLineMeaning.trim()) {
      setSectionMessage("Hãy nhập đủ Chữ Hán, Pinyin và Nghĩa tiếng Việt cho câu mới.");
      return;
    }
    setSectionSaving(true);
    setSectionMessage("");
    try {
      const res = (await apiRequest(`/teacher/lesson-sections/${sectionId}/lines`, {
        method: "POST",
        body: JSON.stringify({
          speaker: newLineSpeaker.trim() || null,
          hanzi: newLineHanzi.trim(),
          pinyin: newLinePinyin.trim(),
          meaning_vi: newLineMeaning.trim(),
        }),
      })) as { message: string; line: TeacherLine };
      setData({
        ...data,
        lesson_sections: (data.lesson_sections ?? []).map((sec) =>
          sec.id === sectionId ? { ...sec, lines: [...sec.lines, res.line] } : sec
        ),
      });
      setNewLineSpeaker("");
      setNewLineHanzi("");
      setNewLinePinyin("");
      setNewLineMeaning("");
      setAddingLineToSectionId(null);
      setSectionMessage(res.message);
    } catch (err) {
      setSectionMessage(err instanceof Error ? err.message : "Không thể thêm câu vào bài khóa.");
    } finally {
      setSectionSaving(false);
    }
  };

  const startEditVocabulary = (word: VocabularyItem) => {
    setEditingVocabularyId(word.id);
    setDraftHanzi(word.hanzi);
    setDraftPinyin(word.pinyin);
    setDraftMeaningVi(word.meaning_vi);
    setVocabularyMessage("");
  };

  const saveVocabulary = async (id: number) => {
    if (!data) return;

    if (
      !draftHanzi.trim() ||
      !draftPinyin.trim() ||
      !draftMeaningVi.trim()
    ) {
      setVocabularyMessage(
        "Chữ Hán, Pinyin và nghĩa không được để trống."
      );
      return;
    }

    try {
      setVocabularySaving(true);

      const result = (await apiRequest(
        `/teacher/vocabularies/${id}`,
        {
          method: "PUT",
          body: JSON.stringify({
            hanzi: draftHanzi.trim(),
            pinyin: draftPinyin.trim(),
            meaning_vi: draftMeaningVi.trim(),
          }),
        }
      )) as VocabularyResponse;

      setData({
        ...data,
        vocabularies: data.vocabularies.map((word) =>
          word.id === id ? result.vocabulary : word
        ),
      });

      setEditingVocabularyId(null);
      setVocabularyMessage("Đã cập nhật từ vựng.");
    } catch (err) {
      setVocabularyMessage(
        err instanceof Error
          ? err.message
          : "Không thể cập nhật từ vựng."
      );
    } finally {
      setVocabularySaving(false);
    }
  };

  const addVocabulary = async () => {
    if (!lessonId || !data) return;

    if (
      !newHanzi.trim() ||
      !newPinyin.trim() ||
      !newMeaningVi.trim()
    ) {
      setVocabularyMessage(
        "Hãy nhập đủ Chữ Hán, Pinyin và nghĩa."
      );
      return;
    }

    try {
      setVocabularySaving(true);

      const result = (await apiRequest(
        `/teacher/lessons/${lessonId}/vocabularies`,
        {
          method: "POST",
          body: JSON.stringify({
            hanzi: newHanzi.trim(),
            pinyin: newPinyin.trim(),
            meaning_vi: newMeaningVi.trim(),
          }),
        }
      )) as VocabularyResponse;

      setData({
        ...data,
        vocabularies: [
          ...data.vocabularies,
          result.vocabulary,
        ],
      });

      setNewHanzi("");
      setNewPinyin("");
      setNewMeaningVi("");
      setShowAddVocabulary(false);
      setVocabularyMessage("Đã thêm từ vựng.");
    } catch (err) {
      setVocabularyMessage(
        err instanceof Error
          ? err.message
          : "Không thể thêm từ vựng."
      );
    } finally {
      setVocabularySaving(false);
    }
  };

  const deleteVocabulary = async (word: VocabularyItem) => {
    if (!data) return;

    if (!window.confirm(`Xóa từ "${word.hanzi}" khỏi bài học?`)) {
      return;
    }

    try {
      await apiRequest(
        `/teacher/vocabularies/${word.id}`,
        { method: "DELETE" }
      );

      setData({
        ...data,
        vocabularies: data.vocabularies.filter(
          (item) => item.id !== word.id
        ),
      });

      setVocabularyMessage("Đã xóa từ vựng.");
    } catch (err) {
      setVocabularyMessage(
        err instanceof Error
          ? err.message
          : "Không thể xóa từ vựng."
      );
    }
  };

  const startEditGrammar = (item: GrammarItem) => {
    setEditingGrammarId(item.id);
    setDraftGrammarTitle(item.title);
    setDraftGrammarStructure(item.structure || "");
    setDraftGrammarExplanation(item.explanation_vi);
    setGrammarMessage("");
  };

  const saveGrammar = async (id: number) => {
    if (!data) return;

    if (
      !draftGrammarTitle.trim() ||
      !draftGrammarExplanation.trim()
    ) {
      setGrammarMessage(
        "Tên ngữ pháp và giải thích không được để trống."
      );
      return;
    }

    try {
      setGrammarSaving(true);

      const result = (await apiRequest(
        `/teacher/grammar-points/${id}`,
        {
          method: "PUT",
          body: JSON.stringify({
            title: draftGrammarTitle.trim(),
            structure: draftGrammarStructure.trim() || null,
            explanation_vi: draftGrammarExplanation.trim(),
          }),
        }
      )) as GrammarResponse;

      setData({
        ...data,
        grammar_points: data.grammar_points.map((item) =>
          item.id === id ? result.grammar_point : item
        ),
      });

      setEditingGrammarId(null);
      setGrammarMessage("Đã cập nhật ngữ pháp.");
    } catch (err) {
      setGrammarMessage(
        err instanceof Error
          ? err.message
          : "Không thể cập nhật ngữ pháp."
      );
    } finally {
      setGrammarSaving(false);
    }
  };

  const addGrammar = async () => {
    if (!lessonId || !data) return;

    if (
      !newGrammarTitle.trim() ||
      !newGrammarExplanation.trim()
    ) {
      setGrammarMessage(
        "Hãy nhập tên và giải thích ngữ pháp."
      );
      return;
    }

    try {
      setGrammarSaving(true);

      const result = (await apiRequest(
        `/teacher/lessons/${lessonId}/grammar-points`,
        {
          method: "POST",
          body: JSON.stringify({
            title: newGrammarTitle.trim(),
            structure: newGrammarStructure.trim() || null,
            explanation_vi: newGrammarExplanation.trim(),
          }),
        }
      )) as GrammarResponse;

      setData({
        ...data,
        grammar_points: [
          ...data.grammar_points,
          result.grammar_point,
        ],
      });

      setNewGrammarTitle("");
      setNewGrammarStructure("");
      setNewGrammarExplanation("");
      setShowAddGrammar(false);
      setGrammarMessage("Đã thêm ngữ pháp.");
    } catch (err) {
      setGrammarMessage(
        err instanceof Error
          ? err.message
          : "Không thể thêm ngữ pháp."
      );
    } finally {
      setGrammarSaving(false);
    }
  };

  const deleteGrammar = async (item: GrammarItem) => {
    if (!data) return;

    if (!window.confirm(`Xóa điểm ngữ pháp "${item.title}"?`)) {
      return;
    }

    try {
      await apiRequest(
        `/teacher/grammar-points/${item.id}`,
        { method: "DELETE" }
      );

      setData({
        ...data,
        grammar_points: data.grammar_points.filter(
          (grammar) => grammar.id !== item.id
        ),
      });

      setGrammarMessage("Đã xóa ngữ pháp.");
    } catch (err) {
      setGrammarMessage(
        err instanceof Error
          ? err.message
          : "Không thể xóa ngữ pháp."
      );
    }
  };

  const reloadLessonDetail = async () => {
    if (!lessonId) return;
    const result = (await apiRequest(`/teacher/lessons/${lessonId}`)) as LessonDetailResponse;
    setData({
      ...result,
      vocabularies: result.vocabularies ?? [],
      grammar_points: result.grammar_points ?? [],
      exercises: result.exercises ?? [],
      lesson_sections: result.lesson_sections ?? [],
    });
  };

  const uploadSectionImage = async (sectionId: number, file: File) => {
    if (!data) return;
    setUploadingImageSectionId(sectionId);
    setSectionMessage("");
    try {
      const form = new FormData();
      form.append("file", file);
      const token = localStorage.getItem("access_token");
      const resp = await fetch(`${API_URL}/teacher/lesson-sections/${sectionId}/image`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const res = await resp.json();
      if (!resp.ok) throw new Error(res?.detail || "Không thể tải ảnh bài khóa.");
      setData((current) =>
        current
          ? {
              ...current,
              lesson_sections: current.lesson_sections?.map((sec) =>
                sec.id === sectionId ? { ...sec, image_url: res.image_url } : sec
              ),
            }
          : current
      );
      setSectionMessage(res.message || "Đã cập nhật ảnh bài khóa.");
    } catch (err) {
      setSectionMessage(err instanceof Error ? err.message : "Không thể tải ảnh bài khóa.");
    } finally {
      setUploadingImageSectionId(null);
    }
  };

  const saveSectionImageUrl = async (sectionId: number, url: string | null) => {
    if (!data) return;
    setSectionSaving(true);
    setSectionMessage("");
    try {
      const res = (await apiRequest(`/teacher/lesson-sections/${sectionId}/image-url`, {
        method: "PUT",
        body: JSON.stringify({ image_url: url }),
      })) as { message: string; image_url: string | null };
      setData((current) =>
        current
          ? {
              ...current,
              lesson_sections: current.lesson_sections?.map((sec) =>
                sec.id === sectionId ? { ...sec, image_url: res.image_url } : sec
              ),
            }
          : current
      );
      setImageUrlSectionId(null);
      setDraftImageUrl("");
      setSectionMessage(res.message);
    } catch (err) {
      setSectionMessage(err instanceof Error ? err.message : "Không thể cập nhật link ảnh.");
    } finally {
      setSectionSaving(false);
    }
  };

  const addExercise = async (payload: ExerciseDraftPayload) => {
    if (!lessonId || !data) return;
    try {
      setExerciseSaving(true);
      setExerciseMessage("");
      const result = (await apiRequest(
        `/teacher/lessons/${lessonId}/exercises`,
        {
          method: "POST",
          body: JSON.stringify(payload),
        }
      )) as ExerciseResponse;

      setData({
        ...data,
        exercises: [...data.exercises, result.exercise],
      });

      setShowAddExercise(false);
      setExerciseMessage("Đã thêm câu hỏi.");
    } catch (err) {
      setExerciseMessage(
        err instanceof Error
          ? err.message
          : "Không thể thêm câu hỏi."
      );
    } finally {
      setExerciseSaving(false);
    }
  };

  const saveExercise = async (id: number, payload: ExerciseDraftPayload) => {
    if (!data) return;
    try {
      setExerciseSaving(true);
      setExerciseMessage("");
      const result = (await apiRequest(
        `/teacher/exercises/${id}`,
        {
          method: "PUT",
          body: JSON.stringify(payload),
        }
      )) as ExerciseResponse;

      setData({
        ...data,
        exercises: data.exercises.map((item) =>
          item.id === id ? result.exercise : item
        ),
      });

      setEditingExerciseId(null);
      setExerciseMessage("Đã cập nhật câu hỏi.");
    } catch (err) {
      setExerciseMessage(
        err instanceof Error
          ? err.message
          : "Không thể cập nhật câu hỏi."
      );
    } finally {
      setExerciseSaving(false);
    }
  };

  const deleteExercise = async (item: ExerciseItem) => {
    if (!data) return;

    if (!window.confirm(`Xóa câu hỏi "${item.question}"?`)) {
      return;
    }

    try {
      await apiRequest(
        `/teacher/exercises/${item.id}`,
        { method: "DELETE" }
      );

      setData({
        ...data,
        exercises: data.exercises.filter(
          (exercise) => exercise.id !== item.id
        ),
      });

      setExerciseMessage("Đã xóa câu hỏi.");
    } catch (err) {
      setExerciseMessage(
        err instanceof Error
          ? err.message
          : "Không thể xóa câu hỏi."
      );
    }
  };

  if (loading) {
    return (
      <div className="teacher-detail-state">
        Đang tải nội dung bài học...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="teacher-detail-state">
        <div className="teacher-detail-error">
          <h2>Không thể tải bài học</h2>
          <p>{error}</p>
          <button
            type="button"
            onClick={() => navigate("/teacher/lessons")}
          >
            Quay lại danh sách
          </button>
        </div>
      </div>
    );
  }

  const {
    lesson,
    vocabularies = [],
    grammar_points = [],
    exercises = [],
    lesson_sections = [],
  } = data; 

  return (
    <TeacherAppLayout>
      <main className="teacher-detail-main">
        <div className="teacher-detail-top-actions">
          <button
            type="button"
            className="teacher-detail-back"
            onClick={() => navigate("/teacher/lessons")}
          >
            ← Quay lại danh sách bài học
          </button>
          <button
            type="button"
            className="teacher-detail-publish-jump"
            disabled={saving}
            onClick={async () => {
              try {
                setSaving(true);
                const res = (await apiRequest(
                  `/teacher/lessons/${lesson.id}/toggle-publish`,
                  {
                    method: "POST",
                    body: JSON.stringify({ is_published: !lesson.is_published }),
                  }
                )) as { message: string; is_published: boolean };
                setData((prev) =>
                  prev
                    ? {
                        ...prev,
                        lesson: { ...prev.lesson, is_published: res.is_published },
                      }
                    : prev
                );
                setSaveMessage(res.message);
                window.dispatchEvent(new Event("clai:notifications-refresh"));
              } catch (err) {
                setSaveMessage(
                  err instanceof Error ? err.message : "Không thể đổi trạng thái xuất bản."
                );
              } finally {
                setSaving(false);
              }
            }}
          >
            {lesson.is_published ? "✓ Đã xuất bản (Bấm để chuyển về nháp)" : "✓ Xuất bản bài học ngay"}
          </button>
        </div>

        <header className="teacher-detail-header">
          <div className="teacher-detail-header-content">
            <p className="teacher-detail-eyebrow">
              BÀI {lesson.lesson_number}
            </p>

            {!editing ? (
              <>
                <h1>{lesson.title}</h1>
                <p className="teacher-detail-objective">
                  {lesson.objective ||
                    "Chưa có mục tiêu bài học."}
                </p>
              </>
            ) : (
              <div className="teacher-detail-edit-form">
                <label>Tên bài học</label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />

                <label>Mục tiêu bài học</label>
                <textarea
                  value={objective}
                  onChange={(e) => setObjective(e.target.value)}
                  rows={5}
                />
              </div>
            )}

            {saveMessage && (
              <div className="teacher-content-message">
                {saveMessage}
              </div>
            )}
          </div>

          <div className="teacher-detail-header-actions">
            {!editing ? (
              <button
                type="button"
                className="teacher-detail-edit"
                onClick={() => setEditing(true)}
              >
                Chỉnh sửa bài học
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="teacher-detail-cancel"
                  onClick={() => {
                    setTitle(data.lesson.title);
                    setObjective(data.lesson.objective || "");
                    setEditing(false);
                  }}
                >
                  Hủy
                </button>

                <button
                  type="button"
                  className="teacher-detail-edit"
                  onClick={handleSaveLesson}
                  disabled={saving}
                >
                  {saving ? "Đang lưu..." : "Lưu thay đổi"}
                </button>
              </>
            )}
          </div>
        </header>

        <section className="teacher-detail-stats">
          <article>
            <span>Từ vựng</span>
            <strong>{vocabularies.length}</strong>
          </article>
          <article>
            <span>Bài khóa</span>
            <strong>{lesson_sections.length}</strong>
          </article>
          <article>
            <span>Ngữ pháp</span>
            <strong>{grammar_points.length}</strong>
          </article>
          <article>
            <span>Quiz</span>
            <strong>{exercises.length}</strong>
          </article>
        </section>

        <section className="teacher-detail-card editorial-sections">
          <div className="teacher-detail-section-title">
            <div>
              <p className="teacher-detail-eyebrow">HỘI THOẠI VÀ BÀI ĐỌC · LESSON TEXTS</p>
              <h2>Nội dung bài khóa ({lesson_sections.length} phần)</h2>
            </div>
            <div className="teacher-section-actions">
              <span>{lesson_sections.reduce((acc, s) => acc + s.lines.length, 0)} câu</span>
              <button
                type="button"
                onClick={() => {
                  setShowAddSection(!showAddSection);
                  setSectionMessage("");
                }}
              >
                {showAddSection ? "Đóng form" : "+ Thêm bài khóa"}
              </button>
            </div>
          </div>

          {sectionMessage && (
            <div className="teacher-content-message">
              {sectionMessage}
            </div>
          )}

          {showAddSection && (
            <div className="teacher-add-grammar-form" style={{ marginBottom: 18 }}>
              <div style={{ display: "grid", gridTemplateColumns: "180px 1fr", gap: 10 }}>
                <select
                  value={newSectionType}
                  onChange={(e) => setNewSectionType(e.target.value as "dialogue" | "reading")}
                  style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid #dfd6cb" }}
                >
                  <option value="dialogue">💬 Hội thoại phân vai</option>
                  <option value="reading">📖 Đoạn văn / Bài đọc</option>
                </select>
                <input
                  placeholder="Tiêu đề bài khóa (VD: Hội thoại 1 — Tại quầy thu ngân)"
                  value={newSectionTitle}
                  onChange={(e) => setNewSectionTitle(e.target.value)}
                />
              </div>
              <small style={{ color: "#78716c", fontWeight: 600 }}>
                Câu mở đầu bài khóa (tùy chọn — có thể thêm nhiều câu tiếp theo sau khi tạo):
              </small>
              <div style={{ display: "grid", gridTemplateColumns: "150px 1fr 1fr", gap: 10 }}>
                <input
                  placeholder="Nhân vật (VD: A / 店员)"
                  value={newSectionSpeaker}
                  onChange={(e) => setNewSectionSpeaker(e.target.value)}
                />
                <input
                  placeholder="Câu chữ Hán (VD: 您好，需要袋子吗？)"
                  value={newSectionHanzi}
                  onChange={(e) => setNewSectionHanzi(e.target.value)}
                />
                <input
                  placeholder="Pinyin (VD: nín hǎo, xūyào dàizi ma?)"
                  value={newSectionPinyin}
                  onChange={(e) => setNewSectionPinyin(e.target.value)}
                />
              </div>
              <input
                placeholder="Nghĩa tiếng Việt (VD: Xin chào, bạn có cần túi không?)"
                value={newSectionMeaning}
                onChange={(e) => setNewSectionMeaning(e.target.value)}
              />
              <div className="teacher-row-actions">
                <button
                  type="button"
                  className="primary"
                  disabled={sectionSaving}
                  onClick={() => void addLessonSection()}
                >
                  {sectionSaving ? "Đang tạo..." : "Tạo phần bài khóa"}
                </button>
                <button type="button" onClick={() => setShowAddSection(false)}>
                  Hủy
                </button>
              </div>
            </div>
          )}

          {lesson_sections.length === 0 ? (
            <div className="teacher-empty-box">
              Bài học này chưa có phần bài khóa (hội thoại / bài đọc). Bấm <b>+ Thêm bài khóa</b> ở góc phải để tạo mới.
            </div>
          ) : (
            lesson_sections.map((section) => (
              <div className="editorial-section" key={section.id}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
                  <h3 style={{ margin: 0 }}>
                    {section.title || (section.section_type === "dialogue" ? "Hội thoại" : "Bài đọc")}{" "}
                    <small style={{ fontWeight: 600, color: "#78716c", fontSize: 12 }}>
                      ({section.section_type === "dialogue" ? "Hội thoại" : "Bài đọc"} · {section.lines.length} câu)
                    </small>
                  </h3>
                  <div className="teacher-row-actions">
                    <label
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "6px 11px",
                        borderRadius: 9,
                        border: "1px solid #dfd6cb",
                        background: "#fff",
                        fontSize: 12.5,
                        fontWeight: 700,
                        color: "#44403c",
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        style={{ display: "none" }}
                        disabled={uploadingImageSectionId === section.id}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void uploadSectionImage(section.id, file);
                          e.target.value = "";
                        }}
                      />
                      {uploadingImageSectionId === section.id ? "⏳ Đang tải ảnh..." : "🖼 Tải ảnh bài khóa"}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (imageUrlSectionId === section.id) {
                          setImageUrlSectionId(null);
                        } else {
                          setImageUrlSectionId(section.id);
                          setDraftImageUrl(section.image_url || "");
                        }
                      }}
                    >
                      🔗 Link ảnh
                    </button>
                    {section.image_url && (
                      <button
                        type="button"
                        className="danger"
                        disabled={sectionSaving}
                        onClick={() => void saveSectionImageUrl(section.id, null)}
                      >
                        Gỡ ảnh
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setAddingLineToSectionId(addingLineToSectionId === section.id ? null : section.id);
                        setNewLineSpeaker("");
                        setNewLineHanzi("");
                        setNewLinePinyin("");
                        setNewLineMeaning("");
                      }}
                    >
                      {addingLineToSectionId === section.id ? "Đóng thêm câu" : "+ Thêm câu thoại"}
                    </button>
                    <button
                      type="button"
                      className="danger"
                      disabled={sectionSaving}
                      onClick={() => void deleteLessonSection(section)}
                    >
                      Xóa bài khóa này
                    </button>
                  </div>
                </div>

                {imageUrlSectionId === section.id && (
                  <div style={{ display: "flex", gap: 8, marginBottom: 10, alignItems: "center" }}>
                    <input
                      style={{ flex: 1, padding: "8px 11px", borderRadius: 9, border: "1px solid #dfd6cb" }}
                      placeholder="Dán đường dẫn ảnh (https://...)"
                      value={draftImageUrl}
                      onChange={(e) => setDraftImageUrl(e.target.value)}
                    />
                    <button
                      type="button"
                      className="primary"
                      disabled={sectionSaving}
                      onClick={() => void saveSectionImageUrl(section.id, draftImageUrl.trim() || null)}
                    >
                      Lưu ảnh
                    </button>
                    <button type="button" onClick={() => setImageUrlSectionId(null)}>
                      Đóng
                    </button>
                  </div>
                )}

                {resolveSectionImageUrl(section.image_url) && (
                  <div style={{ marginBottom: 12, padding: 8, borderRadius: 12, border: "1px solid #eadfd6", background: "#faf7f4", display: "inline-block" }}>
                    <img
                      src={resolveSectionImageUrl(section.image_url) || ""}
                      alt={section.title || "Ảnh minh họa bài khóa"}
                      style={{ maxHeight: 160, maxWidth: "100%", borderRadius: 8, display: "block", objectFit: "contain" }}
                    />
                  </div>
                )}

                {addingLineToSectionId === section.id && (
                  <div className="teacher-add-grammar-form" style={{ marginBottom: 12, background: "#fffaf6" }}>
                    <div style={{ display: "grid", gridTemplateColumns: "150px 1fr 1fr", gap: 10 }}>
                      <input
                        placeholder="Nhân vật (VD: 顾客)"
                        value={newLineSpeaker}
                        onChange={(e) => setNewLineSpeaker(e.target.value)}
                      />
                      <input
                        placeholder="Chữ Hán *"
                        value={newLineHanzi}
                        onChange={(e) => setNewLineHanzi(e.target.value)}
                      />
                      <input
                        placeholder="Pinyin *"
                        value={newLinePinyin}
                        onChange={(e) => setNewLinePinyin(e.target.value)}
                      />
                    </div>
                    <input
                      placeholder="Nghĩa tiếng Việt *"
                      value={newLineMeaning}
                      onChange={(e) => setNewLineMeaning(e.target.value)}
                    />
                    <div className="teacher-row-actions">
                      <button
                        type="button"
                        className="primary"
                        disabled={sectionSaving}
                        onClick={() => void addLineToSection(section.id)}
                      >
                        {sectionSaving ? "Đang lưu..." : "Lưu câu vào bài khóa"}
                      </button>
                      <button type="button" onClick={() => setAddingLineToSectionId(null)}>
                        Hủy
                      </button>
                    </div>
                  </div>
                )}

                {section.lines.length === 0 ? (
                  <p style={{ fontSize: 13, color: "#78716c", margin: "8px 0" }}>
                    Chưa có câu nào trong bài khóa này. Bấm <b>+ Thêm câu thoại</b> để thêm câu.
                  </p>
                ) : (
                  section.lines.map((line) => (
                    <EditableSectionLine
                      key={line.id}
                      line={line}
                      onSaved={(updated) =>
                        setData((current) =>
                          current
                            ? {
                                ...current,
                                lesson_sections: current.lesson_sections?.map((item) =>
                                  item.id === section.id
                                    ? {
                                        ...item,
                                        lines: item.lines.map((itemLine) =>
                                          itemLine.id === updated.id ? updated : itemLine
                                        ),
                                      }
                                    : item
                                ),
                              }
                            : current
                        )
                      }
                      onDeleted={(deletedId) =>
                        setData((current) =>
                          current
                            ? {
                                ...current,
                                lesson_sections: current.lesson_sections?.map((item) =>
                                  item.id === section.id
                                    ? {
                                        ...item,
                                        lines: item.lines.filter((itemLine) => itemLine.id !== deletedId),
                                      }
                                    : item
                                ),
                              }
                            : current
                        )
                      }
                    />
                  ))
                )}
              </div>
            ))
          )}
        </section>

        <section className="teacher-detail-card">
          <div className="teacher-detail-section-title">
            <div>
              <p className="teacher-detail-eyebrow">
                VOCABULARY
              </p>
              <h2>Từ vựng</h2>
            </div>

            <div className="teacher-section-actions">
              <span>{vocabularies.length} từ</span>
              <button
                type="button"
                onClick={() =>
                  setShowAddVocabulary(!showAddVocabulary)
                }
              >
                + Thêm từ
              </button>
            </div>
          </div>

          {vocabularyMessage && (
            <div className="teacher-content-message">
              {vocabularyMessage}
            </div>
          )}

          {showAddVocabulary && (
            <div className="teacher-add-form">
              <input
                placeholder="Chữ Hán"
                value={newHanzi}
                onChange={(e) => setNewHanzi(e.target.value)}
              />
              <input
                placeholder="Pinyin"
                value={newPinyin}
                onChange={(e) => setNewPinyin(e.target.value)}
              />
              <input
                placeholder="Nghĩa tiếng Việt"
                value={newMeaningVi}
                onChange={(e) => setNewMeaningVi(e.target.value)}
              />
              <button
                type="button"
                className="primary"
                onClick={addVocabulary}
                disabled={vocabularySaving}
              >
                {vocabularySaving ? "Đang thêm..." : "Thêm"}
              </button>
            </div>
          )}

          <div className="teacher-vocabulary-table">
            <div className="teacher-vocabulary-head">
              <span>#</span>
              <span>Chữ Hán</span>
              <span>Pinyin</span>
              <span>Nghĩa tiếng Việt</span>
              <span>Thao tác</span>
            </div>

            {vocabularies.map((word, index) => {
              const isEditing =
                editingVocabularyId === word.id;

              return (
                <div
                  key={word.id}
                  className="teacher-vocabulary-row"
                >
                  <span>{index + 1}</span>

                  {!isEditing ? (
                    <>
                      <strong>{word.hanzi}</strong>
                      <span className="pinyin">
                        {word.pinyin}
                      </span>
                      <span>{word.meaning_vi}</span>

                      <div className="teacher-row-actions">
                        <button
                          type="button"
                          onClick={() =>
                            startEditVocabulary(word)
                          }
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          className="danger"
                          onClick={() =>
                            deleteVocabulary(word)
                          }
                        >
                          Xóa
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <input
                        value={draftHanzi}
                        onChange={(e) =>
                          setDraftHanzi(e.target.value)
                        }
                      />
                      <input
                        value={draftPinyin}
                        onChange={(e) =>
                          setDraftPinyin(e.target.value)
                        }
                      />
                      <input
                        value={draftMeaningVi}
                        onChange={(e) =>
                          setDraftMeaningVi(e.target.value)
                        }
                      />

                      <div className="teacher-row-actions">
                        <button
                          type="button"
                          className="primary"
                          onClick={() =>
                            saveVocabulary(word.id)
                          }
                          disabled={vocabularySaving}
                        >
                          {vocabularySaving ? "Đang lưu..." : "Lưu"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingVocabularyId(null)
                          }
                        >
                          Hủy
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="teacher-detail-card">
          <div className="teacher-detail-section-title">
            <div>
              <p className="teacher-detail-eyebrow">
                GRAMMAR
              </p>
              <h2>Ngữ pháp</h2>
            </div>

            <div className="teacher-section-actions">
              <span>{grammar_points.length} điểm</span>
              <button
                type="button"
                onClick={() =>
                  setShowAddGrammar(!showAddGrammar)
                }
              >
                + Thêm ngữ pháp
              </button>
            </div>
          </div>

          {grammarMessage && (
            <div className="teacher-content-message">
              {grammarMessage}
            </div>
          )}

          {showAddGrammar && (
            <div className="teacher-add-grammar-form">
              <input
                placeholder="Tên ngữ pháp"
                value={newGrammarTitle}
                onChange={(e) =>
                  setNewGrammarTitle(e.target.value)
                }
              />
              <input
                placeholder="Cấu trúc"
                value={newGrammarStructure}
                onChange={(e) =>
                  setNewGrammarStructure(e.target.value)
                }
              />
              <textarea
                placeholder="Giải thích tiếng Việt"
                value={newGrammarExplanation}
                onChange={(e) =>
                  setNewGrammarExplanation(e.target.value)
                }
                rows={4}
              />
              <button
                type="button"
                className="primary"
                onClick={addGrammar}
                disabled={grammarSaving}
              >
                {grammarSaving ? "Đang thêm..." : "Thêm ngữ pháp"}
              </button>
            </div>
          )}

          <div className="teacher-grammar-list">
            {grammar_points.map((item, index) => {
              const isEditing =
                editingGrammarId === item.id;

              return (
                <article
                  key={item.id}
                  className="teacher-grammar-item"
                >
                  <div className="teacher-grammar-number">
                    {index + 1}
                  </div>

                  {!isEditing ? (
                    <div className="teacher-grammar-content">
                      <div className="teacher-grammar-top">
                        <h3>{item.title}</h3>
                        <div className="teacher-row-actions">
                          <button
                            type="button"
                            onClick={() =>
                              startEditGrammar(item)
                            }
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            className="danger"
                            onClick={() =>
                              deleteGrammar(item)
                            }
                          >
                            Xóa
                          </button>
                        </div>
                      </div>

                      {item.structure && (
                        <div className="teacher-grammar-structure">
                          {item.structure}
                        </div>
                      )}

                      <p>{item.explanation_vi}</p>
                    </div>
                  ) : (
                    <div className="teacher-grammar-edit-form">
                      <input
                        value={draftGrammarTitle}
                        onChange={(e) =>
                          setDraftGrammarTitle(e.target.value)
                        }
                      />
                      <input
                        value={draftGrammarStructure}
                        onChange={(e) =>
                          setDraftGrammarStructure(e.target.value)
                        }
                      />
                      <textarea
                        value={draftGrammarExplanation}
                        onChange={(e) =>
                          setDraftGrammarExplanation(
                            e.target.value
                          )
                        }
                        rows={4}
                      />

                      <div className="teacher-row-actions">
                        <button
                          type="button"
                          className="primary"
                          onClick={() =>
                            saveGrammar(item.id)
                          }
                          disabled={grammarSaving}
                        >
                          {grammarSaving ? "Đang lưu..." : "Lưu"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingGrammarId(null)
                          }
                        >
                          Hủy
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>

        <section className="teacher-detail-card">
          <div className="teacher-detail-section-title">
            <div>
              <p className="teacher-detail-eyebrow">QUIZ</p>
              <h2>Câu hỏi kiểm tra</h2>
            </div>

            <div className="teacher-section-actions">
              <span>{exercises.length} câu</span>
              <button
                type="button"
                style={{ background: "linear-gradient(135deg, #e65d33, #c83e31)", color: "#fff", borderColor: "#e65d33" }}
                onClick={() => setShowQuestExtractor(true)}
              >
                ✨ Trích xuất bài tập từ giáo trình
              </button>
              <button
                type="button"
                onClick={() =>
                  setShowAddExercise(!showAddExercise)
                }
              >
                {showAddExercise ? "Đóng form" : "+ Thêm câu hỏi"}
              </button>
            </div>
          </div>

          {exerciseMessage && (
            <div className="teacher-content-message">
              {exerciseMessage}
            </div>
          )}

          {showAddExercise && (
            <TeacherExerciseEditorForm
              saving={exerciseSaving}
              submitLabel="Thêm câu hỏi"
              onSubmit={addExercise}
              onCancel={() => setShowAddExercise(false)}
            />
          )}

          <div className="teacher-quiz-list">
            {exercises.length === 0 && (
              <div className="teacher-empty">
                Bài học chưa có bài tập. Bấm <b>✨ Trích xuất bài tập từ giáo trình</b> để lấy nhanh từ sách hoặc bấm <b>+ Thêm câu hỏi</b>.
              </div>
            )}

            {exercises.map((item, index) => {
              const isEditing = editingExerciseId === item.id;
              const etype = (item.exercise_type || "multiple_choice").toLowerCase();
              const badge = EXERCISE_TYPE_META[etype]?.badge || "Trắc nghiệm";

              return (
                <article
                  key={item.id}
                  className="teacher-quiz-item"
                >
                  <div className="teacher-quiz-number">
                    {index + 1}
                  </div>

                  {!isEditing ? (
                    <div className="teacher-quiz-content">
                      <div className="teacher-quiz-top">
                        <div>
                          <span className={`iec-type-badge iec-badge-${etype}`} style={{ marginBottom: 6 }}>
                            {badge}
                          </span>
                          <h3>{item.question}</h3>
                        </div>

                        <div className="teacher-row-actions">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingExerciseId(item.id);
                              setExerciseMessage("");
                            }}
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            className="danger"
                            onClick={() =>
                              deleteExercise(item)
                            }
                          >
                            Xóa
                          </button>
                        </div>
                      </div>

                      {etype === "matching" ? (
                        <div className="teacher-quiz-options">
                          {item.options.map((pair, pIdx) => {
                            const [left, right] = pair.split("|||").map((s) => s.trim());
                            return (
                              <div key={`${item.id}-${pIdx}`} className="teacher-quiz-option correct">
                                <strong>{pIdx + 1}.</strong>
                                <span>{left} <b>↔</b> {right || ""}</span>
                              </div>
                            );
                          })}
                        </div>
                      ) : etype === "reorder" ? (
                        <div style={{ display: "grid", gap: 6, margin: "8px 0" }}>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                            {item.options.map((tok, tIdx) => (
                              <span
                                key={`${item.id}-${tIdx}`}
                                style={{ padding: "4px 10px", borderRadius: 8, background: "#f5f1ec", border: "1px solid #e4dad0", fontSize: 13, fontWeight: 700 }}
                              >
                                {tok}
                              </span>
                            ))}
                          </div>
                          <div className="teacher-quiz-option correct">
                            <strong>Đáp án đúng:</strong>
                            <span>{item.correct_answer}</span>
                          </div>
                        </div>
                      ) : (
                        <div className="teacher-quiz-options">
                          {item.options.map(
                            (option, optionIndex) => (
                              <div
                                key={`${item.id}-${optionIndex}`}
                                className={
                                  option === item.correct_answer
                                    ? "teacher-quiz-option correct"
                                    : "teacher-quiz-option"
                                }
                              >
                                <strong>
                                  {String.fromCharCode(
                                    65 + optionIndex
                                  )}.
                                </strong>
                                <span>{option}</span>
                                {option === item.correct_answer && (
                                  <em>Đáp án đúng</em>
                                )}
                              </div>
                            )
                          )}
                        </div>
                      )}

                      {item.explanation_vi && (
                        <p className="teacher-quiz-explanation">
                          <strong>Giải thích:</strong>{" "}
                          {item.explanation_vi}
                        </p>
                      )}
                    </div>
                  ) : (
                    <TeacherExerciseEditorForm
                      initial={item}
                      saving={exerciseSaving}
                      submitLabel="Lưu thay đổi"
                      onSubmit={(payload) => saveExercise(item.id, payload)}
                      onCancel={() => setEditingExerciseId(null)}
                    />
                  )}
                </article>
              );
            })}
          </div>
        </section>
      </main>

      {showQuestExtractor && (
        <TeacherQuestExtractorModal
          lessonId={lesson.id}
          lessonTitle={`Bài ${lesson.lesson_number}: ${lesson.title}`}
          onClose={() => setShowQuestExtractor(false)}
          onSaved={async () => {
            await reloadLessonDetail();
            setExerciseMessage("Đã lưu các bài tập trích xuất từ sách giáo trình!");
          }}
        />
      )}
    </TeacherAppLayout>
  );
}
