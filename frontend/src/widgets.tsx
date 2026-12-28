import { Button } from "@heroui/button";
import { Input } from "@heroui/input";
import { Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from "@heroui/modal";
import { useEffect, useRef, useState } from "react";
import { Layers, Link2, Plus, X } from "lucide-react";
import { api, overlayUrl } from "./api";
import { toast } from "./lib/toast";
import type { AidaStatus, Profile } from "./types";
import { Btn } from "./ui";
import { useShared } from "./shared";

/** 从 AIDA64 状态算出「哪里不对 + 怎么修」。文案接向导页的排障知识，分步列给用户。 */
export function troubleshoot(st: AidaStatus | null): { title: string; steps: string[] }[] {
  if (!st) return [];
  const out: { title: string; steps: string[] }[] = [];
  if (st.error) {
    out.push({ title: "读取状态出错", steps: [st.error, "在状态总览点击「刷新数据」重试"] });
    return out;
  }
  if (!st.running) {
    out.push({ title: "AIDA64 没在运行", steps: ["启动 AIDA64（Now Monitor 只读它的共享内存，不代它启动）", "启动后回到本页，点「刷新数据」"] });
  }
  if (st.running && !st.shm_readable) {
    out.push({
      title: "AIDA64 在跑，但共享内存读不到",
      steps: [
        "AIDA64 菜单：文件 → 偏好设置 → 硬件监视工具 → 外部程序",
        "勾选「启用 AIDA64 传感器支持」与「共享内存」",
        "确定后无需重启，回到本页点「刷新数据」",
      ],
    });
  }
  if (st.running && !st.ini) {
    out.push({ title: "没找到 AIDA64 配置文件", steps: ["绿色版请先完整启动一次 AIDA64（生成 ini）", "确认安装目录：现在识别为 " + (st.install || "未找到")] });
  }
  if (st.running && st.shm_readable && st.exported_ids.length === 0) {
    out.push({ title: "AIDA64 没有导出任何传感器", steps: ["AIDA64 菜单：工具 → 传感器窗口 → 在 SensorData 页勾选要导出的传感器", "勾选即写入共享内存，回到本页点「刷新数据」"] });
  }
  const net = st.windows_net_sampler;
  if (net?.error) {
    out.push({ title: "网卡实时采样异常", steps: ["这不影响 AIDA64 已导出的网络传感器", `采样器状态：${net.error || "未运行"}`] });
  }
  return out;
}

/** AIDA64 本身是否健康（不含网卡采样这类旁路问题）——决定状态点的颜色。 */
export function aidaIssue(st: AidaStatus | null): "ok" | "warn" | "bad" {
  if (!st) return "ok";
  if (!st.running || st.error) return "bad";
  if (!st.shm_readable || !st.ini || st.exported_ids.length === 0) return "warn";
  return "ok";
}

/** 连接排障弹窗：状态点的 warning/danger 可点开，分步 list-decimal 引导（NP 平台连通性同款）。 */
export function TroubleshootModal({ status, isOpen, onClose }: {
  status: AidaStatus | null; isOpen: boolean; onClose: () => void;
}) {
  const problems = troubleshoot(status);
  return (
    <Modal isOpen={isOpen} size="lg" onClose={onClose}>
      <ModalContent>
        {() => (
          <>
            <ModalHeader className="flex flex-col gap-1 text-xl">连接排障</ModalHeader>
            <ModalBody>
              {problems.length === 0 ? (
                <p className="text-sm leading-6 text-color-desc">一切正常 —— 没检测到连接问题。</p>
              ) : (
                <div className="flex flex-col gap-5">
                  {problems.map((p, i) => (
                    <div key={i} className="flex flex-col gap-2">
                      <div className="flex items-center gap-2">
                        <span className="size-2 rounded-full bg-warning shadow-[0_0_8px_var(--heroui-warning)]" />
                        <b className="text-sm font-bold text-foreground">{p.title}</b>
                      </div>
                      <ol className="ml-5 flex list-decimal flex-col gap-1.5 text-sm text-color-desc marker:text-default-500">
                        {p.steps.map((s, j) => <li key={j} className="leading-6">{s}</li>)}
                      </ol>
                    </div>
                  ))}
                </div>
              )}
            </ModalBody>
            <ModalFooter>
              <Btn variant="secondary" className="bg-[#27272a]" onPress={onClose}>知道了</Btn>
            </ModalFooter>
          </>
        )}
      </ModalContent>
    </Modal>
  );
}

const PREV_POS = "hwobs.preview.pos";
export function LivePreview({ url, canvasW, canvasH, onClose }: {
  url: string; canvasW: number; canvasH: number; onClose: () => void;
}) {
  const [pos, setPos] = useState(() => {
    try { return JSON.parse(localStorage.getItem(PREV_POS) || "null") as { x: number; y: number } | null; }
    catch { return null; }
  });
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);


  useEffect(() => { if (pos) localStorage.setItem(PREV_POS, JSON.stringify(pos)); }, [pos]);

  // 宽度固定 380，按画布真实比例缩放高度
  const W = Math.min(380, window.innerWidth - 20);
  const scale = canvasW > 0 ? Math.min(1, W / canvasW, (window.innerHeight - 80) / canvasH) : 1;
  const boxW = W;
  const boxH = canvasH * scale;

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as Element).closest("button")) return;
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: rect.left, oy: rect.top };
    (e.target as Element).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const x = Math.max(0, Math.min(window.innerWidth - boxW - 8, d.ox + e.clientX - d.sx));
    const y = Math.max(0, Math.min(window.innerHeight - 40, d.oy + e.clientY - d.sy));
    setPos({ x, y });
  };
  const onPointerUp = () => { dragRef.current = null; };

  const style: React.CSSProperties = pos
    ? { left: pos.x, top: pos.y, right: "auto", bottom: "auto" }
    : { right: 24, bottom: 24 };

  return (
    <div ref={boxRef} style={{...style, width:W}}
      className="fixed z-30 w-[380px] overflow-hidden rounded-xl border border-white/10 bg-[#1a1a1d] shadow-2xl"
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}>
      <div className="flex h-9 cursor-move items-center justify-between border-b border-white/[0.06] px-3 select-none">
        <span className="flex items-center gap-2 text-xs font-medium text-default-500">
          <span className="size-1.5 rounded-full bg-success shadow-[0_0_6px_var(--heroui-success)]" />
          实时预览 · {canvasW}×{canvasH}
        </span>
        <button type="button" onClick={onClose} title="关闭预览"
          className="grid size-5 place-items-center rounded text-default-500 transition-colors hover:bg-white/10 hover:text-foreground">
          <X size={13} />
        </button>
      </div>
      <div className="overflow-hidden bg-[#0e0f12]" style={{ height: boxH }}>
        <iframe title="叠加层实时预览" src={url} scrolling="no"
          className="pointer-events-none border-0"
          style={{ width: canvasW, height: canvasH, transform: `scale(${scale})`, transformOrigin: "0 0" }} />
      </div>
    </div>
  );
}

/** 侧栏版式档位切换器：药丸列表，点非生效档即切换发布（OBS 实时变），
 * 「存为档位」快照当前已发布版式，hover 出 ✕ 删除。 */
export function ProfileSwitcher({ onPublished }: { onPublished?: () => void }) {
  const { hw } = useShared();
  const [profiles, setProfiles] = useState<Profile[]>([]);

  const [saveOpen, setSaveOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => api.profiles().then(d => { setProfiles(d.profiles);  }).catch(() => {});
  useEffect(() => { load(); }, [hw?.layout_revision]);

  const activate = async (n: string) => {
    const profile = profiles.find(p => p.name === n);
    if (profile?.active && !profile.modified) return;
    if (profile?.modified && !confirm("恢复档位快照将替换已发布的改动，继续吗？")) return;
    setBusy(true);
    try {
      const rep = await api.activateProfile(n);
      if (rep.activated) {
        toast.success(`已切到档位：${n}`, { description: "叠加层将自动更新，画布尺寸变更需同步修改 OBS", timeout: 2500 });
        load(); onPublished?.();
      } else {
        toast.danger("切换失败", { description: rep.error, timeout: 6000 });
      }
    } catch (e) { toast.danger("请求失败", {description: String(e)}); }
    finally { setBusy(false); }
  };

  const save = async () => {
    setBusy(true);
    try {
      const rep = await api.saveProfile(name.trim());
      if (rep.saved) {
        toast.success(`已存为档位：${name.trim()}`, { timeout: 2200 });
        setSaveOpen(false); setName(""); load();
      } else {
        toast.danger("存档位失败", { description: rep.error, timeout: 6000 });
      }
    } catch (e) { toast.danger("请求失败", {description: String(e)}); }
    finally { setBusy(false); }
  };

  const del = async (n: string) => {
    if (!confirm('删除档位「' + n + '」？已发布版式不受影响。')) return;
    const rep = await api.removeProfile(n).catch(() => ({ removed: false, error: "无法连接服务" }));
    if (rep.removed) { toast.default(`已删除档位：${n}`); load(); }
    else toast.danger("删除失败", { description: rep.error, timeout: 6000 });
  };

  const copyProfileUrl = async (n: string) => {
    const url = `${overlayUrl}?profile=${encodeURIComponent(n)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success(`已复制「${n}」独立 OBS 链接`, { description: url, timeout: 2800 });
    } catch {
      toast.default(url);
    }
  };

  return (
    <div className="flex flex-col gap-2 px-3 pb-4">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-bold text-primary">
          <Layers size={13} /> 版式档位
        </span>
        <button type="button" onClick={() => setSaveOpen(true)} title="把当前已发布版式存成一个新档位"
          className="inline-flex cursor-pointer items-center gap-0.5 rounded px-1.5 py-0.5 text-xs text-default-500 transition-colors hover:bg-white/[0.06] hover:text-foreground">
          <Plus size={12} /> 存为
        </button>
      </div>
      {profiles.length === 0 ? <span className="text-xs text-color-desc">尚未保存档位</span> : (
        <div className="flex flex-wrap gap-1.5">
          {profiles.map(p => (
            <span key={p.name} className="group relative inline-flex max-w-full items-center break-all">
              <button type="button" disabled={busy} onClick={() => activate(p.name)}
                title={p.active ? "当前生效档位" : `切换到「${p.name}」并发布到 OBS`}
                className={`cursor-pointer rounded-full border px-2.5 py-1 pr-6 text-xs font-medium transition-all duration-150 ${
                  p.active
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-white/10 text-default-500 hover:border-primary/50 hover:text-foreground"
                }`}>
                {p.name}{p.modified ? " ·已改" : ""}
              </button>
              <button type="button" onClick={() => void copyProfileUrl(p.name)}
                title={`复制「${p.name}」独立 OBS 场景 URL（多场景同时挂载）`}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-default-400 transition-colors hover:text-primary">
                <Link2 size={11} />
              </button>
              <button type="button" onClick={() => del(p.name)} title={`删除档位「${p.name}」`}
                className="absolute -right-1 -top-1 hidden size-3.5 place-items-center rounded-full bg-[#3a3a40] text-[9px] text-default-500 hover:bg-danger hover:text-white group-hover:grid">
                <X size={9} />
              </button>
            </span>
          ))}
        </div>
      )}

      <Modal isOpen={saveOpen} size="sm" onOpenChange={o => { if (!o) setSaveOpen(false); }}>
        <ModalContent>
          {() => (
            <>
              <ModalHeader className="flex flex-col gap-1 text-xl">存为档位</ModalHeader>
              <ModalBody>
                <p className="text-sm leading-6 text-color-desc">
                  把当前已发布的版式快照成一个档位，之后可一键切回。
                </p>
                <Input label="档位名" placeholder="例如：全屏直播 / 角落小窗"
                  value={name} onValueChange={setName} variant="bordered"
                  onKeyDown={e => { if (e.key === "Enter" && !busy && name.trim()) save(); }} />
              </ModalBody>
              <ModalFooter>
                <Btn variant="secondary" className="bg-[#27272a]" onPress={() => setSaveOpen(false)}>取消</Btn>
                <Button color="primary" isDisabled={!name.trim() || busy} onPress={save}>保存</Button>
              </ModalFooter>
            </>
          )}
        </ModalContent>
      </Modal>
    </div>
  );
}
