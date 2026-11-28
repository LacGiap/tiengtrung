import { useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { apiRequest } from "../services/api";
import TeacherAppLayout from "../components/TeacherAppLayout";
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

const emptyOptions = ["", "", "", ""];

function EditableSectionLine({line, published, onSaved, onDeleted}: {
  line: TeacherLine;
  published: boolean;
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
    {!editing ? <>
      <div><strong>{line.speaker ? `${line.speaker}: ` : ""}{line.hanzi}</strong></div>
      <div className={line.pinyin ? "pinyin" : "pinyin missing-pinyin"}>
        {line.pinyin || "Pinyin chưa có — cần Giảng viên bổ sung"}
      </div>
      <div>{line.meaning_vi}</div>
      {!published && <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
        <button type="button" className="editorial-edit-line"
          onClick={() => { setEditing(true); setError(""); }}>Sửa</button>
        <button type="button" className="editorial-edit-line danger"
          disabled={saving}
          onClick={() => void remove()}>Xóa</button>
      </div>}
    </> : <div className="editorial-line-form">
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
  const [editingExerciseId, setEditingExerciseId] =
    useState<number | null>(null);
  const [exerciseSaving, setExerciseSaving] = useState(false);
  const [exerciseMessage, setExerciseMessage] = useState("");

  const [newQuestion, setNewQuestion] = useState("");
  const [newOptions, setNewOptions] =
    useState<string[]>([...emptyOptions]);
  const [newCorrectAnswer, setNewCorrectAnswer] = useState("");
  const [newExplanation, setNewExplanation] = useState("");

  const [draftQuestion, setDraftQuestion] = useState("");
  const [draftOptions, setDraftOptions] =
    useState<string[]>([...emptyOptions]);
  const [draftCorrectAnswer, setDraftCorrectAnswer] = useState("");
  const [draftExplanation, setDraftExplanation] = useState("");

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

  const updateOption = (
    setter: Dispatch<SetStateAction<string[]>>,
    index: number,
    value: string
  ) => {
    setter((previous) =>
      previous.map((item, currentIndex) =>
        currentIndex === index ? value : item
      )
    );
  };

  const addExercise = async () => {
    if (!lessonId || !data) return;

    const options = newOptions
      .map((option) => option.trim())
      .filter(Boolean);

    if (!newQuestion.trim()) {
      setExerciseMessage("Câu hỏi không được để trống.");
      return;
    }

    if (options.length < 2) {
      setExerciseMessage("Cần ít nhất 2 đáp án.");
      return;
    }

    if (!newCorrectAnswer.trim()) {
      setExerciseMessage("Hãy chọn đáp án đúng.");
      return;
    }

    try {
      setExerciseSaving(true);
      setExerciseMessage("");

      const result = (await apiRequest(
        `/teacher/lessons/${lessonId}/exercises`,
        {
          method: "POST",
          body: JSON.stringify({
            exercise_type: "multiple_choice",
            question: newQuestion.trim(),
            options,
            correct_answer: newCorrectAnswer.trim(),
            explanation_vi: newExplanation.trim() || null,
          }),
        }
      )) as ExerciseResponse;

      setData({
        ...data,
        exercises: [
          ...data.exercises,
          result.exercise,
        ],
      });

      setNewQuestion("");
      setNewOptions([...emptyOptions]);
      setNewCorrectAnswer("");
      setNewExplanation("");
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

  const startEditExercise = (item: ExerciseItem) => {
    const options = [...item.options];

    while (options.length < 4) {
      options.push("");
    }

    setEditingExerciseId(item.id);
    setDraftQuestion(item.question);
    setDraftOptions(options);
    setDraftCorrectAnswer(item.correct_answer);
    setDraftExplanation(item.explanation_vi || "");
    setExerciseMessage("");
  };

  const saveExercise = async (id: number) => {
    if (!data) return;

    const options = draftOptions
      .map((option) => option.trim())
      .filter(Boolean);

    if (!draftQuestion.trim()) {
      setExerciseMessage("Câu hỏi không được để trống.");
      return;
    }

    if (options.length < 2) {
      setExerciseMessage("Cần ít nhất 2 đáp án.");
      return;
    }

    if (!draftCorrectAnswer.trim()) {
      setExerciseMessage("Hãy chọn đáp án đúng.");
      return;
    }

    try {
      setExerciseSaving(true);
      setExerciseMessage("");

      const result = (await apiRequest(
        `/teacher/exercises/${id}`,
        {
          method: "PUT",
          body: JSON.stringify({
            exercise_type: "multiple_choice",
            question: draftQuestion.trim(),
            options,
            correct_answer: draftCorrectAnswer.trim(),
            explanation_vi: draftExplanation.trim() || null,
          }),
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
            {!lesson.is_published && (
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
            )}
          </div>

          {sectionMessage && (
            <div className="teacher-content-message">
              {sectionMessage}
            </div>
          )}

          {showAddSection && !lesson.is_published && (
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
                  {!lesson.is_published && (
                    <div className="teacher-row-actions">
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
                  )}
                </div>

                {addingLineToSectionId === section.id && !lesson.is_published && (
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
                      published={Boolean(lesson.is_published)}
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
                onClick={() =>
                  setShowAddExercise(!showAddExercise)
                }
              >
                + Thêm câu hỏi
              </button>
            </div>
          </div>

          {exerciseMessage && (
            <div className="teacher-content-message">
              {exerciseMessage}
            </div>
          )}

          {showAddExercise && (
            <div className="teacher-quiz-form">
              <label>Câu hỏi</label>
              <textarea
                value={newQuestion}
                onChange={(e) =>
                  setNewQuestion(e.target.value)
                }
                rows={3}
                placeholder="Nhập nội dung câu hỏi"
              />

              <label>Các lựa chọn</label>
              <div className="teacher-quiz-options-edit">
                {newOptions.map((option, index) => (
                  <div
                    className="teacher-option-edit-row"
                    key={index}
                  >
                    <span>
                      {String.fromCharCode(65 + index)}
                    </span>
                    <input
                      value={option}
                      onChange={(e) =>
                        updateOption(
                          setNewOptions,
                          index,
                          e.target.value
                        )
                      }
                      placeholder={`Đáp án ${index + 1}`}
                    />
                  </div>
                ))}
              </div>

              <label>Đáp án đúng</label>
              <select
                value={newCorrectAnswer}
                onChange={(e) =>
                  setNewCorrectAnswer(e.target.value)
                }
              >
                <option value="">
                  -- Chọn đáp án đúng --
                </option>
                {newOptions
                  .filter((option) => option.trim())
                  .map((option) => (
                    <option
                      key={option}
                      value={option.trim()}
                    >
                      {option}
                    </option>
                  ))}
              </select>

              <label>Giải thích tiếng Việt</label>
              <textarea
                value={newExplanation}
                onChange={(e) =>
                  setNewExplanation(e.target.value)
                }
                rows={3}
                placeholder="Có thể để trống"
              />

              <button
                type="button"
                className="primary quiz-save"
                onClick={addExercise}
                disabled={exerciseSaving}
              >
                {exerciseSaving
                  ? "Đang thêm..."
                  : "Thêm câu hỏi"}
              </button>
            </div>
          )}

          <div className="teacher-quiz-list">
            {exercises.length === 0 && (
              <div className="teacher-empty">
                Bài học chưa có câu hỏi Quiz.
              </div>
            )}

            {exercises.map((item, index) => {
              const isEditing =
                editingExerciseId === item.id;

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
                        <h3>{item.question}</h3>

                        <div className="teacher-row-actions">
                          <button
                            type="button"
                            onClick={() =>
                              startEditExercise(item)
                            }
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

                      {item.explanation_vi && (
                        <p className="teacher-quiz-explanation">
                          <strong>Giải thích:</strong>{" "}
                          {item.explanation_vi}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="teacher-quiz-form">
                      <label>Câu hỏi</label>
                      <textarea
                        value={draftQuestion}
                        onChange={(e) =>
                          setDraftQuestion(e.target.value)
                        }
                        rows={3}
                      />

                      <label>Các lựa chọn</label>
                      <div className="teacher-quiz-options-edit">
                        {draftOptions.map(
                          (option, optionIndex) => (
                            <div
                              className="teacher-option-edit-row"
                              key={optionIndex}
                            >
                              <span>
                                {String.fromCharCode(
                                  65 + optionIndex
                                )}
                              </span>
                              <input
                                value={option}
                                onChange={(e) =>
                                  updateOption(
                                    setDraftOptions,
                                    optionIndex,
                                    e.target.value
                                  )
                                }
                              />
                            </div>
                          )
                        )}
                      </div>

                      <label>Đáp án đúng</label>
                      <select
                        value={draftCorrectAnswer}
                        onChange={(e) =>
                          setDraftCorrectAnswer(
                            e.target.value
                          )
                        }
                      >
                        <option value="">
                          -- Chọn đáp án đúng --
                        </option>
                        {draftOptions
                          .filter((option) =>
                            option.trim()
                          )
                          .map((option) => (
                            <option
                              key={option}
                              value={option.trim()}
                            >
                              {option}
                            </option>
                          ))}
                      </select>

                      <label>Giải thích tiếng Việt</label>
                      <textarea
                        value={draftExplanation}
                        onChange={(e) =>
                          setDraftExplanation(
                            e.target.value
                          )
                        }
                        rows={3}
                      />

                      <div className="teacher-row-actions">
                        <button
                          type="button"
                          className="primary"
                          onClick={() =>
                            saveExercise(item.id)
                          }
                          disabled={exerciseSaving}
                        >
                          {exerciseSaving
                            ? "Đang lưu..."
                            : "Lưu"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingExerciseId(null)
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
      </main>
    </TeacherAppLayout>
  );
}
