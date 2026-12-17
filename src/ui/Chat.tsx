import { FormEvent, useEffect, useRef, useState } from 'react';
import { ChatMessage, sendChat } from '../online/room';

export function Chat({ code, name, uid, messages }: { code: string; name: string; uid: string; messages: ChatMessage[] }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText('');
    try {
      await sendChat(code, name, t);
      setErr('');
    } catch (e2) {
      setErr(`Không gửi được: ${(e2 as Error).message}`);
      setText(t);
    }
  }

  return (
    <div className="chat">
      <h3>Trò chuyện</h3>
      <div className="chat-list" ref={listRef}>
        {messages.length === 0 && <p className="muted small">Chưa có tin nhắn.</p>}
        {messages.map((m) => (
          <p key={m.id} className={m.uid === uid ? 'mine' : ''}>
            <b>{m.name}:</b> {m.text}
          </p>
        ))}
      </div>
      {err && <p className="error">{err}</p>}
      <form className="chat-form" onSubmit={submit}>
        <input value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder="Nhập tin nhắn…" />
        <button className="primary">Gửi</button>
      </form>
    </div>
  );
}
