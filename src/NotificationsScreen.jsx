import { useEffect, useState } from "react";
import { PUSH_CHANNELS } from "./lib/config.js";
import { pushSupport, isIOS, currentChannels, setChannels } from "./lib/push.js";

// #notifications, behind the ⋮ in the nav. One tick box per channel; ticking
// one asks for permission (first time) and subscribes this device. Unticking
// the last one unsubscribes it. See src/lib/push.js.

export default function NotificationsScreen() {
  const support = pushSupport();
  const [on, setOn] = useState(null); // null while reading what this device has
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const blocked = support === "ok" && Notification.permission === "denied";

  useEffect(() => {
    let live = true;
    currentChannels().then((c) => { if (live) setOn(c); }, () => { if (live) setOn([]); });
    return () => { live = false; };
  }, []);

  async function toggle(key, checked) {
    const next = PUSH_CHANNELS.map((c) => c.key)
      .filter((k) => (k === key ? checked : on.includes(k)));
    setBusy(true);
    setError("");
    try {
      setOn(await setChannels(next));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="form-root">
      <div className="form-masthead">
        <div className="form-title">The Worm Street Journal</div>
        <div className="form-subtitle">Notifications</div>
      </div>

      {support === "ios-install" && (
        <div className="form-login-note">
          On an iPhone, notifications only work from the Home Screen app.
          <ol style={{ margin: "10px 0 0", paddingLeft: 20 }}>
            <li>Tap <b>Share</b> (the square with the arrow).</li>
            <li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
            <li>Open <b>Worm Street</b> from your Home Screen and come back here: ⋮ in the top corner.</li>
          </ol>
        </div>
      )}

      {support === "ios-old" && (
        <div className="form-login-note">
          Notifications need iOS 16.4 or later. Update your phone in Settings, then come back.
        </div>
      )}

      {support === "unsupported" && (
        <div className="form-login-note">
          This browser can&apos;t do notifications. If you opened the link from another app,
          open it in {isIOS() ? "Safari" : "Chrome"} instead.
        </div>
      )}

      {blocked && (
        <div className="form-login-note">
          Notifications are blocked for this site. Turn them back on in your
          {" "}{isIOS() ? "iPhone's Settings → Notifications → Worm Street" : "browser's site settings"},
          then come back.
        </div>
      )}

      {support === "ok" && !blocked && (
        <div className="form-group">
          {PUSH_CHANNELS.map((c) => (
            <label key={c.key} className="form-check">
              <input
                type="checkbox"
                checked={!!on?.includes(c.key)}
                disabled={on === null || busy}
                onChange={(e) => toggle(c.key, e.target.checked)}
              />
              <span>
                {c.label}
                <small>{c.hint}</small>
              </span>
            </label>
          ))}
          <div className="form-note">
            For this {isIOS() ? "phone" : "device"} only. No login needed.
          </div>
        </div>
      )}

      {error && <div className="error-msg">{error}</div>}
    </div>
  );
}
