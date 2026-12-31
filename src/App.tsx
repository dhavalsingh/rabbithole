/**
 * Shell: router, top bar, screens, and the overlays that float above every screen.
 *
 *   /              Home       paste a link or text, pick a suggestion, resume
 *   /read/:docId   Reader     the sliding panes
 *   /history       History    pages and concepts you've decoded
 *   /profile       Profile    the agent's picture of you
 *   /about         About      what this is and how the agent link works
 */
import { useEffect, useRef } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import { AgentDrawer } from "@/components/agent-drawer";
import { Wordmark } from "@/components/icons";
import { AgentSaying, Toast } from "@/components/toast";
import { TopBar } from "@/components/top-bar";
import { useReader, useStore } from "@/hooks";
import { History } from "@/screens/history";
import { Home } from "@/screens/home";
import { Profile } from "@/screens/profile";
import { Reader } from "@/screens/reader/reader";
import { About } from "@/screens/about";

export function App() {
  return (
    <BrowserRouter>
      <Shell />
    </BrowserRouter>
  );
}

function Shell() {
  const booted = useStore((s) => s.booted);
  const agentOpen = useStore((s) => s.session.drawerOpen);
  const reader = useReader();
  useRouteSync();
  usePaneKeys();
  useSharedTrail(booted);

  if (!booted) return <Boot />;

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <TopBar />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/read/:docId" element={<Reader agentOpen={agentOpen} />} />
        <Route path="/history" element={<History />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/about" element={<About />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {agentOpen && <AgentDrawer onClose={() => reader.setDrawerOpen(false)} />}
      <AgentSaying />
      <Toast />
    </div>
  );
}

function Boot() {
  return (
    <div className="flex h-screen items-center justify-center">
      <span className="animate-pulse-fast">
        <Wordmark size={22} />
      </span>
    </div>
  );
}

/**
 * Keeps the URL and `session.docId` in step. The sdk sets docId (a click, or the
 * agent calling rabbithole_open); the URL follows. Reloading /read/:id goes the other
 * way inside <Reader/>.
 */
function useRouteSync() {
  const reader = useReader();
  const importing = useStore((s) => s.session.loading?.live);
  const docId = useStore((s) => s.session.docId);
  const navigate = useNavigate();
  const location = useLocation();
  const prev = useRef(docId);
  const pending = useRef<string | null>(null);
  useEffect(() => {
    // Keep the form and its drafts until the article is ready. Leaving Home cancels the pending import.
    if (importing && location.pathname === "/") {
      pending.current = docId;
      return;
    }
    if (importing && pending.current === docId) return reader.close();
    pending.current = null;
    if (docId === prev.current) return;
    prev.current = docId;
    const onReader = location.pathname.startsWith("/read/");
    if (docId && location.pathname !== `/read/${docId}`) navigate(`/read/${docId}`);
    else if (!docId && onReader) navigate("/");
  }, [docId, importing, location.pathname, navigate, reader]);
}

/** Esc / Backspace outside an input closes the rightmost pane. */
function usePaneKeys() {
  const reader = useReader();
  const location = useLocation();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" && e.key !== "Backspace") return;
      const t = e.target as HTMLElement;
      const tag = (t.tagName || "").toLowerCase();
      if (t.closest("dialog") || document.querySelector(":popover-open")) return;
      if (tag === "input" || tag === "textarea" || t.isContentEditable) return;
      if (!location.pathname.startsWith("/read/")) return;
      e.preventDefault();
      reader.popLast();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reader, location.pathname]);
}

/** `/#trail=…` links: open the shared document and replay its panes. */
function useSharedTrail(booted: boolean) {
  const reader = useReader();
  const { hash } = useLocation();
  useEffect(() => {
    if (!booted || !location.hash.includes("trail=")) return;
    history.replaceState(history.state, "", location.pathname);
    void reader.openSharedTrail(hash);
  }, [booted, hash, reader]);
}
