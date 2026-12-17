import { supabase } from "./supabase.js";

const $ = (id) => document.getElementById(id);
const toast = $("toast");

function showToast(msg, type = "success") {
  toast.textContent = msg;
  toast.className = `toast show ${type}`;
  setTimeout(() => toast.classList.remove("show"), 2200);
}

function escape(s) {
  return String(s || "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
}

/* ---------- Theme ---------- */
const themeBtn = $("themeToggle");
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  localStorage.setItem("theme", t);
  themeBtn.querySelector("use").setAttribute("href", t === "dark" ? "#i-moon" : "#i-sun");
}
themeBtn.addEventListener("click", () => {
  applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
});
applyTheme(localStorage.getItem("theme") || "dark");

/* ---------- User ---------- */
let userName = localStorage.getItem("chat_name") || "کاربر" + Math.floor(Math.random() * 1000);
localStorage.setItem("chat_name", userName);

function updateProfile() {
  $("myName").textContent = userName;
  $("myAvatar").textContent = userName[0];
}
updateProfile();

$("editNameBtn").addEventListener("click", () => {
  const newName = prompt("اسم جدید:", userName);
  if (newName && newName.trim()) {
    userName = newName.trim();
    localStorage.setItem("chat_name", userName);
    updateProfile();
    showToast("اسم تغییر کرد");
  }
});

/* ---------- State ---------- */
let rooms = [];
let currentRoom = null;
let subscription = null;
let loadedMsgIds = new Set();

/* ---------- Rooms ---------- */
async function loadRooms() {
  const { data, error } = await supabase.from("rooms").select("*").order("id");
  if (error) { showToast("خطا در بارگذاری", "error"); return; }
  rooms = data || [];

  renderRooms();

  if (rooms.length) {
    selectRoom(rooms[0]);
  }
}

function renderRooms(filter = "") {
  const list = rooms.filter(r => r.name.toLowerCase().includes(filter.toLowerCase()));
  $("roomsList").innerHTML = list.map(r => `
    <div class="room-item ${currentRoom?.id === r.id ? "active" : ""}" data-id="${r.id}">
      <div class="room-icon">
        <svg width="18" height="18"><use href="#i-hash"/></svg>
      </div>
      <div class="room-details">
        <strong>${escape(r.name)}</strong>
        <small>${escape(r.description || "")}</small>
      </div>
    </div>
  `).join("");

  document.querySelectorAll(".room-item").forEach(item => {
    item.addEventListener("click", () => {
      const room = rooms.find(r => r.id == item.dataset.id);
      if (room) selectRoom(room);
      $("sidebar").classList.remove("open");
    });
  });
}

$("roomSearch").addEventListener("input", (e) => renderRooms(e.target.value));

/* ---------- Select Room ---------- */
async function selectRoom(room) {
  currentRoom = room;
  $("roomName").textContent = room.name;
  $("roomDesc").textContent = room.description || "";
  renderRooms($("roomSearch").value);

  await loadMessages();
  subscribeToRoom(room.id);
}

/* ---------- Messages ---------- */
async function loadMessages() {
  if (!currentRoom) return;
  const messagesEl = $("messages");
  messagesEl.innerHTML = `<div class="no-messages">در حال بارگذاری...</div>`;
  loadedMsgIds = new Set();

  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .eq("room_id", currentRoom.id)
    .order("created_at", { ascending: true })
    .limit(200);

  if (error) {
    messagesEl.innerHTML = `<div class="no-messages">خطا در بارگذاری</div>`;
    return;
  }

  messagesEl.innerHTML = "";
  if (!data || !data.length) {
    messagesEl.innerHTML = `<div class="no-messages">هنوز پیامی ارسال نشده. اولین نفر باش!</div>`;
    return;
  }

  let lastDay = null;
  data.forEach(m => {
    loadedMsgIds.add(m.id);
    const date = new Date(m.created_at);
    const dayStr = date.toLocaleDateString("fa-IR");
    if (dayStr !== lastDay) {
      lastDay = dayStr;
      addDivider(dayStr);
    }
    appendMessage(m);
  });

  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function addDivider(text) {
  const div = document.createElement("div");
  div.className = "day-divider";
  div.innerHTML = `<span>${text}</span>`;
  $("messages").appendChild(div);
}

function appendMessage(m) {
  if (loadedMsgIds.has(m.id)) return;
  loadedMsgIds.add(m.id);

  const isOwn = m.author === userName;
  const date = new Date(m.created_at);
  const time = date.toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" });

  // remove empty placeholder
  const noMsg = $("messages").querySelector(".no-messages");
  if (noMsg) noMsg.remove();

  const div = document.createElement("div");
  div.className = "message" + (isOwn ? " own" : "");
  div.dataset.id = m.id;
  div.innerHTML = `
    <div class="avatar small">${escape((m.author || "?")[0])}</div>
    <div class="message-content">
      <div class="message-header">
        <strong>${escape(m.author)}</strong>
        <span class="message-time">${time}</span>
      </div>
      <div class="message-text">${escape(m.text)}</div>
    </div>
  `;
  $("messages").appendChild(div);
  $("messages").scrollTop = $("messages").scrollHeight;
}

/* ---------- Send ---------- */
$("messageForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $("messageInput");
  const text = input.value.trim();
  if (!text || !currentRoom) return;

  input.value = "";

  const { data, error } = await supabase
    .from("messages")
    .insert({
      room_id: currentRoom.id,
      author: userName,
      text
    })
    .select()
    .single();

  if (error) {
    showToast("خطا در ارسال: " + error.message, "error");
    return;
  }

  // پیام خودمون رو مستقیم اضافه می‌کنیم تا realtime دوباره اضافه‌ش نکنه
  appendMessage(data);
});

/* ---------- Realtime ---------- */
function subscribeToRoom(roomId) {
  if (subscription) subscription.unsubscribe();

  subscription = supabase
    .channel(`room-${roomId}`)
    .on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "messages",
      filter: `room_id=eq.${roomId}`
    }, payload => {
      const newMsg = payload.new;
      if (newMsg.author === userName) return; // پیام خودمون قبلاً اضافه شده
      appendMessage(newMsg);
    })
    .subscribe();
}

/* ---------- Mobile Menu ---------- */
$("mobileMenu").addEventListener("click", () => {
  $("sidebar").classList.toggle("open");
});

/* ---------- Init ---------- */
loadRooms();