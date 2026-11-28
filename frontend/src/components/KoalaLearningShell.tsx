import type { ReactNode } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import koalaFace from "../assets/koala/face.webp";
import "../pages/KoalaExperience.css";

export default function KoalaLearningShell({children, name="Học viên"}: {children: ReactNode, name?: string}) {
  const go = useNavigate(), location = useLocation();
  const menus = [
    {label:"Trang chủ",icon:"⌂",path:"/dashboard"},
    {label:"Lộ trình học",icon:"▤",path:"/roadmap"},
    {label:"Khám phá khóa",icon:"▦",path:"/library"},
    {label:"Ôn tập",icon:"↻",path:"/review"},
    {label:"Chọn lại mục tiêu",icon:"◎",path:"/onboarding"},
    {label:"Hồ sơ của tôi",icon:"♙",path:"/profile"},
  ];
  return <div className="koa-app">
    <aside className="koa-sidebar"><button className="koa-logo" onClick={()=>go("/dashboard")}> <img src={koalaFace} alt="Koala"/><strong>ChineseLearning<span>AI</span></strong></button>
      <nav aria-label="Điều hướng học viên">{menus.map(m=><button key={m.path} className={location.pathname===m.path?"koa-nav-current":""} onClick={()=>go(m.path)}><span aria-hidden="true">{m.icon}</span>{m.label}</button>)}</nav>
      <div className="koa-sidebar-note">🌱 Mỗi ngày học một chút, cùng Koa tiến bộ nhé!</div>
    </aside>
    <div className="koa-content"><header className="koa-topbar"><span>你好! Chào mừng trở lại</span><button className="koa-account" onClick={()=>go("/profile")}><img src={koalaFace} alt=""/>{name || "Học viên"} <span>⌄</span></button></header><main className="koa-main">{children}</main></div>
  </div>;
}
