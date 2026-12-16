import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import StudentAppLayout from "../components/StudentAppLayout";
import koalaHero from "../assets/koala/hero.webp";
import koalaBook from "../assets/koala/book.webp";
import ProfileAvatar from "../components/ProfileAvatar";
import { pathData, saveAccount, prettyError, goalName, skillName, topicName, type PathState } from "../services/learningPathV160";
import { isHskCourse, resolveCourseCover } from "../utils/courseCovers";
import "./KoalaExperience.css";

export default function KoalaProfilePage(){
  const go = useNavigate(); const [data,setData]=useState<PathState|null>(null);
  const [loading,setLoading]=useState(true),[error,setError]=useState(""),[editing,setEditing]=useState(false),[saving,setSaving]=useState(false);
  const [name,setName]=useState(""),[occupation,setOccupation]=useState("");
  const load=()=>{setLoading(true);pathData().then(p=>{setData(p);setName(p.account.full_name);setOccupation(p.account.occupation||"");setError("");}).catch(e=>setError(prettyError(e))).finally(()=>setLoading(false));};
  useEffect(()=>{load();},[]);
  const save=async()=>{setSaving(true);setError("");try{await saveAccount({full_name:name,occupation});setEditing(false);load();}catch(e){setError(prettyError(e));}finally{setSaving(false);}};
  const first=data?.account.full_name.split(" ").pop()||"bạn";
  const plan=data?.courses.find(c=>c.available && c.published) || data?.courses[0];
  const all=data?.courses.reduce((n,c)=>n+c.published,0)||0;
  const done=data?.courses.reduce((n,c)=>n+c.completed,0)||0;
  const percentage=all?Math.round(done/all*100):0;
  const goal=data?.answers?.goal;
  const empty="Chưa có dữ liệu";
  const hsk = data?.courses.find(course => course.code === "HSK1_ED_2026");
  return <StudentAppLayout name={data?.account.full_name} publishedCount={hsk?.published}
    plannedCount={hsk?.total_lessons} completedCount={hsk?.completed}
    searchLessons={data?.courses.flatMap(course => course.lessons)} activeLessonId={data?.next_lesson?.id}>
    <main className="cla-container"><div className="koa-roadmap-embedded">
    <h1 className="koa-page-title">Hồ sơ học tập của {first} <span>✳</span></h1>
    {loading?<p>Đang tải hồ sơ học tập...</p>:error && !data?<p className="koa-error" role="alert">{error} <button onClick={load}>Thử lại</button></p>:data&&<>
    <section className="koa-profile-banner"><ProfileAvatar /><div className="koa-profile-identity"><h2>{data.account.full_name}</h2><span className="koa-soft-pill">♕ Học viên Koala Chinese AI</span><div className="koa-personal-tags"><span>▤ Lộ trình: <strong>{plan?.title||"Chưa chọn"}</strong></span><span>◫ Trình độ: <strong>{data.answers?.level==="hsk3plus"?"HSK 3+":data.answers?.level==="hsk12"?"HSK 1–2":"Sơ cấp"}</strong></span></div></div><img className="koa-profile-mascot" src={koalaHero} alt="Koala cổ vũ học tập"/><button className="koa-secondary koa-edit-banner" onClick={()=>setEditing(true)}>✎ Chỉnh sửa hồ sơ</button></section>
    <div className="koa-profile-grid"><section className="koa-tile koa-personal"><h3>♙ Thông tin cá nhân</h3><dl><div><dt>Biệt danh</dt><dd>{data.account.full_name}</dd></div><div><dt>Email</dt><dd>{data.account.email}</dd></div><div><dt>Nghề nghiệp</dt><dd>{data.account.occupation||"Chưa cập nhật"}</dd></div><div><dt>Mục tiêu học</dt><dd>{goal?goalName[goal]:"Chưa chọn"}</dd></div><div><dt>Chủ đề ưu tiên</dt><dd>{data.answers?topicName[data.answers.topic]:"Chưa chọn"}</dd></div></dl><div className="koa-encourage"><span>Cùng kiên trì mỗi ngày nhé! 🌱</span><img src={koalaBook} alt="Koala học từ mới"/></div></section>
    <div className="koa-profile-middle"><section className="koa-tile"><div className="koa-card-heading"><h3>▤ Lộ trình hiện tại</h3><button onClick={()=>go("/roadmap")}>Xem lộ trình →</button></div><div className="koa-current-course">{resolveCourseCover(plan)?<img className={`koa-course-cover-thumb${isHskCourse(plan)?" is-book":""}`} src={resolveCourseCover(plan)} alt={plan?.title||"Lộ trình"} loading="lazy"/>:<span className="koa-course-icon">中</span>}<div><strong>{plan?.title||"Chưa có lộ trình"}</strong><small>{plan?.description||"Chọn mục tiêu để nhận lộ trình học phù hợp."}</small></div></div><div className="koa-progress koa-profile-progress"><i style={{width:`${percentage}%`}}/></div><div className="koa-under-progress">{done}/{all} bài đã hoàn thành · {percentage}% các bài đang mở</div>{data.next_lesson?<button className="koa-next" onClick={()=>go(`/learn/${data.next_lesson!.id}`)}><span>▶ Bài học tiếp theo<br/><b>Bài {data.next_lesson.lesson_number}: {data.next_lesson.title}</b></span> →</button>:<p className="koa-empty-inline">Chưa có bài tiếp theo được xuất bản hoặc bạn đã hoàn thành các bài đang mở.</p>}</section>
    <section className="koa-tile"><h3>▥ Thống kê học tập</h3><div className="koa-stats-grid"><div><span>🔥</span><b>{data.stats.streak_days} ngày</b><small>Chuỗi ngày hoàn thành bài</small></div><div><span>📖</span><b>{data.stats.completed_lessons} bài</b><small>Đã hoàn thành</small></div><div><span>⏱</span><b>{data.stats.study_minutes === null ? "Chưa đo" : `${data.stats.study_minutes} phút`}</b><small>Thời gian học có ghi nhận</small></div><div><span>📚</span><b>{data.stats.saved_words} từ</b><small>Trong danh sách ôn tập</small></div></div></section></div>
    <div className="koa-profile-right"><section className="koa-tile"><div className="koa-card-heading"><h3>◎ Kỹ năng ưu tiên</h3><button onClick={()=>go("/onboarding")}>Chỉnh sửa →</button></div><div className="koa-skill-list">{data.answers?.skills.length?data.answers.skills.map(v=><span key={v}>{skillName[v]} ✓</span>):<span>{empty}</span>}</div></section>
    <section className="koa-tile"><h3>🏆 Thành tựu học tập</h3><div className="koa-badge-grid"><div>🌱<small>Khởi đầu</small><b>{data.survey_completed?"Đã chọn lộ trình":"Chưa mở"}</b></div><div>📚<small>Học tập</small><b>{data.stats.completed_lessons} bài</b></div><div>🔥<small>Chuyên cần</small><b>{data.stats.streak_days} ngày</b></div></div><p className="koa-disclaimer">Các chỉ số dùng dữ liệu học thực tế. Huy hiệu nâng cao sẽ mở khi có bộ quy tắc thành tựu.</p></section>
    <section className="koa-tile"><div className="koa-card-heading"><h3>⚙ Cài đặt học tập</h3><button onClick={()=>go("/onboarding")}>Chỉnh sửa →</button></div><div className="koa-setting"><span>⏲ Thời gian mỗi ngày</span><strong>{data.answers?.daily_minutes||data.legacy_profile?.daily_minutes||"–"} phút</strong></div><div className="koa-setting"><span>🎯 Mục tiêu</span><strong>{goal?goalName[goal]:"Chưa chọn"}</strong></div><div className="koa-setting"><span>🔔 Nhắc nhở</span><em>Chưa thiết lập</em></div></section></div></div>
    {!data.survey_completed&&<div className="koa-empty-inline"><p>Bạn chưa hoàn thành khảo sát sáu câu hỏi.</p><button className="koa-primary" onClick={()=>go("/onboarding")}>Thiết lập lộ trình →</button></div>}
    </>}
    {editing&&<div className="koa-modal-bg" onMouseDown={e=>{if(e.currentTarget===e.target)setEditing(false)}}><section className="koa-modal" role="dialog" aria-modal="true" aria-labelledby="koa-edit-title"><h2 id="koa-edit-title">✎ Chỉnh sửa hồ sơ</h2><label htmlFor="koa-fullname">Tên hiển thị</label><input id="koa-fullname" value={name} maxLength={150} onChange={e=>setName(e.target.value)} /><label htmlFor="koa-occupation">Nghề nghiệp (không bắt buộc)</label><input id="koa-occupation" value={occupation} maxLength={100} onChange={e=>setOccupation(e.target.value)}/><p className="koa-disclaimer">Email đăng nhập được giữ nguyên để bảo vệ tài khoản.</p>{error&&<p className="koa-error" role="alert">{error}</p>}<div className="koa-modal-actions"><button className="koa-secondary" onClick={()=>setEditing(false)}>Hủy</button><button className="koa-primary" disabled={saving||name.trim().length<2} onClick={save}>{saving?"Đang lưu...":"Lưu thay đổi"}</button></div></section></div>}
    </div></main>
  </StudentAppLayout>;
}
