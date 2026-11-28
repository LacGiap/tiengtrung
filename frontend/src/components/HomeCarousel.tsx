import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import learn from "../assets/home-banners/learn.webp";
import roadmap from "../assets/home-banners/roadmap.webp";
import library from "../assets/home-banners/library.webp";
import type { AppLanguage } from "../services/i18n";
import "./HomeCarousel.css";

const labels = {
  vi: ["Học cùng Koala", "Học ngay", "Xem lộ trình", "Khám phá khóa học"],
  en: ["Learn with Koala", "Start learning", "View roadmap", "Explore courses"],
  zh: ["和小语一起学习", "开始学习", "查看学习路线", "浏览课程"],
};
const images = [learn, roadmap, library];

export default function HomeCarousel({ lessonId, lang }: { lessonId?: number; lang: AppLanguage }) {
  const [index, setIndex] = useState(0);
  const t = labels[lang];
  const destinations = [lessonId ? "/learn/" + lessonId : "/roadmap", "/roadmap", "/library"];
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => { if (!document.hidden) setIndex(i => (i + 1) % images.length); }, 4500);
    return () => clearInterval(timer);
  }, [index]);
  return <section className="home-carousel" aria-label={t[0]}>
    <div className="home-carousel-track" style={{ transform: `translateX(-${index * 100}%)` }}>
      {images.map((image, i) => <Link key={image} to={destinations[i]} tabIndex={i === index ? 0 : -1} aria-hidden={i !== index}>
        <img src={image} alt={t[i + 1]} /></Link>)}</div>
    <div className="home-carousel-controls">{images.map((image, i) => <button key={image} type="button"
      aria-label={t[i + 1]} aria-pressed={index === i} onClick={() => setIndex(i)}><i /></button>)}
    </div>
  </section>;
}
