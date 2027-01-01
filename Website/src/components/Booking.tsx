import { useState, useRef, useMemo, useCallback, useEffect } from "react";
import { motion, AnimatePresence, type Variants } from "framer-motion";
import { useCustomerAuth } from "@/hooks/useCustomerAuth";
import {
  CalendarDays,
  Clock,
  User,
  Phone,
  Mail,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Check,
  MessageSquare,
  Scissors,
  Droplets,
  Brush,
  Flower2,
  Hand,
  Crown,
  Loader2,
} from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FadeIn, SectionLabel } from "./Section";
import { toast } from "sonner";

/* ── Service catalogue ─────────────────────────────── */
type Offering = {
  id: number;
  name: string;
  duration?: number;
  outletIds: number[];
  price: number;
  outletPrices?: Record<number, number>;
};
type Catalog = {
  outlets: { id: number; name: string; city: string }[];
  services: Offering[];
  packages: Offering[];
};
const icons: Record<string, typeof Scissors> = {
  "Hair Styling": Scissors, "Hair Spa": Droplets, Makeup: Brush,
  "Facial Treatments": Flower2, "Skincare Rituals": Sparkles, "Nail Art": Hand,
};

const timeSlots = [
  "10:00 AM",
  "10:30 AM",
  "11:00 AM",
  "11:30 AM",
  "12:00 PM",
  "12:30 PM",
  "1:00 PM",
  "1:30 PM",
  "2:00 PM",
  "2:30 PM",
  "3:00 PM",
  "3:30 PM",
  "4:00 PM",
  "4:30 PM",
  "5:00 PM",
  "5:30 PM",
  "6:00 PM",
  "6:30 PM",
  "7:00 PM",
];

const steps = [
  { label: "Service", icon: Sparkles },
  { label: "Date & Time", icon: CalendarDays },
  { label: "Details", icon: User },
  { label: "Review", icon: Check },
];

/* ── Slide animations ──────────────────────────────── */
const slideVariants: Variants = {
  enter: (direction: number) => ({
    x: direction > 0 ? 80 : -80,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
    transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] },
  },
  exit: (direction: number) => ({
    x: direction > 0 ? -80 : 80,
    opacity: 0,
    transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] },
  }),
};

const API_BASE = (import.meta as any).env?.VITE_API_URL || "http://localhost:5001/api";

export default function Booking() {
  const { user } = useCustomerAuth();
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogError, setCatalogError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [outletId, setOutletId] = useState<number | null>(null);
  const [selectedService, setSelectedService] = useState<string | null>(null);
  const [bookingError, setBookingError] = useState("");
  const errorNotice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (bookingError) errorNotice.current?.scrollIntoView({ block: "center" });
  }, [bookingError]);
  const [reference, setReference] = useState<number | null>(null);
  const request = useRef<{ signature: string; id: string } | null>(null);
  const outlet = catalog?.outlets.find(item => item.id === outletId);

  useEffect(() => {
    const controller = new AbortController();
    setCatalogError(false);
    fetch(API_BASE + "/appointments/public/services", { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const data: Catalog = await response.json();
        if (!data.outlets.length || !Array.isArray(data.services) || !Array.isArray(data.packages)) throw new Error();
        if (!controller.signal.aborted) {
          setCatalog(data);
          setOutletId(data.outlets[0].id);
        }
      })
      .catch(() => { if (!controller.signal.aborted) setCatalogError(true); });
    return () => controller.abort();
  }, [attempt]);

  const services = useMemo(() => {
    if (!catalog || !outletId) return [];
    const options = (list: Offering[], isPackage: boolean) => list
      .filter(s => !s.outletIds?.length || s.outletIds.map(Number).includes(outletId))
      .map(s => ({
        key: (isPackage ? "package-" : "service-") + s.id,
        serviceId: isPackage ? undefined : s.id,
        packageId: isPackage ? s.id : undefined,
        title: s.name,
        icon: isPackage ? Crown : icons[s.name] || Sparkles,
        price: "RM " + (s.outletPrices?.[outletId] ?? s.price).toLocaleString("en-MY"),
        duration: s.duration ? s.duration + " min" : "Time to be confirmed",
      }));
    return [...options(catalog.services, false), ...options(catalog.packages, true)];
  }, [catalog, outletId]);
  const [date, setDate] = useState<Date | undefined>(undefined);
  const [time, setTime] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const fullName = useMemo(() => {
    return [firstName.trim(), lastName.trim()].filter(Boolean).join(" ");
  }, [firstName, lastName]);

  // Auto-fill logged-in customer info if available
  useEffect(() => {
    if (user) {
      if (user.name) {
        const parts = user.name.trim().split(/\s+/);
        setFirstName((prev) => prev || parts[0] || "");
        setLastName((prev) => prev || parts.slice(1).join(" ") || "");
      }
      if (user.phone) setPhone((prev) => prev || user.phone);
      if (user.email) setEmail((prev) => prev || user.email || "");
    }
  }, [user, submitted]);

  const validation = useMemo(() => {
    if (fullName.length > 100) return "Enter a name of up to 100 characters.";
    if (phone.trim() && (!/^\+?[\d ()-]+$/.test(phone.trim()) || phone.trim().length > 20 ||
      !/^\d{7,15}$/.test(phone.replace(/\D/g, "")))) return "Enter a valid phone number with 7 to 15 digits.";
    if (email.trim() && (email.trim().length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) return "Enter a valid email address.";
    return "";
  }, [fullName, phone, email]);

  const today = useMemo(() => new Date(), []);

  const canProceed = useMemo(() => {
    if (step === 0) return services.some(s => s.key === selectedService);
    if (step === 1) return date !== undefined && time !== "";
    if (step === 2) return firstName.trim() !== "" && phone.trim() !== "" && !validation;
    return true;
  }, [step, selectedService, services, date, time, firstName, phone, validation]);

  const selectedServiceData =
    services.find(item => item.key === selectedService);

  useEffect(() => {
    const select = (event: Event) => {
      if (isSubmitting || submitted || step !== 0) return;
      const title = (event as CustomEvent<string>).detail;
      const option = services.find(s => s.title.toLowerCase() === title.toLowerCase());
      setSelectedService(option?.key ?? null);
      setBookingError(option ? "" : "Choose an available service for this outlet below.");
    };
    window.addEventListener("glowy-select-service", select);
    return () => window.removeEventListener("glowy-select-service", select);
  }, [services, step, submitted, isSubmitting]);

  const handleConfirmBooking = useCallback(async () => {
    if (!date || !outlet || !selectedServiceData) return;
    setIsSubmitting(true);
    setBookingError("");
    try {
      const payload = {
        name: fullName, phone: phone.trim(), email: email.trim() || undefined,
        service: selectedServiceData.title, serviceId: selectedServiceData.serviceId,
        packageId: selectedServiceData.packageId, outletId: outlet.id,
        date: [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"),
          String(date.getDate()).padStart(2, "0")].join("-"),
        time, notes: notes.trim() || undefined,
      };
      const signature = JSON.stringify(payload);
      if (request.current?.signature !== signature) {
        request.current = { signature, id: crypto.randomUUID() };
      }
      const res = await fetch(API_BASE + "/appointments/public", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, requestId: request.current.id }),
        signal: AbortSignal.timeout(20000),
      });
      const data = await res.json();
      if (!res.ok) {
        setBookingError(data.message || "Unable to submit your request. Please try again.");
        return;
      }
      if (!Number.isInteger(data?.appointment?.id)) throw new Error("Missing booking reference");
      setReference(data.appointment.id);
      setSubmitted(true);
      toast.success("Appointment request received.");
    } catch {
      setBookingError("We couldn’t verify your booking. Your details are still here. Check your connection and retry.");
    } finally {
      setIsSubmitting(false);
    }
  }, [date, fullName, phone, email, selectedServiceData, time, notes, outlet]);

  const goNext = useCallback(async () => {
    if (!canProceed || isSubmitting) return;
    if (step === 3) {
      await handleConfirmBooking();
      return;
    }
    setDirection(1);
    setStep((s) => Math.min(s + 1, 3));
  }, [canProceed, isSubmitting, step, handleConfirmBooking]);

  const goBack = useCallback(() => {
    if (isSubmitting) return;
    setBookingError("");
    setDirection(-1);
    setStep((s) => Math.max(s - 1, 0));
  }, [isSubmitting]);

  const resetForm = useCallback(() => {
    setStep(0);
    setDirection(1);
    setSelectedService(null);
    setDate(undefined);
    setTime("");
    setFirstName("");
    setLastName("");
    setPhone("");
    setEmail("");
    setNotes("");
    request.current = null;
    setReference(null);
    setBookingError("");
    setSubmitted(false);
  }, []);

  return (
    <section
      id="booking"
      className="relative py-16 md:py-24 bg-cream/60 overflow-hidden"
    >
      {/* Background blurs */}
      <div
        className="absolute -top-40 right-0 w-[32rem] h-[32rem] rounded-full bg-gold/10 blur-3xl pointer-events-none"
      />
      <div
        className="absolute bottom-0 -left-20 w-[24rem] h-[24rem] rounded-full bg-teal/10 blur-3xl pointer-events-none"
      />

      <div className="relative mx-auto max-w-7xl px-6">
        {/* Header */}
        <FadeIn className="text-center max-w-2xl mx-auto mb-16">
          <div className="flex items-center justify-center gap-4">
            <span className="h-px w-12 bg-gold/50" />
            <span className="font-display italic text-gold text-lg">
              Chapter IV
            </span>
            <span className="h-px w-12 bg-gold/50" />
          </div>
          <SectionLabel>Book Your Ritual</SectionLabel>
          <h2 className="mt-6 font-display text-5xl md:text-6xl text-primary text-balance leading-[1.05]">
            Reserve your{" "}
            <em className="gold-text not-italic">glow moment.</em>
          </h2>
          <p className="mt-6 text-muted-foreground">
            Choose your ritual, pick a time that suits you, and we'll take care
            of the rest. Every visit begins with a warm welcome and ends with a
            lasting radiance.
          </p>
        </FadeIn>

        {/* Booking card */}
        <div className="relative rounded-[2.5rem] bg-card border border-border/50 shadow-soft overflow-hidden max-w-4xl mx-auto">
          {/* Decorative top accent */}
          <div className="h-1 bg-gradient-to-r from-transparent via-gold to-transparent" />

          {/* Step indicator */}
          <div className="px-8 md:px-12 pt-8">
            <div className="flex items-center justify-between max-w-lg mx-auto">
              {steps.map((s, i) => {
                const StepIcon = s.icon;
                const isActive = i === step;
                const isDone = i < step || submitted;
                return (
                  <div
                    key={s.label}
                    className="flex flex-col items-center gap-2 flex-1"
                  >
                    <div className="relative flex items-center w-full justify-center">
                      {/* Connector line */}
                      {i > 0 && (
                        <div
                          className={`absolute right-1/2 top-1/2 -translate-y-1/2 h-px w-full transition-colors duration-300 ${
                            isDone ? "bg-gold" : "bg-border"
                          }`}
                        />
                      )}
                      <div
                        className={`relative z-10 w-10 h-10 rounded-full flex items-center justify-center border-2 transition-all duration-300 ${
                          isDone
                            ? "bg-gold border-gold text-primary"
                            : isActive
                              ? "bg-card border-gold text-gold shadow-glow scale-105"
                              : "bg-card border-border text-muted-foreground"
                        }`}
                      >
                        {isDone ? (
                          <Check size={16} />
                        ) : (
                          <StepIcon size={16} />
                        )}
                      </div>
                    </div>
                    <span
                      className={`text-[10px] uppercase tracking-widest transition-colors ${
                        isActive || isDone
                          ? "text-gold"
                          : "text-muted-foreground"
                      } hidden sm:block`}
                    >
                      {s.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Divider */}
          <div className="mx-8 md:mx-12 mt-6 gold-divider" />

          {/* Step content area */}
          <div className="px-8 md:px-12 py-8 min-h-[26rem] relative overflow-hidden">
            <AnimatePresence mode="wait" custom={direction} initial={false}>
              {submitted ? (
                /* ── Success state ────────────────────── */
                <motion.div
                  key="success"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{
                    duration: 0.5,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="flex flex-col items-center justify-center text-center py-8"
                >
                  <div className="w-20 h-20 rounded-full bg-gold/15 flex items-center justify-center mb-6">
                    <Sparkles size={32} className="text-gold" />
                  </div>
                  <h3 className="font-display text-3xl md:text-4xl text-primary">
                    Request{" "}
                    <em className="gold-text not-italic">received.</em>
                  </h3>
                  <p className="mt-4 text-muted-foreground max-w-md">
                    We've received your appointment request for{" "}
                    <span className="text-primary font-medium">
                      {selectedServiceData?.title}
                    </span>{" "}
                    on{" "}
                    <span className="text-primary font-medium">
                      {date?.toLocaleDateString("en-US", {
                        weekday: "long",
                        year: "numeric",
                        month: "long",
                        day: "numeric",
                      })}
                    </span>{" "}
                    at{" "}
                    <span className="text-primary font-medium">{time}</span>.
                    Awaiting confirmation from {outlet?.name}. Reference #{reference}.
                  </p>
                  <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                    <a
                      href="/my-appointments"
                      className="inline-flex items-center gap-2 rounded-full bg-primary text-primary-foreground px-6 py-3 text-sm font-medium hover:bg-teal transition-all shadow-soft hover:scale-105 active:scale-95 cursor-pointer"
                    >
                      <CalendarDays size={16} className="text-gold" />
                      View in My Appointments
                    </a>

                    <button
                      type="button"
                      onClick={resetForm}
                      className="inline-flex items-center gap-2 rounded-full border border-primary/30 px-6 py-3 text-sm text-primary transition-all hover:bg-cream hover:scale-105 active:scale-95 cursor-pointer"
                    >
                      Book Another Ritual
                    </button>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key={step}
                  custom={direction}
                  variants={slideVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                >
                  {/* ── Step 0: Select service ────────── */}
                  {step === 0 && (
                    <div>
                      <h3 className="font-display text-2xl text-primary mb-2">
                        Choose your ritual
                      </h3>
                      <p className="text-sm text-muted-foreground mb-6">
                        Select your salon and service.
                      </p>
                      {catalogError ? (
                        <div role="alert">Booking options are unavailable. <button type="button" className="underline" onClick={() => setAttempt(n => n + 1)}>Retry</button></div>
                      ) : !catalog ? <p>Loading booking options…</p> : (
                        <label className="block mb-4">Salon
                          <select className="block w-full border rounded-xl p-3 mt-1" value={outletId ?? ""}
                            onChange={e => { setOutletId(Number(e.target.value)); setSelectedService(null); setBookingError(""); }}>
                            {catalog.outlets.map(o => <option key={o.id} value={o.id}>{o.name} {o.city}</option>)}
                          </select>
                        </label>
                      )}
                      {catalog && !services.length && <p>No online options for this salon.</p>}
                      <div className="grid sm:grid-cols-2 gap-3">
                        {services.map(s => {
                          const Icon = s.icon;
                          const isSelected = selectedService === s.key;
                          return (
                            <button
                              key={s.key}
                              type="button"
                              onClick={() => { setSelectedService(s.key); setBookingError(""); }}
                              className={`group relative flex items-center gap-4 rounded-2xl border p-4 text-left transition-all duration-200 cursor-pointer hover:-translate-y-0.5 active:scale-[0.99] ${
                                isSelected
                                  ? "border-gold bg-gold/5 shadow-soft"
                                  : "border-border/50 hover:border-gold/40 hover:bg-cream/50"
                              }`}
                            >
                              <div
                                className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                                  isSelected
                                    ? "bg-gold text-primary"
                                    : "bg-cream text-primary/60 group-hover:bg-gold/20 group-hover:text-gold"
                                }`}
                              >
                                <Icon size={18} />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="font-display text-lg text-primary">
                                  {s.title}
                                </div>
                                <div className="flex items-center gap-3 mt-0.5">
                                  <span className="text-xs text-muted-foreground flex items-center gap-1">
                                    <Clock size={11} className="text-gold" />
                                    {s.duration}
                                  </span>
                                  <span className="text-xs font-medium text-primary/70">
                                    {s.price}
                                  </span>
                                </div>
                              </div>
                              {isSelected && (
                                <div className="w-6 h-6 rounded-full bg-gold flex items-center justify-center">
                                  <Check
                                    size={14}
                                    className="text-primary"
                                  />
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* ── Step 1: Date & Time ──────────── */}
                  {step === 1 && (
                    <div>
                      <h3 className="font-display text-2xl text-primary mb-2">
                        Pick your preferred slot
                      </h3>
                      <p className="text-sm text-muted-foreground mb-6">
                        Choose a date and time that works best for you.
                      </p>
                      <div className="grid md:grid-cols-2 gap-8">
                        {/* Calendar */}
                        <div>
                          <Label className="text-xs uppercase tracking-widest text-gold mb-3 block">
                            Date
                          </Label>
                          <div className="rounded-2xl border border-border/50 bg-background p-3 flex justify-center">
                            <Calendar
                              mode="single"
                              selected={date}
                              onSelect={setDate}
                              disabled={(d) => d < today}
                              className="[--cell-size:2.25rem]"
                            />
                          </div>
                        </div>

                        {/* Time slots */}
                        <div>
                          <Label className="text-xs uppercase tracking-widest text-gold mb-3 block">
                            Time
                          </Label>
                          <div className="grid grid-cols-3 gap-2 max-h-[20rem] overflow-y-auto scrollbar-hide pr-1">
                            {timeSlots.map((t) => (
                              <button
                                key={t}
                                type="button"
                                onClick={() => setTime(t)}
                                className={`rounded-xl py-2.5 px-3 text-sm transition-all duration-200 border cursor-pointer hover:scale-[1.02] active:scale-[0.98] ${
                                  time === t
                                    ? "border-gold bg-gold/10 text-primary font-medium shadow-sm"
                                    : "border-border/50 text-muted-foreground hover:border-gold/40 hover:bg-cream/50"
                                }`}
                              >
                                {t}
                              </button>
                            ))}
                          </div>
                          {date && time && (
                            <div className="mt-4 p-3 rounded-xl bg-gold/5 border border-gold/20 text-sm text-primary flex items-center gap-2">
                              <CalendarDays
                                size={14}
                                className="text-gold shrink-0"
                              />
                              <span>
                                {date.toLocaleDateString("en-US", {
                                  weekday: "short",
                                  month: "short",
                                  day: "numeric",
                                })}{" "}
                                at {time}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* ── Step 2: Personal details ─────── */}
                  {step === 2 && (
                    <div>
                      <h3 className="font-display text-2xl text-primary mb-2">
                        A little about you
                      </h3>
                      <p className="text-sm text-muted-foreground mb-6">
                        So we can personalize your experience.
                      </p>
                      <div className="grid sm:grid-cols-2 gap-5 max-w-xl">
                        <div className="space-y-2">
                          <Label
                            htmlFor="booking-first-name"
                            className="text-xs uppercase tracking-widest text-gold flex items-center gap-2"
                          >
                            <User size={12} /> First Name{" "}
                            <span className="text-destructive">*</span>
                          </Label>
                          <Input
                            id="booking-first-name"
                            name="firstName"
                            type="text"
                            autoComplete="given-name"
                            value={firstName}
                            onChange={(e) => setFirstName(e.target.value)}
                            placeholder="Your first name"
                            className="rounded-xl h-11 bg-background/50 border-border/50 focus:border-gold focus-visible:ring-gold/30"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label
                            htmlFor="booking-last-name"
                            className="text-xs uppercase tracking-widest text-gold flex items-center gap-2"
                          >
                            <User size={12} /> Last Name
                          </Label>
                          <Input
                            id="booking-last-name"
                            name="lastName"
                            type="text"
                            autoComplete="family-name"
                            value={lastName}
                            onChange={(e) => setLastName(e.target.value)}
                            placeholder="Your last name"
                            className="rounded-xl h-11 bg-background/50 border-border/50 focus:border-gold focus-visible:ring-gold/30"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label
                            htmlFor="booking-phone"
                            className="text-xs uppercase tracking-widest text-gold flex items-center gap-2"
                          >
                            <Phone size={12} /> Phone Number{" "}
                            <span className="text-destructive">*</span>
                          </Label>
                          <Input
                            id="booking-phone"
                            name="phone"
                            type="tel"
                            autoComplete="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="+60 12-345 6789"
                            className="rounded-xl h-11 bg-background/50 border-border/50 focus:border-gold focus-visible:ring-gold/30"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label
                            htmlFor="booking-email"
                            className="text-xs uppercase tracking-widest text-gold flex items-center gap-2"
                          >
                            <Mail size={12} /> Email Address
                          </Label>
                          <Input
                            id="booking-email"
                            name="email"
                            type="email"
                            autoComplete="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="your@email.com"
                            className="rounded-xl h-11 bg-background/50 border-border/50 focus:border-gold focus-visible:ring-gold/30"
                          />
                        </div>
                        <div className="sm:col-span-2 space-y-2">
                          <Label
                            htmlFor="booking-notes"
                            className="text-xs uppercase tracking-widest text-gold flex items-center gap-2"
                          >
                            <MessageSquare size={12} /> Special Requests
                          </Label>
                          <Textarea
                            id="booking-notes"
                            name="notes"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="Any preferences or allergies we should know about..."
                            rows={3}
                            className="rounded-xl bg-background/50 border-border/50 focus:border-gold focus-visible:ring-gold/30 resize-none"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* ── Step 3: Confirmation ─────────── */}
                  {step === 3 && selectedServiceData && (
                    <div>
                      <h3 className="font-display text-2xl text-primary mb-2">
                        Review your booking
                      </h3>
                      <p className="text-sm text-muted-foreground mb-6">
                        Please confirm your details for {outlet?.name}.
                      </p>
                      <div className="max-w-lg space-y-4">
                        {/* Service */}
                        <div className="flex flex-wrap items-center gap-3 p-4 [overflow-wrap:anywhere] rounded-2xl bg-cream/50 border border-border/30">
                          <div className="w-10 h-10 rounded-xl bg-gold/15 flex items-center justify-center">
                            <selectedServiceData.icon
                              size={18}
                              className="text-gold"
                            />
                          </div>
                          <div>
                            <div className="text-xs uppercase tracking-widest text-muted-foreground">
                              Service
                            </div>
                            <div className="font-display text-lg text-primary">
                              {selectedServiceData.title}
                            </div>
                          </div>
                          <div className="sm:ml-auto sm:text-right">
                            <div className="text-xs text-muted-foreground flex items-center gap-1">
                              <Clock size={11} className="text-gold" />
                              {selectedServiceData.duration}
                            </div>
                            <div className="font-display text-primary">
                              {selectedServiceData.price}
                            </div>
                          </div>
                        </div>

                        {/* Date & Time */}
                        <div className="flex items-center gap-4 p-4 rounded-2xl bg-cream/50 border border-border/30">
                          <div className="w-10 h-10 rounded-xl bg-gold/15 flex items-center justify-center">
                            <CalendarDays
                              size={18}
                              className="text-gold"
                            />
                          </div>
                          <div>
                            <div className="text-xs uppercase tracking-widest text-muted-foreground">
                              Date & Time
                            </div>
                            <div className="font-display text-lg text-primary">
                              {date?.toLocaleDateString("en-US", {
                                weekday: "long",
                                month: "long",
                                day: "numeric",
                                year: "numeric",
                              })}
                            </div>
                            <div className="text-sm text-muted-foreground">
                              {time}
                            </div>
                          </div>
                        </div>

                        {/* Guest details */}
                        <div className="flex items-center gap-4 p-4 rounded-2xl bg-cream/50 border border-border/30">
                          <div className="w-10 h-10 rounded-xl bg-gold/15 flex items-center justify-center">
                            <User size={18} className="text-gold" />
                          </div>
                          <div className="min-w-0 [overflow-wrap:anywhere]">
                            <div className="text-xs uppercase tracking-widest text-muted-foreground">
                              Guest
                            </div>
                            <div className="font-display text-lg text-primary">
                              {fullName || "Guest"}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                              <span className="flex min-w-0 max-w-full items-center gap-1">
                                <Phone size={12} />
                                {phone}
                              </span>
                              {email && (
                                <span className="flex min-w-0 max-w-full items-center gap-1">
                                  <Mail size={12} />
                                  <span className="min-w-0">{email}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Notes */}
                        {notes && (
                          <div className="p-4 [overflow-wrap:anywhere] rounded-2xl bg-cream/50 border border-border/30">
                            <div className="text-xs uppercase tracking-widest text-muted-foreground mb-1 flex items-center gap-2">
                              <MessageSquare
                                size={12}
                                className="text-gold"
                              />
                              Special Requests
                            </div>
                            <p className="text-sm text-primary/80 italic">
                              "{notes}"
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Bottom controls */}
          {step === 2 && validation && <p role="alert" className="mx-5 mt-3 text-sm text-red-700">{validation}</p>}
          {bookingError && <p ref={errorNotice} role="alert" className="mx-5 mt-3 text-sm text-red-700">{bookingError}</p>}
          {!submitted && (
            <div className="px-4 sm:px-8 md:px-12 pb-8">
              <div className="gold-divider mb-6" />
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={goBack}
                  className={`inline-flex items-center gap-2 rounded-full border border-primary/20 px-5 py-3 text-sm text-primary transition-all hover:bg-cream hover:scale-105 active:scale-95 cursor-pointer ${
                    step === 0 || isSubmitting
                      ? "opacity-0 pointer-events-none"
                      : ""
                  }`}
                >
                  <ArrowLeft size={16} />
                  Back
                </button>

                <button
                  type="button"
                  onClick={goNext}
                  disabled={!canProceed || isSubmitting}
                  className={`group inline-flex items-center gap-2 rounded-full px-4 sm:px-7 py-3 text-sm transition-all duration-200 cursor-pointer ${
                    canProceed && !isSubmitting
                      ? step === 3
                        ? "bg-gradient-to-r from-gold to-gold-soft text-primary shadow-glow hover:scale-105 active:scale-95"
                        : "bg-primary text-primary-foreground shadow-soft hover:scale-105 active:scale-95"
                      : "bg-muted text-muted-foreground cursor-not-allowed opacity-60"
                  }`}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      Confirming...
                    </>
                  ) : step === 3 ? (
                    <>
                      <Sparkles size={16} />
                      {bookingError ? "Retry Booking" : "Confirm Booking"}
                    </>
                  ) : (
                    <>
                      Continue
                      <ArrowRight
                        size={16}
                        className="group-hover:translate-x-1 transition-transform"
                      />
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Trust note */}
        <FadeIn delay={0.25} className="mt-10 text-center">
          <p className="text-xs text-muted-foreground">
            Prefer to book by phone?{" "}
            <a
              href="tel:+60322821234"
              className="text-primary underline decoration-gold underline-offset-4 hover:text-gold transition-colors"
            >
              Call +60 3-2282 1234
            </a>{" "}
            — we'd love to hear your voice.
          </p>
        </FadeIn>
      </div>
    </section>
  );
}
