import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import StudentAppLayout from "../components/StudentAppLayout";
import hero from "../assets/koala/hero.webp";
import { pathData, prettyError, goalName, topicName, type PathState } from "../services/learningPathV160";
import { isHskCourse, resolveCourseCover } from "../utils/courseCovers";
import "./KoalaExperience.css";

export default function KoalaRoadmapPage(){
  const go=useNavigate();const [data,setData]=useState<PathState|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true);
  const [expanded,setExpanded]=useState<string[]>([]);
  useEffect(()=>{let live=true;pathData().then(p=>{if(!live)return;setData(p);setExpanded(p.courses.slice(0,1).map(c=>c.code));}).catch(e=>live&&setError(prettyError(e))).finally(()=>live&&setLoading(false));return()=>{live=false}},[]);
  const toggle=(code:string)=>setExpanded(a=>a.includes(code)?a.filter(x=>x!==code):[...a,code]);
  const name=data?.account.full_name.split(" ").pop()||"bạn";
  const completed=data?.courses.reduce((n,c)=>n+c.completed,0)||0;
  const published=data?.courses.reduce((n,c)=>n+c.published,0)||0;
  const percent=published?Math.round(100*completed/published):0;
  const hsk = data?.courses.find(course => course.code === "HSK1_ED_2026");
  const navLessons = data?.courses.flatMap(course => course.lessons) || [];
  return <StudentAppLayout name={data?.account.full_name}
    publishedCount={hsk?.published} plannedCount={hsk?.total_lessons} completedCount={hsk?.completed}
    searchLessons={navLessons} activeLessonId={data?.next_lesson?.id}>
    <main className="cla-container"><div className="koa-roadmap-embedded">
    {loading?<p>Đang xây dựng lộ trình theo nội dung đã xuất bản...</p>:error?<p role="alert" className="koa-error">{error} <button onClick={()=>window.location.reload()}>Thử lại</button></p>:data&&<>
    <div className="koa-roadmap-banner"><div><span className="koa-eyebrow">✧ LỘ TRÌNH CÁ NHÂN</span><h1>Hành trình học của {name}</h1><p>{data.answers?`${goalName[data.answers.goal]} · ${topicName[data.answers.topic]} · ${data.answers.daily_minutes} phút/ngày`:"Bắt đầu bằng khảo sát sáu câu hỏi để nhận lộ trình phù hợp."}</p><div className="koa-progress koa-roadmap-progress"><i style={{width:`${percent}%`}}/></div><small>{completed}/{published} bài được xuất bản đã hoàn thành · {percent}%</small><div className="koa-banner-actions"><button className="koa-primary" onClick={()=>go(data.survey_completed?"/onboarding":"/onboarding")}>{data.survey_completed?"Cập nhật mục tiêu":"Chọn lộ trình"} →</button><button className="koa-secondary" onClick={()=>go("/profile")}>Xem hồ sơ</button></div></div><img src={hero} alt="Koa cùng học tiếng Trung"/></div>
    {!data.survey_completed&&<div className="koa-hint"><strong>🌱 Bạn chưa làm khảo sát cá nhân hóa.</strong> Hệ thống đang hiển thị HSK 1 làm lộ trình khởi đầu. <button onClick={()=>go("/onboarding")}>Làm khảo sát →</button></div>}
    <div className="koa-hint"><strong>🗓 Nhịp học Koa đề xuất:</strong> {data.recommendation.days_per_week} ngày/tuần, {data.recommendation.minutes_per_day} phút/ngày (khoảng {data.recommendation.minutes_per_week} phút/tuần). Ưu tiên {data.recommendation.skills.map(s=>({listening:"nghe",speaking:"nói",vocabulary:"từ vựng",writing:"viết",typing:"gõ Pinyin"}[s])).join(" và ")}. Đây là nhịp học đề xuất, không phải thời gian đã học.</div>
    <h2 className="koa-section-title">Những chặng học dành cho bạn</h2><div className="koa-course-list">{data.courses.map((course,index)=>{
      const expandedNow=expanded.includes(course.code); const total=Math.max(course.total_lessons,course.lessons.length); const openLessons=course.lessons; const coverPhoto=resolveCourseCover(course); const isHsk=isHskCourse(course);
      return <section className="koa-course-card" key={course.code}><button className="koa-course-card-head" aria-expanded={expandedNow} onClick={()=>toggle(course.code)}>{coverPhoto?<img className={`koa-course-cover-thumb${isHsk?" is-book":""}`} src={coverPhoto} alt={course.title} loading="lazy"/>:<span className="koa-course-stage">{index+1}</span>}<div><small>CHẶNG {index+1} · {course.available?"ĐÃ KÍCH HOẠT":"CHƯA KÍCH HOẠT"}</small><h3>{isHsk?"Nền tảng tiếng Trung":"Tiếng Trung chuyên đề"} — {course.title}</h3><p>{course.published}/{total} bài đã mở · {course.completed} bài đã hoàn thành</p></div><span className="koa-course-chevron">{expandedNow?"⌃":"⌄"}</span></button>
      {expandedNow&&<div className="koa-course-lessons">{!course.available?<p className="koa-empty-inline">Khóa này chưa được kích hoạt. Teacher cần bật khóa và xuất bản bài.</p>:<>{openLessons.map(lesson=><article className="koa-lesson" key={lesson.id}><span className="koa-lesson-circle">{lesson.completed?"✓":"▶"}</span><div><strong>Bài {lesson.lesson_number}: {lesson.title}</strong><p>{lesson.objective||"Bài học đã được Teacher xuất bản"}</p><small>{lesson.estimated_minutes} phút dự kiến · {lesson.progress_percent}% đã học</small></div><button onClick={()=>go(`/learn/${lesson.id}`)}>{lesson.completed?"Ôn lại":lesson.progress_percent?"Tiếp tục":"Bắt đầu"} →</button></article>)}{openLessons.length<total&&<div className="koa-lesson koa-locked"><span className="koa-lesson-circle">🔒</span><div><strong>{total-openLessons.length} bài chưa mở</strong><p>Chỉ hiển thị tên và nội dung sau khi Teacher xuất bản.</p></div></div>}{openLessons.length===0&&total===0&&<p className="koa-empty-inline">Chưa có bài được xuất bản trong khóa này.</p>}</> }</div>}</section>;
    })}</div>
    {!data.hsk2_available&&<div className="koa-hint">📚 <strong>HSK 2 chưa có khóa được kích hoạt.</strong> Khi Teacher bổ sung HSK 2, lộ trình có thể được mở rộng mà không làm mất tiến độ HSK 1 và các chủ đề.</div>}
    </>}
    </div></main>
  </StudentAppLayout>;
}
