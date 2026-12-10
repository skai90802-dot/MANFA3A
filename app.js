const MIN = 500, MAX = 5000, STEP = 100, KEY = "manfa3a.requests";
const $ = (id) => document.getElementById(id);
let price = MIN, service = "", map = null;

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}
function save(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { alert("Could not save on this device."); }
}
function render() {
  const box = $("history");
  box.replaceChildren(...load().slice(0, 3).map((r) => {
    const div = document.createElement("div");
    const small = document.createElement("small");
    div.className = "item";
    div.textContent = `🕘 ${r.service} · ${r.price} DZD`;
    small.textContent = r.place + (r.note ? " — " + r.note : "");
    div.append(small);
    return div;
  }));
}
function setPrice(v) {
  price = Math.min(MAX, Math.max(MIN, v));
  $("price").textContent = price;
}
function closeMenu() { $("menu").hidden = $("shade").hidden = true; }

if (window.L) {
  map = L.map("map", { zoomControl: false }).setView([36.75, 3.06], 13);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(map);
  map.on("moveend", () => {
    const c = map.getCenter();
    $("place").textContent = `${c.lat.toFixed(4)}, ${c.lng.toFixed(4)}`;
  });
} else {
  $("place").textContent = "Map unavailable";
}

$("locate").onclick = () => {
  if (!map || !navigator.geolocation) return alert("Location is not available.");
  navigator.geolocation.getCurrentPosition(
    (p) => map.setView([p.coords.latitude, p.coords.longitude], 16),
    () => alert("Please allow location access."));
};
document.querySelectorAll("[data-service]").forEach((b) => b.onclick = () => {
  service = b.dataset.service;
  $("title").textContent = service;
  $("note").value = "";
  $("range").textContent = `Between ${MIN} and ${MAX} DZD`;
  setPrice(MIN);
  $("order").returnValue = "";
  $("order").showModal();
});
$("minus").onclick = () => setPrice(price - STEP);
$("plus").onclick = () => setPrice(price + STEP);
$("order").onclose = () => {
  if ($("order").returnValue !== "save") return;
  save([{ service, price, note: $("note").value.trim(), place: $("place").textContent }, ...load()]);
  render();
};
$("menuBtn").onclick = () => { $("menu").hidden = $("shade").hidden = false; };
$("shade").onclick = closeMenu;
document.querySelectorAll("[data-view]").forEach((b) => b.onclick = () => {
  closeMenu();
  if (b.dataset.view === "clear" && confirm("Delete all saved requests?")) { save([]); render(); }
  if (b.dataset.view === "history") $("history").scrollIntoView({ behavior: "smooth" });
});
render();
