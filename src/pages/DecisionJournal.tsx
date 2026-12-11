import { supabase } from "../auth/supabase";
import { useEffect, useState } from "react";
import type { Transaction } from "../types";
const labels = {
  thesis: "Инвестиционный тезис",
  price: "Цена на дату решения, USD",
  fair: "Справедливая стоимость, USD",
  horizon: "Горизонт инвестирования",
  risks: "Основные риски",
  catalysts: "Катализаторы",
  reason: "Причина покупки или продажи",
  review: "Условия пересмотра тезиса",
  outcome: "Итоговая оценка решения",
} as const;
type Entry = Record<keyof typeof labels, string> & {
  id: string;
  symbol: string;
  date: string;
  operation: string;
};
function blank(): Entry {
  return {
    id: crypto.randomUUID(),
    date: new Date().toISOString().slice(0, 10),
    symbol: "",
    operation: "",
    thesis: "",
    price: "",
    fair: "",
    horizon: "",
    risks: "",
    catalysts: "",
    reason: "",
    review: "",
    outcome: "",
  };
}
export function DecisionJournal({
  userId,
  transactions,
  onCompany,
}: {
  userId: string;
  transactions: Transaction[];
  onCompany: (symbol: string) => void;
}) {
  const prefix = "assetmind:" + userId + ":decision:";
  const [draft, setDraft] = useState<Entry>(blank);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [status, setStatus] = useState("");
  const [remote, setRemote] = useState(false);
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const rows = new Map<string, Entry>();
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key?.startsWith(prefix)) {
            const row: Entry = JSON.parse(localStorage.getItem(key)!);
            rows.set(row.id, row);
          }
        }
        let synced = false;
        if (supabase) {
          const { data, error } = await supabase
            .from("investment_decisions")
            .select("decision")
            .eq("user_id", userId);
          if (!error) {
            synced = true;
            for (const item of data ?? []) {
              const row = item.decision as Entry;
              rows.set(row.id, row);
            }
          }
        }
        if (active) {
          setRemote(synced);
          setEntries(
            [...rows.values()].sort((a, b) => b.date.localeCompare(a.date)),
          );
        }
      } catch {
        if (active) setStatus("Не удалось прочитать журнал.");
      }
    }
    void refresh();
    window.addEventListener("storage", refresh);
    return () => {
      active = false;
      window.removeEventListener("storage", refresh);
    };
  }, [prefix, revision, userId]);
  async function save() {
    setSaving(true);
    try {
      if (remote && supabase) {
        const { error } = await supabase
          .from("investment_decisions")
          .upsert(
            {
              id: draft.id,
              user_id: userId,
              decision: draft,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id,id" },
          );
        if (error)
          throw new Error(
            "Сохранение в аккаунт не удалось. Повторите попытку.",
          );
        localStorage.removeItem(prefix + draft.id);
      } else localStorage.setItem(prefix + draft.id, JSON.stringify(draft));
      setRevision((n) => n + 1);
      setDraft(blank());
      setStatus(
        remote
          ? "Запись сохранена в аккаунте."
          : "Запись сохранена в этом браузере.",
      );
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "Не удалось сохранить запись.",
      );
    } finally {
      setSaving(false);
    }
  }
  function field(key: keyof Entry, value: string) {
    setDraft((d) => ({ ...d, [key]: value }));
  }
  return (
    <div className="journal-layout">
      <section className="card">
        <h2>Инвестиционные решения</h2>
        <p className="caption">
          {remote
            ? "Сохранение в аккаунте Supabase. Локальные записи можно перенести, открыв и сохранив их."
            : "Хранилище аккаунта недоступно. Записи сохраняются в этом браузере."}
        </p>
        {!entries.length && <p>Пока нет записей.</p>}
        {entries.map((entry) => (
          <article key={entry.id}>
            <time>{entry.date}</time>
            <h3>
              <button
                className="text-button"
                onClick={() => onCompany(entry.symbol)}
              >
                {entry.symbol}
              </button>
            </h3>
            <p>{entry.thesis}</p>
            <button
              className="btn btn-ghost"
              onClick={() => {
                setDraft(entry);
                setStatus("");
              }}
            >
              Открыть запись
            </button>
          </article>
        ))}
      </section>
      <section className="card">
        <h2>
          {entries.some((e) => e.id === draft.id)
            ? "Редактирование решения"
            : "Новое решение"}
        </h2>
        <form
          className="decision-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label>
            Компания
            <input
              className="input"
              required
              maxLength={10}
              pattern="[A-Z][A-Z0-9.\-]*"
              value={draft.symbol}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  symbol: e.target.value.toUpperCase(),
                  operation: "",
                })
              }
            />
          </label>
          <label>
            Дата решения
            <input
              className="input"
              required
              type="date"
              value={draft.date}
              onChange={(e) => field("date", e.target.value)}
            />
          </label>
          <label>
            Связанная операция
            <select
              className="input"
              value={draft.operation}
              onChange={(e) => field("operation", e.target.value)}
            >
              <option value="">Без привязки</option>
              {transactions
                .filter((t) => t.symbol === draft.symbol)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.timestamp.slice(0, 10)} · {t.type} · {t.symbol}
                  </option>
                ))}
            </select>
          </label>
          {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => (
            <label key={key}>
              {labels[key]}
              {key === "price" || key === "fair" ? (
                <input
                  className="input"
                  type="number"
                  step="any"
                  min="0"
                  value={draft[key]}
                  onChange={(e) => field(key, e.target.value)}
                />
              ) : (
                <textarea
                  className="input"
                  rows={2}
                  maxLength={20000}
                  required={key === "thesis"}
                  value={draft[key]}
                  onChange={(e) => field(key, e.target.value)}
                />
              )}
            </label>
          ))}
          <button className="btn btn-primary" disabled={saving}>
            Сохранить
          </button>
          <button
            className="btn btn-ghost"
            type="button"
            onClick={() => setDraft(blank())}
          >
            Новая запись
          </button>
        </form>
        {status && <p role="status">{status}</p>}
      </section>
    </div>
  );
}
