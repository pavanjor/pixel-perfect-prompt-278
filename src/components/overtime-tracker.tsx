import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays, CalendarCheck2, ChevronLeft, ChevronRight, Clock3, Coffee, Check, Eye, EyeOff, Settings2, CircleDollarSign, ClipboardList, Download, Pencil, Plus, Printer, ShieldCheck, Trash2, UserRound, X, Loader2, Info, MapPin, Home, Palette, RefreshCw, Sparkles, Share2, Bell, ChartNoAxesCombined } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAccount } from "./account-provider";
import { AccountDialog } from "./account-dialog";
import headerCompanion from "@/assets/header-companion.png.asset.json";
import { readDeviceShift, saveDeviceShift, readTheme, saveTheme, readDivisor, saveDivisor, type AppTheme } from "@/lib/device-preferences";
import { OvertimeReport } from "./overtime-report";
import { deliverFile } from "@/lib/download-file";
import { calculateDay, calculateSalary, DEFAULT_DEPARTURE, closingMonth, currency, DEFAULT_SATURDAY_MODE, DEFAULT_CLOSING_DAY, formatMinutes, hourlyRates, DEFAULT_PAY, DEFAULT_SHIFT, localDate, localTime, monthLabel, periodLabel, closingResolver, closingDayOf, type DayRecord, type DayType, type SaturdayMode, type GeoPoint, type PaySettings, type ShiftSettings } from "@/lib/overtime";
import { currentPosition, mapUrl } from "@/lib/geolocation";
import { flushQueue, periodDays, queueOp, readQueue, readSettings, storePeriod, storeSettings, type PendingOp } from "@/lib/offline-store";
import { monthBounds } from "@/lib/overtime";
import { saveClosingOverride, clearMonth, deleteDay, getSettings, listDays, saveDay, saveSettings, savePay } from "@/lib/overtime.functions";

export function OvertimeTracker() {
  const { user, ready } = useAccount();
  const [activeTab, setActiveTab] = useState<"home" | "register" | "salary" | "days">("home");
  const [personMood, setPersonMood] = useState<{ mood: PersonMood; n: number }>({ mood: "wake", n: 0 });
  function playMood(mood: PersonMood) { setPersonMood((m) => ({ mood, n: m.n + 1 })); }
  const [theme, setTheme] = useState<AppTheme>("material");
  const [deviceShift, setDeviceShift] = useState<ShiftSettings | null>(null);
  const [divisor, setDivisor] = useState(200);
  const [shiftOpen, setShiftOpen] = useState(false);
  const [workDaysDraft, setWorkDaysDraft] = useState<number[]>([1, 2, 3, 4, 5]);
  const owner = user?.id ?? "guest";
  const [date, setDate] = useState("");
  const [today, setToday] = useState("");
  const [month, setMonth] = useState("");
  const [arrival, setArrival] = useState("");
  const [departure, setDeparture] = useState(DEFAULT_DEPARTURE);
  const [arrivalMode, setArrivalMode] = useState<"auto" | "manual">("auto");
  const [departureMode, setDepartureMode] = useState<"fixed" | "manual">("fixed");
  const [showOvertime, setShowOvertime] = useState(false);
  const [showSalary, setShowSalary] = useState(false);
  const [type, setType] = useState<DayType>("auto");
  const [filter, setFilter] = useState("todos");
  const [accountOpen, setAccountOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [pdf, setPdf] = useState<{ blob: Blob; month: string; days: DayRecord[]; mode: SaturdayMode } | null>(null);
  const [pdfError, setPdfError] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [confirmation, setConfirmation] = useState<{ kind: "day"; day: DayRecord } | { kind: "month"; month: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [saveGps, setSaveGps] = useState(false);
  const [editingLocation, setEditingLocation] = useState<GeoPoint | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [payDraft, setPayDraft] = useState({ salary: "", socialSecurityPct: "", hazardPct: "", foodAllowance: "", divisor: "200" });
  const persistPay = useServerFn(savePay);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shiftDraft, setShiftDraft] = useState({ start: "", end: "", lunch: "" });
  const fetchDays = useServerFn(listDays);
  const persistDay = useServerFn(saveDay);
  const removeDay = useServerFn(deleteDay);
  const removeMonth = useServerFn(clearMonth);
  const fetchSettings = useServerFn(getSettings);
  const persistSettings = useServerFn(saveSettings);
  const persistOverride = useServerFn(saveClosingOverride);
  const queryClient = useQueryClient();
  useEffect(() => {
    const current = localDate();
    setDate(current); setToday(current); setMonth(closingMonth(current, DEFAULT_CLOSING_DAY)); setArrival(localTime());
    try { setSaveGps(localStorage.getItem("horas-extras:gps") === "1"); } catch { /* storage blocked */ }
  }, []);
  useEffect(() => { setTheme(readTheme()); }, []);
  useEffect(() => { setDeviceShift(readDeviceShift(owner)); setDivisor(readDivisor(owner)); }, [owner]);
  useEffect(() => { document.documentElement.dataset['theme'] = theme; }, [theme]);
  function toggleTheme() {
    const next = theme === "material" ? "mint" : "material";
    setTheme(next); try { saveTheme(next); } catch { toast.error("Não foi possível guardar o tema neste celular."); }
  }
  function selectTab(tab: "home" | "register" | "salary" | "days") {
    if (tab === "register") playMood("walk");
    setActiveTab(tab); window.scrollTo({ top: 0, behavior: "instant" });
  }
  async function shareApp() {
    try {
      const url = window.location.origin;
      if (navigator.share) await navigator.share({ title: "Minhas Horas Extras", url });
      else { await navigator.clipboard.writeText(url); toast.success("Link copiado."); }
    } catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) toast.error("Não foi possível compartilhar."); }
  }
  const settingsKey = ["overtime-settings", user?.id] as const;
  const settingsQuery = useQuery({
    queryKey: settingsKey,
    queryFn: async () => {
      if (!user) throw new Error("Entre na sua conta.");
      const uid = user.id;
      try { const settings = await fetchSettings(); storeSettings(uid, settings); return settings; }
      catch (error) { const cached = readSettings(uid); if (cached && isNetworkError(error)) return cached; throw error; }
    },
    enabled: ready && Boolean(user),
    staleTime: 30_000,
    retry: 1,
    networkMode: "always",
  });
  const closingDay = user ? (settingsQuery.data?.closingDay ?? DEFAULT_CLOSING_DAY) : DEFAULT_CLOSING_DAY;
  const overrides = user ? (settingsQuery.data?.closingOverrides ?? {}) : {};
  const closing = closingResolver(closingDay, overrides);
  const closingSignature = JSON.stringify([closingDay, overrides]);
  const queryKey = ["overtime-days", user?.id, month, closingSignature];
  const daysQuery = useQuery({
    queryKey,
    queryFn: async () => {
      if (!user) throw new Error("Entre na sua conta.");
      const uid = user.id;
      const bounds = monthBounds(month, closing);
      try {
        if (readQueue(uid).length && navigator.onLine) await syncPending();
        const rows = await fetchDays({ data: { month } });
        storePeriod(uid, bounds.first, bounds.next, rows);
        return periodDays(uid, bounds.first, bounds.next);
      } catch (error) {
        if (isNetworkError(error)) return periodDays(uid, bounds.first, bounds.next);
        throw error;
      }
    },
    enabled: ready && Boolean(user) && Boolean(month) && (!user || settingsQuery.isSuccess),
    staleTime: 30_000,
    retry: 1,
    networkMode: "always",
  });
  const [pendingCount, setPendingCount] = useState(0);
  const [online, setOnline] = useState(true);
  async function syncPending() {
    if (!user) return 0;
    const uid = user.id;
    const sent = await flushQueue(uid, (op: PendingOp) => op.kind === "save" ? persistDay({ data: op.day }) : op.kind === "delete" ? removeDay({ data: { id: op.id } }) : removeMonth({ data: { month: op.month } }));
    setPendingCount(readQueue(uid).length);
    return sent;
  }
  useEffect(() => {
    if (!ready || !user) { setPendingCount(0); return; }
    setOnline(navigator.onLine); setPendingCount(readQueue(user.id).length);
    const goOnline = () => {
      setOnline(true);
      void syncPending().then((sent) => {
        if (sent) { toast.success("Lançamentos feitos sem internet foram enviados."); void queryClient.invalidateQueries({ queryKey: ["overtime-days", user.id] }); }
      }).catch(() => setPendingCount(readQueue(user.id).length));
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline); window.addEventListener("offline", goOffline);
    if (navigator.onLine) goOnline();
    return () => { window.removeEventListener("online", goOnline); window.removeEventListener("offline", goOffline); };
  }, [ready, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (today) setMonth(closingMonth(today, closingResolver(closingDay, overrides))); }, [today, closingSignature]); // eslint-disable-line react-hooks/exhaustive-deps
  const saturdayMode = user ? (settingsQuery.data?.saturdayMode ?? DEFAULT_SATURDAY_MODE) : DEFAULT_SATURDAY_MODE;
  const days = user ? (daysQuery.data ?? []) : [];
  const pay: PaySettings = user ? (settingsQuery.data?.pay ?? DEFAULT_PAY) : DEFAULT_PAY;
  const shift: ShiftSettings = deviceShift ?? (user ? (settingsQuery.data?.shift ?? DEFAULT_SHIFT) : DEFAULT_SHIFT);
  const workDaysLabel = shift.workDays ? ([1, 2, 3, 4, 5, 6, 0].filter((day) => shift.workDays?.includes(day)).map((day) => ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"][day]).join(" · ") || "Sem dias fixos") : "Seg a Sex";
  const lunchLabel = `${Math.floor(shift.lunchMinutes / 60)}h${String(shift.lunchMinutes % 60).padStart(2, "0")}`;
  useEffect(() => { if (departureMode === "fixed") setDeparture(shift.end); }, [shift.end, departureMode]);
  const rates = hourlyRates(pay.salary, divisor);
  const calculated = days.map((day) => ({ ...day, result: calculateDay(day, { saturdayMode, salary: pay.salary, divisor, shift }) }));
  const total50 = calculated.filter((day) => day.result.rate === 50).reduce((total, day) => total + day.result.minutes, 0);
  const total100 = calculated.filter((day) => day.result.rate === 100).reduce((total, day) => total + day.result.minutes, 0);
  const value50 = total50 / 60 * rates.h50;
  const value100 = total100 / 60 * rates.h100;
  const salary = calculateSalary(value50 + value100, pay);
  const overtimeMoney = (value: number) => showOvertime ? currency(value) : "••••••";
  const salaryMoney = (value: number) => showSalary ? currency(value) : "••••••";
  const visible = calculated.filter((day) => filter === "todos" || String(day.result.rate) === filter);
  let preview = null;
  try { if (date && arrival && departure) preview = calculateDay({ date, arrival, departure, type }, { saturdayMode, salary: pay.salary, divisor, shift }); } catch { /* Validation is shown on submit. */ }
  const busy = saving || deleting;
  const loading = !ready || (Boolean(user) && daysQuery.isPending);
  const hasExisting = days.some((day) => day.date === date);
  const reportReady = Boolean(user && month) && !daysQuery.isFetching && !daysQuery.isPending && !daysQuery.isError && !settingsQuery.isFetching && !settingsQuery.isPending && !settingsQuery.isError && !settingsSaving;
  const pdfReady = reportReady && pdf?.month === month && pdf.days === daysQuery.data && pdf.mode === saturdayMode;
  useEffect(() => {
    let cancelled = false;
    setPdf(null); setPdfError(false);
    if (!printOpen || !reportReady || !daysQuery.data) return;
    const records = daysQuery.data;
    void import("@/lib/overtime-pdf").then(({ createOvertimePdf }) => createOvertimePdf(month, records, saturdayMode, closing, pay.salary, shift, divisor)).then((blob) => {
      if (!cancelled) setPdf({ blob, month, days: records, mode: saturdayMode });
    }).catch(() => { if (!cancelled) setPdfError(true); });
    return () => { cancelled = true; };
  }, [printOpen, reportReady, month, daysQuery.data, saturdayMode, closingSignature, pay.salary, divisor, shift.start, shift.end, shift.lunchMinutes, JSON.stringify(shift.workDays)]); // eslint-disable-line react-hooks/exhaustive-deps

  async function changeSaturdayMode(mode: SaturdayMode) { await changeSettings({ saturdayMode: mode, closingDay }, "Configuração de sábado atualizada."); }
  async function changeClosingDay(day: number) {
    await changeSettings({ saturdayMode, closingDay: day }, "Fechamento do mês atualizado.");
  }
  async function changeMonthClosing(value: string) {
    if (!user) { setAccountOpen(true); return; }
    setSettingsSaving(true);
    try {
      await persistOverride({ data: { month, closingDay: value === "default" ? null : Number(value) } });
      await queryClient.invalidateQueries({ queryKey: settingsKey });
      toast.success("Fechamento deste mês atualizado.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível salvar."); }
    finally { setSettingsSaving(false); }
  }
  async function changeSettings(next: { saturdayMode: SaturdayMode; closingDay: number }, message: string) {
    if (!user) { setAccountOpen(true); return; }
    const previous = { saturdayMode, closingDay, closingOverrides: overrides, pay, shift: settingsQuery.data?.shift };
    setSettingsSaving(true);
    try {
      await queryClient.cancelQueries({ queryKey: settingsKey });
      queryClient.setQueryData(settingsKey, { ...next, closingOverrides: overrides, pay, shift: settingsQuery.data?.shift });
      await persistSettings({ data: next });
      await queryClient.invalidateQueries({ queryKey: settingsKey });
      toast.success(message);
    } catch (error) {
      queryClient.setQueryData(settingsKey, previous);
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar a configuração.");
    } finally { setSettingsSaving(false); }
  }

  function toggleGps(on: boolean) {
    setSaveGps(on);
    try { localStorage.setItem("horas-extras:gps", on ? "1" : "0"); } catch { /* storage blocked */ }
    if (on) void currentPosition(10000).then((p) => { if (!p) toast.error("Não foi possível acessar o GPS. Verifique a permissão de localização do celular."); });
  }
  function openPay() {
    if (!user) { setAccountOpen(true); return; }
    setPayDraft({ salary: String(pay.salary), socialSecurityPct: String(pay.socialSecurityPct), hazardPct: String(pay.hazardPct), foodAllowance: String(pay.foodAllowance), divisor: String(divisor) });
    setPayOpen(true);
  }
  async function submitPay(event: FormEvent) {
    event.preventDefault();
    const num = (v: string) => Number(v.replace(",", "."));
    const next = { salary: num(payDraft.salary), socialSecurityPct: num(payDraft.socialSecurityPct), hazardPct: num(payDraft.hazardPct), foodAllowance: num(payDraft.foodAllowance) };
    if (Object.values(next).some((v) => !Number.isFinite(v) || v < 0) || next.socialSecurityPct > 100 || next.hazardPct > 100) { toast.error("Confira os valores informados."); return; }
    const nextDivisor = num(payDraft.divisor);
    if (!Number.isFinite(nextDivisor) || nextDivisor < 1 || nextDivisor > 744) { toast.error("Informe um divisor entre 1 e 744 horas."); return; }
    setSettingsSaving(true);
    try {
      await persistPay({ data: next });
      queryClient.setQueryData(settingsKey, (old: typeof settingsQuery.data) => old ? { ...old, pay: next } : old);
      await queryClient.invalidateQueries({ queryKey: settingsKey });
      saveDivisor(owner, nextDivisor); setDivisor(nextDivisor);
      setPayOpen(false); toast.success("Salário atualizado.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível salvar o salário."); }
    finally { setSettingsSaving(false); }
  }
  function openSettings() { setSettingsOpen(true); }
  function openShift() {
    setShiftDraft({ start: shift.start, end: shift.end, lunch: String(shift.lunchMinutes) });
    setWorkDaysDraft(shift.workDays ?? [1, 2, 3, 4, 5]);
    setSettingsOpen(false); setShiftOpen(true);
  }
  async function submitShift(event: FormEvent) {
    event.preventDefault();
    const next = { start: shiftDraft.start, end: shiftDraft.end, lunchMinutes: Number(shiftDraft.lunch), workDays: [...workDaysDraft].sort((a, b) => a - b) };
    try {
      saveDeviceShift(owner, next); setDeviceShift(next); setShiftOpen(false);
      toast.success("Meu turno salvo neste celular.");
    } catch { toast.error("Confira os horários e o almoço. A saída deve ser depois da entrada."); }
  }
  function navigateMonth(delta: number) {
    if (!month) return;
    const next = new Date(`${month}-01T12:00:00`);
    next.setMonth(next.getMonth() + delta);
    setMonth(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`);
    setFilter("todos");
  }
  function resetForm() { setDate(today); setArrival(localTime()); setArrivalMode("auto"); setDeparture(shift.end); setDepartureMode("fixed"); setType("auto"); setEditing(false); setEditingLocation(null); setFormError(""); }
  async function submit(event: FormEvent) {
    event.preventDefault(); setFormError("");
    if (!user) { setAccountOpen(true); return; }
    let dayMinutes = 0;
    try { dayMinutes = calculateDay({ date, arrival, departure, type }).minutes; }
    catch (error) { setFormError(error instanceof Error ? error.message : "Confira os horários."); return; }
    const updating = editing || hasExisting;
    setSaving(true);
    try {
      const location = saveGps && type !== "folga" && !editing ? await currentPosition() : editingLocation;
      if (saveGps && !editing && type !== "folga" && !location) toast.error("Localização não obtida. O dia será salvo sem GPS.");
      const day = { date, arrival, departure, type, location };
      let offline = false;
      try { if (!navigator.onLine) throw new TypeError("offline"); await persistDay({ data: day }); }
      catch (error) { if (!isNetworkError(error)) throw error; queueOp(user.id, { kind: "save", day }); offline = true; setPendingCount(readQueue(user.id).length); }
      const targetMonth = closingMonth(date, closing);
      setMonth(targetMonth); setFilter("todos"); setEditing(false); setEditingLocation(null);
      await queryClient.invalidateQueries({ queryKey: ["overtime-days", user.id] });
      playMood(dayMinutes > 0 ? "goal" : updating ? "saved2" : "saved");
      toast.success(offline ? "Dia salvo no celular. Será enviado quando houver internet." : "Dia salvo com sucesso!");
    } catch (error) { setFormError(error instanceof Error ? error.message : "Não foi possível salvar."); }
    finally { setSaving(false); }
  }
  function editDay(day: DayRecord) {
    selectTab("register");
    setArrivalMode("manual"); setDepartureMode("manual"); setDate(day.date); setArrival(day.arrival); setDeparture(day.departure); setType(day.type); setEditingLocation(day.location ?? null); setEditing(true); setFormError("");
    document.getElementById("day-form")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
  }
  async function confirmDelete() {
    if (!confirmation || !user) return;
    setDeleting(true);
    try {
      const op: PendingOp = confirmation.kind === "day" ? { kind: "delete", id: confirmation.day.id, date: confirmation.day.date } : { kind: "clear", month: confirmation.month, ...monthBounds(confirmation.month, closing) };
      try {
        if (!navigator.onLine || op.kind === "delete" && op.id.startsWith("offline-")) throw new TypeError("offline");
        if (op.kind === "delete") await removeDay({ data: { id: op.id } }); else if (op.kind === "clear") await removeMonth({ data: { month: op.month } });
      } catch (error) { if (!isNetworkError(error)) throw error; queueOp(user.id, op); setPendingCount(readQueue(user.id).length); }
      await queryClient.invalidateQueries({ queryKey: ["overtime-days", user.id] });
      setConfirmation(null); resetForm(); toast.success("Lançamentos atualizados.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível excluir."); }
    finally { setDeleting(false); }
  }

  return <div className={`app-shell tab-${activeTab}`}>
    {user && (!online || pendingCount > 0) && <div className="offline-banner" role="status">{online ? `Enviando ${pendingCount} lançamento(s) feito(s) sem internet…` : `Sem internet · os lançamentos ficam salvos no celular${pendingCount ? ` (${pendingCount} aguardando envio)` : ""}.`}</div>}
    <div className="mint-header">
    <header className="topbar">
      <div className="brand"><span className="brand-symbol"><Clock3 size={23} /></span><span>MINHAS HORAS EXTRAS</span></div>
      <div className="topbar-actions"><Button variant="ghost" size="icon" aria-label="Compartilhar aplicativo" title="Compartilhar" onClick={() => void shareApp()}><Share2 /></Button><Button variant="ghost" size="icon" className="notification-button" aria-label="Configurações" title="Configurações" onClick={openSettings}><Bell /><i /></Button><Button variant="outline" className="account-button" aria-label={user ? "Minha conta" : "Entrar"} title={user ? "Minha conta" : "Entrar"} onClick={() => setAccountOpen(true)}><UserRound /></Button></div>
    </header>
      <div className="page-heading">
        <div className="heading-copy"><p className="eyebrow">SEU TEMPO TEM VALOR</p><h1>{activeTab === "salary" ? "Horas e salário" : activeTab === "days" ? "Dias lançados" : "Minhas horas extras"}</h1><Button variant="ghost" size="icon" className="theme-switch" aria-label="Alternar tema" title={theme === "material" ? "Usar tema verde menta" : "Usar tema Material You"} onClick={toggleTheme}><Palette /></Button></div>
        <div className="header-illustration"><HeaderPerson key={personMood.n} mood={personMood.mood} /></div>
      </div>
    </div>
    <main>
      {(activeTab === "home" || activeTab === "register") && <section className="my-shift" aria-label="Meu turno"><div className="shift-details"><span><Clock3 /> Turno {shift.start} às {shift.end}</span><i /><span><Coffee /> Almoço {lunchLabel}<small>• {workDaysLabel}</small></span></div><Button variant="sunshine" size="icon" title="Editar dias da semana e turno" aria-label="Editar dias da semana" onClick={openShift}><Pencil /></Button></section>}
      <div className="month-picker"><Button variant="ghost" size="icon" aria-label="Mês anterior" title="Mês anterior" onClick={() => navigateMonth(-1)}><ChevronLeft /></Button><div className="month-name"><CalendarDays size={18} /><div><strong>{month ? monthLabel(month) : "Mês atual"}</strong><span>Fechamento dia {month ? closingDayOf(month, closing) : closingDay}{month && overrides[month] ? " · exceção" : ""}</span></div></div><Button variant="ghost" size="icon" aria-label="Próximo mês" title="Próximo mês" onClick={() => navigateMonth(1)}><ChevronRight /></Button></div>
      {activeTab === "home" && <section className="home-summary" aria-label="Resumo acumulado"><h2><CalendarDays /> RESUMO DE {month ? monthLabel(month).toLocaleUpperCase("pt-BR") : "STE MÊS"}</h2><p>Horas extras acumuladas</p><div className="accumulated-hours"><Sparkles /><strong>{loading ? "—" : `${Math.floor((total50 + total100) / 60)}h ${String((total50 + total100) % 60).padStart(2, "0")}min`}</strong><span>Total de horas extras este mês · Fechamento dia {month ? closingDayOf(month, closing) : closingDay}</span><div className="hours-meter"><span /><span /></div><small>{formatMinutes(total50)} a 50% · {formatMinutes(total100)} a 100%</small></div></section>}
      <div className="dashboard-grid">
        <section className="entry-form" id="day-form" hidden={activeTab !== "register" && activeTab !== "home"}>
          <h2 className="section-title"><span className="section-icon"><Plus /></span>{editing ? "Editar lançamento" : "Registrar dia"}</h2>
          <form onSubmit={submit}>
            <label className="field-label" htmlFor="work-date"><CalendarDays /> Data do trabalho</label>
            <Input className="tracker-input" id="work-date" type="date" value={date} disabled={editing || busy} required onChange={(event) => setDate(event.target.value)} />
            <div className="time-fields"><div><label className="field-label" htmlFor="arrival"><Clock3 /> Chegada</label><Input className="tracker-input" id="arrival" type="time" value={arrival} readOnly={arrivalMode === "auto"} disabled={type === "folga" || busy} required onChange={(event) => setArrival(event.target.value)} /><div className="time-mode" aria-label="Modo de entrada"><Button type="button" variant={arrivalMode === "auto" ? "default" : "outline"} aria-pressed={arrivalMode === "auto"} disabled={busy || type === "folga"} onClick={() => { setArrivalMode("auto"); setArrival(localTime()); }}><Clock3 /> Agora</Button><Button type="button" variant={arrivalMode === "manual" ? "default" : "outline"} aria-pressed={arrivalMode === "manual"} disabled={busy || type === "folga"} onClick={() => setArrivalMode("manual")}><Pencil /> Manual</Button></div></div><div><label className="field-label" htmlFor="departure"><Clock3 /> Saída</label><Input className="tracker-input" id="departure" type="time" value={departure} readOnly={departureMode === "fixed"} disabled={type === "folga" || busy} required onChange={(event) => setDeparture(event.target.value)} /><div className="time-mode" aria-label="Modo de saída"><Button type="button" variant={departureMode === "fixed" ? "default" : "outline"} aria-pressed={departureMode === "fixed"} disabled={busy || type === "folga"} onClick={() => { setDepartureMode("fixed"); setDeparture(shift.end); }}>{shift.end}</Button><Button type="button" variant={departureMode === "manual" ? "default" : "outline"} aria-pressed={departureMode === "manual"} disabled={busy || type === "folga"} onClick={() => setDepartureMode("manual")}><Pencil /> Manual</Button></div></div></div>
            <label className="gps-toggle"><input type="checkbox" checked={saveGps} disabled={busy} onChange={(event) => toggleGps(event.target.checked)} /><MapPin /> Salvar localização GPS no registro</label>
            {editing && editingLocation && <p className="settings-note">Localização registrada mantida.</p>}
            <label className="field-label" htmlFor="day-type">Tipo do dia</label>
            <select className="day-select" id="day-type" value={type} disabled={busy} onChange={(event) => setType(event.target.value as DayType)}><option value="auto">Automático pela data</option><option value="feriado">Feriado · 100%</option><option value="folga">Folga / Não trabalhei</option></select>
            <Button className="save-button" variant={editing || hasExisting ? "default" : "sunshine"} type="submit" disabled={!ready || busy || !date}>{saving ? <Loader2 className="animate-spin" /> : <ClipboardList />}{saving ? (saveGps && !editing ? "Obtendo localização…" : "Salvando…") : editing || hasExisting ? "Atualizar dia" : "Salvar registro"}</Button>
            <div className="calculation-preview"><span>{preview?.rate === 100 ? "100% · sem desconto de almoço" : preview?.rate === 0 ? (type === "folga" ? "Dia de folga" : "Sábado não contabilizado") : !shift.workDays && date && new Date(`${date}T12:00:00`).getDay() === 6 ? "Sábado · dia inteiro a 50%" : "Prévia de horas extras · 50%"}</span><strong>{preview ? `${formatMinutes(preview.minutes)} · ${overtimeMoney(preview.value)}` : "—"}</strong></div>
            {editing && <Button variant="ghost" className="w-full mt-2" onClick={resetForm} type="button"><X /> Cancelar edição</Button>}
            {formError && <p className="error-text" role="alert">{formError}</p>}
            <p className="form-note">{user ? "Seus lançamentos ficam salvos na sua conta e funcionam sem internet." : "Entre na sua conta para guardar os lançamentos."}</p>
          </form>
        </section>
        <section className="summary-section" aria-label="Resumo do mês" hidden={activeTab !== "salary"}>
          <div className="salary-toolbar"><Button variant="outline" onClick={() => selectTab("days")}><CalendarCheck2 /> Dias lançados</Button><Button onClick={() => { const day = days.find((d) => d.date === date) ?? days[0]; if (day) editDay(day); else selectTab("register"); }}><RefreshCw /> Atualizar dia</Button></div>
          <div className="summary-heading"><h2 className="section-title"><CircleDollarSign /> Horas extras do mês</h2><Button variant="ghost" size="icon" aria-label={showOvertime ? "Ocultar valores de horas extras" : "Mostrar valores de horas extras"} title={showOvertime ? "Ocultar valores de horas extras" : "Mostrar valores de horas extras"} aria-pressed={showOvertime} onClick={() => setShowOvertime((value) => !value)}>{showOvertime ? <Eye /> : <EyeOff />}</Button></div>
          <div className="summary-grid">
            <article className="summary-stat"><span className="rate-label"><i className="rate-dot" /> ADICIONAL 50%</span><h3>{loading ? "—" : formatMinutes(total50)}</h3><p>{shift.workDays ? "Nos seus dias de trabalho" : saturdayMode === "50" ? "Segunda a sexta e sábados" : "Segunda a sexta"}</p><strong>{loading ? "—" : overtimeMoney(value50)}</strong></article>
            <article className="summary-stat premium"><span className="rate-label"><i className="rate-dot" /> ADICIONAL 100%</span><h3>{loading ? "—" : formatMinutes(total100)}</h3><p>{shift.workDays ? "Dias de descanso e feriados" : saturdayMode === "100" ? "Sábados, domingos e feriados" : "Domingos e feriados"}</p><strong>{loading ? "—" : overtimeMoney(value100)}</strong></article>
          </div>
          <div className="total-earnings"><div><span>Total de horas extras</span><strong data-testid="total-earnings">{loading ? "—" : overtimeMoney(value50 + value100)}</strong></div><span className="earnings-icon"><CircleDollarSign size={25} /></span></div>
          <p className="summary-footnote"><Info size={14} /> Divisor {divisor}h <Button variant="ghost" size="icon" title="Editar divisor" aria-label="Editar divisor" onClick={openPay}><Pencil /></Button></p>
          <section className="salary-section" aria-label="Resumo do salário"><div className="summary-heading"><h2 className="section-title"><CircleDollarSign /> Salário</h2><div className="flex items-center"><Button variant="ghost" size="icon" aria-label="Editar salário e descontos" title="Editar salário e descontos" disabled={!ready || settingsSaving} onClick={openPay}><Pencil /></Button><Button variant="ghost" size="icon" aria-label={showSalary ? "Ocultar valores do salário" : "Mostrar valores do salário"} title={showSalary ? "Ocultar valores do salário" : "Mostrar valores do salário"} aria-pressed={showSalary} onClick={() => setShowSalary((value) => !value)}>{showSalary ? <Eye /> : <EyeOff />}</Button></div></div><dl className="salary-lines"><div><dt>Salário Base</dt><dd>{salaryMoney(salary.base)}</dd></div><div><dt>Previdência · {pay.socialSecurityPct.toLocaleString("pt-BR")}% do base</dt><dd className="salary-deduction">{showSalary ? `− ${currency(salary.socialSecurity)}` : "••••••"}</dd></div><div><dt>Auxílio alimentação</dt><dd className="salary-deduction">{showSalary ? `− ${currency(salary.foodAllowance)}` : "••••••"}</dd></div><div><dt>Periculosidade · {pay.hazardPct.toLocaleString("pt-BR")}% do base</dt><dd className="salary-addition">{showSalary ? `+ ${currency(salary.hazardPay)}` : "••••••"}</dd></div><div><dt>Hora Extra</dt><dd>{loading ? "—" : overtimeMoney(salary.overtime)}</dd></div></dl><div className="salary-total"><span>Total final estimado</span><strong data-testid="salary-total">{loading ? "—" : showSalary && showOvertime ? currency(salary.total) : "••••••"}</strong></div></section>
        </section>
      </div>
      <section className="days-section" hidden={activeTab !== "days"}>
        <div className="days-heading"><h2 className="section-title"><ClipboardList /> Dias lançados <span className="count-badge">{days.length}</span></h2><span className="text-xs text-right text-muted-foreground">{month ? periodLabel(month, closing) : ""}</span></div>
        <div className="filter-bar"><div className="filter-group" aria-label="Filtrar lançamentos">{[{ id: "todos", label: "Todos" }, { id: "50", label: "Só 50%" }, { id: "100", label: "Só 100%" }].map((item) => <Button key={item.id} variant={filter === item.id ? "secondary" : "ghost"} className="filter-button" aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}</Button>)}</div><div className="flex items-center gap-1"><Button variant="ghost" size="icon" title="Imprimir histórico" aria-label="Imprimir histórico" disabled={!ready || busy || !month} onClick={() => { if (!user) { setAccountOpen(true); return; } setPrintOpen(true); }}><Printer /></Button><Button variant="ghost" size="icon" title="Limpar mês selecionado" aria-label="Limpar mês selecionado" disabled={busy || days.length === 0} onClick={() => setConfirmation({ kind: "month", month })}><Trash2 /></Button></div></div>
        {loading ? <div className="empty-state"><Loader2 className="animate-spin" /><strong>Carregando seus dias…</strong></div> : daysQuery.isError && user ? <div className="empty-state"><strong>Não foi possível carregar seus dias.</strong><Button variant="outline" onClick={() => daysQuery.refetch()}>Tentar novamente</Button></div> : visible.length === 0 ? <div className="empty-state"><CalendarCheck2 /><strong>{filter !== "todos" ? "Nenhum dia com este adicional" : "Nenhum dia lançado neste mês"}</strong><p>{user ? "Seu próximo lançamento aparecerá aqui." : "Seus dias e valores, reunidos em um só lugar."}</p></div> : <div className="day-list">{visible.map((day) => <article className={`day-record ${day.result.rate === 100 ? "premium" : day.result.rate === 0 ? "off" : ""}`} key={day.id}>
          <div><div className="record-date">{new Date(`${day.date}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}{day.date === today && <span className="today-badge">Hoje</span>}</div><div className="record-sub">{new Date(`${day.date}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long" })} · {day.result.rate === 0 ? (day.type === "folga" ? "Folga" : "Sábado não contabilizado") : day.type === "feriado" ? "Feriado · 100%" : `${day.result.rate}%`}</div></div>
          <div className="record-hours">{day.type === "folga" ? <span>Não trabalhei</span> : <><span><small>Chegada</small>{day.arrival}</span><span><small>Saída</small>{day.departure}</span><span><small>Almoço</small>{day.result.rate === 100 || (!shift.workDays && new Date(`${day.date}T12:00:00`).getDay() === 6) ? "—" : lunchLabel}</span></>}{day.location && <a className="record-location" href={mapUrl(day.location)} target="_blank" rel="noreferrer"><MapPin /> Ver local{day.location.accuracy !== null ? ` · ±${day.location.accuracy} m` : ""}</a>}</div>
          <div className="record-value"><span className="extras-badge">{formatMinutes(day.result.minutes)} Extras</span><strong>{overtimeMoney(day.result.value)}</strong></div>
          <div className="record-actions"><Button variant="warm" aria-label={`Editar ${day.date}`} title="Editar dia" disabled={busy} onClick={() => editDay(day)}><Pencil /> Editar</Button><Button variant="warm" aria-label={`Excluir ${day.date}`} title="Excluir dia" disabled={busy} onClick={() => setConfirmation({ kind: "day", day })}><Trash2 /> Excluir</Button><Button variant="warm" title="Imprimir histórico" aria-label={`Imprimir histórico de ${day.date}`} onClick={() => setPrintOpen(true)}><Printer /> Imprimir</Button></div>
        </article>)}</div>}
      </section>
    </main>
    <nav className="bottom-tabs" aria-label="Abas principais">{([{ id: "home", label: "Início", icon: Home }, { id: "register", label: "Registrar", icon: Plus }, { id: "salary", label: "Resumo", icon: ChartNoAxesCombined }] as const).map(({ id, label, icon: Icon }) => <Button key={id} variant="ghost" className={`bottom-tab ${activeTab === id || id === "salary" && activeTab === "days" ? "active" : ""}`} aria-current={activeTab === id ? "page" : undefined} onClick={() => selectTab(id)}><span className="tab-icon"><Icon /></span><span>{label}</span></Button>)}</nav>
    <footer className="app-footer"><span><ShieldCheck size={12} /> Seus registros são privados.</span><span>Hora 50%: {overtimeMoney(rates.h50)} · Hora 100%: {overtimeMoney(rates.h100)}</span></footer>
    <AccountDialog open={accountOpen} onOpenChange={setAccountOpen} />
    <Dialog open={printOpen} onOpenChange={setPrintOpen}><DialogContent className="account-modal"><DialogHeader><DialogTitle>Histórico do mês</DialogTitle><DialogDescription>Histórico completo do período selecionado.</DialogDescription></DialogHeader><div><label className="field-label" htmlFor="print-month">Mês de fechamento</label><Input id="print-month" type="month" className="tracker-input" value={month} onChange={(event) => { if (event.target.value) { setMonth(event.target.value); setFilter("todos"); } }} /><p className="settings-note">{month ? periodLabel(month, closing) : ""}</p></div><p className="text-sm text-muted-foreground">{daysQuery.isFetching || settingsQuery.isFetching ? "Carregando histórico…" : daysQuery.isError || settingsQuery.isError ? "Não foi possível carregar o histórico." : `${days.length} dias lançados · ${overtimeMoney(value50 + value100)}`}</p><div className="grid grid-cols-2 gap-2"><Button variant="outline" disabled={!reportReady} onClick={() => window.print()}><Printer /> Imprimir</Button><Button disabled={!pdfReady} onClick={() => { if (pdfReady && pdf) void deliverFile(pdf.blob, `horas-extras-${month}.pdf`).catch(() => toast.error("Não foi possível exportar o PDF.")); }}>{!pdfReady && reportReady && !pdfError ? <Loader2 className="animate-spin" /> : <Download />} Exportar PDF</Button></div>{pdfError && <p className="error-text" role="alert">Não foi possível gerar o PDF. Feche e abra o histórico para tentar novamente.</p>}</DialogContent></Dialog>
    <Dialog open={payOpen} onOpenChange={setPayOpen}><DialogContent className="account-modal"><DialogHeader><DialogTitle>Salário e descontos</DialogTitle><DialogDescription>Os valores das horas extras usam o salário base dividido pelo divisor escolhido.</DialogDescription></DialogHeader>
      <form className="pay-form" onSubmit={submitPay}>
        {([["salary", "Salário Base (R$)"], ["socialSecurityPct", "Previdência (% do base)"], ["hazardPct", "Periculosidade (% do base)"], ["foodAllowance", "Auxílio alimentação (R$ de desconto)"], ["divisor", "Divisor mensal (horas)"]] as const).map(([field, label]) => <div key={field}><label className="field-label" htmlFor={`pay-${field}`}>{label}</label><Input className="tracker-input" id={`pay-${field}`} inputMode="decimal" value={payDraft[field]} onChange={(event) => setPayDraft((d) => ({ ...d, [field]: event.target.value }))} required /></div>)}
        <Button className="save-button" type="submit" disabled={settingsSaving}>{settingsSaving ? <Loader2 className="animate-spin" /> : <Check />} Salvar</Button>
      </form></DialogContent></Dialog>
    <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}><DialogContent className="account-modal settings-modal"><DialogHeader><DialogTitle>Configurações</DialogTitle><DialogDescription>Turno, sábados e fechamento do mês.</DialogDescription></DialogHeader>
      <Button variant="warm" onClick={openShift}><Clock3 /> Editar meu turno e dias da semana</Button>
      <div className="settings-group">
            <div className="saturday-setting"><label className="field-label" htmlFor="saturday-mode"><Settings2 /> Sábado trabalhado</label><select className="day-select" id="saturday-mode" value={saturdayMode} disabled={Boolean(shift.workDays) || !ready || !user || busy || settingsSaving || settingsQuery.isPending} onChange={(event) => void changeSaturdayMode(event.target.value as SaturdayMode)}><option value="50">Contar o dia inteiro a 50%</option><option value="100">Contar o dia inteiro a 100%</option><option value="none">Não contabilizar</option></select><p className="settings-note">{settingsSaving ? "Salvando configuração…" : settingsQuery.isError ? "Não foi possível carregar sua configuração." : user ? (shift.workDays ? "Seu turno personalizado define os sábados: dia marcado = 50% fora do turno; desmarcado = 100%." : "A escolha vale para todos os sábados lançados.") : "Entre na sua conta para alterar esta configuração."}</p></div>
            <div className="saturday-setting"><label className="field-label" htmlFor="closing-day"><CalendarCheck2 /> Fechamento padrão do mês</label><select className="day-select" id="closing-day" value={closingDay} disabled={!ready || !user || busy || settingsSaving || settingsQuery.isPending} onChange={(event) => void changeClosingDay(Number(event.target.value))}>{Array.from({ length: 31 }, (_, index) => index + 1).map((day) => <option key={day} value={day}>Todo dia {day}</option>)}</select>
              <label className="field-label mt-3" htmlFor="month-closing"><CalendarDays /> Fechamento de {month ? monthLabel(month) : "este mês"}</label><select className="day-select" id="month-closing" value={month && overrides[month] ? String(overrides[month]) : "default"} disabled={!ready || !user || !month || busy || settingsSaving || settingsQuery.isPending} onChange={(event) => void changeMonthClosing(event.target.value)}><option value="default">Igual ao padrão · dia {closingDay}</option>{Array.from({ length: 31 }, (_, index) => index + 1).map((day) => <option key={day} value={day}>Só este mês · dia {day}</option>)}</select>
              <p className="settings-note">{user ? (month ? `Período: ${periodLabel(month, closing)}. Meses com menos dias fecham no último dia.` : "") : "Entre na sua conta para alterar o fechamento."}</p></div>
      </div>
    </DialogContent></Dialog>
    <Dialog open={shiftOpen} onOpenChange={setShiftOpen}><DialogContent className="account-modal shift-modal"><DialogHeader><DialogTitle>Quais dias você trabalha?</DialogTitle><DialogDescription>Meu turno</DialogDescription></DialogHeader>
      <form className="pay-form" onSubmit={submitShift}>
        <div className="weekday-picker">{([{ day: 1, label: "Seg" }, { day: 2, label: "Ter" }, { day: 3, label: "Qua" }, { day: 4, label: "Qui" }, { day: 5, label: "Sex" }, { day: 6, label: "Sáb" }, { day: 0, label: "Dom" }]).map(({ day, label }) => <Button key={day} type="button" variant="ghost" className={`weekday-choice ${workDaysDraft.includes(day) ? `selected ${day === 6 ? "saturday" : day === 0 ? "sunday" : ""}` : ""}`} aria-pressed={workDaysDraft.includes(day)} onClick={() => setWorkDaysDraft((old) => old.includes(day) ? old.filter((d) => d !== day) : [...old, day])}>{label}</Button>)}</div>
        <div className="time-fields"><div><label className="field-label" htmlFor="shift-start">Horário de entrada</label><Input className="tracker-input" id="shift-start" type="time" value={shiftDraft.start} onChange={(e) => setShiftDraft((d) => ({ ...d, start: e.target.value }))} required /></div><div><label className="field-label" htmlFor="shift-end">Saída</label><Input className="tracker-input" id="shift-end" type="time" value={shiftDraft.end} onChange={(e) => setShiftDraft((d) => ({ ...d, end: e.target.value }))} required /></div></div>
        <div><label className="field-label" htmlFor="shift-lunch">Almoço (minutos)</label><Input className="tracker-input" id="shift-lunch" type="number" min="0" max="600" inputMode="numeric" value={shiftDraft.lunch} onChange={(e) => setShiftDraft((d) => ({ ...d, lunch: e.target.value }))} required /></div>
        <Button type="submit" className="save-button"><Check /> Salvar meu turno</Button>
      </form></DialogContent></Dialog>
    <OvertimeReport month={month} days={days} saturdayMode={saturdayMode} closingDay={closing} salary={pay.salary} shift={shift} divisor={divisor} />
    <Dialog open={Boolean(confirmation)} onOpenChange={(open) => { if (!open && !deleting) setConfirmation(null); }}><DialogContent className="account-modal"><DialogHeader><DialogTitle>{confirmation?.kind === "month" ? "Limpar este período?" : "Excluir este dia?"}</DialogTitle><DialogDescription>{confirmation?.kind === "month" ? `Todos os seus lançamentos de ${periodLabel(confirmation.month, closing)} serão excluídos.` : `O lançamento de ${confirmation?.kind === "day" ? new Date(`${confirmation.day.date}T12:00:00`).toLocaleDateString("pt-BR") : ""} será excluído.`} Essa ação não pode ser desfeita.</DialogDescription></DialogHeader><div className="confirmation-actions"><Button variant="outline" disabled={deleting} onClick={() => setConfirmation(null)}>Cancelar</Button><Button variant="destructive" disabled={deleting} onClick={confirmDelete}><Trash2 />{deleting ? "Excluindo…" : "Excluir"}</Button></div></DialogContent></Dialog>
  </div>;
}
function isNetworkError(error: unknown) {
  return (typeof navigator !== "undefined" && !navigator.onLine) || error instanceof TypeError;
}

type PersonMood = "wake" | "walk" | "saved" | "saved2" | "goal";
const MOOD_MS: Record<PersonMood, number> = { wake: 2600, walk: 1400, saved: 2600, saved2: 2200, goal: 3000 };
function HeaderPerson({ mood }: { mood: PersonMood }) {
  const [active, setActive] = useState(true);
  useEffect(() => { const t = window.setTimeout(() => setActive(false), MOOD_MS[mood]); return () => window.clearTimeout(t); }, [mood]);
  const bubble = !active ? null : mood === "wake" ? "Oi! 👋" : mood === "saved" ? "Registrado! 👍" : mood === "saved2" ? "De novo! 👍👍" : mood === "goal" ? "Meta batida! 🎉" : null;
  return <div className={`person-stage ${active ? `person-${mood}` : "person-idle"}`}>
    {bubble && <span className="person-bubble" role="status">{bubble}</span>}
    {active && (mood === "saved" || mood === "goal") && <span className="person-confetti" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i} style={{ "--i": i } as React.CSSProperties} />)}</span>}
    {active && (mood === "saved" || mood === "saved2") && <span className="person-thumbs" aria-hidden="true"><b>👍</b>{mood === "saved2" && <b>👍</b>}</span>}
    <span className="person-float"><span className="person-act"><img className="header-person" src={headerCompanion.url} alt="Bonequinho sorridente" /></span></span>
  </div>;
}
