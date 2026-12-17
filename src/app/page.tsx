import { ChatFinder } from "@/components/ChatFinder";

export default function HomePage() {
  return (
    <section className="chat-page" aria-labelledby="chat-title">
      <h1 id="chat-title" className="chat-title">
        Hôm nay ăn gì?
      </h1>
      <ChatFinder />
    </section>
  );
}
