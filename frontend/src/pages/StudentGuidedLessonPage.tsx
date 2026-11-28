// Student Journey V4: unified guided learning. No classic-mode switch.
import { useParams } from "react-router-dom";
import StudentIntegratedLessonPage from "./StudentIntegratedLessonPage";

export default function StudentGuidedLessonPage() {
  const { lessonId } = useParams();
  return <StudentIntegratedLessonPage key={lessonId} />;
}
