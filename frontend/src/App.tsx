import TeacherSmartPdfPage from "./pages/TeacherSmartPdfPage";
import {
  Navigate,
  Route,
  Routes,
  useParams,
} from "react-router-dom";

import ProtectedRoute from "./components/ProtectedRoute";
import AITutorWidget from "./components/AITutorWidget";
import AppErrorBoundary from "./components/AppErrorBoundary";

import SnowfallControl from "./components/SnowfallControl";
import DashboardPage from "./pages/DashboardPage";
import GamesPage from "./pages/GamesPage";
import VocabularyPage from "./pages/VocabularyPage";
import LessonPage from "./pages/LessonPage";
import LoginPage from "./pages/LoginPage";
import KoalaOnboardingPage from "./pages/KoalaOnboardingPage";
import RegisterPage from "./pages/RegisterPage";
import ReviewPage from "./pages/ReviewPage";
import AdaptiveReviewPage from "./pages/AdaptiveReviewPage";
import NewHSKPreviewPage from "./pages/NewHSKPreviewPage";
import TeacherMaterialsPage from "./pages/TeacherMaterialsPage";
import TeacherTextbookExtractPage from "./pages/TeacherTextbookExtractPage";
import TeacherLessonPublicationPage from "./pages/TeacherLessonPublicationPage";
import TeacherDashboardPage
  from "./pages/TeacherDashboardPage";

import TeacherLessonsPage
  from "./pages/TeacherLessonsPage";

import TeacherLessonDetailPage
  from "./pages/TeacherLessonDetailPage";

import KoalaRoadmapPage from "./pages/KoalaRoadmapPage";
import KoalaProfilePage from "./pages/KoalaProfilePage";
import CourseLibraryPage from "./pages/CourseLibraryPage";
import TeacherTopicV15Page from "./pages/TeacherTopicV15Page";
import TeacherBatchPublishPage from "./pages/TeacherBatchPublishPage";
import TeacherHSK1VersionsPage from "./pages/TeacherHSK1VersionsPage";
import TeacherHSK1ReleasePage from "./pages/TeacherHSK1ReleasePage";
import TeacherStudentAnalyticsPage from "./pages/TeacherStudentAnalyticsPage";
import StudentGuidedLessonPage from "./pages/StudentGuidedLessonPage";
import VideoLibraryPage from "./pages/VideoLibraryPage";
import KoalaShopAndLeaderboardPage from "./pages/KoalaShopAndLeaderboardPage";
import AdminDashboardPage from "./pages/AdminDashboardPage";
import SpeakingTutorPage from "./pages/SpeakingTutorPage";
import MobileInstallPage from "./pages/MobileInstallPage";
import ExamLibraryPage from "./pages/exams/ExamLibraryPage";
import ExamRoomPage from "./pages/exams/ExamRoomPage";
import ExamResultPage from "./pages/exams/ExamResultPage";
import TeacherExamsPage from "./pages/TeacherExamsPage";


function LessonTutorRedirect() {
  const { lessonId } = useParams();
  return <Navigate to={`/learn/${lessonId}`} replace />;
}

export default function App() {
  return (
    <AppErrorBoundary>
      <Routes>

<Route
  path="/teacher/new-hsk-preview/:lessonId"
  element={
    <ProtectedRoute>
      <NewHSKPreviewPage />
    </ProtectedRoute>
  }
/>

      <Route
  path="/adaptive-review"
  element={<AdaptiveReviewPage />}
/>

        <Route
          path="/"
          element={
            <Navigate
              to="/login"
              replace
            />
          }
        />

        <Route
          path="/install"
          element={<MobileInstallPage />}
        />

        <Route
          path="/login"
          element={<LoginPage />}
        />

        <Route
          path="/register"
          element={<RegisterPage />}
        />

        <Route
          path="/onboarding"
          element={
            <ProtectedRoute>
              <KoalaOnboardingPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          }
        />

        <Route path="/games" element={<ProtectedRoute><GamesPage /></ProtectedRoute>} />
        <Route path="/shop" element={<ProtectedRoute><KoalaShopAndLeaderboardPage /></ProtectedRoute>} />
        <Route path="/leaderboard" element={<ProtectedRoute><KoalaShopAndLeaderboardPage /></ProtectedRoute>} />
        <Route path="/vocabulary" element={<ProtectedRoute><VocabularyPage /></ProtectedRoute>} />
        <Route path="/videos" element={<ProtectedRoute><VideoLibraryPage /></ProtectedRoute>} />
        <Route path="/speaking" element={<ProtectedRoute><SpeakingTutorPage /></ProtectedRoute>} />
        <Route path="/profile" element={<ProtectedRoute><KoalaProfilePage /></ProtectedRoute>} />
        <Route path="/roadmap" element={<ProtectedRoute><KoalaRoadmapPage /></ProtectedRoute>} />
        <Route path="/library" element={<ProtectedRoute><CourseLibraryPage /></ProtectedRoute>} />
        <Route path="/exams" element={<ProtectedRoute><ExamLibraryPage /></ProtectedRoute>} />
        <Route path="/exams/result/:attemptId" element={<ProtectedRoute><ExamResultPage /></ProtectedRoute>} />
        <Route path="/exams/:examId" element={<ProtectedRoute><ExamRoomPage /></ProtectedRoute>} />
        <Route path="/teacher/exams" element={<ProtectedRoute><TeacherExamsPage /></ProtectedRoute>} />
        <Route path="/teacher/analytics" element={<ProtectedRoute><TeacherStudentAnalyticsPage /></ProtectedRoute>} />
        <Route path="/teacher/topic-v15" element={<ProtectedRoute><TeacherTopicV15Page /></ProtectedRoute>} />
        <Route path="/teacher/topic-batch" element={<ProtectedRoute><TeacherBatchPublishPage /></ProtectedRoute>} />
        <Route path="/teacher/hsk1-versions" element={<ProtectedRoute><TeacherHSK1VersionsPage /></ProtectedRoute>} />
        <Route path="/teacher/hsk1-release" element={<ProtectedRoute><TeacherHSK1ReleasePage /></ProtectedRoute>} />
        <Route
          path="/learn/:lessonId"
          element={
            <ProtectedRoute>
              <StudentGuidedLessonPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/learn/:lessonId/tutor"
          element={<LessonTutorRedirect />}
        />
        <Route
          path="/learn-classic/:lessonId"
          element={
            <ProtectedRoute>
              <LessonPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/review"
          element={
            <ProtectedRoute>
              <ReviewPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/admin"
          element={
            <ProtectedRoute>
              <AdminDashboardPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/teacher"
          element={
            <ProtectedRoute>
              <TeacherDashboardPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/teacher/materials"
          element={
            <ProtectedRoute>
              <TeacherMaterialsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/teacher/materials/:materialId/extract"
          element={
            <ProtectedRoute>
              <TeacherTextbookExtractPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/teacher/lessons"
          element={
            <ProtectedRoute>
              <TeacherLessonsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/teacher/lessons/:lessonId/publish"
          element={<ProtectedRoute><TeacherLessonPublicationPage /></ProtectedRoute>}
        />

        <Route
          path="/teacher/lessons/:lessonId"
          element={
            <ProtectedRoute>
              <TeacherLessonDetailPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/teacher/materials/:materialId/smart"
          element={<ProtectedRoute><TeacherSmartPdfPage /></ProtectedRoute>}
        />
        <Route
          path="*"
          element={
            <Navigate
              to="/login"
              replace
            />
          }
        />

      </Routes>

      <AppErrorBoundary silent>
        <AITutorWidget />
      </AppErrorBoundary>
      <AppErrorBoundary silent>
        <SnowfallControl />
      </AppErrorBoundary>
    </AppErrorBoundary>
  );
}
