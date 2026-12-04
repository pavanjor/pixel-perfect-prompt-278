import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDownToLine, ArrowUpFromLine, CalendarDays, CalendarCheck2, ChevronLeft, ChevronRight, Clock3, Coffee, Check, Eye, EyeOff, Settings2, CircleDollarSign, ClipboardList, Download, Pencil, Plus, Printer, ShieldCheck, Trash2, UserRound, X, Loader2, Info, MapPin } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAccount } from "./account-provider";
import { AccountDialog } from "./account-dialog";
import { OvertimeReport } from "./overtime-report";
import { deliverFile } from "@/lib/download-file";
import { calculateDay, calculateSalary, DEFAULT_DEPARTURE, closingMonth, currency, DEFAULT_SATURDAY_MODE, DEFAULT_CLOSING_DAY, formatMinutes, hourlyRates, DEFAULT_PAY, DEFAULT_SHIFT, localDate, localTime, monthLabel, periodLabel, closingResolver, closingDayOf, type DayRecord, type DayType, type SaturdayMode, type GeoPoint, type PaySettings, type ShiftSettings } from "@/lib/overtime";
import { currentPosition, mapUrl } from "@/lib/geolocation";
import { flushQueue, periodDays, queueOp, readQueue, readSettings, storePeriod, storeSettings, type PendingOp } from "@/lib/offline-store";
import { monthBounds } from "@/lib/overtime";
import { saveClosingOverride, clearMonth, deleteDay, getSettings, listDays, saveDay, saveSettings, savePay, saveShift } from "@/lib/overtime.functions";

export function OvertimeTracker() {
  const { user, ready } = useAccount();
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
  const [payDraft, setPayDraft] = useState({ salary: "", socialSecurityPct: "", hazardPct: "", foodAllowance: "" });
  const persistPay = useServerFn(savePay);
  const persistShift = useServerFn(saveShift);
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
  const settingsKey = ["overtime-settings", user?.id] as const;
  const settingsQuery = useQuery({
    queryKey: settingsKey,
    queryFn: async () => {
      const uid = user!.id;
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
      const uid = user!.id;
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
  const shift: ShiftSettings = user ? (settingsQuery.data?.shift ?? DEFAULT_SHIFT) : DEFAULT_SHIFT;
  const lunchLabel = `${Math.floor(shift.lunchMinutes / 60)}h${String(shift.lunchMinutes % 60).padStart(2, "0")}`;
  useEffect(() => { if (departureMode === "fixed") setDeparture(shift.end); }, [shift.end, departureMode]);
  const rates = hourlyRates(pay.salary);
  const calculated = days.map((day) => ({ ...day, result: calculateDay(day, { saturdayMode, salary: pay.salary, shift }) }));
  const total50 = calculated.filter((day) => day.result.rate === 50).reduce((total, day) => total + day.result.minutes, 0);
  const total100 = calculated.filter((day) => day.result.rate === 100).reduce((total, day) => total + day.result.minutes, 0);
  const value50 = total50 / 60 * rates.h50;
  const value100 = total100 / 60 * rates.h100;
  const salary = calculateSalary(value50 + value100, pay);
  const overtimeMoney = (value: number) => showOvertime ? currency(value) : "••••••";
  const salaryMoney = (value: number) => showSalary ? currency(value) : "••••••";
  const visible = calculated.filter((day) => filter === "todos" || String(day.result.rate) === filter);
  let preview = null;
  try { if (date && arrival && departure) preview = calculateDay({ date, arrival, departure, type }, { saturdayMode, salary: pay.salary, shift }); } catch { /* Validation is shown on submit. */ }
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
    void import("@/lib/overtime-pdf").then(({ createOvertimePdf }) => createOvertimePdf(month, records, saturdayMode, closing, pay.salary, shift)).then((blob) => {
      if (!cancelled) setPdf({ blob, month, days: records, mode: saturdayMode });
    }).catch(() => { if (!cancelled) setPdfError(true); });
    return () => { cancelled = true; };
  }, [printOpen, reportReady, month, daysQuery.data, saturdayMode, closingSignature, pay.salary, shift.start, shift.end]); // eslint-disable-line react-hooks/exhaustive-deps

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
    const previous = { saturdayMode, closingDay, closingOverrides: overrides, pay };
    setSettingsSaving(true);
    try {
      await queryClient.cancelQueries({ queryKey: settingsKey });
      queryClient.setQueryData(settingsKey, { ...next, closingOverrides: overrides, pay });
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
    setPayDraft({ salary: String(pay.salary), socialSecurityPct: String(pay.socialSecurityPct), hazardPct: String(pay.hazardPct), foodAllowance: String(pay.foodAllowance) });
    setPayOpen(true);
  }
  async function submitPay(event: FormEvent) {
    event.preventDefault();
    const num = (v: string) => Number(v.replace(",", "."));
    const next = { salary: num(payDraft.salary), socialSecurityPct: num(payDraft.socialSecurityPct), hazardPct: num(payDraft.hazardPct), foodAllowance: num(payDraft.foodAllowance) };
    if (Object.values(next).some((v) => !Number.isFinite(v) || v < 0) || next.socialSecurityPct > 100 || next.hazardPct > 100) { toast.error("Confira os valores informados."); return; }
    setSettingsSaving(true);
    try {
      await persistPay({ data: next });
      queryClient.setQueryData(settingsKey, (old: typeof settingsQuery.data) => old ? { ...old, pay: next } : old);
      await queryClient.invalidateQueries({ queryKey: settingsKey });
      setPayOpen(false); toast.success("Salário atualizado.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível salvar o salário."); }
    finally { setSettingsSaving(false); }
  }
  function openSettings() {
    if (!user) { setAccountOpen(true); return; }
    setShiftDraft({ start: shift.start, end: shift.end, lunch: String(shift.lunchMinutes) });
    setSettingsOpen(true);
  }
  async function submitShift(event: FormEvent) {
    event.preventDefault();
    const next = { start: shiftDraft.start, end: shiftDraft.end, lunchMinutes: Number(shiftDraft.lunch) };
    if (!next.start || !next.end || next.end <= next.start) { toast.error("A saída do turno deve ser depois do início."); return; }
    if (!Number.isInteger(next.lunchMinutes) || next.lunchMinutes < 0 || next.lunchMinutes > 600) { toast.error("Informe o almoço em minutos."); return; }
    setSettingsSaving(true);
    try {
      await persistShift({ data: next });
      queryClient.setQueryData(settingsKey, (old: typeof settingsQuery.data) => old ? { ...old, shift: next } : old);
      await queryClient.invalidateQueries({ queryKey: settingsKey });
      toast.success("Turno atualizado.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível salvar o turno."); }
    finally { setSettingsSaving(false); }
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
    try { calculateDay({ date, arrival, departure, type }); }
    catch (error) { setFormError(error instanceof Error ? error.message : "Confira os horários."); return; }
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
      toast.success(offline ? "Dia salvo no celular. Será enviado quando houver internet." : "Dia salvo com sucesso!");
    } catch (error) { setFormError(error instanceof Error ? error.message : "Não foi possível salvar."); }
    finally { setSaving(false); }
  }
  function editDay(day: DayRecord) {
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

  return <div className="app-shell">
    {user && (!online || pendingCount > 0) && <div className="offline-banner" role="status">{online ? `Enviando ${pendingCount} lançamento(s) feito(s) sem internet…` : `Sem internet · os lançamentos ficam salvos no celular${pendingCount ? ` (${pendingCount} aguardando envio)` : ""}.`}</div>}
    <header className="topbar">
      <div className="brand"><span className="brand-symbol"><Clock3 size={20} strokeWidth={2} /></span><span>MINHAS HORAS EXTRAS</span></div>
      <div className="flex items-center gap-2"><Button variant="ghost" size="icon" aria-label="Configurações" title="Configurações" onClick={openSettings}><Settings2 /></Button><Button variant="outline" className="account-button" onClick={() => setAccountOpen(true)}><UserRound />{user ? "Minha conta" : "Entrar"}</Button></div>
    </header>
    <main>
      <div className="page-heading">
        <div><p className="eyebrow">SEU TEMPO TEM VALOR</p><h1>Minhas horas extras</h1><button type="button" className="shift-meta" onClick={openSettings} aria-label="Editar turno e almoço"><span><Clock3 size={14} /> Turno {shift.start} às {shift.end}</span><span><Coffee size={14} /> Almoço {lunchLabel} · seg a sex</span><Pencil size={13} /></button></div>
         <div className="month-picker"><Button variant="ghost" size="icon" aria-label="Mês anterior" title="Mês anterior" onClick={() => navigateMonth(-1)}><ChevronLeft /></Button><div className="text-center"><strong>{month ? monthLabel(month) : "Mês atual"}</strong><span className="block text-xs text-muted-foreground">Fechamento dia {month ? closingDayOf(month, closing) : closingDay}{month && overrides[month] ? " · exceção" : ""}</span></div><Button variant="ghost" size="icon" aria-label="Próximo mês" title="Próximo mês" onClick={() => navigateMonth(1)}><ChevronRight /></Button></div>
      </div>
      <div className="dashboard-grid">
        <section className="entry-form" id="day-form">
          <h2 className="section-title"><Plus />{editing ? "Editar lançamento" : "Registrar dia"}</h2>
          <form onSubmit={submit}>
            <label className="field-label" htmlFor="work-date"><CalendarDays /> Data do trabalho</label>
            <Input className="tracker-input" id="work-date" type="date" value={date} disabled={editing || busy} required onChange={(event) => setDate(event.target.value)} />
            <div className="time-fields"><div><label className="field-label" htmlFor="arrival"><ArrowDownToLine /> Chegada</label><Input className="tracker-input" id="arrival" type="time" value={arrival} readOnly={arrivalMode === "auto"} disabled={type === "folga" || busy} required onChange={(event) => setArrival(event.target.value)} /><div className="time-mode" aria-label="Modo de entrada"><Button type="button" variant={arrivalMode === "auto" ? "secondary" : "ghost"} aria-pressed={arrivalMode === "auto"} disabled={busy || type === "folga"} onClick={() => { setArrivalMode("auto"); setArrival(localTime()); }}><Clock3 /> Agora</Button><Button type="button" variant={arrivalMode === "manual" ? "secondary" : "ghost"} aria-pressed={arrivalMode === "manual"} disabled={busy || type === "folga"} onClick={() => setArrivalMode("manual")}><Pencil /> Manual</Button></div></div><div><label className="field-label" htmlFor="departure"><ArrowUpFromLine /> Saída</label><Input className="tracker-input" id="departure" type="time" value={departure} readOnly={departureMode === "fixed"} disabled={type === "folga" || busy} required onChange={(event) => setDeparture(event.target.value)} /><div className="time-mode" aria-label="Modo de saída"><Button type="button" variant={departureMode === "fixed" ? "secondary" : "ghost"} aria-pressed={departureMode === "fixed"} disabled={busy || type === "folga"} onClick={() => { setDepartureMode("fixed"); setDeparture(shift.end); }}>{shift.end}</Button><Button type="button" variant={departureMode === "manual" ? "secondary" : "ghost"} aria-pressed={departureMode === "manual"} disabled={busy || type === "folga"} onClick={() => setDepartureMode("manual")}><Pencil /> Manual</Button></div></div></div>
            <label className="gps-toggle"><input type="checkbox" checked={saveGps} disabled={busy} onChange={(event) => toggleGps(event.target.checked)} /><MapPin /> Salvar localização GPS no registro</label>
            {editing && editingLocation && <p className="settings-note">Localização registrada mantida.</p>}
            <label className="field-label" htmlFor="day-type">Tipo do dia</label>
            <select className="day-select" id="day-type" value={type} disabled={busy} onChange={(event) => setType(event.target.value as DayType)}><option value="auto">Automático pela data</option><option value="feriado">Feriado · 100%</option><option value="folga">Folga / Não trabalhei</option></select>
            <div className="calculation-preview"><span>{preview?.rate === 100 ? "100% · sem desconto de almoço" : preview?.rate === 0 ? (type === "folga" ? "Dia de folga" : "Sábado não contabilizado") : date && new Date(`${date}T12:00:00`).getDay() === 6 ? "Sábado · dia inteiro a 50%" : "Prévia de horas extras · 50%"}</span><strong>{preview ? `${formatMinutes(preview.minutes)} · ${overtimeMoney(preview.value)}` : "—"}</strong></div>
            <Button className="save-button" type="submit" disabled={!ready || busy || !date}>{saving ? <Loader2 className="animate-spin" /> : <Check />}{saving ? (saveGps && !editing ? "Obtendo localização…" : "Salvando…") : editing || hasExisting ? "Atualizar dia" : "Salvar dia"}</Button>
            {editing && <Button variant="ghost" className="w-full mt-2" onClick={resetForm} type="button"><X /> Cancelar edição</Button>}
            {formError && <p className="error-text" role="alert">{formError}</p>}
            <p className="form-note">{user ? "Seus lançamentos ficam salvos na sua conta e funcionam sem internet." : "Entre na sua conta para guardar os lançamentos."}</p>
          </form>
        </section>
        <section className="summary-section" aria-label="Resumo do mês">
          <div className="summary-heading"><h2 className="section-title"><CircleDollarSign /> Horas extras do mês</h2><Button variant="ghost" size="icon" aria-label={showOvertime ? "Ocultar valores de horas extras" : "Mostrar valores de horas extras"} title={showOvertime ? "Ocultar valores de horas extras" : "Mostrar valores de horas extras"} aria-pressed={showOvertime} onClick={() => setShowOvertime((value) => !value)}>{showOvertime ? <Eye /> : <EyeOff />}</Button></div>
          <div className="summary-grid">
            <article className="summary-stat"><span className="rate-label"><i className="rate-dot" /> ADICIONAL 50%</span><h3>{loading ? "—" : formatMinutes(total50)}</h3><p>{saturdayMode === "50" ? "Segunda a sexta e sábados" : "Segunda a sexta"}</p><strong>{loading ? "—" : overtimeMoney(value50)}</strong></article>
            <article className="summary-stat premium"><span className="rate-label"><i className="rate-dot" /> ADICIONAL 100%</span><h3>{loading ? "—" : formatMinutes(total100)}</h3><p>{saturdayMode === "100" ? "Sábados, domingos e feriados" : "Domingos e feriados"}</p><strong>{loading ? "—" : overtimeMoney(value100)}</strong></article>
          </div>
          <div className="total-earnings"><div><span>Total de horas extras</span><strong data-testid="total-earnings">{loading ? "—" : overtimeMoney(value50 + value100)}</strong></div><span className="earnings-icon"><CircleDollarSign size={25} /></span></div>
          <p className="summary-footnote"><Info size={12} /> Divisor 200h</p>
          <section className="salary-section" aria-label="Resumo do salário"><div className="summary-heading"><h2 className="section-title"><CircleDollarSign /> Salário</h2><div className="flex items-center"><Button variant="ghost" size="icon" aria-label="Editar salário e descontos" title="Editar salário e descontos" disabled={!ready || settingsSaving} onClick={openPay}><Pencil /></Button><Button variant="ghost" size="icon" aria-label={showSalary ? "Ocultar valores do salário" : "Mostrar valores do salário"} title={showSalary ? "Ocultar valores do salário" : "Mostrar valores do salário"} aria-pressed={showSalary} onClick={() => setShowSalary((value) => !value)}>{showSalary ? <Eye /> : <EyeOff />}</Button></div></div><dl className="salary-lines"><div><dt>Salário Base</dt><dd>{salaryMoney(salary.base)}</dd></div><div><dt>Previdência · {pay.socialSecurityPct.toLocaleString("pt-BR")}% do base</dt><dd className="salary-deduction">{showSalary ? `− ${currency(salary.socialSecurity)}` : "••••••"}</dd></div><div><dt>Auxílio alimentação</dt><dd className="salary-deduction">{showSalary ? `− ${currency(salary.foodAllowance)}` : "••••••"}</dd></div><div><dt>Periculosidade · {pay.hazardPct.toLocaleString("pt-BR")}% do base</dt><dd className="salary-addition">{showSalary ? `+ ${currency(salary.hazardPay)}` : "••••••"}</dd></div><div><dt>Hora Extra</dt><dd>{loading ? "—" : overtimeMoney(salary.overtime)}</dd></div></dl><div className="salary-total"><span>Total final estimado</span><strong data-testid="salary-total">{loading ? "—" : showSalary && showOvertime ? currency(salary.total) : "••••••"}</strong></div></section>
        </section>
      </div>
      <section className="days-section">
        <div className="days-heading"><h2 className="section-title"><ClipboardList /> Dias lançados <span className="count-badge">{days.length}</span></h2><span className="text-xs text-right text-muted-foreground">{month ? periodLabel(month, closing) : ""}</span></div>
        <div className="filter-bar"><div className="filter-group" aria-label="Filtrar lançamentos">{[{ id: "todos", label: "Todos" }, { id: "50", label: "Só 50%" }, { id: "100", label: "Só 100%" }].map((item) => <Button key={item.id} variant={filter === item.id ? "secondary" : "ghost"} className="filter-button" aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}</Button>)}</div><div className="flex items-center gap-1"><Button variant="ghost" size="icon" title="Imprimir histórico" aria-label="Imprimir histórico" disabled={!ready || busy || !month} onClick={() => { if (!user) { setAccountOpen(true); return; } setPrintOpen(true); }}><Printer /></Button><Button variant="ghost" size="icon" title="Limpar mês selecionado" aria-label="Limpar mês selecionado" disabled={busy || days.length === 0} onClick={() => setConfirmation({ kind: "month", month })}><Trash2 /></Button></div></div>
        {loading ? <div className="empty-state"><Loader2 className="animate-spin" /><strong>Carregando seus dias…</strong></div> : daysQuery.isError && user ? <div className="empty-state"><strong>Não foi possível carregar seus dias.</strong><Button variant="outline" onClick={() => daysQuery.refetch()}>Tentar novamente</Button></div> : visible.length === 0 ? <div className="empty-state"><CalendarCheck2 /><strong>{filter !== "todos" ? "Nenhum dia com este adicional" : "Nenhum dia lançado neste mês"}</strong><p>{user ? "Seu próximo lançamento aparecerá aqui." : "Seus dias e valores, reunidos em um só lugar."}</p></div> : <div className="day-list">{visible.map((day) => <article className={`day-record ${day.result.rate === 100 ? "premium" : day.result.rate === 0 ? "off" : ""}`} key={day.id}>
          <div><div className="record-date">{new Date(`${day.date}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}{day.date === today && <span className="today-badge">Hoje</span>}</div><div className="record-sub">{new Date(`${day.date}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long" })} · {day.result.rate === 0 ? (day.type === "folga" ? "Folga" : "Sábado não contabilizado") : day.type === "feriado" ? "Feriado · 100%" : `${day.result.rate}%`}</div></div>
          <div className="record-hours">{day.result.rate === 0 && day.type === "folga" ? "Não trabalhei" : `${day.arrival} → ${day.departure}`}<div className="record-sub">{day.result.rate === 0 && day.type !== "folga" ? "Não contabilizado" : `${formatMinutes(day.result.minutes)} extras`}</div>{day.location && <a className="record-location" href={mapUrl(day.location)} target="_blank" rel="noreferrer"><MapPin /> Ver local{day.location.accuracy !== null ? ` · ±${day.location.accuracy} m` : ""}</a>}</div>
          <div className="record-value">{overtimeMoney(day.result.value)}</div>
          <div className="record-actions"><Button variant="ghost" size="icon" aria-label={`Editar ${day.date}`} title="Editar dia" disabled={busy} onClick={() => editDay(day)}><Pencil /></Button><Button variant="ghost" size="icon" aria-label={`Excluir ${day.date}`} title="Excluir dia" disabled={busy} onClick={() => setConfirmation({ kind: "day", day })}><Trash2 /></Button></div>
        </article>)}</div>}
      </section>
    </main>
    <footer className="app-footer"><span><ShieldCheck size={12} /> Seus registros são privados.</span><span>Hora 50%: {overtimeMoney(rates.h50)} · Hora 100%: {overtimeMoney(rates.h100)}</span></footer>
    <AccountDialog open={accountOpen} onOpenChange={setAccountOpen} />
    <Dialog open={printOpen} onOpenChange={setPrintOpen}><DialogContent className="account-modal"><DialogHeader><DialogTitle>Histórico do mês</DialogTitle><DialogDescription>Histórico completo do período selecionado.</DialogDescription></DialogHeader><div><label className="field-label" htmlFor="print-month">Mês de fechamento</label><Input id="print-month" type="month" className="tracker-input" value={month} onChange={(event) => { if (event.target.value) { setMonth(event.target.value); setFilter("todos"); } }} /><p className="settings-note">{month ? periodLabel(month, closing) : ""}</p></div><p className="text-sm text-muted-foreground">{daysQuery.isFetching || settingsQuery.isFetching ? "Carregando histórico…" : daysQuery.isError || settingsQuery.isError ? "Não foi possível carregar o histórico." : `${days.length} dias lançados · ${overtimeMoney(value50 + value100)}`}</p><div className="grid grid-cols-2 gap-2"><Button variant="outline" disabled={!reportReady} onClick={() => window.print()}><Printer /> Imprimir</Button><Button disabled={!pdfReady} onClick={() => { if (pdfReady && pdf) void deliverFile(pdf.blob, `horas-extras-${month}.pdf`).catch(() => toast.error("Não foi possível exportar o PDF.")); }}>{!pdfReady && reportReady && !pdfError ? <Loader2 className="animate-spin" /> : <Download />} Exportar PDF</Button></div>{pdfError && <p className="error-text" role="alert">Não foi possível gerar o PDF. Feche e abra o histórico para tentar novamente.</p>}</DialogContent></Dialog>
    <Dialog open={payOpen} onOpenChange={setPayOpen}><DialogContent className="account-modal"><DialogHeader><DialogTitle>Salário e descontos</DialogTitle><DialogDescription>Os valores das horas extras usam o salário base dividido por 200 horas.</DialogDescription></DialogHeader>
      <form className="pay-form" onSubmit={submitPay}>
        {([["salary", "Salário Base (R$)"], ["socialSecurityPct", "Previdência (% do base)"], ["hazardPct", "Periculosidade (% do base)"], ["foodAllowance", "Auxílio alimentação (R$ de desconto)"]] as const).map(([field, label]) => <div key={field}><label className="field-label" htmlFor={`pay-${field}`}>{label}</label><Input className="tracker-input" id={`pay-${field}`} inputMode="decimal" value={payDraft[field]} onChange={(event) => setPayDraft((d) => ({ ...d, [field]: event.target.value }))} required /></div>)}
        <Button className="save-button" type="submit" disabled={settingsSaving}>{settingsSaving ? <Loader2 className="animate-spin" /> : <Check />} Salvar</Button>
      </form></DialogContent></Dialog>
    <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}><DialogContent className="account-modal settings-modal"><DialogHeader><DialogTitle>Configurações</DialogTitle><DialogDescription>Turno, sábados e fechamento do mês.</DialogDescription></DialogHeader>
      <form className="settings-group" onSubmit={submitShift}><h3><Clock3 /> Turno de segunda a sexta</h3>
        <div className="grid grid-cols-3 gap-2"><div><label className="field-label" htmlFor="shift-start">Início</label><Input className="tracker-input" id="shift-start" type="time" value={shiftDraft.start} onChange={(e) => setShiftDraft((d) => ({ ...d, start: e.target.value }))} required /></div><div><label className="field-label" htmlFor="shift-end">Saída</label><Input className="tracker-input" id="shift-end" type="time" value={shiftDraft.end} onChange={(e) => setShiftDraft((d) => ({ ...d, end: e.target.value }))} required /></div><div><label className="field-label" htmlFor="shift-lunch">Almoço (min)</label><Input className="tracker-input" id="shift-lunch" inputMode="numeric" value={shiftDraft.lunch} onChange={(e) => setShiftDraft((d) => ({ ...d, lunch: e.target.value }))} required /></div></div>
        <p className="settings-note">Conta como hora extra o que passar antes do início ou depois da saída.</p>
        <Button type="submit" variant="secondary" className="w-full" disabled={settingsSaving}>{settingsSaving ? <Loader2 className="animate-spin" /> : <Check />} Salvar turno</Button>
      </form>
      <div className="settings-group">
            <div className="saturday-setting"><label className="field-label" htmlFor="saturday-mode"><Settings2 /> Sábado trabalhado</label><select className="day-select" id="saturday-mode" value={saturdayMode} disabled={!ready || !user || busy || settingsSaving || settingsQuery.isPending} onChange={(event) => void changeSaturdayMode(event.target.value as SaturdayMode)}><option value="50">Contar o dia inteiro a 50%</option><option value="100">Contar o dia inteiro a 100%</option><option value="none">Não contabilizar</option></select><p className="settings-note">{settingsSaving ? "Salvando configuração…" : settingsQuery.isError ? "Não foi possível carregar sua configuração." : user ? "A escolha vale para todos os sábados lançados." : "Entre na sua conta para alterar esta configuração."}</p></div>
            <div className="saturday-setting"><label className="field-label" htmlFor="closing-day"><CalendarCheck2 /> Fechamento padrão do mês</label><select className="day-select" id="closing-day" value={closingDay} disabled={!ready || !user || busy || settingsSaving || settingsQuery.isPending} onChange={(event) => void changeClosingDay(Number(event.target.value))}>{Array.from({ length: 31 }, (_, index) => index + 1).map((day) => <option key={day} value={day}>Todo dia {day}</option>)}</select>
              <label className="field-label mt-3" htmlFor="month-closing"><CalendarDays /> Fechamento de {month ? monthLabel(month) : "este mês"}</label><select className="day-select" id="month-closing" value={month && overrides[month] ? String(overrides[month]) : "default"} disabled={!ready || !user || !month || busy || settingsSaving || settingsQuery.isPending} onChange={(event) => void changeMonthClosing(event.target.value)}><option value="default">Igual ao padrão · dia {closingDay}</option>{Array.from({ length: 31 }, (_, index) => index + 1).map((day) => <option key={day} value={day}>Só este mês · dia {day}</option>)}</select>
              <p className="settings-note">{user ? (month ? `Período: ${periodLabel(month, closing)}. Meses com menos dias fecham no último dia.` : "") : "Entre na sua conta para alterar o fechamento."}</p></div>
      </div>
    </DialogContent></Dialog>
    <OvertimeReport month={month} days={days} saturdayMode={saturdayMode} closingDay={closing} salary={pay.salary} shift={shift} />
    <Dialog open={Boolean(confirmation)} onOpenChange={(open) => { if (!open && !deleting) setConfirmation(null); }}><DialogContent className="account-modal"><DialogHeader><DialogTitle>{confirmation?.kind === "month" ? "Limpar este período?" : "Excluir este dia?"}</DialogTitle><DialogDescription>{confirmation?.kind === "month" ? `Todos os seus lançamentos de ${periodLabel(confirmation.month, closing)} serão excluídos.` : `O lançamento de ${confirmation?.kind === "day" ? new Date(`${confirmation.day.date}T12:00:00`).toLocaleDateString("pt-BR") : ""} será excluído.`} Essa ação não pode ser desfeita.</DialogDescription></DialogHeader><div className="confirmation-actions"><Button variant="outline" disabled={deleting} onClick={() => setConfirmation(null)}>Cancelar</Button><Button variant="destructive" disabled={deleting} onClick={confirmDelete}><Trash2 />{deleting ? "Excluindo…" : "Excluir"}</Button></div></DialogContent></Dialog>
  </div>;
}
function isNetworkError(error: unknown) {
  return (typeof navigator !== "undefined" && !navigator.onLine) || error instanceof TypeError;
}
