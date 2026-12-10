const SERVICES = {
  leak: ["Fix a leak", "💧", 4000], mixer: ["Replace mixer", "🚿", 2500], install: ["Install tap", "🚰", 2000],
  flex: ["Flexible hose", "🔧", 2500], stop: ["Stop valve", "🛑", 1200],
};
const MIN = 500, STEP = 100;
const WILAYAS = "أدرار,الشلف,الأغواط,أم البواقي,باتنة,بجاية,بسكرة,بشار,البليدة,البويرة,تمنراست,تبسة,تلمسان,تيارت,تيزي وزو,الجزائر,الجلفة,جيجل,سطيف,سعيدة,سكيكدة,سيدي بلعباس,عنابة,قالمة,قسنطينة,المدية,مستغانم,المسيلة,معسكر,ورقلة,وهران,البيض,إليزي,برج بوعريريج,بومرداس,الطارف,تندوف,تيسمسيلت,الوادي,خنشلة,سوق أهراس,تيبازة,ميلة,عين الدفلى,النعامة,عين تموشنت,غرداية,غليزان,تيميمون,برج باجي مختار,أولاد جلال,بني عباس,عين صالح,عين قزام,تقرت,جانت,المغير,المنيعة".split(",");

// Accounts are phone + password. Supabase's free email login stores the number as an address; nothing is sent to it.
const PHONE_DOMAIN = "@skai90802-dot.github.io";
const cleanPhone = (v) => v.replace(/[\s.-]/g, "").replace(/^(\+213|00213)/, "0");
const accountPhone = () => user?.email?.endsWith(PHONE_DOMAIN) ? user.email.slice(1, -PHONE_DOMAIN.length) : "";
const $ = (id) => document.getElementById(id);
const db = window.supabase && CONFIG.key ? window.supabase.createClient(CONFIG.url, CONFIG.key) : null;
let thread = null, chatTimer = 0, data = null, user = null, screen = "home", seen = "", map = null, markers = null, here = null, order = null;

// Build elements with text content only, so user text is never read as HTML.
function h(tag, props = {}, ...kids) {
  const el = Object.assign(document.createElement(tag), props);
  for (const key of ["placeholder", "title", "alt"]) if (props[key]) el[key] = t(props[key]);
  el.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false).map((k) => (typeof k === "string" ? t(k) : k)));
  return el;
}
const btn = (text, onclick, className = "plain") => h("button", { type: "button", className, onclick }, text);
const card = (...kids) => h("div", { className: "card-box" }, ...kids);
const title = (text) => h("h2", {}, text);
const note = (text) => h("p", { className: "muted" }, text);
const money = (n) => `${n} ${t("DZD")}`;
const name = (s) => t(SERVICES[s]?.[0] ?? s);

function say(text) {
  $("msg").textContent = t(text || "");
  $("msg").hidden = !text;
}
async function call(fn, args) {
  say("");
  const { data: out, error } = await db.rpc(fn, args);
  if (error) { say(error.message); return null; }
  return out ?? true;
}
async function act(fn, args) {
  if (await call(fn, args)) await refresh(true);
}

async function refresh(force) {
  if (!db) return render();
  const { data: auth } = await db.auth.getSession();
  user = auth.session?.user ?? null;
  if (user) {
    const { data: out, error } = await db.rpc("home");
    if (error) return say(error.message);
    data = out;
  } else data = null;
  // Redraw only on change, so typing is not interrupted.
  const now = JSON.stringify([user?.id, data]);
  if (force || now !== seen) {
    // Vibrate when something new arrives while the app is open.
    if (!force && seen) navigator.vibrate?.(200);
    seen = now;
    if (screen !== "chat") render();
  }
}
function go(to) {
  screen = to;
  order = null;
  closeMenu();
  say("");
  render();
}

function stepper(start, max, onChange) {
  let value = start;
  const out = h("output", {}, money(value));
  const move = (d) => { value = Math.min(max, Math.max(MIN, value + d)); out.textContent = money(value); onChange(value); };
  return h("div", {}, h("div", { className: "price" }, btn("−", () => move(-STEP), "round2"), out, btn("+", () => move(STEP), "round2")),
    note(`${t("Between")} ${MIN} ${t("and")} ${max} ${t("DZD, labour only")}`));
}
function pins(list) {
  if (!markers) return;
  markers.clearLayers();
  for (const p of list) {
    if (p.lat == null) continue;
    L.circleMarker([p.lat, p.lng], { radius: 9, color: "#fff", weight: 2, fillColor: "#22d3ee", fillOpacity: 1 })
      .bindTooltip(h("span", {}, p.label), { permanent: true, direction: "top" }).addTo(markers);
  }
}

function services() {
  return h("section", { className: "grid" }, Object.entries(SERVICES).map(([key, [label, icon]]) =>
    h("button", { type: "button", className: "card", onclick: () => { order = { service: key, price: MIN }; render(); } },
      h("span", {}, label), h("i", {}, icon))));
}
function orderForm() {
  const area = h("input", { placeholder: "Neighbourhood or town", maxLength: 80, required: true });
  const send = async (e) => {
    e.preventDefault();
    if (!user) return go("auth");
    if (!data) return go("profile");
    const c = map?.getCenter();
    const ok = await call("create_request", { p_service: order.service, p_price: order.price, p_area: area.value,
      p_lat: c?.lat ?? null, p_lng: c?.lng ?? null });
    if (ok) { order = null; await refresh(true); }
  };
  return h("form", { className: "panel", onsubmit: send }, btn("← Back", () => go("home"), "link"),
    title(name(order.service)), stepper(order.price, SERVICES[order.service][2], (v) => (order.price = v)), area,
    h("button", { className: "btn" }, "Find a plumber"));
}

function profileOf(w) {
  const photos = (w.photos || []).map((p) => h("img", { src: db.storage.from("work").getPublicUrl(p).data.publicUrl, alt: "Work photo" }));
  return h("details", {}, h("summary", {}, `${w.name} · ★ ${w.rating ?? t("New")} · ${w.jobs} ${t("jobs")}`),
    photos.length ? h("div", { className: "photos" }, photos) : note("No work photos yet"));
}
const phone = (c) => c && h("p", {}, `${c.name}: `, h("a", { href: `tel:${c.phone}` }, c.phone));

function clientView() {
  const r = data.active;
  if (!r) return order ? [orderForm()] : [h("div", { className: "panel" }, btn("🔍 What needs fixing, and for how much?", () => { order = { service: "leak", price: MIN }; render(); }, "search")), services()];
  const max = SERVICES[r.service][2];
  if (r.status === "agreed") return [card(title(`${t("Agreed")}: ${money(r.agreed_price)}`), note(`${name(r.service)} · ${r.area}`), phone(r.contact),
    note("When the job is done, rate the plumber:"),
    h("div", { className: "row" }, [1, 2, 3, 4, 5].map((n) => btn(`${n}★`, () => act("close_request", { p_request: r.id, p_done: true, p_rating: n })))),
    chatButton(r.id, r.worker_id),
    btn("Cancel agreement", () => act("close_request", { p_request: r.id, p_done: false }), "link"))];
  return [card(title(`${name(r.service)} · ${money(r.price)}`), note(r.offers.length ? "Offers from plumbers:" : "Waiting for offers from plumbers in your wilaya…")),
    ...r.offers.map((o) => {
      let counter = o.price;
      return card(profileOf(o.worker), title(money(o.price)), chatButton(r.id, o.worker.id), o.turn === "client" ? [
        btn(`${t("Accept")} ${money(o.price)}`, () => act("accept_offer", { p_offer: o.id, p_price: o.price }), "btn"),
        stepper(o.price, max, (v) => (counter = v)),
        btn("Send counter price", () => act("counter_offer", { p_offer: o.id, p_price: counter })),
      ] : note("Waiting for the plumber to answer"));
    }),
    btn("Cancel request", () => act("close_request", { p_request: r.id, p_done: false }), "link")];
}

function workerView() {
  const p = data.profile;
  const file = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp", hidden: true, onchange: async () => {
    const f = file.files[0];
    if (!f) return;
    if (f.size > 6e6) return say("Choose a photo under 6 MB");
    const path = `${user.id}/${Date.now()}.${f.type.split("/")[1]}`;
    const { error } = await db.storage.from("work").upload(path, f);
    if (error) return say(error.message);
    await act("set_photo", { p_path: path, p_add: true });
  } });
  const share = () => {
    if (p.sharing) return act("share_location", {});
    if (!navigator.geolocation) return say("Location is not available");
    navigator.geolocation.getCurrentPosition((g) => act("share_location", { p_lat: g.coords.latitude, p_lng: g.coords.longitude }),
      () => say("Please allow location access"));
  };
  return [
    card(title("My public profile"), btn(p.sharing ? "Hide me from the map" : "Show me on the map for 12 hours", share),
      note("Customers in your wilaya see your name, rating, photos and a position accurate to about 1 km."),
      h("div", { className: "photos" }, p.photos.map((path) => h("button", { type: "button", title: "Remove photo", onclick: async () => {
        if (!confirm(t("Remove this photo?"))) return;
        await db.storage.from("work").remove([path]);
        await act("set_photo", { p_path: path, p_add: false });
      } }, h("img", { src: db.storage.from("work").getPublicUrl(path).data.publicUrl, alt: "My work" })))),
      p.photos.length < 6 && btn("📷 Add work photo", () => file.click()), file),
    data.jobs.length > 0 && title("Your current jobs"),
    ...data.jobs.map((j) => card(title(`${name(j.service)} · ${money(j.price)}`), note(j.area), phone(j.contact), chatButton(j.id, user.id),
      j.lat != null && h("a", { href: `https://www.google.com/maps/dir/?api=1&destination=${j.lat},${j.lng}`, target: "_blank", rel: "noreferrer" }, "Get directions"),
      btn("Cancel job", () => act("close_request", { p_request: j.id, p_done: false }), "link"))),
    title("Requests in your wilaya"),
    !data.open.length && note("No requests yet. They appear here as they arrive."),
    ...data.open.map((r) => {
      const o = r.offer;
      let value = o?.price ?? r.price;
      return card(title(`${name(r.service)} · ${money(r.price)}`), note(r.area),
        o?.turn === "worker" && btn(`${t("Accept")} ${money(o.price)}`, () => act("accept_offer", { p_offer: o.id, p_price: o.price }), "btn"),
        o && chatButton(r.id, user.id),
        o?.turn === "client" && note(`${t("Your offer")} ${money(o.price)} · ${t("waiting for the customer")}`),
        stepper(value, SERVICES[r.service][2], (v) => (value = v)),
        btn("Send my price", () => act("make_offer", { p_request: r.id, p_price: value }), "btn"));
    }),
  ];
}

function authView() {
  const tel = h("input", { type: "tel", placeholder: "Phone (0550123456)", required: true, autocomplete: "tel", dir: "ltr" });
  const pass = h("input", { type: "password", placeholder: "Password (8 characters or more)", required: true, minLength: 8 });
  const run = async (create) => {
    if (!tel.reportValidity() || !pass.reportValidity()) return;
    say("");
    const phone = cleanPhone(tel.value);
    if (!/^0[5-7][0-9]{8}$/.test(phone)) return say("Invalid phone number (example: 0550123456)");
    const creds = { email: "p" + phone + PHONE_DOMAIN, password: pass.value };
    const { data: out, error } = create ? await db.auth.signUp(creds) : await db.auth.signInWithPassword(creds);
    if (error) return say(error.message);
    if (!out.session) return say("Sign-up is not ready yet. Try again later.");
    screen = "home";
    await refresh(true);
  };
  return [h("form", { className: "panel", onsubmit: (e) => { e.preventDefault(); run(false); } }, title("Sign in"), tel, pass,
    h("button", { className: "btn" }, "Sign in"), btn("Create a new account", () => run(true)), btn("← Back", () => go("home"), "link"))];
}

function profileView() {
  const p = data?.profile ?? {};
  const full = h("input", { placeholder: "Name", maxLength: 40, required: true, value: p.name ?? "" });
  const tel = h("input", { placeholder: "Phone (0550123456)", inputMode: "tel", required: true, value: p.phone || accountPhone(), readOnly: !!accountPhone(), dir: "ltr" });
  const wilaya = h("select", { required: true }, h("option", { value: "" }, "Choose your wilaya"), WILAYAS.map((w) => h("option", { value: w }, w)));
  wilaya.value = p.wilaya ?? "";
  const role = h("select", { disabled: !!p.role }, h("option", { value: "client" }, "I need a plumber"), h("option", { value: "worker" }, "I am a plumber"));
  role.value = p.role ?? "client";
  const save = async (e) => {
    e.preventDefault();
    if (await call("save_profile", { p_role: role.value, p_name: full.value, p_phone: cleanPhone(tel.value), p_wilaya: wilaya.value })) {
      screen = "home";
      await refresh(true);
    }
  };
  const agree = !p.role && h("label", { className: "agree" }, h("input", { type: "checkbox", required: true }), h("span", {}, "I am 18 or older and I accept the", " ",
    h("a", { href: "terms.html", target: "_blank" }, "terms of use"), " ", "and", " ", h("a", { href: "privacy.html", target: "_blank" }, "privacy policy")));
  return [h("form", { className: "panel", onsubmit: save }, title("My profile"), role, !p.role && note("You cannot change the account type later."),
    full, tel, wilaya, note("Your number is shown only after you agree on a price."), agree, h("button", { className: "btn" }, "Save"),
    btn("Delete my account", async () => {
      if (!user || !confirm(t("Delete your account and all your data?"))) return;
      if (p.photos?.length) await db.storage.from("work").remove(p.photos);
      if (await call("delete_account")) { await db.auth.signOut(); go("home"); await refresh(true); }
    }, "link"))];
}

async function plumbersView() {
  const box = h("div", {}, note("Loading…"));
  $("view").replaceChildren(btn("← Back", () => go("home"), "link"), box);
  const list = await call("plumbers");
  if (screen !== "plumbers" || !Array.isArray(list)) return box.replaceChildren();
  pins(list.map((p) => ({ lat: p.lat, lng: p.lng, label: `${p.name} ★ ${p.rating ?? t("New")}` })));
  box.replaceChildren(...(list.length ? list.map((p) => card(profileOf(p))) : [note("No plumber is on the map in your wilaya right now. You can still send a request.")]));
}

const chatButton = (request, worker) => btn("💬 Chat", () => { thread = { p_request: request, p_worker: worker }; go("chat"); });

function chatView() {
  const list = h("div", { className: "bubbles" }, note("Loading…"));
  const input = h("input", { placeholder: "Write a message", maxLength: 500, required: true });
  const mine = thread;
  let shown = "";
  const load = async () => {
    const { data: rows, error } = await db.rpc("chat", mine);
    if (error) return say(error.message);
    const now = JSON.stringify(rows);
    if (now === shown) return;
    shown = now;
    list.replaceChildren(...(rows.length ? rows.map((m) => h("p", { className: m.mine ? "mine" : "", dir: "auto" }, h("span", {}, m.body))) : [note("No messages yet.")]));
    list.lastChild?.scrollIntoView({ block: "nearest" });
  };
  const send = async (e) => {
    e.preventDefault();
    const body = input.value.trim();
    if (!body) return;
    if (await call("send_message", { ...mine, p_body: body })) { input.value = ""; await load(); }
  };
  $("view").replaceChildren(h("div", { className: "panel" }, btn("← Back", () => go("home"), "link"), title("Chat"), list,
    h("form", { className: "send", onsubmit: send }, input, h("button", { className: "btn" }, "Send"))));
  clearInterval(chatTimer);
  load();
  chatTimer = setInterval(() => (screen === "chat" && thread === mine ? !document.hidden && load() : clearInterval(chatTimer)), 4000);
}

function render() {
  const picking = screen === "home" && !(user && !data) && (!data || data.profile.role === "client") && !data?.active;
  $("pin").hidden = $("label").hidden = !picking;
  pins(data?.profile.role === "worker" ? data.open.map((r) => ({ lat: r.lat, lng: r.lng, label: money(r.price) })) : []);
  if (!db) return $("view").replaceChildren(card(title("Almost ready"), note("The database key is not configured yet.")), services());
  if (screen === "auth" && !user) return $("view").replaceChildren(...authView());
  if (user && (!data || screen === "profile")) return $("view").replaceChildren(...profileView());
  if (screen === "plumbers" && data) return void plumbersView();
  if (screen === "chat" && data && thread) return chatView();
  if (data?.profile.role === "worker") return $("view").replaceChildren(...workerView().filter(Boolean));
  $("view").replaceChildren(...(data ? clientView() : order ? [orderForm()]
    : [h("div", { className: "panel" }, btn("🔍 What needs fixing, and for how much?", () => { order = { service: "leak", price: MIN }; render(); }, "search")), services()]));
}

function closeMenu() { $("menu").hidden = $("shade").hidden = true; }
function openMenu() {
  const role = data?.profile.role;
  $("menu").replaceChildren(
    btn(data ? `👤 ${data.profile.name}` : "👤 Sign in", () => go(user ? "profile" : "auth"), "me"),
    h("div", { className: "items" },
      btn("🏠 Home", () => go("home"), "item"),
      role !== "worker" && btn("📍 Nearby plumbers", () => go(data ? "plumbers" : "auth"), "item"),
      user && btn("⚙️ Settings", () => go("profile"), "item"),
      user && btn("↩️ Sign out", async () => { await db.auth.signOut(); go("home"); await refresh(true); }, "item")),
    h("a", { href: "terms.html", className: "item" }, "📄 Terms of use"),
    h("a", { href: "privacy.html", className: "item" }, "🔒 Privacy policy"),
    btn(LANG === "ar" ? "🌐 English" : "🌐 العربية", () => setLang(LANG === "ar" ? "en" : "ar"), "item"),
    !user ? btn("🔧 Plumber mode", () => go("auth"), "btn") : "");
  $("menu").hidden = $("shade").hidden = false;
}
$("menuBtn").onclick = openMenu;
document.querySelector("#label small").textContent = t("Service location");
$("place").textContent = t("Move the map");
$("shade").onclick = closeMenu;

if (window.L) {
  map = L.map("map", { zoomControl: false }).setView([36.75, 3.06], 13);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(map);
  markers = L.layerGroup().addTo(map);
  map.on("moveend", () => {
    const c = map.getCenter();
    $("place").textContent = `${c.lat.toFixed(4)}, ${c.lng.toFixed(4)}`;
  });
} else $("place").textContent = t("Map unavailable");
$("locate").onclick = () => {
  if (!map || !navigator.geolocation) return say("Location is not available");
  navigator.geolocation.getCurrentPosition((p) => map.setView([p.coords.latitude, p.coords.longitude], 16), () => say("Please allow location access"));
};

refresh(true);
setInterval(() => { if (db && user && (screen === "home" || screen === "chat") && !document.hidden && !document.activeElement?.matches("input,select")) refresh(false); }, 5000);
