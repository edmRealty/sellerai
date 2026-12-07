(function () {
  var key = "sa_cookie_consent";
  var existing = null;
  try { existing = localStorage.getItem(key); } catch (e) { existing = "denied"; }
  if (existing) return;
  var bar = document.createElement("div");
  bar.setAttribute("role", "dialog");
  bar.setAttribute("aria-label", "Cookie choices");
  bar.style.cssText = "position:fixed;bottom:0;left:0;right:0;z-index:9999;background:#0f172a;color:#fff;padding:14px 16px;display:flex;gap:12px;flex-wrap:wrap;align-items:center;justify-content:space-between;font:14px/1.45 system-ui,sans-serif";
  var text = document.createElement("p");
  text.style.margin = "0";
  text.style.maxWidth = "640px";
  text.textContent = "SellerAI uses analytics cookies only after you allow them. Advertising cookies stay off.";
  var actions = document.createElement("div");
  actions.style.display = "flex";
  actions.style.gap = "8px";
  function choose(value) {
    try { localStorage.setItem(key, value); } catch (e) {}
    if (window.gtag) {
      window.gtag("consent", "update", { analytics_storage: value === "granted" ? "granted" : "denied" });
    }
    bar.remove();
  }
  function button(label, value) {
    var el = document.createElement("button");
    el.type = "button";
    el.textContent = label;
    el.style.cssText = "border:0;border-radius:999px;padding:8px 14px;font-weight:700;cursor:pointer";
    el.addEventListener("click", function () { choose(value); });
    return el;
  }
  actions.append(button("Allow analytics", "granted"), button("Decline", "denied"));
  bar.append(text, actions);
  document.body.appendChild(bar);
})();
