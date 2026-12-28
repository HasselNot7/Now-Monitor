import { useMemo } from "react";
import type { FreePos, OverlayConfig, WidgetsMeta } from "../types";
import { createWidget } from "./explode";
import { PresetThumb, thumbnailData } from "./TemplatePicker";
import { estHeight, widgetLabel } from "./widgetRegistry";

export function savedAssets(key:"favorites"|"recent"):string[] {
  try {
    const stored=JSON.parse(localStorage.getItem("studio."+key)||"[]");
    return Array.isArray(stored)?stored.filter(k=>typeof k==="string"):[];
  } catch { return []; }
}

export function AssetPreview({type,meta}:{type:string;meta:WidgetsMeta|null}) {
  const data=useMemo(()=>thumbnailData([],meta),[meta]);
  const layout=useMemo<OverlayConfig>(()=>{
    const widget=createWidget(type,0,data.metrics,meta);
    const pos=widget as FreePos;
    const h=estHeight(widget);
    const w=pos.w || (["icon","dynicon","gauge"].includes(type)?h:250);
    pos.x=6;pos.y=6;
    return {version:2,canvas:{w:w+12,h:h+12,mode:"free",theme:"onedark",font:"Inter",transparent:true},widgets:[widget]};
  },[type,data,meta]);
  return <div className="asset-preview">
    <PresetThumb data={data} cfg={layout} animate/>
    <div><strong>{widgetLabel(type,meta)}</strong><span>示例预览</span></div>
    <p title={meta?.widgets[type]?.summary}>{meta?.widgets[type]?.summary}</p>
  </div>;
}
