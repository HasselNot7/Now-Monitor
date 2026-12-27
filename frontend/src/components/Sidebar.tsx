import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Activity, BookOpen, ChevronRight, ExternalLink, LayoutDashboard, Menu,
  PanelsTopLeft, PlusCircle, Power, Table2, X } from "lucide-react";
import { Switch } from "@heroui/switch";
import { AccentPicker } from "./AccentPicker";
import { ProfileSwitcher } from "../widgets";
import { useShared } from "../shared";
import { overlayUrl } from "../api";

const links = [
  ["/status", "状态总览", LayoutDashboard],
  ["/editor", "版式编辑", PanelsTopLeft],
  ["/metrics", "指标总表", Table2],
  ["/custom", "自定义指标", PlusCircle],
  ["/start", "开始使用", BookOpen],
] as const;

export function Sidebar({onQuit}: { onQuit: () => void }) {
  const { auto, setAuto, refreshAll } = useShared();
  const [mobile, setMobile] = useState(false);
  const path = useLocation().pathname;
  useEffect(() => { setMobile(false); }, [path]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setMobile(false); }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  const brand = <Link to="/status" className="brand" title="Now Monitor">
    <span className="brand-logo"><Activity size={23} strokeWidth={2.5}/></span>
    <strong>Now Monitor</strong>
  </Link>;
  return <>
    <div className="mobile-bar">{brand}<button aria-label="切换导航" onClick={() => setMobile(!mobile)}>
      {mobile ? <X/> : <Menu/>}
    </button></div>
    {mobile && <button aria-label="关闭导航" className="nav-shade" onClick={() => setMobile(false)} />}
    <aside className={`navigation ${mobile ? "open" : ""}`}>
      <div className="brand-row">
        {brand}
      </div>
      <nav aria-label="主导航">
        <div className="nav-label">工作台</div>
        {links.map(([to, label, Icon]) =>
          <NavLink key={to} to={to} title={label} className="nav-link" onClick={() => setMobile(false)}>
            <Icon size={18}/><span>{label}</span>
          </NavLink>)}
      </nav>
      <div className="nav-profiles">
        <ProfileSwitcher onPublished={refreshAll}/>
      </div>
      <div className="nav-actions">
        <AccentPicker/>
        <div className="auto-row"><span>自动刷新</span>
          <Switch size="sm" isSelected={auto} onValueChange={setAuto} aria-label="自动刷新"/>
        </div>
        <a className="nav-link" href={overlayUrl} target="_blank" rel="noreferrer" title="打开叠加层">
          <ExternalLink size={18}/><span>打开叠加层</span><ChevronRight size={14}/>
        </a>
        <button className="nav-link quit" title="退出程序" onClick={onQuit}>
          <Power size={18}/><span>退出程序</span>
        </button>
      </div>
    </aside>
  </>;
}
