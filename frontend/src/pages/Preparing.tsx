import { ArrowLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { api, type Book } from "../lib/api";
import { clearSetup, pendingSetup } from "../lib/pendingSetup";
import { VanGoghScreen } from "../components/VanGoghLoader";

/**
 * Shown the moment the reader finishes setup: nothing but a wide Van Gogh loader. Behind it the
 * server paints (the first page first, often already started during the look step), narrates and
 * composes the music, all at once, and this screen loads the first pictures as they arrive. It
 * stays for at least WAIT_SECS and until the first page's picture is ready and loaded and its
 * narration is made, so the book opens on a painted page that plays at once when Listen is pressed
 * (at most MAX_WAIT_SECS, in case painting or narrating is stuck).
 */
const WAIT_SECS = 15;
const PHRASES = ["Painting your book", "Adding magic", "Mixing the colours", "Teaching the narrator your story", "Composing the music"];
const MAX_WAIT_SECS = 90;
const PRELOAD = 3; // pictures of the first pages to have loaded before the book opens

export default function Preparing() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [setupDone, setSetupDone] = useState(() => !pendingSetup(id));
  const [error, setError] = useState("");
  const [book, setBook] = useState<Book | null>(null);
  const [timeUp, setTimeUp] = useState(false);
  const [tooLong, setTooLong] = useState(false);
  const [firstLoaded, setFirstLoaded] = useState(false);
  // the first page's narration, asked for once its picture is done: by then any summary or translation
  // is finished, so the narration is of the final text (the server joins the narration it already started)
  const [firstPainted, setFirstPainted] = useState(false);
  const [audioDone, setAudioDone] = useState(false);
  const loaded = useRef(new Set<string>());

  // the setup request started on the last setup step
  useEffect(() => {
    const request = pendingSetup(id);
    if (!request) return;
    let live = true;
    request
      .then(() => live && setSetupDone(true))
      .catch((e: Error) => live && setError(e.message || "Something went wrong"))
      .finally(() => clearSetup(id));
    return () => {
      live = false;
    };
  }, [id]);

  // once it is made, follow the painting and load the first pictures
  useEffect(() => {
    if (!setupDone || error) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = () =>
      api
        .get<Book>(`/books/${id}`)
        .then((b) => {
          if (!live) return;
          setBook(b);
          b.pages.slice(0, PRELOAD).forEach((p, i) => {
            if (p.image_status === "ready" && p.image_url && !loaded.current.has(p.image_url)) {
              loaded.current.add(p.image_url);
              const img = new Image();
              if (i === 0) img.onload = img.onerror = () => live && setFirstLoaded(true);
              img.src = p.image_url;
            }
            // a first page that could not be painted opens as it is, rather than keeping the reader waiting
            if (i === 0 && p.image_status !== "pending" && p.image_status !== "ready") setFirstLoaded(true);
            if (i === 0 && p.image_status !== "pending") setFirstPainted(true);
          });
          timer = setTimeout(poll, 1500);
        })
        .catch(() => live && (timer = setTimeout(poll, 3000)));
    poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [setupDone, error, id]);

  // a page that cannot be narrated (no narration on the server, an error) opens all the same
  useEffect(() => {
    if (!firstPainted) return;
    let live = true;
    api
      .blob(`/books/${id}/pages/0/audio`)
      .catch(() => {})
      .finally(() => live && setAudioDone(true));
    return () => {
      live = false;
    };
  }, [firstPainted, id]);

  useEffect(() => {
    const t = setTimeout(() => setTimeUp(true), WAIT_SECS * 1000);
    const cap = setTimeout(() => setTooLong(true), MAX_WAIT_SECS * 1000);
    return () => {
      clearTimeout(t);
      clearTimeout(cap);
    };
  }, []);

  // open the book once the wait is over, its first picture is in and its first narration made (the brush finishes first)
  const ready = timeUp && setupDone && !error && ((firstLoaded && audioDone) || tooLong);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => navigate(`/book/${id}`, { replace: true }), 700);
    return () => clearTimeout(t);
  }, [ready, id, navigate]);

  // arriving here without a setup (a reload, an old link) on a book still in draft: back to setup
  if (book?.status === "draft" && !pendingSetup(id)) return <Navigate to={`/book/${id}/setup`} replace />;

  if (error) {
    return (
      <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-canvas px-4">
        <div className="max-w-md text-center text-ink">
          <p className="text-lg font-semibold">The book could not be made</p>
          <p className="mt-2 text-sm text-muted">{error}</p>
          <Link to={`/book/${id}/setup`} className="btn-primary mt-6 inline-flex">
            <ArrowLeft size={15} /> Back to setup
          </Link>
        </div>
      </div>
    );
  }
  return <VanGoghScreen seconds={WAIT_SECS} done={ready} phrases={PHRASES} slowStart />;
}
