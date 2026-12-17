"use client";

// Chat box: the user describes what they want, the assistant answers with up
// to 5 matching places from our data.

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { geoStatusMessage, useLocation } from "./useLocation";

type Place = {
  id: number;
  rank: number;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  distance: string;
  type: string | null;
  cuisine: string | null;
  openingHours: string | null;
  foods: string[];
  matchStatus: "verified" | "unverified" | "expired" | null;
  matchLabel: string | null;
  price: string | null;
  reason: string;
};

type Message = { role: "user" | "assistant"; content: string; places?: Place[]; error?: boolean };

const SUGGESTIONS = [
  "Phở bò gần Hồ Gươm",
  "Quán cà phê để ngồi làm việc",
  "Bún chả trong vòng 1 km",
  "Ăn vặt cho nhóm bạn buổi tối",
];

/** What the model sees of an earlier answer: the text plus the names it suggested. */
function historyText(m: Message): string {
  if (!m.places?.length) return m.content;
  return `${m.content}\n${m.places.map((p) => `${p.rank}. ${p.name} (${p.distance})`).join("\n")}`;
}

function locationLabel(source: string, label: string): string {
  if (source === "default") return "Hồ Hoàn Kiếm (mặc định)";
  if (source === "gps") return "Vị trí hiện tại của bạn";
  return label;
}

export function ChatFinder() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const { location, status, requestGps, reset } = useLocation();
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (messages.length) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    const next: Message[] = [...messages, { role: "user", content }];
    setMessages(next);
    setInput("");
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: next.filter((m) => !m.error).map((m) => ({ role: m.role, content: historyText(m) })),
          location: { lat: location.lat, lng: location.lng },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string; places?: Place[]; error?: string };
      if (!res.ok || data.error) throw new Error(data.error || "Có lỗi khi tìm quán. Bạn thử lại nhé.");
      setMessages((m) => [...m, { role: "assistant", content: data.message ?? "", places: data.places ?? [] }]);
    } catch (err) {
      const msg = err instanceof Error && err.message !== "Failed to fetch" ? err.message : "Mất kết nối. Bạn thử lại nhé.";
      setMessages((m) => [...m, { role: "assistant", content: msg, error: true }]);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(input);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send(input);
    }
  }

  const geoMsg = geoStatusMessage(status);

  return (
    <div className="chat">
      <div className="chat-log" aria-live="polite">
        {messages.length === 0 && (
          <div className="chat-welcome">
            <div className="chat-welcome-icon" aria-hidden>🍜</div>
            <h2>Bạn đang thèm gì?</h2>
            <p className="muted">
              Kể cho mình nghe bạn muốn ăn gì, đi với ai, xa gần thế nào. Mình sẽ tìm 5 quán hợp nhất quanh Hoàn Kiếm.
            </p>
            <div className="chips chat-suggestions">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" className="chip" onClick={() => void send(s)} disabled={busy}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="bubble bubble-user">{m.content}</div>
          ) : (
            <div key={i} className="bubble-assistant">
              <div className={`bubble bubble-bot${m.error ? " bubble-error" : ""}`}>{m.content}</div>
              {m.places && m.places.length > 0 && (
                <ol className="place-list">
                  {m.places.map((p) => (
                    <PlaceCard key={p.id} place={p} />
                  ))}
                </ol>
              )}
            </div>
          ),
        )}

        {busy && (
          <div className="bubble bubble-bot bubble-typing" role="status">
            <span className="dot" />
            <span className="dot" />
            <span className="dot" />
            <span className="sr-only">Đang tìm quán…</span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form className="chat-input" onSubmit={onSubmit}>
        <label htmlFor="chat-text" className="sr-only">
          Mong muốn của bạn
        </label>
        <textarea
          id="chat-text"
          ref={inputRef}
          rows={1}
          maxLength={600}
          placeholder="Ví dụ: bún chả ngon gần phố cổ, đi bộ được…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          disabled={busy}
        />
        <button type="submit" className="btn btn-primary" disabled={busy || !input.trim()}>
          Gửi
        </button>
      </form>

      <div className="chat-location small muted">
        <span>
          📍 Tính khoảng cách từ: <strong>{locationLabel(location.source, location.label)}</strong>
        </span>
        <button type="button" className="link-btn" onClick={requestGps} disabled={status === "requesting"}>
          {status === "requesting" ? "Đang lấy vị trí…" : "Dùng vị trí của tôi"}
        </button>
        {location.source !== "default" && (
          <button type="button" className="link-btn" onClick={reset}>
            Về Hồ Hoàn Kiếm
          </button>
        )}
        {messages.length > 0 && (
          <button type="button" className="link-btn" onClick={() => setMessages([])} disabled={busy}>
            Cuộc trò chuyện mới
          </button>
        )}
        {geoMsg && <span className="chat-geo-error">{geoMsg}</span>}
      </div>
    </div>
  );
}

function PlaceCard({ place: p }: { place: Place }) {
  const badge = p.matchStatus === "verified" ? "badge-ok" : "badge-warn";
  return (
    <li className="card place-card">
      <span className="place-rank" aria-hidden>{p.rank}</span>
      <div className="place-body">
        <div className="spread">
          <Link href={`/restaurants/${p.id}`} className="place-name">
            {p.name}
          </Link>
          <span className="badge badge-neutral">{p.distance}</span>
        </div>
        {p.reason && <p className="place-reason">{p.reason}</p>}
        <div className="row small">
          {p.type && <span className="badge badge-neutral">{p.type}</span>}
          {p.matchLabel && <span className={`badge ${badge}`}>{p.matchLabel}</span>}
          {p.price && <span className="badge badge-neutral">💰 {p.price}</span>}
        </div>
        {p.foods.length > 0 && <div className="small muted">Món: {p.foods.join(", ")}</div>}
        {p.address && <div className="small muted">{p.address}</div>}
        {p.openingHours && <div className="small muted">Giờ mở cửa: {p.openingHours}</div>}
        <div className="row small place-actions">
          <Link href={`/restaurants/${p.id}`}>Xem chi tiết</Link>
          <a href={`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`} target="_blank" rel="noreferrer">
            Chỉ đường ↗
          </a>
        </div>
      </div>
    </li>
  );
}
